import {db} from '@/lib/audits/chartServer';
import {NP_REPORT_START,NP_REPORT_END} from '@/lib/monthlyNpRoster';

// วันนอนผู้ป่วยใน = ผลรวม "คงพยาบาล" (nursing_count) เวรบ่ายของแต่ละวัน จาก daily_staffing
// (นิยามเดียวกับวันนอนเฝ้าระวังของ Pressure sore) • รายงานรวม ไม่มีข้อมูลผู้ป่วยรายคน
export const MONTHS=[10,11,12,1,2,3,4,5,6,7,8,9];
// กลุ่มที่รายงานนี้แยกจากกลุ่มงานในตาราง departments
const reportGroup=(name:string,group:string)=>/ศัลยกรรมกระดูก|ออร์โธ|ortho/i.test(name.replace(/\s+/g,''))?'ศัลยกรรมกระดูก':group;
const isAfternoon=(s:unknown)=>/บ่าย|evening|afternoon/i.test(String(s??''));
/** discharges = จำหน่าย + ย้ายออก + เสียชีวิต (ทุกเวร) · null = ไม่มีรายงาน */
export type InpatientMonth={month:number;value:number|null;recorded:number;expected:number;discharges?:number|null};
export type InpatientUnit={id:number;name:string;group:string;months:InpatientMonth[]};
/** วันนอนผู้ป่วยในรายหน่วยงาน รายเดือน ปีงบประมาณ 2570 (ใช้ร่วมกับรายงานอัตราครองเตียง) */
export async function inpatientDayUnits():Promise<InpatientUnit[]>{
  const client=db();
  const rows:{department_id:unknown;date:string;shift:unknown;nursing_count:unknown;discharge?:unknown;transfer_out?:unknown;dead?:unknown}[]=[];
  for(let offset=0;;offset+=1000){
   const {data,error}=await client.from('daily_staffing').select('id,department_id,date,shift,nursing_count,discharge,transfer_out,dead').gte('date',NP_REPORT_START).lt('date',NP_REPORT_END).order('id').range(offset,offset+999);
   if(error)throw error;rows.push(...(data??[]));if((data?.length??0)<1000)break;
  }
  const {data:depts,error:de}=await client.from('departments').select('id,Department,"group"').order('id');if(de)throw de;
  const today=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  // ต่อหน่วยงาน ต่อวัน: เวรบ่ายรายการล่าสุด (กันส่งซ้ำ)
  const byDay=new Map<string,number>();
  for(const r of rows){if(!isAfternoon(r.shift))continue;const v=Number(r.nursing_count);if(r.nursing_count===null||r.nursing_count===''||!Number.isFinite(v)||v<0)continue;byDay.set(`${r.department_id}|${String(r.date).slice(0,10)}`,v);}
  // จำหน่ายรายเวร (รายการล่าสุดต่อ วัน+เวร) รวมเป็นรายเดือน
  const outByShift=new Map<string,number>();
  for(const r of rows){const sh=String(r.shift??'').trim().replace(/^เวร/,'');if(!sh)continue;const n=[r.discharge,r.transfer_out,r.dead].reduce<number>((t,v)=>t+(Number.isFinite(Number(v))&&Number(v)>0?Number(v):0),0);outByShift.set(`${r.department_id}|${String(r.date).slice(0,10)}|${sh}`,n);}
  const outByMonth=new Map<string,number>();
  for(const [k,n] of outByShift){const [id,date]=k.split('|');const mk=`${id}|${date.slice(0,7)}`;outByMonth.set(mk,(outByMonth.get(mk)??0)+n);}
  const ids=new Set(rows.map(r=>String(r.department_id)));
  const units=(depts??[]).filter(d=>ids.has(String(d.id))).map(d=>{
   const months=MONTHS.map(m=>{
    const y=m>=10?2026:2027,mm=String(m).padStart(2,'0'),days=new Date(Date.UTC(y,m,0)).getUTCDate();
    let total=0,recorded=0,expected=0;
    for(let day=1;day<=days;day++){const date=`${y}-${mm}-${String(day).padStart(2,'0')}`;if(date>today)break;expected++;const v=byDay.get(`${d.id}|${date}`);if(v!==undefined){total+=v;recorded++;}}
    const out=outByMonth.get(`${d.id}|${y}-${mm}`);
    return {month:m,value:recorded?total:null,recorded,expected,discharges:out===undefined?null:out};
   });
   return {id:Number(d.id),name:String(d.Department??`หน่วยงาน ${d.id}`),group:reportGroup(String(d.Department??''),String(d.group??'').trim()||'ไม่ระบุกลุ่มงาน'),months};
  }).sort((a,b)=>a.group.localeCompare(b.group,'th')||a.name.localeCompare(b.name,'th',{numeric:true}));
  return units;
}
