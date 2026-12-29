// เชื่อมตัวชี้วัดแผนใหม่ 2570–2574 กับตัวชี้วัดเดิมในระบบ (kpis) ที่เป็นตัวเดียวกันหรือวัดสิ่งเดียวกัน
// เพื่อดึงผลที่บันทึกอยู่แล้วมาใช้ ไม่ต้องเก็บข้อมูลซ้ำ
// ids = รหัสตัวชี้วัดเดิมที่ยืนยันแล้ว (จากแผน 2567–2571) · match = จับคู่จากชื่อตัวชี้วัดเดิม · not = ชื่อที่ไม่นับ
type Link = { ids?: number[]; match?: RegExp; not?: RegExp };

const SATISFIED = /พึงพอใจ.*(ผู้ป่วย|ผู้ใช้บริการ|ผู้รับบริการ)|(ผู้ป่วย|ผู้ใช้บริการ|ผู้รับบริการ).*พึงพอใจ/;

export const PLAN_KPI_LINKS: Record<string, Link> = {
  '1.1-K03': { match: /NEWS|EWS|Early Warning|สัญญาณเตือน/i },
  '1.1-K04': { ids: [16], match: /ระบุตัว.*ผิด/ },
  '1.1-K05': { ids: [18], match: /Medication Error|คลาดเคลื่อน.*(บริหารยา|การให้ยา)|ให้เลือดผิด/i },
  '1.1-K06': { match: SATISFIED, not: /ไม่พึงพอใจ|ต่างชาติ|ส่วนได้ส่วนเสีย/ },
  '1.3-K01': { ids: [157], match: /บันทึกทางการพยาบาล|Nurse Note|4C/i },
  '1.3-K02': { match: /Barcode|บาร์โค้ด/i },
  '1.3-K03': { match: /R2R|นวัตกรรม.*(นำไปใช้|ใช้จริง)/i },
  '2.1-K02': { match: /พึงพอใจ.*ต่างชาติ/ },
  '3.1-K01': { match: /คัดกรอง.*(กลุ่มเสี่ยง|ความเสี่ยง)/, not: /คลอด|บุคลากร/ },
  '3.2-K01': { match: /ควบคุม(ระดับน้ำตาล|ความดัน|โรค)/ },
  '3.1-K03': { match: /ความรอบรู้ด้านสุขภาพ|Health Literacy/i },
  '3.3-K01': { match: /Discharge Planning|วางแผนจำหน่าย|พร้อม.*ดูแลตนเอง/i },
  '3.3-K02': { match: /ติดตาม.*หลังจำหน่าย|เยี่ยมบ้าน/ },
  '3.3-K03': { match: /Re-?admi|กลับมารักษาซ้ำ|กลับมานอน.*ซ้ำ/i },
  '4.1-K01': { ids: [7, 8, 9], match: /Functional Competency/i },
  '4.1-K02': { match: /Specific Competency|สมรรถนะเฉพาะทาง/i },
  '4.3-K01': { ids: [144], match: /Productivity/i },
  '4.3-K02': { ids: [12], match: /Happinometer|ความสุข/i },
  '4.3-K03': { ids: [10], match: /Engagement|ความผูกพัน/i },
  '4.3-K04': { match: /Retention|อัตราการคงอยู่/i },
  '5.1-K02': { match: /ทบทวน.*อุบัติการณ์|อุบัติการณ์.*ทบทวน|RCA/i },
  '5.2-K01': { match: /พึงพอใจ.*ส่วนได้ส่วนเสีย/ },
  '5.2-K02': { match: SATISFIED, not: /ไม่พึงพอใจ|ต่างชาติ|ส่วนได้ส่วนเสีย/ },
  '5.2-K03': { match: /ไม่พึงพอใจ/ },
  '5.2-K04': { match: /ร้องเรียน.*พฤติกรรม/ },
  '5.2-K05': { match: /ร้องเรียน.*(สิทธิ|ละเมิดสิทธิ).*(กลุ่มเฉพาะ|เปราะบาง)/ },
  '5.2-K06': { match: /(แก้ไข|ตอบกลับ).*ร้องเรียน/ },
  '5.2-K07': { match: /ร้องเรียน.*สิทธิ/, not: /กลุ่มเฉพาะ|เปราะบาง/ },
  '5.2-K08': { match: /ข้อมูลส่วนบุคคล/ },
  '5.2-K09': { match: /Unit Cost|ต้นทุน/i },
};

type KpiLike = { id: number | string; name?: string | null; strategic_plan?: unknown };

/** รหัสตัวชี้วัดเดิมที่ใช้ดึงผลให้ตัวชี้วัดแผนใหม่: ที่ระบุในแผน + ที่ยืนยันแล้ว + จับคู่จากชื่อ */
export function linkedKpiIds(kpi: { code?: string; kpiIds?: number[] }, all: KpiLike[]): number[] {
  const out = new Set<number>((kpi.kpiIds ?? []).map(Number));
  const link = kpi.code ? PLAN_KPI_LINKS[kpi.code] : undefined;
  if (link) {
    const known = new Set(all.map((k) => Number(k.id)));
    for (const id of link.ids ?? []) if (known.has(id)) out.add(id);
    if (link.match) for (const k of all) {
      const name = String(k.name ?? '');
      if (link.match.test(name) && !link.not?.test(name)) out.add(Number(k.id));
    }
  }
  return [...out];
}
