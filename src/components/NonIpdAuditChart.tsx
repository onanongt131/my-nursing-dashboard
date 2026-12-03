'use client';
import { useMemo, useState } from 'react';
import { ReportStatusIcon, ReportValue, MonthlyTableViewport } from '@/components/MonthlyReportStatus';
import ReportMonthHeading from '@/components/ReportMonthHeading';
import { AUDIT_FORM_NAME, NON_IPD_ORDER, type UnitAuditFormType } from '@/lib/auditFormType';
import { reportPercent } from '@/lib/audits/report';
import { specialSectionTitles, type SpecialAuditMonth } from '@/lib/audits/specialReport';

type Form = Exclude<UnitAuditFormType, 'ipd'>;
export type NonIpdData = {
  departments: Record<string, any>[];
  items: SpecialAuditMonth[];
  historical: Record<string, any>[];
};
type Cell = { pct: number; score?: number; max?: number; charts?: number; pending?: number; sections?: SpecialAuditMonth['sections']; old?: Record<string, any> };

const MONTHS = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const LABEL: Record<number, string> = { 10: 'ต.ค.', 11: 'พ.ย.', 12: 'ธ.ค.', 1: 'ม.ค.', 2: 'ก.พ.', 3: 'มี.ค.', 4: 'เม.ย.', 5: 'พ.ค.', 6: 'มิ.ย.', 7: 'ก.ค.', 8: 'ส.ค.', 9: 'ก.ย.' };
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const name = (d: Record<string, any>) => String(d.Department ?? d.name ?? d.department_name ?? `หน่วยงาน ${d.id}`);
const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : null);
const tone = (v: number | null) => (v === null ? 'text-slate-400' : v < 90 ? 'text-red-600' : 'text-teal-800');

