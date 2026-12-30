'use client';

import {useEffect,useState} from 'react';
import {MonthlyTableViewport,ReportStatusIcon,ReportStatusLegend,ReportValue} from '@/components/MonthlyReportStatus';
import ReportMonthHeading from '@/components/ReportMonthHeading';
import {ExecutiveSummary,ReportViewSwitch,ReportViewTabs,type ReportView,type ExecRow} from '@/components/ExecutiveSummary';
import CaseIssueTable from '@/components/CaseIssueTable';
import {usePressureCases,caseTooltip,PressureAnalysisSummary,downloadPressureAnalysis} from '@/components/PressureCaseAnalysis';
import { useCanExport } from '@/lib/roleContext';

type Month={cases:number|null;severe?:number;days:number|null;riskDays:number|null;pending:boolean;reportedRate?:number|null};
type Row={id:number;name:string;months:Month[];historical?:Partial<Record<'all'|'risk',{cases:number;days:number;rate:number|null}>>};
const months=[10,11,12,1,2,3,4,5,6,7,8,9];
// หอผู้ป่วยวิกฤต (ICU) สำหรับแยกกราฟแผลกดทับ: SICU NICU MICU CCU RCU PICU · ICCU และหออื่นนับเป็นนอก ICU
const ICU_WARDS=new Set(['SICU','NICU','MICU','CCU','RCU','PICU']);
const isIcuWard=(name:string)=>ICU_WARDS.has(name.toUpperCase().replace(/\s+/g,''));
type Scope='all'|'icu'|'nonicu';

