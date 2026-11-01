'use client';
// The account's security page: 2FA status and management, how the account signs in. Turning 2FA off
// and replacing recovery codes both ask for a current code (ADR-032).
import React, { useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarCheck, KeyRound, Loader2, Mail, RefreshCw, ShieldAlert, ShieldCheck, ShieldOff, Wallet } from 'lucide-react';
import { ApiError, errorMessage } from '../../../lib/api';
import { useSession } from '../../../lib/session';
import { regenerateRecoveryCodes, totpDisable, totpStatus } from '../../../lib/twofa';
import RecoveryCodesList from '../auth/RecoveryCodesList';
import TwoFactorAuthView from '../auth/TwoFactorAuthView';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';

/** At or below this many unused recovery codes the page warns the user. */
export const LOW_RECOVERY_CODES = 2;
const RECOVERY_CODES_TOTAL = 10;

const CODE_ERRORS: Record<string, { VN: string; EN: string }> = {
  MFA_INVALID_CODE: { VN: 'Mã không đúng hoặc đã được dùng. Hãy nhập mã mới.', EN: 'That code is wrong or already used. Enter a new one.' },
  ACCOUNT_LOCKED: { VN: 'Bạn đã nhập sai quá nhiều lần. Tài khoản tạm khóa 15 phút.', EN: 'Too many wrong codes. The account is locked for 15 minutes.' },
  TOTP_NOT_SETUP: { VN: '2FA đã được tắt trên tài khoản này.', EN: '2FA is already off on this account.' },
};

type Action = 'disable' | 'regenerate';

interface ProfileSecurityPanelProps {
  lang: 'VN' | 'EN';
  onToast: (message: string) => void;
  onOpenWallets: () => void;
}

