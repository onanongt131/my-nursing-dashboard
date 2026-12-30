// แผนงบประมาณ/รายจ่ายของหน่วยงาน (หน้าหน่วยงาน > แท็บแผนงบประมาณ) · รูปแบบตามไฟล์ "รายจ่าย 70"
// kind: expense = รายจ่ายรายเดือน (หน้าแรก) · salary = เงินเดือน/ค่าวิชาชีพรายคน · wage = เงินเดือนลูกจ้าง (ชุดเหลือง)
//       supplies = รายการพัสดุห้องพิเศษรายวัน · repairs = รายการส่งซ่อม
// salary / wage เป็นข้อมูลเงินเดือนรายคน: อ่านและแก้ไขได้เฉพาะหัวหน้าหน่วยงาน (และ admin / หัวหน้าพยาบาล) ตรวจที่เซิร์ฟเวอร์

export const BUDGET_KINDS = ['expense', 'salary', 'wage', 'supplies', 'repairs'] as const;
export type BudgetKind = (typeof BUDGET_KINDS)[number];
/** หน้าที่เป็นข้อมูลเงินเดือนรายคน */
export const SALARY_KINDS: BudgetKind[] = ['salary', 'wage'];

/** ลำดับเดือนในปีงบประมาณ (ต.ค. → ก.ย.) */
export const FY_MONTHS = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9];
export const MONTH_TH: Record<number, string> = { 1: 'ม.ค.', 2: 'ก.พ.', 3: 'มี.ค.', 4: 'เม.ย.', 5: 'พ.ค.', 6: 'มิ.ย.', 7: 'ก.ค.', 8: 'ส.ค.', 9: 'ก.ย.', 10: 'ต.ค.', 11: 'พ.ย.', 12: 'ธ.ค.' };
export const MONTH_FULL: Record<number, string> = { 1: 'มกราคม', 2: 'กุมภาพันธ์', 3: 'มีนาคม', 4: 'เมษายน', 5: 'พฤษภาคม', 6: 'มิถุนายน', 7: 'กรกฎาคม', 8: 'สิงหาคม', 9: 'กันยายน', 10: 'ตุลาคม', 11: 'พฤศจิกายน', 12: 'ธันวาคม' };
export const monthLabel = (m: number, fy: number) => `${MONTH_FULL[m]} ${m >= 10 ? fy - 1 : fy}`;

type Num = number | null;
const PERSONNEL = (key: string, label: string, withPro = false) => ({ key, label, cols: [
  { key: `${key}_salary`, label: 'เงินเดือน', money: true },
  ...(withPro ? [{ key: `${key}_pro`, label: 'ค่าวิชาชีพ', money: true }, { key: `${key}_pts`, label: 'พตส.', money: true }] : []),
  { key: `${key}_ot_n`, label: 'เวร OT', money: false }, { key: `${key}_ot`, label: 'ค่า OT', money: true },
  { key: `${key}_sh_n`, label: 'เวรบ่าย/ดึก', money: false }, { key: `${key}_sh`, label: 'ค่าเวรบ่าย/ดึก', money: true },
] });
/** คอลัมน์หน้ารายจ่าย เรียงตามไฟล์ Excel (คอลัมน์ B → AH ยกเว้น AG = รวม) · money = นับรวมเป็นเงิน */
export const EXPENSE_GROUPS: { key: string; label: string; cols: { key: string; label: string; money: boolean }[]; personnel?: boolean }[] = [
  { ...PERSONNEL('rn', 'พยาบาลวิชาชีพ', true), personnel: true },
  { ...PERSONNEL('pn', 'ผู้ช่วยพยาบาล (PN)'), personnel: true },
  { ...PERSONNEL('na', 'ผู้ช่วยเหลือคนไข้ (NA)'), personnel: true },
  { ...PERSONNEL('wk', 'พนักงานประจำหอ'), personnel: true },
  { key: 'house', label: 'วัสดุงานบ้าน', cols: [{ key: 'house', label: 'วัสดุ', money: true }, { key: 'tissue', label: 'ทิชชู', money: true }] },
  { key: 'office', label: 'วัสดุสำนักงาน', cols: [{ key: 'office', label: '', money: true }] },
  { key: 'forms', label: 'แบบพิมพ์', cols: [{ key: 'forms', label: '', money: true }] },
  { key: 'medical', label: 'วัสดุการแพทย์', cols: [{ key: 'medical', label: '', money: true }] },
  { key: 'nondrug', label: 'เวชภัณฑ์ไม่ใช่ยา', cols: [{ key: 'nondrug', label: '', money: true }] },
  { key: 'material', label: 'วัสดุห้องผ่าตัด', cols: [{ key: 'material', label: '', money: true }] },
  { key: 'computer', label: 'วัสดุคอมพิวเตอร์', cols: [{ key: 'computer', label: '', money: true }] },
  { key: 'repair', label: 'งานช่าง/ซ่อมบำรุง', cols: [{ key: 'repair', label: '', money: true }] },
];
export const EXPENSE_COLS = EXPENSE_GROUPS.flatMap((g) => g.cols);
/** "รวมค่าใช้จ่ายทั้งหมด" ตามไฟล์ = วัสดุงานบ้าน → งานช่าง (X:AF) */
export const MATERIAL_KEYS = EXPENSE_GROUPS.filter((g) => !g.personnel).flatMap((g) => g.cols.map((c) => c.key));
export const PERSONNEL_MONEY_KEYS = EXPENSE_GROUPS.filter((g) => g.personnel).flatMap((g) => g.cols.filter((c) => c.money).map((c) => c.key));
/** ค่ายา (Stock ward) แยกจากรวมค่าใช้จ่าย */
export const DRUG_KEY = 'drug';

