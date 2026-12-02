"use client";

import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import Link from 'next/link';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  // รับอีเมลที่กรอกไว้จากหน้าเข้าสู่ระบบ (?email=)
  useEffect(() => { const q = new URLSearchParams(window.location.search).get('email'); if (q) setEmail(q); }, []);

  // implicit flow: ลิงก์ในอีเมลส่งโทเค็นกลับมาใน #access_token จึงเปิดจากเครื่อง/เบราว์เซอร์ใดก็ได้
  // (PKCE เดิมต้องเปิดในเบราว์เซอร์เดียวกับที่กดขอ → "Auth session missing!") • ใช้แม่แบบอีเมลเดิมของ Supabase ได้
  const [supabase] = useState(() => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }));

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (cooldown > 0) return;
    setLoading(true);
    setMessage('');

    // ส่งลิงก์รีเซ็ตไปที่อีเมล โดยกำหนดให้ Redirect มาที่หน้า update-password ของคุณ
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/update-password`,
    });

    if (error) {
      setMessage("เกิดข้อผิดพลาด: " + error.message);
    } else {
      setMessage("ส่งลิงก์รีเซ็ตไปที่อีเมลของคุณแล้ว กรุณาตรวจสอบกล่องข้อความและโฟลเดอร์สแปม • หากไม่ได้รับภายใน 10 นาที อย่ากดส่งซ้ำหลายครั้ง ให้ติดต่อผู้ดูแลระบบเพื่อตั้งรหัสผ่านใหม่");
      // กันกดส่งซ้ำ: ส่งซ้ำได้หลัง 2 นาที (อีเมลที่ส่งซ้ำไปที่อยู่ผิดทำให้ตีกลับมากขึ้น)
      setCooldown(120);
      const timer = setInterval(() => setCooldown((s) => { if (s <= 1) { clearInterval(timer); return 0; } return s - 1; }), 1000);
    }
    setLoading(false);
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4 bg-gray-50">
      <form onSubmit={handleReset} className="w-full max-w-sm bg-white p-6 rounded-2xl shadow-sm border">
        <h1 className="text-xl font-bold mb-2 text-center">ลืมรหัสผ่าน</h1>
        <p className="text-sm text-gray-500 mb-4 text-center">กรอกอีเมลของคุณเพื่อรับลิงก์ตั้งรหัสผ่านใหม่</p>
        
        <input 
          type="email" 
          placeholder="อีเมลของคุณ" 
          required 
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full p-3 border rounded-xl mb-4 text-sm"
        />
        
        <button 
          type="submit" 
          disabled={loading || cooldown > 0}
          className="w-full bg-purple-600 text-white py-3 rounded-xl font-bold hover:bg-purple-700 transition"
        >
          {loading ? 'กำลังส่ง...' : cooldown > 0 ? `ส่งซ้ำได้ใน ${cooldown} วินาที` : 'ส่งลิงก์รีเซ็ต'}
        </button>

        <div className="mt-4 text-center">
          <Link href="/login" className="text-sm text-purple-600 hover:underline">
            กลับไปหน้าเข้าสู่ระบบ
          </Link>
        </div>

        {message && <p className="mt-4 text-sm text-center text-gray-700">{message}</p>}
      </form>
    </div>
  );
}