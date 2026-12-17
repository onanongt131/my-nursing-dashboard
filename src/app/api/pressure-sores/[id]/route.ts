import {isPressureSoreIpd} from '@/lib/pressureSoreServer';
import {NextRequest,NextResponse} from 'next/server';
import {db,currentUser,canRecordPressureSore,fail,unexpected,isRecord,validId} from '@/lib/audits/chartServer';
import {emptyPressureSore} from '@/lib/pressureSore';
import {cleanAnalysis,analyzeCase,toCaseReview,woundSite,WOUND_STAGES} from '@/lib/pressureSoreAnalysis';
export const runtime='nodejs';export const dynamic='force-dynamic';

/** หน่วยงานเติม/แก้ผลวิเคราะห์ของรายการที่รออนุมัติ (เช่น รายการที่ฝ่ายการบันทึกให้) */
export async function PATCH(request:NextRequest,context:{params:Promise<{id:string}>}){try{
 if(request.headers.get('origin')!==new URL(request.url).origin)return fail('แหล่งที่มาคำขอไม่ถูกต้อง',403);
 const user=await currentUser();if(!user)return fail('กรุณาเข้าสู่ระบบ',401);
 const {id}=await context.params;if(!validId(id))return fail('ID ไม่ถูกต้อง');
 const body:unknown=await request.json().catch(()=>null);if(!isRecord(body))return fail('ข้อมูลไม่ถูกต้อง');
 const {data:item,error}=await db().from('pressure_sore_incident_records').select('*').eq('id',id).maybeSingle();
 if(error)return unexpected(error);if(!item)return fail('ไม่พบรายการ',404);
 const dept=Number(item.department_id);
 if(!canRecordPressureSore(user,dept))return fail('ไม่มีสิทธิ์แก้ไขรายการของหน่วยงานนี้',403);
 if(!await isPressureSoreIpd(dept))return fail('Pressure sore ใช้เฉพาะ IPD',403);
 if(item.status!=='pending')return fail('แก้ผลวิเคราะห์ได้เฉพาะรายการที่รออนุมัติ',409);
 const cleaned=cleanAnalysis(body.analysis);if('error' in cleaned)return fail(cleaned.error);
 const core={...emptyPressureSore} as Record<string,string>;for(const key of Object.keys(core))core[key]=item[key]==null?'':String(item[key]);
 const auto=analyzeCase(cleaned.analysis);
 const review={...toCaseReview(cleaned.analysis,core),auto_suggestion:auto.suggestion,auto_gaps:auto.gaps,auto_factors:auto.factors};
 const stage=WOUND_STAGES.find(([label])=>label===cleaned.analysis.stage);
 const {data,error:updateError}=await db().from('pressure_sore_incident_records').update({case_review:review,wound_site:woundSite(cleaned.analysis),wound_level:stage?.[1]||item.wound_level,updated_at:new Date().toISOString()}).eq('id',id).eq('status','pending').select('id,status').maybeSingle();
 if(updateError)return unexpected(updateError);if(!data)return fail('สถานะเปลี่ยนแล้ว กรุณาโหลดใหม่',409);
 return NextResponse.json({item:data},{headers:{'Cache-Control':'no-store'}});
}catch(e){return unexpected(e);}}
