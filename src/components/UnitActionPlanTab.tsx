'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PlanDoc } from '@/lib/planSeed';
import type { AutoSeries } from '@/app/api/unit-action-plan/auto/route';
import { FY_MONTHS, MONTH_TH, draftUnitPlanFrom, unitKpiFromPlan, unitKpisFromPlan, planKeyFor, groupBySub, groupsOf, meetsTarget, autoKeyOf, AUTO_LABEL, kpiCode, sectionFromPlan, subOf, type UnitActivity, type UnitKpi, type UnitPlan, type UnitSection } from '@/lib/unitPlan';
import { useCanExport } from '@/lib/roleContext';

// แท็บแผนปฏิบัติการของหน่วยงาน · อ้างอิงยุทธศาสตร์/กลยุทธ์/ตัวชี้วัดจากแผนยุทธศาสตร์กลุ่มการ (nso_documents key=plan)
/** ลำดับปีในช่วงแผน (ใช้เลือกค่าเป้าหมายรายปี) */
const fyIndex = (d: PlanDoc, fy: number) => Math.max(0, fy - (Number((d.period.match(/\d{4}/) ?? [])[0]) || fy));
const currentFy = () => { const d = new Date(); return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0); };
const TONE = ['bg-violet-600', 'bg-orange-500', 'bg-emerald-600', 'bg-sky-600', 'bg-pink-600'];
const CHECK = ['bg-violet-100 text-violet-700', 'bg-orange-100 text-orange-700', 'bg-emerald-100 text-emerald-700', 'bg-sky-100 text-sky-700', 'bg-pink-100 text-pink-700'];
type Edit = { s: number; k: number | null } | { s: number; header: true } | null;

