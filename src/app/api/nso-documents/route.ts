import { NextRequest, NextResponse } from 'next/server';
import { currentUser, db, fail, isRecord, unexpected, type AuditUser } from '@/lib/audits/chartServer';
import { SWOT_SEED, type SwotDoc } from '@/lib/swotSeed';
import { PLAN_EDITIONS, PLAN_REVISION, PLAN_SEED, type PlanDoc } from '@/lib/planSeed';
import { STRATEGY_MAP_SEED } from '@/lib/strategyMapSeed';
import { PLAN_KPI_DICT } from '@/lib/planKpiDict';
const SEED_ACTIVITIES = new Map(PLAN_SEED.strategies.flatMap((s) => s.subs.flatMap((u) => (u.projects ?? []).map((p) => [p.code, p.activities] as const))));

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// เอกสาร NSO (supabase/nso_documents.sql) · อ่านได้ทุกคนที่เข้าสู่ระบบ · แก้ไขได้เฉพาะ admin / หัวหน้าพยาบาล
const SEED_52 = PLAN_SEED.strategies.flatMap((s) => s.subs).find((u) => u.code === '5.2')?.kpis;
const SEEDS: Record<string, unknown> = { swot: SWOT_SEED, strategy_map: STRATEGY_MAP_SEED, ...Object.fromEntries(PLAN_EDITIONS.map((e) => [e.key, e.seed])) };
const DEFAULT_STATUS: Record<string, string> = Object.fromEntries(PLAN_EDITIONS.map((e) => [e.key, e.defaultStatus]));
const isPlanKey = (key: string) => PLAN_EDITIONS.some((e) => e.key === key);
const editor = (u: AuditUser) => u.role === 'admin' || u.role === 'head_nurse';
const missingTable = (e: unknown) => ['42P01', 'PGRST205'].includes(String((e as { code?: string })?.code));
const MAX_BYTES = 300_000;

function validSwot(c: unknown): c is SwotDoc {
  if (!isRecord(c) || !Array.isArray(c.items) || !Array.isArray(c.tows) || !Array.isArray(c.issues)) return false;
  const str = (v: unknown, max = 4000) => typeof v === 'string' && v.length <= max;
  return c.items.every((i) => isRecord(i) && str(i.code, 10) && ['S', 'W', 'O', 'T'].includes(String(i.kind)) && str(i.text) && (i.note === undefined || str(i.note)))
    && c.tows.every((t) => isRecord(t) && str(t.code, 10) && ['SO', 'ST', 'WO', 'WT'].includes(String(t.quadrant)) && str(t.title, 500) && str(t.detail) && Array.isArray(t.factors) && t.factors.every((f) => str(f, 10)) && Array.isArray(t.strategies) && t.strategies.every((s) => /^[1-5]$/.test(String(s))))
    && c.issues.every((i) => isRecord(i) && Number.isInteger(i.no) && str(i.title, 500) && str(i.detail) && /^[1-5]$/.test(String(i.strategy)));
}

