import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchRegisterParams, uploadParts } from './assets';

// Minimal XMLHttpRequest double: `script(partUrl, attempt)` decides each PUT's outcome.
function fakeXHR(script: (url: string, attempt: number) => { status: number; etag?: string }) {
  const attempts = new Map<string, number>();
  return class {
    upload: { onprogress?: (e: { loaded: number }) => void } = {};
    onload?: () => void;
    onerror?: () => void;
    onabort?: () => void;
    status = 0;
    private url = '';
    private etag?: string;
    open(_m: string, url: string) { this.url = url; }
    getResponseHeader() { return this.etag ?? null; }
    abort() { this.onabort?.(); }
    send(blob: Blob) {
      const n = (attempts.get(this.url) ?? 0) + 1;
      attempts.set(this.url, n);
      const r = script(this.url, n);
      this.status = r.status;
      this.etag = r.etag;
      queueMicrotask(() => {
        this.upload.onprogress?.({ loaded: blob.size });
        this.onload?.();
      });
    }
  };
}

const plan = {
  part_size: 4,
  parts: [1, 2, 3].map((n) => ({ n, url: `https://minio/p${n}` })),
  expires_at: '',
};

describe('uploadParts', () => {
  beforeEach(() => {
    // Retry backoff sleeps: run immediately.
    vi.stubGlobal('setTimeout', (fn: () => void) => { fn(); return 0; });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('uploads every part, retries a transient failure and returns parts in order', async () => {
    vi.stubGlobal('XMLHttpRequest', fakeXHR((url, attempt) =>
      url.endsWith('p2') && attempt === 1 ? { status: 500 } : { status: 200, etag: `"e-${url.slice(-2)}"` }));
    const progress: number[] = [];
    const parts = await uploadParts(new Blob(['0123456789']), plan, (f) => progress.push(f));
    expect(parts).toEqual([{ n: 1, etag: 'e-p1' }, { n: 2, etag: 'e-p2' }, { n: 3, etag: 'e-p3' }]);
    expect(progress.at(-1)).toBe(1);
  });

  it('fails clearly when storage hides the ETag header (CORS)', async () => {
    vi.stubGlobal('XMLHttpRequest', fakeXHR(() => ({ status: 200 })));
    await expect(uploadParts(new Blob(['0123']), { ...plan, parts: plan.parts.slice(0, 1) }, () => {})).rejects.toThrow(/ETag/);
  });
});

describe('fetchRegisterParams', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('polls while the attestation is being signed (202) and returns the 200 params', async () => {
    vi.stubGlobal('setTimeout', (fn: () => void) => { fn(); return 0; });
    const params = { chain_id: 43113, contract: '0xabc', args: {} };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { retry_after: 2 } }), { status: 202 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: params }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchRegisterParams('a1')).toEqual(params);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/assets/a1/register-params');
  });
});
