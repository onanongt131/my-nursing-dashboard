import { NextRequest, NextResponse } from 'next/server';
import { canRead, currentUser, db, fail, unexpected } from '@/lib/audits/chartServer';
import { aggregateNursingAudits } from '@/lib/audits/report';
import { NQA_DIMS } from '@/lib/nqaKpis';
import { currentFiscalYear, passOf } from '@/lib/nqaEval';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ค่าอัตโนมัติของตัวชี้วัด 6 มิติจาก Audit chart (ปีงบ 2570 ขึ้นไป · เฉพาะที่อนุมัติแล้ว)
// 5-2 ความสมบูรณ์ของบันทึกทางการพยาบาล = คะแนนทั้งฉบับ (A+P+I+E+D/C) ÷ คะแนนเต็ม × 100
// 5-4 การใช้กระบวนการพยาบาล = คะแนน A+P+I+E ÷ คะแนนเต็ม × 100
// ฝ่ายการ (department_id 0): 5-2, 5-4 = ภาพรวมทุกหน่วยงาน · 5-1, 5-3 = ร้อยละของหน่วยงานที่ผ่านเป้าหมายของ 5-2, 5-4
const ALL = ['a', 'p', 'i', 'e', 'd_c'], APIE = ['a', 'p', 'i', 'e'];
const target = (key: string) => NQA_DIMS.flatMap((d) => d.kpis).find((k) => k.key === key)?.target ?? '';
const pct = (rows: Record<string, number>[], groups: string[]) => {
  let s = 0, m = 0;
  for (const r of rows) for (const g of groups) { const max = Number(r[`${g}_max`]), v = Number(r[g]); if (max > 0 && Number.isFinite(v)) { s += v; m += max; } }
  return m > 0 ? (s / m) * 100 : null;
};
const fmt = (v: number) => String(Math.round(v * 100) / 100);

export async function GET(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    const dept = Number(request.nextUrl.searchParams.get('department_id') ?? 0);
    if (!Number.isSafeInteger(dept) || dept < 0) return fail('หน่วยงานไม่ถูกต้อง');
    if (dept > 0 && !await canRead(user, dept)) return fail('ไม่มีสิทธิ์หน่วยงานนี้', 403);
    const last = currentFiscalYear(), records: Record<string, unknown>[] = [];
    for (let offset = 0; ; offset += 1000) {
      let q = db().from('nursing_chart_audits').select('*').eq('status', 'approved').gte('audit_month', `${2570 - 544}-10`).lt('audit_month', `${last - 543}-10`);
      if (dept > 0) q = q.eq('department_id', dept);
      const { data, error } = await q.order('id').range(offset, offset + 999);
      if (error) throw error;
      records.push(...(data ?? []));
      if ((data?.length ?? 0) < 1000) break;
    }
    const items = aggregateNursingAudits(records).items as Record<string, number>[];
    const values: Record<string, Record<number, string>> = {};
    const put = (key: string, year: number, v: number | null) => { if (v !== null) (values[key] ??= {})[year] = fmt(v); };
    for (const year of [...new Set(items.map((r) => Number(r.fiscal_year)))]) {
      const rows = items.filter((r) => Number(r.fiscal_year) === year);
      put('5-2', year, pct(rows, ALL));
      put('5-4', year, pct(rows, APIE));
      if (dept === 0) {
        const units = [...new Set(rows.map((r) => String(r.department_id)))].map((id) => rows.filter((r) => String(r.department_id) === id));
        const share = (key: string, groups: string[]) => { const judged = units.map((u) => pct(u, groups)).filter((v): v is number => v !== null); return judged.length ? (judged.filter((v) => passOf(target(key), fmt(v))).length / judged.length) * 100 : null; };
        put('5-1', year, share('5-2', ALL));
        put('5-3', year, share('5-4', APIE));
      }
    }
    return NextResponse.json({ values }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}
