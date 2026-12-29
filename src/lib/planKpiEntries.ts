// การบันทึกและสรุปผลตัวชี้วัดแผนใหม่รายหน่วยงาน → ผลฝ่ายการพยาบาล
import type { PlanKpi } from '@/lib/planSeed';
import type { PlanKpiDict } from '@/lib/planKpiDict';

export type PlanEntry = { kpi_code: string; department_id: number; year: number; period: string; numerator: number; denominator: number | null };
export type Freq = PlanKpiDict['frequency'];

/** เดือนตามปีงบประมาณ (ต.ค.–ก.ย.) */
export const FISCAL_MONTHS = [['Oct', 'ต.ค.'], ['Nov', 'พ.ย.'], ['Dec', 'ธ.ค.'], ['Jan', 'ม.ค.'], ['Feb', 'ก.พ.'], ['Mar', 'มี.ค.'], ['Apr', 'เม.ย.'], ['May', 'พ.ค.'], ['Jun', 'มิ.ย.'], ['Jul', 'ก.ค.'], ['Aug', 'ส.ค.'], ['Sep', 'ก.ย.']] as const;
export const PERIODS = [...FISCAL_MONTHS.map(([m]) => m), 'Q1', 'Q2', 'Q3', 'Q4', 'H1', 'H2', 'Y'];

/** รอบที่ต้องบันทึกของตัวชี้วัด สำหรับเดือนที่เลือก (ลำดับ 0–11 ในปีงบ) */
export function periodFor(freq: Freq, monthIdx: number): { key: string; label: string } {
  if (freq === 'quarterly') { const q = Math.floor(monthIdx / 3); return { key: `Q${q + 1}`, label: `ไตรมาส ${q + 1} (${FISCAL_MONTHS[q * 3][1]}–${FISCAL_MONTHS[q * 3 + 2][1]})` }; }
  if (freq === 'half-yearly') { const h = monthIdx < 6 ? 1 : 2; return { key: `H${h}`, label: h === 1 ? 'ครึ่งปีแรก (ต.ค.–มี.ค.)' : 'ครึ่งปีหลัง (เม.ย.–ก.ย.)' }; }
  if (freq === 'yearly') return { key: 'Y', label: 'ทั้งปี' };
  return { key: FISCAL_MONTHS[monthIdx][0], label: `เดือน ${FISCAL_MONTHS[monthIdx][1]}` };
}

const isScore = (k: PlanKpi) => /คะแนน/.test(`${k.unit ?? ''} ${k.name}`);

/** คำนวณผลจากรายการบันทึก: มีตัวหาร = ΣA ÷ ΣB × ตัวคูณ · คะแนน = ค่าเฉลี่ย · นับจำนวน = ΣA */
export function aggregate(k: PlanKpi, d: PlanKpiDict | undefined, rows: PlanEntry[]): number | null {
  if (!rows.length) return null;
  const a = rows.reduce((t, r) => t + Number(r.numerator || 0), 0);
  if (d?.denominator) { const b = rows.reduce((t, r) => t + Number(r.denominator || 0), 0); return b > 0 ? (a / b) * (d.multiplier ?? 1) : null; }
  return isScore(k) ? a / rows.length : a;
}

/** ผ่านเป้าหมายหรือไม่ จากข้อความเป้าหมาย เช่น "≥90%", "0 ครั้ง", "< 3" */
export function passTarget(target: string | undefined, value: number): boolean | null {
  const m = String(target ?? '').replace(/,/g, '').match(/(≥|>=|≤|<=|<|>|=)?\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const t = Number(m[2]), op = m[1] ?? (t === 0 ? '≤' : '≥');
  switch (op) { case '≥': case '>=': return value >= t; case '≤': case '<=': return value <= t; case '<': return value < t; case '>': return value > t; default: return value === t; }
}
