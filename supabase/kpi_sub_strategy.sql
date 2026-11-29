-- กลยุทธ์ย่อยของ KPI ตามแผน (หน้า Strategic Dashboard)
-- รันครั้งเดียวใน Supabase > SQL Editor (รันซ้ำได้ ไม่ลบข้อมูลเดิม)

-- 1) รายชื่อกลยุทธ์ย่อย · เพิ่ม/แก้ชื่อได้ในตารางนี้ (code เช่น '1.1', strategic_id = '1'..'5')
create table if not exists public.kpi_sub_strategies (
  code text primary key,
  strategic_id text not null,
  name text not null,
  sort int not null default 0
);
alter table public.kpi_sub_strategies enable row level security; -- อ่าน/เขียนผ่านเซิร์ฟเวอร์เท่านั้น

insert into public.kpi_sub_strategies (code, strategic_id, name, sort) values
  ('1.1', '1', 'พัฒนาระบบบริการพยาบาลตามมาตรฐานวิชาชีพ', 11),
  ('1.2', '1', 'พัฒนาระบบความปลอดภัยของผู้ป่วย (Patient Safety & HRO)', 12),
  ('1.3', '1', 'พัฒนาระบบการพยาบาลผู้ป่วยโรคสำคัญ (Service Plan Nursing)', 13),
  ('1.4', '1', 'พัฒนาระบบการดูแลผู้ป่วยแบบไร้รอยต่อ (Seamless Care)', 14),
  ('1.5', '1', 'พัฒนาคุณภาพบริการด้วยนวัตกรรมและข้อมูลสารสนเทศ (Digital Nursing)', 15),
  ('2.1', '2', 'พัฒนาต้นแบบระบบบริการพยาบาลตามมาตรฐานสากล', 21),
  ('3.1', '3', 'พัฒนาระบบคัดกรองและประเมินความเสี่ยง', 31),
  ('4.1', '4', 'พัฒนาสมรรถนะบุคลากรตาม Nursing Competency Framework', 41),
  ('5.1', '5', 'พัฒนาระบบ Nursing Governance และ Clinical Governance', 51)
on conflict (code) do nothing;

-- 2) คอลัมน์กลยุทธ์ย่อยของแต่ละ KPI
alter table public.kpis add column if not exists sub_strategy text
  references public.kpi_sub_strategies(code) on update cascade on delete set null;

-- 3) ค่าเริ่มต้น: KPI โรคสำคัญ (Stroke, STEMI, Sepsis, PIH) ในยุทธศาสตร์ 1 → กลยุทธ์ 1.3
update public.kpis set sub_strategy = '1.3'
where strategic_id = '1' and disease_name is not null and sub_strategy is null;

-- ตัวอย่างการกำหนดกลยุทธ์ให้ KPI (หรือเลือกในหน้า Strategic Dashboard ด้วยบัญชี admin/หัวหน้าพยาบาล)
-- update public.kpis set sub_strategy = '1.2' where id in (18, 21, 158, 159, 160);
