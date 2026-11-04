'use client';
import React from 'react';
import { ArrowDown, ArrowUp, Lock, Table2 } from 'lucide-react';

import { ApiError } from '../../../lib/api';
import {
  USER_ID_COLUMNS, formatCell, isForbidden, resultLabel,
  type QueryResult, type QuerySpec, type ResultColumn, type Row, type Sort,
} from '../../../lib/adminQuery';
import { CopyValue, EmptyState, ErrorBox, Shimmer, t, type Lang } from '../marketplace/ui';

interface DataTableProps {
  result?: QueryResult | null;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  spec: QuerySpec;
  dataset: string;
  lang: Lang;
  sort?: Sort;
  onSort?: (s: Sort) => void;
  onRowClick?: (row: Row, cols: ResultColumn[]) => void;
  onOpenUser?: (id: string) => void;
  userNames?: Map<string, string>;
}

/** Status pill colours by tone (see toneOf). */
export const TONE = {
  ok: { pill: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300', dot: 'bg-emerald-500' },
  wait: { pill: 'bg-amber-500/12 text-amber-800 dark:text-amber-300', dot: 'bg-amber-500' },
  rose: { pill: 'bg-rose-500/12 text-rose-700 dark:text-rose-300', dot: 'bg-rose-500' },
  idle: { pill: 'bg-adm-raised text-adm-muted', dot: 'bg-adm-line-strong' },
};
const OK = /^(active|open|listed|completed|approved|verified|signed|accepted|released|paid)$/;
const WAIT = /^(pending|draft|awaiting|claim_window|refund_pending|in_review|analyzing|negotiating|submitted|paused|appeal)/;
const BAD = /^(banned|rejected|disputed|cancelled|canceled|suspended|deleted|expired|appealed|failed)/;

/** Colour of a status value; anything unknown stays neutral. */
export function toneOf(v: string): keyof typeof TONE {
  const s = v.toLowerCase();
  return OK.test(s) ? 'ok' : BAD.test(s) ? 'rose' : WAIT.test(s) ? 'wait' : 'idle';
}

/** A 403 always reads as "you lack the permission", whatever the server's message. */
export function shownError(err: unknown, lang: Lang): unknown {
  if (isForbidden(err) && (err as ApiError).code !== 'PROTECTED_ACCOUNT') {
    return new ApiError(403, 'FORBIDDEN', t(lang, 'Bạn không có quyền thực hiện thao tác này.', 'You do not have permission to do this.'));
  }
  return err;
}

/** One admin query result as a table: sortable headers, people by name, ids short and copyable. */
export default function DataTable(p: DataTableProps) {
  const { result, lang } = p;
  if (p.error) return <ErrorBox lang={lang} error={shownError(p.error, lang)} onRetry={p.onRetry} />;
  if (p.loading || !result) {
    return (
      <div aria-busy="true" className="space-y-2">
        {Array.from({ length: 6 }, (_, i) => <Shimmer key={i} className="h-9" />)}
      </div>
    );
  }
  if (result.rows.length === 0) return <EmptyState icon={Table2} title={t(lang, 'Không có dữ liệu', 'No data')} />;

  const cols = result.columns;
  const cell = (col: ResultColumn, v: string | null, row: Row) => {
    if (v !== null && col.column && !col.agg && USER_ID_COLUMNS.has(col.column)) {
      const name = p.userNames?.get(v);
      return (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); p.onOpenUser?.(v); }}
          className={`text-adm-accent-ink hover:underline underline-offset-2 cursor-pointer ${name ? 'font-semibold' : 'font-mono text-[12px]'}`}
          title={v}
        >
          {name ?? v.slice(0, 8)}
        </button>
      );
    }
    if (v !== null && col.type === 'id') {
      return <span onClick={(e) => e.stopPropagation()}><CopyValue value={v} display={v.slice(0, 8)} lang={lang} /></span>;
    }
    const text = formatCell(col, v, { spec: p.spec, cols, row }, lang);
    if (v === null && p.dataset === 'jobs' && col.column === 'title') {
      return <span className="inline-flex items-center gap-1.5 text-adm-muted"><Lock className="w-3.5 h-3.5" strokeWidth={2} aria-hidden />{text}</span>;
    }
    if (v !== null && !col.agg && (col.column?.endsWith('status') || (col.column === 'is_banned' && v === 'true'))) {
      const tone = TONE[col.column === 'is_banned' ? 'rose' : toneOf(v)];
      return (
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[12px] font-semibold ${tone.pill}`}>
          <span aria-hidden className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />{text}
        </span>
      );
    }
    return text;
  };

  const open = p.onRowClick;
  return (
    <div className="max-h-[70vh] overflow-auto rounded-2xl border border-adm-line bg-adm-surface">
      <table className="w-full text-[13px]">
        <thead className="sticky top-0 z-[1] bg-adm-surface">
          <tr className="text-left text-[12px] text-adm-muted shadow-[inset_0_-1px_0_var(--adm-line)]">
            {cols.map((c) => {
              const on = p.sort?.key === c.key;
              const label = resultLabel(p.dataset, c, lang);
              const right = c.type === 'number';
              return (
                <th key={c.key} scope="col" aria-sort={on ? (p.sort!.desc ? 'descending' : 'ascending') : 'none'} className={`px-3 py-3 font-semibold whitespace-nowrap ${right ? 'text-right' : ''}`}>
                  {p.onSort ? (
                    <button
                      type="button"
                      onClick={() => p.onSort!({ key: c.key, desc: on ? !p.sort!.desc : false })}
                      className={`inline-flex items-center gap-1 rounded hover:text-adm-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adm-accent ${on ? 'text-adm-ink' : ''}`}
                    >
                      {label}
                      {on && (p.sort!.desc ? <ArrowDown className="w-3 h-3" aria-hidden /> : <ArrowUp className="w-3 h-3" aria-hidden />)}
                    </button>
                  ) : label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row, i) => (
            <tr
              key={i}
              tabIndex={open ? 0 : undefined}
              onClick={open ? () => open(row, cols) : undefined}
              onKeyDown={open ? (e) => {
                // Only the row itself: Enter on a name or copy button inside it is that button's.
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  open(row, cols);
                }
              } : undefined}
              className={`border-b last:border-0 border-adm-line ${open ? 'cursor-pointer hover:bg-adm-raised focus-visible:outline-none focus-visible:bg-adm-accent-soft' : ''}`}
            >
              {cols.map((c, j) => (
                <td key={c.key} className={`px-3 py-2.5 whitespace-nowrap max-w-[28ch] truncate ${c.type === 'number' ? 'text-right font-mono' : ''}`}>{cell(c, row[j], row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
