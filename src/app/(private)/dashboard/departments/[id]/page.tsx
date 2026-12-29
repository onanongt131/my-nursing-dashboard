'use client';
import { kpiEntries } from '@/lib/kpiReportClient';
import {requiresReview,reviewMonth} from '@/lib/review/period';
import PressureSoreModal from '@/components/PressureSoreModal';
import PressureSorePendingRows from '@/components/PressureSorePendingRows';

import SpecialAuditApprovalPanel from '@/components/SpecialAuditApprovalPanel';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createClient } from '@/utils/supabase/client';
import AddEntryForm from '@/components/AddEntryForm';
import React from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from 'recharts';
import { getButtonStyle } from '@/utils/kpiCalculations';
import { ClipboardDocumentCheckIcon, ExclamationTriangleIcon, CheckCircleIcon, EyeIcon, ShieldCheckIcon, PrinterIcon, PlusCircleIcon, DocumentCheckIcon, ArrowTrendingUpIcon, ArrowTrendingDownIcon, MinusIcon } from '@heroicons/react/24/solid';
import { useParams } from 'next/navigation';
import OpdHub from '@/components/OpdHub';
import { OPD_HUB_ID } from '@/lib/opdUnits';
import UnitAuditChartModal from '@/components/UnitAuditChartModal';
import UnitWpQaModal from '@/components/UnitWpQaModal';
import IvCareModal from '@/components/IvCareModal';
import FallCareModal from '@/components/FallCareModal';
import ReadmitModal from '@/components/ReadmitModal';
import AgainstMedicalAdviceModal from '@/components/AgainstMedicalAdviceModal';
import BatchDetailModal from '@/components/BatchDetailModal';
import DepartmentEditor from '@/components/DepartmentEditor';
import DepartmentKpiDashboard from '@/components/DepartmentKpiDashboard';
import {isDialysis,isEr} from '@/lib/dialysisStats';
import DialysisMonthlyStats from '@/components/DialysisMonthlyStats';
import DepartmentDailyStatsTab from '@/components/DepartmentDailyStatsTab';
import { DB_DEFS, type DbKind } from '@/lib/unitDatabase';
import dynamic from 'next/dynamic';
const UnitDatabaseTab = dynamic(() => import('@/components/UnitDatabaseTab'), {loading: () => <p className="p-4 text-sm text-slate-500">กำลังเปิดฐานข้อมูล…</p>});
const UnitBudgetTab = dynamic(() => import('@/components/UnitBudgetTab'), {loading: () => <p className="p-4 text-sm text-slate-500">กำลังเปิดแผนงบประมาณ…</p>});
const UnitPlanKpiPanel = dynamic(() => import('@/components/UnitPlanKpiPanel'), {loading: () => <p className="p-4 text-sm text-slate-500">กำลังเปิดตัวชี้วัดตามแผน…</p>});
const UnitActionPlanTab = dynamic(() => import('@/components/UnitActionPlanTab'), {loading: () => <p className="p-4 text-sm text-slate-500">กำลังเปิดแผนปฏิบัติการ…</p>});
const SubmittedRecordsTab = dynamic(() => import('@/components/SubmittedRecordsTab'), {loading: () => <p className="p-4 text-sm text-slate-500">กำลังเปิดข้อมูลที่ส่งแล้ว…</p>});


const YEARS = [2565, 2566, 2567, 2568, 2569, 2570] as const;

const RECORD_TABLES = [
  { name: 'nursing_chart_audits', key: 'audit' },
  { name: 'wp_qa_records', key: 'wp_qa' },
  { name: 'nso_special_wp_records', key: 'wp_special' },
  { name: 'iv_care_complications', key: 'iv_care_comp' },
  { name: 'iv_care_monthly_summaries', key: 'iv_care_summary' },
  { name: 'fall_incident_records', key: 'fall' },
  { name: 'fall_monthly_summary', key: 'fall_summary' },
  { name: 'readmit_incident_records', key: 'readmit' },
  { name: 'readmit_monthly_summary', key: 'readmit_summary' },
  { name: 'ama_incident_records', key: 'ama' },
  { name: 'ama_monthly_summary', key: 'ama_summary' },
] as const;


export default function DepartmentPage() {
  const params = useParams();
  // /dashboard/departments/opd = หน้า OPD รวมทุกหน่วย
  if (params?.id === OPD_HUB_ID) return <OpdHub />;
  return <SingleDepartmentPage />;
}

