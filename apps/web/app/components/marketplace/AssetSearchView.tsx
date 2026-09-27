'use client';

import React, { useState } from 'react';
import { Search } from 'lucide-react';

import { AssetType, SearchFilters, useCategories, useSearch } from '@/lib/assets';
import { parseVND } from '@/lib/format';

import { AssetCard, Button, Empty, ErrorBox, GridSkeleton, Lang, assetTypeLabel, card, input, label, t } from './ui';

interface AssetSearchViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  initialQuery?: string;
  onSelectAsset: (assetId: string) => void;
}

const TYPES: AssetType[] = ['source_code', 'template_web', 'mobile_app', 'workflow'];

export default function AssetSearchView({ lang, initialQuery = '', onSelectAsset }: AssetSearchViewProps) {
  // Draft form state; `filters` is what was actually submitted.
  const [q, setQ] = useState(initialQuery);
  const [minVND, setMinVND] = useState('');
  const [maxVND, setMaxVND] = useState('');
  const [filters, setFilters] = useState<SearchFilters>({ q: initialQuery, sort: 'relevance', page: 1, category: '', asset_type: '' });
  const categories = useCategories();
  const search = useSearch(filters);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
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

  return (
    <div className="max-w-6xl mx-auto grid lg:grid-cols-[260px_1fr] gap-6">
      <aside className={`${card} p-5 space-y-4 h-fit`}>
        <div>
          <span className={label}>{t(lang, 'Loại tài sản', 'Asset type')}</span>
          <select className={input} value={filters.asset_type} onChange={(e) => set({ asset_type: e.target.value as AssetType | '' })}>
            <option value="">{t(lang, 'Tất cả', 'All')}</option>
            {TYPES.map((ty) => <option key={ty} value={ty}>{assetTypeLabel(lang, ty)}</option>)}
          </select>
        </div>
        <div>
          <span className={label}>{t(lang, 'Danh mục', 'Category')}</span>
          <select className={input} value={filters.category} onChange={(e) => set({ category: e.target.value })}>
            <option value="">{t(lang, 'Mọi danh mục', 'All categories')}</option>
            {categories.data?.map((c) => <option key={c.slug} value={c.slug}>{lang === 'VN' ? c.name_vi : c.name_en}</option>)}
          </select>
        </div>
        <form onSubmit={submit} className="space-y-2">
          <span className={label}>{t(lang, 'Khoảng giá (VND)', 'Price range (VND)')}</span>
          <input className={input} inputMode="numeric" placeholder={t(lang, 'Từ', 'Min')} value={minVND} onChange={(e) => setMinVND(e.target.value)} />
          <input className={input} inputMode="numeric" placeholder={t(lang, 'Đến', 'Max')} value={maxVND} onChange={(e) => setMaxVND(e.target.value)} />
          <Button type="submit" variant="secondary" className="w-full">{t(lang, 'Áp dụng', 'Apply')}</Button>
        </form>
        <div>
          <span className={label}>{t(lang, 'Sắp xếp', 'Sort')}</span>
          <select className={input} value={filters.sort} onChange={(e) => set({ sort: e.target.value as SearchFilters['sort'] })}>
            <option value="relevance">{t(lang, 'Liên quan nhất', 'Most relevant')}</option>
            <option value="newest">{t(lang, 'Mới nhất', 'Newest')}</option>
            <option value="popular">{t(lang, 'Phổ biến', 'Popular')}</option>
            <option value="price_asc">{t(lang, 'Giá tăng dần', 'Price: low → high')}</option>
            <option value="price_desc">{t(lang, 'Giá giảm dần', 'Price: high → low')}</option>
          </select>
        </div>
      </aside>

      <section className="space-y-5">
        <form onSubmit={submit} className={`${card} p-2 flex gap-2`} role="search">
          <Search className="w-4 h-4 text-slate-400 m-2.5 shrink-0" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            maxLength={200}
            autoFocus
            placeholder={t(lang, 'Tìm theo tên, mô tả, tag…', 'Search title, description, tags…')}
            className="flex-1 bg-transparent text-xs focus:outline-none text-slate-900 dark:text-white"
            aria-label={t(lang, 'Tìm kiếm', 'Search')}
          />
          <Button type="submit" loading={search.isFetching}>{t(lang, 'Tìm', 'Search')}</Button>
        </form>

        {res && <p className="text-xs font-semibold text-slate-500">{t(lang, `${res.total_hits} kết quả`, `${res.total_hits} results`)}</p>}

        {search.isLoading ? (
          <GridSkeleton />
        ) : search.error ? (
          <ErrorBox lang={lang} error={search.error} onRetry={() => search.refetch()} />
        ) : !res || res.hits.length === 0 ? (
          <Empty>{t(lang, 'Không tìm thấy tài sản phù hợp.', 'No matching assets.')}</Empty>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
            {res.hits.map((a) => <AssetCard key={a.id} lang={lang} asset={a} onOpen={onSelectAsset} />)}
          </div>
        )}

        {res && res.total_pages > 1 && (
          <div className="flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
            <Button variant="secondary" disabled={res.page <= 1} onClick={() => setFilters({ ...filters, page: res.page - 1 })}>←</Button>
            {res.page} / {res.total_pages}
            <Button variant="secondary" disabled={res.page >= res.total_pages} onClick={() => setFilters({ ...filters, page: res.page + 1 })}>→</Button>
          </div>
        )}
      </section>
    </div>
  );
}
