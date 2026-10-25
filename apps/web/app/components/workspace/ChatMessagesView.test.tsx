import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChatMessagesView from './ChatMessagesView';

const m = vi.hoisted(() => ({ send: vi.fn(), detail:vi.fn(), refresh: vi.fn().mockResolvedValue(undefined), peer: { id:'peer',name:'Real User',online:false,last_seen_at:'2026-10-25T10:00:00Z' } }));
vi.mock('../../../lib/api',()=>({api:m.detail}));
vi.mock('../../../lib/session', () => ({ useSession: () => ({ accountId: 'self' }) }));
vi.mock('../../../lib/chat', async importOriginal => ({
  ...await importOriginal<typeof import('../../../lib/chat')>(),
  useConversations: () => ({ data: [{ id: 'thread', peer: m.peer, unread: 0, last_message: '', peer_read: 0 }] }),
  useChatMessages: () => ({ data: [] }),
  useRefreshChat: () => m.refresh,
  sendChatMessage: m.send,
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); m.peer.online=false; });
describe('ChatMessagesView API integration', () => {
 it('loads an older conversation directly when it is outside the inbox list', async () => {
  m.detail.mockResolvedValueOnce({id:'older-thread',peer:{id:'old-peer',name:'Older Friend'},unread:0,last_message:'',peer_read:0});
  render(<QueryClientProvider client={new QueryClient()}><ChatMessagesView lang="EN" conversationId="older-thread" /></QueryClientProvider>);
  expect(await screen.findByLabelText('Message')).toBeTruthy();
  expect(screen.getByText('Older Friend')).toBeTruthy();
  expect(m.detail).toHaveBeenCalledWith('/chat/conversations/older-thread');
 });
 it('opens the conversation requested by the notification bell immediately', () => {
  render(<QueryClientProvider client={new QueryClient()}><ChatMessagesView lang="EN" conversationId="thread" /></QueryClientProvider>);
  expect(screen.getByLabelText('Message')).toBeTruthy();
  expect(screen.queryByText('Select a conversation to start messaging.')).toBeNull();
 });
 it('advances last seen text even when polling returns unchanged data', () => {
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-25T10:01:00Z'));
  render(<QueryClientProvider client={new QueryClient()}><ChatMessagesView lang="EN" /></QueryClientProvider>);
  fireEvent.click(screen.getByText('Real User'));
  expect(screen.getByText('Active 1m ago')).toBeTruthy();
  act(()=>{vi.advanceTimersByTime(60000);});
  expect(screen.getByText('Active 2m ago')).toBeTruthy();
 });
 it('shows confirmed online status in the inbox and conversation header', () => {
  m.peer.online=true;
  render(<QueryClientProvider client={new QueryClient()}><ChatMessagesView lang="EN" /></QueryClientProvider>);
  expect(screen.getByLabelText('Active now')).toBeTruthy();
  fireEvent.click(screen.getByText('Real User'));
  expect(screen.getByText('Active now')).toBeTruthy();
 });
 it('keeps failed text and reuses the request id when the user retries', async () => {
  m.send.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 'saved' });
  render(<QueryClientProvider client={new QueryClient()}><ChatMessagesView lang="EN" /></QueryClientProvider>);
  fireEvent.click(screen.getByText('Real User'));
  const input = screen.getByLabelText('Message') as HTMLInputElement;
  fireEvent.change(input, { target: { value: 'hello' } });
  fireEvent.click(screen.getByLabelText('Send message'));
  await screen.findByRole('alert');
  expect(input.value).toBe('hello');
  fireEvent.click(screen.getByLabelText('Send message'));
  await waitFor(() => expect(input.value).toBe(''));
  expect(m.send.mock.calls[0]).toEqual(m.send.mock.calls[1]);
  expect(m.send.mock.calls[0].slice(0, 2)).toEqual(['thread', 'hello']);
  expect(screen.queryByText('Trần Quang Huy')).toBeNull();
 });
});
