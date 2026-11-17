'use client';
// The three plan cards (UI spec §3, ADR-048 D15/D16). Prices, limits and Credits come from
// GET /billing/plans; the button follows who is looking: signed out, on Free, on Plus, on Pro.
import React from 'react';
import { Check } from 'lucide-react';

import { type BillingMe, type Catalog, type InvoiceKind, type Plan, type PlanCode, usePlans } from '@/lib/billing';
import { formatVND } from '@/lib/format';

import { Button, ErrorBox, Lang, Shimmer, t } from '../marketplace/ui';

export interface PlanChoice {
  plan: PlanCode;
  kind: InvoiceKind;
}

interface Props {
  lang: Lang;
  /** Undefined while signed out. */
  me?: BillingMe;
  onChoose: (c: PlanChoice) => void;
}

export default function PricingPlans({ lang, me, onChoose }: Props) {
  const q = usePlans();
  if (q.isPending) {
    return (
      <div className="grid gap-4 lg:grid-cols-3" aria-busy="true">
        {[0, 1, 2].map((i) => <Shimmer key={i} className="h-[26rem] rounded-2xl" />)}
      </div>
    );
  }
  if (q.isError) return <ErrorBox lang={lang} error={q.error} onRetry={() => void q.refetch()} />;
  return <Cards lang={lang} catalog={q.data} me={me} onChoose={onChoose} />;
}

function Cards({ lang, catalog, me, onChoose }: Props & { catalog: Catalog }) {
  const plan = (c: PlanCode) => catalog.plans.find((p) => p.code === c);
  const free = plan('free');
  const plus = plan('plus');
  const pro = plan('pro');
  const current = me?.plan;
  const intro = plus?.intro_price_vnd != null && (!me || me.intro_available) ? plus.intro_price_vnd : null;
  const month = t(lang, '/tháng', '/month');
  return (
    <div className="grid gap-4 lg:grid-cols-3 items-stretch">
      {free && (
        <PlanCard lang={lang} title="Free" price={formatVND(0)} sub={t(lang, 'Không cần thẻ, không giới hạn thời gian', 'No card, no time limit')}
          credits={free.period_credits} extra={t(lang, 'AI tối ưu mô tả tài sản và brief công việc', 'AI polish for asset descriptions and job briefs')}
          slots={<FreeSlots lang={lang} plan={free} />}
          action={current === 'free' || !me ? (
            current === 'free'
              ? <Locked lang={lang} />
              : <Button variant="secondary" className="w-full h-11" onClick={() => onChoose({ plan: 'free', kind: 'new' })}>{t(lang, 'Bắt đầu miễn phí', 'Start for free')}</Button>
          ) : <p className="text-sm text-text-muted text-center py-2.5">{t(lang, 'Tài khoản tự về Free khi gói hết hạn', 'You return to Free when a plan ends')}</p>}
        />
      )}
      {plus && (
        <PlanCard lang={lang} title="Plus" dark
          price={formatVND(intro ?? plus.price_vnd)}
          was={intro != null ? formatVND(plus.price_vnd) : undefined}
          per={intro != null ? t(lang, '/tháng đầu', '/first month') : month}
          badge={intro != null ? t(lang, 'Ưu đãi tháng đầu', 'First-month offer') : undefined}
          sub={intro != null
            ? t(lang, `Từ tháng thứ hai ${formatVND(plus.price_vnd)}/tháng. Ưu đãi một lần mỗi tài khoản`, `${formatVND(plus.price_vnd)}/month from the second month. Once per account`)
            : t(lang, 'Cho người mới bán và tuyển dụng đều đặn', 'For people starting to sell and hire')}
          credits={plus.period_credits} extra={t(lang, 'Mọi quyền lợi của Free', 'Everything in Free')}
          slots={<Slots lang={lang} limit={plus.project_limit} dark />}
          action={current === 'plus' ? <Locked lang={lang} dark /> : current === 'pro'
            ? <p className="text-sm text-white/70 text-center py-2.5">{t(lang, 'Gói Pro đã gồm mọi quyền lợi của Plus', 'Pro includes everything in Plus')}</p>
            : <Button className="w-full h-11" onClick={() => onChoose({ plan: 'plus', kind: 'new' })}>{plusLabel(lang, plus, me)}</Button>}
        />
      )}
      {pro && (
        <PlanCard lang={lang} title="Pro" price={formatVND(pro.price_vnd)} per={month}
          sub={t(lang, 'Cho người bán và nhà tuyển dụng thường xuyên', 'For people who sell and hire often')}
          credits={pro.period_credits} extra={t(lang, 'Mọi quyền lợi của Plus', 'Everything in Plus')}
          slots={<Slots lang={lang} limit={pro.project_limit} />}
          action={current === 'pro' ? <Locked lang={lang} /> : (
            <Button variant="secondary" className="w-full h-11" onClick={() => onChoose({ plan: 'pro', kind: current === 'plus' ? 'upgrade' : 'new' })}>
              {current === 'plus' ? t(lang, 'Nâng cấp lên Pro', 'Upgrade to Pro') : t(lang, 'Chọn Pro', 'Choose Pro')}
            </Button>
          )}
        />
      )}
    </div>
  );
}

