'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import PressureSoreMonthlyForm from '@/components/PressureSoreMonthlyForm';
import {emptyPressureSore,validatePressureSore,type PressureSoreValues} from '@/lib/pressureSore';
import {ANALYSIS_SECTIONS,AVOIDABILITY,WOUND_POSITIONS,WOUND_STAGES,analyzeCase,cleanAnalysis,riskFromBraden,RISK_LEVELS,DETAIL_OF,DETAIL_LABEL,LAB_KEYS,subTitle,woundSite,type Analysis,type FieldDef} from '@/lib/pressureSoreAnalysis';
type Department={id:number;Department:string};
const inputCls='mt-0.5 block h-8 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-emerald-600';
const card='rounded-xl border border-slate-200 bg-white px-4 py-3';
const heading='mb-2 text-sm font-bold text-teal-800';
function Chips({options,value,onChange,disabled,multi,nowrap}:{options:readonly string[];value:string;onChange:(v:string)=>void;disabled?:boolean;multi?:boolean;nowrap?:boolean}){
 const picked=multi?value.split('|').filter(Boolean):[value];
 return <div className={`flex gap-1.5 ${nowrap?'flex-nowrap':'mt-0.5 flex-wrap'}`}>{options.map(o=>{const on=picked.includes(o);return <button key={o} type="button" disabled={disabled} aria-pressed={on}
  onClick={()=>onChange(multi?(on?picked.filter(x=>x!==o):[...picked,o]).join('|'):on?'':o)}
  className={`rounded-lg border px-2.5 py-1 text-sm font-semibold ${on?'border-teal-700 bg-teal-700 text-white':'border-slate-300 bg-white text-slate-700 hover:border-teal-600'}`}>{o}</button>;})}</div>;
}
const Label=({text,required,children}:{text:string;required?:boolean;children:React.ReactNode})=><div className="text-sm font-semibold leading-6 text-slate-700">{text}{required&&<span className="ml-1 text-red-500">*</span>}{children}</div>;
// คำถามยาวแบบเลือกตอบ: คำถามซ้าย ปุ่มขวา เต็มแถว (กระชับ)
const Row=({text,required,no,narrow,children}:{text:string;required?:boolean;no?:number;narrow?:boolean;children:React.ReactNode})=><div className={`col-span-full grid grid-cols-1 items-center gap-x-4 gap-y-1 border-b border-dashed border-slate-200 py-1 text-sm text-slate-700 ${narrow?'sm:grid-cols-[11.5rem_1fr]':'sm:grid-cols-[27rem_1fr]'}`}><span className="min-w-0">{no?`${no}. `:''}{text}{required&&<span className="ml-1 text-red-500">*</span>}</span><div className="flex flex-wrap items-center gap-x-3 gap-y-1 [&>div]:mt-0">{children}</div></div>;
const isLong=(label:string)=>label.length>24;
export default function PressureSoreModal({isOpen,onClose,departmentId,departmentName,onSuccess,optionalAnalysis=false,complete=null}:{isOpen:boolean;onClose:()=>void;departmentId:string|number;departmentName?:string;onSuccess?:()=>void;
 /** ฝ่ายการบันทึกให้: ส่วนวิเคราะห์ไม่บังคับ (ยังต้องมีตำแหน่งและระดับแผล) */optionalAnalysis?:boolean;
 /** เติมผลวิเคราะห์ของรายการที่รออนุมัติ: ข้อมูลผู้ป่วยแก้ไม่ได้ */complete?:{id:string|number;values:PressureSoreValues;analysis:Analysis}|null}){
 const [values,setValues]=useState<PressureSoreValues>({...emptyPressureSore}),[analysis,setAnalysis]=useState<Analysis>({}),[departments,setDepartments]=useState<Department[]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false);
 const [mode,setMode]=useState<'incident'|'monthly'>('incident');
 const [touched,setTouched]=useState<{risk:boolean;avoid:boolean;gap:boolean}>({risk:false,avoid:false,gap:false});
 const root=useRef<HTMLDivElement>(null),saving=useRef(false);
 useEffect(()=>setReady(true),[]);
 const locked=!!complete;
 useEffect(()=>{if(!isOpen||!complete)return;setMode('incident');setValues({...emptyPressureSore,...complete.values});setAnalysis({...complete.analysis});setTouched({risk:!!complete.analysis.admission_braden_level,avoid:!!complete.analysis.avoidability,gap:!!complete.analysis.care_gap});setMessage('');},[isOpen,complete]);
 useEffect(()=>{if(!isOpen)return;const previous=document.body.style.overflow;document.body.style.overflow='hidden';const controller=new AbortController();
 fetch(`/api/pressure-sores?options=departments&department_id=${encodeURIComponent(String(departmentId))}`,{cache:'no-store',signal:controller.signal}).then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||'โหลดหน่วยงานไม่สำเร็จ');setDepartments(body.items||[]);}).catch(error=>{if(error.name!=='AbortError')setMessage(error.message);});
 return()=>{document.body.style.overflow=previous;controller.abort();};},[isOpen,departmentId]);
 // ค่าแนะนำอัตโนมัติ: ระดับความเสี่ยงจาก Braden แรกรับ และสรุปส่วนที่ 5 จากส่วนอื่น (แก้เองได้)
 const risk=touched.risk?analysis.admission_braden_level||'':riskFromBraden(values.admission_bs);
 const merged:Analysis={...analysis,admission_braden_level:risk};
 const auto=analyzeCase(merged);
 const avoid=touched.avoid?analysis.avoidability||'':auto.suggestion;
 const gapText=touched.gap?analysis.care_gap||'':avoid===AVOIDABILITY[0]?auto.gaps.join('\n'):'';
 const change=(key:keyof PressureSoreValues,value:string)=>setValues(previous=>({...previous,[key]:value,...(key==='discharge_status'&&value!=='ย้าย'?{transfer_department_id:''}:{})}));
 const setA=(key:string,value:string)=>setAnalysis(a=>({...a,[key]:value}));
 const daysFromAdmit=values.admitted_date&&values.wound_found_date?Math.round((Date.parse(values.wound_found_date)-Date.parse(values.admitted_date))/86400000):null;
 async function save(){if(saving.current)return;setMessage('');
  const stage=WOUND_STAGES.find(([label])=>label===analysis.stage);
  const full:Analysis={...merged,avoidability:avoid,care_gap:gapText};
  let cleaned=cleanAnalysis(full),partial=false;
  if('error' in cleaned&&optionalAnalysis&&!complete){const loose=cleanAnalysis(full,{partial:true});if(!('error' in loose)){cleaned=loose;partial=true;}}
  if('error' in cleaned){setMessage(cleaned.error);return;}
  if(complete){saving.current=true;setBusy(true);
   try{const response=await fetch(`/api/pressure-sores/${encodeURIComponent(String(complete.id))}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({analysis:cleaned.analysis})});const body=await response.json().catch(()=>null);if(!response.ok)throw new Error(body?.error||`HTTP ${response.status}`);
   window.dispatchEvent(new Event('pressure-sore-updated'));onSuccess?.();onClose();}catch(e){setMessage(e instanceof Error?e.message:'บันทึกไม่สำเร็จ');}finally{saving.current=false;setBusy(false);}return;}
  const payload={...values,wound_site:woundSite(cleaned.analysis),wound_level:stage?.[1]||''};
  const issue=validatePressureSore(payload);if(issue){setMessage(issue.message);root.current?.querySelector(`[data-pressure-field="${issue.field}"]`)?.scrollIntoView({block:'center'});return;}
  saving.current=true;setBusy(true);
  try{const response=await fetch('/api/pressure-sores',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,analysis:cleaned.analysis,analysis_partial:partial,department_id:Number(departmentId)})});const body=await response.json().catch(()=>null);if(!response.ok)throw new Error(body?.error||`HTTP ${response.status}`);
  window.dispatchEvent(new Event('pressure-sore-updated'));onSuccess?.();
  // หลายแผล: บันทึกแผลละ 1 รายการ • แผลถัดไปคงข้อมูลส่วนที่ 1, 3, 4 ไว้ กรอกเฉพาะส่วนที่ 2 และสรุปใหม่
  if(window.confirm((partial?'บันทึกแผลนี้สำเร็จ — รอหน่วยงานเติมผลวิเคราะห์ก่อนอนุมัติ':'บันทึกแผลนี้สำเร็จ — รออนุมัติ')+'\n\nผู้ป่วยรายนี้มีแผลอื่นอีกหรือไม่?\nกด OK เพื่อบันทึกแผลถัดไป (คงข้อมูลส่วนที่ 1, 3, 4 ไว้)')){
   setValues(v=>({...v,wound_found_date:'',found_bs:'',wound_outcome:''}));
   setAnalysis(a=>{const n={...a};['positions','stage','found_time','wound_site_other','width','length','depth','wound_bed','avoidability','care_gap'].forEach(k=>delete n[k]);return n;});
   setTouched(t=>({...t,avoid:false,gap:false}));root.current?.querySelector('main')?.scrollTo({top:0});return;}
  setValues({...emptyPressureSore});setAnalysis({});setTouched({risk:false,avoid:false,gap:false});onClose();
  }catch(e){setMessage(e instanceof Error?e.message:'เชื่อมต่อไม่สำเร็จ กรุณาตรวจสอบรายการก่อนบันทึกซ้ำ');}finally{saving.current=false;setBusy(false);}}
 if(!ready||!isOpen)return null;
 const core=(key:keyof PressureSoreValues,label:string,type:'text'|'number'|'date'='text')=><Label key={key} text={label} required><input data-pressure-field={key} type={type} min={type==='number'?0:undefined} value={values[key]} disabled={busy||locked} maxLength={500} onChange={e=>change(key,e.target.value)} className={inputCls}/></Label>;
 const coreChips=(key:keyof PressureSoreValues,label:string,options:readonly string[],required=true,row=false)=>{const c=<Chips options={options} value={values[key]} disabled={busy||locked} onChange={v=>change(key,v)}/>;return row?<div key={key} data-pressure-field={key} className="contents"><Row text={label} required={required}>{c}</Row></div>:<div key={key} data-pressure-field={key}><Label text={label} required={required}>{c}</Label></div>;};
 const field=(f:FieldDef)=>{if(f.when&&!f.when(merged))return null;
  if(f.key==='admission_braden_level')return <Label key={f.key} text={f.label}><Chips options={f.options!} value={risk} disabled={busy} onChange={v=>{setTouched(t=>({...t,risk:true}));setA('admission_braden_level',v);}}/></Label>;
  if(f.type==='choice'){const c=<Chips options={f.options!} value={analysis[f.key]||''} disabled={busy} onChange={v=>setA(f.key,v)}/>;return isLong(f.label)?<Row key={f.key} text={f.label} required={f.required}>{c}</Row>:<Label key={f.key} text={f.label} required={f.required}>{c}</Label>;}
  return <Label key={f.key} text={f.label}><input type={f.type==='number'?'number':f.type} step={f.type==='number'?'any':undefined} min={f.type==='number'?0:undefined} value={analysis[f.key]||''} maxLength={500} disabled={busy} onChange={e=>setA(f.key,e.target.value)} className={inputCls}/></Label>;};
 const grid='grid gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-4';
 const byKey=(sec:{fields:FieldDef[]},k:string)=>field(sec.fields.find(f=>f.key===k)!);
 const detailKeys=new Set(Object.values(DETAIL_OF).flat());
 const allFields=new Map(ANALYSIS_SECTIONS.flatMap(sec=>sec.fields).map(f=>[f.key,f]));
 const smallInput=(key:string)=>{const f=allFields.get(key)!;return <input key={key} aria-label={f.label} placeholder={f.label} type={f.type==='number'?'number':f.type==='date'?'date':'text'} step={f.type==='number'?'any':undefined} min={f.type==='number'?0:undefined} value={analysis[key]||''} maxLength={500} disabled={busy} onChange={e=>setA(key,e.target.value)} className="h-8 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-sm"/>;};
 // ส่วนที่ 3–4 จัดเป็นข้อ: ข้อคำถาม | ตัวเลือก | ระบุ
 const itemTable=(sec:{fields:FieldDef[]})=>{let n=0;return <table className="w-full table-fixed border-collapse text-sm"><colgroup><col/><col className="w-[14.75rem]"/><col className="w-[16rem]"/></colgroup><tbody>{sec.fields.filter(f=>!detailKeys.has(f.key)&&!LAB_KEYS.slice(1).includes(f.key)).map(f=>{n++;
  if(f.key==='albumin')return <tr key="labs" className="border border-slate-200"><td className="px-2 py-1 align-middle">{n}. ผลตรวจทางห้องปฏิบัติการ</td><td colSpan={2} className="px-2 py-1"><div className="grid grid-cols-3 gap-2">{LAB_KEYS.map(smallInput)}</div></td></tr>;
  return <tr key={f.key} className="border border-slate-200"><td className="px-2 py-1 align-middle">{n}. {f.label}{f.required&&<span className="ml-1 text-red-500">*</span>}</td><td className="whitespace-nowrap px-2 py-1">{f.type==='choice'?<Chips nowrap options={f.options!} value={analysis[f.key]||''} disabled={busy} onChange={v=>setA(f.key,v)}/>:smallInput(f.key)}</td><td className="px-2 py-1"><div className="flex flex-wrap items-center gap-x-2 gap-y-1">{(DETAIL_OF[f.key]||[]).map(k=>{const d=allFields.get(k)!;return d.type==='choice'?<div key={k} className="flex flex-wrap items-center gap-1"><span className="text-xs text-slate-500">{d.label}</span><Chips options={d.options!} value={analysis[k]||''} disabled={busy} onChange={v=>setA(k,v)}/></div>:<div key={k} className="flex min-w-[9rem] flex-1 items-center gap-1"><span className="shrink-0 text-xs text-slate-500">{DETAIL_LABEL[k]||'ระบุ'}</span>{smallInput(k)}</div>;})}</div></td></tr>;})}</tbody></table>;};
 const [s1,s2,...rest]=ANALYSIS_SECTIONS;
 return createPortal(<div ref={root} role="dialog" aria-modal="true" aria-label="บันทึก Pressure sore" className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-3">
 <div className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"><header className="flex shrink-0 items-center justify-between bg-teal-800 px-4 py-2 text-white"><div><h2 className="text-xl font-bold">{complete?'ลงผลวิเคราะห์ Pressure sore':'บันทึกข้อมูล Pressure sore'}</h2><p className="mt-1 text-sm text-teal-100">หน่วยงาน: {departmentName || '—'}</p></div><button type="button" disabled={busy} onClick={onClose} aria-label="ปิด" className="flex h-10 w-10 items-center justify-center rounded-lg text-3xl hover:bg-white/10 disabled:opacity-50">×</button></header>
 {!complete&&<nav aria-label="ส่วนของแบบบันทึก Pressure sore" className="flex shrink-0 flex-wrap gap-2 border-b border-slate-200 bg-slate-50 px-5 pt-2"><button type="button" aria-pressed={mode==='incident'} disabled={busy} onClick={()=>setMode('incident')} className={`flex-1 rounded-t-xl border px-4 py-2 text-sm font-bold ${mode==='incident'?'border-slate-200 bg-white text-teal-800 shadow-sm':'border-transparent text-slate-500 hover:text-teal-800'}`}>บันทึกรายผู้ป่วย / วิเคราะห์ผู้ป่วยที่เกิดแผลกดทับ (บันทึกทุกครั้งที่พบแผลใหม่/แผลเดิมแย่ลง)</button><button type="button" aria-pressed={mode==='monthly'} disabled={busy} onClick={()=>setMode('monthly')} className={`flex-1 rounded-t-xl border px-4 py-2 text-sm font-bold ${mode==='monthly'?'border-slate-200 bg-white text-teal-800 shadow-sm':'border-transparent text-slate-500 hover:text-teal-800'}`}>สรุปรายเดือน (บันทึกเดือนละ 1 ครั้ง)</button></nav>}
 {mode==='monthly'?<main className="min-h-0 flex-1 overflow-y-auto p-4"><PressureSoreMonthlyForm departmentId={departmentId} onClose={onClose} onSuccess={onSuccess}/></main>:<><main className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
  {optionalAnalysis&&!complete&&<p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">ส่วนที่ 1–2 (ข้อมูลผู้ป่วย ตำแหน่งและระดับแผล) ต้องกรอก • ส่วนที่ 3–5 วิเคราะห์ไม่บังคับ หน่วยงานเข้าไปเติมต่อได้ • อนุมัติได้เมื่อลงผลวิเคราะห์ครบ</p>}
  {complete&&<p className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm text-teal-900">เติมผลวิเคราะห์ส่วนที่ 2–5 ให้ครบ • ข้อมูลผู้ป่วยแก้ได้ที่ปุ่ม "แก้ไขรายการนี้"</p>}
  <section className={card}><h3 className={heading}>{s1.title}</h3><div className={grid}>
   {core('hn','HN')}{core('an','AN')}{coreChips('sex','เพศ',['ชาย','หญิง','อื่นๆ/ไม่ระบุ'])}{core('age','อายุ (ปี)','number')}
   <div className="col-span-full">{core('diagnosis','โรค / การวินิจฉัย')}</div>
   <div className="col-span-full grid gap-x-3 gap-y-2 sm:grid-cols-[10.5rem_8.5rem_auto_minmax(10rem,1fr)]">{core('admitted_date','วันที่รับไว้ในโรงพยาบาล','date')}{byKey(s1,'admit_time')}{byKey(s1,'admit_source')}{byKey(s1,'admit_source_other')}</div>
   <Row no={1} text="ตรวจและบันทึกสภาพผิวหนังทั่วร่างกายภายใน 24 ชม.หลังแรกรับ" required><Chips options={['มี','ไม่มี']} value={analysis.skin_check_24h||''} disabled={busy} onChange={v=>setA('skin_check_24h',v)}/></Row>
   <div data-pressure-field="admission_pressure_sore" className="contents"><Row no={2} text="แผลกดทับแรกรับ" required><Chips options={['มี','ไม่มี']} value={values.admission_pressure_sore} disabled={busy} onChange={v=>change('admission_pressure_sore',v)}/></Row></div>
   <Row no={3} text="แผลกดทับนี้เกิดก่อนเข้ารับการรักษา หรือเกิดใหม่ในโรงพยาบาล" required><Chips options={['POA','HAPI']} value={analysis.poa_hapi||''} disabled={busy} onChange={v=>setA('poa_hapi',v)}/></Row>
   <div className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-sm text-slate-700"><span>Braden Scale แรกรับ (คะแนน)<span className="ml-1 text-red-500">*</span></span><input data-pressure-field="admission_bs" type="number" min={0} value={values.admission_bs} disabled={busy} onChange={e=>change('admission_bs',e.target.value)} className="h-8 w-20 rounded-lg border border-slate-300 bg-white px-2 text-sm"/><span className="ml-4">ระดับความเสี่ยง (จาก Braden แรกรับ)</span><Chips options={RISK_LEVELS} value={risk} disabled={busy} onChange={v=>{setTouched(t=>({...t,risk:true}));setA('admission_braden_level',v);}}/></div>
  </div></section>
  <section className={card}><h3 className={heading}>{s2.title}</h3><p className="-mt-1 mb-2 text-xs text-slate-500">1 รายการ = 1 แผล • ผู้ป่วยมีหลายแผล ให้บันทึกแยกแผลละ 1 รายการ (แต่ละแผลมีระดับ วันที่พบ และผลวิเคราะห์ของตัวเอง)</p><div className={grid}>
   <div className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-sm text-slate-700"><span>วันที่พบแผลครั้งแรก<span className="ml-1 text-red-500">*</span></span><input data-pressure-field="wound_found_date" type="date" value={values.wound_found_date} disabled={busy} onChange={e=>change('wound_found_date',e.target.value)} className="h-8 w-40 rounded-lg border border-slate-300 bg-white px-2 text-sm"/><span className="ml-3">Braden วันที่พบแผล (คะแนน)<span className="ml-1 text-red-500">*</span></span><input data-pressure-field="found_bs" type="number" min={0} value={values.found_bs} disabled={busy} onChange={e=>change('found_bs',e.target.value)} className="h-8 w-20 rounded-lg border border-slate-300 bg-white px-2 text-sm"/><span className="ml-3">ห่างจากวันแรกรับ</span><input readOnly value={daysFromAdmit===null||daysFromAdmit<0?'':daysFromAdmit} className="h-8 w-16 rounded-lg border border-slate-300 bg-slate-100 px-2 text-sm"/><span>วัน</span></div>

   <Row narrow text="ตำแหน่งที่เกิดแผล" required><Chips multi options={WOUND_POSITIONS} value={analysis.positions||''} disabled={busy} onChange={v=>setA('positions',v)}/></Row>
   {byKey(s2,'wound_site_other')}
   <Row narrow text="ระดับความรุนแรงแรกพบ" required><Chips options={WOUND_STAGES.map(([l])=>l)} value={analysis.stage||''} disabled={busy} onChange={v=>setA('stage',v)}/></Row>
   <div className="col-span-full grid grid-cols-3 gap-x-3 gap-y-2 sm:grid-cols-[7rem_7rem_7rem_1fr]">{byKey(s2,'width')}{byKey(s2,'length')}{byKey(s2,'depth')}<div className="col-span-3 sm:col-span-1">{byKey(s2,'wound_bed')}</div></div>
   <div data-pressure-field="wound_outcome" className="contents"><Row narrow text="ผลของแผลกดทับ" required><Chips options={['หาย','ไม่หาย']} value={values.wound_outcome} disabled={busy} onChange={v=>change('wound_outcome',v)}/><span className="ml-4">สถานะการจำหน่าย</span><Chips options={['ยังไม่จำหน่าย','จำหน่าย','ย้าย']} value={values.discharge_status||'ยังไม่จำหน่าย'} disabled={busy} onChange={v=>change('discharge_status',v==='ยังไม่จำหน่าย'?'':v)}/></Row></div>

   {values.discharge_status==='ย้าย'&&<div className="sm:col-span-2"><Label text="หน่วยงานที่รับย้าย" required><select data-pressure-field="transfer_department_id" value={values.transfer_department_id} onChange={e=>change('transfer_department_id',e.target.value)} disabled={busy} className={inputCls}><option value="">— เลือก —</option>{departments.map(d=><option key={d.id} value={d.id}>{d.Department}</option>)}</select></Label></div>}
  </div></section>
  <section className={card}><h3 className={heading}>ส่วนที่ 3: ทบทวนการดูแลย้อนหลัง 72 ชม.ก่อนพบแผล</h3>{rest.slice(0,3).map(sec=><div key={sec.title} className="mb-2 last:mb-0"><h4 className="mb-1 text-sm font-semibold text-slate-700">{subTitle(sec.title)}</h4>{itemTable(sec)}</div>)}</section>
  {rest[3]&&<section className={card}><h3 className={heading}>{rest[3].title}</h3>{itemTable(rest[3])}</section>}
  <section className={card+' border-teal-300'}><h3 className={heading}>ส่วนที่ 5: บทสรุปผลการทบทวนเคส (Case Conclusion)</h3>
   <div className="rounded-xl bg-teal-50 p-3 text-sm text-slate-700"><p className="font-bold text-teal-900">ผลวิเคราะห์อัตโนมัติจากส่วนที่ 1–4{auto.suggestion?` → แนะนำ: ${auto.suggestion}`:' (ตอบส่วนที่ 3–4 อย่างน้อย 4 ข้อเพื่อสรุป)'}</p>
    {merged.poa_hapi==='POA'&&<p className="mt-1 text-amber-800">แผลเกิดก่อนเข้ารับการรักษา (POA)</p>}
    <p className="mt-2 font-semibold">ช่องว่างในการดูแล ({auto.gaps.length})</p>{auto.gaps.length?<ul className="list-disc pl-5 text-rose-700">{auto.gaps.map(g=><li key={g}>{g}</li>)}</ul>:<p className="text-slate-500">ไม่พบ</p>}
    <p className="mt-2 font-semibold">ปัจจัยด้านผู้ป่วยที่ควบคุมได้ยาก ({auto.factors.length})</p>{auto.factors.length?<ul className="list-disc pl-5 text-slate-600">{auto.factors.map(g=><li key={g}>{g}</li>)}</ul>:<p className="text-slate-500">ไม่พบ</p>}</div>
   <div className="mt-3"><Label text="สรุปประเภทของแผลกดทับเคสนี้" required><Chips options={AVOIDABILITY} value={avoid} disabled={busy} onChange={v=>{setTouched(t=>({...t,avoid:true}));setA('avoidability',v);}}/></Label>
    {touched.avoid&&<button type="button" className="mt-1 text-xs text-teal-700 underline" onClick={()=>setTouched(t=>({...t,avoid:false}))}>ใช้ผลวิเคราะห์อัตโนมัติ</button>}</div>
   <label className="mt-3 block text-sm font-semibold text-slate-700">บันทึกเพิ่มเติม<textarea rows={2} maxLength={2000} value={analysis.note||''} disabled={busy} onChange={e=>setA('note',e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 p-2 text-sm"/></label>
   <label className="mt-3 block text-sm font-semibold text-slate-700">ช่องว่างหลักในกระบวนการดูแล (กรณีหลีกเลี่ยงได้)<textarea rows={3} maxLength={2000} value={gapText} disabled={busy} onChange={e=>{setTouched(t=>({...t,gap:true}));setA('care_gap',e.target.value);}} className="mt-1 block w-full rounded-lg border border-slate-300 p-2 text-sm"/></label>
  </section>
 </main>
 <footer className="shrink-0 border-t px-4 py-2"><p role="status" aria-live="polite" className="mb-2 text-sm text-red-700">{message}</p><div className="flex justify-end gap-3"><button type="button" disabled={busy} onClick={onClose} className="rounded-xl bg-slate-100 px-4 py-2">ปิด</button><button type="button" disabled={busy} onClick={()=>void save()} className="rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white disabled:opacity-50">{busy?'กำลังบันทึก…':'บันทึกข้อมูล — รออนุมัติ'}</button></div></footer></>}</div>
 </div>,document.body);
}
