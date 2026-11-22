'use client';
// "Add to cart" (ADR-047). The cart only remembers the asset; paying still
// happens per asset in its checkout.
import React from 'react';
import Link from 'next/link';
import { Check, ShoppingCart } from 'lucide-react';

import type { License } from '@/lib/assets';
import { useCart, useCartMutations } from '@/lib/cart';
import { requestOpen } from '@/lib/nav';
import { signIn } from '@/lib/signIn';
import { useSession } from '@/lib/session';

import { Button, ErrorBox, t, type Lang } from './ui';

const iconBtn =
  'inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/90 dark:bg-[#0A2540]/90 border border-slate-200 dark:border-white/10 text-[#0A2540] dark:text-white shadow-sm hover:text-brand-cobalt hover:border-brand-cobalt transition-colors cursor-pointer';

/** `license`: the tier picked on the asset page (ADR-050); the card icon adds the cheapest. */
export default function AddToCartButton({ lang, assetId, license, variant = 'full' }: {
  lang: Lang; assetId: string; license?: License; variant?: 'full' | 'icon';
}) {
  const session = useSession();
  const cart = useCart();
  const { add } = useCartMutations();
  const line = cart.data?.find((i) => i.asset_id === assetId);
  // Picking another tier on the asset page switches the cart line (the server upserts).
  const added = !!line && (!license || !line.license || line.license === license);
  const label = added ? t(lang, 'Đã trong giỏ · Xem giỏ', 'In cart · View cart') : t(lang, 'Thêm vào giỏ', 'Add to cart');
  const Icon = added ? Check : ShoppingCart;
  const stop = (e: React.MouseEvent) => e.stopPropagation(); // the card behind opens the asset

  if (!session) {
    return variant === 'icon' ? (
      <Link href="/?v=login" data-auth-intent="" aria-label={label} title={label} className={iconBtn} onClick={signIn}>
        <Icon className="w-4 h-4" strokeWidth={2} />
      </Link>
    ) : (
      <Link href="/?v=login" data-auth-intent="" onClick={signIn} className="flex items-center justify-center gap-2 w-full h-11 rounded-xl border border-slate-200 dark:border-white/10 text-sm font-semibold text-[#0A2540] dark:text-white hover:border-brand-cobalt">
        <Icon className="w-4 h-4" strokeWidth={2} /> {label}
      </Link>
    );
  }

  const onClick = (e: React.MouseEvent) => {
    stop(e);
    if (added) requestOpen({ tab: 'cart' });
    else add.mutate({ assetId, license });
  };

  if (variant === 'icon') {
    return (
      <button type="button" aria-label={label} title={label} className={iconBtn} disabled={add.isPending} onClick={onClick}>
        <Icon className={`w-4 h-4 ${added ? 'text-emerald-600' : ''}`} strokeWidth={2} />
      </button>
    );
  }
  return (
    <div className="space-y-2">
      <Button variant="secondary" className="w-full" loading={add.isPending} onClick={onClick}>
        <Icon className="w-4 h-4" strokeWidth={2} /> {label}
      </Button>
      {!!add.error && <ErrorBox lang={lang} error={add.error} />}
    </div>
  );
}
