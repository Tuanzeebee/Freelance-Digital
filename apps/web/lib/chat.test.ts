import { describe, expect, it, vi } from 'vitest';
import { chatPresenceLabel, mergeChatMessages, sendChatMessage, searchChatUsers } from './chat';
import type { ChatMessage } from './chat';
import { api } from './api';
vi.mock('./api', () => ({ api: vi.fn() }));
const message = (id: string, sequence: number): ChatMessage => ({ id, sequence, conversation_id: 'c', sender_id: 'a', client_id: id, body: id, created_at: '2026-10-24T00:00:00Z' });
describe('chat', () => {
 it('formats real presence and keeps unknown states distinct from offline', () => {
  const now = Date.parse('2026-10-25T10:00:00Z');
  const user = { id:'peer', name:'Peer' };
  expect(chatPresenceLabel({...user,online:true},'VN',now)).toBe('Đang hoạt động');
  expect(chatPresenceLabel(user,'EN',now)).toBe('Activity status unavailable');
  expect(chatPresenceLabel({...user,online:false},'EN',now)).toBe('No activity information');
  expect(chatPresenceLabel({...user,online:false,last_seen_at:'bad'},'EN',now)).toBe('No activity information');
  for (const [seconds,label] of [[20,'Active just now'],[300,'Active 5m ago'],[7200,'Active 2h ago'],[172800,'Active 2d ago']] as const) {
   expect(chatPresenceLabel({...user,online:false,last_seen_at:new Date(now-seconds*1000).toISOString()},'EN',now)).toBe(label);
  }
 });
 it('allows searching the username copied from a profile with its @ prefix', async () => {
  await searchChatUsers(' @wallet-user ');
  expect(api).toHaveBeenLastCalledWith('/chat/users?q=wallet-user', { signal: undefined });
 });
 it('merges overlapping history pages without duplicate messages', () => {
  expect(mergeChatMessages([message('a',1), message('b',2)], [message('b',2), message('c',3)]).map(m=>m.id)).toEqual(['a','b','c']);
 });
 it('preserves the client id so a retry cannot create another message', async () => {
  await sendChatMessage('c','hello','request-id');
  await sendChatMessage('c','hello','request-id');
  expect(api).toHaveBeenLastCalledWith('/chat/conversations/c/messages', { body: { body:'hello', client_id:'request-id' } });
 });
});
