'use client';
import PasswordInput from '@/components/PasswordInput';
import { useState, useEffect } from 'react';
import { createClient } from '@/utils/supabase/client';
import { useRouter } from 'next/navigation';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';

// โดเมนที่พิมพ์ผิดบ่อย → อีเมลยืนยันส่งไม่ถึงและตีกลับ (Supabase จำกัดการส่งอีเมลถ้าตีกลับมาก)
const DOMAIN_TYPOS: Record<string, string> = { 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmaill.com': 'gmail.com', 'hotmail.co': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'outlook.co': 'outlook.com', 'outlook.con': 'outlook.com', 'yahoo.co': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'icloud.co': 'icloud.com' };
const emailIssue = (value: string) => {
  const v = value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(v)) return 'รูปแบบอีเมลไม่ถูกต้อง';
  const domain = v.split('@')[1];
  if (DOMAIN_TYPOS[domain]) return `อีเมลน่าจะพิมพ์ผิด: @${domain} → ควรเป็น @${DOMAIN_TYPOS[domain]}`;
  return '';
};

interface Department {
  id: string;
  Department: string;
}

export default function RegisterPage() {
  const supabase = createClient();
  const [email, setEmail] = useState('');
  const [emailConfirm, setEmailConfirm] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [deptId, setDeptId] = useState(''); 
  const [extraIds, setExtraIds] = useState<string[]>([]); // หน่วยงานที่ดูแลเพิ่ม (หัวหน้าที่ดูแลหลายหน่วยงาน)
  const [multi, setMulti] = useState(false);
  const [departments, setDepartments] = useState<Department[]>([]); 
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  
  const router = useRouter();

  useEffect(() => {
    async function fetchDepartments() {
      const { data, error } = await supabase
        .from('departments')
        .select('id, Department')
        .order('Department', { ascending: true });

      if (error) {
        console.error('Error loading departments:', error);
      } else {
        setDepartments(data || []);
      }
    }
    fetchDepartments();
  }, []);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const issue = emailIssue(email);
    if (issue) { setErrorMsg(issue); return; }
    if (email.trim().toLowerCase() !== emailConfirm.trim().toLowerCase()) { setErrorMsg('อีเมลทั้งสองช่องไม่ตรงกัน กรุณาตรวจสอบ'); return; }
    if (!deptId) {
      setErrorMsg('กรุณาเลือกหน่วยงานพยาบาลของคุณ');
      return;
    }
    if (multi && !extraIds.filter(id => id !== deptId).length) {
      setErrorMsg('กรุณาเลือกหน่วยงานที่ดูแลเพิ่มอย่างน้อย 1 หน่วยงาน หรือเอาเครื่องหมายออก');
      return;
    }

    setLoading(true);

    try {
      // ใน handleSignUp function
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            full_name: fullName,
            department_id: deptId,
            // ผู้ดูแลระบบตรวจ/แก้ได้ก่อนอนุมัติ • บันทึกลง profiles.extra_department_ids ด้วย trigger ใน Supabase
            extra_department_ids: multi ? extraIds.filter(id => id !== deptId).map(Number) : [],
          },
        },
      });

      if (error) {
        // แก้ไขตรงนี้: ดึงข้อความจาก Error มาแสดงแบบปลอดภัย
        const errorMessage = error.message || JSON.stringify(error);
        setErrorMsg(errorMessage); 
        setLoading(false);
        return;
      }

      // ปิดการยืนยันอีเมลใน Supabase แล้ว (ไม่มีอีเมลส่งออก) → ได้ session ทันที • ยังต้องรอผู้ดูแลระบบอนุมัติ
      if (data?.session) { await supabase.auth.signOut(); setSuccessMsg('สมัครสมาชิกสำเร็จ! รอผู้ดูแลระบบอนุมัติก่อนเข้าใช้งาน'); }
      else setSuccessMsg('สมัครสมาชิกสำเร็จ! โปรดตรวจสอบอีเมลของคุณเพื่อยืนยัน แล้วรอผู้ดูแลระบบอนุมัติ');
      setTimeout(() => router.push('/login'), 3500);
    } catch (err: any) {
      setErrorMsg(err.message || 'เกิดข้อผิดพลาดที่ไม่คาดคิด');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-4">
      <div className="bg-white p-8 rounded-2xl shadow-sm border w-full max-w-md">
        <h1 className="text-2xl font-bold text-gray-800 text-center mb-1">สมัครสมาชิก</h1>
        <p className="text-sm text-gray-500 text-center mb-6">ระบบบันทึกตัวชี้วัดกลุ่มภารกิจด้านการพยาบาล</p>

        {errorMsg && (
          <div className="mb-4 flex items-center gap-2 text-sm text-red-600 bg-red-50 p-3 rounded-xl border border-red-200">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 flex items-center gap-2 text-sm text-green-600 bg-green-50 p-3 rounded-xl border border-green-200">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSignUp} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">ชื่อ-นามสกุล</label>
            <input className="w-full p-3 border border-gray-300 rounded-xl" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">อีเมลผู้ใช้งาน</label>
            <input className="w-full p-3 border border-gray-300 rounded-xl" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            {email && emailIssue(email) && <p className="mt-1 text-xs text-amber-700">{emailIssue(email)}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">ยืนยันอีเมลอีกครั้ง</label>
            <input className="w-full p-3 border border-gray-300 rounded-xl" type="email" value={emailConfirm} onChange={(e) => setEmailConfirm(e.target.value)} onPaste={(e) => e.preventDefault()} autoComplete="off" required />
            {emailConfirm && email.trim().toLowerCase() !== emailConfirm.trim().toLowerCase() && <p className="mt-1 text-xs text-red-600">อีเมลไม่ตรงกัน</p>}
            <p className="mt-1 text-xs text-gray-500">ใช้อีเมลที่ใช้งานจริง • หากลืมรหัสผ่าน ระบบจะส่งลิงก์ไปที่อีเมลนี้</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">รหัสผ่าน</label>
            <PasswordInput className="w-full p-3 border border-gray-300 rounded-xl" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">หน่วยงาน</label>
            <select className="w-full p-3 border border-gray-300 rounded-xl bg-white" value={deptId} onChange={(e) => setDeptId(e.target.value)} required>
              <option value="">-- กรุณาเลือกหน่วยงาน --</option>
              {departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.Department}</option>)}
            </select>
            <p className="mt-1 text-xs text-gray-500">หน่วยงานหลักของคุณ</p>
          </div>
          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
              <input type="checkbox" className="h-4 w-4" checked={multi} onChange={(e) => setMulti(e.target.checked)} />
              ดูแลหน่วยงานอื่นด้วย (เช่น หัวหน้าที่ดูแล 2 หน่วยงาน)
            </label>
            {multi && (
              <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-gray-300 p-2">
                {departments.filter(d => String(d.id) !== deptId).map(d => (
                  <label key={d.id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-gray-50">
                    <input type="checkbox" className="h-4 w-4" checked={extraIds.includes(String(d.id))}
                      onChange={(e) => setExtraIds(ids => e.target.checked ? [...ids, String(d.id)] : ids.filter(x => x !== String(d.id)))} />
                    {d.Department}
                  </label>
                ))}
              </div>
            )}
            {multi && <p className="mt-1 text-xs text-gray-500">ผู้ดูแลระบบจะตรวจหน่วยงานที่เลือกก่อนอนุมัติบัญชี</p>}
          </div>
          <button className="w-full bg-purple-600 text-white p-3 rounded-xl font-bold hover:bg-purple-700 disabled:bg-gray-300" disabled={loading}>
            {loading ? <><Loader2 className="w-5 h-5 animate-spin" /> กำลังบันทึก...</> : 'สมัครสมาชิก'}
          </button>
        </form>
      </div>
    </main>
  );
}