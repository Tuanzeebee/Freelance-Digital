// node --test scripts/verify_asset.test.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

import { eventHash, fileRoot, hashBundle, merkleRoot } from './verify_asset.mjs';

const SCRIPT = fileURLToPath(new URL('./verify_asset.mjs', import.meta.url));
const TESTDATA = fileURLToPath(new URL('../services/asset-service/internal/evidence/testdata/', import.meta.url));
const vectors = (f) => JSON.parse(readFileSync(join(TESTDATA, f), 'utf8'));
const sha = (...b) => createHash('sha256').update(Buffer.concat(b)).digest();
const b64u = (b) => Buffer.from(b).toString('base64url');
const ASSET = '5c0b6a52-2f1e-4f53-9f0a-6b1c5b2d7e11';

function zip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [n, d] of files) {
    const name = Buffer.from(n);
    const data = Buffer.from(d);
    const body = deflateRawSync(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(0x0314, 4); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE((0o100644 << 16) >>> 0, 38); ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, body);
    central.push(ch, name);
    offset += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const GOLDEN = [['README.md', '# Kit\n'], ['src/app.ts', 'export const x = 1\n'], ['src/b/c.go', 'package c\n']];
const GOLDEN_HASH = '8acefd30dc858517a9db2c684c29de0540436636d1927c0f9b36e6c2372e5997';

describe('golden vectors', () => {
  it('event hash', () => { for (const c of vectors('eventhash.json').cases) assert.equal(eventHash(c.prev, c.jws), c.event_hash); });
  it('merkle root', () => {
    for (const v of vectors('merkle.json')) assert.equal(merkleRoot(Array.from({ length: v.n }, (_, i) => sha(Buffer.from([i])))).toString('hex'), v.root);
  });
  it('file root', () => {
    for (const c of vectors('fileroot.json').cases) {
      assert.equal(fileRoot(c.files.map(([n, d]) => ({ name: Buffer.from(n), size: Buffer.byteLength(d), sha: sha(Buffer.from(d)) }))), c.root, c.name);
    }
  });
  it('content hash of a bundle, as Go recorded it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'va-'));
    writeFileSync(join(dir, 'a.zip'), zip([...GOLDEN].reverse()));
    assert.equal((await hashBundle(join(dir, 'a.zip'))).contentHash, GOLDEN_HASH);
  });
});

// ---- end to end against a fake API + RPC

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const raw = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
const kid = sha(raw).toString('hex').slice(0, 16);
const FROM = '0x00000000000000000000000000000000000000aa';
const TX = `0x${'ab'.repeat(32)}`;

function receipts(contentHash, root) {
  let prev = '';
  const list = ['L1_INTEGRITY', 'L2_CHECKS'].map((level, i) => {
    const claims = { v: 1, jti: `j${i}`, iss: 'prova/asset-worker', iat: 1, level, prev, checks: [], not_checked: [], runner: { name: 'asset-worker', build: 't' },
      subject: { asset_id: ASSET, version: 1, content_hash: contentHash, file_root: root, file_count: 3 } };
    const signing = `${b64u(JSON.stringify({ alg: 'EdDSA', typ: 'prova-evidence+jwt', kid }))}.${b64u(JSON.stringify(claims))}`;
    const jws = `${signing}.${b64u(sign(null, Buffer.from(signing), privateKey))}`;
    const r = { id: `r${i}`, level, seq: i + 1, jws, prev_hash: prev, event_hash: eventHash(prev, jws), created_at: '', anchor: null };
    prev = r.event_hash;
    return r;
  });
  const leaves = list.map((r) => sha(Buffer.from([0]), Buffer.from(r.event_hash, 'hex')));
  const mroot = sha(Buffer.from([1]), ...leaves).toString('hex');
  list.forEach((r, i) => { r.anchor = { status: 'anchored', merkle_root: mroot, leaf_index: i, leaf_count: 2, chain_id: 43113, tx_hash: TX, anchored_by: FROM,
    proof: [{ hash: leaves[1 - i].toString('hex'), side: i ? 'left' : 'right' }] }; });
  return { list, mroot };
}

let server;
let base;
let state; // what the fake serves this test
const dir = mkdtempSync(join(tmpdir(), 'va-'));
const bundle = join(dir, 'bundle.zip');
const other = join(dir, 'other.zip');

before(async () => {
  writeFileSync(bundle, zip(GOLDEN));
  writeFileSync(other, zip([['README.md', '# Kit!\n']]));
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const send = (data) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
      if (req.method === 'POST') { // JSON-RPC
        const { method } = JSON.parse(body);
        return send({ jsonrpc: '2.0', id: 1, result: { eth_chainId: '0xa869', eth_getTransactionByHash: { input: `0x${state.txRoot}`, from: FROM }, eth_getTransactionReceipt: { status: '0x1' } }[method] });
      }
      if (req.url.endsWith('/receipt-keys')) return send({ success: true, data: { keys: [{ kid, kty: 'OKP', crv: 'Ed25519', x: b64u(raw) }] } });
      if (req.url.endsWith(`/${ASSET}/receipts`)) return send({ success: true, data: { scheme: '', receipts: state.list } });
      res.statusCode = 404;
      send({ success: false, error: { message: 'not found' } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function fresh() {
  const b = await hashBundle(bundle);
  const { list, mroot } = receipts(b.contentHash, b.fileRoot);
  state = { list, txRoot: mroot };
  return state;
}

const run = (...extra) => new Promise((resolve) => {
  execFile(process.execPath, [SCRIPT, ASSET, '--api', base, '--rpc', base, '--anchor', FROM, ...extra], (err, stdout) => resolve({ code: err ? err.code : 0, out: stdout }));
});

describe('verify_asset.mjs', () => {
  it('verified: exit 0, with the downloaded bundle matching', async () => {
    await fresh();
    const r = await run('--file', bundle);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /bundle: matches/);
  });

  it('another file: exit 1', async () => {
    await fresh();
    assert.equal((await run('--file', other)).code, 1);
  });

  it('tampered JWS payload (hash recomputed): exit 1', async () => {
    const s = await fresh();
    const [h, , sig] = s.list[0].jws.split('.');
    const claims = JSON.parse(Buffer.from(s.list[0].jws.split('.')[1], 'base64url'));
    claims.subject.content_hash = 'ee'.repeat(32);
    s.list[0].jws = `${h}.${b64u(JSON.stringify(claims))}.${sig}`;
    s.list[0].event_hash = eventHash('', s.list[0].jws);
    const r = await run();
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /signature does not verify/);
  });

  it('broken chain: exit 1', async () => {
    const s = await fresh();
    s.list[1].prev_hash = 'ff'.repeat(32);
    assert.match((await run()).out, /chain broken/);
    assert.equal((await run()).code, 1);
  });

  it('wrong Merkle root on chain: exit 1', async () => {
    const s = await fresh();
    s.txRoot = '22'.repeat(32);
    const r = await run();
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /does not carry the Merkle root/);
  });

  it('not anchored yet: exit 2', async () => {
    const s = await fresh();
    s.list.forEach((x) => { x.anchor = null; });
    assert.equal((await run()).code, 2);
  });

  it('API down: exit 2', async () => {
    await fresh();
    const r = await new Promise((resolve) => execFile(process.execPath, [SCRIPT, ASSET, '--api', 'http://127.0.0.1:9'], (err, stdout) => resolve({ code: err?.code ?? 0, out: stdout })));
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /Could not check/);
  });
});
