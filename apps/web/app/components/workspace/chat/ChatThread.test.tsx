import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChatThread from './ChatThread';
import type { ChatContext, ChatMessage, Conversation } from '@/lib/chat';

const m = vi.hoisted(() => ({
  send: vi.fn().mockResolvedValue({ id: 'saved' }),
  archive: vi.fn().mockResolvedValue(undefined),
  typing: vi.fn().mockResolvedValue(undefined),
  refresh: vi.fn().mockResolvedValue(undefined),
  open: vi.fn(),
  upload: vi.fn().mockResolvedValue({ id: 'file-1' }),
  messages: [] as ChatMessage[],
  contexts: [] as ChatContext[],
}));
vi.mock('@/lib/api', () => ({ api: vi.fn().mockResolvedValue([]) }));
vi.mock('@/lib/nav', () => ({ requestOpen: m.open }));
vi.mock('@/lib/chat', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/chat')>(),
  useChatMessages: () => ({ data: m.messages, isPending: false, isError: false }),
  useChatContexts: () => ({ data: m.contexts, isPending: false, isSuccess: true }),
  useRefreshChat: () => m.refresh,
  sendChatMessage: m.send,
  archiveConversation: m.archive,
  sendTyping: m.typing,
  uploadChatAttachment: m.upload,
  readConversation: vi.fn().mockResolvedValue(undefined),
}));

const logoA: ChatContext = { kind: 'asset', id: '11111111-1111-1111-1111-111111111111', title: 'Logo A', redacted: false, role: 'buyer', status: 'LISTED', amount: '150000', currency: 'VND', last_used_at: null };
const logoB: ChatContext = { ...logoA, id: '22222222-2222-2222-2222-222222222222', title: 'Logo B' };
const ndaJob: ChatContext = { kind: 'job', id: '33333333-3333-3333-3333-333333333333', title: 'Public summary', redacted: true, role: 'freelancer', status: 'invited', amount: '9000000', currency: 'VND', last_used_at: null };
const conv: Conversation = { id: 'conv', peer: { id: 'seller', name: 'Seller One', online: true }, last_message: '', unread: 0, peer_read: 0, updated_at: '2026-11-04T08:00:00Z' };
const msg = (id: string, sequence: number, sender: string, body: string, context?: ChatMessage['context']): ChatMessage =>
  ({ id, sequence, sender_id: sender, body, context, conversation_id: 'conv', client_id: id, created_at: '2026-11-04T08:00:00Z' });

function renderThread(props: Partial<React.ComponentProps<typeof ChatThread>> = {}) {
  return render(<QueryClientProvider client={new QueryClient()}><ChatThread account="me" conversation={conv} lang="VN" {...props} /></QueryClientProvider>);
}
afterEach(() => { cleanup(); vi.clearAllMocks(); m.messages = []; m.contexts = []; });

