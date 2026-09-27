'use client';

import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';

import { useAsset } from '@/lib/assets';

import { ErrorBox, Lang, MyAssetPicker, PreviewPanel, card, t } from '../marketplace/ui';

interface AssetPreviewWatermarkViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  assetId?: string;
  onBack: () => void;
}

/** What buyers see before purchase: file tree + README (the bundle itself stays encrypted). */
export default function AssetPreviewWatermarkView({ lang, assetId, onBack }: AssetPreviewWatermarkViewProps) {
  const [id, setId] = useState(assetId ?? '');
  const q = useAsset(id || undefined);
  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <button onClick={onBack} className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-500 hover:text-blue-600 cursor-pointer">
        <ArrowLeft className="w-4 h-4" /> {t(lang, 'Quay lại', 'Back')}
      </button>
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">{t(lang, 'Xem trước như người mua', 'Preview as a buyer')}</h1>
      <MyAssetPicker lang={lang} value={id} onChange={setId} />
      {q.isLoading && id && <div className={`${card} h-64 animate-pulse`} />}
      {q.error && <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />}
      {q.data && <PreviewPanel lang={lang} preview={q.data.asset.preview} />}
    </div>
  );
}
