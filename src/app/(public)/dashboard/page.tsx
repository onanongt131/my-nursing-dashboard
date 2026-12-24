'use client';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient } from '@/utils/supabase/client';
import { LayoutDashboard, CheckCircle2, XCircle } from 'lucide-react';
import AddEntryForm from '@/components/AddEntryForm';
import KpiCard from "@/components/KpiCard";
import { getButtonStyle } from "@/utils/kpiCalculations";
import { CheckCircleIcon as IconCheck, XCircleIcon as XIcon } from '@heroicons/react/24/solid';
import Link from 'next/link';
import { PLAN_2567_SEED, PLAN_EDITIONS, type PlanDoc } from '@/lib/planSeed';
import { fetchKpis } from '@/lib/kpiReportClient';
import { performance } from '@/lib/kpiPerformance';

const VISION_OFFSET = ['translate-x-0', 'translate-x-4 md:translate-x-6', 'translate-x-8 md:translate-x-12'];
const STRATEGY_TONE = ['', 'border-violet-200 bg-violet-50/60', 'border-orange-200 bg-orange-50/60', 'border-green-200 bg-green-50/60', 'border-cyan-200 bg-cyan-50/60', 'border-pink-200 bg-pink-50/60'];
const periodStart = (p: string) => Number(String(p).match(/\d{4}/)?.[0] ?? 0);
const currentFiscalYear = () => { const d = new Date(); return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0); };

export const categories = [
  { id: 1, name: "หมวด 1 ผลลัพธ์ด้านการนำองค์กร", icon: "🏛️" },
  { id: 2, name: "หมวด 2 ผลลัพธ์ด้านประสิทธิภาพ", icon: "🎯" },
  { id: 3, name: "หมวด 3 ผลลัพธ์ด้านผู้ใช้บริการ", icon: "👥" },
  { id: 4, name: "หมวด 4 ผลลัพธ์ด้านบุคลากร", icon: "📊" },
  { id: 5, name: "หมวด 5 ผลลัพธ์ด้านระบบงานและกระบวนการสำคัญ", icon: "👩‍⚕️" },
  { id: 6, name: "หมวด 6 ผลลัพธ์ด้านบริการพยาบาล", icon: "📝" },
];

export const strategicGoals = [
  { 
    id: '1', 
    name: 'Service Excellence', 
    description: 'ยุทธศาสตร์ที่ 1 : พัฒนาระบบบริการพยาบาลให้มีคุณภาพ มุ่งสู่องค์กรพยาบาลที่เป็นเลิศ', 
    year_range: '2567-2571' 
  },
  { 
    id: '2', 
    name: 'Medical & Wellness Excellence', 
    description: 'ยุทธศาสตร์ที่ 2 : พัฒนาระบบบริการพยาบาลด้าน Medical & Wellness เพื่อยกระดับประสบการณ์และการเข้าถึงบริการที่เป็นเลิศ', 
    year_range: '2567-2571' 
  },
  { 
    id: '3', 
    name: 'PP&P Excellence', 
    description: 'ยุทธศาสตร์ที่ 3 : ส่งเสริมสุขภาพและป้องกันโรคเชิงรุกด้วยระบบการพยาบาลที่มีคุณภาพ', 
    year_range: '2567-2571' 
  },
  { 
    id: '4', 
    name: 'People Excellence', 
    description: 'ยุทธศาสตร์ที่ 4 : บริหารและพัฒนาศักยภาพบุคลากรทางการพยาบาลสู่ความเป็นเลิศ', 
    year_range: '2567-2571' 
  },
  { 
    id: '5', 
    name: 'Governance Excellence', 
    description: 'ยุทธศาสตร์ที่ 5 : บริหารองค์กรพยาบาลตามหลักธรรมาภิบาลและนวัตกรรม สู่ความเป็นเลิศ', 
    year_range: '2567-2571' 
  },
];

