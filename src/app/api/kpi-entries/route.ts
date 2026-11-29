import { NextRequest, NextResponse } from 'next/server';
import { canCreate, currentUser, db, fail, isRecord, unexpected, type AuditUser } from '@/lib/audits/chartServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// บันทึกผลตัวชี้วัด (kpi_entries), 3P (kpi_3p_analysis) และข้อมูลประกอบตัวชี้วัด (kpis) ฝั่งเซิร์ฟเวอร์
// เดิมเขียนจากเบราว์เซอร์ด้วย anon key จึงถูก RLS ปฏิเสธ
// สิทธิ์: ระดับองค์กร (ไม่มีหน่วยงาน) = admin / หัวหน้าพยาบาล · ระดับหน่วยงาน = ผู้มีสิทธิ์บันทึกของหน่วยงานนั้น
const orgEditor = (u: AuditUser) => u.role === 'admin' || u.role === 'head_nurse';
const canWrite = (u: AuditUser, dept: number | null) => (dept === null ? orgEditor(u) : canCreate(u, dept));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const intOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : NaN);
const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : NaN);
const text = (v: unknown, max = 6000) => (v === null || v === undefined ? null : typeof v === 'string' && v.length <= max ? v : undefined);

function scope(q: any, kpiId: number, dept: number | null) {
  q = q.eq('kpi_id', kpiId);
  return dept === null ? q.is('department_id', null) : q.eq('department_id', dept);
}

export async function GET(request: NextRequest) {
  try {
    if (!await currentUser()) return fail('กรุณาเข้าสู่ระบบ', 401);
    const p = request.nextUrl.searchParams, kpiId = intOrNull(p.get('kpi_id')), dept = intOrNull(p.get('department_id'));
    if (!kpiId || Number.isNaN(dept)) return fail('คำขอไม่ถูกต้อง');
    const year = intOrNull(p.get('year')), month = p.get('month');
    const [analysis, entry] = await Promise.all([
      scope(db().from('kpi_3p_analysis').select('*'), kpiId, dept).maybeSingle(),
      year && month ? scope(db().from('kpi_entries').select('*'), kpiId, dept).eq('year', year).eq('month', month).maybeSingle() : Promise.resolve({ data: null, error: null }),
    ]);
    if (analysis.error) return unexpected(analysis.error);
    if (entry.error) return unexpected(entry.error);
    return NextResponse.json({ analysis: analysis.data, entry: entry.data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return unexpected(e); }
}

export async function POST(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    const b = await request.json().catch(() => null);
    if (!isRecord(b)) return fail('ข้อมูลไม่ถูกต้อง');
    const kpiId = intOrNull(b.kpi_id), dept = intOrNull(b.department_id);
    if (!kpiId || Number.isNaN(dept)) return fail('ตัวชี้วัดหรือหน่วยงานไม่ถูกต้อง');

    if (b.action === 'entry') {
      if (!canWrite(user, dept)) return fail('ไม่มีสิทธิ์บันทึกผลตัวชี้วัดนี้', 403);
      const year = intOrNull(b.year), value = numOrNull(b.value), numerator = numOrNull(b.numerator), denominator = numOrNull(b.denominator);
      if (!year || year < 2500 || year > 2700 || !MONTHS.includes(String(b.month)) || value === null || [value, numerator, denominator].some(Number.isNaN)) return fail('ปี เดือน หรือค่าที่บันทึกไม่ถูกต้อง');
      const payload = { kpi_id: kpiId, department_id: dept, year, month: String(b.month), value, numerator, denominator };
      const { data: existing, error: findError } = await scope(db().from('kpi_entries').select('id'), kpiId, dept).eq('year', year).eq('month', payload.month).limit(1);
      if (findError) return unexpected(findError);
      const { error } = existing?.length
        ? await db().from('kpi_entries').update(payload).eq('id', existing[0].id)
        : await db().from('kpi_entries').insert(payload);
      if (error) return unexpected(error);
      return NextResponse.json({ saved: true });
    }

    if (b.action === '3p') {
      if (!canWrite(user, dept)) return fail('ไม่มีสิทธิ์บันทึกการวิเคราะห์ 3P ของตัวชี้วัดนี้', 403);
      const fields = { purpose: text(b.purpose), process: text(b.process), performance: text(b.performance) };
      if (Object.values(fields).some((v) => v === undefined)) return fail('ข้อความยาวเกินกำหนด');
      const payload = { kpi_id: kpiId, department_id: dept, analysis_level: dept === null ? 'organization' : 'department', ...fields, updated_at: new Date().toISOString() };
      const { data: existing, error: findError } = await scope(db().from('kpi_3p_analysis').select('id'), kpiId, dept).limit(1);
      if (findError) return unexpected(findError);
      const { error } = existing?.length
        ? await db().from('kpi_3p_analysis').update(payload).eq('id', existing[0].id)
        : await db().from('kpi_3p_analysis').insert(payload);
      if (error) return unexpected(error);
      return NextResponse.json({ saved: true });
    }

    if (b.action === 'kpi-note') {
      if (!orgEditor(user)) return fail('แก้ไขได้เฉพาะผู้ดูแลระบบหรือหัวหน้าพยาบาล', 403);
      const changes: Record<string, string | null> = {};
      for (const key of ['action_note', 'comparison'] as const) if (key in b) { const v = text(b[key], 4000); if (v === undefined) return fail('ข้อความไม่ถูกต้อง'); changes[key] = v; }
      if ('sub_strategy' in b) {
        const v = b.sub_strategy === '' || b.sub_strategy == null ? null : String(b.sub_strategy);
        if (v !== null && !/^\d{1,2}\.\d{1,2}$/.test(v)) return fail('รหัสกลยุทธ์ไม่ถูกต้อง');
        changes.sub_strategy = v;
      }
      if (!Object.keys(changes).length) return fail('ไม่มีข้อมูลที่จะบันทึก');
      const { data, error } = await db().from('kpis').update(changes).eq('id', kpiId).select('id');
      if (error) return unexpected(error);
      if (!data?.length) return fail('ไม่พบตัวชี้วัด', 404);
      return NextResponse.json({ saved: true });
    }
    return fail('คำสั่งไม่ถูกต้อง');
  } catch (e) { return unexpected(e); }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    const id = request.nextUrl.searchParams.get('id') ?? '';
    if (!/^[0-9a-f-]{1,40}$/i.test(id)) return fail('รายการไม่ถูกต้อง');
    const { data: entry, error } = await db().from('kpi_entries').select('id,department_id').eq('id', id).maybeSingle();
    if (error) return unexpected(error);
    if (!entry) return fail('ไม่พบรายการ', 404);
    const dept = entry.department_id == null ? null : Number(entry.department_id);
    if (!canWrite(user, dept)) return fail('ไม่มีสิทธิ์ลบรายการนี้', 403);
    const { error: delError } = await db().from('kpi_entries').delete().eq('id', id);
    if (delError) return unexpected(delError);
    return NextResponse.json({ deleted: true });
  } catch (e) { return unexpected(e); }
}
