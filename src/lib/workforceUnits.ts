import { isRevisitUnit } from '@/lib/revisitUnits';

// กลุ่มงานที่ไม่นำมาแสดงในหน้า Workforce
export const EXCLUDED_GROUPS = ['ตรวจรักษาพิเศษ', 'OPD', 'การควบคุมและการป้องกันการติดเชื้อ', 'ผ่าตัด', 'วิสัญญี', 'บริการเฉพาะ'];
// กลุ่ม U 6 หอ (CCU, MICU, NICU, PICU, RCU, SICU) ใช้สัดส่วน RN 90% — ชุดเดียวกับหอ Revisit
export const isIcuUnit = (name: string) => isRevisitUnit(name);

export function workforceUnits(depts: Record<string, any>[]) {
  return depts
    .map((d) => ({ id: Number(d.id), name: String(d.Department ?? `หน่วยงาน ${d.id}`), group: String(d.group ?? '').trim() }))
    .filter((d) => d.group && d.group !== 'ไม่ระบุกลุ่มงาน' && !EXCLUDED_GROUPS.includes(d.group));
}
