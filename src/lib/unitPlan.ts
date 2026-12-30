// แผนปฏิบัติการของหน่วยงาน (ตาราง unit_action_plans) อ้างอิงแผนยุทธศาสตร์กลุ่มภารกิจด้านการพยาบาล
import type { PlanDoc, PlanKpi } from '@/lib/planSeed';

/** เดือนตามปีงบประมาณ ต.ค.–ก.ย. (ค่าเป็นเลขเดือนจริง) */
export const FY_MONTHS = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export const MONTH_TH: Record<number, string> = { 10: 'ต.ค.', 11: 'พ.ย.', 12: 'ธ.ค.', 1: 'ม.ค.', 2: 'ก.พ.', 3: 'มี.ค.', 4: 'เม.ย.', 5: 'พ.ค.', 6: 'มิ.ย.', 7: 'ก.ค.', 8: 'ส.ค.', 9: 'ก.ย.' };
const ALL = [...FY_MONTHS];

export type UnitActivity = { text: string; months: number[]; owner: string };
/** results = ผลลัพธ์ย้อนหลัง 3 ปี (เก่า → ใหม่) */
/** sub = รหัสกลยุทธ์ (เช่น 1.1) ใช้จัดกลุ่ม · ถ้าไม่ระบุใช้จาก planCode */
export type UnitKpi = { name: string; planCode: string | null; /** รหัสที่หน่วยงานตั้งเอง เช่น IPC1-K01 (แสดงแทน planCode) */ code?: string; sub?: string | null; results: [string, string, string]; target: string; activities: UnitActivity[]; /** ผลรายเดือนของปีงบนี้ ต.ค.→ก.ย. (12 ช่อง) */ monthly?: string[] };
/** groups = กลุ่มตัวชี้วัด (เช่น กลุ่มโรคของแผน 2569) เมื่อกลยุทธ์ไม่ได้แยกเป็นรายข้อ · ไม่มี = จัดกลุ่มตามรายการกลยุทธ์ */
export type UnitSection = { strategyNo: number; strategyName: string; strategy: string; goal: string; kpis: UnitKpi[]; groups?: { code: string; name: string }[] };
export type UnitPlan = { fiscalYear: number; sections: UnitSection[] };

const str = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
/** ตัวชี้วัดที่ดึงผลรายเดือนจากข้อมูลในระบบได้ (ตามชื่อตัวชี้วัด) */
export type AutoKey = 'audit' | 'pressure' | 'phlebitis' | 'extravasation' | 'infiltration' | 'fall' | 'fallSevere' | 'readmit' | 'np';
export function autoKeyOf(name: string): AutoKey | null {
  if (/พลัดตก|หกล้ม|\bFall\b/i.test(name) && !/ร้อยละ.*ประเมิน/.test(name)) return /ระดับ\s*E/i.test(name) ? 'fallSevere' : 'fall';
  if (/Re-?admit|กลับมารักษาซ้ำ/i.test(name)) return 'readmit';
  if (/Productivity|\bNP\b/i.test(name) && !/ร้อยละหน่วยงาน/.test(name)) return 'np';
  if (/Phlebitis/i.test(name)) return 'phlebitis';
  if (/Extravasation/i.test(name)) return 'extravasation';
  if (/Infiltration/i.test(name)) return 'infiltration';
  if (/แผลกดทับ|Pressure\s*Sore/i.test(name) && /อัตรา|ต่อ\s*1,?000/.test(name)) return 'pressure';
  if (/ความสมบูรณ์.*บันทึก|Audit\s*chart/i.test(name)) return 'audit';
  return null;
}
export const AUTO_LABEL: Record<AutoKey, string> = { audit: 'Audit chart', pressure: 'แผลกดทับ (สรุปรายเดือน + อุบัติการณ์)', phlebitis: 'IV care', extravasation: 'IV care', infiltration: 'IV care', fall: 'พลัดตกหกล้ม', fallSevere: 'พลัดตกหกล้ม', readmit: 'Re-admit', np: 'สถิติหอผู้ป่วยรายวัน (NP)' };
export const validMonthly = (v: unknown): v is string[] => Array.isArray(v) && v.length === 12 && v.every((x) => str(x, 50));