export default function UnitActionPlanTab({ departmentId, departmentName }: { departmentId: string; departmentName?: string }) {
  const canExport = useCanExport();
  const [year, setYear] = useState(currentFy);
  const [plan, setPlan] = useState<UnitPlan | null>(null);
  const [meta, setMeta] = useState({ ready: true, canEdit: false, canRecord: false, updatedAt: null as string | null, loaded: false, draft: false, sharedWith: null as string | null });
  const [strategy, setStrategy] = useState<PlanDoc | null>(null);
  const [edit, setEdit] = useState<Edit>(null);
  const [view, setView] = useState<'plan' | 'results'>('plan');
  // ผลที่คำนวณจากข้อมูลในระบบ (Audit chart / แผลกดทับ / IV care)
  const [auto, setAuto] = useState<AutoSeries | null>(null);
  useEffect(() => {
    let live = true; setAuto(null);
    fetch(`/api/unit-action-plan/auto?department_id=${departmentId}&year=${year}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => { if (live && b) setAuto(b); }).catch(() => {});
    return () => { live = false; };
  }, [departmentId, year]);
  /** ผลเดือนที่ i: ข้อมูลในระบบมาก่อน ไม่มีจึงใช้ที่กรอกเอง */
  const autoAt = (k: UnitKpi, i: number) => { const key = autoKeyOf(k.name); const c = key && auto?.[key][i]; return c ? String(c.value) : null; };
  const [busy, setBusy] = useState(false);
  /** แผนที่บันทึกไว้ก่อนสร้างร่างใหม่ (กดยกเลิกแล้วกลับมาใช้) */
  const [saved, setSaved] = useState<UnitPlan | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    setMeta((m) => ({ ...m, loaded: false })); setPlan(null); setSaved(null); setError('');
    fetch(`/api/unit-action-plan?department_id=${departmentId}&year=${year}`, { cache: 'no-store' }).then(async (r) => {
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'โหลดแผนปฏิบัติการไม่สำเร็จ');
      if (!live) return;
      setPlan(b.content); setMeta({ ready: !!b.ready, canEdit: !!b.canEdit, canRecord: !!b.canRecord, updatedAt: b.updatedAt ?? null, loaded: true, draft: false, sharedWith: b.sharedWith ?? null });
    }).catch((e) => { if (live) { setError(e.message); setMeta((m) => ({ ...m, loaded: true })); } });
    return () => { live = false; };
  }, [departmentId, year]);

  // แผนยุทธศาสตร์ตามปีงบ: ก่อน 2570 ใช้ฉบับ 2567–2571
  const planKey = planKeyFor(year);
  useEffect(() => { setStrategy(null); }, [planKey]);
  const loadStrategy = useCallback(async () => {
    if (strategy) return strategy;
    const r = await fetch(`/api/nso-documents?key=${planKey}`, { cache: 'no-store' });
    const b = await r.json().catch(() => ({}));
    if (!r.ok || !b.content) throw new Error(b.error || 'โหลดแผนยุทธศาสตร์กลุ่มการไม่สำเร็จ');
    setStrategy(b.content); return b.content as PlanDoc;
  }, [strategy, planKey]);
  useEffect(() => { if (meta.canEdit) loadStrategy().catch(() => {}); }, [meta.canEdit, loadStrategy]);

  const save = async (next: UnitPlan) => {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/unit-action-plan', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: Number(departmentId), content: next }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
      setPlan(next); setSaved(null); setMeta((m) => ({ ...m, draft: false, updatedAt: new Date().toISOString() })); return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); return false; } finally { setBusy(false); }
  };
  const makeDraft = async () => {
    setBusy(true); setError('');
    try { const d = draftUnitPlanFrom(await loadStrategy(), year); setSaved(meta.draft ? saved : plan); setPlan(d); setMeta((m) => ({ ...m, draft: true })); } catch (e) { setError(e instanceof Error ? e.message : 'สร้างร่างไม่สำเร็จ'); }
    setBusy(false);
  };
  const update = (fn: (p: UnitPlan) => UnitPlan) => { if (plan) void save(fn(plan)); };
  const removeSection = (si: number) => {
    if (!plan) return;
    const next = { ...plan, sections: plan.sections.filter((_, i) => i !== si) };
    if (meta.draft) setPlan(next); else void save(next);
  };
  /** เลื่อนลำดับตัวชี้วัดภายในกลยุทธ์เดียวกัน (สลับกับตัวก่อน/ถัดไปที่อยู่กลุ่มเดียวกัน) */
  const moveKpi = (s: number, from: number, to: number) => (meta.draft ? (fn: (p: UnitPlan) => UnitPlan) => plan && setPlan(fn(plan)) : update)((p) => ({ ...p, sections: p.sections.map((x, i) => { if (i !== s) return x; const kpis = [...x.kpis]; [kpis[from], kpis[to]] = [kpis[to], kpis[from]]; return { ...x, kpis }; }) }));
  const removeKpi = (s: number, k: number) => { if (confirm('ลบตัวชี้วัดนี้และกิจกรรมทั้งหมด?')) (meta.draft ? (fn: (p: UnitPlan) => UnitPlan) => plan && setPlan(fn(plan)) : update)((p) => ({ ...p, sections: p.sections.map((x, i) => (i !== s ? x : { ...x, kpis: x.kpis.filter((_, j) => j !== k) })) })); };

  const exportExcel = async () => {
    if (!plan) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    for (const s of plan.sections) {
      const rows: (string | null)[][] = [
        [`ยุทธศาสตร์ที่ ${s.strategyNo} แผนปฏิบัติการ ${departmentName ?? ''} ปีงบประมาณ ${plan.fiscalYear}`],
        [`ยุทธศาสตร์ที่ ${s.strategyNo} ${s.strategyName}`], [`กลยุทธ์ ${s.strategy.replace(/\n/g, ' · ')}`], [`เป้าประสงค์ ${s.goal}`],
        ['ตัวชี้วัด', 'ผลลัพธ์', '', '', 'เป้าหมาย', 'โครงการ / กิจกรรม', ...FY_MONTHS.map(() => ''), 'ผู้รับผิดชอบ'],
        ['', ...[3, 2, 1].map((d) => `ปี ${plan.fiscalYear - d}`), `ปี ${plan.fiscalYear}`, '', ...FY_MONTHS.map((m) => MONTH_TH[m]), ''],
      ];
      let no = 0;
      for (const g of groupBySub(s)) rows.push([g.code ? `${s.groups ? '' : 'กลยุทธ์ '}${g.code} ${g.name}` : g.name]), g.items.forEach(({ k }) => {
        const ki = no++;
        const acts = k.activities.length ? k.activities : [{ text: '', owner: '', months: [] }];
        acts.forEach((a, ai) => rows.push([ai ? '' : `${ki + 1}. ${k.name}${kpiCode(k) ? ` (${kpiCode(k)})` : ''}`, ...(ai ? ['', '', '', ''] : [...k.results, k.target]), `${ai + 1}. ${a.text}`, ...FY_MONTHS.map((m) => (a.months.includes(m) ? '✓' : '')), a.owner]));
      });
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = [{ wch: 40 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 10 }, { wch: 50 }, ...FY_MONTHS.map(() => ({ wch: 5 })), { wch: 20 }];
      XLSX.utils.book_append_sheet(wb, ws, `ยุทธศาสตร์ ${s.strategyNo}`);
    }
    XLSX.writeFile(wb, `แผนปฏิบัติการ_${departmentName ?? departmentId}_${plan.fiscalYear}.xlsx`);
  };

  /** แบบเก็บข้อมูล: ผลรายเดือนของตัวชี้วัด + ติดตามการทำกิจกรรมรายเดือน */
  const exportCollection = async () => {
    if (!plan) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const m = FY_MONTHS.map((x) => `${MONTH_TH[x]} ${String(x >= 10 ? plan.fiscalYear - 1 : plan.fiscalYear).slice(-2)}`);
    const k1: (string | null)[][] = [[`แบบเก็บข้อมูลตัวชี้วัด ${departmentName ?? ''} ปีงบประมาณ ${plan.fiscalYear}`], ['กรอกผลรายเดือนในช่องเดือน · สรุปทั้งปีและผ่าน/ไม่ผ่านเทียบเป้าหมาย'],
      ['ยุทธศาสตร์', 'กลยุทธ์', 'รหัส', 'ตัวชี้วัด', 'เป้าหมาย', ...m, 'ผลทั้งปี', 'ผ่าน/ไม่ผ่าน', 'หมายเหตุ']];
    const k2: (string | null)[][] = [[`แบบติดตามกิจกรรม ${departmentName ?? ''} ปีงบประมาณ ${plan.fiscalYear}`], ['ช่อง "แผน" = เดือนที่วางแผนไว้ · กรอก ✓ เมื่อดำเนินการแล้ว หรือ ✗ ถ้ายังไม่ได้ทำ'],
      ['ยุทธศาสตร์', 'กลยุทธ์', 'ตัวชี้วัด', 'กิจกรรม', 'ผู้รับผิดชอบ', ...m, 'ร้อยละที่ทำได้', 'ปัญหา/อุปสรรค']];
    for (const s of plan.sections) for (const g of groupBySub(s)) for (const { k } of g.items) {
      k1.push([String(s.strategyNo), g.code || '—', kpiCode(k), k.name, k.target, ...FY_MONTHS.map((_, i) => autoAt(k, i) ?? k.monthly?.[i] ?? ''), '', '', '']);
      for (const a of k.activities) k2.push([String(s.strategyNo), g.code || '—', k.name, a.text, a.owner, ...FY_MONTHS.map((x) => (a.months.includes(x) ? 'แผน' : '')), '', '']);
    }
    const ws1 = XLSX.utils.aoa_to_sheet(k1), ws2 = XLSX.utils.aoa_to_sheet(k2);
    ws1['!cols'] = [{ wch: 9 }, { wch: 8 }, { wch: 9 }, { wch: 50 }, { wch: 11 }, ...m.map(() => ({ wch: 8 })), { wch: 10 }, { wch: 11 }, { wch: 25 }];
    ws2['!cols'] = [{ wch: 9 }, { wch: 8 }, { wch: 36 }, { wch: 50 }, { wch: 18 }, ...m.map(() => ({ wch: 8 })), { wch: 12 }, { wch: 25 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'ผลตัวชี้วัดรายเดือน');
    XLSX.utils.book_append_sheet(wb, ws2, 'ติดตามกิจกรรม');
    XLSX.writeFile(wb, `แบบเก็บข้อมูล_แผนปฏิบัติการ_${departmentName ?? departmentId}_${plan.fiscalYear}.xlsx`);
  };

  const years = Array.from({ length: 6 }, (_, i) => currentFy() - 1 + i);
  const editing = edit && plan ? edit : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-slate-900">แผนปฏิบัติการ {departmentName} ปีงบประมาณ {year}</h3>
          <p className="text-xs text-slate-500">อ้างอิงยุทธศาสตร์ กลยุทธ์ และตัวชี้วัดจากแผนยุทธศาสตร์กลุ่มภารกิจด้านการพยาบาล {year === 2569 ? 'ประจำปีงบประมาณ 2569' : `ฉบับ ${year < 2569 ? '2567–2571' : '2570–2574'}`}{meta.updatedAt && !meta.draft ? ` · ปรับปรุงล่าสุด ${new Date(meta.updatedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</p>
        </div>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="ปีงบประมาณ" className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm">{years.map((y) => <option key={y} value={y}>ปีงบ {y}</option>)}</select>
        {plan && <>
          {meta.canEdit && meta.ready && !meta.draft && <button type="button" disabled={busy} onClick={() => { if (confirm(`สร้างร่างใหม่จากแผนยุทธศาสตร์กลุ่มการแทนแผนปีงบ ${year}?\n\nร่างใหม่จะแทนที่ตัวชี้วัด กิจกรรม และผลลัพธ์ที่กรอกไว้ทั้งหมด เมื่อกด "บันทึกร่าง" · กด "ยกเลิก" เพื่อกลับไปใช้แผนเดิม`)) void makeDraft(); }} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">↺ สร้างร่างใหม่</button>}
          {canExport && <><button type="button" onClick={exportExcel} className="rounded-lg border border-emerald-200 px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">⬇ แผนปฏิบัติการ (Excel)</button></>}
          {canExport && <><button type="button" onClick={exportCollection} title="ผลตัวชี้วัดรายเดือน และติดตามกิจกรรมรายเดือน" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-800">⬇ แบบเก็บข้อมูล (Excel)</button></>}
        </>}
      </div>

      {meta.sharedWith && <p className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm text-teal-900">🔗 ใช้แผนปฏิบัติการร่วมกับ <b>{meta.sharedWith}</b> — แก้ไขหรือลงผลที่หน้านี้ จะเป็นแผนชุดเดียวกับหน้า {meta.sharedWith}</p>}
      {!meta.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">ยังไม่มีตารางแผนปฏิบัติการ — ผู้ดูแลระบบรันไฟล์ <code className="font-mono">supabase/unit_action_plans.sql</code> ใน Supabase SQL Editor แล้วรีเฟรชหน้านี้</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {meta.draft && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
        <span className="flex-1">ร่างจากแผนยุทธศาสตร์กลุ่มการ ยังไม่ได้บันทึก · ตรวจและปรับตัวชี้วัด กิจกรรม เดือน และผู้รับผิดชอบ แล้วกดบันทึก (เติมผลลัพธ์ย้อนหลังของหน่วยงานเอง){saved && <b className="block text-amber-800">กด &quot;บันทึกร่าง&quot; จะแทนแผนเดิมที่บันทึกไว้ · กด &quot;ยกเลิก&quot; เพื่อกลับไปใช้แผนเดิม</b>}</span>
        <button type="button" disabled={busy} onClick={() => plan && save(plan)} className="rounded-lg bg-emerald-700 px-4 py-1.5 font-semibold text-white disabled:opacity-50">{busy ? 'กำลังบันทึก…' : 'บันทึกร่าง'}</button>
        <button type="button" disabled={busy} onClick={() => { setPlan(saved); setSaved(null); setMeta((m) => ({ ...m, draft: false })); }} className="rounded-lg border border-sky-300 px-3 py-1.5">ยกเลิก</button>
      </div>}

      {plan && !meta.draft && meta.updatedAt && <div role="tablist" className="flex gap-1.5">
        {([['plan', '📋 แผนปฏิบัติการ'], ['results', '📊 ผลตัวชี้วัดรายเดือน']] as const).map(([v, label]) => <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${view === v ? 'bg-emerald-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>{label}</button>)}
      </div>}

      {!meta.loaded ? <p className="rounded-2xl bg-white p-8 text-center text-sm text-slate-400 shadow-sm">กำลังโหลด…</p> : plan && view === 'results' && !meta.draft && meta.updatedAt ? (
        <MonthlyResults plan={plan} auto={auto} edit={meta.canRecord && meta.ready} onSaved={(next) => { setPlan(next); setMeta((m) => ({ ...m, updatedAt: new Date().toISOString() })); }}
          save={async (list) => {
            const r = await fetch('/api/unit-action-plan', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: Number(departmentId), year: plan.fiscalYear, monthly: list }) });
            const b = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
          }} />
      ) : !plan ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm text-slate-500">ยังไม่มีแผนปฏิบัติการของปีงบ {year}</p>
          {meta.canEdit && meta.ready ? <button type="button" disabled={busy} onClick={makeDraft} className="mt-3 rounded-xl bg-emerald-700 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">{busy ? 'กำลังสร้าง…' : '✚ สร้างร่างจากแผนยุทธศาสตร์กลุ่มการ'}</button>
            : <p className="mt-1 text-xs text-slate-400">หัวหน้าหน่วยงานเป็นผู้จัดทำแผน</p>}
        </div>
      ) : plan.sections.map((s, si) => (
        <section key={s.strategyNo} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="border-b border-slate-100 bg-slate-50 px-4 py-3">
            <div className="flex items-start gap-2">
              <span className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold text-white ${TONE[(s.strategyNo - 1) % 5]}`}>ยุทธศาสตร์ที่ {s.strategyNo}</span>
              <h4 className="min-w-0 flex-1 text-sm font-bold text-slate-900">{s.strategyName}</h4>
              {meta.canEdit && <span className="flex shrink-0 gap-3 text-xs font-semibold">
                <button type="button" onClick={() => setEdit({ s: si, header: true })} className="text-emerald-700 hover:underline">แก้ไข</button>
                <button type="button" onClick={() => { if (s.kpis.length === 0 || confirm(`ลบยุทธศาสตร์ที่ ${s.strategyNo} ออกจากแผนหน่วยงาน พร้อมตัวชี้วัด ${s.kpis.length} ตัว?`)) removeSection(si); }} className="text-rose-600 hover:underline">ลบยุทธศาสตร์</button>
              </span>}
            </div>
            <dl className="mt-2 grid grid-cols-1 gap-1 text-xs text-slate-600 md:grid-cols-[80px_1fr]">
              <dt className="font-semibold text-slate-500">กลยุทธ์</dt><dd className="whitespace-pre-line">{s.strategy || '—'}</dd>
              <dt className="font-semibold text-slate-500">เป้าประสงค์</dt><dd>{s.goal || '—'}</dd>
            </dl>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-collapse text-xs">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th rowSpan={2} className="w-[24%] border border-slate-200 px-2 py-1.5 text-left">ตัวชี้วัด</th>
                  <th colSpan={3} className="border border-slate-200 px-1 py-1">ผลลัพธ์</th>
                  <th rowSpan={2} className="w-16 border border-slate-200 px-1 py-1">เป้าหมาย<br />{plan.fiscalYear}</th>
                  <th rowSpan={2} className="border border-slate-200 px-2 py-1.5 text-left">โครงการ / กิจกรรม</th>
                  <th colSpan={12} className="border border-slate-200 px-1 py-1">ปีงบประมาณ {plan.fiscalYear}</th>
                  <th rowSpan={2} className="w-28 border border-slate-200 px-2 py-1">ผู้รับผิดชอบ</th>
                </tr>
                <tr>{[3, 2, 1].map((d) => <th key={d} className="w-12 border border-slate-200 px-1 py-1 font-medium">{plan.fiscalYear - d}</th>)}{FY_MONTHS.map((m) => <th key={m} className="w-8 border border-slate-200 px-0.5 py-1 font-medium">{MONTH_TH[m]}</th>)}</tr>
              </thead>
              <tbody>
                {!s.kpis.length && <tr><td colSpan={18} className="border border-slate-200 px-3 py-4 text-center text-slate-400">ยังไม่มีตัวชี้วัด — กด ✚ เพิ่มตัวชี้วัด หรือ ลบยุทธศาสตร์ ถ้าหน่วยงานไม่มีส่วนร่วม</td></tr>}
                {(() => { let no = 0; return groupBySub(s).map((g) => [
                  <tr key={`g-${g.code}`} className="bg-slate-50"><td colSpan={18} className="border border-slate-200 px-2 py-1.5 text-xs font-bold text-slate-700">{g.code ? <><span className="mr-1.5 rounded bg-white px-1.5 font-mono text-slate-500 ring-1 ring-slate-200">{s.groups ? "" : "กลยุทธ์ "}{g.code}</span>{g.name}</> : g.name}</td></tr>,
                  ...g.items.map(({ k, index: ki }, gi) => { const n = ++no; const prev = g.items[gi - 1]?.index, nextI = g.items[gi + 1]?.index;
                  const acts = k.activities.length ? k.activities : [{ text: '', owner: '', months: [] } as UnitActivity];
                  return acts.map((a, ai) => (
                    <tr key={`${ki}-${ai}`} className="align-top">
                      {ai === 0 && <>
                        <td rowSpan={acts.length} className="border border-slate-200 px-2 py-1.5">
                          <p className="font-semibold text-slate-800">{n}. {k.name}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {kpiCode(k) ? <span className={`rounded px-1.5 font-mono text-[10px] ${k.planCode ? 'bg-emerald-50 text-emerald-800' : 'bg-sky-50 text-sky-800'}`} title={k.planCode ? `ตัวชี้วัดจากแผนยุทธศาสตร์กลุ่มการ ${k.planCode}` : 'รหัสตัวชี้วัดของหน่วยงาน'}>{kpiCode(k)}</span> : <span className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-500">ตัวชี้วัดหน่วยงาน</span>}
                            {k.code?.trim() && k.planCode && <span className="text-[10px] text-slate-400" title="อ้างอิงแผนยุทธศาสตร์กลุ่มการ">🔗 {k.planCode}</span>}
                            {meta.canEdit && <><button type="button" onClick={() => setEdit({ s: si, k: ki })} className="text-[11px] font-semibold text-emerald-700 hover:underline">แก้ไข</button><button type="button" onClick={() => removeKpi(si, ki)} className="text-[11px] text-rose-600 hover:underline">ลบ</button>
                              <span className="ml-1 inline-flex print:hidden"><button type="button" disabled={busy || prev === undefined} onClick={() => prev !== undefined && moveKpi(si, ki, prev)} title="เลื่อนขึ้น" aria-label={`เลื่อน ${k.name} ขึ้น`} className="rounded px-1 text-[11px] text-slate-500 hover:bg-slate-100 disabled:opacity-30">▲</button><button type="button" disabled={busy || nextI === undefined} onClick={() => nextI !== undefined && moveKpi(si, ki, nextI)} title="เลื่อนลง" aria-label={`เลื่อน ${k.name} ลง`} className="rounded px-1 text-[11px] text-slate-500 hover:bg-slate-100 disabled:opacity-30">▼</button></span></>}
                          </div>
                        </td>
                        {k.results.map((r, i) => <td key={i} rowSpan={acts.length} className="border border-slate-200 px-1 py-1.5 text-center text-slate-600">{r || '—'}</td>)}
                        <td rowSpan={acts.length} className="border border-slate-200 px-1 py-1.5 text-center font-bold text-emerald-800">{k.target || '—'}</td>
                      </>}
                      <td className="border border-slate-200 px-2 py-1.5 text-slate-700">{a.text ? `${ai + 1}. ${a.text}` : <span className="text-slate-300">ยังไม่มีกิจกรรม</span>}</td>
                      {FY_MONTHS.map((m) => <td key={m} className="border border-slate-200 text-center align-middle">{a.months.includes(m) && <span aria-label={`ดำเนินการ ${MONTH_TH[m]}`} className={`inline-flex h-5 w-5 items-center justify-center rounded-full ${CHECK[(s.strategyNo - 1) % 5]}`}><svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3.5 8.5l3 3 6-7" /></svg></span>}</td>)}
                      <td className="border border-slate-200 px-2 py-1.5 text-slate-600">{a.owner}</td>
                    </tr>
                  ));
                }).flat()]); })()}
              </tbody>
            </table>
          </div>
          {meta.canEdit && <div className="border-t border-slate-100 px-4 py-2"><div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => setEdit({ s: si, k: null })} className="text-xs font-semibold text-emerald-700 hover:underline">✚ เพิ่มตัวชี้วัด</button>
            {(() => {
              // เพิ่มตัวชี้วัดทั้งกลุ่ม (เช่น กลุ่มโรค Stroke / Sepsis) พร้อมกิจกรรมตามแผน · ข้ามตัวที่มีอยู่แล้ว
              const subsLeft = (strategy?.strategies.find((x) => x.no === s.strategyNo)?.subs ?? []).filter((u) => u.kpis.some((k) => k.code && !s.kpis.some((x) => x.planCode === k.code)));
              return subsLeft.length > 0 && <select value="" aria-label="เพิ่มทั้งกลุ่ม" onChange={(e) => {
                const u = subsLeft.find((x) => x.code === e.target.value); if (!u || !strategy) return;
                const add = u.kpis.filter((k) => k.code && !s.kpis.some((x) => x.planCode === k.code)).flatMap((k) => unitKpisFromPlan(k, strategy.period, fyIndex(strategy, plan.fiscalYear)));
                const next = { ...plan, sections: plan.sections.map((x, i) => (i === si ? { ...x, kpis: [...x.kpis, ...add] } : x)) };
                if (meta.draft) setPlan(next); else void save(next);
              }} className="rounded border border-emerald-200 px-1.5 py-0.5 text-xs text-emerald-700">
                <option value="">✚ เพิ่มทั้งกลุ่ม…</option>{subsLeft.map((u) => <option key={u.code} value={u.code}>{u.code} {u.name} ({u.kpis.filter((k) => !s.kpis.some((x) => x.planCode === k.code)).length} ตัว)</option>)}
              </select>;
            })()}</div></div>}
        </section>
      ))}

      {plan && meta.canEdit && strategy && (() => {
        const missing = strategy.strategies.filter((x) => !plan.sections.some((s) => s.strategyNo === x.no));
        return missing.length ? <div className="flex flex-wrap gap-2 text-xs">{missing.map((x) => <button key={x.no} type="button" onClick={() => update((p) => ({ ...p, sections: [...p.sections, sectionFromPlan(x, [], strategy.period)].sort((a, b) => a.strategyNo - b.strategyNo) }))} className="rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-slate-600 hover:bg-slate-50">✚ เพิ่มยุทธศาสตร์ที่ {x.no}</button>)}</div> : null;
      })()}

      {editing && plan && createPortal(
        'header' in editing
          ? <HeaderDialog s={plan.sections[editing.s]} busy={busy} onClose={() => setEdit(null)} onSave={async (v) => { const next = { ...plan, sections: plan.sections.map((x, i) => (i === editing.s ? { ...x, ...v } : x)) }; if (meta.draft) { setPlan(next); setEdit(null); } else if (await save(next)) setEdit(null); }} />
          : <KpiDialog k={editing.k === null ? null : plan.sections[editing.s].kpis[editing.k]} year={plan.fiscalYear} busy={busy} subs={groupsOf(plan.sections[editing.s])}
              // ตัวชี้วัดแผนยุทธศาสตร์กลุ่มการทุกยุทธศาสตร์ (ยุทธศาสตร์ที่เปิดอยู่ขึ้นก่อน)
              options={[...(strategy?.strategies ?? [])].sort((a, b) => Number(b.no === plan.sections[editing.s].strategyNo) - Number(a.no === plan.sections[editing.s].strategyNo)).flatMap((st) => st.subs.flatMap((u) => u.kpis.filter((k) => k.code).map((k) => ({ code: k.code!, strategyNo: st.no, group: `ยุทธศาสตร์ที่ ${st.no} · ${u.code} ${u.name}`, ...unitKpiFromPlan(k, strategy!.period, fyIndex(strategy!, plan.fiscalYear)) }))))}
              currentStrategy={plan.sections[editing.s].strategyNo}
              existing={[...new Set(plan.sections.flatMap((x, si) => x.kpis.filter((k, ki) => !k.planCode && !(si === editing.s && ki === editing.k)).map((k) => k.name)))]}
              onClose={() => setEdit(null)}
              onSave={async (v, newSub) => {
                // ตัวชี้วัดที่อ้างอิงยุทธศาสตร์อื่น → ย้ายไปไว้ในยุทธศาสตร์นั้น (ถ้ามีในแผนหน่วยงาน)
                const stNo = v.planCode ? strategy?.strategies.find((st) => st.subs.some((u) => u.kpis.some((k) => k.code === v.planCode)))?.no : undefined;
                const dest = stNo !== undefined && stNo !== plan.sections[editing.s].strategyNo ? plan.sections.findIndex((x) => x.strategyNo === stNo) : -1;
                const next = dest < 0
                  ? { ...plan, sections: plan.sections.map((x, i) => (i !== editing.s ? x : { ...x, kpis: editing.k === null ? [...x.kpis, v] : x.kpis.map((k, j) => (j === editing.k ? v : k)) })) }
                  : { ...plan, sections: plan.sections.map((x, i) => (i === editing.s ? { ...x, kpis: editing.k === null ? x.kpis : x.kpis.filter((_, j) => j !== editing.k) } : i === dest ? { ...x, kpis: [...x.kpis, v] } : x)) };
                // กลยุทธ์ใหม่: เพิ่มใน groups (ถ้ามี) หรือเป็นบรรทัดใหม่ของข้อความกลยุทธ์
                if (newSub && dest < 0) next.sections = next.sections.map((x, i) => (i !== editing.s ? x : x.groups ? { ...x, groups: [...x.groups, newSub] } : { ...x, strategy: [x.strategy.trim(), `${newSub.code} ${newSub.name}`].filter(Boolean).join('\n') }));
                if (meta.draft) { setPlan(next); setEdit(null); } else if (await save(next)) setEdit(null);
              }} />,
        document.body)}
    </div>
  );
}

const input = 'mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none';

function Shell({ title, children, onClose, onSave, busy }: { title: string; children: React.ReactNode; onClose: () => void; onSave: () => void; busy: boolean }) {
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-3">
      <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-[#083334] px-5 py-3 text-white"><h2 className="font-bold">{title}</h2><button type="button" aria-label="ปิด" onClick={onClose} className="rounded-full px-2 text-2xl leading-none hover:bg-white/10">×</button></header>
        <div className="space-y-3 overflow-y-auto px-5 py-4">{children}</div>
        <footer className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">ยกเลิก</button>
          <button type="button" onClick={onSave} disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </footer>
      </div>
    </div>
  );
}

function HeaderDialog({ s, busy, onClose, onSave }: { s: UnitSection; busy: boolean; onClose: () => void; onSave: (v: Pick<UnitSection, 'strategyName' | 'strategy' | 'goal'>) => void }) {
  const [f, setF] = useState({ strategyName: s.strategyName, strategy: s.strategy, goal: s.goal });
  return (
    <Shell title={`แก้ไขยุทธศาสตร์ที่ ${s.strategyNo}`} busy={busy} onClose={onClose} onSave={() => onSave(f)}>
      <label className="block text-xs font-semibold text-slate-600">ชื่อยุทธศาสตร์<input value={f.strategyName} onChange={(e) => setF({ ...f, strategyName: e.target.value })} className={input} /></label>
      <label className="block text-xs font-semibold text-slate-600">กลยุทธ์ <span className="font-normal text-slate-400">(บรรทัดละ 1 กลยุทธ์)</span><textarea rows={3} value={f.strategy} onChange={(e) => setF({ ...f, strategy: e.target.value })} className={input} /></label>
      <label className="block text-xs font-semibold text-slate-600">เป้าประสงค์<textarea rows={2} value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })} className={input} /></label>
    </Shell>
  );
}

function KpiDialog({ k, year, options, existing = [], currentStrategy, subs, busy, onClose, onSave }: { k: UnitKpi | null; year: number; existing?: string[]; currentStrategy?: number; subs: { code: string; name: string }[]; options: KpiOption[]; busy: boolean; onClose: () => void; onSave: (v: UnitKpi, newSub?: { code: string; name: string }) => void }) {
  const [f, setF] = useState<UnitKpi>(() => k ? { ...k, results: [...k.results] as UnitKpi['results'], activities: k.activities.map((a) => ({ ...a, months: [...a.months] })) }
    : { name: '', planCode: null, results: ['', '', ''], target: '', activities: [{ text: '', owner: 'ทุกคนในหน่วยงาน', months: [...FY_MONTHS] }] });
  const [err, setErr] = useState('');
  // กลยุทธ์ใหม่ (เพิ่มจากหน้าต่างนี้) · รหัสถัดไปของยุทธศาสตร์ เช่น 1.4
  const nextCode = (() => { const n = currentStrategy ?? Number(subs[0]?.code.split('.')[0]) ?? 0; const max = Math.max(0, ...subs.map((u) => Number(u.code.split('.')[1]) || 0)); return n ? `${n}.${max + 1}` : ''; })();
  const [newSub, setNewSub] = useState<{ code: string; name: string } | null>(null);
  const linkedOther = !!f.planCode && options.find((o) => o.code === f.planCode)?.strategyNo !== undefined && options.find((o) => o.code === f.planCode)?.strategyNo !== currentStrategy;
  const setAct = (i: number, v: Partial<UnitActivity>) => setF((x) => ({ ...x, activities: x.activities.map((a, j) => (j === i ? { ...a, ...v } : a)) }));
  const submit = () => {
    if (!f.name.trim()) return setErr('กรุณาระบุชื่อตัวชี้วัด');
    if (newSub && (!newSub.code.trim() || !newSub.name.trim())) return setErr('กรุณาระบุรหัสและชื่อกลยุทธ์ใหม่');
    if (newSub && subs.some((u) => u.code === newSub.code.trim())) return setErr(`มีกลยุทธ์รหัส ${newSub.code.trim()} อยู่แล้ว — เลือกจากรายการแทน`);
    const add = newSub ? { code: newSub.code.trim(), name: newSub.name.trim() } : undefined;
    onSave({ ...f, ...(add ? { sub: add.code } : {}), code: f.code?.trim() || undefined, name: f.name.trim(), target: f.target.trim(), activities: f.activities.filter((a) => a.text.trim()).map((a) => ({ ...a, text: a.text.trim(), owner: a.owner.trim(), months: [...FY_MONTHS].filter((m) => a.months.includes(m)) })) }, add);
  };
  return (
    <Shell title={k ? 'แก้ไขตัวชี้วัดและกิจกรรม' : 'เพิ่มตัวชี้วัด'} busy={busy} onClose={onClose} onSave={submit}>
      <KpiNameCombo name={f.name} planCode={f.planCode} options={options} existing={existing} currentStrategy={currentStrategy}
        onType={(name) => setF((x) => ({ ...x, name }))}
        onPick={(o) => setF((x) => ({ ...x, planCode: o.code, name: o.name, target: x.target || o.target, sub: null, ...(x.activities.every((a) => !a.text.trim()) && o.activities.length ? { activities: o.activities } : {}) }))}
        onOwn={(name) => setF((x) => ({ ...x, name }))}
        onUnlink={() => setF((x) => ({ ...x, planCode: null }))} />
      <label className="block text-xs font-semibold text-slate-600">รหัสตัวชี้วัด <span className="font-normal text-slate-400">({f.planCode ? `ไม่ใส่ = ใช้รหัสแผน ${f.planCode} · ใส่แล้วแสดงแทน แต่ยังอ้างอิงแผนเดิม` : 'ไม่บังคับ'})</span>
        <input value={f.code ?? ''} onChange={(e) => setF({ ...f, code: e.target.value })} maxLength={20} placeholder={f.planCode ?? 'เช่น IPC1-K01'} className={`${input} w-48 font-mono`} /></label>
      {!linkedOther && <div className="block text-xs font-semibold text-slate-600"><label htmlFor="kpi-sub">อยู่ภายใต้กลยุทธ์</label>
        <select id="kpi-sub" value={newSub ? '__new' : subOf(f)} onChange={(e) => { if (e.target.value === '__new') { setNewSub({ code: nextCode, name: '' }); return; } setNewSub(null); setF({ ...f, sub: e.target.value || null }); }} className={input}>
          <option value="">— ไม่ระบุ (ตัวชี้วัดอื่นของหน่วยงาน) —</option>{subs.map((u) => <option key={u.code} value={u.code}>{u.code} {u.name}</option>)}
          {f.planCode && subOf(f) && !subs.some((u) => u.code === subOf(f)) && <option value={subOf(f)}>{subOf(f)} (ตามรหัสตัวชี้วัด)</option>}
          <option value="__new">✚ เพิ่มกลยุทธ์ใหม่…</option>
        </select>
        {newSub && <div className="mt-2 flex flex-wrap gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2">
          <input aria-label="รหัสกลยุทธ์ใหม่" value={newSub.code} onChange={(e) => setNewSub({ ...newSub, code: e.target.value })} placeholder="รหัส เช่น 1.4" maxLength={10} className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 text-sm font-normal" />
          <input aria-label="ชื่อกลยุทธ์ใหม่" value={newSub.name} onChange={(e) => setNewSub({ ...newSub, name: e.target.value })} placeholder="ชื่อกลยุทธ์" maxLength={300} autoFocus className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-sm font-normal" />
          <button type="button" onClick={() => setNewSub(null)} className="rounded px-2 text-xs font-normal text-slate-500 hover:text-rose-600">ยกเลิก</button>
          <p className="w-full text-[11px] font-normal text-slate-500">กลยุทธ์ใหม่จะเพิ่มในยุทธศาสตร์นี้เมื่อกดบันทึก</p>
        </div>}
      </div>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[3, 2, 1].map((d, i) => <label key={d} className="block text-xs font-semibold text-slate-600">ผลลัพธ์ ปี {year - d}<input value={f.results[i]} onChange={(e) => setF((x) => { const r = [...x.results] as UnitKpi['results']; r[i] = e.target.value; return { ...x, results: r }; })} className={input} /></label>)}
        <label className="block text-xs font-semibold text-slate-600">เป้าหมาย ปี {year}<input value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} placeholder="เช่น ≥ 90%, < 2, 0" className={input} /></label>
      </div>
      <div>
        <p className="text-xs font-semibold text-slate-600">โครงการ / กิจกรรม <span className="font-normal text-slate-400">(กดเดือนเพื่อเลือกช่วงดำเนินการ)</span></p>
        <div className="mt-1 space-y-2">
          {f.activities.map((a, i) => (
            <div key={i} className="rounded-xl border border-slate-200 p-3">
              <div className="flex gap-2">
                <span className="mt-2 text-xs font-bold text-slate-400">{i + 1}.</span>
                <textarea rows={2} value={a.text} onChange={(e) => setAct(i, { text: e.target.value })} placeholder="กิจกรรม" className={`${input} mt-0`} />
                <button type="button" onClick={() => setF((x) => ({ ...x, activities: x.activities.filter((_, j) => j !== i) }))} className="self-start rounded px-2 py-1 text-xs text-rose-600 hover:bg-rose-50">ลบ</button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1 pl-5">
                {FY_MONTHS.map((m) => { const on = a.months.includes(m); return <button key={m} type="button" aria-pressed={on} onClick={() => setAct(i, { months: on ? a.months.filter((x) => x !== m) : [...a.months, m] })} className={`w-11 rounded-md border px-1 py-0.5 text-[11px] font-semibold ${on ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}>{MONTH_TH[m]}</button>; })}
                <button type="button" onClick={() => setAct(i, { months: a.months.length === 12 ? [] : [...FY_MONTHS] })} className="ml-1 text-[11px] text-emerald-700 hover:underline">{a.months.length === 12 ? 'ล้าง' : 'ทั้งปี'}</button>
                <input value={a.owner} onChange={(e) => setAct(i, { owner: e.target.value })} placeholder="ผู้รับผิดชอบ" className="ml-auto w-48 rounded-lg border border-slate-200 px-2 py-1 text-xs" />
              </div>
            </div>
          ))}
          <button type="button" onClick={() => setF((x) => ({ ...x, activities: [...x.activities, { text: '', owner: 'ทุกคนในหน่วยงาน', months: [...FY_MONTHS] }] }))} className="text-xs font-semibold text-emerald-700 hover:underline">✚ เพิ่มกิจกรรม</button>
        </div>
      </div>
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
    </Shell>
  );
}

type KpiOption = { code: string; strategyNo?: number; group: string; name: string; target: string; activities: UnitActivity[] };
const norm = (t: string) => t.toLowerCase().replace(/[\s()\[\]/.,:;–\-]+/g, '');
const grams = (t: string) => { const n = norm(t), g = new Set<string>(); for (let i = 0; i < n.length - 1; i++) g.add(n.slice(i, i + 2)); return g; };
/** ความคล้ายของชื่อ (พิมพ์บางส่วนตรงกัน = สูงสุด, ไม่งั้นใช้ bigram ซึ่งใช้ได้กับภาษาไทยที่ไม่เว้นวรรค) */
function similarity(q: string, name: string) {
  const a = norm(q), b = norm(name); if (!a) return 0; if (b.includes(a)) return 1 + a.length / Math.max(b.length, 1);
  const x = grams(q), y = grams(name); if (!x.size || !y.size) return 0;
  let hit = 0; x.forEach((g) => { if (y.has(g)) hit++; }); return hit / x.size;
}
/** ช่องชื่อตัวชี้วัด: พิมพ์แล้วแสดงตัวชี้วัดเดิมที่คล้ายกันให้เลือก · ไม่มีที่ตรง = ใช้ชื่อที่พิมพ์เป็นตัวชี้วัดของหน่วยงานเอง */
function KpiNameCombo({ name, planCode, options, existing, currentStrategy, onType, onPick, onOwn, onUnlink }: { currentStrategy?: number; name: string; planCode: string | null; options: KpiOption[]; existing: string[]; onType: (v: string) => void; onPick: (o: KpiOption) => void; onOwn: (v: string) => void; onUnlink: () => void }) {
  const [open, setOpen] = useState(false), [hi, setHi] = useState(0);
  const linked = planCode ? options.find((o) => o.code === planCode) : undefined;
  const list = useMemo(() => {
    const q = name.trim();
    const plan = options.map((o) => ({ kind: 'plan' as const, o, label: `${o.code} ${o.name}`, score: q ? Math.max(similarity(q, o.name), similarity(q, o.code)) : 0.5 }));
    const own = existing.filter((n) => norm(n) !== norm(q)).map((n) => ({ kind: 'own' as const, n, label: n, score: q ? similarity(q, n) : 0 }));
    return [...plan, ...own].filter((r) => (q ? r.score >= 0.35 : r.kind === 'plan')).sort((a, b) => b.score - a.score).slice(0, q ? 8 : 40);
  }, [name, options, existing]);
  const exact = options.some((o) => norm(o.name) === norm(name)) || existing.some((n) => norm(n) === norm(name));
  const choose = (r: (typeof list)[number]) => { if (r.kind === 'plan') onPick(r.o); else onOwn(r.n); setOpen(false); };
  return (
    <div className="relative">
      <label className="block text-xs font-semibold text-slate-600">ชื่อตัวชี้วัด <span className="font-normal text-slate-400">(พิมพ์เพื่อค้นหาตัวชี้วัดแผนยุทธศาสตร์กลุ่มการ / ตัวชี้วัดเดิม · ไม่มีให้พิมพ์เพิ่มเองได้)</span>
        <textarea rows={2} value={name} role="combobox" aria-expanded={open} aria-autocomplete="list"
          onChange={(e) => { onType(e.target.value); if (linked && similarity(e.target.value, linked.name) < 0.6) onUnlink(); setOpen(true); setHi(0); }}
          onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!open || !list.length) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, list.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            else if (e.key === 'Enter') { e.preventDefault(); choose(list[hi]); }
            else if (e.key === 'Escape') setOpen(false);
          }}
          placeholder="เช่น ร้อยละผู้ป่วย…, อุบัติการณ์…" className={input} /></label>
      {linked ? <p className="mt-1 flex flex-wrap items-center gap-2 text-xs"><span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">🔗 อ้างอิงแผนยุทธศาสตร์ {linked.code}{linked.strategyNo !== undefined && linked.strategyNo !== currentStrategy ? ` · จะบันทึกไว้ในยุทธศาสตร์ที่ ${linked.strategyNo}` : ''}</span><button type="button" onClick={onUnlink} className="text-slate-500 hover:text-rose-600 hover:underline">ยกเลิกการอ้างอิง (เป็นตัวชี้วัดของหน่วยงานเอง)</button></p>
        : name.trim() && <p className="mt-1 text-xs text-slate-500">✚ ตัวชี้วัดของหน่วยงานเอง</p>}
      {open && list.length > 0 && (
        <ul role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-lg">
          {name.trim() && !exact && <li className="px-3 py-1 text-[11px] text-slate-400">ตัวชี้วัดที่คล้ายกัน · กด Enter หรือคลิกเพื่อเลือก · ไม่ตรงให้พิมพ์ต่อได้เลย</li>}
          {list.map((r, i) => <li key={r.kind + r.label} role="option" aria-selected={i === hi}
            onMouseDown={(e) => { e.preventDefault(); choose(r); }} onMouseEnter={() => setHi(i)}
            className={`cursor-pointer px-3 py-1.5 ${i === hi ? 'bg-emerald-50' : ''}`}>
            <span className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-bold ${r.kind === 'plan' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{r.kind === 'plan' ? 'แผนกลุ่มการ' : 'ตัวชี้วัดเดิม'}</span>{r.label}
            {r.kind === 'plan' && <span className="ml-1 text-[11px] text-slate-400">· {r.o.group}{r.o.strategyNo !== undefined && r.o.strategyNo !== currentStrategy ? ' → บันทึกไว้ในยุทธศาสตร์นั้น' : ''}</span>}
          </li>)}
        </ul>)}
    </div>
  );
}

type MonthlyRow = { s: number; k: number; name: string; values: string[] };
const emptyMonths = () => Array.from({ length: 12 }, () => '');
/** ผลตัวชี้วัดรายเดือน: กรอกผลแต่ละเดือน เทียบเป้าหมาย (เขียว = ผ่าน แดง = ไม่ผ่าน) */
function MonthlyResults({ plan, auto, edit, save, onSaved }: { plan: UnitPlan; auto: AutoSeries | null; edit: boolean; save: (list: MonthlyRow[]) => Promise<void>; onSaved: (p: UnitPlan) => void }) {
  const [vals, setVals] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const key = (s: number, k: number) => `${s}:${k}`;
  const get = (s: number, k: number) => vals[key(s, k)] ?? plan.sections[s].kpis[k].monthly ?? emptyMonths();
  const dirty = Object.keys(vals).length > 0;
  const nowIdx = (() => { const m = new Date().getMonth() + 1; return (FY_MONTHS as readonly number[]).indexOf(m); })();
  const submit = async () => {
    setBusy(true); setMsg(null);
    const list = Object.entries(vals).map(([id, values]) => { const [s, k] = id.split(':').map(Number); return { s, k, name: plan.sections[s].kpis[k].name, values }; });
    try {
      await save(list);
      onSaved({ ...plan, sections: plan.sections.map((sec, s) => ({ ...sec, kpis: sec.kpis.map((kp, k) => (vals[key(s, k)] ? { ...kp, monthly: vals[key(s, k)].map((v) => v.trim()) } : kp)) })) });
      setVals({}); setMsg({ ok: true, text: 'บันทึกผลแล้ว' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ' }); } finally { setBusy(false); }
  };
  const tone = (ok: boolean | null) => ok === true ? 'bg-emerald-50 text-emerald-800' : ok === false ? 'bg-rose-50 text-rose-700' : '';
  const th = 'border border-slate-200 px-1 py-1.5 font-semibold';
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
        <span className="flex-1">กรอกผลของแต่ละเดือน เช่น 92.5, 0, ผ่าน · ตัวชี้วัดที่มี ⟳ ดึงผลจากข้อมูลที่ลงในระบบให้อัตโนมัติ (ชี้ที่ตัวเลขเพื่อดูตัวตั้ง/ตัวหาร) · ช่อง<span className="mx-1 rounded bg-emerald-50 px-1.5 text-emerald-800">เขียว</span>= ผ่านเป้าหมาย ·<span className="mx-1 rounded bg-rose-50 px-1.5 text-rose-700">แดง</span>= ไม่ผ่าน{!edit && ' · ดูได้อย่างเดียว'}</span>
        {msg && <span role="status" className={msg.ok ? 'text-emerald-700' : 'text-rose-700'}>{msg.text}</span>}
        {edit && <button type="button" onClick={submit} disabled={busy || !dirty} className="rounded-lg bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'กำลังบันทึก…' : dirty ? 'บันทึกผล' : 'บันทึกแล้ว'}</button>}
      </div>
      {plan.sections.map((sec, s) => (
        <section key={sec.strategyNo} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
            <span className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold text-white ${TONE[(sec.strategyNo - 1) % 5]}`}>ยุทธศาสตร์ที่ {sec.strategyNo}</span>
            <h4 className="min-w-0 truncate text-sm font-bold text-slate-900">{sec.strategyName}</h4>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] table-fixed border-collapse text-xs">
              <colgroup><col style={{ width: '30%' }} /><col style={{ width: '7rem' }} />{FY_MONTHS.map((m) => <col key={m} />)}<col style={{ width: '5rem' }} /></colgroup>
              <thead className="bg-slate-100 text-slate-600"><tr>
                <th className={`${th} text-left`}>ตัวชี้วัด</th><th className={th}>เป้าหมาย {plan.fiscalYear}</th>
                {FY_MONTHS.map((m, i) => <th key={m} className={`${th} ${i === nowIdx ? 'bg-amber-100 text-amber-900' : ''}`}>{MONTH_TH[m]}</th>)}
                <th className={th}>ผ่าน</th>
              </tr></thead>
              <tbody>
                {groupBySub(sec).map((g) => <React.Fragment key={g.code || 'none'}>
                  {g.code && <tr><td colSpan={15} className="border border-slate-200 bg-slate-50/60 px-2 py-1 font-semibold text-slate-600"><span className="mr-1.5 rounded bg-white px-1.5 font-mono ring-1 ring-slate-200">{g.code}</span>{g.name}</td></tr>}
                  {g.items.map(({ k: kp, index: k }) => {
                    const ak = autoKeyOf(kp.name);
                    const autoCells = ak && auto ? auto[ak] : null;
                    const v = get(s, k);
                    const shown = v.map((x, j) => (autoCells?.[j] ? String(autoCells[j]!.value) : x));
                    const checks = shown.map((x) => meetsTarget(kp.target, x)).filter((x) => x !== null) as boolean[];
                    return <tr key={k} className="align-top">
                      <td className="border border-slate-200 px-2 py-1.5 font-medium text-slate-800">{kp.name}{kpiCode(kp) && <span className="ml-1.5 rounded bg-emerald-50 px-1 font-mono text-[10px] text-emerald-700">{kpiCode(kp)}</span>}
                        {ak && <span className="mt-0.5 block text-[10px] font-normal text-sky-700">⟳ ดึงจาก {AUTO_LABEL[ak]} (รายการที่อนุมัติแล้ว)</span>}</td>
                      <td className="border border-slate-200 px-1 py-1.5 text-center font-semibold text-emerald-700">{kp.target || '—'}</td>
                      {v.map((x, j) => { const ac = autoCells?.[j]; return <td key={j} className={`border border-slate-200 p-0 ${tone(meetsTarget(kp.target, shown[j]))}`}>
                        {ac ? <span title={ac.note ? `${ac.note} · ดึงจากข้อมูลในระบบ` : `${ak === 'audit' ? `${ac.n} / ${ac.d} คะแนน` : ak === 'pressure' ? `${ac.n} ราย / ${ac.d} วันนอน × 1,000` : `${ac.n} ราย / ${ac.d} device day × 1,000`} · ดึงจากข้อมูลในระบบ`} className="block px-1 py-1.5 text-center underline decoration-sky-300 decoration-dotted underline-offset-2">{ac.value}</span>
                        : edit ? <input value={x} aria-label={`${kp.name} ${MONTH_TH[FY_MONTHS[j]]}`} maxLength={50}
                            onChange={(e) => setVals((o) => ({ ...o, [key(s, k)]: v.map((y, n) => (n === j ? e.target.value : y)) }))}
                            className="w-full bg-transparent px-1 py-1.5 text-center focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-400" />
                          : <span className="block px-1 py-1.5 text-center">{x}</span>}
                      </td>; })}
                      <td className="border border-slate-200 px-1 py-1.5 text-center text-slate-600">{checks.length ? `${checks.filter(Boolean).length}/${checks.length}` : '—'}</td>
                    </tr>;
                  })}
                </React.Fragment>)}
                {!sec.kpis.length && <tr><td colSpan={15} className="border border-slate-200 px-3 py-4 text-center text-slate-400">ยังไม่มีตัวชี้วัด</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
