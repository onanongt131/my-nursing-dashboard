import { NextRequest, NextResponse } from 'next/server';
import { currentUser, db, fail, isRecord, unexpected, type AuditUser } from '@/lib/audits/chartServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// KPI Dictionary: อ่านได้ทุกคนที่เข้าสู่ระบบ · แก้ไขได้เฉพาะ admin / หัวหน้าพยาบาล
const BASE = ['id', 'name', 'category', 'dimension', 'strategic_id', 'kpi_type', 'Type', 'operator', 'target_value', 'frequency', 'departments_id', 'parent_id', 'disease_name'];
const DICT = ['definition', 'objective', 'numerator_def', 'denominator_def', 'multiplier', 'unit', 'data_source', 'owner', 'dictionary_updated_at'];
const TEXT_FIELDS = { name: 500, definition: 4000, objective: 2000, numerator_def: 1000, denominator_def: 1000, unit: 100, data_source: 500, owner: 300 } as const;
const OPERATORS = ['>=', '>', '=', '<=', '<'];
const TYPES = ['percent', 'rate', 'count'];
const FREQUENCIES = ['monthly', 'quarterly', 'half-yearly', 'yearly'];
const editor = (u: AuditUser) => u.role === 'admin' || u.role === 'head_nurse';
const missingColumn = (e: unknown) => ['42703', 'PGRST204'].includes(String((e as { code?: string })?.code));

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    const [departments, full] = await Promise.all([
      db().from('departments').select('id,Department'),
      db().from('kpis').select([...BASE, ...DICT, 'sub_strategy'].join(',')).order('id'),
    ]);
    let kpis: { data: unknown[] | null; error: unknown } = full;
    let ready = true;
    if (kpis.error && missingColumn(kpis.error)) {
      // ยังไม่ได้รัน supabase/kpi_dictionary.sql (หรือ kpi_sub_strategy.sql) → อ่านเฉพาะคอลัมน์ที่มี
      kpis = await db().from('kpis').select('*').order('id');
      ready = !!kpis.data?.length && DICT.every((c) => c in (kpis.data![0] as object));
    }
    if (kpis.error) return unexpected(kpis.error);
    if (departments.error) return unexpected(departments.error);
    const names = new Map((departments.data ?? []).map((d: { id: number; Department: string }) => [String(d.id), d.Department]));
    const items = (kpis.data ?? []).map((k: any) => ({ ...k, department_name: k.departments_id == null ? null : names.get(String(k.departments_id)) ?? null }));
    return NextResponse.json({ items, ready, canEdit: editor(user) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    if (!editor(user)) return fail('แก้ไขได้เฉพาะผู้ดูแลระบบหรือหัวหน้าพยาบาล', 403);
    const b = await request.json().catch(() => null);
    if (!isRecord(b)) return fail('ข้อมูลไม่ถูกต้อง');
    const id = Number(b.id);
    if (!Number.isSafeInteger(id) || id <= 0) return fail('ตัวชี้วัดไม่ถูกต้อง');
    const changes: Record<string, unknown> = {};
    for (const [key, max] of Object.entries(TEXT_FIELDS)) {
      if (!(key in b)) continue;
      const v = b[key];
      if (v !== null && typeof v !== 'string') return fail('ข้อความไม่ถูกต้อง');
      const s = typeof v === 'string' ? v.trim() : '';
      if (s.length > max) return fail('ข้อความยาวเกินกำหนด');
      if (key === 'name' && !s) return fail('กรุณาระบุชื่อตัวชี้วัด');
      changes[key] = s || null;
    }
    if ('operator' in b) { const v = b.operator || null; if (v !== null && !OPERATORS.includes(String(v))) return fail('เครื่องหมายเป้าหมายไม่ถูกต้อง'); changes.operator = v; }
    if ('Type' in b) { if (!TYPES.includes(String(b.Type))) return fail('ประเภทค่าไม่ถูกต้อง'); changes.Type = b.Type; }
    if ('frequency' in b) { const v = b.frequency || null; if (v !== null && !FREQUENCIES.includes(String(v))) return fail('ความถี่ไม่ถูกต้อง'); changes.frequency = v; }
    for (const key of ['target_value', 'multiplier'] as const) {
      if (!(key in b)) continue;
      const v = b[key] === '' || b[key] === null ? null : Number(b[key]);
      if (v !== null && !Number.isFinite(v)) return fail('ตัวเลขไม่ถูกต้อง');
      changes[key] = v;
    }
    if (!Object.keys(changes).length) return fail('ไม่มีข้อมูลที่จะบันทึก');
    const dictTouched = Object.keys(changes).some((k) => DICT.includes(k));
    if (dictTouched) changes.dictionary_updated_at = new Date().toISOString();
    const { data, error } = await db().from('kpis').update(changes).eq('id', id).select('id');
    if (error) return missingColumn(error) ? fail('ยังไม่ได้เพิ่มคอลัมน์ KPI Dictionary — รัน supabase/kpi_dictionary.sql ก่อน', 409) : unexpected(error);
    if (!data?.length) return fail('ไม่พบตัวชี้วัด', 404);
    return NextResponse.json({ saved: true, changes });
  } catch (e) { return unexpected(e); }
}