/** เทียบผลกับเป้าหมาย เช่น "≥ 90%", "< 2", "0", "90–110%", "ผ่าน" · null = เทียบไม่ได้ */
export function meetsTarget(target: string, value: string): boolean | null {
  const v = value.trim(); if (!v) return null;
  const n = Number(v.replace(/[%,\s]/g, ''));
  const t = target.replace(/,/g, '');
  if (/^\s*(ผ่าน|มี|ทุกเดือน)\s*$/.test(t)) return /^(ผ่าน|มี|✓|ใช่)/.test(v) ? true : /^(ไม่|✗)/.test(v) ? false : null;
  if (!Number.isFinite(n)) return /^(ผ่าน|✓)/.test(v) ? true : /^(ไม่ผ่าน|✗)/.test(v) ? false : null;
  const range = t.match(/(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)/);
  if (range) return n >= Number(range[1]) && n <= Number(range[2]);
  const m = t.match(/(≥|>=|≤|<=|>|<|=)?\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const x = Number(m[2]);
  const op = m[1] ?? (/ขึ้นไป|อย่างน้อย/.test(t) ? '≥' : /ไม่เกิน/.test(t) ? '≤' : undefined);
  switch (op) { case '≥': case '>=': return n >= x; case '≤': case '<=': return n <= x; case '>': return n > x; case '<': return n < x; default: return n === x; }
}
/** ตรวจรูปแบบข้อมูลก่อนบันทึก */
export function validUnitPlan(v: unknown): v is UnitPlan {
  if (!v || typeof v !== 'object') return false;
  const p = v as UnitPlan;
  if (!Number.isInteger(p.fiscalYear) || p.fiscalYear < 2560 || p.fiscalYear > 2600 || !Array.isArray(p.sections) || p.sections.length > 10) return false;
  return p.sections.every((s) => s && Number.isInteger(s.strategyNo) && str(s.strategyName, 300) && str(s.strategy, 2000) && str(s.goal, 2000)
    && (s.groups === undefined || (Array.isArray(s.groups) && s.groups.length <= 40 && s.groups.every((g) => g && str(g.code, 20) && str(g.name, 500))))
    && Array.isArray(s.kpis) && s.kpis.length <= 60 && s.kpis.every((k) => k && str(k.name, 500) && (k.planCode === null || str(k.planCode, 20)) && (k.sub === undefined || k.sub === null || str(k.sub, 20)) && (k.code === undefined || str(k.code, 20)) && str(k.target, 100)
      && Array.isArray(k.results) && k.results.length === 3 && k.results.every((r) => str(r, 50)) && (k.monthly === undefined || validMonthly(k.monthly))
      && Array.isArray(k.activities) && k.activities.length <= 30 && k.activities.every((a) => a && str(a.text, 1000) && str(a.owner, 200)
        && Array.isArray(a.months) && a.months.every((m) => Number.isInteger(m) && m >= 1 && m <= 12))));
}

const act = (text: string, owner = 'ทุกคนในหน่วยงาน', months: number[] = ALL): UnitActivity => ({ text, owner, months });

/** กิจกรรมระดับหอผู้ป่วยสำหรับตัวชี้วัดของแผนกลุ่มการ (ใช้เป็นร่างตั้งต้น ปรับได้) */
const WARD_ACTIVITIES: Record<string, UnitActivity[]> = {
  '1.1-K01': [act('นำมาตรฐานการพยาบาลและ CNPG สู่การปฏิบัติ'), act('ประเมินตนเองตามมาตรฐานและปรับปรุงตามผลการประเมิน', 'แกน QA', [3, 9]), act('ทบทวน WP/QA ที่ต้องพัฒนา (ประเมินแรกรับ, ให้ยา, IV, วางแผนจำหน่าย)', 'แกน QA')],
  '1.1-K03': [act('ประเมิน NEWS/EWS ผู้ป่วยประเภท 3 ขึ้นไปตามความถี่ที่กำหนด'), act('สุ่มตรวจการประเมิน NEWS และการรายงานแพทย์เมื่อคะแนนสูง', 'หัวหน้าหน่วยงาน'), act('แยกโซนผู้ป่วยวิกฤตและทบทวนกรณีทรุดลงโดยไม่คาดคิด', 'แกน RM')],
  '1.1-K04': [act('ตรวจสอบป้ายข้อมือทุกเวรโดยพยาบาลวิชาชีพและผู้ช่วยเหลือคนไข้'), act('ยืนยันชื่อ-สกุล อายุ ก่อนหัตถการ ให้ยา และส่งสิ่งส่งตรวจทุกครั้ง'), act('ทบทวนอุบัติการณ์ทันทีเมื่อเกิดเหตุ', 'แกน RM')],
  '1.1-K05': [act('CQI บริหารยาถูกต้อง ผู้ป่วยปลอดภัย', 'แกน RM'), act('ตรวจสอบความถูกต้องการให้เลือดทุกขั้นตอน (2 คนตรวจสอบ)'), act('จัดทำและติดตาม Risk register ด้านยา', 'แกน RM')],
  '1.1-K06': [act('ประเมินความพึงพอใจผู้รับบริการ', 'เจ้าหน้าที่ทุกคน'), act('พฤติกรรมบริการที่ดี พูดจาไพเราะ ยิ้มแย้มแจ่มใส', 'เจ้าหน้าที่ทุกคน'), act('กิจกรรม 5 ส ในหน่วยงาน', 'เจ้าหน้าที่ทุกคน')],
  '1.3-K01': [act('Audit เวชระเบียนและประชุมทบทวนทุกสัปดาห์', 'แกน QA และพยาบาลทุกคน'), act('ให้ความรู้เรื่องความสมบูรณ์ของบันทึกตามเกณฑ์ 4C', 'แกนวิชาการ'), act('หัวหน้าหน่วยงานสุ่ม Audit chart อย่างน้อย 3 chart ต่อเดือน', 'หัวหน้าหน่วยงาน')],
  '1.3-K02': [act('สแกน Barcode ยืนยันตัวผู้ป่วยและยา ณ ข้างเตียงทุกครั้ง'), act('ติดตามรายงานการสแกนและแก้ไขปัญหาอุปกรณ์', 'หัวหน้าหน่วยงาน')],
  '1.3-K03': [act('กิจกรรม CQI/นวัตกรรมทางการพยาบาลอย่างน้อย 2 เรื่องต่อปี'), act('สนับสนุนการทำ R2R และนำผลไปใช้ในหน่วยงาน', 'แกนวิชาการ')],
  '3.3-K01': [act('วางแผนจำหน่ายตามกรอบ DALI ตั้งแต่แรกรับ'), act('ฝึกทักษะผู้ป่วยและผู้ดูแล และประเมินความพร้อมก่อนจำหน่าย (Teach-back)')],
  '3.3-K02': [act('ส่งต่อข้อมูลเยี่ยมบ้าน/COC ผู้ป่วยกลุ่มเป้าหมาย', 'พยาบาลผู้รับผิดชอบ COC'), act('โทรติดตามอาการหลังจำหน่าย (Telenursing)', 'พยาบาลผู้รับผิดชอบ COC')],
  '3.3-K03': [act('จัดทำแผนจำหน่ายผู้ป่วยโรคสำคัญ (CHF, Stroke, COPD)', 'แกนวิชาการ'), act('ติดตามการปฏิบัติตามแผนจำหน่าย'), act('ทบทวนสาเหตุการกลับมารักษาซ้ำภายใน 28 วัน', 'แกนวิชาการ')],
  '4.1-K01': [act('ประเมิน Core / Functional competency ปีละ 2 ครั้ง', 'หัวหน้าหน่วยงาน', [3, 9]), act('จัดทำ IDP และติดตามผลรายบุคคล', 'หัวหน้าหน่วยงาน'), act('กิจกรรมถ่ายทอดความรู้ภายในหน่วยงานสัปดาห์ละ 1 ครั้ง', 'แกนวิชาการ'), act('ส่งบุคลากรอบรม CPR อย่างน้อย 1 ครั้ง/คน/ปี', 'แกนวิชาการ')],
  '4.1-K02': [act('ประเมิน Specific competency ปีละ 1 ครั้ง', 'หัวหน้าหน่วยงาน', [8]), act('ส่งบุคลากรประชุม/อบรมเฉพาะทางทั้งภายในและภายนอก', 'แกนวิชาการ')],
  '4.1-K03': [act('จัดพี่เลี้ยง (Preceptor) ให้พยาบาลจบใหม่ทุกคน', 'หัวหน้าหน่วยงาน'), act('ประเมินพยาบาลจบใหม่ที่ 3, 6 และ 12 เดือน', 'Preceptor', [1, 4, 10])],
  '4.3-K01': [act('ติดตาม Productivity รายเวรและปรับอัตรากำลังตามเกณฑ์'), act('วางแผนร่วมกับ PCT ย้ายผู้ป่วยเมื่อยอดผู้ป่วยเกินศักยภาพ', 'หัวหน้าหน่วยงาน')],
  '4.3-K02': [act('ประเมินดัชนีความสุข (Happinometer)', 'หัวหน้าหน่วยงาน', [6]), act('กิจกรรมสร้างสุขและตรวจสุขภาพประจำปีของบุคลากร', 'เจ้าหน้าที่ทุกคน')],
  '4.3-K03': [act('ประเมินความผูกพันต่อองค์กรและความพึงพอใจของบุคลากร', 'หัวหน้าหน่วยงาน', [6]), act('ร่วมโครงการเพื่อนช่วยเพื่อนของกลุ่มการพยาบาล')],
  '4.3-K04': [act('Stay interview บุคลากรกลุ่มเสี่ยงลาออก', 'หัวหน้าหน่วยงาน', [3, 9])],
  '5.1-K02': [act('ทบทวนอุบัติการณ์สำคัญ (RCA) และติดตามมาตรการ', 'แกน RM'), act('เฝ้าระวังและทบทวนอุบัติการณ์ทุกวันศุกร์', 'แกน RM')],
  // 5.2-K02 (ความพึงพอใจผู้ใช้บริการ) ไม่ใส่ในร่างหอผู้ป่วย: ซ้ำกับ 1.1-K06
  '5.2-K03': [act('วิเคราะห์สาเหตุความไม่พึงพอใจและกำหนดแนวทางแก้ไข', 'หัวหน้าหน่วยงาน')],
  '5.2-K04': [act('ควบคุมกำกับให้ปฏิบัติตามจรรยาบรรณวิชาชีพและพฤติกรรมบริการที่ดี'), act('ทบทวนข้อร้องเรียนพฤติกรรมบริการทุกเรื่อง', 'หัวหน้าหน่วยงาน')],
  '5.2-K05': [act('ดูแลผู้ใช้บริการกลุ่มเฉพาะ (เด็ก ผู้สูงอายุ ผู้พิการ ผู้ป่วยระยะท้าย) ตามสิทธิและแนวทาง'), act('ทบทวนข้อร้องเรียนด้านสิทธิผู้ใช้บริการกลุ่มเฉพาะทุกเรื่อง', 'หัวหน้าหน่วยงาน')],
  '5.2-K06': [act('ตอบกลับและแก้ไขข้อร้องเรียนภายในระยะเวลาที่กำหนด', 'หัวหน้าหน่วยงาน')],
  '5.2-K07': [act('ให้ข้อมูลและเคารพสิทธิผู้ป่วยตามคำประกาศสิทธิผู้ป่วย'), act('ทบทวนข้อร้องเรียนด้านสิทธิผู้ป่วยทุกเรื่อง', 'หัวหน้าหน่วยงาน')],
  '5.2-K08': [act('ปฏิบัติตามแนวทางคุ้มครองข้อมูลส่วนบุคคล (PDPA) ในการใช้และเปิดเผยข้อมูลผู้ป่วย'), act('ทบทวนข้อร้องเรียนด้านข้อมูลส่วนบุคคลทุกเรื่อง', 'หัวหน้าหน่วยงาน')],
  '5.2-K09': [act('บันทึกการเบิกจ่ายเวชภัณฑ์มิใช่ยาแบบ Real time', 'ผู้รับผิดชอบพัสดุ'), act('กำหนดค่า Max-Min และตรวจสอบ Dead stock / Expire ทุกสัปดาห์', 'ผู้รับผิดชอบพัสดุ'), act('ตรวจสอบอุปกรณ์การแพทย์ทุกวัน ไม่ให้สูญหาย', 'ทุกคนในหน่วยงาน')],
};

/** ชื่อและเป้าหมายระดับหอผู้ป่วยของตัวชี้วัดกลุ่มการที่วัดเป็น "ร้อยละหน่วยงาน" (ระดับหอวัดว่าหน่วยงานตัวเองผ่านหรือไม่) */
export const WARD_KPI: Record<string, { name: string; target?: string }> = {
  '1.1-K01': { name: 'หน่วยงานผ่านเกณฑ์ประเมินคุณภาพการพยาบาลภายใน ระดับ 3 ขึ้นไป', target: 'ระดับ 3 ขึ้นไป' },
  '1.1-K02': { name: 'ร้อยละตัวชี้วัดคุณภาพการพยาบาลของหน่วยงานที่บรรลุเป้าหมาย' },
  '1.3-K03': { name: 'จำนวนผลงาน CQI / นวัตกรรมของหน่วยงานที่นำไปใช้จริง', target: '≥ 2 เรื่อง' },
  '2.1-K01': { name: 'หน่วยงานมีระบบรองรับผู้รับบริการต่างชาติครบตามมาตรฐาน', target: 'ผ่าน' },
  '4.1-K02': { name: 'ร้อยละพยาบาลในหน่วยงานที่ผ่านเกณฑ์สมรรถนะเฉพาะทาง (Specific competency)' },
  '4.2-K01': { name: 'หัวหน้าหน่วยงานผ่านเกณฑ์สมรรถนะด้านการบริหาร', target: 'ผ่าน' },
  '4.3-K01': { name: 'Nursing Productivity ของหน่วยงานเฉลี่ยอยู่ในช่วง 90–110%', target: '90–110%' },
  '5.1-K01': { name: 'หน่วยงานผ่านเกณฑ์กำกับดูแลวิชาชีพ (Nursing Governance)', target: 'ผ่าน' },
  '5.2-K09': { name: 'จำนวนรายการเวชภัณฑ์/วัสดุที่พบ Dead stock หรือหมดอายุในหน่วยงาน', target: '0' },
};

/** ตัวชี้วัดกลุ่มการที่หอผู้ป่วยแยกเป็นรายข้อ (ฉบับ 2570–2574) */
/** target ไม่ระบุ = ใช้เป้าหมายรายปีของแผนกลุ่มการ */
const WARD_SPLIT: Record<string, { name: string; target?: string; acts: UnitActivity[] }[]> = {
  '4.1-K01': [
    { name: 'ร้อยละบุคลากรในหน่วยงานที่ผ่านเกณฑ์สมรรถนะหลัก (Core Competency)', acts: [act('ประเมิน Core competency ปีละ 2 ครั้ง', 'หัวหน้าหน่วยงาน', [3, 9]), act('จัดทำแผนพัฒนารายบุคคล (IDP) สำหรับผู้ที่ไม่ผ่านเกณฑ์', 'หัวหน้าหน่วยงาน', [4, 10])] },
    { name: 'ร้อยละบุคลากรในหน่วยงานที่ผ่านเกณฑ์สมรรถนะตามบทบาทหน้าที่ (Functional Competency)', acts: [act('ประเมิน Functional competency ตามบทบาทหน้าที่ปีละ 2 ครั้ง', 'หัวหน้าหน่วยงาน', [3, 9]), act('พัฒนาสมรรถนะตามผลการประเมินและ IDP', 'หัวหน้าหน่วยงาน')] },
  ],
};
/** ตัวชี้วัดของหน่วยงานจากตัวชี้วัดกลุ่มการ 1 ข้อ (บางข้อแยกเป็นหลายข้อ) */
export function unitKpisFromPlan(k: PlanKpi, period: string, fyIndex = 0): UnitKpi[] {
  const split = period !== '2569' && k.code ? WARD_SPLIT[k.code] : undefined;
  return split ? split.map((x) => ({ name: x.name, planCode: k.code!, results: ['', '', ''], target: x.target ?? (k.targets?.[fyIndex] || k.target), activities: clone(x.acts) })) : [unitKpiFromPlan(k, period, fyIndex)];
}

/** ตัวชี้วัดเฉพาะหอผู้ป่วยที่ไม่มีในแผนกลุ่มการ (อยู่ภายใต้ยุทธศาสตร์ 1) */
const WARD_EXTRA: UnitKpi[] = [
  { name: 'อัตราการเกิดแผลกดทับระดับ 2–4 (ต่อ 1,000 วันนอน)', planCode: null, sub: '1.1', results: ['', '', ''], target: '< 2', activities: [act('ประเมิน Braden scale เพื่อค้นหากลุ่มเสี่ยงทุกราย'), act('Quick round เฝ้าระวังกลุ่มเสี่ยง และพลิกตะแคงตัวทุก 2 ชม.'), act('ทบทวนทันทีเมื่อพบแผลกดทับ')] },
  { name: 'อัตราการเกิด Phlebitis (ต่อ 1,000 device day)', planCode: null, sub: '1.1', results: ['', '', ''], target: '< 2', activities: [act('Quick round เฝ้าระวังตำแหน่งให้สารน้ำเวรละ 2 ครั้ง'), act('บันทึกการเฝ้าระวังลงระบบ IV care ทุกเวร'), act('ทบทวนทันทีเมื่อเกิดภาวะแทรกซ้อน')] },
  { name: 'อุบัติการณ์พลัดตกหกล้ม', planCode: null, sub: '1.1', results: ['', '', ''], target: '0', activities: [act('ประเมินความเสี่ยง Fall ผู้ป่วยรับใหม่ทุกรายและประเมินซ้ำทุกเวรบ่าย'), act('ติดป้ายเสี่ยงพลัดตกตามระดับความเสี่ยง')] },
  { name: 'อัตราการเกิด VAP (ต่อ 1,000 ventilator day)', planCode: null, sub: '1.1', results: ['', '', ''], target: '< 4', activities: [act('ดูแลความสะอาดช่องปากผู้ป่วยใส่ท่อช่วยหายใจอย่างถูกวิธี', 'แกน IC'), act('ตรวจสอบ circuit ไม่ให้มีน้ำขังโดยใช้ Quick round')] },
  { name: 'อัตราการเกิด CAUTI (ต่อ 1,000 catheter day)', planCode: null, sub: '1.1', results: ['', '', ''], target: '< 1.5', activities: [act('Quick round ทบทวนความจำเป็นในการคาสายสวนปัสสาวะทุกวัน'), act('ทำความสะอาดอวัยวะสืบพันธุ์อย่างน้อยวันละ 2 ครั้ง', 'ผู้ช่วยเหลือคนไข้')] },
  { name: 'อัตราการติดเชื้อจากสายสวนหลอดเลือดส่วนกลาง CLABSI (ต่อ 1,000 catheter day)', planCode: null, sub: '1.1', results: ['', '', ''], target: '< 4', activities: [act('ใช้ Tegaderm with CHG ในผู้ป่วยใส่ C-line'), act('ใช้ Full PPE ทุกครั้งในการใส่ C-line', 'แพทย์และพยาบาล')] },
  // ภาวะแทรกซ้อน IV care (ต่อท้าย: ลำดับ 0–5 ด้านบนใช้อ้างอิงกิจกรรมในแผนฉบับเก่า)
  { name: 'อัตราการเกิด Extravasation (ต่อ 1,000 device day)', planCode: null, sub: '1.1', results: ['', '', ''], target: '0', activities: [act('ระบุยากลุ่มเสี่ยง (High alert / Vesicant) และเฝ้าระวังตำแหน่งให้ยาอย่างใกล้ชิด'), act('บันทึกการเฝ้าระวังลงระบบ IV care ทุกเวร'), act('ทบทวนทันทีเมื่อเกิด Extravasation', 'แกน RM')] },
  { name: 'อัตราการเกิด Infiltration (ต่อ 1,000 device day)', planCode: null, sub: '1.1', results: ['', '', ''], target: '< 2', activities: [act('ประเมินตำแหน่งให้สารน้ำด้วย Infiltration scale เวรละ 2 ครั้ง'), act('ยึดตรึงสายให้สารน้ำและเปลี่ยนตำแหน่งตามแนวทาง'), act('ทบทวนเมื่อเกิด Infiltration ระดับ 3 ขึ้นไป')] },
];

/** สร้างร่างแผนปฏิบัติการของหอผู้ป่วยจากแผนยุทธศาสตร์กลุ่มการ (เฉพาะตัวชี้วัดที่หอผู้ป่วยมีส่วนร่วม) */
export function draftUnitPlan(plan: PlanDoc, fiscalYear: number): UnitPlan {
  const start = Number((plan.period.match(/\d{4}/) ?? [])[0]) || fiscalYear;
  const idx = Math.max(0, fiscalYear - start);
  const sections: UnitSection[] = plan.strategies.map((s) => {
    const kpis: UnitKpi[] = s.subs.flatMap((u) => u.kpis.filter((k) => k.code && WARD_ACTIVITIES[k.code]).flatMap((k) => WARD_SPLIT[k.code!] ? unitKpisFromPlan(k, plan.period, idx) : [{
      name: WARD_KPI[k.code!]?.name ?? k.name, planCode: k.code!, results: ['', '', ''] as [string, string, string],
      target: WARD_KPI[k.code!]?.target ?? (k.targets?.[idx] || k.target), activities: WARD_ACTIVITIES[k.code!].map((a) => ({ ...a, months: [...a.months] })),
    }]));
    if (s.no === 1) kpis.push(...WARD_EXTRA.map((k) => ({ ...k, activities: k.activities.map((a) => ({ ...a, months: [...a.months] })) })));
    return sectionFromPlan(s, kpis, plan.period);
  }).filter((s) => s.kpis.length);
  return { fiscalYear, sections };
}

/** รหัสกลยุทธ์ของตัวชี้วัด: sub ที่กำหนด หรือส่วนหน้าของ planCode (1.1-K01 → 1.1) */
/** รหัสที่แสดงของตัวชี้วัด: รหัสของหน่วยงาน หรือรหัสแผนยุทธศาสตร์ */
export const kpiCode = (k: UnitKpi) => k.code?.trim() || k.planCode || '';
export const subOf = (k: UnitKpi) => k.sub || (k.planCode ? k.planCode.split('-')[0] : '') || '';
/** รายการกลยุทธ์จากข้อความกลยุทธ์ของยุทธศาสตร์ (บรรทัดละ "รหัส ชื่อ") */
export const subsOf = (s: UnitSection) => s.strategy.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/^(\d+\.\d+)\s+(.*)$/); return m ? { code: m[1], name: m[2] } : { code: '', name: l }; });
/** กลุ่มของตัวชี้วัด: groups ที่กำหนด หรือรายการกลยุทธ์ที่มีรหัส */
export const groupsOf = (s: UnitSection) => s.groups ?? subsOf(s).filter((x) => x.code);
/** จัดกลุ่มตัวชี้วัดตามกลยุทธ์ (คงลำดับกลยุทธ์ตามข้อความ และลำดับตัวชี้วัดเดิม) · index = ตำแหน่งใน kpis */
export function groupBySub(s: UnitSection) {
  const subs = groupsOf(s);
  const groups = subs.map((u) => ({ code: u.code, name: u.name, items: [] as { k: UnitKpi; index: number }[] }));
  const other = { code: '', name: 'ตัวชี้วัดอื่นของหน่วยงาน', items: [] as { k: UnitKpi; index: number }[] };
  s.kpis.forEach((k, index) => (groups.find((g) => g.code === subOf(k)) ?? other).items.push({ k, index }));
  for (const g of [...groups, other]) g.items = ivAfterPhlebitis(g.items);
  return [...groups, other].filter((g) => g.items.length);
}

