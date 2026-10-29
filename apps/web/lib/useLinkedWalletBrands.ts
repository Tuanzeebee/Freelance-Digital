'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useAccount, useConnections } from 'wagmi';
import { loadMe, setWalletType, type LinkedWalletInfo } from './session';
import { readWalletBrands, rememberWalletBrand, WALLET_BRANDS_CHANGED, walletBrandForConnector, type WalletBrand, type WalletKind } from './walletBrand';

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(WALLET_BRANDS_CHANGED, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(WALLET_BRANDS_CHANGED, listener);
  };
}

const NO_INFO: Record<string, LinkedWalletInfo> = {};
/** `${walletId}:${brand}` already sent this page load, so a failing PATCH is not retried on every render. */
const sent = new Set<string>();

/**
 * Brand is display metadata, matched only to wallets actually linked to this account (ADR-028).
 * Order: the server's embedded type, a live connection, the stored server type, then this
 * browser's memory. A brand the server lacks or has stale is sent to it, so every device shows it.
 */
export function useLinkedWalletBrands(accountId: string, addresses: readonly string[], stored: Record<string, LinkedWalletInfo> = NO_INFO) {
  const connections = useConnections();
  const activeConnector = useAccount().connector;
  const snapshot = useSyncExternalStore(subscribe, () => JSON.stringify(readWalletBrands(accountId)), () => '{}');
  const remembered = JSON.parse(snapshot) as Record<string, WalletBrand>;
  const result: Record<string, WalletKind> = {};
  const updates: Record<string, WalletBrand> = {};
  for (const address of addresses) {
    const key = address.toLowerCase();
    const server = stored[key];
    if (server?.type === 'embedded') {
      result[key] = 'embedded';
      continue;
    }
    const matching = connections.filter(c => walletBrandForConnector(c.connector.id) && c.accounts.some(a => a.toLowerCase() === key));
    const connection = matching.find(c => c.connector.id === activeConnector?.id)
      ?? matching.find(c => walletBrandForConnector(c.connector.id) === (server?.type ?? remembered[key])) ?? matching[0];
    const live = connection ? walletBrandForConnector(connection.connector.id) : undefined;
    const brand = live ?? server?.type ?? remembered[key];
    if (brand) result[key] = brand;
    // Browser memory only fills a gap; it never overrides what another device stored.
    const observed = live ?? (server?.type ? undefined : remembered[key]);
    if (server && observed && observed !== server.type) updates[server.id] = observed;
  }

  const brandsSnapshot = JSON.stringify(result);
  useEffect(() => {
    if (!accountId) return;
    const brands = JSON.parse(brandsSnapshot) as Record<string, WalletKind>;
    for (const [address, brand] of Object.entries(brands)) if (brand !== 'embedded') rememberWalletBrand(accountId, address, brand);
  }, [accountId, brandsSnapshot]);

  const updatesSnapshot = JSON.stringify(updates);
  useEffect(() => {
    const pending = Object.entries(JSON.parse(updatesSnapshot) as Record<string, WalletBrand>)
      .filter(([id, brand]) => !sent.has(`${id}:${brand}`));
    if (!accountId || !pending.length) return;
    for (const [id, brand] of pending) sent.add(`${id}:${brand}`);
    // Display metadata: a failed sync keeps the local icon and is retried on the next page load.
    void Promise.allSettled(pending.map(([id, brand]) => setWalletType(id, brand)))
      .then(results => results.some(r => r.status === 'fulfilled') ? loadMe() : undefined)
      .catch(() => {});
  }, [accountId, updatesSnapshot]);
  return result;
}
