'use client';

import React, { useState } from 'react';
import { CircleHelp, ExternalLink, Loader2, SearchCheck, ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { avalancheFuji as CHAIN } from 'viem/chains';

import { useOwnership } from '@/lib/assets';
import { formatDate, shortAddress } from '@/lib/format';
import { readOwnership } from '@/lib/registry';

import {
  BackLink, Button, CopyValue, EmptyState, ErrorBox, Lang, PageHeader, Shimmer, WalletAvatar, card, heading, input, t,
} from './ui';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ZERO = '0x0000000000000000000000000000000000000000';

type Verdict = 'checking' | 'match' | 'mismatch' | 'rpc' | 'unsupported';

const verdictStyle: Record<Verdict, { band: string; icon: React.ElementType; iconCls: string }> = {
  checking: { band: 'bg-slate-50 dark:bg-white/[0.03]', icon: Loader2, iconCls: 'text-brand-cobalt animate-spin' },
  match: { band: 'bg-emerald-50/80 dark:bg-emerald-500/[0.07]', icon: ShieldCheck, iconCls: 'text-emerald-600' },
  mismatch: { band: 'bg-rose-50/80 dark:bg-rose-500/[0.07]', icon: ShieldAlert, iconCls: 'text-rose-600' },
  rpc: { band: 'bg-amber-50/80 dark:bg-amber-500/[0.07]', icon: ShieldQuestion, iconCls: 'text-amber-600' },
  unsupported: { band: 'bg-slate-50 dark:bg-white/[0.03]', icon: ShieldQuestion, iconCls: 'text-slate-500' },
};

/**
 * DB projection + an independent read of AssetRegistry.verifyOwnership()
 * straight from the chain (the platform is not trusted for this answer).
 */
export function OwnershipCard({ lang, assetId, publicLink = true }: { lang: Lang; assetId: string; publicLink?: boolean }) {
  const own = useOwnership(assetId);
  const o = own.data;
  const onchain = useQuery({
    queryKey: ['verifyOwnership', o?.contract, o?.onchain_asset_id, o?.content_hash],
    queryFn: () => readOwnership(o!.contract!, o!.onchain_asset_id!, o!.content_hash!),
    enabled: !!o?.registered && o.chain_id === CHAIN.id && !!o.contract && !!o.onchain_asset_id && !!o.content_hash,
    retry: 1,
  });

  if (own.isLoading) return <Shimmer className="h-72 rounded-[1.25rem]" />;
  if (own.error) return <ErrorBox lang={lang} error={own.error} onRetry={() => own.refetch()} />;
  if (!o?.registered) {
    return (
      <EmptyState
        icon={ShieldQuestion}
        title={t(lang, 'Tài sản chưa được đăng ký on-chain', 'Not registered on-chain yet')}
        body={t(lang, 'Quyền sở hữu chỉ kiểm chứng được sau khi người bán hoàn tất bước đăng ký.', 'Ownership becomes verifiable once the seller completes registration.')}
      />
    );
  }

  const [chainOwner, since] = onchain.data ?? [];
  const match = !!chainOwner && chainOwner !== ZERO && chainOwner.toLowerCase() === o.owner_wallet?.toLowerCase();
  const verdict: Verdict =
    o.chain_id !== CHAIN.id ? 'unsupported' : onchain.isLoading ? 'checking' : onchain.error ? 'rpc' : match ? 'match' : 'mismatch';
  const v = verdictStyle[verdict];
  const title = {
    checking: t(lang, 'Đang đọc hợp đồng AssetRegistry…', 'Reading AssetRegistry…'),
    match: t(lang, 'Bản ghi trên chuỗi khớp với Prova', 'The on-chain record matches Prova’s'),
    mismatch: t(lang, 'Blockchain KHÔNG khớp', 'Chain does NOT match'),
    rpc: t(lang, 'Không đọc được blockchain', 'Could not reach the chain'),
    unsupported: t(lang, `Chuỗi ${o.chain_id} chưa hỗ trợ đối chiếu`, `Chain ${o.chain_id} not supported`),
  }[verdict];
  const body = {
    checking: t(lang, 'Trình duyệt của bạn đang truy vấn trực tiếp mạng Avalanche.', 'Your browser is querying Avalanche directly.'),
    match: t(lang, 'AssetRegistry ghi ví bên dưới gắn với mã băm này. Mã băm do Prova đưa ra: kết quả không kiểm tệp bạn đã tải, không nói ai là tác giả và không nói mã có nguyên bản hay không.', 'AssetRegistry ties the wallet below to this hash. Prova supplies the hash: this does not check a file you downloaded, who the author is or whether the code is original.'),
    mismatch: t(lang, 'Tài sản có thể đang tranh chấp, bị thu hồi hoặc nội dung đã khác.', 'The asset may be disputed, revoked, or the content differs.'),
    rpc: t(lang, 'Nút RPC công khai không phản hồi. Hãy thử lại sau ít phút.', 'The public RPC node did not respond. Try again shortly.'),
    unsupported: t(lang, 'Dữ liệu dưới đây là bản ghi của nền tảng.', 'The data below is the platform record.'),
  }[verdict];

  const rows: { k: string; v: React.ReactNode }[] = [
    { k: 'Asset ID', v: o.onchain_asset_id && <CopyValue lang={lang} value={o.onchain_asset_id} display={shortAddress(o.onchain_asset_id)} /> },
    { k: 'Content hash (SHA-256)', v: o.content_hash && <CopyValue lang={lang} value={o.content_hash} display={shortAddress(o.content_hash)} /> },
    { k: t(lang, 'Hợp đồng', 'Contract'), v: o.contract && <CopyValue lang={lang} value={o.contract} display={shortAddress(o.contract)} /> },
    {
      k: t(lang, 'Đăng ký lúc', 'Registered'),
      v: <span className={`text-[13px] ${heading}`}>{since ? formatDate(new Date(Number(since) * 1000).toISOString(), lang) : formatDate(o.registered_at, lang)}</span>,
    },
    { k: t(lang, 'Mạng', 'Network'), v: <span className={`text-[13px] ${heading}`}>{o.chain_id === CHAIN.id ? CHAIN.name : `Chain ${o.chain_id}`}</span> },
  ];

  return (
    <section className={`${card} overflow-hidden`} aria-live="polite">
      <div className={`px-6 py-5 flex items-start gap-4 border-b border-slate-100 dark:border-white/[0.06] ${v.band}`}>
        <span className="w-11 h-11 rounded-2xl grid place-items-center bg-white dark:bg-white/[0.05] shadow-sm shrink-0">
          <v.icon className={`w-5 h-5 ${v.iconCls}`} strokeWidth={2} />
        </span>
        <div className="flex-1 min-w-0">
          <p className={`text-base font-bold ${heading}`}>{title}</p>
          <p className="text-[13px] text-slate-600 dark:text-slate-400">{body}</p>
        </div>
        {verdict === 'rpc' && <Button size="sm" variant="secondary" onClick={() => onchain.refetch()}>{t(lang, 'Thử lại', 'Retry')}</Button>}
      </div>

      <div className="px-6 py-5 flex items-center gap-3 border-b border-slate-100 dark:border-white/[0.06]">
        <WalletAvatar address={o.owner_wallet} size={40} />
        <div className="min-w-0">
          <p className="text-xs text-slate-500">{t(lang, 'Ví chủ sở hữu', 'Owner wallet')}</p>
          <p className={`font-mono text-sm font-semibold break-all ${heading}`}>{o.owner_wallet}</p>
        </div>
      </div>

      <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-4 px-6 py-5">
        {rows.map((r) => (
          <div key={r.k} className="space-y-1 min-w-0">
            <dt className="text-xs text-slate-500">{r.k}</dt>
            <dd>{r.v ?? '—'}</dd>
          </div>
        ))}
      </dl>

      <div className="px-6 py-4 flex flex-wrap items-center gap-x-5 gap-y-2 bg-slate-50/70 dark:bg-white/[0.02] border-t border-slate-100 dark:border-white/[0.06]">
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 mr-auto">
          <CircleHelp className="w-3.5 h-3.5" strokeWidth={2} />
          {t(lang, 'Trình duyệt của bạn đọc thẳng hợp đồng. Địa chỉ hợp đồng và mã băm lấy từ Prova.', 'Your browser reads the contract directly. The contract address and hash come from Prova.')}
        </span>
        {publicLink && (
          <Link href={`/verify?asset=${assetId}`} target="_blank" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-cobalt hover:underline">
            {t(lang, 'Trang kiểm chứng công khai', 'Public verify page')} <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        )}
        {o.explorer_tx_url && (
          <a href={o.explorer_tx_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-cobalt hover:underline">
            {t(lang, 'Giao dịch', 'Transaction')} <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
        {o.explorer_address_url && (
          <a href={o.explorer_address_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-cobalt hover:underline">
            {t(lang, 'Ví chủ sở hữu', 'Owner wallet')} <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    </section>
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

  const how = [
    t(lang, 'Lấy mã băm nội dung và ví chủ sở hữu từ bản ghi của nền tảng.', 'Take the content hash and owner wallet from the platform record.'),
    t(lang, 'Trình duyệt gọi verifyOwnership() trên AssetRegistry qua RPC công khai.', 'Your browser calls verifyOwnership() on AssetRegistry via public RPC.'),
    t(lang, 'So khớp hai kết quả — lệch nhau là cảnh báo ngay.', 'Compare both answers — any difference is flagged.'),
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-16">
      <PageHeader
        back={<BackLink onClick={onBack}>{t(lang, 'Quay lại', 'Back')}</BackLink>}
        kicker={t(lang, 'Kiểm chứng độc lập', 'Independent check')}
        title={t(lang, 'Đối chiếu bản ghi sở hữu', 'Check the ownership record')}
        subtitle={t(lang, 'Đối chiếu bản ghi của Prova với hợp đồng AssetRegistry trên Avalanche Fuji (testnet).', 'Compare Prova’s record with the AssetRegistry contract on Avalanche Fuji (testnet).')}
      />

      <div className="grid md:grid-cols-[1.4fr_1fr] gap-6 items-start">
        <form
          className={`${card} p-6 space-y-3`}
          onSubmit={(e) => {
            e.preventDefault();
            if (!bad) setId(draft.trim());
          }}
        >
          <label htmlFor="verify-id" className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">{t(lang, 'Mã tài sản', 'Asset ID')}</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="verify-id"
              className={`${input} font-mono ${bad ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/10' : ''}`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="3f6c1a2e-8b4d-4c1f-9a7e-2d5b8c0e4f91"
              aria-invalid={bad}
              aria-describedby="verify-hint"
            />
            <Button type="submit" variant="dark" disabled={bad || !draft} className="h-11">
              <SearchCheck className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Xác minh', 'Verify')}
            </Button>
          </div>
          <p id="verify-hint" className={`text-xs ${bad ? 'text-rose-600 font-medium' : 'text-slate-500'}`}>
            {bad ? t(lang, 'Mã tài sản phải là UUID hợp lệ.', 'The asset ID must be a valid UUID.') : t(lang, 'Mã UUID nằm ở trang chi tiết tài sản.', 'The UUID is on the asset details page.')}
          </p>
        </form>

        <ol className="space-y-4 md:pt-2">
          {how.map((h, i) => (
            <li key={h} className="grid grid-cols-[auto_1fr] gap-3 text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed">
              <span className="w-6 h-6 rounded-full grid place-items-center text-[11px] font-bold bg-slate-100 dark:bg-white/[0.06] text-slate-500">{i + 1}</span>
              {h}
            </li>
          ))}
        </ol>
      </div>

      {id && <OwnershipCard key={id} lang={lang} assetId={id} />}
    </div>
  );
}
