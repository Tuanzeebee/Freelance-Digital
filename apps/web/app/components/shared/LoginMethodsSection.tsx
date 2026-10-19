'use client';

// Settings -> linked login methods (ADR-010). Reads Privy's user, so mount it
// only when PRIVY_ENABLED. Link results are mirrored to the Prova account by
// PrivyLoginGate (OAuth returns by redirect); unlink is synced here.
import React, { useState } from 'react';
import { usePrivy, useLinkAccount } from '@privy-io/react-auth';
import { KeyRound } from 'lucide-react';

import { errorMessage } from '@/lib/api';
import { syncLinkedMethods } from '@/lib/privyLinkSync';

type Lang = 'VN' | 'EN';
type Method = 'google' | 'github' | 'email';

const T = {
  VN: {
    title: 'Phương thức đăng nhập',
    desc: 'Các phương thức này độc lập với nhau. Hãy liên kết thêm để có đường đăng nhập dự phòng.',
    noPrivy: 'Hãy đăng nhập bằng Google, GitHub hoặc email để quản lý phương thức đăng nhập.',
    link: 'Liên kết',
    unlink: 'Gỡ',
    none: 'Chưa liên kết',
    last: 'Cần giữ lại ít nhất một phương thức đăng nhập.',
    conflict: 'Phương thức này đã gắn với một tài khoản khác. Hãy đăng nhập tài khoản đó, gỡ phương thức ra rồi thử lại.',
  },
  EN: {
    title: 'Login methods',
    desc: 'These methods are independent of each other. Link more to keep a backup way to sign in.',
    noPrivy: 'Sign in with Google, GitHub or email to manage your login methods.',
    link: 'Link',
    unlink: 'Unlink',
    none: 'Not linked',
    last: 'Keep at least one login method.',
    conflict: 'This method is already linked to another account. Sign in to that account, unlink it, then try again.',
  },
};

const NAMES: Record<Method, string> = { google: 'Google', github: 'GitHub', email: 'Email' };

export default function LoginMethodsSection({ lang = 'VN' }: { lang?: Lang }) {
  const t = T[lang];
  const { authenticated, user, unlinkGoogle, unlinkGithub, unlinkEmail } = usePrivy();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const link = useLinkAccount({
    onError: (code) => {
      // Other codes are the user closing the flow or transient failures
      if (String(code) === 'linked_to_another_user') setError(t.conflict);
    },
  });

  if (!authenticated || !user) {
    return (
      <Card title={t.title}>
        <p className="text-xs text-text-muted">{t.noPrivy}</p>
      </Card>
    );
  }

  // The embedded wallet is not a login method, so only these three count
  const rows: { method: Method; label?: string; unlink: () => Promise<unknown>; link: () => void }[] = [
    { method: 'google', label: user.google?.email, unlink: () => unlinkGoogle(user.google!.subject), link: link.linkGoogle },
    { method: 'github', label: user.github?.username ?? user.github?.subject, unlink: () => unlinkGithub(user.github!.subject), link: link.linkGithub },
    { method: 'email', label: user.email?.address, unlink: () => unlinkEmail(user.email!.address), link: link.linkEmail },
  ];
  const linkedCount = rows.filter((r) => r.label).length;

  const onUnlink = async (row: (typeof rows)[number]) => {
    setError('');
    setBusy(true);
    try {
      await row.unlink();
      await syncLinkedMethods();
    } catch (e) {
      setError(errorMessage(e, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t.title}>
      <p className="text-xs text-text-muted mb-4">{t.desc}</p>
      <ul className="divide-y divide-border-primary/60">
        {rows.map((row) => (
          <li key={row.method} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-text-primary">{NAMES[row.method]}</p>
              <p className="text-[11px] text-text-muted truncate">{row.label ?? t.none}</p>
            </div>
            {row.label ? (
              <button
                type="button"
                aria-label={`${t.unlink} ${NAMES[row.method]}`}
                title={linkedCount <= 1 ? t.last : undefined}
                disabled={busy || linkedCount <= 1}
                onClick={() => onUnlink(row)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold border border-border-primary text-text-primary disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {t.unlink}
              </button>
            ) : (
              <button
                type="button"
                aria-label={`${t.link} ${NAMES[row.method]}`}
                disabled={busy}
                onClick={() => {
                  setError('');
                  row.link();
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-brand-cobalt text-white disabled:opacity-50 cursor-pointer"
              >
                {t.link}
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-[11px] font-bold text-rose-500">
          {error}
        </p>
      )}
    </Card>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-[#121824] border border-border-primary/60 rounded-3xl p-6 max-w-3xl shadow-sm text-left">
      <h3 className="text-sm font-extrabold text-text-primary flex items-center gap-2 mb-1">
        <KeyRound className="w-4 h-4 text-brand-cobalt" />
        {title}
      </h3>
      {children}
    </div>
  );
}
