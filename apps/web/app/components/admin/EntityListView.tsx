'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

import {
  USER_ID_COLUMNS, useAdminQuery, useUserNames,
  type Filter, type ListPreset, type QuerySpec, type ResultColumn, type Row, type Sort,
} from '../../../lib/adminQuery';
import { t, type Lang } from '../marketplace/ui';
import AdminTabs from './AdminTabs';
import DataTable from './DataTable';

const PAGE = 50;

interface EntityListViewProps {
  preset: ListPreset;
  lang: Lang;
  /** Always applied, before the chip and the search (e.g. owner_id = this user). */
  extraFilters?: Filter[];
  onOpenUser: (id: string) => void;
  onRowClick?: (row: Row, cols: ResultColumn[]) => void;
}

/** A searchable, filterable, paged admin list over one dataset. */
export default function EntityListView({ preset, lang, extraFilters, onOpenUser, onRowClick }: EntityListViewProps) {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [chip, setChip] = useState('all');
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<Sort>(() => ({ key: preset.columns.includes('created_at') ? 'created_at' : preset.columns[0], desc: true }));
  const box = useRef<HTMLInputElement>(null);

  // "/" jumps to the search box unless the admin is already typing somewhere.
  const hasSearch = !!preset.search;
  useEffect(() => {
    if (!hasSearch) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== '/' || e.metaKey || e.ctrlKey || el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      box.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [hasSearch]);

  useEffect(() => {
    const id = setTimeout(() => {
      setSearch(typed.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(id);
  }, [typed]);

  const extraKey = JSON.stringify(extraFilters ?? []);
  const spec = useMemo<QuerySpec>(() => {
    const filters: Filter[] = [...(extraFilters ?? []), ...(chip === 'all' ? [] : preset.filters[Number(chip)].where)];
    if (search && preset.search) filters.push({ column: preset.search, op: 'contains', values: [search] });
    return { dataset: preset.dataset, columns: preset.columns, filters, sort: [sort], limit: PAGE, offset: page * PAGE };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, extraKey, chip, search, sort, page]);

  const { item, isLoading, error, refetch } = useAdminQuery(spec);
  const result = item?.data;
  const ids = useMemo(() => {
    const out: string[] = [];
    result?.columns.forEach((c, j) => {
      if (c.column && USER_ID_COLUMNS.has(c.column)) for (const r of result.rows) if (r[j]) out.push(r[j]!);
    });
    return out;
  }, [result]);
  const names = useUserNames(ids);

  const tabs = [{ id: 'all', label: t(lang, 'Tất cả', 'All') }, ...preset.filters.map((f, i) => ({ id: String(i), label: lang === 'VN' ? f.label[0] : f.label[1] }))];
  const itemError = item?.error ? Object.assign(new Error(item.error.message), { code: item.error.code }) : undefined;
  const pager = 'inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-adm-line bg-adm-surface text-[12px] font-semibold text-adm-ink cursor-pointer hover:bg-adm-raised disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adm-accent';

  return (
    <div className="space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        {preset.search && (
          <div className="flex-1 min-w-0">
            <label className="relative block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-adm-muted" aria-hidden />
              <input
                ref={box}
                type="search"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={t(lang, 'Tìm…', 'Search…')}
                aria-label={t(lang, 'Tìm', 'Search')}
                className="peer w-full h-10 pl-9 pr-10 rounded-xl border border-adm-line bg-adm-surface text-sm placeholder:text-adm-muted outline-none focus:border-adm-accent focus:ring-4 focus:ring-adm-accent-soft transition-[border-color,box-shadow]"
              />
              <kbd aria-hidden className="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 rounded-md border border-adm-line font-mono text-[11px] text-adm-muted peer-focus:hidden">/</kbd>
            </label>
            {preset.searchNote && <p className="mt-1 text-[11px] text-adm-muted">{lang === 'VN' ? preset.searchNote[0] : preset.searchNote[1]}</p>}
          </div>
        )}
        {preset.filters.length > 0 && (
          <AdminTabs tabs={tabs} active={chip} onChange={(id) => { setChip(id); setPage(0); }} ariaLabel={t(lang, 'Lọc', 'Filter')} />
        )}
      </div>

      <DataTable
        result={result}
        loading={isLoading}
        error={error ?? itemError}
        onRetry={() => refetch()}
        spec={spec}
        dataset={preset.dataset}
        lang={lang}
        sort={sort}
        onSort={(s) => { setSort(s); setPage(0); }}
        onRowClick={onRowClick}
        onOpenUser={onOpenUser}
        userNames={names}
      />

      <div className="flex items-center justify-end gap-2 text-[12px] text-adm-muted">
        <span>{t(lang, `Trang ${page + 1}`, `Page ${page + 1}`)}</span>
        <button type="button" className={pager} disabled={page === 0} onClick={() => setPage(page - 1)}>
          <ChevronLeft className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Trang trước', 'Previous')}
        </button>
        <button type="button" className={pager} disabled={!result?.truncated} onClick={() => setPage(page + 1)}>
          {t(lang, 'Trang sau', 'Next')}<ChevronRight className="w-3.5 h-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