/** linked = คอลัมน์ที่คำนวณจากหน้าเงินเดือน / ลูกจ้าง (แก้ในหน้ารายจ่ายไม่ได้) · fromSalary = รูปแบบเดิม (เลิกใช้) */
// เดิม: fromSalary = เงินเดือน / ค่าวิชาชีพ / พตส. ของพยาบาลวิชาชีพ คำนวณจากหน้าเงินเดือน (แก้ในหน้ารายจ่ายไม่ได้) */
export type ExpenseDoc = { values: Record<string, Num[]>; note: string; fromSalary?: boolean; linked?: string[] };
/** pts = พตส. (คอลัมน์ O) · pos = ปจต / ค่าวิชาชีพ (คอลัมน์ P) · จำนวนต่อเดือน */
export type Person = { name: string; months: Num[]; pts?: Num; pos?: Num; /** ตำแหน่ง (หน้าเงินเดือนลูกจ้าง: pn / na / wk ไม่ระบุ = พนักงานประจำหอ) */ role?: Role };
export const ROLES = [{ key: 'rn', label: 'พยาบาลวิชาชีพ' }, { key: 'pn', label: 'ผู้ช่วยพยาบาล (PN)' }, { key: 'na', label: 'ผู้ช่วยเหลือคนไข้ (NA)' }, { key: 'wk', label: 'พนักงานประจำหอ' }] as const;
export type Role = (typeof ROLES)[number]['key'];
/** ตำแหน่งในหน้าเงินเดือนลูกจ้าง (หน้าเงินเดือน = พยาบาลวิชาชีพ) */
/** ชื่อสำหรับจับคู่บัญชีผู้ใช้กับแถวในหน้าเงินเดือน: ตัดคำนำหน้าและช่องว่าง */
const TITLES = /^(นางสาว|น\.ส\.|นาง|นาย|ว่าที่\s*ร\.?\s*[ตทอ]\.?(\s*หญิง)?|ดร\.|Miss|Mrs\.?|Ms\.?|Mr\.?)\s*/i;
export function personKey(name: string): string {
  let s = name.trim();
  for (let i = 0; i < 3; i++) s = s.replace(TITLES, '');
  return s.replace(/\s+/g, '').toLowerCase();
}
export const WAGE_ROLES = ROLES.filter((r) => r.key !== 'rn');
export type PeopleDoc = { people: Person[] };
export type SupplyItem = { name: string; days: Num[] };
export type SuppliesDoc = { months: Record<string, SupplyItem[]> };
export type RepairRow = { no: string; problem: string; material: Num; labor: Num; ops: Num; note: string };
export type RepairsDoc = { rows: RepairRow[] };
export type BudgetDoc = ExpenseDoc | PeopleDoc | SuppliesDoc | RepairsDoc;

