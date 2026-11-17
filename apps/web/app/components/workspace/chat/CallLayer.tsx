"use client";
import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { useChatEvents } from '@/lib/chat';
import { acceptCall, handleCallEvent, hangUp, toggleCamera, toggleMute, useCall } from '@/lib/call';
import type { CallEnd } from '@/lib/call';
import ChatAvatar from './ChatAvatar';

function Media({ stream, muted, className }: { stream?: MediaStream; muted?: boolean; className: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream ?? null; }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} className={className} />;
}

function elapsed(since: number, now: number) {
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function endText(lang: 'VN' | 'EN', r?: CallEnd) {
  const vn = lang === 'VN';
  switch (r) {
    case 'declined': return vn ? 'Cuộc gọi bị từ chối' : 'Call declined';
    case 'missed': return vn ? 'Không có người trả lời' : 'No answer';
    case 'failed': return vn ? 'Mất kết nối cuộc gọi. Mạng có thể đang chặn kết nối.' : 'The call connection failed. A network may be blocking it.';
    case 'no-media': return vn ? 'Không dùng được micro/camera. Hãy cấp quyền cho trình duyệt.' : 'Microphone/camera unavailable. Allow access in your browser.';
    case 'unavailable': return vn ? 'Tạm thời không gọi được. Vui lòng thử lại.' : 'Calling is unavailable right now. Please try again.';
    default: return vn ? 'Cuộc gọi đã kết thúc' : 'Call ended';
  }
}

/**
 * The call UI, mounted once for the whole dashboard so an incoming call rings on any tab. It also
 * feeds the live call events from the socket into the call store.
 */
export default function CallLayer({ lang }: { lang: 'VN' | 'EN' }) {
  const vn = lang === 'VN';
  const call = useCall();
  useChatEvents(e => { if (e.type.startsWith('chat.call.')) handleCallEvent(e); });
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (call.phase !== 'active') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [call.phase]);
  if (call.phase === 'idle' || !call.peer) return null;
  const video = call.media === 'video';
  const name = call.peer.name || (vn ? 'Người dùng' : 'User');
  const status = call.phase === 'incoming' ? (video ? (vn ? 'Cuộc gọi video đến' : 'Incoming video call') : (vn ? 'Cuộc gọi thoại đến' : 'Incoming voice call'))
    : call.phase === 'outgoing' ? (vn ? 'Đang gọi...' : 'Calling...')
      : call.phase === 'connecting' ? (vn ? 'Đang kết nối...' : 'Connecting...')
        : call.phase === 'active' && call.startedAt ? elapsed(call.startedAt, now)
          : endText(lang, call.endReason);
  const big = video && (call.phase === 'active' || call.phase === 'connecting');
  const btn = 'w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90';

  return (
    <div role="dialog" aria-live="assertive" aria-label={vn ? 'Cuộc gọi' : 'Call'}
      className={`fixed z-50 ${big ? 'inset-4 sm:inset-auto sm:bottom-6 sm:right-6 sm:w-[420px] sm:h-[560px]' : 'bottom-6 right-4 sm:right-6 w-[calc(100%-2rem)] sm:w-80'} rounded-3xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 bg-[#0B1220] text-white flex flex-col`}>
      {big ? (
        <div className="relative flex-1 bg-black">
          <Media stream={call.remote} className="absolute inset-0 w-full h-full object-cover" />
          {!call.cameraOff && <Media stream={call.local} muted className="absolute bottom-3 right-3 w-28 h-40 rounded-xl object-cover border border-white/20 bg-slate-900" />}
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/50 text-xs font-bold">{name} · {status}</div>
        </div>
      ) : (
        <div className="p-5 flex items-center gap-3">
          <ChatAvatar id={call.peer.id} name={name} url={call.peer.avatar_url} />
          <div className="min-w-0 flex-1 text-left">
            <p className="text-sm font-extrabold truncate">{name}</p>
            <p className="text-[11px] font-bold text-slate-300">{status}</p>
          </div>
          {/* audio call: the remote audio plays from a hidden element */}
          {!video && <Media stream={call.remote} className="hidden" />}
        </div>
      )}
      {call.phase !== 'ended' && (
        <div className="p-4 flex items-center justify-center gap-3 bg-[#0B1220]">
          {call.phase === 'incoming' ? (
            <>
              <button type="button" onClick={() => { void hangUp(); }} aria-label={vn ? 'Từ chối' : 'Decline'} className={`${btn} bg-rose-600 hover:bg-rose-500`}><PhoneOff className="w-5 h-5" /></button>
              <button type="button" onClick={() => { void acceptCall(); }} aria-label={vn ? 'Trả lời' : 'Answer'} className={`${btn} bg-emerald-600 hover:bg-emerald-500`}>{video ? <Video className="w-5 h-5" /> : <Phone className="w-5 h-5" />}</button>
            </>
          ) : (
            <>
              <button type="button" onClick={toggleMute} aria-pressed={call.muted} aria-label={call.muted ? (vn ? 'Bật micro' : 'Unmute') : (vn ? 'Tắt micro' : 'Mute')} className={`${btn} ${call.muted ? 'bg-white text-slate-900' : 'bg-white/10 hover:bg-white/20'}`}>{call.muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}</button>
              {video && <button type="button" onClick={toggleCamera} aria-pressed={call.cameraOff} aria-label={call.cameraOff ? (vn ? 'Bật camera' : 'Camera on') : (vn ? 'Tắt camera' : 'Camera off')} className={`${btn} ${call.cameraOff ? 'bg-white text-slate-900' : 'bg-white/10 hover:bg-white/20'}`}>{call.cameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}</button>}
              <button type="button" onClick={() => { void hangUp(); }} aria-label={vn ? 'Kết thúc cuộc gọi' : 'End call'} className={`${btn} bg-rose-600 hover:bg-rose-500`}><PhoneOff className="w-5 h-5" /></button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
