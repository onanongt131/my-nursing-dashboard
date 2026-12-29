import { NextRequest, NextResponse } from 'next/server';
import { canRead, currentUser, db, fail, unexpected } from '@/lib/audits/chartServer';
import { aggregateNursingAudits } from '@/lib/audits/report';
import { reviewMonth } from '@/lib/review/period';
import { monthlyProductivity, zeroNpIds, type DailyProductivity } from '@/lib/productivityReport';
import { buildCells, total, type Incident, type Summary } from '@/lib/readmitAmaReport';
import { readmitAttributor } from '@/lib/readmitAttribution';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ผลตัวชี้วัดรายเดือนที่คำนวณจากข้อมูลที่หน่วยงานลงในระบบ (เฉพาะรายการที่อนุมัติแล้ว) สำหรับแผนปฏิบัติการ
// · audit     = ความสมบูรณ์ของการบันทึกทางการพยาบาล (Audit chart APIE + Audit พิเศษ) คะแนนรวม ÷ คะแนนเต็ม × 100
// · pressure  = แผลกดทับระดับ 2–4 ÷ วันนอนเฝ้าระวัง × 1,000
// · fall      = จำนวนอุบัติการณ์พลัดตกหกล้ม (fallSevere = เฉพาะระดับ E ขึ้นไป)
// · readmit   = อัตรา Re-admit รายเดือน (ราย ÷ จำหน่ายเดือนก่อน × 100) · ร้อยละการลดลงเทียบปีงบก่อนอยู่ในคำอธิบาย
// · np        = Nursing Productivity รายเดือน (สูตรเดียวกับรายงาน Productivity)
// · phlebitis = Phlebitis ระดับ 3–4 · extravasation / infiltration = ทุกระดับ (เกณฑ์เดียวกับรายงาน IV care) ÷ วันให้สารน้ำ (device day) × 1,000
/** note = คำอธิบายตัวเลข (แสดงเมื่อชี้) */
export type AutoCell = { value: number; n: number; d: number; note?: string } | null;
export type AutoSeries = Record<'audit' | 'pressure' | 'phlebitis' | 'extravasation' | 'infiltration' | 'fall' | 'fallSevere' | 'readmit' | 'np', AutoCell[]>;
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
    const [fallSum, fallInc, np, readmit] = await Promise.all([
      // fall_monthly_summary.fiscal_year เก็บเป็นปี พ.ศ. ของเดือนนั้น (ไม่ใช่ปีงบ) · ต.ค.–ธ.ค. ของปีงบ fy อยู่ในปี fy-1
      readAll('fall_monthly_summary', 'id,fiscal_year,month', (x) => x.in('fiscal_year', [fy - 1, fy])),
      readAll('fall_incident_records', 'id,incident_date,severity', (x) => x.gte('incident_date', start).lt('incident_date', end)),
      (async () => { const { data, error } = await db().from('daily_staffing').select('id,department_id,date,np').eq('department_id', String(id)).gte('date', start).lt('date', end).limit(5000); if (error) return []; return (data ?? []) as Record<string, any>[]; })(),
      readmitSeries(id, fy),
    ]);
    const npByMonth = new Map(monthlyProductivity(np as DailyProductivity[], zeroNpIds((await db().from('departments').select('id,Department').eq('id', id)).data ?? [])).map((m) => [m.month, m.np_value]));
    const liveAudit = aggregateNursingAudits(audits.map((r) => ({ ...r, status: 'approved' }))).items as Record<string, any>[];
    const now = new Date(), thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const cell = (n: number, d: number, k: number): AutoCell => (d > 0 ? { value: Math.round((n / d) * k * 100) / 100, n, d } : null);
    const out: AutoSeries = { audit: [], pressure: [], phlebitis: [], extravasation: [], infiltration: [], fall: [], fallSevere: [], readmit, np: [] };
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
      const m = Number(p.slice(5, 7));
      const falls = fallInc.filter((r) => String(r.incident_date).startsWith(p));
      // เดือนที่ผ่านมาแล้ว (ถึงเดือนปัจจุบัน) ที่ไม่มีอุบัติการณ์ = 0 แม้ยังไม่ส่งสรุปรายเดือน
      const hasFall = falls.length > 0 || fallSum.some((r) => `${Number(r.fiscal_year) - 543}-${String(r.month).padStart(2, '0')}` === p) || p <= thisMonth;
      const severe = falls.filter((r) => ['E', 'F', 'G', 'H', 'I'].includes(String(r.severity || '').toUpperCase())).length;
      out.fall.push(hasFall ? { value: falls.length, n: falls.length, d: 0, note: `${falls.length} ครั้ง (ระดับ E ขึ้นไป ${severe})` } : null);
      out.fallSevere.push(hasFall ? { value: severe, n: severe, d: 0, note: `ระดับ E ขึ้นไป ${severe} ครั้ง จากทั้งหมด ${falls.length}` } : null);
      const npv = npByMonth.get(m);
      out.np.push(npv != null && Number.isFinite(npv) ? { value: Math.round(npv * 100) / 100, n: 0, d: 0, note: 'NP เฉลี่ยรายเดือนจากสถิติรายวัน' } : null);
    }
    return NextResponse.json(out, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}

