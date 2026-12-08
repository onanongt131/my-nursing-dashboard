// หอผู้ป่วยวิกฤตที่รายงานการกลับเข้ารักษาซ้ำเป็น "Revisit" แยกจาก Re-admit
export const REVISIT_UNITS = ['CCU', 'MICU', 'NICU', 'PICU', 'RCU', 'SICU'];
export const isRevisitUnit = (name: unknown) => {
  const key = String(name ?? '').normalize('NFC').toUpperCase().replace(/^หอผู้ป่วย/, '').replace(/[\s​-‍﻿]+/g, '');
  return REVISIT_UNITS.includes(key);
};
// หน่วยงานที่รายงานเป็น Revisit (ICU + ER) — ใช้แยกส่วนรายงาน ไม่ใช่เกณฑ์อัตรากำลัง ICU
export const isErUnit = (name: unknown) => /(^|[\s(])ER($|[\s)])|อุบัติเหตุ|ฉุกเฉิน|emergency/i.test(String(name ?? '').trim());
export const isRevisitReportUnit = (name: unknown) => isRevisitUnit(name) || isErUnit(name);
