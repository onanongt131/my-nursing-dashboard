import {requiresReview} from '@/lib/review/period';
import {isPressureSoreIpd,pressurePatientDays} from '@/lib/pressureSoreServer';
import {NextRequest,NextResponse} from 'next/server';
import {db,currentUser,canApprove,fail,unexpected,validId} from '@/lib/audits/chartServer';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(_request:NextRequest,context:{params:Promise<{id:string}>}){try{
 const user=await currentUser();if(!user)return fail('กรุณาเข้าสู่ระบบ',401);
 const {id}=await context.params;if(!validId(id))return fail('ID ไม่ถูกต้อง');
 const {data:item,error}=await db().from('pressure_sore_monthly_summaries').select('id,department_id,status,created_by,month,surveillance_patient_days').eq('id',id).maybeSingle();
 if(error)return unexpected(error);if(!item)return fail('ไม่พบรายการ',404);if(!requiresReview(item))return fail('ข้อมูลก่อนปีงบประมาณ 2570 ไม่ต้องอนุมัติ',409);
 if(!canApprove(user,item.department_id)||(item.created_by===user.id&&user.role!=='admin'))return fail('ไม่มีสิทธิ์อนุมัติ หรือเป็นรายการของตนเอง',403);
 if(!await isPressureSoreIpd(item.department_id))return fail('Pressure sore ใช้เฉพาะ IPD',403);
 if(item.status!=='pending')return fail('อนุมัติได้เฉพาะรายการรออนุมัติ',409);
 const patientDays=await pressurePatientDays(item.department_id,item.month);
 if(!patientDays.complete){const bad=[...patientDays.missing_dates,...patientDays.duplicate_dates,...patientDays.invalid_dates].map(d=>Number(d.slice(8))).sort((x,y)=>x-y);return NextResponse.json({error:`สถิติหอผู้ป่วย (คงพยาบาลเวรบ่าย) เดือนนี้ยังไม่ครบหรือซ้ำ วันที่ ${bad.join(', ')} — แก้สถิติหอผู้ป่วยก่อนอนุมัติ`,code:'patient_days_incomplete'},{status:409,headers:{'Cache-Control':'no-store'}});}
 if(patientDays.total!==item.surveillance_patient_days)return NextResponse.json({error:`วันนอนในสรุป (${item.surveillance_patient_days}) ไม่ตรงกับสถิติหอผู้ป่วยตอนนี้ (${patientDays.total}) เพราะสถิติถูกแก้หลังบันทึกสรุป`,code:'patient_days_changed',stored:item.surveillance_patient_days,current:patientDays.total},{status:409,headers:{'Cache-Control':'no-store'}});
 const {data,error:updateError}=await db().from('pressure_sore_monthly_summaries').update({status:'approved',approved_by:user.id,approved_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',id).eq('status','pending').select('id,status').maybeSingle();
 if(updateError)return unexpected(updateError);if(!data)return fail('สถานะเปลี่ยนแล้ว กรุณาโหลดใหม่',409);
 return NextResponse.json({item:data},{headers:{'Cache-Control':'no-store'}});
}catch(e){return unexpected(e);}}
