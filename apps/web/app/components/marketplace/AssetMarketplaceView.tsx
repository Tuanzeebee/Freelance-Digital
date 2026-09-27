'use client';

import React, { useState } from 'react';
import { PlusCircle, Search } from 'lucide-react';

import { AssetType, BrowseFilters, useBrowse, useCategories } from '@/lib/assets';

import { AssetCard, Button, Empty, ErrorBox, GridSkeleton, Lang, assetTypeLabel, card, input, t } from './ui';

interface AssetMarketplaceViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  /** Show the "sell an asset" entry point (FREELANCER/BOTH). */
  canSell?: boolean;
  onSelectAsset: (assetId: string) => void;
  onNavigateToSearch: (query: string) => void;
  onNavigateToUpload: () => void;
}

const TYPES: AssetType[] = ['source_code', 'template_web', 'mobile_app', 'workflow'];

export default function AssetMarketplaceView({
  lang, canSell, onSelectAsset, onNavigateToSearch, onNavigateToUpload,
}: AssetMarketplaceViewProps) {
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<BrowseFilters>({ sort: 'newest', category: '', asset_type: '' });
  const categories = useCategories();
  const browse = useBrowse(filters);
  const items = browse.data?.pages.flatMap((p) => p.items) ?? [];

  const pill = (active: boolean) =>
    `px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
      active ? 'bg-blue-600 text-white' : 'bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-600'
    }`;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">{t(lang, 'Chợ tài sản số', 'Digital Asset Marketplace')}</h1>
          <p className="text-xs text-slate-500 mt-1">
            {t(lang, 'Source code & template đã qua kiểm định AI và đăng ký sở hữu trên Avalanche.', 'Source code & templates verified by AI and registered on Avalanche.')}
          </p>
        </div>
        {canSell && (
          <Button onClick={onNavigateToUpload}>
            <PlusCircle className="w-4 h-4" /> {t(lang, 'Đăng bán tài sản', 'Sell an asset')}
          </Button>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onNavigateToSearch(q.trim());
        }}
        className={`${card} p-2 flex gap-2`}
        role="search"
      >
        <Search className="w-4 h-4 text-slate-400 m-2.5 shrink-0" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={200}
          placeholder={t(lang, 'Tìm theo tên, mô tả, tag…', 'Search title, description, tags…')}
          className="flex-1 bg-transparent text-xs focus:outline-none text-slate-900 dark:text-white"
          aria-label={t(lang, 'Tìm kiếm', 'Search')}
        />
        <Button type="submit">{t(lang, 'Tìm', 'Search')}</Button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <button className={pill(!filters.asset_type)} onClick={() => setFilters({ ...filters, asset_type: '' })}>
          {t(lang, 'Tất cả', 'All')}
        </button>
        {TYPES.map((ty) => (
          <button key={ty} className={pill(filters.asset_type === ty)} onClick={() => setFilters({ ...filters, asset_type: ty })}>
            {assetTypeLabel(lang, ty)}
          </button>
        ))}
        <div className="ml-auto flex gap-2">
          <select
            className={`${input} w-auto`}
            value={filters.category}
            onChange={(e) => setFilters({ ...filters, category: e.target.value })}
            aria-label={t(lang, 'Danh mục', 'Category')}
          >
            <option value="">{t(lang, 'Mọi danh mục', 'All categories')}</option>
            {categories.data?.map((c) => (
              <option key={c.slug} value={c.slug}>{lang === 'VN' ? c.name_vi : c.name_en}</option>
            ))}
          </select>
          <select
            className={`${input} w-auto`}
            value={filters.sort}
            onChange={(e) => setFilters({ ...filters, sort: e.target.value as BrowseFilters['sort'] })}
            aria-label={t(lang, 'Sắp xếp', 'Sort')}
          >
            <option value="newest">{t(lang, 'Mới nhất', 'Newest')}</option>
            <option value="popular">{t(lang, 'Phổ biến', 'Popular')}</option>
            <option value="price_asc">{t(lang, 'Giá tăng dần', 'Price: low → high')}</option>
            <option value="price_desc">{t(lang, 'Giá giảm dần', 'Price: high → low')}</option>
          </select>
        </div>
      </div>

      {browse.isLoading ? (
        <GridSkeleton />
      ) : browse.error ? (
        <ErrorBox lang={lang} error={browse.error} onRetry={() => browse.refetch()} />
      ) : items.length === 0 ? (
        <Empty>{t(lang, 'Chưa có tài sản nào được niêm yết với bộ lọc này.', 'No listed assets match these filters yet.')}</Empty>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((a) => (
            <AssetCard key={a.id} lang={lang} asset={a} onOpen={onSelectAsset} />
          ))}
        </div>
      )}

      {browse.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="secondary" loading={browse.isFetchingNextPage} onClick={() => browse.fetchNextPage()}>
            {t(lang, 'Xem thêm', 'Load more')}
          </Button>
        </div>
      )}
    </div>
  );
}
