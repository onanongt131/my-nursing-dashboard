import {NextRequest,NextResponse} from 'next/server';
import {currentUser,db,fail,unexpected,validId,isRecord} from '@/lib/audits/chartServer';
export const runtime='nodejs';export const dynamic='force-dynamic';
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** ผู้ดูแลระบบแก้อีเมลที่พิมพ์ผิด และ/หรือ ตั้งรหัสผ่านใหม่ให้สมาชิก โดยไม่ส่งอีเมล (ลดอีเมลตีกลับ) */
export async function POST(request:NextRequest,context:{params:Promise<{id:string}>}){try{
 if(request.headers.get('origin')!==new URL(request.url).origin)return fail('แหล่งที่มาคำขอไม่ถูกต้อง',403);
 const user=await currentUser();if(!user)return fail('กรุณาเข้าสู่ระบบ',401);if(user.role!=='admin')return fail('เฉพาะผู้ดูแลระบบ',403);
 const {id}=await context.params;if(!validId(id))return fail('รหัสสมาชิกไม่ถูกต้อง');
 const body:unknown=await request.json().catch(()=>null);if(!isRecord(body))return fail('ข้อมูลไม่ถูกต้อง');
 const email=typeof body.email==='string'?body.email.trim().toLowerCase():'',password=typeof body.password==='string'?body.password:'';
 if(!email&&!password)return fail('กรุณาระบุอีเมลใหม่หรือรหัสผ่านใหม่');
 if(email&&(!EMAIL.test(email)||email.length>254))return fail('รูปแบบอีเมลไม่ถูกต้อง');
 if(password&&(password.length<8||password.length>72))return fail('รหัสผ่านต้องมี 8–72 ตัวอักษร');
 const {data:profile,error}=await db().from('profiles').select('id').eq('id',id).maybeSingle();if(error)throw error;if(!profile)return fail('ไม่พบสมาชิก',404);
 const attrs:Record<string,unknown>={email_confirm:true};if(email)attrs.email=email;if(password)attrs.password=password;
 const {error:authError}=await db().auth.admin.updateUserById(id,attrs);
 if(authError)return fail(/already|exists|registered/i.test(authError.message)?'อีเมลนี้มีบัญชีอื่นใช้อยู่แล้ว':'แก้ไขบัญชีไม่สำเร็จ: '+authError.message);
 if(email){const {error:pe}=await db().from('profiles').update({email}).eq('id',id);if(pe)throw pe;}
 return NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}});
}catch(e){return unexpected(e);}}
