import 'server-only';
import {cache} from 'react';
import {auth} from '@/auth';
import {createClient} from '@supabase/supabase-js';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function dashboardProfile(record:any){
 if(!record||record.status!=='approved')return null;
 const department=Array.isArray(record.departments)?record.departments[0]:record.departments;
 const ids=[record.department_id,...(Array.isArray(record.extra_department_ids)?record.extra_department_ids:[])].map(Number).filter((n:number)=>Number.isSafeInteger(n)&&n>0);
 return {role:record.role,department_id:record.department_id,department_ids:[...new Set(ids)] as number[],permissions:(Array.isArray(record.permissions)?record.permissions:[]).map(String) as string[],full_name:record.full_name,group:department?.group??null};
}
/** หน่วยงานที่ผู้ใช้เปิดดูได้ในเมนูหน่วยงาน (สอดคล้องกับ canRead ฝั่ง API) */
export function visibleDepartments<T extends {id:unknown;group?:unknown}>(list:T[],profile:ReturnType<typeof dashboardProfile>):T[]{
 if(!profile)return [];
 if(profile.role==='admin'||profile.role==='head_nurse')return list;
 const own=new Set(profile.department_ids.map(String));
 return list.filter(d=>own.has(String(d.id))||(profile.role==='head_group'&&!!profile.group&&d.group===profile.group));
}
// This server-only function derives the profile ID from NextAuth, never from a client input.
// cache: layout และหน้าเพจที่เรียกซ้ำใน request เดียวกันใช้ผลเดียวกัน
export const dashboardContext=cache(async function dashboardContext(){
 const session=await auth();
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)throw new Error('Missing server Supabase configuration');
 const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const id=session?.user?.id;
 // คอลัมน์เสริมที่ยังไม่ได้รัน SQL จะถูกตัดออกแล้วอ่านใหม่
 const readProfile=async()=>{let optional=['extra_department_ids','permissions'];
  for(let attempt=0;attempt<3;attempt++){const r=await client.from('profiles').select(['role','department_id',...optional,'full_name','status','departments(group)'].join(',')).eq('id',id!).maybeSingle();
   if(!r.error)return r;const missing=optional.filter(c=>String(r.error.message||'').includes(c));if(!missing.length)return r;optional=optional.filter(c=>!missing.includes(c));}
  return client.from('profiles').select('role,department_id,full_name,status,departments(group)').eq('id',id!).maybeSingle();};
 const profileTask=id&&UUID.test(id)?readProfile():Promise.resolve({data:null,error:null});
 const [profileResult,departmentResult]=await Promise.all([profileTask,client.from('departments').select('*').order('id')]);
 const profile=dashboardProfile(profileResult.data);
 // Return only navigation fields to the browser, even though the server uses a service client.
 // เมนูหน่วยงาน: admin/หัวหน้าพยาบาล = ทุกหน่วยงาน · หัวหน้ากลุ่ม = หน่วยงานในกลุ่ม · คนอื่น = หน่วยงานตนเอง
 const all=(departmentResult.data||[]).map((d:any)=>({id:d.id,Department:d.Department,department_name:d.department_name,name:d.name,group:d.group,group_name:d.group_name}));
 const departments=visibleDepartments(all,profile);
 return {session,profile,departments,profileUnavailable:!!session?.user&&(!profile||!!profileResult.error),departmentUnavailable:!!departmentResult.error};
});
