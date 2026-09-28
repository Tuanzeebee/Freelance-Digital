'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileArchive, Loader2, UploadCloud } from 'lucide-react';

import { api, request } from '@/lib/api';
import {
  Asset, AssetType, License, isFull, sha256Hex, uploadParts, useAsset, useAssetMutations, useCategories,
} from '@/lib/assets';
import { formatBytes, parseAVAX, parseVND } from '@/lib/format';
import { canSell, selectRole, useSession } from '@/lib/session';

import {
  Button, Empty, ErrorBox, Lang, RegisterOnChain, StatusBadge, WalletGate, assetTypeLabel, card, input, label, t,
} from './ui';

interface UploadAssetViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  /** Set when publishing a new version of one of the seller's own assets. */
  parentAssetId?: string;
  onNavigateToMarketplace: () => void;
  onOpenAsset?: (assetId: string) => void;
}

const TYPES: AssetType[] = ['source_code', 'template_web', 'mobile_app', 'workflow'];
const MAX_BYTES = 500 << 20;
const FAILED = ['REJECTED', 'UPLOAD_FAILED', 'FAILED', 'ABANDONED'];

interface Form {
  title: string;
  description: string;
  category: string;
  asset_type: AssetType;
  license: License;
  tags: string;
  price_vnd: string;
  price_avax: string;
}

function validate(lang: Lang, f: Form, file: File | null): string | null {
  const title = f.title.trim();
  if (title.length < 5 || title.length > 120) return t(lang, 'Tiêu đề cần 5–120 ký tự.', 'Title must be 5–120 characters.');
  if (f.description.length > 5000) return t(lang, 'Mô tả tối đa 5000 ký tự.', 'Description is at most 5000 characters.');
  if (!f.category) return t(lang, 'Hãy chọn danh mục.', 'Choose a category.');
  const tags = splitTags(f.tags);
  if (tags.length > 10 || tags.some((x) => x.length > 32)) return t(lang, 'Tối đa 10 tag, mỗi tag ≤ 32 ký tự.', 'Up to 10 tags, 32 characters each.');
  if (!parseVND(f.price_vnd)) return t(lang, 'Giá VND không hợp lệ.', 'Invalid VND price.');
  if (!parseAVAX(f.price_avax)) return t(lang, 'Giá AVAX không hợp lệ.', 'Invalid AVAX price.');
  if (!file) return t(lang, 'Hãy chọn file .zip.', 'Choose a .zip file.');
  if (!file.name.toLowerCase().endsWith('.zip')) return t(lang, 'Chỉ nhận file .zip.', 'Only .zip files are accepted.');
  if (file.size === 0 || file.size > MAX_BYTES) return t(lang, 'File phải nhỏ hơn 500 MB.', 'File must be under 500 MB.');
  return null;
}

const splitTags = (s: string) => s.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

function Steps({ lang, at }: { lang: Lang; at: number }) {
  const names = [t(lang, 'Thông tin', 'Details'), t(lang, 'Tải lên', 'Upload'), t(lang, 'Kiểm định', 'Verification'), t(lang, 'Đăng ký on-chain', 'On-chain')];
  return (
    <ol className="grid grid-cols-4 gap-2">
      {names.map((n, i) => (
        <li key={n} className={`text-[10px] font-extrabold uppercase tracking-wider pt-2 border-t-2 ${i <= at ? 'border-blue-600 text-blue-600' : 'border-slate-200 dark:border-slate-800 text-slate-400'}`}>
          {i + 1}. {n}
        </li>
      ))}
    </ol>
  );
}

