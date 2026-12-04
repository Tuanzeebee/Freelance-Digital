'use client';
// Header cart (ADR-047): the buyer's real cart from asset-service. Paying
// happens on the cart tab, one escrow order per asset.
import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, CheckCircle2, ShoppingBag, ShoppingCart, Trash2, X } from 'lucide-react';

import { assetImageUrl } from '@/lib/assets';
import { cartTotalVnd, unavailableLabel, useCart, useCartMutations, type CartItem } from '@/lib/cart';
import { formatVND } from '@/lib/format';
import { requestOpen } from '@/lib/nav';
import { useSession } from '@/lib/session';
import { useEscape } from '@/lib/useEscape';

import { t, type Lang } from './ui';

type Pending = { item: CartItem | null; all: boolean } | null;

export default function CartDropdown({ lang }: { lang: Lang }) {
  const session = useSession();
  const items = useCart().data ?? [];
  const { remove, clear } = useCartMutations();
  const [open, setOpen] = useState(false);
  useEscape(open, () => setOpen(false));
  const [pending, setPending] = useState<Pending>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => setDone(null), 3500);
    return () => clearTimeout(id);
  }, [done]);

  if (!session) return null;

  const go = (tab: string, assetId?: string) => {
    setOpen(false);
    requestOpen(assetId ? { tab, assetId } : { tab });
  };

  const confirm = () => {
    if (!pending) return;
    if (pending.all) {
      clear.mutate(undefined, { onSuccess: () => setDone(t(lang, 'Đã xóa toàn bộ giỏ hàng.', 'Your cart is empty now.')) });
    } else if (pending.item) {
      const title = pending.item.title;
      remove.mutate(pending.item.asset_id, {
        onSuccess: () => setDone(t(lang, `Đã xóa "${title}" khỏi giỏ hàng.`, `Removed "${title}" from your cart.`)),
      });
    }
    setPending(null);
  };

  const cartLabel = t(lang, 'Giỏ hàng', 'Cart');
  return (
    <>
      <div className="relative">
        <button
          id="header-cart-btn"
          type="button"
          onClick={() => setOpen(!open)}
          className="relative p-2 rounded-xl bg-bg-card hover:bg-bg-secondary border border-border-primary/60 text-text-primary transition-colors cursor-pointer active:scale-90 group"
          title={cartLabel}
          aria-label={cartLabel}
        >
          <ShoppingCart className="w-4 h-4 text-text-primary group-hover:text-brand-cobalt transition-colors" />
          {items.length > 0 && (
            <span data-testid="cart-badge" className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-brand-cobalt text-white text-[9px] font-extrabold flex items-center justify-center shadow-xs ring-2 ring-white dark:ring-[#121824]">
              {items.length}
            </span>
          )}
        </button>

        <AnimatePresence>
          {open && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.95 }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
                className="absolute right-0 mt-2 z-50 w-80 sm:w-96 bg-white dark:bg-[#121824] border border-border-primary/70 rounded-2xl shadow-2xl overflow-hidden p-0 text-left"
              >
                <div className="px-4 py-3 border-b border-border-primary/60 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/40">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-lg bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center">
                      <ShoppingCart className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-extrabold uppercase tracking-wider text-text-primary font-heading">{cartLabel}</span>
                    {items.length > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-brand-cobalt/15 text-brand-cobalt">
                        {items.length} {t(lang, 'mục', 'items')}
                      </span>
                    )}
                  </div>
                  {items.length > 0 && (
                    <button type="button" onClick={() => setPending({ item: null, all: true })}
                      className="text-[11px] font-semibold text-rose-500 hover:text-rose-600 transition-colors cursor-pointer">
                      {t(lang, 'Xóa tất cả', 'Clear all')}
                    </button>
                  )}
                </div>

                {items.length > 0 ? (
                  <>
                    <ul className="divide-y divide-border-primary/40 max-h-72 overflow-y-auto p-1">
                      {items.map((item) => (
                        <li key={item.asset_id} data-unavailable={!item.available || undefined}
                          className={`p-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-xl transition-colors flex items-center gap-3 ${item.available ? '' : 'opacity-60'}`}>
                          <div className="w-11 h-11 rounded-xl overflow-hidden border border-border-primary/60 shrink-0 bg-slate-100 dark:bg-slate-800">
                            {item.cover_image_id && (
                              <img src={assetImageUrl(item.asset_id, item.cover_image_id, 'thumb')} alt="" className="w-full h-full object-cover" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-text-primary truncate leading-tight">{item.title}</p>
                            <p className="text-[10px] mt-1 text-text-muted truncate">
                              {item.unavailable_reason ? unavailableLabel(lang, item.unavailable_reason) : item.category}
                            </p>
                          </div>
                          <div className="text-right shrink-0 flex flex-col items-end gap-1">
                            <p className="text-xs font-bold tabular-nums text-brand-cobalt">{formatVND(item.price_vnd)}</p>
                            <div className="flex items-center gap-1">
                              {item.available && (
                                <button type="button" onClick={() => go('cart', item.asset_id)}
                                  className="px-2 py-0.5 rounded-lg bg-brand-cobalt/10 text-brand-cobalt text-[10px] font-bold hover:bg-brand-cobalt/20 cursor-pointer">
                                  {t(lang, 'Mua', 'Buy')}
                                </button>
                              )}
                              <button type="button" onClick={() => setPending({ item, all: false })}
                                className="text-text-muted hover:text-rose-500 p-1 transition-colors cursor-pointer"
                                title={t(lang, 'Xóa khỏi giỏ', 'Remove')} aria-label={t(lang, `Xóa ${item.title} khỏi giỏ`, `Remove ${item.title}`)}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>

                    <div className="p-4 border-t border-border-primary/50 bg-slate-50/60 dark:bg-slate-900/40 space-y-3">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-text-muted">{t(lang, 'Tạm tính', 'Subtotal')}</span>
                        <span data-testid="cart-total" className="text-sm font-bold tabular-nums text-brand-cobalt">{formatVND(cartTotalVnd(items))}</span>
                      </div>
                      <button type="button" onClick={() => go('cart')}
                        className="w-full px-3 py-2 rounded-xl bg-brand-cobalt hover:brightness-110 text-white text-xs font-extrabold shadow-md shadow-brand-cobalt/25 transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95">
                        {t(lang, 'Xem giỏ & thanh toán', 'View cart & pay')} <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="p-8 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-text-muted mx-auto flex items-center justify-center">
                      <ShoppingBag className="w-6 h-6 opacity-40" />
                    </div>
                    <p className="text-xs font-bold text-text-primary">{t(lang, 'Giỏ hàng của bạn đang trống', 'Your cart is empty')}</p>
                    <button type="button" onClick={() => go('asset-marketplace')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-cobalt text-white text-xs font-bold hover:bg-blue-600 transition-colors shadow-sm cursor-pointer">
                      {t(lang, 'Khám phá Marketplace', 'Browse Marketplace')} <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {pending && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setPending(null)} className="fixed inset-0 bg-black/60 backdrop-blur-xs" />
            <motion.div role="dialog" aria-modal="true"
              initial={{ opacity: 0, scale: 0.95, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="relative w-full max-w-md bg-white dark:bg-[#121824] border border-border-primary rounded-2xl shadow-2xl overflow-hidden p-6 z-10 text-left">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center shrink-0">
                  <Trash2 className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-extrabold font-heading text-text-primary">
                    {pending.all ? t(lang, 'Xóa toàn bộ giỏ hàng?', 'Clear your cart?') : t(lang, 'Xóa khỏi giỏ hàng?', 'Remove from cart?')}
                  </h3>
                  <p className="text-xs text-text-muted mt-1.5 leading-relaxed">
                    {pending.all
                      ? t(lang, 'Mọi dự án trong giỏ sẽ bị xóa.', 'Every project in your cart will be removed.')
                      : t(lang, `Bạn có chắc muốn xóa "${pending.item?.title}" khỏi giỏ hàng?`, `Remove "${pending.item?.title}" from your cart?`)}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-3 mt-6 pt-4 border-t border-border-primary/50">
                <button type="button" onClick={() => setPending(null)}
                  className="px-4 py-2.5 rounded-xl border border-border-primary hover:bg-slate-100 dark:hover:bg-slate-800 text-text-primary text-xs font-bold transition-all cursor-pointer">
                  {t(lang, 'Hủy bỏ', 'Cancel')}
                </button>
                <button type="button" onClick={confirm}
                  className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold shadow-md shadow-rose-500/20 transition-all cursor-pointer flex items-center gap-1.5">
                  <Trash2 className="w-3.5 h-3.5" /> {t(lang, 'Xác nhận xóa', 'Remove')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {done && (
          <motion.div role="status"
            initial={{ opacity: 0, y: -20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -20, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="fixed top-20 right-4 sm:right-8 z-[110] flex items-center gap-3 px-4 py-3 bg-white dark:bg-[#121824] border border-emerald-500/30 text-text-primary rounded-2xl shadow-xl shadow-emerald-500/5 max-w-sm">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <p className="text-xs font-bold text-text-primary leading-tight">{done}</p>
            <button type="button" onClick={() => setDone(null)} aria-label={t(lang, 'Đóng', 'Close')}
              className="text-text-muted hover:text-text-primary p-1 cursor-pointer ml-auto">
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
