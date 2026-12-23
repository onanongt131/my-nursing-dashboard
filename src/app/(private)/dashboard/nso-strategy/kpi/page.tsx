'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import PlanKpiDictionary from '@/components/PlanKpiDictionary';

// KPI Dictionary — ข้อมูลประจำตัวของตัวชี้วัดทุกตัว (นิยาม สูตร แหล่งข้อมูล ผู้รับผิดชอบ เป้าหมาย)
type Kpi = Record<string, any>;
const OP_NORMAL: Record<string, string> = { '≥': '>=', '=>': '>=', '≤': '<=', '=<': '<=', '==': '=' };
const normOp = (v: unknown) => { const s = String(v ?? '').trim(); return OP_NORMAL[s] ?? s; };
const OP_LABEL: Record<string, string> = { '>=': '≥', '>': '>', '=': '=', '<=': '≤', '<': '<' };
const TYPE_LABEL: Record<string, string> = { percent: 'ร้อยละ', rate: 'อัตรา', count: 'จำนวน' };
const FREQ_LABEL: Record<string, string> = { monthly: 'รายเดือน', quarterly: 'รายไตรมาส', 'half-yearly': 'ราย 6 เดือน', yearly: 'รายปี' };
const STRATEGY_NAME: Record<string, string> = { '1': 'Service Excellence', '2': 'Medical and Wellness Tourism', '3': 'PP&P Excellence', '4': 'Personnel Excellence', '5': 'Governance Excellence' };
const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === '';

/** รายการข้อมูลที่ควรมีของตัวชี้วัด 1 ตัว */
function checklist(k: Kpi) {
  const list = [
    { key: 'definition', label: 'นิยาม', ok: !blank(k.definition) },
    { key: 'numerator_def', label: 'ตัวตั้ง (A)', ok: !blank(k.numerator_def) },
    ...(k.Type === 'count' ? [] : [{ key: 'denominator_def', label: 'ตัวหาร (B)', ok: !blank(k.denominator_def) }]),
    { key: 'unit', label: 'หน่วย', ok: !blank(k.unit) },
    { key: 'operator', label: 'เครื่องหมายเป้าหมาย', ok: !!OP_LABEL[normOp(k.operator)] },
    { key: 'target_value', label: 'ค่าเป้าหมาย', ok: !blank(k.target_value) },
    { key: 'frequency', label: 'ความถี่', ok: !blank(k.frequency) },
    { key: 'data_source', label: 'แหล่งข้อมูล', ok: !blank(k.data_source) },
    { key: 'owner', label: 'ผู้รับผิดชอบ', ok: !blank(k.owner) },
  ];
  return { list, done: list.filter((x) => x.ok).length, total: list.length };
}
function targetIssue(k: Kpi): string | null {
  if (blank(k.target_value)) return 'ไม่มีค่าเป้าหมาย';
  if (!OP_LABEL[normOp(k.operator)]) return Number(k.target_value) === 0 ? 'ไม่ระบุเครื่องหมาย (ระบบตีความเป็น ≤ 0)' : 'ไม่ระบุเครื่องหมาย (ระบบตีความเป็น ≥)';
  return null;
}
const targetText = (k: Kpi) => (blank(k.target_value) ? '—' : `${OP_LABEL[normOp(k.operator)] ?? '?'} ${k.target_value}${k.unit ? ` ${k.unit}` : ''}`);
const groupOf = (k: Kpi) => (String(k.kpi_type ?? '').toUpperCase() === 'RM' ? 'rm' : !blank(k.strategic_id) ? 'plan' : 'category');
const formulaText = (k: Kpi) => {
  if (blank(k.numerator_def)) return null;
  if (k.Type === 'count' || blank(k.denominator_def)) return `จำนวน ${k.numerator_def}`;
  return `(A ÷ B)${blank(k.multiplier) ? '' : ` × ${Number(k.multiplier).toLocaleString('th-TH')}`}`;
};