/** อัตรา Re-admit รายเดือนของหน่วยงาน (นับให้หน่วยงานที่จำหน่ายครั้งก่อน เหมือนหน้า KPI dashboard) */
async function readmitSeries(id: number, fy: number): Promise<AutoCell[]> {
  const read = async (table: string, f: (q: any) => any) => {
    const rows: Record<string, any>[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await f(db().from(table).select(table === 'readmit_incident_records' ? 'id,department_id,status,admit_date,discharge_ward' : '*')).eq('status', 'approved').order('id').range(offset, offset + 999);
      if (error) return rows;
      rows.push(...(data ?? []));
      if ((data ?? []).length < 1000) return rows;
    }
  };
  const [inc, sum, deptRes] = await Promise.all([
    read('readmit_incident_records', (q) => q.gte('admit_date', `${fy - 545}-10-01`).lt('admit_date', `${fy - 543}-10-01`)),
    read('readmit_monthly_summary', (q) => q.eq('department_id', id).in('fiscal_year', [fy - 2, fy - 1, fy])),
    db().from('departments').select('id,Department'),
  ]);
  const attribute = readmitAttributor(deptRes.data ?? []);
  const incidents: Incident[] = inc.map((x) => ({ id: x.id, department_id: attribute(x as any).department_id, status: x.status, date: x.admit_date })).filter((x) => Number(x.department_id) === id);
  const summaries: Summary[] = sum.map((x) => ({ department_id: x.department_id, fiscal_year: x.fiscal_year, month: x.month, status: x.status, denominator: x.prev_month_discharges }));
  const base = total(buildCells(fy - 1, [id], incidents, summaries, false), false);
  const cells = buildCells(fy, [id], incidents, summaries, false);
  // ค่าในตาราง = อัตรา Re-admit ของเดือน (ร้อยละ) ใช้เทียบเป้าหมายเช่น < 2 · ร้อยละการลดลงเทียบปีงบก่อนแสดงในคำอธิบาย
  return cells.map((c) => {
    if (c.rate === null) return null;
    const value = Math.round(c.rate * 100) / 100;
    const cut = base.rate !== null && base.rate > 0 ? ` · ปีงบ ${fy - 1} ${base.rate.toFixed(2)}% → ลดลง ${(((base.rate - c.rate) / base.rate) * 100).toFixed(1)}%` : '';
    return { value, n: c.approved, d: Number(c.denominator), note: `Re-admit ${c.approved} ราย ÷ จำหน่ายเดือนก่อน ${c.denominator} × 100 = ${value}%${cut}` };
  });
}
