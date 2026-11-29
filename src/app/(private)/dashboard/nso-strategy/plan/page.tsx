'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { fetchKpis } from '@/lib/kpiReportClient';
import { fmtNum, kpiResult } from '@/lib/kpiPerformance';
import { PLAN_EDITIONS, type PlanDoc, type PlanKpi, type PlanMission, type PlanStrategy, type PlanSub } from '@/lib/planSeed';

const COLORS = ['', 'bg-violet-700', 'bg-orange-600', 'bg-green-700', 'bg-cyan-700', 'bg-pink-700'];
const YEARS = [2570, 2569, 2568, 2567, 2566, 2565];
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const kpiLinesText = (kpis: PlanKpi[]) => kpis.map((k) => [k.name, k.target, (k.kpiIds ?? []).join(',')].join(' | ').replace(/ \| $/, '')).join('\n');
function parseKpiLines(text: string): PlanKpi[] | string {
  const out: PlanKpi[] = [];
  for (const [i, line] of lines(text).entries()) {
    const [name, target = '', ids = ''] = line.split('|').map((x) => x.trim());
    if (!name) return `บรรทัดที่ ${i + 1}: ไม่มีชื่อตัวชี้วัด`;
    const kpiIds = ids ? ids.split(/[\s,]+/).filter(Boolean).map(Number) : [];
    if (kpiIds.some((n) => !Number.isSafeInteger(n) || n <= 0)) return `บรรทัดที่ ${i + 1}: รหัส KPI ต้องเป็นตัวเลข`;
    out.push({ name, target: target || 'กำหนดภายหลัง', ...(kpiIds.length ? { kpiIds } : {}) });
  }
  return out;
}

type Edit =
  | { type: 'direction' }
  | { type: 'strategy'; no: number }
  | { type: 'sub'; no: number; code: string | null }
  | { type: 'considerations' };

