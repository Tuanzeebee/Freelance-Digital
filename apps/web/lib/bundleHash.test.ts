// @vitest-environment node
import { createHash, randomBytes } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import fileroot from '../../../services/asset-service/internal/evidence/testdata/fileroot.json';
import merkle from '../../../services/asset-service/internal/evidence/testdata/merkle.json';

import { BROWSER_MAX_BYTES, BundleError, Sha256, hashBundle, listBundle, merkleRootOf, toHex } from './bundleHash';

// ---- a minimal zip writer, enough to produce every layout Go's archive/zip accepts
interface ZFile { name: string | Buffer; data?: string | Buffer; method?: 0 | 8 | 12; flags?: number; creator?: number; ext?: number; dir?: boolean }

function makeZip(files: ZFile[], { zip64 = false } = {}): Blob {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.isBuffer(f.name) ? f.name : Buffer.from(f.name, 'utf8');
    const data = Buffer.from(f.data ?? '');
    const method = f.method ?? 8;
    const body = method === 8 ? deflateRawSync(data) : data;
    const flags = f.flags ?? 0;
    const dd = (flags & 8) !== 0; // sizes only in the data descriptor and the central directory
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(flags, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(dd ? 0 : body.length, 18); lh.writeUInt32LE(dd ? 0 : data.length, 22); lh.writeUInt16LE(name.length, 26);
    const desc = dd ? Buffer.alloc(16) : Buffer.alloc(0);
    if (dd) { desc.writeUInt32LE(0x08074b50, 0); desc.writeUInt32LE(body.length, 8); desc.writeUInt32LE(data.length, 12); }
    locals.push(lh, name, body, desc);
    const extra = zip64 ? Buffer.alloc(28) : Buffer.alloc(0);
    if (zip64) { extra.writeUInt16LE(1, 0); extra.writeUInt16LE(24, 2); extra.writeBigUInt64LE(BigInt(data.length), 4); extra.writeBigUInt64LE(BigInt(body.length), 12); extra.writeBigUInt64LE(BigInt(offset), 20); }
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(((f.creator ?? 3) << 8) | 20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(flags, 8); ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(zip64 ? 0xffffffff : body.length, 20); ch.writeUInt32LE(zip64 ? 0xffffffff : data.length, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt16LE(extra.length, 30);
    ch.writeUInt32LE((f.ext ?? (f.dir ? 0o40755 << 16 : 0o100644 << 16)) >>> 0, 38); ch.writeUInt32LE(zip64 ? 0xffffffff : offset, 42);
    central.push(ch, name, extra);
    offset += lh.length + name.length + body.length + desc.length;
  }
  const cd = Buffer.concat(central);
  const tail: Buffer[] = [];
  if (zip64) {
    const rec = Buffer.alloc(56);
    rec.writeUInt32LE(0x06064b50, 0); rec.writeBigUInt64LE(BigInt(44), 4); rec.writeBigUInt64LE(BigInt(files.length), 24); rec.writeBigUInt64LE(BigInt(files.length), 32);
    rec.writeBigUInt64LE(BigInt(cd.length), 40); rec.writeBigUInt64LE(BigInt(offset), 48);
    const loc = Buffer.alloc(20);
    loc.writeUInt32LE(0x07064b50, 0); loc.writeBigUInt64LE(BigInt(offset + cd.length), 8); loc.writeUInt32LE(1, 16);
    tail.push(rec, loc);
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(zip64 ? 0xffff : files.length, 8); end.writeUInt16LE(zip64 ? 0xffff : files.length, 10);
  end.writeUInt32LE(zip64 ? 0xffffffff : cd.length, 12); end.writeUInt32LE(zip64 ? 0xffffffff : offset, 16);
  return new Blob([...locals, cd, ...tail, end]);
}

// Recorded from Go before PE-1 (services/asset-service/internal/usecase/zip_golden_test.go): on chain, must never move.
const GOLDEN: [string, [string, string][], string][] = [
  ['plain', [['README.md', '# Kit\n'], ['src/app.ts', 'export const x = 1\n'], ['src/b/c.go', 'package c\n']], '8acefd30dc858517a9db2c684c29de0540436636d1927c0f9b36e6c2372e5997'],
  ['backslash names', [['kit\\README.md', '# Kit'], ['kit\\src\\main.py', 'print(1)'], ['Kit/readme.md', 'x']], '665c2fbbc5bfaad3ab0fde2e9ba798c87187c00f05d94c275a8160e4b9ce9feb'],
  ['empty file', [['a.txt', ''], ['b.bin', '\x00\x01\x02']], 'e59605d0c226b26aac831edb10d24c185760ca1c2ee79c6fcf2cd269c95f506f'],
];

describe('Sha256', () => {
  it('matches node:crypto for every padding edge, fed in odd chunks', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 70_001]) {
      const data = randomBytes(n);
      const s = new Sha256();
      for (let i = 0; i < n; i += 37) s.update(data.subarray(i, i + 37));
      expect(toHex(s.digest()), `n=${n}`).toBe(createHash('sha256').update(data).digest('hex'));
    }
  });
});

describe('merkleRootOf', () => {
  it('matches the job-service vectors (leaves = sha256 of byte i)', () => {
    for (const v of merkle as { n: number; root: string }[]) {
      const leaves = Array.from({ length: v.n }, (_, i) => createHash('sha256').update(Buffer.from([i])).digest());
      expect(toHex(merkleRootOf(leaves)), `n=${v.n}`).toBe(v.root);
    }
  });
});