function validPlan(c: unknown): c is PlanDoc {
  const str = (v: unknown, max = 4000) => typeof v === 'string' && v.length <= max;
  const strs = (v: unknown) => Array.isArray(v) && v.length <= 30 && v.every((x) => str(x, 2000));
  const opt = (v: unknown, max = 4000) => v === undefined || str(v, max);
  if (!isRecord(c) || (c.revision !== undefined && !Number.isInteger(c.revision)) || (c.monitoring !== undefined && !(Array.isArray(c.monitoring) && c.monitoring.length <= 20 && c.monitoring.every((m) => isRecord(m) && str(m.period, 100) && str(m.detail, 2000))))) return false;
  if (!str(c.vision) || !strs(c.goals) || !Array.isArray(c.mission) || c.mission.length > 20 || !c.mission.every((m) => isRecord(m) && str(m.code, 10) && str(m.title, 300) && str(m.detail, 2000)) || !str(c.values, 500) || !strs(c.focus) || !strs(c.flagship) || !strs(c.principles) || !strs(c.considerations) || !Array.isArray(c.strategies)) return false;
  return c.strategies.every((s) => isRecord(s) && Number.isInteger(s.no) && str(s.name, 200) && str(s.hospGoal) && str(s.nurseTitle, 500) && str(s.nurseGoal) && Array.isArray(s.subs)
    && s.subs.every((u) => isRecord(u) && str(u.code, 10) && str(u.name, 1000) && opt(u.link, 500) && opt(u.objective, 2000) && Array.isArray(u.kpis)
      && u.kpis.every((k) => isRecord(k) && str(k.name, 1000) && str(k.target, 200) && opt(k.code, 20) && opt(k.unit, 50)
        && (k.targets === undefined || (Array.isArray(k.targets) && k.targets.length <= 10 && k.targets.every((t) => str(t, 100))))
        && (k.acts === undefined || (Array.isArray(k.acts) && k.acts.length <= 30 && k.acts.every((x) => str(x, 1000))))
        && (k.kpiIds === undefined || (Array.isArray(k.kpiIds) && k.kpiIds.every((i) => Number.isSafeInteger(i) && i > 0)))
        && (k.dict === undefined || (isRecord(k.dict) && ['definition', 'objective', 'numerator', 'denominator', 'dataSource', 'owner'].every((f) => str((k.dict as Record<string, unknown>)[f]))
          && ((k.dict as Record<string, unknown>).multiplier === null || Number.isFinite((k.dict as Record<string, unknown>).multiplier))
          && ['', 'monthly', 'quarterly', 'half-yearly', 'yearly'].includes(String((k.dict as Record<string, unknown>).frequency)))))
      && (u.projects === undefined || (Array.isArray(u.projects) && u.projects.length <= 50 && u.projects.every((p) => isRecord(p) && str(p.code, 20) && str(p.name, 1000) && str(p.activities) && str(p.outcome, 2000) && (p.kind === undefined || p.kind === 'project' || p.kind === 'activity'))))));
}

function validMap(c: unknown) {
  const code = (v: unknown) => typeof v === 'string' && /^\d{1,2}\.\d{1,2}$/.test(v);
  return isRecord(c) && isRecord(c.perspectives) && Object.entries(c.perspectives).length <= 200
    && Object.entries(c.perspectives).every(([k, v]) => code(k) && ['result', 'customer', 'process', 'learning'].includes(String(v)))
    && Array.isArray(c.links) && c.links.length <= 500 && c.links.every((l) => Array.isArray(l) && l.length === 2 && code(l[0]) && code(l[1]) && l[0] !== l[1]);
}