/** Audit Chart หน่วยงานนอก IPD: คะแนนจากแบบประเมินเฉพาะหน่วยงาน (คะแนนที่ได้ ÷ คะแนนเต็มของข้อที่ไม่ใช่ NA) */
export default function NonIpdAuditChart({ data, year }: { data: NonIpdData; year: string }) {
  const [detail, setDetail] = useState<{ unit: string; form: Form; month: number; cell: Cell } | null>(null);

  const rows = useMemo(() => {
    const y = Number(year);
    return [...data.departments]
      .sort((a, b) => NON_IPD_ORDER.indexOf(a.audit_form_type) - NON_IPD_ORDER.indexOf(b.audit_form_type) || name(a).localeCompare(name(b), 'th'))
      .map(d => {
        const id = Number(d.id), form = d.audit_form_type as Form, cells: Record<number, Cell> = {};
        let n = 0, dd = 0, pending = 0;
        for (const r of data.historical.filter(r => Number(r.department_id) === id && Number(r.fiscal_year) === y)) {
          const s = num(r.a) + num(r.p) + num(r.i) + num(r.e), t = num(r.total_apie);
          const p = t ? (s / t) * 100 : null;
          if (p === null) continue;
          cells[Number(r.month)] = { pct: p, old: r }; n += s; dd += t;
        }
        for (const r of data.items.filter(r => r.department_id === id && r.fiscal_year === y)) {
          const prev = cells[r.month];
          if (prev?.old) { n -= num(prev.old.a) + num(prev.old.p) + num(prev.old.i) + num(prev.old.e); dd -= num(prev.old.total_apie); }
          const base = prev && !prev.old ? prev : { pct: 0, score: 0, max: 0, charts: 0, pending: 0, sections: {} as SpecialAuditMonth['sections'] };
          base.score! += r.score; base.max! += r.max; base.charts! += r.charts; base.pending! += r.pending;
          for (const [k, v] of Object.entries(r.sections)) { const s = (base.sections![k] ||= { score: 0, max: 0 }); s.score += v.score; s.max += v.max; }
          base.pct = (base.score! / base.max!) * 100;
          cells[r.month] = base; n += r.score; dd += r.max; pending += r.pending;
        }
        return { id, unit: name(d), form, cells, annual: pct(n, dd), pending };
      });
  }, [data, year]);

  const overall = useMemo(() => {
    const v = rows.map(r => r.annual).filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }, [rows]);

  function download() {
    const head = ['หน่วยงาน', 'แบบประเมิน', ...MONTHS.map(m => LABEL[m]), 'ทั้งปี'];
    const body = rows.map(r => [r.unit, AUDIT_FORM_NAME[r.form], ...MONTHS.map(m => r.cells[m]?.pct.toFixed(1) ?? ''), r.annual?.toFixed(1) ?? '']);
    const csv = [['Audit Chart นอก IPD', 'ปีงบประมาณ', year], head, ...body]
      .map(row => row.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `Audit-Chart-นอกIPD-${year}.csv`; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className="space-y-3">
    <section aria-label="สรุปคะแนนหน่วยงานนอก IPD" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
      {rows.map(r => <div key={r.id} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <p className="truncate text-xs font-semibold text-slate-600" title={r.unit}>{r.unit}</p>
        <p className={`mt-1 text-2xl font-extrabold tabular-nums ${tone(r.annual)}`}>{r.annual === null ? '—' : r.annual.toFixed(2)}<span className="ml-1 text-sm font-medium text-slate-400">{r.annual === null ? '' : '%'}</span></p>
      </div>)}
      <div className="col-span-2 flex flex-col justify-center rounded-2xl bg-teal-800 px-4 py-3 text-white shadow-sm md:col-span-1">
        <p className="text-xs font-semibold text-teal-100">คะแนนเฉลี่ยนอก IPD</p>
        <p className="mt-1 text-2xl font-extrabold tabular-nums">{overall === null ? '—' : overall.toFixed(2)}<span className="ml-1 text-base text-teal-200">{overall === null ? '' : '%'}</span></p>
      </div>
    </section>

    <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4">
        <div className="flex flex-wrap items-baseline gap-x-3"><h2 className="text-sm font-bold text-slate-800">ผลการประเมินหน่วยงานนอก IPD</h2><p className="text-xs text-slate-400">{rows.length} หน่วยงาน · แบบประเมินเฉพาะหน่วยงาน · คะแนนร้อยละ (ไม่นับข้อ NA)</p></div>
        <div className="flex items-center gap-4 text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" />ตั้งแต่ 90%</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-500" />ต่ำกว่า 90%</span>
          <button type="button" onClick={download} disabled={!rows.length} className="h-8 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50">Download</button>
        </div>
      </div>
      <MonthlyTableViewport label="ตาราง Audit Chart นอก IPD">
        <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-20 bg-slate-50 font-semibold text-slate-600">
            <tr>
              <th className="sticky left-0 z-10 w-[18%] border-r border-gray-100 bg-slate-50 px-4 py-1.5 text-left">หน่วยงาน</th>
              {MONTHS.map(m => <ReportMonthHeading key={m} month={String(m)} className="!px-0.5" />)}
              <th className="w-[8%] bg-teal-100 px-1 py-1.5 text-right text-xs text-teal-950">ทั้งปี</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 bg-white">
            {rows.map(r => <tr key={r.id} className="group hover:bg-teal-50/30">
              <td className="sticky left-0 z-10 border-r border-gray-100 bg-white px-4 py-1.5 group-hover:bg-teal-50">
                <p className="truncate font-medium text-slate-900" title={r.unit}>{r.unit}</p>
                <p className="text-[11px] text-slate-400">แบบ{AUDIT_FORM_NAME[r.form]}</p>
              </td>
              {MONTHS.map(m => {
                const c = r.cells[m];
                return <td key={m} className="border-r border-gray-100 px-0.5 py-1.5 text-right">
                  {c ? <ReportValue align="compact" warning={!!c.pending && <ReportStatusIcon status="pending" />}>
                    <button type="button" onClick={() => setDetail({ unit: r.unit, form: r.form, month: m, cell: c })}
                      title={c.charts ? `${c.charts} แฟ้ม · คลิกดูรายละเอียด` : 'คลิกดูรายละเอียด'}
                      className={`inline-block rounded-lg px-0.5 py-0.5 text-xs font-semibold tabular-nums transition-transform hover:scale-105 ${c.pct < 90 ? 'border border-red-200 bg-red-50 text-red-600' : 'border border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
                      {c.pct.toFixed(1)}
                    </button>
                  </ReportValue> : <ReportStatusIcon status="waiting" />}
                </td>;
              })}
              <td className="bg-teal-50/70 px-1 py-1.5 text-right">
                <span className={`text-xs font-extrabold tabular-nums ${tone(r.annual)}`}>
                  {r.annual === null ? '—' : <ReportValue align="compact" warning={r.pending > 0 && <ReportStatusIcon status="pending" />}>{r.annual.toFixed(1)}</ReportValue>}
                </span>
              </td>
            </tr>)}
            {!rows.length && <tr><td colSpan={MONTHS.length + 2} className="py-8 text-center text-gray-400">ไม่พบหน่วยงานนอก IPD</td></tr>}
          </tbody>
        </table>
      </MonthlyTableViewport>
    </section>

    {detail && <div role="dialog" aria-modal="true" aria-label="รายละเอียดคะแนน" className="fixed inset-0 z-[9999] grid place-items-center bg-black/50 p-4" onClick={() => setDetail(null)}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div><h3 className="font-bold text-slate-900">{detail.unit}</h3><p className="text-sm text-slate-500">{LABEL[detail.month]} · ปีงบประมาณ {year}{detail.cell.charts ? ` · ${detail.cell.charts} แฟ้ม` : ''}{detail.cell.pending ? ` (รออนุมัติ ${detail.cell.pending})` : ''}</p></div>
          <button type="button" onClick={() => setDetail(null)} className="rounded-lg px-2 text-xl leading-none text-slate-400 hover:bg-slate-100" aria-label="ปิด">×</button>
        </div>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-slate-100">
            {detail.cell.old
              ? (['a', 'p', 'i', 'e'] as const).map(k => { const v = reportPercent([detail.cell.old!], k); return <tr key={k}><td className="py-1.5 font-semibold uppercase">{k}</td><td className={`py-1.5 text-right font-semibold tabular-nums ${tone(v)}`}>{v?.toFixed(1) ?? '—'}%</td></tr>; })
              : Object.entries(detail.cell.sections || {}).sort(([a], [b]) => Number(a) - Number(b)).map(([k, s]) => {
                const p = pct(s.score, s.max);
                return <tr key={k}><td className="py-1.5 pr-3">ส่วนที่ {k} {specialSectionTitles(detail.form)[k] || ''}</td><td className={`whitespace-nowrap py-1.5 text-right font-semibold tabular-nums ${tone(p)}`}>{p?.toFixed(1) ?? '—'}%<span className="ml-1 text-xs font-normal text-slate-400">({s.score}/{s.max})</span></td></tr>;
              })}
          </tbody>
          <tfoot><tr className="border-t-2 border-slate-200 font-bold"><td className="py-2">รวม</td><td className={`py-2 text-right tabular-nums ${tone(detail.cell.pct)}`}>{detail.cell.pct.toFixed(1)}%{detail.cell.max ? <span className="ml-1 text-xs font-normal text-slate-400">({detail.cell.score}/{detail.cell.max})</span> : null}</td></tr></tfoot>
        </table>
      </div>
    </div>}
  </div>;
}
