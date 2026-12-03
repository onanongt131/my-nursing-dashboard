-- เวชศาสตร์ใต้น้ำ: เก็บคะแนนส่วน "เวชระเบียนผู้ป่วยนอก" ในข้อมูลเดิม audit_chart_data
alter table public.audit_chart_data add column if not exists opd_record integer;