/** Self-service seller persona (PUT /me/role): CLIENT becomes BOTH so buying still works. */
function BecomeSeller({ lang, keepBuying }: { lang: Lang; keepBuying: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  return (
    <div className={`${card} max-w-xl mx-auto p-6 space-y-4 text-center`}>
      <p className="text-sm font-extrabold text-slate-900 dark:text-white">{t(lang, 'Bắt đầu bán tài sản số', 'Start selling digital assets')}</p>
      <p className="text-xs text-slate-500">
        {t(lang, 'Bật vai trò người bán cho tài khoản của bạn. Bạn vẫn mua được tài sản như trước.', 'Enable the seller role on your account. You can still buy assets as before.')}
      </p>
      {!!err && <ErrorBox lang={lang} error={err} />}
      <Button
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            await selectRole(keepBuying ? 'BOTH' : 'FREELANCER');
          } catch (e) {
            setErr(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        {t(lang, 'Trở thành người bán', 'Become a seller')}
      </Button>
    </div>
  );
}

const SLOW_AFTER_MS = 5 * 60_000;

/** Wall clock that re-renders every `ms` (keeps Date.now() out of render). */
function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const formatElapsed = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Steps 3–4: watch the pipeline, then register on-chain and list. */
function Progress({ lang, assetId, onOpenAsset, onReset }: { lang: Lang; assetId: string; onOpenAsset?: (id: string) => void; onReset: () => void }) {
  const q = useAsset(assetId);
  const { list } = useAssetMutations();
  const a = q.data?.asset;
  const now = useNow(1000);
  const waited = isFull(a) ? Math.max(0, now - new Date(a.updated_at).getTime()) : 0;
  if (q.error) return <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />;
  if (!isFull(a)) return <div className={`${card} h-32 animate-pulse`} />;
  const asset: Asset = a;

  return (
    <div className="space-y-5">
      <Steps lang={lang} at={asset.status === 'PASSED' || asset.status === 'REGISTERING' || asset.status === 'REGISTERED' ? 3 : 2} />
      <div className={`${card} p-6 space-y-3`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">{asset.title}</h2>
          <StatusBadge lang={lang} status={asset.status} />
        </div>
        {['PENDING', 'DETECTING', 'REGISTERING'].includes(asset.status) && (
          <p className="text-xs text-slate-500 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            {asset.status === 'REGISTERING'
              ? t(lang, 'Đang chờ giao dịch được xác nhận trên chain…', 'Waiting for the transaction to be confirmed…')
              : t(lang, 'Quét virus, kiểm tra cấu trúc và so trùng lặp bằng AI — vài giây với gói nhỏ, gói lớn có thể 1–2 phút.', 'Virus scan, structure checks and AI duplicate detection — seconds for small bundles, up to 1–2 minutes for large ones.')}
            <span className="ml-auto font-mono tabular-nums">{formatElapsed(waited)}</span>
          </p>
        )}
        {['PENDING', 'DETECTING'].includes(asset.status) && waited > SLOW_AFTER_MS && (
          <p className="text-xs text-amber-600">
            {t(
              lang,
              'Đang lâu hơn bình thường (hệ thống kiểm định bận hoặc vừa khởi động lại). Hệ thống sẽ tự gửi lại yêu cầu — bạn có thể rời trang và theo dõi trong "Tài sản của tôi".',
              'Taking longer than usual (the verification pipeline is busy or restarting). It will be retried automatically — you can leave and follow it in "My assets".',
            )}
          </p>
        )}
        {asset.status === 'HOLD' && (
          <p className="text-xs text-orange-600">{t(lang, 'AI thấy nội dung gần giống tài sản khác; kiểm duyệt viên sẽ xem xét trong 24h.', 'AI found close matches; a moderator will review within 24h.')}</p>
        )}
        {FAILED.includes(asset.status) && (
          <div className="space-y-3">
            {asset.status_reason && <p className="text-xs text-rose-600 font-semibold break-words">{asset.status_reason}</p>}
            <Button variant="secondary" onClick={onReset}>{t(lang, 'Tải tài sản khác', 'Upload another asset')}</Button>
          </div>
        )}
        {asset.status === 'REGISTERED' && (
          <div className="space-y-3">
            <p className="text-xs text-emerald-600 font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> {t(lang, 'Đã đăng ký quyền sở hữu on-chain.', 'Ownership registered on-chain.')}
            </p>
            <div className="flex flex-wrap gap-2">
              {asset.sale_status !== 'LISTED' ? (
                <Button loading={list.isPending} onClick={() => list.mutate(asset.id)}>{t(lang, 'Niêm yết lên Marketplace', 'List on marketplace')}</Button>
              ) : (
                <span className="text-xs font-extrabold text-emerald-600">{t(lang, 'Đang bán trên Marketplace', 'Listed on marketplace')}</span>
              )}
              {onOpenAsset && <Button variant="secondary" onClick={() => onOpenAsset(asset.id)}>{t(lang, 'Xem chi tiết', 'View details')}</Button>}
            </div>
            {list.error && <ErrorBox lang={lang} error={list.error} />}
          </div>
        )}
      </div>
      {asset.status === 'PASSED' && <RegisterOnChain lang={lang} asset={asset} onSubmitted={() => q.refetch()} />}
    </div>
  );
}

export default function UploadAssetView({ lang, parentAssetId, onNavigateToMarketplace, onOpenAsset }: UploadAssetViewProps) {
  const session = useSession();
  const categories = useCategories();
  const parent = useAsset(parentAssetId);
  const { create, completeUpload, remove } = useAssetMutations();
  const [form, setForm] = useState<Form>({
    title: '', description: '', category: '', asset_type: 'source_code', license: 'commercial', tags: '', price_vnd: '', price_avax: '',
  });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [phase, setPhase] = useState<'form' | 'hashing' | 'uploading'>('form');
  const [progress, setProgress] = useState(0);
  const [assetId, setAssetId] = useState<string>();
  const draftRef = useRef<string | undefined>(undefined);
  const abort = useRef<AbortController | undefined>(undefined);

  // New version: start from the parent's metadata (adjust-state-during-render, once per parent).
  const p = parent.data?.asset;
  const [prefilled, setPrefilled] = useState<string>();
  if (p && prefilled !== p.id) {
    setPrefilled(p.id);
    setForm((f) => ({
      ...f,
      title: p.title, description: p.description ?? '', category: p.category, asset_type: p.asset_type, license: p.license,
      tags: p.tags.join(', '),
    }));
  }

  useEffect(() => () => abort.current?.abort(), []);

  if (!session) return <Empty>{t(lang, 'Hãy đăng nhập để đăng bán tài sản.', 'Sign in to sell assets.')}</Empty>;
  if (!canSell(session)) return <BecomeSeller lang={lang} keepBuying={session.roles.includes('CLIENT')} />;
  if (assetId) {
    return (
      <div className="max-w-3xl mx-auto">
        <Progress lang={lang} assetId={assetId} onOpenAsset={onOpenAsset} onReset={() => { setAssetId(undefined); setFile(null); setPhase('form'); }} />
      </div>
    );
  }

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validate(lang, form, file);
    if (invalid || !file) return setError(new Error(invalid ?? ''));
    setError(null);
    abort.current = new AbortController();
    try {
      setPhase('hashing');
      const sha256 = await sha256Hex(file);
      const { asset, upload } = await create.mutateAsync({
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        category: form.category,
        asset_type: form.asset_type,
        license: form.license,
        tags: splitTags(form.tags),
        file_name: file.name,
        file_size: file.size,
        sha256,
        parent_asset_id: parentAssetId,
      });
      draftRef.current = asset.id;
      // Prices are metadata (PATCH, needs the ETag); set them now so listing is one click later.
      const { headers } = await request(`/assets/${asset.id}`);
      await api(`/assets/${asset.id}`, {
        method: 'PATCH',
        headers: { 'If-Match': headers.get('ETag') ?? '' },
        body: { price_vnd: parseVND(form.price_vnd), price_avax_wei: parseAVAX(form.price_avax) },
      });
      setPhase('uploading');
      const parts = await uploadParts(file, upload, setProgress, abort.current.signal);
      await completeUpload.mutateAsync({ id: asset.id, parts });
      draftRef.current = undefined;
      setAssetId(asset.id);
    } catch (err) {
      setError(err);
      setPhase('form');
      // Leave no half-created draft behind (the sweep would abandon it after 24h anyway).
      if (draftRef.current) remove.mutate(draftRef.current);
      draftRef.current = undefined;
    }
  }

  const busy = phase !== 'form';

  return (
    <WalletGate lang={lang}>
      <form onSubmit={submit} className="max-w-3xl mx-auto space-y-5" noValidate>
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {parentAssetId ? t(lang, 'Đăng phiên bản mới', 'Publish a new version') : t(lang, 'Đăng bán tài sản số', 'Sell a digital asset')}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {t(lang, 'Gói .zip được mã hoá khi lưu trữ; người mua chỉ thấy cấu trúc thư mục và README.', 'Bundles are encrypted at rest; buyers only see the file tree and README.')}
          </p>
        </div>
        <Steps lang={lang} at={phase === 'form' ? 0 : 1} />

        {parentAssetId && p && (
          <p className="text-xs text-slate-500">{t(lang, 'Phiên bản mới của', 'New version of')} <b className="text-slate-900 dark:text-white">{p.title}</b> (v{p.version})</p>
        )}

        <fieldset disabled={busy} className={`${card} p-6 grid sm:grid-cols-2 gap-4`}>
          <label className="sm:col-span-2">
            <span className={label}>{t(lang, 'Tiêu đề', 'Title')} *</span>
            <input className={input} value={form.title} onChange={set('title')} maxLength={120} required />
          </label>
          <label className="sm:col-span-2">
            <span className={label}>{t(lang, 'Mô tả', 'Description')}</span>
            <textarea className={`${input} min-h-28`} value={form.description} onChange={set('description')} maxLength={5000} />
          </label>
          <label>
            <span className={label}>{t(lang, 'Loại tài sản', 'Asset type')} *</span>
            <select className={input} value={form.asset_type} onChange={set('asset_type')}>
              {TYPES.map((ty) => <option key={ty} value={ty}>{assetTypeLabel(lang, ty)}</option>)}
            </select>
          </label>
          <label>
            <span className={label}>{t(lang, 'Danh mục', 'Category')} *</span>
            <select className={input} value={form.category} onChange={set('category')} required>
              <option value="" disabled>{t(lang, '— Chọn —', '— Choose —')}</option>
              {categories.data?.map((c) => <option key={c.slug} value={c.slug}>{lang === 'VN' ? c.name_vi : c.name_en}</option>)}
            </select>
          </label>
          <label>
            <span className={label}>{t(lang, 'Giấy phép', 'License')}</span>
            <select className={input} value={form.license} onChange={set('license')}>
              <option value="personal">{t(lang, 'Cá nhân', 'Personal')}</option>
              <option value="commercial">{t(lang, 'Thương mại', 'Commercial')}</option>
              <option value="extended">{t(lang, 'Mở rộng', 'Extended')}</option>
            </select>
          </label>
          <label>
            <span className={label}>{t(lang, 'Tag (phân cách bằng dấu phẩy)', 'Tags (comma separated)')}</span>
            <input className={input} value={form.tags} onChange={set('tags')} placeholder="react, nextjs, dashboard" />
          </label>
          <label>
            <span className={label}>{t(lang, 'Giá (VND)', 'Price (VND)')} *</span>
            <input className={input} inputMode="numeric" value={form.price_vnd} onChange={set('price_vnd')} placeholder="250000" />
          </label>
          <label>
            <span className={label}>{t(lang, 'Giá (AVAX)', 'Price (AVAX)')} *</span>
            <input className={input} inputMode="decimal" value={form.price_avax} onChange={set('price_avax')} placeholder="0.5" />
          </label>
          <label className="sm:col-span-2 flex flex-col items-center justify-center gap-2 p-8 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-800 hover:border-blue-600 cursor-pointer text-center">
            {file ? <FileArchive className="w-8 h-8 text-blue-600" /> : <UploadCloud className="w-8 h-8 text-slate-400" />}
            <span className="text-xs font-extrabold text-slate-900 dark:text-white">
              {file ? `${file.name} · ${formatBytes(file.size)}` : t(lang, 'Chọn file .zip (tối đa 500 MB)', 'Choose a .zip file (max 500 MB)')}
            </span>
            <input type="file" accept=".zip,application/zip" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
        </fieldset>

        {phase !== 'form' && (
          <div className={`${card} p-4 space-y-2`}>
            <div className="flex justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
              <span>{phase === 'hashing' ? t(lang, 'Đang tính SHA-256…', 'Computing SHA-256…') : t(lang, 'Đang tải lên…', 'Uploading…')}</span>
              <span>{Math.round(progress * 100)}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full bg-blue-600 transition-all" style={{ width: `${progress * 100}%` }} />
            </div>
            <Button type="button" variant="secondary" onClick={() => abort.current?.abort()}>{t(lang, 'Huỷ', 'Cancel')}</Button>
          </div>
        )}
        {!!error && <ErrorBox lang={lang} error={error} />}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onNavigateToMarketplace} disabled={busy}>{t(lang, 'Quay lại', 'Back')}</Button>
          <Button type="submit" loading={busy}>{t(lang, 'Tải lên & kiểm định', 'Upload & verify')}</Button>
        </div>
      </form>
    </WalletGate>
  );
}
