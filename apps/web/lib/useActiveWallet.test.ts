import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Session } from './session';
import { useActiveWallet } from './useActiveWallet';

const state = vi.hoisted(() => ({ session: null as Session | null, embedded: undefined as string | undefined }));

vi.mock('./privy', () => ({ PRIVY_ENABLED: true }));
vi.mock('./useEmbeddedWallet', () => ({ useEmbeddedWallet: () => ({ address: state.embedded, ready: true }) }));
vi.mock('./session', () => ({ useSession: () => state.session }));

const EMBEDDED = '0xEeEe000000000000000000000000000000000001';
const METAMASK = '0xaaaa000000000000000000000000000000000002';
const session = (wallet: string | undefined, wallets: string[]): Session => ({
  accountId: 'acc-1', email: '', displayName: 'Ann', roles: [], wallet, wallets, createdAt: 0,
});

describe('useActiveWallet', () => {
  beforeEach(() => {
    state.session = null;
    state.embedded = undefined;
  });

  it('is empty with no session and no embedded wallet', () => {
    expect(renderHook(() => useActiveWallet()).result.current).toEqual({});
  });

  it('uses the primary wallet the access token carries', () => {
    state.embedded = EMBEDDED;
    state.session = session(METAMASK, [METAMASK, EMBEDDED.toLowerCase()]);
    expect(renderHook(() => useActiveWallet()).result.current).toEqual({ address: METAMASK, kind: 'linked' });
  });

  it('marks the primary wallet as embedded when it is the Privy wallet', () => {
    state.embedded = EMBEDDED;
    state.session = session(EMBEDDED.toLowerCase(), [EMBEDDED.toLowerCase()]);
    expect(renderHook(() => useActiveWallet()).result.current).toEqual({ address: EMBEDDED.toLowerCase(), kind: 'embedded' });
  });

  it('falls back to the embedded wallet before the token carries a wallet (and in wallet-only mode)', () => {
    state.embedded = EMBEDDED;
    state.session = session(undefined, []);
    expect(renderHook(() => useActiveWallet()).result.current.kind).toBe('embedded');
    state.session = null;
    expect(renderHook(() => useActiveWallet()).result.current).toEqual({ address: EMBEDDED.toLowerCase(), kind: 'embedded' });
  });

  it('falls back to any linked wallet', () => {
    state.session = session(undefined, [METAMASK]);
    expect(renderHook(() => useActiveWallet()).result.current).toEqual({ address: METAMASK, kind: 'linked' });
  });
});
