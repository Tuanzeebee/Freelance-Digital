// @vitest-environment node
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

import eventhash from '../../../services/asset-service/internal/evidence/testdata/eventhash.json';
import golden from '../../../services/asset-service/internal/evidence/testdata/jws.json';

import { eventHash, importKeys, latestClaims, verifyReceipts, type PublicReceipt, type ReceiptKey } from './evidenceVerify';
import type { Rpc } from './verifyProof';

const ASSET = '5c0b6a52-2f1e-4f53-9f0a-6b1c5b2d7e11';
const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const sha = (...b: Buffer[]) => createHash('sha256').update(Buffer.concat(b)).digest();

const goldenKey: ReceiptKey = { kid: golden.kid, kty: 'OKP', crv: 'Ed25519', x: b64u(Buffer.from(golden.public_key, 'base64')) };
const noRpc: Rpc = async () => { throw new Error('no rpc in this test'); };

// A fresh signer, to make chains and batches the golden vector does not cover.
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const raw = Buffer.from(publicKey.export({ format: 'jwk' }).x!, 'base64url');
const kid = sha(raw).toString('hex').slice(0, 16);
const key: ReceiptKey = { kid, kty: 'OKP', crv: 'Ed25519', x: b64u(raw) };

function jwsOf(claims: object, k = kid) {
  const signing = `${b64u(JSON.stringify({ alg: 'EdDSA', typ: 'prova-evidence+jwt', kid: k }))}.${b64u(JSON.stringify(claims))}`;
  return `${signing}.${b64u(sign(null, Buffer.from(signing), privateKey))}`;
}

function chain(levels = ['L1_INTEGRITY', 'L2_CHECKS']): PublicReceipt[] {
  let prev = '';
  return levels.map((level, i) => {
    const jws = jwsOf({ v: 1, jti: `j${i}`, iss: 'prova/asset-worker', iat: 1, level, prev,
      subject: { asset_id: ASSET, version: 1, content_hash: 'ab'.repeat(32), file_root: 'cd'.repeat(32) }, checks: [], not_checked: [], runner: { name: 'asset-worker', build: 't' } });
    const r: PublicReceipt = { id: `r${i}`, level, seq: i + 1, jws, prev_hash: prev, event_hash: eventHash(prev, jws), created_at: '', anchor: null };
    prev = r.event_hash;
    return r;
  });
}

/** Anchors a two-receipt chain in one batch and returns an RPC that serves the tx. */
function anchored(list: PublicReceipt[], txInput?: string) {
  const leaf = (h: string) => sha(Buffer.from([0]), Buffer.from(h, 'hex'));
  const [l0, l1] = list.map((r) => leaf(r.event_hash));
  const root = sha(Buffer.from([1]), l0, l1).toString('hex');
  const tx = `0x${'ab'.repeat(32)}`;
  const from = '0x00000000000000000000000000000000000000aa';
  list.forEach((r, i) => {
    r.anchor = { status: 'anchored', merkle_root: root, leaf_index: i, leaf_count: 2, chain_id: 43113, tx_hash: tx, anchored_by: from,
      proof: [{ hash: (i ? l0 : l1).toString('hex'), side: i ? 'left' : 'right' }], explorer_url: `https://x/tx/${tx}` };
  });
  const rpc: Rpc = async (method) => ({
    eth_chainId: '0xa869',
    eth_getTransactionByHash: { input: txInput ?? `0x${root}`, from },
    eth_getTransactionReceipt: { status: '0x1' },
  } as Record<string, unknown>)[method];
  return { rpc, from };
}

afterEach(() => vi.restoreAllMocks());

describe('eventHash', () => {
  it('matches the Go vectors', () => {
    for (const c of eventhash.cases) expect(eventHash(c.prev, c.jws)).toBe(c.event_hash);
  });
});

