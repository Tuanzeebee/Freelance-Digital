'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeft, Download, Edit3, GitBranch, ShoppingCart } from 'lucide-react';

import { isFull, track, useAsset, useAssetMutations, useCategories } from '@/lib/assets';
import { formatBytes, formatDate, shortAddress } from '@/lib/format';
import { useSession } from '@/lib/session';

import { OwnershipCard } from './VerifyNFTOwnershipView';
import {
  Button, ErrorBox, Lang, PreviewPanel, Price, RegisterOnChain, StatusBadge, assetTypeLabel, card, t,
} from './ui';

interface AssetDetailsViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  assetId: string;
  onBack: () => void;
  /** Owner actions (edit price/metadata, publish a new version). */
  onEdit?: (assetId: string) => void;
  onNewVersion?: (assetId: string) => void;
}

const licenseText = (lang: Lang, l: string) =>
  ({
    personal: t(lang, 'Cá nhân', 'Personal'),
    commercial: t(lang, 'Thương mại', 'Commercial'),
    extended: t(lang, 'Mở rộng (được bán lại sản phẩm)', 'Extended (resale of end products)'),
  })[l] ?? l;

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
        <Download className="w-4 h-4" /> {t(lang, 'Tải xuống', 'Download')}
      </Button>
      {download.error && <ErrorBox lang={lang} error={download.error} />}
    </div>
  );
}

export default function AssetDetailsView({ lang, assetId, onBack, onEdit, onNewVersion }: AssetDetailsViewProps) {
  const session = useSession();
  const q = useAsset(assetId);
  const categories = useCategories();
  const { list, unlist } = useAssetMutations();
  const [buyNote, setBuyNote] = useState(false);

  useEffect(() => {
    track(assetId, 'view'); // server ignores owners and dedupes per viewer
  }, [assetId]);

  if (q.isLoading) return <div className={`max-w-6xl mx-auto ${card} h-96 animate-pulse`} />;
  if (q.error || !q.data) return <div className="max-w-6xl mx-auto"><ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} /></div>;

  const a = q.data.asset;
  const owner = isFull(a) ? a : null;
  const category = categories.data?.find((c) => c.slug === a.category);
  const saleErr = list.error ?? unlist.error;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <button onClick={onBack} className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-500 hover:text-blue-600 cursor-pointer uppercase tracking-wider">
        <ArrowLeft className="w-3.5 h-3.5" /> Marketplace
      </button>

      <div className="grid lg:grid-cols-[1fr_340px] gap-6">
        <div className="space-y-6">
          <div className={`${card} p-6 space-y-3`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 text-[9px] font-extrabold uppercase tracking-wider">{assetTypeLabel(lang, a.asset_type)}</span>
              {category && <span className="text-[10px] font-bold text-slate-500">{lang === 'VN' ? category.name_vi : category.name_en}</span>}
              {owner && <StatusBadge lang={lang} status={owner.status} />}
              {owner && <span className="text-[10px] font-extrabold text-slate-500">· {owner.sale_status}</span>}
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white break-words">{a.title}</h1>
            {a.description && <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">{a.description}</p>}
            <div className="flex flex-wrap gap-1">
              {a.tags.map((tag) => <span key={tag} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500">#{tag}</span>)}
            </div>
            {owner?.status_reason && <p className="text-xs text-amber-600 font-semibold">{owner.status_reason}</p>}
          </div>

          <PreviewPanel lang={lang} preview={a.preview} assetId={a.id} />
          <OwnershipCard lang={lang} assetId={a.id} />
        </div>

        <aside className="space-y-4">
          <div className={`${card} p-6 space-y-4`}>
            <Price vnd={a.price_vnd} wei={a.price_avax_wei} size="lg" />
            <div className="text-[11px] space-y-1.5 text-slate-500">
              <div className="flex justify-between"><span>{t(lang, 'Giấy phép', 'License')}</span><b className="text-slate-900 dark:text-white">{licenseText(lang, a.license)}</b></div>
              <div className="flex justify-between"><span>{t(lang, 'Người bán', 'Seller')}</span><b className="font-mono text-slate-900 dark:text-white">{shortAddress(a.seller_wallet)}</b></div>
              <div className="flex justify-between"><span>{t(lang, 'Dung lượng', 'Size')}</span><b className="text-slate-900 dark:text-white">{formatBytes(a.size_bytes)} · {a.file_count} file</b></div>
              <div className="flex justify-between"><span>{t(lang, 'Phiên bản', 'Version')}</span><b className="text-slate-900 dark:text-white">v{a.version}</b></div>
              {a.listed_at && <div className="flex justify-between"><span>{t(lang, 'Niêm yết', 'Listed')}</span><b className="text-slate-900 dark:text-white">{formatDate(a.listed_at, lang)}</b></div>}
            </div>

            {!owner && (
              <>
                <Button
                  className="w-full"
                  onClick={() => {
                    track(a.id, 'buy_click');
                    setBuyNote(true);
                  }}
                >
                  <ShoppingCart className="w-4 h-4" /> {t(lang, 'Mua giấy phép', 'Buy license')}
                </Button>
                {buyNote && (
                  <p className="text-[11px] text-slate-500">
                    {t(lang, 'Thanh toán (VNPay / AVAX escrow) đang được hoàn thiện — sẽ mở trong bản phát hành tới.', 'Checkout (VNPay / AVAX escrow) is being finalised — it opens in the next release.')}
                  </p>
                )}
              </>
            )}
            {session && (owner ? owner.status === 'REGISTERED' : true) && <DownloadButton lang={lang} assetId={a.id} />}
          </div>

          {owner && (
            <div className={`${card} p-6 space-y-3`}>
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">{t(lang, 'Quản lý', 'Manage')}</p>
              {owner.status === 'REGISTERED' && (
                owner.sale_status === 'LISTED' ? (
                  <Button variant="secondary" className="w-full" loading={unlist.isPending} onClick={() => unlist.mutate(a.id)}>
                    {t(lang, 'Tạm ngừng bán', 'Pause sales')}
                  </Button>
                ) : (
                  <Button className="w-full" loading={list.isPending} onClick={() => list.mutate(a.id)}>
                    {t(lang, 'Niêm yết lên Marketplace', 'List on marketplace')}
                  </Button>
                )
              )}
              {saleErr && <ErrorBox lang={lang} error={saleErr} />}
              {onEdit && (
                <Button variant="secondary" className="w-full" onClick={() => onEdit(a.id)}>
                  <Edit3 className="w-4 h-4" /> {t(lang, 'Sửa thông tin & giá', 'Edit details & price')}
                </Button>
              )}
              {onNewVersion && owner.status === 'REGISTERED' && (
                <Button variant="secondary" className="w-full" onClick={() => onNewVersion(a.id)}>
                  <GitBranch className="w-4 h-4" /> {t(lang, 'Đăng phiên bản mới', 'Publish new version')}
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
