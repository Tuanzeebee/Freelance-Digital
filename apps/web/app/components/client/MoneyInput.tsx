"use client";

import React, { useLayoutEffect, useRef } from 'react';

interface MoneyInputProps {
  /** Plain digits ("8000000"); parseVND reads it as-is. */
  value: string;
  onChange: (digits: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  currency?: string;
  disabled?: boolean;
  /** Marks the field as failing validation; `describedBy` is the id of the element that says why. */
  invalid?: boolean;
  describedBy?: string;
  /** A required field: sets aria-required (the visible marker belongs to the field's label). */
  required?: boolean;
}

// Same grouping as formatVND (vi-VN uses "." for thousands).
const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
// 13 digits: room for the validator to say "too large" instead of silently cutting.
const MAX_DIGITS = 13;

/** Amount field that groups thousands while typing (8000000 → 8.000.000) and keeps
 * the caret after the digit it was behind, so editing mid-number works. */
export default function MoneyInput({ value, onChange, placeholder, ariaLabel, currency = 'VND', disabled, invalid, describedBy, required }: MoneyInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const caretDigits = useRef<number | null>(null);
  const shown = group(value);

  useLayoutEffect(() => {
    const el = ref.current;
    const want = caretDigits.current;
    if (!el || want === null || document.activeElement !== el) return;
    caretDigits.current = null;
    let pos = 0;
    for (let seen = 0; pos < shown.length && seen < want; pos++) {
      if (shown[pos] >= '0' && shown[pos] <= '9') seen++;
    }
    el.setSelectionRange(pos, pos);
  }, [shown]);

  return (
    <div className="relative">
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-required={required || undefined}
        disabled={disabled}
        value={shown}
        onChange={(e) => {
          const raw = e.target.value;
          const caret = e.target.selectionStart ?? raw.length;
          caretDigits.current = raw.slice(0, caret).replace(/\D/g, '').replace(/^0+/, '').length;
          onChange(raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '').replace(/^0$/, '').slice(0, MAX_DIGITS));
        }}
        placeholder={placeholder}
        className={`w-full pl-3.5 pr-[4.5rem] py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border text-sm font-extrabold tabular-nums text-slate-900 dark:text-white outline-none disabled:opacity-60 disabled:cursor-not-allowed ${
          invalid ? 'border-rose-400 dark:border-rose-700 focus:border-rose-500' : 'border-slate-200 dark:border-slate-800 focus:border-blue-500'
        }`}
      />
      <span
        className={`absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-md text-[11px] font-extrabold transition-colors ${
          value ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300'
        }`}
      >
        {currency}
      </span>
    </div>
  );
}
