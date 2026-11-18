// Checkout on escrow-service (Module 05, ADR-004): one order = one asset =
// one rail. FIAT_QR (VietQR) is the only rail for real money; ONCHAIN_WALLET is
// a Fuji demo paid from the buyer's own wallet (ADR-011). The server snapshots
// every amount — the client never sends one.
'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './api';
import { assetKeys, type License } from './assets';

export type OrderStatus =
  | 'AWAITING_PAYMENT' | 'CLAIM_WINDOW' | 'DISPUTED' | 'COMPLETED'
  | 'REFUND_PENDING' | 'REFUNDED' | 'EXPIRED' | 'CANCELLED';
export type Rail = 'FIAT_QR' | 'ONCHAIN_WALLET';

/** What a buyer disputes (escrow settle_usecase.go disputeCategories, spec 06 §5.1). It steers the analysis, never the outcome. */
export const DISPUTE_CATEGORIES = ['not_as_described', 'not_working', 'missing_files', 'corrupted_file', 'malware', 'license_issue', 'other'] as const;
export type DisputeCategory = (typeof DISPUTE_CATEGORIES)[number];
/** escrow's bounds on the reason (runes, trimmed). */
export const DISPUTE_REASON_MIN = 10;
export const DISPUTE_REASON_MAX = 2000;
export type PaymentMethod = 'vietqr' | 'avalanche_fuji_native' | 'evm_escrow';

/** What the asset page lets a buyer choose between. */
export type PayChoice = 'vietqr' | 'wallet';
export interface PayOption { id: PayChoice; enabled: boolean }

/**
 * The choices for one asset. Sandbox accounts always see both, so they can tell why one is
 * off; anyone else sees the wallet only where a wallet rail is really offered (ADR-011).
 */
export function payOptions(methods: PaymentMethod[] | undefined, sandbox: boolean): PayOption[] {
  const wallet = !!methods?.some((m) => m !== 'vietqr');
  const bank = { id: 'vietqr' as const, enabled: methods ? methods.includes('vietqr') : true };
  return sandbox || wallet ? [bank, { id: 'wallet', enabled: wallet }] : [bank];
}

export interface QRPayment {
  provider: string;
  qr_url: string;
  bank_bin: string;
  account_no: string;
  account_name: string;
  amount_vnd: number;
  content: string;
  expires_at: string;
}

/** Passed unchanged to wagmi sendTransaction. */
export interface WalletPayment {
  method: 'avalanche_fuji_native';
  chain_id: number;
  from: string;
  to: `0x${string}`;
  amount_wei: string;
  data: `0x${string}`;
  expires_at: string;
}

/** Arguments of ProvaEscrow.deposit (ADR-054). `signature` is "" until the quote is signed. */
export interface EscrowPayment {
  method: 'evm_escrow';
  chain_id: number;
  contract: `0x${string}`;
  order_ref: `0x${string}`;
  buyer: `0x${string}`;
  seller: `0x${string}`;
  amount_wei: string;
  deadline: number;
  signature: `0x${string}` | '';
  expires_at: string;
}

export interface ChainSubmission {
  tx_hash: `0x${string}`;
  status: 'PENDING' | 'CONFIRMED' | 'REJECTED';
  reason?: string;
  created_at: string;
}

export interface Order {
  order_id: string;
  order_code: string;
  status: OrderStatus;
  payment_rail: Rail;
  asset_id: string;
  asset_version: number;
  buyer_id: string;
  seller_id: string;
  currency: 'VND' | 'AVAX_WEI';
  amount: string;
  amount_vnd: number | null;
  amount_wei: string | null;
  verification_level: string;
  claim_window_days: number;
  payment_expires_at: string;
  funded_at: string | null;
  claim_window_ends_at: string | null;
  completed_at: string | null;
  created_at: string;
  payment?: QRPayment | WalletPayment | EscrowPayment;
  chain_submission?: ChainSubmission;
  /** Business clock when the server answered (demo clock in development/test); GET /orders/:id only. */
  now?: string;
  /** ADR-050 license snapshot; null tier = an order placed before licenses. */
  license_tier?: License | null;
  license_slots?: number | null;
  project_name?: string | null;
  terms_version?: string | null;
  terms_accepted_at?: string | null;
  /** ADR-053: days after completion a problem can still be reported (server config). */
  post_release_claim_days?: number;
  /** ADR-053: what the buyer of a COMPLETED order may still claim; null otherwise. */
  post_release?: PostRelease | null;
  /** A problem can still be reported after completion on this order's rail. */
  post_release_claims?: boolean;
}

/** Post-release claim rights on a COMPLETED order (ADR-053). Amounts are integer strings. */
export interface PostRelease {
  /** Refundable rail, before deadline, holdback still held and free, no claim yet. */
  available: boolean;
  /** Why no claim can be opened; absent when one can, or already exists. */
  blocked?: 'RAIL' | 'EXPIRED' | 'NO_HOLDBACK';
  deadline: string;
  claim_days: number;
  /** Holdback still held: the most a claim can get back. */
  max_amount: string;
  claim: {
    status: 'OPEN' | 'UPHELD' | 'REJECTED' | 'WITHDRAWN';
    requested_amount: string;
    approved_amount: string | null;
    created_at: string;
  } | null;
}

