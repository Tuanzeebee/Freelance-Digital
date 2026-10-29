import { useCreateWallet, usePrivy, useWallets, type LinkedAccountWithMetadata } from '@privy-io/react-auth';
import { useEffect } from 'react';
import { connect, getAccount, switchAccount } from 'wagmi/actions';

import { syncLinkedMethods } from './privyLinkSync';
import { PRIVY_CONNECTOR_ID, setPrivyProvider } from './privyWallet';
import { useSession } from './session';
import { CHAIN, wagmiConfig } from './wagmi';

// Addresses already attempted this page load, shared by every hook instance.
const attempted = new Set<string>();
// Privy users a wallet was already requested for this page load.
const creating = new Set<string>();

const isEmbeddedEth = (a: LinkedAccountWithMetadata) =>
  a.type === 'wallet' && a.chainType === 'ethereum' && (a.walletClientType === 'privy' || a.walletClientType === 'privy-v2');

// wagmi reconnects on page load, before Privy has a provider, so it lands on the
// extension used last (another account's MetaMask, say). Make the embedded wallet current.
async function makeEmbeddedCurrent(address: string) {
  if (getAccount(wagmiConfig).address?.toLowerCase() === address) return;
  const connector = wagmiConfig.connectors.find((c) => c.id === PRIVY_CONNECTOR_ID);
  if (!connector) return;
  try {
    await connect(wagmiConfig, { connector, chainId: CHAIN.id });
  } catch (e) {
    // Connected earlier but not the current connection: make it current.
    if ((e as Error).name !== 'ConnectorAlreadyConnectedError') throw e;
    await switchAccount(wagmiConfig, { connector });
  }
}

/** Privy-only: call under PRIVY_ENABLED. Creates the embedded wallet, feeds wagmi and links it to the Prova account once. */
export function useEmbeddedWallet(): { address?: `0x${string}`; ready: boolean } {
  const { wallets, ready } = useWallets();
  const { user } = usePrivy();
  const { createWallet } = useCreateWallet();
  const session = useSession();
  const wallet = wallets.find((w) => w.walletClientType === 'privy');
  const address = wallet?.address as `0x${string}` | undefined;

  // createOnLogin only runs for Privy's own modal, never for the headless login
  // (usePrivyLogin), so the wallet is created here. Only with a Prova session:
  // not mid-TOTP, nor for a failed or restricted login.
  const userId = session && user && !user.linkedAccounts.some(isEmbeddedEth) ? user.id : undefined;
  useEffect(() => {
    if (!userId || creating.has(userId)) return;
    creating.add(userId);
    // The new wallet then shows up in useWallets and is linked below.
    createWallet().catch((e) => console.warn('Privy wallet creation failed', e instanceof Error ? e.name : 'unexpected error'));
  }, [userId, createWallet]);

  // Only when the session acts with the embedded wallet: a primary external wallet stays the user's choice.
  const sessionWallet = session?.wallet?.toLowerCase();
  useEffect(() => {
    if (!wallet) {
      setPrivyProvider(undefined);
      return;
    }
    let live = true;
    wallet
      .getEthereumProvider()
      .then(async (p) => {
        if (!live) return;
        setPrivyProvider(p, wallet.address);
        if (sessionWallet === wallet.address.toLowerCase()) await makeEmbeddedCurrent(sessionWallet);
      })
      .catch(() => {}); // wagmi just stays without the embedded wallet
    return () => {
      live = false;
    };
  }, [wallet, sessionWallet]);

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
