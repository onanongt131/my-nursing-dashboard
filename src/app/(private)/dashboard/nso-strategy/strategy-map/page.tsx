'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { fetchKpis } from '@/lib/kpiReportClient';
import { fmtNum, kpiResult } from '@/lib/kpiPerformance';
import type { PlanDoc, PlanKpi } from '@/lib/planSeed';
import { PERSPECTIVES, defaultPerspective, type Perspective, type StrategyMapDoc } from '@/lib/strategyMapSeed';

const YEARS = [2570, 2569, 2568, 2567, 2566, 2565];
const TONE: Record<number, { border: string; chip: string; line: string }> = {
  1: { border: 'border-l-violet-600', chip: 'bg-violet-600', line: '#7c3aed' },
  2: { border: 'border-l-orange-500', chip: 'bg-orange-500', line: '#f97316' },
  3: { border: 'border-l-green-600', chip: 'bg-green-600', line: '#16a34a' },
  4: { border: 'border-l-cyan-600', chip: 'bg-cyan-600', line: '#0891b2' },
  5: { border: 'border-l-pink-600', chip: 'bg-pink-600', line: '#db2777' },
};
const BAND: Record<Perspective, string> = { result: 'bg-amber-50/70 border-amber-200', customer: 'bg-sky-50/60 border-sky-200', process: 'bg-emerald-50/60 border-emerald-200', learning: 'bg-violet-50/50 border-violet-200' };
const VISION = 'vision';

type Node = { code: string; name: string; strategy: number; strategyName: string; perspective: Perspective; kpis: { k: PlanKpi; status: 'pass' | 'fail' | 'nodata' | 'new'; text: string }[] };
type Path = { from: string; to: string; d: string; color: string };

