'use client';
// "My plan" (UI spec §3): the plan and its state with real dates, what is used, how it renews.
import React from 'react';

import {
  type BillingMe, isOverLimit, planLabel, type ProjectLimit, type Subscription, useAssetLimit, useBillingMe, useJobLimit,
  usePlans, useSetRenew,
} from '@/lib/billing';
import { formatDay, formatVND } from '@/lib/format';

import { Button, ErrorBox, Lang, Shimmer, t } from '../marketplace/ui';
import { ProgressBar } from '../project-ui';
import PricingPlans, { type PlanChoice } from './PricingPlans';

interface Props {
  lang: Lang;
  seller: boolean;
  onCheckout: (c: PlanChoice) => void;
}

export default function BillingOverview({ lang, seller, onCheckout }: Props) {
  const me = useBillingMe();
  const plans = usePlans();
  const assets = useAssetLimit(seller);
  const jobs = useJobLimit();
  if (me.isError) return <ErrorBox lang={lang} error={me.error} onRetry={() => void me.refetch()} />;
  if (!me.data) return <Shimmer className="h-72 rounded-2xl" />;
  const m = me.data;
  const sub = m.subscription;
  const price = plans.data?.plans.find((p) => p.code === m.plan)?.price_vnd;
  const title = planLabel(lang, m.plan);

  return (
    <div className="space-y-10">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-text-primary">{t(lang, `Gói ${title}`, `${title} plan`)}</h2>
          <PlanStatus lang={lang} sub={sub} />
        </div>
        <p className="mt-2 text-text-muted max-w-prose">{statusLine(lang, m)}</p>
        {sub && (
          <div className="mt-6 flex flex-wrap gap-3">
            {sub.status === 'grace' && renewable(sub) && (
              <Button className="h-11" onClick={() => onCheckout({ plan: sub.plan, kind: 'renewal' })}>
                {t(lang, `Gia hạn ${formatVND(price)}`, `Renew for ${formatVND(price)}`)}
              </Button>
            )}
            {sub.plan === 'plus' && (
              <Button variant={sub.status === 'grace' ? 'secondary' : 'primary'} className="h-11" onClick={() => onCheckout({ plan: 'pro', kind: 'upgrade' })}>
                {t(lang, 'Nâng cấp lên Pro', 'Upgrade to Pro')}
              </Button>
            )}
            {sub.status === 'active' && renewable(sub) && (
              <Button variant="secondary" className="h-11" onClick={() => onCheckout({ plan: sub.plan, kind: 'renewal' })}>
                {t(lang, 'Gia hạn sớm', 'Renew early')}
              </Button>
            )}
          </div>
        )}
        {sub?.plan === 'plus' && (
          <p className="text-sm text-text-muted mt-3 max-w-prose">
            {t(lang,
              'Nâng cấp Pro bắt đầu tháng mới ngay khi thanh toán, với Credit của Pro. Phần còn lại của tháng Plus không được hoàn tiền.',
              'Upgrading starts a new Pro month as soon as you pay, with Pro Credits. The rest of the Plus month is not refunded.')}
          </p>
        )}
      </div>

      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <h3 className="font-bold text-text-primary">{t(lang, 'Đang dùng', 'In use')}</h3>
          <dl className="mt-4 divide-y divide-border-primary border-y border-border-primary text-sm">
            {seller && <Meter lang={lang} label={t(lang, 'Tài sản đang bán', 'Assets on sale')} l={assets.data} />}
            <Meter lang={lang} label={t(lang, 'Job đang mở', 'Open jobs')} l={jobs.data} />
            <div className="py-4">
              <div className="flex justify-between gap-4">
                <dt className="text-text-primary">{t(lang, 'AI Credit còn lại', 'AI Credits left')}</dt>
                <dd className="font-bold tabular-nums text-text-primary">{m.wallet.balance} / {m.wallet.period_granted}</dd>
              </div>
              <div className="mt-2">
                <ProgressBar value={m.wallet.period_granted ? (m.wallet.balance / m.wallet.period_granted) * 100 : 0}
                  label={t(lang, `${m.wallet.balance} trên ${m.wallet.period_granted} Credit còn lại`, `${m.wallet.balance} of ${m.wallet.period_granted} Credits left`)} />
              </div>
            </div>
          </dl>
        </section>
        {sub ? <Renewal lang={lang} sub={sub} /> : <FreeBonus lang={lang} me={m} />}
      </div>

      {!sub && (
        <section>
          <h3 className="font-bold text-text-primary mb-4">{t(lang, 'Nâng cấp', 'Upgrade')}</h3>
          <PricingPlans lang={lang} me={m} onChoose={(c) => c.plan !== 'free' && onCheckout(c)} />
        </section>
      )}
    </div>
  );
}

