'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import type { PlanDoc } from '@/lib/planSeed';

type Item = {
  id: string; fiscal_year: number | null; strategy_id: number; sub_strategy: string | null; title: string; detail: string | null; kpi_refs: number[] | null;
  owner_department_id: number | null; owner_name: string | null; start_date: string | null; due_date: string | null;
  budget: number | null; budget_used: number | null; progress: number; status: Status; note: string | null; updated_at: string | null;
};
type Status = 'planned' | 'in_progress' | 'done' | 'delayed' | 'cancelled';
type Shown = Status | 'overdue';
const STATUS: Record<Shown, { label: string; cls: string; bar: string }> = {
  planned: { label: 'ยังไม่เริ่ม', cls: 'bg-gray-100 text-gray-600', bar: 'bg-gray-400' },
  in_progress: { label: 'กำลังดำเนินการ', cls: 'bg-sky-100 text-sky-800', bar: 'bg-sky-500' },
  done: { label: 'เสร็จแล้ว', cls: 'bg-emerald-100 text-emerald-800', bar: 'bg-emerald-500' },
  delayed: { label: 'ล่าช้า', cls: 'bg-amber-100 text-amber-800', bar: 'bg-amber-500' },
  cancelled: { label: 'ยกเลิก', cls: 'bg-gray-100 text-gray-400 line-through', bar: 'bg-gray-300' },
  overdue: { label: 'เกินกำหนด', cls: 'bg-rose-100 text-rose-700', bar: 'bg-rose-500' },
};
const THEME: Record<number, { grad: string; chip: string; ring: string }> = {
  1: { grad: 'from-violet-800 to-violet-600', chip: 'bg-violet-600', ring: 'border-violet-200' },
  2: { grad: 'from-orange-700 to-orange-500', chip: 'bg-orange-500', ring: 'border-orange-200' },
  3: { grad: 'from-green-800 to-green-600', chip: 'bg-green-600', ring: 'border-green-200' },
  4: { grad: 'from-cyan-800 to-cyan-600', chip: 'bg-cyan-600', ring: 'border-cyan-200' },
  5: { grad: 'from-pink-800 to-pink-600', chip: 'bg-pink-600', ring: 'border-pink-200' },
};
const today = () => new Date().toISOString().slice(0, 10);
const shownStatus = (i: Item): Shown => (i.due_date && i.due_date < today() && !['done', 'cancelled'].includes(i.status) ? 'overdue' : i.status);
const thDate = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '—');
const baht = (n: number | null) => (n == null ? '—' : n.toLocaleString('th-TH', { maximumFractionDigits: 0 }));
const currentFY = () => { const d = new Date(); return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0); };
const FY_OPTIONS = [2570, 2571, 2572, 2573, 2574];
// ประเภทเก็บเป็นบรรทัดแรกของรายละเอียด "ประเภท: โครงการ | กิจกรรม" (ไม่มี = โครงการ)
type Kind = 'project' | 'activity';
const KIND_LINE = /^ประเภท:\s*(โครงการ|กิจกรรม)\s*(\n|$)/;
const kindOf = (detail: string | null | undefined): Kind => (KIND_LINE.exec(detail ?? '')?.[1] === 'กิจกรรม' ? 'activity' : 'project');
const detailBody = (detail: string | null | undefined) => (detail ?? '').replace(KIND_LINE, '').trim();
const withKind = (detail: string | null | undefined, kind: Kind) => [`ประเภท: ${kind === 'activity' ? 'กิจกรรม' : 'โครงการ'}`, detailBody(detail)].filter(Boolean).join('\n');

