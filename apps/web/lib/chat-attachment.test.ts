import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from './api';
import { chatAttachmentAllowed, uploadChatAttachment } from './chat';

vi.mock('./api', async importOriginal => ({ ...await importOriginal<typeof import('./api')>(), api: vi.fn(), fetchRaw: vi.fn() }));
vi.mock('./assets', () => ({ sha256Hex: vi.fn().mockResolvedValue('a'.repeat(64)) }));
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

const file = (name: string, size = 10) => new File([new Uint8Array(size)], name);

describe('chat attachments', () => {
  it('accepts only the types and size the server allows', () => {
    expect(chatAttachmentAllowed(file('photo.JPG'))).toBe('ok');
    expect(chatAttachmentAllowed(file('report.pdf'))).toBe('ok');
    expect(chatAttachmentAllowed(file('setup.exe'))).toBe('type');
    expect(chatAttachmentAllowed(file('notes.txt'))).toBe('type');
    expect(chatAttachmentAllowed(file('empty.png', 0))).toBe('size');
    expect(chatAttachmentAllowed({ name: 'huge.zip', size: 26 << 20 } as File)).toBe('size');
  });

  it('declares, PUTs without credentials, and retries the scan while the scanner is busy', async () => {
    const put = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', put);
    const done = { id: 'f1', file_name: 'a.png', mime: 'image/png' };
    vi.mocked(api)
      .mockResolvedValueOnce({ attachment: { id: 'f1' }, upload_url: 'https://minio.test/put' })
      .mockRejectedValueOnce(new ApiError(503, 'ATTACHMENTS_UNAVAILABLE', 'busy'))
      .mockResolvedValueOnce(done);
    const sleep = vi.fn().mockResolvedValue(undefined);
    await expect(uploadChatAttachment('c1', file('a.png'), sleep)).resolves.toEqual(done);
    expect(api).toHaveBeenNthCalledWith(1, '/chat/conversations/c1/attachments', { body: { file_name: 'a.png', size: 10, sha256: 'a'.repeat(64) } });
    expect(put).toHaveBeenCalledWith('https://minio.test/put', expect.objectContaining({ method: 'PUT', credentials: 'omit' }));
    expect(api).toHaveBeenLastCalledWith('/chat/conversations/c1/attachments/f1/complete', { method: 'POST' });
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('gives up on a rejected file without retrying', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
    vi.mocked(api)
      .mockResolvedValueOnce({ attachment: { id: 'f1' }, upload_url: 'https://minio.test/put' })
      .mockRejectedValueOnce(new ApiError(400, 'ATTACHMENT_REJECTED', 'bad'));
    const sleep = vi.fn();
    await expect(uploadChatAttachment('c1', file('a.png'), sleep)).rejects.toMatchObject({ code: 'ATTACHMENT_REJECTED' });
    expect(sleep).not.toHaveBeenCalled();
  });
});
