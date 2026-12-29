'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { fetchKpis } from '@/lib/kpiReportClient';
import { fmtNum, kpiResult } from '@/lib/kpiPerformance';
import { PLAN_SEED, type PlanDoc, type PlanKpi } from '@/lib/planSeed';
import { PLAN_KPI_DICT, type PlanKpiDict } from '@/lib/planKpiDict';
import { linkedKpiIds } from '@/lib/planKpiLinks';
import { meetsTarget } from '@/lib/unitPlan';
import { QUALITY_ROLLUP, deptResult, qualityRollup, unitResult, type UnitResult, type UnitRow } from '@/lib/planUnitSummary';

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
  const [unitRows, setUnitRows] = useState<UnitResult[]>([]);
  const [unitYear, setUnitYear] = useState<number | null>(null);
  const loadUnits = () => fetch('/api/plan-kpi-units', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => { if (b) setUnitRows(((b.rows ?? []) as UnitRow[]).map(unitResult)); }).catch(() => {});
  useEffect(() => {
    loadUnits();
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
  const rowsOf = (code: string | undefined, y: number) => (code ? unitRows.filter((e) => e.code === code && e.year === y) : []);
  const yearRows = (y: number) => unitRows.filter((e) => e.year === y);
  const shownYear = unitYear ?? years.find((y) => unitRows.some((e) => e.year === y)) ?? years[0];
  const modeText = { units: 'ร้อยละของหน่วยงานที่ผ่านเกณฑ์ของหน่วยงาน', sum: 'รวมจำนวนจากทุกหน่วยงาน', mean: 'ค่าเฉลี่ยของหน่วยงาน' } as const;

  return (
    <div className="space-y-4">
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
                      <td className="px-3 py-2 text-gray-800"><button type="button" aria-expanded={isOpen} onClick={() => setOpen((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; })} className="text-left hover:text-emerald-800"><span className="mr-1 text-xs text-emerald-700">{isOpen ? '▾' : '▸'}</span>{k.name}</button>{linked.length > 0 && <span className="mt-0.5 block text-[11px] text-indigo-700">🔗 ใช้ข้อมูลจากตัวชี้วัดเดิม: {linked.map((x: any) => x.name).join(' · ')}</span>}{!linked.length && !(k.code === QUALITY_ROLLUP ? unitRows.length : unitRows.some((e) => e.code === k.code)) && <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">ตัวชี้วัดใหม่ · รอหน่วยงานบันทึก</span>}</td>
                      <td className="px-3 py-2 text-center text-xs font-semibold text-gray-700">{k.target}{k.unit && !String(k.target).includes(k.unit) ? ` ${k.unit}` : ''}</td>
                      {years.map((y, yi) => {
                        const t = k.targets?.[yi];
                        if (k.code === QUALITY_ROLLUP) { const q = qualityRollup(yearRows(y)); if (q.value !== null) { const pass = meetsTarget(t ?? k.target, String(q.value));
                          return <td key={y} className="px-2 py-2 text-right text-xs tabular-nums" title={`คิดอัตโนมัติจากตัวชี้วัดที่หน่วยงานลงผล: ผ่าน ${q.passed} จาก ${q.judged} รายการ`}><span className={`block font-bold ${pass === false ? 'text-rose-600' : pass ? 'text-emerald-700' : 'text-gray-800'}`}>{fmtNum(q.value)}</span><span className="block text-[10px] font-normal text-gray-400">ผ่าน {q.passed}/{q.judged} รายการ</span></td>; } }
                        const us = rowsOf(k.code, y), dr = deptResult(k.name, us);
                        if (dr.value !== null) { const pass = meetsTarget(t ?? k.target, String(dr.value)), n = new Set(us.map((r) => r.department_id)).size;
                          return <td key={y} className="px-2 py-2 text-right text-xs tabular-nums" title={`${modeText[dr.mode]} · ${n} หน่วยงาน${t ? ` · เป้าหมายปี ${y}: ${t}` : ''}`}><span className={`block font-bold ${pass === false ? 'text-rose-600' : pass ? 'text-emerald-700' : 'text-gray-800'}`}>{fmtNum(dr.value)}</span><span className="block text-[10px] font-normal text-gray-400">{dr.mode === 'units' ? `ผ่าน ${dr.passed}/${dr.judged} หน่วยงาน` : `${n} หน่วยงาน`}</span></td>; }
                        const rs = linked.map((x) => kpiResult(x, y)).filter(Boolean) as { value: number; pass: boolean }[];
                        return <td key={y} className="px-2 py-2 text-right text-xs tabular-nums" title={t ? `เป้าหมายปี ${y}: ${t}` : undefined}>
                          {rs.length ? rs.map((r, j) => <span key={j} className={`block font-bold ${r.pass ? 'text-emerald-700' : 'text-rose-600'}`}>{fmtNum(r.value)}</span>) : <span className="text-gray-300">—</span>}
                        </td>;
                      })}
                    </tr>
                    {isOpen && <tr className="bg-emerald-50/30"><td /><td colSpan={2 + years.length} className="px-3 pb-3 pt-1"><div className="rounded-xl border border-emerald-100 bg-white p-3"><p className="mb-2 text-xs font-bold text-emerald-900">วิธีการเก็บข้อมูล</p><HowToCollect d={dictOf(k)} unit={k.unit} /></div>
                      <div className="mt-2 rounded-xl border border-indigo-100 bg-white p-3">
                        <div className="mb-2 flex flex-wrap items-center gap-1.5"><p className="mr-2 text-xs font-bold text-indigo-900">ผลรายหน่วยงาน ปี</p>{years.map((y) => <button key={y} type="button" onClick={() => setUnitYear(y)} className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${y === shownYear ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'}`}>{y}</button>)}</div>
                        {k.code === QUALITY_ROLLUP ? (() => { const q = qualityRollup(yearRows(shownYear));
                          if (!q.judged) return <p className="text-xs text-gray-400">ยังไม่มีหน่วยงานลงผลตัวชี้วัดปี {shownYear}</p>;
                          return <div className="space-y-3 text-xs">
                            <p className="text-gray-600">คิดอัตโนมัติจากตัวชี้วัดทุกตัวที่หน่วยงานลงผลในแผนปฏิบัติการ (1 ตัวชี้วัดของ 1 หน่วยงาน = 1 รายการ เทียบผลทั้งปีกับเป้าหมายของหน่วยงาน) · ผ่าน <b>{q.passed}</b> จาก <b>{q.judged}</b> รายการ = <b>{fmtNum(q.value ?? 0)}%</b></p>
                            <div className="grid gap-3 lg:grid-cols-2">
                              <table className="w-full"><thead className="text-gray-500"><tr><th className="py-1 text-left">ตัวชี้วัดที่นำมาคิด</th><th className="py-1 text-right">ผ่าน / หน่วยงานที่ลงผล</th></tr></thead><tbody className="divide-y divide-gray-50">
                                {q.kpis.map((x) => <tr key={x.code ?? x.name}><td className="py-1">{x.code && <span className="mr-1 text-gray-400">{x.code}</span>}{x.name}</td><td className={`py-1 text-right font-semibold tabular-nums ${x.passed === x.judged ? 'text-emerald-700' : 'text-rose-600'}`}>{x.passed}/{x.judged}</td></tr>)}
                              </tbody></table>
                              <table className="w-full"><thead className="text-gray-500"><tr><th className="py-1 text-left">หน่วยงาน</th><th className="py-1 text-right">ผ่าน / ตัวชี้วัดที่ลงผล</th><th className="py-1 text-right">ร้อยละ</th></tr></thead><tbody className="divide-y divide-gray-50">
                                {q.units.map((u) => <tr key={u.id} title={u.failed.length ? `ไม่ผ่าน: ${u.failed.join(' · ')}` : 'ผ่านทุกตัว'}><td className="py-1">{u.department || `หน่วยงาน ${u.id}`}</td><td className="py-1 text-right tabular-nums">{u.passed}/{u.judged}</td><td className={`py-1 text-right font-bold tabular-nums ${meetsTarget(k.target, String((u.passed / u.judged) * 100)) === false ? 'text-rose-600' : 'text-emerald-700'}`}>{fmtNum((u.passed / u.judged) * 100)}</td></tr>)}
                              </tbody></table>
                            </div>
                          </div>; })() : (() => { const rows = [...rowsOf(k.code, shownYear)].sort((a, b) => a.department.localeCompare(b.department, 'th'));
                          if (!rows.length) return <p className="text-xs text-gray-400">ยังไม่มีหน่วยงานลงผลปี {shownYear} — หน่วยงานลงผลได้ที่ หน่วยงานของฉัน → แผนปฏิบัติการ → ผลตัวชี้วัดรายเดือน</p>;
                          const dr = deptResult(k.name, rows);
                          return <><p className="mb-1 text-[11px] text-gray-500">วิธีสรุปเป็นผลฝ่ายการ: {modeText[dr.mode]}</p><table className="w-full text-xs"><thead className="text-gray-500"><tr><th className="py-1 text-left">หน่วยงาน</th><th className="py-1 text-left">ตัวชี้วัดของหน่วยงาน</th><th className="py-1 text-center">เป้าหมาย</th><th className="py-1 text-right">ผลทั้งปี</th><th className="py-1 text-right">เดือนที่ลงผล</th></tr></thead><tbody className="divide-y divide-gray-50">
                            {rows.map((r) => <tr key={`${r.department_id}-${r.name}`}><td className="py-1">{r.department || `หน่วยงาน ${r.department_id}`}</td><td className="py-1 text-gray-600">{r.name}</td><td className="py-1 text-center">{r.target}</td><td className={`py-1 text-right font-bold tabular-nums ${r.pass === false ? 'text-rose-600' : r.pass ? 'text-emerald-700' : ''}`}>{r.text || (r.value === null ? '—' : fmtNum(r.value))}{r.pass !== null && <span className="ml-1 font-normal">{r.pass ? '✓' : '✗'}</span>}</td><td className="py-1 text-right text-gray-500">{r.months}/12</td></tr>)}
                          </tbody></table></>; })()}
                      </div></td></tr>}
                    </Fragment>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">กดชื่อตัวชี้วัดเพื่อดูวิธีการเก็บข้อมูล · ผลรายปี = สรุปจากผลตัวชี้วัดรายเดือนที่หน่วยงานลงในแผนปฏิบัติการ (หน่วยงานของฉัน → แผนปฏิบัติการ → ผลตัวชี้วัดรายเดือน) ถ้ายังไม่มี ใช้ผลจากตัวชี้วัดเดิมที่เชื่อมไว้ (สีเขียว = ผ่านเป้าหมาย · สีแดง = ไม่ผ่าน) · แก้ไขแผนและการเชื่อมตัวชี้วัดได้ที่ บริหารยุทธศาสตร์ NSO → แผนยุทธศาสตร์</p>
    </div>
  );
}

