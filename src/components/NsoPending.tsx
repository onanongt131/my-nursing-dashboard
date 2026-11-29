import Link from 'next/link';
import { NSO_MENU } from '@/lib/nsoMenu';

/** หน้าเมนูย่อย NSO ที่ยังไม่เปิดใช้ */
export default function NsoPending({ href }: { href: string }) {
  const item = NSO_MENU.find((m) => m.href === href);
  return (
    <div className="min-h-screen bg-gray-50/50 px-4 pb-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl pt-10">
        <div className="rounded-3xl border border-gray-100 bg-white p-8 text-center shadow-sm">
          <span className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">รอข้อมูล</span>
          <h1 className="mt-4 text-2xl font-black text-gray-900">{item?.label ?? 'บริหารยุทธศาสตร์ NSO'}</h1>
          {item && <p className="mt-2 text-sm text-gray-500">{item.desc}</p>}
          <p className="mt-6 text-sm text-gray-600">ส่วนนี้อยู่ระหว่างรอข้อมูลแผนยุทธศาสตร์ฝ่ายการพยาบาล ปี 2570–2574 จะเปิดใช้เมื่อแผนได้รับการรับรอง</p>
          <Link href="/dashboard/nso-strategy/kpi" className="mt-6 inline-block rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">ไปที่ KPI Dictionary</Link>
        </div>
      </div>
    </div>
  );
}
