'use client';
// The VietQR block shared by asset checkout (CheckoutPanel) and plan checkout (BillingCheckout):
// the bank's QR image, the values to type by hand, and the time left on the code. It never says a
// payment arrived; the caller shows what escrow-service or billing-service reports.
import React, { useEffect, useState } from 'react';
import { Clock, Landmark } from 'lucide-react';

import { formatVND } from '@/lib/format';
import { formatCountdown, msLeft } from '@/lib/orders';

import { CopyValue, Lang, t } from '../marketplace/ui';

export function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}

export function Countdown({ lang, until }: { lang: Lang; until: string }) {
  const left = msLeft(until, useNow(true));
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums ${left < 120_000 ? 'text-rose-600' : 'text-slate-500'}`}>
      <Clock className="w-3.5 h-3.5" strokeWidth={2} />
      {left > 0 ? `${t(lang, 'Hết hạn sau', 'Expires in')} ${formatCountdown(left)}` : t(lang, 'Đang kiểm tra…', 'Checking…')}
    </span>
  );
}

export interface PaymentQRProps {
  lang: Lang;
  imageUrl: string;
  /** Alt text naming what is paid ("order X", "invoice Y"). */
  alt: string;
  amountVnd: number;
  accountNo: string;
  accountName: string;
  /** The transfer note that matches the payment to its order or invoice. */
  content: string;
  expiresAt: string;
  /** A chip on the left of the countdown (e.g. "Awaiting transfer"). */
  status?: React.ReactNode;
  /** What happens once the bank reports the transfer. */
  note: string;
}

export default function PaymentQR({ lang, imageUrl, alt, amountVnd, accountNo, accountName, content, expiresAt, status, note }: PaymentQRProps) {
  const rows: [string, React.ReactNode][] = [
    [t(lang, 'Số tiền', 'Amount'), <CopyValue key="a" lang={lang} value={String(amountVnd)} display={formatVND(amountVnd)} />],
    [t(lang, 'Số tài khoản', 'Account no.'), <CopyValue key="n" lang={lang} value={accountNo} />],
    [t(lang, 'Chủ tài khoản', 'Account name'), <span key="h" className="font-mono text-[12px]">{accountName}</span>],
    [t(lang, 'Nội dung CK', 'Transfer note'), <CopyValue key="c" lang={lang} value={content} />],
  ];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2" role="status">
        {status ?? <span />}
        <Countdown lang={lang} until={expiresAt} />
      </div>
      <img src={imageUrl} alt={alt} className="rounded-xl border border-slate-200 dark:border-white/[0.08] w-full max-w-[18rem] mx-auto aspect-square object-contain bg-white p-2" />
      <dl className="space-y-2 text-[13px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 min-h-[2.75rem]">
            <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
            <dd className="min-w-0 truncate">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="flex gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 rounded-xl px-3 py-2">
        <Landmark className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden />
        {note}
      </p>
    </div>
  );
}
