-- ฐานข้อมูลของหน่วยงาน (หน้าหน่วยงาน > แท็บฐานข้อมูล)
-- kind: budget / quality / equipment / personnel / stats · content = { rows: [...], files: [...] }
-- ไฟล์แนบเก็บใน Storage bucket unit_databases (ส่วนตัว, โฟลเดอร์ unit-db/<department_id>/<kind>/) เปิดผ่านลิงก์ชั่วคราว 1 ชั่วโมงจากเซิร์ฟเวอร์
-- รันครั้งเดียวใน Supabase > SQL Editor (รันซ้ำได้ ไม่ลบข้อมูลเดิม)
create table if not exists public.unit_databases (
  department_id bigint not null,
  kind text not null check (kind in ('budget', 'quality', 'equipment', 'personnel', 'stats')),
  content jsonb not null,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (department_id, kind)
);
alter table public.unit_databases enable row level security; -- ไม่มี policy: อ่าน/เขียนผ่านเซิร์ฟเวอร์ (service role) เท่านั้น

-- Storage bucket ส่วนตัวสำหรับไฟล์แนบ (ไม่เปิดสาธารณะ)
insert into storage.buckets (id, name, public, file_size_limit)
values ('unit_databases', 'unit_databases', false, 4194304)
on conflict (id) do update set public = false;
