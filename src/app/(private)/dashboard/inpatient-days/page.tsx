'use client';
import {Fragment,useEffect,useMemo,useState} from 'react';
import { useCanExport } from '@/lib/roleContext';

type Month={month:number;value:number|null;recorded:number;expected:number};
type Unit={id:number;name:string;group:string;months:Month[]};
const TH=['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const fmt=(v:number|null)=>v==null?'':v.toLocaleString('th-TH');
const sum=(list:(number|null)[])=>{const v=list.filter((x):x is number=>x!=null);return v.length?v.reduce((a,b)=>a+b,0):null;};

/** วันนอนผู้ป่วยใน รายหน่วยงาน รายเดือน (คงพยาบาลเวรบ่ายรวมทั้งเดือน) */
export default function InpatientDaysPage(){
  const canExport = useCanExport();
 const [units,setUnits]=useState<Unit[]>([]),[months,setMonths]=useState<number[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[q,setQ]=useState('');
 useEffect(()=>{const c=new AbortController();setLoading(true);fetch('/api/inpatient-days?fiscal_year=2570',{cache:'no-store',signal:c.signal}).then(async r=>{const b=await r.json();if(!r.ok)throw new Error(b.error||'อ่านข้อมูลไม่สำเร็จ');setUnits(b.units||[]);setMonths(b.months||[]);setError('');}).catch(e=>{if(e.name!=='AbortError')setError(e.message);}).finally(()=>setLoading(false));return()=>c.abort();},[]);
 const shown=useMemo(()=>units.filter(u=>!q.trim()||(u.name+' '+u.group).toLowerCase().includes(q.trim().toLowerCase())),[units,q]);
 const groups=useMemo(()=>{const m=new Map<string,Unit[]>();shown.forEach(u=>m.set(u.group,[...(m.get(u.group)||[]),u]));return [...m.entries()];},[shown]);
 const active=months.map((_,i)=>units.some(u=>u.months[i]?.expected>0));
 const colTotal=(list:Unit[],i:number)=>sum(list.map(u=>u.months[i]?.value??null));
 const rowTotal=(u:Unit)=>sum(u.months.map(m=>m.value));
 const grand=sum(shown.map(rowTotal));
 async function download(){const XLSX=await import('xlsx');const head=['กลุ่มงาน','หน่วยงาน',...months.map(m=>TH[m]+' '+String((m>=10?2569:2570)).slice(-2)),'รวม'];const rows:(string|number|null)[][]=[['วันนอนผู้ป่วยใน ปีงบประมาณ 2570 (คงพยาบาลเวรบ่ายรวมทั้งเดือน)'],head];
  groups.forEach(([g,list])=>{list.forEach(u=>rows.push([g,u.name,...u.months.map(m=>m.value),rowTotal(u)]));rows.push([g,'รวม '+g,...months.map((_,i)=>colTotal(list,i)),sum(list.map(rowTotal))]);});
  rows.push(['','รวมทุกหน่วยงาน',...months.map((_,i)=>colTotal(shown,i)),grand]);
  const ws=XLSX.utils.aoa_to_sheet(rows);ws['!cols']=[{wch:22},{wch:30},...months.map(()=>({wch:9})),{wch:10}];const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'วันนอนผู้ป่วยใน');XLSX.writeFile(wb,'วันนอนผู้ป่วยใน_2570.xlsx');}
 const cell=(m:Month)=>{const partial=m.expected>0&&m.recorded<m.expected;return <td key={m.month} title={m.expected?`บันทึก ${m.recorded}/${m.expected} วัน`:''} className={`px-2 py-1.5 text-right tabular-nums ${partial?'bg-amber-50 text-amber-800':''}`}>{fmt(m.value)}{partial&&m.value!=null&&<sup className="ml-0.5 text-[9px]">*</sup>}</td>;};
 return <div className="space-y-4">
  <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-100 bg-white p-5 shadow-sm">
   <div><h1 className="text-xl font-bold text-emerald-950">วันนอนผู้ป่วยใน</h1><p className="mt-1 text-sm text-slate-500">ปีงบประมาณ 2570 • ผลรวมคงพยาบาลเวรบ่ายของแต่ละวัน จากรายงานเวร (VNDR) • เรียงตามกลุ่มงาน</p></div>
   <div className="flex flex-wrap items-center gap-2"><input value={q} onChange={e=>setQ(e.target.value)} placeholder="ค้นหาหน่วยงาน / กลุ่มงาน" className="w-56 rounded-xl border px-3 py-2 text-sm"/>{canExport && <><button type="button" disabled={loading||!shown.length} onClick={()=>void download()} className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Download</button></>}</div>
  </section>
  {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  {!error&&<div className="grid gap-3 sm:grid-cols-3">
   <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">วันนอนรวมทั้งปี (ถึงปัจจุบัน)</p><p className="text-3xl font-bold text-teal-800">{loading?'…':fmt(grand)}</p></div>
   <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">หน่วยงานผู้ป่วยใน</p><p className="text-3xl font-bold text-teal-800">{loading?'…':shown.length}<span className="ml-1 text-base text-slate-500">หน่วยงาน • {groups.length} กลุ่มงาน</span></p></div>
   <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">เดือนล่าสุด</p><p className="text-3xl font-bold text-teal-800">{loading?'…':(()=>{const i=active.lastIndexOf(true);return i<0?'-':`${fmt(colTotal(shown,i))}`;})()}<span className="ml-1 text-base text-slate-500">{(()=>{const i=active.lastIndexOf(true);return i<0?'':`วัน • ${TH[months[i]]}`;})()}</span></p></div>
  </div>}
  <div className="overflow-x-auto rounded-2xl border bg-white shadow-sm">
   <table className="w-full min-w-[980px] border-collapse text-sm">
    <thead className="sticky top-0 bg-teal-800 text-white"><tr><th className="px-3 py-2 text-left">หน่วยงาน</th>{months.map(m=><th key={m} className="px-2 py-2 text-right font-semibold">{TH[m]}</th>)}<th className="px-3 py-2 text-right">รวม</th></tr></thead>
    <tbody>
     {loading&&<tr><td colSpan={months.length+2} className="p-4 text-center text-slate-500">กำลังโหลด…</td></tr>}
     {!loading&&!groups.length&&<tr><td colSpan={months.length+2} className="p-4 text-center text-slate-500">ไม่มีข้อมูล</td></tr>}
     {groups.map(([g,list])=><Fragment key={g}>
      <tr className="bg-teal-50"><td colSpan={months.length+2} className="px-3 py-1.5 font-bold text-teal-900">{g} <span className="font-normal text-teal-700">({list.length} หน่วยงาน)</span></td></tr>
      {list.map(u=><tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50"><td className="px-3 py-1.5 pl-6">{u.name}</td>{u.months.map(cell)}<td className="px-3 py-1.5 text-right font-semibold tabular-nums">{fmt(rowTotal(u))}</td></tr>)}
      <tr className="border-b-2 border-teal-100 bg-slate-50 font-semibold"><td className="px-3 py-1.5 pl-6 text-slate-600">รวม {g}</td>{months.map((_,i)=><td key={i} className="px-2 py-1.5 text-right tabular-nums">{fmt(colTotal(list,i))}</td>)}<td className="px-3 py-1.5 text-right tabular-nums">{fmt(sum(list.map(rowTotal)))}</td></tr>
     </Fragment>)}
    </tbody>
    {!loading&&groups.length>0&&<tfoot><tr className="bg-teal-800 font-bold text-white"><td className="px-3 py-2">รวมทุกหน่วยงาน</td>{months.map((_,i)=><td key={i} className="px-2 py-2 text-right tabular-nums">{fmt(colTotal(shown,i))}</td>)}<td className="px-3 py-2 text-right tabular-nums">{fmt(grand)}</td></tr></tfoot>}
   </table>
  </div>
  <p className="text-xs text-slate-500"><span className="rounded bg-amber-50 px-1.5 text-amber-800">สีเหลือง *</span> = เดือนนั้นยังส่งรายงานเวรบ่ายไม่ครบทุกวัน (ชี้เพื่อดูจำนวนวันที่บันทึก) • เดือนปัจจุบันนับถึงวันนี้</p>
 </div>;
}
