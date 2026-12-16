// แผนอัตรากำลังประจำปี (กรอบที่เสนอ vs มีจริง)
// กรอบที่เสนอ = ปัดขึ้น max(ภาระงาน FTE, ขั้นต่ำ/อัตราส่วน FTE) แยก RN/ผู้ช่วยตามที่ผู้ดูแลกำหนด
// ส่วนขาด = กรอบที่เสนอ − มีจริง · % ขาด = ส่วนขาด ÷ กรอบที่เสนอ
// สถานะ: ≤ 5% เพียงพอ · 5–20% ต้องติดตาม · > 20% ขาดมาก/เกินเกณฑ์

export const PLAN_METHODS = [
  {key: 'patient_class', label: 'จำแนกประเภทผู้ป่วย', driver: 'workload'},
  {key: 'acuity_ratio', label: 'อัตราส่วนตามความรุนแรง', driver: 'minimum'},
  {key: 'triage_time', label: 'ระดับคัดแยก × เวลา', driver: 'workload'},
  {key: 'activity_time', label: 'กิจกรรม × เวลา (OPD)', driver: 'workload'},
  {key: 'or_hours', label: 'ชั่วโมงผ่าตัด × ทีม', driver: 'workload'},
  {key: 'wisn_activity', label: 'WISN ตามกิจกรรม', driver: 'workload'},
  {key: 'position', label: 'ตามตำแหน่ง/ความครอบคลุมเวลา', driver: 'minimum'},
] as const;
export type PlanMethod = typeof PLAN_METHODS[number]['key'];
export const methodLabel = (k: string | null | undefined) => PLAN_METHODS.find(m => m.key === k)?.label ?? 'ยังไม่ระบุ';
export const isPlanMethod = (k: unknown): k is PlanMethod => PLAN_METHODS.some(m => m.key === k);

export const STATUS = {
  ok: {label: 'เพียงพอ', color: '#15803d'},
  watch: {label: 'ต้องติดตาม', color: '#b45309'},
  short: {label: 'ขาดมาก', color: '#b91c1c'},
  none: {label: 'ข้อมูลไม่ครบ', color: '#64748b'},
} as const;
export type PlanStatus = keyof typeof STATUS;
export const statusOf = (pct: number | null): PlanStatus => pct === null ? 'none' : pct <= 5 ? 'ok' : pct <= 20 ? 'watch' : 'short';

/** ค่าที่ผู้ดูแลบันทึก (null = ยังไม่กรอก) */
export type PlanInput = {
  method: PlanMethod | null;
  workload_fte: number | null;
  minimum_fte: number | null;
  proposed_rn: number | null;
  proposed_aide: number | null;
  actual_rn: number | null;
  actual_aide: number | null;
  ot_shifts_per_day: number | null;
  note: string | null;
};

export type PlanRow = PlanInput & {
  id: number; name: string; group: string;
  /** ภาระงานจาก daily_staffing (สูตร WISN) ใช้เมื่อไม่ได้กรอก workload_fte */
  autoWorkload: number | null;
  productivity: number | null;
  workload: number | null;
  /** ส่วนเพิ่มจากขั้นต่ำ/ปัดเศษ = กรอบที่เสนอ − ภาระงาน */
  uplift: number | null;
  proposed: number | null;
  /** กรอบ RN/ผู้ช่วย: ใช้ค่าที่กรอก ถ้าไม่กรอกแบ่งตามสัดส่วน สามัญ 70/30 • ICU 90/10 (RN ปัดขึ้น) */
  planRn: number | null;
  planAide: number | null;
  /** RN ที่คำนวณได้ก่อนปรับเป็นขั้นต่ำต่อหอ (null = ไม่ได้ปรับ) */
  rnRaisedFrom: number | null;
  actual: number | null;
  actualRn: number | null;
  actualAide: number | null;
  /** ที่มาของจำนวนมีจริง: plan = กรอกในแผน, wisn = RN ที่กรอกในแท็บ WISN, staff = รายชื่อเจ้าหน้าที่ */
  actualSource: ActualSource;
  /** ที่มาของ RN มีจริง (wisn = บันทึกร่วมกับแท็บ WISN) */
  actualRnSource: ActualSource;
  gap: number | null;
  gapPct: number | null;
  status: PlanStatus;
  /** ข้อมูลที่ยังไม่กรอก (สถานะ = ข้อมูลไม่ครบ) */
  missing: string[];
  /** ผิดหลักเกณฑ์ */
  issues: string[];
  /** ภาระงาน หรือ ขั้นต่ำ เป็นตัวกำหนดคำตอบ */
  driver: 'workload' | 'minimum' | null;
};

/** สัดส่วน RN ในกรอบที่เสนอ (%) */
export const RN_SHARE = {general: 70, icu: 90};

const up = (v: number) => Math.ceil(v - 1e-9);
const sum = (...v: (number | null)[]) => v.every(x => x === null) ? null : v.reduce<number>((t, x) => t + (x ?? 0), 0);

export type ActualSource = 'plan' | 'wisn' | 'staff' | null;
/** ค่ามีจริงสำรองเมื่อแผนไม่ได้กรอก: RN จากแท็บ WISN (กรอกเอง) หรือรายชื่อเจ้าหน้าที่ • ผู้ช่วยจากรายชื่อเจ้าหน้าที่ (PN/NA/TN) */
export type ActualFallback = {rn: number | null; rnSource: ActualSource; aide: number | null};

