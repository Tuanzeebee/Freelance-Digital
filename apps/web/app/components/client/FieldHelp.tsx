'use client';
// "?" next to a job wizard label (ADR-059 §4.1): what the field is, why it matters, how to fill it,
// an example. Free. Fields the AI can suggest also link to Smart Assist, which still asks before
// spending Credits. Non-modal: Escape or a click outside closes it and focus returns to the button.
import React, { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle, Sparkles } from 'lucide-react';

import { AI_SUGGESTABLE, JOB_FIELD_HELP, type HelpField } from '@/lib/jobFieldHelp';

interface Props {
  field: HelpField;
  lang: 'VN' | 'EN';
  /** The field's visible label, for the button's accessible name. */
  label: string;
  /** Opens Smart Assist; the link shows only for AI_SUGGESTABLE fields. */
  onAskAi?: () => void;
  /** Credit cost of Smart Assist, from the plans catalog. */
  aiCost?: number;
}

export default function FieldHelp({ field, lang, label, onAskAi, aiCost }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const h = JOB_FIELD_HELP[field][lang];
  const vn = lang === 'VN';

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const close = () => { setOpen(false); btn.current?.focus(); };
  const rows: [string, string][] = vn
    ? [['Là gì?', h.what], ['Vì sao cần?', h.why], ['Điền thế nào?', h.how], ['Ví dụ', h.example]]
    : [['What is it?', h.what], ['Why it matters', h.why], ['How to fill it', h.how], ['Example', h.example]];

  return (
    <span ref={box} className="relative inline-flex align-middle normal-case tracking-normal"
      onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <button
        ref={btn}
        type="button"
        aria-label={vn ? `Giải thích: ${label}` : `About: ${label}`}
        aria-expanded={open}
        aria-controls={id}
        // Inside a <label>: keep the click from focusing the field.
        onClick={(e) => { e.preventDefault(); setOpen((o) => !o); }}
        className="ml-1 inline-flex items-center justify-center w-5 h-5 rounded-full text-slate-400 hover:text-blue-600 focus-visible:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-500 cursor-pointer"
      >
        <HelpCircle className="w-3.5 h-3.5" aria-hidden />
      </button>
      {open && (
        <span
          id={id}
          role="dialog"
          aria-label={label}
          className="absolute left-0 top-6 z-30 w-[min(20rem,calc(100vw-2rem))] p-3.5 rounded-xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-700 shadow-lg text-left space-y-2"
          onClick={(e) => e.preventDefault()}
        >
          {rows.map(([k, v]) => (
            <span key={k} className="block">
              <span className="block text-[11px] font-extrabold text-slate-500 dark:text-slate-400">{k}</span>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-200 leading-relaxed">{v}</span>
            </span>
          ))}
          {onAskAi && AI_SUGGESTABLE.has(field) && (
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); setOpen(false); onAskAi(); }}
              className="inline-flex items-center gap-1.5 pt-1 text-xs font-extrabold text-blue-600 dark:text-blue-400 hover:underline underline-offset-[3px] cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden />
              {vn
                ? `Để AI gợi ý${aiCost ? ` (${aiCost} Credit)` : ''}`
                : `Let AI suggest${aiCost ? ` (${aiCost} Credits)` : ''}`}
            </button>
          )}
        </span>
      )}
    </span>
  );
}
