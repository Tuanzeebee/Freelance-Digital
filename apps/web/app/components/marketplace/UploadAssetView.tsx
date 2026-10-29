'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Building2, Check, CheckCircle2, Clock, Box, FileArchive, FileLock2, Info, Link2, Loader2, Lock, ShieldCheck, Store, UploadCloud, UserRound, X } from 'lucide-react';

import { api, request } from '@/lib/api';
import {
  Asset, AssetType, License, isFull, sha256Hex, uploadParts, useAsset, useAssetMutations, useCategories,
} from '@/lib/assets';
import { formatBytes, parseAVAX, parseVND } from '@/lib/format';
import { canSell, selectRole, useSession } from '@/lib/session';
import type { AssistInput } from '@/lib/assist';

import { AIDescriptionField, CategoryCombobox, MAX_TAGS, PriceRecommendationPanel, TagCombobox, normalizeTag } from './AssetAssist';

import {
  BackLink, Button, EmptyState, ErrorBox, Field, Lang, PageHeader, PriceFields, ReasonCard, Shimmer, StatusBadge, WalletGate,
  assetTypeIcon, assetTypeLabel, card, heading, input, licenseDetail, licenseText, t, trustChecks,
} from './ui';
import styles from './upload-asset.module.css';
import progressStyles from './upload-progress.module.css';
import UploadRegistration from './UploadRegistration';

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

