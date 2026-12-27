import { NextRequest, NextResponse } from 'next/server';
import { canCreate, db, fail, unexpected } from '@/lib/audits/chartServer';
import { applyNurseRule, emptyDb, validRows, type DbContent } from '@/lib/unitDatabase';
import { BUCKET, MISSING, dbContext, missingTable, readContent, writeContent } from '@/lib/unitDatabaseServer';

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
    // ลิงก์ไฟล์ชั่วคราว 1 ชั่วโมง (ไม่เปิดเผย path ถาวร)
    const files = await Promise.all(content.files.map(async (f) => {
      const { data } = await db().storage.from(BUCKET).createSignedUrl(f.path, 3600, { download: f.name });
      const { path: _, ...rest } = f; void _;
      return { ...rest, url: data?.signedUrl ?? null };
    }));
    return NextResponse.json({ rows: content.rows, files, ready: true, canEdit: canCreate(c.user, c.id) }, { headers: { 'Cache-Control': 'private, no-store' } });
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
    try { const old = await readContent(c.id, c.kind); await writeContent(c.id, c.kind, { rows, files: old.files }, c.user.id); }
    catch (e) { if (missingTable(e)) return fail(MISSING); throw e; }
    return NextResponse.json({ ok: true });
  } catch (e) { return unexpected(e); }
}
