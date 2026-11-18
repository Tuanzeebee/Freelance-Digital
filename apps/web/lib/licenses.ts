// License tiers (ADR-050): what each tier allows, the versioned terms a buyer
// accepts, and the seller's per-tier draft as the form edits it. Pure: no
// React, so the rules are unit-tested and shared by every screen.
import { formatEther } from 'viem';

import type { AssetLicense, License, LicenseInput } from './assets';
import { parseAVAX, parseVND } from './format';

type Lang = 'VN' | 'EN';
const t = (lang: Lang, vn: string, en: string) => (lang === 'VN' ? vn : en);

export const TIERS: License[] = ['personal', 'commercial', 'extended'];

/** The terms version escrow stamps on an order (escrow LicenseTermsVersion). */
export const TERMS_VERSION = '2026-11';

export const MAX_SLOTS = 10;
export const MAX_PRIOR_NOTE = 500;
export const MAX_PROJECT_NAME = 120;

export function tierName(lang: Lang, tier: License): string {
  return { personal: t(lang, 'Cá nhân', 'Personal'), commercial: t(lang, 'Thương mại', 'Commercial'), extended: t(lang, 'Mở rộng', 'Extended') }[tier];
}

/** ADR-050 D3 labels by Extended slots. */
export function slotLabel(lang: Lang, slots: number): string {
  if (slots <= 1) return t(lang, 'Độc quyền', 'Exclusive');
  if (slots <= 3) return t(lang, 'Rất khan hiếm', 'Very scarce');
  if (slots <= 5) return t(lang, 'Giới hạn', 'Limited');
  return t(lang, 'Số lượng giới hạn', 'Limited quantity');
}

/** What a buyer may and may not do under a tier (ADR-050 D2). */
export function rights(lang: Lang, tier: License): { can: string[]; cannot: string[] } {
  const resaleFile = t(lang, 'Bán lại, chia sẻ hoặc phát tán file gốc', 'Resell, share or redistribute the source files');
  const thirdParty = t(lang, 'Vi phạm quyền của bên thứ ba', 'Infringe third-party rights');
  switch (tier) {
    case 'personal':
      return {
        can: [t(lang, 'Dùng cho dự án cá nhân, học tập, không thu tiền', 'Use in personal, non-paying projects and for learning')],
        cannot: [
          t(lang, 'Dùng trong sản phẩm hoặc dịch vụ thương mại', 'Use in a commercial product or service'),
          t(lang, 'Làm sản phẩm cho khách hàng', 'Build products for clients'),
          resaleFile,
        ],
      };
    case 'commercial':
      return {
        can: [
          t(lang, 'Dùng trong 1 sản phẩm cuối thương mại (ghi tên dự án khi mua)', 'Use in 1 commercial end product (named at checkout)'),
          t(lang, 'Làm sản phẩm đó cho khách hàng của bạn', 'Build that product for your client'),
        ],
        cannot: [
          t(lang, 'Bán lại sản phẩm cuối dưới dạng template hoặc bộ công cụ', 'Resell the end product as a template or kit'),
          t(lang, 'Dùng cho sản phẩm thứ hai (mua thêm một giấy phép)', 'Use it in a second product (buy another license)'),
          resaleFile,
        ],
      };
    case 'extended':
      return {
        can: [
          t(lang, 'Dùng thương mại trong nhiều sản phẩm cuối', 'Commercial use in several end products'),
          t(lang, 'Bán lại sản phẩm cuối xây dựng từ tài sản', 'Sell end products built with the asset'),
        ],
        cannot: [resaleFile, thirdParty],
      };
  }
}

/**
 * The license terms of TERMS_VERSION, as the buyer accepts them and the
 * certificate prints them. Draft wording: an IP lawyer reviews it before
 * real sales (ADR-050 D7.1).
 */
