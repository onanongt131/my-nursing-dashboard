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
