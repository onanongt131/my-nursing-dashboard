'use client';
import { useEffect, useMemo, useState } from 'react';
import { useCanExport } from '@/lib/roleContext';

export type PressureReview = { conclusion: string; gaps: string[]; factors: string[]; main_gap: string; risk: string; stage: string; sites: string[] };
export type PressureCase = {
  id: string | number; department_id: number | string; department: string; date: string; status: string;
  wound_level?: string | number | null; wound_site?: string | null; diagnosis?: string | null; age?: number | null;
  admission_bs?: number | null; found_bs?: number | null; discharge_status?: string | null; wound_outcome?: string | null;
  review?: PressureReview | null;
};

const COUNTED = ['2', '3', '4'];
const thDate = (d: string) => new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
const avoidLabel = (c: string) => (/Unavoidable|ยาก/.test(c) ? 'Unavoidable' : /Avoidable|หลีกเลี่ยงได้/.test(c) ? 'Avoidable' : '');
export const countedCase = (c: PressureCase) => COUNTED.includes(String(c.wound_level));

/** รายกรณีแผลกดทับระดับ 2–4 (อนุมัติ + รออนุมัติ) ของปีงบประมาณ */
export function usePressureCases(year: number | null) {
  const [state, setState] = useState<{ year: number; items: PressureCase[] } | null>(null);
  useEffect(() => {
    if (year === null) return;
    const c = new AbortController();
    fetch(`/api/safety-cases?kind=pressure&year=${year}`, { cache: 'no-store', signal: c.signal })
      .then(r => r.json().then(b => (r.ok ? b.items : [])))
      .then(items => { if (!c.signal.aborted) setState({ year, items: (items as PressureCase[]).filter(countedCase) }); })
      .catch(() => { if (!c.signal.aborted) setState({ year, items: [] }); });
    return () => c.abort();
  }, [year]);
  return state?.year === year ? state.items : [];
}

/** ข้อความแสดงเมื่อชี้ที่ตัวเลข: รายเคส วันที่ · ระดับ · ตำแหน่ง · ผลวิเคราะห์ */
export function caseTooltip(list: PressureCase[]) {
  return list.slice(0, 15).map(c => {
    const site = c.review?.sites?.length ? c.review.sites.join(', ') : c.wound_site || '';
    const avoid = avoidLabel(c.review?.conclusion || '');
    return `• ${thDate(c.date)} ระดับ ${c.wound_level}${site ? ` · ${site}` : ''}${avoid ? ` · ${avoid}` : ''}${c.status === 'pending' ? ' (รออนุมัติ)' : ''}`;
  }).join('\n') + (list.length > 15 ? `\nและอีก ${list.length - 15} ราย` : '');
}

