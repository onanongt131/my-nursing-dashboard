'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { NSO_MENU } from '@/lib/nsoMenu';
import { committees, nursingBranches, workforce, type WorkItem } from '@/lib/workMenus';
import { useCommitteeNames, withCommitteeNames } from '@/lib/useCommitteeNames';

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
  { label: 'ตัวชี้วัด 6 มิติ (NQA)', href: '/dashboard/category' },
  { label: 'ตัวชี้วัดตามแผนยุทธศาสตร์', href: '/dashboard/strategy' },
  { label: 'ตัวชี้วัดความเสี่ยง (RM)', href: '/dashboard/rm' },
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
  { label: 'การใช้เตียง (ครองเตียง/หมุนเวียน)', href: '/dashboard/bed-occupancy' },
];

/** แถบเมนู "รายงาน": แต่ละกลุ่มเป็นปุ่มเลื่อนลง */
const REPORT_TABS: { label: string; children: WorkItem[] }[] = [
  { label: 'ตัวชี้วัดองค์กรพยาบาล', children: KPIS },
  { label: 'ตัวชี้วัดรายเดือน', children: MONTHLY },
  { label: 'รายงานประจำวัน', children: [{ label: 'รายงานเวรตรวจการ', href: '/dashboard/staffing/inspection-report' }] },
];

const under = (path: string, p: string) => path === p || path.startsWith(p + '/');

type MenuItem = WorkItem & { group?: string };
type Tab = { label: string; href?: string; children?: MenuItem[] };
export type TabUnit = { id: string; name: string; group: string };

/** แถบเมนู "ระบบงาน": แต่ละกลุ่มเป็นปุ่มเลื่อนลงแสดงเมนูย่อย */
function workTabs(units: TabUnit[], pressureSoreEntry: boolean): Tab[] {
  const tabs: Tab[] = [
    { label: 'หน่วยงานภายใน', children: units.map(u => ({ label: u.name, group: u.group, href: `/dashboard/departments/${encodeURIComponent(u.id)}` })) },
    { label: '16 กลุ่มงาน', children: nursingBranches.map((b, i) => ({ label: `${i + 1}. ${b.label}`, href: b.href })) },
    { label: 'คณะกรรมการ', children: committees },
    { label: 'อัตรากำลัง', children: workforce },
  ];
  tabs.push({ label: 'บันทึกข้อมูล', children: [
    { label: 'บันทึก IV care', href: '/dashboard/iv-care-entry' },
    ...(pressureSoreEntry ? [{ label: 'บันทึก Pressure sore (ทุกหน่วยงาน)', href: '/dashboard/pressure-sore-entry' }] : []),
  ] });
  return tabs;
}
export const isWorkPath = (path: string) =>
  path === '/dashboard/work' || under(path, '/dashboard/departments') || path.startsWith('/dashboard/nursing/') ||
  under(path, '/dashboard/pressure-sore-entry') || under(path, '/dashboard/iv-care-entry') || under(path, '/dashboard/committee') ||
  (under(path, '/dashboard/staffing') && !under(path, '/dashboard/staffing/inspection-report'));

/** ชุดแท็บของหน้าปัจจุบัน หรือ null ถ้าหน้านี้ไม่มีแท็บ (เช่น หน่วยงานภายใน, 16 กลุ่มงาน) */
export function sectionTabsFor(path: string, units: TabUnit[] = [], pressureSoreEntry = false): { title: string; items: Tab[] } | null {
  if (isWorkPath(path)) return { title: 'ระบบงาน', items: workTabs(units, pressureSoreEntry) };
  if (under(path, '/dashboard/nso-strategy')) return { title: 'บริหารยุทธศาสตร์ NSO', items: NSO };
  if (under(path, '/dashboard/nursing-dashboard')) return { title: 'Nursing Dashboard', items: DASH };
  if (KPIS.some(i => under(path, i.href)) || MONTHLY.some(i => under(path, i.href)) || under(path, '/dashboard/readmit-ama') || under(path, '/dashboard/staffing/inspection-report')) {
    return { title: 'รายงาน', items: REPORT_TABS };
  }
  return null;
}

