import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLinkedWalletBrands } from './useLinkedWalletBrands';
import { readWalletBrands, rememberWalletBrand } from './walletBrand';
import { loadMe, setWalletType } from './session';

vi.mock('./session', () => ({ setWalletType: vi.fn(async () => {}), loadMe: vi.fn(async () => ({})) }));

const state = vi.hoisted(() => ({ connections: [] as { accounts: string[]; connector: { id: string } }[], active: undefined as { id: string } | undefined }));
vi.mock('wagmi', () => ({ useConnections: () => state.connections, useAccount: () => ({ connector: state.active }) }));
const address = '0x1234567890123456789012345678901234567890';
const other = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd';
beforeEach(() => { localStorage.clear(); state.connections = []; state.active = undefined; vi.clearAllMocks(); });
afterEach(cleanup);

describe('linked wallet brand display', () => {
  it('matches connected wallets to linked addresses and retains their brand after reload', () => {
    state.connections = [{ connector: { id: 'com.okex.wallet' }, accounts: [other] }, { connector: { id: 'app.core.extension' }, accounts: [address] }];
    const linked = [address];
    const first = renderHook(() => useLinkedWalletBrands('me', linked));
    expect(first.result.current).toEqual({ [address]: 'core' });
    expect(readWalletBrands('me')).toEqual({ [address]: 'core' });
    first.unmount();
    state.connections = [];
    const reloaded = renderHook(() => useLinkedWalletBrands('me', linked));
    expect(reloaded.result.current).toEqual({ [address]: 'core' });
  });

  it('keeps another account and unlinked addresses out of the displayed brands', () => {
    rememberWalletBrand('first', address, 'metamask');
    rememberWalletBrand('second', other, 'okx');
    const { result, rerender } = renderHook(({ account, addresses }) => useLinkedWalletBrands(account, addresses), { initialProps: { account: 'first', addresses: [address] } });
    expect(result.current).toEqual({ [address]: 'metamask' });
    rerender({ account: 'second', addresses: [address] });
    expect(result.current).toEqual({});
    rerender({ account: 'second', addresses: [other] });
    expect(result.current).toEqual({ [other]: 'okx' });
  });

  it('prefers the active provider when the same address is available in more than one wallet', () => {
    rememberWalletBrand('me', address, 'metamask');
    state.connections = [{ connector: { id: 'io.metamask' }, accounts: [address] }, { connector: { id: 'com.okex.wallet' }, accounts: [address] }];
    state.active = { id: 'com.okex.wallet' };
    const { result } = renderHook(() => useLinkedWalletBrands('me', [address]));
    expect(result.current).toEqual({ [address]: 'okx' });
    expect(readWalletBrands('me')).toEqual({ [address]: 'okx' });
  });

  it('keeps an unidentified connector generic', () => {
    state.connections = [{ connector: { id: 'injected' }, accounts: [address] }];
    const { result } = renderHook(() => useLinkedWalletBrands('me', [address]));
    expect(result.current).toEqual({});
  });
});

describe('linked wallet brands stored on the server (ADR-028)', () => {
  it('shows the stored type on a new device, embedded included, without writing anything back', () => {
    const { result } = renderHook(() => useLinkedWalletBrands('me', [address, other], { [address]: { id: 'w1', type: 'okx' }, [other]: { id: 'w2', type: 'embedded' } }));
    expect(result.current).toEqual({ [address]: 'okx', [other]: 'embedded' });
    expect(readWalletBrands('me')).toEqual({ [address]: 'okx' });
    expect(setWalletType).not.toHaveBeenCalled();
  });

  it('sends a live connection that differs from the stored type, then reloads the session', async () => {
    state.connections = [{ connector: { id: 'app.core.extension' }, accounts: [address] }];
    const { result } = renderHook(() => useLinkedWalletBrands('me', [address], { [address]: { id: 'w-live', type: 'metamask' } }));
    expect(result.current).toEqual({ [address]: 'core' });
    await waitFor(() => expect(loadMe).toHaveBeenCalledTimes(1));
    expect(setWalletType).toHaveBeenCalledWith('w-live', 'core');
  });

  it('backfills a wallet the server has no type for from this browser, but never overrides a stored type', async () => {
    rememberWalletBrand('me', address, 'okx');
    rememberWalletBrand('me', other, 'okx');
    const { result } = renderHook(() => useLinkedWalletBrands('me', [address, other], { [address]: { id: 'w-gap' }, [other]: { id: 'w-set', type: 'core' } }));
    expect(result.current).toEqual({ [address]: 'okx', [other]: 'core' });
    await waitFor(() => expect(setWalletType).toHaveBeenCalledTimes(1));
    expect(setWalletType).toHaveBeenCalledWith('w-gap', 'okx');
  });

  it('never changes an embedded wallet and sends one brand only once per page load', async () => {
    state.connections = [{ connector: { id: 'io.metamask' }, accounts: [address, other] }];
    const stored = { [address]: { id: 'w-once' }, [other]: { id: 'w-emb', type: 'embedded' as const } };
    const { result, rerender } = renderHook(() => useLinkedWalletBrands('me', [address, other], stored));
    expect(result.current).toEqual({ [address]: 'metamask', [other]: 'embedded' });
    await waitFor(() => expect(setWalletType).toHaveBeenCalledTimes(1));
    rerender();
    renderHook(() => useLinkedWalletBrands('me', [address], stored));
    await Promise.resolve();
    expect(setWalletType).toHaveBeenCalledTimes(1);
    expect(setWalletType).toHaveBeenCalledWith('w-once', 'metamask');
  });

  it('keeps the icon when the sync fails', async () => {
    vi.mocked(setWalletType).mockRejectedValueOnce(new Error('offline'));
    rememberWalletBrand('me', address, 'core');
    const { result } = renderHook(() => useLinkedWalletBrands('me', [address], { [address]: { id: 'w-fail' } }));
    await waitFor(() => expect(setWalletType).toHaveBeenCalledTimes(1));
    expect(result.current).toEqual({ [address]: 'core' });
    expect(loadMe).not.toHaveBeenCalled();
  });
});
