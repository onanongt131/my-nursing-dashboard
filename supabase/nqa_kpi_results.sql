-- ผลตัวชี้วัดคุณภาพการพยาบาล 6 มิติ (NQA) รายปี
-- department_id = 0 → ผลระดับฝ่ายการพยาบาล (หน้า KPI ตามหมวด) · อื่น ๆ = ผลของหน่วยงาน (ฐานคุณภาพบริการ)
-- kpi_key = รหัสใน src/lib/nqaKpis.ts · year = ปีงบประมาณ (พ.ศ.) · value = ผล (ตัวเลข, NA หรือข้อความสั้น)
-- รันครั้งเดียวใน Supabase > SQL Editor (รันซ้ำได้)
create table if not exists public.nqa_kpi_results (
  department_id bigint not null default 0,
  kpi_key text not null check (kpi_key ~ '^[1-6]-[0-9]+$'),
  year integer not null check (year between 2560 and 2600),
  value text not null check (char_length(value) between 1 and 40),
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (department_id, kpi_key, year)
);
alter table public.nqa_kpi_results enable row level security; -- อ่าน/เขียนผ่าน API ฝั่งเซิร์ฟเวอร์เท่านั้น
