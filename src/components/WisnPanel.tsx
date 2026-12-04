'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { WISN_DEFAULT, wisnLabelOf, wisnLevelOf, type WisnConfig } from '@/lib/wisn';

type Item = {
  id: number; name: string; group: string; icu: boolean; daysWithData: number;
  census: number[]; patients: number; nursingHours: number | null;
  requiredTotal: number | null; requiredRn: number | null;
  rnActual: number | null; rnSource: 'manual' | 'staff' | null; staffRn: number | null;
  ratio: number | null; gap: number | null; canEdit: boolean;
};
type Data = { month: string; fiscalYear: number; period: { start: string; end: string }; config: WisnConfig; configSaved: boolean; tableReady: boolean; canEditConfig: boolean; items: Item[] };

const TYPES = ['ประเภท 1', 'ประเภท 2', 'ประเภท 3', 'ประเภท 4', 'ประเภท 5'];
const badge = (v: number | null) => { const l = wisnLevelOf(v); return l === 'green' ? 'bg-emerald-50 text-emerald-700' : l === 'yellow' ? 'bg-amber-50 text-amber-700' : l === 'red' ? 'bg-rose-50 text-rose-700' : 'bg-gray-100 text-gray-500'; };
const fmt = (v: number | null, d = 1) => (v === null ? '—' : v.toFixed(d));
const thDate = (iso: string) => new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
const sum = (list: Item[], k: 'requiredRn' | 'rnActual' | 'requiredTotal') => list.reduce((t, u) => t + (u[k] ?? 0), 0);

