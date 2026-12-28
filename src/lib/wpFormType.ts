import type { WpFormType } from "@/lib/wpSpecialCriteria";

/** แบบประเมิน WP ของหน่วยงานจากชื่อ: ipd หรือแบบเฉพาะ (OR, OPD, ER, วิสัญญี, ห้องคลอด) */
export function resolveWpFormType(name: string): WpFormType | "ipd" {
  const v = name.trim().toLowerCase();
  if (/ห้องคลอด|สูติกรรมห้องคลอด|labor room|^lr$/.test(v)) return "lr";
  if (/วิสัญญี|anesth/.test(v)) return "anesthesia";
  if (/ห้องผ่าตัด|ห้องผ่าฯ|ผ่าตัดกลาง|^or$|^o\.r\.$/.test(v)) return "or";
  if (/ห้องฉุกเฉิน|อุบัติเหตุและฉุกเฉิน|^er$|^e\.r\.$/.test(v)) return "er";
  if (/^opd$|ผู้ป่วยนอก|แผนกผู้ป่วยนอก|ตรวจผู้ป่วยนอก/.test(v)) return "opd";
  return "ipd";
}
