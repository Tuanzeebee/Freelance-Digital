// Recomputes a bundle's content hash and file root in the browser, the same way asset-worker
// does (services/asset-service/internal/usecase/zip.go, internal/evidence/fileroot.go):
//   content_hash = SHA-256 over the files sorted by raw name bytes of name || 0x00 || uint64be(size) || content
//   file_root    = Merkle root (leaf 0x00, node 0x01, odd node promoted) over
//                  SHA-256('prova-file-v1' || 0x00 || name || 0x00 || uint64be(size) || SHA-256(content))
// Directories are skipped exactly as Go's archive/zip FileInfo().IsDir() does. Nothing leaves the browser.

/** B-6: larger bundles get the script command instead (tab crashes on phones). */
export const BROWSER_MAX_BYTES = 200 << 20;
/** Guard against zip bombs: above the server's default MAX_DECLARED_BYTES (500 MB). */
const MAX_INFLATED_BYTES = 1 << 30;
const MAX_RECORDS = 100_000;

export type BundleErrorCode = 'too_large' | 'not_zip' | 'encrypted' | 'unsupported_method' | 'corrupt';
export class BundleError extends Error {
  constructor(public code: BundleErrorCode, message: string) { super(message); this.name = 'BundleError'; }
}

export interface BundleHash { contentHash: string; fileRoot: string; fileCount: number; sizeBytes: number }

// --- SHA-256, incremental (WebCrypto has no streaming digest; content_hash spans every file).

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

export class Sha256 {
  private h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  private w = new Uint32Array(64);
  private buf = new Uint8Array(64);
  private bufLen = 0;
  private total = 0;

  update(data: Uint8Array): this {
    this.total += data.length;
    let i = 0;
    if (this.bufLen) {
      i = Math.min(64 - this.bufLen, data.length);
      this.buf.set(data.subarray(0, i), this.bufLen);
      this.bufLen += i;
      if (this.bufLen < 64) return this;
      this.block(this.buf, 0);
      this.bufLen = 0;
    }
    for (; i + 64 <= data.length; i += 64) this.block(data, i);
    if (i < data.length) { this.buf.set(data.subarray(i)); this.bufLen = data.length - i; }
    return this;
  }

  digest(): Uint8Array {
    const bits = this.total * 8;
    const pad = new Uint8Array((this.bufLen < 56 ? 56 : 120) - this.bufLen + 8);
    pad[0] = 0x80;
    const v = new DataView(pad.buffer);
    v.setUint32(pad.length - 8, Math.floor(bits / 2 ** 32));
    v.setUint32(pad.length - 4, bits >>> 0);
    this.update(pad);
    const out = new Uint8Array(32);
    const ov = new DataView(out.buffer);
    this.h.forEach((x, i) => ov.setUint32(i * 4, x));
    return out;
  }

  private block(d: Uint8Array, off: number) {
    const w = this.w;
    for (let t = 0; t < 16; t++) w[t] = (d[off + 4 * t] << 24) | (d[off + 4 * t + 1] << 16) | (d[off + 4 * t + 2] << 8) | d[off + 4 * t + 3];
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = w[t - 16] + s0 + w[t - 7] + s1;
    }
    let [a, b, c, d2, e, f, g, h] = this.h;
    for (let t = 0; t < 64; t++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d2 + t1) | 0; d2 = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    const s = this.h;
    s[0] += a; s[1] += b; s[2] += c; s[3] += d2; s[4] += e; s[5] += f; s[6] += g; s[7] += h;
  }
}

export const sha256 = (...parts: Uint8Array[]) => parts.reduce((s, p) => s.update(p), new Sha256()).digest();
export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

function u64be(n: number): Uint8Array {
  const b = new Uint8Array(8);
  const v = new DataView(b.buffer);
  v.setUint32(0, Math.floor(n / 2 ** 32));
  v.setUint32(4, n >>> 0);
  return b;
}

/** Same tree as internal/evidence/merkle.go (and escrow, dispute, job-service). */
export function merkleRootOf(hashes: Uint8Array[]): Uint8Array {
  let level = hashes.map((h) => sha256(new Uint8Array([0]), h));
  while (level.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? sha256(new Uint8Array([1]), level[i], level[i + 1]) : level[i]);
    level = next;
  }
  return level[0] ?? new Uint8Array(32);
}

const TAG = new TextEncoder().encode('prova-file-v1');
const ZERO = new Uint8Array([0]);

