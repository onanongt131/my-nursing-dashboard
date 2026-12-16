'use client';
import {useMemo} from 'react';
import {STATUS, statusOf, type PlanRow, type PlanStatus} from '@/lib/staffingPlan';

export type PlanItem = PlanRow & {icu: boolean; saved: boolean};
export type PlanSummaryData = ReturnType<typeof usePlanSummary>;

// สีคงที่ทุกกราฟ: กรอบที่เสนอ = เขียวเข้ม, มีจริง = ส้มเหลือง
const C_PROPOSED = '#0f5257', C_ACTUAL = '#d99a2b';
export const fmt = (v: number | null | undefined, d = 0) => v === null || v === undefined ? '–' : v.toLocaleString('th-TH', {minimumFractionDigits: d, maximumFractionDigits: d});
const gapText = (gap: number | null, pct: number | null) => gap === null ? '–' : gap > 0 ? `ขาด ${fmt(gap)}` + (pct !== null ? ` (${fmt(pct, 1)}%)` : '') : gap < 0 ? `เกิน ${fmt(-gap)}` : 'พอดี';
const shortGroup = (g: string) => g.replace(/^กลุ่มงานการพยาบาล(ผู้ป่วย)?/, '').trim() || g;

export function usePlanSummary(items: PlanItem[]) {
  return useMemo(() => {
    const complete = items.filter(r => r.proposed !== null && r.actual !== null);
    const add = (f: (r: PlanItem) => number | null, list: PlanItem[] = items) => list.reduce((t, r) => t + (f(r) ?? 0), 0);
    const proposed = add(r => r.proposed, complete), actual = add(r => r.actual, complete);
    const counts = {ok: 0, watch: 0, short: 0, none: 0} as Record<PlanStatus, number>;
    items.forEach(r => counts[r.status]++);
    const groups = new Map<string, {proposed: number; actual: number; units: number}>();
    complete.forEach(r => { const g = groups.get(r.group) ?? {proposed: 0, actual: 0, units: 0}; g.proposed += r.proposed!; g.actual += r.actual!; g.units++; groups.set(r.group, g); });
    const byGroup = [...groups].map(([group, g]) => ({group, ...g, gap: g.proposed - g.actual, pct: g.proposed ? (g.proposed - g.actual) / g.proposed * 100 : 0}))
      .sort((a, b) => b.pct - a.pct);
    return {
      proposed, actual, gap: proposed - actual, pct: proposed ? (proposed - actual) / proposed * 100 : null, complete: complete.length,
      workload: add(r => r.proposed !== null ? r.workload : null), uplift: add(r => r.uplift),
      proposedRn: add(r => r.planRn, complete), proposedAide: add(r => r.planAide, complete),
      actualRn: add(r => r.actualRn, complete), actualAide: add(r => r.actualAide, complete),
      ot: add(r => r.ot_shifts_per_day), issues: items.filter(r => r.issues.length).length, counts, byGroup,
    };
  }, [items]);
}

