'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { DashboardHeader } from '@/components/DashboardHeader';
import { fetchKpis } from '@/lib/kpiReportClient';
import { calculateYearlySummary, checkStatus } from '@/utils/kpiCalculations';

// ยุทธศาสตร์ตาม "KPI ตามแผน" (kpis.strategic_id)
const STRATEGIES = [
  { id: '1', name: 'Service Excellence' },
  { id: '2', name: 'Medical and Wellness Tourism Model' },
  { id: '3', name: 'PP&P Excellence' },
  { id: '4', name: 'Personnel Excellence' },
  { id: '5', name: 'Governance Excellence' },
];
type Perf = { total: number; withData: number; passed: number; score: number | null };
function performance(kpis: any[], year: number): Perf {
  let withData = 0, passed = 0;
  for (const k of kpis) {
    const avg = calculateYearlySummary(k.kpi_entries || [], year, k.Type);
    if (avg === '-' || avg === '' || !Number.isFinite(Number(avg))) continue;
    withData++;
    if (checkStatus(Number(avg), k.target_value, k.operator)) passed++;
  }
  return { total: kpis.length, withData, passed, score: withData ? Math.round((passed / withData) * 100) : null };
}
const dot = (v: number | null) => (v === null ? 'bg-gray-300' : v >= 80 ? 'bg-emerald-500' : v >= 60 ? 'bg-amber-400' : 'bg-rose-500');

