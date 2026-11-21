import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { ApiError } from '../../../lib/api';
import { ATTACH_ACCEPT, NDA_DISCLAIMER, addDays, vnToday, type Job } from '../../../lib/jobs';
import ClientPostJobView from './ClientPostJobView';

const m = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  publish: vi.fn(),
  removeAttachment: vi.fn(),
  upload: vi.fn(),
  getJob: vi.fn(),
  jobView: undefined as unknown,
  proposals: undefined as unknown,
  budgetAI: {} as { data?: unknown; isFetching: boolean; isError: boolean },
  // What a succeeded Smart Assist run returns when its (faked) button is clicked (ADR-059).
  assistOut: '' as string,
  nda: {} as { data?: unknown; isFetching: boolean; error: unknown },
  // GET /jobs/nda-templates (ADR-014), cut down to one editable and one locked article
  templates: [
    { code: 'general-v2', name: 'Chung', articles: [
      { title: 'Thông tin mật', body: 'Mọi tài liệu của job.', locked: false },
      { title: 'Phạt vi phạm', body: 'Phạt %PENALTY%.', locked: true },
    ] },
    { code: 'software-v1', name: 'Phần mềm', articles: [
      { title: 'Mã nguồn', body: 'Không sao chép mã nguồn.', locked: false },
      { title: 'Phạt vi phạm', body: 'Phạt %PENALTY%.', locked: true },
    ] },
  ],
}));

// Pure helpers (validateStep, demoPriceTiers, …) stay real; only network-facing hooks are faked.
vi.mock('../billing/AiConfirmDialog', () => ({
  default: ({ labels, text, onApply }: { labels?: { idle: string }; text: string; onApply: (out: string) => void }) => (
    <button type="button" disabled={!text} onClick={() => onApply(m.assistOut)}>{labels?.idle ?? 'Tối ưu bằng AI'}</button>
  ),
}));
// ADR-059: the wizard reads the Smart Assist price and the balance; no QueryClient in these tests.
vi.mock('../../../lib/billing', () => ({ usePlans: () => ({ data: undefined }), useBillingMe: () => ({ data: undefined }) }));
vi.mock('../../../lib/jobs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/jobs')>();
  const mut = (fn: unknown) => ({ mutateAsync: fn, isPending: false });
  return {
    ...real,
    useJob: () => ({ data: m.jobView }),
    useJobProposals: (id?: string) => ({ data: id ? m.proposals : undefined }),
    useJobMutations: () => ({
      create: mut(m.create),
      update: mut(m.update),
      publish: mut(m.publish),
      removeAttachment: mut(m.removeAttachment),
      close: mut(vi.fn()),
      remove: mut(vi.fn()),
      submitProposal: mut(vi.fn()),
      withdrawProposal: mut(vi.fn()),
      previewNdaVersion: mut(vi.fn()),
      createNdaVersion: mut(vi.fn()),
    }),
    uploadAttachment: m.upload,
    getJobView: m.getJob,
    useAttachmentImage: () => ({ data: undefined, isError: false }),
    useJobBudgetSuggestion: () => m.budgetAI,
    useNdaTemplates: () => ({ data: m.templates }),
    // Only a mounted preview asks for the text.
    useJobNda: (_id: string | undefined, enabled: boolean) => (enabled ? m.nda : { data: undefined, isFetching: false, error: null }),
  };
});

const job = (over: Partial<Job> = {}): Job => ({
  id: 'j1', client_id: 'c1', visibility: 'public', summary: '', nda_penalty_vnd: 0, nda_extra_terms: '', nda_template: '', nda_mode: '', nda_articles: null, nda_file_id: null, nda_version: 0, status: 'draft', title: '', category: '', project_type: '', level: '', skills: [],
  description: '', deliverables: [], target_audience: '', figma_url: '', budget_type: '', budget_min_vnd: 0,
  budget_max_vnd: 0, duration_days: 0, deadline: '', close_reason: '', published_at: null, closed_at: null,
  created_at: '', updated_at: '', ...over,
});

const type = (el: Element, value: string) => fireEvent.change(el, { target: { value } });
const next = () => fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/ }));
const fileInput = () => document.querySelector('input[type=file]:not([data-job-import])') as HTMLInputElement;

function renderView() {
  const onContinue = vi.fn();
  render(<ClientPostJobView lang="VN" theme="light" onContinueToMatching={onContinue} />);
  return onContinue;
}

function fillStep1() {
  type(screen.getByPlaceholderText('VD: Thiết kế landing page cho ứng dụng AI'), 'Thiết kế landing page cho AI');
  type(screen.getByDisplayValue('Chọn danh mục dự án'), 'design');
  const skill = screen.getByPlaceholderText('Tìm hoặc nhập kỹ năng mới...');
  type(skill, 'Figma');
  fireEvent.keyDown(skill, { key: 'Enter' });
}

async function toStep2() {
  fillStep1();
  next();
  await screen.findByText('Yêu cầu chi tiết & Bàn giao');
}

function fillStep2() {
  type(screen.getByPlaceholderText(/Nêu chi tiết bối cảnh dự án/), 'Cần một landing page cho sản phẩm AI, bàn giao file Figma và design system đầy đủ.');
  const deliverable = screen.getByPlaceholderText('Tìm hoặc nhập sản phẩm bàn giao...');
  type(deliverable, 'File Figma');
  fireEvent.keyDown(deliverable, { key: 'Enter' });
}

/** From step 2 (already filled) through budget to the given step. */
async function from2(to: 4 | 5, min = '5.000.000', max = '10.000.000') {
  next();
  await screen.findByText('Thiết lập Ngân sách & Thời hạn');
  type(screen.getByPlaceholderText('VD: 5.000.000'), min);
  type(screen.getByPlaceholderText('VD: 10.000.000'), max);
  next();
  await screen.findByText(/Ước lượng tham khảo/);
  if (to === 5) {
    next();
    await screen.findByRole('button', { name: /Xác nhận & Đăng Job/ });
  }
}

async function toStep(to: 4 | 5, min?: string, max?: string) {
  await toStep2();
  fillStep2();
  await from2(to, min, max);
}

/** A promise plus its resolver, to hold a mocked call mid-flight. */
function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const publishButton = () => screen.getByRole('button', { name: /Xác nhận & Đăng Job/ });
/** Ticks the commitment box on step 5; it is never pre-ticked. */
const agree = () => fireEvent.click(screen.getByLabelText(/Tôi cam kết thông tin job/));

