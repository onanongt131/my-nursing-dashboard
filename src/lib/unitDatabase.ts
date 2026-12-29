// ฐานข้อมูลของหน่วยงาน: 5 ฐาน แต่ละฐาน = ตารางกรอกข้อมูล + ไฟล์แนบ
export type DbColumn = { key: string; label: string; type?: 'text' | 'number' | 'date' | 'select' | 'photo' | 'computed'; options?: string[]; width?: number; sticky?: boolean; nurseOnly?: boolean };
export type DbKindDef = { kind: DbKind; label: string; icon: string; hint: string; columns: DbColumn[]; link?: { tab: string; label: string } };
export const NURSE = 'พยาบาลวิชาชีพ';
export const DB_KINDS = ['budget', 'quality', 'equipment', 'personnel', 'stats'] as const;
export type DbKind = (typeof DB_KINDS)[number];

export const DB_DEFS: DbKindDef[] = [
  { kind: 'budget', label: 'งบประมาณ', icon: '💰', hint: 'งบประมาณที่ได้รับและรายจ่ายรายปี/รายโครงการ (ย้อนหลังได้) และไฟล์เอกสารงบประมาณ', link: { tab: 'budget', label: 'เปิดแผนงบประมาณ' },
    columns: [{ key: 'item', label: 'รายการ / โครงการ', width: 16 }, { key: 'year', label: 'ปีงบ', type: 'number', width: 4.5 }, { key: 'source', label: 'แหล่งงบประมาณ', type: 'select', options: ['เงินบำรุง', 'งบประมาณแผ่นดิน', 'เงินบริจาค', 'อื่น ๆ'], width: 8 },
      { key: 'budget', label: 'งบที่ได้รับ (บาท)', type: 'number', width: 7 }, { key: 'spent', label: 'ใช้ไป (บาท)', type: 'number', width: 7 }, { key: 'note', label: 'หมายเหตุ', width: 12 }] },
  { kind: 'quality', label: 'ฐานคุณภาพบริการ', icon: '🏅', hint: 'ตัวชี้วัดคุณภาพการพยาบาล 6 มิติของหน่วยงาน (ลงผลรายปี ดู Trend และดาวน์โหลด Excel) และผลงานคุณภาพ เช่น CQI, งาน QA, R2R, นวัตกรรม, มาตรฐาน, การรับรอง',
    columns: [{ key: 'title', label: 'เรื่อง / ผลงาน', width: 18 }, { key: 'type', label: 'ประเภท', type: 'select', options: ['CQI', 'QA', 'R2R', 'นวัตกรรม', 'แนวปฏิบัติ / CNPG', 'มาตรฐาน / การรับรอง', 'อื่น ๆ'], width: 9 },
      { key: 'year', label: 'ปีงบ', type: 'number', width: 4.5 }, { key: 'owner', label: 'ผู้รับผิดชอบ', width: 10 }, { key: 'status', label: 'สถานะ', type: 'select', options: ['วางแผน', 'กำลังดำเนินการ', 'เสร็จสิ้น', 'นำไปใช้จริง', 'เผยแพร่ / ได้รางวัล'], width: 9 }, { key: 'note', label: 'ผลลัพธ์ / หมายเหตุ', width: 14 }] },
  { kind: 'equipment', label: 'ฐานเครื่องมือแพทย์', icon: '🩺', hint: 'ทะเบียนเครื่องมือแพทย์ของหน่วยงาน พร้อมรูปประกอบ · วันครบกำหนดสอบเทียบที่เลยแล้วเป็นสีแดง ภายใน 30 วันเป็นสีเหลือง',
    columns: [{ key: 'photo', label: 'รูป', type: 'photo', width: 4.5 }, { key: 'name', label: 'ชื่อเครื่องมือ', width: 13 }, { key: 'asset', label: 'เลขครุภัณฑ์', width: 9 }, { key: 'model', label: 'ยี่ห้อ / รุ่น', width: 9 }, { key: 'qty', label: 'จำนวน', type: 'number', width: 4.5 },
      { key: 'calibrated', label: 'สอบเทียบล่าสุด', type: 'date', width: 8 }, { key: 'due', label: 'ครบกำหนดสอบเทียบ', type: 'date', width: 8 }, { key: 'status', label: 'สถานะ', type: 'select', options: ['ใช้งานได้', 'ส่งซ่อม', 'ชำรุด', 'รอจำหน่าย'], width: 7 }, { key: 'note', label: 'หมายเหตุ', width: 10 }] },
  { kind: 'personnel', label: 'ฐานบุคลากร', icon: '👥', hint: 'ข้อมูลบุคลากรของหน่วยงาน · หัวหน้าหน่วยงาน หัวหน้าพยาบาล และผู้ดูแลระบบเห็นทั้งหมด บุคลากรเห็นและแก้ได้เฉพาะข้อมูลของตนเอง · ช่องสีเทาคำนวณอัตโนมัติ (อายุตัว, Generation, อายุงาน, Benner ตามอายุงาน) · ช่องเฉพาะพยาบาลจะเว้นว่างสำหรับตำแหน่งอื่น · ใบประกอบที่หมดอายุแล้วเป็นสีแดง ภายใน 90 วันเป็นสีเหลือง',
    columns: [{ key: 'name', label: 'ชื่อ-สกุล (ไทย)', width: 11, sticky: true }, { key: 'nameEn', label: 'ชื่อ-สกุล (อังกฤษ)', width: 11 },
      { key: 'birth', label: 'วันเดือนปีเกิด', type: 'date', width: 8 }, { key: 'age', label: 'อายุตัว', type: 'computed', width: 4.5 }, { key: 'gen', label: 'Generation', type: 'computed', width: 6 },
      { key: 'position', label: 'ตำแหน่ง', type: 'select', options: ['พยาบาลวิชาชีพชำนาญการพิเศษ', 'พยาบาลวิชาชีพชำนาญการ', 'พยาบาลวิชาชีพปฏิบัติการ', NURSE, 'ผู้ช่วยพยาบาล', 'พนักงานช่วยเหลือคนไข้', 'พนักงานประจำตึก', 'พนักงานบริการ', 'อื่น ๆ'], width: 13 },
      { key: 'license', label: 'เลขที่ใบประกอบวิชาชีพ', width: 8, nurseOnly: true }, { key: 'council', label: 'เลขที่สมาชิกสภา', width: 7, nurseOnly: true }, { key: 'licenseExp', label: 'วันหมดอายุ', type: 'date', width: 8, nurseOnly: true },
      { key: 'start', label: 'วันที่เริ่มงาน', type: 'date', width: 8 }, { key: 'appointed', label: 'วันบรรจุรับราชการ', type: 'date', width: 8 }, { key: 'tenure', label: 'อายุงาน', type: 'computed', width: 6.5 },
      { key: 'benner', label: 'Benner', type: 'computed', width: 8, nurseOnly: true },
      { key: 'education', label: 'วุฒิการศึกษา', type: 'select', options: ['ประกาศนียบัตร', 'ปริญญาตรี', 'ปริญญาโท', 'ปริญญาเอก', 'อื่น ๆ'], width: 7.5 },
      { key: 'gradYear', label: 'ปีที่จบการศึกษา', type: 'number', width: 5.5 }, { key: 'institute', label: 'สถาบันที่จบการศึกษา', width: 11 },
      { key: 'specialty', label: 'การพยาบาลเฉพาะทาง', width: 11, nurseOnly: true }, { key: 'specialtyYear', label: 'ปีที่จบเฉพาะทาง', type: 'number', width: 5.5, nurseOnly: true },
      { key: 'nurseClub', label: 'สมาชิกชมรมพยาบาลภก.', type: 'select', options: ['เป็นสมาชิก', 'ไม่เป็นสมาชิก'], width: 7.5, nurseOnly: true },
      { key: 'peer', label: 'สมาชิกเพื่อนช่วยเพื่อน', type: 'select', options: ['เป็นสมาชิก', 'ไม่เป็นสมาชิก'], width: 7.5 },
      { key: 'note', label: 'หมายเหตุ', width: 9 }] },
  { kind: 'stats', label: 'ฐานสถิติ', icon: '📊', hint: 'สถิติสำคัญของหน่วยงานที่ไม่ได้มาจากระบบ เช่น 5 อันดับโรค หัตถการ หรือสถิติรายปี', link: { tab: 'daily_stats', label: 'เปิดสถิติหอผู้ป่วยรายเดือน' },
    columns: [{ key: 'period', label: 'ปี / เดือน', width: 7 }, { key: 'item', label: 'รายการสถิติ', width: 18 }, { key: 'value', label: 'จำนวน / ค่า', type: 'number', width: 7 }, { key: 'unit', label: 'หน่วย', width: 6 }, { key: 'note', label: 'หมายเหตุ', width: 14 }] },
];
export const DB_DEF = Object.fromEntries(DB_DEFS.map((d) => [d.kind, d])) as Record<DbKind, DbKindDef>;
export const isDbKind = (v: unknown): v is DbKind => typeof v === 'string' && (DB_KINDS as readonly string[]).includes(v);

