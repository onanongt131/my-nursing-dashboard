import {NextRequest,NextResponse} from 'next/server';
import {currentUser,db,fail} from '@/lib/audits/chartServer';
import {MONTHS,inpatientDayUnits} from '@/lib/inpatientDaysServer';
export const dynamic='force-dynamic';

// อัตราครองเตียง = วันนอนผู้ป่วยใน ÷ (จำนวนเตียง × จำนวนวันที่มีรายงาน) × 100 · จำนวนเตียงจากตาราง unit_beds
const editor=(role:string)=>role==='admin'||role==='head_nurse';
const missing=(e:unknown)=>['42P01','PGRST205'].includes(String((e as {code?:string})?.code));

export async function GET(){
 try{
  const user=await currentUser();if(!user)return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ',401);
  const units=await inpatientDayUnits();
  const {data,error}=await db().from('unit_beds').select('department_id,beds');
  if(error&&!missing(error))throw error;
  const beds=new Map((data??[]).map(r=>[Number(r.department_id),Number(r.beds)]));
  return NextResponse.json({fiscal_year:'2570',months:MONTHS,units:units.map(u=>({...u,beds:beds.get(u.id)??null})),canEdit:editor(user.role),ready:!error},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){console.error('Bed occupancy read failed',(e as {code?:string})?.code||'unknown');return fail('อ่านข้อมูลอัตราครองเตียงไม่สำเร็จ',500);}
}

export async function PUT(request:NextRequest){
 try{
  const user=await currentUser();if(!user)return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ',401);
  if(!editor(user.role))return fail('เฉพาะผู้ดูแลระบบหรือหัวหน้าพยาบาลแก้ไขจำนวนเตียงได้',403);
  const body=await request.json().catch(()=>null) as {department_id?:unknown;beds?:unknown}|null;
  const id=Number(body?.department_id),beds=body?.beds===null||body?.beds===''?null:Number(body?.beds);
  if(!Number.isSafeInteger(id)||id<=0)return fail('หน่วยงานไม่ถูกต้อง');
  if(beds!==null&&(!Number.isInteger(beds)||beds<=0||beds>1000))return fail('จำนวนเตียงต้องเป็นจำนวนเต็ม 1–1000');
  const client=db();
  const {error}=beds===null?await client.from('unit_beds').delete().eq('department_id',id)
   :await client.from('unit_beds').upsert({department_id:id,beds,updated_by:user.id,updated_at:new Date().toISOString()});
  if(error)return missing(error)?fail('ยังไม่มีตาราง unit_beds — รัน supabase/unit_beds.sql ก่อน',503):fail('บันทึกจำนวนเตียงไม่สำเร็จ',500);
  return NextResponse.json({ok:true});
 }catch(e){console.error('Bed count save failed',(e as {code?:string})?.code||'unknown');return fail('บันทึกจำนวนเตียงไม่สำเร็จ',500);}
}
