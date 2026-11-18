'use client';
// The testnet wallet of sandbox accounts (ADR-054). Tokens here have no value:
// nothing in this file may relate them to money. Whether an account may use it
// is decided by the server; `isSandbox` only chooses what to show.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './api';
import type { PublicAsset } from './assets';

export const isSandbox = (s: { roles?: string[] } | null | undefined) => !!s?.roles?.includes('SANDBOX');

export type TopupPack = 'small' | 'large';
export const TOPUP_PACKS: { id: TopupPack; wei: string }[] = [
  { id: 'small', wei: '50000000000000000' },
  { id: 'large', wei: '100000000000000000' },
];

export interface Topup {
  id: string;
  status: 'CREATED' | 'CONFIRMED' | 'SENT' | 'FAILED' | 'EXPIRED';
  chain_id: number;
  amount_wei: string;
  /** Full on the owner's routes, shortened on the public Sandbox Bank page. */
  address: string;
  tx_hash?: `0x${string}`;
  reason?: string;
  expires_at: string;
}

export interface WalletActivity {
  kind: 'topup' | 'payment' | 'release' | 'refund';
  chain_id: number;
  amount_wei: string;
  address: string;
  tx_hash: string;
  status: string;
  order_id: string | null;
  at: string;
}

export interface PayoutAccount { id: string; kind: 'BANK' | 'EVM'; wallet_address?: string }

export const walletKeys = {
  all: ['sandbox-wallet'] as const,
  topup: (id: string) => ['sandbox-wallet', 'topup', id] as const,
  activity: ['sandbox-wallet', 'activity'] as const,
  catalog: ['sandbox-wallet', 'catalog'] as const,
  payout: ['sandbox-wallet', 'payout'] as const,
};

const finished = (s: Topup['status'] | undefined) => s === 'SENT' || s === 'FAILED' || s === 'EXPIRED';

export function useCreateTopup() {
  return useMutation({
    mutationFn: (v: { chainId: number; pack: TopupPack }) =>
      api<{ topup: Topup; url: string }>('/wallet/topups', { body: { chain_id: v.chainId, pack: v.pack } }),
  });
}

/** Polls until the top-up has ended. */
export function useTopup(id: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: walletKeys.topup(id ?? ''),
    enabled: !!id,
    queryFn: async () => {
      const t = await api<Topup>(`/wallet/topups/${id}`);
      if (finished(t.status)) void qc.invalidateQueries({ queryKey: walletKeys.activity });
      return t;
    },
    refetchInterval: (q) => (finished(q.state.data?.status) ? false : 2_000),
  });
}

export function useWalletActivity() {
  return useQuery({
    queryKey: walletKeys.activity,
    queryFn: () => api<{ items: WalletActivity[] }>('/me/wallet/activity').then((r) => r.items),
    refetchInterval: 30_000,
  });
}

export function useSandboxCatalog() {
  return useQuery({
    queryKey: walletKeys.catalog,
    queryFn: () => api<{ items: PublicAsset[] }>('/assets/sandbox').then((r) => r.items),
  });
}

/** Where this account receives testnet payouts for what it sells. */
export function usePayoutWallet() {
  return useQuery({
    queryKey: walletKeys.payout,
    queryFn: () => api<{ items: PayoutAccount[] }>('/me/payout-accounts')
      .then((r) => r.items.find((a) => a.kind === 'EVM')?.wallet_address?.toLowerCase() ?? null),
  });
}

export function useSetPayoutWallet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (address: string) => api<PayoutAccount>('/me/payout-accounts', { body: { kind: 'EVM', wallet_address: address } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: walletKeys.payout }),
  });
}

// The Sandbox Bank page has no session: the one-time token is its credential,
// sent in the body so it stays out of URLs that servers log.
export const previewTopup = (id: string, token: string) => api<Topup>(`/sandbox/topups/${id}/preview`, { body: { token } });
export const confirmTopup = (id: string, token: string) => api<Topup>(`/sandbox/topups/${id}/confirm`, { body: { token } });

const EXPLORERS: Record<number, string> = { 43113: 'https://testnet.snowtrace.io', 11155111: 'https://sepolia.etherscan.io' };

export function txUrl(chainId: number, hash: string): string | null {
  return EXPLORERS[chainId] && hash ? `${EXPLORERS[chainId]}/tx/${hash}` : null;
}

export function topupFailure(lang: 'VN' | 'EN', reason: string | undefined): string {
  const vn = lang === 'VN';
  switch (reason) {
    case 'FAUCET_LOW': return vn ? 'Nguồn token testnet đang cạn. Hãy thử lại sau.' : 'The testnet token source is running low. Try again later.';
    case 'BALANCE_ENOUGH': return vn ? 'Ví của bạn đã có đủ token testnet.' : 'Your wallet already holds enough testnet tokens.';
    case 'FAUCET_DISABLED': return vn ? 'Nạp testnet đang tắt.' : 'Testnet top-ups are switched off.';
    default: return vn ? 'Không gửi được token testnet. Hãy tạo mã mới.' : 'The testnet tokens could not be sent. Create a new code.';
  }
}

export type WalletFailure = 'rejected' | 'funds' | 'quote_expired' | 'already_paid' | 'paused' | 'bad_quote';

const REVERTS: Record<string, WalletFailure> = {
  QuoteExpired: 'quote_expired', DealExists: 'already_paid', EnforcedPause: 'paused', BadQuote: 'bad_quote', WrongValue: 'bad_quote',
};

type ErrorLike = { name?: string; code?: number; message?: string; cause?: unknown; data?: { errorName?: string } };

/** What went wrong when the wallet sent the deposit; viem nests the reason in `cause`. */
export function walletFailure(err: unknown): WalletFailure | null {
  let e = err as ErrorLike | undefined;
  for (let depth = 0; e && depth < 8; depth++, e = e.cause as ErrorLike | undefined) {
    if (e.code === 4001 || e.name === 'UserRejectedRequestError') return 'rejected';
    if (e.name === 'InsufficientFundsError' || /insufficient funds/i.test(e.message ?? '')) return 'funds';
    const revert = e.data?.errorName && REVERTS[e.data.errorName];
    if (revert) return revert;
  }
  return null;
}