export const SUPPLY_DEFAULTS = ['น้ำดื่ม', 'สก๊อตไบร์ท', 'กระดาษชำระม้วนใหญ่', 'กระดาษชำระตั้งโต๊ะ', 'น้ำยาล้างจาน', 'แชมพู', 'ครีมอาบน้ำ', 'หวี', 'ชุดสำลีก้าน', 'กระดาษชำระม้วนเล็ก'];
export const blank = (n: number): Num[] => Array.from({ length: n }, () => null);
export function emptyDoc(kind: BudgetKind): BudgetDoc {
  if (kind === 'expense') return { values: {}, note: '' };
  if (kind === 'supplies') return { months: {} };
  if (kind === 'repairs') return { rows: [] };
  return { people: [] };
}
export const sum = (a: Num[] | undefined) => (a ?? []).reduce<number>((t, v) => t + (v ?? 0), 0);

// ---------- ตรวจรูปแบบ (ใช้ทั้งเซิร์ฟเวอร์และไคลเอนต์) ----------
const num = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e10);
const nums = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(num);
const str = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const COL_KEYS = new Set([...EXPENSE_COLS.map((c) => c.key), DRUG_KEY]);

export function validDoc(kind: BudgetKind, d: unknown): d is BudgetDoc {
  if (!rec(d)) return false;
  if (kind === 'expense') return rec(d.values) && Object.entries(d.values).every(([k, v]) => COL_KEYS.has(k) && nums(v, 12)) && str(d.note, 4000) && (d.fromSalary === undefined || typeof d.fromSalary === 'boolean') && (d.linked === undefined || (Array.isArray(d.linked) && d.linked.length <= 20 && d.linked.every((k) => COL_KEYS.has(String(k)))));
  if (kind === 'salary' || kind === 'wage') return Array.isArray(d.people) && d.people.length <= 200
    && d.people.every((p) => rec(p) && str(p.name, 200) && nums(p.months, 12) && (p.pts === undefined || num(p.pts)) && (p.role === undefined || ROLES.some((r) => r.key === p.role)) && (p.pos === undefined || num(p.pos)));
  if (kind === 'supplies') return rec(d.months) && Object.entries(d.months).every(([m, items]) => /^(1[0-2]|[1-9])$/.test(m)
    && Array.isArray(items) && items.length <= 80 && items.every((i) => rec(i) && str(i.name, 200) && nums(i.days, 31)));
  return Array.isArray(d.rows) && d.rows.length <= 1000
    && d.rows.every((r) => rec(r) && str(r.no, 100) && str(r.problem, 1000) && num(r.material) && num(r.labor) && num(r.ops) && str(r.note, 1000));
}

// ---------- นำเข้าจากไฟล์ Excel ตามแบบฟอร์ม "รายจ่าย 70" ----------
type Sheet = { name: string; rows: unknown[][] };
const toNum = (v: unknown): Num => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};
const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const MONTH_BY_NAME = Object.fromEntries(Object.entries(MONTH_FULL).map(([m, n]) => [n, Number(m)]));
const monthOf = (v: unknown) => { const t = text(v); const hit = Object.keys(MONTH_BY_NAME).find((n) => t.startsWith(n)); return hit ? MONTH_BY_NAME[hit] : null; };

/** อ่านแต่ละชีตที่รู้จักจากไฟล์ · คืนเฉพาะชนิดที่พบ */
/** รองรับทั้งแบบฟอร์มต้นฉบับ และไฟล์ที่ส่งออกจากระบบ (ชื่อชีต/คอลัมน์ต่างกันเล็กน้อย)
 *  fallback: ไฟล์มีชีตเดียวที่ชื่อไม่ตรง → อ่านเป็นหน้าที่เปิดอยู่ */
