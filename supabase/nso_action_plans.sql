-- Action Plan (แผนปฏิบัติการ/โครงการ) ใช้ตาราง nso_action_plans เดิมและเพิ่มคอลัมน์ที่จำเป็น
-- รันครั้งเดียวใน Supabase > SQL Editor (รันซ้ำได้ ไม่ลบข้อมูลเดิม)
alter table public.nso_action_plans add column if not exists fiscal_year integer;           -- ปีงบประมาณ เช่น 2570
alter table public.nso_action_plans add column if not exists sub_strategy text;             -- กลยุทธ์ เช่น '1.2'
alter table public.nso_action_plans add column if not exists detail text;                   -- วัตถุประสงค์/กิจกรรมหลัก
alter table public.nso_action_plans add column if not exists kpi_refs integer[];            -- ตัวชี้วัดที่เกี่ยวข้อง (kpis.id)
alter table public.nso_action_plans add column if not exists owner_department_id bigint;    -- หน่วยงานรับผิดชอบ (departments.id)
alter table public.nso_action_plans add column if not exists owner_name text;               -- ผู้รับผิดชอบ/คณะกรรมการ
alter table public.nso_action_plans add column if not exists budget_used numeric;           -- งบประมาณที่ใช้แล้ว
alter table public.nso_action_plans add column if not exists progress integer not null default 0 check (progress between 0 and 100);
alter table public.nso_action_plans add column if not exists note text;                     -- ความคืบหน้าล่าสุด/ปัญหาอุปสรรค
alter table public.nso_action_plans add column if not exists created_at timestamptz not null default now();
alter table public.nso_action_plans add column if not exists updated_at timestamptz not null default now();
alter table public.nso_action_plans add column if not exists updated_by text;

-- strategy_id ใช้เลขยุทธศาสตร์ 1–5 ตามแผน (ไม่อ้างอิงตาราง nso_strategies ที่ยังว่าง)
alter table public.nso_action_plans drop constraint if exists nso_action_plans_strategy_id_fkey;
alter table public.nso_action_plans drop constraint if exists nso_action_plans_status_check;
alter table public.nso_action_plans add constraint nso_action_plans_status_check
  check (status in ('planned', 'in_progress', 'done', 'delayed', 'cancelled'));
alter table public.nso_action_plans enable row level security; -- อ่าน/เขียนผ่านเซิร์ฟเวอร์เท่านั้น
create index if not exists nso_action_plans_year_idx on public.nso_action_plans (fiscal_year, strategy_id);
