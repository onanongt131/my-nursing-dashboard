// Strategy Map แบบ Balanced Scorecard ของร่างแผน 2570–2574
// perspectives: กลยุทธ์ (code) → มุมมอง · links: ความเป็นเหตุและผล [ต้นเหตุ, ผลลัพธ์]
export type Perspective = 'result' | 'customer' | 'process' | 'learning';
export type StrategyMapDoc = { perspectives: Record<string, Perspective>; links: [string, string][] };

export const PERSPECTIVES: { key: Perspective; title: string; en: string; question: string }[] = [
  { key: 'result', title: 'ผลลัพธ์องค์กร', en: 'Organizational Outcome', question: 'องค์กรบรรลุวิสัยทัศน์ คุ้มค่า และยั่งยืนหรือไม่' },
  { key: 'customer', title: 'ผู้รับบริการ', en: 'Customer / Stakeholder', question: 'ผู้รับบริการและประชาชนได้รับอะไร' },
  { key: 'process', title: 'กระบวนการภายใน', en: 'Internal Process', question: 'ต้องทำกระบวนการใดให้เป็นเลิศ' },
  { key: 'learning', title: 'การเรียนรู้และพัฒนา', en: 'Learning & Growth', question: 'บุคลากร ข้อมูล และวัฒนธรรมต้องพร้อมอย่างไร' },
];

export const STRATEGY_MAP_SEED: StrategyMapDoc = {
  perspectives: {
    '5.1': 'result',
    '1.3': 'customer', '2.1': 'customer', '3.1': 'customer',
    '1.1': 'process', '1.2': 'process', '3.2': 'process', '3.3': 'process', '5.3': 'process',
    '2.2': 'learning', '4.1': 'learning', '4.2': 'learning', '4.3': 'learning', '5.2': 'learning',
  },
  links: [
    ['4.1', '1.1'], ['4.1', '1.2'], ['4.1', '3.2'], ['2.2', '2.1'], ['4.2', '2.1'], ['4.2', '1.3'],
    ['5.2', '1.2'], ['5.2', '5.3'], ['5.3', '1.2'],
    ['1.1', '1.3'], ['1.2', '1.3'], ['1.2', '2.1'], ['3.2', '3.1'], ['3.3', '3.1'], ['4.3', '1.1'], ['4.3', '3.3'],
    ['1.3', '5.1'], ['2.1', '5.1'], ['3.1', '5.1'],
  ],
};

/** มุมมองตั้งต้นของกลยุทธ์ที่ยังไม่ได้กำหนด (ตามยุทธศาสตร์) */
export const defaultPerspective = (code: string): Perspective =>
  ({ '1': 'process', '2': 'customer', '3': 'customer', '4': 'learning', '5': 'process' } as Record<string, Perspective>)[code.split('.')[0]] ?? 'process';