export default function StrategyMapPage() {
  const [plan, setPlan] = useState<PlanDoc | null>(null);
  const [map, setMap] = useState<StrategyMapDoc | null>(null);
  const [meta, setMeta] = useState({ canEdit: false, ready: true, source: 'seed', status: 'draft' });
  const [kpis, setKpis] = useState<Map<number, any>>(new Map());
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new Map<string, HTMLElement>());
  const [paths, setPaths] = useState<Path[]>([]);

  useEffect(() => {
    const get = (key: string) => fetch(`/api/nso-documents?key=${key}`, { cache: 'no-store' }).then(async (r) => { const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b.error || 'โหลดข้อมูลไม่สำเร็จ'); return b; });
    Promise.all([get('plan'), get('strategy_map')]).then(([p, m]) => {
      setPlan(p.content); setMap(m.content);
      setMeta({ canEdit: !!m.canEdit, ready: !!m.ready, source: m.source, status: p.status });
    }).catch((e) => setError(e.message));
    fetchKpis().then(({ data }) => setKpis(new Map((data ?? []).map((k) => [Number(k.id), k]))));
  }, []);

  const nodes = useMemo<Node[]>(() => (plan && map ? plan.strategies.flatMap((s) => s.subs.map((u) => ({
    code: u.code, name: u.name, strategy: s.no, strategyName: s.name,
    perspective: map.perspectives[u.code] ?? defaultPerspective(u.code),
    kpis: u.kpis.map((k) => {
      if (!k.kpiIds?.length) return { k, status: 'new' as const, text: '' };
      const hits = k.kpiIds.map((id) => { const x = kpis.get(id); return x ? YEARS.map((y) => ({ y, r: kpiResult(x, y) })).find((h) => h.r) ?? null : null; }).filter(Boolean) as { y: number; r: { value: number; pass: boolean } }[];
      if (!hits.length) return { k, status: 'nodata' as const, text: '' };
      return { k, status: hits.every((h) => h.r.pass) ? 'pass' as const : 'fail' as const, text: `${hits.map((h) => fmtNum(h.r.value)).join(' / ')} (ปีงบ ${Math.max(...hits.map((h) => h.y))})` };
    }),
  }))) : []), [plan, map, kpis]);
  const codes = useMemo(() => new Set(nodes.map((n) => n.code)), [nodes]);
  // ลิงก์ที่ใช้ได้ + กลยุทธ์ในชั้นผลลัพธ์ส่งผลต่อวิสัยทัศน์
  const links = useMemo<[string, string][]>(() => [
    ...(map?.links ?? []).filter(([a, b]) => codes.has(a) && codes.has(b)),
    ...nodes.filter((n) => n.perspective === 'result').map((n) => [n.code, VISION] as [string, string]),
  ], [map, nodes, codes]);

  // เส้นทางเหตุ–ผลทั้งหมดที่เชื่อมกับกล่องที่เลือก (ทั้งต้นทางและปลายทาง)
  const related = useMemo(() => {
    if (!selected) return null;
    const walk = (start: string, dir: 0 | 1) => { const seen = new Set<string>([start]); const stack = [start]; while (stack.length) { const c = stack.pop()!; for (const l of links) if (l[dir] === c && !seen.has(l[1 - dir])) { seen.add(l[1 - dir]); stack.push(l[1 - dir]); } } return seen; };
    return new Set([...walk(selected, 0), ...walk(selected, 1)]);
  }, [selected, links]);

  const measure = useCallback(() => {
    const board = boardRef.current; if (!board) return;
    const base = board.getBoundingClientRect();
    const box = (code: string) => { const el = nodeRefs.current.get(code); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }; };
    const out: Path[] = [];
    for (const [from, to] of links) {
      const a = box(from), b = box(to); if (!a || !b) continue;
      const color = TONE[nodes.find((n) => n.code === from)?.strategy ?? 1]?.line ?? '#64748b';
      let d: string;
      if (a.y > b.y + b.h - 4) { // ต้นเหตุอยู่ชั้นล่าง → ขึ้นไปหาผลลัพธ์
        const x1 = a.x + a.w / 2, y1 = a.y, x2 = b.x + b.w / 2, y2 = b.y + b.h, my = (y1 + y2) / 2;
        d = `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2 + 6}`;
      } else { // ชั้นเดียวกัน → โค้งด้านบน
        const left = a.x < b.x, x1 = left ? a.x + a.w : a.x, x2 = left ? b.x : b.x + b.w, y1 = a.y + a.h / 2, y2 = b.y + b.h / 2;
        d = `M${x1},${y1} C${(x1 + x2) / 2},${Math.min(y1, y2) - 40} ${(x1 + x2) / 2},${Math.min(y1, y2) - 40} ${x2 + (left ? -6 : 6)},${y2}`;
      }
      out.push({ from, to, d, color });
    }
    setPaths(out);
  }, [links, nodes]);
  useLayoutEffect(() => { measure(); }, [measure]);
  useEffect(() => {
    const board = boardRef.current; if (!board) return;
    const ro = new ResizeObserver(() => measure()); ro.observe(board);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [measure]);

  const save = async (next: StrategyMapDoc) => {
    setSaving(true); setError('');
    try {
      const r = await fetch('/api/nso-documents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'strategy_map', content: next, status: 'draft' }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || 'บันทึกไม่สำเร็จ');
      setMap(next); setEditing(false); setMeta((m) => ({ ...m, source: 'saved' }));
    } catch (e) { setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setSaving(false); }
  };

  if (!plan || !map) return <div className="p-8 text-center text-sm text-gray-400">{error || 'กำลังโหลด…'}</div>;
  const sel = nodes.find((n) => n.code === selected) ?? null;
  const setRef = (code: string) => (el: HTMLElement | null) => { if (el) nodeRefs.current.set(code, el); else nodeRefs.current.delete(code); };
  const dim = (code: string) => related && !related.has(code);
  const canEdit = meta.canEdit && meta.ready;

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/40 via-gray-50 to-amber-50/20 px-4 pb-14 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-5 pt-4">
        <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#062a2b] via-[#083334] to-emerald-900 p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-100">แผนยุทธศาสตร์ {plan.period}</span>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${meta.status === 'approved' ? 'bg-emerald-400 text-emerald-950' : 'bg-amber-300 text-amber-950'}`}>{meta.status === 'approved' ? '✓ แผนรับรองแล้ว' : 'ร่าง เพื่อพิจารณา'}</span>
            {canEdit && <button type="button" onClick={() => setEditing(true)} className="rounded-full border border-white/30 px-3 py-1 text-xs font-semibold hover:bg-white/10">แก้ไขแผนผัง</button>}
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-4xl">Strategy Map</h1>
          <p className="mt-1 max-w-3xl text-sm text-emerald-100/80">แผนที่ยุทธศาสตร์แบบ Balanced Scorecard — กลยุทธ์ 4 มุมมอง เชื่อมกันด้วยความเป็นเหตุและผล จากการพัฒนาบุคลากรและระบบ (ล่าง) สู่ผลลัพธ์องค์กรและวิสัยทัศน์ (บน)</p>
          <p className="mt-3 text-[11px] text-emerald-200/60">กดกล่องกลยุทธ์เพื่อดูเส้นทางเหตุ–ผลและตัวชี้วัด · {meta.source === 'seed' ? 'การจัดมุมมองและเส้นเชื่อมเป็นร่างตั้งต้น' : 'ปรับแผนผังแล้ว'}</p>
        </header>

        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {meta.canEdit && !meta.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">ยังไม่มีตารางเอกสาร — รันไฟล์ <code className="font-mono">supabase/nso_documents.sql</code> แล้วรีเฟรช จึงจะแก้ไขแผนผังได้</p>}

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div ref={boardRef} className="relative space-y-3 overflow-hidden rounded-3xl border border-gray-100 bg-white p-3 shadow-sm sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
            {/* เส้นเหตุ–ผล */}
            <svg aria-hidden className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible">
              <defs>{Object.entries(TONE).map(([no, t]) => <marker key={no} id={`arrow-${no}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill={t.line} /></marker>)}</defs>
              {paths.map((p) => {
                const no = nodes.find((n) => n.code === p.from)?.strategy ?? 1;
                const on = !related || (related.has(p.from) && related.has(p.to));
                return <path key={`${p.from}-${p.to}`} d={p.d} fill="none" stroke={p.color} strokeWidth={on && related ? 2.5 : 1.5} strokeOpacity={on ? (related ? 0.95 : 0.45) : 0.08} markerEnd={`url(#arrow-${no})`} />;
              })}
            </svg>

            {/* วิสัยทัศน์ */}
            <div className="relative z-10 flex justify-center pb-2">
              <div ref={setRef(VISION)} className={`max-w-xl rounded-2xl bg-gradient-to-r from-[#083334] to-emerald-800 px-6 py-3 text-center text-white shadow-md transition ${dim(VISION) ? 'opacity-30' : ''}`}>
                <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-300">วิสัยทัศน์</p>
                <p className="whitespace-pre-line text-sm font-bold leading-snug sm:text-base">{plan.vision}</p>
              </div>
            </div>

            {PERSPECTIVES.map((p) => {
              const list = nodes.filter((n) => n.perspective === p.key);
              return (
                <section key={p.key} className={`relative grid grid-cols-1 gap-3 rounded-2xl border p-3 md:grid-cols-[150px_minmax(0,1fr)] ${BAND[p.key]}`}>
                  <div className="relative z-10">
                    <p className="text-sm font-black text-gray-900">{p.title}</p>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">{p.en}</p>
                    <p className="mt-1 hidden text-[11px] text-gray-500 md:block">{p.question}</p>
                  </div>
                  <div className="flex flex-wrap items-stretch justify-center gap-3 py-2">
                    {list.length ? list.map((n) => {
                      const pass = n.kpis.filter((x) => x.status === 'pass').length, fail = n.kpis.filter((x) => x.status === 'fail').length;
                      return (
                        <button key={n.code} ref={setRef(n.code)} type="button" onClick={() => setSelected(selected === n.code ? null : n.code)} aria-pressed={selected === n.code}
                          className={`relative z-10 w-52 rounded-xl border border-gray-200 border-l-4 bg-white p-3 text-left shadow-sm transition hover:shadow-md ${TONE[n.strategy]?.border ?? ''} ${selected === n.code ? 'ring-2 ring-emerald-700 ring-offset-1' : ''} ${dim(n.code) ? 'opacity-25' : ''}`}>
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${TONE[n.strategy]?.chip ?? 'bg-gray-500'}`}>กลยุทธ์ {n.code}</span>
                          <p className="mt-1.5 line-clamp-3 text-xs font-semibold leading-snug text-gray-800">{n.name}</p>
                          <p className="mt-2 flex items-center gap-1.5 text-[10px] text-gray-500">
                            <span>{n.kpis.length} KPI</span>
                            {pass > 0 && <span className="rounded bg-emerald-100 px-1 font-bold text-emerald-700">✓{pass}</span>}
                            {fail > 0 && <span className="rounded bg-rose-100 px-1 font-bold text-rose-700">✗{fail}</span>}
                          </p>
                        </button>
                      );
                    }) : <p className="self-center text-xs text-gray-400">ยังไม่มีกลยุทธ์ในมุมมองนี้</p>}
                  </div>
                </section>
              );
            })}
          </div>

          {/* รายละเอียดกลยุทธ์ที่เลือก */}
          <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
            {sel ? (
              <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
                <div className={`px-4 py-3 text-white ${TONE[sel.strategy]?.chip ?? 'bg-gray-600'}`}>
                  <p className="text-[11px] opacity-90">ยุทธศาสตร์ที่ {sel.strategy} · {sel.strategyName}</p>
                  <p className="font-bold leading-snug">กลยุทธ์ {sel.code} {sel.name}</p>
                </div>
                <div className="space-y-3 p-4 text-sm">
                  <p className="text-xs text-gray-500">มุมมอง: <strong className="text-gray-800">{PERSPECTIVES.find((p) => p.key === sel.perspective)?.title}</strong></p>
                  <div>
                    <p className="text-xs font-bold text-gray-600">ตัวชี้วัด</p>
                    <ul className="mt-1 space-y-1.5">{sel.kpis.map((x, i) => (
                      <li key={i} className="rounded-lg border border-gray-100 px-2.5 py-1.5 text-xs">
                        <p className="text-gray-800">{x.k.name}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2"><span className="rounded bg-emerald-50 px-1.5 font-bold text-emerald-800">เป้า {x.k.target}</span>
                          <span className={x.status === 'pass' ? 'font-bold text-emerald-700' : x.status === 'fail' ? 'font-bold text-rose-600' : 'text-gray-400'}>{x.status === 'new' ? 'ตัวชี้วัดใหม่' : x.status === 'nodata' ? 'ยังไม่มีผล' : x.text}</span></p>
                      </li>))}</ul>
                  </div>
                  {[['ได้รับผลจาก (ต้นเหตุ)', links.filter((l) => l[1] === sel.code).map((l) => l[0])], ['ส่งผลต่อ', links.filter((l) => l[0] === sel.code).map((l) => l[1])]].map(([label, list]) => (
                    <div key={label as string}>
                      <p className="text-xs font-bold text-gray-600">{label}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">{(list as string[]).length ? (list as string[]).map((c) => <button key={c} type="button" onClick={() => c !== VISION && setSelected(c)} className="rounded-md border border-gray-200 px-2 py-0.5 text-xs font-semibold text-gray-700 hover:bg-gray-50">{c === VISION ? 'วิสัยทัศน์' : `กลยุทธ์ ${c}`}</button>) : <span className="text-xs text-gray-400">—</span>}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-5 text-sm text-gray-500">กดที่กล่องกลยุทธ์ในแผนผังเพื่อดูตัวชี้วัด ผลล่าสุด และกลยุทธ์ที่เป็นต้นเหตุ/ได้รับผล</div>
            )}
            <div className="rounded-2xl border border-gray-100 bg-white p-4 text-xs text-gray-600 shadow-sm">
              <p className="font-bold text-gray-800">ยุทธศาสตร์</p>
              <ul className="mt-2 space-y-1.5">{plan.strategies.map((s) => <li key={s.no} className="flex items-center gap-2"><span className={`h-3 w-3 shrink-0 rounded ${TONE[s.no]?.chip ?? 'bg-gray-400'}`} />{s.no} {s.name}</li>)}</ul>
              <p className="mt-3 text-gray-500">ลูกศร = ความเป็นเหตุและผล (สีตามยุทธศาสตร์ของต้นเหตุ) · ✓ ผ่านเป้า ✗ ไม่ผ่าน (ผลล่าสุดจาก KPI ในระบบ)</p>
              <Link href="/dashboard/nso-strategy/plan" className="mt-3 inline-block font-semibold text-emerald-700 hover:underline">ดูแผนยุทธศาสตร์ฉบับเต็ม →</Link>
            </div>
          </aside>
        </div>
      </div>
      {editing && createPortal(<MapEditor nodes={nodes} map={map} saving={saving} error={error} onClose={() => { setEditing(false); setError(''); }} onSave={save} />, document.body)}
    </div>
  );
}

function MapEditor({ nodes, map, saving, error, onClose, onSave }: { nodes: Node[]; map: StrategyMapDoc; saving: boolean; error: string; onClose: () => void; onSave: (m: StrategyMapDoc) => void }) {
  const [persp, setPersp] = useState<Record<string, Perspective>>(() => Object.fromEntries(nodes.map((n) => [n.code, n.perspective])));
  const [linksText, setLinksText] = useState(map.links.map(([a, b]) => `${a} > ${b}`).join('\n'));
  const [localErr, setLocalErr] = useState('');
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [onClose]);
  const submit = () => {
    setLocalErr('');
    const codes = new Set(nodes.map((n) => n.code)), links: [string, string][] = [];
    for (const [i, raw] of linksText.split('\n').map((l) => l.trim()).filter(Boolean).entries()) {
      const m = raw.match(/^(\d{1,2}\.\d{1,2})\s*[>→-]+\s*(\d{1,2}\.\d{1,2})$/);
      if (!m) return setLocalErr(`บรรทัดที่ ${i + 1}: ใช้รูปแบบ 4.1 > 1.1`);
      if (!codes.has(m[1]) || !codes.has(m[2])) return setLocalErr(`บรรทัดที่ ${i + 1}: ไม่พบกลยุทธ์ ${!codes.has(m[1]) ? m[1] : m[2]} ในแผน`);
      if (m[1] === m[2]) return setLocalErr(`บรรทัดที่ ${i + 1}: ต้นเหตุและผลลัพธ์ต้องต่างกัน`);
      if (!links.some(([a, b]) => a === m[1] && b === m[2])) links.push([m[1], m[2]]);
    }
    onSave({ perspectives: persp, links });
  };
  return (
    <div role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-3">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-[#083334] px-5 py-3 text-white"><h2 className="font-bold">แก้ไข Strategy Map</h2><button type="button" aria-label="ปิด" onClick={onClose} className="rounded-full px-2 text-2xl leading-none hover:bg-white/10">×</button></header>
        <div className="grid grid-cols-1 gap-5 overflow-y-auto px-5 py-4 md:grid-cols-2">
          <div>
            <p className="text-xs font-bold text-gray-600">มุมมองของแต่ละกลยุทธ์</p>
            <ul className="mt-2 space-y-1.5">{nodes.map((n) => (
              <li key={n.code} className="flex items-center gap-2 text-xs">
                <span className="w-10 shrink-0 font-bold text-gray-700">{n.code}</span>
                <span className="min-w-0 flex-1 truncate text-gray-600" title={n.name}>{n.name}</span>
                <select value={persp[n.code]} onChange={(e) => setPersp((p) => ({ ...p, [n.code]: e.target.value as Perspective }))} className="rounded border border-gray-200 px-1.5 py-1 text-xs">
                  {PERSPECTIVES.map((p) => <option key={p.key} value={p.key}>{p.title}</option>)}
                </select>
              </li>))}</ul>
          </div>
          <label className="block text-xs font-bold text-gray-600">ความเป็นเหตุและผล <span className="font-normal text-gray-400">(บรรทัดละ 1 เส้น: ต้นเหตุ &gt; ผลลัพธ์ เช่น 4.1 &gt; 1.2)</span>
            <textarea rows={18} value={linksText} onChange={(e) => setLinksText(e.target.value)} className="mt-2 w-full rounded-lg border border-gray-200 px-3 py-2 font-mono text-xs focus:border-emerald-600 focus:outline-none" />
            <span className="mt-1 block font-normal text-gray-400">กลยุทธ์ในมุมมอง &quot;ผลลัพธ์องค์กร&quot; เชื่อมกับวิสัยทัศน์ให้อัตโนมัติ</span>
          </label>
          {(localErr || error) && <p role="alert" className="text-sm text-red-700 md:col-span-2">{localErr || error}</p>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-gray-100 px-5 py-3">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-gray-200 px-4 py-2 text-sm">ยกเลิก</button>
          <button type="button" onClick={submit} disabled={saving} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </footer>
      </div>
    </div>
  );
}
