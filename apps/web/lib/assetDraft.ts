// The upload form's input, kept in this browser so a reload or a dropped
// connection loses nothing (same idea as jobDraft). One draft per account and
// parent asset; cleared once the asset is listed or the seller starts over.
// The .zip itself can't be stored: the seller picks it again. `assetId` marks a
// bundle already uploaded, so a reload goes back to watching its checks instead
// of uploading (and scanning) it again. localStorage only: never a token.

/** The uploaded .zip as the browser saw it: lets a re-picked identical file skip upload and scan. */
export interface DraftBundle {
  name: string;
  size: number;
  lastModified: number;
  /** Raw SHA-256 of the file (not the server's canonical content_hash); absent over 100 MB. */
  hash?: string;
}

export interface AssetDraft<F> {
  v: 1;
  savedAt: number;
  /** Asset whose bundle upload completed; null while still on the form. */
  assetId: string | null;
  bundle?: DraftBundle | null;
  /** The asset a replacement bundle is being checked against: kept until the new one passes, so a failed replacement can go back to it. */
  previous?: { assetId: string; bundle: DraftBundle | null } | null;
  form: F;
}

const isBundle = (x: unknown): x is DraftBundle => {
  const b = x as Partial<DraftBundle> | null;
  return !!b && typeof b.name === 'string' && typeof b.size === 'number' && typeof b.lastModified === 'number'
    && (b.hash === undefined || typeof b.hash === 'string');
};

/** Same file as the uploaded bundle: by hash when both have one, else by name, size and mtime. */
export const sameBundle = (a: DraftBundle, b: DraftBundle) =>
  a.hash && b.hash ? a.hash === b.hash : a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/** A draft untouched this long is dropped: coming back later starts a fresh form. */
export const ASSET_DRAFT_MAX_AGE_MS = 30 * 60_000;

export const assetDraftKey = (accountId: string, parentAssetId?: string) =>
  `prova_asset_draft:${accountId}:${parentAssetId ?? 'new'}`;

/** The stored draft, every form field type-checked against `base` (a bad field falls back to it), or null. */
export function loadAssetDraft<F extends object>(key: string, base: F): AssetDraft<F> | null {
  let d: Partial<AssetDraft<F>> | null;
  try {
    d = JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
  if (!d || d.v !== 1 || typeof d.savedAt !== 'number' || Date.now() - d.savedAt > ASSET_DRAFT_MAX_AGE_MS || !d.form || typeof d.form !== 'object') return null;
  const raw = d.form as Record<string, unknown>;
  const form = { ...base } as Record<string, unknown>;
  for (const [k, fallback] of Object.entries(base)) {
    const value = raw[k];
    const ok = Array.isArray(fallback)
      ? Array.isArray(value) && value.every((x) => typeof x === 'string')
      : typeof value === typeof fallback;
    if (ok) form[k] = value;
  }
  const assetId = typeof d.assetId === 'string' ? d.assetId : null;
  const prev = d.previous as { assetId?: unknown; bundle?: unknown } | null | undefined;
  const previous = assetId && prev && typeof prev.assetId === 'string'
    ? { assetId: prev.assetId, bundle: isBundle(prev.bundle) ? prev.bundle : null } : null;
  return { v: 1, savedAt: d.savedAt, assetId, bundle: assetId && isBundle(d.bundle) ? d.bundle : null, previous, form: form as F };
}

/** false when storage is blocked (private mode, quota): the form still works, just unsaved. */
export function saveAssetDraft<F>(key: string, draft: AssetDraft<F>): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearAssetDraft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // storage blocked: nothing was saved either
  }
}
