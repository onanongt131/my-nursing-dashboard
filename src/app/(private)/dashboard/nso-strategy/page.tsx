'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { fetchKpis } from '@/lib/kpiReportClient';
import { kpiResult } from '@/lib/kpiPerformance';
import type { PlanDoc } from '@/lib/planSeed';
import type { SwotDoc } from '@/lib/swotSeed';
import type { StrategyMapDoc } from '@/lib/strategyMapSeed';

// ภาพรวมบริหารยุทธศาสตร์: สรุปสถานะจากทุกเมนูย่อยของ NSO ในหน้าเดียว
type Doc<T> = { content: T; status: string; updated_at: string | null } | null;
type Project = { id: string; fiscal_year: number | null; strategy_id: number; title: string; status: string; progress: number; due_date: string | null };
const THEME: Record<number, string> = { 1: 'bg-violet-600', 2: 'bg-orange-500', 3: 'bg-green-600', 4: 'bg-cyan-600', 5: 'bg-pink-600' };
const currentFY = () => { const d = new Date(); return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0); };
const today = () => new Date().toISOString().slice(0, 10);
const overdue = (p: Project) => !!p.due_date && p.due_date < today() && !['done', 'cancelled'].includes(p.status);
const getDoc = <T,>(key: string): Promise<Doc<T>> => fetch(`/api/nso-documents?key=${key}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const getJson = (url: string) => fetch(url, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === '';

export default function NsoOverviewPage() {
  const [swot, setSwot] = useState<Doc<SwotDoc> | undefined>();
  const [plan, setPlan] = useState<Doc<PlanDoc> | undefined>();
  const [map, setMap] = useState<Doc<StrategyMapDoc> | undefined>();
  const [dict, setDict] = useState<any[] | null | undefined>();
  const [projects, setProjects] = useState<Project[] | null | undefined>();
  const [kpis, setKpis] = useState<Map<number, any> | null>(null);
  const fy = Math.min(Math.max(currentFY(), 2570), 2574);

  useEffect(() => {
    getDoc<SwotDoc>('swot').then(setSwot);
    getDoc<PlanDoc>('plan').then(setPlan);
    getDoc<StrategyMapDoc>('strategy_map').then(setMap);
    getJson('/api/kpi-dictionary').then((b) => setDict(b?.items ?? null));
    getJson('/api/nso-action-plans').then((b) => setProjects(b?.ready ? b.items ?? [] : null));
    fetchKpis().then(({ data }) => setKpis(new Map((data ?? []).map((k) => [Number(k.id), k]))));
  }, []);

  const p = plan?.content;
  const yearProjects = useMemo(() => (projects ?? []).filter((x) => (x.fiscal_year ?? fy) === fy && x.status !== 'cancelled'), [projects, fy]);

  /** ผล KPI ตามแผน ปีงบปัจจุบัน (ตัวที่ผูกกับระบบ) แยกตามยุทธศาสตร์ */
  const perf = useMemo(() => (p?.strategies ?? []).map((s) => {
    const ids = [...new Set(s.subs.flatMap((u) => u.kpis.flatMap((k) => k.kpiIds ?? [])))];
    const results = kpis ? ids.map((id) => kpiResult(kpis.get(id), fy)).filter((r): r is { value: number; pass: boolean } => r !== null) : [];
    const pr = yearProjects.filter((x) => x.strategy_id === s.no);
    return {
      no: s.no, name: s.name, title: s.nurseTitle, kpiCount: s.subs.reduce((t, u) => t + u.kpis.length, 0),
      withData: results.length, passed: results.filter((r) => r.pass).length, score: results.length ? Math.round((results.filter((r) => r.pass).length / results.length) * 100) : null,
      projects: pr.length, late: pr.filter(overdue).length,
    };
  }), [p, kpis, fy, yearProjects]);

  const dictStats = useMemo(() => {
    if (!dict) return null;
    const plan = dict.filter((k) => !blank(k.strategic_id));
    const complete = (k: any) => ['definition', 'numerator_def', 'unit', 'data_source', 'owner', 'target_value', 'frequency'].every((f) => !blank(k[f])) && ['>=', '>', '=', '<=', '<', '≥', '≤'].includes(String(k.operator ?? '').trim());
    return { total: dict.length, complete: dict.filter(complete).length, planTotal: plan.length, planComplete: plan.filter(complete).length };
  }, [dict]);
  const projStats = useMemo(() => ({
    total: yearProjects.length, done: yearProjects.filter((x) => x.status === 'done').length, late: yearProjects.filter(overdue).length,
    progress: yearProjects.length ? Math.round(yearProjects.reduce((t, x) => t + (x.progress || 0), 0) / yearProjects.length) : null,
  }), [yearProjects]);
  const allPerf = perf.reduce((t, s) => ({ withData: t.withData + s.withData, passed: t.passed + s.passed }), { withData: 0, passed: 0 });

  // วงจรบริหารยุทธศาสตร์
  type Step = { key: string; title: string; detail: string; state: 'done' | 'doing' | 'todo'; href?: string };
  const steps: Step[] = [
    { key: 'analyze', title: 'วิเคราะห์สถานการณ์', detail: swot === undefined ? '…' : swot?.status === 'approved' ? 'SWOT/TOWS อนุมัติแล้ว' : 'SWOT/TOWS ฉบับร่าง', state: swot?.status === 'approved' ? 'done' : 'doing', href: '/dashboard/nso-strategy/swot' },
    { key: 'plan', title: 'จัดทำแผน', detail: plan === undefined ? '…' : plan?.status === 'approved' ? 'แผน 2570–2574 รับรองแล้ว' : 'ร่างแผน รอเสนอรับรอง', state: plan?.status === 'approved' ? 'done' : swot?.status === 'approved' || plan ? 'doing' : 'todo', href: '/dashboard/nso-strategy/plan' },
    { key: 'cascade', title: 'ถ่ายทอดแผน', detail: dictStats ? `KPI Dictionary ครบ ${dictStats.planComplete}/${dictStats.planTotal} ตัว (ตามแผน)` : 'Strategy Map / KPI Dictionary', state: dictStats && dictStats.planTotal && dictStats.planComplete === dictStats.planTotal ? 'done' : map ? 'doing' : 'todo', href: '/dashboard/nso-strategy/kpi' },
    { key: 'act', title: 'ดำเนินการ', detail: projects === null ? 'รอเตรียมตาราง Action Plan' : `${projStats.total} โครงการ ปีงบ ${fy}`, state: projStats.total ? (projStats.done === projStats.total ? 'done' : 'doing') : 'todo', href: '/dashboard/nso-strategy/action-plan' },
    { key: 'monitor', title: 'ติดตามผล', detail: allPerf.withData ? `KPI มีผล ${allPerf.withData} ตัว ผ่าน ${allPerf.passed}` : 'ยังไม่มีผล KPI ปีนี้', state: allPerf.withData ? 'doing' : 'todo', href: '/dashboard/nursing-dashboard/strategic' },
    { key: 'review', title: 'ทบทวนและปรับแผน', detail: 'ประชุมทบทวนรายไตรมาส / สิ้นปี', state: 'todo' },
  ];
  const STEP_CLS = { done: 'border-emerald-300 bg-emerald-50 text-emerald-900', doing: 'border-amber-300 bg-amber-50 text-amber-900', todo: 'border-gray-200 bg-white text-gray-500' };
  const STEP_DOT = { done: 'bg-emerald-600 text-white', doing: 'bg-amber-400 text-amber-950', todo: 'bg-gray-200 text-gray-500' };

  // ประเด็นที่ต้องติดตาม
  const attention = [
    plan?.status !== 'approved' && plan && { tone: 'amber', text: 'แผนยุทธศาสตร์ 2570–2574 ยังเป็นฉบับร่าง — เสนอคณะกรรมการบริหารการพยาบาลเพื่อรับรอง', href: '/dashboard/nso-strategy/plan' },
    swot?.status !== 'approved' && swot && { tone: 'amber', text: 'SWOT/TOWS ยังเป็นฉบับร่าง — ทบทวนด้วยข้อมูลเชิงประจักษ์ก่อนอนุมัติ', href: '/dashboard/nso-strategy/swot' },
    projStats.late > 0 && { tone: 'rose', text: `โครงการเกินกำหนด ${projStats.late} โครงการ`, href: '/dashboard/nso-strategy/action-plan' },
    projects !== undefined && projects !== null && !projStats.total && { tone: 'gray', text: `ยังไม่มีโครงการใน Action Plan ปีงบ ${fy}`, href: '/dashboard/nso-strategy/action-plan' },
    projects === null && { tone: 'gray', text: 'ยังไม่ได้เตรียมตาราง Action Plan (รัน supabase/nso_action_plans.sql)', href: '/dashboard/nso-strategy/action-plan' },
    dictStats && dictStats.planComplete < dictStats.planTotal && { tone: 'amber', text: `KPI ตามแผนยังกรอก Dictionary ไม่ครบ ${dictStats.planTotal - dictStats.planComplete} ตัว (นิยาม สูตร แหล่งข้อมูล ผู้รับผิดชอบ)`, href: '/dashboard/nso-strategy/kpi' },
    ...perf.filter((s) => s.score !== null && s.score < 60).map((s) => ({ tone: 'rose', text: `ยุทธศาสตร์ที่ ${s.no} ${s.name}: KPI ผ่านเป้าเพียง ${s.score}% (${s.passed}/${s.withData})`, href: '/dashboard/nursing-dashboard/strategic' })),
  ].filter(Boolean) as { tone: 'amber' | 'rose' | 'gray'; text: string; href: string }[];
  const TONE = { amber: 'border-amber-200 bg-amber-50 text-amber-900', rose: 'border-rose-200 bg-rose-50 text-rose-800', gray: 'border-gray-200 bg-gray-50 text-gray-700' };

  // กำหนดการรายงาน (ร่าง) ตามไตรมาสปีงบประมาณ
  const ce = fy - 543;
  const schedule = [
    { when: `15 ม.ค. ${String(fy).slice(-2)}`, what: 'ส่งผล KPI ไตรมาส 1 (ต.ค.–ธ.ค.)', date: `${ce}-01-15` },
    { when: `15 เม.ย. ${String(fy).slice(-2)}`, what: 'ส่งผล KPI ไตรมาส 2 + ทบทวนครึ่งปี', date: `${ce}-04-15` },
    { when: `15 ก.ค. ${String(fy).slice(-2)}`, what: 'ส่งผล KPI ไตรมาส 3', date: `${ce}-07-15` },
    { when: `15 ต.ค. ${String(fy).slice(-2)}`, what: 'ส่งผล KPI ไตรมาส 4 / ผลทั้งปี', date: `${ce}-10-15` },
    { when: `พ.ย. ${String(fy).slice(-2)}`, what: 'ประชุมทบทวนแผนประจำปี และปรับแผนปีถัดไป', date: `${ce}-11-30` },
  ];
  const nextIndex = schedule.findIndex((s) => s.date >= today());

  const modules = [
    { href: '/dashboard/nso-strategy/swot', title: 'SWOT / TOWS', icon: '🧭', status: swot?.status, lines: swot?.content ? [`S ${swot.content.items.filter((i) => i.kind === 'S').length} · W ${swot.content.items.filter((i) => i.kind === 'W').length} · O ${swot.content.items.filter((i) => i.kind === 'O').length} · T ${swot.content.items.filter((i) => i.kind === 'T').length}`, `กลยุทธ์ TOWS ${swot.content.tows.length} ข้อ · ประเด็นยุทธศาสตร์ ${swot.content.issues.length}`] : ['…'] },
    { href: '/dashboard/nso-strategy/plan', title: 'แผนยุทธศาสตร์', icon: '📘', status: plan?.status, lines: p ? [`5 ยุทธศาสตร์ · ${p.strategies.reduce((t, s) => t + s.subs.length, 0)} กลยุทธ์`, `${p.strategies.reduce((t, s) => t + s.subs.reduce((n, u) => n + u.kpis.length, 0), 0)} ตัวชี้วัด`] : ['…'] },
    { href: '/dashboard/nso-strategy/strategy-map', title: 'Strategy Map', icon: '🗺️', status: map ? 'draft' : undefined, lines: map?.content ? [`เส้นเหตุ–ผล ${map.content.links.length} เส้น`, 'Balanced Scorecard 4 มุมมอง'] : ['…'] },
    { href: '/dashboard/nso-strategy/kpi', title: 'KPI Dictionary', icon: '📖', status: dictStats && dictStats.complete === dictStats.total ? 'approved' : 'draft', lines: dictStats ? [`ข้อมูลครบ ${dictStats.complete}/${dictStats.total} ตัว`, `KPI ตามแผน ครบ ${dictStats.planComplete}/${dictStats.planTotal}`] : ['…'] },
    { href: '/dashboard/nso-strategy/action-plan', title: 'Action Plan', icon: '🗂️', status: projStats.total ? 'draft' : undefined, lines: projects === null ? ['รอเตรียมตาราง'] : [`${projStats.total} โครงการ · เสร็จ ${projStats.done}`, `ความคืบหน้าเฉลี่ย ${projStats.progress ?? '—'}${projStats.progress === null ? '' : '%'} · เกินกำหนด ${projStats.late}`] },
    { href: '/dashboard/nso-strategy/monitoring', title: 'บันทึกและรับรองผล', icon: '✅', status: undefined, lines: ['รอข้อมูล'] },
  ];
  const statusBadge = (s?: string) => s === 'approved' ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">รับรองแล้ว</span> : s === 'draft' ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">ร่าง</span> : <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-500">รอข้อมูล</span>;

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/40 via-gray-50 to-amber-50/20 px-4 pb-14 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6 pt-4">
        <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#062a2b] via-[#083334] to-emerald-900 p-6 text-white shadow-xl sm:p-8">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-amber-400/10 blur-2xl" />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-100">แผนยุทธศาสตร์ {p?.period ?? '2570–2574'} · ปีงบประมาณ {fy}</span>
                {plan && <span className={`rounded-full px-3 py-1 text-xs font-bold ${plan.status === 'approved' ? 'bg-emerald-400 text-emerald-950' : 'bg-amber-300 text-amber-950'}`}>{plan.status === 'approved' ? '✓ แผนรับรองแล้ว' : 'แผนฉบับร่าง'}</span>}
              </div>
              <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-4xl">ภาพรวมบริหารยุทธศาสตร์</h1>
              <p className="mt-2 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-emerald-100/80">{p ? `วิสัยทัศน์: ${p.vision.replace(/\n/g, ' · ')}` : 'กำลังโหลด…'}</p>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-4 lg:w-[520px]">
              {[
                { n: allPerf.withData ? `${Math.round((allPerf.passed / allPerf.withData) * 100)}%` : '—', l: `KPI ผ่านเป้า ปีงบ ${fy}`, c: 'text-amber-300' },
                { n: String(projStats.total), l: 'โครงการ', c: 'text-white' },
                { n: projStats.progress === null ? '—' : `${projStats.progress}%`, l: 'ความคืบหน้าเฉลี่ย', c: 'text-sky-300' },
                { n: String(projStats.late), l: 'เกินกำหนด', c: projStats.late ? 'text-rose-300' : 'text-emerald-300' },
              ].map((s) => <div key={s.l} className="rounded-2xl border border-white/10 bg-white/5 px-3 py-3"><div className={`text-2xl font-black ${s.c}`}>{s.n}</div><div className="text-[11px] text-emerald-100/80">{s.l}</div></div>)}
            </div>
          </div>
        </header>

        {/* วงจรบริหารยุทธศาสตร์ */}
        <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-gray-900">วงจรบริหารยุทธศาสตร์ — ตอนนี้อยู่ขั้นไหน</h2>
          <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {steps.map((s, i) => {
              const inner = (<>
                <span className="flex items-center gap-2"><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black ${STEP_DOT[s.state]}`}>{s.state === 'done' ? '✓' : i + 1}</span><span className="text-sm font-bold">{s.title}</span></span>
                <span className="mt-1.5 block text-[11px] leading-snug opacity-80">{s.detail}</span>
              </>);
              return <li key={s.key}>{s.href ? <Link href={s.href} className={`block h-full rounded-2xl border p-3 transition hover:shadow-md ${STEP_CLS[s.state]}`}>{inner}</Link> : <div className={`h-full rounded-2xl border p-3 ${STEP_CLS[s.state]}`}>{inner}</div>}</li>;
            })}
          </ol>
          <p className="mt-3 flex flex-wrap gap-3 text-[11px] text-gray-500"><span>✓ เสร็จแล้ว</span><span className="text-amber-700">● กำลังดำเนินการ</span><span>○ ยังไม่เริ่ม</span></p>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            {/* ผลตามยุทธศาสตร์ */}
            <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-sm font-bold text-gray-900">ผลการดำเนินงานตามยุทธศาสตร์ ปีงบ {fy}</h2><Link href="/dashboard/nursing-dashboard/strategic" className="text-xs font-semibold text-emerald-700 hover:underline">Strategic Dashboard →</Link></div>
              <ul className="mt-4 space-y-3">
                {perf.map((s) => (
                  <li key={s.no} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[auto_minmax(0,1fr)_220px]">
                    <span className={`flex h-9 w-9 items-center justify-center rounded-xl text-sm font-black text-white ${THEME[s.no] ?? 'bg-gray-500'}`}>{s.no}</span>
                    <span className="min-w-0"><span className="block truncate text-sm font-bold text-gray-900">{s.name}</span><span className="block truncate text-xs text-gray-500">{s.title}</span></span>
                    <span className="col-span-2 sm:col-span-1">
                      <span className="flex items-baseline justify-between text-xs"><span className="text-gray-500">KPI ผ่าน {s.passed}/{s.withData} · โครงการ {s.projects}{s.late ? <span className="font-semibold text-rose-600"> (เกิน {s.late})</span> : ''}</span><strong className="text-gray-900">{s.score === null ? '—' : `${s.score}%`}</strong></span>
                      <span className="mt-1 block h-2 overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full ${s.score === null ? 'bg-gray-300' : s.score >= 80 ? 'bg-emerald-500' : s.score >= 60 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${s.score ?? 0}%` }} /></span>
                    </span>
                  </li>
                ))}
                {!perf.length && <li className="text-sm text-gray-400">กำลังโหลด…</li>}
              </ul>
              <p className="mt-3 text-[11px] text-gray-400">นับเฉพาะ KPI ในแผนที่มีข้อมูลในระบบและมีผลปีงบ {fy}</p>
            </section>

            {/* เมนูย่อย */}
            <section>
              <h2 className="mb-3 text-sm font-bold text-gray-900">ส่วนประกอบของการบริหารยุทธศาสตร์</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {modules.map((m) => (
                  <Link key={m.href} href={m.href} className="group rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md">
                    <span className="flex items-start justify-between gap-2"><span className="text-2xl">{m.icon}</span>{statusBadge(m.status)}</span>
                    <span className="mt-2 block font-bold text-gray-900 group-hover:text-emerald-800">{m.title}</span>
                    {m.lines.map((l, i) => <span key={i} className="mt-0.5 block text-xs text-gray-500">{l}</span>)}
                  </Link>
                ))}
              </div>
            </section>
          </div>

          <aside className="space-y-6">
            <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-gray-900">⚠️ ประเด็นที่ต้องติดตาม</h2>
              <ul className="mt-3 space-y-2">
                {attention.length ? attention.map((a, i) => <li key={i}><Link href={a.href} className={`block rounded-xl border px-3 py-2 text-xs leading-snug hover:shadow-sm ${TONE[a.tone]}`}>{a.text}</Link></li>)
                  : <li className="text-xs text-gray-400">{plan === undefined ? 'กำลังโหลด…' : 'ไม่มีประเด็นค้าง'}</li>}
              </ul>
            </section>
            <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-gray-900">📅 กำหนดการสำคัญ ปีงบ {fy} <span className="font-normal text-gray-400">(ร่าง)</span></h2>
              <ol className="mt-3 space-y-2">
                {schedule.map((s, i) => (
                  <li key={s.what} className={`flex gap-3 rounded-xl px-3 py-2 text-xs ${i === nextIndex ? 'bg-emerald-50 ring-1 ring-emerald-200' : ''} ${nextIndex !== -1 && i < nextIndex ? 'opacity-50' : ''}`}>
                    <span className="w-20 shrink-0 font-bold text-emerald-800">{s.when}</span><span className="text-gray-700">{s.what}{i === nextIndex && <span className="ml-1 font-semibold text-emerald-700">· ถัดไป</span>}</span>
                  </li>
                ))}
              </ol>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
