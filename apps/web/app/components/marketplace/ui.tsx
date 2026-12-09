'use client';
// Shared building blocks for the marketplace views (real API data only).
// Visual language: navy/slate neutrals, one cobalt accent, evidence over
// adjectives — every trust claim on screen maps to a real check or record.
import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle, AlertTriangle, ArrowLeft, BookOpen, Check, CheckCircle2, Code2, Copy, ExternalLink, FileText,
  Fingerprint, Folder, ImageIcon, Link2, Loader2, Lock, RefreshCw, ScanLine, ShieldCheck, Smartphone, UploadCloud, Wallet,
  Workflow, ScrollText, XCircle, LayoutTemplate, MonitorPlay,
} from 'lucide-react';
import { useAccount, useConnect, useSignMessage, useSwitchAccount, useSwitchChain, useWaitForTransactionReceipt, useWriteContract } from 'wagmi';

import { ApiError, errorMessage } from '@/lib/api';
import {
  Asset, AssetStatus, AssetType, assetImageUrl, fetchRegisterParams, Preview, PublicAsset, RegisterParams, shownImages, track, useAssetMutations,
  useMyAssets,
} from '@/lib/assets';
import { formatAVAX, formatBytes, formatVND, shortAddress } from '@/lib/format';
import { assetRegistryAbi } from '@/lib/registry';
import { PRIVY_CONNECTOR_ID, privyWalletAddress, whenPrivyProvider } from '@/lib/privyWallet';
import { isSandbox } from '@/lib/sandboxWallet';
import { ensureWalletSession, useSession } from '@/lib/session';
import { CHAIN } from '@/lib/wagmi';
import { walletBrandForConnector } from '@/lib/walletBrand';
import { pickWallets } from '@/lib/wallets';

export type Lang = 'VN' | 'EN';
export const t = (lang: Lang, vn: string, en: string) => (lang === 'VN' ? vn : en);

/* ---------- tokens ---------- */

export const card =
  'rounded-[1.25rem] bg-white dark:bg-[#0F1522] border border-slate-200/70 dark:border-white/[0.06] shadow-[0_1px_2px_rgba(10,37,64,0.04),0_18px_40px_-28px_rgba(10,37,64,0.25)] dark:shadow-none';
export const input =
  'w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#0B111C] border border-slate-200 dark:border-white/[0.08] rounded-xl text-[#0A2540] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-brand-cobalt focus:ring-4 focus:ring-brand-cobalt/10 transition-[border-color,box-shadow] disabled:opacity-60';
export const label = 'block text-[13px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5';
export const heading = 'text-[#0A2540] dark:text-white';
const eyebrow = 'text-[11px] font-bold uppercase tracking-[0.14em] text-brand-cobalt';

/* ---------- primitives ---------- */

export function Button({
  variant = 'primary', size = 'md', loading, children, className = '', ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'dark' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg'; loading?: boolean;
}) {
  const styles = {
    primary: 'bg-brand-cobalt text-white hover:brightness-110 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_8px_20px_-10px_rgba(0,82,255,0.6)]',
    dark: 'bg-[#0A2540] text-white hover:bg-[#10325a] dark:bg-white dark:text-[#0A2540] dark:hover:bg-slate-100',
    secondary: 'bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] text-[#0A2540] dark:text-slate-100 hover:border-slate-300 dark:hover:border-white/20',
    ghost: 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
  }[variant];
  const sizes = { sm: 'h-8 px-3 text-xs', md: 'h-10 px-4 text-[13px]', lg: 'h-12 px-6 text-sm' }[size];
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={`${sizes} font-semibold rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 ${styles} ${className}`}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />}
      {children}
    </button>
  );
}

export function BackLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="group inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-500 hover:text-[#0A2540] dark:hover:text-white cursor-pointer transition-colors">
      <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" strokeWidth={2} /> {children}
    </button>
  );
}

