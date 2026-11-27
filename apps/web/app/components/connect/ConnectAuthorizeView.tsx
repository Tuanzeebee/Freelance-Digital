'use client';
// /connect/authorize?id=… : the consent step of connecting an MCP app (Claude, ChatGPT, …)
// to a Prova account (ADR-060). The authorization server sends the browser here; approving
// sends it back to the app with a one-time code.
import React, { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Loader2, ShieldAlert, XCircle } from 'lucide-react';

import { ApiError, errorMessage, getAccessToken, refreshSession } from '@/lib/api';
import {
  type ConsentView, type McpScope, SCOPE_TEXT, buildApproveBody, decideConsent, getConsent, rememberReturnTo,
} from '@/lib/oauthConsent';
import { LogoSVG } from '../shared/LogoSVG';

type Lang = 'VN' | 'EN';
type Phase = 'loading' | 'signin' | 'ready' | 'sending' | 'gone' | 'error';

export default function ConnectAuthorizeView() {
  // ssr: false (app/connect/authorize/page.tsx), so browser globals are safe here.
  const [lang] = useState<Lang>(() => (localStorage.getItem('lang') === 'EN' ? 'EN' : 'VN'));
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [id] = useState(() => new URLSearchParams(window.location.search).get('id') ?? '');
  const [phase, setPhase] = useState<Phase>('loading');
  const [view, setView] = useState<ConsentView | null>(null);
  const [picked, setPicked] = useState<McpScope[]>([]);
  const [mfa, setMfa] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      if (!getAccessToken() && !(await refreshSession())) {
        if (live) setPhase('signin');
        return;
      }
      try {
        const v = await getConsent(id);
        if (!live) return;
        setView(v);
        setPicked(v.scopes);
        setPhase('ready');
      } catch (e) {
        if (!live) return;
        if (e instanceof ApiError && (e.status === 404 || e.status === 409)) setPhase('gone');
        else if (e instanceof ApiError && e.code === 'STAFF_ACCOUNT_NOT_ALLOWED') {
          setErr(tr('Tài khoản quản trị viên hoặc kiểm duyệt viên không được kết nối ứng dụng AI. Hãy dùng một tài khoản thường.',
            'Admin and moderator accounts cannot connect AI apps. Use a regular account.'));
          setPhase('error');
        }
        else { setErr(errorMessage(e, lang)); setPhase('error'); }
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, from the URL
  }, [id]);

  const signIn = () => {
    rememberReturnTo(`/connect/authorize?id=${id}`);
    window.location.assign('/?v=login');
  };

  const toggle = (s: McpScope) =>
    setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));

  const decide = async (approve: boolean) => {
    setErr('');
    setPhase('sending');
    try {
      const body = approve ? buildApproveBody(picked, mfa) : { decision: 'deny' as const };
      const { redirect_url } = await decideConsent(id, body);
      window.location.assign(redirect_url);
    } catch (e) {
      setPhase('ready');
      if (e instanceof ApiError && e.code === 'MFA_STEP_UP_REQUIRED') setErr(tr('Nhập mã từ ứng dụng xác thực để tiếp tục.', 'Enter the code from your authenticator app to continue.'));
      else if (e instanceof ApiError && (e.status === 404 || e.status === 409)) setPhase('gone');
      else setErr(errorMessage(e, lang));
    }
  };

  const appName = view?.client_name ?? '';
  const ordered = useMemo(() => (view?.scopes ?? []).filter((s) => s in SCOPE_TEXT), [view]);

  return (
    <main className="min-h-[100dvh] bg-bg-secondary text-text-primary flex items-start sm:items-center justify-center px-4 py-10">
      <section aria-labelledby="connect-title" className="w-full max-w-md rounded-3xl border border-border-primary bg-bg-card shadow-sm p-6 sm:p-8 text-left">
        <div className="flex items-center gap-3 mb-6">
          <LogoSVG className="w-9 h-9" />
          <span className="text-sm font-bold text-text-muted">Prova</span>
        </div>

        {phase === 'loading' && (
          <p className="flex items-center gap-2 text-sm text-text-muted"><Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden />{tr('Đang tải yêu cầu kết nối…', 'Loading the connection request…')}</p>
        )}

        {phase === 'signin' && (
          <div className="space-y-4">
            <h1 id="connect-title" className="text-xl font-extrabold tracking-tight">{tr('Đăng nhập để kết nối ứng dụng', 'Sign in to connect the app')}</h1>
            <p className="text-sm text-text-muted">{tr('Một ứng dụng AI đang xin truy cập tài khoản Prova của bạn. Đăng nhập Prova trước, rồi bạn sẽ quay lại trang này để xem nó xin những gì.',
              'An AI app is asking to use your Prova account. Sign in to Prova first; you come back here to see what it asks for.')}</p>
            <button type="button" onClick={signIn} className="w-full h-11 rounded-xl bg-brand-cobalt text-white text-sm font-semibold hover:bg-[#0042D0] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-cobalt/30">{tr('Đăng nhập Prova', 'Sign in to Prova')}</button>
          </div>
        )}

        {phase === 'gone' && (
          <div className="space-y-3">
            <h1 id="connect-title" className="text-xl font-extrabold tracking-tight">{tr('Yêu cầu này đã hết hạn', 'This request has expired')}</h1>
            <p className="text-sm text-text-muted">{tr('Yêu cầu kết nối chỉ dùng được 10 phút và một lần. Quay lại ứng dụng AI và bấm kết nối Prova lần nữa.',
              'A connection request works once, for 10 minutes. Go back to the AI app and connect Prova again.')}</p>
          </div>
        )}

        {phase === 'error' && (
          <p role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
            <XCircle className="w-5 h-5 shrink-0" aria-hidden />{err}
          </p>
        )}

        {view && (phase === 'ready' || phase === 'sending') && (
          <form onSubmit={(e) => { e.preventDefault(); void decide(true); }} className="space-y-6">
            <div>
              <h1 id="connect-title" className="text-xl sm:text-2xl font-extrabold tracking-tight break-words">{tr(`${appName} muốn dùng tài khoản Prova của bạn`, `${appName} wants to use your Prova account`)}</h1>
              {view.verified_host ? (
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <BadgeCheck className="w-4 h-4" aria-hidden />{tr(`Đã xác minh tên miền ${view.verified_host}`, `Verified domain ${view.verified_host}`)}
                </p>
              ) : (
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  <ShieldAlert className="w-4 h-4" aria-hidden />{tr('Ứng dụng tự đăng ký, Prova chưa xác minh', 'Self-registered app, not verified by Prova')}
                </p>
              )}
              <p className="mt-1 text-xs text-text-muted">{tr('Sau khi bạn chọn, trình duyệt quay về', 'After you choose, the browser returns to')} <span className="font-mono text-text-primary">{view.redirect_host}</span></p>
            </div>

            <fieldset>
              <legend className="text-sm font-bold mb-2">{tr('Quyền ứng dụng xin. Bỏ chọn quyền bạn không muốn cấp.', 'What the app asks for. Untick anything you do not want to allow.')}</legend>
              <ul className="space-y-2">
                {ordered.map((s) => {
                  const [title, detail] = SCOPE_TEXT[s][lang];
                  return (
                    <li key={s}>
                      <label className="flex items-start gap-3 rounded-2xl border border-border-primary px-4 py-3 cursor-pointer has-[:checked]:border-brand-cobalt/40 has-[:checked]:bg-brand-badge">
                        <input type="checkbox" checked={picked.includes(s)} onChange={() => toggle(s)} className="mt-0.5 w-4 h-4 accent-[#0052FF]" />
                        <span>
                          <span className="block text-sm font-semibold">{title}</span>
                          <span className="block text-xs text-text-muted mt-0.5">{detail}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>

            <p className="text-xs text-text-muted">{tr('Ứng dụng không thể đăng, sửa hay thanh toán thay bạn. Bạn ngắt kết nối bất cứ lúc nào trong Cài đặt → Ứng dụng đã kết nối.',
              'The app cannot publish, edit or pay for you. Disconnect it any time in Settings → Connected apps.')}</p>

            {view.mfa_required && (
              <label className="block">
                <span className="block text-sm font-semibold mb-1.5">{tr('Mã xác thực 2 lớp', 'Two-factor code')}</span>
                <input inputMode="numeric" autoComplete="one-time-code" value={mfa} onChange={(e) => setMfa(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-bg-card border border-border-primary text-sm font-mono tracking-widest focus:outline-none focus:border-brand-cobalt focus:ring-4 focus:ring-brand-cobalt/10" />
              </label>
            )}

            {err && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{err}</p>}

            <div className="flex flex-col-reverse sm:flex-row gap-2">
              <button type="button" disabled={phase === 'sending'} onClick={() => void decide(false)}
                className="h-11 flex-1 rounded-xl border border-border-primary text-sm font-semibold hover:bg-bg-secondary disabled:opacity-60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-cobalt/20">{tr('Từ chối', 'Deny')}</button>
              <button type="submit" disabled={phase === 'sending' || picked.length === 0 || (view.mfa_required && mfa.trim() === '')}
                className="h-11 flex-1 rounded-xl bg-brand-cobalt text-white text-sm font-semibold hover:bg-[#0042D0] disabled:opacity-60 inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-cobalt/30">
                {phase === 'sending' && <Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden />}{tr('Cho phép', 'Allow')}
              </button>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
