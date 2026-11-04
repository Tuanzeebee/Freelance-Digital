"use client";
import React, { useEffect, useState } from 'react';
import { Download, FileArchive, FileText, ImageOff } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { chatAttachmentBlob, downloadChatAttachment } from '@/lib/chat';
import type { ChatAttachment } from '@/lib/chat';
import { formatBytes } from '@/lib/format';

const IMAGE = new Set(['image/png', 'image/jpeg', 'image/webp']);

/** An image preview (bytes fetched with the session, shown from a blob URL) or a download chip. */
export default function AttachmentView({ lang, account, attachment: a, mine }: { lang: 'VN' | 'EN'; account: string; attachment: ChatAttachment; mine: boolean }) {
  const vn = lang === 'VN';
  const image = IMAGE.has(a.mime);
  const [downloading, setDownloading] = useState(false);
  const [failed, setFailed] = useState(false);
  const blob = useQuery({
    queryKey: ['chat', account, 'attachment', a.id],
    queryFn: () => chatAttachmentBlob(a.conversation_id, a.id),
    enabled: image,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
  });
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob.data) return;
    const u = URL.createObjectURL(blob.data);
    setUrl(u); // eslint-disable-line react-hooks/set-state-in-effect -- the URL is an external resource tied to this blob
    return () => URL.revokeObjectURL(u);
  }, [blob.data]);
  const download = async () => {
    setDownloading(true); setFailed(false);
    try { await downloadChatAttachment(a); } catch { setFailed(true); } finally { setDownloading(false); }
  };

  if (image && !blob.isError) {
    return (
      <button type="button" onClick={download} title={vn ? `Tải ${a.file_name}` : `Download ${a.file_name}`}
        className="mt-1.5 block max-w-[260px] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 cursor-pointer">
        {url
          ? <img src={url} alt={a.file_name} className="max-h-64 w-auto object-contain" />
          : <span className="block w-[220px] h-32 animate-pulse" aria-label={vn ? 'Đang tải ảnh' : 'Loading image'} />}
      </button>
    );
  }
  const Icon = blob.isError ? ImageOff : a.mime === 'application/zip' ? FileArchive : FileText;
  return (
    <div className={`mt-1.5 flex items-center gap-3 w-[250px] max-w-full p-2.5 rounded-xl border text-left ${mine ? 'border-[#0052FF]/30 bg-[#0052FF]/5' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B]'}`}>
      <span className="w-9 h-9 rounded-lg bg-[#0052FF]/10 text-[#0052FF] flex items-center justify-center shrink-0"><Icon className="w-4 h-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-extrabold text-slate-800 dark:text-slate-100 truncate">{a.file_name}</span>
        <span className="block text-[9.5px] font-bold text-slate-400">{formatBytes(a.size_bytes)}{failed && <span className="text-rose-500"> · {vn ? 'Tải lỗi' : 'Download failed'}</span>}</span>
      </span>
      <button type="button" onClick={download} disabled={downloading} aria-label={vn ? `Tải ${a.file_name}` : `Download ${a.file_name}`}
        className="p-2 rounded-lg text-slate-500 hover:text-[#0052FF] hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50">
        <Download className="w-4 h-4" />
      </button>
    </div>
  );
}
