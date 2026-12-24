// แผนปฏิบัติการของหน่วยงาน (ตาราง unit_action_plans) อ้างอิงแผนยุทธศาสตร์กลุ่มภารกิจด้านการพยาบาล
import type { PlanDoc } from '@/lib/planSeed';

/** เดือนตามปีงบประมาณ ต.ค.–ก.ย. (ค่าเป็นเลขเดือนจริง) */
export const FY_MONTHS = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export const MONTH_TH: Record<number, string> = { 10: 'ต.ค.', 11: 'พ.ย.', 12: 'ธ.ค.', 1: 'ม.ค.', 2: 'ก.พ.', 3: 'มี.ค.', 4: 'เม.ย.', 5: 'พ.ค.', 6: 'มิ.ย.', 7: 'ก.ค.', 8: 'ส.ค.', 9: 'ก.ย.' };
const ALL = [...FY_MONTHS];

export type UnitActivity = { text: string; months: number[]; owner: string };
/** results = ผลลัพธ์ย้อนหลัง 3 ปี (เก่า → ใหม่) */
/** sub = รหัสกลยุทธ์ (เช่น 1.1) ใช้จัดกลุ่ม · ถ้าไม่ระบุใช้จาก planCode */
export type UnitKpi = { name: string; planCode: string | null; sub?: string | null; results: [string, string, string]; target: string; activities: UnitActivity[] };
export type UnitSection = { strategyNo: number; strategyName: string; strategy: string; goal: string; kpis: UnitKpi[] };
export type UnitPlan = { fiscalYear: number; sections: UnitSection[] };

