'use client';
import {useEffect, useMemo, useState} from 'react';
import {PLAN_METHODS, STATUS, methodLabel, statusOf, type PlanRow, type PlanStatus} from '@/lib/staffingPlan';

type Row = PlanRow & {icu: boolean; saved: boolean};
type Data = {year: number; period: {start: string; end: string}; tableReady: boolean; canEdit: boolean; items: Row[]};

// สีคงที่ทุกกราฟ: กรอบที่เสนอ = เขียวเข้ม, มีจริง = ส้มเหลือง
const C_PROPOSED = '#0f5257', C_ACTUAL = '#d99a2b';
const fmt = (v: number | null | undefined, d = 0) => v === null || v === undefined ? '–' : v.toLocaleString('th-TH', {minimumFractionDigits: d, maximumFractionDigits: d});
const pair = (a: number | null, b: number | null) => a === null && b === null ? '–' : `${fmt(a)}/${fmt(b)}`;
const gapText = (gap: number | null, pct: number | null) => gap === null ? '–' : gap > 0 ? `ขาด ${fmt(gap)}` + (pct !== null ? ` (${fmt(pct, 1)}%)` : '') : gap < 0 ? `เกิน ${fmt(-gap)}` : 'พอดี';
const currentFiscalYear = () => { const d = new Date(); return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0); };
const shortGroup = (g: string) => g.replace(/^กลุ่มงานการพยาบาล(ผู้ป่วย)?/, '').trim() || g;

