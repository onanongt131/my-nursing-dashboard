'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import PendingRecordEditor from '@/components/PendingRecordEditor';
import AuditRecordEditor from '@/components/AuditRecordEditor';
import { AUDIT_SECTIONS, auditNotes, auditScore } from '@/lib/auditChartItems';
import { fields, labels } from '@/lib/review/fields';

type Rec = Record<string, any> & { id: string | number; status?: string };
type Source = { table: string; label: string; summary: (r: Rec) => string };
type Group = { key: string; label: string; cases: Source; monthly?: Source; pressure?: boolean };

const t = (v: unknown) => (v === null || v === undefined || v === '' ? '' : String(v));
const join = (...parts: unknown[]) => parts.map(t).filter(Boolean).join(' · ');

const GROUPS: Group[] = [
  { key: 'audit', label: 'Audit เวชระเบียน', cases: { table: 'nursing_chart_audits', label: 'รายการ Audit', summary: (r) => join(r.patient_hn && `HN ${r.patient_hn}`, r.disease, r.auditor_name && `ผู้ประเมิน ${r.auditor_name}`) } },
  { key: 'wp', label: 'แนวปฏิบัติ (WP QA)', cases: { table: 'wp_qa_records', label: 'รายการ WP QA', summary: (r) => join(r.wp_name, r.auditor_name && `ผู้ประเมิน ${r.auditor_name}`, r.total_evaluated != null && `ปฏิบัติ ${t(r.total_practiced)}/${t(r.total_evaluated)}`) } },
  { key: 'iv', label: 'ภาวะแทรกซ้อน IV', cases: { table: 'iv_care_complications', label: 'รายกรณี', summary: (r) => join(r.hn && `HN ${r.hn}`, r.complication, r.grade != null && `ระดับ ${r.grade}`, r.site) },
    monthly: { table: 'iv_care_monthly_summaries', label: 'สรุปรายเดือน', summary: (r) => join(r.total_punctures != null && `แทงเข็ม ${t(r.total_punctures)}`, r.first_attempt_punctures != null && `สำเร็จครั้งแรก ${t(r.first_attempt_punctures)}`, r.total_sites != null && `ตำแหน่ง ${t(r.total_sites)}`) } },
  { key: 'fall', label: 'พลัดตกหกล้ม', cases: { table: 'fall_incident_records', label: 'รายกรณี', summary: (r) => join(r.hn && `HN ${r.hn}`, r.severity && `ระดับ ${r.severity}`, r.shift, r.description) },
    monthly: { table: 'fall_monthly_summary', label: 'สรุปรายเดือน', summary: (r) => join(r.patient_days != null && `วันนอน ${t(r.patient_days)}`) } },
  { key: 'readmit', label: 'Readmit', cases: { table: 'readmit_incident_records', label: 'รายกรณี', summary: (r) => join(r.hn && `HN ${r.hn}`, r.admit_diagnosis && `Admit: ${r.admit_diagnosis}`) },
    monthly: { table: 'readmit_monthly_summary', label: 'สรุปรายเดือน', summary: (r) => join(r.prev_month_discharges != null && `จำหน่ายเดือนก่อน ${t(r.prev_month_discharges)}`) } },
  { key: 'pressure', label: 'Pressure sore', pressure: true, cases: { table: 'pressure_sore_incident_records', label: 'รายกรณี', summary: (r) => join(r.hn && `HN ${r.hn}`, r.wound_level && `ระดับ ${r.wound_level}`, r.wound_site, r.diagnosis) },
    monthly: { table: 'pressure_sore_monthly_summaries', label: 'สรุปรายเดือน', summary: (r) => join(r.surveillance_patient_days != null && `วันนอน ${t(r.surveillance_patient_days)}`, r.at_risk_patient_days != null && `วันนอนกลุ่มเสี่ยง ${t(r.at_risk_patient_days)}`) } },
  { key: 'ama', label: 'จำหน่ายไม่สมัครใจ', cases: { table: 'ama_incident_records', label: 'รายกรณี', summary: (r) => join(r.hn && `HN ${r.hn}`, r.ama_reason, r.treatment_right) },
    monthly: { table: 'ama_monthly_summary', label: 'สรุปรายเดือน', summary: (r) => join(r.total_discharges != null && `จำหน่ายทั้งหมด ${t(r.total_discharges)}`) } },
];

