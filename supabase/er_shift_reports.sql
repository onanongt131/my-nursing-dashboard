-- ER back page of the inspection (เวรตรวจการ) report.
-- Rows are pushed from the Google Sheet tab "ER หน้าหลัง" by apps-script/ErSupabaseSync.gs.
-- report_date follows daily_staffing: เวรดึก of date D = 00.30-08.30 on D.
-- schedule_date keeps the sheet's "วันที่ (ตารางเวร)" (night shift = previous day).
create table if not exists public.er_shift_reports (
  id bigint generated always as identity primary key,
  report_date date not null,
  shift text not null check (shift in ('เวรเช้า','เวรบ่าย','เวรดึก')),
  schedule_date date,
  total integer,
  admit integer,
  emergency integer,
  et_tube integer,
  ems_a integer,
  ems_b integer,
  dead integer,
  refer_in integer,
  refer_out integer,
  refer_back integer,
  command_count integer,
  er_doctors text,
  er_nurses text,
  refer_nurse text,
  command_nurse text,
  ems_staff text,
  vc jsonb,
  ari jsonb,
  problems jsonb,
  inspector_name text,
  inspector_position text,
  inspector_signature text,
  er_status text,
  er_data jsonb,
  inspection_data jsonb,
  -- ปัญหา/เหตุการณ์ • ลงชื่อ ที่บันทึกจากแดชบอร์ด (สคริปต์ซิงก์ไม่เขียนทับ)
  inspection_entry jsonb,
  synced_at timestamptz not null default now(),
  unique (report_date, shift)
);

-- Only the server (service role) reads/writes; no public policies.
alter table public.er_shift_reports enable row level security;

-- รันซ้ำได้: เพิ่มคอลัมน์ให้ตารางที่สร้างไว้ก่อนแล้ว
alter table public.er_shift_reports add column if not exists inspection_entry jsonb;
notify pgrst, 'reload schema';

-- ผู้บันทึกปัญหา/เหตุการณ์ • ลงชื่อ ได้ = ผู้ดูแลระบบ, หัวหน้าพยาบาล และผู้มีสิทธิ์พิเศษ 'inspection_report'
-- กำหนดที่หน้า "อนุมัติสมาชิกใหม่" > ค้นหาสมาชิก > ติ๊ก "บันทึกรายงานเวรตรวจการ"
