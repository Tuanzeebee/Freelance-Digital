'use client';
import { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, fetchRaw } from './api';
import { sha256Hex } from './assets';

export interface ChatUser { id: string; name: string; username?: string; avatar_url?: string; online?: boolean | null; last_seen_at?: string | null }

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

/** What a message is about (ADR-034). */
export type ChatContextKind = 'asset' | 'order' | 'job' | 'contract';
export interface ChatContextRef { kind: ChatContextKind; id: string }
/** A shared asset/order/job/contract as the signed-in user may see it; role is their own role. */
export interface ChatContext extends ChatContextRef {
  title: string;
  /** title is the public NDA summary, not the confidential job title */
  redacted: boolean;
  role: 'client' | 'freelancer' | 'buyer' | 'seller';
  status: string;
  /** VND integer or AVAX wei, as a decimal string */
  amount: string | null;
  currency: 'VND' | 'AVAX_WEI';
  asset_id?: string;
  job_id?: string;
  last_used_at: string | null;
}
export interface Conversation {
  id: string; peer: ChatUser; last_message: string; last_context?: ChatContextRef | null;
  unread: number; peer_read: number; archived?: boolean; updated_at: string;
}
export interface ChatMessage {
  id: string; conversation_id: string; sender_id: string; client_id: string;
  sequence: number; body: string; context?: ChatContextRef | null; attachment?: ChatAttachment | null; call?: ChatCallRecord | null; created_at: string;
}
export const chatKeys = {
  all: (account: string) => ['chat', account] as const,
  conversations: (account: string, archived = false) => ['chat', account, 'conversations', archived ? 'archive' : 'inbox'] as const,
  messages: (account: string, id: string) => ['chat', account, 'messages', id] as const,
  contexts: (account: string, id: string) => ['chat', account, 'contexts', id] as const,
};
export function useConversations(account: string, archived = false) {
  return useQuery({ queryKey: chatKeys.conversations(account, archived), queryFn: () => api<Conversation[]>(`/chat/conversations${archived ? '?archived=true' : ''}`), enabled: !!account, refetchInterval: 15000 });
}
export function useChatContexts(account: string, id: string) {
  return useQuery({ queryKey: chatKeys.contexts(account, id), queryFn: () => api<ChatContext[]>(`/chat/conversations/${encodeURIComponent(id)}/contexts`), enabled: !!account && !!id, refetchInterval: 30000 });
}
export function useChatMessages(account: string, id: string) {
  const qc = useQueryClient();
  const key = chatKeys.messages(account, id);
  return useQuery({ queryKey: key, queryFn: async () => {
    const page = await loadChatHistory(id);
    return mergeChatMessages(qc.getQueryData<ChatMessage[]>(key) ?? [], page).reverse();
  }, enabled: !!account && !!id, refetchInterval: 10000 });
}
export function loadChatHistory(id: string, before = 0, filter?: ChatContextRef | null) {
  const q = new URLSearchParams({ before: String(before) });
  if (filter) { q.set('context_kind', filter.kind); q.set('context_id', filter.id); }
  return api<ChatMessage[]>(`/chat/conversations/${id}/messages?${q}`);
}
export function searchChatUsers(query: string, signal?: AbortSignal) {
  return api<ChatUser[]>(`/chat/users?q=${encodeURIComponent(query.trim().replace(/^@/, ''))}`, { signal });
}
export function openConversation(peer: string) {
  return api<{ id: string }>('/chat/conversations', { body: { peer_id: peer } });
}
/**
 * Opens the chat about one asset/order/job/contract. Without a peer the server finds the other
 * party (seller, counterpart, the job's client), so an anonymous client's id is never needed.
 */
export function openConversationAbout(context: ChatContextRef, peer?: string) {
  return api<{ id: string; context: ChatContext | null }>('/chat/conversations', { body: { context, ...(peer && { peer_id: peer }) } });
}
export function sendChatMessage(id: string, body: string, clientId: string, context?: ChatContextRef | null, attachmentId?: string) {
  return api<ChatMessage>(`/chat/conversations/${id}/messages`, { body: { body, client_id: clientId, ...(context && { context }), ...(attachmentId && { attachment_id: attachmentId }) } });
}
export function readConversation(id: string, sequence: number) {
  return api(`/chat/conversations/${id}/read`, { body: { sequence } });
}
export function archiveConversation(id: string, archived: boolean) {
  return api(`/chat/conversations/${id}/archive`, { body: { archived } });
}
export function sendTyping(id: string) {
  return api(`/chat/conversations/${id}/typing`, { method: 'POST' });
}
export function useRefreshChat(account: string) {
  const qc = useQueryClient();
  return useCallback(() => qc.invalidateQueries({ queryKey: chatKeys.all(account) }), [qc, account]);
}
export function mergeChatMessages(older: ChatMessage[], latest: ChatMessage[]) {
  return [...new Map([...older, ...latest].map(m => [m.id, m])).values()].sort((a, b) => a.sequence - b.sequence);
}
export function sameContext(a?: ChatContextRef | null, b?: ChatContextRef | null) {
  return (!a && !b) || (!!a && !!b && a.kind === b.kind && a.id === b.id);
}
/** "kind:id" ↔ ChatContextRef, for the URL and React keys. */
export function encodeContext(r?: ChatContextRef | null) { return r ? `${r.kind}:${r.id}` : ''; }
export function decodeContext(s?: string | null): ChatContextRef | null {
  const m = /^(asset|order|job|contract):([0-9a-f-]{36})$/i.exec(s ?? '');
  return m ? { kind: m[1] as ChatContextKind, id: m[2] } : null;
}

