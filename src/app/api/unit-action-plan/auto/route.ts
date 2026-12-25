import { NextRequest, NextResponse } from 'next/server';
import { canRead, currentUser, db, fail, unexpected } from '@/lib/audits/chartServer';
import { aggregateNursingAudits } from '@/lib/audits/report';
import { reviewMonth } from '@/lib/review/period';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ผลตัวชี้วัดรายเดือนที่คำนวณจากข้อมูลที่หน่วยงานลงในระบบ (เฉพาะรายการที่อนุมัติแล้ว) สำหรับแผนปฏิบัติการ
// · audit     = ความสมบูรณ์ของการบันทึกทางการพยาบาล (Audit chart APIE + Audit พิเศษ) คะแนนรวม ÷ คะแนนเต็ม × 100
// · pressure  = แผลกดทับระดับ 2–4 ÷ วันนอนเฝ้าระวัง × 1,000
// · phlebitis = Phlebitis ระดับ 3–4 · extravasation / infiltration = ทุกระดับ (เกณฑ์เดียวกับรายงาน IV care) ÷ วันให้สารน้ำ (device day) × 1,000
export type AutoCell = { value: number; n: number; d: number } | null;
export type AutoSeries = Record<'audit' | 'pressure' | 'phlebitis' | 'extravasation' | 'infiltration', AutoCell[]>;
const FY_MONTHS = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9];

export async function GET(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    const q = request.nextUrl.searchParams;
    const id = Number(q.get('department_id')), fy = Number(q.get('year'));
    if (!Number.isSafeInteger(id) || id < 1) return fail('หน่วยงานไม่ถูกต้อง');
    if (!Number.isInteger(fy) || fy < 2560 || fy > 2600) return fail('ปีงบประมาณไม่ถูกต้อง');
    if (!await canRead(user, id)) return fail('ไม่มีสิทธิ์หน่วยงานนี้', 403);
    const periods = FY_MONTHS.map((m) => `${fy - 543 - (m >= 10 ? 1 : 0)}-${String(m).padStart(2, '0')}`);
    const startM = periods[0], endM = `${fy - 543}-10`, start = `${startM}-01`, end = `${endM}-01`;
    const readAll = async (table: string, columns: string, f: (q: any) => any) => {
      const rows: Record<string, any>[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await f(db().from(table).select(columns).eq('department_id', String(id)).eq('status', 'approved')).order('id').range(offset, offset + 999);
        if (error) { if (['42P01', 'PGRST205', '42703'].includes(String(error.code))) return rows; throw error; }
        rows.push(...(data ?? []));
        if ((data ?? []).length < 1000) return rows;
      }
    };
    const [audits, special, psSum, psInc, ivSum, ivInc] = await Promise.all([
      readAll('nursing_chart_audits', '*', (x) => x.gte('audit_month', startM).lt('audit_month', endM)),
      readAll('nso_special_audits', 'id,audit_month,audit_date,total_score,max_score', (x) => x),
      readAll('pressure_sore_monthly_summaries', 'id,month,surveillance_patient_days', (x) => x.gte('month', startM).lt('month', endM)),
      readAll('pressure_sore_incident_records', 'id,wound_level,wound_found_date', (x) => x.gte('wound_found_date', start).lt('wound_found_date', end)),
      readAll('iv_care_monthly_summaries', 'id,audit_month,total_infusion_days', (x) => x.gte('audit_month', startM).lt('audit_month', endM)),
      readAll('iv_care_complications', 'id,record_date,complication,grade', (x) => x.gte('record_date', start).lt('record_date', end)),
    ]);
    const liveAudit = aggregateNursingAudits(audits.map((r) => ({ ...r, status: 'approved' }))).items as Record<string, any>[];
    const cell = (n: number, d: number, k: number): AutoCell => (d > 0 ? { value: Math.round((n / d) * k * 100) / 100, n, d } : null);
    const out: AutoSeries = { audit: [], pressure: [], phlebitis: [], extravasation: [], infiltration: [] };
    for (const p of periods) {
      let score = 0, max = 0;
      for (const r of liveAudit.filter((r) => r.audit_month === p)) { score += r.a + r.p + r.i + r.e; max += r.total_apie; }
      for (const r of special.filter((r) => reviewMonth(r) === p)) if (Number(r.max_score) > 0 && r.total_score != null) { score += Number(r.total_score); max += Number(r.max_score); }
      out.audit.push(cell(score, max, 100));
      const days = psSum.filter((r) => r.month === p).reduce((t, r) => t + (Number(r.surveillance_patient_days) || 0), 0);
      const ps = psInc.filter((r) => String(r.wound_found_date).startsWith(p) && ['2', '3', '4'].includes(String(r.wound_level))).length;
      out.pressure.push(psSum.some((r) => r.month === p) ? cell(ps, days, 1000) : null);
      const ivDays = ivSum.filter((r) => r.audit_month === p).reduce((t, r) => t + (Number(r.total_infusion_days) || 0), 0);
      const hasIv = ivSum.some((r) => r.audit_month === p);
      const iv = (type: string, grades: number[]) => ivInc.filter((r) => String(r.record_date).startsWith(p) && r.complication === type && grades.includes(Number(r.grade))).length;
      out.phlebitis.push(hasIv ? cell(iv('Phlebitis', [3, 4]), ivDays, 1000) : null);
      out.extravasation.push(hasIv ? cell(iv('Extravasation', [1, 2, 3, 4]), ivDays, 1000) : null);
      out.infiltration.push(hasIv ? cell(iv('Infiltration', [1, 2, 3, 4]), ivDays, 1000) : null);
    }
    return NextResponse.json(out, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}
