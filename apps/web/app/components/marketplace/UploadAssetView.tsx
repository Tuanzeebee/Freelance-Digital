'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, Eye, FileArchive, Lock, Store, UploadCloud, X } from 'lucide-react';

import { api, request } from '@/lib/api';
import {
  Asset, AssetType, License, isFull, sha256Hex, uploadParts, useAsset, useAssetMutations, useCategories,
} from '@/lib/assets';
import { formatBytes, parseAVAX, parseVND } from '@/lib/format';
import { canSell, selectRole, useSession } from '@/lib/session';
import type { AssistInput } from '@/lib/assist';

import { AIDescriptionField, CategoryCombobox, MAX_TAGS, PriceRecommendationPanel, TagCombobox, normalizeTag } from './AssetAssist';

import {
  BackLink, Button, EmptyState, ErrorBox, Field, Lang, PageHeader, PipelineTrack, PriceFields, ReasonCard, RegisterOnChain, Shimmer, StatusBadge, WalletGate,
  assetTypeIcon, assetTypeLabel, card, heading, input, licenseDetail, licenseText, t, trustChecks,
} from './ui';
import styles from './upload-asset.module.css';

interface UploadAssetViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  /** Set when publishing a new version of one of the seller's own assets. */
  parentAssetId?: string;
  onNavigateToMarketplace: () => void;
  onOpenAsset?: (assetId: string) => void;
}

const TYPES: AssetType[] = ['source_code', 'template_web', 'mobile_app', 'workflow'];
const LICENSES: License[] = ['personal', 'commercial', 'extended'];
const MAX_BYTES = 500 << 20;
const FAILED = ['REJECTED', 'UPLOAD_FAILED', 'FAILED', 'ABANDONED'];

interface Form {
  title: string;
  description: string;
  category: string;
  asset_type: AssetType;
  license: License;
  tags: string[];
  /** Typed category that isn't in the server list: saved as "other" + a tag. */
  customCategory: string;
  price_vnd: string;
  price_avax: string;
}

/** Tags actually sent: the chosen ones plus a custom category name, max 10. */
function finalTags(f: Pick<Form, 'tags' | 'customCategory'>): string[] {
  const extra = f.customCategory ? normalizeTag(f.customCategory) : '';
  const all = extra && !f.tags.includes(extra) ? [...f.tags, extra] : f.tags;
  return all.slice(0, MAX_TAGS);
}

function validate(lang: Lang, f: Form, file: File | null): string | null {
  const title = f.title.trim();
  if (title.length < 5 || title.length > 120) return t(lang, 'Tiêu đề cần 5–120 ký tự.', 'Title must be 5–120 characters.');
  if (f.description.length > 5000) return t(lang, 'Mô tả tối đa 5000 ký tự.', 'Description is at most 5000 characters.');
  if (!f.category) return t(lang, 'Hãy chọn danh mục.', 'Choose a category.');
  const tags = finalTags(f);
  if (tags.length > MAX_TAGS || tags.some((x) => !x || x.length > 32)) return t(lang, 'Tối đa 10 tag, mỗi tag ≤ 32 ký tự.', 'Up to 10 tags, 32 characters each.');
  if (!parseVND(f.price_vnd)) return t(lang, 'Giá VND không hợp lệ.', 'Invalid VND price.');
  if (!parseAVAX(f.price_avax)) return t(lang, 'Giá AVAX không hợp lệ.', 'Invalid AVAX price.');
  if (!file) return t(lang, 'Hãy chọn file .zip.', 'Choose a .zip file.');
  if (!file.name.toLowerCase().endsWith('.zip')) return t(lang, 'Chỉ nhận file .zip.', 'Only .zip files are accepted.');
  if (file.size === 0 || file.size > MAX_BYTES) return t(lang, 'File phải nhỏ hơn 500 MB.', 'File must be under 500 MB.');
  return null;
}

