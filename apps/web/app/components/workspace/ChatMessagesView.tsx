"use client";
import React, { useEffect, useRef, useState } from 'react';
import { Search, Send, MessageSquare } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../../../lib/session';
import { api } from '../../../lib/api';
import { chatPresenceLabel, loadChatHistory, mergeChatMessages, openConversation, readConversation, searchChatUsers, sendChatMessage, useChatMessages, useConversations, useRefreshChat } from '../../../lib/chat';
import type { ChatMessage, Conversation } from '../../../lib/chat';

interface Props { lang: 'VN' | 'EN'; theme?: 'light' | 'dark'; conversationId?: string; onConversationChange?: (id: string) => void }
export default function ChatMessagesView({ lang = 'VN', conversationId, onConversationChange }: Props) {
  const session = useSession();
  if (!session) return <p>{lang === 'VN' ? 'Đăng nhập để sử dụng tin nhắn.' : 'Sign in to use messages.'}</p>;
  return <ChatInbox key={`${session.accountId}:${conversationId ?? ''}`} account={session.accountId} lang={lang} conversationId={conversationId} onConversationChange={onConversationChange} />;
}
function ChatInbox({ account, lang, conversationId, onConversationChange }: { account: string; lang: 'VN' | 'EN'; conversationId?: string; onConversationChange?: (id: string) => void }) {
  const vn = lang === 'VN';
  const conversations = useConversations(account);
  const refresh = useRefreshChat(account);
  const [selected, setSelected] = useState(conversationId ?? '');
  const selectConversation = (id: string) => { setSelected(id); onConversationChange?.(id); };
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setQuery(search.trim()), 300); return () => clearTimeout(timer); }, [search]);
  const users = useQuery({ queryKey: ['chat', account, 'users', query], queryFn: ({ signal }) => searchChatUsers(query, signal), enabled: query.length >= 2 });
  const listed = conversations.data?.find(c => c.id === selected);
  const requested = useQuery({queryKey:['chat',account,'conversation',selected],queryFn:()=>api<Conversation>(`/chat/conversations/${encodeURIComponent(selected)}`),enabled:!!selected&&!listed,refetchInterval:15000});
  const active = listed ?? requested.data;
  const start = async (peer: string) => {
    setOpening(true); setError('');
    try { const c = await openConversation(peer); await refresh(); selectConversation(c.id); setSearch(''); }
    catch { setError(vn ? 'Không thể mở hội thoại. Vui lòng thử lại.' : 'Could not open conversation. Try again.'); }
    finally { setOpening(false); }
  };
  return <div className="space-y-6">
    <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">{vn ? 'Tin nhắn' : 'Messages'}</h1>
    <p className="text-sm text-slate-500">{vn ? 'Tìm người khác theo tên, @username hoặc địa chỉ ví (0x…). Không bao gồm tài khoản của bạn.' : 'Find another user by name, @username or wallet address (0x…). Your own account is excluded.'}</p>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {selected && !listed && requested.isError && <p role="alert" className="text-red-600">{vn ? 'Không thể mở cuộc trò chuyện này.' : 'Could not open this conversation.'}</p>}
    <div className="grid grid-cols-1 lg:grid-cols-3 rounded-3xl overflow-hidden bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 min-h-[600px] shadow-sm">
      <aside className="border-r border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="p-4 relative border-b border-slate-200 dark:border-slate-800">
          <Search className="absolute left-7 top-7 w-4 h-4 text-slate-400" />
          <input aria-label={vn ? 'Tìm người dùng' : 'Find users'} value={search} onChange={e => setSearch(e.target.value)} placeholder={vn ? 'Tìm tên người dùng để nhắn tin...' : 'Find someone to message...'} className="w-full pl-10 pr-3 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-sm" />
        </div>
        <div className="max-h-[560px] overflow-y-auto">
          {query.length >= 2 ? <>
            {users.isFetching && <p className="p-4">{vn ? 'Đang tìm...' : 'Searching...'}</p>}
            {users.isError && <button onClick={() => users.refetch()} className="p-4 text-red-600">{vn ? 'Tìm kiếm lỗi. Thử lại' : 'Search failed. Retry'}</button>}
            {users.data?.length === 0 && <p className="p-4 text-slate-500">{vn ? 'Không tìm thấy người dùng.' : 'No users found.'}</p>}
            {users.data?.map(user => <button disabled={opening} key={user.id} onClick={() => start(user.id)} className="w-full p-4 text-left hover:bg-blue-50 dark:hover:bg-slate-800"><span className="block">{user.name}</span>{user.username && <span className="block text-xs text-slate-500">@{user.username}</span>}</button>)}
          </> : <>
            {conversations.isPending && <p className="p-4">{vn ? 'Đang tải...' : 'Loading...'}</p>}
            {conversations.isError && <button onClick={() => conversations.refetch()} className="p-4 text-red-600">{vn ? 'Không tải được hội thoại. Thử lại' : 'Could not load conversations. Retry'}</button>}
            {conversations.data?.length === 0 && <p className="p-4 text-sm text-slate-500">{vn ? 'Chưa có hội thoại. Tìm tên người dùng để bắt đầu.' : 'No conversations. Search for someone to start.'}</p>}
            {conversations.data?.map(c => <button key={c.id} onClick={() => selectConversation(c.id)} className={`w-full p-4 text-left border-b border-slate-100 dark:border-slate-800 flex gap-3 hover:bg-slate-50 dark:hover:bg-slate-800 ${selected === c.id ? 'bg-blue-50 dark:bg-blue-950 border-l-4 border-l-blue-600' : ''}`}>
              <span className="relative w-10 h-10 shrink-0 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold">{c.peer.name.slice(0, 1)}{c.peer.online === true && <span aria-label={vn ? 'Đang hoạt động' : 'Active now'} className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white" />}</span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold truncate">{c.peer.name}</span><span className="block truncate text-xs text-slate-500 mt-1">{c.last_message || (vn ? 'Bắt đầu trò chuyện' : 'Start chatting')}</span></span>
              {c.unread > 0 && <span className="rounded-full bg-blue-600 text-white text-xs px-2 py-1 self-start">{c.unread}</span>}
            </button>)}
          </>}
        </div>
      </aside>
      {active ? <ChatThread key={active.id} account={account} conversation={active} lang={lang} /> : <div className="lg:col-span-2 flex flex-col items-center justify-center gap-3 p-12 text-slate-500"><MessageSquare className="w-10 h-10" /><p>{vn ? 'Chọn hội thoại để bắt đầu nhắn tin.' : 'Select a conversation to start messaging.'}</p></div>}
    </div>
  </div>;
}
function ChatThread({ account, conversation: c, lang }: { account: string; conversation: Conversation; lang: 'VN' | 'EN' }) {
  const vn = lang === 'VN';
  const [presenceNow, setPresenceNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setPresenceNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const latest = useChatMessages(account, c.id);
  const refresh = useRefreshChat(account);
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(true);
  const [error, setError] = useState('');
  const pending = useRef<{ body: string; id: string } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const read = useRef(0);
  const messages = mergeChatMessages(older, latest.data ?? []);
  const newest = latest.data?.[0]?.sequence ?? 0;
  useEffect(() => { bottom.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); }, [newest]);
  useEffect(() => {
    const mark = () => {
      if (!newest || newest <= read.current || document.visibilityState !== 'visible' || !document.hasFocus()) return;
      read.current = newest;
      void readConversation(c.id, newest).then(() => refresh()).catch(() => { read.current = 0; });
    };
    mark(); window.addEventListener('focus', mark); document.addEventListener('visibilitychange', mark);
    return () => { window.removeEventListener('focus', mark); document.removeEventListener('visibilitychange', mark); };
  }, [newest, c.id, refresh]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); const body = input.trim(); if (!body || sending) return;
    if (pending.current?.body !== body) pending.current = { body, id: crypto.randomUUID() };
    setSending(true); setError('');
    try { await sendChatMessage(c.id, body, pending.current.id); pending.current = null; setInput(''); await refresh(); }
    catch { setError(vn ? 'Gửi thất bại. Nhấn Gửi để thử lại.' : 'Send failed. Press Send to retry.'); }
    finally { setSending(false); }
  };
  const more = async () => {
    if (!messages.length) return; setLoadingOlder(true); setError('');
    try { const page = await loadChatHistory(c.id, messages[0].sequence); setOlder(prev => mergeChatMessages(prev, page)); setHasOlder(page.length === 50); }
    catch { setError(vn ? 'Không tải được lịch sử.' : 'Could not load history.'); }
    finally { setLoadingOlder(false); }
  };
  return <section className="lg:col-span-2 flex flex-col min-w-0">
    <header className="p-4 border-b border-slate-200 dark:border-slate-800 font-bold">{c.peer.name}{c.peer.username && <span className="block text-xs text-slate-500 font-normal">@{c.peer.username}</span>}<span className={`block text-xs font-normal mt-1 ${c.peer.online === true ? 'text-emerald-600' : 'text-slate-500'}`}>{chatPresenceLabel(c.peer, lang, presenceNow)}</span></header>
    <div className="flex-1 p-6 space-y-4 overflow-y-auto h-[440px] max-h-[560px] bg-slate-50/40 dark:bg-[#10141F]" aria-live="polite">
      {latest.isPending && <p>{vn ? 'Đang tải tin nhắn...' : 'Loading messages...'}</p>}
      {latest.isError && <button onClick={() => latest.refetch()} className="text-red-600">{vn ? 'Tải tin nhắn lỗi. Thử lại' : 'Loading failed. Retry'}</button>}
      {hasOlder && (older.length > 0 || (latest.data?.length ?? 0) >= 50) && <button onClick={more} disabled={loadingOlder} className="text-blue-600 text-sm">{vn ? 'Tải tin nhắn cũ hơn' : 'Load older messages'}</button>}
      {!latest.isPending && messages.length === 0 && !latest.isError && <p className="text-slate-500">{vn ? 'Gửi lời chào đầu tiên.' : 'Send the first hello.'}</p>}
      {messages.map(m => { const mine = m.sender_id === account; return <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
        <div className={`max-w-[85%] rounded-2xl p-3 text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${mine ? 'bg-[#0052FF] text-white rounded-br-none' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-bl-none'}`}>{m.body}</div>
        <span className="text-[11px] text-slate-500 mt-1">{new Date(m.created_at).toLocaleString(vn ? 'vi-VN' : 'en-US')}{mine && (m.sequence <= c.peer_read ? (vn ? ' - Đã đọc' : ' - Read') : (vn ? ' - Đã gửi' : ' - Sent'))}</span>
      </div>; })}
      <div ref={bottom} />
    </div>
    {error && <p role="alert" className="px-4 text-sm text-red-600">{error}</p>}
    <form onSubmit={send} className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-2">
      <input aria-label={vn ? 'Nội dung tin nhắn' : 'Message'} value={input} onChange={e => setInput(e.target.value)} disabled={sending} maxLength={4000} placeholder={vn ? 'Nhập tin nhắn...' : 'Type a message...'} className="min-w-0 flex-1 py-3 px-4 rounded-xl bg-slate-50 dark:bg-slate-800 text-sm border border-slate-200 dark:border-slate-700" />
      <button aria-label={vn ? 'Gửi tin nhắn' : 'Send message'} type="submit" disabled={sending || !input.trim()} className="p-3 rounded-xl bg-[#0052FF] text-white disabled:opacity-40"><Send className="w-5 h-5" /></button>
    </form>
  </section>;
}
