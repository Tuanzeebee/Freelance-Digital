import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import { formatDate } from '../../../lib/format';
import type { AccessEntry, Invitation, Job, JobView, Proposal } from '../../../lib/jobs';
import type { ProfileCard } from '../../../lib/profile';
import JobApplicantsView from './JobApplicantsView';

const m = vi.hoisted(() => ({
  proposals: [] as unknown[],
  cards: {} as Record<string, unknown>,
  fit: {} as Record<string, unknown>,
  invitations: [] as unknown[],
  access: [] as unknown[],
  accessAction: undefined as string | undefined,
  hasNextAccess: false,
  fetchNextAccess: vi.fn(),
  setStatus: vi.fn(),
  contracts: [] as unknown[],
  createContract: vi.fn(),
  api: vi.fn(),
  board: undefined as unknown,
}));

vi.mock('../../../lib/jobs', async (orig) => {
  const real = await orig<typeof import('../../../lib/jobs')>();
  return {
    ...real,
    useJobProposals: () => ({ data: m.proposals, isLoading: false, error: null, refetch: vi.fn() }),
    useFitScores: () => ({ data: m.fit }),
    useJobInvitations: () => ({ data: m.invitations }),
    useAccessLogPages: (_id: string, action?: string) => {
      m.accessAction = action;
      return { data: { pages: [{ items: m.access }] }, isLoading: false, error: null, refetch: vi.fn(),
        hasNextPage: m.hasNextAccess, fetchNextPage: m.fetchNextAccess, isFetchingNextPage: false };
    },
    useJobMutations: () => ({ setClientStatus: { mutate: m.setStatus, isPending: false } }),
  };
});
vi.mock('../../../lib/contracts', async (orig) => ({
  ...(await orig<typeof import('../../../lib/contracts')>()),
  useJobContracts: () => ({ data: m.contracts }),
  useContractMutations: () => ({ create: { mutateAsync: m.createContract, isPending: false } }),
}));
vi.mock('../../../lib/boards', async (orig) => ({
  ...(await orig<typeof import('../../../lib/boards')>()),
  useBoard: () => ({ data: m.board }),
}));
vi.mock('../../../lib/profile', async (orig) => ({
  ...(await orig<typeof import('../../../lib/profile')>()),
  useProfileCards: () => ({ data: m.cards }),
}));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: m.api }));
vi.mock('./InviteDialog', () => ({ default: (p: { freelancerIds: string[] }) => <div role="dialog">invite:{p.freelancerIds.join(',')}</div> }));
vi.mock('../workspace/ProfileView', () => ({ default: (p: { profileData?: { name?: string } }) => <div data-testid="profile">{p.profileData?.name}</div> }));

const job = (over: Partial<Job> = {}): Job => ({
  id: 'j1', client_id: 'c1', visibility: 'public', summary: '', nda_penalty_vnd: 0, nda_extra_terms: '', nda_template: '', nda_mode: '',
  nda_articles: null, nda_file_id: null, nda_version: 0, status: 'open', title: 'Thiết kế landing page', category: 'design',
  project_type: 'one_time', level: 'beginner', skills: ['Figma'], description: 'Mô tả', deliverables: [], target_audience: '', figma_url: '',
  budget_type: 'range', budget_min_vnd: 5_000_000, budget_max_vnd: 10_000_000, duration_days: 10, deadline: '2030-01-31',
  close_reason: '', published_at: '2026-10-01T03:00:00Z', closed_at: null, created_at: '2026-10-01T03:00:00Z', updated_at: '2026-10-01T03:00:00Z', ...over,
});
const view = (j: Job): JobView => ({ job: j, attachments: [{ id: 'a1', job_id: 'j1', filename: 'brief.pdf', size_bytes: 1, mime_type: 'application/pdf', scan_status: 'clean', purpose: 'brief', reject_reason: '', scanned_at: null, created_at: '' }], applicants_count: 3, access: 'full' });
const proposal = (id: string, freelancer: string, price: number, created: string, over: Partial<Proposal> = {}): Proposal => ({
  id, job_id: 'j1', freelancer_id: freelancer, price_vnd: price, days: 7, cover_letter: `Thư của ${freelancer}`, status: 'submitted',
  client_status: 'new', client_status_at: null, reconfirm_revision: null, reconfirmed_at: null, created_at: created, updated_at: created, withdrawn_at: null,
  ...over,
});
const card = (id: string, name: string): ProfileCard => ({
  account_id: id, username: name.toLowerCase().replace(/\s/g, ''), display_name: name, headline: 'Designer', rating_avg: '4.50', rating_count: 2, kyc_verified: false, skills: ['Figma'],
});

