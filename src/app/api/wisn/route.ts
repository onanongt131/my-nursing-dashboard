import { NextRequest, NextResponse } from 'next/server';
import { currentUser, db, fail, type AuditUser } from '@/lib/audits/chartServer';
import { WISN_DEFAULT, parseWisnConfig, wisnRequired } from '@/lib/wisn';
import { isIcuUnit, workforceUnits } from '@/lib/workforceUnits';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FIRST_MONTH = '2025-10'; // daily_staffing มีข้อมูลตั้งแต่ 1 ต.ค. 2568 (ปีงบ 2569)
const missingTable = (e: unknown) => /wisn_|does not exist|schema cache/i.test(String((e as { message?: string })?.message || ''));
/** แก้ค่ามาตรฐานและจำนวน RN ได้: ผู้ดูแลระบบ หรือผู้ได้รับสิทธิ์พิเศษ wisn_edit */
const WISN_EDIT = 'wisn_edit';
const canEditWisn = (u: AuditUser) => u.role === 'admin' || u.permissions.includes(WISN_EDIT);
const yearOf = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n >= 2569 && n <= 2600 ? n : null; };

async function readAll(build: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: unknown }>) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await build(offset, offset + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return rows;
  }
}

/** WISN รายหน่วยงาน: ภาระงานเฉลี่ยตั้งแต่ต้นปีงบประมาณถึงเดือนที่เลือก (ข้อมูลรวม ไม่มีรายชื่อ) */
export async function GET(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ', 401);
    const sp = request.nextUrl.searchParams;
    const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
    const addMonths = (ym: string, n: number) => { const [yy, mm] = ym.split('-').map(Number); const t = yy * 12 + (mm - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
    // ช่วงเวลา: ค่าเริ่มต้น = ต้นปีงบถึงเดือนที่เลือก · กำหนดเอง = from (เดือนเริ่มต้น) + months (1–12 เดือน) ข้ามปีงบได้
    const from = sp.get('from') || '', months = Number(sp.get('months') || 0);
    const custom = !!from;
    if (custom && (!MONTH.test(from) || !Number.isInteger(months) || months < 1 || months > 12)) return fail('ช่วงเวลาไม่ถูกต้อง');
    const month = custom ? addMonths(from, months - 1) : sp.get('month') || '';
    if (!MONTH.test(month)) return fail('เดือนไม่ถูกต้อง');
    const [y, m] = month.split('-').map(Number);
    const fiscalYear = (m >= 10 ? y + 1 : y) + 543;
    const fyStart = custom ? `${from}-01` : `${m >= 10 ? y : y - 1}-10-01`;
    const start = fyStart < `${FIRST_MONTH}-01` ? `${FIRST_MONTH}-01` : fyStart;
    const end = `${addMonths(month, 1)}-01`;
    const client = db();

    const { data: depts, error: deptError } = await client.from('departments').select('id,Department,"group"').order('id');
    if (deptError) throw deptError;
    const units = workforceUnits(depts ?? []);
    const ids = units.map((u) => u.id);

    let saved: Record<string, unknown> | null = null, rnRows: any[] = [], tableReady = true;
    const [settings, unitStaff] = await Promise.all([
      client.from('wisn_settings').select('config,updated_at').eq('fiscal_year', fiscalYear).maybeSingle(),
      client.from('wisn_unit_staff').select('department_id,rn_actual,updated_at').eq('fiscal_year', fiscalYear),
    ]);
    if (settings.error || unitStaff.error) {
      if (!missingTable(settings.error || unitStaff.error)) throw settings.error || unitStaff.error;
      tableReady = false;
    } else { saved = (settings.data?.config as Record<string, unknown>) ?? null; rnRows = unitStaff.data ?? []; }
    const config = saved ? parseWisnConfig(saved) ?? WISN_DEFAULT : WISN_DEFAULT;

    const [staffing, staff] = await Promise.all([
      readAll((a, b) => client.from('daily_staffing').select('*')
        .gte('date', start).lt('date', end).in('department_id', ids).order('id').range(a, b)),
      readAll((a, b) => client.from('staff').select('*').in('department_id', ids).order('id').range(a, b)),
    ]);

    // ผู้ป่วยเฉลี่ยต่อวันแต่ละประเภท (1–5 และมากกว่า 5 แยกจากประเภท 5): เฉลี่ยทุกเวรในวันเดียวกันก่อน แล้วเฉลี่ยทุกวันที่มีข้อมูล
    const days = new Map<number, Map<string, { sum: number[]; n: number }>>();
    for (const r of staffing) {
      const c = [r.score_1, r.score_2, r.score_3, r.score_4, r.score_5, r.score_gt_5].map((v) => Number(v) || 0);
      if (!c.some((v) => v > 0)) continue;
      const byDay = days.get(Number(r.department_id)) ?? new Map();
      const d = byDay.get(r.date) ?? { sum: [0, 0, 0, 0, 0, 0], n: 0 };
      c.forEach((v, i) => { d.sum[i] += v; }); d.n++;
      byDay.set(r.date, d); days.set(Number(r.department_id), byDay);
    }
    const staffRn = new Map<number, number>();
    for (const s of staff) if (String(s.position || '').toUpperCase() === 'RN' && s.active !== false) staffRn.set(Number(s.department_id), (staffRn.get(Number(s.department_id)) ?? 0) + 1);
    const manual = new Map(rnRows.map((r) => [Number(r.department_id), Number(r.rn_actual)]));

    const items = units.map((u) => {
      const byDay = [...(days.get(u.id)?.values() ?? [])];
      const census = [0, 1, 2, 3, 4, 5].map((i) => (byDay.length ? byDay.reduce((t, d) => t + d.sum[i] / d.n, 0) / byDay.length : 0));
      const icu = isIcuUnit(u.name);
      const req = byDay.length ? wisnRequired(census, config, icu) : null;
      // อัตรากำลังปัดเศษขึ้นเป็นจำนวนคน (กันค่าทศนิยมคลาดเคลื่อน เช่น 20.0000001)
      const up = (v: number) => Math.ceil(v - 1e-9);
      // RN ที่ต้องมี = อัตรากำลังที่ต้องมี (ปัดเป็นคน) × สัดส่วน RN แล้วปัดขึ้น • ตรงกับกรอบ RN ในหน้าแผนอัตรากำลังประจำปี
      const needTotal = req ? up(req.total) : null;
      const calcRn = needTotal === null ? null : up(needTotal * (icu ? config.rnPct.icu : config.rnPct.general) / 100);
      // RN ขั้นต่ำต่อหอ (ค่าเริ่มต้น 6 คน)
      const needRn = calcRn === null ? null : Math.max(calcRn, config.minRn);
      const rnActual = manual.has(u.id) ? manual.get(u.id)! : staffRn.get(u.id) ?? null;
      const ratio = needRn && rnActual !== null ? rnActual / needRn : null;
      return {
        ...u, icu, daysWithData: byDay.length,
        census: census.map((v) => Number(v.toFixed(2))),
        patients: Number(census.reduce((t, v) => t + v, 0).toFixed(1)),
        nursingHours: req ? Number(req.nursingHours.toFixed(1)) : null,
        requiredTotal: needTotal === null || needRn === null ? needTotal : Math.max(needTotal, needRn),
        requiredRn: needRn,
        rnRaisedFrom: calcRn !== null && calcRn < config.minRn ? calcRn : null,
        rnActual, rnSource: manual.has(u.id) ? 'manual' : staffRn.has(u.id) ? 'staff' : null,
        staffRn: staffRn.get(u.id) ?? null,
        ratio: ratio === null ? null : Number(ratio.toFixed(2)),
        gap: needRn !== null && rnActual !== null ? rnActual - needRn : null,
        canEdit: tableReady && canEditWisn(user),
      };
    });
    return NextResponse.json({
      month, fiscalYear, period: { start, end, requestedStart: fyStart, firstDataMonth: FIRST_MONTH }, range: custom ? { from, months } : null, config, configSaved: !!saved, tableReady,
      canEditConfig: tableReady && canEditWisn(user), items,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('WISN read failed', { code: (error as { code?: string })?.code || 'unknown' });
    return fail('อ่านข้อมูล WISN ไม่สำเร็จ', 500);
  }
}

/** บันทึกค่ามาตรฐาน หรือ RN ที่มีจริงของหน่วยงาน (ผู้ดูแลระบบ / สิทธิ์ wisn_edit) */
export async function PUT(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับอนุมัติ', 401);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const fiscalYear = yearOf(body?.fiscal_year);
    if (!body || fiscalYear === null) return fail('ปีงบประมาณไม่ถูกต้อง');
    const client = db(), now = new Date().toISOString();

    if ('config' in body) {
      if (!canEditWisn(user)) return fail('ไม่มีสิทธิ์แก้ค่ามาตรฐาน WISN', 403);
      if (body.config === null) {
        const { error } = await client.from('wisn_settings').delete().eq('fiscal_year', fiscalYear);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      const config = parseWisnConfig(body.config, true);
      if (!config) return fail('ค่ามาตรฐานไม่ถูกต้อง');
      const { error } = await client.from('wisn_settings').upsert({ fiscal_year: fiscalYear, config, updated_by: user.id, updated_at: now });
      if (error) throw error;
      return NextResponse.json({ ok: true, config });
    }

    const departmentId = Number(body.department_id);
    if (!Number.isSafeInteger(departmentId) || departmentId <= 0) return fail('หน่วยงานไม่ถูกต้อง');
    if (!canEditWisn(user)) return fail('ไม่มีสิทธิ์แก้จำนวน RN', 403);
    if (body.rn_actual === null || body.rn_actual === '') {
      const { error } = await client.from('wisn_unit_staff').delete().eq('fiscal_year', fiscalYear).eq('department_id', departmentId);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }
    const rn = Number(body.rn_actual);
    if (!Number.isFinite(rn) || rn < 0 || rn > 500) return fail('จำนวน RN ไม่ถูกต้อง');
    const { error } = await client.from('wisn_unit_staff').upsert({ fiscal_year: fiscalYear, department_id: departmentId, rn_actual: rn, updated_by: user.id, updated_at: now });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (missingTable(error)) return fail('ยังไม่ได้สร้างตาราง WISN กรุณารัน supabase/wisn.sql', 503);
    console.error('WISN save failed', { code: (error as { code?: string })?.code || 'unknown' });
    return fail('บันทึกข้อมูล WISN ไม่สำเร็จ', 500);
  }
}
