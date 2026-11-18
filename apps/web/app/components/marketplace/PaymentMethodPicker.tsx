'use client';
// How the buyer pays for this asset (ADR-011, ADR-054). VietQR is real money and
// the wallet spends testnet tokens, so a listing takes one or the other: the option
// that does not apply stays visible, disabled, with the reason under it.
import React, { useId } from 'react';
import { QrCode, Wallet } from 'lucide-react';

import type { PayChoice, PayOption } from '@/lib/orders';
import { Lang, t } from './ui';

const LOOK = {
  vietqr: { icon: QrCode, vn: 'VietQR', en: 'VietQR' },
  wallet: { icon: Wallet, vn: 'Ví testnet', en: 'Testnet wallet' },
};

export default function PaymentMethodPicker({ lang, options, value, onChange }: {
  lang: Lang; options: PayOption[]; value?: PayChoice; onChange: (v: PayChoice) => void;
}) {
  const name = useId();
  const off = options.find((o) => !o.enabled);
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium text-slate-500">{t(lang, 'Thanh toán bằng', 'Pay with')}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((o) => {
          const { icon: Icon, vn, en } = LOOK[o.id];
          return (
            <label key={o.id} className={o.enabled ? 'cursor-pointer' : 'cursor-not-allowed'}>
              <input type="radio" name={name} className="peer sr-only" disabled={!o.enabled}
                checked={value === o.id} onChange={() => onChange(o.id)} />
              <span className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/[0.08] text-[13px] font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:border-brand-cobalt/50 peer-checked:border-brand-cobalt peer-checked:bg-brand-cobalt/5 peer-checked:text-brand-cobalt peer-focus-visible:ring-2 peer-focus-visible:ring-brand-cobalt/40 peer-disabled:border-slate-200 peer-disabled:text-slate-400 peer-disabled:hover:border-slate-200 dark:peer-disabled:border-white/[0.08] dark:peer-disabled:text-slate-500">
                <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden />{t(lang, vn, en)}
              </span>
            </label>
          );
        })}
      </div>
      {off && (
        <p className="text-xs leading-relaxed text-slate-500">
          {off.id === 'vietqr'
            ? t(lang, 'Tài sản demo chỉ nhận token testnet, không nhận tiền thật.', 'Demo assets take testnet tokens only, never real money.')
            : t(lang, 'Ví testnet chỉ dùng được cho tài sản demo.', 'The testnet wallet only works for demo assets.')}
        </p>
      )}
    </fieldset>
  );
}
