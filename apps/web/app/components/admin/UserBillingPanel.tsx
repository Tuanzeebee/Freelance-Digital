'use client';
// One person's plan and credit wallet in Prova Admin, with the three admin writes (spec §4.2).
import React, { useState } from 'react';
import { CalendarPlus, Coins, RepeatIcon } from 'lucide-react';

import { planLabel, type BillingMe } from '@/lib/billing';
import { MaxCreditAdjust, useAccountWrite, useAdminAccount } from '@/lib/billingAdmin';
import { formatDay } from '@/lib/format';
import { useSession } from '@/lib/session';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { Button, Chip, ErrorBox, input, Segmented, Shimmer, t, type Lang } from '../marketplace/ui';
import { ActionError, panel, railLabel, ReasonField, reasonOk } from './BillingAdminParts';

type Op = 'grant' | 'credits' | 'renew-off';

export default function UserBillingPanel({ userId, lang }: { userId: string; lang: Lang }) {
  const session = useSession();
  const q = useAdminAccount(userId);
  const [op, setOp] = useState<Op | null>(null);
  const [done, setDone] = useState('');
  const self = session?.accountId === userId;

  if (q.isError) return <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Shimmer className="h-28" />;
  const me = q.data;
  const s = me.subscription;
  const status = !s ? null
    : s.status === 'grace' ? <Chip tone="warn">{t(lang, `Ân hạn đến ${formatDay(s.grace_ends_at ?? s.current_period_end)}`, `Grace until ${formatDay(s.grace_ends_at ?? s.current_period_end)}`)}</Chip>
    : <Chip tone="success">{t(lang, 'Đang hoạt động', 'Active')}</Chip>;

  const fact = (label: string, value: React.ReactNode) => (
    <div className="min-w-0"><dt className="text-xs font-semibold text-text-muted">{label}</dt><dd className="mt-0.5 text-sm font-bold text-text-primary break-words tabular-nums">{value}</dd></div>
  );

  return (
    <section aria-labelledby="user-billing" className={`${panel} p-5 space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 id="user-billing" className="text-base font-extrabold text-text-primary">{t(lang, 'Gói & Credit', 'Plan & credits')}</h2>
          <Chip tone={me.plan === 'free' ? 'neutral' : 'info'}>{planLabel(lang, me.plan)}</Chip>
          {status}
        </div>
        {!self && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setOp('grant')}><CalendarPlus className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Tặng / gia hạn gói', 'Grant / extend plan')}</Button>
            <Button size="sm" variant="secondary" onClick={() => setOp('credits')}><Coins className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Cộng / trừ Credit', 'Add / take credits')}</Button>
            {s?.renew && <Button size="sm" variant="ghost" onClick={() => setOp('renew-off')}><RepeatIcon className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Tắt gia hạn', 'Turn renewal off')}</Button>}
          </div>
        )}
      </div>
      {self && <p className="text-xs text-text-muted">{t(lang, 'Đây là tài khoản của bạn: không tự tặng gói hay Credit được.', 'This is your own account: you cannot grant yourself a plan or credits.')}</p>}
      {done && <p role="status" className="p-3 rounded-xl bg-emerald-500/10 text-xs font-bold text-emerald-700 dark:text-emerald-400">{done}</p>}
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {fact(t(lang, 'Kênh', 'Rail'), s ? railLabel(lang, s.rail) : '—')}
        {fact(t(lang, 'Kỳ kết thúc', 'Period ends'), s ? formatDay(s.current_period_end) : t(lang, 'Không hết hạn', 'Never'))}
        {fact(t(lang, 'Tự gia hạn', 'Renews'), s ? (s.renew ? t(lang, 'Bật', 'On') : t(lang, 'Tắt', 'Off')) : '—')}
        {fact(t(lang, 'Giới hạn dự án', 'Project limit'), me.project_limit ?? t(lang, 'Không giới hạn', 'Unlimited'))}
        {fact(t(lang, 'Credit còn', 'Credits left'), `${me.wallet.balance} / ${me.wallet.period_granted}`)}
        {fact(t(lang, 'Đang giữ', 'Held'), me.wallet.held)}
        {fact(t(lang, 'Kỳ Credit đến', 'Credit period ends'), formatDay(me.wallet.period_end))}
      </dl>

      {op === 'grant' && <GrantDialog lang={lang} userId={userId} me={me} onClose={() => setOp(null)} onDone={(m) => { setOp(null); setDone(m); }} />}
      {op === 'credits' && <CreditsDialog lang={lang} userId={userId} me={me} onClose={() => setOp(null)} onDone={(m) => { setOp(null); setDone(m); }} />}
      {op === 'renew-off' && <RenewOffDialog lang={lang} userId={userId} me={me} onClose={() => setOp(null)} onDone={(m) => { setOp(null); setDone(m); }} />}
    </section>
  );
}

interface DialogProps { lang: Lang; userId: string; me: BillingMe; onClose: () => void; onDone: (message: string) => void }

function GrantDialog({ lang, userId, me, onClose, onDone }: DialogProps) {
  const live = me.subscription;
  const [plan, setPlan] = useState<'plus' | 'pro'>(live?.plan === 'pro' ? 'pro' : 'plus');
  const [days, setDays] = useState('30');
  const [reason, setReason] = useState('');
  const write = useAccountWrite(userId);
  const n = /^\d+$/.test(days) ? Number(days) : 0;
  const ok = n >= 1 && n <= 365 && reasonOk(reason) && !write.isPending;
  const extending = live && live.plan === plan;
  const blocked = live?.rail === 'stripe'
    ? t(lang, 'Gói này do Stripe tự tính tiền, không gia hạn tay được.', 'Stripe bills this plan; it cannot be extended by hand.')
    : live && live.plan !== plan ? t(lang, `Người này đang dùng ${planLabel(lang, live.plan)}. Chỉ gia hạn được đúng gói đó.`, `This person is on ${planLabel(lang, live.plan)}. Only that plan can be extended.`)
    : '';
  const effect = extending
    ? t(lang, `Kỳ hiện tại kéo dài thêm ${n || '…'} ngày, kết thúc mới ${n ? formatDay(new Date(new Date(live.current_period_end).getTime() + n * 86_400_000).toISOString()) : '…'}. Ví Credit không đổi.`,
      `The current period gets ${n || '…'} more days. Credits stay as they are.`)
    : t(lang, `Bắt đầu ngay, ${n || '…'} ngày, không có hoá đơn, không tự gia hạn. Ví được cấp Credit của gói và người dùng nhận thông báo kích hoạt.`,
      `Starts now for ${n || '…'} days, with no invoice and no renewal. The wallet gets the plan's credits and the person is notified.`);
  return (
    <Dialog title={t(lang, 'Tặng hoặc gia hạn gói', 'Grant or extend a plan')} onClose={onClose}
      actions={<>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
        <button type="button" className={DIALOG_BTN.primary} disabled={!ok || !!blocked}
          onClick={() => write.mutate({ op: 'grant', body: { plan, days: n, reason: reason.trim() } }, {
            onSuccess: () => onDone(extending ? t(lang, `Đã gia hạn ${planLabel(lang, plan)} thêm ${n} ngày.`, `Extended ${planLabel(lang, plan)} by ${n} days.`)
              : t(lang, `Đã tặng ${planLabel(lang, plan)} ${n} ngày.`, `Granted ${planLabel(lang, plan)} for ${n} days.`)),
          })}>
          {extending ? t(lang, 'Gia hạn', 'Extend') : t(lang, 'Tặng gói', 'Grant plan')}
        </button>
      </>}>
      <div className="space-y-1">
        <Segmented id="grant-plan" ariaLabel={t(lang, 'Gói', 'Plan')} value={plan} onChange={setPlan} options={[{ value: 'plus', label: 'Plus' }, { value: 'pro', label: 'Pro' }]} />
      </div>
      <div className="space-y-1">
        <label htmlFor="grant-days" className="block text-xs font-bold text-text-primary">{t(lang, 'Số ngày (1–365)', 'Days (1–365)')}</label>
        <input id="grant-days" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/[^\d]/g, ''))} className={`${input} w-32 tabular-nums`} />
      </div>
      {blocked ? <p role="alert" className="text-[13px] font-semibold text-rose-600">{blocked}</p> : <p className="text-[13px] text-text-muted">{effect}</p>}
      <ReasonField lang={lang} value={reason} onChange={setReason} hint={t(lang, 'Ghi vào nhật ký admin và lịch sử gói của người dùng.', 'Saved to the admin log and the person\'s plan history.')} />
      <ActionError lang={lang} error={write.error} />
    </Dialog>
  );
}

