import {currentUser,db,fail,validDate,type AuditUser} from '@/lib/audits/chartServer';
import {isInspectionWard} from '@/lib/inspectionWards';
export const dynamic='force-dynamic';
const columns='department_id,date,shift,carry_forward,new_admission,transfer_in,discharge,transfer_out,dead,surgery,sick_baby,high_flow,ventilator,score_5,score_4,nursing_count,staff_names,normal_labor,in_labor';
const erColumns='report_date,shift,total,admit,emergency,et_tube,ems_a,ems_b,dead,refer_in,refer_out,refer_back,command_count,er_doctors,er_nurses,refer_nurse,command_nurse,ems_staff,vc,ari,problems,inspector_name,inspector_position,inspector_signature,er_status';
const SHIFTS=['เวรเช้า','เวรบ่าย','เวรดึก'];
/** ข้อมูลเสริมใต้ชื่อหอ (เช่น จิตเวช 1, NIPPV 2): จับคอลัมน์ของ daily_staffing ตามชื่อ แสดงเมื่อมีค่ามากกว่า 0 */
const EXTRAS:{label:string;key:RegExp}[]=[
 {label:'จิตเวช',key:/psych|psy_|mental|จิตเวช/i},
 {label:'NIPPV',key:/nippv|^niv$|_niv$|bipap/i},
];
const COLUMN_SET=new Set(columns.split(','));
// หอผู้ป่วยจิตเวช (รติพัฒน์) ผู้ป่วยทั้งหอเป็นจิตเวชอยู่แล้ว: ไม่ต้องแสดง "จิตเวช n" ใต้ชื่อหอ
const PSYCH_WARD=/รติพัฒน์|จิตเวช/;
function withExtras(row:Record<string,unknown>,wardName=''){
 const out:Record<string,unknown>={};for(const k of COLUMN_SET)out[k]=row[k];
 const extras:{label:string;count:number}[]=[];
 for(const e of EXTRAS){if(e.label==='จิตเวช'&&PSYCH_WARD.test(wardName))continue;let count=0;for(const [k,v] of Object.entries(row))if(e.key.test(k)&&!COLUMN_SET.has(k)){const n=Number(v);if(Number.isFinite(n))count+=n;}if(count>0)extras.push({label:e.label,count});}
 out.extras=extras;return out;
}
const SIGNATURE=/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
/** บันทึกปัญหา/เหตุการณ์ • ลงชื่อ ได้: ผู้ใช้ที่เข้าสู่ระบบและได้รับอนุมัติทุกคน */
const canRecordInspection=(u:AuditUser)=>!!u; // ผู้ใช้ที่เข้าสู่ระบบและได้รับอนุมัติทุกคน
type Problem={unit:string;problem:string;action:string};

