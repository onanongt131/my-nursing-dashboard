'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { BASE_YEARS, BENCH_NAME, BENCH_YEARS, NQA_DIMS, NQA_ICONS, type NqaDim, type NqaKpi } from '@/lib/nqaKpis';
import { currentFiscalYear, NQA_AUTO, NQA_AUTO_2570_ONLY, NQA_ROLLUP, ratioOf, ratioValue, npInRangePercent, numOf, passOf, trendOf, type Trend } from '@/lib/nqaEval';
import { productivityDepartmentName } from '@/lib/productivityReport';
import { resolveAuditType } from '@/lib/auditFormType';
import { fetchKpis } from '@/lib/kpiReportClient';
import { calculateYearlySummary, checkStatus } from '@/utils/kpiCalculations';
import { useCanExport } from '@/lib/roleContext';

/** 1-1 ตัวชี้วัดวิสัยทัศน์ = ตัวชี้วัดแผนยุทธศาสตร์ (แผนเดิม 2565–2569) ยุทธศาสตร์ที่ 1, 4, 5 · ปี 2567–2569 */
const VISION_STRATEGIES = ['1', '4', '5'], VISION_YEARS = [2567, 2568, 2569];
async function visionPercent(): Promise<{ v: Record<number, string>; d: Record<number, string> }> {
  const v: Record<number, string> = {}, d: Record<number, string> = {};
  const { data } = await fetchKpis().catch(() => ({ data: null }));
  const list = (data ?? []).filter((k: any) => k.departments_id == null && VISION_STRATEGIES.includes(String(k.strategic_id)));
  for (const y of VISION_YEARS) {
    let total = 0, ok = 0;
    for (const k of list) { const a = calculateYearlySummary(k.kpi_entries || [], y, k.Type); if (a === null || a === '-' || a === '' || !Number.isFinite(Number(a))) continue; total++; if (checkStatus(Number(a), k.target_value, k.operator)) ok++; }
    if (total) { v[y] = String(Math.round((ok / total) * 10000) / 100); d[y] = `${ok}/${total}`; }
  }
  return { v, d };
}

/** หน่วยงานบริการผู้ป่วยนอก (ใช้ตัวชี้วัด OPD) · อื่น ๆ = ผู้ป่วยใน (IPD) */
const isErUnit = (name = '') => resolveAuditType(name) === 'er';
/** หอผู้ป่วยเด็ก (PALS) · อื่น ๆ = ผู้ใหญ่ (ACLS) */
const isPedUnit = (name = '') => /กุมาร|เด็ก|ทารก|nicu|picu|sick ?newborn|snb/i.test(name);
/** ข้อหลักคิดจากข้อย่อย: ระดับ E-I ÷ (A-D + E-I) × 100 · [A-D, E-I] */
export const shareKids = (key: string, unit: boolean, opd: boolean): [string, string] | null =>
  key === '6-19' ? ['6-20', '6-21'] : unit && key === '6-14' ? (opd ? ['6-17', '6-18'] : ['6-15', '6-16']) : null;
/** ตัวตั้ง = ผลรวมข้อย่อย (จำนวนครั้ง) · ลงเฉพาะตัวหาร */
const NUM_FROM_KIDS: Record<string, string[]> = { '6-22': ['6-23', '6-24', '6-25'] };
const isOpdUnit = (name = '') => /opd|ผู้ป่วยนอก|ตรวจโรค/i.test(name) || ['er', 'dialysis', 'hbot', 'anesthesia'].includes(resolveAuditType(name));
/** หน่วยงาน: เก็บเฉพาะข้อ IPD หรือ OPD ตามประเภทหน่วยงาน · ข้อหลักที่เหลือข้อย่อยข้อเดียว → ยกข้อย่อยขึ้นเป็นข้อหลัก · เรียงเลขข้อใหม่ */
/** หน่วยงานกด + เลือกข้อย่อยที่ใช้เอง (มาตรฐานรายโรค / แผนจำหน่ายรายโรค) */
export const NQA_CHOOSE = new Set(['4-17', '6-46']);
/** เฉพาะ ER (Triage / EMS) */
const ER_ONLY = new Set(['6-37', '6-38', '6-39', '6-40', '6-41', '6-42']);
/** หน่วยงาน: ข้อหลักที่ไม่ต้องลงผล → ยกข้อย่อยขึ้นเป็นข้อหลัก */
const PROMOTE_UNIT = new Set(['6-4']);
function unitList(kpis: NqaKpi[], opd: boolean, er: boolean, chosen: Set<string>, full: NqaKpi[], ped = false): NqaKpi[] {
  const parentOf = (k: NqaKpi) => { const i = full.findIndex((x) => x.key === k.key); for (let j = i - 1; j >= 0; j--) if (full[j].level === 1) return full[j].key; return ''; };
  const keys = new Set(kpis.map((k) => k.key));
  const other = opd ? /\(IPD\)/ : /\(OPD\)/;
  const out: NqaKpi[] = [];
  for (let i = 0; i < kpis.length; i++) {
    const k = kpis[i];
    if (other.test(k.name) || (ER_ONLY.has(k.key) && !er)) continue;
    if (k.level === 2 && !keys.has(parentOf(k))) { out.push({ ...k, level: 1 }); continue; } // ข้อหลักเป็นของฝ่ายการ → ข้อย่อยของหน่วยงานเป็นข้อหลัก
    if (k.level === 1) {
      let j = i + 1; while (j < kpis.length && kpis[j].level === 2) j++;
      const kids = kpis.slice(i + 1, j), left = kids.filter((x) => !other.test(x.name) && !(ER_ONLY.has(x.key) && !er));
      if (k.key === '4-7') { const pick = left.find((x) => (ped ? /PALS/ : /ACLS/).test(x.name)); if (pick) out.push({ ...pick, level: 1 }); i = j - 1; continue; } // ผู้ใหญ่ ACLS · เด็ก PALS
      if (k.key === '6-13') { const [ei, ...rest] = left; if (ei) out.push({ ...ei, level: 1 }, ...rest); i = j - 1; continue; } // E-I เป็นข้อหลัก · A-D, E-I (IPD/OPD) เป็นข้อย่อย
      if (NQA_CHOOSE.has(k.key)) { out.push(k, ...left.filter((x) => chosen.has(x.key))); i = j - 1; continue; }
      if (left.length === 1 && left.length < kids.length) { out.push({ ...left[0], level: 1 }); i = j - 1; continue; } // เช่น ความพึงพอใจ → (IPD) เป็นข้อหลัก
      if (left.length && (PROMOTE_UNIT.has(k.key) || (k.heading && !NQA_ROLLUP.has(k.key)))) { out.push(...left.map((x) => ({ ...x, level: 1 as const }))); i = j - 1; continue; }
    }
    out.push(k);
  }
  let main = 0, sub = 0;
  return out.map((k) => { if (k.level === 1) { main++; sub = 0; return { ...k, no: String(main) }; } sub++; return { ...k, no: `${main || 1}.${sub}` }; });
}

type Values = Record<string, Record<number, string>>;
type Ward = { id: number; name: string; values: Record<number, string>; details: Record<number, string> };
/** หัวข้อฝ่ายการ → ข้อย่อยที่พับไว้ (เปิดดูภาพรวมและรายหอ) */
const FOLD: Record<string, string> = { '5-1': '5-2', '5-3': '5-4' };
/** ข้อที่กดดูรายหอได้ใต้ตัวเอง (ค่ารายหอไม่เทียบเป้า) · 2-2 ต้นทุนต่อวันนอน */
const WARD_DIRECT = new Set(['2-2']);
const FOLDED = new Set(Object.values(FOLD));
type Nd = Record<string, Record<number, { n: number; d: number }>>;
type Row = NqaKpi & { calc?: boolean; partial?: Record<number, boolean>; numAuto?: Record<number, string>; nd: Record<number, { n: number; d: number }>; benchValue: string; note: string; compare: string; values: Record<number, string>; detail: Record<number, string>; latest: { year: number; value: string } | null; pass: boolean | null; trend: Trend };

