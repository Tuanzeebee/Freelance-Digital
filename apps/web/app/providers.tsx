'use client';

import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, { useEffect, useRef, useState, type ReactNode } from 'react';

import { ApiError } from '@/lib/api';
import { announceProjectLimit } from '@/lib/billing';
import { useSession } from '@/lib/session';

// Privy + wagmi are not here: ClientLayout loads them when needed (WalletProviders, ADR-056),
// so the landing and the public pages don't download them.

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
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