function Steps({ lang, at, detailed = false }: { lang: Lang; at: number; detailed?: boolean }) {
  const names = [t(lang, 'Thông tin', 'Details'), t(lang, 'Tải lên', 'Upload'), t(lang, 'Kiểm định', 'Verification'), t(lang, 'Đăng ký on-chain', 'On-chain')];
  const notes = [t(lang, 'Mô tả & phân loại', 'Describe & categorize'), t(lang, 'Đóng gói & tải lên', 'Bundle & upload'), t(lang, 'Quét & kiểm tra AI', 'Scan & AI checks'), t(lang, 'Ghi quyền sở hữu', 'Record ownership')];
  return <ol className={detailed ? progressStyles.steps : styles.steps} aria-label={t(lang, 'Các bước', 'Steps')}>
    {names.map((n, i) => <li key={n} aria-current={i === at ? 'step' : undefined} data-done={i < at}>
      <span className={styles.stepNumber}>{detailed ? i < at ? <Check size={18} /> : i === at ? <ShieldCheck size={18} /> : <Check size={16} /> : i + 1}</span>
      <strong>{detailed && <b>{String(i + 1).padStart(2, '0')}</b>}{n}{detailed && <small>{notes[i]}</small>}</strong>
    </li>)}
  </ol>;
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className={styles.section} aria-label={title} data-section={n}>
      <h2 className={`flex items-center gap-3 text-base font-bold ${heading}`}>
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
            {o.icon && <span className={styles.tileIcon}><o.icon className="w-6 h-6" strokeWidth={1.75} /></span>}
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
export function UploadProgress({ lang, assetId, bundle, onBack, onOpenAsset, onReset }: {
  lang: Lang; assetId: string; bundle?: { name: string; size: number; hash?: string };
  onBack: () => void; onOpenAsset?: (id: string) => void; onReset: () => void;
}) {
  const q = useAsset(assetId);
  const a = q.data?.asset;
  const now = useNow(1000);
  const waited = isFull(a) ? Math.max(0, now - new Date(a.updated_at).getTime()) : 0;
  if (q.error) return <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />;
  if (!isFull(a)) return <Shimmer className="h-72 rounded-[1.25rem]" />;
  const asset: Asset = a;
  const live = ['PENDING', 'DETECTING', 'REGISTERING'].includes(asset.status);
  const verified = ['PASSED', 'REGISTERING', 'REGISTERED'].includes(asset.status);
  const registered = asset.status === 'REGISTERED';
  const blocked = FAILED.includes(asset.status) || asset.status === 'HOLD';
  const scanning = ['PENDING', 'DETECTING'].includes(asset.status);
  const checks = [
    [t(lang, 'Kiểm tra tính toàn vẹn', 'File integrity check'), t(lang, 'Xác minh mã băm SHA-256', 'Verify SHA-256 checksum')],
    [t(lang, 'Quét mã độc & bảo mật', 'Malware & security scan'), t(lang, 'Quét mã độc và cấu trúc gói', 'Scan for threats and unsafe archive paths')],
    [t(lang, 'Phân tích nội dung AI', 'AI content analysis'), t(lang, 'Kiểm tra cấu trúc và tính nguyên bản', 'Analyze structure and originality')],
    [t(lang, 'Kiểm định nội dung', 'Content verification'), t(lang, 'Chờ kết quả kiểm định từ hệ thống', 'Await the verification result')],
  ];

  return (
    <div className={`${styles.page} ${progressStyles.page}`}>
      <div className={styles.header}>
        <PageHeader back={<BackLink onClick={onBack}>{t(lang, 'Quay lại marketplace', 'Back to marketplace')}</BackLink>}
          title={t(lang, 'Đăng tải tài sản mới', 'Upload New Asset')}
          subtitle={t(lang, 'Đưa tài sản số của bạn lên Prova marketplace', 'Publish your digital asset to the Prova marketplace')} />
      </div>
      <Steps lang={lang} at={registered ? 4 : verified ? 3 : 2} detailed />
      {verified ? <UploadRegistration lang={lang} asset={asset} bundle={bundle} onSubmitted={() => q.refetch()} onOpenAsset={onOpenAsset} /> : <div className={progressStyles.columns}>
      <section className={progressStyles.panel} aria-label={t(lang, 'Kiểm định tài sản', 'Asset verification')}>
        <div className={progressStyles.panelTop}>
          <span className={progressStyles.stepBadge}>{t(lang, 'Bước 3', 'Step 3')}</span>
          <StatusBadge lang={lang} status={asset.status} />
        </div>
        <h2>{t(lang, 'Kiểm định tài sản của bạn', 'Verifying Your Asset')}</h2>
        <p className={progressStyles.subtitle}>{t(lang, 'Chúng tôi quét bảo mật và phân tích nội dung tệp bằng AI.', "We’re scanning your file for security issues and analyzing its content with AI.")}</p>
        <div className={progressStyles.scanOverview} data-scanning={scanning}>
          <div className={progressStyles.scanRing} data-scanning={scanning} data-complete={verified} data-blocked={blocked} role="status">
            <div>{verified ? <CheckCircle2 size={38} /> : blocked ? <Info size={38} /> : <Loader2 size={38} className="motion-safe:animate-spin" />}
              <strong>{verified ? t(lang, 'Đã xác minh', 'Verified') : blocked ? t(lang, 'Cần xem xét', 'Needs review') : t(lang, 'Đang quét', 'Scanning')}</strong>
              <small>{verified ? t(lang, 'Kiểm định hoàn tất', 'Checks completed') : t(lang, 'Phân tích & kiểm tra…', 'Scanning & analyzing…')}</small>
            </div>
          </div>
          <ol className={progressStyles.checks}>
            {checks.map(([title, body], i) => <li key={title} data-done={verified} aria-current={!verified && !blocked && i === 0 ? 'step' : undefined}>
              <span>{verified ? <Check size={16} /> : i === 0 && !blocked ? <Loader2 size={16} className="motion-safe:animate-spin" /> : null}</span>
              <div><strong>{title}</strong><p>{verified ? t(lang, 'Đã kiểm định', 'Verified') : body}</p></div>
            </li>)}
          </ol>
        </div>
        <div className={progressStyles.scanDetails}>
          <h3>{t(lang, 'Thông tin kiểm định', 'Scanning details')}</h3>
          <dl>
            <div><dt><FileArchive size={14} />{t(lang, 'Tên tệp', 'File name')}</dt><dd>{bundle?.name ?? asset.title}</dd></div>
            <div><dt><Box size={14} />{t(lang, 'Dung lượng', 'File size')}</dt><dd>{formatBytes(bundle?.size ?? asset.size_bytes)}</dd></div>
            <div><dt><FileArchive size={14} />{t(lang, 'Loại tệp', 'File type')}</dt><dd>ZIP Archive</dd></div>
            <div><dt><ShieldCheck size={14} />Checksum (SHA-256)</dt><dd className={progressStyles.hash} title={asset.content_hash || bundle?.hash}>{asset.content_hash || bundle?.hash || t(lang, 'Đang chờ xác minh', 'Awaiting verification')}</dd></div>
          </dl>
        </div>
        {live && (
          <div className={progressStyles.elapsed} aria-live="off"><Clock size={15} />{t(lang, 'Thời gian ở trạng thái hiện tại', 'Time in current status')}<time>{formatElapsed(waited)}</time></div>
        )}
        {['PENDING', 'DETECTING'].includes(asset.status) && waited > SLOW_AFTER_MS && (
          <p className={progressStyles.notice}>{t(lang, 'Kiểm định lâu hơn bình thường. Hệ thống sẽ tự thử lại; bạn có thể theo dõi trong Tài sản của tôi.', 'Verification is taking longer than usual. The system retries automatically; follow it in My assets.')}</p>
        )}
        {asset.status === 'HOLD' && <ReasonCard lang={lang} asset={asset} onOpenAsset={onOpenAsset} />}
        {FAILED.includes(asset.status) && <div className="space-y-3">
          <ReasonCard lang={lang} asset={asset} onOpenAsset={onOpenAsset} />
          <Button variant="secondary" onClick={onReset}>{t(lang, 'Tải tài sản khác', 'Upload another asset')}</Button>
        </div>}
      </section>
      <section className={progressStyles.panel} aria-label={t(lang, 'Đăng ký blockchain', 'Blockchain registration')}>
        <div className={progressStyles.panelTop}>
          <span className={progressStyles.stepBadge}>{t(lang, 'Bước 4', 'Step 4')}</span>
          <span className={progressStyles.chainStatus} data-ready={verified}>{registered ? t(lang, 'Hoàn tất', 'Complete') : asset.status === 'REGISTERING' ? t(lang, 'Chờ xác nhận', 'Confirming') : verified ? t(lang, 'Sẵn sàng ký', 'Ready to sign') : t(lang, 'Đang chờ', 'Waiting')}</span>
        </div>
        <h2>{t(lang, 'Đăng ký trên Blockchain', 'Registering on Blockchain')}</h2>
        <p className={progressStyles.subtitle}>{t(lang, 'Sau khi kiểm định, ký bằng ví để ghi nhận quyền sở hữu on-chain.', 'After verification, sign with your wallet to register asset ownership on-chain.')}</p>
        <div className={progressStyles.chainArt} aria-hidden="true">
          <div className={progressStyles.document}><span /><FileLock2 size={56} strokeWidth={1.4} /><span /></div>
          <div className={progressStyles.chainConnector}><span /><ArrowRight size={18} /></div>
          <div className={progressStyles.chainNode}><Link2 size={48} strokeWidth={2} /></div>
        </div>
        <ol className={progressStyles.chainSteps}>
          {[t(lang, 'Chuẩn bị dữ liệu', 'Prepare asset data'), t(lang, 'Tạo bản ghi on-chain', 'Create on-chain record'), t(lang, 'Xác nhận giao dịch', 'Confirm transaction')].map((title, i) => {
            const done = i === 0 || registered || (i === 1 && asset.status === 'REGISTERING');
            return <li key={title} data-done={done} aria-current={!registered && (asset.status === 'REGISTERING' ? i === 2 : i === 1) ? 'step' : undefined}>
              <span>{done ? <Check size={16} /> : null}</span><strong>{title}</strong>
              <small>{i === 0 ? t(lang, 'Metadata sẵn sàng', 'Metadata ready') : i === 1 ? registered || asset.status === 'REGISTERING' ? t(lang, 'Đã gửi giao dịch', 'Transaction submitted') : t(lang, 'Chờ kiểm định & chữ ký', 'Awaiting verification & signature') : registered ? t(lang, 'Đã xác nhận', 'Confirmed') : t(lang, 'Chờ xác nhận trên mạng', 'Awaiting network confirmation')}</small>
            </li>;
          })}
        </ol>
        <div className={progressStyles.registrationNote}><Info size={24} /><div>
          <strong>{t(lang, 'Quyền sở hữu được đăng ký bằng ví của bạn', 'Register ownership with your wallet')}</strong>
          <p>{t(lang, 'Khi kiểm định thành công, bạn xác nhận giao dịch trên Avalanche Fuji. Nền tảng không giữ khoá riêng của bạn.', 'Once verification is complete, confirm the transaction on Avalanche Fuji. The platform never holds your private keys.')}</p>
        </div></div>
      </section>
      </div>}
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
  const fileInput = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [phase, setPhase] = useState<'form' | 'hashing' | 'uploading'>('form');
  const [progress, setProgress] = useState(0);
  const [assetId, setAssetId] = useState<string>();
  const [uploadedHash, setUploadedHash] = useState<string>();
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
      <UploadProgress lang={lang} assetId={assetId} bundle={file ? { name: file.name, size: file.size, hash: uploadedHash } : undefined}
        onBack={onNavigateToMarketplace} onOpenAsset={onOpenAsset} onReset={() => { setAssetId(undefined); setFile(null); setPhase('form'); }} />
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
      setUploadedHash(sha256);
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
          kicker={parentAssetId ? t(lang, 'Phiên bản mới', 'New version') : undefined}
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
              <Field className={styles.titleField} label={<>{t(lang, 'Tiêu đề', 'Title')} <span className="text-rose-500">*</span></>}>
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
                  options={TYPES.map((ty, i) => ({ value: ty, title: assetTypeLabel(lang, ty), icon: assetTypeIcon(ty), body: [t(lang, 'Toàn bộ mã nguồn và tệp dự án', 'Full source code and project files'), t(lang, 'Giao diện website sẵn dùng', 'Ready-to-use website template'), t(lang, 'Mã nguồn ứng dụng di động', 'Mobile application source code'), t(lang, 'Luồng tự động và cấu hình', 'Automation flow and configuration')][i] }))}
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
              <p className={styles.sectionIntro}>{t(lang, 'Tải dự án dưới dạng một tệp .zip, bao gồm mã nguồn, tài liệu và tài nguyên.', 'Upload your project files as a single .zip archive. Make sure to include source code, documentation and assets.')}</p>
              <label
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) setFile(f);
                }}
                className={styles.dropzone}
                data-dragging={drag}
              >
                <UploadCloud className="w-6 h-6" strokeWidth={1.75} />
                <span>{t(lang, 'Kéo thả file .zip hoặc bấm để chọn · tối đa 500 MB', 'Drop your .zip here or click to browse · up to 500 MB')}</span>
                <span>{t(lang, 'Chỉ chấp nhận tệp .zip.', 'Only .zip files are accepted.')}</span>
                <input ref={fileInput} type="file" aria-label={t(lang, 'Gói mã nguồn ZIP', 'ZIP source bundle')} accept=".zip,application/zip" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
              {file && <div className={styles.fileRow}>
                <FileArchive className="w-5 h-5 text-brand-cobalt" />
                <span className={styles.fileName}>{file.name}</span>
                <span>{formatBytes(file.size)}</span>
                <button type="button" className={styles.removeFile} aria-label={t(lang, 'Xoá file đã chọn', 'Remove selected file')} onClick={() => { setFile(null); if (fileInput.current) fileInput.current.value = ''; }}><X className="w-4 h-4" /></button>
              </div>}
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
              <p className={styles.sectionIntro}>{t(lang, 'Chọn cách người mua có thể sử dụng tài sản của bạn.', 'Choose how buyers can use your asset.')}</p>
              <div>
                <Tiles
                  name="license"
                  cols="grid-cols-1"
                  value={form.license}
                  onChange={(v) => setForm({ ...form, license: v })}
                  options={LICENSES.map((l, i) => ({ value: l, title: licenseText(lang, l), body: licenseDetail(lang, l), icon: [UserRound, Building2, Box][i] }))}
                />
              </div>
              </Section>
              <Section n={3} title={t(lang, 'Thiết lập giá bán', 'Sale price')}>
              <p className={styles.sectionIntro}>{t(lang, 'Đặt giá bằng Việt Nam Đồng (VND) và AVAX.', 'Set your price in Vietnamese Dong (VND) and AVAX.')}</p>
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
            <div className={styles.afterUpload}>
              <p className={`text-sm font-bold ${heading}`}>{t(lang, 'Sau khi bạn tải lên', 'After you upload')}</p>
              <p className={styles.sectionIntro}>{t(lang, 'Tài sản sẽ trải qua các bước tự động để đảm bảo an toàn và chất lượng.', 'Your asset will go through a series of automated processes to ensure safety and quality.')}</p>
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
                <Info className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                {t(lang, 'Người mua chỉ có thể xem cây thư mục và README trước khi mua. Mã nguồn của bạn được mã hoá và bảo mật.', 'Buyers can only preview the folder tree and README file until purchase. Your source code remains encrypted and secure.')}
              </p>

            {!!error && <ErrorBox lang={lang} error={error} />}
            <Button type="submit" size="lg" loading={busy} className="w-full">
              {t(lang, 'Tải lên & kiểm định', 'Upload & verify')} <ArrowRight className="w-4 h-4" strokeWidth={2} />
            </Button>
            </div>
          </aside>
        </div>
      </form>
    </WalletGate>
  );
}