export function parseWorkbook(sheets: Sheet[], fallback?: BudgetKind): Partial<Record<BudgetKind, BudgetDoc>> {
  const out: Partial<Record<BudgetKind, BudgetDoc>> = {};
  const key = (n: string) => n.replace(/[\s\-_/\\.]+/g, '');
  const PATTERN: Record<BudgetKind, RegExp> = { expense: /^รายจ่าย/, salary: /^เงินเดือน(ค่าวิ|พยาบาล|ข้าราชการ)/, wage: /^เงินเดือน.*(ชุดเหลือง|คนงาน|ลูกจ้าง)/, supplies: /พัสดุ/, repairs: /^รายการส่ง|ส่งซ่อม/ };
  const known = (n: string) => (Object.values(PATTERN) as RegExp[]).some((re) => re.test(key(n)));
  const lone = fallback && sheets.length === 1 && !known(sheets[0].name) ? sheets[0] : undefined;
  const find = (re: RegExp) => sheets.find((s) => re.test(key(s.name))) ?? (lone && PATTERN[fallback!] === re ? lone : undefined);

  const exp = find(PATTERN.expense);
  if (exp) {
    // แถวเดือน: คอลัมน์ A ขึ้นต้นด้วยชื่อเดือน · คอลัมน์ B.. ตามลำดับ EXPENSE_COLS แล้วข้ามคอลัมน์รวม (AG) ไปคอลัมน์ค่ายา (AH)
    const values: Record<string, Num[]> = {};
    for (const row of exp.rows) {
      const m = monthOf(row[0]); if (!m) continue;
      const i = FY_MONTHS.indexOf(m);
      EXPENSE_COLS.forEach((c, j) => { (values[c.key] ??= blank(12))[i] = toNum(row[1 + j]); });
      (values[DRUG_KEY] ??= blank(12))[i] = toNum(row[1 + EXPENSE_COLS.length + 1]);
    }
    for (const k of Object.keys(values)) if (values[k].every((v) => v === null)) delete values[k];
    out.expense = { values, note: '' };
  }
  const people = (s: Sheet | undefined, extra: boolean): PeopleDoc | null => {
    if (!s) return null;
    // แถวที่ 3 เป็นต้นไป: A = ชื่อ · B–M = ต.ค.–ก.ย. · (O = ค่าวิชาชีพ · P = ปจต)
    // ไฟล์ที่ส่งออกจากหน้าเงินเดือนลูกจ้าง: B = ตำแหน่ง แล้วจึงเป็นเดือน
    // รวมแถวที่ยังไม่มีชื่อแต่มีตัวเลข (เช่น ค่าวิชาชีพที่กรอกไว้ล่วงหน้า)
    const head = s.rows.findIndex((r) => r && /^(รายชื่อ|ชื่อ)/.test(text(r[0])));
    const roleCol = head >= 0 && text(s.rows[head][1]) === 'ตำแหน่ง';
    const o = roleCol ? 1 : 0;
    const body = s.rows.slice(head >= 0 ? head + 1 : 2);
    const has = (r: unknown[]) => (text(r[0]) && !/^(รวม|total)/i.test(text(r[0]))) || (!text(r[0]) && (r.slice(1 + o, 13 + o).some((v) => toNum(v)) || (extra && (toNum(r[14 + o]) || toNum(r[15 + o])))));
    const list = body.filter((r) => r && has(r)).map((r): Person => {
      const role = roleCol ? WAGE_ROLES.find((x) => x.label === text(r[1]) || x.key === text(r[1]).toLowerCase())?.key : undefined;
      return { name: text(r[0]).slice(0, 200), months: FY_MONTHS.map((_, i) => toNum(r[1 + o + i])),
        ...(extra ? { pts: toNum(r[14 + o]), pos: toNum(r[15 + o]) } : {}), ...(role && role !== 'wk' ? { role } : {}) };
    });
    return { people: list.slice(0, 200) };
  };
  const sal = people(find(PATTERN.salary), true); if (sal) out.salary = sal;
  const wage = people(find(PATTERN.wage), false); if (wage) out.wage = wage;

  const sup = find(PATTERN.supplies);
  if (sup) {
    // ช่วงละเดือน: แถวแรกของช่วงมีชื่อเดือนในคอลัมน์ A · B = รายการ · C–AG = วันที่ 1–31
    const months: Record<string, SupplyItem[]> = {};
    let cur: number | null = null, o = 1; // o = คอลัมน์ชื่อรายการ (แบบฟอร์ม = B · ไฟล์ที่ส่งออก = A)
    for (const r of sup.rows) {
      const m = monthOf(r[0]);
      if (m && toNum(r[1]) === 1 && toNum(r[2]) === 2) { cur = m; o = 0; continue; } // หัวเดือนของไฟล์ที่ส่งออก: เดือน | 1 | 2 | …
      if (m) { cur = m; o = 1; }
      // แถวหัววันที่ (1, 2, 3…) หรือแถวสรุป TOTAL = จบช่วงของเดือนก่อน
      if (!m && (toNum(r[2]) === 1 && toNum(r[3]) === 2 || /^total$/i.test(text(r[0])))) { cur = null; continue; }
      const name = text(r[o]);
      if (!cur || !name || /^(รวม|total)$/i.test(name)) continue;
      (months[cur] ??= []).push({ name: name.slice(0, 200), days: Array.from({ length: 31 }, (_, d) => toNum(r[o + 1 + d])) });
    }
    out.supplies = { months };
  }
  const rep = find(PATTERN.repairs);
  if (rep) {
    // ไฟล์ที่ส่งออกมีคอลัมน์ "รวม" ก่อนหมายเหตุ · ข้ามแถวก่อนหัวตาราง (ชื่อเรื่อง)
    const head = rep.rows.findIndex((r) => r && text(r[0]) === 'เลขที่ใบส่งซ่อม');
    const noteAt = head >= 0 && text(rep.rows[head][5]) === 'รวม' ? 6 : 5;
    const rows = rep.rows.slice(head + 1).filter((r) => { const a = text(r?.[0]); return a && a !== 'เลขที่ใบส่งซ่อม' && !a.startsWith('ปีงบประมาณ') && !/^(total|รวม)/i.test(a); })
      .map((r): RepairRow => ({ no: text(r[0]).slice(0, 100), problem: text(r[1]).slice(0, 1000), material: toNum(r[2]), labor: toNum(r[3]), ops: toNum(r[4]), note: text(r[noteAt]).slice(0, 1000) }));
    out.repairs = { rows: rows.slice(0, 1000) };
  }
  return out;
}

