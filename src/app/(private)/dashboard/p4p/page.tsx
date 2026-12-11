import {redirect} from 'next/navigation';
// ปิดหน้า P4P แล้ว: เปิดลิงก์เดิมจะกลับไปหน้าแรกของ Dashboard (ข้อมูลและ API P4P ยังอยู่)
export default function P4PPage(){redirect('/dashboard/nursing-dashboard');}
