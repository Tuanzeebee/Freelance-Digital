// What the AI reads before a paid asset_draft_fill on the upload form (spec 2026-12-07 §3.2). Free and
// local: built from the picked .zip in the browser, nothing is uploaded. Only whitelisted files are
// opened (README, manifests, the root index.html, JSON that may be an n8n workflow), each at most
// 256 KB inflated, and only trimmed parts of them are kept, so .env, keys and source never reach the AI.
import { ApiError } from './api';
import { listBundle, readBundleMember } from './bundleHash';

export const MAX_ASSET_IMPORT_CHARS = 8_000; // billing.ai_actions.max_input_chars of asset_draft_fill
const MAX_MEMBER_BYTES = 256 << 10;
const MAX_TREE_PATHS = 150;
const MAX_README_CHARS = 4_500;
const MAX_MANIFEST_CHARS = 700;
/** Room the tree always keeps, however long the README is. */
const MIN_TREE_CHARS = 1_200;
/** JSON files opened to look for an n8n workflow. */
const MAX_JSON_PROBES = 3;

export interface BundleDigest {
  text: string;
  chars: number;
  truncated: boolean;
  /** Files in the bundle, without dependency folders and OS junk. */
  files: number;
}

const SKIP = /(^|\/)(node_modules|\.git|vendor|__pycache__|\.next|\.nuxt|\.dart_tool|\.gradle|\.idea|\.vscode|dist|build|target|Pods|__MACOSX)\//;
const JUNK = /(^|\/)(\._[^/]*|\.DS_Store|Thumbs\.db)$/;

const depth = (p: string) => p.split('/').length - 1;
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const cps = (s: string) => Array.from(s);
const cut = (s: string, n: number) => (cps(s).length > n ? { s: cps(s).slice(0, n).join(''), cut: true } : { s, cut: false });
const list = (xs: unknown, n = 40) => (Array.isArray(xs) ? xs.filter((x) => typeof x === 'string').slice(0, n).join(', ') : '');
const keys = (o: unknown, n = 40) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).slice(0, n).join(', ') : '');
const line = (label: string, v: unknown) => (typeof v === 'string' && v.trim() ? `${label}: ${v.trim()}` : '');
const lines = (...xs: string[]) => xs.filter(Boolean).join('\n');

