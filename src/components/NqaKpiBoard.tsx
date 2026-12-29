'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { BASE_YEARS, BENCH_NAME, BENCH_YEARS, NQA_DIMS, NQA_ICONS, type NqaDim, type NqaKpi } from '@/lib/nqaKpis';
import { currentFiscalYear, NQA_AUTO, NQA_ROLLUP, npInRangePercent, numOf, passOf, trendOf, type Trend } from '@/lib/nqaEval';
import { productivityDepartmentName } from '@/lib/productivityReport';

type Values = Record<string, Record<number, string>>;
type Ward = { id: number; name: string; values: Record<number, string>; details: Record<number, string> };
/** หัวข้อฝ่ายการ → ข้อย่อยที่พับไว้ (เปิดดูภาพรวมและรายหอ) */
const FOLD: Record<string, string> = { '5-1': '5-2', '5-3': '5-4' };
const FOLDED = new Set(Object.values(FOLD));
type Row = NqaKpi & { values: Record<number, string>; detail: Record<number, string>; latest: { year: number; value: string } | null; pass: boolean | null; trend: Trend };

/** ตัวชี้วัดคุณภาพการพยาบาล 6 มิติ · ไม่ระบุหน่วยงาน = ระดับฝ่ายการพยาบาล · ระบุ = ตัวชี้วัดของหน่วยงาน (ไม่รวมตัวชี้วัดระดับฝ่ายการ) */
export default function NqaKpiBoard({ departmentId, departmentName }: { departmentId?: number; departmentName?: string }) {
  const unit = departmentId !== undefined;
  const [stored, setStored] = useState<Values>({});
  const [ready, setReady] = useState(true);
  const [canEdit, setCanEdit] = useState(false);
  const [edit, setEdit] = useState(false);
  const [dim, setDim] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const [msg, setMsg] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const years = useMemo(() => { const last = Math.max(2570, currentFiscalYear()); return Array.from({ length: last - 2567 + 1 }, (_, i) => 2567 + i); }, []);

  const load = () => fetch(`/api/nqa-results?department_id=${departmentId ?? 0}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => {
    if (!b) return;
    const v: Values = {};
    for (const r of b.rows ?? []) (v[r.kpi_key] ??= {})[Number(r.year)] = String(r.value);
    setStored(v); setReady(b.ready !== false); setCanEdit(!!b.canEdit);
  }).catch(() => {});
  useEffect(() => { load(); }, [departmentId]); // eslint-disable-line react-hooks/exhaustive-deps
  /** ค่าอัตโนมัติจากข้อมูลในระบบ (ฝ่ายการ): 2-1 Nursing Productivity · ค่าที่ลงผลเองใช้ก่อน */
  const [auto, setAuto] = useState<Values>({});
  const [autoDetail, setAutoDetail] = useState<Values>({}); // ตัวตั้ง/ตัวหารของค่าอัตโนมัติ
  const [wards, setWards] = useState<Record<string, Ward[]>>({});
  useEffect(() => {
    let live = true;
    const audit = fetch(`/api/nqa-auto?department_id=${departmentId ?? 0}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => { if (b?.wards && live) setWards(b.wards); return { values: (b?.values ?? {}) as Values, details: (b?.details ?? {}) as Values }; }).catch(() => ({ values: {} as Values, details: {} as Values }));
    const np = unit ? Promise.resolve([] as (readonly [number, { value: string; detail: string } | null])[]) : Promise.all(years.filter((y) => y <= 2570).map(async (y) => {
      const r = await fetch(`/api/productivity-report?fiscal_year=${y}`, { cache: 'no-store' }).catch(() => null);
      const b = r?.ok ? await r.json().catch(() => null) : null;
      return [y, Array.isArray(b?.items) ? npInRangePercent(b.items, y, productivityDepartmentName) : null] as const;
    }));
    Promise.all([audit, np]).then(([a, res]) => { if (!live) return; const v: Record<number, string> = {}, d: Record<number, string> = {}; res.forEach(([y, p]) => { if (p) { v[y] = p.value; d[y] = p.detail; } }); setAuto(unit ? a.values : { ...a.values, '2-1': v }); setAutoDetail(unit ? a.details : { ...a.details, '2-1': d }); });
    return () => { live = false; };
  }, [unit, years, departmentId]);
  const fallback = (k: NqaKpi, y: number) => auto[k.key]?.[y] ?? (!unit && (BASE_YEARS as readonly number[]).includes(y) ? k.base[y - 2567] : '');

  /** ตัวชี้วัดที่แสดง: หน่วยงานไม่รวมตัวชี้วัดระดับฝ่ายการ และหัวข้อที่ไม่มีข้อย่อยเหลือ */
  const dims: (NqaDim & { rows: Row[] })[] = useMemo(() => NQA_DIMS.map((d) => {
    const list = unit ? d.kpis.filter((k, i) => k.unit && (!k.heading || d.kpis.slice(i + 1).find((x) => x.level === 1 || x.unit)?.level === 2)) : d.kpis;
    const rows = list.map((k, i): Row => {
      const values: Record<number, string> = {}, detail: Record<number, string> = {};
      const at = d.kpis.indexOf(k), end = d.kpis.findIndex((x, j) => j > at && x.level === 1);
      const kids = NQA_ROLLUP.has(k.key) ? d.kpis.slice(at + 1, end < 0 ? undefined : end) : [];
      if (kids.length) k = { ...k, heading: false, target: k.target || kids[0].target };
      years.forEach((y) => {
        const s = stored[k.key]?.[y];
        if (s === undefined && kids.length) { const ns = kids.map((c) => numOf(stored[c.key]?.[y] ?? fallback(c, y))).filter((n): n is number => n !== null); if (ns.length) { values[y] = String(Math.round((ns.reduce((a, b) => a + b, 0) / ns.length) * 100) / 100); detail[y] = `เฉลี่ย ${ns.length} ข้อย่อย`; } return; }
        const v = s ?? fallback(k, y); if (v) values[y] = v; const d = autoDetail[k.key]?.[y]; if (s === undefined && d && auto[k.key]?.[y] !== undefined) detail[y] = d; });
      const filled = years.filter((y) => numOf(values[y]) !== null);
      const latestYear = [...years].reverse().find((y) => values[y] && values[y] !== 'NA');
      const latest = latestYear ? { year: latestYear, value: values[latestYear] } : null;
      // ข้อหลักที่มีข้อย่อย ไม่มีผลของตัวเอง และไม่ได้คำนวณอัตโนมัติ = ไม่ต้องลงผล (แสดงสีเทา)
      if (!k.heading && k.level === 1 && list[i + 1]?.level === 2 && !Object.keys(values).length && !NQA_AUTO[k.key]) return { ...k, heading: true, values, detail, latest: null, pass: null, trend: null };
      return { ...k, values, detail, latest, pass: latest ? passOf(k.target, latest.value) : null, trend: trendOf(k.target, filled.map((y) => ({ year: y, v: numOf(values[y]) as number }))) };
    });
    return { ...d, rows };
  }), [stored, auto, autoDetail, unit, years]); // eslint-disable-line react-hooks/exhaustive-deps

  const summary = (rows: Row[]) => { const judged = rows.filter((r) => !r.heading && r.pass !== null); return { total: rows.filter((r) => !r.heading).length, passed: judged.filter((r) => r.pass).length, failed: judged.filter((r) => r.pass === false).length }; };
  const shown = dim ? dims.filter((d) => d.no === dim) : dims;
  /** ตัวชี้วัดที่เลือกไว้ (ไม่เลือก = ทั้งหมดที่แสดง) → ใช้กับ Excel */
  const forExcel = picked.size ? dims.map((d) => ({ ...d, rows: d.rows.filter((r) => picked.has(r.key)) })).filter((d) => d.rows.length) : shown;
  const toggle = (keys: string[], on: boolean) => setPicked((p) => { const n = new Set(p); keys.forEach((k) => (on ? n.add(k) : n.delete(k))); return n; });

  const save = async (k: NqaKpi, y: number) => {
    const id = `${k.key}|${y}`, v = draft[id];
    if (v === undefined) return;
    const before = stored[k.key]?.[y] ?? fallback(k, y);
    if (v.trim() === (before ?? '')) return;
    setMsg('กำลังบันทึก…');
    const r = await fetch('/api/nqa-results', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: departmentId ?? 0, kpi_key: k.key, year: y, value: v }) });
    const b = await r.json().catch(() => ({}));
    setMsg(r.ok ? '✓ บันทึกแล้ว' : b?.error || 'บันทึกไม่สำเร็จ');
    if (r.ok) { await load(); setDraft((d) => { const n = { ...d }; delete n[id]; return n; }); }
  };

  const title = unit ? `ตัวชี้วัดคุณภาพการพยาบาล 6 มิติ ของหน่วยงาน${departmentName ? ` ${departmentName}` : ''}` : 'ตัวชี้วัดคุณภาพการพยาบาลในภาพรวมขององค์กรพยาบาล 6 มิติ';

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-slate-800">{title}</p>
          <p className="text-xs text-slate-500">{unit ? 'เฉพาะตัวชี้วัดที่หน่วยงานวัดได้เอง (ไม่รวมตัวชี้วัดระดับฝ่ายการ เช่น "ร้อยละของหน่วยงาน…")' : `ผลปี 2567–2569 จากไฟล์ตัวชี้วัดกลุ่มการ QA · ปี 2570 ขึ้นไปลงผลในระบบ · เทียบเคียง ${BENCH_NAME}`} · Trend คิดจากปี 2567 ถึงปีล่าสุดที่มีผล</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {msg && <span className={`text-xs ${msg.startsWith('✓') ? 'text-emerald-600' : msg.startsWith('กำลัง') ? 'text-slate-500' : 'text-rose-600'}`}>{msg}</span>}
          {canEdit && <button type="button" onClick={() => setEdit((e) => !e)} className={`rounded-xl border px-4 py-2 text-sm font-bold ${edit ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>{edit ? '✓ เสร็จสิ้นการลงผล' : '✏️ ลงผล'}</button>}
          <button type="button" onClick={() => setPicking((v) => !v)} className={`rounded-xl border px-4 py-2 text-sm font-bold ${picking ? 'border-purple-300 bg-purple-50 text-purple-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>☑️ เลือกตัวชี้วัด{picked.size ? ` (${picked.size})` : ''}</button>
          {picked.size > 0 && <button type="button" onClick={() => setPicked(new Set())} className="text-xs font-semibold text-slate-500 underline">ล้างที่เลือก</button>}
          <button type="button" onClick={() => setPreview(true)} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800">⬇️ Excel{picked.size ? ` (${picked.size} ตัว)` : ''}</button>
        </div>
      </div>
      {!ready && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">ยังไม่มีตาราง nqa_kpi_results — รันไฟล์ supabase/nqa_kpi_results.sql ใน Supabase ก่อนลงผล</p>}

      <div className="@container w-full min-w-0">
        <div className="grid grid-cols-1 gap-3 @[620px]:grid-cols-2 @[1100px]:grid-cols-3">
          {dims.map((d) => { const s = summary(d.rows), pct = s.total ? Math.round((s.passed / s.total) * 100) : 0;
            return (
              <button key={d.no} type="button" onClick={() => setDim(dim === d.no ? null : d.no)} className={`min-w-0 rounded-2xl border-2 bg-white p-4 text-left shadow-sm transition hover:border-purple-300 ${dim === d.no ? 'border-purple-500 ring-2 ring-purple-100' : 'border-slate-200/80'}`}>
                <div className="flex items-start gap-3"><span className="rounded-xl bg-slate-50 p-2 text-2xl" aria-hidden>{NQA_ICONS[d.no]}</span><div className="min-w-0"><p className="text-xs font-bold text-purple-600">หมวด {d.no}</p><p className="text-sm font-bold text-slate-800">{d.name}</p></div></div>
                <div className="mt-3 grid grid-cols-3 border-t border-slate-100 pt-3 text-center">
                  <div><p className="text-[11px] text-slate-500">ทั้งหมด</p><p className="text-xl font-extrabold text-slate-700">{s.total}</p></div>
                  <div><p className="text-[11px] text-emerald-600">ผ่าน</p><p className="text-xl font-extrabold text-emerald-600">{s.passed}</p></div>
                  <div><p className="text-[11px] text-rose-600">ไม่ผ่าน</p><p className="text-xl font-extrabold text-rose-600">{s.failed}</p></div>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-purple-600 to-indigo-600" style={{ width: `${pct}%` }} /></div>
              </button>
            ); })}
        </div>
      </div>
      <p className="text-xs text-slate-500">ผ่าน/ไม่ผ่าน คิดจากผลปีล่าสุดที่มีข้อมูล · ตัวชี้วัดที่ยังไม่มีผลไม่นับเป็นผ่านหรือไม่ผ่าน · กดการ์ดเพื่อดูเฉพาะหมวด{dim ? <button type="button" onClick={() => setDim(null)} className="ml-2 font-semibold text-purple-700 underline">แสดงทุกหมวด</button> : null}</p>

      {picking && <p className="rounded-lg bg-purple-50 px-3 py-2 text-xs text-purple-900">ติ๊กเลือกตัวชี้วัดที่ต้องการ (ติ๊กที่หัวมิติ = เลือกทั้งมิติ) แล้วกด ⬇️ Excel — ในหน้าตัวอย่างตรวจดูก่อนดาวน์โหลดเป็นไฟล์ส่งผลของโรงพยาบาล</p>}
      <NqaTable dims={shown} years={years} unit={unit} edit={edit && canEdit} draft={draft} setDraft={setDraft} onSave={save} picked={picking ? picked : undefined} onPick={toggle} wards={unit ? undefined : wards} />

      {preview && <ExcelPreview title={title} dims={forExcel} years={years} unit={unit} onClose={() => setPreview(false)} fileName={unit ? `nqa6_unit_${departmentId}.xlsx` : 'nqa6_nursing.xlsx'} />}
    </div>
  );
}

function Spark({ t }: { t: Trend }) {
  if (!t) return <span className="text-xs text-slate-300">—</span>;
  const vs = t.points.map((p) => p.v), min = Math.min(...vs), max = Math.max(...vs), w = 64, h = 20;
  const pts = t.points.map((p, i) => `${(i / (t.points.length - 1)) * w},${max === min ? h / 2 : h - 2 - ((p.v - min) / (max - min)) * (h - 4)}`).join(' ');
  const color = t.good === null ? '#64748b' : t.good ? '#059669' : '#e11d48';
  return (
    <span className="inline-flex items-center gap-1.5" title={t.points.map((p) => `${p.year}: ${p.v}`).join(' · ')}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden><polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />{t.points.map((p, i) => <circle key={p.year} cx={(i / (t.points.length - 1)) * w} cy={max === min ? h / 2 : h - 2 - ((p.v - min) / (max - min)) * (h - 4)} r="1.8" fill={color} />)}</svg>
      <span className="whitespace-nowrap text-[11px] font-bold" style={{ color }}>{t.dir === 'up' ? '▲' : t.dir === 'down' ? '▼' : '●'} {t.label}</span>
    </span>
  );
}

function NqaTable({ dims, years, unit, edit, draft, setDraft, onSave, picked, onPick, noBench = false, wards }: { dims: (NqaDim & { rows: Row[] })[]; years: number[]; unit: boolean; edit: boolean; draft: Record<string, string>; setDraft: (f: (d: Record<string, string>) => Record<string, string>) => void; onSave: (k: NqaKpi, y: number) => void; picked?: Set<string>; onPick?: (keys: string[], on: boolean) => void; noBench?: boolean; wards?: Record<string, Ward[]> }) {
  const showBench = !unit && !noBench;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const folding = !!wards;
  const cols = 5 + years.length + (showBench ? 1 : 0) + (picked ? 1 : 0);
  return (
    <div className="w-full min-w-0 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[980px] text-sm">
        <thead className="sticky top-0 bg-slate-50 text-xs text-slate-600">
          <tr>{picked && <th className="w-8 px-2 py-2" />}<th className="w-14 px-2 py-2 text-left">ลำดับ</th><th className="px-2 py-2 text-left">ตัวชี้วัด</th><th className="w-24 px-2 py-2 text-center">เป้าหมาย</th>{years.map((y) => <th key={y} className="w-20 px-2 py-2 text-center">{y}</th>)}<th className="w-36 px-2 py-2 text-left">Trend</th><th className="w-24 px-2 py-2 text-center">ผล</th>{showBench && <th className="w-24 px-2 py-2 text-center">เทียบเคียง {BENCH_NAME} {BENCH_YEARS[2]}</th>}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {dims.map((d) => (
            <Fragment key={d.no}>
              <tr className="bg-purple-50">{picked && onPick && <td className="px-2 py-2"><input type="checkbox" aria-label={`เลือกทั้งมิติที่ ${d.no}`} checked={d.rows.length > 0 && d.rows.every((r) => picked.has(r.key))} onChange={(e) => onPick(d.rows.map((r) => r.key), e.target.checked)} /></td>}<td colSpan={cols - (picked ? 1 : 0)} className="px-3 py-2 font-bold text-purple-900">{NQA_ICONS[d.no]} มิติที่ {d.no} {d.name}</td></tr>
              {d.rows.length === 0 && <tr><td colSpan={cols} className="px-3 py-3 text-xs text-slate-400">ไม่มีตัวชี้วัดระดับหน่วยงานในมิตินี้</td></tr>}
              {d.rows.map((k) => { const parent = Object.keys(FOLD).find((p) => FOLD[p] === k.key); if (folding && FOLDED.has(k.key) && parent && !open.has(parent)) return null; const child = FOLD[k.key]; return (
                <Fragment key={k.key}>
                <tr className={k.heading ? 'bg-slate-100/80 text-slate-400' : folding && FOLDED.has(k.key) ? 'bg-sky-50/40' : 'hover:bg-slate-50'}>
                  {picked && onPick && <td className="px-2 py-1.5"><input type="checkbox" aria-label={`เลือก ${k.no} ${k.name}`} checked={picked.has(k.key)} onChange={(e) => onPick([k.key], e.target.checked)} /></td>}
                  <td className={`px-2 py-1.5 text-xs text-slate-500 ${k.level === 2 ? 'pl-5' : ''}`}>{k.no}</td>
                  <td className={`px-2 py-1.5 ${k.heading ? 'font-semibold text-slate-500' : k.level === 2 ? 'pl-5 text-slate-700' : 'font-medium text-slate-800'}`} title={k.formula || undefined}>{k.name}{folding && child && <button type="button" onClick={() => setOpen((o) => { const n = new Set(o); if (n.has(k.key)) n.delete(k.key); else n.add(k.key); return n; })} className="ml-2 whitespace-nowrap rounded-md border border-sky-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-50">{open.has(k.key) ? '▾ ซ่อนรายหอ' : `▸ ดูอัตรารายหอ${wards?.[child]?.length ? ` (${wards[child].length})` : ''}`}</button>}{NQA_AUTO[k.key]?.[unit ? 'unit' : 'org'] && <span className="mt-0.5 block text-[11px] font-normal text-sky-700">⚙️ {NQA_AUTO[k.key].note}</span>}</td>
                  <td className={`px-2 py-1.5 text-center text-xs font-semibold ${k.heading ? 'text-slate-400' : 'text-slate-700'}`}>{k.target || '—'}{k.heading && <span className="block whitespace-nowrap text-[10px] font-normal">ไม่ต้องลงผล</span>}</td>
                  {years.map((y) => {
                    const v = k.values[y] ?? '', id = `${k.key}|${y}`;
                    if (edit && !k.heading) return <td key={y} className="px-1 py-1"><input aria-label={`${k.no} ปี ${y}`} value={draft[id] ?? v} onChange={(e) => setDraft((x) => ({ ...x, [id]: e.target.value }))} onBlur={() => onSave(k, y)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} maxLength={40} className="w-full rounded-md border border-slate-200 px-1.5 py-1 text-center text-xs tabular-nums focus:border-purple-400 focus:outline-none" /></td>;
                    const p = v ? passOf(k.target, v) : null;
                    return <td key={y} className={`px-2 py-1.5 text-center text-xs tabular-nums ${p === true ? 'text-emerald-700' : p === false ? 'text-rose-600' : 'text-slate-500'}`}>{v || <span className="text-slate-300">—</span>}{k.detail[y] && <span className="mt-0.5 block whitespace-normal text-[10px] font-normal leading-tight text-slate-500">{k.detail[y].split(' · ').map((t) => <span key={t} className="block whitespace-nowrap">{t.replace(/ (หน่วยงาน|คะแนน)$/, '')}</span>)}</span>}</td>;
                  })}
                  <td className="px-2 py-1.5">{k.heading ? null : <Spark t={k.trend} />}</td>
                  <td className="px-2 py-1.5 text-center text-xs font-bold">{k.pass === true ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">✓ ผ่าน</span> : k.pass === false ? <span className="whitespace-nowrap rounded-full bg-rose-50 px-2 py-0.5 text-rose-700">✗ ไม่ผ่าน</span> : <span className="text-slate-300">—</span>}</td>
                  {showBench && <td className="px-2 py-1.5 text-center text-xs text-slate-500">{k.bench[2] || '—'}</td>}
                </tr>
                {folding && FOLDED.has(k.key) && (wards?.[k.key]?.length ? wards[k.key].map((w) => { const ys = years.filter((y) => numOf(w.values[y]) !== null), ly = ys[ys.length - 1], wp = ly ? passOf(k.target, w.values[ly]) : null; return (
                  <tr key={`${k.key}-${w.id}`} className="bg-sky-50/20 text-xs">
                    {picked && <td />}<td /><td className="py-1 pl-10 pr-2 text-slate-700">🏥 {w.name}</td><td className="text-center text-slate-400">{k.target}</td>
                    {years.map((y) => { const v = w.values[y], p = v ? passOf(k.target, v) : null; return <td key={y} className={`px-2 py-1 text-center tabular-nums ${p === true ? 'text-emerald-700' : p === false ? 'text-rose-600' : 'text-slate-400'}`}>{v ?? '—'}{w.details[y] && <span className="block whitespace-nowrap text-[10px] leading-tight text-slate-400">{w.details[y].split(' · ')[0].replace(/ คะแนน$/, '')}</span>}</td>; })}
                    <td className="px-2 py-1"><Spark t={trendOf(k.target, ys.map((y) => ({ year: y, v: numOf(w.values[y]) as number })))} /></td>
                    <td className="px-2 py-1 text-center font-bold">{wp === true ? <span className="text-emerald-700">✓ ผ่าน</span> : wp === false ? <span className="whitespace-nowrap text-rose-700">✗ ไม่ผ่าน</span> : '—'}</td>{showBench && <td />}
                  </tr>); }) : <tr><td colSpan={cols} className="py-2 pl-12 text-xs text-slate-400">ยังไม่มีผล Audit chart รายหอ</td></tr>)}
                </Fragment>); })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** ดูตัวอย่างก่อนดาวน์โหลด Excel (สีเหมือนหน้าจอ) */
function ExcelPreview({ title, dims, years, unit, fileName, onClose }: { title: string; dims: (NqaDim & { rows: Row[] })[]; years: number[]; unit: boolean; fileName: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [withBench, setWithBench] = useState(false); // ไฟล์สำหรับส่งผลของโรงพยาบาลให้ รพ.อื่น: ค่าเริ่มต้นไม่ใส่ผลเทียบเคียง
  const bench = !unit && withBench;
  const download = async () => {
    setBusy(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('KPI 6 มิติ', { views: [{ state: 'frozen', ySplit: 3 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
      const head = ['ลำดับ', 'ตัวชี้วัด', 'เป้าหมาย', 'สูตรการคำนวณ', ...years.map(String), 'Trend', 'ผล', ...(bench ? [`เทียบเคียง ${BENCH_NAME} ${BENCH_YEARS[2]}`] : [])];
      ws.columns = head.map((_, i) => ({ width: i === 1 ? 60 : i === 3 ? 40 : i === 0 ? 7 : 11 }));
      ws.mergeCells(1, 1, 1, head.length); ws.getCell(1, 1).value = title; ws.getCell(1, 1).font = { bold: true, size: 14 };
      ws.mergeCells(2, 1, 2, head.length); ws.getCell(2, 1).value = `Trend คิดจากปี 2567 ถึงปีล่าสุดที่มีผล · ผล = ผลปีล่าสุดเทียบเป้าหมาย · พิมพ์เมื่อ ${new Date().toLocaleDateString('th-TH')}`; ws.getCell(2, 1).font = { size: 10, color: { argb: 'FF64748B' } };
      const hr = ws.addRow(head);
      hr.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
      const fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });
      const border = { top: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } }, bottom: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } }, left: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } }, right: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } } };
      for (const d of dims) {
        const dr = ws.addRow([`มิติที่ ${d.no} ${d.name}`]); ws.mergeCells(dr.number, 1, dr.number, head.length);
        dr.getCell(1).font = { bold: true, color: { argb: 'FF581C87' } }; dr.getCell(1).fill = fill('FFF3E8FF');
        for (const k of d.rows) {
          const t = k.trend, trend = k.heading || !t ? '' : `${t.dir === 'up' ? '▲' : t.dir === 'down' ? '▼' : '●'} ${t.label}`;
          const r = ws.addRow([k.no, k.name, k.target, k.formula, ...years.map((y) => { const v = k.values[y] ?? ''; const n = numOf(v); return n !== null && !v.endsWith('%') ? n : v; }), trend, k.heading ? '' : k.pass === true ? 'ผ่าน' : k.pass === false ? 'ไม่ผ่าน' : '', ...(bench ? [k.bench[2]] : [])]);
          r.eachCell({ includeEmpty: true }, (c, col) => { c.border = border; c.alignment = { vertical: 'top', wrapText: col === 2 || col === 4, horizontal: col === 2 || col === 4 ? 'left' : 'center' }; c.font = { size: 10, bold: k.level === 1 && col === 2 }; });
          if (k.level === 2) r.getCell(2).alignment = { indent: 2, wrapText: true, vertical: 'top' };
          years.forEach((y, i) => { const v = k.values[y]; const p = v ? passOf(k.target, v) : null; if (p !== null) r.getCell(5 + i).fill = fill(p ? 'FFD1FAE5' : 'FFFFE4E6'); });
          years.forEach((y, i) => { if (k.detail[y]) r.getCell(5 + i).note = `ตัวตั้ง/ตัวหาร: ${k.detail[y]}`; });
          if (t && !k.heading) r.getCell(5 + years.length).font = { size: 10, bold: true, color: { argb: t.good === null ? 'FF64748B' : t.good ? 'FF059669' : 'FFE11D48' } };
          const pc = r.getCell(6 + years.length); if (k.pass !== null && !k.heading) { pc.fill = fill(k.pass ? 'FF059669' : 'FFE11D48'); pc.font = { size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; }
          if (k.heading) r.eachCell((c) => { c.fill = fill('FFF8FAFC'); });
        }
      }
      const buf = await wb.xlsx.writeBuffer();
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } finally { setBusy(false); }
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="ตัวอย่างก่อนดาวน์โหลด Excel" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-6">
      <div className="flex h-[92vh] w-full max-w-[96vw] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-slate-50 px-4 py-3">
          <div><p className="font-bold text-slate-800">ตัวอย่างก่อนดาวน์โหลด Excel</p><p className="text-xs text-slate-500">{title} · {dims.length === 6 ? 'ทุกหมวด' : `หมวด ${dims.map((d) => d.no).join(', ')}`}</p></div>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={download} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60">{busy ? 'กำลังสร้างไฟล์…' : '⬇️ ดาวน์โหลด Excel'}</button>
            <button type="button" onClick={onClose} className="rounded-xl bg-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-300">✕ ปิด</button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-b bg-slate-50/60 px-4 py-2 text-xs text-slate-600">
          <span>ไฟล์สำหรับส่งผลตัวชี้วัดของโรงพยาบาลให้โรงพยาบาลอื่น · {dims.reduce((t, d) => t + d.rows.length, 0)} ตัวชี้วัด</span>
          {!unit && <label className="flex items-center gap-1.5 font-semibold text-slate-700"><input type="checkbox" checked={withBench} onChange={(e) => setWithBench(e.target.checked)} /> ใส่คอลัมน์เทียบเคียง {BENCH_NAME}</label>}
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-5">
          <NqaTable dims={dims} years={years} unit={unit} edit={false} draft={{}} setDraft={() => {}} onSave={() => {}} noBench={!bench} />
        </div>
      </div>
    </div>
  );
}
