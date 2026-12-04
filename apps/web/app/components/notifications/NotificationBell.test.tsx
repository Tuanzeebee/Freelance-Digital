import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { AppNotification, NotificationPage } from '../../../lib/notifications';
import NotificationBell from './NotificationBell';

const m = vi.hoisted(() => ({ api: vi.fn() }));

vi.mock('../../../lib/api', () => ({
  api: m.api,
  getAccessToken: () => null, // no socket in these tests
  refreshSession: vi.fn(),
}));

vi.mock('../../../lib/session', () => ({ useSession: () => null })); // no session, so no socket

const item = (over: Partial<AppNotification> = {}): AppNotification => ({
  id: 'n1', kind: 'job.proposal_submitted', data: { job_title: 'Logo' },
  created_at: new Date(Date.now() - 5 * 60_000).toISOString(), read_at: null, ...over,
});
let page: NotificationPage;

function renderBell(props: Partial<React.ComponentProps<typeof NotificationBell>> = {}) {
  const opened = vi.fn();
  const listen = (e: Event) => opened((e as CustomEvent).detail);
  window.addEventListener('prova:open', listen);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NotificationBell lang="VN" enabled {...props} />
    </QueryClientProvider>,
  );
  return { opened, stop: () => window.removeEventListener('prova:open', listen) };
}

describe('NotificationBell', () => {
  beforeEach(() => {
    page = { items: [item()], unread_count: 1 };
    m.api.mockReset();
    m.api.mockImplementation(async (path: string) => (path.startsWith('/me/notifications?') ? page : { updated: 1 }));
  });
  afterEach(cleanup);

  it('shows the unread count, and 9+ above nine', async () => {
    page = { items: [item()], unread_count: 12 };
    renderBell();
    expect(await screen.findByText('9+')).toBeTruthy();
  });

  it('shows a new chat notification and opens its conversation without changing roles', async () => {
    page={items:[item({kind:'chat.message',data:{sender_name:'Minh',conversation_id:'conversation-1'}})],unread_count:1};
    const {opened,stop}=renderBell();
    expect(await screen.findByText('1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Notifications'}));
    fireEvent.click(await screen.findByText('Minh đã gửi tin nhắn cho bạn'));
    await waitFor(()=>expect(m.api).toHaveBeenCalledWith('/me/notifications/n1/read',{method:'POST'}));
    expect(opened).toHaveBeenCalledWith({tab:'messages',conversationId:'conversation-1'});stop();
  });

  it('does not call the API when disabled', () => {
    renderBell({ enabled: false });
    expect(m.api).not.toHaveBeenCalled();
  });

  it('shows the empty state', async () => {
    page = { items: [], unread_count: 0 };
    renderBell();
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(await screen.findByText('Chưa có thông báo')).toBeTruthy();
  });

  it('says so in English too', async () => {
    page = { items: [], unread_count: 0 };
    renderBell({ lang: 'EN' });
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(await screen.findByText('No notifications yet')).toBeTruthy();
  });

  it('click on an item: marks it read, asks the dashboard to open its screen, closes the dropdown', async () => {
    page = { items: [item({ data: { job_title: 'Logo', job_id: 'J' } })], unread_count: 1 };
    const { opened, stop } = renderBell();
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    fireEvent.click(await screen.findByText('Có đề xuất mới cho job “Logo”'));
    await waitFor(() => expect(m.api).toHaveBeenCalledWith('/me/notifications/n1/read', { method: 'POST' }));
    expect(opened).toHaveBeenCalledWith({ role: 'client', tab: 'job-applicants', jobId: 'J' });
    stop();
    await waitFor(() => expect(screen.queryByText('Có đề xuất mới cho job “Logo”')).toBeNull()); // after the exit animation
  });

  it('"Đã đọc tất cả" marks everything read', async () => {
    renderBell();
    await screen.findByText('1'); // unread loaded, so the button is enabled
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    fireEvent.click(screen.getByText('Đã đọc tất cả'));
    await waitFor(() => expect(m.api).toHaveBeenCalledWith('/me/notifications/read-all', { method: 'POST' }));
  });

  it('renders server strings as text, never as markup', async () => {
    page = { items: [item({ data: { job_title: '<img src=x onerror=alert(1)>' } })], unread_count: 1 };
    renderBell();
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(await screen.findByText('Có đề xuất mới cho job “<img src=x onerror=alert(1)>”')).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
  });
});
describe('NotificationBell keyboard', () => {
  beforeEach(() => {
    page = { items: [item()], unread_count: 1 };
    m.api.mockReset();
    m.api.mockImplementation(async (path: string) => (path.startsWith('/me/notifications?') ? page : { updated: 1 }));
  });
  afterEach(cleanup);

  it('TestNotificationBell_Escape_ClosesThePanel', async () => {
    renderBell();
    const bell = screen.getByRole('button', { name: 'Notifications' });
    fireEvent.click(bell);
    expect(bell.getAttribute('aria-expanded')).toBe('true');
    expect(await screen.findByText('Đã đọc tất cả')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Đã đọc tất cả')).toBeNull());
    expect(bell.getAttribute('aria-expanded')).toBe('false');
  });
});
