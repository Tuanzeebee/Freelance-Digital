'use client';
// Checkout (ADR-004, ADR-011): VietQR bank transfer is the real rail; native
// AVAX on Fuji is a labelled demo, offered only where escrow-service enables it.
// The page never decides an order is paid — it only shows what escrow-service
// reports (webhook / chain verifier).
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Clock, Download, Landmark, Loader2, QrCode, ShieldCheck, ShoppingCart, Wallet } from 'lucide-react';
import { useSendTransaction } from 'wagmi';

import { ApiError } from '@/lib/api';
import { track, useAssetMutations } from '@/lib/assets';
import { formatAVAX, formatDate, formatVND, shortAddress } from '@/lib/format';
import {
  currentOrder, DEV_PAYMENTS, formatCountdown, isQRPayment, isWalletPayment, msLeft, Order, orderStatusLabel, orderStep,
  PaymentMethod, TERMINAL, useMyOrders, useOrder, useOrderMutations, usePaymentMethods,
} from '@/lib/orders';
import { useSession } from '@/lib/session';
import { CHAIN } from '@/lib/wagmi';
import SandboxBanner from '../shared/SandboxBanner';

import { Button, Chip, CopyValue, ErrorBox, input, Lang, Shimmer, t, TxStatus, useWalletGate } from './ui';

/** Starts a download via a short-lived token (owner or buyer with an entitlement). */
export function DownloadButton({ lang, assetId }: { lang: Lang; assetId: string }) {
  const { download } = useAssetMutations();
  return (
    <div className="space-y-2">
      <Button
        variant="secondary"
        className="w-full"
        loading={download.isPending}
        onClick={() =>
          download.mutate(assetId, {
            // Same-origin path; the token is single-use-ish (3 uses / 5 min).
            onSuccess: (link) => window.location.assign((process.env.NEXT_PUBLIC_API_BASE ?? '') + link.url),
          })
        }
      >
        <Download className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Tải xuống', 'Download')}
      </Button>
      {download.error && <ErrorBox lang={lang} error={download.error} />}
    </div>
  );
}

const box = 'rounded-xl border border-slate-200 dark:border-white/[0.08]';

/** Re-renders every second while `on`. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}

type CheckoutProps = { lang: Lang; assetId: string; priceVnd: number | null; priceWei: string | null };

/** The checkout, under the N5 banner wherever money is simulated. */
export function CheckoutPanel(props: CheckoutProps) {
  return (
    <>
      <SandboxBanner lang={props.lang} />
      <Checkout {...props} />
    </>
  );
}

function Checkout({ lang, assetId, priceVnd, priceWei }: CheckoutProps) {
  const session = useSession();
  const mine = useMyOrders('buyer', assetId, !!session);
  const [picked, setPicked] = useState<string | null>(null); // order id chosen in this visit
  const [restart, setRestart] = useState(false);
  const listed = currentOrder(mine.data);
  const q = useOrder(picked ?? listed?.order_id);
  const order = q.data ?? (picked ? undefined : listed ?? undefined);

  if (!session) {
    return (
      <Link href="/?v=login" className="flex items-center justify-center gap-2 w-full h-11 rounded-xl bg-brand-cobalt text-white text-sm font-semibold hover:brightness-110">
        <ShoppingCart className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Đăng nhập để mua', 'Sign in to buy')}
      </Link>
    );
  }
  if (mine.isLoading || (picked && q.isLoading)) return <Shimmer className="h-12" />;
  if (mine.error || (!order && q.error)) {
    return <ErrorBox lang={lang} error={mine.error ?? q.error} onRetry={() => (mine.error ? mine.refetch() : q.refetch())} />;
  }

  // An abandoned order (expired / cancelled) is history: offer a fresh start,
  // unless a late wallet tx is still being verified against it.
  const verifying = order?.chain_submission?.status === 'PENDING';
  const over = order && TERMINAL.includes(order.status) && order.status !== 'COMPLETED' && !verifying;
  if (!order || (over && restart)) {
    return <RailChooser lang={lang} assetId={assetId} priceVnd={priceVnd} priceWei={priceWei} onOrder={(id) => { setPicked(id); setRestart(false); }} />;
  }
  if (over) {
    return (
      <div className="space-y-3">
        <StatusLine lang={lang} order={order} />
        <Button size="lg" className="w-full" onClick={() => setRestart(true)}>
          <ShoppingCart className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Tạo đơn mới', 'Start a new order')}
        </Button>
      </div>
    );
  }
  if (order.status === 'AWAITING_PAYMENT' || verifying) {
    return order.payment_rail === 'FIAT_QR' ? <QRPay lang={lang} order={order} /> : <WalletPay lang={lang} order={order} />;
  }
  return <AfterPayment lang={lang} order={order} />;
}

