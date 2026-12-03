import {monthlyNpRoster} from '@/lib/monthlyNpRoster';
import {NextResponse} from 'next/server';
import {db,currentUser,fail,unexpected,patientDetailScope} from '@/lib/audits/chartServer';
import {aggregateNursingAudits,auditReportGroups} from '@/lib/audits/report';
import {aggregateSpecialAudits,withNonIpdOldMax} from '@/lib/audits/specialReport';
import {resolveAuditType} from '@/lib/auditFormType';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){try{
 const user=await currentUser();if(!user)return fail('กรุณาเข้าสู่ระบบ',401);
 const roster=await monthlyNpRoster();
 const {data:departments,error:deptError}=await db().from('departments').select('*');if(deptError)return unexpected(deptError);
 // รายงานภาพรวม (คะแนน Audit ไม่มีข้อมูลระบุตัวผู้ป่วย) ผู้ใช้ทุกคนดูได้ทุกหน่วยงาน
 const deptName=(d:Record<string,any>)=>String(d.Department??d.name??d.department_name??'');
 // หน่วยงานนอก IPD (วิสัญญี ER ห้องคลอด ไตเทียม เวชศาสตร์ใต้น้ำ) ใช้แบบประเมินเฉพาะหน่วยงาน แสดงแยกจาก IPD
 const special=(departments||[]).filter((d:Record<string,any>)=>resolveAuditType(deptName(d))!=='ipd').map((d:Record<string,any>)=>({...d,audit_form_type:resolveAuditType(deptName(d))}) as Record<string,any>);
 const specialIds=new Set(special.map(d=>String(d.id)));
 const allowed=(departments||[]).filter(d=>roster.has(String(d.id))&&!specialIds.has(String(d.id))) as Record<string,any>[],ids=new Set(allowed.map((d:Record<string,any>)=>String(d.id)));
 const specialRows:Record<string,unknown>[]=[],specialHistorical:Record<string,any>[]=[];
 const source:Record<string,unknown>[]=[],historical:Record<string,any>[]=[];
 const columns=['id','department_id','audit_date','audit_month','status','audit_na_keys','notes','s1_notes','s2_notes','s3_notes','s4_notes','s5_notes',...Object.values(auditReportGroups).flat()].join(',');
 for(let offset=0;;offset+=1000){const {data,error}=await db().from('nursing_chart_audits').select(columns).in('status',['approved','pending']).order('id').range(offset,offset+999).returns<Record<string,unknown>[]>();if(error)return unexpected(error);source.push(...(data||[]).filter((row:Record<string,any>)=>ids.has(String(row.department_id))));if((data||[]).length<1000)break;}
 for(let offset=0;;offset+=1000){const {data,error}=await db().from('audit_chart_data').select('*').lt('fiscal_year',2570).order('department_id').order('fiscal_year').order('month').range(offset,offset+999);if(error)return unexpected(error);historical.push(...(data||[]).filter((row:Record<string,any>)=>ids.has(String(row.department_id))));specialHistorical.push(...(data||[]).filter((row:Record<string,any>)=>specialIds.has(String(row.department_id))));if((data||[]).length<1000)break;}
 if(specialIds.size)for(let offset=0;;offset+=1000){const {data,error}=await db().from('nso_special_audits').select('id,department_id,form_type,audit_month,audit_date,status,answers').in('status',['approved','pending']).in('department_id',[...specialIds].map(Number)).order('id').range(offset,offset+999);if(error)return unexpected(error);specialRows.push(...(data||[]));if((data||[]).length<1000)break;}
 const calculated=aggregateNursingAudits(source,true,true);
 // บันทึกข้อความของผู้ตรวจ (อาจมีข้อมูลผู้ป่วย) เห็นเฉพาะหน่วยงานในขอบเขตสิทธิ์
 const scope=await patientDetailScope(user);
 const items=calculated.items.map((row:Record<string,any>)=>!scope||scope.has(Number(row.department_id))?row:{...row,audit_notes:undefined});
 return NextResponse.json({items:[...historical,...items],departments:allowed,skipped:calculated.skipped,special:{departments:special,items:[...specialHistorical.map(row=>withNonIpdOldMax(row,String(special.find(d=>String(d.id)===String(row.department_id))?.audit_form_type))),...aggregateSpecialAudits(specialRows)]}},{headers:{'Cache-Control':'no-store'}});
}catch(e){return unexpected(e);}}
