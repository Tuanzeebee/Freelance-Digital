'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck, Check, Download, Edit3, ExternalLink, Eye, FileArchive, GitBranch, KeyRound, Link2, MessageSquare, Pause, Play, ShieldCheck,
} from 'lucide-react';

import { isFull, shownImages, track, useAsset, useAssetMutations, useCategories } from '@/lib/assets';
import { useOpenChatAbout } from '../workspace/chat/useOpenChatAbout';
import { formatBytes, formatDate, shortAddress } from '@/lib/format';
import type { License } from '@/lib/assets';
import { offeredLicenses, slotLabel, tierName } from '@/lib/licenses';
import { currentOrder, orderStep, payOptions, useLicenseAvailability, useMyOrders, usePaymentMethods, type PayChoice } from '@/lib/orders';
import { isSandbox } from '@/lib/sandboxWallet';
import { signIn } from '@/lib/signIn';
import { useSession } from '@/lib/session';
import { CHAIN } from '@/lib/wagmi';

import { AssetImageGrid } from './AssetImages';
import AddToCartButton from './AddToCartButton';
import ReportViolationButton from './ReportViolationButton';
import { CheckoutPanel, DownloadButton } from './CheckoutPanel';
import { LicensePicker } from './LicensePicker';
import PaymentMethodPicker from './PaymentMethodPicker';
import { OwnershipCard } from './VerifyNFTOwnershipView';
import styles from './AssetDetailsView.module.css';
import {
  BackLink, Button, Chip, CopyValue, ErrorBox, Lang, PipelineTrack, PreviewPanel, Price, ReasonCard, RegisterOnChain, Shimmer, StatusBadge, WalletAvatar,
  TypeIcon, assetTypeLabel, card, heading, licenseDetail, t, trustChecks,
} from './ui';

interface AssetDetailsViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  assetId: string;
  onBack: () => void;
  /** Owner actions (edit price/metadata, publish a new version). */
  onEdit?: (assetId: string) => void;
  onNewVersion?: (assetId: string) => void;
  /** Jump to another asset (e.g. the original a duplicate points to). */
  onOpenAsset?: (assetId: string) => void;
}

function DetailsSkeleton() {
  return (
    <div className="max-w-7xl mx-auto grid lg:grid-cols-[1fr_380px] gap-8" aria-busy="true">
      <div className="space-y-4">
        <Shimmer className="h-5 w-40" />
        <Shimmer className="h-12 w-3/4" />
        <Shimmer className="h-4 w-full" />
        <Shimmer className="h-4 w-2/3" />
        <Shimmer className="h-72 mt-6" />
      </div>
      <Shimmer className="h-96" />
    </div>
  );
}

/** Long descriptions start clamped to three lines with a toggle to read the rest. */
export function Description({ lang, text }: { lang: Lang; text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 280 || text.split('\n').length > 4;
  return (
    <div className={styles.description}>
      <p className={`text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words ${long && !open ? 'line-clamp-3' : ''}`}>{text}</p>
      {long && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="mt-1.5 text-[13px] font-semibold text-brand-cobalt hover:underline cursor-pointer">
          {open ? t(lang, 'Thu gọn', 'Show less') : t(lang, 'Xem thêm', 'Show more')}
        </button>
      )}
    </div>
  );
}

const sideTitle = `text-[15px] font-bold ${heading}`;

/**
 * Opens (or reuses) the chat with the seller about this asset, so a seller with many assets knows
 * which one the buyer means (ADR-034). Falls back to a plain chat if the asset is not shareable.
 */
function MessageSellerButton({ lang, sellerId, assetId }: { lang: Lang; sellerId: string; assetId: string }) {
  const session = useSession();
  const { open: openAbout, opening, failed } = useOpenChatAbout();
  if (!session) {
    return (
      <Link href="/?v=login" data-auth-intent="" onClick={signIn} className="flex items-center justify-center gap-2 w-full h-10 rounded-xl border border-slate-200 dark:border-white/[0.08] text-[13px] font-semibold text-[#0A2540] dark:text-slate-100 hover:border-slate-300">
        <MessageSquare className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Đăng nhập để nhắn tin', 'Sign in to message')}
      </Link>
    );
  }
  if (session.accountId === sellerId) return null;
  const open = () => openAbout({ kind: 'asset', id: assetId }, { fallbackPeer: sellerId });
  return (
    <>
      <Button variant="secondary" className="w-full" loading={opening} onClick={open}>
        <MessageSquare className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Nhắn tin với người bán', 'Message seller')}
      </Button>
      {failed && <p role="alert" className="text-xs text-rose-600">{t(lang, 'Không mở được cuộc trò chuyện. Vui lòng thử lại.', 'Could not open the chat. Please try again.')}</p>}
    </>
  );
}

