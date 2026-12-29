'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { fetchKpis } from '@/lib/kpiReportClient';
import { fmtNum, kpiResult } from '@/lib/kpiPerformance';
import { PLAN_SEED, type PlanDoc } from '@/lib/planSeed';

/** ตัวชี้วัดตามแผนยุทธศาสตร์ฉบับใหม่ (2570–2574): ผลรายปีจากตัวชี้วัดที่เชื่อมไว้ (kpiIds) */
export default function PlanKpiResults() {
  const [doc, setDoc] = useState<PlanDoc | null>(null);
  const [status, setStatus] = useState('');
  const [kpis, setKpis] = useState<Map<number, any>>(new Map());
  const [no, setNo] = useState(1);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([
      fetch('/api/nso-documents?key=plan', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetchKpis(),
    ]).then(([d, k]) => {
      setDoc((d?.content as PlanDoc) ?? PLAN_SEED); setStatus(d?.status ?? 'draft');
      setKpis(new Map(((k?.data ?? []) as any[]).map((x) => [Number(x.id), x])));
    }).finally(() => setLoading(false));
  }, []);
  const years = useMemo(() => { const m = String(doc?.period ?? '').match(/(25\d\d)\D+(25\d\d)/); const a = m ? Number(m[1]) : 2570, b = m ? Number(m[2]) : 2574; return Array.from({ length: Math.max(1, b - a + 1) }, (_, i) => a + i); }, [doc]);
  if (loading) return <p className="p-8 text-center text-sm text-gray-500">กำลังโหลดแผนฉบับใหม่…</p>;
  if (!doc) return null;
  const strategy = doc.strategies.find((s) => s.no === no) ?? doc.strategies[0];
  const count = (s: typeof strategy) => s.subs.reduce((t, u) => t + u.kpis.length, 0);

  return (
    <div className="space-y-4">
      <div className="grid w-full min-w-0 grid-cols-2 gap-2 pb-2 sm:grid-cols-3 lg:grid-cols-5">
        {doc.strategies.map((s) => (
          <button key={s.no} type="button" onClick={() => setNo(s.no)}
            className={`flex min-h-16 w-full flex-col items-center justify-center rounded-xl border px-4 py-3 text-center text-sm font-medium transition ${s.no === strategy.no ? 'border-emerald-700 bg-emerald-700 text-white shadow-md' : 'border-gray-200 bg-white text-gray-700 hover:bg-emerald-50'}`}>
            <span className="text-[11px] opacity-80">ยุทธศาสตร์ที่ {s.no} · {count(s)} ตัวชี้วัด</span>
            <span className="font-bold">{s.name}</span>
          </button>
        ))}
      </div>
      <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 px-5 py-4">
        <p className="text-lg font-bold text-emerald-900">ยุทธศาสตร์ที่ {strategy.no}: {strategy.name}</p>
        {strategy.nurseTitle && <p className="mt-0.5 text-base font-semibold text-emerald-800">{strategy.nurseTitle}</p>}
        {strategy.nurseGoal && <p className="mt-1 text-sm text-emerald-800">เป้าประสงค์: {strategy.nurseGoal}</p>}
        <p className="mt-1 text-xs text-gray-500">{doc.title} · {doc.period}{status !== 'approved' ? ' · ฉบับร่าง (ยังไม่รับรอง)' : ''}</p>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-gray-50 text-xs text-gray-600">
            <tr><th className="w-20 px-3 py-2 text-left">รหัส</th><th className="px-3 py-2 text-left">ตัวชี้วัด</th><th className="w-28 px-3 py-2 text-center">เป้าหมาย</th>{years.map((y) => <th key={y} className="w-20 px-2 py-2 text-right">{y}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {strategy.subs.map((u) => (
              <Fragment key={u.code}>
                <tr className="bg-emerald-50/40"><td colSpan={3 + years.length} className="px-3 py-2 font-bold text-emerald-900">กลยุทธ์ {u.code} {u.name}</td></tr>
                {u.kpis.map((k, i) => {
                  const linked = (k.kpiIds ?? []).map((id) => kpis.get(id)).filter(Boolean);
                  return (
                    <tr key={`${u.code}-${i}`} className="hover:bg-gray-50">
                      <td className="px-3 py-2 text-xs text-gray-500">{k.code ?? ''}</td>
                      <td className="px-3 py-2 text-gray-800">{k.name}{!linked.length && <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">ตัวชี้วัดใหม่ · ยังไม่มีข้อมูล</span>}</td>
                      <td className="px-3 py-2 text-center text-xs font-semibold text-gray-700">{k.target}{k.unit && !String(k.target).includes(k.unit) ? ` ${k.unit}` : ''}</td>
                      {years.map((y, yi) => {
                        const rs = linked.map((x) => kpiResult(x, y)).filter(Boolean) as { value: number; pass: boolean }[];
                        const t = k.targets?.[yi];
                        return <td key={y} className="px-2 py-2 text-right text-xs tabular-nums" title={t ? `เป้าหมายปี ${y}: ${t}` : undefined}>
                          {rs.length ? rs.map((r, j) => <span key={j} className={`block font-bold ${r.pass ? 'text-emerald-700' : 'text-rose-600'}`}>{fmtNum(r.value)}</span>) : <span className="text-gray-300">—</span>}
                        </td>;
                      })}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">ผลรายปีจากตัวชี้วัดที่เชื่อมไว้ในแผน (สีเขียว = ผ่านเป้าหมาย · สีแดง = ไม่ผ่าน) · แก้ไขแผนและการเชื่อมตัวชี้วัดได้ที่ บริหารยุทธศาสตร์ NSO → แผนยุทธศาสตร์</p>
    </div>
  );
}