/** GET /offers/:id/licenses (public): what can still be bought (ADR-050). */
export interface LicenseAvailability {
  asset_id: string;
  listed: boolean;
  exclusive_sold: boolean;
  licenses: { tier: License; slots: number | null; remaining: number | null; available: boolean }[];
}

export function useLicenseAvailability(assetId: string | undefined) {
  return useQuery({
    queryKey: [...orderKeys.all, 'availability', assetId ?? ''],
    enabled: !!assetId,
    retry: false,
    staleTime: 15_000,
    queryFn: () => api<LicenseAvailability>(`/offers/${assetId}/licenses`),
  });
}

/** What a buyer sends with a license (ADR-050). */
export interface LicenseChoice {
  license: License;
  projectName?: string;
  acceptTerms: boolean;
}

export interface OrderTimeline {
  order_id: string;
  status: OrderStatus;
  events: { seq: number; from_status: string; to_status: string; actor: string; at: string; anchor_tx?: string }[] | null;
  money: { kind: string; detail?: string; status: string; currency: string; amount: string; at: string }[] | null;
}

export function useOrderTimeline(id: string | undefined) {
  return useQuery({
    queryKey: ['orders', 'timeline', id ?? ''],
    queryFn: () => api<OrderTimeline>(`/orders/${id}/timeline`),
    enabled: !!id,
  });
}

export interface OrderListItem {
  order: Order;
  asset_title: string;
}

export const isQRPayment = (p: Order['payment']): p is QRPayment => !!p && 'qr_url' in p;
export const isWalletPayment = (p: Order['payment']): p is WalletPayment => !!p && 'amount_wei' in p && 'data' in p;
export const isEscrowPayment = (p: Order['payment']): p is EscrowPayment => !!p && 'order_ref' in p;

/** Orders that end the buyer's journey for this asset. */
export const TERMINAL: OrderStatus[] = ['COMPLETED', 'REFUNDED', 'EXPIRED', 'CANCELLED'];
/** Orders a buyer can start over from (buy again). */
const RESTARTABLE: OrderStatus[] = ['EXPIRED', 'CANCELLED', 'REFUNDED'];

/**
 * The order the checkout panel should show for an asset: the newest one that
 * still matters (the server allows one open or paid order per asset). null
 * means "offer a fresh checkout".
 */
export function currentOrder(items: OrderListItem[] | undefined): Order | null {
  return items?.find((i) => !RESTARTABLE.includes(i.order.status))?.order ?? null;
}

/** Poll fast while money is in flight, slower after a minute, never when settled. */
export function pollInterval(o: Order | undefined, now = Date.now()): number | false {
  if (!o) return false;
  const moving = o.status === 'AWAITING_PAYMENT' || o.chain_submission?.status === 'PENDING';
  if (!moving) return o.status === 'CLAIM_WINDOW' || o.status === 'DISPUTED' || o.status === 'REFUND_PENDING' ? 30_000 : false;
  return now - new Date(o.created_at).getTime() < 60_000 ? 2_000 : 5_000;
}

/** Milliseconds left until iso (never negative). */
export function msLeft(iso: string | null | undefined, now = Date.now()): number {
  if (!iso) return 0;
  return Math.max(0, new Date(iso).getTime() - now);
}