/** ยอดรวมรายเดือนจากหน้าเงินเดือน (พยาบาลวิชาชีพ) และหน้าเงินเดือนลูกจ้าง (PN / NA / พนักงานประจำหอ)
 *  เงินเดือน = ผลรวมรายเดือน · ค่าวิชาชีพ (ปจต) และ พตส. ของพยาบาลวิชาชีพ นับเฉพาะเดือนที่คนนั้นมีเงินเดือน
 *  คืนเฉพาะคอลัมน์ของตำแหน่งที่มีรายชื่อ (ตำแหน่งที่ไม่มีรายชื่อยังกรอกเองในหน้ารายจ่ายได้) */
export function salaryTotals(sal: PeopleDoc | null, wage: PeopleDoc | null): Record<string, Num[]> {
  const out: Record<string, Num[]> = {};
  const add = (k: string, i: number, v: number | null | undefined) => { out[k] ??= blank(12); if (v) out[k][i] = (out[k][i] ?? 0) + v; };
  // หน้าเงินเดือน = พยาบาลวิชาชีพ
  for (const p of sal?.people ?? []) {
    add('rn_salary', 0, null); add('rn_pro', 0, null); add('rn_pts', 0, null);
    p.months.forEach((m, i) => { if (m === null) return; add('rn_salary', i, m); add('rn_pro', i, p.pos); add('rn_pts', i, p.pts); });
  }
  // หน้าเงินเดือนลูกจ้าง = PN / NA / พนักงานประจำหอ ตามตำแหน่ง
  for (const p of wage?.people ?? []) {
    const r = p.role && p.role !== 'rn' ? p.role : 'wk';
    add(`${r}_salary`, 0, null); p.months.forEach((m, i) => add(`${r}_salary`, i, m));
  }
  return out;
}
/** ใส่ยอดจากหน้าเงินเดือนลงหน้ารายจ่าย (ทับคอลัมน์ที่ดึงมา) */
export function withSalary(e: ExpenseDoc, sal: PeopleDoc | null, wage: PeopleDoc | null): ExpenseDoc {
  const { fromSalary: _, linked: before, ...rest } = e; void _;
  const t = salaryTotals(sal, wage);
  // คอลัมน์ที่เคยดึงมาแต่ตอนนี้ไม่มีรายชื่อแล้ว: ล้างค่าเดิมออก (กรอกเองต่อได้)
  for (const k of before ?? []) if (!t[k]) rest.values = { ...rest.values, [k]: blank(12) };
  const keys = Object.keys(t);
  return keys.length ? { ...rest, values: { ...rest.values, ...t }, linked: keys } : rest;
}