function Steps({ lang, at }: { lang: Lang; at: number }) {
  const names = [t(lang, 'Thông tin', 'Details'), t(lang, 'Tải lên', 'Upload'), t(lang, 'Kiểm định', 'Verification'), t(lang, 'Đăng ký on-chain', 'On-chain')];
  const notes = [t(lang, 'Mô tả & phân loại', 'Describe & categorize'), t(lang, 'Đóng gói & kiểm tra', 'Bundle & upload'), t(lang, 'Quét mã độc & AI', 'Scan & AI checks'), t(lang, 'Ghi quyền sở hữu', 'Record ownership')];
  return <ol className={styles.steps} aria-label={t(lang, 'Các bước', 'Steps')}>
    {names.map((n, i) => <li key={n} aria-current={i === at ? 'step' : undefined} data-done={i < at}>
      <span className={styles.stepNumber}>{String(i + 1).padStart(2, '0')}</span><div><strong>{n}</strong><small>{notes[i]}</small></div>
    </li>)}
  </ol>;
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className={styles.section} aria-label={title} data-section={n}>
      <h2 className={`flex items-center gap-3 text-base font-bold ${heading}`}>
        <span className="w-7 h-7 rounded-full grid place-items-center bg-slate-100 dark:bg-white/[0.06] text-xs font-bold text-slate-500">{n}</span>
        {title}
      </h2>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  );
}

