-- Re-admit: เก็บอายุเด็กแบบเต็ม (เช่น "0 ปี 5 เดือน 25 วัน") ที่ VNDR ส่งมา
-- age (int) ยังเก็บเป็นจำนวนปีสำหรับคำนวณ • age_text เก็บข้อความอายุเต็ม
-- รันครั้งเดียวใน Supabase SQL Editor (รันซ้ำได้) ก่อนแก้ Code.gs ของ VNDR
alter table public.readmit_incident_records add column if not exists age_text text;
