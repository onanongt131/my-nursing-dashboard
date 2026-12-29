'use client';

import NqaKpiBoard from '@/components/NqaKpiBoard';

/** ตัวชี้วัด 6 มิติ (NQA) ตามไฟล์ตัวชี้วัดกลุ่มการ QA */
export default function CategoryPage() {
  return (
    <div className="w-full min-w-0 max-w-full">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5"><NqaKpiBoard /></div>
    </div>
  );
}
