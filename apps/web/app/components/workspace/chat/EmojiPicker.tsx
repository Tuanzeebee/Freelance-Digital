"use client";
import React, { useEffect, useRef } from 'react';

// A fixed palette: no emoji library, nothing fetched.
const EMOJIS = ['😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😎', '🤔', '😅', '😢', '😭', '😡', '😮', '🙏', '👍', '👎', '👏', '🙌', '💪', '🤝', '👌', '✌️', '👋', '❤️', '🔥', '🎉', '✨', '✅', '❌', '⚠️', '💯', '🚀', '💡', '📎', '📌', '📅', '⏰', '💰', '🧾'];

export default function EmojiPicker({ lang, onPick, onClose }: { lang: 'VN' | 'EN'; onPick: (emoji: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [onClose]);
  return (
    <div ref={ref} role="dialog" aria-label={lang === 'VN' ? 'Chọn biểu tượng cảm xúc' : 'Pick an emoji'}
      className="absolute bottom-14 left-2 z-30 w-64 p-2 grid grid-cols-8 gap-1 bg-white dark:bg-[#182235] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl">
      {EMOJIS.map(e => (
        <button key={e} type="button" onClick={() => onPick(e)} className="h-7 w-7 rounded-lg text-base hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer" aria-label={e}>{e}</button>
      ))}
    </div>
  );
}
