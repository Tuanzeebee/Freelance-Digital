'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Search, SearchX, SlidersHorizontal, X } from 'lucide-react';

import { AssetType, SearchFilters, useCategories, useSearch } from '@/lib/assets';
import { formatVND, parseVND } from '@/lib/format';

import {
  AssetCard, Button, EmptyState, ErrorBox, Field, GridSkeleton, Lang, Stagger, assetTypeLabel, card, heading, input, t,
} from './ui';

interface AssetSearchViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  initialQuery?: string;
  /** The query just searched, so the URL can keep it. */
  onQueryChange?: (q: string) => void;
  onSelectAsset: (assetId: string) => void;
}

const TYPES: AssetType[] = ['source_code', 'template_web', 'mobile_app', 'workflow'];

export default function AssetSearchView({ lang, initialQuery = '', onQueryChange, onSelectAsset }: AssetSearchViewProps) {
  // Draft form state; `filters` is what was actually submitted.
  const [q, setQ] = useState(initialQuery);
  const [minVND, setMinVND] = useState('');
  const [maxVND, setMaxVND] = useState('');
  const [filters, setFilters] = useState<SearchFilters>({ q: initialQuery, sort: 'relevance', page: 1, category: '', asset_type: '' });
  const categories = useCategories();
  const search = useSearch(filters);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    onQueryChange?.(q.trim());
    setFilters({
      ...filters,
      q: q.trim(),
      min_vnd: parseVND(minVND) ?? undefined,
      max_vnd: parseVND(maxVND) ?? undefined,
      page: 1,
    });
  };
  const set = (patch: Partial<SearchFilters>) => setFilters({ ...filters, ...patch, page: 1 });
  const res = search.data;
  const categoryName = (slug: string) => {
    const c = categories.data?.find((x) => x.slug === slug);
    return c ? (lang === 'VN' ? c.name_vi : c.name_en) : slug;
  };

  const active: { key: string; text: string; clear: () => void }[] = [
    filters.asset_type && { key: 'type', text: assetTypeLabel(lang, filters.asset_type), clear: () => set({ asset_type: '' }) },
    filters.category && { key: 'cat', text: categoryName(filters.category), clear: () => set({ category: '' }) },
    (filters.min_vnd || filters.max_vnd) && {
      key: 'price',
      text: `${filters.min_vnd ? formatVND(filters.min_vnd) : '0'} – ${filters.max_vnd ? formatVND(filters.max_vnd) : '∞'}`,
      clear: () => { setMinVND(''); setMaxVND(''); set({ min_vnd: undefined, max_vnd: undefined }); },
    },
  ].filter(Boolean) as { key: string; text: string; clear: () => void }[];

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-16">
      <form onSubmit={submit} className={`${card} p-1.5 flex items-center gap-2 focus-within:ring-4 focus-within:ring-brand-cobalt/10 transition`} role="search">
        <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0" strokeWidth={2} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={200}
          autoFocus
          placeholder={t(lang, 'Tìm theo tên, mô tả, tag…', 'Search title, description, tags…')}
          className={`flex-1 min-w-0 h-11 bg-transparent text-sm focus:outline-none ${heading} placeholder:text-slate-400`}
          aria-label={t(lang, 'Tìm kiếm', 'Search')}
        />
        <Button type="submit" variant="dark" className="h-11" loading={search.isFetching}>{t(lang, 'Tìm', 'Search')}</Button>
      </form>

      <div className="grid lg:grid-cols-[280px_1fr] gap-6 items-start">
        <aside className={`${card} p-5 space-y-5 lg:sticky lg:top-4`}>
          <p className={`flex items-center gap-2 text-sm font-bold ${heading}`}>
            <SlidersHorizontal className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Bộ lọc', 'Filters')}
          </p>
          <div className="space-y-1.5">
            <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">{t(lang, 'Loại tài sản', 'Asset type')}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(['', ...TYPES] as (AssetType | '')[]).map((ty) => (
                <button
                  key={ty || 'all'}
                  onClick={() => set({ asset_type: ty })}
                  className={`h-9 px-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                    filters.asset_type === ty
                      ? 'border-brand-cobalt bg-blue-50 dark:bg-brand-cobalt/10 text-brand-cobalt'
                      : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  {ty ? assetTypeLabel(lang, ty) : t(lang, 'Tất cả', 'All')}
                </button>
              ))}
            </div>
          </div>
          <Field label={t(lang, 'Danh mục', 'Category')}>
            <select className={input} value={filters.category} onChange={(e) => set({ category: e.target.value })}>
              <option value="">{t(lang, 'Mọi danh mục', 'All categories')}</option>
              {categories.data?.map((c) => <option key={c.slug} value={c.slug}>{lang === 'VN' ? c.name_vi : c.name_en}</option>)}
            </select>
          </Field>
          <form onSubmit={submit} className="space-y-2">
            <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">{t(lang, 'Khoảng giá (VND)', 'Price range (VND)')}</span>
            <div className="grid grid-cols-2 gap-2">
              <input className={input} inputMode="numeric" placeholder={t(lang, 'Từ', 'Min')} value={minVND} onChange={(e) => setMinVND(e.target.value)} aria-label={t(lang, 'Giá từ', 'Min price')} />
              <input className={input} inputMode="numeric" placeholder={t(lang, 'Đến', 'Max')} value={maxVND} onChange={(e) => setMaxVND(e.target.value)} aria-label={t(lang, 'Giá đến', 'Max price')} />
            </div>
            <Button type="submit" variant="secondary" className="w-full">{t(lang, 'Áp dụng giá', 'Apply price')}</Button>
          </form>
          <Field label={t(lang, 'Sắp xếp', 'Sort')}>
            <select className={input} value={filters.sort} onChange={(e) => set({ sort: e.target.value as SearchFilters['sort'] })}>
              <option value="relevance">{t(lang, 'Liên quan nhất', 'Most relevant')}</option>
              <option value="newest">{t(lang, 'Mới nhất', 'Newest')}</option>
              <option value="popular">{t(lang, 'Phổ biến', 'Popular')}</option>
              <option value="price_asc">{t(lang, 'Giá tăng dần', 'Price: low → high')}</option>
              <option value="price_desc">{t(lang, 'Giá giảm dần', 'Price: high → low')}</option>
            </select>
          </Field>
        </aside>

        <section className="space-y-5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-h-8">
            {res && (
              <p className="text-sm text-slate-500 mr-2">
                <b className={`tabular-nums ${heading}`}>{res.total_hits.toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US')}</b>{' '}
                {t(lang, 'kết quả', 'results')}{filters.q && <> {t(lang, 'cho', 'for')} “<b className={heading}>{filters.q}</b>”</>}
              </p>
            )}
            {active.map((f) => (
              <button key={f.key} onClick={f.clear} className="inline-flex items-center gap-1 h-7 pl-3 pr-2 rounded-full bg-slate-100 dark:bg-white/[0.06] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 cursor-pointer">
                {f.text} <X className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            ))}
          </div>

          {search.isLoading ? (
            <GridSkeleton />
          ) : search.error ? (
            <ErrorBox lang={lang} error={search.error} onRetry={() => search.refetch()} />
          ) : !res || res.hits.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={t(lang, 'Không tìm thấy tài sản phù hợp', 'No matching assets')}
              body={t(lang, 'Thử từ khoá ngắn hơn, tiếng Anh, hoặc bỏ bớt bộ lọc.', 'Try a shorter keyword, English terms, or fewer filters.')}
            />
          ) : (
            <Stagger key={JSON.stringify(filters)} className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-5">
              {res.hits.map((a) => <AssetCard key={a.id} lang={lang} asset={a} onOpen={onSelectAsset} />)}
            </Stagger>
          )}

          {res && res.total_pages > 1 && (
            <nav className="flex items-center justify-center gap-3 pt-2 text-sm text-slate-500" aria-label={t(lang, 'Phân trang', 'Pagination')}>
              <Button variant="secondary" size="sm" disabled={res.page <= 1} onClick={() => setFilters({ ...filters, page: res.page - 1 })} aria-label={t(lang, 'Trang trước', 'Previous page')}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="tabular-nums font-medium">{res.page} / {res.total_pages}</span>
              <Button variant="secondary" size="sm" disabled={res.page >= res.total_pages} onClick={() => setFilters({ ...filters, page: res.page + 1 })} aria-label={t(lang, 'Trang sau', 'Next page')}>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
