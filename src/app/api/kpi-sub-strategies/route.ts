import { NextResponse } from 'next/server';
import { currentUser, db, fail, unexpected } from '@/lib/audits/chartServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// รายชื่อกลยุทธ์ย่อย (supabase/kpi_sub_strategy.sql) · ยังไม่ได้รัน SQL = ส่ง missing: true
export async function GET() {
  try {
    if (!await currentUser()) return fail('กรุณาเข้าสู่ระบบ', 401);
    const { data, error } = await db().from('kpi_sub_strategies').select('code,strategic_id,name,sort').order('sort').order('code');
    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') return NextResponse.json({ items: [], missing: true }, { headers: { 'Cache-Control': 'no-store' } });
      return unexpected(error);
    }
    return NextResponse.json({ items: data ?? [], missing: false }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return unexpected(e); }
}
