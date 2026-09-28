'use client';

import React, { useEffect, useState } from 'react';
import {
  Check, Download, Edit3, ExternalLink, FileArchive, GitBranch, KeyRound, Link2, Pause, Play, ShieldCheck, ShoppingCart,
} from 'lucide-react';

import { isFull, track, useAsset, useAssetMutations, useCategories } from '@/lib/assets';
import { formatBytes, formatDate, shortAddress } from '@/lib/format';
import { useSession } from '@/lib/session';
import { CHAIN } from '@/lib/wagmi';

import { OwnershipCard } from './VerifyNFTOwnershipView';
import {
  BackLink, Button, Chip, ErrorBox, Lang, PipelineTrack, PreviewPanel, Price, ReasonCard, RegisterOnChain, Shimmer, StatusBadge, WalletAvatar,
  TypeIcon, assetTypeLabel, card, heading, licenseDetail, licenseText, t, trustChecks,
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

/** Starts a download via a short-lived token (owner or buyer with an entitlement). */
export function DownloadButton({ lang, assetId }: { lang: Lang; assetId: string }) {
  const { download } = useAssetMutations();
  return (
    <div className="space-y-2">
      <Button
        variant="secondary"
        className="w-full"
        loading={download.isPending}
        onClick={() =>
          download.mutate(assetId, {
            // Same-origin path; the token is single-use-ish (3 uses / 5 min).
            onSuccess: (link) => window.location.assign((process.env.NEXT_PUBLIC_API_BASE ?? '') + link.url),
          })
        }
      >
        <Download className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Tải xuống', 'Download')}
      </Button>
      {download.error && <ErrorBox lang={lang} error={download.error} />}
    </div>
  );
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

export default function AssetDetailsView({ lang, assetId, onBack, onEdit, onNewVersion, onOpenAsset }: AssetDetailsViewProps) {
  const session = useSession();
  const q = useAsset(assetId);
  const categories = useCategories();
  const { list, unlist } = useAssetMutations();
  const [buyNote, setBuyNote] = useState(false);

  useEffect(() => {
    track(assetId, 'view'); // server ignores owners and dedupes per viewer
  }, [assetId]);

  if (q.isLoading) return <DetailsSkeleton />;
  if (q.error || !q.data) return <div className="max-w-7xl mx-auto"><ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} /></div>;

  const a = q.data.asset;
  const owner = isFull(a) ? a : null;
  const category = categories.data?.find((c) => c.slug === a.category);
  const saleErr = list.error ?? unlist.error;
  const explorer = CHAIN.blockExplorers?.default.url;
  const registered = owner ? owner.status === 'REGISTERED' : !!a.onchain_asset_id;

  const includes = [
    { icon: FileArchive, text: t(lang, `Gói .zip đầy đủ · ${a.file_count} file · ${formatBytes(a.size_bytes)}`, `Full .zip bundle · ${a.file_count} files · ${formatBytes(a.size_bytes)}`) },
    { icon: KeyRound, text: `${t(lang, 'Giấy phép', 'License')} ${licenseText(lang, a.license)} — ${licenseDetail(lang, a.license)}` },
    { icon: Download, text: t(lang, 'Tải qua liên kết riêng, có thời hạn, giải mã khi tải', 'Private, time-limited download, decrypted on the fly') },
    { icon: Link2, text: t(lang, 'Bản ghi sở hữu công khai trên Avalanche', 'Public ownership record on Avalanche') },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-8 pb-16">
      <BackLink onClick={onBack}>Marketplace</BackLink>

      <div className="grid lg:grid-cols-[1fr_380px] gap-8 items-start">
        <div className="space-y-8 min-w-0">
          <header className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-blue-50 dark:bg-brand-cobalt/10 text-brand-cobalt text-[11px] font-semibold">
                <TypeIcon type={a.asset_type} className="w-3.5 h-3.5" /> {assetTypeLabel(lang, a.asset_type)}
              </span>
              {category && <Chip>{lang === 'VN' ? category.name_vi : category.name_en}</Chip>}
              <Chip>v{a.version}</Chip>
              {owner && <StatusBadge lang={lang} status={owner.status} />}
              {owner?.sale_status === 'LISTED' && <Chip tone="success">{t(lang, 'Đang bán', 'Listed')}</Chip>}
              {owner?.sale_status === 'PAUSED' && <Chip tone="warn">{t(lang, 'Tạm ngừng bán', 'Paused')}</Chip>}
            </div>
            <h1 className={`text-3xl md:text-[2.5rem] font-extrabold tracking-tight leading-[1.1] break-words ${heading}`}>{a.title}</h1>
            {a.description && <p className="text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words max-w-[70ch]">{a.description}</p>}
            {a.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {a.tags.map((tag) => <span key={tag} className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/[0.05] text-xs font-medium text-slate-500">#{tag}</span>)}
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
            <section className={`${card} p-6`}>
              <div className="flex items-center justify-between gap-3 mb-5">
                <p className={`text-sm font-bold ${heading}`}>{t(lang, 'Báo cáo kiểm định', 'Verification report')}</p>
                <Chip tone="success">{t(lang, '4/4 đạt', '4/4 passed')}</Chip>
              </div>
              <ul className="grid sm:grid-cols-2 gap-x-8 gap-y-4">
                {trustChecks(lang).map((c) => (
                  <li key={c.title} className="grid grid-cols-[auto_1fr] gap-3">
                    <span className="w-8 h-8 rounded-full grid place-items-center bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600">
                      <Check className="w-4 h-4" strokeWidth={2.25} />
                    </span>
                    <div>
                      <p className={`text-[13px] font-semibold ${heading}`}>{c.title}</p>
                      <p className="text-xs text-slate-500 leading-relaxed">{c.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <PreviewPanel lang={lang} preview={a.preview} assetId={a.id} />
          {registered && <OwnershipCard lang={lang} assetId={a.id} />}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4">
          <div className={`${card} p-6 space-y-5`}>
            <div className="flex items-start justify-between gap-3">
              <Price vnd={a.price_vnd} wei={a.price_avax_wei} size="lg" />
              {registered && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 mt-2">
                  <ShieldCheck className="w-4 h-4" strokeWidth={2} /> On-chain
                </span>
              )}
            </div>

            {!owner && (
              <div className="space-y-2">
                <Button
                  size="lg"
                  className="w-full"
                  onClick={() => {
                    track(a.id, 'buy_click');
                    setBuyNote(true);
                  }}
                >
                  <ShoppingCart className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Mua giấy phép', 'Buy license')}
                </Button>
                {buyNote && (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {t(lang, 'Thanh toán (VNPay / AVAX escrow) đang được hoàn thiện — sẽ mở trong bản phát hành tới.', 'Checkout (VNPay / AVAX escrow) is being finalised — it opens in the next release.')}
                  </p>
                )}
              </div>
            )}
            {session && (owner ? owner.status === 'REGISTERED' : true) && <DownloadButton lang={lang} assetId={a.id} />}

            <div className="pt-5 border-t border-slate-100 dark:border-white/[0.06] space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t(lang, 'Bạn nhận được', 'What you get')}</p>
              <ul className="space-y-2.5">
                {includes.map((i) => (
                  <li key={i.text} className="grid grid-cols-[auto_1fr] gap-2.5 text-[13px] text-slate-600 dark:text-slate-300 leading-snug">
                    <i.icon className="w-4 h-4 mt-0.5 text-slate-400" strokeWidth={1.75} /> {i.text}
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-5 border-t border-slate-100 dark:border-white/[0.06] space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t(lang, 'Người bán', 'Seller')}</p>
              <div className="flex items-center gap-3">
                <WalletAvatar address={a.seller_wallet} size={36} />
                <div className="min-w-0 flex-1">
                  <p className={`text-[13px] font-mono font-semibold ${heading}`}>{shortAddress(a.seller_wallet)}</p>
                  <p className="text-xs text-slate-500">
                    {a.listed_at ? `${t(lang, 'Niêm yết', 'Listed')} ${formatDate(a.listed_at, lang)}` : t(lang, 'Ví đã xác thực SIWE', 'SIWE-verified wallet')}
                  </p>
                </div>
                {explorer && a.seller_wallet && (
                  <a href={`${explorer}/address/${a.seller_wallet}`} target="_blank" rel="noreferrer" className="text-slate-400 hover:text-brand-cobalt" title="Snowtrace">
                    <ExternalLink className="w-4 h-4" strokeWidth={2} />
                  </a>
                )}
              </div>
            </div>
          </div>

          {owner && (
            <div className={`${card} p-6 space-y-3`}>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t(lang, 'Quản lý tài sản', 'Manage asset')}</p>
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
