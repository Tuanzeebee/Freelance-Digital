'use client';
// "Ví của tôi" for sandbox accounts (ADR-054): real testnet balance and history,
// read from the chain and escrow-service. Tokens have no value here, so nothing
// on this screen carries a price in money.
import React, { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ExternalLink, FlaskConical, Lock, Plus, RotateCcw, Wallet } from 'lucide-react';
import { useBalance } from 'wagmi';

import { formatAVAX, shortAddress } from '@/lib/format';
import { requestOpen } from '@/lib/nav';
import { orderStatusLabel, type OrderStatus } from '@/lib/orders';
import { txUrl, usePayoutWallet, useSandboxCatalog, useSetPayoutWallet, useWalletActivity, type WalletActivity } from '@/lib/sandboxWallet';
import { useActiveWallet } from '@/lib/useActiveWallet';
import { CHAIN } from '@/lib/wagmi';
import { Button, Chip, CopyValue, ErrorBox, Lang, Shimmer, t, useWalletGate } from '../marketplace/ui';
import TopupDialog from './TopupDialog';

const card = 'rounded-2xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800';
const title = 'text-sm font-extrabold text-slate-900 dark:text-white';

const KINDS = {
  topup: { icon: ArrowDownLeft, vn: 'Nạp testnet', en: 'Testnet top-up' },
  payment: { icon: Lock, vn: 'Trả vào ký quỹ', en: 'Paid into escrow' },
  release: { icon: ArrowUpRight, vn: 'Giải ngân cho người bán', en: 'Released to seller' },
  refund: { icon: RotateCcw, vn: 'Hoàn cho người mua', en: 'Refunded to buyer' },
};

const STATUS: Record<string, [string, string]> = {
  CREATED: ['Chờ xác nhận', 'Awaiting confirmation'],
  CONFIRMED: ['Đang gửi', 'Sending'],
  SENT: ['Đã gửi', 'Sent'],
  FAILED: ['Thất bại', 'Failed'],
  DISPATCHED: ['Đang xử lý', 'Processing'],
  SUCCEEDED: ['Hoàn tất', 'Done'],
};

function statusText(lang: Lang, a: WalletActivity) {
  if (a.kind === 'payment') return orderStatusLabel(lang, a.status as OrderStatus)?.text ?? a.status;
  return STATUS[a.status]?.[lang === 'VN' ? 0 : 1] ?? a.status;
}

function ActivityRow({ lang, item }: { lang: Lang; item: WalletActivity }) {
  const kind = KINDS[item.kind];
  const link = txUrl(item.chain_id, item.tx_hash);
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <kind.icon className="w-4 h-4 shrink-0 text-slate-400" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold text-slate-900 dark:text-white">{t(lang, kind.vn, kind.en)}</p>
        <p className="text-xs text-slate-500">{statusText(lang, item)}, {new Date(item.at).toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US', { dateStyle: 'short', timeStyle: 'short' })}</p>
      </div>
      <div className="text-right shrink-0">
        <p className="text-[13px] font-bold tabular-nums text-slate-900 dark:text-white">{formatAVAX(item.amount_wei)}</p>
        {link && (
          <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-cobalt hover:underline">
            {t(lang, 'Xem giao dịch', 'View transaction')} <ExternalLink className="w-3 h-3" aria-hidden />
          </a>
        )}
      </div>
    </li>
  );
}