/** VietQR can renew any plan; a Stripe plan that renews by itself is paid by Stripe. */
const renewable = (s: Subscription) => !(s.rail === 'stripe' && s.renew);

function statusLine(lang: Lang, m: BillingMe): string {
  const s = m.subscription;
  if (!s) return t(lang, 'Bạn đang dùng gói Miễn phí. Không hết hạn, không cần thẻ.', 'You are on the Free plan. It never ends and needs no card.');
  const title = planLabel(lang, s.plan);
  const end = formatDay(s.current_period_end);
  if (s.status === 'grace') {
    const until = s.grace_ends_at ? formatDay(s.grace_ends_at) : end;
    return t(lang,
      `Tháng ${title} đã kết thúc ngày ${end}. Gia hạn trước ${until} để giữ quyền lợi của gói.`,
      `Your ${title} month ended on ${end}. Renew before ${until} to keep the plan.`);
  }
  if (s.rail === 'stripe' && s.renew) return t(lang, `Stripe tự gia hạn ngày ${end}.`, `Stripe renews it on ${end}.`);
  if (s.rail === 'manual') return t(lang, `Gói do Prova tặng, kết thúc ngày ${end}.`, `A plan from Prova, ending on ${end}.`);
  return t(lang, `Tháng hiện tại kết thúc ngày ${end}.`, `This month ends on ${end}.`);
}

