import 'server-only';
import { db } from '@/lib/audits/chartServer';
import { isDialysis, usesManualTotals } from './dialysisStats';

export async function isDialysisDepartment(id: number) {
  const { data, error } = await db().from('departments').select('Department').eq('id', id).maybeSingle();
  if (error) throw error;
  return isDialysis(data?.Department);
}

/** ไตเทียม/ER: กรอกยอดรายเดือนเอง ไม่ดึงจากสถิติรายเวร */
export async function isManualTotalsDepartment(id: number) {
  const { data, error } = await db().from('departments').select('Department').eq('id', id).maybeSingle();
  if (error) throw error;
  return usesManualTotals(data?.Department);
}
