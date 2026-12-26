import { readmitAttributor } from '@/lib/readmitAttribution';
import { NextRequest, NextResponse } from 'next/server';
import { currentUser, db, fail, unexpected } from '@/lib/audits/chartServer';
import { monthlyProductivity, zeroNpIds, type DailyProductivity } from '@/lib/productivityReport';
import { aggregateNursingAudits, reportPercent } from '@/lib/audits/report';
import { aggregateIvCare, ivPercent } from '@/lib/ivCareReport';
import { isRevisitReportUnit } from '@/lib/revisitUnits';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ปีงบประมาณที่คำนวณอัตโนมัติจากข้อมูลในระบบ (ต.ค. 2569 – ก.ย. 2570)
const FY = 2570, START = '2026-10-01', END = '2027-10-01', START_M = '2026-10', END_M = '2027-10';
type Row = Record<string, any>;

async function readAll(table: string, columns: string, apply: (q: any) => any) {
  const rows: Row[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await apply(db().from(table).select(columns)).order('id').range(offset, offset + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return rows;
  }
}
const safe = <T,>(p: Promise<T>) => p.catch((e) => { console.error('KPI auto source failed', (e as { code?: string })?.code ?? e); return null; });
const round = (v: number | null) => (v === null || !Number.isFinite(v) ? null : Number(v.toFixed(2)));
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

/** ค่าอัตโนมัติ (ปีงบ 2570) ของตัวชี้วัดที่ระบบมีข้อมูลอยู่แล้ว · key = kpis.id */
async function autoValues(): Promise<Record<number, { value: number; note: string; operator?: string }>> {
  const approved = (q: any) => q.eq('status', 'approved');
  const [np, audits, wp, ivSum, ivInc, fallInc, fallSum, psSum, psInc, raInc, raSum, depts] = await Promise.all([
    safe(readAll('daily_staffing', 'id,department_id,date,np', (q) => q.gte('date', START).lt('date', END))),
    safe(readAll('nursing_chart_audits', '*', (q) => approved(q).gte('audit_month', START_M).lt('audit_month', END_M))),
    safe(readAll('wp_qa_records', 'id,total_evaluated,total_practiced', (q) => approved(q).gte('audit_month', START_M).lt('audit_month', END_M))),
    safe(readAll('iv_care_monthly_summaries', 'id,department_id,audit_month,total_sites,total_punctures,first_attempt_punctures,total_infusion_days,status', (q) => approved(q).gte('audit_month', START_M).lt('audit_month', END_M))),
    safe(readAll('iv_care_complications', 'id,department_id,record_date,complication,grade,status', (q) => approved(q).gte('record_date', START).lt('record_date', END))),
    safe(readAll('fall_incident_records', 'id,severity', (q) => approved(q).gte('incident_date', START).lt('incident_date', END))),
    safe(readAll('fall_monthly_summary', 'id,fiscal_year,month', (q) => approved(q).in('fiscal_year', [FY - 1, FY]))),
    safe(readAll('pressure_sore_monthly_summaries', 'id,surveillance_patient_days', (q) => approved(q).gte('month', START_M).lt('month', END_M))),
    safe(readAll('pressure_sore_incident_records', 'id,wound_level', (q) => approved(q).gte('wound_found_date', START).lt('wound_found_date', END))),
    safe(readAll('readmit_incident_records', 'id,department_id,admit_date,discharge_ward', (q) => approved(q).gte('admit_date', START).lt('admit_date', END))),
    safe(readAll('readmit_monthly_summary', 'id,department_id,fiscal_year,month,prev_month_discharges', (q) => approved(q).in('fiscal_year', [FY - 1, FY]))),
    safe(readAll('departments', 'id,Department', (q) => q)),
  ]);
  // หอวิกฤต CCU/MICU/NICU/PICU/RCU/SICU รายงานเป็น Revisit จึงไม่นับใน Re-admit
  const revisitIds = new Set((depts ?? []).filter((d) => isRevisitReportUnit(d.Department)).map((d) => String(d.id)));
  const out: Record<number, { value: number; note: string; operator?: string }> = {};
  const put = (id: number, v: number | null, note: string, operator?: string) => { const r = round(v); if (r !== null) out[id] = { value: r, note, operator }; };

  // Productivity: NP รายเดือนต่อหน่วยงาน (สูตรเดียวกับรายงาน) → ค่าเฉลี่ยทั้งปีต่อหน่วยงาน
  if (np?.length) {
    const byDept = new Map<string, number[]>();
    for (const m of monthlyProductivity(np as DailyProductivity[], zeroNpIds(depts ?? []))) byDept.set(String(m.department_id), [...(byDept.get(String(m.department_id)) ?? []), m.np_value]);
    const unitAvg = [...byDept.values()].map((v) => mean(v)!).filter((v) => Number.isFinite(v));
    if (unitAvg.length) {
      put(144, (unitAvg.filter((v) => v >= 90 && v <= 110).length / unitAvg.length) * 100, `หน่วยงาน NP 90–110 ${unitAvg.filter((v) => v >= 90 && v <= 110).length}/${unitAvg.length}`);
      put(164, mean(unitAvg), `ค่าเฉลี่ย NP ${unitAvg.length} หน่วยงาน`);
    }
  }
  // Audit เวชระเบียน: คะแนน APIE รวม (เฉลี่ย A/P/I/E แบบเดียวกับรายงาน Audit Chart)
  if (audits?.length) {
    const { items } = aggregateNursingAudits(audits);
    const parts = ['a', 'p', 'i', 'e'].map((g) => reportPercent(items, g)).filter((v): v is number => v !== null);
    put(157, mean(parts), `Audit ${audits.length} ฉบับ`);
  }
  // WP QA: จำนวนที่ปฏิบัติ ÷ จำนวนที่ประเมิน
  if (wp?.length) {
    const ev = wp.reduce((t, r) => t + (Number(r.total_evaluated) || 0), 0), pr = wp.reduce((t, r) => t + (Number(r.total_practiced) || 0), 0);
    if (ev > 0) put(165, (pr / ev) * 100, `ปฏิบัติ ${pr}/${ev}`);
  }
  // IV Care: ภาวะแทรกซ้อน (สูตรเดียวกับรายงาน IV Care)
  if (ivSum?.length) {
    const rows = aggregateIvCare(ivSum, ivInc ?? [], false).items;
    put(158, ivPercent(rows, 'phlebitis', 'overall'), 'Phlebitis ระดับ 3–4');
    put(159, ivPercent(rows, 'extravasation', 'overall'), 'Extravasation');
    put(160, ivPercent(rows, 'infiltration', 'overall'), 'Infiltration');
  }
  // Fall: ร้อยละของการพลัดตกหกล้มที่รุนแรงระดับ E–I (เป้า 0)
  if (fallInc && (fallInc.length || fallSum?.some((r) => (Number(r.fiscal_year) - 543 === 2026 && Number(r.month) >= 10) || (Number(r.fiscal_year) - 543 === 2027 && Number(r.month) < 10)))) {
    const severe = fallInc.filter((r) => ['E', 'F', 'G', 'H', 'I'].includes(String(r.severity || '').toUpperCase())).length;
    put(21, fallInc.length ? (severe / fallInc.length) * 100 : 0, `ระดับ E–I ${severe}/${fallInc.length} ครั้ง`, '<=');
  }
  // Pressure sore ระดับ 2–4 ต่อ 1,000 วันนอน
  if (psSum?.length) {
    const days = psSum.reduce((t, r) => t + (Number(r.surveillance_patient_days) || 0), 0);
    const cases = (psInc ?? []).filter((r) => ['2', '3', '4'].includes(String(r.wound_level))).length;
    if (days > 0) put(20, (cases / days) * 1000, `${cases} ราย / ${days} วันนอน`);
  }
  // Re-admit: จำนวนราย ÷ จำหน่ายเดือนก่อน × 100 (เฉพาะเดือนที่มีตัวหาร)
  if (raSum?.length) {
    const den = new Map<string, number>();
    for (const r of raSum) { if (revisitIds.has(String(r.department_id))) continue; const p = `${Number(r.fiscal_year) - 543}-${String(r.month).padStart(2, '0')}`; if (p >= START_M && p < END_M && Number(r.prev_month_discharges) > 0) den.set(`${r.department_id}|${p}`, Number(r.prev_month_discharges)); }
    const total = [...den.values()].reduce((a, b) => a + b, 0);
    // Re-admit นับให้หน่วยงานที่จำหน่ายครั้งก่อน
    const attribute = readmitAttributor(depts ?? []);
    const cases = (raInc ?? []).map((r): Row => ({ ...r, department_id: attribute(r).department_id })).filter((r) => den.has(`${r.department_id}|${String(r.admit_date).slice(0, 7)}`)).length;
    if (total > 0) put(161, (cases / total) * 100, `${cases} ราย / จำหน่าย ${total} (ไม่รวม Revisit ICU / ER)`);
  }
  return out;
}

const OP: Record<string, string> = { '≥': '>=', '≤': '<=', '=>': '>=', '=<': '<=', '==': '=' };

// ตัวชี้วัด + ผลที่บันทึก (อ่านฝั่งเซิร์ฟเวอร์) และเติมค่าปีงบ 2570 ที่คำนวณจากข้อมูลในระบบ
export async function GET(request: NextRequest) {
  try {
    if (!await currentUser()) return fail('กรุณาเข้าสู่ระบบ', 401);
    const q = request.nextUrl.searchParams;
    let query = db().from('kpis').select('*, kpi_entries(*)');
    const category = q.get('category'), kpiType = q.get('kpi_type');
    if (category) query = query.eq('category', category);
    if (kpiType) query = query.eq('kpi_type', kpiType);
    const withDepartments = q.get('departments') === '1';
    const [{ data, error }, auto, deps] = await Promise.all([query, autoValues(), withDepartments ? db().from('departments').select('id,Department') : Promise.resolve(null)]);
    if (error) return unexpected(error);
    const items = (data ?? []).map((k: Row) => {
      const operator = k.operator && String(k.operator).trim() ? OP[String(k.operator).trim()] ?? String(k.operator).trim() : null;
      const a = auto[Number(k.id)], entries: Row[] = Array.isArray(k.kpi_entries) ? k.kpi_entries : [];
      const hasManual = entries.some((e) => Number(e.year) === FY);
      const extra = a && !hasManual ? [{ id: `auto-${k.id}`, kpi_id: k.id, department_id: null, year: FY, month: null, value: a.value, source: 'auto', note: a.note }] : [];
      return { ...k, operator: a?.operator && !operator ? a.operator : operator, auto_source: a && !hasManual ? a.note : null, kpi_entries: [...entries, ...extra] };
    });
    const departments = deps && !deps.error ? (deps.data ?? []).map((d: Row) => ({ id: Number(d.id), name: String(d.Department ?? '') })) : undefined;
    return NextResponse.json({ items, ...(departments ? { departments } : {}) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}
