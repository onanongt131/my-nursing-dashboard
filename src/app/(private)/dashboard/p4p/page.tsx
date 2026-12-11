import {redirect} from 'next/navigation';
// ปิดหน้า P4P แล้ว: เปิดลิงก์เดิมจะกลับไปหน้าแรกของ Dashboard · P4P ใช้งานใน Google Sheet ของ VNDR
export default function P4PPage(){redirect('/dashboard/nursing-dashboard');}
