'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/utils/supabase/client';
import type { WorkItem } from '@/lib/workMenus';

// ชื่อคณะกรรมการที่แก้ไขในหน้า "แก้ไขข้อมูลคณะกรรมการ" (committee_content.committee_name) ใช้แทนชื่อตั้งต้นในเมนู
type Names = Record<string, string>;
let cache: Names | null = null;
let pending: Promise<Names> | null = null;
const listeners = new Set<(n: Names) => void>();

async function load(): Promise<Names> {
  try {
    const { data } = await createClient().from('committee_content').select('committee_key, committee_name');
    cache = Object.fromEntries((data ?? []).map((r: { committee_key?: string; committee_name?: string }) => [String(r.committee_key ?? ''), String(r.committee_name ?? '').trim()]).filter(([k, v]: string[]) => k && v));
  } catch { cache = {}; }
  listeners.forEach((f) => f(cache!));
  return cache;
}

/** โหลดชื่อใหม่หลังบันทึก (เมนูทุกจุดที่เปิดอยู่อัปเดตตาม) */
export function refreshCommitteeNames() { pending = load(); }

export function useCommitteeNames(): Names {
  const [names, setNames] = useState<Names>(cache ?? {});
  useEffect(() => {
    listeners.add(setNames);
    if (cache) setNames(cache); else { pending ??= load(); }
    return () => { listeners.delete(setNames); };
  }, []);
  return names;
}

/** คีย์คณะกรรมการจากลิงก์ /dashboard/committee/<key> */
export const committeeKey = (href: string) => href.match(/\/dashboard\/committee\/([^/?#]+)/)?.[1] ?? '';
export const withCommitteeNames = <T extends WorkItem>(items: T[], names: Names): T[] => items.map((i) => { const n = names[committeeKey(i.href)]; return n ? { ...i, label: n } : i; });