/** A live, never-stored chat event pushed over the notification socket (typing, calls). */
export interface ChatSocketEvent { type: string; conversation_id: string; from: string; data?: unknown }
const CHAT_EVENT = 'prova:chat-event';
/** Called by the socket for every chat.* event other than chat.changed. */
export function emitChatEvent(e: ChatSocketEvent) {
  window.dispatchEvent(new CustomEvent<ChatSocketEvent>(CHAT_EVENT, { detail: e }));
}
/** Calls the latest handler for every live chat event while mounted. */
export function useChatEvents(handler: (e: ChatSocketEvent) => void) {
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; });
  useEffect(() => {
    const listen = (e: Event) => ref.current((e as CustomEvent<ChatSocketEvent>).detail);
    window.addEventListener(CHAT_EVENT, listen);
    return () => window.removeEventListener(CHAT_EVENT, listen);
  }, []);
}

/** A file sent in chat (ADR-034). mime is what the server sniffed from the content. */
export interface ChatAttachment { id: string; conversation_id: string; uploader_id: string; file_name: string; size_bytes: number; mime: string; status?: string }
/** What the server accepts; the content is checked again server-side, this only saves a wasted upload. */
export const CHAT_ATTACHMENT_ACCEPT = '.png,.jpg,.jpeg,.webp,.pdf,.docx,.zip';
export const CHAT_ATTACHMENT_MAX_BYTES = 25 << 20;
export function chatAttachmentAllowed(file: File): 'ok' | 'type' | 'size' {
  if (!/\.(png|jpe?g|webp|pdf|docx|zip)$/i.test(file.name)) return 'type';
  if (file.size < 1 || file.size > CHAT_ATTACHMENT_MAX_BYTES) return 'size';
  return 'ok';
}
const SCAN_RETRY_MS = [2000, 4000, 8000];
const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/**
 * Declares the file, PUTs its bytes straight to storage (no auth, no cookies), then asks the server
 * to check and virus-scan it. "Scanner busy" (503) is retried after 2s, 4s and 8s.
 */
export async function uploadChatAttachment(conversationId: string, file: File, sleep: (ms: number) => Promise<void> = pause): Promise<ChatAttachment> {
  const sha256 = await sha256Hex(file, CHAT_ATTACHMENT_MAX_BYTES);
  if (!sha256) throw new Error('Cannot hash this file in the browser');
  const plan = await api<{ attachment: ChatAttachment; upload_url: string }>(`/chat/conversations/${conversationId}/attachments`, { body: { file_name: file.name, size: file.size, sha256 } });
  const put = await fetch(plan.upload_url, { method: 'PUT', body: file, credentials: 'omit' });
  if (!put.ok) throw new Error(`Upload failed (${put.status})`);
  for (let attempt = 0; ; attempt++) {
    try {
      return await api<ChatAttachment>(`/chat/conversations/${conversationId}/attachments/${plan.attachment.id}/complete`, { method: 'POST' });
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 503) || attempt >= SCAN_RETRY_MS.length) throw err;
      await sleep(SCAN_RETRY_MS[attempt]);
    }
  }
}
/** The file's bytes, fetched with the session (attachments are never public). */
export async function chatAttachmentBlob(conversationId: string, attachmentId: string): Promise<Blob> {
  return (await fetchRaw(`/chat/conversations/${conversationId}/attachments/${attachmentId}/content`)).blob();
}
export async function downloadChatAttachment(a: ChatAttachment): Promise<void> {
  const url = URL.createObjectURL(await chatAttachmentBlob(a.conversation_id, a.id));
  const link = document.createElement('a');
  link.href = url;
  link.download = a.file_name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
/** A finished voice/video call, shown as a message (ADR-034). */
export interface ChatCallRecord {
  id: string; conversation_id: string; caller_id: string; callee_id: string;
  media: 'audio' | 'video'; status: 'ringing' | 'active' | 'ended' | 'missed' | 'declined';
  created_at: string; duration_seconds: number;
}
