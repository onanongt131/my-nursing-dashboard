'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useCanExport } from '@/lib/roleContext';
import {
  DRUG_KEY, EXPENSE_COLS, WAGE_ROLES, EXPENSE_GROUPS, FY_MONTHS, MATERIAL_KEYS, MONTH_TH, PERSONNEL_MONEY_KEYS, SALARY_KINDS, SUPPLY_DEFAULTS,
  blank, emptyDoc, monthLabel, parseWorkbook, personKey, sum, validDoc,
  type BudgetDoc, type BudgetKind, type Role, type ExpenseDoc, type PeopleDoc, type RepairsDoc, type SuppliesDoc,
} from '@/lib/unitBudget';

// แท็บแผนงบประมาณของหน่วยงาน · หน้าแรก = รายจ่ายรายเดือน · หน้าเงินเดือนรายคนแสดงเฉพาะหัวหน้าหน่วยงาน (ตรวจซ้ำที่เซิร์ฟเวอร์)
const currentFy = () => { const d = new Date(); return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0); };
const PAGES: { kind: BudgetKind; label: string }[] = [
  { kind: 'expense', label: 'รายจ่ายรายเดือน' },
  { kind: 'salary', label: '🔒 เงินเดือน / ค่าวิชาชีพ' },
  { kind: 'wage', label: '🔒 เงินเดือนลูกจ้าง' },
  { kind: 'supplies', label: 'พัสดุห้องพิเศษ' },
  { kind: 'repairs', label: 'รายการส่งซ่อม' },
];
const KIND_NAME: Record<BudgetKind, string> = { expense: 'รายจ่ายรายเดือน', salary: 'เงินเดือน / ค่าวิชาชีพ', wage: 'เงินเดือนลูกจ้าง', supplies: 'พัสดุห้องพิเศษ', repairs: 'รายการส่งซ่อม' };
const fmt = (v: number | null | undefined) => (v === null || v === undefined || v === 0 ? '' : v.toLocaleString('th-TH', { maximumFractionDigits: 2 }));
const parse = (s: string) => { if (s.trim() === '') return null; const n = Number(s.replace(/,/g, '')); return Number.isFinite(n) ? n : null; };
const th = 'border border-slate-200 bg-slate-50 px-1 py-1 text-center text-[11px] font-semibold leading-tight text-slate-600';
const td = 'border border-slate-200 px-0.5 py-0.5 text-right text-xs tabular-nums';

function Cell({ value, onChange, edit, wide }: { value: number | null | undefined; onChange: (v: number | null) => void; edit: boolean; wide?: boolean }) {
  const [txt, setTxt] = useState<string | null>(null);
  if (!edit) return <span className="block px-1">{fmt(value)}</span>;
  return <input inputMode="decimal" value={txt ?? (value ?? '').toString()} onFocus={() => setTxt((value ?? '').toString())}
    onChange={(e) => setTxt(e.target.value)} onBlur={() => { if (txt !== null) onChange(parse(txt)); setTxt(null); }}
    className={`${wide ? 'w-full min-w-[3.5rem]' : 'w-full min-w-[2rem]'} rounded border border-transparent bg-transparent px-1 py-0.5 text-right hover:border-slate-200 focus:border-emerald-400 focus:bg-white focus:outline-none`} />;
}

