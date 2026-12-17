// แบบวิเคราะห์ผู้ป่วยที่เกิดแผลกดทับ 5 ส่วน (ชุดเดียวกับ VNDR)
// ส่วนที่ 5 สรุป Avoidable / Unavoidable โดยวิเคราะห์จากคำตอบส่วนที่ 1–4
export const WOUND_POSITIONS=['ก้นกบ','สะโพกซ้าย','สะโพกขวา','ส้นเท้าซ้าย','ส้นเท้าขวา','ท้ายทอย','ใบหู/จมูก (จากอุปกรณ์)','อื่นๆ'] as const;
export const WOUND_STAGES=[['Stage 1','1'],['Stage 2','2'],['Stage 3','3'],['Stage 4','4'],['Unstageable','Unstage'],['DTI','DTI']] as const;
export const RISK_LEVELS=['ต่ำ','ปานกลาง','สูง','สูงมาก'] as const;
export type FieldDef={key:string;label:string;type:'choice'|'text'|'number'|'date'|'time'|'textarea';options?:readonly string[];required?:boolean;when?:(a:Analysis)=>boolean};
export type Analysis=Record<string,string>;
export const ANALYSIS_SECTIONS:{title:string;fields:FieldDef[]}[]=[
 {title:'ส่วนที่ 1: ข้อมูลพื้นฐานและไทม์ไลน์แรกรับ (Admission & Baseline)',fields:[
  {key:'admit_time',label:'เวลารับ',type:'time'},
  {key:'admit_source',label:'รับย้ายมาจาก',type:'choice',options:['บ้าน','ER','OR','หอผู้ป่วยอื่น']},
  {key:'admit_source_other',label:'ระบุหน่วยงาน',type:'text',when:a=>a.admit_source==='หอผู้ป่วยอื่น'},
  {key:'skin_check_24h',label:'ตรวจและบันทึกสภาพผิวหนังทั่วร่างกายภายใน 24 ชม.หลังแรกรับ',type:'choice',options:['มี','ไม่มี'],required:true},
  {key:'poa_hapi',label:'แผลกดทับนี้เกิดก่อนเข้ารับการรักษา หรือเกิดใหม่ในโรงพยาบาล',type:'choice',options:['POA','HAPI'],required:true},
  {key:'admission_braden_level',label:'ระดับความเสี่ยง (จาก Braden แรกรับ)',type:'choice',options:RISK_LEVELS},
 ]},
 {title:'ส่วนที่ 2: ข้อมูลเฉพาะของแผลที่พบ (Wound Characteristics)',fields:[
  {key:'found_time',label:'เวลาที่พบแผล',type:'time'},
  {key:'wound_site_other',label:'ตำแหน่งอื่นๆ',type:'text',when:a=>String(a.positions||'').split('|').includes('อื่นๆ')},
  {key:'width',label:'กว้าง (ซม.)',type:'number'},{key:'length',label:'ยาว (ซม.)',type:'number'},{key:'depth',label:'ลึก (ซม.)',type:'number'},
  {key:'wound_bed',label:'ลักษณะพื้นแผล',type:'text'},
 ]},
 {title:'ส่วนที่ 3: ทบทวนการดูแลย้อนหลัง 72 ชม.ก่อนพบแผล — 1. การลดแรงกดทับและการจัดท่า',fields:[
  {key:'turning',label:'พลิกตะแคงตัวทุก 2 ชม.อย่างต่อเนื่องและลงบันทึก',type:'choice',options:['ครบทุกเวร','ไม่ครบทุกเวร']},
  {key:'turning_gap',label:'ขาดช่วงในเวร',type:'text',when:a=>a.turning==='ไม่ครบทุกเวร'},
  {key:'medical_limit',label:'ข้อจำกัดทางการแพทย์ที่ทำให้พลิกตัวไม่ได้',type:'choice',options:['ไม่มี','มี']},
  {key:'medical_limit_detail',label:'ระบุ (เช่น ความดันตก, NPO/ผ่าตัดนาน, ใส่เครื่องช่วยหายใจ/นอนคว่ำ)',type:'text',when:a=>a.medical_limit==='มี'},
  {key:'micro_shift',label:'หากพลิกตัวปกติไม่ได้ ได้ทำ Micro-shifts / อุปกรณ์ลดแรงกดเฉพาะจุด',type:'choice',options:['ทำ','ไม่ได้ทำ','ไม่เกี่ยวข้อง']},
  {key:'air_mattress',label:'ได้รับที่นอนลดแรงกดทับ (เช่น ที่นอนลม)',type:'choice',options:['ไม่ได้รับ','ได้รับ']},
  {key:'air_mattress_date',label:'วันที่เริ่มใช้ที่นอนลม',type:'date',when:a=>a.air_mattress==='ได้รับ'},
  {key:'air_mattress_check',label:'ตรวจเครื่องทุกเวร',type:'choice',options:['ตรวจ','ไม่ได้ตรวจ'],when:a=>a.air_mattress==='ได้รับ'},
 ]},
 {title:'ส่วนที่ 3 (ต่อ) — 2. การจัดการความเปียกชื้นและผิวหนัง',fields:[
  {key:'incontinence',label:'ภาวะกลั้นขับถ่ายไม่ได้ หรือท้องเสีย',type:'choice',options:['ไม่มี','มี']},
  {key:'incontinence_care',label:'ได้รับการทำความสะอาดและทาครีมปกป้องผิวหนังทุกครั้ง',type:'choice',options:['ใช่','ไม่']},
  {key:'device_skin_check',label:'ตรวจผิวหนังบริเวณที่สัมผัสอุปกรณ์ทางการแพทย์ทุกเวร (NG, ท่อช่วยหายใจ, สายออกซิเจน, สายรัดข้อมือ)',type:'choice',options:['ตรวจ','ไม่ได้ตรวจ']},
 ]},
 {title:'ส่วนที่ 3 (ต่อ) — 3. ภาวะโภชนาการและสัญญาณชีพ',fields:[
  {key:'nutrition_assessed',label:'มีการประเมินภาวะโภชนาการ',type:'choice',options:['ไม่มี','มี']},
  {key:'nutrition_score',label:'คะแนนโภชนาการ',type:'text'},
  {key:'albumin',label:'Albumin (g/dL)',type:'number'},{key:'hb',label:'Hb (g/dL)',type:'number'},{key:'glucose',label:'น้ำตาลในเลือด (mg/dL)',type:'number'},
  {key:'nutrition_target',label:'ได้รับพลังงานและโปรตีนตามเป้าหมาย',type:'choice',options:['ได้ตามเป้า','ได้ไม่ครบ']},
  {key:'nutrition_gap',label:'สาเหตุที่ได้ไม่ครบ',type:'text',when:a=>a.nutrition_target==='ได้ไม่ครบ'},
  {key:'vasopressor_steroid',label:'ได้รับยากระตุ้นความดัน (Vasopressors) หรือสเตียรอยด์ใน 72 ชม.ก่อนเกิดแผล',type:'choice',options:['ไม่ได้','ได้รับยา']},
  {key:'vasopressor_detail',label:'ระบุยา',type:'text',when:a=>a.vasopressor_steroid==='ได้รับยา'},
 ]},
 {title:'ส่วนที่ 4: การวิเคราะห์สาเหตุและการส่งต่อข้อมูล (Case Analysis & Handoff)',fields:[
  {key:'handoff',label:'ส่งต่อข้อมูลความเสี่ยงสูงและแผนป้องกันแผลกดทับระหว่างเวร/หน่วยงาน',type:'choice',options:['ชัดเจน','ตกหล่น']},
  {key:'family_education',label:'ให้ความรู้ผู้ป่วย/ญาติเรื่องการป้องกันแผลกดทับและลงบันทึก',type:'choice',options:['มี','ไม่มี']},
 ]},
];
export const AVOIDABILITY=['หลีกเลี่ยงได้ (Avoidable)','หลีกเลี่ยงได้ยาก (Unavoidable)'] as const;
export const ANALYSIS_KEYS=['positions','stage',...ANALYSIS_SECTIONS.flatMap(s=>s.fields.map(f=>f.key)),'avoidability','care_gap','note'];
/** Braden แรกรับ → ระดับความเสี่ยง: ≤9 สูงมาก · 10–12 สูง · 13–14 ปานกลาง · ≥15 ต่ำ */
export function riskFromBraden(score:string){const n=Number(score);if(score===''||!Number.isFinite(n))return '';return n<=9?'สูงมาก':n<=12?'สูง':n<=14?'ปานกลาง':'ต่ำ';}
/** วิเคราะห์ส่วนที่ 5 จากส่วนอื่น: ช่องว่างในการดูแล → Avoidable · ไม่มีช่องว่าง → Unavoidable */
export function analyzeCase(a:Analysis){
 const gaps:string[]=[],factors:string[]=[];const risk=a.admission_braden_level,highRisk=risk==='สูง'||risk==='สูงมาก';
 if(a.skin_check_24h==='ไม่มี')gaps.push('ไม่ได้ตรวจและบันทึกสภาพผิวหนังทั่วร่างกายภายใน 24 ชม.แรกรับ');
 if(a.turning==='ไม่ครบทุกเวร'&&a.medical_limit!=='มี')gaps.push('พลิกตะแคงตัวทุก 2 ชม.ไม่ครบทุกเวร'+(a.turning_gap?` (${a.turning_gap})`:''));
 if(a.medical_limit==='มี'&&a.micro_shift==='ไม่ได้ทำ')gaps.push('พลิกตัวไม่ได้แต่ไม่ได้ทำ Micro-shifts / อุปกรณ์ลดแรงกดเฉพาะจุด');
 if(a.air_mattress==='ไม่ได้รับ'&&highRisk)gaps.push(`ผู้ป่วยความเสี่ยง${risk}แต่ไม่ได้รับที่นอนลดแรงกดทับ`);
 if(a.air_mattress==='ได้รับ'&&a.air_mattress_check==='ไม่ได้ตรวจ')gaps.push('ไม่ได้ตรวจการทำงานของที่นอนลดแรงกดทุกเวร');
 if(a.incontinence_care==='ไม่')gaps.push('ไม่ได้ทำความสะอาดและทาครีมปกป้องผิวหนังทุกครั้ง');
 if(a.device_skin_check==='ไม่ได้ตรวจ')gaps.push('ไม่ได้ตรวจผิวหนังบริเวณที่สัมผัสอุปกรณ์ทางการแพทย์ทุกเวร');
 if(a.nutrition_assessed==='ไม่มี')gaps.push('ไม่ได้ประเมินภาวะโภชนาการ');
 if(a.handoff==='ตกหล่น')gaps.push('การส่งต่อข้อมูลความเสี่ยงและแผนป้องกันตกหล่น');
 if(a.family_education==='ไม่มี')gaps.push('ไม่ได้ให้ความรู้ผู้ป่วย/ญาติเรื่องการป้องกันแผลกดทับ');
 if(a.medical_limit==='มี')factors.push('มีข้อจำกัดทางการแพทย์ที่ทำให้พลิกตัวไม่ได้'+(a.medical_limit_detail?` (${a.medical_limit_detail})`:''));
 if(a.vasopressor_steroid==='ได้รับยา')factors.push('ได้รับยากระตุ้นความดัน/สเตียรอยด์ใน 72 ชม.'+(a.vasopressor_detail?` (${a.vasopressor_detail})`:''));
 if(a.incontinence==='มี')factors.push('กลั้นขับถ่ายไม่ได้/ท้องเสีย');
 if(a.nutrition_target==='ได้ไม่ครบ')factors.push('ได้รับพลังงานและโปรตีนไม่ครบ'+(a.nutrition_gap?` (${a.nutrition_gap})`:''));
 if(a.albumin!==''&&a.albumin!==undefined&&Number(a.albumin)<3)factors.push(`Albumin ต่ำ (${a.albumin} g/dL)`);
 if(a.hb!==''&&a.hb!==undefined&&Number(a.hb)<10)factors.push(`Hb ต่ำ (${a.hb} g/dL)`);
 if(risk==='สูงมาก')factors.push('Braden แรกรับความเสี่ยงสูงมาก');
 const answered=['turning','air_mattress','incontinence_care','device_skin_check','nutrition_assessed','handoff','family_education'].filter(k=>a[k]).length;
 const suggestion=gaps.length?AVOIDABILITY[0]:answered>=4?AVOIDABILITY[1]:'';
 return {gaps,factors,suggestion,answered};
}
/** ทำความสะอาดข้อมูลวิเคราะห์จากผู้ใช้/VNDR: เก็บเฉพาะคีย์ที่รู้จัก ค่าตัวเลือกต้องอยู่ในรายการ */
/** partial: ฝ่ายการบันทึกให้ เว้นส่วนวิเคราะห์ไว้ให้หน่วยงานเติม (ยังต้องมีตำแหน่งและระดับแผล) */
export function cleanAnalysis(input:unknown,{partial=false}:{partial?:boolean}={}):{analysis:Analysis}|{error:string}{
 const raw=(input&&typeof input==='object'?input:{}) as Record<string,unknown>,out:Analysis={};
 const defs=new Map(ANALYSIS_SECTIONS.flatMap(s=>s.fields).map(f=>[f.key,f]));
 for(const key of ANALYSIS_KEYS){const v=String(raw[key]??'').trim();if(!v)continue;if(v.length>(key==='care_gap'?2000:500))return {error:'ข้อความยาวเกินกำหนด'};const d=defs.get(key);
  if(d?.type==='choice'&&!d.options!.includes(v))return {error:`ค่า${d.label}ไม่ถูกต้อง`};
  if(d?.type==='number'&&!(Number.isFinite(Number(v))&&Number(v)>=0))return {error:`กรุณาระบุ${d.label}เป็นตัวเลข`};
  if(d?.type==='date'&&!/^\d{4}-\d{2}-\d{2}$/.test(v))return {error:`วันที่${d.label}ไม่ถูกต้อง`};
  if(d?.type==='time'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))return {error:`เวลา${d.label}ไม่ถูกต้อง`};
  if(key==='avoidability'&&!(AVOIDABILITY as readonly string[]).includes(v))return {error:'สรุปประเภทแผลไม่ถูกต้อง'};
  if(key==='stage'&&!WOUND_STAGES.some(([l])=>l===v))return {error:'ระดับความรุนแรงแรกพบไม่ถูกต้อง'};
  if(key==='positions'&&v.split('|').some(p=>!(WOUND_POSITIONS as readonly string[]).includes(p)))return {error:'ตำแหน่งแผลไม่ถูกต้อง'};
  out[key]=v;}
 if(!partial)for(const d of defs.values())if(d.required&&!out[d.key])return {error:`กรุณาระบุ${d.label}`};
 if(!out.positions)return {error:'กรุณาเลือกตำแหน่งที่เกิดแผล'};
 if(!out.stage)return {error:'กรุณาเลือกระดับความรุนแรงแรกพบ'};
 if(partial){delete out.avoidability;delete out.care_gap;return {analysis:out};}
 if(!out.avoidability)return {error:'กรุณาสรุปประเภทของแผลกดทับ (ส่วนที่ 5)'};
 if(out.avoidability===AVOIDABILITY[0]&&!out.care_gap)return {error:'กรุณาระบุช่องว่างหลักในกระบวนการดูแล (กรณีหลีกเลี่ยงได้)'};
 return {analysis:out};
}
/** แปลงเป็นรูปแบบ case_review ของ VNDR (ชื่อคีย์เดียวกับแบบวิเคราะห์ใน VNDR) */
export function toCaseReview(a:Analysis,core:Record<string,string>){
 const {positions,avoidability,care_gap,...rest}=a;
 return {...rest,days_from_admit:core.admitted_date&&core.wound_found_date?String(Math.round((Date.parse(core.wound_found_date)-Date.parse(core.admitted_date))/86400000)):'',wound_sites:positions.split('|').filter(Boolean),conclusion:avoidability||'',main_gap:care_gap||'',
  diagnosis:core.diagnosis,sex:core.sex,age:core.age,admit_date:core.admitted_date,admission_braden:core.admission_bs,admission_pressure_sore:core.admission_pressure_sore,
  found_date:core.wound_found_date,found_bs:core.found_bs,discharge_status:core.discharge_status,transfer_department_id:core.transfer_department_id,wound_outcome:core.wound_outcome,recorded_from:'dashboard'};
}
/** case_review (รูปแบบ VNDR) → ค่าในแบบฟอร์ม สำหรับเติมผลวิเคราะห์ภายหลัง */
export function fromCaseReview(review:unknown):Analysis{
 if(!review||typeof review!=='object')return {};
 const r=review as Record<string,unknown>,out:Analysis={};
 for(const [k,v] of Object.entries(r))if(typeof v==='string'&&v)out[k]=v;
 if(Array.isArray(r.wound_sites))out.positions=r.wound_sites.map(String).join('|');
 if(typeof r.conclusion==='string'&&r.conclusion)out.avoidability=r.conclusion;
 if(typeof r.main_gap==='string'&&r.main_gap)out.care_gap=r.main_gap;
 return out;
}
export const woundSite=(a:Analysis)=>a.positions.split('|').map(p=>p==='อื่นๆ'&&a.wound_site_other?`อื่นๆ: ${a.wound_site_other}`:p).join(', ').slice(0,500);
/** ส่วนที่ 3–4 แบบตาราง: ข้อคำถาม | ตัวเลือก | ช่องระบุรายละเอียดที่คู่กัน (ชุดเดียวกับ VNDR) */
export const DETAIL_OF:Record<string,string[]>={turning:['turning_gap'],medical_limit:['medical_limit_detail'],air_mattress:['air_mattress_date','air_mattress_check'],nutrition_assessed:['nutrition_score'],nutrition_target:['nutrition_gap'],vasopressor_steroid:['vasopressor_detail']};
export const DETAIL_LABEL:Record<string,string>={air_mattress_date:'วันที่เริ่มใช้'};
export const LAB_KEYS=['albumin','hb','glucose'];
export const subTitle=(title:string)=>(title.split('— ')[1]||title).replace(/^(\d)\.\s*/,'3.$1 ');
