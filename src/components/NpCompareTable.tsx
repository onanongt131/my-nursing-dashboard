'use client';

import React from 'react';

// ตารางเปรียบเทียบ Productivity (NP) รายปีงบประมาณ เดือนเดียวกัน · ส่งออก Excel พร้อมสีตามเกณฑ์ 90–110
type Unit = { id: number; name: string; group: string; np: number | null };
type History = { fiscalYear: number; np: Record<string, number> };
type Row = { key: string; name: string; group: boolean; values: (number | null)[] };

const mean = (v: number[]) => (v.length ? Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)) : null);
const tone = (v: number | null) => (v === null ? 'none' : v > 110 ? 'high' : v < 90 ? 'low' : 'ok');
const CELL = { high: 'bg-rose-50 text-rose-700', low: 'bg-amber-50 text-amber-700', ok: 'bg-emerald-50 text-emerald-700', none: 'text-gray-300' } as const;
// สีใน Excel (ARGB) ให้ตรงกับหน้าจอ
const XL = { high: ['FFFDE7E9', 'FFBE123C'], low: ['FFFEF3C7', 'FFB45309'], ok: ['FFD1FAE5', 'FF047857'], none: ['', 'FF9CA3AF'] } as const;

export default function NpCompareTable({ units, history, fiscalNow, monthName, search }: { units: Unit[]; history: History[]; fiscalNow: number; monthName: string; search: string }) {
  const years = [...history.map((h) => h.fiscalYear), fiscalNow];
  const valueOf = (u: Unit) => [...history.map((h) => h.np[String(u.id)] ?? null), u.np];
  const q = search.toLowerCase();
  const byGroup = new Map<string, Unit[]>();
  for (const u of units) if (!q || u.name.toLowerCase().includes(q) || u.group.toLowerCase().includes(q)) byGroup.set(u.group, [...(byGroup.get(u.group) ?? []), u]);
  const rows: Row[] = [...byGroup.entries()].sort((a, b) => a[0].localeCompare(b[0], 'th')).flatMap(([g, list]) => {
    const unitRows = [...list].sort((a, b) => a.name.localeCompare(b.name, 'th')).map((u) => ({ key: `u${u.id}`, name: u.name, group: false, values: valueOf(u) }));
    const groupValues = years.map((_, i) => mean(unitRows.map((r) => r.values[i]).filter((v): v is number => v !== null)));
    return [{ key: `g${g}`, name: g, group: true, values: groupValues }, ...unitRows];
  });
  const all = years.map((_, i) => mean(rows.filter((r) => !r.group).map((r) => r.values[i]).filter((v): v is number => v !== null)));
  const diff = (vals: (number | null)[]) => { const a = vals[vals.length - 2], b = vals[vals.length - 1]; return a == null || b == null ? null : Number((b - a).toFixed(1)); };

  const exportExcel = async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('เปรียบเทียบ NP');
    const cols = 1 + years.length + 1;
    ws.columns = [{ width: 34 }, ...years.map(() => ({ width: 11 })), { width: 16 }];
    ws.addRow([`เปรียบเทียบ Productivity (NP) เดือน${monthName} ปีงบประมาณ ${years[0]}–${fiscalNow}`]);
    ws.mergeCells(1, 1, 1, cols); ws.getRow(1).font = { bold: true, size: 14 };
    ws.addRow(['เกณฑ์: 90–110 = เป้าหมาย (เขียว) · > 110 = สูง (แดง) · < 90 = ต่ำ (เหลือง)']);
    ws.mergeCells(2, 1, 2, cols); ws.getRow(2).font = { italic: true, size: 10, color: { argb: 'FF6B7280' } };
    const head = ws.addRow(['กลุ่มงาน / หน่วยงาน', ...years.map(String), `เปลี่ยนแปลง ${years[years.length - 2] ?? ''}→${fiscalNow}`]);
    head.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } }; c.alignment = { horizontal: 'center', vertical: 'middle' }; });
    const border = { style: 'thin' as const, color: { argb: 'FFD1D5DB' } };
    const put = (name: string, values: (number | null)[], kind: 'group' | 'unit' | 'total') => {
      const d = diff(values);
      const row = ws.addRow([kind === 'unit' ? `   ${name}` : name, ...values.map((v) => (v === null ? '—' : v / 100)), d === null ? '—' : `${d > 0 ? '▲' : d < 0 ? '▼' : '='}${Math.abs(d)}`]);
      row.eachCell((c, i) => {
        c.border = { top: border, bottom: border, left: border, right: border };
        if (kind !== 'unit') { c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: kind === 'total' ? 'FFE0E7FF' : 'FFF3F4F6' } }; }
        if (i >= 2 && i <= years.length + 1) {
          const v = values[i - 2], [bg, fg] = XL[tone(v)];
          c.alignment = { horizontal: 'right' }; if (v !== null) c.numFmt = '0.00%';
          c.font = { bold: kind !== 'unit', color: { argb: fg } };
          if (bg) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        }
        if (i === cols) { c.alignment = { horizontal: 'center' }; c.font = { bold: kind !== 'unit', color: { argb: d === null ? 'FF9CA3AF' : d > 0 ? 'FFBE123C' : d < 0 ? 'FF0369A1' : 'FF6B7280' } }; }
      });
    };
    for (const r of rows) put(r.name, r.values, r.group ? 'group' : 'unit');
    put('รวมทุกหน่วยงาน (ค่าเฉลี่ย)', all, 'total');
    ws.views = [{ state: 'frozen', ySplit: 3, xSplit: 1 }];
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = `เปรียบเทียบ_NP_${monthName}_${years[0]}-${fiscalNow}.xlsx`; document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const cell = (v: number | null, bold: boolean) => <td className={`px-3 py-2 text-right tabular-nums ${bold ? 'font-bold' : 'font-semibold'} ${CELL[tone(v)]}`}>{v === null ? '—' : `${v}%`}</td>;
  const diffCell = (vals: (number | null)[], bold: boolean) => { const d = diff(vals); return <td className={`px-3 py-2 text-center text-xs ${bold ? 'font-bold' : ''} ${d === null ? 'text-gray-300' : d > 0 ? 'text-rose-600' : d < 0 ? 'text-sky-700' : 'text-gray-500'}`}>{d === null ? '—' : `${d > 0 ? '▲' : d < 0 ? '▼' : '='}${Math.abs(d)}`}</td>; };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-500">NP เดือน{monthName} ของปีงบประมาณ {years[0]}–{fiscalNow} · ค่ากลุ่ม = ค่าเฉลี่ยของหน่วยงานที่มีข้อมูล · ปีก่อนจากข้อมูลรายเดือนเดิม</p>
        <button type="button" onClick={exportExcel} disabled={!rows.length} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">⬇ Excel</button>
      </div>
      <div className="max-h-[640px] overflow-auto rounded-xl border border-gray-100">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-emerald-800 text-xs text-white">
            <tr>
              <th className="px-3 py-2 text-left font-bold">กลุ่มงาน / หน่วยงาน</th>
              {years.map((y) => <th key={y} className="w-24 px-3 py-2 text-right font-bold">{y}</th>)}
              <th className="w-28 px-3 py-2 text-center font-bold">เปลี่ยนแปลง {years[years.length - 2]}→{fiscalNow}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.length === 0 && <tr><td colSpan={years.length + 2} className="py-8 text-center text-xs text-gray-400">ไม่พบข้อมูล</td></tr>}
            {rows.map((r) => (
              <tr key={r.key} className={r.group ? 'bg-gray-50' : 'bg-white'}>
                <td className={`px-3 py-2 ${r.group ? 'font-bold text-gray-900' : 'pl-8 text-gray-700'}`}>{r.name}</td>
                {r.values.map((v, i) => <React.Fragment key={i}>{cell(v, r.group)}</React.Fragment>)}
                {diffCell(r.values, r.group)}
              </tr>
            ))}
            {rows.length > 0 && <tr className="bg-indigo-50">
              <td className="px-3 py-2 font-bold text-indigo-900">รวมทุกหน่วยงาน (ค่าเฉลี่ย)</td>
              {all.map((v, i) => <React.Fragment key={i}>{cell(v, true)}</React.Fragment>)}
              {diffCell(all, true)}
            </tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