const str = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
/** ตรวจรูปแบบข้อมูลก่อนบันทึก */
export function validUnitPlan(v: unknown): v is UnitPlan {
  if (!v || typeof v !== 'object') return false;
  const p = v as UnitPlan;
  if (!Number.isInteger(p.fiscalYear) || p.fiscalYear < 2560 || p.fiscalYear > 2600 || !Array.isArray(p.sections) || p.sections.length > 10) return false;
  return p.sections.every((s) => s && Number.isInteger(s.strategyNo) && str(s.strategyName, 300) && str(s.strategy, 2000) && str(s.goal, 2000)
    && Array.isArray(s.kpis) && s.kpis.length <= 60 && s.kpis.every((k) => k && str(k.name, 500) && (k.planCode === null || str(k.planCode, 20)) && (k.sub === undefined || k.sub === null || str(k.sub, 20)) && str(k.target, 100)
      && Array.isArray(k.results) && k.results.length === 3 && k.results.every((r) => str(r, 50))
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
  '5.2-K02': [act('ควบคุมกำกับให้ปฏิบัติตามจรรยาบรรณวิชาชีพและคุ้มครองข้อมูลผู้ป่วย'), act('ทบทวนข้อร้องเรียนพฤติกรรมบริการทุกเรื่อง', 'หัวหน้าหน่วยงาน')],
  '5.2-K03': [act('บันทึกการเบิกจ่ายเวชภัณฑ์มิใช่ยาแบบ Real time', 'ผู้รับผิดชอบพัสดุ'), act('กำหนดค่า Max-Min และตรวจสอบ Dead stock / Expire ทุกสัปดาห์', 'ผู้รับผิดชอบพัสดุ'), act('ตรวจสอบอุปกรณ์การแพทย์ทุกวัน ไม่ให้สูญหาย', 'ทุกคนในหน่วยงาน')],
};

/** ชื่อและเป้าหมายระดับหอผู้ป่วยของตัวชี้วัดกลุ่มการที่วัดเป็น "ร้อยละหน่วยงาน" (ระดับหอวัดว่าหน่วยงานตัวเองผ่านหรือไม่) */
export const WARD_KPI: Record<string, { name: string; target?: string }> = {
  '1.1-K01': { name: 'หน่วยงานผ่านเกณฑ์มาตรฐานและระบบบริหารคุณภาพบริการพยาบาล (WP/QA, Audit Chart)', target: 'ผ่าน' },
  '1.1-K02': { name: 'ร้อยละตัวชี้วัดคุณภาพการพยาบาลของหน่วยงานที่บรรลุเป้าหมาย' },
  '1.3-K03': { name: 'จำนวนผลงาน CQI / นวัตกรรมของหน่วยงานที่นำไปใช้จริง', target: '≥ 2 เรื่อง' },
  '2.1-K01': { name: 'หน่วยงานมีระบบรองรับผู้รับบริการต่างชาติครบตามมาตรฐาน', target: 'ผ่าน' },
  '4.1-K02': { name: 'ร้อยละพยาบาลในหน่วยงานที่ผ่านเกณฑ์สมรรถนะเฉพาะทาง (Specific competency)' },
  '4.2-K01': { name: 'หัวหน้าหน่วยงานผ่านเกณฑ์สมรรถนะด้านการบริหาร', target: 'ผ่าน' },
  '4.3-K01': { name: 'Nursing Productivity ของหน่วยงานเฉลี่ยอยู่ในช่วง 90–110%', target: '90–110%' },
  '5.1-K01': { name: 'หน่วยงานผ่านเกณฑ์กำกับดูแลวิชาชีพ (Nursing Governance)', target: 'ผ่าน' },
  '5.2-K03': { name: 'จำนวนรายการเวชภัณฑ์/วัสดุที่พบ Dead stock หรือหมดอายุในหน่วยงาน', target: '0' },
};

/** ตัวชี้วัดเฉพาะหอผู้ป่วยที่ไม่มีในแผนกลุ่มการ (อยู่ภายใต้ยุทธศาสตร์ 1) */
const WARD_EXTRA: UnitKpi[] = [
  { name: 'อัตราการเกิดแผลกดทับระดับ 2–4 (ต่อ 1,000 วันนอน)', planCode: null, sub: '1.1', results: ['', '', ''], target: '< 2', activities: [act('ประเมิน Braden scale เพื่อค้นหากลุ่มเสี่ยงทุกราย'), act('Quick round เฝ้าระวังกลุ่มเสี่ยง และพลิกตะแคงตัวทุก 2 ชม.'), act('ทบทวนทันทีเมื่อพบแผลกดทับ')] },
  { name: 'อัตราการเกิด Phlebitis (ต่อ 1,000 device day)', planCode: null, sub: '1.1', results: ['', '', ''], target: '< 2', activities: [act('Quick round เฝ้าระวังตำแหน่งให้สารน้ำเวรละ 2 ครั้ง'), act('บันทึกการเฝ้าระวังลงระบบ IV care ทุกเวร'), act('ทบทวนทันทีเมื่อเกิดภาวะแทรกซ้อน')] },
  { name: 'อุบัติการณ์พลัดตกหกล้ม', planCode: null, sub: '1.1', results: ['', '', ''], target: '0', activities: [act('ประเมินความเสี่ยง Fall ผู้ป่วยรับใหม่ทุกรายและประเมินซ้ำทุกเวรบ่าย'), act('ติดป้ายเสี่ยงพลัดตกตามระดับความเสี่ยง')] },
  { name: 'อัตราการเกิด VAP (ต่อ 1,000 ventilator day)', planCode: null, sub: '1.1', results: ['', '', ''], target: '< 4', activities: [act('ดูแลความสะอาดช่องปากผู้ป่วยใส่ท่อช่วยหายใจอย่างถูกวิธี', 'แกน IC'), act('ตรวจสอบ circuit ไม่ให้มีน้ำขังโดยใช้ Quick round')] },
  { name: 'อัตราการเกิด CAUTI (ต่อ 1,000 catheter day)', planCode: null, sub: '1.1', results: ['', '', ''], target: '< 1.5', activities: [act('Quick round ทบทวนความจำเป็นในการคาสายสวนปัสสาวะทุกวัน'), act('ทำความสะอาดอวัยวะสืบพันธุ์อย่างน้อยวันละ 2 ครั้ง', 'ผู้ช่วยเหลือคนไข้')] },
  { name: 'อัตราการติดเชื้อจากสายสวนหลอดเลือดส่วนกลาง CLABSI (ต่อ 1,000 catheter day)', planCode: null, sub: '1.1', results: ['', '', ''], target: '< 4', activities: [act('ใช้ Tegaderm with CHG ในผู้ป่วยใส่ C-line'), act('ใช้ Full PPE ทุกครั้งในการใส่ C-line', 'แพทย์และพยาบาล')] },
];

/** สร้างร่างแผนปฏิบัติการของหอผู้ป่วยจากแผนยุทธศาสตร์กลุ่มการ (เฉพาะตัวชี้วัดที่หอผู้ป่วยมีส่วนร่วม) */
export function draftUnitPlan(plan: PlanDoc, fiscalYear: number): UnitPlan {
  const start = Number((plan.period.match(/\d{4}/) ?? [])[0]) || fiscalYear;
  const idx = Math.max(0, fiscalYear - start);
  const sections: UnitSection[] = plan.strategies.map((s) => {
    const kpis: UnitKpi[] = s.subs.flatMap((u) => u.kpis.filter((k) => k.code && WARD_ACTIVITIES[k.code]).map((k) => ({
      name: WARD_KPI[k.code!]?.name ?? k.name, planCode: k.code!, results: ['', '', ''] as [string, string, string],
      target: WARD_KPI[k.code!]?.target ?? (k.targets?.[idx] || k.target), activities: WARD_ACTIVITIES[k.code!].map((a) => ({ ...a, months: [...a.months] })),
    })));
    if (s.no === 1) kpis.push(...WARD_EXTRA.map((k) => ({ ...k, activities: k.activities.map((a) => ({ ...a, months: [...a.months] })) })));
    return { strategyNo: s.no, strategyName: `${s.name}${s.nurseTitle ? ` · ${s.nurseTitle}` : ''}`, strategy: s.subs.map((u) => `${u.code} ${u.name}`).join('\n'), goal: s.nurseGoal || s.hospGoal, kpis };
  }).filter((s) => s.kpis.length);
  return { fiscalYear, sections };
}

/** รหัสกลยุทธ์ของตัวชี้วัด: sub ที่กำหนด หรือส่วนหน้าของ planCode (1.1-K01 → 1.1) */
export const subOf = (k: UnitKpi) => k.sub || (k.planCode ? k.planCode.split('-')[0] : '') || '';
/** รายการกลยุทธ์จากข้อความกลยุทธ์ของยุทธศาสตร์ (บรรทัดละ "รหัส ชื่อ") */
export const subsOf = (s: UnitSection) => s.strategy.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/^(\d+\.\d+)\s+(.*)$/); return m ? { code: m[1], name: m[2] } : { code: '', name: l }; });
/** จัดกลุ่มตัวชี้วัดตามกลยุทธ์ (คงลำดับกลยุทธ์ตามข้อความ และลำดับตัวชี้วัดเดิม) · index = ตำแหน่งใน kpis */
export function groupBySub(s: UnitSection) {
  const subs = subsOf(s).filter((x) => x.code);
  const groups = subs.map((u) => ({ code: u.code, name: u.name, items: [] as { k: UnitKpi; index: number }[] }));
  const other = { code: '', name: 'ตัวชี้วัดอื่นของหน่วยงาน', items: [] as { k: UnitKpi; index: number }[] };
  s.kpis.forEach((k, index) => (groups.find((g) => g.code === subOf(k)) ?? other).items.push({ k, index }));
  return [...groups, other].filter((g) => g.items.length);
}
