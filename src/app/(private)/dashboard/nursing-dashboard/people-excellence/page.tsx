'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { fmtNum, kpiResult, targetLabel, type KpiResult } from '@/lib/kpiPerformance';

// People Excellence: ดึงผลจากตัวชี้วัดในระบบ (ตาราง kpis + kpi_entries) โดยจับคู่จากชื่อตัวชี้วัด
// ตัวที่ยังไม่มี KPI ในระบบ หรือมีแต่ยังไม่มีผล จะแสดง "ไม่มีข้อมูล"
type Kpi = Record<string, any>;
type Metric = { key: string; title: string; sub: string; ids?: number[]; match: RegExp; not?: RegExp };

const FY = 2570;
const YEARS = [FY, FY - 1, FY - 2, FY - 3];

const COMPETENCY: Metric[] = [
  { key: 'core', title: 'Core Competency', sub: 'สมรรถนะหลักของบุคลากรในองค์กร', match: /core\s*competenc|สมรรถนะหลัก/i },
  { key: 'managerial', title: 'Managerial Competency', sub: 'สมรรถนะทางการบริหารจัดการและภาวะผู้นำ', match: /managerial|สมรรถนะ.*(บริหาร|ผู้นำ)|ผู้บริหาร.*สมรรถนะ/i },
  { key: 'specific', title: 'Specific Competency', sub: 'สมรรถนะเฉพาะทางวิชาชีพการพยาบาล', match: /specific\s*competenc|functional\s*competenc|สมรรถนะ.*(เฉพาะ|ตามบทบาท)/i },
];
const DEVELOPMENT: Metric[] = [
  { key: 'gap', title: 'Competency Gap', sub: 'ส่วนต่างสมรรถนะที่ต้องพัฒนา', match: /competency\s*gap|ช่องว่าง.*สมรรถนะ|ส่วนต่าง.*สมรรถนะ/i },
  { key: 'idp', title: 'IDP Completed', sub: 'บรรลุตามแผนพัฒนารายบุคคล', match: /\bIDP\b|แผนพัฒนา.*รายบุคคล/i },
  { key: 'training', title: 'Training Hours', sub: 'ชั่วโมงอบรมเฉลี่ยต่อคน/ปี', match: /training|ชั่วโมง.*(อบรม|พัฒนา)|อบรม.*ชั่วโมง/i },
  { key: 'preceptor', title: 'Preceptor / Coaching', sub: 'ระบบพี่เลี้ยงและโค้ช', match: /preceptor|mentor|coach|พี่เลี้ยง/i },
  { key: 'supervision', title: 'Nursing Supervision', sub: 'การนิเทศทางการพยาบาลตามรอบ', match: /supervision|นิเทศ/i },
];
const OUTCOME: Metric[] = [
  { key: 'engagement', title: 'Engagement Score', sub: 'ความผูกพันต่อองค์กร', ids: [10], match: /engagement|ผูกพัน/i },
  { key: 'satisfaction', title: 'Job Satisfaction', sub: 'ความพึงพอใจในการปฏิบัติงาน', match: /(พึงพอใจ|satisfaction).*(บุคลากร|ปฏิบัติงาน|งาน|staff|job)|(บุคลากร|job).*(พึงพอใจ|satisfaction)/i, not: /ผู้ป่วย|ผู้รับบริการ|ผู้ใช้บริการ|ต่างชาติ/ },
  { key: 'retention', title: 'Retention Rate', sub: 'อัตราการคงอยู่ของบุคลากร', match: /retention|คงอยู่/i },
  { key: 'turnover', title: 'Turnover Rate', sub: 'อัตราการลาออก/โอนย้าย', match: /turnover|ลาออก|สูญเสียบุคลากร/i },
  { key: 'wellbeing', title: 'Well-being Index', sub: 'ดัชนีความสุข (Happinometer)', ids: [12], match: /happinometer|well-?being|ความสุข/i },
];