/** Signed out or never used the intro: name the first-month price. */
function plusLabel(lang: Lang, plus: Plan, me?: BillingMe): string {
  const intro = plus.intro_price_vnd != null && (!me || me.intro_available);
  return intro && plus.intro_price_vnd != null
    ? t(lang, `Dùng Plus với ${formatVND(plus.intro_price_vnd)}`, `Try Plus for ${formatVND(plus.intro_price_vnd)}`)
    : t(lang, 'Chọn Plus', 'Choose Plus');
}

function PlanCard({ lang, title, price, was, per, badge, sub, slots, credits, extra, action, dark }: {
  lang: Lang; title: string; price: string; was?: string; per?: string; badge?: string; sub: string; slots: React.ReactNode;
  credits: number; extra: string; action: React.ReactNode; dark?: boolean;
}) {
  const muted = dark ? 'text-white/70' : 'text-text-muted';
  return (
    <article className={`rounded-2xl p-6 flex flex-col ${dark ? 'bg-[#0A2540] text-white dark:border dark:border-white/15' : 'bg-bg-card border border-border-primary text-text-primary'}`}>
      <div className="flex items-center justify-between gap-3 min-h-7">
        <h2 className="text-lg font-extrabold">{title}</h2>
        {badge && <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-white text-[#0A2540]">{badge}</span>}
      </div>
      <p className="mt-4 text-3xl font-extrabold tabular-nums">
        {was && <s className={`block text-base font-semibold ${muted}`}>{was}</s>}
        <span>{price}</span>
        {per && <span className={`text-sm font-semibold ${muted}`}>{per}</span>}
      </p>
      <p className={`text-sm mt-1 ${muted}`}>{sub}</p>
      <div className={`mt-6 border-t pt-5 ${dark ? 'border-white/15' : 'border-border-primary'}`}>{slots}</div>
      <ul className="mt-5 space-y-2.5 text-sm flex-1">
        {[t(lang, `${credits} AI Credit mỗi tháng`, `${credits} AI Credits a month`), extra].map((x) => (
          <li key={x} className="flex gap-2">
            <Check className={`w-4 h-4 mt-0.5 shrink-0 ${dark ? 'text-[#60A5FA]' : 'text-brand-cobalt'}`} strokeWidth={2} aria-hidden />
            {x}
          </li>
        ))}
      </ul>
      <div className="mt-6">{action}</div>
    </article>
  );
}

function Locked({ lang, dark }: { lang: Lang; dark?: boolean }) {
  return (
    <Button variant="secondary" disabled className={`w-full h-11 ${dark ? '!bg-white/10 !border-white/20 !text-white' : ''}`}>
      {t(lang, 'Gói hiện tại của bạn', 'Your current plan')}
    </Button>
  );
}

/** Free's ladder: the base, then the slots KYC and a complete profile add (D4). */
function FreeSlots({ lang, plan }: { lang: Lang; plan: Plan }) {
  const base = plan.project_limit ?? 0;
  const top = base + plan.kyc_bonus_slots + plan.profile_bonus_slots;
  const steps: [string, string, boolean][] = [
    [String(base), t(lang, 'Mặc định', 'To start'), true],
    [`+${plan.kyc_bonus_slots}`, t(lang, 'Khi xác minh danh tính (KYC)', 'After identity check (KYC)'), false],
    [`+${plan.profile_bonus_slots}`, t(lang, 'Khi hoàn thiện hồ sơ', 'With a complete profile'), false],
  ];
  return (
    <>
      <p className="text-sm font-bold">{t(lang, `${base} đến ${top} dự án mỗi loại`, `${base} to ${top} projects of each kind`)}</p>
      <ol className="mt-3 space-y-2.5 text-sm">
        {steps.map(([n, text, on]) => (
          <li key={text} className="flex items-center gap-3">
            <span className={`w-6 h-6 rounded-full grid place-items-center text-[11px] font-bold tabular-nums ${on ? 'bg-brand-cobalt text-white' : 'bg-brand-badge text-brand-cobalt'}`}>{n}</span>
            {text}
          </li>
        ))}
      </ol>
    </>
  );
}

function Slots({ lang, limit, dark }: { lang: Lang; limit: number | null; dark?: boolean }) {
  const muted = dark ? 'text-white/70' : 'text-text-muted';
  return limit == null ? (
    <>
      <p className="text-sm font-bold">{t(lang, 'Không giới hạn dự án', 'Unlimited projects')}</p>
      <p className={`text-sm mt-1 ${muted}`}>{t(lang, 'Khi gói còn hiệu lực', 'While the plan is active')}</p>
    </>
  ) : (
    <>
      <p className="text-sm font-bold">{t(lang, `${limit} dự án mỗi loại`, `${limit} projects of each kind`)}</p>
      <p className={`text-sm mt-1 ${muted}`}>{t(lang, `${limit} tài sản đang bán và ${limit} job đang mở`, `${limit} assets on sale and ${limit} open jobs`)}</p>
    </>
  );
}
