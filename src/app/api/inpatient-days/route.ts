import {NextRequest,NextResponse} from 'next/server';
import {currentUser,db,fail} from '@/lib/audits/chartServer';
import {NP_REPORT_START,NP_REPORT_END} from '@/lib/monthlyNpRoster';
export const dynamic='force-dynamic';

// วันนอนผู้ป่วยใน = ผลรวม "คงพยาบาล" (nursing_count) เวรบ่ายของแต่ละวัน จาก daily_staffing
// (นิยามเดียวกับวันนอนเฝ้าระวังของ Pressure sore) • รายงานรวม ไม่มีข้อมูลผู้ป่วยรายคน
const MONTHS=[10,11,12,1,2,3,4,5,6,7,8,9];
// กลุ่มที่รายงานนี้แยกจากกลุ่มงานในตาราง departments
const reportGroup=(name:string,group:string)=>/ศัลยกรรมกระดูก|ออร์โธ|ortho/i.test(name.replace(/\s+/g,''))?'ศัลยกรรมกระดูก':group;
const isAfternoon=(s:unknown)=>/บ่าย|evening|afternoon/i.test(String(s??''));
export async function GET(request:NextRequest){
 try{
  if(!await currentUser())return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ',401);
  const fy=request.nextUrl.searchParams.get('fiscal_year')||'2570';
  if(fy!=='2570')return fail('มีข้อมูลรายวันตั้งแต่ปีงบประมาณ 2570');
  const client=db();
  const rows:{department_id:unknown;date:string;shift:unknown;nursing_count:unknown}[]=[];
  for(let offset=0;;offset+=1000){
   const {data,error}=await client.from('daily_staffing').select('id,department_id,date,shift,nursing_count').gte('date',NP_REPORT_START).lt('date',NP_REPORT_END).order('id').range(offset,offset+999);
   if(error)throw error;rows.push(...(data??[]));if((data?.length??0)<1000)break;
  }
  const {data:depts,error:de}=await client.from('departments').select('id,Department,"group"').order('id');if(de)throw de;
  const today=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  // ต่อหน่วยงาน ต่อวัน: เวรบ่ายรายการล่าสุด (กันส่งซ้ำ)
  const byDay=new Map<string,number>();
  for(const r of rows){if(!isAfternoon(r.shift))continue;const v=Number(r.nursing_count);if(r.nursing_count===null||r.nursing_count===''||!Number.isFinite(v)||v<0)continue;byDay.set(`${r.department_id}|${String(r.date).slice(0,10)}`,v);}
  const ids=new Set(rows.map(r=>String(r.department_id)));
  const units=(depts??[]).filter(d=>ids.has(String(d.id))).map(d=>{
   const months=MONTHS.map(m=>{
    const y=m>=10?2026:2027,mm=String(m).padStart(2,'0'),days=new Date(Date.UTC(y,m,0)).getUTCDate();
    let total=0,recorded=0,expected=0;
    for(let day=1;day<=days;day++){const date=`${y}-${mm}-${String(day).padStart(2,'0')}`;if(date>today)break;expected++;const v=byDay.get(`${d.id}|${date}`);if(v!==undefined){total+=v;recorded++;}}
    return {month:m,value:recorded?total:null,recorded,expected};
   });
   return {id:Number(d.id),name:String(d.Department??`หน่วยงาน ${d.id}`),group:reportGroup(String(d.Department??''),String(d.group??'').trim()||'ไม่ระบุกลุ่มงาน'),months};
  }).sort((a,b)=>a.group.localeCompare(b.group,'th')||a.name.localeCompare(b.name,'th',{numeric:true}));
  return NextResponse.json({fiscal_year:fy,months:MONTHS,units},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){console.error('Inpatient days read failed',(e as {code?:string})?.code||'unknown');return fail('อ่านข้อมูลวันนอนผู้ป่วยในไม่สำเร็จ',500);}
}
