import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';

import { ApiError } from '@/lib/api';
import { BundleError } from '@/lib/bundleHash';
import { catalog, renderWithQuery } from '../billing/test-utils';
import AssetImportPanel from './AssetImportPanel';

const OUT = '{"missing":[]}';
const h = vi.hoisted(() => ({
  api: vi.fn(), generate: vi.fn(), poll: vi.fn(), digest: vi.fn(),
}));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'a1' }) }));
vi.mock('@/lib/nav', () => ({ requestOpen: vi.fn() }));
vi.mock('@/lib/assetImport', () => ({ readBundleDigest: h.digest, MAX_ASSET_IMPORT_CHARS: 8000 }));

beforeEach(() => {
  h.api.mockImplementation(async (path: string, opts?: unknown) => {
    if (path === '/billing/plans') return catalog;
    if (path.startsWith('/billing/ai/quote')) return { cost: 50, balance: 300 };
    if (path === '/billing/ai/generations') return h.generate(opts);
    if (path === '/billing/ai/generations/g1') return h.poll();
    throw new Error(`unexpected ${path}`);
  });
  h.generate.mockResolvedValue({ generation_id: 'g1', status: 'pending', cost: 50 });
  h.poll.mockResolvedValue({ id: 'g1', status: 'succeeded', cost: 50, output: OUT });
  h.digest.mockResolvedValue({ text: 'Bundle: kit.zip\n\nFiles (42 files, shallowest first):\nREADME.md', chars: 3210, truncated: false, files: 42 });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); onlineManager.setOnline(true); });

const zip = new File(['x'], 'kit.zip');
const confirm = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /^Phân tích bằng AI\s*50 Credit$/ }));
  const dialog = await screen.findByRole('dialog', { name: 'Phân tích gói bằng AI?' });
  await within(dialog).findByText('300 còn 250');
  return dialog;
};

describe('AssetImportPanel', () => {
  it('reads the bundle for free, says what the AI will read, and Cancel spends nothing', async () => {
    const onResult = vi.fn();
    renderWithQuery(<AssetImportPanel lang="VN" file={zip} onResult={onResult} onClose={() => {}} />);
    await screen.findByText('Đọc được 42 tệp, 3.210 ký tự từ kit.zip.');
    expect(h.digest).toHaveBeenCalledTimes(1);
    const dialog = await confirm();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    expect(h.generate).not.toHaveBeenCalled();
    expect(onResult).not.toHaveBeenCalled();
  });

  it('shows a reading state while the bundle is read', async () => {
    h.digest.mockReturnValue(new Promise(() => {}));
    renderWithQuery(<AssetImportPanel lang="VN" file={zip} onResult={() => {}} onClose={() => {}} />);
    await screen.findByText('Đang đọc kit.zip…');
  });

  it('sends the digest with asset_draft_fill and hands the result over', async () => {
    const onResult = vi.fn();
    renderWithQuery(<AssetImportPanel lang="VN" file={zip} onResult={onResult} onClose={() => {}} />);
    const dialog = await confirm();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dùng 50 Credit' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(OUT));
    const body = (h.generate.mock.calls[0][0] as { body: { action: string; input: string } }).body;
    expect(body.action).toBe('asset_draft_fill');
    expect(body.input).toContain('Files (42 files');
  });

  it('says a long bundle was cut', async () => {
    h.digest.mockResolvedValue({ text: 'x', chars: 8000, truncated: true, files: 900 });
    renderWithQuery(<AssetImportPanel lang="VN" file={zip} onResult={() => {}} onClose={() => {}} />);
    await screen.findByText(/Gói lớn, AI chỉ đọc một phần/);
  });

  it.each([
    [new BundleError('not_zip', 'x'), 'File này không phải tệp .zip hợp lệ.'],
    [new BundleError('encrypted', 'x'), /đặt mật khẩu/],
    [new BundleError('unsupported_method', 'x'), /kiểu nén chưa hỗ trợ/],
    [new BundleError('corrupt', 'x'), /Gói bị hỏng/],
    [new ApiError(422, 'EMPTY_DOCUMENT', 'x'), 'Gói không có tệp nào để đọc.'],
  ])('explains %s', async (err, text) => {
    h.digest.mockRejectedValue(err);
    renderWithQuery(<AssetImportPanel lang="VN" file={zip} onResult={() => {}} onClose={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toMatch(text);
    expect(screen.queryByRole('button', { name: /Phân tích bằng AI/ })).toBeNull();
  });

  it('says the Credits were refunded when the run fails', async () => {
    h.poll.mockResolvedValue({ id: 'g1', status: 'failed', cost: 50 });
    renderWithQuery(<AssetImportPanel lang="VN" file={zip} onResult={() => {}} onClose={() => {}} />);
    fireEvent.click(within(await confirm()).getByRole('button', { name: 'Dùng 50 Credit' }));
    await screen.findByText('AI chưa phân tích được gói. Đã hoàn 50 Credit.');
  });

  it('says the run goes on when the network drops', async () => {
    h.poll.mockResolvedValue({ id: 'g1', status: 'pending', cost: 50 });
    renderWithQuery(<AssetImportPanel lang="VN" file={zip} onResult={() => {}} onClose={() => {}} />);
    fireEvent.click(within(await confirm()).getByRole('button', { name: 'Dùng 50 Credit' }));
    await screen.findAllByText('AI đang đọc gói…');
    act(() => onlineManager.setOnline(false));
    await screen.findByText(/Mất kết nối\. AI vẫn chạy trên máy chủ/, undefined, { timeout: 4000 });
  });

  it('resumes a run confirmed before a reload, without the file', async () => {
    localStorage.setItem('prova.ai.run.a1.asset_draft_fill:new', JSON.stringify({ id: 'g1', cost: 50, at: Date.now() }));
    const onResult = vi.fn();
    const onBusy = vi.fn();
    renderWithQuery(<AssetImportPanel lang="VN" resumeKey="asset_draft_fill:new" onResult={onResult} onBusy={onBusy} onClose={() => {}} />);
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(OUT));
    expect(onBusy).toHaveBeenCalledWith(true);
    expect(h.generate).not.toHaveBeenCalled();
    expect(h.digest).not.toHaveBeenCalled();
  });
});
