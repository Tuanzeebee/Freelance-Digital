import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { ContractView } from '../../../lib/contracts';
import type { Delivery, DeliveryFile, MilestoneDelivery } from '../../../lib/deliveries';
import DeliveriesTab from './DeliveriesTab';

// Deliveries tab (docs/planning/delivery-milestone, Phase 3).

const m = vi.hoisted(() => ({ deliver: vi.fn(), accept: vi.fn(), revision: vi.fn(), remove: vi.fn(), upload: vi.fn(), download: vi.fn() }));
vi.mock('../../../lib/deliveries', async (orig) => ({
  ...(await orig<typeof import('../../../lib/deliveries')>()),
  useDeliveryMutations: () => ({
    deliver: { mutateAsync: m.deliver, isPending: false },
    accept: { mutateAsync: m.accept, isPending: false },
    requestRevision: { mutateAsync: m.revision, isPending: false },
    removeFile: { mutate: m.remove, isPending: false },
  }),
  uploadDeliveryFile: m.upload,
  downloadDeliveryFile: m.download,
}));

const file = (id: string, over: Partial<DeliveryFile> = {}): DeliveryFile =>
  ({ id, job_id: 'j1', filename: `${id}.pdf`, size_bytes: 2048, mime_type: 'application/pdf', scan_status: 'clean', reject_reason: '', scanned_at: null, created_at: '', milestone_seq: 1, ...over }) as DeliveryFile;

const delivery = (over: Partial<Delivery> = {}): Delivery => ({
  id: 'd1', version: 1, note: 'Bản thiết kế trang chủ', links: ['https://www.figma.com/file/abc'], at: '2026-11-02T08:00:00Z',
  manifest_hash: 'cd'.repeat(32), files: [file('f9', { delivery_id: 'd1' })], review: null, ...over,
});

const milestone = (over: Partial<MilestoneDelivery> = {}): MilestoneDelivery => ({
  seq: 1, title: 'Phác thảo', state: 'open', revisions_used: 0, max_revisions: 1, review_due_at: null, review_open: false, review_overdue: false,
  late: false, contract_ended: false, deliveries: [], ...over,
});

function view(role: ContractView['my_role'], ms: MilestoneDelivery[], pending: DeliveryFile[] = [], status: ContractView['contract']['status'] = 'signed'): ContractView {
  return {
    contract: { id: 'k1', job_id: 'j1', status } as ContractView['contract'],
    my_role: role,
    deliveries: { auto_accept: false, milestones: ms, pending_files: pending },
  } as ContractView;
}

const show = (v: ContractView) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DeliveriesTab lang="VN" v={v} />
    </QueryClientProvider>,
  );
const btn = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const inReview = (over: Partial<MilestoneDelivery> = {}) =>
  milestone({ state: 'in_review', review_due_at: '2026-11-05T17:00:00Z', review_open: true, deliveries: [delivery()], ...over });