const orgLevel = (k: Kpi) => k.departments_id == null;
/** หา KPI ของตัวชี้วัด: ใช้ id ที่ระบุก่อน แล้วจึงจับคู่ชื่อ · เลือกระดับองค์กรและตัวที่มีผลก่อน */
function findKpi(m: Metric, kpis: Kpi[]): Kpi | null {
  const byId = (m.ids ?? []).map((id) => kpis.find((k) => Number(k.id) === id)).find((k) => k && m.match.test(String(k.name ?? '')));
  if (byId) return byId;
  const list = kpis.filter((k) => m.match.test(String(k.name ?? '')) && !(m.not && m.not.test(String(k.name ?? ''))));
  const score = (k: Kpi) => (orgLevel(k) ? 2 : 0) + (latest(k) ? 1 : 0);
  return list.sort((a, b) => score(b) - score(a) || Number(a.id) - Number(b.id))[0] ?? null;
}
function latest(k: Kpi | null): { year: number; r: KpiResult } | null {
  if (!k) return null;
  for (const y of YEARS) { const r = kpiResult(k, y); if (r) return { year: y, r }; }
  return null;
}
const unitOf = (k: Kpi) => (k.Type === 'percent' ? '%' : k.unit ? ` ${k.unit}` : '');

function MetricCard({ m, k, big }: { m: Metric; k: Kpi | null; big?: boolean }) {
  const l = latest(k);
  const tone = !l ? 'text-gray-300' : l.r.pass ? 'text-emerald-700' : 'text-rose-600';
  return (
    <div className={`flex flex-col justify-between rounded-2xl border border-gray-100 ${big ? 'bg-white p-5 shadow-sm' : 'bg-gray-50/60 p-4'}`} title={k ? `KPI #${k.id} ${k.name}` : 'ยังไม่มีตัวชี้วัดนี้ในระบบ'}>
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className={`font-bold text-gray-500 ${big ? 'text-xs uppercase' : 'text-xs'}`}>{m.title}</span>
          <span className={`h-3 w-3 shrink-0 rounded-full ${!l ? 'bg-gray-200' : l.r.pass ? 'bg-emerald-500' : 'bg-rose-500'}`} />
        </div>
        <p className={`font-extrabold ${tone} ${big ? 'mt-2 text-3xl' : 'my-2 text-xl'}`}>{l ? `${fmtNum(l.r.value)}${unitOf(k!)}` : 'ไม่มีข้อมูล'}</p>
        <p className={`text-gray-500 ${big ? 'mt-1 text-xs' : 'text-[11px]'}`}>{m.sub}</p>
      </div>
      <div className={`flex justify-between gap-2 text-[11px] text-gray-400 ${big ? 'mt-4 border-t border-gray-50 pt-3' : 'mt-2'}`}>
        {k ? <span>เป้าหมาย <strong className="text-gray-700">{targetLabel(k)}</strong>{l && l.year !== FY ? ` · ปีงบ ${l.year}` : ''}</span> : <span>ยังไม่มี KPI ในระบบ</span>}
        {l && <span className={`font-semibold ${l.r.pass ? 'text-emerald-600' : 'text-rose-600'}`}>{l.r.pass ? 'ผ่านเกณฑ์' : 'ไม่ผ่าน'}</span>}
      </div>
    </div>
  );
}

