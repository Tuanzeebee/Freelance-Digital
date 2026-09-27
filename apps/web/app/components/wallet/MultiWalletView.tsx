'use client';

import React, { useState } from 'react';
import { ArrowLeft, Copy, ExternalLink, Loader2, Plus, Star, Trash2, Wallet } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAccount, useConnect, useSignMessage, useSwitchChain } from 'wagmi';

import { api, errorMessage } from '@/lib/api';
import { formatDate, shortAddress } from '@/lib/format';
import { linkWallet, loadMe, useSession } from '@/lib/session';
import { CHAIN } from '@/lib/wagmi';

interface MultiWalletViewProps {
  lang?: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  onBack?: () => void;
  isEmbedded?: boolean;
}

interface LinkedWallet {
  id: string;
  wallet_address: string;
  chain_id: number;
  label?: string;
  is_primary: boolean;
  created_at: string;
}

/** Wallets linked to the account (user-service /auth/wallets), linked by signature. */
export default function MultiWalletView({ lang = 'VN', onBack, isEmbedded = false }: MultiWalletViewProps) {
  const tr = (a: string, b: string) => (lang === 'VN' ? a : b);
  const session = useSession();
  const qc = useQueryClient();
  const wallets = useQuery({
    queryKey: ['auth', 'wallets'],
    enabled: !!session,
    queryFn: async () => (await api<{ wallets: LinkedWallet[] | null }>('/auth/wallets')).wallets ?? [],
  });
  const { address, chainId, isConnected } = useAccount();
  const { connectAsync, connectors } = useConnect();
  const { switchChainAsync } = useSwitchChain();
  const { signMessageAsync } = useSignMessage();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ['auth', 'wallets'] });
    } catch (e) {
      setError(errorMessage(e, lang));
    } finally {
      setBusy(null);
    }
  }

  const link = () =>
    act('link', async () => {
      let addr = address;
      if (!isConnected || !addr) {
        const c = connectors[0];
        if (!c) throw new Error(tr('Không tìm thấy ví trình duyệt. Hãy cài MetaMask.', 'No browser wallet found. Install MetaMask.'));
        addr = (await connectAsync({ connector: c, chainId: CHAIN.id })).accounts[0];
      }
      if (chainId !== CHAIN.id) await switchChainAsync({ chainId: CHAIN.id });
      await linkWallet(addr, CHAIN.id, (message) => signMessageAsync({ message, account: addr }));
    });

  const unlink = (w: LinkedWallet) =>
    act(w.id, async () => {
      if (!window.confirm(tr(`Gỡ liên kết ví ${shortAddress(w.wallet_address)}?`, `Unlink wallet ${shortAddress(w.wallet_address)}?`))) return;
      await api(`/auth/wallets/${w.id}`, { method: 'DELETE' });
      await loadMe();
    });

  if (!session) {
    return <p className="text-xs text-text-muted p-6">{tr('Hãy đăng nhập để quản lý ví.', 'Sign in to manage wallets.')}</p>;
  }

  return (
    <div className={`space-y-5 ${isEmbedded ? '' : 'max-w-3xl mx-auto'}`}>
      {onBack && (
        <button onClick={onBack} className="inline-flex items-center gap-1 text-xs font-extrabold text-text-muted hover:text-blue-600 cursor-pointer">
          <ArrowLeft className="w-4 h-4" /> {tr('Quay lại', 'Back')}
        </button>
      )}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-text-primary">{tr('Ví đã liên kết', 'Linked wallets')}</h2>
          <p className="text-xs text-text-muted">
            {tr('Tài sản được đăng ký on-chain dưới tên ví bạn đang đăng nhập.', 'Assets are registered on-chain to the wallet you are signed in with.')}
          </p>
        </div>
        <button
          onClick={link}
          disabled={!!busy}
          className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer shrink-0"
        >
          {busy === 'link' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          {tr('Liên kết ví', 'Link wallet')}
        </button>
      </div>

      {error && <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p>}

      {wallets.isLoading ? (
        <div className="h-24 rounded-2xl bg-bg-secondary animate-pulse" />
      ) : wallets.error ? (
        <p className="text-xs font-semibold text-rose-600">{errorMessage(wallets.error, lang)}</p>
      ) : (wallets.data ?? []).length === 0 ? (
        <p className="text-xs text-text-muted p-6 text-center rounded-2xl border border-border-primary">{tr('Chưa có ví nào.', 'No wallets yet.')}</p>
      ) : (
        <ul className="rounded-2xl border border-border-primary divide-y divide-border-primary bg-bg-card">
          {wallets.data!.map((w) => {
            const active = session.wallet?.toLowerCase() === w.wallet_address.toLowerCase();
            return (
              <li key={w.id} className="p-4 flex flex-wrap items-center gap-3">
                <Wallet className="w-5 h-5 text-blue-600" />
                <div className="min-w-0">
                  <p className="text-sm font-mono font-bold text-text-primary">{shortAddress(w.wallet_address)}</p>
                  <p className="text-[10px] text-text-muted">
                    {w.label ? `${w.label} · ` : ''}{tr('Liên kết', 'Linked')} {formatDate(w.created_at, lang)}
                  </p>
                </div>
                {w.is_primary && <Star className="w-4 h-4 text-amber-500" aria-label="primary" />}
                {active && <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 text-[9px] font-extrabold uppercase">{tr('Đang dùng', 'Active')}</span>}
                <div className="ml-auto flex items-center gap-1">
                  <button onClick={() => navigator.clipboard?.writeText(w.wallet_address)} className="p-2 rounded-lg hover:bg-bg-secondary text-text-muted cursor-pointer" aria-label={tr('Sao chép', 'Copy')}>
                    <Copy className="w-4 h-4" />
                  </button>
                  <a href={`${CHAIN.blockExplorers.default.url}/address/${w.wallet_address}`} target="_blank" rel="noreferrer" className="p-2 rounded-lg hover:bg-bg-secondary text-text-muted" aria-label="Explorer">
                    <ExternalLink className="w-4 h-4" />
                  </a>
                  <button onClick={() => unlink(w)} disabled={!!busy} className="p-2 rounded-lg hover:bg-rose-500/10 text-rose-600 cursor-pointer disabled:opacity-50" aria-label={tr('Gỡ liên kết', 'Unlink')}>
                    {busy === w.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
