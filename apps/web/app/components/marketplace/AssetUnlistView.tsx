'use client';

import React, { useState } from 'react';
import { ArrowLeft, PlusCircle } from 'lucide-react';

import { Asset, AssetStatus, useAssetMutations, useMyAssets } from '@/lib/assets';
import { formatDate } from '@/lib/format';

import { Button, Empty, ErrorBox, Lang, Price, StatusBadge, card, input, t } from './ui';

interface AssetUnlistViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  onBack?: () => void;
  onOpenAsset: (assetId: string) => void;
  onEdit: (assetId: string) => void;
  onUpload: () => void;
}

// Deletable until the seller starts the on-chain registration.
const DELETABLE: AssetStatus[] = ['DRAFT', 'PENDING', 'PASSED', 'HOLD', 'REJECTED', 'FAILED', 'UPLOAD_FAILED'];

function Row({ lang, a, onOpenAsset, onEdit }: { lang: Lang; a: Asset; onOpenAsset: (id: string) => void; onEdit: (id: string) => void }) {
  const { list, unlist, remove } = useAssetMutations();
  const err = list.error ?? unlist.error ?? remove.error;
  return (
    <li className="p-4 border-b border-slate-100 dark:border-slate-800 last:border-0 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => onOpenAsset(a.id)} className="text-sm font-extrabold text-slate-900 dark:text-white hover:text-blue-600 text-left cursor-pointer truncate max-w-full">
          {a.title}
        </button>
        <StatusBadge lang={lang} status={a.status} />
        {a.sale_status === 'LISTED' && <span className="text-[9px] font-extrabold uppercase text-emerald-600">{t(lang, 'Đang bán', 'Listed')}</span>}
        <span className="ml-auto"><Price vnd={a.price_vnd} wei={a.price_avax_wei} /></span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] text-slate-500 mr-auto">v{a.version} · {formatDate(a.created_at, lang)}</span>
        {a.status === 'PASSED' && <Button onClick={() => onOpenAsset(a.id)}>{t(lang, 'Đăng ký on-chain', 'Register on-chain')}</Button>}
        {a.status === 'REGISTERED' && (a.sale_status === 'LISTED' ? (
          <Button variant="secondary" loading={unlist.isPending} onClick={() => unlist.mutate(a.id)}>{t(lang, 'Tạm ngừng bán', 'Pause sales')}</Button>
        ) : (
          <Button loading={list.isPending} onClick={() => list.mutate(a.id)}>{t(lang, 'Niêm yết', 'List')}</Button>
        ))}
        <Button variant="secondary" onClick={() => onEdit(a.id)}>{t(lang, 'Sửa', 'Edit')}</Button>
        {DELETABLE.includes(a.status) && (
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => {
              if (window.confirm(t(lang, `Xoá "${a.title}"?`, `Delete "${a.title}"?`))) remove.mutate(a.id);
            }}
          >
            {t(lang, 'Xoá', 'Delete')}
          </Button>
        )}
      </div>
      {err && <ErrorBox lang={lang} error={err} />}
    </li>
  );
}

/** "My assets": every asset of the seller with its pipeline and sale state. */
export default function AssetUnlistView({ lang, onBack, onOpenAsset, onEdit, onUpload }: AssetUnlistViewProps) {
  const [status, setStatus] = useState<AssetStatus | ''>('');
  const q = useMyAssets(status || undefined);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {onBack && (
        <button onClick={onBack} className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-500 hover:text-blue-600 cursor-pointer">
          <ArrowLeft className="w-4 h-4" /> {t(lang, 'Quay lại', 'Back')}
        </button>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">{t(lang, 'Tài sản của tôi', 'My assets')}</h1>
        <div className="flex gap-2">
          <select className={`${input} w-auto`} value={status} onChange={(e) => setStatus(e.target.value as AssetStatus | '')} aria-label={t(lang, 'Trạng thái', 'Status')}>
            <option value="">{t(lang, 'Mọi trạng thái', 'All statuses')}</option>
            {(['REGISTERED', 'PASSED', 'DETECTING', 'HOLD', 'REJECTED', 'FAILED', 'UPLOAD_FAILED', 'DRAFT'] as AssetStatus[]).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <Button onClick={onUpload}><PlusCircle className="w-4 h-4" /> {t(lang, 'Đăng mới', 'New')}</Button>
        </div>
      </div>

      {q.isLoading ? (
        <div className={`${card} h-64 animate-pulse`} />
      ) : q.error ? (
        <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        <Empty>{t(lang, 'Bạn chưa có tài sản nào.', 'You have no assets yet.')}</Empty>
      ) : (
        <ul className={card}>
          {items.map((a) => <Row key={a.id} lang={lang} a={a} onOpenAsset={onOpenAsset} onEdit={onEdit} />)}
        </ul>
      )}
      {q.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{t(lang, 'Xem thêm', 'Load more')}</Button>
        </div>
      )}
    </div>
  );
}
