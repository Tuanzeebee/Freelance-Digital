'use client';
// Super admin: plan prices and benefits, AI action credit prices (spec §3.5). Every save shows
// old → new, who it touches, and takes a reason; the server keeps the history.
import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';

import { useUserNames } from '@/lib/adminQuery';
import { planLabel, type Plan, type PlanCode } from '@/lib/billing';
import {
  useAdminPlans, useUpdateAiAction, useUpdatePlan,
  type AdminAiAction, type AiActionInput, type AuditEntry, type PlanInput,
} from '@/lib/billingAdmin';
import { formatDayTime, formatVND } from '@/lib/format';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { Button, ErrorBox, input, Shimmer, t, type Lang } from '../marketplace/ui';
import { ActionError, panel, ReasonField, reasonOk } from './BillingAdminParts';

/** A form value: digits as typed, '' for "none" where that is allowed. */
type Num = string;
const toNum = (v: number | null | undefined): Num => (v == null ? '' : String(v));
const parse = (v: Num): number | null => (v.trim() === '' ? null : Number(v));
const whole = (v: Num) => /^\d+$/.test(v.trim());

interface Row { key: string; label: string; before: string; after: string }

const AI_NAMES: Record<string, [string, string]> = {
  job_brief_optimize: ['Tối ưu brief job', 'Optimize job brief'],
  asset_description_optimize: ['Tối ưu mô tả tài sản', 'Optimize asset description'],
};
const aiName = (lang: Lang, code: string) => AI_NAMES[code]?.[lang === 'VN' ? 0 : 1] ?? code;

export default function PlanConfigView({ lang }: { lang: Lang }) {
  const q = useAdminPlans();
  const [done, setDone] = useState('');
  if (q.isError) return <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <div className="space-y-3" aria-busy="true"><Shimmer className="h-10 w-72" /><Shimmer className="h-72" /></div>;
  const { plans, ai_actions: actions, accounts, audit } = q.data;
  const order: PlanCode[] = ['free', 'plus', 'pro'];

  return (
    <section aria-label={t(lang, 'Cấu hình gói', 'Plan settings')} className="flex flex-col gap-5 text-left">
      <div>
        <h1 className="text-xl font-extrabold text-text-primary">{t(lang, 'Cấu hình gói', 'Plan settings')}</h1>
        <p className="text-xs text-text-muted mt-1 max-w-[70ch]">
          {t(lang, 'Giá mới chỉ áp dụng cho hoá đơn mở từ lúc lưu; hoá đơn đang mở và thuê bao Stripe hiện có giữ giá cũ. Đổi giá thì báo trước cho người dùng.',
            'A new price applies to invoices opened after you save; open invoices and existing Stripe plans keep the old price. Tell people before a price change.')}
        </p>
      </div>
      {done && <p role="status" className="p-3 rounded-xl bg-emerald-500/10 text-xs font-bold text-emerald-700 dark:text-emerald-400">{done}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {order.map((code) => {
          const p = plans.find((x) => x.code === code);
          return p ? <PlanForm key={`${code}-${p.price_vnd}-${p.intro_price_vnd}-${p.project_limit}-${p.period_credits}`} lang={lang} plan={p} accounts={accounts[code] ?? 0} onSaved={setDone} /> : null;
        })}
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-extrabold text-text-primary">{t(lang, 'Giá Credit của thao tác AI', 'AI action credit prices')}</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {actions.map((a) => <AiForm key={JSON.stringify(a)} lang={lang} action={a} onSaved={setDone} />)}
        </div>
      </div>

      <History lang={lang} audit={audit} />
    </section>
  );
}

function NumField({ id, label, value, onChange, hint, error, disabled, suffix }: {
  id: string; label: string; value: Num; onChange: (v: Num) => void; hint?: string; error?: string; disabled?: boolean; suffix?: string;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-bold text-text-primary">{label}</label>
      <div className="relative">
        <input id={id} inputMode="numeric" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))}
          aria-invalid={!!error} aria-describedby={hint || error ? `${id}-hint` : undefined}
          className={`${input} tabular-nums ${suffix ? 'pr-14' : ''} ${error ? 'border-rose-500' : ''}`} />
        {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-text-muted">{suffix}</span>}
      </div>
      {(error || hint) && <p id={`${id}-hint`} className={`text-[11px] ${error ? 'text-rose-600 font-semibold' : 'text-text-muted'}`}>{error ?? hint}</p>}
    </div>
  );
}

