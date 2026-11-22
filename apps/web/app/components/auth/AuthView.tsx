'use client';

// Sign-in without a signup step (ADR-005): a wallet (MetaMask / OKX / Core,
// SIWE), or Google / GitHub / a 6-digit email code through Privy (ADR-010,
// state in PrivyLoginGate; wallets only when Privy is off). The first sign-in
// creates the account; TOTP-enabled accounts get the MFA step.
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Download, Loader2, Mail, ShieldCheck, Wallet, X } from 'lucide-react';
import { useAccount, useConnect, useSignMessage, useSwitchChain } from 'wagmi';

import { errorMessage } from '@/lib/api';
import type { LoginHandoff } from '@/lib/nav';
import { privyLogout } from '@/lib/privy';
import { Session, siweLogin, verifyMfa } from '@/lib/session';
import { CHAIN } from '@/lib/wagmi';
import { dropWalletParam, installedWalletProviders, LOGIN_WALLET_PARAM, pickWallets, SupportedWallet, urlWithWallet, walletFromUrl } from '@/lib/wallets';
import { rememberWalletBrand, type WalletBrand } from '@/lib/walletBrand';
import { useWalletDiscovery } from '@/lib/walletDiscovery';
import { CoreWalletLogo, MetaMaskLogo, OkxLogo } from '@/app/components/shared/WalletLogos';
import WalletOnlyView from '@/app/components/wallet/WalletOnlyView';
import WalletInstallGuide from '@/app/components/shared/WalletInstallGuide';
import { PrivyLoginContext } from './PrivyLoginGate';

import { toAuthUserData, type AuthUserData } from './authUserData';
export { toAuthUserData, type AuthUserData };

interface AuthViewProps {
  lang: 'VN' | 'EN';
  onBack: () => void;
  onAuthSuccess?: (user: AuthUserData) => void;
  isModal?: boolean;
  /**
   * Landing domain (ADR-039): takes the picked method to the workspace domain and returns
   * true; false means sign in right here.
   */
  onHandoff?: (h: LoginHandoff) => boolean;
  /** Workspace domain: the method picked on the landing domain, started once on open. */
  autoStart?: LoginHandoff | null;
}

type Step = 'email' | 'otp' | 'mfa';

const RESEND_COOLDOWN_S = 60;
// Keep a wallet prompt single-flight across closing/reopening the modal in this
// tab. Closing a React component does not cancel the extension's pending RPC.
let walletLoginInFlight = false;

const inputCls =
  'w-full px-4 py-3 text-sm bg-bg-secondary border border-border-primary rounded-xl focus:border-blue-600 focus:outline-none text-text-primary';
const primaryBtn =
  'w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer';
const rowBtn =
  'w-full flex items-center gap-3 p-3 rounded-xl border border-border-primary bg-bg-secondary hover:border-blue-600 text-left transition-colors disabled:opacity-50 cursor-pointer';

const walletLogo: Record<SupportedWallet['id'], React.ReactNode> = {
  metamask: <MetaMaskLogo className="w-7 h-7" />,
  okx: <OkxLogo className="w-7 h-7" />,
  core: <CoreWalletLogo className="w-7 h-7" />,
};

function GoogleIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden>
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.08H2.18C1.43 8.55 1 10.22 1 11.99s.43 3.44 1.18 4.91l3.66-2.8z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.08l3.66 2.8c.87-2.6 3.3-4.5 6.16-4.5z" fill="#EA4335" />
    </svg>
  );
}

function GithubIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
    </svg>
  );
}

