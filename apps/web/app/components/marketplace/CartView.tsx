'use client';
// Cart tab (ADR-047): pick one or many assets, then pay them one by one.
// Each asset stays its own escrow order (one QR, one transfer); its order is
// created only when its turn comes, so a later QR does not expire meanwhile.
import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck, ShoppingBag, SkipForward } from 'lucide-react';

import { assetImageUrl } from '@/lib/assets';
import { cartTotalVnd, unavailableLabel, useCart, type CartItem } from '@/lib/cart';
import { tierName } from '@/lib/licenses';
import { formatVND } from '@/lib/format';
import { requestOpen } from '@/lib/nav';
import { currentOrder, orderStep, useMyOrders, useOrder } from '@/lib/orders';

import { CheckoutPanel } from './CheckoutPanel';
import { Button, Chip, ErrorBox, Shimmer, t, type Lang } from './ui';

const card = 'rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121824] shadow-sm';

export default function CartView({ lang, preselect }: { lang: Lang; preselect?: string }) {
  const cart = useCart();
  const items = cart.data ?? [];
  // null = the default: the preselected item, or every item that can be bought.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  // Snapshot when paying starts: paid items leave the server cart mid-way.
  const [queue, setQueue] = useState<CartItem[] | null>(null);

  if (cart.isLoading) return <Shimmer className="h-64" />;
  if (cart.error) return <ErrorBox lang={lang} error={cart.error} onRetry={() => cart.refetch()} />;

  const buyable = items.filter((i) => i.available);
  const selected = picked ?? new Set(preselect && buyable.some((i) => i.asset_id === preselect) ? [preselect] : buyable.map((i) => i.asset_id));
  const chosen = buyable.filter((i) => selected.has(i.asset_id));

  if (queue) return <PayQueue lang={lang} queue={queue} onBack={() => setQueue(null)} />;
  if (items.length === 0) return <EmptyCart lang={lang} />;

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  const allOn = buyable.length > 0 && chosen.length === buyable.length;

  return (
    <div className="space-y-4 pb-24">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold text-text-primary">{t(lang, 'Giỏ hàng', 'Cart')}</h1>
        <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-text-primary cursor-pointer">
          <input type="checkbox" className="w-4 h-4 accent-brand-cobalt" checked={allOn} disabled={buyable.length === 0}
            onChange={() => setPicked(new Set(allOn ? [] : buyable.map((i) => i.asset_id)))} />
          {t(lang, 'Chọn tất cả', 'Select all')}
        </label>
      </header>

      <ul className={`${card} divide-y divide-slate-100 dark:divide-white/[0.06]`}>
        {items.map((i) => (
          <li key={i.asset_id} className={`flex items-center gap-3 p-4 ${i.available ? '' : 'opacity-60'}`}>
            <input type="checkbox" className="w-4 h-4 accent-brand-cobalt shrink-0" aria-label={i.title}
              checked={i.available && selected.has(i.asset_id)} disabled={!i.available} onChange={() => toggle(i.asset_id)} />
            <Cover item={i} />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-bold text-text-primary truncate">{i.title}</p>
              <p className="text-xs text-text-muted truncate">
                {i.unavailable_reason ? unavailableLabel(lang, i.unavailable_reason) : i.license ? `${t(lang, 'Giấy phép', 'License')} ${tierName(lang, i.license)}` : i.category}
              </p>
            </div>
            <span className="text-[13px] font-semibold tabular-nums text-text-primary shrink-0">{formatVND(i.price_vnd)}</span>
          </li>
        ))}
      </ul>

      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" strokeWidth={2} />
        {t(lang, 'Mỗi dự án là một đơn ký quỹ riêng, bạn sẽ chuyển khoản lần lượt từng đơn.', 'Each project is its own escrow order: you pay them one at a time.')}
      </p>

      <div className={`${card} sticky bottom-4 p-4 flex flex-wrap items-center justify-between gap-3`}>
        <p className="text-[13px] text-text-muted">
          {t(lang, `Đã chọn ${chosen.length} món`, `${chosen.length} selected`)} ·{' '}
          <span data-testid="selected-total" className="font-bold tabular-nums text-text-primary">{formatVND(cartTotalVnd(chosen))}</span>
        </p>
        <Button disabled={chosen.length === 0} onClick={() => setQueue(chosen)}>
          {t(lang, `Thanh toán (${chosen.length})`, `Pay (${chosen.length})`)} <ArrowRight className="w-4 h-4" strokeWidth={2} />
        </Button>
      </div>
    </div>
  );
}

type Status = 'todo' | 'active' | 'paid' | 'skipped';

