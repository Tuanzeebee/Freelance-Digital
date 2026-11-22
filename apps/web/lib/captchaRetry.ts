// Privy's Turnstile (its own sitekey; Privy runs Siteverify) has no public reset in
// @privy-io/react-auth 3.52.0: one widget error sticks until the page reloads, and a
// spent single-use token is sent again on the next call. A reload is the only supported
// way out, so a captcha failure reloads at most CAPTCHA_RELOAD_LIMIT times per window,
// then stops and waits for the user (ADR-010 addendum 2026-11-21).
import type { LoginHandoff } from './nav';

export const CAPTCHA_RELOAD_LIMIT = 2;
export const CAPTCHA_RELOAD_TTL_MS = 300_000;
const KEY = 'prova.captchaReloads';
const CAPTCHA_CODES = new Set(['captcha_failure', 'captcha_timeout', 'invalid_captcha']);

export type CaptchaMethod = 'email' | 'google' | 'github';
export type CaptchaHandoff = Extract<LoginHandoff, { method: CaptchaMethod }>;

/** A Privy error code: login.onError passes a string, thrown errors carry privyErrorCode. */
export function privyErrorCode(err: unknown): string | undefined {
  if (typeof err === 'string') return err;
  const code = (err as { privyErrorCode?: unknown } | null)?.privyErrorCode;
  return typeof code === 'string' ? code : undefined;
}

export function isCaptchaError(err: unknown): boolean {
  const code = privyErrorCode(err);
  return !!code && CAPTCHA_CODES.has(code);
}

/** Takes one reload (1 or 2) and records it; null once they are used up or storage is unusable. */
export function claimCaptchaReload(now = Date.now()): number | null {
  try {
    let n = 0;
    let at = now;
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { n?: unknown; at?: unknown } | null;
      if (typeof saved?.n === 'number' && typeof saved.at === 'number' && now - saved.at <= CAPTCHA_RELOAD_TTL_MS) {
        n = saved.n;
        at = saved.at;
      }
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e; // a corrupted value counts as none
    }
    if (n >= CAPTCHA_RELOAD_LIMIT) return null;
    sessionStorage.setItem(KEY, JSON.stringify({ n: n + 1, at }));
    return n + 1;
  } catch {
    return null; // cannot count, so never reload on our own
  }
}

export function clearCaptchaReloads(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing stored then
  }
}

/** This page again with the sign-in handoff (?login=, address in the fragment) that restarts the method. */
export function captchaRetryUrl(h: CaptchaHandoff, href: string): string {
  const url = new URL(href);
  url.searchParams.set('login', h.method);
  url.hash = h.method === 'email' ? `email=${encodeURIComponent(h.email)}` : '';
  return url.toString();
}

export function reloadForCaptcha(url: string): void {
  window.location.replace(url);
}

/** Code and timing only, never the address, the code typed or a token. */
export function logLoginFailure(f: { code: string; method: CaptchaMethod; attempt: number | null; msSinceReady: number | null }): void {
  const turnstile = typeof document !== 'undefined' && !!document.querySelector('iframe[src*="challenges.cloudflare.com"]');
  console.warn('[auth] login failed', { ...f, turnstile });
}
