import { afterEach, describe, expect, it } from 'vitest';

import { FRESH_LOGIN_KEY, walletBootHint } from './privy';

afterEach(() => sessionStorage.clear());

describe('walletBootHint (ADR-056)', () => {
  it('TestWalletBootHint_PlainLandingOrPublicScreen_False', () => {
    expect(walletBootHint('')).toBe(false);
    expect(walletBootHint('?v=pricing')).toBe(false);
    expect(walletBootHint('?v=products&utm_source=x')).toBe(false);
  });

  it('TestWalletBootHint_OAuthReturnSignedInScreenOrHandoff_True', () => {
    expect(walletBootHint('?privy_oauth_code=c&privy_oauth_state=s&privy_oauth_provider=google')).toBe(true);
    for (const v of ['dashboard', 'admin', 'onboarding', 'escrow', 'login', 'register']) expect(walletBootHint(`?v=${v}`)).toBe(true);
    expect(walletBootHint('?oauth=ok')).toBe(true);
    expect(walletBootHint('?wallet=io.metamask')).toBe(true);
    expect(walletBootHint('?login=google')).toBe(true);
  });

  it('TestWalletBootHint_SignInUnderWayInThisTab_True', () => {
    sessionStorage.setItem(FRESH_LOGIN_KEY, '1');
    expect(walletBootHint('')).toBe(true);
  });
});
