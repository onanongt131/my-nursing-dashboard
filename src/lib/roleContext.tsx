'use client';
import { createContext, useContext } from 'react';

/** บทบาทผู้ใช้ที่เข้าสู่ระบบ (จาก DashboardLayoutContent) */
export const RoleContext = createContext<string | undefined>(undefined);
export const useRole = () => useContext(RoleContext);
/** ดาวน์โหลด Excel / CSV ได้ทุกตำแหน่งยกเว้น staff (ไม่ทราบบทบาท = ไม่ให้ดาวน์โหลด) */
export const useCanExport = () => { const r = useContext(RoleContext); return !!r && r !== 'staff'; };
