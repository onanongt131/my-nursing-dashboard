-- แผนปฏิบัติการของหน่วยงาน (หน้าหน่วยงาน > แท็บแผนปฏิบัติการ)
-- รันครั้งเดียวใน Supabase > SQL Editor (รันซ้ำได้ ไม่ลบข้อมูลเดิม)
create table if not exists public.unit_action_plans (
  department_id bigint not null,
  fiscal_year int not null,
  content jsonb not null,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (department_id, fiscal_year)
);
alter table public.unit_action_plans enable row level security; -- อ่าน/เขียนผ่านเซิร์ฟเวอร์เท่านั้น
