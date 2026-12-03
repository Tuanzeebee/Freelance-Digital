// Checks an asset's evidence receipts (GET /assets/:id/receipts) in the browser, without trusting
// Prova for anything but the data under test. Same scheme as services/asset-service/internal/evidence:
//   1. chain      event_hash = sha256(prev_hash || sha256(jws)); the signed "prev" names the same prev_hash
//   2. signature  compact EdDSA JWS, kid = first 16 hex of sha256(public key), keys from GET /assets/receipt-keys
//   3. anchor     Merkle path to the anchored root and the anchor tx (lib/verifyProof.ts, the order/case proof check)
// A browser without Ed25519 in WebCrypto gets "unsupported", never a pass or a fail.
import { checkTx, merkleRoot, type ProofStep, type Rpc } from './verifyProof';
import type { Check } from './verification';
import { sha256, toHex } from './bundleHash';

export interface ReceiptAnchor {
  status: string; // pending | anchored | failed
  merkle_root: string;
  leaf_index: number;
  leaf_count: number;
  proof: ProofStep[];
  chain_id?: number;
  tx_hash?: string;
  block_number?: number;
  anchored_by?: string;
  explorer_url?: string;
}
export interface PublicReceipt {
  id: string; level: string; seq: number; jws: string; prev_hash: string; event_hash: string; created_at: string; anchor: ReceiptAnchor | null;
}
export interface ReceiptKey { kid: string; kty: string; crv: string; x: string }
export interface ReceiptClaims {
  v: number; jti: string; iss: string; iat: number; level: string;
  subject: { asset_id: string; version: number; content_hash: string; file_root?: string; file_count?: number; size_bytes?: number; onchain?: unknown };
  checks: Check[]; not_checked: string[]; runner: { name: string; build: string }; prev: string;
}

export type ReceiptState = 'ok' | 'pending' | 'bad' | 'unsupported';
/** Why a receipt is not ok; the UI turns each into a sentence. */
export type ReceiptReason = 'chain_broken' | 'bad_format' | 'unknown_key' | 'bad_signature' | 'wrong_subject' | 'proof_mismatch' | 'anchor_tx' | 'no_ed25519';
export interface ReceiptVerdict {
  id: string; seq: number; level: string; state: ReceiptState; reason?: ReceiptReason; detail?: string;
  claims?: ReceiptClaims; tx?: string; explorer?: string;
}
export interface ReceiptsVerdict {
  receipts: ReceiptVerdict[];
  verdict: 'verified' | 'pending' | 'unsupported' | 'failed' | 'none';
}

const ISSUER = 'prova/asset-worker';
const enc = new TextEncoder();
const unhex = (s: string) => Uint8Array.from((s.replace(/^0x/, '').match(/../g) ?? []).map((b) => parseInt(b, 16)));
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));

/** event_hash of a receipt given the previous one's (hex, "" for the first). */
export const eventHash = (prevHex: string, jws: string) => toHex(sha256(unhex(prevHex), sha256(enc.encode(jws))));

/** Imports the published keys; null when this browser has no Ed25519. A key whose kid is not its hash is dropped. */
export async function importKeys(keys: ReceiptKey[]): Promise<Map<string, CryptoKey> | null> {
  const out = new Map<string, CryptoKey>();
  for (const k of keys) {
    if (k.kty !== 'OKP' || k.crv !== 'Ed25519') continue;
    const raw = b64u(k.x);
    if (toHex(sha256(raw)).slice(0, 16) !== k.kid) continue;
    try {
      out.set(k.kid, await crypto.subtle.importKey('raw', raw, { name: 'Ed25519' }, false, ['verify']));
    } catch {
      return null; // NotSupportedError: no Ed25519 in this browser
    }
  }
  return out;
}

const json = (part: string) => JSON.parse(new TextDecoder().decode(b64u(part)));

