'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { PLAN_REVISION, type PlanDoc, type PlanKpi } from '@/lib/planSeed';
import type { PlanKpiDict } from '@/lib/planKpiDict';

// KPI Dictionary ของตัวชี้วัดในร่างแผนยุทธศาสตร์ 2570–2574 · เก็บในเอกสารแผน (nso_documents key=plan)
const FREQ: Record<string, string> = { monthly: 'รายเดือน', quarterly: 'รายไตรมาส', 'half-yearly': 'ราย 6 เดือน', yearly: 'รายปี' };
const EMPTY: PlanKpiDict = { definition: '', objective: '', numerator: '', denominator: '', multiplier: null, frequency: '', dataSource: '', owner: '' };
const COUNT_UNITS = ['ครั้ง', 'เรื่อง', 'ผลงาน', 'ราย', 'คน'];
type Row = { no: number; strategy: string; sub: string; subName: string; k: PlanKpi; dict: PlanKpiDict };
const isCount = (k: PlanKpi) => COUNT_UNITS.includes(k.unit ?? '');
const years = (period: string) => { const [a, b] = (period.match(/\d{4}/g) ?? []).map(Number); return a && b && b >= a ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : []; };

function checklist(r: Row) {
  const d = r.dict;
  const list = [
    { label: 'นิยาม', ok: !!d.definition.trim() },
    { label: 'ตัวตั้ง (A)', ok: !!d.numerator.trim() },
    ...(isCount(r.k) ? [] : [{ label: 'ตัวหาร (B)', ok: !!d.denominator.trim() }]),
    { label: 'หน่วย', ok: !!r.k.unit },
    { label: 'ค่าเป้าหมาย', ok: !!(r.k.targets?.some(Boolean) || r.k.target) },
    { label: 'ความถี่', ok: !!d.frequency },
    { label: 'แหล่งข้อมูล', ok: !!d.dataSource.trim() },
    { label: 'ผู้รับผิดชอบ', ok: !!d.owner.trim() },
  ];
  return { list, done: list.filter((x) => x.ok).length, total: list.length };
}
const formula = (r: Row) => !r.dict.numerator ? null : isCount(r.k) || !r.dict.denominator ? 'จำนวน A' : `(A ÷ B)${r.dict.multiplier ? ` × ${r.dict.multiplier.toLocaleString('th-TH')}` : ''}`;

