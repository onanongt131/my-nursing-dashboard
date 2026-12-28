import WorkHub from '@/components/WorkHub';
import { dashboardContext } from '@/lib/auth/dashboardContext';
import { withOpdHub } from '@/lib/opdUnits';

/** หน้า "ระบบงาน": รวมเมนูทุกกลุ่มไว้ในหน้าเดียว เต็มความกว้างหน้าจอ */
export default async function WorkPage() {
  const { profile, departments } = await dashboardContext();
  const units = withOpdHub(departments ?? []).flatMap((d: { id?: unknown; Department?: string; department_name?: string; name?: string; group?: string | null }) => {
    const name = d.Department || d.department_name || d.name;
    return d.id == null || !name ? [] : [{ id: String(d.id), name, group: d.group || 'กลุ่มงานทั่วไป' }];
  });
  const canEntry = !!profile && (profile.role === 'admin' || profile.role === 'head_nurse' || profile.permissions?.includes('pressure_sore_all'));
  return <WorkHub units={units} pressureSoreEntry={canEntry} />;
}
