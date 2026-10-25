import { useEffect, useState } from 'react';

type WalletId = 'metamask' | 'okx' | 'core';
type Provider = { request: (...args: never[]) => unknown };
const announced = new Map<WalletId, Provider>();
const ids: Record<string, WalletId> = { 'io.metamask': 'metamask', 'com.okex.wallet': 'okx', 'com.okx.wallet': 'okx', 'app.core.extension': 'core' };
export function discoveredWalletProvider(id: WalletId) { return announced.get(id); }

function acceptProvider(event: Event) {
  const detail = (event as CustomEvent<{info?:{rdns?:string};provider?:Provider}>).detail;
  const id = detail?.info?.rdns && ids[detail.info.rdns];
  if (id && detail.provider && typeof detail.provider.request === 'function') announced.set(id, detail.provider);
}

/** Listen before requesting announcements; poll globals as some extensions inject without events. */
export function watchWalletProviders(onChange: () => void, probe: () => readonly unknown[]) {
  let previous: readonly unknown[] = [];
  const check = () => {
    const next = probe();
    if (next.length !== previous.length || next.some((value,i)=>value!==previous[i])) {
      previous = next; onChange();
    }
  };
  const announce = (event: Event) => { acceptProvider(event); check(); };
  const refresh = () => {
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    check();
  };
  const visible = () => { if (document.visibilityState === 'visible') refresh(); };
  window.addEventListener('eip6963:announceProvider', announce);
  window.addEventListener('ethereum#initialized', refresh);
  window.addEventListener('focus', refresh);
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', visible);
  const timer = window.setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 1000);
  refresh();
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('eip6963:announceProvider', announce);
    window.removeEventListener('ethereum#initialized', refresh);
    window.removeEventListener('focus', refresh);
    window.removeEventListener('pageshow', refresh);
    document.removeEventListener('visibilitychange', visible);
  };
}

export function useWalletDiscovery(probe: () => readonly unknown[]) {
  const [, setRevision] = useState(0);
  useEffect(() => watchWalletProviders(() => setRevision(n=>n+1), probe), [probe]);
}
