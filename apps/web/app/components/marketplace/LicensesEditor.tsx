'use client';
// Seller side of ADR-050: which licenses an asset sells, at what price, with
// what conditions. Each tier is a row; its dialog edits a copy and applies it.
import React, { useState } from 'react';
import { Box, Building2, Check, ChevronRight, Minus, Plus, ShieldCheck, TriangleAlert, UserRound, X } from 'lucide-react';

import type { License } from '../../../lib/assets';
import type { AssistInput } from '../../../lib/assist';
import { formatVND, parseVND } from '../../../lib/format';
import {
  blankDrafts, draftError, MAX_PRIOR_NOTE, MAX_SLOTS, rights, slotLabel, TIERS, tierName,
  type LicenseDraft, type LicenseDrafts,
} from '../../../lib/licenses';
import { DIALOG_BTN, Dialog } from '../project-ui';
import { PriceRecommendationPanel } from './AssetAssist';
import { heading, input, Lang, licenseDetail, PriceFields, t } from './ui';

export const TIER_ICON: Record<License, React.ElementType> = { personal: UserRound, commercial: Building2, extended: Box };

/** Can / cannot lists of a tier, shared by the seller and buyer dialogs. */
export function RightsList({ lang, tier, who = 'buyer' }: { lang: Lang; tier: License; who?: 'buyer' | 'you' }) {
  const r = rights(lang, tier);
  const can = who === 'you' ? t(lang, 'Bạn được', 'You may') : t(lang, 'Người mua được', 'Buyers may');
  const cannot = who === 'you' ? t(lang, 'Bạn không được', 'You may not') : t(lang, 'Người mua không được', 'Buyers may not');
  return (
    <div className="grid sm:grid-cols-2 gap-4">
      {[{ title: can, items: r.can, ok: true }, { title: cannot, items: r.cannot, ok: false }].map((g) => (
        <div key={g.title}>
          <p className={`text-xs font-bold mb-2 ${heading}`}>{g.title}</p>
          <ul className="space-y-1.5">
            {g.items.map((s) => (
              <li key={s} className="flex gap-2 text-[13px] leading-snug text-slate-600 dark:text-slate-300">
                {g.ok
                  ? <Check className="w-4 h-4 shrink-0 mt-px text-emerald-600 dark:text-emerald-400" aria-hidden />
                  : <X className="w-4 h-4 shrink-0 mt-px text-rose-500" aria-hidden />}
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** One line under a tier name: price, slots, conditions. */
function summary(lang: Lang, tier: License, d: LicenseDraft): string {
  const parts = [formatVND(parseVND(d.price_vnd))];
  if (tier === 'extended') parts.push(d.slots === 1 ? slotLabel(lang, 1) : `${d.slots} ${t(lang, 'suất', 'slots')} · ${slotLabel(lang, d.slots)}`);
  if (tier === 'commercial' && d.attribution) parts.push(t(lang, 'bắt buộc ghi nguồn', 'attribution required'));
  return parts.join(' · ');
}

export function LicensesEditor({
  lang, value, onChange, warranty, onWarranty, disabled, assist,
}: {
  lang: Lang;
  /** Asset details for the AI price suggestion inside each license dialog; none = no suggestion. */
  assist?: AssistInput;
  value: LicenseDrafts;
  onChange: (d: LicenseDrafts) => void;
  warranty: boolean;
  onWarranty: (v: boolean) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState<License | null>(null);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  return (
    <div className="space-y-3">
      <ul className="space-y-2" aria-label={t(lang, 'Các giấy phép', 'Licenses')}>
        {TIERS.map((tier) => {
          const d = value[tier];
          const Icon = TIER_ICON[tier];
          return (
            <li key={tier}>
              <button
                type="button"
                disabled={disabled}
                aria-haspopup="dialog"
                onClick={(e) => { setOpener(e.currentTarget); setOpen(tier); }}
                className={`w-full flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-cobalt/15 ${
                  d.on ? 'border-brand-cobalt bg-blue-50/60 dark:bg-brand-cobalt/[0.08]' : 'border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20'
                }`}
              >
                <span className={`w-9 h-9 shrink-0 rounded-xl grid place-items-center ${d.on ? 'bg-brand-cobalt text-white' : 'bg-slate-100 dark:bg-white/[0.06] text-slate-500'}`}>
                  <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-[13px] font-semibold ${heading}`}>{tierName(lang, tier)}</span>
                  <span className={`block text-xs leading-snug ${d.on ? 'text-brand-cobalt font-semibold tabular-nums' : 'text-slate-500'}`}>
                    {d.on ? summary(lang, tier, d) : t(lang, 'Chưa bán — bấm để thiết lập', 'Not offered — click to set up')}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>

      <label className="flex gap-2.5 items-start p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] cursor-pointer has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-cobalt/15">
        <input
          type="checkbox"
          className="mt-0.5 w-4 h-4 accent-[#0052FF] shrink-0"
          checked={warranty}
          disabled={disabled}
          onChange={(e) => onWarranty(e.target.checked)}
        />
        <span className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <ShieldCheck className="inline w-3.5 h-3.5 mr-1 -mt-0.5 text-brand-cobalt" aria-hidden />
          {t(lang,
            'Tôi cam kết là tác giả, chủ sở hữu hoặc được phép cấp phép tài sản này, và các giấy phép trên là đúng.',
            'I confirm I am the author or owner of this asset, or may license it, and the licenses above are accurate.')}
        </span>
      </label>

      {open && (
        <LicenseDialog
          lang={lang}
          tier={open}
          draft={value[open]}
          assist={assist}
          returnFocusTo={opener}
          onClose={() => setOpen(null)}
          onApply={(d) => { onChange({ ...value, [open]: d }); setOpen(null); }}
        />
      )}
    </div>
  );
}

function LicenseDialog({
  lang, tier, draft, assist, onApply, onClose, returnFocusTo,
}: {
  lang: Lang; tier: License; draft: LicenseDraft; assist?: AssistInput;
  onApply: (d: LicenseDraft) => void; onClose: () => void; returnFocusTo: HTMLElement | null;
}) {
  const [d, setD] = useState<LicenseDraft>({ ...draft, on: true });
  const [error, setError] = useState<string | null>(null);
  const set = (p: Partial<LicenseDraft>) => { setD((x) => ({ ...x, ...p })); setError(null); };
  const exclusive = tier === 'extended' && d.slots === 1;

  const apply = () => {
    const only = { ...blankDrafts(), [tier]: d };
    const err = draftError(lang, only);
    if (err) return setError(err);
    onApply(d);
  };

  return (
    <Dialog
      size="wide"
      title={`${t(lang, 'Giấy phép', 'License')} ${tierName(lang, tier)}`}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      actions={
        <>
          {draft.on && (
            <button type="button" className={`${DIALOG_BTN.cancel} mr-auto text-rose-600 dark:text-rose-400`} onClick={() => onApply({ ...draft, on: false })}>
              {t(lang, 'Ngừng bán gói này', 'Stop offering')}
            </button>
          )}
          <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
          <button type="button" className={DIALOG_BTN.primary} onClick={apply}>
            {draft.on ? t(lang, 'Lưu thay đổi', 'Save changes') : t(lang, 'Bán gói này', 'Offer this license')}
          </button>
        </>
      }
    >
      <div className="max-h-[62vh] overflow-y-auto -mx-1 px-1 space-y-5">
        <p className="text-sm text-slate-500 leading-relaxed">{licenseDetail(lang, tier)}</p>
        <RightsList lang={lang} tier={tier} />

        <div className="space-y-2 pt-1">
          <p className={`text-xs font-bold ${heading}`}>{t(lang, 'Giá của gói này', 'Price of this license')}</p>
          <PriceFields lang={lang} required vnd={d.price_vnd} avax={d.price_avax} onChange={(p) => set({ price_vnd: p.vnd, price_avax: p.avax })} />
          {/* Suggested for this tier: the AI scales its price by the rights the license grants. */}
          {assist && (
            <PriceRecommendationPanel
              lang={lang}
              assist={{ ...assist, license: tier }}
              onApply={(p) => set({ price_vnd: p.vnd, price_avax: p.avax || d.price_avax })}
            />
          )}
          <p className="text-[11px] text-slate-500">
            {t(lang, 'Người mua trả bằng VietQR theo giá VND. Giá AVAX chỉ dùng cho bản demo ví trên Fuji.',
              'Buyers pay by VietQR at the VND price. AVAX prices only serve the Fuji wallet demo.')}
          </p>
        </div>

        {tier === 'commercial' && (
          <label className="flex gap-2.5 items-start cursor-pointer">
            <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[#0052FF]" checked={d.attribution} onChange={(e) => set({ attribution: e.target.checked })} />
            <span className="text-[13px] leading-snug">
              <span className={`font-semibold ${heading}`}>{t(lang, 'Bắt buộc ghi nguồn', 'Require attribution')}</span>
              <span className="block text-xs text-slate-500 mt-0.5">
                {t(lang, 'Chứng nhận của người mua sẽ kèm dòng ghi nguồn để họ đặt trong sản phẩm.', 'The buyer’s certificate carries a credit line to place in the product.')}
              </span>
            </span>
          </label>
        )}

        {tier === 'extended' && (
          <div className="space-y-3">
            <p className={`text-xs font-bold ${heading}`}>{t(lang, 'Số suất bán', 'Slots for sale')}</p>
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-white/10">
                <button type="button" aria-label={t(lang, 'Bớt một suất', 'One slot less')} disabled={d.slots <= 1}
                  onClick={() => set({ slots: d.slots - 1 })}
                  className="w-9 h-9 grid place-items-center text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed">
                  <Minus className="w-4 h-4" />
                </button>
                <output className={`w-8 text-center text-sm font-extrabold tabular-nums ${heading}`} aria-live="polite">{d.slots}</output>
                <button type="button" aria-label={t(lang, 'Thêm một suất', 'One slot more')} disabled={d.slots >= MAX_SLOTS}
                  onClick={() => set({ slots: d.slots + 1 })}
                  className="w-9 h-9 grid place-items-center text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${exclusive ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-brand-badge text-brand-cobalt'}`}>
                {slotLabel(lang, d.slots)}
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {t(lang,
                'Mỗi suất là một người mua. Sau lần bán đầu tiên, số suất chỉ có thể giảm và không thấp hơn số đã bán.',
                'Each slot is one buyer. After the first sale, slots can only go down, never below what was sold.')}
            </p>

            {exclusive && (
              <div className="space-y-3 p-3.5 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06]">
                <p className="flex gap-2 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                  <TriangleAlert className="w-4 h-4 shrink-0" aria-hidden />
                  {t(lang,
                    'Bán xong suất độc quyền, tài sản ngừng bán mọi giấy phép và không đăng bán lại được. Giấy phép đã cấp trước đó vẫn còn hiệu lực.',
                    'Once the exclusive slot sells, the asset stops selling every license and cannot be listed again. Licenses granted before stay valid.')}
                </p>
                <fieldset className="space-y-2">
                  <legend className={`text-[13px] font-semibold mb-1 ${heading}`}>
                    {t(lang, 'Tài sản này đã từng được cấp phép ở ngoài Prova chưa?', 'Was this asset ever licensed outside Prova?')}
                  </legend>
                  {(['none', 'some'] as const).map((v) => (
                    <label key={v} className="flex gap-2 items-center text-[13px] text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input type="radio" name="prior" className="w-4 h-4 accent-[#0052FF]" checked={d.prior === v} onChange={() => set({ prior: v })} />
                      {v === 'none' ? t(lang, 'Chưa từng', 'Never') : t(lang, 'Đã từng', 'Yes')}
                    </label>
                  ))}
                </fieldset>
                {d.prior === 'some' && (
                  <div>
                    <textarea
                      className={`${input} min-h-[84px] resize-y`}
                      maxLength={MAX_PRIOR_NOTE}
                      value={d.note}
                      onChange={(e) => set({ note: e.target.value })}
                      placeholder={t(lang, 'Nơi cấp, loại giấy phép, còn hiệu lực hay không', 'Where, which license, still valid or not')}
                      aria-label={t(lang, 'Mô tả giấy phép đã cấp ngoài Prova', 'Licenses granted outside Prova')}
                    />
                    <p className="text-[11px] text-slate-500 text-right tabular-nums">{d.note.length}/{MAX_PRIOR_NOTE}</p>
                  </div>
                )}
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {t(lang, 'Người mua thấy khai báo này trước khi mua, và nó được in trên chứng nhận độc quyền.',
                    'Buyers see this declaration before buying; it is printed on the exclusive certificate.')}
                </p>
              </div>
            )}
          </div>
        )}

        {error && <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">{error}</p>}
      </div>
    </Dialog>
  );
}
