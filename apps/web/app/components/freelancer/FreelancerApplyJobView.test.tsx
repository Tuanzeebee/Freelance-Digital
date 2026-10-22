import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ApiError } from '../../../lib/api';
import type { Attachment, Job, JobView } from '../../../lib/jobs';
import FreelancerApplyJobView from './FreelancerApplyJobView';

const m = vi.hoisted(() => ({
  submit: vi.fn(),
  download: vi.fn(),
  profile: { data: undefined as unknown, isLoading: false, error: null as unknown },
  detail: undefined as JobView | undefined,
  detailIds: [] as (string | undefined)[],
}));

vi.mock('../../../lib/profile', () => ({ useMyProfile: () => m.profile }));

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
    m.detail = undefined;
    m.detailIds = [];
    m.profile = {
      data: { display_name: 'Minh Anh', headline: 'UI designer', rating_avg: '4.80', rating_count: 12, skills: [{ name: 'Figma' }, { name: 'Prototyping' }] },
      isLoading: false,
      error: null,
    };
  });
  afterEach(cleanup);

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
    expect(screen.queryByText(/Bạn sẽ đề xuất/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Giá bạn đề xuất/), { target: { value: '1500000.00' } });
    expect(screen.getByText(/Bạn sẽ đề xuất/).textContent).toContain('150.000.000');
    fireEvent.change(screen.getByLabelText(/Lời nhắn đến client/), { target: { value: '   abc   ' } });
    expect(screen.getByText('3/1000')).toBeTruthy();
  });

  it('no longer asks the freelancer to attach a file', () => {
    renderView();
    expect(screen.queryByText(/File đính kèm/)).toBeNull();
    expect(screen.queryByText(/Tải lên tài liệu/)).toBeNull();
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
});
