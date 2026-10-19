import React, { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import Providers from './providers';

const m = vi.hoisted(() => ({ session: null as { accountId: string; roles: string[] } | null }));
vi.mock('@/lib/session', () => ({ useSession: () => m.session }));
vi.mock('@/lib/privy', () => ({ PRIVY_APP_ID: '', PRIVY_ENABLED: false }));

const KEY = ['job', 'j1'];
const account = (accountId: string, roles = ['FREELANCER']) => ({ accountId, roles });

const seen: { client: QueryClient | null } = { client: null };
/** Puts a "full" job into the cache while it renders, and hands the client to the assertions. */
function Probe() {
  const c = useQueryClient();
  if (!c.getQueryData(KEY)) c.setQueryData(KEY, { access: 'full', description: 'mật' });
  useEffect(() => {
    seen.client = c;
  }, [c]);
  return null;
}
const tree = () => (
  <Providers>
    <Probe />
  </Providers>
);
const client = () => seen.client as QueryClient;

describe('Providers cache', () => {
  beforeEach(() => {
    m.session = account('acct-A');
  });
  afterEach(cleanup);

  it('keeps cached data on the first render and while the signed-in account stays the same', () => {
    const { rerender } = render(tree());
    expect(client().getQueryData(KEY)).toBeDefined();

    m.session = account('acct-A', ['FREELANCER', 'CLIENT']); // a new session object for the same account (role switch, token refresh)
    rerender(tree());
    expect(client().getQueryData(KEY)).toEqual({ access: 'full', description: 'mật' });
  });

  it('drops every cached query when another account signs in', () => {
    const { rerender } = render(tree());
    client().setQueryData(['me', 'jobs'], { items: [1] });

    m.session = account('acct-B');
    rerender(<Providers>{null}</Providers>);
    expect(client().getQueryData(KEY)).toBeUndefined();
    expect(client().getQueryData(['me', 'jobs'])).toBeUndefined();
  });

  it('drops the cache on logout and on session expiry', () => {
    const { rerender } = render(tree());
    m.session = null;
    rerender(<Providers>{null}</Providers>);
    expect(client().getQueryData(KEY)).toBeUndefined();
  });

  it('drops what a guest cached when an account signs in', () => {
    m.session = null;
    const { rerender } = render(tree());
    expect(client().getQueryData(KEY)).toBeDefined();

    m.session = account('acct-A');
    rerender(<Providers>{null}</Providers>);
    expect(client().getQueryData(KEY)).toBeUndefined();
  });
});
