import { NextResponse } from 'next/server';
import { currentUser, db, fail, unexpected } from '@/lib/audits/chartServer';
import { validUnitPlan, type UnitPlan } from '@/lib/unitPlan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ผลตัวชี้วัดแผนยุทธศาสตร์ที่หน่วยงานลงไว้ในแผนปฏิบัติการ (unit_action_plans → ผลตัวชี้วัดรายเดือน)
// ใช้สรุปเป็นผลของฝ่ายการพยาบาล · ส่งทุกตัวชี้วัดที่มีผลรายเดือน (code = รหัสแผน หรือ null สำหรับตัวชี้วัดเฉพาะหน่วยงาน)
export async function GET() {
  try {
    if (!await currentUser()) return fail('กรุณาเข้าสู่ระบบ', 401);
    const [{ data, error }, { data: depts, error: de }] = await Promise.all([
      db().from('unit_action_plans').select('department_id,fiscal_year,content').gte('fiscal_year', 2570),
      db().from('departments').select('id,Department').order('id'),
    ]);
    if (de) return unexpected(de);
    if (error && ['42P01', 'PGRST205'].includes(String(error.code))) return NextResponse.json({ rows: [], ready: false });
    if (error) return unexpected(error);
    const name = new Map((depts ?? []).map((d: any) => [Number(d.id), String(d.Department ?? '')]));
    const rows = (data ?? []).flatMap((r: any) => {
      if (!validUnitPlan(r.content)) return [];
      return (r.content as UnitPlan).sections.flatMap((s) => s.kpis.filter((k) => k.monthly?.some((v) => v.trim())).map((k) => ({
        code: k.planCode ?? null, department_id: Number(r.department_id), department: name.get(Number(r.department_id)) ?? '', year: Number(r.fiscal_year),
        name: k.name, target: k.target, monthly: k.monthly as string[],
      })));
    });
    return NextResponse.json({ rows, ready: true }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}
