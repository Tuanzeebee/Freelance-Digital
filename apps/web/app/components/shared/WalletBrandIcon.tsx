import React from 'react';
import { KeyRound, Wallet } from 'lucide-react';
import { CoreWalletLogo, MetaMaskLogo, OkxLogo } from './WalletLogos';
import type { WalletKind } from '../../../lib/walletBrand';

export const walletBrandNames: Record<WalletKind, string> = { metamask: 'MetaMask', okx: 'OKX Wallet', core: 'Core', embedded: 'Privy Embedded' };

function EmbeddedWalletLogo({ className }: { className?: string }) {
  return <KeyRound className={`${className} text-purple-600 dark:text-purple-400`} />;
}

export default function WalletBrandIcon({ brand, className = 'w-5 h-5' }: { brand?: WalletKind; className?: string }) {
  const Icon = brand === 'metamask' ? MetaMaskLogo : brand === 'okx' ? OkxLogo : brand === 'core' ? CoreWalletLogo : brand === 'embedded' ? EmbeddedWalletLogo : Wallet;
  return <span role="img" aria-label={brand ? walletBrandNames[brand] : 'Web3 wallet'} className="inline-flex shrink-0 items-center justify-center"><Icon className={className} /></span>;
}
