import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CAPTCHA_RELOAD_TTL_MS,
  captchaRetryUrl,
  claimCaptchaReload,
  clearCaptchaReloads,
  isCaptchaError,
  logLoginFailure,
} from './captchaRetry';
import { readLoginHandoff } from './nav';

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('isCaptchaError', () => {
  it('matches the three Privy captcha codes, as a string or a thrown error', () => {
    for (const code of ['captcha_failure', 'captcha_timeout', 'invalid_captcha']) {
      expect(isCaptchaError(code)).toBe(true);
      expect(isCaptchaError(Object.assign(new Error('x'), { privyErrorCode: code }))).toBe(true);
    }
  });

  it('ignores every other sign-in error', () => {
    expect(isCaptchaError('invalid_credentials')).toBe(false);
    expect(isCaptchaError({ privyErrorCode: 'too_many_requests' })).toBe(false);
    expect(isCaptchaError(new Error('x'))).toBe(false);
    expect(isCaptchaError(null)).toBe(false);
  });
});

describe('claimCaptchaReload', () => {
  it('gives two reloads, then none', () => {
    const t = 1_000_000;
    expect(claimCaptchaReload(t)).toBe(1);
    expect(claimCaptchaReload(t + 1)).toBe(2);
    expect(claimCaptchaReload(t + 2)).toBeNull();
  });

  it('starts again once the window since the first reload has passed', () => {
    const t = 1_000_000;
    claimCaptchaReload(t);
    claimCaptchaReload(t);
    expect(claimCaptchaReload(t + CAPTCHA_RELOAD_TTL_MS + 1)).toBe(1);
  });

  it('treats a corrupted counter as empty', () => {
    sessionStorage.setItem('prova.captchaReloads', '{bad');
    expect(claimCaptchaReload()).toBe(1);
  });

  it('never reloads when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(claimCaptchaReload()).toBeNull();
  });

  it('is reset by clearCaptchaReloads', () => {
    claimCaptchaReload();
    claimCaptchaReload();
    clearCaptchaReloads();
    expect(claimCaptchaReload()).toBe(1);
  });
});

describe('captchaRetryUrl', () => {
  it('keeps the page and carries the address in the fragment', () => {
    const url = new URL(captchaRetryUrl({ method: 'email', email: 'a+b@x.vn' }, 'https://provaspace.app/?v=products'));
    expect(url.searchParams.get('v')).toBe('products');
    expect(url.searchParams.get('login')).toBe('email');
    expect(url.hash).toBe('#email=a%2Bb%40x.vn');
  });

  it('round-trips through the sign-in handoff reader', () => {
    window.history.replaceState(null, '', captchaRetryUrl({ method: 'email', email: 'a+b@x.vn' }, window.location.href));
    expect(readLoginHandoff()).toEqual({ method: 'email', email: 'a+b@x.vn' });
  });

  it('has no fragment for Google or GitHub', () => {
    const url = new URL(captchaRetryUrl({ method: 'google' }, 'https://provaspace.app/#old'));
    expect(url.searchParams.get('login')).toBe('google');
    expect(url.hash).toBe('');
  });
});

describe('logLoginFailure', () => {
  it('warns once, with no address or token in it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    logLoginFailure({ code: 'captcha_failure', method: 'email', attempt: 1, msSinceReady: 120 });
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(warn.mock.calls[0]);
    expect(logged).not.toContain('@');
    expect(warn.mock.calls[0][1]).toEqual({ code: 'captcha_failure', method: 'email', attempt: 1, msSinceReady: 120, turnstile: false });
  });
});
