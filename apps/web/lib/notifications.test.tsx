import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { AppNotification } from './notifications';
import { notificationTarget, notificationText, useNotificationSocket, wsUrl } from './notifications';
import { formatVND } from './format';

const m = vi.hoisted(() => ({
  token: 'T' as string | null,
  session: { accountId: 'a1' } as { accountId: string } | null,
  refresh: vi.fn(),
}));

vi.mock('./api', () => ({
  api: vi.fn(),
  getAccessToken: () => m.token,
  refreshSession: () => m.refresh(),
}));

vi.mock('./session', () => ({ useSession: () => m.session }));

class FakeWS {
  static all: FakeWS[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e?: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  close = vi.fn();
  constructor(public url: string, public protocols: string[]) {
    FakeWS.all.push(this);
  }
}

const note = (kind: string, data: Record<string, string> = {}): AppNotification => ({
  id: 'n1', kind, data, created_at: '2026-10-19T00:00:00Z', read_at: null,
});

describe('notificationText', () => {
  const cases: [string, Record<string, string>, string, string][] = [
    ['job.proposal_submitted', { job_title: 'Logo' }, 'Có đề xuất mới cho job “Logo”', 'New proposal for “Logo”'],
    ['job.proposal_withdrawn', { job_title: 'Logo' }, 'Một freelancer đã rút đề xuất khỏi job “Logo”', 'A freelancer withdrew from “Logo”'],
    ['job.proposal_rejected', { job_title: 'Logo' }, 'Đề xuất của bạn cho job “Logo” không được chọn', 'Your proposal for “Logo” was not selected'],
    ['job.invitation_created', { job_title: 'Logo' }, 'Bạn được mời ứng tuyển job “Logo”', 'You were invited to apply to “Logo”'],
    [
      'job.nda_version_created',
      { job_id: 'J', job_title: 'Logo', version: '2' },
      'Client đã đổi NDA của job “Logo” (phiên bản 2). Đọc và ký lại để tiếp tục xem chi tiết.',
      'The client changed the NDA of “Logo” (version 2). Read and sign it again to keep seeing the details.',
    ],
    [
      'job.updated',
      { job_id: 'J', job_title: 'Logo', fields: 'budget_min_vnd,budget_max_vnd,description', important: '1' },
      'Client đã sửa job “Logo”: ngân sách, mô tả — hãy xác nhận lại đề xuất',
      'The client edited “Logo”: budget, description — please reconfirm your proposal',
    ],
    ['job.updated', { job_id: 'J', job_title: 'Logo', fields: 'title', important: '' }, 'Client đã sửa job “Logo”: tiêu đề', 'The client edited “Logo”: title'],
    ['job.closed', { job_title: 'Logo' }, 'Job “Logo” đã đóng, đề xuất của bạn không còn được xét', '“Logo” was closed; your proposal is no longer considered'],
    ['job.removed_by_moderation', { job_title: 'Logo', reason: 'spam' }, 'Job “Logo” đã bị kiểm duyệt gỡ: spam', '“Logo” was removed by moderation: spam'],
    ['job.contract_sent', { job_title: 'Logo', version: '2' }, 'Client đã gửi hợp đồng cho job “Logo” (phiên bản 2). Hãy đọc, điền thông tin và ký.', 'The client sent you a contract for “Logo” (version 2). Read it, fill in your details and sign.'],
    ['job.contract_changed', { job_title: 'Logo', version: '3' }, 'Hợp đồng của job “Logo” đã đổi (phiên bản 3). Chữ ký cũ không còn hiệu lực, hãy ký lại.', 'The contract for “Logo” changed (version 3). Earlier signatures no longer count; sign again.'],
    ['job.contract_party_signed', { job_title: 'Logo', version: '3' }, 'Bên kia đã ký hợp đồng của job “Logo” (phiên bản 3). Đến lượt bạn ký.', 'The other party signed the contract for “Logo” (version 3). Your turn to sign.'],
    ['job.contract_signed', { job_title: 'Logo', version: '3' }, 'Hợp đồng của job “Logo” đã được hai bên ký.', 'Both parties signed the contract for “Logo”.'],
    ['job.contract_declined', { job_title: 'Logo' }, 'Freelancer đã từ chối hợp đồng của job “Logo”.', 'The freelancer declined the contract for “Logo”.'],
    ['job.contract_cancelled', { job_title: 'Logo' }, 'Hợp đồng của job “Logo” đã bị huỷ.', 'The contract for “Logo” was cancelled.'],
    [
      'job.contract_terminated',
      { job_title: 'Logo' },
      'Bên kia đã chấm dứt hợp đồng của job “Logo”. Bạn có thể gửi giải trình.',
      'The other party terminated the contract for “Logo”. You may send a reply.',
    ],
    [
      'job.contract_termination_response',
      { job_title: 'Logo' },
      'Bên kia đã gửi giải trình về việc chấm dứt hợp đồng của job “Logo”.',
      'The other party replied to the termination of the contract for “Logo”.',
    ],
    ['job.reopened', { job_title: 'Logo', fields: '', important: '' }, 'Job “Logo” đã mở lại, đề xuất của bạn vẫn đang được xét.', '“Logo” is open again; your proposal is still being considered.'],
    [
      'job.reopened',
      { job_title: 'Logo', fields: 'deadline', important: '1' },
      'Job “Logo” đã mở lại với hạn chót mới — hãy xác nhận lại đề xuất',
      '“Logo” is open again with a new deadline — please reconfirm your proposal',
    ],
    ['asset.detection_completed', { verdict: 'clean' }, 'Đã có kết quả kiểm tra tài sản (clean)', 'Asset check finished (clean)'],
    ['asset.registry_confirmed', { error: '' }, 'Tài sản đã được ghi lên blockchain', 'Asset recorded on chain'],
    ['asset.registry_confirmed', { error: 'revert' }, 'Ghi tài sản lên blockchain thất bại: revert', 'Recording the asset on chain failed: revert'],
    ['billing.renewal_due', { plan: 'plus', period_end: '2026-12-14T08:00:00Z', amount_vnd: '130000' },
      `Gói Plus hết hạn ngày 14/12/2026. Gia hạn ${formatVND(130000)} để giữ quyền lợi.`,
      `Your Plus plan ends on 14/12/2026. Renew for ${formatVND(130000)} to keep it.`],
    ['billing.subscription.activated', { plan: 'pro', change: 'upgraded', period_end: '2026-12-14T08:00:00Z' },
      'Gói Pro đã kích hoạt, dùng tới 14/12/2026', 'Pro is active until 14/12/2026'],
    ['billing.subscription.activated', { plan: 'plus', change: 'renewed', period_end: '2027-01-13T08:00:00Z' },
      'Đã gia hạn gói Plus tới 13/01/2027', 'Plus renewed until 13/01/2027'],
    ['billing.subscription.expired', { plan: 'plus' },
      'Gói Plus đã hết hạn, tài khoản về gói Miễn phí. Dự án đang mở vẫn giữ nguyên.',
      'Your Plus plan ended; you are on Free now. Open projects stay as they are.'],
    ['billing.payment_mismatch', { invoice_id: 'i1', amount_vnd: '25000' },
      `Đã nhận ${formatVND(25000)} nhưng không khớp hoá đơn. Prova sẽ kiểm tra và xử lý.`,
      `We received ${formatVND(25000)} that does not match the invoice. Prova will review it.`],
  ];
  it.each(cases)('%s %j', (kind, data, vn, en) => {
    expect(notificationText(note(kind, data), 'VN')).toBe(vn);
    expect(notificationText(note(kind, data), 'EN')).toBe(en);
  });

  it('falls back for an unknown kind', () => {
    expect(notificationText(note('x.y'), 'VN')).toBe('Bạn có thông báo mới');
    expect(notificationText(note('x.y'), 'EN')).toBe('You have a new notification');
  });
});

describe('notificationTarget', () => {
  it('maps each kind to a role and tab', () => {
    expect(notificationTarget(note('job.proposal_submitted', { job_id: 'J' }))).toEqual({ role: 'client', tab: 'job-applicants', jobId: 'J' });
    expect(notificationTarget(note('job.proposal_withdrawn', { job_id: 'J' }))).toEqual({ role: 'client', tab: 'job-applicants', jobId: 'J' });
    // no job id (an old row): the list instead of a broken page
    expect(notificationTarget(note('job.proposal_submitted'))).toEqual({ role: 'client', tab: 'manage-jobs' });
    expect(notificationTarget(note('job.removed_by_moderation'))).toEqual({ role: 'client', tab: 'manage-jobs' });
    expect(notificationTarget(note('job.closed'))).toEqual({ role: 'freelancer', tab: 'job-list' });
    expect(notificationTarget(note('job.proposal_rejected', { job_id: 'J' }))).toEqual({ role: 'freelancer', tab: 'my-proposals' });
    expect(notificationTarget(note('job.invitation_created', { job_id: 'J' }))).toEqual({ role: 'freelancer', tab: 'invitations' });
    expect(notificationTarget(note('job.updated', { job_id: 'J' }))).toEqual({ role: 'freelancer', tab: 'my-proposals' });
    expect(notificationTarget(note('job.nda_version_created', { job_id: 'J', version: '2' }))).toEqual({ role: 'freelancer', tab: 'apply-job', jobId: 'J' });
    expect(notificationTarget(note('job.nda_version_created', { job_id: '' }))).toEqual({ role: 'freelancer', tab: 'job-list' });
    expect(notificationTarget(note('asset.detection_completed'))).toEqual({ tab: 'asset-unlist' });
    expect(notificationTarget(note('billing.subscription.expired', { plan: 'plus' }))).toEqual({ tab: 'billing' });
    expect(notificationTarget(note('asset.registry_confirmed'))).toEqual({ tab: 'asset-unlist' });
    expect(notificationTarget(note('job.contract_sent', { contract_id: 'C' }))).toEqual({ role: 'freelancer', tab: 'contracts', contractId: 'C' });
    expect(notificationTarget(note('job.contract_declined', { contract_id: 'C' }))).toEqual({ role: 'client', tab: 'contracts', contractId: 'C' });
    for (const k of ['job.contract_changed', 'job.contract_party_signed', 'job.contract_signed', 'job.contract_cancelled']) {
      expect(notificationTarget(note(k, { contract_id: 'C' }))).toEqual({ tab: 'contracts', contractId: 'C' });
    }
    expect(notificationTarget(note('job.contract_signed'))).toEqual({ tab: 'contracts' });
    for (const k of ['job.contract_terminated', 'job.contract_termination_response']) {
      expect(notificationTarget(note(k, { contract_id: 'C' }))).toEqual({ tab: 'contracts', contractId: 'C' });
    }
    expect(notificationTarget(note('job.reopened', { job_id: 'J' }))).toEqual({ role: 'freelancer', tab: 'my-proposals' });
    expect(notificationTarget(note('x.y'))).toBeNull();
  });
});

describe('wsUrl', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('uses NEXT_PUBLIC_WS_URL when set', () => {
    vi.stubEnv('NEXT_PUBLIC_WS_URL', 'ws://localhost:8080/api/v1/ws');
    expect(wsUrl()).toBe('ws://localhost:8080/api/v1/ws');
  });

  it('derives wss:// from an https page, ws:// from http', () => {
    vi.stubEnv('NEXT_PUBLIC_WS_URL', '');
    vi.stubGlobal('location', { protocol: 'https:', host: 'prova.vn' });
    expect(wsUrl()).toBe('wss://prova.vn/api/v1/ws');
    vi.stubGlobal('location', { protocol: 'http:', host: 'localhost:3000' });
    expect(wsUrl()).toBe('ws://localhost:3000/api/v1/ws');
    vi.unstubAllGlobals();
  });
});

