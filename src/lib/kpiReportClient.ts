/** อ่านตัวชี้วัด + ผลที่บันทึกผ่านเซิร์ฟเวอร์ (แทนการอ่าน Supabase จากเบราว์เซอร์ที่ติดสิทธิ์) */
export async function fetchKpis(params: { category?: string; kpi_type?: string } = {}): Promise<{ data: any[] | null; error: { message: string } | null }> {
  try {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
    const r = await fetch('/api/kpi-report' + (qs.size ? `?${qs}` : ''), { cache: 'no-store' });
    const body = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(body?.items)) return { data: null, error: { message: body?.error || 'อ่านตัวชี้วัดไม่สำเร็จ' } };
    return { data: body.items, error: null };
  } catch (e) {
    return { data: null, error: { message: e instanceof Error ? e.message : 'อ่านตัวชี้วัดไม่สำเร็จ' } };
  }
}

async function call(method: 'GET' | 'POST' | 'DELETE', query: Record<string, string | number | null | undefined>, body?: unknown) {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => [k, String(v)]));
  const r = await fetch('/api/kpi-entries' + (qs.size ? `?${qs}` : ''), { method, cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'ดำเนินการไม่สำเร็จ');
  return data;
}
/** บันทึก/อ่าน/ลบ ผลตัวชี้วัดผ่านเซิร์ฟเวอร์ */
export const kpiEntries = {
  get: (kpi_id: number, department_id: number | null, year?: number, month?: string) => call('GET', { kpi_id, department_id, year, month }) as Promise<{ analysis: any; entry: any }>,
  saveEntry: (payload: { kpi_id: number; department_id: number | null; year: number; month: string; value: number; numerator: number | null; denominator: number | null }) => call('POST', {}, { action: 'entry', ...payload }),
  save3P: (payload: { kpi_id: number; department_id: number | null; purpose: string; process: string; performance: string }) => call('POST', {}, { action: '3p', ...payload }),
  saveKpiNote: (kpi_id: number | string, changes: { action_note?: string; comparison?: string; sub_strategy?: string | null }) => call('POST', {}, { action: 'kpi-note', kpi_id, ...changes }),
  remove: (id: number | string) => call('DELETE', { id }),
};

export type SubStrategy = { code: string; strategic_id: string; name: string; sort: number };
/** รายชื่อกลยุทธ์ย่อย · missing = ยังไม่ได้รัน supabase/kpi_sub_strategy.sql */
export async function fetchSubStrategies(): Promise<{ items: SubStrategy[]; missing: boolean }> {
  try {
    const r = await fetch('/api/kpi-sub-strategies', { cache: 'no-store' });
    const body = await r.json().catch(() => null);
    return { items: Array.isArray(body?.items) ? body.items : [], missing: !!body?.missing };
  } catch { return { items: [], missing: false }; }
}
