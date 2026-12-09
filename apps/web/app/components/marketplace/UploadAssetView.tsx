'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Clock, Box, FileArchive, FileLock2, History, Info, Link2, Loader2, Lock, RotateCcw, ShieldCheck, Sparkles, Store, Trash2, UploadCloud, X } from 'lucide-react';

import { ApiError, api, request } from '@/lib/api';
import { DraftBundle, assetDraftKey, clearAssetDraft, loadAssetDraft, sameBundle, saveAssetDraft } from '@/lib/assetDraft';
import {
  Asset, AssetType, UploadPlan, isFull, isZipFile, sha256Hex, uploadParts, useAsset, useAssetMutations, useCategories,
} from '@/lib/assets';
import { parseAssetAiOutput, type AssetAiOutput } from '@/lib/assetAi';
import { loadRun, useBillingMe, usePlans } from '@/lib/billing';
import { listBundle } from '@/lib/bundleHash';
import { formatBytes } from '@/lib/format';
import {
  blankDrafts, cheapestTier, draftError, draftsFromAsset, draftsToInput, sanitizeDrafts, type LicenseDrafts,
} from '@/lib/licenses';
import { canSell, selectRole, useSession } from '@/lib/session';
import type { AssistInput } from '@/lib/assist';
import { detectPreviewRows, type PreviewRow } from '@/lib/previewDetect';

import { AIDescriptionField, CategoryCombobox, MAX_TAGS, TagCombobox, normalizeTag } from './AssetAssist';

import {
  BackLink, Button, EmptyState, ErrorBox, Field, Lang, PageHeader, ReasonCard, Shimmer, StatusBadge, WalletGate,
  assetTypeIcon, assetTypeLabel, card, heading, input, listingSteps, t,
} from './ui';
import styles from './upload-asset.module.css';
import progressStyles from './upload-progress.module.css';
import UploadRegistration from './UploadRegistration';
import VerificationReport from './VerificationReport';
import { LicensesEditor } from './LicensesEditor';
import { DIALOG_BTN, Dialog } from '../project-ui';
import { AssetImagesManager, ImagePicker } from './AssetImages';
import { UploadPreviewChoice, type UploadPreviewValue } from './UploadPreviewChoice';
import { UploadPreviewStatus, useAutoPreviews } from './UploadPreviewStatus';
import AssetImportPanel from './AssetImportPanel';
import AssetAiSuggestions from './AssetAiSuggestions';

interface UploadAssetViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  /** Set when publishing a new version of one of the seller's own assets. */
  parentAssetId?: string;
  /** An asset draft an MCP app made from a Prova AI result, without a file (ADR-060). */
  draftAssetId?: string;
  onNavigateToMarketplace: () => void;
  onOpenAsset?: (assetId: string) => void;
  /** Opens the asset's edit page (its preview section); falls back to onOpenAsset. */
  onEditAsset?: (assetId: string) => void;
}

const TYPES: AssetType[] = ['source_code', 'template_web', 'mobile_app', 'workflow'];
const MAX_BYTES = 500 << 20;
const FAILED = ['REJECTED', 'UPLOAD_FAILED', 'FAILED', 'ABANDONED'];

interface Form {
  title: string;
  description: string;
  category: string;
  asset_type: AssetType;
  tags: string[];
  /** Typed category that isn't in the server list: saved as "other" + a tag. */
  customCategory: string;
  /** ADR-050: every tier starts off; the seller turns on what to sell, each with its price. */
  licenses: LicenseDrafts;
  /** The seller's rights warranty (ADR-050 D7.2), sent as rights_warranty. */
  warranty: boolean;
}

/** Tags actually sent: the chosen ones plus a custom category name, max 10. */
function finalTags(f: Pick<Form, 'tags' | 'customCategory'>): string[] {
  const extra = f.customCategory ? normalizeTag(f.customCategory) : '';
  const all = extra && !f.tags.includes(extra) ? [...f.tags, extra] : f.tags;
  return all.slice(0, MAX_TAGS);
}

const BLANK: Form = {
  title: '', description: '', category: '', asset_type: 'source_code', tags: [], customCategory: '',
  licenses: blankDrafts(), warranty: false,
};
/** How long "Tải lên thành công" stays on the bundle before the checks open. */
const SUCCESS_HOLD_MS = 1200;
/** Shortest time a picked file shows as loading, so even a tiny file reads as a step. */
const PREP_MIN_MS = 600;
/** Draft state of an empty form with nothing uploaded: nothing worth keeping. */
const BLANK_JSON = JSON.stringify([BLANK, null, null, null]);

/** `needFile` is false when only the metadata of an uploaded asset is being edited. */
function validate(lang: Lang, f: Form, file: File | null, needFile = true): string | null {
  const title = f.title.trim();
  if (title.length < 5 || title.length > 120) return t(lang, 'Tiêu đề cần 5–120 ký tự.', 'Title must be 5–120 characters.');
  if (f.description.length > 5000) return t(lang, 'Mô tả tối đa 5000 ký tự.', 'Description is at most 5000 characters.');
  if (!f.category) return t(lang, 'Hãy chọn danh mục.', 'Choose a category.');
  const licenseError = draftError(lang, f.licenses);
  if (licenseError) return licenseError;
  if (!f.warranty) return t(lang, 'Hãy xác nhận cam kết về quyền cấp phép tài sản.', 'Confirm you may license this asset.');
  const tags = finalTags(f);
  if (tags.length > MAX_TAGS || tags.some((x) => !x || x.length > 32)) return t(lang, 'Tối đa 10 tag, mỗi tag ≤ 32 ký tự.', 'Up to 10 tags, 32 characters each.');
  if (!needFile) return null;
  if (!file) return t(lang, 'Hãy chọn file .zip.', 'Choose a .zip file.');
  if (!file.name.toLowerCase().endsWith('.zip')) return t(lang, 'Chỉ nhận file .zip.', 'Only .zip files are accepted.');
  if (file.size === 0 || file.size > MAX_BYTES) return t(lang, 'File phải nhỏ hơn 500 MB.', 'File must be under 500 MB.');
  return null;
}

/** Steps an asset has completed: details + upload (2), + verification (3), + on-chain (4). */
const stepsDone = (status: string) =>
  status === 'REGISTERED' ? 4 : ['PASSED', 'REGISTERING'].includes(status) ? 3 : 2;

/**
 * `at` is the step on screen, `done` how many are completed. With `onPick`, any
 * completed or reached step other than the current one can be clicked (like the
 * post-job wizard): looking back never re-runs anything.
 */