function CreditsDialog({ lang, userId, me, onClose, onDone }: DialogProps) {
  const [dir, setDir] = useState<'add' | 'take'>('add');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const write = useAccountWrite(userId);
  const n = /^\d+$/.test(amount) ? Number(amount) : 0;
  const signed = dir === 'add' ? n : -n;
  const over = dir === 'take' && n > me.wallet.balance;
  const ok = n >= 1 && n <= MaxCreditAdjust && !over && reasonOk(reason) && !write.isPending;
  return (
    <Dialog title={t(lang, 'Cộng hoặc trừ Credit', 'Add or take credits')} onClose={onClose}
      actions={<>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
        <button type="button" className={dir === 'take' ? DIALOG_BTN.danger : DIALOG_BTN.primary} disabled={!ok}
          onClick={() => write.mutate({ op: 'credits', body: { amount: signed, reason: reason.trim() } }, {
            onSuccess: (m) => onDone(t(lang, `Đã ${dir === 'add' ? 'cộng' : 'trừ'} ${n} Credit. Số dư mới: ${m.wallet.balance}.`, `${dir === 'add' ? 'Added' : 'Took'} ${n} credits. New balance: ${m.wallet.balance}.`)),
          })}>
          {dir === 'add' ? t(lang, 'Cộng Credit', 'Add credits') : t(lang, 'Trừ Credit', 'Take credits')}
        </button>
      </>}>
      <Segmented id="credit-dir" ariaLabel={t(lang, 'Cộng hay trừ', 'Add or take')} value={dir} onChange={setDir} options={[{ value: 'add', label: t(lang, 'Cộng', 'Add') }, { value: 'take', label: t(lang, 'Trừ', 'Take') }]} />
      <div className="space-y-1">
        <label htmlFor="credit-amount" className="block text-xs font-bold text-text-primary">{t(lang, `Số Credit (1–${MaxCreditAdjust.toLocaleString('vi-VN')})`, `Credits (1–${MaxCreditAdjust.toLocaleString('en-US')})`)}</label>
        <input id="credit-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
          aria-invalid={over} className={`${input} w-40 tabular-nums ${over ? 'border-rose-500' : ''}`} />
        <p className={`text-[11px] ${over ? 'text-rose-600 font-semibold' : 'text-text-muted'}`}>
          {over ? t(lang, `Chỉ trừ được tối đa ${me.wallet.balance} (số dư dùng được).`, `At most ${me.wallet.balance} can be taken (spendable balance).`)
            : t(lang, `Số dư hiện tại ${me.wallet.balance}. Người dùng thấy dòng này kèm lý do trong Lịch sử Credit.`, `Balance now ${me.wallet.balance}. The person sees this line and the reason in their credit history.`)}
        </p>
      </div>
      <ReasonField lang={lang} value={reason} onChange={setReason} hint={t(lang, 'Người dùng thấy lý do này.', 'The person sees this reason.')} />
      <ActionError lang={lang} error={write.error} />
    </Dialog>
  );
}

