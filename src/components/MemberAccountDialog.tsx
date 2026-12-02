'use client';
import {useState} from 'react';
import {createPortal} from 'react-dom';
type Member={id:string;full_name:string|null;email:string|null};
/** แก้อีเมลที่พิมพ์ผิด / ตั้งรหัสผ่านใหม่ให้สมาชิก โดยไม่ส่งอีเมล */
export default function MemberAccountDialog({member,onClose,onSaved}:{member:Member;onClose:()=>void;onSaved:(email:string)=>void}){
 const [email,setEmail]=useState(member.email||''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const gen=()=>{const c='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789',a=new Uint32Array(10);crypto.getRandomValues(a);setPassword(Array.from(a,n=>c[n%c.length]).join(''));};
 async function save(e:React.FormEvent){e.preventDefault();if(busy)return;setError('');
  const changedEmail=email.trim().toLowerCase()!==(member.email||'').toLowerCase()?email.trim():'';
  if(!changedEmail&&!password){setError('ไม่มีการเปลี่ยนแปลง');return;}
  setBusy(true);try{const r=await fetch(`/api/admin/members/${encodeURIComponent(member.id)}/account`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:changedEmail,password})});const b=await r.json();if(!r.ok)throw new Error(b.error||'บันทึกไม่สำเร็จ');
   window.alert('บันทึกแล้ว'+(password?`\n\nรหัสผ่านชั่วคราว: ${password}\nแจ้งสมาชิกให้เข้าสู่ระบบแล้วเปลี่ยนรหัสผ่านเอง`:''));onSaved(changedEmail||member.email||'');}
  catch(err){setError(err instanceof Error?err.message:'บันทึกไม่สำเร็จ');}finally{setBusy(false);}}
 return createPortal(<div role="dialog" aria-modal="true" aria-label="แก้ไขบัญชีสมาชิก" className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-3">
  <form onSubmit={save} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl">
   <div><h2 className="text-lg font-bold text-emerald-950">แก้ไขบัญชี: {member.full_name||'-'}</h2><p className="text-xs text-slate-500">ไม่ส่งอีเมลใดๆ • ยืนยันอีเมลให้อัตโนมัติ • ใช้แทนการลบแล้วให้สมัครใหม่</p></div>
   <label className="block text-sm font-semibold text-slate-700">อีเมล (แก้กรณีพิมพ์ผิด)<input type="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm font-normal"/></label>
   <label className="block text-sm font-semibold text-slate-700">รหัสผ่านใหม่ <span className="font-normal text-slate-500">(เว้นว่างถ้าไม่เปลี่ยน • อย่างน้อย 8 ตัว)</span>
    <div className="mt-1 flex gap-2"><input type="text" autoComplete="off" value={password} onChange={e=>setPassword(e.target.value)} className="min-w-0 flex-1 rounded-xl border px-3 py-2 font-mono text-sm font-normal"/><button type="button" onClick={gen} className="rounded-xl border px-3 text-xs">สุ่มรหัส</button></div></label>
   {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
   <div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={onClose} className="rounded-xl bg-slate-100 px-4 py-2 text-sm">ปิด</button><button disabled={busy} className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy?'กำลังบันทึก…':'บันทึก'}</button></div>
  </form></div>,document.body);
}