describe('verifyReceipts', () => {
  it('verifies the Go-signed golden receipt (not anchored yet: pending)', async () => {
    const keys = await importKeys([goldenKey]);
    const r: PublicReceipt = { id: 'g', level: 'L2_CHECKS', seq: 1, jws: golden.jws, prev_hash: '', event_hash: eventHash('', golden.jws), created_at: '', anchor: null };
    const v = await verifyReceipts([r], keys, ASSET, noRpc);
    expect(v.verdict).toBe('pending');
    expect(v.receipts[0].claims?.subject.file_root).toBe('cd'.repeat(32));
  });

  it('a chain anchored on chain: verified, and the latest L1 claims are returned', async () => {
    const list = chain();
    const { rpc, from } = anchored(list);
    const v = await verifyReceipts(list, await importKeys([key]), ASSET, rpc, from);
    expect(v.receipts.map((r) => r.state)).toEqual(['ok', 'ok']);
    expect(v.verdict).toBe('verified');
    expect(latestClaims(v, 'L1_INTEGRITY')?.subject.content_hash).toBe('ab'.repeat(32));
  });

  it('an edited payload with a recomputed hash fails the signature', async () => {
    const [r] = chain(['L1_INTEGRITY']);
    const [h, , s] = r.jws.split('.');
    const claims = JSON.parse(Buffer.from(r.jws.split('.')[1], 'base64url').toString());
    claims.subject.content_hash = 'ee'.repeat(32);
    r.jws = `${h}.${b64u(JSON.stringify(claims))}.${s}`;
    r.event_hash = eventHash('', r.jws);
    const v = await verifyReceipts([r], await importKeys([key]), ASSET, noRpc);
    expect(v.receipts[0]).toMatchObject({ state: 'bad', reason: 'bad_signature' });
    expect(v.verdict).toBe('failed');
  });

  it('a broken chain fails: wrong prev_hash, or a stored event hash that does not match', async () => {
    const keys = await importKeys([key]);
    const a = chain();
    a[1].prev_hash = 'ff'.repeat(32);
    expect((await verifyReceipts(a, keys, ASSET, noRpc)).receipts[1].reason).toBe('chain_broken');
    const b = chain();
    b[0].event_hash = 'ff'.repeat(32);
    expect((await verifyReceipts(b, keys, ASSET, noRpc)).receipts.map((r) => r.reason)).toEqual(['chain_broken', 'chain_broken']);
  });

  it('a receipt of another asset or by an unpublished key fails', async () => {
    const list = chain(['L1_INTEGRITY']);
    expect((await verifyReceipts(list, await importKeys([key]), 'another', noRpc)).receipts[0].reason).toBe('wrong_subject');
    expect((await verifyReceipts(list, await importKeys([goldenKey]), ASSET, noRpc)).receipts[0].reason).toBe('unknown_key');
  });

  it('drops a published key whose kid is not its hash', async () => {
    expect((await importKeys([{ ...key, kid: '0000000000000000' }]))!.size).toBe(0);
  });

  it('a Merkle path to another root fails', async () => {
    const list = chain();
    const { rpc } = anchored(list);
    list[0].anchor!.merkle_root = '11'.repeat(32);
    expect((await verifyReceipts(list, await importKeys([key]), ASSET, rpc)).receipts[0].reason).toBe('proof_mismatch');
  });

  it('an anchor tx that does not carry the root fails', async () => {
    const list = chain();
    const { rpc } = anchored(list, `0x${'22'.repeat(32)}`);
    const v = await verifyReceipts(list, await importKeys([key]), ASSET, rpc);
    expect(v.receipts[0]).toMatchObject({ state: 'bad', reason: 'anchor_tx' });
  });

  it('without Ed25519 in WebCrypto: unsupported, never ok or failed', async () => {
    vi.spyOn(crypto.subtle, 'importKey').mockRejectedValue(new DOMException('Ed25519', 'NotSupportedError'));
    const keys = await importKeys([key]);
    expect(keys).toBeNull();
    const list = chain();
    const { rpc } = anchored(list);
    const v = await verifyReceipts(list, keys, ASSET, rpc);
    expect(v.receipts.map((r) => r.state)).toEqual(['unsupported', 'unsupported']);
    expect(v.verdict).toBe('unsupported');
  });

  it('no receipts: none', async () => {
    expect((await verifyReceipts([], new Map(), ASSET, noRpc)).verdict).toBe('none');
  });
});