export function downloadPressureAnalysis(cases: PressureCase[], year: number, scopeLabel = '') {
  const head = ['หน่วยงาน', 'วันที่พบแผล', 'ระดับ', 'ตำแหน่งแผล', 'สถานะ', 'การวินิจฉัย', 'อายุ', 'Braden แรกรับ', 'Braden วันที่พบแผล', 'ความเสี่ยงแรกรับ',
    'สรุปผล (ส่วนที่ 5)', 'ช่องว่างการดูแลที่พบ', 'ปัจจัยเสี่ยงของผู้ป่วย', 'ประเด็นหลัก/ข้อเสนอแนะ', 'ผลแผล', 'การจำหน่าย'];
  const rows = [...cases].sort((a, b) => a.date.localeCompare(b.date)).map(c => [
    c.department, c.date, c.wound_level, c.review?.sites?.length ? c.review.sites.join(', ') : c.wound_site, c.status === 'pending' ? 'รออนุมัติ' : 'อนุมัติแล้ว',
    c.diagnosis, c.age, c.admission_bs, c.found_bs, c.review?.risk, c.review?.conclusion || (c.review ? '' : 'ยังไม่ได้วิเคราะห์'),
    c.review?.gaps.join('\n'), c.review?.factors.join('\n'), c.review?.main_gap, c.wound_outcome, c.discharge_status,
  ]);
  const csv = [[`วิเคราะห์เคสแผลกดทับระดับ 2–4 ปีงบประมาณ ${year}${scopeLabel ? ` (${scopeLabel})` : ''}`], head, ...rows]
    .map(r => r.map(v => { const t = String(v ?? ''); return '"' + (/^\s*[=+@-]/.test(t) ? "'" + t : t).replaceAll('"', '""') + '"'; }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = `pressure-analysis-${year}.csv`; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function tally(values: string[]) {
  const m = new Map<string, number>();
  for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function Bars({ title, rows, total, tone = 'bg-teal-500', empty = 'ไม่มีข้อมูล' }: { title: string; rows: [string, number][]; total: number; tone?: string; empty?: string }) {
  const max = rows[0]?.[1] ?? 1;
  return <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
    <p className="mb-2 text-sm font-bold text-slate-800">{title}</p>
    {!rows.length ? <p className="text-xs text-slate-400">{empty}</p> :
      <ul className="space-y-1.5 text-xs">{rows.slice(0, 6).map(([k, n]) => <li key={k}>
        <div className="flex justify-between gap-2"><span className="min-w-0 text-slate-700">{k}</span><b className="shrink-0 tabular-nums text-slate-900">{n}<span className="ml-1 font-normal text-slate-400">({total ? Math.round((n / total) * 100) : 0}%)</span></b></div>
        <div className="mt-0.5 h-1.5 rounded-full bg-slate-100"><div className={`h-full rounded-full ${tone}`} style={{ width: `${(n / max) * 100}%` }} /></div>
      </li>)}</ul>}
  </div>;
}

/** บทสรุปผู้บริหาร: สรุปข้อมูลจากการวิเคราะห์เคส (ส่วนที่ 1–5) */
export function PressureAnalysisSummary({ cases, year, scopeLabel }: { cases: PressureCase[]; year: number; scopeLabel?: string }) {
  const canExport = useCanExport();
  const s = useMemo(() => {
    const reviewed = cases.filter(c => c.review);
    const avoid = tally(reviewed.map(c => avoidLabel(c.review!.conclusion) || 'ยังสรุปไม่ได้'));
    return {
      reviewed,
      avoid,
      stage: tally(cases.map(c => `ระดับ ${c.wound_level}`)).sort((a, b) => a[0].localeCompare(b[0])),
      sites: tally(cases.flatMap(c => (c.review?.sites?.length ? c.review.sites : String(c.wound_site || '').split(/,\s*/)).map(x => x.trim()).filter(Boolean))),
      gaps: tally(reviewed.flatMap(c => c.review!.gaps.map(g => g.replace(/\s*\(.*\)$/, '')))),
      factors: tally(reviewed.flatMap(c => c.review!.factors.map(g => g.replace(/\s*\(.*\)$/, '')))),
      risk: tally(reviewed.map(c => c.review!.risk ? `เสี่ยง${c.review!.risk}` : '').filter(Boolean)),
    };
  }, [cases]);
  if (!cases.length) return null;
  const avoidable = s.avoid.find(([k]) => k === 'Avoidable')?.[1] ?? 0;
  const topGap = s.gaps[0], topSite = s.sites[0];
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-bold text-slate-800">สรุปจากการวิเคราะห์เคส{scopeLabel ? ` · ${scopeLabel}` : ''} <span className="font-normal text-slate-500">({cases.length} ราย · วิเคราะห์แล้ว {s.reviewed.length} ราย)</span></h3>
      {canExport && <><button type="button" onClick={() => downloadPressureAnalysis(cases, year, scopeLabel)} className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800">Download การวิเคราะห์</button></>}
    </div>
    <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
      {s.reviewed.length > 0 && <li>หลีกเลี่ยงได้ (Avoidable) <b>{avoidable}</b> จาก {s.reviewed.length} รายที่วิเคราะห์ ({Math.round((avoidable / s.reviewed.length) * 100)}%)</li>}
      {topSite && <li>ตำแหน่งที่พบบ่อยที่สุด <b>{topSite[0]}</b> ({topSite[1]} แผล)</li>}
      {topGap && <li>ช่องว่างการดูแลที่พบบ่อยที่สุด <b>{topGap[0]}</b> ({topGap[1]} ราย)</li>}
      {s.factors[0] && <li>ปัจจัยของผู้ป่วยที่พบบ่อย <b>{s.factors[0][0]}</b> ({s.factors[0][1]} ราย)</li>}
      {s.reviewed.length < cases.length && <li className="text-amber-700">ยังไม่ได้วิเคราะห์ {cases.length - s.reviewed.length} ราย</li>}
    </ul>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <Bars title="ระดับแผล" rows={s.stage} total={cases.length} />
      <Bars title="ตำแหน่งแผล" rows={s.sites} total={s.sites.reduce((a, b) => a + b[1], 0)} />
      <Bars title="ผลสรุป (ส่วนที่ 5)" rows={s.avoid} total={s.reviewed.length} tone="bg-amber-500" empty="ยังไม่มีเคสที่วิเคราะห์" />
      <Bars title="ช่องว่างการดูแล (Care gap)" rows={s.gaps} total={s.reviewed.length} tone="bg-rose-500" empty="ไม่พบช่องว่างการดูแล" />
      <Bars title="ปัจจัยเสี่ยงของผู้ป่วย" rows={s.factors} total={s.reviewed.length} tone="bg-indigo-500" />
      <Bars title="ความเสี่ยงแรกรับ (Braden)" rows={s.risk} total={s.reviewed.length} tone="bg-sky-500" />
    </div>
  </section>;
}
