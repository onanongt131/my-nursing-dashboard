import { NextRequest, NextResponse } from 'next/server';
import { canApprove, canCreate, canRead, currentUser, db, fail, unexpected, type AuditUser } from '@/lib/audits/chartServer';
import { BUDGET_KINDS, SALARY_KINDS, emptyDoc, personKey, validDoc, withSalary, type BudgetKind, type ExpenseDoc, type PeopleDoc } from '@/lib/unitBudget';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// แผนงบประมาณของหน่วยงาน
// · expense / supplies / repairs: อ่านได้ทุกคนที่เข้าถึงหน่วยงาน · แก้ไขได้บุคลากรของหน่วยงาน
// · salary / wage (เงินเดือนรายคน): อ่านและแก้ไขได้ทั้งหมดเฉพาะหัวหน้าหน่วยงาน admin และหัวหน้าพยาบาล
//   บุคลากรของหน่วยงานเห็นและแก้ได้เฉพาะแถวที่ชื่อตรงกับชื่อในบัญชีของตนเอง (profiles.full_name)
const MAX_BYTES = 400_000;
const missingTable = (e: unknown) => ['42P01', 'PGRST205'].includes(String((e as { code?: string })?.code));
const isKind = (v: unknown): v is BudgetKind => typeof v === 'string' && (BUDGET_KINDS as readonly string[]).includes(v);
const canSalary = (u: AuditUser, id: number) => canApprove(u, id);
/** ชื่อของบุคลากรที่เห็นเฉพาะแถวตนเองในหน้าเงินเดือน (null = ไม่ใช่กรณีนี้) */
async function selfName(u: AuditUser, id: number): Promise<string | null> {
  if (canSalary(u, id) || !canCreate(u, id)) return null;
  const { data } = await db().from('profiles').select('full_name').eq('id', u.id).maybeSingle();
  const name = String((data as { full_name?: string } | null)?.full_name ?? '').trim();
  return personKey(name) ? name : null;
}
const mine = (doc: PeopleDoc | null, name: string): PeopleDoc => ({ people: (doc?.people ?? []).filter((p) => personKey(p.name) === personKey(name)) });

async function context(deptValue: unknown, yearValue: unknown) {
  const user = await currentUser();
  if (!user) return { error: fail('กรุณาเข้าสู่ระบบ', 401) };
  const id = Number(deptValue), year = Number(yearValue);
  if (!Number.isSafeInteger(id) || id < 1) return { error: fail('หน่วยงานไม่ถูกต้อง') };
  if (!Number.isInteger(year) || year < 2560 || year > 2600) return { error: fail('ปีงบประมาณไม่ถูกต้อง') };
  if (!await canRead(user, id)) return { error: fail('ไม่มีสิทธิ์หน่วยงานนี้', 403) };
  return { user, id, year };
}

