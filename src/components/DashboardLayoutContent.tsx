'use client';

import { withOpdHub } from '@/lib/opdUnits';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { DashboardHeader } from '@/components/DashboardHeader';
import UniversalDashboardSidebar from '@/components/UniversalDashboardSidebar';
import SectionTabs, { sectionTabsFor } from '@/components/SectionTabs';
import { useIdleLogout } from '@/hooks/useIdleLogout';
import { RoleContext } from '@/lib/roleContext';

interface UserProfile {
  role?: string;
  department_id?: number | string | null;
  full_name?: string;
  group?: string | null;
  permissions?: string[];
}

interface DashboardLayoutContentProps {
  profile?: UserProfile | null;
  departments?: any[];
  children: ReactNode;
}

// Existing pages keep their URLs. Order matters: /nso-strategy must not be
// interpreted as the legacy /strategy tab.
const TAB_ROUTES: Record<string, string> = {
  home: '/dashboard',
  dashboard: '/dashboard',
  'nursing-dashboard': '/dashboard/nursing-dashboard/executive',
  nso: '/dashboard/nso-strategy',
  'nso-strategy': '/dashboard/nso-strategy',
  unit: '/dashboard/departments',
  category: '/dashboard/category',
  strategy: '/dashboard/strategy',
  productivity: '/dashboard/productivity',
  'wp-qa': '/dashboard/wp-qa',
  'audit-chart': '/dashboard/audit-chart',
  'readmit-report': '/dashboard/readmit-report',
  'fall-report': '/dashboard/fall-report',
  'pressure-sore-report': '/dashboard/pressure-sore-report',
  'ama-report': '/dashboard/ama-report',
  'inpatient-days': '/dashboard/inpatient-days',
  'bed-occupancy': '/dashboard/bed-occupancy',
  'iv-care': '/dashboard/iv-care',
  rm: '/dashboard/rm',
  staffing: '/dashboard/staffing',
  nursing: '/dashboard/nursing',
  committee: '/dashboard/committee/executive',
};

const SIDEBAR_KEY = 'dashboard.sidebarOpen';

function getActiveTab(pathname: string): string {
  if (pathname === '/dashboard' || pathname === '/dashboard/') return 'dashboard';
  if (pathname.startsWith('/dashboard/nso-strategy')) return 'nso-strategy';
  if (pathname.startsWith('/dashboard/nursing-dashboard')) return 'nursing-dashboard';
  if (pathname.startsWith('/dashboard/departments')) return 'unit';
  if (pathname.startsWith('/dashboard/category')) return 'category';
  if (pathname.startsWith('/dashboard/strategy')) return 'strategy';
  if (pathname.startsWith('/dashboard/productivity')) return 'productivity';
  if (pathname.startsWith('/dashboard/wp-qa')) return 'wp-qa';
  if (pathname.startsWith('/dashboard/readmit-report')) return 'readmit-report';
  if (pathname.startsWith('/dashboard/fall-report')) return 'fall-report';
  if (pathname.startsWith('/dashboard/pressure-sore-report')) return 'pressure-sore-report';
  if (pathname.startsWith('/dashboard/ama-report')) return 'ama-report';
  if (pathname.startsWith('/dashboard/inpatient-days')) return 'inpatient-days';
  if (pathname.startsWith('/dashboard/bed-occupancy')) return 'bed-occupancy';
  if (pathname.startsWith('/dashboard/audit-chart')) return 'audit-chart';
  if (pathname === '/dashboard/iv-care' || pathname.startsWith('/dashboard/iv-care/')) return 'iv-care';
  if (pathname.startsWith('/dashboard/rm')) return 'rm';
  if (pathname.startsWith('/dashboard/staffing')) return 'staffing';
  if (pathname.startsWith('/dashboard/nursing')) return 'nursing';
  if (pathname.startsWith('/dashboard/committee')) return 'committee';
  // Other dashboard pages (including /admin) should not be mislabeled Home.
  return '';
}

