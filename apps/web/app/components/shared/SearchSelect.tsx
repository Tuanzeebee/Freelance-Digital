'use client';

// A select with a search box (WAI-ARIA combobox + listbox): type to filter, arrows to move, Enter
// to pick, Esc to close. Matching ignores case and Vietnamese diacritics ("ha noi" finds "Hà Nội").
import React, { useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

import type { Choice } from '../../../lib/geo';

interface SearchSelectProps {
  /** id of the input, for an outside <label htmlFor>. */
  id: string;
  value: string;
  options: Choice[];
  onChange: (value: string) => void;
  placeholder?: string;
  /** Accessible name of the clear button; the clear button is hidden without it. */
  clearLabel?: string;
  noResults: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export default function SearchSelect({ id, value, options, onChange, placeholder, clearLabel, noResults, disabled, invalid, describedBy }: SearchSelectProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  // A stored value missing from the list (older free text) still shows as itself.
  const selected = options.find(o => o.value === value) ?? (value ? { value, label: value } : undefined);
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return q ? options.filter(o => fold(`${o.label} ${o.value} ${o.hint ?? ''}`).includes(q)) : options;
  }, [options, query]);

  const show = () => {
    if (disabled) return;
    setQuery('');
    setActive(Math.max(0, options.findIndex(o => o.value === value)));
    setOpen(true);
  };
  const pick = (choice: Choice) => { onChange(choice.value); setOpen(false); setQuery(''); };
  const move = (to: number) => {
    const next = Math.min(Math.max(to, 0), shown.length - 1);
    setActive(next);
    listRef.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)?.scrollIntoView?.({ block: 'nearest' });
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { show(); return; }
      move(active + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      if (shown[active]) pick(shown[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation(); // closing the list must not also close a dialog around it (useDialogFocus listens on document)
      setOpen(false);
    }
  };

  return <div className="relative">
    <div className={`flex items-center rounded-xl border bg-bg-secondary ${invalid ? 'border-rose-500' : 'border-border-primary focus-within:border-brand-cobalt/50'} ${disabled ? 'opacity-60' : ''}`}>
      <input id={id} role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" autoComplete="off"
        aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined} aria-invalid={invalid || undefined} aria-describedby={describedBy}
        disabled={disabled} placeholder={selected ? selected.label : placeholder}
        value={open ? query : selected?.label ?? ''}
        onChange={e => { setQuery(e.target.value); setActive(0); if (!open) setOpen(true); }}
        onFocus={show} onClick={() => { if (!open) show(); }} onBlur={() => setOpen(false)} onKeyDown={onKeyDown}
        className="flex-1 min-w-0 px-4 py-2.5 bg-transparent text-xs font-bold text-text-primary placeholder:text-text-muted/70 focus:outline-none" />
      {clearLabel && value && !disabled && <button type="button" aria-label={clearLabel} onMouseDown={e => e.preventDefault()} onClick={() => onChange('')} className="p-1 text-text-muted hover:text-text-primary cursor-pointer"><X className="w-3.5 h-3.5" /></button>}
      <ChevronDown aria-hidden className={`w-4 h-4 mr-3 text-text-muted shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
    </div>
    {open && <ul ref={listRef} id={listId} role="listbox" className="absolute z-30 mt-1 w-full max-h-64 overflow-y-auto rounded-xl border border-border-primary bg-bg-card shadow-xl py-1">
      {shown.map((o, i) => <li key={o.value} id={`${listId}-${i}`} data-index={i} role="option" aria-selected={o.value === value}
        onMouseDown={e => e.preventDefault()} onClick={() => pick(o)} onMouseEnter={() => setActive(i)}
        className={`flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer ${i === active ? 'bg-brand-cobalt/10' : ''} ${o.value === value ? 'font-extrabold text-brand-cobalt' : 'font-semibold text-text-primary'}`}>
        <span className="truncate">{o.label}</span>{o.hint && <span className="text-[10px] text-text-muted shrink-0">{o.hint}</span>}
      </li>)}
      {!shown.length && <li role="presentation" className="px-3 py-2 text-xs text-text-muted">{noResults}</li>}
    </ul>}
  </div>;
}