export async function GET(request: NextRequest) {
  try {
    const q = request.nextUrl.searchParams;
    const kind = q.get('kind');
    if (!isKind(kind)) return fail('ชนิดข้อมูลไม่ถูกต้อง');
    const c = await context(q.get('department_id'), q.get('year'));
    if (c.error) return c.error;
    const salary = canSalary(c.user, c.id);
    const self = await selfName(c.user, c.id);
    if (SALARY_KINDS.includes(kind) && !salary && !self) return fail('ข้อมูลเงินเดือนดูได้เฉพาะหัวหน้าหน่วยงาน', 403);
    const perms = { canEdit: SALARY_KINDS.includes(kind) ? salary || !!self : canCreate(c.user, c.id), canSalary: salary, selfName: self };
    const { data, error } = await db().from('unit_budgets').select('content,updated_at').eq('department_id', c.id).eq('fiscal_year', c.year).eq('kind', kind).maybeSingle();
    if (error && missingTable(error)) return NextResponse.json({ content: null, ready: false, ...perms, canEdit: false });
    if (error) return unexpected(error);
    const content = SALARY_KINDS.includes(kind) && !salary && self ? mine((data?.content as PeopleDoc) ?? null, self) : data?.content ?? null;
    return NextResponse.json({ content, updatedAt: data?.updated_at ?? null, ready: true, ...perms },
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}

export async function PUT(request: NextRequest) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return fail('แหล่งที่มาคำขอไม่ถูกต้อง', 403);
    const raw = await request.text();
    if (raw.length > MAX_BYTES) return fail('ข้อมูลมีขนาดใหญ่เกินไป');
    let body: { department_id?: unknown; year?: unknown; kind?: unknown; content?: unknown };
    try { body = JSON.parse(raw); } catch { return fail('รูปแบบข้อมูลไม่ถูกต้อง'); }
    if (!isKind(body.kind)) return fail('ชนิดข้อมูลไม่ถูกต้อง');
    const kind = body.kind;
    if (!validDoc(kind, body.content)) return fail('รูปแบบข้อมูลไม่ถูกต้อง');
    const c = await context(body.department_id, body.year);
    if (c.error) return c.error;
    const self = SALARY_KINDS.includes(kind) && !canSalary(c.user, c.id) ? await selfName(c.user, c.id) : null;
    if (self) {
      const doc = body.content as PeopleDoc;
      if (doc.people.length > 1 || doc.people.some((p) => personKey(p.name) !== personKey(self))) return fail('บันทึกได้เฉพาะเงินเดือนของตนเอง', 403);
    } else if (SALARY_KINDS.includes(kind) ? !canSalary(c.user, c.id) : !canCreate(c.user, c.id))
      return fail(SALARY_KINDS.includes(kind) ? 'ข้อมูลเงินเดือนแก้ไขได้เฉพาะหัวหน้าหน่วยงาน' : 'ไม่มีสิทธิ์แก้ไขข้อมูลของหน่วยงานนี้', 403);
    // เงินเดือนทุกตำแหน่ง (และค่าวิชาชีพ / พตส. ของพยาบาลวิชาชีพ) ในหน้ารายจ่าย = ยอดรวมจากหน้าเงินเดือนรายคน / ลูกจ้าง (คำนวณที่เซิร์ฟเวอร์ ผู้ไม่มีสิทธิ์เห็นเฉพาะยอดรวม)
    const get = async (k: BudgetKind) => {
      const { data, error } = await db().from('unit_budgets').select('content').eq('department_id', c.id).eq('fiscal_year', c.year).eq('kind', k).maybeSingle();
      if (error) throw error;
      return data?.content && validDoc(k, data.content) ? data.content : null;
    };
    const row = (k: BudgetKind, content: unknown) => ({ department_id: c.id, fiscal_year: c.year, kind: k, content, updated_by: c.user.id, updated_at: new Date().toISOString() });
    let rows;
    try {
      if (kind === 'expense' || kind === 'salary' || kind === 'wage') {
        // บุคลากร: แทนเฉพาะแถวของตนเองในข้อมูลเดิม แถวของคนอื่นคงไว้
        if (self) {
          const old = ((await get(kind)) as PeopleDoc | null)?.people ?? [];
          const at = old.findIndex((p) => personKey(p.name) === personKey(self));
          const rest = old.filter((p) => personKey(p.name) !== personKey(self));
          const own = (body.content as PeopleDoc).people;
          body.content = { people: at < 0 ? [...rest, ...own] : [...rest.slice(0, at), ...own, ...rest.slice(at)] };
        }
        const sal = (kind === 'salary' ? body.content : await get('salary')) as PeopleDoc | null;
        const wage = (kind === 'wage' ? body.content : await get('wage')) as PeopleDoc | null;
        const exp = (kind === 'expense' ? body.content : (await get('expense')) ?? emptyDoc('expense')) as ExpenseDoc;
        rows = [...(kind === 'expense' ? [] : [row(kind, body.content)]), row('expense', withSalary(exp, sal, wage))];
      } else rows = [row(kind, body.content)];
    } catch (e) {
      if (missingTable(e)) return fail('ยังไม่มีตาราง unit_budgets — รันไฟล์ supabase/unit_budgets.sql ก่อน');
      return unexpected(e);
    }
    const { error } = await db().from('unit_budgets').upsert(rows);
    if (error && missingTable(error)) return fail('ยังไม่มีตาราง unit_budgets — รันไฟล์ supabase/unit_budgets.sql ก่อน');
    if (error) return unexpected(error);
    return NextResponse.json({ ok: true });
  } catch (e) { return unexpected(e); }
}
