'use client';
// Says "your plan is on" once, wherever in the workspace the person is when billing activates it
// (Stripe return, VietQR paid, renewal). The trigger is the stored billing.subscription.activated
// notification, so it survives a reload and only fires for what the server actually activated.
import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Gem } from 'lucide-react';

import { billingKeys, planLabel, type PlanCode, usePlans } from '@/lib/billing';
import { formatDay } from '@/lib/format';
import { type AppNotification, useNotifications } from '@/lib/notifications';

import { Dialog, DIALOG_BTN } from '../project-ui';
import { Lang, t } from '../marketplace/ui';

const SEEN_KEY = 'prova.billing.celebrated';
const FRESH_MS = 30 * 60_000; // an activation older than this is news the bell already carries

function seen(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function remember(id: string) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([id, ...seen()].slice(0, 20)));
  } catch {
    // storage blocked: the dialog may show again after a reload, nothing worse
  }
}

export default function PlanActivatedDialog({ lang, onOpen }: { lang: Lang; onOpen: (view: 'plan') => void }) {
  const qc = useQueryClient();
  const list = useNotifications(true);
  const plans = usePlans();
  const [closed, setClosed] = useState<string[]>(seen);
  const [mountedAt] = useState(() => Date.now());
  const fresh = list.data?.items?.find((n: AppNotification) => n.kind === 'billing.subscription.activated' && !n.read_at
    && Date.parse(n.created_at) > mountedAt - FRESH_MS && !closed.includes(n.id));

  // The plan changed on the server: every limit, wallet and badge reads it again.
  const freshId = fresh?.id;
  useEffect(() => {
    if (freshId) void qc.invalidateQueries({ queryKey: billingKeys.all });
  }, [freshId, qc]);

  if (!fresh) return null;
  const code = fresh.data.plan as PlanCode;
  const plan = plans.data?.plans.find((p) => p.code === code);
  const name = planLabel(lang, code);
  const close = () => {
    remember(fresh.id);
    setClosed((c) => [fresh.id, ...c]);
  };
  const perks = plan ? [
    plan.project_limit == null
      ? t(lang, 'Không giới hạn tài sản đang bán và job đang mở', 'Unlimited assets on sale and open jobs')
      : t(lang, `${plan.project_limit} tài sản đang bán và ${plan.project_limit} job đang mở`, `${plan.project_limit} assets on sale and ${plan.project_limit} open jobs`),
    t(lang, `${plan.period_credits} AI Credit mỗi tháng`, `${plan.period_credits} AI Credits a month`),
  ] : [];

  return (
    <Dialog
      title={
        <span className="flex items-center gap-3">
          <span className="w-10 h-10 shrink-0 rounded-full grid place-items-center bg-brand-badge text-brand-cobalt" aria-hidden>
            <Gem className="w-5 h-5" strokeWidth={2} />
          </span>
          {fresh.data.change === 'renewed' ? t(lang, `Đã gia hạn gói ${name}`, `${name} renewed`) : t(lang, `Gói ${name} đã kích hoạt`, `${name} is active`)}
        </span>
      }
      onClose={close}
      actions={
        <>
          <button type="button" className={DIALOG_BTN.cancel} onClick={close}>{t(lang, 'Đóng', 'Close')}</button>
          <button type="button" className={DIALOG_BTN.primary} onClick={() => { close(); onOpen('plan'); }}>{t(lang, 'Xem gói của tôi', 'See my plan')}</button>
        </>
      }
    >
      <p className="text-sm text-text-muted">
        {fresh.data.period_end
          ? t(lang, `Dùng tới ${formatDay(fresh.data.period_end)}. Quyền lợi mới áp dụng ngay.`, `Active until ${formatDay(fresh.data.period_end)}. Your new limits apply now.`)
          : t(lang, 'Quyền lợi mới áp dụng ngay.', 'Your new limits apply now.')}
      </p>
      {perks.length > 0 && (
        <ul className="space-y-2 text-sm text-text-primary">
          {perks.map((x) => (
            <li key={x} className="flex gap-2"><Check className="w-4 h-4 mt-0.5 shrink-0 text-brand-cobalt" strokeWidth={2} aria-hidden />{x}</li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
