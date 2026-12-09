import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Claims the product cannot back today (docs/planning/verified-marketplace/03-claims-audit.md).
// Nothing that reaches a visitor may say them again. Change this list only together with that audit.
const BANNED: [RegExp, string][] = [
  [/\b4\s*\/\s*4\b/, 'a fixed verification score'],
  [/Verified source code|Mã nguồn có kiểm chứng/i, 'source code is not verified'],
  [/AI originality check|AI-checked for originality|kiểm tra trùng lặp bằng AI|one originality check/i, 'originality is not checked'],
  [/Compared against the catalogue|So với toàn bộ kho|against every listed asset|every upload against the catalogue/i, 'code is compared with a research corpus, not with Prova assets'],
  [/tính nguyên bản'|structure and originality/i, 'originality is not analysed'],
  [/SHA-256 \+ IPFS|IPFS DATA/i, 'bundles are not on IPFS'],
  [/lưu (hash )?lên IPFS|stores it on IPFS|stored on IPFS|lưu trên IPFS|from IPFS using the CID|từ IPFS theo CID|IPFS CID|CID IPFS/i, 'bundles are not on IPFS and the on-chain CID is empty'],
  [/fingerprint root and CID|gốc dấu vân tay và CID|Merkle root of the winnowing|gốc Merkle của tập dấu vân tay/i, 'fingerprintRoot is zero on chain'],
  [/Verified ownership|Sở hữu đã xác minh/i, 'the chip is a database flag'],
  [/proven first by commit time|commit-reveal timestamp/i, 'commit() is never sent'],
  [/Đã qua kiểm định —|Verified — sign/i, 'finishing the pipeline is not verification'],
  [/copyright protection|chống sao chép/i, 'a record does not protect copyright'],
  [/level safe|['"`>](safe|an toàn)['"`<]/i, 'no check can call a file or code safe'],
  [/bằng chứng sở hữu|proof of ownership|provable ownership/i, 'the chain holds a registration record, not proof of authorship'],
  [/ensure safety|đảm bảo an toàn/i, 'the pipeline cannot ensure safety'],
  [/Absolute Legal|An toàn pháp lý/i, 'legal safety is not guaranteed'],
];

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === 'node_modules' ? [] : files(p, ext);
    return ext.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

const root = process.cwd();
const sources = [
  ...files(join(root, 'app'), /\.tsx?$/), ...files(join(root, 'lib'), /\.tsx?$/), ...files(join(root, 'components'), /\.tsx?$/),
  ...files(join(root, 'public', 'pitch'), /\.html$/),
];

describe('public claims', () => {
  it('reads the files it is meant to guard', () => {
    expect(sources.length).toBeGreaterThan(200);
    expect(sources.some((f) => f.endsWith('index.html'))).toBe(true);
  });

  it.each(BANNED)('%s is said nowhere (%s)', (pattern) => {
    const hits = sources.flatMap((f) => readFileSync(f, 'utf8').split('\n')
      .flatMap((line, i) => (pattern.test(line) ? [`${f.slice(root.length + 1)}:${i + 1}: ${line.trim().slice(0, 120)}`] : [])));
    expect(hits).toEqual([]);
  });
});