/** file_root over (raw name, size, sha256(content)); entries in any order. */
export function fileRootOf(files: { name: Uint8Array; size: number; sha: Uint8Array }[]): string {
  const sorted = [...files].sort((x, y) => compareBytes(x.name, y.name));
  return toHex(merkleRootOf(sorted.map((f) => sha256(TAG, ZERO, f.name, ZERO, u64be(f.size), f.sha))));
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

// --- zip central directory (only what Go's archive/zip uses to find each member's bytes).

interface Entry { name: Uint8Array; flags: number; method: number; csize: number; usize: number; offset: number }

const slice = async (f: Blob, start: number, end: number) => new Uint8Array(await f.slice(start, end).arrayBuffer());
const u64 = (v: DataView, o: number) => v.getUint32(o, true) + v.getUint32(o + 4, true) * 2 ** 32;

async function centralDirectory(f: Blob): Promise<Entry[]> {
  const tailStart = Math.max(0, f.size - 22 - 0xffff);
  const tail = await slice(f, tailStart, f.size);
  const tv = new DataView(tail.buffer);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (tv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new BundleError('not_zip', 'no end of central directory');
  let count = tv.getUint16(eocd + 10, true);
  let cdSize = tv.getUint32(eocd + 12, true);
  let cdOffset = tv.getUint32(eocd + 16, true);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) { // zip64
    const loc = eocd - 20;
    if (loc < 0 || tv.getUint32(loc, true) !== 0x07064b50) throw new BundleError('corrupt', 'zip64 locator missing');
    const rec = await slice(f, u64(tv, loc + 8), u64(tv, loc + 8) + 56);
    const rv = new DataView(rec.buffer);
    if (rec.length < 56 || rv.getUint32(0, true) !== 0x06064b50) throw new BundleError('corrupt', 'zip64 directory missing');
    [count, cdSize, cdOffset] = [u64(rv, 32), u64(rv, 40), u64(rv, 48)];
  }
  if (count > MAX_RECORDS) throw new BundleError('too_large', `${count} entries`);
  const cd = await slice(f, cdOffset, cdOffset + cdSize);
  const v = new DataView(cd.buffer);
  const out: Entry[] = [];
  let p = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > cd.length || v.getUint32(p, true) !== 0x02014b50) throw new BundleError('corrupt', 'bad central directory');
    const creator = v.getUint16(p + 4, true) >> 8;
    const [nameLen, extraLen, commentLen] = [v.getUint16(p + 28, true), v.getUint16(p + 30, true), v.getUint16(p + 32, true)];
    const ext = v.getUint32(p + 38, true);
    const e: Entry = {
      name: cd.slice(p + 46, p + 46 + nameLen), flags: v.getUint16(p + 8, true), method: v.getUint16(p + 10, true),
      csize: v.getUint32(p + 20, true), usize: v.getUint32(p + 24, true), offset: v.getUint32(p + 42, true),
    };
    // zip64 extra field: only the 32-bit fields that overflowed, in this order
    for (let x = p + 46 + nameLen, end = x + extraLen; x + 4 <= end;) {
      const [id, size] = [v.getUint16(x, true), v.getUint16(x + 2, true)];
      if (id === 0x0001) {
        let q = x + 4;
        if (e.usize === 0xffffffff) { e.usize = u64(v, q); q += 8; }
        if (e.csize === 0xffffffff) { e.csize = u64(v, q); q += 8; }
        if (e.offset === 0xffffffff) e.offset = u64(v, q);
      }
      x += 4 + size;
    }
    p += 46 + nameLen + extraLen + commentLen;
    // Go's FileHeader.Mode(): trailing '/', unix S_IFDIR or the MS-DOS directory bit
    const dir = e.name[e.name.length - 1] === 0x2f
      || ((creator === 3 || creator === 19) && ((ext >>> 16) & 0xf000) === 0x4000)
      || ((creator === 0 || creator === 11 || creator === 14) && (ext & 0x10) !== 0);
    if (!dir) out.push(e);
  }
  return out;
}

export interface BundleEntry { path: string; size: number }

/** The bundle's files (no directories) from its central directory only: names as UTF-8, uncompressed
 *  sizes. Reads no file content, so it works at any upload size. Throws BundleError like hashBundle. */
