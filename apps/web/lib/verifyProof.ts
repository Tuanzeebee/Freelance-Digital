// In-browser twin of services/{escrow,dispute}-service/scripts/verify_proof.py:
// checks an order's or a case's public proof without trusting the platform for
// anything but the data under test.
//   1. hash chain   event_hash = sha256(prev_event_hash || canonical_json(event))
//   2. Merkle path  leaf = sha256(0x00 || event_hash), node = sha256(0x01 || l || r)
//   3. chain        the anchor tx (read from the RPC you choose) is mined, succeeded,
//                   carries exactly the Merkle root as data, and was sent by the anchor address.
import { bytesToHex, concat, hexToBytes, sha256, toBytes } from 'viem';

export interface ProofStep { hash: string; side: 'left' | 'right' }
export interface ProofAnchor {
  status: string;
  merkle_root: string;
  proof: ProofStep[] | null;
  chain_id: number;
  tx_hash: string;
  anchored_by: string;
  explorer_url?: string;
}
export interface ProofEvent {
  seq: number;
  from_status: string;
  to_status: string;
  created_at: string;
  event_hash: string;
  anchor: ProofAnchor | null;
  // escrow orders
  actor?: string;
  evidence_hash?: string;
  // dispute cases
  action?: string;
  actor_role?: string;
  payload_hash?: string;
  public_summary?: string;
}
export interface Proof { order_id?: string; case_id?: string; case_no?: string; events: ProofEvent[] }

export type EventResult = { seq: number; label: string; state: 'ok' | 'pending' | 'bad'; reason?: string; tx?: string; explorer?: string };
export interface Verdict { events: EventResult[]; verdict: 'verified' | 'pending' | 'failed' }

/** Go's encoding/json: compact, UTF-8 kept, and <, >, &, U+2028, U+2029 escaped. */
export function goJSON(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** The canonical bytes each service hashes (same field order as its Go struct). */
export function canonical(p: Proof, ev: ProofEvent): Uint8Array {
  const obj = p.case_id
    ? { case_id: p.case_id, seq: ev.seq, from_status: ev.from_status, to_status: ev.to_status, action: ev.action,
        actor_role: ev.actor_role, payload_hash: ev.payload_hash, public_summary: ev.public_summary, created_at: ev.created_at }
    : { order_id: p.order_id, seq: ev.seq, from_status: ev.from_status, to_status: ev.to_status, actor: ev.actor,
        evidence_hash: ev.evidence_hash, created_at: ev.created_at };
  return toBytes(goJSON(obj));
}

const h = (b: Uint8Array) => sha256(b, 'bytes');
const unhex = (s: string) => hexToBytes(`0x${s.replace(/^0x/, '')}`);

export function merkleRoot(eventHash: Uint8Array, proof: ProofStep[] | null): string {
  let x = h(concat([new Uint8Array([0]), eventHash]));
  for (const step of proof ?? []) {
    const sib = unhex(step.hash);
    x = h(concat([new Uint8Array([1]), ...(step.side === 'left' ? [sib, x] : [x, sib])]));
  }
  return bytesToHex(x).slice(2);
}

export type Rpc = (method: string, params: unknown[]) => Promise<unknown>;

export function httpRpc(url: string): Rpc {
  return async (method, params) => {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    const j = await res.json();
    if (j.error) throw new Error(`${method}: ${j.error.message ?? JSON.stringify(j.error)}`);
    return j.result;
  };
}

/** Why the anchor tx does not prove the root, or '' when it does. */
export async function checkTx(rpc: Rpc, a: ProofAnchor, anchorAddress?: string): Promise<string> {
  try {
    if (parseInt(String(await rpc('eth_chainId', [])), 16) !== a.chain_id) return `RPC is not chain ${a.chain_id}`;
    const tx = (await rpc('eth_getTransactionByHash', [a.tx_hash])) as { input?: string; data?: string; from: string } | null;
    const rcpt = (await rpc('eth_getTransactionReceipt', [a.tx_hash])) as { status?: string } | null;
    if (!tx || !rcpt) return `tx ${a.tx_hash} not found on chain`;
    if (rcpt.status !== '0x1') return `tx ${a.tx_hash} reverted`;
    if ((tx.input ?? tx.data ?? '').toLowerCase() !== `0x${a.merkle_root.toLowerCase()}`) return `tx ${a.tx_hash} does not carry the Merkle root`;
    const from = tx.from.toLowerCase();
    if (from !== a.anchored_by.toLowerCase()) return `tx sender ${from} is not the recorded anchor address`;
    if (anchorAddress && from !== anchorAddress.toLowerCase()) return `tx sender ${from} is not the published anchor address ${anchorAddress}`;
    return '';
  } catch (e) {
    return `cannot read tx ${a.tx_hash}: ${(e as Error).message}`;
  }
}

export async function verifyProof(p: Proof, rpc: Rpc, anchorAddress?: string): Promise<Verdict> {
  const out: EventResult[] = [];
  const txs = new Map<string, Promise<string>>();
  let prev = new Uint8Array();
  for (const ev of p.events) {
    const label = ev.action ?? `${ev.from_status} → ${ev.to_status}`;
    const stored = unhex(ev.event_hash);
    const intact = bytesToHex(h(concat([prev, canonical(p, ev)]))) === bytesToHex(stored);
    prev = stored;
    if (!intact) { out.push({ seq: ev.seq, label, state: 'bad', reason: 'content does not match its hash (history edited)' }); continue; }
    const a = ev.anchor;
    if (!a || a.status !== 'ANCHORED') { out.push({ seq: ev.seq, label, state: 'pending' }); continue; }
    if (merkleRoot(stored, a.proof) !== a.merkle_root.toLowerCase()) {
      out.push({ seq: ev.seq, label, state: 'bad', reason: 'Merkle path does not lead to the anchored root' });
      continue;
    }
    if (!txs.has(a.tx_hash)) txs.set(a.tx_hash, checkTx(rpc, a, anchorAddress));
    const why = await txs.get(a.tx_hash)!;
    out.push({ seq: ev.seq, label, state: why ? 'bad' : 'ok', reason: why || undefined, tx: a.tx_hash, explorer: a.explorer_url });
  }
  const verdict = out.some((e) => e.state === 'bad') ? 'failed' : out.some((e) => e.state === 'pending') ? 'pending' : 'verified';
  return { events: out, verdict };
}
