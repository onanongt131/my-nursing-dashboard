'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { committees, nursingBranches, workforce, type WorkItem } from '@/lib/workMenus';
import { useCommitteeNames, withCommitteeNames } from '@/lib/useCommitteeNames';

type Unit = { id: string; name: string; group: string };

const linkCls = 'block rounded-lg px-3 py-2 text-sm text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600';

function Card({ title, count, children, className = '' }: { title: string; count?: number; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-gray-100 bg-white p-4 shadow-sm ${className}`}>
      <h2 className="mb-2 flex items-center justify-between gap-2 border-b border-emerald-100 pb-2 text-base font-bold text-emerald-950">
        <span>{title}</span>
        {count != null && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">{count}</span>}
      </h2>
      {children}
    </section>
  );
}

const match = (q: string, s: string) => !q || s.toLowerCase().includes(q);
const filterItems = (q: string, items: WorkItem[]) => items.filter(i => match(q, i.label));

export default function WorkHub({ units, pressureSoreEntry }: { units: Unit[]; pressureSoreEntry: boolean }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const unitGroups = useMemo(() => {
    const map = new Map<string, Unit[]>();
    units.forEach(u => { if (match(q, u.name) || match(q, u.group)) map.set(u.group, [...(map.get(u.group) || []), u]); });
    return [...map.entries()];
  }, [units, q]);
  const branches = nursingBranches.map((b, i) => ({ ...b, no: i + 1 })).filter(b => match(q, b.label));
  const committeeNames = useCommitteeNames();
  const comm = filterItems(q, withCommitteeNames(committees, committeeNames));
  const staff = filterItems(q, workforce);
  const entry = filterItems(q, [{ label: 'บันทึก IV care', href: '/dashboard/iv-care-entry' }, ...(pressureSoreEntry ? [{ label: 'บันทึก Pressure sore (ทุกหน่วยงาน)', href: '/dashboard/pressure-sore-entry' }] : [])]);
  const unitCount = unitGroups.reduce((n, [, l]) => n + l.length, 0);
  const nothing = unitCount + branches.length + comm.length + staff.length + entry.length === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-emerald-950">ระบบงาน</h1>
          <p className="text-sm text-slate-500">เลือกหน่วยงาน กลุ่มงาน คณะกรรมการ หรือระบบอัตรากำลัง</p>
        </div>
        <label className="relative w-full sm:w-80">
          <span className="sr-only">ค้นหาเมนู</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input value={query} onChange={e => setQuery(e.target.value)} type="search" placeholder="ค้นหาหน่วยงาน / เมนู" className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
        </label>
      </div>

      {nothing && <p className="rounded-2xl border border-dashed border-gray-200 bg-white p-6 text-center text-sm text-slate-500">ไม่พบเมนูที่ค้นหา</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        {(unitCount > 0 || !q) && (
          <Card title="หน่วยงานภายใน" count={unitCount} className="lg:col-span-2">
            {units.length === 0 ? <p className="p-2 text-sm text-slate-500">ยังไม่มีข้อมูลหน่วยงาน</p> : (
              <div className="columns-1 gap-4 sm:columns-2 xl:columns-3">
                {unitGroups.map(([group, list]) => (
                  <div key={group} className="mb-3 break-inside-avoid">
                    <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wide text-emerald-700">{group}</p>
                    {list.map(u => <Link key={u.id} href={`/dashboard/departments/${encodeURIComponent(u.id)}`} className={linkCls}>{u.name}</Link>)}
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
        <div className="space-y-4">
          {staff.length > 0 && <Card title="อัตรากำลัง" count={staff.length}>{staff.map(i => <Link key={i.href} href={i.href} className={linkCls}>{i.label}</Link>)}</Card>}
          {comm.length > 0 && <Card title="คณะกรรมการ" count={comm.length}>{comm.map(i => <Link key={i.href} href={i.href} className={linkCls}>{i.label}</Link>)}</Card>}
          {entry.length > 0 && <Card title="บันทึกข้อมูล">{entry.map(i => <Link key={i.href} href={i.href} className={linkCls}>{i.label}</Link>)}</Card>}
        </div>
        {branches.length > 0 && (
          <Card title="16 กลุ่มงาน" count={branches.length} className="lg:col-span-3">
            <div className="grid gap-1 sm:grid-cols-2 xl:grid-cols-4">
              {branches.map(b => (
                <Link key={b.href} href={b.href} className={`${linkCls} flex items-start gap-2`}>
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-800">{b.no}</span>
                  <span>{b.label}</span>
                </Link>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