export type DbRow = Record<string, string>;
export type DbFile = { id: string; title: string; name: string; path: string; size: number; type: string; uploadedAt: string };
export type DbContent = { rows: DbRow[]; files: DbFile[] };
export const emptyDb = (): DbContent => ({ rows: [], files: [] });

/** ตรวจตารางก่อนบันทึก (ไฟล์จัดการผ่าน API ไฟล์เท่านั้น) */
export function validRows(kind: DbKind, rows: unknown): rows is DbRow[] {
  const keys = new Set(DB_DEF[kind].columns.filter((c) => c.type !== 'computed').map((c) => c.key));
  return Array.isArray(rows) && rows.length <= 500 && rows.every((r) => r && typeof r === 'object' && !Array.isArray(r)
    && Object.entries(r).every(([k, v]) => keys.has(k) && typeof v === 'string' && v.length <= 1000));
}
export function validFiles(v: unknown): v is DbFile[] {
  return Array.isArray(v) && v.every((f) => f && typeof f.id === 'string' && typeof f.title === 'string' && typeof f.name === 'string' && typeof f.path === 'string' && Number.isFinite(f.size) && typeof f.type === 'string' && typeof f.uploadedAt === 'string');
}

/** ไฟล์ที่แนบได้ (ตรวจทั้งนามสกุลและเนื้อไฟล์) */
export const FILE_TYPES: Record<string, { mime: string; magic: (b: Uint8Array) => boolean }> = {
  pdf: { mime: 'application/pdf', magic: (b) => String.fromCharCode(...b.slice(0, 5)) === '%PDF-' },
  png: { mime: 'image/png', magic: (b) => b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71 },
  jpg: { mime: 'image/jpeg', magic: (b) => b[0] === 255 && b[1] === 216 },
  jpeg: { mime: 'image/jpeg', magic: (b) => b[0] === 255 && b[1] === 216 },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', magic: (b) => b[0] === 80 && b[1] === 75 },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: (b) => b[0] === 80 && b[1] === 75 },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', magic: (b) => b[0] === 80 && b[1] === 75 },
  csv: { mime: 'text/csv', magic: (b) => !b.slice(0, 512).includes(0) },
};
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_FILES = 100;

