import { NextRequest, NextResponse } from 'next/server';
import { db, fail, unexpected } from '@/lib/audits/chartServer';
import { FILE_TYPES, MAX_FILE_BYTES, MAX_FILES, type DbFile } from '@/lib/unitDatabase';
import { BUCKET, MISSING, dbContext, missingTable, readContent, writeContent, personnelSelf } from '@/lib/unitDatabaseServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// แนบไฟล์ / ลบไฟล์ของฐานข้อมูลหน่วยงาน (บุคลากรของหน่วยงาน)
export async function POST(request: NextRequest) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return fail('แหล่งที่มาคำขอไม่ถูกต้อง', 403);
    if (Number(request.headers.get('content-length') || 0) > MAX_FILE_BYTES + 200_000) return fail('ไฟล์ต้องไม่เกิน 4 MB', 413);
    const form = await request.formData();
    const c = await dbContext(form.get('department_id'), form.get('kind'), true);
    if (c.error) return c.error;
    if (await personnelSelf(c.user, c.id, c.kind) !== null) return fail('ไฟล์ของฐานบุคลากรจัดการได้เฉพาะหัวหน้าหน่วยงาน', 403);
    const file = form.get('file');
    if (!(file instanceof File) || !file.size) return fail('กรุณาเลือกไฟล์');
    if (file.size > MAX_FILE_BYTES) return fail('ไฟล์ต้องไม่เกิน 4 MB');
    const name = file.name.replace(/[\\/\u0000-\u001f]/g, '_').slice(-150) || 'file';
    const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase();
    const type = FILE_TYPES[ext];
    if (!type) return fail('แนบได้เฉพาะ PDF, รูป (PNG/JPG), Excel, Word, PowerPoint หรือ CSV');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!type.magic(bytes)) return fail('เนื้อหาไฟล์ไม่ตรงกับนามสกุลไฟล์');
    const title = String(form.get('title') ?? '').trim().slice(0, 200) || name.replace(/\.[^.]+$/, '');
    let content;
    try { content = await readContent(c.id, c.kind); } catch (e) { if (missingTable(e)) return fail(MISSING); throw e; }
    if (content.files.length >= MAX_FILES) return fail(`แนบได้ไม่เกิน ${MAX_FILES} ไฟล์ต่อฐานข้อมูล`);
    const id = crypto.randomUUID(), path = `unit-db/${c.id}/${c.kind}/${id}.${ext}`;
    const { error } = await db().storage.from(BUCKET).upload(path, bytes, { contentType: type.mime, upsert: false });
    if (error) return fail(`อัปโหลดไม่สำเร็จ กรุณาตรวจ Storage bucket ${BUCKET}`, 503);
    const entry: DbFile = { id, title, name, path, size: file.size, type: type.mime, uploadedAt: new Date().toISOString() };
    try { await writeContent(c.id, c.kind, { ...content, files: [entry, ...content.files] }, c.user.id); }
    catch (e) { await db().storage.from(BUCKET).remove([path]); throw e; }
    return NextResponse.json({ ok: true, id });
  } catch (e) { return unexpected(e); }
}

export async function DELETE(request: NextRequest) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return fail('แหล่งที่มาคำขอไม่ถูกต้อง', 403);
    const q = request.nextUrl.searchParams;
    const c = await dbContext(q.get('department_id'), q.get('kind'), true);
    if (c.error) return c.error;
    if (await personnelSelf(c.user, c.id, c.kind) !== null) return fail('ไฟล์ของฐานบุคลากรจัดการได้เฉพาะหัวหน้าหน่วยงาน', 403);
    const fileId = q.get('id') ?? '';
    let content;
    try { content = await readContent(c.id, c.kind); } catch (e) { if (missingTable(e)) return fail(MISSING); throw e; }
    const target = content.files.find((f) => f.id === fileId);
    if (!target) return fail('ไม่พบไฟล์', 404);
    await writeContent(c.id, c.kind, { ...content, files: content.files.filter((f) => f.id !== fileId) }, c.user.id);
    await db().storage.from(BUCKET).remove([target.path]);
    return NextResponse.json({ ok: true });
  } catch (e) { return unexpected(e); }
}
