'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

import {
  USER_ID_COLUMNS, useAdminQuery, useUserNames, withoutDeleted,
  type Filter, type ListPreset, type QuerySpec, type ResultColumn, type Row, type Sort,
} from '../../../lib/adminQuery';
import FilterTabs from '../project-ui/FilterTabs';
import { t, type Lang } from '../marketplace/ui';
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

  // Only a changed search goes back to page 1: the debounce also fires after mount, with nothing typed.
  useEffect(() => {
    const next = typed.trim();
    if (next === search) return;
    const id = setTimeout(() => {
      setSearch(next);
      setPage(0);
    }, 300);
    return () => clearTimeout(id);
  }, [typed, search]);

  const extraKey = JSON.stringify(extraFilters ?? []);
  const spec = useMemo<QuerySpec>(() => {
    const filters = withoutDeleted(preset, [...(extraFilters ?? []), ...(chip === 'all' ? [] : preset.filters[Number(chip)].where)]);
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
  const pager = 'inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        {preset.search && (
          <div className="flex-1 min-w-0">
            <label className="relative block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden />
              <input
                type="search"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={t(lang, 'Tìm…', 'Search…')}
                aria-label={t(lang, 'Tìm', 'Search')}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121824] text-sm outline-none focus:border-brand-cobalt"
              />
            </label>
            {preset.searchNote && <p className="mt-1 text-[11px] text-slate-500">{lang === 'VN' ? preset.searchNote[0] : preset.searchNote[1]}</p>}
          </div>
        )}
        {preset.filters.length > 0 && (
          <FilterTabs tabs={tabs} active={chip} onChange={(id) => { setChip(id); setPage(0); }} ariaLabel={t(lang, 'Lọc', 'Filter')} />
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

      <div className="flex items-center justify-end gap-2 text-xs text-slate-500">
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
