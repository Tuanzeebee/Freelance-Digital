import React, { useId } from 'react';

export interface ChoiceChip<T extends string | number> {
  value: T;
  label: string;
  description?: string;
  /** This chip alone cannot be picked (e.g. a date outside the allowed range). */
  disabled?: boolean;
}

interface ChoiceChipsProps<T extends string | number> {
  /** Names the field the chips fill in, e.g. "Chọn nhanh ngày nghiệm thu milestone 1". */
  ariaLabel: string;
  options: ChoiceChip<T>[];
  /** The field's current value; the chip with the same value is shown pressed. */
  value?: T | null;
  onPick: (value: T) => void;
  disabled?: boolean;
}

/** Quick picks next to a field: picking one only sets the field, which stays editable by hand. */
export default function ChoiceChips<T extends string | number>({ ariaLabel, options, value, onPick, disabled }: ChoiceChipsProps<T>) {
  const descriptionId = useId();
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap gap-1.5 mt-1.5">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            disabled={disabled || o.disabled}
            aria-pressed={on}
            aria-label={o.description ? o.label : undefined}
            aria-describedby={o.description ? `${descriptionId}-${o.value}` : undefined}
            onClick={() => onPick(o.value)}
            className={`px-2.5 py-1 rounded-full border text-[11px] font-bold cursor-pointer disabled:cursor-default disabled:opacity-50 ${
              on ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white' : 'border-slate-200 dark:border-slate-700 text-text-muted hover:text-text-primary'
            }`}
          >
            {o.label}
            {o.description && <small id={`${descriptionId}-${o.value}`}>{o.description}</small>}
          </button>
        );
      })}
    </div>
  );
}
