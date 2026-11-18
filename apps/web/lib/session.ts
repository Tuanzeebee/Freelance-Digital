'use client';
// Real session against user-service (auth-1..auth-8). The access token stays
// in memory (lib/api); a reload restores the session from the httpOnly
// refresh cookie. Only a display profile is mirrored to localStorage for the
// legacy SPA header (never a token).
import { useSyncExternalStore } from 'react';

import { api, API_BASE, ApiError, AuthPayload, onSessionExpired, refreshSession, setAccessToken, tokenClaims } from './api';
import { privyLogout } from './privy';
import type { WalletBrand, WalletKind } from './walletBrand';

/** account_wallets row as /me returns it; no type until the wallet software was observed. */
export interface LinkedWalletInfo {
  id: string;
  type?: WalletKind;
  /** The account's primary wallet: the one an access token carries as `wallet`. */
  primary?: boolean;
  /** ISO time it was linked. */
  linkedAt?: string;
}

export interface Session {
  accountId: string;
  email: string;
  displayName: string;
  username?: string;
  avatarUrl?: string;
  roles: string[];
  /** Permission codes from GET /me; missing = none. The server still checks every call. */
  permissions?: string[];
  /** Wallet claim of the current access token (set after SIWE login). */
  wallet?: string;
  /** Every wallet linked to the account. */
  wallets: string[];
  /** Linked wallet id and stored wallet software (ADR-028), by lowercase address. */
  walletInfo?: Record<string, LinkedWalletInfo>;
  /** Account creation time (ms) — a just-created account goes to onboarding. */
  createdAt: number;
  /** When the first-sign-in survey was saved (ms); unset = not done yet. */
  onboardingCompletedAt?: number;
  /** Product tours finished or skipped (ADR-052), from GET /me. */
  toursSeen?: string[];
}

type Listener = () => void;
let current: Session | null = null;
let restoring: Promise<void> | null = null;
const listeners = new Set<Listener>();

function emit(next: Session | null) {
  current = next;
  if (typeof window !== 'undefined') {
    try {
      if (next) {
        localStorage.setItem('prova_auth_user', JSON.stringify(legacyProfile(next)));
      } else {
        localStorage.removeItem('prova_auth_user');
      }
    } catch {
      // storage blocked: the in-memory session still works
    }
    window.dispatchEvent(new CustomEvent('prova_auth_change', { detail: next ? legacyProfile(next) : null }));
  }
  listeners.forEach((l) => l());
}

/** Shape the existing Header/ClientLayout read. */
export function legacyProfile(s: Session) {
  return {
    email: s.email,
    fullName: s.displayName,
    walletAddress: s.wallet ?? s.wallets[0],
    role: isAdmin(s) ? 'admin' : canSell(s) ? 'freelancer' : 'client',
  };
}

export function getSession() {
  return current;
}

export function useSession(): Session | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}

export function canSell(s: Session | null) {
  return !!s && s.roles.some((r) => r === 'FREELANCER' || r === 'BOTH');
}

/** Whether the account may open that workspace; a role it lacks gets 403 from the API. */
export function canUseRole(s: Session | null, role: string): role is 'client' | 'freelancer' | 'admin' {
  if (role === 'admin') return isAdmin(s);
  if (role === 'freelancer') return canSell(s);
  if (role === 'client') return !!s && s.roles.some((r) => r === 'CLIENT' || r === 'BOTH');
  return false;
}

export function isModerator(s: Session | null) {
  return isAdmin(s) || !!s?.roles?.includes('MODERATOR');
}

/** The one place that decides who sees Prova Admin (ADR-036 D12). */
export function isAdmin(s: Session | null) {
  return !!s?.roles?.some((r) => r === 'ADMIN' || r === 'SUPER_ADMIN');
}

export function hasPermission(s: Session | null, code: string) {
  return !!s?.permissions?.includes(code);
}

interface MeResponse {
  account: { id: string; email: string; username?: string; display_name?: string; avatar_url?: string; created_at?: string; onboarding_completed_at?: string; tours_seen?: string[] | null };
  roles: { code: string }[] | string[];
  permissions?: { code: string }[] | string[];
  wallets: { id: string; wallet_address: string; wallet_type?: string; is_primary?: boolean; created_at?: string }[] | null;
}

const WALLET_KINDS: readonly string[] = ['metamask', 'okx', 'core', 'embedded'];

