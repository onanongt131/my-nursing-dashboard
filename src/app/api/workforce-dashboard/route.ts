import { NextRequest, NextResponse } from 'next/server';
import { currentUser, db, fail } from '@/lib/audits/chartServer';
import { isZeroNpUnit, monthlyProductivity, usableNp, type DailyProductivity } from '@/lib/productivityReport';
import { isIcuUnit, workforceUnits } from '@/lib/workforceUnits';
import { isDialysis, isEr } from '@/lib/dialysisStats';
import { dialysisMonthlyNp, erMonthlyNp } from '@/lib/manualProductivity';

export const dynamic = 'force-dynamic';

type Shift = 'night' | 'morning' | 'evening';
// required_staff (อ.ว) = ROUNDUP((ชั่วโมงการพยาบาล/7) × สัดส่วน RN) · สามัญ 70% · ICU 90%
const isIcu = isIcuUnit;
const shiftOf = (raw: unknown): Shift | null => {
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('ดึก') || s.includes('night')) return 'night';
  if (s.includes('เช้า') || s.includes('morning')) return 'morning';
  if (s.includes('บ่าย') || s.includes('evening') || s.includes('afternoon')) return 'evening';
  return null;
};

// สรุปอัตรากำลังรายเดือน (ข้อมูลรวม ไม่มีชื่อผู้ป่วย/บุคลากร) จากสถิติรายเวร daily_staffing
// Productivity ใช้สูตรเดียวกับรายงาน Nursing Productivity; PCS = ค่าเฉลี่ยถ่วงน้ำหนักระดับ 1–6
export async function GET(request: NextRequest) {
  try {
    if (!await currentUser()) return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ', 401);
    const month = request.nextUrl.searchParams.get('month') || '';
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return fail('เดือนไม่ถูกต้อง');
    const [y, m] = month.split('-').map(Number);
    const start = `${month}-01`, end = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    const client = db();

    const { data: depts, error: deptError } = await client.from('departments').select('id,Department,"group"').order('id');
    if (deptError) throw deptError;
    const units = workforceUnits(depts ?? []);
    // ไตเทียมและ ER ไม่มี NP ใน daily_staffing: ดึงมาแสดงด้วยแม้อยู่ในกลุ่มที่ตัดออก
    for (const d of depts ?? []) {
      const id = Number(d.id), name = String(d.Department ?? '');
      if ((isDialysis(name) || isEr(name)) && !units.some((u) => u.id === id)) units.push({ id, name, group: String(d.group ?? '').trim() || 'อื่น ๆ' });
    }
    const ids = new Set(units.map((u) => u.id));

    const rows: Record<string, any>[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await client.from('daily_staffing')
        .select('*')
        .gte('date', start).lt('date', end).order('id').range(offset, offset + 999);
      if (error) throw error;
      rows.push(...(data ?? []).filter((r) => ids.has(Number(r.department_id))));
      if ((data?.length ?? 0) < 1000) break;
    }

    const zeroOk = new Set(units.filter((u) => isZeroNpUnit(u.name)).map((u) => String(u.id)));
    const monthly = new Map(monthlyProductivity(rows as DailyProductivity[], zeroOk).map((r) => [Number(r.department_id), r.np_value]));
    const dialysisIds = units.filter((u) => isDialysis(u.name)).map((u) => u.id);
    for (const r of dialysisIds.length ? await dialysisMonthlyNp(client, dialysisIds, start, end) : []) monthly.set(r.department_id, r.np_value);
    const erUnit = units.find((u) => isEr(u.name));
    const er = erUnit ? await erMonthlyNp(client, erUnit.id, start, end) : null;
    if (erUnit && er?.months[0]) monthly.set(erUnit.id, er.months[0].np_value);
    const erShift = (sh: Shift) => { const key = Object.keys(er?.shifts ?? {}).find((k) => shiftOf(k) === sh); return key ? er!.shifts[key] : null; };
    const items = units.map((u) => {
      const own = rows.filter((r) => Number(r.department_id) === u.id);
      const shifts: Record<Shift, { sum: number; count: number }> = { night: { sum: 0, count: 0 }, morning: { sum: 0, count: 0 }, evening: { sum: 0, count: 0 } };
      let scoreSum = 0, patients = 0, missingNp = 0;
      // WISN ratio: RN ขึ้นเวรจริง ÷ อัตรากำลังที่ต้องมี (required_staff) เฉพาะเวรที่บันทึกทั้งสองค่า
      let rnSum = 0, reqSum = 0, wisnShifts = 0, mixRn = 0, mixAll = 0;
      for (const r of own) {
        const np = usableNp(r.np, isZeroNpUnit(u.name)), sh = shiftOf(r.shift);
        if (np === null) missingNp++; else if (sh) { shifts[sh].sum += np; shifts[sh].count++; }
        const c = [r.score_1, r.score_2, r.score_3, r.score_4, r.score_5, r.score_gt_5].map((v) => Number(v) || 0);
        scoreSum += c.reduce((t, v, i) => t + v * (i + 1), 0);
        patients += c.reduce((t, v) => t + v, 0);
        const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
        const rn = num(r.rn_count), req = num(r.required_staff);
        if (rn !== null && req !== null && req > 0) { rnSum += rn; reqSum += req; wisnShifts++; }
        const others = [r.tn_count, r.pn_count, r.na_count].map(num);
        if (rn !== null && others.some((v) => v !== null)) { const total = rn + others.reduce<number>((t, v) => t + (v ?? 0), 0); if (total > 0) { mixRn += rn; mixAll += total; } }
      }
      const avg = (s: { sum: number; count: number }) => (s.count ? Number((s.sum / s.count).toFixed(2)) : null);
      const icu = isIcu(u.name);
      return {
        ...u,
        icu,
        rnTarget: icu ? 90 : 70,
        np: monthly.get(u.id) ?? null,
        shiftNp: u.id === erUnit?.id ? { night: erShift('night'), morning: erShift('morning'), evening: erShift('evening') }
          : isDialysis(u.name) ? { night: null, morning: null, evening: null }
          : { night: avg(shifts.night), morning: avg(shifts.morning), evening: avg(shifts.evening) },
        pcs: patients > 0 ? Number((scoreSum / patients).toFixed(2)) : null,
        pcsScoreSum: scoreSum,
        pcsPatients: patients,
        shiftsRecorded: own.length,
        rnSum, reqSum, wisnShifts,
        wisnRatio: reqSum > 0 ? Number((rnSum / reqSum).toFixed(2)) : null,
        skillMix: mixAll > 0 ? Number((mixRn / mixAll * 100).toFixed(1)) : null,
        mixRn, mixAll,
        missingNp: isDialysis(u.name) || u.id === erUnit?.id ? 0 : missingNp,
        npSource: isDialysis(u.name) ? 'dialysis' : u.id === erUnit?.id ? 'er' : 'daily_staffing',
      };
    });
    // เปรียบเทียบปีย้อนหลัง: NP เดือนเดียวกันของ 3 ปีงบประมาณก่อนหน้า (nursing_kpi_data ข้อมูลรายเดือนเดิม)
    const fiscal = y + 543 + (m >= 10 ? 1 : 0);
    const years = [fiscal - 1, fiscal - 2, fiscal - 3];
    const history: { fiscalYear: number; np: Record<string, number> }[] = years.map((fiscalYear) => ({ fiscalYear, np: {} }));
    {
      const { data: old, error: oldError } = await client.from('nursing_kpi_data').select('fiscal_year,department_id,np_value').in('fiscal_year', years).eq('month', m).limit(5000);
      if (oldError) console.error('Workforce history read failed', { code: oldError.code });
      for (const row of old ?? []) {
        const v = usableNp(row.np_value);
        const h = history.find((x) => x.fiscalYear === Number(row.fiscal_year));
        if (v !== null && h) h.np[String(row.department_id)] = Number(v.toFixed(2));
      }
    }
    return NextResponse.json({ month, items, history: history.filter((h) => Object.keys(h.np).length > 0) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Workforce dashboard read failed', { code: (error as { code?: string })?.code || 'unknown' });
    return fail('อ่านข้อมูลอัตรากำลังไม่สำเร็จ', 500);
  }
}
