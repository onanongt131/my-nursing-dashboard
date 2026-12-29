-- จำนวนเตียงของหน่วยงาน (ใช้คำนวณอัตราครองเตียง) · แก้ไขผ่านหน้า "อัตราครองเตียง" โดยผู้ดูแลระบบ/หัวหน้าพยาบาล
create table if not exists public.unit_beds (
  department_id bigint primary key,
  beds integer not null check (beds > 0 and beds <= 1000),
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table public.unit_beds enable row level security;
-- อ่าน/เขียนผ่าน API ฝั่งเซิร์ฟเวอร์ (service role) เท่านั้น
