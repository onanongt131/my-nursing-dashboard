'use client';

import { useEffect, useMemo, useState } from 'react';
import { PLAN_SEED, type PlanDoc } from '@/lib/planSeed';
import type { PlanEntry } from '@/lib/planKpiEntries';
import { PlanKpiEntry, type Dept } from '@/components/PlanKpiResults';

/** หน่วยงานของฉัน → แผนปฏิบัติการ: บันทึกตัวชี้วัดแผนยุทธศาสตร์ 2570–2574 ของหน่วยงานนี้ */
export default function UnitPlanKpiPanel({ departmentId }: { departmentId: number }) {
  const [doc, setDoc] = useState<PlanDoc | null>(null);
  const [entries, setEntries] = useState<PlanEntry[]>([]);
  const [depts, setDepts] = useState<Dept[]>([]);
  const [editable, setEditable] = useState<number[]>([]);
  const [ready, setReady] = useState(true);
  const [no, setNo] = useState(1);
  const load = () => fetch('/api/plan-kpi-entries', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => {
    if (!b) return;
    setEntries((b.entries ?? []).map((e: any) => ({ ...e, department_id: Number(e.department_id), year: Number(e.year), numerator: Number(e.numerator), denominator: e.denominator === null ? null : Number(e.denominator) })));
    setDepts(b.departments ?? []); setEditable(b.editable ?? []); setReady(b.ready !== false);
  }).catch(() => {});
  useEffect(() => {
    load();
    fetch('/api/nso-documents?key=plan', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => setDoc((d?.content as PlanDoc) ?? PLAN_SEED));
  }, []);
  const years = useMemo(() => { const m = String(doc?.period ?? '').match(/(25\d\d)\D+(25\d\d)/); const a = m ? Number(m[1]) : 2570, b = m ? Number(m[2]) : 2574; return Array.from({ length: Math.max(1, b - a + 1) }, (_, i) => a + i); }, [doc]);
  if (!doc) return <p className="p-6 text-center text-sm text-gray-500">กำลังโหลดตัวชี้วัดตามแผน…</p>;
  const strategy = doc.strategies.find((s) => s.no === no) ?? doc.strategies[0];
  return (
    <div className="space-y-3">
      {!ready && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">ยังไม่ได้สร้างตาราง plan_kpi_entries — แจ้งผู้ดูแลระบบให้รัน supabase/plan_kpi_entries.sql ก่อนบันทึกข้อมูล</p>}
      <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {doc.strategies.map((s) => (
          <button key={s.no} type="button" onClick={() => setNo(s.no)} className={`flex min-h-14 w-full flex-col items-center justify-center rounded-xl border px-3 py-2 text-center text-sm transition ${s.no === strategy.no ? 'border-emerald-700 bg-emerald-700 text-white shadow-md' : 'border-gray-200 bg-white text-gray-700 hover:bg-emerald-50'}`}>
            <span className="text-[11px] opacity-80">ยุทธศาสตร์ที่ {s.no}</span><span className="font-bold">{s.name}</span>
          </button>
        ))}
      </div>
      <PlanKpiEntry key={strategy.no} strategy={strategy} years={years} depts={depts} editable={editable} entries={entries} onSaved={load} lockDept={departmentId} />
    </div>
  );
}