function RailChooser({ lang, assetId, priceVnd, priceWei, onOrder }: {
  lang: Lang; assetId: string; priceVnd: number | null; priceWei: string | null; onOrder: (id: string) => void;
}) {
  const { create } = useOrderMutations();
  const gate = useWalletGate();
  // Unknown (loading / failed) counts as off: QR always works.
  const walletOn = usePaymentMethods().data?.includes('avalanche_fuji_native') ?? false;
  const [busy, setBusy] = useState<PaymentMethod | null>(null);
  const [err, setErr] = useState<unknown>(null);

  async function start(method: PaymentMethod) {
    track(assetId, 'buy_click');
    setBusy(method);
    setErr(null);
    try {
      // The wallet rail needs the wallet inside the access token (SIWE).
      if (method === 'avalanche_fuji_native') await gate.ensure();
      onOrder((await create.mutateAsync({ assetId, method })).order_id);
    } catch (e) {
      // An unpaid order on the other rail: open it instead of a dead end.
      const other = e instanceof ApiError && e.code === 'ORDER_OPEN' ? (e.details as { order_id?: string })?.order_id : undefined;
      if (other) onOrder(other);
      setErr(e);
    } finally {
      setBusy(null);
    }
  }

  const rails = [
    {
      method: 'vietqr' as const, icon: QrCode, price: formatVND(priceVnd), off: priceVnd == null,
      title: t(lang, 'Chuyển khoản QR — không cần ví', 'Bank QR — no wallet needed'),
      body: t(lang, 'Quét mã bằng app ngân hàng bất kỳ.', 'Scan with any banking app.'),
    },
    ...(walletOn ? [{
      method: 'avalanche_fuji_native' as const, icon: Wallet, price: formatAVAX(priceWei), off: !priceWei,
      title: t(lang, 'Ví Web3 — bản demo', 'Web3 wallet — demo'),
      body: priceWei ? t(lang, 'AVAX thử nghiệm trên Fuji, không có giá trị thật.', 'Test AVAX on Fuji, no real value.') : t(lang, 'Người bán chưa đặt giá AVAX.', 'The seller has not set an AVAX price.'),
    }] : []),
  ];
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t(lang, 'Chọn cách thanh toán', 'Choose how to pay')}</p>
      {rails.map((r) => (
        <button
          key={r.method}
          type="button"
          disabled={r.off || !!busy}
          onClick={() => start(r.method)}
          className={`${box} w-full p-4 grid grid-cols-[auto_1fr_auto] gap-3 items-center text-left transition-colors enabled:hover:border-brand-cobalt enabled:cursor-pointer disabled:opacity-50`}
        >
          {busy === r.method ? <Loader2 className="w-5 h-5 animate-spin text-brand-cobalt" /> : <r.icon className="w-5 h-5 text-brand-cobalt" strokeWidth={1.75} />}
          <span>
            <span className="block text-[13px] font-semibold text-[#0A2540] dark:text-white">{r.title}</span>
            <span className="block text-xs text-slate-500">{r.body}</span>
          </span>
          {!r.off && <span className="text-[13px] font-semibold tabular-nums text-[#0A2540] dark:text-white">{r.price}</span>}
        </button>
      ))}
      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" strokeWidth={2} />
        {t(lang, 'Tiền được giữ trung gian đến khi bạn xác nhận đã nhận.', 'Funds are held in escrow until you confirm receipt.')}
      </p>
      {!!err && <ErrorBox lang={lang} error={err} />}
    </div>
  );
}

