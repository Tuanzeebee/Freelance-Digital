'use client';
// Shared building blocks for the marketplace views (real API data only).
import React, { useState } from 'react';
import {
  AlertCircle, CheckCircle2, ExternalLink, FileText, Folder, Loader2, RefreshCw, ShieldCheck, Wallet, XCircle,
} from 'lucide-react';
import { useAccount, useConnect, useSignMessage, useSwitchChain, useWaitForTransactionReceipt, useWriteContract } from 'wagmi';

import { errorMessage } from '@/lib/api';
import {
  Asset, AssetStatus, fetchRegisterParams, Preview, PublicAsset, RegisterParams, track, useAssetMutations, useMyAssets,
} from '@/lib/assets';
import { formatAVAX, formatVND, shortAddress } from '@/lib/format';
import { assetRegistryAbi } from '@/lib/registry';
import { ensureWalletSession, useSession } from '@/lib/session';
import { CHAIN } from '@/lib/wagmi';

export type Lang = 'VN' | 'EN';
export const t = (lang: Lang, vn: string, en: string) => (lang === 'VN' ? vn : en);

export const card = 'rounded-2xl bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800';
export const input =
  'w-full px-4 py-2.5 text-xs bg-white dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-xl focus:border-blue-600 focus:outline-none transition-colors text-slate-900 dark:text-white';
export const label = 'block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5';

export function Button({
  variant = 'primary', loading, children, className = '', ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger'; loading?: boolean }) {
  const styles = {
    primary: 'bg-blue-600 text-white hover:bg-blue-700 shadow-md shadow-blue-500/10',
    secondary: 'bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-600',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
  }[variant];
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={`px-5 py-2.5 text-xs font-extrabold rounded-xl inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${styles} ${className}`}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
      {children}
    </button>
  );
}

export function ErrorBox({ lang, error, onRetry }: { lang: Lang; error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 p-4 rounded-xl bg-rose-500/5 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold">
      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
      <span className="flex-1">{errorMessage(error, lang)}</span>
      {onRetry && (
        <button onClick={onRetry} className="inline-flex items-center gap-1 font-extrabold hover:underline cursor-pointer">
          <RefreshCw className="w-3.5 h-3.5" /> {t(lang, 'Thử lại', 'Retry')}
        </button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className={`${card} p-10 text-center text-xs font-semibold text-slate-500`}>{children}</div>;
}

export function GridSkeleton({ n = 6 }: { n?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5" aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={`${card} h-56 animate-pulse`} />
      ))}
    </div>
  );
}

const statusStyle: Record<AssetStatus, string> = {
  DRAFT: 'bg-slate-500/10 text-slate-500',
  PENDING: 'bg-amber-500/10 text-amber-600',
  DETECTING: 'bg-amber-500/10 text-amber-600',
  PASSED: 'bg-blue-500/10 text-blue-600',
  HOLD: 'bg-orange-500/10 text-orange-600',
  REJECTED: 'bg-rose-500/10 text-rose-600',
  FAILED: 'bg-rose-500/10 text-rose-600',
  UPLOAD_FAILED: 'bg-rose-500/10 text-rose-600',
  REGISTERING: 'bg-indigo-500/10 text-indigo-600',
  REGISTERED: 'bg-emerald-500/10 text-emerald-600',
  ABANDONED: 'bg-slate-500/10 text-slate-500',
};

export const statusText = (lang: Lang, s: AssetStatus) =>
  ({
    DRAFT: t(lang, 'Nháp – chưa tải file', 'Draft – no file yet'),
    PENDING: t(lang, 'Đang kiểm tra file', 'Checking file'),
    DETECTING: t(lang, 'AI đang kiểm định', 'AI verification'),
    PASSED: t(lang, 'Đạt – chờ đăng ký on-chain', 'Passed – ready to register'),
    HOLD: t(lang, 'Chờ kiểm duyệt viên', 'Waiting for moderator'),
    REJECTED: t(lang, 'Bị từ chối', 'Rejected'),
    FAILED: t(lang, 'Kiểm định lỗi', 'Verification error'),
    UPLOAD_FAILED: t(lang, 'File không hợp lệ', 'Invalid upload'),
    REGISTERING: t(lang, 'Đang xác minh giao dịch', 'Verifying transaction'),
    REGISTERED: t(lang, 'Đã đăng ký on-chain', 'Registered on-chain'),
    ABANDONED: t(lang, 'Đã huỷ', 'Abandoned'),
  })[s];

