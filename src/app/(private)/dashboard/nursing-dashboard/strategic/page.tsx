'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { fetchKpis, fetchSubStrategies, kpiEntries, type SubStrategy } from '@/lib/kpiReportClient';
import { fmtNum, kpiResult, lowerIsBetter, performance, targetLabel, type KpiResult } from '@/lib/kpiPerformance';

// ยุทธศาสตร์ตาม "KPI ตามแผน" (kpis.strategic_id) · กลยุทธ์ย่อยจาก kpis.sub_strategy + ตาราง kpi_sub_strategies
const STRATEGIES = [
  { id: '1', title: 'ยุทธศาสตร์ที่ 1 : พัฒนาระบบบริการพยาบาลให้มีคุณภาพ มุ่งสู่องค์กรพยาบาลที่เป็นเลิศ', subTitle: 'Service Excellence & High Reliability Organization (HRO)' },
  { id: '2', title: 'ยุทธศาสตร์ที่ 2 : ต้นแบบการท่องเที่ยวเชิงสุขภาพระดับนานาชาติ', subTitle: 'Medical and Wellness Tourism Model' },
  { id: '3', title: 'ยุทธศาสตร์ที่ 3 : ส่งเสริมสุขภาพและป้องกันโรคเชิงรุก สอดคล้องกับบริบทสังคมเมือง', subTitle: 'PP&P Excellence' },
  { id: '4', title: 'ยุทธศาสตร์ที่ 4 : พัฒนาทรัพยากรบุคคล สมรรถนะ ภาวะผู้นำ และสุขภาวะ', subTitle: 'People & Workforce Excellence' },
  { id: '5', title: 'ยุทธศาสตร์ที่ 5 : บริหารองค์กรพยาบาลเป็นเลิศด้วยหลักธรรมภิบาล', subTitle: 'Governance Excellence & Digital Management' },
];
const YEARS = [2565, 2566, 2567, 2568, 2569, 2570];
const NONE = '__none';

type Row = { k: any; r: KpiResult | null; prev: KpiResult | null; latest: { year: number; r: KpiResult } | null; worse: boolean };

