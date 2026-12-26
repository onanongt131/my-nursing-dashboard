import {NextRequest, NextResponse} from 'next/server';
import {currentUser, db, fail, type AuditUser} from '@/lib/audits/chartServer';
import {WISN_DEFAULT, parseWisnConfig, wisnRequired} from '@/lib/wisn';
import {isIcuUnit} from '@/lib/workforceUnits';
import {isZeroNpUnit, usableNp} from '@/lib/productivityReport';
import {EMPTY_INPUT, computePlanRow, type ActualFallback, isPlanMethod, parsePlanInput, type PlanInput} from '@/lib/staffingPlan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FIRST_DATE = '2025-10-01'; // daily_staffing มีข้อมูลตั้งแต่ 1 ต.ค. 2568 (ปีงบ 2569)
/** กรอกแผนอัตรากำลังได้: ผู้ดูแลระบบ หรือสิทธิ์พิเศษ wisn_edit */
const canEditPlan = (u: AuditUser) => u.role === 'admin' || u.permissions.includes('wisn_edit');
const yearOf = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n >= 2569 && n <= 2600 ? n : null; };
const missingTable = (e: unknown) => /staffing_plan|wisn_|does not exist|schema cache/i.test(String((e as {message?: string})?.message || ''));

async function readAll(build: (from: number, to: number) => PromiseLike<{data: any[] | null; error: unknown}>) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const {data, error} = await build(offset, offset + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return rows;
  }
}

/** แผนอัตรากำลังทุกหน่วยงานของปีงบประมาณ (ข้อมูลรวม ไม่มีรายชื่อ) */
export async function GET(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ', 401);
    const year = yearOf(request.nextUrl.searchParams.get('year'));
    if (!year) return fail('ปีงบประมาณไม่ถูกต้อง');
    const ce = year - 543;
    const fyStart = `${ce - 1}-10-01`, fyEnd = `${ce}-10-01`;
    const start = fyStart < FIRST_DATE ? FIRST_DATE : fyStart;
    const client = db();

    const {data: depts, error: deptError} = await client.from('departments').select('id,Department,"group"').order('id');
    if (deptError) throw deptError;
    const units = (depts ?? []).map(d => ({id: Number(d.id), name: String(d.Department ?? `หน่วยงาน ${d.id}`).trim(), group: String(d.group ?? '').trim()}))
      .filter(d => d.group && d.group !== 'ไม่ระบุกลุ่มงาน');
    const ids = units.map(u => u.id);

    let tableReady = true, saved: Record<string, unknown>[] = [], wisnConfig: unknown = null;
    const [plan, settings, wisnStaff, staff] = await Promise.all([
      client.from('staffing_plan_units').select('*').eq('fiscal_year', year),
      client.from('wisn_settings').select('config').eq('fiscal_year', year).maybeSingle(),
      client.from('wisn_unit_staff').select('department_id,rn_actual').eq('fiscal_year', year),
      readAll((a, b) => client.from('staff').select('*').in('department_id', ids).order('id').range(a, b)),
    ]);
    // RN/ผู้ช่วยมีจริงสำรอง: RN ที่กรอกในแท็บ WISN ก่อน แล้วจึงนับจากรายชื่อเจ้าหน้าที่ (เหมือนหน้า WISN) • ผู้ช่วย = PN/NA/TN
    const wisnRn = new Map((wisnStaff.error ? [] : wisnStaff.data ?? []).map(r => [Number(r.department_id), Number(r.rn_actual)]));
    const staffRn = new Map<number, number>(), staffAide = new Map<number, number>();
    for (const st of staff) {
      if (st.active === false) continue;
      const pos = String(st.position || '').trim().toUpperCase(), id = Number(st.department_id);
      if (pos === 'RN') staffRn.set(id, (staffRn.get(id) ?? 0) + 1);
      else if (['PN', 'NA', 'TN'].includes(pos)) staffAide.set(id, (staffAide.get(id) ?? 0) + 1);
    }
    if (plan.error) { if (!missingTable(plan.error)) throw plan.error; tableReady = false; } else saved = plan.data ?? [];
    if (!settings.error) wisnConfig = settings.data?.config ?? null;
    const config = wisnConfig ? parseWisnConfig(wisnConfig) ?? WISN_DEFAULT : WISN_DEFAULT;

    const staffing = start < fyEnd ? await readAll((a, b) => client.from('daily_staffing')
      .select('department_id,date,np,score_1,score_2,score_3,score_4,score_5,score_gt_5')
      .gte('date', start).lt('date', fyEnd).in('department_id', ids).order('id').range(a, b)) : [];

    // ผู้ป่วยเฉลี่ยต่อวันแต่ละประเภท: เฉลี่ยทุกเวรในวันเดียวกันก่อน แล้วเฉลี่ยทุกวันที่มีข้อมูล (เหมือนหน้า WISN)
    const days = new Map<number, Map<string, {sum: number[]; n: number}>>();
    for (const r of staffing) {
      const c = [r.score_1, r.score_2, r.score_3, r.score_4, r.score_5, r.score_gt_5].map(v => Number(v) || 0);
      if (!c.some(v => v > 0)) continue;
      const byDay = days.get(Number(r.department_id)) ?? new Map();
      const d = byDay.get(r.date) ?? {sum: [0, 0, 0, 0, 0, 0], n: 0};
      c.forEach((v, i) => { d.sum[i] += v; }); d.n++;
      byDay.set(r.date, d); days.set(Number(r.department_id), byDay);
    }
    // Productivity ทั้งปีงบประมาณ: เฉลี่ย NP ที่ใช้ได้ของทุกเวรในวันก่อน แล้วเฉลี่ยทุกวัน (สูตรเดียวกับรายงาน Productivity)
    const zeroOk = new Set(units.filter(u => isZeroNpUnit(u.name)).map(u => u.id));
    const npDays = new Map<number, Map<string, {sum: number; n: number}>>();
    for (const r of staffing) {
      const v = usableNp(r.np, zeroOk.has(Number(r.department_id))); if (v === null) continue;
      const byDay = npDays.get(Number(r.department_id)) ?? new Map();
      const d = byDay.get(r.date) ?? {sum: 0, n: 0}; d.sum += v; d.n++;
      byDay.set(r.date, d); npDays.set(Number(r.department_id), byDay);
    }
    const np = new Map([...npDays].map(([id, byDay]) => [id, Number(([...byDay.values()].reduce((t, d) => t + d.sum / d.n, 0) / byDay.size).toFixed(2))]));
    const byUnit = new Map(saved.map(r => [Number(r.department_id), r]));

    const items = units.map(u => {
      const byDay = [...(days.get(u.id)?.values() ?? [])];
      const icu = isIcuUnit(u.name);
      const census = [0, 1, 2, 3, 4, 5].map(i => byDay.length ? byDay.reduce((t, d) => t + d.sum[i] / d.n, 0) / byDay.length : 0);
      const autoWorkload = byDay.length ? Number(wisnRequired(census, config, icu).total.toFixed(1)) : null;
      const s = byUnit.get(u.id);
      const num = (v: unknown) => v === null || v === undefined ? null : Number(v);
      const input: PlanInput = s ? {
        method: isPlanMethod(s.method) ? s.method : null,
        workload_fte: num(s.workload_fte), minimum_fte: num(s.minimum_fte),
        proposed_rn: num(s.proposed_rn), proposed_aide: num(s.proposed_aide),
        actual_rn: num(s.actual_rn), actual_aide: num(s.actual_aide),
        ot_shifts_per_day: num(s.ot_shifts_per_day), note: typeof s.note === 'string' ? s.note : null,
      } : {...EMPTY_INPUT, method: autoWorkload !== null ? 'patient_class' : null};
      const productivity = np.get(u.id);
      const fallback: ActualFallback = wisnRn.has(u.id)
        ? {rn: wisnRn.get(u.id)!, rnSource: 'wisn', aide: staffAide.get(u.id) ?? null}
        : staffRn.has(u.id) || staffAide.has(u.id) ? {rn: staffRn.get(u.id) ?? null, rnSource: 'staff', aide: staffAide.get(u.id) ?? null} : {rn: null, rnSource: null, aide: null};
      return {...computePlanRow({...u, icu, autoWorkload, productivity: typeof productivity === 'number' && Number.isFinite(productivity) ? productivity : null, fallback, rnPct: config.rnPct, minRn: config.minRn}, input), icu, saved: !!s};
    });

    return NextResponse.json({year, period: {start, end: fyEnd}, tableReady, canEdit: tableReady && canEditPlan(user), items},
      {headers: {'Cache-Control': 'private, no-store'}});
  } catch (error) {
    console.error('Staffing plan read failed', {code: (error as {code?: string})?.code || 'unknown'});
    return fail('อ่านแผนอัตรากำลังไม่สำเร็จ', 500);
  }
}