export default function SafetyMonthlyReport({kind}:{kind:'fall'|'pressure'}){
  const canExport = useCanExport();
 const pressure=kind==='pressure';
 const title=pressure?'Pressure sore · แผลกดทับระดับ 2–4':'Fall · พลัดตกหกล้ม';
 const [year,setYear]=useState(2570);
 const [exportMonth,setExportMonth]=useState(10);
 const [risk,setRisk]=useState(false);
 const [severeOnly,setSevereOnly]=useState(false);
 const [scope,setScope]=useState<Scope>('all');
 const [view,setView]=useState<ReportView>('summary');
 const [result,setResult]=useState<{year:number;items:Row[];error?:string}|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  fetch(`/api/safety-monthly-report?kind=${kind}&year=${year}`,{signal:controller.signal,cache:'no-store'})
   .then(async response=>{
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||'โหลดรายงานไม่สำเร็จ');
    if(!controller.signal.aborted)setResult({year,items:data.items});
   }).catch(error=>{
    if(!controller.signal.aborted)setResult({year,items:[],error:error.message});
   });
  return ()=>controller.abort();
 },[kind,year]);

 const pressureCases=usePressureCases(pressure?year:null);
 const historical=pressure&&[2567,2568,2569].includes(year);
 const annualOnly=historical&&year!==2569;
 const loaded=result?.year===year?result:null;
 // Fall: แยก "ทุกระดับ" กับ "ระดับ E ขึ้นไป" (E–I) โดยใช้ตัวหารเดิม
 const current=loaded&&!pressure&&severeOnly?{...loaded,items:loaded.items.map(row=>({...row,months:row.months.map(m=>({...m,cases:m.cases===null?null:(m.severe??0)}))}))}:loaded;
 const denominator=(month:Month)=>Number(risk?month.riskDays:month.days);
 function annual(row:Row):Month{
  if(historical){
   const record=row.historical?.[risk?'risk':'all'];
   return {cases:record?.cases??null,days:record?.days??null,riskDays:record?.days??null,pending:false,reportedRate:record?.rate??null};
  }
  const records=row.months;
  const valid=records.filter(month=>denominator(month)>0);
  const days=valid.reduce((total,month)=>total+denominator(month),0);
  return {days,riskDays:days,cases:valid.reduce((total,month)=>total+(month.cases??0),0),pending:records.some(month=>month.pending)};
 }
 const rate=(month:Month)=>month.reportedRate!==undefined?month.reportedRate?.toFixed(2)??null:denominator(month)>0?((month.cases??0)/denominator(month)*1000).toFixed(2):null;
 const unit=risk?'ต่อ 1,000 วันนอนกลุ่มเสี่ยง':'ต่อ 1,000 วันนอน';
 function download(){
  const monthIndex=months.indexOf(exportMonth);
  const rows=[
   [title+(severeOnly&&!pressure?' (ระดับ E ขึ้นไป)':''),'ปีงบประมาณ',year,annualOnly?'รวมทั้งปี':'เดือน',annualOnly?'':exportMonth,unit],
   ['หน่วยงาน','ตัวตั้ง','ตัวหาร (วันนอน)','อัตรา','สถานะ'],
   ...(current?.items??[]).map(row=>{
    const month=annualOnly?annual(row):row.months[monthIndex];
    return [row.name,month.cases??'',(risk?month.riskDays:month.days)??'',rate(month)??'',
     month.pending?'รออนุมัติ':rate(month)===null?'ไม่มีข้อมูล':'มีผลรายงาน'];
   }),
  ];
  const csv=rows.map(row=>row.map(value=>{
   const cell=String(value);
   const safe=/^[\s]*[=+@-]/.test(cell)?"'"+cell:cell;
   return '"'+safe.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=`${kind}-${year}-${annualOnly?'annual':String(exportMonth).padStart(2,'0')}${risk?'-risk':''}${severeOnly&&!pressure?'-E-up':''}.csv`;
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }

 const num=(v:string|null)=>v===null?null:Number(v);
 // แผลกดทับ: บทสรุปเลือกดูได้ทั้งหมด / ใน ICU / นอก ICU (ตารางรายหน่วยงานแสดงทุกหอเหมือนเดิม)
 const items=(current?.items??[]).filter(r=>!pressure||scope==='all'||(scope==='icu')===isIcuWard(r.name));
 const scopedCases=pressureCases.filter(c=>scope==='all'||(scope==='icu')===isIcuWard(c.department));
 // ชี้ที่ตัวเลข: เห็นตัวตั้ง/ตัวหาร และรายเคส (วันที่ · ระดับ · ตำแหน่ง · ผลวิเคราะห์)
 function cellTip(row:Row,index:number,month:Month){
  const base=`${month.cases??0} ราย / ${(denominator(month)||0).toLocaleString('th-TH')} วันนอน`;
  if(!pressure)return base;
  const list=pressureCases.filter(c=>String(c.department_id)===String(row.id)&&(index===12||Number(c.date.slice(5,7))===months[index]));
  return list.length?base+'\n'+caseTooltip(list):base;
 }
 const icuNames=(current?.items??[]).filter(r=>isIcuWard(r.name)).map(r=>r.name);
 const execRows:ExecRow[]=items.map(row=>({name:row.name,months:row.months.map(m=>num(rate(m))),annual:num(rate(annual(row))),pending:row.months.some(m=>m.pending)}));
 const ratio=(list:Month[])=>{const valid=list.filter(m=>denominator(m)>0);const days=valid.reduce((t,m)=>t+denominator(m),0);return days>0?valid.reduce((t,m)=>t+(m.cases??0),0)/days*1000:null;};
 const annuals=items.map(annual);
 const execOverall=historical?(()=>{const v=annuals.filter(m=>Number(m.days)>0);const days=v.reduce((t,m)=>t+Number(m.days),0);return days>0?v.reduce((t,m)=>t+(m.cases??0),0)/days*1000:null;})():ratio(items.flatMap(r=>r.months));
 const execMonthly=months.map((_,i)=>annualOnly?null:ratio(items.map(r=>r.months[i])));
 // แผลกดทับ: แสดงแท่งคู่ ต่อวันนอนทั้งหมด (ซ้าย) และต่อวันนอนกลุ่มเสี่ยง (ขวา) เสมอ ไม่ขึ้นกับปุ่มเลือกตัวหาร
 const ratioBy=(list:Month[],useRisk:boolean)=>{const d=(m:Month)=>Number(useRisk?m.riskDays:m.days);const v=list.filter(m=>d(m)>0);const days=v.reduce((t,m)=>t+d(m),0);return days>0?v.reduce((t,m)=>t+(m.cases??0),0)/days*1000:null;};
 const pressureCompare=pressure&&!annualOnly?{mainMonthly:months.map((_,i)=>ratioBy(items.map(r=>r.months[i]),false)),riskMonthly:months.map((_,i)=>ratioBy(items.map(r=>r.months[i]),true))}:null;
 const execPending=items.reduce((n,r)=>n+r.months.filter(m=>m.pending).length,0);

 return <div className="space-y-3 p-4">
  <header className="space-y-2 rounded-2xl border border-teal-100 bg-white px-5 py-3 shadow-sm">
   <div className="flex flex-wrap items-center gap-3">
    <div className="min-w-0"><h1 className="text-lg font-extrabold text-slate-900">{title}</h1>
     <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><p className="text-xs text-slate-600">{annualOnly?'ข้อมูลย้อนหลังแบบรายปี':historical?'ข้อมูลย้อนหลังจากรายงานต้นทาง':'ข้อมูลที่อนุมัติแล้ว'} · อัตรา{unit}</p>{pressure&&<ReportStatusLegend statuses={['pending','missing']}/>}</div></div>
    <div className="flex flex-1 justify-center">
     {pressure?<div role="group" aria-label="ตัวหารแผลกดทับ" className="flex rounded-lg border border-teal-200 p-0.5 text-xs">
      {[false,true].map(value=><button key={String(value)} type="button" aria-pressed={risk===value} onClick={()=>setRisk(value)}
       className="whitespace-nowrap rounded-md px-2.5 py-1 font-semibold text-teal-800 aria-pressed:bg-teal-700 aria-pressed:text-white">
       {value?'วันนอนกลุ่มเสี่ยง':'วันนอนทั้งหมด'}
      </button>)}
     </div>:<ReportStatusLegend statuses={['pending','missing']}/>}
    </div>
    <label className="flex shrink-0 items-center gap-2 text-sm font-semibold text-slate-600">ปีงบประมาณ<select value={year} onChange={event=>setYear(Number(event.target.value))} className="h-10 rounded-xl border border-teal-200 bg-teal-50 px-3 font-bold text-teal-900">
     {[2570,2569,2568,2567].map(value=><option key={value}>{value}</option>)}
    </select></label>
   </div>
   <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-2 text-xs">
    <ReportViewTabs view={view} onChange={setView}/>
    <div className="flex flex-1 justify-center">
     {!pressure&&<div role="group" aria-label="ระดับความรุนแรง" className="flex rounded-lg border border-teal-200 p-0.5">
      {[false,true].map(value=><button key={String(value)} type="button" aria-pressed={severeOnly===value} onClick={()=>setSevereOnly(value)}
       className="whitespace-nowrap rounded-md px-2.5 py-1 font-semibold text-teal-800 aria-pressed:bg-teal-700 aria-pressed:text-white">
       {value?'ระดับ E ขึ้นไป':'ทุกระดับ'}
      </button>)}
     </div>}
    </div>
    <div className="flex flex-wrap items-center gap-2">
     {canExport && <>{!annualOnly&&<label className="whitespace-nowrap font-semibold text-slate-700">เลือกเดือน <select value={exportMonth} onChange={event=>setExportMonth(Number(event.target.value))}
      className="h-8 rounded-lg border border-teal-200 bg-white px-2 font-normal">
      {months.map(month=><option key={month} value={month}>{new Intl.DateTimeFormat('th-TH',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,month-1,1)))}</option>)}
     </select></label>}
     <button type="button" onClick={download} aria-label={annualOnly?'Download CSV รายปี':'Download CSV รายเดือน'} disabled={!current?.items.length} className="h-8 rounded-lg bg-teal-700 px-3 font-semibold text-white hover:bg-teal-800 disabled:opacity-50">Download</button>
     {pressure&&<button type="button" onClick={()=>downloadPressureAnalysis(scopedCases,year,scope==='all'?'':scope==='icu'?'ใน ICU':'นอก ICU')} disabled={!scopedCases.length} title="รายกรณีพร้อมผลวิเคราะห์ส่วนที่ 1–5" className="h-8 whitespace-nowrap rounded-lg border border-teal-700 px-3 font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50">Download การวิเคราะห์</button>}</>}
    </div>
   </div>
  </header>
  {!current?<p role="status">กำลังโหลดข้อมูล…</p>:current.error?<p role="alert">{current.error}</p>:!current.items.length?<p>ไม่มีหน่วยงานในรายงานตามสิทธิ์ของบัญชี</p>:
  <ReportViewSwitch view={view} summary={<><ExecutiveSummary metric={pressure?'อัตราแผลกดทับ':severeOnly?'อัตราพลัดตกหกล้ม ระดับ E ขึ้นไป':'อัตราพลัดตกหกล้ม'} unit={unit} good={pressure?v=>v<2:v=>v===0} goodLabel={pressure?'< 2':'0 (ไม่เกิดเหตุการณ์)'} lines={pressure?[2]:undefined} badness={v=>v}
   overall={execOverall} monthly={pressureCompare?(risk?pressureCompare.riskMonthly:pressureCompare.mainMonthly):execMonthly} chartControls={pressure?<div role="group" aria-label="กลุ่มหอผู้ป่วย" className="flex gap-1">{([['all','ทั้งหมด'],['icu','ใน ICU'],['nonicu','นอก ICU']] as [Scope,string][]).map(([k,l])=><button key={k} type="button" aria-pressed={scope===k} onClick={()=>setScope(k)} title={k==='icu'?icuNames.join(', '):k==='nonicu'?'รวม ICCU':undefined} className="rounded-lg border border-teal-200 px-2.5 py-1 text-xs font-semibold text-teal-800 aria-pressed:bg-teal-700 aria-pressed:text-white">{l}</button>)}</div>:undefined} chartMonthly={pressureCompare?.mainMonthly} compare={pressureCompare?{monthly:pressureCompare.riskMonthly,label:'วันนอนกลุ่มเสี่ยง',mainLabel:'วันนอนทั้งหมด'}:undefined} rows={execRows} pendingCount={execPending}
   note={annualOnly?'ปีนี้มีเฉพาะข้อมูลรายปี จึงไม่มีแนวโน้มรายเดือน':pressure?`${scope==='all'?'ทุกหอ':scope==='icu'?'เฉพาะใน ICU':'เฉพาะนอก ICU'} · หอ ICU: ${icuNames.join(', ')||'—'} · ICCU นับเป็นนอก ICU`:undefined}/>
   {pressure&&<PressureAnalysisSummary cases={scopedCases} year={year} scopeLabel={scope==='all'?undefined:scope==='icu'?'ใน ICU':'นอก ICU'}/>}
   <CaseIssueTable kind={kind} year={year} severeOnly={!pressure&&severeOnly} wardFilter={pressure&&scope!=='all'?(name:string)=>(scope==='icu')===isIcuWard(name):undefined} scopeLabel={pressure&&scope!=='all'?(scope==='icu'?'ใน ICU':'นอก ICU'):undefined}/></>}>
  <MonthlyTableViewport label={title}>
   <table className="w-full min-w-[780px] bg-white text-xs">
    <thead className="sticky top-0 z-10 bg-slate-50"><tr>
     <th scope="col" className="px-2 py-2 text-left">หน่วยงาน</th>
     {months.map(month=><ReportMonthHeading key={month} month={month}/>)}
     <th scope="col" className="bg-teal-50 px-2 py-2">รวมทั้งปี</th>
    </tr></thead>
    <tbody className="divide-y divide-slate-100">{current.items.map(row=><tr key={row.id}>
     <th scope="row" className="px-2 py-1.5 text-left">{row.name}</th>
     {[...row.months,annual(row)].map((month,index)=>{
      const value=rate(month);
      return <td key={index} className={`px-1 py-1.5 text-right tabular-nums ${index===12?'bg-teal-50 font-bold':''}`}>
       {value!==null?<ReportValue align="right" warning={month.pending&&<ReportStatusIcon status="pending"/>}>
        <span tabIndex={0} title={cellTip(row,index,month)} className="cursor-help">{value}</span>
       </ReportValue>:<ReportStatusIcon status={month.pending?'pending':'missing'}/>}
       {(value!==null||month.cases!==null)&&<span className="block whitespace-nowrap text-[10px] font-normal text-slate-500"
        aria-label="จำนวนเหตุการณ์ / วันนอน">{month.cases??'—'}/{(risk?month.riskDays:month.days)??'—'}</span>}
      </td>;
     })}
    </tr>)}</tbody>
   </table>
  </MonthlyTableViewport>
  </ReportViewSwitch>}
 </div>;
}
