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
// ไม่ระบุเครื่องหมายและเป้า 0 (เช่น ความคลาดเคลื่อนยา) = ยิ่งน้อยยิ่งดี
const effOp = (k: any) => k.operator || (Number(k.target_value) === 0 ? '<=' : '>=');
/** ผลรายปีของตัวชี้วัด 1 ตัว · null = ยังไม่มีผล */
function kpiResult(k: any | undefined, year: number): { value: number; pass: boolean } | null {
  if (!k) return null;
  const avg = calculateYearlySummary(k.kpi_entries || [], year, k.Type);
  if (avg === '-' || avg === '' || !Number.isFinite(Number(avg))) return null;
  return { value: Number(avg), pass: !!checkStatus(Number(avg), k.target_value, effOp(k)) };
}
function performance(kpis: any[], year: number): Perf {
  let withData = 0, passed = 0;
  for (const k of kpis) {
    const r = kpiResult(k, year);
    if (!r) continue;
    withData++;
    if (r.pass) passed++;
  }
  return { total: kpis.length, withData, passed, score: withData ? Math.round((passed / withData) * 100) : null };
}
const dot = (v: number | null) => (v === null ? 'bg-gray-300' : v >= 80 ? 'bg-emerald-500' : v >= 60 ? 'bg-amber-400' : 'bg-rose-500');
const passDot = (r: { pass: boolean } | null) => (r === null ? 'bg-gray-300' : r.pass ? 'bg-emerald-500' : 'bg-rose-500');
const fmt = (v: number) => Number(v.toFixed(2)).toLocaleString('th-TH', { maximumFractionDigits: 2 });
const TREND_YEARS = [2565, 2566, 2567, 2568, 2569, 2570];
const QS_IDS = [20, 21, 158, 159, 160, 161];
const COMPETENCY_IDS = [7, 8, 9];
type Workforce = { month: string; rn: number; req: number; mixRn: number; mixAll: number; mixTarget: number | null } | null;
const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const thMonth = (m: string) => { const [y, mo] = m.split('-').map(Number); return `${['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][mo - 1]} ${(y + 543) % 100}`; };
/** อัตรากำลังเดือนล่าสุดที่มีข้อมูล (ย้อนหลังไม่เกิน 4 เดือน) */
async function loadWorkforce(): Promise<Workforce> {
  const now = new Date();
  for (let back = 0; back < 4; back++) {
    const month = ym(new Date(now.getFullYear(), now.getMonth() - back, 1));
    const res = await fetch(`/api/workforce-dashboard?month=${month}`, { cache: 'no-store' }).catch(() => null);
    if (!res?.ok) continue;
    const items: any[] = (await res.json().catch(() => ({})))?.items ?? [];
    const sum = (key: string) => items.reduce((t, u) => t + (Number(u[key]) || 0), 0);
    const rn = sum('rnSum'), req = sum('reqSum'), mixRn = sum('mixRn'), mixAll = sum('mixAll');
    if (req <= 0 && mixAll <= 0) continue;
    const mixTarget = mixAll > 0 ? items.reduce((t, u) => t + (Number(u.rnTarget) || 0) * (Number(u.mixAll) || 0), 0) / mixAll : null;
    return { month, rn, req, mixRn, mixAll, mixTarget };
  }
  return null;
}

