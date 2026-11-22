'use client';
// Checkout (ADR-004, ADR-011): VietQR bank transfer is the real rail; native
// AVAX on Fuji is a labelled demo, offered only where escrow-service enables it;
// sandbox accounts pay demo listings through ProvaEscrow (ADR-054).
// The page never decides an order is paid — it only shows what escrow-service
// reports (webhook / chain verifier).
import React, { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Clock, Download, Eye, Loader2, QrCode, ShieldCheck, ShoppingCart, Wallet } from 'lucide-react';
import { useBalance, useSendTransaction, useWriteContract } from 'wagmi';

import { ApiError } from '@/lib/api';
import { track, useAssetMutations, type AssetLicense } from '@/lib/assets';
import { MAX_PROJECT_NAME, projectNameError, TERMS_VERSION, tierName } from '@/lib/licenses';
import { formatAVAX, formatDate, formatVND, shortAddress } from '@/lib/format';
import {
  currentOrder, DEV_PAYMENTS, EscrowPayment, isEscrowPayment, isQRPayment, isWalletPayment, Order, orderStatusLabel, orderStep,
  PayChoice, PaymentMethod, TERMINAL, useMyOrders, useOrder, useOrderMutations, usePaymentMethods,
} from '@/lib/orders';
import { requestOpen } from '@/lib/nav';
import { signIn } from '@/lib/signIn';
import { provaEscrowAbi } from '@/lib/provaEscrowAbi';
import { walletFailure } from '@/lib/sandboxWallet';
import { useSession } from '@/lib/session';
import { CHAIN } from '@/lib/wagmi';
import PaymentQR, { Countdown } from '../billing/PaymentQR';
import SandboxBanner from '../shared/SandboxBanner';

import ConfirmCompletion from './ConfirmCompletion';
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

/** `license`: the tier the buyer picked (ADR-050); its price replaces the asset's "from" price. */
type CheckoutProps = {
  lang: Lang; assetId: string; priceVnd: number | null; priceWei: string | null;
  license?: Pick<AssetLicense, 'tier' | 'price_vnd' | 'price_avax_wei'> | null;
  /** Chosen on the asset page: only that way to pay is offered here. */
  pay?: PayChoice;
};

/** The checkout, under the N5 banner wherever money is simulated. */
export function CheckoutPanel(props: CheckoutProps) {
  return (
    <>
      <SandboxBanner lang={props.lang} />
      <Checkout {...props} />
    </>
  );
}

