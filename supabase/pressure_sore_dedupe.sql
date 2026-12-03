-- ล้าง Pressure sore ที่ซ้ำ จาก VNDR ส่งเข้า 2 รูปแบบคอลัมน์ (vndr_key/case_review รุ่นก่อน และ vndr_ref/analysis รุ่นปัจจุบัน)
-- ใช้รูปแบบปัจจุบันของ PressureReview.gs: vndr_ref + analysis {answers, rows} + vndr_recorder
-- รันทีละขั้นใน Supabase SQL Editor • ลบเฉพาะรายการ "รออนุมัติ" (pending)

-- ขั้นที่ 1: ดูคู่ที่ซ้ำ (แบบวิเคราะห์เดียวกันใน VNDR แต่มี 2 แถว)
select a.id as old_row, b.id as keep_row, a.hn, a.wound_found_date, a.wound_level, a.status as old_status, b.status as keep_status
from pressure_sore_incident_records a
join pressure_sore_incident_records b on b.vndr_ref = a.vndr_key and b.id <> a.id
order by a.hn;

-- ขั้นที่ 2: ลบแถวรูปแบบเก่าที่มีแถวรูปแบบปัจจุบันแล้ว
delete from pressure_sore_incident_records a
using pressure_sore_incident_records b
where a.vndr_key is not null and b.vndr_ref = a.vndr_key and b.id <> a.id and a.status = 'pending';

-- ขั้นที่ 3: แถวรูปแบบเก่าที่เหลือ → ย้ายเป็นรูปแบบปัจจุบัน (VNDR จะอัปเดตแถวเดิมเมื่อบันทึกซ้ำ ไม่สร้างใหม่)
update pressure_sore_incident_records
set vndr_ref = vndr_key,
    analysis = jsonb_build_object('answers', case_review, 'rows', coalesce(case_review_rows, '[]'::jsonb)),
    vndr_recorder = coalesce(vndr_recorder, vndr_recorded_by)
where vndr_ref is null and vndr_key is not null;

-- ขั้นที่ 4: กันซ้ำระดับฐานข้อมูล (1 แบบวิเคราะห์ใน VNDR = 1 แถว)
create unique index if not exists pressure_sore_incident_vndr_ref_uq on pressure_sore_incident_records (vndr_ref);

-- ขั้นที่ 5: แผลเดียวกันที่ถูกวิเคราะห์หลายครั้งใน VNDR (คนละแบบวิเคราะห์) • rn > 1 = รายการเก่ากว่า
select id, hn, an, wound_found_date, wound_site, wound_level, vndr_ref, vndr_recorder, updated_at, rn
from (select *, row_number() over (partition by department_id, hn, an, wound_found_date, wound_site, wound_level
                                   order by updated_at desc, created_at desc) rn
      from pressure_sore_incident_records where status = 'pending') d
where (department_id, hn, an, wound_found_date, wound_site, wound_level) in (
  select department_id, hn, an, wound_found_date, wound_site, wound_level
  from pressure_sore_incident_records where status = 'pending' group by 1,2,3,4,5,6 having count(*) > 1)
order by hn, rn;
-- จด vndr_ref ของแถว rn > 1 (ID หลังเครื่องหมาย ":" = ID แถวในชีต PRESSURE_REVIEW ที่ต้องลบใน VNDR ด้วย) แล้วลบ:
delete from pressure_sore_incident_records t
using (select id, row_number() over (partition by department_id, hn, an, wound_found_date, wound_site, wound_level
                                     order by updated_at desc, created_at desc) rn
       from pressure_sore_incident_records where status = 'pending') d
where t.id = d.id and d.rn > 1;