export default function PlanPage() {
  const [doc, setDoc] = useState<PlanDoc | null>(null);
  const [meta, setMeta] = useState({ status: 'draft', updated_at: null as string | null, source: 'seed', ready: true, canEdit: false });
  const [error, setError] = useState('');
  const [tab, setTab] = useState<number | 'all'>('all');
  const [kpis, setKpis] = useState<Map<number, any>>(new Map());
  const [edit, setEdit] = useState<Edit | null>(null);
  const [saving, setSaving] = useState(false);
  const [edition, setEdition] = useState<string>(PLAN_EDITIONS[0].key);

  useEffect(() => {
    setDoc(null); setError('');
    fetch(`/api/nso-documents?key=${edition}`, { cache: 'no-store' }).then(async (r) => {
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'โหลดข้อมูลไม่สำเร็จ');
      setDoc(b.content); setMeta({ status: b.status, updated_at: b.updated_at, source: b.source, ready: b.ready, canEdit: b.canEdit });
    }).catch((e) => setError(e.message));
  }, [edition]);
  useEffect(() => {
    fetchKpis().then(({ data }) => setKpis(new Map((data ?? []).map((k) => [Number(k.id), k]))));
  }, []);

  const canEdit = meta.canEdit && meta.ready;
  const persist = async (next: PlanDoc, status = meta.status) => {
    setSaving(true); setError('');
    try {
      const r = await fetch('/api/nso-documents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: edition, content: next, status }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
      setDoc(next); setMeta((m) => ({ ...m, status, updated_at: b.updated_at, source: 'saved' }));
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); return false; } finally { setSaving(false); }
  };

  // ผลล่าสุดของตัวชี้วัดที่ผูกกับระบบ
  const results = (ids: number[] = []) => ids.map((id) => {
    const k = kpis.get(id);
    if (!k) return { id, text: kpis.size ? `#${id} ไม่พบในระบบ` : '…', tone: 'text-gray-400' };
    const hit = YEARS.map((y) => ({ y, r: kpiResult(k, y) })).find((x) => x.r);
    return hit ? { id, text: `${fmtNum(hit.r!.value)} (ปี ${String(hit.y).slice(-2)})`, tone: hit.r!.pass ? 'text-emerald-700' : 'text-rose-700' } : { id, text: 'ยังไม่มีผล', tone: 'text-gray-400' };
  });

  const editionTabs = (
    <div role="tablist" aria-label="ฉบับของแผน" className="flex flex-wrap gap-2">
      {PLAN_EDITIONS.map((e) => <button key={e.key} type="button" role="tab" aria-selected={edition === e.key} onClick={() => setEdition(e.key)} className={`rounded-xl border px-4 py-2 text-sm font-bold ${edition === e.key ? 'border-[#083334] bg-[#083334] text-white' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>{e.label}</button>)}
    </div>
  );
  if (!doc) return <div className="mx-auto max-w-7xl space-y-4 px-4 pt-4">{editionTabs}<p className="p-8 text-center text-sm text-gray-400">{error || 'กำลังโหลด…'}</p></div>;
  const totalKpi = doc.strategies.reduce((t, s) => t + s.subs.reduce((n, u) => n + u.kpis.length, 0), 0);
  const linked = doc.strategies.reduce((t, s) => t + s.subs.reduce((n, u) => n + u.kpis.filter((k) => k.kpiIds?.length).length, 0), 0);
  const shown = tab === 'all' ? doc.strategies : doc.strategies.filter((s) => s.no === tab);
  const EditBtn = ({ onClick, label = 'แก้ไข' }: { onClick: () => void; label?: string }) => canEdit ? <button type="button" onClick={onClick} className="rounded px-2 py-0.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">{label}</button> : null;

  return (
    <div className="min-h-screen bg-gray-50/50 px-4 pb-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-5 pt-4">
        {editionTabs}
        <div className="rounded-3xl bg-[#083334] p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-emerald-700/50 bg-emerald-800/60 px-3 py-1 text-xs font-semibold text-emerald-200">บริหารยุทธศาสตร์ NSO · ปีงบประมาณ {doc.period}</span>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${meta.status === 'approved' ? 'bg-emerald-400 text-emerald-950' : 'bg-amber-300 text-amber-950'}`}>{meta.status === 'approved' ? 'รับรองแล้ว' : 'ร่าง เพื่อพิจารณา'}</span>
            {canEdit && <button type="button" disabled={saving} onClick={() => { if (confirm(meta.status === 'approved' ? 'เปลี่ยนกลับเป็นฉบับร่าง?' : 'ยืนยันว่าแผนฉบับนี้ได้รับการรับรองแล้ว?')) void persist(doc, meta.status === 'approved' ? 'draft' : 'approved'); }} className="rounded-full border border-white/30 px-3 py-1 text-xs font-semibold hover:bg-white/10 disabled:opacity-50">{meta.status === 'approved' ? 'เปลี่ยนเป็นร่าง' : 'บันทึกเป็นฉบับรับรอง'}</button>}
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">{doc.title}</h1>
          <p className="mt-1 text-sm text-emerald-100/80">{edition === 'plan' ? 'ถ่ายทอดจากแผนยุทธศาสตร์ 5 ปี โรงพยาบาลวชิระภูเก็ต · ' : ''}5 ยุทธศาสตร์ · {doc.strategies.reduce((t, s) => t + s.subs.length, 0)} กลยุทธ์ · {totalKpi} ตัวชี้วัด (ผูกกับข้อมูลในระบบ {linked})</p>
          <p className="mt-3 text-[11px] text-emerald-200/70">{meta.source === 'seed' ? (edition === 'plan' ? 'ร่างตั้งต้นจากเอกสารแผนยุทธศาสตร์ฝ่ายการพยาบาล (ยังไม่มีการแก้ไขในระบบ)' : 'ข้อมูลตั้งต้นจากหน้าหลัก (ยังไม่มีการแก้ไขในระบบ)') : `ปรับปรุงล่าสุด ${meta.updated_at ? new Date(meta.updated_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}`}</p>
        </div>

        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {meta.canEdit && !meta.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">ยังไม่มีตารางเอกสาร — รันไฟล์ <code className="font-mono">supabase/nso_documents.sql</code> ใน Supabase SQL Editor แล้วรีเฟรช จึงจะแก้ไขและบันทึกได้</p>}

        {/* ทิศทางองค์กร */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm lg:col-span-1">
            <div className="flex items-center justify-between"><h2 className="text-xs font-bold uppercase tracking-wider text-emerald-700">วิสัยทัศน์</h2><EditBtn onClick={() => setEdit({ type: 'direction' })} /></div>
            <p className="mt-2 whitespace-pre-line text-lg font-bold leading-snug text-gray-900">{doc.vision}</p>
            <div className="mt-4 space-y-2 text-sm">
              {doc.values && <p><span className="font-semibold text-gray-600">ค่านิยม:</span> {doc.values}</p>}
              {doc.focus.length > 0 && <p className="flex flex-wrap items-center gap-1.5"><span className="font-semibold text-gray-600">จุดเน้น:</span>{doc.focus.map((f) => <span key={f} className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">{f}</span>)}</p>}
              {doc.flagship.length > 0 && <p className="flex flex-wrap items-center gap-1.5"><span className="font-semibold text-gray-600">โครงการสำคัญ:</span>{doc.flagship.map((f) => <span key={f} className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">{f}</span>)}</p>}
            </div>
            {(doc.goals ?? []).length > 0 && <>
              <h2 className="mt-5 text-xs font-bold uppercase tracking-wider text-emerald-700">เป้าหมาย (Goals)</h2>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-gray-700">{doc.goals.map((g, i) => <li key={i}>{g}</li>)}</ol>
            </>}
          </div>
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm lg:col-span-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-700">พันธกิจ (Mission)</h2>
            <ol className="mt-2 space-y-2.5">{doc.mission.map((m, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#083334] text-base font-black text-amber-300">{m.code}</span>
                <span><span className="block font-bold text-emerald-900">{m.title}</span><span className="block text-sm text-gray-700">{m.detail}</span></span>
              </li>))}</ol>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 bg-white p-2 shadow-sm">
          {([['all', 'ทุกยุทธศาสตร์'], ...doc.strategies.map((s) => [s.no, `ยุทธศาสตร์ที่ ${s.no}`])] as [number | 'all', string][]).map(([k, l]) => (
            <button key={String(k)} type="button" onClick={() => setTab(k)} className={`rounded-lg px-4 py-2 text-xs font-bold ${tab === k ? 'bg-emerald-800 text-white' : 'text-gray-600 hover:bg-gray-100'}`}>{l}</button>
          ))}
        </div>

        {shown.map((s) => (
          <section key={s.no} className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
            <header className={`flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-white ${COLORS[s.no] ?? 'bg-[#083334]'}`}>
              <h2 className="font-bold">ยุทธศาสตร์ที่ {s.no} · {s.name}</h2>
              {canEdit && <button type="button" onClick={() => setEdit({ type: 'strategy', no: s.no })} className="rounded-md bg-white/20 px-2 py-0.5 text-xs font-semibold hover:bg-white/30">แก้ไข</button>}
            </header>
            <dl className={`grid grid-cols-1 gap-px bg-gray-100 text-sm ${s.hospGoal || s.nurseGoal ? 'md:grid-cols-3' : ''}`}>
              {s.hospGoal && <div className="bg-white p-4"><dt className="text-[11px] font-bold uppercase text-gray-500">เป้าหมายโรงพยาบาล</dt><dd className="mt-1 text-gray-700">{s.hospGoal}</dd></div>}
              <div className="bg-emerald-50/50 p-4"><dt className="text-[11px] font-bold uppercase text-emerald-700">ประเด็นยุทธศาสตร์ฝ่ายการพยาบาล</dt><dd className="mt-1 font-bold text-gray-900">{s.nurseTitle}</dd></div>
              {s.nurseGoal && <div className="bg-white p-4"><dt className="text-[11px] font-bold uppercase text-gray-500">เป้าประสงค์ฝ่ายการพยาบาล</dt><dd className="mt-1 text-gray-700">{s.nurseGoal}</dd></div>}
            </dl>
            <div className="divide-y divide-gray-100">
              {s.subs.map((u) => (
                <div key={u.code} className="grid grid-cols-1 gap-3 p-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,5fr)]">
                  <div>
                    <p className="text-sm font-bold text-gray-900"><span className="mr-1.5 rounded bg-[#083334] px-1.5 py-0.5 text-xs text-white">กลยุทธ์ {u.code}</span>{u.name}</p>
                    {u.link && <p className="mt-1 text-[11px] text-gray-500">สอดคล้องกลยุทธ์ รพ.: {u.link}</p>}
                    <EditBtn onClick={() => setEdit({ type: 'sub', no: s.no, code: u.code })} label="แก้ไขกลยุทธ์ / ตัวชี้วัด" />
                  </div>
                  <ul className="space-y-1.5">
                    {!u.kpis.length && <li className="px-3 py-2 text-xs text-gray-400">ตัวชี้วัดของยุทธศาสตร์นี้อยู่ที่กลยุทธ์ {s.subs.find((x) => x.kpis.length)?.code ?? '—'}</li>}
                    {u.kpis.map((k, i) => (
                      <li key={i} className="flex flex-col gap-1 rounded-lg border border-gray-100 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-gray-800">{k.name}</span>
                        <span className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
                          <span className="whitespace-nowrap rounded bg-emerald-50 px-2 py-0.5 font-bold text-emerald-800">เป้า {k.target}</span>
                          {k.kpiIds?.length ? results(k.kpiIds).map((r) => <span key={r.id} title={`KPI #${r.id} · ผลล่าสุด`} className={`whitespace-nowrap font-semibold ${r.tone}`}>{r.text}</span>)
                            : <span className="whitespace-nowrap rounded bg-gray-100 px-2 py-0.5 text-gray-500">{edition === 'plan' ? 'ตัวชี้วัดใหม่' : 'ยังไม่มีข้อมูลในระบบ'}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {canEdit && <div className="px-4 py-2"><EditBtn onClick={() => setEdit({ type: 'sub', no: s.no, code: null })} label="+ เพิ่มกลยุทธ์" /></div>}
            </div>
          </section>
        ))}

        {(doc.principles.length > 0 || doc.considerations.length > 0 || canEdit) && <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {doc.principles.length > 0 && <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-gray-900">หลักการจัดทำแผน</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700">{doc.principles.map((p, i) => <li key={i}>{p}</li>)}</ul>
          </div>}
          {(doc.considerations.length > 0 || canEdit) && <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-5 shadow-sm">
            <div className="flex items-center justify-between"><h2 className="text-sm font-bold text-amber-900">ประเด็นที่ควรพิจารณาก่อนรับรองแผน</h2><EditBtn onClick={() => setEdit({ type: 'considerations' })} /></div>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-amber-950">{doc.considerations.map((p, i) => <li key={i}>{p}</li>)}</ol>
          </div>}
        </section>}
        <p className="text-[11px] text-gray-500">ผลล่าสุดดึงจาก KPI ในระบบ (สีเขียว = ผ่านเป้า, สีแดง = ไม่ผ่าน) · นิยามและสูตรของตัวชี้วัดดูได้ที่ <Link href="/dashboard/nso-strategy/kpi" className="font-semibold text-emerald-700 hover:underline">KPI Dictionary</Link></p>
      </div>

      {edit && createPortal(<Editor edit={edit} doc={doc} saving={saving} error={error} onClose={() => { setEdit(null); setError(''); }} onSave={async (next) => { if (await persist(next)) setEdit(null); }} />, document.body)}
    </div>
  );
}

function Editor({ edit, doc, saving, error, onClose, onSave }: { edit: Edit; doc: PlanDoc; saving: boolean; error: string; onClose: () => void; onSave: (next: PlanDoc) => void }) {
  const strategy = edit.type === 'strategy' || edit.type === 'sub' ? doc.strategies.find((s) => s.no === edit.no)! : null;
  const sub = edit.type === 'sub' && edit.code ? strategy!.subs.find((u) => u.code === edit.code)! : null;
  const nextSubCode = strategy ? `${strategy.no}.${Math.max(0, ...strategy.subs.map((u) => Number(u.code.split('.')[1]) || 0)) + 1}` : '';
  const [f, setF] = useState<Record<string, string>>((): Record<string, string> => {
    if (edit.type === 'direction') return { vision: doc.vision, mission: doc.mission.map((m) => [m.code, m.title, m.detail].join(' | ')).join('\n'), goals: (doc.goals ?? []).join('\n'), values: doc.values, focus: doc.focus.join(', '), flagship: doc.flagship.join(', ') };
    if (edit.type === 'strategy') return { hospGoal: strategy!.hospGoal, nurseTitle: strategy!.nurseTitle, nurseGoal: strategy!.nurseGoal };
    if (edit.type === 'sub') return { code: sub?.code ?? nextSubCode, name: sub?.name ?? '', link: sub?.link ?? '', kpis: sub ? kpiLinesText(sub.kpis) : '' };
    return { considerations: doc.considerations.join('\n') };
  });
  const [localErr, setLocalErr] = useState('');
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [onClose]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const input = 'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none';
  const withStrategy = (fn: (s: PlanStrategy) => PlanStrategy) => ({ ...doc, strategies: doc.strategies.map((s) => (s.no === strategy!.no ? fn(s) : s)) });
  const csv = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);

  const submit = () => {
    setLocalErr('');
    if (edit.type === 'direction') {
      const mission: PlanMission[] = lines(f.mission).map((l) => { const [code = '', title = '', detail = ''] = l.split('|').map((x) => x.trim()); return { code, title, detail }; });
      if (!f.vision.trim() || !mission.length) return setLocalErr('กรุณาระบุวิสัยทัศน์และพันธกิจ');
      if (mission.some((m) => !m.code || !m.title)) return setLocalErr('พันธกิจแต่ละบรรทัดต้องมี อักษร | ชื่อ | คำอธิบาย');
      return onSave({ ...doc, vision: f.vision.trim(), mission, goals: lines(f.goals), values: f.values.trim(), focus: csv(f.focus), flagship: csv(f.flagship) });
    }
    if (edit.type === 'strategy') return onSave(withStrategy((s) => ({ ...s, hospGoal: f.hospGoal.trim(), nurseTitle: f.nurseTitle.trim(), nurseGoal: f.nurseGoal.trim() })));
    if (edit.type === 'sub') {
      const kpis = parseKpiLines(f.kpis);
      if (typeof kpis === 'string') return setLocalErr(kpis);
      if (!f.name.trim()) return setLocalErr('กรุณาระบุชื่อกลยุทธ์');
      if (!/^\d{1,2}\.\d{1,2}$/.test(f.code.trim())) return setLocalErr('รหัสกลยุทธ์ต้องเป็นรูปแบบ เช่น 1.4');
      if (strategy!.subs.some((u) => u.code === f.code.trim() && u.code !== sub?.code)) return setLocalErr('รหัสกลยุทธ์ซ้ำ');
      const next: PlanSub = { code: f.code.trim(), name: f.name.trim(), ...(f.link.trim() ? { link: f.link.trim() } : {}), kpis };
      return onSave(withStrategy((s) => ({ ...s, subs: (sub ? s.subs.map((u) => (u.code === sub.code ? next : u)) : [...s.subs, next]).sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true })) })));
    }
    return onSave({ ...doc, considerations: lines(f.considerations) });
  };
  const remove = () => { if (sub && confirm(`ลบกลยุทธ์ ${sub.code}?`)) onSave(withStrategy((s) => ({ ...s, subs: s.subs.filter((u) => u.code !== sub.code) }))); };
  const title = edit.type === 'direction' ? 'แก้ไขวิสัยทัศน์ พันธกิจ ค่านิยม' : edit.type === 'strategy' ? `แก้ไขยุทธศาสตร์ที่ ${strategy!.no}` : edit.type === 'sub' ? (sub ? `แก้ไขกลยุทธ์ ${sub.code}` : `เพิ่มกลยุทธ์ในยุทธศาสตร์ที่ ${strategy!.no}`) : 'แก้ไขประเด็นที่ควรพิจารณา';

  return (
    <div role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-3">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-[#083334] px-5 py-3 text-white"><h2 className="font-bold">{title}</h2><button type="button" aria-label="ปิด" onClick={onClose} className="rounded-full px-2 text-2xl leading-none hover:bg-white/10">×</button></header>
        <div className="space-y-3 overflow-y-auto px-5 py-4">
          {edit.type === 'direction' && <>
            <label className="block text-xs font-semibold text-gray-600">วิสัยทัศน์ <span className="font-normal text-gray-400">(ขึ้นบรรทัดใหม่ได้)</span><textarea rows={3} value={f.vision} onChange={set('vision')} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">พันธกิจ <span className="font-normal text-gray-400">(บรรทัดละ 1 ข้อ: อักษร | ชื่อ | คำอธิบาย)</span><textarea rows={5} value={f.mission} onChange={set('mission')} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">เป้าหมาย (Goals) <span className="font-normal text-gray-400">(บรรทัดละ 1 ข้อ)</span><textarea rows={5} value={f.goals} onChange={set('goals')} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">ค่านิยม<input value={f.values} onChange={set('values')} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">จุดเน้น <span className="font-normal text-gray-400">(คั่นด้วยจุลภาค)</span><input value={f.focus} onChange={set('focus')} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">โครงการสำคัญ <span className="font-normal text-gray-400">(คั่นด้วยจุลภาค)</span><input value={f.flagship} onChange={set('flagship')} className={input} /></label>
          </>}
          {edit.type === 'strategy' && <>
            <label className="block text-xs font-semibold text-gray-600">เป้าหมายโรงพยาบาล<textarea rows={2} value={f.hospGoal} onChange={set('hospGoal')} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">ประเด็นยุทธศาสตร์ฝ่ายการพยาบาล<input value={f.nurseTitle} onChange={set('nurseTitle')} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">เป้าประสงค์ฝ่ายการพยาบาล<textarea rows={3} value={f.nurseGoal} onChange={set('nurseGoal')} className={input} /></label>
          </>}
          {edit.type === 'sub' && <>
            <div className="grid grid-cols-[100px_1fr] gap-3">
              <label className="block text-xs font-semibold text-gray-600">รหัส<input value={f.code} onChange={set('code')} className={input} /></label>
              <label className="block text-xs font-semibold text-gray-600">ชื่อกลยุทธ์<input value={f.name} onChange={set('name')} className={input} /></label>
            </div>
            <label className="block text-xs font-semibold text-gray-600">สอดคล้องกลยุทธ์โรงพยาบาล<input value={f.link} onChange={set('link')} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">ตัวชี้วัด <span className="font-normal text-gray-400">(บรรทัดละ 1 ตัว: ชื่อ | เป้าหมาย | รหัส KPI ในระบบ ถ้ามี เช่น 158,159)</span>
              <textarea rows={8} value={f.kpis} onChange={set('kpis')} className={`${input} font-mono text-xs`} /></label>
          </>}
          {edit.type === 'considerations' && <label className="block text-xs font-semibold text-gray-600">ประเด็นที่ควรพิจารณา <span className="font-normal text-gray-400">(บรรทัดละ 1 ข้อ)</span><textarea rows={8} value={f.considerations} onChange={set('considerations')} className={input} /></label>}
          {(localErr || error) && <p role="alert" className="text-sm text-red-700">{localErr || error}</p>}
        </div>
        <footer className="flex items-center gap-2 border-t border-gray-100 px-5 py-3">
          {sub && <button type="button" onClick={remove} disabled={saving} className="rounded-lg px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50">ลบกลยุทธ์</button>}
          <button type="button" onClick={onClose} disabled={saving} className="ml-auto rounded-lg border border-gray-200 px-4 py-2 text-sm">ยกเลิก</button>
          <button type="button" onClick={submit} disabled={saving} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </footer>
      </div>
    </div>
  );
}
