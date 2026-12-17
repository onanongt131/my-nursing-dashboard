import {redirect} from 'next/navigation';
import {currentUser,db,IV_CARE_ALL} from '@/lib/audits/chartServer';
import IvCareEntryClient from './IvCareEntryClient';
export const dynamic='force-dynamic';
/** บันทึก IV care: ผู้รับผิดชอบกลุ่มการลงได้ทุกหน่วยงาน (ไม่บังคับวิเคราะห์) แล้วหน่วยงานเข้าไปเติมต่อ */
export default async function IvCareEntryPage(){
 const user=await currentUser();if(!user)redirect('/login?callbackUrl=%2Fdashboard%2Fiv-care-entry');
 const all=user.permissions.includes(IV_CARE_ALL)||['admin','head_nurse'].includes(user.role);
 if(!all&&user.departmentIds.length===0)return <section className="rounded-xl bg-white p-6 text-sm text-slate-600">บัญชีนี้ยังไม่ได้ผูกหน่วยงาน และไม่มีสิทธิ์บันทึก IV care ทุกหน่วยงาน กรุณาติดต่อผู้ดูแลระบบ</section>;
 let query=db().from('departments').select('id,Department').order('Department');
 if(!all)query=query.in('id',user.departmentIds);
 const {data,error}=await query;
 if(error)return <section className="rounded-xl bg-white p-6 text-sm text-red-700">อ่านรายชื่อหน่วยงานไม่สำเร็จ</section>;
 return <IvCareEntryClient allUnits={all} departments={(data||[]).filter((d:{Department:string|null})=>!!d.Department).map((d:{id:number;Department:string})=>({id:Number(d.id),name:d.Department}))}/>;
}
