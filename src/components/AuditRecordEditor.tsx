'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AUDIT_ITEM_IDS, AUDIT_SECTIONS, auditNotes, auditScore } from '@/lib/auditChartItems';

type Rec = Record<string, any>;
const HEADER = ['audit_date', 'patient_hn', 'disease', 'auditor_name', 'notes'] as const;

/** แก้ไข Audit เวชระเบียน ในรูปแบบเดียวกับหน้าต่างลงข้อมูล (คะแนน 1–4 / NA + หมายเหตุเมื่อ < 4) */
export default function AuditRecordEditor({ id, title, onClose, onSaved }: { id: string | number; title: string; onClose: () => void; onSaved: () => void }) {
  const [original, setOriginal] = useState<Rec | null>(null);
  const [form, setForm] = useState<Rec>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const url = `/api/review-records/nursing_chart_audits/${encodeURIComponent(String(id))}`;

  useEffect(() => {
    const c = new AbortController();
    fetch(url, { cache: 'no-store', signal: c.signal })
      .then(async (r) => { const b = await r.json(); if (!r.ok) throw new Error(b.error || 'อ่านรายการไม่สำเร็จ'); return b.item as Rec; })
      .then((item) => {
        const notes = auditNotes(item), f: Rec = {};
        for (const k of HEADER) f[k] = item[k] ?? '';
        for (const k of AUDIT_ITEM_IDS) { f[k] = auditScore(item, k); f[k + '_note'] = notes[k] ?? ''; }
        setOriginal(item); setForm(f);
      })
      .catch((e) => { if (!c.signal.aborted) setError(e.message); });
    return () => c.abort();
  }, [url]);

  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = prev; }; }, []);

  const missingNotes = useMemo(() => AUDIT_ITEM_IDS.filter((k) => /^[1-3]$/.test(form[k] ?? '') && !String(form[k + '_note'] ?? '').trim()), [form]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!original || busy) return;
    if (!form.audit_date) return setError('กรุณาระบุวันที่ประเมิน');
    if (missingNotes.length) return setError('กรุณาระบุหมายเหตุข้อบกพร่องสำหรับข้อที่คะแนนน้อยกว่า 4');
    const next: Rec = {};
    for (const k of HEADER) next[k] = String(form[k] ?? '').trim() || null;
    next.audit_month = String(form.audit_date).slice(0, 7);
    const na: string[] = [];
    for (const k of AUDIT_ITEM_IDS) { const v = form[k]; if (v === 'NA') na.push(k); next[k] = /^[1-4]$/.test(v) ? Number(v) : null; }
    for (const s of AUDIT_SECTIONS) {
      const lines = s.groups.flatMap((g) => g.items).filter((i) => /^[1-3]$/.test(form[i.id] ?? '') && String(form[i.id + '_note']).trim()).map((i) => `${i.id}: ${String(form[i.id + '_note']).trim()}`);
      next[`s${s.no}_notes`] = lines.join('\n') || null;
    }
    if ('audit_na_keys' in original) next.audit_na_keys = na.length ? na : null;
    const changes: Rec = {}, orig: Rec = {};
    for (const [k, v] of Object.entries(next)) {
      if (!(k in original)) continue;
      const before = original[k] === undefined ? null : original[k];
      const same = k === 'audit_na_keys' ? JSON.stringify(before ?? null) === JSON.stringify(v) : String(before ?? '') === String(v ?? '');
      if (!same) { changes[k] = v; orig[k] = before; }
    }
    if (!Object.keys(changes).length) return onClose();
    setBusy(true); setError('');
    try {
      const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ changes, original: orig }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
      onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ'); } finally { setBusy(false); }
  }

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-slate-950/60 p-3">
      <form onSubmit={save} className="flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <header className="shrink-0 bg-teal-800 p-4 text-white"><h2 className="font-bold">{title}</h2><p className="mt-1 text-sm">Audit เวชระเบียน · บันทึกทับรายการเดิม โดยคงสถานะเดิม</p></header>
        <main className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {!original ? <p className="text-sm text-slate-500">{error || 'กำลังโหลด…'}</p> : <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700">วันที่ประเมิน<input type="date" value={form.audit_date || ''} onChange={(e) => set('audit_date', e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal" required /></label>
              <label className="text-sm font-semibold text-slate-700">HN<input value={form.patient_hn || ''} onChange={(e) => set('patient_hn', e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal" /></label>
              <label className="text-sm font-semibold text-slate-700">โรค<input value={form.disease || ''} onChange={(e) => set('disease', e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal" /></label>
              <label className="text-sm font-semibold text-slate-700">ผู้ประเมิน<input value={form.auditor_name || ''} onChange={(e) => set('auditor_name', e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal" /></label>
              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">หมายเหตุ<textarea value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} rows={2} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal" /></label>
            </div>
            {AUDIT_SECTIONS.map((s) => (
              <section key={s.no} className="space-y-2">
                <h3 className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-extrabold text-emerald-900">{s.title}</h3>
                {s.groups.map((g, gi) => (
                  <div key={gi} className="space-y-2">
                    {g.title && <p className="text-xs font-bold text-emerald-800">{g.title}</p>}
                    {g.items.map((it) => {
                      const v = form[it.id] ?? '', low = /^[1-3]$/.test(v);
                      return (
                        <div key={it.id} className="space-y-2 rounded-xl border bg-white p-3">
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-xs font-semibold text-gray-800">{it.label}</span>
                            <input value={v} maxLength={2} placeholder="1-4 หรือ NA"
                              onChange={(e) => { const x = e.target.value.toUpperCase(); if (x === '' || x === 'N' || x === 'NA' || /^[1-4]$/.test(x)) set(it.id, x); }}
                              className="w-28 shrink-0 rounded border bg-gray-50 p-1 text-center text-sm font-bold uppercase placeholder:text-xs placeholder:font-normal" />
                          </div>
                          {low && <input value={form[it.id + '_note'] || ''} onChange={(e) => set(it.id + '_note', e.target.value)} placeholder="⚠️ ระบุหมายเหตุข้อบกพร่อง..."
                            className={`w-full rounded border p-1.5 text-xs text-gray-800 ${String(form[it.id + '_note'] || '').trim() ? 'border-amber-300 bg-amber-50' : 'border-rose-400 bg-rose-50'}`} />}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </section>
            ))}
          </>}
        </main>
        <footer className="flex shrink-0 items-center justify-end gap-3 border-t p-4">
          {original && <p role="alert" className="mr-auto text-sm text-red-700">{error}</p>}
          <button type="button" onClick={onClose} className="rounded-xl bg-slate-100 px-4 py-2 text-sm">ปิด</button>
          <button type="submit" disabled={!original || busy} className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}</button>
        </footer>
      </form>
    </div>,
    document.body,
  );
}