export default function ProfileSecurityPanel({ lang, onToast, onOpenWallets }: ProfileSecurityPanelProps) {
  const vn = lang === 'VN';
  const tr = (a: string, b: string) => (vn ? a : b);
  const session = useSession();
  const accountId = session?.accountId ?? '';
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['auth', '2fa', accountId], enabled: !!accountId, queryFn: totpStatus });
  const [enrolling, setEnrolling] = useState(false);
  // The dialog returns focus to the button that opened it.
  const [dialog, setDialog] = useState<{ action: Action; from: HTMLElement } | null>(null);

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['auth', '2fa', accountId] }),
    qc.invalidateQueries({ queryKey: ['profiles', 'overview', accountId] }),
  ]);
  const card = 'bg-bg-card border border-border-primary rounded-3xl';
  const data = status.data;
  const left = data?.recoveryCodesRemaining ?? 0;
  const walletCount = session?.wallets.length ?? 0;

  if (enrolling) {
    return <section aria-label={tr('Bật xác thực 2 lớp', 'Turn on two-factor authentication')} className="space-y-4">
      <button onClick={() => setEnrolling(false)} className="text-xs font-bold text-text-muted hover:text-text-primary cursor-pointer">← {tr('Quay lại Bảo mật', 'Back to Security')}</button>
      <TwoFactorAuthView lang={lang} isEmbedded onEnabled={refresh} onDone={() => { setEnrolling(false); onToast(tr('Đã bật xác thực 2 lớp', 'Two-factor authentication is on')); }} />
    </section>;
  }

  return <section aria-label={tr('Bảo mật tài khoản', 'Account security')} className="flex flex-col gap-5 text-left">
    {status.isPending && <div role="status" aria-label={tr('Đang tải', 'Loading')} className={`${card} h-32 motion-safe:animate-pulse`} />}
    {status.isError && <div className={`${card} p-5`}>
      <p role="alert" className="text-sm text-text-muted mb-3">{errorMessage(status.error, lang)}</p>
      <button onClick={() => status.refetch()} className="inline-flex items-center gap-2 text-sm font-bold text-brand-cobalt cursor-pointer"><RefreshCw className="w-4 h-4" />{tr('Thử lại', 'Retry')}</button>
    </div>}

    {data && <div className={`p-5 sm:p-6 rounded-3xl border flex flex-col sm:flex-row sm:items-center gap-4 ${data.enabled ? 'bg-emerald-500/5 border-emerald-500/30' : 'bg-amber-500/5 border-amber-500/30'}`}>
      <span className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${data.enabled ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'}`}>
        {data.enabled ? <ShieldCheck className="w-6 h-6" /> : <ShieldAlert className="w-6 h-6" />}
      </span>
      <div className="flex-1 min-w-0">
        <h2 className="text-base font-extrabold text-text-primary">{data.enabled ? tr('Xác thực 2 lớp đang bật', 'Two-factor authentication is on') : tr('Chưa bật xác thực 2 lớp', 'Two-factor authentication is off')}</h2>
        <p className="text-xs text-text-muted mt-0.5">{data.enabled
          ? tr('Mỗi lần đăng nhập đều cần mã từ ứng dụng xác thực.', 'Every sign-in needs a code from your authenticator app.')
          : tr('Bật 2FA để kẻ xấu không vào được tài khoản dù đã chiếm được email hoặc ví của bạn.', 'Turn on 2FA so nobody can get in even with your email or wallet.')}</p>
      </div>
      {!data.enabled && <button onClick={() => setEnrolling(true)} className="shrink-0 px-4 py-2.5 rounded-xl bg-brand-cobalt hover:opacity-90 text-white text-xs font-extrabold cursor-pointer">{tr('Bật 2FA', 'Turn on 2FA')}</button>}
    </div>}

    {data?.enabled && left <= LOW_RECOVERY_CODES && <div role="status" className={`p-4 rounded-2xl border flex items-start gap-3 text-xs font-bold ${left === 0 ? 'bg-rose-500/5 border-rose-500/30 text-rose-600 dark:text-rose-400' : 'bg-amber-500/5 border-amber-500/30 text-amber-700 dark:text-amber-400'}`}>
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      {left === 0
        ? tr('Bạn đã hết mã khôi phục. Nếu mất điện thoại, bạn sẽ không vào được tài khoản. Hãy tạo mã mới ngay.', 'You have no recovery codes left. If you lose your phone you will be locked out. Create new ones now.')
        : tr(`Chỉ còn ${left} mã khôi phục. Hãy tạo mã mới trước khi hết.`, `Only ${left} recovery ${left === 1 ? 'code' : 'codes'} left. Create new ones before they run out.`)}
    </div>}

    <div className="grid md:grid-cols-2 gap-4">
      {data?.enabled && <div className={`${card} p-5 flex flex-col gap-3`}>
        <div className="flex items-center gap-2 text-sm font-extrabold text-text-primary"><KeyRound className="w-4 h-4 text-brand-cobalt" />{tr('Mã khôi phục', 'Recovery codes')}</div>
        <p className="text-2xl font-extrabold font-mono text-text-primary">{left}<span className="text-xs text-text-muted font-bold">/{RECOVERY_CODES_TOTAL} {tr('mã còn lại', 'codes left')}</span></p>
        <p className="text-xs text-text-muted">{tr('Dùng khi không có ứng dụng xác thực. Mỗi mã dùng được một lần.', 'For when you do not have your authenticator app. Each code works once.')}</p>
        <button onClick={e => setDialog({ action: 'regenerate', from: e.currentTarget })} className="mt-auto self-start px-3.5 py-2 rounded-xl border border-border-primary text-xs font-bold text-text-primary hover:border-brand-cobalt/40 cursor-pointer">{tr('Tạo mã mới', 'Create new codes')}</button>
      </div>}

      <div className={`${card} p-5 flex flex-col gap-3`}>
        <div className="text-sm font-extrabold text-text-primary">{tr('Cách đăng nhập', 'How you sign in')}</div>
        <ul className="space-y-2.5 text-xs text-text-primary">
          {session?.email && <li className="flex items-center gap-2 min-w-0"><Mail className="w-4 h-4 text-text-muted shrink-0" /><span className="truncate">{session.email}</span></li>}
          <li className="flex items-center gap-2"><Wallet className="w-4 h-4 text-text-muted shrink-0" />{walletCount ? tr(`${walletCount} ví đã liên kết`, `${walletCount} linked ${walletCount === 1 ? 'wallet' : 'wallets'}`) : tr('Chưa liên kết ví', 'No linked wallet')}</li>
          {data?.enabled && data.enabledAt && <li className="flex items-center gap-2"><CalendarCheck className="w-4 h-4 text-text-muted shrink-0" />{tr('Bật 2FA ngày', '2FA on since')} {new Date(data.enabledAt).toLocaleDateString(vn ? 'vi-VN' : 'en-US', { day: '2-digit', month: 'short', year: 'numeric' })}</li>}
        </ul>
        <button onClick={onOpenWallets} className="mt-auto self-start px-3.5 py-2 rounded-xl border border-border-primary text-xs font-bold text-text-primary hover:border-brand-cobalt/40 cursor-pointer">{tr('Quản lý ví', 'Manage wallets')}</button>
      </div>
    </div>

    {data?.enabled && <div className={`${card} p-5 flex flex-col sm:flex-row sm:items-center gap-3`}>
      <div className="flex-1">
        <p className="text-sm font-extrabold text-text-primary">{tr('Tắt xác thực 2 lớp', 'Turn off two-factor authentication')}</p>
        <p className="text-xs text-text-muted mt-0.5">{tr('Tài khoản sẽ kém an toàn hơn, và các thiết bị khác sẽ bị đăng xuất.', 'Your account becomes less safe, and your other devices are signed out.')}</p>
      </div>
      <button onClick={e => setDialog({ action: 'disable', from: e.currentTarget })} className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/40 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"><ShieldOff className="w-3.5 h-3.5" />{tr('Tắt 2FA', 'Turn off 2FA')}</button>
    </div>}

    {dialog && <CodeDialog action={dialog.action} from={dialog.from} lang={lang} onDone={refresh} onToast={onToast} onClose={() => setDialog(null)} />}
  </section>;
}

