import { NextRequest, NextResponse } from 'next/server';
import { canApprove, canRead, currentUser, db, fail, unexpected } from '@/lib/audits/chartServer';
import { validUnitPlan } from '@/lib/unitPlan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// แผนปฏิบัติการของหน่วยงาน: อ่านได้ทุกคนที่เข้าถึงหน่วยงาน · แก้ไขได้ admin / หัวหน้าพยาบาล / หัวหน้าหน่วยงาน
const MAX_BYTES = 200_000;
const missingTable = (e: unknown) => ['42P01', 'PGRST205'].includes(String((e as { code?: string })?.code));

async function context(deptValue: unknown, yearValue: unknown) {
  const user = await currentUser();
  if (!user) return { error: fail('กรุณาเข้าสู่ระบบ', 401) };
  const id = Number(deptValue), year = Number(yearValue);
  if (!Number.isSafeInteger(id) || id < 1) return { error: fail('หน่วยงานไม่ถูกต้อง') };
  if (!Number.isInteger(year) || year < 2560 || year > 2600) return { error: fail('ปีงบประมาณไม่ถูกต้อง') };
  if (!await canRead(user, id)) return { error: fail('ไม่มีสิทธิ์หน่วยงานนี้', 403) };
  return { user, id, year };
}

export async function GET(request: NextRequest) {
  try {
    const q = request.nextUrl.searchParams;
    const c = await context(q.get('department_id'), q.get('year'));
    if (c.error) return c.error;
    const { data, error } = await db().from('unit_action_plans').select('content,updated_at').eq('department_id', c.id).eq('fiscal_year', c.year).maybeSingle();
    if (error && missingTable(error)) return NextResponse.json({ content: null, ready: false, canEdit: false });
    if (error) return unexpected(error);
    return NextResponse.json({ content: data?.content ?? null, updatedAt: data?.updated_at ?? null, ready: true, canEdit: canApprove(c.user, c.id) },
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}

export async function PUT(request: NextRequest) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return fail('แหล่งที่มาคำขอไม่ถูกต้อง', 403);
    const raw = await request.text();
    if (raw.length > MAX_BYTES) return fail('ข้อมูลมีขนาดใหญ่เกินไป');
    let body: { department_id?: unknown; content?: unknown };
    try { body = JSON.parse(raw); } catch { return fail('รูปแบบข้อมูลไม่ถูกต้อง'); }
    if (!validUnitPlan(body.content)) return fail('รูปแบบแผนปฏิบัติการไม่ถูกต้อง');
    const c = await context(body.department_id, body.content.fiscalYear);
    if (c.error) return c.error;
    if (!canApprove(c.user, c.id)) return fail('เฉพาะหัวหน้าหน่วยงานหรือผู้ดูแลระบบที่แก้ไขแผนได้', 403);
    const { error } = await db().from('unit_action_plans').upsert({ department_id: c.id, fiscal_year: c.year, content: body.content, updated_by: c.user.id, updated_at: new Date().toISOString() });
    if (error && missingTable(error)) return fail('ยังไม่มีตาราง unit_action_plans — รันไฟล์ supabase/unit_action_plans.sql ก่อน');
    if (error) return unexpected(error);
    return NextResponse.json({ ok: true });
  } catch (e) { return unexpected(e); }
}
