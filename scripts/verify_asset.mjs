#!/usr/bin/env node
// Independently verify a Prova asset's evidence receipts, and optionally a bundle you downloaded.
// Node 20+, standard library only. Trusts nothing from Prova except the data it checks:
//
//   1. chain      event_hash = sha256(prev_hash || sha256(jws)); the signed "prev" names the same prev_hash
//   2. signature  compact EdDSA JWS; kid = first 16 hex of sha256(public key) from GET /assets/receipt-keys
//   3. anchor     leaf = sha256(0x00 || event_hash), node = sha256(0x01 || l || r); the anchor tx (via your own
//                 RPC) is mined, succeeded, carries exactly the Merkle root as data, and was sent by the anchor address
//   4. --file     the zip's content hash and file root equal the ones in the latest signed integrity receipt
//
//   node scripts/verify_asset.mjs <asset-id> [--file bundle.zip] [--api https://provaspace.app] [--rpc URL] [--anchor 0x…]
//
// Exit 0: verified. 1: something does not match (edited receipt, broken chain, wrong root, bad tx, other file).
// 2: could not check (API or RPC unreachable, no receipts, or receipts not anchored yet: try after the next round).
import { createHash, createPublicKey, verify } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createInflateRaw } from 'node:zlib';

const FUJI_RPC = 'https://api.avax-test.network/ext/bc/C/rpc';
const ISSUER = 'prova/asset-worker';

export const sha256 = (...parts) => parts.reduce((h, p) => h.update(p), createHash('sha256')).digest();
const hex = (s) => Buffer.from((s ?? '').replace(/^0x/, ''), 'hex');
const u64be = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };

export const eventHash = (prevHex, jws) => sha256(hex(prevHex), sha256(Buffer.from(jws))).toString('hex');

export function merkleRoot(hashes) {
  let level = hashes.map((h) => sha256(Buffer.from([0]), h));
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? sha256(Buffer.from([1]), level[i], level[i + 1]) : level[i]);
    level = next;
  }
  return level[0] ?? Buffer.alloc(32);
}

export function rootFromProof(eventHashHex, proof) {
  let x = sha256(Buffer.from([0]), hex(eventHashHex));
  for (const s of proof ?? []) x = s.side === 'left' ? sha256(Buffer.from([1]), hex(s.hash), x) : sha256(Buffer.from([1]), x, hex(s.hash));
  return x.toString('hex');
}

// ---- bundle: same canonical hashes as asset-worker (internal/usecase/zip.go, internal/evidence/fileroot.go)

export function fileRoot(files) {
  const sorted = [...files].sort((a, b) => Buffer.compare(a.name, b.name));
  return merkleRoot(sorted.map((f) => sha256(Buffer.from('prova-file-v1'), Buffer.from([0]), f.name, Buffer.from([0]), u64be(f.size), f.sha))).toString('hex');
}

async function centralDirectory(fh, size) {
  const read = async (pos, len) => { const b = Buffer.alloc(len); const { bytesRead } = await fh.read(b, 0, len, pos); return b.subarray(0, bytesRead); };
  const tailStart = Math.max(0, size - 22 - 0xffff);
  const tail = await read(tailStart, size - tailStart);
  const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('not a zip file');
  let [count, cdSize, cdOffset] = [tail.readUInt16LE(eocd + 10), tail.readUInt32LE(eocd + 12), tail.readUInt32LE(eocd + 16)];
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    if (eocd < 20 || tail.readUInt32LE(eocd - 20) !== 0x07064b50) throw new Error('zip64 locator missing');
    const rec = await read(Number(tail.readBigUInt64LE(eocd - 12)), 56);
    if (rec.readUInt32LE(0) !== 0x06064b50) throw new Error('zip64 directory missing');
    [count, cdSize, cdOffset] = [Number(rec.readBigUInt64LE(32)), Number(rec.readBigUInt64LE(40)), Number(rec.readBigUInt64LE(48))];
  }
  const cd = await read(cdOffset, cdSize);
  const out = [];
  for (let p = 0, n = 0; n < count; n++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central directory');
    const creator = cd.readUInt16LE(p + 4) >> 8;
    const [nameLen, extraLen, commentLen] = [cd.readUInt16LE(p + 28), cd.readUInt16LE(p + 30), cd.readUInt16LE(p + 32)];
    const ext = cd.readUInt32LE(p + 38);
    const e = { name: cd.subarray(p + 46, p + 46 + nameLen), flags: cd.readUInt16LE(p + 8), method: cd.readUInt16LE(p + 10),
      csize: cd.readUInt32LE(p + 20), usize: cd.readUInt32LE(p + 24), offset: cd.readUInt32LE(p + 42) };
    for (let x = p + 46 + nameLen, end = x + extraLen; x + 4 <= end; x += 4 + cd.readUInt16LE(x + 2)) {
      if (cd.readUInt16LE(x) !== 1) continue;
      let q = x + 4;
      if (e.usize === 0xffffffff) { e.usize = Number(cd.readBigUInt64LE(q)); q += 8; }
      if (e.csize === 0xffffffff) { e.csize = Number(cd.readBigUInt64LE(q)); q += 8; }
      if (e.offset === 0xffffffff) e.offset = Number(cd.readBigUInt64LE(q));
    }
    p += 46 + nameLen + extraLen + commentLen;
    const dir = e.name.at(-1) === 0x2f || ((creator === 3 || creator === 19) && ((ext >>> 16) & 0xf000) === 0x4000)
      || ((creator === 0 || creator === 11 || creator === 14) && (ext & 0x10) !== 0);
    if (dir) continue;
    if (e.flags & 1) throw new Error(`${e.name} is password protected`);
    if (e.method !== 0 && e.method !== 8) throw new Error(`${e.name}: compression method ${e.method} is not used by Prova bundles`);
    const lh = await read(e.offset, 30);
    if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error('bad local header');
    e.start = e.offset + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
    out.push(e);
  }
  return out;
}

