// วันที่แบบไทย (พ.ศ.) ↔ ISO (ค.ศ. YYYY-MM-DD ที่เก็บในระบบ)
export const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

/** "2028-10-28" → "28 ต.ค. 2571" */
export function formatThaiDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${TH_MONTHS[Number(m[2]) - 1] ?? ''} ${Number(m[1]) + 543}`;
}

/** แปลงข้อความที่พิมพ์เป็น ISO: "28 ต.ค. 2571", "28/10/2571", "28-10-71", "28.10.2028", "28 ตุลาคม 2571" · ปี 2 หลัก = 25xx · ปี > 2400 = พ.ศ. · คืน null ถ้าไม่ถูกต้อง */
export function parseThaiDate(text: string): string | null {
  const t = text.trim().replace(/\s+/g, ' ');
  if (!t) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return valid(Number(t.slice(0, 4)), Number(t.slice(5, 7)), Number(t.slice(8, 10)));
  let d: number, mo: number, y: number;
  const num = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{2}|\d{4})$/.exec(t);
  if (num) { d = Number(num[1]); mo = Number(num[2]); y = Number(num[3]); }
  else {
    const word = /^(\d{1,2}) ?([ก-๙.]+) ?(\d{2}|\d{4})$/.exec(t);
    if (!word) return null;
    const key = word[2].replace(/\./g, '');
    mo = TH_MONTHS.findIndex((x) => x.replace(/\./g, '') === key) + 1 || FULL.findIndex((x) => x === word[2] || x.startsWith(key) && key.length >= 3) + 1;
    if (!mo) return null;
    d = Number(word[1]); y = Number(word[3]);
  }
  if (y < 100) y += 2500;
  if (y > 2400) y -= 543;
  return valid(y, mo, d);
}
function valid(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