function renderPage(j: Job = job(), initialTab?: 'applicants' | 'invited' | 'viewers') {
  const onBack = vi.fn();
  const onOpenContract = vi.fn();
  render(<JobApplicantsView lang="VN" job={view(j)} initialTab={initialTab} onBack={onBack} onOpenContract={onOpenContract} />);
  return { onBack, onOpenContract };
}
const cardOf = (name: string) => screen.getByRole('article', { name });

describe('JobApplicantsView', () => {
  beforeEach(() => {
    m.proposals = [
      proposal('p1', 'f1', 12_000_000, '2026-10-02T00:00:00Z'),
      proposal('p2', 'f2', 7_000_000, '2026-10-03T00:00:00Z', { client_status: 'shortlisted' }),
      proposal('p3', 'f3', 3_000_000, '2026-10-04T00:00:00Z', { client_status: 'viewed' }),
    ];
    m.cards = { f1: card('f1', 'Anh Một'), f2: card('f2', 'Chị Hai') };
    m.fit = {
      f1: { indexed: true, score: 0.82, matched_skills: ['figma'], summary: 'Trùng 1/1 skill yêu cầu: figma' },
      f2: { indexed: true, score: 0.5, matched_skills: [], summary: '' },
      f3: { indexed: false, score: null, matched_skills: [], summary: '' },
    };
    m.invitations = [];
    m.access = [];
    m.hasNextAccess = false;
    m.setStatus.mockReset();
    m.fetchNextAccess.mockReset();
    m.api.mockReset();
    m.contracts = [];
    m.createContract.mockReset();
  });
  afterEach(cleanup);

  it('lists applicants with name, fit score and price against the budget', () => {
    renderPage();
    const one = cardOf('Anh Một');
    expect(within(one).getByRole('progressbar', { name: 'Độ phù hợp' }).getAttribute('aria-valuenow')).toBe('82');
    expect(within(one).getByText('82%')).toBeTruthy();
    expect(within(one).getByText('Trùng 1/1 skill yêu cầu: figma')).toBeTruthy();
    expect(within(one).getByText('Cao hơn ngân sách 20%')).toBeTruthy();
    expect(within(cardOf('Chị Hai')).getByText('Trong ngân sách')).toBeTruthy();
  });

  // spec 2026-10-20-dot1 D13
  it('shows who still has to reconfirm after an edit, and who reconfirmed when', () => {
    m.proposals = [
      proposal('p1', 'f1', 12_000_000, '2026-10-02T00:00:00Z', { reconfirm_revision: 2 }),
      proposal('p2', 'f2', 7_000_000, '2026-10-03T00:00:00Z', { reconfirmed_at: '2026-10-06T03:00:00Z' }),
    ];
    renderPage();
    expect(within(cardOf('Anh Một')).getByText('Chờ xác nhận lại')).toBeTruthy();
    expect(within(cardOf('Chị Hai')).getByText(`Đã xác nhận lại lúc ${formatDate('2026-10-06T03:00:00Z', 'VN')}`)).toBeTruthy();
    expect(within(cardOf('Chị Hai')).queryByText('Chờ xác nhận lại')).toBeNull();
  });

  it('a missing card and a missing score still render', () => {
    renderPage();
    const three = cardOf('Freelancer (hồ sơ riêng tư)');
    expect(within(three).getByText('Chưa có dữ liệu')).toBeTruthy();
    expect(within(three).getByText('Thấp hơn ngân sách 40%')).toBeTruthy();
    expect(within(three).queryByRole('button', { name: 'Xem hồ sơ' })).toBeNull();
  });

  it('sorts by fit by default, then by price or newest', () => {
    renderPage();
    const names = () => screen.getAllByRole('article').map((a) => within(a).getByRole('heading').textContent);
    expect(names()).toEqual(['Anh Một', 'Chị Hai', 'Freelancer (hồ sơ riêng tư)']);
    fireEvent.change(screen.getByLabelText('Sắp xếp'), { target: { value: 'price' } });
    expect(names()).toEqual(['Freelancer (hồ sơ riêng tư)', 'Chị Hai', 'Anh Một']);
    fireEvent.change(screen.getByLabelText('Sắp xếp'), { target: { value: 'newest' } });
    expect(names()).toEqual(['Freelancer (hồ sơ riêng tư)', 'Chị Hai', 'Anh Một']);
  });

  it('filters by client status with counts', () => {
    renderPage();
    expect(screen.getByRole('tab', { name: /^Rút gọn/ }).textContent).toContain('1');
    fireEvent.click(screen.getByRole('tab', { name: /^Rút gọn/ }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByText('Chị Hai')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /^Mới/ }));
    expect(screen.getByText('Anh Một')).toBeTruthy();
    expect(screen.queryByText('Chị Hai')).toBeNull();
  });

  it('opening a new proposal marks it viewed; an older one is left alone', () => {
    renderPage();
    fireEvent.click(within(cardOf('Anh Một')).getByRole('button', { name: 'Xem chi tiết' }));
    expect(m.setStatus).toHaveBeenCalledWith({ jobId: 'j1', proposalId: 'p1', status: 'viewed' });
    expect(within(cardOf('Anh Một')).getByText('Thư của f1')).toBeTruthy();
    m.setStatus.mockReset();
    fireEvent.click(within(cardOf('Chị Hai')).getByRole('button', { name: 'Xem chi tiết' }));
    expect(m.setStatus).not.toHaveBeenCalled();
  });

  it('shortlist and unshortlist', () => {
    renderPage();
    fireEvent.click(within(cardOf('Anh Một')).getByRole('button', { name: 'Rút gọn' }));
    expect(m.setStatus).toHaveBeenCalledWith({ jobId: 'j1', proposalId: 'p1', status: 'shortlisted' });
    fireEvent.click(within(cardOf('Chị Hai')).getByRole('button', { name: 'Bỏ rút gọn' }));
    expect(m.setStatus).toHaveBeenLastCalledWith({ jobId: 'j1', proposalId: 'p2', status: 'viewed' });
  });

  it('Loại asks first with the exact copy, then rejects; a rejected card has no triage buttons', () => {
    m.proposals = [...m.proposals, proposal('p4', 'f4', 6_000_000, '2026-10-05T00:00:00Z', { client_status: 'rejected' })];
    m.cards = { ...m.cards, f4: card('f4', 'Bạn Bốn') };
    renderPage();
    fireEvent.click(within(cardOf('Anh Một')).getByRole('button', { name: 'Loại' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Freelancer sẽ được báo là không được chọn. Không hoàn tác được.')).toBeTruthy();
    expect(m.setStatus).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Loại ứng viên' }));
    expect(m.setStatus).toHaveBeenCalledWith({ jobId: 'j1', proposalId: 'p1', status: 'rejected' });
    const four = cardOf('Bạn Bốn');
    expect(within(four).getByText('Đã loại')).toBeTruthy();
    expect(within(four).queryByRole('button', { name: 'Rút gọn' })).toBeNull();
    expect(within(four).queryByRole('button', { name: 'Loại' })).toBeNull();
  });

  it('an invited applicant carries a badge; the invited tab lists invitations with their status', () => {
    m.invitations = [
      { id: 'i1', job_id: 'j1', freelancer_id: 'f2', message: '', status: 'applied', created_at: '2026-10-02T00:00:00Z', updated_at: '' },
      { id: 'i2', job_id: 'j1', freelancer_id: 'f9', message: '', status: 'viewed', created_at: '2026-10-02T00:00:00Z', updated_at: '' },
    ] satisfies Invitation[];
    renderPage();
    expect(within(cardOf('Chị Hai')).getByText('Được mời')).toBeTruthy();
    expect(within(cardOf('Anh Một')).queryByText('Được mời')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^Đã mời/ }));
    expect(screen.getByText('Đã ứng tuyển')).toBeTruthy();
    expect(screen.getByText('Đã xem job')).toBeTruthy();
  });

  it('Xem hồ sơ opens the public profile', async () => {
    m.api.mockResolvedValue({ username: 'anhmột', display_name: 'Anh Một', skills: [] });
    renderPage();
    fireEvent.click(within(cardOf('Anh Một')).getByRole('button', { name: 'Xem hồ sơ' }));
    expect((await screen.findByTestId('profile')).textContent).toBe('Anh Một');
    expect(m.api).toHaveBeenCalledWith('/profiles/anhm%E1%BB%99t');
  });

  it('public jobs have no viewers tab', () => {
    renderPage();
    expect(screen.queryByRole('tab', { name: /Ai đã xem/ })).toBeNull();
  });

  it('nda viewers tab: names, readable actions, file names, action filter and load more', () => {
    m.access = [
      { id: 'e1', job_id: 'j1', account_id: 'f1', attachment_id: null, action: 'view_details', at: '2026-10-05T03:04:00Z' },
      { id: 'e2', job_id: 'j1', account_id: 'f5', attachment_id: 'a1', action: 'download', at: '2026-10-05T03:05:00Z' },
      { id: 'e3', job_id: 'j1', account_id: 'f5', attachment_id: 'gone', action: 'download', at: '2026-10-05T03:06:00Z' },
      { id: 'e4', job_id: 'j1', account_id: 'f5', attachment_id: null, action: 'download_nda', at: '2026-10-05T03:07:00Z' },
    ] satisfies AccessEntry[];
    m.hasNextAccess = true;
    renderPage(job({ visibility: 'nda' }), 'viewers');
    expect(screen.getByText('Anh Một')).toBeTruthy();
    expect(screen.getAllByText('Freelancer (hồ sơ riêng tư)').length).toBeGreaterThan(0);
    expect(screen.getByText('Xem chi tiết')).toBeTruthy(); // the row text; the filter tabs use short labels
    expect(screen.getByText('Tải tệp brief.pdf')).toBeTruthy();
    expect(screen.getByText('Tải tệp (đã xoá)')).toBeTruthy();
    expect(screen.getByText('Tải file NDA')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\b\d{1,3}(\.\d{1,3}){3}\b/); // never an IP
    fireEvent.click(screen.getByRole('tab', { name: /^Tải NDA/ }));
    expect(m.accessAction).toBe('download_nda');
    fireEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));
    expect(m.fetchNextAccess).toHaveBeenCalled();
  });

  it('a viewer with no open proposal and no invitation can be invited, once per person', () => {
    m.access = [
      { id: 'e1', job_id: 'j1', account_id: 'f1', attachment_id: null, action: 'view_details', at: '2026-10-05T03:04:00Z' },
      { id: 'e2', job_id: 'j1', account_id: 'f5', attachment_id: null, action: 'view_details', at: '2026-10-05T03:05:00Z' },
      { id: 'e3', job_id: 'j1', account_id: 'f5', attachment_id: 'a1', action: 'download', at: '2026-10-05T03:06:00Z' },
      { id: 'e4', job_id: 'j1', account_id: 'f6', attachment_id: null, action: 'view_details', at: '2026-10-05T03:07:00Z' },
    ] satisfies AccessEntry[];
    m.invitations = [{ id: 'i1', job_id: 'j1', freelancer_id: 'f6', message: '', status: 'invited', created_at: '', updated_at: '' }] satisfies Invitation[];
    renderPage(job({ visibility: 'nda' }), 'viewers');
    const buttons = screen.getAllByRole('button', { name: 'Mời ứng tuyển' }); // f1 applied, f6 invited
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(screen.getByRole('dialog').textContent).toBe('invite:f5');
  });

  it('markup in a cover letter or a name is shown as text', () => {
    m.proposals = [proposal('p1', 'f1', 7_000_000, '2026-10-02T00:00:00Z', { cover_letter: '<img src=x onerror=alert(1)>' })];
    m.cards = { f1: card('f1', '<b>Tên</b>') };
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Xem chi tiết' }));
    expect(document.querySelector('article img:not([src^="https://api.dicebear.com/"])')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(within(cardOf('<b>Tên</b>')).getByText('<b>Tên</b>')).toBeTruthy();
  });

  it('searches names, skills and proposal text without changing status totals', () => {
    m.cards = { ...m.cards, f2: { ...card('f2', 'Chị Hai'), skills: ['React'] } };
    renderPage();
    const search = screen.getByRole('searchbox', { name: 'Tìm kiếm ứng viên' });
    fireEvent.change(search, { target: { value: ' react ' } });
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(cardOf('Chị Hai')).toBeTruthy();
    expect(screen.getByRole('tab', { name: /^Tất cả/ }).textContent).toContain('3');
    fireEvent.change(search, { target: { value: 'Thư của f1' } });
    expect(cardOf('Anh Một')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'không tìm thấy' } });
    expect(screen.queryByRole('article')).toBeNull();
  });

  it('switches layouts and previews real profile data and a default face when there is no photo', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Dạng lưới' }));
    expect(screen.getByRole('button', { name: 'Dạng lưới' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByRole('article')[0].parentElement?.getAttribute('data-layout')).toBe('grid');
    fireEvent.click(within(cardOf('Anh Một')).getByRole('button', { name: 'Xem chi tiết' }));
    const preview = screen.getByRole('complementary', { name: 'Hồ sơ ứng viên' });
    expect(within(preview).getByText('Anh Một')).toBeTruthy();
    expect(within(preview).getByText('Designer')).toBeTruthy();
    expect(within(preview).getByText('4.50 · 2 đánh giá')).toBeTruthy();
    expect(preview.querySelector('img')?.getAttribute('src')).toMatch(/^https:\/\/api\.dicebear\.com\/7\.x\/adventurer\//);
    expect(m.createContract).not.toHaveBeenCalled();
    fireEvent.click(within(preview).getByRole('button', { name: 'Đóng xem nhanh' }));
    expect(within(preview).queryByText('Anh Một')).toBeNull();
    expect(within(preview).getByText(/Chọn “Xem chi tiết”/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dạng danh sách' }));
    expect(screen.getByRole('button', { name: 'Dạng danh sách' }).getAttribute('aria-pressed')).toBe('true');
  });

  // spec 2026-10-21-dot2 D4, D18
  it('Thuê drafts a contract from a submitted proposal and opens it', async () => {
    m.proposals = [
      proposal('p1', 'f1', 12_000_000, '2026-10-02T00:00:00Z'),
      proposal('p2', 'f2', 7_000_000, '2026-10-03T00:00:00Z', { client_status: 'rejected' }),
      proposal('p3', 'f3', 3_000_000, '2026-10-04T00:00:00Z', { reconfirm_revision: 2 }),
    ];
    m.cards = { f1: card('f1', 'Anh Một'), f2: card('f2', 'Chị Hai'), f3: card('f3', 'Cô Ba') };
    m.createContract.mockResolvedValue({ contract: { id: 'k1' } });
    const { onOpenContract } = renderPage();
    expect(within(cardOf('Chị Hai')).queryByRole('button', { name: 'Thuê' })).toBeNull();
    expect(within(cardOf('Cô Ba')).queryByRole('button', { name: 'Thuê' })).toBeNull();
    fireEvent.click(within(cardOf('Anh Một')).getByRole('button', { name: 'Thuê' }));
    await vi.waitFor(() => expect(onOpenContract).toHaveBeenCalledWith('k1'));
    expect(m.createContract).toHaveBeenCalledWith({ jobId: 'j1', proposalId: 'p1' });
  });

  it('a proposal with a contract shows its status and opens it; nobody else can be hired meanwhile', () => {
    m.contracts = [{ id: 'k9', proposal_id: 'p2', status: 'sent' }];
    const { onOpenContract } = renderPage();
    const two = cardOf('Chị Hai');
    expect(within(two).getByText('Chờ ký')).toBeTruthy();
    fireEvent.click(within(two).getByRole('button', { name: 'Mở hợp đồng' }));
    expect(onOpenContract).toHaveBeenCalledWith('k9');
    expect(within(cardOf('Anh Một')).queryByRole('button', { name: 'Thuê' })).toBeNull();
  });

  it('a closed job hires nobody', () => {
    renderPage(job({ status: 'closed' }));
    expect(screen.queryByRole('button', { name: 'Thuê' })).toBeNull();
  });

  // Đợt 3 B11: hiring after a termination starts from the terminated contract
  describe('after a termination', () => {
    const ms = (seq: number, title: string, due: string) => ({ id: `m${seq}`, seq, title, amount_vnd: seq * 1_000_000, due_date: due, review_days: 5, max_revisions: 2 });
    beforeEach(() => {
      m.contracts = [{ id: 'k0', proposal_id: 'p9', status: 'terminated' }];
      m.board = {
        milestones: [ms(1, 'Phác thảo', '2020-01-10'), ms(2, 'Hoàn thiện', '2030-02-01'), ms(3, 'Bàn giao', '2030-03-01')],
        milestone_progress: [{ seq: 1, percent: 100, units_total: 4 }, { seq: 2, percent: 40, units_total: 5 }, { seq: 3, percent: 0, units_total: 0 }],
      };
      m.createContract.mockResolvedValue({ contract: { id: 'k1' } });
    });
    const tick = (dialog: HTMLElement, name: RegExp) => within(dialog).getByRole('checkbox', { name }) as HTMLInputElement;

    it('Thuê offers to copy the previous contract, the milestones not done ticked', async () => {
      const { onOpenContract } = renderPage();
      fireEvent.click(within(cardOf('Anh Một')).getByRole('button', { name: 'Thuê' }));
      const dialog = screen.getByRole('dialog', { name: 'Thuê người thay thế' });
      expect(tick(dialog, /Chép điều khoản và milestone từ hợp đồng trước/).checked).toBe(true);
      expect(tick(dialog, /Phác thảo/).checked).toBe(false);
      expect(tick(dialog, /Hoàn thiện/).checked).toBe(true);
      expect(tick(dialog, /Bàn giao/).checked).toBe(true);
      expect(dialog.textContent).toContain('40%');
      fireEvent.click(tick(dialog, /Bàn giao/));
      fireEvent.click(tick(dialog, /Phác thảo/));
      expect(dialog.textContent).toContain('Hạn đã qua');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo hợp đồng' }));
      await vi.waitFor(() => expect(onOpenContract).toHaveBeenCalledWith('k1'));
      expect(m.createContract).toHaveBeenCalledWith({ jobId: 'j1', proposalId: 'p1', copyFrom: { contractId: 'k0', milestoneSeqs: [1, 2] } });
    });

    it('without the copy the draft starts from the proposal, as before', async () => {
      renderPage();
      fireEvent.click(within(cardOf('Anh Một')).getByRole('button', { name: 'Thuê' }));
      const dialog = screen.getByRole('dialog', { name: 'Thuê người thay thế' });
      fireEvent.click(tick(dialog, /Chép điều khoản/));
      expect(within(dialog).queryByRole('checkbox', { name: /Hoàn thiện/ })).toBeNull();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo hợp đồng' }));
      await vi.waitFor(() => expect(m.createContract).toHaveBeenCalled());
      expect(m.createContract.mock.calls[0][0]).toEqual({ jobId: 'j1', proposalId: 'p1' });
    });
  });

  it('shows why hiring failed', async () => {
    const { ApiError } = await import('../../../lib/api');
    m.createContract.mockRejectedValue(new ApiError(409, 'CONTRACT_EXISTS', 'exists'));
    renderPage();
    fireEvent.click(within(cardOf('Anh Một')).getByRole('button', { name: 'Thuê' }));
    expect(await screen.findByText('Job này đã có một hợp đồng đang soạn, chờ ký hoặc đã ký.')).toBeTruthy();
  });
});
