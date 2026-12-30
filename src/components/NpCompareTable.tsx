'use client';

import React, { useState } from 'react';
import { useCanExport } from '@/lib/roleContext';

// ตารางเปรียบเทียบ Productivity (NP) รายปีงบประมาณ เดือนเดียวกัน · ส่งออก Excel พร้อมสีตามเกณฑ์ 90–110
type Unit = { id: number; name: string; group: string; np: number | null };
type History = { fiscalYear: number; np: Record<string, number> };
type Row = { key: string; name: string; group: boolean; groupName: string; values: (number | null)[] };

const mean = (v: number[]) => (v.length ? Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)) : null);
const tone = (v: number | null) => (v === null ? 'none' : v > 110 ? 'high' : v < 90 ? 'low' : 'ok');
const CELL = { high: 'bg-rose-50 text-rose-700', low: 'bg-amber-50 text-amber-700', ok: 'bg-emerald-50 text-emerald-700', none: 'text-gray-300' } as const;
// สีใน Excel (ARGB) ให้ตรงกับหน้าจอ
const XL = { high: ['FFFDE7E9', 'FFBE123C'], low: ['FFFEF3C7', 'FFB45309'], ok: ['FFD1FAE5', 'FF047857'], none: ['', 'FF9CA3AF'] } as const;

// แนวโน้ม: ความชันเชิงเส้นของปีที่มีข้อมูล (จุด % ต่อปี) · |ชัน| < 2 = คงที่
function slope(vals: (number | null)[]) {
  const pts = vals.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  if (pts.length < 2) return null;
  const mx = pts.reduce((t, p) => t + p[0], 0) / pts.length, my = pts.reduce((t, p) => t + p[1], 0) / pts.length;
  const den = pts.reduce((t, p) => t + (p[0] - mx) ** 2, 0);
  return den ? pts.reduce((t, p) => t + (p[0] - mx) * (p[1] - my), 0) / den : null;
}
const trendLabel = (k: number | null) => (k === null ? '—' : k >= 2 ? '↗ เพิ่มขึ้น' : k <= -2 ? '↘ ลดลง' : '→ คงที่');

/** กราฟเส้นเล็ก: แถบเขียว = ช่วงเป้าหมาย 90–110 · จุดสีตามเกณฑ์ */
function Spark({ vals }: { vals: (number | null)[] }) {
  const nums = vals.filter((v): v is number => v !== null);
  if (nums.length < 2) return <span className="text-xs text-gray-300">—</span>;
  const W = 96, H = 30, P = 4;
  const lo = Math.min(80, ...nums) - 5, hi = Math.max(120, ...nums) + 5;
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, vals.length - 1);
  const y = (v: number) => H - P - ((v - lo) * (H - 2 * P)) / (hi - lo);
  const pts = vals.map((v, i) => (v === null ? null : [x(i), y(v)] as const)).filter((p): p is readonly [number, number] => p !== null);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`แนวโน้ม ${nums.join(', ')}`} className="inline-block">
      <rect x={0} y={y(110)} width={W} height={y(90) - y(110)} className="fill-emerald-100" />
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" className="stroke-slate-500" strokeWidth={1.5} />
      {vals.map((v, i) => v === null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={i === vals.length - 1 ? 3 : 2.2} className={v > 110 ? 'fill-rose-500' : v < 90 ? 'fill-amber-400' : 'fill-emerald-500'} />)}
    </svg>
  );
}

