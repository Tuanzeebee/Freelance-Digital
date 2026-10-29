import { afterEach, describe, expect, it, vi } from 'vitest';
import { readWalletBrands, rememberWalletBrand, walletBrandForConnector, WALLET_BRANDS_CHANGED, type WalletBrand } from './walletBrand';

const address = '0xABC0000000000000000000000000000000000001';
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

describe('observed wallet brands', () => {
  it('recognizes dedicated connectors without guessing generic or similarly named connectors', () => {
    expect(walletBrandForConnector('io.metamask')).toBe('metamask');
    expect(walletBrandForConnector('prova-okx')).toBe('okx');
    expect(walletBrandForConnector('com.okx.wallet')).toBe('okx');
    expect(walletBrandForConnector('app.core.extension')).toBe('core');
    expect(walletBrandForConnector('injected')).toBeUndefined();
    expect(walletBrandForConnector('not-io.metamask')).toBeUndefined();
  });
  it('persists normalized addresses separately for each account and broadcasts only changes', () => {
    const listener = vi.fn();
    window.addEventListener(WALLET_BRANDS_CHANGED, listener);
    try {
      rememberWalletBrand('first', address, 'okx');
      rememberWalletBrand('first', address.toLowerCase(), 'okx');
      expect(listener).toHaveBeenCalledTimes(1);
      expect(readWalletBrands('first')).toEqual({ [address.toLowerCase()]: 'okx' });
      expect(readWalletBrands('second')).toEqual({});
      rememberWalletBrand('second', address, 'core');
      expect(readWalletBrands('first')[address.toLowerCase()]).toBe('okx');
      expect(readWalletBrands('second')[address.toLowerCase()]).toBe('core');
    } finally {
      window.removeEventListener(WALLET_BRANDS_CHANGED, listener);
    }
  });
  it('ignores malformed cache data, unsupported brands and invalid addresses', () => {
    rememberWalletBrand('first', address, 'fake' as WalletBrand);
    rememberWalletBrand('first', '0x123', 'metamask');
    expect(readWalletBrands('first')).toEqual({});
    localStorage.setItem('prova_wallet_brands:first', JSON.stringify({ [address]: 'metamask', bad: 'core', ['0x' + 'a'.repeat(40)]: 'fake' }));
    expect(readWalletBrands('first')).toEqual({ [address.toLowerCase()]: 'metamask' });
    localStorage.setItem('prova_wallet_brands:first', 'not JSON');
    expect(readWalletBrands('first')).toEqual({});
  });
  it('does not fail authentication when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(() => rememberWalletBrand('first', address, 'metamask')).not.toThrow();
    expect(readWalletBrands('first')).toEqual({});
  });
});
