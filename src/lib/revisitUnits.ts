// หอผู้ป่วยวิกฤตที่รายงานการกลับเข้ารักษาซ้ำเป็น "Revisit" แยกจาก Re-admit
export const REVISIT_UNITS = ['CCU', 'MICU', 'NICU', 'PICU', 'RCU', 'SICU'];
export const isRevisitUnit = (name: unknown) => {
  const key = String(name ?? '').normalize('NFC').toUpperCase().replace(/^หอผู้ป่วย/, '').replace(/[\s​-‍﻿]+/g, '');
  return REVISIT_UNITS.includes(key);
};
