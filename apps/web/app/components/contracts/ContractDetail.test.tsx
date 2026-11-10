import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { ApiError } from '../../../lib/api';
import type { ContractView, ContractProof } from '../../../lib/contracts';
import { addDays, vnToday } from '../../../lib/jobs';
import ContractDetail from './ContractDetail';

const D1 = addDays(vnToday(new Date()), 10);
const D2 = addDays(vnToday(new Date()), 40);

const m = vi.hoisted(() => ({
  view: null as unknown as ContractView,
  proof: undefined as ContractProof | undefined,
  visibility: 'public',
  // what GET /jobs/:id gave the viewer: full or summary, or undefined when it failed (a 404)
  jobAccess: 'full' as 'full' | 'summary' | undefined,
  deliverables: [] as string[],
  audience: '',
  refetch: vi.fn(),
  update: vi.fn(),
  setParty: vi.fn(),
  send: vi.fn(),
  sign: vi.fn(),
  decline: vi.fn(),
  cancel: vi.fn(),
  terminate: vi.fn(),
  respond: vi.fn(),
  reopen: vi.fn(),
  open: vi.fn(),
  // the job as its owner reads it (Đợt 3 B8: reopening a job closed as hired), and its contracts, newest first
  jobContracts: [] as { id: string; status: string }[],
  jobStatus: 'open',
  closeReason: '',
  deadline: '',
}));

vi.mock('../../../lib/contracts', async (orig) => {
  const real = await orig<typeof import('../../../lib/contracts')>();
  const mut = (fn: unknown) => ({ mutateAsync: fn, isPending: false });
  return {
    ...real,
    useContract: () => ({ data: m.view, refetch: m.refetch }),
    useContractProof: () => ({ data: m.proof }),
    useContractMutations: () => ({
      update: mut(m.update), setParty: mut(m.setParty), send: mut(m.send), sign: mut(m.sign), decline: mut(m.decline), cancel: mut(m.cancel),
      terminate: mut(m.terminate), respond: mut(m.respond), startPlan: mut(vi.fn()), progress: mut(vi.fn()),
    }),
    useJobContracts: () => ({ data: m.jobContracts }),
  };
});
vi.mock('./BoardTab', () => ({ default: (p: { myRole: string; progress?: React.ReactNode }) => <div data-testid="board-tab">{p.myRole}{p.progress}</div> }));
vi.mock('./DeliveriesTab', () => ({ default: () => <div data-testid="deliveries-tab" /> }));
vi.mock('../../../lib/jobs', async (orig) => ({
  ...(await orig<typeof import('../../../lib/jobs')>()),
  useJob: () => ({
    data: m.jobAccess && {
      access: m.jobAccess,
      job: {
        id: 'j1', visibility: m.visibility, deliverables: m.deliverables, target_audience: m.audience,
        status: m.jobStatus, close_reason: m.closeReason, deadline: m.deadline, duration_days: 14,
      },
    },
  }),
  useJobMutations: () => ({ reopen: { mutateAsync: m.reopen, isPending: false } }),
}));
vi.mock('../../../lib/nav', async (orig) => ({ ...(await orig<typeof import('../../../lib/nav')>()), requestOpen: m.open }));

const HASH = 'ab'.repeat(32);
const milestone = { id: 'm1', seq: 1, title: 'Hoàn thiện', amount_vnd: 5_000_000, due_date: D1, review_days: 5, max_revisions: 2 };
const terms = (address = '1 Lê Lợi') => ({
  rights_kind: 'assignment', license_term_months: 0, territory: 'Việt Nam', field: '', portfolio: 'allowed', portfolio_days: 0,
  milestones: [{ title: milestone.title, amount_vnd: milestone.amount_vnd, due_date: milestone.due_date, review_days: 5, max_revisions: 2 }],
  parties: [
    { role: 'client' as const, legal_name: 'Công ty A', address: '9 Hai Bà Trưng', background: [] },
    { role: 'freelancer' as const, legal_name: 'Nguyễn B', address, background: [] },
  ],
  nda: null,
});

function view(status: ContractView['contract']['status'], myRole: ContractView['my_role'], over: Partial<ContractView> = {}): ContractView {
  return {
    contract: {
      id: 'k1', job_id: 'j1', proposal_id: 'p1', client_id: 'c1', freelancer_id: 'f1', status, version: 2, template: 'contract-v1',
      rights_kind: 'assignment', license_term_months: 0, territory: 'Việt Nam', field: '', portfolio: 'allowed', portfolio_days: 0,
      nda_version: 0, decline_reason: '', cancel_reason: '', terminated_by: '', termination_reason: '', sent_at: status === 'draft' ? null : '2026-10-21T01:00:00Z', signed_at: null,
      closed_at: null, created_at: '2026-10-21T00:00:00Z', updated_at: '2026-10-21T01:00:00Z',
    },
    contract_hash: HASH,
    milestones: [milestone],
    parties: [
      { role: 'client', account_id: 'c1', legal_name: 'Công ty A', address: '9 Hai Bà Trưng', background: [], updated_at: '' },
      { role: 'freelancer', account_id: 'f1', legal_name: 'Nguyễn B', address: '1 Lê Lợi', background: [], updated_at: '' },
    ],
    signatures: [],
    terms: terms(),
    doc_text: 'HỢP ĐỒNG DỊCH VỤ\nĐiều 1. Phạm vi',
    nda: null,
    previous: null,
    job_title: 'Website nông sản',
    my_role: myRole,
    termination: null,
    progress: null,
    deliveries: null,
    ...over,
  };
}

const show = (v: ContractView) => {
  m.view = v;
  render(<ContractDetail lang="VN" id="k1" onBack={vi.fn()} />);
};
const btn = (name: string | RegExp) => screen.getByRole('button', { name });

