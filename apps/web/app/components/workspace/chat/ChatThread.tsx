"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Info, Paperclip, Phone, Send, Smile, Video, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import {
  CHAT_ATTACHMENT_ACCEPT, archiveConversation, chatAttachmentAllowed, chatKeys, chatPresenceLabel, decodeContext, encodeContext, loadChatHistory, mergeChatMessages,
  readConversation, sameContext, sendChatMessage, sendTyping, uploadChatAttachment, useChatContexts, useChatEvents, useChatMessages, useRefreshChat,
} from '@/lib/chat';
import type { ChatContext, ChatContextRef, ChatMessage, Conversation } from '@/lib/chat';
import { contextKindLabel, contextTitle } from '@/lib/chat-context';
import { formatBytes } from '@/lib/format';
import AttachmentView from './AttachmentView';
import CallMessage from './CallMessage';
import { callsSupported, startCall, useCall } from '@/lib/call';
import ChatAvatar from './ChatAvatar';
import ChatInfoPanel from './ChatInfoPanel';
import ContextCard from './ContextCard';
import EmojiPicker from './EmojiPicker';
import LinkedProjectBar from './LinkedProjectBar';
import { MessageText, linkedContext } from './MessageText';

const TYPING_SEND_MS = 3000;
const TYPING_SHOW_MS = 4000;

export interface ChatThreadProps {
  account: string;
  conversation: Conversation;
  lang: 'VN' | 'EN';
  /** "kind:id" to preselect (from a "Message seller" button, the bell or the URL) */
  initialContext?: string;
  onContextChange?: (encoded: string | undefined) => void;
}

