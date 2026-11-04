"use client";
import React, { useState } from 'react';

/** The peer's public avatar, or their initial when there is none or it fails to load. */
export default function ChatAvatar({ name, url, size = 'md', online, onlineLabel }: { name: string; url?: string; size?: 'sm' | 'md'; online?: boolean | null; onlineLabel?: string }) {
  const [broken, setBroken] = useState(false);
  const box = size === 'sm' ? 'w-7 h-7 text-[11px]' : 'w-10 h-10 text-sm';
  const safe = url && /^https?:\/\//.test(url) && !broken ? url : '';
  return (
    <span className="relative shrink-0 inline-block">
      {safe ? (
        <img src={safe} alt={name} referrerPolicy="no-referrer" onError={() => setBroken(true)}
          className={`${box} rounded-full object-cover border border-slate-200 dark:border-slate-700`} />
      ) : (
        <span aria-hidden="true" className={`${box} rounded-full bg-[#0052FF]/10 text-[#0052FF] dark:text-blue-300 border border-slate-200 dark:border-slate-700 flex items-center justify-center font-extrabold uppercase`}>
          {name.trim().slice(0, 1) || '?'}
        </span>
      )}
      {online === true && (
        <span aria-label={onlineLabel} className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#121824]" />
      )}
    </span>
  );
}
