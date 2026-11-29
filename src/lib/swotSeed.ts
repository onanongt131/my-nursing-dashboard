// SWOT / TOWS ของกลุ่มภารกิจด้านการพยาบาล (ข้อมูลตั้งต้นจากเอกสาร SWOT Analysis / TOWS Matrix)
// ปรับก่อนนำเข้า: ประเด็นยุทธศาสตร์ 5 ประเด็นจับคู่ 1:1 กับยุทธศาสตร์ 1–5 และใช้ชื่อยุทธศาสตร์ตามแผนโรงพยาบาล 2570–2574

export type SwotKind = 'S' | 'W' | 'O' | 'T';
export type Quadrant = 'SO' | 'ST' | 'WO' | 'WT';
export type Evidence = { kpis?: number[]; workforce?: ('wisn' | 'skillmix')[] };
export type SwotItem = { code: string; kind: SwotKind; text: string; note?: string; evidence?: Evidence };
export type TowsItem = { code: string; quadrant: Quadrant; title: string; detail: string; factors: string[]; strategies: string[] };
export type StrategicIssue = { no: number; title: string; detail: string; strategy: string };
export type SwotDoc = { title: string; period: string; intro: string; draftNote: string; items: SwotItem[]; tows: TowsItem[]; issues: StrategicIssue[]; recommendation: string };

/** ยุทธศาสตร์ตามแผนยุทธศาสตร์ 5 ปี โรงพยาบาลวชิระภูเก็ต (2570–2574) */
export const PLAN_STRATEGIES: Record<string, string> = {
  '1': 'Service Excellence',
  '2': 'Medical and Wellness Tourism Model',
  '3': 'PP&P Excellence',
  '4': 'Personnel Excellence',
  '5': 'Governance Excellence',
};

