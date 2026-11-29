import { calculateYearlySummary, checkStatus } from '@/utils/kpiCalculations';

export type KpiResult = { value: number; pass: boolean };
export type Perf = { total: number; withData: number; passed: number; score: number | null };

/** เครื่องหมายเป้าหมายที่ใช้จริง: ไม่ระบุและเป้า 0 (เช่น ความคลาดเคลื่อนยา) = ยิ่งน้อยยิ่งดี */
export const effOp = (k: any): string => k?.operator || (Number(k?.target_value) === 0 ? '<=' : '>=');
export const lowerIsBetter = (k: any) => effOp(k).startsWith('<');
export const targetLabel = (k: any) => (k?.target_value == null ? '—' : `${effOp(k).replace('>=', '≥').replace('<=', '≤')} ${k.target_value}`);

/** ผลรายปีของตัวชี้วัด 1 ตัว · null = ยังไม่มีผล */
export function kpiResult(k: any | undefined, year: number): KpiResult | null {
  if (!k) return null;
  const avg = calculateYearlySummary(k.kpi_entries || [], year, k.Type);
  if (avg === '-' || avg === '' || !Number.isFinite(Number(avg))) return null;
  return { value: Number(avg), pass: !!checkStatus(Number(avg), k.target_value, effOp(k)) };
}

export function performance(kpis: any[], year: number): Perf {
  let withData = 0, passed = 0;
  for (const k of kpis) {
    const r = kpiResult(k, year);
    if (!r) continue;
    withData++;
    if (r.pass) passed++;
  }
  return { total: kpis.length, withData, passed, score: withData ? Math.round((passed / withData) * 100) : null };
}

export const fmtNum = (v: number) => Number(v.toFixed(2)).toLocaleString('th-TH', { maximumFractionDigits: 2 });