/** บันทึกแผนของหน่วยงานเดียว (ผู้ดูแลระบบ / สิทธิ์ wisn_edit) */
export async function PUT(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ', 401);
    if (!canEditPlan(user)) return fail('ไม่มีสิทธิ์แก้แผนอัตรากำลัง', 403);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) return fail('ข้อมูลไม่ถูกต้อง');
    const year = yearOf(body.fiscal_year), departmentId = Number(body.department_id);
    if (!year || !Number.isSafeInteger(departmentId) || departmentId <= 0) return fail('ปีงบประมาณหรือหน่วยงานไม่ถูกต้อง');
    const input = parsePlanInput(body);
    if (!input) return fail('ตัวเลขไม่ถูกต้อง (ต้องไม่ติดลบ และกรอบ RN/ผู้ช่วยเป็นจำนวนเต็ม)');
    const client = db(), now = new Date().toISOString();
    // RN มีจริงเก็บที่เดียวกับแท็บ WISN (wisn_unit_staff): กรอกหน้าไหนก็เห็นทั้งสองหน้า • ว่าง = กลับไปนับจากรายชื่อเจ้าหน้าที่
    const rn = input.actual_rn;
    const wisn = rn === null
      ? await client.from('wisn_unit_staff').delete().eq('fiscal_year', year).eq('department_id', departmentId)
      : await client.from('wisn_unit_staff').upsert({fiscal_year: year, department_id: departmentId, rn_actual: rn, updated_by: user.id, updated_at: now});
    if (wisn.error) return fail(missingTable(wisn.error) ? 'ยังไม่ได้สร้างตาราง WISN (รัน supabase/wisn.sql)' : 'บันทึก RN มีจริงไม่สำเร็จ', missingTable(wisn.error) ? 503 : 500);
    const {error} = await client.from('staffing_plan_units').upsert(
      {fiscal_year: year, department_id: departmentId, ...input, actual_rn: null, updated_by: user.id, updated_at: now},
      {onConflict: 'fiscal_year,department_id'});
    if (error) return fail(missingTable(error) ? 'ยังไม่ได้สร้างตาราง staffing_plan_units (รัน supabase/staffing_plan.sql)' : 'บันทึกไม่สำเร็จ', missingTable(error) ? 503 : 500);
    return NextResponse.json({ok: true});
  } catch {
    return fail('บันทึกไม่สำเร็จ', 500);
  }
}
