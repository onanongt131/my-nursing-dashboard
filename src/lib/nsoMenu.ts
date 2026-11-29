// เมนูย่อย "บริหารยุทธศาสตร์ NSO" (ใช้ทั้งแถบเมนูบนและแถบด้านข้าง) · ready=false = หน้ารอข้อมูล
export const NSO_MENU = [
  { label: 'ภาพรวมบริหารยุทธศาสตร์', href: '/dashboard/nso-strategy', desc: 'ช่วงแผน 2570–2574 สถานะวงจรแผน และกำหนดการสำคัญ', ready: true },
  { label: 'วิเคราะห์ SWOT / TOWS', href: '/dashboard/nso-strategy/swot', desc: 'จุดแข็ง จุดอ่อน โอกาส อุปสรรค และกลยุทธ์ TOWS', ready: true },
  { label: 'แผนยุทธศาสตร์ 5 ด้าน', href: '/dashboard/nso-strategy/plan', desc: 'ยุทธศาสตร์ → กลยุทธ์ → ตัวชี้วัด → ค่าเป้าหมาย', ready: true },
  { label: 'Strategy Map', href: '/dashboard/nso-strategy/strategy-map', desc: 'แผนที่ยุทธศาสตร์แบบ Balanced Scorecard', ready: true },
  { label: 'KPI Dictionary', href: '/dashboard/nso-strategy/kpi', desc: 'นิยาม สูตร แหล่งข้อมูล ผู้รับผิดชอบ และเป้าหมายของตัวชี้วัด', ready: true },
  { label: 'Action Plan', href: '/dashboard/nso-strategy/action-plan', desc: 'โครงการภายใต้กลยุทธ์ งบประมาณ ผู้รับผิดชอบ และความคืบหน้า', ready: true },
  { label: 'บันทึกและรับรองผล KPI', href: '/dashboard/nso-strategy/monitoring', desc: 'บันทึกผลรายไตรมาส/รายปี และรับรองโดยหัวหน้าพยาบาล' },
] as { label: string; href: string; desc: string; ready?: boolean }[];
