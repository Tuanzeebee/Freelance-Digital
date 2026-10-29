import type { SupportedWallet } from './wallets';

export type WalletBrand = SupportedWallet['id'];
/** What a linked wallet is shown as: an extension brand, or Privy's embedded wallet (set by the server only). */
export type WalletKind = WalletBrand | 'embedded';
export const WALLET_BRANDS_CHANGED = 'prova:wallet-brands-changed';

const storageKey = (accountId: string) => `prova_wallet_brands:${accountId}`;
const validAddress = (address: string) => /^0x[0-9a-f]{40}$/i.test(address);
const isBrand = (value: unknown): value is WalletBrand => value === 'metamask' || value === 'okx' || value === 'core';

/** Only dedicated connectors identify a brand; generic injected providers do not. */
export function walletBrandForConnector(id: string): WalletBrand | undefined {
  switch (id) {
    case 'io.metamask': case 'prova-metamask': return 'metamask';
    case 'com.okex.wallet': case 'com.okx.wallet': case 'prova-okx': return 'okx';
    case 'app.core.extension': case 'prova-core': return 'core';
    default: return undefined;
  }
}

/** Display metadata observed on this browser, isolated from other signed-in accounts. */
export function readWalletBrands(accountId: string): Record<string, WalletBrand> {
  if (!accountId || typeof window === 'undefined') return {};
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey(accountId)) || '{}');
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
    return Object.fromEntries(Object.entries(stored)
      .filter(([address, brand]) => validAddress(address) && isBrand(brand))
      .map(([address, brand]) => [address.toLowerCase(), brand])) as Record<string, WalletBrand>;
  } catch {
    return {};
  }
}

/** Call only after a server-authenticated login, or for a linked active connection. */
export function rememberWalletBrand(accountId: string, address: string, brand: WalletBrand): void {
  if (!accountId || typeof window === 'undefined' || !validAddress(address) || !isBrand(brand)) return;
  const lowerAddress = address.toLowerCase();
  const current = readWalletBrands(accountId);
  if (current[lowerAddress] === brand) return;
  try {
    localStorage.setItem(storageKey(accountId), JSON.stringify({ ...current, [lowerAddress]: brand }));
    window.dispatchEvent(new CustomEvent(WALLET_BRANDS_CHANGED, { detail: { accountId } }));
  } catch {
    // Storage can be blocked; this metadata must never prevent signing in.
  }
}
