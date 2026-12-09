// Test helper: a minimal zip writer, enough to produce every layout Go's archive/zip accepts.
// Node only (Buffer, zlib): import it from tests that run in the node environment.
import { deflateRawSync } from 'node:zlib';

export interface ZFile { name: string | Buffer; data?: string | Buffer; method?: 0 | 8 | 12; flags?: number; creator?: number; ext?: number; dir?: boolean }

export function makeZip(files: ZFile[], { zip64 = false } = {}): Blob {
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
