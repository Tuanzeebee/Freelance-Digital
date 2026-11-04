'use client';
import React from 'react';
import { ArrowDown, ArrowUp, Lock, Table2 } from 'lucide-react';

import { ApiError } from '../../../lib/api';
import {
  USER_ID_COLUMNS, columnLabel, formatCell, isForbidden,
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
          className={`text-brand-cobalt hover:underline cursor-pointer ${name ? 'font-semibold' : 'font-mono text-[12px]'}`}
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
      return <span className="inline-flex items-center gap-1.5 text-slate-500"><Lock className="w-3.5 h-3.5" strokeWidth={2} aria-hidden />{text}</span>;
    }
    return text;
  };

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-[#121824]">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 border-b border-slate-200/70 dark:border-slate-800">
            {cols.map((c) => {
              const on = p.sort?.key === c.key;
              const label = columnLabel(p.dataset, c.column ?? c.key, lang);
              return (
                <th key={c.key} scope="col" aria-sort={on ? (p.sort!.desc ? 'descending' : 'ascending') : 'none'} className="px-3 py-2.5 font-extrabold whitespace-nowrap">
                  {p.onSort ? (
                    <button
                      type="button"
                      onClick={() => p.onSort!({ key: c.key, desc: on ? !p.sort!.desc : false })}
                      className="inline-flex items-center gap-1 uppercase hover:text-text-primary cursor-pointer"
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
              onClick={p.onRowClick ? () => p.onRowClick!(row, cols) : undefined}
              className={`border-b last:border-0 border-slate-100 dark:border-slate-800/60 ${p.onRowClick ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.03]' : ''}`}
            >
              {cols.map((c, j) => (
                <td key={c.key} className="px-3 py-2.5 whitespace-nowrap max-w-[28ch] truncate">{cell(c, row[j], row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
