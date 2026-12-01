-- Pressure sore: เก็บแบบวิเคราะห์ผู้ป่วยที่เกิดแผลกดทับ 5 ส่วน และรับข้อมูลที่ส่งจาก VNDR
-- รันครั้งเดียวใน Supabase SQL Editor (รันซ้ำได้)
alter table public.pressure_sore_incident_records
  add column if not exists analysis jsonb,       -- ส่วนที่ 1–5 (นอกเหนือคอลัมน์หลัก)
  add column if not exists vndr_ref text,        -- ID รายการใน VNDR ใช้กันส่งซ้ำ
  add column if not exists vndr_recorder text;   -- ชื่อผู้บันทึกใน VNDR

-- รายการที่ส่งจาก VNDR ไม่มีบัญชีผู้ใช้ใน Dashboard
alter table public.pressure_sore_incident_records alter column created_by drop not null;

-- VNDR ส่งซ้ำรายการเดิม = อัปเดต ไม่สร้างรายการใหม่
create unique index if not exists pressure_sore_incident_vndr_ref_key
  on public.pressure_sore_incident_records (department_id, vndr_ref);