export default function DashboardPage() {
  const supabase = createClient();
  const [groupKpis, setGroupKpis] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedKpi, setSelectedKpi] = useState<any | null>(null);
  const [selectedStrategic, setSelectedStrategic] = useState<string | null>(null);
  const [selectedDisease, setSelectedDisease] = useState("ทั้งหมด");
  const [selectedGroup, setSelectedGroup] = useState<string | null>('');
  const [selectedDept, setSelectedDept] = useState<number | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [userDisplayName, setUserDisplayName] = useState<string>('');
  // แผนยุทธศาสตร์ฉบับที่รับรองแล้ว (ล่าสุด) จาก NSO · ยังไม่เข้าสู่ระบบ = แสดงฉบับใช้อยู่ที่ติดมากับระบบ
  const [plan, setPlan] = useState<PlanDoc>(PLAN_2567_SEED);
  const [planKpis, setPlanKpis] = useState<any[] | null>(null);
  useEffect(() => {
    Promise.all(PLAN_EDITIONS.filter((e) => e.key !== 'plan_2569').map((e) => fetch(`/api/nso-documents?key=${e.key}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)))
      .then((docs) => {
        const approved = docs.filter((d) => d?.status === 'approved' && d.content).map((d) => d.content as PlanDoc).sort((a, b) => periodStart(b.period) - periodStart(a.period));
        if (approved[0]) setPlan(approved[0]);
      });
    fetchKpis().then(({ data }) => setPlanKpis(data));
  }, []);
  const strategyCards = useMemo(() => {
    const byId = new Map((planKpis ?? []).map((k: any) => [Number(k.id), k]));
    const year = currentFiscalYear();
    return plan.strategies.map((s) => {
      const ids = [...new Set(s.subs.flatMap((u) => u.kpis.flatMap((k) => k.kpiIds ?? [])))];
      const perf = planKpis ? performance(ids.map((id) => byId.get(id)).filter(Boolean), year) : null;
      return { ...s, subCount: s.subs.length, kpiCount: s.subs.reduce((t, u) => t + u.kpis.length, 0), perf, year };
    });
  }, [plan, planKpis]);
  
  const uniqueGroups = useMemo(() => Array.from(new Set(departments.map(d => d.group_name))), [departments]);
  const filteredDepartments = useMemo(() => departments.filter(d => d.group_name === selectedGroup), [departments, selectedGroup]);

  const fetchData = useCallback(async () => {
    setLoading(true);

    const { data: { user } } = await supabase.auth.getUser();
    if (user?.email) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('email', user.email)
        .maybeSingle();

      if (profile?.full_name) {
        setUserDisplayName(profile.full_name);
      } else {
        setUserDisplayName(user.email.split('@')[0]);
      }
    }

    const { data: allKpis } = await supabase.from('kpis').select('*, kpi_entries(*)');
    const { data: depts } = await supabase.from('departments').select('*');
    if (allKpis) setGroupKpis(allKpis.filter((k: any) => k.departments_id === null));
    if (depts) setDepartments(depts);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const stats = useMemo(() => {
    const passed = groupKpis.filter(kpi => {
      const entries = kpi.kpi_entries || [];
      const latest = [...entries].sort((a: any, b: any) => b.year - a.year)[0];
      return latest && latest.value >= (kpi.target_value || 0);
    }).length;
    return { total: groupKpis.length, passed, failed: groupKpis.length - passed, percent: groupKpis.length > 0 ? Math.round((passed / groupKpis.length) * 100) : 0 };
  }, [groupKpis]);

  if (loading) return <main className="p-8 text-center text-emerald-900">กำลังโหลดข้อมูล...</main>;

  return (
    <main className="px-4 py-2 max-w-full mx-auto space-y-3 bg-gradient-to-b from-emerald-50/40 via-white to-amber-50/20 min-h-screen">
      
      {/* --- ส่วนแสดง วิสัยทัศน์ พันธกิจ และเป้าหมาย --- */}
      <div className="space-y-4">
        
        {/* 1. กล่องวิสัยทัศน์ (Vision) รูปแบบตารางฝั่งซ้าย-ขวา */}
        <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 text-white p-2 rounded-2xl shadow-lg border border-amber-500/30 relative overflow-hidden">
          <div className="absolute -right-10 -bottom-10 w-40 h-40 bg-amber-400/10 rounded-full blur-2xl pointer-events-none"></div>
          
          <div className="flex flex-col lg:flex-row items-stretch justify-between gap-4 relative z-10">
            
            {/* ตารางจำลอง 2 คอลัมน์ */}
            <div className="flex-1 grid grid-cols-1 md:grid-cols-[220px_1fr] border border-amber-500/40 rounded-xl overflow-hidden bg-emerald-950/40 backdrop-blur-sm py-1">
              
              {/* คอลัมน์ซ้าย: หัวข้อวิสัยทัศน์ */}
              <div className="bg-emerald-950/80 p-3 flex flex-col justify-center items-center text-center border-b md:border-b-0 md:border-r border-amber-500/30">
                <span className="text-amber-300 font-bold text-lg tracking-wide">วิสัยทัศน์</span>
                <span className="text-amber-400 font-extrabold text-xl tracking-wider">(VISION)</span>
              </div>

              {/* คอลัมน์ขวา: ข้อความ 3 บรรทัด จัดเยื้อง layer */}
              <div className="p-3 flex flex-col justify-center space-y-2 text-center md:text-left">
                {plan.vision.split('\n').filter(Boolean).map((line, i) => (
                  <p key={i} className={`text-lg md:text-xl font-extrabold text-amber-100 tracking-wide ${VISION_OFFSET[Math.min(i, 2)]}`}>{line}</p>
                ))}
              </div>

            </div>

            {/* โปรไฟล์หัวหน้าพยาบาล */}
            <div className="flex items-center space-x-4 bg-white/10 backdrop-blur-md px-4 py-2 rounded-2xl border border-white/20 shadow-lg shrink-0 self-center lg:self-center">
              <div className="text-right hidden sm:block">
                <p className="text-xs text-amber-300 font-medium">หัวหน้าพยาบาล</p>
                <p className="text-base text-white font-bold">พว.กฤตพร เมืองพร้อม</p>
              </div>
              <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-amber-300 shadow-md bg-emerald-800 shrink-0 flex items-center justify-center">
                <img 
                  src="/head-nurse.jpg" 
                  alt="พว.กฤตพร เมืองพร้อม" 
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

          </div>
        </div>

        {/* 2. กล่องพันธกิจ (Mission) และ เป้าหมาย (Goals) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          
          {/* พันธกิจ (Mission) */}
          <div className="bg-white p-5 rounded-2xl shadow-sm border border-emerald-100 flex flex-col relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-600 to-amber-500"></div>
            <div className="flex items-center gap-2 mb-3 pb-2 border-b border-emerald-50">
              <div className="w-2.5 h-6 bg-amber-500 rounded-full shadow-sm"></div>
              <h3 className="text-lg font-extrabold text-emerald-950 tracking-tight">พันธกิจ (Mission)</h3>
            </div>
            
            <div className="space-y-3 text-sm md:text-base text-gray-700 flex-1">
              {plan.mission.map((m) => (
                <div key={m.code + m.title}>
                  <span className="font-extrabold text-emerald-800 tracking-wide">{m.code} - {m.title}</span>
                  <p className="text-gray-600 pl-4 font-normal mt-0.5">: {m.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {/* เป้าหมาย (Goals) */}
          <div className="bg-white p-5 rounded-2xl shadow-sm border border-emerald-100 flex flex-col relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 to-emerald-600"></div>
            <div className="flex items-center gap-2 mb-3 pb-2 border-b border-emerald-50">
              <div className="w-2.5 h-6 bg-emerald-600 rounded-full shadow-sm"></div>
              <h3 className="text-lg font-extrabold text-emerald-950 tracking-tight">เป้าหมาย (Goals)</h3>
            </div>

            <ol className="space-y-3 text-sm md:text-base text-gray-700 list-decimal list-inside flex-1 font-medium">
              {(plan.goals ?? []).map((g, i) => <li key={i} className="leading-relaxed">{g}</li>)}
            </ol>
          </div>

        </div>
      </div>

      {/* --- แผนยุทธศาสตร์ (สรุป) · ฉบับเต็มอยู่ที่ บริหารยุทธศาสตร์ NSO → แผนยุทธศาสตร์ --- */}
      <div className="bg-white rounded-2xl shadow-md border border-emerald-200 overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-amber-700 px-6 py-4 flex flex-col md:flex-row justify-between items-center text-white gap-3 shadow-inner">
          <div className="flex items-center gap-2">
            <div className="w-2 h-6 bg-amber-400 rounded-full"></div>
            <h2 className="text-lg md:text-xl font-extrabold tracking-wide text-amber-100">แผนยุทธศาสตร์ พ.ศ. {plan.period.replace('–', ' - ')}</h2>
          </div>
          {plan.focus.length > 0 && (
            <div className="bg-gradient-to-r from-amber-400 to-amber-500 text-emerald-950 px-4 py-1.5 rounded-full text-xs md:text-lg font-black tracking-wider uppercase shadow-md border border-amber-300 flex items-center gap-1.5">
              <span>🔥 จุดเน้น : {plan.focus.join(' / ')}</span>
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-5">
          {strategyCards.map((s) => (
            <div key={s.no} className={`flex flex-col rounded-xl border p-4 ${STRATEGY_TONE[s.no] ?? 'border-emerald-200 bg-emerald-50/60'}`}>
              <span className="text-xs font-bold text-emerald-800">ยุทธศาสตร์ที่ {s.no} · {s.name}</span>
              <p className="mt-1 flex-1 text-sm font-bold leading-snug text-emerald-950">{s.nurseTitle}</p>
              <p className="mt-3 text-xs text-gray-600">{s.subCount} กลยุทธ์ · {s.kpiCount} ตัวชี้วัด</p>
              {s.perf && (
                <div className="mt-2">
                  <div className="flex items-baseline justify-between text-xs"><span className="text-gray-600">ผ่านเป้า ปีงบ {s.year}</span><span className="font-extrabold text-emerald-900">{s.perf.score === null ? '—' : `${s.perf.score}%`}</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white"><div className={`h-full rounded-full ${s.perf.score === null ? 'bg-gray-300' : s.perf.score >= 80 ? 'bg-emerald-600' : s.perf.score >= 60 ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${s.perf.score ?? 0}%` }} /></div>
                  <p className="mt-1 text-[11px] text-gray-500">{s.perf.withData ? `ผ่าน ${s.perf.passed}/${s.perf.withData} ตัวที่มีผล` : 'ยังไม่มีผลปีนี้'}</p>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="flex justify-end border-t border-emerald-100 px-4 py-3">
          <Link href="/dashboard/nso-strategy/plan" className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-900">ดูแผนยุทธศาสตร์ฉบับเต็ม →</Link>
        </div>
      </div>
    </main>
  );
}