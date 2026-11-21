import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

import { catalog, renderWithQuery } from '../billing/test-utils';
import JobImportPanel from './JobImportPanel';

const h = vi.hoisted(() => ({ api: vi.fn(), generate: vi.fn(), extracted: { text: 'Cần logo cho quán cà phê', chars: 1234, truncated: false, format: 'docx' } }));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'a1' }) }));
vi.mock('@/lib/nav', () => ({ requestOpen: vi.fn() }));

beforeEach(() => {
  h.api.mockImplementation(async (path: string, opts?: unknown) => {
    if (path === '/billing/plans') return catalog;
    if (path === '/ai/job-import/extract') return h.extracted;
    if (path.startsWith('/billing/ai/quote')) return { cost: 50, balance: 300 };
    if (path === '/billing/ai/generations') return h.generate(opts);
    if (path === '/billing/ai/generations/g1') return { id: 'g1', status: 'succeeded', cost: 50, output: '{"deliverables":[],"missing":[]}' };
    throw new Error(`unexpected ${path}`);
  });
  h.generate.mockResolvedValue({ generation_id: 'g1', status: 'pending', cost: 50 });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const choose = (name: string) => {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(['x'], name)] } });
};

describe('JobImportPanel', () => {
  it('reads the file for free, shows what it read, and Cancel spends nothing', async () => {
    const onResult = vi.fn();
    renderWithQuery(<JobImportPanel lang="VN" onResult={onResult} onClose={() => {}} />);
    choose('brief.docx');
    await screen.findByText('Đọc được 1.234 ký tự từ brief.docx.');
    screen.getByText('Cần logo cho quán cà phê');
    fireEvent.click(await screen.findByRole('button', { name: /^Phân tích bằng AI\s*50 Credit$/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Phân tích tài liệu bằng AI?' });
    await within(dialog).findByText('300 còn 250');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    expect(h.api.mock.calls.some(([p]) => p === '/billing/ai/generations')).toBe(false);
    expect(onResult).not.toHaveBeenCalled();
  });

  it('hands the result over after the confirmed run', async () => {
    const onResult = vi.fn();
    renderWithQuery(<JobImportPanel lang="VN" onResult={onResult} onClose={() => {}} />);
    choose('brief.docx');
    fireEvent.click(await screen.findByRole('button', { name: /^Phân tích bằng AI\s*50 Credit$/ }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('300 còn 250');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dùng 50 Credit' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('{"deliverables":[],"missing":[]}'));
  });

  it('says a long document was cut', async () => {
    h.extracted = { ...h.extracted, chars: 8000, truncated: true };
    renderWithQuery(<JobImportPanel lang="VN" onResult={() => {}} onClose={() => {}} />);
    choose('long.docx');
    await screen.findByText('Tài liệu dài, AI chỉ đọc 8.000 ký tự đầu.');
  });

  it('turns .xls away with the save-as hint and no request', async () => {
    renderWithQuery(<JobImportPanel lang="VN" onResult={() => {}} onClose={() => {}} />);
    choose('brief.xls');
    await screen.findByText(/Hãy lưu lại thành \.xlsx\/\.docx rồi tải lên/);
    expect(h.api.mock.calls.some(([p]) => p === '/ai/job-import/extract')).toBe(false);
  });

  it('links both templates', () => {
    renderWithQuery(<JobImportPanel lang="VN" onResult={() => {}} onClose={() => {}} />);
    expect(screen.getByRole('link', { name: 'Word' }).getAttribute('href')).toBe('/templates/prova-job-template.docx');
    expect(screen.getByRole('link', { name: 'Excel' }).getAttribute('href')).toBe('/templates/prova-job-template.xlsx');
  });

  it('reads a file picked from the wizard button at once, for free', async () => {
    h.extracted = { text: 'Cần logo', chars: 8, truncated: false, format: 'docx' };
    renderWithQuery(<JobImportPanel lang="VN" initialFile={new File(['x'], 'brief.docx')} onResult={() => {}} onClose={() => {}} />);
    await screen.findByText('Đọc được 8 ký tự từ brief.docx.');
    expect(h.api.mock.calls.filter(([p]) => p === '/ai/job-import/extract')).toHaveLength(1);
    expect(h.api.mock.calls.some(([p]) => p === '/billing/ai/generations')).toBe(false);
    screen.getByText('Chọn file khác');
  });

  it('TestJobImport_ReloadWhileRunning_ResumesWithoutTheFile', async () => {
    localStorage.setItem('prova.ai.run.a1.job_import:new', JSON.stringify({ id: 'g1', cost: 50, at: Date.now() }));
    const onResult = vi.fn();
    const onBusy = vi.fn();
    renderWithQuery(<JobImportPanel lang="VN" onResult={onResult} onClose={() => {}} resumeKey="job_import:new" onBusy={onBusy} />);
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('{"deliverables":[],"missing":[]}'));
    expect(onBusy).toHaveBeenCalledWith(true);
    expect(h.generate).not.toHaveBeenCalled();
    localStorage.clear();
  });
});
