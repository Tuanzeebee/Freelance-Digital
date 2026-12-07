'use client';
// Review of the AI's draft for the upload form (spec 2026-12-07 §3.4), the asset twin of
// JobAiSuggestions. Inline above the form, not a modal. Ticking only selects; the form changes on
// "Điền vào form". A field the seller filled shows Keep / Replace, Keep by default. License and price
// appear only when the bundle stated them; otherwise they are listed to fill in, with the reference
// price as a hint that is never applied.
import React, { useId, useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';

import {
  applyAssetPicks, buildAssetRows, filledFields, type AssetAiForm, type AssetAiOutput, type AssetPick, type AssetRow,
  type AssetRowKey, type CategoryValue, type LicenseValue,
} from '@/lib/assetAi';
import type { AiStatus } from '@/lib/jobAi';
import type { AssetType, Category } from '@/lib/assets';
import { formatVND } from '@/lib/format';
import { tierName } from '@/lib/licenses';

import { Lang, assetTypeLabel, t } from './ui';
import styles from './upload-asset.module.css';

interface Props {
  lang: Lang;
  output: AssetAiOutput;
  categories: Category[];
  /** The form as it is now: decides Keep / Replace and what tags merge with. */
  form: AssetAiForm;
  /** Credit balance after the run. */
  balance?: number;
  onApply: (patch: Partial<AssetAiForm>) => void;
  onClose: () => void;
}

const BADGE: Record<AiStatus, [vn: string, en: string]> = {
  found: ['Từ gói', 'From the bundle'],
  inferred: ['AI suy đoán', 'AI inferred'],
  unclear: ['Cần xác nhận', 'Needs confirming'],
};

export default function AssetAiSuggestions({ lang, output, categories, form, balance, onApply, onClose }: Props) {
  const headingId = useId();
  const rows = useMemo(() => buildAssetRows(output, categories.map((c) => c.slug)), [output, categories]);
  const [picks, setPicks] = useState<Record<string, AssetPick>>(() =>
    Object.fromEntries(rows.map((r) => [r.key, { key: r.key, value: r.value, checked: r.value !== null, replace: false }])));
  const set = (k: AssetRowKey, patch: Partial<AssetPick>) => setPicks((p) => ({ ...p, [k]: { ...p[k], ...patch } }));

  const label: Record<AssetRowKey, string> = {
    title: t(lang, 'Tiêu đề', 'Title'), category: t(lang, 'Danh mục', 'Category'), asset_type: t(lang, 'Loại tài sản', 'Asset type'),
    description: t(lang, 'Mô tả', 'Description'), tags: 'Tags', license: t(lang, 'Giấy phép & giá', 'License & price'),
  };
  const catName = (slug: string) => {
    const c = categories.find((x) => x.slug === slug);
    return c ? (lang === 'VN' ? c.name_vi : c.name_en) : slug;
  };
  const show = (k: AssetRowKey, v: AssetRow['value']): string => {
    if (v === null) return '';
    if (k === 'category') {
      const c = v as CategoryValue;
      return c.custom ? `${c.custom} (${t(lang, 'danh mục mới', 'new category')})` : catName(c.slug);
    }
    if (k === 'asset_type') return assetTypeLabel(lang, v as AssetType);
    if (k === 'tags') return (v as string[]).join(', ');
    if (k === 'license') {
      const l = v as LicenseValue;
      return l.vnd != null ? `${tierName(lang, l.tier)} · ${formatVND(l.vnd)}` : tierName(lang, l.tier);
    }
    return String(v);
  };
  const current: Partial<Record<AssetRowKey, string>> = {
    title: form.title, description: form.description.length > 80 ? `${form.description.slice(0, 80)}…` : form.description,
    category: form.customCategory || (form.category ? catName(form.category) : ''),
    asset_type: assetTypeLabel(lang, form.asset_type),
  };

  const usable = rows.filter((r) => r.value !== null);
  const unclear = rows.filter((r) => r.value === null);
  const chosen = Object.values(picks).filter((p) => p.checked && p.value !== null).length;
  const named = new Set<string>(unclear.map((r) => r.key));
  const missing = output.missing
    .map((m) => (m === 'suggested_price_vnd' ? 'license' : m))
    .filter((m, i, all): m is AssetRowKey => m in label && !named.has(m) && all.indexOf(m) === i);
  const ref = output.reference_price_vnd;

  const noSubmit = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') e.preventDefault(); };

  const row = (r: AssetRow) => {
    const p = picks[r.key];
    const id = `asset-ai-${r.key}`;
    const tier = r.key === 'license' ? (r.value as LicenseValue).tier : undefined;
    const filled = !!filledFields(form, tier)[r.key];
    const now = r.key === 'license' && tier ? show('license', { tier, vnd: Number(form.licenses[tier].price_vnd) || null }) : current[r.key] ?? '';
    const same = filled && now === show(r.key, p.value);
    return (
      <li key={r.key} className={styles.aiRow}>
        <input id={id} type="checkbox" checked={p.checked} onChange={(e) => set(r.key, { checked: e.target.checked })} />
        <div className={styles.aiRowBody}>
          <div className={styles.aiRowHead}>
            <label htmlFor={id}>{label[r.key]}</label>
            <span className={styles.aiBadge} data-status={r.status}>{t(lang, ...BADGE[r.status])}</span>
          </div>
          {r.key === 'title' ? (
            <input aria-label={label.title} className={styles.aiField} value={String(p.value ?? '')} maxLength={120}
              onChange={(e) => set('title', { value: e.target.value })} />
          ) : r.key === 'description' ? (
            <textarea aria-label={label.description} className={`${styles.aiField} resize-y`} rows={4} value={String(p.value ?? '')} maxLength={5000}
              onChange={(e) => set('description', { value: e.target.value })} />
          ) : r.key === 'tags' ? (
            <div className={styles.aiTags}>{(r.value as string[]).map((x) => <span key={x}>{x}</span>)}</div>
          ) : (
            <p className={styles.aiValue}>{show(r.key, p.value)}</p>
          )}
          {r.key === 'tags' && <p className={styles.aiReason}>{t(lang, 'Gộp với tag đang có, tối đa 10.', 'Merged with your tags, up to 10.')}</p>}
          {r.reason && <p className={styles.aiReason}>{r.reason}</p>}
          {same && <p className={styles.aiReason}>{t(lang, 'Giống giá trị đang có trong form.', 'Same as the form already has.')}</p>}
          {filled && !same && (
            <fieldset className={styles.aiChoice}>
              <legend className="sr-only">{t(lang, `${label[r.key]} đã có giá trị`, `${label[r.key]} already has a value`)}</legend>
              <span>{t(lang, 'Đang có: ', 'Current: ')}<b>{now || '…'}</b></span>
              {([[false, 'Giữ nguyên', 'Keep'], [true, 'Thay thế', 'Replace']] as const).map(([rep, vn, en]) => (
                <label key={vn}>
                  <input type="radio" name={`${id}-replace`} checked={p.replace === rep} onChange={() => set(r.key, { replace: rep })} />
                  {t(lang, vn, en)}
                </label>
              ))}
            </fieldset>
          )}
        </div>
      </li>
    );
  };

  return (
    <section aria-labelledby={headingId} className={styles.aiPanel} data-tone="review" onKeyDown={noSubmit}>
      <div className={styles.aiHead}>
        <div>
          <h3 id={headingId} className="flex items-center gap-2"><Sparkles className="w-4 h-4 text-[var(--upload-blue)]" aria-hidden />{t(lang, 'AI đề xuất cho form', 'What the AI suggests')}</h3>
          <p>{t(lang, 'Bỏ chọn mục không muốn dùng, sửa nếu cần, rồi bấm Điền vào form. Form chưa thay đổi gì.',
            'Untick what you do not want, edit if needed, then press Fill in the form. Nothing in the form has changed yet.')}</p>
        </div>
        <button type="button" className={styles.aiClose} onClick={onClose} aria-label={t(lang, 'Đóng đề xuất', 'Close suggestions')}><X className="w-4 h-4" aria-hidden /></button>
      </div>

      {usable.length > 0
        ? <ul className={styles.aiRows}>{usable.map(row)}</ul>
        : <p className={styles.aiReason}>{t(lang, 'AI không tìm thấy gì để điền. Hãy thêm README mô tả sản phẩm vào gói rồi thử lại.', 'The AI found nothing to fill in. Add a README that describes the product, then try again.')}</p>}

      {(unclear.length > 0 || missing.length > 0) && (
        <section className={styles.aiTodo} aria-label={t(lang, 'Bạn cần tự điền', 'You still need to fill in')}>
          <h4>{t(lang, 'Bạn cần tự điền', 'You still need to fill in')}</h4>
          <ul>
            {[...unclear.map((r) => r.key), ...missing].map((k) => {
              const r = unclear.find((x) => x.key === k);
              return (
                <li key={k}>
                  <b>{label[k]}</b>
                  <span className={styles.aiBadge} data-status="unclear">{t(lang, ...BADGE.unclear)}</span>
                  {r?.reason && <span>{r.reason}</span>}
                  {k === 'license' && ref && (
                    <span>{t(lang,
                      `Giá tham khảo: ${formatVND(ref.value)} (thường ${formatVND(ref.low)}–${formatVND(ref.high)}). Chỉ để tham khảo, không tự điền.`,
                      `Reference price: ${formatVND(ref.value)} (usually ${formatVND(ref.low)}–${formatVND(ref.high)}). A hint only, not filled in.`)}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className={styles.aiFoot}>
        {balance != null && <small>{t(lang, `Còn ${balance} Credit`, `${balance} Credits left`)}</small>}
        <div>
          <button type="button" className={styles.aiGhost} onClick={onClose}>{t(lang, 'Đóng', 'Close')}</button>
          <button type="button" className={styles.aiApply} disabled={chosen === 0} onClick={() => onApply(applyAssetPicks(Object.values(picks), form))}>
            {t(lang, `Điền vào form (${chosen} mục)`, `Fill in the form (${chosen})`)}
          </button>
        </div>
      </div>
    </section>
  );
}
