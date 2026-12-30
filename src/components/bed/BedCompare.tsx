'use client';
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis, LabelList } from 'recharts';

type Month = { month: number; value: number | null; recorded: number; expected: number; discharges?: number | null };
export type BedUnit = { id: number; name: string; group: string; months: Month[]; beds: number | null };

/** ตำแหน่งตามแนวคิด Pabon Lasso: เทียบอัตราครองเตียง (แกน Y) กับอัตราหมุนเวียนเตียง (แกน X) กับค่าเฉลี่ยของโรงพยาบาล */
const ZONES = {
  good: { label: 'ใช้เตียงมีประสิทธิภาพ', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: '#059669', advice: 'ครองเตียงและหมุนเวียนสูงกว่าค่าเฉลี่ย · รักษาระบบเดิม เฝ้าระวังภาระงานและความปลอดภัยเมื่อครองเตียงเกิน 100%' },
  long: { label: 'ผู้ป่วยนอนนาน', tone: 'bg-amber-50 text-amber-800 border-amber-200', dot: '#d97706', advice: 'ครองเตียงสูงแต่หมุนเวียนต่ำ · ทบทวนวันนอนเฉลี่ย การวางแผนจำหน่าย ผู้ป่วยรอส่งต่อ/รอญาติ และผู้ป่วยเรื้อรัง' },
  fast: { label: 'หมุนเร็วแต่เตียงว่าง', tone: 'bg-sky-50 text-sky-800 border-sky-200', dot: '#0284c7', advice: 'หมุนเวียนสูงแต่ครองเตียงต่ำ · ผู้ป่วยนอนสั้น อาจมีเตียงมากกว่าความต้องการ หรือรับผู้ป่วยที่ไม่จำเป็นต้องนอน' },
  low: { label: 'ใช้เตียงต่ำ', tone: 'bg-rose-50 text-rose-800 border-rose-200', dot: '#e11d48', advice: 'ครองเตียงและหมุนเวียนต่ำกว่าค่าเฉลี่ย · พิจารณาปรับจำนวนเตียง/ใช้เตียงร่วมกับหน่วยอื่น หรือทบทวนการรับผู้ป่วย' },
} as const;
type Zone = keyof typeof ZONES;

function stats(u: BedUnit) {
  let days = 0, cap = 0, out = 0, hasOut = false;
  for (const m of u.months) {
    if (m.value !== null && m.recorded > 0 && u.beds) { days += m.value; cap += u.beds * m.recorded; }
    if (m.discharges !== null && m.discharges !== undefined) { out += m.discharges; hasOut = true; }
  }
  return { occ: cap ? (days / cap) * 100 : null, turn: u.beds && hasOut ? out / u.beds : null, alos: out > 0 ? days / out : null, days, out };
}

