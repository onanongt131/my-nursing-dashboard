'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { fetchKpis } from '@/lib/kpiReportClient';
import { fmtNum, kpiResult, targetLabel } from '@/lib/kpiPerformance';
import { loadWorkforce, thMonth, type Workforce } from '@/lib/workforceSummary';
import { PLAN_STRATEGIES, type Quadrant, type StrategicIssue, type SwotDoc, type SwotItem, type SwotKind, type TowsItem } from '@/lib/swotSeed';

const KIND: Record<SwotKind, { title: string; sub: string; box: string; chip: string; head: string }> = {
  S: { title: 'Strengths (S)', sub: 'จุดแข็ง', box: 'border-emerald-200 bg-emerald-50/40', chip: 'bg-emerald-100 text-emerald-800 border-emerald-200', head: 'bg-emerald-700' },
  W: { title: 'Weaknesses (W)', sub: 'จุดอ่อน / ช่องว่างภายในที่ควรพัฒนา', box: 'border-amber-200 bg-amber-50/40', chip: 'bg-amber-100 text-amber-800 border-amber-200', head: 'bg-amber-600' },
  O: { title: 'Opportunities (O)', sub: 'โอกาส', box: 'border-sky-200 bg-sky-50/40', chip: 'bg-sky-100 text-sky-800 border-sky-200', head: 'bg-sky-700' },
  T: { title: 'Threats (T)', sub: 'ภัยคุกคาม / ความท้าทายภายนอก', box: 'border-rose-200 bg-rose-50/40', chip: 'bg-rose-100 text-rose-800 border-rose-200', head: 'bg-rose-700' },
};
const QUAD: Record<Quadrant, { title: string; sub: string }> = {
  SO: { title: 'SO Strategies', sub: 'ใช้จุดแข็งเพื่อใช้ประโยชน์จากโอกาส' },
  ST: { title: 'ST Strategies', sub: 'ใช้จุดแข็งเพื่อลดผลกระทบจากภัยคุกคาม' },
  WO: { title: 'WO Strategies', sub: 'ใช้โอกาสเพื่อลดจุดอ่อน' },
  WT: { title: 'WT Strategies', sub: 'ลดจุดอ่อนและหลีกเลี่ยง/ลดผลกระทบจากภัยคุกคาม' },
};
const kindOf = (code: string) => (code[0] as SwotKind) in KIND ? (code[0] as SwotKind) : 'S';
const YEARS = [2570, 2569, 2568, 2567, 2566, 2565];
const nextCode = (prefix: string, codes: string[]) => `${prefix}${Math.max(0, ...codes.filter((c) => c.startsWith(prefix) && /^\d+$/.test(c.slice(prefix.length))).map((c) => Number(c.slice(prefix.length)))) + 1}`;

