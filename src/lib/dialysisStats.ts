export const isDialysis = (name: unknown) => /ไตเทียม|dialysis|ฟอกเลือด/i.test(String(name ?? ''));
/** ห้องอุบัติเหตุและฉุกเฉิน (ER) */
export const isEr = (name: unknown) => /(^|[\s(])ER($|[\s)])|อุบัติเหตุ|ฉุกเฉิน|emergency/i.test(String(name ?? '').trim());
/** หน่วยงานที่ไม่มีสถิติหอผู้ป่วยรายเวร: กรอกยอดรายเดือน (วันนอน/ยอดจำหน่าย) เอง — ไตเทียม และ ER */
export const usesManualTotals = (name: unknown) => isDialysis(name) || isEr(name);
export const dialysisFields = [
  ['patients', 'ผู้ป่วยเวรเช้า'], ['hd', 'HD'], ['dlc', 'DLC'],
  ['perm_cath', 'Perm Cath'], ['opd', 'OPD visit'],
  ['consults', 'การให้คำปรึกษา'], ['staff', 'อัตรากำลัง (คน)'],
] as const;
export type DialysisCounts = Record<typeof dialysisFields[number][0], number>;
export function dialysisMetrics(row: DialysisCounts) {
  const hours = (row.hd * 350 + row.dlc * 50 + row.perm_cath * 100 + row.opd * 20 + row.consults * 75) / 100;
  return { hours, nhppd: row.patients > 0 ? hours / row.patients : null, np: row.staff > 0 ? hours / (row.staff * 7) * 100 : null };
}

/** หน่วยงานสนับสนุนที่ไม่มีผู้ป่วยใน (IC, CSSD/หน่วยจ่ายกลาง) — ไม่ต้องลงข้อมูลระบบ (Audit, WP QA, IV, พลัดตกหกล้ม, Readmit, จำหน่ายไม่สมัครใจ) */
export function isNoPatientEntryUnit(name: unknown): boolean {
  const n = String(name ?? '').replace(/\s+/g, '');
  return /^(IC|CSSD)$/i.test(n) || /CSSD|จ่ายกลาง|ควบคุม(และป้องกัน)?การติดเชื้อ|^IC[(\-.]/i.test(n);
}