function Checkout({ lang, assetId, priceVnd, priceWei, license, pay }: CheckoutProps) {
  const session = useSession();
  const mine = useMyOrders('buyer', assetId, !!session);
  const [picked, setPicked] = useState<string | null>(null); // order id chosen in this visit
  const [restart, setRestart] = useState(false);
  const listed = currentOrder(mine.data);
  const q = useOrder(picked ?? listed?.order_id);
  const order = q.data ?? (picked ? undefined : listed ?? undefined);

  if (!session) {
    return (
      <Link href="/?v=login" data-auth-intent="" onClick={signIn} className="flex items-center justify-center gap-2 w-full h-11 rounded-xl bg-brand-cobalt text-white text-sm font-semibold hover:brightness-110">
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
  // restart also opens a second purchase after a paid order (another Commercial product, ADR-050).
  if (!order || (restart && (over || orderStep(order.status) >= 1))) {
    return (
      <div className="space-y-2">
        <RailChooser lang={lang} assetId={assetId} priceVnd={license?.price_vnd ?? priceVnd} priceWei={license ? license.price_avax_wei || null : priceWei}
          license={license ?? null} only={pay} onOrder={(id) => { setPicked(id); setRestart(false); }} />
        {order && !over && (
          <Button variant="ghost" size="sm" className="w-full" onClick={() => setRestart(false)}>{t(lang, 'Quay lại đơn đã mua', 'Back to my order')}</Button>
        )}
      </div>
    );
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
    if (order.payment_rail === 'FIAT_QR') return <QRPay lang={lang} order={order} />;
    if (isEscrowPayment(order.payment)) return <EscrowPay lang={lang} order={order} p={order.payment} />;
    if (!order.payment && q.isLoading) return <Shimmer className="h-40" />; // the list row has no payment details
    return <WalletPay lang={lang} order={order} />;
  }
  return <AfterPayment lang={lang} order={order} onBuyAnother={license ? () => setRestart(true) : undefined} />;
}

function RailChooser({ lang, assetId, priceVnd, priceWei, license, only, onOrder }: {
  lang: Lang; assetId: string; priceVnd: number | null; priceWei: string | null; license: CheckoutProps['license'];
  only?: PayChoice; onOrder: (id: string) => void;
}) {
  const [project, setProject] = useState('');
  const [accepted, setAccepted] = useState(false);
  const tier = license?.tier;
  const nameErr = tier ? projectNameError(lang, tier, project) : null;
  const blocked = !accepted || !!nameErr;
  const { create } = useOrderMutations();
  const gate = useWalletGate();
  // Unknown (loading / failed) keeps QR only; the server refuses what does not apply.
  const methods = usePaymentMethods(assetId).data;
  const walletOn = methods?.includes('avalanche_fuji_native') ?? false;
  const escrowOn = methods?.includes('evm_escrow') ?? false;
  const qrOn = methods?.includes('vietqr') ?? true;
  const [busy, setBusy] = useState<PaymentMethod | null>(null);
  const [err, setErr] = useState<unknown>(null);

  async function start(method: PaymentMethod) {
    track(assetId, 'buy_click');
    setBusy(method);
    setErr(null);
    try {
      // The wallet rail needs the wallet inside the access token (SIWE).
      if (method !== 'vietqr') await gate.ensure();
      const choice = tier ? { license: tier, projectName: tier === 'personal' ? '' : project.trim(), acceptTerms: accepted } : undefined;
      onOrder((await create.mutateAsync({ assetId, method, choice })).order_id);
    } catch (e) {
      // An unpaid order on the other rail: open it instead of a dead end.
      const other = e instanceof ApiError && e.code === 'ORDER_OPEN' ? (e.details as { order_id?: string })?.order_id : undefined;
      if (other) onOrder(other);
      setErr(e);
    } finally {
      setBusy(null);
    }
  }

  const allRails = [
    ...(qrOn ? [{
      method: 'vietqr' as const, icon: QrCode, price: formatVND(priceVnd), off: priceVnd == null,
      title: t(lang, 'Chuyển khoản QR — không cần ví', 'Bank QR — no wallet needed'),
      body: t(lang, 'Quét mã bằng app ngân hàng bất kỳ.', 'Scan with any banking app.'),
    }] : []),
    ...(walletOn ? [{
      method: 'avalanche_fuji_native' as const, icon: Wallet, price: formatAVAX(priceWei), off: !priceWei,
      title: t(lang, 'Ví Web3 — bản demo', 'Web3 wallet — demo'),
      body: priceWei ? t(lang, 'AVAX thử nghiệm trên Fuji, không có giá trị thật.', 'Test AVAX on Fuji, no real value.') : t(lang, 'Người bán chưa đặt giá AVAX.', 'The seller has not set an AVAX price.'),
    }] : []),
    ...(escrowOn ? [{
      method: 'evm_escrow' as const, icon: Wallet, price: priceWei ? `${formatAVAX(priceWei)} testnet` : '', off: !priceWei,
      title: t(lang, 'Trả bằng ví (testnet)', 'Pay with wallet (testnet)'),
      body: priceWei ? t(lang, 'Bản demo: token thử nghiệm, không có giá trị thật.', 'Demo: test tokens, no real value.') : t(lang, 'Người bán chưa đặt giá testnet.', 'The seller has not set a testnet price.'),
    }] : []),
  ];
  const rails = only ? allRails.filter((r) => (r.method === 'vietqr') === (only === 'vietqr')) : allRails;
  return (
    <div className="space-y-2">
      {tier && tier !== 'personal' && (
        <div className="space-y-1">
          <label htmlFor="license-project" className="block text-xs font-semibold text-[#0A2540] dark:text-white">
            {tier === 'commercial' ? t(lang, 'Tên sản phẩm / dự án dùng tài sản', 'Product / project using the asset') : t(lang, 'Tên dự án (không bắt buộc)', 'Project name (optional)')}
          </label>
          <input id="license-project" className={input} value={project} maxLength={MAX_PROJECT_NAME}
            onChange={(e) => setProject(e.target.value)} aria-describedby="license-project-hint" />
          <p id="license-project-hint" className="flex gap-1.5 text-[11px] leading-snug text-amber-700 dark:text-amber-400">
            <Eye className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden />
            {t(lang, 'Tên này hiện công khai trên trang xác minh giấy phép. Tên và email của bạn thì không.', 'This name is shown publicly on the license verification page. Your name and email are not.')}
          </p>
        </div>
      )}
      <label className="flex gap-2.5 items-start cursor-pointer">
        <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[#0052FF] shrink-0" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
        <span className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {tier
            ? t(lang, `Tôi đồng ý điều khoản giấy phép ${tierName(lang, tier)} (phiên bản ${TERMS_VERSION}).`, `I accept the ${tierName(lang, tier)} license terms (version ${TERMS_VERSION}).`)
            : t(lang, `Tôi đồng ý điều khoản giấy phép (phiên bản ${TERMS_VERSION}).`, `I accept the license terms (version ${TERMS_VERSION}).`)}
        </span>
      </label>
      {!only && <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 pt-1">{t(lang, 'Chọn cách thanh toán', 'Choose how to pay')}</p>}
      {rails.map((r) => (
        <button
          key={r.method}
          type="button"
          disabled={r.off || !!busy || blocked}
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
      {methods && !allRails.length && (
        <p className="text-xs text-slate-500">{t(lang, 'Đây là tài sản demo, chỉ tài khoản sandbox mua được bằng token testnet.', 'This is a demo asset. Only sandbox accounts can buy it, with testnet tokens.')}</p>
      )}
      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" strokeWidth={2} />
        {t(lang, 'Tiền được giữ trung gian đến khi bạn xác nhận đã nhận.', 'Funds are held in escrow until you confirm receipt.')}
      </p>
      {!!err && <ErrorBox lang={lang} error={err} />}
    </div>
  );
}

function CancelAndSimulate({ lang, order, simulate: canSimulate = true }: { lang: Lang; order: Order; simulate?: boolean }) {
  const { cancel, simulate } = useOrderMutations();
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        {DEV_PAYMENTS && canSimulate && (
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
  return (
    <div className="space-y-4">
      <PaymentQR
        lang={lang}
        imageUrl={p.qr_url}
        alt={t(lang, `Mã VietQR cho đơn ${order.order_code}`, `VietQR code for order ${order.order_code}`)}
        amountVnd={p.amount_vnd}
        accountNo={p.account_no}
        accountName={p.account_name}
        content={p.content}
        expiresAt={p.expires_at}
        status={<Chip tone="progress" live>{t(lang, 'Chờ chuyển khoản', 'Awaiting transfer')}</Chip>}
        note={t(lang, `Giữ nguyên nội dung "${p.content}" và đúng số tiền — đơn được xác nhận tự động.`, `Keep the note "${p.content}" and the exact amount — the order confirms automatically.`)}
      />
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

function escrowErrorText(lang: Lang, err: unknown): string | null {
  switch (walletFailure(err)) {
    case 'rejected': return t(lang, 'Bạn đã huỷ ký giao dịch.', 'You cancelled the transaction.');
    case 'funds': return t(lang, 'Ví không đủ token testnet cho số tiền và phí gas.', 'The wallet lacks testnet tokens for the amount and gas.');
    case 'quote_expired': return t(lang, 'Báo giá đã hết hạn. Hãy huỷ đơn rồi tạo đơn mới.', 'The quote expired. Cancel this order and start a new one.');
    case 'already_paid': return t(lang, 'Đơn này đã được trả vào ký quỹ, hệ thống đang xác nhận.', 'This order is already paid into escrow and is being confirmed.');
    case 'paused': return t(lang, 'Hợp đồng ký quỹ đang tạm dừng nhận thanh toán.', 'The escrow contract is not accepting payments right now.');
    case 'bad_quote': return t(lang, 'Báo giá không khớp với ví hoặc số tiền. Hãy huỷ đơn rồi tạo đơn mới.', 'The quote does not match the wallet or amount. Cancel this order and start a new one.');
    default: return null;
  }
}

/** Pays ProvaEscrow from the wallet the quote is bound to (ADR-054). The order is paid only when the server reads the deal on chain. */
function EscrowPay({ lang, order, p }: { lang: Lang; order: Order; p: EscrowPayment }) {
  const gate = useWalletGate();
  const { writeContractAsync } = useWriteContract();
  const { submitTx } = useOrderMutations();
  const balance = useBalance({ address: p.buyer, chainId: CHAIN.id });
  const [hash, setHash] = useState<`0x${string}`>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const cs = order.chain_submission;
  const pending = cs?.status === 'PENDING';
  const signature = p.signature;
  const amount = BigInt(p.amount_wei);
  const short = !!balance.data && balance.data.value < amount;
  const noFunds = short || walletFailure(err) === 'funds';

  async function pay() {
    if (!signature) return;
    setBusy(true);
    setErr(null);
    try {
      if (p.chain_id !== CHAIN.id) throw new Error(`Unsupported chain ${p.chain_id}`);
      const addr = await gate.ensure(); // connects the wallet and switches it to the right network
      if (addr.toLowerCase() !== p.buyer.toLowerCase()) {
        throw new Error(t(lang, `Đơn này gắn với ví ${shortAddress(p.buyer)}. Hãy chọn ví đó.`, `This order is bound to wallet ${shortAddress(p.buyer)}. Select that wallet.`));
      }
      const tx = await writeContractAsync({
        account: addr, address: p.contract, abi: provaEscrowAbi, functionName: 'deposit', chainId: CHAIN.id, value: amount,
        args: [p.order_ref, p.seller, amount, BigInt(p.deadline), signature],
      });
      setHash(tx);
      submitTx.mutate({ id: order.order_id, chainId: p.chain_id, txHash: tx }); // only says "look now"
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }

  const known = err ? escrowErrorText(lang, err) : null;
  const shown = hash ?? cs?.tx_hash;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        {pending || hash
          ? <Chip tone="progress" live>{t(lang, 'Đang xác minh trên chain', 'Verifying on-chain')}</Chip>
          : <Chip tone="progress" live>{t(lang, 'Chờ thanh toán từ ví', 'Awaiting wallet payment')}</Chip>}
        <Countdown lang={lang} until={order.payment_expires_at} />
      </div>
      <p className="text-xs text-slate-500">{t(lang, 'Bản demo: token testnet không có giá trị thật. Tiền được giữ trong hợp đồng ký quỹ.', 'Demo: testnet tokens have no real value. The payment is held in the escrow contract.')}</p>
      <dl className="space-y-2 text-[13px]">
        <div className="flex justify-between gap-3"><dt className="text-slate-500">{t(lang, 'Số tiền', 'Amount')}</dt><dd className="font-semibold tabular-nums">{formatAVAX(p.amount_wei, 6)} testnet</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-slate-500">{t(lang, 'Từ ví', 'From')}</dt><dd className="font-mono text-[12px]">{shortAddress(p.buyer)}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-slate-500">{t(lang, 'Người bán nhận', 'Seller receives at')}</dt><dd className="font-mono text-[12px]">{shortAddress(p.seller)}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-slate-500">{t(lang, 'Hợp đồng ký quỹ', 'Escrow contract')}</dt><dd><CopyValue lang={lang} value={p.contract} display={shortAddress(p.contract)} /></dd></div>
      </dl>
      {shown && CHAIN.blockExplorers && <TxStatus lang={lang} hash={shown} explorer={CHAIN.blockExplorers.default.url} />}
      {noFunds && !hash && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-500/[0.08] rounded-xl px-3 py-2">
          <span>{t(lang, 'Ví chưa đủ token testnet.', 'This wallet needs more testnet tokens.')}</span>
          <button type="button" className="font-bold underline cursor-pointer" onClick={() => requestOpen({ tab: 'wallet' })}>{t(lang, 'Nạp trong Ví của tôi', 'Top up in My wallet')}</button>
        </div>
      )}
      {!!err && <ErrorBox lang={lang} error={known ? new Error(known) : err} />}
      {!pending && !hash && (
        <>
          <Button size="lg" className="w-full" loading={busy || !signature} disabled={short} onClick={pay}>
            <Wallet className="w-4 h-4" strokeWidth={2} />
            {signature ? t(lang, 'Trả bằng ví (testnet)', 'Pay with wallet (testnet)') : t(lang, 'Đang chuẩn bị báo giá…', 'Preparing the quote…')}
          </Button>
          <CancelAndSimulate lang={lang} order={order} simulate={false} />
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

function AfterPayment({ lang, order, onBuyAnother }: { lang: Lang; order: Order; onBuyAnother?: () => void }) {
  const paid = orderStep(order.status) >= 1 && order.status !== 'REFUNDED';
  const open = order.status === 'CLAIM_WINDOW';

  return (
    <div className="space-y-4">
      <StatusLine lang={lang} order={order} />
      {order.license_tier && (
        <p className="text-xs text-slate-500">
          {t(lang, 'Giấy phép', 'License')} <strong className="text-[#0A2540] dark:text-white">{tierName(lang, order.license_tier)}</strong>
          {order.project_name && <> · {order.project_name}</>}
        </p>
      )}
      {paid && order.status !== 'REFUND_PENDING' && <DownloadButton lang={lang} assetId={order.asset_id} />}
      {open && (
        <>
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <Clock className="w-3.5 h-3.5" strokeWidth={2} />
            {t(lang, `Kiểm tra gói trước ${formatDate(order.claim_window_ends_at, lang)}; sau đó đơn tự hoàn tất. Có vấn đề thì báo ở trang đơn hàng.`, `Check the bundle before ${formatDate(order.claim_window_ends_at, lang)}; after that the order completes automatically. Report a problem from the order page.`)}
          </p>
          <div className="flex gap-2">
            <ConfirmCompletion lang={lang} order={order} className="flex-1" />
            <Button variant="ghost" onClick={() => requestOpen({ tab: 'asset-orders' })}>{t(lang, 'Xem đơn hàng', 'View order')}</Button>
          </div>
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
      {paid && onBuyAnother && (
        <Button variant="ghost" size="sm" className="w-full" onClick={onBuyAnother}>{t(lang, 'Mua thêm một giấy phép', 'Buy another license')}</Button>
      )}
    </div>
  );
}
