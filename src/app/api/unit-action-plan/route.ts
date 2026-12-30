import { NextRequest, NextResponse } from 'next/server';
import { canApprove, canCreate, canRead, currentUser, db, fail, unexpected } from '@/lib/audits/chartServer';
import { validMonthly, validUnitPlan, type UnitPlan } from '@/lib/unitPlan';
import { isCssdUnit, isIcUnit } from '@/lib/dialysisStats';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// แผนปฏิบัติการของหน่วยงาน: อ่านได้ทุกคนที่เข้าถึงหน่วยงาน · แก้ไขแผนได้ admin / หัวหน้าพยาบาล / หัวหน้าหน่วยงาน
// ลงผลตัวชี้วัดรายเดือน (monthly): บุคลากรของหน่วยงานทำได้ด้วย
const MAX_BYTES = 200_000;
const missingTable = (e: unknown) => ['42P01', 'PGRST205'].includes(String((e as { code?: string })?.code));

async function context(deptValue: unknown, yearValue: unknown) {
  const user = await currentUser();
  if (!user) return { error: fail('กรุณาเข้าสู่ระบบ', 401) };
  const id = Number(deptValue), year = Number(yearValue);
  if (!Number.isSafeInteger(id) || id < 1) return { error: fail('หน่วยงานไม่ถูกต้อง') };
  if (!Number.isInteger(year) || year < 2560 || year > 2600) return { error: fail('ปีงบประมาณไม่ถูกต้อง') };
  if (!await canRead(user, id)) return { error: fail('ไม่มีสิทธิ์หน่วยงานนี้', 403) };
  return { user, id, year, ...await planOwner(id) };
}

/** CSSD ใช้แผนปฏิบัติการชุดเดียวกับ IC: สิทธิ์ตรวจจากหน่วยงานที่เปิด (CSSD) แต่อ่าน/บันทึกที่แผนของ IC */
async function planOwner(id: number): Promise<{ planId: number; sharedWith: string | null }> {
  const { data, error } = await db().from('departments').select('id,Department');
  if (error || !data) return { planId: id, sharedWith: null };
  const me = data.find((d) => Number(d.id) === id);
  if (!me || !isCssdUnit(me.Department)) return { planId: id, sharedWith: null };
  const ic = data.find((d) => isIcUnit(d.Department));
  return ic ? { planId: Number(ic.id), sharedWith: String(ic.Department) } : { planId: id, sharedWith: null };
}

export async function GET(request: NextRequest) {
  try {
    const q = request.nextUrl.searchParams;
    const c = await context(q.get('department_id'), q.get('year'));
    if (c.error) return c.error;
    const { data, error } = await db().from('unit_action_plans').select('content,updated_at').eq('department_id', c.planId).eq('fiscal_year', c.year).maybeSingle();
    if (error && missingTable(error)) return NextResponse.json({ content: null, ready: false, canEdit: false });
    if (error) return unexpected(error);
    return NextResponse.json({ content: data?.content ?? null, updatedAt: data?.updated_at ?? null, ready: true, sharedWith: c.sharedWith, canEdit: canApprove(c.user, c.id), canRecord: canCreate(c.user, c.id) },
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}

export async function PUT(request: NextRequest) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return fail('แหล่งที่มาคำขอไม่ถูกต้อง', 403);
    const raw = await request.text();
    if (raw.length > MAX_BYTES) return fail('ข้อมูลมีขนาดใหญ่เกินไป');
    let body: { department_id?: unknown; content?: unknown; year?: unknown; monthly?: unknown };
    try { body = JSON.parse(raw); } catch { return fail('รูปแบบข้อมูลไม่ถูกต้อง'); }
    if (body.monthly !== undefined) return saveMonthly(body);
    if (!validUnitPlan(body.content)) return fail('รูปแบบแผนปฏิบัติการไม่ถูกต้อง');
    const c = await context(body.department_id, body.content.fiscalYear);
    if (c.error) return c.error;
    if (!canApprove(c.user, c.id)) return fail('เฉพาะหัวหน้าหน่วยงานหรือผู้ดูแลระบบที่แก้ไขแผนได้', 403);
    const { error } = await db().from('unit_action_plans').upsert({ department_id: c.planId, fiscal_year: c.year, content: body.content, updated_by: c.user.id, updated_at: new Date().toISOString() });
    if (error && missingTable(error)) return fail('ยังไม่มีตาราง unit_action_plans — รันไฟล์ supabase/unit_action_plans.sql ก่อน');
    if (error) return unexpected(error);
    return NextResponse.json({ ok: true });
  } catch (e) { return unexpected(e); }
}

/** ลงผลรายเดือน: แก้เฉพาะช่อง monthly ของตัวชี้วัดในแผนที่บันทึกไว้ (ตรวจชื่อตัวชี้วัดให้ตรง กันแผนถูกแก้ระหว่างกรอก) */
async function saveMonthly(body: { department_id?: unknown; year?: unknown; monthly?: unknown }) {
  const c = await context(body.department_id, body.year);
  if (c.error) return c.error;
  if (!canCreate(c.user, c.id)) return fail('ไม่มีสิทธิ์ลงผลของหน่วยงานนี้', 403);
  const list = body.monthly;
  if (!Array.isArray(list) || list.length > 400 || !list.every((x) => x && Number.isInteger(x.s) && Number.isInteger(x.k) && typeof x.name === 'string' && validMonthly(x.values)))
    return fail('รูปแบบข้อมูลไม่ถูกต้อง');
  const { data, error } = await db().from('unit_action_plans').select('content').eq('department_id', c.planId).eq('fiscal_year', c.year).maybeSingle();
  if (error && missingTable(error)) return fail('ยังไม่มีตาราง unit_action_plans — รันไฟล์ supabase/unit_action_plans.sql ก่อน');
  if (error) return unexpected(error);
  if (!data?.content || !validUnitPlan(data.content)) return fail('ยังไม่มีแผนปฏิบัติการของปีนี้');
  const plan = data.content as UnitPlan;
  for (const x of list as { s: number; k: number; name: string; values: string[] }[]) {
    const k = plan.sections[x.s]?.kpis[x.k];
    if (!k || k.name !== x.name) return fail('แผนถูกแก้ไขระหว่างกรอก — รีเฟรชหน้าแล้วกรอกใหม่', 409);
    k.monthly = x.values.map((v) => v.trim());
  }
  const { error: e2 } = await db().from('unit_action_plans').update({ content: plan, updated_by: c.user.id, updated_at: new Date().toISOString() }).eq('department_id', c.planId).eq('fiscal_year', c.year);
  if (e2) return unexpected(e2);
  return NextResponse.json({ ok: true });
}
