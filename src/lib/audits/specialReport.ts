import { lrAuditGroups } from '@/lib/lrAuditCriteria';
import { specialUnitAuditForms, isSpecialUnitForm } from '@/lib/specialUnitAuditForms';

type Phase = 'a' | 'p' | 'i' | 'e';
export const APIE: Phase[] = ['a', 'p', 'i', 'e'];
/** คะแนนเต็มของข้อมูลเดิม (audit_chart_data) หน่วยงานนอก IPD แยกตามแบบประเมิน */
export const NON_IPD_OLD_MAX: Record<string, Record<Phase, number>> = {
  dialysis: { a: 120, p: 180, i: 40, e: 40 },
  anesthesia: { a: 140, p: 280, i: 40, e: 40 },
  lr: { a: 140, p: 280, i: 40, e: 40 },
  er: { a: 140, p: 120, i: 140, e: 40 },
};

/** แบบวิสัญญีแบ่งตามระยะผ่าตัด จึงกำหนด A/P/I/E รายข้อ */
const ANESTHESIA: Record<string, Phase> = {
  an_01: 'a', an_02: 'a', an_03: 'p', an_04: 'p', an_05: 'p', an_06: 'a', an_07: 'a',
  an_08: 'i', an_09: 'a', an_10: 'i', an_11: 'i', an_12: 'a', an_13: 'e',
};

/** จัดหมวด A/P/I/E จากชื่อหัวข้อของแบบประเมิน (การส่งต่อ/จำหน่าย นับเป็น E) */
export function phaseOfTitle(title: string): Phase {
  if (/\(A\/P\)/.test(title)) return 'a';
  if (/Implementation|\(I\)|นำสู่การปฏิบัติ/.test(title)) return 'i';
  if (/Evaluation|\(E\)|ประเมินผล/.test(title)) return 'e';
  if (/Planning|\(P\)|แผน/.test(title)) return 'p';
  if (/Assessment|\(A\)|ประเมิน|เวชระเบียน/.test(title)) return 'a';
  return 'e';
}

const phaseCache = new Map<string, Map<string, Phase>>();
function phases(form: string) {
  let map = phaseCache.get(form);
  if (map) return map;
  if (form === 'anesthesia') map = new Map(Object.entries(ANESTHESIA));
  else {
    const groups = form === 'lr' ? lrAuditGroups : isSpecialUnitForm(form) ? specialUnitAuditForms[form].groups : [];
    map = new Map(groups.flatMap(g => g.items.map(i => [i.id, phaseOfTitle(g.title)] as [string, Phase])));
  }
  phaseCache.set(form, map);
  return map;
}

export function scoreSpecialAudit(form: string, answers: unknown) {
  const full = form === 'hbot' ? 1 : 4, map = phases(form);
  const out: Record<string, number> = { a: 0, p: 0, i: 0, e: 0, a_max: 0, p_max: 0, i_max: 0, e_max: 0 };
  if (answers && typeof answers === 'object') for (const [id, raw] of Object.entries(answers as Record<string, unknown>)) {
    const v = raw as { score?: unknown; na?: unknown } | null;
    if (!v || typeof v !== 'object' || v.na === true || typeof v.score !== 'number' || !Number.isFinite(v.score)) continue;
    const k = map.get(id) || 'e';
    out[k] += v.score; out[k + '_max'] += full;
  }
  return out;
}

/** แปลงแบบประเมินนอก IPD เป็นแถวรายหน่วยงาน/เดือน รูปแบบเดียวกับ IPD (a,p,i,e + *_max) */
export function aggregateSpecialAudits(rows: Record<string, unknown>[]) {
  const out = new Map<string, Record<string, any>>();
  for (const row of rows) {
    const period = String(row.audit_month || row.audit_date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(period)) continue;
    const [y, m] = period.split('-').map(Number), r = scoreSpecialAudit(String(row.form_type || ''), row.answers);
    if (!APIE.some(k => r[k + '_max'] > 0)) continue;
    const key = `${row.department_id}|${period}`;
    let cur = out.get(key);
    if (!cur) { cur = { department_id: row.department_id, fiscal_year: (m >= 10 ? y + 1 : y) + 543, month: String(m), audit_month: period, chart_count: 0, source: 'nso_special_audits', a: 0, p: 0, i: 0, e: 0, a_max: 0, p_max: 0, i_max: 0, e_max: 0 }; out.set(key, cur); }
    cur.chart_count++; cur.pending ||= row.status === 'pending';
    for (const [k, v] of Object.entries(r)) cur[k] += v;
    cur.total_apie = cur.a_max + cur.p_max + cur.i_max + cur.e_max;
  }
  return [...out.values()];
}

/** ข้อมูลเดิมนอก IPD: ใช้คะแนนเต็ม A/P/I/E ตามแบบของหน่วยงาน
 *  เวชศาสตร์ใต้น้ำ คะแนนรายข้อ 0–1 คะแนนเต็มจึงคิดจากจำนวนแฟ้ม (n):
 *  A 12 ข้อ + เวชระเบียนผู้ป่วยนอก 10 ข้อ (นับรวมใน A เหมือนแบบประเมินปัจจุบัน), P 3, I 4, E 4 ข้อ */
export function withNonIpdOldMax(row: Record<string, any>, form: string) {
  if (form === 'hbot') {
    const n = Number(row.n) > 0 ? Number(row.n) : 5, opd = row.opd_record == null || row.opd_record === '' ? null : Number(row.opd_record);
    const a_max = (opd === null ? 12 : 22) * n, p_max = 3 * n, i_max = 4 * n, e_max = 4 * n;
    return { ...row, a: Number(row.a || 0) + (opd || 0), a_max, p_max, i_max, e_max, total_apie: a_max + p_max + i_max + e_max };
  }
  const m = NON_IPD_OLD_MAX[form] || NON_IPD_OLD_MAX.dialysis;
  return { ...row, a_max: m.a, p_max: m.p, i_max: m.i, e_max: m.e, total_apie: m.a + m.p + m.i + m.e };
}
