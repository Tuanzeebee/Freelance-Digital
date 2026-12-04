'use client';

import React, { useState } from 'react';
import { Check, EyeOff } from 'lucide-react';

import { PublicAsset, isFull, shownImages, useAsset } from '@/lib/assets';

import {
  AssetCard, BackLink, ErrorBox, Lang, MyAssetPicker, PageHeader, PreviewPanel, Shimmer, card, heading, t,
} from '../marketplace/ui';
import { AssetImageGrid } from '../marketplace/AssetImages';
import { usePreviewTabs } from '../marketplace/AssetPages';

interface AssetPreviewWatermarkViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  assetId?: string;
  onBack: () => void;
}

/** What buyers see before purchase: file tree, README and approved preview images (the bundle itself stays encrypted). */
export default function AssetPreviewWatermarkView({ lang, assetId, onBack }: AssetPreviewWatermarkViewProps) {
  const [id, setId] = useState(assetId ?? '');
  const q = useAsset(id || undefined);
  const a = q.data?.asset;
  const previewTabs = usePreviewTabs(lang, a?.id);
  const asCard: PublicAsset | null = a ? { ...a, seller_id: isFull(a) ? a.owner_id : a.seller_id } : null;

  const visible = [
    t(lang, 'Cây thư mục và dung lượng từng file', 'File tree and per-file sizes'),
    t(lang, 'README (dạng văn bản thuần)', 'README (plain text)'),
    t(lang, 'Ảnh xem trước đã được duyệt (tab Preview)', 'Approved preview images (Preview tab)'),
    t(lang, 'Trang ảnh có đóng dấu và sơ đồ workflow bạn đã công khai (tab Trang, Workflow)', 'Watermarked pages and workflow diagram you published (Pages, Workflow tabs)'),
    t(lang, 'Tỷ lệ ngôn ngữ lập trình', 'Language breakdown'),
    t(lang, 'Tiêu đề, mô tả, giá, giấy phép', 'Title, description, price, license'),
  ];
  const hidden = [
    t(lang, 'Nội dung mã nguồn', 'Source file contents'),
    t(lang, 'Gói .zip gốc (mã hoá AES-256-GCM)', 'Original .zip (AES-256-GCM encrypted)'),
    t(lang, 'Liên kết tải — chỉ cấp sau khi mua', 'Download link — issued only after purchase'),
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-16">
      <PageHeader
        back={<BackLink onClick={onBack}>{t(lang, 'Quay lại', 'Back')}</BackLink>}
        kicker={t(lang, 'Góc nhìn người mua', 'Buyer’s view')}
        title={t(lang, 'Xem trước như người mua', 'Preview as a buyer')}
        subtitle={t(lang, 'Kiểm tra chính xác những gì người mua thấy trước khi thanh toán — và những gì được bảo vệ.', 'See exactly what buyers see before paying — and what stays protected.')}
      />
      <div className="max-w-md">
        <MyAssetPicker lang={lang} value={id} onChange={setId} />
      </div>

      {q.isLoading && id && <Shimmer className="h-96 rounded-[1.25rem]" />}
      {q.error && <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />}
      {a && asCard && (
        <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
          {/* shownImages: approved only, so pending or rejected images stay out, as for a real buyer */}
          <PreviewPanel lang={lang} preview={a.preview} assetId={a.id} {...previewTabs}
            images={{ count: shownImages(a).length, node: <AssetImageGrid lang={lang} asset={a} /> }} />
          <aside className="space-y-4 lg:sticky lg:top-4">
            <div className="pointer-events-none">
              <AssetCard lang={lang} asset={asCard} onOpen={() => undefined} />
            </div>
            <div className={`${card} p-5 space-y-4`}>
              <div className="space-y-2.5">
                <p className={`text-sm font-bold ${heading}`}>{t(lang, 'Người mua thấy', 'Buyers can see')}</p>
                {visible.map((v) => (
                  <p key={v} className="flex gap-2 text-[13px] text-slate-600 dark:text-slate-300">
                    <Check className="w-4 h-4 mt-0.5 text-emerald-600 shrink-0" strokeWidth={2} /> {v}
                  </p>
                ))}
              </div>
              <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-white/[0.06]">
                <p className={`text-sm font-bold ${heading}`}>{t(lang, 'Được bảo vệ', 'Protected')}</p>
                {hidden.map((v) => (
                  <p key={v} className="flex gap-2 text-[13px] text-slate-600 dark:text-slate-300">
                    <EyeOff className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" strokeWidth={2} /> {v}
                  </p>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
