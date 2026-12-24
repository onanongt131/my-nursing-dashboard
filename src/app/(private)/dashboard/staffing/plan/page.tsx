'use client';
import {useEffect, useState} from 'react';
import {PLAN_METHODS, STATUS, methodLabel, type PlanStatus} from '@/lib/staffingPlan';
import PlanSummary, {fmt, usePlanSummary, type PlanItem} from '@/components/StaffingPlanSummary';

type Row = PlanItem;
type Data = {year: number; period: {start: string; end: string}; tableReady: boolean; canEdit: boolean; items: Row[]};

const pair = (a: number | null, b: number | null) => a === null && b === null ? '–' : `${fmt(a)}/${fmt(b)}`;
const currentFiscalYear = () => { const d = new Date(); return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0); };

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
  const summary = usePlanSummary(items);
  const visible = items.filter(r => filter === 'all' ? true : filter === 'issues' ? r.issues.length > 0 : r.status === filter);
  const grouped = [...new Set(visible.map(r => r.group))].map(g => ({group: g, rows: visible.filter(r => r.group === g)}));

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
        <PlanSummary summary={summary} />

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
            <table className="w-full min-w-[860px] text-sm">
              <colgroup>
                <col /><col className="w-[92px]" /><col className="w-[80px]" /><col className="w-[116px]" /><col className="w-[108px]" />
                <col className="w-[64px]" /><col className="w-[64px]" /><col className="w-[92px]" /><col className="w-[96px]" /><col />
                {data.canEdit && <col className="w-[56px]" />}
              </colgroup>
              <thead className="bg-slate-100 text-xs text-slate-700">
                <tr className="[&>th]:whitespace-nowrap [&>th]:px-1.5 [&>th]:py-2 [&>th]:align-middle">
                  <th className="text-left">หน่วยงาน</th>
                  <th className="text-right">ภาระงาน (FTE)</th>
                  <th className="text-right">ขั้นต่ำ (FTE)</th>
                  <th className="text-right">กรอบที่เสนอ (คน)</th>
                  <th className="text-right">มีจริง (คน)</th>
                  <th className="text-right">ขาด</th>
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
                      <tr key={r.id} className="[&>td]:px-1.5 [&>td]:py-2 [&>td]:align-top">
                        <td className="whitespace-nowrap font-medium">{r.name}</td>
                        <td className="text-right tabular-nums">{fmt(r.workload, 1)}{r.workload_fte === null && r.autoWorkload !== null && <div className="text-[10px] text-sky-700" title={`${methodLabel('patient_class')} จากข้อมูลรายเวร`}>อัตโนมัติ</div>}</td>
                        <td className="text-right tabular-nums">{fmt(r.minimum_fte, 1)}</td>
                        <td className="text-right tabular-nums"><b>{fmt(r.proposed)}</b>{r.planRn !== null && <div className="whitespace-nowrap text-[11px] text-slate-500" title={r.proposed_rn === null && r.proposed_aide === null ? `แบ่งอัตโนมัติ ${r.icu ? '90/10 (ICU)' : '70/30'}` : 'กรอกเอง'}>RN {r.rnRaisedFrom !== null && <span className="cursor-help text-amber-600" title={`คำนวณได้ RN ${r.rnRaisedFrom} คน ปรับเป็นขั้นต่ำต่อหอ (จัดเวรได้ครบ)`}>▲ขั้นต่ำ </span>}{fmt(r.planRn)} • ผช. {fmt(r.planAide)}</div>}</td>
                        <td className="text-right tabular-nums"><b>{fmt(r.actual, Number.isInteger(r.actual ?? 0) ? 0 : 1)}</b>{r.actual !== null && <div className="whitespace-nowrap text-[11px] text-slate-500" title={`RN: ${r.actualRnSource === 'staff' ? 'นับจากรายชื่อเจ้าหน้าที่' : 'กรอกแล้ว (ใช้ร่วมกับแท็บ WISN)'} • ผู้ช่วย: ${r.actual_aide !== null ? 'กรอกในแผน' : 'นับจากรายชื่อเจ้าหน้าที่'}`}>RN {fmt(r.actualRn)} • ผช. {fmt(r.actualAide)}{(r.actualRnSource === 'staff' || (r.actual_aide === null && r.actualAide !== null)) && <span className="text-sky-700"> *</span>}</div>}</td>
                        <td className="text-right tabular-nums font-semibold" style={{color: (r.gap ?? 0) > 0 ? STATUS[r.status].color : (r.gap ?? 0) < 0 ? STATUS.ok.color : undefined}}>{r.gap === null ? '–' : r.gap > 0 ? fmt(r.gap) : r.gap < 0 ? `เกิน ${fmt(-r.gap)}` : '0'}
                          {r.gap !== null && r.planRn !== null && r.planAide !== null && r.actualRn !== null && r.actualAide !== null && (() => {
                            const part = (d: number) => (d > 0 ? fmt(d) : d < 0 ? `เกิน ${fmt(-d)}` : '0');
                            return <div className="whitespace-nowrap text-[11px] font-normal text-slate-500" title="กรอบที่เสนอ − มีจริง แยก RN และผู้ช่วย">RN {part(r.planRn - r.actualRn)} • ผช. {part(r.planAide - r.actualAide)}</div>;
                          })()}</td>
                        <td className="text-right tabular-nums" style={{color: (r.gap ?? 0) > 0 ? STATUS[r.status].color : undefined}}>{r.gapPct === null ? '–' : `${fmt(r.gapPct, 1)}%`}</td>
                        <td className="text-right tabular-nums" style={{color: prodOut ? STATUS.watch.color : undefined}} title={prodOut ? 'อยู่นอกช่วง 85–115%' : undefined}>{r.productivity === null ? '–' : `${fmt(r.productivity, 0)}%`}{prodOut && ' ⚠'}</td>
                        <td><span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{background: STATUS[r.status].color}} />{STATUS[r.status].label}</span>
                          {r.missing.length > 0 && <div className="text-[11px] text-slate-500">ขาด: {r.missing.join(', ')}</div>}</td>
                        <td className="text-xs">{r.issues.length ? <ul className="list-disc pl-4 text-amber-800">{r.issues.map(i => <li key={i}>{i}</li>)}</ul> : r.status === 'none' ? <span className="text-slate-400">–</span> : <span className="text-emerald-700">ผ่าน</span>}</td>
                        {data.canEdit && <td><button type="button" onClick={() => setEditing(r)} className="whitespace-nowrap rounded-lg border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50">แก้ไข</button></td>}
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">ภาระงาน “อัตโนมัติ” = คำนวณจากประเภทผู้ป่วยในข้อมูลรายเวร (สูตร WISN) • RN มีจริงใช้ค่าเดียวกับแท็บ WISN (กรอกหน้าไหนก็ได้) • * = นับจากรายชื่อเจ้าหน้าที่ • กรอบ RN/ผู้ช่วย แบ่งอัตโนมัติตามสัดส่วน RN ในค่ามาตรฐาน WISN (ค่าเริ่มต้น สามัญ 70/30 • ICU 90/10, RN ปัดขึ้น) เมื่อไม่ได้กรอกเอง • Productivity ⚠ = นอกช่วง 85–115% • ผช. = ผู้ช่วย</p>
        </section>
      </>}

      {editing && data && <EditDialog row={editing} year={data.year} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReload(k => k + 1); }} />}
    </div>
  );
}

const input = 'w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-emerald-600 focus:outline-none';
function EditDialog({row, year, onClose, onSaved}: {row: Row; year: number; onClose: () => void; onSaved: () => void}) {
  const s = (v: number | null) => v === null ? '' : String(v);
  const [f, setF] = useState({
    method: row.method ?? '', workload_fte: s(row.workload_fte), minimum_fte: s(row.minimum_fte),
    proposed_rn: s(row.proposed_rn), proposed_aide: s(row.proposed_aide), actual_rn: s(row.actualRnSource === 'staff' ? null : row.actualRn), actual_aide: s(row.actual_aide),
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
          {num('actual_rn', 'มีจริง: RN (คน) • ใช้ร่วมกับแท็บ WISN', row.actualRnSource === 'staff' && row.actualRn !== null ? `ว่าง = นับจากรายชื่อเจ้าหน้าที่ (${row.actualRn})` : 'ว่าง = นับจากรายชื่อเจ้าหน้าที่')}
          {num('actual_aide', 'มีจริง: ผู้ช่วย (คน)', row.actualSource !== 'plan' && row.actualAide !== null ? `ว่าง = ใช้ ${row.actualAide} (จากรายชื่อเจ้าหน้าที่)` : undefined)}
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
