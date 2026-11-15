'use client';
// AI Credit wallet (UI spec §3): what is left this month, where the rest went, the price of each AI
// action and the ledger. Every number is billing-service's.
import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';

import { type AiActionCode, type CreditTx, type CreditTxFilter, useBillingMe, useCreditTransactions, usePlans } from '@/lib/billing';
import { formatDay, formatDayTime } from '@/lib/format';

import { EmptyState, ErrorBox, Field, input, Lang, Shimmer, t } from '../marketplace/ui';
import { Pager } from '../project-ui';

export default function CreditWallet({ lang }: { lang: Lang }) {
  const me = useBillingMe();
  const plans = usePlans();
  if (me.isError) return <ErrorBox lang={lang} error={me.error} onRetry={() => void me.refetch()} />;
  if (!me.data) return <Shimmer className="h-72 rounded-2xl" />;
  const w = me.data.wallet;
  const total = w.period_used + w.held + w.balance;
  const pct = (n: number) => (total ? (n / total) * 100 : 0);
  const legend: [string, number, string][] = [
    [t(lang, 'Đã dùng', 'Used'), w.period_used, 'bg-slate-400 dark:bg-slate-500'],
    [t(lang, 'Đang xử lý', 'In progress'), w.held, 'bg-amber-500'],
    [t(lang, 'Còn lại', 'Left'), w.balance, 'bg-brand-cobalt'],
  ];

  return (
    <div className="space-y-10">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section>
          <p className="text-6xl font-extrabold tracking-[-0.03em] tabular-nums text-text-primary">{w.balance}</p>
          <p className="text-text-muted mt-1">
            {t(lang, `Credit dùng được đến ${formatDay(w.period_end)}. Credit còn lại không chuyển sang tháng sau.`, `Credits to use until ${formatDay(w.period_end)}. What is left does not carry over.`)}
          </p>
          <div
            className="mt-6 h-2.5 rounded-full overflow-hidden flex bg-border-primary"
            role="img"
            aria-label={t(lang, `${total} Credit: đã dùng ${w.period_used}, đang xử lý ${w.held}, còn lại ${w.balance}`, `${total} Credits: ${w.period_used} used, ${w.held} in progress, ${w.balance} left`)}
          >
            {legend.map(([k, n, cls]) => <span key={k} className={cls} style={{ width: `${pct(n)}%` }} />)}
          </div>
          <dl className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div><dt className="text-text-muted">{t(lang, 'Cấp tháng này', 'Granted this month')}</dt><dd className="font-bold text-base tabular-nums text-text-primary">{w.period_granted}</dd></div>
            {legend.map(([k, n, cls]) => (
              <div key={k}>
                <dt className="text-text-muted flex items-center gap-2"><span className={`w-2.5 h-2.5 rounded-sm ${cls}`} aria-hidden />{k}</dt>
                <dd className="font-bold text-base tabular-nums text-text-primary">{n}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h3 className="font-bold text-text-primary">{t(lang, 'Giá mỗi lần', 'Price per run')}</h3>
          <dl className="mt-4 divide-y divide-border-primary border-y border-border-primary text-sm">
            {(plans.data?.ai_actions ?? []).map((a) => (
              <div key={a.code} className="py-4">
                <dt className="text-text-primary">{actionLabel(lang, a.code)}</dt>
                <dd className="text-text-muted mt-1 tabular-nums">
                  {t(lang,
                    `${a.short_cost} Credit đến ${a.long_threshold_chars.toLocaleString('vi-VN')} ký tự, ${a.long_cost} Credit nếu dài hơn`,
                    `${a.short_cost} Credits up to ${a.long_threshold_chars.toLocaleString('en-US')} characters, ${a.long_cost} above`)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-text-muted mt-3">{t(lang, 'Chỉ trừ khi bạn xác nhận và AI trả kết quả. Lỗi thì Credit được hoàn.', 'Taken only after you confirm and the AI returns a result. A failed run is refunded.')}</p>
        </section>
      </div>
      <Ledger lang={lang} />
    </div>
  );
}

function Ledger({ lang }: { lang: Lang }) {
  const [f, setF] = useState<CreditTxFilter>({ page: 1, order: 'desc' });
  const badRange = !!f.from && !!f.to && f.to < f.from;
  const q = useCreditTransactions(f, !badRange);
  // A new filter or order starts again at page 1.
  const set = (p: Partial<CreditTxFilter>) => setF((o) => ({ ...o, ...p, page: 1 }));
  const goPage = (page: number) => setF((o) => ({ ...o, page }));
  const filtered = !!(f.from || f.to);
  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const size = q.data?.size ?? 20;
  const pages = Math.max(1, Math.ceil(total / size));
  const first = ((q.data?.page ?? 1) - 1) * size + 1;
  return (
    <section>
      <h3 className="font-bold text-text-primary">{t(lang, 'Lịch sử Credit', 'Credit history')}</h3>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <Field label={t(lang, 'Từ ngày', 'From')}>
          <input type="date" className={`${input} w-44`} value={f.from ?? ''} max={f.to || undefined} onChange={(e) => set({ from: e.target.value || undefined })} />
        </Field>
        <Field label={t(lang, 'Đến ngày', 'To')}>
          <input type="date" className={`${input} w-44`} value={f.to ?? ''} min={f.from || undefined} onChange={(e) => set({ to: e.target.value || undefined })} />
        </Field>
        <Field label={t(lang, 'Sắp xếp', 'Sort')}>
          <select className={`${input} w-44`} value={f.order} onChange={(e) => set({ order: e.target.value as CreditTxFilter['order'] })}>
            <option value="desc">{t(lang, 'Mới nhất trước', 'Newest first')}</option>
            <option value="asc">{t(lang, 'Cũ nhất trước', 'Oldest first')}</option>
          </select>
        </Field>
        {filtered && (
          <button type="button" onClick={() => set({ from: undefined, to: undefined })} className="min-h-11 px-2 text-sm font-semibold text-brand-cobalt cursor-pointer">
            {t(lang, 'Xoá bộ lọc', 'Clear filter')}
          </button>
        )}
      </div>
      <div className="mt-4">
        {badRange ? <p role="alert" className="text-sm font-medium text-rose-600">{t(lang, 'Ngày kết thúc phải sau ngày bắt đầu', 'The end date must be after the start date')}</p>
          : q.isError ? <ErrorBox lang={lang} error={q.error} onRetry={() => void q.refetch()} />
          : q.isPending ? <Shimmer className="h-40 rounded-2xl" />
          : items.length === 0 ? (filtered
            ? <p className="py-8 text-center text-sm text-text-muted">{t(lang, 'Không có giao dịch trong khoảng này', 'No transactions in this range')}</p>
            : <EmptyState icon={Sparkles} title={t(lang, 'Chưa dùng Credit nào', 'No Credits used yet')}
              body={t(lang, 'Mỗi lần nhờ AI tối ưu mô tả tài sản hoặc brief job sẽ hiện ở đây.', 'Each AI polish of an asset description or job brief shows up here.')} />
          ) : (
            <div className={q.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined} aria-busy={q.isPlaceholderData || undefined}>
              <ul className="divide-y divide-border-primary border-y border-border-primary text-sm">
                {items.map((x) => (
                  <li key={x.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-text-primary">{txLabel(lang, x)}</p>
                      <p className="text-text-muted text-xs tabular-nums">{formatDayTime(x.created_at)}</p>
                    </div>
                    <span className={`font-bold tabular-nums ${x.amount > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-text-primary'}`}>
                      {x.amount > 0 ? `+${x.amount}` : x.amount < 0 ? x.amount : ''}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-text-muted tabular-nums">
                  {t(lang, `${first}–${first + items.length - 1} trong ${total} giao dịch`, `${first}–${first + items.length - 1} of ${total} transactions`)}
                </p>
                <Pager lang={lang} pager={{
                  page: f.page - 1, loadedPages: pages, go: (i) => goPage(i + 1),
                  next: () => goPage(f.page + 1), hasNext: f.page < pages, loading: q.isFetching,
                }} />
              </div>
            </div>
          )}
      </div>
    </section>
  );
}

export function actionLabel(lang: Lang, code: AiActionCode): string {
  return code === 'job_brief_optimize' ? t(lang, 'Tối ưu brief job', 'Polish a job brief') : t(lang, 'Tối ưu mô tả tài sản', 'Polish an asset description');
}

const isAction = (r: string): r is AiActionCode => r === 'job_brief_optimize' || r === 'asset_description_optimize';

function txLabel(lang: Lang, x: CreditTx): string {
  switch (x.kind) {
    case 'grant': return x.reason === 'upgrade_diff' ? t(lang, 'Credit thêm khi nâng cấp', 'Extra Credits from the upgrade') : t(lang, 'Cấp Credit tháng mới', 'Monthly Credits');
    case 'hold': return isAction(x.reason) ? actionLabel(lang, x.reason) : t(lang, 'Giữ Credit cho một lần AI', 'Held for an AI run');
    case 'commit': return t(lang, 'AI đã trả kết quả, Credit đã giữ được trừ', 'AI run finished, the held Credits are spent');
    case 'release': return t(lang, 'Hoàn Credit (AI chưa trả kết quả)', 'Refunded (no AI result)');
    case 'expire': return t(lang, 'Credit cũ hết hạn', 'Old Credits expired');
    case 'adjust': return t(lang, 'Điều chỉnh', 'Adjustment');
  }
}
