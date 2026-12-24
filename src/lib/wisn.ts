// WISN (Workload Indicators of Staffing Need) ตามแนวทางสภาการพยาบาล
// อัตรากำลังที่ต้องมี = Σ(ผู้ป่วยเฉลี่ยต่อวันแต่ละประเภท × ชม.การพยาบาลต่อวัน) × 365 × (1 + ตัวเผื่อ)
//                      ÷ (วันทำงานต่อปี × ชม.ทำงานต่อวัน)
// RN ที่ต้องมี = อัตรากำลังที่ต้องมี × สัดส่วน RN (สามัญ 70%, ICU 90%) · แสดงผลปัดเศษขึ้นเป็นจำนวนคน
// WISN ratio = RN ที่มีจริง ÷ RN ที่ต้องมี (≥ 1.00 เพียงพอ, 0.80–0.99 ขาดเล็กน้อย, < 0.80 ขาดมาก)

/** ผู้ป่วยที่มากกว่าประเภท 5 (ECMO, CRRT, Nitric oxide, Cooling) แยกจากประเภท 5 · 24 ชม./วัน เหมือนสูตร NP ของ VNDR */
export const HIGH_DEPENDENCY_HOURS = 24;

export type WisnConfig = {
  /** ชั่วโมงการพยาบาลต่อผู้ป่วย 1 รายต่อวัน แยกประเภทผู้ป่วย 1–5 */
  hours: [number, number, number, number, number];
  /** วันทำงานจริงต่อคนต่อปี */
  workingDays: number;
  /** ชั่วโมงทำงานต่อวัน */
  hoursPerDay: number;
  /** ตัวเผื่องานสนับสนุน/งานอื่น (%) */
  allowancePct: number;
  rnPct: { general: number; icu: number };
  /** RN ขั้นต่ำต่อหอ (คน): RN ที่ต้องมีคำนวณได้ต่ำกว่านี้ให้ใช้ค่านี้ */
  minRn: number;
  /** สูตร FTE เดิมของโรงพยาบาล */
  fte: { dayOff: number; leave: number; shiftHours: number; yearHours: number; minPct: number; minPctIcu: number };
};

// ค่าเริ่มต้นตามแนวทางสภาการพยาบาล: ประเภท 1 = 1.5, 2 = 3.5, 3 = 5.5, 4 = 7.5, 5 = 12 ชม./วัน
// วันทำงาน 365 − วันหยุดสุดสัปดาห์ 104 − นักขัตฤกษ์ 13 − พักผ่อน 10 = 238 วัน, วันละ 7 ชม.
export const WISN_DEFAULT: WisnConfig = {
  hours: [1.5, 3.5, 5.5, 7.5, 12],
  workingDays: 238,
  hoursPerDay: 7,
  allowancePct: 0,
  rnPct: { general: 70, icu: 90 },
  minRn: 6,
  fte: { dayOff: 1.4, leave: 1.2, shiftHours: 7, yearHours: 1512, minPct: 80, minPctIcu: 100 },
};

const num = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

