'use client';

import React from 'react';
import { usePrivy } from '@privy-io/react-auth';

import { useEmbeddedWallet } from '@/lib/useEmbeddedWallet';
import { LiveWalletCard } from './LiveWalletCard';

interface Props {
  lang: 'VN' | 'EN';
  onLogout: () => void;
}

// Banned or suspended accounts (ADR-010 §3.6): no Prova session, so nothing here
// may call the Prova API. Only mounted under PRIVY_ENABLED (Privy hooks).
export default function WalletOnlyView({ lang, onLogout }: Props) {
  const tr = (a: string, b: string) => (lang === 'VN' ? a : b);
  const { address } = useEmbeddedWallet();
  const { exportWallet, logout } = usePrivy();

  return (
    <div className="mt-5 space-y-4">
      <p role="status" className="text-sm text-text-muted">
        {tr(
          'Tài khoản đang bị hạn chế. Bạn vẫn xem được ví và có thể export key để chuyển tài sản đi.',
          'This account is restricted. You can still view your wallet and export the key to move your assets out.',
        )}
      </p>
      {address ? (
        <LiveWalletCard lang={lang} variant="card" embeddedAddress={address} onExportKey={() => void exportWallet()} />
      ) : (
        <p className="text-xs text-text-muted">{tr('Tài khoản này chưa có ví nhúng.', 'This account has no embedded wallet yet.')}</p>
      )}
      <button
        type="button"
        onClick={async () => {
          await logout().catch(() => {}); // Privy unreachable: still leave this view
          onLogout();
        }}
        className="w-full py-3 rounded-xl border border-border-primary bg-bg-secondary hover:border-blue-600 text-sm font-extrabold text-text-primary cursor-pointer"
      >
        {tr('Đăng xuất', 'Sign out')}
      </button>
    </div>
  );
}