function PlanStatus({ lang, sub }: { lang: Lang; sub: Subscription | null }) {
  const [text, cls] = !sub || sub.status === 'active'
    ? [t(lang, 'Đang hoạt động', 'Active'), 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400']
    : sub.status === 'grace'
      ? [t(lang, 'Đang ân hạn', 'In grace period'), 'bg-amber-500/10 text-amber-800 dark:text-amber-300']
      : [t(lang, 'Đã hết hạn', 'Expired'), 'bg-slate-500/10 text-text-muted'];
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold ${cls}`}>{text}</span>;
}

function Meter({ lang, label, l }: { lang: Lang; label: string; l: ProjectLimit | undefined }) {
  const over = isOverLimit(l);
  return (
    <div className="py-4">
      <div className="flex justify-between gap-4">
        <dt className="text-text-primary">{label}</dt>
        <dd className={`font-bold tabular-nums ${over ? 'text-amber-800 dark:text-amber-300' : 'text-text-primary'}`}>
          {!l ? '—' : l.limit == null ? t(lang, `${l.active}, không giới hạn`, `${l.active}, unlimited`) : `${l.active} / ${l.limit}`}
        </dd>
      </div>
      {l?.limit != null && (
        <div className="mt-2">
          <ProgressBar tone={over ? 'amber' : 'cobalt'} value={(l.active / l.limit) * 100}
            label={t(lang, `${label}: ${l.active} trên ${l.limit}`, `${label}: ${l.active} of ${l.limit}`)} />
        </div>
      )}
    </div>
  );
}

function Renewal({ lang, sub }: { lang: Lang; sub: Subscription }) {
  const setRenew = useSetRenew();
  const stripe = sub.rail === 'stripe';
  const manual = sub.rail === 'manual';
  return (
    <section>
      <h3 className="font-bold text-text-primary">{t(lang, 'Gia hạn', 'Renewal')}</h3>
      <dl className="mt-4 divide-y divide-border-primary border-y border-border-primary text-sm">
        <div className="py-4 flex justify-between gap-4">
          <dt className="text-text-muted">{t(lang, 'Thanh toán bằng', 'Paid with')}</dt>
          <dd className="text-text-primary">{stripe ? t(lang, 'Thẻ quốc tế (Stripe)', 'Card (Stripe)') : manual ? t(lang, 'Prova tặng', 'Given by Prova') : 'VietQR'}</dd>
        </div>
        <div className="py-4 flex justify-between gap-4">
          <dt className="text-text-muted">{t(lang, 'Tháng gần nhất', 'Latest month')}</dt>
          <dd className="text-text-primary tabular-nums">{formatDay(sub.current_period_start)} – {formatDay(sub.current_period_end)}</dd>
        </div>
        {!manual && <div className="py-3 flex justify-between items-center gap-4">
          <dt><label htmlFor="billing-renew" className="text-text-primary cursor-pointer">{stripe ? t(lang, 'Tự động gia hạn', 'Renew automatically') : t(lang, 'Nhắc tôi trước 3 ngày', 'Remind me 3 days before')}</label></dt>
          <dd className="min-h-11 flex items-center">
            <input id="billing-renew" type="checkbox" className="w-5 h-5 accent-brand-cobalt cursor-pointer disabled:opacity-50"
              checked={setRenew.isPending ? !!setRenew.variables : sub.renew} disabled={setRenew.isPending}
              onChange={(e) => setRenew.mutate(e.target.checked)} />
          </dd>
        </div>}
      </dl>
      <p className="text-sm text-text-muted mt-3">
        {manual
          ? t(lang, `Gói này không tính tiền và không tự gia hạn. Muốn dùng tiếp sau ${formatDay(sub.current_period_end)} thì gia hạn bằng VietQR.`, `This plan is free of charge and does not renew. To keep it after ${formatDay(sub.current_period_end)}, renew with VietQR.`)
          : stripe
          ? t(lang, 'Tắt tự động gia hạn thì gói dùng tới hết tháng rồi về Free.', 'With automatic renewal off, the plan runs to the end of the month, then you are on Free.')
          : t(lang, 'Chuyển khoản không tự trừ tiền: gói chỉ tiếp tục khi bạn thanh toán tháng mới.', 'Bank transfer never charges you: the plan continues only when you pay for a new month.')}
      </p>
      {setRenew.error && <div className="mt-3"><ErrorBox lang={lang} error={setRenew.error} /></div>}
    </section>
  );
}

/** Free: the bonus places still to earn (D4); the server counts them, this only shows the gap. */
function FreeBonus({ lang, me }: { lang: Lang; me: BillingMe }) {
  const free = usePlans().data?.plans.find((p) => p.code === 'free');
  if (!free || free.project_limit == null) return null;
  const top = free.project_limit + free.kyc_bonus_slots + free.profile_bonus_slots;
  const now = me.project_limit ?? top;
  return (
    <section>
      <h3 className="font-bold text-text-primary">{t(lang, 'Chỗ thưởng', 'Bonus places')}</h3>
      <p className="mt-4 text-sm text-text-muted max-w-prose">
        {now >= top
          ? t(lang, `Bạn đã nhận đủ chỗ thưởng: ${now} dự án mỗi loại.`, `You have every bonus place: ${now} projects of each kind.`)
          : t(lang,
            `Bạn đang có ${now} chỗ mỗi loại. Xác minh danh tính (KYC) được thêm ${free.kyc_bonus_slots}, hoàn thiện hồ sơ (giới thiệu, tiêu đề, ít nhất một kỹ năng) được thêm ${free.profile_bonus_slots}, tối đa ${top}.`,
            `You have ${now} places of each kind. An identity check (KYC) adds ${free.kyc_bonus_slots}, a complete profile (bio, headline, one skill) adds ${free.profile_bonus_slots}, up to ${top}.`)}
      </p>
    </section>
  );
}
