'use client';

import React, { useState } from 'react';
import { Edit3, FolderOpen, Pause, Play, PlusCircle, ShieldCheck, Trash2 } from 'lucide-react';

import { Asset, AssetStatus, useAssetMutations, useMyAssets } from '@/lib/assets';
import { formatBytes, formatDate } from '@/lib/format';

import {
  BackLink, Button, Chip, EmptyState, ErrorBox, Lang, PageHeader, PipelineTrack, Price, Segmented, Shimmer, Stagger, StatusBadge,
  TypeIcon, card, heading, t,
} from './ui';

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
const ATTENTION: AssetStatus[] = ['PASSED', 'REJECTED', 'FAILED', 'UPLOAD_FAILED'];
const VERIFYING: AssetStatus[] = ['PENDING', 'DETECTING', 'HOLD', 'REGISTERING'];

function hint(lang: Lang, a: Asset): { text: string; tone: string } | null {
  switch (a.status) {
    case 'PASSED':
      return { text: t(lang, 'Đã qua kiểm định — ký giao dịch để đăng ký quyền sở hữu.', 'Verified — sign the transaction to register ownership.'), tone: 'text-brand-cobalt' };
    case 'HOLD':
      return { text: t(lang, 'AI thấy nội dung gần giống; kiểm duyệt viên sẽ xem trong 24h.', 'Close matches found; a moderator reviews within 24h.'), tone: 'text-orange-600' };
    case 'REJECTED': case 'FAILED': case 'UPLOAD_FAILED':
      return { text: a.status_reason || t(lang, 'Không đạt kiểm định.', 'Did not pass verification.'), tone: 'text-rose-600' };
    case 'REGISTERED':
      return a.sale_status === 'LISTED' ? null : { text: t(lang, 'Sẵn sàng niêm yết lên Marketplace.', 'Ready to list on the marketplace.'), tone: 'text-slate-500' };
    default:
      return null;
  }
}

function Row({ lang, a, onOpenAsset, onEdit }: { lang: Lang; a: Asset; onOpenAsset: (id: string) => void; onEdit: (id: string) => void }) {
  const { list, unlist, remove } = useAssetMutations();
  const [confirm, setConfirm] = useState(false);
  const err = list.error ?? unlist.error ?? remove.error;
  const h = hint(lang, a);

  return (
    <article className={`${card} p-5 transition-colors hover:border-slate-300/80 dark:hover:border-white/[0.12]`}>
      <div className="grid md:grid-cols-[auto_1fr_auto] gap-4 md:gap-5 items-start">
        <span className="hidden md:grid w-12 h-12 rounded-2xl place-items-center bg-slate-50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.06] text-brand-cobalt">
          <TypeIcon type={a.asset_type} />
        </span>

        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => onOpenAsset(a.id)} className={`text-base font-bold text-left hover:text-brand-cobalt cursor-pointer truncate max-w-full ${heading}`}>
              {a.title}
            </button>
            <StatusBadge lang={lang} status={a.status} />
            {a.sale_status === 'LISTED' && <Chip tone="success">{t(lang, 'Đang bán', 'Listed')}</Chip>}
            {a.sale_status === 'PAUSED' && <Chip tone="warn">{t(lang, 'Tạm ngừng', 'Paused')}</Chip>}
          </div>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            v{a.version} · {a.file_count} files · {formatBytes(a.size_bytes)} · {formatDate(a.created_at, lang)}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <PipelineTrack lang={lang} status={a.status} compact />
            {h && <p className={`text-xs font-medium ${h.tone} break-words`}>{h.text}</p>}
          </div>
        </div>

        <div className="flex md:flex-col md:items-end items-center justify-between gap-3">
          <Price vnd={a.price_vnd} wei={a.price_avax_wei} />
          <div className="flex flex-wrap justify-end gap-1.5">
            {a.status === 'PASSED' && (
              <Button size="sm" onClick={() => onOpenAsset(a.id)}><ShieldCheck className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Đăng ký on-chain', 'Register')}</Button>
            )}
            {a.status === 'REGISTERED' && (a.sale_status === 'LISTED' ? (
              <Button size="sm" variant="secondary" loading={unlist.isPending} onClick={() => unlist.mutate(a.id)}>
                <Pause className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Tạm ngừng', 'Pause')}
              </Button>
            ) : (
              <Button size="sm" loading={list.isPending} onClick={() => list.mutate(a.id)}>
                <Play className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Niêm yết', 'List')}
              </Button>
            ))}
            <Button size="sm" variant="secondary" onClick={() => onEdit(a.id)} aria-label={t(lang, 'Sửa', 'Edit')}>
              <Edit3 className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Sửa', 'Edit')}
            </Button>
            {DELETABLE.includes(a.status) && (confirm ? (
              <span className="inline-flex gap-1.5">
                <Button size="sm" variant="danger" loading={remove.isPending} onClick={() => remove.mutate(a.id)}>{t(lang, 'Xoá hẳn', 'Delete')}</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>{t(lang, 'Huỷ', 'Cancel')}</Button>
              </span>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirm(true)} aria-label={t(lang, `Xoá "${a.title}"`, `Delete "${a.title}"`)}>
                <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
              </Button>
            ))}
          </div>
        </div>
      </div>
      {err && <div className="mt-4"><ErrorBox lang={lang} error={err} /></div>}
    </article>
  );
}