/** Radio group rendered as selectable tiles (keyboard/screen-reader native). */
function Tiles<T extends string>({
  name, value, onChange, options, cols,
}: { name: string; value: T; onChange: (v: T) => void; options: { value: T; title: string; body?: string; icon?: React.ElementType }[]; cols: string }) {
  return (
    <div className={`${styles.tiles} grid gap-2 ${cols}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <label
            key={o.value}
            data-selected={on}
            className={`relative flex gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-cobalt/15 ${
              on ? 'border-brand-cobalt bg-blue-50/60 dark:bg-brand-cobalt/[0.08]' : 'border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20'
            }`}
          >
            <input type="radio" name={name} value={o.value} checked={on} onChange={() => onChange(o.value)} className="sr-only" />
            {o.icon && <o.icon className={`w-5 h-5 shrink-0 ${on ? 'text-brand-cobalt' : 'text-slate-400'}`} strokeWidth={1.75} />}
            <span className="space-y-0.5 min-w-0">
              <span className={`block text-[13px] font-semibold ${heading}`}>{o.title}</span>
              {o.body && <span className="block text-xs text-slate-500 leading-snug">{o.body}</span>}
            </span>
            {on && <CheckCircle2 className="absolute top-3 right-3 w-4 h-4 text-brand-cobalt" strokeWidth={2} />}
          </label>
        );
      })}
    </div>
  );
}

/** Self-service seller persona (PUT /me/role): CLIENT becomes BOTH so buying still works. */
function BecomeSeller({ lang, keepBuying }: { lang: Lang; keepBuying: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  return (
    <div className={`${card} max-w-3xl mx-auto p-8 md:p-10 grid md:grid-cols-[1fr_1fr] gap-8`}>
      <div className="space-y-4">
        <span className="w-12 h-12 rounded-2xl grid place-items-center bg-blue-50 dark:bg-brand-cobalt/10 text-brand-cobalt">
          <Store className="w-5 h-5" strokeWidth={1.75} />
        </span>
        <h2 className={`text-2xl font-extrabold tracking-tight ${heading}`}>{t(lang, 'Bắt đầu bán tài sản số', 'Start selling digital assets')}</h2>
        <p className="text-sm text-slate-500 leading-relaxed">
          {t(lang, 'Bật vai trò người bán cho tài khoản của bạn. Bạn vẫn mua được tài sản như trước.', 'Enable the seller role on your account. You can still buy assets as before.')}
        </p>
        {!!err && <ErrorBox lang={lang} error={err} />}
        <Button
          size="lg"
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
          {t(lang, 'Trở thành người bán', 'Become a seller')} <ArrowRight className="w-4 h-4" strokeWidth={2} />
        </Button>
      </div>
      <ul className="space-y-4 md:border-l md:pl-8 border-slate-100 dark:border-white/[0.06]">
        {trustChecks(lang).map((c) => (
          <li key={c.title} className="grid grid-cols-[auto_1fr] gap-3">
            <c.icon className="w-4 h-4 mt-0.5 text-brand-cobalt" strokeWidth={2} />
            <div>
              <p className={`text-[13px] font-semibold ${heading}`}>{c.title}</p>
              <p className="text-xs text-slate-500">{c.body}</p>
            </div>
          </li>
        ))}
      </ul>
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
  if (!isFull(a)) return <Shimmer className="h-72 rounded-[1.25rem]" />;
  const asset: Asset = a;
  const live = ['PENDING', 'DETECTING', 'REGISTERING'].includes(asset.status);

  return (
    <div className="space-y-6">
      <Steps lang={lang} at={asset.status === 'REGISTERED' ? 4 : asset.status === 'PASSED' || asset.status === 'REGISTERING' ? 3 : 2} />
      <section className={`${card} p-6 md:p-8 space-y-7`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-slate-500">{t(lang, 'Tài sản', 'Asset')}</p>
            <h2 className={`text-xl font-bold truncate ${heading}`}>{asset.title}</h2>
          </div>
          <StatusBadge lang={lang} status={asset.status} />
        </div>

        <PipelineTrack lang={lang} status={asset.status} />

        {live && (
          <div className="flex items-center gap-3 rounded-2xl bg-slate-50 dark:bg-white/[0.03] px-4 py-3">
            <Clock className="w-4 h-4 text-slate-400 shrink-0" strokeWidth={2} />
            <p className="text-[13px] text-slate-600 dark:text-slate-300 flex-1">
              {asset.status === 'REGISTERING'
                ? t(lang, 'Đang chờ giao dịch được xác nhận trên chain…', 'Waiting for the transaction to be confirmed…')
                : t(lang, 'Quét virus, kiểm tra cấu trúc và so trùng lặp bằng AI — vài giây với gói nhỏ, gói lớn có thể 1–2 phút.', 'Virus scan, structure checks and AI duplicate detection — seconds for small bundles, up to 1–2 minutes for large ones.')}
            </p>
            <span className={`font-mono tabular-nums text-sm font-semibold ${heading}`}>{formatElapsed(waited)}</span>
          </div>
        )}
        {['PENDING', 'DETECTING'].includes(asset.status) && waited > SLOW_AFTER_MS && (
          <p className="text-[13px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 rounded-2xl px-4 py-3">
            {t(
              lang,
              'Đang lâu hơn bình thường (hệ thống kiểm định bận hoặc vừa khởi động lại). Hệ thống sẽ tự gửi lại yêu cầu — bạn có thể rời trang và theo dõi trong "Tài sản của tôi".',
              'Taking longer than usual (the verification pipeline is busy or restarting). It will be retried automatically — you can leave and follow it in "My assets".',
            )}
          </p>
        )}
        {asset.status === 'HOLD' && <ReasonCard lang={lang} asset={asset} onOpenAsset={onOpenAsset} />}
        {FAILED.includes(asset.status) && (
          <div className="space-y-3">
            <ReasonCard lang={lang} asset={asset} onOpenAsset={onOpenAsset} />
            <Button variant="secondary" onClick={onReset}>{t(lang, 'Tải tài sản khác', 'Upload another asset')}</Button>
          </div>
        )}
        {asset.status === 'REGISTERED' && (
          <div className="space-y-4">
            <p className="text-[13px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 rounded-2xl px-4 py-3 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Đã đăng ký quyền sở hữu on-chain dưới ví của bạn.', 'Ownership registered on-chain to your wallet.')}
            </p>
            <div className="flex flex-wrap gap-2">
              {asset.sale_status !== 'LISTED' ? (
                <Button loading={list.isPending} onClick={() => list.mutate(asset.id)}>{t(lang, 'Niêm yết lên Marketplace', 'List on marketplace')}</Button>
              ) : (
                <span className="text-[13px] font-semibold text-emerald-600 self-center">{t(lang, 'Đang bán trên Marketplace', 'Listed on marketplace')}</span>
              )}
              {onOpenAsset && <Button variant="secondary" onClick={() => onOpenAsset(asset.id)}>{t(lang, 'Xem chi tiết', 'View details')}</Button>}
            </div>
            {list.error && <ErrorBox lang={lang} error={list.error} />}
          </div>
        )}
      </section>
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
    title: '', description: '', category: '', asset_type: 'source_code', license: 'commercial', tags: [], customCategory: '', price_vnd: '', price_avax: '',
  });
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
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
      tags: p.tags,
    }));
  }

  useEffect(() => () => abort.current?.abort(), []);

  if (!session) return <EmptyState icon={Lock} title={t(lang, 'Hãy đăng nhập để đăng bán tài sản', 'Sign in to sell assets')} />;
  if (!canSell(session)) return <BecomeSeller lang={lang} keepBuying={session.roles.includes('CLIENT')} />;
  if (assetId) {
    return (
      <div className={styles.page}>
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
        tags: finalTags(form),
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
  const cat = categories.data?.find((c) => c.slug === form.category);
  const assist: AssistInput = {
    lang, title: form.title, asset_type: form.asset_type, category: form.category,
    categoryName: form.customCategory || (cat ? (lang === 'VN' ? cat.name_vi : cat.name_en) : undefined),
    tags: finalTags(form), description: form.description, license: form.license, fileSize: file?.size,
  };
  const after = [
    { title: t(lang, 'Quét & kiểm tra cấu trúc', 'Scan & structure check'), body: t(lang, 'ClamAV + chặn zip-bomb, đường dẫn độc hại.', 'ClamAV plus zip-bomb and path-traversal guards.') },
    { title: t(lang, 'AI kiểm tra trùng lặp', 'AI originality check'), body: t(lang, 'Nội dung gần giống sẽ được kiểm duyệt viên xem.', 'Close matches go to a human moderator.') },
    { title: t(lang, 'Mã hoá & lưu trữ', 'Encrypt & store'), body: t(lang, 'AES-256-GCM; người mua chỉ thấy cây thư mục + README.', 'AES-256-GCM; buyers only see the tree + README.') },
    { title: t(lang, 'Bạn ký đăng ký on-chain', 'You sign on-chain registration'), body: t(lang, 'Một giao dịch nhỏ trên Fuji, chủ sở hữu là ví của bạn.', 'One small Fuji transaction; your wallet is the owner.') },
  ];

  return (
    <WalletGate lang={lang}>
      <form onSubmit={submit} className={styles.page} noValidate>
        <div className={styles.header}>
        <PageHeader
          back={<BackLink onClick={onNavigateToMarketplace}>{t(lang, 'Quay lại marketplace', 'Back to marketplace')}</BackLink>}
          kicker={parentAssetId ? t(lang, 'Phiên bản mới', 'New version') : t(lang, 'Đăng bán', 'Sell')}
          title={parentAssetId ? t(lang, 'Đăng phiên bản mới', 'Publish a new version') : t(lang, 'Đăng bán tài sản số', 'Sell a digital asset')}
          subtitle={parentAssetId && p
            ? <>{t(lang, 'Kế thừa thông tin từ', 'Inherits details from')} <b className={heading}>{p.title}</b> (v{p.version}). {t(lang, 'Tải gói mới để kiểm định lại.', 'Upload the new bundle to re-verify.')}</>
            : t(lang, 'Biến sản phẩm của bạn thành giá trị. Được kiểm định, bảo vệ và phân phối trên Prova.', 'Turn your product into value. Verified, protected and distributed on Prova.')}
        />
        </div>

        <div className={styles.columns}>
          <div className={styles.main}>
          <Steps lang={lang} at={phase === 'form' ? 0 : 1} />
          <fieldset disabled={busy} className={styles.mainFields}>
            <Section n={1} title={t(lang, 'Thông tin tài sản', 'Asset details')}>
              <p className={styles.sectionIntro}>{t(lang, 'Cung cấp thông tin chi tiết để giúp khách hàng hiểu rõ về sản phẩm của bạn.', 'Help buyers understand your product with clear details.')}</p>
              <div className={styles.basicFields}>
              <Field className={styles.titleField} label={<>{t(lang, 'Tiêu đề', 'Title')} <span className="text-rose-500">*</span></>} hint={`${form.title.trim().length}/120`}>
                <input className={input} value={form.title} onChange={set('title')} maxLength={120} required placeholder={t(lang, 'VD: Bộ dashboard quản trị kho hàng Next.js 14', 'e.g. Inventory admin dashboard in Next.js 14')} />
              </Field>
                <div className={styles.categoryField}>
                  <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">{t(lang, 'Danh mục', 'Category')} <span className="text-rose-500">*</span></span>
                  <CategoryCombobox
                    lang={lang}
                    categories={categories.data ?? []}
                    value={form.category}
                    custom={form.customCategory}
                    onChange={({ slug, custom }) => setForm((f) => ({ ...f, category: slug, customCategory: custom }))}
                  />
                  <span className="text-xs text-slate-500">{t(lang, 'Không có trong danh sách? Gõ tên và nhấn Enter.', 'Not listed? Type a name and press Enter.')}</span>
                </div>
              <div className={styles.typeField}>
                <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">{t(lang, 'Loại tài sản', 'Asset type')} <span className="text-rose-500">*</span></span>
                <Tiles
                  name="asset_type"
                  cols="grid-cols-2 md:grid-cols-4"
                  value={form.asset_type}
                  onChange={(v) => setForm({ ...form, asset_type: v })}
                  options={TYPES.map((ty) => ({ value: ty, title: assetTypeLabel(lang, ty), icon: assetTypeIcon(ty) }))}
                />
              </div>
              <div className={styles.descriptionField}>
                <AIDescriptionField lang={lang} assist={assist} value={form.description} onChange={(v) => setForm((f) => ({ ...f, description: v }))} />
              </div>
                <div className={styles.tagsField}>
                  <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">Tags</span>
                  <TagCombobox lang={lang} assist={assist} value={form.tags} onChange={(tags) => setForm((f) => ({ ...f, tags }))} />
                  <span className="text-xs text-slate-500">{t(lang, 'Chọn từ gợi ý hoặc tự nhập; giúp người mua tìm thấy tài sản.', 'Pick suggestions or type your own; helps buyers find you.')}</span>
                </div>
              </div>
            </Section>

            <Section n={4} title={t(lang, 'Gói mã nguồn', 'Source bundle')}>
              <label
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) setFile(f);
                }}
                className={`flex flex-col items-center justify-center gap-3 px-6 py-10 rounded-2xl border-2 border-dashed cursor-pointer text-center transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-cobalt/15 ${
                  drag ? 'border-brand-cobalt bg-blue-50/60 dark:bg-brand-cobalt/[0.08]' : file ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-500/[0.04]' : 'border-slate-200 dark:border-white/10 hover:border-slate-300'
                }`}
              >
                <span className={`w-12 h-12 rounded-2xl grid place-items-center ${file ? 'bg-emerald-100 dark:bg-emerald-500/10 text-emerald-600' : 'bg-slate-100 dark:bg-white/[0.05] text-slate-500'}`}>
                  {file ? <FileArchive className="w-5 h-5" strokeWidth={1.75} /> : <UploadCloud className="w-5 h-5" strokeWidth={1.75} />}
                </span>
                {file ? (
                  <span className="space-y-0.5">
                    <span className={`block text-sm font-semibold break-all ${heading}`}>{file.name}</span>
                    <span className="block text-xs text-slate-500">{formatBytes(file.size)} · {t(lang, 'bấm để đổi file', 'click to change')}</span>
                  </span>
                ) : (
                  <span className="space-y-0.5">
                    <span className={`block text-sm font-semibold ${heading}`}>{t(lang, 'Kéo thả file .zip vào đây', 'Drop your .zip here')}</span>
                    <span className="block text-xs text-slate-500">{t(lang, 'hoặc bấm để chọn · tối đa 500 MB', 'or click to browse · up to 500 MB')}</span>
                  </span>
                )}
                <input type="file" aria-label={t(lang, 'Gói mã nguồn ZIP', 'ZIP source bundle')} accept=".zip,application/zip" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
            </Section>
          </fieldset>

            {phase !== 'form' && (
              <div className={`${card} p-5 space-y-3`} aria-live="polite">
                <div className="flex justify-between text-[13px] font-semibold">
                  <span className={heading}>{phase === 'hashing' ? t(lang, 'Đang tính mã băm SHA-256…', 'Computing SHA-256…') : t(lang, 'Đang tải lên (mã hoá TLS)…', 'Uploading over TLS…')}</span>
                  <span className="tabular-nums text-slate-500">{Math.round(progress * 100)}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                  <div className="h-full rounded-full bg-brand-cobalt transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => abort.current?.abort()}>
                  <X className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Huỷ tải lên', 'Cancel upload')}
                </Button>
              </div>
            )}
          </div>

          <aside className={styles.sidebar} aria-label={t(lang, 'Thiết lập bán tài sản', 'Sale settings')}>
            <fieldset disabled={busy} className={styles.sideFields}>
              <Section n={2} title={t(lang, 'Giấy phép sử dụng', 'Usage license')}>
              <div className="space-y-1.5">
                <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">{t(lang, 'Giấy phép cho người mua', 'Buyer license')}</span>
                <Tiles
                  name="license"
                  cols="grid-cols-1"
                  value={form.license}
                  onChange={(v) => setForm({ ...form, license: v })}
                  options={LICENSES.map((l) => ({ value: l, title: licenseText(lang, l), body: licenseDetail(lang, l) }))}
                />
              </div>
              </Section>
              <Section n={3} title={t(lang, 'Thiết lập giá bán', 'Sale price')}>
              <PriceFields
                lang={lang}
                required
                vnd={form.price_vnd}
                avax={form.price_avax}
                onChange={(p) => setForm((f) => ({ ...f, price_vnd: p.vnd, price_avax: p.avax }))}
              />
              <div className={styles.assist}>
                <PriceRecommendationPanel
                  lang={lang}
                  assist={assist}
                  onApply={(p) => setForm((f) => ({ ...f, price_vnd: p.vnd, price_avax: p.avax || f.price_avax }))}
                />
              </div>
              <p className="text-xs text-slate-500">
                {t(lang, 'Người mua trả bằng VNPay (giá VND) hoặc escrow on-chain (giá AVAX).', 'Buyers pay via VNPay (VND price) or on-chain escrow (AVAX price).')}
              </p>
              </Section>
            </fieldset>
            <div className={`${card} p-6 space-y-5`}>
              <p className={`text-sm font-bold ${heading}`}>{t(lang, 'Sau khi bạn tải lên', 'After you upload')}</p>
              <ol className="relative space-y-5 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-white/10">
                {after.map((s, i) => (
                  <li key={s.title} className="relative grid grid-cols-[auto_1fr] gap-3">
                    <span className="w-6 h-6 rounded-full grid place-items-center bg-white dark:bg-[#0F1522] border border-slate-200 dark:border-white/10 text-[11px] font-bold text-slate-500">{i + 1}</span>
                    <div>
                      <p className={`text-[13px] font-semibold ${heading}`}>{s.title}</p>
                      <p className="text-xs text-slate-500 leading-relaxed">{s.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="flex items-start gap-2 text-xs text-slate-500 pt-4 border-t border-slate-100 dark:border-white/[0.06]">
                <Eye className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                {t(lang, 'Bạn có thể sửa giá, mô tả bất cứ lúc nào. Nội dung file thì cần đăng phiên bản mới.', 'Price and description can change any time; file content needs a new version.')}
              </p>
            </div>

            {!!error && <ErrorBox lang={lang} error={error} />}
            <Button type="submit" size="lg" loading={busy} className="w-full">
              {t(lang, 'Tải lên & kiểm định', 'Upload & verify')} <ArrowRight className="w-4 h-4" strokeWidth={2} />
            </Button>
          </aside>
        </div>
      </form>
    </WalletGate>
  );
}