export async function loadMe(): Promise<Session> {
  const me = await api<MeResponse>('/me');
  const claims = tokenClaims();
  const s: Session = {
    accountId: me.account.id,
    email: me.account.email ?? '',
    displayName: me.account.display_name || me.account.username || me.account.email?.split('@')[0] || '',
    username: me.account.username,
    avatarUrl: me.account.avatar_url,
    roles: (me.roles ?? []).map((r) => (typeof r === 'string' ? r : r.code)),
    permissions: (me.permissions ?? []).map((p) => (typeof p === 'string' ? p : p.code)),
    wallet: claims?.wallet,
    wallets: (me.wallets ?? []).map((w) => w.wallet_address.toLowerCase()),
    walletInfo: Object.fromEntries((me.wallets ?? []).map((w) => [w.wallet_address.toLowerCase(), {
      id: w.id, type: WALLET_KINDS.includes(w.wallet_type ?? '') ? w.wallet_type as WalletKind : undefined,
      primary: w.is_primary === true, linkedAt: w.created_at,
    }])),
    createdAt: me.account.created_at ? Date.parse(me.account.created_at) : 0,
    onboardingCompletedAt: me.account.onboarding_completed_at ? Date.parse(me.account.onboarding_completed_at) : undefined,
    toursSeen: me.account.tours_seen ?? [],
  };
  emit(s);
  return s;
}

/** Accept only a profile saved by the server for the account still signed in. */
export function syncSessionProfile(accountId: string, profile: { username: string; display_name?: string; avatar_url?: string }) {
  if (current?.accountId !== accountId) return;
  emit({ ...current, username: profile.username, displayName: profile.display_name || profile.username,
    avatarUrl: profile.avatar_url?.match(/^https?:\/\//) ? profile.avatar_url : current.avatarUrl });
}

async function accept(p: AuthPayload): Promise<Session> {
  setAccessToken(p.access_token);
  return loadMe();
}

onSessionExpired(() => emit(null));

/**
 * Restores the session from the refresh cookie once per page load. Every
 * caller waits for that one attempt (the Privy login gate must not mistake a
 * restore in flight for "signed out").
 */
export async function restoreSession(): Promise<Session | null> {
  restoring ??= (async () => {
    if (!(await refreshSession())) return emit(null);
    try {
      await loadMe();
    } catch {
      emit(null);
    }
  })();
  await restoring;
  return current;
}

export type LoginResult = { session: Session } | { mfaToken: string };

// ponytail: "new" = created in the last 5 minutes (only labels the sign-in;
// onboarding goes by the server's onboarding_completed_at).
export function isFreshAccount(s: Session, now = Date.now()) {
  return s.createdAt > 0 && now - s.createdAt < 5 * 60_000;
}

/** The first-sign-in survey shows until the server records it as done (any device). */
export function needsOnboarding(s: Session) {
  return !s.onboardingCompletedAt;
}

export interface OnboardingAnswers {
  role: string;
  source: string;
  domains: readonly string[];
  primaryGoal: string;
}

/**
 * Saves the survey once (the server also sets the persona from it), then
 * re-issues the access token, which carries roles. 409 means another tab
 * already finished it: that is done too.
 */
export async function completeOnboarding(a: OnboardingAnswers): Promise<Session> {
  try {
    await api('/me/onboarding', {
      method: 'PUT',
      body: { persona: a.role, source: a.source, domains: a.domains, primary_goal: a.primaryGoal },
    });
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 409)) throw err;
  }
  if (!(await refreshSession())) throw new ApiError(401, 'UNAUTHORIZED', 'Session expired');
  return loadMe();
}

/**
 * Records a finished or skipped product tour (ADR-052). The session updates
 * first, so a failed save still keeps the tour from starting again this
 * session; the next sign-in offers it once more.
 */
export async function markTourSeen(id: string): Promise<void> {
  if (!current || current.toursSeen?.includes(id)) return;
  emit({ ...current, toursSeen: [...(current.toursSeen ?? []), id] });
  try {
    await api(`/me/tours/${encodeURIComponent(id)}`, { method: 'PUT' });
  } catch {
    console.warn('markTourSeen: could not save', id);
  }
}

type MaybeMFA = AuthPayload & { mfa_required?: boolean; mfa_token?: string };

async function acceptOrMFA(out: MaybeMFA): Promise<LoginResult> {
  if (out.mfa_required && out.mfa_token) return { mfaToken: out.mfa_token };
  return { session: await accept(out) };
}

/** Passwordless login step 1: mail a 6-digit code (always 202). */
export async function emailStart(email: string): Promise<void> {
  await api('/auth/email/start', { body: { email: email.trim() }, noRefresh: true });
}

/** Step 2: redeem the code — signs in, creating the account on first use. */
export async function emailVerify(email: string, otp: string): Promise<LoginResult> {
  return acceptOrMFA(await api<MaybeMFA>('/auth/email/verify', { body: { email: email.trim(), otp }, noRefresh: true }));
}

/** Privy login: swap a Privy access + identity token for a Prova session. */
export async function privyExchange(accessToken: string, identityToken: string): Promise<LoginResult> {
  return acceptOrMFA(
    await api<MaybeMFA>('/auth/privy/exchange', {
      body: { access_token: accessToken, identity_token: identityToken },
      noRefresh: true,
    }),
  );
}

/** Mirrors the Privy account's linked login methods onto the signed-in account. */
export async function privySync(identityToken: string): Promise<{ type: string; label: string }[]> {
  const out = await api<{ linked_methods: { type: string; label: string }[] }>('/auth/privy/sync', {
    body: { identity_token: identityToken },
  });
  // A wallet attached by this sync becomes the primary one only in a fresh access token.
  await refreshSession();
  await loadMe();
  return out.linked_methods;
}

/** Asks to delete the account (ADR-055); returns when its personal data will be erased. */
export async function requestAccountDeletion(email: string): Promise<string> {
  const out = await api<{ purge_at: string }>('/me/deletion', { body: { email: email.trim() } });
  return out.purge_at;
}

export function isRestrictedError(err: unknown): boolean {
  return err instanceof ApiError && (err.code === 'ACCOUNT_BANNED' || err.code === 'ACCOUNT_SUSPENDED');
}

export type OAuthProvider = 'google' | 'github';

/** Full-page redirect target; the backend bounces back to /oauth/callback. */
export function oauthUrl(provider: OAuthProvider) {
  return `${API_BASE}/auth/oauth/${provider}`;
}


export async function verifyMfa(mfaToken: string, code: string): Promise<Session> {
  return accept(await api<AuthPayload>('/auth/mfa/verify', { body: { mfa_token: mfaToken, code }, noRefresh: true }));
}




export type SignMessage = (message: string) => Promise<`0x${string}`>;

/** SIWE login: the backend builds the EIP-4361 message, the wallet signs it. TOTP-enabled accounts get the MFA step. */
// walletType: the wallet software signing (stored for its icon), omitted when unknown.
export async function siweLogin(address: string, chainId: number, sign: SignMessage, walletType?: WalletBrand): Promise<LoginResult> {
  const { message } = await api<{ message: string }>('/auth/wallet/nonce', { body: { address, chainId }, noRefresh: true });
  const signature = await sign(message);
  return acceptOrMFA(await api<MaybeMFA>('/auth/wallet/verify', { body: { message, signature, wallet_type: walletType }, noRefresh: true }));
}

/** Links a wallet to the signed-in account (proof of control by signature). */
export async function linkWallet(address: string, chainId: number, sign: SignMessage, walletType?: WalletBrand): Promise<void> {
  const { message } = await api<{ message: string }>('/auth/wallets/nonce', { body: { address, chainId } });
  const signature = await sign(message);
  await api('/auth/wallets', { body: { message, signature, wallet_type: walletType } });
  await loadMe();
}

/** Records which wallet software holds an already-linked external wallet (display only). */
export async function setWalletType(walletId: string, walletType: WalletBrand): Promise<void> {
  await api(`/auth/wallets/${encodeURIComponent(walletId)}`, { method: 'PATCH', body: { wallet_type: walletType } });
}

/**
 * Unlinks one of the account's wallets. When it was the wallet the access token carries, the
 * token is re-issued so `wallet` follows the promoted primary (or disappears) right away.
 */
export async function unlinkWallet(walletId: string, address: string): Promise<Session> {
  await api(`/auth/wallets/${encodeURIComponent(walletId)}`, { method: 'DELETE' });
  if (current?.wallet?.toLowerCase() === address.toLowerCase() && !(await refreshSession())) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Session expired');
  }
  return loadMe();
}

