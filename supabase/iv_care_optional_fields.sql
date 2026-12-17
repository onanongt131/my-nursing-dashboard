-- IV care: ทางที่ให้ / ตำแหน่งที่เกิด / AN เว้นว่างได้ (เช่น OPD ไม่มี AN)
-- รันซ้ำได้ ถ้าคอลัมน์เป็น nullable อยู่แล้วจะไม่มีผล
alter table public.iv_care_complications alter column route drop not null;
alter table public.iv_care_complications alter column site drop not null;
alter table public.iv_care_complications alter column an drop not null;
