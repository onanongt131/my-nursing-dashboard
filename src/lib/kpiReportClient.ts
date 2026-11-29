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
