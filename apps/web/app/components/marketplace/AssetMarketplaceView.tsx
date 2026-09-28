'use client';

import React, { useState } from 'react';
import { ArrowRight, PackageSearch, PlusCircle, Search } from 'lucide-react';

import { AssetType, BrowseFilters, useBrowse, useCategories } from '@/lib/assets';

import {
  AssetCard, Button, EmptyState, ErrorBox, GridSkeleton, Lang, Segmented, Stagger, assetTypeLabel, card, heading, input, t, trustChecks,
} from './ui';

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
  const filtered = !!(filters.asset_type || filters.category);

  return (
    <div className="max-w-7xl mx-auto space-y-10 pb-16">
      <section className="grid lg:grid-cols-[1.25fr_1fr] gap-8 lg:gap-12 items-center">
        <div className="space-y-6">
          <div className="space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-cobalt">Marketplace · Avalanche</p>
            <h1 className={`text-4xl md:text-5xl font-extrabold tracking-tight leading-[1.05] ${heading}`}>
              {t(lang, 'Mã nguồn có kiểm chứng, sở hữu minh bạch.', 'Verified source code, provable ownership.')}
            </h1>
            <p className="text-[15px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-[56ch]">
              {t(
                lang,
                'Mỗi tài sản đã qua quét mã độc, kiểm tra trùng lặp bằng AI và được ghi quyền sở hữu lên blockchain trước khi xuất hiện ở đây.',
                'Every asset is malware-scanned, AI-checked for originality and has its ownership recorded on-chain before it appears here.',
              )}
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onNavigateToSearch(q.trim());
            }}
            className={`${card} p-1.5 flex items-center gap-2 focus-within:border-brand-cobalt/40 focus-within:ring-4 focus-within:ring-brand-cobalt/10 transition`}
            role="search"
          >
            <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0" strokeWidth={2} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              maxLength={200}
              placeholder={t(lang, 'Tìm dashboard Next.js, app Flutter, workflow n8n…', 'Search Next.js dashboards, Flutter apps, n8n workflows…')}
              className={`flex-1 min-w-0 h-11 bg-transparent text-sm focus:outline-none ${heading} placeholder:text-slate-400`}
              aria-label={t(lang, 'Tìm kiếm', 'Search')}
            />
            <Button type="submit" variant="dark" className="h-11">
              {t(lang, 'Tìm', 'Search')} <ArrowRight className="w-4 h-4" strokeWidth={2} />
            </Button>
          </form>

          {canSell && (
            <button onClick={onNavigateToUpload} className="group inline-flex items-center gap-2 text-[13px] font-semibold text-slate-600 dark:text-slate-300 hover:text-brand-cobalt cursor-pointer">
              <PlusCircle className="w-4 h-4" strokeWidth={2} />
              {t(lang, 'Bạn có sản phẩm? Đăng bán tài sản', 'Have something to sell? List an asset')}
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} />
            </button>
          )}
        </div>

        <aside className={`${card} p-6 md:p-7`} aria-label={t(lang, 'Cam kết kiểm định', 'Verification guarantees')}>
          <p className={`text-sm font-bold mb-5 ${heading}`}>{t(lang, 'Mọi tài sản đều phải qua', 'Every asset must pass')}</p>
          <ol className="space-y-5">
            {trustChecks(lang).map((c, i) => (
              <li key={c.title} className="grid grid-cols-[auto_1fr] gap-3.5">
                <span className="relative w-9 h-9 rounded-xl grid place-items-center bg-blue-50 dark:bg-brand-cobalt/10 text-brand-cobalt">
                  <c.icon className="w-4 h-4" strokeWidth={2} />
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-white dark:bg-[#0F1522] border border-slate-200 dark:border-white/10 text-[9px] font-bold grid place-items-center text-slate-500">
                    {i + 1}
                  </span>
                </span>
                <div>
                  <p className={`text-[13px] font-semibold ${heading}`}>{c.title}</p>
                  <p className="text-[13px] text-slate-500 leading-relaxed">{c.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </aside>
      </section>

      <section className="space-y-6">
        <div className="flex flex-col xl:flex-row xl:items-center gap-3">
          <div className="overflow-x-auto -mx-1 px-1">
            <Segmented<AssetType | ''>
              id="market-type"
              ariaLabel={t(lang, 'Loại tài sản', 'Asset type')}
              value={filters.asset_type ?? ''}
              onChange={(v) => setFilters({ ...filters, asset_type: v })}
              options={[{ value: '' as AssetType | '', label: t(lang, 'Tất cả', 'All') }, ...TYPES.map((ty) => ({ value: ty as AssetType | '', label: assetTypeLabel(lang, ty) }))]}
            />
          </div>
          <div className="xl:ml-auto grid grid-cols-2 gap-2 sm:flex">
            <select
              className={`${input} sm:w-48`}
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
              className={`${input} sm:w-44`}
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
          <EmptyState
            icon={PackageSearch}
            title={filtered ? t(lang, 'Không có tài sản khớp bộ lọc', 'Nothing matches these filters') : t(lang, 'Chưa có tài sản nào được niêm yết', 'No assets listed yet')}
            body={filtered
              ? t(lang, 'Thử bỏ bớt bộ lọc hoặc chọn danh mục khác.', 'Try removing a filter or choosing another category.')
              : t(lang, 'Tài sản xuất hiện ở đây sau khi hoàn tất kiểm định và đăng ký on-chain.', 'Assets appear here once verified and registered on-chain.')}
            action={filtered
              ? <Button variant="secondary" onClick={() => setFilters({ ...filters, asset_type: '', category: '' })}>{t(lang, 'Xoá bộ lọc', 'Clear filters')}</Button>
              : canSell && <Button onClick={onNavigateToUpload}><PlusCircle className="w-4 h-4" /> {t(lang, 'Đăng tài sản đầu tiên', 'List the first asset')}</Button>}
          />
        ) : (
          <Stagger key={`${filters.asset_type}|${filters.category}|${filters.sort}`} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
            {items.map((a) => <AssetCard key={a.id} lang={lang} asset={a} onOpen={onSelectAsset} />)}
          </Stagger>
        )}

        {browse.hasNextPage && (
          <div className="flex justify-center pt-2">
            <Button variant="secondary" loading={browse.isFetchingNextPage} onClick={() => browse.fetchNextPage()}>
              {t(lang, 'Xem thêm tài sản', 'Load more assets')}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