describe('hashBundle', () => {
  it('reproduces the content hashes Go recorded', async () => {
    for (const [name, files, want] of GOLDEN) {
      expect((await hashBundle(makeZip(files.map(([n, d]) => ({ name: n, data: d }))))).contentHash, name).toBe(want);
    }
  });

  it('gives the file roots of the Go/Python vectors', async () => {
    for (const c of (fileroot as unknown as { cases: { name: string; files: [string, string][]; root: string }[] }).cases) {
      const r = await hashBundle(makeZip(c.files.map(([n, d]) => ({ name: n, data: d }))));
      expect(r.fileRoot, c.name).toBe(c.root);
      expect(r.fileCount).toBe(c.files.length);
    }
  });

  it('a recompressed, reordered bundle keeps its hashes', async () => {
    const [, files, want] = GOLDEN[0];
    const a = await hashBundle(makeZip(files.map(([n, d]) => ({ name: n, data: d }))));
    const b = await hashBundle(makeZip([...files].reverse().map(([n, d]) => ({ name: n, data: d, method: 0 }))));
    expect(b).toEqual(a);
    expect(b.contentHash).toBe(want);
  });

  it('one changed byte changes both hashes', async () => {
    const [, files, want] = GOLDEN[0];
    const a = await hashBundle(makeZip(files.map(([n, d]) => ({ name: n, data: d }))));
    const b = await hashBundle(makeZip(files.map(([n, d], i) => ({ name: n, data: i === 1 ? d.replace('1', '2') : d }))));
    expect(b.contentHash).not.toBe(want);
    expect(b.fileRoot).not.toBe(a.fileRoot);
  });

  it('skips directories the way Go does (trailing slash, unix and MS-DOS bits)', async () => {
    const [, files, want] = GOLDEN[1];
    const zip = makeZip([
      { name: 'kit/', dir: true, method: 0 },
      { name: 'kit\\src', creator: 0, ext: 0x10, method: 0 }, // Windows tool: directory by attribute only
      { name: 'kit\\docs', creator: 3, ext: 0o40755 << 16, method: 0 },
      ...files.map(([n, d]) => ({ name: n, data: d, creator: 0, ext: 0x20 })),
    ]);
    expect((await hashBundle(zip)).contentHash).toBe(want);
  });

  it('reads data-descriptor and zip64 entries', async () => {
    const [, files, want] = GOLDEN[0];
    expect((await hashBundle(makeZip(files.map(([n, d]) => ({ name: n, data: d, flags: 8 }))))).contentHash).toBe(want);
    expect((await hashBundle(makeZip(files.map(([n, d]) => ({ name: n, data: d })), { zip64: true }))).contentHash).toBe(want);
  });

  it('hashes raw name bytes (not UTF-8 decoded)', async () => {
    const cp437 = Buffer.from([0x63, 0x61, 0x66, 0x82]); // "café" in CP437, no UTF-8 flag
    const r = await hashBundle(makeZip([{ name: cp437, data: 'x' }]));
    const want = createHash('sha256').update(Buffer.concat([cp437, Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 1]), Buffer.from('x')])).digest('hex');
    expect(r.contentHash).toBe(want);
  });

  const code = (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof BundleError ? e.code : `other: ${e}`));

  it('refuses above the browser limit before reading anything', async () => {
    expect(await code(hashBundle({ size: BROWSER_MAX_BYTES + (1 << 20) } as Blob))).toBe('too_large');
  });

  it('gives a clear error for what it cannot read', async () => {
    expect(await code(hashBundle(new Blob(['hello'])))).toBe('not_zip');
    expect(await code(hashBundle(makeZip([{ name: 'a', data: 'x', flags: 1 }])))).toBe('encrypted');
    expect(await code(hashBundle(makeZip([{ name: 'a', data: 'x', method: 12 }])))).toBe('unsupported_method');
    const zip = new Uint8Array(await makeZip([{ name: 'a', data: 'x', method: 0 }]).arrayBuffer());
    new DataView(zip.buffer).setUint32(32 + 24, 5, true); // central directory says 5 bytes, the member holds 1
    expect(await code(hashBundle(new Blob([zip])))).toBe('corrupt');
  });
});

describe('listBundle', () => {
  const sorted = (xs: { path: string; size: number }[]) => [...xs].sort((a, b) => a.path.localeCompare(b.path));

  it('listBundle_ListsFilesWithSizes_SkipsDirectories', async () => {
    const zip = makeZip([
      { name: 'a/', dir: true },
      { name: 'a/index.html', data: 'x'.repeat(12) },
      { name: 'a/deck.pptx', data: 'y'.repeat(30), method: 0 },
    ]);
    expect(sorted(await listBundle(zip))).toEqual([{ path: 'a/deck.pptx', size: 30 }, { path: 'a/index.html', size: 12 }]);
  });

  it('listBundle_Utf8Names', async () => {
    const zip = makeZip([{ name: 'tài-liệu/bài giảng.pptx', data: 'x', flags: 0x800 }]);
    expect(await listBundle(zip)).toEqual([{ path: 'tài-liệu/bài giảng.pptx', size: 1 }]);
  });

  it('listBundle_NotZip_Throws', async () => {
    const err = await listBundle(new Blob(['hello'])).catch((e) => e);
    expect(err).toBeInstanceOf(BundleError);
    expect(err.code).toBe('not_zip');
  });
});