function rowOf(k: any, year: number): Row {
  const r = kpiResult(k, year), prev = kpiResult(k, year - 1);
  let latest: Row['latest'] = null;
  for (const y of [...YEARS].reverse()) { if (y > year) continue; const x = kpiResult(k, y); if (x) { latest = { year: y, r: x }; break; } }
  const worse = !!(r && prev && (lowerIsBetter(k) ? r.value > prev.value : r.value < prev.value));
  return { k, r, prev, latest, worse };
}
// ไม่ผ่านก่อน → ยังไม่มีผล → ผ่าน
const rank = (x: Row) => (x.r === null ? 1 : x.r.pass ? 2 : 0);
const scoreTone = (v: number | null) => (v === null ? 'bg-gray-100 text-gray-600' : v >= 80 ? 'bg-emerald-100 text-emerald-800' : v >= 60 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800');
const scoreBar = (v: number | null) => (v === null ? 'bg-gray-300' : v >= 80 ? 'bg-emerald-600' : v >= 60 ? 'bg-amber-500' : 'bg-rose-500');
const scoreText = (v: number | null) => (v === null ? 'ยังไม่มีผล' : v >= 80 ? 'บรรลุเป้าหมาย' : v >= 60 ? 'ต้องเฝ้าระวัง' : 'ต่ำกว่าเป้าหมาย');
const yy = (y: number) => String(y).slice(-2);

function StatusBadge({ r }: { r: KpiResult | null }) {
  const [cls, text] = r === null ? ['bg-gray-100 text-gray-500', 'ยังไม่มีผล'] : r.pass ? ['bg-emerald-100 text-emerald-800', 'ผ่าน'] : ['bg-rose-100 text-rose-700', 'ไม่ผ่าน'];
  return <span className={`shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-semibold ${cls}`}>{text}</span>;
}

export default function StrategicDashboard() {
  const [kpis, setKpis] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const [subs, setSubs] = useState<SubStrategy[]>([]);
  const [subsMissing, setSubsMissing] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [year, setYear] = useState(2570);
  const [tab, setTab] = useState<string>('all');
  const [subTab, setSubTab] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<number | null>(null);

  useEffect(() => {
    fetchKpis().then(({ data, error }) => { setKpis(data ?? []); setError(error?.message ?? ''); });
    fetchSubStrategies().then(({ items, missing }) => { setSubs(items); setSubsMissing(missing); });
    fetch('/api/session-user', { cache: 'no-store' }).then((r) => r.json()).then((b) => setCanEdit(['admin', 'head_nurse'].includes(b?.user?.role))).catch(() => {});
  }, []);

  const data = useMemo(() => {
    const list = (kpis ?? []).filter((k) => STRATEGIES.some((s) => s.id === String(k.strategic_id ?? '')));
    const rows = list.map((k) => rowOf(k, year));
    const strategies = STRATEGIES.map((s) => {
      const mine = rows.filter((x) => String(x.k.strategic_id) === s.id);
      const perf = performance(mine.map((x) => x.k), year);
      const own = subs.filter((u) => u.strategic_id === s.id);
      const groups = own.map((u) => ({ code: u.code, name: u.name, rows: mine.filter((x) => x.k.sub_strategy === u.code) }));
      const orphan = mine.filter((x) => !own.some((u) => u.code === x.k.sub_strategy));
      if (orphan.length) groups.push({ code: NONE, name: 'ยังไม่ระบุกลยุทธ์', rows: orphan });
      return { ...s, perf, rows: mine, groups: groups.map((g) => ({ ...g, rows: [...g.rows].sort((a, b) => rank(a) - rank(b)), perf: performance(g.rows.map((x) => x.k), year) })) };
    });
    const gap = rows.filter((x) => x.r && !x.r.pass), missing = rows.filter((x) => !x.r), worse = rows.filter((x) => x.worse);
    const review = new Set([...gap, ...missing, ...worse].map((x) => x.k.id)).size;
    const org = rows.filter((x) => x.k.departments_id == null).length;
    const topGap = [...gap].map((x) => ({ ...x, dist: Math.abs(x.r!.value - Number(x.k.target_value)) / Math.max(Math.abs(Number(x.k.target_value)), 1) })).sort((a, b) => b.dist - a.dist).slice(0, 5);
    return { rows, strategies, gap: gap.length, missing: missing.length, worse: worse.length, review, org, topGap };
  }, [kpis, subs, year]);

  const assign = async (k: any, code: string) => {
    setSaving(k.id);
    try {
      await kpiEntries.saveKpiNote(k.id, { sub_strategy: code || null });
      setKpis((prev) => (prev ?? []).map((x) => (x.id === k.id ? { ...x, sub_strategy: code || null } : x)));
    } catch (e) { alert(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); }
    setSaving(null);
  };

  const loading = kpis === null;
  const total = data.rows.length;
  const bars = [
    { label: 'ไม่ผ่านเป้า (Gap)', n: data.gap, cls: 'bg-rose-600' },
    { label: 'ยังไม่มีผล / ข้อมูลไม่ครบ', n: data.missing, cls: 'bg-amber-500' },
    { label: 'แนวโน้มแย่ลงจากปีก่อน', n: data.worse, cls: 'bg-orange-400' },
  ];
  const shown = tab === 'all' ? data.strategies : data.strategies.filter((s) => s.id === tab);

  const resultText = (x: Row) => (x.r ? fmtNum(x.r.value) : x.latest ? `— (ล่าสุดปี ${yy(x.latest.year)}: ${fmtNum(x.latest.r.value)})` : '—');

  return (
    <div className="min-h-screen bg-gray-50/50 pb-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-6 pt-4">
        {/* ส่วนหัว */}
        <div className="bg-[#083334] text-white rounded-3xl p-8 shadow-xl relative overflow-hidden flex flex-col lg:flex-row items-center justify-between gap-8">
          <div className="space-y-4 max-w-2xl z-10">
            <div className="inline-flex items-center gap-2 bg-emerald-800/60 px-3 py-1 rounded-full text-emerald-200 text-xs font-semibold tracking-wide border border-emerald-700/50">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              STRATEGY INTELLIGENCE • FY
              <select aria-label="ปีงบประมาณ" value={year} onChange={(e) => setYear(Number(e.target.value))} className="bg-transparent font-bold text-emerald-100 focus:outline-none cursor-pointer">
                {[...YEARS].reverse().map((y) => <option key={y} value={y} className="text-gray-900">{y}</option>)}
              </select>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight leading-tight text-white">
              จากแผนยุทธศาสตร์<br />สู่ตัวชี้วัดที่มองเห็นช่องว่าง
            </h1>
            <p className="text-sm text-emerald-100/80 leading-relaxed">
              สำรวจ เปรียบเทียบ และทบทวน KPI ตามยุทธศาสตร์และกลยุทธ์ พร้อมแยกระดับติดตามให้ตัดสินใจได้ชัดเจนขึ้น
            </p>
          </div>
          <div className="bg-white text-gray-900 p-6 rounded-2xl shadow-lg w-full lg:w-[380px] space-y-4 z-10 border border-gray-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">ประเด็นที่ควรพิจารณา</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span> ปีงบ {year}
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-black text-gray-900">{loading ? '…' : data.review}</span>
              <span className="text-xs font-semibold text-gray-600">ตัวชี้วัดที่ควรทบทวน จาก {total}</span>
            </div>
            <div className="space-y-2.5 pt-1 text-xs">
              {bars.map((b) => (
                <div key={b.label} className="space-y-1">
                  <div className="flex justify-between text-[11px] text-gray-600 font-medium">
                    <span>{b.label}</span>
                    <span className="font-bold text-gray-800">{loading ? '…' : b.n}</span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div className={`${b.cls} h-full rounded-full`} style={{ width: `${total ? (b.n / total) * 100 : 0}%` }}></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ตัวเลขสรุป */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-[#083334] text-white p-6 rounded-2xl shadow-md border border-white/10">
          {[
            { n: total, text: '5 ยุทธศาสตร์ ตัวชี้วัดทั้งหมด', cls: 'text-white' },
            { n: data.org, text: `${total ? Math.round((data.org / total) * 100) : 0}% ของทั้งหมด ระดับองค์กร`, cls: 'text-white' },
            { n: total - data.org, text: 'ใช้ติดตามหน้างาน ระดับหน่วยงาน', cls: 'text-white' },
            { n: data.gap + data.missing, text: 'ไม่ผ่านเป้าหรือยังไม่มีผล ต้องทบทวน', cls: 'text-amber-400' },
          ].map((c, i) => (
            <div key={i} className={i < 3 ? 'md:border-r border-white/10 pr-4' : 'pl-0 md:pl-4'}>
              <span className={`text-2xl sm:text-3xl font-black ${c.cls}`}>{loading ? '…' : c.n}</span>
              <p className="text-xs text-emerald-200 mt-0.5">{c.text}</p>
            </div>
          ))}
        </div>

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {subsMissing && canEdit && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            ยังไม่มีตารางกลยุทธ์ย่อย — รันไฟล์ <code className="font-mono">supabase/kpi_sub_strategy.sql</code> ใน Supabase SQL Editor แล้วรีเฟรชหน้านี้
          </p>
        )}

        {/* Top Gap */}
        {!loading && data.topGap.length > 0 && (
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-bold text-gray-900">TOP GAP — ห่างจากเป้ามากที่สุด</h3>
              <span className="text-xs text-gray-500">ปีงบ {year} · ทุกยุทธศาสตร์</span>
            </div>
            <ol className="space-y-2">
              {data.topGap.map((x, i) => (
                <li key={x.k.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-rose-100 bg-rose-50/40 p-3 text-sm">
                  <span className="flex items-start gap-2">
                    <span className="mt-0.5 shrink-0 rounded bg-rose-600 px-1.5 text-[11px] font-bold text-white">{i + 1}</span>
                    <span><span className="font-medium text-gray-800">{x.k.name}</span><span className="block text-[11px] text-gray-500">ยุทธศาสตร์ {x.k.strategic_id}{x.k.sub_strategy ? ` · กลยุทธ์ ${x.k.sub_strategy}` : ''}</span></span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3 text-xs">
                    <span className="text-gray-500">เป้าหมาย: <strong className="text-gray-700">{targetLabel(x.k)}</strong></span>
                    <span className="rounded border border-rose-200 bg-white px-2 py-0.5 font-bold text-rose-700">ผลงาน: {fmtNum(x.r!.value)}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* แท็บยุทธศาสตร์ */}
        <div className="bg-white p-2 rounded-xl shadow-sm border border-gray-100 flex flex-wrap items-center gap-2">
          {[{ id: 'all', label: 'แสดงทุกยุทธศาสตร์ (All)' }, ...STRATEGIES.map((s) => ({ id: s.id, label: `ยุทธศาสตร์ที่ ${s.id}` }))].map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${tab === t.id ? 'bg-emerald-800 text-white shadow-sm' : 'text-gray-600 hover:bg-gray-100'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-center py-12 text-gray-400">กำลังโหลดข้อมูลยุทธศาสตร์และกลยุทธ์ย่อย...</div>
        ) : (
          <div className="grid grid-cols-1 gap-6">
            {shown.map((s) => {
              const cur = subTab[s.id] || 'all';
              const groups = cur === 'all' ? s.groups : s.groups.filter((g) => g.code === cur);
              const failed = s.perf.withData - s.perf.passed, noData = s.perf.total - s.perf.withData;
              return (
                <div key={s.id} className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 space-y-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">Strategy {s.id}</span>
                        <span className="text-xs text-gray-500">ร้อยละ KPI ที่ผ่านเป้า (เฉพาะตัวที่มีผล)</span>
                      </div>
                      <h3 className="text-lg font-bold text-gray-900 mt-2">{s.title}</h3>
                      <p className="text-xs text-gray-500">{s.subTitle}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className={`px-3 py-1 rounded-full text-xs font-bold ${scoreTone(s.perf.score)}`}>{scoreText(s.perf.score)}</span>
                      <span className="text-xl font-extrabold text-emerald-900">{s.perf.score === null ? '—' : `${s.perf.score}%`}</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-gray-600 bg-gray-50 px-3 py-1.5 rounded-lg inline-block border border-gray-100">
                      {!s.perf.total ? 'ยังไม่มี KPI ในยุทธศาสตร์นี้' : `ผ่าน ${s.perf.passed}/${s.perf.withData}`}
                      {failed > 0 && <span className="text-rose-700"> · ⚠️ ไม่ผ่านเป้า {failed} ตัวชี้วัด</span>}
                      {noData > 0 && <span className="text-amber-700"> · ยังไม่มีผล {noData}</span>}
                    </div>
                    <div className="w-full bg-gray-100 h-3 rounded-full overflow-hidden">
                      <div className={`h-full ${scoreBar(s.perf.score)} transition-all duration-500 rounded-full`} style={{ width: `${s.perf.score ?? 0}%` }}></div>
                    </div>
                  </div>

                  {s.groups.length > 0 && (
                    <div className="bg-emerald-50/40 p-3 rounded-xl border border-emerald-100 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-emerald-900 mr-2">เลือกกลยุทธ์ย่อย:</span>
                      {[{ code: 'all', label: 'แสดงทุกกลยุทธ์ย่อย' }, ...s.groups.map((g) => ({ code: g.code, label: g.code === NONE ? 'ยังไม่ระบุ' : `กลยุทธ์ ${g.code}` }))].map((b) => (
                        <button key={b.code} onClick={() => setSubTab((p) => ({ ...p, [s.id]: b.code }))} className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${cur === b.code ? 'bg-emerald-800 text-white shadow-sm' : 'bg-white text-emerald-800 border border-emerald-200 hover:bg-emerald-100'}`}>
                          {b.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className={cur === 'all' ? 'space-y-4 pt-2' : 'bg-gray-50/70 rounded-xl p-6 border border-gray-100 space-y-6'}>
                    {groups.map((g) => (
                      <div key={g.code} className={cur === 'all' ? 'bg-gray-50/70 rounded-xl p-4 border border-gray-100 space-y-3' : 'space-y-4'}>
                        <div className={`flex flex-wrap items-center justify-between gap-2 ${cur === 'all' ? '' : 'border-b pb-3'}`}>
                          <div className="flex items-center gap-2">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded ${g.code === NONE ? 'bg-gray-500 text-white' : 'bg-emerald-800 text-white'}`}>{g.code === NONE ? 'ยังไม่ระบุ' : `กลยุทธ์ ${g.code}`}</span>
                            <span className="text-sm font-semibold text-gray-800">{g.name}</span>
                          </div>
                          {g.rows.length > 0 && (
                            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-100">
                              ผ่านเป้า: {g.perf.score === null ? '—' : `${g.perf.score}% (${g.perf.passed}/${g.perf.withData})`}
                            </span>
                          )}
                        </div>

                        {!g.rows.length && <p className="pl-4 text-xs text-gray-400">ยังไม่มีตัวชี้วัดในกลยุทธ์นี้</p>}

                        {cur === 'all' ? (
                          <div className="space-y-2 pl-2 sm:pl-4 border-l-2 border-emerald-200">
                            {g.rows.map((x) => (
                              <div key={x.k.id} className="flex flex-col lg:flex-row lg:items-center justify-between bg-white p-3 rounded-lg border border-gray-100 text-sm gap-2">
                                <div className="flex items-start gap-2 min-w-0">
                                  <span className="text-emerald-600 text-xs font-bold mt-0.5">•</span>
                                  <span className="font-medium text-gray-700 text-xs sm:text-sm">{x.k.name}</span>
                                </div>
                                <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
                                  <span className="text-gray-500">เป้าหมาย: <strong className="text-gray-700">{targetLabel(x.k)}</strong></span>
                                  <span className={`font-bold px-2 py-0.5 rounded border ${x.r && !x.r.pass ? 'text-rose-700 bg-rose-50 border-rose-100' : 'text-emerald-700 bg-emerald-50 border-emerald-100'}`}>
                                    ผลงาน (ปี {yy(year)}): {resultText(x)}
                                    {x.r && x.prev && <span className={x.worse ? 'text-rose-600' : 'text-emerald-600'}> {x.r.value === x.prev.value ? '▬' : x.r.value > x.prev.value ? '▲' : '▼'}</span>}
                                  </span>
                                  <StatusBadge r={x.r} />
                                  {canEdit && (
                                    <select aria-label="กลยุทธ์ย่อย" disabled={saving === x.k.id || subsMissing} value={subs.some((u) => u.code === x.k.sub_strategy) ? x.k.sub_strategy : ''} onChange={(e) => assign(x.k, e.target.value)} className="rounded border border-gray-200 bg-white px-1.5 py-0.5 text-[11px] text-gray-600">
                                      <option value="">ไม่ระบุกลยุทธ์</option>
                                      {subs.filter((u) => u.strategic_id === s.id).map((u) => <option key={u.code} value={u.code}>กลยุทธ์ {u.code}</option>)}
                                    </select>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                            {g.rows.map((x) => {
                              const vals = YEARS.map((y) => kpiResult(x.k, y));
                              const max = Math.max(...vals.map((v) => (v ? Math.abs(v.value) : 0)), Math.abs(Number(x.k.target_value) || 0)) * 1.15 || 1;
                              return (
                                <div key={x.k.id} className="bg-white p-4 rounded-xl border border-gray-100 space-y-3 shadow-sm flex flex-col justify-between">
                                  <div>
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="text-xs font-bold text-gray-800 line-clamp-2 min-h-[32px]" title={x.k.name}>{x.k.name}</div>
                                      <StatusBadge r={x.r} />
                                    </div>
                                    <div className="flex items-center justify-between text-[11px] mt-2 text-gray-500 bg-gray-50 px-2 py-1 rounded">
                                      <span>เป้าหมาย: <strong className="text-gray-700">{targetLabel(x.k)}</strong></span>
                                      <span className="text-emerald-700 font-bold">{x.latest ? `ปี ${yy(x.latest.year)}: ${fmtNum(x.latest.r.value)}` : 'ยังไม่มีผล'}</span>
                                    </div>
                                  </div>
                                  <div className="relative grid grid-cols-6 gap-1.5 pt-2 border-t border-gray-100 items-end h-28 px-1">
                                    {YEARS.map((y, i) => {
                                      const v = vals[i];
                                      return (
                                        <div key={y} className="flex flex-col items-center h-full justify-end gap-1" title={`ปี ${y}: ${v ? fmtNum(v.value) : 'ไม่มีผล'}`}>
                                          <span className="text-[9px] font-bold text-gray-700">{v ? fmtNum(v.value) : ''}</span>
                                          <div className="w-full bg-gray-100 rounded-t-md h-full flex items-end overflow-hidden">
                                            <div className={`w-full rounded-t-md ${v === null ? '' : v.pass ? 'bg-emerald-600' : 'bg-rose-500'}`} style={{ height: v ? `${Math.max((Math.abs(v.value) / max) * 100, 4)}%` : 0 }}></div>
                                          </div>
                                          <span className={`text-[10px] mt-0.5 ${y === year ? 'font-bold text-gray-800' : 'font-semibold text-gray-500'}`}>{yy(y)}</span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
