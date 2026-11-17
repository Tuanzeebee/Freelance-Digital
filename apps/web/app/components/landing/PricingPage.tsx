"use client";
// Pricing (ADR-048, UI spec §3): the three plans from GET /billing/plans, and the plan checkout once
// a signed-in visitor picks one. Prices are VND (ADR-011); nothing here is a hard-coded price.
import React, { useState } from 'react';

import { type AiAction, useBillingMe, usePlans } from '@/lib/billing';
import { useSession } from '@/lib/session';

import BillingCheckout from '../billing/BillingCheckout';
import PricingPlans, { type PlanChoice } from '../billing/PricingPlans';
import { Lang, t } from '../marketplace/ui';

interface PricingPageProps {
  lang: Lang;
  setLang?: (lang: Lang) => void;
  theme?: 'light' | 'dark';
  setTheme?: (theme: 'light' | 'dark') => void;
  currentUser?: unknown;
  onBack?: () => void;
  /** Signed out: opens sign-in. Signed in: opens the workspace, on `tab` when given. */
  onSelectPlan?: (tab?: string) => void;
}

export default function PricingPage({ lang, onSelectPlan }: PricingPageProps) {
  const signedIn = !!useSession();
  const me = useBillingMe();
  const [choice, setChoice] = useState<PlanChoice | null>(null);

  if (choice && signedIn) {
    return (
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <BillingCheckout lang={lang} plan={choice.plan} kind={choice.kind} onChangePlan={() => setChoice(null)} onDone={() => onSelectPlan?.('billing')} />
      </main>
    );
  }

  const choose = (c: PlanChoice) => {
    if (!signedIn) onSelectPlan?.();
    else if (c.plan === 'free') onSelectPlan?.();
    else setChoice(c);
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 text-text-primary">
      <h1 className="text-3xl sm:text-[2.5rem] leading-tight font-extrabold tracking-[-0.025em] max-w-2xl [text-wrap:balance]">
        {t(lang, 'Mỗi gói mở thêm chỗ cho dự án của bạn', 'Each plan makes room for more of your projects')}
      </h1>
      <p className="mt-4 text-text-muted max-w-xl">
        {t(lang,
          'Bảo chứng thanh toán, xác minh sở hữu và hồ sơ giống nhau ở mọi gói. Gói chỉ thay đổi số dự án đang hoạt động và AI Credit.',
          'Escrow, ownership checks and profiles are the same on every plan. A plan only changes how many projects are live and your AI Credits.')}
      </p>
      <div className="mt-10">
        <PricingPlans lang={lang} me={signedIn ? me.data : undefined} onChoose={choose} />
      </div>
      <CreditNote lang={lang} />
      <dl className="mt-12 grid gap-x-10 gap-y-8 md:grid-cols-3 text-sm max-w-5xl">
        {[
          [t(lang, 'Credit chưa dùng có giữ lại không?', 'Do unused Credits carry over?'),
            t(lang, 'Không. Credit làm mới mỗi tháng, phần còn lại không chuyển sang tháng sau.', 'No. Credits refresh every month; what is left does not carry over.')],
          [t(lang, 'Hết gói thì dự án ra sao?', 'What happens to my projects when a plan ends?'),
            t(lang, 'Bạn về gói Free. Tài sản và job đang mở vẫn giữ nguyên, người khác vẫn xem, mua và ứng tuyển được. Bạn chỉ chưa đăng thêm được cho tới khi đóng bớt hoặc nâng cấp.',
              'You go back to Free. Assets and jobs that are live stay live: people can still see, buy and apply. You only cannot post more until you close some or upgrade.')],
          [t(lang, 'Thanh toán bằng gì?', 'How do I pay?'),
            t(lang, 'Chuyển khoản VietQR, có hoá đơn, hoặc thẻ quốc tế qua Stripe. Hiện đang chạy thử nghiệm, chưa thu tiền thật.', 'VietQR bank transfer with an invoice, or a card through Stripe. This is a test run; no real money is taken.')],
        ].map(([q, a]) => (
          <div key={q}>
            <dt className="font-bold">{q}</dt>
            <dd className="text-text-muted mt-2">{a}</dd>
          </div>
        ))}
      </dl>
    </main>
  );
}

/** The shared benefits under the cards: Credit price per AI run, read from the catalog. */
function CreditNote({ lang }: { lang: Lang }) {
  const a: AiAction | undefined = usePlans().data?.ai_actions[0];
  if (!a) return null;
  return (
    <p className="mt-6 text-sm text-text-muted max-w-3xl">
      {t(lang,
        `Mỗi lần AI tối ưu mô tả hoặc brief: ${a.short_cost} Credit nếu nội dung đến ${a.long_threshold_chars.toLocaleString('vi-VN')} ký tự, ${a.long_cost} Credit nếu dài hơn, chỉ trừ khi bạn xác nhận và AI trả kết quả.`,
        `Each AI polish of a description or brief: ${a.short_cost} Credits up to ${a.long_threshold_chars.toLocaleString('en-US')} characters, ${a.long_cost} Credits above, taken only after you confirm and the AI returns a result.`)}
    </p>
  );
}
