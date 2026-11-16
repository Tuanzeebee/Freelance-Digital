'use client';
// On-chain portfolio and reviews of a profile (profile-3, profile-7). Each tab asks user-service for
// its own kind, so it pages through all of its items; `counts` are the totals per kind.
import React, { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { BadgeCheck, ExternalLink, Image as ImageIcon, LayoutGrid, Loader2, MessageSquareQuote, PlusCircle, RefreshCw, ShieldCheck, ShoppingBag, Star, Store, Tag } from 'lucide-react';
import { api } from '../../../lib/api';
import { requestOpen } from '../../../lib/nav';
import { initialsOf, profileExplorer } from '../../../lib/profile';
import { canSell, useSession } from '../../../lib/session';

type Kind = 'asset_registered' | 'nft_owned' | 'asset_sold' | 'asset_listed';
type Tab = 'all' | Kind | 'reviews';
interface Item { id: string; kind: string; title?: string; thumbnail_url?: string; token_id?: string; tx_hash?: string; chain_id?: number; occurred_at?: string }
interface Page { items: Item[]; counts?: Partial<Record<Kind, number>> }
interface Review { id: string; reviewer_username?: string; reviewer_display_name?: string; rating: number; comment?: string; created_at: string }

const PAGE = 12;
const KINDS: Record<Kind, { vi: string; en: string; Icon: typeof Tag; badge: string; tile: string }> = {
  // Registered on chain (AssetRegistry records the content hash; no NFT is minted).
  asset_registered: { vi: 'Đã chứng nhận', en: 'Certified', Icon: ShieldCheck, badge: 'bg-indigo-600 text-white', tile: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10' },
  nft_owned: { vi: 'NFT', en: 'NFT', Icon: BadgeCheck, badge: 'bg-purple-600 text-white', tile: 'text-purple-600 dark:text-purple-400 bg-purple-500/10' },
  asset_sold: { vi: 'Đã bán', en: 'Sold', Icon: ShoppingBag, badge: 'bg-emerald-600 text-white', tile: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10' },
  asset_listed: { vi: 'Đang niêm yết', en: 'Listed', Icon: Store, badge: 'bg-blue-600 text-white', tile: 'text-blue-600 dark:text-blue-400 bg-blue-500/10' },
};
// Static class names so Tailwind keeps them; one is picked per item, the same every time.
const ARTWORK = [
  'from-purple-500 via-fuchsia-500 to-pink-500', 'from-sky-500 via-blue-600 to-indigo-600', 'from-emerald-400 via-teal-500 to-cyan-600',
  'from-amber-400 via-orange-500 to-rose-500', 'from-indigo-500 via-violet-500 to-purple-600', 'from-rose-500 via-red-500 to-orange-500',
];
const artworkOf = (id: string) => ARTWORK[[...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % ARTWORK.length];
const CHAINS: Record<number, string> = { 43113: 'Avalanche Fuji', 43114: 'Avalanche' };
const safeImage = (url?: string) => (url && /^(https?:\/\/|\/)/.test(url) ? url : undefined);

interface ProfilePortfolioPanelProps {
  username: string;
  account: string;
  lang: 'VN' | 'EN';
  /** The signed-in user's own profile: empty states may invite them to list an asset. */
  isOwn?: boolean;
  /** NUMERIC(3,2) as a string, meaningless without reviews. */
  rating?: string;
  reviewCount?: number;
}

export default function ProfilePortfolioPanel({ username, account, lang, isOwn = false, rating, reviewCount = 0 }: ProfilePortfolioPanelProps) {
  const vn = lang === 'VN';
  const tr = (a: string, b: string) => (vn ? a : b);
  const session = useSession();
  const [tab, setTab] = useState<Tab>('all');
  const kind = tab === 'all' || tab === 'reviews' ? '' : tab;
  const portfolioPage = (k: string) => ({ pageParam }: { pageParam: number }) =>
    api<Page>(`/profiles/${encodeURIComponent(username)}/portfolio?limit=${PAGE}&offset=${pageParam}${k ? `&kind=${k}` : ''}`);
  const nextOffset = (page: Page, pages: Page[]) => (page.items.length === PAGE ? pages.length * PAGE : undefined);
  // The all-kinds query always runs: its counts fill the tabs and the summary.
  const all = useInfiniteQuery({ queryKey: ['profiles', 'portfolio', account, username, ''], initialPageParam: 0, queryFn: portfolioPage(''), getNextPageParam: nextOffset });
  const byKind = useInfiniteQuery({ queryKey: ['profiles', 'portfolio', account, username, kind], initialPageParam: 0, enabled: !!kind, queryFn: portfolioPage(kind), getNextPageParam: nextOffset });
  const reviews = useInfiniteQuery({
    queryKey: ['profiles', 'reviews', account, username], initialPageParam: 0, enabled: tab === 'reviews',
    queryFn: ({ pageParam }) => api<{ reviews: Review[] }>(`/profiles/${encodeURIComponent(username)}/reviews?limit=20&offset=${pageParam}`),
    getNextPageParam: (page, pages) => (page.reviews.length === 20 ? pages.length * 20 : undefined),
  });
  const items = kind ? byKind : all;
  const query = tab === 'reviews' ? reviews : items;
  const counts = all.data?.pages[0]?.counts ?? {};
  const total = (counts.asset_registered ?? 0) + (counts.nft_owned ?? 0) + (counts.asset_sold ?? 0) + (counts.asset_listed ?? 0);
  const list = items.data?.pages.flatMap(p => p.items) ?? [];
  const reviewList = reviews.data?.pages.flatMap(p => p.reviews) ?? [];
  const average = reviewCount > 0 && rating ? Number(rating) : undefined;
  const date = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(vn ? 'vi-VN' : 'en-US', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: 'all', label: tr('Tất cả', 'All'), count: all.data ? total : undefined },
    // Wallet NFTs only get a tab once there are some: the platform mints none itself.
    ...(Object.keys(KINDS) as Kind[]).filter(k => k !== 'nft_owned' || (counts.nft_owned ?? 0) > 0)
      .map(k => ({ key: k as Tab, label: vn ? KINDS[k].vi : KINDS[k].en, count: all.data ? counts[k] ?? 0 : undefined })),
    { key: 'reviews', label: tr('Đánh giá', 'Reviews'), count: reviewCount },
  ];
  const stats = [
    { key: 'asset_registered' as Tab, label: tr('Tài sản đã chứng nhận', 'Certified assets'), value: counts.asset_registered, ...KINDS.asset_registered },
    { key: 'asset_sold' as Tab, label: tr('Tài sản đã bán', 'Assets sold'), value: counts.asset_sold, ...KINDS.asset_sold },
    { key: 'asset_listed' as Tab, label: tr('Đang niêm yết', 'Listed now'), value: counts.asset_listed, ...KINDS.asset_listed },
  ];
  const empty: Record<Tab, string> = {
    all: tr('Chưa có tài sản nào trong portfolio.', 'No assets in this portfolio yet.'),
    asset_registered: tr('Chưa có tài sản nào được chứng nhận trên blockchain.', 'No assets certified on the blockchain yet.'),
    nft_owned: tr('Chưa có NFT nào trong ví đã liên kết.', 'No NFTs in the linked wallets yet.'),
    asset_sold: tr('Chưa bán tài sản nào.', 'No assets sold yet.'),
    asset_listed: tr('Không có tài sản đang niêm yết.', 'No assets listed right now.'),
    reviews: isOwn ? tr('Chưa có đánh giá. Hoàn tất giao dịch Escrow để nhận đánh giá đầu tiên.', 'No reviews yet. Complete an escrow transaction to get your first one.') : tr('Chưa có đánh giá.', 'No reviews yet.'),
  };
  const card = 'bg-bg-card border border-border-primary rounded-3xl';

  return <section aria-label={tr('Portfolio on-chain', 'On-chain portfolio')} className="flex flex-col gap-5 text-left">
    <div className={`${card} p-5 sm:p-6 space-y-5 relative overflow-hidden`}>
      <div aria-hidden className="absolute -top-16 -right-10 w-72 h-40 bg-gradient-to-bl from-purple-500/15 via-brand-cobalt/10 to-transparent rounded-full blur-3xl pointer-events-none" />
      <div className="relative flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0"><LayoutGrid className="w-5 h-5" /></span>
        <div>
          <h2 className="text-base font-extrabold text-text-primary">{tr('Portfolio on-chain & đánh giá', 'On-chain portfolio & reviews')}</h2>
          <p className="text-xs text-text-muted">{tr('Tài sản số đã xác minh trên blockchain Avalanche và đánh giá từ giao dịch thật.', 'Digital assets verified on Avalanche and reviews from real transactions.')}</p>
        </div>
      </div>
      <div className="relative grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map(({ key, label, value, Icon, tile }) => <button key={key} onClick={() => setTab(key)} aria-label={`${label}: ${value ?? '…'}`}
          className={`p-4 rounded-2xl border text-left transition-colors cursor-pointer ${tab === key ? 'border-brand-cobalt/50 bg-brand-cobalt/5' : 'border-border-primary bg-bg-secondary/50 hover:border-brand-cobalt/30'}`}>
          <span className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2 ${tile}`}><Icon className="w-4 h-4" /></span>
          <p className="text-2xl font-extrabold font-mono text-text-primary">{value ?? '–'}</p>
          <p className="text-[11px] font-bold text-text-muted">{label}</p>
        </button>)}
        <button onClick={() => setTab('reviews')} aria-label={`${tr('Đánh giá', 'Reviews')}: ${average !== undefined ? average.toFixed(1) : '–'}`}
          className={`p-4 rounded-2xl border text-left transition-colors cursor-pointer ${tab === 'reviews' ? 'border-brand-cobalt/50 bg-brand-cobalt/5' : 'border-border-primary bg-bg-secondary/50 hover:border-brand-cobalt/30'}`}>
          <span className="w-8 h-8 rounded-lg flex items-center justify-center mb-2 text-amber-500 bg-amber-500/10"><Star className="w-4 h-4" /></span>
          <p className="text-2xl font-extrabold font-mono text-text-primary">{average !== undefined ? average.toFixed(1) : '–'}<span className="text-xs text-text-muted font-bold">{average !== undefined ? '/5' : ''}</span></p>
          <p className="text-[11px] font-bold text-text-muted">{reviewCount} {tr('đánh giá', reviewCount === 1 ? 'review' : 'reviews')}</p>
        </button>
      </div>
    </div>

    <div role="tablist" aria-label={tr('Nhóm portfolio', 'Portfolio groups')} className="flex gap-1 p-1 rounded-2xl bg-bg-secondary border border-border-primary overflow-x-auto">
      {tabs.map(t => <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
        className={`flex-1 min-w-fit inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition-colors cursor-pointer ${tab === t.key ? 'bg-bg-card text-brand-cobalt shadow-sm' : 'text-text-muted hover:text-text-primary'}`}>
        {t.label}{t.count !== undefined && <span className={`min-w-5 px-1.5 py-0.5 rounded-md text-[10px] font-mono ${tab === t.key ? 'bg-brand-cobalt/10' : 'bg-bg-card border border-border-primary'}`}>{t.count}</span>}
      </button>)}
    </div>

    <div role="tabpanel" aria-label={tabs.find(t => t.key === tab)?.label}>
      {query.isPending && <div role="status" aria-label={tr('Đang tải', 'Loading')} className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {[0, 1, 2].map(i => <div key={i} className={`${card} overflow-hidden`}><div className="aspect-[4/3] bg-bg-secondary motion-safe:animate-pulse" /><div className="p-4 space-y-2"><div className="h-3 w-2/3 rounded bg-bg-secondary motion-safe:animate-pulse" /><div className="h-3 w-1/3 rounded bg-bg-secondary motion-safe:animate-pulse" /></div></div>)}
      </div>}
      {query.isError && <button onClick={() => query.refetch()} className="inline-flex items-center gap-2 text-sm font-bold text-brand-cobalt cursor-pointer"><RefreshCw className="w-4 h-4" />{tr('Không tải được dữ liệu. Thử lại', 'Could not load. Retry')}</button>}

      {tab !== 'reviews' && items.data && (list.length ? <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {list.map(it => {
          const meta = KINDS[it.kind as Kind];
          const image = safeImage(it.thumbnail_url);
          const link = profileExplorer(it.chain_id, it.tx_hash);
          const Icon = meta?.Icon ?? ImageIcon;
          return <article key={it.id} className={`${card} group overflow-hidden flex flex-col motion-safe:transition motion-safe:duration-200 hover:shadow-lg hover:border-brand-cobalt/30 motion-safe:hover:-translate-y-0.5`}>
            <div className="relative aspect-[4/3] overflow-hidden">
              {image
                ? <img src={image} alt="" loading="lazy" className="w-full h-full object-cover motion-safe:transition-transform motion-safe:duration-300 group-hover:scale-105" />
                : <div data-testid="artwork" className={`w-full h-full bg-gradient-to-br ${artworkOf(it.id)} flex items-center justify-center`}><Icon className="w-12 h-12 text-white/85 drop-shadow" /></div>}
              {meta && <span className={`absolute top-3 left-3 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-extrabold shadow ${meta.badge}`}><meta.Icon className="w-3 h-3" />{vn ? meta.vi : meta.en}</span>}
              {it.chain_id && CHAINS[it.chain_id] && <span className="absolute top-3 right-3 px-2 py-1 rounded-lg text-[10px] font-bold bg-black/55 text-white backdrop-blur-sm">{CHAINS[it.chain_id]}</span>}
            </div>
            <div className="p-4 flex flex-col gap-2 flex-1">
              <h3 className="text-sm font-extrabold text-text-primary line-clamp-2 break-words">{it.title || (vn ? meta?.vi : meta?.en) || tr('Tài sản số', 'Digital asset')}</h3>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-text-muted">
                {it.token_id && <span className="px-2 py-0.5 rounded-md bg-bg-secondary border border-border-primary font-mono font-bold text-text-primary">#{it.token_id}</span>}
                {it.occurred_at && <time dateTime={it.occurred_at}>{date(it.occurred_at)}</time>}
              </div>
              {link && <a href={link} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-brand-cobalt/30 text-brand-cobalt hover:bg-brand-cobalt hover:text-white transition-colors">
                {tr('Xác minh trên Snowtrace', 'Verify on Snowtrace')}<ExternalLink className="w-3.5 h-3.5" />
              </a>}
            </div>
          </article>;
        })}
      </div> : <Empty icon={tab === 'all' ? LayoutGrid : KINDS[tab as Kind].Icon} text={empty[tab]}>
        {isOwn && canSell(session) && tab !== 'nft_owned' && <button onClick={() => requestOpen({ role: 'freelancer', tab: 'asset-upload' })} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-brand-cobalt text-white hover:opacity-90 cursor-pointer">
          <PlusCircle className="w-4 h-4" />{tr('Đăng tài sản đầu tiên', 'List your first asset')}
        </button>}
      </Empty>)}

      {tab === 'reviews' && reviews.data && (reviewList.length ? <div className="grid md:grid-cols-2 gap-4">
        {reviewList.map(r => {
          const name = r.reviewer_display_name || r.reviewer_username || tr('Người dùng Prova', 'Prova user');
          return <article key={r.id} className={`${card} p-5 space-y-3`}>
            <div className="flex items-center gap-3">
              <span aria-hidden className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-cobalt to-purple-600 text-white text-sm font-extrabold flex items-center justify-center shrink-0">{initialsOf(name)}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold text-text-primary truncate">{name}</p>
                {r.reviewer_username && <p className="text-[11px] text-text-muted truncate">@{r.reviewer_username}</p>}
              </div>
              <span role="img" aria-label={`${r.rating}/5`} className="flex shrink-0">
                {[1, 2, 3, 4, 5].map(n => <Star key={n} aria-hidden className={`w-3.5 h-3.5 ${n <= r.rating ? 'fill-amber-400 text-amber-400' : 'text-border-primary'}`} />)}
              </span>
            </div>
            {r.comment && <p className="text-xs text-text-primary leading-relaxed flex gap-2"><MessageSquareQuote aria-hidden className="w-4 h-4 text-text-muted shrink-0" />{r.comment}</p>}
            <time dateTime={r.created_at} className="block text-[11px] text-text-muted">{date(r.created_at)}</time>
          </article>;
        })}
      </div> : <Empty icon={Star} text={empty.reviews} />)}

      {query.hasNextPage && <div className="flex justify-center mt-5">
        <button disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold border border-border-primary bg-bg-card text-text-primary hover:border-brand-cobalt/40 disabled:opacity-50 cursor-pointer">
          {query.isFetchingNextPage && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{tr('Tải thêm', 'Load more')}
        </button>
      </div>}
    </div>
  </section>;
}

function Empty({ icon: Icon, text, children }: { icon: typeof Tag; text: string; children?: React.ReactNode }) {
  return <div className="flex flex-col items-center justify-center gap-3 py-14 px-6 text-center bg-bg-card border border-dashed border-border-primary rounded-3xl">
    <span className="w-14 h-14 rounded-2xl bg-bg-secondary flex items-center justify-center text-text-muted"><Icon className="w-7 h-7 opacity-60" /></span>
    <p className="text-sm text-text-muted max-w-sm">{text}</p>
    {children}
  </div>;
}
