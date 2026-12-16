"use client";

import PasswordInput from '@/components/PasswordInput';
import { useEffect, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

type Phase = 'checking' | 'ready' | 'invalid' | 'done';

/**
 * ตั้งรหัสผ่านใหม่จากลิงก์ในอีเมล รองรับ 3 รูปแบบลิงก์ของ Supabase
 *  1) ?token_hash=...&type=recovery  (แนะนำ: เปิดจากเครื่อง/เบราว์เซอร์ใดก็ได้ ต้องแก้แม่แบบอีเมลใน Supabase)
 *  2) ?code=...                       (PKCE: ต้องเปิดในเบราว์เซอร์เดียวกับที่กดขอรีเซ็ต)
 *  3) #access_token=...               (implicit)
 */
export default function UpdatePasswordPage() {
  // ลิงก์ ?code= (PKCE) ใช้ client ของ @supabase/ssr ที่เก็บ code verifier ไว้ • ลิงก์แบบ #access_token / token_hash ใช้ client ธรรมดา
  const [pkce] = useState(() => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!));
  const [plain] = useState(() => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }));
  const [supabase, setSupabase] = useState<SupabaseClient>(() => plain);
  const [phase, setPhase] = useState<Phase>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const url = new URL(window.location.href);
      const tokenHash = url.searchParams.get('token_hash');
      const code = url.searchParams.get('code');
      const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
      const linkError = url.searchParams.get('error_description') || hash.get('error_description');
      let ok = false, reason = linkError || '';
      try {
        if (tokenHash) {
          const { error } = await plain.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
          ok = !error; if (error) reason = error.message;
        } else if (code) {
          const { error } = await pkce.auth.exchangeCodeForSession(code);
          ok = !error; if (error) reason = error.message; else setSupabase(pkce as unknown as SupabaseClient);
        } else if (hash.get('access_token') && hash.get('refresh_token')) {
          const { error } = await plain.auth.setSession({ access_token: hash.get('access_token')!, refresh_token: hash.get('refresh_token')! });
          ok = !error; if (error) reason = error.message;
        }
        if (!ok && !code) { const { data } = await plain.auth.getSession(); ok = !!data.session; }
      } catch (e) { reason = e instanceof Error ? e.message : String(e); }
      if (cancelled) return;
      // ลบโทเค็นออกจากแถบที่อยู่ ป้องกันการใช้ซ้ำ/แชร์ลิงก์
      window.history.replaceState(null, '', '/update-password');
      setPhase(ok ? 'ready' : 'invalid');
      if (!ok) setMessage(/code verifier|both auth code/i.test(reason)
        ? 'ลิงก์นี้ต้องเปิดในเบราว์เซอร์เดียวกับที่กด "ลืมรหัสผ่าน"'
        : /expired|invalid/i.test(reason) ? 'ลิงก์หมดอายุหรือถูกใช้ไปแล้ว' : reason ? 'ยืนยันลิงก์ไม่สำเร็จ' : 'ไม่พบข้อมูลยืนยันจากลิงก์ในอีเมล');
    })();
    return () => { cancelled = true; };
  }, [pkce, plain]);

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) { setMessage('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร'); return; }
    if (password !== confirm) { setMessage('รหัสผ่านทั้งสองช่องไม่ตรงกัน'); return; }
    setBusy(true); setMessage('');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) { setBusy(false); setMessage('เปลี่ยนรหัสผ่านไม่สำเร็จ: ' + error.message); return; }
    await supabase.auth.signOut();
    setPhase('done');
    setTimeout(() => { window.location.href = '/login'; }, 1800);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 p-4">
      <div className="w-full max-w-sm rounded-2xl border bg-white p-6 shadow-sm">
        <h1 className="mb-4 text-xl font-bold">ตั้งรหัสผ่านใหม่</h1>
        {phase === 'checking' && <p className="text-sm text-gray-500">กำลังตรวจสอบลิงก์…</p>}
        {phase === 'invalid' && <div className="space-y-3 text-sm">
          <p className="rounded-xl bg-red-50 p-3 text-red-700">{message}</p>
          <p className="text-gray-600">กรุณากด “ลืมรหัสผ่าน” เพื่อขอลิงก์ใหม่ แล้วเปิดลิงก์ล่าสุดในอีเมล <b>ด้วยเบราว์เซอร์ Chrome/Safari</b> (ไม่เปิดผ่าน LINE) • หากยังไม่ได้ ให้ติดต่อผู้ดูแลระบบเพื่อตั้งรหัสผ่านใหม่</p>
          <Link href="/forgot-password" className="block rounded-xl bg-purple-600 py-3 text-center font-bold text-white">ขอลิงก์ใหม่</Link>
        </div>}
        {phase === 'ready' && <form onSubmit={handleUpdate} className="space-y-3">
          <PasswordInput placeholder="รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-xl border p-3" />
          <PasswordInput placeholder="ยืนยันรหัสผ่านใหม่" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} className="w-full rounded-xl border p-3" />
          <button type="submit" disabled={busy} className="w-full rounded-xl bg-blue-600 py-3 font-bold text-white hover:bg-blue-700 disabled:opacity-50">{busy ? 'กำลังบันทึก…' : 'อัปเดตรหัสผ่าน'}</button>
          {message && <p className="text-center text-sm text-red-700">{message}</p>}
        </form>}
        {phase === 'done' && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">เปลี่ยนรหัสผ่านสำเร็จ กำลังไปหน้าเข้าสู่ระบบ…</p>}
      </div>
    </div>
  );
}
