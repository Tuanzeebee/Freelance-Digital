'use client';
import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export interface ChatUser { id: string; name: string; username?: string; online?: boolean | null; last_seen_at?: string | null }

export function chatPresenceLabel(user: ChatUser, lang: 'VN' | 'EN', now = Date.now()) {
  const vn = lang === 'VN';
  if (user.online === true) return vn ? 'Đang hoạt động' : 'Active now';
  if (user.online !== false) return vn ? 'Chưa xác định trạng thái' : 'Activity status unavailable';
  if (!user.last_seen_at) return vn ? 'Chưa có thông tin hoạt động' : 'No activity information';
  const at = Date.parse(user.last_seen_at);
  if (!Number.isFinite(at)) return vn ? 'Chưa có thông tin hoạt động' : 'No activity information';
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  if (minutes < 1) return vn ? 'Vừa hoạt động' : 'Active just now';
  if (minutes < 60) return vn ? `Hoạt động ${minutes} phút trước` : `Active ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return vn ? `Hoạt động ${hours} giờ trước` : `Active ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return vn ? `Hoạt động ${days} ngày trước` : `Active ${days}d ago`;
}
export interface Conversation {
  id: string; peer: ChatUser; last_message: string; unread: number; peer_read: number; updated_at: string;
}
export interface ChatMessage {
  id: string; conversation_id: string; sender_id: string; client_id: string;
  sequence: number; body: string; created_at: string;
}
export const chatKeys = {
  all: (account: string) => ['chat', account] as const,
  conversations: (account: string) => ['chat', account, 'conversations'] as const,
  messages: (account: string, id: string) => ['chat', account, 'messages', id] as const,
};
export function useConversations(account: string) {
  return useQuery({ queryKey: chatKeys.conversations(account), queryFn: () => api<Conversation[]>('/chat/conversations'), enabled: !!account, refetchInterval: 15000 });
}
export function useChatMessages(account: string, id: string) {
  const qc = useQueryClient();
  const key = chatKeys.messages(account, id);
  return useQuery({ queryKey: key, queryFn: async () => {
    const page = await loadChatHistory(id);
    return mergeChatMessages(qc.getQueryData<ChatMessage[]>(key) ?? [], page).reverse();
  }, enabled: !!account && !!id, refetchInterval: 10000 });
}
export function loadChatHistory(id: string, before = 0) {
  return api<ChatMessage[]>(`/chat/conversations/${id}/messages?before=${before}`);
}
export function searchChatUsers(query: string, signal?: AbortSignal) {
  return api<ChatUser[]>(`/chat/users?q=${encodeURIComponent(query.trim().replace(/^@/, ''))}`, { signal });
}
export function openConversation(peer: string) {
  return api<{ id: string }>('/chat/conversations', { body: { peer_id: peer } });
}
export function sendChatMessage(id: string, body: string, clientId: string) {
  return api<ChatMessage>(`/chat/conversations/${id}/messages`, { body: { body, client_id: clientId } });
}
export function readConversation(id: string, sequence: number) {
  return api(`/chat/conversations/${id}/read`, { body: { sequence } });
}
export function useRefreshChat(account: string) {
  const qc = useQueryClient();
  return useCallback(() => qc.invalidateQueries({ queryKey: chatKeys.all(account) }), [qc, account]);
}
export function mergeChatMessages(older: ChatMessage[], latest: ChatMessage[]) {
  return [...new Map([...older, ...latest].map(m => [m.id, m])).values()].sort((a, b) => a.sequence - b.sequence);
}
