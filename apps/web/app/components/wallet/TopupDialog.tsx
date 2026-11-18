'use client';
// Testnet top-up (ADR-054): pick an amount, then confirm a one-time link on the
// Sandbox Bank page, by scanning the QR or on this device. The QR is a plain
// link, not VietQR: a banking app cannot pay it and no money is involved.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, Smartphone, XCircle } from 'lucide-react';
import { encode } from 'uqr';

import { formatAVAX, shortAddress } from '@/lib/format';
import { TOPUP_PACKS, topupFailure, txUrl, useCreateTopup, useTopup, type Topup, type TopupPack } from '@/lib/sandboxWallet';
import { CHAIN } from '@/lib/wagmi';
import { Countdown } from '../billing/PaymentQR';
import { ErrorBox, Lang, t, useWalletGate } from '../marketplace/ui';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';

function QrCode({ value, label }: { value: string; label: string }) {
  const path = useMemo(() => {
    const { data } = encode(value, { ecc: 'M', border: 2 });
    return { size: data.length, d: data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join('') };
  }, [value]);
  // Dark on white in both themes: phone cameras need the contrast.
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${path.size} ${path.size}`} shapeRendering="crispEdges"
      className="w-52 h-52 mx-auto rounded-xl bg-white border border-slate-200">
      <path d={path.d} fill="#0A2540" />
    </svg>
  );
}

const amountText = (wei: string) => `${formatAVAX(wei)} testnet`;

function Progress({ lang, topup, url }: { lang: Lang; topup: Topup; url: string }) {
  const explorer = topup.tx_hash ? txUrl(topup.chain_id, topup.tx_hash) : null;
  switch (topup.status) {
    case 'CREATED':
      return (
        <div className="space-y-3">
          <QrCode value={url} label={t(lang, 'Mã QR mở trang Sandbox Bank', 'QR code that opens the Sandbox Bank page')} />
          <div className="text-center space-y-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">{amountText(topup.amount_wei)}</p>
            <p className="text-xs text-slate-500">{t(lang, 'Gửi tới ví', 'To wallet')} <span className="font-mono">{shortAddress(topup.address)}</span></p>
            <Countdown lang={lang} until={topup.expires_at} />
          </div>
          <p className="flex gap-2 text-xs leading-relaxed text-slate-500">
            <Smartphone className="w-4 h-4 shrink-0" aria-hidden />
            {t(lang, 'Quét bằng camera điện thoại để mở Sandbox Bank. Đây không phải VietQR, app ngân hàng không trả được mã này.',
              'Scan with your phone camera to open Sandbox Bank. This is not VietQR: banking apps cannot pay it.')}
          </p>
          <a href={url} target="_blank" rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-brand-cobalt hover:bg-brand-cobalt/5">
            {t(lang, 'Xác nhận trên máy này', 'Confirm on this device')} <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          </a>
        </div>
      );
    case 'CONFIRMED':
      return (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-brand-cobalt" aria-hidden />
          {t(lang, 'Đã xác nhận. Đang gửi token tới ví của bạn…', 'Confirmed. Sending the tokens to your wallet…')}
        </p>
      );
    case 'SENT':
      return (
        <div role="status" className="space-y-2">
          <p className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="w-4 h-4" aria-hidden />
            {t(lang, `Đã gửi ${amountText(topup.amount_wei)} tới ví của bạn.`, `Sent ${amountText(topup.amount_wei)} to your wallet.`)}
          </p>
          {explorer && (
            <a href={explorer} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-brand-cobalt hover:underline">
              {t(lang, 'Xem giao dịch', 'View transaction')} <ExternalLink className="w-3.5 h-3.5" aria-hidden />
            </a>
          )}
        </div>
      );
    default:
      return (
        <p role="alert" className="flex items-start gap-2 text-sm text-rose-700 dark:text-rose-300">
          <XCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
          {topup.status === 'EXPIRED' ? t(lang, 'Mã đã hết hạn. Hãy tạo mã mới.', 'This code has expired. Create a new one.') : topupFailure(lang, topup.reason)}
        </p>
      );
  }
}

export default function TopupDialog({ lang, returnFocusTo, onClose, onSent }: {
  lang: Lang; returnFocusTo?: HTMLElement | null; onClose: () => void; onSent?: () => void;
}) {
  const gate = useWalletGate();
  const create = useCreateTopup();
  const [made, setMade] = useState<{ topup: Topup; url: string } | null>(null);
  const [busy, setBusy] = useState<TopupPack | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const live = useTopup(made?.topup.id);
  const topup = live.data ?? made?.topup;

  const told = useRef(false);
  useEffect(() => {
    if (topup?.status === 'SENT' && !told.current) {
      told.current = true;
      onSent?.();
    }
  }, [topup?.status, onSent]);

  async function pick(pack: TopupPack) {
    setBusy(pack);
    setErr(null);
    try {
      await gate.accountWallet(); // the access token must carry the wallet that receives the tokens
      setMade(await create.mutateAsync({ chainId: CHAIN.id, pack }));
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(null);
    }
  }

  const again = topup?.status === 'FAILED' || topup?.status === 'EXPIRED';
  return (
    <Dialog
      title={t(lang, 'Nạp token testnet', 'Top up testnet tokens')}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      actions={<>
        {again && <button type="button" className={DIALOG_BTN.primary} onClick={() => { setMade(null); told.current = false; }}>{t(lang, 'Tạo mã mới', 'Create a new code')}</button>}
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Đóng', 'Close')}</button>
      </>}
    >
      {made && topup ? <Progress lang={lang} topup={topup} url={made.url} /> : (
        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t(lang, `Token thử nghiệm trên ${CHAIN.name}, miễn phí và không có giá trị. Số lần nạp mỗi ngày có giới hạn.`,
              `Test tokens on ${CHAIN.name}, free and without value. Top-ups per day are limited.`)}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {TOPUP_PACKS.map((p) => (
              <button key={p.id} type="button" disabled={!!busy} onClick={() => pick(p.id)}
                className="h-16 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-extrabold tabular-nums text-slate-900 dark:text-white inline-flex items-center justify-center gap-2 cursor-pointer transition-colors enabled:hover:border-brand-cobalt disabled:opacity-50">
                {busy === p.id && <Loader2 className="w-4 h-4 animate-spin text-brand-cobalt" aria-hidden />}
                {amountText(p.wei)}
              </button>
            ))}
          </div>
          {!!err && <ErrorBox lang={lang} error={err} />}
        </div>
      )}
    </Dialog>
  );
}