/** 754_000 → "12:34"; ≥ 1 h → "1:02:03". */
export function formatCountdown(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Timeline step of an order: 0 pay · 1 paid (download) · 2 settled. */
export function orderStep(s: OrderStatus): 0 | 1 | 2 {
  if (s === 'AWAITING_PAYMENT' || s === 'EXPIRED' || s === 'CANCELLED') return 0;
  if (s === 'CLAIM_WINDOW' || s === 'DISPUTED') return 1;
  return 2;
}

export type Tone = 'neutral' | 'progress' | 'info' | 'warn' | 'danger' | 'success';

export function orderStatusLabel(lang: 'VN' | 'EN', s: OrderStatus): { text: string; tone: Tone } {
  const vn = lang === 'VN';
  const labels: Record<OrderStatus, { text: string; tone: Tone }> = {
    AWAITING_PAYMENT: { text: vn ? 'Chờ thanh toán' : 'Awaiting payment', tone: 'progress' },
    CLAIM_WINDOW: { text: vn ? 'Đã thanh toán · đang bảo chứng' : 'Paid · in escrow', tone: 'info' },
    DISPUTED: { text: vn ? 'Đang khiếu nại' : 'Disputed', tone: 'warn' },
    COMPLETED: { text: vn ? 'Hoàn tất' : 'Completed', tone: 'success' },
    REFUND_PENDING: { text: vn ? 'Đang hoàn tiền' : 'Refund pending', tone: 'warn' },
    REFUNDED: { text: vn ? 'Đã hoàn tiền' : 'Refunded', tone: 'neutral' },
    EXPIRED: { text: vn ? 'Hết hạn thanh toán' : 'Payment expired', tone: 'neutral' },
    CANCELLED: { text: vn ? 'Đã huỷ' : 'Cancelled', tone: 'neutral' },
  };
  return labels[s];
}

export const orderKeys = {
  all: ['orders'] as const,
  mine: (role: 'buyer' | 'seller', assetId?: string) => ['orders', 'mine', role, assetId ?? ''] as const,
  detail: (id: string) => ['orders', 'detail', id] as const,
  methods: ['orders', 'payment-methods'] as const,
};

/** Rails this deployment accepts. QR is always on; the wallet is a Fuji demo, off where real users pay (ADR-011). */
const methodsQuery = {
  queryKey: orderKeys.methods,
  queryFn: () => api<{ methods: PaymentMethod[]; sandbox?: boolean }>('/orders/payment-methods'),
  staleTime: 5 * 60_000,
};

/** With an asset, what can pay for that asset: a sandbox seller's listing takes the contract rail only. */
export function usePaymentMethods(assetId?: string, enabled = true) {
  return useQuery({
    ...methodsQuery,
    enabled,
    queryKey: [...orderKeys.methods, assetId ?? ''],
    queryFn: () => api<{ methods: PaymentMethod[]; sandbox?: boolean }>(`/orders/payment-methods${assetId ? `?asset_id=${assetId}` : ''}`),
    select: (r) => r.methods,
  });
}

/** true when money here is simulated (sandbox provider, development/test): the UI must say so (N5). */
export function useSandbox(enabled = true) {
  return useQuery({ ...methodsQuery, select: (r) => r.sandbox === true, enabled }).data === true;
}

export function useMyOrders(role: 'buyer' | 'seller', assetId?: string, enabled = true) {
  return useQuery({
    queryKey: orderKeys.mine(role, assetId),
    enabled,
    queryFn: () =>
      api<{ items: OrderListItem[] }>(`/me/orders?role=${role}${assetId ? `&asset_id=${assetId}` : ''}`).then((r) => r.items),
  });
}

/** Order detail; polls while payment is in flight (no faster than every 2 s). */
export function useOrder(id: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: orderKeys.detail(id ?? ''),
    enabled: !!id,
    queryFn: async () => {
      const o = await api<Order>(`/orders/${id}`);
      // A paid asset has left the cart on the server (ADR-047).
      // ['cart'] = cartKeys.all, spelled out: importing ./cart pulls ./session into every orders user.
      if (orderStep(o.status) >= 1) void qc.invalidateQueries({ queryKey: ['cart'] });
      return o;
    },
    refetchInterval: (q) => pollInterval(q.state.data),
  });
}

export function useOrderMutations() {
  const qc = useQueryClient();
  const done = (o?: Order) => {
    if (o) qc.setQueryData(orderKeys.detail(o.order_id), o);
    void qc.invalidateQueries({ queryKey: orderKeys.all });
  };
  return {
    create: useMutation({
      mutationFn: (v: { assetId: string; method: PaymentMethod; choice?: LicenseChoice }) =>
        api<Order>('/orders', {
          body: {
            asset_id: v.assetId, payment_method: v.method,
            ...(v.choice ? { license: v.choice.license, project_name: v.choice.projectName ?? '', accept_terms: v.choice.acceptTerms } : {}),
          },
        }),
      onSuccess: done,
    }),
    cancel: useMutation({ mutationFn: (id: string) => api<Order>(`/orders/${id}/cancel`, { method: 'POST' }), onSuccess: done }),
    submitTx: useMutation({
      mutationFn: (v: { id: string; chainId: number; txHash: string }) =>
        api<ChainSubmission>(`/orders/${v.id}/chain-submission`, { body: { chain_id: v.chainId, tx_hash: v.txHash } }),
      onSuccess: () => done(),
    }),
    confirm: useMutation({
      mutationFn: (id: string) => api<Order>(`/orders/${id}/confirm`, { method: 'POST' }),
      onSuccess: (o) => {
        done(o);
        void qc.invalidateQueries({ queryKey: assetKeys.all });
      },
    }),
    dispute: useMutation({
      mutationFn: (v: { id: string; reason: string; category?: DisputeCategory }) =>
        api<Order>(`/orders/${v.id}/dispute`, { body: { reason: v.reason, ...(v.category && { category: v.category }) } }),
      onSuccess: done,
    }),
    /** ADR-053: a problem found after the order COMPLETED, paid back only from the holdback. */
    claim: useMutation({
      mutationFn: (v: { id: string; category: DisputeCategory; reason: string; requestedAmount: string }) =>
        api<Order>(`/orders/${v.id}/claims`, { body: { category: v.category, reason: v.reason, requested_amount: v.requestedAmount } }),
      onSuccess: done,
    }),
    /** Dev/demo only (the route does not exist in production). */
    simulate: useMutation({
      mutationFn: (id: string) => api<unknown>('/dev/simulate-payment', { body: { order_id: id } }),
      onSuccess: () => done(),
    }),
  };
}

/** Show the "simulate payment" demo button (never in production builds). */
export const DEV_PAYMENTS = process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_DEV_PAYMENTS === 'true';
