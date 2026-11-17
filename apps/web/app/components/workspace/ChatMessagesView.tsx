"use client";
import React, { useEffect, useMemo, useState } from 'react';
import { MessageSquare, Search } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../../../lib/session';
import { api } from '../../../lib/api';
import { openConversation, searchChatUsers, useConversations, useRefreshChat } from '../../../lib/chat';
import type { Conversation } from '../../../lib/chat';
import { contextKindLabel } from '../../../lib/chat-context';
import ChatAvatar from './chat/ChatAvatar';
import ChatThread from './chat/ChatThread';
import { contextIcon } from './chat/ContextCard';

interface Props {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  conversationId?: string;
  onConversationChange?: (id: string) => void;
  /** "kind:id" of the asset/order/job/contract to talk about */
  chatContext?: string;
  onChatContextChange?: (encoded: string | undefined) => void;
}

export default function ChatMessagesView({ lang = 'VN', conversationId, onConversationChange, chatContext, onChatContextChange }: Props) {
  const session = useSession();
  if (!session) return <p>{lang === 'VN' ? 'Đăng nhập để sử dụng tin nhắn.' : 'Sign in to use messages.'}</p>;
  return <ChatInbox key={session.accountId} account={session.accountId} lang={lang} conversationId={conversationId}
    onConversationChange={onConversationChange} chatContext={chatContext} onChatContextChange={onChatContextChange} />;
}

function listTime(iso: string, lang: 'VN' | 'EN') {
  const vn = lang === 'VN';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 0) return d.toLocaleTimeString(vn ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' });
  if (days === 1) return vn ? 'Hôm qua' : 'Yesterday';
  if (days < 7) return vn ? `${days} ngày trước` : `${days} days ago`;
  if (days < 30) return vn ? `${Math.floor(days / 7)} tuần trước` : `${Math.floor(days / 7)} weeks ago`;
  return d.toLocaleDateString(vn ? 'vi-VN' : 'en-US');
}

