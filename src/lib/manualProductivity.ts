import type { db } from '@/lib/audits/chartServer';
import { dialysisMetrics, type DialysisCounts } from '@/lib/dialysisStats';

// NP ของหน่วยงานที่ไม่มี NP รายเวรใน daily_staffing (ไตเทียม, ER) ใช้ทั้งรายงาน Productivity และหน้า Workforce
type Client = ReturnType<typeof db>;
type MonthNp = { department_id: number; month: number; fiscal_year: number; np_value: number };
const fiscalYear = (date: string) => Number(date.slice(0, 4)) + 543 + (Number(date.slice(5, 7)) >= 10 ? 1 : 0);

/** NP รายเดือนของไตเทียม = ชั่วโมงการพยาบาลรวม ÷ (อัตรากำลัง × 7) × 100 เฉพาะวันราชการที่บันทึกอัตรากำลัง */
export async function dialysisMonthlyNp(client: Client, ids: number[], start: string, end: string): Promise<MonthNp[]> {
  const stats: Record<string, any>[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from('dialysis_daily_stats').select('*').in('department_id', ids)
      .gte('date', start).lt('date', end).order('date').range(offset, offset + 999);
    if (error) {
      if (/dialysis_daily_stats/.test(String(error.message))) return [];
      throw error;
    }
    stats.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  const { data: holidays, error: holidayError } = await client.from('staffing_holidays').select('holiday_date,department_id')
    .eq('active', true).gte('holiday_date', start).lt('holiday_date', end);
  if (holidayError) throw holidayError;
  const closed = (id: number, date: string) => (holidays || []).some(h => h.holiday_date === date && (h.department_id == null || Number(h.department_id) === id));
  const months = new Map<string, { department_id: number; month: number; fiscal_year: number; hours: number; staff: number }>();
  for (const row of stats) {
    const id = Number(row.department_id), date = String(row.date), day = new Date(date + 'T00:00:00Z').getUTCDay();
    if (day === 0 || day === 6 || closed(id, date) || !(Number(row.staff) > 0)) continue;
    const key = id + ':' + date.slice(0, 7);
    const m = months.get(key) || { department_id: id, month: Number(date.slice(5, 7)), fiscal_year: fiscalYear(date), hours: 0, staff: 0 };
    m.hours += dialysisMetrics(row as DialysisCounts).hours;
    m.staff += Number(row.staff);
    months.set(key, m);
  }
  return [...months.values()].map(m => ({ department_id: m.department_id, month: m.month, fiscal_year: m.fiscal_year, np_value: Number((m.hours / (m.staff * 7) * 100).toFixed(2)) }));
}

/** ชั่วโมงการพยาบาลต่อผู้ป่วย 1 รายของ ER แยกตามระดับความเร่งด่วน */
const ER_HOURS = { npE: 3.2, npU: 2.5, npN1: 1, npN2: 0.5 } as const;

/** NP ของ ER ต่อเวร = (Emergent×3.2 + Urgent×2.5 + Non-urgent 1×1 + Non-urgent 2×0.5) ÷ (rnCount × 7) × 100
 *  (rnCount = จำนวน RN ในเวรที่ ER ส่งมากับรายงานเวร ตรงกับค่า NP ในหน้ารายงาน ER ของ VNDR)
 *  NP รายเดือน = ชั่วโมงรวมทั้งเดือน ÷ (rnCount รวมทั้งเดือน × 7) × 100 */
export async function erMonthlyNp(client: Client, id: number, start: string, end: string): Promise<{ months: MonthNp[]; shifts: Record<string, number> }> {
  const reports: Record<string, any>[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from('er_shift_reports').select('report_date,shift,er_data')
      .gte('report_date', start).lt('report_date', end).order('id').range(offset, offset + 999);
    if (error) {
      if (/er_shift_reports/.test(String(error.message))) return { months: [], shifts: {} };
      throw error;
    }
    reports.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  const months = new Map<string, { month: number; fiscal_year: number; hours: number; rn: number }>();
  const shifts = new Map<string, { hours: number; rn: number }>();
  for (const report of reports) {
    const er = report.er_data && typeof report.er_data === 'object' ? report.er_data : null;
    const rn = Number(er?.rnCount);
    if (!er || !(rn > 0) || !Object.keys(ER_HOURS).some(key => Number.isFinite(Number(er[key])))) continue;
    const date = String(report.report_date), hours = Object.entries(ER_HOURS).reduce((sum, [k, h]) => sum + (Number(er[k]) || 0) * h, 0);
    const m = months.get(date.slice(0, 7)) || { month: Number(date.slice(5, 7)), fiscal_year: fiscalYear(date), hours: 0, rn: 0 };
    m.hours += hours; m.rn += rn; months.set(date.slice(0, 7), m);
    const sh = shifts.get(String(report.shift)) || { hours: 0, rn: 0 };
    sh.hours += hours; sh.rn += rn; shifts.set(String(report.shift), sh);
  }
  const np = (x: { hours: number; rn: number }) => Number((x.hours / (x.rn * 7) * 100).toFixed(2));
  return {
    months: [...months.values()].map(m => ({ department_id: id, month: m.month, fiscal_year: m.fiscal_year, np_value: np(m) })),
    shifts: Object.fromEntries([...shifts].map(([shift, x]) => [shift, np(x)])),
  };
}
