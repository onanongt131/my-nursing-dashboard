-- Pressure sore: แบบวิเคราะห์ผู้ป่วยที่เกิดแผลกดทับ 5 ส่วน และรับข้อมูลที่ส่งจาก VNDR
-- (ชื่อคอลัมน์ตรงกับ Code.gs ของ VNDR: vndr_key, case_review, case_review_rows, vndr_recorded_by)
-- รันครั้งเดียวใน Supabase SQL Editor (รันซ้ำได้)
alter table public.pressure_sore_incident_records
  add column if not exists vndr_key text,            -- <spreadsheetId>:<ID แบบวิเคราะห์ใน VNDR> กันส่งซ้ำ
  add column if not exists case_review jsonb,        -- คำตอบแบบวิเคราะห์ส่วนที่ 1–5
  add column if not exists case_review_rows jsonb,   -- แถวแสดงผลที่ VNDR จัดเตรียม
  add column if not exists vndr_recorded_by text;    -- ผู้บันทึกใน VNDR

create unique index if not exists pressure_sore_incident_vndr_key_key
  on public.pressure_sore_incident_records (vndr_key);

-- รายการ/สรุปรายเดือนที่ส่งจาก VNDR ไม่มีบัญชีผู้ใช้ใน Dashboard (created_by = null)
alter table public.pressure_sore_incident_records alter column created_by drop not null;
alter table public.pressure_sore_monthly_summaries alter column created_by drop not null;