export default function KpiDictionaryPage() {
  const [items, setItems] = useState<Kpi[] | null>(null);
  const [ready, setReady] = useState(true);
  const [canEdit, setCanEdit] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('all');
  const [status, setStatus] = useState('all');
  const [openId, setOpenId] = useState<number | null>(null);
  // system = KPI ในระบบ (ตาราง kpis) · plan = ตัวชี้วัดในร่างแผน 2570–2574
  const [view, setView] = useState<'system' | 'plan'>('system');
  useEffect(() => { if (new URLSearchParams(window.location.search).get('view') === 'plan') setView('plan'); }, []);

  useEffect(() => {
    fetch('/api/kpi-dictionary', { cache: 'no-store' }).then(async (r) => {
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'โหลดข้อมูลไม่สำเร็จ');
      setItems(b.items ?? []); setReady(!!b.ready); setCanEdit(!!b.canEdit);
    }).catch((e) => { setItems([]); setError(e.message); });
  }, []);

  const stats = useMemo(() => {
    const all = items ?? [];
    const complete = all.filter((k) => { const c = checklist(k); return c.done === c.total; }).length;
    return { total: all.length, complete, incomplete: all.length - complete, target: all.filter((k) => targetIssue(k)).length };
  }, [items]);

  const shown = useMemo(() => {
    const text = q.trim().toLowerCase();
    return (items ?? []).filter((k) =>
      (group === 'all' || groupOf(k) === group) &&
      (status === 'all' || (status === 'incomplete' ? checklist(k).done < checklist(k).total : status === 'target' ? !!targetIssue(k) : checklist(k).done === checklist(k).total)) &&
      (!text || [k.name, k.category, k.disease_name, k.department_name, k.owner, String(k.id)].some((v) => String(v ?? '').toLowerCase().includes(text))));
  }, [items, q, group, status]);

  const open = items?.find((k) => k.id === openId) ?? null;
  const saved = (id: number, changes: Kpi) => setItems((prev) => (prev ?? []).map((k) => (k.id === id ? { ...k, ...changes } : k)));

  return (
    <div className="min-h-screen bg-gray-50/50 px-4 pb-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-5 pt-4">
        <div className="rounded-3xl bg-[#083334] p-6 text-white shadow-xl sm:p-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-700/50 bg-emerald-800/60 px-3 py-1 text-xs font-semibold tracking-wide text-emerald-200">บริหารยุทธศาสตร์ NSO</span>
          <h1 className="mt-3 text-3xl font-black tracking-tight">KPI Dictionary</h1>
          <p className="mt-2 max-w-3xl text-sm text-emerald-100/80">ข้อมูลประจำตัวของตัวชี้วัด — นิยาม สูตรคำนวณ แหล่งข้อมูล ผู้รับผิดชอบ และเป้าหมาย ใช้เป็นมาตรฐานเดียวกันทุกหน่วยงานและทุกรายงาน</p>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { n: stats.total, t: 'ตัวชี้วัดทั้งหมด', c: 'text-white' },
              { n: stats.complete, t: 'ข้อมูลครบ', c: 'text-emerald-300' },
              { n: stats.incomplete, t: 'ข้อมูลยังไม่ครบ', c: 'text-amber-300' },
              { n: stats.target, t: 'เป้าหมายไม่ชัดเจน', c: 'text-rose-300' },
            ].map((s) => (
              <div key={s.t} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <div className={`text-2xl font-black ${s.c}`}>{items === null ? '…' : s.n}</div>
                <div className="text-xs text-emerald-100/80">{s.t}</div>
              </div>
            ))}
          </div>
        </div>

        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {!ready && canEdit && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            ยังไม่มีคอลัมน์ KPI Dictionary — รันไฟล์ <code className="font-mono">supabase/kpi_dictionary.sql</code> ใน Supabase SQL Editor แล้วรีเฟรชหน้านี้ จึงจะบันทึกนิยาม สูตร และแหล่งข้อมูลได้
          </p>
        )}

        <div role="tablist" aria-label="ชุดตัวชี้วัด" className="inline-flex rounded-xl border border-gray-200 bg-white p-1 shadow-sm">
          {([['system', 'KPI ในระบบ'], ['plan', 'ตัวชี้วัดแผน 2570–2574 (ร่าง)']] as const).map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`rounded-lg px-4 py-1.5 text-sm font-bold transition ${view === k ? 'bg-[#083334] text-white shadow' : 'text-gray-600 hover:bg-gray-50'}`}>{label}</button>)}
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 bg-white p-3 shadow-sm">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อตัวชี้วัด หมวด โรค หน่วยงาน ผู้รับผิดชอบ" aria-label="ค้นหา" className="min-w-0 flex-1 basis-64 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none" />
          {view === 'system' && <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="กลุ่มตัวชี้วัด" className="rounded-lg border border-gray-200 px-2 py-2 text-sm">
            <option value="all">ทุกกลุ่ม</option><option value="plan">KPI ตามแผน</option><option value="category">KPI ตามหมวด</option><option value="rm">KPI RM</option>
          </select>}
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="สถานะข้อมูล" className="rounded-lg border border-gray-200 px-2 py-2 text-sm">
            <option value="all">ทุกสถานะ</option><option value="incomplete">ข้อมูลยังไม่ครบ</option>{view === 'system' && <option value="target">เป้าหมายไม่ชัดเจน</option>}<option value="complete">ข้อมูลครบ</option>
          </select>
          {view === 'system' && <span className="text-xs text-gray-500">แสดง {shown.length} รายการ</span>}
        </div>

        {view === 'plan' ? <PlanKpiDictionary q={q} status={status} /> : <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
          {items === null ? <p className="p-8 text-center text-sm text-gray-400">กำลังโหลด…</p> : !shown.length ? <p className="p-8 text-center text-sm text-gray-400">ไม่พบตัวชี้วัดตามเงื่อนไข</p> : (
            <ul className="divide-y divide-gray-100">
              {shown.map((k) => {
                const c = checklist(k), issue = targetIssue(k), pct = Math.round((c.done / c.total) * 100);
                return (
                  <li key={k.id}>
                    <button type="button" onClick={() => setOpenId(k.id)} className="flex w-full flex-col gap-2 px-4 py-3 text-left hover:bg-emerald-50/40 lg:flex-row lg:items-center">
                      <span className="flex min-w-0 flex-1 items-start gap-3">
                        <span className="mt-0.5 w-10 shrink-0 text-right text-xs font-bold text-gray-400">#{k.id}</span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-gray-800">{k.name}</span>
                          <span className="mt-0.5 flex flex-wrap gap-1.5 text-[11px] text-gray-500">
                            {groupOf(k) === 'plan' && <span className="rounded bg-emerald-50 px-1.5 text-emerald-800">ยุทธศาสตร์ {k.strategic_id}{k.sub_strategy ? ` · กลยุทธ์ ${k.sub_strategy}` : ''}</span>}
                            {groupOf(k) === 'rm' && <span className="rounded bg-rose-50 px-1.5 text-rose-700">RM</span>}
                            {k.category && <span>{k.category}</span>}
                            {k.disease_name && <span>· {k.disease_name}</span>}
                            {k.department_name && <span>· {k.department_name}</span>}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-wrap items-center gap-3 pl-13 text-xs lg:w-[600px] lg:flex-nowrap lg:pl-0">
                        <span className="w-44 text-gray-500">เป้าหมาย <strong className="text-gray-800">{targetText(k)}</strong></span>
                        <span className="w-20 text-gray-500">{FREQ_LABEL[k.frequency] ?? k.frequency ?? '—'}</span>
                        <span className="flex w-32 items-center gap-2" title={c.list.filter((x) => !x.ok).map((x) => x.label).join(', ') || 'ครบ'}>
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full ${pct === 100 ? 'bg-emerald-600' : pct >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${pct}%` }} /></span>
                          <span className="w-10 text-right font-semibold text-gray-600">{c.done}/{c.total}</span>
                        </span>
                        {issue && <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">{issue}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>}
      </div>
      {open && createPortal(<KpiCard k={open} canEdit={canEdit && ready} onClose={() => setOpenId(null)} onSaved={saved} />, document.body)}
    </div>
  );
}

const FIELDS: { key: string; label: string; area?: boolean; hint?: string }[] = [
  { key: 'definition', label: 'นิยาม / ความหมาย', area: true },
  { key: 'objective', label: 'วัตถุประสงค์', area: true },
  { key: 'numerator_def', label: 'ตัวตั้ง (A)', area: true },
  { key: 'denominator_def', label: 'ตัวหาร (B)', area: true, hint: 'เว้นว่างได้ถ้าเป็นตัวชี้วัดแบบนับจำนวน' },
  { key: 'data_source', label: 'แหล่งข้อมูล', hint: 'เช่น ระบบบันทึกแผลกดทับ, HosXP, รายงานความเสี่ยง' },
  { key: 'owner', label: 'ผู้รับผิดชอบ / ผู้รายงาน' },
];

function KpiCard({ k, canEdit, onClose, onSaved }: { k: Kpi; canEdit: boolean; onClose: () => void; onSaved: (id: number, changes: Kpi) => void }) {
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState<Kpi>({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    const before = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => { document.body.style.overflow = before; window.removeEventListener('keydown', key); };
  }, [onClose]);
  const start = () => {
    setForm({ name: k.name ?? '', Type: k.Type ?? 'percent', operator: OP_LABEL[normOp(k.operator)] ? normOp(k.operator) : '', target_value: k.target_value ?? '', unit: k.unit ?? '', multiplier: k.multiplier ?? '', frequency: k.frequency ?? '', ...Object.fromEntries(FIELDS.map((f) => [f.key, k[f.key] ?? ''])) });
    setErr(''); setEdit(true);
  };
  const save = async () => {
    setSaving(true); setErr('');
    try {
      const r = await fetch('/api/kpi-dictionary', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: k.id, ...form }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
      onSaved(k.id, b.changes ?? {}); setEdit(false);
    } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); }
    setSaving(false);
  };
  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const c = checklist(k), issue = targetIssue(k), formula = formulaText(k);
  const input = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none';
  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="grid grid-cols-1 gap-1 border-b border-gray-100 py-2.5 sm:grid-cols-[170px_1fr] sm:gap-4"><dt className="text-xs font-semibold text-gray-500">{label}</dt><dd className="whitespace-pre-wrap text-sm text-gray-800">{children}</dd></div>
  );
  const empty = <span className="text-gray-300">ยังไม่ระบุ</span>;

  return (
    <div role="dialog" aria-modal="true" aria-label={k.name} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-3">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 bg-[#083334] px-5 py-4 text-white">
          <div className="min-w-0"><p className="text-xs text-emerald-200">KPI #{k.id}{k.strategic_id ? ` · ยุทธศาสตร์ ${k.strategic_id} ${STRATEGY_NAME[String(k.strategic_id)] ?? ''}` : k.category ? ` · ${k.category}` : ''}</p><h2 className="mt-0.5 font-bold leading-snug">{k.name}</h2></div>
          <button type="button" aria-label="ปิด" onClick={onClose} className="rounded-full px-2 text-2xl leading-none hover:bg-white/10">×</button>
        </header>
        <div className="overflow-y-auto px-5 py-4">
          {!edit ? (
            <>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {c.list.map((x) => <span key={x.key} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${x.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>{x.ok ? '✓' : '○'} {x.label}</span>)}
              </div>
              {issue && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{issue} — ควรระบุให้ชัดเพื่อให้ผ่าน/ไม่ผ่านถูกต้องในทุกรายงาน</p>}
              <dl>
                <Row label="นิยาม / ความหมาย">{k.definition || empty}</Row>
                <Row label="วัตถุประสงค์">{k.objective || empty}</Row>
                <Row label="ประเภทค่า">{TYPE_LABEL[k.Type] ?? k.Type ?? empty}</Row>
                <Row label="สูตรคำนวณ">{formula ? <><span className="font-semibold">{formula}</span>{k.unit && <span className="text-gray-500"> ({k.unit})</span>}</> : empty}</Row>
                <Row label="ตัวตั้ง (A)">{k.numerator_def || empty}</Row>
                {k.Type !== 'count' && <Row label="ตัวหาร (B)">{k.denominator_def || empty}</Row>}
                <Row label="เป้าหมาย">{blank(k.target_value) ? empty : <span className="font-semibold text-emerald-800">{targetText(k)}</span>}</Row>
                <Row label="ความถี่ในการรายงาน">{FREQ_LABEL[k.frequency] ?? k.frequency ?? empty}</Row>
                <Row label="แหล่งข้อมูล">{k.data_source || empty}</Row>
                <Row label="ผู้รับผิดชอบ">{k.owner || empty}</Row>
                <Row label="หน่วยงานที่ใช้">{k.department_name || 'ระดับองค์กร'}</Row>
              </dl>
              {k.dictionary_updated_at && <p className="mt-3 text-[11px] text-gray-400">ปรับปรุงล่าสุด {new Date(k.dictionary_updated_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
            </>
          ) : (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-gray-600">ชื่อตัวชี้วัด<textarea value={form.name} onChange={set('name')} rows={2} className={`${input} mt-1`} /></label>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="block text-xs font-semibold text-gray-600">ประเภทค่า<select value={form.Type} onChange={set('Type')} className={`${input} mt-1`}>{Object.entries(TYPE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="block text-xs font-semibold text-gray-600">เครื่องหมาย<select value={form.operator} onChange={set('operator')} className={`${input} mt-1`}><option value="">ไม่ระบุ</option>{Object.entries(OP_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="block text-xs font-semibold text-gray-600">ค่าเป้าหมาย<input type="number" step="any" value={form.target_value} onChange={set('target_value')} className={`${input} mt-1`} /></label>
                <label className="block text-xs font-semibold text-gray-600">หน่วย<input value={form.unit} onChange={set('unit')} placeholder="%, ต่อ 1,000 วันนอน" className={`${input} mt-1`} /></label>
                <label className="block text-xs font-semibold text-gray-600">ตัวคูณ<input type="number" step="any" value={form.multiplier} onChange={set('multiplier')} placeholder="100" className={`${input} mt-1`} /></label>
                <label className="block text-xs font-semibold text-gray-600">ความถี่<select value={form.frequency} onChange={set('frequency')} className={`${input} mt-1`}><option value="">ไม่ระบุ</option>{Object.entries(FREQ_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              </div>
              {FIELDS.map((f) => (
                <label key={f.key} className="block text-xs font-semibold text-gray-600">{f.label}{f.hint && <span className="ml-1 font-normal text-gray-400">({f.hint})</span>}
                  {f.area ? <textarea value={form[f.key]} onChange={set(f.key)} rows={2} className={`${input} mt-1`} /> : <input value={form[f.key]} onChange={set(f.key)} className={`${input} mt-1`} />}
                </label>
              ))}
              {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
            </div>
          )}
        </div>
        {canEdit && (
          <footer className="flex justify-end gap-2 border-t border-gray-100 px-5 py-3">
            {edit ? <>
              <button type="button" onClick={() => setEdit(false)} disabled={saving} className="rounded-lg border border-gray-200 px-4 py-2 text-sm">ยกเลิก</button>
              <button type="button" onClick={save} disabled={saving} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
            </> : <button type="button" onClick={start} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">แก้ไข</button>}
          </footer>
        )}
      </div>
    </div>
  );
}
