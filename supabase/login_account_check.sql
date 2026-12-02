-- ตรวจบัญชีที่เข้าสู่ระบบไม่ได้ (รันใน Supabase SQL Editor)
-- ขั้นที่ 1: ดูสถานะทุกบัญชีที่มีปัญหา (ยังไม่แก้ข้อมูล)
select u.email,
       case when u.email_confirmed_at is null then 'ยังไม่ยืนยันอีเมล' else 'ยืนยันแล้ว' end as email_status,
       coalesce(p.status, '— ไม่มี profiles —') as approval,
       p.full_name, u.created_at::date as created, u.last_sign_in_at::date as last_login
from auth.users u
left join public.profiles p on p.id = u.id
where u.email_confirmed_at is null or p.id is null or coalesce(p.status,'') <> 'approved'
order by u.created_at desc;

-- ขั้นที่ 2: ยืนยันอีเมลให้ทุกบัญชีที่ค้างอยู่
-- ปลอดภัย: การเข้าใช้งานยังต้องผ่านการอนุมัติ (profiles.status = 'approved') ทุกครั้ง
update auth.users set email_confirmed_at = now()
where email_confirmed_at is null;

-- ขั้นที่ 3 (ถ้ามี): บัญชี auth ที่ไม่มี profiles (เคยลบ profiles ไปแล้ว) → เข้าไม่ได้และสมัครซ้ำไม่ได้
-- ให้ลบบัญชีเหล่านี้ใน Authentication → Users แล้วให้สมัครใหม่ หรือแจ้งผู้ดูแลระบบสร้าง profiles ให้
select u.id, u.email, u.created_at::date
from auth.users u left join public.profiles p on p.id = u.id
where p.id is null;