export default function ActionPlanPage() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [plan, setPlan] = useState<PlanDoc | null>(null);
  const [departments, setDepartments] = useState<{ id: number; name: string }[]>([]);
  const [meta, setMeta] = useState({ ready: true, canEdit: false, myDepartments: [] as number[], role: '' });
  const [error, setError] = useState('');
  const [year, setYear] = useState(() => Math.min(Math.max(currentFY(), 2570), 2574));
  const [strategy, setStrategy] = useState<number | 'all'>('all');
  const [status, setStatus] = useState<Shown | 'all'>('all');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Partial<Item> | null>(null);

  const load = () => fetch('/api/nso-action-plans', { cache: 'no-store' }).then(async (r) => {
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error || 'โหลดข้อมูลไม่สำเร็จ');
    setItems(b.items ?? []); setDepartments(b.departments ?? []); setMeta({ ready: !!b.ready, canEdit: !!b.canEdit, myDepartments: b.myDepartments ?? [], role: b.role ?? '' });
  }).catch((e) => { setItems([]); setError(e.message); });
  useEffect(() => {
    void load();
    fetch('/api/nso-documents?key=plan', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => b?.content && setPlan(b.content)).catch(() => {});
  }, []);

  const deptName = useMemo(() => new Map(departments.map((d) => [d.id, d.name])), [departments]);
  const subName = useMemo(() => new Map((plan?.strategies ?? []).flatMap((s) => s.subs.map((u) => [u.code, u.name] as [string, string]))), [plan]);
  const strategyName = (no: number) => plan?.strategies.find((s) => s.no === no)?.name ?? `ยุทธศาสตร์ที่ ${no}`;
  const yearItems = useMemo(() => (items ?? []).filter((i) => (i.fiscal_year ?? year) === year), [items, year]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return yearItems.filter((i) => (strategy === 'all' || i.strategy_id === strategy) && (status === 'all' || shownStatus(i) === status) && (kind === 'all' || kindOf(i.detail) === kind)
      && (!t || [i.title, i.detail, i.owner_name, i.owner_department_id ? deptName.get(i.owner_department_id) : ''].some((v) => String(v ?? '').toLowerCase().includes(t))));
  }, [yearItems, strategy, status, kind, q, deptName]);
  const stats = useMemo(() => {
    const active = yearItems.filter((i) => i.status !== 'cancelled');
    const count = (s: Shown) => active.filter((i) => shownStatus(i) === s).length;
    return {
      total: active.length, activities: active.filter((i) => kindOf(i.detail) === 'activity').length, done: count('done'), doing: count('in_progress'), late: count('overdue') + count('delayed'),
      budget: active.reduce((t, i) => t + (Number(i.budget) || 0), 0), used: active.reduce((t, i) => t + (Number(i.budget_used) || 0), 0),
      progress: active.length ? Math.round(active.reduce((t, i) => t + (i.progress || 0), 0) / active.length) : null,
    };
  }, [yearItems]);
  // โครงการ/กิจกรรมในแผนยุทธศาสตร์ที่ยังไม่มีใน Action Plan ของปีนี้ (จับคู่ด้วยรหัสนำหน้าชื่อ เช่น 1.1-P01)
  const planProjects = useMemo(() => (plan?.strategies ?? []).flatMap((s) => s.subs.flatMap((u) => (u.projects ?? []).map((p) => ({ s, u, p })))), [plan]);
  const missing = planProjects.filter(({ p }) => !yearItems.some((i) => i.title.startsWith(p.code + ' ')));
  const [importing, setImporting] = useState(false);
  const importFromPlan = async () => {
    if (!missing.length || !confirm(`นำโครงการ/กิจกรรมจากแผนยุทธศาสตร์เข้าปีงบประมาณ ${year} จำนวน ${missing.length} รายการ?`)) return;
    setImporting(true); setError('');
    try {
      for (const { s, u, p } of missing) {
        const kpiRefs = [...new Set(u.kpis.flatMap((k) => k.kpiIds ?? []))];
        const r = await fetch('/api/nso-action-plans', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
          fiscal_year: year, strategy_id: s.no, sub_strategy: u.code, title: `${p.code} ${p.name}`, status: 'planned', progress: 0, kpi_refs: kpiRefs,
          detail: [`ประเภท: ${p.kind === 'activity' ? 'กิจกรรม' : 'โครงการ'}`, p.activities && `กิจกรรมสำคัญ: ${p.activities}`, p.outcome && `ผลลัพธ์ที่คาดหวัง: ${p.outcome}`].filter(Boolean).join('\n'),
        }) });
        if (!r.ok) { const b = await r.json().catch(() => ({})); throw new Error(b.error || `นำเข้า ${p.code} ไม่สำเร็จ`); }
      }
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'นำเข้าไม่สำเร็จ'); await load(); } finally { setImporting(false); }
  };
  const importBtn = (cls: string) => meta.canEdit && meta.ready && missing.length > 0
    ? <button type="button" disabled={importing} onClick={importFromPlan} className={cls}>{importing ? 'กำลังนำเข้า…' : `นำเข้าจากแผนยุทธศาสตร์ (${missing.length})`}</button> : null;
  const canUpdate = (i: Partial<Item>) => meta.canEdit || (!!i.owner_department_id && ['head_department', 'head_group'].includes(meta.role) && meta.myDepartments.includes(Number(i.owner_department_id)));
  const groups = [1, 2, 3, 4, 5].filter((no) => strategy === 'all' || strategy === no).map((no) => {
    const list = shown.filter((i) => i.strategy_id === no);
    const subs = [...new Set(list.map((i) => i.sub_strategy ?? ''))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    return { no, list, subs };
  });

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/40 via-gray-50 to-amber-50/20 px-4 pb-14 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-5 pt-4">
        <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#062a2b] via-[#083334] to-emerald-900 p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-100">บริหารยุทธศาสตร์ NSO</span>
            <label className="flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1 text-xs font-bold text-amber-950">ปีงบประมาณ
              <select aria-label="ปีงบประมาณ" value={year} onChange={(e) => setYear(Number(e.target.value))} className="cursor-pointer bg-transparent font-black focus:outline-none">{FY_OPTIONS.map((y) => <option key={y} value={y}>{y}</option>)}</select>
            </label>
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-4xl">Action Plan · แผนปฏิบัติการ</h1>
          <p className="mt-1 max-w-3xl text-sm text-emerald-100/80">โครงการ/กิจกรรมภายใต้กลยุทธ์ของแผนยุทธศาสตร์ ผู้รับผิดชอบ ระยะเวลา งบประมาณ และความคืบหน้า</p>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              { n: stats.total - stats.activities, l: stats.activities ? `โครงการ · กิจกรรม ${stats.activities}` : 'โครงการ', c: 'text-white' },
              { n: stats.done, l: 'เสร็จแล้ว', c: 'text-emerald-300' },
              { n: stats.doing, l: 'กำลังดำเนินการ', c: 'text-sky-300' },
              { n: stats.late, l: 'ล่าช้า / เกินกำหนด', c: 'text-rose-300' },
              { n: stats.progress === null ? '—' : `${stats.progress}%`, l: 'ความคืบหน้าเฉลี่ย', c: 'text-amber-300' },
            ].map((s) => <div key={s.l} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3"><div className={`text-2xl font-black ${s.c}`}>{items === null ? '…' : s.n}</div><div className="text-xs text-emerald-100/80">{s.l}</div></div>)}
          </div>
          <p className="mt-3 text-xs text-emerald-100/70">งบประมาณรวม {baht(stats.budget)} บาท · ใช้แล้ว {baht(stats.used)} บาท{stats.budget ? ` (${Math.round((stats.used / stats.budget) * 100)}%)` : ''}</p>
        </header>

        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {!meta.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">ยังไม่ได้เตรียมตาราง Action Plan — รันไฟล์ <code className="font-mono">supabase/nso_action_plans.sql</code> ใน Supabase SQL Editor แล้วรีเฟรช</p>}

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 bg-white p-3 shadow-sm">
          {(['all', 1, 2, 3, 4, 5] as const).map((s) => (
            <button key={s} type="button" onClick={() => setStrategy(s)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${strategy === s ? 'border-emerald-800 bg-emerald-800 text-white' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>{s === 'all' ? 'ทุกยุทธศาสตร์' : `ยุทธศาสตร์ ${s}`}</button>
          ))}
          <select aria-label="สถานะ" value={status} onChange={(e) => setStatus(e.target.value as Shown | 'all')} className="rounded-lg border border-gray-200 px-2 py-1.5 text-xs">
          <select aria-label="ประเภท" value={kind} onChange={(e) => setKind(e.target.value as Kind | 'all')} className="rounded-lg border border-gray-200 px-2 py-1.5 text-sm"><option value="all">โครงการและกิจกรรม</option><option value="project">เฉพาะโครงการ</option><option value="activity">เฉพาะกิจกรรม</option></select>
            <option value="all">ทุกสถานะ</option>{(Object.keys(STATUS) as Shown[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาโครงการ ผู้รับผิดชอบ" aria-label="ค้นหา" className="min-w-0 flex-1 basis-48 rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:border-emerald-600 focus:outline-none" />
          {importBtn('rounded-lg border border-emerald-700 px-4 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50')}
          {meta.canEdit && meta.ready && <button type="button" onClick={() => setEditing({ fiscal_year: year, strategy_id: strategy === 'all' ? 1 : strategy, status: 'planned', progress: 0 })} className="rounded-lg bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-800">+ เพิ่มโครงการ</button>}
        </div>

        {items === null ? <p className="p-8 text-center text-sm text-gray-400">กำลังโหลด…</p> : !yearItems.length ? (
          <div className="rounded-3xl border border-dashed border-emerald-200 bg-white p-10 text-center shadow-sm">
            <p className="text-lg font-bold text-gray-800">ยังไม่มีโครงการในปีงบประมาณ {year}</p>
            <p className="mx-auto mt-2 max-w-xl text-sm text-gray-500">เพิ่มโครงการ/กิจกรรมภายใต้กลยุทธ์ของแผนยุทธศาสตร์ ระบุผู้รับผิดชอบ ระยะเวลา และงบประมาณ แล้วหัวหน้าหน่วยงานที่รับผิดชอบสามารถอัปเดตความคืบหน้าได้เอง</p>
            {importBtn('mt-5 mr-2 rounded-lg border border-emerald-700 px-5 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50')}
            {meta.canEdit && meta.ready && <button type="button" onClick={() => setEditing({ fiscal_year: year, strategy_id: 1, status: 'planned', progress: 0 })} className="mt-5 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800">+ เพิ่มโครงการแรก</button>}
            <p className="mt-4 text-xs text-gray-400">ดูกลยุทธ์ได้ที่ <Link href="/dashboard/nso-strategy/plan" className="font-semibold text-emerald-700 hover:underline">แผนยุทธศาสตร์</Link> และแนวทางโครงการจาก <Link href="/dashboard/nso-strategy/swot" className="font-semibold text-emerald-700 hover:underline">TOWS Matrix</Link></p>
          </div>
        ) : groups.map((g) => (
          <section key={g.no} className={`overflow-hidden rounded-3xl border bg-white shadow-sm ${THEME[g.no].ring}`}>
            <header className={`flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r ${THEME[g.no].grad} px-5 py-3 text-white`}>
              <h2 className="font-bold">ยุทธศาสตร์ที่ {g.no} · {strategyName(g.no)}</h2>
              <span className="text-xs opacity-90">{g.list.length} โครงการ</span>
            </header>
            {!g.list.length ? <p className="px-5 py-4 text-sm text-gray-400">ไม่มีโครงการตามเงื่อนไข</p> : g.subs.map((code) => (
              <div key={code || 'none'} className="border-b border-gray-100 last:border-0">
                <p className="bg-gray-50/80 px-5 py-2 text-xs font-bold text-gray-700"><span className={`mr-2 rounded px-1.5 py-0.5 text-white ${THEME[g.no].chip}`}>{code ? `กลยุทธ์ ${code}` : 'ไม่ระบุกลยุทธ์'}</span>{code ? subName.get(code) ?? '' : ''}</p>
                <ul className="divide-y divide-gray-100">
                  {g.list.filter((i) => (i.sub_strategy ?? '') === code).map((i) => {
                    const st = shownStatus(i), owner = [i.owner_department_id ? deptName.get(i.owner_department_id) : null, i.owner_name].filter(Boolean).join(' · ');
                    return (
                      <li key={i.id}>
                        <button type="button" onClick={() => setEditing(i)} className="grid w-full grid-cols-1 gap-3 px-5 py-3 text-left hover:bg-emerald-50/40 lg:grid-cols-[minmax(0,1fr)_170px_200px_150px_110px] lg:items-center">
                          <span className="min-w-0">
                            <span className="block font-semibold text-gray-900"><span className={`mr-1.5 rounded px-1.5 py-0.5 align-middle text-[10px] font-bold ${kindOf(i.detail) === 'activity' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{kindOf(i.detail) === 'activity' ? 'กิจกรรม' : 'โครงการ'}</span>{i.title}</span>
                            {detailBody(i.detail) && <span className="mt-0.5 line-clamp-1 block text-xs text-gray-500">{detailBody(i.detail)}</span>}
                            {i.note && <span className="mt-0.5 line-clamp-1 block text-xs text-sky-700">ล่าสุด: {i.note}</span>}
                          </span>
                          <span className="text-xs text-gray-600"><span className="block text-[10px] uppercase text-gray-400">ผู้รับผิดชอบ</span>{owner || '—'}</span>
                          <span className="text-xs text-gray-600"><span className="block text-[10px] uppercase text-gray-400">ระยะเวลา</span>{thDate(i.start_date)} – <span className={st === 'overdue' ? 'font-bold text-rose-600' : ''}>{thDate(i.due_date)}</span></span>
                          <span className="text-xs">
                            <span className="flex items-baseline justify-between"><span className="text-[10px] uppercase text-gray-400">ความคืบหน้า</span><strong className="text-gray-800">{i.progress ?? 0}%</strong></span>
                            <span className="mt-1 block h-2 overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full ${STATUS[st].bar}`} style={{ width: `${i.progress ?? 0}%` }} /></span>
                            {i.budget != null && <span className="mt-1 block text-[10px] text-gray-500">งบ {baht(i.budget_used ?? 0)}/{baht(i.budget)} บาท</span>}
                          </span>
                          <span className="lg:text-right"><span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS[st].cls}`}>{STATUS[st].label}</span></span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>

      {editing && createPortal(
        <Editor item={editing} plan={plan} departments={departments} full={meta.canEdit} canSave={canUpdate(editing) && meta.ready}
          onClose={() => setEditing(null)} onSaved={(saved, removed) => { setItems((prev) => { const rest = (prev ?? []).filter((x) => x.id !== (saved?.id ?? removed)); return saved ? [...rest, saved] : rest; }); setEditing(null); }} />, document.body)}
    </div>
  );
}

function Editor({ item, plan, departments, full, canSave, onClose, onSaved }: { item: Partial<Item>; plan: PlanDoc | null; departments: { id: number; name: string }[]; full: boolean; canSave: boolean; onClose: () => void; onSaved: (saved: Item | null, removedId?: string) => void }) {
  const [f, setF] = useState<Partial<Item>>(item);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [onClose]);
  const isNew = !item.id, readOnly = !canSave, progressOnly = canSave && !full;
  const subs = plan?.strategies.find((s) => s.no === Number(f.strategy_id))?.subs ?? [];
  const planKpis = subs.find((u) => u.code === f.sub_strategy)?.kpis.filter((k) => k.kpiIds?.length) ?? [];
  const set = <K extends keyof Item>(k: K, v: Item[K] | null) => setF((x) => ({ ...x, [k]: v }));
  const input = 'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none disabled:bg-gray-50 disabled:text-gray-500';
  const lock = readOnly || progressOnly;

  const save = async () => {
    setBusy(true); setErr('');
    try {
      const body = progressOnly ? { id: f.id, progress: f.progress, status: f.status, note: f.note, budget_used: f.budget_used } : f;
      const r = await fetch('/api/nso-action-plans', { method: isNew ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
      onSaved(b.item);
    } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!f.id || !confirm(`ลบโครงการ "${f.title}"?`)) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/nso-action-plans?id=${f.id}`, { method: 'DELETE' });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'ลบไม่สำเร็จ');
      onSaved(null, f.id);
    } catch (e) { setErr(e instanceof Error ? e.message : 'ลบไม่สำเร็จ'); } finally { setBusy(false); }
  };

  return (
    <div role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-3">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-[#083334] px-5 py-3 text-white">
          <h2 className="font-bold">{(() => { const w = kindOf(f.detail) === 'activity' ? 'กิจกรรม' : 'โครงการ'; return isNew ? `เพิ่ม${w}` : readOnly ? `รายละเอียด${w}` : progressOnly ? 'อัปเดตความคืบหน้า' : `แก้ไข${w}`; })()}</h2>
          <button type="button" aria-label="ปิด" onClick={onClose} className="rounded-full px-2 text-2xl leading-none hover:bg-white/10">×</button>
        </header>
        <div className="grid grid-cols-1 gap-3 overflow-y-auto px-5 py-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><p className="text-xs font-semibold text-gray-600">ประเภท</p>
            <div role="radiogroup" aria-label="ประเภท" className="mt-1 inline-flex rounded-lg border border-gray-200 p-0.5">
              {([['project', 'โครงการ'], ['activity', 'กิจกรรม (ไม่ต้องจัดทำเป็นโครงการ)']] as const).map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={kindOf(f.detail) === k} disabled={lock} onClick={() => set('detail', withKind(f.detail, k))} className={`rounded-md px-3 py-1 text-xs font-semibold disabled:opacity-60 ${kindOf(f.detail) === k ? (k === 'activity' ? 'bg-amber-500 text-white' : 'bg-emerald-700 text-white') : 'text-gray-600 hover:bg-gray-50'}`}>{label}</button>)}
            </div></div>
          <label className="block text-xs font-semibold text-gray-600 sm:col-span-2">ชื่อโครงการ / กิจกรรม<input disabled={lock} value={f.title ?? ''} onChange={(e) => set('title', e.target.value)} className={input} /></label>
          <label className="block text-xs font-semibold text-gray-600 sm:col-span-2">วัตถุประสงค์ / กิจกรรมหลัก<textarea disabled={lock} rows={3} value={detailBody(f.detail)} onChange={(e) => set('detail', KIND_LINE.test(f.detail ?? '') ? withKind(e.target.value, kindOf(f.detail)) : e.target.value)} className={input} /></label>
          <label className="block text-xs font-semibold text-gray-600">ยุทธศาสตร์<select disabled={lock} value={f.strategy_id ?? 1} onChange={(e) => setF((x) => ({ ...x, strategy_id: Number(e.target.value), sub_strategy: null, kpi_refs: null }))} className={input}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} {plan?.strategies.find((s) => s.no === n)?.name ?? ''}</option>)}</select></label>
          <label className="block text-xs font-semibold text-gray-600">กลยุทธ์<select disabled={lock} value={f.sub_strategy ?? ''} onChange={(e) => setF((x) => ({ ...x, sub_strategy: e.target.value || null, kpi_refs: null }))} className={input}><option value="">ไม่ระบุ</option>{subs.map((u) => <option key={u.code} value={u.code}>{u.code} {u.name}</option>)}</select></label>
          {planKpis.length > 0 && (
            <fieldset className="sm:col-span-2"><legend className="text-xs font-semibold text-gray-600">ตัวชี้วัดที่โครงการนี้ส่งผล</legend>
              <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">{planKpis.map((k) => {
                const on = (k.kpiIds ?? []).every((id) => (f.kpi_refs ?? []).includes(id));
                return <label key={k.name} className="flex items-start gap-2 text-xs text-gray-700"><input type="checkbox" disabled={lock} checked={on} onChange={(e) => set('kpi_refs', e.target.checked ? [...new Set([...(f.kpi_refs ?? []), ...(k.kpiIds ?? [])])] : (f.kpi_refs ?? []).filter((id) => !(k.kpiIds ?? []).includes(id)))} className="mt-0.5" />{k.name}</label>;
              })}</div>
            </fieldset>
          )}
          <label className="block text-xs font-semibold text-gray-600">หน่วยงานรับผิดชอบ<select disabled={lock} value={f.owner_department_id ?? ''} onChange={(e) => set('owner_department_id', e.target.value ? Number(e.target.value) : null)} className={input}><option value="">ระดับองค์กร / ไม่ระบุ</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label className="block text-xs font-semibold text-gray-600">ผู้รับผิดชอบ / คณะกรรมการ<input disabled={lock} value={f.owner_name ?? ''} onChange={(e) => set('owner_name', e.target.value)} className={input} /></label>
          <label className="block text-xs font-semibold text-gray-600">วันเริ่ม<input type="date" disabled={lock} value={f.start_date ?? ''} onChange={(e) => set('start_date', e.target.value || null)} className={input} /></label>
          <label className="block text-xs font-semibold text-gray-600">วันสิ้นสุด<input type="date" disabled={lock} value={f.due_date ?? ''} onChange={(e) => set('due_date', e.target.value || null)} className={input} /></label>
          <label className="block text-xs font-semibold text-gray-600">งบประมาณ (บาท)<input type="number" min={0} disabled={lock} value={f.budget ?? ''} onChange={(e) => set('budget', e.target.value === '' ? null : Number(e.target.value))} className={input} /></label>
          <label className="block text-xs font-semibold text-gray-600">ใช้ไปแล้ว (บาท)<input type="number" min={0} disabled={readOnly} value={f.budget_used ?? ''} onChange={(e) => set('budget_used', e.target.value === '' ? null : Number(e.target.value))} className={input} /></label>
          <label className="block text-xs font-semibold text-gray-600">ความคืบหน้า {f.progress ?? 0}%<input type="range" min={0} max={100} step={5} disabled={readOnly} value={f.progress ?? 0} onChange={(e) => set('progress', Number(e.target.value))} className="mt-3 w-full accent-emerald-700" /></label>
          <label className="block text-xs font-semibold text-gray-600">สถานะ<select disabled={readOnly} value={f.status ?? 'planned'} onChange={(e) => set('status', e.target.value as Status)} className={input}>{(['planned', 'in_progress', 'done', 'delayed', 'cancelled'] as Status[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}</select></label>
          <label className="block text-xs font-semibold text-gray-600 sm:col-span-2">ความคืบหน้าล่าสุด / ปัญหาอุปสรรค<textarea disabled={readOnly} rows={2} value={f.note ?? ''} onChange={(e) => set('note', e.target.value)} className={input} /></label>
          {err && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{err}</p>}
          {progressOnly && <p className="text-xs text-gray-500 sm:col-span-2">หัวหน้าหน่วยงานที่รับผิดชอบอัปเดตได้เฉพาะความคืบหน้า สถานะ งบที่ใช้ และหมายเหตุ</p>}
        </div>
        <footer className="flex items-center gap-2 border-t border-gray-100 px-5 py-3">
          {full && !isNew && <button type="button" onClick={remove} disabled={busy} className="rounded-lg px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50">ลบโครงการ</button>}
          <button type="button" onClick={onClose} disabled={busy} className="ml-auto rounded-lg border border-gray-200 px-4 py-2 text-sm">{readOnly ? 'ปิด' : 'ยกเลิก'}</button>
          {!readOnly && <button type="button" onClick={save} disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>}
        </footer>
      </div>
    </div>
  );
}
