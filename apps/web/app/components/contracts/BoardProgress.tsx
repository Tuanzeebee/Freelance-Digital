'use client';
// What the client sees of a task board first (plan 2026-10-21-dot2-phan-b, B9): the percentage, how
// many cards sit in each column, the overdue cards and the last milestones of progress.
import React from 'react';
import { CalendarDays, CircleCheck, Files, Hourglass, ListTodo } from 'lucide-react';

import type { BoardColumn, BoardEvent, BoardSummary } from '../../../lib/boards';
import { formatDate } from '../../../lib/format';
import { formatDeadline } from '../../../lib/jobs';
import { ProgressBar } from '../project-ui';
import styles from './board.module.css';

type Lang = 'VN' | 'EN';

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

export default function BoardProgress({ lang, summary, columns }: { lang: Lang; summary: BoardSummary; columns: BoardColumn[] }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const empty = summary.units_total === 0;
  const total = columns.reduce((n, col) => n + (summary.cards_per_column[col.id] ?? col.cards.length), 0);
  const done = columns.filter((col) => col.is_done).reduce((n, col) => n + (summary.cards_per_column[col.id] ?? col.cards.length), 0);
  const metrics = [
    { label: t('Đã hoàn thành', 'Completed'), value: done, tone: 'done', Icon: CircleCheck },
    { label: t('Đang mở', 'Open'), value: total - done, tone: 'active', Icon: Hourglass },
    { label: t('Tổng số thẻ', 'Total cards'), value: total, tone: 'neutral', Icon: ListTodo },
    { label: t('Quá hạn', 'Overdue'), value: summary.overdue.length, tone: 'overdue', Icon: CalendarDays },
  ];
  return (
    <section aria-label={t('Tiến độ', 'Progress')} className={styles.progress}>
      <div className={styles.completion}>
        <div className={styles.ring} aria-hidden="true">
          <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" /><circle cx="50" cy="50" r="42" pathLength="100" strokeDasharray={`${summary.percent} 100`} /></svg>
          <strong>{summary.percent}%</strong>
        </div>
        <div className={styles.completionText}>
          <h3>{t('Tiến độ hoàn thành', 'Completion progress')}</h3>
          <p>{empty ? t('Chưa có thẻ', 'No cards yet') : t(`${summary.percent}% (${summary.units_done}/${summary.units_total} đơn vị)`, `${summary.percent}% (${summary.units_done}/${summary.units_total} units)`)}</p>
          <ProgressBar value={summary.percent} label={t('Tiến độ hoàn thành', 'Completion')} tone={summary.percent >= 100 ? 'emerald' : 'cobalt'} />
        </div>
      </div>
      <dl className={styles.metrics}>
        {metrics.map(({ label, value, tone, Icon }) => (
          <div key={tone} data-tone={tone}>
            <Icon size={18} aria-hidden="true" />
            <div><dt>{label}</dt><dd>{value}</dd></div>
          </div>
        ))}
      </dl>
      <ul className={styles.columnTotals}>
        {columns.map((c) => (
          <li key={c.id} className="text-[11px] font-bold text-text-muted">
            {c.name}: {summary.cards_per_column[c.id] ?? 0}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BoardActivity({ lang, summary, timeline, children }: { lang: Lang; summary: BoardSummary; timeline: BoardEvent[]; children?: React.ReactNode }) {
  const t = (vn: string, en: string) => lang === 'VN' ? vn : en;
  return (
    <aside className={styles.activity} aria-label={t('Theo dõi bảng task', 'Board activity')}>
        <section className={styles.activityCard} aria-label={t('Thẻ quá hạn', 'Overdue cards')}>
          <h3>{t('Thẻ quá hạn', 'Overdue cards')}<span data-tone="overdue">{summary.overdue.length}</span></h3>
          {summary.overdue.length === 0 && <p className={styles.empty}>{t('Không có thẻ quá hạn.', 'No overdue cards.')}</p>}
          <ul className={styles.overdueList}>
            {summary.overdue.map((o) => (
              <li key={o.card_id}>
                <span className={styles.activityIcon} data-tone="overdue"><CalendarDays size={19} aria-hidden="true" /></span>
                <div><p>{o.title}</p><small>{t('Hạn', 'Due')}: <time dateTime={o.due_date}>{formatDeadline(o.due_date)}</time></small></div>
              </li>
            ))}
          </ul>
        </section>
        <section className={styles.activityCard} aria-label={t('Dòng thời gian', 'Timeline')}>
          <h3>{t('Dòng thời gian', 'Timeline')}<span>{timeline.length}</span></h3>
          {timeline.length === 0 && <p className={styles.empty}>{t('Chưa có hoạt động.', 'No activity yet.')}</p>}
          <ul className={styles.timeline}>
            {timeline.map((e) => (
              <li key={e.id}>
                <span className={styles.activityIcon} data-tone={e.action === 'card_done' ? 'done' : 'active'}>{e.action === 'card_done' ? <CircleCheck size={18} aria-hidden="true" /> : <Files size={18} aria-hidden="true" />}</span>
                <div><time dateTime={e.at}>{formatDate(e.at, lang)}</time><p>{eventText(e, lang)}</p></div>
              </li>
            ))}
          </ul>
        </section>
        {children && <div className={styles.activityWide}>{children}</div>}
    </aside>
  );
}
