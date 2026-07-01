import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Shield, Eye, EyeOff, Lock, Mail, ArrowLeft, ArrowRight } from 'lucide-react';

interface AuthViewProps {
  lang: 'VN' | 'EN';
  onBack: () => void;
  defaultMode: 'login' | 'register';
}

export default function AuthView({ lang, onBack, defaultMode }: AuthViewProps) {
  const isVN = lang === 'VN';
  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitted(true);
    // Simulate successful login/register
    setTimeout(() => {
      onBack();
    }, 1500);
  };

  return (
    <section className="min-h-[85dvh] flex items-center justify-center pt-24 pb-16 px-4 bg-gradient-to-b from-[#0A2540] via-bg-primary to-bg-primary text-slate-800 dark:text-white">
      {/* Background blobs */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[300px] h-[300px] bg-blue-600/10 rounded-full blur-[100px]" />
      </div>

      <div className="relative w-full max-w-md">
        {/* Back Button */}
        <button 
          onClick={onBack}
          className="absolute -top-12 left-0 flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{isVN ? "Quay lại Trang chủ" : "Back to Home"}</span>
        </button>

        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800 rounded-3xl p-8 shadow-xl relative overflow-hidden text-left"
        >
          <div className="text-center mb-8">
            <span className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-blue-500/10 text-[#0052FF] mb-4">
              <Shield className="w-6 h-6" />
            </span>
            <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              {mode === 'login' 
                ? (isVN ? "Chào mừng trở lại" : "Welcome Back") 
                : (isVN ? "Đăng ký tài khoản mới" : "Create Account")}
            </h2>
            <p className="text-xs font-bold text-slate-400 mt-1.5">
              {mode === 'login'
                ? (isVN ? "Kết nối ví hoặc đăng nhập bằng tài khoản của bạn" : "Connect your wallet or login with your email")
                : (isVN ? "Bắt đầu bảo vệ giao dịch của bạn ngay hôm nay" : "Start securing your projects today")}
            </p>
          </div>

          {isSubmitted ? (
            <div className="py-12 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
                <Shield className="w-6 h-6 animate-pulse" />
              </div>
              <h3 className="text-sm font-black text-slate-800 dark:text-white">
                {isVN ? "Đang xác thực thông tin..." : "Verifying details..."}
              </h3>
              <p className="text-[11px] font-bold text-slate-400">
                {isVN ? "Hợp đồng thông minh đang kết nối bảo mật..." : "Establishing secure session gateway..."}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {mode === 'register' && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-300">
                    {isVN ? "Họ và tên" : "Full Name"}
                  </label>
                  <input 
                    type="text" 
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={isVN ? "Nguyễn Văn A" : "Alex Sol"}
                    className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0052FF] transition-all"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-300">
                  {isVN ? "Địa chỉ Email" : "Email Address"}
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                    <Mail className="w-4 h-4" />
                  </span>
                  <input 
                    type="email" 
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="email@domain.com"
                    className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0052FF] transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-300">
                    {isVN ? "Mật khẩu" : "Password"}
                  </label>
                  {mode === 'login' && (
                    <a href="#" className="text-[10px] font-bold text-[#0052FF] hover:underline">
                      {isVN ? "Quên mật khẩu?" : "Forgot?"}
                    </a>
                  )}
                </div>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                    <Lock className="w-4 h-4" />
                  </span>
                  <input 
                    type={showPassword ? "text" : "password"} 
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-11 pr-10 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0052FF] transition-all"
                  />
                  <button 
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button 
                type="submit"
                className="w-full py-3 rounded-xl bg-[#0052FF] hover:bg-blue-600 text-white text-xs font-black tracking-wider uppercase transition-all duration-300 transform hover:-translate-y-0.5 active:scale-[0.98] flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/10 cursor-pointer mt-2"
              >
                <span>
                  {mode === 'login' 
                    ? (isVN ? "Đăng nhập" : "Login") 
                    : (isVN ? "Tạo tài khoản" : "Create Account")}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="text-center pt-4 border-t border-slate-100 dark:border-slate-800 text-[11px] font-bold text-slate-400">
                {mode === 'login' ? (
                  <span>
                    {isVN ? "Chưa có tài khoản?" : "New to FDASmart?"}{" "}
                    <button 
                      type="button" 
                      onClick={() => setMode('register')}
                      className="text-[#0052FF] hover:underline font-black cursor-pointer"
                    >
                      {isVN ? "Đăng ký ngay" : "Sign up here"}
                    </button>
                  </span>
                ) : (
                  <span>
                    {isVN ? "Đã có tài khoản?" : "Already have an account?"}{" "}
                    <button 
                      type="button" 
                      onClick={() => setMode('login')}
                      className="text-[#0052FF] hover:underline font-black cursor-pointer"
                    >
                      {isVN ? "Đăng nhập tại đây" : "Login here"}
                    </button>
                  </span>
                )}
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </section>
  );
}
