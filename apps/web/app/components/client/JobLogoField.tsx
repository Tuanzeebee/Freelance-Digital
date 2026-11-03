'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import {
  getJobView,
  jobLogoUrl,
  LOGO_ACCEPT,
  MAX_LOGO_BYTES,
  rejectReasonText,
  uploadAttachment,
  type Attachment,
} from '../../../lib/jobs';

type Lang = 'VN' | 'EN';
const t = (lang: Lang, vn: string, en: string) => (lang === 'VN' ? vn : en);

interface LogoState {
  id?: string;
  preview?: string; // object URL of the file picked in this session
  scan: Attachment['scan_status'];
  moderation?: Attachment['moderation'];
  reason?: string;
  error?: string;
  uploading: boolean;
}

const fromAttachment = (a: Attachment): LogoState =>
  ({ id: a.id, scan: a.scan_status, moderation: a.moderation, reason: a.reject_reason, uploading: false });

const POLL_MS = 3000;
const POLL_FOR_MS = 120_000;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Optional job logo (ADR-035), public jobs only. The server scans it, turns it into a PNG and has
 * ai-service check it; until then the owner sees the local preview marked "under review".
 */
export default function JobLogoField({ lang, visible, jobId, initial, ensureJob, onRemove }: {
  lang: Lang;
  visible: boolean;
  jobId: string | null;
  /** The owner's newest logo file from GET /jobs/:id, once loaded. */
  initial?: Attachment;
  /** The job id, creating the draft first if there is none. */
  ensureJob: () => Promise<string>;
  onRemove: (jobId: string, attachmentId: string) => Promise<void>;
}) {
  const [logo, setLogo] = useState<LogoState | null>(null);
  const [seeded, setSeeded] = useState<Attachment>();
  if (initial && !seeded) {
    setSeeded(initial);
    if (!logo) setLogo(fromAttachment(initial));
  }
  const polling = useRef<string | null>(null);
  useEffect(() => () => { polling.current = null; }, []);
  const inputRef = useRef<HTMLInputElement>(null);

  // Asks for the verdict every 3 s for 2 min; after that the label stays (no error: the server sweeps).
  const poll = async (id: string, logoId: string) => {
    polling.current = logoId;
    for (const end = Date.now() + POLL_FOR_MS; Date.now() < end && polling.current === logoId; await sleep(POLL_MS)) {
      try {
        const l = (await getJobView(id)).logo;
        if (polling.current !== logoId || l?.id !== logoId) return;
        if (l.moderation !== 'pending') {
          setLogo((prev) => (prev?.id === logoId ? { ...prev, ...fromAttachment(l), preview: prev.preview } : prev));
          return;
        }
      } catch {
        // keep asking
      }
    }
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(png|jpe?g|webp)$/i.test(file.name) || file.size <= 0 || file.size > MAX_LOGO_BYTES) {
      setLogo((prev) => ({ ...(prev ?? { scan: 'pending', uploading: false }), error: t(lang, 'Logo phải là ảnh PNG, JPG hoặc WebP, tối đa 2 MB.', 'The logo must be a PNG, JPG or WebP image, at most 2 MB.') }));
      return;
    }
    let id: string;
    try {
      id = await ensureJob();
    } catch (err) {
      setLogo((prev) => ({ ...(prev ?? { scan: 'pending', uploading: false }), error: errorMessage(err, lang) }));
      return;
    }
    polling.current = null;
    setLogo({ preview: URL.createObjectURL(file), scan: 'pending', uploading: true });
    try {
      const done = await uploadAttachment(id, file, (st) => setLogo((prev) => prev && { ...prev, id: st.id ?? prev.id }), undefined, 'logo');
      setLogo((prev) => prev && { ...prev, ...fromAttachment(done), preview: prev.preview });
      if (done.moderation === 'pending') void poll(id, done.id);
    } catch (err) {
      setLogo((prev) => prev && { ...prev, uploading: false, error: errorMessage(err, lang) });
    }
  };

  const remove = async () => {
    if (!logo) return;
    polling.current = null;
    if (logo.id && jobId) {
      try {
        await onRemove(jobId, logo.id);
      } catch (err) {
        setLogo({ ...logo, error: errorMessage(err, lang) });
        return;
      }
    }
    setLogo(null);
  };

  if (!visible) {
    return <p className="text-xs font-bold text-slate-400">{t(lang, 'Logo chỉ hiện với job Công khai.', 'A logo is shown on Public jobs only.')}</p>;
  }

  const rejected = logo?.scan === 'rejected';
  const src = rejected ? null
    : logo?.preview ?? (logo?.moderation === 'approved' && jobId && logo.id ? jobLogoUrl({ id: jobId, logo_id: logo.id }) : null);
  const status = !logo ? null
    : logo.error ? <span role="alert" className="text-rose-600">{logo.error}</span>
    : logo.uploading ? <span>{t(lang, 'Đang tải lên...', 'Uploading...')}</span>
    : rejected ? <span role="alert" className="text-rose-600">{logo.reason === 'inappropriate'
      ? t(lang, 'Logo không phù hợp, đã bị từ chối. Hãy chọn ảnh khác.', 'This logo is inappropriate and was rejected. Please pick another image.')
      : `${rejectReasonText(logo.reason, lang)}. ${t(lang, 'Hãy chọn ảnh khác.', 'Please pick another image.')}`}</span>
    : logo.moderation === 'pending' ? <span>{t(lang, 'Đang kiểm duyệt', 'Under review')}</span>
    : null;

  return (
    <div className="space-y-1.5 text-left">
      <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
        Logo <span className="normal-case font-bold text-slate-400">{t(lang, '(không bắt buộc)', '(optional)')}</span>
      </span>
      <div className="flex items-center gap-3">
        <div className="w-14 h-14 rounded-xl border border-slate-200 dark:border-slate-800 bg-white flex items-center justify-center overflow-hidden shrink-0">
          {src ? <img src={src} alt="" width={56} height={56} className="w-14 h-14 object-contain" />
            : logo?.uploading ? <Loader2 className="w-5 h-5 animate-spin text-slate-400" aria-hidden="true" />
            : <ImagePlus className="w-5 h-5 text-slate-300" aria-hidden="true" />}
        </div>
        <div className="min-w-0 space-y-1 text-xs font-bold text-slate-500 dark:text-slate-400" aria-live="polite">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => inputRef.current?.click()} disabled={logo?.uploading}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500 disabled:opacity-50">
              {logo ? t(lang, 'Đổi logo', 'Change logo') : t(lang, 'Chọn logo', 'Choose logo')}
            </button>
            {logo && !logo.uploading && (
              <button type="button" onClick={remove} className="px-3 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1">
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />{t(lang, 'Gỡ logo', 'Remove logo')}
              </button>
            )}
          </div>
          {status ?? <span>{t(lang, 'PNG, JPG hoặc WebP, tối đa 2 MB. Hiện trên thẻ job.', 'PNG, JPG or WebP, up to 2 MB. Shown on the job card.')}</span>}
        </div>
      </div>
      <input ref={inputRef} type="file" accept={LOGO_ACCEPT} className="hidden" aria-label={t(lang, 'Chọn logo', 'Choose logo')}
        onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
