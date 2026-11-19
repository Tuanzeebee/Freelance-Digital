// Privy app id is public (NEXT_PUBLIC_*, baked at build). Without it sign-in
// offers wallets (SIWE) only; Privy hooks may be used only when ENABLED.
export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? '';
export const PRIVY_ENABLED = !!PRIVY_APP_ID;

// Privy's logout lives in a hook; the component that mounts it registers it
// here so session.logout() can end the Privy session without using hooks.
let registeredLogout: (() => Promise<void>) | null = null;

export function setPrivyLogout(fn: (() => Promise<void>) | null) {
  registeredLogout = fn;
}

/** Best effort: never throws, no-op when Privy is not mounted. */
export async function privyLogout(): Promise<void> {
  try {
    await registeredLogout?.();
  } catch {
    // Privy unreachable: the Prova session is already gone, which is what matters
  }
}

// Set when this tab starts a Privy sign-in; sessionStorage survives the same-tab OAuth redirect.
// Here, not in usePrivyLogin, so the landing can read it without loading the Privy SDK.
export const FRESH_LOGIN_KEY = 'prova_privy_login';

// Screens a reload may land on that need a signed-in account (ClientLayout's SIGNED_IN_VIEWS + login).
const SIGNED_IN_VIEW_PARAM = new Set(['dashboard', 'admin', 'onboarding', 'escrow', 'login', 'register']);

/**
 * True when this page load must mount Privy + wagmi right away (ADR-056): returning from
 * Google/GitHub (Privy finishes the redirect only while mounted), a sign-in under way in this tab,
 * or a URL that opens a signed-in screen, sign-in or a hand-off.
 */
export function walletBootHint(search = window.location.search): boolean {
  const q = new URLSearchParams(search);
  if ([...q.keys()].some((k) => k.startsWith('privy_oauth_'))) return true;
  if (q.has('oauth') || q.has('wallet') || q.has('login')) return true;
  if (SIGNED_IN_VIEW_PARAM.has(q.get('v') ?? '')) return true;
  try {
    return sessionStorage.getItem(FRESH_LOGIN_KEY) === '1';
  } catch {
    return false;
  }
}