function planRows(lang: Lang, p: Plan, n: PlanInput): Row[] {
  const money = (v: number | null) => (v == null ? t(lang, 'Không có', 'None') : formatVND(v));
  const limit = (v: number | null) => (v == null ? t(lang, 'Không giới hạn', 'Unlimited') : String(v));
  return [
    { key: 'price_vnd', label: t(lang, 'Giá mỗi tháng', 'Monthly price'), before: money(p.price_vnd), after: money(n.price_vnd) },
    { key: 'intro_price_vnd', label: t(lang, 'Giá tháng đầu', 'First-month price'), before: money(p.intro_price_vnd), after: money(n.intro_price_vnd) },
    { key: 'project_limit', label: t(lang, 'Giới hạn dự án', 'Project limit'), before: limit(p.project_limit), after: limit(n.project_limit) },
    { key: 'period_credits', label: t(lang, 'Credit mỗi kỳ', 'Credits per period'), before: String(p.period_credits), after: String(n.period_credits) },
  ].filter((r) => r.before !== r.after);
}

function PlanForm({ lang, plan, accounts, onSaved }: { lang: Lang; plan: Plan; accounts: number; onSaved: (m: string) => void }) {
  const free = plan.code === 'free';
  const [price, setPrice] = useState<Num>(toNum(plan.price_vnd));
  const [intro, setIntro] = useState<Num>(toNum(plan.intro_price_vnd));
  const [limit, setLimit] = useState<Num>(toNum(plan.project_limit));
  const [credits, setCredits] = useState<Num>(toNum(plan.period_credits));
  const [review, setReview] = useState(false);
  const id = `plan-${plan.code}`;

  const err = {
    price: !free && (!whole(price) || Number(price) <= 0) ? t(lang, 'Nhập giá lớn hơn 0', 'Enter a price above 0') : undefined,
    intro: intro !== '' && (Number(intro) <= 0 || (whole(price) && Number(intro) >= Number(price))) ? t(lang, 'Phải lớn hơn 0 và nhỏ hơn giá tháng', 'Must be above 0 and below the monthly price') : undefined,
    limit: limit !== '' && Number(limit) <= 0 ? t(lang, 'Lớn hơn 0, hoặc để trống là không giới hạn', 'Above 0, or empty for unlimited') : undefined,
    credits: !whole(credits) ? t(lang, 'Nhập số Credit (0 trở lên)', 'Enter credits (0 or more)') : undefined,
  };
  const valid = !Object.values(err).some(Boolean);
  const next: PlanInput = { price_vnd: free ? 0 : Number(price), intro_price_vnd: plan.code === 'plus' ? parse(intro) : null, project_limit: parse(limit), period_credits: Number(credits) };
  const rows = valid ? planRows(lang, plan, next) : [];

  return (
    <form className={`${panel} p-5 space-y-4`} onSubmit={(e) => { e.preventDefault(); if (rows.length) setReview(true); }}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-extrabold text-text-primary">{planLabel(lang, plan.code)}</h2>
        <span className="text-xs text-text-muted tabular-nums">{t(lang, `${accounts.toLocaleString('vi-VN')} tài khoản`, `${accounts.toLocaleString('en-US')} accounts`)}</span>
      </div>
      <NumField id={`${id}-price`} label={t(lang, 'Giá mỗi tháng', 'Monthly price')} suffix="VND" value={price} onChange={setPrice} disabled={free}
        hint={free ? t(lang, 'Gói Miễn phí luôn 0 đ', 'The Free plan is always 0') : undefined} error={err.price} />
      {plan.code === 'plus' && (
        <NumField id={`${id}-intro`} label={t(lang, 'Giá tháng đầu', 'First-month price')} suffix="VND" value={intro} onChange={setIntro}
          hint={t(lang, 'Một lần mỗi tài khoản. Để trống: không có ưu đãi.', 'Once per account. Empty: no offer.')} error={err.intro} />
      )}
      <NumField id={`${id}-limit`} label={t(lang, 'Giới hạn dự án', 'Project limit')} value={limit} onChange={setLimit} error={err.limit}
        hint={free
          ? t(lang, `Để trống: không giới hạn. Cộng thêm ${plan.kyc_bonus_slots} khi KYC, ${plan.profile_bonus_slots} khi hồ sơ đầy đủ.`, `Empty: unlimited. Plus ${plan.kyc_bonus_slots} after KYC, ${plan.profile_bonus_slots} with a full profile.`)
          : t(lang, 'Để trống: không giới hạn. Đếm riêng tài sản đang bán và job đang mở.', 'Empty: unlimited. Listed assets and open jobs count separately.')} />
      <NumField id={`${id}-credits`} label={t(lang, 'Credit mỗi kỳ', 'Credits per period')} value={credits} onChange={setCredits} error={err.credits}
        hint={t(lang, 'Áp dụng từ kỳ sau.', 'Applies from the next period.')} />
      <Button type="submit" size="sm" variant="secondary" disabled={!rows.length}>{t(lang, 'Xem thay đổi', 'Review changes')}</Button>
      {review && (
        <PlanReview lang={lang} plan={plan} next={next} rows={rows} accounts={accounts} onClose={() => setReview(false)}
          onSaved={(n) => { setReview(false); onSaved(n > 0
            ? t(lang, `Đã lưu gói ${planLabel(lang, plan.code)} và gửi giới hạn mới cho ${n} tài khoản.`, `Saved ${planLabel(lang, plan.code)} and sent the new limit to ${n} accounts.`)
            : t(lang, `Đã lưu gói ${planLabel(lang, plan.code)}.`, `Saved ${planLabel(lang, plan.code)}.`)); }} />
      )}
    </form>
  );
}