function CodeDialog({ action, from, lang, onDone, onToast, onClose }: { action: Action; from: HTMLElement; lang: 'VN' | 'EN'; onDone: () => Promise<unknown>; onToast: (m: string) => void; onClose: () => void }) {
  const tr = (a: string, b: string) => (lang === 'VN' ? a : b);
  const fieldId = useId();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState<string[] | null>(null);
  const disabling = action === 'disable';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || code.trim().length < 6) return;
    setBusy(true);
    setError('');
    try {
      if (disabling) {
        await totpDisable(code.trim());
        await onDone();
        onToast(tr('Đã tắt xác thực 2 lớp', 'Two-factor authentication is off'));
        onClose();
      } else {
        const out = await regenerateRecoveryCodes(code.trim());
        setFresh(out.recoveryCodes);
        await onDone();
      }
    } catch (err) {
      const known = err instanceof ApiError ? CODE_ERRORS[err.code] : undefined;
      setError(known ? known[lang] : errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  // The new codes appear only here: Escape or a stray click must not lose them.
  if (fresh) {
    return <Dialog title={tr('Mã khôi phục mới', 'New recovery codes')} onClose={() => undefined} returnFocusTo={from}
      actions={<button onClick={onClose} className={DIALOG_BTN.primary}>{tr('Tôi đã lưu mã', 'I have saved them')}</button>}>
      <p className="text-xs text-text-muted">{tr('Các mã cũ đã ngừng hoạt động. Hãy lưu những mã này ở nơi an toàn, chúng chỉ hiển thị lúc này.', 'Your old codes no longer work. Keep these somewhere safe, they are shown only now.')}</p>
      <RecoveryCodesList codes={fresh} lang={lang} />
    </Dialog>;
  }

  const formId = `${fieldId}-form`;
  return <Dialog title={disabling ? tr('Tắt xác thực 2 lớp?', 'Turn off two-factor authentication?') : tr('Tạo mã khôi phục mới?', 'Create new recovery codes?')} onClose={onClose} returnFocusTo={from}
    actions={<>
      <button onClick={onClose} className={DIALOG_BTN.cancel}>{tr('Hủy', 'Cancel')}</button>
      <button type="submit" form={formId} disabled={busy || code.trim().length < 6} className={`inline-flex items-center gap-1.5 ${disabling ? DIALOG_BTN.danger : DIALOG_BTN.primary}`}>
        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{disabling ? tr('Tắt 2FA', 'Turn off 2FA') : tr('Tạo mã mới', 'Create new codes')}
      </button>
    </>}>
    <p className="text-xs text-text-muted">{disabling
      ? tr('Đăng nhập sẽ không cần mã nữa, các mã khôi phục bị xóa và các thiết bị khác bị đăng xuất.', 'Sign-in will no longer need a code, your recovery codes are deleted and your other devices are signed out.')
      : tr('Tất cả mã khôi phục hiện tại sẽ ngừng hoạt động.', 'All your current recovery codes will stop working.')}</p>
    <form id={formId} onSubmit={submit} className="space-y-1.5">
      <label htmlFor={fieldId} className="block text-xs font-bold text-text-primary">{tr('Mã từ ứng dụng xác thực hoặc mã khôi phục', 'Code from your authenticator app, or a recovery code')}</label>
      <input id={fieldId} value={code} onChange={e => setCode(e.target.value)} maxLength={20} autoComplete="one-time-code" spellCheck={false}
        aria-invalid={!!error} aria-describedby={error ? `${fieldId}-error` : undefined}
        className="w-full px-3 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-sm font-mono text-text-primary outline-none focus:border-brand-cobalt" />
      {error && <p id={`${fieldId}-error`} role="alert" className="text-xs font-bold text-rose-600 dark:text-rose-400">{error}</p>}
    </form>
  </Dialog>;
}
