import { NextRequest, NextResponse } from 'next/server';
import { canCreate, canRead, currentUser, db, fail, isRecord, unexpected } from '@/lib/audits/chartServer';
import { NQA_DIMS, NQA_KEYS } from '@/lib/nqaKpis';
import { ratioOf, ratioValue } from '@/lib/nqaEval';

const KPI = new Map(NQA_DIMS.flatMap((d) => d.kpis).map((k) => [k.key, k]));

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ผลตัวชี้วัด 6 มิติรายปี · department_id 0 = ฝ่ายการพยาบาล (อ่าน: ทุกคน · แก้: admin / หัวหน้าพยาบาล)
// หน่วยงาน: อ่านได้ผู้มีสิทธิ์หน่วยงาน · ลงผลได้บุคลากรของหน่วยงาน (admin / หัวหน้าพยาบาลทุกหน่วย)
const missingTable = (e: unknown) => ['42P01', 'PGRST205'].includes(String((e as { code?: string })?.code));
const NOT_READY = 'ยังไม่มีตาราง nqa_kpi_results — รันไฟล์ supabase/nqa_kpi_results.sql ใน Supabase ก่อน';

async function scope(deptValue: unknown) {
  const user = await currentUser();
  if (!user) return { error: fail('กรุณาเข้าสู่ระบบ', 401) };
  const id = Number(deptValue ?? 0);
  if (!Number.isSafeInteger(id) || id < 0) return { error: fail('หน่วยงานไม่ถูกต้อง') };
  if (id > 0 && !await canRead(user, id)) return { error: fail('ไม่มีสิทธิ์หน่วยงานนี้', 403) };
  const canEdit = id === 0 ? user.role !== 'staff' : canCreate(user, id); // ฝ่ายการ: ทุกตำแหน่งยกเว้น staff ลงผลได้
  return { user, id, canEdit };
}

