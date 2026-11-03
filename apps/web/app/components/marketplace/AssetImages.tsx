'use client';
// Asset preview images (ADR-035): the buyer-facing gallery, the step-1 picker
// (files kept in the browser until the asset exists) and the owner's manager.
import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageIcon, ImagePlus, Loader2, ShieldAlert, Star, Trash2, X } from 'lucide-react';

import {
  Asset, AssetImage, IMAGE_ACCEPT, MAX_ASSET_IMAGES, MAX_IMAGE_BYTES, PublicAsset, assetImageUrl, shownImages, useAssetMutations,
} from '@/lib/assets';
import { useDialogFocus } from '@/lib/useDialogFocus';

import { Lang, t } from './ui';

const tile = 'relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03]';
const badge = 'absolute left-2 top-2 inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-semibold backdrop-blur';
const iconButton = 'w-8 h-8 grid place-items-center rounded-lg bg-white/90 dark:bg-black/60 text-slate-700 dark:text-slate-200 hover:text-brand-cobalt cursor-pointer disabled:opacity-50';

/** Client-side checks before anything is uploaded: size, and how many still fit. */
function checkPicked(lang: Lang, files: File[], room: number) {
  const errors: string[] = [];
  const accepted: File[] = [];
  for (const f of files) {
    if (f.size > MAX_IMAGE_BYTES) errors.push(t(lang, `${f.name} lớn hơn 5 MB`, `${f.name} is larger than 5 MB`));
    else if (accepted.length >= room) errors.push(t(lang, `${f.name}: tối đa ${MAX_ASSET_IMAGES} ảnh`, `${f.name}: at most ${MAX_ASSET_IMAGES} images`));
    else accepted.push(f);
  }
  return { accepted, errors };
}

function uploadError(lang: Lang, err: unknown) {
  switch ((err as { code?: string }).code) {
    case 'VALIDATION_ERROR':
      return t(lang, 'không phải ảnh hợp lệ (PNG, JPEG, WebP; tối đa 5 MB, mỗi cạnh tối đa 4096px)', 'not a valid image (PNG, JPEG, WebP; at most 5 MB and 4096px a side)');
    case 'IMAGE_LIMIT':
      return t(lang, `đã đủ ${MAX_ASSET_IMAGES} ảnh`, `already ${MAX_ASSET_IMAGES} images`);
    default:
      return t(lang, 'tải lên thất bại, hãy thử lại', 'upload failed, please retry');
  }
}

// ponytail: preview URLs are never revoked; they only pin Files the page already holds (at most 8 per
// form) and go with the page. Revoke on removal if pickers ever take many large files.
const previews = new WeakMap<File, string>();
function previewUrl(file: File) {
  let url = previews.get(file);
  if (!url) previews.set(file, (url = URL.createObjectURL(file)));
  return url;
}

