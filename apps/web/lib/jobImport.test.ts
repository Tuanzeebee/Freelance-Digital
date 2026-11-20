import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('./api', async (o) => ({ ...(await o<typeof import('./api')>()), api: h.api }));

import { extractJobFile, firstStepToReview } from './jobImport';
import { parseJobAiOutput } from './jobAi';

afterEach(() => vi.clearAllMocks());

const file = (name: string, size = 10) => new File([new Uint8Array(size)], name);
const F = (value: unknown, status = 'found') => ({ value, status, reason: '' });

describe('extractJobFile', () => {
  it('refuses .xls and .doc without a request', async () => {
    await expect(extractJobFile(file('brief.xls'))).rejects.toMatchObject({ code: 'UNSUPPORTED_FORMAT', status: 415 });
    await expect(extractJobFile(file('brief.DOC'))).rejects.toMatchObject({ code: 'UNSUPPORTED_FORMAT' });
    expect(h.api).not.toHaveBeenCalled();
  });

  it('refuses a file over 4 MB without a request', async () => {
    await expect(extractJobFile(file('big.docx', 4_000_001))).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' });
    expect(h.api).not.toHaveBeenCalled();
  });

  it('posts a .docx as multipart to the extract route', async () => {
    h.api.mockResolvedValue({ text: 'Thiết kế logo', chars: 13, truncated: false, format: 'docx' });
    const f = file('brief.docx');
    await expect(extractJobFile(f)).resolves.toMatchObject({ chars: 13 });
    const [path, opts] = h.api.mock.calls[0];
    expect(path).toBe('/ai/job-import/extract');
    expect((opts.body as FormData).get('file')).toBe(f);
  });

  it('says so when the document has no text', async () => {
    h.api.mockResolvedValue({ text: '  ', chars: 0, truncated: false, format: 'txt' });
    await expect(extractJobFile(file('a.txt'))).rejects.toMatchObject({ code: 'EMPTY_DOCUMENT' });
  });
});

describe('firstStepToReview', () => {
  const base = { deliverables: [], missing: [] as string[] };
  it('goes to the step of the first field to confirm', () => {
    expect(firstStepToReview(parseJobAiOutput(JSON.stringify({ ...base, missing: ['budget_min_vnd'] }))!)).toBe(3);
    expect(firstStepToReview(parseJobAiOutput(JSON.stringify({ ...base, level: F(null, 'unclear'), missing: ['deadline'] }))!)).toBe(1);
    expect(firstStepToReview(parseJobAiOutput(JSON.stringify({ ...base, target_audience: F(null, 'unclear') }))!)).toBe(2);
  });

  it('starts at step 1 when nothing needs confirming', () => {
    expect(firstStepToReview(parseJobAiOutput(JSON.stringify({ ...base, title: F('Logo') }))!)).toBe(1);
  });
});
