import { NextRequest, NextResponse } from 'next/server';
import { currentUser, db, fail } from '@/lib/audits/chartServer';
import { monthlyProductivity, productivityCompleteness, type DailyProductivity } from '@/lib/productivityReport';

import {NP_REPORT_START, NP_REPORT_END} from '@/lib/monthlyNpRoster';
import { dialysisMetrics, isDialysis, isEr, type DialysisCounts } from '@/lib/dialysisStats';

export const dynamic = 'force-dynamic';

// Aggregate report only. All approved signed-in roles may read every department.
// No patient identifiers, staffing names, or mutations are exposed here.
export async function GET(request: NextRequest) {
  try {
    if (!await currentUser()) return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ', 401);
    const value = request.nextUrl.searchParams.get('fiscal_year') || '';
    if (!/^25\d{2}$/.test(value) || Number(value) > 2570) return fail('ปีงบประมาณไม่ถูกต้อง');
    const year = Number(value);
    const client = db();
    const rows: Record<string, any>[] = [];
    // Page every source; Supabase's default row limit must not truncate a fiscal year.
    for (let offset = 0; ; offset += 1000) {
      let query = year === 2570
        ? client.from('daily_staffing').select('id,department_id,date,shift,np').gte('date', NP_REPORT_START).lt('date', NP_REPORT_END)
        : client.from('nursing_kpi_data').select('id,fiscal_year,month,department_id,nhppd_value,np_value').eq('fiscal_year', year);
      const { data, error } = await query.order('id').range(offset, offset + 999);
      if (error) throw error;
      rows.push(...(data || []));
      if ((data || []).length < 1000) break;
    }
    const departments: Record<string, string> = {};
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await client.from('departments').select('id,Department').order('id').range(offset, offset + 999);
      if (error) throw error;
      for (const department of data || []) departments[String(department.id)] = department.Department;
      if ((data || []).length < 1000) break;
    }
    const values: Record<string, any>[] = year === 2570 ? productivityCompleteness(rows as DailyProductivity[], monthlyProductivity(rows as DailyProductivity[])) : rows;
    // ไตเทียม: ไม่มีสถิติรายเวร ใช้ยอดรายวัน (dialysis_daily_stats) เหมือนหน้าหน่วยงาน
    if (year === 2570) {
      const dialysisIds = Object.entries(departments).filter(([, name]) => isDialysis(name)).map(([id]) => Number(id));
      if (dialysisIds.length) values.push(...await dialysisMonthlyNp(client, dialysisIds));
      // ER: ภาระงานจากรายงานเวร ER (er_shift_reports) ÷ อัตรากำลังเวรเดียวกันใน daily_staffing
      const erId = Object.entries(departments).find(([, name]) => isEr(name))?.[0];
      if (erId) {
        const er = await erMonthlyNp(client, Number(erId));
        if (er.length) values.splice(0, values.length, ...values.filter(row => String(row.department_id) !== erId), ...er);
      }
    }
    const items = values.map(row => ({
      ...row,
      np_value: row.np_value == null ? null : Number(row.np_value),
      department_name: departments[String(row.department_id)] || `หน่วยงาน ${row.department_id}`,
    }));
    return NextResponse.json({ items, source: year === 2570 ? 'monthly-statistics' : 'nursing_kpi_data' }, {headers: {'Cache-Control': 'no-store'}});
  } catch (error) {
    console.error('Productivity report read failed', {code: (error as {code?: string})?.code || 'configuration'});
    return fail('อ่านข้อมูล Productivity ไม่สำเร็จ กรุณาตรวจการตั้งค่า Supabase ฝั่งเซิร์ฟเวอร์และสิทธิ์อ่านตาราง', 500);
  }
}

