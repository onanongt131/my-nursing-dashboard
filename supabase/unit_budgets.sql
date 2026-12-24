-- แผนงบประมาณ/รายจ่ายของหน่วยงาน (หน้าหน่วยงาน > แท็บแผนงบประมาณ)
-- kind: expense / salary / wage / supplies / repairs (salary และ wage = เงินเดือนรายคน เห็นเฉพาะหัวหน้าหน่วยงาน)
-- รันครั้งเดียวใน Supabase > SQL Editor (รันซ้ำได้ ไม่ลบข้อมูลเดิม)
create table if not exists public.unit_budgets (
  department_id bigint not null,
  fiscal_year int not null,
  kind text not null check (kind in ('expense', 'salary', 'wage', 'supplies', 'repairs')),
  content jsonb not null,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (department_id, fiscal_year, kind)
);
alter table public.unit_budgets enable row level security; -- ไม่มี policy: อ่าน/เขียนผ่านเซิร์ฟเวอร์ (service role) เท่านั้น
