import { NextRequest, NextResponse } from 'next/server';
import { currentUser, db, fail, isRecord, unexpected, type AuditUser } from '@/lib/audits/chartServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Action Plan (supabase/nso_action_plans.sql)
// อ่าน: ทุกคนที่เข้าสู่ระบบ · เพิ่ม/แก้ไข/ลบ: admin, หัวหน้าพยาบาล · หัวหน้าหน่วยงานที่รับผิดชอบโครงการ: อัปเดตความคืบหน้าได้
const COLUMNS = 'id,fiscal_year,strategy_id,sub_strategy,title,detail,kpi_refs,owner_department_id,owner_name,start_date,due_date,budget,budget_used,progress,status,note,updated_at';
const STATUSES = ['planned', 'in_progress', 'done', 'delayed', 'cancelled'];
const PROGRESS_FIELDS = ['progress', 'status', 'note', 'budget_used'];
const editor = (u: AuditUser) => u.role === 'admin' || u.role === 'head_nurse';
const owns = (u: AuditUser, dept: unknown) => dept != null && (u.role === 'head_department' || u.role === 'head_group') && u.departmentIds.includes(Number(dept));
const schemaMissing = (e: unknown) => ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(String((e as { code?: string })?.code));
const UUID = /^[0-9a-f-]{36}$/i;

/** ตรวจและแปลงข้อมูลที่ส่งมา · คืนข้อความผิดพลาดเป็น string */
function clean(b: Record<string, unknown>, partial: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {};
  const has = (k: string) => k in b;
  const text = (k: string, max: number, required = false) => {
    if (!has(k)) { if (required && !partial) return `กรุณาระบุ ${k}`; return null; }
    const v = b[k] == null ? '' : String(b[k]).trim();
    if (required && !v) return 'กรุณาระบุชื่อโครงการ';
    if (v.length > max) return 'ข้อความยาวเกินกำหนด';
    out[k] = v || null; return null;
  };
  const num = (k: string, min: number, max: number, int = false) => {
    if (!has(k)) return null;
    if (b[k] === '' || b[k] == null) { out[k] = null; return null; }
    const v = Number(b[k]);
    if (!Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v))) return 'ตัวเลขไม่ถูกต้อง';
    out[k] = v; return null;
  };
  const date = (k: string) => {
    if (!has(k)) return null;
    if (!b[k]) { out[k] = null; return null; }
    const v = String(b[k]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) return 'วันที่ไม่ถูกต้อง';
    out[k] = v; return null;
  };
  const errors = [
    text('title', 500, true), text('detail', 4000), text('owner_name', 300), text('note', 4000),
    num('fiscal_year', 2560, 2600, true), num('budget', 0, 1e12), num('budget_used', 0, 1e12), num('progress', 0, 100, true), num('owner_department_id', 1, 1e12, true),
    date('start_date'), date('due_date'),
  ].filter(Boolean);
  if (errors.length) return String(errors[0]);
  if (has('strategy_id') || !partial) { const v = Number(b.strategy_id); if (!Number.isInteger(v) || v < 1 || v > 5) return 'กรุณาเลือกยุทธศาสตร์'; out.strategy_id = v; }
  if (has('sub_strategy')) { const v = b.sub_strategy ? String(b.sub_strategy) : null; if (v !== null && !/^\d{1,2}\.\d{1,2}$/.test(v)) return 'รหัสกลยุทธ์ไม่ถูกต้อง'; out.sub_strategy = v; }
  if (has('status')) { if (!STATUSES.includes(String(b.status))) return 'สถานะไม่ถูกต้อง'; out.status = b.status; }
  if (has('kpi_refs')) { const v = Array.isArray(b.kpi_refs) ? b.kpi_refs.map(Number) : []; if (v.length > 50 || v.some((n) => !Number.isSafeInteger(n) || n <= 0)) return 'รหัสตัวชี้วัดไม่ถูกต้อง'; out.kpi_refs = v.length ? v : null; }
  if (out.start_date && out.due_date && String(out.start_date) > String(out.due_date)) return 'วันเริ่มต้องไม่หลังวันสิ้นสุด';
  return out;
}

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    const [plans, depts] = await Promise.all([
      db().from('nso_action_plans').select(COLUMNS).order('strategy_id').order('sub_strategy').order('due_date', { nullsFirst: false }),
      db().from('departments').select('id,Department').order('Department'),
    ]);
    if (depts.error) return unexpected(depts.error);
    if (plans.error && !schemaMissing(plans.error)) return unexpected(plans.error);
    return NextResponse.json({
      items: plans.error ? [] : plans.data ?? [], ready: !plans.error,
      departments: (depts.data ?? []).map((d: { id: number; Department: string }) => ({ id: d.id, name: d.Department })),
      canEdit: editor(user), myDepartments: user.departmentIds, role: user.role,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}

export async function POST(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    if (!editor(user)) return fail('เพิ่มโครงการได้เฉพาะผู้ดูแลระบบหรือหัวหน้าพยาบาล', 403);
    const b = await request.json().catch(() => null);
    if (!isRecord(b)) return fail('ข้อมูลไม่ถูกต้อง');
    const row = clean(b, false);
    if (typeof row === 'string') return fail(row);
    const { data, error } = await db().from('nso_action_plans').insert({ status: 'planned', ...row, updated_by: user.id, updated_at: new Date().toISOString() }).select(COLUMNS).single();
    if (error) return schemaMissing(error) ? fail('ยังไม่ได้รัน supabase/nso_action_plans.sql', 409) : unexpected(error);
    return NextResponse.json({ item: data });
  } catch (e) { return unexpected(e); }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    const b = await request.json().catch(() => null);
    if (!isRecord(b) || !UUID.test(String(b.id))) return fail('ข้อมูลไม่ถูกต้อง');
    const { data: current, error: findError } = await db().from('nso_action_plans').select('id,owner_department_id').eq('id', String(b.id)).maybeSingle();
    if (findError) return unexpected(findError);
    if (!current) return fail('ไม่พบโครงการ', 404);
    const full = editor(user);
    if (!full && !owns(user, current.owner_department_id)) return fail('ไม่มีสิทธิ์แก้ไขโครงการนี้', 403);
    const input = full ? b : Object.fromEntries(Object.entries(b).filter(([k]) => PROGRESS_FIELDS.includes(k)));
    const row = clean(input, true);
    if (typeof row === 'string') return fail(row);
    if (!Object.keys(row).length) return fail('ไม่มีข้อมูลที่จะบันทึก');
    const { data, error } = await db().from('nso_action_plans').update({ ...row, updated_by: user.id, updated_at: new Date().toISOString() }).eq('id', String(b.id)).select(COLUMNS).single();
    if (error) return unexpected(error);
    return NextResponse.json({ item: data });
  } catch (e) { return unexpected(e); }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    if (!editor(user)) return fail('ลบได้เฉพาะผู้ดูแลระบบหรือหัวหน้าพยาบาล', 403);
    const id = request.nextUrl.searchParams.get('id') ?? '';
    if (!UUID.test(id)) return fail('รายการไม่ถูกต้อง');
    const { error } = await db().from('nso_action_plans').delete().eq('id', id);
    if (error) return unexpected(error);
    return NextResponse.json({ deleted: true });
  } catch (e) { return unexpected(e); }
}