/** การ์ดสรุป + กราฟรายกลุ่มงาน + จากภาระงานถึงส่วนขาด (ใช้ทั้งหน้าแผนอัตรากำลัง และแท็บใน Workforce Dashboard) */
export default function PlanSummary({summary}: {summary: PlanSummaryData}) {
  const maxBar = Math.max(1, ...summary.byGroup.map(g => Math.max(g.proposed, g.actual)));
  return (
    <>
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card title="กรอบที่เสนอ" value={`${fmt(summary.proposed)} คน`} sub={`RN ${fmt(summary.proposedRn)} • ผู้ช่วย ${fmt(summary.proposedAide)} • ${summary.complete} หน่วยที่ข้อมูลครบ`} accent={C_PROPOSED} />
          <Card title="มีจริง (นับได้)" value={`${fmt(summary.actual)} คน`} sub={`RN ${fmt(summary.actualRn)} • ผู้ช่วย ${fmt(summary.actualAide)}`} accent={C_ACTUAL} />
          <Card title="ส่วนขาด" value={gapText(summary.gap, null)} sub={summary.pct === null ? 'ยังไม่มีข้อมูล' : `${fmt(summary.pct, 1)}% ของกรอบ`} accent={STATUS[statusOf(summary.pct)].color} valueColor={summary.gap > 0 ? STATUS.short.color : undefined} />
          <Card title="สถานะหน่วยงาน" accent="#334155" value={<span><b style={{color: STATUS.ok.color}}>{summary.counts.ok}</b> / <b style={{color: STATUS.watch.color}}>{summary.counts.watch}</b> / <b style={{color: STATUS.short.color}}>{summary.counts.short}</b></span>}
            sub={`เพียงพอ / ต้องติดตาม / ขาดมาก • ข้อมูลไม่ครบ ${summary.counts.none}`} />
        </section>

        <section className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold">กรอบที่เสนอ vs มีจริง รายกลุ่มงาน <span className="font-normal text-slate-500">(เรียงตาม % ขาด มากไปน้อย)</span></h2>
              <Legend />
            </div>
            {summary.byGroup.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">ยังไม่มีหน่วยงานที่กรอกทั้งกรอบที่เสนอและที่มีจริง</p> : (
              <div className="space-y-2">
                {summary.byGroup.map(g => (
                  <div key={g.group} className="grid grid-cols-[minmax(90px,30%)_1fr_auto] items-center gap-2 text-xs">
                    <span className="truncate text-right" title={g.group}>{shortGroup(g.group)}</span>
                    <div className="space-y-0.5">
                      <Bar value={g.proposed} max={maxBar} color={C_PROPOSED} />
                      <Bar value={g.actual} max={maxBar} color={C_ACTUAL} />
                    </div>
                    <span className="w-28 text-right font-semibold" style={{color: STATUS[statusOf(g.pct)].color}}>{gapText(g.gap, Number(g.pct.toFixed(1)))}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold">จากภาระงานถึงส่วนขาด</h2>
            <dl className="space-y-2 text-sm">
              <Step label="ภาระงาน (FTE)" value={fmt(summary.workload, 1)} />
              <Step label="+ ขั้นต่ำ/อัตราส่วน/ปัดเศษ" value={fmt(summary.uplift, 1)} />
              <Step label="= กรอบที่เสนอ" value={fmt(summary.proposed)} color={C_PROPOSED} strong />
              <Step label="− มีจริง" value={fmt(summary.actual)} color={C_ACTUAL} />
              <Step label="= ส่วนขาด" value={fmt(summary.gap)} color={summary.gap > 0 ? STATUS.short.color : STATUS.ok.color} strong />
            </dl>
            <p className="mt-3 text-xs text-slate-500">คิดเฉพาะหน่วยงานที่ข้อมูลครบ {summary.complete} หน่วย • OT ที่ใช้อยู่รวม {fmt(summary.ot, 1)} เวร/วัน</p>
          </div>
        </section>

    </>
  );
}

function Card({title, value, sub, accent, valueColor}: {title: string; value: React.ReactNode; sub: string; accent: string; valueColor?: string}) {
  return (
    <div className="rounded-2xl border border-slate-200 border-t-4 bg-white p-3 shadow-sm" style={{borderTopColor: accent}}>
      <div className="text-xs text-slate-500">{title}</div>
      <div className="mt-1 text-2xl font-bold" style={{color: valueColor}}>{value}</div>
      <div className="mt-0.5 text-xs text-slate-500">{sub}</div>
    </div>
  );
}
function Bar({value, max, color}: {value: number; max: number; color: string}) {
  return <div className="flex items-center gap-1"><div className="h-3 rounded-sm" style={{width: `${Math.max(1, value / max * 100)}%`, background: color}} /><span className="tabular-nums text-slate-600">{fmt(value)}</span></div>;
}
function Legend() {
  return <div className="flex gap-3 text-xs text-slate-600"><span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{background: C_PROPOSED}} />กรอบที่เสนอ</span><span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{background: C_ACTUAL}} />มีจริง</span></div>;
}
function Step({label, value, color, strong}: {label: string; value: string; color?: string; strong?: boolean}) {
  return <div className={`flex justify-between ${strong ? 'border-t pt-2 font-bold' : ''}`}><dt>{label}</dt><dd className="tabular-nums" style={{color}}>{value}</dd></div>;
}

