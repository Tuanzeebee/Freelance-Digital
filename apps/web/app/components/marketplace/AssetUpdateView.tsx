'use client';

import React, { useState } from 'react';
import { CheckCircle2, Lock } from 'lucide-react';

import { ApiError } from '@/lib/api';
import { Asset, AssetPatch, PublicAsset, isFull, useAsset, useAssetMutations, useCategories } from '@/lib/assets';
import { formatDate, parseAVAX, parseVND, shortAddress } from '@/lib/format';
import { TIERS, cheapestTier, draftError, draftsFromAsset, draftsToInput } from '@/lib/licenses';

import { TagCombobox } from './AssetAssist';
import { AssetImagesManager } from './AssetImages';
import { PreviewManager } from './PreviewManager';
import { LicensesEditor } from './LicensesEditor';
import {
  AssetCard, BackLink, Button, CopyValue, ErrorBox, Field, Lang, MyAssetPicker, PageHeader, Shimmer, card, heading, input, t,
} from './ui';

interface AssetUpdateViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  assetId?: string;
  onBack: () => void;
}

/** The lowest VND price among offered licenses, or null. */
function fromVnd(d: ReturnType<typeof draftsFromAsset>): number | null {
  const prices = TIERS.filter((x) => d[x].on).map((x) => parseVND(d[x].price_vnd)).filter((v): v is number => v != null);
  return prices.length ? Math.min(...prices) : null;
}