function json(text: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/** Top-level keys of a YAML/TOML block that starts at `header` (names only, never values). */
function blockKeys(text: string, header: RegExp, key: RegExp): string {
  const out: string[] = [];
  let inside = false;
  for (const l of text.split(/\r?\n/)) {
    if (header.test(l)) { inside = true; continue; }
    if (inside && /^\S/.test(l)) inside = false;
    const m = inside ? key.exec(l) : null;
    if (m) out.push(m[1]);
  }
  return out.slice(0, 40).join(', ');
}

/** Each manifest kind: how to keep only its name, purpose and dependency names. */
const MANIFESTS: [name: string, trim: (text: string) => string][] = [
  ['package.json', (t) => {
    const j = json(t);
    return j ? lines(line('name', j.name), line('description', j.description), line('keywords', list(j.keywords)),
      line('dependencies', keys(j.dependencies)), line('devDependencies', keys(j.devDependencies))) : '';
  }],
  ['composer.json', (t) => {
    const j = json(t);
    return j ? lines(line('name', j.name), line('description', j.description), line('keywords', list(j.keywords)), line('require', keys(j.require))) : '';
  }],
  ['pubspec.yaml', (t) => lines(
    ...t.split(/\r?\n/).filter((l) => /^(name|description):/.test(l)),
    line('dependencies', blockKeys(t, /^dependencies:/, /^ {2}([\w-]+):/)),
    line('dev_dependencies', blockKeys(t, /^dev_dependencies:/, /^ {2}([\w-]+):/)),
  )],
  ['requirements.txt', (t) => line('packages', t.split(/\r?\n/).map((l) => /^\s*([A-Za-z0-9_.\-[\]]+)/.exec(l.replace(/#.*/, ''))?.[1] ?? '').filter(Boolean).slice(0, 40).join(', '))],
  ['go.mod', (t) => lines(
    ...t.split(/\r?\n/).filter((l) => /^module\s/.test(l)),
    line('require', t.split(/\r?\n/).map((l) => /^\s*(?:require\s+)?([\w.-]+\.[\w.-]+\/[\w./-]+)\s+v/.exec(l)?.[1] ?? '').filter(Boolean).slice(0, 40).join(', ')),
  )],
  ['Cargo.toml', (t) => lines(
    line('name', /^name\s*=\s*"([^"]*)"/m.exec(t)?.[1]), line('description', /^description\s*=\s*"([^"]*)"/m.exec(t)?.[1]),
    line('dependencies', blockKeys(t, /^\[dependencies\]/, /^([\w-]+)\s*=/)),
  )],
  ['index.html', (t) => line('title', /<title[^>]*>([^<]*)<\/title>/i.exec(t)?.[1])],
];

/** Name and node types of an n8n workflow export; '' for any other JSON (its content is never kept). */
function n8n(text: string): string {
  const j = json(text);
  if (!j || !Array.isArray(j.nodes) || !j.nodes.length) return '';
  const types = [...new Set(j.nodes.map((n) => (n && typeof n === 'object' ? (n as { type?: unknown }).type : null)).filter((x): x is string => typeof x === 'string'))];
  return types.length ? lines(line('workflow name', j.name), line('node types', types.slice(0, 40).join(', '))) : '';
}

/** The root-most file whose name matches, shallowest first, then by path. */
const rootMost = (paths: string[], match: (name: string) => boolean) =>
  paths.filter((p) => match(base(p))).sort((a, b) => depth(a) - depth(b) || a.localeCompare(b))[0];

async function readText(file: Blob, path: string): Promise<string> {
  const bytes = await readBundleMember(file, path, MAX_MEMBER_BYTES);
  return bytes ? new TextDecoder('utf-8').decode(bytes) : '';
}

export async function readBundleDigest(file: File): Promise<BundleDigest> {
  const every = (await listBundle(file))
    .map((e) => e.path.replaceAll('\\', '/'))
    .filter((p) => p && !JUNK.test(p))
    .sort((a, b) => depth(a) - depth(b) || a.localeCompare(b));
  // A bundle that is only a built site (dist/, build/) keeps those files: they are all there is.
  const own = every.filter((p) => !SKIP.test(p));
  const paths = own.length ? own : every;
  if (!paths.length) throw new ApiError(422, 'EMPTY_DOCUMENT', 'The bundle has no files');
  let truncated = false;

  const manifests: string[] = [];
  for (const [name, trim] of MANIFESTS) {
    const path = rootMost(paths, (n) => n.toLowerCase() === name.toLowerCase());
    if (!path || (name === 'index.html' && depth(path) > 1)) continue;
    const kept = trim(await readText(file, path));
    if (!kept) continue;
    const c = cut(kept, MAX_MANIFEST_CHARS);
    truncated ||= c.cut;
    manifests.push(`${path}:\n${c.s}`);
  }
  const jsons = paths.filter((p) => p.toLowerCase().endsWith('.json') && depth(p) <= 2
    && !['package.json', 'composer.json', 'package-lock.json', 'tsconfig.json'].includes(base(p).toLowerCase()))
    .sort((a, b) => Number(!/workflow|n8n/i.test(base(a))) - Number(!/workflow|n8n/i.test(base(b)))) // named like a workflow first
    .slice(0, MAX_JSON_PROBES);
  for (const path of jsons) {
    const kept = n8n(await readText(file, path));
    if (kept) manifests.push(`${path}:\n${cut(kept, MAX_MANIFEST_CHARS).s}`);
  }

  const head = `Bundle: ${file.name}`;
  const manifestText = manifests.length ? `Manifests:\n${manifests.join('\n\n')}` : '';
  const readmePath = rootMost(paths, (n) => /^readme(\.(md|markdown|txt))?$/i.test(n));
  let readmeText = '';
  if (readmePath) {
    const room = MAX_ASSET_IMPORT_CHARS - cps(head).length - cps(manifestText).length - MIN_TREE_CHARS - 40;
    const raw = (await readText(file, readmePath)).normalize('NFC').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const c = cut(raw, Math.max(0, Math.min(MAX_README_CHARS, room)));
    truncated ||= c.cut;
    if (c.s) readmeText = `${readmePath}:\n${c.s}`;
  }

  // The tree fills what is left, shallow paths first.
  const treeHead = `Files (${paths.length} files, shallowest first):`;
  let room = MAX_ASSET_IMPORT_CHARS - [head, manifestText, readmeText, treeHead].reduce((n, s) => n + cps(s).length + 2, 0) - 30;
  const shown: string[] = [];
  for (const p of paths.slice(0, MAX_TREE_PATHS)) {
    const need = cps(p).length + 1;
    if (need > room) break;
    shown.push(p);
    room -= need;
  }
  if (shown.length < paths.length) {
    truncated = true;
    shown.push(`… ${paths.length - shown.length} more`);
  }

  const all = [head, `${treeHead}\n${shown.join('\n')}`, manifestText, readmeText].filter(Boolean).join('\n\n').normalize('NFC');
  const final = cut(all, MAX_ASSET_IMPORT_CHARS);
  return { text: final.s, chars: cps(final.s).length, truncated: truncated || final.cut, files: paths.length };
}
