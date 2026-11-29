// สรุปอัตรากำลังทั้งองค์กรของเดือนล่าสุดที่มีข้อมูล (WISN ratio และ Skill Mix) จาก /api/workforce-dashboard
export type Workforce = { month: string; rn: number; req: number; mixRn: number; mixAll: number; mixTarget: number | null } | null;
const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const thMonth = (m: string) => { const [y, mo] = m.split('-').map(Number); return `${['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][mo - 1]} ${(y + 543) % 100}`; };
/** อัตรากำลังเดือนล่าสุดที่มีข้อมูล (ย้อนหลังไม่เกิน 4 เดือน) */
export async function loadWorkforce(): Promise<Workforce> {
  const now = new Date();
  for (let back = 0; back < 4; back++) {
    const month = ym(new Date(now.getFullYear(), now.getMonth() - back, 1));
    const res = await fetch(`/api/workforce-dashboard?month=${month}`, { cache: 'no-store' }).catch(() => null);
    if (!res?.ok) continue;
    const items: any[] = (await res.json().catch(() => ({})))?.items ?? [];
    const sum = (key: string) => items.reduce((t, u) => t + (Number(u[key]) || 0), 0);
    const rn = sum('rnSum'), req = sum('reqSum'), mixRn = sum('mixRn'), mixAll = sum('mixAll');
    if (req <= 0 && mixAll <= 0) continue;
    const mixTarget = mixAll > 0 ? items.reduce((t, u) => t + (Number(u.rnTarget) || 0) * (Number(u.mixAll) || 0), 0) / mixAll : null;
    return { month, rn, req, mixRn, mixAll, mixTarget };
  }
  return null;
}
