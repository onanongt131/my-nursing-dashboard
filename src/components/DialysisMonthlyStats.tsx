'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { dialysisFields, dialysisMetrics, type DialysisCounts } from '@/lib/dialysisStats';

type Row = DialysisCounts & { date: string };
type Month = { dates: string[]; workdays?: string[]; offDays?: Record<string, string>; rows: Row[]; editable: boolean; canEditExisting?: boolean };
type Draft = Partial<Record<keyof DialysisCounts, string>>;
const format = (value: number | null, decimals: number) => value === null ? '—' : value.toFixed(decimals);
const bangkokToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
const WORKLOAD = ['hd', 'dlc', 'perm_cath', 'opd', 'consults'] as const;
const LABEL = Object.fromEntries(dialysisFields) as Record<keyof DialysisCounts, string>;
const weekday = (date: string) => new Date(date + 'T00:00:00').toLocaleDateString('th-TH', { weekday: 'short' });
/** NP: 90–110 = เหมาะสม (เขียว) · ต่ำกว่า = เหลือง · สูงกว่า = แดง */
function npBadge(np: number | null) {
  if (np === null) return <span className="text-slate-300">—</span>;
  const cls = np > 110 ? 'bg-rose-100 text-rose-700' : np < 90 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800';
  return <span className={'inline-block min-w-[52px] rounded-full px-2 py-0.5 text-xs font-bold ' + cls}>{np.toFixed(1)}</span>;
}
const thDay = (date: string) => new Date(date + 'T00:00:00').toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' });

/**
 * สถิติไตเทียมรายเดือน
 * - ลงข้อมูลผ่านหน้าต่าง "บันทึกสถิติรายวัน" (ปุ่มบนหน้าหน่วยงาน หรือปุ่มในตาราง)
 * - ตารางแสดงผลอย่างเดียว · วันที่บันทึกแล้ว แก้ไขได้เฉพาะหัวหน้าหน่วยงาน (ไอคอนดินสอ)
 * - บันทึกได้ทุกวัน · NP คิดเฉพาะวันราชการ
 */
