// คำนวณผลผ่าน/ไม่ผ่าน และแนวโน้ม (trend) ของตัวชี้วัด 6 มิติ
import { meetsTarget } from '@/lib/unitPlan';

/** ค่าตัวเลขของผล เช่น "83.4", "4.9%" · NA / ว่าง / ข้อความ = null */
export function numOf(v: string | undefined | null): number | null {
  const s = String(v ?? '').trim().replace(/,/g, '').replace(/%$/, '');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}
/** ค่าน้อยดีกว่า: เป้าหมาย ≤ / < หรือเป็น 0 */
export function lowerBetter(target: string): boolean {
  const t = target.trim();
  return /^(≤|<=|<)/.test(t) || /^0(\s|$)/.test(t) || /^เท่ากับ 0/.test(t);
}
/** ผ่านเป้าหมาย: เป้าหมาย 100% = ค่า ≥ 100 · อื่น ๆ ใช้กติกาเดียวกับแผนปฏิบัติการ */
export function passOf(target: string, value: string): boolean | null {
  const n = numOf(value);
  if (n === null || !target.trim()) return null;
  const t = target.trim();
  if (/^\d+(\.\d+)?%$/.test(t)) return n >= Number(t.replace('%', '')); // เช่น 100% = ต้องได้ 100
  return meetsTarget(t.replace(/^เท่ากับ\s*/, ''), String(n));
}
export type Trend = { dir: 'up' | 'down' | 'flat'; good: boolean | null; label: string; points: { year: number; v: number }[] } | null;
/** แนวโน้มจากปีแรกถึงปีล่าสุดที่มีผล (ต้องมีอย่างน้อย 2 ปี) */
export function trendOf(target: string, points: { year: number; v: number }[]): Trend {
  if (points.length < 2) return null;
  const first = points[0].v, last = points[points.length - 1].v, diff = last - first;
  if (Math.abs(diff) < 1e-9) return { dir: 'flat', good: null, label: 'คงที่', points };
  const dir = diff > 0 ? 'up' : 'down', good = lowerBetter(target) ? diff < 0 : diff > 0;
  return { dir, good, label: good ? 'ดีขึ้น' : 'แย่ลง', points };
}
/** ปีงบประมาณปัจจุบัน (พ.ศ.) */
export function currentFiscalYear(d = new Date()) { return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0); }

/** ตัวชี้วัดที่คำนวณอัตโนมัติจากข้อมูลในระบบ (ระดับฝ่ายการ) */
/** org = ใช้ในหน้าฝ่ายการ · unit = ใช้ในหน่วยงาน */
export const NQA_AUTO: Record<string, { note: string; org: boolean; unit: boolean }> = {
  '2-1': { note: 'คำนวณจากหน้า Nursing Productivity: หน่วยงานที่ค่าเฉลี่ยทั้งปีอยู่ในเกณฑ์ 90–110 ÷ หน่วยงานทั้งหมดที่มีข้อมูล × 100', org: true, unit: false },
  '5-1': { note: 'คำนวณจาก Audit chart: หน่วยงานที่ความสมบูรณ์ของบันทึก (ข้อ 1.1) ผ่านเป้าหมาย ÷ หน่วยงานที่มีผล Audit × 100', org: true, unit: false },
  '5-2': { note: 'คำนวณจาก Audit chart: คะแนนบันทึกทั้งฉบับ (A+P+I+E+D/C) ÷ คะแนนเต็มทั้งฉบับ × 100 · ปี 2567–2569 จากข้อมูลเดิม audit_chart_data (A+P+I+E+N+D/C)', org: true, unit: true },
  '5-3': { note: 'คำนวณจาก Audit chart: หน่วยงานที่อัตราการใช้กระบวนการพยาบาล (ข้อ 2.1) ผ่านเป้าหมาย ÷ หน่วยงานที่มีผล Audit × 100', org: true, unit: false },
  '4-7': { note: 'สรุปรวมจากข้อย่อย: ค่าเฉลี่ยของ ACLS และ PALS', org: true, unit: true },
  '4-13': { note: 'สรุปรวมจากข้อย่อย: ค่าเฉลี่ยของข้อย่อยที่มีผล', org: true, unit: true },
  '4-17': { note: 'สรุปรวมจากข้อย่อย: ค่าเฉลี่ยของมาตรฐานรายโรคที่มีผล', org: true, unit: true },
  '6-46': { note: 'สรุปรวมจากข้อย่อย: ค่าเฉลี่ยของผู้ป่วยรายโรค/กลุ่มที่มีผล', org: true, unit: true },
  '1-1': { note: 'คำนวณจากตัวชี้วัดแผนยุทธศาสตร์ (แผนเดิม) ยุทธศาสตร์ที่ 1, 4, 5: จำนวนตัวชี้วัดที่ผ่านเป้า ÷ ตัวชี้วัดที่มีผล × 100 (ปี 2567–2569)', org: true, unit: false },
  '6-32': { note: 'ปี 2570 ดึงจากข้อมูล IV care ที่ลงไว้: Phlebitis ระดับ 3–4 ÷ จำนวนตำแหน่ง IV × 100', org: true, unit: true },
  '6-33': { note: 'ปี 2570 ดึงจากข้อมูล IV care ที่ลงไว้: Extravasation ÷ จำนวนตำแหน่ง IV × 100', org: true, unit: true },
  '6-35': { note: 'ปี 2570 ดึงจากข้อมูล IV care ที่ลงไว้: Infiltration ÷ จำนวนตำแหน่ง IV × 100', org: true, unit: true },
  '2-2': { note: 'คำนวณจากแผนงบประมาณ + วันนอน: หน่วยงานที่ลงแผนงบครบ (ค่าแรง + ค่าวัสดุ) และมีวันนอน = คิดต้นทุนแล้ว · ฝ่ายการ = หน่วยงานที่คิดต้นทุน ÷ หน่วยงานที่มีวันนอน × 100 · หน่วยงาน = 100 (คิดแล้ว) / 0 · ใต้ค่า = ต้นทุนรวม/วันนอน', org: true, unit: true },
  '6-2': { note: 'คำนวณจากข้อมูล Re-admit ที่หน่วยงานลง: จำนวนราย ÷ จำหน่ายเดือนก่อน × 100', org: true, unit: true },
  '5-4': { note: 'คำนวณจาก Audit chart: คะแนน A+P+I+E ÷ คะแนนเต็มของ A+P+I+E × 100 · ปี 2567–2569 จากข้อมูลเดิม', org: true, unit: true },
};
/** ข้อหลักที่สรุปรวมจากข้อย่อย (ค่าเฉลี่ยของข้อย่อยที่มีผลในปีนั้น) */
export const NQA_ROLLUP = new Set(['4-7', '4-13', '4-17', '6-46']);
/** ร้อยละของหน่วยงานที่ Productivity เฉลี่ยทั้งปีอยู่ในช่วง 90–110 (ค่าเฉลี่ยรายเดือนเหมือนหน้า Productivity) */
export function npInRangePercent(items: { department_name?: string; month?: unknown; np_value?: unknown }[], year: number, nameOf: (n: string, y: string) => string): { value: string; detail: string } | null {
  const byDept = new Map<string, Map<number, number>>();
  for (const e of items) {
    if (typeof e.np_value !== 'number' || !Number.isFinite(e.np_value)) continue;
    const name = nameOf(e.department_name || 'ไม่ระบุหน่วยงาน', String(year));
    if (!byDept.has(name)) byDept.set(name, new Map());
    byDept.get(name)!.set(Number(e.month), e.np_value);
  }
  const annual = [...byDept.values()].map((m) => [...m.values()]).filter((v) => v.length).map((v) => v.reduce((a, b) => a + b, 0) / v.length);
  if (!annual.length) return null;
  const ok = annual.filter((a) => Math.round(a * 10) / 10 >= 90 && Math.round(a * 10) / 10 <= 110).length;
  return { value: String(Math.round((ok / annual.length) * 1000) / 10), detail: `${ok}/${annual.length}` };
}

