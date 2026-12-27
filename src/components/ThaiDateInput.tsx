'use client';

import React, { useRef, useState } from 'react';
import { formatThaiDate, parseThaiDate } from '@/lib/thaiDate';

/** ช่องวันที่แบบไทย: แสดง/พิมพ์เป็น "28 ต.ค. 2571" หรือ 28/10/2571 · ปุ่ม 📅 เลือกจากปฏิทิน · ค่าที่ส่งออกเป็น ISO (ค.ศ.) */
export default function ThaiDateInput({ value, onChange, className = '', ariaLabel }: { value: string; onChange: (iso: string) => void; className?: string; ariaLabel?: string }) {
  const [text, setText] = useState<string | null>(null); // null = ไม่ได้กำลังพิมพ์
  const [bad, setBad] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const commit = () => {
    if (text === null) return;
    const iso = parseThaiDate(text);
    if (iso === null) { setBad(true); return; }
    setBad(false); setText(null);
    if (iso !== value) onChange(iso);
  };
  return (
    <span className="relative flex items-center">
      <input type="text" value={text ?? (value ? formatThaiDate(value) : '')} placeholder="วว/ดด/ปปปป" aria-label={ariaLabel} aria-invalid={bad || undefined}
        title={bad ? 'รูปแบบวันที่ไม่ถูกต้อง เช่น 28/10/2571 หรือ 28 ต.ค. 2571' : 'พิมพ์ เช่น 28/10/2571 หรือ 28 ต.ค. 2571'}
        onFocus={() => setText(value ? formatThaiDate(value) : '')} onChange={(e) => { setText(e.target.value); setBad(false); }}
        onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(null); setBad(false); } }}
        className={`${className} pr-6 ${bad ? '!bg-rose-50 !text-rose-700 ring-1 ring-rose-300' : ''}`} />
      <button type="button" tabIndex={-1} aria-label="เลือกจากปฏิทิน" onClick={() => { const p = picker.current; if (!p) return; try { p.showPicker(); } catch { p.focus(); p.click(); } }}
        className="absolute right-0.5 text-[11px] opacity-50 hover:opacity-100">📅</button>
      <input ref={picker} type="date" tabIndex={-1} aria-hidden value={value} onChange={(e) => { setText(null); setBad(false); onChange(e.target.value); }} className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0" />
    </span>
  );
}