export default function DialysisMonthlyStats({ departmentId, entryRequest = 0 }: { departmentId: string | number; entryRequest?: number }) {
  const [month, setMonth] = useState(() => bangkokToday().slice(0, 7));
  const [data, setData] = useState<Month | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [entryDate, setEntryDate] = useState<string | null>(null);
  const url = '/api/dialysis-stats?' + new URLSearchParams({ department_id: String(departmentId), month });

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError('');
    fetch(url, { cache: 'no-store', signal: controller.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (!controller.signal.aborted) setData(result);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [url]);

  // ปุ่ม "บันทึกสถิติรายวัน" จากหน้าหน่วยงาน: เปิดหน้าต่างที่วันนี้ (หรือวันแรกที่ยังไม่บันทึกของเดือน)
  useEffect(() => {
    if (!entryRequest) return;
    const today = bangkokToday();
    if (today.slice(0, 7) !== month) setMonth(today.slice(0, 7));
    setEntryDate(today);
  }, [entryRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  const isWorkday = (date: string) => !data?.offDays?.[date] && (data?.workdays ?? data?.dates ?? []).includes(date);
  const workdayRows = data?.rows.filter(row => isWorkday(row.date)) ?? [];
  const totals = workdayRows.filter(row => row.staff > 0).reduce((sum, row) => ({
    hours: sum.hours + dialysisMetrics(row).hours, staff: sum.staff + row.staff,
  }), { hours: 0, staff: 0 });
  const sum = (key: keyof DialysisCounts) => data?.rows.length ? data.rows.reduce((t, row) => t + (Number(row[key]) || 0), 0) : '—';
  const monthPatients = data?.rows.reduce((t, row) => t + row.patients, 0) ?? 0;
  const monthNhppd = monthPatients ? (data?.rows.reduce((t, row) => t + dialysisMetrics(row).hours, 0) ?? 0) / monthPatients : null;
  const nextOpen = data?.dates.find(date => date <= bangkokToday() && !data.rows.some(row => row.date === date)) ?? data?.dates[0];

  return <section className="space-y-3 rounded-xl border bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-bold">สถิติไตเทียมรายเดือน · บันทึกทุกวัน · NP คิดเฉพาะวันราชการ</h2>
      <div className="flex flex-wrap items-center gap-2">
        {data?.editable && <button type="button" onClick={() => setEntryDate(data.dates.includes(bangkokToday()) ? bangkokToday() : nextOpen ?? null)} className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-800">+ บันทึกสถิติรายวัน</button>}
        <label>เลือกเดือน <input type="month" value={month} onChange={event => { if (event.target.value) setMonth(event.target.value); }} className="rounded border px-2 py-1"/></label>
      </div>
    </div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {notice && <p role="status" className="text-emerald-700">{notice}</p>}
    {!data && !error && <p role="status">กำลังโหลดข้อมูล…</p>}
    {data && <><p className="text-sm">NP เดือนนี้ (วันราชการ {workdayRows.filter(row => row.staff > 0).length}/{data.workdays?.length ?? data.dates.length} วันที่บันทึก) {npBadge(totals.staff ? totals.hours / (totals.staff * 7) * 100 : null)} <span className="text-slate-500">· แถวสีเทา = วันหยุด ไม่นำมาคิด NP{data.canEditExisting ? ' · ✏️ แก้ไขข้อมูลที่บันทึกแล้ว' : ''}</span></p>
      <div className="max-w-full overflow-x-auto"><div className="mx-auto w-fit overflow-hidden rounded-xl border border-teal-100"><table className={"table-fixed border-collapse text-sm " + (data.editable ? "w-[920px]" : "w-[864px]")}>
        <colgroup><col className="w-[160px]"/><col className="w-[84px]"/>{WORKLOAD.map(key => <col key={key} className="w-[72px]"/>)}<col className="w-[84px]"/><col className="w-[80px]"/><col className="w-[96px]"/>{data.editable && <col className="w-[56px]"/>}</colgroup>
        <thead className="text-xs">
          <tr className="bg-teal-800 text-white">
            <th rowSpan={2} className="px-3 py-2 text-left font-semibold">วันที่</th>
            <th rowSpan={2} className="px-2 py-2 font-semibold">ผู้ป่วย<br/>เวรเช้า</th>
            <th colSpan={WORKLOAD.length} className="border-x border-teal-700 px-2 py-1.5 font-semibold">ภาระงาน (ราย / ครั้ง)</th>
            <th rowSpan={2} className="px-2 py-2 font-semibold">อัตรากำลัง<br/>(คน)</th>
            <th rowSpan={2} className="bg-teal-900 px-2 py-2 font-semibold">NHPPD</th>
            <th rowSpan={2} className="bg-teal-900 px-2 py-2 font-semibold">NP (%)</th>
            {data.editable && <th rowSpan={2} className="px-2 py-2 font-semibold">แก้ไข</th>}
          </tr>
          <tr className="bg-teal-700 text-teal-50">{WORKLOAD.map(key => <th key={key} className="px-1 py-1.5 font-medium leading-tight">{key === 'consults' ? 'ให้คำปรึกษา' : LABEL[key]}</th>)}</tr>
        </thead>
        <tbody>{data.dates.map((date, index) => {
          const row = data.rows.find(item => item.date === date);
          const metrics = row ? dialysisMetrics(row) : null;
          const off = data.offDays?.[date];
          const cell = (value: number | undefined) => value === undefined ? <span className="text-slate-300">—</span> : value === 0 ? <span className="text-slate-300">0</span> : value;
          return <tr key={date} className={'border-b border-slate-100 text-center tabular-nums ' + (off ? 'bg-slate-100/70 text-slate-500' : index % 2 ? 'bg-teal-50/30' : 'bg-white') + ' hover:bg-amber-50/60'}>
            <th scope="row" className="px-3 py-1.5 text-left font-semibold">
              <span className="flex items-center gap-2"><span className={'inline-flex h-6 w-12 shrink-0 items-center justify-center rounded-md text-[11px] font-bold ' + (off ? 'bg-slate-200 text-slate-500' : 'bg-teal-100 text-teal-800')}>{weekday(date)}</span><span className={off ? '' : 'text-slate-800'}>{date.slice(8)}/{date.slice(5, 7)}/{String(Number(date.slice(0, 4)) + 543).slice(-2)}</span></span>
              {off && !/^วัน(เสาร์|อาทิตย์)$/.test(off) && <span className="mt-0.5 block truncate text-[10px] font-normal text-rose-500" title={off}>{off}</span>}
            </th>
            <td className="px-2 py-1.5 font-semibold text-slate-800">{cell(row?.patients)}</td>
            {WORKLOAD.map(key => <td key={key} className="px-2 py-1.5">{cell(row?.[key])}</td>)}
            <td className="px-2 py-1.5">{cell(row?.staff)}</td>
            <td className="bg-teal-50/60 px-2 py-1.5 font-medium text-teal-900">{format(metrics?.nhppd ?? null, 2)}</td>
            <td className="bg-teal-50/60 px-2 py-1.5">{off ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] text-slate-500">ไม่คิด</span> : npBadge(metrics?.np ?? null)}</td>
            {data.editable && <td className="px-1 py-1">{row
              ? (data.canEditExisting && <button type="button" aria-label={'แก้ไขข้อมูล ' + date} title="แก้ไข" onClick={() => setEntryDate(date)} className="rounded-md p-1.5 text-teal-700 hover:bg-teal-100">
                  <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4"><path d="M13.586 3.586a2 2 0 1 1 2.828 2.828l-.793.793-2.828-2.828.793-.793ZM11.379 5.793 3 14.172V17h2.828l8.38-8.379-2.83-2.828Z"/></svg>
                </button>)
              : <button type="button" aria-label={'บันทึก ' + date} title="บันทึก" onClick={() => setEntryDate(date)} className="rounded-md px-2 text-lg leading-none text-teal-600 hover:bg-teal-100">+</button>}</td>}
          </tr>;
        })}</tbody>
        <tfoot className="text-center tabular-nums">
          <tr className="bg-amber-50 font-semibold text-amber-950">
            <th scope="row" className="px-3 py-2 text-left">รวมทั้งเดือน<span className="block text-[10px] font-normal text-amber-800">บันทึก {data.rows.length}/{data.dates.length} วัน</span></th>
            <td className="px-2 py-2">{sum('patients')}</td>
            {WORKLOAD.map(key => <td key={key} className="px-2 py-2">{sum(key)}</td>)}
            <td className="px-2 py-2">{sum('staff')}</td>
            <td className="px-2 py-2">{format(monthNhppd, 2)}</td>
            <td className="px-2 py-2">{npBadge(totals.staff ? totals.hours / (totals.staff * 7) * 100 : null)}</td>
            {data.editable && <td/>}
          </tr>
        </tfoot>
      </table></div></div>
      <p className="flex flex-wrap gap-3 text-[11px] text-slate-500"><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full bg-emerald-500"/>NP 90–110%</span><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full bg-amber-400"/>ต่ำกว่า 90%</span><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full bg-rose-500"/>สูงกว่า 110%</span><span>· NP รวมทั้งเดือนคิดเฉพาะวันราชการ</span></p></>}
    {data && entryDate && createPortal(
      <EntryDialog url={url} data={data} date={entryDate} onClose={() => setEntryDate(null)}
        onSaved={(row) => { setData(previous => previous && { ...previous, rows: [...previous.rows.filter(item => item.date !== row.date), row] }); setNotice('บันทึกแล้ว ' + row.date); setEntryDate(null); }} />, document.body)}
  </section>;
}

function EntryDialog({ url, data, date: initialDate, onClose, onSaved }: { url: string; data: Month; date: string; onClose: () => void; onSaved: (row: Row) => void }) {
  const [date, setDate] = useState(data.dates.includes(initialDate) ? initialDate : data.dates[0]);
  const existing = data.rows.find(row => row.date === date);
  const fill = (row?: Row): Draft => Object.fromEntries(dialysisFields.map(([key]) => [key, row ? String(row[key]) : ''])) as Draft;
  const [draft, setDraft] = useState<Draft>(() => fill(existing));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setDraft(fill(data.rows.find(row => row.date === date))); setError(''); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [onClose]);

  const locked = !!existing && !data.canEditExisting;
  const off = data.offDays?.[date];
  const complete = dialysisFields.every(([key]) => draft[key] !== '' && draft[key] !== undefined);
  const metrics = complete ? dialysisMetrics(Object.fromEntries(dialysisFields.map(([key]) => [key, Number(draft[key])])) as DialysisCounts) : null;

  async function save() {
    const entries = dialysisFields.map(([key]) => [key, draft[key] === undefined || draft[key] === '' ? NaN : Number(draft[key])] as const);
    if (entries.some(([, value]) => !Number.isSafeInteger(value) || value < 0)) { setError('กรุณากรอกทุกช่องเป็นจำนวนเต็มตั้งแต่ 0'); return; }
    const row = { date, ...Object.fromEntries(entries) } as Row;
    setSaving(true); setError('');
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row) });
      if (!response.ok) throw new Error((await response.json()).error || 'บันทึกไม่สำเร็จ');
      onSaved(row);
    } catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setSaving(false); }
  }

  return <div role="dialog" aria-modal="true" aria-label="บันทึกสถิติไตเทียมรายวัน" onClick={e => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-3">
    <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <header className="flex items-center justify-between bg-teal-700 px-5 py-3 text-white">
        <div><h2 className="font-bold">{existing ? 'แก้ไขสถิติไตเทียมรายวัน' : 'บันทึกสถิติไตเทียมรายวัน'}</h2><p className="text-xs text-teal-100">{thDay(date)}</p></div>
        <button type="button" aria-label="ปิด" onClick={onClose} className="rounded-full px-2 text-2xl leading-none hover:bg-white/10">×</button>
      </header>
      <div className="space-y-4 overflow-y-auto px-5 py-4">
        <label className="block text-sm font-semibold text-slate-700">วันที่
          <input type="date" value={date} min={data.dates[0]} max={data.dates[data.dates.length - 1]} onChange={e => e.target.value && data.dates.includes(e.target.value) && setDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"/>
        </label>
        {off && <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">{off} · บันทึกได้ แต่ไม่นำมาคิด NP</p>}
        {locked && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">วันนี้บันทึกแล้ว แก้ไขได้เฉพาะหัวหน้าหน่วยงาน</p>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {dialysisFields.map(([key, label]) => <label key={key} className="block text-xs font-semibold text-slate-600">{label}
            <input type="number" inputMode="numeric" min="0" step="1" disabled={locked || saving} value={draft[key] ?? ''} onChange={e => setDraft(previous => ({ ...previous, [key]: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-right text-base tabular-nums disabled:bg-slate-50 disabled:text-slate-500"/>
          </label>)}
        </div>
        <div className="flex gap-6 rounded-lg bg-teal-50 px-4 py-2 text-sm"><span>NHPPD <strong>{format(metrics?.nhppd ?? null, 2)}</strong></span><span>NP <strong>{off ? 'ไม่คิด' : format(metrics?.np ?? null, 1) + (metrics?.np != null ? '%' : '')}</strong></span></div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
      <footer className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
        <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">{locked ? 'ปิด' : 'ยกเลิก'}</button>
        {!locked && <button type="button" onClick={() => void save()} disabled={saving || !complete} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'กำลังบันทึก…' : 'บันทึกลงตาราง'}</button>}
      </footer>
    </div>
  </div>;
}