/** ภาวะแทรกซ้อน IV care (Extravasation, Infiltration) แสดงต่อจาก Phlebitis · ลำดับที่เก็บในแผนไม่เปลี่ยน (index เดิม) */
const IV_OTHER = /Extravasation|Infiltration/i;
function ivAfterPhlebitis<T extends { k: UnitKpi }>(items: T[]): T[] {
  const at = items.findIndex((x) => /Phlebitis/i.test(x.k.name) && !IV_OTHER.test(x.k.name));
  if (at < 0) return items;
  const iv = items.filter((x, i) => i !== at && IV_OTHER.test(x.k.name));
  if (!iv.length) return items;
  const rest = items.filter((x) => !iv.includes(x)), pos = rest.indexOf(items[at]) + 1;
  return [...rest.slice(0, pos), ...iv, ...rest.slice(pos)];
}

/** ร่างจากแผนยุทธศาสตร์ฉบับ 2567–2571 (ตัวชี้วัดอยู่ระดับยุทธศาสตร์ ไม่มีรหัส) · key = คำขึ้นต้นชื่อตัวชี้วัดในแผน */
type OldMap = { key: string; sub: string; name: string; target: string; acts: string[] | UnitActivity[] };
const W = (code: string) => WARD_ACTIVITIES[code] ?? [];
const X = (i: number) => WARD_EXTRA[i].activities;
const OLD_2567: Record<number, OldMap[]> = {
  1: [
    { key: 'ร้อยละการปฏิบัติตาม Clinical', sub: '1.1', name: 'ร้อยละการปฏิบัติตาม Clinical Nursing Practice Guideline (CNPG) ของหน่วยงาน', target: '≥ 80%', acts: [act('นำ CNPG โรคสำคัญของหน่วยงานสู่การปฏิบัติ'), act('สุ่มตรวจการปฏิบัติตาม CNPG และสะท้อนผล', 'แกน QA')] },
    { key: 'ร้อยละความสมบูรณ์ของการบันทึก', sub: '1.1', name: 'ร้อยละความสมบูรณ์ของการบันทึกทางการพยาบาล', target: '≥ 90%', acts: W('1.3-K01') },
    { key: 'จำนวนอุบัติการณ์การระบุตัว', sub: '1.2', name: 'จำนวนอุบัติการณ์การระบุตัวผู้ป่วยผิดพลาด', target: '0', acts: W('1.1-K04') },
    { key: 'อัตราการเกิด Pressure Sore', sub: '1.2', name: 'อัตราการเกิด Pressure Sore ระดับ 2 ขึ้นไป (ต่อ 1,000 วันนอน)', target: '< 2', acts: X(0) },
    { key: 'อุบัติการณ์การพลัดตก', sub: '1.2', name: 'อุบัติการณ์การพลัดตกหกล้ม ระดับ E ขึ้นไป', target: '0', acts: X(2) },
    { key: 'อุบัติการณ์ท่อช่วยหายใจ', sub: '1.2', name: 'อุบัติการณ์ท่อช่วยหายใจเลื่อนหลุดจากการเฝ้าระวังไม่เหมาะสม', target: '0', acts: [act('ตรวจสอบตำแหน่งและการยึดตรึงท่อช่วยหายใจทุกเวร'), act('ประเมินภาวะสับสน และผูกยึดอย่างปลอดภัยตามแนวทาง'), act('ทบทวนทันทีเมื่อเกิดท่อเลื่อนหลุด', 'แกน RM')] },
    { key: 'อัตราการเกิดภาวะแทรกซ้อนจากการสารน้ำ', sub: '1.2', name: 'อัตราการเกิดภาวะแทรกซ้อนจากการให้สารน้ำ/ยา/เลือด (Phlebitis ต่อ 1,000 device day)', target: '< 2', acts: X(1) },
    { key: 'อัตรา Medication Error', sub: '1.2', name: 'อัตรา Medication Error ระดับ E ขึ้นไป', target: '0', acts: W('1.1-K05') },
    { key: 'อัตราการติดเชื้อ', sub: '1.2', name: 'อัตราการติดเชื้อในโรงพยาบาล (VAP / CAUTI / CLABSI)', target: 'VAP < 4 · CAUTI < 1.5 · CLABSI < 4', acts: [...X(3), ...X(4), ...X(5)] },
    { key: 'ร้อยละผู้ป่วยโรคสำคัญ', sub: '1.3', name: 'ร้อยละผู้ป่วยโรคสำคัญได้รับการดูแลตามเกณฑ์ Fast Track / Sepsis Bundle / EWS', target: '≥ 90%', acts: W('1.1-K03') },
    { key: 'ร้อยละผู้ป่วยได้รับ Discharge', sub: '1.4', name: 'ร้อยละผู้ป่วยได้รับ Discharge Planning ครบถ้วน', target: '≥ 90%', acts: [...W('3.3-K01'), ...W('3.3-K03')] },
  ],
  2: [
    { key: 'ร้อยละผู้ป่วยได้รับการประเมินความต้องการ', sub: '2.2', name: 'ร้อยละผู้ป่วยได้รับการประเมินความต้องการด้านสุขภาพแบบองค์รวม', target: '≥ 80%', acts: [act('ประเมินความต้องการด้านร่างกาย จิตใจ สังคม และจิตวิญญาณตั้งแต่แรกรับ'), act('วางแผนการพยาบาลร่วมกับผู้ป่วยและครอบครัว')] },
    { key: 'ระดับความพึงพอใจของผู้รับบริการ', sub: '2.3', name: 'ระดับความพึงพอใจของผู้รับบริการด้านการพยาบาล', target: '≥ 80%', acts: W('1.1-K06') },
    { key: 'ร้อยละผู้ป่วยต่างชาติ', sub: '2.4', name: 'ร้อยละผู้ป่วยต่างชาติได้รับการประเมินด้านภาษาและวัฒนธรรม', target: '≥ 80%', acts: [act('ประเมินภาษา ศาสนา อาหาร และความเชื่อของผู้ป่วยต่างชาติแรกรับ'), act('ใช้ล่าม / สื่อหลายภาษา และ Teach-back ในการให้ข้อมูล')] },
  ],
  3: [
    { key: 'ร้อยละผู้ป่วย NCD', sub: '3.2', name: 'ร้อยละผู้ป่วย NCD ได้รับ Health Coaching / Lifestyle Modification ก่อนจำหน่าย', target: '≥ 80%', acts: [act('ให้คำแนะนำปรับพฤติกรรมผู้ป่วยเบาหวาน ความดันโลหิตสูง ก่อนจำหน่าย'), act('ประเมินความเข้าใจด้วย Teach-back')] },
  ],
  4: [
    { key: 'ร้อยละบุคลากรผ่านการประเมิน Competency', sub: '4.1', name: 'ร้อยละบุคลากรผ่านการประเมิน Competency ตามเกณฑ์ (Core / Specific)', target: '≥ 80%', acts: [...W('4.1-K01'), ...W('4.1-K02')] },
    { key: 'ร้อยละการนิเทศ', sub: '4.3', name: 'ร้อยละการนิเทศทางการพยาบาลเป็นไปตามแผน', target: '≥ 90%', acts: [act('จัดทำแผนนิเทศทางคลินิกของหน่วยงาน', 'หัวหน้าหน่วยงาน', [10]), act('นิเทศทางคลินิกตามแผนและบันทึกผล', 'หัวหน้าหน่วยงาน / หัวหน้าเวร')] },
    { key: 'จำนวนผลงาน CQI', sub: '4.4', name: 'จำนวนผลงาน CQI / R2R / นวัตกรรมของหน่วยงานที่นำไปใช้จริง', target: '≥ 2 เรื่อง', acts: W('1.3-K03') },
    { key: 'Nursing Productivity', sub: '4.5', name: 'Nursing Productivity ของหน่วยงานอยู่ในเกณฑ์ 90–110%', target: '90–110%', acts: W('4.3-K01') },
    { key: 'คะแนนความสุข', sub: '4.6', name: 'คะแนนความสุขในการทำงาน (Happinometer) และความผูกพัน (Engagement Score)', target: 'ตามเกณฑ์ที่กำหนด', acts: [...W('4.3-K02'), ...W('4.3-K03')] },
  ],
  5: [
    { key: 'ร้อยละหน่วยงานผ่านการประเมินมาตรฐาน', sub: '5.1', name: 'หน่วยงานผ่านการประเมินมาตรฐานการพยาบาล', target: 'ผ่าน', acts: W('1.1-K01') },
    { key: 'ร้อยละเหตุการณ์ความเสี่ยง', sub: '5.2', name: 'ร้อยละเหตุการณ์ความเสี่ยงได้รับการทบทวนตามระยะเวลาที่กำหนด', target: '≥ 90%', acts: W('5.1-K02') },
    { key: 'ร้อยละหน่วยงานใช้ Dashboard', sub: '5.3', name: 'หน่วยงานใช้ Dashboard ในการติดตามตัวชี้วัด', target: 'ทุกเดือน', acts: [act('บันทึกข้อมูลตัวชี้วัดใน Nursing Dashboard ครบทุกเดือน', 'ผู้รับผิดชอบตัวชี้วัด'), act('ทบทวนผลตัวชี้วัดในการประชุมหน่วยงานทุกเดือน', 'หัวหน้าหน่วยงาน')] },
    { key: 'ร้อยละหน่วยงานผ่านเกณฑ์ Green', sub: '5.5', name: 'หน่วยงานผ่านเกณฑ์ Green Office / Green Hospital', target: 'ผ่าน', acts: [act('คัดแยกขยะตามประเภท'), act('ประหยัดพลังงาน ปิดไฟและเครื่องใช้ไฟฟ้าเมื่อไม่ใช้งาน')] },
    { key: '', sub: '5.4', name: 'จำนวนรายการเวชภัณฑ์/วัสดุที่พบ Dead stock หรือหมดอายุในหน่วยงาน', target: '0', acts: W('5.2-K09') },
  ],
};