export default function SwotPage() {
  const [doc, setDoc] = useState<SwotDoc | null>(null);
  const [meta, setMeta] = useState({ status: 'draft', updated_at: null as string | null, source: 'seed', ready: true, canEdit: false });
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'swot' | 'tows' | 'issues'>('swot');
  const [focus, setFocus] = useState<string | null>(null);
  const [strategyFilter, setStrategyFilter] = useState('all');
  const [kpis, setKpis] = useState<Map<number, any>>(new Map());
  const [workforce, setWorkforce] = useState<Workforce | undefined>(undefined);
  const [editing, setEditing] = useState<{ type: 'item'; value: SwotItem; isNew: boolean } | { type: 'tows'; value: TowsItem; isNew: boolean } | { type: 'issue'; value: StrategicIssue } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/nso-documents?key=swot', { cache: 'no-store' }).then(async (r) => {
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'โหลดข้อมูลไม่สำเร็จ');
      setDoc(b.content); setMeta({ status: b.status, updated_at: b.updated_at, source: b.source, ready: b.ready, canEdit: b.canEdit });
    }).catch((e) => setError(e.message));
    fetchKpis().then(({ data }) => setKpis(new Map((data ?? []).map((k) => [Number(k.id), k]))));
    loadWorkforce().then(setWorkforce, () => setWorkforce(null));
  }, []);

  const canEdit = meta.canEdit && meta.ready;
  const usedIn = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const t of doc?.tows ?? []) for (const f of t.factors) m.set(f, [...(m.get(f) ?? []), t.code]);
    return m;
  }, [doc]);
  const itemText = useMemo(() => new Map((doc?.items ?? []).map((i) => [i.code, i.text])), [doc]);

  const persist = async (next: SwotDoc, status = meta.status) => {
    setSaving(true); setError('');
    try {
      const r = await fetch('/api/nso-documents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'swot', content: next, status }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
      setDoc(next); setMeta((m) => ({ ...m, status, updated_at: b.updated_at, source: 'saved' }));
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); return false; } finally { setSaving(false); }
  };

  const evidenceChips = (item: SwotItem) => {
    const out: { key: string; text: string; tone: string; title: string }[] = [];
    for (const w of item.evidence?.workforce ?? []) {
      if (workforce === undefined) { out.push({ key: w, text: w === 'wisn' ? 'RN ขึ้นเวร/ต้องมี …' : 'Skill Mix …', tone: 'text-gray-500', title: '' }); continue; }
      if (!workforce) continue;
      if (w === 'wisn' && workforce.req > 0) { const v = workforce.rn / workforce.req; out.push({ key: w, text: `RN ขึ้นเวร/ต้องมี ${v.toFixed(2)} · ${thMonth(workforce.month)}`, tone: v >= 1 ? 'text-emerald-700' : 'text-rose-700', title: `RN ขึ้นปฏิบัติงานจริง ${fmtNum(workforce.rn)} / ตามเกณฑ์ ${fmtNum(workforce.req)}` }); }
      if (w === 'skillmix' && workforce.mixAll > 0) { const v = (workforce.mixRn / workforce.mixAll) * 100, t = workforce.mixTarget ?? 0; out.push({ key: w, text: `Skill Mix RN ${fmtNum(v)}% (เป้า ${fmtNum(t)}%) · ${thMonth(workforce.month)}`, tone: v >= t ? 'text-emerald-700' : 'text-rose-700', title: 'สัดส่วน RN ทั้งองค์กร' }); }
    }
    for (const id of item.evidence?.kpis ?? []) {
      const k = kpis.get(id); if (!k) continue;
      const hit = YEARS.map((y) => ({ y, r: kpiResult(k, y) })).find((x) => x.r);
      out.push({ key: `k${id}`, text: `${String(k.name).length > 38 ? `${String(k.name).slice(0, 38)}…` : k.name}: ${hit ? `${fmtNum(hit.r!.value)} (ปี ${String(hit.y).slice(-2)})` : 'ยังไม่มีผล'}`, tone: !hit ? 'text-gray-400' : hit.r!.pass ? 'text-emerald-700' : 'text-rose-700', title: `${k.name} · เป้าหมาย ${targetLabel(k)}${hit ? ` · ${hit.r!.pass ? 'ผ่าน' : 'ไม่ผ่าน'}` : ''}` });
    }
    return out;
  };

  const FactorChip = ({ code }: { code: string }) => (
    <button type="button" onClick={(e) => { e.stopPropagation(); setFocus(focus === code ? null : code); }} title={itemText.get(code) ?? 'ไม่พบข้อนี้ใน SWOT'}
      className={`rounded border px-1.5 py-0.5 text-[11px] font-bold ${KIND[kindOf(code)].chip} ${focus === code ? 'ring-2 ring-offset-1 ring-gray-500' : ''} ${itemText.has(code) ? '' : 'line-through opacity-60'}`}>{code}</button>
  );
  const StrategyBadge = ({ id }: { id: string }) => <span className="whitespace-nowrap rounded-full bg-[#083334] px-2 py-0.5 text-[10px] font-semibold text-emerald-100">ยุทธศาสตร์ {id}</span>;

  if (!doc) return <div className="p-8 text-center text-sm text-gray-400">{error || 'กำลังโหลด…'}</div>;
  const towsShown = doc.tows.filter((t) => strategyFilter === 'all' || t.strategies.includes(strategyFilter));

  return (
    <div className="min-h-screen bg-gray-50/50 px-4 pb-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-5 pt-4">
        <div className="rounded-3xl bg-[#083334] p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-emerald-700/50 bg-emerald-800/60 px-3 py-1 text-xs font-semibold text-emerald-200">บริหารยุทธศาสตร์ NSO · แผน {doc.period}</span>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${meta.status === 'approved' ? 'bg-emerald-400 text-emerald-950' : 'bg-amber-300 text-amber-950'}`}>{meta.status === 'approved' ? 'อนุมัติแล้ว' : 'ร่างเพื่อทบทวน'}</span>
            {canEdit && <button type="button" disabled={saving} onClick={() => { if (confirm(meta.status === 'approved' ? 'เปลี่ยนกลับเป็นฉบับร่าง?' : 'ยืนยันว่า SWOT/TOWS ฉบับนี้ได้รับการรับรองแล้ว?')) void persist(doc, meta.status === 'approved' ? 'draft' : 'approved'); }} className="rounded-full border border-white/30 px-3 py-1 text-xs font-semibold hover:bg-white/10 disabled:opacity-50">{meta.status === 'approved' ? 'เปลี่ยนเป็นร่าง' : 'บันทึกเป็นฉบับอนุมัติ'}</button>}
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">{doc.title}</h1>
          <p className="mt-2 max-w-4xl text-sm leading-relaxed text-emerald-100/80">{doc.intro}</p>
          <p className="mt-3 text-[11px] text-emerald-200/70">{meta.source === 'seed' ? 'ข้อมูลตั้งต้นจากเอกสาร SWOT/TOWS (ยังไม่มีการแก้ไขในระบบ)' : `ปรับปรุงล่าสุด ${meta.updated_at ? new Date(meta.updated_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}`}</p>
        </div>

        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {meta.canEdit && !meta.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">ยังไม่มีตารางเอกสาร — รันไฟล์ <code className="font-mono">supabase/nso_documents.sql</code> ใน Supabase SQL Editor แล้วรีเฟรช จึงจะแก้ไขและบันทึกได้</p>}
        {meta.status !== 'approved' && <p className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs text-amber-900"><strong>หมายเหตุ:</strong> {doc.draftNote}</p>}

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 bg-white p-2 shadow-sm">
          {([['swot', 'SWOT Analysis'], ['tows', 'TOWS Matrix'], ['issues', 'ประเด็นยุทธศาสตร์']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-lg px-4 py-2 text-xs font-bold ${tab === k ? 'bg-emerald-800 text-white' : 'text-gray-600 hover:bg-gray-100'}`}>{l}</button>
          ))}
          {focus && <span className="ml-auto flex items-center gap-2 text-xs text-gray-600">กำลังดู <FactorChip code={focus} /> ใช้ใน {(usedIn.get(focus) ?? []).join(', ') || '—'} <button type="button" onClick={() => setFocus(null)} className="text-gray-400 hover:text-gray-700">ล้าง</button></span>}
        </div>

        {tab === 'swot' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {(['S', 'W', 'O', 'T'] as SwotKind[]).map((kind) => (
              <section key={kind} className={`overflow-hidden rounded-2xl border ${KIND[kind].box}`}>
                <header className={`flex items-center justify-between px-4 py-2.5 text-white ${KIND[kind].head}`}>
                  <span><span className="font-bold">{KIND[kind].title}</span> <span className="text-xs opacity-80">{KIND[kind].sub}</span> <span className="text-xs opacity-60">{kind === 'S' || kind === 'W' ? '· ปัจจัยภายใน' : '· ปัจจัยภายนอก'}</span></span>
                  {canEdit && <button type="button" onClick={() => setEditing({ type: 'item', isNew: true, value: { code: nextCode(kind, doc.items.map((i) => i.code)), kind, text: '' } })} className="rounded-md bg-white/20 px-2 py-0.5 text-xs font-semibold hover:bg-white/30">+ เพิ่ม</button>}
                </header>
                <ul className="divide-y divide-white/70">
                  {doc.items.filter((i) => i.kind === kind).map((i) => {
                    const ev = evidenceChips(i), used = usedIn.get(i.code) ?? [];
                    return (
                      <li key={i.code} onClick={() => setFocus(focus === i.code ? null : i.code)} className={`cursor-pointer px-4 py-3 text-sm ${focus === i.code ? 'bg-white' : 'hover:bg-white/60'}`}>
                        <div className="flex items-start gap-2.5">
                          <span className={`mt-0.5 shrink-0 rounded border px-1.5 text-[11px] font-bold ${KIND[kind].chip}`}>{i.code}</span>
                          <div className="min-w-0 flex-1">
                            <p className="leading-relaxed text-gray-800">{i.text}</p>
                            {i.note && <p className="mt-1 text-xs text-gray-500">หลักฐาน/หมายเหตุ: {i.note}</p>}
                            {ev.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5">{ev.map((e) => <span key={e.key} title={e.title} className={`rounded-md border border-gray-200 bg-white px-1.5 py-0.5 text-[11px] font-medium ${e.tone}`}>📊 {e.text}</span>)}</div>}
                            <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px] text-gray-500">
                              {used.length ? <>ใช้ใน TOWS: {used.map((c) => <span key={c} className="rounded bg-gray-100 px-1 font-semibold text-gray-600">{c}</span>)}</> : <span className="text-gray-400">ยังไม่ถูกใช้ใน TOWS</span>}
                              {canEdit && <button type="button" onClick={(e) => { e.stopPropagation(); setEditing({ type: 'item', isNew: false, value: { ...i } }); }} className="ml-auto rounded px-1.5 text-emerald-700 hover:bg-emerald-50">แก้ไข</button>}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}

        {tab === 'tows' && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-gray-600">กรองตามยุทธศาสตร์:</span>
              {['all', '1', '2', '3', '4', '5'].map((s) => (
                <button key={s} type="button" onClick={() => setStrategyFilter(s)} className={`rounded-full border px-3 py-1 font-semibold ${strategyFilter === s ? 'border-emerald-800 bg-emerald-800 text-white' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>{s === 'all' ? 'ทั้งหมด' : `${s} ${PLAN_STRATEGIES[s]}`}</button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {(['SO', 'ST', 'WO', 'WT'] as Quadrant[]).map((q) => (
                <section key={q} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                  <header className="flex items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2.5">
                    <span><span className="font-bold text-gray-800">{QUAD[q].title}</span> <span className="text-xs text-gray-500">{QUAD[q].sub}</span></span>
                    {canEdit && <button type="button" onClick={() => setEditing({ type: 'tows', isNew: true, value: { code: nextCode(q, doc.tows.map((t) => t.code)), quadrant: q, title: '', detail: '', factors: [], strategies: [] } })} className="rounded-md border border-emerald-200 px-2 py-0.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">+ เพิ่ม</button>}
                  </header>
                  <ul className="divide-y divide-gray-100">
                    {towsShown.filter((t) => t.quadrant === q).map((t) => {
                      const dim = focus && !t.factors.includes(focus);
                      return (
                        <li key={t.code} className={`px-4 py-3 transition ${dim ? 'opacity-35' : ''}`}>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="text-sm font-bold text-gray-900"><span className="mr-1.5 text-emerald-700">{t.code}</span>{t.title}</p>
                            <span className="flex flex-wrap gap-1">{t.strategies.map((s) => <StrategyBadge key={s} id={s} />)}</span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-gray-600">{t.detail}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-1">
                            {t.factors.map((f) => <FactorChip key={f} code={f} />)}
                            {canEdit && <button type="button" onClick={() => setEditing({ type: 'tows', isNew: false, value: { ...t } })} className="ml-auto rounded px-1.5 text-xs text-emerald-700 hover:bg-emerald-50">แก้ไข</button>}
                          </div>
                        </li>
                      );
                    })}
                    {!towsShown.some((t) => t.quadrant === q) && <li className="px-4 py-4 text-xs text-gray-400">ไม่มีกลยุทธ์ในกลุ่มนี้ตามตัวกรอง</li>}
                  </ul>
                </section>
              ))}
            </div>
            <p className="text-[11px] text-gray-500">กดที่รหัสปัจจัย (เช่น S2) เพื่อดูว่าถูกใช้ในกลยุทธ์ใดบ้าง · เอาเมาส์ชี้เพื่อดูข้อความเต็ม</p>
          </>
        )}

        {tab === 'issues' && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">จากการจับคู่ปัจจัย SWOT สังเคราะห์เป็น <strong>Strategic Issues</strong> 5 ประเด็น เชื่อมกับยุทธศาสตร์ตามแผนโรงพยาบาล {doc.period}</p>
            {[...doc.issues].sort((a, b) => a.no - b.no).map((iss) => {
              const support = doc.tows.filter((t) => t.strategies.includes(iss.strategy));
              return (
                <section key={iss.no} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-emerald-700">ประเด็นยุทธศาสตร์ที่ {iss.no}</p>
                      <h3 className="text-lg font-bold text-gray-900">{iss.title}</h3>
                    </div>
                    <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">→ ยุทธศาสตร์ที่ {iss.strategy} {PLAN_STRATEGIES[iss.strategy]}</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-gray-700">{iss.detail}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                    <span>กลยุทธ์ TOWS ที่รองรับ:</span>
                    {support.length ? support.map((t) => <span key={t.code} title={t.title} className="rounded bg-gray-100 px-1.5 py-0.5 font-semibold text-gray-700">{t.code}</span>) : <span className="text-gray-400">—</span>}
                    <span className="ml-auto flex gap-3">
                      <Link href="/dashboard/nursing-dashboard/strategic" className="font-semibold text-emerald-700 hover:underline">ดูผล KPI</Link>
                      {canEdit && <button type="button" onClick={() => setEditing({ type: 'issue', value: { ...iss } })} className="font-semibold text-emerald-700 hover:underline">แก้ไข</button>}
                    </span>
                  </div>
                </section>
              );
            })}
            <div className="rounded-2xl border border-sky-100 bg-sky-50/60 p-5 text-sm leading-relaxed text-sky-950"><strong>ข้อเสนอสำหรับการใช้ใน SAR:</strong> {doc.recommendation}</div>
          </div>
        )}
      </div>

      {editing && createPortal(
        <Editor editing={editing} doc={doc} saving={saving} error={error} onClose={() => { setEditing(null); setError(''); }}
          onSave={async (next) => { if (await persist(next)) setEditing(null); }} />, document.body)}
    </div>
  );
}

type Editing = { type: 'item'; value: SwotItem; isNew: boolean } | { type: 'tows'; value: TowsItem; isNew: boolean } | { type: 'issue'; value: StrategicIssue };
function Editor({ editing, doc, saving, error, onClose, onSave }: { editing: Editing; doc: SwotDoc; saving: boolean; error: string; onClose: () => void; onSave: (next: SwotDoc) => void }) {
  const [v, setV] = useState<any>(editing.value);
  const [factorsText, setFactorsText] = useState(editing.type === 'tows' ? editing.value.factors.join(', ') : '');
  const [localErr, setLocalErr] = useState('');
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const input = 'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none';
  const isNew = editing.type !== 'issue' && editing.isNew;

  const submit = () => {
    setLocalErr('');
    if (editing.type === 'item') {
      if (!v.text?.trim()) return setLocalErr('กรุณาระบุข้อความ');
      const item: SwotItem = { ...v, text: v.text.trim(), note: v.note?.trim() || undefined };
      onSave({ ...doc, items: isNew ? [...doc.items, item] : doc.items.map((i) => (i.code === item.code ? item : i)) });
    } else if (editing.type === 'tows') {
      const factors = factorsText.split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
      const unknown = factors.filter((f) => !doc.items.some((i) => i.code === f));
      if (!v.title?.trim()) return setLocalErr('กรุณาระบุชื่อกลยุทธ์');
      if (unknown.length) return setLocalErr(`ไม่พบปัจจัย ${unknown.join(', ')} ใน SWOT`);
      const t: TowsItem = { ...v, title: v.title.trim(), detail: (v.detail ?? '').trim(), factors, strategies: [...v.strategies].sort() };
      onSave({ ...doc, tows: isNew ? [...doc.tows, t] : doc.tows.map((x) => (x.code === t.code ? t : x)) });
    } else {
      if (!v.title?.trim()) return setLocalErr('กรุณาระบุชื่อประเด็น');
      onSave({ ...doc, issues: doc.issues.map((x) => (x.no === v.no ? { ...v, title: v.title.trim(), detail: (v.detail ?? '').trim() } : x)) });
    }
  };
  const remove = () => {
    if (editing.type === 'item') {
      const used = doc.tows.filter((t) => t.factors.includes(v.code)).map((t) => t.code);
      if (!confirm(`ลบ ${v.code}?${used.length ? ` (ถูกใช้ใน ${used.join(', ')} จะถูกนำออกจากกลยุทธ์เหล่านั้นด้วย)` : ''}`)) return;
      onSave({ ...doc, items: doc.items.filter((i) => i.code !== v.code), tows: doc.tows.map((t) => ({ ...t, factors: t.factors.filter((f) => f !== v.code) })) });
    } else if (editing.type === 'tows') {
      if (!confirm(`ลบกลยุทธ์ ${v.code}?`)) return;
      onSave({ ...doc, tows: doc.tows.filter((t) => t.code !== v.code) });
    }
  };

  return (
    <div role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-3">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-[#083334] px-5 py-3 text-white">
          <h2 className="font-bold">{editing.type === 'issue' ? `แก้ไขประเด็นยุทธศาสตร์ที่ ${v.no}` : `${isNew ? 'เพิ่ม' : 'แก้ไข'} ${v.code}`}</h2>
          <button type="button" aria-label="ปิด" onClick={onClose} className="rounded-full px-2 text-2xl leading-none hover:bg-white/10">×</button>
        </header>
        <div className="space-y-3 overflow-y-auto px-5 py-4">
          {editing.type === 'item' && <>
            <label className="block text-xs font-semibold text-gray-600">ข้อความ<textarea rows={4} value={v.text} onChange={(e) => setV({ ...v, text: e.target.value })} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">หลักฐาน / หมายเหตุ <span className="font-normal text-gray-400">(เช่น ข้อมูลอ้างอิง Risk Register, VOC)</span><textarea rows={2} value={v.note ?? ''} onChange={(e) => setV({ ...v, note: e.target.value })} className={input} /></label>
          </>}
          {editing.type === 'tows' && <>
            <label className="block text-xs font-semibold text-gray-600">ชื่อกลยุทธ์<input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">รายละเอียด<textarea rows={3} value={v.detail} onChange={(e) => setV({ ...v, detail: e.target.value })} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">ปัจจัยที่จับคู่ <span className="font-normal text-gray-400">(คั่นด้วยจุลภาค เช่น S2, S3, O1)</span><input value={factorsText} onChange={(e) => setFactorsText(e.target.value)} className={input} /></label>
            <fieldset><legend className="text-xs font-semibold text-gray-600">รองรับยุทธศาสตร์</legend>
              <div className="mt-1 flex flex-wrap gap-3">{Object.entries(PLAN_STRATEGIES).map(([id, name]) => (
                <label key={id} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={v.strategies.includes(id)} onChange={(e) => setV({ ...v, strategies: e.target.checked ? [...v.strategies, id] : v.strategies.filter((s: string) => s !== id) })} />{id} {name}</label>
              ))}</div>
            </fieldset>
          </>}
          {editing.type === 'issue' && <>
            <label className="block text-xs font-semibold text-gray-600">ชื่อประเด็น<input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">รายละเอียด<textarea rows={4} value={v.detail} onChange={(e) => setV({ ...v, detail: e.target.value })} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">ยุทธศาสตร์ที่รองรับ<select value={v.strategy} onChange={(e) => setV({ ...v, strategy: e.target.value })} className={input}>{Object.entries(PLAN_STRATEGIES).map(([id, name]) => <option key={id} value={id}>{id} {name}</option>)}</select></label>
          </>}
          {(localErr || error) && <p role="alert" className="text-sm text-red-700">{localErr || error}</p>}
        </div>
        <footer className="flex items-center gap-2 border-t border-gray-100 px-5 py-3">
          {editing.type !== 'issue' && !isNew && <button type="button" onClick={remove} disabled={saving} className="rounded-lg px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50">ลบ</button>}
          <button type="button" onClick={onClose} disabled={saving} className="ml-auto rounded-lg border border-gray-200 px-4 py-2 text-sm">ยกเลิก</button>
          <button type="button" onClick={submit} disabled={saving} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </footer>
      </div>
    </div>
  );
}
