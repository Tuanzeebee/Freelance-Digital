'use client';
// The date range, sort and pages shared by the billing lists (credit ledger, invoices, plan changes).
import React from 'react';

import type { ListFilter } from '@/lib/billing';

import { Field, input, Lang, t } from '../marketplace/ui';
import { Pager } from '../project-ui';

/** An end day before the start day: nothing to ask the server. */
export const badRange = (f: ListFilter) => !!f.from && !!f.to && f.to < f.from;
export const isFiltered = (f: ListFilter) => !!(f.from || f.to);

export function ListFilterBar({ lang, value: f, onChange }: { lang: Lang; value: ListFilter; onChange: (f: ListFilter) => void }) {
  const set = (p: Partial<ListFilter>) => onChange({ ...f, ...p });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t(lang, 'Từ ngày', 'From')}>
          <input type="date" className={`${input} w-44`} value={f.from ?? ''} max={f.to || undefined} onChange={(e) => set({ from: e.target.value || undefined })} />
        </Field>
        <Field label={t(lang, 'Đến ngày', 'To')}>
          <input type="date" className={`${input} w-44`} value={f.to ?? ''} min={f.from || undefined} onChange={(e) => set({ to: e.target.value || undefined })} />
        </Field>
        <Field label={t(lang, 'Sắp xếp', 'Sort')}>
          <select className={`${input} w-44`} value={f.order} onChange={(e) => set({ order: e.target.value as ListFilter['order'] })}>
            <option value="desc">{t(lang, 'Mới nhất trước', 'Newest first')}</option>
            <option value="asc">{t(lang, 'Cũ nhất trước', 'Oldest first')}</option>
          </select>
        </Field>
        {isFiltered(f) && (
          <button type="button" onClick={() => set({ from: undefined, to: undefined })} className="min-h-11 px-2 text-sm font-semibold text-brand-cobalt cursor-pointer">
            {t(lang, 'Xoá bộ lọc', 'Clear filter')}
          </button>
        )}
      </div>
      {badRange(f) && <p role="alert" className="text-sm font-medium text-rose-600">{t(lang, 'Ngày kết thúc phải sau ngày bắt đầu', 'The end date must be after the start date')}</p>}
    </div>
  );
}

/** "8–14 of 30 invoices" and the page numbers. `noun` is the list's word in both languages. */
export function ListFooter({ lang, page, size, total, shown, noun, onPage, loading }: {
  lang: Lang; page: number; size: number; total: number; shown: number; noun: [string, string]; onPage: (p: number) => void; loading?: boolean;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  const first = (page - 1) * size + 1;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-text-muted tabular-nums">
        {t(lang, `${first}–${first + shown - 1} trong ${total} ${noun[0]}`, `${first}–${first + shown - 1} of ${total} ${noun[1]}`)}
      </p>
      <Pager lang={lang} pager={{ page: page - 1, loadedPages: pages, go: (i) => onPage(i + 1), next: () => onPage(page + 1), hasNext: page < pages, loading }} />
    </div>
  );
}