export function termsClauses(lang: Lang, tier: License): { title: string; body: string }[] {
  const r = rights(lang, tier);
  return [
    { title: t(lang, 'Các bên', 'Parties'), body: t(lang,
      'Bên cấp phép là người bán đăng tài sản trên Prova. Bên nhận phép là người mua đứng tên đơn hàng. Prova là sàn trung gian, không phải một bên của giấy phép.',
      'The licensor is the seller who listed the asset on Prova. The licensee is the buyer named on the order. Prova is the marketplace, not a party to the license.') },
    { title: t(lang, 'Đối tượng', 'Subject'), body: t(lang,
      'Đúng phiên bản nội dung và mã băm ghi trên chứng nhận. Bản cập nhật sau này của người bán không thuộc giấy phép này nếu không được cấp riêng.',
      'The content version and hash printed on the certificate. Later updates by the seller are not covered unless licensed separately.') },
    { title: t(lang, 'Phạm vi', 'Scope'), body: [
      t(lang, 'Lãnh thổ: toàn cầu. Không chuyển nhượng giấy phép cho người khác.', 'Territory: worldwide. The license cannot be transferred.'),
      t(lang, 'Được: ', 'Allowed: ') + r.can.join('; ') + '.',
      t(lang, 'Không được: ', 'Not allowed: ') + r.cannot.join('; ') + '.',
    ].join(' ') },
    { title: t(lang, 'Thời hạn', 'Duration'), body: t(lang,
      'Vô thời hạn kể từ ngày cấp. Giấy phép chấm dứt khi đơn được hoàn tiền hoặc khi có quyết định vi phạm. Giấy phép độc quyền có hiệu lực từ ngày cấp, không áp dụng ngược cho giấy phép đã cấp trước đó.',
      'Perpetual from the issue date. It ends if the order is refunded or a violation is decided. An exclusive license runs from its issue date and does not affect licenses granted before it.') },
    { title: t(lang, 'Thanh toán và luật áp dụng', 'Payment and governing law'), body: t(lang,
      'Giá và phương thức thanh toán ghi trên đơn hàng. Giấy phép chịu sự điều chỉnh của pháp luật Việt Nam.',
      'Price and payment method as on the order. The license is governed by the laws of Vietnam.') },
  ];
}

/** What the seller is editing for one tier; `on` = offered. */
export interface LicenseDraft {
  on: boolean;
  price_vnd: string;
  price_avax: string;
  slots: number;
  attribution: boolean;
  prior: '' | 'none' | 'some';
  note: string;
}
export type LicenseDrafts = Record<License, LicenseDraft>;

const blank = (): LicenseDraft => ({ on: false, price_vnd: '', price_avax: '', slots: 3, attribution: false, prior: '', note: '' });
export const blankDrafts = (): LicenseDrafts => ({ personal: blank(), commercial: blank(), extended: blank() });

const avaxInput = (wei: string | null | undefined) => (wei ? formatEther(BigInt(wei)) : '');

/** The asset's licenses as drafts; a legacy asset shows its single license. */
export function draftsFromAsset(a: {
  licenses?: AssetLicense[]; license: License; price_vnd: number | null; price_avax_wei: string | null;
}): LicenseDrafts {
  const d = blankDrafts();
  const rows: Pick<AssetLicense, 'tier' | 'price_vnd' | 'price_avax_wei'>[] & Partial<AssetLicense>[] = a.licenses?.length
    ? a.licenses
    : a.price_vnd != null ? [{ tier: a.license, price_vnd: a.price_vnd, price_avax_wei: a.price_avax_wei ?? '' }] : [];
  for (const l of rows) {
    d[l.tier] = {
      on: true, price_vnd: String(l.price_vnd), price_avax: avaxInput(l.price_avax_wei),
      slots: l.slots ?? 3, attribution: !!l.attribution_required,
      prior: l.prior_licenses ?? '', note: l.prior_licenses_note ?? '',
    };
  }
  return d;
}

