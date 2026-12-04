import {NextRequest,NextResponse} from 'next/server';
import {db,currentUser,fail,unexpected,patientDetailScope,maskPatient,PRESSURE_SORE_ALL} from '@/lib/audits/chartServer';
import {isInspectionWard,normalizeWard} from '@/lib/inspectionWards';
import {monthlyNpRoster} from '@/lib/monthlyNpRoster';
import {readmitAttributor} from '@/lib/readmitAttribution';
import {analyzeCase,type Analysis} from '@/lib/pressureSoreAnalysis';

/** สรุปผลวิเคราะห์เคสแผลกดทับ (ส่วนที่ 1–5) จาก case_review (dashboard) หรือ analysis.answers (VNDR) */
function pressureReview(r:Record<string,any>){
 const raw=(r.case_review&&typeof r.case_review==='object'?r.case_review:r.analysis?.answers&&typeof r.analysis.answers==='object'?r.analysis.answers:null) as Record<string,unknown>|null;
 if(!raw)return null;
 const a:Analysis=Object.fromEntries(Object.entries(raw).filter(([,v])=>v!=null&&typeof v!=='object').map(([k,v])=>[k,String(v)]));
 const {gaps,factors,suggestion}=analyzeCase(a);
 const conclusion=String(raw.conclusion??raw.avoidability??'')||suggestion;
 return {conclusion,gaps,factors,main_gap:String(raw.main_gap??raw.care_gap??''),risk:a.admission_braden_level||'',stage:String(raw.stage??''),sites:Array.isArray(raw.wound_sites)?raw.wound_sites.map(String):String(raw.positions??'').split('|').filter(Boolean)};
}

export const runtime='nodejs';
export const dynamic='force-dynamic';

type Kind='fall'|'pressure'|'readmit'|'ama';
const CONFIG:Record<Kind,{table:string;date:string;columns:string}>={
 fall:{table:'fall_incident_records',date:'incident_date',columns:'incident_date,hn,an,shift,severity,description,cause_patient,cause_personnel,cause_environment,cause_system,review_and_solution'},
 pressure:{table:'pressure_sore_incident_records',date:'wound_found_date',columns:'wound_found_date,hn,an,diagnosis,age,admission_bs,found_bs,wound_site,wound_level,discharge_status,wound_outcome,case_review,analysis'},
 ama:{table:'ama_incident_records',date:'incident_date',columns:'incident_date,hn,an,treatment_right,ama_reason'},
 readmit:{table:'readmit_incident_records',date:'admit_date',columns:'admit_date,hn,an,age,age_text,admit_diagnosis,previous_discharge_date,discharge_ward,discharge_diagnosis,cause_patient,cause_discharge_planning,cause_disease_condition'},
};

// รายกรณี (อนุมัติแล้ว + รออนุมัติ) สำหรับตารางสรุปประเด็นในบทสรุปผู้บริหาร
// ทุกหน่วยงานในชุดเดียวกับรายงานรายเดือน · HN/AN นอกขอบเขตสิทธิ์ของผู้ใช้จะถูกซ่อน
export async function GET(request:NextRequest){
 try{
  const user=await currentUser();
  if(!user)return fail('กรุณาเข้าสู่ระบบ',401);
  const kind=request.nextUrl.searchParams.get('kind') as Kind;
  const fiscalYear=Number(request.nextUrl.searchParams.get('year'));
  if(!Object.hasOwn(CONFIG,kind??'')||!Number.isInteger(fiscalYear)||fiscalYear<2560||fiscalYear>2642)return fail('รายงานหรือปีงบประมาณไม่ถูกต้อง');
  const year=fiscalYear-543,start=`${year-1}-10-01`,end=`${year}-10-01`;
  const client=db();
  const {data:departments,error}=await client.from('departments').select('id,Department').order('id');
  if(error)throw error;
  const roster=kind==='readmit'||kind==='ama'?await monthlyNpRoster():null;
  const candidates=(departments??[]).filter(d=>{
   if(roster)return roster.has(String(d.id));
   const name=d.Department??'';
   if(!isInspectionWard(name))return false;
   return kind!=='pressure'||normalizeWard(name)!=='ห้องคลอด';
  });
  const allowed=candidates as {id:number;Department:string}[];
  // ผู้รับผิดชอบงานแผลกดทับทุกหน่วยงาน เห็นรายละเอียดผู้ป่วยแผลกดทับได้ทุกหน่วยงาน
  const scope=kind==='pressure'&&user.permissions.includes(PRESSURE_SORE_ALL)?null:await patientDetailScope(user);
  const names=new Map(allowed.map(d=>[String(d.id),d.Department]));
  if(!allowed.length)return NextResponse.json({items:[]},{headers:{'Cache-Control':'private, no-store'}});
  const cfg=CONFIG[kind];
  const rows:Record<string,any>[]=[];
  for(let offset=0;;offset+=1000){
   // Re-admit: อ่านทุกหน่วยงาน แล้วนับให้หน่วยงานที่จำหน่ายครั้งก่อน (กรองหน่วยงานด้านล่าง)
   const base=(columns:string)=>{const q=client.from(cfg.table).select('id,department_id,status,'+columns);return kind==='readmit'?q:q.in('department_id',allowed.map(d=>d.id));};
   const read=(columns:string)=>base(columns).in('status',['approved','pending'])
    .gte(cfg.date,start).lt(cfg.date,end).order(cfg.date).order('id').range(offset,offset+999).returns<Record<string,any>[]>();
   let columns=cfg.columns,{data,error:readError}=await read(columns);
   // คอลัมน์ที่อาจยังไม่ได้รัน SQL (age_text, case_review, analysis): ตัดออกแล้วอ่านใหม่
   for(let i=0;i<3&&readError;i++){const missing=['age_text','case_review','analysis'].find(c=>new RegExp(`\\b${c}\\b`).test(String(readError!.message))&&columns.includes(','+c));if(!missing)break;columns=columns.replace(','+missing,'');({data,error:readError}=await read(columns));}
   if(readError)throw readError;
   rows.push(...(data??[]));
   if((data?.length??0)<1000)break;
  }
  const attribute=kind==='readmit'?readmitAttributor(departments??[]):null;
  const items=rows.flatMap(r=>{
   if(kind==='pressure'){const {case_review:_c,analysis:_a,...rest}=r;return [maskPatient({...rest,review:pressureReview(r),date:r[cfg.date],department:names.get(String(r.department_id))??`หน่วยงาน ${r.department_id}`},scope)];}
   if(!attribute)return [maskPatient({...r,date:r[cfg.date],department:names.get(String(r.department_id))??`หน่วยงาน ${r.department_id}`},scope)];
   const dept=attribute(r).department_id;if(!names.has(String(dept)))return [];
   const row={...r,admit_department_id:r.department_id,department_id:dept,date:r[cfg.date],department:names.get(String(dept))!};
   return [scope&&scope.has(Number(r.department_id))?row:maskPatient(row,scope)];
  });
  return NextResponse.json({items},{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return unexpected(error);}
}