export async function GET(request: NextRequest) {
  try {
    const s = await scope(request.nextUrl.searchParams.get('department_id'));
    if (s.error) return s.error;
    let { data, error }: { data: Record<string, unknown>[] | null; error: unknown } = await db().from('nqa_kpi_results').select('kpi_key,year,value,numerator,denominator').eq('department_id', s.id).limit(5000);
    if (error && String((error as { code?: string }).code) === '42703') ({ data, error } = await db().from('nqa_kpi_results').select('kpi_key,year,value').eq('department_id', s.id).limit(5000)); // ยังไม่ได้เพิ่มคอลัมน์ตัวตั้ง/ตัวหาร
    if (error && missingTable(error)) return NextResponse.json({ rows: [], ready: false, canEdit: false });
    if (error) return unexpected(error);
    let bench: { item: string; value: string }[] = [];
    if (s.id === 0) { const b = await db().from('nqa_benchmark').select('item,value').limit(1000); if (!b.error) bench = b.data ?? []; }
    const ch = s.id > 0 ? await db().from('nqa_unit_kpis').select('kpi_key').eq('department_id', s.id).limit(500) : null;
    const g = await db().from('nqa_kpi_goals').select('kpi_key,value').limit(1000);
    const n = await db().from('nqa_kpi_notes').select('kpi_key,note').eq('department_id', s.id).limit(1000);
    return NextResponse.json({ rows: data ?? [], bench, goals: g.error ? [] : g.data ?? [], canGoal: s.user.role === 'admin', canViewBench: s.user.role !== 'staff', notes: n.error ? [] : n.data ?? [], chosen: ch && !ch.error ? (ch.data ?? []).map((r) => r.kpi_key) : [], ready: true, canEdit: s.canEdit, canBench: s.id === 0 && s.user.role === 'admin' }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}

export async function PUT(request: NextRequest) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return fail('แหล่งที่มาคำขอไม่ถูกต้อง', 403);
    const b = await request.json().catch(() => null);
    if (!isRecord(b)) return fail('ข้อมูลไม่ถูกต้อง');
    const s = await scope(b.department_id);
    if (s.error) return s.error;
    if (!s.canEdit) return fail('ไม่มีสิทธิ์ลงผลตัวชี้วัดนี้', 403);
    if (b.choose === true) { // หน่วยงานเลือก/ยกเลิกข้อย่อยที่ใช้
      const key = String(b.kpi_key ?? '');
      if (s.id === 0 || !NQA_KEYS.has(key)) return fail('ข้อมูลไม่ถูกต้อง');
      const t = db().from('nqa_unit_kpis');
      const { error } = b.on === true ? await t.upsert({ department_id: s.id, kpi_key: key }) : await t.delete().eq('department_id', s.id).eq('kpi_key', key);
      if (error && missingTable(error)) return fail('ยังไม่มีตาราง nqa_unit_kpis — รันไฟล์ supabase/nqa_kpi_results.sql ใน Supabase อีกครั้ง', 503);
      if (error) return unexpected(error);
      return NextResponse.json({ ok: true });
    }
    if (b.note === true) { // I: ข้อความรายตัวชี้วัด
      const key = String(b.kpi_key ?? ''), v = typeof b.value === 'string' ? b.value.trim() : '';
      if (!NQA_KEYS.has(key) || v.length > 1000) return fail('ข้อมูลไม่ถูกต้อง');
      const t = db().from('nqa_kpi_notes');
      const { error } = v === '' ? await t.delete().eq('department_id', s.id).eq('kpi_key', key) : await t.upsert({ department_id: s.id, kpi_key: key, note: v, updated_by: s.user.id, updated_at: new Date().toISOString() });
      if (error && missingTable(error)) return fail('ยังไม่มีตาราง nqa_kpi_notes — รันไฟล์ supabase/nqa_kpi_results.sql ใน Supabase อีกครั้ง', 503);
      if (error) return unexpected(error);
      return NextResponse.json({ ok: true });
    }
    if (b.goal === true) { // Goal ของตัวชี้วัด (admin เท่านั้น · ว่าง = กลับไปใช้ค่าในไฟล์)
      if (s.user.role !== 'admin') return fail('แก้ Goal ได้เฉพาะผู้ดูแลระบบ (admin)', 403);
      const key = String(b.kpi_key ?? ''), v = typeof b.value === 'string' ? b.value.trim() : '';
      if (!NQA_KEYS.has(key) || v.length > 40) return fail('ข้อมูลไม่ถูกต้อง');
      const t = db().from('nqa_kpi_goals');
      const { error } = v === '' || v === KPI.get(key)!.target ? await t.delete().eq('kpi_key', key) : await t.upsert({ kpi_key: key, value: v, updated_by: s.user.id, updated_at: new Date().toISOString() });
      if (error && missingTable(error)) return fail('ยังไม่มีตาราง nqa_kpi_goals — รันไฟล์ supabase/nqa_kpi_results.sql ใน Supabase อีกครั้ง', 503);
      if (error) return unexpected(error);
      return NextResponse.json({ ok: true });
    }
    if (b.bench === true) { // ค่าเทียบเคียง (เฉพาะฝ่ายการ · admin เท่านั้น)
      if (s.user.role !== 'admin') return fail('แก้ค่าเทียบเคียงได้เฉพาะผู้ดูแลระบบ (admin)', 403);
      const item = String(b.item ?? ''), v = typeof b.value === 'string' ? b.value.trim() : '';
      if (s.id !== 0 || !(NQA_KEYS.has(item) || item === '_name' || item === '_year' || item === '_show') || v.length > 80 || (item === '_year' && v && !/^25\d{2}$/.test(v)) || (item === '_show' && v !== '' && v !== '1')) return fail('ข้อมูลไม่ถูกต้อง');
      const t = db().from('nqa_benchmark');
      const { error } = v === '' ? await t.delete().eq('item', item) : await t.upsert({ item, value: v, updated_by: s.user.id, updated_at: new Date().toISOString() });
      if (error && missingTable(error)) return fail('ยังไม่มีตาราง nqa_benchmark — รันไฟล์ supabase/nqa_kpi_results.sql ใน Supabase อีกครั้ง', 503);
      if (error) return unexpected(error);
      return NextResponse.json({ ok: true });
    }
    const key = String(b.kpi_key ?? ''), year = Number(b.year);
    let value = typeof b.value === 'string' ? b.value.trim() : '';
    if (!NQA_KEYS.has(key) || !Number.isInteger(year) || year < 2560 || year > 2600 || value.length > 40) return fail('ข้อมูลไม่ถูกต้อง');
    const ratio = ratioOf(KPI.get(key)!);
    const hasNd = b.numerator !== undefined && b.numerator !== null && b.numerator !== '' && b.denominator !== undefined && b.denominator !== null && b.denominator !== '';
    const n = Number(b.numerator), d = Number(b.denominator);
    if (hasNd) {
      if (!ratio || !Number.isFinite(n) || !Number.isFinite(d) || n < 0 || d <= 0 || n > 1e9 || d > 1e9) return fail('ตัวตั้ง/ตัวหารไม่ถูกต้อง (ตัวหารต้องมากกว่า 0)');
      value = ratioValue(n, d, ratio.mult);
    } else if (ratio && s.id > 0 && value !== '' && value.toUpperCase() !== 'NA') return fail('ตัวชี้วัดนี้ต้องลงตัวตั้งและตัวหาร');
    const table = db().from('nqa_kpi_results');
    const row: Record<string, unknown> = { department_id: s.id, kpi_key: key, year, value, updated_by: s.user.id, updated_at: new Date().toISOString() };
    if (hasNd) Object.assign(row, { numerator: n, denominator: d });
    let { error } = value === ''
      ? await table.delete().eq('department_id', s.id).eq('kpi_key', key).eq('year', year)
      : await table.upsert(hasNd ? row : { ...row, numerator: null, denominator: null });
    if (error && String((error as { code?: string }).code) === '42703' || (error && /numerator|denominator/.test(String((error as { message?: string }).message)))) {
      if (hasNd) return fail('ยังไม่มีคอลัมน์ตัวตั้ง/ตัวหาร — รันไฟล์ supabase/nqa_kpi_results.sql ใน Supabase อีกครั้ง', 503);
      ({ error } = await table.upsert(row));
    }
    if (error && missingTable(error)) return fail(NOT_READY, 503);
    if (error) return unexpected(error);
    return NextResponse.json({ ok: true });
  } catch (e) { return unexpected(e); }
}
