'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { fetchKpis } from '@/lib/kpiReportClient';
import { fmtNum, kpiResult } from '@/lib/kpiPerformance';
import { PLAN_SEED, type PlanDoc, type PlanKpi } from '@/lib/planSeed';
import { PLAN_KPI_DICT, type PlanKpiDict } from '@/lib/planKpiDict';
import { linkedKpiIds } from '@/lib/planKpiLinks';
import { FISCAL_MONTHS, aggregate, passTarget, periodFor, type PlanEntry } from '@/lib/planKpiEntries';

export type Dept = { id: number; name: string; group: string };

const FREQ: Record<string, string> = { monthly: 'รายเดือน', quarterly: 'รายไตรมาส', 'half-yearly': 'ราย 6 เดือน', yearly: 'รายปี' };
export const dictOf = (k: PlanKpi): PlanKpiDict | undefined => k.dict ?? (k.code ? PLAN_KPI_DICT[k.code] : undefined);

/** วิธีเก็บข้อมูลของตัวชี้วัด จาก KPI Dictionary */
function HowToCollect({ d, unit }: { d: PlanKpiDict | undefined; unit?: string }) {
  if (!d) return <p className="text-xs text-gray-500">ยังไม่มีรายละเอียดใน KPI Dictionary — เพิ่มได้ที่ บริหารยุทธศาสตร์ NSO → KPI Dictionary</p>;
  const row = (label: string, v: string | null | undefined) => v ? <div className="grid grid-cols-[7.5rem_1fr] gap-2"><dt className="font-semibold text-gray-600">{label}</dt><dd className="text-gray-800">{v}</dd></div> : null;
  const formula = d.numerator ? (d.denominator ? `(A ÷ B)${d.multiplier ? ` × ${d.multiplier.toLocaleString('th-TH')}` : ''}` : 'นับจำนวน A') : '';
  return (
    <dl className="space-y-1.5 text-xs">
      {row('นิยาม', d.definition)}
      {row('วัตถุประสงค์', d.objective)}
      {row('ตัวตั้ง (A)', d.numerator)}
      {row('ตัวหาร (B)', d.denominator)}
      {row('สูตรคำนวณ', formula && `${formula}${unit ? ` · หน่วย: ${unit}` : ''}`)}
      {row('ความถี่ในการเก็บ', FREQ[d.frequency] ?? '')}
      {row('แหล่งข้อมูล / วิธีเก็บ', d.dataSource)}
      {row('ผู้รับผิดชอบ', d.owner)}
    </dl>
  );
}

