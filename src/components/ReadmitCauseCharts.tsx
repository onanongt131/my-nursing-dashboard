'use client';
import { isNoIssue } from '@/lib/noIssue';
import type { Incident } from '@/lib/readmitAmaReport';

const DOMAINS = [
  { key: 'patient', label: 'ด้านผู้ป่วย', tone: 'bg-sky-500' },
  { key: 'planning', label: 'ด้านการวางแผนจำหน่าย', tone: 'bg-amber-500' },
  { key: 'disease', label: 'ด้านภาวะโรค', tone: 'bg-rose-500' },
] as const;
const MONTHS = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const MONTHS_TH = ['ต', 'พ', 'ธ', 'ม', 'ก', 'มี', 'เม', 'พ', 'มิ', 'ก', 'ส', 'ก'];

/** แยกข้อความสาเหตุเป็นประเด็น (คั่นด้วย , ; ขึ้นบรรทัดใหม่ หรือลำดับข้อ) แล้วนับรายที่พบ */
function topPhrases(values: string[]) {
  const m = new Map<string, { text: string; n: number }>();
  for (const v of values) {
    const seen = new Set<string>();
    for (const raw of v.split(/[,;\n、]|\s\d+[.)]\s*/)) {
      const text = raw.replace(/^[\s\-•·\d.)]+|[\s.]+$/g, '').replace(/\s+/g, ' ');
      if (!text || isNoIssue(text)) continue;
      const key = text.toLowerCase();
      if (seen.has(key)) continue; seen.add(key);
      const row = m.get(key) ?? { text, n: 0 }; row.n += 1; m.set(key, row);
    }
  }
  return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 3);
}

/** กราฟเล็กสรุปสาเหตุ Re-admit 3 ด้าน: จำนวนราย, แนวโน้มรายเดือน, ประเด็นที่พบบ่อย */
export default function ReadmitCauseCharts({ incidents }: { incidents: Incident[] }) {
  if (!incidents.length) return null;
  const total = incidents.length;
  const domains = DOMAINS.map(d => {
    const hit = incidents.filter(i => !isNoIssue(i.causes?.[d.key] ?? ''));
    const monthly = MONTHS.map(m => hit.filter(i => Number(i.date.slice(5, 7)) === m).length);
    return { ...d, count: hit.length, monthly, top: topPhrases(hit.map(i => i.causes![d.key])) };
  });
  const peak = Math.max(1, ...domains.flatMap(d => d.monthly));
  const missing = incidents.filter(i => DOMAINS.every(d => isNoIssue(i.causes?.[d.key] ?? ''))).length;
  return <div className="mt-2 border-t border-slate-100 pt-2">
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
      <h4 className="text-sm font-bold text-slate-800">สาเหตุ 3 ด้าน</h4>
      <p className="text-[11px] text-slate-500">{total} ราย · 1 รายระบุได้หลายด้าน{missing ? ` · ยังไม่ระบุสาเหตุ ${missing} ราย` : ''}</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      {domains.map(d => <div key={d.key} className="min-w-0 rounded-xl border border-slate-200 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate text-xs font-semibold text-slate-700" title={d.label}>{d.label}</p>
          <p className="shrink-0 text-lg font-extrabold tabular-nums text-slate-900">{d.count}<span className="ml-1 text-[11px] font-normal text-slate-500">ราย ({Math.round((d.count / total) * 100)}%)</span></p>
        </div>
        <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className={`h-full rounded-full ${d.tone}`} style={{ width: `${(d.count / total) * 100}%` }} /></div>
        <div className="mt-2 flex h-10 items-end gap-0.5" role="img" aria-label={`${d.label} รายเดือน: ${d.monthly.join(', ')}`}>
          {d.monthly.map((n, i) => <div key={i} title={`${MONTHS_TH[i]}: ${n} ราย`} className={`flex-1 rounded-t-sm ${n ? d.tone : 'bg-slate-100'}`} style={{ height: n ? `${Math.max(12, (n / peak) * 100)}%` : '3px' }} />)}
        </div>
        <div className="mt-0.5 flex gap-0.5">{MONTHS_TH.map((m, i) => <span key={i} className="flex-1 text-center text-[8px] text-slate-400">{m}</span>)}</div>
        {d.top.length > 0 && <ul className="mt-2 space-y-0.5 text-[11px] text-slate-600">{d.top.map(t => <li key={t.text} className="flex justify-between gap-2"><span className="min-w-0 truncate" title={t.text}>• {t.text}</span><b className="shrink-0 tabular-nums">{t.n}</b></li>)}</ul>}
      </div>)}
    </div>
  </div>;
}
