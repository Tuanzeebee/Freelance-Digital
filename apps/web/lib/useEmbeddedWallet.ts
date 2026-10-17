import { useIdentityToken, useWallets } from '@privy-io/react-auth';
import { useEffect } from 'react';

import { ApiError } from './api';
import { privyLogout } from './privy';
import { setPrivyProvider } from './privyWallet';
import { privySync, useSession } from './session';

// Addresses already attempted this page load, shared by every hook instance.
const attempted = new Set<string>();

/** Privy-only: call under PRIVY_ENABLED. Feeds wagmi and links the wallet to the Prova account once. */
export function useEmbeddedWallet(): { address?: `0x${string}`; ready: boolean } {
  const { wallets, ready } = useWallets();
  const { identityToken } = useIdentityToken();
  const session = useSession();
  const wallet = wallets.find((w) => w.walletClientType === 'privy');
  const address = wallet?.address as `0x${string}` | undefined;

  useEffect(() => {
    if (!wallet) {
      setPrivyProvider(undefined);
      return;
    }
    let live = true;
    wallet
      .getEthereumProvider()
      .then((p) => live && setPrivyProvider(p))
      .catch(() => {}); // wagmi just stays without the embedded wallet
    return () => {
      live = false;
    };
  }, [wallet]);

  const known = !!address && !!session?.wallets.includes(address.toLowerCase());
  useEffect(() => {
    if (!address || !session || known || !identityToken) return;
    const key = address.toLowerCase();
    if (attempted.has(key)) return;
    attempted.add(key);
    privySync(identityToken).catch((err) => {
      if (err instanceof ApiError && err.status === 403 && err.code === 'PRIVY_IDENTITY_MISMATCH') void privyLogout();
    });
  }, [address, session, known, identityToken]);

  return { address, ready };
}
