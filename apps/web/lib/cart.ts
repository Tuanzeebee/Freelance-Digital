// Marketplace cart (ADR-047), stored by asset-service per account. The cart
// only remembers what to buy: paying stays one escrow order per asset, through
// the asset's own checkout. Prices are the asset's current ones.
'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './api';
import type { License } from './assets';
import { useSession } from './session';

export type CartUnavailable = 'DELETED' | 'OWNED' | 'FROZEN' | 'UNLISTED' | 'LICENSE_UNAVAILABLE';

export interface CartItem {
  asset_id: string;
  title: string;
  category: string;
  asset_type: string;
  cover_image_id: string | null;
  seller_id: string;
  /** The license the buyer picked (ADR-050); its price is price_vnd. */
  license?: License;
  price_vnd: number | null;
  available: boolean;
  unavailable_reason: CartUnavailable | null;
  added_at: string;
}

export const cartKeys = {
  all: ['cart'] as const,
  mine: (accountId: string) => ['cart', accountId] as const,
};

/** The signed-in buyer's cart; idle without a session. */
export function useCart() {
  const accountId = useSession()?.accountId;
  return useQuery({
    queryKey: cartKeys.mine(accountId ?? ''),
    enabled: !!accountId,
    queryFn: () => api<{ items: CartItem[] }>('/me/cart').then((r) => r.items),
  });
}

export function useCartMutations() {
  const qc = useQueryClient();
  const accountId = useSession()?.accountId ?? '';
  const key = cartKeys.mine(accountId);
  const settled = () => qc.invalidateQueries({ queryKey: cartKeys.all });
  return {
    add: useMutation({
      mutationFn: (v: string | { assetId: string; license?: License }) => {
        const { assetId, license } = typeof v === 'string' ? { assetId: v, license: undefined } : v;
        return api<{ item_count: number }>('/me/cart', { body: { asset_id: assetId, ...(license ? { license } : {}) } });
      },
      // Shows "in cart" at once; the refetch brings the real line.
      onMutate: async (v: string | { assetId: string; license?: License }) => {
        const assetId = typeof v === 'string' ? v : v.assetId;
        await qc.cancelQueries({ queryKey: key });
        const before = qc.getQueryData<CartItem[]>(key);
        if (before && !inCart(before, assetId)) {
          qc.setQueryData<CartItem[]>(key, [placeholder(assetId), ...before]);
        }
        return { before };
      },
      onError: (_e, _id, ctx) => {
        if (ctx) qc.setQueryData(key, ctx.before);
      },
      onSettled: settled,
    }),
    remove: useMutation({
      mutationFn: (assetId: string) => api<unknown>(`/me/cart/${assetId}`, { method: 'DELETE' }),
      onSettled: settled,
    }),
    clear: useMutation({
      mutationFn: () => api<unknown>('/me/cart', { method: 'DELETE' }),
      onSettled: settled,
    }),
  };
}

function placeholder(assetId: string): CartItem {
  return {
    asset_id: assetId, title: '', category: '', asset_type: '', cover_image_id: null, seller_id: '',
    price_vnd: null, available: true, unavailable_reason: null, added_at: new Date().toISOString(),
  };
}

export function inCart(items: CartItem[] | undefined, assetId: string): boolean {
  return !!items?.some((i) => i.asset_id === assetId);
}

/** Sum of what can be bought now; unpriced and unavailable items count 0. */
export function cartTotalVnd(items: CartItem[]): number {
  return items.reduce((sum, i) => sum + (i.available && i.price_vnd != null ? i.price_vnd : 0), 0);
}

export function unavailableLabel(lang: 'VN' | 'EN', r: CartUnavailable): string {
  const vn = lang === 'VN';
  switch (r) {
    case 'DELETED': return vn ? 'Dự án đã bị gỡ' : 'This project was removed';
    case 'OWNED': return vn ? 'Bạn đã mua' : 'You already own this';
    case 'FROZEN': return vn ? 'Đang tạm khoá do báo cáo vi phạm' : 'On hold while a violation report is reviewed';
    case 'UNLISTED': return vn ? 'Người bán đã gỡ bán' : 'The seller took it off sale';
    case 'LICENSE_UNAVAILABLE': return vn ? 'Người bán đã ngừng bán giấy phép này' : 'The seller stopped selling this license';
  }
}