export default function PlanKpiDictionary({ q, status }: { q: string; status: string }) {
  const [doc, setDoc] = useState<PlanDoc | null>(null);
  const [meta, setMeta] = useState({ status: 'draft', canEdit: false, ready: true });
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/nso-documents?key=plan', { cache: 'no-store' }).then(async (r) => {
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'โหลดแผนไม่สำเร็จ');
      setDoc(b.content); setMeta({ status: b.status, canEdit: !!b.canEdit, ready: !!b.ready });
    }).catch((e) => setError(e.message));
    const code = new URLSearchParams(window.location.search).get('code');
    if (code) setOpen(code);
  }, []);

  const rows = useMemo<Row[]>(() => (doc?.strategies ?? []).flatMap((s) => s.subs.flatMap((u) => u.kpis.map((k) => ({ no: s.no, strategy: s.name, sub: u.code, subName: u.name, k, dict: { ...EMPTY, ...k.dict } })))), [doc]);
  const shown = rows.filter((r) => {
    const c = checklist(r), t = q.trim().toLowerCase();
    return (status === 'all' || status === 'target' ? true : status === 'complete' ? c.done === c.total : c.done < c.total)
      && (!t || [r.k.code, r.k.name, r.dict.owner, r.dict.dataSource, r.strategy].some((v) => String(v ?? '').toLowerCase().includes(t)));
  });
  const complete = rows.filter((r) => { const c = checklist(r); return c.done === c.total; }).length;
  const ys = years(doc?.period ?? '');

  const save = async (code: string, k: PlanKpi) => {
    if (!doc) return false;
    const next: PlanDoc = { ...doc, revision: PLAN_REVISION, strategies: doc.strategies.map((s) => ({ ...s, subs: s.subs.map((u) => ({ ...u, kpis: u.kpis.map((x) => (x.code === code ? k : x)) })) })) };
    const r = await fetch('/api/nso-documents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'plan', content: next, status: meta.status }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
    setDoc(next); return true;
  };

  if (error) return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>;
  if (!doc) return <p className="p-8 text-center text-sm text-gray-400">กำลังโหลด…</p>;
  const current = rows.find((r) => r.k.code === open) ?? null;

  return (
    <>
      <p className="rounded-xl border border-sky-100 bg-sky-50 px-4 py-3 text-xs text-sky-900">
        ตัวชี้วัดของ<strong>ร่างแผนยุทธศาสตร์ {doc.period}</strong> {rows.length} ตัว · ข้อมูลครบ {complete} ตัว · เก็บไว้กับแผน ยังไม่นำไปคิดในรายงาน KPI จนกว่าแผนจะรับรองและสร้างเป็น KPI ในระบบ · นิยามที่มีให้เป็นร่างตั้งต้น ควรทบทวนก่อนใช้
      </p>
      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
        {!shown.length ? <p className="p-8 text-center text-sm text-gray-400">ไม่พบตัวชี้วัดตามเงื่อนไข</p> : (
          <ul className="divide-y divide-gray-100">
            {shown.map((r) => {
              const c = checklist(r), pct = Math.round((c.done / c.total) * 100);
              return (
                <li key={r.k.code ?? r.k.name}>
                  <button type="button" onClick={() => setOpen(r.k.code ?? null)} className="flex w-full flex-col gap-2 px-4 py-3 text-left hover:bg-emerald-50/40 lg:flex-row lg:items-center">
                    <span className="flex min-w-0 flex-1 items-start gap-3">
                      <span className="mt-0.5 w-16 shrink-0 text-right font-mono text-xs font-bold text-gray-400">{r.k.code}</span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-gray-800">{r.k.name}</span>
                        <span className="mt-0.5 flex flex-wrap gap-1.5 text-[11px] text-gray-500"><span className="rounded bg-emerald-50 px-1.5 text-emerald-800">ยุทธศาสตร์ {r.no} · กลยุทธ์ {r.sub}</span>{r.dict.owner && <span>{r.dict.owner}</span>}{r.k.kpiIds?.length ? <span className="text-sky-700">· เชื่อม KPI ในระบบ #{r.k.kpiIds.join(', #')}</span> : null}</span>
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-wrap items-center gap-3 text-xs lg:w-[480px] lg:flex-nowrap">
                      <span className="w-44 text-gray-500">เป้าหมาย {ys[0] ?? ''} <strong className="text-gray-800">{r.k.targets?.[0] || r.k.target}</strong>{r.k.unit ? ` ${r.k.unit}` : ''}</span>
                      <span className="w-20 text-gray-500">{FREQ[r.dict.frequency] ?? '—'}</span>
                      <span className="flex w-32 items-center gap-2" title={c.list.filter((x) => !x.ok).map((x) => x.label).join(', ') || 'ครบ'}>
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full ${pct === 100 ? 'bg-emerald-600' : pct >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${pct}%` }} /></span>
                        <span className="w-10 text-right font-semibold text-gray-600">{c.done}/{c.total}</span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {current && createPortal(<Card r={current} years={ys} canEdit={meta.canEdit && meta.ready} onClose={() => setOpen(null)} onSave={(k) => save(current.k.code!, k)} />, document.body)}
    </>
  );
}

function Card({ r, years: ys, canEdit, onClose, onSave }: { r: Row; years: number[]; canEdit: boolean; onClose: () => void; onSave: (k: PlanKpi) => Promise<boolean> }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    const before = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => { document.body.style.overflow = before; window.removeEventListener('keydown', key); };
  }, [onClose]);
  const d = r.dict, c = checklist(r), fx = formula(r);
  const start = () => { setF({ name: r.k.name, unit: r.k.unit ?? '', ...Object.fromEntries(ys.map((y, i) => [`t${i}`, r.k.targets?.[i] ?? ''])), definition: d.definition, objective: d.objective, numerator: d.numerator, denominator: d.denominator, multiplier: d.multiplier == null ? '' : String(d.multiplier), frequency: d.frequency, dataSource: d.dataSource, owner: d.owner }); setErr(''); setEdit(true); };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = async () => {
    if (!f.name.trim()) return setErr('กรุณาระบุชื่อตัวชี้วัด');
    const multiplier = f.multiplier.trim() === '' ? null : Number(f.multiplier);
    if (multiplier !== null && !Number.isFinite(multiplier)) return setErr('ตัวคูณต้องเป็นตัวเลข');
    const targets = ys.length ? ys.map((_, i) => f[`t${i}`].trim()) : r.k.targets;
    const k: PlanKpi = { ...r.k, name: f.name.trim(), ...(f.unit.trim() ? { unit: f.unit.trim() } : { unit: undefined }), ...(targets ? { targets, target: targets[0] || r.k.target } : {}),
      dict: { definition: f.definition.trim(), objective: f.objective.trim(), numerator: f.numerator.trim(), denominator: f.denominator.trim(), multiplier, frequency: f.frequency as PlanKpiDict['frequency'], dataSource: f.dataSource.trim(), owner: f.owner.trim() } };
    setSaving(true); setErr('');
    try { if (await onSave(k)) setEdit(false); } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); }
    setSaving(false);
  };
  const input = 'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none';
  const empty = <span className="text-gray-300">ยังไม่ระบุ</span>;
  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="grid grid-cols-1 gap-1 border-b border-gray-100 py-2.5 sm:grid-cols-[170px_1fr] sm:gap-4"><dt className="text-xs font-semibold text-gray-500">{label}</dt><dd className="whitespace-pre-wrap text-sm text-gray-800">{children}</dd></div>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label={r.k.name} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-3">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 bg-[#083334] px-5 py-4 text-white">
          <div className="min-w-0"><p className="text-xs text-emerald-200">{r.k.code} · ยุทธศาสตร์ {r.no} {r.strategy} · กลยุทธ์ {r.sub}</p><h2 className="mt-0.5 font-bold leading-snug">{r.k.name}</h2></div>
          <button type="button" aria-label="ปิด" onClick={onClose} className="rounded-full px-2 text-2xl leading-none hover:bg-white/10">×</button>
        </header>
        <div className="overflow-y-auto px-5 py-4">
          {!edit ? (
            <>
              <div className="mb-3 flex flex-wrap gap-1.5">{c.list.map((x) => <span key={x.label} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${x.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>{x.ok ? '✓' : '○'} {x.label}</span>)}</div>
              <dl>
                <Row label="นิยาม / ความหมาย">{d.definition || empty}</Row>
                <Row label="วัตถุประสงค์">{d.objective || empty}</Row>
                <Row label="สูตรคำนวณ">{fx ? <><span className="font-semibold">{fx}</span>{r.k.unit && <span className="text-gray-500"> ({r.k.unit})</span>}</> : empty}</Row>
                <Row label="ตัวตั้ง (A)">{d.numerator || empty}</Row>
                {!isCount(r.k) && <Row label="ตัวหาร (B)">{d.denominator || empty}</Row>}
                <Row label={`ค่าเป้าหมาย ${ys.length ? `${ys[0]}–${ys[ys.length - 1]}` : ''}`}>
                  {r.k.targets?.length ? <span className="flex flex-wrap gap-1">{r.k.targets.map((t, i) => <span key={i} className={`rounded-md px-2 py-0.5 text-xs font-bold ${i ? 'bg-gray-50 text-gray-600' : 'bg-emerald-50 text-emerald-800'}`}>{ys[i] ?? ''}: {t || '—'}</span>)}</span> : <span className="font-semibold text-emerald-800">{r.k.target}</span>}
                </Row>
                <Row label="ความถี่ในการรายงาน">{FREQ[d.frequency] ?? empty}</Row>
                <Row label="แหล่งข้อมูล">{d.dataSource || empty}</Row>
                <Row label="ผู้รับผิดชอบ">{d.owner || empty}</Row>
                <Row label="KPI ในระบบที่เชื่อม">{r.k.kpiIds?.length ? `#${r.k.kpiIds.join(', #')}` : <span className="text-gray-400">ยังไม่มี (ตัวชี้วัดใหม่)</span>}</Row>
              </dl>
            </>
          ) : (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-gray-600">ชื่อตัวชี้วัด<textarea rows={2} value={f.name} onChange={set('name')} className={input} /></label>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-gray-600">หน่วย<input value={f.unit} onChange={set('unit')} placeholder="ร้อยละ, ครั้ง, คะแนน" className={input} /></label>
                <label className="block text-xs font-semibold text-gray-600">ตัวคูณ<input type="number" step="any" value={f.multiplier} onChange={set('multiplier')} placeholder="100" className={input} /></label>
                <label className="block text-xs font-semibold text-gray-600">ความถี่<select value={f.frequency} onChange={set('frequency')} className={input}><option value="">ไม่ระบุ</option>{Object.entries(FREQ).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              </div>
              {ys.length > 0 && <div><p className="text-xs font-semibold text-gray-600">ค่าเป้าหมายรายปี <span className="font-normal text-gray-400">(เช่น ≥90%, 0, ≥65)</span></p>
                <div className="mt-1 grid grid-cols-5 gap-2">{ys.map((y, i) => <label key={y} className="block text-[11px] text-gray-500">{y}<input value={f[`t${i}`]} onChange={set(`t${i}`)} className={`${input} mt-0.5 px-2 text-center`} /></label>)}</div></div>}
              {([['definition', 'นิยาม / ความหมาย', 3], ['objective', 'วัตถุประสงค์', 2], ['numerator', 'ตัวตั้ง (A)', 2], ['denominator', 'ตัวหาร (B) — เว้นว่างถ้าเป็นการนับจำนวน', 2]] as const).map(([k, label, rows]) => (
                <label key={k} className="block text-xs font-semibold text-gray-600">{label}<textarea rows={rows} value={f[k]} onChange={set(k)} className={input} /></label>
              ))}
              <label className="block text-xs font-semibold text-gray-600">แหล่งข้อมูล<input value={f.dataSource} onChange={set('dataSource')} className={input} /></label>
              <label className="block text-xs font-semibold text-gray-600">ผู้รับผิดชอบ / ผู้รายงาน<input value={f.owner} onChange={set('owner')} className={input} /></label>
              {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
            </div>
          )}
        </div>
        {canEdit && (
          <footer className="flex justify-end gap-2 border-t border-gray-100 px-5 py-3">
            {edit ? <>
              <button type="button" onClick={() => setEdit(false)} disabled={saving} className="rounded-lg border border-gray-200 px-4 py-2 text-sm">ยกเลิก</button>
              <button type="button" onClick={submit} disabled={saving} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
            </> : <button type="button" onClick={start} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">แก้ไข</button>}
          </footer>
        )}
      </div>
    </div>
  );
}