/** สีเตือนวันครบกำหนด: overdue / soon / null */
export function dueTone(date: string, soonDays: number, today = new Date()): 'overdue' | 'soon' | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(date + 'T00:00:00'), t = new Date(today.toISOString().slice(0, 10) + 'T00:00:00');
  const days = (d.getTime() - t.getTime()) / 86400000;
  return days < 0 ? 'overdue' : days <= soonDays ? 'soon' : null;
}
export const DUE_RULES: Partial<Record<DbKind, { key: string; soon: number }>> = { equipment: { key: 'due', soon: 30 }, personnel: { key: 'licenseExp', soon: 90 } };

/** อ่านข้อมูลเก่าแบบยืดหยุ่น: ตัดคอลัมน์ที่ไม่มีแล้ว (ไม่ทิ้งทั้งแถว) · ฐานบุคลากรเดิม training → specialty */
export function cleanRows(kind: DbKind, rows: unknown): DbRow[] {
  if (!Array.isArray(rows)) return [];
  const keys = new Set(DB_DEF[kind].columns.filter((c) => c.type !== 'computed').map((c) => c.key));
  return rows.filter((r) => r && typeof r === 'object' && !Array.isArray(r)).slice(0, 500).map((r: Record<string, unknown>) => {
    const src = kind === 'personnel' && typeof r.training === 'string' && !r.specialty ? { ...r, specialty: r.training } : r;
    return Object.fromEntries(Object.entries(src).filter(([k, v]) => keys.has(k) && typeof v === 'string').map(([k, v]) => [k, (v as string).slice(0, 1000)]));
  });
}