function SingleDepartmentPage() {
  const params = useParams();
  const deptId = params?.id as string;
  const activeDepartment=useRef(deptId);activeDepartment.current=deptId;
  const [planView,setPlanView]=useState<'plan'|'kpi'>('plan'); // แผนปฏิบัติการ / ตัวชี้วัดตามแผน
  const [pressureSoreOpen,setPressureSoreOpen]=useState(false);
  const [pressureSoreCounts,setPressureSoreCounts]=useState<{pending:number;total:number}|null>(null);
  // ยอดรออนุมัติจากเซิร์ฟเวอร์ (ใช้ก่อนที่ตาราง Pressure sore / Audit พิเศษจะเปิดและรายงานยอดเอง)
  const [serverExtra,setServerExtra]=useState({pressure:0,special:0});
  const onPressureCounts=useCallback((c:{pending:number;total:number})=>setPressureSoreCounts(c),[]);
  const onSpecialCounts=useCallback((c:{pending:number;total:number})=>setSpecialAuditCounts(c),[]);
  const [departmentData, setDepartmentData] = useState<any>(null);
  useEffect(()=>{setPressureSoreOpen(false);setPressureSoreCounts(null);setSpecialAuditCounts(null);setServerExtra({pressure:0,special:0});},[deptId,departmentData?.pressure_sore_enabled]);
  const [departmentLoadError,setDepartmentLoadError]=useState('');
  const [mappingWarning,setMappingWarning]=useState('');
  const [readmitLoadError,setReadmitLoadError]=useState('');
  const [pendingLoadError,setPendingLoadError]=useState('');
  const [activeKpi, setActiveKpi] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeModal, setActiveModal] = useState<'wp_qa' | 'iv_care' | 'fall' | 'audit' | 'readmit' | 'ama' | null>(null);

  // เพิ่ม State สำหรับจัดการสลับ Tab (ระหว่าง KPI เดิม กับ สถิติหอผู้ป่วย)
  const [activeTab, setActiveTab] = useState<'dashboard' | 'kpi' | 'daily_stats' | 'submitted' | 'action_plan' | 'budget' | 'database'>('dashboard');
  // ฐานข้อมูล 5 ฐาน: คุณภาพ = ตัวชี้วัดและผลการดำเนินงาน, สถิติ = สถิติหอผู้ป่วยรายเดือน, งบประมาณ = แผนงบประมาณ (+ ตาราง/ไฟล์ของฐาน)
  const [dbKind, setDbKind] = useState<DbKind>('quality');
  const inDb = activeTab === 'database' || activeTab === 'kpi' || activeTab === 'daily_stats' || activeTab === 'budget';
  const shownDbKind: DbKind = activeTab === 'budget' ? 'budget' : activeTab === 'kpi' ? 'quality' : activeTab === 'daily_stats' ? 'stats' : dbKind;
  const openDb = (k: DbKind) => { setDbKind(k); setActiveTab(k === 'budget' ? 'budget' : k === 'quality' ? 'kpi' : k === 'stats' ? 'daily_stats' : 'database'); };
  const [dialysisEntry, setDialysisEntry] = useState(0); // เปิดหน้าต่างบันทึกสถิติไตเทียมรายวัน

  const [userRole, setUserRole] = useState<string>('staff');
  const [canApprove, setCanApprove] = useState<boolean>(false);
  const [canAccess, setCanAccess] = useState<boolean>(false);
  const [userDepartmentId, setUserDepartmentId] = useState<number | string>(0);
  const [allPendingRows, setAllPendingRows] = useState<any[]>([]);
  const [specialAuditCounts, setSpecialAuditCounts] = useState<{pending:number;total:number}|null>(null);
  const [pendingLoading, setPendingLoading] = useState(false); // ใช้กับการโหลดจำนวนเท่านั้น
  const [pendingCountError, setPendingCountError] = useState('');
  const [pendingDetailsLoading, setPendingDetailsLoading] = useState(false);
  const [pendingRevision, setPendingRevision] = useState(0);
  const pendingCountSeq = useRef(0);
  const pendingDetailsSeq = useRef(0);
  // โหลดประวัติ 11 ตารางเฉพาะเมื่อต้องใช้ (ไม่โหลดทันทีที่เปิด Dashboard)
  const [monthlyLoadedDept, setMonthlyLoadedDept] = useState<string>('');
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  const [monthlyFailedKeys, setMonthlyFailedKeys] = useState<string[]>([]);
  const monthlyRequestRef = useRef<{ departmentId: string; promise: Promise<void> } | null>(null);

  const [showPendingTable, setShowPendingTable] = useState(false);
  const [showEditorModal, setShowEditorModal] = useState(false);
  const [pendingCount, setPendingCount] = useState<number | null>(null);

  const [detailModalData, setDetailModalData] = useState<{
    kpi: any;
    year: number;
    entries: any[];
  } | null>(null);

  // key -> ส่งข้อมูลเดือนที่แล้วแล้วหรือยัง (คำนวณบนเซิร์ฟเวอร์ ไม่โหลดทุกแถวมาที่เบราว์เซอร์)
  const [monthlySubmitted, setMonthlySubmitted] = useState<Record<string, boolean>>({});

  const [viewingBatchGroup, setViewingBatchGroup] = useState<{
    type: string;
    audit_month: string;
    items: any[];
    auditor_name?: string;
    status?: string;
  } | null>(null);

  useEffect(()=>{setActiveTab('dashboard');setActiveModal(null);setDepartmentData(null);setMappingWarning('');setAllPendingRows([]);setReadmitLoadError('');setPendingLoadError('');setPendingCount(null);setPendingCountError('');setShowPendingTable(false);setMonthlyLoadedDept('');setMonthlyFailedKeys([]);setMonthlyLoading(false);monthlyRequestRef.current=null;setMonthlySubmitted({});},[deptId]);
  const supabase = useMemo(() => createClient(), []);

  const fetchUserPermissions = useCallback(async () => {
    try {
      const r=await fetch('/api/department-records?'+new URLSearchParams({department_id:deptId,mode:'context'}),{cache:'no-store'}),profile=await r.json();if(!r.ok)throw new Error(profile.error||'อ่านสิทธิ์ไม่สำเร็จ');setUserRole(profile.role);setUserDepartmentId(profile.departmentId||0);setCanAccess(profile.canAccess===true);setCanApprove(profile.canApprove===true);
    } catch (err) {
      console.error("Error fetching user permissions:", err);
    }
  }, [deptId]);

  const fetchDepartmentData = useCallback(async () => {
    if (!deptId) return;
    setLoading(true);
    try {
      setDepartmentLoadError('');
      const r=await fetch('/api/department-data?'+new URLSearchParams({department_id:deptId}),{cache:'no-store'}),body=await r.json();if(!r.ok)throw new Error(body.error||'อ่านข้อมูลหน่วยงานไม่สำเร็จ');if(String(activeDepartment.current)!==String(deptId))return;
      setDepartmentData(body.department);setMappingWarning(body.counts.unmappedEntries>0?'พบผลงานเดิม '+body.counts.unmappedEntries+' รายการที่ยังไม่ผูกตัวชี้วัดกับหน่วยงาน กรุณาตรวจ kpi_department_map':'');

    } catch (err) {
      if(String(activeDepartment.current)===String(deptId))setDepartmentLoadError(err instanceof Error?err.message:'อ่านข้อมูลไม่สำเร็จ');
    } finally {
      if(String(activeDepartment.current)===String(deptId))setLoading(false);
    }
  }, [supabase, deptId]);

  const fetchMonthlyRecords = useCallback((targetDeptId:string|number, force=false):Promise<void> => {
    if(!targetDeptId)return Promise.resolve();
    const id=String(targetDeptId);
    // หนึ่งคำขอที่กำลังโหลดใช้ร่วมกันได้ ไม่เปิดหลายชุดพร้อมกัน
    if(!force){
      if(monthlyLoadedDept===id)return Promise.resolve();
      if(monthlyRequestRef.current?.departmentId===id)return monthlyRequestRef.current.promise;
    }
    setMonthlyLoading(true);
    const task=(async()=>{
      const prev=new Date();prev.setMonth(prev.getMonth()-1);
      const month=`${prev.getFullYear()}-${String(prev.getMonth()+1).padStart(2,'0')}`;
      let results:Array<{key:string;submitted:boolean|null;error:string}>;
      try{
        const r=await fetch('/api/department-records?'+new URLSearchParams({department_id:id,mode:'monthly-status',month}),{cache:'no-store'}),body=await r.json();
        if(!r.ok||!Array.isArray(body.results))throw new Error(body.error||'อ่านสถานะการส่งข้อมูลไม่สำเร็จ');
        const byTable=new Map<string,{submitted:boolean|null;error:string}>(body.results.map((x:any)=>[x.table,x]));
        results=RECORD_TABLES.map(t=>{const x=byTable.get(t.name);return{key:t.key,submitted:x?.submitted??null,error:x?x.error:'ไม่พบผล '+t.name};});
      }catch(e){
        const message=e instanceof Error?e.message:'อ่านสถานะการส่งข้อมูลไม่สำเร็จ';
        results=RECORD_TABLES.map(t=>({key:t.key,submitted:null,error:message}));
      }
      // ป้องกันคำขอเก่าทับข้อมูลหน่วยงานใหม่ หรือทับการ Refresh หลังบันทึก
      if(String(activeDepartment.current)!==id)return;
      const failures=results.filter(r=>r.error),map:Record<string,boolean>={};
      results.forEach(r=>{if(r.submitted!==null)map[r.key]=!!map[r.key]||r.submitted;});
      const failedKeys=[...new Set(failures.map(r=>r.key))];
      failedKeys.forEach(k=>{delete map[k];});
      setMonthlySubmitted(previous=>({...previous,...map}));
      setMonthlyFailedKeys(failedKeys);
      setReadmitLoadError([...new Set(failures.map(r=>r.error))].join(' • '));
      setMonthlyLoadedDept(id);
    })();
    monthlyRequestRef.current={departmentId:id,promise:task};
    void task.then(()=>{
      if(monthlyRequestRef.current?.promise===task){
        monthlyRequestRef.current=null;
        if(String(activeDepartment.current)===id)setMonthlyLoading(false);
      }
    },()=>{
      if(monthlyRequestRef.current?.promise===task){
        monthlyRequestRef.current=null;
        if(String(activeDepartment.current)===id)setMonthlyLoading(false);
      }
    });
    return task;
  },[monthlyLoadedDept]);

  const monthlyStatusClass = (key:string):string => {
    const checked=monthlyLoadedDept===String(deptId) && !monthlyLoading && !monthlyFailedKeys.includes(key);
    if(!checked)return 'bg-slate-600 text-white hover:bg-slate-500';
    return monthlySubmitted[key]===true
      ? 'bg-emerald-700/80 text-white hover:bg-emerald-700'
      : 'bg-amber-500 text-slate-950 hover:bg-amber-400';
  };
  const monthlyStatusTitle = (key:string):string => {
    if(monthlyLoading)return 'กำลังตรวจสอบสถานะการส่งข้อมูล';
    if(monthlyLoadedDept!==String(deptId))return 'ยังไม่ได้โหลดประวัติ — เปิดแท็บตัวชี้วัดเพื่อดูสถานะ';
    if(monthlyFailedKeys.includes(key))return 'อ่านสถานะไม่สำเร็จ กรุณาลองโหลดใหม่';
    return 'ตรวจสอบสถานะการส่งข้อมูลแล้ว';
  };

  const fetchPendingCount = useCallback(async (targetDeptId:string|number) => {
    const id=String(targetDeptId);
    const seq=++pendingCountSeq.current;
    setPendingLoading(true);
    setPendingCountError('');
    try {
      const q=new URLSearchParams({department_id:id,mode:'pending-count'});
      const response=await fetch('/api/department-records?'+q.toString(),{cache:'no-store'});
      const payload=await response.json();
      if(!response.ok)throw new Error(payload.error||'อ่านยอดรออนุมัติไม่สำเร็จ');
      if(!Number.isSafeInteger(payload.total)||payload.total<0)throw new Error('รูปแบบยอดรออนุมัติไม่ถูกต้อง');
      if(id!==String(activeDepartment.current)||seq!==pendingCountSeq.current)return;
      setPendingCount(payload.total);
      setServerExtra({pressure:Number(payload.extra?.pressure)||0,special:Number(payload.extra?.special)||0});
    }catch(e){
      if(id===String(activeDepartment.current)&&seq===pendingCountSeq.current){
        setPendingCount(null);
        setPendingCountError(e instanceof Error?e.message:'อ่านยอดรออนุมัติไม่สำเร็จ');
      }
    }finally{
      if(id===String(activeDepartment.current)&&seq===pendingCountSeq.current)setPendingLoading(false);
    }
  },[]);

  const fetchPendingApproval = useCallback(async (targetDeptId:string|number) => {
    const id = String(targetDeptId);
    const seq=++pendingDetailsSeq.current;
    setPendingDetailsLoading(true);
    setPendingLoadError('');
    try {
      // 1 Vercel invocation แทน 11 requests แบบเดิม
      const q = new URLSearchParams({department_id:id,mode:'pending-batch'});
      const response = await fetch('/api/department-records?' + q.toString(), {cache:'no-store'});
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'อ่านรายการรออนุมัติไม่สำเร็จ');
      if (!Array.isArray(payload.results)) throw new Error('ผลรายการรออนุมัติไม่ถูกต้อง');
      if (id !== String(activeDepartment.current) || seq !== pendingDetailsSeq.current) return;

      const results: Array<{table:string;items:any[]|null;error:string}> = payload.results;
      const failures = results.filter(r => r.error || !Array.isArray(r.items));
      const failedTables = new Set(failures.map(r => r.table));
      const batches:any[] = [];

      results.forEach(r => {
        if (!Array.isArray(r.items)) return;
        const definition = RECORD_TABLES.find(t => t.name === r.table);
        if (!definition) return;
        const grouped:Record<string,any> = {};
        r.items.filter((item:any) => requiresReview(item)).forEach((item:any) => {
          const month = String(reviewMonth(item) || item.created_at || '').slice(0,7) || 'ไม่ระบุเดือน';
          const batchKey = definition.key + '_' + month;
          grouped[batchKey] ||= {
            type: definition.key,
            audit_month: month,
            auditor_name: item.auditor_name || item.evaluator || item.staff_name || item.recorded_by || '-',
            items: [],
          };
          grouped[batchKey].items.push({...item, source_table:r.table});
        });
        batches.push(...Object.values(grouped));
      });

      // ตารางที่อ่านผิดพลาดต้องเก็บผลเดิม ไม่แสดงผิดว่าไม่มีรายการรออนุมัติ
      setAllPendingRows(previous => [
        ...previous.map(batch => ({
          ...batch,
          items: batch.items.filter((item:any) => failedTables.has(item.source_table)),
        })).filter(batch => batch.items.length),
        ...batches,
      ]);
      setPendingLoadError(failures.map(r => r.error || `อ่าน ${r.table} ไม่สำเร็จ`).join(' • '));
    } catch (e) {
      if (id === String(activeDepartment.current) && seq === pendingDetailsSeq.current) {
        setPendingLoadError(e instanceof Error ? e.message : 'อ่านรายการรออนุมัติไม่สำเร็จ');
      }
    } finally {
      if (id === String(activeDepartment.current) && seq === pendingDetailsSeq.current) setPendingDetailsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUserPermissions();
    fetchDepartmentData();
  }, [fetchUserPermissions, fetchDepartmentData]);

  // เปิดหน้าโหลดเฉพาะยอด จำนวนเล็ก ๆ จาก RPC
  useEffect(() => {
    if(deptId)void fetchPendingCount(deptId);
  },[deptId,pendingRevision,fetchPendingCount]);

  // รายการจริงโหลดเมื่อผู้ใช้เปิดแผงตรวจสอบเท่านั้น
  useEffect(() => {
    if(deptId&&showPendingTable)void fetchPendingApproval(deptId);
  },[deptId,showPendingTable,pendingRevision,fetchPendingApproval]);

  const refreshPendingApproval=()=>setPendingRevision(v=>v+1);

  useEffect(() => {
    // ประวัติจำนวนมากโหลดเมื่อเปิด KPI หรือฟอร์มกรอกข้อมูลที่ใช้สถานะย้อนหลัง
    if (deptId && ((activeTab === 'kpi' && !showPendingTable) || activeModal !== null)) {
      void fetchMonthlyRecords(deptId);
    }
  }, [deptId, activeTab, activeModal, showPendingTable, fetchMonthlyRecords]);

  const calculateTrend = (entries: any[]) => {
    if (!entries || entries.length < 2) return null;
    const sorted = [...entries].sort((a, b) => Number(a.year) - Number(b.year));
    const last = parseFloat(sorted[sorted.length - 1]?.value);
    const prev = parseFloat(sorted[sorted.length - 2]?.value);
    if (isNaN(last) || isNaN(prev)) return null;
    if (last > prev) return 'up';
    if (last < prev) return 'down';
    return 'stable';
  };

  const totalPendingCount = (pendingCount ?? 0) + (specialAuditCounts?.pending ?? serverExtra.special) + (pressureSoreCounts?.pending ?? serverExtra.pressure);

  const canAccessDepartment = () => {
    // ตัดสินจากเซิร์ฟเวอร์ (canRead): หน่วยงานหลัก + หน่วยงานที่ดูแลเพิ่ม + สิทธิ์ตามบทบาท
    if (userRole === 'admin' || canAccess) return true;
    return String(userDepartmentId) === String(deptId);
  };

  if (loading) return <div className="p-8 text-center text-slate-500 font-medium">กำลังโหลดข้อมูลหน่วยงาน...</div>;

  if (!canAccessDepartment()) {
    return (
      <div className="p-12 text-center space-y-4 bg-white rounded-2xl border border-slate-200 max-w-xl mx-auto mt-10 shadow-sm">
        <div className="text-red-600 font-bold text-xl flex items-center justify-center gap-2">
          <ExclamationTriangleIcon className="w-6 h-6" />
          <span>คุณไม่มีสิทธิ์เข้าถึงข้อมูลของหน่วยงานนี้</span>
        </div>
      </div>
    );
  }

  if(departmentLoadError&&!departmentData)return <div role="alert" className="rounded-xl bg-red-50 p-5 text-red-800">{departmentLoadError}<button type="button" className="ml-3 underline" onClick={()=>fetchDepartmentData()}>ลองโหลดใหม่</button></div>;
  if (!departmentData) return <div className="p-8 text-center text-red-500 font-medium">ไม่พบข้อมูลหน่วยงานนี้</div>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          header,
          nav,
          aside,
          footer,
          .print\\:hidden,
          button,
          .department-sidebar-card {
            display: none !important;
          }
          body, html {
            background: white !important;
            color: #000 !important;
            font-size: 10pt;
            margin: 0 !important;
            padding: 0 !important;
          }
          table th:last-child,
          table td:last-child {
            display: none !important;
          }
          .print-report-container {
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            border: none !important;
          }
          .print-header-title {
            display: block !important;
            text-align: center;
            margin-bottom: 20px;
            border-bottom: 2px solid #000;
            padding-bottom: 10px;
          }
          table {
            width: 100% !important;
            border-collapse: collapse !important;
          }
          th, td {
            border: 1px solid #cbd5e1 !important;
            padding: 6px 8px !important;
          }
        }
      `}</style>

      {/* 1. ส่วนหัวเว็บ ยุบรวม 3 ส่วนให้อยู่ในแถวเดียวกัน */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white p-6 rounded-2xl shadow-md space-y-4 print:hidden">
        <div className="flex flex-col lg:flex-row justify-between items-center gap-4">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-center lg:text-left">
            <span className="text-emerald-400 text-xs font-bold tracking-widest uppercase flex items-center gap-1">
              <span>🏥</span> กลุ่มภารกิจด้านการพยาบาล
            </span>
            <span className="text-slate-400 text-sm">/</span>
            <h1 className="text-xl md:text-2xl font-extrabold tracking-tight text-white">
              {departmentData.Department}
            </h1>
            <span className="text-slate-400 text-sm hidden md:inline">|</span>
            <span className="text-sm text-slate-300">
              ระบบรายงานตัวชี้วัดและผลการดำเนินงานคุณภาพทางการพยาบาล ประจำปีงบประมาณ 2570
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition-all bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              <PrinterIcon className="w-4 h-4" /> พิมพ์รายงาน
            </button>
            <button
              onClick={() => {setActiveTab('kpi');setShowPendingTable(true);}}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all ${
                (totalPendingCount > 0 || pendingCountError || ((specialAuditCounts?.total ?? 0) + (pressureSoreCounts?.total ?? 0)) > 0)
                  ? 'bg-red-500 text-white hover:bg-red-600 cursor-pointer animate-bounce'
                  : 'bg-slate-800 text-slate-400 cursor-not-allowed opacity-60'
              }`}
              disabled={pendingLoading}
            >
              <span>รออนุมัติ ({pendingLoading?'กำลังตรวจ…':pendingCountError?'ตรวจไม่สำเร็จ':totalPendingCount})</span>
            </button>
          </div>
        </div>

        {/* แถบปุ่มลงข้อมูลระบบงานต่างๆ */}
        <div className="pt-3 border-t border-emerald-800/60 space-y-3">
          <div className="text-xs font-bold text-emerald-300 tracking-wide">ลงข้อมูลระบบ:</div>
          <div className="flex flex-wrap items-center gap-2 [&>button]:whitespace-nowrap [&>button]:shrink-0">

          <button
            onClick={() => setActiveModal('audit')}
             title={monthlyStatusTitle('audit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer ${
              monthlyStatusClass('audit')
            }`}
          >
            <DocumentCheckIcon className="w-4 h-4" />
            <span>Audit เวชระเบียน</span>
          </button>
          <button
            onClick={() => setActiveModal('wp_qa')}
             title={monthlyStatusTitle('wp_qa')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer ${
              monthlyStatusClass('wp_qa')
            }`}
          >
            <PlusCircleIcon className="w-4 h-4" />
            <span>แนวปฏิบัติ (WP QA)</span>
          </button>
          <button
            onClick={() => setActiveModal('iv_care')}
             title={monthlyStatusTitle('iv_care')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer ${
              monthlyStatusClass('iv_care')
            }`}
          >
            <PlusCircleIcon className="w-4 h-4" />
            <span>ภาวะแทรกซ้อน IV</span>
          </button>
          <button
            onClick={() => setActiveModal('fall')}
             title={monthlyStatusTitle('fall')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer ${
              monthlyStatusClass('fall')
            }`}
          >
            <PlusCircleIcon className="w-4 h-4" />
            <span>พลัดตกหกล้ม</span>
          </button>
          {isDialysis(departmentData.Department)&&(<button type="button"
            onClick={() => { setActiveTab('daily_stats'); setDialysisEntry(n => n + 1); }}
            className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer bg-teal-500 text-white hover:bg-teal-400"
          >
            <PlusCircleIcon className="w-4 h-4" />
            <span>บันทึกสถิติรายวัน</span>
          </button>)}
          {!isDialysis(departmentData.Department)&&(<button
            onClick={() => setActiveModal('readmit')}
             title={monthlyStatusTitle('readmit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer ${
              monthlyStatusClass('readmit')
            }`}
          >
            <PlusCircleIcon className="w-4 h-4" />
            <span>{isEr(departmentData.Department)?'Revisit':'Readmit'}</span>
          </button>)}
          {departmentData?.pressure_sore_enabled === true && (<button type="button" onClick={()=>setPressureSoreOpen(true)} className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400">✚ Pressure sore</button>)}
{!isDialysis(departmentData.Department)&&(<button
            onClick={() => setActiveModal('ama')}
             title={monthlyStatusTitle('ama')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer ${
              monthlyStatusClass('ama')
            }`}
          >
            <PlusCircleIcon className="w-4 h-4" />
            <span>จำหน่ายไม่สมัครใจ</span>
          </button>)}
          </div>
        </div>
      </div>

      {mappingWarning&&<p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{mappingWarning}</p>}
      {departmentLoadError&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{departmentLoadError}</p>}
      {pendingCountError&&<p role="alert" className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">อ่านยอดรออนุมัติไม่สำเร็จ • {pendingCountError} <button type="button" className="ml-2 underline" disabled={pendingLoading} onClick={()=>fetchPendingCount(deptId)}>ลองโหลดใหม่</button></p>}
      {pendingLoadError&&<p role="alert" className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">อ่านรายการรออนุมัติไม่ครบ • {pendingLoadError} <button type="button" className="ml-2 underline" disabled={pendingDetailsLoading} onClick={()=>fetchPendingApproval(deptId)}>ลองโหลดใหม่</button></p>}
      {readmitLoadError&&<p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{readmitLoadError}</p>}
      {/* แถบสลับ Tab เมนู (ระหว่างตัวชี้วัด และ สถิติหอผู้ป่วย) */}
      <div id="department-tabs" className="flex flex-wrap border-b border-slate-200 gap-6 print:hidden">
        <button type="button" onClick={()=>setActiveTab('dashboard')} className={`pb-3 font-semibold text-sm border-b-2 ${activeTab==='dashboard'?'border-emerald-600 text-emerald-700':'border-transparent text-slate-500'}`}>📊 KPI dashboard</button>
        <button type="button" onClick={() => openDb(dbKind)} className={`pb-3 font-semibold text-sm transition border-b-2 cursor-pointer ${inDb?'border-emerald-600 text-emerald-700':'border-transparent text-slate-500 hover:text-slate-700'}`}>🗄️ ฐานข้อมูล</button>
        <button type="button" onClick={() => setActiveTab('submitted')} className={`pb-3 font-semibold text-sm transition border-b-2 cursor-pointer ${activeTab==='submitted'?'border-emerald-600 text-emerald-700':'border-transparent text-slate-500 hover:text-slate-700'}`}>📥 ข้อมูลที่ส่งแล้ว</button>
        <button type="button" onClick={() => setActiveTab('action_plan')} className={`pb-3 font-semibold text-sm transition border-b-2 cursor-pointer ${activeTab==='action_plan'?'border-emerald-600 text-emerald-700':'border-transparent text-slate-500 hover:text-slate-700'}`}>🎯 แผนปฏิบัติการ</button>
      </div>

      {/* 2. ส่วนเนื้อหาหลัก แยกตาม Tab ที่เลือก */}
      {inDb && <div role="tablist" aria-label="ฐานข้อมูลของหน่วยงาน" className="-mt-2 grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 ring-1 ring-slate-200/70 sm:grid-cols-3 lg:grid-cols-5 print:hidden">
        {DB_DEFS.map((d) => <button key={d.kind} type="button" role="tab" aria-selected={shownDbKind === d.kind} onClick={() => openDb(d.kind)}
          className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition ${shownDbKind === d.kind ? 'bg-white text-emerald-700 shadow-sm ring-1 ring-emerald-200' : 'text-slate-500 hover:bg-white/60 hover:text-slate-700'}`}><span aria-hidden>{d.icon}</span><span className="truncate">{d.label}</span></button>)}
      </div>}
      {activeTab === 'dashboard' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"><aside className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><DepartmentEditor departmentId={deptId}/></aside><div className="lg:col-span-9 min-w-0"><DepartmentKpiDashboard departmentId={deptId}/></div></div>
      ) : activeTab === 'database' ? (
        <UnitDatabaseTab key={deptId + shownDbKind} kind={shownDbKind} departmentId={deptId} departmentName={departmentData?.Department} />
      ) : activeTab === 'budget' ? (
        <UnitBudgetTab key={deptId} departmentId={deptId} departmentName={departmentData?.Department} />
      ) : activeTab === 'action_plan' ? (
        <div className="space-y-4">
          <div role="tablist" className="inline-flex rounded-xl border border-gray-200 bg-white p-1 shadow-sm">
            {([['plan','📋 แผนปฏิบัติการหน่วยงาน'],['kpi','✍️ บันทึกตัวชี้วัดตามแผน 2570–2574']] as const).map(([k,label])=>(
              <button key={k} type="button" role="tab" aria-selected={planView===k} onClick={()=>setPlanView(k)} className={`rounded-lg px-4 py-1.5 text-sm font-bold transition ${planView===k?'bg-emerald-700 text-white':'text-gray-600 hover:bg-gray-50'}`}>{label}</button>
            ))}
          </div>
          {planView==='kpi' ? <UnitPlanKpiPanel key={deptId} departmentId={Number(deptId)} /> : <UnitActionPlanTab key={deptId} departmentId={deptId} departmentName={departmentData?.Department} />}
        </div>
      ) : activeTab === 'submitted' ? (
        <SubmittedRecordsTab key={deptId} departmentId={deptId} pressureEnabled={departmentData?.pressure_sore_enabled === true} canApprove={canApprove} er={isEr(departmentData?.Department)} />
      ) : activeTab === 'daily_stats' ? (
        isDialysis(departmentData.Department) ? <DialysisMonthlyStats key={deptId} departmentId={deptId} entryRequest={dialysisEntry} /> : <DepartmentDailyStatsTab departmentId={deptId} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-12 space-y-6 print-report-container">
            <div className="hidden print-header-title">
              <h2 className="text-xl font-bold text-black">กลุ่มภารกิจด้านการพยาบาล</h2>
              <h1 className="text-2xl font-extrabold text-black mt-1">{departmentData.Department}</h1>
              <p className="text-xs text-slate-700 mt-1">รายงานสรุปตัวชี้วัดและผลการดำเนินงานคุณภาพทางการพยาบาล</p>
            </div>

            {(
              <div hidden={!showPendingTable} className="border rounded-2xl p-4 space-y-3 bg-red-50/80 border-red-200 shadow-sm print:hidden">
                <div className="flex justify-between items-center">
                  <h3 className="text-xs font-bold text-red-900 flex items-center gap-2 uppercase tracking-wider">
                    <ExclamationTriangleIcon className="w-4 h-4 text-red-600 animate-pulse" />
                    <span>รายการรอการตรวจสอบและอนุมัติ</span>
                  </h3>
                  <button onClick={() => setShowPendingTable(false)} className="text-slate-400 hover:text-slate-600 text-xs font-bold px-2 py-1 bg-white rounded border shadow-sm cursor-pointer">
                    ปิด ✕
                  </button>
                </div>
                <div className="overflow-x-auto bg-white rounded-xl border border-red-200">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-red-100/70 text-red-900">
                      <tr>
                        <th className="p-3">ประเภทระบบ</th>
                        <th className="p-3">ประจำเดือน</th>
                        <th className="p-3">จำนวน</th>
                        <th className="p-3">ผู้บันทึก</th>
                        <th className="p-3 text-center">สถานะ</th>
                        <th className="p-3 text-center">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pendingDetailsLoading && <tr><td colSpan={6} className="p-3 text-slate-600">กำลังโหลดรายละเอียดรออนุมัติ…</td></tr>}
                      {!pendingDetailsLoading && allPendingRows.map((batch: any, index: number) => (
                        <tr key={index} className="hover:bg-slate-50">
                          <td className="p-3 font-bold text-slate-800 uppercase">{batch.type}</td>
                          <td className="p-3 font-semibold text-slate-700">{batch.audit_month}</td>
                          <td className="p-3 text-red-600 font-bold">{batch.items.length} รายการ</td>
                          <td className="p-3 text-slate-600">{batch.auditor_name || '-'}</td>
                          <td className="p-3 text-center">
                            <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-full font-bold text-[10px]">
                              Pending
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <button
                              onClick={() => setViewingBatchGroup({
                                type: batch.type,
                                audit_month: batch.audit_month,
                                items: batch.items,
                                auditor_name: batch.auditor_name,
                                status: batch.items?.[0]?.status || 'pending'
                              })}
                              className="px-2.5 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-bold shadow-sm transition inline-flex items-center gap-1 cursor-pointer"
                            >
                              <EyeIcon className="w-3.5 h-3.5" />
                              <span>ตรวจสอบ</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    <SpecialAuditApprovalPanel departmentId={deptId} onCountsChange={onSpecialCounts} />
{departmentData?.pressure_sore_enabled === true && <PressureSorePendingRows departmentId={deptId} onCountsChange={onPressureCounts}/>}
</tbody>
                  </table>
                </div>
              </div>
            )}

            {!activeKpi ? (
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6 print:p-0 print:border-none print:shadow-none">
                {Object.entries(
                  (departmentData?.kpis || []).reduce((acc: any, kpi: any) => {
                    const dim = kpi.dimension || 'มิติอื่นๆ';
                    if (!acc[dim]) acc[dim] = [];
                    acc[dim].push(kpi);
                    return acc;
                  }, {})
                )
                .sort((a, b) => a[0].localeCompare(b[0]))
                .map(([dimName, kpisInDim]: [string, any], dimIndex) => (
                  <div key={dimName} className="space-y-3 break-inside-avoid">
                    <div className="flex items-center gap-2 bg-emerald-50/70 border-l-4 border-emerald-600 px-3 py-2 rounded-r-xl print:bg-gray-100 print:border-black">
                      <span className="text-xs font-extrabold text-emerald-800 print:text-black uppercase tracking-wide">
                        มิติที่ {dimIndex + 1}: {dimName}
                      </span>
                    </div>
                    <div className="overflow-x-auto rounded-xl border border-slate-200 print:border-black">
                      <table className="w-full text-xs text-left border-collapse table-fixed">
                        <thead className="bg-slate-100 text-slate-700 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200 print:bg-gray-200 print:text-black">
                          <tr>
                            <th className="w-[38%] px-3 py-2.5">ตัวชี้วัด (KPI)</th>
                            <th className="w-[8%] px-2 py-2.5 text-center">GOAL</th>
                            {YEARS.map(y => <th key={y} className="w-[7%] px-1 py-2.5 text-center">{y}</th>)}
                            <th className="w-[9%] px-1 py-2.5 text-center">Trend</th>
                            <th className="w-[9%] px-2 py-2.5 text-center print:hidden">จัดการ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 print:divide-black">
                          {kpisInDim.map((kpi: any) => {
                            const trend = calculateTrend(kpi.entries);
                            const kpiType = (kpi.type || kpi.Type || '').toLowerCase();
                            const isRatioOrPercent = kpiType === 'percent' || kpiType === 'rate';
                            return (
                              <tr key={kpi.id} className="hover:bg-slate-50/80">
                                <td className="px-3 py-2.5 font-medium text-slate-800 print:text-black leading-snug">
                                  {kpi.name}
                                </td>
                                <td className="px-2 py-2.5 text-center font-bold text-emerald-700 print:text-black">
                                  {kpi.target_value}
                                </td>
                                {YEARS.map(year => {
                                  const entry = kpi.entries?.find((e: any) => Number(e.year) === year);
                                  return (
                                    <td key={year} className="px-1 py-2.5 text-center text-slate-600 print:text-black">
                                      {entry ? (
                                        <span
                                          onClick={() => {
                                            if (isRatioOrPercent) {
                                              setDetailModalData({ kpi, year, entries: kpi.entries || [] });
                                            }
                                          }}
                                          className={`inline-block bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-bold text-[11px] print:bg-transparent print:p-0 ${isRatioOrPercent ? 'cursor-pointer hover:bg-emerald-200 transition-all' : ''}`}
                                          title={isRatioOrPercent ? "คลิกเพื่อดูรายละเอียดตัวตั้ง/ตัวหาร" : undefined}
                                        >
                                          {entry.value}
                                        </span>
                                      ) : (
                                        <span className="text-slate-300 print:text-gray-400">-</span>
                                      )}
                                    </td>
                                  );
                                })}
                                <td className="px-1 py-2.5 text-center">
                                  {trend === 'up' && (
                                    <span className="inline-flex items-center justify-center px-2 py-0.5 bg-emerald-50 text-emerald-600 rounded-full font-bold text-[10px] gap-0.5">
                                      <ArrowTrendingUpIcon className="w-3.5 h-3.5" /> ขึ้น
                                    </span>
                                  )}
                                  {trend === 'down' && (
                                    <span className="inline-flex items-center justify-center px-2 py-0.5 bg-rose-50 text-rose-600 rounded-full font-bold text-[10px] gap-0.5">
                                      <ArrowTrendingDownIcon className="w-3.5 h-3.5" /> ลง
                                    </span>
                                  )}
                                  {trend === 'stable' && (
                                    <span className="inline-flex items-center justify-center px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full font-bold text-[10px] gap-0.5">
                                      <MinusIcon className="w-3.5 h-3.5" /> คงที่
                                    </span>
                                  )}
                                  {!trend && <span className="text-slate-300">-</span>}
                                </td>
                                <td className="px-2 py-2.5 text-center print:hidden">
                                  <button
                                    onClick={() => setActiveKpi(kpi)}
                                    className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-bold shadow-sm transition cursor-pointer"
                                  >
                                    บันทึก
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
                <button
                  onClick={() => setActiveKpi(null)}
                  className="text-emerald-700 font-bold hover:underline text-xs flex items-center gap-1 cursor-pointer"
                >
                  ← กลับสู่ตารางภาพรวมตัวชี้วัด
                </button>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  <div className="space-y-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
                    <h3 className="text-sm font-bold text-slate-800 leading-snug">{activeKpi.name}</h3>
                    <div className="h-64">
                      <ResponsiveContainer height="100%" width="100%">
                        <BarChart data={YEARS.map(y => {
                          const entry = activeKpi.entries?.find((e: any) => Number(e.year) === y);
                          return { year: y, value: entry ? parseFloat(entry.value) || 0 : 0 };
                        })}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                          <XAxis dataKey="year" axisLine={false} tickLine={false} tick={{fontSize: 11}} />
                          <YAxis axisLine={false} tickLine={false} tick={{fontSize: 11}} />
                          <Tooltip cursor={{fill: '#f1f5f9'}} />
                          <Bar dataKey="value" fill="#0d9488" radius={[4, 4, 0, 0]} barSize={32} />
                          <ReferenceLine
                            y={activeKpi.target_value}
                            stroke="#ef4444"
                            strokeDasharray="3 3"
                            label={{ value: 'Target', position: 'insideTopRight', fill: '#ef4444', fontSize: 10 }}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                    <h4 className="text-xs font-bold mb-4 text-slate-700 uppercase tracking-wider">บันทึกข้อมูลผลงานย้อนหลัง / รายปี</h4>
                    <AddEntryForm
                      kpiId={activeKpi.id}
                      type={activeKpi.type?.toLowerCase() || activeKpi.Type?.toLowerCase() || 'count'}
                      deptId={String(departmentData.id)}
                      onSuccess={() => { setActiveKpi(null); fetchDepartmentData(); }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {(activeTab === 'budget' || activeTab === 'kpi' || activeTab === 'daily_stats') && <div className="mt-6 border-t border-dashed border-slate-300 pt-5 print:hidden">
        <UnitDatabaseTab key={deptId + shownDbKind} kind={shownDbKind} embedded departmentId={deptId} departmentName={departmentData?.Department} />
      </div>}

      {/* Modal แสดงรายละเอียดตัวตั้ง / ตัวหาร รายเดือน */}
      {detailModalData && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 space-y-6 shadow-2xl relative border border-slate-100">
            <div className="flex justify-between items-start gap-4 border-b pb-4">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                  {detailModalData.kpi.name}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  ประจำปีพุทธศักราช {detailModalData.year} (ชนิด KPI: {detailModalData.kpi.type || detailModalData.kpi.Type || 'percent'})
                </p>
              </div>
              <button
                onClick={() => setDetailModalData(null)}
                className="text-slate-400 hover:text-slate-600 bg-slate-100 hover:bg-slate-200 p-2 rounded-full transition cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-700 font-bold uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="p-3.5">เดือน</th>
                    <th className="p-3.5 text-center">ตัวตั้ง (NUMERATOR)</th>
                    <th className="p-3.5 text-center">ตัวหาร (DENOMINATOR)</th>
                    <th className="p-3.5 text-center">ผลลัพธ์ (RESULT)</th>
                    <th className="p-3.5 text-center">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailModalData.entries
                    .filter((e: any) => Number(e.year) === detailModalData.year)
                    .map((entry: any, index: number) => (
                      <tr key={index} className="hover:bg-slate-50/80">
                        <td className="p-3.5 font-bold text-slate-800">
                          {entry.month || entry.audit_month || 'ภาพรวมปี'}
                        </td>
                        <td className="p-3.5 text-center font-semibold text-slate-700">
                          {entry.numerator ?? '-'}
                        </td>
                        <td className="p-3.5 text-center font-semibold text-slate-700">
                          {entry.denominator ?? '-'}
                        </td>
                        <td className="p-3.5 text-center font-bold text-pink-600 text-sm">
                          {entry.value ?? '-'}
                        </td>
                        <td className="p-3.5 text-center">
                          <button
                            onClick={async () => {
                              if (confirm('คุณต้องการลบข้อมูลรายการนี้ใช่หรือไม่?')) {
                                const error = await kpiEntries.remove(entry.id).then(() => null, (e: Error) => e);
                                if (!error) {
                                  fetchDepartmentData();
                                  setDetailModalData(null);
                                } else {
                                  alert('เกิดข้อผิดพลาดในการลบข้อมูล: ' + error.message);
                                }
                              }
                            }}
                            className="px-3 py-1 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-lg font-bold text-xs transition cursor-pointer"
                          >
                            ลบ
                          </button>
                        </td>
                      </tr>
                    ))}
                  {detailModalData.entries.filter((e: any) => Number(e.year) === detailModalData.year).length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400 font-medium">
                        ไม่พบข้อมูลรายเดือนสำหรับปีนี้
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end pt-2">
              <button
                onClick={() => setDetailModalData(null)}
                className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition shadow-sm cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditorModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl relative max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-md font-bold text-slate-800">จัดการข้อมูลแนะนำหน่วยงาน</h3>
              <button onClick={() => setShowEditorModal(false)} className="text-slate-400 hover:text-slate-600 font-bold text-lg cursor-pointer">✕</button>
            </div>
            <DepartmentEditor departmentId={deptId} onClose={() => setShowEditorModal(false)} />
          </div>
        </div>
      )}

      {viewingBatchGroup && (
        <BatchDetailModal
          isOpen={!!viewingBatchGroup}
          onClose={() => setViewingBatchGroup(null)}
          batchGroup={viewingBatchGroup}
          departmentName={departmentData?.Department || ''}
          canApprove={canApprove}
          onApprove={() => {
            setViewingBatchGroup(null);
            refreshPendingApproval();
            fetchMonthlyRecords(deptId,true);
          }}
        />
      )}



{activeModal === 'audit' && (
        <UnitAuditChartModal
          isOpen={true}
          onClose={() => setActiveModal(null)}
          departmentName={departmentData?.Department || 'ไม่ระบุหน่วยงาน'}
          departmentId={String(deptId)}
          supabase={supabase}
          onSuccess={() => {
            setActiveModal(null);
            refreshPendingApproval();
            fetchMonthlyRecords(deptId,true);
          }}
        />
      )}

      <PressureSoreModal isOpen={pressureSoreOpen && departmentData?.pressure_sore_enabled === true} onClose={()=>setPressureSoreOpen(false)} departmentId={deptId} departmentName={departmentData?.Department} />
<UnitWpQaModal isOpen={activeModal === 'wp_qa'} onClose={() => setActiveModal(null)} departmentId={deptId} departmentName={departmentData?.Department} supabase={supabase} onSuccess={() => { fetchDepartmentData(); refreshPendingApproval(); fetchMonthlyRecords(deptId,true); }} />
      <IvCareModal isOpen={activeModal === 'iv_care'} onClose={() => setActiveModal(null)} departmentId={deptId} departmentName={departmentData?.Department} supabase={supabase} onSuccess={() => { fetchDepartmentData(); refreshPendingApproval(); fetchMonthlyRecords(deptId,true); }} />
      <FallCareModal isOpen={activeModal === 'fall'} onClose={() => setActiveModal(null)} departmentId={deptId} departmentName={departmentData?.Department} supabase={supabase} onSuccess={() => { fetchDepartmentData(); refreshPendingApproval(); fetchMonthlyRecords(deptId,true); }} />
      <ReadmitModal isOpen={activeModal === 'readmit'} onClose={() => setActiveModal(null)} departmentId={deptId} departmentName={departmentData?.Department} supabase={supabase} onSuccess={() => { fetchDepartmentData(); refreshPendingApproval(); fetchMonthlyRecords(deptId,true); }} />
      <AgainstMedicalAdviceModal isOpen={activeModal === 'ama'} onClose={() => setActiveModal(null)} departmentId={deptId} departmentName={departmentData?.Department} supabase={supabase} onSuccess={() => { fetchDepartmentData(); refreshPendingApproval(); fetchMonthlyRecords(deptId,true); }} />
    </div>
  );
}