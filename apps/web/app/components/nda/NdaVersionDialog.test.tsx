import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ApiError } from '../../../lib/api';
import type { Job } from '../../../lib/jobs';
import NdaVersionDialog from './NdaVersionDialog';

const m = vi.hoisted(() => ({ preview: vi.fn(), create: vi.fn(), remove: vi.fn(), upload: vi.fn() }));

vi.mock('../../../lib/jobs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/jobs')>();
  const mut = (fn: unknown) => ({ mutateAsync: fn, isPending: false });
  return {
    ...real,
    useNdaTemplates: () => ({
      data: [{ code: 'general-v2', name: 'Chung', articles: [{ title: 'Thông tin mật', body: 'Mọi tài liệu.', locked: false }, { title: 'Phạt', body: 'Phạt %PENALTY%.', locked: true }] }],
    }),
    useJobMutations: () => ({ previewNdaVersion: mut(m.preview), createNdaVersion: mut(m.create), removeAttachment: mut(m.remove) }),
    uploadAttachment: m.upload,
  };
});

const job = {
  id: 'j1', visibility: 'nda', status: 'open', nda_mode: 'template', nda_template: 'general-v2', nda_version: 1, nda_penalty_vnd: 5_000_000,
  nda_articles: [{ title: 'Thông tin mật', body: 'Mọi tài liệu.', locked: false }, { title: 'Phạt', body: 'Phạt %PENALTY%.', locked: true }],
  nda_file_id: null,
} as unknown as Job;

const PREVIEW = {
  base_version: 1,
  terms: {
    version: 2, current: false, mode: 'template', template: 'general-v2', text: 'TEXT', file: null, penalty_vnd: 5_000_000, nda_hash: 'cd'.repeat(32),
    articles: [{ title: 'Thông tin mật', body: 'Kể cả mã nguồn.', locked: false }, { title: 'Phạt', body: 'Phạt 5.000.000 đồng.', locked: true }],
    confirmed_at: null, accepted: false, signed_versions: [],
  },
};

const open = (onClose = vi.fn()) => {
  render(<NdaVersionDialog lang="VN" job={job} returnFocusTo={document.body} onClose={onClose} />);
  return onClose;
};
const tick = () => fireEvent.click(screen.getByLabelText('Tôi xác nhận nội dung mới; freelancer đã ký sẽ phải ký lại'));
const createBtn = () => screen.getByRole('button', { name: 'Tạo phiên bản 2' }) as HTMLButtonElement;

describe('NdaVersionDialog', () => {
  beforeEach(() => {
    m.preview.mockReset().mockResolvedValue(PREVIEW);
    m.create.mockReset().mockResolvedValue({ version: 2 });
  });
  afterEach(cleanup);

  it('previews (stores nothing), then creates only after the tick, sending base_version and the previewed hash', async () => {
    const onClose = open();
    fireEvent.click(screen.getByRole('button', { name: 'Xem chi tiết Điều 1' }));
    fireEvent.change(screen.getByLabelText('Nội dung Điều 1'), { target: { value: 'Kể cả mã nguồn.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));
    expect(await screen.findByText('Phạt 5.000.000 đồng.')).toBeTruthy();
    expect(m.preview).toHaveBeenCalledWith({
      jobId: 'j1',
      input: expect.objectContaining({ nda_mode: 'template', nda_template: 'general-v2', nda_penalty_vnd: 5_000_000 }),
    });
    expect(m.create).not.toHaveBeenCalled();
    expect(createBtn().disabled).toBe(true);
    tick();
    fireEvent.click(createBtn());
    await waitFor(() =>
      expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ jobId: 'j1', baseVersion: 1, confirmedHash: 'cd'.repeat(32) })),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('409 NDA_CHANGED: says the NDA changed elsewhere and goes back to editing', async () => {
    m.create.mockRejectedValue(new ApiError(409, 'NDA_CHANGED', 'changed'));
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));
    await screen.findByText('Phạt 5.000.000 đồng.');
    tick();
    fireEvent.click(createBtn());
    expect((await screen.findByRole('alert')).textContent).toBe('NDA vừa đổi ở nơi khác, hãy xem lại.');
    expect(screen.getByRole('button', { name: 'Xem trước' })).toBeTruthy();
  });

  it('409 NDA_VERSION_EXISTS names the earlier version', async () => {
    m.preview.mockRejectedValue(new ApiError(409, 'NDA_VERSION_EXISTS', 'exists', { version: 1 }));
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Nội dung này trùng phiên bản 1.');
  });

  it('409 NDA_LOCKED_BY_CONTRACT explains how to change the NDA of a sent contract', async () => {
    m.preview.mockRejectedValue(new ApiError(409, 'NDA_LOCKED_BY_CONTRACT', 'locked'));
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Hợp đồng đã gửi cho freelancer. Sửa hợp đồng (đưa về nháp) rồi mới tạo phiên bản NDA mới; hai bên sẽ phải ký lại.',
    );
  });

  it('file mode: a wrong PDF can be replaced (the old one is deleted) or removed', async () => {
    m.remove.mockReset().mockResolvedValue(undefined);
    for (const id of ['n1', 'n2'])
      m.upload.mockImplementationOnce(async (_j: string, _f: File, on: (s: object) => void) => {
        on({ id, scan_status: 'clean' });
        return { id, scan_status: 'clean' };
      });
    open();
    fireEvent.click(screen.getByRole('radio', { name: 'File PDF' }));
    const pickPdf = (name: string) => fireEvent.change(screen.getByLabelText('File PDF', { selector: 'input[type=file]' }), { target: { files: [new File(['%PDF'], name)] } });
    pickPdf('nham.pdf');
    expect(await screen.findByText('nham.pdf: Đã quét: an toàn')).toBeTruthy();
    pickPdf('dung.pdf');
    expect(await screen.findByText('dung.pdf: Đã quét: an toàn')).toBeTruthy();
    await waitFor(() => expect(m.remove).toHaveBeenCalledWith({ jobId: 'j1', attachmentId: 'n1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá file' }));
    await waitFor(() => expect(m.remove).toHaveBeenCalledWith({ jobId: 'j1', attachmentId: 'n2' }));
    await waitFor(() => expect(screen.queryByText(/dung\.pdf/)).toBeNull());
    expect((screen.getByRole('button', { name: 'Xem trước' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('file mode: preview stays disabled until the PDF is scanned clean', () => {
    open();
    fireEvent.click(screen.getByRole('radio', { name: 'File PDF' }));
    expect((screen.getByRole('button', { name: 'Xem trước' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