function Countdown({ lang, until }: { lang: Lang; until: string }) {
  const left = msLeft(until, useNow(true));
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums ${left < 120_000 ? 'text-rose-600' : 'text-slate-500'}`}>
      <Clock className="w-3.5 h-3.5" strokeWidth={2} />
      {left > 0 ? `${t(lang, 'Hết hạn sau', 'Expires in')} ${formatCountdown(left)}` : t(lang, 'Đang kiểm tra…', 'Checking…')}
    </span>
  );
}

function CancelAndSimulate({ lang, order }: { lang: Lang; order: Order }) {
  const { cancel, simulate } = useOrderMutations();
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        {DEV_PAYMENTS && (
          <Button variant="secondary" size="sm" className="flex-1" loading={simulate.isPending} onClick={() => simulate.mutate(order.order_id)}>
            {t(lang, 'Giả lập đã thanh toán (dev)', 'Simulate payment (dev)')}
          </Button>
        )}
        <Button variant="ghost" size="sm" className="flex-1" loading={cancel.isPending} onClick={() => cancel.mutate(order.order_id)}>
          {t(lang, 'Huỷ đơn', 'Cancel order')}
        </Button>
      </div>
      {(cancel.error || simulate.error) && <ErrorBox lang={lang} error={cancel.error ?? simulate.error} />}
    </div>
  );
}

function QRPay({ lang, order }: { lang: Lang; order: Order }) {
  const p = isQRPayment(order.payment) ? order.payment : null;
  if (!p) return <Shimmer className="h-72" />;
  const rows: [string, React.ReactNode][] = [
    [t(lang, 'Số tiền', 'Amount'), <CopyValue key="a" lang={lang} value={String(p.amount_vnd)} display={formatVND(p.amount_vnd)} />],
    [t(lang, 'Số tài khoản', 'Account no.'), <CopyValue key="n" lang={lang} value={p.account_no} />],
    [t(lang, 'Chủ tài khoản', 'Account name'), <span key="h" className="font-mono text-[12px]">{p.account_name}</span>],
    [t(lang, 'Nội dung CK', 'Transfer note'), <CopyValue key="c" lang={lang} value={p.content} />],
  ];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Chip tone="progress" live>{t(lang, 'Chờ chuyển khoản', 'Awaiting transfer')}</Chip>
        <Countdown lang={lang} until={p.expires_at} />
      </div>
      <img src={p.qr_url} alt={t(lang, `Mã VietQR cho đơn ${order.order_code}`, `VietQR code for order ${order.order_code}`)} className={`${box} w-full aspect-square object-contain bg-white p-2`} />
      <dl className="space-y-2 text-[13px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">{k}</dt>
            <dd className="min-w-0 truncate">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="flex gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 rounded-xl px-3 py-2">
        <Landmark className="w-4 h-4 shrink-0" strokeWidth={2} />
        {t(lang, `Giữ nguyên nội dung "${p.content}" và đúng số tiền — đơn được xác nhận tự động.`, `Keep the note "${p.content}" and the exact amount — the order confirms automatically.`)}
      </p>
      <CancelAndSimulate lang={lang} order={order} />
    </div>
  );
}

function WalletPay({ lang, order }: { lang: Lang; order: Order }) {
  const p = isWalletPayment(order.payment) ? order.payment : null;
  const gate = useWalletGate();
  const { sendTransactionAsync } = useSendTransaction();
  const { submitTx } = useOrderMutations();
  const [hash, setHash] = useState<`0x${string}`>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const cs = order.chain_submission;
  const pending = cs?.status === 'PENDING';

  async function pay() {
    if (!p) return;
    setBusy(true);
    setErr(null);
    try {
      if (p.chain_id !== CHAIN.id) throw new Error(`Unsupported chain ${p.chain_id}`);
      const addr = await gate.ensure();
      if (addr.toLowerCase() !== p.from.toLowerCase()) {
        throw new Error(t(lang, `Hãy chọn ví ${shortAddress(p.from)} trong MetaMask.`, `Select wallet ${shortAddress(p.from)} in MetaMask.`));
      }
      const tx = await sendTransactionAsync({ account: addr, to: p.to, value: BigInt(p.amount_wei), data: p.data, chainId: p.chain_id });
      setHash(tx);
      await submitTx.mutateAsync({ id: order.order_id, chainId: p.chain_id, txHash: tx });
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }

  const shown = hash ?? cs?.tx_hash;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        {pending
          ? <Chip tone="progress" live>{t(lang, 'Đang xác minh trên chain', 'Verifying on-chain')}</Chip>
          : <Chip tone="progress" live>{t(lang, 'Chờ thanh toán từ ví', 'Awaiting wallet payment')}</Chip>}
        {order.status === 'AWAITING_PAYMENT' && !pending && <Countdown lang={lang} until={order.payment_expires_at} />}
      </div>
      <p className="text-xs text-slate-500">{t(lang, 'Bản demo: AVAX thử nghiệm trên Fuji, không có giá trị thật.', 'Demo: test AVAX on Fuji, no real value.')}</p>
      {p && (
        <dl className="space-y-2 text-[13px]">
          <div className="flex justify-between gap-3"><dt className="text-slate-500">{t(lang, 'Số tiền', 'Amount')}</dt><dd className="font-semibold tabular-nums">{formatAVAX(p.amount_wei, 6)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-slate-500">{t(lang, 'Từ ví', 'From')}</dt><dd className="font-mono text-[12px]">{shortAddress(p.from)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-slate-500">{t(lang, 'Đến (ký quỹ)', 'To (escrow)')}</dt><dd><CopyValue lang={lang} value={p.to} display={shortAddress(p.to)} /></dd></div>
        </dl>
      )}
      {shown && CHAIN.blockExplorers && <TxStatus lang={lang} hash={shown} explorer={CHAIN.blockExplorers.default.url} />}
      {pending && (
        <p className="text-xs text-slate-500">
          {t(lang, 'Hệ thống chờ đủ 3 xác nhận và kiểm tra người nhận, số tiền, mã đơn trước khi mở quyền tải.', 'We wait for 3 confirmations and check recipient, amount and order reference before unlocking the download.')}
        </p>
      )}
      {cs?.status === 'REJECTED' && (
        <p className="flex gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 rounded-xl px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={2} />
          {t(lang, `Giao dịch trước không hợp lệ (${cs.reason ?? '—'}). Hãy gửi lại.`, `The previous transaction was rejected (${cs.reason ?? '—'}). Please send again.`)}
        </p>
      )}
      {!!err && <ErrorBox lang={lang} error={err} />}
      {!pending && order.status === 'AWAITING_PAYMENT' && (
        <>
          <Button size="lg" className="w-full" loading={busy} disabled={!p} onClick={pay}>
            <Wallet className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Thanh toán bằng ví', 'Pay with wallet')}
          </Button>
          <CancelAndSimulate lang={lang} order={order} />
        </>
      )}
    </div>
  );
}

function StatusLine({ lang, order }: { lang: Lang; order: Order }) {
  const s = orderStatusLabel(lang, order.status);
  return (
    <div className="flex items-center justify-between gap-2">
      <Chip tone={s.tone}>{s.text}</Chip>
      <span className="font-mono text-[11px] text-slate-400">{order.order_code}</span>
    </div>
  );
}

function AfterPayment({ lang, order }: { lang: Lang; order: Order }) {
  const { confirm, dispute } = useOrderMutations();
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState('');
  const paid = orderStep(order.status) >= 1 && order.status !== 'REFUNDED';
  const open = order.status === 'CLAIM_WINDOW';

  return (
    <div className="space-y-4">
      <StatusLine lang={lang} order={order} />
      {paid && order.status !== 'REFUND_PENDING' && <DownloadButton lang={lang} assetId={order.asset_id} />}
      {open && (
        <>
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <Clock className="w-3.5 h-3.5" strokeWidth={2} />
            {t(lang, `Kiểm tra gói và khiếu nại trước ${formatDate(order.claim_window_ends_at, lang)}; sau đó đơn tự hoàn tất.`, `Check the bundle and dispute before ${formatDate(order.claim_window_ends_at, lang)}; after that the order completes automatically.`)}
          </p>
          {!disputing ? (
            <div className="flex gap-2">
              <Button className="flex-1" loading={confirm.isPending} onClick={() => confirm.mutate(order.order_id)}>
                <CheckCircle2 className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Xác nhận đã nhận', 'Confirm receipt')}
              </Button>
              <Button variant="ghost" onClick={() => setDisputing(true)}>{t(lang, 'Khiếu nại', 'Dispute')}</Button>
            </div>
          ) : (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                dispute.mutate({ id: order.order_id, reason: reason.trim() });
              }}
            >
              <textarea
                className={`${input} min-h-24`}
                value={reason}
                maxLength={2000}
                onChange={(e) => setReason(e.target.value)}
                aria-label={t(lang, 'Lý do khiếu nại', 'Dispute reason')}
                placeholder={t(lang, 'Mô tả vấn đề (tối thiểu 10 ký tự)…', 'Describe the problem (at least 10 characters)…')}
              />
              <div className="flex gap-2">
                <Button type="submit" variant="danger" className="flex-1" disabled={reason.trim().length < 10} loading={dispute.isPending}>
                  {t(lang, 'Gửi khiếu nại', 'Submit dispute')}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setDisputing(false)}>{t(lang, 'Huỷ', 'Cancel')}</Button>
              </div>
            </form>
          )}
          {(confirm.error || dispute.error) && <ErrorBox lang={lang} error={confirm.error ?? dispute.error} />}
        </>
      )}
      {order.status === 'DISPUTED' && (
        <p className="text-xs text-slate-500">{t(lang, 'Khiếu nại đang được quản trị viên xem xét. Tiền vẫn được giữ trung gian.', 'An admin is reviewing the dispute. Funds stay in escrow.')}</p>
      )}
      {order.status === 'REFUND_PENDING' && (
        <p className="text-xs text-slate-500">{t(lang, 'Khiếu nại được chấp nhận — tiền sẽ hoàn về đúng tài khoản/ví đã thanh toán.', 'Dispute accepted — the money goes back to the account or wallet that paid.')}</p>
      )}
      {order.status === 'COMPLETED' && (
        <p className="text-xs text-slate-500">{t(lang, `Hoàn tất ${formatDate(order.completed_at, lang)}. Bạn có thể đánh giá người bán.`, `Completed ${formatDate(order.completed_at, lang)}. You can now review the seller.`)}</p>
      )}
    </div>
  );
}