function PayoutWallet({ lang, address }: { lang: Lang; address?: string }) {
  const current = usePayoutWallet();
  const set = useSetPayoutWallet();
  const gate = useWalletGate();
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const same = !!address && current.data === address.toLowerCase();

  async function use() {
    setBusy(true);
    setErr(null);
    try {
      await set.mutateAsync(await gate.accountWallet());
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${card} p-4 space-y-2`}>
      <h2 className={title}>{t(lang, 'Ví nhận khi bán tài sản demo', 'Wallet paid when you sell demo assets')}</h2>
      {current.isLoading ? <Shimmer className="h-5" /> : (
        <p className="text-xs text-slate-500">
          {current.data
            ? <span className="font-mono">{shortAddress(current.data)}</span>
            : t(lang, 'Chưa chọn. Người mua chưa thể trả cho tài sản demo của bạn.', 'Not set. Buyers cannot pay for your demo assets yet.')}
        </p>
      )}
      {!same && !current.isLoading && (
        <Button variant="secondary" size="sm" loading={busy} disabled={!address} onClick={use}>{t(lang, 'Dùng ví chính', 'Use my primary wallet')}</Button>
      )}
      {!!(err ?? current.error) && <ErrorBox lang={lang} error={err ?? current.error} />}
    </section>
  );
}

function DemoCatalog({ lang }: { lang: Lang }) {
  const q = useSandboxCatalog();
  return (
    <section className={`${card} overflow-hidden`}>
      <h2 className={`${title} px-4 pt-4 pb-2`}>{t(lang, 'Tài sản demo đang bán', 'Demo assets on sale')}</h2>
      {q.isLoading && <div className="px-4 pb-4"><Shimmer className="h-10" /></div>}
      {q.error && <div className="px-4 pb-4"><ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} /></div>}
      {q.data?.length === 0 && <p className="px-4 pb-4 text-xs text-slate-500">{t(lang, 'Chưa có tài sản demo nào.', 'No demo assets yet.')}</p>}
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {q.data?.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => requestOpen({ tab: 'asset-details', assetId: a.id })}
              className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.03]">
              <span className="min-w-0 truncate text-[13px] font-semibold text-slate-800 dark:text-slate-200">{a.title}</span>
              <span className="shrink-0 text-xs font-bold tabular-nums text-slate-500">{a.price_avax_wei ? formatAVAX(a.price_avax_wei) : t(lang, 'Chưa có giá', 'No price')}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function SandboxWalletView({ lang }: { lang: Lang }) {
  const { address } = useActiveWallet();
  const balance = useBalance({ address, chainId: CHAIN.id, query: { enabled: !!address, refetchInterval: 15_000 } });
  const activity = useWalletActivity();
  const [opener, setOpener] = useState<HTMLElement | null>(null); // set while the top-up dialog is open

  return (
    <div className="space-y-5 text-left">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-heading">{t(lang, 'Ví của tôi', 'My wallet')}</h1>
          <Chip tone="warn">Testnet</Chip>
        </div>
        <Button disabled={!address} onClick={(e) => setOpener(e.currentTarget)}>
          <Plus className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Nạp testnet', 'Top up testnet')}
        </Button>
      </header>

      <p role="note" className="flex items-start gap-2.5 px-4 py-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
        <FlaskConical className="w-4 h-4 mt-px shrink-0" aria-hidden />
        {t(lang, 'Bản demo: token testnet không có giá trị, không mua bán được và không đổi được thành tiền.',
          'Demo: testnet tokens have no value and cannot be sold or exchanged for money.')}
      </p>

      <section aria-label={t(lang, 'Số dư', 'Balance')} className={`${card} p-5`}>
        <p className="text-xs text-slate-500">{t(lang, `Số dư trên ${CHAIN.name}`, `Balance on ${CHAIN.name}`)}</p>
        <p className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white">
          {balance.data ? formatAVAX(balance.data.value.toString()) : '—'}
        </p>
        {balance.isError && <p className="text-xs text-slate-500">{t(lang, 'Chưa đọc được số dư từ mạng.', 'Could not read the balance from the network.')}</p>}
        {address ? (
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
            <Wallet className="w-3.5 h-3.5" aria-hidden /> <CopyValue lang={lang} value={address} display={shortAddress(address)} />
          </div>
        ) : (
          <button type="button" onClick={() => requestOpen({ tab: 'profile' })} className="mt-2 text-xs font-bold text-brand-cobalt hover:underline cursor-pointer">
            {t(lang, 'Liên kết ví trong hồ sơ để bắt đầu', 'Link a wallet in your profile to start')}
          </button>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
        <section className={`${card} overflow-hidden`}>
          <h2 className={`${title} px-4 pt-4 pb-2`}>{t(lang, 'Lịch sử testnet', 'Testnet history')}</h2>
          {activity.isLoading && <div className="px-4 pb-4"><Shimmer className="h-12" /></div>}
          {activity.error && <div className="px-4 pb-4"><ErrorBox lang={lang} error={activity.error} onRetry={() => activity.refetch()} /></div>}
          {activity.data?.length === 0 && (
            <p className="px-4 pb-4 text-xs text-slate-500">{t(lang, 'Chưa có giao dịch. Nạp testnet để bắt đầu.', 'Nothing yet. Top up to get started.')}</p>
          )}
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {activity.data?.map((a, i) => <ActivityRow key={`${a.kind}-${a.tx_hash || a.at}-${i}`} lang={lang} item={a} />)}
          </ul>
        </section>
        <div className="space-y-5">
          <PayoutWallet lang={lang} address={address} />
          <DemoCatalog lang={lang} />
        </div>
      </div>

      <p className="text-xs leading-relaxed text-slate-500 max-w-3xl">
        {t(lang,
          'Prova không có quyền chuyển tài sản trong escrow đến một địa chỉ tuỳ ý. Việc phân phối tiền bị giới hạn bởi các địa chỉ và điều kiện đã được xác định trong contract. Tuy nhiên, các role được cấp quyền vẫn có thể quyết định thời điểm và tỷ lệ release/refund trong phạm vi số dư còn lại.',
          'Prova cannot move assets held in escrow to an arbitrary address. Payouts are limited to the addresses and conditions set in the contract. Authorized roles can still decide when and in what proportion to release or refund, within the remaining balance.')}
      </p>

      {opener && <TopupDialog lang={lang} returnFocusTo={opener} onClose={() => setOpener(null)} onSent={() => void balance.refetch()} />}
    </div>
  );
}