function PayQueue({ lang, queue, onBack }: { lang: Lang; queue: CartItem[]; onBack: () => void }) {
  const [done, setDone] = useState<Record<string, 'paid' | 'skipped'>>({});
  const active = queue.find((i) => !done[i.asset_id]);
  const status = (i: CartItem): Status => done[i.asset_id] ?? (i === active ? 'active' : 'todo');
  const mark = (id: string, s: 'paid' | 'skipped') => setDone((d) => ({ ...d, [id]: s }));
  const paidCount = queue.filter((i) => done[i.asset_id] === 'paid').length;
  const label: Record<Status, React.ReactNode> = {
    todo: <Chip>{t(lang, 'Chưa thanh toán', 'Not paid')}</Chip>,
    active: <Chip tone="progress" live>{t(lang, 'Đang thanh toán', 'Paying')}</Chip>,
    paid: <Chip tone="success">{t(lang, 'Đã thanh toán', 'Paid')}</Chip>,
    skipped: <Chip>{t(lang, 'Bỏ qua', 'Skipped')}</Chip>,
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] items-start">
      <section className={`${card} p-4 space-y-3`}>
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Quay lại chọn', 'Back to selection')}
        </Button>
        <ol className="space-y-2">
          {queue.map((i, n) => (
            <li key={i.asset_id} data-testid={`queue-${i.title}`} className="flex items-center gap-3">
              <span className="w-5 text-xs font-bold text-text-muted tabular-nums">{n + 1}</span>
              <Cover item={i} />
              <span className="flex-1 min-w-0 text-[13px] font-semibold text-text-primary truncate">{i.title}</span>
              <span className="text-xs tabular-nums text-text-muted">{formatVND(i.price_vnd)}</span>
              {label[status(i)]}
            </li>
          ))}
        </ol>
      </section>

      <section className={`${card} p-4 space-y-3`}>
        {active ? (
          <>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t(lang, `Món ${queue.indexOf(active) + 1}/${queue.length}`, `Item ${queue.indexOf(active) + 1} of ${queue.length}`)}
            </p>
            <p className="text-[15px] font-bold text-text-primary">{active.title}</p>
            <ActivePay key={active.asset_id} lang={lang} item={active} onPaid={() => mark(active.asset_id, 'paid')} />
            <Button variant="ghost" size="sm" className="w-full" onClick={() => mark(active.asset_id, 'skipped')}>
              <SkipForward className="w-4 h-4" strokeWidth={2} /> {t(lang, 'Bỏ qua món này', 'Skip this item')}
            </Button>
          </>
        ) : (
          <div className="text-center space-y-3 py-6">
            <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500" strokeWidth={1.75} />
            <p className="text-[15px] font-bold text-text-primary">
              {t(lang, `Đã thanh toán ${paidCount}/${queue.length} món`, `Paid ${paidCount} of ${queue.length}`)}
            </p>
            <Button className="w-full" onClick={() => requestOpen({ tab: 'asset-orders' })}>
              {t(lang, 'Xem đơn của tôi', 'View my orders')}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

/** The asset's own checkout; reports once its order is paid. */
function ActivePay({ lang, item, onPaid }: { lang: Lang; item: CartItem; onPaid: () => void }) {
  const listed = currentOrder(useMyOrders('buyer', item.asset_id).data);
  const order = useOrder(listed?.order_id).data ?? listed; // detail polls while payment is in flight
  const paid = !!order && orderStep(order.status) >= 1;
  useEffect(() => {
    if (paid) onPaid();
  }, [paid]); // eslint-disable-line react-hooks/exhaustive-deps -- onPaid is a fresh closure each render

  return <CheckoutPanel lang={lang} assetId={item.asset_id} priceVnd={item.price_vnd} priceWei={null}
    license={item.license ? { tier: item.license, price_vnd: item.price_vnd ?? 0, price_avax_wei: '' } : null} />;
}

function Cover({ item }: { item: CartItem }) {
  return (
    <div className="w-11 h-11 rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08] shrink-0 bg-slate-100 dark:bg-slate-800">
      {item.cover_image_id && <img src={assetImageUrl(item.asset_id, item.cover_image_id, 'thumb')} alt="" className="w-full h-full object-cover" />}
    </div>
  );
}

function EmptyCart({ lang }: { lang: Lang }) {
  return (
    <div className={`${card} p-10 text-center space-y-3`}>
      <ShoppingBag className="w-10 h-10 mx-auto text-text-muted opacity-40" strokeWidth={1.75} />
      <p className="text-[15px] font-bold text-text-primary">{t(lang, 'Giỏ hàng của bạn đang trống', 'Your cart is empty')}</p>
      <Button onClick={() => requestOpen({ tab: 'asset-marketplace' })}>
        {t(lang, 'Khám phá Marketplace', 'Browse Marketplace')} <ArrowRight className="w-4 h-4" strokeWidth={2} />
      </Button>
    </div>
  );
}