// Multi-step wizard flows take ~1s alone but blow past the 5s default under full-suite load.
describe('ClientPostJobView', { timeout: 20_000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.jobView = undefined;
    m.proposals = undefined;
    m.budgetAI = { data: undefined, isFetching: false, isError: true }; // ai-service unreachable unless a test says so
    m.nda = { data: undefined, isFetching: false, error: null };
    localStorage.clear();
  });
  afterEach(cleanup);

  const DRAFT = 'prova_job_draft:anon:new';

  it('TestPostJob_Typing_KeepsADraftInThisBrowser', async () => {
    renderView();
    type(screen.getByPlaceholderText('VD: Thiết kế landing page cho ứng dụng AI'), 'Logo cho quán cà phê nhỏ');
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT) ?? '{}').wizard?.title).toBe('Logo cho quán cà phê nhỏ'));
    expect(await screen.findByText(/Đã lưu nháp trên máy lúc/)).toBeTruthy();
  });

  it('TestPostJob_Reload_RestoresDraftStepAndCanStartOver', async () => {
    const saved = { title: 'Logo cho quán cà phê nhỏ', category: 'design', skills: ['Figma'], fixedBudget: '8000000', budgetType: 'fixed' };
    localStorage.setItem(DRAFT, JSON.stringify({ v: 1, savedAt: Date.now(), step: 3, jobId: null, wizard: saved }));
    renderView();
    expect(await screen.findByText('Thiết lập Ngân sách & Thời hạn')).toBeTruthy();
    expect((screen.getByLabelText('Ngân sách cố định') as HTMLInputElement).value).toBe('8.000.000');
    expect(screen.getByText(/Đã khôi phục nội dung bạn nhập dở/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Nhập lại từ đầu' }));
    expect(await screen.findByText('Thông tin cơ bản của Job')).toBeTruthy();
    expect((screen.getByPlaceholderText('VD: Thiết kế landing page cho ứng dụng AI') as HTMLInputElement).value).toBe('');
    expect(screen.queryByText(/Đã khôi phục nội dung bạn nhập dở/)).toBeNull();
    expect(localStorage.getItem(DRAFT)).toBeNull();
  });

  it('TestPostJob_Publish_DropsTheLocalDraft', async () => {
    m.create.mockResolvedValue(job());
    m.publish.mockResolvedValue(job({ status: 'open' }));
    const onContinue = renderView();
    await toStep(5);
    await waitFor(() => expect(localStorage.getItem(DRAFT)).not.toBeNull());
    agree();
    fireEvent.click(publishButton());
    await waitFor(() => expect(onContinue).toHaveBeenCalled());
    expect(localStorage.getItem(DRAFT)).toBeNull();
  });

  it('TestPostJob_Commitment_NotPreTicked_PublishBlockedUntilTicked', async () => {
    m.create.mockResolvedValue(job());
    m.publish.mockResolvedValue(job({ status: 'open' }));
    const onContinue = renderView();
    await toStep(5);
    const box = screen.getByLabelText(/Tôi cam kết thông tin job/) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(publishButton());
    expect((await screen.findByRole('alert')).textContent).toContain('Vui lòng xác nhận điều khoản trước khi đăng job.');
    expect(m.publish).not.toHaveBeenCalled();
    agree();
    fireEvent.click(publishButton());
    await waitFor(() => expect(onContinue).toHaveBeenCalled());
  });

  it('TestPostJob_Commitment_WordingHasNoEscrow', async () => {
    m.create.mockResolvedValue(job());
    renderView();
    await toStep(5);
    const label = document.querySelector('label[for="terms-check"]')?.textContent ?? '';
    expect(label).toBe('Tôi cam kết thông tin job là chính xác và không vi phạm pháp luật hay quyền của bên thứ ba.');
    expect(label).not.toMatch(/escrow|ký quỹ/i); // ADR-011
  });

  it('TestPostJob_Deliverables_CustomRowAndLimitOfTen', async () => {
    renderView();
    await toStep2();
    const input = screen.getByLabelText('Danh sách sản phẩm bàn giao (Deliverables)');
    fireEvent.focus(input);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm mục khác (tự nhập)' }));
    expect(document.activeElement).toBe(input);
    expect(screen.getByText(/Gõ tên sản phẩm bàn giao rồi nhấn Enter/)).toBeTruthy();
    for (let i = 1; i <= 11; i++) {
      type(input, `Bàn giao số ${i}`);
      fireEvent.keyDown(input, { key: 'Enter' });
    }
    expect(screen.getByText('Bàn giao số 10')).toBeTruthy();
    expect(screen.queryByText('Bàn giao số 11')).toBeNull();
    expect((await screen.findByRole('alert')).textContent).toContain('Tối đa 10 sản phẩm bàn giao.');
  });

  it('TestPostJob_EmptyTitle_ToastAndStaysOnStep1', async () => {
    renderView();
    const title = screen.getByPlaceholderText('VD: Thiết kế landing page cho ứng dụng AI') as HTMLInputElement;
    expect(title.value).toBe('');
    next();
    const toast = await screen.findByRole('alert');
    expect(toast.textContent).toContain('Tiêu đề công việc');
    expect(toast.textContent).toContain('Tối thiểu 10 ký tự');
    expect(screen.getByText('Thông tin cơ bản của Job')).toBeTruthy();
  });

  it('TestPostJob_FileInput_AcceptsOnlyAllowlist', async () => {
    renderView();
    await toStep2();
    expect(fileInput().getAttribute('accept')).toBe(ATTACH_ACCEPT);
    expect(screen.queryByText('Brand_Guidelines_v2.pdf')).toBeNull();
    expect(screen.getByRole('button', { name: /Tối ưu bằng AI/ })).toBeTruthy();
  });

  it('TestPostJob_DropzoneKeyboard_EnterAndSpaceOpenFileDialog', async () => {
    renderView();
    await toStep2();
    const click = vi.spyOn(fileInput(), 'click').mockImplementation(() => {});
    const zone = screen.getByRole('button', { name: /Kéo thả tài liệu/ });
    expect(zone.getAttribute('tabindex')).toBe('0');
    fireEvent.keyDown(zone, { key: 'Enter' });
    fireEvent.keyDown(zone, { key: ' ' });
    fireEvent.keyDown(zone, { key: 'a' });
    expect(click).toHaveBeenCalledTimes(2);
  });

  it('TestPostJob_LookalikeFigmaHost_InlineError', async () => {
    renderView();
    await toStep2();
    const figma = screen.getByPlaceholderText('https://www.figma.com/design/…');
    type(figma, 'https://figma.com.evil.io/design/AbCdEfGhIj12');
    fireEvent.blur(figma);
    const err = screen.getByText(/Link Figma không hợp lệ/);
    expect(figma.getAttribute('aria-describedby')).toBe(err.id);
  });

  it('TestPostJob_Step4_DemoBadgeNoFabricatedNumbers', async () => {
    renderView();
    await toStep(4);
    const text = document.body.textContent ?? '';
    expect(text).toContain('demo');
    expect(text).not.toContain('96.8%');
    expect(text).not.toContain('v3.2');
    expect(text).not.toContain('82 / 100');
    expect(text).toContain('5.000.000 - 10.000.000'); // recommended tier = the client's own budget
  });

  it('TestPostJob_Step4_SliderIsLocalApplyWritesClampedBudget', async () => {
    renderView();
    await toStep(4, '100.000', '200.000');
    const budget = () => (screen.getByText('Ngân sách của bạn').nextElementSibling?.textContent ?? '').replace(/\s/g, ' ');
    expect(budget()).toBe('100.000 ₫ - 200.000 ₫');

    // economy = [80.000, 100.000]: Apply must not go below the 100.000 VND minimum
    fireEvent.click(screen.getByText('Phổ thông'));
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng mức giá đã chọn/ }));
    expect(budget()).toBe('100.000 ₫ - 100.000 ₫');

    // moving the slider changes nothing until Apply (premium is now [100.000, 130.000])
    const slider = screen.getByRole('slider') as HTMLInputElement;
    expect([slider.min, slider.max]).toEqual(['80000', '130000']);
    fireEvent.change(slider, { target: { value: '120000' } });
    expect(screen.getByText('120.000 VND')).toBeTruthy();
    expect(budget()).toBe('100.000 ₫ - 100.000 ₫');
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng mức giá đã chọn/ }));
    expect(budget()).toBe('105.000 ₫ - 135.000 ₫'); // premium width (30.000) centred on 120.000
  });

  const AI = {
    p25: 4_500_000, p50: 6_000_000, p75: 7_500_000, currency: 'VND',
    effort_days: { p25: 1, p50: 8, p75: 12 }, used_effort_days: 8, effort_basis: 'category', effort_sample_size: 31552,
    day_rate: { lo: 562_000, mid: 750_000, hi: 937_000 }, rate_level: 'beginner', rate_source: 'TopCV',
    confidence: 'medium', source: 'vn_salary_topcv_2025_2026', notes: [],
  };
  const EFFORT = 'Khối lượng ước tính (ngày công)';
  const toStep3 = async () => {
    await toStep2();
    fillStep2();
    next();
    await screen.findByText('Thiết lập Ngân sách & Thời hạn');
  };
  const field = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

  it('TestPostJob_Step3_AIPrefillsEmptyBudgetAndCanBeReused', async () => {
    m.budgetAI = { data: AI, isFetching: false, isError: false };
    renderView();
    await toStep3();
    expect([field('Tối thiểu (Min)'), field('Tối đa (Max)')]).toEqual(['4.500.000', '7.500.000']);
    expect(field(EFFORT)).toBe('8');
    const card = screen.getByText(/AI đề xuất:/).parentElement?.textContent ?? '';
    expect(card).toContain('4.500.000 – 7.500.000 VND');
    expect(card).toContain('8 ngày công × 562.000 – 937.000 ₫/ngày (Thiết kế & UI/UX, Nhập môn');
    expect(card).toContain('từ 31.552 hợp đồng freelance tương tự, thường 1 – 12 ngày công');
    expect(card).not.toContain('Upwork');

    // the client's number wins; the button brings the AI range back
    type(screen.getByLabelText('Tối thiểu (Min)'), '3.000.000');
    expect(field('Tối thiểu (Min)')).toBe('3.000.000');
    fireEvent.click(screen.getByRole('button', { name: 'Dùng lại giá AI' }));
    expect(field('Tối thiểu (Min)')).toBe('4.500.000');

    // switching to an empty fixed budget fills the middle rate
    fireEvent.click(screen.getByText('Giá cố định (Fixed)'));
    expect(field('Ngân sách cố định')).toBe('6.000.000');
  });

  it('TestPostJob_Step3_AIBudgetFollowsWorkDaysUntilTheClientTypesOne', async () => {
    m.budgetAI = { data: AI, isFetching: false, isError: false };
    renderView();
    await toStep3();
    expect(field('Tối thiểu (Min)')).toBe('4.500.000');

    // fewer work days: the AI-filled budget follows, the client's work days stay
    m.budgetAI = { data: { ...AI, p25: 1_700_000, p50: 2_200_000, p75: 2_800_000, used_effort_days: 3 }, isFetching: false, isError: false };
    type(screen.getByLabelText(EFFORT), '3');
    expect([field(EFFORT), field('Tối thiểu (Min)'), field('Tối đa (Max)')]).toEqual(['3', '1.700.000', '2.800.000']);
    expect(screen.getByText('Làm toàn thời gian thì cần khoảng 3 ngày làm việc.')).toBeTruthy();
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT) ?? '{}').wizard?.effortDays).toBe('3'));

    // once the client types a budget, a new suggestion leaves it alone
    type(screen.getByLabelText('Tối thiểu (Min)'), '2.000.000');
    m.budgetAI = { data: { ...AI, p25: 2_300_000, p50: 2_900_000, p75: 3_700_000, used_effort_days: 4 }, isFetching: false, isError: false };
    type(screen.getByLabelText(EFFORT), '4');
    expect(field('Tối thiểu (Min)')).toBe('2.000.000');
  });

  it('TestPostJob_EditJob_KeepsSavedWorkDays', async () => {
    m.budgetAI = { data: AI, isFetching: false, isError: false };
    const saved = job({
      title: 'Thiết kế logo cho quán cà phê', category: 'design', level: 'beginner', skills: ['Logo'],
      description: 'Cần thiết kế bộ nhận diện logo cho quán cà phê nhỏ ở trung tâm thành phố, phong cách tối giản.',
      deliverables: ['Logo'], budget_type: 'fixed', budget_min_vnd: 3_000_000, budget_max_vnd: 3_000_000,
      duration_days: 10, deadline: '2099-01-01', effort_days: 5,
    });
    m.jobView = { job: saved, applicants_count: 0, access: 'full', attachments: [] };
    render(<ClientPostJobView lang="VN" theme="light" initialJob={saved} onContinueToMatching={vi.fn()} />);
    next();
    await screen.findByText('Yêu cầu chi tiết & Bàn giao');
    next();
    await screen.findByText('Thiết lập Ngân sách & Thời hạn');
    expect(field(EFFORT)).toBe('5'); // not the AI's 8
  });

  it('TestPostJob_ImportBar_ProminentButtonOnlyForNewJobs', () => {
    renderView();
    const bar = document.querySelector('[data-tour="postjob-ai-import"]') as HTMLElement;
    expect(within(bar).getByText('Đã có file mô tả công việc?')).toBeTruthy();
    expect(within(bar).getByRole('button', { name: 'Tạo job từ tài liệu' })).toBeTruthy(); // no price on upload
    expect(within(bar).queryByText(/Trợ lý AI/)).toBeNull();
    expect((bar.querySelector('input[type=file]') as HTMLInputElement).accept).toBe('.docx,.xlsx,.txt,.csv,.pdf');
  });

  it('TestPostJob_SmartAssist_NothingChangesUntilApply', async () => {
    const F = (value: unknown) => ({ value, status: 'inferred', reason: 'Vì mô tả nói vậy' });
    m.assistOut = JSON.stringify({
      level: F('expert'), skills: F(['Figma']), target_audience: F('Startup AI'), effort_days: F(6), duration_days: F(12),
      deliverables: [{ name: 'Design system', explanation: 'Bộ quy chuẩn', expected_result: 'Thư viện Figma', status: 'inferred' }],
      missing: [],
    });
    renderView();
    await toStep2();
    expect((screen.getByRole('button', { name: 'Trợ lý AI' }) as HTMLButtonElement).disabled).toBe(true);
    fillStep2();
    fireEvent.click(screen.getByRole('button', { name: 'Trợ lý AI' }));
    const panel = await screen.findByRole('region', { name: 'Gợi ý của Trợ lý AI' });
    // Nothing applied yet: the form still has only the deliverable typed by hand.
    expect(screen.queryByText('Design system', { selector: 'span' })).toBeNull();
    fireEvent.click(within(panel).getByLabelText('Design system', { selector: 'input[type=checkbox]' }));
    fireEvent.click(within(panel).getByLabelText('Đối tượng người dùng mục tiêu', { selector: 'input[type=checkbox]' }));
    fireEvent.click(within(panel).getByRole('button', { name: 'Áp dụng 2 mục đã chọn' }));
    expect(screen.queryByRole('region', { name: 'Gợi ý của Trợ lý AI' })).toBeNull();
    expect(screen.getByDisplayValue('Startup AI')).toBeTruthy();
    expect(screen.getAllByText('Design system').length).toBeGreaterThan(0);
  });

  it('TestPostJob_Step3_DurationShorterThanWorkDays_Warns', async () => {
    m.budgetAI = { data: AI, isFetching: false, isError: false };
    renderView();
    await toStep3();
    // the default 7-day duration is shorter than the 8 work days the AI filled
    expect(screen.getByText(/Thời hạn ngắn hơn khối lượng 8 ngày công/)).toBeTruthy();
    type(screen.getByDisplayValue('7'), '10');
    expect(screen.queryByText(/Thời hạn ngắn hơn khối lượng/)).toBeNull();
    expect(screen.getByText('Làm toàn thời gian thì cần khoảng 8 ngày làm việc.')).toBeTruthy();
  });

  it('TestPostJob_Step3_AINeverOverwritesABudgetTheClientHas', async () => {
    m.budgetAI = { data: AI, isFetching: false, isError: false };
    const saved = { title: 'Logo cho quán cà phê nhỏ', category: 'design', skills: ['Figma'], fixedBudget: '8000000', budgetType: 'fixed' };
    localStorage.setItem(DRAFT, JSON.stringify({ v: 1, savedAt: Date.now(), step: 3, jobId: null, wizard: saved }));
    renderView();
    await screen.findByText('Thiết lập Ngân sách & Thời hạn');
    expect(field('Ngân sách cố định')).toBe('8.000.000');
    expect(screen.getByText(/AI đề xuất:/)).toBeTruthy();
  });

  it('TestPostJob_Step3_AIUnavailable_SaysSoAndLeavesBudgetEmpty', async () => {
    renderView();
    await toStep3();
    expect(field('Tối thiểu (Min)')).toBe('');
    expect(screen.getByText(/Chưa lấy được gợi ý giá từ AI/)).toBeTruthy();
  });

  it('TestPostJob_Step4_AITiersFromMarketQuantiles', async () => {
    m.budgetAI = { data: AI, isFetching: false, isError: false };
    renderView();
    await toStep3();
    next();
    await screen.findByText('Gợi ý AI · đơn giá ngày công Việt Nam');
    const text = document.body.textContent ?? '';
    expect(text).not.toContain('demo');
    expect(text).not.toContain('Upwork');
    for (const band of ['4.500.000 - 6.000.000', '4.500.000 - 7.500.000', '6.000.000 - 7.500.000']) expect(text).toContain(band);
    const slider = screen.getByRole('slider') as HTMLInputElement;
    expect([slider.min, slider.max]).toEqual(['4500000', '7500000']);

    fireEvent.click(screen.getByText('Chuyên gia cao cấp'));
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng mức giá đã chọn/ }));
    const budget = (screen.getByText('Ngân sách của bạn').nextElementSibling?.textContent ?? '').replace(/\s/g, ' ');
    expect(budget).toBe('6.000.000 ₫ - 7.500.000 ₫');
    expect(screen.getByRole('button', { name: /Đã áp dụng: 6.000.000/ })).toBeTruthy();
  });

  it('TestPostJob_FirstUpload_CreatesDraftThenShowsScanChips', async () => {
    m.create.mockResolvedValue(job());
    m.upload.mockImplementation(async (_id: string, file: File, onState: (a: object) => void) => {
      const id = file.name === 'brief.pdf' ? 'a1' : 'a2';
      onState({ id, scan_status: 'pending', progress: 0 });
      onState({ id, progress: 1 });
      onState(file.name === 'brief.pdf' ? { id, scan_status: 'clean' } : { id, scan_status: 'rejected', reject_reason: 'infected' });
    });
    renderView();
    await toStep2();
    fireEvent.change(fileInput(), {
      target: { files: [new File(['%PDF'], 'brief.pdf'), new File(['x'], 'eicar.png'), new File(['x'], 'tool.rar')] },
    });
    expect(await screen.findByText('An toàn')).toBeTruthy();
    expect(await screen.findByText('Bị từ chối')).toBeTruthy();
    expect(screen.getByText('Phát hiện mã độc')).toBeTruthy();
    const region = screen.getAllByRole('status').find((el) => el.textContent?.includes('eicar.png'));
    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(region?.textContent).toContain('Bị từ chối');
    expect(region?.textContent).toContain('Phát hiện mã độc');
    expect(m.create).toHaveBeenCalledTimes(1);
    expect(m.upload.mock.calls.map((c) => [c[0], (c[1] as File).name])).toEqual([['j1', 'brief.pdf'], ['j1', 'eicar.png']]);
    expect(screen.getByRole('alert').textContent).toContain('tool.rar');
    expect(screen.queryByText('tool.rar')).toBeNull();
  });

  it('TestPostJob_PublishPending_MarksFileThenRemoveAndPublish', async () => {
    m.create.mockResolvedValue(job());
    m.update.mockResolvedValue(job());
    m.upload.mockImplementation(async (_id: string, _f: File, onState: (a: object) => void) => {
      onState({ id: 'a1', scan_status: 'pending', progress: 0 });
      onState({ id: 'a1', progress: 1 });
      throw new ApiError(503, 'SCAN_UNAVAILABLE', 'scanner down');
    });
    m.publish
      .mockRejectedValueOnce(new ApiError(409, 'ATTACHMENTS_PENDING', 'pending', { pending_ids: ['a1'] }))
      .mockResolvedValueOnce(job({ status: 'open' }));
    const del = deferred();
    m.removeAttachment.mockReturnValue(del.promise);
    const onContinue = renderView();
    await toStep2();
    fireEvent.change(fileInput(), { target: { files: [new File(['x'], 'big.zip')] } });
    expect(await screen.findByText('Chưa quét xong')).toBeTruthy();
    fillStep2();
    await from2(5);

    agree();
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận & Đăng Job/ }));
    expect(await screen.findByText(/Xoá tệp này để đăng job/)).toBeTruthy(); // back on step 2, file flagged
    expect(m.update).toHaveBeenCalledWith(expect.objectContaining({ id: 'j1' }));
    const remove = screen.getByRole('button', { name: 'Xoá tệp big.zip' }) as HTMLButtonElement;
    fireEvent.click(remove);
    await waitFor(() => expect(remove.disabled).toBe(true));
    fireEvent.click(remove);
    expect(m.removeAttachment).toHaveBeenCalledTimes(1);
    expect(m.removeAttachment).toHaveBeenCalledWith({ jobId: 'j1', attachmentId: 'a1' });
    del.resolve();
    await waitFor(() => expect(screen.queryByText('big.zip')).toBeNull());

    await from2(5);
    fireEvent.click(await screen.findByRole('button', { name: /Xác nhận & Đăng Job/ }));
    await waitFor(() => expect(onContinue).toHaveBeenCalledWith(job({ status: 'open' })));
  });

  it('TestPostJob_ServerValidationError_JumpsToEarliestStep', async () => {
    m.create.mockResolvedValue(job());
    m.publish.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'invalid input', { fields: { deadline: 'must be after today', title: 'required' } }),
    );
    renderView();
    await toStep(5);
    agree();
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận & Đăng Job/ }));
    expect(await screen.findByText('Thông tin cơ bản của Job')).toBeTruthy();
    const toast = screen.getByRole('alert').textContent ?? '';
    expect(toast).toContain('Tiêu đề công việc: Giá trị chưa hợp lệ');
    expect(toast).not.toContain('required');
  });

  it('TestPostJob_PublishInvalidState_JobSpecificMessage', async () => {
    m.create.mockResolvedValue(job());
    m.publish.mockRejectedValue(new ApiError(409, 'INVALID_STATE', 'job is closed'));
    renderView();
    await toStep(5);
    agree();
    fireEvent.click(publishButton());
    expect((await screen.findByRole('alert')).textContent).toContain('Job đã đóng hoặc đổi trạng thái, hãy tải lại.');
  });

  it('TestPostJob_RemoveBeforeServerId_DeletesOnceIdArrives', async () => {
    m.create.mockResolvedValue(job());
    m.removeAttachment.mockResolvedValue(undefined);
    const gate = deferred();
    m.upload.mockImplementation(async (_id: string, _f: File, onState: (a: object) => void) => {
      await gate.promise; // still declaring when the client removes the row
      onState({ id: 'a5', scan_status: 'pending', progress: 0 });
      onState({ id: 'a5', progress: 1 });
      onState({ id: 'a5', scan_status: 'clean' });
    });
    renderView();
    await toStep2();
    fireEvent.change(fileInput(), { target: { files: [new File(['x'], 'late.pdf')] } });
    expect(await screen.findByText('Đang tải lên')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá tệp late.pdf' }));
    expect(screen.queryByText('late.pdf')).toBeNull();
    expect(m.removeAttachment).not.toHaveBeenCalled(); // no id yet

    gate.resolve();
    await waitFor(() => expect(m.removeAttachment).toHaveBeenCalledWith({ jobId: 'j1', attachmentId: 'a5' }));
    expect(m.removeAttachment).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('late.pdf')).toBeNull(); // later scan results don't resurrect the row
    expect(screen.queryByText('An toàn')).toBeNull();
  });

  it('TestPostJob_RemoveBeforeServerId_DeleteFails_RowComesBack', async () => {
    m.create.mockResolvedValue(job());
    m.removeAttachment.mockRejectedValue(new ApiError(429, 'RATE_LIMITED', 'slow down'));
    const gate = deferred();
    m.upload.mockImplementation(async (_id: string, _f: File, onState: (a: object) => void) => {
      await gate.promise;
      onState({ id: 'a6', scan_status: 'pending', progress: 0 });
    });
    renderView();
    await toStep2();
    fireEvent.change(fileInput(), { target: { files: [new File(['x'], 'keep.pdf')] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá tệp keep.pdf' }));
    expect(screen.queryByText('keep.pdf')).toBeNull();
    gate.resolve();
    // still on the server: the row returns with the reason, removable again
    expect(await screen.findByText('keep.pdf')).toBeTruthy();
    expect(screen.getByText(/vượt giới hạn thao tác/)).toBeTruthy();
  });

  it('TestPostJob_PublishWhileScanning_BlockedWithToast', async () => {
    m.create.mockResolvedValue(job());
    m.upload.mockImplementation(async (_id: string, _f: File, onState: (a: object) => void) => {
      onState({ id: 'a1', scan_status: 'pending', progress: 0 });
      onState({ id: 'a1', progress: 1 });
      await new Promise(() => {}); // the scan never finishes in this test
    });
    renderView();
    await toStep2();
    fireEvent.change(fileInput(), { target: { files: [new File(['x'], 'scan.pdf')] } });
    expect(await screen.findByText('Đang quét')).toBeTruthy();
    fillStep2();
    await from2(5);
    fireEvent.click(publishButton());
    expect((await screen.findByRole('alert')).textContent).toContain('Đang quét tệp, vui lòng đợi');
    expect(m.update).not.toHaveBeenCalled();
    expect(m.publish).not.toHaveBeenCalled();
  });

  it('TestPostJob_UploadFailsBeforeId_ChipSaysUploadFailed', async () => {
    m.create.mockResolvedValue(job());
    m.upload.mockRejectedValue(new ApiError(409, 'ATTACHMENT_LIMIT', 'limit'));
    renderView();
    await toStep2();
    fireEvent.change(fileInput(), { target: { files: [new File(['x'], 'eleventh.pdf')] } });
    expect(await screen.findByText('Tải lên thất bại')).toBeTruthy();
    expect(screen.getByText('Job này đã đạt số tệp đính kèm tối đa.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá tệp eleventh.pdf' }));
    expect(screen.queryByText('eleventh.pdf')).toBeNull();
    expect(m.removeAttachment).not.toHaveBeenCalled(); // nothing was stored server-side
  });

  it('TestPostJob_InitialJob_PrefillsFormAndFlagsLeftoverPendingFile', async () => {
    const saved = job({
      title: 'Thiết kế logo cho quán cà phê', category: 'design', skills: ['Logo'], budget_type: 'fixed',
      budget_min_vnd: 3_000_000, budget_max_vnd: 3_000_000, duration_days: 10, deadline: '2099-01-01',
    });
    m.jobView = {
      job: saved,
      applicants_count: 0,
      access: 'full',
      attachments: [{ id: 'a7', job_id: 'j1', filename: 'old.pdf', size_bytes: 2048, mime_type: 'application/pdf', scan_status: 'pending', reject_reason: '', scanned_at: null, created_at: '' }],
    };
    render(<ClientPostJobView lang="VN" theme="light" initialJob={saved} onContinueToMatching={vi.fn()} />);
    expect((screen.getByPlaceholderText('VD: Thiết kế landing page cho ứng dụng AI') as HTMLInputElement).value).toBe(saved.title);
    expect(screen.getByText('Bản nháp')).toBeTruthy();
    next();
    await screen.findByText('Yêu cầu chi tiết & Bàn giao');
    expect(screen.getByText('old.pdf')).toBeTruthy();
    expect(screen.getByText('Chưa quét xong')).toBeTruthy();
    expect(screen.getByText(/Xoá tệp này để đăng job/)).toBeTruthy();
  });

  describe('visibility and NDA (step 1)', () => {
    const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement;
    const pick = (name: string) => fireEvent.click(radio(name));
    const summary = () => screen.getByLabelText(/Tóm tắt công khai/, { selector: 'textarea' }) as HTMLTextAreaElement;
    const templateSelect = () => screen.getByLabelText('Mẫu NDA', { selector: 'select' }) as HTMLSelectElement;
    const articleTitles = () => screen.getAllByRole('listitem').map((li) => li.querySelector('span.truncate')?.textContent).filter(Boolean);
    const penalty = () => screen.getByLabelText('Mức phạt vi phạm (VND)') as HTMLInputElement;
    const extraTerms = () => screen.getByLabelText(/Phạm vi bảo mật bổ sung/) as HTMLTextAreaElement;
    const preview = () => screen.getByRole('button', { name: 'Xem trước NDA' });
    const NDA_JOB = { visibility: 'nda', summary: 'Ứng dụng ví cho thị trường Việt Nam', nda_penalty_vnd: 50_000_000, nda_extra_terms: 'Không chia sẻ mã nguồn' } as const;
    // GET /jobs/:id/nda (ADR-014 shape) of a draft: version 0, nda-v1 text, no articles
    const NDA_TEXT = {
      version: 0, current: true, mode: 'template', template: 'nda-v1', text: 'BẢN DEMO\nMức phạt: 50.000.000 đồng', articles: [], file: null,
      penalty_vnd: 50_000_000, nda_hash: 'ab'.repeat(32), confirmed_at: null, accepted: false, signed_versions: [],
    };
    const modeRadio = (name: RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement;

    it('TestPostJob_Step1_Visibility_ThreeChoicesDefaultPublic', () => {
      renderView();
      const group = screen.getByRole('group', { name: 'Hiển thị' });
      expect(within(group).getAllByRole('radio')).toHaveLength(3);
      expect(radio('Công khai').checked).toBe(true);
      expect(radio('Ẩn danh').checked).toBe(false);
      expect(radio('Bảo mật (NDA)').checked).toBe(false);
      expect(screen.queryByText(/Khi ký hợp đồng/)).toBeNull();
      expect(screen.queryByLabelText(/Tóm tắt công khai/)).toBeNull();
      expect(screen.queryByText(NDA_DISCLAIMER[0])).toBeNull();
      expect(screen.queryByRole('button', { name: 'Xem trước NDA' })).toBeNull();
    });

    it('TestPostJob_Step1_Anonymous_ShowsNamesRevealedOnContract', () => {
      renderView();
      pick('Ẩn danh');
      expect(radio('Ẩn danh').checked).toBe(true);
      expect(screen.getByText('Khi ký hợp đồng, hai bên sẽ thấy tên và địa chỉ của nhau.')).toBeTruthy();
      expect(screen.queryByLabelText(/Tóm tắt công khai/)).toBeNull();
    });

    it('TestPostJob_Step1_NDA_NewJob_TemplateModeSummaryPenaltyArticlesDisclaimer', () => {
      renderView();
      pick('Bảo mật (NDA)');
      expect(screen.queryByText(/Khi ký hợp đồng/)).toBeNull();
      expect(screen.getByText('0/300')).toBeTruthy();
      expect(screen.getByText(NDA_DISCLAIMER[0])).toBeTruthy();
      expect(modeRadio(/Mẫu theo ngành/).checked).toBe(true);
      expect(templateSelect().value).toBe('general-v2');
      expect(articleTitles()).toEqual(['Thông tin mật', 'Phạt vi phạm']); // titles only until "Xem chi tiết"
      expect(screen.queryByText('Phạt %PENALTY%.')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Xem chi tiết Điều 2' }));
      expect(screen.getByText('Phạt %PENALTY%.')).toBeTruthy();
      expect(screen.queryByLabelText('Tiêu đề Điều 2')).toBeNull(); // the locked penalty article is not editable
      for (const help of ['Giải thích: Tóm tắt công khai', 'Giải thích: Kiểu NDA', 'Giải thích: Mẫu NDA']) {
        const tip = screen.getByRole('button', { name: help });
        expect(document.getElementById(tip.getAttribute('aria-describedby') ?? '')?.getAttribute('role')).toBe('tooltip');
      }
      expect(screen.getByText('Các mẫu là BẢN DEMO, chưa được luật sư xem.')).toBeTruthy();
      expect(screen.queryByLabelText(/Phạm vi bảo mật bổ sung/)).toBeNull(); // P0 jobs only
      type(summary(), 'Ứng dụng ví');
      expect(screen.getByText('11/300')).toBeTruthy();
      type(penalty(), '50000000');
      expect(penalty().value).toBe('50.000.000');
    });

    it('TestPostJob_Step1_NDA_OtherTemplate_LoadsItsArticles', () => {
      renderView();
      pick('Bảo mật (NDA)');
      fireEvent.change(templateSelect(), { target: { value: 'software-v1' } });
      expect(articleTitles()[0]).toBe('Mã nguồn');
    });

    it('TestPostJob_Step1_NDA_FileMode_HidesPenaltyAndAcceptsOnlyPdf', async () => {
      m.create.mockResolvedValue(job());
      renderView();
      pick('Bảo mật (NDA)');
      fireEvent.click(modeRadio(/Tải lên PDF/));
      expect(screen.queryByLabelText('Mức phạt vi phạm (VND)')).toBeNull();
      const input = screen.getByLabelText('File NDA (PDF)') as HTMLInputElement;
      expect(input.accept).toContain('.pdf');
      fireEvent.change(input, { target: { files: [new File(['x'], 'nda.docx')] } });
      expect((await screen.findByRole('alert')).textContent).toContain('Chỉ nhận file .pdf');
      expect(m.upload).not.toHaveBeenCalled();
    });

    it('TestPostJob_Step1_NDA_FileMode_UploadsWithPurposeNdaAndShowsTheScan', async () => {
      m.create.mockResolvedValue(job());
      m.upload.mockImplementation(async (_id: string, _f: File, on: (s: object) => void) => {
        on({ id: 'n1', scan_status: 'pending', progress: 0 });
        return { id: 'n1', scan_status: 'pending' };
      });
      renderView();
      pick('Bảo mật (NDA)');
      fireEvent.click(modeRadio(/Tải lên PDF/));
      fireEvent.change(screen.getByLabelText('File NDA (PDF)'), { target: { files: [new File(['%PDF-1.4'], 'nda.pdf')] } });
      expect(await screen.findByText('nda.pdf: Đang quét an toàn...')).toBeTruthy();
      expect(m.upload).toHaveBeenCalledWith('j1', expect.any(File), expect.any(Function), undefined, 'nda');
    });

    // An NDA PDF picked by mistake can be removed or replaced; the job stops pointing to it before it is deleted.
    const uploadsAs = (...ids: string[]) =>
      ids.forEach((id) =>
        m.upload.mockImplementationOnce(async (_j: string, _f: File, on: (s: object) => void) => {
          on({ id, scan_status: 'clean', progress: 1 });
          return { id, scan_status: 'clean' };
        }),
      );
    const pickPdf = (name: string) => fireEvent.change(screen.getByLabelText('File NDA (PDF)'), { target: { files: [new File(['%PDF-1.4'], name)] } });
    const toFileMode = () => {
      renderView();
      pick('Bảo mật (NDA)');
      fireEvent.click(modeRadio(/Tải lên PDF/));
    };

    it('TestPostJob_Step1_NDA_FileMode_Remove_ClearsTheJobThenDeletesTheFile', async () => {
      m.create.mockResolvedValue(job());
      m.update.mockResolvedValue(job());
      m.removeAttachment.mockResolvedValue(undefined);
      uploadsAs('n1');
      toFileMode();
      expect(screen.queryByRole('button', { name: 'Xoá file' })).toBeNull();
      pickPdf('nham.pdf');
      expect(await screen.findByText('nham.pdf: Đã quét: an toàn')).toBeTruthy();
      expect(screen.getByText('Chọn file khác')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Xoá file' }));
      await waitFor(() => expect(m.removeAttachment).toHaveBeenCalledWith({ jobId: 'j1', attachmentId: 'n1' }));
      expect(m.update).toHaveBeenCalledWith({ id: 'j1', input: expect.objectContaining({ nda_mode: 'file', nda_file_id: null }) });
      expect(m.update.mock.invocationCallOrder[0]).toBeLessThan(m.removeAttachment.mock.invocationCallOrder[0]);
      await waitFor(() => expect(screen.queryByText(/nham\.pdf/)).toBeNull());
      expect(screen.getByText('Chọn file PDF')).toBeTruthy();
    });

    it('TestPostJob_Step1_NDA_FileMode_ChooseAnother_KeepsTheNewDeletesTheOld', async () => {
      m.create.mockResolvedValue(job());
      m.update.mockResolvedValue(job());
      m.removeAttachment.mockResolvedValue(undefined);
      uploadsAs('n1', 'n2');
      toFileMode();
      pickPdf('nham.pdf');
      await screen.findByText('nham.pdf: Đã quét: an toàn');
      pickPdf('dung.pdf');
      expect(await screen.findByText('dung.pdf: Đã quét: an toàn')).toBeTruthy();
      await waitFor(() => expect(m.removeAttachment).toHaveBeenCalledWith({ jobId: 'j1', attachmentId: 'n1' }));
      expect(m.update).toHaveBeenCalledWith({ id: 'j1', input: expect.objectContaining({ nda_file_id: 'n2' }) });
      expect(m.removeAttachment).toHaveBeenCalledTimes(1);
    });

    it('TestPostJob_Step1_NDA_FileMode_RemoveFails_KeepsTheFileAndSaysWhy', async () => {
      m.create.mockResolvedValue(job());
      m.update.mockResolvedValue(job());
      m.removeAttachment.mockRejectedValue(new ApiError(409, 'INVALID_STATE', 'in use'));
      uploadsAs('n1');
      toFileMode();
      pickPdf('nham.pdf');
      await screen.findByText('nham.pdf: Đã quét: an toàn');
      fireEvent.click(screen.getByRole('button', { name: 'Xoá file' }));
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(screen.getByText('nham.pdf: Đã quét: an toàn')).toBeTruthy();
    });

    it('TestPostJob_Step1_P0Job_KeepsExtraTermsAndItsHint', () => {
      render(<ClientPostJobView lang="VN" theme="light" initialJob={job({ ...NDA_JOB })} onContinueToMatching={vi.fn()} />);
      const hint = screen.getByText('Phạm vi này hiện công khai cùng văn bản NDA — đừng ghi chính thông tin mật vào đây.');
      expect(extraTerms().getAttribute('aria-describedby')).toBe(hint.id);
      expect(extraTerms().value).toBe('Không chia sẻ mã nguồn');
    });

    it('TestPostJob_Step1_NDAWithoutSummary_StaysOnStep1AndFlagsTheField', async () => {
      renderView();
      fillStep1();
      pick('Bảo mật (NDA)');
      type(penalty(), '50000000');
      next();
      expect((await screen.findByRole('alert')).textContent).toContain('Tóm tắt công khai: Nhập tóm tắt công khai');
      expect(screen.getByText('Thông tin cơ bản của Job')).toBeTruthy();
      const err = screen.getByText('Nhập tóm tắt công khai');
      expect(summary().getAttribute('aria-invalid')).toBe('true');
      expect(summary().getAttribute('aria-describedby')).toContain(err.id);
      expect(penalty().getAttribute('aria-invalid')).toBeNull();
    });

    it('TestPostJob_Step1_NDAWithoutPenalty_FlagsThePenaltyField', async () => {
      renderView();
      fillStep1();
      pick('Bảo mật (NDA)');
      type(summary(), 'Ứng dụng ví');
      next();
      expect((await screen.findByRole('alert')).textContent).toContain('Mức phạt vi phạm: Nhập số tiền');
      expect(penalty().getAttribute('aria-invalid')).toBe('true');
      expect(summary().getAttribute('aria-invalid')).toBeNull();
    });

    it('TestPostJob_NDAPreview_SavesTheDraftThenShowsTheServerText', async () => {
      const saving = deferred<Job>();
      m.update.mockReturnValue(saving.promise);
      m.nda = { data: NDA_TEXT, isFetching: false, error: null };
      render(<ClientPostJobView lang="VN" theme="light" initialJob={job()} onContinueToMatching={vi.fn()} />);
      pick('Bảo mật (NDA)');
      type(penalty(), '50000000');
      fireEvent.click(preview());

      await waitFor(() => expect(m.update).toHaveBeenCalledWith({ id: 'j1', input: expect.objectContaining({ visibility: 'nda', nda_penalty_vnd: 50_000_000 }) }));
      expect(screen.queryByRole('dialog')).toBeNull(); // not before the save finished
      saving.resolve(job());

      const dialog = await screen.findByRole('dialog', { name: 'Xem trước NDA' });
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      expect(dialog.textContent).toContain('BẢN DEMO');
      expect(dialog.textContent).toContain('Mức phạt: 50.000.000 đồng');
      expect(within(dialog).getByText(NDA_DISCLAIMER[0])).toBeTruthy();
      expect(m.create).not.toHaveBeenCalled();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(preview());
    });

    it('TestPostJob_NDAPreview_NewJob_CreatesTheDraftFirst', async () => {
      m.create.mockResolvedValue(job());
      m.nda = { data: NDA_TEXT, isFetching: false, error: null };
      renderView();
      pick('Bảo mật (NDA)');
      type(penalty(), '50000000');
      fireEvent.click(preview());
      expect(await screen.findByRole('dialog', { name: 'Xem trước NDA' })).toBeTruthy();
      expect(m.create).toHaveBeenCalledTimes(1);
    });

    it('TestPostJob_NDAPreview_ServerError_ShownInsideTheDialog', async () => {
      m.update.mockResolvedValue(job());
      m.nda = { data: undefined, isFetching: false, error: new ApiError(401, 'UNAUTHORIZED', 'sign in') };
      render(<ClientPostJobView lang="VN" theme="light" initialJob={job()} onContinueToMatching={vi.fn()} />);
      pick('Bảo mật (NDA)');
      type(penalty(), '50000000');
      fireEvent.click(preview());
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByRole('alert')).toBeTruthy();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('TestPostJob_NDAPreview_WithoutPenalty_DoesNotSave', async () => {
      render(<ClientPostJobView lang="VN" theme="light" initialJob={job()} onContinueToMatching={vi.fn()} />);
      pick('Bảo mật (NDA)');
      fireEvent.click(preview());
      expect((await screen.findByRole('alert')).textContent).toContain('Mức phạt vi phạm');
      expect(m.update).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(penalty().getAttribute('aria-invalid')).toBe('true');
    });

    it('TestPostJob_Publish_ServerRejectsNDAPenalty_JumpsBackToStep1', async () => {
      m.create.mockResolvedValue(job());
      m.publish.mockRejectedValue(
        new ApiError(400, 'VALIDATION_ERROR', 'invalid input', { fields: { nda_penalty_vnd: 'must be between 100000 and 2000000000' } }),
      );
      renderView();
      fillStep1();
      pick('Bảo mật (NDA)');
      type(summary(), 'Ứng dụng ví');
      type(penalty(), '50000000');
      next();
      await screen.findByText('Yêu cầu chi tiết & Bàn giao');
      fillStep2();
      await from2(5);
      m.nda = { data: NDA_TEXT, isFetching: false, error: null };
      agree();
      fireEvent.click(publishButton());
      const dialog = await screen.findByRole('dialog', { name: 'Xem trước NDA' });
      fireEvent.click(within(dialog).getByLabelText('Tôi đã đọc và xác nhận đúng nội dung NDA này'));
      fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận NDA & Đăng job' }));
      expect(await screen.findByText('Thông tin cơ bản của Job')).toBeTruthy();
      expect(screen.getByRole('alert').textContent).toContain('Mức phạt vi phạm: Giá trị chưa hợp lệ');
      expect(penalty().value).toBe('50.000.000'); // what the client typed is still there
    });

    // ADR-014 C2: an nda job is published only from the preview, after the client ticks the confirmation.
    const ndaToStep5 = async () => {
      m.create.mockResolvedValue(job());
      renderView();
      fillStep1();
      pick('Bảo mật (NDA)');
      type(summary(), 'Ứng dụng ví');
      type(penalty(), '50000000');
      next();
      await screen.findByText('Yêu cầu chi tiết & Bàn giao');
      fillStep2();
      await from2(5);
    };

    it('TestPostJob_PublishNDA_NeedsPreviewAndTick_SendsTheConfirmedHash', async () => {
      m.publish.mockResolvedValue(job({ status: 'open' }));
      m.nda = { data: NDA_TEXT, isFetching: false, error: null };
      await ndaToStep5();
      agree();
      fireEvent.click(publishButton());
      const dialog = await screen.findByRole('dialog', { name: 'Xem trước NDA' });
      expect(m.publish).not.toHaveBeenCalled(); // saving the draft is not publishing
      const go = within(dialog).getByRole('button', { name: 'Xác nhận NDA & Đăng job' }) as HTMLButtonElement;
      expect(go.disabled).toBe(true);
      fireEvent.click(go);
      expect(m.publish).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByLabelText('Tôi đã đọc và xác nhận đúng nội dung NDA này'));
      fireEvent.click(go);
      await waitFor(() => expect(m.publish).toHaveBeenCalledWith({ id: 'j1', ndaConfirmedHash: 'ab'.repeat(32) }));
    });

    it('TestPostJob_PublishNDA_ClosingThePreview_DoesNotPublish', async () => {
      m.nda = { data: NDA_TEXT, isFetching: false, error: null };
      await ndaToStep5();
      agree();
      fireEvent.click(publishButton());
      const dialog = await screen.findByRole('dialog', { name: 'Xem trước NDA' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(m.publish).not.toHaveBeenCalled();
    });

    it('TestPostJob_OpenNDAJob_LocksVisibilityPenaltyAndTerms', () => {
      render(<ClientPostJobView lang="VN" theme="light" initialJob={job({ ...NDA_JOB, status: 'open' })} onContinueToMatching={vi.fn()} />);
      for (const name of ['Công khai', 'Ẩn danh', 'Bảo mật (NDA)']) expect(radio(name).disabled).toBe(true);
      expect(radio('Bảo mật (NDA)').checked).toBe(true);
      expect(penalty().disabled).toBe(true);
      expect(penalty().value).toBe('50.000.000');
      expect(extraTerms().disabled).toBe(true);
      expect(summary().disabled).toBe(false); // the server lets the public blurb change after publish
      expect(screen.getByText('Không đổi được sau khi đăng')).toBeTruthy();
    });

    it('TestPostJob_OpenNDAJob_PreviewDoesNotResaveTheJob', async () => {
      m.nda = { data: NDA_TEXT, isFetching: false, error: null };
      render(<ClientPostJobView lang="VN" theme="light" initialJob={job({ ...NDA_JOB, status: 'open' })} onContinueToMatching={vi.fn()} />);
      fireEvent.click(preview());
      expect(await screen.findByRole('dialog', { name: 'Xem trước NDA' })).toBeTruthy();
      expect(m.update).not.toHaveBeenCalled();
    });

    it('TestPostJob_DraftJobWithNDA_StaysEditable', () => {
      render(<ClientPostJobView lang="VN" theme="light" initialJob={job({ ...NDA_JOB })} onContinueToMatching={vi.fn()} />);
      expect(radio('Bảo mật (NDA)').disabled).toBe(false);
      expect(penalty().disabled).toBe(false);
      expect(screen.queryByText('Không đổi được sau khi đăng')).toBeNull();
    });

    it('TestPostJob_RestoredDraft_UnknownVisibility_FallsBackToPublic', () => {
      localStorage.setItem(DRAFT, JSON.stringify({ v: 1, savedAt: Date.now(), step: 1, jobId: null, wizard: { title: 'Logo cho quán cà phê nhỏ', visibility: 'secret' } }));
      renderView();
      expect(radio('Công khai').checked).toBe(true);
      expect(screen.queryByLabelText(/Tóm tắt công khai/)).toBeNull();
    });
  });

  // spec 2026-10-20-dot1 D14: an open job is edited on one page
  describe('layout="edit"', () => {
    const DESC = 'Cần một bộ nhận diện cho quán cà phê nhỏ ở Đà Nẵng, bàn giao file vector và hướng dẫn dùng màu.';
    const OPEN = job({
      status: 'open', title: 'Thiết kế logo cho quán cà phê', category: 'design', project_type: 'one_time', level: 'intermediate', skills: ['Logo'],
      description: DESC, deliverables: ['File vector'], budget_type: 'range', budget_min_vnd: 3_000_000, budget_max_vnd: 5_000_000,
      duration_days: 10, deadline: addDays(vnToday(new Date()), 30), published_at: '2026-10-01T03:00:00Z',
    });
    const renderEdit = (j: Job = OPEN, applicants = 0) => {
      m.jobView = { job: j, applicants_count: applicants, access: 'full', attachments: [] };
      const onSaved = vi.fn();
      const onCancel = vi.fn();
      render(<ClientPostJobView lang="VN" theme="light" layout="edit" initialJob={j} onSaved={onSaved} onCancel={onCancel} onContinueToMatching={vi.fn()} />);
      return { onSaved, onCancel };
    };
    const save = () => fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    const description = () => screen.getByPlaceholderText(/Nêu chi tiết bối cảnh dự án/);

    it('TestEditJob_OnePage_StepsOneToThreeTogether_NoStepBarNoPublish', () => {
      renderEdit();
      expect(screen.queryByText('Step 1/5')).toBeNull();
      expect((screen.getByPlaceholderText('VD: Thiết kế landing page cho ứng dụng AI') as HTMLInputElement).value).toBe(OPEN.title);
      expect((description() as HTMLTextAreaElement).value).toBe(DESC);
      expect(screen.getByPlaceholderText('VD: 5.000.000')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Tiếp tục/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /Đăng Job/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /Lưu nháp/ })).toBeNull();
    });

    it('TestEditJob_NDAJob_ReadOnlyWithANewVersionButton', () => {
      const nda = job({ ...OPEN, visibility: 'nda', summary: 'Logo cho quán cà phê', nda_penalty_vnd: 5_000_000, nda_mode: 'template', nda_template: 'general-v2',
        nda_articles: [{ title: 'Thông tin mật', body: 'Mọi tài liệu của job.', locked: false }], nda_version: 1 });
      renderEdit(nda);
      expect((screen.getByRole('radio', { name: 'Bảo mật (NDA)' }) as HTMLInputElement).disabled).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Tạo phiên bản NDA mới' }));
      expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('TestEditJob_NothingChanged_SaysSoAndDoesNotSave', async () => {
      renderEdit(OPEN, 3);
      save();
      expect(await screen.findByText('Không có thay đổi')).toBeTruthy();
      expect(m.update).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('TestEditJob_WithApplicants_ConfirmsTheChangesBeforeSaving', async () => {
      const NEW = DESC + ' Thêm bộ icon menu.';
      m.update.mockResolvedValue({ ...OPEN, description: NEW });
      const { onSaved } = renderEdit(OPEN, 3);
      type(description(), NEW);
      save();
      let dialog = screen.getByRole('dialog', { name: '3 freelancer đã ứng tuyển sẽ được thông báo về thay đổi này' });
      expect(dialog.textContent).toContain(`mô tả: ${DESC} → ${NEW}`);
      expect(dialog.textContent).toContain('Họ sẽ cần xác nhận lại đề xuất vì bạn đổi: mô tả');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(m.update).not.toHaveBeenCalled();

      save();
      dialog = screen.getByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ ...OPEN, description: NEW }));
      expect(m.update).toHaveBeenCalledWith({ id: 'j1', input: expect.objectContaining({ description: NEW }) });
    });

    it('TestEditJob_TitleOnly_NoReconfirmLine', () => {
      renderEdit(OPEN, 1);
      type(screen.getByPlaceholderText('VD: Thiết kế landing page cho ứng dụng AI'), 'Thiết kế logo mới cho quán cà phê');
      save();
      const dialog = screen.getByRole('dialog', { name: '1 freelancer đã ứng tuyển sẽ được thông báo về thay đổi này' });
      expect(dialog.textContent).toContain('tiêu đề: Thiết kế logo cho quán cà phê → Thiết kế logo mới cho quán cà phê');
      expect(dialog.textContent).not.toContain('xác nhận lại');
    });

    // job.updated reaches the live proposals the client has not rejected (ActiveApplicantIDs), so the dialog counts those
    it('TestEditJob_RejectedApplicant_NotCountedAsNotified', () => {
      m.proposals = [
        { id: 'p1', status: 'submitted', client_status: 'new' },
        { id: 'p2', status: 'submitted', client_status: 'shortlisted' },
        { id: 'p3', status: 'submitted', client_status: 'rejected' },
      ];
      renderEdit(OPEN, 3);
      type(description(), DESC + ' Thêm bộ icon menu.');
      save();
      expect(screen.getByRole('dialog', { name: '2 freelancer đã ứng tuyển sẽ được thông báo về thay đổi này' })).toBeTruthy();
    });

    it('TestEditJob_EveryApplicantRejected_SavesAtOnce', async () => {
      m.proposals = [{ id: 'p3', status: 'submitted', client_status: 'rejected' }];
      m.update.mockResolvedValue(OPEN);
      const { onSaved } = renderEdit(OPEN, 1);
      type(description(), DESC + ' Có thêm bản in.');
      save();
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('TestEditJob_NoApplicants_SavesAtOnce', async () => {
      m.update.mockResolvedValue(OPEN);
      const { onSaved } = renderEdit(OPEN, 0);
      type(description(), DESC + ' Có thêm bản in.');
      save();
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('TestEditJob_ServerValidationError_ScrollsToTheFieldsSection', async () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      m.update.mockRejectedValue(new ApiError(400, 'VALIDATION_ERROR', 'invalid', { fields: { deadline: 'too far' } }));
      renderEdit(OPEN, 0);
      type(description(), DESC + ' Có thêm bản in.');
      save();
      expect((await screen.findByRole('alert')).textContent).toMatch(/Hạn chót/);
      expect((scroll.mock.contexts[0] as HTMLElement).id).toBe('job-step-3');
    });

    it('TestEditJob_NeverReadsOrWritesTheBrowserDraft', async () => {
      localStorage.setItem('prova_job_draft:anon:j1', JSON.stringify({ v: 1, savedAt: Date.now() + 60_000, step: 2, jobId: 'j1', wizard: { title: 'Bản nháp cũ' } }));
      renderEdit();
      expect((screen.getByPlaceholderText('VD: Thiết kế landing page cho ứng dụng AI') as HTMLInputElement).value).toBe(OPEN.title);
      localStorage.clear();
      type(description(), DESC + ' Gõ thêm.');
      await new Promise((r) => setTimeout(r, 500));
      expect(localStorage.length).toBe(0);
    });

    it('TestEditJob_Cancel_CallsOnCancel', () => {
      const { onCancel } = renderEdit();
      fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
      expect(onCancel).toHaveBeenCalled();
    });
  });

  it("owner sees 'Đang kiểm duyệt' on a pending image and the rejected label on an inappropriate one", async () => {
    m.create.mockResolvedValue(job());
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:local', revokeObjectURL: () => undefined }));
    m.upload.mockImplementation(async (_id: string, file: File, onState: (a: object) => void) => {
      const id = file.name === 'mock.png' ? 'a1' : 'a2';
      onState({ id, scan_status: 'pending', progress: 0 });
      onState(file.name === 'mock.png'
        ? { id, scan_status: 'clean', mime_type: 'image/png', moderation: 'pending', progress: 1 }
        : { id, scan_status: 'rejected', reject_reason: 'inappropriate', moderation: 'rejected', progress: 1 });
    });
    renderView();
    await toStep2();
    expect(screen.getByText(/Ảnh minh hoạ hoặc tài liệu/).textContent).toContain('(không bắt buộc)');
    fireEvent.change(fileInput(), { target: { files: [new File(['p'], 'mock.png'), new File(['b'], 'bad.png')] } });
    const row = async (name: string) => (await screen.findAllByRole('status')).find((el) => el.textContent?.includes(name))!;
    await waitFor(async () => expect((await row('mock.png')).textContent).toContain('Đang kiểm duyệt'));
    await waitFor(async () => expect((await row('bad.png')).textContent).toContain('Ảnh không phù hợp, đã bị từ chối'));
    expect(document.querySelector('img[src="blob:local"]')).toBeTruthy();
    vi.unstubAllGlobals();
  });

  describe('job logo (ADR-035)', () => {
    const logoInput = () => screen.queryByLabelText('Chọn logo') as HTMLInputElement | null;
    const pickLogo = () => fireEvent.change(logoInput()!, { target: { files: [new File(['png'], 'logo.png', { type: 'image/png' })] } });
    const pendingLogo = { id: 'l1', job_id: 'j1', filename: 'logo.png', size_bytes: 3, mime_type: 'image/png', scan_status: 'clean', reject_reason: '', scanned_at: null, created_at: '', purpose: 'logo', moderation: 'pending' } as const;
    beforeEach(() => {
      m.create.mockResolvedValue(job());
      m.upload.mockResolvedValue(pendingLogo);
      vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:logo', revokeObjectURL: () => undefined }));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('logo field is hidden with a note when visibility is nda', () => {
      renderView();
      expect(logoInput()).toBeTruthy();
      expect(logoInput()!.closest('div')!.textContent).toContain('(không bắt buộc)');
      fireEvent.click(screen.getByRole('radio', { name: 'Bảo mật (NDA)' }));
      expect(logoInput()).toBeNull();
      expect(screen.getByText(/Logo chỉ hiện với job Công khai/)).toBeTruthy();
    });

    it('picking a logo uploads with purpose logo', async () => {
      m.getJob.mockResolvedValue({ job: job(), attachments: [], applicants_count: 0, access: 'full', logo: pendingLogo });
      renderView();
      pickLogo();
      await waitFor(() => expect(m.upload).toHaveBeenCalled());
      const [id, file, , , purpose] = m.upload.mock.calls[0];
      expect([id, (file as File).name, purpose]).toEqual(['j1', 'logo.png', 'logo']);
      expect(m.create).toHaveBeenCalledTimes(1);
      expect(document.querySelector('img[src="blob:logo"]')).toBeTruthy();
      expect(m.removeAttachment).not.toHaveBeenCalled();
    });

    it("a pending logo shows 'Đang kiểm duyệt'", async () => {
      m.getJob.mockResolvedValue({ job: job(), attachments: [], applicants_count: 0, access: 'full', logo: pendingLogo });
      renderView();
      pickLogo();
      expect(await screen.findByText('Đang kiểm duyệt')).toBeTruthy();
      await waitFor(() => expect(m.getJob).toHaveBeenCalledWith('j1'));
      expect(screen.getByText('Đang kiểm duyệt')).toBeTruthy();
    });

    it('a rejected logo asks for another image', async () => {
      m.getJob.mockResolvedValue({ job: job(), attachments: [], applicants_count: 0, access: 'full',
        logo: { ...pendingLogo, scan_status: 'rejected', moderation: 'rejected', reject_reason: 'inappropriate' } });
      renderView();
      pickLogo();
      expect(await screen.findByText('Logo không phù hợp, đã bị từ chối. Hãy chọn ảnh khác.')).toBeTruthy();
      expect(screen.queryByText('Đang kiểm duyệt')).toBeNull();
    });

    it('refuses a 3MB logo before uploading', async () => {
      renderView();
      fireEvent.change(logoInput()!, { target: { files: [new File([new Uint8Array(3 << 20)], 'big.png')] } });
      expect((await screen.findByRole('alert')).textContent).toBe('Logo phải là ảnh PNG, JPG hoặc WebP, tối đa 2 MB.');
      expect(m.upload).not.toHaveBeenCalled();
    });
  });
});
