-- KPI Dictionary: ข้อมูลประจำตัวของตัวชี้วัด (นิยาม สูตร แหล่งข้อมูล ผู้รับผิดชอบ)
-- รันครั้งเดียวใน Supabase > SQL Editor (รันซ้ำได้ ไม่ลบข้อมูลเดิม)
alter table public.kpis add column if not exists definition text;        -- นิยาม / ความหมาย
alter table public.kpis add column if not exists objective text;         -- วัตถุประสงค์ของตัวชี้วัด
alter table public.kpis add column if not exists numerator_def text;     -- ตัวตั้ง (A)
alter table public.kpis add column if not exists denominator_def text;   -- ตัวหาร (B)
alter table public.kpis add column if not exists multiplier numeric;     -- ตัวคูณ เช่น 100, 1000
alter table public.kpis add column if not exists unit text;              -- หน่วย เช่น %, ต่อ 1,000 วันนอน, ครั้ง
alter table public.kpis add column if not exists data_source text;       -- แหล่งข้อมูล / ระบบที่เก็บ
alter table public.kpis add column if not exists owner text;             -- ผู้รับผิดชอบ / ผู้รายงาน
alter table public.kpis add column if not exists dictionary_updated_at timestamptz;