function PickButton({ lang, disabled, count, onPick }: { lang: Lang; disabled?: boolean; count: number; onPick: (files: File[]) => void }) {
  return (
    <label className={`${tile} grid place-items-center text-center p-3 border-dashed ${disabled ? 'opacity-50' : 'cursor-pointer hover:border-brand-cobalt/50'}`}>
      <span className="flex flex-col items-center gap-1 text-xs text-slate-500">
        <ImagePlus className="w-5 h-5" strokeWidth={1.75} />
        {t(lang, 'Thêm ảnh', 'Add images')}
        <span className="font-mono tabular-nums">{count}/{MAX_ASSET_IMAGES}</span>
      </span>
      <input
        type="file" multiple accept={IMAGE_ACCEPT} className="sr-only" disabled={disabled}
        aria-label={t(lang, 'Thêm ảnh xem trước', 'Add preview images')}
        onChange={(e) => {
          onPick(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
    </label>
  );
}

function Hint({ lang }: { lang: Lang }) {
  return (
    <p className="text-xs text-slate-500 leading-relaxed">
      {t(lang,
        'Không bắt buộc. Ảnh chụp màn hình hoặc ảnh sản phẩm giúp người mua thấy trước tài sản. PNG, JPEG, WebP, tối đa 5 MB, tối đa 8 ảnh; ảnh đầu tiên là ảnh bìa. Ảnh được kiểm duyệt tự động trước khi hiển thị, ảnh không phù hợp sẽ bị từ chối.',
        'Optional. Screenshots or product shots let buyers see the asset first. PNG, JPEG, WebP, up to 5 MB, up to 8 images; the first is the cover. Images are checked automatically before they show; inappropriate ones are rejected.')}
    </p>
  );
}

function Errors({ errors }: { errors: string[] }) {
  if (!errors.length) return null;
  return (
    <ul role="alert" className="space-y-1 text-xs text-rose-600">
      {errors.map((e, i) => <li key={i}>{e}</li>)}
    </ul>
  );
}

/** Step 1 of the upload form: the asset does not exist yet, so files wait in the browser. */
export function ImagePicker({ lang, files, onChange, disabled }: { lang: Lang; files: File[]; onChange: (files: File[]) => void; disabled?: boolean }) {
  const [errors, setErrors] = useState<string[]>([]);
  return (
    <div className="space-y-3">
      <Hint lang={lang} />
      <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {files.map((f, i) => (
          <li key={`${f.name}-${f.lastModified}-${i}`} className={tile}>
            <img src={previewUrl(f)} alt="" className="w-full h-full object-cover" />
            {i === 0 && <span className={`${badge} bg-brand-cobalt text-white`}><Star className="w-3 h-3" />{t(lang, 'Ảnh bìa', 'Cover')}</span>}
            <button type="button" className={`${iconButton} absolute right-2 top-2`} disabled={disabled}
              aria-label={t(lang, `Bỏ ảnh ${f.name}`, `Remove ${f.name}`)} onClick={() => onChange(files.filter((_, k) => k !== i))}>
              <X className="w-4 h-4" />
            </button>
          </li>
        ))}
        {files.length < MAX_ASSET_IMAGES && (
          <li>
            <PickButton lang={lang} disabled={disabled} count={files.length} onPick={(picked) => {
              const { accepted, errors } = checkPicked(lang, picked, MAX_ASSET_IMAGES - files.length);
              setErrors(errors);
              if (accepted.length) onChange([...files, ...accepted]);
            }} />
          </li>
        )}
      </ul>
      <Errors errors={errors} />
    </div>
  );
}

// Files handed over from step 1 upload once, even when the manager remounts
// (stepping between views) or React runs an effect twice.
const started = new WeakSet<File>();

/** The owner's images of an existing asset: upload, review state, cover, removal. */
export function AssetImagesManager({ lang, asset, queued = [] }: { lang: Lang; asset: Asset; queued?: File[] }) {
  const { removeImage, setCover, uploadImage } = useAssetMutations();
  const [local, setLocal] = useState<Record<string, string>>({}); // image id → preview of what this browser uploaded
  const [uploading, setUploading] = useState<{ key: string; name: string }[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const images = asset.images ?? [];
  const count = images.filter((i) => i.status !== 'rejected').length + uploading.length;
  const coverId = shownImages(asset)[0]?.id;

  async function upload(files: File[]) {
    for (const file of files) {
      const key = `${file.name}-${file.lastModified}-${Math.random()}`;
      setUploading((u) => [...u, { key, name: file.name }]);
      try {
        const { imageId } = await uploadImage.mutateAsync({ id: asset.id, file });
        setLocal((l) => ({ ...l, [imageId]: previewUrl(file) }));
      } catch (err) {
        setErrors((e) => [...e, `${file.name}: ${uploadError(lang, err)}`]);
      } finally {
        setUploading((u) => u.filter((x) => x.key !== key));
      }
    }
  }

  useEffect(() => {
    const fresh = queued.filter((f) => !started.has(f));
    fresh.forEach((f) => started.add(f));
    if (fresh.length) void upload(fresh.slice(0, Math.max(0, MAX_ASSET_IMAGES - count)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only newly queued files matter
  }, [queued]);

  const busy = removeImage.isPending || setCover.isPending;
  return (
    <div className="space-y-3">
      <Hint lang={lang} />
      <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {images.map((im: AssetImage, i) => {
          const src = im.status === 'rejected' ? undefined : !im.status || im.status === 'approved' ? assetImageUrl(asset.id, im.id, 'thumb') : local[im.id];
          const n = i + 1;
          return (
            <li key={im.id} className={tile}>
              {src ? <img src={src} alt="" className="w-full h-full object-cover" /> : (
                <span className="absolute inset-0 grid place-items-center text-slate-300"><ImageIcon className="w-8 h-8" strokeWidth={1.5} /></span>
              )}
              {im.id === coverId && <span className={`${badge} bg-brand-cobalt text-white`}><Star className="w-3 h-3" />{t(lang, 'Ảnh bìa', 'Cover')}</span>}
              {im.status === 'pending' && (
                <span className={`${badge} bg-white/90 dark:bg-black/60 text-slate-700 dark:text-slate-200`}>
                  <Loader2 className="w-3 h-3 motion-safe:animate-spin" />{t(lang, 'Đang kiểm duyệt', 'Under review')}
                </span>
              )}
              {im.status === 'rejected' && (
                <span className={`${badge} right-2 bg-rose-600 text-white whitespace-normal h-auto py-1`}>
                  <ShieldAlert className="w-3 h-3 shrink-0" />{t(lang, 'Ảnh không phù hợp, đã bị từ chối', 'Inappropriate image, rejected')}
                </span>
              )}
              <div className="absolute right-2 bottom-2 flex gap-1.5">
                {im.status === 'approved' && im.id !== coverId && (
                  <button type="button" className={iconButton} disabled={busy}
                    aria-label={t(lang, `Đặt ảnh ${n} làm ảnh bìa`, `Make image ${n} the cover`)}
                    onClick={() => setCover.mutate({ id: asset.id, imageId: im.id })}>
                    <Star className="w-4 h-4" />
                  </button>
                )}
                <button type="button" className={iconButton} disabled={busy}
                  aria-label={t(lang, `Xoá ảnh ${n}`, `Remove image ${n}`)}
                  onClick={() => removeImage.mutate({ id: asset.id, imageId: im.id })}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </li>
          );
        })}
        {uploading.map((u) => (
          <li key={u.key} className={`${tile} grid place-items-center text-xs text-slate-500`} aria-busy="true">
            <span className="flex flex-col items-center gap-1 px-2 text-center">
              <Loader2 className="w-5 h-5 motion-safe:animate-spin" />{t(lang, 'Đang tải…', 'Uploading…')}
              <span className="truncate max-w-full">{u.name}</span>
            </span>
          </li>
        ))}
        <li>
          <PickButton lang={lang} disabled={count >= MAX_ASSET_IMAGES} count={count} onPick={(picked) => {
            const { accepted, errors } = checkPicked(lang, picked, MAX_ASSET_IMAGES - count);
            setErrors(errors);
            if (accepted.length) void upload(accepted);
          }} />
        </li>
      </ul>
      <Errors errors={errors} />
    </div>
  );
}

function Lightbox({ lang, asset, images, index, onIndex, onClose }: {
  lang: Lang; asset: PublicAsset | Asset; images: { id: string }[]; index: number; onIndex: (i: number) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  const n = images.length;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') onIndex((index + 1) % n);
      else if (e.key === 'ArrowLeft') onIndex((index - 1 + n) % n);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [index, n, onIndex]);
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/90 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={t(lang, 'Ảnh xem trước', 'Preview images')} tabIndex={-1} className="relative w-full max-w-6xl outline-none">
        <button type="button" className={`${iconButton} absolute right-2 top-2 z-10`} aria-label={t(lang, 'Đóng', 'Close')} onClick={onClose}>
          <X className="w-4 h-4" />
        </button>
        <img src={assetImageUrl(asset.id, images[index].id, 'lg')} alt={`${index + 1}/${n}`} className="w-full max-h-[85vh] object-contain rounded-xl" />
        {n > 1 && <>
          <button type="button" className={`${iconButton} absolute left-2 top-1/2 -translate-y-1/2`} aria-label={t(lang, 'Ảnh trước', 'Previous image')} onClick={() => onIndex((index - 1 + n) % n)}>
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button type="button" className={`${iconButton} absolute right-2 top-1/2 -translate-y-1/2`} aria-label={t(lang, 'Ảnh sau', 'Next image')} onClick={() => onIndex((index + 1) % n)}>
            <ChevronRight className="w-4 h-4" />
          </button>
        </>}
        <p className="mt-3 text-center text-sm font-mono tabular-nums text-white/80">{index + 1} / {n}</p>
      </div>
    </div>
  );
}

/** Buyer-facing gallery: the large image opens a full-screen viewer (arrows to move, Esc to close). */
export function AssetGallery({ lang, asset }: { lang: Lang; asset: PublicAsset | Asset }) {
  const images = shownImages(asset);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  if (!images.length) return null;
  const at = Math.min(index, images.length - 1);
  const n = images.length;
  return (
    <section aria-label={t(lang, 'Ảnh xem trước', 'Preview images')} className="space-y-3">
      <button type="button" onClick={() => setOpen(true)} aria-label={t(lang, `Mở ảnh ${at + 1}/${n}`, `Open image ${at + 1} of ${n}`)}
        className="block w-full aspect-[16/9] overflow-hidden rounded-[1.25rem] border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-white/[0.03] cursor-zoom-in">
        <img src={assetImageUrl(asset.id, images[at].id, 'lg')} alt="" className="w-full h-full object-contain" />
      </button>
      {n > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {images.map((im, k) => (
            <button key={im.id} type="button" onClick={() => setIndex(k)} aria-label={t(lang, `Xem ảnh ${k + 1}`, `Show image ${k + 1}`)} aria-current={k === at}
              className={`shrink-0 w-24 aspect-[4/3] overflow-hidden rounded-lg border-2 cursor-pointer ${k === at ? 'border-brand-cobalt' : 'border-transparent opacity-70 hover:opacity-100'}`}>
              <img src={assetImageUrl(asset.id, im.id, 'thumb')} alt="" loading="lazy" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
      {open && <Lightbox lang={lang} asset={asset} images={images} index={at} onIndex={setIndex} onClose={() => setOpen(false)} />}
    </section>
  );
}