describe('ContractDetail', () => {
  beforeEach(() => {
    m.proof = undefined;
    m.visibility = 'public';
    m.jobAccess = 'full';
    m.deliverables = [];
    m.audience = '';
    for (const f of [m.refetch, m.update, m.setParty, m.send, m.sign, m.decline, m.cancel, m.terminate, m.respond, m.reopen, m.open]) {
      f.mockReset().mockResolvedValue({});
    }
    m.jobStatus = 'open';
    m.closeReason = '';
    m.deadline = '';
  });
  afterEach(cleanup);

  it('shows the document, its version and short hash, and both required notices', () => {
    show(view('sent', 'freelancer'));
    expect(screen.getByText(/HỢP ĐỒNG DỊCH VỤ/).textContent).toContain('Điều 1. Phạm vi');
    expect(screen.getByText(/Phiên bản 2/)).toBeTruthy();
    expect(screen.getAllByText(/abababab/).length).toBeGreaterThan(0);
    expect(screen.getByText('Bản demo: Prova chưa thu, giữ hay chi tiền cho hợp đồng này.')).toBeTruthy();
    expect(screen.getByText('Mẫu hợp đồng chưa được luật sư xem.')).toBeTruthy();
  });

  it('shows the document workspace, real file exports and related job navigation', () => {
    show(view('signed', 'client'));
    expect(screen.getByRole('region', { name: 'Trạng thái hợp đồng' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Tệp hợp đồng' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tải văn bản hợp đồng (TXT)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tải dữ liệu hợp đồng (JSON)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xem dự án' }));
    expect(m.open).toHaveBeenCalledWith({ role: 'client', tab: 'job-applicants', jobId: 'j1' });
  });

  it('opens drafts in the composing workspace and previews edits without saving', () => {
    show(view('draft', 'client'));
    const preview = screen.getByRole('complementary', { name: 'Xem trước hợp đồng' });
    expect(within(preview).getByText(/Chưa lưu/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Tiêu đề milestone 1'), { target: { value: 'Bàn giao bộ UI' } });
    expect(within(preview).getByText('Bàn giao bộ UI')).toBeTruthy();
    expect(m.update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại chi tiết hợp đồng' }));
    expect(screen.queryByRole('complementary', { name: 'Xem trước hợp đồng' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Soạn hợp đồng' }));
    expect((screen.getByLabelText('Tiêu đề milestone 1') as HTMLInputElement).value).toBe('Bàn giao bộ UI');
  });

  it('previews money, legal identity and rights locally while keeping the saved text separate', () => {
    show(view('draft', 'client'));
    const preview = screen.getByRole('complementary', { name: 'Xem trước hợp đồng' });
    fireEvent.change(screen.getByLabelText('Giá trị milestone 1'), { target: { value: '9500000' } });
    fireEvent.change(screen.getByLabelText('Tên pháp lý'), { target: { value: 'Công ty thiết kế mới' } });
    fireEvent.click(screen.getAllByRole('radio')[1]);
    fireEvent.change(screen.getByLabelText('Thời hạn license (tháng)'), { target: { value: '24' } });
    expect(within(preview).getAllByText(/9\.500\.000/)).toHaveLength(2);
    expect(within(preview).getByText('Công ty thiết kế mới')).toBeTruthy();
    expect(within(preview).getByText(/24 tháng/)).toBeTruthy();
    const compact = within(preview).getByRole('button', { name: 'Dạng thu gọn' }) as HTMLButtonElement;
    fireEvent.click(compact);
    expect(compact.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(preview).getByRole('button', { name: 'Văn bản đã lưu' }));
    expect(within(preview).getByText(/HỢP ĐỒNG DỊCH VỤ/).textContent).toContain('Điều 1. Phạm vi');
    expect(within(preview).queryByText('Công ty thiết kế mới')).toBeNull();
    expect(compact.disabled).toBe(true);
    fireEvent.click(within(preview).getByRole('button', { name: /^Xem trước$/ }));
    expect(within(preview).getByText('Công ty thiết kế mới')).toBeTruthy();
    expect(m.update).not.toHaveBeenCalled();
    expect(m.setParty).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });

  describe('job requirements (spec Đợt 3 A1)', () => {
    const scope = () => screen.queryByRole('region', { name: 'Yêu cầu của job' });

    it.each(['client', 'freelancer'] as const)('the %s sees the deliverables and audience above the document, marked as the current job', (role) => {
      m.deliverables = ['Logo', 'Bộ nhận diện'];
      m.audience = 'Doanh nghiệp B2B';
      show(view('sent', role));
      const box = scope()!;
      expect(Array.from(box.querySelectorAll('li')).map((li) => li.textContent)).toEqual(['Logo', 'Bộ nhận diện']);
      expect(within(box).getByText('Doanh nghiệp B2B')).toBeTruthy();
      expect(within(box).getByText('Theo job hiện tại. Văn bản hợp đồng bên dưới là bản đã chốt.')).toBeTruthy();
      expect(box.compareDocumentPosition(screen.getByText(/HỢP ĐỒNG DỊCH VỤ/)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('hides the job requirements when the job cannot be read in full', () => {
      m.deliverables = ['Logo'];
      m.audience = 'Doanh nghiệp B2B';
      m.jobAccess = undefined; // e.g. the freelancer of a cancelled contract gets a 404
      show(view('cancelled', 'freelancer'));
      expect(scope()).toBeNull();
      cleanup();
      m.jobAccess = 'summary';
      show(view('sent', 'freelancer'));
      expect(scope()).toBeNull();
    });

    it('has no box when the client left both empty, and none on the task board tab', () => {
      show(view('sent', 'freelancer'));
      expect(scope()).toBeNull();
      cleanup();
      m.deliverables = ['Logo'];
      m.view = view('signed', 'client', { contract: { ...view('signed', 'client').contract, signed_at: '2026-10-21T02:00:00Z' } });
      render(<ContractDetail lang="VN" id="k1" onBack={vi.fn()} initialTab="board" />);
      expect(screen.getByTestId('board-tab')).toBeTruthy();
      expect(scope()).toBeNull();
    });
  });

  describe('required fields (spec Đợt 3 A2)', () => {
    /** The visible star sits next to the label, outside it, so the field's accessible name stays the same. */
    const starred = (label: string) => screen.getByText(label, { selector: 'label' }).nextElementSibling?.textContent === '*';
    const required = (label: string) => screen.getByLabelText(label).getAttribute('aria-required') === 'true';

    it('the client draft marks every required field, conditional ones only when they apply', () => {
      show(view('draft', 'client'));
      expect(screen.getAllByText('* là trường bắt buộc')).toHaveLength(1);
      for (const l of ['Tiêu đề milestone 1', 'Hạn milestone 1', 'Ngày nghiệm thu milestone 1', 'Số lần sửa milestone 1', 'Lãnh thổ', 'Tên pháp lý', 'Địa chỉ']) {
        expect([l, starred(l), required(l)]).toEqual([l, true, true]);
      }
      expect(starred('Giá trị (VND)')).toBe(true);
      expect(required('Giá trị milestone 1')).toBe(true);
      for (const l of ['Lĩnh vực', 'Portfolio']) expect([l, starred(l), required(l)]).toEqual([l, false, false]);

      expect(screen.queryByLabelText('Thời hạn license (tháng)')).toBeNull();
      fireEvent.click(screen.getAllByRole('radio')[1]); // exclusive license
      expect([starred('Thời hạn license (tháng)'), required('Thời hạn license (tháng)')]).toEqual([true, true]);
      expect(screen.queryByLabelText('Portfolio sau (ngày)')).toBeNull();
      fireEvent.change(screen.getByLabelText('Portfolio'), { target: { value: 'after_days' } });
      expect([starred('Portfolio sau (ngày)'), required('Portfolio sau (ngày)')]).toEqual([true, true]);
    });

    it('the freelancer form marks name and address, not the optional background components', () => {
      show(view('sent', 'freelancer'));
      expect(screen.getAllByText('* là trường bắt buộc')).toHaveLength(1);
      expect([starred('Tên pháp lý'), required('Tên pháp lý'), starred('Địa chỉ'), required('Địa chỉ')]).toEqual([true, true, true, true]);
      fireEvent.click(btn('Thêm thành phần có sẵn'));
      expect(screen.getByLabelText('Tên thành phần 1').getAttribute('aria-required')).toBeNull();
    });

    it('the reason of a decline or cancel is marked required', () => {
      show(view('sent', 'client'));
      fireEvent.click(btn('Huỷ hợp đồng'));
      expect([starred('Lý do'), required('Lý do')]).toEqual([true, true]);
    });
  });

  it('signing needs the tick and sends the version and hash on screen', async () => {
    show(view('sent', 'freelancer'));
    const sign = btn('Ký hợp đồng') as HTMLButtonElement;
    expect(sign.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Tôi đã đọc và đồng ý với hợp đồng phiên bản 2'));
    expect(sign.disabled).toBe(false);
    fireEvent.click(sign);
    await waitFor(() => expect(m.sign).toHaveBeenCalledWith({ id: 'k1', version: 2, hash: HASH }));
  });

  describe('signing waits for a saved legal identity (spec Đợt 3 A4)', () => {
    const SAVE_FIRST = 'Lưu thông tin pháp lý trước khi ký.';
    const tick = (version = 2) => fireEvent.click(screen.getByLabelText(`Tôi đã đọc và đồng ý với hợp đồng phiên bản ${version}`));
    const signBtn = () => btn('Ký hợp đồng') as HTMLButtonElement;
    const party = (role: 'client' | 'freelancer', legal_name: string, address: string) =>
      ({ role, account_id: role === 'client' ? 'c1' : 'f1', legal_name, address, background: [], updated_at: '' });

    it.each(['freelancer', 'client'] as const)('the %s: sign is disabled while the legal identity has unsaved edits', (role) => {
      show(view('sent', role));
      tick();
      const saved = (screen.getByLabelText('Địa chỉ') as HTMLInputElement).value;
      fireEvent.change(screen.getByLabelText('Địa chỉ'), { target: { value: '5 Trần Phú' } });
      expect(signBtn().disabled).toBe(true);
      expect(screen.getByText(SAVE_FIRST)).toBeTruthy();
      expect(signBtn().getAttribute('aria-describedby')).toBe(screen.getByText(SAVE_FIRST).id);
      fireEvent.click(signBtn());
      expect(m.sign).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText('Địa chỉ'), { target: { value: saved } }); // back to what is saved
      expect(signBtn().disabled).toBe(false);
      expect(screen.queryByText(SAVE_FIRST)).toBeNull();
    });

    it('after saving, the new version is signed once read and ticked again', async () => {
      m.view = view('sent', 'freelancer');
      const { rerender } = render(<ContractDetail lang="VN" id="k1" onBack={vi.fn()} />);
      fireEvent.change(screen.getByLabelText('Địa chỉ'), { target: { value: '5 Trần Phú' } });
      fireEvent.click(btn('Lưu thông tin'));
      await waitFor(() => expect(m.setParty).toHaveBeenCalled());
      const next = view('sent', 'freelancer', { parties: [party('client', 'Công ty A', '9 Hai Bà Trưng'), party('freelancer', 'Nguyễn B', '5 Trần Phú')] });
      m.view = { ...next, contract: { ...next.contract, version: 3 } };
      rerender(<ContractDetail lang="VN" id="k1" onBack={vi.fn()} />);
      expect(signBtn().disabled).toBe(true); // not ticked for version 3 yet
      expect(screen.queryByText(SAVE_FIRST)).toBeNull();
      tick(3);
      expect(signBtn().disabled).toBe(false);
    });

    it('a missing saved name or address of my own blocks signing, even untouched', () => {
      show(view('sent', 'freelancer', { parties: [party('client', 'Công ty A', '9 Hai Bà Trưng'), party('freelancer', 'Nguyễn B', '  ')] }));
      tick();
      expect(signBtn().disabled).toBe(true);
      expect(screen.getByText(SAVE_FIRST)).toBeTruthy();
    });

    it('the other side missing details does not block my button; the server still answers PARTY_INFO_REQUIRED', async () => {
      m.sign.mockRejectedValue(new ApiError(400, 'PARTY_INFO_REQUIRED', 'party info required'));
      show(view('sent', 'freelancer', { parties: [party('client', 'Công ty A', ''), party('freelancer', 'Nguyễn B', '1 Lê Lợi')] }));
      tick();
      expect(signBtn().disabled).toBe(false);
      fireEvent.click(signBtn());
      expect(await screen.findByRole('alert')).toBeTruthy();
    });

    it('unsaved terms of the client do not block signing, but the client is told the signature is on the sent version', () => {
      show(view('sent', 'client'));
      tick();
      expect(screen.queryByText(/điều khoản chưa lưu/)).toBeNull();
      fireEvent.change(screen.getByLabelText('Lãnh thổ'), { target: { value: 'Toàn cầu' } });
      expect(signBtn().disabled).toBe(false);
      expect(screen.getByText('Bạn có điều khoản chưa lưu. Ký là ký phiên bản 2 đã gửi, không gồm các thay đổi đó.')).toBeTruthy();
    });
  });

  it('409 CONTRACT_CHANGED reloads the contract and says it changed', async () => {
    m.sign.mockRejectedValue(new ApiError(409, 'CONTRACT_CHANGED', 'changed'));
    show(view('sent', 'client'));
    fireEvent.click(screen.getByLabelText('Tôi đã đọc và đồng ý với hợp đồng phiên bản 2'));
    fireEvent.click(btn('Ký hợp đồng'));
    expect((await screen.findByRole('alert')).textContent).toBe('Hợp đồng vừa đổi sang phiên bản mới, hãy đọc lại rồi ký.');
    expect(m.refetch).toHaveBeenCalled();
  });

  it('a party that already signed this version sees it and no sign button', () => {
    show(view('sent', 'client', { signatures: [{ contract_id: 'k1', version: 2, account_id: 'c1', role: 'client', signed_at: '2026-10-21T02:00:00Z' }] }));
    expect(screen.queryByRole('button', { name: 'Ký hợp đồng' })).toBeNull();
    expect(screen.getByText(/Client: đã ký/)).toBeTruthy();
    expect(screen.getByText(/Freelancer: chưa ký/)).toBeTruthy();
  });

  it('the freelancer can decline a sent contract, with a reason; the client cannot', async () => {
    show(view('sent', 'freelancer'));
    expect(screen.queryByRole('button', { name: 'Huỷ hợp đồng' })).toBeNull();
    fireEvent.click(btn('Từ chối'));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Lý do'), { target: { value: 'Giá chưa hợp lý' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Từ chối hợp đồng' }));
    await waitFor(() => expect(m.decline).toHaveBeenCalledWith({ id: 'k1', reason: 'Giá chưa hợp lý' }));
    cleanup();
    show(view('sent', 'client'));
    expect(screen.queryByRole('button', { name: 'Từ chối' })).toBeNull();
  });

  it('cancel: the client before signing only; a signed contract is terminated instead, by either party', async () => {
    show(view('draft', 'client'));
    expect(screen.queryByRole('button', { name: 'Chấm dứt hợp đồng' })).toBeNull();
    fireEvent.click(btn('Huỷ hợp đồng'));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Lý do'), { target: { value: 'Đổi kế hoạch' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận huỷ' }));
    await waitFor(() => expect(m.cancel).toHaveBeenCalledWith({ id: 'k1', reason: 'Đổi kế hoạch' }));
    for (const role of ['freelancer', 'client'] as const) {
      cleanup();
      show(view('signed', role));
      expect(screen.queryByRole('button', { name: 'Huỷ hợp đồng' })).toBeNull();
      expect(btn('Chấm dứt hợp đồng')).toBeTruthy();
    }
    cleanup();
    show(view('signed', 'moderator'));
    expect(screen.queryByRole('button', { name: 'Chấm dứt hợp đồng' })).toBeNull();
    cleanup();
    show(view('cancelled', 'client'));
    expect(screen.queryByRole('button', { name: 'Huỷ hợp đồng' })).toBeNull();
  });

  it('a reason is required before decline or cancel is sent', () => {
    show(view('sent', 'client'));
    fireEvent.click(btn('Huỷ hợp đồng'));
    expect((within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận huỷ' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('lists what changed since the previous version', () => {
    show(view('sent', 'client', { previous: { version: 1, terms: terms('5 Trần Phú') } }));
    const box = screen.getByRole('region', { name: 'Thay đổi so với phiên bản 1' });
    expect(box.textContent).toContain('Freelancer: địa chỉ');
    expect(box.textContent).toContain('5 Trần Phú');
    expect(box.textContent).toContain('1 Lê Lợi');
  });

  it('the freelancer fills in their identity and background components', async () => {
    show(view('sent', 'freelancer', { parties: [{ role: 'client', account_id: 'c1', legal_name: 'Công ty A', address: '9 Hai Bà Trưng', background: [], updated_at: '' }, { role: 'freelancer', account_id: 'f1', legal_name: '', address: '', background: [], updated_at: '' }] }));
    fireEvent.change(screen.getByLabelText('Tên pháp lý'), { target: { value: 'Nguyễn Văn B' } });
    fireEvent.change(screen.getByLabelText('Địa chỉ'), { target: { value: '2 Trần Phú, Huế' } });
    fireEvent.click(btn('Thêm thành phần có sẵn'));
    fireEvent.change(screen.getByLabelText('Tên thành phần 1'), { target: { value: 'Bootstrap' } });
    fireEvent.change(screen.getByLabelText('Giấy phép hoặc chủ sở hữu 1'), { target: { value: 'MIT' } });
    fireEvent.click(btn('Lưu thông tin'));
    await waitFor(() =>
      expect(m.setParty).toHaveBeenCalledWith({
        id: 'k1',
        input: { legal_name: 'Nguyễn Văn B', address: '2 Trần Phú, Huế', background: [{ name: 'Bootstrap', license_or_owner: 'MIT' }] },
      }),
    );
    // the other side is shown read-only
    expect(within(screen.getByRole('complementary', { name: 'Thông tin hợp đồng' })).getByText('Công ty A')).toBeTruthy();
  });

  it('client draft: an invalid milestone blocks sending and is shown on its field', async () => {
    show(view('draft', 'client'));
    fireEvent.change(screen.getByLabelText('Tiêu đề milestone 1'), { target: { value: ' ' } });
    fireEvent.click(btn('Gửi cho freelancer'));
    expect(await screen.findByText('Bắt buộc')).toBeTruthy();
    expect(m.update).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });

  describe('quick picks in the editor (spec Đợt 3 A8)', () => {
    const group = (name: string) => screen.getByRole('group', { name });
    const chip = (g: string, name: string) => within(group(g)).getByRole('button', { name });
    const pressed = (g: string) =>
      within(group(g)).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);

    it('a chip fills its field and is saved exactly as a typed value would be', async () => {
      show(view('draft', 'client'));
      expect(pressed('Chọn nhanh ngày nghiệm thu milestone 1')).toEqual(['5 ngày']);
      fireEvent.click(chip('Chọn nhanh ngày nghiệm thu milestone 1', '7 ngày'));
      expect((screen.getByLabelText('Ngày nghiệm thu milestone 1') as HTMLInputElement).value).toBe('7');
      expect(pressed('Chọn nhanh ngày nghiệm thu milestone 1')).toEqual(['7 ngày']);
      fireEvent.click(chip('Chọn nhanh số lần sửa milestone 1', '0 lần'));
      fireEvent.click(chip('Chọn nhanh lãnh thổ', 'Toàn cầu'));
      fireEvent.click(btn('Lưu nháp'));
      await waitFor(() => expect(m.update).toHaveBeenCalled());
      const input = m.update.mock.calls[0][0].input;
      expect([input.territory, input.milestones[0].review_days, input.milestones[0].max_revisions]).toEqual(['Toàn cầu', 7, 0]);
    });

    it('a typed value presses no chip and the field stays editable', () => {
      show(view('draft', 'client'));
      fireEvent.change(screen.getByLabelText('Lãnh thổ'), { target: { value: 'Việt Nam và Lào' } });
      expect(pressed('Chọn nhanh lãnh thổ')).toEqual([]);
      fireEvent.change(screen.getByLabelText('Ngày nghiệm thu milestone 1'), { target: { value: '10' } });
      expect(pressed('Chọn nhanh ngày nghiệm thu milestone 1')).toEqual([]);
    });

    it('license and portfolio chips only show when their field does, and stay within the contract rules', () => {
      show(view('draft', 'client'));
      expect(screen.queryByRole('group', { name: 'Chọn nhanh thời hạn license' })).toBeNull();
      expect(screen.queryByRole('group', { name: 'Chọn nhanh số ngày portfolio' })).toBeNull();
      fireEvent.click(screen.getByLabelText(/License không độc quyền/));
      fireEvent.click(chip('Chọn nhanh thời hạn license', '24 tháng'));
      expect((screen.getByLabelText('Thời hạn license (tháng)') as HTMLInputElement).value).toBe('24');
      fireEvent.change(screen.getByLabelText('Portfolio'), { target: { value: 'after_days' } });
      fireEvent.click(chip('Chọn nhanh số ngày portfolio', '90 ngày'));
      expect((screen.getByLabelText('Portfolio sau (ngày)') as HTMLInputElement).value).toBe('90');
      const names = (g: string) => within(group(g)).getAllByRole('button').map((b) => b.textContent);
      expect(names('Chọn nhanh ngày nghiệm thu milestone 1')).toEqual(['3 ngày', '5 ngày', '7 ngày', '14 ngày']); // 3..14
      expect(names('Chọn nhanh số lần sửa milestone 1')).toEqual(['0 lần', '1 lần', '2 lần', '3 lần']); // 0..3
      expect(names('Chọn nhanh thời hạn license')).toEqual(['12 tháng', '24 tháng', '36 tháng', '60 tháng']); // 1..120
      expect(names('Chọn nhanh số ngày portfolio')).toEqual(['30 ngày', '60 ngày', '90 ngày', '180 ngày']); // 1..365
      expect(names('Chọn nhanh lãnh thổ')).toEqual(['Việt Nam', 'Đông Nam Á', 'Toàn cầu']);
    });
  });

  it('client draft: send saves the terms, then the client identity, then sends', async () => {
    const calls: string[] = [];
    m.update.mockImplementation(async () => calls.push('update'));
    m.setParty.mockImplementation(async () => calls.push('party'));
    m.send.mockImplementation(async () => calls.push('send'));
    show(view('draft', 'client'));
    fireEvent.click(btn('Thêm milestone'));
    fireEvent.change(screen.getByLabelText('Tiêu đề milestone 2'), { target: { value: 'Bảo hành' } });
    fireEvent.change(screen.getByLabelText('Giá trị milestone 2'), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText('Hạn milestone 2'), { target: { value: D2 } });
    fireEvent.click(screen.getByLabelText(/License không độc quyền/));
    fireEvent.change(screen.getByLabelText('Thời hạn license (tháng)'), { target: { value: '12' } });
    fireEvent.click(btn('Gửi cho freelancer'));
    await waitFor(() => expect(calls).toEqual(['update', 'party', 'send']));
    expect(m.update.mock.calls[0][0]).toEqual({
      id: 'k1',
      input: {
        rights_kind: 'non_exclusive_license', license_term_months: 12, territory: 'Việt Nam', field: '', portfolio: 'allowed', portfolio_days: 0,
        milestones: [
          { title: 'Hoàn thiện', amount_vnd: 5_000_000, due_date: D1, review_days: 5, max_revisions: 2 },
          { title: 'Bảo hành', amount_vnd: 1_000_000, due_date: D2, review_days: 5, max_revisions: 2 },
        ],
      },
    });
    expect(m.setParty.mock.calls[0][0]).toEqual({ id: 'k1', input: { legal_name: 'Công ty A', address: '9 Hai Bà Trưng' } });
  });

  it('a 400 from the server lands on the same field', async () => {
    m.update.mockRejectedValue(new ApiError(400, 'VALIDATION_ERROR', 'invalid', { fields: { 'milestones.0.due_date': 'must be from today' } }));
    show(view('draft', 'client'));
    fireEvent.click(btn('Lưu nháp'));
    expect(await screen.findByText('must be from today')).toBeTruthy();
  });

  it('an anonymous job warns that both sides will see each other’s name and address', () => {
    m.visibility = 'anonymous';
    show(view('draft', 'client'));
    expect(screen.getByText(/hai bên sẽ thấy tên và địa chỉ của nhau/)).toBeTruthy();
  });

  it('a sent contract tells the client that editing the terms sends it back to draft', () => {
    show(view('sent', 'client'));
    expect(screen.getByText(/về nháp/)).toBeTruthy();
    expect(btn('Lưu thay đổi')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Gửi cho freelancer' })).toBeNull();
  });

  it('the freelancer cannot edit the terms', () => {
    show(view('sent', 'freelancer'));
    expect(screen.queryByLabelText('Tiêu đề milestone 1')).toBeNull();
  });

  it('anchoring: pending until every event is anchored, then links the explorer', () => {
    const ev = (status: 'PENDING' | 'ANCHORED') => ({
      seq: 1, kind: 'contract.created', payload_hash: HASH, created_at: '', event_hash: HASH,
      anchor: { status, merkle_root: HASH, ...(status === 'ANCHORED' && { tx_hash: '0xabc', explorer_url: 'https://testnet.snowtrace.io/tx/0xabc' }) },
    });
    m.proof = { subject_type: 'contract', subject_id: 'k1', scheme: 's', events: [ev('ANCHORED'), { ...ev('PENDING'), seq: 2, anchor: null }] };
    show(view('sent', 'client'));
    expect(screen.getByText(/Chưa neo hết: 1\/2 sự kiện/)).toBeTruthy();
    cleanup();
    m.proof = { subject_type: 'contract', subject_id: 'k1', scheme: 's', events: [ev('ANCHORED')] };
    show(view('sent', 'client'));
    expect(screen.getByText(/Đã neo lên Avalanche Fuji/)).toBeTruthy();
    expect((screen.getByRole('link', { name: /0xabc/ }) as HTMLAnchorElement).href).toBe('https://testnet.snowtrace.io/tx/0xabc');
  });

  it('a sent contract has no task board tab; a signed one has, and it keeps the document tab', () => {
    show(view('sent', 'freelancer'));
    expect(screen.queryByRole('tab', { name: 'Bảng task' })).toBeNull();
    cleanup();
    show(view('signed', 'freelancer'));
    expect(screen.getByRole('tab', { name: 'Văn bản' })).toBeTruthy();
    expect(screen.queryByTestId('board-tab')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Bảng task' }));
    expect(screen.getByTestId('board-tab').textContent).toBe('freelancer');
    expect(screen.queryByText(/HỢP ĐỒNG DỊCH VỤ/)).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Văn bản' }));
    expect(screen.getByText(/HỢP ĐỒNG DỊCH VỤ/)).toBeTruthy();
  });

  it('a cancelled contract that was signed keeps its board tab; one cancelled before signing has none', () => {
    const cancelled = view('cancelled', 'client');
    show({ ...cancelled, contract: { ...cancelled.contract, signed_at: '2026-10-21T03:00:00Z' } });
    expect(screen.getByRole('tab', { name: 'Bảng task' })).toBeTruthy();
    cleanup();
    show(view('cancelled', 'client'));
    expect(screen.queryByRole('tab', { name: 'Bảng task' })).toBeNull();
  });

  it('opens on the task board when asked (?ctab=board) and reports tab changes', () => {
    m.view = view('signed', 'client');
    const onTabChange = vi.fn();
    render(<ContractDetail lang="VN" id="k1" onBack={vi.fn()} initialTab="board" onTabChange={onTabChange} />);
    expect(screen.getByTestId('board-tab').textContent).toBe('client');
    expect(screen.queryByRole('complementary', { name: 'Thông tin hợp đồng' })).toBeNull();
    expect(screen.getByText('Bản demo: Prova chưa thu, giữ hay chi tiền cho hợp đồng này.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xem văn bản hợp đồng' }));
    expect(onTabChange).toHaveBeenCalledWith('doc');
    expect(screen.getByRole('complementary', { name: 'Thông tin hợp đồng' })).toBeTruthy();
  });
});

// Đợt 3 part B (plan 2026-10-22-dot3-phan-b): terminating a signed contract, the reply, and what the
// client does next.
describe('ContractDetail termination', () => {
  beforeEach(() => {
    m.jobAccess = 'full';
    for (const f of [m.terminate, m.respond, m.reopen, m.open]) f.mockReset().mockResolvedValue({});
    m.jobStatus = 'closed';
    m.closeReason = 'hired';
    m.deadline = '';
    m.jobContracts = [{ id: 'k1', status: 'terminated' }];
  });
  afterEach(cleanup);

  const terminated = (myRole: ContractView['my_role'], over: Partial<NonNullable<ContractView['termination']>> = {}) => {
    const v = view('terminated', myRole, {
      termination: { by_role: 'client', reason_code: 'late', explanation: 'Trễ hai tuần chưa bắt đầu.', at: '2026-10-22T03:00:00Z', response: null, ...over },
    });
    return { ...v, contract: { ...v.contract, signed_at: '2026-10-21T03:00:00Z', terminated_by: 'client' as const, termination_reason: 'late' } };
  };
  const reasons = (dialog: HTMLElement) =>
    Array.from((within(dialog).getByLabelText('Lý do chấm dứt') as HTMLSelectElement).options).map((o) => o.value).filter(Boolean);

  it('shows the progress panel of a signed contract beside the task board, not under the document (Đợt 3 C7)', () => {
    const progress = { plans: [], updates: [], reminders: [], level: 0, start_min: D1, start_max: D1 };
    show(view('signed', 'freelancer', { progress }));
    expect(screen.queryByRole('region', { name: 'Tiến độ' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Bảng task' }));
    expect(screen.getByTestId('board-tab')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Tiến độ' })).toBeTruthy();
    expect(btn('Xác nhận kế hoạch bắt đầu')).toBeTruthy();
  });

  it('level 3: the client gets "Chấm dứt & tìm người khác" first, with late picked and its sample filled (Đợt 3 C4)', async () => {
    const progress = { plans: [], updates: [], reminders: [], level: 3, start_min: D1, start_max: D1 };
    show(view('signed', 'client', { progress }));
    expect(screen.queryByRole('button', { name: 'Chấm dứt hợp đồng' })).toBeNull();
    fireEvent.click(btn('Chấm dứt & tìm người khác'));
    const dialog = screen.getByRole('dialog');
    expect((within(dialog).getByLabelText('Lý do chấm dứt') as HTMLSelectElement).value).toBe('late');
    const sample = 'Freelancer chưa bắt đầu hoặc đã trễ hạn so với kế hoạch đã thoả thuận.';
    expect((within(dialog).getByLabelText('Giải thích') as HTMLTextAreaElement).value).toBe(sample);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận chấm dứt' }));
    await waitFor(() => expect(m.terminate).toHaveBeenCalledWith({ id: 'k1', reasonCode: 'late', explanation: sample }));
    cleanup();
    show(view('signed', 'freelancer', { progress }));
    expect(screen.queryByRole('button', { name: 'Chấm dứt & tìm người khác' })).toBeNull();
    expect(btn('Chấm dứt hợp đồng')).toBeTruthy();
  });

  it('lists only the reasons of the role, warns, and sends the reason code and explanation', async () => {
    show(view('signed', 'freelancer'));
    fireEvent.click(btn('Chấm dứt hợp đồng'));
    let dialog = screen.getByRole('dialog');
    expect(reasons(dialog)).toEqual(['personal', 'out_of_scope', 'unreachable', 'other']);
    expect(dialog.textContent).toContain('có hiệu lực ngay');
    expect(dialog.textContent).toContain('bảng task sẽ khoá');
    const confirm = within(dialog).getByRole('button', { name: 'Xác nhận chấm dứt' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Lý do chấm dứt'), { target: { value: 'personal' } });
    const text = within(dialog).getByLabelText('Giải thích') as HTMLTextAreaElement;
    expect(text.value).toBe('Vì lý do cá nhân, tôi không thể tiếp tục thực hiện hợp đồng này.');
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(m.terminate).toHaveBeenCalledWith({ id: 'k1', reasonCode: 'personal', explanation: 'Vì lý do cá nhân, tôi không thể tiếp tục thực hiện hợp đồng này.' }),
    );
    cleanup();
    show(view('signed', 'client'));
    fireEvent.click(btn('Chấm dứt hợp đồng'));
    dialog = screen.getByRole('dialog');
    expect(reasons(dialog)).toEqual(['personal', 'out_of_scope', 'unreachable', 'late', 'quality', 'other']);
  });

  it('a picked reason never overwrites what was typed', () => {
    show(view('signed', 'client'));
    fireEvent.click(btn('Chấm dứt hợp đồng'));
    const dialog = screen.getByRole('dialog');
    const text = within(dialog).getByLabelText('Giải thích') as HTMLTextAreaElement;
    fireEvent.change(text, { target: { value: 'Tôi tự viết' } });
    fireEvent.change(within(dialog).getByLabelText('Lý do chấm dứt'), { target: { value: 'late' } });
    expect(text.value).toBe('Tôi tự viết');
    fireEvent.change(text, { target: { value: '' } });
    fireEvent.change(within(dialog).getByLabelText('Lý do chấm dứt'), { target: { value: 'quality' } });
    expect(text.value).toBe('Sản phẩm bàn giao chưa đạt tiêu chí nghiệm thu đã thoả thuận.');
  });

  it('shows both parties who ended it, why and when; the other party replies once', async () => {
    show(terminated('freelancer'));
    const box = screen.getByRole('region', { name: 'Hợp đồng đã chấm dứt' });
    expect(box.textContent).toContain('Client đã chấm dứt hợp đồng');
    expect(box.textContent).toContain('Freelancer không bắt đầu hoặc trễ hạn');
    expect(box.textContent).toContain('Trễ hai tuần chưa bắt đầu.');
    const send = within(box).getByRole('button', { name: 'Gửi giải trình' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(within(box).getByLabelText('Giải trình của bạn'), { target: { value: '  Tôi đã gửi bản nháp ngày 20.  ' } });
    fireEvent.click(send);
    await waitFor(() => expect(m.respond).toHaveBeenCalledWith({ id: 'k1', text: 'Tôi đã gửi bản nháp ngày 20.' }));
    cleanup();
    // the party who terminated has no reply box; neither has anyone once there is a reply
    show(terminated('client'));
    expect(screen.queryByLabelText('Giải trình của bạn')).toBeNull();
    cleanup();
    show(terminated('freelancer', { response: { role: 'freelancer', text: 'Đã gửi bản nháp.', at: '2026-10-22T05:00:00Z' } }));
    expect(screen.queryByLabelText('Giải trình của bạn')).toBeNull();
    expect(screen.getByRole('region', { name: 'Hợp đồng đã chấm dứt' }).textContent).toContain('Đã gửi bản nháp.');
    expect(screen.queryByRole('button', { name: /Mở lại job/ })).toBeNull();
  });

  it('the client reopens the job with a deadline, then lands on its applicants or on AI Matching', async () => {
    m.deadline = addDays(vnToday(new Date()), 20);
    show(terminated('client'));
    fireEvent.click(btn('Mở lại job để tìm người mới'));
    let dialog = screen.getByRole('dialog');
    const date = within(dialog).getByLabelText('Hạn chót mới') as HTMLInputElement;
    expect(date.value).toBe(m.deadline);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mở lại job' }));
    await waitFor(() => expect(m.reopen).toHaveBeenCalledWith({ jobId: 'j1', deadline: m.deadline }));
    await waitFor(() => expect(m.open).toHaveBeenCalledWith({ role: 'client', tab: 'job-applicants', jobId: 'j1' }));
    cleanup();
    m.deadline = '2020-01-01'; // passed: the form starts from today + the duration
    show(terminated('client'));
    fireEvent.click(btn('Mời người thay thế'));
    dialog = screen.getByRole('dialog');
    expect((within(dialog).getByLabelText('Hạn chót mới') as HTMLInputElement).value).toBe(addDays(vnToday(new Date()), 14));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mở lại job' }));
    await waitFor(() => expect(m.open).toHaveBeenCalledWith({ role: 'client', tab: 'ai-matching', jobId: 'j1' }));
  });

  it('once the job is open again the buttons go straight to it, without a dialog', () => {
    m.jobStatus = 'open';
    m.closeReason = '';
    show(terminated('client'));
    fireEvent.click(btn('Xem ứng viên của job'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(m.open).toHaveBeenCalledWith({ role: 'client', tab: 'job-applicants', jobId: 'j1' });
    fireEvent.click(btn('Mời người thay thế'));
    expect(m.open).toHaveBeenCalledWith({ role: 'client', tab: 'ai-matching', jobId: 'j1' });
    expect(m.reopen).not.toHaveBeenCalled();
  });

  it('an older terminated contract of a job hired again offers no reopening (review fix)', () => {
    m.jobContracts = [{ id: 'k2', status: 'signed' }, { id: 'k1', status: 'terminated' }];
    show(terminated('client'));
    expect(screen.queryByRole('button', { name: 'Mở lại job để tìm người mới' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mời người thay thế' })).toBeNull();
  });

  it('a terminated contract keeps its task board tab', () => {
    show(terminated('freelancer'));
    expect(screen.getByRole('tab', { name: 'Bảng task' })).toBeTruthy();
  });

  // deliveries (docs/planning/delivery-milestone, Phase 3)
  const DELIVERIES = { auto_accept: false, milestones: [], pending_files: [] };
  const signedWith = (status: ContractView['contract']['status']) => {
    const v = view(status, 'client', { deliveries: DELIVERIES });
    return { ...v, contract: { ...v.contract, signed_at: '2026-10-21T03:00:00Z', closed_at: status === 'completed' ? '2026-11-09T03:00:00Z' : null } };
  };

  it('a signed contract has a deliveries tab; an unsigned one does not', () => {
    show(signedWith('signed'));
    fireEvent.click(screen.getByRole('tab', { name: 'Bàn giao' }));
    expect(screen.getByTestId('deliveries-tab')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Bàn giao' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại chi tiết hợp đồng' }));
    expect(screen.queryByTestId('deliveries-tab')).toBeNull();
    cleanup();
    show(view('sent', 'client'));
    expect(screen.queryByRole('tab', { name: 'Bàn giao' })).toBeNull();
  });

  it('a completed contract says so, keeps its board and deliveries, and offers no termination', () => {
    show(signedWith('completed'));
    expect(screen.getAllByText('Hoàn tất').length).toBeGreaterThan(0);
    expect(screen.getByRole('status').textContent).toMatch(/Hợp đồng đã hoàn tất/);
    expect(screen.getByRole('status').textContent).toMatch(/không chuyển tiền tự động/);
    expect(screen.getByRole('tab', { name: 'Bảng task' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Bàn giao' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Chấm dứt hợp đồng' })).toBeNull();
  });

  it('the editor offers a single delivery: with more milestones it asks before keeping milestone 1 (O1)', () => {
    show(view('draft', 'client'));
    const single = screen.getByRole('button', { name: 'Bàn giao một lần' });
    expect(single.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Theo milestone' }));
    expect(screen.getByLabelText('Tiêu đề milestone 2')).toBeTruthy();
    fireEvent.click(single);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Chỉ giữ milestone 1' }));
    expect(screen.queryByLabelText('Tiêu đề milestone 2')).toBeNull();
    expect((screen.getByLabelText('Tiêu đề milestone 1') as HTMLInputElement).value).toBe('Hoàn thiện');
  });
});
