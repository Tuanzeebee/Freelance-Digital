"use client";

import React from 'react';
import { formatEther } from 'viem';
import { useBalance } from 'wagmi';
import { usePrivy } from '@privy-io/react-auth';

import WalletBalance, { type WalletBalanceProps } from './WalletBalance';

const FUJI = 43113;

// No deposit, withdraw or transfer on a live card: only mock state backs them.
type MockAction = 'onDepositClick' | 'onWithdrawClick' | 'onTransferClick';

interface Props extends Omit<WalletBalanceProps, 'walletAddress' | 'avax' | MockAction> {
  /** The active wallet (useActiveWallet), resolved by the caller. */
  address?: string;
  /** The address is the Privy embedded wallet: the one wallet exportWallet works for. */
  embedded?: boolean;
  onExportKey?: () => void;
}

// Real address and Fuji balance only. With no wallet yet it says so: never the mock card.
export function LiveWalletCard({ address, embedded, onExportKey, className, ...card }: Props) {
  const { data } = useBalance({ address: address as `0x${string}` | undefined, chainId: FUJI, query: { enabled: !!address } });

  if (!address) {
    return (
      <p className={`text-xs text-text-muted ${className ?? ''}`}>
        {card.lang === 'EN' ? 'This account has no wallet yet.' : 'Tài khoản này chưa có ví.'}
      </p>
    );
  }
  const avax = data ? Number(formatEther(data.value)).toFixed(4) : '…';
  return (
    <div className={className}>
      <WalletBalance {...card} walletAddress={address} avax={avax} />
      {embedded && onExportKey && (
        <button
          type="button"
          onClick={onExportKey}
          className="mt-2 px-3 py-1.5 rounded-xl bg-bg-secondary hover:bg-border-primary text-text-primary text-xs font-extrabold border border-border-primary transition-all active:scale-95 cursor-pointer"
        >
          {card.lang === 'EN' ? 'Export key' : 'Xuất khóa'}
        </button>
      )}
    </div>
  );
}

// Only mounted under PRIVY_ENABLED: Privy hooks throw without the provider.
export function PrivyWalletCard(props: Props) {
  const { exportWallet } = usePrivy();
  return <LiveWalletCard {...props} onExportKey={() => void exportWallet()} />;
}