/** แผนรายปี 2569: ตัวชี้วัดตั้งต้นระดับหอผู้ป่วย (รหัสตามแผน 2569) · ชื่อ/เป้าหมายระดับหอ และกิจกรรม · กลุ่มโรคยุทธศาสตร์ที่ 1 ให้หน่วยงานเลือกเพิ่มเอง */
type Pick = { name?: string; target?: string; acts?: UnitActivity[] };
const A = (...t: string[]) => t.map((x) => act(x));
const PICK_2569: Record<string, Pick> = {
  '2.1-K01': {}, '2.1-K02': {},
  '3.1-K07': {},
  '4.1-K02': { name: 'อัตราพยาบาลในหน่วยงานมีสมรรถนะหลัก (Core competency) ผ่านเกณฑ์', acts: W('4.1-K01') },
  '4.1-K03': { name: 'อัตราพยาบาลในหน่วยงานมีสมรรถนะเชิงวิชาชีพ (Nursing process, IV care) ผ่านเกณฑ์', acts: A('ประเมิน Functional competency: Nursing process และ IV care', 'สอนและนิเทศในหน่วยงานรายที่ยังไม่ผ่าน') },
  '4.1-K04': { name: 'อัตราพยาบาลในหน่วยงานมีสมรรถนะเฉพาะด้าน (Specific competency) ผ่านเกณฑ์', acts: W('4.1-K02') },
  '4.1-K05': { name: 'อัตราพยาบาลในหน่วยงานได้รับการพัฒนาศักยภาพ 10 วัน/คน/ปี', acts: [act('จัดทำแผนพัฒนารายบุคคล (IDP) และติดตามวันอบรม', 'หัวหน้าหน่วยงาน')] },
  '4.1-K08': { name: 'อัตราบุคลากรใหม่ของหน่วยงานได้รับการปฐมนิเทศ', acts: W('4.1-K03') },
  '4.1-K09': { name: 'อัตราบุคลากรใหม่ของหน่วยงานผ่านเกณฑ์ประเมินสมรรถนะ 3, 6, 9 เดือน', acts: [act('ประเมินสมรรถนะบุคลากรใหม่ 3, 6, 9 เดือน', 'หัวหน้าหน่วยงาน / Preceptor')] },
  '4.2-K07': { name: 'หน่วยงานมีผลงาน CQI / นวัตกรรม อย่างน้อย 1 เรื่อง', target: '≥ 1 เรื่อง', acts: W('1.3-K03') },
  '4.4-K01': { name: 'อัตราพยาบาลในหน่วยงานผ่านเกณฑ์ประเมินจริยธรรมและพฤติกรรมบริการระดับดีขึ้นไป', acts: W('5.2-K02') },
  '4.5-K01': { name: 'Nursing Productivity ของหน่วยงานอยู่ในเกณฑ์ 90–110', target: '90–110', acts: W('4.3-K01') },
  '4.5-K02': { name: 'หน่วยงานจัดอัตรากำลังตาม FTE ≥ 80% (ICU 100%)', target: 'ผ่าน', acts: [act('จัดเวรตามแผนอัตรากำลังและทบทวน FTE รายเดือน', 'หัวหน้าหน่วยงาน')] },
  '4.5-K05': { name: 'พยาบาลในหน่วยงานทำงานไม่เกิน 60 ชั่วโมงต่อสัปดาห์', target: '100%', acts: [act('ตรวจสอบชั่วโมงการทำงานจากตารางเวรทุกเดือน', 'หัวหน้าหน่วยงาน')] },
  '4.6-K02': { name: 'ร้อยละบุคลากรในหน่วยงานมีดัชนีความสุข (Happinometer) ≥ 70', acts: W('4.3-K02') },
  '4.6-K07': { name: 'อัตราบุคลากรในหน่วยงานได้รับการตรวจสุขภาพประจำปี', acts: [act('ติดตามให้บุคลากรตรวจสุขภาพประจำปี', 'หัวหน้าหน่วยงาน')] },
  '5.1-K02': { name: 'หน่วยงานผ่านเกณฑ์ประเมินคุณภาพการพยาบาลภายใน ระดับ 3 ขึ้นไป', target: 'ระดับ 3 ขึ้นไป', acts: W('1.1-K01') },
  '5.2-K01': { name: 'จำนวนรายการ Dead stock ในหน่วยงาน', acts: W('5.2-K09') },
  '5.2-K02': { name: 'จำนวนรายการเวชภัณฑ์ stock เกินค่า MAX', acts: A('ตรวจนับ stock และปรับค่า MAX/MIN ทุกเดือน') },
  '5.2-K03': { name: 'จำนวนอุปกรณ์ sterile สูญหาย / ชำรุด', acts: A('ตรวจนับอุปกรณ์ sterile ส่ง-รับคืน CSSD ทุกครั้ง') },
  '5.2-K04': { name: 'จำนวนอุปกรณ์ re-sterile ในหน่วยงาน', acts: A('หมุนเวียนใช้อุปกรณ์ตามวันหมดอายุ (FIFO)') },
  '5.2-K05': { name: 'เครื่องมือในหน่วยงานได้รับการ calibrate / maintenance ตามแผน', acts: [act('ส่งเครื่องมือ calibrate / maintenance ตามแผน', 'ผู้รับผิดชอบเครื่องมือ')] },
  '5.4-K02': { name: 'หน่วยงานมีการสำรองข้อมูลจำเป็น', target: 'ผ่าน', acts: [act('สำรองข้อมูลจำเป็นของหน่วยงานตามแนวทาง IM', 'ผู้รับผิดชอบ IM')] },
  '5.5-K01': { name: 'หน่วยงานมีการทบทวน 12 กิจกรรม', target: 'ครบ', acts: [act('ทบทวน 12 กิจกรรมทบทวนคุณภาพในการประชุมหน่วยงาน', 'หัวหน้าหน่วยงาน')] },
  '5.6-K01': { acts: A('ใช้กระบวนการพยาบาลครบทุกขั้นตอนในการดูแลผู้ป่วย') },
  '5.6-K02': { acts: W('1.3-K01') },
  '5.7-K01': { name: 'อัตราการติดเชื้อในโรงพยาบาล (VAP / CAUTI / CLABSI) ของหน่วยงาน', acts: [...X(3), ...X(4), ...X(5)] },
  '5.7-K02': { acts: W('1.1-K04') },
  '5.7-K03': { target: '< 2 ต่อ 1,000 วันนอน', acts: X(0) },
  '5.7-K04': { acts: X(2) },
  '5.7-K05': { acts: [act('ตรวจสอบตำแหน่งและการยึดตรึงท่อช่วยหายใจทุกเวร'), act('ประเมินภาวะสับสน และผูกยึดอย่างปลอดภัยตามแนวทาง'), act('ทบทวนทันทีเมื่อเกิดท่อเลื่อนหลุด', 'แกน RM')] },
  '5.7-K06': { acts: W('1.1-K05') },
  '5.7-K07': { acts: X(1) },
};
const clone = (a: UnitActivity[]) => a.map((x) => ({ ...x, months: [...x.months] }));
/** แปลงตัวชี้วัดแผนเป็นตัวชี้วัดหน่วยงาน (ใช้ทั้งร่าง และเพิ่มทั้งกลุ่ม) */
export function unitKpiFromPlan(k: PlanKpi, period: string, fyIndex = 0): UnitKpi {
  // รหัสตัวชี้วัดแต่ละฉบับเป็นคนละชุด: แผน 2569 ใช้ PICK_2569 · ฉบับ 2570–2574 ใช้ WARD_KPI / WARD_ACTIVITIES
  const annual = period === '2569';
  const p: Pick = (annual && k.code && PICK_2569[k.code]) || (!annual && k.code && WARD_KPI[k.code]) || {};
  return {
    name: p.name ?? k.name, planCode: k.code ?? null, results: ['', '', ''],
    target: p.target ?? (k.targets?.[fyIndex] || k.target),
    activities: clone(p.acts ?? (k.acts ? k.acts.map((t) => act(t)) : (!annual && WARD_ACTIVITIES[k.code ?? '']) || [])),
  };
}
function draftUnitPlan2569(plan: PlanDoc, fiscalYear: number): UnitPlan {
  // PICK_2569 ใช้กับแผนรายปี 2569 เท่านั้น (รหัสตัวชี้วัดคนละชุดกับฉบับ 2570–2574)
  return { fiscalYear, sections: plan.strategies.map((s) => sectionFromPlan(s, s.subs.flatMap((u) => u.kpis.filter((k) => k.code && PICK_2569[k.code]).map((k) => unitKpiFromPlan(k, '2569'))), plan.period)) };
}

