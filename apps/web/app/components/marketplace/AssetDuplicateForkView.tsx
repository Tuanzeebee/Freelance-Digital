'use client';

import React, { useState } from 'react';
import { ArrowRight, GitBranch } from 'lucide-react';

import { useAsset } from '@/lib/assets';

import UploadAssetView from './UploadAssetView';
import { BackLink, Lang, MyAssetPicker, PageHeader, card, heading, t } from './ui';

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
  const p = useAsset(parent || undefined).data?.asset;

  const rules = [
    t(lang, 'Chỉ áp dụng cho tài sản của chính bạn đã đăng ký on-chain.', 'Only for your own assets already registered on-chain.'),
    t(lang, 'AI nhận ra đây là bản cập nhật, không phải hàng sao chép.', 'The AI recognises it as an update, not a copy.'),
    t(lang, 'Phiên bản mới có mã băm và bản ghi on-chain riêng; bản cũ giữ nguyên.', 'The new version gets its own hash and on-chain record; the old one stays intact.'),
  ];

  if (!parent) {
    return (
      <div className="max-w-4xl mx-auto space-y-8 pb-16">
        <PageHeader
          back={<BackLink onClick={onBack}>{t(lang, 'Quay lại', 'Back')}</BackLink>}
          kicker={t(lang, 'Quản lý phiên bản', 'Versioning')}
          title={t(lang, 'Đăng phiên bản mới', 'Publish a new version')}
          subtitle={t(lang, 'Cập nhật mã nguồn mà vẫn giữ lịch sử sở hữu minh bạch cho người mua.', 'Ship updated code while keeping a transparent ownership history for buyers.')}
        />
        <div className="grid md:grid-cols-[1.2fr_1fr] gap-6 items-start">
          <div className={`${card} p-6`}>
            <MyAssetPicker lang={lang} value={parent} onChange={setParent} filter={(a) => a.status === 'REGISTERED'} />
          </div>
          <ul className="space-y-3">
            {rules.map((r) => (
              <li key={r} className="grid grid-cols-[auto_1fr] gap-3 text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed">
                <GitBranch className="w-4 h-4 mt-0.5 text-brand-cobalt" strokeWidth={2} /> {r}
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {p && (
        <div className={`${card} max-w-6xl mx-auto px-5 py-4 flex flex-wrap items-center gap-3`}>
          <GitBranch className="w-4 h-4 text-brand-cobalt" strokeWidth={2} />
          <span className={`text-[13px] font-semibold truncate max-w-[40ch] ${heading}`}>{p.title}</span>
          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] font-mono text-xs text-slate-500">v{p.version}</span>
          <ArrowRight className="w-4 h-4 text-slate-400" strokeWidth={2} />
          <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-brand-cobalt/10 font-mono text-xs font-semibold text-brand-cobalt">v{p.version + 1}</span>
          <button onClick={() => setParent('')} className="ml-auto text-xs font-semibold text-slate-500 hover:text-brand-cobalt cursor-pointer">
            {t(lang, 'Đổi tài sản gốc', 'Change base asset')}
          </button>
        </div>
      )}
      <UploadAssetView key={parent} lang={lang} theme={theme} parentAssetId={parent} onNavigateToMarketplace={onBack} onOpenAsset={onOpenAsset} />
    </div>
  );
}
