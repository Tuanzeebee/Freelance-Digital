"use client";

import React, { useState } from 'react';
import { 
  Mail, 
  CheckCircle2, 
  ShieldAlert, 
  Lock, 
  Key, 
  CornerDownLeft, 
  RefreshCw 
} from 'lucide-react';

interface ForgotPasswordViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onBack?: () => void;
  onSuccess?: (email: string) => void;
}

export default function ForgotPasswordView({ lang, onBack, onSuccess }: ForgotPasswordViewProps) {
  const isVN = lang === 'VN';
  const [email, setEmail] = useState('');
  const [sentStatus, setSentStatus] = useState<'idle' | 'loading' | 'done'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg(isVN ? "Vui lòng nhập địa chỉ email hợp lệ!" : "Please enter a valid email address!");
      return;
    }

    setErrorMsg('');
    setSentStatus('loading');
    
    // Simulate API mail dispatcher
    setTimeout(() => {
      setSentStatus('done');
      if (onSuccess) {
        onSuccess(email);
      }
    }, 2000);
  };

  return (
    <div className="w-full max-w-5xl mx-auto bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-2xl transition-colors duration-300">
      
      {/* Outer grid split: 50% Visual stage, 50% Form stage */}
      <div className="grid grid-cols-1 md:grid-cols-12 min-h-[500px]">
        
        {/* Left Side: 3D Lock Visual Stage (styled beautifully using gradient and pure CSS) */}
        <div className="md:col-span-6 bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#0F172A] p-8 flex flex-col justify-between relative overflow-hidden select-none">
          {/* Grid ambient mesh background glow effect */}
          <div className="absolute top-1/4 left-1/4 w-72 h-72 bg-indigo-500/10 dark:bg-indigo-500/15 rounded-full blur-[100px] pointer-events-none" />
          <div className="absolute bottom-1/4 right-1/4 w-60 h-60 bg-blue-500/10 dark:bg-blue-500/15 rounded-full blur-[100px] pointer-events-none" />

          {/* Logo element */}
          <div className="flex items-center gap-2 z-10 self-start">
            <div className="w-6 h-6 rounded-lg bg-indigo-500 flex items-center justify-center font-bold text-white text-xs">
              P
            </div>
            <span className="text-xs font-bold tracking-widest text-slate-300 font-mono">Prova</span>
          </div>

          {/* Core Lock Graphic */}
          <div className="my-auto py-10 flex flex-col items-center justify-center z-10 text-center relative">
            
            {/* Animated Glow Circle */}
            <div className="absolute w-60 h-60 rounded-full border border-indigo-500/15 dark:border-indigo-500/20 animate-pulse flex items-center justify-center">
              <div className="w-48 h-48 rounded-full border border-indigo-500/20 dark:border-indigo-500/30 border-dashed" />
            </div>

            {/* Glowing Lock base & Key element */}
            <div className="relative flex items-center justify-center w-36 h-36">
              {/* Lock base representation with pure CSS & Lucide icons */}
              <div className="w-24 h-24 rounded-3xl bg-gradient-to-tr from-indigo-600 to-blue-500 p-0.5 shadow-2xl flex items-center justify-center transform animate-bounce duration-1000">
                <div className="w-full h-full rounded-[22px] bg-[#0F172A] flex items-center justify-center relative">
                  <Lock className="w-10 h-10 text-indigo-400" />
                  
                  {/* Lock Keyhole details */}
                  <div className="absolute bottom-4 w-2 h-4 bg-slate-900 rounded-full border border-slate-800" />
                </div>
              </div>

              {/* Little Floating Key representation */}
              <div className="absolute top-0 right-0 transform translate-x-3 -translate-y-3 p-2 bg-indigo-500 text-white rounded-xl shadow-lg border border-indigo-400/30 animate-pulse">
                <Key className="w-5 h-5" />
              </div>
            </div>

            <div className="mt-8 space-y-2">
              <h3 className="text-lg font-extrabold text-white tracking-tight">
                {isVN ? "Bảo mật tài khoản của bạn" : "Secure Account Lockout"}
              </h3>
              <p className="text-xs text-slate-400 max-w-[280px] leading-relaxed mx-auto">
                {isVN 
                  ? "Hệ thống sử dụng mật mã mã hóa đầu cuối bảo vệ an toàn tuyệt đối khóa ví và tài sản." 
                  : "We leverage enterprise-grade security protocols to safeguard your keys and escrow holdings."
                }
              </p>
            </div>

          </div>

          {/* Bottom Security Footer */}
          <div className="z-10 flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
            <span>Security Grade:</span>
            <span className="text-emerald-400 font-extrabold">A+ Audit Standard</span>
          </div>

        </div>

        {/* Right Side: Form Container Stage */}
        <div className="md:col-span-6 p-6 md:p-10 flex flex-col justify-center">
          
          <div className="max-w-sm w-full mx-auto space-y-6">
            
            {/* Form Header */}
            <div className="text-left space-y-2">
              <h2 className="text-2xl md:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-none">
                {isVN ? "Quên mật khẩu" : "Forgot Password"}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed font-bold">
                {isVN 
                  ? "Nhập email của bạn để nhận liên kết đặt lại mật khẩu." 
                  : "Enter your registered email address below, and we'll dispatch a secure recovery link."
                }
              </p>
            </div>

            {/* Error Message if any */}
            {errorMsg && (
              <div className="bg-rose-500/10 border border-rose-500/25 rounded-xl p-3 flex gap-2 items-center text-xs text-rose-600 dark:text-rose-400 text-left">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span className="font-bold">{errorMsg}</span>
              </div>
            )}

            {/* Success state box block */}
            {sentStatus === 'done' ? (
              <div className="space-y-4 py-4 animate-in fade-in duration-350">
                <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-4 text-left flex gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-extrabold text-emerald-800 dark:text-emerald-400">
                      {isVN ? "Đã gửi liên kết thành công!" : "Recovery Link Dispatched!"}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {isVN 
                        ? `Chúng tôi đã gửi một email xác thực đến ${email}. Vui lòng kiểm tra hộp thư của bạn.` 
                        : `A security link has been sent to ${email}. Please check your inbox or junk directory.`
                      }
                    </p>
                  </div>
                </div>

                <button 
                  onClick={() => {
                    setSentStatus('idle');
                    setEmail('');
                  }}
                  className="w-full py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-extrabold text-slate-700 dark:text-slate-350 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {isVN ? "Thử lại với email khác" : "Try another email"}
                </button>
              </div>
            ) : (
              /* Actual input Form */
              <form onSubmit={handleSend} className="space-y-4">
                
                {/* Email input block */}
                <div className="space-y-1.5 text-left">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input 
                      type="email"
                      required
                      disabled={sentStatus === 'loading'}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={isVN ? "Nhập email của bạn" : "name@example.com"}
                      className="w-full pl-10 pr-4 py-2.5 bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>
                </div>

                {/* Submit button with loader */}
                <button
                  type="submit"
                  disabled={sentStatus === 'loading'}
                  className="w-full py-3 bg-[#0052FF] hover:bg-blue-600 active:scale-98 text-white font-extrabold text-xs rounded-xl shadow-md shadow-[#0052FF]/15 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-70"
                >
                  {sentStatus === 'loading' ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>{isVN ? "Đang gửi yêu cầu..." : "Sending link..."}</span>
                    </>
                  ) : (
                    <span>{isVN ? "Gửi liên kết đặt lại" : "Send Recovery Link"}</span>
                  )}
                </button>

              </form>
            )}

            {/* Separator "hoặc" */}
            <div className="flex items-center justify-center gap-3 text-slate-400 text-[10px] uppercase font-extrabold tracking-widest">
              <div className="flex-1 h-px bg-slate-100 dark:bg-slate-800/80" />
              <span>{isVN ? "hoặc" : "or"}</span>
              <div className="flex-1 h-px bg-slate-100 dark:bg-slate-800/80" />
            </div>

            {/* Secondary Option: Back to login */}
            <button
              onClick={onBack}
              className="w-full py-2.5 bg-white dark:bg-[#1C2534] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 rounded-xl shadow-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
              <span>{isVN ? "Quay lại đăng nhập" : "Back to Sign In"}</span>
            </button>

            {/* Light grey footer notification box */}
            <div className="bg-[#F8FAFC] dark:bg-[#0B0F17] rounded-2xl p-4 text-center border border-slate-150 dark:border-slate-850">
              <p className="text-[10px] text-slate-400 dark:text-slate-450 leading-relaxed font-bold">
                {isVN 
                  ? "Không nhận được email? Kiểm tra hộp thư spam hoặc thử lại sau vài phút." 
                  : "Haven't received the link? Please verify spam folders or request another instance in 5 minutes."
                }
              </p>
            </div>

          </div>

        </div>

      </div>

    </div>
  );
}
