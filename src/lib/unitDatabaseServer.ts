import { canCreate, canRead, currentUser, db, fail, type AuditUser } from '@/lib/audits/chartServer';
import { isDbKind, validFiles, validRows, type DbContent, type DbKind } from '@/lib/unitDatabase';

// ฐานข้อมูลของหน่วยงาน · อ่านได้ทุกคนที่เข้าถึงหน่วยงาน (ฐานบุคลากร: เฉพาะบุคลากรของหน่วยงาน หัวหน้าพยาบาล ผู้ดูแลระบบ) · แก้ไขได้บุคลากรของหน่วยงาน
export const BUCKET = 'unit_databases'; // private bucket: เปิดไฟล์ผ่านลิงก์ชั่วคราวเท่านั้น
export const missingTable = (e: unknown) => ['42P01', 'PGRST205'].includes(String((e as { code?: string })?.code));
export const MISSING = 'ยังไม่มีตาราง unit_databases — รันไฟล์ supabase/unit_databases.sql ใน Supabase ก่อน';
const canView = async (u: AuditUser, id: number, kind: DbKind) => (kind === 'personnel' ? canCreate(u, id) : canRead(u, id));

export async function dbContext(deptValue: unknown, kindValue: unknown, write: boolean) {
  const user = await currentUser();
  if (!user) return { error: fail('กรุณาเข้าสู่ระบบ', 401) };
  const id = Number(deptValue);
  if (!Number.isSafeInteger(id) || id < 1) return { error: fail('หน่วยงานไม่ถูกต้อง') };
  if (!isDbKind(kindValue)) return { error: fail('ฐานข้อมูลไม่ถูกต้อง') };
  if (!await canView(user, id, kindValue)) return { error: fail(kindValue === 'personnel' ? 'ฐานบุคลากรเห็นได้เฉพาะบุคลากรของหน่วยงาน' : 'ไม่มีสิทธิ์หน่วยงานนี้', 403) };
  if (write && !canCreate(user, id)) return { error: fail('ไม่มีสิทธิ์แก้ไขข้อมูลของหน่วยงานนี้', 403) };
  return { user, id, kind: kindValue };
}
export async function readContent(id: number, kind: DbKind): Promise<DbContent> {
  const { data, error } = await db().from('unit_databases').select('content').eq('department_id', id).eq('kind', kind).maybeSingle();
  if (error) throw error;
  const c = data?.content as Partial<DbContent> | undefined;
  return { rows: c && validRows(kind, c.rows) ? c.rows : [], files: c && validFiles(c.files) ? c.files : [] };
}
export async function writeContent(id: number, kind: DbKind, content: DbContent, userId: string) {
  const { error } = await db().from('unit_databases').upsert({ department_id: id, kind, content, updated_by: userId, updated_at: new Date().toISOString() });
  if (error) throw error;
}

