-- เอกสารบริหารยุทธศาสตร์ NSO (เช่น SWOT / TOWS) เก็บเป็น JSON ต่อ 1 เอกสาร
-- รันครั้งเดียวใน Supabase > SQL Editor (รันซ้ำได้ ไม่ลบข้อมูลเดิม)
create table if not exists public.nso_documents (
  key text primary key,                         -- เช่น 'swot'
  content jsonb not null,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.nso_documents enable row level security; -- อ่าน/เขียนผ่านเซิร์ฟเวอร์เท่านั้น
-- ยังไม่มีแถวในตาราง = ระบบแสดงข้อมูลตั้งต้นจากเอกสาร SWOT/TOWS และบันทึกครั้งแรกเมื่อมีการแก้ไข