/** ตัวชี้วัดคุณภาพการพยาบาล 6 มิติ · ไม่ระบุหน่วยงาน = ระดับฝ่ายการพยาบาล · ระบุ = ตัวชี้วัดของหน่วยงาน (ไม่รวมตัวชี้วัดระดับฝ่ายการ) */
export default function NqaKpiBoard({ departmentId, departmentName }: { departmentId?: number; departmentName?: string }) {
  const canExport = useCanExport();
  const unit = departmentId !== undefined;
  const [stored, setStored] = useState<Values>({});
  const [storedNd, setStoredNd] = useState<Nd>({}); // ตัวตั้ง/ตัวหารที่ลงไว้
  const [ready, setReady] = useState(true);
  const [canEdit, setCanEdit] = useState(false);
  const [canBench, setCanBench] = useState(false), [viewBench, setViewBench] = useState(false); // แก้: admin · ดู: ทุกตำแหน่งยกเว้น staff
  const [goals, setGoals] = useState<Record<string, string>>({}); // Goal ที่แก้แทนค่าในไฟล์
  const [canGoal, setCanGoal] = useState(false); // แก้ค่าเทียบเคียง: admin เท่านั้น
  const [edit, setEdit] = useState(false);
  const [dim, setDim] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const [msg, setMsg] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [benchRaw, setBenchRaw] = useState<Record<string, string>>({}); // ค่าเทียบเคียงที่แก้ไว้ (item → value)
  const benchName = benchRaw._name || BENCH_NAME, benchYear = Number(benchRaw._year) || BENCH_YEARS[2];
  /** ค่าในไฟล์ใช้ได้เฉพาะเมื่อยังเทียบกับ รพ.ชุมพร ในปี 2566–2568 */
  const fileBench = (k: NqaKpi) => (benchName === BENCH_NAME && (BENCH_YEARS as readonly number[]).includes(benchYear) ? k.bench[benchYear - BENCH_YEARS[0]] : '');
  const showC = benchRaw._show === '1'; // แสดงค่าเทียบเคียงในตาราง (admin ติ๊กเลือก)
  const benchLabel = `เทียบเคียง ${benchName} ${benchYear}`;
  const [notes, setNotes] = useState<Record<string, string>>({}); // I รายตัวชี้วัด
  const [chosen, setChosen] = useState<Set<string>>(new Set()); // หน่วยงาน: ข้อย่อยที่เลือกใช้
  const [orgVals, setOrgVals] = useState<Values>({}); // หน่วยงาน: ผลฝ่ายการ ใช้เป็น C
  const [rowEdit, setRowEdit] = useState<Row | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const years = useMemo(() => { const last = Math.max(2570, currentFiscalYear()); return Array.from({ length: last - 2567 + 1 }, (_, i) => 2567 + i); }, []);

  const load = () => fetch(`/api/nqa-results?department_id=${departmentId ?? 0}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => {
    if (!b) return;
    const v: Values = {};
    const nd: Nd = {};
    for (const r of b.rows ?? []) { (v[r.kpi_key] ??= {})[Number(r.year)] = String(r.value); if (r.numerator != null && r.denominator != null) (nd[r.kpi_key] ??= {})[Number(r.year)] = { n: Number(r.numerator), d: Number(r.denominator) }; }
    setStored(v); setStoredNd(nd); setReady(b.ready !== false); setCanEdit(!!b.canEdit); setCanBench(!!b.canBench); setViewBench(!!b.canViewBench || !!b.canBench); setCanGoal(!!b.canGoal); if (Array.isArray(b.goals)) setGoals(Object.fromEntries(b.goals.map((r: { kpi_key: string; value: string }) => [r.kpi_key, r.value])));
    if (Array.isArray(b.chosen)) setChosen(new Set(b.chosen.map(String)));
    if (Array.isArray(b.notes)) setNotes(Object.fromEntries(b.notes.map((r: { kpi_key: string; note: string }) => [r.kpi_key, String(r.note)])));
    if (Array.isArray(b.bench)) setBenchRaw(Object.fromEntries(b.bench.map((r: { item: string; value: string }) => [r.item, String(r.value)])));
  }).catch(() => {});
  useEffect(() => { load(); }, [departmentId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // หน่วยงาน: C = ผลล่าสุดของฝ่ายการ
    if (!unit) return;
    fetch('/api/nqa-results?department_id=0', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => { const v: Values = {}; for (const r of b?.rows ?? []) (v[r.kpi_key] ??= {})[Number(r.year)] = String(r.value); setOrgVals(v); }).catch(() => {});
  }, [unit]);
  const orgLatest = (k: NqaKpi) => { for (const y of [...years].reverse()) { const v = orgVals[k.key]?.[y] ?? ((BASE_YEARS as readonly number[]).includes(y) ? k.base[y - 2567] : ''); if (v && v !== 'NA') return `${v} (${y})`; } return ''; };
  /** ค่าอัตโนมัติจากข้อมูลในระบบ (ฝ่ายการ): 2-1 Nursing Productivity · ค่าที่ลงผลเองใช้ก่อน */
  const [auto, setAuto] = useState<Values>({});
  const [partial, setPartial] = useState<Record<string, Record<number, boolean>>>({}); // ค่าอัตโนมัติที่หน่วยงานยังลงไม่ครบ
  const [patientDays, setPatientDays] = useState<Record<number, number>>({}); // วันนอนหน่วยงานรายปีงบ
  const [autoDetail, setAutoDetail] = useState<Values>({}); // ตัวตั้ง/ตัวหารของค่าอัตโนมัติ
  const [wards, setWards] = useState<Record<string, Ward[]>>({});
  useEffect(() => {
    let live = true;
    const audit = fetch(`/api/nqa-auto?department_id=${departmentId ?? 0}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => { if (b?.wards && live) setWards(b.wards); if (b?.patientDays && live) setPatientDays(b.patientDays); if (b?.partial && live) setPartial(b.partial); return { values: (b?.values ?? {}) as Values, details: (b?.details ?? {}) as Values }; }).catch(() => ({ values: {} as Values, details: {} as Values }));
    const np = unit ? Promise.resolve([] as (readonly [number, { value: string; detail: string } | null])[]) : Promise.all(years.filter((y) => y <= 2570).map(async (y) => {
      const r = await fetch(`/api/productivity-report?fiscal_year=${y}`, { cache: 'no-store' }).catch(() => null);
      const b = r?.ok ? await r.json().catch(() => null) : null;
      return [y, Array.isArray(b?.items) ? npInRangePercent(b.items, y, productivityDepartmentName) : null] as const;
    }));
    const vision = unit ? Promise.resolve({ v: {}, d: {} }) : visionPercent().catch(() => ({ v: {}, d: {} }));
    Promise.all([audit, np, vision]).then(([a, res, vi]) => { if (!live) return; const v: Record<number, string> = {}, d: Record<number, string> = {}; res.forEach(([y, p]) => { if (p) { v[y] = p.value; d[y] = p.detail; } }); setAuto(unit ? a.values : { ...a.values, '2-1': v, '1-1': vi.v }); setAutoDetail(unit ? a.details : { ...a.details, '2-1': d, '1-1': vi.d }); });
    return () => { live = false; };
  }, [unit, years, departmentId]);
  const full = (key: string) => NQA_DIMS.flatMap((d) => d.kpis).find((x) => x.key === key)!;
  const fallback = (k: NqaKpi, y: number) => auto[k.key]?.[y] ?? (!unit && (BASE_YEARS as readonly number[]).includes(y) ? k.base[y - 2567] : '');

  /** ตัวชี้วัดที่แสดง: หน่วยงานไม่รวมตัวชี้วัดระดับฝ่ายการ และหัวข้อที่ไม่มีข้อย่อยเหลือ */
  const dims: (NqaDim & { rows: Row[] })[] = useMemo(() => NQA_DIMS.map((d) => {
    const list = unit ? unitList(d.kpis.filter((k, i) => k.unit && (!k.heading || d.kpis.slice(i + 1).find((x) => x.level === 1 || x.unit)?.level === 2)), isOpdUnit(departmentName), isErUnit(departmentName), chosen, d.kpis, isPedUnit(departmentName)) : d.kpis;
    const rows = list.map((k0, i): Row => {
      let k = goals[k0.key] ? { ...k0, target: goals[k0.key] } : k0;
      const values: Record<number, string> = {}, detail: Record<number, string> = {};
      const at = d.kpis.findIndex((x) => x.key === k.key), end = d.kpis.findIndex((x, j) => j > at && x.level === 1);
      const kids = NQA_ROLLUP.has(k.key) ? d.kpis.slice(at + 1, end < 0 ? undefined : end) : [];
      if (kids.length) k = { ...k, heading: false, target: k.target || kids[0].target };
      const share = shareKids(k.key, unit, isOpdUnit(departmentName));
      const calc = kids.length > 0 || !!share || !!(unit && NQA_AUTO[k.key]?.unit && !NQA_AUTO_2570_ONLY.has(k.key));
      years.forEach((y) => {
        const s = stored[k.key]?.[y];
        if (s === undefined && kids.length) { const ns = kids.map((c) => numOf(stored[c.key]?.[y] ?? fallback(c, y))).filter((n): n is number => n !== null); if (ns.length) { values[y] = String(Math.round((ns.reduce((a, b) => a + b, 0) / ns.length) * 100) / 100); } return; }
        if (s === undefined && share) {
          const [a, b] = share.map((c) => storedNd[c]?.[y]);
          const [va, vb] = share.map((c) => numOf(stored[c]?.[y] ?? fallback(full(c), y)));
          const [x, z] = a && b ? [b.n, a.n + b.n] : va !== null && vb !== null ? [vb, va + vb] : [null, null];
          if (x !== null && z !== null) { values[y] = z > 0 ? String(Math.round((x / z) * 10000) / 100) : '0'; if (a && b) detail[y] = `${x.toLocaleString('en-US')}/${z.toLocaleString('en-US')}`; }
          return;
        }
        const v = s ?? fallback(k, y); if (v) values[y] = v; const d = autoDetail[k.key]?.[y]; if (s === undefined && d && auto[k.key]?.[y] !== undefined) detail[y] = d; const nd = storedNd[k.key]?.[y]; if (s !== undefined && nd) detail[y] = `${nd.n.toLocaleString('en-US')}/${nd.d.toLocaleString('en-US')}`; });
      const nk = NUM_FROM_KIDS[k.key], numAuto = nk ? Object.fromEntries(years.flatMap((y) => { const ns = nk.map((c) => numOf(stored[c]?.[y] ?? '')).filter((n): n is number => n !== null); return ns.length ? [[y, String(ns.reduce((a, b) => a + b, 0))]] : []; })) : undefined;
      if (nk && unit) years.forEach((y) => { const n = numAuto?.[y], pd = patientDays[y]; if (stored[k.key]?.[y] === undefined && n !== undefined && pd > 0) { values[y] = ratioValue(Number(n), pd, 100); detail[y] = `${Number(n).toLocaleString('en-US')}/${pd.toLocaleString('en-US')}`; } });
      const filled = years.filter((y) => numOf(values[y]) !== null);
      const latestYear = [...years].reverse().find((y) => values[y] && values[y] !== 'NA');
      const latest = latestYear ? { year: latestYear, value: values[latestYear] } : null;
      // ข้อหลักที่มีข้อย่อย ไม่มีผลของตัวเอง และไม่ได้คำนวณอัตโนมัติ = ไม่ต้องลงผล (แสดงสีเทา)
      if (!k.heading && k.level === 1 && list[i + 1]?.level === 2 && !Object.keys(values).length && !NQA_AUTO[k.key] && !ratioOf(k)) return { ...k, heading: true, nd: {}, benchValue: benchRaw[k.key] ?? fileBench(k), note: notes[k.key] ?? '', compare: unit ? orgLatest(k) : showC ? benchRaw[k.key] ?? fileBench(k) : '', values, detail, latest: null, pass: null, trend: null };
            return { ...k, partial: Object.fromEntries(years.filter((y) => partial[k.key]?.[y] && stored[k.key]?.[y] === undefined).map((y) => [y, true])), calc: calc || !!(nk && unit), numAuto, nd: storedNd[k.key] ?? {}, benchValue: benchRaw[k.key] ?? fileBench(k), note: notes[k.key] ?? '', compare: unit ? orgLatest(k) : showC ? benchRaw[k.key] ?? fileBench(k) : '', values, detail, latest, pass: latest ? passOf(k.target, latest.value) : null, trend: trendOf(k.target, filled.map((y) => ({ year: y, v: numOf(values[y]) as number }))) };
    });
    return { ...d, rows };
  }), [showC, goals, departmentName, chosen, partial, patientDays, stored, storedNd, auto, autoDetail, benchRaw, notes, orgVals, unit, years]); // eslint-disable-line react-hooks/exhaustive-deps

  const summary = (rows: Row[]) => { const judged = rows.filter((r) => !r.heading && r.pass !== null); return { total: rows.filter((r) => !r.heading).length, passed: judged.filter((r) => r.pass).length, failed: judged.filter((r) => r.pass === false).length }; };
  const shown = dim ? dims.filter((d) => d.no === dim) : dims;
  /** ตัวชี้วัดที่เลือกไว้ (ไม่เลือก = ทั้งหมดที่แสดง) → ใช้กับ Excel */
  const forExcel = picked.size ? dims.map((d) => ({ ...d, rows: d.rows.filter((r) => picked.has(r.key)) })).filter((d) => d.rows.length) : shown;
  const toggle = (keys: string[], on: boolean) => setPicked((p) => { const n = new Set(p); keys.forEach((k) => (on ? n.add(k) : n.delete(k))); return n; });

  const saveGoal = async (key: string, value: string) => {
    setMsg('กำลังบันทึก…');
    const r = await fetch('/api/nqa-results', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: departmentId ?? 0, goal: true, kpi_key: key, value }) });
    const b = await r.json().catch(() => ({}));
    setMsg(r.ok ? '✓ บันทึก Goal แล้ว' : b?.error || 'บันทึกไม่สำเร็จ');
    if (r.ok) await load();
  };
  const saveBench = async (item: string, value: string) => {
    if ((benchRaw[item] ?? '') === value.trim()) return;
    setMsg('กำลังบันทึก…');
    const r = await fetch('/api/nqa-results', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: 0, bench: true, item, value }) });
    const b = await r.json().catch(() => ({}));
    setMsg(r.ok ? '✓ บันทึกแล้ว' : b?.error || 'บันทึกไม่สำเร็จ');
    if (r.ok) await load();
  };
  /** ลงผล 1 ปี: ตัวตั้ง/ตัวหาร (สัดส่วน) หรือค่าผล */
  const saveEntry = async (k: NqaKpi, y: number, e: { value?: string; n?: string; d?: string }) => {
    const r = await fetch('/api/nqa-results', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: departmentId ?? 0, kpi_key: k.key, year: y, value: e.value ?? '', numerator: e.n || undefined, denominator: e.d || undefined }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) setMsg(`${y}: ${b?.error || 'บันทึกไม่สำเร็จ'}`);
    return r.ok;
  };
  const choose = async (key: string, on: boolean) => {
    const r = await fetch('/api/nqa-results', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: departmentId, choose: true, kpi_key: key, on }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(b?.error || 'บันทึกไม่สำเร็จ'); return; }
    setChosen((c) => { const n = new Set(c); if (on) n.add(key); else n.delete(key); return n; });
  };
  const saveNote = async (k: NqaKpi, value: string) => {
    if ((notes[k.key] ?? '') === value.trim()) return true;
    const r = await fetch('/api/nqa-results', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: departmentId ?? 0, note: true, kpi_key: k.key, value }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) setMsg(b?.error || 'บันทึกไม่สำเร็จ');
    return r.ok;
  };
  const save = async (k: NqaKpi, y: number) => {
    const id = `${k.key}|${y}`, v = draft[id];
    if (v === undefined) return;
    const before = stored[k.key]?.[y] ?? fallback(k, y);
    if (v.trim() === (before ?? '')) return;
    setMsg('กำลังบันทึก…');
    const r = await fetch('/api/nqa-results', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: departmentId ?? 0, kpi_key: k.key, year: y, value: v }) });
    const b = await r.json().catch(() => ({}));
    setMsg(r.ok ? '✓ บันทึกแล้ว' : b?.error || 'บันทึกไม่สำเร็จ');
    if (r.ok) { await load(); setDraft((d) => { const n = { ...d }; delete n[id]; return n; }); }
  };

  const title = unit ? `ตัวชี้วัดคุณภาพการพยาบาล 6 มิติ ของหน่วยงาน${departmentName ? ` ${departmentName}` : ''}` : 'ตัวชี้วัดคุณภาพการพยาบาลในภาพรวมขององค์กรพยาบาล 6 มิติ';

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-slate-800">{title}</p>
          <p className="text-xs text-slate-500">{unit ? 'เฉพาะตัวชี้วัดที่หน่วยงานวัดได้เอง (ไม่รวมตัวชี้วัดระดับฝ่ายการ เช่น "ร้อยละของหน่วยงาน…")' : `ผลปี 2567–2569 จากไฟล์ตัวชี้วัดกลุ่มการ QA · ปี 2570 ขึ้นไปลงผลในระบบ${showC ? ` · ${benchLabel}` : ""}`} · Trend คิดจากปี 2567 ถึงปีล่าสุดที่มีผล</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {msg && <span className={`text-xs ${msg.startsWith('✓') ? 'text-emerald-600' : msg.startsWith('กำลัง') ? 'text-slate-500' : 'text-rose-600'}`}>{msg}</span>}
          {canEdit && <button type="button" onClick={() => setEdit((e) => !e)} className={`rounded-xl border px-4 py-2 text-sm font-bold ${edit ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>{edit ? '✓ เสร็จสิ้นการลงผล' : '✏️ ลงผล'}</button>}
          <button type="button" onClick={() => setPicking((v) => !v)} className={`rounded-xl border px-4 py-2 text-sm font-bold ${picking ? 'border-purple-300 bg-purple-50 text-purple-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>☑️ เลือกตัวชี้วัด{picked.size ? ` (${picked.size})` : ''}</button>
          {picked.size > 0 && <button type="button" onClick={() => setPicked(new Set())} className="text-xs font-semibold text-slate-500 underline">ล้างที่เลือก</button>}
          {canExport && <><button type="button" onClick={() => setPreview(true)} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800">⬇️ Excel{picked.size ? ` (${picked.size} ตัว)` : ''}</button></>}
        </div>
      </div>
      {viewBench && !unit && (canBench ? <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-sm">
        <label className="flex items-center gap-1.5 font-semibold text-amber-900"><input type="checkbox" checked={showC} onChange={(e) => saveBench('_show', e.target.checked ? '1' : '')} className="h-4 w-4 accent-amber-600" />แสดงค่าเทียบเคียงในตาราง</label>
        <span className={`font-semibold text-amber-900 ${showC ? '' : 'opacity-50'}`}>🏥 เทียบเคียงกับ</span>
        <input aria-label="ชื่อโรงพยาบาลที่เทียบเคียง" defaultValue={benchName} key={`n-${benchName}`} maxLength={80} onBlur={(e) => saveBench('_name', e.target.value === BENCH_NAME ? '' : e.target.value)} className="w-56 rounded-md border border-amber-200 bg-white px-2 py-1" />
        <span className="font-semibold text-amber-900">ปี</span>
        <input aria-label="ปีที่เทียบเคียง" defaultValue={benchYear} key={`y-${benchYear}`} maxLength={4} inputMode="numeric" onBlur={(e) => saveBench('_year', Number(e.target.value) === BENCH_YEARS[2] ? '' : e.target.value)} className="w-20 rounded-md border border-amber-200 bg-white px-2 py-1 text-center" />
        <span className="text-xs text-amber-800">พิมพ์ชื่อ รพ. และปีในกล่อง แล้วคลิกนอกกล่องเพื่อบันทึก · ค่า C รายข้อแก้ที่ปุ่ม ✏️ ลงผล · เปลี่ยนโรงพยาบาลหรือปีแล้ว ค่าจากไฟล์ (รพ.ชุมพร) จะไม่แสดง</span>
      </div> : <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-sm">
        <span className="flex items-center gap-1.5 font-semibold text-amber-900"><input type="checkbox" checked={showC} disabled readOnly aria-label="แสดงค่าเทียบเคียงในตาราง (admin เป็นผู้เลือก)" className="h-4 w-4 accent-amber-600" />แสดงค่าเทียบเคียงในตาราง</span>
        <span className={`font-semibold text-amber-900 ${showC ? '' : 'opacity-50'}`}>🏥 เทียบเคียงกับ</span>
        <span className="rounded-md border border-amber-200 bg-white px-2 py-1">{benchName}</span>
        <span className="font-semibold text-amber-900">ปี</span>
        <span className="rounded-md border border-amber-200 bg-white px-3 py-1 tabular-nums">{benchYear}</span>
        <span className="text-xs text-amber-800">ผู้ดูแลระบบ (admin) เป็นผู้เลือกโรงพยาบาล ปี และการแสดงค่าเทียบเคียง</span>
      </div>)}
      {!ready && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">ยังไม่มีตาราง nqa_kpi_results — รันไฟล์ supabase/nqa_kpi_results.sql ใน Supabase ก่อนลงผล</p>}

      <div className="@container w-full min-w-0">
        <div className="grid grid-cols-1 gap-3 @[620px]:grid-cols-2 @[1100px]:grid-cols-3">
          {dims.map((d) => { const s = summary(d.rows), pct = s.total ? Math.round((s.passed / s.total) * 100) : 0;
            return (
              <button key={d.no} type="button" onClick={() => setDim(dim === d.no ? null : d.no)} className={`min-w-0 rounded-2xl border-2 bg-white p-4 text-left shadow-sm transition hover:border-purple-300 ${dim === d.no ? 'border-purple-500 ring-2 ring-purple-100' : 'border-slate-200/80'}`}>
                <div className="flex items-start gap-3"><span className="rounded-xl bg-slate-50 p-2 text-2xl" aria-hidden>{NQA_ICONS[d.no]}</span><div className="min-w-0"><p className="text-xs font-bold text-purple-600">หมวด {d.no}</p><p className="text-sm font-bold text-slate-800">{d.name}</p></div></div>
                <div className="mt-3 grid grid-cols-3 border-t border-slate-100 pt-3 text-center">
                  <div><p className="text-[11px] text-slate-500">ทั้งหมด</p><p className="text-xl font-extrabold text-slate-700">{s.total}</p></div>
                  <div><p className="text-[11px] text-emerald-600">ผ่าน</p><p className="text-xl font-extrabold text-emerald-600">{s.passed}</p></div>
                  <div><p className="text-[11px] text-rose-600">ไม่ผ่าน</p><p className="text-xl font-extrabold text-rose-600">{s.failed}</p></div>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-purple-600 to-indigo-600" style={{ width: `${pct}%` }} /></div>
              </button>
            ); })}
        </div>
      </div>
      <p className="text-xs text-slate-500">ผ่าน/ไม่ผ่าน คิดจากผลปีล่าสุดที่มีข้อมูล · ตัวชี้วัดที่ยังไม่มีผลไม่นับเป็นผ่านหรือไม่ผ่าน · กดการ์ดเพื่อดูเฉพาะหมวด{dim ? <button type="button" onClick={() => setDim(null)} className="ml-2 font-semibold text-purple-700 underline">แสดงทุกหมวด</button> : null}</p>

      {picking && <p className="rounded-lg bg-purple-50 px-3 py-2 text-xs text-purple-900">ติ๊กเลือกตัวชี้วัดที่ต้องการ (ติ๊กที่หัวมิติ = เลือกทั้งมิติ) แล้วกด ⬇️ Excel — ในหน้าตัวอย่างตรวจดูก่อนดาวน์โหลดเป็นไฟล์ส่งผลของโรงพยาบาล</p>}
      <NqaTable dims={shown} years={years} unit={unit} edit={edit && canEdit} draft={draft} setDraft={setDraft} onSave={save} picked={picking ? picked : undefined} onPick={toggle} wards={unit ? undefined : wards} benchLabel={unit ? 'ผลฝ่ายการ' : showC ? benchLabel : ''} onRow={canEdit ? setRowEdit : undefined} chooser={unit && canEdit ? { chosen, toggle: choose } : undefined} onBench={!unit && canBench && showC ? saveBench : undefined} />

      {rowEdit && <RowModal row={rowEdit} years={years} unit={unit} canBench={canBench} onGoal={canGoal ? saveGoal : undefined} benchLabel={benchLabel} onEntry={saveEntry} onBench={saveBench} onNote={saveNote} onClose={async () => { setRowEdit(null); await load(); }} />}
      {preview && <ExcelPreview label={benchLabel} title={title} dims={forExcel} years={years} unit={unit} onClose={() => setPreview(false)} fileName={unit ? `nqa6_unit_${departmentId}.xlsx` : 'nqa6_nursing.xlsx'} />}
    </div>
  );
}

function Spark({ t }: { t: Trend }) {
  if (!t) return <span className="text-xs text-slate-300">—</span>;
  const vs = t.points.map((p) => p.v), min = Math.min(...vs), max = Math.max(...vs), w = 52, h = 16;
  const pts = t.points.map((p, i) => `${(i / (t.points.length - 1)) * w},${max === min ? h / 2 : h - 2 - ((p.v - min) / (max - min)) * (h - 4)}`).join(' ');
  const color = t.good === null ? '#64748b' : t.good ? '#059669' : '#e11d48';
  return (
    <span className="inline-flex flex-col items-center gap-0.5" title={t.points.map((p) => `${p.year}: ${p.v}`).join(' · ')}>
      <span className="whitespace-nowrap text-[10px] leading-none font-bold" style={{ color }}>{t.dir === 'up' ? '▲' : t.dir === 'down' ? '▼' : '●'} {t.label}</span>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden><polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />{t.points.map((p, i) => <circle key={p.year} cx={(i / (t.points.length - 1)) * w} cy={max === min ? h / 2 : h - 2 - ((p.v - min) / (max - min)) * (h - 4)} r="1.8" fill={color} />)}</svg>
    </span>
  );
}

function NqaTable({ dims, years, unit, edit, draft, setDraft, onSave, picked, onPick, noBench = false, wards, benchLabel = '', onRow, chooser, onBench, onGoal }: { dims: (NqaDim & { rows: Row[] })[]; years: number[]; unit: boolean; edit: boolean; draft: Record<string, string>; setDraft: (f: (d: Record<string, string>) => Record<string, string>) => void; onSave: (k: NqaKpi, y: number) => void; picked?: Set<string>; onPick?: (keys: string[], on: boolean) => void; noBench?: boolean; wards?: Record<string, Ward[]>; benchLabel?: string; onRow?: (r: Row) => void; chooser?: { chosen: Set<string>; toggle: (key: string, on: boolean) => void }; onBench?: (item: string, value: string) => void; onGoal?: (key: string, value: string) => void }) {
  const showBench = !noBench;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const folding = !!wards;
  const cols = 6 + years.length + (showBench ? 1 : 0) + (picked ? 1 : 0) + (onRow ? 1 : 0);
  return (
    <div className="w-full min-w-0 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[980px] text-sm">
        <thead className="sticky top-0 bg-slate-50 text-xs text-slate-600">
          <tr>{picked && <th className="w-8 px-2 py-2" />}<th className="w-14 px-2 py-2 text-left">ลำดับ</th><th className="min-w-[22rem] px-2 py-2 text-left">ตัวชี้วัด (KPI)</th><th className="w-24 px-2 py-2 text-center">Goal</th>{years.map((y) => <th key={y} className="w-16 px-2 py-2 text-center">{y}</th>)}<th className="w-20 px-2 py-2 text-center" title="Level: ผลปีล่าสุดเทียบเป้าหมาย">Le</th><th className="w-16 px-1 py-2 text-center" title="Trend: แนวโน้มจากปีแรกถึงปีล่าสุดที่มีผล">T</th>{showBench && <th className="w-24 px-2 py-2 text-center" title="Comparison">C<span className="block text-[10px] font-normal">{benchLabel}</span></th>}<th className="w-10 px-1 py-2 text-center" title="Integration: การนำผลไปใช้ / แผนปรับปรุง (คลิกเพื่ออ่าน)">I</th>{onRow && <th className="w-20 px-2 py-2 text-center">ACTION</th>}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {dims.map((d) => (
            <Fragment key={d.no}>
              <tr className="bg-purple-50">{picked && onPick && <td className="px-2 py-2"><input type="checkbox" aria-label={`เลือกทั้งมิติที่ ${d.no}`} checked={d.rows.length > 0 && d.rows.every((r) => picked.has(r.key))} onChange={(e) => onPick(d.rows.map((r) => r.key), e.target.checked)} /></td>}<td colSpan={cols - (picked ? 1 : 0)} className="px-3 py-2 font-bold text-purple-900">{NQA_ICONS[d.no]} มิติที่ {d.no} {d.name}</td></tr>
              {d.rows.length === 0 && <tr><td colSpan={cols} className="px-3 py-3 text-xs text-slate-400">ไม่มีตัวชี้วัดระดับหน่วยงานในมิตินี้</td></tr>}
              {(() => { let par = ''; const subCount: Record<string, number> = {}, allUnit: Record<string, boolean> = {}; d.rows.forEach((r) => { if (r.level === 1) { par = r.key; allUnit[par] = !r.heading && (NQA_ROLLUP.has(r.key) || Object.keys(r.values).length > 0); } /* ข้อใหญ่ที่ไม่มีผล ไม่ต้องพับข้อย่อย */ else if (par) { subCount[par] = (subCount[par] ?? 0) + 1; if (!r.unit) allUnit[par] = false; } }); par = ''; const folds = (key: string) => subCount[key] > 0 && (NQA_CHOOSE.has(key) || (!unit && !FOLD[key] && allUnit[key])); return d.rows.map((k) => { if (k.level === 1) par = k.key; else if (folds(par) && !open.has(`sub:${par}`)) return null; const parent = Object.keys(FOLD).find((p) => FOLD[p] === k.key); if (folding && FOLDED.has(k.key) && parent && !open.has(parent)) return null; const child = FOLD[k.key]; return (
                <Fragment key={k.key}>
                <tr className={k.heading ? 'bg-slate-100/80 text-slate-400' : folding && FOLDED.has(k.key) ? 'bg-sky-50/40' : 'hover:bg-slate-50'}>
                  {picked && onPick && <td className="px-2 py-1.5"><input type="checkbox" aria-label={`เลือก ${k.no} ${k.name}`} checked={picked.has(k.key)} onChange={(e) => onPick([k.key], e.target.checked)} /></td>}
                  <td className={`px-2 py-1.5 text-xs text-slate-500 ${k.level === 2 ? 'pl-5' : ''}`}>{k.no}</td>
                  <td className={`px-2 py-1.5 ${k.heading ? 'font-semibold text-slate-500' : k.level === 2 ? 'pl-5 text-slate-700' : 'font-medium text-slate-800'}`} title={k.formula || undefined}>{k.name}{folding && child && <button type="button" onClick={() => setOpen((o) => { const n = new Set(o); if (n.has(k.key)) n.delete(k.key); else n.add(k.key); return n; })} className="ml-2 whitespace-nowrap rounded-md border border-sky-200 bg-white px-2 py-0.5 print:hidden text-[11px] font-semibold text-sky-700 hover:bg-sky-50">{open.has(k.key) ? '▾ ซ่อนรายหอ' : `▸ ดูอัตรารายหอ${wards?.[child]?.length ? ` (${wards[child].length})` : ''}`}</button>}{folding && WARD_DIRECT.has(k.key) && <button type="button" aria-expanded={open.has(`w:${k.key}`)} onClick={() => setOpen((o) => { const n = new Set(o), id = `w:${k.key}`; if (n.has(id)) n.delete(id); else n.add(id); return n; })} className="ml-2 whitespace-nowrap rounded-md border border-sky-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-50 print:hidden">{open.has(`w:${k.key}`) ? '▾ ซ่อนรายหอ' : '▸ ดูต้นทุนรายหอ'}</button>}{k.level === 1 && folds(k.key) && <button type="button" aria-expanded={open.has(`sub:${k.key}`)} onClick={() => setOpen((o) => { const n = new Set(o), id = `sub:${k.key}`; if (n.has(id)) n.delete(id); else n.add(id); return n; })} className="ml-2 whitespace-nowrap rounded-md border border-sky-200 bg-white px-2 py-0.5 print:hidden text-[11px] font-semibold text-sky-700 hover:bg-sky-50">{open.has(`sub:${k.key}`) ? '▾ ซ่อนข้อย่อย' : `▸ ดูข้อย่อย (${subCount[k.key]})`}</button>}{chooser && NQA_CHOOSE.has(k.key) && <ChoosePicker parent={k} chooser={chooser} />}{NQA_AUTO[k.key]?.[unit ? 'unit' : 'org'] && <GearNote text={NQA_AUTO[k.key].note} />}</td>
                  <td className={`px-2 py-1.5 text-center text-xs font-semibold ${k.heading ? 'text-slate-400' : 'text-slate-700'}`}>{onGoal && !k.heading ? <input aria-label={`Goal ${k.no}`} defaultValue={k.target} key={`g-${k.key}-${k.target}`} maxLength={40} placeholder="—" onBlur={(e) => { const v = e.target.value.trim(); if (v !== k.target) onGoal(k.key, v); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className="w-20 rounded-md border border-purple-200 bg-purple-50/40 px-1.5 py-1 text-center text-xs font-semibold text-slate-700 focus:border-purple-400 focus:bg-white focus:outline-none" /> : k.target || '—'}{k.heading && <span className="block whitespace-nowrap text-[10px] font-normal">ไม่ต้องลงผล</span>}</td>
                  {years.map((y) => {
                    const v = k.values[y] ?? '', id = `${k.key}|${y}`;
                    // ยังไม่มีผลก่อน 2569 → "เริ่มเก็บปี …" (ไม่มีผลเลย = 2570) จนกว่าจะลงผลปีก่อนหน้า
                    const start = k.heading || edit ? 0 : years.find((x) => k.values[x]) ?? 2570, before = years.filter((x) => x < start);
                    if (start >= 2569 && before.length && y < start) return y === before[0] ? <td key={y} colSpan={before.length} className="py-1.5 pl-2 pr-0"><span className="flex items-center text-sky-600" title={`เริ่มเก็บปี ${start}`}><span className="whitespace-nowrap rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">เริ่มเก็บปี {start}</span><span aria-hidden className="ml-1 h-px flex-1 bg-sky-300" /><span aria-hidden className="-ml-0.5 text-[10px] leading-none">▶</span></span></td> : null;
                    if (edit && !k.heading && !ratioOf(k) && !(unit && k.calc)) return <td key={y} className="px-1 py-1"><input aria-label={`${k.no} ปี ${y}`} value={draft[id] ?? v} onChange={(e) => setDraft((x) => ({ ...x, [id]: e.target.value }))} onBlur={() => onSave(k, y)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} maxLength={40} className="w-full rounded-md border border-slate-200 px-1.5 py-1 text-center text-xs tabular-nums focus:border-purple-400 focus:outline-none" /></td>;
                    const p = v ? passOf(k.target, v) : null;
                    const part = !!k.partial?.[y];
                    return <td key={y} title={part ? 'ยังลงข้อมูลไม่ครบ (บางหน่วยงาน/บางเดือน) · ค่านี้อาจเปลี่ยน' : undefined} className={`px-2 py-1.5 text-center text-xs tabular-nums ${part ? 'bg-violet-50 font-semibold italic text-violet-700 outline-dashed outline-1 -outline-offset-2 outline-violet-300' : p === true ? 'text-emerald-700' : p === false ? 'text-rose-600' : 'text-slate-500'}`}>{part && <span className="mb-0.5 block whitespace-nowrap text-[9px] font-bold not-italic text-violet-500">ยังลงไม่ครบ</span>}{v || <span className="text-slate-300">—</span>}{k.detail[y] && <span className="mt-0.5 block whitespace-normal text-[10px] font-normal leading-tight text-slate-500">{k.detail[y].split(' · ').map((t) => <span key={t} className="block whitespace-nowrap">{t.replace(/ (หน่วยงาน|คะแนน)$/, '')}</span>)}</span>}</td>;
                  })}
                  <td className="px-2 py-1.5 text-center text-xs font-bold">{k.pass === true ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">✓ ผ่าน</span> : k.pass === false ? <span className="whitespace-nowrap rounded-full bg-rose-50 px-2 py-0.5 text-rose-700">✗ ไม่ผ่าน</span> : <span className="text-slate-300">—</span>}</td>
                  <td className="px-1 py-1.5 text-center">{k.heading ? null : <Spark t={k.trend} />}</td>
                  {showBench && <td className="px-2 py-1.5 text-center text-xs text-slate-500">{onBench && !k.heading ? <input aria-label={`C ${k.no}`} defaultValue={k.benchValue} key={`c-${k.key}-${k.benchValue}`} maxLength={40} placeholder="—" onBlur={(e) => { const v = e.target.value.trim(); if (v !== k.benchValue) onBench(k.key, v); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className="w-20 rounded-md border border-amber-200 bg-amber-50/40 px-1.5 py-1 text-center text-xs tabular-nums text-slate-700 focus:border-amber-400 focus:bg-white focus:outline-none" /> : k.compare || '—'}</td>}
                  <td className="px-1 py-1.5 text-center">{k.note ? <NoteButton row={k} /> : <span className="text-xs text-slate-300">—</span>}</td>
                  {onRow && <td className="px-2 py-1.5 text-center">{k.heading ? null : unit && k.calc ? <span className="whitespace-nowrap text-[10px] text-slate-400">คำนวณอัตโนมัติ</span> : <button type="button" onClick={() => onRow(k)} className="whitespace-nowrap rounded-lg border border-purple-200 px-2 py-1 text-[11px] font-bold text-purple-700 hover:bg-purple-50">✏️ ลงผล</button>}</td>}
                </tr>
                {folding && (FOLDED.has(k.key) || (WARD_DIRECT.has(k.key) && open.has(`w:${k.key}`))) && (wards?.[k.key]?.length ? wards[k.key].map((w) => { const flat = WARD_DIRECT.has(k.key), ys = flat ? [] : years.filter((y) => numOf(w.values[y]) !== null), ly = ys[ys.length - 1], wp = ly ? passOf(k.target, w.values[ly]) : null; return (
                  <tr key={`${k.key}-${w.id}`} className="bg-sky-50/20 text-xs">
                    {picked && <td />}<td /><td className="py-1 pl-10 pr-2 text-slate-700">🏥 {w.name}</td><td className="text-center text-slate-400">{flat ? 'บาท/วันนอน' : k.target}</td>
                    {years.map((y) => { const v = w.values[y], p = v && !flat ? passOf(k.target, v) : null; return <td key={y} className={`px-2 py-1 text-center tabular-nums ${p === true ? 'text-emerald-700' : p === false ? 'text-rose-600' : 'text-slate-400'}`}>{v ?? '—'}{w.details[y] && <span className="block whitespace-nowrap text-[10px] leading-tight text-slate-400">{w.details[y].split(' · ')[0].replace(/ คะแนน$/, '')}</span>}</td>; })}
                    <td className="px-2 py-1 text-center font-bold">{wp === true ? <span className="text-emerald-700">✓ ผ่าน</span> : wp === false ? <span className="whitespace-nowrap text-rose-700">✗ ไม่ผ่าน</span> : '—'}</td>
                    <td className="px-1 py-1 text-center"><Spark t={trendOf(k.target, ys.map((y) => ({ year: y, v: numOf(w.values[y]) as number })))} /></td>{showBench && <td />}<td />{onRow && <td />}
                  </tr>); }) : <tr><td colSpan={cols} className="py-2 pl-12 text-xs text-slate-400">{WARD_DIRECT.has(k.key) ? 'ยังไม่มีข้อมูลรายหอ (หรือไม่มีสิทธิ์ดูต้นทุน)' : 'ยังไม่มีผล Audit chart รายหอ'}</td></tr>)}
                </Fragment>); }); })()}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** ดูตัวอย่างก่อนดาวน์โหลด Excel (สีเหมือนหน้าจอ) */
function ExcelPreview({ label, title, dims, years, unit, fileName, onClose }: { label: string; title: string; dims: (NqaDim & { rows: Row[] })[]; years: number[]; unit: boolean; fileName: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [withBench, setWithBench] = useState(false); // ไฟล์สำหรับส่งผลของโรงพยาบาลให้ รพ.อื่น: ค่าเริ่มต้นไม่ใส่ผลเทียบเคียง
  const bench = !unit && withBench;
  const download = async () => {
    setBusy(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('KPI 6 มิติ', { views: [{ state: 'frozen', ySplit: 3 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
      const head = ['ลำดับ', 'ตัวชี้วัด (KPI)', 'Goal', 'สูตรการคำนวณ', ...years.map(String), 'Le', 'T', ...(bench ? [`C (${label})`] : []), 'I'];
      ws.columns = head.map((_, i) => ({ width: i === 1 ? 60 : i === 3 ? 40 : i === head.length - 1 ? 40 : i === 0 ? 7 : 11 }));
      ws.mergeCells(1, 1, 1, head.length); ws.getCell(1, 1).value = title; ws.getCell(1, 1).font = { bold: true, size: 14 };
      ws.mergeCells(2, 1, 2, head.length); ws.getCell(2, 1).value = `Le = ผลปีล่าสุดเทียบเป้าหมาย · T = แนวโน้มจากปีแรกถึงปีล่าสุดที่มีผล · C = เทียบเคียง · I = การนำผลไปใช้ · พิมพ์เมื่อ ${new Date().toLocaleDateString('th-TH')}`; ws.getCell(2, 1).font = { size: 10, color: { argb: 'FF64748B' } };
      const hr = ws.addRow(head);
      hr.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
      const fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });
      const border = { top: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } }, bottom: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } }, left: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } }, right: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } } };
      for (const d of dims) {
        const dr = ws.addRow([`มิติที่ ${d.no} ${d.name}`]); ws.mergeCells(dr.number, 1, dr.number, head.length);
        dr.getCell(1).font = { bold: true, color: { argb: 'FF581C87' } }; dr.getCell(1).fill = fill('FFF3E8FF');
        for (const k of d.rows) {
          const t = k.trend, trend = k.heading || !t ? '' : `${t.dir === 'up' ? '▲' : t.dir === 'down' ? '▼' : '●'} ${t.label}`;
          const r = ws.addRow([k.no, k.name, k.target, k.formula, ...years.map((y) => { const v = k.values[y] ?? ''; const n = numOf(v); return n !== null && !v.endsWith('%') ? n : v; }), k.heading ? '' : k.pass === true ? 'ผ่าน' : k.pass === false ? 'ไม่ผ่าน' : '', trend, ...(bench ? [k.benchValue] : []), k.note]);
          r.eachCell({ includeEmpty: true }, (c, col) => { c.border = border; c.alignment = { vertical: 'top', wrapText: col === 2 || col === 4 || col === head.length, horizontal: col === 2 || col === 4 || col === head.length ? 'left' : 'center' }; c.font = { size: 10, bold: k.level === 1 && col === 2 }; });
          if (k.level === 2) r.getCell(2).alignment = { indent: 2, wrapText: true, vertical: 'top' };
          years.forEach((y, i) => { const v = k.values[y]; const p = v ? passOf(k.target, v) : null; if (p !== null) r.getCell(5 + i).fill = fill(p ? 'FFD1FAE5' : 'FFFFE4E6'); });
          years.forEach((y, i) => { if (k.detail[y]) r.getCell(5 + i).note = `ตัวตั้ง/ตัวหาร: ${k.detail[y]}`; });
          if (t && !k.heading) r.getCell(6 + years.length).font = { size: 10, bold: true, color: { argb: t.good === null ? 'FF64748B' : t.good ? 'FF059669' : 'FFE11D48' } };
          const pc = r.getCell(5 + years.length); if (k.pass !== null && !k.heading) { pc.fill = fill(k.pass ? 'FF059669' : 'FFE11D48'); pc.font = { size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; }
          if (k.heading) r.eachCell((c) => { c.fill = fill('FFF8FAFC'); });
        }
      }
      const buf = await wb.xlsx.writeBuffer();
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } finally { setBusy(false); }
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="ตัวอย่างก่อนดาวน์โหลด Excel" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-6">
      <div className="flex h-[92vh] w-full max-w-[96vw] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-slate-50 px-4 py-3">
          <div><p className="font-bold text-slate-800">ตัวอย่างก่อนดาวน์โหลด Excel</p><p className="text-xs text-slate-500">{title} · {dims.length === 6 ? 'ทุกหมวด' : `หมวด ${dims.map((d) => d.no).join(', ')}`}</p></div>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={download} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60">{busy ? 'กำลังสร้างไฟล์…' : '⬇️ ดาวน์โหลด Excel'}</button>
            <button type="button" onClick={onClose} className="rounded-xl bg-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-300">✕ ปิด</button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-b bg-slate-50/60 px-4 py-2 text-xs text-slate-600">
          <span>ไฟล์สำหรับส่งผลตัวชี้วัดของโรงพยาบาลให้โรงพยาบาลอื่น · {dims.reduce((t, d) => t + d.rows.length, 0)} ตัวชี้วัด</span>
          {!unit && <label className="flex items-center gap-1.5 font-semibold text-slate-700"><input type="checkbox" checked={withBench} onChange={(e) => setWithBench(e.target.checked)} /> ใส่คอลัมน์ C {label}</label>}
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-5">
          <NqaTable dims={dims} years={years} unit={unit} edit={false} draft={{}} setDraft={() => {}} onSave={() => {}} noBench={!bench} benchLabel={label} />
        </div>
      </div>
    </div>
  );
}

/** ACTION: ลงผลรายปี (สัดส่วน = ตัวตั้ง/ตัวหาร) ค่าเทียบเคียง (C) และ I ของตัวชี้วัด 1 ข้อ */
function RowModal({ row, years, unit, canBench = false, onGoal, benchLabel, onEntry, onBench, onNote, onClose }: { row: Row; years: number[]; unit: boolean; canBench?: boolean; onGoal?: (key: string, value: string) => Promise<void>; benchLabel: string; onEntry: (k: NqaKpi, y: number, e: { value?: string; n?: string; d?: string }) => Promise<boolean>; onBench: (item: string, value: string) => Promise<void>; onNote: (k: NqaKpi, value: string) => Promise<boolean>; onClose: () => void }) {
  const ratio = ratioOf(row);
  const init = Object.fromEntries(years.map((y) => [y, { n: row.nd[y] ? String(row.nd[y].n) : '', d: row.nd[y] ? String(row.nd[y].d) : '', v: row.values[y] ?? '' }])) as Record<number, { n: string; d: string; v: string }>;
  if (row.numAuto) for (const y of years) if (row.numAuto[y] !== undefined) init[y] = { ...init[y], n: row.numAuto[y] };
  const [goal, setGoal] = useState(row.target);
  const [vals, setVals] = useState(init), [c, setC] = useState(row.benchValue), [note, setNote] = useState(row.note), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const set = (y: number, f: 'n' | 'd' | 'v', v: string) => setVals((x) => ({ ...x, [y]: { ...x[y], [f]: v } }));
  const calc = (y: number) => { const n = Number(vals[y].n), d = Number(vals[y].d); return ratio && vals[y].n !== '' && vals[y].d !== '' && Number.isFinite(n) && d > 0 ? String(Math.round((n / d) * ratio.mult * 100) / 100) : ''; };
  const submit = async () => {
    setErr('');
    for (const y of years) { const a = vals[y], o = init[y]; if (ratio && !(row.numAuto && a.d === '') && (a.n === '') !== (a.d === '')) { setErr(`ปี ${y}: กรอกทั้งตัวตั้งและตัวหาร`); return; } if (unit && ratio && a.n === '' && a.v !== o.v && a.v !== '' && a.v.toUpperCase() !== 'NA') { setErr(`ปี ${y}: หน่วยงานต้องลงตัวตั้งและตัวหาร`); return; } }
    setBusy(true);
    try {
      let ok = true;
      for (const y of years) {
        const a = vals[y], o = init[y];
        if (a.n === o.n && a.d === o.d && a.v === o.v && (!row.numAuto?.[y] || String(row.nd[y]?.n ?? '') === a.n)) continue;
        if (row.numAuto && a.d === '') continue;
        ok = (await onEntry(row, y, ratio && a.n !== '' ? { n: a.n, d: a.d } : { value: a.v })) && ok;
      }
      if (onGoal && goal.trim() !== row.target) await onGoal(row.key, goal.trim());
      if (canBench && !unit && c.trim() !== row.benchValue) await onBench(row.key, c);
      if ((await onNote(row, note)) && ok) onClose();
    } finally { setBusy(false); }
  };
  const inp = 'w-full rounded-lg border border-slate-200 px-2 py-1.5 text-center text-sm tabular-nums focus:border-purple-400 focus:outline-none';
  return (
    <div role="dialog" aria-modal="true" aria-label={`ลงผล ${row.no}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
        <p className="text-xs font-bold text-purple-600">ข้อ {row.no} · Goal {row.target || '—'}</p>
        <p className="font-bold text-slate-800">{row.name}</p>
        {row.formula && <p className="mt-1 text-xs text-slate-500">สูตร: {row.formula}</p>}
        {onGoal && <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-slate-600">Goal (เป้าหมาย)<input aria-label="Goal" value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={40} placeholder="เช่น ≥80%, 0, < 2.0" className="w-40 rounded-lg border border-purple-200 px-2 py-1.5 text-center text-sm" /><span className="font-normal text-slate-400">admin · เว้นว่าง = ใช้ค่าเดิมในไฟล์</span></label>}
        {row.numAuto && <p className="mt-2 rounded-lg bg-sky-50 px-3 py-1.5 text-xs text-sky-800">ตัวตั้ง = จำนวนครั้งทุกระดับรวมจากข้อย่อย (ลงผลข้อย่อยก่อน) · ลงเฉพาะตัวหาร (จำนวนวันนอน)</p>}
        {ratio ? (
          <table className="mt-4 w-full text-sm">
            <thead className="text-xs text-slate-600"><tr><th className="w-16 py-1 text-left">ปี</th><th className="px-1 py-1 text-left">ตัวตั้ง<span className="block text-[10px] font-normal text-slate-400">{ratio.num}</span></th><th className="px-1 py-1 text-left">ตัวหาร<span className="block text-[10px] font-normal text-slate-400">{ratio.den}</span></th><th className="w-24 px-1 py-1 text-center">ผล (× {ratio.mult.toLocaleString('en-US')})</th></tr></thead>
            <tbody>{years.map((y) => { const r = calc(y); return (
              <tr key={y}><td className="py-1 text-xs font-semibold text-slate-600">{y}</td>
                <td className="px-1 py-1"><input aria-label={`ตัวตั้ง ${y}`} inputMode="decimal" readOnly={!!row.numAuto} title={row.numAuto ? 'รวมจากข้อย่อย' : undefined} value={vals[y].n} onChange={(e) => set(y, 'n', e.target.value.replace(/[^\d.]/g, ''))} className={inp} /></td>
                <td className="px-1 py-1"><input aria-label={`ตัวหาร ${y}`} inputMode="decimal" value={vals[y].d} onChange={(e) => set(y, 'd', e.target.value.replace(/[^\d.]/g, ''))} className={inp} /></td>
                <td className="px-1 py-1 text-center">{r ? <span className="font-bold text-purple-700">{r}</span> : unit ? <span className="text-slate-400">{vals[y].v || '—'}</span> : <input aria-label={`ผล ${y}`} value={vals[y].v} onChange={(e) => set(y, 'v', e.target.value)} maxLength={40} placeholder="หรือกรอกผล" className={inp} />}</td></tr>); })}</tbody>
          </table>
        ) : (
          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {years.map((y) => <label key={y} className="text-center text-xs font-semibold text-slate-600">{y}<input value={vals[y].v} onChange={(e) => set(y, 'v', e.target.value)} maxLength={40} className={`mt-1 ${inp}`} /></label>)}
          </div>
        )}
        {ratio && <p className="mt-1 text-[11px] text-slate-500">{unit ? 'หน่วยงานลงตัวตั้งและตัวหาร ระบบคำนวณผลให้' : 'ลงตัวตั้ง/ตัวหาร ระบบคำนวณผลให้ หรือกรอกผลโดยตรงเมื่อไม่มีตัวตั้ง/ตัวหาร'}</p>}
        {!unit && canBench && <label className="mt-4 block text-xs font-semibold text-slate-600">C · {benchLabel}<input value={c} onChange={(e) => setC(e.target.value)} maxLength={40} className="mt-1 block w-40 rounded-lg border border-amber-200 px-2 py-1.5 text-sm" /></label>}
        <label className="mt-4 block text-xs font-semibold text-slate-600">I · การนำผลไปใช้ / แผนปรับปรุง<textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 1000))} rows={4} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-purple-400 focus:outline-none" /></label>
        {err && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{err}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold text-slate-700">ยกเลิก</button>
          <button type="button" disabled={busy} onClick={submit} className="rounded-xl bg-purple-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </div>
      </div>
    </div>
  );
}

/** I: คลิกเพื่ออ่านข้อความ */
function NoteButton({ row }: { row: Row }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-block">
      <button type="button" aria-label={`อ่าน I ข้อ ${row.no}`} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="rounded-md px-1.5 py-0.5 text-base hover:bg-purple-50">📝</button>
      {open && <span role="dialog" className="absolute right-0 top-full z-30 mt-1 block w-72 whitespace-pre-wrap rounded-xl border border-purple-200 bg-white p-3 text-left text-xs font-normal text-slate-700 shadow-xl">
        <span className="mb-1 flex items-center justify-between font-bold text-purple-700">I · ข้อ {row.no}<button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-600" aria-label="ปิด">✕</button></span>{row.note}</span>}
    </span>
  );
}

/** ⚙️ วิธีคำนวณ: กดดูแทนการแสดงข้อความในแถว (ลดความสูงแถว) */
function GearNote({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative ml-1.5 inline-block align-middle print:hidden">
      <button type="button" aria-label="วิธีคำนวณ" title="วิธีคำนวณ" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="rounded-md px-1 text-sm leading-none hover:bg-sky-50">⚙️</button>
      {open && <span role="dialog" className="absolute left-0 top-full z-30 mt-1 block w-80 rounded-xl border border-sky-200 bg-white p-3 text-left text-xs font-normal leading-relaxed text-slate-700 shadow-xl">
        <span className="mb-1 flex items-center justify-between font-bold text-sky-700">⚙️ วิธีคำนวณ<button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-600" aria-label="ปิด">✕</button></span>{text}</span>}
    </span>
  );
}

/** หน่วยงาน: + เลือกข้อย่อยที่ใช้ */
function ChoosePicker({ parent, chooser }: { parent: NqaKpi; chooser: { chosen: Set<string>; toggle: (key: string, on: boolean) => void } }) {
  const [open, setOpen] = useState(false);
  const dim = NQA_DIMS.find((d) => d.kpis.some((k) => k.key === parent.key))!;
  const at = dim.kpis.findIndex((k) => k.key === parent.key), end = dim.kpis.findIndex((k, j) => j > at && k.level === 1);
  const kids = dim.kpis.slice(at + 1, end < 0 ? undefined : end);
  const short = (n: string) => (n.includes(':') ? n.split(':').pop()!.trim() : n.replace(/^ร้อยละการปฏิบัติตามมาตรฐานการพยาบาล\s*/, '')) || n;
  return (
    <span className="relative ml-2 inline-block print:hidden">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="whitespace-nowrap rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100">＋ เลือกข้อที่หน่วยงานใช้ ({kids.filter((k) => chooser.chosen.has(k.key)).length})</button>
      {open && <span role="dialog" className="absolute left-0 top-full z-30 mt-1 block max-h-80 w-80 overflow-auto rounded-xl border border-emerald-200 bg-white p-3 text-xs font-normal text-slate-700 shadow-xl">
        <span className="mb-2 flex items-center justify-between font-bold text-emerald-800">เลือกข้อย่อยที่หน่วยงานใช้<button type="button" onClick={() => setOpen(false)} aria-label="ปิด" className="text-slate-400">✕</button></span>
        {kids.map((k) => <label key={k.key} className="flex items-center gap-2 py-1"><input type="checkbox" checked={chooser.chosen.has(k.key)} onChange={(e) => chooser.toggle(k.key, e.target.checked)} />{short(k.name)}</label>)}
      </span>}
    </span>
  );
}