export async function GET(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    const key = request.nextUrl.searchParams.get('key') ?? '';
    if (!(key in SEEDS)) return fail('ไม่พบเอกสาร', 404);
    const { data, error } = await db().from('nso_documents').select('content,status,updated_at').eq('key', key).maybeSingle();
    if (error && !missingTable(error)) return unexpected(error);
    const ready = !error;
    // ร่างแผนฉบับใหม่ที่บันทึกไว้ก่อนมีร่างรุ่นล่าสุด: ใช้ยุทธศาสตร์ กลยุทธ์ ตัวชี้วัด และโครงการจากร่างใหม่
    // แต่คงวิสัยทัศน์ พันธกิจ เป้าหมาย ค่านิยม ที่แก้ไขไว้ (บันทึกจริงเมื่อกดบันทึกครั้งถัดไป)
    const saved = data?.content as Partial<PlanDoc> | undefined;
    const revision = saved?.revision ?? 0;
    const outdated = key === 'plan' && !!saved && revision < 2;
    // รุ่น 2 → 3: เติม KPI Dictionary ร่างให้ตัวชี้วัดที่ยังไม่มี (จับคู่ด้วยรหัส) โดยไม่แตะส่วนอื่น
    const withDict = key === 'plan' && !!saved && revision >= 2 && revision < PLAN_REVISION
      ? { ...saved, strategies: (saved.strategies ?? []).map((s) => ({ ...s, subs: s.subs.map((u) => ({ ...u,
          // รุ่น 5: ตัวชี้วัดกลยุทธ์ 5.2 ชุดใหม่ (แทนทั้งกลยุทธ์ รหัสเดิมเปลี่ยนความหมาย)
          kpis: revision < 5 && u.code === '5.2' ? (SEED_52 ?? u.kpis) : u.kpis.map((k) => (k.dict || !k.code || !PLAN_KPI_DICT[k.code] ? k : { ...k, dict: PLAN_KPI_DICT[k.code] })),
          // รุ่น 4: แยกกิจกรรมสำคัญเป็นข้อ เฉพาะข้อความที่ยังตรงกับต้นฉบับ (ไม่ทับที่ผู้ใช้แก้แล้ว)
          ...(u.projects ? { projects: u.projects.map((p) => { const seed = SEED_ACTIVITIES.get(p.code); return seed && seed.replace(/; /g, ' ') === p.activities ? { ...p, activities: seed } : p; }) } : {}),
        })) })) }
      : null;
    const content = withDict ?? (outdated ? { ...PLAN_SEED, vision: saved!.vision ?? PLAN_SEED.vision, mission: saved!.mission ?? PLAN_SEED.mission, goals: saved!.goals ?? PLAN_SEED.goals, values: saved!.values ?? PLAN_SEED.values, focus: saved!.focus ?? PLAN_SEED.focus, flagship: saved!.flagship ?? PLAN_SEED.flagship } : data?.content ?? SEEDS[key]);
    return NextResponse.json({
      content, status: outdated ? 'draft' : data?.status ?? DEFAULT_STATUS[key] ?? 'draft', updated_at: data?.updated_at ?? null,
      source: outdated ? 'upgraded' : data ? 'saved' : 'seed', ready, canEdit: editor(user),
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) { return unexpected(e); }
}

export async function PUT(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return fail('กรุณาเข้าสู่ระบบ', 401);
    if (!editor(user)) return fail('แก้ไขได้เฉพาะผู้ดูแลระบบหรือหัวหน้าพยาบาล', 403);
    const raw = await request.text();
    if (raw.length > MAX_BYTES) return fail('ข้อมูลมีขนาดใหญ่เกินไป');
    let b: unknown; try { b = JSON.parse(raw); } catch { return fail('ข้อมูลไม่ถูกต้อง'); }
    if (!isRecord(b) || !(String(b.key) in SEEDS)) return fail('ไม่พบเอกสาร', 404);
    if (!['draft', 'approved'].includes(String(b.status))) return fail('สถานะไม่ถูกต้อง');
    if (b.key === 'swot' && !validSwot(b.content)) return fail('รูปแบบข้อมูล SWOT ไม่ถูกต้อง');
    if (b.key === 'strategy_map' && !validMap(b.content)) return fail('รูปแบบข้อมูล Strategy Map ไม่ถูกต้อง');
    if (isPlanKey(String(b.key)) && !validPlan(b.content)) return fail('รูปแบบข้อมูลแผนยุทธศาสตร์ไม่ถูกต้อง');
    const row = { key: String(b.key), content: b.content, status: String(b.status), updated_at: new Date().toISOString(), updated_by: user.id };
    const { error } = await db().from('nso_documents').upsert(row, { onConflict: 'key' });
    if (error) return missingTable(error) ? fail('ยังไม่มีตารางเอกสาร — รัน supabase/nso_documents.sql ก่อน', 409) : unexpected(error);
    return NextResponse.json({ saved: true, updated_at: row.updated_at });
  } catch (e) { return unexpected(e); }
}
