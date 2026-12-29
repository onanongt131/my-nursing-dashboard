-- ผลตัวชี้วัดแผนยุทธศาสตร์ 2570–2574 ที่หน่วยงานบันทึก (สรุปรวมเป็นผลของฝ่ายการพยาบาล)
-- period: เดือน (Oct…Sep) · ไตรมาส (Q1–Q4) · ครึ่งปี (H1, H2) · ทั้งปี (Y) ตามความถี่ของตัวชี้วัด · year = ปีงบประมาณ (พ.ศ.)
create table if not exists public.plan_kpi_entries (
  id bigint generated always as identity primary key,
  kpi_code text not null check (kpi_code ~ '^[0-9]+\.[0-9]+-K[0-9]+$'),
  department_id bigint not null,
  year integer not null check (year between 2560 and 2600),
  period text not null check (period in ('Oct','Nov','Dec','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Q1','Q2','Q3','Q4','H1','H2','Y')),
  numerator numeric not null check (numerator >= 0),
  denominator numeric check (denominator is null or denominator > 0),
  updated_by text,
  updated_at timestamptz not null default now(),
  unique (kpi_code, department_id, year, period)
);
alter table public.plan_kpi_entries enable row level security;
-- อ่าน/เขียนผ่าน API ฝั่งเซิร์ฟเวอร์ (service role) เท่านั้น