/** รวมค่าที่บันทึกไว้กับค่าเริ่มต้น และตรวจช่วงค่า (คืน null ถ้าข้อมูลไม่ถูกต้อง) */
export function parseWisnConfig(raw: unknown, strict = false): WisnConfig | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const d = WISN_DEFAULT;
  const pick = (v: unknown, fallback: number, min: number, max: number) => {
    if (v === undefined || v === null || v === '') return strict ? null : fallback;
    return num(v, min, max) ?? (strict ? null : fallback);
  };
  const hours = d.hours.map((h, i) => pick(Array.isArray(r.hours) ? r.hours[i] : undefined, h, 0, 24));
  const cfg = {
    hours, workingDays: pick(r.workingDays, d.workingDays, 100, 365), hoursPerDay: pick(r.hoursPerDay, d.hoursPerDay, 1, 24),
    allowancePct: pick(r.allowancePct, d.allowancePct, 0, 100),
    rnPct: { general: pick(r.rnPct?.general, d.rnPct.general, 0, 100), icu: pick(r.rnPct?.icu, d.rnPct.icu, 0, 100) },
    // ค่าที่บันทึกก่อนมี RN ขั้นต่ำ จะใช้ค่าเริ่มต้น 6
    minRn: r.minRn != null ? pick(r.minRn, d.minRn, 0, 50) : d.minRn,
    // ค่าที่บันทึกก่อนมีสูตร FTE จะไม่มี fte จึงใช้ค่าเริ่มต้นเสมอ
    fte: {
      dayOff: r.fte ? pick(r.fte.dayOff, d.fte.dayOff, 1, 3) : d.fte.dayOff,
      leave: r.fte ? pick(r.fte.leave, d.fte.leave, 1, 3) : d.fte.leave,
      shiftHours: r.fte ? pick(r.fte.shiftHours, d.fte.shiftHours, 1, 24) : d.fte.shiftHours,
      yearHours: r.fte ? pick(r.fte.yearHours, d.fte.yearHours, 500, 3000) : d.fte.yearHours,
      minPct: r.fte?.minPct != null ? pick(r.fte.minPct, d.fte.minPct, 0, 100) : d.fte.minPct,
      minPctIcu: r.fte?.minPctIcu != null ? pick(r.fte.minPctIcu, d.fte.minPctIcu, 0, 100) : d.fte.minPctIcu,
    },
  };
  if ([...cfg.hours, cfg.workingDays, cfg.hoursPerDay, cfg.allowancePct, cfg.rnPct.general, cfg.rnPct.icu, cfg.minRn, ...Object.values(cfg.fte)].some((v) => v === null)) return null;
  return cfg as WisnConfig;
}

export function wisnRequired(census: number[], cfg: WisnConfig, icu: boolean) {
  // census: ประเภท 1–5 และช่องที่ 6 = มากกว่าประเภท 5
  const hoursPerDay = census.reduce((t, c, i) => t + c * (i === 5 ? HIGH_DEPENDENCY_HOURS : cfg.hours[i] ?? 0), 0);
  const total = (hoursPerDay * 365 * (1 + cfg.allowancePct / 100)) / (cfg.workingDays * cfg.hoursPerDay);
  const rn = total * (icu ? cfg.rnPct.icu : cfg.rnPct.general) / 100;
  return { nursingHours: hoursPerDay, total, rn };
}

export const wisnLevelOf = (v: number | null) => (v === null ? 'none' : v >= 1 ? 'green' : v >= 0.8 ? 'yellow' : 'red') as 'green' | 'yellow' | 'red' | 'none';
export const wisnLabelOf = (v: number | null) => (v === null ? 'ไม่มีข้อมูล' : v >= 1 ? 'เพียงพอ' : v >= 0.8 ? 'ขาดเล็กน้อย' : 'ขาดมาก');

/** สูตร FTE เดิม (Excel): FTE = ผป./วัน × NHPPD × 1.4 × 1.2 ÷ 7 · พยบ.ตาม FTE = FTE × 1512 ÷ (365 × 7)
 *  RN ขั้นต่ำ: หอสามัญ 80%, ICU 100% ของ พยบ.ตาม FTE */
export function fteLegacy(patientsPerDay: number, nhppd: number, cfg: WisnConfig, icu = false) {
  const f = cfg.fte;
  const fte = (patientsPerDay * nhppd * f.dayOff * f.leave) / f.shiftHours;
  const rn = (fte * f.yearHours) / (365 * f.shiftHours);
  const minPct = icu ? f.minPctIcu : f.minPct;
  return { fte, rn, min: (rn * minPct) / 100, minPct };
}
/** RN ที่มีจริงเทียบเกณฑ์ FTE: ถึง พยบ.ตาม FTE = เขียว, ถึงขั้นต่ำ = เหลือง, ต่ำกว่าขั้นต่ำ = แดง */
export const fteLevelOf = (actual: number | null, need: number | null, min: number | null) =>
  (actual === null || !need || min === null ? 'none' : actual >= need ? 'green' : actual >= min ? 'yellow' : 'red') as 'green' | 'yellow' | 'red' | 'none';