const MONTH_TH = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DATE_KEYS = ['audit_date', 'record_date', 'incident_date', 'wound_found_date', 'admit_date', 'audit_month'];
/** เดือน (YYYY-MM ค.ศ.) ของรายการ: จากวันที่/เดือนที่บันทึก · สรุปรายเดือนแบบเก่าเก็บ fiscal_year เป็น พ.ศ. ของปีปฏิทิน */
function periodOf(r: Rec): string | null {
  for (const k of DATE_KEYS) { const v = r[k]; if (typeof v === 'string' && /^\d{4}-\d{2}/.test(v)) return v.slice(0, 7); }
  if (typeof r.month === 'string' && /^\d{4}-\d{2}$/.test(r.month)) return r.month;
  if (r.fiscal_year != null && r.month != null) { const y = Number(r.fiscal_year), m = Number(r.month); if (y > 2400 && m >= 1 && m <= 12) return `${y - 543}-${String(m).padStart(2, '0')}`; }
  return null;
}
const periodLabel = (p: string | null) => (p ? `${MONTH_TH[Number(p.slice(5, 7))]} ${Number(p.slice(0, 4)) + 543}` : '—');
const dateOf = (r: Rec) => DATE_KEYS.map((k) => r[k]).find((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) as string | undefined;
const STATUS: Record<string, { label: string; cls: string }> = {
  approved: { label: 'อนุมัติแล้ว', cls: 'bg-emerald-50 text-emerald-700' },
  pending: { label: 'รออนุมัติ', cls: 'bg-amber-100 text-amber-800' },
  draft: { label: 'ฉบับร่าง', cls: 'bg-slate-100 text-slate-600' },
  rejected: { label: 'ส่งกลับแก้ไข', cls: 'bg-rose-50 text-rose-700' },
};
const canEdit = (r: Rec, approver: boolean) => r.status === 'pending' || r.status === 'draft' || (r.status === 'approved' && approver);

// Audit เวชระเบียน: แสดงชื่อหัวข้อแทนรหัส (s2_1_e → "2.1 E : …")
const AUDIT_SECTION_TITLES: Record<string, string> = { '1': 'ส่วนที่ 1: การบันทึกแรกรับ', '2': 'ส่วนที่ 2: การบันทึกต่อเนื่อง', '3': 'ส่วนที่ 3: การวางแผนจำหน่าย', '4': 'ส่วนที่ 4: การบันทึกวันจำหน่าย', '5': 'ส่วนที่ 5: การให้สารน้ำ/ยาทางหลอดเลือดดำ' };
function fieldLabel(key: string) {
  const n = /^s(\d)_notes$/.exec(key);
  if (n) return `หมายเหตุ ${AUDIT_SECTION_TITLES[n[1]] ?? 'ส่วนที่ ' + n[1]}`;
  const base = labels[key];
  if (!base) return key;
  if (/^\d/.test(base)) return base;
  const sub = /^s(\d)_(\d)_/.exec(key), sec = /^s(\d)_[a-z]/.exec(key);
  return sub ? `${sub[1]}.${sub[2]} ${base}` : sec ? `${sec[1]} ${base}` : base;
}
// อายุ: เด็กแสดง ปี เดือน วัน (age_text) • ผู้ใหญ่แสดงจำนวนปี
const ageText = (r: Rec) => { const full = t(r.age_text); if (full && /[ปีเดือนวัน]/.test(full)) return full; return r.age == null || r.age === '' ? '' : `${r.age} ปี`; };
const readableNotes = (text: string) => text.replace(/\bs\d_[a-z0-9_]+(?=\s*:)/g, (code) => fieldLabel(code));

/** มุมมองอ่านอย่างเดียวของ Audit เวชระเบียน: เรียงส่วนที่ 1–5 ทีละข้อ พร้อมคะแนนและหมายเหตุ */
function AuditView({ r }: { r: Rec }) {
  const notes = auditNotes(r);
  const scoreCls = (v: string) => (v === '' ? 'bg-slate-100 text-slate-400' : v === 'NA' ? 'bg-slate-200 text-slate-600' : v === '4' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700');
  return (
    <div className="space-y-3 text-xs">
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-4">
        {[['วันที่ประเมิน', r.audit_date], ['HN', r.patient_hn], ['โรค', r.disease], ['ผู้ประเมิน', r.auditor_name]].map(([k, v]) => <div key={k}><dt className="font-semibold text-slate-500">{k}</dt><dd className="text-slate-800">{t(v) || '—'}</dd></div>)}
        {t(r.notes) && <div className="sm:col-span-2 lg:col-span-4"><dt className="font-semibold text-slate-500">หมายเหตุ</dt><dd className="whitespace-pre-line text-slate-800">{t(r.notes)}</dd></div>}
      </dl>
      {AUDIT_SECTIONS.map((sec) => (
        <section key={sec.no} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <h4 className="bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-900">{sec.title}</h4>
          {sec.groups.map((g, gi) => (
            <div key={gi}>
              {g.title && <p className="border-t border-slate-100 px-3 pt-2 text-[11px] font-bold text-emerald-800">{g.title}</p>}
              <ul className="divide-y divide-slate-50">
                {g.items.map((it) => { const v = auditScore(r, it.id); return (
                  <li key={it.id} className="flex items-start gap-3 px-3 py-1.5">
                    <span className="min-w-0 flex-1 text-slate-700">{it.label}{notes[it.id] && <span className="mt-0.5 block whitespace-pre-line text-rose-700">⚠️ {notes[it.id]}</span>}</span>
                    <span className={`w-10 shrink-0 rounded-md py-0.5 text-center font-bold ${scoreCls(v)}`}>{v || '—'}</span>
                  </li>
                ); })}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

export default function SubmittedRecordsTab({ departmentId, pressureEnabled = false, canApprove = false, er = false }: { departmentId: string; pressureEnabled?: boolean; canApprove?: boolean; er?: boolean }) {
  const groups = useMemo(() => GROUPS.filter((g) => !g.pressure || pressureEnabled), [pressureEnabled]);
  const [groupKey, setGroupKey] = useState(groups[0].key);
  const [view, setView] = useState<'cases' | 'monthly'>('cases');
  const [period, setPeriod] = useState('all');
  const [status, setStatus] = useState('all');
  const [state, setState] = useState<{ table: string; items: Rec[]; error?: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Rec | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [deleting, setDeleting] = useState<string | null>(null);
  // หัวหน้าหน่วยงาน (ผู้มีสิทธิ์อนุมัติ) ลบรายการที่ส่งซ้ำ/ผิด
  const remove = async (r: Rec) => {
    const label = [periodLabel(periodOf(r)), dateOf(r)?.slice(0, 10), source.summary(r)].filter(Boolean).join(' · ');
    if (!window.confirm(`ลบรายการนี้ถาวร?\n\n${label}\n\nใช้สำหรับรายการที่ส่งซ้ำหรือส่งผิด • ลบแล้วกู้คืนไม่ได้`)) return;
    const id = String(r.id);
    setDeleting(id);
    try {
      const res = await fetch(`/api/review-records/${source.table}/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'ลบไม่สำเร็จ');
      setOpen(null);
      setReloadKey((k) => k + 1);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'ลบไม่สำเร็จ');
    } finally {
      setDeleting(null);
    }
  };

  const group = groups.find((g) => g.key === groupKey) ?? groups[0];
  const source = view === 'monthly' && group.monthly ? group.monthly : group.cases;

  const load = useCallback(async (table: string, signal: AbortSignal) => {
    const items: Rec[] = [];
    for (let offset = 0; offset < 100000; offset += 1000) {
      const r = await fetch(`/api/department-records?${new URLSearchParams({ department_id: departmentId, table, offset: String(offset) })}`, { cache: 'no-store', signal });
      const body = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(body?.items)) throw new Error(body?.error || 'อ่านข้อมูลไม่สำเร็จ');
      items.push(...body.items);
      if (!body.hasMore) break;
    }
    return items;
  }, [departmentId]);

  useEffect(() => {
    const c = new AbortController();
    setState(null); setOpen(null);
    load(source.table, c.signal).then((items) => setState({ table: source.table, items }))
      .catch((e) => { if (!c.signal.aborted) setState({ table: source.table, items: [], error: e.message }); });
    return () => c.abort();
  }, [load, source.table, reloadKey]);

  const items = useMemo(() => (state?.table === source.table ? state.items : []), [state, source.table]);
  const periods = useMemo(() => [...new Set(items.map(periodOf).filter((p): p is string => !!p))].sort().reverse(), [items]);
  const rows = items
    .filter((r) => period === 'all' || periodOf(r) === period)
    .filter((r) => status === 'all' || r.status === status)
    .sort((a, b) => String(periodOf(b) ?? '').localeCompare(String(periodOf(a) ?? '')) || String(dateOf(b) ?? '').localeCompare(String(dateOf(a) ?? '')) || String(b.id).localeCompare(String(a.id)));
  const counts = { pending: items.filter((r) => r.status === 'pending').length, approved: items.filter((r) => r.status === 'approved').length };
  const detailKeys = (fields[source.table] ?? []).filter((k) => k !== 'answers' && k !== 'contributing_factors');

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-bold text-slate-800">ข้อมูลที่ส่งแล้ว</h2>
        <p className="text-xs text-slate-500">ดูรายการที่หน่วยงานบันทึกส่งในระบบ · แก้ไขรายการ <b className="text-amber-700">รออนุมัติ</b> / <b>ฉบับร่าง</b> ได้ตามสิทธิ์ผู้บันทึก · รายการ <b className="text-emerald-700">อนุมัติแล้ว</b> แก้ไขได้เฉพาะหัวหน้าผู้มีสิทธิ์อนุมัติ</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {groups.map((g) => (
            <button key={g.key} type="button" aria-pressed={g.key === group.key} onClick={() => { setGroupKey(g.key); setView('cases'); setPeriod('all'); }}
              className="rounded-xl border border-emerald-200 px-3 py-1.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 aria-pressed:border-emerald-700 aria-pressed:bg-emerald-700 aria-pressed:text-white">{er && g.key === 'readmit' ? 'Revisit' : g.label}</button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-sm">
          {group.monthly && <div role="group" aria-label="ประเภทข้อมูล" className="inline-flex rounded-lg border border-slate-200 p-0.5">
            {([['cases', group.cases.label], ['monthly', group.monthly.label]] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={view === k} onClick={() => { setView(k); setPeriod('all'); }} className="rounded-md px-3 py-1 text-xs font-semibold text-slate-600 aria-pressed:bg-slate-800 aria-pressed:text-white">{l}</button>
            ))}
          </div>}
          <label className="flex items-center gap-1.5 text-xs text-slate-600">เดือน
            <select value={period} onChange={(e) => setPeriod(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs">
              <option value="all">ทุกเดือน</option>
              {periods.map((p) => <option key={p} value={p}>{periodLabel(p)}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs text-slate-600">สถานะ
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs">
              <option value="all">ทั้งหมด</option><option value="pending">รออนุมัติ</option><option value="approved">อนุมัติแล้ว</option><option value="draft">ฉบับร่าง</option>
            </select>
          </label>
          <span className="ml-auto text-xs text-slate-500">ทั้งหมด {items.length} รายการ · รออนุมัติ <b className="text-amber-700">{counts.pending}</b> · อนุมัติแล้ว {counts.approved}</span>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {state === null || state.table !== source.table ? <p className="p-6 text-sm text-slate-500">กำลังโหลดข้อมูล…</p>
          : state.error ? <p role="alert" className="p-4 text-sm text-red-700">{state.error}</p>
          : !rows.length ? <p className="p-6 text-sm text-slate-500">ไม่มีรายการ</p>
          : <div className="max-h-[70vh] overflow-auto"><table className="w-full min-w-[760px] text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-600"><tr>
              <th className="w-28 px-3 py-2 text-left">เดือน</th>
              <th className="w-28 px-3 py-2 text-left">วันที่</th>
              <th className="px-3 py-2 text-left">รายละเอียด</th>
              <th className="w-28 px-3 py-2 text-center">สถานะ</th>
              <th className="w-40 px-3 py-2 text-center">จัดการ</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">{rows.map((r) => {
              const id = String(r.id), st = STATUS[String(r.status)] ?? { label: t(r.status) || '—', cls: 'bg-slate-100 text-slate-600' }, isOpen = open === id;
              return [
                <tr key={id} className="align-top hover:bg-slate-50/60">
                  <td className="px-3 py-2 text-slate-700">{periodLabel(periodOf(r))}</td>
                  <td className="px-3 py-2 text-slate-500">{dateOf(r)?.slice(0, 10) ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-700"><p className="line-clamp-2">{source.summary(r) || <span className="text-slate-400">—</span>}</p></td>
                  <td className="px-3 py-2 text-center"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span></td>
                  <td className="px-3 py-2 text-center">
                    <div className="flex justify-center gap-1.5">
                      <button type="button" onClick={() => setOpen(isOpen ? null : id)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50">{isOpen ? 'ซ่อน' : 'ดู'}</button>
                      {canEdit(r, canApprove) ? <button type="button" onClick={() => setEditing(r)} className={`rounded-lg border px-2.5 py-1 text-xs font-semibold hover:bg-emerald-50 ${r.status === 'approved' ? 'border-amber-500 text-amber-700' : 'border-emerald-600 text-emerald-700'}`} title={r.status === 'approved' ? 'แก้ไขรายการที่อนุมัติแล้ว (หัวหน้าผู้มีสิทธิ์)' : undefined}>แก้ไข</button>
                        : <span className="px-1 py-1 text-xs text-slate-400" title="อนุมัติแล้ว แก้ไขได้เฉพาะหัวหน้าผู้มีสิทธิ์อนุมัติ">🔒</span>}
                      {canApprove && <button type="button" disabled={deleting === String(r.id)} onClick={() => void remove(r)} title="ลบรายการที่ส่งซ้ำหรือส่งผิด (เฉพาะหัวหน้าหน่วยงาน)" className="rounded-lg border border-rose-300 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">{deleting === String(r.id) ? 'กำลังลบ…' : 'ลบ'}</button>}
                    </div>
                  </td>
                </tr>,
                isOpen && <tr key={id + '-d'} className="bg-slate-50/70"><td colSpan={5} className="px-4 py-3">
                  {source.table === 'nursing_chart_audits' ? <AuditView r={r} /> : <>
                  <dl className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
                    {source.table === 'wp_qa_records' && r.wp_name && <div className="min-w-0 sm:col-span-2 lg:col-span-3"><dt className="font-semibold text-slate-500">แนวปฏิบัติ (WP)</dt><dd className="font-semibold text-slate-800">{t(r.wp_name)}</dd></div>}
                    {detailKeys.filter((k) => k in r && k !== 'age_text').map((k) => <div key={k} className="min-w-0"><dt className="font-semibold text-slate-500">{k === 'age' ? 'อายุ' : fieldLabel(k)}</dt><dd className="whitespace-pre-line break-words text-slate-800">{(k === 'age' ? ageText(r) : /_notes$/.test(k) ? readableNotes(t(r[k])) : t(r[k])) || '—'}</dd></div>)}
                  </dl>
                  {(fields[source.table] ?? []).some((k) => k === 'answers' || k === 'contributing_factors') && <p className="mt-2 text-[11px] text-slate-400">ปัจจัยที่ส่งผล ดูได้ในหน้าต่างแก้ไข</p>}
                  </>}
                </td></tr>,
              ];
            })}</tbody>
          </table></div>}
      </section>

      {editing && source.table === 'nursing_chart_audits' && <AuditRecordEditor id={editing.id} title={editing.status === 'approved' ? 'แก้ไขรายการที่อนุมัติแล้ว' : 'แก้ไขรายการก่อนอนุมัติ'} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReloadKey((k) => k + 1); }} />}
      {editing && source.table !== 'nursing_chart_audits' && <PendingRecordEditor title={editing.status === 'approved' ? 'แก้ไขรายการที่อนุมัติแล้ว' : undefined} table={source.table} id={editing.id} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReloadKey((k) => k + 1); }} />}
    </div>
  );
}
