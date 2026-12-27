// ฐานข้อมูลของหน่วยงาน: 5 ฐาน แต่ละฐาน = ตารางกรอกข้อมูล + ไฟล์แนบ
export type DbColumn = { key: string; label: string; type?: 'text' | 'number' | 'date' | 'select' | 'photo'; options?: string[]; width?: number };
export type DbKindDef = { kind: DbKind; label: string; icon: string; hint: string; columns: DbColumn[]; link?: { tab: string; label: string } };
export const DB_KINDS = ['budget', 'quality', 'equipment', 'personnel', 'stats'] as const;
export type DbKind = (typeof DB_KINDS)[number];

export const DB_DEFS: DbKindDef[] = [
  { kind: 'budget', label: 'งบประมาณ', icon: '💰', hint: 'งบประมาณที่ได้รับและรายจ่ายรายปี/รายโครงการ (ย้อนหลังได้) · รายจ่ายรายเดือนอยู่ในแท็บแผนงบประมาณ', link: { tab: 'budget', label: 'เปิดแผนงบประมาณ' },
    columns: [{ key: 'item', label: 'รายการ / โครงการ', width: 16 }, { key: 'year', label: 'ปีงบ', type: 'number', width: 4.5 }, { key: 'source', label: 'แหล่งงบประมาณ', type: 'select', options: ['เงินบำรุง', 'งบประมาณแผ่นดิน', 'เงินบริจาค', 'อื่น ๆ'], width: 8 },
      { key: 'budget', label: 'งบที่ได้รับ (บาท)', type: 'number', width: 7 }, { key: 'spent', label: 'ใช้ไป (บาท)', type: 'number', width: 7 }, { key: 'note', label: 'หมายเหตุ', width: 12 }] },
  { kind: 'quality', label: 'ฐานคุณภาพบริการ', icon: '🏅', hint: 'ผลงานคุณภาพของหน่วยงาน เช่น CQI, งาน QA, R2R, นวัตกรรม, มาตรฐาน, การรับรอง',
    columns: [{ key: 'title', label: 'เรื่อง / ผลงาน', width: 18 }, { key: 'type', label: 'ประเภท', type: 'select', options: ['CQI', 'QA', 'R2R', 'นวัตกรรม', 'แนวปฏิบัติ / CNPG', 'มาตรฐาน / การรับรอง', 'อื่น ๆ'], width: 9 },
      { key: 'year', label: 'ปีงบ', type: 'number', width: 4.5 }, { key: 'owner', label: 'ผู้รับผิดชอบ', width: 10 }, { key: 'status', label: 'สถานะ', type: 'select', options: ['วางแผน', 'กำลังดำเนินการ', 'เสร็จสิ้น', 'นำไปใช้จริง', 'เผยแพร่ / ได้รางวัล'], width: 9 }, { key: 'note', label: 'ผลลัพธ์ / หมายเหตุ', width: 14 }] },
  { kind: 'equipment', label: 'ฐานเครื่องมือแพทย์', icon: '🩺', hint: 'ทะเบียนเครื่องมือแพทย์ของหน่วยงาน พร้อมรูปประกอบ · วันครบกำหนดสอบเทียบที่เลยแล้วเป็นสีแดง ภายใน 30 วันเป็นสีเหลือง',
    columns: [{ key: 'photo', label: 'รูป', type: 'photo', width: 4.5 }, { key: 'name', label: 'ชื่อเครื่องมือ', width: 13 }, { key: 'asset', label: 'เลขครุภัณฑ์', width: 9 }, { key: 'model', label: 'ยี่ห้อ / รุ่น', width: 9 }, { key: 'qty', label: 'จำนวน', type: 'number', width: 4.5 },
      { key: 'calibrated', label: 'สอบเทียบล่าสุด', type: 'date', width: 8 }, { key: 'due', label: 'ครบกำหนดสอบเทียบ', type: 'date', width: 8 }, { key: 'status', label: 'สถานะ', type: 'select', options: ['ใช้งานได้', 'ส่งซ่อม', 'ชำรุด', 'รอจำหน่าย'], width: 7 }, { key: 'note', label: 'หมายเหตุ', width: 10 }] },
  { kind: 'personnel', label: 'ฐานบุคลากร', icon: '👥', hint: 'ข้อมูลบุคลากรของหน่วยงาน · เห็นเฉพาะบุคลากรของหน่วยงาน หัวหน้าพยาบาล และผู้ดูแลระบบ · ใบประกอบวิชาชีพที่หมดอายุแล้วเป็นสีแดง ภายใน 90 วันเป็นสีเหลือง',
    columns: [{ key: 'name', label: 'ชื่อ-สกุล', width: 12 }, { key: 'position', label: 'ตำแหน่ง', type: 'select', options: ['พยาบาลวิชาชีพ', 'ผู้ช่วยพยาบาล (PN)', 'ผู้ช่วยเหลือคนไข้ (NA)', 'พนักงานประจำหอ', 'อื่น ๆ'], width: 9 },
      { key: 'start', label: 'วันที่เริ่มงานในหน่วยงาน', type: 'date', width: 8 }, { key: 'license', label: 'เลขใบประกอบวิชาชีพ', width: 8 }, { key: 'licenseExp', label: 'ใบประกอบหมดอายุ', type: 'date', width: 8 },
      { key: 'training', label: 'การอบรมเฉพาะทาง / ความเชี่ยวชาญ', width: 14 }, { key: 'note', label: 'หมายเหตุ', width: 9 }] },
  { kind: 'stats', label: 'ฐานสถิติ', icon: '📊', hint: 'สถิติสำคัญของหน่วยงานที่ไม่ได้มาจากระบบ เช่น 5 อันดับโรค หัตถการ หรือสถิติรายปี · สถิติรายวัน/รายเดือนจาก VNDR อยู่ในแท็บสถิติหอผู้ป่วยรายเดือน', link: { tab: 'daily_stats', label: 'เปิดสถิติหอผู้ป่วยรายเดือน' },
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
  const keys = new Set(DB_DEF[kind].columns.map((c) => c.key));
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
