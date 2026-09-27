'use client';

import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';

import { ApiError } from '@/lib/api';
import { Asset, AssetPatch, License, isFull, useAsset, useAssetMutations, useCategories } from '@/lib/assets';
import { formatEther } from 'viem';
import { parseAVAX, parseVND } from '@/lib/format';

import { Button, ErrorBox, Lang, MyAssetPicker, card, input, label, t } from './ui';

interface AssetUpdateViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  assetId?: string;
  onBack: () => void;
}

/** Edits keep their state across refetches; saves always use the latest ETag. */
function EditForm({ lang, asset, etag, onReload }: { lang: Lang; asset: Asset; etag: string; onReload: () => void }) {
  const categories = useCategories();
  const { update } = useAssetMutations();
  const [f, setF] = useState({
    title: asset.title,
    description: asset.description ?? '',
    category: asset.category,
    license: asset.license,
    tags: asset.tags.join(', '),
    price_vnd: asset.price_vnd ? String(asset.price_vnd) : '',
    price_avax: asset.price_avax_wei ? formatEther(BigInt(asset.price_avax_wei)) : '',
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });

  function save(e: React.FormEvent) {
    e.preventDefault();
    const patch: AssetPatch = {};
    if (f.title.trim() !== asset.title) patch.title = f.title.trim();
    if (f.description.trim() !== (asset.description ?? '')) patch.description = f.description.trim();
    if (f.category !== asset.category) patch.category = f.category;
    if (f.license !== asset.license) patch.license = f.license as License;
    const tags = f.tags.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (tags.join(',') !== asset.tags.join(',')) patch.tags = tags;
    if (f.price_vnd) {
      const v = parseVND(f.price_vnd);
      if (!v) return setErr(t(lang, 'Giá VND không hợp lệ.', 'Invalid VND price.'));
      if (v !== asset.price_vnd) patch.price_vnd = v;
    }
    if (f.price_avax) {
      const w = parseAVAX(f.price_avax);
      if (!w) return setErr(t(lang, 'Giá AVAX không hợp lệ.', 'Invalid AVAX price.'));
      if (w !== asset.price_avax_wei) patch.price_avax_wei = w;
    }
    if (Object.keys(patch).length === 0) return setErr(t(lang, 'Không có thay đổi.', 'Nothing changed.'));
    setErr(null);
    update.mutate({ id: asset.id, etag, patch });
  }

  const stale = update.error instanceof ApiError && update.error.status === 412;

  return (
    <form onSubmit={save} className={`${card} p-6 grid sm:grid-cols-2 gap-4`} noValidate>
      <label className="sm:col-span-2">
        <span className={label}>{t(lang, 'Tiêu đề', 'Title')}</span>
        <input className={input} value={f.title} onChange={set('title')} maxLength={120} />
      </label>
      <label className="sm:col-span-2">
        <span className={label}>{t(lang, 'Mô tả', 'Description')}</span>
        <textarea className={`${input} min-h-28`} value={f.description} onChange={set('description')} maxLength={5000} />
      </label>
      <label>
        <span className={label}>{t(lang, 'Danh mục', 'Category')}</span>
        <select className={input} value={f.category} onChange={set('category')}>
          {categories.data?.map((c) => <option key={c.slug} value={c.slug}>{lang === 'VN' ? c.name_vi : c.name_en}</option>)}
        </select>
      </label>
      <label>
        <span className={label}>{t(lang, 'Giấy phép', 'License')}</span>
        <select className={input} value={f.license} onChange={set('license')}>
          <option value="personal">{t(lang, 'Cá nhân', 'Personal')}</option>
          <option value="commercial">{t(lang, 'Thương mại', 'Commercial')}</option>
          <option value="extended">{t(lang, 'Mở rộng', 'Extended')}</option>
        </select>
      </label>
      <label className="sm:col-span-2">
        <span className={label}>Tags</span>
        <input className={input} value={f.tags} onChange={set('tags')} />
      </label>
      <label>
        <span className={label}>{t(lang, 'Giá (VND)', 'Price (VND)')}</span>
        <input className={input} inputMode="numeric" value={f.price_vnd} onChange={set('price_vnd')} />
      </label>
      <label>
        <span className={label}>{t(lang, 'Giá (AVAX)', 'Price (AVAX)')}</span>
        <input className={input} inputMode="decimal" value={f.price_avax} onChange={set('price_avax')} />
      </label>
      <p className="sm:col-span-2 text-[11px] text-slate-500">
        {t(lang, 'Nội dung file và mã băm không thể sửa — hãy đăng phiên bản mới.', 'File content and hash cannot change — publish a new version instead.')}
      </p>
      <div className="sm:col-span-2 space-y-3">
        {err && <ErrorBox lang={lang} error={new Error(err)} />}
        {update.error && <ErrorBox lang={lang} error={update.error} onRetry={stale ? onReload : undefined} />}
        {update.isSuccess && (
          <p className="text-xs font-semibold text-emerald-600 flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> {t(lang, 'Đã lưu.', 'Saved.')}</p>
        )}
        <Button type="submit" loading={update.isPending}>{t(lang, 'Lưu thay đổi', 'Save changes')}</Button>
      </div>
    </form>
  );
}

export default function AssetUpdateView({ lang, assetId, onBack }: AssetUpdateViewProps) {
  const [id, setId] = useState(assetId);
  const q = useAsset(id);
  const a = q.data?.asset;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <button onClick={onBack} className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-500 hover:text-blue-600 cursor-pointer">
        <ArrowLeft className="w-4 h-4" /> {t(lang, 'Quay lại', 'Back')}
      </button>
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">{t(lang, 'Sửa thông tin & giá', 'Edit details & price')}</h1>
      <MyAssetPicker lang={lang} value={id} onChange={setId} filter={(x) => x.status !== 'ABANDONED'} />
      {q.isLoading && id && <div className={`${card} h-64 animate-pulse`} />}
      {q.error && <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />}
      {isFull(a) && q.data?.etag && (
        <EditForm key={a.id} lang={lang} asset={a} etag={q.data.etag} onReload={() => q.refetch()} />
      )}
    </div>
  );
}
