// สรุปผลตัวชี้วัดแผนยุทธศาสตร์ระดับฝ่ายการพยาบาล จากผลรายเดือนที่หน่วยงานลงในแผนปฏิบัติการ
import { meetsTarget } from '@/lib/unitPlan';

export type UnitRow = { code: string; department_id: number; department: string; year: number; name: string; target: string; monthly: string[] };
export type UnitResult = UnitRow & { value: number | null; text: string; pass: boolean | null; months: number };
export type Mode = 'units' | 'sum' | 'mean';

const num = (v: string) => { const n = Number(v.replace(/[%,\s]/g, '')); return v.trim() && Number.isFinite(n) ? n : null; };
const isCount = (name: string) => /^(จำนวน|อุบัติการณ์)/.test(name.trim());

/** วิธีรวมเป็นผลฝ่ายการ: ตัวชี้วัด "ร้อยละหน่วยงาน…" = ร้อยละของหน่วยงานที่ผ่านเกณฑ์ · จำนวน = รวมทุกหน่วย · อื่น ๆ = ค่าเฉลี่ยของหน่วยงาน */
export function modeOf(planName: string): Mode {
  if (/^ร้อยละ(ของ)?หน่วยงาน|^ร้อยละตำแหน่ง/.test(planName.trim())) return 'units';
  return isCount(planName) ? 'sum' : 'mean';
}

/** ผลทั้งปีของหน่วยงาน: ตัวเลข = รวม (ตัวชี้วัดจำนวน) หรือเฉลี่ย · ข้อความ (ผ่าน/ระดับ) = เดือนล่าสุดที่ลงไว้ */
export function unitResult(r: UnitRow): UnitResult {
  const filled = r.monthly.map((v) => v.trim()).filter(Boolean);
  const nums = filled.map(num).filter((n): n is number => n !== null);
  if (nums.length && nums.length === filled.length) {
    const value = isCount(r.name) ? nums.reduce((a, b) => a + b, 0) : nums.reduce((a, b) => a + b, 0) / nums.length;
    return { ...r, value, text: '', pass: meetsTarget(r.target, String(value)), months: filled.length };
  }
  const last = filled[filled.length - 1] ?? '';
  // เช่น "ระดับ 4" กับเป้าหมาย "ระดับ 3 ขึ้นไป" → เทียบที่ตัวเลข
  const inText = /\d/.test(r.target) ? last.match(/\d+(?:\.\d+)?/)?.[0] : undefined;
  return { ...r, value: num(last) ?? (inText ? Number(inText) : null), text: last, pass: meetsTarget(r.target, inText ?? last), months: filled.length };
}

/** ผลฝ่ายการพยาบาลของตัวชี้วัด 1 ข้อ 1 ปี */
export function deptResult(planName: string, units: UnitResult[]): { value: number | null; mode: Mode; passed?: number; judged?: number } {
  const mode = modeOf(planName);
  if (!units.length) return { value: null, mode };
  if (mode === 'units') { const judged = units.filter((u) => u.pass !== null), passed = judged.filter((u) => u.pass).length; return { value: judged.length ? (passed / judged.length) * 100 : null, mode, passed, judged: judged.length }; }
  const vals = units.map((u) => u.value).filter((v): v is number => v !== null);
  if (!vals.length) return { value: null, mode };
  return { value: mode === 'sum' ? vals.reduce((a, b) => a + b, 0) : vals.reduce((a, b) => a + b, 0) / vals.length, mode };
}