/** Left-aligned page header: eyebrow, title, one line of context, actions on the right. */
export function PageHeader({
  kicker, title, subtitle, actions, back,
}: { kicker?: string; title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; back?: React.ReactNode }) {
  return (
    <header className="space-y-4">
      {back}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="space-y-2 min-w-0">
          {kicker && <p className={eyebrow}>{kicker}</p>}
          <h1 className={`text-3xl md:text-[2.5rem] font-extrabold tracking-tight leading-[1.1] ${heading}`}>{title}</h1>
          {subtitle && <p className="text-[15px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-[62ch]">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2 shrink-0">{actions}</div>}
      </div>
    </header>
  );
}

export function Field({ label: text, hint, error, children, className = '' }: {
  label: React.ReactNode; hint?: React.ReactNode; error?: string | null; children: React.ReactNode; className?: string;
}) {
  return (
    <label className={`flex flex-col gap-1.5 ${className}`}>
      <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">{text}</span>
      {children}
      {error ? <span className="text-xs font-medium text-rose-600">{error}</span> : hint ? <span className="text-xs text-slate-500">{hint}</span> : null}
    </label>
  );
}

/** Pill tabs; `layoutId` slides the active marker between options. */
export function Segmented<T extends string | number>({
  options, value, onChange, id, ariaLabel,
}: { options: { value: T; label: React.ReactNode }[]; value: T; onChange: (v: T) => void; id: string; ariaLabel: string }) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="inline-flex flex-wrap gap-1 p-1 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/60 dark:border-white/[0.06]">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`relative h-8 px-3.5 rounded-xl text-[13px] font-semibold cursor-pointer transition-colors ${active ? heading : 'text-slate-500 hover:text-[#0A2540] dark:hover:text-white'}`}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-white dark:bg-white/[0.08] shadow-[0_1px_3px_rgba(10,37,64,0.12)]"
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ErrorBox({ lang, error, onRetry }: { lang: Lang; error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/[0.07] border border-rose-200/70 dark:border-rose-500/20 text-rose-700 dark:text-rose-300 text-[13px] font-medium">
      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={2} />
      <span className="flex-1 break-words">{errorMessage(error, lang)}</span>
      {onRetry && (
        <button onClick={onRetry} className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer shrink-0">
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Thử lại', 'Retry')}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon = Folder, title, body, action }: {
  icon?: React.ElementType; title: React.ReactNode; body?: React.ReactNode; action?: React.ReactNode;
}) {
  return (
    <div className={`${card} px-6 py-14 flex flex-col items-center text-center gap-3`}>
      <div className="w-12 h-12 rounded-2xl grid place-items-center bg-slate-100 dark:bg-white/[0.05] text-slate-500">
        <Icon className="w-5 h-5" strokeWidth={1.75} />
      </div>
      <p className={`text-base font-bold ${heading}`}>{title}</p>
      {body && <p className="text-sm text-slate-500 max-w-[46ch] leading-relaxed">{body}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

/** Back-compat one-liner empty state. */
export function Empty({ children }: { children: React.ReactNode }) {
  return <EmptyState title={children} />;
}

export function Shimmer({ className = '' }: { className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-xl bg-slate-100 dark:bg-white/[0.04] ${className}`}>
      <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.6s_infinite] bg-gradient-to-r from-transparent via-white/60 dark:via-white/[0.05] to-transparent" />
    </div>
  );
}

export function GridSkeleton({ n = 6 }: { n?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5" aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={`${card} p-3 space-y-4`}>
          <Shimmer className="h-36 rounded-[0.9rem]" />
          <div className="px-2 pb-2 space-y-2.5">
            <Shimmer className="h-4 w-3/4" />
            <Shimmer className="h-3 w-full" />
            <Shimmer className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Staggered waterfall reveal for lists/grids (transform + opacity only). */
export function Stagger({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <motion.div className={className} initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.045 } } }}>
      {React.Children.map(children, (c) => (
        <motion.div
          className="h-full"
          variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 100, damping: 20 } } }}
        >
          {c}
        </motion.div>
      ))}
    </motion.div>
  );
}

export function CopyValue({ value, display, lang }: { value: string; display?: string; lang: Lang }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
      title={t(lang, 'Sao chép', 'Copy')}
      className="group inline-flex items-center gap-1.5 font-mono text-[12px] text-[#0A2540] dark:text-slate-200 hover:text-brand-cobalt cursor-pointer"
    >
      <span className="break-all text-left">{display ?? value}</span>
      {done ? <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={2} /> : <Copy className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 shrink-0" strokeWidth={2} />}
    </button>
  );
}

/** Deterministic identicon from a wallet address (no stock avatars). */
export function WalletAvatar({ address, size = 28 }: { address?: string | null; size?: number }) {
  const hex = (address ?? '0x0000000000').replace(/^0x/, '').padEnd(12, '0');
  const h1 = parseInt(hex.slice(0, 4), 16) % 360;
  const h2 = (h1 + 40 + (parseInt(hex.slice(4, 6), 16) % 80)) % 360;
  const angle = parseInt(hex.slice(6, 8), 16) % 360;
  return (
    <span
      aria-hidden
      className="inline-block rounded-full shrink-0 ring-2 ring-white dark:ring-[#0F1522]"
      style={{ width: size, height: size, background: `linear-gradient(${angle}deg, hsl(${h1} 48% 52%), hsl(${h2} 42% 40%))` }}
    />
  );
}

/* ---------- domain labels ---------- */

type Tone = 'neutral' | 'progress' | 'info' | 'warn' | 'danger' | 'success';
const toneStyle: Record<Tone, { chip: string; dot: string }> = {
  neutral: { chip: 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300', dot: 'bg-slate-400' },
  progress: { chip: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300', dot: 'bg-amber-500' },
  info: { chip: 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300', dot: 'bg-brand-cobalt' },
  warn: { chip: 'bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300', dot: 'bg-orange-500' },
  danger: { chip: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300', dot: 'bg-rose-500' },
  success: { chip: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300', dot: 'bg-emerald-500' },
};

const statusTone: Record<AssetStatus, Tone> = {
  DRAFT: 'neutral', PENDING: 'progress', DETECTING: 'progress', PASSED: 'info', HOLD: 'warn', REJECTED: 'danger',
  FAILED: 'danger', UPLOAD_FAILED: 'danger', REGISTERING: 'progress', REGISTERED: 'success', ABANDONED: 'neutral',
};
const LIVE: AssetStatus[] = ['PENDING', 'DETECTING', 'REGISTERING'];

export const statusText = (lang: Lang, s: AssetStatus) =>
  ({
    DRAFT: t(lang, 'Nháp – chưa tải file', 'Draft – no file yet'),
    PENDING: t(lang, 'Đang kiểm tra file', 'Checking file'),
    DETECTING: t(lang, 'Đang đối chiếu mã nguồn', 'Comparing source code'),
    PASSED: t(lang, 'Sẵn sàng đăng ký on-chain', 'Ready to register on-chain'),
    HOLD: t(lang, 'Chờ kiểm duyệt viên', 'Waiting for moderator'),
    REJECTED: t(lang, 'Bị từ chối', 'Rejected'),
    FAILED: t(lang, 'Lỗi khi xử lý', 'Processing error'),
    UPLOAD_FAILED: t(lang, 'File không hợp lệ', 'Invalid upload'),
    REGISTERING: t(lang, 'Đang xác minh giao dịch', 'Verifying transaction'),
    REGISTERED: t(lang, 'Đã đăng ký on-chain', 'Registered on-chain'),
    ABANDONED: t(lang, 'Đã huỷ', 'Abandoned'),
  })[s];

export function Chip({ tone = 'neutral', live, children }: { tone?: Tone; live?: boolean; children: React.ReactNode }) {
  const s = toneStyle[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${s.chip}`}>
      <span className="relative flex w-1.5 h-1.5">
        {live && <span className={`absolute inset-0 rounded-full ${s.dot} animate-ping opacity-60`} />}
        <span className={`relative w-1.5 h-1.5 rounded-full ${s.dot}`} />
      </span>
      {children}
    </span>
  );
}

export function StatusBadge({ lang, status }: { lang: Lang; status: AssetStatus }) {
  return <Chip tone={statusTone[status]} live={LIVE.includes(status)}>{statusText(lang, status)}</Chip>;
}

export const assetTypeLabel = (lang: Lang, type: string) =>
  ({
    source_code: 'Source code',
    template_web: t(lang, 'Template web', 'Web template'),
    mobile_app: t(lang, 'Ứng dụng di động', 'Mobile app'),
    workflow: 'Workflow',
  })[type] ?? type;

export const assetTypeIcon = (type: AssetType | string): React.ElementType =>
  ({ source_code: Code2, template_web: LayoutTemplate, mobile_app: Smartphone, workflow: Workflow })[type] ?? Code2;

/** Static wrapper so views never pick a component during render. */
export function TypeIcon({ type, className = 'w-5 h-5' }: { type: AssetType | string; className?: string }) {
  return React.createElement(assetTypeIcon(type), { className, strokeWidth: 1.75 });
}

export const licenseText = (lang: Lang, l: string) =>
  ({
    personal: t(lang, 'Cá nhân', 'Personal'),
    commercial: t(lang, 'Thương mại', 'Commercial'),
    extended: t(lang, 'Mở rộng', 'Extended'),
  })[l] ?? l;

export const licenseDetail = (lang: Lang, l: string) =>
  ({
    personal: t(lang, 'Dùng cho dự án cá nhân, không thương mại.', 'Personal, non-commercial projects.'),
    commercial: t(lang, 'Dùng trong sản phẩm thương mại của bạn hoặc khách hàng.', 'Use in your own or your clients’ commercial products.'),
    extended: t(lang, 'Thương mại + được bán lại sản phẩm cuối xây dựng từ tài sản.', 'Commercial, plus resale of end products built with it.'),
  })[l] ?? '';

/**
 * One price. A demo listing shows only its testnet price: next to a VND amount
 * it would read as an exchange rate (ADR-054 D3).
 */
export const demoPrice = (wei: string | null | undefined) => (wei ? `${formatAVAX(wei)} testnet` : '—');

export function Price({ vnd, wei, size = 'sm', demo }: { vnd: number | null; wei?: string | null; size?: 'sm' | 'lg'; demo?: boolean }) {
  return (
    <div className="leading-tight">
      <div className={`${size === 'lg' ? 'text-[2rem] tracking-tight' : 'text-[15px]'} font-extrabold tabular-nums ${heading}`}>{demo ? demoPrice(wei) : formatVND(vnd)}</div>
    </div>
  );
}

/** The price on a seller's own listing: every listing of a sandbox seller is a demo. */
export function OwnListingPrice({ vnd, wei }: { vnd: number | null; wei: string | null }) {
  return <Price vnd={vnd} wei={wei} demo={isSandbox(useSession())} />;
}

/**
 * The seller's price in VND. There is no exchange rate anywhere (ADR-011 D3):
 * only a sandbox seller also types a testnet price, by hand (ADR-054).
 */
export function PriceFields({
  lang, vnd, avax, onChange, required,
}: {
  lang: Lang; vnd: string; avax: string; onChange: (p: { vnd: string; avax: string }) => void; required?: boolean;
}) {
  const sandbox = isSandbox(useSession());
  const star = required ? <span className="text-rose-500"> *</span> : null;

  return (
    <div className="space-y-3">
      <Field label={<>{t(lang, 'Giá (VND)', 'Price (VND)')}{star}</>}>
        <div className="relative">
          <input
            className={`${input} pr-10 tabular-nums`}
            inputMode="numeric"
            value={vnd}
            placeholder="349.000"
            onChange={(e) => onChange({ vnd: e.target.value, avax })}
          />
          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">₫</span>
        </div>
      </Field>
      {sandbox && (
        <Field
          label={t(lang, 'Giá testnet (AVAX)', 'Testnet price (AVAX)')}
          hint={t(lang, 'Bản demo: token thử nghiệm không có giá trị và không liên quan tới giá VND.', 'Demo: test tokens have no value and are unrelated to the VND price.')}
        >
          <div className="relative">
            <input
              className={`${input} pr-16 tabular-nums`}
              inputMode="decimal"
              value={avax}
              placeholder="0.05"
              onChange={(e) => onChange({ vnd, avax: e.target.value })}
            />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">AVAX</span>
          </div>
        </Field>
      )}
    </div>
  );
}

/* ---------- rejection reasons ---------- */

export interface ReasonInfo {
  tone: 'danger' | 'warn' | 'info';
  title: string;
  /** Why the system decided this. */
  why: string;
  /** What it means for the seller / buyers. */
  meaning?: string;
  /** What to do next. */
  next: string;
  /** Asset the decision points to (e.g. the original of a duplicate). */
  refId?: string;
  code: string;
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * Turns the machine reason the pipeline stores (status_reason "CODE: detail",
 * or the AI verdict) into plain language. Returns null when there is nothing
 * to explain.
 */
export function explainReason(
  lang: Lang, a: { status: AssetStatus; status_reason?: string; detection_verdict?: string },
): ReasonInfo | null {
  if (a.status === 'REGISTERED') return null; // an earlier failed attempt is history, not a problem
  const raw = a.status_reason ?? '';
  const sep = raw.indexOf(':');
  const code = (sep >= 0 ? raw.slice(0, sep) : raw).trim() || (['REJECTED', 'HOLD', 'FAILED'].includes(a.status) ? a.detection_verdict ?? '' : '');
  const detail = sep >= 0 ? raw.slice(sep + 1).trim() : '';
  const refId = detail.match(UUID_RE)?.[0];
  const hashNote = t(
    lang,
    'Hệ thống so mã băm SHA-256 của tên và nội dung từng file trong gói — nén lại, đổi tên file .zip hay đổi ngày giờ đều không làm mã băm khác đi.',
    'We compare a SHA-256 hash of every file name and content in the bundle — re-zipping, renaming the .zip or changing timestamps does not change it.',
  );

  switch (code) {
    case 'DUPLICATE_SELF':
      return {
        tone: 'warn', code, refId,
        title: t(lang, 'Trùng lặp với tài sản khác của chính bạn', 'Identical to another of your own assets'),
        why: t(lang, `Gói này giống hệt 100% một tài sản bạn đã tải lên trước đó. ${hashNote}`, `This bundle is 100% identical to an asset you uploaded before. ${hashNote}`),
        meaning: t(
          lang,
          'Mỗi nội dung chỉ được đăng ký sở hữu một lần, vì bản ghi on-chain gắn với mã băm này. Nếu cho đăng hai lần, cùng một mã nguồn sẽ có hai bản ghi sở hữu và người mua không biết bản nào là bản chính.',
          'Each piece of content can be registered once, because the on-chain record is bound to this hash. Two uploads would give the same code two ownership records and buyers couldn’t tell which one is authoritative.',
        ),
        next: t(
          lang,
          'Muốn bán tiếp bản cũ: mở tài sản gốc và tiếp tục từ đó (đăng ký on-chain / niêm yết). Đã sửa code: kiểm tra bạn nén đúng thư mục mới, rồi dùng “Đăng phiên bản mới” từ tài sản gốc. Bản bị từ chối này có thể xoá.',
          'To keep selling the old one, open the original and continue there (register / list). If you changed the code, make sure you zipped the updated folder, then use “Publish new version” from the original. You can delete this rejected copy.',
        ),
      };
    case 'DUPLICATE_EXACT':
      return {
        tone: 'danger', code, refId,
        title: t(lang, 'Trùng lặp với tài sản của người bán khác', 'Identical to another seller’s asset'),
        why: t(lang, `Gói này giống hệt 100% một tài sản đã được người khác đăng ký. ${hashNote}`, `This bundle is 100% identical to an asset already registered by someone else. ${hashNote}`),
        meaning: t(lang, 'Mỗi gói chỉ được đăng ký một lần trên Prova. Trùng mã băm không nói ai là tác giả và không phải kết luận vi phạm bản quyền.', 'A bundle can be registered once on Prova. A matching hash does not say who the author is and is not a copyright finding.'),
        next: t(lang, 'Nếu bạn là tác giả thật, hãy liên hệ hỗ trợ để mở tranh chấp kèm bằng chứng (repo, lịch sử commit).', 'If you are the real author, contact support to open a dispute with evidence (repo, commit history).'),
      };
    case 'SELF_DUPLICATE':
      return {
        tone: 'warn', code, refId,
        title: t(lang, 'Gần giống tài sản cũ của bạn', 'Nearly identical to your earlier asset'),
        why: t(lang, 'Nội dung không giống hệt từng byte nhưng phần lớn file trùng với một tài sản bạn đã đăng, nên được xem là cùng một sản phẩm.', 'The bytes differ, but most files match an asset you already published, so it counts as the same product.'),
        meaning: t(lang, 'Đăng lại gần như nguyên bản làm kho bị trùng và gây nhầm cho người mua.', 'Re-listing near-copies clutters the catalogue and confuses buyers.'),
        next: t(lang, 'Nếu đây là bản cập nhật, hãy dùng “Đăng phiên bản mới” từ tài sản gốc — AI sẽ chấp nhận là phiên bản mới.', 'If this is an update, use “Publish new version” from the original — the AI will accept it as a new version.'),
      };
    case 'REJECT':
      return {
        tone: 'danger', code,
        title: t(lang, 'Mã nguồn rất giống kho tham chiếu', 'Source code closely matches the reference'),
        why: t(lang, 'Phần lớn mã nguồn khớp với mã trong kho tham chiếu. Đây là kết quả so sánh tự động, không phải kết luận vi phạm bản quyền.', 'Most of the source matches code in the reference. This is an automatic comparison, not a copyright finding.'),
        next: t(lang, 'Nếu kết quả nhầm (ví dụ dùng chung thư viện hoặc mã mẫu), liên hệ hỗ trợ để kiểm duyệt viên xem lại.', 'If this is a false match (shared libraries or boilerplate), contact support for a human review.'),
      };
    case 'PENDING_REVIEW':
      return {
        tone: 'info', code,
        title: t(lang, 'Đang chờ kiểm duyệt viên', 'Waiting for a moderator'),
        why: t(lang, 'Mã nguồn khớp nhiều với kho tham chiếu, nên một người cần xem trước khi đăng ký.', 'The source matches the reference closely, so a person looks at it before registration.'),
        next: t(lang, 'Bạn không cần làm gì — kết quả sẽ có trong vòng 24 giờ.', 'Nothing to do — you will get a decision within 24 hours.'),
      };
    case 'NEW_VERSION':
      return {
        tone: 'info', code,
        title: t(lang, 'Giống một tài sản cũ của bạn', 'Similar to one of your earlier assets'),
        why: t(lang, 'Gói này giống một bản cập nhật, nhưng bạn không đăng nó dưới dạng “phiên bản mới”.', 'This looks like an update, but it was not uploaded as a “new version”.'),
        next: t(lang, 'Kiểm duyệt viên sẽ quyết định. Lần sau hãy dùng “Đăng phiên bản mới” để được duyệt tự động.', 'A moderator will decide. Next time use “Publish new version” to be approved automatically.'),
      };
    case 'MALWARE':
      return {
        tone: 'danger', code,
        title: t(lang, 'Phát hiện mã độc', 'Malware detected'),
        why: t(lang, `ClamAV nhận diện chữ ký: ${detail || 'không rõ'}.`, `ClamAV matched the signature: ${detail || 'unknown'}.`),
        next: t(lang, 'Quét lại máy và gói của bạn, xoá file nhiễm rồi tải lên lại. File nhiễm đã bị xoá khỏi hệ thống.', 'Scan your machine and bundle, remove the infected file and upload again. The infected file has been deleted.'),
      };
    case 'CHECKSUM_MISMATCH':
    case 'SIZE_MISMATCH':
    case 'MISSING_OBJECT':
      return {
        tone: 'danger', code,
        title: t(lang, 'File tải lên không toàn vẹn', 'The upload arrived incomplete'),
        why: t(lang, 'File máy chủ nhận được khác với file trên máy bạn (mạng bị ngắt hoặc tải chưa xong).', 'The file we received differs from the one on your device (network drop or unfinished upload).'),
        next: t(lang, 'Tải lên lại với kết nối ổn định.', 'Upload again on a stable connection.'),
      };
    case 'INVALID_BUNDLE':
      return {
        tone: 'danger', code,
        title: t(lang, 'Gói .zip không hợp lệ', 'Invalid .zip bundle'),
        why: detail || t(lang, 'Gói hỏng, rỗng hoặc chứa đường dẫn/kích thước không an toàn.', 'The bundle is corrupt, empty, or has unsafe paths/sizes.'),
        next: t(lang, 'Nén lại thư mục dự án thành .zip chuẩn (không mật khẩu, không file lồng quá lớn) rồi tải lên lại.', 'Re-zip the project folder as a standard .zip (no password, no oversized nested files) and upload again.'),
      };
    case 'SCAN_LIMIT':
      return {
        tone: 'danger', code,
        title: t(lang, 'Gói vượt giới hạn quét', 'Bundle exceeds the scan limit'),
        why: t(lang, 'Trình quét mã độc không thể kiểm tra hết gói vì quá lớn.', 'The malware scanner could not inspect the whole bundle because it is too large.'),
        next: t(lang, 'Bỏ node_modules, build output, file media lớn rồi tải lên lại.', 'Remove node_modules, build output and large media, then upload again.'),
      };
    case 'TIMEOUT':
      return {
        tone: 'warn', code,
        title: t(lang, 'Đã hết thời gian', 'Timed out'),
        why: t(lang, 'Tải lên không hoàn tất trong 24 giờ nên bản nháp đã bị huỷ.', 'The upload was not completed within 24 hours, so the draft was discarded.'),
        next: t(lang, 'Tạo lại tài sản và tải file lên.', 'Create the asset again and upload the file.'),
      };
    case 'MODERATION_REJECTED':
      return {
        tone: 'danger', code,
        title: t(lang, 'Kiểm duyệt viên từ chối', 'Rejected by a moderator'),
        why: detail || t(lang, 'Không có ghi chú.', 'No note given.'),
        next: t(lang, 'Liên hệ hỗ trợ nếu bạn muốn khiếu nại quyết định.', 'Contact support to appeal.'),
      };
    case 'REGISTRATION_FAILED':
      return {
        tone: 'warn', code,
        title: t(lang, 'Đăng ký on-chain chưa thành công', 'On-chain registration did not go through'),
        why: detail || t(lang, 'Giao dịch bị revert hoặc không xác minh được.', 'The transaction reverted or could not be verified.'),
        next: t(lang, 'Kiểm tra ví còn AVAX Fuji làm gas rồi bấm đăng ký lại.', 'Make sure your wallet has Fuji AVAX for gas, then register again.'),
      };
    case 'ERROR':
      return {
        tone: 'warn', code,
        title: t(lang, 'Lỗi hệ thống khi xử lý', 'Processing system error'),
        why: t(lang, 'Dịch vụ AI gặp lỗi khi xử lý gói — không phải do file của bạn.', 'The AI service failed while processing — not a problem with your file.'),
        next: t(lang, 'Hệ thống tự thử lại sau ít phút.', 'It will be retried automatically in a few minutes.'),
      };
    default:
      return raw
        ? { tone: 'warn', code: code || 'UNKNOWN', title: t(lang, 'Không qua bước xử lý', 'Stopped during processing'), why: raw, next: t(lang, 'Liên hệ hỗ trợ kèm mã tài sản nếu cần giải thích thêm.', 'Contact support with the asset ID for details.') }
        : null;
  }
}

const reasonTone = {
  danger: 'border-rose-200/80 dark:border-rose-500/20 bg-rose-50/60 dark:bg-rose-500/[0.05]',
  warn: 'border-amber-200/80 dark:border-amber-500/20 bg-amber-50/60 dark:bg-amber-500/[0.05]',
  info: 'border-blue-200/80 dark:border-brand-cobalt/20 bg-blue-50/60 dark:bg-brand-cobalt/[0.05]',
};
const reasonIcon = { danger: 'text-rose-600', warn: 'text-amber-600', info: 'text-brand-cobalt' };

/** Plain-language explanation of why an asset stopped; `compact` for list rows. */
export function ReasonCard({
  lang, asset, onOpenAsset, compact,
}: {
  lang: Lang; asset: { status: AssetStatus; status_reason?: string; detection_verdict?: string }; onOpenAsset?: (id: string) => void; compact?: boolean;
}) {
  const [open, setOpen] = useState(!compact);
  const r = explainReason(lang, asset);
  if (!r) return null;
  const openRef = r.refId && onOpenAsset && (
    <Button type="button" size="sm" variant="secondary" onClick={() => onOpenAsset(r.refId!)}>
      {t(lang, 'Mở tài sản gốc', 'Open the original')}
    </Button>
  );
  return (
    <div className={`rounded-2xl border ${reasonTone[r.tone]} ${compact ? 'px-4 py-3' : 'p-5'} space-y-3`} role="note">
      <div className="flex items-start gap-3">
        <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${reasonIcon[r.tone]}`} strokeWidth={2} />
        <div className="flex-1 min-w-0 space-y-1">
          <p className={`text-[13px] font-bold ${heading}`}>{r.title}</p>
          {!open && (
            <button type="button" onClick={() => setOpen(true)} className="text-xs font-semibold text-brand-cobalt hover:underline cursor-pointer">
              {t(lang, 'Vì sao? Xem giải thích', 'Why? See explanation')}
            </button>
          )}
        </div>
      </div>
      {open && (
        <dl className="space-y-2.5 pl-7 text-[13px] leading-relaxed">
          <div><dt className="text-xs font-semibold text-slate-500">{t(lang, 'Vì sao', 'Why')}</dt><dd className="text-slate-700 dark:text-slate-300 break-words">{r.why}</dd></div>
          {r.meaning && <div><dt className="text-xs font-semibold text-slate-500">{t(lang, 'Ý nghĩa', 'What it means')}</dt><dd className="text-slate-700 dark:text-slate-300">{r.meaning}</dd></div>}
          <div><dt className="text-xs font-semibold text-slate-500">{t(lang, 'Bạn nên làm gì', 'What to do')}</dt><dd className="text-slate-700 dark:text-slate-300">{r.next}</dd></div>
          {r.refId && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span className="text-xs text-slate-500">{t(lang, 'Tài sản gốc', 'Original asset')}: <CopyValue lang={lang} value={r.refId} display={r.refId.slice(0, 8)} /></span>
              {openRef}
            </div>
          )}
          <p className="text-[11px] font-mono text-slate-400">{t(lang, 'Mã lý do', 'Reason code')}: {r.code}</p>
        </dl>
      )}
    </div>
  );
}

/* ---------- trust ---------- */

/** What the upload process does, in general. The result for one asset is its VerificationReport. */
export const listingSteps = (lang: Lang) => [
  { icon: ScanLine, title: t(lang, 'Quét mã độc', 'Malware scan'), body: t(lang, 'ClamAV quét gói khi tải lên và loại gói bị phát hiện. Điều này không chứng minh mã là an toàn.', 'ClamAV scans the bundle at upload and rejects detected files. That does not prove the code is harmless.') },
  { icon: Fingerprint, title: t(lang, 'Đối chiếu trùng lặp', 'Duplicate comparison'), body: t(lang, 'Chặn gói giống hệt một tài sản khác trên Prova. So mã chỉ dùng một kho tham chiếu và một số ngôn ngữ; báo cáo của từng tài sản ghi phạm vi. Bản đã sửa chưa phát hiện được.', 'Blocks a bundle identical to another Prova asset. Code is compared with one reference corpus, in some languages; each report states the scope. Modified copies are not detected yet.') },
  { icon: Lock, title: t(lang, 'Mã hoá khi lưu trữ', 'Encrypted at rest'), body: t(lang, 'AES-256-GCM; chỉ người bán và người mua có quyền mới tải được.', 'AES-256-GCM; only the seller and entitled buyers can download.') },
  { icon: Link2, title: t(lang, 'Bản ghi trên Avalanche Fuji', 'Record on Avalanche Fuji'), body: t(lang, 'Mã băm của gói gắn với ví người bán trên testnet, ai cũng đọc được. Bản ghi không chứng minh ai là tác giả.', 'The bundle hash is tied to the seller wallet on testnet and anyone can read it. It does not prove who the author is.') },
];

type StepState = 'done' | 'current' | 'todo' | 'failed' | 'review';

/** Upload → scan → AI → on-chain, derived from the asset status. */
export function pipelineSteps(lang: Lang, status: AssetStatus) {
  const names = [
    { icon: UploadCloud, name: t(lang, 'Tải lên', 'Upload') },
    { icon: ScanLine, name: t(lang, 'Quét & cấu trúc', 'Scan & structure') },
    { icon: Fingerprint, name: t(lang, 'Đối chiếu mã', 'Code comparison') },
    { icon: Link2, name: t(lang, 'Đăng ký on-chain', 'On-chain') },
  ];
  const at: Record<AssetStatus, [number, StepState]> = {
    DRAFT: [0, 'current'], ABANDONED: [0, 'failed'], PENDING: [1, 'current'], UPLOAD_FAILED: [1, 'failed'],
    DETECTING: [2, 'current'], HOLD: [2, 'review'], REJECTED: [2, 'failed'], FAILED: [2, 'failed'],
    PASSED: [3, 'current'], REGISTERING: [3, 'current'], REGISTERED: [4, 'done'],
  };
  const [idx, state] = at[status];
  return names.map((n, i) => ({ ...n, state: (i < idx ? 'done' : i === idx ? state : 'todo') as StepState }));
}

const stepDot: Record<StepState, string> = {
  done: 'bg-emerald-500 text-white border-emerald-500',
  current: 'bg-white dark:bg-[#0F1522] text-brand-cobalt border-brand-cobalt',
  review: 'bg-orange-50 dark:bg-orange-500/10 text-orange-600 border-orange-400',
  failed: 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 border-rose-400',
  todo: 'bg-white dark:bg-[#0F1522] text-slate-300 dark:text-slate-600 border-slate-200 dark:border-white/10',
};

export function PipelineTrack({ lang, status, compact }: { lang: Lang; status: AssetStatus; compact?: boolean }) {
  const steps = pipelineSteps(lang, status);
  if (compact) {
    return (
      <div className="flex items-center gap-1" aria-label={statusText(lang, status)}>
        {steps.map((s) => (
          <span
            key={s.name}
            title={s.name}
            className={`h-1.5 w-8 rounded-full ${
              { done: 'bg-emerald-500', current: 'bg-brand-cobalt animate-pulse', review: 'bg-orange-400', failed: 'bg-rose-500', todo: 'bg-slate-200 dark:bg-white/10' }[s.state]
            }`}
          />
        ))}
      </div>
    );
  }
  return (
    <ol className="grid grid-cols-4">
      {steps.map((s, i) => {
        const Icon = s.state === 'done' ? Check : s.state === 'failed' ? XCircle : s.state === 'review' ? AlertTriangle : s.icon;
        return (
          <li key={s.name} className="relative flex flex-col items-center text-center gap-2">
            {i > 0 && (
              <span className={`absolute top-[18px] right-1/2 w-full h-0.5 -z-0 ${steps[i - 1].state === 'done' ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-white/10'}`} />
            )}
            <span className={`relative z-[1] w-9 h-9 rounded-full grid place-items-center border-2 ${stepDot[s.state]}`}>
              {s.state === 'current' && LIVE.includes(status) ? <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} /> : <Icon className="w-4 h-4" strokeWidth={2} />}
            </span>
            <span className={`text-xs font-semibold ${s.state === 'todo' ? 'text-slate-400' : heading}`}>{s.name}</span>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- asset card ---------- */

function Cover({ asset, lang }: { asset: PublicAsset; lang: Lang }) {
  const langs = Object.entries(asset.preview?.languages ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const cover = shownImages(asset)[0];
  return (
    <div className="relative h-36 rounded-[0.9rem] overflow-hidden bg-[#F4F7FB] dark:bg-[#0B111C] border border-slate-200/60 dark:border-white/[0.05]">
      {cover ? <>
        <img src={assetImageUrl(asset.id, cover.id, 'thumb')} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/55 to-transparent" />
      </> : <div
        aria-hidden
        className="absolute inset-0 opacity-70 dark:opacity-40"
        style={{ backgroundImage: 'radial-gradient(rgba(10,37,64,0.12) 1px, transparent 1px)', backgroundSize: '14px 14px' }}
      />}
      <div className="absolute left-4 top-4 flex items-center gap-2">
        <span className="w-10 h-10 rounded-xl grid place-items-center bg-white dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] text-brand-cobalt shadow-sm transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-105">
          <TypeIcon type={asset.asset_type} />
        </span>
        <span className={`text-[11px] font-semibold ${cover ? 'px-1.5 py-0.5 rounded-md bg-white/90 dark:bg-black/60 ' : ''}text-slate-600 dark:text-slate-300`}>{assetTypeLabel(lang, asset.asset_type)}</span>
      </div>
      <div className="absolute left-4 right-4 bottom-3 flex items-end justify-between gap-2">
        <div className="flex gap-1">
          {langs.map(([ext]) => (
            <span key={ext} className="px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-white/[0.06] text-[10px] font-mono text-slate-600 dark:text-slate-300">.{ext}</span>
          ))}
        </div>
        <span className={`text-[11px] font-mono tabular-nums ${cover ? 'text-white' : 'text-slate-500'}`}>
          v{asset.version} · {asset.file_count} files · {formatBytes(asset.size_bytes)}
        </span>
      </div>
    </div>
  );
}

export function AssetCard({ lang, asset, onOpen }: { lang: Lang; asset: PublicAsset; onOpen: (id: string) => void }) {
  return (
    <button
      onClick={() => onOpen(asset.id)}
      className={`group ${card} w-full h-full text-left p-3 flex flex-col gap-4 cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-1 hover:border-brand-cobalt/30 hover:shadow-[0_24px_48px_-28px_rgba(0,82,255,0.35)] active:scale-[0.99]`}
    >
      <Cover asset={asset} lang={lang} />
      <div className="px-2 flex flex-col gap-2 flex-1">
        <div className="flex items-start justify-between gap-3">
          <h3 className={`text-[15px] font-bold leading-snug line-clamp-2 ${heading}`}>{asset.title}</h3>
          {asset.onchain_asset_id && (
            <span title={t(lang, 'Đã đăng ký sở hữu on-chain', 'Ownership registered on-chain')} className="shrink-0 mt-0.5 text-emerald-600">
              <ShieldCheck className="w-4 h-4" strokeWidth={2} />
            </span>
          )}
        </div>
        {asset.description && <p className="text-[13px] text-slate-500 leading-relaxed line-clamp-2">{asset.description}</p>}
        {asset.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {asset.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.05] text-[11px] font-medium text-slate-500">#{tag}</span>
            ))}
          </div>
        )}
      </div>
      <div className="mx-2 mb-1 pt-3 border-t border-slate-100 dark:border-white/[0.06] flex items-end justify-between gap-3">
        <Price vnd={asset.price_vnd} wei={asset.price_avax_wei} demo={asset.demo} />
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500">
          <WalletAvatar address={asset.seller_wallet} size={18} />
          {shortAddress(asset.seller_wallet)}
        </span>
      </div>
    </button>
  );
}

/* ---------- preview ---------- */

/** File tree + README excerpt (plain text — never rendered as HTML), and the seller's preview images when given. */
export function PreviewPanel({ lang, preview, assetId, images, pages, workflow, pdf, live }: {
  lang: Lang; preview?: Preview | null; assetId?: string;
  /** The image tab: how many approved images, and what to show (AssetImageGrid). Left out with none. */
  images?: { count: number; node: React.ReactNode };
  /** Published watermarked pages and workflow diagram (usePreviewTabs). Left out with none. */
  pages?: { count: number; node: React.ReactNode };
  workflow?: { count: number; node: React.ReactNode };
  /** Published watermarked pages of a PDF in the bundle (PE-1 Part D). */
  pdf?: { count: number; node: React.ReactNode };
  /** A published interactive site preview (PE-2 Part B). */
  live?: { node: React.ReactNode };
}) {
  const [tab, setTab] = useState<'tree' | 'readme' | 'images' | 'pages' | 'workflow' | 'document' | 'live'>('tree');
  const [showAll, setShowAll] = useState(false);
  if (!preview) {
    return <EmptyState icon={FileText} title={t(lang, 'Chưa có bản xem trước', 'No preview yet')} body={t(lang, 'Bản xem trước được tạo sau khi gói qua bước quét.', 'The preview is generated once the bundle passes scanning.')} />;
  }
  const tree = showAll ? preview.tree : preview.tree.slice(0, 40);
  const langs = Object.entries(preview.languages).sort((a, b) => b[1] - a[1]);
  const langTotal = langs.reduce((s, [, n]) => s + n, 0) || 1;
  const top = langs.slice(0, 5);

  return (
    <section className={`${card} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
        <Segmented
          id={`preview-${assetId ?? 'x'}`}
          ariaLabel={t(lang, 'Bản xem trước', 'Preview')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'tree', label: <span className="inline-flex items-center gap-1.5"><Folder className="w-3.5 h-3.5" strokeWidth={2} />{t(lang, 'Cấu trúc', 'Files')} <span className="font-mono text-slate-400">{preview.tree.length}</span></span> },
            { value: 'readme', label: <span className="inline-flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" strokeWidth={2} />README</span> },
            ...(images?.count ? [{ value: 'images' as const, label: <span className="inline-flex items-center gap-1.5"><ImageIcon className="w-3.5 h-3.5" strokeWidth={2} />Preview <span className="font-mono text-slate-400">{images.count}</span></span> }] : []),
            ...(pages?.count ? [{ value: 'pages' as const, label: <span className="inline-flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5" strokeWidth={2} />{t(lang, 'Trang', 'Pages')} <span className="font-mono text-slate-400">{pages.count}</span></span> }] : []),
            ...(workflow?.count ? [{ value: 'workflow' as const, label: <span className="inline-flex items-center gap-1.5"><Workflow className="w-3.5 h-3.5" strokeWidth={2} />Workflow <span className="font-mono text-slate-400">{workflow.count}</span></span> }] : []),
            ...(pdf?.count ? [{ value: 'document' as const, label: <span className="inline-flex items-center gap-1.5"><ScrollText className="w-3.5 h-3.5" strokeWidth={2} />{t(lang, 'Tài liệu', 'Document')} <span className="font-mono text-slate-400">{pdf.count}</span></span> }] : []),
            ...(live ? [{ value: 'live' as const, label: <span className="inline-flex items-center gap-1.5"><MonitorPlay className="w-3.5 h-3.5" strokeWidth={2} />{t(lang, 'Chạy thử', 'Live preview')}</span> }] : []),
          ]}
        />
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
          <Lock className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Mã nguồn gốc được mã hoá — đây chỉ là bản xem trước', 'Source is encrypted — this is a preview only')}
        </span>
      </div>

      {top.length > 0 && (
        <div className="px-5 pt-4 space-y-2">
          <div className="flex h-1.5 rounded-full overflow-hidden bg-slate-100 dark:bg-white/[0.05]">
            {top.map(([ext, n], i) => (
              <span key={ext} className="h-full bg-brand-cobalt" style={{ width: `${(n / langTotal) * 100}%`, opacity: 1 - i * 0.18 }} />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
            {top.map(([ext, n], i) => (
              <span key={ext} className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-brand-cobalt" style={{ opacity: 1 - i * 0.18 }} />
                <span className="font-mono">.{ext}</span>
                <span className="tabular-nums">{((n / langTotal) * 100).toFixed(1)}%</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 border-t border-slate-100 dark:border-white/[0.06] bg-[#FAFBFD] dark:bg-[#0B111C]">
        {tab === 'images' && images ? images.node : tab === 'pages' && pages ? pages.node : tab === 'workflow' && workflow ? workflow.node : tab === 'document' && pdf ? pdf.node : tab === 'live' && live ? live.node : tab === 'tree' ? (
          <>
            <ul className="font-mono text-[12px] max-h-[26rem] overflow-auto divide-y divide-slate-100/70 dark:divide-white/[0.03]">
              {tree.map((f) => {
                const cut = f.path.lastIndexOf('/') + 1;
                return (
                  <li key={f.path} className="flex items-center justify-between gap-4 px-5 py-1.5 hover:bg-white dark:hover:bg-white/[0.02]">
                    <span className="truncate">
                      <span className="text-slate-400">{f.path.slice(0, cut)}</span>
                      <span className="text-[#0A2540] dark:text-slate-200">{f.path.slice(cut)}</span>
                    </span>
                    <span className="text-slate-400 tabular-nums shrink-0">{formatBytes(f.size)}</span>
                  </li>
                );
              })}
            </ul>
            {preview.tree.length > 40 && !showAll && (
              <div className="px-5 py-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  onClick={() => {
                    setShowAll(true);
                    if (assetId) track(assetId, 'preview_click');
                  }}
                  className="text-[13px] font-semibold text-brand-cobalt hover:underline cursor-pointer"
                >
                  {t(lang, `Xem tất cả ${preview.tree.length} file`, `Show all ${preview.tree.length} files`)}
                </button>
              </div>
            )}
          </>
        ) : preview.readme ? (
          <div>
            <p className="px-5 pt-3 text-[11px] font-mono text-slate-400">{preview.readme.path}</p>
            <pre className="px-5 pb-5 pt-2 text-[13px] leading-relaxed whitespace-pre-wrap break-words text-slate-700 dark:text-slate-300 max-h-[26rem] overflow-auto font-mono">
              {preview.readme.text}
            </pre>
          </div>
        ) : (
          <p className="px-5 py-8 text-sm text-slate-500">{t(lang, 'Gói này không có README.', 'This bundle has no README.')}</p>
        )}
      </div>
    </section>
  );
}

/* ---------- chain ---------- */

export function TxStatus({ lang, hash, explorer }: { lang: Lang; hash?: `0x${string}`; explorer: string }) {
  const { isLoading, isSuccess, isError } = useWaitForTransactionReceipt({ hash });
  if (!hash) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-white/[0.08] px-4 py-3 text-[13px] font-medium">
      {isLoading && <><Loader2 className="w-4 h-4 animate-spin text-brand-cobalt" /> {t(lang, 'Đang chờ giao dịch được xác nhận…', 'Waiting for confirmation…')}</>}
      {isSuccess && <><CheckCircle2 className="w-4 h-4 text-emerald-600" /> {t(lang, 'Giao dịch đã được xác nhận', 'Transaction confirmed')}</>}
      {isError && <><XCircle className="w-4 h-4 text-rose-600" /> {t(lang, 'Giao dịch thất bại', 'Transaction failed')}</>}
      <a href={`${explorer}/tx/${hash}`} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 font-semibold text-brand-cobalt hover:underline">
        Snowtrace <ExternalLink className="w-3.5 h-3.5" />
      </a>
    </div>
  );
}

// One quiet reconnect at a time for the whole page (every gate shares it).
let reconnecting: Promise<void> | null = null;

/**
 * Makes sure the account's primary wallet is connected, on the right chain and
 * carried by the access token (asset-service needs the signed wallet). A
 * primary Prova (Privy) wallet connects through its own connector, no browser
 * extension needed; any other wallet through the connector of its linked brand,
 * and reconnects by itself after a reload when that wallet still trusts the site.
 */
export function useWalletGate() {
  const { address, chainId, isConnected, connector: activeConnector } = useAccount();
  const { connectAsync, connectors } = useConnect();
  const { switchAccountAsync } = useSwitchAccount();
  const { switchChainAsync } = useSwitchChain();
  const { signMessageAsync } = useSignMessage();
  const session = useSession();

  const sessionWallet = session?.wallet?.toLowerCase();
  const ready = !!sessionWallet && isConnected && address?.toLowerCase() === sessionWallet;

  async function connect(connector: (typeof connectors)[number], { quiet = false } = {}): Promise<`0x${string}`> {
    try {
      return (await connectAsync({ connector, chainId: quiet ? undefined : CHAIN.id })).accounts[0];
    } catch (e) {
      // Connected earlier but not the current connection: make it current.
      if ((e as Error).name !== 'ConnectorAlreadyConnectedError') throw e;
      return (await switchAccountAsync({ connector })).accounts[0];
    }
  }

  /** The connector that holds `target`: the Prova wallet, the linked extension brand, else the generic one. */
  function connectorFor(target: string | undefined) {
    const embedded = privyWalletAddress();
    const kind = target ? session?.walletInfo?.[target]?.type : undefined;
    if (target && (target === embedded || kind === 'embedded')) return connectors.find((c) => c.id === PRIVY_CONNECTOR_ID);
    const brand = kind && kind !== 'embedded' ? pickWallets(connectors).find((p) => p.wallet.id === kind)?.connector : undefined;
    return brand ?? connectors[0];
  }

  // After a reload, or back on an idle tab, quietly reconnect the primary wallet
  // when its wallet already trusts this site (eth_accounts, no popup). A locked or
  // disconnected wallet reports no account, so the gate's button stays the way in.
  useEffect(() => {
    if (!sessionWallet || ready) return;
    let live = true;
    const tryReconnect = async () => {
      const connector = connectorFor(sessionWallet);
      if (!live || !connector || reconnecting) return;
      const run = (async () => {
        if (!(await connector.isAuthorized())) return;
        const accounts = (await connector.getAccounts()).map((a) => a.toLowerCase());
        if (!accounts.includes(sessionWallet)) return;
        await connect(connector, { quiet: true }); // the chain switch, if any, waits for the user's click
      })()
        .catch(() => {}) // stays on the gate's button
        .finally(() => { if (reconnecting === run) reconnecting = null; });
      reconnecting = run;
    };
    void tryReconnect();
    const onVisible = () => document.visibilityState === 'visible' && void tryReconnect();
    document.addEventListener('visibilitychange', onVisible);
    // The Prova wallet's provider arrives a moment after Privy restores its session.
    const retry = setTimeout(() => void tryReconnect(), 1500);
    return () => {
      live = false;
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- connect/connectorFor read the latest render
  }, [sessionWallet, ready, connectors]);

  const walletNotFound = () => new ApiError(0, 'WALLET_NOT_FOUND',
    "This account's wallet is not available in this window. Open the browser that has it, or reload the page and try again.");

  async function ensure(): Promise<`0x${string}`> {
    const embedded = privyWalletAddress();
    // The token's wallet, or the attached Prova wallet a refreshed token will carry.
    const target = sessionWallet ?? (embedded && session?.wallets.includes(embedded) ? embedded : undefined);
    const connector = connectorFor(target) || connectors[0];
    let addr = address;
    let used = activeConnector;
    if (!isConnected || !addr || (target && addr.toLowerCase() !== target)) {
      if (!connector) throw new Error('No browser wallet found. Install MetaMask.');
      if (connector.id === PRIVY_CONNECTOR_ID && !(await whenPrivyProvider())) throw walletNotFound();
      try {
        addr = await connect(connector);
      } catch (e) {
        throw (e as Error).name === 'ProviderNotFoundError' ? walletNotFound() : e;
      }
      used = connector;
    }
    if (chainId !== CHAIN.id) await switchChainAsync({ chainId: CHAIN.id });
    await ensureWalletSession(addr, CHAIN.id, (message) => signMessageAsync({ message, account: addr }), used && walletBrandForConnector(used.id));
    return addr;
  }

  /** The account's wallet for actions that send nothing from this browser: the token already proves it. */
  async function accountWallet(): Promise<`0x${string}`> {
    return (sessionWallet as `0x${string}` | undefined) ?? ensure();
  }
  return { ready, address, ensure, accountWallet };
}

export function WalletGate({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  const gate = useWalletGate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  if (gate.ready) return <>{children}</>;
  const points = [
    t(lang, 'Tài sản được đăng ký dưới tên chính ví của bạn — nền tảng không giữ khoá.', 'Assets are registered to your own wallet — the platform holds no keys.'),
    t(lang, 'Bước này chỉ ký một tin nhắn: không giao dịch, không phí.', 'This step only signs a message: no transaction, no fee.'),
    t(lang, `Mạng: ${CHAIN.name}.`, `Network: ${CHAIN.name}.`),
  ];
  return (
    <div className={`${card} max-w-2xl mx-auto p-6 md:p-8 grid md:grid-cols-[auto_1fr] gap-6`}>
      <div className="w-12 h-12 rounded-2xl grid place-items-center bg-blue-50 dark:bg-brand-cobalt/10 text-brand-cobalt">
        <Wallet className="w-5 h-5" strokeWidth={1.75} />
      </div>
      <div className="space-y-4">
        <div className="space-y-1">
          <p className={`text-lg font-bold ${heading}`}>{t(lang, 'Kết nối ví đã xác thực', 'Connect a verified wallet')}</p>
          <p className="text-sm text-slate-500">{t(lang, 'Cần thiết để chứng minh bạn là chủ sở hữu tài sản.', 'Needed to prove you own the asset.')}</p>
        </div>
        <ul className="space-y-2">
          {points.map((p) => (
            <li key={p} className="flex gap-2 text-[13px] text-slate-600 dark:text-slate-300">
              <Check className="w-4 h-4 mt-0.5 text-emerald-600 shrink-0" strokeWidth={2} /> {p}
            </li>
          ))}
        </ul>
        {!!err && <ErrorBox lang={lang} error={err} />}
        <Button
          size="lg"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await gate.ensure();
            } catch (e) {
              setErr(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Wallet className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Kết nối & xác thực ví', 'Connect & verify wallet')}
        </Button>
      </div>
    </div>
  );
}

/**
 * PASSED → register(): fetch the attestation, let the seller's own wallet send
 * the tx, report the hash; blockchain-service verifies the receipt.
 */
export interface RegistrationControls {
  step: 'idle' | 'attestation' | 'wallet' | 'reporting';
  address?: `0x${string}`;
  hash?: `0x${string}`;
  onRegister: () => Promise<void>;
}

export function RegisterOnChain({ lang, asset, onSubmitted, render }: {
  lang: Lang; asset: Asset; onSubmitted?: () => void;
  render?: (controls: RegistrationControls) => React.ReactNode;
}) {
  const { writeContractAsync } = useWriteContract();
  const { address } = useAccount();
  const { submitTx } = useAssetMutations();
  const [params, setParams] = useState<RegisterParams | null>(null);
  const [hash, setHash] = useState<`0x${string}`>();
  const [step, setStep] = useState<'idle' | 'attestation' | 'wallet' | 'reporting'>('idle');
  const [err, setErr] = useState<unknown>(null);

  async function run() {
    setErr(null);
    try {
      setStep('attestation');
      const p = await fetchRegisterParams(asset.id);
      setParams(p);
      if (p.chain_id !== CHAIN.id) throw new Error(`Unsupported chain ${p.chain_id}`);
      if (address?.toLowerCase() !== p.expected_signer.toLowerCase()) {
        throw new Error(t(lang, `Hãy chọn ví ${shortAddress(p.expected_signer)} trong MetaMask.`, `Select wallet ${shortAddress(p.expected_signer)} in MetaMask.`));
      }
      setStep('wallet');
      const a = p.args;
      const tx = await writeContractAsync({
        address: p.contract,
        abi: assetRegistryAbi,
        functionName: 'register',
        chainId: CHAIN.id,
        args: [a.assetId, a.owner, a.contentHash, a.fingerprintRoot, a.cid, a.salt, BigInt(a.nonce), BigInt(a.deadline), a.attestation],
      });
      setHash(tx);
      setStep('reporting');
      await submitTx.mutateAsync({ id: asset.id, txHash: tx });
      onSubmitted?.();
    } catch (e) {
      setErr(e);
    } finally {
      setStep('idle');
    }
  }

  const stages: { key: typeof step; text: string }[] = [
    { key: 'attestation', text: t(lang, 'Nền tảng ký xác nhận gói đã qua quy trình tải lên', 'Platform signs that the bundle went through the upload process') },
    { key: 'wallet', text: t(lang, 'Bạn xác nhận giao dịch register() trong ví', 'You confirm register() in your wallet') },
    { key: 'reporting', text: t(lang, 'Hệ thống kiểm tra biên nhận trên chain', 'We verify the receipt on-chain') },
  ];
  const activeIdx = stages.findIndex((s) => s.key === step);

  if (render) return <WalletGate lang={lang}>
    {render({ step, address, hash, onRegister: run })}
    {!!err && <ErrorBox lang={lang} error={err} />}
    <TxStatus lang={lang} hash={hash} explorer={params?.explorer_base ?? 'https://testnet.snowtrace.io'} />
  </WalletGate>;

  return (
    <WalletGate lang={lang}>
      <section className={`${card} p-6 md:p-8 grid md:grid-cols-[1fr_auto] gap-6 items-start`}>
        <div className="space-y-4">
          <div className="space-y-1">
            <p className={eyebrow}>{t(lang, 'Bước cuối', 'Final step')}</p>
            <h3 className={`text-xl font-bold ${heading}`}>{t(lang, 'Đăng ký quyền sở hữu on-chain', 'Register ownership on-chain')}</h3>
            <p className="text-sm text-slate-500 max-w-[58ch]">
              {t(
                lang,
                'Ví của bạn gửi giao dịch lên AssetRegistry (cần một ít AVAX Fuji làm gas). Chủ sở hữu on-chain là chính ví của bạn — nền tảng không giữ khoá.',
                'Your wallet sends the transaction to AssetRegistry (needs a little Fuji AVAX for gas). The on-chain owner is your own wallet — the platform holds no keys.',
              )}
            </p>
          </div>
          <ol className="space-y-2">
            {stages.map((s, i) => (
              <li key={s.key} className="flex items-center gap-3 text-[13px]">
                <span className={`w-6 h-6 rounded-full grid place-items-center text-[11px] font-bold border ${
                  i < activeIdx ? 'bg-emerald-500 border-emerald-500 text-white' : i === activeIdx ? 'border-brand-cobalt text-brand-cobalt' : 'border-slate-200 dark:border-white/10 text-slate-400'
                }`}>
                  {i === activeIdx ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : i < activeIdx ? <Check className="w-3.5 h-3.5" /> : i + 1}
                </span>
                <span className={i === activeIdx ? `font-semibold ${heading}` : 'text-slate-500'}>{s.text}</span>
              </li>
            ))}
          </ol>
          <ReasonCard lang={lang} asset={asset} />
          {!!err && <ErrorBox lang={lang} error={err} />}
          <TxStatus lang={lang} hash={hash} explorer={params?.explorer_base ?? 'https://testnet.snowtrace.io'} />
        </div>
        <Button size="lg" onClick={run} loading={step !== 'idle'} className="w-full md:w-auto">
          <ShieldCheck className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Đăng ký on-chain', 'Register on-chain')}
        </Button>
      </section>
    </WalletGate>
  );
}

/** Picker over the caller's own assets (for edit / list / analytics / new version). */
export function MyAssetPicker({
  lang, value, onChange, filter,
}: { lang: Lang; value?: string; onChange: (id: string) => void; filter?: (a: Asset) => boolean }) {
  const q = useMyAssets();
  const items = (q.data?.pages.flatMap((p) => p.items) ?? []).filter(filter ?? (() => true));
  if (q.isLoading) return <Shimmer className="h-11" />;
  if (q.error) return <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />;
  if (items.length === 0) {
    return <EmptyState title={t(lang, 'Chưa có tài sản phù hợp', 'No matching assets yet')} body={t(lang, 'Tài sản cần hoàn tất đăng ký on-chain trước khi dùng tính năng này.', 'Assets must finish on-chain registration before using this.')} />;
  }
  return (
    <Field label={t(lang, 'Tài sản', 'Asset')}>
      <select className={input} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>{t(lang, '— Chọn tài sản —', '— Choose an asset —')}</option>
        {items.map((a) => (
          <option key={a.id} value={a.id}>
            {a.title} · v{a.version} · {statusText(lang, a.status)}{a.sale_status === 'LISTED' ? ` · ${t(lang, 'Đang bán', 'Listed')}` : ''}
          </option>
        ))}
      </select>
    </Field>
  );
}
