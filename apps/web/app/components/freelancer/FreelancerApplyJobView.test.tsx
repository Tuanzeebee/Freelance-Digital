import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render as rtlRender, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '../../../lib/api';
import type { Attachment, Job, JobView } from '../../../lib/jobs';
import FreelancerApplyJobView from './FreelancerApplyJobView';

const m = vi.hoisted(() => ({
  submit: vi.fn(),
  download: vi.fn(),
  profile: { data: undefined as unknown, isLoading: false, error: null as unknown },
  update: vi.fn(),
  detail: undefined as JobView | undefined,
  detailIds: [] as (string | undefined)[],
  imageCalls: [] as string[],
}));

vi.mock('../../../lib/profile', () => ({ useMyProfile: () => m.profile, updateMyProfile: m.update, MY_PROFILE_KEY: ['profiles', 'me'] }));
const chat = vi.hoisted(() => vi.fn());
vi.mock('../workspace/chat/useOpenChatAbout', () => ({ useOpenChatAbout: () => ({ open: chat, opening: false, failed: false, hidden: false }) }));
vi.mock('../workspace/ProfileSkillsEditor', () => ({ default: (p: { compact?: boolean }) => <div data-testid="skills-editor" data-compact={String(!!p.compact)} /> }));

const pickHeadline = (search: string, option: RegExp) => {
  const box = screen.getByRole('combobox', { name: /Tiêu đề hồ sơ/ });
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: search } });
  fireEvent.click(screen.getByRole('option', { name: option }));
};

// The apply check saves through TanStack Query, so every render gets a client.
function render(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(ui, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
}

vi.mock('../../../lib/jobs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/jobs')>();
  return {
    ...real,
    useJob: (id?: string) => {
      m.detailIds.push(id);
      return { data: m.detail };
    },
    useJobMutations: () => ({ submitProposal: { mutateAsync: m.submit, isPending: false }, acceptNda: { mutateAsync: vi.fn(), isPending: false } }),
    downloadAttachment: m.download,
    useAttachmentImage: (_jobId: string, a: Attachment) => {
      m.imageCalls.push(a.id);
      return { data: `blob:${a.id}`, isError: false };
    },
    useJobNda: () => ({ data: undefined, isFetching: false, error: null }),
  };
});

const att = (over: Partial<Attachment>): Attachment => ({
  id: 'a1', job_id: 'j1', filename: 'brief.pdf', size_bytes: 2048, mime_type: 'application/pdf', scan_status: 'clean',
  reject_reason: '', scanned_at: '2026-10-01T03:00:00Z', created_at: '2026-10-01T03:00:00Z', ...over,
});

const jobView = (): JobView => ({
  applicants_count: 0,
  access: 'full',
  attachments: [
    att({}),
    att({ id: 'a2', filename: 'dang-quet.zip', scan_status: 'pending' }),
    att({ id: 'a3', filename: 'bi-tu-choi.docx', scan_status: 'rejected', reject_reason: 'macro' }),
  ],
  job: {
    id: 'j1', client_id: 'c1', visibility: 'public', summary: '', nda_penalty_vnd: 0, nda_extra_terms: '', nda_template: '', nda_mode: '', nda_articles: null, nda_file_id: null, nda_version: 0, status: 'open', title: 'Thiết kế landing page', category: 'design', project_type: 'one_time',
    level: 'beginner', skills: ['Figma'], description: 'Mô tả chi tiết của dự án', deliverables: [], target_audience: '',
    figma_url: 'https://www.figma.com/design/abcdefghij12/Landing', budget_type: 'range', budget_min_vnd: 1_000_000,
    budget_max_vnd: 2_000_000, duration_days: 10, deadline: '2030-01-31', close_reason: '',
    published_at: '2026-10-01T03:00:00Z', closed_at: null, created_at: '2026-10-01T03:00:00Z', updated_at: '2026-10-01T03:00:00Z',
  } as Job,
});

