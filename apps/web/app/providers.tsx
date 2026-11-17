'use client';

import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PrivyProvider, type PrivyClientConfig } from '@privy-io/react-auth';
import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { WagmiProvider } from 'wagmi';
import { avalancheFuji } from 'wagmi/chains';

import { ApiError } from '@/lib/api';
import { announceProjectLimit } from '@/lib/billing';
import { PRIVY_APP_ID, PRIVY_ENABLED } from '@/lib/privy';
import { useSession } from '@/lib/session';
import { wagmiConfig } from '@/lib/wagmi';

const privyConfig: PrivyClientConfig = {
  loginMethods: ['email', 'google', 'github'],
  // No embeddedWallets.createOnLogin: it only runs for Privy's modal, and login
  // here is headless. useEmbeddedWallet creates the wallet instead.
  defaultChain: avalancheFuji,
  supportedChains: [avalancheFuji],
};

export default function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        // A post refused by the plan limit opens one dialog, whichever screen posted (ADR-048 D12).
        mutationCache: new MutationCache({ onError: announceProjectLimit }),
        defaultOptions: {
          queries: {
            // 4xx are answers, not outages: don't hammer the API with retries.
            retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );
  // The cache holds what one account was allowed to read (a confidential job in full, /me/jobs, access logs), and
  // logout is SPA navigation, so it would outlive the account in this tab. Clear it whenever the signed-in account
  // changes: login, logout, session expiry and account switch. Not on the first render, and not when the same account
  // gets a new session object (role switch, token refresh).
  const accountId = useSession()?.accountId;
  const lastAccount = useRef(accountId);
  useEffect(() => {
    if (lastAccount.current === accountId) return;
    lastAccount.current = accountId;
    queryClient.clear();
  }, [accountId, queryClient]);
  const app = (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
  if (!PRIVY_ENABLED) return app;
  return (
    <PrivyProvider appId={PRIVY_APP_ID} config={privyConfig}>
      {app}
    </PrivyProvider>
  );
}
