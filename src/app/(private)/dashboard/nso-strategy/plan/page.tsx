'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { fetchKpis } from '@/lib/kpiReportClient';
import { fmtNum, kpiResult } from '@/lib/kpiPerformance';
import { PLAN_EDITIONS, PLAN_REVISION, type PlanDoc, type PlanKpi, type PlanMission, type PlanProject, type PlanStrategy, type PlanSub } from '@/lib/planSeed';

const YEARS = [2570, 2569, 2568, 2567, 2566, 2565];
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
/** ช่วงปีของแผน เช่น "2570–2574" → [2570, …, 2574] */
const planYears = (period: string) => { const [a, b] = (period.match(/\d{4}/g) ?? []).map(Number); return a && b && b >= a && b - a < 10 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : []; };
const kpiLinesText = (kpis: PlanKpi[], years: number[]) => kpis.map((k) => (years.length
  ? [k.code ?? '', k.name, k.unit ?? '', ...years.map((_, i) => k.targets?.[i] ?? (i ? '' : k.target)), (k.kpiIds ?? []).join(',')]
  : [k.name, k.target, (k.kpiIds ?? []).join(',')]).join(' | ').replace(/( \| )+$/, '')).join('\n');
const projectLinesText = (list: PlanProject[]) => list.map((p) => [p.code, p.kind === 'activity' ? 'กิจกรรม' : 'โครงการ', p.name, p.activities, p.outcome].join(' | ')).join('\n');
function parseProjectLines(text: string): PlanProject[] | string {
  const out: PlanProject[] = [];
  for (const [i, line] of lines(text).entries()) {
    const [code = '', kind = '', name = '', activities = '', outcome = ''] = line.split('|').map((x) => x.trim());
    if (!code || !name) return `โครงการ บรรทัดที่ ${i + 1}: ต้องมี รหัส | ประเภท | ชื่อ`;
    if (!['โครงการ', 'กิจกรรม'].includes(kind)) return `โครงการ บรรทัดที่ ${i + 1}: ประเภทต้องเป็น "โครงการ" หรือ "กิจกรรม"`;
    out.push({ code, name, activities, outcome, ...(kind === 'กิจกรรม' ? { kind: 'activity' as const } : {}) });
  }
  return out;
}
function parseKpiLines(text: string, years: number[]): PlanKpi[] | string {
  const out: PlanKpi[] = [];
  for (const [i, line] of lines(text).entries()) {
    if (years.length) {
      const cells = line.split('|').map((x) => x.trim());
      const [code = '', name = '', unit = ''] = cells, targets = years.map((_, j) => cells[3 + j] ?? ''), ids = cells[3 + years.length] ?? '';
      if (!name) return `บรรทัดที่ ${i + 1}: ไม่มีชื่อตัวชี้วัด`;
      const kpiIds = ids ? ids.split(/[\s,]+/).filter(Boolean).map(Number) : [];
      if (kpiIds.some((n) => !Number.isSafeInteger(n) || n <= 0)) return `บรรทัดที่ ${i + 1}: รหัส KPI ในระบบต้องเป็นตัวเลข`;
      out.push({ ...(code ? { code } : {}), name, ...(unit ? { unit } : {}), target: targets[0] || 'กำหนดภายหลัง', targets, ...(kpiIds.length ? { kpiIds } : {}) });
      continue;
    }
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
  | { type: 'considerations' }
  | { type: 'monitoring' };

// โทนสีของยุทธศาสตร์ 1–5 (ตามภาพแผนยุทธศาสตร์โรงพยาบาล)
const THEME: Record<number, { grad: string; soft: string; ring: string; text: string; dot: string }> = {
  1: { grad: 'from-violet-800 to-violet-600', soft: 'bg-violet-50', ring: 'border-violet-200', text: 'text-violet-800', dot: 'bg-violet-600' },
  2: { grad: 'from-orange-700 to-orange-500', soft: 'bg-orange-50', ring: 'border-orange-200', text: 'text-orange-800', dot: 'bg-orange-500' },
  3: { grad: 'from-green-800 to-green-600', soft: 'bg-green-50', ring: 'border-green-200', text: 'text-green-800', dot: 'bg-green-600' },
  4: { grad: 'from-cyan-800 to-cyan-600', soft: 'bg-cyan-50', ring: 'border-cyan-200', text: 'text-cyan-800', dot: 'bg-cyan-600' },
  5: { grad: 'from-pink-800 to-pink-600', soft: 'bg-pink-50', ring: 'border-pink-200', text: 'text-pink-800', dot: 'bg-pink-600' },
};
const themeOf = (no: number) => THEME[no] ?? THEME[1];
type RowStatus = 'pass' | 'fail' | 'nodata' | 'new';
const STATUS: Record<RowStatus, { label: string; cls: string }> = {
  pass: { label: 'ผ่านเป้า', cls: 'bg-emerald-100 text-emerald-800' },
  fail: { label: 'ไม่ผ่าน', cls: 'bg-rose-100 text-rose-700' },
  nodata: { label: 'ยังไม่มีผล', cls: 'bg-gray-100 text-gray-500' },
  new: { label: 'ตัวชี้วัดใหม่', cls: 'bg-sky-50 text-sky-700' },
};

export default function PlanPage() {
  const [doc, setDoc] = useState<PlanDoc | null>(null);
  const [meta, setMeta] = useState({ status: 'draft', updated_at: null as string | null, source: 'seed', ready: true, canEdit: false });
  const [error, setError] = useState('');
  const [tab, setTab] = useState<number | 'all'>('all');
  const [kpis, setKpis] = useState<Map<number, any>>(new Map());
  const [edit, setEdit] = useState<Edit | null>(null);
  const [saving, setSaving] = useState(false);
  // เปิดที่ร่างแผนฉบับใหม่ก่อน (หน้าหลักแสดงฉบับที่รับรองแล้ว)
  const [edition, setEdition] = useState<string>('plan');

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
      if (edition === 'plan') next = { ...next, revision: PLAN_REVISION };
      const r = await fetch('/api/nso-documents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: edition, content: next, status }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
      setDoc(next); setMeta((m) => ({ ...m, status, updated_at: b.updated_at, source: 'saved' }));
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); return false; } finally { setSaving(false); }
  };

  /** ผลล่าสุดของตัวชี้วัดในแผน (รวมหลายรหัส เช่น IV 3 ตัว) */
  const rowOf = (k: PlanKpi) => {
    if (!k.kpiIds?.length) return { status: 'new' as RowStatus, values: [] as { text: string; pass: boolean }[], year: null as number | null };
    const hits = k.kpiIds.map((id) => { const s = kpis.get(id); return s ? YEARS.map((y) => ({ y, r: kpiResult(s, y) })).find((x) => x.r) ?? null : null; }).filter(Boolean) as { y: number; r: { value: number; pass: boolean } }[];
    if (!hits.length) return { status: 'nodata' as RowStatus, values: [], year: null };
    return { status: (hits.every((h) => h.r.pass) ? 'pass' : 'fail') as RowStatus, values: hits.map((h) => ({ text: fmtNum(h.r.value), pass: h.r.pass })), year: Math.max(...hits.map((h) => h.y)) };
  };

  const editionTabs = (
    <div role="tablist" aria-label="ฉบับของแผน" className="inline-flex rounded-xl border border-gray-200 bg-white p-1 shadow-sm">
      {PLAN_EDITIONS.map((e) => <button key={e.key} type="button" role="tab" aria-selected={edition === e.key} onClick={() => setEdition(e.key)} className={`rounded-lg px-4 py-1.5 text-sm font-bold transition ${edition === e.key ? 'bg-[#083334] text-white shadow' : 'text-gray-600 hover:bg-gray-50'}`}>{e.label}</button>)}
    </div>
  );
  if (!doc) return <div className="mx-auto max-w-7xl space-y-4 px-4 pt-4">{editionTabs}<p className="p-8 text-center text-sm text-gray-400">{error || 'กำลังโหลด…'}</p></div>;

  const summaries = doc.strategies.map((s) => {
    const rows = s.subs.flatMap((u) => u.kpis.map(rowOf));
    const count = (st: RowStatus) => rows.filter((r) => r.status === st).length;
    const withData = count('pass') + count('fail');
    return { no: s.no, kpis: rows.length, pass: count('pass'), fail: count('fail'), nodata: count('nodata'), fresh: count('new'), score: withData ? Math.round((count('pass') / withData) * 100) : null };
  });
  const sumOf = (no: number) => summaries.find((x) => x.no === no)!;
  const totalKpi = summaries.reduce((t, s) => t + s.kpis, 0);
  const totalSubs = doc.strategies.reduce((t, s) => t + s.subs.length, 0);
  const totalNew = summaries.reduce((t, s) => t + s.fresh, 0);
  const allProjects = doc.strategies.flatMap((s) => s.subs.flatMap((u) => u.projects ?? []));
  const totalActivities = allProjects.filter((p) => p.kind === 'activity').length, totalProjects = allProjects.length - totalActivities;
  const years = planYears(doc.period), hasTargets = doc.strategies.some((s) => s.subs.some((u) => u.kpis.some((k) => k.targets?.length)));
  /** สลับ โครงการ ↔ กิจกรรม ของรายการเดียว แล้วบันทึกทันที */
  const toggleKind = (no: number, subCode: string, code: string) => void persist({ ...doc, strategies: doc.strategies.map((s) => s.no !== no ? s : { ...s, subs: s.subs.map((u) => u.code !== subCode ? u : { ...u, projects: (u.projects ?? []).map((p) => p.code !== code ? p : p.kind === 'activity' ? { code: p.code, name: p.name, activities: p.activities, outcome: p.outcome } : { ...p, kind: 'activity' as const }) }) }) });
  const shown = tab === 'all' ? doc.strategies : doc.strategies.filter((s) => s.no === tab);
  const EditBtn = ({ onClick, label = 'แก้ไข', light = false }: { onClick: () => void; label?: string; light?: boolean }) => canEdit ? <button type="button" onClick={onClick} className={`rounded-md px-2 py-0.5 text-xs font-semibold ${light ? 'bg-white/20 text-white hover:bg-white/30' : 'text-emerald-700 hover:bg-emerald-50'}`}>{label}</button> : null;
  const approved = meta.status === 'approved';

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/40 via-gray-50 to-amber-50/20 px-4 pb-14 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {editionTabs}
          <Link href="/dashboard/nso-strategy/kpi" className="text-xs font-semibold text-emerald-700 hover:underline">นิยามและสูตรตัวชี้วัด → KPI Dictionary</Link>
        </div>

        {/* ส่วนหัว */}
        <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#062a2b] via-[#083334] to-emerald-900 p-6 text-white shadow-xl sm:p-8">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-amber-400/10 blur-2xl" />
          <div className="relative flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-100">ปีงบประมาณ {doc.period}</span>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${approved ? 'bg-emerald-400 text-emerald-950' : 'bg-amber-300 text-amber-950'}`}>{approved ? '✓ รับรองแล้ว' : 'ร่าง เพื่อพิจารณา'}</span>
            {canEdit && <button type="button" disabled={saving} onClick={() => { if (confirm(approved ? 'เปลี่ยนกลับเป็นฉบับร่าง?' : 'ยืนยันว่าแผนฉบับนี้ได้รับการรับรองแล้ว? หน้าหลักจะแสดงแผนฉบับนี้')) void persist(doc, approved ? 'draft' : 'approved'); }} className="rounded-full border border-white/30 px-3 py-1 text-xs font-semibold hover:bg-white/10 disabled:opacity-50">{approved ? 'เปลี่ยนเป็นร่าง' : 'บันทึกเป็นฉบับรับรอง'}</button>}
          </div>
          <h1 className="relative mt-3 text-2xl font-black tracking-tight sm:text-4xl">{doc.title}</h1>
          {edition === 'plan' && <p className="relative mt-1 text-sm text-emerald-100/80">ปีงบประมาณ {doc.period} · ถ่ายทอดจากแผนยุทธศาสตร์ 5 ปี โรงพยาบาลวชิระภูเก็ต</p>}
          <div className={`relative mt-5 grid grid-cols-2 gap-3 ${allProjects.length ? 'sm:grid-cols-3 lg:grid-cols-6' : 'sm:grid-cols-4'}`}>
            {[['5', 'ยุทธศาสตร์'], [String(totalSubs), 'กลยุทธ์'], [String(totalKpi), 'ตัวชี้วัด'], ...(allProjects.length ? [[String(totalProjects), 'โครงการ'], [String(totalActivities), 'กิจกรรม']] : []), [String(totalKpi - totalNew), 'มีข้อมูลในระบบ']].map(([n, l]) => (
              <div key={l} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3"><div className="text-2xl font-black text-amber-300">{n}</div><div className="text-xs text-emerald-100/80">{l}</div></div>
            ))}
          </div>
          {(doc.focus.length > 0 || doc.flagship.length > 0) && (
            <div className="relative mt-4 flex flex-wrap items-center gap-2 text-xs">
              {doc.focus.map((x) => <span key={x} className="rounded-full bg-amber-400 px-3 py-1 font-black uppercase tracking-wide text-emerald-950">🔥 {x}</span>)}
              {doc.flagship.map((x) => <span key={x} className="rounded-full border border-amber-300/50 px-3 py-1 font-semibold text-amber-100">★ {x}</span>)}
            </div>
          )}
          <p className="relative mt-4 text-[11px] text-emerald-200/60">{meta.source === 'upgraded' ? 'ร่างใหม่จากไฟล์ "แผนยุทธศาสตร์ กลุ่มการ" (คงวิสัยทัศน์ พันธกิจ เป้าหมายที่แก้ไขไว้) · จะบันทึกลงระบบเมื่อกดบันทึกครั้งแรก' : meta.source === 'seed' ? (edition === 'plan' ? 'ร่างตั้งต้นจากเอกสารแผนยุทธศาสตร์ฝ่ายการพยาบาล (ยังไม่มีการแก้ไขในระบบ)' : 'ข้อมูลตั้งต้นจากหน้าหลัก (ยังไม่มีการแก้ไขในระบบ)') : `ปรับปรุงล่าสุด ${meta.updated_at ? new Date(meta.updated_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}`}</p>
        </header>

        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {meta.canEdit && !meta.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">ยังไม่มีตารางเอกสาร — รันไฟล์ <code className="font-mono">supabase/nso_documents.sql</code> ใน Supabase SQL Editor แล้วรีเฟรช จึงจะแก้ไขและบันทึกได้</p>}

        {/* วิสัยทัศน์ / พันธกิจ / เป้าหมาย */}
        <section className="space-y-4">
          <div className="relative overflow-hidden rounded-2xl border border-amber-200/70 bg-white p-6 shadow-sm">
            <div aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-amber-400 to-emerald-600" />
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-600">วิสัยทัศน์ · Vision</p>
                <p className="mt-2 whitespace-pre-line text-xl font-black leading-snug text-emerald-950 sm:text-2xl">{doc.vision}</p>
                {doc.values && <p className="mt-3 text-sm text-gray-600">ค่านิยมองค์กร: <strong className="text-emerald-900">{doc.values}</strong></p>}
              </div>
              <EditBtn onClick={() => setEdit({ type: 'direction' })} label="แก้ไขวิสัยทัศน์ / พันธกิจ / เป้าหมาย" />
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-emerald-700">พันธกิจ · Mission</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {doc.mission.map((m, i) => (
                <div key={i} className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#083334] to-emerald-700 text-xl font-black text-amber-300">{m.code}</span>
                  <p className="mt-3 font-bold leading-tight text-emerald-900">{m.title}</p>
                  <p className="mt-1 text-sm text-gray-600">{m.detail}</p>
                </div>
              ))}
            </div>
          </div>
          {(doc.goals ?? []).length > 0 && (
            <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-700">เป้าหมาย · Goals</p>
              <ol className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-2">
                {doc.goals.map((g, i) => <li key={i} className="flex gap-3 text-sm text-gray-700"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">{i + 1}</span><span className="pt-0.5">{g}</span></li>)}
              </ol>
            </div>
          )}
        </section>

        {/* ภาพรวม 5 ยุทธศาสตร์ */}
        <section>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-emerald-700">ยุทธศาสตร์ · Strategies</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {doc.strategies.map((s) => {
              const t = themeOf(s.no), sum = sumOf(s.no), active = tab === s.no;
              return (
                <button key={s.no} type="button" onClick={() => setTab(active ? 'all' : s.no)} aria-pressed={active}
                  className={`group flex flex-col overflow-hidden rounded-2xl border bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${active ? 'ring-2 ring-offset-2 ring-emerald-700' : ''} ${t.ring}`}>
                  <div className={`bg-gradient-to-r ${t.grad} px-4 py-3 text-white`}>
                    <p className="text-[11px] font-semibold opacity-80">ยุทธศาสตร์ที่ {s.no}</p>
                    <p className="font-bold leading-tight">{s.name}</p>
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <p className="flex-1 text-sm font-semibold leading-snug text-gray-800">{s.nurseTitle}</p>
                    <p className="mt-3 text-[11px] text-gray-500">{s.subs.length} กลยุทธ์ · {sum.kpis} ตัวชี้วัด</p>
                    <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-gray-100" title={`ผ่าน ${sum.pass} · ไม่ผ่าน ${sum.fail} · ยังไม่มีผล ${sum.nodata} · ตัวชี้วัดใหม่ ${sum.fresh}`}>
                      <span className="bg-emerald-500" style={{ width: `${(sum.pass / Math.max(sum.kpis, 1)) * 100}%` }} />
                      <span className="bg-rose-400" style={{ width: `${(sum.fail / Math.max(sum.kpis, 1)) * 100}%` }} />
                      <span className="bg-gray-300" style={{ width: `${(sum.nodata / Math.max(sum.kpis, 1)) * 100}%` }} />
                    </div>
                    <p className="mt-1.5 text-[11px] text-gray-500"><span className="font-bold text-emerald-700">ผ่าน {sum.pass}</span> · <span className="font-semibold text-rose-600">ไม่ผ่าน {sum.fail}</span>{sum.fresh ? ` · ใหม่ ${sum.fresh}` : ''}</p>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-gray-500">
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" />ผ่านเป้า</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-rose-400" />ไม่ผ่าน</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-gray-300" />ยังไม่มีผล</span>
            <span>· ผลล่าสุดจาก KPI ในระบบ · กดการ์ดเพื่อดูเฉพาะยุทธศาสตร์</span>
            {tab !== 'all' && <button type="button" onClick={() => setTab('all')} className="font-semibold text-emerald-700 hover:underline">แสดงทุกยุทธศาสตร์</button>}
          </div>
        </section>

        {/* รายละเอียดแต่ละยุทธศาสตร์ */}
        {shown.map((s) => {
          const t = themeOf(s.no);
          return (
            <section key={s.no} id={`strategy-${s.no}`} className={`overflow-hidden rounded-3xl border bg-white shadow-sm ${t.ring}`}>
              <header className={`flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r ${t.grad} px-6 py-4 text-white`}>
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 text-2xl font-black">{s.no}</span>
                  <div><p className="text-xs opacity-80">ยุทธศาสตร์ที่ {s.no}</p><h2 className="text-lg font-bold leading-tight">{s.name}</h2></div>
                </div>
                <EditBtn light onClick={() => setEdit({ type: 'strategy', no: s.no })} />
              </header>
              <div className={`grid grid-cols-1 gap-3 p-4 ${s.hospGoal || s.nurseGoal ? 'md:grid-cols-3' : ''} ${t.soft}`}>
                {s.hospGoal && <div className="rounded-2xl bg-white/80 p-4"><p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">🏥 เป้าหมายโรงพยาบาล</p><p className="mt-1 text-sm text-gray-700">{s.hospGoal}</p></div>}
                <div className="rounded-2xl bg-white p-4 shadow-sm"><p className={`text-[11px] font-bold uppercase tracking-wide ${t.text}`}>🩺 ประเด็นยุทธศาสตร์ฝ่ายการพยาบาล</p><p className="mt-1 font-bold text-gray-900">{s.nurseTitle}</p></div>
                {s.nurseGoal && <div className="rounded-2xl bg-white/80 p-4"><p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">🎯 เป้าประสงค์ฝ่ายการพยาบาล</p><p className="mt-1 text-sm text-gray-700">{s.nurseGoal}</p></div>}
              </div>
              <div className="space-y-4 p-4 sm:p-5">
                {s.subs.map((u) => (
                  <div key={u.code} className="overflow-hidden rounded-2xl border border-gray-100">
                    <div className="flex flex-wrap items-start justify-between gap-2 bg-gray-50/80 px-4 py-3">
                      <div className="min-w-0">
                        <p className="font-bold text-gray-900"><span className={`mr-2 rounded-md px-2 py-0.5 text-xs font-bold text-white ${t.dot}`}>กลยุทธ์ {u.code}</span>{u.name}</p>
                        {u.objective && <p className="mt-1 text-xs text-gray-600"><span className="font-semibold text-gray-500">วัตถุประสงค์:</span> {u.objective}</p>}
                        {u.link && <p className="mt-1 text-[11px] text-gray-500">สอดคล้องกลยุทธ์โรงพยาบาล: {u.link}</p>}
                      </div>
                      <EditBtn onClick={() => setEdit({ type: 'sub', no: s.no, code: u.code })} label="แก้ไข" />
                    </div>
                    {u.kpis.length ? (
                      <table className="w-full text-sm sm:table-fixed">
                        <thead className="hidden text-[11px] uppercase tracking-wide text-gray-400 sm:table-header-group"><tr><th className="px-4 py-2 text-left font-semibold">ตัวชี้วัด</th>{hasTargets ? <th className="w-[300px] px-2 py-2 text-left font-semibold">ค่าเป้าหมาย {years.length ? `${years[0]}–${years[years.length - 1]}` : ''}</th> : <th className="w-44 px-2 py-2 text-left font-semibold">เป้าหมาย</th>}<th className="w-44 px-2 py-2 text-left font-semibold">ผลล่าสุด</th><th className="w-28 px-4 py-2 text-right font-semibold">สถานะ</th></tr></thead>
                        <tbody className="divide-y divide-gray-100">
                          {u.kpis.map((k, i) => {
                            const r = rowOf(k);
                            return (
                              <tr key={i} className="flex flex-col gap-1 px-4 py-2.5 sm:table-row sm:p-0">
                                <td className="text-gray-800 sm:px-4 sm:py-2.5">{k.code && <span className="mr-1.5 font-mono text-[11px] font-semibold text-gray-400">{k.code}</span>}{k.code && edition === 'plan' ? <Link href={`/dashboard/nso-strategy/kpi?view=plan&code=${encodeURIComponent(k.code)}`} title="ดู KPI Dictionary" className="hover:text-emerald-700 hover:underline">{k.name}</Link> : k.name}{k.unit && <span className="ml-1 text-[11px] text-gray-400">({k.unit})</span>}</td>
                                <td className="sm:px-2 sm:py-2.5">{k.targets?.length
                                  ? <span className="grid w-[284px] shrink-0 grid-cols-5 gap-1 whitespace-nowrap">{k.targets.map((t, j) => <span key={j} title={years[j] ? `ปี ${years[j]}` : undefined} className={`flex flex-col items-center justify-center rounded-md py-1 text-[11px] font-bold leading-tight tabular-nums ${j ? 'bg-gray-50 text-gray-600' : 'bg-emerald-50 text-emerald-800'}`}><span className="text-[9px] font-medium text-gray-400">{years[j] ? String(years[j]).slice(-2) : ''}</span>{t || '—'}</span>)}</span>
                                  : <span className="whitespace-nowrap rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800">{k.target}</span>}</td>
                                <td className="text-xs sm:px-2 sm:py-2.5">{r.values.length ? <span className="whitespace-nowrap">{r.values.map((v, j) => <span key={j} className={`font-bold ${v.pass ? 'text-emerald-700' : 'text-rose-600'}`}>{j ? ' / ' : ''}{v.text}</span>)}<span className="ml-1 text-gray-400">ปีงบ {r.year}</span></span> : <span className="text-gray-300">—</span>}</td>
                                <td className="sm:px-4 sm:py-2.5 sm:text-right"><span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS[r.status].cls}`}>{r.status === 'new' && edition !== 'plan' ? 'ยังไม่มีข้อมูลในระบบ' : STATUS[r.status].label}</span></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    ) : <p className="px-4 py-3 text-xs text-gray-400">ตัวชี้วัดของยุทธศาสตร์นี้อยู่ที่กลยุทธ์ {s.subs.find((x) => x.kpis.length)?.code ?? '—'}</p>}
                    {!!u.projects?.length && (
                      <div className="border-t border-gray-100 bg-gray-50/40 px-4 py-3">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-gray-500">โครงการ / กิจกรรม</p>
                        <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                          {u.projects.map((p) => {
                            const act = p.kind === 'activity';
                            return (
                              <li key={p.code} className={`flex flex-col rounded-xl border bg-white text-sm ${act ? 'border-dashed border-gray-300' : 'border-gray-100 shadow-sm'}`}>
                                <div className="flex items-start gap-2 px-3 pt-3">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                      <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${act ? 'bg-amber-100 text-amber-800' : `text-white ${t.dot}`}`}>{act ? 'กิจกรรม' : 'โครงการ'}</span>
                                      <span className="font-mono text-[11px] text-gray-400">{p.code}</span>
                                    </div>
                                    {(() => { const m = p.name.match(/^(.*?)\s*\(([^()]*[A-Za-z][^()]*)\)\s*$/); return (
                                      <p className="mt-1 font-semibold leading-snug text-gray-900">{m ? m[1] : p.name}{m && <span className="block text-xs font-medium text-gray-400">{m[2]}</span>}</p>
                                    ); })()}
                                  </div>
                                  {canEdit && <button type="button" disabled={saving} onClick={() => toggleKind(s.no, u.code, p.code)} title={act ? 'เปลี่ยนกลับเป็นโครงการ' : 'ปรับลดเป็นกิจกรรม (ไม่ต้องจัดทำเป็นโครงการ)'} className="shrink-0 rounded-full border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">{act ? '↑ เป็นโครงการ' : '↓ เป็นกิจกรรม'}</button>}
                                </div>
                                <div className="mt-2 flex-1 space-y-2 px-3 pb-3">
                                  {p.activities && (() => { const list = p.activities.split(/\s*;\s*/).filter(Boolean); return (
                                    <div><p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">กิจกรรมสำคัญ</p>
                                      {list.length > 1 ? <ul className="mt-1 space-y-0.5">{list.map((x, i) => <li key={i} className="flex gap-2 text-xs leading-relaxed text-gray-700"><span aria-hidden className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${act ? 'bg-amber-400' : t.dot}`} />{x.replace(/^และ\s*/, '')}</li>)}</ul>
                                        : <p className="mt-0.5 text-xs leading-relaxed text-gray-700">{p.activities}</p>}
                                    </div>
                                  ); })()}
                                  {p.outcome && <div className="flex gap-2 rounded-lg bg-emerald-50/70 px-2.5 py-1.5"><span aria-hidden className="text-xs">🎯</span><p className="text-xs leading-relaxed text-emerald-900"><span className="font-semibold">ผลลัพธ์ที่คาดหวัง</span> · {p.outcome}</p></div>}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}
                {canEdit && <EditBtn onClick={() => setEdit({ type: 'sub', no: s.no, code: null })} label="+ เพิ่มกลยุทธ์" />}
              </div>
            </section>
          );
        })}

        {/* แผน 2570–2574 ไม่แสดงข้อตกลงและกรอบกำกับติดตาม */}
        {edition !== 'plan' && (doc.principles.length > 0 || doc.considerations.length > 0 || !!doc.monitoring || canEdit) && (
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {doc.principles.length > 0 && (
              <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                <h2 className="text-sm font-bold text-gray-900">📐 หลักการจัดทำแผน</h2>
                <ul className="mt-3 space-y-2 text-sm text-gray-700">{doc.principles.map((p, i) => <li key={i} className="flex gap-2"><span className="text-emerald-600">✓</span><span>{p}</span></li>)}</ul>
              </div>
            )}
            {(doc.considerations.length > 0 || canEdit) && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-amber-900">{doc.monitoring ? '📌 ข้อตกลงในการนำแผนไปใช้' : '⚠️ ประเด็นที่ควรพิจารณาก่อนรับรองแผน'}</h2><EditBtn onClick={() => setEdit({ type: 'considerations' })} /></div>
                <ol className="mt-3 space-y-2 text-sm text-amber-950">{doc.considerations.map((p, i) => <li key={i} className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-200 text-[11px] font-bold">{i + 1}</span><span>{p}</span></li>)}</ol>
              </div>
            )}
            {doc.monitoring && (
              <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-gray-900">🗓️ กรอบการกำกับติดตามแผน</h2><EditBtn onClick={() => setEdit({ type: 'monitoring' })} /></div>
                <dl className="mt-3 divide-y divide-gray-100 text-sm">{doc.monitoring.map((m, i) => <div key={i} className="grid grid-cols-[88px_1fr] gap-3 py-2"><dt className="font-bold text-emerald-800">{m.period}</dt><dd className="text-gray-700">{m.detail}</dd></div>)}</dl>
              </div>
            )}
          </section>
        )}
      </div>

      {edit && createPortal(<Editor edit={edit} doc={doc} saving={saving} error={error} onClose={() => { setEdit(null); setError(''); }} onSave={async (next) => { if (await persist(next)) setEdit(null); }} />, document.body)}
    </div>
  );
}

