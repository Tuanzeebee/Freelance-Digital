import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
beforeEach(()=>{vi.useFakeTimers();vi.resetModules();});
afterEach(()=>vi.useRealTimers());
describe('wallet providers installed after the page opened',()=>{
 it('detects providers that arrive without events and stops polling after unsubscribe',async()=>{
  const {watchWalletProviders}=await import('./walletDiscovery');
  let provider:object|undefined;const changed=vi.fn();
  const stop=watchWalletProviders(changed,()=>[provider]);changed.mockClear();
  provider={request:vi.fn()};vi.advanceTimersByTime(1000);
  expect(changed).toHaveBeenCalledTimes(1);vi.advanceTimersByTime(1000);expect(changed).toHaveBeenCalledTimes(1);
  stop();provider={};vi.advanceTimersByTime(2000);expect(changed).toHaveBeenCalledTimes(1);
 });
 it('captures a late EIP-6963 provider even when wagmi has no new connector yet',async()=>{
  const {watchWalletProviders,discoveredWalletProvider}=await import('./walletDiscovery');
  const changed=vi.fn();const stop=watchWalletProviders(changed,()=>[discoveredWalletProvider('okx')]);
  const provider={request:vi.fn()};window.dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:{info:{rdns:'com.okx.wallet'},provider}}));
  expect(discoveredWalletProvider('okx')).toBe(provider);expect(discoveredWalletProvider('core')).toBeUndefined();stop();
 });
});