function Compare({ lang, rows }: { lang: Lang; rows: Row[] }) {
  return (
    <table className="w-full text-[13px]">
      <thead><tr className="text-left text-xs text-text-muted">
        <th scope="col" className="py-1.5 font-bold">{t(lang, 'Mục', 'Field')}</th>
        <th scope="col" className="py-1.5 font-bold">{t(lang, 'Hiện tại', 'Now')}</th>
        <th scope="col" className="py-1.5 font-bold">{t(lang, 'Mới', 'New')}</th>
      </tr></thead>
      <tbody className="divide-y divide-border-primary">
        {rows.map((r) => (
          <tr key={r.key}>
            <td className="py-2 pr-3 font-semibold text-text-primary">{r.label}</td>
            <td className="py-2 pr-3 text-text-muted tabular-nums line-through decoration-1">{r.before}</td>
            <td className="py-2 font-bold text-text-primary tabular-nums">{r.after}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Warn({ children }: { children: React.ReactNode }) {
  return <li className="flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" aria-hidden /><span>{children}</span></li>;
}

function PlanReview({ lang, plan, next, rows, accounts, onClose, onSaved }: {
  lang: Lang; plan: Plan; next: PlanInput; rows: Row[]; accounts: number; onClose: () => void; onSaved: (republished: number) => void;
}) {
  const [reason, setReason] = useState('');
  const save = useUpdatePlan();
  const changed = new Set(rows.map((r) => r.key));
  const n = accounts.toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US');
  return (
    <Dialog size="wide" title={t(lang, `Lưu thay đổi gói ${planLabel(lang, plan.code)}?`, `Save changes to ${planLabel(lang, plan.code)}?`)} onClose={onClose}
      actions={<>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
        <button type="button" className={DIALOG_BTN.primary} disabled={!reasonOk(reason) || save.isPending}
          onClick={() => save.mutate({ code: plan.code, input: next, reason: reason.trim() }, { onSuccess: (r) => onSaved(r.republished) })}>
          {t(lang, 'Lưu thay đổi', 'Save changes')}
        </button>
      </>}>
      <Compare lang={lang} rows={rows} />
      <ul className="space-y-1.5 text-[13px] text-text-muted">
        {(changed.has('price_vnd') || changed.has('intro_price_vnd')) && (
          <Warn>{t(lang, 'Chỉ hoá đơn mở từ bây giờ dùng giá mới. Hãy báo trước cho người dùng trước khi giá có hiệu lực.', 'Only invoices opened from now on use the new price. Tell people before it takes effect.')}</Warn>
        )}
        {changed.has('project_limit') && (
          <Warn>{t(lang, `Giới hạn mới gửi ngay tới ${n} tài khoản đang ở gói này. Ai đang vượt giới hạn chỉ bị chặn tạo mới, không bị ẩn gì.`, `The new limit goes to the ${n} accounts on this plan now. Anyone over it is only blocked from adding more; nothing is hidden.`)}</Warn>
        )}
        {changed.has('period_credits') && (
          <Warn>{t(lang, 'Credit mỗi kỳ đổi từ kỳ sau; ví hiện tại không đổi.', 'Credits per period change from the next period; current wallets stay as they are.')}</Warn>
        )}
      </ul>
      <ReasonField lang={lang} value={reason} onChange={setReason} />
      <ActionError lang={lang} error={save.error} />
    </Dialog>
  );
}

function AiForm({ lang, action, onSaved }: { lang: Lang; action: AdminAiAction; onSaved: (m: string) => void }) {
  const [v, setV] = useState({ short: toNum(action.short_cost), long: toNum(action.long_cost), threshold: toNum(action.long_threshold_chars), max: toNum(action.max_input_chars) });
  const [enabled, setEnabled] = useState(action.enabled);
  const [review, setReview] = useState(false);
  const id = `ai-${action.code}`;
  const n = (k: keyof typeof v) => (whole(v[k]) ? Number(v[k]) : NaN);
  const err = {
    short: !(n('short') > 0) ? t(lang, 'Lớn hơn 0', 'Above 0') : undefined,
    long: !(n('long') >= n('short')) ? t(lang, 'Không nhỏ hơn giá ngắn', 'Not below the short price') : undefined,
    threshold: !(n('threshold') > 0) ? t(lang, 'Lớn hơn 0', 'Above 0') : undefined,
    max: !(n('max') >= n('threshold')) ? t(lang, 'Không nhỏ hơn ngưỡng dài', 'Not below the long threshold') : undefined,
  };
  const valid = !Object.values(err).some(Boolean);
  const next: AiActionInput = { short_cost: n('short'), long_cost: n('long'), long_threshold_chars: n('threshold'), max_input_chars: n('max'), enabled };
  const onOff = (b: boolean) => (b ? t(lang, 'Bật', 'On') : t(lang, 'Tắt', 'Off'));
  const rows: Row[] = valid ? [
    { key: 'short_cost', label: t(lang, 'Giá ngắn', 'Short price'), before: String(action.short_cost), after: String(next.short_cost) },
    { key: 'long_cost', label: t(lang, 'Giá dài', 'Long price'), before: String(action.long_cost), after: String(next.long_cost) },
    { key: 'long_threshold_chars', label: t(lang, 'Ngưỡng dài (ký tự)', 'Long threshold (chars)'), before: String(action.long_threshold_chars), after: String(next.long_threshold_chars) },
    { key: 'max_input_chars', label: t(lang, 'Tối đa (ký tự)', 'Max input (chars)'), before: String(action.max_input_chars), after: String(next.max_input_chars) },
    { key: 'enabled', label: t(lang, 'Trạng thái', 'State'), before: onOff(action.enabled), after: onOff(enabled) },
  ].filter((r) => r.before !== r.after) : [];
  const set = (k: keyof typeof v) => (x: Num) => setV({ ...v, [k]: x });

  return (
    <form className={`${panel} p-5 space-y-4`} onSubmit={(e) => { e.preventDefault(); if (rows.length) setReview(true); }}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-extrabold text-text-primary">{aiName(lang, action.code)}</h3>
        <label className="inline-flex items-center gap-2 text-xs font-bold text-text-primary cursor-pointer">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="w-4 h-4 accent-brand-cobalt" />
          {t(lang, 'Đang bật', 'Enabled')}
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <NumField id={`${id}-short`} label={t(lang, 'Giá ngắn', 'Short price')} suffix="Credit" value={v.short} onChange={set('short')} error={err.short} />
        <NumField id={`${id}-long`} label={t(lang, 'Giá dài', 'Long price')} suffix="Credit" value={v.long} onChange={set('long')} error={err.long} />
        <NumField id={`${id}-threshold`} label={t(lang, 'Dài khi trên', 'Long above')} suffix={t(lang, 'ký tự', 'chars')} value={v.threshold} onChange={set('threshold')} error={err.threshold} />
        <NumField id={`${id}-max`} label={t(lang, 'Tối đa', 'Max input')} suffix={t(lang, 'ký tự', 'chars')} value={v.max} onChange={set('max')} error={err.max} />
      </div>
      <Button type="submit" size="sm" variant="secondary" disabled={!rows.length}>{t(lang, 'Xem thay đổi', 'Review changes')}</Button>
      {review && <AiReview lang={lang} action={action} next={next} rows={rows} onClose={() => setReview(false)}
        onSaved={() => { setReview(false); onSaved(t(lang, `Đã lưu ${aiName(lang, action.code)}.`, `Saved ${aiName(lang, action.code)}.`)); }} />}
    </form>
  );
}

function AiReview({ lang, action, next, rows, onClose, onSaved }: {
  lang: Lang; action: AdminAiAction; next: AiActionInput; rows: Row[]; onClose: () => void; onSaved: () => void;
}) {
  const [reason, setReason] = useState('');
  const save = useUpdateAiAction();
  return (
    <Dialog size="wide" title={t(lang, `Lưu thay đổi ${aiName(lang, action.code)}?`, `Save changes to ${aiName(lang, action.code)}?`)} onClose={onClose}
      actions={<>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
        <button type="button" className={DIALOG_BTN.primary} disabled={!reasonOk(reason) || save.isPending}
          onClick={() => save.mutate({ code: action.code, input: next, reason: reason.trim() }, { onSuccess: onSaved })}>
          {t(lang, 'Lưu thay đổi', 'Save changes')}
        </button>
      </>}>
      <Compare lang={lang} rows={rows} />
      <ul className="space-y-1.5 text-[13px] text-text-muted">
        <Warn>{t(lang, 'Có hiệu lực ngay với lượt báo giá tiếp theo. Lượt đang chạy giữ giá đã giữ.', 'Takes effect from the next quote. Runs in progress keep the price already held.')}</Warn>
        {!next.enabled && action.enabled && <Warn>{t(lang, 'Tắt thao tác này: nút AI tương ứng sẽ không dùng được nữa.', 'Turning this off: the matching AI button stops working.')}</Warn>}
      </ul>
      <ReasonField lang={lang} value={reason} onChange={setReason} />
      <ActionError lang={lang} error={save.error} />
    </Dialog>
  );
}

function History({ lang, audit }: { lang: Lang; audit: AuditEntry[] }) {
  const names = useUserNames(audit.map((a) => a.admin_id));
  const summary = (a: AuditEntry) => Object.keys(a.after ?? {})
    .filter((k) => JSON.stringify(a.before?.[k]) !== JSON.stringify(a.after?.[k]) && k !== 'code')
    .map((k) => `${k}: ${a.before?.[k] ?? '—'} → ${a.after?.[k] ?? '—'}`).join(', ');
  return (
    <div className="space-y-3">
      <h2 className="text-base font-extrabold text-text-primary">{t(lang, 'Lịch sử thay đổi', 'Change history')}</h2>
      <div className={`${panel} overflow-x-auto`}>
        {audit.length === 0 ? <p className="p-5 text-[13px] text-text-muted">{t(lang, 'Chưa có thay đổi nào từ admin.', 'No admin changes yet.')}</p> : (
          <table className="w-full text-[13px] text-text-primary">
            <caption className="sr-only">{t(lang, '50 thay đổi gần nhất', 'The latest 50 changes')}</caption>
            <thead><tr className="text-left text-xs text-text-muted">
              <th scope="col" className="px-5 py-2.5 font-bold">{t(lang, 'Lúc', 'When')}</th>
              <th scope="col" className="px-3 py-2.5 font-bold">{t(lang, 'Mục', 'Item')}</th>
              <th scope="col" className="px-3 py-2.5 font-bold">{t(lang, 'Thay đổi', 'Change')}</th>
              <th scope="col" className="px-3 py-2.5 font-bold">{t(lang, 'Lý do', 'Reason')}</th>
              <th scope="col" className="px-5 py-2.5 font-bold">Admin</th>
            </tr></thead>
            <tbody className="divide-y divide-border-primary">
              {audit.map((a) => (
                <tr key={a.id}>
                  <td className="px-5 py-2.5 whitespace-nowrap text-text-muted tabular-nums">{formatDayTime(a.created_at)}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap font-semibold">{a.action === 'update_plan' ? planLabel(lang, a.target as PlanCode) : aiName(lang, a.target)}</td>
                  <td className="px-3 py-2.5 font-mono text-xs break-words min-w-[14rem]">{summary(a) || '—'}</td>
                  <td className="px-3 py-2.5 min-w-[10rem]">{a.reason}</td>
                  <td className="px-5 py-2.5 whitespace-nowrap">{names.get(a.admin_id) ?? a.admin_id.slice(0, 8)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
