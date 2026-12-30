import { NextRequest, NextResponse } from 'next/server';
import { canRead, currentUser, db, fail, unexpected } from '@/lib/audits/chartServer';
import { aggregateNursingAudits } from '@/lib/audits/report';
import { resolveAuditType } from '@/lib/auditFormType';
import { NQA_DIMS } from '@/lib/nqaKpis';
import { currentFiscalYear, passOf } from '@/lib/nqaEval';
import { readmitAttributor } from '@/lib/readmitAttribution';
import { aggregateIvCare, ivFraction } from '@/lib/ivCareReport';
import { MATERIAL_KEYS, PERSONNEL_MONEY_KEYS, sum, type ExpenseDoc, type RepairsDoc } from '@/lib/unitBudget';
import { isRevisitReportUnit } from '@/lib/revisitUnits';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ค่าอัตโนมัติของตัวชี้วัด 6 มิติจาก Audit chart: ปีงบ 2570 ขึ้นไป (เฉพาะที่อนุมัติแล้ว) + ปีงบ 2567–2569 จากข้อมูลเดิม audit_chart_data (หน่วยงาน IPD)
// 5-2 ความสมบูรณ์ของบันทึกทางการพยาบาล = คะแนนทั้งฉบับ (A+P+I+E+D/C) ÷ คะแนนเต็ม × 100
// 5-4 การใช้กระบวนการพยาบาล = คะแนน A+P+I+E ÷ คะแนนเต็ม × 100
// ฝ่ายการ (department_id 0): 5-2, 5-4 = ภาพรวมทุกหน่วยงาน · 5-1, 5-3 = ร้อยละของหน่วยงานที่ผ่านเป้าหมายของ 5-2, 5-4
const ALL = ['a', 'p', 'i', 'e', 'd_c', 'n'] /* n = ส่วน N ของแบบฟอร์มเดิม (ปี 2570 ไม่มี) */, APIE = ['a', 'p', 'i', 'e'];
const target = (key: string) => NQA_DIMS.flatMap((d) => d.kpis).find((k) => k.key === key)?.target ?? '';
const sums = (rows: Record<string, number>[], groups: string[]) => {
  let s = 0, m = 0;
  for (const r of rows) for (const g of groups) { const max = Number(r[`${g}_max`]), v = Number(r[g]); if (max > 0 && Number.isFinite(v)) { s += v; m += max; } }
  return { s, m };
};
const pct = (rows: Record<string, number>[], groups: string[]) => { const { s, m } = sums(rows, groups); return m > 0 ? (s / m) * 100 : null; };
const fmt = (v: number) => String(Math.round(v * 100) / 100);

