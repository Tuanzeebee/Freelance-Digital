// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { ApiError } from './api';
import { readBundleDigest, MAX_ASSET_IMPORT_CHARS } from './assetImport';
import { BundleError, readBundleMember } from './bundleHash';
import { makeZip, type ZFile } from './testZip';

const zip = (files: [string, string][], opts?: Partial<ZFile>) =>
  new File([makeZip(files.map(([name, data]) => ({ name, data, ...opts })))], 'kit.zip');

describe('readBundleMember', () => {
  it('reads a member, stops at maxBytes and returns null when absent', async () => {
    const f = zip([['a.txt', 'hello world'], ['b/c.txt', 'x'.repeat(100_000)]]);
    expect(new TextDecoder().decode((await readBundleMember(f, 'a.txt', 1000))!)).toBe('hello world');
    expect((await readBundleMember(f, 'b/c.txt', 5000))!.length).toBe(5000);
    expect(await readBundleMember(f, 'missing.txt', 10)).toBeNull();
  });
});

describe('readBundleDigest', () => {
  it('lists shallow paths first, skips dependency folders and says the total count', async () => {
    const d = await readBundleDigest(zip([
      ['src/deep/x/y.ts', '1'], ['package.json', '{}'], ['node_modules/react/index.js', '1'],
      ['.git/HEAD', 'ref'], ['src/app.ts', '1'], ['__MACOSX/._README.md', 'junk'], ['README.md', '# Kit'],
    ]));
    const tree = d.text.slice(d.text.indexOf('Files'));
    expect(tree.indexOf('package.json')).toBeLessThan(tree.indexOf('src/app.ts'));
    expect(tree.indexOf('src/app.ts')).toBeLessThan(tree.indexOf('src/deep/x/y.ts'));
    expect(d.text).not.toContain('node_modules');
    expect(d.text).not.toContain('.git/');
    expect(d.text).not.toContain('__MACOSX');
    expect(d.files).toBe(4);
    expect(d.text).toContain('4 files');
  });

  it('prefers the root README over a nested one and reads backslash names', async () => {
    const d = await readBundleDigest(zip([['docs\\README.md', 'NESTED'], ['README.md', 'ROOT readme']]));
    expect(d.text).toContain('ROOT readme');
    expect(d.text).not.toContain('NESTED');
    expect(d.text).toContain('docs/README.md');
  });

  it('still has the tree and manifests without a README', async () => {
    const d = await readBundleDigest(zip([['project/pubspec.yaml', 'name: shop\ndescription: A shop app\n'], ['project/lib/main.dart', 'void main(){}']]));
    expect(d.text).toContain('project/lib/main.dart');
    expect(d.text).toContain('name: shop');
    expect(d.text).not.toContain('void main');
  });

  it('keeps name, description, keywords and dependency names of package.json only', async () => {
    const pkg = {
      name: 'admin-kit', description: 'Inventory dashboard', keywords: ['nextjs', 'admin'], version: '1.2.3',
      scripts: { build: 'SECRET_SCRIPT' }, dependencies: { next: '^14.0.0', react: '18.2.0' }, devDependencies: { vitest: '1.0.0' },
    };
    const d = await readBundleDigest(zip([['package.json', JSON.stringify(pkg)]]));
    for (const s of ['admin-kit', 'Inventory dashboard', 'nextjs', 'next', 'react', 'vitest']) expect(d.text).toContain(s);
    expect(d.text).not.toContain('SECRET_SCRIPT');
    expect(d.text).not.toContain('^14.0.0');
    expect(d.text).not.toContain('1.2.3');
  });

  it('uses the root-most package.json only', async () => {
    const d = await readBundleDigest(zip([['apps/a/package.json', '{"name":"inner-a"}'], ['package.json', '{"name":"root-pkg"}']]));
    expect(d.text).toContain('root-pkg');
    expect(d.text).not.toContain('inner-a');
  });

  it('keeps the name and node types of an n8n workflow', async () => {
    const wf = { name: 'Lead router', nodes: [{ type: 'n8n-nodes-base.webhook', parameters: { token: 'SECRET' } }, { type: 'n8n-nodes-base.slack' }], connections: {} };
    const d = await readBundleDigest(zip([['flow.json', JSON.stringify(wf)]]));
    expect(d.text).toContain('Lead router');
    expect(d.text).toContain('n8n-nodes-base.webhook');
    expect(d.text).toContain('n8n-nodes-base.slack');
    expect(d.text).not.toContain('SECRET');
  });

  it('reads the root index.html title', async () => {
    const d = await readBundleDigest(zip([['index.html', '<html><head><title>Coffee Landing</title></head><body>BODYTEXT</body></html>']]));
    expect(d.text).toContain('Coffee Landing');
    expect(d.text).not.toContain('BODYTEXT');
  });

  it('cuts a huge README and keeps the manifests and the whole digest under the limit', async () => {
    const d = await readBundleDigest(zip([['README.md', 'Đ'.repeat(1_000_000)], ['package.json', '{"name":"big-kit"}']]));
    expect(Array.from(d.text).length).toBeLessThanOrEqual(MAX_ASSET_IMPORT_CHARS);
    expect(d.chars).toBe(Array.from(d.text).length);
    expect(d.truncated).toBe(true);
    expect(d.text).toContain('big-kit');
  });

  it('stays under the limit with a very large tree', async () => {
    const files: [string, string][] = Array.from({ length: 2000 }, (_, i) => [`src/module-${i}/some/long/folder/name/file-${i}.ts`, '1']);
    const d = await readBundleDigest(zip(files));
    expect(Array.from(d.text).length).toBeLessThanOrEqual(MAX_ASSET_IMPORT_CHARS);
    expect(d.files).toBe(2000);
    expect(d.text).toContain('2000 files');
  });

  it('never opens secrets or source files', async () => {
    const d = await readBundleDigest(zip([
      ['.env', 'API_KEY=leak1'], ['id_rsa', 'leak2'], ['src/app.ts', 'leak3'], ['config/secrets.json', '{"k":"leak4"}'], ['README.md', '# ok'],
    ]));
    for (const s of ['leak1', 'leak2', 'leak3', 'leak4']) expect(d.text).not.toContain(s);
  });

  it('reads a bundle that is only a built site (dist/) instead of calling it empty', async () => {
    const d = await readBundleDigest(zip([['site/dist/index.html', '<title>Coffee Landing</title>'], ['site/dist/app.js', '1']]));
    expect(d.files).toBe(2);
    expect(d.text).toContain('site/dist/app.js');
  });

  it('looks at a JSON named like a workflow before other config JSON', async () => {
    const wf = JSON.stringify({ name: 'Lead router', nodes: [{ type: 'n8n-nodes-base.webhook' }] });
    const d = await readBundleDigest(zip([['a.json', '{}'], ['app.json', '{}'], ['b.json', '{}'], ['c.json', '{}'], ['zz-workflow.json', wf]]));
    expect(d.text).toContain('n8n-nodes-base.webhook');
  });

  it('throws not_zip for a file that is not a zip', async () => {
    await expect(readBundleDigest(new File(['hello'], 'a.zip'))).rejects.toMatchObject({ code: 'not_zip' });
    await expect(readBundleDigest(new File(['hello'], 'a.zip'))).rejects.toBeInstanceOf(BundleError);
  });

  it('throws EMPTY_DOCUMENT for a zip without files', async () => {
    await expect(readBundleDigest(new File([makeZip([])], 'a.zip'))).rejects.toMatchObject({ code: 'EMPTY_DOCUMENT' });
    await expect(readBundleDigest(new File([makeZip([])], 'a.zip'))).rejects.toBeInstanceOf(ApiError);
  });
});
