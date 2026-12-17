import 'server-only';
import {db,userDepartmentIds} from '@/lib/audits/chartServer';

export const ANALYSIS_REQUIRED_MESSAGE='รายการที่ฝ่ายการบันทึกให้ยังไม่ได้ลงผลวิเคราะห์ครบ กรุณาเพิ่มเติมผลวิเคราะห์ก่อนอนุมัติ';

/** ผู้บันทึกที่ไม่ได้สังกัดหน่วยงานของรายการ (เช่น ผู้รับผิดชอบฝ่ายการลงให้) */
export async function outsiderCreators(rows:{created_by?:unknown;department_id?:unknown}[]){
 const ids=[...new Set(rows.map(r=>r.created_by).filter((v):v is string=>typeof v==='string'&&!!v))];
 const member=new Map<string,number[]>();
 if(ids.length){const {data,error}=await db().from('profiles').select('id,department_id,extra_department_ids').in('id',ids);if(error)throw error;
  for(const p of data||[])member.set(String(p.id),userDepartmentIds(p.department_id,p.extra_department_ids));}
 return (row:{created_by?:unknown;department_id?:unknown})=>typeof row.created_by==='string'&&!!row.created_by&&!(member.get(row.created_by)||[]).includes(Number(row.department_id));
}

/** IV care: เลือกปัจจัยอย่างน้อย 1 ข้อ และทุกข้อที่เลือกมีรายละเอียด */
export function ivAnalysisComplete(row:Record<string,any>){
 const groups=row?.contributing_factors?.groups;
 if(!Array.isArray(groups))return false;
 const items=groups.flatMap((g:any)=>Array.isArray(g?.items)?g.items:[]);
 return items.length>0&&items.every((i:any)=>typeof i?.detail==='string'&&i.detail.trim()!=='');
}

/** Pressure sore: มีแบบวิเคราะห์และสรุปประเภทแผลแล้ว */
export function pressureAnalysisComplete(row:Record<string,any>){
 const review=row?.case_review;
 return !!review&&typeof review==='object'&&typeof review.conclusion==='string'&&review.conclusion.trim()!=='';
}
