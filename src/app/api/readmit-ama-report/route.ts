import {monthlyNpRoster} from '@/lib/monthlyNpRoster';
import {NextRequest,NextResponse} from 'next/server';
import {db,currentUser,fail,unexpected,patientDetailScope,maskPatient} from '@/lib/audits/chartServer';
import {fiscalRange} from '@/lib/readmitAmaReport';
import {readmitAttributor} from '@/lib/readmitAttribution';
export const runtime='nodejs';export const dynamic='force-dynamic';

// Re-admit and AMA cases (approved + pending) and monthly summaries for one fiscal year,
// for every unit in the roster; HN/AN outside the user's own scope are masked.
export async function GET(request:NextRequest){try{
 const year=Number(request.nextUrl.searchParams.get('fiscal_year')||2570);if(!Number.isInteger(year)||year<2560||year>2600)return fail('ปีงบประมาณไม่ถูกต้อง');
 // อ่านผู้ใช้ roster และหน่วยงานพร้อมกัน (ลดการรอเป็นทอด)
 const [user,roster,{data:departments,error}]=await Promise.all([currentUser(),monthlyNpRoster(),db().from('departments').select('id,Department,group').order('id')]);
 if(!user)return fail('กรุณาเข้าสู่ระบบ',401);if(error)return unexpected(error);
 const allowed=(departments||[]).filter(d=>roster.has(String(d.id))) as Record<string,any>[],scope=await patientDetailScope(user);
 const ids=allowed.map(d=>Number(d.id));if(!ids.length)return NextResponse.json({fiscal_year:year,departments:[],readmit:[],ama:[],readmitSummaries:[],amaSummaries:[]},{headers:{'Cache-Control':'no-store'}});
 const {from,to}=fiscalRange(year),calendarYears=[year-1,year];
 async function all(table:string,columns:string,apply:(q:any)=>any,byStatus=true,byDept=true){const rows:Record<string,any>[]=[];for(let offset=0;;offset+=1000){let q=db().from(table).select(columns);if(byDept)q=q.in('department_id',ids);if(byStatus)q=q.in('status',['approved','pending']);const {data,error}=await apply(q).order('id').range(offset,offset+999);if(error)throw error;rows.push(...(data||[]));if((data||[]).length<1000)break;}return rows;}
 const [readmit,ama,readmitSummaries,amaSummaries]=await Promise.all([
  all('readmit_incident_records','id,department_id,status,hn,an,admit_date,admit_diagnosis,previous_discharge_date,discharge_ward,cause_patient,cause_discharge_planning,cause_disease_condition',q=>q.gte('admit_date',from).lt('admit_date',to),true,false),
  all('ama_incident_records','id,department_id,status,hn,an,incident_date,ama_reason,treatment_right',q=>q.gte('incident_date',from).lt('incident_date',to)),
  // Summaries: '*' so older rows without a status column value still load (treated as approved).
  all('readmit_monthly_summary','*',q=>q.in('fiscal_year',calendarYears),false),
  all('ama_monthly_summary','*',q=>q.in('fiscal_year',calendarYears),false),
 ]);
 const attribute=readmitAttributor(departments||[]),names=new Map((departments||[]).map(d=>[String(d.id),String(d.Department)])),idSet=new Set(ids);
 return NextResponse.json({fiscal_year:year,departments:allowed.map(d=>({id:d.id,name:d.Department})),
  // Re-admit นับให้หน่วยงานที่จำหน่ายครั้งก่อน • HN/AN แสดงได้ถ้าผู้ใช้มีสิทธิ์หน่วยงานที่รับกลับหรือหน่วยงานที่จำหน่าย
  readmit:readmit.map(r=>{const a=attribute(r),name=(id:unknown)=>names.get(String(id))||'หน่วยงาน '+id,row={id:r.id,department_id:a.department_id,admit_department_id:Number(r.department_id),status:r.status,date:r.admit_date,causes:{patient:r.cause_patient||'',planning:r.cause_discharge_planning||'',disease:r.cause_disease_condition||''},hn:r.hn,an:r.an,detail:r.admit_diagnosis||'',extra:[r.previous_discharge_date&&'จำหน่ายครั้งก่อน '+r.previous_discharge_date,r.discharge_ward&&'จาก '+r.discharge_ward,a.department_id!==Number(r.department_id)&&'รับกลับที่ '+name(r.department_id),!a.matched&&r.discharge_ward&&'(ไม่พบหน่วยงานจำหน่ายเดิมในระบบ นับให้หน่วยงานที่รับกลับ)'].filter(Boolean).join(' • ')};return scope&&scope.has(Number(r.department_id))?row:maskPatient(row,scope);}).filter(r=>idSet.has(Number(r.department_id))),
  ama:ama.map(r=>maskPatient({id:r.id,department_id:r.department_id,status:r.status,date:r.incident_date,hn:r.hn,an:r.an,detail:r.ama_reason||'',extra:r.treatment_right||''},scope)),
  readmitSummaries:readmitSummaries.map(s=>({department_id:s.department_id,fiscal_year:s.fiscal_year,month:s.month,status:s.status||'approved',denominator:s.prev_month_discharges})),
  amaSummaries:amaSummaries.map(s=>({department_id:s.department_id,fiscal_year:s.fiscal_year,month:s.month,status:s.status||'approved',denominator:s.total_discharges})),
 },{headers:{'Cache-Control':'no-store'}});
}catch(e){return unexpected(e);}}