// All approved signed-in users can read the configured IPD report.
export async function GET(request:Request){try{
 const user=await currentUser();if(!user)return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ',401);
 const params=new URL(request.url).searchParams,date=params.get('date'),shift=params.get('shift');
 if(!validDate(date)||!SHIFTS.includes(shift||''))return fail('วันที่หรือเวรไม่ถูกต้อง');
 const client=db();
 const {data:rows,error:departmentError}=await client.from('departments').select('id,Department');
 if(departmentError)return fail('อ่านหน่วยงานรายงานไม่สำเร็จ',503);
 const departments=(rows||[]).filter(d=>isInspectionWard(d.Department||'')),ids=departments.map(d=>d.id);
 let records:Record<string,unknown>[]=[];
 if(ids.length){const result=await client.from('daily_staffing').select('*').eq('date',date).eq('shift',shift).in('department_id',ids).limit(1000);
 if(result.error)return fail('อ่านรายงานเวรตรวจการไม่สำเร็จ',503);const wardName=new Map(departments.map(d=>[String(d.id),String(d.Department||'')]));records=(result.data||[]).map(r=>withExtras(r as Record<string,unknown>,wardName.get(String((r as Record<string,unknown>).department_id))||''));}
 let er:Record<string,unknown>|null=null,entry:Record<string,unknown>|null=null;
 {let result=await client.from('er_shift_reports').select(erColumns+',inspection_entry').eq('report_date',date).eq('shift',shift).maybeSingle();
 // ยังไม่ได้รัน SQL เพิ่มคอลัมน์ inspection_entry → อ่านแบบเดิม
 if(result.error)result=await client.from('er_shift_reports').select(erColumns).eq('report_date',date).eq('shift',shift).maybeSingle();
 if(!result.error&&result.data){
  const row=result.data as unknown as Record<string,unknown>;
  entry=(row.inspection_entry&&typeof row.inspection_entry==='object')?row.inspection_entry as Record<string,unknown>:null;
  delete row.inspection_entry;
  // ค่าที่บันทึกจากแดชบอร์ดมาก่อนค่าจาก Google Sheet
  if(entry){row.problems=entry.problems;row.inspector_name=entry.name;row.inspector_position=entry.position;row.inspector_signature=entry.signature;}
  if(typeof row.inspector_signature!=='string'||!SIGNATURE.test(row.inspector_signature))row.inspector_signature=null;
  // แถวที่มีแค่ข้อมูลจากแดชบอร์ด (ER ยังไม่ส่ง) ให้หน้ารายงานรู้ว่ายังไม่มีข้อมูล ER
  er=row;
 }}
 return Response.json({departments,records,er,canRecordInspection:canRecordInspection(user)},{headers:{'Cache-Control':'no-store'}});
}catch{return fail('โหลดรายงานไม่สำเร็จ กรุณาติดต่อผู้ดูแลระบบ',503);}}

const clean=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';

/** บันทึกปัญหา/เหตุการณ์ • ลงชื่อ ของวันที่และเวร (ไม่แตะข้อมูล ER ที่ซิงก์จาก Google Sheet) */
export async function POST(request:Request){try{
 const user=await currentUser();if(!user)return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ',401);
 if(!canRecordInspection(user))return fail('ไม่มีสิทธิ์บันทึกรายงานเวรตรวจการ',403);
 const body=await request.json().catch(()=>null) as Record<string,unknown>|null;
 if(!body)return fail('ข้อมูลไม่ถูกต้อง');
 const date=body.date as string,shift=body.shift as string;
 if(!validDate(date)||!SHIFTS.includes(shift))return fail('วันที่หรือเวรไม่ถูกต้อง');
 if(!Array.isArray(body.problems)||body.problems.length>40)return fail('รายการปัญหาไม่ถูกต้อง (ไม่เกิน 40 รายการ)');
 const problems:Problem[]=body.problems.map((p:Record<string,unknown>)=>({unit:clean(p?.unit,120),problem:clean(p?.problem,2000),action:clean(p?.action,2000)}))
  .filter(p=>p.unit||p.problem||p.action);
 const signature=typeof body.signature==='string'&&body.signature?body.signature:null;
 if(signature&&(!SIGNATURE.test(signature)||signature.length>300000))return fail('ลายเซ็นไม่ถูกต้องหรือมีขนาดใหญ่เกินไป');
 const entry={problems,name:clean(body.name,120),position:clean(body.position,120),signature,updated_by:user.id,updated_at:new Date().toISOString()};
 const {error}=await db().from('er_shift_reports').upsert({report_date:date,shift,inspection_entry:entry},{onConflict:'report_date,shift'});
 if(error)return fail(/inspection_entry|er_shift_reports/.test(error.message)?'ยังไม่ได้สร้างตาราง/คอลัมน์ใน Supabase (รัน supabase/er_shift_reports.sql)':'บันทึกไม่สำเร็จ',503);
 return Response.json({ok:true});
}catch{return fail('บันทึกไม่สำเร็จ กรุณาติดต่อผู้ดูแลระบบ',503);}}