function Editor({ edit, doc, saving, error, onClose, onSave }: { edit: Edit; doc: PlanDoc; saving: boolean; error: string; onClose: () => void; onSave: (next: PlanDoc) => void }) {
  const strategy = edit.type === 'strategy' || edit.type === 'sub' ? doc.strategies.find((s) => s.no === edit.no)! : null;
  const sub = edit.type === 'sub' && edit.code ? strategy!.subs.find((u) => u.code === edit.code)! : null;
  const years = planYears(doc.period), longKpi = doc.strategies.some((s) => s.subs.some((u) => u.kpis.some((k) => k.targets?.length)));
  const kpiYears = longKpi ? years : [];
  const nextSubCode = strategy ? `${strategy.no}.${Math.max(0, ...strategy.subs.map((u) => Number(u.code.split('.')[1]) || 0)) + 1}` : '';
  const [f, setF] = useState<Record<string, string>>((): Record<string, string> => {
    if (edit.type === 'direction') return { vision: doc.vision, mission: doc.mission.map((m) => [m.code, m.title, m.detail].join(' | ')).join('\n'), goals: (doc.goals ?? []).join('\n'), values: doc.values, focus: doc.focus.join(', '), flagship: doc.flagship.join(', ') };
    if (edit.type === 'strategy') return { hospGoal: strategy!.hospGoal, nurseTitle: strategy!.nurseTitle, nurseGoal: strategy!.nurseGoal };
    if (edit.type === 'sub') return { code: sub?.code ?? nextSubCode, name: sub?.name ?? '', objective: sub?.objective ?? '', link: sub?.link ?? '', kpis: sub ? kpiLinesText(sub.kpis, kpiYears) : '', projects: projectLinesText(sub?.projects ?? []) };
    if (edit.type === 'monitoring') return { monitoring: (doc.monitoring ?? []).map((m) => `${m.period} | ${m.detail}`).join('\n') };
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
      const parsed = parseKpiLines(f.kpis, kpiYears);
      if (typeof parsed === 'string') return setLocalErr(parsed);
      // คง KPI Dictionary เดิมของตัวชี้วัด (จับคู่ด้วยรหัส หรือชื่อ)
      const kpis = parsed.map((k) => { const old = sub?.kpis.find((o) => (k.code && o.code === k.code) || o.name === k.name); return old?.dict ? { ...k, dict: old.dict } : k; });
      const projects = parseProjectLines(f.projects);
      if (typeof projects === 'string') return setLocalErr(projects);
      if (!f.name.trim()) return setLocalErr('กรุณาระบุชื่อกลยุทธ์');
      if (!/^\d{1,2}\.\d{1,2}$/.test(f.code.trim())) return setLocalErr('รหัสกลยุทธ์ต้องเป็นรูปแบบ เช่น 1.4');
      if (strategy!.subs.some((u) => u.code === f.code.trim() && u.code !== sub?.code)) return setLocalErr('รหัสกลยุทธ์ซ้ำ');
      const next: PlanSub = { code: f.code.trim(), name: f.name.trim(), ...(f.objective.trim() ? { objective: f.objective.trim() } : {}), ...(f.link.trim() ? { link: f.link.trim() } : {}), kpis, ...(projects.length ? { projects } : {}) };
      return onSave(withStrategy((s) => ({ ...s, subs: (sub ? s.subs.map((u) => (u.code === sub.code ? next : u)) : [...s.subs, next]).sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true })) })));
    }
    if (edit.type === 'monitoring') {
      const monitoring = lines(f.monitoring).map((l) => { const [period = '', ...rest] = l.split('|').map((x) => x.trim()); return { period, detail: rest.join(' | ') }; });
      if (monitoring.some((m) => !m.period || !m.detail)) return setLocalErr('แต่ละบรรทัดต้องมี รอบเวลา | แนวทางกำกับติดตาม');
      return onSave({ ...doc, monitoring });
    }
    return onSave({ ...doc, considerations: lines(f.considerations) });
  };
  const remove = () => { if (sub && confirm(`ลบกลยุทธ์ ${sub.code}?`)) onSave(withStrategy((s) => ({ ...s, subs: s.subs.filter((u) => u.code !== sub.code) }))); };
  const title = edit.type === 'direction' ? 'แก้ไขวิสัยทัศน์ พันธกิจ ค่านิยม' : edit.type === 'strategy' ? `แก้ไขยุทธศาสตร์ที่ ${strategy!.no}` : edit.type === 'sub' ? (sub ? `แก้ไขกลยุทธ์ ${sub.code}` : `เพิ่มกลยุทธ์ในยุทธศาสตร์ที่ ${strategy!.no}`) : edit.type === 'monitoring' ? 'แก้ไขกรอบการกำกับติดตามแผน' : doc.monitoring ? 'แก้ไขข้อตกลงในการนำแผนไปใช้' : 'แก้ไขประเด็นที่ควรพิจารณา';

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
            <label className="block text-xs font-semibold text-gray-600">วัตถุประสงค์เชิงยุทธศาสตร์<textarea rows={2} value={f.objective} onChange={set('objective')} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">สอดคล้องกลยุทธ์โรงพยาบาล<input value={f.link} onChange={set('link')} className={input} /></label>
            <label className="block text-xs font-semibold text-gray-600">ตัวชี้วัด <span className="font-normal text-gray-400">{kpiYears.length ? `(บรรทัดละ 1 ตัว: รหัส | ชื่อ | หน่วย | ${kpiYears.join(' | ')} | รหัส KPI ในระบบ ถ้ามี เช่น 158,159)` : '(บรรทัดละ 1 ตัว: ชื่อ | เป้าหมาย | รหัส KPI ในระบบ ถ้ามี เช่น 158,159)'}</span>
              <textarea rows={8} value={f.kpis} onChange={set('kpis')} className={`${input} font-mono text-xs`} /></label>
            <label className="block text-xs font-semibold text-gray-600">โครงการ / กิจกรรม <span className="font-normal text-gray-400">(บรรทัดละ 1 รายการ: รหัส | โครงการ หรือ กิจกรรม | ชื่อ | กิจกรรมสำคัญ | ผลลัพธ์ที่คาดหวัง · กิจกรรมสำคัญหลายข้อคั่นด้วย ;)</span>
              <textarea rows={6} value={f.projects} onChange={set('projects')} className={`${input} font-mono text-xs`} /></label>
          </>}
          {edit.type === 'monitoring' && <label className="block text-xs font-semibold text-gray-600">กรอบการกำกับติดตาม <span className="font-normal text-gray-400">(บรรทัดละ 1 ข้อ: รอบเวลา | แนวทางกำกับติดตาม)</span><textarea rows={6} value={f.monitoring} onChange={set('monitoring')} className={input} /></label>}
          {edit.type === 'considerations' && <label className="block text-xs font-semibold text-gray-600">{doc.monitoring ? 'ข้อตกลงในการนำแผนไปใช้' : 'ประเด็นที่ควรพิจารณา'} <span className="font-normal text-gray-400">(บรรทัดละ 1 ข้อ)</span><textarea rows={8} value={f.considerations} onChange={set('considerations')} className={input} /></label>}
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
