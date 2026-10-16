'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PrivyProvider, type PrivyClientConfig } from '@privy-io/react-auth';
import { useState, type ReactNode } from 'react';
import { WagmiProvider } from 'wagmi';
import { avalancheFuji } from 'wagmi/chains';

import { ApiError } from '@/lib/api';
import { PRIVY_APP_ID, PRIVY_ENABLED } from '@/lib/privy';
import { wagmiConfig } from '@/lib/wagmi';

const privyConfig: PrivyClientConfig = {
  loginMethods: ['email', 'google', 'github'],
  embeddedWallets: { ethereum: { createOnLogin: 'users-without-wallets' } },
  defaultChain: avalancheFuji,
  supportedChains: [avalancheFuji],
};

export default function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // 4xx are answers, not outages: don't hammer the API with retries.
            retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );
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
