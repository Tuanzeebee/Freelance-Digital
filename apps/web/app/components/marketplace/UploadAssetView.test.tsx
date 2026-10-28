import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import UploadAssetView, { UploadProgress } from './UploadAssetView';

const m = vi.hoisted(() => ({
  session: { roles: ['FREELANCER'] } as { roles: string[] } | null,
  create: vi.fn(), complete: vi.fn(), remove: vi.fn(), hash: vi.fn(), upload: vi.fn(), api: vi.fn(), request: vi.fn(),
  parent: undefined as unknown,
  progress: undefined as unknown, refetch: vi.fn(), list: vi.fn(), register: vi.fn(), walletStep: 'idle' as 'idle' | 'wallet',
}));
vi.mock('@/lib/session', async original => ({ ...await original<typeof import('@/lib/session')>(), useSession: () => m.session }));
vi.mock('@/lib/api', async original => ({ ...await original<typeof import('@/lib/api')>(), api: m.api, request: m.request }));
vi.mock('@/lib/assets', async original => ({
  ...await original<typeof import('@/lib/assets')>(),
  useCategories: () => ({ data: [{ slug: 'web', name_vi: 'Web', name_en: 'Web' }] }),
  useAsset: (id?: string) => ({ data: id === 'parent' ? { asset: m.parent } : id ? { asset: m.progress } : undefined, refetch: m.refetch }),
  useAssetMutations: () => ({ create: { mutateAsync: m.create }, completeUpload: { mutateAsync: m.complete }, remove: { mutate: m.remove }, list: { mutate: m.list } }),
  sha256Hex: m.hash, uploadParts: m.upload,
}));
vi.mock('@/lib/rate', () => ({ useAvaxVndRate: () => ({ data: undefined, isLoading: false, refetch: vi.fn() }) }));
vi.mock('./ui', async original => ({ ...await original<typeof import('./ui')>(), WalletGate: ({ children }: { children: React.ReactNode }) => <>{children}</>, RegisterOnChain: ({ onSubmitted, render: renderContent }: { onSubmitted: () => void; render?: (controls: import('./ui').RegistrationControls) => React.ReactNode }) => <>{renderContent?.({ step: m.walletStep, address: '0x1111111111111111111111111111111111111111', onRegister: m.register })}<button onClick={onSubmitted}>Sign registration</button></> }));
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
    m.progress = undefined;
    m.refetch.mockReset();
    m.list.mockReset();
    m.register.mockReset();
    m.walletStep = 'idle';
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

  it('shows real bundle metadata and pending verification without invented completion or percentages', () => {
    m.progress = { id: 'created', title: 'Uploaded asset', status: 'DETECTING', size_bytes: 100, updated_at: new Date().toISOString() };
    const back = vi.fn();
    render(<UploadProgress lang="EN" assetId="created" bundle={{ name: 'bundle.zip', size: 128, hash: 'abc123' }} onBack={back} onReset={vi.fn()} />);
    expect(screen.getByRole('region', { name: 'Asset verification' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Blockchain registration' })).toBeTruthy();
    expect(screen.getByText('bundle.zip')).toBeTruthy();
    expect(screen.getByText('abc123')).toBeTruthy();
    expect(screen.queryByText('68%')).toBeNull();
    expect(screen.queryByText('Verified', { exact: true })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign registration' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to marketplace' }));
    expect(back).toHaveBeenCalledOnce();
  });

  it('preserves wallet registration only after PASSED and refetches after submission', () => {
    m.progress = { id: 'created', title: 'Uploaded asset', status: 'PASSED', asset_type: 'template_web', license: 'commercial', tags: ['next.js'], price_vnd: 500000, price_avax_wei: '2500000000000000000', size_bytes: 100, updated_at: new Date().toISOString() };
    render(<UploadProgress lang="EN" assetId="created" onBack={vi.fn()} onReset={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign registration' }));
    expect(m.refetch).toHaveBeenCalledOnce();
    expect(m.list).not.toHaveBeenCalled();
  });

  it('shows real asset details and requests a signature only on an explicit click', () => {
    m.progress = { id: 'created', title: 'Real seller asset', description: 'A seller description.', status: 'PASSED', asset_type: 'template_web', license: 'commercial', tags: ['next.js'], price_vnd: 500000, price_avax_wei: '2500000000000000000', content_hash: 'abc123', size_bytes: 100, updated_at: new Date().toISOString() };
    const props = { lang: 'EN' as const, assetId: 'created', onBack: vi.fn(), onReset: vi.fn() };
    const { rerender } = render(<UploadProgress {...props} />);
    expect(screen.getByRole('region', { name: 'Asset to Register' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Real seller asset' })).toBeTruthy();
    expect(screen.getByText('A seller description.')).toBeTruthy();
    expect(screen.getByText(/2.5 AVAX/)).toBeTruthy();
    expect(screen.queryByText('Waiting for confirmation…')).toBeNull();
    expect(m.register).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Register on-chain' }));
    expect(m.register).toHaveBeenCalledOnce();
    m.walletStep = 'wallet';
    rerender(<UploadProgress {...props} />);
    expect(screen.getByText('Waiting for confirmation…')).toBeTruthy();
    expect(screen.getByText('A transaction request has been sent to your wallet. Please review and confirm to continue.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Register on-chain' })).toBeNull();
  });

  it('preserves listing and details actions after confirmed registration', () => {
    m.progress = { id: 'created', title: 'Uploaded asset', status: 'REGISTERED', sale_status: 'DRAFT', asset_type: 'template_web', license: 'commercial', tags: [], size_bytes: 100, updated_at: new Date().toISOString() };
    const open = vi.fn();
    render(<UploadProgress lang="EN" assetId="created" onBack={vi.fn()} onOpenAsset={open} onReset={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Sign registration' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'List on marketplace' }));
    expect(m.list).toHaveBeenCalledWith('created');
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(open).toHaveBeenCalledWith('created');
  });

  it('keeps failure reasons and reset without unlocking registration', () => {
    m.progress = { id: 'created', title: 'Uploaded asset', status: 'UPLOAD_FAILED', size_bytes: 100, updated_at: new Date().toISOString() };
    const reset = vi.fn();
    render(<UploadProgress lang="EN" assetId="created" onBack={vi.fn()} onReset={reset} />);
    fireEvent.click(screen.getByRole('button', { name: 'Upload another asset' }));
    expect(reset).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Sign registration' })).toBeNull();
  });

  it('keeps held assets under review without unlocking wallet registration or listing', () => {
    m.progress = { id: 'created', title: 'Uploaded asset', status: 'HOLD', size_bytes: 100, updated_at: new Date().toISOString() };
    render(<UploadProgress lang="EN" assetId="created" onBack={vi.fn()} onReset={vi.fn()} />);
    expect(screen.getByText('Needs review')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sign registration' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'List on marketplace' })).toBeNull();
  });

  it('removes a selected bundle and accepts the same file again without losing tags', () => {
    renderView();
    const tag = screen.getByRole('textbox', { name: 'Tags' });
    fireEvent.change(tag, { target: { value: 'Next.js' } });
    fireEvent.keyDown(tag, { key: 'Enter' });
    const file = new File(['zip'], 'source.zip');
    pickFile(file);
    fireEvent.click(screen.getByRole('button', { name: 'Xoá file đã chọn' }));
    expect(screen.queryByText('source.zip')).toBeNull();
    expect(screen.getByText('next.js')).toBeTruthy();
    pickFile(file);
    expect(screen.getByText('source.zip')).toBeTruthy();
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
