import React from 'react';

export interface CardMeta {
  label: string;
  value: React.ReactNode;
}

interface ProjectCardProps {
  title: React.ReactNode;
  /** Small mono chip next to the title, e.g. a short id. */
  chip?: string;
  description?: React.ReactNode;
  badges?: React.ReactNode;
  /** Up to four labelled values in the middle strip. */
  meta?: CardMeta[];
  tags?: string[];
  actions?: React.ReactNode;
  children?: React.ReactNode;
}

/** A list card: title row with badges, a strip of up to four values, then tags and actions. */
export default function ProjectCard({ title, chip, description, badges, meta, tags, actions, children }: ProjectCardProps) {
  return (
    <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 shadow-sm hover:border-brand-cobalt/40 transition-all text-left space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight break-words min-w-0">{title}</h3>
            {chip && (
              <span className="font-mono text-[10px] font-bold text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                {chip}
              </span>
            )}
          </div>
          {description != null && <p className="text-xs text-text-muted line-clamp-2 font-medium break-words">{description}</p>}
        </div>
        {badges != null && <div className="flex items-center gap-2 shrink-0 flex-wrap">{badges}</div>}
      </div>

      {meta && meta.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800/60">
          {meta.map((m) => (
            <div key={m.label} className="min-w-0">
              <p className="text-[9px] font-extrabold text-text-muted uppercase tracking-wider">{m.label}</p>
              <div className="text-xs font-bold text-slate-900 dark:text-white break-words">{m.value}</div>
            </div>
          ))}
        </div>
      )}

      {children}

      {((tags && tags.length > 0) || actions != null) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {tags?.map((tag) => (
              <span key={tag} className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {tag}
              </span>
            ))}
          </div>
          {actions != null && <div className="flex items-center gap-2.5 shrink-0 flex-wrap">{actions}</div>}
        </div>
      )}
    </div>
  );
}