export async function listBundle(file: Blob): Promise<BundleEntry[]> {
  const utf8 = new TextDecoder('utf-8');
  return (await centralDirectory(file)).map((e) => ({ path: utf8.decode(e.name), size: e.usize }));
}

async function memberStream(f: Blob, e: Entry): Promise<ReadableStream<Uint8Array>> {
  if (e.flags & 1) throw new BundleError('encrypted', 'password-protected entry');
  if (e.method !== 0 && e.method !== 8) throw new BundleError('unsupported_method', `compression method ${e.method}`);
  const head = await slice(f, e.offset, e.offset + 30);
  const hv = new DataView(head.buffer);
  if (head.length < 30 || hv.getUint32(0, true) !== 0x04034b50) throw new BundleError('corrupt', 'bad local header');
  const start = e.offset + 30 + hv.getUint16(26, true) + hv.getUint16(28, true);
  const raw = f.slice(start, start + e.csize).stream() as ReadableStream<Uint8Array>;
  return e.method === 0 ? raw : raw.pipeThrough(new DecompressionStream('deflate-raw') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
}

/** The first `maxBytes` inflated bytes of the member at `path` ('\' read as '/'), or null when the
 *  bundle has no such file. Stops inflating at `maxBytes`, so a huge member costs no more than that. */
export async function readBundleMember(file: Blob, path: string, maxBytes: number): Promise<Uint8Array | null> {
  const utf8 = new TextDecoder('utf-8');
  const e = (await centralDirectory(file)).find((x) => utf8.decode(x.name).replaceAll('\\', '/') === path);
  if (!e) return null;
  const out = new Uint8Array(Math.min(maxBytes, e.usize));
  let size = 0;
  const reader = (await memberStream(file, e)).getReader();
  try {
    while (size < out.length) {
      const { value, done } = await reader.read();
      if (done) break;
      const take = value.subarray(0, out.length - size);
      out.set(take, size);
      size += take.length;
    }
  } catch (err) {
    throw new BundleError('corrupt', `cannot inflate: ${(err as Error).message}`);
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  return out.subarray(0, size);
}

/** Hashes a downloaded bundle. Throws BundleError; 'too_large' above maxBytes (use the script then). */
export async function hashBundle(file: Blob, opts: { maxBytes?: number; onProgress?: (done: number, total: number) => void } = {}): Promise<BundleHash> {
  const max = opts.maxBytes ?? BROWSER_MAX_BYTES;
  if (file.size > max) throw new BundleError('too_large', `${file.size} bytes > ${max}`);
  const head = await slice(file, 0, 4);
  if (head.length < 4 || new DataView(head.buffer).getUint32(0, true) !== 0x04034b50) throw new BundleError('not_zip', 'not a zip file');
  const entries = (await centralDirectory(file)).sort((x, y) => compareBytes(x.name, y.name));
  if (!entries.length) throw new BundleError('corrupt', 'no file entries');
  const total = entries.reduce((s, e) => s + e.usize, 0);
  if (total > MAX_INFLATED_BYTES) throw new BundleError('too_large', `inflates to ${total} bytes`);

  const content = new Sha256();
  const files: { name: Uint8Array; size: number; sha: Uint8Array }[] = [];
  let done = 0;
  let sinceYield = 0;
  for (const e of entries) {
    // Go hashes the length before the content; it also rejects a member whose real size differs from its header.
    content.update(e.name).update(ZERO).update(u64be(e.usize));
    const one = new Sha256();
    let size = 0;
    const reader = (await memberStream(file, e)).getReader();
    try {
      for (;;) {
        const { value, done: end } = await reader.read();
        if (end) break;
        size += value.length;
        if (size > e.usize) throw new BundleError('corrupt', 'member larger than its header');
        content.update(value);
        one.update(value);
        sinceYield += value.length;
        if (sinceYield > 8 << 20) { sinceYield = 0; opts.onProgress?.(done + size, total); await new Promise((r) => setTimeout(r, 0)); }
      }
    } catch (err) {
      if (err instanceof BundleError) throw err;
      throw new BundleError('corrupt', `cannot inflate: ${(err as Error).message}`);
    }
    if (size !== e.usize) throw new BundleError('corrupt', 'member smaller than its header');
    done += size;
    files.push({ name: e.name, size, sha: one.digest() });
  }
  opts.onProgress?.(done, total);
  return { contentHash: toHex(content.digest()), fileRoot: fileRootOf(files), fileCount: files.length, sizeBytes: done };
}
