"use client";

import React from 'react';
import { formatEther } from 'viem';
import { useBalance } from 'wagmi';
import { usePrivy } from '@privy-io/react-auth';

import { legacyProfile, useSession } from '@/lib/session';
import { useEmbeddedWallet } from '@/lib/useEmbeddedWallet';
import WalletBalance, { type WalletBalanceProps } from './WalletBalance';

const FUJI = 43113;

// No deposit, withdraw or transfer on a live card: only mock state backs them.
type MockAction = 'onDepositClick' | 'onWithdrawClick' | 'onTransferClick';

interface Props extends Omit<WalletBalanceProps, 'walletAddress' | 'avax' | MockAction> {
  embeddedAddress?: string;
  /** Present only for a Privy embedded wallet: the one wallet exportWallet works for. */
  onExportKey?: () => void;
}

// Real address and Fuji balance only. With no wallet yet it says so: never the mock card.
export function LiveWalletCard({ embeddedAddress, onExportKey, className, ...card }: Props) {
  const session = useSession();
  const address = (embeddedAddress ?? (session ? legacyProfile(session).walletAddress : undefined)) as `0x${string}` | undefined;
  const { data } = useBalance({ address, chainId: FUJI, query: { enabled: !!address } });

  if (!address) {
    return (
      <p className={`text-xs text-text-muted ${className ?? ''}`}>
        {card.lang === 'EN' ? 'This account has no embedded wallet yet.' : 'Tài khoản này chưa có ví nhúng.'}
      </p>
    );
  }
  const avax = data ? Number(formatEther(data.value)).toFixed(4) : '…';
  return (
    <div className={className}>
      <WalletBalance {...card} walletAddress={address} avax={avax} />
      {onExportKey && (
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
  const { address } = useEmbeddedWallet();
  const { exportWallet } = usePrivy();
  return <LiveWalletCard {...props} embeddedAddress={address} onExportKey={address ? () => void exportWallet() : undefined} />;
}
