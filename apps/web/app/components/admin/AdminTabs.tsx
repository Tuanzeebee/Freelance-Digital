'use client';
import React, { useId } from 'react';
import { motion } from 'motion/react';

interface AdminTabsProps<T extends string> {
  tabs: { id: T; label: string; count?: number }[];
  active: T;
  onChange: (id: T) => void;
  ariaLabel: string;
}

/** FilterTabs on the admin surfaces: same tablist semantics, the selection slides between tabs. */
export default function AdminTabs<T extends string>({ tabs, active, onChange, ariaLabel }: AdminTabsProps<T>) {
  // One indicator per instance, so two tab rows on a page do not trade it.
  const group = useId();
  return (
    <div role="tablist" aria-label={ariaLabel} className="inline-flex max-w-full items-center gap-0.5 p-1 rounded-xl border border-adm-line bg-adm-raised overflow-x-auto scrollbar-none">
      {tabs.map((tab) => {
        const on = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(tab.id)}
            className={`relative shrink-0 flex items-center gap-1.5 h-8 px-3 rounded-lg text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adm-accent ${
              on ? 'text-adm-ink' : 'text-adm-muted hover:text-adm-ink'
            }`}
          >
            {on && (
              <motion.span
                layoutId={`adm-tab-${group}`}
                aria-hidden
                className="absolute inset-0 rounded-lg bg-adm-surface border border-adm-line shadow-[0_1px_2px_rgba(2,8,23,0.08)]"
                transition={{ type: 'spring', stiffness: 520, damping: 42 }}
              />
            )}
            <span className="relative">{tab.label}</span>
            {tab.count != null && (
              <span className={`relative px-1.5 rounded-md font-mono text-[11px] ${on ? 'bg-adm-accent-soft text-adm-accent-ink' : 'text-adm-muted'}`}>{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