/** ตัวชี้วัดแบบสัดส่วน (สูตรมีตัวหาร): ตัวคูณ และคำอธิบายตัวตั้ง/ตัวหารจากสูตร · null = ไม่ใช่สัดส่วน (นับจำนวน ฯลฯ) */
/** ตัวชี้วัดที่ต้องลงตัวตั้ง/ตัวหาร: ชื่อขึ้นต้น ร้อยละ / อัตรา (ชื่อขึ้นต้น จำนวน = ลงค่าเดียว) */
export function ratioOf(k: { formula: string; name?: string }): { mult: number; num: string; den: string } | null {
  const name = (k.name ?? '').trim();
  if (/^(จำนวน|ระยะเวลา|ค่าเฉลี่ย|คะแนน)/.test(name)) return null;
  const rate = /^(ร้อยละ|อัตรา)/.test(name);
  const per = name.match(/ต่อ\s*([\d,]+)/);
  const generic = rate ? { mult: per ? Number(per[1].replace(/,/g, '')) : /^ร้อยละ/.test(name) ? 100 : 100, num: 'ตัวตั้ง', den: 'ตัวหาร' } : null;
  const f = k.formula.replace(/\s+/g, ' ').replace(/และ\/หรือ/g, 'และหรือ').trim();
  if (!rate && k.name !== undefined) return null;
  const m = f.match(/[x×]\s*([\d,]+)/i);
  const from = m ? (m.index ?? 0) + m[0].length : 0;
  let i = f.slice(from).search(/[/÷]/);
  if (i < 0 && from) i = f.search(/[/÷]/); else if (i >= 0) i += from;
  if (i < 0) return generic;
  const mult = m ? Number(m[1].replace(/,/g, '')) || 100 : 100;
  const clean = (t: string) => t.replace(/[x×]\s*[\d,]+/i, '').replace(/^[\s(]+|[\s)]+$/g, '').trim();
  return { mult, num: clean(f.slice(0, i)), den: clean(f.slice(i + 1)) };
}
export const ratioValue = (n: number, d: number, mult: number) => String(Math.round((n / d) * mult * 100) / 100);

/** ค่าอัตโนมัติเฉพาะปี 2570 · ปีก่อนหน้ายังลงผลเองได้ */
export const NQA_AUTO_2570_ONLY = new Set(['6-32', '6-33', '6-35']);