export default function NpCompareTable({ units, history, fiscalNow, monthName, search, mode = 'group' }: { units: Unit[]; history: History[]; fiscalNow: number; monthName: string; search: string; mode?: 'group' | 'unit' }) {
  const canExport = useCanExport();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const years = [...history.map((h) => h.fiscalYear), fiscalNow];
  const valueOf = (u: Unit) => [...history.map((h) => h.np[String(u.id)] ?? null), u.np];
  const q = search.toLowerCase();
  const byGroup = new Map<string, Unit[]>();
  for (const u of units) if (!q || u.name.toLowerCase().includes(q) || u.group.toLowerCase().includes(q)) byGroup.set(u.group, [...(byGroup.get(u.group) ?? []), u]);
  const rows: Row[] = [...byGroup.entries()].sort((a, b) => a[0].localeCompare(b[0], 'th')).flatMap(([g, list]) => {
    const unitRows = [...list].sort((a, b) => a.name.localeCompare(b.name, 'th')).map((u) => ({ key: `u${u.id}`, name: u.name, group: false, groupName: g, values: valueOf(u) }));
    const groupValues = years.map((_, i) => mean(unitRows.map((r) => r.values[i]).filter((v): v is number => v !== null)));
    return [{ key: `g${g}`, name: g, group: true, groupName: g, values: groupValues }, ...unitRows];
  });
  // รายหน่วยงาน: ทุกหน่วยเรียงตามชื่อ · ภาพรวมกลุ่มงาน: แถวกลุ่ม กดเพื่อดูหน่วยงานในกลุ่ม
  const unitOnly = rows.filter((r) => !r.group).sort((a, b) => a.name.localeCompare(b.name, 'th'));
  const shown = mode === 'unit' ? unitOnly : rows.filter((r) => r.group || open.has(r.groupName) || !!q);
  const allOpen = mode === 'group' && rows.filter((r) => r.group).every((r) => open.has(r.groupName));
  const all = years.map((_, i) => mean(rows.filter((r) => !r.group).map((r) => r.values[i]).filter((v): v is number => v !== null)));
  const diff = (vals: (number | null)[]) => { const a = vals[vals.length - 2], b = vals[vals.length - 1]; return a == null || b == null ? null : Number((b - a).toFixed(1)); };

  const exportExcel = async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('เปรียบเทียบ NP');
    const cols = 1 + years.length + 2;
    ws.columns = [{ width: 34 }, ...years.map(() => ({ width: 11 })), { width: 16 }, { width: 14 }];
    ws.addRow([`เปรียบเทียบ Productivity (NP) เดือน${monthName} ปีงบประมาณ ${years[0]}–${fiscalNow}`]);
    ws.mergeCells(1, 1, 1, cols); ws.getRow(1).font = { bold: true, size: 14 };
    ws.addRow(['เกณฑ์: 90–110 = เป้าหมาย (เขียว) · > 110 = สูง (แดง) · < 90 = ต่ำ (เหลือง)']);
    ws.mergeCells(2, 1, 2, cols); ws.getRow(2).font = { italic: true, size: 10, color: { argb: 'FF6B7280' } };
    const head = ws.addRow(['กลุ่มงาน / หน่วยงาน', ...years.map(String), `เปลี่ยนแปลง ${years[years.length - 2] ?? ''}→${fiscalNow}`, 'แนวโน้ม']);
    head.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } }; c.alignment = { horizontal: 'center', vertical: 'middle' }; });
    const border = { style: 'thin' as const, color: { argb: 'FFD1D5DB' } };
    const put = (name: string, values: (number | null)[], kind: 'group' | 'unit' | 'total') => {
      const d = diff(values);
      const row = ws.addRow([kind === 'unit' ? `   ${name}` : name, ...values.map((v) => (v === null ? '—' : v / 100)), d === null ? '—' : `${d > 0 ? '▲' : d < 0 ? '▼' : '='}${Math.abs(d)}`, trendLabel(slope(values))]);
      row.eachCell((c, i) => {
        c.border = { top: border, bottom: border, left: border, right: border };
        if (kind !== 'unit') { c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: kind === 'total' ? 'FFE0E7FF' : 'FFF3F4F6' } }; }
        if (i >= 2 && i <= years.length + 1) {
          const v = values[i - 2], [bg, fg] = XL[tone(v)];
          c.alignment = { horizontal: 'right' }; if (v !== null) c.numFmt = '0.00%';
          c.font = { bold: kind !== 'unit', color: { argb: fg } };
          if (bg) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        }
        if (i === cols) { const k = slope(values); c.alignment = { horizontal: 'center' }; c.font = { bold: kind !== 'unit', color: { argb: k === null ? 'FF9CA3AF' : k >= 2 ? 'FFBE123C' : k <= -2 ? 'FF0369A1' : 'FF6B7280' } }; }
        if (i === cols - 1) { c.alignment = { horizontal: 'center' }; c.font = { bold: kind !== 'unit', color: { argb: d === null ? 'FF9CA3AF' : d > 0 ? 'FFBE123C' : d < 0 ? 'FF0369A1' : 'FF6B7280' } }; }
      });
    };
    if (mode === 'unit') for (const r of unitOnly) put(`${r.name} (${r.groupName})`, r.values, 'unit');
    else for (const r of rows) put(r.name, r.values, r.group ? 'group' : 'unit');
    put('รวมทุกหน่วยงาน (ค่าเฉลี่ย)', all, 'total');
    ws.views = [{ state: 'frozen', ySplit: 3, xSplit: 1 }];
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = `NP_compare_${years[0]}-${fiscalNow}${mode === "unit" ? "_units" : ""}.xlsx`; document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const cell = (v: number | null, bold: boolean) => <td className={`px-3 py-2 text-right tabular-nums ${bold ? 'font-bold' : 'font-semibold'} ${CELL[tone(v)]}`}>{v === null ? '—' : `${v}%`}</td>;
  const diffCell = (vals: (number | null)[], bold: boolean) => { const d = diff(vals); return <td className={`px-3 py-2 text-center text-xs ${bold ? 'font-bold' : ''} ${d === null ? 'text-gray-300' : d > 0 ? 'text-rose-600' : d < 0 ? 'text-sky-700' : 'text-gray-500'}`}>{d === null ? '—' : `${d > 0 ? '▲' : d < 0 ? '▼' : '='}${Math.abs(d)}`}</td>; };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-500">NP เดือน{monthName} ของปีงบประมาณ {years[0]}–{fiscalNow} · ค่ากลุ่ม = ค่าเฉลี่ยของหน่วยงานที่มีข้อมูล · ปีก่อนจากข้อมูลรายเดือนเดิม</p>
        <span className="flex items-center gap-2">
        {mode === 'group' && rows.length > 0 && <button type="button" onClick={() => setOpen(allOpen ? new Set() : new Set(rows.filter((r) => r.group).map((r) => r.groupName)))} className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50">{allOpen ? 'ย่อทั้งหมด' : 'ขยายทั้งหมด'}</button>}
        {canExport && <><button type="button" onClick={exportExcel} disabled={!rows.length} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">⬇ Excel</button></>}
        </span>
      </div>
      <div className="max-h-[640px] overflow-auto rounded-xl border border-gray-100">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-emerald-800 text-xs text-white">
            <tr>
              <th className="px-3 py-2 text-left font-bold">กลุ่มงาน / หน่วยงาน</th>
              {years.map((y) => <th key={y} className="w-24 px-3 py-2 text-right font-bold">{y}</th>)}
              <th className="w-28 px-3 py-2 text-center font-bold">เปลี่ยนแปลง {years[years.length - 2]}→{fiscalNow}</th>
              <th className="w-32 px-3 py-2 text-center font-bold">Trend {years[0]}–{fiscalNow}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.length === 0 && <tr><td colSpan={years.length + 3} className="py-8 text-center text-xs text-gray-400">ไม่พบข้อมูล</td></tr>}
            {shown.map((r) => (
              <tr key={r.key} className={r.group ? 'cursor-pointer bg-gray-50 hover:bg-emerald-50/50' : 'bg-white'} onClick={r.group ? () => setOpen((p) => { const n = new Set(p); if (n.has(r.groupName)) n.delete(r.groupName); else n.add(r.groupName); return n; }) : undefined}>
                <td className={`px-3 py-2 ${r.group ? 'font-bold text-gray-900' : mode === 'unit' ? 'text-gray-800' : 'pl-8 text-gray-700'}`}>
                  {r.group ? <button type="button" aria-expanded={open.has(r.groupName) || !!q} className="text-left">{open.has(r.groupName) || q ? '▾' : '▸'} {r.name} <span className="text-[11px] font-normal text-gray-400">({rows.filter((x) => !x.group && x.groupName === r.groupName).length} หน่วยงาน)</span></button>
                    : <>{r.name}{mode === 'unit' && <span className="block text-[10px] text-gray-400">{r.groupName}</span>}</>}
                </td>
                {r.values.map((v, i) => <React.Fragment key={i}>{cell(v, r.group)}</React.Fragment>)}
                {diffCell(r.values, r.group)}
                <td className="px-3 py-1 text-center"><Spark vals={r.values} /><span className="block text-[10px] text-gray-500">{trendLabel(slope(r.values))}</span></td>
              </tr>
            ))}
            {rows.length > 0 && <tr className="bg-indigo-50">
              <td className="px-3 py-2 font-bold text-indigo-900">รวมทุกหน่วยงาน (ค่าเฉลี่ย)</td>
              {all.map((v, i) => <React.Fragment key={i}>{cell(v, true)}</React.Fragment>)}
              {diffCell(all, true)}
              <td className="px-3 py-1 text-center"><Spark vals={all} /><span className="block text-[10px] font-semibold text-indigo-800">{trendLabel(slope(all))}</span></td>
            </tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