export default function WisnPanel({ month }: { month: string }) {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(''), [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(false), [msg, setMsg] = useState('');

  useEffect(() => {
    const c = new AbortController();
    setError('');
    fetch('/api/wisn?month=' + month, { cache: 'no-store', signal: c.signal })
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'อ่านข้อมูล WISN ไม่สำเร็จ'); setData(d); })
      .catch((e) => { if (!c.signal.aborted) { setData(null); setError(e.message); } });
    return () => c.abort();
  }, [month, reload]);

  const save = useCallback(async (body: Record<string, unknown>) => {
    if (!data) return false;
    setMsg('');
    const r = await fetch('/api/wisn', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fiscal_year: data.fiscalYear, ...body }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(d.error || 'บันทึกไม่สำเร็จ'); return false; }
    setReload((n) => n + 1);
    return true;
  }, [data]);

  if (error) return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>;
  if (!data || data.month !== month) return <p role="status" className="p-6 text-sm text-gray-500">กำลังคำนวณ WISN…</p>;

  const withReq = data.items.filter((u) => u.requiredRn !== null && u.rnActual !== null);
  const req = sum(withReq, 'requiredRn'), act = sum(withReq, 'rnActual'), overall = req > 0 ? act / req : null;
  const short = data.items.filter((u) => u.ratio !== null && u.ratio < 1).length;
  const groups = [...new Set(data.items.map((u) => u.group))].sort((a, b) => a.localeCompare(b, 'th'));
  const lastDay = new Date(new Date(data.period.end + 'T00:00:00Z').getTime() - 86400000).toISOString().slice(0, 10);

  return (
    <section className="w-full space-y-4 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-gray-800">WISN · อัตรากำลังตามภาระงาน ปีงบประมาณ {data.fiscalYear}</h3>
          <p className="mt-0.5 text-xs text-gray-500">ภาระงานเฉลี่ยจากสถิติรายเวร {thDate(data.period.start)} – {thDate(lastDay)} · RN ที่มีจริงดึงจากตาราง staff ก่อน แก้ไขได้</p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <Stat label="WISN ratio รวม" value={fmt(overall, 2)} cls={badge(overall)} sub={wisnLabelOf(overall)} />
          <Stat label="RN มีจริง / ต้องมี" value={`${fmt(act, 0)} / ${fmt(req, 1)}`} sub={`${withReq.length} หน่วยงาน`} />
          <Stat label="หน่วยงานที่ขาด RN" value={String(short)} cls={short ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'} sub="WISN ratio < 1.00" />
        </div>
      </div>

      {!data.tableReady && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">ยังไม่ได้สร้างตาราง WISN — ใช้ค่าเริ่มต้นและจำนวน RN จากตาราง staff ไปก่อน (ผู้ดูแลระบบรัน supabase/wisn.sql เพื่อให้แก้ไขได้)</p>}
      {msg && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{msg}</p>}

      <ConfigBox config={data.config} saved={data.configSaved} canEdit={data.canEditConfig} editing={editing} setEditing={setEditing}
        onSave={async (config) => { if (await save({ config })) setEditing(false); }} onReset={() => save({ config: null })} />

      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-xs text-gray-500">
              <th className="px-3 py-2 text-left">หน่วยงาน</th>
              <th className="px-3 py-2 text-right" title="ผู้ป่วยเฉลี่ยต่อวัน (รวมประเภท 1–5)">ผู้ป่วย/วัน</th>
              <th className="px-3 py-2 text-right">ชม.การพยาบาล/วัน</th>
              <th className="px-3 py-2 text-right">อัตรากำลังที่ต้องมี</th>
              <th className="px-3 py-2 text-right">RN ที่ต้องมี</th>
              <th className="px-3 py-2 text-center">RN ที่มีจริง</th>
              <th className="px-3 py-2 text-right">ขาด/เกิน</th>
              <th className="px-3 py-2 text-center">WISN ratio</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const list = data.items.filter((u) => u.group === g), gl = list.filter((u) => u.requiredRn !== null && u.rnActual !== null);
              const gr = sum(gl, 'requiredRn'), ga = sum(gl, 'rnActual'), gRatio = gr > 0 ? ga / gr : null;
              const needed = list.filter((u) => u.requiredRn !== null).length, complete = needed > 0 && gl.length === needed;
              return (
                <Fragment key={g}>
                  <tr className="bg-emerald-50/60 text-xs font-bold text-emerald-900">
                    <td className="px-3 py-1.5">{g}</td><td colSpan={2} />
                    <td className="px-3 py-1.5 text-right tabular-nums">{fmt(sum(list, 'requiredTotal'))}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{fmt(sum(list, 'requiredRn'))}</td>
                    <td className="px-3 py-1.5 text-center tabular-nums">{list.some((u) => u.rnActual !== null) ? fmt(sum(list, 'rnActual'), 0) : '—'}</td>
                    {complete ? <>
                      <td className={`px-3 py-1.5 text-right tabular-nums ${ga - gr < 0 ? 'text-rose-700' : ''}`}>{`${ga - gr > 0 ? '+' : ''}${(ga - gr).toFixed(1)}`}</td>
                      <td className="px-3 py-1.5 text-center"><span className={`rounded-md px-2 py-0.5 ${badge(gRatio)}`}>{fmt(gRatio, 2)}</span></td>
                    </> : <td colSpan={2} className="px-3 py-1.5 text-center text-[11px] font-normal text-gray-400">กรอก RN แล้ว {gl.length}/{needed} หน่วยงาน</td>}
                  </tr>
                  {list.map((u) => <Row key={u.id} u={u} onSave={(rn) => save({ department_id: u.id, rn_actual: rn })} />)}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] leading-relaxed text-gray-500">
        อัตรากำลังที่ต้องมี = Σ(ผู้ป่วยเฉลี่ยต่อวันแต่ละประเภท × ชม.การพยาบาล) × 365 × (1 + ตัวเผื่อ) ÷ (วันทำงานต่อปี × ชม.ต่อวัน) ·
        RN ที่ต้องมี = อัตรากำลังที่ต้องมี × สัดส่วน RN · WISN ratio = RN ที่มีจริง ÷ RN ที่ต้องมี (≥ 1.00 เพียงพอ, 0.80–0.99 ขาดเล็กน้อย, &lt; 0.80 ขาดมาก)
      </p>
    </section>
  );
}

function Stat({ label, value, sub, cls = 'bg-gray-50 text-gray-800' }: { label: string; value: string; sub: string; cls?: string }) {
  return <div className={`rounded-xl px-3 py-2 ${cls}`}><p className="text-[10px] font-semibold opacity-70">{label}</p><p className="text-lg font-black tabular-nums">{value}</p><p className="text-[10px] opacity-70">{sub}</p></div>;
}

function Row({ u, onSave }: { u: Item; onSave: (rn: number | null) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false), [val, setVal] = useState(''), [busy, setBusy] = useState(false);
  const start = () => { setVal(u.rnActual === null ? '' : String(u.rnActual)); setEditing(true); };
  const commit = async (rn: number | null) => { setBusy(true); if (await onSave(rn)) setEditing(false); setBusy(false); };
  const ok = val !== '' && Number.isFinite(Number(val)) && Number(val) >= 0 && Number(val) <= 500;
  const census = u.census.map((c, i) => `${TYPES[i]}: ${c.toFixed(1)}`).join(' · ');
  return (
    <tr className="border-b border-gray-50 hover:bg-gray-50/60">
      <td className="px-3 py-2"><span className="font-semibold text-gray-800">{u.name}</span>{u.icu && <span className="ml-1.5 rounded bg-sky-50 px-1 text-[10px] font-bold text-sky-700">ICU</span>}</td>
      <td className="px-3 py-2 text-right tabular-nums" title={u.daysWithData ? `${census} · ${u.daysWithData} วันที่มีข้อมูล` : 'ยังไม่มีสถิติรายเวร'}>{u.daysWithData ? u.patients.toFixed(1) : '—'}</td>
      <td className="px-3 py-2 text-right tabular-nums">{fmt(u.nursingHours)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{fmt(u.requiredTotal)}</td>
      <td className="px-3 py-2 text-right font-semibold tabular-nums">{fmt(u.requiredRn)}</td>
      <td className="px-3 py-2 text-center">
        {editing ? <span className="inline-flex items-center gap-1">
          <input type="number" min={0} max={500} step="any" value={val} autoFocus onChange={(e) => setVal(e.target.value)} aria-label={`RN ที่มีจริง ${u.name}`}
            onKeyDown={(e) => { if (e.key === 'Enter' && ok) void commit(Number(val)); if (e.key === 'Escape') setEditing(false); }}
            className="w-16 rounded-md border border-emerald-300 px-1.5 py-0.5 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30" />
          <button type="button" disabled={busy || !ok} onClick={() => commit(Number(val))} aria-label="บันทึก" title="บันทึก (Enter)" className="rounded-md p-1 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40">✓</button>
          <button type="button" disabled={busy} onClick={() => setEditing(false)} aria-label="ยกเลิก" title="ยกเลิก (Esc)" className="rounded-md p-1 text-gray-400 hover:bg-gray-100">✕</button>
          {u.rnSource === 'manual' && <button type="button" disabled={busy} onClick={() => commit(null)} title={u.staffRn === null ? 'ลบค่าที่กรอก' : `กลับไปใช้จำนวนจากตาราง staff (${u.staffRn})`} className="rounded-md p-1 text-[11px] text-gray-400 hover:bg-gray-100 hover:text-gray-700">↺</button>}
        </span> : <span className="group inline-flex items-center gap-1">
          <span className={`tabular-nums ${u.rnActual === null ? 'text-gray-300' : 'font-semibold text-gray-800'}`}>{fmt(u.rnActual, 0)}</span>
          {u.rnSource && <span className={`text-[10px] ${u.rnSource === 'manual' ? 'text-emerald-700' : 'text-gray-400'}`} title={u.rnSource === 'manual' ? 'กรอกโดยหน่วยงาน' : 'นับจากตาราง staff'}>{u.rnSource === 'manual' ? 'กรอกเอง' : 'staff'}</span>}
          {u.canEdit && <button type="button" onClick={start} aria-label={`แก้จำนวน RN ${u.name}`} title="กรอกจำนวน RN ที่มีจริง" className="rounded-md p-1 text-gray-400 hover:bg-emerald-50 hover:text-emerald-700">
            <svg aria-hidden="true" viewBox="0 0 20 20" width="13" height="13" fill="currentColor"><path d="M13.6 2.6a2 2 0 0 1 2.8 2.8l-.9.9-2.8-2.8.9-.9ZM11.6 4.6l2.8 2.8-8 8H3.6v-2.8l8-8Z" /></svg>
          </button>}
        </span>}
      </td>
      <td className={`px-3 py-2 text-right tabular-nums ${u.gap !== null && u.gap < 0 ? 'font-semibold text-rose-700' : 'text-gray-700'}`}>{u.gap === null ? '—' : `${u.gap > 0 ? '+' : ''}${u.gap.toFixed(1)}`}</td>
      <td className="px-3 py-2 text-center"><span className={`rounded-md px-2 py-0.5 text-xs font-bold ${badge(u.ratio)}`} title={wisnLabelOf(u.ratio)}>{fmt(u.ratio, 2)}</span></td>
    </tr>
  );
}

function ConfigBox({ config, saved, canEdit, editing, setEditing, onSave, onReset }: { config: WisnConfig; saved: boolean; canEdit: boolean; editing: boolean; setEditing: (v: boolean) => void; onSave: (c: WisnConfig) => void; onReset: () => void }) {
  const [form, setForm] = useState(config);
  useEffect(() => { setForm(config); }, [config, editing]);
  const n = (v: string) => (v === '' ? NaN : Number(v));
  const input = (value: number, set: (v: number) => void, label: string, step = '0.5') => (
    <input type="number" step={step} value={Number.isNaN(value) ? '' : value} onChange={(e) => set(n(e.target.value))} aria-label={label} className="w-16 rounded-md border border-gray-200 px-1.5 py-0.5 text-right tabular-nums" />
  );
  return (
    <div className="rounded-xl bg-gray-50 p-3 text-xs text-gray-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold">ค่ามาตรฐาน {saved ? '(ตั้งค่าแล้ว)' : '(ค่าเริ่มต้นตามแนวทางสภาการพยาบาล)'}</p>
        {canEdit && !editing && <div className="flex gap-2">
          <button type="button" onClick={() => setEditing(true)} className="rounded-md border border-emerald-300 bg-white px-2 py-1 font-semibold text-emerald-800 hover:bg-emerald-50">แก้ค่ามาตรฐาน</button>
          {saved && <button type="button" onClick={onReset} className="rounded-md px-2 py-1 text-gray-500 hover:text-gray-800">คืนค่าเริ่มต้น</button>}
        </div>}
      </div>
      {!editing ? <p className="mt-1.5 leading-relaxed">
        ชม.การพยาบาลต่อผู้ป่วยต่อวัน: {config.hours.map((h, i) => `${TYPES[i]} = ${h}`).join(' · ')} ·
        วันทำงาน {config.workingDays} วัน/ปี × {config.hoursPerDay} ชม./วัน · ตัวเผื่อ {config.allowancePct}% · สัดส่วน RN สามัญ {config.rnPct.general}% ICU {config.rnPct.icu}%
      </p> : <div className="mt-2 space-y-2">
        <div className="flex flex-wrap items-center gap-3">ชม.การพยาบาล/ผู้ป่วย/วัน: {form.hours.map((h, i) => <label key={i} className="flex items-center gap-1">{TYPES[i]} {input(h, (v) => setForm({ ...form, hours: form.hours.map((x, k) => (k === i ? v : x)) as WisnConfig['hours'] }), TYPES[i])}</label>)}</div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1">วันทำงาน/ปี {input(form.workingDays, (v) => setForm({ ...form, workingDays: v }), 'วันทำงานต่อปี', '1')}</label>
          <label className="flex items-center gap-1">ชม./วัน {input(form.hoursPerDay, (v) => setForm({ ...form, hoursPerDay: v }), 'ชั่วโมงต่อวัน')}</label>
          <label className="flex items-center gap-1">ตัวเผื่อ % {input(form.allowancePct, (v) => setForm({ ...form, allowancePct: v }), 'ตัวเผื่อ', '1')}</label>
          <label className="flex items-center gap-1">RN สามัญ % {input(form.rnPct.general, (v) => setForm({ ...form, rnPct: { ...form.rnPct, general: v } }), 'สัดส่วน RN สามัญ', '1')}</label>
          <label className="flex items-center gap-1">RN ICU % {input(form.rnPct.icu, (v) => setForm({ ...form, rnPct: { ...form.rnPct, icu: v } }), 'สัดส่วน RN ICU', '1')}</label>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => onSave(form)} className="rounded-md bg-emerald-700 px-3 py-1 font-semibold text-white hover:bg-emerald-800">บันทึก</button>
          <button type="button" onClick={() => setForm(WISN_DEFAULT)} className="rounded-md border border-gray-200 bg-white px-3 py-1">ใช้ค่าเริ่มต้น</button>
          <button type="button" onClick={() => setEditing(false)} className="rounded-md px-3 py-1 text-gray-500">ยกเลิก</button>
        </div>
      </div>}
    </div>
  );
}