const LETTER = 'Tôi đã làm nhiều landing page cho ứng dụng SaaS và có thể bàn giao đúng hạn.'; // >= 50 chars

function renderView() {
  const onSubmitSuccess = vi.fn();
  render(<FreelancerApplyJobView lang="VN" theme="light" job={jobView()} onBack={vi.fn()} onSubmitSuccess={onSubmitSuccess} />);
  return onSubmitSuccess;
}

function fill(price: string, days: string, letter: string) {
  fireEvent.change(screen.getByLabelText(/Giá bạn đề xuất/), { target: { value: price } });
  fireEvent.change(screen.getByLabelText(/Thời gian hoàn thành/), { target: { value: days } });
  fireEvent.change(screen.getByLabelText(/Lời nhắn đến client/), { target: { value: letter } });
}

describe('FreelancerApplyJobView', () => {
  beforeEach(() => {
    m.submit.mockReset().mockResolvedValue({});
    m.download.mockReset().mockResolvedValue(undefined);
    m.update.mockReset().mockResolvedValue({});
    m.detail = undefined;
    m.detailIds = [];
    m.imageCalls = [];
    m.profile = {
      data: { display_name: 'Minh Anh', headline: 'UI designer', rating_avg: '4.80', rating_count: 12, skills: [{ name: 'Figma' }, { name: 'Prototyping' }] },
      isLoading: false,
      error: null,
    };
  });
  afterEach(cleanup);

  it('names the three page panels and keeps back/profile actions separate from submitting', () => {
    const onBack = vi.fn();
    const onViewProfile = vi.fn();
    render(<FreelancerApplyJobView lang="VN" theme="light" job={jobView()} onBack={onBack} onViewProfile={onViewProfile} onSubmitSuccess={vi.fn()} />);
    expect(screen.getByRole('region', { name: 'Thông tin dự án' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Đề xuất của bạn' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Hồ sơ của bạn' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Xem hồ sơ đầy đủ/ }));
    expect(onViewProfile).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(m.submit).not.toHaveBeenCalled();
  });

  it('shows the deliverables and the target audience under the description when the job is readable in full', () => {
    const v = jobView();
    v.job = { ...v.job, deliverables: ['Logo', 'Bộ nhận diện'], target_audience: 'Doanh nghiệp B2B' };
    render(<FreelancerApplyJobView lang="VN" theme="light" job={v} onBack={vi.fn()} onSubmitSuccess={vi.fn()} />);
    const list = screen.getByRole('list', { name: 'Sản phẩm bàn giao' });
    expect(Array.from(list.querySelectorAll('li')).map((li) => li.textContent)).toEqual(['Logo', 'Bộ nhận diện']);
    expect(screen.getByText('Đối tượng người dùng mục tiêu')).toBeTruthy();
    expect(screen.getByText('Doanh nghiệp B2B')).toBeTruthy();
  });

  it('leaves out the deliverables and audience blocks when the client left them empty', () => {
    renderView(); // deliverables [] and target_audience ''
    expect(screen.queryByText('Sản phẩm bàn giao')).toBeNull();
    expect(screen.queryByText('Đối tượng người dùng mục tiêu')).toBeNull();
  });

  it('lists only clean attachments with a download button, and a Figma link that opens safely', () => {
    renderView();
    expect(screen.getByRole('button', { name: /brief\.pdf/ })).toBeTruthy();
    expect(screen.queryByText('dang-quet.zip')).toBeNull();
    expect(screen.queryByText('bi-tu-choi.docx')).toBeNull();
    const link = screen.getByRole('link', { name: /Figma/ }) as HTMLAnchorElement;
    expect(link.href).toBe('https://www.figma.com/design/abcdefghij12'); // canonical form
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
    expect(link.rel).toContain('nofollow');
    expect(link.rel).toContain('ugc');
  });

  it('shows the real profile (headline, rating, skills) and none of the mock stats or USDC balance', () => {
    renderView();
    expect(screen.getByText('Minh Anh')).toBeTruthy();
    expect(screen.getByText('UI designer')).toBeTruthy();
    expect(screen.getByText('Prototyping')).toBeTruthy();
    expect(screen.getByText(/12 đánh giá/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/USDC|98%|47 dự án|Thời gian phản hồi/);
  });

  it('profile column has loading and empty-skills states', () => {
    m.profile = { data: undefined, isLoading: true, error: null };
    const { unmount } = render(<FreelancerApplyJobView lang="VN" theme="light" job={jobView()} onBack={vi.fn()} onSubmitSuccess={vi.fn()} />);
    expect(screen.getByText('Đang tải hồ sơ...')).toBeTruthy();
    unmount();
    m.profile = { data: { display_name: 'Minh Anh', skills: [] }, isLoading: false, error: null };
    render(<FreelancerApplyJobView lang="VN" theme="light" job={jobView()} onBack={vi.fn()} onSubmitSuccess={vi.fn()} />);
    expect(screen.getByText('Hồ sơ chưa có kỹ năng nào.')).toBeTruthy();
  });

  it('previews the typed price in VND and counts the trimmed cover letter', () => {
    renderView();
    expect(screen.getByText(/Bạn sẽ đề xuất/).textContent).toContain('1.500.000'); // the prefilled midpoint
    fireEvent.change(screen.getByLabelText(/Giá bạn đề xuất/), { target: { value: '1500000.00' } });
    expect(screen.getByText(/Bạn sẽ đề xuất/).textContent).toContain('150.000.000');
    fireEvent.change(screen.getByLabelText(/Lời nhắn đến client/), { target: { value: '   abc   ' } });
    expect(screen.getByText('3/1000')).toBeTruthy();
  });

  describe('prefilled price and days (spec Đợt 3 A7)', () => {
    const price = () => screen.getByLabelText(/Giá bạn đề xuất/) as HTMLInputElement;
    const days = () => screen.getByLabelText(/Thời gian hoàn thành/) as HTMLInputElement;
    const withBudget = (min: number, max: number, duration = 10) => {
      const v = jobView();
      v.job = { ...v.job, budget_min_vnd: min, budget_max_vnd: max, duration_days: duration };
      return v;
    };
    const renderJob = (v: JobView) =>
      render(<FreelancerApplyJobView lang="VN" theme="light" job={v} onBack={vi.fn()} onSubmitSuccess={vi.fn()} />);

    it('starts from the midpoint of the budget and the job duration', () => {
      renderJob(withBudget(2_000_000, 3_000_001, 14));
      expect(price().value).toBe('2.500.000');
      expect(days().value).toBe('14');
    });

    it('the chips move the price and days from those starting values, not from what is typed', () => {
      renderJob(withBudget(2_000_000, 3_000_000, 14));
      const priceChips = screen.getByRole('group', { name: 'Gợi ý giá' });
      const descriptionId = within(priceChips).getByRole('button', { name: '−25%' }).getAttribute('aria-describedby');
      expect(document.getElementById(descriptionId!)?.textContent).toContain('1.875.000');
      fireEvent.click(within(priceChips).getByRole('button', { name: '−25%' }));
      expect(price().value).toBe('1.875.000');
      expect(within(priceChips).getByRole('button', { name: '−25%' }).getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(within(priceChips).getByRole('button', { name: '−25%' }));
      expect(price().value).toBe('1.875.000'); // not compounded
      fireEvent.click(within(priceChips).getByRole('button', { name: 'Bằng' }));
      expect(price().value).toBe('2.500.000');
      const dayChips = screen.getByRole('group', { name: 'Gợi ý thời gian' });
      fireEvent.click(within(dayChips).getByRole('button', { name: '+25%' }));
      expect(days().value).toBe('18'); // 17.5 rounds up
    });

    it('at a server limit a chip that would repeat a value is left out', () => {
      renderJob(withBudget(100_000, 100_000, 1));
      const names = (g: string) => within(screen.getByRole('group', { name: g })).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
      expect(names('Gợi ý giá')).toEqual(['Bằng', '+25%']);
      expect(names('Gợi ý thời gian')).toEqual(['Bằng']); // 1 day ±25% rounds back to 1
    });

    it('a typed value presses no chip', () => {
      renderJob(withBudget(2_000_000, 3_000_000));
      fireEvent.change(price(), { target: { value: '2.600.000' } });
      const pressed = within(screen.getByRole('group', { name: 'Gợi ý giá' })).getAllByRole('button')
        .filter((b) => b.getAttribute('aria-pressed') === 'true');
      expect(pressed).toHaveLength(0);
    });

    it('no valid budget: the price stays empty and has no chips; the days still start from the duration', () => {
      renderJob(withBudget(0, 0, 7));
      expect(price().value).toBe('');
      expect(screen.queryByRole('group', { name: 'Gợi ý giá' })).toBeNull();
      expect(days().value).toBe('7');
    });

    it('prefill never overwrites what the freelancer typed, even when the job detail arrives later', () => {
      const v = withBudget(2_000_000, 3_000_000);
      const { rerender } = renderJob(v);
      fireEvent.change(price(), { target: { value: '3.100.000' } });
      fireEvent.change(days(), { target: { value: '9' } });
      m.detail = withBudget(2_000_000, 3_000_000);
      rerender(<FreelancerApplyJobView lang="VN" theme="light" job={{ ...v }} onBack={vi.fn()} onSubmitSuccess={vi.fn()} />);
      expect(price().value).toBe('3.100.000');
      expect(days().value).toBe('9');
    });

    it('sends the prefilled values as numbers, as before', async () => {
      renderJob(withBudget(2_000_000, 3_000_000, 14));
      fireEvent.change(screen.getByLabelText(/Lời nhắn đến client/), { target: { value: LETTER } });
      fireEvent.click(screen.getByRole('button', { name: /Gửi proposal/ }));
      await waitFor(() => expect(m.submit).toHaveBeenCalledWith({ jobId: 'j1', price_vnd: 2_500_000, days: 14, cover_letter: LETTER }));
    });
  });

  describe('image attachments (ADR-035)', () => {
    const withImage = (): JobView => {
      const v = jobView();
      v.attachments = [att({}), att({ id: 'p1', filename: 'mock.png', mime_type: 'image/png', moderation: 'approved' })];
      return v;
    };

    it('shows a thumbnail for a png attachment and keeps pdf in the file list', () => {
      render(<FreelancerApplyJobView lang="VN" theme="light" job={withImage()} onBack={vi.fn()} onSubmitSuccess={vi.fn()} />);
      expect(screen.getByRole('img', { name: 'mock.png' }).getAttribute('src')).toBe('blob:p1');
      const list = screen.getByRole('list', { name: /tài liệu|tệp/i });
      expect(within(list).getByText('brief.pdf')).toBeTruthy();
      expect(within(list).queryByText('mock.png')).toBeNull();
      expect(screen.getByText(/2 tệp/)).toBeTruthy();
    });

    it('summary access (NDA not signed) shows no thumbnails', () => {
      const v = { ...withImage(), access: 'summary' as const };
      v.job = { ...v.job, visibility: 'nda', summary: 'Tóm tắt' };
      render(<FreelancerApplyJobView lang="VN" theme="light" job={v} onBack={vi.fn()} onSubmitSuccess={vi.fn()} />);
      expect(screen.queryByRole('img', { name: 'mock.png' })).toBeNull();
      expect(m.imageCalls).toEqual([]);
    });
  });

  it('no longer asks the freelancer to attach a file', () => {
    renderView();
    expect(screen.queryByText(/File đính kèm/)).toBeNull();
    expect(screen.queryByText(/Tải lên tài liệu/)).toBeNull();
  });

  it('a public job lets the freelancer message the client about it before applying', () => {
    chat.mockReset();
    renderView();
    fireEvent.click(screen.getByRole('button', { name: /Nhắn tin cho client/ }));
    expect(chat).toHaveBeenCalledWith({ kind: 'job', id: 'j1' });
  });

  it('an anonymous or nda job hides the message button, so the client stays hidden (ADR-012)', () => {
    for (const visibility of ['anonymous', 'nda'] as const) {
      const v = jobView();
      v.job.visibility = visibility;
      render(<FreelancerApplyJobView lang="VN" theme="light" job={v} onBack={vi.fn()} onSubmitSuccess={vi.fn()} />);
      expect(screen.queryByRole('button', { name: /Nhắn tin cho client/ })).toBeNull();
      cleanup();
    }
  });

  it('downloads the clicked file through downloadAttachment', async () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: /brief\.pdf/ }));
    await waitFor(() => expect(m.download).toHaveBeenCalledWith('j1', expect.objectContaining({ id: 'a1' })));
  });

  it('shows a download failure as an error toast instead of swallowing it', async () => {
    m.download.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'missing'));
    renderView();
    fireEvent.click(screen.getByRole('button', { name: /brief\.pdf/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('Không tìm thấy dữ liệu');
  });

  it('rejects a 30-character cover letter with a toast and does not call submitProposal', async () => {
    renderView();
    fill('1500000', '7', 'x'.repeat(30));
    fireEvent.click(screen.getByRole('button', { name: /Gửi proposal/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('50');
    expect(m.submit).not.toHaveBeenCalled();
  });

  it.each([
    ['price below the minimum', '99999', '7'],
    ['price that is not a number', 'abc', '7'],
    ['0 days', '1500000', '0'],
    ['366 days', '1500000', '366'],
  ])('does not submit with %s', async (_n, price, days) => {
    renderView();
    fill(price, days, LETTER);
    fireEvent.click(screen.getByRole('button', { name: /Gửi proposal/ }));
    await screen.findByRole('alert');
    expect(m.submit).not.toHaveBeenCalled();
  });

  it('submits a valid proposal as {price_vnd, days, cover_letter} for this job and shows the success modal', async () => {
    const onSubmitSuccess = renderView();
    fill('1.500.000', '7', `  ${LETTER}  `);
    fireEvent.click(screen.getByRole('button', { name: /Gửi proposal/ }));
    await waitFor(() =>
      expect(m.submit).toHaveBeenCalledWith({ jobId: 'j1', price_vnd: 1_500_000, days: 7, cover_letter: LETTER }),
    );
    fireEvent.click(await screen.findByRole('button', { name: /Quay lại danh sách job/ }));
    expect(onSubmitSuccess).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['ALREADY_APPLIED', 409, 'Bạn đã ứng tuyển vào job này rồi.'],
    ['OWN_JOB', 403, 'Bạn không thể ứng tuyển vào job của chính mình.'],
    // Đợt 3 B7: the former contractor of a terminated contract on this job
    ['TERMINATED_ON_JOB', 409, 'Hợp đồng của bạn ở job này đã bị chấm dứt nên bạn không thể ứng tuyển lại.'],
  ])('%s becomes a toast and no success modal', async (code, status, text) => {
    m.submit.mockRejectedValue(new ApiError(status, code, 'server text'));
    renderView();
    fill('1500000', '7', LETTER);
    fireEvent.click(screen.getByRole('button', { name: /Gửi proposal/ }));
    expect((await screen.findByRole('alert')).textContent).toContain(text);
    expect(screen.queryByText(/Đã gửi Proposal thành công/)).toBeNull();
  });

  describe('confidential (nda) job', () => {
    // What a list or an unsigned detail returns: the summary, with description, files and Figma link blanked.
    const summaryView = (): JobView => {
      const v = jobView();
      return {
        ...v,
        access: 'summary',
        attachments: [],
        job: { ...v.job, visibility: 'nda', summary: 'Tóm tắt công khai của job bảo mật', nda_penalty_vnd: 5_000_000, nda_template: 'nda-v1', description: '', figma_url: '' },
      };
    };
    const renderWith = (v: JobView) =>
      render(<FreelancerApplyJobView lang="VN" theme="light" job={v} onBack={vi.fn()} onSubmitSuccess={vi.fn()} />);
    const renderSummary = () => renderWith(summaryView());

    it('shows the NDA gate and none of the confidential parts, even if the view still carries them', () => {
      // A summary that wrongly still carries description, files and Figma link: the screen must not show them.
      const leaky = { ...jobView(), access: 'summary' as const };
      leaky.job = { ...leaky.job, visibility: 'nda', summary: 'Tóm tắt công khai của job bảo mật', deliverables: ['Logo mật'], target_audience: 'Khách hàng mật' };
      renderWith(leaky);
      expect(screen.getByRole('heading', { name: 'Ký NDA để xem chi tiết' })).toBeTruthy();
      expect(screen.getByText('Tóm tắt công khai của job bảo mật')).toBeTruthy();
      expect(screen.queryByText('Mô tả chi tiết của dự án')).toBeNull();
      expect(screen.queryByText('Logo mật')).toBeNull();
      expect(screen.queryByText('Khách hàng mật')).toBeNull();
      expect(screen.queryByText(/Tài liệu của client/)).toBeNull();
      expect(screen.queryByRole('button', { name: /brief\.pdf/ })).toBeNull();
      expect(screen.queryByRole('link', { name: /Figma/ })).toBeNull();
      expect(screen.queryByLabelText(/Giá bạn đề xuất/)).toBeNull();
      expect(screen.queryByRole('button', { name: /Gửi proposal/ })).toBeNull();
      // The public part of the job stays.
      expect(screen.getByText('Thiết kế landing page')).toBeTruthy();
    });

    it('asks for the job detail only when the view is a summary', () => {
      renderSummary();
      expect(m.detailIds.length).toBeGreaterThan(0);
      expect(m.detailIds.every((id) => id === 'j1')).toBe(true);
      cleanup();
      m.detailIds = [];
      renderView();
      expect(m.detailIds.length).toBeGreaterThan(0);
      expect(m.detailIds.every((id) => id === undefined)).toBe(true);
    });

    it('swaps the gate for the full job and the proposal form once the detail comes back as full', () => {
      m.detail = jobView();
      renderSummary();
      expect(screen.queryByRole('heading', { name: 'Ký NDA để xem chi tiết' })).toBeNull();
      expect(screen.getByText('Mô tả chi tiết của dự án')).toBeTruthy();
      expect(screen.getByRole('button', { name: /brief\.pdf/ })).toBeTruthy();
      expect(screen.getByLabelText(/Giá bạn đề xuất/)).toBeTruthy();
      expect(screen.getByRole('button', { name: /Gửi proposal/ })).toBeTruthy();
    });

    it('a public job has no gate', () => {
      renderView();
      expect(screen.queryByText('Ký NDA để xem chi tiết')).toBeNull();
    });
  });

  describe('profile check before applying', () => {
    const onBack = vi.fn();
    const view = () => <FreelancerApplyJobView lang="VN" theme="light" job={jobView()} onBack={onBack} onSubmitSuccess={vi.fn()} />;
    const submit = () => screen.getByRole('button', { name: /Gửi proposal/ }) as HTMLButtonElement;
    const dialog = () => screen.queryByRole('dialog', { name: 'Bổ sung hồ sơ để ứng tuyển' });
    // The page shows first; the modal follows a moment later.
    const opened = () => screen.findByRole('dialog', { name: 'Bổ sung hồ sơ để ứng tuyển' }, { timeout: 2000 });
    beforeEach(() => onBack.mockReset());

    it('TestApplyCheck_MissingHeadline_PageFirstThenModal', async () => {
      m.profile = { data: { display_name: 'Minh Anh', skills: [{ name: 'Figma' }] }, isLoading: false, error: null };
      render(view());
      expect(screen.getByRole('region', { name: 'Đề xuất của bạn' })).toBeTruthy();
      expect(dialog()).toBeNull(); // not on the first paint
      expect(submit().disabled).toBe(true);
      const d = await opened();
      expect(within(d).getByRole('combobox', { name: /Tiêu đề hồ sơ/ })).toBeTruthy();
      expect(within(d).queryByTestId('skills-editor')).toBeNull();
    });

    it('TestApplyCheck_MissingSkills_ModalHasCompactEditor', async () => {
      m.profile = { data: { headline: 'UI designer', skills: [] }, isLoading: false, error: null };
      render(view());
      const d = await opened();
      expect(within(d).getByTestId('skills-editor').dataset.compact).toBe('true');
      expect(within(d).queryByRole('combobox', { name: /Tiêu đề hồ sơ/ })).toBeNull();
    });

    it('TestApplyCheck_CloseModal_GoesBackWithoutApplying', async () => {
      m.profile = { data: { skills: [] }, isLoading: false, error: null };
      render(view());
      fireEvent.click(within(await opened()).getByRole('button', { name: 'Quay lại job' }));
      expect(onBack).toHaveBeenCalledTimes(1);
      expect(m.submit).not.toHaveBeenCalled();
    });

    it('TestApplyCheck_EscapeModal_GoesBack', async () => {
      m.profile = { data: { skills: [] }, isLoading: false, error: null };
      render(view());
      await opened();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('TestApplyCheck_SaveHeadline_ClosesModalAndKeepsLetter', async () => {
      m.profile = { data: { skills: [{ name: 'Figma' }] }, isLoading: false, error: null };
      const { rerender } = render(view());
      await opened();
      pickHeadline('ui/ux', /UI\/UX Designer/);
      fireEvent.click(screen.getByRole('button', { name: 'Lưu và tiếp tục' }));
      await waitFor(() => expect(m.update).toHaveBeenCalledWith({ headline: 'UI/UX Designer' }));
      m.profile = { data: { headline: 'UI designer', skills: [{ name: 'Figma' }] }, isLoading: false, error: null };
      rerender(view());
      expect(dialog()).toBeNull();
      fireEvent.change(screen.getByLabelText(/Lời nhắn đến client/), { target: { value: LETTER } });
      expect(submit().disabled).toBe(false);
      expect(onBack).not.toHaveBeenCalled();
    });

    it('TestApplyCheck_WhitespaceHeadline_StillMissing', async () => {
      m.profile = { data: { headline: '   ', skills: [{ name: 'Figma' }] }, isLoading: false, error: null };
      render(view());
      expect(await opened()).toBeTruthy();
    });

    it('TestApplyCheck_ProfileLoadingOrError_NoModal', async () => {
      m.profile = { data: undefined, isLoading: true, error: null };
      const { unmount } = render(view());
      await new Promise(r => setTimeout(r, 900));
      expect(dialog()).toBeNull();
      expect(submit().disabled).toBe(false);
      unmount();
      m.profile = { data: undefined, isLoading: false, error: new Error('down') };
      render(view());
      expect(dialog()).toBeNull();
    });

    it('TestApplyCheck_Complete_NoModal', async () => {
      render(view());
      await new Promise(r => setTimeout(r, 900));
      expect(dialog()).toBeNull();
      expect(submit().disabled).toBe(false);
    });

    it('TestApplyCheck_SubmitWhileMissing_DoesNotCallSubmit', () => {
      m.profile = { data: { skills: [] }, isLoading: false, error: null };
      render(view());
      fireEvent.submit(submit().closest('form')!);
      expect(m.submit).not.toHaveBeenCalled();
    });
  });
});
