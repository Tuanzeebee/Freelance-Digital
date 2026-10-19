import { useWallets } from '@privy-io/react-auth';
import { useEffect } from 'react';

import { syncLinkedMethods } from './privyLinkSync';
import { setPrivyProvider } from './privyWallet';
import { useSession } from './session';

// Addresses already attempted this page load, shared by every hook instance.
const attempted = new Set<string>();

/** Privy-only: call under PRIVY_ENABLED. Feeds wagmi and links the wallet to the Prova account once. */
export function useEmbeddedWallet(): { address?: `0x${string}`; ready: boolean } {
  const { wallets, ready } = useWallets();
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
      .then((p) => live && setPrivyProvider(p, wallet.address))
      .catch(() => {}); // wagmi just stays without the embedded wallet
    return () => {
      live = false;
    };
  }, [wallet]);

  const known = !!address && !!session?.wallets.includes(address.toLowerCase());
  useEffect(() => {
    if (!address || !session || known) return;
    const key = address.toLowerCase();
    if (attempted.has(key)) return;
    attempted.add(key);
    // A freshly fetched identity token: the hook's cached one can predate this
    // wallet. A mismatched Privy user is logged out inside.
    syncLinkedMethods().catch(() => {});
  }, [address, session, known]);

  return { address, ready };
}