describe('DeliveriesTab', () => {
  beforeEach(() => Object.values(m).forEach((f) => f.mockReset().mockResolvedValue({})));
  afterEach(cleanup);

  it('before signing there is nothing to deliver', () => {
    show({ ...view('client', []), deliveries: null });
    expect(screen.getByText('Bàn giao bắt đầu sau khi hai bên ký hợp đồng.')).toBeTruthy();
  });

  it('says contract-v1 has no auto-acceptance and acceptance moves no money', () => {
    show(view('client', [milestone()]));
    expect(screen.getByText(/không có điều khoản tự nghiệm thu/)).toBeTruthy();
    expect(screen.getByText(/Nghiệm thu không chuyển tiền/)).toBeTruthy();
  });

  it('the freelancer cannot deliver while a file is still checked, then sends the ready files with the note', async () => {
    const { rerender } = show(view('freelancer', [milestone()], [file('f1'), file('f2', { scan_status: 'pending' })]));
    expect(screen.getByText('Đang quét')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Mô tả công việc đã làm/), { target: { value: 'Xong phác thảo' } });
    expect(btn('Nộp lần 1').disabled).toBe(true);
    expect(screen.getByText(/Còn file đang quét/)).toBeTruthy();
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <DeliveriesTab lang="VN" v={view('freelancer', [milestone()], [file('f1'), file('f2', { scan_status: 'rejected' })])} />
      </QueryClientProvider>,
    );
    expect(screen.getByText('Bị từ chối')).toBeTruthy();
    fireEvent.click(btn('Nộp lần 1'));
    await waitFor(() => expect(m.deliver).toHaveBeenCalledWith({ seq: 1, note: 'Xong phác thảo', links: [], fileIds: ['f1'] }));
  });

  it('an image under review blocks delivery (D4); a pending file can be removed', () => {
    show(view('freelancer', [milestone()], [file('img', { filename: 'shot.png', moderation: 'pending' })]));
    expect(screen.getByText('Đang kiểm duyệt ảnh')).toBeTruthy();
    fireEvent.click(btn('Xoá shot.png'));
    expect(m.remove).toHaveBeenCalledWith({ seq: 1, fileId: 'img' });
  });

  it('a .zip is refused before upload (D22); a PDF is uploaded to its milestone', async () => {
    show(view('freelancer', [milestone({ seq: 2, title: 'Bàn giao' })]));
    const input = screen.getByLabelText('Tải file lên') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'src.zip')] } });
    expect(await screen.findByText(/Không nhận file .zip/)).toBeTruthy();
    expect(m.upload).not.toHaveBeenCalled();
    const pdf = new File(['%PDF'], 'spec.pdf');
    fireEvent.change(input, { target: { files: [pdf] } });
    await waitFor(() => expect(m.upload).toHaveBeenCalledWith('k1', 2, pdf, expect.any(Function)));
  });

  it('a link must be https', async () => {
    show(view('freelancer', [milestone()]));
    fireEvent.click(btn('Thêm link'));
    fireEvent.change(screen.getByLabelText('Link 1'), { target: { value: 'http://a.com' } });
    fireEvent.change(screen.getByLabelText(/Mô tả công việc đã làm/), { target: { value: 'Xong' } });
    expect(btn('Nộp lần 1').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Link 1'), { target: { value: 'https://github.com/a/b/commit/1a2b' } });
    fireEvent.click(btn('Nộp lần 1'));
    await waitFor(() => expect(m.deliver).toHaveBeenCalledWith({ seq: 1, note: 'Xong', links: ['https://github.com/a/b/commit/1a2b'], fileIds: [] }));
  });

  it('the client accepts the newest version after a confirmation that it cannot be undone', async () => {
    show(view('client', [inReview()]));
    expect(screen.getByText('Bản thiết kế trang chủ')).toBeTruthy();
    expect(screen.getByText('www.figma.com')).toBeTruthy();
    fireEvent.click(btn('Nghiệm thu lần 1'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/không hoàn tác được/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận nghiệm thu' }));
    await waitFor(() => expect(m.accept).toHaveBeenCalledWith('d1'));
  });

  it('a revision needs a reason; with none left only acceptance remains', async () => {
    const { unmount } = show(view('client', [inReview()]));
    fireEvent.click(btn('Yêu cầu sửa (còn 1 lần)'));
    const dialog = screen.getByRole('dialog');
    const send = within(dialog).getByRole('button', { name: 'Gửi yêu cầu sửa' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Cần sửa gì'), { target: { value: 'Đổi màu nút' } });
    fireEvent.click(send);
    await waitFor(() => expect(m.revision).toHaveBeenCalledWith({ deliveryId: 'd1', reason: 'Đổi màu nút' }));
    unmount();
    show(view('client', [inReview({ revisions_used: 1 })]));
    expect(btn('Hết lượt sửa').disabled).toBe(true);
  });

  it('contract-v1 past the review period: "Review overdue" and the client can still decide (X1-A)', () => {
    show(view('client', [inReview({ review_overdue: true })]));
    expect(screen.getByText('Quá hạn nghiệm thu')).toBeTruthy();
    expect(btn('Nghiệm thu lần 1').disabled).toBe(false);
  });

  it('nobody acts on an ended contract; its evidence stays readable', () => {
    show(view('client', [inReview({ contract_ended: true, review_open: false })], [], 'terminated'));
    expect(screen.getByText('Chấm dứt khi đang chờ nghiệm thu.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Nghiệm thu lần/ })).toBeNull();
    expect(btn('Tải f9.pdf')).toBeTruthy();
  });

  it('a moderator gives a reason before downloading (D6b)', async () => {
    show(view('moderator', [inReview()]));
    fireEvent.click(btn('Tải f9.pdf'));
    const dialog = screen.getByRole('dialog');
    const go = within(dialog).getByRole('button', { name: 'Tải xuống' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Lý do'), { target: { value: 'other' } });
    expect(go.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Mô tả (bắt buộc)'), { target: { value: 'Yêu cầu của bộ phận pháp chế' } });
    fireEvent.click(go);
    await waitFor(() =>
      expect(m.download).toHaveBeenCalledWith('k1', 1, expect.objectContaining({ id: 'f9' }), { code: 'other', text: 'Yêu cầu của bộ phận pháp chế' }),
    );
  });

  it('a party downloads without a reason; the decision and its reason show', async () => {
    show(view('freelancer', [milestone({ state: 'revision_requested', revisions_used: 1, deliveries: [delivery({ review: { decision: 'revision_requested', reason: 'Đổi font', at: '2026-11-03T01:00:00Z' } })] })]));
    expect(screen.getByText('Đổi font')).toBeTruthy();
    expect(btn('Nộp lần 2')).toBeTruthy();
    fireEvent.click(btn('Tải f9.pdf'));
    await waitFor(() => expect(m.download).toHaveBeenCalledWith('k1', 1, expect.objectContaining({ id: 'f9' }), undefined));
  });

  // Phase 6 (D13): after retention the file stays listed with its size and the delivery hash, without a download
  it('an expired file shows its name and size, no download button, and the hash stays', () => {
    show(view('client', [milestone({ state: 'accepted', deliveries: [delivery({ files: [file('f9', { delivery_id: 'd1', expired: true })] })] })], [], 'completed'));
    expect(screen.getByText('f9.pdf')).toBeTruthy();
    expect(screen.getByText('Đã hết hạn lưu trữ, mã băm vẫn còn')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tải f9.pdf' })).toBeNull();
    expect(screen.getByText('Mã băm lần nộp')).toBeTruthy();
  });
});
