// The SPA keeps its screen in React state; mirroring it in the query string
// (?v=&role=&tab=&job=&contract=) lets a reload land on the same screen. Ids only, never
// data: the screen refetches what it shows. replaceState, so Back is unchanged.
import { useEffect, useRef } from 'react';

import { SUPPORTED_WALLETS, type SupportedWallet } from './wallets';

export interface NavState {
  /** ClientLayout view (dashboard, pricing, …). */
  v?: string;
  /** Dashboard role (client / freelancer / admin) — UI only, the API checks access. */
  role?: string;
  /** Dashboard sidebar tab. */
  tab?: string;
  /** Job the tab is about (apply-job, close-job, ai-matching, …). */
  job?: string;
  /** Contract open on the contracts tab. */
  contract?: string;
  /** Tab of the open contract: "board" for its task board. */
  ctab?: string;
  conversation?: string;
  /** Chat context "kind:id" selected in that conversation. */
  cctx?: string;
  /** Account open on the Prova Admin user detail tab. */
  user?: string;
}

const KEYS = ['v', 'role', 'tab', 'job', 'contract', 'ctab', 'conversation', 'cctx', 'user'] as const;

export function readNav(): NavState {
  const params = new URLSearchParams(window.location.search);
  const nav: NavState = {};
  for (const k of KEYS) {
    const value = params.get(k);
    if (value) nav[k] = value;
  }
  return nav;
}

/** Merges `patch` into the URL; an empty string or undefined removes the key. */
export function writeNav(patch: NavState): void {
  const params = new URLSearchParams(window.location.search);
  for (const k of KEYS) {
    if (!(k in patch)) continue;
    const value = patch[k];
    if (value) params.set(k, value);
    else params.delete(k);
  }
  const qs = params.toString();
  const url = window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash;
  if (url !== window.location.pathname + window.location.search + window.location.hash) {
    window.history.replaceState(window.history.state, '', url);
  }
}

/**
 * Two-domain deploy (ADR-039): the landing domain holds no session, so signing in and the
 * workspace happen on `appUrl`. Where to send the browser, or null to stay on this origin.
 */
export function workspaceRedirect(appUrl: string | undefined, origin: string, wantsWorkspace: boolean): string | null {
  if (!appUrl || !wantsWorkspace) return null;
  const app = new URL(appUrl).origin;
  return app === origin ? null : `${app}/?v=dashboard`;
}

/** A sign-in method picked on the landing domain, started again on the workspace domain. */
export type LoginHandoff =
  | { method: 'google' | 'github' }
  | { method: 'email'; email: string }
  | { method: SupportedWallet['id'] };

const HANDOFF_METHODS: readonly string[] = ['google', 'github', 'email', ...SUPPORTED_WALLETS.map((w) => w.id)];

/**
 * Landing domain: where to carry the picked method (`?login=`; the address goes in the
 * fragment, which never reaches a server log), or null when sign-in happens on this origin.
 */
export function loginHandoffUrl(appUrl: string | undefined, origin: string, h: LoginHandoff): string | null {
  const base = workspaceRedirect(appUrl, origin, true);
  if (!base) return null;
  return `${base}&login=${h.method}${h.method === 'email' ? `#email=${encodeURIComponent(h.email)}` : ''}`;
}

/** Workspace domain: the method the landing domain handed over, consumed from the URL. */
export function readLoginHandoff(): LoginHandoff | null {
  const url = new URL(window.location.href);
  const method = url.searchParams.get('login');
  if (method === null) return null;
  const email = new URLSearchParams(url.hash.slice(1)).get('email') ?? '';
  url.searchParams.delete('login');
  url.hash = '';
  window.history.replaceState(window.history.state, '', url.toString());
  if (!HANDOFF_METHODS.includes(method) || (method === 'email' && !email)) return null;
  return (method === 'email' ? { method, email } : { method }) as LoginHandoff;
}

/** Workspace domain's way back to the landing page; ws tells it whether a session is open there. */
export function landingRedirect(landingUrl: string | undefined, origin: string, signedIn: boolean): string | null {
  if (!landingUrl) return null;
  const landing = new URL(landingUrl).origin;
  return landing === origin ? null : `${landing}/?ws=${signedIn ? 1 : 0}`;
}

/**
 * Landing domain: whether the workspace domain has a session, from the last `?ws=` it sent
 * (strips it from the URL). A hint for the button label only; the workspace still checks.
 */
export function workspaceHint(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    const ws = params.get('ws');
    if (ws !== null) {
      if (ws === '1') localStorage.setItem('prova_ws_hint', '1');
      else localStorage.removeItem('prova_ws_hint');
      params.delete('ws');
      const qs = params.toString();
      window.history.replaceState(window.history.state, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
    }
    return localStorage.getItem('prova_ws_hint') === '1';
  } catch {
    return false;
  }
}

/** A screen to open: a tab, optionally in a role, optionally about one job. */
export interface OpenRequest {
  role?: 'client' | 'freelancer';
  tab: string;
  jobId?: string;
  /** Contract to open on the contracts tab. */
  contractId?: string;
  /** Tab of that contract; "board" is its task board, "deliveries" its deliveries. */
  contractTab?: 'board' | 'deliveries';
  conversationId?: string;
  /** Chat context "kind:id" to preselect in that conversation. */
  chatContext?: string;
  /** Asset to show on the asset-details tab. */
  assetId?: string;
  /** Case (DSP-…, VIO-…) to open on the disputes tab. */
  caseNo?: string;
}

const OPEN_EVENT = 'prova:open';

export function dashboardHref(tab: string, role: 'client' | 'freelancer' | 'admin' = 'client'): string {
  return '/?' + new URLSearchParams({ v: role === 'admin' ? 'admin' : 'dashboard', role, tab });
}

/** Asks the mounted dashboard to open a screen. The header sits outside the dashboard's state, so it cannot set it directly. */
export function requestOpen(r: OpenRequest): void {
  window.dispatchEvent(new CustomEvent<OpenRequest>(OPEN_EVENT, { detail: r }));
}

/** Calls `handler` (the latest one) for every requestOpen while mounted. */
export function useOpenRequests(handler: (r: OpenRequest) => void): void {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const listen = (e: Event) => ref.current((e as CustomEvent<OpenRequest>).detail);
    window.addEventListener(OPEN_EVENT, listen);
    return () => window.removeEventListener(OPEN_EVENT, listen);
  }, []);
}
