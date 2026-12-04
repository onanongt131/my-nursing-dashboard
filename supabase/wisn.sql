-- WISN: ค่ามาตรฐานรายปีงบประมาณ และจำนวน RN ที่มีจริงรายหน่วยงาน (อ่าน/เขียนผ่าน API ด้วย service role เท่านั้น)
create table if not exists public.wisn_settings (
  fiscal_year integer primary key,
  config jsonb not null,
  updated_by text,
  updated_at timestamptz not null default now()
);

create table if not exists public.wisn_unit_staff (
  fiscal_year integer not null,
  department_id integer not null,
  rn_actual numeric not null check (rn_actual >= 0 and rn_actual <= 500),
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (fiscal_year, department_id)
);

alter table public.wisn_settings enable row level security;
alter table public.wisn_unit_staff enable row level security;

-- ผู้แก้ข้อมูล WISN / FTE ได้ = ผู้ดูแลระบบ และผู้มีสิทธิ์พิเศษ 'wisn_edit'
-- ให้สิทธิ์: หน้า "อนุมัติสมาชิกใหม่" > ค้นหาสมาชิก > ติ๊ก "แก้ข้อมูล WISN / FTE" > บันทึก
-- หรือ SQL (ต้องรัน special_permissions.sql มาก่อน):
-- update public.profiles set permissions = array_append(permissions, 'wisn_edit')
--  where email = 'person@example.com' and not ('wisn_edit' = any(permissions));
