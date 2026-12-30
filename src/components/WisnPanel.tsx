'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { HIGH_DEPENDENCY_HOURS, WISN_DEFAULT, fteLegacy, fteLevelOf, wisnLabelOf, wisnLevelOf, type WisnConfig } from '@/lib/wisn';
import { useCanExport } from '@/lib/roleContext';

type Item = {
  id: number; name: string; group: string; icu: boolean; daysWithData: number;
  census: number[]; patients: number; nursingHours: number | null;
  requiredTotal: number | null; requiredRn: number | null; rnRaisedFrom?: number | null;
  rnActual: number | null; rnSource: 'manual' | 'staff' | null; staffRn: number | null;
  ratio: number | null; gap: number | null; canEdit: boolean;
};
type Data = { month: string; fiscalYear: number; period: { start: string; end: string; requestedStart?: string; firstDataMonth?: string }; range?: { from: string; months: number } | null; config: WisnConfig; configSaved: boolean; tableReady: boolean; canEditConfig: boolean; items: Item[] };
type Mode = 'wisn' | 'fte';
type Unit = Item & { nhppd: number | null; fte: number | null; fteRn: number | null; fteMin: number | null; minPct: number | null; need: number | null; min: number | null };
type Col = { label: string; title?: string; value: (u: Unit) => number | null; digits?: number; total?: boolean; strong?: boolean; raisedFrom?: (u: Unit) => number | null | undefined };

const TYPES = ['ประเภท 1', 'ประเภท 2', 'ประเภท 3', 'ประเภท 4', 'ประเภท 5'];
const CENSUS_TYPES = [...TYPES, 'มากกว่าประเภท 5'];
const tone = (l: ReturnType<typeof wisnLevelOf>) => ( l === 'green' ? 'bg-emerald-50 text-emerald-700' : l === 'yellow' ? 'bg-amber-50 text-amber-700' : l === 'red' ? 'bg-rose-50 text-rose-700' : 'bg-gray-100 text-gray-500');
const badge = (v: number | null) => tone(wisnLevelOf(v));
const fmt = (v: number | null, d = 1) => (v === null ? '—' : v.toFixed(d));
const signed = (v: number) => `${v > 0 ? '+' : ''}${Number.isInteger(Math.round(v * 10) / 10) ? Math.round(v) : v.toFixed(1)}`;
const thDate = (iso: string) => new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
const total = (list: Unit[], f: (u: Unit) => number | null) => list.reduce((t, u) => t + (f(u) ?? 0), 0);

const COLS: Record<Mode, Col[]> = {
  wisn: [
    { label: 'วันนอน', title: 'จำนวนวันนอนรวมในช่วงข้อมูล = ผู้ป่วยเฉลี่ยต่อวัน × จำนวนวันที่มีข้อมูล', value: (u) => (u.daysWithData ? u.patients * u.daysWithData : null), digits: 0, total: true },
    { label: 'ผู้ป่วย/วัน', title: 'ผู้ป่วยเฉลี่ยต่อวัน (รวมประเภท 1–5 และมากกว่าประเภท 5)', value: (u) => (u.daysWithData ? u.patients : null) },
    { label: 'ชม.พยาบาล/วัน', value: (u) => u.nursingHours },
    { label: 'NHPPD', title: 'ชั่วโมงการพยาบาลต่อผู้ป่วยต่อวัน = ชม.พยาบาล/วัน ÷ ผู้ป่วย/วัน', value: (u) => u.nhppd, digits: 2 },
    { label: 'อัตรากำลังต้องมี', title: 'ปัดเศษขึ้นเป็นจำนวนคน', value: (u) => u.requiredTotal, digits: 0, total: true },
    { label: 'RN ต้องมี', title: 'ปัดเศษขึ้นเป็นจำนวนคน • ไม่ต่ำกว่า RN ขั้นต่ำต่อหอ', value: (u) => u.requiredRn, digits: 0, total: true, strong: true, raisedFrom: (u) => u.rnRaisedFrom },
  ],
  fte: [
    { label: 'วันนอน', title: 'จำนวนวันนอนรวมในช่วงข้อมูล = ผู้ป่วยเฉลี่ยต่อวัน × จำนวนวันที่มีข้อมูล', value: (u) => (u.daysWithData ? u.patients * u.daysWithData : null), digits: 0, total: true },
    { label: 'จน.ผป./วัน', title: 'จำนวนผู้ป่วยเฉลี่ยต่อวัน', value: (u) => (u.daysWithData ? u.patients : null), digits: 2 },
    { label: 'NHPPD', title: 'ชั่วโมงการพยาบาลต่อผู้ป่วยต่อวัน', value: (u) => u.nhppd, digits: 2 },
    { label: 'FTE', title: 'ผป./วัน × NHPPD × 1.4 × 1.2 ÷ 7', value: (u) => u.fte, digits: 2, total: true },
    { label: 'พยบ. ตาม FTE', title: 'FTE × 1512 ÷ (365 × 7)', value: (u) => u.fteRn, digits: 2, total: true, strong: true },
    { label: '80% FTE', title: 'RN ขั้นต่ำ = 80% ของ พยบ. ตาม FTE (ICU ใช้ 100%)', value: (u) => u.fteMin, total: true },
  ],
};

