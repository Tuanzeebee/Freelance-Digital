import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '../../../lib/api';
import InviteDialog from './InviteDialog';

const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: m.api }));

function renderDialog(ids = ['f1', 'f2', 'f3']) {
  const onClose = vi.fn();
  const onDone = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <InviteDialog lang="VN" jobId="j1" freelancerIds={ids} onClose={onClose} onDone={onDone} />
    </QueryClientProvider>,
  );
  return { onClose, onDone };
}
const box = () => screen.getByLabelText(/Lời nhắn/) as HTMLTextAreaElement;
const send = () => screen.getByRole('button', { name: 'Gửi lời mời' }) as HTMLButtonElement;

describe('InviteDialog', () => {
  beforeEach(() => {
    m.api.mockReset(); // braces: a function returned from beforeEach would run as its teardown
  });
  afterEach(cleanup);

  it('names how many are invited; a message over 500 characters cannot be sent', () => {
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Mời 3 người ứng tuyển' })).toBeTruthy();
    fireEvent.change(box(), { target: { value: 'a'.repeat(501) } });
    expect(screen.getByText('501/500')).toBeTruthy();
    expect(send().disabled).toBe(true);
    fireEvent.change(box(), { target: { value: 'a'.repeat(500) } });
    expect(send().disabled).toBe(false);
  });

  it('sends the ids and the trimmed message, then says who was invited and who was skipped', async () => {
    m.api.mockResolvedValue({ invited: [{ id: 'i1' }, { id: 'i2' }], skipped: [{ freelancer_id: 'f3', reason: 'already_applied' }] });
    const { onDone } = renderDialog();
    fireEvent.change(box(), { target: { value: '  Chào bạn  ' } });
    fireEvent.click(send());
    expect(await screen.findByText('Đã mời 2 người; 1 người đã được mời hoặc đã ứng tuyển trước đó')).toBeTruthy();
    expect(m.api).toHaveBeenCalledWith('/jobs/j1/invitations', { body: { freelancer_ids: ['f1', 'f2', 'f3'], message: 'Chào bạn' } });
    expect(onDone).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Gửi lời mời' })).toBeNull();
  });

  it('says apart who was skipped as the former contractor of the job (Đợt 3 B7)', async () => {
    m.api.mockResolvedValue({
      invited: [{ id: 'i1' }],
      skipped: [{ freelancer_id: 'f2', reason: 'already_invited' }, { freelancer_id: 'f3', reason: 'former_contractor' }],
    });
    renderDialog();
    fireEvent.click(send());
    expect(
      await screen.findByText('Đã mời 1 người; 1 người đã được mời hoặc đã ứng tuyển trước đó; 1 người từng bị chấm dứt hợp đồng ở job này nên không được mời lại'),
    ).toBeTruthy();
  });

  it('nothing skipped: only the invited count', async () => {
    m.api.mockResolvedValue({ invited: [{ id: 'i1' }], skipped: [] });
    renderDialog(['f1']);
    fireEvent.click(send());
    expect(await screen.findByText('Đã mời 1 người')).toBeTruthy();
  });

  it('INVITATION_LIMIT says what is left today and for the job', async () => {
    m.api.mockRejectedValue(new ApiError(429, 'INVITATION_LIMIT', 'limit', { daily_left: 1, total_left: 31 }));
    const { onDone } = renderDialog();
    fireEvent.click(send());
    expect(await screen.findByText('Hôm nay còn mời được 1 người; job này còn 31 lời mời')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('a message with contact details is refused with a readable reason', async () => {
    m.api.mockRejectedValue(new ApiError(400, 'VALIDATION_ERROR', 'invalid input', { fields: { message: 'contact details and links are not allowed' } }));
    renderDialog();
    fireEvent.change(box(), { target: { value: 'Gọi 0901234567' } });
    fireEvent.click(send());
    expect(await screen.findByText('Lời nhắn không được có số điện thoại, email hay link liên hệ.')).toBeTruthy();
  });

  it('Huỷ closes without sending', () => {
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(onClose).toHaveBeenCalled();
    expect(m.api).not.toHaveBeenCalled();
  });
});
