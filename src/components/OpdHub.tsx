'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createClient } from '@/utils/supabase/client';
import WpQaReport from '@/components/WpQaReport';
import { deptName, isOpdUnit } from '@/lib/opdUnits';

type Unit = { id: string | number; Department?: string | null; group?: string | null };

/** หน้า OPD รวม: ฝ่ายการพยาบาลดูผลรวมทุก OPD · แต่ละ OPD เปิดหน้าหน่วยงานของตนเพื่อลงข้อมูล */
export default function OpdHub() {
  const [units, setUnits] = useState<Unit[] | null>(null);
  useEffect(() => {
    createClient().from('departments').select('id,Department,group').order('id')
      .then(({ data }: { data: unknown[] | null }) => setUnits(((data ?? []) as Unit[]).filter(isOpdUnit)));
  }, []);

  return (
    <div className="w-full space-y-5 pb-12">
      <div className="rounded-3xl bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 px-6 py-6 text-white shadow-lg">
        <p className="text-sm text-emerald-200">กลุ่มภารกิจด้านการพยาบาล /</p>
        <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">OPD <span className="text-lg font-semibold text-emerald-200">รวมทุกหน่วย{units ? ` (${units.length} หน่วย)` : ''}</span></h1>
        <p className="mt-2 text-sm text-emerald-100/80">ผลรวมของทุกหน่วย OPD สำหรับฝ่ายการพยาบาล · การลงข้อมูลให้เปิดหน้าของ OPD แต่ละหน่วย</p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 font-bold text-slate-800">หน่วย OPD <span className="text-xs font-normal text-slate-500">กดเพื่อเปิดหน้าหน่วยงานและลงข้อมูล</span></h2>
        {units === null ? <p className="text-sm text-slate-500">กำลังโหลด…</p>
          : units.length === 0 ? <p className="text-sm text-slate-500">ไม่พบหน่วยงานในกลุ่ม OPD</p>
          : <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {units.map(u => (
                <Link key={String(u.id)} href={`/dashboard/departments/${encodeURIComponent(String(u.id))}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-teal-100 bg-teal-50/40 px-3 py-2 text-sm font-medium text-teal-900 transition hover:border-teal-300 hover:bg-teal-50">
                  <span className="truncate">{deptName(u)}</span><span aria-hidden="true" className="text-teal-500">›</span>
                </Link>
              ))}
            </div>}
      </section>

      <WpQaReport initialDept="opd" />
    </div>
  );
}
