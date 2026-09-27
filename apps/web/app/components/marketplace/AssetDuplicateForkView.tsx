'use client';

import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';

import UploadAssetView from './UploadAssetView';
import { Lang, MyAssetPicker, t } from './ui';

interface AssetDuplicateForkViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  assetId?: string;
  onBack: () => void;
  onOpenAsset?: (assetId: string) => void;
}

/**
 * "New version" of one of the seller's own REGISTERED assets: the normal
 * upload pipeline with parent_asset_id (AI then answers NEW_VERSION).
 */
export default function AssetDuplicateForkView({ lang, theme, assetId, onBack, onOpenAsset }: AssetDuplicateForkViewProps) {
  const [parent, setParent] = useState(assetId ?? '');
  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <button onClick={onBack} className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-500 hover:text-blue-600 cursor-pointer">
        <ArrowLeft className="w-4 h-4" /> {t(lang, 'Quay lại', 'Back')}
      </button>
      <MyAssetPicker lang={lang} value={parent} onChange={setParent} filter={(a) => a.status === 'REGISTERED'} />
      {parent && (
        <UploadAssetView key={parent} lang={lang} theme={theme} parentAssetId={parent} onNavigateToMarketplace={onBack} onOpenAsset={onOpenAsset} />
      )}
    </div>
  );
}
