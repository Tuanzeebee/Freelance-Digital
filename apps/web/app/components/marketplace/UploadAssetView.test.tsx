import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import UploadAssetView, { UploadProgress } from './UploadAssetView';

const m = vi.hoisted(() => ({
  session: { roles: ['FREELANCER'], accountId: 'acc-1' } as { roles: string[]; accountId?: string } | null,
  update: vi.fn(),
  isZip: vi.fn(),
  uploadImage: vi.fn(),
  create: vi.fn(), complete: vi.fn(), remove: vi.fn(), hash: vi.fn(), upload: vi.fn(), api: vi.fn(), request: vi.fn(),
  parent: undefined as unknown,
  progress: undefined as unknown, refetch: vi.fn(), list: vi.fn(), register: vi.fn(), walletStep: 'idle' as 'idle' | 'wallet',
  aiOut: '' as string,
  listBundle: vi.fn(), previewOptions: vi.fn(), createPreview: vi.fn(), createSitePreview: vi.fn(), listPreviews: vi.fn(), publishPreview: vi.fn(),
}));
vi.mock('../billing/AiConfirmDialog', () => ({ default: () => <button type="button">Tối ưu bằng AI</button> }));
// The panel has its own tests (reading, paid run, offline, refund); here it only hands a result over.
vi.mock('./AssetImportPanel', () => ({
  default: ({ file, onResult }: { file?: File; onResult: (raw: string) => void }) => (
    <div data-testid="ai-panel">{file?.name}<button type="button" onClick={() => onResult(m.aiOut)}>AI xong</button></div>
  ),
}));
vi.mock('@/lib/billing', async original => ({
  ...await original<typeof import('@/lib/billing')>(),
  usePlans: () => ({ data: { ai_actions: [{ code: 'asset_draft_fill', short_cost: 50, long_cost: 50, long_threshold_chars: 8000, max_input_chars: 8000 }] } }),
  useBillingMe: () => ({ data: undefined }),
}));
vi.mock('@/lib/session', async original => ({ ...await original<typeof import('@/lib/session')>(), useSession: () => m.session }));
vi.mock('@/lib/api', async original => ({ ...await original<typeof import('@/lib/api')>(), api: m.api, request: m.request }));
vi.mock('@/lib/assets', async original => ({
  ...await original<typeof import('@/lib/assets')>(),
  useCategories: () => ({ data: [{ slug: 'web', name_vi: 'Web', name_en: 'Web' }, { slug: 'other', name_vi: 'Khác', name_en: 'Other' }] }),
  useAsset: (id?: string) => ({ data: id === 'parent' ? { asset: m.parent } : id ? { asset: m.progress, etag: 'v2' } : undefined, refetch: m.refetch }),
  useAssetMutations: () => ({ create: { mutateAsync: m.create }, update: { mutateAsync: m.update }, completeUpload: { mutateAsync: m.complete }, remove: { mutate: (id: string, o?: { onSettled?: () => void }) => { m.remove(id); o?.onSettled?.(); }, mutateAsync: m.remove }, list: { mutate: m.list }, uploadImage: { mutateAsync: m.uploadImage }, removeImage: { mutate: vi.fn() }, setCover: { mutate: vi.fn() } }),
  sha256Hex: m.hash, uploadParts: m.upload, isZipFile: m.isZip,
}));
vi.mock('./ui', async original => ({ ...await original<typeof import('./ui')>(), WalletGate: ({ children }: { children: React.ReactNode }) => <>{children}</>, RegisterOnChain: ({ onSubmitted, render: renderContent }: { onSubmitted: () => void; render?: (controls: import('./ui').RegistrationControls) => React.ReactNode }) => <>{renderContent?.({ step: m.walletStep, address: '0x1111111111111111111111111111111111111111', onRegister: m.register })}<button onClick={onSubmitted}>Sign registration</button></> }));
vi.mock('./VerificationReport', () => ({ default: ({ assetId }: { assetId: string }) => <div data-testid="verification-report">{assetId}</div> })); // has its own tests
vi.mock('@/lib/bundleHash', async original => ({ ...await original<typeof import('@/lib/bundleHash')>(), listBundle: m.listBundle }));
vi.mock('@/lib/previews', async original => ({ ...await original<typeof import('@/lib/previews')>(), previewOptions: m.previewOptions, createPreview: m.createPreview, createSitePreview: m.createSitePreview, listPreviews: m.listPreviews, publishPreview: m.publishPreview }));
vi.mock('@/lib/assist', async original => ({ ...await original<typeof import('@/lib/assist')>(), suggestTags: async () => [] }));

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
  // ADR-050: a license is a row whose dialog sets its price.
  fireEvent.click(screen.getByRole('button', { name: /^Thương mại/ }));
  fireEvent.change(screen.getByLabelText(/^Giá \(VND\)/), { target: { value: '1.500.000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Bán gói này' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Tôi cam kết/ }));
}
const COMMERCIAL = [{ tier: 'commercial', price_vnd: 1500000, price_avax_wei: '' }];
const pickFile = (file: File) => fireEvent.change(screen.getByLabelText('Gói mã nguồn ZIP'), { target: { files: [file] } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: /Tải lên & kiểm định/ }));

