"use client";
import React from 'react';
import { Phone, PhoneIncoming, PhoneMissed, PhoneOff, Video } from 'lucide-react';
import type { ChatCallRecord } from '@/lib/chat';

export function callDuration(lang: 'VN' | 'EN', seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (lang === 'VN') return m ? `${m} phút ${s} giây` : `${s} giây`;
  return m ? `${m}m ${s}s` : `${s}s`;
}

/** What a finished call looks like in the conversation. */
export default function CallMessage({ lang, call: k, account }: { lang: 'VN' | 'EN'; call: ChatCallRecord; account: string }) {
  const vn = lang === 'VN';
  const outgoing = k.caller_id === account;
  const kind = k.media === 'video' ? (vn ? 'Cuộc gọi video' : 'Video call') : (vn ? 'Cuộc gọi thoại' : 'Voice call');
  const [Icon, text, tone] = k.status === 'ended'
    ? [k.media === 'video' ? Video : outgoing ? Phone : PhoneIncoming, `${kind} · ${callDuration(lang, k.duration_seconds)}`, 'text-slate-700 dark:text-slate-200']
    : k.status === 'declined'
      ? [PhoneOff, outgoing ? `${kind} · ${vn ? 'bị từ chối' : 'declined'}` : `${vn ? 'Bạn đã từ chối' : 'You declined'} · ${kind.toLowerCase()}`, 'text-slate-500']
      : [PhoneMissed, outgoing ? `${kind} · ${vn ? 'không có người trả lời' : 'no answer'}` : `${vn ? 'Cuộc gọi nhỡ' : 'Missed call'} · ${kind.toLowerCase()}`, 'text-rose-500'];
  return (
    <div className="mt-1.5 flex items-center gap-2.5 px-3 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700/50 bg-white dark:bg-[#1C2534] shadow-sm">
      <span className={`w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center ${tone}`}><Icon className="w-4 h-4" /></span>
      <span className={`text-[11px] font-extrabold ${tone}`}>{text}</span>
    </div>
  );
}
