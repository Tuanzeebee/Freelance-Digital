// The SPA keeps its screen in React state; mirroring it in the query string
// (?v=&role=&tab=&job=) lets a reload land on the same screen. Ids only, never
// data: the screen refetches what it shows. replaceState, so Back is unchanged.

export interface NavState {
  /** ClientLayout view (dashboard, pricing, …). */
  v?: string;
  /** Dashboard role (client / freelancer / admin) — UI only, the API checks access. */
  role?: string;
  /** Dashboard sidebar tab. */
  tab?: string;
  /** Job the tab is about (apply-job, close-job, ai-matching, …). */
  job?: string;
}

const KEYS = ['v', 'role', 'tab', 'job'] as const;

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