describe('useNotificationSocket', () => {
  let qc: QueryClient;
  let invalidate: { mockClear(): void } & ReturnType<typeof vi.fn>;
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    vi.useFakeTimers();
    FakeWS.all = [];
    m.token = 'T';
    m.session = { accountId: 'a1' };
    m.refresh.mockReset();
    vi.stubGlobal('WebSocket', FakeWS);
    vi.stubEnv('NEXT_PUBLIC_WS_URL', 'ws://gw/api/v1/ws');
    qc = new QueryClient();
    invalidate = vi.spyOn(qc, 'invalidateQueries') as unknown as typeof invalidate;
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('opens with the prova.v1 + bearer subprotocols and invalidates on a message', () => {
    renderHook(() => useNotificationSocket(true), { wrapper });
    expect(FakeWS.all).toHaveLength(1);
    expect(FakeWS.all[0].url).toBe('ws://gw/api/v1/ws');
    expect(FakeWS.all[0].protocols).toEqual(['prova.v1', 'bearer.T']);
    FakeWS.all[0].onmessage?.();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['notifications'] });
  });

  it('chat.changed refreshes only the signed-in account chat', () => {
    renderHook(() => useNotificationSocket(true), { wrapper });
    invalidate.mockClear();
    FakeWS.all[0].onmessage?.({ data: JSON.stringify({ type: 'chat.changed', conversation_id: 'c7' }) });
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['chat', 'a1'] });
  });
  it('notification read changes refresh the bell across tabs', () => {
    renderHook(()=>useNotificationSocket(true),{wrapper});invalidate.mockClear();
    FakeWS.all[0].onmessage?.({data:JSON.stringify({type:'notifications.changed'})});
    expect(invalidate).toHaveBeenCalledWith({queryKey:['notifications']});
    expect(notificationTarget(note('chat.message',{conversation_id:'c1'}))).toEqual({tab:'messages',conversationId:'c1'});
    expect(notificationText(note('chat.message',{sender_name:'Minh'}),'VN')).toBe('Minh đã gửi tin nhắn cho bạn');
    expect(notificationText(note('chat.message',{sender_name:'Minh'}),'EN')).toBe('Minh sent you a message');
    const about = note('chat.message',{sender_name:'Minh',conversation_id:'c1',context_kind:'asset',context_id:'11111111-1111-1111-1111-111111111111',context_title:'Logo A'});
    expect(notificationText(about,'VN')).toBe('Minh nhắn tin về "Logo A"');
    expect(notificationText(about,'EN')).toBe('Minh messaged you about "Logo A"');
    expect(notificationTarget(about)).toEqual({tab:'messages',conversationId:'c1',chatContext:'asset:11111111-1111-1111-1111-111111111111'});
  });

  it('live chat events go to the chat screen and refetch nothing', () => {
    renderHook(() => useNotificationSocket(true), { wrapper });
    invalidate.mockClear();
    const seen: unknown[] = [];
    const listen = (e: Event) => seen.push((e as CustomEvent).detail);
    window.addEventListener('prova:chat-event', listen);
    FakeWS.all[0].onmessage?.({ data: JSON.stringify({ type: 'chat.typing', conversation_id: 'c1', from: 'peer' }) });
    window.removeEventListener('prova:chat-event', listen);
    expect(seen).toEqual([{ type: 'chat.typing', conversation_id: 'c1', from: 'peer' }]);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('board.changed reloads that board and leaves the bell alone', () => {
    renderHook(() => useNotificationSocket(true), { wrapper });
    invalidate.mockClear();
    FakeWS.all[0].onmessage?.({ data: JSON.stringify({ type: 'board.changed', contract_id: 'c7' }) });
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['boards', 'detail', 'c7'] });
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ['notifications'] });
  });

  it('a notification message still refreshes the bell, and so does one that is not JSON', () => {
    renderHook(() => useNotificationSocket(true), { wrapper });
    invalidate.mockClear();
    FakeWS.all[0].onmessage?.({ data: JSON.stringify({ type: 'notification', notification: { id: 'n1' } }) });
    FakeWS.all[0].onmessage?.({ data: 'not json' });
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenNthCalledWith(1, { queryKey: ['notifications'] });
    expect(invalidate).toHaveBeenNthCalledWith(2, { queryKey: ['notifications'] });
  });

  it('a board.changed without a contract id reloads every board', () => {
    renderHook(() => useNotificationSocket(true), { wrapper });
    invalidate.mockClear();
    FakeWS.all[0].onmessage?.({ data: JSON.stringify({ type: 'board.changed' }) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['boards'] });
  });

  it('after a reconnect the boards are reloaded too', async () => {
    m.refresh.mockResolvedValue(true);
    renderHook(() => useNotificationSocket(true), { wrapper });
    FakeWS.all[0].onopen?.();
    FakeWS.all[0].onclose?.({ code: 4001 });
    await vi.advanceTimersByTimeAsync(0);
    invalidate.mockClear();
    FakeWS.all[1].onopen?.();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['boards'] });
  });

  it('does not open a socket without a session or when disabled', () => {
    m.session = null;
    renderHook(() => useNotificationSocket(true), { wrapper });
    m.session = { accountId: 'a1' };
    renderHook(() => useNotificationSocket(false), { wrapper });
    expect(FakeWS.all).toHaveLength(0);
  });

  it('opens one socket with the new token once the session is restored after mount (page reload)', () => {
    m.session = null;
    m.token = null;
    const { rerender } = renderHook(() => useNotificationSocket(true), { wrapper });
    expect(FakeWS.all).toHaveLength(0);
    m.token = 'T2';
    m.session = { accountId: 'a1' };
    rerender();
    rerender();
    expect(FakeWS.all).toHaveLength(1);
    expect(FakeWS.all[0].protocols).toEqual(['prova.v1', 'bearer.T2']);
  });

  it('reconnects with the new account and closes the old socket when the account changes, and on logout', () => {
    const { rerender } = renderHook(() => useNotificationSocket(true), { wrapper });
    m.token = 'T3';
    m.session = { accountId: 'a2' };
    rerender();
    expect(FakeWS.all[0].close).toHaveBeenCalledWith(1000);
    expect(FakeWS.all).toHaveLength(2);
    expect(FakeWS.all[1].protocols).toEqual(['prova.v1', 'bearer.T3']);
    m.session = null;
    rerender();
    expect(FakeWS.all[1].close).toHaveBeenCalledWith(1000);
    expect(FakeWS.all).toHaveLength(2);
  });

  it('closes with 1000 on unmount and does not reconnect', () => {
    const { unmount } = renderHook(() => useNotificationSocket(true), { wrapper });
    unmount();
    expect(FakeWS.all[0].close).toHaveBeenCalledWith(1000);
    vi.advanceTimersByTime(60_000);
    expect(FakeWS.all).toHaveLength(1);
  });

  it('close 4001: refreshes then reconnects at once', async () => {
    m.refresh.mockResolvedValue(true);
    renderHook(() => useNotificationSocket(true), { wrapper });
    FakeWS.all[0].onclose?.({ code: 4001 });
    await vi.advanceTimersByTimeAsync(0);
    expect(m.refresh).toHaveBeenCalledTimes(1);
    expect(FakeWS.all).toHaveLength(2);
  });

  it('close 4001 twice in a row: one immediate reconnect, then the normal 1s backoff', async () => {
    m.refresh.mockResolvedValue(true);
    renderHook(() => useNotificationSocket(true), { wrapper });
    FakeWS.all[0].onclose?.({ code: 4001 });
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeWS.all).toHaveLength(2);
    FakeWS.all[1].onopen?.();
    FakeWS.all[1].onclose?.({ code: 4001 }); // no message arrived in between
    await vi.advanceTimersByTimeAsync(999);
    expect(FakeWS.all).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeWS.all).toHaveLength(3);
  });

  it('close 4001: the immediate reconnect re-syncs once open', async () => {
    m.refresh.mockResolvedValue(true);
    renderHook(() => useNotificationSocket(true), { wrapper });
    FakeWS.all[0].onopen?.();
    FakeWS.all[0].onclose?.({ code: 4001 });
    await vi.advanceTimersByTimeAsync(0);
    invalidate.mockClear();
    FakeWS.all[1].onopen?.(); // a push fanned out during the refresh was missed
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['notifications'] });
  });

  it('close 4001 after a message arrived: immediate reconnect again', async () => {
    m.refresh.mockResolvedValue(true);
    renderHook(() => useNotificationSocket(true), { wrapper });
    FakeWS.all[0].onclose?.({ code: 4001 });
    await vi.advanceTimersByTimeAsync(0);
    FakeWS.all[1].onmessage?.();
    FakeWS.all[1].onclose?.({ code: 4001 });
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeWS.all).toHaveLength(3);
  });

  it('close 4001: stops when the refresh fails', async () => {
    m.refresh.mockResolvedValue(false);
    renderHook(() => useNotificationSocket(true), { wrapper });
    FakeWS.all[0].onclose?.({ code: 4001 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWS.all).toHaveLength(1);
  });

  it('accepted then closed at once (1011 upstream down, 4008): 1s, 2s, 4s… up to 30s, never reset by the open', async () => {
    renderHook(() => useNotificationSocket(true), { wrapper });
    const waits = [1000, 2000, 4000, 8000, 16000, 30_000, 30_000];
    for (const [i, wait] of waits.entries()) {
      FakeWS.all[i].onopen?.();
      FakeWS.all[i].onclose?.({ code: i % 2 ? 4008 : 1011 });
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(FakeWS.all).toHaveLength(i + 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(FakeWS.all).toHaveLength(i + 2);
    }
  });

  it('close 1006: reconnects after 1s, then 2s, up to 30s, and resets once a socket stayed open 10s', async () => {
    renderHook(() => useNotificationSocket(true), { wrapper });
    FakeWS.all[0].onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(999);
    expect(FakeWS.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeWS.all).toHaveLength(2);

    FakeWS.all[1].onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(1999);
    expect(FakeWS.all).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeWS.all).toHaveLength(3);

    // a reconnect re-syncs what was missed while offline; 10s open resets the backoff
    invalidate.mockClear();
    FakeWS.all[2].onopen?.();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['notifications'] });
    await vi.advanceTimersByTimeAsync(10_000);
    FakeWS.all[2].onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeWS.all).toHaveLength(4);

    // never longer than 30s
    for (let i = 4; i < 12; i++) {
      FakeWS.all[i - 1].onclose?.({ code: 4008 });
      await vi.advanceTimersByTimeAsync(30_000);
      expect(FakeWS.all).toHaveLength(i + 1);
    }
  });
});