/** One problem with a draft, or null; checked in TIERS order. */
export function draftError(lang: Lang, d: LicenseDrafts): string | null {
  const on = TIERS.filter((tier) => d[tier].on);
  if (!on.length) return t(lang, 'Bật ít nhất một giấy phép.', 'Offer at least one license.');
  for (const tier of on) {
    const x = d[tier];
    const name = tierName(lang, tier);
    if (!parseVND(x.price_vnd)) return t(lang, `Giá VND của gói ${name} không hợp lệ.`, `Invalid VND price for ${name}.`);
    if (x.price_avax.trim() && !parseAVAX(x.price_avax)) return t(lang, `Giá AVAX của gói ${name} không hợp lệ.`, `Invalid AVAX price for ${name}.`);
    if (tier === 'extended') {
      if (!Number.isInteger(x.slots) || x.slots < 1 || x.slots > MAX_SLOTS) return t(lang, 'Số suất Mở rộng từ 1 đến 10.', 'Extended needs 1 to 10 slots.');
      if (x.slots === 1 && !x.prior) return t(lang, 'Gói độc quyền cần khai báo giấy phép đã cấp ngoài Prova.', 'An exclusive license must declare licenses granted outside Prova.');
      if (x.slots === 1 && x.prior === 'some' && !x.note.trim()) return t(lang, 'Mô tả ngắn các giấy phép đã cấp ngoài Prova.', 'Briefly describe the licenses granted outside Prova.');
      if (x.note.trim().length > MAX_PRIOR_NOTE) return t(lang, 'Mô tả tối đa 500 ký tự.', 'At most 500 characters.');
    }
  }
  return null;
}

/** The PATCH licenses payload; call after draftError returned null. */
export function draftsToInput(d: LicenseDrafts): LicenseInput[] {
  return TIERS.filter((tier) => d[tier].on).map((tier) => {
    const x = d[tier];
    const out: LicenseInput = { tier, price_vnd: parseVND(x.price_vnd) ?? 0, price_avax_wei: parseAVAX(x.price_avax) ?? '' };
    if (tier === 'commercial' && x.attribution) out.attribution_required = true;
    if (tier === 'extended') {
      out.slots = x.slots;
      if (x.slots === 1) {
        out.prior_licenses = x.prior as 'none' | 'some';
        if (x.prior === 'some') out.prior_licenses_note = x.note.trim();
      }
    }
    return out;
  });
}

/** The cheapest offered tier: what POST /assets records as `license`. */
export function cheapestTier(d: LicenseDrafts): License {
  const on = TIERS.filter((tier) => d[tier].on);
  return on.reduce((best, tier) => ((parseVND(d[tier].price_vnd) ?? Infinity) < (parseVND(d[best].price_vnd) ?? Infinity) ? tier : best), on[0] ?? 'personal');
}

/** A buyer's project name: required for Commercial, optional for Extended, none for Personal. */
export function projectNameError(lang: Lang, tier: License, name: string): string | null {
  const v = name.trim();
  if (tier === 'commercial' && !v) return t(lang, 'Ghi tên sản phẩm hoặc dự án sẽ dùng tài sản.', 'Name the product or project that will use the asset.');
  if (v.length > MAX_PROJECT_NAME) return t(lang, 'Tên dự án tối đa 120 ký tự.', 'Project name is at most 120 characters.');
  return null;
}

/** The asset's licenses as a buyer sees them: rows, or the legacy single license. */
export function offeredLicenses(a: {
  licenses?: AssetLicense[]; license: License; price_vnd: number | null; price_avax_wei: string | null;
}): AssetLicense[] {
  if (a.licenses?.length) return a.licenses;
  if (a.price_vnd == null) return [];
  return [{ tier: a.license, price_vnd: a.price_vnd, price_avax_wei: a.price_avax_wei ?? '', slots: null,
    attribution_required: false, prior_licenses: null, prior_licenses_note: null, warranty_at: null }];
}

/** Public verification link for a code. */
export const verifyHref = (code: string) => `/verify?code=${encodeURIComponent(code)}`;

/** Drafts restored from browser storage: anything malformed falls back to blank. */
export function sanitizeDrafts(x: unknown): LicenseDrafts {
  const out = blankDrafts();
  if (!x || typeof x !== 'object') return out;
  for (const tier of TIERS) {
    const v = (x as Record<string, unknown>)[tier] as Partial<LicenseDraft> | undefined;
    if (!v || typeof v !== 'object') continue;
    out[tier] = {
      on: v.on === true,
      price_vnd: typeof v.price_vnd === 'string' ? v.price_vnd : '',
      price_avax: typeof v.price_avax === 'string' ? v.price_avax : '',
      slots: typeof v.slots === 'number' && v.slots >= 1 && v.slots <= MAX_SLOTS ? Math.round(v.slots) : 3,
      attribution: v.attribution === true,
      prior: v.prior === 'none' || v.prior === 'some' ? v.prior : '',
      note: typeof v.note === 'string' ? v.note.slice(0, MAX_PRIOR_NOTE) : '',
    };
  }
  return out;
}
