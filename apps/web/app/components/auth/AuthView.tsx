'use client';

// Real sign-in against user-service: email + password (with email OTP
// verification and TOTP MFA) or Sign-In with Ethereum through wagmi.
import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Loader2, Mail, ShieldCheck, Wallet, X } from 'lucide-react';
import { useAccount, useConnect, useSignMessage, useSwitchChain } from 'wagmi';

import { errorMessage } from '@/lib/api';
import { Session, legacyProfile, login, register, resendOtp, siweLogin, verifyEmail, verifyMfa } from '@/lib/session';
import { CHAIN } from '@/lib/wagmi';

export interface AuthUserData {
  email: string;
  fullName: string;
  isNewUser?: boolean;
  needsOnboarding?: boolean;
  walletAddress?: string;
  role?: 'client' | 'freelancer' | 'admin';
}

interface AuthViewProps {
  lang: 'VN' | 'EN';
  onBack: () => void;
  defaultMode?: 'login' | 'register';
  onAuthSuccess?: (user: AuthUserData) => void;
  isModal?: boolean;
}

type Step = 'login' | 'register' | 'otp' | 'mfa';

const inputCls =
  'w-full px-4 py-3 text-sm bg-bg-secondary border border-border-primary rounded-xl focus:border-blue-600 focus:outline-none text-text-primary';

