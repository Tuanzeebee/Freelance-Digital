'use client';
// What the client sees of a task board first (plan 2026-10-21-dot2-phan-b, B9): the percentage, how
// many cards sit in each column, the overdue cards and the last milestones of progress.
import React from 'react';

import type { BoardColumn, BoardEvent, BoardSummary } from '../../../lib/boards';
import { formatDate } from '../../../lib/format';
import { ProgressBar } from '../project-ui';

type Lang = 'VN' | 'EN';

const CARD = 'p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 text-left space-y-4';
const H3 = 'text-base font-bold tracking-tight text-slate-900 dark:text-white';

/** One timeline line; the actions are the four the server lets through. */
export function eventText(e: BoardEvent, lang: Lang): string {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const title = e.data.title ?? '';
  switch (e.action) {
    case 'card_created':
      return t(`Tạo thẻ “${title}” ở cột ${e.data.column ?? ''}`, `Created “${title}” in ${e.data.column ?? ''}`);
    case 'card_moved':
      return t(`Chuyển “${title}” từ ${e.data.from ?? ''} sang ${e.data.to ?? ''}`, `Moved “${title}” from ${e.data.from ?? ''} to ${e.data.to ?? ''}`);
    case 'card_done':
      return t(`“${title}” hoàn thành (sang ${e.data.to ?? ''})`, `“${title}” done (moved to ${e.data.to ?? ''})`);
    case 'checklist_checked':
      return t(`Hoàn thành ${(e.data.checked ?? []).join(', ')} ở thẻ “${title}”`, `Checked ${(e.data.checked ?? []).join(', ')} on “${title}”`);
    default:
      return e.action;
  }
}

export default function BoardProgress({ lang, summary, columns, timeline }: { lang: Lang; summary: BoardSummary; columns: BoardColumn[]; timeline: BoardEvent[] }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const empty = summary.units_total === 0;
  return (
    <section aria-label={t('Tiến độ', 'Progress')} className={CARD}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className={H3}>{t('Tiến độ', 'Progress')}</h3>
        <span className="text-xs font-extrabold text-slate-900 dark:text-white">
          {empty ? t('Chưa có thẻ', 'No cards yet') : `${summary.percent}% (${summary.units_done}/${summary.units_total})`}
        </span>
      </div>
      <ProgressBar value={summary.percent} label={t('Tiến độ hoàn thành', 'Completion')} tone={summary.percent >= 100 ? 'emerald' : 'cobalt'} />
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {columns.map((c) => (
          <li key={c.id} className="text-[11px] font-bold text-text-muted">
            {c.name}: {summary.cards_per_column[c.id] ?? 0}
          </li>
        ))}
      </ul>
      {summary.overdue.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-[11px] font-extrabold text-red-600 dark:text-red-400">{t('Quá hạn', 'Overdue')}</h4>
          <ul className="space-y-0.5">
            {summary.overdue.map((o) => (
              <li key={o.card_id} className="text-xs text-slate-700 dark:text-slate-300 break-words">
                {o.title} · {o.due_date}
              </li>
            ))}
          </ul>
        </div>
      )}
      {timeline.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-[11px] font-extrabold text-text-muted uppercase tracking-wider">{t('Dòng thời gian', 'Timeline')}</h4>
          <ul className="space-y-1">
            {timeline.map((e) => (
              <li key={e.id} className="text-xs text-slate-700 dark:text-slate-300 break-words">
                <span className="text-text-muted">{formatDate(e.at, lang)}</span> · {eventText(e, lang)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
