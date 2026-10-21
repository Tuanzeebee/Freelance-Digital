import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface DetailsLayoutProps {
  title: React.ReactNode;
  badges?: React.ReactNode;
  /** Under the title, e.g. a strip of key values. */
  summary?: React.ReactNode;
  onBack?: () => void;
  backLabel?: string;
  /** Tab row between the header and the content. */
  tabs?: React.ReactNode;
  /** Right column on large screens, below the content on small ones. */
  aside?: React.ReactNode;
  children: React.ReactNode;
}

/** A detail page: back link, header card, optional tabs, then content with an optional right column. */
export default function DetailsLayout({ title, badges, summary, onBack, backLabel, tabs, aside, children }: DetailsLayoutProps) {
  return (
    <div className="space-y-6">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
        >
          <ArrowLeft aria-hidden="true" className="w-4 h-4" />
          <span>{backLabel}</span>
        </button>
      )}

      <div className="p-6 rounded-3xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 shadow-sm text-left space-y-3">
        <div className="flex items-center gap-3.5 flex-wrap">
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-snug break-words min-w-0">{title}</h2>
          {badges}
        </div>
        {summary}
      </div>

      {tabs}

      <div className={aside != null ? 'grid grid-cols-1 lg:grid-cols-3 gap-6' : ''}>
        <div className={aside != null ? 'lg:col-span-2 space-y-4 min-w-0' : 'space-y-4'}>{children}</div>
        {aside != null && <div className="space-y-4">{aside}</div>}
      </div>
    </div>
  );
}
