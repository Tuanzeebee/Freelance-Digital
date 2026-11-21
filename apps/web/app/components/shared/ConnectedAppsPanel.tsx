'use client';
// Settings → Connected apps: MCP apps (Claude, ChatGPT, …) with access to the account (ADR-060).
import React, { useEffect, useState } from 'react';
import { BadgeCheck, Loader2, ShieldAlert } from 'lucide-react';

import { errorMessage } from '@/lib/api';
import { type ConnectedApp, listConnectedApps, revokeConnectedApp, scopeTitle } from '@/lib/oauthConsent';

type Lang = 'VN' | 'EN';

export default function ConnectedAppsPanel({ lang }: { lang: Lang }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [apps, setApps] = useState<ConnectedApp[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const date = (s: string) => new Date(s).toLocaleDateString(lang === 'VN' ? 'vi-VN' : 'en-GB');

  useEffect(() => {
    let live = true;
    listConnectedApps().then((a) => live && setApps(a)).catch((e) => live && setErr(errorMessage(e, lang)));
    return () => { live = false; };
  }, [lang]);

  const revoke = async (app: ConnectedApp) => {
    setBusy(app.grant_id);
    setErr('');
    try {
      await revokeConnectedApp(app.grant_id);
      setApps((list) => (list ?? []).filter((a) => a.grant_id !== app.grant_id));
    } catch (e) {
      setErr(errorMessage(e, lang));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="bg-white dark:bg-[#121824] border border-border-primary/60 rounded-3xl p-6 sm:p-8 max-w-3xl shadow-sm text-left">
      <h3 className="text-xl font-extrabold text-text-primary font-heading">{tr('Ứng dụng đã kết nối', 'Connected apps')}</h3>
      <p className="mt-1 text-sm text-text-muted">
        {tr('Các ứng dụng AI bạn cho phép dùng tài khoản Prova qua MCP. Ngắt kết nối thì ứng dụng mất quyền ngay ở lần làm mới tiếp theo (tối đa 15 phút).',
          'AI apps you allowed to use your Prova account over MCP. Disconnecting stops the app at its next refresh (within 15 minutes).')}
      </p>
      {err && <p role="alert" className="mt-4 text-sm text-rose-700 dark:text-rose-300">{err}</p>}
      {apps === null && !err && (
        <p className="mt-6 flex items-center gap-2 text-sm text-text-muted"><Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden />{tr('Đang tải…', 'Loading…')}</p>
      )}
      {apps?.length === 0 && (
        <p className="mt-6 text-sm text-text-muted">{tr('Chưa có ứng dụng nào. Khi bạn thêm Prova vào Claude hoặc ChatGPT, ứng dụng sẽ hiện ở đây.',
          'No apps yet. When you add Prova to Claude or ChatGPT, it shows up here.')}</p>
      )}
      {apps && apps.length > 0 && (
        <ul className="mt-6 divide-y divide-border-primary/60">
          {apps.map((app) => (
            <li key={app.grant_id} className="flex flex-col sm:flex-row sm:items-center gap-3 py-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-text-primary break-words">{app.client_name}</p>
                {app.verified_host ? (
                  <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400"><BadgeCheck className="w-3.5 h-3.5" aria-hidden />{app.verified_host}</p>
                ) : (
                  <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400"><ShieldAlert className="w-3.5 h-3.5" aria-hidden />{tr('chưa xác minh', 'not verified')}</p>
                )}
                <p className="mt-1 text-xs text-text-muted">{app.scopes.map((s) => scopeTitle(lang, s)).join(', ')}</p>
                <p className="mt-1 text-xs text-text-muted">
                  {tr('Kết nối', 'Connected')} {date(app.created_at)}
                  {app.last_used_at && <>{', '}{tr('dùng lần cuối', 'last used')} {date(app.last_used_at)}</>}
                </p>
              </div>
              <button type="button" disabled={busy === app.grant_id} onClick={() => void revoke(app)}
                className="h-9 px-3 rounded-xl text-xs font-semibold border border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-500/[0.06] disabled:opacity-60 cursor-pointer focus-visible:outline-2 focus-visible:outline-brand-cobalt">
                {busy === app.grant_id ? tr('Đang ngắt…', 'Disconnecting…') : tr('Ngắt kết nối', 'Disconnect')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