export async function GET(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    const dept = Number(request.nextUrl.searchParams.get('department_id') ?? 0);
    if (!Number.isSafeInteger(dept) || dept < 0) return fail('หน่วยงานไม่ถูกต้อง');
    if (dept > 0 && !await canRead(user, dept)) return fail('ไม่มีสิทธิ์หน่วยงานนี้', 403);
    const last = currentFiscalYear(), records: Record<string, unknown>[] = [];
    for (let offset = 0; ; offset += 1000) {
      let q = db().from('nursing_chart_audits').select('*').eq('status', 'approved').gte('audit_month', `${2570 - 544}-10`).lt('audit_month', `${last - 543}-10`);
      if (dept > 0) q = q.eq('department_id', dept);
      const { data, error } = await q.order('id').range(offset, offset + 999);
      if (error) throw error;
      records.push(...(data ?? []));
      if ((data?.length ?? 0) < 1000) break;
    }
    const items = aggregateNursingAudits(records).items as Record<string, number>[];
    // ข้อมูลเดิม 2567–2569: คะแนน A/P/I/E + N + D/C และคะแนนเต็ม total_apie / total_n / total_d_c
    {
      const { data: depts } = await db().from('departments').select('id,Department').limit(1000);
      const ipd = new Set((depts ?? []).filter((d) => resolveAuditType(String(d.Department ?? '')) === 'ipd').map((d) => String(d.id)));
      for (let offset = 0; ; offset += 1000) {
        let q = db().from('audit_chart_data').select('*').gte('fiscal_year', 2567).lt('fiscal_year', 2570);
        if (dept > 0) q = q.eq('department_id', dept);
        const { data, error } = await q.order('department_id').order('fiscal_year').order('month').range(offset, offset + 999);
        if (error) { if (!['42P01', 'PGRST205'].includes(String(error.code))) throw error; break; }
        for (const r of data ?? []) {
          if (!ipd.has(String(r.department_id))) continue;
          const apie = ['a', 'p', 'i', 'e'].reduce((t, g) => t + (Number(r[g] ?? r[g.toUpperCase()]) || 0), 0), max = Number(r.total_apie) || 0;
          if (max <= 0) continue;
          const pick = (...k: string[]) => { for (const x of k) { const v = Number(r[x]); if (r[x] !== null && r[x] !== undefined && r[x] !== '' && Number.isFinite(v)) return v; } return null; };
          const n = pick('n', 'N', 'total_n_score'), nMax = Number(r.total_n) || 0, dc = pick('d_c', 'dc', 'D_C', 'DC', 'd/c'), dcMax = Number(r.total_d_c) || 0;
          items.push({ department_id: Number(r.department_id), fiscal_year: Number(r.fiscal_year), a: apie, a_max: max, p: 0, p_max: 0, i: 0, i_max: 0, e: 0, e_max: 0,
            d_c: dc ?? 0, d_c_max: dc !== null ? dcMax : 0, n: n ?? 0, n_max: n !== null ? nMax : 0 });
        }
        if ((data?.length ?? 0) < 1000) break;
      }
    }
    // รายหอ (เฉพาะฝ่ายการ): ค่า 5-2 / 5-4 ของแต่ละหน่วยงาน
    const names: Record<string, string> = {};
    if (dept === 0) { const { data } = await db().from('departments').select('id,Department').limit(1000); for (const d of data ?? []) names[String(d.id)] = String(d.Department ?? ''); }
    type Ward = { id: number; name: string; values: Record<number, string>; details: Record<number, string> };
    const wards: Record<string, Record<string, Ward>> = {};
    const putWard = (key: string, id: string, year: number, v: number | null, detail: string) => { if (v === null) return; const w = ((wards[key] ??= {})[id] ??= { id: Number(id), name: names[id] || `หน่วยงาน ${id}`, values: {}, details: {} }); w.values[year] = fmt(v); w.details[year] = detail; };
    const values: Record<string, Record<number, string>> = {}, details: Record<string, Record<number, string>> = {};
    const put = (key: string, year: number, v: number | null, detail: string) => { if (v !== null) { (values[key] ??= {})[year] = fmt(v); (details[key] ??= {})[year] = detail; } };
    const nd = (rows: Record<string, number>[], groups: string[]) => { const { s, m } = sums(rows, groups); return `${s.toLocaleString('en-US')}/${m.toLocaleString('en-US')}`; };
    for (const year of [...new Set(items.map((r) => Number(r.fiscal_year)))]) {
      const rows = items.filter((r) => Number(r.fiscal_year) === year);
      put('5-2', year, pct(rows, ALL), nd(rows, ALL));
      put('5-4', year, pct(rows, APIE), nd(rows, APIE));
      if (dept === 0) {
        const ids = [...new Set(rows.map((r) => String(r.department_id)))], units = ids.map((id) => rows.filter((r) => String(r.department_id) === id));
        ids.forEach((id, i) => { putWard('5-2', id, year, pct(units[i], ALL), nd(units[i], ALL)); putWard('5-4', id, year, pct(units[i], APIE), nd(units[i], APIE)); });
        const share = (key: string, groups: string[]) => { const judged = units.map((u) => pct(u, groups)).filter((v): v is number => v !== null); const ok = judged.filter((v) => passOf(target(key), fmt(v))).length; return [judged.length ? (ok / judged.length) * 100 : null, `${ok}/${judged.length}`] as const; };
        put('5-1', year, ...share('5-2', ALL));
        put('5-3', year, ...share('5-4', APIE));
      }
    }
    // 6-2 Re-admit 28 วัน: ราย ÷ จำหน่ายเดือนก่อน × 100 (สูตรเดียวกับรายงาน Re-admit · นับให้หอที่จำหน่ายครั้งก่อน · ไม่รวม Revisit ICU/ER)
    try {
      const all = async (table: string, cols: string, f: (q: any) => any) => { const out: Record<string, any>[] = []; for (let o = 0; ; o += 1000) { const { data, error } = await f(db().from(table).select(cols)).order('id').range(o, o + 999); if (error) throw error; out.push(...(data ?? [])); if ((data?.length ?? 0) < 1000) return out; } };
      const [depts, sums, inc] = await Promise.all([
        all('departments', 'id,Department', (q) => q),
        all('readmit_monthly_summary', 'id,department_id,fiscal_year,month,prev_month_discharges', (q) => q.eq('status', 'approved').gte('fiscal_year', 2569)),
        all('readmit_incident_records', 'id,department_id,admit_date,discharge_ward', (q) => q.eq('status', 'approved').gte('admit_date', `${2570 - 544}-10-01`)),
      ]);
      const revisit = new Set(depts.filter((d) => isRevisitReportUnit(d.Department)).map((d) => String(d.id)));
      const attribute = readmitAttributor(depts as { id: number; Department: string }[]);
      const fyOf = (p: string) => Number(p.slice(0, 4)) + 543 + (Number(p.slice(5, 7)) >= 10 ? 1 : 0);
      const den = new Map<string, number>();
      for (const r of sums) { const id = String(r.department_id); if (revisit.has(id) || (dept > 0 && id !== String(dept))) continue; const p = `${Number(r.fiscal_year) - 543}-${String(r.month).padStart(2, '0')}`; if (Number(r.prev_month_discharges) > 0) den.set(`${id}|${p}`, Number(r.prev_month_discharges)); }
      const caseKeys = inc.map((r) => `${attribute(r as never).department_id}|${String(r.admit_date).slice(0, 7)}`).filter((k) => den.has(k));
      for (let y = 2570; y <= last; y++) {
        const keys = [...den.keys()].filter((k) => fyOf(k.split('|')[1]) === y), d = keys.reduce((t, k) => t + den.get(k)!, 0), c = caseKeys.filter((k) => keys.includes(k)).length;
        if (d > 0) put('6-2', y, (c / d) * 100, `${c}/${d}`);
      }
    } catch (e) { console.error('NQA readmit auto failed', (e as { code?: string })?.code ?? e); }
    // 6-32/6-33/6-35 IV care ปี 2570: Phlebitis (ระดับ 3–4) / Extravasation / Infiltration ÷ จำนวนตำแหน่ง IV × 100
    // ลงไม่ครบ = หน่วยงานที่ลงข้อมูล IV ยังไม่มีสรุปครบทุกเดือนที่ผ่านมาแล้วของปีงบ
    const partial: Record<string, Record<number, boolean>> = {};
    try {
      const all = async (table: string, cols: string, f: (q: any) => any) => { const out: Record<string, any>[] = []; for (let o = 0; ; o += 1000) { let q = f(db().from(table).select(cols)).eq('status', 'approved'); if (dept > 0) q = q.eq('department_id', dept); const { data, error } = await q.order('id').range(o, o + 999); if (error) throw error; out.push(...(data ?? [])); if ((data?.length ?? 0) < 1000) return out; } };
      const [sums, inc] = await Promise.all([
        all('iv_care_monthly_summaries', 'id,department_id,audit_month,total_sites,total_punctures,first_attempt_punctures,total_infusion_days,status', (q) => q.gte('audit_month', '2026-10').lt('audit_month', '2027-10')),
        all('iv_care_complications', 'id,department_id,record_date,complication,grade,status', (q) => q.gte('record_date', '2026-10-01').lt('record_date', '2027-10-01')),
      ]);
      const rows = aggregateIvCare(sums, inc, false).items;
      const now = new Date(), cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const months: string[] = []; for (let d = new Date(Date.UTC(2026, 9, 1)); ; d.setUTCMonth(d.getUTCMonth() + 1)) { const m = d.toISOString().slice(0, 7); if (m >= cur || m >= '2027-10') break; months.push(m); }
      const units = [...new Set(rows.map((r) => String(r.department_id)))];
      const done = new Set(rows.filter((r) => r.has_summary).map((r) => `${r.department_id}:${r.audit_month}`));
      const incomplete = units.length === 0 || units.some((u) => months.some((m) => !done.has(`${u}:${m}`)));
      for (const [key, metric] of [['6-32', 'phlebitis'], ['6-33', 'extravasation'], ['6-35', 'infiltration']] as const) {
        const pairs = rows.map((r) => ivFraction(r, metric)).filter((v): v is { n: number; d: number } => v !== null);
        const n = pairs.reduce((t, v) => t + v.n, 0), d = pairs.reduce((t, v) => t + v.d, 0);
        if (d > 0) { put(key, 2570, (n / d) * 100, `${n.toLocaleString('en-US')}/${d.toLocaleString('en-US')}`); if (incomplete) (partial[key] ??= {})[2570] = true; }
      }
    } catch (e) { console.error('NQA IV care auto failed', (e as { code?: string })?.code ?? e); }
    // วันนอนของหน่วยงาน (ผลรวมจำนวนผู้ป่วยเวรบ่ายรายวัน จากอัตรากำลังรายวัน) ต่อปีงบ · ตัวหารข้อระบุตัวผู้ป่วยผิดคน
    const patientDays: Record<number, number> = {};
    if (dept > 0) try {
      const seen = new Set<string>();
      for (let o = 0; ; o += 1000) {
        const { data, error } = await db().from('daily_staffing').select('id,date,shift,nursing_count').eq('department_id', String(dept)).in('shift', ['เวรบ่าย', 'บ่าย']).gte('date', `${2570 - 544}-10-01`).order('id').range(o, o + 999);
        if (error) throw error;
        for (const r of data ?? []) { const d = String(r.date ?? '').slice(0, 10), n = Number(r.nursing_count); if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || seen.has(d) || !Number.isFinite(n) || n < 0) continue; seen.add(d); const y = Number(d.slice(0, 4)) + 543 + (Number(d.slice(5, 7)) >= 10 ? 1 : 0); patientDays[y] = (patientDays[y] ?? 0) + n; }
        if ((data?.length ?? 0) < 1000) break;
      }
    } catch (e) { console.error('NQA patient days failed', (e as { code?: string })?.code ?? e); }
    // 2-2 คิดต้นทุนการบริการพยาบาล (ฝ่ายการ): หน่วยงานที่ลงแผนงบประมาณครบ (ค่าแรง + ค่าวัสดุ) และมีวันนอน ÷ หน่วยงานที่มีวันนอน × 100
    // รายหอ = ต้นทุนต่อวันนอน (ค่าแรง + ค่าวัสดุ + ซ่อมบำรุง) ÷ วันนอน · เห็นเฉพาะ admin / หัวหน้าพยาบาล (มีเงินเดือนรวมอยู่)
    try {
      const pdBy: Record<string, Record<number, number>> = {}, seen = new Set<string>();
      for (let o = 0; ; o += 1000) {
        let q = db().from('daily_staffing').select('id,department_id,date,shift,nursing_count').in('shift', ['เวรบ่าย', 'บ่าย']).gte('date', `${2569 - 544}-10-01`);
        if (dept > 0) q = q.eq('department_id', String(dept));
        const { data, error } = await q.order('id').range(o, o + 999);
        if (error) throw error;
        for (const r of data ?? []) { const id = String(r.department_id), d = String(r.date ?? '').slice(0, 10), n = Number(r.nursing_count); if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || seen.has(`${id}|${d}`) || !Number.isFinite(n) || n < 0) continue; seen.add(`${id}|${d}`); const y = Number(d.slice(0, 4)) + 543 + (Number(d.slice(5, 7)) >= 10 ? 1 : 0); (pdBy[id] ??= {})[y] = (pdBy[id][y] ?? 0) + n; }
        if ((data?.length ?? 0) < 1000) break;
      }
      let bq = db().from('unit_budgets').select('department_id,fiscal_year,kind,content').in('kind', ['expense', 'repairs']).gte('fiscal_year', 2569);
      if (dept > 0) bq = bq.eq('department_id', dept);
      const { data: budgets, error } = await bq.limit(5000);
      if (error) throw error;
      const cost: Record<string, { lc: number; mc: number; cc: number }> = {};
      for (const b of budgets ?? []) {
        const c = (cost[`${b.department_id}|${b.fiscal_year}`] ??= { lc: 0, mc: 0, cc: 0 });
        if (b.kind === 'expense') { const v = (b.content as ExpenseDoc)?.values ?? {}; c.lc += PERSONNEL_MONEY_KEYS.reduce((t, k) => t + sum(v[k]), 0); c.mc += MATERIAL_KEYS.reduce((t, k) => t + sum(v[k]), 0); }
        else for (const r of (b.content as RepairsDoc)?.rows ?? []) c.cc += (Number(r.material) || 0) + (Number(r.labor) || 0) + (Number(r.ops) || 0);
      }
      // หน่วยงาน: 100 = ลงแผนงบครบและมีวันนอน · ใต้ค่า = ต้นทุนรวม/วันนอน
      if (dept > 0) for (let y = 2569; y <= last; y++) { const pd = pdBy[String(dept)]?.[y] ?? 0, c = cost[`${dept}|${y}`]; if (!pd && !c) continue; const done = pd > 0 && !!c && c.lc > 0 && c.mc > 0; put('2-2', y, done ? 100 : 0, done ? `${Math.round(c.lc + c.mc + c.cc).toLocaleString('en-US')}/${pd.toLocaleString('en-US')}` : !c ? 'ยังไม่ลงแผนงบ' : !pd ? 'ยังไม่มีวันนอน' : c.lc > 0 ? 'ยังไม่มีค่าวัสดุ' : 'ยังไม่มีค่าแรง'); }
      const showCost = dept === 0 && (user.role === 'admin' || user.role === 'head_nurse');
      if (dept === 0) for (let y = 2569; y <= last; y++) {
        const units = Object.keys(pdBy).filter((id) => (pdBy[id][y] ?? 0) > 0);
        if (!units.length) continue;
        let ok = 0;
        for (const id of units) {
          const c = cost[`${id}|${y}`], pd = pdBy[id][y], done = !!c && c.lc > 0 && c.mc > 0;
          if (done) ok++;
          if (showCost) { const w = ((wards['2-2'] ??= {})[id] ??= { id: Number(id), name: names[id] || `หน่วยงาน ${id}`, values: {}, details: {} }); if (done) { w.values[y] = Math.round((c.lc + c.mc + c.cc) / pd).toLocaleString('en-US'); w.details[y] = `${Math.round(c.lc + c.mc + c.cc).toLocaleString('en-US')}/${pd.toLocaleString('en-US')}`; } else w.details[y] = !c ? 'ยังไม่ลงแผนงบ' : c.lc > 0 ? 'ยังไม่มีค่าวัสดุ' : 'ยังไม่มีค่าแรง'; }
        }
        put('2-2', y, (ok / units.length) * 100, `${ok}/${units.length}`);
      }
    } catch (e) { console.error('NQA costing auto failed', (e as { code?: string })?.code ?? e); }
    return NextResponse.json({ partial, patientDays, values, details, wards: Object.fromEntries(Object.entries(wards).map(([k, w]) => [k, Object.values(w).sort((a, b) => a.name.localeCompare(b.name, 'th'))])) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}
