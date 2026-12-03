export type UnitAuditFormType = 'ipd' | 'lr' | 'er' | 'anesthesia' | 'dialysis' | 'hbot';

// Unit names are a temporary fallback. For long-term use, store audit_form_type
// in departments and pass the value explicitly. No database migration is required here.
export function resolveAuditType(name: string): UnitAuditFormType {
  const v = String(name ?? '').trim().toLowerCase();
  if (/ห้องคลอด|ห้องคลอดและหลังคลอด|labor room/.test(v)) return 'lr';
  if (/^(er|e\.r\.|ห้องฉุกเฉิน|อุบัติเหตุและฉุกเฉิน)$/.test(v) || v.includes('ฉุกเฉิน')) return 'er';
  if (/วิสัญญี|anesth/.test(v)) return 'anesthesia';
  if (/ไตเทียม|dialysis|ฟอกเลือด/.test(v)) return 'dialysis';
  if (/เวชศาสตร์ใต้น้ำ|เวชศาสตรใต้น้ำ|เวชศาตร์ใต้น้ำ|hbot|hyperbaric/.test(v)) return 'hbot';
  return 'ipd';
}

export const AUDIT_FORM_NAME: Record<Exclude<UnitAuditFormType, 'ipd'>, string> = {
  anesthesia: 'วิสัญญี', er: 'ER', lr: 'ห้องคลอด', dialysis: 'ไตเทียม', hbot: 'เวชศาสตร์ใต้น้ำ',
};
/** ลำดับแสดงหน่วยงานนอก IPD */
export const NON_IPD_ORDER: Exclude<UnitAuditFormType, 'ipd'>[] = ['anesthesia', 'er', 'lr', 'dialysis', 'hbot'];
