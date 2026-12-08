import {isErUnit} from '@/lib/revisitUnits';
// ER: Revisit นับให้ ER ที่รับกลับเสมอ และ Re-admit ของหอที่จำหน่ายจาก ER ไม่ย้ายไปนับที่ ER
// Re-admit นับให้ "หน่วยงานที่จำหน่ายครั้งก่อน" (discharge_ward) ไม่ใช่หน่วยงานที่รับกลับ
// จับคู่ชื่อหอกับตาราง departments แบบไม่สนช่องว่าง จุด และคำว่า "หอผู้ป่วย"
// ถ้าจับคู่ไม่ได้ (เช่น จำหน่ายจากโรงพยาบาลอื่น) นับให้หน่วยงานที่รับกลับเหมือนเดิม
export const wardKey=(value:unknown)=>String(value??'').normalize('NFC').toLowerCase().replace(/หอผู้ป่วย/g,'').replace(/[\s.\-_/()]+/g,'');
type Dept=Record<string,any>;
export function readmitAttributor(departments:Dept[]){
 const exact=new Map<string,number>(),keys:[string,number][]=[];
 const erIds=new Set(departments.filter(d=>isErUnit(d.Department)).map(d=>Number(d.id)));
 for(const d of departments){const k=wardKey(d.Department);if(!k)continue;exact.set(k,Number(d.id));keys.push([k,Number(d.id)]);}
 const cache=new Map<string,number|null>();
 const match=(ward:unknown):number|null=>{const k=wardKey(ward);if(!k)return null;if(cache.has(k))return cache.get(k)!;
  let id=exact.get(k)??null;
  if(id==null){const hits=keys.filter(([dk])=>dk.length>=3&&(k.includes(dk)||dk.includes(k)));const best=hits.sort((a,b)=>b[0].length-a[0].length);if(best.length&&(best.length===1||best[0][0].length>best[1][0].length))id=best[0][1];}
  cache.set(k,id);return id;};
 /** คืนหน่วยงานที่นับ Re-admit และบอกว่าจับคู่หน่วยงานจำหน่ายเดิมได้หรือไม่ */
 return (row:Record<string,any>)=>{if(erIds.has(Number(row.department_id)))return {department_id:Number(row.department_id),matched:true};const hit=match(row.discharge_ward),id=hit!=null&&erIds.has(hit)?null:hit;return {department_id:id??Number(row.department_id),matched:id!=null};};
}