async function signature(r: PublicReceipt, keys: Map<string, CryptoKey> | null, assetId: string): Promise<Pick<ReceiptVerdict, 'state' | 'reason' | 'claims'>> {
  const parts = r.jws.split('.');
  let header: { alg?: string; typ?: string; kid?: string };
  let claims: ReceiptClaims;
  try {
    if (parts.length !== 3) throw new Error();
    [header, claims] = [json(parts[0]), json(parts[1])];
  } catch {
    return { state: 'bad', reason: 'bad_format' };
  }
  if (header.alg !== 'EdDSA' || header.typ !== 'prova-evidence+jwt') return { state: 'bad', reason: 'bad_format' };
  if (!keys) return { state: 'unsupported', reason: 'no_ed25519' };
  const key = keys.get(header.kid ?? '');
  if (!key) return { state: 'bad', reason: 'unknown_key' };
  const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key, b64u(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
  if (!ok) return { state: 'bad', reason: 'bad_signature' };
  if (claims.iss !== ISSUER || claims.level !== r.level || claims.subject?.asset_id !== assetId) return { state: 'bad', reason: 'wrong_subject', claims };
  if ((claims.prev ?? '') !== r.prev_hash) return { state: 'bad', reason: 'chain_broken', claims };
  return { state: 'ok', claims };
}

/** Checks every receipt of one asset, in chain order. keys: null when Ed25519 is unavailable (see importKeys). */
export async function verifyReceipts(list: PublicReceipt[], keys: Map<string, CryptoKey> | null, assetId: string, rpc: Rpc, anchorAddress?: string): Promise<ReceiptsVerdict> {
  const out: ReceiptVerdict[] = [];
  const txs = new Map<string, Promise<string>>();
  let prev = '';
  for (const r of [...list].sort((a, b) => a.seq - b.seq)) {
    const base = { id: r.id, seq: r.seq, level: r.level };
    const linked = r.prev_hash === prev && eventHash(prev, r.jws) === r.event_hash.toLowerCase();
    prev = r.event_hash.toLowerCase();
    if (!linked) { out.push({ ...base, state: 'bad', reason: 'chain_broken' }); continue; }
    const sig = await signature(r, keys, assetId);
    if (sig.state === 'bad') { out.push({ ...base, ...sig }); continue; }
    const a = r.anchor;
    if (!a || a.status !== 'anchored' || !a.tx_hash) { out.push({ ...base, ...sig, state: sig.state === 'ok' ? 'pending' : sig.state }); continue; }
    if (merkleRoot(unhex(r.event_hash), a.proof) !== a.merkle_root.toLowerCase().replace(/^0x/, '')) {
      out.push({ ...base, ...sig, state: 'bad', reason: 'proof_mismatch' });
      continue;
    }
    const anchor = { status: a.status, merkle_root: a.merkle_root.replace(/^0x/, ''), proof: a.proof, chain_id: a.chain_id ?? 0, tx_hash: a.tx_hash, anchored_by: a.anchored_by ?? '' };
    if (!txs.has(a.tx_hash)) txs.set(a.tx_hash, checkTx(rpc, anchor, anchorAddress));
    const why = await txs.get(a.tx_hash)!;
    out.push({ ...base, ...sig, state: why ? 'bad' : sig.state, reason: why ? 'anchor_tx' : sig.reason, detail: why || undefined, tx: a.tx_hash, explorer: a.explorer_url });
  }
  const has = (s: ReceiptState) => out.some((e) => e.state === s);
  const verdict = !out.length ? 'none' : has('bad') ? 'failed' : has('unsupported') ? 'unsupported' : has('pending') ? 'pending' : 'verified';
  return { receipts: out, verdict };
}

/** The latest receipt of a level whose signature checked out, for comparing with a downloaded bundle. */
export const latestClaims = (v: ReceiptsVerdict, level: string) =>
  [...v.receipts].reverse().find((r) => r.level === level && (r.state === 'ok' || r.state === 'pending'))?.claims;