export default function PeopleExcellenceDashboardPage() {
  const [kpis, setKpis] = useState<Kpi[] | null>(null);
  const [departments, setDepartments] = useState<Map<number, string>>(new Map());
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/kpi-report?departments=1', { cache: 'no-store' }).then(async (r) => {
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'อ่านตัวชี้วัดไม่สำเร็จ');
      setKpis(Array.isArray(b.items) ? b.items : []);
      setDepartments(new Map((b.departments ?? []).map((d: { id: number; name: string }) => [d.id, d.name])));
    }).catch((e) => { setKpis([]); setError(e.message); });
  }, []);

  const found = useMemo(() => {
    const all = kpis ?? [];
    return Object.fromEntries([...COMPETENCY, ...DEVELOPMENT, ...OUTCOME].map((m) => [m.key, findKpi(m, all)])) as Record<string, Kpi | null>;
  }, [kpis]);

  // Heatmap รายหน่วยงาน: ผลสมรรถนะแต่ละด้านจาก KPI รายหน่วยงาน (departments_id) หรือผลที่บันทึกแยกหน่วยงาน
  const heatmap = useMemo(() => {
    const rows = new Map<number, Record<string, KpiResult | null>>();
    for (const m of COMPETENCY) {
      for (const k of (kpis ?? []).filter((x) => m.match.test(String(x.name ?? '')))) {
        const entries: Kpi[] = k.kpi_entries ?? [];
        const deps = new Set<number>([...(k.departments_id != null ? [Number(k.departments_id)] : []), ...entries.filter((e) => e.department_id != null).map((e) => Number(e.department_id))]);
        for (const d of deps) {
          const own = { ...k, kpi_entries: k.departments_id != null && Number(k.departments_id) === d ? entries : entries.filter((e) => Number(e.department_id) === d) };
          const l = latest(own);
          if (!l) continue;
          const row = rows.get(d) ?? {};
          if (!row[m.key]) row[m.key] = l.r;
          rows.set(d, row);
        }
      }
    }
    return [...rows.entries()].map(([id, r]) => ({ id, name: departments.get(id) ?? `หน่วยงาน #${id}`, r })).sort((a, b) => a.name.localeCompare(b.name, 'th'));
  }, [kpis, departments]);

  const linked = Object.values(found).filter(Boolean).length;
  const total = COMPETENCY.length + DEVELOPMENT.length + OUTCOME.length;
  const dot = (r: KpiResult | null | undefined) => !r ? <span className="text-[11px] text-gray-300">ไม่มีข้อมูล</span>
    : <span className="inline-flex items-center gap-1.5"><span className={`inline-block h-3 w-3 rounded-full ${r.pass ? 'bg-emerald-500' : 'bg-rose-500'}`} /><span className="font-semibold text-gray-700">{fmtNum(r.value)}</span></span>;

  return (
    <div className="min-h-screen bg-gray-50/50 px-4 pb-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="pt-6">
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">People Excellence & Competency Center</span>
          <h2 className="mt-2 text-2xl font-extrabold text-gray-900">พัฒนาการสมรรถนะและความผูกพันบุคลากร</h2>
          <p className="mt-1 text-sm text-gray-600">ติดตามผล Competency, แผนพัฒนาบุคลากรรายบุคคล (IDP), ระบบพี่เลี้ยง และดัชนีความผูกพัน (Engagement) จากตัวชี้วัดในระบบ</p>
          {kpis !== null && !error && <p className="mt-2 text-xs text-gray-500">เชื่อมกับ KPI ในระบบแล้ว {linked} จาก {total} ตัว · แสดงผลปีงบ {FY} (ถ้ายังไม่มีใช้ปีล่าสุดที่มีผล) · ตัวที่ยังไม่มี KPI หรือยังไม่มีผลจะแสดง &quot;ไม่มีข้อมูล&quot;</p>}
        </div>

        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {kpis === null ? <p className="rounded-2xl bg-white p-10 text-center text-sm text-gray-400 shadow-sm">กำลังโหลด…</p> : (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {COMPETENCY.map((m) => <MetricCard key={m.key} m={m} k={found[m.key]} big />)}
            </div>

            <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
              <h3 className="mb-1 text-base font-bold text-gray-800">Development & Capability Building</h3>
              <p className="mb-4 text-xs text-gray-500">ติดตามความก้าวหน้าของ IDP, การฝึกอบรม, และระบบพี่เลี้ยง/โค้ช</p>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                {DEVELOPMENT.map((m) => <MetricCard key={m.key} m={m} k={found[m.key]} />)}
              </div>
            </div>

            <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
              <h3 className="mb-1 text-base font-bold text-gray-800">People Outcome & Engagement</h3>
              <p className="mb-4 text-xs text-gray-500">ดัชนีชี้วัดความสุข ความผูกพัน และอัตราการคงอยู่ของบุคลากรในองค์กร</p>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                {OUTCOME.map((m) => <MetricCard key={m.key} m={m} k={found[m.key]} />)}
              </div>
            </div>

            <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
              <h3 className="text-base font-bold text-gray-800">Competency Heatmap รายหน่วยงาน</h3>
              <p className="mb-4 text-xs text-gray-500">ผลสมรรถนะแต่ละด้านจากตัวชี้วัดที่บันทึกแยกหน่วยงาน · เขียว = ผ่านเกณฑ์ · แดง = ไม่ผ่าน</p>
              {!heatmap.length ? <p className="rounded-xl bg-gray-50 p-6 text-center text-sm text-gray-400">ไม่มีข้อมูลสมรรถนะรายหน่วยงาน</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead><tr className="border-b border-gray-100 text-xs font-semibold text-gray-400"><th className="pb-3">หน่วยงาน</th>{COMPETENCY.map((m) => <th key={m.key} className="pb-3 text-center">{m.title}</th>)}</tr></thead>
                    <tbody className="divide-y divide-gray-50 text-xs">
                      {heatmap.map((row) => <tr key={row.id} className="hover:bg-gray-50/50"><td className="py-3 font-medium text-gray-700">{row.name}</td>{COMPETENCY.map((m) => <td key={m.key} className="py-3 text-center">{dot(row.r[m.key])}</td>)}</tr>)}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
