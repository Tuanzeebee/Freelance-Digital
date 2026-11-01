"use client";

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ShieldCheck, 
  Download, 
  Smartphone, 
  Info,  
  ArrowRight,
  KeyRound,
  Check
} from 'lucide-react';

import { ApiError, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { pendingTotpSetup, totpConfirm } from '@/lib/twofa';

import RecoveryCodesList from './RecoveryCodesList';

interface TwoFactorAuthViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  isEmbedded?: boolean;
  /** 2FA just turned on; the recovery codes are still on screen. */
  onEnabled?: () => void;
  /** The user has dealt with the recovery codes. */
  onDone?: () => void;
}

export default function TwoFactorAuthView({ lang = 'VN', isEmbedded = false, onEnabled, onDone }: TwoFactorAuthViewProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1); // 1: QR & Install, 2: Enter Code, 3: Success
  const [totpCode, setTotpCode] = useState<string[]>(['', '', '', '', '', '']);
  const [errorMsg, setErrorMsg] = useState('');
  const [setup, setSetup] = useState<{ otpauthUrl: string; qrPngBase64: string } | null>(null);
  const [setupError, setSetupError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [alreadyOn, setAlreadyOn] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const accountId = useSession()?.accountId ?? '';

  // Shares one pending secret across remounts and copies: a second setup call would invalidate the QR already scanned
  useEffect(() => {
    let live = true;
    pendingTotpSetup(accountId)
      .then((r) => live && setSetup(r))
      .catch((e) => {
        if (!live) return;
        if (e instanceof ApiError && e.code === 'TOTP_ALREADY_ENABLED') setAlreadyOn(true);
        else setSetupError(errorMessage(e, lang));
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a language change must not restart enrolment
  }, [accountId, attempt]);

  // The base32 secret for apps that cannot scan, taken from the otpauth URL
  const secret = setup ? new URL(setup.otpauthUrl).searchParams.get('secret') : null;

  const t = {
    VN: {
      title: "Xác thực 2 lớp (2FA)",
      desc: "Tăng cường bảo mật cho tài khoản của bạn bằng xác thực 2 lớp.",
      step1: "Chọn ứng dụng",
      step2: "Quét mã QR",
      step3: "Xác minh & Kích hoạt",
      stepIntro: "Bước 1: Chọn ứng dụng xác thực",
      stepIntroDesc: "Bạn có thể dùng bất kỳ ứng dụng xác thực nào hỗ trợ TOTP, kể cả app Mật khẩu trên iPhone (iOS 18 trở lên). Nếu chưa có, hãy cài một ứng dụng gợi ý bên dưới.",
      suggestedApps: "Ứng dụng gợi ý",
      stepQr: "Bước 2: Quét mã QR",
      stepQrDesc: "Mở ứng dụng và quét mã QR bên dưới để thêm tài khoản Prova.",
      totpNotice: "TOTP (Time-based One-Time Password) là một phương thức xác thực an toàn dựa trên thời gian thực.",
      cannotScan: "Không quét được mã? Nhập khóa:",
      continue: "Tiếp tục",
      enterCodeTitle: "Nhập mã xác thực",
      enterCodeDesc: "Vui lòng nhập mã 6 chữ số từ ứng dụng Authenticator của bạn để hoàn tất.",
      verifyBtn: "Xác minh & Kích hoạt",
      loadingQr: "Đang tạo mã QR...",
      retry: "Thử lại",
      alreadyOn: "2FA đã được bật trên tài khoản này.",
      recoveryTitle: "Mã khôi phục",
      recoveryDesc: "Lưu các mã này ở nơi an toàn. Mỗi mã dùng được một lần và chỉ hiển thị lúc này.",
      copy: "Sao chép mã khôi phục",
      doneBtn: "Tôi đã lưu mã khôi phục",
      successTitle: "Đã kích hoạt 2FA thành công!",
      successDesc: "Tài khoản của bạn hiện đã được bảo vệ tối đa với lớp xác thực 2FA thời gian thực.",
      backBtn: "Quay lại"
    },
    EN: {
      title: "2-Factor Authentication (2FA)",
      desc: "Strengthen your account security by activating two-factor authentication.",
      step1: "Choose App",
      step2: "Scan QR Code",
      step3: "Verify & Activate",
      stepIntro: "Step 1: Choose an Authenticator App",
      stepIntroDesc: "You can use any authenticator app that supports TOTP, including the Passwords app on iPhone (iOS 18 or later). If you do not have one, install a suggested app below.",
      suggestedApps: "Suggested apps",
      stepQr: "Step 2: Scan QR Code",
      stepQrDesc: "Open your app and scan the QR code below to bind Prova account.",
      totpNotice: "TOTP (Time-based One-Time Password) is a secure, time-based dynamic verification protocol.",
      cannotScan: "Cannot scan the code? Enter the key:",
      continue: "Continue",
      enterCodeTitle: "Enter Verification Code",
      enterCodeDesc: "Please input the 6-digit code shown in your Authenticator app.",
      verifyBtn: "Verify & Enable",
      loadingQr: "Generating QR code...",
      retry: "Retry",
      alreadyOn: "2FA is already active on this account.",
      recoveryTitle: "Recovery codes",
      recoveryDesc: "Keep these codes somewhere safe. Each works once and they are shown only now.",
      copy: "Copy recovery codes",
      doneBtn: "I have saved my recovery codes",
      successTitle: "2FA Enabled Successfully!",
      successDesc: "Your Prova account is now cryptographically fortified with real-time TOTP.",
      backBtn: "Back"
    }
  }[lang];

  const apps = [
    {
      name: "Google Authenticator",
      platform: "Android / iOS",
      color: "bg-blue-50 dark:bg-blue-950/20 text-blue-600 border-blue-100 dark:border-blue-900/35",
      logo: (
        <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shadow-sm shrink-0 border border-slate-100">
          <svg className="w-5 h-5" viewBox="0 0 24 24">
            <path fill="#EA4335" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
          </svg>
        </div>
      )
    },
    {
      name: "Microsoft Authenticator",
      platform: "Android / iOS",
      color: "bg-teal-50 dark:bg-teal-950/20 text-teal-600 border-teal-100 dark:border-teal-900/35",
      logo: (
        <div className="w-8 h-8 rounded-lg bg-[#00A4EF] flex items-center justify-center shadow-sm shrink-0">
          <ShieldCheck className="w-5 h-5 text-white" />
        </div>
      )
    },
    {
      name: "Authy",
      platform: "Android / iOS",
      color: "bg-rose-50 dark:bg-rose-950/20 text-rose-600 border-rose-100 dark:border-rose-900/35",
      logo: (
        <div className="w-8 h-8 rounded-lg bg-[#E3120B] flex items-center justify-center shadow-sm shrink-0">
          <Smartphone className="w-5 h-5 text-white" />
        </div>
      )
    }
  ];

  const handleInputChange = (value: string, index: number) => {
    if (isNaN(Number(value))) return;
    const newCode = [...totpCode];
    newCode[index] = value;
    setTotpCode(newCode);

    // Auto-focus next input
    if (value !== '' && index < 5) {
      const nextInput = document.getElementById(`totp-${index + 1}`);
      nextInput?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === 'Backspace' && totpCode[index] === '' && index > 0) {
      const prevInput = document.getElementById(`totp-${index - 1}`);
      prevInput?.focus();
    }
  };

  const verifyCode = async () => {
    const fullCode = totpCode.join('');
    if (fullCode.length < 6 || verifying) return;
    setVerifying(true);
    try {
      const out = await totpConfirm(fullCode);
      setErrorMsg('');
      setRecoveryCodes(out.recoveryCodes);
      setStep(3);
      onEnabled?.();
    } catch (e) {
      setErrorMsg(errorMessage(e, lang));
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ---------------- TITLE HEADER ---------------- */}
      {!isEmbedded && (
        <div className="text-left flex items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
                {t.title}
              </h1>
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium mt-1">
              {t.desc}
            </p>
          </div>
        </div>
      )}

      {/* ---------------- STEP TIMELINE STATUS BAR ---------------- */}
      <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 p-4 rounded-2xl flex items-center justify-between max-w-3xl mx-auto shadow-[0_2px_12px_rgba(0,0,0,0.01)]">
        {/* Step 1 indicator */}
        <div className="flex items-center gap-2">
          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold ${
            step >= 1 ? 'bg-brand-cobalt text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
          }`}>1</span>
          <span className={`text-[11px] font-extrabold hidden sm:inline ${
            step >= 1 ? 'text-slate-800 dark:text-slate-200' : 'text-slate-400'
          }`}>{t.step1}</span>
        </div>

        <div className="flex-1 h-0.5 mx-4 bg-slate-100 dark:bg-slate-800 relative">
          <div className={`absolute top-0 left-0 h-full bg-brand-cobalt transition-all duration-300 ${
            step === 1 ? 'w-1/3' : step === 2 ? 'w-2/3' : 'w-full'
          }`} />
        </div>

        {/* Step 2 indicator */}
        <div className="flex items-center gap-2">
          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold ${
            step >= 2 ? 'bg-brand-cobalt text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
          }`}>2</span>
          <span className={`text-[11px] font-extrabold hidden sm:inline ${
            step >= 2 ? 'text-slate-800 dark:text-slate-200' : 'text-slate-400'
          }`}>{t.step2}</span>
        </div>

        <div className="flex-1 h-0.5 mx-4 bg-slate-100 dark:bg-slate-800" />

        {/* Step 3 indicator */}
        <div className="flex items-center gap-2">
          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold ${
            step >= 3 ? 'bg-brand-cobalt text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
          }`}>3</span>
          <span className={`text-[11px] font-extrabold hidden sm:inline ${
            step >= 3 ? 'text-slate-800 dark:text-slate-200' : 'text-slate-400'
          }`}>{t.step3}</span>
        </div>
      </div>

      {/* ---------------- MAIN CONTENT ---------------- */}
      <AnimatePresence mode="wait">
        {step === 1 && (
          <motion.div
            key="step-setup"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            {/* Step 1: Apps Download */}
            <div className="lg:col-span-6 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-3xl p-5 sm:p-6 flex flex-col justify-between shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-sans flex items-center gap-2">
                  <span className="w-1.5 h-3 bg-[#0052FF] rounded-full" />
                  {t.stepIntro}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-1.5 mb-6">
                  {t.stepIntroDesc}
                </p>

                {/* Suggested apps: any TOTP app works */}
                <p className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 text-left mb-2.5">{t.suggestedApps}</p>
                <div className="space-y-3">
                  {apps.map((app) => (
                    <div 
                      key={app.name}
                      className="p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/50 dark:bg-[#161D2E]/40 flex items-center justify-between group hover:border-[#0052FF]/20 dark:hover:border-blue-900/50 transition-all duration-200"
                    >
                      <div className="flex items-center gap-3">
                        {app.logo}
                        <div className="text-left">
                          <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 font-sans">{app.name}</p>
                          <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 mt-0.5">{app.platform}</p>
                        </div>
                      </div>
                      <button className="p-2 bg-white dark:bg-[#20293A] text-slate-500 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80 rounded-xl group-hover:text-[#0052FF] dark:group-hover:text-blue-400 group-hover:border-[#0052FF]/20 hover:scale-105 active:scale-95 transition-all cursor-pointer">
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Info notice at bottom of app downloads column */}
              <div className="p-4 rounded-2xl bg-[#0052FF]/5 dark:bg-blue-950/10 border border-[#0052FF]/10 dark:border-blue-900/30 flex gap-3 text-left mt-8">
                <Info className="w-4.5 h-4.5 text-[#0052FF] dark:text-blue-400 shrink-0 mt-0.5" />
                <p className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t.totpNotice}
                </p>
              </div>
            </div>

            {/* Step 2: QR Scan */}
            <div className="lg:col-span-6 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-3xl p-5 sm:p-6 flex flex-col justify-between shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-center">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-sans flex items-center justify-center gap-2">
                  <span className="w-1.5 h-3 bg-[#0052FF] rounded-full" />
                  {t.stepQr}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-1.5 mb-6">
                  {t.stepQrDesc}
                </p>

                {/* QR Code Container with nice visual design */}
                <div className="relative w-48 h-48 mx-auto bg-slate-50 dark:bg-[#161D2E] p-4.5 rounded-2.5xl border border-slate-200 dark:border-slate-800 shadow-inner flex items-center justify-center group">
                  {/* Subtle decorative target corners */}
                  <div className="absolute top-3 left-3 w-4 h-4 border-t-2 border-l-2 border-[#0052FF] rounded-tl-md" />
                  <div className="absolute top-3 right-3 w-4 h-4 border-t-2 border-r-2 border-[#0052FF] rounded-tr-md" />
                  <div className="absolute bottom-3 left-3 w-4 h-4 border-b-2 border-l-2 border-[#0052FF] rounded-bl-md" />
                  <div className="absolute bottom-3 right-3 w-4 h-4 border-b-2 border-r-2 border-[#0052FF] rounded-br-md" />

                  {setup ? (
                    <img
                      src={'data:image/png;base64,' + setup.qrPngBase64}
                      alt="TOTP QR"
                      className="relative w-full h-full rounded-xl bg-white p-2.5 object-contain"
                    />
                  ) : (
                    <p className="text-[11px] font-bold text-slate-400">{setupError || alreadyOn ? '—' : t.loadingQr}</p>
                  )}
                </div>

                {secret && (
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-4 break-all">
                    {t.cannotScan} <span className="font-mono text-slate-800 dark:text-slate-200 select-all">{secret}</span>
                  </p>
                )}
                {alreadyOn && (
                  <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-4">{t.alreadyOn}</p>
                )}
                {setupError && (
                  <div className="mt-4">
                    <p className="text-[11px] font-bold text-rose-500 bg-rose-50 dark:bg-rose-950/20 py-1.5 px-3 rounded-lg border border-rose-100 dark:border-rose-900/30">
                      {setupError}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSetupError('');
                        setAttempt((n) => n + 1);
                      }}
                      className="mt-2 text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {t.retry}
                    </button>
                  </div>
                )}
              </div>

              {/* Tiếp tục button */}
              <button 
                onClick={() => setStep(2)}
                disabled={!setup}
                className="w-full mt-8 py-3 bg-brand-cobalt hover:bg-[#0042D0] disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold rounded-2xl text-xs tracking-wider transition-all shadow-md shadow-[#0052FF]/15 cursor-pointer flex items-center justify-center gap-2"
              >
                <span>{t.continue}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div
            key="step-enter-code"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="max-w-md mx-auto bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-md text-center"
          >
            <div className="w-12 h-12 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center mx-auto mb-4">
              <KeyRound className="w-6 h-6" />
            </div>

            <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-sans">
              {t.enterCodeTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-1">
              {t.enterCodeDesc}
            </p>

            {/* Code Inputs Group */}
            <div className="flex items-center justify-center gap-2.5 my-6">
              {totpCode.map((digit, idx) => (
                <input
                  key={idx}
                  id={`totp-${idx}`}
                  type="text"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleInputChange(e.target.value, idx)}
                  onKeyDown={(e) => handleKeyDown(e, idx)}
                  className="w-11 h-13 text-center text-lg font-extrabold font-heading rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1C2534] text-slate-900 dark:text-white outline-none focus:border-[#0052FF] focus:bg-white dark:focus:bg-[#121824] transition-all"
                />
              ))}
            </div>

            {/* Error Message */}
            {errorMsg && (
              <p className="text-[11px] font-bold text-rose-500 mb-4 bg-rose-50 dark:bg-rose-950/20 py-1.5 px-3 rounded-lg border border-rose-100 dark:border-rose-900/30">
                {errorMsg}
              </p>
            )}

            {/* Action buttons */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => setStep(1)}
                className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold rounded-xl transition-all cursor-pointer"
              >
                {t.backBtn}
              </button>
              <button
                onClick={verifyCode}
                className="flex-[2] py-3 bg-brand-cobalt hover:bg-[#0042D0] text-white text-xs font-extrabold rounded-xl transition-all shadow-md shadow-[#0052FF]/10 cursor-pointer"
              >
                {t.verifyBtn}
              </button>
            </div>
          </motion.div>
        )}

        {step === 3 && (
          <motion.div
            key="step-success"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="max-w-md mx-auto bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-8 shadow-md text-center"
          >
            <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4.5 scale-110">
              <Check className="w-8 h-8 stroke-[3]" />
            </div>

            <h3 className="text-lg font-extrabold text-slate-900 dark:text-white font-sans">
              {t.successTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-bold leading-relaxed mt-2.5">
              {t.successDesc}
            </p>

            <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200 mt-6">{t.recoveryTitle}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-bold mt-1">{t.recoveryDesc}</p>
            <div className="mt-4">
              <RecoveryCodesList codes={recoveryCodes} lang={lang} />
            </div>
            {onDone && (
              <button onClick={onDone} className="w-full mt-3 py-3 bg-brand-cobalt hover:opacity-90 text-white text-xs font-extrabold rounded-xl transition-all cursor-pointer">
                {t.doneBtn}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