export const isNurse = (position?: string) => !position || /พยาบาลวิชาชีพ|RN\b/i.test(position);
/** ตำแหน่งอื่นที่ไม่ใช่พยาบาล: ล้างช่องเฉพาะพยาบาล */
export function applyNurseRule(kind: DbKind, row: DbRow): DbRow {
  if (isNurse(row.position)) return row;
  const drop = new Set(DB_DEF[kind].columns.filter((c) => c.nurseOnly).map((c) => c.key));
  return Object.fromEntries(Object.entries(row).filter(([k]) => !drop.has(k)));
}

const ymd = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T00:00:00') : null);
function span(from: Date, to: Date) {
  let y = to.getFullYear() - from.getFullYear(), m = to.getMonth() - from.getMonth();
  if (to.getDate() < from.getDate()) m--;
  if (m < 0) { y--; m += 12; }
  return { y, m };
}
/** Generation ตามปีเกิด (ค.ศ.) */
export function generation(year: number) {
  return year <= 1945 ? 'Silent' : year <= 1964 ? 'Baby Boomer' : year <= 1980 ? 'Gen X' : year <= 1996 ? 'Gen Y' : year <= 2012 ? 'Gen Z' : 'Gen Alpha';
}
/** ค่าคำนวณอัตโนมัติ: อายุตัว (ปี), Generation, อายุงาน (ปี เดือน นับจากวันที่เริ่มงาน หรือวันบรรจุ) */
export function computedValue(key: string, row: DbRow, today = new Date()): string {
  if (key === 'age') { const b = ymd(row.birth); return b && b <= today ? String(span(b, today).y) : ''; }
  if (key === 'gen') { const b = ymd(row.birth); return b ? generation(b.getFullYear()) : ''; }
  if (key === 'benner') { // ตามอายุงาน (ปีเต็ม): <1 novice, <3 advanced beginner, <5 competent, <10 proficient, ≥10 expert
    const s = ymd(row.start) ?? ymd(row.appointed);
    if (!s || s > today) return '';
    const y = span(s, today).y;
    return y < 1 ? 'novice' : y < 3 ? 'advanced beginner' : y < 5 ? 'competent' : y < 10 ? 'proficient' : 'expert';
  }
  if (key === 'tenure') {
    const s = ymd(row.start) ?? ymd(row.appointed);
    if (!s || s > today) return '';
    const { y, m } = span(s, today);
    return y ? `${y} ปี${m ? ` ${m} ด.` : ''}` : `${m} ด.`;
  }
  return '';
}
