// หน่วยงาน OPD: ทุกหน่วยในกลุ่ม OPD ของเมนูหน่วยงาน (รวมศูนย์ใจรักษ์ ศูนย์ดูแลบาดแผล) หรือชื่อมี OPD/ผู้ป่วยนอก
export const OPD_HUB_ID = 'opd';
export const OPD_HUB_NAME = 'OPD (รวมทุกหน่วย)';
const OPD_RE = /(^|[^a-z])opd([^a-z]|$)|ผู้ป่วยนอก/i;
type Dept = { id?: unknown; Department?: string | null; department_name?: string | null; name?: string | null; group?: string | null; group_name?: string | null };
export const deptName = (d: Dept) => String(d.Department || d.department_name || d.name || '');
export const isOpdGroup = (group: unknown) => OPD_RE.test(String(group ?? ''));
export const isOpdUnit = (d: Dept) => String(d.id) !== OPD_HUB_ID && (isOpdGroup(d.group || d.group_name) || OPD_RE.test(deptName(d)));

/** เพิ่มรายการ "OPD (รวมทุกหน่วย)" เป็นรายการแรกของกลุ่ม OPD ในเมนูหน่วยงาน */
export function withOpdHub<T extends Dept>(departments: T[]): T[] {
  const first = departments.findIndex(isOpdUnit);
  if (first < 0 || departments.some(d => String(d.id) === OPD_HUB_ID)) return departments;
  const group = departments[first].group || departments[first].group_name || 'OPD';
  const hub = { id: OPD_HUB_ID, Department: OPD_HUB_NAME, name: OPD_HUB_NAME, group, group_name: group } as unknown as T;
  return [...departments.slice(0, first), hub, ...departments.slice(first)];
}
