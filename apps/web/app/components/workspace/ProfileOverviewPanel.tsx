'use client';

import React, { useId, useState } from 'react';
import {
  Award, Briefcase, CheckCircle2, ChevronRight, Clock, ExternalLink, Image as ImageIcon,
  Plus, RefreshCw, ShieldCheck, SlidersHorizontal, Sparkles, Star, Tags, User, UserCheck, Wallet,
} from 'lucide-react';
import { formatProfileMoney, profileExplorer, useMyProfileOverview, type ProfileActivity } from '../../../lib/profile';
import type { WalletKind } from '../../../lib/walletBrand';
import WalletBrandIcon, { walletBrandNames } from '../shared/WalletBrandIcon';
import { DIALOG_BTN, Dialog } from '../project-ui';

/** Activities shown on the overview card; the rest open in the history dialog. */
export const RECENT_ACTIVITIES = 4;

interface ProfileOverviewPanelProps {
  account: string;
  lang: 'VN' | 'EN';
  onOpen: (tab: 'wallets' | 'security' | 'kyc' | 'skills') => void;
  skills?: string[];
  kycStatus?: string;
  walletBrands?: Record<string, WalletKind>;
}

export default function ProfileOverviewPanel({ account, lang, onOpen, skills = [], kycStatus, walletBrands = {} }: ProfileOverviewPanelProps) {
  const vn = lang === 'VN';
  const query = useMyProfileOverview(account);
  const gradientId = useId();
  // The button that opened the history dialog, where focus returns; null while it is closed.
  const [historyFrom, setHistoryFrom] = useState<HTMLElement | null>(null);
  const data = query.data?.pages[0];
  const brands = [...new Set(Object.values(walletBrands))];
  const cardClass = 'bg-bg-card border border-border-primary rounded-3xl p-6 shadow-[0_12px_24px_rgba(0,0,0,0.01)]';

  if (query.isPending) return (
    <section role="status" className={cardClass}>
      <p className="mb-4 text-sm text-text-muted">{vn ? 'Đang tải thống kê và lịch sử...' : 'Loading statistics and history...'}</p>
      <div aria-hidden="true" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map(i => <div key={i} className="h-24 rounded-2xl bg-bg-secondary motion-safe:animate-pulse" />)}
      </div>
    </section>
  );
  if (!data) return (
    <div className={cardClass}>
      <button onClick={() => query.refetch()} className="inline-flex items-center gap-2 text-sm font-bold text-brand-cobalt">
        <RefreshCw className="w-4 h-4" />
        {vn ? 'Không tải được thống kê. Thử lại' : 'Could not load statistics. Retry'}
      </button>
    </div>
  );

  const kycLabels: Record<string, string> = {
    approved: vn ? 'Đã xác minh KYC' : 'KYC verified',
    pending: vn ? 'KYC đang xét duyệt' : 'KYC under review',
    rejected: vn ? 'KYC chưa được duyệt' : 'KYC rejected',
    none: vn ? 'Chưa xác minh KYC' : 'KYC not verified',
  };
  // One icon per wallet software, plus a generic one while some linked wallet's software is still unknown.
  const unbranded = Math.max(0, data.linked_wallets - Object.keys(walletBrands).length);
  const walletIcons: (WalletKind | undefined)[] = brands.length ? [...brands, ...(unbranded ? [undefined] : [])] : [];
  const setupCards = [
    {
      tab: 'wallets' as const, Icon: Wallet, color: 'bg-brand-cobalt/10 text-brand-cobalt',
      title: `${data.linked_wallets} ${vn ? 'Ví Web3' : 'Web3 Wallets'}`,
      description: brands.length ? brands.map(brand => walletBrandNames[brand]).join(', ') : (vn ? 'Ví đã liên kết' : 'Linked wallets'), action: vn ? 'Quản lý ví' : 'Manage Wallets',
    },
    {
      tab: 'security' as const, Icon: ShieldCheck, color: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      title: data.totp_enabled ? (vn ? '2FA đang bật' : '2FA enabled') : (vn ? '2FA chưa bật' : '2FA not enabled'),
      description: 'Authenticator TOTP', action: vn ? 'Thiết lập nhanh' : 'Quick Setup',
    },
    {
      tab: 'kyc' as const, Icon: UserCheck, color: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
      title: kycLabels[kycStatus || ''] || (vn ? 'Trạng thái KYC chưa rõ' : 'KYC status unavailable'),
      description: vn ? 'Xác minh danh tính' : 'Identity verification', action: vn ? 'Thiết lập nhanh' : 'Quick Setup',
    },
    {
      tab: 'skills' as const, Icon: Tags, color: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
      title: `${skills.length} Skill Tags`, description: vn ? 'Kỹ năng chuyên môn' : 'Work categories',
      action: vn ? 'Thiết lập nhanh' : 'Quick Setup',
    },
  ];
  const stats = [
    {
      title: vn ? 'Đánh giá uy tín' : 'Rating Score', Icon: Star, color: 'text-amber-500 bg-amber-500/10',
      value: data.review_count ? `${data.rating_average} / 5` : (vn ? 'Chưa có đánh giá' : 'No reviews yet'), small: !data.review_count,
    },
    {
      title: vn ? 'Giao dịch hoàn tất' : 'Completed transactions', Icon: Briefcase, color: 'text-blue-500 bg-blue-500/10',
      value: String(data.completed_projects), small: false,
    },
    {
      title: vn ? 'Doanh thu Escrow' : 'Escrow earnings', Icon: Wallet, color: 'text-purple-500 bg-purple-500/10',
      value: data.earnings.map(e => formatProfileMoney(e.currency, e.amount)).join(' · ') || (data.unknown_earnings ? '—' : '0'), small: false,
    },
    {
      title: vn ? 'Tài sản đã chứng nhận' : 'Certified assets', Icon: ImageIcon, color: 'text-emerald-500 bg-emerald-500/10',
      value: String(data.assets_registered ?? 0), small: false,
    },
  ];
  const labels: Record<string, string> = {
    PROFILE_UPDATED: vn ? 'Cập nhật hồ sơ' : 'Profile updated',
    PROFILE_PORTFOLIO_ADDED: vn ? 'Thêm tài sản vào portfolio' : 'Asset added to portfolio',
    PROFILE_PORTFOLIO_REMOVED: vn ? 'Tài sản rời portfolio' : 'Asset left portfolio',
    'review.received': vn ? 'Nhận đánh giá giao dịch' : 'Transaction review received',
    'escrow.completed': vn ? 'Giao dịch Escrow hoàn tất' : 'Escrow transaction completed',
  };
  const activityStyles: Record<string, { Icon: typeof User; color: string }> = {
    PROFILE_UPDATED: { Icon: User, color: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/15' },
    PROFILE_PORTFOLIO_ADDED: { Icon: ImageIcon, color: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/15' },
    PROFILE_PORTFOLIO_REMOVED: { Icon: ImageIcon, color: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/15' },
    'review.received': { Icon: Star, color: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/15' },
    'escrow.completed': { Icon: Award, color: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/15' },
  };
  const activities = [...new Map(query.data!.pages.flatMap(p => p.activities).map(a => [a.id, a])).values()];
  const activityItem = (a: ProfileActivity) => {
    const link = profileExplorer(a.chain_id, a.tx_hash);
    const { Icon, color } = activityStyles[a.kind] || { Icon: Clock, color: 'bg-bg-secondary text-text-muted border-border-primary' };
    return <li key={a.id} className="flex items-start gap-3.5 p-2 rounded-2xl hover:bg-bg-secondary/40 transition-colors">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${color}`}><Icon className="w-4.5 h-4.5" /></div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-text-primary leading-snug">{labels[a.kind] || a.kind}</p>
        {a.title && <p className="text-xs text-text-muted break-words mt-0.5">{a.title}</p>}
        <time dateTime={a.at} className="text-[10.5px] text-text-muted mt-1 block">{new Date(a.at).toLocaleString(vn ? 'vi-VN' : 'en-US')}</time>
        {link && <a className="inline-flex items-center gap-1 text-brand-cobalt text-xs mt-1 hover:underline" href={link} target="_blank" rel="noopener noreferrer">{vn ? 'Xem giao dịch' : 'View transaction'}<ExternalLink className="w-3 h-3" /></a>}
      </div>
    </li>;
  };
  const points = data.reputation_history;
  const chartPoints = points.map((p, i) => ({ x: points.length === 1 ? 150 : 6 + i * 288 / (points.length - 1), y: 88 - p.score * 0.76 }));
  const line = chartPoints.map(p => `${p.x},${p.y}`).join(' ');

  return <div className="flex flex-col gap-6 text-left">
    <section aria-label={vn ? 'Thiết lập hồ sơ' : 'Profile setup'} className={`${cardClass} grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-4`}>
      {setupCards.map(({ tab, Icon, color, title, description, action }) => (
        <div key={tab} className="flex items-center gap-3 p-3 rounded-2xl bg-bg-secondary/60 border border-border-primary/50 min-w-0">
          {tab === 'wallets' && walletIcons.length > 0 ? <div className="flex -space-x-2 shrink-0">
            {walletIcons.map((brand, i) => <div key={brand ?? 'unknown'} title={brand ? walletBrandNames[brand] : (vn ? 'Ví Web3 chưa rõ loại' : 'Web3 wallet, type unknown')} style={{ zIndex: walletIcons.length - i }} className="relative w-8 h-8 rounded-xl bg-bg-card border border-border-primary flex items-center justify-center shadow-sm"><WalletBrandIcon brand={brand} className={brand ? 'w-5 h-5' : 'w-4 h-4 text-text-muted'} /></div>)}
          </div> : <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${color}`}><Icon className="w-5 h-5" /></div>}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-extrabold text-text-primary">{title}</p>
            <p className="text-[11px] text-text-muted mt-0.5 truncate" title={description}>{description}</p>
          </div>
          <button onClick={() => onOpen(tab)} aria-label={`${action}: ${title}`} className="px-3 py-1.5 rounded-xl bg-bg-card text-brand-cobalt hover:bg-brand-cobalt hover:text-white border border-border-primary text-[11px] font-bold transition-colors cursor-pointer shrink-0">
            {action}
          </button>
        </div>
      ))}
    </section>

    <section aria-label={vn ? 'Thống kê hồ sơ' : 'Profile statistics'} className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {stats.map(({ title, Icon, color, value, small }) => (
        <div key={title} className="bg-bg-card border border-border-primary rounded-3xl p-5 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex flex-col justify-between hover:border-brand-cobalt/20 transition-colors min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-xs font-bold text-text-muted">{title}</span>
            <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${color}`}><Icon className="w-4 h-4" /></span>
          </div>
          <p className={`font-bold text-text-primary tracking-tight break-words ${small ? 'text-base' : 'text-2xl sm:text-3xl font-mono'}`}>{value}</p>
        </div>
      ))}
    </section>
    {data.unknown_earnings > 0 && <p className="text-xs text-text-muted">{vn ? `${data.unknown_earnings} giao dịch cũ chưa có dữ liệu số tiền, chưa cộng vào thu nhập.` : `${data.unknown_earnings} older transactions have no amount data and are excluded from earnings.`}</p>}

    <section className={cardClass}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-sm font-extrabold text-text-primary uppercase tracking-wider flex items-center gap-2">
          <Sparkles className="w-4.5 h-4.5 text-brand-cobalt" /><span>{vn ? 'Kỹ năng nổi bật & Skill Tags' : 'Featured Skills & Skill Tags'}</span>
        </h2>
        <button onClick={() => onOpen('skills')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-brand-cobalt hover:bg-brand-cobalt/10 border border-brand-cobalt/20 transition-colors cursor-pointer">
          <SlidersHorizontal className="w-3.5 h-3.5" />{vn ? 'Quản lý Skill tags' : 'Manage Skill Tags'}
        </button>
      </div>
      {!skills.length && <p className="text-xs text-text-muted mb-3">{vn ? 'Chưa thêm kỹ năng.' : 'No skills added yet.'}</p>}
      <div className="flex flex-wrap gap-2.5">
        {skills.map(skill => <span key={skill} className="px-4 py-2 rounded-xl bg-bg-secondary border border-border-primary text-text-primary text-xs font-bold hover:border-brand-cobalt/30 transition-colors">{skill}</span>)}
        <button onClick={() => onOpen('skills')} className="px-3.5 py-2 rounded-xl border border-dashed border-border-primary hover:border-brand-cobalt text-brand-cobalt text-xs font-bold transition-colors hover:bg-brand-cobalt/5 cursor-pointer flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" />{vn ? 'Thêm skill' : 'Add Skill'}
        </button>
      </div>
    </section>

    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <section className={`${cardClass} flex flex-col justify-between`}>
        <div>
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-extrabold text-text-primary uppercase tracking-wider flex items-center gap-2"><Award className="w-4 h-4 text-brand-cobalt" />{vn ? 'Điểm uy tín' : 'Reputation score'}</h2>
            <CheckCircle2 className="w-4 h-4 text-brand-cobalt" />
          </div>
          <p className={`font-bold text-brand-cobalt tracking-tight my-4 ${data.reputation_score === null ? 'text-xl' : 'text-4xl font-mono'}`}>
            {data.reputation_score === null ? (vn ? 'Chưa đủ dữ liệu' : 'Not enough data') : `${data.reputation_score}/100`}
          </p>
          <p className="text-xs text-text-muted leading-relaxed">{vn ? 'Điểm = trung bình đánh giá từ giao dịch đã xác minh × 20. Không tính đánh giá đã bị ẩn.' : 'Score = average verified transaction rating × 20. Hidden reviews are excluded.'}</p>
          <div className="w-full h-28 mt-4 rounded-2xl bg-bg-secondary/40 border border-border-primary/50 overflow-hidden">
            {points.length > 0 ? <svg role="img" aria-label={vn ? 'Lịch sử điểm uy tín' : 'Reputation history'} viewBox="0 0 300 100" preserveAspectRatio="none" className="w-full h-full text-brand-cobalt">
              <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity="0.22" /><stop offset="100%" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
              <polygon points={`${chartPoints[0].x},100 ${line} ${chartPoints[chartPoints.length - 1].x},100`} fill={`url(#${gradientId})`} />
              <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              {points.map((p, i) => <circle key={p.at} cx={chartPoints[i].x} cy={chartPoints[i].y} r="2" fill="currentColor"><title>{new Date(p.at).toLocaleDateString(vn ? 'vi-VN' : 'en-US')}: {p.score}/100</title></circle>)}
            </svg> : <div className="h-full flex flex-col items-center justify-center gap-2 text-text-muted px-4 text-center"><Award className="w-6 h-6 opacity-50" /><p className="text-xs">{vn ? 'Chưa có lịch sử điểm uy tín.' : 'No reputation history yet.'}</p></div>}
          </div>
        </div>
        <div className="mt-6 pt-4 border-t border-border-primary/40 flex items-center gap-2 text-xs font-semibold text-text-muted"><ShieldCheck className="w-4 h-4 shrink-0" /><span>{vn ? 'Dựa trên đánh giá giao dịch đã xác minh' : 'Based on verified transaction reviews'}</span></div>
      </section>

      <section className={`${cardClass} flex flex-col`}>
        <div className="flex items-center justify-between gap-3 mb-4"><h2 className="text-sm font-extrabold text-text-primary uppercase tracking-wider">{vn ? 'Lịch sử hoạt động' : 'Activity history'}</h2><Clock className="w-4 h-4 text-text-muted shrink-0" /></div>
        {!activities.length && <div className="flex-1 flex flex-col items-center justify-center gap-3 py-8 text-text-muted"><Clock className="w-8 h-8 opacity-40" /><p className="text-sm">{vn ? 'Chưa có hoạt động.' : 'No activity yet.'}</p></div>}
        {/* Only the latest few here; the whole history opens in a dialog so the page stays short. */}
        <ol className="space-y-2">{activities.slice(0, RECENT_ACTIVITIES).map(activityItem)}</ol>
        {(activities.length > RECENT_ACTIVITIES || query.hasNextPage) && <div className="mt-auto pt-4 border-t border-border-primary/40 flex justify-end">
          <button onClick={e => setHistoryFrom(e.currentTarget)} className="inline-flex items-center gap-1 text-xs font-bold text-brand-cobalt hover:underline cursor-pointer">
            {vn ? 'Xem tất cả hoạt động' : 'View all activity'}<ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>}
      </section>
      {historyFrom && <Dialog size="wide" title={vn ? 'Lịch sử hoạt động' : 'Activity history'} onClose={() => setHistoryFrom(null)} returnFocusTo={historyFrom}
        actions={<button onClick={() => setHistoryFrom(null)} className={DIALOG_BTN.cancel}>{vn ? 'Đóng' : 'Close'}</button>}>
        <ol className="space-y-1 max-h-[60vh] overflow-y-auto -mx-2 px-2">{activities.map(activityItem)}</ol>
        {query.isFetchNextPageError && <p role="alert" className="text-xs text-rose-600">{vn ? 'Không tải được hoạt động cũ hơn. Vui lòng thử lại.' : 'Could not load older activity. Please try again.'}</p>}
        {query.hasNextPage && <button className="w-full py-2 rounded-xl border border-border-primary text-xs font-bold text-brand-cobalt hover:bg-brand-cobalt/5 disabled:opacity-50 cursor-pointer" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
          {query.isFetchingNextPage ? (vn ? 'Đang tải...' : 'Loading...') : (vn ? 'Tải hoạt động cũ hơn' : 'Load older activity')}
        </button>}
      </Dialog>}
    </div>
  </div>;
}