export const SWOT_SEED: SwotDoc = {
  title: 'SWOT Analysis / TOWS Matrix กลุ่มภารกิจด้านการพยาบาล',
  period: '2570–2574',
  intro: 'การวิเคราะห์สภาพแวดล้อมเชิงกลยุทธ์ของกลุ่มภารกิจด้านการพยาบาล ดำเนินการโดยพิจารณาข้อมูลผลการดำเนินงานย้อนหลัง ตัวชี้วัดคุณภาพและความปลอดภัย ความเสี่ยง อัตรากำลังและสมรรถนะบุคลากร ความต้องการของผู้รับบริการและผู้มีส่วนได้ส่วนเสีย ตลอดจนการเปลี่ยนแปลงด้านนโยบาย สังคม เทคโนโลยี และบริบทของจังหวัดภูเก็ต เพื่อนำมาระบุจุดแข็ง จุดอ่อน โอกาส และภัยคุกคามที่มีผลต่อการบรรลุวิสัยทัศน์และยุทธศาสตร์ขององค์กรพยาบาล',
  draftNote: 'ประเด็น W และบางประเด็นของ O/T เป็น "ร่างสำหรับทบทวนเชิงยุทธศาสตร์" จาก Gap/Strategic Challenges ใน SAR ควรตรวจสอบกับข้อมูลจริงขององค์กรก่อนประกาศเป็น SWOT ฉบับอนุมัติ',
  items: [
    { code: 'S1', kind: 'S', text: 'มีภาวะผู้นำและโครงสร้างการบริหารทางการพยาบาลที่ชัดเจน สามารถถ่ายทอดนโยบายและยุทธศาสตร์สู่ระดับกลุ่มงานและหน่วยบริการได้' },
    { code: 'S2', kind: 'S', text: 'เป็นองค์กรพยาบาลในโรงพยาบาลศูนย์ที่ให้บริการผู้ป่วยระดับตติยภูมิ ผู้ป่วยวิกฤต ผู้ป่วยโรคซับซ้อน และบริการเฉพาะทางหลายสาขา ทำให้มีประสบการณ์และองค์ความรู้ด้านการพยาบาลที่หลากหลาย' },
    { code: 'S3', kind: 'S', text: 'มีพยาบาลที่มีประสบการณ์และความเชี่ยวชาญเฉพาะทาง สามารถเป็นแกนนำด้าน Clinical Excellence, Preceptor, Coaching และการพัฒนาสมรรถนะบุคลากรได้' },
    { code: 'S4', kind: 'S', text: 'มีระบบบริหารคุณภาพและความปลอดภัยที่เชื่อมโยงกับ PCT, RM, IC ระบบยา และทีมสหสาขาวิชาชีพ สนับสนุน Clinical Governance และ Patient Safety', evidence: { kpis: [18, 21, 20, 23] } },
    { code: 'S5', kind: 'S', text: 'มีการใช้เครื่องมือและข้อมูลด้านคุณภาพ เช่น Nursing Sensitive Indicators, Risk Register, RCA, CNPG, NEWS/EWS และการนิเทศทางการพยาบาลในการพัฒนาคุณภาพ', evidence: { kpis: [157, 158, 159, 160] } },
    { code: 'S6', kind: 'S', text: 'มีโครงสร้างเครือข่าย Service Plan และการทำงานร่วมกับหน่วยงานภายในและภายนอก เอื้อต่อการพัฒนาระบบส่งต่อและ Seamless Care', evidence: { kpis: [161] } },
    { code: 'S7', kind: 'S', text: 'มีการพัฒนาระบบสารสนเทศและแนวทาง Digital Nursing/Nursing Dashboard เพื่อสนับสนุน Management by Fact และการตัดสินใจของผู้บริหาร', evidence: { kpis: [4] } },
    { code: 'S8', kind: 'S', text: 'มีการส่งเสริม CQI, R2R, Research, Innovation, EBP และ CoP ซึ่งเป็นฐานสำคัญของการพัฒนาองค์กรแห่งการเรียนรู้' },
    { code: 'S9', kind: 'S', text: 'มีบริบทการบริการที่หลากหลายทั้งผู้รับบริการชาวไทยและต่างชาติ เป็นฐานสำคัญในการพัฒนาสมรรถนะ Multicultural Nursing และบริการระดับนานาชาติ' },
    { code: 'W1', kind: 'W', text: 'ความเพียงพอและการกระจายอัตรากำลังในบางหน่วยงานอาจยังไม่สมดุลกับ Workload, PCS และความซับซ้อนของผู้ป่วย ส่งผลให้ Productivity แตกต่างกันระหว่างหน่วยงาน', evidence: { workforce: ['wisn'], kpis: [144, 164] } },
    { code: 'W2', kind: 'W', text: 'Skill Mix และ Specific Competency ในบางบริการเฉพาะทางอาจยังไม่เพียงพอต่อการขยายบริการและความซับซ้อนของผู้ป่วยในอนาคต', evidence: { workforce: ['skillmix'], kpis: [7, 8, 9] } },
    { code: 'W3', kind: 'W', text: 'ระบบ Succession Plan และการเตรียมบุคลากรทดแทนตำแหน่งสำคัญจำเป็นต้องพัฒนาให้ครอบคลุมและเชื่อมโยงกับ Career Path มากขึ้น' },
    { code: 'W4', kind: 'W', text: 'ระบบข้อมูลทางการพยาบาลบางส่วนยังอยู่หลายแหล่ง การเชื่อมโยงข้อมูลเพื่อวิเคราะห์แบบ Real-time และใช้เป็น Single Source of Truth ยังมีโอกาสพัฒนา' },
    { code: 'W5', kind: 'W', text: 'การใช้ CNPG, NEWS/EWS กระบวนการพยาบาล และมาตรฐานการบันทึกทางการพยาบาลอาจมีความแตกต่างระหว่างหน่วยงาน จำเป็นต้องยกระดับ Standardization และ Compliance', evidence: { kpis: [157, 165] } },
    { code: 'W6', kind: 'W', text: 'การนำผลงานวิจัย นวัตกรรม และ EBP ไปขยายผลในระดับองค์กรยังมีโอกาสพัฒนา โดยเฉพาะการแสดงผลลัพธ์และผลกระทบต่อ Strategic KPI' },
    { code: 'W7', kind: 'W', text: 'สมรรถนะด้านภาษา การสื่อสารข้ามวัฒนธรรม และการดูแลผู้รับบริการต่างชาติของบุคลากรยังต้องได้รับการพัฒนาให้ครอบคลุมหน่วยบริการเป้าหมาย' },
    { code: 'W8', kind: 'W', text: 'ภาระงานและสภาพแวดล้อมการทำงานอาจส่งผลต่อความพึงพอใจ ความผูกพัน ภาวะเหนื่อยล้า และการธำรงรักษาบุคลากร หากไม่มีระบบ Workforce Well-being ที่เข้มแข็ง', evidence: { kpis: [10, 11, 12, 147] } },
    { code: 'O1', kind: 'O', text: 'นโยบายกระทรวงสาธารณสุขและโรงพยาบาลสนับสนุน Service Excellence, Smart Hospital, Digital Health และการพัฒนาศูนย์ความเชี่ยวชาญเฉพาะทาง' },
    { code: 'O2', kind: 'O', text: 'จังหวัดภูเก็ตเป็นเมืองท่องเที่ยวระดับนานาชาติ เปิดโอกาสพัฒนาบริการพยาบาลด้าน Medical & Wellness Tourism และมาตรฐานบริการระดับสากล' },
    { code: 'O3', kind: 'O', text: 'ความก้าวหน้าของ Digital Technology, Data Analytics, Telemedicine และ Tele-nursing สามารถนำมาเพิ่มประสิทธิภาพบริการ ลดภาระงาน และเพิ่มความต่อเนื่องในการดูแล' },
    { code: 'O4', kind: 'O', text: 'เครือข่าย Service Plan เขตสุขภาพที่ 11 และความร่วมมือกับทีมสหวิชาชีพเอื้อต่อการพัฒนาระบบส่งต่อ การดูแลโรคซับซ้อน และการแลกเปลี่ยนองค์ความรู้' },
    { code: 'O5', kind: 'O', text: 'แนวโน้มการให้ความสำคัญกับ Patient Safety, Evidence-based Practice, Patient Experience และ Value-based Healthcare สนับสนุนการพัฒนาบทบาทวิชาชีพพยาบาล' },
    { code: 'O6', kind: 'O', text: 'สังคมผู้สูงอายุและผู้ป่วย NCDs ที่เพิ่มขึ้น แม้เป็นความท้าทาย แต่เป็นโอกาสในการพัฒนารูปแบบ Nursing Care, Health Literacy, Self-management และ Continuity of Care ใหม่ ๆ' },
    { code: 'O7', kind: 'O', text: 'ความร่วมมือกับสถาบันการศึกษาและเครือข่ายวิชาชีพสามารถสนับสนุนการพัฒนาพยาบาลเฉพาะทาง งานวิจัย นวัตกรรม และองค์ความรู้ใหม่' },
    { code: 'T1', kind: 'T', text: 'จำนวนผู้ป่วยสูงอายุ ผู้ป่วย NCDs ผู้ป่วยวิกฤต และผู้ป่วยที่มี Multiple Morbidities มีแนวโน้มเพิ่มขึ้น ทำให้ความซับซ้อนและภาระการพยาบาลสูงขึ้น' },
    { code: 'T2', kind: 'T', text: 'ความต้องการพยาบาลที่มีทักษะสูงเพิ่มขึ้น ขณะที่กำลังคนทางการพยาบาลมีข้อจำกัดและมีการแข่งขันด้านการสรรหาและธำรงรักษาบุคลากร' },
    { code: 'T3', kind: 'T', text: 'จังหวัดภูเก็ตมีประชากรแฝง นักท่องเที่ยว และผู้รับบริการต่างชาติสูง ทำให้ปริมาณและรูปแบบความต้องการบริการผันผวนและคาดการณ์ได้ยาก' },
    { code: 'T4', kind: 'T', text: 'ความแตกต่างด้านภาษา วัฒนธรรม ศาสนา และความคาดหวังของผู้รับบริการต่างชาติ เพิ่มความเสี่ยงด้านการสื่อสาร สิทธิผู้ป่วย และ Patient Experience' },
    { code: 'T5', kind: 'T', text: 'การเกิดโรคอุบัติใหม่ ภัยพิบัติ เหตุการณ์ฉุกเฉิน และปัญหาสิ่งแวดล้อมสามารถเพิ่มความต้องการบริการอย่างรวดเร็ว' },
    { code: 'T6', kind: 'T', text: 'เทคโนโลยีทางการแพทย์และ Digital Health เปลี่ยนแปลงรวดเร็ว ทำให้ต้องพัฒนาสมรรถนะบุคลากรและระบบข้อมูลอย่างต่อเนื่อง' },
    { code: 'T7', kind: 'T', text: 'ความคาดหวังของประชาชนต่อคุณภาพ ความปลอดภัย ความรวดเร็ว และบริการระดับสากลสูงขึ้น รวมถึงความเสี่ยงด้านข้อร้องเรียนและภาพลักษณ์องค์กร' },
    { code: 'T8', kind: 'T', text: 'ข้อจำกัดด้านงบประมาณและต้นทุนเทคโนโลยี/เครื่องมือเฉพาะทางอาจส่งผลต่อความสามารถในการพัฒนาบริการพร้อมกันหลายด้าน' },
  ],
  tows: [
    { code: 'SO1', quadrant: 'SO', title: 'พัฒนา Nursing Clinical Excellence/Center of Excellence', detail: 'ใช้ความเชี่ยวชาญของบุคลากรและศักยภาพโรงพยาบาลศูนย์ ร่วมกับนโยบาย Service Excellence และเครือข่าย Service Plan พัฒนาระบบการพยาบาลเฉพาะทางสำหรับโรคสำคัญและผู้ป่วยซับซ้อน', factors: ['S2', 'S3', 'O1', 'O4'], strategies: ['1'] },
    { code: 'SO2', quadrant: 'SO', title: 'พัฒนา International & Multicultural Nursing Excellence', detail: 'ใช้ประสบการณ์ในการดูแลผู้ป่วยหลากหลายและบริบทเมืองท่องเที่ยว ร่วมกับโอกาส Medical & Wellness Tourism เพื่อพัฒนามาตรฐานการพยาบาลผู้รับบริการต่างชาติ Patient Experience และ Multicultural Care', factors: ['S2', 'S9', 'O2'], strategies: ['2'] },
    { code: 'SO3', quadrant: 'SO', title: 'ขับเคลื่อน Smart Nursing & Data-driven Organization', detail: 'ใช้ฐาน Nursing Dashboard ระบบคุณภาพและข้อมูล ร่วมกับ Digital Health/Data Analytics/Tele-nursing พัฒนาระบบติดตามคุณภาพ กำลังคน และ Early Warning แบบทันเวลา', factors: ['S4', 'S5', 'S7', 'O1', 'O3'], strategies: ['5'] },
    { code: 'SO4', quadrant: 'SO', title: 'พัฒนา Nursing Innovation & Learning Organization', detail: 'ใช้ระบบ CQI/R2R/Research/EBP/CoP ร่วมกับเครือข่ายวิชาการและสถาบันการศึกษา เพื่อสร้างและขยาย Best Practice ทางการพยาบาล', factors: ['S8', 'O5', 'O7'], strategies: ['5'] },
    { code: 'SO5', quadrant: 'SO', title: 'พัฒนา Seamless & Population-based Nursing Care', detail: 'ใช้เครือข่าย Service Plan และ Clinical Governance ร่วมกับโอกาสจากการพัฒนา Health Literacy และ Continuity of Care เพื่อดูแลผู้สูงอายุ NCDs และกลุ่มเสี่ยงตั้งแต่โรงพยาบาลถึงชุมชน', factors: ['S4', 'S6', 'O4', 'O6'], strategies: ['3'] },
    { code: 'ST1', quadrant: 'ST', title: 'เสริมระบบ High Reliability Nursing & Proactive Patient Safety', detail: 'ใช้ Clinical Governance, Risk Management, CNPG และ NEWS/EWS รับมือความซับซ้อนของผู้ป่วยและเหตุการณ์ไม่พึงประสงค์', factors: ['S4', 'S5', 'T1', 'T5', 'T7'], strategies: ['1'] },
    { code: 'ST2', quadrant: 'ST', title: 'พัฒนาระบบ Flexible Workforce & Skill Mix Management', detail: 'ใช้ศักยภาพทีมบริหารและบุคลากรผู้เชี่ยวชาญ เพื่อจัดอัตรากำลังตาม Workload/PCS/Skill Mix รองรับความผันผวนของผู้รับบริการและข้อจำกัดกำลังคน', factors: ['S1', 'S3', 'T2', 'T3'], strategies: ['4'] },
    { code: 'ST3', quadrant: 'ST', title: 'พัฒนาระบบ Multilingual/Multicultural Safety', detail: 'ใช้ประสบการณ์ด้านบริการผู้ป่วยต่างชาติและระบบคุณภาพ ลดความเสี่ยงด้านภาษา วัฒนธรรม สิทธิ และข้อร้องเรียน', factors: ['S4', 'S9', 'T3', 'T4', 'T7'], strategies: ['2'] },
    { code: 'ST4', quadrant: 'ST', title: 'พัฒนาระบบ Nursing Emergency & Business Continuity', detail: 'ใช้โครงสร้างบริหาร เครือข่าย และ Clinical Governance เพื่อรองรับโรคอุบัติใหม่ ภัยพิบัติ และ Surge Capacity', factors: ['S1', 'S4', 'S6', 'T3', 'T5'], strategies: ['5'] },
    { code: 'ST5', quadrant: 'ST', title: 'ใช้ Evidence/Data ลดความผันผวนและเพิ่มประสิทธิภาพทรัพยากร', detail: 'ใช้ Nursing Dashboard และข้อมูลคุณภาพ คาดการณ์ Workload, Risk และ Resource Requirement เพื่อรับมือข้อจำกัดด้านกำลังคนและงบประมาณ', factors: ['S5', 'S7', 'T2', 'T8'], strategies: ['5'] },
    { code: 'WO1', quadrant: 'WO', title: 'พัฒนา Integrated Nursing Data Platform', detail: 'ใช้โอกาสด้าน Digital Health/Data Analytics แก้ปัญหาข้อมูลหลายแหล่งและการติดตามที่ไม่ Real-time โดยพัฒนา Nursing Dashboard และฐานข้อมูลมาตรฐานร่วมกัน', factors: ['O1', 'O3', 'W4'], strategies: ['5'] },
    { code: 'WO2', quadrant: 'WO', title: 'พัฒนา Strategic Workforce & Competency Development', detail: 'ใช้เครือข่าย Service Plan และสถาบันการศึกษา พัฒนา Specific Competency, Nurse Specialist, Preceptor และ Succession Plan เพื่อแก้ Gap ด้าน Skill Mix และกำลังคน', factors: ['O4', 'O7', 'W1', 'W2', 'W3'], strategies: ['4'] },
    { code: 'WO3', quadrant: 'WO', title: 'พัฒนา International Nursing Competency', detail: 'ใช้ทิศทาง Medical & Wellness Tourism เป็นแรงขับในการพัฒนาภาษา Multicultural Care และ International Patient Experience', factors: ['O2', 'W7'], strategies: ['2'] },
    { code: 'WO4', quadrant: 'WO', title: 'ยกระดับ EBP/Innovation Translation', detail: 'ใช้โอกาสด้าน Research Network และ Digital Knowledge Platform เพื่อเพิ่มการนำผลงานวิจัยและนวัตกรรมไปใช้และขยายผลในงานประจำ', factors: ['O3', 'O5', 'O7', 'W6'], strategies: ['5'] },
    { code: 'WO5', quadrant: 'WO', title: 'พัฒนา Standardized Nursing Practice', detail: 'ใช้นโยบาย Patient Safety และ Evidence-based Practice เพื่อยกระดับ Compliance ของ CNPG, NEWS/EWS, Nursing Process และ Documentation ให้มีมาตรฐานเดียวกัน', factors: ['O1', 'O5', 'W5'], strategies: ['1'] },
    { code: 'WT1', quadrant: 'WT', title: 'จัดทำ Nursing Workforce Risk & Retention Plan', detail: 'ลด Gap ด้านอัตรากำลังและการธำรงรักษา เพื่อรับมือการขาดแคลนและการแข่งขันด้านกำลังคน โดยเชื่อม Workforce Forecast, Engagement, Well-being, Career Path และ Succession Plan', factors: ['W1', 'W3', 'W8', 'T2'], strategies: ['4'] },
    { code: 'WT2', quadrant: 'WT', title: 'พัฒนา Critical Skill & Cross-training Plan', detail: 'ลด Skill Mix/Specific Competency Gap เพื่อรองรับผู้ป่วยซับซ้อน โรคอุบัติใหม่ และ Surge Capacity', factors: ['W2', 'T1', 'T5'], strategies: ['4'] },
    { code: 'WT3', quadrant: 'WT', title: 'จัดทำ Digital Transformation & Downtime Risk Plan', detail: 'พัฒนาระบบข้อมูลและ Digital Competency พร้อมระบบสำรองและความต่อเนื่อง เพื่อรับมือการเปลี่ยนแปลงเทคโนโลยีอย่างรวดเร็ว', factors: ['W4', 'T6'], strategies: ['5'] },
    { code: 'WT4', quadrant: 'WT', title: 'พัฒนา Patient Communication & Complaint Prevention System', detail: 'ลด Gap ด้านภาษาและความแตกต่างของมาตรฐานบริการ เพื่อป้องกันความเสี่ยงจากความคาดหวังสูงของผู้รับบริการและความหลากหลายทางวัฒนธรรม', factors: ['W5', 'W7', 'T4', 'T7'], strategies: ['2'] },
    { code: 'WT5', quadrant: 'WT', title: 'ใช้ Prioritization และ Value-based Resource Management', detail: 'ลดข้อจำกัดด้านกำลังคน ระบบงาน และทรัพยากร โดยจัดลำดับโครงการตาม Risk, Impact, Strategic KPI และความคุ้มค่า เพื่อรับมือข้อจำกัดงบประมาณและความต้องการบริการที่เพิ่มขึ้น', factors: ['T1', 'T2', 'T8'], strategies: ['5'] },
  ],
  // ปรับจากฉบับเดิม: เพิ่มประเด็น Seamless Care (เดิมอยู่เฉพาะตารางเชื่อมโยง) และรวม Smart Nursing กับ Governance เป็นประเด็นเดียว
  issues: [
    { no: 1, title: 'Clinical & Nursing Excellence', detail: 'ยกระดับคุณภาพและความปลอดภัยในการดูแลผู้ป่วยโรคสำคัญ ผู้ป่วยวิกฤต และผู้ป่วยซับซ้อน โดยใช้ CNPG, NEWS/EWS, Nursing Sensitive Indicators, Evidence-based Practice และ Clinical Governance', strategy: '1' },
    { no: 2, title: 'International & Patient-Centered Nursing Excellence', detail: 'พัฒนาระบบบริการพยาบาลสำหรับผู้รับบริการไทยและต่างชาติ รองรับ Medical & Wellness Tourism โดยเน้น Patient & Family-Centered Care, Multicultural Care และ Patient Experience', strategy: '2' },
    { no: 3, title: 'Seamless & Population-based Nursing Care', detail: 'พัฒนาการดูแลต่อเนื่องจากโรงพยาบาลถึงชุมชนร่วมกับเครือข่าย Service Plan เสริม Health Literacy และ Self-management ในผู้สูงอายุ ผู้ป่วย NCDs และกลุ่มเสี่ยง', strategy: '3' },
    { no: 4, title: 'People & Workforce Excellence', detail: 'บริหารกำลังคนตาม Workload, PCS, Productivity และ Skill Mix พัฒนา Competency, Specialist, Preceptor, Career Path และ Succession Plan ควบคู่กับการสร้าง Engagement, Well-being และ Retention', strategy: '4' },
    { no: 5, title: 'Smart Nursing, Innovation & Governance', detail: 'พัฒนา Nursing Dashboard, Data Analytics, Digital Nursing, Tele-nursing และระบบสารสนเทศเพื่อการตัดสินใจ ส่งเสริม CQI, R2R, Research, Innovation และ EBP เชื่อมโยง Nursing Governance กับ PCT, RM, IC ระบบยา Workforce และ Resource Management ใช้ข้อมูล Risk–Quality–Cost–Outcome เพื่อสร้างองค์กรที่ปลอดภัย มีประสิทธิภาพ โปร่งใส และยั่งยืน', strategy: '5' },
  ],
  recommendation: 'ควรนำ SWOT/TOWS ฉบับนี้เข้าสู่การประชุมคณะกรรมการบริหารการพยาบาลเพื่อทบทวนแต่ละข้อด้วยข้อมูลเชิงประจักษ์ และระบุหลักฐานกำกับ เช่น Strategic KPI, Risk Register, Workforce Analysis, Competency Gap, VOC/VOE และ Benchmark ก่อนประกาศเป็น SWOT ฉบับองค์กร จากนั้นเชื่อมแต่ละ Strategic Issue ไปยัง Strategic Objective → Strategic KPI → Strategic Initiative/Action Plan → ผลลัพธ์หมวด 7 เพื่อให้เห็น Integration ของหมวด 2 อย่างชัดเจน',
};
