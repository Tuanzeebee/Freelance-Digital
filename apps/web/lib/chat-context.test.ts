import { describe, expect, it, vi } from 'vitest';
import { api } from './api';
import { decodeContext, encodeContext, loadChatHistory, openConversationAbout, sameContext, sendChatMessage } from './chat';
import type { ChatContext } from './chat';
import { contextAmount, contextRoleLabel, contextStatus } from './chat-context';

vi.mock('./api', () => ({ api: vi.fn() }));
const id = '11111111-1111-1111-1111-111111111111';
const base: ChatContext = { kind: 'order', id, title: 'Logo', redacted: false, role: 'buyer', status: 'CLAIM_WINDOW', amount: '150000', currency: 'VND', last_used_at: null };

describe('chat contexts', () => {
  it('round-trips a context through the URL form and rejects anything else', () => {
    expect(decodeContext(encodeContext({ kind: 'job', id }))).toEqual({ kind: 'job', id });
    expect(decodeContext('wallet:' + id)).toBeNull();
    expect(decodeContext('job:not-a-uuid')).toBeNull();
    expect(decodeContext(undefined)).toBeNull();
    expect(sameContext(null, undefined)).toBe(true);
    expect(sameContext({ kind: 'job', id }, { kind: 'asset', id })).toBe(false);
  });
  it('sends the context with the message only when one is chosen', async () => {
    await sendChatMessage('c', 'hi', 'r1', { kind: 'asset', id });
    expect(api).toHaveBeenLastCalledWith('/chat/conversations/c/messages', { body: { body: 'hi', client_id: 'r1', context: { kind: 'asset', id } } });
    await sendChatMessage('c', 'hi', 'r2', null);
    expect(api).toHaveBeenLastCalledWith('/chat/conversations/c/messages', { body: { body: 'hi', client_id: 'r2' } });
  });
  it('opens a chat about a context without needing the other account id', async () => {
    await openConversationAbout({ kind: 'job', id });
    expect(api).toHaveBeenLastCalledWith('/chat/conversations', { body: { context: { kind: 'job', id } } });
    await openConversationAbout({ kind: 'job', id }, 'freelancer');
    expect(api).toHaveBeenLastCalledWith('/chat/conversations', { body: { context: { kind: 'job', id }, peer_id: 'freelancer' } });
  });
  it('filters history by context', async () => {
    await loadChatHistory('c', 9, { kind: 'order', id });
    expect(api).toHaveBeenLastCalledWith(`/chat/conversations/c/messages?before=9&context_kind=order&context_id=${id}`);
  });
  it('labels roles, statuses and money the way the rest of the app does', () => {
    expect(contextRoleLabel('VN', 'client')).toBe('Khách hàng (Client)');
    expect(contextStatus('EN', base).text).toBe('Paid · in escrow');
    expect(contextStatus('VN', { ...base, kind: 'job', status: 'withdrawn' }).text).toBe('Đã rút đề xuất');
    expect(contextAmount('VN', base)).toContain('150.000');
    expect(contextAmount('EN', { ...base, currency: 'AVAX_WEI', amount: '1500000000000000000' })).toBe('1.5 AVAX (demo)');
    expect(contextAmount('EN', { ...base, amount: null })).toBeNull();
  });
});