export default function UnitBudgetTab({ departmentId, departmentName }: { departmentId: string; departmentName?: string }) {
  const canExport = useCanExport();
  const [year, setYear] = useState(currentFy);
  const [page, setPage] = useState<BudgetKind>('expense');
  const [loaded, setLoaded] = useState<{ kind: BudgetKind; doc: BudgetDoc } | null>(null);
  // ใช้ข้อมูลเฉพาะเมื่อเป็นของหน้าที่เปิดอยู่ (ตอนสลับหน้า ข้อมูลหน้าเดิมยังค้างจนกว่าจะโหลดเสร็จ)
  const doc = loaded && loaded.kind === page ? loaded.doc : null;
  const setDoc = (d: BudgetDoc | null, kind: BudgetKind = page) => setLoaded(d ? { kind, doc: d } : null);
  const [meta, setMeta] = useState({ loaded: false, ready: true, canEdit: false, canSalary: false, selfName: null as string | null, updatedAt: null as string | null });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (kind: BudgetKind, fy: number) => {
    setMeta((m) => ({ ...m, loaded: false })); setDoc(null); setDirty(false); setError('');
    const r = await fetch(`/api/unit-budget?department_id=${departmentId}&year=${fy}&kind=${kind}`, { cache: 'no-store' });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) { setError(b.error || 'โหลดข้อมูลไม่สำเร็จ'); setMeta((m) => ({ ...m, loaded: true })); if (r.status === 403 && SALARY_KINDS.includes(kind)) setPage('expense'); return; }
    setDoc(b.content && validDoc(kind, b.content) ? b.content : emptyDoc(kind), kind);
    setMeta({ loaded: true, ready: !!b.ready, canEdit: !!b.canEdit, canSalary: !!b.canSalary, selfName: typeof b.selfName === 'string' ? b.selfName : null, updatedAt: b.updatedAt ?? null });
  }, [departmentId]);
  useEffect(() => { void load(page, year); }, [load, page, year]);

  const put = async (kind: BudgetKind, content: BudgetDoc) => {
    const r = await fetch('/api/unit-budget', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: Number(departmentId), year, kind, content }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
  };
  const save = async () => {
    if (!doc) return;
    setBusy(true); setError('');
    try { await put(page, doc); if (page === 'expense') await load(page, year); else { setDirty(false); setMeta((m) => ({ ...m, updatedAt: new Date().toISOString() })); } setNotice(page === 'salary' ? 'บันทึกแล้ว · ปรับยอดเงินเดือน ค่าวิชาชีพ และ พตส. ในหน้ารายจ่ายรายเดือนแล้ว' : 'บันทึกแล้ว'); }
    catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); }
    setBusy(false);
  };
  const change = (next: BudgetDoc) => { setDoc(next); setDirty(true); setNotice(''); };
  const go = (kind: BudgetKind) => { if (dirty && !confirm('มีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกจากหน้านี้?')) return; setPage(kind); };
  const goYear = (fy: number) => { if (dirty && !confirm('มีข้อมูลที่ยังไม่ได้บันทึก ต้องการเปลี่ยนปี?')) return; setYear(fy); };

  /** นำเข้าจากไฟล์ตามแบบฟอร์ม "รายจ่าย" · บันทึกเฉพาะหน้าที่มีสิทธิ์ */
  const importFile = async (file: File) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const found = parseWorkbook(wb.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: null }) })), page);
      const kinds = (Object.keys(found) as BudgetKind[]).filter((k) => !SALARY_KINDS.includes(k) || meta.canSalary);
      if (!kinds.length) throw new Error(Object.keys(found).length ? 'ไฟล์มีเฉพาะชีตเงินเดือน ซึ่งบัญชีนี้ไม่มีสิทธิ์นำเข้า' : `ไม่พบชีตตามแบบฟอร์ม — ชื่อชีตในไฟล์: ${wb.SheetNames.join(', ')} · ชื่อชีตต้องขึ้นต้นด้วย รายจ่าย / เงินเดือนค่าวิชาชีพ / เงินเดือนลูกจ้าง / พัสดุ / รายการส่งซ่อม (หรือไฟล์มีชีตเดียว ระบบจะอ่านเป็นหน้าที่เปิดอยู่)`);
      // หน้าเงินเดือนที่ไฟล์มีแต่รายชื่อ (ไม่มีตัวเลข) → เพิ่มเฉพาะรายชื่อที่ยังไม่มี ไม่ลบ/ไม่แทนเงินเดือนเดิม
      const namesOnly = (k: BudgetKind) => SALARY_KINDS.includes(k) && (found[k] as PeopleDoc).people.every((p) => p.months.every((v) => v === null) && !p.pts && !p.pos);
      const merge = kinds.filter(namesOnly), replace = kinds.filter((k) => !namesOnly(k));
      if (!confirm([`นำเข้าข้อมูลปีงบ ${year} จากไฟล์`, ...(replace.length ? [`แทนข้อมูลเดิมของหน้า:\n• ${replace.map((k) => KIND_NAME[k]).join('\n• ')}`] : []), ...(merge.length ? [`เพิ่มเฉพาะรายชื่อที่ยังไม่มี (ไม่แก้เงินเดือนเดิม) ในหน้า:\n• ${merge.map((k) => KIND_NAME[k]).join('\n• ')}`] : [])].join('\n'))) { setBusy(false); return; }
      const done: string[] = [];
      for (const k of replace) { if (validDoc(k, found[k])) { await put(k, found[k]!); done.push(KIND_NAME[k]); } }
      for (const k of merge) {
        const r = await fetch(`/api/unit-budget?department_id=${departmentId}&year=${year}&kind=${k}`, { cache: 'no-store' });
        const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b.error || 'อ่านข้อมูลเดิมไม่สำเร็จ');
        const cur = (b.content && validDoc(k, b.content) ? b.content : emptyDoc(k)) as PeopleDoc;
        const have = new Set(cur.people.map((p) => personKey(p.name)));
        const add = (found[k] as PeopleDoc).people.filter((p) => p.name.trim() && !have.has(personKey(p.name)) && (have.add(personKey(p.name)), true));
        const next: PeopleDoc = { ...cur, people: [...cur.people, ...add].slice(0, 200) };
        if (add.length && validDoc(k, next)) await put(k, next);
        done.push(`${KIND_NAME[k]} (เพิ่ม ${add.length} รายชื่อ${add.length < (found[k] as PeopleDoc).people.length ? ` · มีอยู่แล้ว ${(found[k] as PeopleDoc).people.length - add.length}` : ''})`);
      }
      setNotice(`นำเข้าแล้ว: ${done.join(', ')}`);
      await load(page, year);
    } catch (e) { setError(e instanceof Error ? e.message : 'นำเข้าไม่สำเร็จ'); }
    setBusy(false);
  };

  const exportExcel = async () => {
    if (!doc) return;
    const XLSX = await import('xlsx');
    const rows: (string | number | null)[][] = [[`${KIND_NAME[page]} ${departmentName ?? ''} ปีงบประมาณ ${year}`]];
    if (page === 'expense') {
      const d = doc as ExpenseDoc;
      rows.push(['รายการ', ...EXPENSE_GROUPS.flatMap((g) => g.cols.map((c, i) => (i ? '' : g.label))), 'รวมค่าใช้จ่ายทั้งหมด', 'ค่ายา (Stock ward)']);
      rows.push(['', ...EXPENSE_COLS.map((c) => c.label), '', '']);
      FY_MONTHS.forEach((m, i) => rows.push([monthLabel(m, year), ...EXPENSE_COLS.map((c) => d.values[c.key]?.[i] ?? null), MATERIAL_KEYS.reduce((t, k) => t + (d.values[k]?.[i] ?? 0), 0), d.values[DRUG_KEY]?.[i] ?? null]));
      rows.push(['รวม', ...EXPENSE_COLS.map((c) => sum(d.values[c.key])), MATERIAL_KEYS.reduce((t, k) => t + sum(d.values[k]), 0), sum(d.values[DRUG_KEY])]);
    } else if (page === 'salary' || page === 'wage') {
      const d = doc as PeopleDoc;
      rows.push(['รายชื่อ', ...(page === 'wage' ? ['ตำแหน่ง'] : []), ...FY_MONTHS.map((m) => MONTH_TH[m]), 'Total', ...(page === 'salary' ? ['พตส.', 'ปจต (ค่าวิชาชีพ)'] : [])]);
      d.people.forEach((p) => rows.push([p.name, ...(page === 'wage' ? [WAGE_ROLES.find((r) => r.key === (p.role ?? 'wk'))!.label] : []), ...p.months, sum(p.months), ...(page === 'salary' ? [p.pts ?? null, p.pos ?? null] : [])]));
    } else if (page === 'supplies') {
      const d = doc as SuppliesDoc;
      for (const m of FY_MONTHS) {
        const items = d.months[m]; if (!items?.length) continue;
        rows.push([monthLabel(m, year), ...Array.from({ length: 31 }, (_, i) => i + 1), 'รวม']);
        items.forEach((it) => rows.push([it.name, ...it.days, sum(it.days)]));
      }
    } else {
      const d = doc as RepairsDoc;
      rows.push(['เลขที่ใบส่งซ่อม', 'อาการที่เสีย', 'ราคาค่าวัสดุ', 'ค่าแรง', 'ค่าดำเนินการ', 'รวม', 'หมายเหตุ']);
      d.rows.forEach((r) => rows.push([r.no, r.problem, r.material, r.labor, r.ops, (r.material ?? 0) + (r.labor ?? 0) + (r.ops ?? 0), r.note]));
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), KIND_NAME[page].replace(/[/\\?*[\]:]/g, '-').slice(0, 31));
    XLSX.writeFile(wb, `${KIND_NAME[page].replace(/\s*\/\s*/g, '_')}_${departmentName ?? departmentId}_${year}.xlsx`);
  };

  const years = Array.from({ length: 5 }, (_, i) => currentFy() - 2 + i);
  const edit = meta.canEdit && meta.ready;
  const pages = PAGES.filter((p) => !SALARY_KINDS.includes(p.kind) || meta.canSalary || !!meta.selfName);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-slate-900">แผนงบประมาณ {departmentName} ปีงบประมาณ {year}</h3>
          <p className="text-xs text-slate-500">ตามแบบฟอร์มรายจ่ายหอผู้ป่วย{meta.updatedAt ? ` · บันทึกล่าสุด ${new Date(meta.updatedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</p>
        </div>
        <select value={year} onChange={(e) => goYear(Number(e.target.value))} aria-label="ปีงบประมาณ" className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm">{years.map((y) => <option key={y} value={y}>ปีงบ {y}</option>)}</select>
        {edit && <label className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50" title="ไฟล์ตามแบบฟอร์ม รายจ่าย / เงินเดือน / พัสดุ / รายการส่ง">
          ⬆ นำเข้าจาก Excel<input type="file" accept=".xlsx,.xls" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f); }} />
        </label>}
        {doc && canExport && <><button type="button" onClick={exportExcel} className="rounded-lg border border-emerald-200 px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">⬇ ส่งออก Excel</button></>}
        {edit && <button type="button" onClick={save} disabled={busy || !dirty} className="rounded-lg bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'กำลังบันทึก…' : dirty ? 'บันทึก' : 'บันทึกแล้ว'}</button>}
      </div>

      <div role="tablist" className="flex flex-wrap gap-1.5">
        {pages.map((p) => <button key={p.kind} type="button" role="tab" aria-selected={page === p.kind} onClick={() => go(p.kind)}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${page === p.kind ? 'bg-emerald-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>{p.label}</button>)}
      </div>

      {!meta.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">ยังไม่มีตารางแผนงบประมาณ — ผู้ดูแลระบบรันไฟล์ <code>supabase/unit_budgets.sql</code> ใน Supabase ก่อน</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {meta.loaded && meta.ready && !meta.canEdit && <p className="text-xs text-slate-500">ดูได้อย่างเดียว · {SALARY_KINDS.includes(page) ? 'หัวหน้าหน่วยงาน' : 'บุคลากรของหน่วยงาน'}เป็นผู้กรอกข้อมูลหน้านี้</p>}
      {SALARY_KINDS.includes(page) && <p className="text-xs text-slate-500">🔒 {meta.selfName && !meta.canSalary ? `แสดงเฉพาะเงินเดือนของคุณ (${meta.selfName}) · ` : ''}ข้อมูลเงินเดือนรายคน เห็นได้เฉพาะหัวหน้าหน่วยงาน ผู้ดูแลระบบ และหัวหน้าพยาบาล</p>}

      {!meta.loaded || !doc ? <p className="rounded-2xl bg-white p-8 text-center text-sm text-slate-400 shadow-sm">กำลังโหลด…</p>
        : page === 'expense' ? <Expense d={doc as ExpenseDoc} year={year} edit={edit} onChange={change} />
        : page === 'salary' || page === 'wage' ? <People d={doc as PeopleDoc} extra={page === 'salary'} edit={edit} self={meta.canSalary ? null : meta.selfName} onChange={change} />
        : page === 'supplies' ? <Supplies d={doc as SuppliesDoc} year={year} edit={edit} onChange={change} />
        : <Repairs d={doc as RepairsDoc} edit={edit} onChange={change} />}
    </div>
  );
}

function Card({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className={`rounded-xl px-4 py-3 ring-1 ${tone}`}><p className="text-xs font-semibold opacity-80">{label}</p><p className="text-lg font-bold tabular-nums">{value.toLocaleString('th-TH', { maximumFractionDigits: 2 })} <span className="text-xs font-normal">บาท</span></p></div>;
}

function Expense({ d, year, edit, onChange }: { d: ExpenseDoc; year: number; edit: boolean; onChange: (d: ExpenseDoc) => void }) {
  const v = (k: string, i: number) => d.values[k]?.[i] ?? null;
  const set = (k: string, i: number, val: number | null) => { const arr = [...(d.values[k] ?? blank(12))]; arr[i] = val; onChange({ ...d, values: { ...d.values, [k]: arr } }); };
  const matRow = (i: number) => MATERIAL_KEYS.reduce((t, k) => t + (v(k, i) ?? 0), 0);
  const totals = useMemo(() => ({
    personnel: PERSONNEL_MONEY_KEYS.reduce((t, k) => t + sum(d.values[k]), 0),
    material: MATERIAL_KEYS.reduce((t, k) => t + sum(d.values[k]), 0),
    drug: sum(d.values[DRUG_KEY]),
  }), [d]);
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-4">
        <Card label="ค่าบุคลากร (เงินเดือน ค่าวิชาชีพ OT ค่าเวร)" value={totals.personnel} tone="bg-sky-50 text-sky-900 ring-sky-100" />
        <Card label="รวมค่าใช้จ่ายทั้งหมด (วัสดุ–งานช่าง)" value={totals.material} tone="bg-amber-50 text-amber-900 ring-amber-100" />
        <Card label="ค่ายา (Stock ward)" value={totals.drug} tone="bg-violet-50 text-violet-900 ring-violet-100" />
        <Card label="รวมทั้งสิ้น" value={totals.personnel + totals.material + totals.drug} tone="bg-emerald-50 text-emerald-900 ring-emerald-100" />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="table-fixed border-collapse text-sm" style={{ width: `${7 + EXPENSE_COLS.reduce((t, c) => t + (c.money ? 4.5 : 2.75), 0) + 9.5}rem` }}>
          {/* ความกว้างคอลัมน์: เงิน 4.5rem · จำนวนเวร 2.75rem · หัวคอลัมน์ขึ้นบรรทัดใหม่ได้ */}
          <colgroup><col style={{ width: '7rem' }} />{EXPENSE_COLS.map((c) => <col key={c.key} style={{ width: c.money ? '4.5rem' : '2.75rem' }} />)}<col style={{ width: '5rem' }} /><col style={{ width: '4.5rem' }} /></colgroup>
          <thead>
            <tr>
              <th rowSpan={2} className={`${th} sticky left-0 z-10`}>รายการ</th>
              {EXPENSE_GROUPS.map((g) => (g.cols.length === 1 && !g.cols[0].label
                ? <th key={g.key} rowSpan={2} className={th}>{g.label}</th>
                : <th key={g.key} colSpan={g.cols.length} className={`${th} ${g.key === 'rn' ? 'bg-sky-50' : ''}`}>{g.label}</th>))}
              <th rowSpan={2} className={`${th} bg-amber-50`}>รวมค่าใช้จ่ายทั้งหมด</th>
              <th rowSpan={2} className={`${th} bg-violet-50`}>ค่ายา<br />(Stock ward)</th>
            </tr>
            <tr>{EXPENSE_GROUPS.filter((g) => !(g.cols.length === 1 && !g.cols[0].label)).flatMap((g) => g.cols.map((c) => <th key={c.key} className={`${th} font-normal`}>{c.label}</th>))}</tr>
          </thead>
          <tbody>
            {FY_MONTHS.map((m, i) => (
              <tr key={m} className="hover:bg-slate-50/60">
                <th scope="row" className="sticky left-0 z-10 truncate border border-slate-200 bg-white px-2 py-1 text-left text-xs font-semibold text-slate-700">{monthLabel(m, year)}</th>
                {EXPENSE_COLS.map((c) => { const linked = !!d.linked?.includes(c.key); return <td key={c.key} title={linked ? 'ดึงจากหน้าเงินเดือน / ค่าวิชาชีพ' : undefined} className={`${td} ${linked ? 'bg-sky-50/70 text-sky-900' : c.money ? '' : 'bg-slate-50/50 text-slate-500'}`}><Cell value={v(c.key, i)} edit={edit && !linked} wide={c.money} onChange={(x) => set(c.key, i, x)} /></td>; })}
                <td className={`${td} bg-amber-50/60 px-2 font-semibold`}>{fmt(matRow(i))}</td>
                <td className={`${td} bg-violet-50/40`}><Cell value={v(DRUG_KEY, i)} edit={edit} wide onChange={(x) => set(DRUG_KEY, i, x)} /></td>
              </tr>
            ))}
            <tr className="bg-slate-100 font-bold">
              <th scope="row" className="sticky left-0 z-10 border border-slate-200 bg-slate-100 px-2 py-1.5 text-left text-xs">รวม</th>
              {EXPENSE_COLS.map((c) => <td key={c.key} className={`${td} px-2`}>{fmt(sum(d.values[c.key]))}</td>)}
              <td className={`${td} bg-amber-100 px-2`}>{fmt(totals.material)}</td>
              <td className={`${td} bg-violet-100 px-2`}>{fmt(totals.drug)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <label className="block text-xs font-semibold text-slate-600">หมายเหตุ
        <textarea value={d.note} readOnly={!edit} onChange={(e) => onChange({ ...d, note: e.target.value.slice(0, 4000) })} rows={2} placeholder={edit ? 'เช่น งบ covid, รายละเอียดงานซ่อม' : ''} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal" />
      </label>
      <p className="text-xs text-slate-400">{d.linked?.length ? 'ช่องสีฟ้า = เงินเดือน (และค่าวิชาชีพ / พตส. ของพยาบาลวิชาชีพ) ดึงจากหน้าเงินเดือนและหน้าเงินเดือนลูกจ้าง · ' : 'เงินเดือนแต่ละตำแหน่งจะดึงจากหน้าเงินเดือนอัตโนมัติเมื่อหัวหน้าลงข้อมูล · '}ช่องสีเทา = จำนวนเวร (เวร OT, เวรบ่าย/ดึก) (ไม่นับรวมเป็นเงิน) · &quot;รวมค่าใช้จ่ายทั้งหมด&quot; นับวัสดุงานบ้านถึงงานช่าง ตามไฟล์เดิม</p>
    </div>
  );
}

/** ความกว้างคอลัมน์หน้าเงินเดือน (rem): ชื่อ · 12 เดือน · Total · (พตส. · ปจต) · ลบ */
/** หน้าเงินเดือน (extra) = พยาบาลวิชาชีพ มี พตส./ปจต · หน้าลูกจ้าง = มีคอลัมน์ตำแหน่ง PN / NA / พนักงานประจำหอ */
const peopleCols = (extra: boolean, edit: boolean) => [11, ...(!extra ? [6.5] : []), ...FY_MONTHS.map(() => 4.5), 5.5, ...(extra ? [4, 4.5] : []), ...(edit ? [2.5] : [])];

/** self = บุคลากร: เห็นและแก้ได้เฉพาะแถวของตนเอง (ชื่อล็อกตามบัญชี เพิ่มได้ 1 แถว) */
function People({ d, extra, edit, self, onChange }: { d: PeopleDoc; extra: boolean; edit: boolean; self: string | null; onChange: (d: PeopleDoc) => void }) {
  const setP = (i: number, p: Partial<PeopleDoc['people'][number]>) => onChange({ people: d.people.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const monthTotal = (i: number) => d.people.reduce((t, p) => t + (p.months[i] ?? 0), 0);
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="table-fixed border-collapse text-sm" style={{ width: `${peopleCols(extra, edit).reduce((a, b) => a + b, 0)}rem` }}><colgroup>{peopleCols(extra, edit).map((w, k) => <col key={k} style={{ width: `${w}rem` }} />)}</colgroup>
          <thead>
            <tr><th rowSpan={2} className={`${th} sticky left-0 z-10`}>รายชื่อ</th>{!extra && <th rowSpan={2} className={th}>ตำแหน่ง</th>}<th colSpan={13} className={th}>เงินเดือน</th>
              {extra && <><th rowSpan={2} className={th}>พตส.<br /><span className="font-normal">/เดือน</span></th><th rowSpan={2} className={th}>ปจต<br /><span className="font-normal">(ค่าวิชาชีพ)/เดือน</span></th></>}{edit && <th rowSpan={2} className={th} />}</tr>
            <tr>{FY_MONTHS.map((m) => <th key={m} className={`${th} font-normal`}>{MONTH_TH[m]}</th>)}<th className={th}>Total</th></tr>
          </thead>
          <tbody>
            {d.people.map((p, i) => (
              <tr key={i}>
                <td className="sticky left-0 z-10 border border-slate-200 bg-white px-1">{edit && !self ? <input value={p.name} onChange={(e) => setP(i, { name: e.target.value.slice(0, 200) })} className="w-full rounded px-1 py-0.5 text-xs focus:bg-slate-50 focus:outline-none" placeholder="ชื่อ-สกุล" /> : <span className="block truncate px-1 text-xs">{p.name}</span>}</td>
                {!extra && <td className="border border-slate-200 px-0.5 text-xs">{edit
                  ? <select value={p.role ?? 'wk'} onChange={(e) => setP(i, { role: e.target.value as Role })} className="w-full bg-transparent py-0.5 text-xs focus:outline-none">{WAGE_ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
                  : <span className="block truncate px-1">{WAGE_ROLES.find((r) => r.key === (p.role ?? 'wk'))?.label}</span>}</td>}
                {p.months.map((v, j) => <td key={j} className={td}><Cell value={v} edit={edit} wide onChange={(x) => setP(i, { months: p.months.map((y, k) => (k === j ? x : y)) })} /></td>)}
                <td className={`${td} bg-slate-50 px-2 font-semibold`}>{fmt(sum(p.months))}</td>
                {extra && <><td className={td}><Cell value={p.pts ?? null} edit={edit} onChange={(x) => setP(i, { pts: x })} /></td><td className={td}><Cell value={p.pos ?? null} edit={edit} onChange={(x) => setP(i, { pos: x })} /></td></>}
                {edit && <td className="border border-slate-200 px-1 text-center"><button type="button" onClick={() => onChange({ people: d.people.filter((_, j) => j !== i) })} className="text-xs text-rose-600 hover:underline">ลบ</button></td>}
              </tr>
            ))}
            {!d.people.length && <tr><td colSpan={peopleCols(extra, edit).length} className="border border-slate-200 px-3 py-4 text-center text-slate-400">{self ? `ยังไม่มีข้อมูลของ ${self}${edit ? ' — กด ✚ เพิ่มข้อมูลของฉัน ด้านล่าง' : ''}` : `ยังไม่มีรายชื่อ${edit ? ' — กด ✚ เพิ่มรายชื่อ ด้านล่าง หรือ ⬆ นำเข้าจาก Excel ด้านบน' : ''}`}</td></tr>}
            <tr className="bg-slate-100 font-bold">
              <th scope="row" colSpan={extra ? 1 : 2} className="sticky left-0 z-10 border border-slate-200 bg-slate-100 px-2 py-1.5 text-left text-xs">รวม ({d.people.length} คน)</th>
              {FY_MONTHS.map((_, i) => <td key={i} className={`${td} px-2`}>{fmt(monthTotal(i))}</td>)}
              <td className={`${td} px-2`}>{fmt(d.people.reduce((t, p) => t + sum(p.months), 0))}</td>
              {extra && <><td className={`${td} px-2`}>{fmt(d.people.reduce((t, p) => t + (p.pts ?? 0), 0))}</td><td className={`${td} px-2`}>{fmt(d.people.reduce((t, p) => t + (p.pos ?? 0), 0))}</td></>}
              {edit && <td className="border border-slate-200" />}
            </tr>
          </tbody>
        </table>
      </div>
      {edit && <div className="flex flex-wrap items-center gap-3 text-xs">
        {(!self || !d.people.length) && <button type="button" onClick={() => onChange({ people: [...d.people, { name: self ?? '', months: blank(12), ...(extra ? { pts: null, pos: null } : { role: 'wk' as const }) }] })} className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100">{self ? '✚ เพิ่มข้อมูลของฉัน' : '✚ เพิ่มรายชื่อ'}</button>}
        <span className="text-slate-400">เคล็ดลับ: กรอกเดือน ต.ค. แล้วกด</span>
        <button type="button" onClick={() => onChange({ people: d.people.map((p) => ({ ...p, months: p.months.map((v, i) => (i === 0 ? v : v ?? p.months[0])) })) })} className="font-semibold text-sky-700 hover:underline">คัดลอกเงินเดือน ต.ค. ไปเดือนที่ว่าง</button>
      </div>}
    </div>
  );
}

function Supplies({ d, year, edit, onChange }: { d: SuppliesDoc; year: number; edit: boolean; onChange: (d: SuppliesDoc) => void }) {
  const [month, setMonth] = useState(() => { const m = new Date().getMonth() + 1; return m; });
  const prevM = FY_MONTHS[FY_MONTHS.indexOf(month) - 1];
  // เดือนที่ยังไม่เคยกรอก: แสดงรายการตั้งต้นไว้ให้เลย (รายการเดียวกับเดือนก่อน หรือ 10 รายการตามแบบฟอร์ม) · บันทึกเมื่อกรอก
  const items = d.months[month] ?? (prevM && d.months[prevM]?.length ? d.months[prevM] : SUPPLY_DEFAULTS.map((name) => ({ name }))).map((x) => ({ name: x.name, days: blank(31) }));
  const calYear = (month >= 10 ? year - 1 : year) - 543;
  const days = new Date(calYear, month, 0).getDate();
  const setItems = (next: typeof items) => onChange({ months: { ...d.months, [month]: next } });
  const setDay = (i: number, j: number, v: number | null) => setItems(items.map((it, k) => (k === i ? { ...it, days: it.days.map((x, q) => (q === j ? v : x)) } : it)));
  const names = [...new Set(FY_MONTHS.flatMap((m) => (d.months[m] ?? []).map((it) => it.name)))];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1">{FY_MONTHS.map((m) => <button key={m} type="button" onClick={() => setMonth(m)} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${month === m ? 'bg-slate-800 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}>{MONTH_TH[m]}{d.months[m]?.length ? ' •' : ''}</button>)}</div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="table-fixed border-collapse text-sm" style={{ width: `${10 + days * 2.25 + 4 + (edit ? 2.5 : 0)}rem` }}><colgroup>{[10, ...Array.from({ length: days }, () => 2.25), 4, ...(edit ? [2.5] : [])].map((w, k) => <col key={k} style={{ width: `${w}rem` }} />)}</colgroup>
          <thead><tr><th className={`${th} sticky left-0 z-10`}>{monthLabel(month, year)}</th>{Array.from({ length: days }, (_, j) => <th key={j} className={`${th} w-9 font-normal`}>{j + 1}</th>)}<th className={th}>รวม</th>{edit && <th className={th} />}</tr></thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={i}>
                <td className="sticky left-0 z-10 border border-slate-200 bg-white px-1">{edit ? <input value={it.name} onChange={(e) => setItems(items.map((x, k) => (k === i ? { ...x, name: e.target.value.slice(0, 200) } : x)))} className="w-full rounded px-1 py-0.5 text-xs focus:bg-slate-50 focus:outline-none" /> : <span className="px-1">{it.name}</span>}</td>
                {it.days.slice(0, days).map((v, j) => <td key={j} className="border border-slate-200 p-0 text-right tabular-nums">{edit
                  ? <input inputMode="decimal" value={v ?? ''} onChange={(e) => setDay(i, j, parse(e.target.value))} className="w-full bg-transparent px-0.5 py-0.5 text-right text-xs focus:bg-emerald-50 focus:outline-none" />
                  : <span className="block px-1">{fmt(v)}</span>}</td>)}
                <td className={`${td} bg-slate-50 px-2 font-semibold`}>{fmt(sum(it.days))}</td>
                {edit && <td className="border border-slate-200 px-1 text-center"><button type="button" onClick={() => setItems(items.filter((_, k) => k !== i))} className="text-xs text-rose-600 hover:underline">ลบ</button></td>}
              </tr>
            ))}
            {!items.length && <tr><td colSpan={days + 3} className="border border-slate-200 px-3 py-4 text-center text-slate-400">ยังไม่มีรายการของเดือนนี้</td></tr>}
          </tbody>
        </table>
      </div>
      {edit && <div className="flex flex-wrap gap-3 text-xs">
        <button type="button" onClick={() => setItems([...items, { name: '', days: blank(31) }])} className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100">✚ เพิ่มรายการ</button>

      </div>}
      {names.length > 0 && <details className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm" open>
        <summary className="cursor-pointer text-sm font-bold text-slate-700">สรุปจำนวนใช้ทั้งปี</summary>
        <div className="mt-2 overflow-x-auto"><table className="table-fixed border-collapse text-sm" style={{ width: `${10 + 12 * 3.5 + 4}rem` }}><colgroup>{[10, ...FY_MONTHS.map(() => 3.5), 4].map((w, k) => <col key={k} style={{ width: `${w}rem` }} />)}</colgroup>
          <thead><tr><th className={th}>รายการ</th>{FY_MONTHS.map((m) => <th key={m} className={`${th} font-normal`}>{MONTH_TH[m]}</th>)}<th className={th}>รวม</th></tr></thead>
          <tbody>{names.map((n) => { const row = FY_MONTHS.map((m) => sum((d.months[m] ?? []).find((x) => x.name === n)?.days)); return (
            <tr key={n}><td className="border border-slate-200 px-2 py-1">{n}</td>{row.map((v, i) => <td key={i} className={`${td} px-2`}>{fmt(v)}</td>)}<td className={`${td} bg-slate-50 px-2 font-semibold`}>{fmt(row.reduce((a, b) => a + b, 0))}</td></tr>); })}</tbody>
        </table></div>
      </details>}
    </div>
  );
}

function Repairs({ d, edit, onChange }: { d: RepairsDoc; edit: boolean; onChange: (d: RepairsDoc) => void }) {
  const setR = (i: number, r: Partial<RepairsDoc['rows'][number]>) => onChange({ rows: d.rows.map((x, j) => (j === i ? { ...x, ...r } : x)) });
  const total = (r: RepairsDoc['rows'][number]) => (r.material ?? 0) + (r.labor ?? 0) + (r.ops ?? 0);
  const txt = (v: string, on: (s: string) => void, w: string, max: number) => (edit ? <input value={v} onChange={(e) => on(e.target.value.slice(0, max))} className="w-full rounded px-1 py-0.5 text-xs focus:bg-slate-50 focus:outline-none" /> : <span className="px-1">{v}</span>);
  const col = (k: 'material' | 'labor' | 'ops') => d.rows.reduce((t, r) => t + (r[k] ?? 0), 0);
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="table-fixed border-collapse text-sm" style={{ width: `${63 + (edit ? 2.5 : 0)}rem` }}><colgroup>{[3, 8, 18, 5.5, 5, 5.5, 5.5, 12, ...(edit ? [2.5] : [])].map((w, k) => <col key={k} style={{ width: `${w}rem` }} />)}</colgroup>
          <thead><tr>{['ลำดับ', 'เลขที่ใบส่งซ่อม', 'อาการที่เสีย', 'ราคาค่าวัสดุ', 'ค่าแรง', 'ค่าดำเนินการ', 'รวม', 'หมายเหตุ'].map((h) => <th key={h} className={th}>{h}</th>)}{edit && <th className={th} />}</tr></thead>
          <tbody>
            {d.rows.map((r, i) => (
              <tr key={i}>
                <td className="border border-slate-200 px-2 text-center text-xs text-slate-400">{i + 1}</td>
                <td className="border border-slate-200 px-1">{txt(r.no, (s) => setR(i, { no: s }), 'w-28', 100)}</td>
                <td className="border border-slate-200 px-1">{txt(r.problem, (s) => setR(i, { problem: s }), 'w-72', 1000)}</td>
                <td className={td}><Cell value={r.material} edit={edit} wide onChange={(x) => setR(i, { material: x })} /></td>
                <td className={td}><Cell value={r.labor} edit={edit} wide onChange={(x) => setR(i, { labor: x })} /></td>
                <td className={td}><Cell value={r.ops} edit={edit} wide onChange={(x) => setR(i, { ops: x })} /></td>
                <td className={`${td} bg-slate-50 px-2 font-semibold`}>{fmt(total(r))}</td>
                <td className="border border-slate-200 px-1">{txt(r.note, (s) => setR(i, { note: s }), 'w-48', 1000)}</td>
                {edit && <td className="border border-slate-200 px-1 text-center"><button type="button" onClick={() => onChange({ rows: d.rows.filter((_, j) => j !== i) })} className="text-xs text-rose-600 hover:underline">ลบ</button></td>}
              </tr>
            ))}
            {!d.rows.length && <tr><td colSpan={9} className="border border-slate-200 px-3 py-4 text-center text-slate-400">ยังไม่มีรายการส่งซ่อม</td></tr>}
            <tr className="bg-slate-100 font-bold"><td colSpan={3} className="border border-slate-200 px-2 py-1.5 text-xs">รวม {d.rows.length} รายการ</td>
              <td className={`${td} px-2`}>{fmt(col('material'))}</td><td className={`${td} px-2`}>{fmt(col('labor'))}</td><td className={`${td} px-2`}>{fmt(col('ops'))}</td>
              <td className={`${td} px-2`}>{fmt(col('material') + col('labor') + col('ops'))}</td><td colSpan={edit ? 2 : 1} className="border border-slate-200" /></tr>
          </tbody>
        </table>
      </div>
      {edit && <button type="button" onClick={() => onChange({ rows: [...d.rows, { no: '', problem: '', material: null, labor: null, ops: null, note: '' }] })} className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">✚ เพิ่มรายการส่งซ่อม</button>}
    </div>
  );
}