describe('UploadAssetView', () => {
  beforeEach(() => {
    m.session = { roles: ['FREELANCER'], accountId: 'acc-1' };
    m.update.mockReset().mockResolvedValue({});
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
    m.isZip.mockReset().mockResolvedValue(true);
    m.upload.mockReset().mockResolvedValue([{ n: 1, etag: 'part' }]);
    m.api.mockReset().mockResolvedValue({});
    m.request.mockReset().mockResolvedValue({ headers: new Headers({ ETag: 'v1' }) });
    m.listBundle.mockReset().mockResolvedValue([]);
  });
  afterEach(() => { cleanup(); localStorage.clear(); });

  it('keeps the login gate', () => {
    m.session = null;
    renderView();
    expect(screen.getByText('Hãy đăng nhập để đăng bán tài sản')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Tải lên & kiểm định/ })).toBeNull();
  });

  it('shows the form, sale settings and four steps with no license preselected', () => {
    const back = renderView();
    expect(screen.getByRole('region', { name: 'Thông tin tài sản' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Thiết lập bán tài sản' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Các bước' }).children).toHaveLength(4);
    expect(screen.getAllByText('Chưa bán — bấm để thiết lập')).toHaveLength(3);
    expect(screen.getByText(/Bắt buộc: bật ít nhất một giấy phép/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại marketplace' }));
    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(m.create).not.toHaveBeenCalled();
  });

  it('marks every step of the asset-upload product tour (ADR-052)', async () => {
    const { tourById } = await import('@/lib/tours');
    const { container } = render(<UploadAssetView lang="VN" onNavigateToMarketplace={vi.fn()} />);
    for (const s of tourById('asset-upload').steps) expect(container.querySelector(`[data-tour="${s.target}"]`), s.target).not.toBeNull();
  });

  it('keeps the seller role gate for a client account', () => {
    m.session = { roles: ['CLIENT'], accountId: 'acc-1' };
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

  it('finishes an MCP draft: details prefilled, the bundle goes to upload-session, no new asset (ADR-060)', async () => {
    m.progress = { id: 'ai-draft', status: 'DRAFT', title: 'Next.js SaaS starter', description: 'Từ AI Prova', category: 'web',
      asset_type: 'source_code', tags: ['nextjs'], images: [], licenses: [] };
    m.api.mockImplementation(async (path: string) => (path === '/assets/ai-draft/upload-session'
      ? { asset: { id: 'ai-draft' }, upload: { part_size: 1024, parts: [] } } : {}));
    render(<UploadAssetView lang="VN" onNavigateToMarketplace={vi.fn()} draftAssetId="ai-draft" />);
    expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe('Next.js SaaS starter');
    expect((screen.getByLabelText('Mô tả') as HTMLTextAreaElement).value).toBe('Từ AI Prova');
    fill();
    pickFile(new File(['zip'], 'starter.zip', { type: 'application/zip' }));
    submit();
    await waitFor(() => expect(m.complete).toHaveBeenCalledWith({ id: 'ai-draft', parts: [{ n: 1, etag: 'part' }] }));
    expect(m.create).not.toHaveBeenCalled();
    const call = m.api.mock.calls.find(([p]) => p === '/assets/ai-draft/upload-session');
    expect(call?.[1].body).toMatchObject({ title: 'Bộ dashboard Next.js', file_name: 'starter.zip', sha256: 'abc123' });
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
    expect(screen.queryByTestId('verification-report')).toBeNull(); // nothing to report while it runs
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
    fireEvent.click(screen.getByRole('button', { name: 'Edit & re-upload' }));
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
    const tag = screen.getByRole('textbox', { name: 'Tags' });
    fireEvent.change(tag, { target: { value: 'Next.js' } });
    fireEvent.keyDown(tag, { key: 'Enter' });
    pickFile(new File(['zip'], 'source.zip'));
    submit();
    await waitFor(() => expect(m.complete).toHaveBeenCalledWith({ id: 'created', parts: [{ n: 1, etag: 'part' }] }));
    expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Bộ dashboard Next.js', category: 'web', asset_type: 'source_code', license: 'commercial', tags: ['next.js'], file_name: 'source.zip', sha256: 'abc123' }));
    expect(m.api).toHaveBeenCalledWith('/assets/created', { method: 'PATCH', headers: { 'If-Match': 'v1' }, body: { licenses: COMMERCIAL, rights_warranty: true } });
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

  describe('preview images picked at step 1', () => {
    beforeEach(() => {
      URL.createObjectURL = vi.fn(() => 'blob:preview');
      URL.revokeObjectURL = vi.fn();
      m.uploadImage.mockReset().mockResolvedValue({ asset: {}, imageId: 'img-1' });
      m.progress = { id: 'created', title: 'Bộ dashboard Next.js', status: 'DETECTING', size_bytes: 100, updated_at: new Date().toISOString(), images: [] };
    });
    const pickImage = (file: File) => fireEvent.change(screen.getByLabelText('Thêm ảnh xem trước'), { target: { files: [file] } });

    it('images picked at step 1 upload after the asset is created', async () => {
      renderView();
      fill();
      expect(screen.getByRole('region', { name: 'Ảnh xem trước (không bắt buộc)' })).toBeTruthy();
      const shot = new File([new Uint8Array(10)], 'shot.png', { type: 'image/png' });
      pickImage(shot);
      expect(screen.getByRole('button', { name: 'Bỏ ảnh shot.png' })).toBeTruthy();
      pickFile(new File(['zip'], 'source.zip'));
      submit();
      await waitFor(() => expect(m.complete).toHaveBeenCalled());
      expect(m.uploadImage).not.toHaveBeenCalled(); // nothing before the bundle is in
      await waitFor(() => expect(m.uploadImage).toHaveBeenCalledWith({ id: 'created', file: shot }), { timeout: 4000 });
      expect(m.uploadImage).toHaveBeenCalledTimes(1);
    });

    it('a failed image does not block the bundle upload', async () => {
      m.uploadImage.mockRejectedValue(Object.assign(new Error('bad'), { code: 'VALIDATION_ERROR' }));
      renderView();
      fill();
      pickImage(new File([new Uint8Array(10)], 'broken.png', { type: 'image/png' }));
      pickFile(new File(['zip'], 'source.zip'));
      submit();
      expect(await screen.findByText(/broken\.png: không phải ảnh hợp lệ/, undefined, { timeout: 4000 })).toBeTruthy();
      expect(m.complete).toHaveBeenCalled();
      expect(m.remove).not.toHaveBeenCalled();
      expect(screen.getByRole('region', { name: 'Kiểm định tài sản' })).toBeTruthy();
    });

    it('refuses a file over 5 MB at step 1', () => {
      renderView();
      pickImage(new File([new Uint8Array(6 << 20)], 'huge.png', { type: 'image/png' }));
      expect(screen.getByText('huge.png lớn hơn 5 MB')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Bỏ ảnh huge.png' })).toBeNull();
    });
  });

  describe('draft kept in this browser', () => {
    const KEY = 'prova_asset_draft:acc-1:new';
    const stored = () => JSON.parse(localStorage.getItem(KEY) ?? 'null');

    it('restores what was typed after a reload and asks for the .zip again', async () => {
      renderView();
      fill();
      await waitFor(() => expect(stored()?.form.title).toBe('Bộ dashboard Next.js'));
      expect(stored().assetId).toBeNull();
      cleanup(); // reload
      renderView();
      expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe('Bộ dashboard Next.js');
      expect(screen.getByRole('status').textContent).toContain('Hãy chọn lại file .zip.');
      fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu lại' }));
      expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe('');
      await new Promise((r) => setTimeout(r, 500)); // past the save debounce
      expect(localStorage.getItem(KEY)).toBeNull();
    });

    const off = { on: false, price_vnd: '', price_avax: '', slots: 3, attribution: false, prior: '', note: '' };
    const FORM = { title: 'Bộ dashboard Next.js', description: '', category: 'web', asset_type: 'source_code', tags: [], customCategory: '', warranty: true,
      licenses: { personal: off, commercial: { ...off, on: true, price_vnd: '1.500.000', price_avax: '' }, extended: off } };
    /** A draft whose bundle (hash abc123) was uploaded as asset "created", now in `status`. */
    function seed(status: string, extra: Record<string, unknown> = {}) {
      localStorage.setItem(KEY, JSON.stringify({ v: 1, savedAt: Date.now(), assetId: 'created', bundle: { name: 'source.zip', size: 3, lastModified: 1, hash: 'abc123' }, form: FORM }));
      m.progress = { id: 'created', title: 'Bộ dashboard Next.js', status, asset_type: 'source_code', license: 'commercial', tags: [], price_vnd: 1500000, price_avax_wei: '500000000000000000', size_bytes: 100, updated_at: new Date().toISOString(), ...extra };
    }
    const step = (n: number, name: string) => fireEvent.click(screen.getByRole('button', { name: `Xem bước ${n}: ${name}` }));

    it('reopens an uploaded asset at its checks after a reload, without uploading or scanning again', async () => {
      renderView();
      fill();
      pickFile(new File(['zip'], 'source.zip'));
      submit();
      await waitFor(() => expect(stored()?.assetId).toBe('created'));
      expect(stored().bundle).toMatchObject({ name: 'source.zip', size: 3, hash: 'abc123' });
      m.progress = { id: 'created', title: 'Bộ dashboard Next.js', status: 'DETECTING', size_bytes: 100, updated_at: new Date().toISOString() };
      cleanup(); // reload
      m.create.mockClear(); m.hash.mockClear(); m.upload.mockClear(); m.complete.mockClear();
      renderView();
      expect(screen.getByRole('region', { name: 'Kiểm định tài sản' })).toBeTruthy();
      expect(screen.getByText('source.zip')).toBeTruthy();
      expect(m.create).not.toHaveBeenCalled();
      expect(m.hash).not.toHaveBeenCalled();
      expect(m.upload).not.toHaveBeenCalled();
      expect(m.complete).not.toHaveBeenCalled();
    });

    it('moves between step 1 and step 3 from the stepper while scanning, without calling anything', () => {
      seed('DETECTING');
      renderView();
      expect(screen.queryByRole('button', { name: /Xem bước 4/ })).toBeNull(); // not reached yet
      step(1, 'Thông tin');
      expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe('Bộ dashboard Next.js');
      expect(screen.getByText('source.zip')).toBeTruthy();
      const types = (screen.getAllByRole('radio') as HTMLInputElement[]).filter((r) => r.name === 'asset_type');
      expect(types.every((r) => r.matches(':disabled'))).toBe(true);
      step(3, 'Kiểm định');
      expect(screen.getByRole('region', { name: 'Kiểm định tài sản' })).toBeTruthy();
      expect(m.update).not.toHaveBeenCalled();
      expect(m.create).not.toHaveBeenCalled();
      expect(m.remove).not.toHaveBeenCalled();
    });

    it('shows the finished checks again after verification and goes on to the on-chain step', () => {
      seed('PASSED');
      renderView();
      expect(screen.getByRole('region', { name: 'Tài sản đăng ký' })).toBeTruthy();
      step(3, 'Kiểm định');
      expect(screen.getByRole('region', { name: 'Kiểm định tài sản' })).toBeTruthy();
      expect(screen.getByText('Đã xử lý xong')).toBeTruthy();
      expect(screen.getByTestId('verification-report').textContent).toBe('created'); // per-check results from the server
      expect(screen.queryByText(/Đã xác minh|Đã kiểm định/)).toBeNull(); // no ticks made up by the page
      fireEvent.click(screen.getByRole('button', { name: /Tiếp tục đăng ký on-chain/ }));
      expect(screen.getByRole('region', { name: 'Tài sản đăng ký' })).toBeTruthy();
    });

    it('saves edited details with PATCH and returns to the finished checks', async () => {
      seed('PASSED');
      renderView();
      step(1, 'Thông tin');
      fireEvent.change(screen.getByLabelText(/Tiêu đề/), { target: { value: 'Dashboard đã sửa' } });
      fireEvent.click(screen.getByRole('button', { name: /Lưu & tiếp tục/ }));
      await waitFor(() => expect(m.update).toHaveBeenCalledWith({ id: 'created', etag: 'v2', patch: expect.objectContaining({ title: 'Dashboard đã sửa', licenses: COMMERCIAL, rights_warranty: true }) }));
      expect(await screen.findByRole('region', { name: 'Kiểm định tài sản' })).toBeTruthy();
      expect(m.create).not.toHaveBeenCalled();
      expect(m.remove).not.toHaveBeenCalled();
    });

    it('re-picking the same bundle keeps the scan result instead of uploading it again', async () => {
      seed('PASSED');
      renderView();
      step(1, 'Thông tin');
      fireEvent.click(screen.getByRole('button', { name: /Xoá & thay gói khác/ }));
      pickFile(new File(['zip'], 'source.zip'));
      fireEvent.click(screen.getByRole('button', { name: /Tải lên & kiểm định/ }));
      expect(await screen.findByRole('region', { name: 'Kiểm định tài sản' })).toBeTruthy();
      expect(m.update).not.toHaveBeenCalled(); // nothing was edited either
      expect(m.remove).not.toHaveBeenCalled();
      expect(m.create).not.toHaveBeenCalled();
      expect(m.upload).not.toHaveBeenCalled();
    });

    it('a different bundle is uploaded and scanned; the old asset goes once the new one passes', async () => {
      seed('PASSED');
      m.hash.mockResolvedValue('def456');
      m.create.mockResolvedValue({ asset: { id: 'replaced' }, upload: { part_size: 1024, parts: [] } });
      renderView();
      step(1, 'Thông tin');
      fireEvent.click(screen.getByRole('button', { name: /Xoá & thay gói khác/ }));
      pickFile(new File(['zip v2'], 'source-v2.zip'));
      fireEvent.click(screen.getByRole('button', { name: /Tải lên & kiểm định/ }));
      await waitFor(() => expect(m.complete).toHaveBeenCalledWith({ id: 'replaced', parts: [{ n: 1, etag: 'part' }] }));
      expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ file_name: 'source-v2.zip', sha256: 'def456', title: 'Bộ dashboard Next.js' }));
      await waitFor(() => expect(m.remove).toHaveBeenCalledWith('created'), { timeout: 3000 });
      expect(m.create.mock.invocationCallOrder[0]).toBeLessThan(m.remove.mock.invocationCallOrder[0]);
      await waitFor(() => expect(stored()).toMatchObject({ assetId: 'replaced', bundle: { name: 'source-v2.zip', hash: 'def456' }, previous: null }));
    });

    it('after failed checks keeps the details and re-scans even the same bundle (old asset removed first)', async () => {
      seed('UPLOAD_FAILED', { status_reason: 'TIMEOUT' });
      renderView();
      fireEvent.click(screen.getByRole('button', { name: 'Sửa & tải lại' }));
      expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe('Bộ dashboard Next.js');
      pickFile(new File(['zip'], 'source.zip'));
      fireEvent.click(screen.getByRole('button', { name: /Tải lên & kiểm định/ }));
      await waitFor(() => expect(m.complete).toHaveBeenCalled());
      expect(m.remove).toHaveBeenCalledWith('created');
      expect(m.create).toHaveBeenCalledOnce();
    });

    it('refuses to re-upload a bundle already found to contain malware', async () => {
      seed('UPLOAD_FAILED', { status_reason: 'MALWARE: Eicar' });
      renderView();
      fireEvent.click(screen.getByRole('button', { name: 'Sửa & tải lại' }));
      pickFile(new File(['zip'], 'source.zip'));
      fireEvent.click(screen.getByRole('button', { name: /Tải lên & kiểm định/ }));
      expect((await screen.findByRole('alert')).textContent).toContain('mã độc');
      expect(m.remove).not.toHaveBeenCalled();
      expect(m.create).not.toHaveBeenCalled();
    });

    it('locks the bundle once the asset is registered on-chain', () => {
      seed('REGISTERED', { sale_status: 'DRAFT' });
      renderView();
      step(1, 'Thông tin');
      expect(screen.queryByLabelText('Gói mã nguồn ZIP')).toBeNull();
      expect(screen.getByText(/đăng phiên bản mới/)).toBeTruthy();
    });

    it('shows the upload inside the bundle section, then "Tải lên thành công", then the checks', async () => {
      let finish!: () => void;
      m.upload.mockImplementation(async (_f: File, _p: unknown, onProgress: (x: number) => void) => {
        onProgress(0.5);
        await new Promise<void>((r) => { finish = r; });
        return [{ n: 1, etag: 'part' }];
      });
      m.progress = { id: 'created', title: 'Bộ dashboard Next.js', status: 'DETECTING', size_bytes: 100, updated_at: new Date().toISOString() };
      renderView();
      fill();
      pickFile(new File(['zip'], 'source.zip'));
      submit();
      const bundle = within(screen.getByRole('region', { name: 'Gói mã nguồn' }));
      await waitFor(() => expect(bundle.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50'), { timeout: 2000 });
      expect(bundle.getByText('Đang tải lên (mã hoá TLS)…')).toBeTruthy();
      expect(bundle.getByRole('button', { name: /Huỷ tải lên/ })).toBeTruthy();
      expect(bundle.queryByLabelText('Gói mã nguồn ZIP')).toBeNull();
      finish();
      expect(await bundle.findByText('Tải lên thành công')).toBeTruthy();
      expect(screen.queryByRole('region', { name: 'Kiểm định tài sản' })).toBeNull(); // held a moment
      expect(await screen.findByRole('region', { name: 'Kiểm định tài sản' }, { timeout: 3000 })).toBeTruthy();
    });

    it('removing the uploaded bundle asks for a new one and can be undone', async () => {
      seed('PASSED');
      renderView();
      step(1, 'Thông tin');
      expect(screen.queryByLabelText('Gói mã nguồn ZIP')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Xoá & thay gói khác/ }));
      expect(screen.getByLabelText('Gói mã nguồn ZIP')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /^Tiếp tục/ }));
      expect((await screen.findByRole('alert')).textContent).toContain('Hãy chọn gói .zip mới');
      fireEvent.click(screen.getByRole('button', { name: 'Huỷ thay gói' }));
      expect(screen.queryByLabelText('Gói mã nguồn ZIP')).toBeNull();
      expect(m.remove).not.toHaveBeenCalled(); // nothing is deleted until a new bundle passes
    });

    it('"Xoá hết & nhập lại" clears the form after confirming', async () => {
      renderView();
      fill();
      fireEvent.click(screen.getByRole('button', { name: /Xoá hết & nhập lại/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
      expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe('Bộ dashboard Next.js');
      fireEvent.click(screen.getByRole('button', { name: /Xoá hết & nhập lại/ }));
      expect(screen.getByRole('dialog', { name: 'Xoá hết và nhập lại?' }).textContent).toContain('file đã chọn sẽ bị xoá');
      fireEvent.click(screen.getByRole('button', { name: 'Xoá hết' }));
      await waitFor(() => expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe(''));
      expect(screen.queryByRole('button', { name: /Xoá hết & nhập lại/ })).toBeNull();
      expect(m.remove).not.toHaveBeenCalled();
    });

    it('"Xoá hết" also deletes an uploaded asset that is not on-chain', async () => {
      seed('PASSED');
      renderView();
      step(1, 'Thông tin');
      fireEvent.click(screen.getByRole('button', { name: /Xoá hết & nhập lại/ }));
      expect(screen.getByRole('dialog', { name: 'Xoá hết và nhập lại?' }).textContent).toContain('tài sản đã tải lên');
      fireEvent.click(screen.getByRole('button', { name: 'Xoá hết' }));
      await waitFor(() => expect(m.remove).toHaveBeenCalledWith('created'));
      await waitFor(() => expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe(''));
      expect(screen.getByLabelText('Gói mã nguồn ZIP')).toBeTruthy();
      expect(localStorage.getItem(KEY)).toBeNull();
    });

    it('"Xoá hết" keeps an on-chain asset and only forgets the draft', async () => {
      seed('REGISTERED', { sale_status: 'DRAFT' });
      renderView();
      step(1, 'Thông tin');
      fireEvent.click(screen.getByRole('button', { name: /Xoá hết & nhập lại/ }));
      expect(screen.getByRole('dialog', { name: 'Xoá hết và nhập lại?' }).textContent).toContain('vẫn nằm trong Tài sản của tôi');
      fireEvent.click(screen.getByRole('button', { name: 'Xoá hết' }));
      await waitFor(() => expect((screen.getByLabelText(/Tiêu đề/) as HTMLInputElement).value).toBe(''));
      expect(m.remove).not.toHaveBeenCalled();
    });

    it('a picked file loads in the bundle section, then shows "Sẵn sàng tải lên"', async () => {
      let read!: (h: string) => void;
      m.hash.mockImplementation((_f: File, _max: unknown, onProgress?: (x: number) => void) => {
        onProgress?.(0.4);
        return new Promise((r) => { read = r; });
      });
      renderView();
      pickFile(new File(['zip'], 'source.zip'));
      const bundle = within(screen.getByRole('region', { name: 'Gói mã nguồn' }));
      expect(bundle.getByText('Đang đọc & kiểm tra file…')).toBeTruthy();
      await waitFor(() => expect(bundle.getByRole('progressbar', { name: 'Tiến độ đọc file' }).getAttribute('aria-valuenow')).toBe('40'));
      expect(bundle.queryByLabelText('Gói mã nguồn ZIP')).toBeNull();
      read('abc123');
      expect(await bundle.findByText('Sẵn sàng tải lên', {}, { timeout: 2000 })).toBeTruthy();
      expect(bundle.getByText('Đúng định dạng .zip')).toBeTruthy();
      expect(m.create).not.toHaveBeenCalled();
    });

    it('rejects a picked file that is not really a zip, before any upload', async () => {
      m.isZip.mockResolvedValue(false);
      renderView();
      pickFile(new File(['not a zip'], 'source.zip'));
      expect((await screen.findByRole('alert', {}, { timeout: 2000 })).textContent).toContain('không phải tệp .zip hợp lệ');
      expect(screen.getByLabelText('Gói mã nguồn ZIP')).toBeTruthy();
      expect(screen.queryByText('source.zip')).toBeNull();
      expect(m.hash).not.toHaveBeenCalled();
    });

    it('requires a license before uploading', async () => {
      renderView();
      fireEvent.change(screen.getByLabelText(/Tiêu đề/), { target: { value: 'Bộ dashboard Next.js' } });
      const category = screen.getByRole('combobox', { name: 'Danh mục' });
      fireEvent.change(category, { target: { value: 'Web' } });
      fireEvent.keyDown(category, { key: 'Enter' });
      pickFile(new File(['zip'], 'source.zip'));
      submit();
      expect((await screen.findByRole('alert')).textContent).toContain('Bật ít nhất một giấy phép');
      expect(m.create).not.toHaveBeenCalled();
    });

    it('keeps the old asset while the replacement is scanned, and goes back to it when the replacement fails', async () => {
      seed('PASSED');
      m.hash.mockResolvedValue('def456');
      m.create.mockResolvedValue({ asset: { id: 'replaced' }, upload: { part_size: 1024, parts: [] } });
      renderView();
      step(1, 'Thông tin');
      fireEvent.click(screen.getByRole('button', { name: /Xoá & thay gói khác/ }));
      pickFile(new File(['zip v2'], 'source-v2.zip'));
      m.progress = { id: 'replaced', title: 'Bộ dashboard Next.js', status: 'DETECTING', size_bytes: 100, updated_at: new Date().toISOString() };
      fireEvent.click(screen.getByRole('button', { name: /Tải lên & kiểm định/ }));
      expect(await screen.findByText(/Gói trước \(source\.zip\) vẫn được giữ/, {}, { timeout: 4000 })).toBeTruthy();
      expect(m.remove).not.toHaveBeenCalled();
      expect(stored()).toMatchObject({ assetId: 'replaced', previous: { assetId: 'created', bundle: { name: 'source.zip' } } });

      // The new bundle fails its checks: go back to the one it replaced.
      cleanup(); // reload while it is failed
      m.progress = { id: 'replaced', title: 'Bộ dashboard Next.js', status: 'UPLOAD_FAILED', status_reason: 'INVALID_BUNDLE', size_bytes: 100, updated_at: new Date().toISOString() };
      renderView();
      fireEvent.click(screen.getByRole('button', { name: /Dùng lại gói trước \(source\.zip\)/ }));
      await waitFor(() => expect(m.remove).toHaveBeenCalledWith('replaced'));
      await waitFor(() => expect(stored()).toMatchObject({ assetId: 'created', bundle: { name: 'source.zip' }, previous: null }));
      expect(m.remove).not.toHaveBeenCalledWith('created');
    });

    it('a reload while the replacement uploads goes back to the asset being kept', async () => {
      seed('PASSED');
      m.hash.mockResolvedValue('def456');
      m.create.mockResolvedValue({ asset: { id: 'replaced' }, upload: { part_size: 1024, parts: [] } });
      m.upload.mockImplementation(() => new Promise(() => {})); // still uploading
      renderView();
      step(1, 'Thông tin');
      fireEvent.click(screen.getByRole('button', { name: /Xoá & thay gói khác/ }));
      pickFile(new File(['zip v2'], 'source-v2.zip'));
      fireEvent.click(screen.getByRole('button', { name: /Tải lên & kiểm định/ }));
      await waitFor(() => expect(m.upload).toHaveBeenCalled(), { timeout: 2000 });
      await new Promise((r) => setTimeout(r, 500)); // past the draft debounce
      expect(stored()).toMatchObject({ assetId: 'created', bundle: { name: 'source.zip' } });
      expect(stored().previous ?? null).toBeNull();
      expect(m.remove).not.toHaveBeenCalled();
    });

    it('forgets the draft once the asset is listed', async () => {
      localStorage.setItem(KEY, JSON.stringify({ v: 1, savedAt: Date.now(), assetId: 'created', form: {} }));
      m.progress = { id: 'created', title: 'Uploaded asset', status: 'REGISTERED', sale_status: 'LISTED', asset_type: 'template_web', license: 'commercial', tags: [], size_bytes: 100, updated_at: new Date().toISOString() };
      renderView();
      await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
    });
  });

  describe('watermarked previews chosen in the form', () => {
    const DECK = 'prova-smoke-deck/prova-smoke-deck.pptx';
    const passed = { id: 'created', title: 'Real seller asset', description: 'A seller description.', status: 'PASSED', asset_type: 'template_web', license: 'commercial', tags: [], price_vnd: 500000, price_avax_wei: '1', content_hash: 'abc123', size_bytes: 100, updated_at: new Date().toISOString(), images: [] };
    beforeEach(() => {
      m.listBundle.mockReset().mockResolvedValue([{ path: 'prova-smoke-deck/README.md', size: 10 }, { path: DECK, size: 92080 }]);
      m.previewOptions.mockReset().mockResolvedValue([{ strategy: 'office', count: 1, source_paths: [DECK] }]);
      m.createPreview.mockReset().mockResolvedValue({});
      m.createSitePreview.mockReset().mockResolvedValue({});
      m.listPreviews.mockReset().mockResolvedValue([{ id: 'p1', strategy: 'office', status: 'READY', output_hash: 'h1', pages: [], labels: 'names', watermark: true }]);
      m.publishPreview.mockReset().mockResolvedValue({ id: 'p1', published: true });
    });
    /** On, through the publish confirmation. */
    const toggle = () => {
      fireEvent.click(screen.getByRole('switch', { name: /Tạo bản xem trước/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Bật và tự công khai' }));
    };

    it('the section sits in the sale settings, off by default, and lists what the picked ZIP holds', async () => {
      renderView();
      const section = screen.getByRole('region', { name: 'Bản xem trước có đóng dấu' });
      expect(section.closest('aside')).toBeTruthy();
      expect(within(section).getByRole('switch').getAttribute('aria-checked')).toBe('false');
      pickFile(new File(['zip'], 'deck.zip'));
      toggle();
      expect(((await within(section).findByRole('checkbox', { name: /Tài liệu văn phòng/ })) as HTMLInputElement).checked).toBe(true);
    });

    it('starts the chosen preview once the bundle passes and publishes it when built, with no review step', async () => {
      renderView();
      fill();
      pickFile(new File(['zip'], 'deck.zip'));
      toggle();
      await screen.findByRole('checkbox', { name: /Tài liệu văn phòng/ });
      m.progress = passed;
      submit();
      await waitFor(() => expect(m.createPreview).toHaveBeenCalledWith('created', 'office', DECK));
      expect(m.createPreview).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(m.publishPreview).toHaveBeenCalledWith('created', 'p1', 'h1'), { timeout: 5000 });
      const status = await screen.findByRole('region', { name: 'Tiến độ bản xem trước' }, { timeout: 5000 });
      await waitFor(() => expect(status.textContent).toMatch(/Đã công khai/));
      expect(screen.queryByRole('region', { name: 'Xem lại bản xem trước' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Để sau' })).toBeNull();
    });

    it('switch left off: no preview call and no status', async () => {
      renderView();
      fill();
      pickFile(new File(['zip'], 'deck.zip'));
      m.progress = passed;
      submit();
      await waitFor(() => expect(m.complete).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 30));
      expect(m.previewOptions).not.toHaveBeenCalled();
      expect(m.createPreview).not.toHaveBeenCalled();
      expect(m.publishPreview).not.toHaveBeenCalled();
      expect(screen.queryByRole('region', { name: 'Tiến độ bản xem trước' })).toBeNull();
    });

    it('an unreadable ZIP says so', async () => {
      m.listBundle.mockRejectedValue(new Error('corrupt'));
      renderView();
      pickFile(new File(['zip'], 'deck.zip'));
      toggle();
      expect(await screen.findByText(/Không đọc được danh sách file/)).toBeTruthy();
    });

    it('a new version shows the same section', () => {
      m.parent = { id: 'parent', title: 'Workflow gốc', description: 'Mô tả cũ', category: 'web', asset_type: 'workflow', license: 'extended', tags: ['n8n'], version: 2 };
      renderView('parent');
      expect(screen.getByRole('region', { name: 'Bản xem trước có đóng dấu' })).toBeTruthy();
    });

    it('the upload tour explains it right after licenses', async () => {
      const { tourById } = await import('@/lib/tours');
      const targets = tourById('asset-upload').steps.map((s) => s.target);
      expect(targets.indexOf('upload-previews')).toBe(targets.indexOf('upload-licenses') + 1);
    });
  });

  describe('AI fills the form from the bundle (spec 2026-12-07)', () => {
    const f = (value: unknown, status = 'found') => ({ value, status, reason: '' });
    const out = (over: Record<string, unknown> = {}) => JSON.stringify({
      title: f('Bộ quản trị kho Next.js'), description: f('Dashboard kho hàng.', 'inferred'),
      category: { ...f('web', 'inferred'), new_name: null }, asset_type: f('template_web', 'inferred'),
      tags: f(['nextjs', 'admin']), license: f(null, 'unclear'), suggested_price_vnd: f(null, 'unclear'),
      missing: ['license'], ...over,
    });
    const bar = () => screen.getByRole('region', { name: 'AI điền giúp từ gói' });
    const pickForAi = (file: File) => fireEvent.change(within(bar()).getByLabelText('Chọn gói .zip cho AI đọc'), { target: { files: [file] } });

    it('sits at the top of step 1 with its cost and a tour step before the details', async () => {
      renderView();
      const region = bar();
      expect(region.compareDocumentPosition(screen.getByRole('region', { name: 'Thông tin tài sản' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      within(region).getByText(/50 Credit/);
      expect(region.getAttribute('data-tour')).toBe('upload-ai-fill');
      const { tourById } = await import('@/lib/tours');
      const targets = tourById('asset-upload').steps.map((s) => s.target);
      expect(targets.indexOf('upload-ai-fill')).toBe(targets.indexOf('upload-details') - 1);
    });

    it('uses the picked .zip as the bundle and opens the panel', async () => {
      renderView();
      pickForAi(new File(['zip'], 'kit.zip'));
      expect(screen.getByTestId('ai-panel').textContent).toContain('kit.zip');
      const bundle = screen.getByRole('region', { name: 'Gói mã nguồn' });
      expect(await within(bundle).findByText('kit.zip')).toBeTruthy();
    });

    it('fills title, category, type, description and tags only after Apply', async () => {
      m.aiOut = out();
      renderView();
      pickForAi(new File(['zip'], 'kit.zip'));
      fireEvent.click(screen.getByRole('button', { name: 'AI xong' }));
      const review = await screen.findByRole('region', { name: 'AI đề xuất cho form' });
      expect((screen.getByLabelText(/Tiêu đề/, { selector: 'input[maxlength="120"]:not([aria-label])' }) as HTMLInputElement).value).toBe('');
      fireEvent.click(within(review).getByRole('button', { name: /^Điền vào form/ }));
      expect(screen.queryByRole('region', { name: 'AI đề xuất cho form' })).toBeNull();
      expect((screen.getByPlaceholderText(/VD: Bộ dashboard/) as HTMLInputElement).value).toBe('Bộ quản trị kho Next.js');
      expect(screen.getByLabelText('Mô tả')).toHaveProperty('value', 'Dashboard kho hàng.');
      screen.getByText('nextjs');
      screen.getByText(/Đã điền vào form/);
    });

    it('saves a new category as other plus its name as a tag', async () => {
      m.aiOut = out({ category: { ...f('other'), new_name: 'Chatbot AI' } });
      renderView();
      pickForAi(new File(['zip'], 'kit.zip'));
      fireEvent.click(screen.getByRole('button', { name: 'AI xong' }));
      fireEvent.click(within(await screen.findByRole('region', { name: 'AI đề xuất cho form' })).getByRole('button', { name: /^Điền vào form/ }));
      expect((screen.getByRole('combobox', { name: 'Danh mục' }) as HTMLInputElement).value).toBe('Chatbot AI');
      fireEvent.click(screen.getByRole('button', { name: /^Thương mại/ }));
      fireEvent.change(screen.getByLabelText(/^Giá \(VND\)/), { target: { value: '1.500.000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Bán gói này' }));
      fireEvent.click(screen.getByRole('checkbox', { name: /Tôi cam kết/ }));
      await waitFor(() => expect(screen.getByText('Sẵn sàng tải lên')).toBeTruthy());
      submit();
      await waitFor(() => expect(m.create).toHaveBeenCalled());
      expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ category: 'other', asset_type: 'template_web', tags: ['nextjs', 'admin', 'chatbot-ai'] }));
    });

    it('is hidden when an uploaded asset is reopened (a picked .zip would replace its bundle)', () => {
      const off = { on: false, price_vnd: '', price_avax: '', slots: 3, attribution: false, prior: '', note: '' };
      localStorage.setItem('prova_asset_draft:acc-1:new', JSON.stringify({ v: 1, savedAt: Date.now(), assetId: 'created',
        bundle: { name: 'source.zip', size: 3, lastModified: 1, hash: 'abc123' },
        form: { title: 'Bộ dashboard Next.js', description: '', category: 'web', asset_type: 'source_code', tags: [], customCategory: '', warranty: true, licenses: { personal: off, commercial: off, extended: off } } }));
      m.progress = { id: 'created', title: 'Bộ dashboard Next.js', status: 'DETECTING', size_bytes: 100, updated_at: new Date().toISOString() };
      renderView();
      fireEvent.click(screen.getByRole('button', { name: 'Xem bước 1: Thông tin' }));
      screen.getByRole('region', { name: 'Thông tin tài sản' });
      expect(screen.queryByRole('region', { name: 'AI điền giúp từ gói' })).toBeNull();
    });
  });
});
