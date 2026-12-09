import type { BundleEntry } from './bundleHash';
import type { PreviewStrategy } from './previews';

// What a bundle can be previewed as, guessed in the browser before upload so the upload form can
// offer it. It mirrors the server (services/asset-service/internal/usecase/preview_paths.go
// DetectOptions + NormalizeEntry, internal/site Roots, filescan.StripFormat at inspection) but only
// decides what to offer: after the upload the server's GET /preview-options is the authority.

const MiB = 1 << 20;
/** Per-strategy extensions and size limits (entity.Max*Bytes, imaging.MaxBytes). */
const KINDS: { strategy: Exclude<PreviewStrategy, 'site'>; exts: string[]; limit: number }[] = [
  { strategy: 'office', exts: ['.pptx', '.docx', '.xlsx', '.odp', '.odt', '.ppt', '.doc'], limit: 20 * MiB },
  { strategy: 'pdf', exts: ['.pdf'], limit: 10 * MiB },
  { strategy: 'workflow', exts: ['.json'], limit: 2 * MiB },
  { strategy: 'images', exts: ['.png', '.jpg', '.jpeg', '.webp'], limit: 5 * MiB },
];
/** Rows in this order; the default pick is the first that is not a site. */
const ORDER: PreviewStrategy[] = ['office', 'pdf', 'site', 'workflow', 'images'];
const MAX_PATHS = 48; // entity.MaxPreviewCandidates

export interface PreviewRow { strategy: PreviewStrategy; paths: string[] }
/** One preview the seller asked for: a source file, or a site root ending in "/". */
export interface PreviewChoice { strategy: PreviewStrategy; path: string }

/** filescan.StripFormat: drop Unicode format characters (zero-width spaces, bidi marks). */
const stripFormat = (s: string) => s.replace(/\p{Cf}/gu, '');

/** NormalizeEntry: backslashes to slashes, empty and "." segments go; absolute names, drive
 *  letters, "..", NUL and directories are refused (undefined). */
export function normalizeEntry(raw: string): string | undefined {
  if (!raw || raw.includes('\0')) return undefined;
  const s = raw.replaceAll('\\', '/');
  if (s.startsWith('/') || s.endsWith('/') || (s.length >= 2 && s[1] === ':')) return undefined;
  const parts: string[] = [];
  for (const seg of s.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') return undefined;
    parts.push(seg);
  }
  return parts.length ? parts.join('/') : undefined;
}

const ext = (p: string) => { const dot = p.lastIndexOf('.'); return dot > p.lastIndexOf('/') ? p.slice(dot).toLowerCase() : ''; };
const byPath = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** site.Roots: directories whose top holds index.html ("/" for the bundle's top), shallowest first. */
function roots(names: string[]): string[] {
  const out = new Set<string>();
  for (const n of names) {
    const slash = n.lastIndexOf('/');
    if (n.slice(slash + 1) === 'index.html') out.add(slash < 0 ? '/' : n.slice(0, slash + 1));
  }
  const depth = (r: string) => r.split('/').length - 1;
  return [...out].sort((a, b) => depth(a) - depth(b) || byPath(a, b));
}

export function detectPreviewRows(entries: BundleEntry[]): PreviewRow[] {
  const files = entries.map((x) => ({ path: stripFormat(x.path), size: x.size })).sort((a, b) => byPath(a.path, b.path));
  const found = new Map<PreviewStrategy, string[]>();
  const names: string[] = [];
  for (const kind of KINDS) {
    const seen = new Set<string>();
    const paths: string[] = [];
    for (const f of files) {
      if (!kind.exts.includes(ext(f.path))) continue;
      const name = normalizeEntry(f.path);
      if (!name || f.size === 0 || f.size > kind.limit || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      if (paths.length < MAX_PATHS) paths.push(name);
    }
    found.set(kind.strategy, paths);
  }
  for (const f of files) { const n = normalizeEntry(f.path); if (n) names.push(n); }
  found.set('site', roots(names).slice(0, MAX_PATHS));
  return ORDER.filter((s) => found.get(s)?.length).map((strategy) => ({ strategy, paths: found.get(strategy)! }));
}

export const defaultPick = (rows: PreviewRow[]): PreviewStrategy | undefined => rows.find((r) => r.strategy !== 'site')?.strategy;