/** content_hash, file_root and file count of a zip on disk, streamed. */
export async function hashBundle(path) {
  const fh = await open(path, 'r');
  let entries;
  try {
    entries = await centralDirectory(fh, (await fh.stat()).size);
  } finally {
    await fh.close();
  }
  entries.sort((a, b) => Buffer.compare(a.name, b.name));
  const content = createHash('sha256');
  const files = [];
  for (const e of entries) {
    content.update(e.name).update(Buffer.from([0])).update(u64be(e.usize));
    const one = createHash('sha256');
    let size = 0;
    const raw = e.csize ? createReadStream(path, { start: e.start, end: e.start + e.csize - 1 }) : [];
    for await (const chunk of e.method === 8 ? (e.csize ? raw.pipe(createInflateRaw()) : []) : raw) {
      size += chunk.length;
      content.update(chunk);
      one.update(chunk);
    }
    if (size !== e.usize) throw new Error(`${e.name}: ${size} bytes, header says ${e.usize}`);
    files.push({ name: e.name, size, sha: one.digest() });
  }
  if (!files.length) throw new Error('no file entries');
  return { contentHash: content.digest('hex'), fileRoot: fileRoot(files), fileCount: files.length };
}

// ---- receipts

const b64u = (s) => Buffer.from(s, 'base64url');

/** {state: ok|pending|bad, why, claims} for one receipt; throws CannotCheck when the RPC cannot be read. */
export class CannotCheck extends Error {}

async function rpcCall(url, method, params) {
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  } catch (e) {
    throw new CannotCheck(`RPC ${url} unreachable: ${e.message}`);
  }
  const j = await res.json().catch(() => null);
  if (!j || j.error) throw new CannotCheck(`RPC ${method}: ${j?.error?.message ?? `HTTP ${res.status}`}`);
  return j.result;
}

async function checkTx(rpc, a, anchorAddress) {
  if (parseInt(await rpcCall(rpc, 'eth_chainId', []), 16) !== a.chain_id) throw new CannotCheck(`RPC is not chain ${a.chain_id}`);
  const tx = await rpcCall(rpc, 'eth_getTransactionByHash', [a.tx_hash]);
  const rcpt = await rpcCall(rpc, 'eth_getTransactionReceipt', [a.tx_hash]);
  if (!tx || !rcpt) return `tx ${a.tx_hash} not found on chain`;
  if (rcpt.status !== '0x1') return `tx ${a.tx_hash} reverted`;
  if ((tx.input ?? tx.data ?? '').toLowerCase() !== `0x${a.merkle_root.replace(/^0x/, '').toLowerCase()}`) return `tx ${a.tx_hash} does not carry the Merkle root`;
  const from = tx.from.toLowerCase();
  if (from !== (a.anchored_by ?? '').toLowerCase()) return `tx sender ${from} is not the recorded anchor address`;
  if (anchorAddress && from !== anchorAddress.toLowerCase()) return `tx sender ${from} is not the published anchor address ${anchorAddress}`;
  return '';
}

export function publicKeys(jwks) {
  const keys = new Map();
  for (const k of jwks) {
    if (k.kty !== 'OKP' || k.crv !== 'Ed25519' || sha256(b64u(k.x)).toString('hex').slice(0, 16) !== k.kid) continue;
    keys.set(k.kid, createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: k.x }, format: 'jwk' }));
  }
  return keys;
}