/** Edits keep their state across refetches; saves always use the latest ETag. */
function EditForm({ lang, asset, etag, onReload }: { lang: Lang; asset: Asset; etag: string; onReload: () => void }) {
  const categories = useCategories();
  const { update } = useAssetMutations();
  const [f, setF] = useState({
    title: asset.title,
    description: asset.description ?? '',
    category: asset.category,
    tags: asset.tags,
    licenses: draftsFromAsset(asset),
    warranty: false,
  });
  const savedLicenses = JSON.stringify(draftsToInput(draftsFromAsset(asset)));
  const [err, setErr] = useState<string | null>(null);
  const [imagesSaved, setImagesSaved] = useState(false); // images save on upload, apart from the form
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });

  function diff(): AssetPatch | string {
    const patch: AssetPatch = {};
    if (f.title.trim() !== asset.title) patch.title = f.title.trim();
    if (f.description.trim() !== (asset.description ?? '')) patch.description = f.description.trim();
    if (f.category !== asset.category) patch.category = f.category;
    if (f.tags.join(',') !== asset.tags.join(',')) patch.tags = f.tags;
    const licenseError = draftError(lang, f.licenses);
    if (licenseError) return licenseError;
    const licenses = draftsToInput(f.licenses);
    if (JSON.stringify(licenses) !== savedLicenses) {
      if (!f.warranty) return t(lang, 'Xác nhận cam kết về quyền cấp phép để lưu giấy phép.', 'Confirm you may license this asset to save the licenses.');
      patch.licenses = licenses;
      patch.rights_warranty = true;
    }
    return patch;
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const patch = diff();
    if (typeof patch === 'string') return setErr(patch);
    if (Object.keys(patch).length === 0) return setErr(t(lang, 'Không có thay đổi.', 'Nothing changed.'));
    setErr(null);
    update.mutate({ id: asset.id, etag, patch });
  }

  const pending = diff();
  const changed = typeof pending === 'string' ? 0 : Object.keys(pending).length;
  const stale = update.error instanceof ApiError && update.error.status === 412;
  const preview: PublicAsset = {
    ...asset,
    seller_id: asset.owner_id,
    title: f.title.trim() || asset.title,
    description: f.description.trim() || undefined,
    tags: f.tags,
    license: cheapestTier(f.licenses),
    price_vnd: fromVnd(f.licenses),
    price_avax_wei: TIERS.filter((x) => f.licenses[x].on).map((x) => parseAVAX(f.licenses[x].price_avax))
      .filter((w): w is string => !!w).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))[0] ?? null,
  };

  const locked: { k: string; v: React.ReactNode }[] = [
    { k: 'Content hash', v: asset.content_hash ? <CopyValue lang={lang} value={asset.content_hash} display={shortAddress(asset.content_hash)} /> : '—' },
    { k: t(lang, 'Phiên bản', 'Version'), v: `v${asset.version}` },
    { k: t(lang, 'Gói', 'Bundle'), v: `${asset.file_count} files` },
    { k: t(lang, 'Tạo lúc', 'Created'), v: formatDate(asset.created_at, lang) },
  ];

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-6 items-start">
      <form onSubmit={save} className="space-y-5 min-w-0" noValidate>
        <section className={`${card} p-6 md:p-7 space-y-5`}>
          <h2 className={`text-base font-bold ${heading}`}>{t(lang, 'Nội dung hiển thị', 'Listing content')}</h2>
          <Field label={t(lang, 'Tiêu đề', 'Title')} hint={`${f.title.trim().length}/120`}>
            <input className={input} value={f.title} onChange={set('title')} maxLength={120} />
          </Field>
          <Field label={t(lang, 'Mô tả', 'Description')}>
            <textarea className={`${input} min-h-32 leading-relaxed`} value={f.description} onChange={set('description')} maxLength={5000} />
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label={t(lang, 'Danh mục', 'Category')}>
              <select className={input} value={f.category} onChange={set('category')}>
                {categories.data?.map((c) => <option key={c.slug} value={c.slug}>{lang === 'VN' ? c.name_vi : c.name_en}</option>)}
              </select>
            </Field>
            {/* not a <label>: the combobox holds buttons a label click would trigger */}
            <div className="flex flex-col gap-1.5 min-w-0">
              <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">Tags</span>
              <TagCombobox lang={lang} value={f.tags} onChange={(tags) => setF({ ...f, tags })} assist={{
                lang, title: f.title, asset_type: asset.asset_type, category: f.category, tags: f.tags, description: f.description, license: cheapestTier(f.licenses),
              }} />
              <span className="text-xs text-slate-500">{t(lang, 'Chọn từ gợi ý hoặc tự nhập.', 'Pick suggestions or type your own.')}</span>
            </div>
          </div>
        </section>

        <section className={`${card} p-6 md:p-7 space-y-5`}>
          <h2 className={`text-base font-bold ${heading}`}>{t(lang, 'Giấy phép & giá', 'Licenses & prices')}</h2>
          <LicensesEditor
            lang={lang}
            value={f.licenses}
            onChange={(licenses) => setF({ ...f, licenses })}
            warranty={f.warranty}
            onWarranty={(warranty) => setF({ ...f, warranty })}
            assist={{ lang, title: f.title, asset_type: asset.asset_type, category: f.category, tags: f.tags, description: f.description, fileSize: asset.size_bytes }}
          />
          {asset.sale_status === 'LISTED' && (
            <p className="text-xs text-slate-500">{t(lang, 'Giá mới áp dụng ngay cho người mua tiếp theo; đơn đã thanh toán giữ nguyên giá cũ.', 'New prices apply to the next buyer; paid orders keep their price.')}</p>
          )}
        </section>

        <section className={`${card} p-6 md:p-7 space-y-4`} aria-label={t(lang, 'Ảnh xem trước', 'Preview images')}>
          <div className="space-y-1">
            <h2 className={`text-base font-bold ${heading}`}>{t(lang, 'Ảnh xem trước', 'Preview images')}</h2>
            <p className="text-xs text-slate-500">{t(lang, 'Ảnh được lưu ngay khi tải lên, không cần bấm "Lưu thay đổi".', 'Images are saved as soon as they upload; no need to click "Save changes".')}</p>
          </div>
          <AssetImagesManager lang={lang} asset={asset} onSaved={() => setImagesSaved(true)} />
        </section>
        <PreviewManager lang={lang} asset={asset} />

        <div className={`${card} p-4 flex flex-wrap items-center gap-3 sticky bottom-4`}>
          <p className="text-[13px] text-slate-500 mr-auto">
            {(update.isSuccess || imagesSaved) && changed === 0 ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600"><CheckCircle2 className="w-4 h-4" strokeWidth={2} /> {update.isSuccess ? t(lang, 'Đã lưu.', 'Saved.') : t(lang, 'Ảnh đã được lưu.', 'Images saved.')}</span>
            ) : changed > 0 ? (
              t(lang, `${changed} thay đổi chưa lưu`, `${changed} unsaved change${changed > 1 ? 's' : ''}`)
            ) : (
              t(lang, 'Chưa có thay đổi', 'No changes yet')
            )}
          </p>
          <Button type="submit" loading={update.isPending} disabled={changed === 0 && typeof pending !== 'string'}>{t(lang, 'Lưu thay đổi', 'Save changes')}</Button>
          {(err || update.error) && (
            <div className="w-full space-y-2">
              {err && <ErrorBox lang={lang} error={new Error(err)} />}
              {update.error && <ErrorBox lang={lang} error={update.error} onRetry={stale ? onReload : undefined} />}
            </div>
          )}
        </div>
      </form>

      <aside className="space-y-4 lg:sticky lg:top-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t(lang, 'Người mua sẽ thấy', 'Buyers will see')}</p>
          <div className="pointer-events-none">
            <AssetCard lang={lang} asset={preview} onOpen={() => undefined} />
          </div>
        </div>
        <div className={`${card} p-5 space-y-4`}>
          <p className={`flex items-center gap-2 text-sm font-bold ${heading}`}>
            <Lock className="w-4 h-4 text-slate-400" strokeWidth={2} /> {t(lang, 'Không thể thay đổi', 'Immutable')}
          </p>
          <dl className="space-y-2.5">
            {locked.map((r) => (
              <div key={r.k} className="flex items-center justify-between gap-3 text-[13px]">
                <dt className="text-slate-500">{r.k}</dt>
                <dd className={`font-mono text-right ${heading}`}>{r.v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-slate-500 leading-relaxed pt-3 border-t border-slate-100 dark:border-white/[0.06]">
            {t(lang, 'Nội dung file đã được ghi mã băm on-chain nên không sửa được — hãy đăng phiên bản mới.', 'The file hash is recorded on-chain and cannot change — publish a new version instead.')}
          </p>
        </div>
      </aside>
    </div>
  );
}

export default function AssetUpdateView({ lang, assetId, onBack }: AssetUpdateViewProps) {
  const [id, setId] = useState(assetId);
  const q = useAsset(id);
  const a = q.data?.asset;

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-16">
      <PageHeader
        back={<BackLink onClick={onBack}>{t(lang, 'Quay lại', 'Back')}</BackLink>}
        kicker={t(lang, 'Quản lý tài sản', 'Manage asset')}
        title={t(lang, 'Sửa thông tin & giá', 'Edit details & price')}
        subtitle={t(lang, 'Thay đổi hiển thị ngay trên Marketplace. Mã băm nội dung và bản ghi on-chain không bị ảnh hưởng.', 'Changes show on the marketplace immediately. The content hash and on-chain record are untouched.')}
      />
      <div className="max-w-md">
        <MyAssetPicker lang={lang} value={id} onChange={setId} filter={(x) => x.status !== 'ABANDONED'} />
      </div>
      {q.isLoading && id && <Shimmer className="h-96 rounded-[1.25rem]" />}
      {q.error && <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />}
      {isFull(a) && q.data?.etag && (
        <EditForm key={a.id} lang={lang} asset={a} etag={q.data.etag} onReload={() => q.refetch()} />
      )}
    </div>
  );
}