/** NP รายเดือนของไตเทียม = ชั่วโมงการพยาบาลรวม ÷ (อัตรากำลัง × 7) × 100 เฉพาะวันราชการที่บันทึกอัตรากำลัง */
async function dialysisMonthlyNp(client: ReturnType<typeof db>, ids: number[]) {
  const stats: Record<string, any>[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from('dialysis_daily_stats').select('*').in('department_id', ids)
      .gte('date', NP_REPORT_START).lt('date', NP_REPORT_END).order('date').range(offset, offset + 999);
    if (error) {
      if (/dialysis_daily_stats/.test(String(error.message))) return [];
      throw error;
    }
    stats.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  const { data: holidays, error: holidayError } = await client.from('staffing_holidays').select('holiday_date,department_id')
    .eq('active', true).gte('holiday_date', NP_REPORT_START).lt('holiday_date', NP_REPORT_END);
  if (holidayError) throw holidayError;
  const closed = (id: number, date: string) => (holidays || []).some(h => h.holiday_date === date && (h.department_id == null || Number(h.department_id) === id));
  const months = new Map<string, { department_id: number; month: number; hours: number; staff: number }>();
  for (const row of stats) {
    const id = Number(row.department_id), date = String(row.date), day = new Date(date + 'T00:00:00Z').getUTCDay();
    if (day === 0 || day === 6 || closed(id, date) || !(Number(row.staff) > 0)) continue;
    const key = id + ':' + date.slice(0, 7);
    const m = months.get(key) || { department_id: id, month: Number(date.slice(5, 7)), hours: 0, staff: 0 };
    m.hours += dialysisMetrics(row as DialysisCounts).hours;
    m.staff += Number(row.staff);
    months.set(key, m);
  }
  return [...months.values()].map(m => ({ department_id: m.department_id, month: m.month, fiscal_year: 2570, np_value: Number((m.hours / (m.staff * 7) * 100).toFixed(2)) }));
}

/** ชั่วโมงการพยาบาลต่อผู้ป่วย 1 รายของ ER แยกตามระดับความเร่งด่วน */
const ER_HOURS = { npE: 3.2, npU: 2.5, npN1: 1, npN2: 0.5 } as const;

/** NP ของ ER ต่อเวร = (Emergent×3.2 + Urgent×2.5 + Non-urgent 1×1 + Non-urgent 2×0.5) ÷ ((RN+TN) × 7) × 100
 *  แล้วเฉลี่ยเวรในวัน และเฉลี่ยวันในเดือน แบบเดียวกับหอผู้ป่วยอื่น */
async function erMonthlyNp(client: ReturnType<typeof db>, id: number) {
  const reports: Record<string, any>[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from('er_shift_reports').select('report_date,shift,er_data')
      .gte('report_date', NP_REPORT_START).lt('report_date', NP_REPORT_END).order('id').range(offset, offset + 999);
    if (error) {
      if (/er_shift_reports/.test(String(error.message))) return [];
      throw error;
    }
    reports.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  const staff = new Map<string, number>();
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from('daily_staffing').select('date,shift,rn_count,tn_count').eq('department_id', id)
      .gte('date', NP_REPORT_START).lt('date', NP_REPORT_END).order('id').range(offset, offset + 999);
    if (error) throw error;
    for (const row of data || []) staff.set(row.date + '|' + row.shift, (Number(row.rn_count) || 0) + (Number(row.tn_count) || 0));
    if ((data || []).length < 1000) break;
  }
  const shifts: DailyProductivity[] = [];
  for (const report of reports) {
    const people = staff.get(report.report_date + '|' + report.shift) || 0;
    const er = report.er_data && typeof report.er_data === 'object' ? report.er_data : null;
    if (!er || people <= 0) continue;
    const counts = Object.keys(ER_HOURS).map(key => Number(er[key]));
    if (!counts.some(Number.isFinite)) continue;
    const hours = Object.entries(ER_HOURS).reduce((sum, [key, h]) => sum + (Number(er[key]) || 0) * h, 0);
    shifts.push({ department_id: id, date: report.report_date, shift: report.shift, np: hours / (people * 7) * 100 } as DailyProductivity);
  }
  return monthlyProductivity(shifts);
}