const addMonths = (ym: string, n: number) => { const [y, m] = ym.split('-').map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
const thMonth = (ym: string) => new Intl.DateTimeFormat('th-TH', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(ym + '-01T00:00:00Z'));

export default function WisnPanel({ month }: { month: string }) {
  const canExport = useCanExport();
  // ช่วงเวลา: fy = ต้นปีงบถึงเดือนที่เลือก · custom = เดือนเริ่มต้น + จำนวนเดือน (ข้ามปีงบได้)
  const [rangeMode, setRangeMode] = useState<'fy' | 'custom'>('fy');
  const [from, setFrom] = useState(() => addMonths(month, -5));
  const [months, setMonths] = useState(6);
  const query = rangeMode === 'custom' ? `from=${from}&months=${months}` : `month=${month}`;
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(''), [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(false), [msg, setMsg] = useState(''), [mode, setMode] = useState<Mode>('wisn');

  useEffect(() => {
    const c = new AbortController();
    setError('');
    fetch('/api/wisn?' + query, { cache: 'no-store', signal: c.signal })
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'อ่านข้อมูล WISN ไม่สำเร็จ'); setData(d); })
      .catch((e) => { if (!c.signal.aborted) { setData(null); setError(e.message); } });
    return () => c.abort();
  }, [query, reload]);

  const save = useCallback(async (body: Record<string, unknown>) => {
    if (!data) return false;
    setMsg('');
    const r = await fetch('/api/wisn', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fiscal_year: data.fiscalYear, ...body }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(d.error || 'บันทึกไม่สำเร็จ'); return false; }
    setReload((n) => n + 1);
    return true;
  }, [data]);

  if (error) return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>;
  if (!data || (rangeMode === 'custom' ? data.range?.from !== from || data.range?.months !== months : data.range || data.month !== month)) return <p role="status" className="p-6 text-sm text-gray-500">กำลังคำนวณ WISN…</p>;

  const units: Unit[] = data.items.map((u) => {
    const nhppd = u.daysWithData && u.patients > 0 && u.nursingHours !== null ? u.nursingHours / u.patients : null;
    const f = nhppd === null ? null : fteLegacy(u.patients, nhppd, data.config, u.icu);
    const need = mode === 'fte' ? f?.rn ?? null : u.requiredRn;
    return { ...u, nhppd, fte: f?.fte ?? null, fteRn: f?.rn ?? null, fteMin: f?.min ?? null, minPct: f?.minPct ?? null, need, min: mode === 'fte' ? f?.min ?? null : need === null ? null : need * 0.8 };
  });
  const cols = COLS[mode];
  const ratioLabel = mode === 'fte' ? 'RN มีจริง ÷ พยบ.ตาม FTE' : 'WISN ratio';
  const done = units.filter((u) => u.need !== null && u.rnActual !== null);
  const req = total(done, (u) => u.need), act = total(done, (u) => u.rnActual), overall = req > 0 ? act / req : null;
  const level = (a: number, n: number, m: number) => fteLevelOf(a, n, m);
  const overallTone = tone(level(act, req, total(done, (u) => u.min)));
  const short = done.filter((u) => u.rnActual! < u.need!).length;
  const groups = [...new Set(units.map((u) => u.group))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
  const lastDay = new Date(new Date(data.period.end + 'T00:00:00Z').getTime() - 86400000).toISOString().slice(0, 10);

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const num = (v: number | null, d: number) => (v === null || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
    const head = ['กลุ่มงาน', 'หน่วยงาน', ...cols.map((c) => c.label), 'RN มีจริง', 'ขาด/เกิน', mode === 'fte' ? 'มีจริง/ตาม FTE' : 'WISN ratio'];
    const rows: (string | number | null)[][] = [
      [`อัตรากำลังตามภาระงาน (${mode === 'fte' ? 'FTE สูตรเดิม' : 'WISN'}) ปีงบประมาณ ${data.fiscalYear} · ข้อมูล ${thDate(data.period.start)} – ${thDate(lastDay)}`], head,
    ];
    for (const g of groups) for (const u of units.filter((x) => x.group === g).sort((x, y) => x.name.localeCompare(y.name, 'th', { numeric: true, sensitivity: 'base' }))) {
      const ok = u.need !== null && u.rnActual !== null;
      rows.push([g, u.name, ...cols.map((c) => num(c.value(u), c.digits ?? 1)), u.rnActual, ok ? num(u.rnActual! - u.need!, 1) : null, ok && u.need ? num(u.rnActual! / u.need, 2) : null]);
    }
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 18 }, { wch: 28 }, ...cols.map(() => ({ wch: 13 })), { wch: 10 }, { wch: 10 }, { wch: 12 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, mode === 'fte' ? 'FTE' : 'WISN');
    XLSX.writeFile(wb, `อัตรากำลัง_${mode === 'fte' ? 'FTE' : 'WISN'}_${data.period.start}_${lastDay}.xlsx`);
  };

  return (
    <section className="w-full space-y-4 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 lg:flex-nowrap">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h3 className="whitespace-nowrap text-base font-bold text-gray-800">อัตรากำลังตามภาระงาน ปีงบประมาณ {data.fiscalYear}</h3>
            <div role="tablist" aria-label="วิธีคำนวณ" className="flex shrink-0 rounded-lg bg-gray-100 p-0.5 text-xs font-bold">
              {([['wisn', 'WISN (สภาการพยาบาล)'], ['fte', 'FTE (สูตรเดิม)']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
                className={`rounded-md px-3 py-1 ${mode === k ? 'bg-white text-emerald-800 shadow-xs' : 'text-gray-500 hover:text-gray-800'}`}>{l}</button>)}
            </div>
          </div>
          <p className="mt-1 text-xs text-gray-500">ภาระงานเฉลี่ยจากสถิติรายเวร {thDate(data.period.start)} – {thDate(lastDay)} · RN มีจริงกรอกที่หน้า <a href="/dashboard/staffing/plan" className="font-semibold text-emerald-700 underline">แผนอัตรากำลังประจำปี</a> (ถ้าไม่กรอก นับจากตาราง staff)</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-gray-600">ช่วงข้อมูล</span>
            <select value={rangeMode} onChange={(e) => setRangeMode(e.target.value as 'fy' | 'custom')} aria-label="ช่วงข้อมูล" className="rounded-lg border border-gray-200 px-2 py-1">
              <option value="fy">ต้นปีงบถึงเดือนที่เลือก</option><option value="custom">กำหนดช่วงเอง</option>
            </select>
            {rangeMode === 'custom' && <>
              <label className="flex items-center gap-1">ตั้งแต่<input type="month" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-0.5" /></label>
              <label className="flex items-center gap-1">จำนวน<select value={months} onChange={(e) => setMonths(Number(e.target.value))} className="rounded-lg border border-gray-200 px-2 py-1">{Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} เดือน</option>)}</select></label>
              <span className="text-gray-500">({thMonth(from)} – {thMonth(addMonths(from, months - 1))})</span>
            </>}
            {canExport && <><button type="button" onClick={exportExcel} className="ml-1 rounded-lg border border-emerald-200 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50">⬇ ส่งออก Excel</button></>}
          </div>
          {data.period.requestedStart && data.period.requestedStart < data.period.start && (
            <p className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800">ระบบมีสถิติรายเวรตั้งแต่ {thDate(data.period.start)} — ช่วงก่อนหน้านั้นไม่มีข้อมูล {data.period.start < data.period.end ? <>จึงคำนวณจาก {thDate(data.period.start)} – {thDate(lastDay)}</> : 'ช่วงที่เลือกจึงไม่มีข้อมูล'}</p>
          )}
        </div>
        <div className="flex shrink-0 gap-2 text-xs">
          <Stat label={`${ratioLabel} รวม`} value={fmt(overall, 2)} cls={overallTone} sub={mode === 'fte' ? (overall === null ? 'ไม่มีข้อมูล' : act >= req ? 'ถึงเกณฑ์ FTE' : act >= total(done, (u) => u.min) ? 'ถึงขั้นต่ำ' : 'ต่ำกว่าขั้นต่ำ') : wisnLabelOf(overall)} />
          <Stat label={mode === 'fte' ? 'RN มีจริง / ตาม FTE' : 'RN มีจริง / ต้องมี'} value={`${fmt(act, 0)} / ${fmt(req, mode === 'fte' ? 1 : 0)}`} sub={`${done.length} หน่วยงาน`} />
          <Stat label="หน่วยงานที่ขาด RN" value={String(short)} cls={short ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'} sub={mode === 'fte' ? 'ต่ำกว่า พยบ.ตาม FTE' : 'WISN ratio < 1.00'} />
        </div>
      </div>

      {!data.tableReady && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">ยังไม่ได้สร้างตาราง WISN — ใช้ค่าเริ่มต้นและจำนวน RN จากตาราง staff ไปก่อน (ผู้ดูแลระบบรัน supabase/wisn.sql เพื่อให้แก้ไขได้)</p>}
      {msg && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{msg}</p>}

      <ConfigBox mode={mode} config={data.config} saved={data.configSaved} canEdit={data.canEditConfig} editing={editing} setEditing={setEditing}
        onSave={async (config) => { if (await save({ config })) setEditing(false); }} onReset={() => save({ config: null })} />

      <div className="overflow-hidden rounded-xl border border-gray-200">
        <table className="w-full table-fixed border-collapse text-[13px]">
          <colgroup>
            <col className="w-[17%]" />
            {cols.map((c) => <col key={c.label} />)}
            <col className="w-[9%]" /><col className="w-[7%]" /><col className="w-[9%]" />
          </colgroup>
          <thead className="bg-gray-50">
            <tr className="border-b border-gray-200 text-[11px] font-bold leading-tight text-gray-500 [&>th]:whitespace-nowrap">
              <th className="px-2.5 py-2.5 text-left">หน่วยงาน</th>
              {cols.map((c) => <th key={c.label} className="px-2.5 py-2.5 text-right" title={c.title}>{c.label}</th>)}
              <th className="px-2.5 py-2.5 text-right">RN มีจริง</th>
              <th className="px-2.5 py-2.5 text-right">ขาด/เกิน</th>
              <th className="px-2.5 py-2.5 text-center" title={mode === 'fte' ? 'เขียว = ถึง พยบ.ตาม FTE · เหลือง = ถึงขั้นต่ำ (สามัญ 80%) · แดง = ต่ำกว่าขั้นต่ำ (ICU ขั้นต่ำ 100%)' : undefined}>{mode === 'fte' ? 'มีจริง/ตาม FTE' : 'WISN ratio'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {groups.map((g) => {
              const list = units.filter((u) => u.group === g).sort((x, y) => x.name.localeCompare(y.name, 'th', { numeric: true, sensitivity: 'base' })), gl = list.filter((u) => u.need !== null && u.rnActual !== null);
              const gr = total(gl, (u) => u.need), ga = total(gl, (u) => u.rnActual), gRatio = gr > 0 ? ga / gr : null;
              const needed = list.filter((u) => u.need !== null).length, complete = needed > 0 && gl.length === needed;
              return (
                <Fragment key={g}>
                  <tr className="bg-emerald-50/70 text-xs font-bold text-emerald-900">
                    <td className="px-2.5 py-2">{g}</td>
                    {cols.map((c) => <td key={c.label} className="px-2.5 py-2 text-right tabular-nums">{c.total ? fmt(total(list, c.value), c.digits ?? 1) : ''}</td>)}
                    <td className="px-2.5 py-2 text-right tabular-nums">{list.some((u) => u.rnActual !== null) ? fmt(total(list, (u) => u.rnActual), 0) : '—'}</td>
                    {complete ? <>
                      <td className={`px-2.5 py-2 text-right tabular-nums ${ga - gr < 0 ? 'text-rose-700' : ''}`}>{signed(ga - gr)}</td>
                      <td className="px-2.5 py-2 text-center"><span className={`inline-block min-w-12 rounded-md px-2 py-0.5 tabular-nums ${tone(level(ga, gr, total(gl, (u) => u.min)))}`}>{fmt(gRatio, 2)}</span></td>
                    </> : <td colSpan={2} className="px-2.5 py-2 text-right text-[11px] font-normal text-gray-400">มี RN แล้ว {gl.length}/{needed}</td>}
                  </tr>
                  {list.map((u) => <Row key={u.id} u={u} cols={cols} />)}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] leading-relaxed text-gray-500">
        {mode === 'fte'
          ? <>FTE = ผป./วัน × NHPPD × {data.config.fte.dayOff} × {data.config.fte.leave} ÷ {data.config.fte.shiftHours} · พยบ. ตาม FTE = FTE × {data.config.fte.yearHours} ÷ (365 × {data.config.fte.shiftHours}) · RN ขั้นต่ำ = หอสามัญ {data.config.fte.minPct}%, ICU {data.config.fte.minPctIcu}% ของ พยบ. ตาม FTE ·
            สีเขียว = RN มีจริงถึง พยบ.ตาม FTE, เหลือง = ถึงขั้นต่ำ, แดง = ต่ำกว่าขั้นต่ำ</>
          : <>อัตรากำลังที่ต้องมี = Σ(ผู้ป่วยเฉลี่ยต่อวันแต่ละประเภท × ชม.การพยาบาล) × 365 × (1 + ตัวเผื่อ) ÷ (วันทำงานต่อปี × ชม.ต่อวัน) ·
            RN ที่ต้องมี = อัตรากำลังที่ต้องมี × สัดส่วน RN (ปัดเศษขึ้นเป็นจำนวนคน) · WISN ratio = RN ที่มีจริง ÷ RN ที่ต้องมี (≥ 1.00 เพียงพอ, 0.80–0.99 ขาดเล็กน้อย, &lt; 0.80 ขาดมาก)</>}
      </p>
    </section>
  );
}

function Stat({ label, value, sub, cls = 'bg-gray-50 text-gray-800' }: { label: string; value: string; sub: string; cls?: string }) {
  return <div className={`rounded-xl px-2.5 py-1.5 ${cls}`}><p className="whitespace-nowrap text-[10px] font-semibold opacity-70">{label}</p><p className="text-lg font-black tabular-nums">{value}</p><p className="whitespace-nowrap text-[10px] opacity-70">{sub}</p></div>;
}

function Row({ u, cols }: { u: Unit; cols: Col[] }) {
  const census = u.census.map((c, i) => `${CENSUS_TYPES[i]}: ${c.toFixed(1)}`).filter((_, i) => i < 5 || u.census[i] > 0).join(' · ');
  const gap = u.need !== null && u.rnActual !== null ? u.rnActual - u.need : null, ratio = gap === null || !u.need ? null : u.rnActual! / u.need;
  return (
    <tr className="text-gray-700 hover:bg-gray-50/70">
      <td className="truncate px-3 py-2"><span className="font-semibold text-gray-800">{u.name}</span>{u.icu && <span className="ml-1.5 rounded bg-sky-50 px-1 text-[10px] font-bold text-sky-700">ICU</span>}</td>
      {cols.map((c, i) => <td key={c.label} className={`px-2.5 py-2 text-right tabular-nums ${c.strong ? 'font-semibold text-gray-900' : ''}`} title={i === 0 && u.daysWithData ? `${census} · ${u.daysWithData} วันที่มีข้อมูล` : undefined}>{c.raisedFrom?.(u) != null && <span className="mr-1 cursor-help text-[10px] font-normal text-amber-600" title={`คำนวณได้ ${c.raisedFrom(u)} คน ปรับเป็น RN ขั้นต่ำต่อหอ`}>▲ขั้นต่ำ</span>}{fmt(c.value(u), c.digits ?? 1)}</td>)}
      <td className="relative px-2.5 py-2 text-right tabular-nums">
        {<span className={u.rnActual === null ? 'text-gray-300' : 'font-semibold text-gray-900'} title={u.rnSource === 'manual' ? 'กรอกโดยผู้มีสิทธิ์' : u.rnSource === 'staff' ? 'นับจากตาราง staff' : undefined}>
            {fmt(u.rnActual, 0)}</span>}
        {u.rnSource === 'staff' && <span className="absolute right-1 top-1 text-[9px] text-gray-400" title="นับจากตาราง staff">staff</span>}
      </td>
      <td className={`px-2.5 py-2 text-right tabular-nums ${gap !== null && gap < 0 ? 'font-semibold text-rose-700' : ''}`}>{gap === null ? '—' : signed(gap)}</td>
      <td className="px-2.5 py-2 text-center"><span className={`inline-block min-w-12 rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ${tone(fteLevelOf(u.rnActual, u.need, u.min))}`}>{fmt(ratio, 2)}</span></td>
    </tr>
  );
}

function ConfigBox({ mode, config, saved, canEdit, editing, setEditing, onSave, onReset }: { mode: Mode; config: WisnConfig; saved: boolean; canEdit: boolean; editing: boolean; setEditing: (v: boolean) => void; onSave: (c: WisnConfig) => void; onReset: () => void }) {
  const [form, setForm] = useState(config);
  useEffect(() => { setForm(config); }, [config, editing]);
  const n = (v: string) => (v === '' ? NaN : Number(v));
  const input = (value: number, set: (v: number) => void, label: string, step = '0.5') => (
    <input type="number" step={step} value={Number.isNaN(value) ? '' : value} onChange={(e) => set(n(e.target.value))} aria-label={label} className="w-16 rounded-md border border-gray-200 px-1.5 py-0.5 text-right tabular-nums" />
  );
  return (
    <div className="rounded-xl bg-gray-50 px-2.5 py-2 text-xs text-gray-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold text-gray-800">ค่ามาตรฐาน {saved ? '(ตั้งค่าแล้ว)' : mode === 'fte' ? '(สูตร FTE เดิมของโรงพยาบาล)' : '(ค่าเริ่มต้นตามแนวทางสภาการพยาบาล)'}</p>
        {canEdit && !editing && <div className="flex gap-2">
          <button type="button" onClick={() => setEditing(true)} className="rounded-md border border-emerald-300 bg-white px-2 py-0.5 font-semibold text-emerald-800 hover:bg-emerald-50">แก้ค่ามาตรฐาน</button>
          {saved && <button type="button" onClick={onReset} className="rounded-md px-2 py-1 text-gray-500 hover:text-gray-800">คืนค่าเริ่มต้น</button>}
        </div>}
      </div>
      {!editing ? <p className="mt-1 truncate text-gray-600" title="ชม.การพยาบาลต่อผู้ป่วยต่อวัน แยกประเภท 1–5">{mode === 'fte'
        ? `ตัวคูณ ${config.fte.dayOff} × ${config.fte.leave} ÷ ${config.fte.shiftHours} ชม. · 1 FTE = ${config.fte.yearHours} ชม./ปี · RN ขั้นต่ำ สามัญ ${config.fte.minPct}% ICU ${config.fte.minPctIcu}% · NHPPD จากประเภทผู้ป่วย ${config.hours.join(' / ')} ชม.`
        : `ชม.การพยาบาล ประเภท 1–5: ${config.hours.join(' / ')} · มากกว่า 5: ${HIGH_DEPENDENCY_HOURS} · ${config.workingDays} วัน × ${config.hoursPerDay} ชม./ปี · ตัวเผื่อ ${config.allowancePct}% · RN สามัญ ${config.rnPct.general}% ICU ${config.rnPct.icu}% · RN ขั้นต่ำ ${config.minRn} คน/หอ`}</p> : <div className="mt-2 space-y-2">
        <div className="flex flex-wrap items-center gap-3">ชม.การพยาบาล/ผู้ป่วย/วัน: {form.hours.map((h, i) => <label key={i} className="flex items-center gap-1">{TYPES[i]} {input(h, (v) => setForm({ ...form, hours: form.hours.map((x, k) => (k === i ? v : x)) as WisnConfig['hours'] }), TYPES[i])}</label>)}</div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1">วันทำงาน/ปี {input(form.workingDays, (v) => setForm({ ...form, workingDays: v }), 'วันทำงานต่อปี', '1')}</label>
          <label className="flex items-center gap-1">ชม./วัน {input(form.hoursPerDay, (v) => setForm({ ...form, hoursPerDay: v }), 'ชั่วโมงต่อวัน')}</label>
          <label className="flex items-center gap-1">ตัวเผื่อ % {input(form.allowancePct, (v) => setForm({ ...form, allowancePct: v }), 'ตัวเผื่อ', '1')}</label>
          <label className="flex items-center gap-1">RN สามัญ % {input(form.rnPct.general, (v) => setForm({ ...form, rnPct: { ...form.rnPct, general: v } }), 'สัดส่วน RN สามัญ', '1')}</label>
          <label className="flex items-center gap-1">RN ICU % {input(form.rnPct.icu, (v) => setForm({ ...form, rnPct: { ...form.rnPct, icu: v } }), 'สัดส่วน RN ICU', '1')}</label>
          <label className="flex items-center gap-1">RN ขั้นต่ำ/หอ {input(form.minRn, (v) => setForm({ ...form, minRn: v }), 'RN ขั้นต่ำต่อหอ', '1')}</label>
        </div>
        <div className="flex flex-wrap items-center gap-3">สูตร FTE:
          <label className="flex items-center gap-1">ตัวคูณวันหยุด {input(form.fte.dayOff, (v) => setForm({ ...form, fte: { ...form.fte, dayOff: v } }), 'ตัวคูณวันหยุด', '0.1')}</label>
          <label className="flex items-center gap-1">ตัวคูณการลา {input(form.fte.leave, (v) => setForm({ ...form, fte: { ...form.fte, leave: v } }), 'ตัวคูณการลา', '0.1')}</label>
          <label className="flex items-center gap-1">ชม./เวร {input(form.fte.shiftHours, (v) => setForm({ ...form, fte: { ...form.fte, shiftHours: v } }), 'ชั่วโมงต่อเวร')}</label>
          <label className="flex items-center gap-1">ชม. 1 FTE/ปี {input(form.fte.yearHours, (v) => setForm({ ...form, fte: { ...form.fte, yearHours: v } }), 'ชั่วโมงต่อ FTE ต่อปี', '1')}</label>
          <label className="flex items-center gap-1">ขั้นต่ำสามัญ % {input(form.fte.minPct, (v) => setForm({ ...form, fte: { ...form.fte, minPct: v } }), 'RN ขั้นต่ำหอสามัญ', '1')}</label>
          <label className="flex items-center gap-1">ขั้นต่ำ ICU % {input(form.fte.minPctIcu, (v) => setForm({ ...form, fte: { ...form.fte, minPctIcu: v } }), 'RN ขั้นต่ำ ICU', '1')}</label>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => onSave(form)} className="rounded-md bg-emerald-700 px-3 py-1 font-semibold text-white hover:bg-emerald-800">บันทึก</button>
          <button type="button" onClick={() => setForm(WISN_DEFAULT)} className="rounded-md border border-gray-200 bg-white px-3 py-1">ใช้ค่าเริ่มต้น</button>
          <button type="button" onClick={() => setEditing(false)} className="rounded-md px-3 py-1 text-gray-500">ยกเลิก</button>
        </div>
      </div>}
    </div>
  );
}
