'use client';
import { Fragment, useEffect, useMemo, useState } from 'react';
import BedCompare from '@/components/bed/BedCompare';
import { useCanExport } from '@/lib/roleContext';

type Month = { month: number; value: number | null; recorded: number; expected: number; discharges?: number | null };
type Unit = { id: number; name: string; group: string; months: Month[]; beds: number | null };
const TH = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
// เกณฑ์สีที่ใช้แสดง: > 100% เกินจำนวนเตียง · 80–100% เหมาะสม · < 80% ต่ำ
const tone = (v: number | null) => (v === null ? '' : v > 100 ? 'bg-rose-50 text-rose-700' : v >= 80 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700');
const XL = (v: number | null) => (v === null ? null : v > 100 ? ['FFFDE7E9', 'FFBE123C'] : v >= 80 ? ['FFD1FAE5', 'FF047857'] : ['FFFEF3C7', 'FFB45309']);
const pct = (v: number | null) => (v === null ? '' : `${v.toFixed(1)}%`);

/** อัตราครองเตียง = วันนอน ÷ (เตียง × วันที่มีรายงาน) × 100 · รวมหลายหน่วย = ผลรวมวันนอน ÷ ผลรวม (เตียง × วัน) */
function rate(list: Unit[], i?: number) {
  let days = 0, cap = 0;
  for (const u of list) {
    if (!u.beds) continue;
    for (const m of i === undefined ? u.months : [u.months[i]]) if (m && m.value !== null && m.recorded > 0) { days += m.value; cap += u.beds * m.recorded; }
  }
  return cap ? (days / cap) * 100 : null;
}

/** อัตราหมุนเวียนเตียง = จำนวนจำหน่าย (จำหน่าย + ย้ายออก + เสียชีวิต) ÷ จำนวนเตียง · รวมหลายหน่วย = ผลรวมจำหน่าย ÷ ผลรวมเตียง */
function turnover(list: Unit[], i?: number) {
  let out = 0, beds = 0;
  for (const u of list) {
    if (!u.beds) continue;
    const ms = (i === undefined ? u.months : [u.months[i]]).filter((m) => m && m.discharges !== null && m.discharges !== undefined);
    if (!ms.length) continue;
    out += ms.reduce((t, m) => t + (m.discharges ?? 0), 0); beds += u.beds;
  }
  return beds ? out / beds : null;
}

export default function BedOccupancyPage() {
  const canExport = useCanExport();
  const [tab, setTab] = useState<'occ' | 'turn' | 'cmp'>('occ'); // แท็บ: อัตราครองเตียง / อัตราหมุนเวียนเตียง
  const occ = tab === 'occ';
  const metric = (list: Unit[], i?: number) => (occ ? rate(list, i) : turnover(list, i));
  const fmt = (v: number | null) => (occ ? pct(v) : v === null ? '' : v.toFixed(2));
  const toneOf = (v: number | null) => (occ ? tone(v) : v === null ? '' : 'text-teal-900');
  const [units, setUnits] = useState<Unit[]>([]), [months, setMonths] = useState<number[]>([]);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [q, setQ] = useState('');
  const [canEdit, setCanEdit] = useState(false), [ready, setReady] = useState(true), [saving, setSaving] = useState<number | null>(null);
  useEffect(() => {
    const c = new AbortController();
    fetch('/api/bed-occupancy', { cache: 'no-store', signal: c.signal }).then(async (r) => { const b = await r.json(); if (!r.ok) throw new Error(b.error || 'อ่านข้อมูลไม่สำเร็จ'); setUnits(b.units || []); setMonths(b.months || []); setCanEdit(!!b.canEdit); setReady(b.ready !== false); setError(''); })
      .catch((e) => { if (e.name !== 'AbortError') setError(e.message); }).finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, []);
  const shown = useMemo(() => units.filter((u) => !q.trim() || (u.name + ' ' + u.group).toLowerCase().includes(q.trim().toLowerCase())), [units, q]);
  const groups = useMemo(() => { const m = new Map<string, Unit[]>(); shown.forEach((u) => m.set(u.group, [...(m.get(u.group) || []), u])); return [...m.entries()]; }, [shown]);
  const noBeds = units.filter((u) => !u.beds).length;
  const lastIdx = months.map((_, i) => units.some((u) => (u.months[i]?.recorded ?? 0) > 0)).lastIndexOf(true);

  async function saveBeds(u: Unit, raw: string) {
    const beds = raw.trim() === '' ? null : Number(raw);
    if (beds === u.beds) return;
    if (beds !== null && (!Number.isInteger(beds) || beds <= 0 || beds > 1000)) { alert('จำนวนเตียงต้องเป็นจำนวนเต็ม 1–1000'); return; }
    setSaving(u.id);
    try {
      const r = await fetch('/api/bed-occupancy', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: u.id, beds }) });
      const b = await r.json(); if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
      setUnits((list) => list.map((x) => (x.id === u.id ? { ...x, beds } : x)));
    } catch (e) { alert(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setSaving(null); }
  }

  async function download() {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(occ ? 'อัตราครองเตียง' : 'อัตราหมุนเวียนเตียง');
    const head = ['หน่วยงาน', 'เตียง', ...months.map((m) => `${TH[m]} ${String(m >= 10 ? 2569 : 2570).slice(-2)}`), 'ทั้งปี'];
    ws.columns = [{ width: 32 }, { width: 8 }, ...months.map(() => ({ width: 9 })), { width: 10 }];
    ws.addRow([occ ? 'อัตราครองเตียง ปีงบประมาณ 2570 (วันนอน ÷ (เตียง × วันที่มีรายงาน) × 100)' : 'อัตราหมุนเวียนเตียง ปีงบประมาณ 2570 (จำนวนจำหน่าย + ย้ายออก + เสียชีวิต ÷ จำนวนเตียง) หน่วย: ครั้ง']); ws.mergeCells(1, 1, 1, head.length); ws.getRow(1).font = { bold: true, size: 13 };
    ws.addRow([occ ? 'สี: > 100% เกินจำนวนเตียง (แดง) · 80–100% (เขียว) · < 80% (เหลือง)' : 'ทั้งปี = จำนวนจำหน่ายทั้งปี ÷ จำนวนเตียง']); ws.mergeCells(2, 1, 2, head.length); ws.getRow(2).font = { italic: true, size: 10, color: { argb: 'FF6B7280' } };
    const h = ws.addRow(head); h.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF115E59' } }; c.alignment = { horizontal: 'center' }; });
    const put = (name: string, beds: number | null, vals: (number | null)[], kind: 'unit' | 'group' | 'total') => {
      const row = ws.addRow([kind === 'unit' ? `   ${name}` : name, beds ?? '', ...vals.map((v) => (v === null ? '' : occ ? v / 100 : Math.round(v * 100) / 100))]);
      row.eachCell({ includeEmpty: true }, (c, i) => {
        if (kind !== 'unit') { c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: kind === 'total' ? 'FFCCFBF1' : 'FFF3F4F6' } }; }
        if (i >= 3) { const v = vals[i - 3] ?? null, col = occ ? XL(v) : null; c.numFmt = occ ? '0.0%' : '0.00'; c.alignment = { horizontal: 'right' }; if (col) { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col[0] } }; c.font = { bold: kind !== 'unit', color: { argb: col[1] } }; } }
      });
    };
    const vals = (list: Unit[]) => [...months.map((_, i) => metric(list, i)), metric(list)];
    for (const [g, list] of groups) { put(g, list.reduce((t, u) => t + (u.beds ?? 0), 0) || null, vals(list), 'group'); for (const u of list) put(u.name, u.beds, vals([u]), 'unit'); }
    put('รวมทุกหน่วยงาน', shown.reduce((t, u) => t + (u.beds ?? 0), 0) || null, vals(shown), 'total');
    ws.views = [{ state: 'frozen', ySplit: 3, xSplit: 1 }];
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
    const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = occ ? 'bed_occupancy_2570.xlsx' : 'bed_turnover_2570.xlsx'; document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const cell = (v: number | null, key: string | number, bold = false) => <td key={key} className={`px-2 py-1.5 text-right tabular-nums ${bold ? 'font-bold' : ''} ${toneOf(v)}`}>{fmt(v)}</td>;
  const total = metric(shown);
  return <div className="space-y-4">
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-100 bg-white p-5 shadow-sm">
      <div><h1 className="text-xl font-bold text-emerald-950">การใช้เตียง</h1><div role="tablist" className="mt-2 inline-flex rounded-xl bg-teal-50 p-1 text-sm font-bold">{([['occ', 'อัตราครองเตียง'], ['turn', 'อัตราหมุนเวียนเตียง'], ['cmp', 'เปรียบเทียบและแปลผล']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-lg px-4 py-1.5 ${tab === k ? 'bg-teal-700 text-white shadow' : 'text-teal-800 hover:bg-teal-100'}`}>{l}</button>)}</div>{occ && <p className="mt-2 text-sm text-slate-500">ปีงบประมาณ 2570 • วันนอนผู้ป่วยใน ÷ (จำนวนเตียง × วันที่มีรายงาน) × 100 • วันนอนจากคงพยาบาลเวรบ่าย (VNDR)</p>}</div>
      <div className="flex flex-wrap items-center gap-2"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาหน่วยงาน / กลุ่มงาน" className="w-56 rounded-xl border px-3 py-2 text-sm" />{canExport && <>{tab !== 'cmp' && <button type="button" disabled={loading || !shown.length} onClick={() => void download()} className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">⬇ Excel</button>}</>}</div>
    </section>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {!ready && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">ยังไม่มีตารางจำนวนเตียง — ผู้ดูแลระบบรัน <code>supabase/unit_beds.sql</code> ใน Supabase ก่อน แล้วจึงกรอกจำนวนเตียงได้</p>}
    {ready && !loading && noBeds > 0 && <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">ยังไม่ได้กรอกจำนวนเตียง {noBeds} หน่วยงาน{canEdit ? ' — กรอกในคอลัมน์ "เตียง" แล้วกด Enter หรือคลิกที่อื่นเพื่อบันทึก' : ' (ผู้ดูแลระบบ/หัวหน้าพยาบาลเป็นผู้กรอก)'}</p>}
    {tab === 'cmp' ? (!loading && !error && <BedCompare units={shown} />) : <>
    {!error && <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">{occ ? 'อัตราครองเตียงทั้งปี (ถึงปัจจุบัน)' : 'อัตราหมุนเวียนเตียงทั้งปี (ถึงปัจจุบัน · ครั้ง)'}</p><p className={`text-3xl font-bold ${total === null ? 'text-slate-400' : !occ ? 'text-teal-800' : total > 100 ? 'text-rose-700' : total >= 80 ? 'text-emerald-700' : 'text-amber-700'}`}>{loading ? '…' : total === null ? '—' : fmt(total)}</p></div>
      <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">เดือนล่าสุด {lastIdx >= 0 ? TH[months[lastIdx]] : ''}</p><p className="text-3xl font-bold text-teal-800">{loading ? '…' : lastIdx < 0 ? '—' : fmt(metric(shown, lastIdx)) || '—'}</p></div>
      <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">จำนวนเตียงรวม</p><p className="text-3xl font-bold text-teal-800">{loading ? '…' : shown.reduce((t, u) => t + (u.beds ?? 0), 0).toLocaleString('th-TH')}<span className="ml-1 text-base text-slate-500">เตียง • {shown.length} หน่วยงาน</span></p></div>
    </div>}
    <div className="overflow-x-auto rounded-2xl border bg-white shadow-sm">
      <table className="w-full min-w-[1040px] border-collapse text-sm">
        <thead className="sticky top-0 bg-teal-800 text-white"><tr><th className="px-3 py-2 text-left">หน่วยงาน</th><th className="w-20 px-2 py-2 text-center">เตียง</th>{months.map((m) => <th key={m} className="px-2 py-2 text-right font-semibold">{TH[m]}</th>)}<th className="px-3 py-2 text-right">ทั้งปี</th></tr></thead>
        <tbody>
          {loading && <tr><td colSpan={months.length + 3} className="p-4 text-center text-slate-500">กำลังโหลด…</td></tr>}
          {!loading && !groups.length && <tr><td colSpan={months.length + 3} className="p-4 text-center text-slate-500">ไม่มีข้อมูล</td></tr>}
          {groups.map(([g, list]) => <Fragment key={g}>
            <tr className="bg-teal-50 font-semibold"><td className="px-3 py-1.5 text-teal-900">{g} <span className="font-normal text-teal-700">({list.length} หน่วยงาน)</span></td><td className="px-2 py-1.5 text-center tabular-nums text-teal-900">{list.reduce((t, u) => t + (u.beds ?? 0), 0) || ''}</td>{months.map((_, i) => cell(metric(list, i), i, true))}{cell(metric(list), 'y', true)}</tr>
            {list.map((u) => <tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50">
              <td className="px-3 py-1.5 pl-6">{u.name}</td>
              <td className="px-2 py-1 text-center">{canEdit && ready
                ? <input key={`${u.id}-${u.beds}`} type="number" min={1} max={1000} defaultValue={u.beds ?? ''} disabled={saving === u.id} aria-label={`จำนวนเตียง ${u.name}`}
                    onBlur={(e) => void saveBeds(u, e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                    className={`w-16 rounded-md border px-1.5 py-0.5 text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${u.beds ? 'border-slate-200' : 'border-sky-300 bg-sky-50'}`} />
                : <span className="tabular-nums">{u.beds ?? '—'}</span>}</td>
              {u.months.map((m, i) => cell(u.beds ? metric([u], i) : null, i))}{cell(u.beds ? metric([u]) : null, 'y', true)}
            </tr>)}
          </Fragment>)}
        </tbody>
        {!loading && groups.length > 0 && <tfoot><tr className="bg-teal-800 font-bold text-white"><td className="px-3 py-2">รวมทุกหน่วยงาน</td><td className="px-2 py-2 text-center tabular-nums">{shown.reduce((t, u) => t + (u.beds ?? 0), 0) || ''}</td>{months.map((_, i) => { const v = metric(shown, i); return <td key={i} className="px-2 py-2 text-right tabular-nums">{fmt(v)}</td>; })}<td className="px-3 py-2 text-right tabular-nums">{fmt(total)}</td></tr></tfoot>}
      </table>
    </div>
    {occ ? <p className="text-xs text-slate-500">สี: <span className="rounded bg-rose-50 px-1.5 text-rose-700">&gt; 100%</span> เกินจำนวนเตียง • <span className="rounded bg-emerald-50 px-1.5 text-emerald-700">80–100%</span> • <span className="rounded bg-amber-50 px-1.5 text-amber-700">&lt; 80%</span> • คิดเฉพาะวันที่หน่วยงานส่งรายงานเวรบ่าย • หน่วยงานที่ยังไม่มีจำนวนเตียงไม่นำมาคิด</p> : <p className="text-xs text-slate-500">อัตราหมุนเวียนเตียง = จำนวนครั้งที่เตียงหนึ่งเตียงรับผู้ป่วยในช่วงเวลานั้น • รายเดือน = จำหน่ายในเดือน ÷ เตียง • ทั้งปี = จำหน่ายรวม ÷ เตียง • อ่านคู่กับอัตราครองเตียง: ครองเตียงสูง + หมุนเวียนต่ำ = ผู้ป่วยนอนนาน • หน่วยงานที่ยังไม่มีจำนวนเตียงไม่นำมาคิด</p>}
    </>}
  </div>;
}
