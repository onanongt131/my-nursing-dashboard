'use client';

import NqaKpiBoard from '@/components/NqaKpiBoard';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ThaiDateInput from '@/components/ThaiDateInput';
import { formatThaiDate } from '@/lib/thaiDate';
import { DB_DEFS, DB_DEF, DUE_RULES, MAX_FILE_BYTES, applyNurseRule, computedValue, dueTone, isNurse, type DbKind, type DbRow } from '@/lib/unitDatabase';
import { useCanExport } from '@/lib/roleContext';

// แท็บฐานข้อมูลของหน่วยงาน: งบประมาณ / คุณภาพบริการ / เครื่องมือแพทย์ / บุคลากร / สถิติ · ตาราง + ไฟล์แนบ
type FileItem = { id: string; title: string; name: string; size: number; type: string; uploadedAt: string; url: string | null };
const th = 'border border-slate-200 bg-slate-100 px-2 py-1.5 text-xs font-semibold text-slate-600';
const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const icon = (t: string) => (t.includes('pdf') ? '📕' : t.startsWith('image/') ? '🖼️' : t.includes('sheet') || t.includes('csv') ? '📗' : t.includes('word') ? '📘' : t.includes('presentation') ? '📙' : '📄');

export default function UnitDatabaseTab({ departmentId, departmentName, kind: fixedKind, embedded = false, onOpenTab }: { departmentId: string; departmentName?: string; kind?: DbKind; embedded?: boolean; onOpenTab?: (tab: string) => void }) {
  const canExport = useCanExport();
  const [ownKind, setKind] = useState<DbKind>('budget');
  const kind = fixedKind ?? ownKind;
  const [qView, setQView] = useState<'nqa' | 'works'>('nqa'); // ฐานคุณภาพบริการ: ตัวชี้วัด 6 มิติ / ผลงานคุณภาพ
  const nqaView = kind === 'quality' && qView === 'nqa'; // หัวของตัวชี้วัด 6 มิติแทนหัวตารางฐานข้อมูล
  const [rows, setRows] = useState<DbRow[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [meta, setMeta] = useState<{ loaded: boolean; ready: boolean; canEdit: boolean; canFiles?: boolean; selfName?: string | null }>({ loaded: false, ready: true, canEdit: false });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [title, setTitle] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const [photoRow, setPhotoRow] = useState<number | null>(null);
  const def = DB_DEF[kind];

  const load = useCallback(async (k: DbKind) => {
    setMeta((m) => ({ ...m, loaded: false })); setError(''); setNotice(''); setDirty(false);
    const r = await fetch(`/api/unit-database?department_id=${departmentId}&kind=${k}`, { cache: 'no-store' });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) { setRows([]); setFiles([]); setError(b.error || 'โหลดข้อมูลไม่สำเร็จ'); setMeta({ loaded: true, ready: true, canEdit: false }); return; }
    setRows(Array.isArray(b.rows) ? b.rows : []); setFiles(Array.isArray(b.files) ? b.files : []);
    setMeta({ loaded: true, ready: b.ready !== false, canEdit: !!b.canEdit, canFiles: b.canFiles !== false, selfName: typeof b.selfName === 'string' ? b.selfName : null });
  }, [departmentId]);
  useEffect(() => { void load(kind); }, [load, kind]);

  const go = (k: DbKind) => { if (k === kind) return; if (dirty && !confirm('ยังไม่ได้บันทึกตาราง ต้องการออกจากหน้านี้?')) return; setKind(k); };
  const setRow = (i: number, key: string, v: string) => { setRows((rs) => rs.map((r, j) => (j === i ? (key === 'position' ? applyNurseRule(kind, { ...r, [key]: v }) : { ...r, [key]: v }) : r))); setDirty(true); };
  const edit = meta.canEdit && meta.ready;
  const self = meta.selfName ?? null; // บุคลากรทั่วไปในฐานบุคลากร: เห็น/แก้เฉพาะแถวของตนเอง
  const fileEdit = edit && meta.canFiles !== false;

  const save = async () => {
    setBusy(true); setError(''); setNotice('');
    try {
      const r = await fetch('/api/unit-database', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: Number(departmentId), kind, rows }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
      setNotice('บันทึกแล้ว'); await load(kind);
    } catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setBusy(false); }
  };
  const upload = async (f: File, photoRow?: number) => {
    if (f.size > MAX_FILE_BYTES) { setError('ไฟล์ต้องไม่เกิน 4 MB'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const form = new FormData();
      form.set('department_id', departmentId); form.set('kind', kind); form.set('title', photoRow !== undefined ? `รูป ${rows[photoRow]?.name || `แถว ${photoRow + 1}`}` : title); form.set('file', f);
      const r = await fetch('/api/unit-database/file', { method: 'POST', body: form });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'อัปโหลดไม่สำเร็จ');
      if (photoRow === undefined) setTitle('');
      setNotice(photoRow !== undefined ? 'เพิ่มรูปแล้ว — กดบันทึกตาราง' : `แนบไฟล์ ${f.name} แล้ว`);
      const keep = photoRow !== undefined ? rows.map((r, j) => (j === photoRow ? { ...r, photo: String(b.id ?? '') } : r)) : rows;
      const wasDirty = dirty || photoRow !== undefined; await load(kind); if (wasDirty) { setRows(keep); setDirty(true); }
    } catch (e) { setError(e instanceof Error ? e.message : 'อัปโหลดไม่สำเร็จ'); } finally { setBusy(false); }
  };
  const remove = async (f: FileItem) => {
    if (!confirm(`ลบไฟล์ "${f.title}"?`)) return;
    setBusy(true); setError('');
    try {
      const r = await fetch(`/api/unit-database/file?department_id=${departmentId}&kind=${kind}&id=${encodeURIComponent(f.id)}`, { method: 'DELETE' });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'ลบไม่สำเร็จ');
      setFiles((fs) => fs.filter((x) => x.id !== f.id));
    } catch (e) { setError(e instanceof Error ? e.message : 'ลบไม่สำเร็จ'); } finally { setBusy(false); }
  };
  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const cols = def.columns.filter((c) => c.type !== 'photo');
    const aoa = [[`${def.label} ${departmentName ?? ''}`], cols.map((c) => c.label), ...rows.map((r) => cols.map((c) => c.nurseOnly && !isNurse(r.position) ? '' : c.type === 'computed' ? computedValue(c.key, r) : c.type === 'date' ? formatThaiDate(r[c.key] ?? '') : (c.type === 'number' && r[c.key] && Number.isFinite(Number(r[c.key])) ? Number(r[c.key]) : r[c.key] ?? '')))];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = cols.map((c) => ({ wch: Math.round((c.width ?? 8) * 2) }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, def.label.slice(0, 31));
    XLSX.writeFile(wb, `${def.label}_${departmentName ?? departmentId}.xlsx`);
  };

  const due = DUE_RULES[kind];
  const totals = kind === 'budget' ? ['budget', 'spent'].map((k) => rows.reduce((t, r) => t + (Number(r[k]) || 0), 0)) : null;
  const width = def.columns.reduce((t, c) => t + (c.width ?? 8), 0) + 3 + (edit ? 2.5 : 0);

  return (
    <div className="space-y-4">
      {!nqaView && <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-slate-900">{fixedKind ? `${def.icon} ${def.label}` : 'ฐานข้อมูล'} {embedded ? <span className="text-sm font-semibold text-slate-500">· ตารางข้อมูลและไฟล์เอกสารเพิ่มเติม</span> : departmentName}</h3>
          <p className="text-xs text-slate-500">{def.hint}</p>
        </div>
        {rows.length > 0 && canExport && <><button type="button" onClick={exportExcel} className="rounded-lg border border-emerald-200 px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">⬇ ส่งออก Excel</button></>}
        {edit && <button type="button" onClick={save} disabled={busy || !dirty} className="rounded-lg bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'กำลังบันทึก…' : dirty ? 'บันทึกตาราง' : 'บันทึกแล้ว'}</button>}
      </div>}

      {!fixedKind && <div role="tablist" className="flex flex-wrap gap-1.5">
        {DB_DEFS.map((d) => <button key={d.kind} type="button" role="tab" aria-selected={kind === d.kind} onClick={() => go(d.kind)}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${kind === d.kind ? 'bg-emerald-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>{d.icon} {d.label}</button>)}
      </div>}

      {!fixedKind && <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">{def.hint}
        {def.link && onOpenTab && <button type="button" onClick={() => onOpenTab(def.link!.tab)} className="font-semibold text-sky-700 hover:underline">{def.link.label} →</button>}</p>}
      {!meta.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">ยังไม่มีตารางฐานข้อมูล — ผู้ดูแลระบบรันไฟล์ <code>supabase/unit_databases.sql</code> ใน Supabase ก่อน</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

      {kind === 'quality' && <div role="tablist" aria-label="ฐานคุณภาพบริการ" className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {([['nqa', '📊 ตัวชี้วัด 6 มิติของหน่วยงาน'], ['works', '🏅 ผลงานคุณภาพ (CQI / R2R / นวัตกรรม)']] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={qView === k} onClick={() => setQView(k)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${qView === k ? 'bg-purple-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{label}</button>
        ))}
      </div>}
      {nqaView ? <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><NqaKpiBoard departmentId={Number(departmentId)} departmentName={departmentName} /></div>
      : !meta.loaded ? <p className="rounded-2xl bg-white p-8 text-center text-sm text-slate-400 shadow-sm">กำลังโหลด…</p> : <>
        <section className="space-y-2">
          <h4 className="text-sm font-bold text-slate-800">📋 ตารางข้อมูล <span className="font-normal text-slate-400">({rows.length} รายการ)</span></h4>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="table-fixed border-collapse text-xs" style={{ width: `max(100%, ${width}rem)` }}>
              <colgroup><col style={{ width: '3rem' }} />{def.columns.map((c) => <col key={c.key} style={{ width: `${c.width ?? 8}rem` }} />)}{edit && <col style={{ width: '2.5rem' }} />}</colgroup>
              <thead><tr><th className={`${th} sticky left-0 z-10`}>ที่</th>{def.columns.map((c) => <th key={c.key} className={`${th} ${c.sticky ? 'sticky left-[47px] z-10 shadow-[2px_0_0_#e2e8f0]' : ''} ${c.type === 'computed' ? 'bg-slate-200/70' : ''} ${c.nurseOnly ? 'text-sky-800' : ''}`} title={c.nurseOnly ? 'เฉพาะพยาบาลวิชาชีพ' : c.type === 'computed' ? 'คำนวณอัตโนมัติ' : undefined}>{c.label}{c.nurseOnly && <span className="text-sky-500"> *</span>}</th>)}{edit && <th className={th} />}</tr></thead>
              <tbody>
                {rows.map((r, i) => <tr key={i}>
                  <td className="sticky left-0 z-[1] border border-slate-200 bg-white px-1 text-center text-slate-500">{i + 1}</td>
                  {def.columns.map((c) => {
                    const v = r[c.key] ?? '';
                    if (c.nurseOnly && !isNurse(r.position)) return <td key={c.key} className="border border-slate-200 bg-slate-100/70" title="เฉพาะพยาบาลวิชาชีพ" />;
                    if (c.type === 'computed') return <td key={c.key} className="border border-slate-200 bg-slate-50 px-1.5 py-1 text-center text-slate-600">{computedValue(c.key, r) || <span className="text-slate-300">—</span>}</td>;
                    if (self !== null && c.key === 'name') return <td key={c.key} className="sticky left-[47px] z-[1] border border-slate-200 bg-white px-1.5 py-1 font-semibold text-slate-700 shadow-[2px_0_0_#e2e8f0]" title="ชื่อตามบัญชีผู้ใช้">{self || v}</td>;
                    const stick = c.sticky ? 'sticky left-[47px] z-[1] bg-white shadow-[2px_0_0_#e2e8f0]' : '';
                    const tone = due?.key === c.key ? dueTone(v, due.soon) : null;
                    const bg = tone === 'overdue' ? 'bg-rose-50 text-rose-700' : tone === 'soon' ? 'bg-amber-50 text-amber-800' : '';
                    const cls = `w-full bg-transparent px-1.5 py-1 text-xs focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-400 ${c.type === 'number' ? 'text-right' : ''}`;
                    if (c.type === 'photo') {
                      const pf = files.find((x) => x.id === v);
                      return <td key={c.key} className="border border-slate-200 p-0.5 text-center">
                        {pf?.url ? <a href={pf.url} target="_blank" rel="noreferrer" title={pf.title}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={pf.url} alt={pf.title} className="mx-auto h-9 w-12 rounded object-cover" /></a>
                          : edit ? <button type="button" disabled={busy} onClick={() => { setPhotoRow(i); photoRef.current?.click(); }} className="text-[11px] font-semibold text-sky-700 hover:underline">＋ รูป</button> : <span className="text-slate-300">—</span>}
                        {pf && edit && <button type="button" onClick={() => setRow(i, c.key, '')} className="block w-full text-[10px] text-slate-400 hover:text-rose-600">เอาออก</button>}
                      </td>;
                    }
                    return <td key={c.key} className={`border border-slate-200 p-0 ${stick} ${bg}`}>{!edit
                      ? <span className={`block truncate px-1.5 py-1 ${c.type === 'number' ? 'text-right' : ''}`} title={v}>{c.type === 'number' && v && Number.isFinite(Number(v)) ? Number(v).toLocaleString('th-TH') : c.type === 'date' && v ? formatThaiDate(v) : v}</span>
                      : c.type === 'select' ? <select value={v} onChange={(e) => setRow(i, c.key, e.target.value)} className={cls}><option value="">—</option>{[...new Set([...(c.options ?? []), ...(v ? [v] : [])])].map((o) => <option key={o}>{o}</option>)}</select>
                      : c.type === 'date' ? <ThaiDateInput value={v} onChange={(iso) => setRow(i, c.key, iso)} ariaLabel={`${c.label} แถว ${i + 1}`} className={cls} />
                      : <input type="text" inputMode={c.type === 'number' ? 'decimal' : undefined} value={v} maxLength={1000} aria-label={`${c.label} แถว ${i + 1}`} onChange={(e) => setRow(i, c.key, c.type === 'number' ? e.target.value.replace(/[^\d.,-]/g, '').replace(/,/g, '') : e.target.value)} className={cls} />}</td>;
                  })}
                  {edit && <td className="border border-slate-200 text-center"><button type="button" onClick={() => { setRows((rs) => rs.filter((_, j) => j !== i)); setDirty(true); }} className="text-rose-600 hover:underline">ลบ</button></td>}
                </tr>)}
                {!rows.length && <tr><td colSpan={def.columns.length + (edit ? 2 : 1)} className="border border-slate-200 px-3 py-5 text-center text-slate-400">ยังไม่มีข้อมูล{edit ? ' — กด ✚ เพิ่มรายการ ด้านล่าง' : ''}</td></tr>}
                {totals && rows.length > 0 && <tr className="bg-slate-50 font-bold">
                  {def.columns.map((c, k) => k === 0 ? <td key={c.key} colSpan={2} className="border border-slate-200 px-2 py-1.5">รวม</td>
                    : c.key === 'budget' ? <td key={c.key} className="border border-slate-200 px-1.5 text-right">{totals[0].toLocaleString('th-TH')}</td>
                    : c.key === 'spent' ? <td key={c.key} className="border border-slate-200 px-1.5 text-right">{totals[1].toLocaleString('th-TH')}</td>
                    : <td key={c.key} className="border border-slate-200 px-1.5 text-slate-500">{c.key === 'note' && totals[0] > 0 ? `ใช้ไป ${((totals[1] / totals[0]) * 100).toFixed(1)}%` : ''}</td>)}
                  {edit && <td className="border border-slate-200" />}
                </tr>}
              </tbody>
            </table>
          </div>
          {edit && !(self !== null && rows.length > 0) && <button type="button" onClick={() => { setRows((rs) => [...rs, self ? { name: self } : {}]); setDirty(true); }} className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">{self !== null ? '✚ เพิ่มข้อมูลของฉัน' : '✚ เพิ่มรายการ'}</button>}
        </section>

        {self !== null ? <p className="rounded-xl border border-sky-100 bg-sky-50 px-4 py-3 text-xs text-sky-900">🔒 ฐานบุคลากรแสดงเฉพาะข้อมูลของคุณ ({self || 'ยังไม่มีชื่อในบัญชีผู้ใช้ — ติดต่อผู้ดูแลระบบ'}) · ชื่อในตารางต้องตรงกับชื่อในบัญชี · ข้อมูลทั้งหน่วยงานและไฟล์เห็นได้เฉพาะหัวหน้าหน่วยงาน</p> : <section className="space-y-2">
          <h4 className="text-sm font-bold text-slate-800">📁 ไฟล์เอกสาร <span className="font-normal text-slate-400">({files.length} ไฟล์)</span></h4>
          {fileEdit && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white p-3">
            <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 200))} placeholder="ชื่อเอกสาร (ไม่ใส่ = ใช้ชื่อไฟล์)" className="min-w-[14rem] flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="rounded-lg bg-sky-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">⬆ เลือกไฟล์แนบ</button>
            <input ref={photoRef} type="file" className="hidden" accept=".png,.jpg,.jpeg" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f && photoRow !== null) void upload(f, photoRow); }} />
            <input ref={fileRef} type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.docx,.pptx,.csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
            <span className="text-[11px] text-slate-400">PDF, รูป, Excel, Word, PowerPoint, CSV · ไม่เกิน 4 MB</span>
          </div>}
          {files.length ? <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-sm">
            {files.map((f) => <li key={f.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span aria-hidden>{icon(f.type)}</span>
              <div className="min-w-0 flex-1">
                {f.url ? <a href={f.url} target="_blank" rel="noreferrer" className="font-semibold text-slate-800 hover:text-sky-700 hover:underline">{f.title}</a> : <span className="font-semibold text-slate-500">{f.title}</span>}
                <p className="truncate text-[11px] text-slate-400">{f.name} · {size(f.size)} · {new Date(f.uploadedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}</p>
              </div>
              {fileEdit && <button type="button" disabled={busy} onClick={() => remove(f)} className="text-xs text-rose-600 hover:underline">ลบ</button>}
            </li>)}
          </ul> : <p className="rounded-2xl border border-slate-200 bg-white p-5 text-center text-sm text-slate-400">ยังไม่มีไฟล์</p>}
        </section>}
      </>}
    </div>
  );
}
