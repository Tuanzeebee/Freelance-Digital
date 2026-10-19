"use client";

import React, { useId } from 'react';
import { HelpCircle } from 'lucide-react';

// A "?" next to a field label: hover, keyboard focus or a tap shows how to fill the field.
// CSS only (group-hover / group-focus-within); Escape takes the focus away, which hides it.
export default function HelpTip({ label, text }: { label: string; text: string }) {
  const id = useId();
  return (
    <span className="relative inline-flex align-middle group normal-case tracking-normal">
      <button
        type="button"
        aria-label={label}
        aria-describedby={id}
        onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
        className="p-0.5 rounded-full text-slate-400 hover:text-blue-600 focus:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 cursor-help"
      >
        <HelpCircle className="w-3.5 h-3.5" aria-hidden />
      </button>
      <span
        id={id}
        role="tooltip"
        className="invisible opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 transition-opacity absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-50 w-64 max-w-[80vw] p-2.5 rounded-xl bg-slate-900 text-white text-[11px] font-semibold leading-relaxed shadow-lg pointer-events-none"
      >
        {text}
      </span>
    </span>
  );
}
