'use client';
import {useEffect, useRef, useState} from 'react';
import {INSPECTION_WARDS} from '@/lib/inspectionWards';

type Problem = {unit: string; problem: string; action: string};
export type InspectionEntryInitial = {problems?: unknown; name?: string | null; position?: string | null; signature?: string | null};

const emptyRow = (): Problem => ({unit: '', problem: '', action: ''});
const field = 'w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-emerald-600 focus:outline-none';

/** ฟอร์มบันทึก ปัญหา/เหตุการณ์ • ลงชื่อ พยาบาลเวรตรวจการ */
export default function InspectionEntryDialog({date, shift, dateText, initial, onClose, onSaved}: {
  date: string; shift: string; dateText: string; initial: InspectionEntryInitial | null; onClose: () => void; onSaved: () => void;
}) {
  const start = Array.isArray(initial?.problems)
    ? (initial!.problems as Partial<Problem>[]).map(p => ({unit: p?.unit || '', problem: p?.problem || '', action: p?.action || ''}))
    : [];
  const [rows, setRows] = useState<Problem[]>(start.length ? start : [emptyRow()]);
  const [name, setName] = useState(initial?.name || '');
  const [position, setPosition] = useState(initial?.position || '');
  const [signature, setSignature] = useState<string | null>(initial?.signature || null);
  const [drawing, setDrawing] = useState(!initial?.signature);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawn = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  useEffect(() => {
    const c = canvas.current;
    if (!drawing || !c) return;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0f172a';
    drawn.current = false;
    let down = false;
    const pos = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
    const startDraw = (e: PointerEvent) => { down = true; c.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); };
    const move = (e: PointerEvent) => { if (!down) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); drawn.current = true; };
    const end = () => { down = false; };
    c.addEventListener('pointerdown', startDraw); c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    return () => { c.removeEventListener('pointerdown', startDraw); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', end); c.removeEventListener('pointercancel', end); };
  }, [drawing]);

  const update = (i: number, key: keyof Problem, value: string) => setRows(r => r.map((row, j) => j === i ? {...row, [key]: value} : row));

  async function save() {
    setSaving(true); setError('');
    try {
      const sig = drawing ? (drawn.current ? canvas.current!.toDataURL('image/png') : null) : signature;
      const response = await fetch('/api/staffing/inspection-report-view', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({date, shift, problems: rows, name, position, signature: sig}),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'บันทึกไม่สำเร็จ');
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 print:hidden" role="dialog" aria-modal="true" aria-labelledby="inspection-entry-title">
      <div className="my-4 w-full max-w-4xl rounded-2xl bg-white p-4 shadow-xl">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="inspection-entry-title" className="text-base font-bold text-emerald-900">ปัญหา/เหตุการณ์ • ลงชื่อ</h2>
          <span className="text-sm text-slate-600">{dateText} • {shift}</span>
        </div>

        <datalist id="inspection-units">{['ห้องอุบัติเหตุ-ฉุกเฉิน', ...INSPECTION_WARDS].map(w => <option key={w} value={w} />)}</datalist>
        <div className="space-y-2">
          <div className="hidden grid-cols-[22%_1fr_1fr_auto] gap-2 px-1 text-xs font-semibold text-slate-600 md:grid">
            <span>หน่วยงาน</span><span>ปัญหา/ เหตุการณ์ที่เกิดขึ้น</span><span>การแก้ปัญหาที่ได้ดำเนินการแล้ว</span><span className="w-12" />
          </div>
          {rows.map((row, i) => (
            <div key={i} className="grid gap-2 rounded-xl border border-slate-200 p-2 md:grid-cols-[22%_1fr_1fr_auto] md:border-0 md:p-0">
              <input list="inspection-units" aria-label={`หน่วยงาน แถว ${i + 1}`} placeholder="หน่วยงาน" className={field} value={row.unit} onChange={e => update(i, 'unit', e.target.value)} />
              <textarea aria-label={`ปัญหา แถว ${i + 1}`} placeholder="ปัญหา/ เหตุการณ์ที่เกิดขึ้น" rows={2} className={field} value={row.problem} onChange={e => update(i, 'problem', e.target.value)} />
              <textarea aria-label={`การแก้ปัญหา แถว ${i + 1}`} placeholder="การแก้ปัญหาที่ได้ดำเนินการแล้ว" rows={2} className={field} value={row.action} onChange={e => update(i, 'action', e.target.value)} />
              <button type="button" onClick={() => setRows(r => r.length > 1 ? r.filter((_, j) => j !== i) : [emptyRow()])} className="h-fit rounded-lg px-2 py-1.5 text-xs text-red-700 hover:bg-red-50">ลบ</button>
            </div>
          ))}
          <button type="button" onClick={() => setRows(r => r.length < 40 ? [...r, emptyRow()] : r)} className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">+ เพิ่มรายการ</button>
        </div>

        <div className="mt-4 grid gap-3 border-t pt-3 md:grid-cols-2">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600">ชื่อ-นามสกุล พยาบาลเวรตรวจการ
              <input className={field + ' mt-1'} value={name} onChange={e => setName(e.target.value)} />
            </label>
            <label className="block text-xs font-semibold text-slate-600">ตำแหน่ง
              <input className={field + ' mt-1'} value={position} onChange={e => setPosition(e.target.value)} />
            </label>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>ลายเซ็น</span>
              {drawing
                ? <button type="button" onClick={() => setDrawing(false)} className={signature ? 'text-slate-600 hover:underline' : 'hidden'}>ใช้ลายเซ็นเดิม</button>
                : <button type="button" onClick={() => setDrawing(true)} className="text-emerald-800 hover:underline">เซ็นใหม่</button>}
            </div>
            {drawing ? (
              <>
                <canvas ref={canvas} width={480} height={140} className="h-[110px] w-full touch-none rounded-lg border border-dashed border-slate-400 bg-white" aria-label="ช่องเซ็นชื่อ" />
                <button type="button" onClick={() => { setDrawing(false); setTimeout(() => setDrawing(true)); }} className="mt-1 text-xs text-slate-600 hover:underline">ล้าง</button>
              </>
            ) : signature ? (
              <div className="flex h-[110px] items-center justify-center rounded-lg border border-slate-200 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={signature} alt="ลายเซ็นเดิม" className="max-h-[100px] max-w-full" />
              </div>
            ) : null}
          </div>
        </div>

        {error && <div role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-800">{error}</div>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">ยกเลิก</button>
          <button type="button" onClick={() => void save()} disabled={saving} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </div>
      </div>
    </div>
  );
}