function Steps({ lang, at, done = at, detailed = false, onPick, tour }: { lang: Lang; at: number; done?: number; detailed?: boolean; onPick?: (step: number) => void; tour?: string }) {
  const names = [t(lang, 'Thông tin', 'Details'), t(lang, 'Tải lên', 'Upload'), t(lang, 'Kiểm định', 'Verification'), t(lang, 'Đăng ký on-chain', 'On-chain')];
  const notes = [t(lang, 'Mô tả & phân loại', 'Describe & categorize'), t(lang, 'Đóng gói & tải lên', 'Bundle & upload'), t(lang, 'Quét & đối chiếu mã', 'Scan & code comparison'), t(lang, 'Ghi quyền sở hữu', 'Record ownership')];
  return <ol data-tour={tour} className={detailed ? progressStyles.steps : styles.steps} aria-label={t(lang, 'Các bước', 'Steps')}>
    {names.map((n, i) => <li key={n} aria-current={i === at ? 'step' : undefined} data-done={i < done}>
      <span className={styles.stepNumber}>{detailed ? i < done && i !== at ? <Check size={18} /> : i === at ? <ShieldCheck size={18} /> : <Check size={16} /> : i + 1}</span>
      <strong>{detailed && <b>{String(i + 1).padStart(2, '0')}</b>}{n}{detailed && <small>{notes[i]}</small>}</strong>
      {onPick && i !== at && i <= done && (
        <button type="button" className={styles.stepLink} onClick={() => onPick(i)} aria-label={`${t(lang, 'Xem bước', 'Go to step')} ${i + 1}: ${n}`} />
      )}
    </li>)}
  </ol>;
}