export default function DashboardLayoutContent({
  profile,
  departments = [],
  children,
}: DashboardLayoutContentProps) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const { showWarning, setShowWarning } = useIdleLogout(5); // Preserve the existing 5-minute configuration.

  const activeTab = useMemo(() => getActiveTab(pathname), [pathname]);
  const sectionFromPath = (path: string): string | null => {
    if (path.startsWith('/dashboard/nso-strategy')) return 'nso';
    if (path.startsWith('/dashboard/nursing-dashboard')) return 'dashboard';
    if (path === '/dashboard') return null;
    // หน้าหน่วยงานของฉัน: ไม่ต้องแสดง Sidebar "ระบบงาน"
    // หน่วยงานของฉัน (หลัก + ที่ดูแลเพิ่ม)
    const ownIds = [profile?.department_id, ...((profile as { department_ids?: unknown[] } | null)?.department_ids ?? [])].filter(v => v != null && String(v).trim() !== '').map(String);
    if (ownIds.some(id => { const own = `/dashboard/departments/${encodeURIComponent(id)}`; return path === own || path.startsWith(own + '/'); })) return null;
    if (path === '/dashboard/staffing/inspection-report' || path.startsWith('/dashboard/staffing/inspection-report/')) return 'report';
    if (['/dashboard/category','/dashboard/strategy','/dashboard/rm','/dashboard/productivity','/dashboard/wp-qa','/dashboard/iv-care','/dashboard/audit-chart','/dashboard/fall-report','/dashboard/pressure-sore-report','/dashboard/readmit-report','/dashboard/ama-report','/dashboard/readmit-ama','/dashboard/inpatient-days','/dashboard/bed-occupancy'].some(p => path === p || path.startsWith(p+'/'))) return 'report';
    return 'work';
  };
  const [selectedSidebar, setSelectedSidebar] = useState<string | null>(() => sectionFromPath(pathname));
  // เมนูซ้ายของหน้าที่มีแท็บ/รายงาน: ปิดเป็นค่าเริ่มต้น ผู้ใช้กด ☰ เปิดได้ และจำค่าไว้ในเครื่อง
  const [sidebarPref, setSidebarPref] = useState(false);
  useEffect(() => {
    try { setSidebarPref(window.localStorage.getItem(SIDEBAR_KEY) === '1'); } catch { /* ใช้ค่าเริ่มต้น */ }
  }, []);
  const toggleSidebarPref = useCallback((open?: boolean) => {
    setSidebarPref(prev => {
      const next = open ?? !prev;
      try { window.localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  }, []);
  useEffect(() => {
    setSelectedSidebar(sectionFromPath(pathname));
  }, [pathname]);
  const [navigationTarget,setNavigationTarget]=useState<{from:string;to:string}|null>(null);
  const pageContent=navigationTarget&&pathname===navigationTarget.from&&pathname!==navigationTarget.to?<div role="status" className="rounded-2xl border border-teal-100 bg-white p-8 text-center text-sm text-teal-800">กำลังเปิดหน้า…</div>:children;
  useEffect(()=>{if(navigationTarget&&pathname!==navigationTarget.from)setNavigationTarget(null);},[pathname,navigationTarget]);
  const isReport = selectedSidebar === 'report';
  const pressureSoreEntry = !!profile?.permissions?.includes('pressure_sore_all') || profile?.role === 'admin' || profile?.role === 'head_nurse';
  const menuDepartments = useMemo(() => withOpdHub(departments), [departments]);
  const tabUnits = useMemo(() => menuDepartments.flatMap((d: { id?: unknown; Department?: string; department_name?: string; name?: string; group?: string | null; group_name?: string | null }) => {
    const name = d.Department || d.department_name || d.name;
    return d.id == null || !name ? [] : [{ id: String(d.id), name, group: d.group || d.group_name || 'กลุ่มงานทั่วไป' }];
  }), [menuDepartments]);
  // หน้าหน่วยงานของฉัน (sectionFromPath = null) ไม่แสดงแถบแท็บ
  const hasTabs = sectionFromPath(pathname) !== null && sectionTabsFor(pathname) !== null;
  // หน่วยงานภายใน / 16 กลุ่มงาน ยังแสดงเมนูซ้ายตามเดิม ส่วนอื่นซ่อนไว้จนกว่าจะกด ☰
  const collapsible = hasTabs || isReport || selectedSidebar === 'nso' || selectedSidebar === 'dashboard';
  const showSidebar = selectedSidebar !== null && (!collapsible || sidebarPref);

  const handleTabChange = useCallback((tabName: string) => {
    const targetPath = TAB_ROUTES[tabName];
    if (!targetPath) return; // Unknown tabs must not unexpectedly redirect to Home.
    if (pathname !== targetPath) router.push(targetPath);
  }, [pathname, router]);

  return (
    <RoleContext.Provider value={profile?.role}>
    <div className="min-h-screen w-full min-w-0 max-w-full overflow-x-hidden bg-gray-50 px-3 pb-4 pt-0 sm:px-4 md:px-6 md:pb-6">
      <div className="relative z-30 w-full rounded-2xl border border-gray-100 bg-white shadow-sm">
        <DashboardHeader
          departmentId={profile?.department_id}
          onNavigate={(section,href)=>{setSelectedSidebar(sectionFromPath(href)===null?null:section);if(pathname!==href){setNavigationTarget({from:pathname,to:href});router.push(href);}}}
          title="กลุ่มภารกิจด้านการพยาบาล"
          activeTab={activeTab}
          onTabChange={handleTabChange}
          departments={menuDepartments}
          userName={profile?.full_name}
          userRole={profile?.role}
          userGroup={profile?.group ?? undefined}
          selectedSidebar={selectedSidebar}
          onSidebarSelect={setSelectedSidebar}
        />
      </div>

      {hasTabs && (
        <SectionTabs path={pathname} units={tabUnits} pressureSoreEntry={pressureSoreEntry} sidebarOpen={showSidebar} onToggleSidebar={() => toggleSidebarPref(!showSidebar)} />
      )}

      {selectedSidebar !== null && (showSidebar || (collapsible && !hasTabs)) ? (
        <div className="relative mt-4 flex w-full min-w-0 max-w-full flex-col items-start gap-4 lg:flex-row lg:gap-5">
          {showSidebar && (
            <div className="w-full min-w-0 shrink-0 lg:w-64">
              <UniversalDashboardSidebar
                departmentId={profile?.department_id ?? null}
                pressureSoreEntry={pressureSoreEntry}
                departments={menuDepartments}
                selectedSection={selectedSidebar}
                onClose={() => (collapsible ? toggleSidebarPref(false) : setSelectedSidebar(null))}
              />
            </div>
          )}
          <main className="relative w-full min-w-0 max-w-full flex-1 overflow-visible">
            {collapsible && !hasTabs && (
              <button
                type="button"
                onClick={() => toggleSidebarPref(!showSidebar)}
                className="absolute right-2 top-2 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-emerald-200 bg-white/95 text-emerald-900 shadow-sm transition hover:bg-emerald-50 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 lg:-left-[26px] lg:right-auto lg:top-3"
                aria-label={showSidebar ? 'ซ่อนเมนูด้านซ้าย' : 'แสดงเมนูด้านซ้าย'}
                title={showSidebar ? 'ซ่อนเมนูด้านซ้าย' : 'แสดงเมนูด้านซ้าย'}
                aria-pressed={showSidebar}
              >
                {!showSidebar ? (
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <path d="M9 4v16" /><path d="m14 9-3 3 3 3" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <path d="M9 4v16" /><path d="m13 9 3 3-3 3" />
                  </svg>
                )}
              </button>
            )}
            <div className="w-full min-w-0 max-w-full overflow-x-auto overscroll-x-contain">
              {pageContent}
            </div>
          </main>
        </div>
      ) : (
        <main className="relative mt-4 w-full min-w-0 max-w-full overflow-x-auto">
          {pageContent}
        </main>
      )}

      {showWarning && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="idle-warning-title"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 text-center shadow-xl">
            <h3 id="idle-warning-title" className="text-lg font-bold text-gray-800">
              ไม่มีการเคลื่อนไหว
            </h3>
            <p className="text-sm text-gray-500">
              ระบบจะทำการออกจากระบบอัตโนมัติในอีก 1 นาที เนื่องจากไม่มีการใช้งาน
            </p>
            <button
              type="button"
              onClick={() => setShowWarning(false)}
              className="w-full rounded-xl bg-emerald-800 py-2 font-bold text-white shadow-sm transition hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
            >
              ใช้งานต่อ
            </button>
          </div>
        </div>
      )}
    </div>
    </RoleContext.Provider>
  );
}
