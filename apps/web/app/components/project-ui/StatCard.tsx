import React from 'react';
import type { LucideIcon } from 'lucide-react';

export type Tone = 'cobalt' | 'emerald' | 'amber' | 'violet';

const ICON: Record<Tone, string> = {
  cobalt: 'text-brand-cobalt',
  emerald: 'text-emerald-500',
  amber: 'text-amber-500',
  violet: 'text-violet-500',
};

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon: LucideIcon;
  tone?: Tone;
}

/** One headline number: uppercase label with an icon, the value, and an optional sub line. */
export default function StatCard({ label, value, sub, icon: Icon, tone = 'cobalt' }: StatCardProps) {
  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#121824] border border-border-primary/60 shadow-sm">
      <div className="flex items-center justify-between text-text-muted mb-2">
        <span className="text-[11px] font-extrabold uppercase tracking-wider">{label}</span>
        <Icon aria-hidden="true" className={`w-4 h-4 ${ICON[tone]}`} />
      </div>
      <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{value}</p>
      {sub != null && <p className="text-[10px] text-text-muted mt-1">{sub}</p>}
    </div>
  );
}
