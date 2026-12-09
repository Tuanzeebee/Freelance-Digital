'use client';
// Interactive site previews (PE-2 Part B, ADR-065): the seller's static site runs in a sandboxed
// iframe on its own per-session origin (<label>.provaspace.me), never on Prova's. Signed-in viewers
// only; a session lasts 15 minutes and is never renewed silently: "Open again" asks for a new one.
import React, { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { Globe, LogIn, MonitorPlay, RotateCw, ShieldAlert, Timer } from 'lucide-react';

import { ApiError } from '@/lib/api';
import {
  SITE_LIMITS_NOTE, SITE_SANDBOX, openSiteSession, previewErrorText, siteRemaining, siteViewerCode, type PreviewView,
} from '@/lib/previews';
import { useSession } from '@/lib/session';
import { signIn } from '@/lib/signIn';

import ReportViolationButton from './ReportViolationButton';
import { Button, Lang, t } from './ui';

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : (e as { code?: string } | null)?.code);

/** The permanent note next to a live preview: what the frame does and cannot stop. */
export function SiteLimitsNote({ lang }: { lang: Lang }) {
  return (
    <p className="flex items-start gap-2 text-[12px] leading-relaxed text-slate-600 dark:text-slate-400 max-w-prose">
      <ShieldAlert className="w-4 h-4 mt-px shrink-0 text-amber-500" strokeWidth={2} aria-hidden />
      {SITE_LIMITS_NOTE[lang]}
    </p>
  );
}

/** Seconds left in a session, ticking once a second; "0:00" ends it. */
function useCountdown(expiresAt?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!expiresAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [expiresAt]);
  return { left: expiresAt ? siteRemaining(expiresAt, now) : '', over: !!expiresAt && Date.parse(expiresAt) <= now };
}

/**
 * One live site preview. canReport adds the violation report (buyers; never the owner reviewing).
 * The overlay is drawn by this page above the frame and lets every click through: it names the
 * viewer and says the page is the seller's, it does not protect anything (Q7).
 */
export function SitePreview({ lang, assetId, preview, canReport = false }: {
  lang: Lang; assetId: string; preview: PreviewView; canReport?: boolean;
}) {
  const session = useSession();
  const open = useMutation({ mutationFn: () => openSiteSession(assetId, preview.id) });
  const { left, over } = useCountdown(open.data?.expires_at);
  const host = open.data ? new URL(open.data.url).host : '';

  if (!session) {
    return (
      <div className="p-5 space-y-4">
        <Intro lang={lang} />
        <Link href="/?v=login" data-auth-intent="" onClick={signIn}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-brand-cobalt text-white text-[13px] font-semibold hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt focus-visible:ring-offset-2">
          <LogIn className="w-4 h-4" strokeWidth={2} aria-hidden />{t(lang, 'Đăng nhập để chạy thử', 'Sign in to run the live preview')}
        </Link>
        <SiteLimitsNote lang={lang} />
      </div>
    );
  }

  return (
    <div className="p-5 space-y-4">
      {!open.data ? (
        <div className="space-y-4">
          <Intro lang={lang} />
          <Button loading={open.isPending} onClick={() => open.mutate()}>
            <MonitorPlay className="w-4 h-4" strokeWidth={2} aria-hidden />{t(lang, 'Mở bản chạy thử', 'Open the live preview')}
          </Button>
          {open.error && <p role="alert" className="text-[13px] font-medium text-rose-700 dark:text-rose-300">{siteError(lang, open.error)}</p>}
        </div>
      ) : (
        <figure className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B111C]">
          <figcaption className="flex items-center gap-3 px-3 h-10 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] text-[12px]">
            <Globe className="w-3.5 h-3.5 shrink-0 text-slate-400" strokeWidth={2} aria-hidden />
            <span className="min-w-0 flex-1 truncate font-mono text-slate-500" title={host}>{host}</span>
            <span className={`inline-flex items-center gap-1 font-mono tabular-nums ${over ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-300'}`}
              aria-label={t(lang, `Còn ${left}`, `${left} left`)}>
              <Timer className="w-3.5 h-3.5" strokeWidth={2} aria-hidden />{left}
            </span>
            {!over && (
              <button type="button" onClick={() => open.mutate()} disabled={open.isPending}
                className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300 hover:text-brand-cobalt cursor-pointer disabled:opacity-50 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt">
                <RotateCw className="w-3.5 h-3.5" strokeWidth={2} aria-hidden />{t(lang, 'Mở lại', 'Open again')}
              </button>
            )}
          </figcaption>
          <div className="relative h-[min(70vh,40rem)] min-h-[24rem]">
            {over ? (
              <div className="absolute inset-0 grid place-items-center p-6 text-center">
                <div className="space-y-3">
                  <p className="text-[13px] font-medium text-slate-700 dark:text-slate-200">
                    {t(lang, 'Phiên chạy thử đã hết. Mở lại để chạy tiếp trong 15 phút nữa.', 'The session ended. Open again for another 15 minutes.')}
                  </p>
                  <Button size="sm" variant="secondary" loading={open.isPending} onClick={() => open.mutate()}>
                    <RotateCw className="w-3.5 h-3.5" strokeWidth={2} aria-hidden />{t(lang, 'Mở lại', 'Open again')}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <iframe key={open.data.url} src={open.data.url} title={t(lang, 'Bản chạy thử của seller', "The seller's live preview")}
                  sandbox={SITE_SANDBOX} referrerPolicy="no-referrer" allow="" loading="lazy"
                  className="absolute inset-0 w-full h-full border-0 bg-white" />
                <div data-overlay="" className="pointer-events-none absolute left-2 bottom-2 max-w-[calc(100%-1rem)] rounded-lg bg-[#0A2540]/80 px-2.5 py-1 text-[11px] leading-snug text-white backdrop-blur-[2px]">
                  {t(lang, 'Bản chạy thử do seller cung cấp · đừng nhập mật khẩu · ', 'Supplied by the seller · do not type a password · ')}
                  <span className="font-mono tracking-wide">{siteViewerCode(session.accountId)}</span>
                </div>
              </>
            )}
          </div>
        </figure>
      )}
      <SiteLimitsNote lang={lang} />
      {canReport && (
        <ReportViolationButton lang={lang} assetId={assetId}
          prefill={t(lang, `Về bản chạy thử (preview ${preview.id}): `, `About the live preview (preview ${preview.id}): `)} />
      )}
    </div>
  );
}

function Intro({ lang }: { lang: Lang }) {
  return (
    <p className="text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-prose">
      {t(lang, 'Chạy thử trang web của seller ngay tại đây, 15 phút mỗi phiên. Trang chỉ gồm các file tĩnh trong gói; Prova không chạy máy chủ nào cho nó.',
        "Try the seller's site right here, 15 minutes per session. The page is only the static files of the bundle; Prova runs no server for it.")}
    </p>
  );
}

function siteError(lang: Lang, e: unknown) {
  if (e instanceof ApiError && e.status === 404) {
    return t(lang, 'Bản chạy thử này không còn được công khai.', 'This live preview is no longer published.');
  }
  return previewErrorText(lang, codeOf(e));
}