function ChatInbox({ account, lang, conversationId, onConversationChange, chatContext, onChatContextChange }: Omit<Props, 'theme'> & { account: string }) {
  const vn = lang === 'VN';
  const [tab, setTab] = useState<'inbox' | 'archive'>('inbox');
  const conversations = useConversations(account, tab === 'archive');
  const refresh = useRefreshChat(account);
  const [selected, setSelected] = useState(conversationId ?? '');
  // the bell or a "Message …" button can ask for another conversation while this one is open
  const [seenRequested, setSeenRequested] = useState(conversationId);
  if (conversationId !== seenRequested) { setSeenRequested(conversationId); if (conversationId) setSelected(conversationId); }
  const selectConversation = (id: string) => { setSelected(id); onConversationChange?.(id); };
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setQuery(search.trim()), 300); return () => clearTimeout(timer); }, [search]);
  const users = useQuery({ queryKey: ['chat', account, 'users', query], queryFn: ({ signal }) => searchChatUsers(query, signal), enabled: query.length >= 2 });
  const listed = conversations.data?.find(c => c.id === selected);
  const requested = useQuery({ queryKey: ['chat', account, 'conversation', selected], queryFn: () => api<Conversation>(`/chat/conversations/${encodeURIComponent(selected)}`), enabled: !!selected && !listed, refetchInterval: 15000 });
  const active = listed ?? requested.data;

  // Typing filters the open list by name; people you have not talked to come from user search.
  const needle = search.trim().toLowerCase().replace(/^@/, '');
  const shown = useMemo(() => (conversations.data ?? []).filter(c => !needle || c.peer.name.toLowerCase().includes(needle) || (c.peer.username ?? '').toLowerCase().includes(needle)), [conversations.data, needle]);
  const known = new Set((conversations.data ?? []).map(c => c.peer.id));
  const others = (users.data ?? []).filter(u => !known.has(u.id));

  const start = async (peer: string) => {
    setOpening(true); setError('');
    try { const c = await openConversation(peer); setTab('inbox'); await refresh(); selectConversation(c.id); setSearch(''); }
    catch { setError(vn ? 'Không thể mở hội thoại. Vui lòng thử lại.' : 'Could not open conversation. Try again.'); }
    finally { setOpening(false); }
  };

  return <div className="space-y-6">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="text-left">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">{vn ? 'Tin nhắn' : 'Messages'}</h1>
        <p className="text-xs text-slate-500 mt-1">{vn ? 'Mỗi tin nhắn có thể gắn với tài sản, đơn mua, job hoặc hợp đồng hai bạn đang có chung.' : 'Each message can be about an asset, order, job or contract you share.'}</p>
      </div>
      <div role="tablist" className="flex items-center gap-2 bg-white dark:bg-[#121824] p-1 rounded-xl border border-slate-200 dark:border-slate-800 self-start sm:self-auto shadow-sm">
        {(['inbox', 'archive'] as const).map(k => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={tab === k ? 'px-3.5 py-1.5 rounded-lg text-xs font-extrabold bg-[#0052FF] text-white shadow-sm cursor-pointer' : 'px-3.5 py-1.5 rounded-lg text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer'}>
            {k === 'inbox' ? (vn ? 'Hộp thư' : 'Inbox') : (vn ? 'Lưu trữ' : 'Archive')}
          </button>
        ))}
      </div>
    </div>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {selected && !listed && requested.isError && <p role="alert" className="text-sm text-red-600">{vn ? 'Không thể mở cuộc trò chuyện này.' : 'Could not open this conversation.'}</p>}

    <div className="grid grid-cols-1 lg:grid-cols-3 rounded-3xl overflow-hidden bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 min-h-[600px] shadow-sm">
      <aside data-tour="chat-list" className="border-r border-slate-200 dark:border-slate-800 flex flex-col h-full bg-white dark:bg-[#121824]">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <div className="relative">
            <Search className="w-4.5 h-4.5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input aria-label={vn ? 'Tìm người dùng' : 'Find users'} value={search} onChange={e => setSearch(e.target.value)}
              placeholder={vn ? 'Tìm hội thoại, tên, @username, ví 0x…' : 'Search chats, name, @username, 0x wallet…'}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1C2534] text-xs font-bold outline-none text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#0052FF]/30" />
          </div>
        </div>
        <div className="flex-1 max-h-[600px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {conversations.isPending && <p className="p-4 text-xs text-slate-400">{vn ? 'Đang tải...' : 'Loading...'}</p>}
          {conversations.isError && <button type="button" onClick={() => conversations.refetch()} className="p-4 text-xs text-red-600">{vn ? 'Không tải được hội thoại. Thử lại' : 'Could not load conversations. Retry'}</button>}
          {conversations.data?.length === 0 && !needle && (
            <p className="p-4 text-xs text-slate-500">{tab === 'archive'
              ? (vn ? 'Chưa có hội thoại nào được lưu trữ.' : 'No archived conversations.')
              : (vn ? 'Chưa có hội thoại. Tìm tên người dùng để bắt đầu.' : 'No conversations. Search for someone to start.')}</p>
          )}
          {shown.map(c => {
            const isActive = selected === c.id;
            const KindIcon = c.last_context ? contextIcon[c.last_context.kind] : null;
            return (
              <button key={c.id} type="button" onClick={() => selectConversation(c.id)}
                className={`w-full p-4 flex items-start gap-3 cursor-pointer transition-colors text-left ${isActive ? 'bg-[#0052FF]/5 border-l-4 border-[#0052FF]' : 'hover:bg-slate-50/50 dark:hover:bg-[#161D2E]'}`}>
                <ChatAvatar id={c.peer.id} name={c.peer.name} url={c.peer.avatar_url} online={c.peer.online} onlineLabel={vn ? 'Đang hoạt động' : 'Active now'} />
                <span className="flex-1 min-w-0 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate font-sans">{c.peer.name}</span>
                    <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 shrink-0">{listTime(c.updated_at, lang)}</span>
                  </span>
                  <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate mt-1 leading-normal">{c.last_message === '📞' ? (vn ? '📞 Cuộc gọi' : '📞 Call') : c.last_message || (vn ? 'Bắt đầu trò chuyện' : 'Start chatting')}</span>
                  {c.last_context && KindIcon && (
                    <span className="mt-1 inline-flex items-center gap-1 text-[9px] font-bold text-[#0052FF] dark:text-blue-400">
                      <KindIcon className="w-2.5 h-2.5" /> {vn ? 'Về' : 'About'} {contextKindLabel(lang, c.last_context.kind).toLowerCase()}
                    </span>
                  )}
                </span>
                {c.unread > 0 && <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#0052FF] text-white shrink-0 mt-1 font-mono">{c.unread}</span>}
              </button>
            );
          })}
          {needle && shown.length === 0 && query.length < 2 && <p className="p-4 text-xs text-slate-500">{vn ? 'Không có hội thoại khớp.' : 'No matching conversations.'}</p>}
          {query.length >= 2 && (
            <div>
              <p className="px-4 pt-4 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{vn ? 'Người dùng khác' : 'Other people'}</p>
              {users.isFetching && <p className="px-4 py-2 text-xs text-slate-400">{vn ? 'Đang tìm...' : 'Searching...'}</p>}
              {users.isError && <button type="button" onClick={() => users.refetch()} className="px-4 py-2 text-xs text-red-600">{vn ? 'Tìm kiếm lỗi. Thử lại' : 'Search failed. Retry'}</button>}
              {users.isSuccess && others.length === 0 && <p className="px-4 py-2 text-xs text-slate-500">{vn ? 'Không tìm thấy người dùng.' : 'No users found.'}</p>}
              {others.map(user => (
                <button type="button" disabled={opening} key={user.id} onClick={() => start(user.id)} className="w-full p-4 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#161D2E] cursor-pointer">
                  <ChatAvatar id={user.id} name={user.name} url={user.avatar_url} />
                  <span className="min-w-0"><span className="block text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">{user.name}</span>{user.username && <span className="block text-[11px] text-slate-500">@{user.username}</span>}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>
      {active
        ? <ChatThread key={active.id} account={account} conversation={active} lang={lang}
            initialContext={active.id === conversationId ? chatContext : undefined} onContextChange={onChatContextChange} />
        : <div className="lg:col-span-2 flex flex-col items-center justify-center gap-3 p-12 text-slate-500"><MessageSquare className="w-10 h-10" /><p className="text-sm">{vn ? 'Chọn hội thoại để bắt đầu nhắn tin.' : 'Select a conversation to start messaging.'}</p></div>}
    </div>
  </div>;
}