/** เลือกวิธีร่างตามฉบับแผน: 2567–2571 ใช้ตารางจับคู่ด้านบน · ฉบับอื่นใช้รหัสตัวชี้วัด */
export function draftUnitPlanFrom(plan: PlanDoc, fiscalYear: number): UnitPlan {
  if (plan.period === '2569') return draftUnitPlan2569(plan, fiscalYear);
  if (!plan.period.startsWith('2567')) return draftUnitPlan(plan, fiscalYear);
  const sections: UnitSection[] = plan.strategies.map((s) => {
    const count: Record<string, number> = {};
    const kpis: UnitKpi[] = (OLD_2567[s.no] ?? []).map((m) => {
      count[m.sub] = (count[m.sub] ?? 0) + 1;
      return { name: m.name, planCode: `${m.sub}-K${String(count[m.sub]).padStart(2, '0')}`, results: ['', '', ''], target: m.target, activities: (m.acts as UnitActivity[]).map((a) => ({ ...a, months: [...a.months] })) };
    });
    return sectionFromPlan(s, kpis, plan.period);
  }).filter((s) => s.kpis.length);
  return { fiscalYear, sections };
}
/** ฉบับแผนยุทธศาสตร์ที่ใช้กับปีงบ: 2569 = แผนรายปี 2569 · ก่อนนั้น = ฉบับ 2567–2571 · 2570 ขึ้นไป = ฉบับ 2570–2574 */
export const planKeyFor = (fiscalYear: number) => (fiscalYear < 2569 ? 'plan_2567' : fiscalYear === 2569 ? 'plan_2569' : 'plan');

/** ยุทธศาสตร์จากแผนเป็นส่วนของแผนหน่วยงาน · แผนรายปี 2569: กลยุทธ์เป็นข้อความเดียว และกลุ่มโรค/วัตถุประสงค์เป็น groups */
export function sectionFromPlan(s: PlanDoc['strategies'][number], kpis: UnitKpi[], period: string): UnitSection {
  const base = { strategyNo: s.no, strategyName: `${s.name}${s.nurseTitle ? ` · ${s.nurseTitle}` : ''}`, goal: s.nurseGoal || s.hospGoal, kpis };
  return period === '2569'
    ? { ...base, strategy: s.hospGoal, groups: s.subs.map((u) => ({ code: u.code, name: u.name })) }
    : { ...base, strategy: s.subs.map((u) => `${u.code} ${u.name}`).join('\n') };
}
