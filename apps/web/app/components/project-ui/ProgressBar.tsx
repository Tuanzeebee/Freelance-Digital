import React from 'react';

const BAR = { cobalt: 'bg-brand-cobalt', emerald: 'bg-emerald-500', amber: 'bg-amber-500' } as const;

interface ProgressBarProps {
  /** Percent; clamped to 0–100 and rounded. */
  value: number;
  /** Accessible name of the bar. */
  label: string;
  tone?: keyof typeof BAR;
}

export default function ProgressBar({ value, label, tone = 'cobalt' }: ProgressBarProps) {
  const pct = Math.round(Math.min(100, Math.max(0, value)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden"
    >
      <div className={`h-full rounded-full transition-all ${BAR[tone]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}
