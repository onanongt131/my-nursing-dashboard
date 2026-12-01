import {ANALYSIS_SECTIONS,analyzeCase,type Analysis} from '@/lib/pressureSoreAnalysis';
const str=(v:unknown):string=>Array.isArray(v)?v.map(str).filter(Boolean).join(', '):v==null?'':typeof v==='object'?'':String(v).trim();
/** แถวแสดงผลที่ VNDR ส่งมา (case_review_rows) รองรับทั้ง [หัวข้อ, ค่า] และ {section,label,value} */
function vndrRows(rows:unknown):{section:string;label:string;value:string}[]{
 if(!Array.isArray(rows))return [];
 return rows.map(r=>Array.isArray(r)?{section:r.length>2?str(r[0]):'',label:str(r[r.length-2]),value:str(r[r.length-1])}
  :r&&typeof r==='object'?(o=>({section:str(o.s??o.section),label:str(o.l??o.label),value:str(o.v??o.value)}))(r as Record<string,unknown>):{section:'',label:'',value:str(r)})
  .filter(r=>r.label||r.value);
}
/** แสดงแบบวิเคราะห์ 5 ส่วน (อ่านอย่างเดียว) จาก case_review ทั้งที่บันทึกใน Dashboard และส่งจาก VNDR */
export default function PressureSoreAnalysisView({review:a,rows}:{review:Record<string,unknown>;rows?:unknown}){
 const t=(k:string)=>str(a[k]);
 const fromVndr=vndrRows(rows);
 // วิเคราะห์ส่วนที่ 5 จากคำตอบส่วนที่ 1–4 (รายการจาก Dashboard และ VNDR ใช้ชื่อคีย์เดียวกัน)
 const auto=analyzeCase(Object.fromEntries(Object.entries(a).map(([k,v])=>[k,str(v)])) as Analysis);
 const sections=fromVndr.length
  ?Object.entries(fromVndr.reduce<Record<string,string[][]>>((g,r)=>{(g[r.section||'แบบวิเคราะห์']??=[]).push([r.label,r.value]);return g;},{})).map(([title,list])=>({title,rows:list}))
  :ANALYSIS_SECTIONS.map(s=>({title:s.title,rows:s.fields.filter(f=>t(f.key)).map(f=>[f.label,t(f.key)])}));
 if(!fromVndr.length)sections[1]?.rows.unshift(...[['ตำแหน่งที่เกิดแผล',t('wound_sites')],['ระดับความรุนแรงแรกพบ',t('stage')]].filter(r=>r[1]));
 return <div className="space-y-2 text-sm">
  {sections.filter(s=>s.rows.length).map(s=><div key={s.title} className="rounded-xl border p-3"><strong className="text-teal-800">{s.title}</strong><dl className="mt-1 grid gap-x-3 gap-y-1 sm:grid-cols-2">{s.rows.map(([l,v],i)=><div key={i} className="contents"><dt className="text-slate-500">{l}</dt><dd className="whitespace-pre-wrap break-words">{v||'—'}</dd></div>)}</dl></div>)}
  <div className="rounded-xl border-2 border-teal-300 bg-teal-50 p-3"><strong className="text-teal-900">ส่วนที่ 5: บทสรุปผลการทบทวนเคส{t('recorded_from')==='dashboard'?'':' (จาก VNDR)'}</strong>
   <p className="mt-1"><b>{t('conclusion')||'—'}</b>{auto.suggestion&&auto.suggestion!==t('conclusion')&&<span className="ml-2 text-amber-700">(ระบบวิเคราะห์: {auto.suggestion})</span>}</p>
   {t('main_gap')&&<p className="mt-1 whitespace-pre-wrap">ช่องว่างหลัก: {t('main_gap')}</p>}
   {auto.gaps.length>0&&<div className="mt-2 text-rose-700"><b>ช่องว่างในการดูแลที่ระบบพบ ({auto.gaps.length})</b><ul className="list-disc pl-5">{auto.gaps.map(g=><li key={g}>{g}</li>)}</ul></div>}{auto.factors.length>0&&<div className="mt-1 text-slate-600"><b>ปัจจัยผู้ป่วยที่ควบคุมได้ยาก</b><ul className="list-disc pl-5">{auto.factors.map(g=><li key={g}>{g}</li>)}</ul></div>}</div>
 </div>;
}