export default function NursingExecutiveDashboard() {
  // State สำหรับ Filter เบื้องต้น
  const [fiscalYear, setFiscalYear] = useState('2570');
  const [month, setMonth] = useState('all');
  const [group, setGroup] = useState('all');
  const [department, setDepartment] = useState('all');
  const [kpis, setKpis] = useState<any[] | null>(null);
  const [kpiError, setKpiError] = useState('');
  const [workforce, setWorkforce] = useState<Workforce | undefined>(undefined);
  useEffect(() => {
    fetchKpis().then(({ data, error }) => { setKpis(data ?? []); setKpiError(error?.message ?? ''); });
    loadWorkforce().then(setWorkforce, () => setWorkforce(null));
  }, []);
  const year = Number(fiscalYear);
  const strategic = useMemo(() => {
    const list = (kpis ?? []).filter((k) => STRATEGIES.some((s) => s.id === String(k.strategic_id ?? '')));
    return {
      rows: STRATEGIES.map((s) => ({ ...s, ...performance(list.filter((k) => String(k.strategic_id) === s.id), year) })),
      all: performance(list, year),
      prev: performance(list, year - 1),
      trend: TREND_YEARS.map((y) => ({ year: y, ...performance(list, y) })),
    };
  }, [kpis, year]);
  const byId = useMemo(() => new Map((kpis ?? []).map((k) => [Number(k.id), k])), [kpis]);
  const res = (id: number, y = year) => kpiResult(byId.get(id), y);
  const qs = useMemo(() => { const p = performance(QS_IDS.map((id) => byId.get(id)).filter(Boolean), year), prev = performance(QS_IDS.map((id) => byId.get(id)).filter(Boolean), year - 1); return { ...p, change: p.score !== null && prev.score !== null ? p.score - prev.score : null }; }, [byId, year]);
  const competency = useMemo(() => {
    const ks = COMPETENCY_IDS.map((id) => byId.get(id)).filter(Boolean);
    const years = [year, ...[...TREND_YEARS].reverse().filter((y) => y !== year)];
    for (const y of years) {
      const rs = ks.map((k) => kpiResult(k, y)).filter((r): r is { value: number; pass: boolean } => r !== null);
      if (rs.length) return { year: y, avg: rs.reduce((t, r) => t + r.value, 0) / rs.length, passed: rs.filter((r) => r.pass).length, n: rs.length };
    }
    return null;
  }, [byId, year]);
  const wisn = workforce && workforce.req > 0 ? workforce.rn / workforce.req : null;
  const skillMix = workforce && workforce.mixAll > 0 ? (workforce.mixRn / workforce.mixAll) * 100 : null;
  const target = (id: number) => { const k = byId.get(id); return k && k.target_value != null ? `เป้า ${effOp(k).replace('>=', '≥').replace('<=', '≤')} ${k.target_value}` : ''; };
  const np = res(164);
  const iv = [158, 159, 160].map((id) => res(id));
  const ivAny = iv.filter((r): r is { value: number; pass: boolean } => r !== null);
  const loading = kpis === null;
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
            { title: 'Action Plan', val: '—', change: '', status: 'bg-gray-300', note: 'ยังไม่มีข้อมูลในระบบ' },
            { title: 'Quality & Safety', val: loading ? '…' : qs.score === null ? '—' : `${qs.score}%`, change: qs.change === null ? '' : `${qs.change >= 0 ? '▲' : '▼'} ${Math.abs(qs.change)}%`, status: dot(qs.score), note: qs.withData ? `ผ่าน ${qs.passed}/${qs.withData} ตัวชี้วัด (Fall, PI, IV, Re-admit)` : 'ยังไม่มีผลปีนี้' },
            { title: 'Workforce', val: workforce === undefined ? '…' : wisn === null ? '—' : wisn.toFixed(2), change: '', status: wisn === null ? 'bg-gray-300' : wisn >= 1 ? 'bg-emerald-500' : wisn >= 0.8 ? 'bg-amber-400' : 'bg-rose-500', note: workforce ? `WISN ratio · RN ${fmt(workforce.rn)}/${fmt(workforce.req)} · ${thMonth(workforce.month)}` : 'WISN ratio · ยังไม่มีข้อมูล' },
            { title: 'Competency', val: loading ? '…' : competency === null ? '—' : `${fmt(competency.avg)}%`, change: '', status: competency === null ? 'bg-gray-300' : competency.passed === competency.n ? 'bg-emerald-500' : competency.passed ? 'bg-amber-400' : 'bg-rose-500', note: competency ? `ผ่าน ${competency.passed}/${competency.n} ตัวชี้วัด · ปี ${competency.year}` : 'ยังไม่มีผล' },
          ].map((item, idx) => (
            <div key={idx} className="bg-white rounded-2xl p-4 shadow-sm border border-gray-200 flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold text-gray-500 uppercase">{item.title}</span>
                <div className="flex items-baseline justify-between mt-2">
                  <span className="text-2xl font-extrabold text-gray-800">{item.val}</span>
                  <span className={`w-3 h-3 rounded-full ${item.status}`}></span>
                </div>
              </div>
              <span className="mt-3 text-xs font-semibold text-gray-500">{item.change && <span className={item.change.includes('▲') ? 'text-emerald-600' : 'text-rose-600'}>{item.change} </span>}{item.note}</span>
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
            <div className="relative h-48 rounded-xl bg-gray-50 px-3 pt-6 pb-7">
              <div className="absolute inset-x-3 top-6 bottom-7">
                <div className="absolute inset-x-0 border-t-2 border-dashed border-rose-400" style={{ bottom: '80%' }}>
                  <span className="absolute -top-4 right-0 text-[10px] font-semibold text-rose-500">เป้า 80%</span>
                </div>
                <div className="flex h-full items-end justify-around gap-2">
                  {strategic.trend.map((t) => (
                    <div key={t.year} className="flex h-full flex-1 flex-col items-center justify-end" title={t.withData ? `ปี ${t.year}: ผ่าน ${t.passed}/${t.withData} ตัวชี้วัด` : `ปี ${t.year}: ยังไม่มีผล`}>
                      <span className="mb-1 text-[11px] font-bold text-gray-700">{t.score === null ? '—' : `${t.score}%`}</span>
                      <div className={`w-full max-w-10 rounded-t-md ${t.score === null ? 'bg-gray-200' : t.score >= 80 ? 'bg-emerald-600' : t.score >= 60 ? 'bg-amber-400' : 'bg-rose-500'} ${t.year === year ? 'ring-2 ring-offset-1 ring-gray-400' : ''}`} style={{ height: `${t.score ?? 2}%` }} />
                    </div>
                  ))}
                </div>
              </div>
              <div className="absolute inset-x-3 bottom-1.5 flex justify-around gap-2">
                {strategic.trend.map((t) => <span key={t.year} className={`flex-1 text-center text-[11px] ${t.year === year ? 'font-bold text-gray-800' : 'text-gray-500'}`}>{t.year}</span>)}
              </div>
            </div>
            <p className="mt-2 text-[11px] text-gray-400">ร้อยละ KPI ตามแผนที่ผ่านเป้า รายปี (เฉพาะตัวที่มีผล) · {loading ? 'กำลังโหลด…' : 'เส้นประ = เป้าหมาย 80%'}</p>
          </div>

          {/* ขวา: Management Attention */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
            <h3 className="text-base font-bold text-gray-800 mb-4 pb-2 border-b border-gray-100">MANAGEMENT ATTENTION</h3>
            <div className="space-y-3">
              {[
                { name: 'Skill Mix', val: workforce === undefined ? '…' : skillMix === null ? '—' : `${fmt(skillMix)}%`, status: skillMix === null || !workforce?.mixTarget ? 'bg-gray-300' : skillMix >= workforce.mixTarget ? 'bg-emerald-500' : skillMix >= workforce.mixTarget - 10 ? 'bg-amber-400' : 'bg-rose-500', note: workforce && skillMix !== null ? `สัดส่วน RN · เป้า ${fmt(workforce.mixTarget ?? 0)}% · ${thMonth(workforce.month)}` : 'ยังไม่มีข้อมูล' },
                { name: 'Productivity', val: loading ? '…' : np === null ? '—' : `${fmt(np.value)}%`, status: np === null ? 'bg-gray-300' : np.value >= 90 && np.value <= 110 ? 'bg-emerald-500' : np.value >= 80 && np.value <= 120 ? 'bg-amber-400' : 'bg-rose-500', note: np ? `ค่าเฉลี่ย NP ปีงบ ${year} · เกณฑ์ 90–110` : 'ยังไม่มีผล' },
                { name: 'NEWS/EWS', val: '—', status: 'bg-gray-300', note: 'ยังไม่มีข้อมูลในระบบ' },
                { name: 'Action overdue', val: '—', status: 'bg-gray-300', note: 'ยังไม่มีข้อมูลในระบบ' },
              ].map((att, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-100 text-sm">
                  <div className="flex items-center gap-2.5">
                    <span className={`w-3 h-3 shrink-0 rounded-full ${att.status}`}></span>
                    <span><span className="block font-medium text-gray-700">{att.name}</span><span className="block text-[11px] text-gray-400">{att.note}</span></span>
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
              { label: 'Fall (พลัดตกหกล้ม)', r: res(21), unit: target(21) },
              { label: 'PI (แผลกดทับ)', r: res(20), unit: target(20) },
              { label: 'Med Error (ความคลาดเคลื่อนยา)', r: res(18), unit: target(18) },
              { label: 'IV (ภาวะแทรกซ้อน IV)', r: ivAny.length ? { value: NaN, pass: ivAny.every((x) => x.pass) } : null, unit: '', lines: iv.map((x, i) => ({ name: ['Phlebitis', 'Extravasation', 'Infiltration'][i], value: x ? fmt(x.value) : '–', fail: x ? !x.pass : false })) },
              { label: 'Unplanned CPR', r: null, unit: '', none: true },
              { label: 'Infection (การติดเชื้อ)', r: res(23), unit: target(23) },
            ].map((q, idx) => (
              <div key={idx} className="bg-gray-50 p-4 rounded-xl border border-gray-100 flex flex-col items-center text-center gap-2">
                <span className="text-xs font-semibold text-gray-600">{q.label}</span>
                <span className={`w-4 h-4 rounded-full ${passDot(q.r)} shadow-sm`}></span>
                {q.lines && q.r !== null && !loading ? (
                  <span className="w-full space-y-0.5 text-xs">
                    {q.lines.map((l) => <span key={l.name} className="flex justify-between gap-2"><span className="text-gray-500">{l.name}</span><span className={`font-bold ${l.fail ? 'text-rose-600' : 'text-gray-800'}`}>{l.value}</span></span>)}
                  </span>
                ) : <span className="text-sm font-bold text-gray-800">{loading && !q.none ? '…' : q.r === null ? '—' : fmt(q.r.value)}</span>}
                {(q.none || q.r === null || q.unit) && <span className="text-[10px] text-gray-400">{q.none ? 'ยังไม่มีข้อมูลในระบบ' : q.r === null ? `ยังไม่มีผลปี ${year}` : q.unit}</span>}
              </div>
            ))}
          </div>
        </div>
      </div>
  );
}
