import {NextRequest,NextResponse} from 'next/server';
import {currentUser,fail} from '@/lib/audits/chartServer';
import {MONTHS,inpatientDayUnits} from '@/lib/inpatientDaysServer';
export const dynamic='force-dynamic';

export async function GET(request:NextRequest){
 try{
  if(!await currentUser())return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ',401);
  const fy=request.nextUrl.searchParams.get('fiscal_year')||'2570';
  if(fy!=='2570')return fail('มีข้อมูลรายวันตั้งแต่ปีงบประมาณ 2570');
  const units=await inpatientDayUnits();
  return NextResponse.json({fiscal_year:fy,months:MONTHS,units},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){console.error('Inpatient days read failed',(e as {code?:string})?.code||'unknown');return fail('อ่านข้อมูลวันนอนผู้ป่วยในไม่สำเร็จ',500);}
}