export function computePlanRow(base: {id: number; name: string; group: string; autoWorkload: number | null; productivity: number | null; icu: boolean; fallback?: ActualFallback; rnPct?: {general: number; icu: number}; minRn?: number}, input: PlanInput): PlanRow {
  const workload = input.workload_fte ?? base.autoWorkload;
  const need = workload === null && input.minimum_fte === null ? null : Math.max(workload ?? 0, input.minimum_fte ?? 0);
  // กรอบที่เสนอ: ใช้ RN+ผู้ช่วยที่กำหนดเอง ถ้าไม่กำหนดใช้ค่าที่คำนวณ (ปัดขึ้น)
  const proposedSplit = sum(input.proposed_rn, input.proposed_aide);
  const proposedBase = proposedSplit ?? (need === null ? null : up(need));
  const share = base.rnPct ?? RN_SHARE, rnTarget = base.icu ? share.icu : share.general;
  const minRn = base.minRn ?? 0;
  const calcRn = proposedSplit !== null || proposedBase === null ? null : up(proposedBase * rnTarget / 100);
  // RN ขั้นต่ำต่อหอ (ค่ามาตรฐาน WISN): ใช้เฉพาะหอที่คำนวณภาระงานจากประเภทผู้ป่วย
  const rnRaisedFrom = calcRn !== null && base.autoWorkload !== null && calcRn < minRn ? calcRn : null;
  const planRn = proposedSplit !== null ? input.proposed_rn ?? 0 : calcRn === null ? null : rnRaisedFrom !== null ? minRn : calcRn;
  const planAide = proposedSplit !== null ? input.proposed_aide ?? 0 : proposedBase === null || planRn === null ? null : Math.max(0, proposedBase - planRn);
  const fb = base.fallback;
  const actualRn = input.actual_rn ?? fb?.rn ?? null, actualAide = input.actual_aide ?? fb?.aide ?? null;
  const actual = sum(actualRn, actualAide);
  const actualSource: ActualSource = input.actual_rn !== null || input.actual_aide !== null ? 'plan' : actual === null ? null : fb?.rnSource ?? 'staff';
  // RN ขั้นต่ำอาจทำให้กรอบรวมเพิ่ม (เช่น คำนวณได้ 5 คน → RN 6)
  const proposed = proposedBase !== null && planRn !== null && planAide !== null ? Math.max(proposedBase, planRn + planAide) : proposedBase;
  const gap = proposed !== null && actual !== null ? proposed - actual : null;
  const gapPct = gap !== null && proposed ? Number((gap / proposed * 100).toFixed(1)) : null;
  const missing: string[] = [], issues: string[] = [];
  if (workload === null && input.minimum_fte === null && proposedSplit === null) missing.push('ภาระงาน/กรอบ');
  if (actual === null) missing.push('จำนวนที่มีจริง');
  if (need !== null && proposed !== null && proposed < up(need)) issues.push(`กรอบที่เสนอต่ำกว่าที่คำนวณได้ (${up(need)})`);
  if (input.minimum_fte !== null && proposed !== null && proposed < input.minimum_fte) issues.push('กรอบที่เสนอต่ำกว่าขั้นต่ำ');
  const rnShare = input.proposed_rn !== null && proposed ? input.proposed_rn / proposed * 100 : null;
  if (rnShare !== null && rnShare < rnTarget) issues.push(`สัดส่วน RN ในกรอบ ${rnShare.toFixed(0)}% ต่ำกว่า ${rnTarget}%`);
  return {
    ...base, ...input, workload: workload === null ? null : Number(workload.toFixed(1)),
    uplift: proposed !== null && workload !== null ? Number((proposed - workload).toFixed(1)) : null,
    proposed, planRn, planAide, rnRaisedFrom, actual, actualRn, actualAide, actualSource,
    actualRnSource: input.actual_rn !== null ? 'plan' : actualRn === null ? null : fb?.rnSource ?? null, gap, gapPct, status: statusOf(gapPct), missing, issues,
    driver: need === null ? null : (input.minimum_fte ?? 0) > (workload ?? 0) ? 'minimum' : 'workload',
  };
}

export const EMPTY_INPUT: PlanInput = {method: null, workload_fte: null, minimum_fte: null, proposed_rn: null, proposed_aide: null, actual_rn: null, actual_aide: null, ot_shifts_per_day: null, note: null};

/** ตรวจค่าที่ส่งมาบันทึก (คืน null ถ้าไม่ถูกต้อง) */
export function parsePlanInput(raw: Record<string, unknown>): PlanInput | null {
  const n = (v: unknown, max: number, int = false) => {
    if (v === null || v === undefined || v === '') return null;
    const x = Number(v);
    if (!Number.isFinite(x) || x < 0 || x > max || (int && !Number.isInteger(x))) return undefined;
    return Math.round(x * 10) / 10;
  };
  const method = raw.method === null || raw.method === '' || raw.method === undefined ? null : isPlanMethod(raw.method) ? raw.method : undefined;
  const out = {
    method,
    workload_fte: n(raw.workload_fte, 2000), minimum_fte: n(raw.minimum_fte, 2000),
    proposed_rn: n(raw.proposed_rn, 2000, true), proposed_aide: n(raw.proposed_aide, 2000, true),
    actual_rn: n(raw.actual_rn, 2000), actual_aide: n(raw.actual_aide, 2000),
    ot_shifts_per_day: n(raw.ot_shifts_per_day, 500),
    note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 500) || null : null,
  };
  return Object.values(out).some(v => v === undefined) ? null : out as PlanInput;
}