function Section({ n, title, tour, children }: { n: number; title: string; tour?: string; children: React.ReactNode }) {
  return (
    <section className={styles.section} aria-label={title} data-section={n} data-tour={tour}>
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
        {listingSteps(lang).map((c) => (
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

/**
 * The picked bundle as one card, in its own section. On step 1 it loads when
 * picked (real read progress, zip check, hash) and turns green "Sẵn sàng tải lên";
 * on upload the bar fills again (indeterminate while the server assembles the
 * parts), then "Tải lên thành công" holds a moment before the checks open.
 */
function BundleUpload({ lang, file, phase, progress, onCancel }: {
  lang: Lang; file: File; phase: 'reading' | 'ready' | 'hashing' | 'uploading' | 'done'; progress: number;
  /** Removes the picked file (step 1) or aborts the upload. */
  onCancel: () => void;
}) {
  const green = phase === 'ready' || phase === 'done';
  const finishing = phase === 'uploading' && progress >= 1;
  // Over 100 MB the file isn't read in the browser (no hash), so there is no read progress to show.
  const indeterminate = phase === 'hashing' || finishing || (phase === 'reading' && file.size > 100 << 20);
  const pct = Math.round(progress * 100);
  const status = {
    reading: t(lang, 'Đang đọc & kiểm tra file…', 'Reading & checking the file…'),
    ready: t(lang, 'Sẵn sàng tải lên', 'Ready to upload'),
    hashing: t(lang, 'Đang chuẩn bị gói…', 'Preparing the bundle…'),
    uploading: finishing ? t(lang, 'Đang hoàn tất & gửi kiểm định…', 'Finishing & sending for checks…') : t(lang, 'Đang tải lên (mã hoá TLS)…', 'Uploading over TLS…'),
    done: t(lang, 'Tải lên thành công', 'Upload complete'),
  }[phase];
  const note = phase === 'ready' ? t(lang, 'Đúng định dạng .zip', 'Valid .zip archive') : phase === 'done' ? t(lang, 'Đang mở bước kiểm định…', 'Opening verification…') : null;
  const local = phase === 'reading' || phase === 'ready';
  return (
    <div className={styles.bundleCard} data-state={green ? 'done' : 'busy'} role="status" aria-live="polite">
      <span className={styles.bundleIcon}>{green ? <Check size={20} strokeWidth={2.5} /> : <FileArchive size={20} />}</span>
      <div className={styles.bundleMeta}>
        <span className={styles.fileName}>{file.name}</span>
        <span>{formatBytes(file.size)}</span>
      </div>
      {phase !== 'done' && (local
        ? <button type="button" className={styles.bundleAction} aria-label={t(lang, 'Xoá file đã chọn', 'Remove selected file')} onClick={onCancel}><X className="w-3.5 h-3.5" />{t(lang, 'Xoá file', 'Remove')}</button>
        : <button type="button" className={styles.bundleAction} onClick={onCancel}><X className="w-3.5 h-3.5" />{t(lang, 'Huỷ tải lên', 'Cancel upload')}</button>)}
      <p className={styles.bundleStatus}>
        <strong>{status}</strong>
        {note ? <span>{note}</span> : !indeterminate && <span className="tabular-nums">{pct}%</span>}
      </p>
      <div className={styles.bundleBar} data-indeterminate={indeterminate} role="progressbar"
        aria-label={local ? t(lang, 'Tiến độ đọc file', 'File read progress') : t(lang, 'Tiến độ tải lên', 'Upload progress')}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={indeterminate ? undefined : green ? 100 : pct}>
        <span style={{ width: `${green ? 100 : indeterminate ? 35 : pct}%` }} />
      </div>
    </div>
  );
}

/**
 * Steps 3–4: watch the pipeline, then register on-chain and list. Only polls
 * GET /assets/:id, so coming back here never re-runs the scan.
 */
export function UploadProgress({ lang, assetId, bundle, onBack, onOpenAsset, onReset, view, onStep, previousName, onRestore, queuedImages, previewStatus }: {
  lang: Lang; assetId: string; bundle?: { name: string; size: number; hash?: string };
  onBack: () => void; onOpenAsset?: (id: string) => void;
  /** Failed checks: back to the form, keeping what was typed, to upload a fixed bundle. */
  onReset: () => void;
  /** 2 = keep showing the (finished) verification step; otherwise it follows the asset. */
  view?: number;
  /** Stepper click: 0–1 back to the form, 2–3 between verification and on-chain. */
  onStep?: (step: number) => void;
  /** This asset replaces another one (kept until this passes): its bundle name, and going back to it. */
  previousName?: string;
  onRestore?: () => void;
  /** Preview images picked in step 1, uploaded now that the asset exists. */
  queuedImages?: File[];
  /** Watermarked previews chosen in step 1: built and published on their own (UploadPreviewStatus). */
  previewStatus?: React.ReactNode;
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
  const showChecks = !verified || view === 2;
  const checks = [
    [t(lang, 'Mã băm và cấu trúc gói', 'Hash and archive structure'), t(lang, 'Tính SHA-256, kiểm giới hạn và đường dẫn trong .zip', 'Compute SHA-256, check .zip limits and paths')],
    [t(lang, 'Quét mã độc', 'Malware scan'), t(lang, 'ClamAV quét cả gói', 'ClamAV scans the whole bundle')],
    [t(lang, 'Trùng cả gói', 'Duplicate bundle'), t(lang, 'So mã băm với các tài sản khác trên Prova', 'Compare the hash with other Prova assets')],
    [t(lang, 'Đối chiếu mã nguồn', 'Code comparison'), t(lang, 'So với kho tham chiếu, chỉ ngôn ngữ được hỗ trợ', 'Compare with the reference, supported languages only')],
  ];

  return (
    <div className={`${styles.page} ${progressStyles.page}`}>
      <div className={styles.header}>
        <PageHeader back={<BackLink onClick={onBack}>{t(lang, 'Quay lại marketplace', 'Back to marketplace')}</BackLink>}
          title={t(lang, 'Đăng tải tài sản mới', 'Upload New Asset')}
          subtitle={t(lang, 'Đưa tài sản số của bạn lên Prova marketplace', 'Publish your digital asset to the Prova marketplace')} />
      </div>
      <Steps lang={lang} at={showChecks ? 2 : registered ? 4 : verified ? 3 : 2} done={stepsDone(asset.status)} detailed onPick={onStep} />
      {verified && !showChecks ? <UploadRegistration lang={lang} asset={asset} bundle={bundle} onSubmitted={() => q.refetch()} onOpenAsset={onOpenAsset} /> : <div className={progressStyles.columns}>
      <section className={progressStyles.panel} aria-label={t(lang, 'Kiểm định tài sản', 'Asset verification')}>
        <div className={progressStyles.panelTop}>
          <span className={progressStyles.stepBadge}>{t(lang, 'Bước 3', 'Step 3')}</span>
          <StatusBadge lang={lang} status={asset.status} />
        </div>
        <h2>{t(lang, 'Xử lý tài sản của bạn', 'Processing Your Asset')}</h2>
        <p className={progressStyles.subtitle}>{t(lang, 'Gói được quét mã độc và đối chiếu mã. Báo cáo sau đó ghi rõ phần nào đã kiểm, phần nào chưa.', 'The bundle is scanned for malware and its code is compared. The report then says what was checked and what was not.')}</p>
        <div className={progressStyles.scanOverview} data-scanning={scanning}>
          <div className={progressStyles.scanRing} data-scanning={scanning} data-complete={verified} data-blocked={blocked} role="status">
            <div>{verified ? <CheckCircle2 size={38} /> : blocked ? <Info size={38} /> : <Loader2 size={38} className="motion-safe:animate-spin" />}
              <strong>{verified ? t(lang, 'Đã xử lý xong', 'Processed') : blocked ? t(lang, 'Cần xem xét', 'Needs review') : t(lang, 'Đang quét', 'Scanning')}</strong>
              <small>{verified ? t(lang, 'Xem kết quả bên dưới', 'See the results below') : t(lang, 'Quét & đối chiếu…', 'Scanning & comparing…')}</small>
            </div>
          </div>
          <ol className={progressStyles.checks}>
            {checks.map(([title, body], i) => <li key={title} aria-current={!verified && !blocked && i === 0 ? 'step' : undefined}>
              <span>{!verified && i === 0 && !blocked ? <Loader2 size={16} className="motion-safe:animate-spin" /> : null}</span>
              <div><strong>{title}</strong><p>{body}</p></div>
            </li>)}
          </ol>
        </div>
        {verified && <VerificationReport lang={lang} assetId={asset.id} className="mt-4" />}
        <div className={progressStyles.scanDetails}>
          <h3>{t(lang, 'Thông tin gói', 'Bundle details')}</h3>
          <dl>
            <div><dt><FileArchive size={14} />{t(lang, 'Tên tệp', 'File name')}</dt><dd>{bundle?.name ?? asset.title}</dd></div>
            <div><dt><Box size={14} />{t(lang, 'Dung lượng', 'File size')}</dt><dd>{formatBytes(bundle?.size ?? asset.size_bytes)}</dd></div>
            <div><dt><FileArchive size={14} />{t(lang, 'Loại tệp', 'File type')}</dt><dd>ZIP Archive</dd></div>
            <div><dt><ShieldCheck size={14} />Checksum (SHA-256)</dt><dd className={progressStyles.hash} title={asset.content_hash || bundle?.hash}>{asset.content_hash || bundle?.hash || t(lang, 'Đang chờ xử lý', 'Waiting to be processed')}</dd></div>
          </dl>
        </div>
        {live && (
          <div className={progressStyles.elapsed} aria-live="off"><Clock size={15} />{t(lang, 'Thời gian ở trạng thái hiện tại', 'Time in current status')}<time>{formatElapsed(waited)}</time></div>
        )}
        {['PENDING', 'DETECTING'].includes(asset.status) && waited > SLOW_AFTER_MS && (
          <p className={progressStyles.notice}>{t(lang, 'Kiểm định lâu hơn bình thường. Hệ thống sẽ tự thử lại; bạn có thể theo dõi trong Tài sản của tôi.', 'Verification is taking longer than usual. The system retries automatically; follow it in My assets.')}</p>
        )}
        {previousName && scanning && <p className={progressStyles.notice}>
          {t(lang, `Gói trước (${previousName}) vẫn được giữ cho tới khi gói mới qua kiểm định.`, `The previous bundle (${previousName}) is kept until the new one passes.`)}
        </p>}
        {asset.status === 'HOLD' && <ReasonCard lang={lang} asset={asset} onOpenAsset={onOpenAsset} />}
        {FAILED.includes(asset.status) && <div className="space-y-3">
          <ReasonCard lang={lang} asset={asset} onOpenAsset={onOpenAsset} />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onReset}>{t(lang, 'Sửa & tải lại', 'Edit & re-upload')}</Button>
            {previousName && onRestore && <Button variant="ghost" onClick={onRestore}>
              <RotateCcw className="w-4 h-4" />{t(lang, 'Dùng lại gói trước', 'Use the previous bundle')} ({previousName})
            </Button>}
          </div>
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
        {verified && onStep && <Button className="mt-4 w-full" onClick={() => onStep(3)}>
          {registered ? t(lang, 'Xem bước on-chain', 'View on-chain step') : t(lang, 'Tiếp tục đăng ký on-chain', 'Continue to on-chain registration')} <ArrowRight className="w-4 h-4" strokeWidth={2} />
        </Button>}
      </section>
      </div>}
      <section className={progressStyles.panel} aria-label={t(lang, 'Ảnh xem trước', 'Preview images')}>
        <h2>{t(lang, 'Ảnh xem trước', 'Preview images')}</h2>
        <p className={progressStyles.subtitle}>{t(lang, 'Trong lúc chờ kiểm định, thêm ảnh xem trước để người mua thấy sản phẩm của bạn.', 'While the checks run, add preview images so buyers can see your product.')}</p>
        <AssetImagesManager lang={lang} asset={asset} queued={queuedImages} />
      </section>
      {previewStatus}
    </div>
  );
}

export default function UploadAssetView(props: UploadAssetViewProps) {
  const session = useSession();
  if (!session) return <EmptyState icon={Lock} title={t(props.lang, 'Hãy đăng nhập để đăng bán tài sản', 'Sign in to sell assets')} />;
  if (!canSell(session)) return <BecomeSeller lang={props.lang} keepBuying={session.roles.includes('CLIENT')} />;
  const draftKey = assetDraftKey(session.accountId, props.parentAssetId);
  return <UploadWizard key={draftKey} {...props} draftKey={draftKey} />;
}

/** The "draft restored" notice hides itself after this long. */
const RESTORED_NOTICE_MS = 10_000;

function UploadWizard({ lang, parentAssetId, draftAssetId, onNavigateToMarketplace, onOpenAsset, onEditAsset, draftKey }: UploadAssetViewProps & { draftKey: string }) {
  const categories = useCategories();
  const parent = useAsset(parentAssetId);
  const aiDraft = useAsset(parentAssetId ? undefined : draftAssetId);
  const { create, completeUpload, remove, update } = useAssetMutations();
  // What the seller typed survives a reload (lib/assetDraft); an uploaded bundle
  // is reopened at its checks instead of being uploaded and scanned again.
  const [restored] = useState(() => {
    const d = loadAssetDraft(draftKey, BLANK);
    if (!d) return null;
    const f = d.form; // the loader only checks these are strings
    return { ...d, form: { ...f, asset_type: TYPES.includes(f.asset_type) ? f.asset_type : BLANK.asset_type, licenses: sanitizeDrafts(f.licenses) } };
  });
  const [showRestored, setShowRestored] = useState(!!restored && !restored.assetId);
  useEffect(() => {
    if (!showRestored) return;
    const id = setTimeout(() => setShowRestored(false), RESTORED_NOTICE_MS);
    return () => clearTimeout(id);
  }, [showRestored]);
  const [form, setForm] = useState<Form>(restored?.form ?? BLANK);
  const [file, setFile] = useState<File | null>(null);
  /** The picked file being read and checked in the browser (real read progress, then its SHA-256). */
  const [prep, setPrep] = useState<{ progress: number; ready: boolean } | null>(null);
  /** Resolves to the picked file's SHA-256 (undefined over 100 MB); rejects when it isn't a zip. */
  const prepHash = useRef<Promise<string | undefined> | undefined>(undefined);
  const prepSeq = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [phase, setPhase] = useState<'form' | 'hashing' | 'uploading' | 'done' | 'saving'>('form');
  const [progress, setProgress] = useState(0);
  const [assetId, setAssetId] = useState<string | undefined>(restored?.assetId ?? undefined);
  /** Preview images picked before the asset exists; uploaded by the progress view (not kept across reloads). */
  const [images, setImages] = useState<File[]>([]);
  /** The .zip behind `assetId`, as this browser uploaded it. */
  const [bundle, setBundle] = useState<DraftBundle | null>(restored?.bundle ?? null);
  /** The asset a replacement is checked against: deleted once the new bundle passes, restorable if it fails. */
  const [previous, setPrevious] = useState<{ assetId: string; bundle: DraftBundle | null } | null>(restored?.previous ?? null);
  /** Step 1 reopened for an uploaded asset (details saved with PATCH; a new bundle replaces it). */
  const [reviewing, setReviewing] = useState(false);
  /** The form as it was when step 1 was reopened: tells "Tiếp tục" whether there is anything to save. */
  const [reviewBase, setReviewBase] = useState('');
  /** Step shown by UploadProgress when the seller clicked one (2 = finished verification). */
  const [progressView, setProgressView] = useState<number>();
  /** Reviewing: the seller removed the uploaded bundle and is picking another. */
  const [replacing, setReplacing] = useState(false);
  /** The "clear everything" dialog is open. */
  const [confirmReset, setConfirmReset] = useState(false);
  /** Watermarked previews asked for in this tab (spec 2026-12-05): not in the draft, a draft outlives the tab. */
  const [preview, setPreview] = useState<UploadPreviewValue>({ on: false, choices: [] });
  /** What the picked ZIP can be previewed as: undefined = no ZIP, 'unreadable' = its directory could not be read. */
  const [previewRows, setPreviewRows] = useState<PreviewRow[] | 'unreadable'>();
  const draftRef = useRef<string | undefined>(undefined);
  const abort = useRef<AbortController | undefined>(undefined);
  // AI fills the form from the bundle (spec 2026-12-07). A run confirmed before a reload reopens the panel.
  const accountId = useSession()?.accountId;
  const aiRun = `asset_draft_fill:${parentAssetId ?? draftAssetId ?? 'new'}`;
  const [aiOpen, setAiOpen] = useState(() => !!loadRun(accountId, aiRun));
  const [aiFile, setAiFile] = useState<File>();
  const [aiBusy, setAiBusy] = useState(false);
  const [aiReview, setAiReview] = useState<AssetAiOutput | null>(null);
  const [aiFilled, setAiFilled] = useState(false);
  const aiCost = usePlans().data?.ai_actions?.find((a) => a.code === 'asset_draft_fill')?.short_cost;
  const balance = useBillingMe().data?.wallet?.balance;

  // Same query (and cache) UploadProgress polls; read here for the ETag and to know when we're done.
  const tracked = useAsset(assetId);
  const uploaded = tracked.data?.asset;
  const listed = isFull(uploaded) && uploaded.sale_status === 'LISTED';
  const uploadedStatus = isFull(uploaded) ? uploaded.status : undefined;
  const verified = ['PASSED', 'REGISTERING', 'REGISTERED'].includes(uploadedStatus ?? '');
  /** On-chain already (or being registered): the asset can't be deleted, the bundle only changes through a new version. */
  const onChain = ['REGISTERING', 'REGISTERED'].includes(uploadedStatus ?? '');
  // Chosen previews start once the bundle passes and publish when built: the seller agreed when turning them on.
  const previewOutcomes = useAutoPreviews(assetId, uploadedStatus, preview.on ? preview.choices : []);
  const previewStatus = assetId && (preview.on || previewOutcomes?.length) // also after a reload resumed them
    ? <UploadPreviewStatus lang={lang} outcomes={previewOutcomes} onOpenEdit={() => (onEditAsset ?? onOpenAsset)?.(assetId)} />
    : undefined;
  // The asset behind a stored id is gone (deleted elsewhere): back to the form, keeping the input.
  if (assetId && tracked.error instanceof ApiError && tracked.error.status === 404) setAssetId(undefined);

  // The replacement passed its checks: the asset it replaces is no longer needed.
  const removeAsset = remove.mutate;
  useEffect(() => {
    if (!previous || !verified) return;
    // Settled either way: an asset already gone elsewhere needs no second try.
    removeAsset(previous.assetId, { onSettled: () => setPrevious(null) });
  }, [previous, verified, removeAsset]);

  const draftJson = JSON.stringify([form, assetId ?? null, assetId ? bundle : null, assetId ? previous : null]);
  const [mountJson] = useState(draftJson);
  useEffect(() => {
    if (listed || draftJson === BLANK_JSON) {
      clearAssetDraft(draftKey);
      return;
    }
    if (draftJson === mountJson) return; // nothing is written for an untouched form
    const timer = setTimeout(() => {
      const [f, id, b, prev] = JSON.parse(draftJson);
      saveAssetDraft(draftKey, { v: 1, savedAt: Date.now(), assetId: id, bundle: b, previous: prev, form: f });
    }, 400);
    return () => clearTimeout(timer);
  }, [draftKey, draftJson, mountJson, listed]);
  // New version: start from the parent's metadata (adjust-state-during-render, once per parent),
  // unless a restored draft already holds the seller's own edits.
  const p = parent.data?.asset;
  const [prefilled, setPrefilled] = useState<string | undefined>(restored ? parentAssetId : undefined);
  if (p && prefilled !== p.id) {
    setPrefilled(p.id);
    setForm((f) => ({
      ...f,
      title: p.title, description: p.description ?? '', category: p.category, asset_type: p.asset_type,
      licenses: draftsFromAsset(p), tags: p.tags,
    }));
  }

  // ADR-060: an asset draft an MCP app filled from a Prova AI result. Its details fill the form
  // once (unless a restored draft holds the seller's own edits); the bundle is uploaded into it.
  const ad = aiDraft.data?.asset;
  const openDraft = isFull(ad) && ad.status === 'DRAFT' ? ad : undefined;
  const [aiPrefilled, setAiPrefilled] = useState<string | undefined>(restored ? draftAssetId : undefined);
  if (openDraft && aiPrefilled !== openDraft.id) {
    setAiPrefilled(openDraft.id);
    setForm((f) => ({
      ...f,
      title: openDraft.title ?? '', description: openDraft.description ?? '', category: openDraft.category ?? '',
      asset_type: TYPES.includes(openDraft.asset_type) ? openDraft.asset_type : f.asset_type, tags: openDraft.tags ?? [],
    }));
  }

  useEffect(() => () => abort.current?.abort(), []);

  /**
   * A file was picked (or dropped): read it with real progress, check it is a zip
   * and hash it now, so the seller sees it load and "Tải lên" has nothing left to prepare.
   */
  function pickFile(f: File | null) {
    const seq = ++prepSeq.current;
    setFile(f);
    setError(null);
    if (!f) {
      setPrep(null);
      prepHash.current = undefined;
      if (fileInput.current) fileInput.current.value = '';
      return;
    }
    setPrep({ progress: 0, ready: false });
    const current = () => seq === prepSeq.current;
    Promise.resolve(f).then(listBundle).then((entries) => current() && setPreviewRows(detectPreviewRows(entries)), () => current() && setPreviewRows('unreadable'));
    const work = Promise.all([
      (async () => {
        if (!(await isZipFile(f))) throw new Error(t(lang, 'File này không phải tệp .zip hợp lệ.', 'This file is not a valid .zip archive.'));
        return sha256Hex(f, undefined, (x) => current() && setPrep({ progress: x, ready: false }));
      })(),
      new Promise((r) => setTimeout(r, PREP_MIN_MS)), // long enough to read as a step, even for a tiny file
    ]).then(([hash]) => hash);
    prepHash.current = work;
    work.then(
      () => current() && setPrep({ progress: 1, ready: true }),
      (err) => {
        if (!current()) return;
        pickFile(null);
        setError(err);
      },
    );
  }

  // Moving between steps only switches views: nothing is uploaded or scanned again.
  const toForm = () => { setError(null); setReviewBase(JSON.stringify(form)); setReviewing(true); };
  const toProgress = (step?: number) => { setError(null); pickFile(null); setReplacing(false); setReviewing(false); setProgressView(step); };

  /** The replacement failed (or the seller re-picked the old bundle): drop it and go back to the asset it replaced. */
  async function restorePrevious() {
    if (!previous || !assetId) return;
    setError(null);
    setPhase('saving');
    try {
      await remove.mutateAsync(assetId);
    } catch (err) {
      setError(err);
      setPhase('form');
      return;
    }
    setAssetId(previous.assetId);
    setBundle(previous.bundle);
    setPrevious(null);
    setPhase('form');
    toProgress(2);
  }

  /** "Xoá hết & nhập lại": empty form, no draft; uploaded assets not yet on-chain are deleted too. */
  async function resetAll() {
    setError(null);
    const doomed = [assetId && !onChain ? assetId : null, previous?.assetId ?? null].filter((x): x is string => !!x);
    if (doomed.length) {
      setPhase('saving');
      try {
        await Promise.all(doomed.map((id) => remove.mutateAsync(id)));
      } catch (err) {
        setError(err);
        setConfirmReset(false);
        return;
      } finally {
        setPhase('form');
      }
    }
    clearAssetDraft(draftKey);
    setForm(BLANK);
    pickFile(null);
    setAssetId(undefined);
    setBundle(null);
    setPrevious(null);
    setImages([]);
    setReviewing(false);
    setReplacing(false);
    setProgressView(undefined);
    setConfirmReset(false);
    setShowRestored(false);
    setPrefilled(undefined); // a new version starts from its parent again
  }

  // During an upload (and its success hold) the form stays on screen, even once assetId points at the new asset.
  if (assetId && !reviewing && (phase === 'form' || phase === 'saving')) {
    return (
      <UploadProgress lang={lang} assetId={assetId} bundle={bundle ?? undefined}
        onBack={onNavigateToMarketplace} onOpenAsset={onOpenAsset} view={progressView}
        onStep={(step) => (step <= 1 ? toForm() : setProgressView(step))}
        onReset={() => { toForm(); setReplacing(true); }}
        previousName={previous ? previous.bundle?.name ?? t(lang, 'gói trước', 'previous bundle') : undefined}
        onRestore={restorePrevious} queuedImages={images} previewStatus={previewStatus} />
    );
  }

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm({ ...form, [k]: e.target.value });
  const bundleLocked = reviewing && onChain;
  /** Anything worth clearing: typed input, a picked file or an uploaded asset. */
  const dirty = JSON.stringify(form) !== JSON.stringify(BLANK) || !!file || !!assetId;
  /** Dropzone shown: a new asset, or the seller chose to replace the uploaded bundle. */
  const picking = !reviewing || (replacing && !bundleLocked);
  const detailsChanged = reviewing && JSON.stringify(form) !== reviewBase;

  /** Reviewing an uploaded asset: save the edited details (if any), then show its checks again. */
  async function saveDetails() {
    const invalid = validate(lang, form, null, false);
    if (invalid) return showInvalid(invalid);
    if (!detailsChanged) return toProgress(2);
    const etag = tracked.data?.etag;
    if (!assetId || !etag) return;
    setError(null);
    setPhase('saving');
    try {
      await update.mutateAsync({
        id: assetId, etag,
        patch: {
          title: form.title.trim(), description: form.description.trim(), category: form.category, tags: finalTags(form),
          licenses: draftsToInput(form.licenses), rights_warranty: form.warranty,
        },
      });
      toProgress(2);
    } catch (err) {
      setError(err);
    } finally {
      setPhase('form');
    }
  }

  /** Licenses are the part people skip: bring them into view when they are the problem. */
  function showInvalid(message: string) {
    setError(new Error(message));
    if (draftError(lang, form.licenses) || !form.warranty) {
      document.querySelector('[data-section="2"]')?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (reviewing && replacing && !file) {
      return setError(new Error(t(lang, 'Hãy chọn gói .zip mới, hoặc bấm "Huỷ thay gói".', 'Choose the new .zip, or click "Cancel replacing".')));
    }
    if (reviewing && !file) return saveDetails();
    const invalid = validate(lang, form, file);
    if (invalid || !file) return showInvalid(invalid ?? '');
    setError(null);
    abort.current = new AbortController();
    let keep = previous;
    let replaced = false;
    try {
      setPhase('hashing');
      const sha256 = await (prepHash.current ?? sha256Hex(file));
      const picked: DraftBundle = { name: file.name, size: file.size, lastModified: file.lastModified, hash: sha256 };
      if (reviewing && assetId) {
        const failed = !!uploadedStatus && FAILED.includes(uploadedStatus);
        if (previous?.bundle && sameBundle(previous.bundle, picked)) {
          // The bundle this one replaced: go back to it instead of uploading it again.
          return await restorePrevious();
        }
        const same = !!bundle && sameBundle(bundle, picked);
        if (same && !failed) {
          // The bundle already checked: keep its result, nothing to upload or scan.
          setPhase('form');
          pickFile(null);
          setReplacing(false);
          return saveDetails();
        }
        if (same && isFull(uploaded) && uploaded.status_reason?.startsWith('MALWARE')) {
          throw new Error(t(lang, 'Gói này đã bị phát hiện mã độc. Hãy chọn gói khác.', 'Malware was found in this bundle. Choose another one.'));
        }
        // The new bundle is uploaded as a new asset. The current one stays as `previous` until the new
        // one passes (so a failed replacement can go back to it), unless it failed itself or another
        // asset already holds that place. A same-bundle retry deletes first: the server's duplicate
        // check would otherwise match the old copy.
        keep = previous ?? (failed || same ? null : { assetId, bundle });
        if (keep?.assetId !== assetId) await remove.mutateAsync(assetId);
        // While the new bundle uploads, the draft points at the asset being kept: a reload
        // mid-upload goes back to it (the half-uploaded one is swept as an abandoned draft).
        setAssetId(keep?.assetId);
        setBundle(keep?.bundle ?? null);
        setPrevious(null);
        setReviewing(false);
        replaced = true;
      }
      const meta = {
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        category: form.category,
        asset_type: form.asset_type,
        license: cheapestTier(form.licenses), // validate() ensured one is offered; PATCH below sets them all
        tags: finalTags(form),
        file_name: file.name,
        file_size: file.size,
        sha256,
      };
      // The MCP draft gets its upload; anything else is a new asset as before.
      const { asset, upload } = openDraft && !assetId
        ? await api<{ asset: Asset; upload: UploadPlan }>(`/assets/${openDraft.id}/upload-session`, { body: meta })
        : await create.mutateAsync({ ...meta, parent_asset_id: parentAssetId });
      draftRef.current = asset.id;
      // Licenses and prices are metadata (PATCH, needs the ETag); set them now so listing is one click later.
      const { headers } = await request(`/assets/${asset.id}`);
      await api(`/assets/${asset.id}`, {
        method: 'PATCH',
        headers: { 'If-Match': headers.get('ETag') ?? '' },
        body: { licenses: draftsToInput(form.licenses), rights_warranty: form.warranty },
      });
      setPhase('uploading');
      const parts = await uploadParts(file, upload, setProgress, abort.current.signal);
      await completeUpload.mutateAsync({ id: asset.id, parts });
      draftRef.current = undefined;
      // Switched now, not after the success hold below: a reload from here on must reopen the
      // checks, never re-upload (the form stays on screen while phase is 'done').
      saveAssetDraft(draftKey, { v: 1, savedAt: Date.now(), assetId: asset.id, bundle: picked, previous: keep, form });
      setAssetId(asset.id);
      setBundle(picked);
      setPrevious(keep);
      setShowRestored(false);
      // Let the seller see the bundle land before the view moves on to the checks.
      setPhase('done');
      await new Promise((r) => setTimeout(r, SUCCESS_HOLD_MS));
      pickFile(null);
      setReplacing(false);
      setPhase('form');
      setProgress(0);
      setProgressView(undefined);
    } catch (err) {
      setError(err);
      setPhase('form');
      // Leave no half-created draft behind (the sweep would abandon it after 24h anyway).
      if (draftRef.current) remove.mutate(draftRef.current);
      draftRef.current = undefined;
      // A replacement that never finished uploading: still on the asset it was replacing, file still picked.
      if (replaced && keep) {
        setReviewing(true);
        setReplacing(true);
      }
    }
  }

  const busy = phase !== 'form';
  /** What the bundle card shows: the upload when one runs, else the picked file loading / ready. */
  const cardPhase = phase === 'hashing' || phase === 'uploading' || phase === 'done' ? phase
    : prep ? (prep.ready ? 'ready' as const : 'reading' as const) : null;
  const cat = categories.data?.find((c) => c.slug === form.category);
  const assist: AssistInput = {
    lang, title: form.title, asset_type: form.asset_type, category: form.category,
    categoryName: form.customCategory || (cat ? (lang === 'VN' ? cat.name_vi : cat.name_en) : undefined),
    tags: finalTags(form), description: form.description,
    fileSize: file?.size, // license: set per tier by the license dialog
  };
  const after = [
    { title: t(lang, 'Quét & kiểm tra cấu trúc', 'Scan & structure check'), body: t(lang, 'ClamAV + chặn zip-bomb, đường dẫn độc hại.', 'ClamAV plus zip-bomb and path-traversal guards.') },
    { title: t(lang, 'Đối chiếu mã nguồn', 'Code comparison'), body: t(lang, 'So với kho tham chiếu, chỉ ngôn ngữ được hỗ trợ. Gói khớp nhiều sẽ được kiểm duyệt viên xem.', 'Compared with a reference, supported languages only. Close matches go to a human moderator.') },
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
            : t(lang, 'Biến sản phẩm của bạn thành giá trị. Gói được quét, mã hoá và phân phối trên Prova.', 'Turn your product into value. Scanned, encrypted and distributed on Prova.')}
        />
        </div>

        {/* Restored from this browser after a reload or a dropped connection */}
        {showRestored && restored && (
          <div role="status" className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 text-xs md:text-sm font-bold text-indigo-700 dark:text-indigo-300">
            <span className="flex items-center gap-2">
              <History className="w-4 h-4 shrink-0" aria-hidden />
              {t(lang, 'Đã khôi phục bản nháp lúc', 'Draft restored from')} {new Date(restored.savedAt).toLocaleTimeString(lang === 'VN' ? 'vi-VN' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}.{' '}
              {t(lang, 'Hãy chọn lại file .zip.', 'Pick your .zip file again.')}
            </span>
            <div className="flex items-center gap-1.5 self-end sm:self-auto">
              <button type="button" onClick={resetAll} className="px-3 py-1 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/40 cursor-pointer">
                {t(lang, 'Bắt đầu lại', 'Start over')}
              </button>
              <button type="button" onClick={() => setShowRestored(false)} aria-label={t(lang, 'Ẩn thông báo', 'Dismiss')} className="p-1 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/40 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <div className={styles.columns}>
          <div className={styles.main}>
          <Steps lang={lang} tour="upload-steps" at={phase === 'hashing' || phase === 'uploading' ? 1 : 0}
            done={reviewing && uploadedStatus ? stepsDone(uploadedStatus) : phase === 'hashing' || phase === 'uploading' ? 1 : 0}
            onPick={reviewing && !busy ? (step) => (step === 1
              ? document.querySelector('[data-section="4"]')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
              : toProgress(step)) : undefined} />
          {!reviewing && (
            <section className={styles.aiBar} data-tour="upload-ai-fill" aria-label={t(lang, 'AI điền giúp từ gói', 'AI fills it in from your bundle')}>
              <span className={styles.aiBarIcon}><Sparkles className="w-5 h-5" strokeWidth={1.75} aria-hidden /></span>
              <div className="min-w-0">
                <h2>{t(lang, 'Tải gói lên để AI điền giúp', 'Pick your bundle and let AI fill this in')}</h2>
                <p>{t(lang,
                  `AI đọc cây thư mục, README và file cấu hình rồi đề xuất tiêu đề, mô tả, danh mục, loại và tag.${aiCost ? ` ${aiCost} Credit mỗi lần, chỉ trừ khi bạn xác nhận.` : ''} Gói này cũng là gói bạn tải lên.`,
                  `The AI reads the file tree, README and config files, then suggests the title, description, category, type and tags.${aiCost ? ` ${aiCost} Credits a run, only after you confirm.` : ''} The same .zip becomes your bundle.`)}</p>
              </div>
              <label className={styles.aiPick} aria-disabled={busy || aiBusy}>
                <FileArchive className="w-4 h-4" aria-hidden />
                {file ? t(lang, 'Chọn gói khác', 'Choose another .zip') : t(lang, 'Chọn gói .zip', 'Choose a .zip')}
                <input type="file" accept=".zip,application/zip" className="sr-only" disabled={busy || aiBusy}
                  aria-label={t(lang, 'Chọn gói .zip cho AI đọc', 'Choose the .zip for the AI to read')}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    pickFile(f);
                    setAiFile(f);
                    setAiOpen(true);
                    setAiReview(null);
                    setAiFilled(false);
                  }} />
              </label>
              {aiFilled && <p className={styles.aiNote} role="status">{t(lang, 'Đã điền vào form. Kiểm tra lại từng mục trước khi tải lên.', 'Filled in. Check each field before you upload.')}</p>}
            </section>
          )}
          {aiOpen && !reviewing && (
            <AssetImportPanel key={aiFile ? `${aiFile.name}-${aiFile.lastModified}` : 'resume'} lang={lang} file={aiFile} resumeKey={aiRun}
              onBusy={setAiBusy}
              onClose={() => { setAiOpen(false); setAiFile(undefined); }}
              onResult={(raw) => {
                setAiBusy(false);
                setAiOpen(false);
                setAiFile(undefined);
                const out = parseAssetAiOutput(raw);
                if (out) setAiReview(out);
                else setError(new Error(t(lang, 'Không đọc được kết quả của AI. Hãy thử lại.', 'The AI result could not be read. Try again.')));
              }} />
          )}
          {aiReview && !reviewing && (
            <AssetAiSuggestions lang={lang} output={aiReview} categories={categories.data ?? []} form={form} balance={balance}
              onClose={() => setAiReview(null)}
              onApply={(patch) => { setForm((f) => ({ ...f, ...patch })); setAiReview(null); setAiFilled(true); }} />
          )}
          <fieldset disabled={busy} className={styles.mainFields}>
            <Section n={1} tour="upload-details" title={t(lang, 'Thông tin tài sản', 'Asset details')}>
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
                {/* The server doesn't let the type change after upload; a replacement bundle is a new asset. */}
                <fieldset disabled={reviewing && !file} className="min-w-0">
                <Tiles
                  name="asset_type"
                  cols="grid-cols-2 md:grid-cols-4"
                  value={form.asset_type}
                  onChange={(v) => setForm({ ...form, asset_type: v })}
                  options={TYPES.map((ty, i) => ({ value: ty, title: assetTypeLabel(lang, ty), icon: assetTypeIcon(ty), body: [t(lang, 'Toàn bộ mã nguồn và tệp dự án', 'Full source code and project files'), t(lang, 'Giao diện website sẵn dùng', 'Ready-to-use website template'), t(lang, 'Mã nguồn ứng dụng di động', 'Mobile application source code'), t(lang, 'Luồng tự động và cấu hình', 'Automation flow and configuration')][i] }))}
                />
                </fieldset>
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
          </fieldset>

            <Section n={4} tour="upload-bundle" title={t(lang, 'Gói mã nguồn', 'Source bundle')}>
              <div className={styles.bundleFields}>
              {reviewing && bundle && <div className={styles.fileRow} data-replacing={replacing}>
                {replacing ? <FileArchive className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                <span className={styles.fileName}>{bundle.name}</span>
                <span>{formatBytes(bundle.size)}</span>
                {!bundleLocked && (replacing
                  ? <button type="button" className={styles.bundleAction} disabled={busy} onClick={() => { setReplacing(false); pickFile(null); }}>{t(lang, 'Huỷ thay gói', 'Cancel replacing')}</button>
                  : <button type="button" className={styles.bundleAction} data-tone="danger" disabled={busy} onClick={() => { setReplacing(true); setError(null); }}>
                    <Trash2 className="w-3.5 h-3.5" />{t(lang, 'Xoá & thay gói khác', 'Remove & replace')}
                  </button>)}
              </div>}
              {reviewing && previous && <div className={styles.fileRow}>
                <History className="w-5 h-5 text-brand-cobalt" />
                <span>{t(lang, 'Gói trước', 'Previous bundle')}: <span className={styles.fileName}>{previous.bundle?.name ?? '—'}</span></span>
                <button type="button" className={styles.bundleAction} disabled={busy} onClick={restorePrevious}>{t(lang, 'Dùng lại gói này', 'Use this bundle')}</button>
              </div>}
              {bundleLocked && <p className={styles.sectionIntro}>
                {t(lang, 'Tài sản đã đăng ký on-chain nên không thay gói được. Muốn đổi gói, hãy đăng phiên bản mới.', 'This asset is registered on-chain, so its bundle can’t change. Publish a new version to use another bundle.')}
              </p>}
              {reviewing && !replacing && !bundleLocked && <p className={styles.sectionIntro}>
                {t(lang, 'Gói này đã tải lên. Muốn dùng gói khác, bấm "Xoá & thay gói khác".', 'This bundle is uploaded. To use another one, click "Remove & replace".')}
              </p>}
              {picking && <>
              <p className={styles.sectionIntro}>{reviewing
                ? t(lang, 'Chọn gói mới. Gói hiện tại vẫn được giữ cho tới khi gói mới qua kiểm định; nếu gói mới lỗi, bạn quay lại được gói hiện tại.', 'Choose the new bundle. The current one is kept until the new one passes its checks; if the new one fails, you can go back to it.')
                : t(lang, 'Tải dự án dưới dạng một tệp .zip, bao gồm mã nguồn, tài liệu và tài nguyên.', 'Upload your project files as a single .zip archive. Make sure to include source code, documentation and assets.')}</p>
              {file && cardPhase ? (
                <BundleUpload lang={lang} file={file} phase={cardPhase} progress={cardPhase === 'reading' ? prep?.progress ?? 0 : progress}
                  onCancel={cardPhase === 'reading' || cardPhase === 'ready' ? () => pickFile(null) : () => abort.current?.abort()} />
              ) : (
              <label
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f && !busy) pickFile(f);
                }}
                className={styles.dropzone}
                data-dragging={drag}
              >
                <UploadCloud className="w-6 h-6" strokeWidth={1.75} />
                <span>{t(lang, 'Kéo thả file .zip hoặc bấm để chọn · tối đa 500 MB', 'Drop your .zip here or click to browse · up to 500 MB')}</span>
                <span>{t(lang, 'Chỉ chấp nhận tệp .zip.', 'Only .zip files are accepted.')}</span>
                <input ref={fileInput} type="file" disabled={busy} aria-label={t(lang, 'Gói mã nguồn ZIP', 'ZIP source bundle')} accept=".zip,application/zip" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
              </label>
              )}
              </>}
              </div>
            </Section>

            <Section n={5} tour="upload-images" title={t(lang, 'Ảnh xem trước (không bắt buộc)', 'Preview images (optional)')}>
              {reviewing && isFull(uploaded)
                ? <AssetImagesManager lang={lang} asset={uploaded} />
                : <ImagePicker lang={lang} files={images} onChange={setImages} disabled={busy} />}
            </Section>
          </div>

          <aside className={styles.sidebar} aria-label={t(lang, 'Thiết lập bán tài sản', 'Sale settings')}>
            <fieldset disabled={busy} className={styles.sideFields}>
              <Section n={2} tour="upload-licenses" title={t(lang, 'Giấy phép & giá bán', 'Licenses & prices')}>
              <p className={styles.sectionIntro} data-required={!!draftError(lang, form.licenses) || !form.warranty}>
                {t(lang,
                  'Bắt buộc: bật ít nhất một giấy phép, mỗi gói một giá. Người mua chọn đúng một gói khi mua. Trong từng gói có nút gợi ý giá bằng AI.',
                  'Required: offer at least one license, each with its own price. Buyers pick exactly one. Each license has an AI price suggestion.')}
              </p>
              <LicensesEditor
                lang={lang}
                value={form.licenses}
                onChange={(licenses) => setForm((f) => ({ ...f, licenses }))}
                warranty={form.warranty}
                onWarranty={(warranty) => setForm((f) => ({ ...f, warranty }))}
                disabled={busy}
                assist={assist}
              />
              </Section>
              {!reviewing && (
                <Section n={6} tour="upload-previews" title={t(lang, 'Bản xem trước có đóng dấu', 'Watermarked previews')}>
                  <UploadPreviewChoice lang={lang} rows={previewRows} value={preview} onChange={setPreview} />
                </Section>
              )}
            </fieldset>
            <div data-tour="upload-after" className={styles.afterUpload}>
              <p className={`text-sm font-bold ${heading}`}>{t(lang, 'Sau khi bạn tải lên', 'After you upload')}</p>
              <p className={styles.sectionIntro}>{t(lang, 'Gói đi qua các bước tự động sau. Báo cáo ghi rõ phần nào đã kiểm, phần nào chưa.', 'The bundle goes through these automated steps. The report says what was checked and what was not.')}</p>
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
            {/* One action: what it does follows what changed (new bundle, edited details, or nothing). */}
            <Button type="submit" size="lg" loading={busy} className="w-full">
              {file || !reviewing ? t(lang, 'Tải lên & kiểm định', 'Upload & verify')
                : detailsChanged ? t(lang, 'Lưu & tiếp tục', 'Save & continue') : t(lang, 'Tiếp tục', 'Continue')}
              <ArrowRight className="w-4 h-4" strokeWidth={2} />
            </Button>
            {dirty && (
              <button type="button" className={styles.resetButton} disabled={busy} onClick={() => setConfirmReset(true)}>
                <RotateCcw className="w-3.5 h-3.5" /> {t(lang, 'Xoá hết & nhập lại', 'Clear all & start over')}
              </button>
            )}
            {confirmReset && (
              <Dialog
                title={t(lang, 'Xoá hết và nhập lại?', 'Clear everything and start over?')}
                onClose={() => phase !== 'saving' && setConfirmReset(false)}
                actions={<>
                  <button type="button" className={DIALOG_BTN.cancel} disabled={phase === 'saving'} onClick={() => setConfirmReset(false)}>{t(lang, 'Huỷ', 'Cancel')}</button>
                  <button type="button" className={DIALOG_BTN.danger} disabled={phase === 'saving'} onClick={resetAll}>
                    {phase === 'saving' ? t(lang, 'Đang xoá…', 'Clearing…') : t(lang, 'Xoá hết', 'Clear all')}
                  </button>
                </>}
              >
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{!assetId
                  ? t(lang, 'Toàn bộ thông tin đã nhập và file đã chọn sẽ bị xoá.', 'Everything you entered and the selected file will be cleared.')
                  : onChain
                    ? t(lang, 'Thông tin đã nhập ở trang này sẽ bị xoá. Tài sản đã đăng ký on-chain vẫn nằm trong Tài sản của tôi.', 'What you entered here will be cleared. The on-chain asset stays in My assets.')
                    : t(lang, 'Toàn bộ thông tin đã nhập và cả tài sản đã tải lên sẽ bị xoá. Gói đã quét không khôi phục được.', 'Everything you entered and the uploaded asset will be deleted. The scanned bundle can’t be restored.')}</p>
              </Dialog>
            )}
            </div>
          </aside>
        </div>
      </form>
    </WalletGate>
  );
}
