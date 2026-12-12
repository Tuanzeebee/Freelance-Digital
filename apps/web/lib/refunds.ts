// Admin refund queue of escrow-service (ADR-004 P8): an admin sends the money at the bank, then
// records the transfer here. Nothing in this file moves money.
'use client';

import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAdminQueries, type QuerySpec } from './adminQuery';
import { api } from './api';
import { formatAVAX, formatVND } from './format';

export type RefundStatus = 'REQUESTED' | 'REFUNDED';

export interface Refund {
  refund_id: string;
  order_id: string | null;
  payment_id: string;
  payment_rail: 'FIAT_QR' | 'ONCHAIN_WALLET' | string;
  currency: string;
  /** Integer string: VND, or wei on the demo rail. */
  amount: string;
  reason: string;
  status: RefundStatus | 'FAILED';
  executed_ref: string;
  executed_at: string | null;
  created_at: string;
}

/** Where the money came from. SePay sends no payer account, so payer_account can be empty. */
export interface RefundDestination {
  payer_account: string;
  payer_name: string;
  payer_wallet: string;
  source_txn: string;
}

/** Most rows the server returns for one status. */
export const REFUND_LIMIT = 200;
/** executed_ref is stored as given; the server takes 1–128 characters. */
export const REF_MAX = 128;

export const refundAmount = (r: Pick<Refund, 'currency' | 'amount'>) =>
  r.currency === 'VND' ? formatVND(Number(r.amount)) : `${formatAVAX(r.amount)} (testnet)`;

/** Total real money in a list; demo-rail tokens are never added to VND. */
export const totalVND = (rs: Refund[]) => rs.reduce((n, r) => (r.currency === 'VND' ? n + Number(r.amount) : n), 0);

const keys = {
  all: ['escrow-admin', 'refunds'] as const,
  list: (status: RefundStatus) => ['escrow-admin', 'refunds', status] as const,
};

export function useRefunds(status: RefundStatus) {
  return useQuery({
    queryKey: keys.list(status),
    queryFn: async () => (await api<{ items: Refund[] }>(`/admin/refunds?status=${status}`)).items,
    refetchInterval: 60_000,
  });
}

/** A mutation, not a query: every read decrypts the payer and is logged, so it must never refetch by itself. */
export function useRefundDestination() {
  return useMutation({
    mutationFn: async (id: string) =>
      (await api<Refund & { destination: RefundDestination }>(`/admin/refunds/${id}/instructions`)).destination,
    gcTime: 0,
  });
}

export function useMarkRefunded() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ref }: { id: string; ref: string }) =>
      api<Refund>(`/admin/refunds/${id}/mark-executed`, { method: 'POST', body: { executed_ref: ref } }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.all });
      qc.invalidateQueries({ queryKey: ['admin-query'] });
    },
  });
}

/** order id → its code and buyer, from the admin orders dataset. */
export function useRefundOrders(refunds: Refund[]): Map<string, { code: string; buyerId: string }> {
  const key = Array.from(new Set(refunds.flatMap((r) => (r.order_id ? [r.order_id] : [])))).sort().join(',');
  const specs = useMemo(() => {
    const ids = key ? key.split(',') : [];
    const out: QuerySpec[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const values = ids.slice(i, i + 100);
      out.push({ dataset: 'orders', columns: ['id', 'order_code', 'buyer_id'], filters: [{ column: 'id', op: 'in', values }], limit: values.length });
    }
    return out;
  }, [key]);
  const { items } = useAdminQueries(specs);
  return useMemo(() => {
    const out = new Map<string, { code: string; buyerId: string }>();
    for (const it of items ?? []) {
      for (const [id, code, buyerId] of it.data?.rows ?? []) if (id) out.set(id, { code: code ?? '', buyerId: buyerId ?? '' });
    }
    return out;
  }, [items]);
}