export async function verifyReceipts(list, keys, assetId, rpc, anchorAddress) {
  const out = [];
  const txs = new Map();
  let prev = '';
  for (const r of [...list].sort((a, b) => a.seq - b.seq)) {
    const res = { seq: r.seq, level: r.level };
    const linked = r.prev_hash === prev && eventHash(prev, r.jws) === r.event_hash.toLowerCase();
    prev = r.event_hash.toLowerCase();
    if (!linked) { out.push({ ...res, state: 'bad', why: 'chain broken: hash or prev_hash does not match' }); continue; }
    const [h, p, s] = r.jws.split('.');
    let header, claims;
    try { [header, claims] = [JSON.parse(b64u(h)), JSON.parse(b64u(p))]; } catch { out.push({ ...res, state: 'bad', why: 'not a JWS' }); continue; }
    const key = keys.get(header.kid);
    if (header.alg !== 'EdDSA' || header.typ !== 'prova-evidence+jwt' || !key) { out.push({ ...res, state: 'bad', why: `unknown key ${header.kid}` }); continue; }
    if (!s || !verify(null, Buffer.from(`${h}.${p}`), key, b64u(s))) { out.push({ ...res, state: 'bad', why: 'signature does not verify' }); continue; }
    if (claims.iss !== ISSUER || claims.level !== r.level || claims.subject?.asset_id !== assetId) { out.push({ ...res, state: 'bad', why: 'receipt is about something else' }); continue; }
    if ((claims.prev ?? '') !== r.prev_hash) { out.push({ ...res, state: 'bad', why: 'signed prev does not match the chain' }); continue; }
    const a = r.anchor;
    if (!a || a.status !== 'anchored' || !a.tx_hash) { out.push({ ...res, state: 'pending', claims }); continue; }
    if (rootFromProof(r.event_hash, a.proof) !== a.merkle_root.replace(/^0x/, '').toLowerCase()) { out.push({ ...res, state: 'bad', why: 'Merkle path does not lead to the anchored root' }); continue; }
    if (!txs.has(a.tx_hash)) txs.set(a.tx_hash, checkTx(rpc, a, anchorAddress));
    const why = await txs.get(a.tx_hash);
    out.push({ ...res, state: why ? 'bad' : 'ok', why, claims, tx: a.tx_hash });
  }
  return out;
}

// ---- CLI

async function getJSON(url) {
  let res;
  try {
    res = await fetch(url, { headers: { 'X-Client-Type': 'script' } });
  } catch (e) {
    throw new CannotCheck(`${url} unreachable: ${e.message}`);
  }
  const env = await res.json().catch(() => null);
  if (!res.ok || !env?.success) throw new CannotCheck(`${url}: ${env?.error?.message ?? `HTTP ${res.status}`}`);
  return env.data;
}

function args(argv) {
  const o = { api: 'https://provaspace.app', rpc: FUJI_RPC };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i].match(/^--(file|api|rpc|anchor)$/)?.[1];
    if (flag) o[flag] = argv[++i];
    else o.id = argv[i];
  }
  return o;
}

export async function main(argv) {
  const o = args(argv);
  if (!o.id) { console.error('usage: node scripts/verify_asset.mjs <asset-id> [--file bundle.zip] [--api URL] [--rpc URL] [--anchor 0x…]'); return 2; }
  try {
    const base = `${o.api.replace(/\/$/, '')}/api/v1/assets`;
    const [{ keys }, { receipts }] = [await getJSON(`${base}/receipt-keys`), await getJSON(`${base}/${o.id}/receipts`)];
    if (!receipts.length) { console.log('No receipts for this asset yet.'); return 2; }
    const results = await verifyReceipts(receipts, publicKeys(keys), o.id, o.rpc, o.anchor);
    for (const r of results) console.log(`#${r.seq} ${r.level}: ${r.state}${r.why ? ` (${r.why})` : ''}${r.tx ? ` tx ${r.tx}` : ''}`);
    let failed = results.some((r) => r.state === 'bad');
    if (o.file) {
      const l1 = [...results].reverse().find((r) => r.level === 'L1_INTEGRITY' && r.claims)?.claims;
      const b = await hashBundle(o.file).catch((e) => { console.log(`bundle: cannot read (${e.message})`); return null; });
      if (!b || !l1) {
        if (b) console.log('bundle: no signed integrity receipt to compare with');
        failed = true;
      } else {
        const same = b.contentHash === l1.subject.content_hash && b.fileRoot === l1.subject.file_root;
        console.log(`bundle: ${same ? 'matches' : 'DOES NOT MATCH'} the signed integrity receipt (content ${b.contentHash}, file root ${b.fileRoot}, ${b.fileCount} files)`);
        failed ||= !same;
      }
    }
    if (failed) { console.log('FAILED'); return 1; }
    if (results.some((r) => r.state === 'pending')) { console.log('Intact and signed; some receipts are not anchored yet. Try again after the next anchoring round.'); return 2; }
    console.log('VERIFIED');
    return 0;
  } catch (e) {
    if (e instanceof CannotCheck) { console.log(`Could not check: ${e.message}`); return 2; }
    throw e;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit(await main(process.argv.slice(2)));
