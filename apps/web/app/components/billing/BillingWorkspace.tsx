'use client';
// The "Plan & AI Credits" workspace tab (UI spec §2): four views, plus the checkout and the printable
// invoice opened from them.
import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { Lang, t } from '../marketplace/ui';
import { FilterTabs } from '../project-ui';
import BillingCheckout from './BillingCheckout';
import BillingHistory from './BillingHistory';
import BillingOverview from './BillingOverview';
import CreditWallet from './CreditWallet';
import InvoicePrint from './InvoicePrint';
import type { PlanChoice } from './PricingPlans';
import ProjectLimits from './ProjectLimits';

export type BillingView = 'plan' | 'credits' | 'limits' | 'history';

interface Props {
  lang: Lang;
  /** Can sell assets: the asset limit only exists for sellers. */
  seller: boolean;
  initialView?: BillingView;
}

export default function BillingWorkspace({ lang, seller, initialView = 'plan' }: Props) {
  const [view, setView] = useState<BillingView>(initialView);
  const [checkout, setCheckout] = useState<PlanChoice | null>(null);
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const stripe = useStripeReturn();

  if (checkout) {
    return (
      <BillingCheckout lang={lang} plan={checkout.plan} kind={checkout.kind}
        onChangePlan={() => { setCheckout(null); setView('plan'); }}
        onDone={() => { setCheckout(null); setView('plan'); }} />
    );
  }
  if (invoiceId) return <InvoicePrint lang={lang} invoiceId={invoiceId} onBack={() => setInvoiceId(null)} />;

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-text-primary">{t(lang, 'Gói & AI Credit', 'Plan & AI Credits')}</h1>
      {stripe && (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm border ${stripe === 'success'
          ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
          : 'border-border-primary bg-bg-secondary text-text-muted'}`}>
          {stripe === 'success'
            ? t(lang, 'Stripe đã nhận thanh toán. Gói kích hoạt ngay khi Stripe báo cho Prova, thường trong vài giây.', 'Stripe took the payment. The plan starts as soon as Stripe tells Prova, usually within seconds.')
            : t(lang, 'Bạn đã huỷ thanh toán ở Stripe. Chưa có khoản nào bị trừ.', 'You cancelled at Stripe. Nothing was charged.')}
        </p>
      )}
      <FilterTabs<BillingView>
        ariaLabel={t(lang, 'Gói & AI Credit', 'Plan & AI Credits')}
        active={view}
        onChange={setView}
        tabs={[
          { id: 'plan', label: t(lang, 'Gói của tôi', 'My plan') },
          { id: 'credits', label: t(lang, 'Ví Credit', 'Credits') },
          { id: 'limits', label: t(lang, 'Giới hạn dự án', 'Project limits') },
          { id: 'history', label: t(lang, 'Lịch sử', 'History') },
        ]}
      />
      {view === 'plan' && <BillingOverview lang={lang} seller={seller} onCheckout={setCheckout} />}
      {view === 'credits' && <CreditWallet lang={lang} />}
      {view === 'limits' && <ProjectLimits lang={lang} seller={seller} onUpgrade={() => setView('plan')} />}
      {view === 'history' && <BillingHistory lang={lang} onOpenInvoice={setInvoiceId} />}
    </div>
  );
}

/** Back from Stripe Checkout (?stripe=success|cancel): say so once, refetch the plan, drop the param. */
function useStripeReturn(): 'success' | 'cancel' | null {
  const qc = useQueryClient();
  // The workspace only renders in the browser, after the session is restored.
  const [state] = useState<'success' | 'cancel' | null>(() => {
    const v = typeof window === 'undefined' ? null : new URL(window.location.href).searchParams.get('stripe');
    return v === 'success' || v === 'cancel' ? v : null;
  });
  useEffect(() => {
    if (!state) return;
    const url = new URL(window.location.href);
    const v = state;
    url.searchParams.delete('stripe');
    window.history.replaceState(window.history.state, '', url.toString());
    if (v === 'success') {
      // The webhook may land a moment after the redirect.
      const refetch = () => void qc.invalidateQueries({ queryKey: ['billing'] });
      refetch();
      const id = setTimeout(refetch, 4000);
      return () => clearTimeout(id);
    }
  }, [qc, state]);
  return state;
}