export function StatusBadge({ lang, status }: { lang: Lang; status: AssetStatus }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider ${statusStyle[status]}`}>
      {statusText(lang, status)}
    </span>
  );
}

export const assetTypeLabel = (lang: Lang, type: string) =>
  ({
    source_code: 'Source code',
    template_web: t(lang, 'Template web', 'Web template'),
    mobile_app: t(lang, 'Ứng dụng di động', 'Mobile app'),
    workflow: 'Workflow',
  })[type] ?? type;

export function Price({ vnd, wei, size = 'sm' }: { vnd: number | null; wei: string | null; size?: 'sm' | 'lg' }) {
  return (
    <div className="leading-tight">
      <div className={`${size === 'lg' ? 'text-2xl' : 'text-sm'} font-extrabold text-slate-900 dark:text-white`}>{formatVND(vnd)}</div>
      <div className={`${size === 'lg' ? 'text-sm' : 'text-[10px]'} font-bold text-slate-500`}>{formatAVAX(wei)}</div>
    </div>
  );
}

export function AssetCard({ lang, asset, onOpen }: { lang: Lang; asset: PublicAsset; onOpen: (id: string) => void }) {
  return (
    <button
      onClick={() => onOpen(asset.id)}
      className={`${card} text-left p-5 flex flex-col gap-3 hover:border-blue-600 hover:shadow-lg transition-all cursor-pointer`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[9px] font-extrabold uppercase tracking-wider">
          {assetTypeLabel(lang, asset.asset_type)}
        </span>
        {asset.onchain_asset_id && (
          <span className="inline-flex items-center gap-1 text-[9px] font-extrabold text-emerald-600">
            <ShieldCheck className="w-3 h-3" /> On-chain
          </span>
        )}
      </div>
      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white line-clamp-2">{asset.title}</h3>
      {asset.description && <p className="text-xs text-slate-500 line-clamp-2">{asset.description}</p>}
      <div className="flex flex-wrap gap-1">
        {asset.tags.slice(0, 4).map((tag) => (
          <span key={tag} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500">#{tag}</span>
        ))}
      </div>
      <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex items-end justify-between">
        <Price vnd={asset.price_vnd} wei={asset.price_avax_wei} />
        <span className="text-[10px] font-mono text-slate-400">{shortAddress(asset.seller_wallet)}</span>
      </div>
    </button>
  );
}

/** File tree + README excerpt (plain text — never rendered as HTML). */
export function PreviewPanel({ lang, preview, assetId }: { lang: Lang; preview?: Preview | null; assetId?: string }) {
  const [showAll, setShowAll] = useState(false);
  if (!preview) return <Empty>{t(lang, 'Chưa có preview.', 'No preview yet.')}</Empty>;
  const tree = showAll ? preview.tree : preview.tree.slice(0, 30);
  const langs = Object.entries(preview.languages).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return (
    <div className="grid lg:grid-cols-2 gap-5">
      <div className={`${card} p-5`}>
        <h4 className="text-xs font-extrabold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
          <Folder className="w-4 h-4 text-blue-600" /> {t(lang, 'Cấu trúc thư mục', 'File tree')} ({preview.tree.length})
        </h4>
        <ul className="font-mono text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5 max-h-80 overflow-auto">
          {tree.map((f) => (
            <li key={f.path} className="flex justify-between gap-4">
              <span className="truncate">{f.path}</span>
              <span className="text-slate-400 shrink-0">{f.size} B</span>
            </li>
          ))}
        </ul>
        {preview.tree.length > 30 && !showAll && (
          <button
            onClick={() => {
              setShowAll(true);
              if (assetId) track(assetId, 'preview_click');
            }}
            className="mt-2 text-[11px] font-extrabold text-blue-600 hover:underline cursor-pointer"
          >
            {t(lang, `Xem tất cả ${preview.tree.length} file`, `Show all ${preview.tree.length} files`)}
          </button>
        )}
        {langs.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-4">
            {langs.map(([ext, n]) => (
              <span key={ext} className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 text-[10px] font-bold">.{ext} × {n}</span>
            ))}
          </div>
        )}
      </div>
      <div className={`${card} p-5`}>
        <h4 className="text-xs font-extrabold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
          <FileText className="w-4 h-4 text-blue-600" /> {preview.readme?.path ?? 'README'}
        </h4>
        {preview.readme ? (
          <pre className="text-[11px] whitespace-pre-wrap break-words text-slate-600 dark:text-slate-300 max-h-80 overflow-auto font-mono">
            {preview.readme.text}
          </pre>
        ) : (
          <p className="text-xs text-slate-500">{t(lang, 'Gói này không có README.', 'This bundle has no README.')}</p>
        )}
      </div>
    </div>
  );
}

export function TxStatus({ lang, hash, explorer }: { lang: Lang; hash?: `0x${string}`; explorer: string }) {
  const { isLoading, isSuccess, isError } = useWaitForTransactionReceipt({ hash });
  if (!hash) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs font-semibold">
      {isLoading && <><Loader2 className="w-4 h-4 animate-spin text-blue-600" /> {t(lang, 'Đang chờ giao dịch được xác nhận…', 'Waiting for confirmation…')}</>}
      {isSuccess && <><CheckCircle2 className="w-4 h-4 text-emerald-600" /> {t(lang, 'Giao dịch đã được đào', 'Transaction mined')}</>}
      {isError && <><XCircle className="w-4 h-4 text-rose-600" /> {t(lang, 'Giao dịch thất bại', 'Transaction failed')}</>}
      <a href={`${explorer}/tx/${hash}`} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-blue-600 hover:underline">
        Snowtrace <ExternalLink className="w-3 h-3" />
      </a>
    </div>
  );
}

/**
 * Makes sure a wallet is connected, on the right chain, linked to this account
 * and carried by the access token (asset-service needs the signed wallet).
 */
export function useWalletGate() {
  const { address, chainId, isConnected } = useAccount();
  const { connectAsync, connectors } = useConnect();
  const { switchChainAsync } = useSwitchChain();
  const { signMessageAsync } = useSignMessage();
  const session = useSession();

  const ready = !!session?.wallet && isConnected && address?.toLowerCase() === session.wallet.toLowerCase();

  async function ensure(): Promise<`0x${string}`> {
    let addr = address;
    if (!isConnected || !addr) {
      const injected = connectors[0];
      if (!injected) throw new Error('No browser wallet found. Install MetaMask.');
      const res = await connectAsync({ connector: injected, chainId: CHAIN.id });
      addr = res.accounts[0];
    }
    if (chainId !== CHAIN.id) await switchChainAsync({ chainId: CHAIN.id });
    await ensureWalletSession(addr, CHAIN.id, (message) => signMessageAsync({ message, account: addr }));
    return addr;
  }
  return { ready, address, sessionWallet: session?.wallet, ensure };
}

export function WalletGate({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  const gate = useWalletGate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  if (gate.ready) return <>{children}</>;
  return (
    <div className={`${card} p-6 space-y-4`}>
      <div className="flex items-start gap-3">
        <Wallet className="w-5 h-5 text-blue-600 mt-0.5" />
        <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
          <p className="font-extrabold text-slate-900 dark:text-white">{t(lang, 'Cần ví đã xác thực', 'Verified wallet required')}</p>
          <p>
            {t(
              lang,
              'Tài sản được đăng ký on-chain dưới tên ví của bạn. Hãy kết nối ví (Avalanche Fuji), ký để liên kết với tài khoản và đăng nhập lại bằng ví. Không có giao dịch hay phí nào ở bước này.',
              'Assets are registered on-chain to your own wallet. Connect it (Avalanche Fuji), sign to link it to your account and re-authenticate with it. No transaction or fee at this step.',
            )}
          </p>
          {gate.address && gate.sessionWallet && (
            <p className="text-amber-600">
              {t(lang, 'Ví đang kết nối khác ví trong phiên:', 'Connected wallet differs from session wallet:')} {shortAddress(gate.address)} ≠ {shortAddress(gate.sessionWallet)}
            </p>
          )}
        </div>
      </div>
      {!!err && <ErrorBox lang={lang} error={err} />}
      <Button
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
        <Wallet className="w-4 h-4" /> {t(lang, 'Kết nối & xác thực ví', 'Connect & verify wallet')}
      </Button>
    </div>
  );
}

/**
 * PASSED → register(): fetch the attestation, let the seller's own wallet send
 * the tx, report the hash; blockchain-service verifies the receipt.
 */
export function RegisterOnChain({ lang, asset, onSubmitted }: { lang: Lang; asset: Asset; onSubmitted?: () => void }) {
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

  const busyLabel = {
    idle: '',
    attestation: t(lang, 'Đang lấy chữ ký xác nhận…', 'Getting attestation…'),
    wallet: t(lang, 'Xác nhận trong ví…', 'Confirm in your wallet…'),
    reporting: t(lang, 'Đang gửi mã giao dịch…', 'Reporting transaction…'),
  }[step];

  return (
    <WalletGate lang={lang}>
      <div className={`${card} p-6 space-y-4`}>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          {t(
            lang,
            'Ví của bạn sẽ gửi giao dịch register() lên AssetRegistry (cần một ít AVAX Fuji làm gas). Chủ sở hữu on-chain là chính ví của bạn — nền tảng không giữ khoá.',
            'Your wallet sends register() to AssetRegistry (needs a little Fuji AVAX for gas). The on-chain owner is your own wallet — the platform holds no keys.',
          )}
        </p>
        {asset.status_reason?.startsWith('REGISTRATION_FAILED') && <ErrorBox lang={lang} error={new Error(asset.status_reason)} />}
        {!!err && <ErrorBox lang={lang} error={err} />}
        <Button onClick={run} loading={step !== 'idle'}>
          <ShieldCheck className="w-4 h-4" /> {step !== 'idle' ? busyLabel : t(lang, 'Đăng ký on-chain', 'Register on-chain')}
        </Button>
        <TxStatus lang={lang} hash={hash} explorer={params?.explorer_base ?? 'https://testnet.snowtrace.io'} />
      </div>
    </WalletGate>
  );
}

/** Picker over the caller's own assets (for edit / list / analytics / new version). */
export function MyAssetPicker({
  lang, value, onChange, filter,
}: { lang: Lang; value?: string; onChange: (id: string) => void; filter?: (a: Asset) => boolean }) {
  const q = useMyAssets();
  const items = (q.data?.pages.flatMap((p) => p.items) ?? []).filter(filter ?? (() => true));
  if (q.isLoading) return <div className={`${card} h-12 animate-pulse`} />;
  if (q.error) return <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />;
  if (items.length === 0) return <Empty>{t(lang, 'Bạn chưa có tài sản phù hợp.', 'No matching assets yet.')}</Empty>;
  return (
    <select className={input} value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-label={t(lang, 'Chọn tài sản', 'Choose asset')}>
      <option value="" disabled>{t(lang, '— Chọn tài sản —', '— Choose an asset —')}</option>
      {items.map((a) => (
        <option key={a.id} value={a.id}>
          {a.title} · {statusText(lang, a.status)}{a.sale_status === 'LISTED' ? ' · LISTED' : ''}
        </option>
      ))}
    </select>
  );
}
