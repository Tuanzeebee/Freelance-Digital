'use client';
// Buyer side of ADR-050: the asset's licenses as a radio group. One license per
// order; each option opens its terms. Sold-out tiers stay visible but disabled.
import React, { useState } from 'react';
import { FileText, TriangleAlert } from 'lucide-react';

import type { AssetLicense, License } from '../../../lib/assets';
import { formatAVAX, formatDate, formatVND } from '../../../lib/format';
import { slotLabel, termsClauses, TERMS_VERSION, tierName } from '../../../lib/licenses';
import type { LicenseAvailability } from '../../../lib/orders';
import { isSandbox } from '../../../lib/sandboxWallet';
import { useSession } from '../../../lib/session';
import { DIALOG_BTN, Dialog } from '../project-ui';
import { RightsList, TIER_ICON } from './LicensesEditor';
import { heading, Lang, t } from './ui';

type Avail = LicenseAvailability['licenses'][number] | undefined;

function badge(lang: Lang, l: AssetLicense, a: Avail): { text: string; warn: boolean } | null {
  if (a && !a.available) return { text: t(lang, 'Hết suất', 'Sold out'), warn: true };
  if (l.tier !== 'extended' || !l.slots) return null;
  if (l.slots === 1) return { text: slotLabel(lang, 1), warn: true };
  const left = a?.remaining ?? l.slots;
  return { text: `${t(lang, 'Còn', '')} ${left}/${l.slots} ${t(lang, 'suất', 'left')} · ${slotLabel(lang, l.slots)}`.trim(), warn: left <= 1 };
}

export function LicensePicker({ lang, licenses, availability, value, onChange }: {
  lang: Lang;
  licenses: AssetLicense[];
  availability?: LicenseAvailability;
  value: License | null;
  onChange: (tier: License) => void;
}) {
  const [terms, setTerms] = useState<AssetLicense | null>(null);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label={t(lang, 'Chọn giấy phép', 'Choose a license')} className="space-y-2">
        {licenses.map((l) => {
          const a = availability?.licenses.find((x) => x.tier === l.tier);
          const off = !!a && !a.available;
          const on = value === l.tier;
          const b = badge(lang, l, a);
          const Icon = TIER_ICON[l.tier];
          return (
            <div key={l.tier} className={`rounded-2xl border transition-colors ${
              on ? 'border-brand-cobalt bg-blue-50/60 dark:bg-brand-cobalt/[0.08]' : 'border-slate-200 dark:border-white/[0.08]'} ${off ? 'opacity-60' : ''}`}>
              <button
                type="button"
                role="radio"
                aria-checked={on}
                disabled={off}
                onClick={() => onChange(l.tier)}
                className="w-full flex items-center gap-3 p-3 text-left cursor-pointer disabled:cursor-not-allowed rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-cobalt/15"
              >
                <span className={`w-4 h-4 shrink-0 rounded-full border-2 grid place-items-center ${on ? 'border-brand-cobalt' : 'border-slate-300 dark:border-white/25'}`}>
                  {on && <span className="w-2 h-2 rounded-full bg-brand-cobalt" />}
                </span>
                <Icon className={`w-[18px] h-[18px] shrink-0 ${on ? 'text-brand-cobalt' : 'text-slate-500'}`} strokeWidth={1.75} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={`block text-[13px] font-semibold ${heading}`}>{tierName(lang, l.tier)}</span>
                  {b && <span className={`block text-[11px] font-semibold ${b.warn ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500'}`}>{b.text}</span>}
                </span>
                <span className={`text-[13px] font-bold tabular-nums ${heading}`}>{formatVND(l.price_vnd)}</span>
              </button>
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={(e) => { setOpener(e.currentTarget); setTerms(l); }}
                className="ml-10 mb-2.5 -mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-cobalt hover:underline cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden /> {t(lang, 'Xem quyền & điều khoản', 'Rights & terms')}
              </button>
            </div>
          );
        })}
      </div>
      {availability?.exclusive_sold && (
        <p className="flex gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-500/[0.06] rounded-xl px-3 py-2">
          <TriangleAlert className="w-4 h-4 shrink-0" aria-hidden />
          {t(lang, 'Giấy phép độc quyền đã được bán, tài sản ngừng bán.', 'The exclusive license has sold; this asset is no longer for sale.')}
        </p>
      )}
      {terms && <TermsDialog lang={lang} license={terms} returnFocusTo={opener} onClose={() => setTerms(null)} />}
    </div>
  );
}

function TermsDialog({ lang, license: l, onClose, returnFocusTo }: {
  lang: Lang; license: AssetLicense; onClose: () => void; returnFocusTo: HTMLElement | null;
}) {
  const exclusive = l.tier === 'extended' && l.slots === 1;
  const sandbox = isSandbox(useSession());
  return (
    <Dialog
      size="wide"
      title={`${t(lang, 'Giấy phép', 'License')} ${tierName(lang, l.tier)}`}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      actions={<button type="button" className={DIALOG_BTN.primary} onClick={onClose}>{t(lang, 'Đã hiểu', 'Got it')}</button>}
    >
      <div className="max-h-[62vh] overflow-y-auto -mx-1 px-1 space-y-5">
        <p className={`text-sm font-semibold tabular-nums ${heading}`}>
          {formatVND(l.price_vnd)}
          {sandbox && l.price_avax_wei && <span className="ml-2 text-xs font-medium text-slate-500">{formatAVAX(l.price_avax_wei)} {t(lang, '(demo Fuji)', '(Fuji demo)')}</span>}
        </p>
        <RightsList lang={lang} tier={l.tier} who="you" />
        {l.attribution_required && (
          <p className="text-xs text-slate-600 dark:text-slate-300">{t(lang, 'Người bán yêu cầu ghi nguồn trong sản phẩm của bạn; dòng ghi nguồn có trên chứng nhận.', 'The seller requires attribution in your product; the credit line is on your certificate.')}</p>
        )}
        {exclusive && (
          <div className="space-y-1.5 p-3.5 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            <p className="font-bold">{t(lang, 'Độc quyền từ ngày cấp', 'Exclusive from the issue date')}</p>
            <p>{t(lang, 'Sau khi bạn mua, tài sản ngừng bán trên Prova. Giấy phép đã cấp trước ngày đó vẫn còn hiệu lực.', 'After you buy, the asset stops selling on Prova. Licenses granted before that date stay valid.')}</p>
            <p>
              {t(lang, 'Người bán khai báo giấy phép ngoài Prova: ', 'Seller’s declaration of licenses outside Prova: ')}
              <strong>{l.prior_licenses === 'some' ? l.prior_licenses_note : t(lang, 'chưa từng cấp', 'none granted')}</strong>
              {l.warranty_at && <span className="block opacity-80">{t(lang, 'Khai báo ngày', 'Declared on')} {formatDate(l.warranty_at, lang)}</span>}
            </p>
          </div>
        )}
        <ol className="space-y-3 list-decimal pl-5">
          {termsClauses(lang, l.tier).map((c) => (
            <li key={c.title} className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
              <span className={`font-semibold ${heading}`}>{c.title}. </span>{c.body}
            </li>
          ))}
        </ol>
        <p className="text-[11px] text-slate-500">
          {t(lang, `Điều khoản phiên bản ${TERMS_VERSION}. Mã NFT/blockchain chỉ là bằng chứng kỹ thuật về giao dịch, không xác lập quyền tác giả.`,
            `Terms version ${TERMS_VERSION}. The NFT/on-chain record is technical evidence of the sale, not proof of authorship.`)}
        </p>
      </div>
    </Dialog>
  );
}
