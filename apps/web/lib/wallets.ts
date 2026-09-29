// The only wallets we sign in with (ADR-005). wagmi v2 discovers installed
// extensions through EIP-6963 and exposes each as a connector whose id is the
// wallet's rdns, so "installed" is just "a connector with that id exists".
export const SUPPORTED_WALLETS = [
  { id: 'metamask', name: 'MetaMask', rdns: 'io.metamask', installUrl: 'https://metamask.io/download/' },
  { id: 'okx', name: 'OKX Wallet', rdns: 'com.okex.wallet', installUrl: 'https://www.okx.com/web3' },
  { id: 'core', name: 'Core', rdns: 'app.core.extension', installUrl: 'https://core.app/' },
] as const;

export type SupportedWallet = (typeof SUPPORTED_WALLETS)[number];

/** Pairs each supported wallet with its discovered connector (if installed). */
export function pickWallets<C extends { id: string }>(connectors: readonly C[]) {
  return SUPPORTED_WALLETS.map((w) => ({ wallet: w, connector: connectors.find((c) => c.id === w.rdns) }));
}