/** ตัวชี้วัดตามแผนยุทธศาสตร์ฉบับใหม่ (2570–2574): ผลรายปีจากตัวชี้วัดที่เชื่อมไว้ (kpiIds) */
export default function PlanKpiResults() {
  const [doc, setDoc] = useState<PlanDoc | null>(null);
  const [status, setStatus] = useState('');
  const [kpis, setKpis] = useState<Map<number, any>>(new Map());
  const [no, setNo] = useState(1);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'summary' | 'entry'>('summary');
  const [entries, setEntries] = useState<PlanEntry[]>([]);
  const [depts, setDepts] = useState<Dept[]>([]);
  const [editable, setEditable] = useState<number[]>([]);
  const [ready, setReady] = useState(true);
  const [unitYear, setUnitYear] = useState<number | null>(null);
  const loadEntries = () => fetch('/api/plan-kpi-entries', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => {
    if (!b) return;
    setEntries((b.entries ?? []).map((e: any) => ({ ...e, department_id: Number(e.department_id), year: Number(e.year), numerator: Number(e.numerator), denominator: e.denominator === null ? null : Number(e.denominator) })));
    setDepts(b.departments ?? []); setEditable(b.editable ?? []); setReady(b.ready !== false);
  }).catch(() => {});
  useEffect(() => {
    loadEntries();
    Promise.all([
      fetch('/api/nso-documents?key=plan', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetchKpis(),
    ]).then(([d, k]) => {
      setDoc((d?.content as PlanDoc) ?? PLAN_SEED); setStatus(d?.status ?? 'draft');
      setKpis(new Map(((k?.data ?? []) as any[]).map((x) => [Number(x.id), x])));
    }).finally(() => setLoading(false));
  }, []);
  const years = useMemo(() => { const m = String(doc?.period ?? '').match(/(25\d\d)\D+(25\d\d)/); const a = m ? Number(m[1]) : 2570, b = m ? Number(m[2]) : 2574; return Array.from({ length: Math.max(1, b - a + 1) }, (_, i) => a + i); }, [doc]);
  if (loading) return <p className="p-8 text-center text-sm text-gray-500">กำลังโหลดแผนฉบับใหม่…</p>;
  if (!doc) return null;
  const allKpis = [...kpis.values()];
  const strategy = doc.strategies.find((s) => s.no === no) ?? doc.strategies[0];
  const count = (s: typeof strategy) => s.subs.reduce((t, u) => t + u.kpis.length, 0);
  const rowsOf = (code: string | undefined, y: number) => (code ? entries.filter((e) => e.kpi_code === code && e.year === y) : []);
  const deptName = new Map(depts.map((d) => [d.id, d.name]));
  const shownYear = unitYear ?? years.find((y) => entries.some((e) => e.year === y)) ?? years[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="inline-flex rounded-xl border border-gray-200 bg-white p-1 shadow-sm">
          {([['summary', '📊 สรุปผลฝ่ายการพยาบาล'], ['entry', '✍️ หน่วยงานบันทึกข้อมูล']] as const).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`rounded-lg px-4 py-1.5 text-sm font-bold transition ${view === k ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>{label}</button>
          ))}
        </div>
        {!ready && <span className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">ยังไม่ได้สร้างตาราง plan_kpi_entries — รัน supabase/plan_kpi_entries.sql ใน Supabase ก่อนบันทึกข้อมูล</span>}
      </div>
      <div className="grid w-full min-w-0 grid-cols-2 gap-2 pb-2 sm:grid-cols-3 lg:grid-cols-5">
        {doc.strategies.map((s) => (
          <button key={s.no} type="button" onClick={() => setNo(s.no)}
            className={`flex min-h-16 w-full flex-col items-center justify-center rounded-xl border px-4 py-3 text-center text-sm font-medium transition ${s.no === strategy.no ? 'border-emerald-700 bg-emerald-700 text-white shadow-md' : 'border-gray-200 bg-white text-gray-700 hover:bg-emerald-50'}`}>
            <span className="text-[11px] opacity-80">ยุทธศาสตร์ที่ {s.no} · {count(s)} ตัวชี้วัด</span>
            <span className="font-bold">{s.name}</span>
          </button>
        ))}
      </div>
      <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 px-5 py-4">
        <p className="text-lg font-bold text-emerald-900">ยุทธศาสตร์ที่ {strategy.no}: {strategy.name}</p>
        {strategy.nurseTitle && <p className="mt-0.5 text-base font-semibold text-emerald-800">{strategy.nurseTitle}</p>}
        {strategy.nurseGoal && <p className="mt-1 text-sm text-emerald-800">เป้าประสงค์: {strategy.nurseGoal}</p>}
        <p className="mt-1 text-xs text-gray-500">{doc.title} · {doc.period}{status !== 'approved' ? ' · ฉบับร่าง (ยังไม่รับรอง)' : ''} · เชื่อมกับตัวชี้วัดเดิมแล้ว {strategy.subs.reduce((t, u) => t + u.kpis.filter((k) => linkedKpiIds(k, allKpis).length).length, 0)} จาก {count(strategy)} ตัว</p>
      </div>
      {view === 'entry' ? <PlanKpiEntry strategy={strategy} years={years} depts={depts} editable={editable} entries={entries} onSaved={loadEntries} /> : <>
      <div className="flex justify-end">
        {(() => { const ids = strategy.subs.flatMap((u) => u.kpis.map((k, i) => k.code ?? `${u.code}-${i}`)); const all = ids.length > 0 && ids.every((x) => open.has(x));
          return <button type="button" onClick={() => setOpen(all ? new Set() : new Set(ids))} className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">{all ? 'ซ่อนวิธีเก็บข้อมูลทั้งหมด' : '📋 แสดงวิธีเก็บข้อมูลทุกตัวชี้วัด'}</button>; })()}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-gray-50 text-xs text-gray-600">
            <tr><th className="w-20 px-3 py-2 text-left">รหัส</th><th className="px-3 py-2 text-left">ตัวชี้วัด</th><th className="w-28 px-3 py-2 text-center">เป้าหมาย</th>{years.map((y) => <th key={y} className="w-20 px-2 py-2 text-right">{y}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {strategy.subs.map((u) => (
              <Fragment key={u.code}>
                <tr className="bg-emerald-50/40"><td colSpan={3 + years.length} className="px-3 py-2 font-bold text-emerald-900">กลยุทธ์ {u.code} {u.name}</td></tr>
                {u.kpis.map((k, i) => {
                  const linked = linkedKpiIds(k, allKpis).map((id) => kpis.get(id)).filter(Boolean);
                  const id = k.code ?? `${u.code}-${i}`, isOpen = open.has(id);
                  return (
                    <Fragment key={`${u.code}-${i}`}>
                    <tr className="hover:bg-gray-50">
                      <td className="px-3 py-2 text-xs text-gray-500">{k.code ?? ''}</td>
                      <td className="px-3 py-2 text-gray-800"><button type="button" aria-expanded={isOpen} onClick={() => setOpen((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; })} className="text-left hover:text-emerald-800"><span className="mr-1 text-xs text-emerald-700">{isOpen ? '▾' : '▸'}</span>{k.name}</button>{linked.length > 0 && <span className="mt-0.5 block text-[11px] text-indigo-700">🔗 ใช้ข้อมูลจากตัวชี้วัดเดิม: {linked.map((x: any) => x.name).join(' · ')}</span>}{!linked.length && !entries.some((e) => e.kpi_code === k.code) && <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">ตัวชี้วัดใหม่ · รอหน่วยงานบันทึก</span>}</td>
                      <td className="px-3 py-2 text-center text-xs font-semibold text-gray-700">{k.target}{k.unit && !String(k.target).includes(k.unit) ? ` ${k.unit}` : ''}</td>
                      {years.map((y, yi) => {
                        const t = k.targets?.[yi];
                        const unitRows = rowsOf(k.code, y), agg = aggregate(k, dictOf(k), unitRows);
                        if (agg !== null) { const pass = passTarget(t ?? k.target, agg), n = new Set(unitRows.map((r) => r.department_id)).size;
                          return <td key={y} className="px-2 py-2 text-right text-xs tabular-nums" title={`รวม ${n} หน่วยงาน${t ? ` · เป้าหมายปี ${y}: ${t}` : ''}`}><span className={`block font-bold ${pass === false ? 'text-rose-600' : pass ? 'text-emerald-700' : 'text-gray-800'}`}>{fmtNum(agg)}</span><span className="block text-[10px] font-normal text-gray-400">{n} หน่วยงาน</span></td>; }
                        const rs = linked.map((x) => kpiResult(x, y)).filter(Boolean) as { value: number; pass: boolean }[];
                        return <td key={y} className="px-2 py-2 text-right text-xs tabular-nums" title={t ? `เป้าหมายปี ${y}: ${t}` : undefined}>
                          {rs.length ? rs.map((r, j) => <span key={j} className={`block font-bold ${r.pass ? 'text-emerald-700' : 'text-rose-600'}`}>{fmtNum(r.value)}</span>) : <span className="text-gray-300">—</span>}
                        </td>;
                      })}
                    </tr>
                    {isOpen && <tr className="bg-emerald-50/30"><td /><td colSpan={2 + years.length} className="px-3 pb-3 pt-1"><div className="rounded-xl border border-emerald-100 bg-white p-3"><p className="mb-2 text-xs font-bold text-emerald-900">วิธีการเก็บข้อมูล</p><HowToCollect d={dictOf(k)} unit={k.unit} /></div>
                      <div className="mt-2 rounded-xl border border-indigo-100 bg-white p-3">
                        <div className="mb-2 flex flex-wrap items-center gap-1.5"><p className="mr-2 text-xs font-bold text-indigo-900">ผลรายหน่วยงาน ปี</p>{years.map((y) => <button key={y} type="button" onClick={() => setUnitYear(y)} className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${y === shownYear ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'}`}>{y}</button>)}</div>
                        {(() => { const rows = rowsOf(k.code, shownYear); const by = new Map<number, PlanEntry[]>(); rows.forEach((r) => by.set(r.department_id, [...(by.get(r.department_id) ?? []), r]));
                          if (!by.size) return <p className="text-xs text-gray-400">ยังไม่มีหน่วยงานบันทึกข้อมูลปี {shownYear}</p>;
                          const d = dictOf(k), list = [...by.entries()].map(([id, rs]) => ({ id, rs, v: aggregate(k, d, rs) })).sort((a, b) => (deptName.get(a.id) ?? '').localeCompare(deptName.get(b.id) ?? '', 'th'));
                          return <table className="w-full max-w-2xl text-xs"><thead className="text-gray-500"><tr><th className="py-1 text-left">หน่วยงาน</th><th className="py-1 text-right">A</th>{d?.denominator && <th className="py-1 text-right">B</th>}<th className="py-1 text-right">ผล</th><th className="py-1 text-right">รอบที่บันทึก</th></tr></thead><tbody className="divide-y divide-gray-50">
                            {list.map(({ id, rs, v }) => { const pass = v === null ? null : passTarget(k.targets?.[years.indexOf(shownYear)] ?? k.target, v); return <tr key={id}><td className="py-1">{deptName.get(id) ?? `หน่วยงาน ${id}`}</td><td className="py-1 text-right tabular-nums">{fmtNum(rs.reduce((t, r) => t + r.numerator, 0))}</td>{d?.denominator && <td className="py-1 text-right tabular-nums">{fmtNum(rs.reduce((t, r) => t + (r.denominator ?? 0), 0))}</td>}<td className={`py-1 text-right font-bold tabular-nums ${pass === false ? 'text-rose-600' : pass ? 'text-emerald-700' : ''}`}>{v === null ? '—' : fmtNum(v)}</td><td className="py-1 text-right text-gray-500">{rs.length}</td></tr>; })}
                          </tbody></table>; })()}
                      </div></td></tr>}
                    </Fragment>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">กดชื่อตัวชี้วัดเพื่อดูวิธีการเก็บข้อมูล · ผลรายปี = รวมข้อมูลที่ทุกหน่วยงานบันทึก (ถ้ายังไม่มี ใช้ผลจากตัวชี้วัดเดิมที่เชื่อมไว้) (สีเขียว = ผ่านเป้าหมาย · สีแดง = ไม่ผ่าน) · แก้ไขแผนและการเชื่อมตัวชี้วัดได้ที่ บริหารยุทธศาสตร์ NSO → แผนยุทธศาสตร์</p>
      </>}
    </div>
  );
}

