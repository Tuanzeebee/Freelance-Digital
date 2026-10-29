// The only wallets we sign in with (ADR-005). wagmi v2 discovers installed
// extensions through EIP-6963 and exposes each as a connector whose id is the
// wallet's rdns, so "installed" is just "a connector with that id exists".
import { discoveredWalletProvider } from './walletDiscovery';

export const SUPPORTED_WALLETS = [
  { id: 'metamask', name: 'MetaMask', rdns: 'io.metamask', installUrl: 'https://metamask.io/download/' },
  { id: 'okx', name: 'OKX Wallet', rdns: 'com.okex.wallet', installUrl: 'https://chromewebstore.google.com/detail/okx-wallet/mcohilncbfahbmgdjkbpemcciiolgcge' },
  { id: 'core', name: 'Core', rdns: 'app.core.extension', installUrl: 'https://chromewebstore.google.com/detail/core-wallet-crypto-made-e/agoakfejjabomempkjlepdflaleeobhb' },
] as const;

export type SupportedWallet = (typeof SUPPORTED_WALLETS)[number];

/** Pairs each supported wallet with its discovered connector (if installed). */
export function legacyWalletProvider(id: SupportedWallet['id'], root: Record<string, unknown> | undefined = typeof window === 'undefined' ? undefined : window as unknown as Record<string, unknown>) {
  const provider = root?.[id === 'okx' ? 'okxwallet' : id === 'core' ? 'avalanche' : 'ethereum'];
  if (!provider || typeof provider !== 'object' || !('request' in provider) || typeof provider.request !== 'function') return undefined;
  // Other extensions also expose isMetaMask. Never route OKX/Core through a generic provider.
  if (id === 'metamask' && (!('isMetaMask' in provider) || !provider.isMetaMask || ('isOkxWallet' in provider && provider.isOkxWallet) || ('isAvalanche' in provider && provider.isAvalanche))) return undefined;
  return provider;
}

export function walletProvider(id: SupportedWallet['id']) {
  return discoveredWalletProvider(id) || legacyWalletProvider(id);
}
export function installedWalletProviders() { return SUPPORTED_WALLETS.map(w=>walletProvider(w.id)); }

export function pickWallets<C extends { id: string }>(connectors: readonly C[]) {
  return SUPPORTED_WALLETS.map((w) => ({ wallet: w, connector:
    connectors.find((c) => c.id === w.rdns) ??
    (walletProvider(w.id) ? connectors.find(c => c.id === `prova-${w.id}`) : undefined),
  }));
}

/*
 * Browsers inject a newly installed extension only into pages loaded after the install, so a tab
 * opened before it never sees the wallet. The install guide reloads the page with one of these
 * parameters, which brings the user back to the same chooser for that wallet (ADR-029):
 * `?wallet=<id>` the sign-in modal, `?linkWallet=<id>` the profile wallet tab.
 */
export const LOGIN_WALLET_PARAM = 'wallet';
export const LINK_WALLET_PARAM = 'linkWallet';
type WalletParam = typeof LOGIN_WALLET_PARAM | typeof LINK_WALLET_PARAM;

/** The supported wallet the URL asks for, if any. */
export function walletFromUrl(param: WalletParam): SupportedWallet | undefined {
  if (typeof window === 'undefined') return undefined;
  const id = new URLSearchParams(window.location.search).get(param);
  return SUPPORTED_WALLETS.find(w => w.id === id);
}

/** This page with the parameter set: navigating to it is the reload that comes back. */
export function urlWithWallet(param: WalletParam, wallet: SupportedWallet): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.searchParams.set(param, wallet.id);
  return url.toString();
}

/** Consumes the request once read, so a later reload is not sent back to the chooser. */
export function dropWalletParam(param: WalletParam): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has(param)) return;
  url.searchParams.delete(param);
  window.history.replaceState(window.history.state, '', url.toString());
}