function messageTime(iso: string, lang: 'VN' | 'EN') {
  const d = new Date(iso);
  const locale = lang === 'VN' ? 'vi-VN' : 'en-US';
  const time = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString(locale)} ${time}`;
}

export default function ChatThread({ account, conversation: c, lang, initialContext, onContextChange }: ChatThreadProps) {
  const vn = lang === 'VN';
  const [presenceNow, setPresenceNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setPresenceNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const latest = useChatMessages(account, c.id);
  const contextsQ = useChatContexts(account, c.id);
  const contexts = useMemo(() => contextsQ.data ?? [], [contextsQ.data]);
  const byRef = useMemo(() => new Map(contexts.map(x => [encodeContext(x), x])), [contexts]);
  const refresh = useRefreshChat(account);

  // What the next message is about: the requested context, else what the conversation last was about.
  const [selectedRef, setSelectedRef] = useState<ChatContextRef | null>(() => decodeContext(initialContext) ?? c.last_context ?? null);
  // A new request from outside (another "Message …" click, the bell) wins over the current choice.
  const [seenInitial, setSeenInitial] = useState(initialContext);
  if (initialContext !== seenInitial) {
    setSeenInitial(initialContext);
    const wanted = decodeContext(initialContext);
    if (wanted) setSelectedRef(wanted);
  }
  // A context the two no longer share (or never did) is not offered and cannot be sent with.
  const selected = selectedRef ? byRef.get(encodeContext(selectedRef)) ?? null : null;
  const [filterOnly, setFilterOnly] = useState(false);
  const filterRef = filterOnly && selected ? { kind: selected.kind, id: selected.id } : null;
  const choose = (r: ChatContextRef | null) => {
    setSelectedRef(r);
    if (!r) setFilterOnly(false);
    onContextChange?.(r ? encodeContext(r) : undefined);
  };

  const filtered = useQuery({
    queryKey: [...chatKeys.messages(account, c.id), 'context', encodeContext(filterRef)],
    queryFn: async () => (await loadChatHistory(c.id, 0, filterRef)).reverse(),
    enabled: !!filterRef,
    refetchInterval: 10000,
  });
  // Older pages belong to one view (all messages, or one context); switching view starts over.
  const viewKey = encodeContext(filterRef);
  const [olderPages, setOlderPages] = useState<{ key: string; list: ChatMessage[]; more: boolean }>({ key: viewKey, list: [], more: true });
  const older = olderPages.key === viewKey ? olderPages.list : [];
  const hasOlder = olderPages.key === viewKey ? olderPages.more : true;
  const page = (filterRef ? filtered.data : latest.data) ?? [];
  const pending = filterRef ? filtered.isPending : latest.isPending;
  const failed = filterRef ? filtered.isError : latest.isError;
  const messages = mergeChatMessages(older, page);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState('');
  const [emoji, setEmoji] = useState(false);
  const [info, setInfo] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const call = useCall();
  const supported = callsSupported();
  const canCall = supported && (call.phase === 'idle' || call.phase === 'ended');
  const callHint = !supported ? (vn ? 'Trình duyệt này không hỗ trợ gọi' : 'This browser cannot make calls') : !canCall ? (vn ? 'Bạn đang trong một cuộc gọi' : 'You are already on a call') : undefined;
  const pendingSend = useRef<{ body: string; id: string; ctx: string; file: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const uploaded = useRef<{ key: string; id: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const read = useRef(0);
  const newest = latest.data?.[0]?.sequence ?? 0;

  // Peer typing: live only, cleared after a few seconds or when their message lands.
  // `after` is the peer's newest message when they started typing: once a newer one lands, the dots go.
  const lastFromPeer = latest.data?.find(m => m.sender_id !== account)?.sequence ?? 0;
  const [typingSince, setTypingSince] = useState<number | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useChatEvents(useCallback((e) => {
    if (e.conversation_id !== c.id || e.from !== c.peer.id || e.type !== 'chat.typing') return;
    setTypingSince(lastFromPeer);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => setTypingSince(null), TYPING_SHOW_MS);
  }, [c.id, c.peer.id, lastFromPeer]));
  useEffect(() => () => { if (typingTimer.current) clearTimeout(typingTimer.current); }, []);
  const peerTyping = typingSince !== null && lastFromPeer <= typingSince;
  const lastTypingSent = useRef(0);
  const onType = (value: string) => {
    setInput(value);
    if (value.trim() && Date.now() - lastTypingSent.current > TYPING_SEND_MS) {
      lastTypingSent.current = Date.now();
      void Promise.resolve().then(() => sendTyping(c.id)).catch(() => undefined); // best effort: a lost nudge is harmless
    }
  };

  useEffect(() => { bottom.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); }, [newest, peerTyping, filterOnly]);
  useEffect(() => {
    const mark = () => {
      if (!newest || newest <= read.current || document.visibilityState !== 'visible' || !document.hasFocus()) return;
      read.current = newest;
      void readConversation(c.id, newest).then(() => refresh()).catch(() => { read.current = 0; });
    };
    mark(); window.addEventListener('focus', mark); document.addEventListener('visibilitychange', mark);
    return () => { window.removeEventListener('focus', mark); document.removeEventListener('visibilitychange', mark); };
  }, [newest, c.id, refresh]);

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    const check = chatAttachmentAllowed(f);
    if (check !== 'ok') {
      setError(check === 'type'
        ? (vn ? 'Chỉ gửi được ảnh PNG/JPG/WebP, PDF, DOCX hoặc ZIP.' : 'Only PNG/JPG/WebP images, PDF, DOCX or ZIP files can be sent.')
        : (vn ? 'Tệp phải nhỏ hơn 25 MB.' : 'Files must be smaller than 25 MB.'));
      return;
    }
    setError(''); setFile(f); uploaded.current = null;
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); const body = input.trim(); if ((!body && !file) || sending) return;
    const ctx = selected ? { kind: selected.kind, id: selected.id } : null;
    const fileKey = file ? `${file.name}:${file.size}:${file.lastModified}` : '';
    // A retry of the same text, context and file reuses its id, so it cannot be stored twice.
    if (pendingSend.current?.body !== body || pendingSend.current.ctx !== encodeContext(ctx) || pendingSend.current.file !== fileKey) pendingSend.current = { body, id: crypto.randomUUID(), ctx: encodeContext(ctx), file: fileKey };
    setSending(true); setError('');
    try {
      let attachmentId: string | undefined;
      if (file) {
        // uploaded (and scanned) once; a failed send retries without uploading again
        if (uploaded.current?.key !== fileKey) uploaded.current = { key: fileKey, id: (await uploadChatAttachment(c.id, file)).id };
        attachmentId = uploaded.current.id;
      }
      await sendChatMessage(c.id, body, pendingSend.current.id, ctx, attachmentId);
      pendingSend.current = null; uploaded.current = null; setInput(''); setFile(null); await refresh();
    } catch (err) {
      const code = (err as { code?: string } | null)?.code ?? '';
      setError(code === 'ATTACHMENT_REJECTED'
        ? (vn ? 'Tệp bị từ chối khi kiểm tra an toàn (sai định dạng, chứa mã chạy hoặc virus).' : 'The file was rejected by the safety check (wrong type, active content or malware).')
        : code === 'ATTACHMENTS_UNAVAILABLE'
          ? (vn ? 'Tạm thời chưa gửi được tệp. Vui lòng thử lại sau ít phút.' : 'Files cannot be sent right now. Please try again in a few minutes.')
          : (vn ? 'Gửi thất bại. Nhấn Gửi để thử lại.' : 'Send failed. Press Send to retry.'));
      if (code === 'ATTACHMENT_REJECTED') { setFile(null); uploaded.current = null; }
    }
    finally { setSending(false); }
  };
  const more = async () => {
    if (!messages.length) return; setLoadingOlder(true); setError('');
    try { const p = await loadChatHistory(c.id, messages[0].sequence, filterRef); setOlderPages(prev => ({ key: viewKey, list: mergeChatMessages(prev.key === viewKey ? prev.list : [], p), more: p.length === 50 })); }
    catch { setError(vn ? 'Không tải được lịch sử.' : 'Could not load history.'); }
    finally { setLoadingOlder(false); }
  };
  const archive = async (archived: boolean) => {
    setArchiving(true); setError('');
    try { await archiveConversation(c.id, archived); await refresh(); }
    catch { setError(vn ? 'Không lưu trữ được hội thoại.' : 'Could not archive the conversation.'); }
    finally { setArchiving(false); }
  };
  const pickEmoji = (value: string) => {
    const el = inputRef.current;
    const at = el?.selectionStart ?? input.length;
    onType(input.slice(0, at) + value + input.slice(el?.selectionEnd ?? at));
    setEmoji(false);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + value.length, at + value.length); });
  };

  const contextOf = (r?: ChatContextRef | null): ChatContext | null => (r ? byRef.get(encodeContext(r)) ?? null : null);
  const dividerText = (r?: ChatContextRef | null) => {
    if (!r) return vn ? 'Chuyển về trò chuyện chung' : 'Back to general chat';
    const x = contextOf(r);
    const label = contextKindLabel(lang, r.kind);
    return x ? `${vn ? 'Đang trao đổi về' : 'Now discussing'} ${label}: “${contextTitle(lang, x)}”` : `${vn ? 'Đang trao đổi về' : 'Now discussing'} ${label}`;
  };

  return <section className="relative lg:col-span-2 flex flex-col h-full min-w-0 bg-white dark:bg-[#121824]">
    <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
      <div className="flex items-center gap-3 min-w-0">
        <ChatAvatar id={c.peer.id} name={c.peer.name} url={c.peer.avatar_url} online={c.peer.online} />
        <div className="text-left min-w-0">
          <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 font-sans truncate">{c.peer.name}</h3>
          {c.peer.username && <span className="block text-[10px] text-slate-400">@{c.peer.username}</span>}
          <span className={`block text-[10px] font-bold ${c.peer.online === true ? 'text-emerald-500' : 'text-slate-400'}`}>{chatPresenceLabel(c.peer, lang, presenceNow)}</span>
        </div>
      </div>
      <div data-tour="chat-call" className="flex items-center gap-3 text-slate-400 dark:text-slate-500">
        <button type="button" disabled={!canCall} onClick={() => { void startCall(c.id, { id: c.peer.id, name: c.peer.name, avatar_url: c.peer.avatar_url }, 'audio'); }} title={callHint} aria-label={vn ? 'Gọi thoại' : 'Voice call'} className="p-2 rounded-full hover:bg-slate-50 dark:hover:bg-[#1D2534] hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
          <Phone className="w-4 h-4" />
        </button>
        <button type="button" disabled={!canCall} onClick={() => { void startCall(c.id, { id: c.peer.id, name: c.peer.name, avatar_url: c.peer.avatar_url }, 'video'); }} title={callHint} aria-label={vn ? 'Gọi video' : 'Video call'} className="p-2 rounded-full hover:bg-slate-50 dark:hover:bg-[#1D2534] hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
          <Video className="w-4 h-4" />
        </button>
        <button type="button" aria-label={vn ? 'Thông tin hội thoại' : 'Conversation info'} aria-pressed={info} onClick={() => setInfo(!info)} className="p-2 rounded-full hover:bg-slate-50 dark:hover:bg-[#1D2534] hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
          <Info className="w-4 h-4" />
        </button>
      </div>
    </div>

    <LinkedProjectBar lang={lang} peerName={c.peer.name} contexts={contexts} loading={contextsQ.isPending} selected={selected}
      onSelect={choose} filterOnly={filterOnly} onFilterOnly={setFilterOnly} />

    <div className="flex-1 p-6 space-y-4 overflow-y-auto h-[440px] max-h-[560px] bg-slate-50/40 dark:bg-[#10141F]" aria-live="polite">
      {pending && <p className="text-xs text-slate-400">{vn ? 'Đang tải tin nhắn...' : 'Loading messages...'}</p>}
      {failed && <button type="button" onClick={() => (filterRef ? filtered.refetch() : latest.refetch())} className="text-xs text-red-600">{vn ? 'Tải tin nhắn lỗi. Thử lại' : 'Loading failed. Retry'}</button>}
      {hasOlder && (older.length > 0 || page.length >= 50) && <button type="button" onClick={more} disabled={loadingOlder} className="block mx-auto text-[#0052FF] text-xs font-bold">{vn ? 'Tải tin nhắn cũ hơn' : 'Load older messages'}</button>}
      {!pending && !failed && messages.length === 0 && (
        <p className="text-center text-xs text-slate-400">
          {filterRef ? (vn ? 'Chưa có tin nhắn nào về dự án này.' : 'No messages about this project yet.') : (vn ? 'Gửi lời chào đầu tiên.' : 'Send the first hello.')}
        </p>
      )}
      {messages.map((m, i) => {
        const mine = m.sender_id === account;
        const prev = messages[i - 1];
        // A divider where the topic changes; the first message of a topic carries its card.
        const changed = filterRef ? false : i === 0 ? !!m.context : !sameContext(prev.context, m.context);
        const card = !filterRef && m.context && (i === 0 || !sameContext(prev.context, m.context)) ? contextOf(m.context) : null;
        const linked = card ? null : linkedContext(m.body, contexts);
        return <React.Fragment key={m.id}>
          {changed && (
            <div className="flex justify-center my-3">
              <div className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500 dark:text-slate-400 border border-slate-200/50 dark:border-slate-700/50 shadow-sm max-w-[90%] text-center">
                {dividerText(m.context)}
              </div>
            </div>
          )}
          <div className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
            <div className="flex items-end gap-2 max-w-[80%]">
              {!mine && <span className="mb-1"><ChatAvatar size="sm" id={c.peer.id} name={c.peer.name} url={c.peer.avatar_url} /></span>}
              <div className={`relative flex flex-col ${mine ? 'items-end' : 'items-start'} max-w-full`}>
                {m.body && (
                  <div className={`p-3 rounded-2xl text-xs font-bold leading-relaxed text-left shadow-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${mine
                    ? 'bg-[#0052FF] text-white rounded-br-none'
                    : 'bg-white dark:bg-[#1C2534] text-slate-800 dark:text-slate-100 rounded-bl-none border border-slate-100 dark:border-slate-700/50'}`}>
                    <MessageText text={m.body} mine={mine} />
                  </div>
                )}
                {m.attachment && <AttachmentView lang={lang} account={account} attachment={m.attachment} mine={mine} />}
                {m.call && <CallMessage lang={lang} call={m.call} account={account} />}
                {(card ?? linked) && <ContextCard lang={lang} context={(card ?? linked)!} />}
              </div>
            </div>
            <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 mt-1 mx-9">
              {messageTime(m.created_at, lang)}{mine && (m.sequence <= c.peer_read
                ? <span title={vn ? 'Đã đọc' : 'Read'} className="text-[#0052FF]"> ✓✓ {vn ? 'Đã đọc' : 'Read'}</span>
                : <span title={vn ? 'Đã gửi' : 'Sent'}> ✓ {vn ? 'Đã gửi' : 'Sent'}</span>)}
            </span>
          </div>
        </React.Fragment>;
      })}
      {peerTyping && (
        <div className="flex items-end gap-2 max-w-[80%]" aria-label={vn ? `${c.peer.name} đang nhập` : `${c.peer.name} is typing`}>
          <span className="mb-1"><ChatAvatar size="sm" id={c.peer.id} name={c.peer.name} url={c.peer.avatar_url} /></span>
          <div className="bg-white dark:bg-[#1C2534] text-slate-500 p-3 rounded-2xl rounded-bl-none text-xs font-bold shadow-sm border border-slate-100 dark:border-slate-700/50 flex items-center gap-1.5 py-4 px-4.5">
            <span className="w-2 h-2 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
            <span className="w-2 h-2 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
            <span className="w-2 h-2 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
          </div>
        </div>
      )}
      <div ref={bottom} />
    </div>

    {error && <p role="alert" className="px-4 pt-2 text-xs text-red-600">{error}</p>}
    {file && (
      <div className="mx-4 mt-2 flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200">
        <Paperclip className="w-3.5 h-3.5 text-[#0052FF] shrink-0" />
        <span className="truncate flex-1">{file.name}</span>
        <span className="text-slate-400 shrink-0">{formatBytes(file.size)}</span>
        {sending && <span className="text-[#0052FF] shrink-0">{vn ? 'Đang tải lên và kiểm tra...' : 'Uploading and checking...'}</span>}
        <button type="button" disabled={sending} onClick={() => { setFile(null); uploaded.current = null; }} aria-label={vn ? 'Bỏ tệp đính kèm' : 'Remove attachment'} className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"><X className="w-3 h-3" /></button>
      </div>
    )}
    <form data-tour="chat-compose" onSubmit={send} className="relative p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
      <input ref={fileInput} type="file" accept={CHAT_ATTACHMENT_ACCEPT} className="hidden" aria-label={vn ? 'Chọn tệp đính kèm' : 'Choose a file'}
        onChange={e => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
      <button type="button" disabled={sending} onClick={() => fileInput.current?.click()} aria-label={vn ? 'Đính kèm tệp' : 'Attach file'} title={vn ? 'Ảnh, PDF, DOCX, ZIP (tối đa 25 MB)' : 'Images, PDF, DOCX, ZIP (max 25 MB)'} className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
        <Paperclip className="w-4.5 h-4.5" />
      </button>
      <button type="button" aria-label={vn ? 'Chèn biểu tượng cảm xúc' : 'Insert emoji'} aria-expanded={emoji} onClick={() => setEmoji(!emoji)} className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
        <Smile className="w-4.5 h-4.5" />
      </button>
      {emoji && <EmojiPicker lang={lang} onPick={pickEmoji} onClose={() => setEmoji(false)} />}
      <input ref={inputRef} aria-label={vn ? 'Nội dung tin nhắn' : 'Message'} value={input} onChange={e => onType(e.target.value)} disabled={sending} maxLength={4000}
        placeholder={selected ? `${vn ? 'Nhắn về' : 'Message about'} “${contextTitle(lang, selected)}”...` : (vn ? 'Nhập tin nhắn...' : 'Type a message...')}
        className="min-w-0 flex-1 py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold outline-none text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#0052FF]/30" />
      <button aria-label={vn ? 'Gửi tin nhắn' : 'Send message'} type="submit" disabled={sending || (!input.trim() && !file)}
        className="p-2.5 bg-[#0052FF] hover:bg-[#0042D0] text-white rounded-xl shadow-md shadow-[#0052FF]/10 transition-transform active:scale-90 cursor-pointer disabled:opacity-40">
        <Send className="w-4 h-4" />
      </button>
    </form>

    {info && <ChatInfoPanel lang={lang} conversation={c} contexts={contexts} now={presenceNow} archiving={archiving} onArchive={archive} onClose={() => setInfo(false)} />}
  </section>;
}
