import { lrAuditGroups } from '@/lib/lrAuditCriteria';
import { specialUnitAuditForms, groupSection, isSpecialUnitForm } from '@/lib/specialUnitAuditForms';

export type SectionScore = { score: number; max: number };
/** คะแนน Audit นอก IPD รวมรายหน่วยงาน/เดือน (คะแนนที่ได้ ÷ คะแนนเต็มของข้อที่ไม่ใช่ NA) */
export type SpecialAuditMonth = {
  department_id: number; form_type: string; fiscal_year: number; month: number;
  score: number; max: number; charts: number; pending: number; sections: Record<string, SectionScore>;
};

const sectionCache = new Map<string, Map<string, string>>();
function sectionOf(form: string) {
  let map = sectionCache.get(form);
  if (map) return map;
  const groups = form === 'lr' ? lrAuditGroups : isSpecialUnitForm(form) ? specialUnitAuditForms[form].groups : [];
  map = new Map(groups.flatMap(g => g.items.map(i => [i.id, groupSection(g.title)] as [string, string])));
  sectionCache.set(form, map);
  return map;
}

/** หัวข้อส่วนของแบบประเมินแต่ละหน่วยงาน (ใช้แสดงรายละเอียด) */
export function specialSectionTitles(form: string): Record<string, string> {
  if (form === 'lr') return { '1': 'ระยะก่อนคลอด/ก่อนผ่าตัด', '2': 'ระยะคลอด/ผ่าตัด', '3': 'การส่งต่อ' };
  if (!isSpecialUnitForm(form)) return {};
  return Object.fromEntries(specialUnitAuditForms[form].headings.map(h => [h.id, h.title.replace(/^\d+\.?\s*/, '')]));
}

export function scoreSpecialAudit(form: string, answers: unknown) {
  const full = form === 'hbot' ? 1 : 4, sections: Record<string, SectionScore> = {}, map = sectionOf(form);
  let score = 0, max = 0;
  if (answers && typeof answers === 'object') for (const [id, raw] of Object.entries(answers as Record<string, unknown>)) {
    const a = raw as { score?: unknown; na?: unknown } | null;
    if (!a || typeof a !== 'object' || a.na === true || typeof a.score !== 'number' || !Number.isFinite(a.score)) continue;
    const key = map.get(id) || '1', s = (sections[key] ||= { score: 0, max: 0 });
    s.score += a.score; s.max += full; score += a.score; max += full;
  }
  return { score, max, sections };
}

export function fiscalOfMonth(period: string) {
  const [y, m] = period.split('-').map(Number);
  return { fiscal_year: (m >= 10 ? y + 1 : y) + 543, month: m };
}

export function aggregateSpecialAudits(rows: Record<string, unknown>[]): SpecialAuditMonth[] {
  const out = new Map<string, SpecialAuditMonth>();
  for (const row of rows) {
    const period = String(row.audit_month || row.audit_date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(period)) continue;
    const form = String(row.form_type || ''), { fiscal_year, month } = fiscalOfMonth(period);
    const r = scoreSpecialAudit(form, row.answers);
    if (!r.max) continue;
    const key = `${row.department_id}|${form}|${period}`;
    const cur = out.get(key) || { department_id: Number(row.department_id), form_type: form, fiscal_year, month, score: 0, max: 0, charts: 0, pending: 0, sections: {} };
    cur.score += r.score; cur.max += r.max; cur.charts += 1; if (row.status === 'pending') cur.pending += 1;
    for (const [k, v] of Object.entries(r.sections)) { const s = (cur.sections[k] ||= { score: 0, max: 0 }); s.score += v.score; s.max += v.max; }
    out.set(key, cur);
  }
  return [...out.values()];
}
