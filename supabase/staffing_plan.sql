-- แผนอัตรากำลังประจำปี: กรอบที่เสนอ / มีจริง รายหน่วยงาน รายปีงบประมาณ (พ.ศ.)
-- อ่าน/เขียนผ่าน API ด้วย service role เท่านั้น · รันซ้ำได้
create table if not exists public.staffing_plan_units (
  fiscal_year integer not null check (fiscal_year between 2569 and 2600),
  department_id integer not null,
  method text,
  workload_fte numeric,       -- ว่าง = ใช้ภาระงานที่คำนวณจาก daily_staffing (จำแนกประเภทผู้ป่วย)
  minimum_fte numeric,        -- ขั้นต่ำ/อัตราส่วน/จุดบริการ
  proposed_rn integer,        -- ว่างทั้ง RN และผู้ช่วย = ใช้ค่าที่คำนวณ (ปัดขึ้น)
  proposed_aide integer,
  actual_rn numeric,
  actual_aide numeric,
  ot_shifts_per_day numeric,
  note text,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (fiscal_year, department_id)
);
alter table public.staffing_plan_units enable row level security;
notify pgrst, 'reload schema';

-- ผู้กรอกได้ = ผู้ดูแลระบบ และผู้มีสิทธิ์พิเศษ 'wisn_edit' (แก้ข้อมูล WISN / FTE) · ผู้ใช้อื่นดูได้อย่างเดียว