export default function StaffingPlanPage() {
  const [year, setYear] = useState(currentFiscalYear());
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState<'all' | PlanStatus | 'issues'>('all');
  const [editing, setEditing] = useState<Row | null>(null);

  useEffect(() => {
    const c = new AbortController();
    setLoading(true); setError('');
    fetch(`/api/staffing-plan?year=${year}`, {cache: 'no-store', signal: c.signal})
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'โหลดข้อมูลไม่สำเร็จ'); setData(j); })
      .catch(e => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'โหลดข้อมูลไม่สำเร็จ'); })
      .finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, [year, reload]);

  const items = data?.items ?? [];
  const summary = useMemo(() => {
    const complete = items.filter(r => r.proposed !== null && r.actual !== null);
    const add = (f: (r: Row) => number | null, list: Row[] = items) => list.reduce((t, r) => t + (f(r) ?? 0), 0);
    const proposed = add(r => r.proposed, complete), actual = add(r => r.actual, complete);
    const counts = {ok: 0, watch: 0, short: 0, none: 0} as Record<PlanStatus, number>;
    items.forEach(r => counts[r.status]++);
    const groups = new Map<string, {proposed: number; actual: number; units: number}>();
    complete.forEach(r => { const g = groups.get(r.group) ?? {proposed: 0, actual: 0, units: 0}; g.proposed += r.proposed!; g.actual += r.actual!; g.units++; groups.set(r.group, g); });
    const byGroup = [...groups].map(([group, g]) => ({group, ...g, gap: g.proposed - g.actual, pct: g.proposed ? (g.proposed - g.actual) / g.proposed * 100 : 0}))
      .sort((a, b) => b.pct - a.pct);
    return {
      proposed, actual, gap: proposed - actual, pct: proposed ? (proposed - actual) / proposed * 100 : null, complete: complete.length,
      workload: add(r => r.proposed !== null ? r.workload : null), uplift: add(r => r.uplift),
      proposedRn: add(r => r.planRn, complete), proposedAide: add(r => r.planAide, complete),
      actualRn: add(r => r.actual_rn, complete), actualAide: add(r => r.actual_aide, complete),
      ot: add(r => r.ot_shifts_per_day), issues: items.filter(r => r.issues.length).length, counts, byGroup,
    };
  }, [items]);

  const visible = items.filter(r => filter === 'all' ? true : filter === 'issues' ? r.issues.length > 0 : r.status === filter);
  const grouped = [...new Set(visible.map(r => r.group))].map(g => ({group: g, rows: visible.filter(r => r.group === g)}));
  const maxBar = Math.max(1, ...summary.byGroup.map(g => Math.max(g.proposed, g.actual)));

  return (
    <div className="space-y-4 p-2 text-slate-800">
      <section className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h1 className="text-lg font-bold text-slate-900">แผนอัตรากำลังประจำปี</h1>
          <p className="text-xs text-slate-500">กรอบที่เสนอ = ปัดขึ้นของ max(ภาระงาน, ขั้นต่ำ/อัตราส่วน) • สถานะ: ขาด ≤ 5% เพียงพอ • 5–20% ต้องติดตาม • &gt; 20% ขาดมาก</p>
        </div>
        <label className="text-sm">ปีงบประมาณ{' '}
          <select value={year} onChange={e => setYear(Number(e.target.value))} className="ml-1 rounded-lg border border-slate-300 px-2 py-1">
            {[currentFiscalYear() - 1, currentFiscalYear(), currentFiscalYear() + 1].filter(y => y >= 2569).map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
      </section>

      {error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {data && !data.tableReady && <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">ยังไม่ได้สร้างตารางแผนอัตรากำลัง: ผู้ดูแลระบบต้องรัน <code>supabase/staffing_plan.sql</code> ใน Supabase ก่อนบันทึก (ตอนนี้แสดงเฉพาะภาระงานที่คำนวณจากข้อมูลรายเวร)</div>}
      {loading && <div className="rounded-xl bg-white p-6 text-center text-sm text-slate-500">กำลังโหลด…</div>}

      {!loading && data && <>
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card title="กรอบที่เสนอ" value={`${fmt(summary.proposed)} คน`} sub={`RN ${fmt(summary.proposedRn)} • ผู้ช่วย ${fmt(summary.proposedAide)} • ${summary.complete} หน่วยที่ข้อมูลครบ`} accent={C_PROPOSED} />
          <Card title="มีจริง (นับได้)" value={`${fmt(summary.actual)} คน`} sub={`RN ${fmt(summary.actualRn)} • ผู้ช่วย ${fmt(summary.actualAide)}`} accent={C_ACTUAL} />
          <Card title="ส่วนขาด" value={gapText(summary.gap, null)} sub={summary.pct === null ? 'ยังไม่มีข้อมูล' : `${fmt(summary.pct, 1)}% ของกรอบ`} accent={STATUS[statusOf(summary.pct)].color} valueColor={summary.gap > 0 ? STATUS.short.color : undefined} />
          <Card title="สถานะหน่วยงาน" accent="#334155" value={<span><b style={{color: STATUS.ok.color}}>{summary.counts.ok}</b> / <b style={{color: STATUS.watch.color}}>{summary.counts.watch}</b> / <b style={{color: STATUS.short.color}}>{summary.counts.short}</b></span>}
            sub={`เพียงพอ / ต้องติดตาม / ขาดมาก • ข้อมูลไม่ครบ ${summary.counts.none}`} />
        </section>

        <section className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold">กรอบที่เสนอ vs มีจริง รายกลุ่มงาน <span className="font-normal text-slate-500">(เรียงตาม % ขาด มากไปน้อย)</span></h2>
              <Legend />
            </div>
            {summary.byGroup.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">ยังไม่มีหน่วยงานที่กรอกทั้งกรอบที่เสนอและที่มีจริง</p> : (
              <div className="space-y-2">
                {summary.byGroup.map(g => (
                  <div key={g.group} className="grid grid-cols-[minmax(90px,30%)_1fr_auto] items-center gap-2 text-xs">
                    <span className="truncate text-right" title={g.group}>{shortGroup(g.group)}</span>
                    <div className="space-y-0.5">
                      <Bar value={g.proposed} max={maxBar} color={C_PROPOSED} />
                      <Bar value={g.actual} max={maxBar} color={C_ACTUAL} />
                    </div>
                    <span className="w-28 text-right font-semibold" style={{color: STATUS[statusOf(g.pct)].color}}>{gapText(g.gap, Number(g.pct.toFixed(1)))}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold">จากภาระงานถึงส่วนขาด</h2>
            <dl className="space-y-2 text-sm">
              <Step label="ภาระงาน (FTE)" value={fmt(summary.workload, 1)} />
              <Step label="+ ขั้นต่ำ/อัตราส่วน/ปัดเศษ" value={fmt(summary.uplift, 1)} />
              <Step label="= กรอบที่เสนอ" value={fmt(summary.proposed)} color={C_PROPOSED} strong />
              <Step label="− มีจริง" value={fmt(summary.actual)} color={C_ACTUAL} />
              <Step label="= ส่วนขาด" value={fmt(summary.gap)} color={summary.gap > 0 ? STATUS.short.color : STATUS.ok.color} strong />
            </dl>
            <p className="mt-3 text-xs text-slate-500">คิดเฉพาะหน่วยงานที่ข้อมูลครบ {summary.complete} หน่วย • OT ที่ใช้อยู่รวม {fmt(summary.ot, 1)} เวร/วัน</p>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">รายหน่วยงาน</h2>
            <div className="flex flex-wrap gap-1 text-xs">
              {([['all', `ทั้งหมด ${items.length}`], ['short', `ขาดมาก ${summary.counts.short}`], ['watch', `ต้องติดตาม ${summary.counts.watch}`], ['ok', `เพียงพอ ${summary.counts.ok}`], ['none', `ข้อมูลไม่ครบ ${summary.counts.none}`], ['issues', `ตรวจสอบหลักเกณฑ์ ${summary.issues}`]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
                  className={`rounded-full border px-3 py-1 ${filter === k ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}>{l}</button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <colgroup>
                <col /><col className="w-[92px]" /><col className="w-[84px]" /><col className="w-[92px]" /><col className="w-[92px]" />
                <col className="w-[72px]" /><col className="w-[72px]" /><col className="w-[96px]" /><col className="w-[120px]" /><col className="w-[22%]" />
                {data.canEdit && <col className="w-[64px]" />}
              </colgroup>
              <thead className="bg-slate-100 text-xs text-slate-700">
                <tr className="[&>th]:whitespace-nowrap [&>th]:p-2 [&>th]:align-bottom">
                  <th className="text-left">หน่วยงาน</th>
                  <th className="text-right">ภาระงาน<div className="font-normal text-slate-500">FTE</div></th>
                  <th className="text-right">ขั้นต่ำ<div className="font-normal text-slate-500">FTE</div></th>
                  <th className="text-right">กรอบที่เสนอ<div className="font-normal text-slate-500">คน</div></th>
                  <th className="text-right">มีจริง<div className="font-normal text-slate-500">คน</div></th>
                  <th className="text-right">ขาด<div className="font-normal text-slate-500">คน</div></th>
                  <th className="text-right">% ขาด</th>
                  <th className="text-right" title="เฉลี่ยตั้งแต่ต้นปีงบประมาณ • ช่วงเหมาะสม 85–115%">Productivity</th>
                  <th className="text-left">สถานะ</th>
                  <th className="text-left">ตรวจสอบหลักเกณฑ์</th>
                  {data.canEdit && <th />}
                </tr>
              </thead>
              {grouped.map(({group, rows}) => (
                <tbody key={group} className="divide-y divide-slate-100">
                  <tr className="bg-slate-50"><td colSpan={data.canEdit ? 11 : 10} className="p-2 text-xs font-bold text-slate-600">{group}</td></tr>
                  {rows.map(r => {
                    const prodOut = r.productivity !== null && (r.productivity < 85 || r.productivity > 115);
                    return (
                      <tr key={r.id} className="[&>td]:p-2 [&>td]:align-top">
                        <td className="font-medium">{r.name}</td>
                        <td className="text-right tabular-nums">{fmt(r.workload, 1)}{r.workload_fte === null && r.autoWorkload !== null && <div className="text-[10px] text-sky-700" title={`${methodLabel('patient_class')} จากข้อมูลรายเวร`}>อัตโนมัติ</div>}</td>
                        <td className="text-right tabular-nums">{fmt(r.minimum_fte, 1)}</td>
                        <td className="text-right tabular-nums"><b>{fmt(r.proposed)}</b>{r.planRn !== null && <div className="text-[11px] text-slate-500" title={r.proposed_rn === null && r.proposed_aide === null ? `แบ่งอัตโนมัติ ${r.icu ? '90/10 (ICU)' : '70/30'}` : 'กรอกเอง'}>RN {fmt(r.planRn)} • ผช. {fmt(r.planAide)}</div>}</td>
                        <td className="text-right tabular-nums"><b>{fmt(r.actual, Number.isInteger(r.actual ?? 0) ? 0 : 1)}</b>{(r.actual_rn !== null || r.actual_aide !== null) && <div className="text-[11px] text-slate-500">RN {fmt(r.actual_rn)} • ผช. {fmt(r.actual_aide)}</div>}</td>
                        <td className="text-right tabular-nums font-semibold" style={{color: (r.gap ?? 0) > 0 ? STATUS[r.status].color : (r.gap ?? 0) < 0 ? STATUS.ok.color : undefined}}>{r.gap === null ? '–' : r.gap > 0 ? fmt(r.gap) : r.gap < 0 ? `เกิน ${fmt(-r.gap)}` : '0'}</td>
                        <td className="text-right tabular-nums" style={{color: (r.gap ?? 0) > 0 ? STATUS[r.status].color : undefined}}>{r.gapPct === null ? '–' : `${fmt(r.gapPct, 1)}%`}</td>
                        <td className="text-right tabular-nums" style={{color: prodOut ? STATUS.watch.color : undefined}} title={prodOut ? 'อยู่นอกช่วง 85–115%' : undefined}>{r.productivity === null ? '–' : `${fmt(r.productivity, 0)}%`}{prodOut && ' ⚠'}</td>
                        <td><span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{background: STATUS[r.status].color}} />{STATUS[r.status].label}</span>
                          {r.missing.length > 0 && <div className="text-[11px] text-slate-500">ขาด: {r.missing.join(', ')}</div>}</td>
                        <td className="text-xs">{r.issues.length ? <ul className="list-disc pl-4 text-amber-800">{r.issues.map(i => <li key={i}>{i}</li>)}</ul> : r.status === 'none' ? <span className="text-slate-400">–</span> : <span className="text-emerald-700">ผ่าน</span>}</td>
                        {data.canEdit && <td><button type="button" onClick={() => setEditing(r)} className="rounded-lg border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50">แก้ไข</button></td>}
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">ภาระงาน “อัตโนมัติ” = คำนวณจากประเภทผู้ป่วยในข้อมูลรายเวร (สูตร WISN) • กรอบ RN/ผู้ช่วย แบ่งอัตโนมัติ สามัญ 70/30 • ICU 90/10 (RN ปัดขึ้น) เมื่อไม่ได้กรอกเอง • Productivity ⚠ = นอกช่วง 85–115% • ผช. = ผู้ช่วย</p>
        </section>
      </>}

      {editing && data && <EditDialog row={editing} year={data.year} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReload(k => k + 1); }} />}
    </div>
  );
}

function Card({title, value, sub, accent, valueColor}: {title: string; value: React.ReactNode; sub: string; accent: string; valueColor?: string}) {
  return (
    <div className="rounded-2xl border border-slate-200 border-t-4 bg-white p-3 shadow-sm" style={{borderTopColor: accent}}>
      <div className="text-xs text-slate-500">{title}</div>
      <div className="mt-1 text-2xl font-bold" style={{color: valueColor}}>{value}</div>
      <div className="mt-0.5 text-xs text-slate-500">{sub}</div>
    </div>
  );
}
function Bar({value, max, color}: {value: number; max: number; color: string}) {
  return <div className="flex items-center gap-1"><div className="h-3 rounded-sm" style={{width: `${Math.max(1, value / max * 100)}%`, background: color}} /><span className="tabular-nums text-slate-600">{fmt(value)}</span></div>;
}
function Legend() {
  return <div className="flex gap-3 text-xs text-slate-600"><span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{background: C_PROPOSED}} />กรอบที่เสนอ</span><span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{background: C_ACTUAL}} />มีจริง</span></div>;
}
function Step({label, value, color, strong}: {label: string; value: string; color?: string; strong?: boolean}) {
  return <div className={`flex justify-between ${strong ? 'border-t pt-2 font-bold' : ''}`}><dt>{label}</dt><dd className="tabular-nums" style={{color}}>{value}</dd></div>;
}

const input = 'w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-emerald-600 focus:outline-none';
function EditDialog({row, year, onClose, onSaved}: {row: Row; year: number; onClose: () => void; onSaved: () => void}) {
  const s = (v: number | null) => v === null ? '' : String(v);
  const [f, setF] = useState({
    method: row.method ?? '', workload_fte: s(row.workload_fte), minimum_fte: s(row.minimum_fte),
    proposed_rn: s(row.proposed_rn), proposed_aide: s(row.proposed_aide), actual_rn: s(row.actual_rn), actual_aide: s(row.actual_aide),
    ot_shifts_per_day: s(row.ot_shifts_per_day), note: row.note ?? '',
  });
  const [saving, setSaving] = useState(false), [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(x => ({...x, [k]: e.target.value}));
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose, saving]);

  async function save() {
    setSaving(true); setError('');
    try {
      const r = await fetch('/api/staffing-plan', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({fiscal_year: year, department_id: row.id, ...f})});
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'บันทึกไม่สำเร็จ');
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setSaving(false); }
  }
  const num = (k: keyof typeof f, label: string, hint?: string, step = '0.1') => (
    <label className="block text-xs font-semibold text-slate-600">{label}
      <input type="number" min="0" step={step} inputMode="decimal" className={input + ' mt-1'} value={f[k]} onChange={set(k)} placeholder={hint} />
    </label>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3" role="dialog" aria-modal="true" aria-labelledby="plan-edit-title">
      <div className="my-6 w-full max-w-xl rounded-2xl bg-white p-4 shadow-xl">
        <h2 id="plan-edit-title" className="text-base font-bold text-emerald-900">{row.name}</h2>
        <p className="mb-3 text-xs text-slate-500">{row.group} • ปีงบประมาณ {year}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">วิธีคำนวณ
            <select className={input + ' mt-1'} value={f.method} onChange={set('method')}>
              <option value="">— ยังไม่ระบุ —</option>
              {PLAN_METHODS.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </label>
          {num('workload_fte', 'ภาระงาน (FTE)', row.autoWorkload !== null ? `ว่าง = ใช้ค่าคำนวณ ${row.autoWorkload}` : 'กรอก FTE')}
          {num('minimum_fte', 'ขั้นต่ำ/อัตราส่วน/จุดบริการ (FTE)')}
          {num('proposed_rn', 'กรอบที่เสนอ: RN (คน)', `ว่าง = แบ่งอัตโนมัติ ${row.icu ? '90/10' : '70/30'}`, '1')}
          {num('proposed_aide', 'กรอบที่เสนอ: ผู้ช่วย (คน)', undefined, '1')}
          {num('actual_rn', 'มีจริง: RN (คน)')}
          {num('actual_aide', 'มีจริง: ผู้ช่วย (คน)')}
          {num('ot_shifts_per_day', 'OT ที่ใช้อยู่ (เวร/วัน)')}
          <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">หมายเหตุ
            <input className={input + ' mt-1'} value={f.note} onChange={set('note')} maxLength={500} />
          </label>
        </div>
        {row.autoWorkload !== null && <p className="mt-2 text-xs text-sky-800">ภาระงานคำนวณจากประเภทผู้ป่วยในข้อมูลรายเวร (สูตร WISN) = {row.autoWorkload} FTE{row.productivity !== null && ` • Productivity เฉลี่ย ${row.productivity}%`}</p>}
        {error && <div role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-800">{error}</div>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-xl border border-slate-300 px-4 py-2 text-sm">ยกเลิก</button>
          <button type="button" onClick={() => void save()} disabled={saving} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </div>
      </div>
    </div>
  );
}
