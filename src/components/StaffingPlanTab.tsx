'use client';
import {useEffect, useState} from 'react';
import Link from 'next/link';
import PlanSummary, {usePlanSummary, type PlanItem} from '@/components/StaffingPlanSummary';

/** แท็บ "กรอบอัตรากำลัง" ใน Workforce Dashboard: สรุปแผนอัตรากำลังของปีงบประมาณที่เดือนนั้นอยู่ (ดูอย่างเดียว) */
export default function StaffingPlanTab({month}: {month: string}) {
  const [y, m] = month.split('-').map(Number);
  const year = (m >= 10 ? y + 1 : y) + 543;
  const [items, setItems] = useState<PlanItem[]>([]);
  const [error, setError] = useState(''), [loading, setLoading] = useState(true);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true); setError('');
    fetch(`/api/staffing-plan?year=${year}`, {cache: 'no-store', signal: c.signal})
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'โหลดข้อมูลไม่สำเร็จ'); setItems(j.items || []); })
      .catch(e => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'โหลดข้อมูลไม่สำเร็จ'); })
      .finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, [year]);
  const summary = usePlanSummary(items);
  return (
    <section className="w-full space-y-4 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-emerald-900">กรอบอัตรากำลัง ปีงบประมาณ {year}</h2>
          <p className="text-xs text-gray-500">กรอบที่เสนอ vs มีจริง ทุกหน่วยงาน • ภาระงานหอผู้ป่วยในใช้สูตรเดียวกับแท็บ WISN • RN มีจริงดึงจากแท็บ WISN</p>
        </div>
        <Link href="/dashboard/staffing/plan" className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">ดูรายหน่วยงาน / แก้ไข →</Link>
      </div>
      {error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {loading ? <div className="p-6 text-center text-sm text-gray-500">กำลังโหลด…</div> : !error && <PlanSummary summary={summary} />}
    </section>
  );
}