/**
 * Makes the access token carry `wallet` (asset-service needs it to create or
 * register assets). The claim is always the account's primary wallet: link
 * this one if needed (the first linked wallet becomes primary), then re-issue
 * the access token. No second sign-in, so no second TOTP prompt mid-checkout.
 */
export async function ensureWalletSession(address: string, chainId: number, sign: SignMessage, walletType?: WalletBrand): Promise<Session> {
  const s = current;
  if (!s) throw new ApiError(401, 'UNAUTHORIZED', 'Not signed in');
  const addr = address.toLowerCase();
  if (s.wallet?.toLowerCase() === addr) return s;
  // Never link a second wallet as a side effect of paying: the primary one is what counts.
  if (s.wallet) throw notPrimary(s.wallet);
  if (!s.wallets.includes(addr)) await linkWallet(address, chainId, sign, walletType);
  if (!(await refreshSession())) throw new ApiError(401, 'UNAUTHORIZED', 'Session expired');
  const next = await loadMe();
  if (next.wallet?.toLowerCase() !== addr) throw notPrimary(next.wallet);
  return next;
}

const notPrimary = (primary?: string) =>
  new ApiError(409, 'WALLET_NOT_PRIMARY', `This wallet is not the primary wallet of your account (${primary ?? 'none'}).`);

export type Persona = 'CLIENT' | 'FREELANCER' | 'BOTH';

/** Picks the marketplace persona, then re-issues the access token (it carries roles). */
export async function selectRole(role: Persona): Promise<Session> {
  await api('/me/role', { method: 'PUT', body: { role } });
  if (!(await refreshSession())) throw new ApiError(401, 'UNAUTHORIZED', 'Session expired');
  return loadMe();
}

export async function logout(): Promise<void> {
  try {
    await api('/auth/logout', { method: 'POST', noRefresh: true });
  } catch {
    // already expired: clearing locally is enough
  }
  setAccessToken(null);
  emit(null);
  await privyLogout();
}
