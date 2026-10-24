import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import UploadAssetView from './UploadAssetView';

const m = vi.hoisted(() => ({
  session: { roles: ['FREELANCER'] } as { roles: string[] } | null,
  create: vi.fn(), complete: vi.fn(), remove: vi.fn(), hash: vi.fn(), upload: vi.fn(), api: vi.fn(), request: vi.fn(),
  parent: undefined as unknown,
}));
vi.mock('@/lib/session', async original => ({ ...await original<typeof import('@/lib/session')>(), useSession: () => m.session }));
vi.mock('@/lib/api', async original => ({ ...await original<typeof import('@/lib/api')>(), api: m.api, request: m.request }));
vi.mock('@/lib/assets', async original => ({
  ...await original<typeof import('@/lib/assets')>(),
  useCategories: () => ({ data: [{ slug: 'web', name_vi: 'Web', name_en: 'Web' }] }),
  useAsset: (id?: string) => ({ data: id === 'parent' ? { asset: m.parent } : undefined }),
  useAssetMutations: () => ({ create: { mutateAsync: m.create }, completeUpload: { mutateAsync: m.complete }, remove: { mutate: m.remove } }),
  sha256Hex: m.hash, uploadParts: m.upload,
}));
vi.mock('@/lib/rate', () => ({ useAvaxVndRate: () => ({ data: undefined, isLoading: false, refetch: vi.fn() }) }));
vi.mock('./ui', async original => ({ ...await original<typeof import('./ui')>(), WalletGate: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/lib/assist', async original => ({ ...await original<typeof import('@/lib/assist')>(), suggestTags: async () => [], draftDescription: async () => 'Bản nháp kiểm tra' }));

function renderView(parentAssetId?: string) {
  const back = vi.fn();
  render(<UploadAssetView lang="VN" onNavigateToMarketplace={back} parentAssetId={parentAssetId} />);
  return back;
}
function fill() {
  fireEvent.change(screen.getByLabelText(/Tiêu đề/), { target: { value: 'Bộ dashboard Next.js' } });
  fireEvent.change(screen.getByLabelText('Mô tả'), { target: { value: 'Mô tả do người bán nhập.' } });
  const category = screen.getByRole('combobox', { name: 'Danh mục' });
  fireEvent.change(category, { target: { value: 'Web' } });
  fireEvent.keyDown(category, { key: 'Enter' });
  fireEvent.change(screen.getByLabelText(/^Giá \(VND\)/), { target: { value: '1.500.000' } });
  fireEvent.change(screen.getByLabelText(/^Giá \(AVAX\)/), { target: { value: '0.5' } });
}
const pickFile = (file: File) => fireEvent.change(screen.getByLabelText('Gói mã nguồn ZIP'), { target: { files: [file] } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: /Tải lên & kiểm định/ }));

describe('UploadAssetView', () => {
  beforeEach(() => {
    m.session = { roles: ['FREELANCER'] };
    m.parent = undefined;
    m.create.mockReset().mockResolvedValue({ asset: { id: 'created' }, upload: { part_size: 1024, parts: [] } });
    m.complete.mockReset().mockResolvedValue({});
    m.remove.mockReset();
    m.hash.mockReset().mockResolvedValue('abc123');
    m.upload.mockReset().mockResolvedValue([{ n: 1, etag: 'part' }]);
    m.api.mockReset().mockResolvedValue({});
    m.request.mockReset().mockResolvedValue({ headers: new Headers({ ETag: 'v1' }) });
  });
  afterEach(cleanup);

  it('keeps the login gate', () => {
    m.session = null;
    renderView();
    expect(screen.getByText('Hãy đăng nhập để đăng bán tài sản')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Tải lên & kiểm định/ })).toBeNull();
  });

  it('shows the form, sale settings and four steps with the existing commercial default', () => {
    const back = renderView();
    expect(screen.getByRole('region', { name: 'Thông tin tài sản' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Thiết lập bán tài sản' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Các bước' }).children).toHaveLength(4);
    expect((screen.getByRole('radio', { name: /^Thương mại/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại marketplace' }));
    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(m.create).not.toHaveBeenCalled();
  });

  it('keeps the seller role gate for a client account', () => {
    m.session = { roles: ['CLIENT'] };
    renderView();
    expect(screen.getByRole('button', { name: /Trở thành người bán/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Tải lên & kiểm định/ })).toBeNull();
  });

  it('prefills a new version once without overwriting subsequent edits', () => {
    m.parent = { id: 'parent', title: 'Workflow gốc', description: 'Mô tả cũ', category: 'web', asset_type: 'workflow', license: 'extended', tags: ['n8n'], version: 2 };
    const props = { lang: 'VN' as const, parentAssetId: 'parent', onNavigateToMarketplace: vi.fn() };
    const { rerender } = render(<UploadAssetView {...props} />);
    expect(screen.getByRole('heading', { name: 'Đăng phiên bản mới' })).toBeTruthy();
    expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe('Workflow gốc');
    expect((screen.getByRole('radio', { name: /^Workflow/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.change(screen.getByLabelText(/Tiêu đề/), { target: { value: 'Workflow đã chỉnh sửa' } });
    rerender(<UploadAssetView {...props} />);
    expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe('Workflow đã chỉnh sửa');
  });

  it('validates before hashing or creating any asset', async () => {
    renderView();
    submit();
    expect((await screen.findByRole('alert')).textContent).toContain('5–120');
    expect(m.hash).not.toHaveBeenCalled();
    expect(m.create).not.toHaveBeenCalled();
  });

  it.each(['wrong.txt', 'empty.zip', 'large.zip'])('rejects invalid bundle %s without uploading', async name => {
    renderView();
    fill();
    const file = new File([name === 'empty.zip' ? '' : 'zip'], name);
    if (name === 'large.zip') Object.defineProperty(file, 'size', { value: 501 * 1024 * 1024 });
    pickFile(file);
    submit();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(m.create).not.toHaveBeenCalled();
    expect(m.upload).not.toHaveBeenCalled();
  });

  it('submits the same metadata, VND/AVAX prices, ETag and ZIP upload sequence', async () => {
    renderView();
    fill();
    fireEvent.click(screen.getByRole('radio', { name: /Cá nhân/ }));
    const tag = screen.getByRole('textbox', { name: 'Tags' });
    fireEvent.change(tag, { target: { value: 'Next.js' } });
    fireEvent.keyDown(tag, { key: 'Enter' });
    pickFile(new File(['zip'], 'source.zip'));
    submit();
    await waitFor(() => expect(m.complete).toHaveBeenCalledWith({ id: 'created', parts: [{ n: 1, etag: 'part' }] }));
    expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Bộ dashboard Next.js', category: 'web', asset_type: 'source_code', license: 'personal', tags: ['next.js'], file_name: 'source.zip', sha256: 'abc123' }));
    expect(m.api).toHaveBeenCalledWith('/assets/created', { method: 'PATCH', headers: { 'If-Match': 'v1' }, body: { price_vnd: 1500000, price_avax_wei: '500000000000000000' } });
    expect(m.remove).not.toHaveBeenCalled();
  });

  it('cleans up a partially-created draft after an upload failure and keeps the form editable', async () => {
    m.upload.mockRejectedValue(new Error('Tải lên thất bại'));
    renderView();
    fill();
    pickFile(new File(['zip'], 'source.zip'));
    submit();
    expect((await screen.findByRole('alert')).textContent).toContain('Tải lên thất bại');
    expect(m.remove).toHaveBeenCalledWith('created');
    expect(m.complete).not.toHaveBeenCalled();
    expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe('Bộ dashboard Next.js');
  });
});
