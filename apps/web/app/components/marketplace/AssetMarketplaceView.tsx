'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, PackageSearch, PlusCircle, Search, LayoutGrid } from 'lucide-react';

import { AssetType, BrowseFilters, MARKET_PAGE_SIZE, useBrowse, useCategories } from '@/lib/assets';
import { Pager, usePager } from '../project-ui';

import {
  TypeIcon, Button, EmptyState, ErrorBox, GridSkeleton, Lang, Segmented, Stagger, assetTypeLabel, input, t, listingSteps,
} from './ui';
import MarketplaceAssetCard from './MarketplaceAssetCard';
import styles from './marketplace.module.css';

interface AssetMarketplaceViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  onSelectAsset: (assetId: string) => void;
  onNavigateToSearch: (query: string) => void;
  onNavigateToUpload: () => void;
}

const TYPES: AssetType[] = ['source_code', 'template_web', 'mobile_app', 'workflow'];

export default function AssetMarketplaceView({
  lang, onSelectAsset, onNavigateToSearch, onNavigateToUpload,
}: AssetMarketplaceViewProps) {
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<BrowseFilters>({ sort: 'newest', category: '', asset_type: '' });
  const categories = useCategories();
  const browse = useBrowse(filters);
  const items = browse.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = !!(filters.asset_type || filters.category);
  const filterKey = `${filters.asset_type}|${filters.category}|${filters.sort}`;
  const pager = usePager(items, browse, filterKey, MARKET_PAGE_SIZE);

  // A new page starts at the top of the catalog, not at the pager the buyer just pressed.
  const catalog = useRef<HTMLElement>(null);
  const shownPage = useRef(pager.page);
  useEffect(() => {
    if (shownPage.current === pager.page) return;
    shownPage.current = pager.page;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    catalog.current?.scrollIntoView?.({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }, [pager.page]);

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.intro}>
          <div>
            <p className={styles.eyebrow}>Marketplace · Avalanche</p>
            <h1 className={styles.title}>
              {t(lang, 'Mã nguồn có bằng chứng kiểm tra được,', 'Source code with checkable evidence,')}<br /><span>{t(lang, 'sở hữu có bản ghi.', 'ownership on record.')}</span>
            </h1>
            <p className={styles.subtitle}>
              {t(
                lang,
                'Mỗi tài sản có một báo cáo ghi rõ đã kiểm gì, chưa kiểm gì, và một bản ghi sở hữu trên Avalanche Fuji (testnet).',
                'Every listing has a report of what was checked and what was not, and an ownership record on Avalanche Fuji (testnet).',
              )}
            </p>
          </div>

          <form data-tour="market-search"
            onSubmit={(e) => {
              e.preventDefault();
              onNavigateToSearch(q.trim());
            }}
            className={styles.search}
            role="search"
          >
            <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0" strokeWidth={2} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              maxLength={200}
              placeholder={t(lang, 'Tìm dashboard Next.js, app Flutter, workflow n8n…', 'Search Next.js dashboards, Flutter apps, n8n workflows…')}
              className={styles.searchInput}
              aria-label={t(lang, 'Tìm kiếm', 'Search')}
            />
            <Button type="submit" className={styles.searchButton}>
              {t(lang, 'Tìm', 'Search')} <ArrowRight className="w-4 h-4" strokeWidth={2} />
            </Button>
          </form>

          {/* everyone sees it: a buyer-only account gets the become-a-seller step on the upload screen */}
          <div data-tour="market-sell" className={styles.sell}>
            <Button variant="dark" size="lg" onClick={onNavigateToUpload}>
              <PlusCircle className="w-4 h-4" strokeWidth={2} />
              {t(lang, 'Đăng bán tài sản', 'Sell an asset')}
            </Button>
            <p className={styles.sellHint}>{t(lang, 'Mã nguồn, template hoặc workflow của bạn', 'Your source code, templates or workflows')}</p>
          </div>
        </div>

        <aside className={styles.trust} aria-label={t(lang, 'Quy trình niêm yết', 'Listing process')}>
          <p className={styles.trustTitle}>{t(lang, 'Trước khi một tài sản lên chợ', 'Before an asset is listed')}</p>
          <ol className={styles.trustList}>
            {listingSteps(lang).map((c, i) => (
              <li key={c.title} className={styles.trustItem}>
                <span className={styles.trustIcon}>
                  <c.icon className="w-4 h-4" strokeWidth={2} />
                  <span className={styles.trustNumber}>
                    {i + 1}
                  </span>
                </span>
                <div>
                  <p className={styles.trustLabel}>{c.title}</p>
                  <p className={styles.trustBody}>{c.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </aside>
      </section>

      <section ref={catalog} className={styles.catalog}>
        <div data-tour="market-filters" className={styles.toolbar}>
          <div className={styles.tabs}>
            <Segmented<AssetType | ''>
              id="market-type"
              ariaLabel={t(lang, 'Loại tài sản', 'Asset type')}
              value={filters.asset_type ?? ''}
              onChange={(v) => setFilters({ ...filters, asset_type: v })}
              options={[{ value: '' as AssetType | '', label: <><LayoutGrid aria-hidden="true" />{t(lang, 'Tất cả', 'All')}</> }, ...TYPES.map((ty) => ({ value: ty as AssetType | '', label: <><TypeIcon type={ty} />{assetTypeLabel(lang, ty)}</> }))]}
            />
          </div>
          <div className={styles.selects}>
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
              : t(lang, 'Tài sản xuất hiện ở đây sau khi xử lý xong và đăng ký on-chain.', 'Assets appear here once processed and registered on-chain.')}
            action={filtered
              ? <Button variant="secondary" onClick={() => setFilters({ ...filters, asset_type: '', category: '' })}>{t(lang, 'Xoá bộ lọc', 'Clear filters')}</Button>
              : <Button onClick={onNavigateToUpload}><PlusCircle className="w-4 h-4" /> {t(lang, 'Đăng tài sản đầu tiên', 'List the first asset')}</Button>}
          />
        ) : (
          <Stagger key={`${filterKey}|${pager.page}`} className={styles.grid}>
            {pager.pageItems.map((a) => <MarketplaceAssetCard key={a.id} lang={lang} asset={a} onOpen={onSelectAsset} />)}
          </Stagger>
        )}

        {items.length > 0 && <Pager pager={pager} lang={lang} />}
      </section>
    </div>
  );
}
