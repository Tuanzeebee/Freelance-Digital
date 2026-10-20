import React from 'react';

export interface FilterTab<T extends string> {
  id: T;
  label: string;
  /** Shown as a pill; left out when unknown (e.g. still loading). */
  count?: number;
}

interface FilterTabsProps<T extends string> {
  tabs: FilterTab<T>[];
  active: T;
  onChange: (id: T) => void;
  ariaLabel: string;
}

/** Segmented filter of a list. The list below is not a tabpanel, so the tabs carry only aria-selected. */
export default function FilterTabs<T extends string>({ tabs, active, onChange, ariaLabel }: FilterTabsProps<T>) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-900/60 rounded-xl overflow-x-auto scrollbar-none max-w-full">
      {tabs.map((tab) => {
        const on = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(tab.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              on
                ? 'bg-white dark:bg-[#161F2E] text-brand-cobalt shadow-sm border border-slate-200/50 dark:border-slate-700/50'
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            <span>{tab.label}</span>
            {tab.count != null && (
              <span className={`px-1.5 rounded-full text-[9px] ${on ? 'bg-brand-cobalt/10 text-brand-cobalt' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}`}>
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
