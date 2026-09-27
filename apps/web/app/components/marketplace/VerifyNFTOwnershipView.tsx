'use client';

import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, ExternalLink, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import { useReadContract } from 'wagmi';

import { useOwnership } from '@/lib/assets';
import { formatDate, shortAddress } from '@/lib/format';
import { assetRegistryAbi } from '@/lib/registry';
import { CHAIN } from '@/lib/wagmi';

import { Button, Empty, ErrorBox, Lang, card, input, t } from './ui';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ZERO = '0x0000000000000000000000000000000000000000';

/**
 * DB projection + an independent read of AssetRegistry.verifyOwnership()
 * straight from the chain (the platform is not trusted for this answer).
 */
export function OwnershipCard({ lang, assetId }: { lang: Lang; assetId: string }) {
  const own = useOwnership(assetId);
  const o = own.data;
  const onchain = useReadContract({
    address: o?.contract,
    abi: assetRegistryAbi,
    functionName: 'verifyOwnership',
    args: o?.onchain_asset_id && o.content_hash ? [o.onchain_asset_id, o.content_hash] : undefined,
    chainId: CHAIN.id,
    query: { enabled: !!o?.registered && o.chain_id === CHAIN.id && !!o.contract },
  });

  if (own.isLoading) return <div className={`${card} h-40 animate-pulse`} />;
  if (own.error) return <ErrorBox lang={lang} error={own.error} onRetry={() => own.refetch()} />;
  if (!o?.registered) return <Empty>{t(lang, 'Tài sản chưa được đăng ký on-chain.', 'This asset is not registered on-chain yet.')}</Empty>;

  const [chainOwner, since] = onchain.data ?? [];
  const match = !!chainOwner && chainOwner !== ZERO && chainOwner.toLowerCase() === o.owner_wallet?.toLowerCase();
  const row = (k: string, v: React.ReactNode) => (
    <div className="flex justify-between gap-4 py-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
      <span className="text-slate-500">{k}</span>
      <span className="font-mono text-slate-900 dark:text-white text-right break-all">{v}</span>
    </div>
  );

  return (
    <div className={`${card} p-6 space-y-4`}>
      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-blue-600" /> {t(lang, 'Quyền sở hữu on-chain', 'On-chain ownership')}
      </h3>
      <div className="text-[11px]">
        {row(t(lang, 'Chủ sở hữu', 'Owner'), o.explorer_address_url ? (
          <a className="text-blue-600 hover:underline" href={o.explorer_address_url} target="_blank" rel="noreferrer">{shortAddress(o.owner_wallet)}</a>
        ) : shortAddress(o.owner_wallet))}
        {row('Asset ID', shortAddress(o.onchain_asset_id))}
        {row('Content hash', shortAddress(o.content_hash))}
        {row(t(lang, 'Hợp đồng', 'Contract'), shortAddress(o.contract))}
        {row(t(lang, 'Đăng ký lúc', 'Registered'), formatDate(o.registered_at, lang))}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs font-semibold flex items-center gap-2">
        {o.chain_id !== CHAIN.id ? (
          <span className="text-slate-500">{t(lang, `Chuỗi ${o.chain_id} chưa được hỗ trợ để đối chiếu.`, `Chain ${o.chain_id} is not supported for verification.`)}</span>
        ) : onchain.isLoading ? (
          <><Loader2 className="w-4 h-4 animate-spin text-blue-600" /> {t(lang, 'Đang đọc hợp đồng AssetRegistry…', 'Reading AssetRegistry…')}</>
        ) : onchain.error ? (
          <><XCircle className="w-4 h-4 text-rose-600" /> {t(lang, 'Không đọc được blockchain (RPC).', 'Could not reach the chain (RPC).')}
            <button onClick={() => onchain.refetch()} className="ml-auto text-blue-600 hover:underline cursor-pointer">{t(lang, 'Thử lại', 'Retry')}</button></>
        ) : match ? (
          <><CheckCircle2 className="w-4 h-4 text-emerald-600" /> {t(lang, 'Blockchain xác nhận: ví này sở hữu đúng nội dung này', 'Chain confirms this wallet owns this exact content')}
            {since ? <span className="text-slate-500">· {formatDate(new Date(Number(since) * 1000).toISOString(), lang)}</span> : null}</>
        ) : (
          <><XCircle className="w-4 h-4 text-rose-600" /> {t(lang, 'Blockchain KHÔNG khớp (tranh chấp/thu hồi hoặc sai nội dung)', 'Chain does NOT match (disputed/revoked or different content)')}</>
        )}
      </div>

      {o.explorer_tx_url && (
        <a href={o.explorer_tx_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-extrabold text-blue-600 hover:underline">
          {t(lang, 'Xem giao dịch trên Snowtrace', 'View transaction on Snowtrace')} <ExternalLink className="w-3 h-3" />
        </a>
      )}
    </div>
  );
}

interface VerifyNFTOwnershipViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  assetId?: string;
  onBack: () => void;
}

export default function VerifyNFTOwnershipView({ lang, assetId, onBack }: VerifyNFTOwnershipViewProps) {
  const [draft, setDraft] = useState(assetId ?? '');
  const [id, setId] = useState(assetId && UUID.test(assetId) ? assetId : '');
  const bad = draft !== '' && !UUID.test(draft.trim());

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <button onClick={onBack} className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-500 hover:text-blue-600 cursor-pointer">
        <ArrowLeft className="w-4 h-4" /> {t(lang, 'Quay lại', 'Back')}
      </button>
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">{t(lang, 'Xác minh quyền sở hữu', 'Verify ownership')}</h1>
        <p className="text-xs text-slate-500 mt-1">
          {t(lang, 'Đối chiếu dữ liệu nền tảng với hợp đồng AssetRegistry trên Avalanche.', 'Cross-check platform data against the AssetRegistry contract on Avalanche.')}
        </p>
      </div>
      <form
        className={`${card} p-4 flex gap-2`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!bad) setId(draft.trim());
        }}
      >
        <input className={input} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t(lang, 'Mã tài sản (UUID)', 'Asset ID (UUID)')} aria-invalid={bad} />
        <Button type="submit" disabled={bad || !draft}>{t(lang, 'Xác minh', 'Verify')}</Button>
      </form>
      {bad && <p className="text-xs text-rose-600 font-semibold">{t(lang, 'Mã tài sản không hợp lệ.', 'Invalid asset ID.')}</p>}
      {id && <OwnershipCard key={id} lang={lang} assetId={id} />}
    </div>
  );
}