describe('ChatThread contexts', () => {
  it('sends the message about the project picked in "Đổi dự án"', async () => {
    m.contexts = [logoA, logoB];
    renderThread();
    expect(screen.getByText('Trò chuyện chung (không gắn dự án)')).toBeTruthy();
    fireEvent.click(screen.getByText('Đổi dự án'));
    expect(screen.getByText('Chọn dự án cùng Seller One')).toBeTruthy();
    fireEvent.click(screen.getByRole('option', { name: /Logo B/ }));
    expect(screen.getByText('Vai trò: Người mua')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nội dung tin nhắn'), { target: { value: 'Còn hàng không?' } });
    fireEvent.click(screen.getByLabelText('Gửi tin nhắn'));
    await waitFor(() => expect(m.send).toHaveBeenCalled());
    expect(m.send.mock.calls[0][0]).toBe('conv');
    expect(m.send.mock.calls[0][1]).toBe('Còn hàng không?');
    expect(m.send.mock.calls[0][3]).toEqual({ kind: 'asset', id: logoB.id });
  });

  it('preselects the context a "Message seller" button asked for', () => {
    m.contexts = [logoA, logoB];
    renderThread({ initialContext: `asset:${logoA.id}` });
    expect(screen.getByRole('heading', { name: 'Logo A' })).toBeTruthy();
    expect((screen.getByLabelText('Nội dung tin nhắn') as HTMLInputElement).placeholder).toContain('Logo A');
  });

  it('drops a requested context the two do not share instead of sending it', async () => {
    m.contexts = [logoA];
    renderThread({ initialContext: `asset:${logoB.id}` });
    await waitFor(() => expect(screen.getByText('Trò chuyện chung (không gắn dự án)')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Nội dung tin nhắn'), { target: { value: 'hi' } });
    fireEvent.click(screen.getByLabelText('Gửi tin nhắn'));
    await waitFor(() => expect(m.send).toHaveBeenCalled());
    expect(m.send.mock.calls[0][3]).toBeNull();
  });

  it('marks each change of topic and shows a real preview card for it', () => {
    m.contexts = [logoA, logoB];
    m.messages = [
      msg('m3', 3, 'me', 'và cái này', { kind: 'asset', id: logoB.id }),
      msg('m2', 2, 'seller', 'Logo A còn', { kind: 'asset', id: logoA.id }),
      msg('m1', 1, 'me', 'Chào bạn'),
    ];
    renderThread();
    expect(screen.getByText('Đang trao đổi về Tài sản: “Logo A”')).toBeTruthy();
    expect(screen.getByText('Đang trao đổi về Tài sản: “Logo B”')).toBeTruthy();
    expect(screen.getAllByText('Xem chi tiết')).toHaveLength(2);
    fireEvent.click(screen.getAllByText('Xem chi tiết')[0]);
    expect(m.open).toHaveBeenCalledWith({ tab: 'asset-details', assetId: logoA.id });
  });

  it('shows only the public summary of an NDA job the freelancer has not signed', () => {
    m.contexts = [ndaJob];
    m.messages = [msg('m1', 1, 'seller', 'Mời bạn xem job', { kind: 'job', id: ndaJob.id })];
    renderThread();
    expect(screen.getAllByText('Public summary').length).toBeGreaterThan(0);
    expect(screen.getByText(/chỉ hiện tóm tắt công khai/)).toBeTruthy();
  });

  it('shows the typing dots only for this peer in this conversation', () => {
    renderThread();
    act(() => { window.dispatchEvent(new CustomEvent('prova:chat-event', { detail: { type: 'chat.typing', conversation_id: 'other', from: 'seller' } })); });
    expect(screen.queryByLabelText('Seller One đang nhập')).toBeNull();
    act(() => { window.dispatchEvent(new CustomEvent('prova:chat-event', { detail: { type: 'chat.typing', conversation_id: 'conv', from: 'seller' } })); });
    expect(screen.getByLabelText('Seller One đang nhập')).toBeTruthy();
  });

  it('tells the peer it is typing, at most once every few seconds', async () => {
    renderThread();
    const input = screen.getByLabelText('Nội dung tin nhắn');
    fireEvent.change(input, { target: { value: 'a' } });
    fireEvent.change(input, { target: { value: 'ab' } });
    await waitFor(() => expect(m.typing).toHaveBeenCalledTimes(1));
    expect(m.typing).toHaveBeenCalledWith('conv');
  });

  it('inserts an emoji from the palette into the message', () => {
    renderThread();
    fireEvent.click(screen.getByLabelText('Chèn biểu tượng cảm xúc'));
    fireEvent.click(screen.getByLabelText('👍'));
    expect((screen.getByLabelText('Nội dung tin nhắn') as HTMLInputElement).value).toBe('👍');
  });

  it('archives from the info panel, which lists the shared projects', async () => {
    m.contexts = [logoA];
    renderThread();
    fireEvent.click(screen.getByLabelText('Thông tin hội thoại'));
    expect(screen.getByText('Dự án chung (1)')).toBeTruthy();
    fireEvent.click(screen.getByText('Lưu trữ hội thoại'));
    await waitFor(() => expect(m.archive).toHaveBeenCalledWith('conv', true));
  });

  it('renders links as safe anchors and never message text as HTML', () => {
    m.messages = [msg('m1', 1, 'seller', '<b>x</b> https://example.com/a')];
    renderThread();
    const link = screen.getByRole('link', { name: 'https://example.com/a' });
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(screen.getByText(/<b>x<\/b>/)).toBeTruthy();
  });
});

describe('ChatThread attachments', () => {
  it('refuses a file type the server would reject, before uploading', () => {
    renderThread();
    fireEvent.change(screen.getByLabelText('Chọn tệp đính kèm'), { target: { files: [new File(['x'], 'setup.exe')] } });
    expect(screen.getByRole('alert').textContent).toContain('PNG/JPG/WebP');
    expect(m.upload).not.toHaveBeenCalled();
  });

  it('uploads the picked file and sends it with the caption and the chosen project', async () => {
    m.contexts = [logoA];
    renderThread({ initialContext: `asset:${logoA.id}` });
    const f = new File(['png'], 'mockup.png');
    fireEvent.change(screen.getByLabelText('Chọn tệp đính kèm'), { target: { files: [f] } });
    expect(screen.getByText('mockup.png')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nội dung tin nhắn'), { target: { value: 'Bản mới' } });
    fireEvent.click(screen.getByLabelText('Gửi tin nhắn'));
    await waitFor(() => expect(m.send).toHaveBeenCalled());
    expect(m.upload).toHaveBeenCalledWith('conv', f);
    expect(m.send.mock.calls[0].slice(1)).toEqual(['Bản mới', expect.any(String), { kind: 'asset', id: logoA.id }, 'file-1']);
    await waitFor(() => expect(screen.queryByText('mockup.png')).toBeNull());
  });

  it('sends a file without a caption, and does not upload it again on retry', async () => {
    m.send.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 'saved' });
    renderThread();
    fireEvent.change(screen.getByLabelText('Chọn tệp đính kèm'), { target: { files: [new File(['pdf'], 'brief.pdf')] } });
    fireEvent.click(screen.getByLabelText('Gửi tin nhắn'));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByLabelText('Gửi tin nhắn'));
    await waitFor(() => expect(m.send).toHaveBeenCalledTimes(2));
    expect(m.upload).toHaveBeenCalledTimes(1);
    expect(m.send.mock.calls[0][2]).toBe(m.send.mock.calls[1][2]);
  });

  it('says why a file was refused by the safety check', async () => {
    m.upload.mockRejectedValueOnce(Object.assign(new Error('bad'), { code: 'ATTACHMENT_REJECTED' }));
    renderThread();
    fireEvent.change(screen.getByLabelText('Chọn tệp đính kèm'), { target: { files: [new File(['x'], 'a.zip')] } });
    fireEvent.click(screen.getByLabelText('Gửi tin nhắn'));
    expect((await screen.findByRole('alert')).textContent).toContain('kiểm tra an toàn');
    expect(m.send).not.toHaveBeenCalled();
  });

  it('shows a received document as a download chip without a text bubble', () => {
    m.messages = [{ ...msg('m1', 1, 'seller', ''), attachment: { id: 'f1', conversation_id: 'conv', uploader_id: 'seller', file_name: 'hop-dong.pdf', size_bytes: 2048, mime: 'application/pdf' } }];
    renderThread();
    expect(screen.getByText('hop-dong.pdf')).toBeTruthy();
    expect(screen.getByLabelText('Tải hop-dong.pdf')).toBeTruthy();
  });
});