export default function AssetDetailsView({ lang, assetId, onBack, onEdit, onNewVersion, onOpenAsset }: AssetDetailsViewProps) {
  const q = useAsset(assetId);
  const categories = useCategories();
  const { list, unlist } = useAssetMutations();
  const session = useSession();
  const signedIn = !!session;
  const myOrders = useMyOrders('buyer', assetId, signedIn);
  // A listing without the bank rail belongs to a sandbox seller (ADR-054).
  const methods = usePaymentMethods(assetId, signedIn).data;
  const demo = !!methods && !methods.includes('vietqr');
  const availability = useLicenseAvailability(assetId);
  const [picked, setPicked] = useState<License | null>(null);
  const [payPick, setPayPick] = useState<PayChoice | null>(null);

  useEffect(() => {
    track(assetId, 'view'); // server ignores owners and dedupes per viewer
  }, [assetId]);

  if (q.isLoading) return <DetailsSkeleton />;
  if (q.error || !q.data) return <div className="max-w-7xl mx-auto"><ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} /></div>;

  const a = q.data.asset;
  const owner = isFull(a) ? a : null;
  // Same query as CheckoutPanel's (shared cache): a paid buyer is not offered the cart.
  const myOrder = currentOrder(myOrders.data);
  const bought = !!myOrder && orderStep(myOrder.status) >= 1;
  const payOpts = payOptions(methods, isSandbox(session));
  const pay = payOpts.find((o) => o.id === payPick && o.enabled)?.id ?? payOpts.find((o) => o.enabled)?.id;
  // Only while a new order can still be started, and when there is something to compare.
  const showPay = !!methods && payOpts.length > 1 && !bought && myOrder?.status !== 'AWAITING_PAYMENT';
  const category = categories.data?.find((c) => c.slug === a.category);
  const saleErr = list.error ?? unlist.error;
  const explorer = CHAIN.blockExplorers?.default.url;
  const registered = owner ? owner.status === 'REGISTERED' : !!a.onchain_asset_id;
  const offered = offeredLicenses(a);
  const sellable = (tier: License) => availability.data?.licenses.find((x) => x.tier === tier)?.available !== false;
  // Default: the cheapest license still for sale (offeredLicenses keeps tier order; the server sets price_vnd = cheapest).
  const chosenTier = picked ?? offered.filter((l) => sellable(l.tier)).sort((x, y) => x.price_vnd - y.price_vnd)[0]?.tier ?? null;
  const chosen = offered.find((l) => l.tier === chosenTier) ?? null;
  const soldOut = !!availability.data?.exclusive_sold || (offered.length > 0 && !chosen);

  const includes = [
    { icon: FileArchive, title: t(lang, 'Gói mã nguồn đầy đủ (.zip)', 'Full source bundle (.zip)'), body: `${a.file_count} file, ${formatBytes(a.size_bytes)}` },
    ...(offered.length ? offered : [{ tier: a.license, slots: null }]).map((l) => ({
      icon: KeyRound,
      title: `${t(lang, 'Giấy phép', 'License')} ${tierName(lang, l.tier)}${l.tier === 'extended' && l.slots ? ` · ${slotLabel(lang, l.slots)}` : ''}`,
      body: licenseDetail(lang, l.tier),
    })),
    { icon: Download, title: t(lang, 'Tải xuống bảo mật, có thời hạn', 'Secure, time-limited download'), body: t(lang, 'Liên kết riêng dùng trong 5 phút, giải mã khi tải', 'Private link valid for 5 minutes, decrypted as it streams') },
    { icon: Link2, title: t(lang, 'Bản ghi sở hữu công khai', 'Public ownership record'), body: t(lang, 'Đăng ký trên blockchain Avalanche', 'Registered on the Avalanche blockchain') },
  ];

  return (
    <div className={styles.details}>
      <BackLink onClick={onBack}>Marketplace</BackLink>

      <div className={styles.layout}>
        <div className={styles.content}>
          <header className={styles.intro}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-blue-50 dark:bg-brand-cobalt/10 text-brand-cobalt text-[11px] font-semibold">
                <TypeIcon type={a.asset_type} className="w-3.5 h-3.5" /> {assetTypeLabel(lang, a.asset_type)}
              </span>
              {category && <Chip>{lang === 'VN' ? category.name_vi : category.name_en}</Chip>}
              <Chip>v{a.version}</Chip>
              {owner && <StatusBadge lang={lang} status={owner.status} />}
              {owner?.sale_status === 'LISTED' && <Chip tone="success">{t(lang, 'Đang bán', 'Listed')}</Chip>}
              {owner?.sale_status === 'PAUSED' && <Chip tone="warn">{t(lang, 'Tạm ngừng bán', 'Paused')}</Chip>}
              {!owner && registered && <Chip tone="success">{t(lang, 'Đã đăng ký on-chain', 'Registered')}</Chip>}
              {!owner && a.listed_at && <Chip tone="success">{t(lang, 'Đang bán', 'Listed')}</Chip>}
            </div>
            <h1 className={styles.title}>{a.title}</h1>
            {a.description && <Description lang={lang} text={a.description} />}
            {a.tags.length > 0 && (
              <div className={styles.tags}>
                {a.tags.map((tag) => <span key={tag} className={`h-8 inline-flex items-center px-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.03] text-[13px] font-medium ${heading}`}>{tag}</span>)}
              </div>
            )}
            {owner && owner.status !== 'PASSED' && <ReasonCard lang={lang} asset={owner} onOpenAsset={onOpenAsset} />}
          </header>

          {owner ? (
            <section className={`${card} p-6 space-y-5`}>
              <p className={`text-sm font-bold ${heading}`}>{t(lang, 'Tiến trình kiểm định', 'Verification progress')}</p>
              <PipelineTrack lang={lang} status={owner.status} />
            </section>
          ) : (
            <section className={`${card} ${styles.verification}`} aria-labelledby="asset-verification-title">
              <div className={styles.sectionHeading}>
                <ShieldCheck className={styles.reportIcon} aria-hidden="true" />
                <h2 id="asset-verification-title">{t(lang, 'Báo cáo kiểm định', 'Verification report')}</h2>
                <Chip tone="success">{t(lang, '4/4 đạt', '4/4 passed')}</Chip>
              </div>
              <ul className={styles.checks}>
                {trustChecks(lang).map((c) => (
                  <li key={c.title} className={styles.check}>
                    <Check className="absolute top-3 right-3 w-3.5 h-3.5 text-emerald-600" strokeWidth={2.5} aria-label={t(lang, 'Đạt', 'Passed')} />
                    <span className="w-11 h-11 rounded-full grid place-items-center bg-blue-50 dark:bg-brand-cobalt/10 text-brand-cobalt">
                      <c.icon className="w-5 h-5" strokeWidth={1.75} />
                    </span>
                    <p className={`text-[13px] font-semibold ${heading}`}>{c.title}</p>
                    <p className="text-xs text-slate-500 leading-relaxed">{c.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div id="asset-preview" className={`${styles.preview} scroll-mt-4`}>
            <h2>{t(lang, 'Xem trước', 'Preview')}</h2>
            <PreviewPanel lang={lang} preview={a.preview} assetId={a.id}
              images={{ count: shownImages(a).length, node: <AssetImageGrid lang={lang} asset={a} /> }} />
          </div>
          {registered && <OwnershipCard lang={lang} assetId={a.id} />}
        </div>

        <aside className={styles.sidebar} aria-label={t(lang, 'Mua và thông tin tài sản', 'Purchase and asset information')}>
          <div className={`${card} ${styles.priceCard}`}>
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-slate-500">{owner || offered.length < 2 ? t(lang, 'Giá', 'Price') : t(lang, 'Chọn giấy phép', 'Choose a license')}</p>
              {registered && (
                <span className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <BadgeCheck className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Sở hữu đã xác minh', 'Verified ownership')}
                </span>
              )}
            </div>
            <div className={styles.priceValue}><Price vnd={chosen?.price_vnd ?? a.price_vnd} wei={chosen ? chosen.price_avax_wei || null : a.price_avax_wei} size="lg" demo={demo} /></div>
            {!owner && showPay && !soldOut && <PaymentMethodPicker lang={lang} options={payOpts} value={pay} onChange={setPayPick} />}
            {!owner && offered.length > 0 && (
              <LicensePicker lang={lang} demo={demo} licenses={offered} availability={availability.data} value={chosenTier} onChange={setPicked} />
            )}

            {/* Buyers download through their paid order; the owner always can. */}
            {owner ? (
              owner.status === 'REGISTERED' && <DownloadButton lang={lang} assetId={a.id} />
            ) : (
              <>
                {(!soldOut || bought) && <CheckoutPanel lang={lang} assetId={a.id} priceVnd={a.price_vnd} priceWei={a.price_avax_wei} license={chosen} pay={showPay ? pay : undefined} />}
                {!bought && !soldOut && !demo && <AddToCartButton lang={lang} assetId={a.id} license={chosenTier ?? undefined} />}
              </>
            )}
            {a.preview && (
              <Button variant="secondary" className="w-full" onClick={() => document.getElementById('asset-preview')?.scrollIntoView({ behavior: 'smooth' })}>
                <Eye className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Xem trước file', 'Preview files')}
              </Button>
            )}
          </div>

          <div className={`${card} ${styles.sideCard}`}>
            <p className={sideTitle}>{t(lang, 'Bạn nhận được', 'What you get')}</p>
            <ul className="space-y-4">
              {includes.map((i) => (
                <li key={i.title} className="grid grid-cols-[auto_1fr] items-center gap-3">
                  <span className="w-10 h-10 rounded-xl grid place-items-center bg-blue-50 dark:bg-brand-cobalt/10 text-brand-cobalt">
                    <i.icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0">
                    <p className={`text-[13px] font-semibold ${heading}`}>{i.title}</p>
                    <p className="text-xs text-slate-500 leading-snug">{i.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${card} ${styles.sideCard}`}>
            <p className={sideTitle}>{t(lang, 'Người bán', 'Seller')}</p>
            <div className="flex items-center gap-3">
              <WalletAvatar address={a.seller_wallet} size={44} />
              <div className="min-w-0 flex-1">
                {a.seller_wallet
                  ? <CopyValue lang={lang} value={a.seller_wallet} display={shortAddress(a.seller_wallet)} />
                  : <p className="text-[13px] text-slate-500">{t(lang, 'Ví đã xác thực SIWE', 'SIWE-verified wallet')}</p>}
              </div>
              {explorer && a.seller_wallet && (
                <a href={`${explorer}/address/${a.seller_wallet}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-white/[0.08] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-brand-cobalt">
                  Snowtrace <ExternalLink className="w-3.5 h-3.5" strokeWidth={2} />
                </a>
              )}
            </div>
            {!isFull(a) && <MessageSellerButton lang={lang} sellerId={a.seller_id} assetId={a.id} />}
            <dl className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-100 dark:border-white/[0.06]">
              <div>
                <dt className="text-xs text-slate-500">{t(lang, 'Niêm yết', 'Listed')}</dt>
                <dd className={`text-[13px] font-semibold mt-0.5 ${heading}`}>{a.listed_at ? formatDate(a.listed_at, lang) : '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">{t(lang, 'Mạng', 'Network')}</dt>
                <dd className={`text-[13px] font-semibold mt-0.5 ${heading}`}>{CHAIN.name}</dd>
              </div>
            </dl>
            {/* The owner never reports their own asset (the server answers 403 too). */}
            {!owner && (
              <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <ReportViolationButton lang={lang} assetId={a.id} />
              </div>
            )}
          </div>

          {owner && (
            <div className={`${card} p-6 space-y-3`}>
              <p className={sideTitle}>{t(lang, 'Quản lý tài sản', 'Manage asset')}</p>
              {owner.status === 'REGISTERED' && (
                owner.sale_status === 'LISTED' ? (
                  <Button variant="secondary" className="w-full" loading={unlist.isPending} onClick={() => unlist.mutate(a.id)}>
                    <Pause className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Tạm ngừng bán', 'Pause sales')}
                  </Button>
                ) : (
                  <Button className="w-full" loading={list.isPending} onClick={() => list.mutate(a.id)}>
                    <Play className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Niêm yết lên Marketplace', 'List on marketplace')}
                  </Button>
                )
              )}
              {saleErr && <ErrorBox lang={lang} error={saleErr} />}
              {onEdit && (
                <Button variant="secondary" className="w-full" onClick={() => onEdit(a.id)}>
                  <Edit3 className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Sửa thông tin & giá', 'Edit details & price')}
                </Button>
              )}
              {onNewVersion && owner.status === 'REGISTERED' && (
                <Button variant="ghost" className="w-full" onClick={() => onNewVersion(a.id)}>
                  <GitBranch className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Đăng phiên bản mới', 'Publish new version')}
                </Button>
              )}
            </div>
          )}
        </aside>
      </div>

      {owner?.status === 'PASSED' && <RegisterOnChain lang={lang} asset={owner} onSubmitted={() => q.refetch()} />}
    </div>
  );
}
