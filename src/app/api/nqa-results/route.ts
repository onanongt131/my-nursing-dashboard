import { NextRequest, NextResponse } from 'next/server';
import { canCreate, canRead, currentUser, db, fail, isRecord, unexpected } from '@/lib/audits/chartServer';
import { NQA_KEYS } from '@/lib/nqaKpis';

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
  const canEdit = id === 0 ? user.role === 'admin' || user.role === 'head_nurse' : canCreate(user, id);
  return { user, id, canEdit };
}

export async function GET(request: NextRequest) {
  try {
    const s = await scope(request.nextUrl.searchParams.get('department_id'));
    if (s.error) return s.error;
    const { data, error } = await db().from('nqa_kpi_results').select('kpi_key,year,value').eq('department_id', s.id).limit(5000);
    if (error && missingTable(error)) return NextResponse.json({ rows: [], ready: false, canEdit: false });
    if (error) return unexpected(error);
    let bench: { item: string; value: string }[] = [];
    if (s.id === 0) { const b = await db().from('nqa_benchmark').select('item,value').limit(1000); if (!b.error) bench = b.data ?? []; }
    const n = await db().from('nqa_kpi_notes').select('kpi_key,note').eq('department_id', s.id).limit(1000);
    return NextResponse.json({ rows: data ?? [], bench, notes: n.error ? [] : n.data ?? [], ready: true, canEdit: s.canEdit }, { headers: { 'Cache-Control': 'private, no-store' } });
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
    if (b.note === true) { // I: ข้อความรายตัวชี้วัด
      const key = String(b.kpi_key ?? ''), v = typeof b.value === 'string' ? b.value.trim() : '';
      if (!NQA_KEYS.has(key) || v.length > 1000) return fail('ข้อมูลไม่ถูกต้อง');
      const t = db().from('nqa_kpi_notes');
      const { error } = v === '' ? await t.delete().eq('department_id', s.id).eq('kpi_key', key) : await t.upsert({ department_id: s.id, kpi_key: key, note: v, updated_by: s.user.id, updated_at: new Date().toISOString() });
      if (error && missingTable(error)) return fail('ยังไม่มีตาราง nqa_kpi_notes — รันไฟล์ supabase/nqa_kpi_results.sql ใน Supabase อีกครั้ง', 503);
      if (error) return unexpected(error);
      return NextResponse.json({ ok: true });
    }
    if (b.bench === true) { // ค่าเทียบเคียง (เฉพาะฝ่ายการ)
      const item = String(b.item ?? ''), v = typeof b.value === 'string' ? b.value.trim() : '';
      if (s.id !== 0 || !(NQA_KEYS.has(item) || item === '_name' || item === '_year') || v.length > 80 || (item === '_year' && v && !/^25\d{2}$/.test(v))) return fail('ข้อมูลไม่ถูกต้อง');
      const t = db().from('nqa_benchmark');
      const { error } = v === '' ? await t.delete().eq('item', item) : await t.upsert({ item, value: v, updated_by: s.user.id, updated_at: new Date().toISOString() });
      if (error && missingTable(error)) return fail('ยังไม่มีตาราง nqa_benchmark — รันไฟล์ supabase/nqa_kpi_results.sql ใน Supabase อีกครั้ง', 503);
      if (error) return unexpected(error);
      return NextResponse.json({ ok: true });
    }
    const key = String(b.kpi_key ?? ''), year = Number(b.year), value = typeof b.value === 'string' ? b.value.trim() : '';
    if (!NQA_KEYS.has(key) || !Number.isInteger(year) || year < 2560 || year > 2600 || value.length > 40) return fail('ข้อมูลไม่ถูกต้อง');
    const table = db().from('nqa_kpi_results');
    const { error } = value === ''
      ? await table.delete().eq('department_id', s.id).eq('kpi_key', key).eq('year', year)
      : await table.upsert({ department_id: s.id, kpi_key: key, year, value, updated_by: s.user.id, updated_at: new Date().toISOString() });
    if (error && missingTable(error)) return fail(NOT_READY, 503);
    if (error) return unexpected(error);
    return NextResponse.json({ ok: true });
  } catch (e) { return unexpected(e); }
}
