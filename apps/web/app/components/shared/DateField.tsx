'use client';
// A date typed as dd/MM/yyyy. A native date input follows the browser's language, and no page can change that.
import React, { useState } from 'react';
import { formatDay } from '../../../lib/format';
import { isoDate } from '../../../lib/kycText';

interface DateFieldProps {
  id: string;
  /** YYYY-MM-DD, or empty. */
  value: string;
  /** `valid` is false while the text is not a full, real date. Empty counts as valid: the caller decides if it is required. */
  onChange: (iso: string, valid: boolean) => void;
  className?: string;
}

const masked = (text: string) => {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
};

export default function DateField({ id, value, onChange, className }: DateFieldProps) {
  const [typed, setTyped] = useState<string>();
  const shown = typed ?? (value ? formatDay(value) : '');
  const iso = shown.length === 10 ? isoDate(shown.replace(/\//g, '')) : undefined;
  return <input
    id={id}
    value={shown}
    onChange={e => {
      const next = masked(e.target.value);
      const parsed = next.length === 10 ? isoDate(next.replace(/\//g, '')) : undefined;
      setTyped(next);
      onChange(parsed ?? '', !next || !!parsed);
    }}
    inputMode="numeric"
    placeholder="dd/MM/yyyy"
    maxLength={10}
    autoComplete="off"
    aria-invalid={!!shown && shown.length === 10 && !iso}
    className={className}
  />;
}