export default function AuthView({ lang, onBack, onAuthSuccess, isModal = true, onHandoff, autoStart }: AuthViewProps) {
  const vn = lang === 'VN';
  const tr = (a: string, b: string) => (vn ? a : b);
  const privy = useContext(PrivyLoginContext);
  // Privy mounts with this modal (ADR-056): a login started before it is ready fails, and its stale-session
  // cleanup must finish first (D4).
  const privyStarting = !!privy && !privy.ready;
  const [tab, setTab] = useState<'wallet' | 'email'>('wallet');
  const [formStep, setStep] = useState<'email' | 'otp'>('email');
  // A wallet (SIWE) sign-in on a TOTP-enabled account; the Privy one lives in its context.
  const [walletMfaToken, setWalletMfaToken] = useState<string | null>(null);
  const pendingWalletBrand = useRef<{ address: string; brand: WalletBrand } | null>(null);
  const step: Step = privy?.status === 'mfa' || walletMfaToken ? 'mfa' : formStep;
  const restricted = privy?.status === 'restricted';
  const picking = step !== 'mfa' && !restricted;
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [busyKey, setBusy] = useState<string | null>(null);
  const actionInFlight = useRef(false);
  const busy = busyKey ?? (privy?.status === 'exchanging' ? 'verify' : null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  // The wallet whose install page was opened, or the one ?wallet= names after the guide's reload.
  const [installing, setInstalling] = useState<SupportedWallet | null>(() => walletFromUrl(LOGIN_WALLET_PARAM) ?? null);
  useEffect(() => dropWalletParam(LOGIN_WALLET_PARAM), []);
  useWalletDiscovery(installedWalletProviders);

  const { address, connector: activeConnector } = useAccount();
  const { connectAsync, connectors } = useConnect();
  const { switchChainAsync } = useSwitchChain();
  const { signMessageAsync } = useSignMessage();
  const wallets = pickWallets(connectors);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const mfaPending = step === 'mfa';
  const close = useCallback(() => {
    // Closing the TOTP step abandons the half-done Privy login; closing wallet-only
    // mode ends it too, or the next person on this computer gets Export key.
    if (mfaPending || restricted) void privyLogout();
    pendingWalletBrand.current = null;
    onBack();
  }, [mfaPending, restricted, onBack]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  const done = (s: Session) => onAuthSuccess?.(toAuthUserData(s));

  async function run(key: string, fn: () => Promise<void>) {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    setBusy(key);
    setError(null);
    setInfo(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e, lang));
    } finally {
      actionInFlight.current = false;
      setBusy(null);
    }
  }

  const walletLogin = (w: SupportedWallet, connector: (typeof connectors)[number]) =>
    run(w.id, async () => {
      if (onHandoff?.({ method: w.id })) return;
      if (walletLoginInFlight) throw Object.assign(new Error('Wallet request pending'), { code: -32002 });
      walletLoginInFlight = true;
      pendingWalletBrand.current = null;
      try {
        let addr = activeConnector?.id === connector.id ? address : undefined;
        if (!addr) {
          const res = await connectAsync({ connector, chainId: CHAIN.id });
          addr = res.accounts[0];
          if (res.chainId !== CHAIN.id) await switchChainAsync({ connector, chainId: CHAIN.id });
        } else {
          await switchChainAsync({ connector, chainId: CHAIN.id });
        }
        const account = addr;
        const out = await siweLogin(account, CHAIN.id, (message) => signMessageAsync({ message, account, connector }), w.id);
        if ('mfaToken' in out) {
          pendingWalletBrand.current = { address: account, brand: w.id };
          setCode('');
          setWalletMfaToken(out.mfaToken);
        } else {
          rememberWalletBrand(out.session.accountId, account, w.id);
          done(out.session);
        }
      } finally {
        walletLoginInFlight = false;
      }
    });

  const sendCode = (to = email.trim()) =>
    run('send', async () => {
      if (!/^\S+@\S+\.\S+$/.test(to)) throw new Error(tr('Email không hợp lệ.', 'Invalid email address.'));
      if (onHandoff?.({ method: 'email', email: to })) return;
      await privy?.sendEmailCode(to);
      setCode('');
      setStep('otp');
      setCooldown(RESEND_COOLDOWN_S);
      setInfo(tr(`Đã gửi mã 6 số tới ${to}.`, `We sent a 6-digit code to ${to}.`));
    });

  const oauthLogin = (p: 'google' | 'github') =>
    run(p, async () => {
      if (onHandoff?.({ method: p })) return;
      await (p === 'google' ? privy?.loginWithGoogle() : privy?.loginWithGithub());
    });

  // Started once, as soon as what it needs is there: the Privy SDK, or the wallet's connector.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    const m = autoStart.method;
    if (m === 'google' || m === 'github' || m === 'email') {
      if (!privy?.ready) return;
      autoStarted.current = true;
      if (m === 'email') {
        // Once, from a URL read after mount: the form shows the address the code went to.
        /* eslint-disable react-hooks/set-state-in-effect */
        setTab('email');
        setEmail(autoStart.email);
        /* eslint-enable react-hooks/set-state-in-effect */
        void sendCode(autoStart.email);
      } else void oauthLogin(m);
      return;
    }
    const pick = wallets.find((c) => c.wallet.id === m && c.connector);
    if (!pick?.connector) return; // its extension may still be announcing itself
    autoStarted.current = true;
    void walletLogin(pick.wallet, pick.connector);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reruns until it has started once
  }, [autoStart, privy?.ready, connectors]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 'email') sendCode();
    // Signs in to Privy only: PrivyLoginGate then exchanges it for a Prova session.
    if (step === 'otp') run('verify', async () => { await privy?.verifyEmailCode(code); setCode(''); });
    if (step === 'mfa') run('verify', async () => {
      const session = await verifyMfa(walletMfaToken ?? privy?.mfaToken ?? '', code);
      const observed = pendingWalletBrand.current;
      if (walletMfaToken && observed) rememberWalletBrand(session.accountId, observed.address, observed.brand);
      pendingWalletBrand.current = null;
      done(session);
    });
  };

  const title = restricted
    ? tr('Chế độ chỉ ví', 'Wallet-only mode')
    : step === 'mfa'
      ? tr('Xác thực 2 lớp', 'Two-factor authentication')
      : tr('Đăng nhập Prova', 'Sign in to Prova');

  const shownError = error ?? privy?.error;
  const errorAlert = shownError && (
    <>
      <p role="alert" className="text-xs font-semibold text-rose-600">{shownError}</p>
      {/* Privy's captcha stays failed until the page reloads; the automatic reloads are used up (captchaRetry.ts). */}
      {privy?.captchaStuck && (
        <button type="button" onClick={privy.reloadCaptcha} className={`${rowBtn} justify-center`}>
          {tr('Tải lại xác minh', 'Reload verification')}
        </button>
      )}
    </>
  );

  const card = (
    <motion.div
      initial={{ opacity: 0, scale: 0.96, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: 12 }}
      transition={{ duration: 0.22 }}
      className="w-full sm:max-w-md max-h-[92dvh] overflow-y-auto bg-bg-card border border-border-primary dark:border-white/10 rounded-t-[28px] sm:rounded-3xl shadow-2xl relative p-6 text-left"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-blue-500 via-[#0052FF] to-[#00D4B2] rounded-t-[28px] sm:rounded-t-3xl" />
      <button
        onClick={close}
        className="absolute top-4 right-4 w-8 h-8 rounded-full bg-bg-secondary border border-border-primary text-text-muted hover:text-text-primary flex items-center justify-center cursor-pointer"
        aria-label={tr('Đóng', 'Close')}
      >
        <X className="w-4 h-4" />
      </button>

      <h2 className="text-xl font-extrabold text-text-primary mt-2">{title}</h2>
      {picking && (
        <p className="text-xs text-text-muted mt-1">
          {tr('Không cần đăng ký — lần đầu đăng nhập sẽ tự tạo tài khoản.', 'No signup needed — your first sign-in creates the account.')}
        </p>
      )}

      {picking && privy && (
        <div className="grid grid-cols-2 gap-2 mt-5 p-1 rounded-xl bg-bg-secondary">
          {(['wallet', 'email'] as const).map((k) => (
            <button
              key={k}
              onClick={() => { setTab(k); setError(null); setInfo(null); }}
              className={`py-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer ${tab === k ? 'bg-bg-card text-blue-600 shadow-sm' : 'text-text-muted'}`}
            >
              {k === 'email' ? <Mail className="w-4 h-4" /> : <Wallet className="w-4 h-4" />}
              {k === 'email' ? 'Email' : tr('Ví Web3', 'Web3 wallet')}
            </button>
          ))}
        </div>
      )}

      {restricted ? (
        <WalletOnlyView lang={lang} onLogout={onBack} />
      ) : tab === 'wallet' && step !== 'mfa' ? (
        <div className="mt-5 space-y-2">
          {wallets.map(({ wallet: w, connector }) =>
            connector ? (
              <button key={w.id} onClick={() => walletLogin(w, connector)} disabled={!!busy} className={rowBtn}>
                {walletLogo[w.id]}
                <span className="flex-1 text-sm font-extrabold text-text-primary">{w.name}</span>
                {busy === w.id ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                ) : (
                  <span className="text-[10px] font-bold uppercase text-emerald-600">{tr('Đã cài', 'Detected')}</span>
                )}
              </button>
            ) : (
              <a key={w.id} href={w.installUrl} target="_blank" rel="noopener noreferrer" className={rowBtn}
                onClick={event => {
                  const fresh = pickWallets(connectors).find(choice=>choice.wallet.id===w.id)?.connector;
                  if (fresh) { event.preventDefault(); void walletLogin(w,fresh); return; }
                  if (installing?.id===w.id) { event.preventDefault(); window.dispatchEvent(new Event('eip6963:requestProvider')); return; }
                  setInstalling(w);
                }}>
                {walletLogo[w.id]}
                <span className="flex-1 text-sm font-extrabold text-text-primary">{w.name}</span>
                <span className="text-[10px] font-bold uppercase text-text-muted inline-flex items-center gap-1">
                  <Download className="w-3.5 h-3.5" /> {installing?.id===w.id ? tr('Đang chờ ví', 'Waiting for wallet') : tr('Cài đặt', 'Install')}
                </span>
              </a>
            ),
          )}
          {errorAlert}
          {/* Only on the wallet picker, so never in the middle of the TOTP step. */}
          {installing && !wallets.find(choice=>choice.wallet.id===installing.id)?.connector &&
            <WalletInstallGuide wallet={installing} reloadHref={urlWithWallet(LOGIN_WALLET_PARAM, installing)} lang={lang} />}
          <p className="text-[11px] text-text-muted">
            {tr('Cài tiện ích ví, tạo hoặc mở khóa ví, rồi quay lại Prova. Trạng thái tự cập nhật khi ví kết nối với trang; sau đó chọn ví và ký thông điệp để đăng nhập.', 'Install the extension, create or unlock your wallet, then return to Prova. Its status updates when the wallet becomes available; select it and sign a message to log in.')}
          </p>
          <p className="text-[11px] text-text-muted pt-1">
            {tr(
              'Ký một thông điệp (EIP-4361) trên Avalanche — miễn phí, không có giao dịch.',
              'Sign a message (EIP-4361) on Avalanche — free, no transaction.',
            )}
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
          {step === 'email' && (
            <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" autoComplete="email" autoFocus required />
          )}
          {(step === 'otp' || step === 'mfa') && (
            <>
              {step === 'mfa' && (
                <p className="text-xs text-text-muted">
                  {tr('Nhập mã từ ứng dụng xác thực (hoặc mã khôi phục).', 'Enter the code from your authenticator app (or a recovery code).')}
                </p>
              )}
              <input
                className={`${inputCls} tracking-[0.5em] text-center font-mono text-lg`}
                value={code}
                onChange={(e) => setCode(step === 'otp' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value.trim().slice(0, 32))}
                inputMode={step === 'otp' ? 'numeric' : 'text'}
                autoComplete="one-time-code"
                aria-label={tr('Mã xác thực', 'Verification code')}
                autoFocus
              />
            </>
          )}

          {errorAlert}
          {info && <p className="text-xs font-semibold text-emerald-600">{info}</p>}

          <button type="submit" disabled={!!busy || (step !== 'mfa' && privyStarting) || (step === 'otp' && code.length !== 6)} className={primaryBtn}>
            {(busy === 'send' || busy === 'verify') && <Loader2 className="w-4 h-4 animate-spin" />}
            {step === 'mfa' && <ShieldCheck className="w-4 h-4" />}
            {{ email: tr('Gửi mã đăng nhập', 'Send login code'), otp: tr('Đăng nhập', 'Sign in'), mfa: tr('Xác nhận', 'Confirm') }[step]}
          </button>

          {step === 'otp' && (
            <div className="flex items-center justify-between text-xs">
              <button type="button" onClick={() => { setStep('email'); setError(null); setInfo(null); }} className="inline-flex items-center gap-1 font-bold text-text-muted hover:text-text-primary cursor-pointer">
                <ArrowLeft className="w-3.5 h-3.5" /> {tr('Đổi email', 'Change email')}
              </button>
              <button type="button" disabled={!!busy || cooldown > 0} onClick={() => sendCode()}className="font-extrabold text-blue-600 hover:underline disabled:text-text-muted disabled:no-underline cursor-pointer">
                {cooldown > 0 ? tr(`Gửi lại sau ${cooldown}s`, `Resend in ${cooldown}s`) : tr('Gửi lại mã', 'Resend code')}
              </button>
            </div>
          )}
        </form>
      )}

      {picking && privy && (
        <>
          <div className="flex items-center gap-3 my-5 text-[11px] font-bold uppercase text-text-muted">
            <span className="flex-1 h-px bg-border-primary" />
            {tr('hoặc', 'or')}
            <span className="flex-1 h-px bg-border-primary" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {([['google', 'Google', <GoogleIcon key="g" />], ['github', 'GitHub', <GithubIcon key="gh" />]] as const).map(([p, label, icon]) => (
              <button key={p} onClick={() => oauthLogin(p)} disabled={!!busy || privyStarting} className={`${rowBtn} justify-center`}>
                {busy === p ? <Loader2 className="w-5 h-5 animate-spin" /> : icon}
                <span className="text-sm font-extrabold text-text-primary">{label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </motion.div>
  );

  return (
    <div
      className={
        isModal
          ? 'fixed inset-0 z-[100] bg-[#0A2540]/65 dark:bg-black/80 backdrop-blur-md flex flex-col justify-end sm:justify-center items-center p-0 sm:p-4'
          : 'w-full min-h-[calc(100vh-140px)] py-6 px-4 flex items-center justify-center'
      }
      onClick={(e) => {
        if (isModal && e.target === e.currentTarget) close();
      }}
    >
      {card}
    </div>
  );
}
