'use client';
import Link from 'next/link';
import {useState} from 'react';
import IvCareModal from '@/components/IvCareModal';

export default function IvCareEntryClient({departments,allUnits}:{departments:{id:number;name:string}[];allUnits:boolean}){
 const [dept,setDept]=useState(departments.length===1?String(departments[0].id):''),[open,setOpen]=useState(false),[saved,setSaved]=useState(0);
 const current=departments.find(d=>String(d.id)===dept);
 return <div className="space-y-4">
  <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
   <h1 className="text-xl font-bold text-emerald-950">บันทึก IV care</h1>
   <p className="mt-1 text-sm text-slate-500">{allUnits?'บันทึกได้ทุกหน่วยงาน':'บันทึกได้เฉพาะหน่วยงานของคุณ'} • ส่วนวิเคราะห์ปัจจัยไม่บังคับ หน่วยงานเข้าไปเติมต่อได้ก่อนหัวหน้าอนุมัติ</p>
   <div className="mt-4 flex flex-wrap items-end gap-3">
    <label className="text-sm"><span className="mb-1 block font-medium text-slate-700">หน่วยงาน</span>
     <select value={dept} onChange={e=>setDept(e.target.value)} className="min-w-[240px] rounded-xl border px-3 py-2">
      <option value="">-- เลือกหน่วยงาน --</option>
      {departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
     </select></label>
    <button type="button" disabled={!dept} onClick={()=>setOpen(true)} className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50">+ บันทึก IV care</button>
    {dept&&<Link href={`/dashboard/departments/${encodeURIComponent(dept)}`} className="text-sm font-semibold text-teal-800 underline-offset-2 hover:underline">ไปหน้าหน่วยงาน (ดู/เติมข้อมูลที่รออนุมัติ)</Link>}
   </div>
   {saved>0&&<p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">บันทึกแล้ว {saved} รายการในรอบนี้ • สถานะรอหน่วยงานตรวจสอบ/อนุมัติ</p>}
  </section>
  <section className="rounded-2xl border border-teal-100 bg-teal-50/40 p-4 text-sm text-slate-700">
   <p className="font-bold text-teal-900">ขั้นตอน</p>
   <ol className="mt-1 list-decimal space-y-0.5 pl-5">
    <li>ผู้รับผิดชอบกลุ่มการบันทึกภาวะแทรกซ้อน (วันที่, HN, ชนิด, ระดับ, ตำแหน่ง) • การวิเคราะห์เว้นไว้ได้</li>
    <li>ผู้รับผิดชอบหน่วยงานเปิดหน้าหน่วยงาน → แท็บ "ข้อมูลที่ส่งแล้ว" → แก้ไข เพื่อเติมปัจจัยที่ส่งผลให้เกิด</li>
    <li>หัวหน้าหน่วยงานตรวจสอบและอนุมัติ</li>
   </ol>
  </section>
  {dept&&<IvCareModal isOpen={open} optionalAnalysis onClose={()=>setOpen(false)} departmentId={dept} departmentName={current?.name||''} onSuccess={()=>setSaved(n=>n+1)}/>}
 </div>;
}
