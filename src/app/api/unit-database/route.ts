import { NextRequest, NextResponse } from 'next/server';
import { canCreate, db, fail, unexpected } from '@/lib/audits/chartServer';
import { applyNurseRule, emptyDb, validRows, type DbContent } from '@/lib/unitDatabase';
import { BUCKET, MISSING, dbContext, missingTable, personnelSelf, readContent, sameName, writeContent } from '@/lib/unitDatabaseServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const q = request.nextUrl.searchParams;
    const c = await dbContext(q.get('department_id'), q.get('kind'), false);
    if (c.error) return c.error;
    let content: DbContent;
    try { content = await readContent(c.id, c.kind); } catch (e) {
      if (missingTable(e)) return NextResponse.json({ ...emptyDb(), ready: false, canEdit: false });
      throw e;
    }
    const self = await personnelSelf(c.user, c.id, c.kind);
    if (self !== null) // บุคลากรทั่วไปเห็นเฉพาะข้อมูลของตนเอง ไม่เห็นไฟล์ของฐานบุคลากร
      return NextResponse.json({ rows: content.rows.filter((r) => sameName(r.name, self)), files: [], ready: true, canEdit: canCreate(c.user, c.id) && !!self, canFiles: false, selfName: self }, { headers: { 'Cache-Control': 'private, no-store' } });
    // ลิงก์ไฟล์ชั่วคราว 1 ชั่วโมง (ไม่เปิดเผย path ถาวร)
    const files = await Promise.all(content.files.map(async (f) => {
      const { data } = await db().storage.from(BUCKET).createSignedUrl(f.path, 3600, { download: f.name });
      const { path: _, ...rest } = f; void _;
      return { ...rest, url: data?.signedUrl ?? null };
    }));
    return NextResponse.json({ rows: content.rows, files, ready: true, canEdit: canCreate(c.user, c.id), canFiles: canCreate(c.user, c.id), selfName: null }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}

/** บันทึกตาราง (ไฟล์คงเดิม) */
export async function PUT(request: NextRequest) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return fail('แหล่งที่มาคำขอไม่ถูกต้อง', 403);
    const raw = await request.text();
    if (raw.length > 600_000) return fail('ข้อมูลมีขนาดใหญ่เกินไป');
    let body: { department_id?: unknown; kind?: unknown; rows?: unknown };
    try { body = JSON.parse(raw); } catch { return fail('รูปแบบข้อมูลไม่ถูกต้อง'); }
    const c = await dbContext(body.department_id, body.kind, true);
    if (c.error) return c.error;
    if (!validRows(c.kind, body.rows)) return fail('รูปแบบข้อมูลไม่ถูกต้อง');
    const rows = body.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)))
      .map((r) => applyNurseRule(c.kind, r)).filter((r) => Object.keys(r).length);
    const self = await personnelSelf(c.user, c.id, c.kind);
    if (self !== null && (!self || rows.length > 1 || rows.some((r) => !sameName(r.name, self)))) return fail('บันทึกได้เฉพาะข้อมูลของตนเอง (ชื่อต้องตรงกับชื่อในบัญชีผู้ใช้)', 403);
    try {
      const old = await readContent(c.id, c.kind);
      let next = rows;
      if (self) { // แทนที่เฉพาะแถวของตนเอง ตำแหน่งเดิม แถวอื่นคงเดิม
        const at = old.rows.findIndex((r) => sameName(r.name, self));
        const rest = old.rows.filter((r) => !sameName(r.name, self));
        next = at < 0 ? [...rest, ...rows] : [...rest.slice(0, at), ...rows, ...rest.slice(at)];
      }
      await writeContent(c.id, c.kind, { rows: next, files: old.files }, c.user.id);
    }
    catch (e) { if (missingTable(e)) return fail(MISSING); throw e; }
    return NextResponse.json({ ok: true });
  } catch (e) { return unexpected(e); }
}
