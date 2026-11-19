'use client';
// Privy + wagmi, loaded by ClientLayout only when sign-in, a session or a workspace screen needs them
// (ADR-056): the landing and the public pages never download the SDKs. The query client stays in the
// root Providers, above this.
import { PrivyProvider, type PrivyClientConfig } from '@privy-io/react-auth';
import React, { type ReactNode } from 'react';
import { WagmiProvider } from 'wagmi';
import { avalancheFuji } from 'wagmi/chains';

import { PRIVY_APP_ID, PRIVY_ENABLED } from '@/lib/privy';
import { wagmiConfig } from '@/lib/wagmi';

// Lives in this chunk too, so the Privy hooks it uses stay out of the landing bundle.
export { default as PrivyLoginGate } from './PrivyLoginGate';

const privyConfig: PrivyClientConfig = {
  loginMethods: ['email', 'google', 'github'],
  // No embeddedWallets.createOnLogin: it only runs for Privy's modal, and login
  // here is headless. useEmbeddedWallet creates the wallet instead.
  defaultChain: avalancheFuji,
  supportedChains: [avalancheFuji],
};

export default function WalletProviders({ children }: { children: ReactNode }) {
  const app = <WagmiProvider config={wagmiConfig}>{children}</WagmiProvider>;
  if (!PRIVY_ENABLED) return app;
  return (
    <PrivyProvider appId={PRIVY_APP_ID} config={privyConfig}>
      {app}
    </PrivyProvider>
  );
}