function RenewOffDialog({ lang, userId, me, onClose, onDone }: DialogProps) {
  const [reason, setReason] = useState('');
  const write = useAccountWrite(userId);
  const s = me.subscription!;
  return (
    <Dialog title={t(lang, 'Tắt gia hạn gói này?', 'Turn renewal off?')} onClose={onClose}
      actions={<>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
        <button type="button" className={DIALOG_BTN.danger} disabled={!reasonOk(reason) || write.isPending}
          onClick={() => write.mutate({ op: 'renew-off', body: { reason: reason.trim() } }, { onSuccess: () => onDone(t(lang, 'Đã tắt gia hạn.', 'Renewal turned off.')) })}>
          {t(lang, 'Tắt gia hạn', 'Turn off')}
        </button>
      </>}>
      <p className="text-sm text-text-muted">
        {s.rail === 'stripe'
          ? t(lang, `Stripe sẽ không thu tiền kỳ sau. Gói vẫn dùng tới ${formatDay(s.current_period_end)}.`, `Stripe will not charge the next period. The plan stays until ${formatDay(s.current_period_end)}.`)
          : t(lang, `Người dùng không còn được nhắc gia hạn. Gói vẫn dùng tới ${formatDay(s.current_period_end)}.`, `The person is no longer reminded to renew. The plan stays until ${formatDay(s.current_period_end)}.`)}
      </p>
      <ReasonField lang={lang} value={reason} onChange={setReason} />
      <ActionError lang={lang} error={write.error} />
    </Dialog>
  );
}