export default function BedCompare({ units }: { units: BedUnit[] }) {
  const rows = units.filter((u) => u.beds).map((u) => ({ u, ...stats(u) })).filter((r) => r.occ !== null && r.turn !== null) as { u: BedUnit; occ: number; turn: number; alos: number | null; days: number; out: number }[];
  const bedsAll = rows.reduce((t, r) => t + (r.u.beds ?? 0), 0);
  const capAll = rows.reduce((t, r) => t + r.u.months.reduce((s, m) => s + (m.value !== null && m.recorded > 0 ? (r.u.beds ?? 0) * m.recorded : 0), 0), 0);
  const daysAll = rows.reduce((t, r) => t + r.days, 0), outAll = rows.reduce((t, r) => t + r.out, 0);
  const mOcc = capAll ? (daysAll / capAll) * 100 : 0, mTurn = bedsAll ? outAll / bedsAll : 0, mAlos = outAll ? daysAll / outAll : null;
  const zoneOf = (r: { occ: number; turn: number }): Zone => (r.occ >= mOcc ? (r.turn >= mTurn ? 'good' : 'long') : r.turn >= mTurn ? 'fast' : 'low');
  const list = rows.map((r) => ({ ...r, zone: zoneOf(r) })).sort((a, b) => (Object.keys(ZONES).indexOf(a.zone) - Object.keys(ZONES).indexOf(b.zone)) || b.occ - a.occ);
  const count = (z: Zone) => list.filter((r) => r.zone === z).length;
  const over = list.filter((r) => r.occ > 100);
  if (!list.length) return <p className="rounded-xl border bg-white p-4 text-sm text-slate-500">ยังไม่มีข้อมูลพอสำหรับเปรียบเทียบ (ต้องมีจำนวนเตียง วันนอน และจำนวนจำหน่าย)</p>;
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">อัตราครองเตียงเฉลี่ย</p><p className="text-3xl font-bold text-teal-800">{mOcc.toFixed(1)}%</p></div>
      <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">อัตราหมุนเวียนเตียงเฉลี่ย (ครั้ง)</p><p className="text-3xl font-bold text-teal-800">{mTurn.toFixed(2)}</p></div>
      <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">วันนอนเฉลี่ย (ALOS)</p><p className="text-3xl font-bold text-teal-800">{mAlos === null ? '—' : mAlos.toFixed(1)}<span className="ml-1 text-base text-slate-500">วัน</span></p></div>
    </div>
    <section className="rounded-2xl border bg-white p-4 shadow-sm">
      <h2 className="font-bold text-emerald-950">แผนภาพเปรียบเทียบ (ครองเตียง × หมุนเวียนเตียง)</h2>
      <p className="text-xs text-slate-500">เส้นประ = ค่าเฉลี่ยของทุกหน่วยงาน · แบ่ง 4 กลุ่มตามแนวคิด Pabon Lasso</p>
      <div className="mt-2 h-96">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 10, right: 30, bottom: 30, left: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis type="number" dataKey="turn" name="หมุนเวียนเตียง" tickFormatter={(v: number) => v.toFixed(1)} label={{ value: 'อัตราหมุนเวียนเตียง (ครั้ง)', position: 'insideBottom', offset: -15, fontSize: 12 }} fontSize={11} />
            <YAxis type="number" dataKey="occ" name="ครองเตียง" unit="%" label={{ value: 'อัตราครองเตียง (%)', angle: -90, position: 'insideLeft', fontSize: 12 }} fontSize={11} />
            <ZAxis range={[90, 90]} />
            <ReferenceLine x={mTurn} stroke="#64748b" strokeDasharray="6 4" />
            <ReferenceLine y={mOcc} stroke="#64748b" strokeDasharray="6 4" />
            <Tooltip cursor={{ strokeDasharray: '3 3' }} content={({ payload }) => { const r = payload?.[0]?.payload as (typeof list)[number] | undefined; return r ? <div className="rounded-lg border bg-white p-2 text-xs shadow"><p className="font-bold">{r.u.name}</p><p>ครองเตียง {r.occ.toFixed(1)}% · หมุนเวียน {r.turn.toFixed(2)} ครั้ง</p><p>{ZONES[r.zone].label}</p></div> : null; }} />
            {(Object.keys(ZONES) as Zone[]).map((z) => <Scatter key={z} data={list.filter((r) => r.zone === z)} fill={ZONES[z].dot}><LabelList dataKey={(r: unknown) => (r as (typeof list)[number]).u.name} position="top" fontSize={10} fill="#334155" /></Scatter>)}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </section>
    <section className="rounded-2xl border bg-white p-4 shadow-sm">
      <h2 className="font-bold text-emerald-950">สรุปการแปลผล</h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {(Object.keys(ZONES) as Zone[]).map((z) => <li key={z} className={`rounded-xl border p-3 text-sm ${ZONES[z].tone}`}><p className="font-bold">{ZONES[z].label} · {count(z)} หน่วยงาน</p><p className="mt-0.5 text-xs">{ZONES[z].advice}</p>{count(z) > 0 && <p className="mt-1 text-xs font-semibold">{list.filter((r) => r.zone === z).map((r) => r.u.name).join(', ')}</p>}</li>)}
      </ul>
      {over.length > 0 && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">⚠️ ครองเตียงเกิน 100%: {over.map((r) => `${r.u.name} (${r.occ.toFixed(1)}%)`).join(', ')} · มีผู้ป่วยมากกว่าจำนวนเตียง ควรทบทวนอัตรากำลังและเตียงเสริม</p>}
    </section>
    <div className="overflow-x-auto rounded-2xl border bg-white shadow-sm">
      <table className="w-full min-w-[820px] text-sm">
        <thead className="bg-teal-800 text-white"><tr><th className="px-3 py-2 text-left">หน่วยงาน</th><th className="px-2 py-2 text-center">เตียง</th><th className="px-2 py-2 text-right">ครองเตียง</th><th className="px-2 py-2 text-right">หมุนเวียน (ครั้ง)</th><th className="px-2 py-2 text-right">วันนอนเฉลี่ย (วัน)</th><th className="px-3 py-2 text-left">แปลผล</th></tr></thead>
        <tbody>{list.map((r) => <tr key={r.u.id} className="border-b border-slate-100">
          <td className="px-3 py-1.5">{r.u.name}<span className="ml-1 text-xs text-slate-400">{r.u.group}</span></td>
          <td className="px-2 py-1.5 text-center tabular-nums">{r.u.beds}</td>
          <td className={`px-2 py-1.5 text-right tabular-nums ${r.occ >= mOcc ? 'font-semibold text-teal-800' : 'text-slate-600'}`}>{r.occ.toFixed(1)}%</td>
          <td className={`px-2 py-1.5 text-right tabular-nums ${r.turn >= mTurn ? 'font-semibold text-teal-800' : 'text-slate-600'}`}>{r.turn.toFixed(2)}</td>
          <td className="px-2 py-1.5 text-right tabular-nums">{r.alos === null ? '—' : r.alos.toFixed(1)}</td>
          <td className="px-3 py-1.5"><span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${ZONES[r.zone].tone}`}>{ZONES[r.zone].label}</span></td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="text-xs text-slate-500">ค่าที่ใช้ = ตั้งแต่ต้นปีงบถึงปัจจุบัน · ตัวหนา = สูงกว่าค่าเฉลี่ย · วันนอนเฉลี่ย = วันนอน ÷ จำนวนจำหน่าย · หน่วยงานที่ยังไม่มีจำนวนเตียงหรือจำนวนจำหน่ายไม่นำมาเปรียบเทียบ</p>
  </div>;
}
