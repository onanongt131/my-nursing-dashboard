import { NextRequest, NextResponse } from 'next/server';
import { canCreate, currentUser, db, fail, isRecord, unexpected } from '@/lib/audits/chartServer';
import { PERIODS } from '@/lib/planKpiEntries';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ผลตัวชี้วัดแผนยุทธศาสตร์ใหม่รายหน่วยงาน (plan_kpi_entries)
// อ่าน: ผู้ใช้ที่เข้าสู่ระบบ · บันทึก: หน่วยงานของตนเอง (admin / หัวหน้าพยาบาล บันทึกได้ทุกหน่วยงาน)
const CODE = /^[0-9]+\.[0-9]+-K[0-9]+$/;
const missingTable = (e: any) => e?.code === '42P01' || /plan_kpi_entries/.test(String(e?.message ?? '')) && /exist|schema cache/.test(String(e?.message ?? ''));
const NOT_READY = 'ยังไม่ได้สร้างตาราง plan_kpi_entries — รัน supabase/plan_kpi_entries.sql ใน Supabase ก่อน';

export async function GET(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    const year = Number(request.nextUrl.searchParams.get('year')) || null;
    let q = db().from('plan_kpi_entries').select('kpi_code,department_id,year,period,numerator,denominator');
    if (year) q = q.eq('year', year);
    const [{ data, error }, { data: depts, error: de }] = await Promise.all([q.limit(20000), db().from('departments').select('id,Department,"group"').order('id')]);
    if (de) return unexpected(de);
    const ready = !error;
    if (error && !missingTable(error)) return unexpected(error);
    const departments = (depts ?? []).map((d: any) => ({ id: Number(d.id), name: String(d.Department ?? ''), group: String(d.group ?? '') }));
    return NextResponse.json({
      ready, entries: data ?? [], departments,
      editable: departments.filter((d) => canCreate(user, d.id)).map((d) => d.id),
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return unexpected(e); }
}

export async function PUT(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    const b = await request.json().catch(() => null);
    if (!isRecord(b)) return fail('ข้อมูลไม่ถูกต้อง');
    const code = String(b.kpi_code ?? ''), dept = Number(b.department_id), year = Number(b.year), period = String(b.period ?? '');
    if (!CODE.test(code) || !Number.isSafeInteger(dept) || dept <= 0 || !Number.isInteger(year) || year < 2560 || year > 2600 || !PERIODS.includes(period)) return fail('ข้อมูลไม่ถูกต้อง');
    if (!canCreate(user, dept)) return fail('บันทึกได้เฉพาะหน่วยงานของตนเอง', 403);
    const num = b.numerator === null || b.numerator === '' ? null : Number(b.numerator);
    const den = b.denominator === null || b.denominator === '' || b.denominator === undefined ? null : Number(b.denominator);
    const key = db().from('plan_kpi_entries');
    if (num === null) {
      const { error } = await key.delete().eq('kpi_code', code).eq('department_id', dept).eq('year', year).eq('period', period);
      if (error) return missingTable(error) ? fail(NOT_READY, 503) : unexpected(error);
      return NextResponse.json({ saved: true, deleted: true });
    }
    if (!Number.isFinite(num) || num < 0 || (den !== null && (!Number.isFinite(den) || den <= 0))) return fail('ตัวตั้งต้องเป็นตัวเลขไม่ติดลบ และตัวหารต้องมากกว่า 0');
    const { error } = await key.upsert({ kpi_code: code, department_id: dept, year, period, numerator: num, denominator: den, updated_by: user.id, updated_at: new Date().toISOString() }, { onConflict: 'kpi_code,department_id,year,period' });
    if (error) return missingTable(error) ? fail(NOT_READY, 503) : unexpected(error);
    return NextResponse.json({ saved: true });
  } catch (e) { return unexpected(e); }
}