/** หน่วยงานบันทึกผลตัวชี้วัดแผนใหม่ ตามรอบของแต่ละตัวชี้วัด (รายเดือน/ไตรมาส/ครึ่งปี/ปี) */
export function PlanKpiEntry({ strategy, years, depts, editable, entries, onSaved, lockDept }: { strategy: PlanDoc['strategies'][number]; years: number[]; depts: Dept[]; editable: number[]; entries: PlanEntry[]; onSaved: () => Promise<void> | void; lockDept?: number }) {
  const locked = lockDept !== undefined, readOnly = locked && !editable.includes(lockDept);
  const mine = locked ? [depts.find((d) => d.id === lockDept) ?? { id: lockDept, name: `หน่วยงาน ${lockDept}`, group: '' }] : depts.filter((d) => editable.includes(d.id));
  const [dept, setDept] = useState<number | null>(null);
  const [year, setYear] = useState(years[0]);
  const [month, setMonth] = useState(0);
  const [draft, setDraft] = useState<Record<string, { a: string; b: string }>>({});
  const [msg, setMsg] = useState<Record<string, string>>({});
  const unit = dept ?? mine[0]?.id ?? null;
  if (!mine.length) return <p className="rounded-2xl border border-amber-100 bg-amber-50 p-5 text-sm text-amber-800">บัญชีนี้ยังไม่ได้ผูกกับหน่วยงาน จึงยังบันทึกข้อมูลไม่ได้ — ติดต่อผู้ดูแลระบบ</p>;
  const keyOf = (code: string, period: string) => `${code}|${unit}|${year}|${period}`;
  const saved = (code: string, period: string) => entries.find((e) => e.kpi_code === code && e.department_id === unit && e.year === year && e.period === period);
  const save = async (code: string, period: string, hasB: boolean) => {
    const key = keyOf(code, period), cur = saved(code, period), dr = draft[key];
    if (!dr) return;
    const a = dr.a.trim(), b = dr.b.trim();
    if (a === String(cur?.numerator ?? '') && b === String(cur?.denominator ?? '')) return;
    if (hasB && a !== '' && b === '') { setMsg((m) => ({ ...m, [key]: 'กรอกตัวหาร (B)' })); return; }
    setMsg((m) => ({ ...m, [key]: 'กำลังบันทึก…' }));
    const r = await fetch('/api/plan-kpi-entries', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kpi_code: code, department_id: unit, year, period, numerator: a === '' ? null : a, denominator: hasB ? (b === '' ? null : b) : null }) });
    const body = await r.json().catch(() => ({}));
    setMsg((m) => ({ ...m, [key]: r.ok ? '✓ บันทึกแล้ว' : body?.error || 'บันทึกไม่สำเร็จ' }));
    if (r.ok) await onSaved();
  };
  const input = 'w-24 rounded-lg border border-gray-200 px-2 py-1 text-right text-sm tabular-nums focus:border-indigo-400 focus:outline-none disabled:bg-gray-50';
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-sm">
        {locked ? <span className="font-semibold text-indigo-900">หน่วยงาน: <span className="font-bold">{mine[0].name}</span>{readOnly && <span className="ml-2 rounded bg-gray-100 px-2 py-0.5 text-xs font-normal text-gray-600">ดูได้อย่างเดียว</span>}</span> : <label className="flex items-center gap-2 font-semibold text-indigo-900">หน่วยงาน
          <select value={unit ?? ''} onChange={(e) => setDept(Number(e.target.value))} className="rounded-lg border border-gray-200 bg-white px-2 py-1 font-normal">{mine.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
        <label className="flex items-center gap-2 font-semibold text-indigo-900">ปีงบประมาณ
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded-lg border border-gray-200 bg-white px-2 py-1 font-normal">{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        <div className="flex flex-wrap items-center gap-1"><span className="mr-1 font-semibold text-indigo-900">เดือน</span>{FISCAL_MONTHS.map(([, th], i) => <button key={th} type="button" onClick={() => setMonth(i)} className={`rounded-md px-2 py-0.5 text-xs font-semibold ${i === month ? 'bg-indigo-600 text-white' : 'bg-white text-gray-600 hover:bg-indigo-50'}`}>{th}</button>)}</div>
      </div>
      <p className="text-xs text-gray-500">กรอกตัวตั้ง (A) และตัวหาร (B) ของหน่วยงาน แล้วกด Enter หรือคลิกที่อื่นเพื่อบันทึก · ตัวชี้วัดรายไตรมาส/ครึ่งปี/ปี บันทึกครั้งเดียวต่อรอบ · ลบค่า A เพื่อยกเลิกรายการ · ระบบรวมทุกหน่วยงานเป็นผลของฝ่ายการพยาบาลให้อัตโนมัติ</p>
      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-gray-50 text-xs text-gray-600"><tr><th className="w-20 px-3 py-2 text-left">รหัส</th><th className="px-3 py-2 text-left">ตัวชี้วัด</th><th className="w-44 px-3 py-2 text-left">รอบที่บันทึก</th><th className="w-28 px-2 py-2 text-right">ตัวตั้ง (A)</th><th className="w-28 px-2 py-2 text-right">ตัวหาร (B)</th><th className="w-24 px-2 py-2 text-right">ผล</th><th className="w-28 px-2 py-2" /></tr></thead>
          <tbody className="divide-y divide-gray-100">
            {strategy.subs.map((u) => (
              <Fragment key={u.code}>
                <tr className="bg-indigo-50/40"><td colSpan={7} className="px-3 py-2 font-bold text-indigo-900">กลยุทธ์ {u.code} {u.name}</td></tr>
                {u.kpis.filter((k) => k.code).map((k) => {
                  const code = k.code as string, d = dictOf(k), hasB = !!d?.denominator, p = periodFor(d?.frequency ?? 'monthly', month);
                  const key = keyOf(code, p.key), cur = saved(code, p.key);
                  const dr = draft[key] ?? { a: cur ? String(cur.numerator) : '', b: cur?.denominator != null ? String(cur.denominator) : '' };
                  const set = (f: 'a' | 'b', v: string) => setDraft((x) => ({ ...x, [key]: { ...dr, [f]: v } }));
                  const a = Number(dr.a), b = Number(dr.b), v = dr.a === '' ? null : hasB ? (b > 0 ? (a / b) * (d?.multiplier ?? 1) : null) : a;
                  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); };
                  return (
                    <tr key={code} className="hover:bg-gray-50">
                      <td className="px-3 py-2 text-xs text-gray-500">{code}</td>
                      <td className="px-3 py-2 text-gray-800">{k.name}<span className="mt-0.5 block text-[11px] text-gray-500">A: {d?.numerator || '—'}{hasB ? ` · B: ${d?.denominator}` : ''}</span></td>
                      <td className="px-3 py-2 text-xs text-gray-600">{p.label}</td>
                      <td className="px-2 py-2 text-right"><input aria-label={`ตัวตั้ง ${code}`} inputMode="decimal" value={dr.a} onChange={(e) => set('a', e.target.value)} disabled={readOnly} onBlur={() => save(code, p.key, hasB)} onKeyDown={onKey} className={input} /></td>
                      <td className="px-2 py-2 text-right">{hasB ? <input aria-label={`ตัวหาร ${code}`} inputMode="decimal" value={dr.b} onChange={(e) => set('b', e.target.value)} disabled={readOnly} onBlur={() => save(code, p.key, hasB)} onKeyDown={onKey} className={input} /> : <span className="text-xs text-gray-400">นับจำนวน</span>}</td>
                      <td className="px-2 py-2 text-right font-bold tabular-nums text-gray-800">{v === null || !Number.isFinite(v) ? '—' : fmtNum(v)}</td>
                      <td className={`px-2 py-2 text-xs ${msg[key]?.startsWith('✓') ? 'text-emerald-600' : msg[key] === 'กำลังบันทึก…' ? 'text-gray-500' : 'text-rose-600'}`}>{msg[key] ?? ''}</td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
