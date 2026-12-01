import {ANALYSIS_SECTIONS} from '@/lib/pressureSoreAnalysis';
/** แสดงข้อมูลวิเคราะห์ 5 ส่วนของรายการแผลกดทับ (อ่านอย่างเดียว) */
export default function PressureSoreAnalysisView({analysis:a}:{analysis:Record<string,unknown>}){
 const text=(k:string)=>String(a[k]??'').trim();
 const list=(k:string)=>Array.isArray(a[k])?(a[k] as unknown[]).map(String):[];
 const sections=ANALYSIS_SECTIONS.map(s=>({title:s.title,rows:s.fields.filter(f=>text(f.key)).map(f=>[f.label,text(f.key)])}));
 sections[1].rows.unshift(...([['ตำแหน่งที่เกิดแผล',text('positions').split('|').join(', ')],['ระดับความรุนแรงแรกพบ',text('stage')]] as string[][]).filter(r=>r[1]));
 return <div className="space-y-2 text-sm">
  {sections.filter(s=>s.rows.length).map(s=><div key={s.title} className="rounded-xl border p-3"><strong className="text-teal-800">{s.title}</strong><dl className="mt-1 grid gap-x-3 gap-y-1 sm:grid-cols-2">{s.rows.map(([l,v])=><div key={l} className="contents"><dt className="text-slate-500">{l}</dt><dd className="break-words">{v}</dd></div>)}</dl></div>)}
  <div className="rounded-xl border-2 border-teal-300 bg-teal-50 p-3"><strong className="text-teal-900">ส่วนที่ 5: บทสรุปผลการทบทวนเคส</strong>
   <p className="mt-1"><b>{text('avoidability')||'—'}</b>{text('auto_suggestion')&&text('auto_suggestion')!==text('avoidability')&&<span className="ml-2 text-amber-700">(ระบบแนะนำ: {text('auto_suggestion')})</span>}</p>
   {text('care_gap')&&<p className="mt-1 whitespace-pre-wrap">ช่องว่างหลัก: {text('care_gap')}</p>}
   {list('auto_factors').length>0&&<p className="mt-1 text-slate-600">ปัจจัยผู้ป่วย: {list('auto_factors').join(' · ')}</p>}</div>
 </div>;
}