export default function NursingExecutiveDashboard() {
  // State สำหรับ Filter เบื้องต้น
  const [fiscalYear, setFiscalYear] = useState('2570');
  const [month, setMonth] = useState('all');
  const [group, setGroup] = useState('all');
  const [department, setDepartment] = useState('all');
  const [kpis, setKpis] = useState<any[] | null>(null);
  const [kpiError, setKpiError] = useState('');
  useEffect(() => { fetchKpis().then(({ data, error }) => { setKpis(data ?? []); setKpiError(error?.message ?? ''); }); }, []);
  const year = Number(fiscalYear);
  const strategic = useMemo(() => {
    const list = (kpis ?? []).filter((k) => STRATEGIES.some((s) => s.id === String(k.strategic_id ?? '')));
    return {
      rows: STRATEGIES.map((s) => ({ ...s, ...performance(list.filter((k) => String(k.strategic_id) === s.id), year) })),
      all: performance(list, year),
      prev: performance(list, year - 1),
    };
  }, [kpis, year]);
  const strategicChange = strategic.all.score !== null && strategic.prev.score !== null ? strategic.all.score - strategic.prev.score : null;

  return (
    <div className="min-h-screen bg-gray-100/60 pb-12">
        {/* 1. FILTER BAR SECTION */}
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* ปีงบประมาณ */}
            <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 px-3 py-2 rounded-xl text-sm">
              <span className="text-gray-500 font-medium">ปีงบประมาณ:</span>
              <select 
                value={fiscalYear} 
                onChange={(e) => setFiscalYear(e.target.value)}
                className="bg-transparent font-semibold text-gray-800 focus:outline-none cursor-pointer"
              >
                <option value="2570">2570</option>
                <option value="2569">2569</option>
                <option value="2568">2568</option>
                <option value="2567">2567</option>
              </select>
            </div>

            {/* เดือน */}
            <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 px-3 py-2 rounded-xl text-sm">
              <span className="text-gray-500 font-medium">เดือน:</span>
              <select 
                value={month} 
                onChange={(e) => setMonth(e.target.value)}
                className="bg-transparent font-semibold text-gray-800 focus:outline-none cursor-pointer"
              >
                <option value="all">ทุกเดือน</option>
                <option value="1">ตุลาคม</option>
                <option value="2">พฤศจิกายน</option>
                <option value="3">ธันวาคม</option>
                <option value="4">มกราคม</option>
                <option value="5">กุมภาพันธ์</option>
                <option value="6">มีนาคม</option>
                <option value="7">เมษายน</option>
                <option value="8">พฤษภาคม</option>
                <option value="9">มิถุนายน</option>
                <option value="10">กรกฎาคม</option>
                <option value="11">สิงหาคม</option>
                <option value="12">กันยายน</option>
              </select>
            </div>

            {/* กลุ่มงาน */}
            <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 px-3 py-2 rounded-xl text-sm">
              <span className="text-gray-500 font-medium">กลุ่มงาน:</span>
              <select 
                value={group} 
                onChange={(e) => setGroup(e.target.value)}
                className="bg-transparent font-semibold text-gray-800 focus:outline-none cursor-pointer"
              >
                <option value="all">ทุกกลุ่มงาน</option>
                <option value="ipd">กลุ่มงานผู้ป่วยใน</option>
                <option value="opd">กลุ่มงานผู้ป่วยนอก</option>
              </select>
            </div>

            {/* หน่วยงาน */}
            <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 px-3 py-2 rounded-xl text-sm">
              <span className="text-gray-500 font-medium">หน่วยงาน:</span>
              <select 
                value={department} 
                onChange={(e) => setDepartment(e.target.value)}
                className="bg-transparent font-semibold text-gray-800 focus:outline-none cursor-pointer"
              >
                <option value="all">ทุกหน่วยงาน</option>
              </select>
            </div>
          </div>

          <div className="text-xs text-gray-400 font-medium">
            ข้อมูลล่าสุด: 28/02/2026
          </div>
        </div>

        {/* 2. TOP METRICS CARDS (5 ด้าน) */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {[
            { title: 'Strategic KPI', val: kpis === null ? '…' : strategic.all.score === null ? '—' : `${strategic.all.score}%`, change: strategicChange === null ? '' : `${strategicChange >= 0 ? '▲' : '▼'} ${Math.abs(strategicChange)}%`, status: dot(strategic.all.score), note: strategic.all.withData ? `ผ่าน ${strategic.all.passed}/${strategic.all.withData} ตัวชี้วัด · เทียบปี ${year - 1}` : 'KPI ตามแผน ยังไม่มีผลปีนี้' },
            { title: 'Action Plan', val: '82%', change: '▲ 5%', status: 'bg-emerald-500' },
            { title: 'Quality & Safety', val: '91%', change: '▲ 2%', status: 'bg-emerald-500' },
            { title: 'Workforce', val: '76%', change: '▼ 4%', status: 'bg-rose-500' },
            { title: 'Competency', val: '93%', change: '▲ 6%', status: 'bg-emerald-500' },
          ].map((item, idx) => (
            <div key={idx} className="bg-white rounded-2xl p-4 shadow-sm border border-gray-200 flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold text-gray-500 uppercase">{item.title}</span>
                <div className="flex items-baseline justify-between mt-2">
                  <span className="text-2xl font-extrabold text-gray-800">{item.val}</span>
                  <span className={`w-3 h-3 rounded-full ${item.status}`}></span>
                </div>
              </div>
              {'note' in item ? <span className="mt-3 text-xs font-semibold text-gray-500">{item.change && <span className={item.change.includes('▲') ? 'text-emerald-600' : 'text-rose-600'}>{item.change} </span>}{item.note as string}</span>
                : <span className={`text-xs font-semibold mt-3 ${item.change.includes('▲') ? 'text-emerald-600' : 'text-rose-600'}`}>
                {item.change} จากเดือนก่อน
              </span>}
            </div>
          ))}
        </div>

        {/* 3. 5 STRATEGIC PERFORMANCE */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-gray-100 pb-2">
            <h3 className="text-base font-bold text-gray-800">5 STRATEGIC PERFORMANCE</h3>
            <span className="text-xs text-gray-500">ร้อยละ KPI ตามแผนที่ผ่านเป้า ปีงบ {year} (เฉพาะตัวที่มีผล)</span>
          </div>
          {kpiError && <p role="alert" className="mb-3 text-sm text-red-700">{kpiError}</p>}
          <div className="space-y-4">
            {strategic.rows.map((r) => ({ code: `ยุทธศาสตร์ ${r.id}`, name: r.name, score: r.score, status: dot(r.score), detail: !r.total ? 'ยังไม่มี KPI ในยุทธศาสตร์นี้' : !r.withData ? `ยังไม่มีผล (${r.total} ตัวชี้วัด)` : `ผ่าน ${r.passed}/${r.withData}${r.total > r.withData ? ` · ยังไม่มีผล ${r.total - r.withData}` : ''}` })).map((st, i) => (
              <div key={i} className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div className="flex items-center gap-3 w-72">
                  <span className="shrink-0 whitespace-nowrap text-xs font-bold px-2.5 py-1 bg-gray-100 text-gray-600 rounded-lg">{st.code}</span>
                  <span className="min-w-0"><span className="block text-sm font-semibold text-gray-700">{st.name}</span><span className="block text-[11px] text-gray-400">{kpis === null ? 'กำลังโหลด…' : st.detail}</span></span>
                </div>
                <div className="flex-1 flex items-center gap-4">
                  <div className="flex-1 bg-gray-100 h-3 rounded-full overflow-hidden">
                    <div className="bg-emerald-700 h-full rounded-full" style={{ width: `${st.score ?? 0}%` }}></div>
                  </div>
                  <span className="text-sm font-bold text-gray-800 w-12 text-right">{st.score === null ? '—' : `${st.score}%`}</span>
                  <span className={`w-3 h-3 rounded-full ${st.status}`}></span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 4. KPI TREND & MANAGEMENT ATTENTION */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* ซ้าย: KPI Trend */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
            <h3 className="text-base font-bold text-gray-800 mb-4 pb-2 border-b border-gray-100">KPI TREND</h3>
            <div className="h-48 flex flex-col justify-center items-center bg-gray-50 rounded-xl border border-dashed border-gray-200 text-gray-400">
              <p className="text-sm font-medium">กราฟแสดงแนวโน้ม 12 เดือน</p>
              <div className="flex gap-4 mt-2 text-xs">
                <span className="flex items-center gap-1">― Actual</span>
                <span className="flex items-center gap-1">--- Target</span>
              </div>
            </div>
          </div>

          {/* ขวา: Management Attention */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
            <h3 className="text-base font-bold text-gray-800 mb-4 pb-2 border-b border-gray-100">MANAGEMENT ATTENTION</h3>
            <div className="space-y-3">
              {[
                { name: 'Skill Mix', val: '72%', status: 'bg-rose-500' },
                { name: 'Productivity', val: '118%', status: 'bg-rose-500' },
                { name: 'NEWS/EWS', val: '91%', status: 'bg-amber-400' },
                { name: 'Action overdue', val: '8 เรื่อง', status: 'bg-amber-400' },
              ].map((att, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-100 text-sm">
                  <div className="flex items-center gap-2.5">
                    <span className={`w-3 h-3 rounded-full ${att.status}`}></span>
                    <span className="font-medium text-gray-700">{att.name}</span>
                  </div>
                  <span className="font-bold text-gray-900">{att.val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 5. NURSING QUALITY & SAFETY */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
          <h3 className="text-base font-bold text-gray-800 mb-4 pb-2 border-b border-gray-100">NURSING QUALITY & SAFETY</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
            {[
              { label: 'Fall (พลัดตกหกล้ม)', status: 'bg-emerald-500' },
              { label: 'PI (แผลกดทับ)', status: 'bg-amber-400' },
              { label: 'Med Error (ความคลาดเคลื่อนยา)', status: 'bg-rose-500' },
              { label: 'IV (ภาวะแทรกซ้อน IV)', status: 'bg-emerald-500' },
              { label: 'Unplanned CPR', status: 'bg-rose-500' },
              { label: 'Infection (การติดเชื้อ)', status: 'bg-emerald-500' },
            ].map((q, idx) => (
              <div key={idx} className="bg-gray-50 p-4 rounded-xl border border-gray-100 flex flex-col items-center text-center gap-2">
                <span className="text-xs font-semibold text-gray-600">{q.label}</span>
                <span className={`w-4 h-4 rounded-full ${q.status} shadow-sm`}></span>
              </div>
            ))}
          </div>
        </div>
      </div>
  );
}