/** "My assets": every asset of the seller with its pipeline and sale state. */
export default function AssetUnlistView({ lang, onBack, onOpenAsset, onEdit, onUpload }: AssetUnlistViewProps) {
  const [status, setStatus] = useState<AssetStatus | ''>('');
  const q = useMyAssets(status || undefined);
  const all = useMyAssets(); // unfiltered, for the summary strip
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const everything = all.data?.pages.flatMap((p) => p.items) ?? [];
  const more = all.hasNextPage ? '+' : '';

  const summary = [
    { k: t(lang, 'Tổng tài sản', 'Total assets'), v: everything.length },
    { k: t(lang, 'Đang bán', 'Listed'), v: everything.filter((a) => a.sale_status === 'LISTED').length },
    { k: t(lang, 'Đang kiểm định', 'In verification'), v: everything.filter((a) => VERIFYING.includes(a.status)).length },
    { k: t(lang, 'Cần bạn xử lý', 'Needs your action'), v: everything.filter((a) => ATTENTION.includes(a.status)).length, accent: true },
  ];

  const tabs: { value: AssetStatus | ''; label: string }[] = [
    { value: '', label: t(lang, 'Tất cả', 'All') },
    { value: 'REGISTERED', label: t(lang, 'Đã đăng ký', 'Registered') },
    { value: 'PASSED', label: t(lang, 'Chờ đăng ký', 'To register') },
    { value: 'DETECTING', label: t(lang, 'Đang kiểm định', 'Verifying') },
    { value: 'HOLD', label: t(lang, 'Chờ duyệt', 'In review') },
    { value: 'REJECTED', label: t(lang, 'Bị từ chối', 'Rejected') },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-16">
      <PageHeader
        back={onBack && <BackLink onClick={onBack}>{t(lang, 'Quay lại', 'Back')}</BackLink>}
        kicker={t(lang, 'Không gian người bán', 'Seller workspace')}
        title={t(lang, 'Tài sản của tôi', 'My assets')}
        subtitle={t(lang, 'Theo dõi kiểm định, đăng ký on-chain và trạng thái bán của từng tài sản.', 'Track verification, on-chain registration and sales for every asset.')}
        actions={<Button onClick={onUpload}><PlusCircle className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Đăng tài sản mới', 'New asset')}</Button>}
      />

      <dl className={`${card} grid grid-cols-2 md:grid-cols-4 divide-x divide-y md:divide-y-0 divide-slate-100 dark:divide-white/[0.06]`}>
        {summary.map((s) => (
          <div key={s.k} className="p-5 space-y-1">
            <dt className="text-xs text-slate-500">{s.k}</dt>
            <dd className={`text-2xl font-extrabold tabular-nums ${s.accent && s.v > 0 ? 'text-brand-cobalt' : heading}`}>
              {all.isLoading ? <Shimmer className="h-7 w-10" /> : `${s.v}${more}`}
            </dd>
          </div>
        ))}
      </dl>

      <div className="overflow-x-auto -mx-1 px-1">
        <Segmented id="my-status" ariaLabel={t(lang, 'Trạng thái', 'Status')} value={status} onChange={setStatus} options={tabs} />
      </div>

      {q.isLoading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Shimmer key={i} className="h-28 rounded-[1.25rem]" />)}</div>
      ) : q.error ? (
        <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title={status ? t(lang, 'Không có tài sản ở trạng thái này', 'No assets in this state') : t(lang, 'Bạn chưa có tài sản nào', 'You have no assets yet')}
          body={t(lang, 'Tải lên một gói .zip — hệ thống quét, kiểm định AI và hướng dẫn bạn đăng ký sở hữu on-chain.', 'Upload a .zip — we scan it, run the AI check and guide you through on-chain registration.')}
          action={<Button onClick={onUpload}><PlusCircle className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Đăng tài sản đầu tiên', 'Upload your first asset')}</Button>}
        />
      ) : (
        <Stagger key={status} className="space-y-3">
          {items.map((a) => <Row key={a.id} lang={lang} a={a} onOpenAsset={onOpenAsset} onEdit={onEdit} />)}
        </Stagger>
      )}
      {q.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{t(lang, 'Xem thêm', 'Load more')}</Button>
        </div>
      )}
    </div>
  );
}