// หน้าแรกของส่วน (/dashboard/nso-strategy, /dashboard/staffing) ต้องตรงทุกตัว ไม่ใช่ prefix
const ROOTS = ['/dashboard/nso-strategy', '/dashboard/staffing'];
function isActive(path: string, href: string) {
  return ROOTS.includes(href) ? path === href : under(path, href);
}

function Dropdown({ tab, path, active }: { tab: Tab; path: string; active: boolean }) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { setPos(null); }, [path]);
  useEffect(() => {
    if (!pos) return;
    const close = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      const t = e.target as Node;
      if (e.type === 'pointerdown' && (btnRef.current?.contains(t) || boxRef.current?.contains(t))) return;
      if (e.type === 'scroll' && boxRef.current?.contains(t)) return;
      setPos(null);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [pos]);
  const items = tab.children ?? [];
  const toggle = () => {
    if (pos) { setPos(null); return; }
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(items.some(i => i.group) ? 560 : 340, window.innerWidth - 16);
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), top: r.bottom + 6 });
  };
  const grouped = items.some(i => i.group);
  const groups = grouped ? [...items.reduce((m, i) => m.set(i.group!, [...(m.get(i.group!) || []), i]), new Map<string, MenuItem[]>())] : [];
  const linkCls = (href: string) => `block rounded-lg px-3 py-1.5 text-sm ${isActive(path, href) ? 'bg-emerald-800 font-semibold text-white' : 'text-gray-700 hover:bg-emerald-50 hover:text-emerald-900'}`;
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        aria-expanded={!!pos}
        aria-haspopup="true"
        className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-sm transition ${active ? 'bg-emerald-800 font-semibold text-white' : 'text-gray-700 hover:bg-emerald-50 hover:text-emerald-900'}`}
      >
        {tab.label}
        <svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${pos ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {pos && (
        <div
          ref={boxRef}
          role="menu"
          style={{ left: pos.left, top: pos.top, width: Math.min(grouped ? 560 : 340, window.innerWidth - 16) }}
          className="fixed z-50 max-h-[60vh] overflow-y-auto whitespace-normal rounded-xl border border-gray-100 bg-white p-2 shadow-lg"
        >
          {items.length === 0 && <p className="p-2 text-sm text-slate-500">ยังไม่มีข้อมูล</p>}
          {grouped ? (
            <div className="columns-1 gap-3 sm:columns-2">
              {groups.map(([g, list]) => (
                <div key={g} className="mb-2 break-inside-avoid">
                  <p className="px-3 pb-0.5 pt-1 text-xs font-bold text-emerald-700">{g}</p>
                  {list.map(i => <Link key={i.href} href={i.href} role="menuitem" onClick={() => setPos(null)} className={linkCls(i.href)}>{i.label}</Link>)}
                </div>
              ))}
            </div>
          ) : items.map(i => <Link key={i.href} href={i.href} role="menuitem" onClick={() => setPos(null)} className={linkCls(i.href)}>{i.label}</Link>)}
        </div>
      )}
    </>
  );
}

export default function SectionTabs({ path, sidebarOpen, onToggleSidebar, units = [], pressureSoreEntry = false }: { path: string; sidebarOpen: boolean; onToggleSidebar: () => void; units?: TabUnit[]; pressureSoreEntry?: boolean }) {
  const names = useCommitteeNames();
  const base = sectionTabsFor(path, units, pressureSoreEntry);
  const tabs = base && { ...base, items: base.items.map((t) => t.label === 'คณะกรรมการ' && t.children ? { ...t, children: withCommitteeNames(t.children, names) } : t) };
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
          if (item.children) {
            return <Dropdown key={item.label} tab={item} path={path} active={item.children.some(c => isActive(path, c.href))} />;
          }
          const href = item.href!;
          const active = isActive(path, href);
          return (
            <Link
              key={href}
              href={href}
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
