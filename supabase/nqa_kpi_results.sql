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

-- ค่าเทียบเคียง (ฝ่ายการ): item = kpi_key ของตัวชี้วัด หรือ _name (ชื่อโรงพยาบาล) / _year (ปีที่เทียบ)
create table if not exists public.nqa_benchmark (
  item text primary key check (item ~ '^([1-6]-[0-9]+|_name|_year|_show)$'),
  value text not null check (char_length(value) between 1 and 80),
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table public.nqa_benchmark enable row level security;
-- _show = '1' แสดงค่าเทียบเคียงในตาราง (ไม่มีแถว = ไม่แสดง)
alter table public.nqa_benchmark drop constraint if exists nqa_benchmark_item_check;
alter table public.nqa_benchmark add constraint nqa_benchmark_item_check check (item ~ '^([1-6]-[0-9]+|_name|_year|_show)$');

-- I (Integration / การนำไปใช้ / แผนปรับปรุง) รายตัวชี้วัด · department_id 0 = ฝ่ายการ
create table if not exists public.nqa_kpi_notes (
  department_id bigint not null default 0,
  kpi_key text not null check (kpi_key ~ '^[1-6]-[0-9]+$'),
  note text not null check (char_length(note) between 1 and 1000),
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (department_id, kpi_key)
);
alter table public.nqa_kpi_notes enable row level security;

-- ตัวตั้ง/ตัวหาร (ตัวชี้วัดแบบสัดส่วน: value = ตัวตั้ง ÷ ตัวหาร × ตัวคูณในสูตร) · หน่วยงานต้องลงตัวตั้ง/ตัวหาร
alter table public.nqa_kpi_results add column if not exists numerator numeric;
alter table public.nqa_kpi_results add column if not exists denominator numeric;

-- ข้อย่อยที่หน่วยงานเลือกใช้ (เช่น มาตรฐานรายโรค / แผนจำหน่ายรายโรค) · กด + เพิ่มในหน้าหน่วยงาน
create table if not exists public.nqa_unit_kpis (
  department_id bigint not null,
  kpi_key text not null check (kpi_key ~ '^[1-6]-[0-9]+$'),
  created_at timestamptz not null default now(),
  primary key (department_id, kpi_key)
);
alter table public.nqa_unit_kpis enable row level security;

-- Goal (เป้าหมาย) ที่แก้แทนค่าในไฟล์ · admin แก้ได้ · ใช้ทั้งฝ่ายการและหน่วยงาน
create table if not exists public.nqa_kpi_goals (
  kpi_key text primary key check (kpi_key ~ '^[1-6]-[0-9]+$'),
  value text not null check (char_length(value) between 1 and 40),
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table public.nqa_kpi_goals enable row level security;