export default function AuthView({ lang, onBack, defaultMode = 'login', onAuthSuccess, isModal = true }: AuthViewProps) {
  const vn = lang === 'VN';
  const tr = (a: string, b: string) => (vn ? a : b);
  const [tab, setTab] = useState<'email' | 'wallet'>('email');
  const [step, setStep] = useState<Step>(defaultMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  const [mfaToken, setMfaToken] = useState('');
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const { address, chainId, isConnected } = useAccount();
  const { connectAsync, connectors } = useConnect();
  const { switchChainAsync } = useSwitchChain();
  const { signMessageAsync } = useSignMessage();

  const done = (s: Session, fresh = isNew) => {
    const p = legacyProfile(s);
    onAuthSuccess?.({ ...p, role: p.role as AuthUserData['role'], isNewUser: fresh, needsOnboarding: fresh });
  };

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e, lang));
    } finally {
      setBusy(false);
    }
  }

  const doLogin = () =>
    run(async () => {
      try {
        const out = await login(email, password);
        if ('mfaToken' in out) {
          setMfaToken(out.mfaToken);
          setCode('');
          setStep('mfa');
        } else {
          done(out.session);
        }
      } catch (e) {
        // Registered but never verified: go straight to the OTP step.
        if ((e as { code?: string }).code === 'EMAIL_NOT_VERIFIED') {
          await resendOtp(email).catch(() => undefined);
          setCode('');
          setStep('otp');
          return;
        }
        throw e;
      }
    });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 'login') doLogin();
    if (step === 'register') {
      if (password.length < 10) return setError(tr('Mật khẩu tối thiểu 10 ký tự.', 'Password must be at least 10 characters.'));
      run(async () => {
        await register(email, password, displayName);
        setIsNew(true);
        setCode('');
        setStep('otp');
        setInfo(tr('Đã gửi mã 6 số tới email của bạn.', 'We sent a 6-digit code to your email.'));
      });
    }
    if (step === 'otp') {
      run(async () => {
        await verifyEmail(email, code);
        const out = await login(email, password);
        if ('mfaToken' in out) {
          setMfaToken(out.mfaToken);
          setCode('');
          setStep('mfa');
        } else {
          done(out.session);
        }
      });
    }
    if (step === 'mfa') run(async () => done(await verifyMfa(mfaToken, code)));
  };

  const walletLogin = () =>
    run(async () => {
      let addr = address;
      if (!isConnected || !addr) {
        const c = connectors[0];
        if (!c) throw new Error(tr('Không tìm thấy ví trình duyệt. Hãy cài MetaMask.', 'No browser wallet found. Install MetaMask.'));
        addr = (await connectAsync({ connector: c, chainId: CHAIN.id })).accounts[0];
      }
      if (chainId !== CHAIN.id) await switchChainAsync({ chainId: CHAIN.id });
      done(await siweLogin(addr, CHAIN.id, (message) => signMessageAsync({ message, account: addr })), false);
    });

  const title = {
    login: tr('Đăng nhập', 'Sign in'),
    register: tr('Tạo tài khoản', 'Create account'),
    otp: tr('Xác thực email', 'Verify your email'),
    mfa: tr('Xác thực 2 lớp', 'Two-factor authentication'),
  }[step];

  const card = (
    <motion.div
      initial={{ opacity: 0, scale: 0.96, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: 12 }}
      transition={{ duration: 0.22 }}
      className="w-full sm:max-w-md bg-bg-card border border-border-primary dark:border-white/10 rounded-t-[28px] sm:rounded-3xl shadow-2xl relative p-6 text-left"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-blue-500 via-[#0052FF] to-[#00D4B2] rounded-t-[28px] sm:rounded-t-3xl" />
      <button
        onClick={onBack}
        className="absolute top-4 right-4 w-8 h-8 rounded-full bg-bg-secondary border border-border-primary text-text-muted hover:text-text-primary flex items-center justify-center cursor-pointer"
        aria-label={tr('Đóng', 'Close')}
      >
        <X className="w-4 h-4" />
      </button>

      <h2 className="text-xl font-extrabold text-text-primary mt-2">{title}</h2>

      {(step === 'login' || step === 'register') && (
        <div className="grid grid-cols-2 gap-2 mt-5 p-1 rounded-xl bg-bg-secondary">
          {(['email', 'wallet'] as const).map((k) => (
            <button
              key={k}
              onClick={() => { setTab(k); setError(null); }}
              className={`py-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer ${tab === k ? 'bg-bg-card text-blue-600 shadow-sm' : 'text-text-muted'}`}
            >
              {k === 'email' ? <Mail className="w-4 h-4" /> : <Wallet className="w-4 h-4" />}
              {k === 'email' ? 'Email' : tr('Ví Web3', 'Web3 wallet')}
            </button>
          ))}
        </div>
      )}

      {tab === 'wallet' && (step === 'login' || step === 'register') ? (
        <div className="mt-5 space-y-4">
          <p className="text-xs text-text-muted">
            {tr(
              'Ký một thông điệp (EIP-4361) để đăng nhập — không tốn phí, không có giao dịch. Ví chưa liên kết sẽ tạo tài khoản mới.',
              'Sign a message (EIP-4361) to sign in — free, no transaction. An unlinked wallet creates a new account.',
            )}
          </p>
          <button
            onClick={walletLogin}
            disabled={busy}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
            {isConnected && address ? tr(`Ký với ${address.slice(0, 6)}…${address.slice(-4)}`, `Sign with ${address.slice(0, 6)}…${address.slice(-4)}`) : tr('Kết nối MetaMask', 'Connect MetaMask')}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
          {(step === 'login' || step === 'register') && (
            <>
              {step === 'register' && (
                <input className={inputCls} value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={100} placeholder={tr('Tên hiển thị', 'Display name')} autoComplete="name" />
              )}
              <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" autoComplete="email" required />
              <input
                className={inputCls}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={step === 'register' ? tr('Mật khẩu (≥ 10 ký tự)', 'Password (≥ 10 characters)') : tr('Mật khẩu', 'Password')}
                autoComplete={step === 'register' ? 'new-password' : 'current-password'}
                required
              />
            </>
          )}
          {(step === 'otp' || step === 'mfa') && (
            <>
              <p className="text-xs text-text-muted">
                {step === 'otp'
                  ? tr(`Nhập mã 6 số đã gửi tới ${email}.`, `Enter the 6-digit code sent to ${email}.`)
                  : tr('Nhập mã từ ứng dụng xác thực (hoặc mã khôi phục).', 'Enter the code from your authenticator app (or a recovery code).')}
              </p>
              <input
                className={`${inputCls} tracking-[0.5em] text-center font-mono`}
                value={code}
                onChange={(e) => setCode(step === 'otp' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value.trim().slice(0, 32))}
                inputMode={step === 'otp' ? 'numeric' : 'text'}
                autoComplete="one-time-code"
                autoFocus
              />
            </>
          )}

          {error && <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p>}
          {info && <p className="text-xs font-semibold text-emerald-600">{info}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {step === 'mfa' && <ShieldCheck className="w-4 h-4" />}
            {{ login: tr('Đăng nhập', 'Sign in'), register: tr('Đăng ký', 'Sign up'), otp: tr('Xác thực', 'Verify'), mfa: tr('Xác nhận', 'Confirm') }[step]}
          </button>

          <div className="text-xs text-text-muted text-center pt-1">
            {step === 'login' && (
              <button type="button" onClick={() => { setStep('register'); setError(null); }} className="font-extrabold text-blue-600 hover:underline cursor-pointer">
                {tr('Chưa có tài khoản? Đăng ký', 'No account? Sign up')}
              </button>
            )}
            {step === 'register' && (
              <button type="button" onClick={() => { setStep('login'); setError(null); }} className="font-extrabold text-blue-600 hover:underline cursor-pointer">
                {tr('Đã có tài khoản? Đăng nhập', 'Have an account? Sign in')}
              </button>
            )}
            {step === 'otp' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => run(async () => { await resendOtp(email); setInfo(tr('Đã gửi lại mã.', 'Code re-sent.')); })}
                className="font-extrabold text-blue-600 hover:underline cursor-pointer"
              >
                {tr('Gửi lại mã', 'Resend code')}
              </button>
            )}
          </div>
        </form>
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
        if (isModal && e.target === e.currentTarget) onBack();
      }}
    >
      {card}
    </div>
  );
}
