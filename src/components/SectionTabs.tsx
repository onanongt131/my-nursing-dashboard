'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { NSO_MENU } from '@/lib/nsoMenu';
import { committees, workforce, type WorkItem } from '@/lib/workMenus';

// แถบแท็บแนวนอนใต้หัวข้อ สำหรับส่วนที่มีหน้าย่อยไม่มาก (แทนเมนูด้านซ้าย)
const DASH: WorkItem[] = [
  { label: 'Executive', href: '/dashboard/nursing-dashboard/executive' },
  { label: 'Strategic', href: '/dashboard/nursing-dashboard/strategic' },
  { label: 'Quality & Safety', href: '/dashboard/nursing-dashboard/quality-safety' },
  { label: 'Workforce', href: '/dashboard/nursing-dashboard/workforce' },
  { label: 'People Excellence', href: '/dashboard/nursing-dashboard/people-excellence' },
  { label: 'Action & Risk', href: '/dashboard/nursing-dashboard/action-risk' },
];
const NSO: WorkItem[] = NSO_MENU.map(m => ({
  label: m.label.replace('ภาพรวมบริหารยุทธศาสตร์', 'ภาพรวม').replace('วิเคราะห์ ', '').replace(' 5 ด้าน', '').replace(' KPI', ''),
  href: m.href,
}));
const KPIS: WorkItem[] = [
  { label: 'KPI ตามหมวด', href: '/dashboard/category' },
  { label: 'KPI ตามแผน', href: '/dashboard/strategy' },
  { label: 'KPI RM', href: '/dashboard/rm' },
];
const MONTHLY: WorkItem[] = [
  { label: 'Productivity', href: '/dashboard/productivity' },
  { label: 'WP/QA', href: '/dashboard/wp-qa' },
  { label: 'IV Care', href: '/dashboard/iv-care' },
  { label: 'Audit Chart', href: '/dashboard/audit-chart' },
  { label: 'Fall', href: '/dashboard/fall-report' },
  { label: 'Pressure sore', href: '/dashboard/pressure-sore-report' },
  { label: 'Re-admit', href: '/dashboard/readmit-report' },
  { label: 'AMA', href: '/dashboard/ama-report' },
  { label: 'วันนอนผู้ป่วยใน', href: '/dashboard/inpatient-days' },
];

const under = (path: string, p: string) => path === p || path.startsWith(p + '/');

/** ชุดแท็บของหน้าปัจจุบัน หรือ null ถ้าหน้านี้ไม่มีแท็บ (เช่น หน่วยงานภายใน, 16 กลุ่มงาน) */
export function sectionTabsFor(path: string): { title: string; items: WorkItem[] } | null {
  if (under(path, '/dashboard/nso-strategy')) return { title: 'บริหารยุทธศาสตร์ NSO', items: NSO };
  if (under(path, '/dashboard/nursing-dashboard')) return { title: 'Nursing Dashboard', items: DASH };
  if (under(path, '/dashboard/staffing/inspection-report')) return null;
  if (under(path, '/dashboard/staffing')) return { title: 'อัตรากำลัง', items: workforce };
  if (under(path, '/dashboard/committee')) return { title: 'คณะกรรมการ', items: committees };
  if (KPIS.some(i => under(path, i.href))) return { title: 'ตัวชี้วัดตามแผน', items: KPIS };
  if (MONTHLY.some(i => under(path, i.href)) || under(path, '/dashboard/readmit-ama')) return { title: 'ตัวชี้วัดรายเดือน', items: MONTHLY };
  return null;
}

// หน้าแรกของส่วน (/dashboard/nso-strategy, /dashboard/staffing) ต้องตรงทุกตัว ไม่ใช่ prefix
const ROOTS = ['/dashboard/nso-strategy', '/dashboard/staffing'];
function isActive(path: string, href: string) {
  return ROOTS.includes(href) ? path === href : under(path, href);
}

export default function SectionTabs({ path, sidebarOpen, onToggleSidebar }: { path: string; sidebarOpen: boolean; onToggleSidebar: () => void }) {
  const tabs = sectionTabsFor(path);
  const activeRef = useRef<HTMLAnchorElement | null>(null);
  useEffect(() => { activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [path]);
  if (!tabs) return null;
  return (
    <div className="mt-3 flex min-w-0 items-center gap-2 rounded-xl border border-gray-100 bg-white px-2 py-1.5 shadow-sm">
      <button
        type="button"
        onClick={onToggleSidebar}
        aria-pressed={sidebarOpen}
        title={sidebarOpen ? 'ซ่อนเมนูด้านซ้าย' : 'แสดงเมนูด้านซ้าย'}
        aria-label={sidebarOpen ? 'ซ่อนเมนูด้านซ้าย' : 'แสดงเมนูด้านซ้าย'}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-emerald-900 transition hover:bg-emerald-50 ${sidebarOpen ? 'border-emerald-300 bg-emerald-50' : 'border-gray-200'}`}
      >
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      <span className="hidden shrink-0 border-r border-gray-200 pr-3 text-sm font-bold text-emerald-900 md:inline">{tabs.title}</span>
      <nav aria-label={tabs.title} className="flex min-w-0 flex-1 gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:thin]">
        {tabs.items.map(item => {
          const active = isActive(path, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              ref={active ? activeRef : undefined}
              aria-current={active ? 'page' : undefined}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm transition ${active ? 'bg-emerald-800 font-semibold text-white' : 'text-gray-700 hover:bg-emerald-50 hover:text-emerald-900'}`}
            >{item.label}</Link>
          );
        })}
      </nav>
    </div>
  );
}
