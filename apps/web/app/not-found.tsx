"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowLeft, 
  Globe, 
  Sun, 
  Moon, 
  Compass, 
  BookOpen, 
  Briefcase, 
  ChevronRight,
  ShieldAlert,
  ArrowUpRight
} from 'lucide-react';
import { LogoSVG } from './components/shared/LogoSVG';

export default function NotFound() {
  const [lang, setLang] = useState<'VN' | 'EN'>('VN');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);

  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'dark' || savedTheme === 'light') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTheme(savedTheme);
    }
    
    const savedLang = localStorage.getItem('lang');
    if (savedLang === 'VN' || savedLang === 'EN') {
      setLang(savedLang);
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  const handleLangChange = (selectedLang: 'VN' | 'EN') => {
    setLang(selectedLang);
    localStorage.setItem('lang', selectedLang);
    setIsLangMenuOpen(false);
  };

  const content = {
    VN: {
      badge: "Mã Lỗi 404 - Ngoài Phạm Vi Khối",
      title: "Ký Quỹ Chưa Được Thiết Lập",
      desc: "Trang bạn đang tìm kiếm không tồn tại trên hệ thống hoặc đã được di chuyển sang một phân vùng bảo mật khác. Giao dịch truy cập này đã được thu hồi an toàn bởi bộ lọc thông minh của FDASmart.",
      btnHome: "Quay về trang chủ",
      btnProducts: "Khám phá Việc làm & Sản phẩm",
      btnDocs: "Xem Tài liệu Hướng dẫn",
      cardBadge: "PHÂN VÙNG TRỐNG",
      cardTitle: "Bảo Chứng Mật Mã",
      cardDesc: "Hợp đồng thông minh bảo vệ mọi phiên làm việc và giao dịch của đối tác trên mạng lưới Avalanche."
    },
    EN: {
      badge: "Error 404 - Block Out of Range",
      title: "Escrow State Unresolved",
      desc: "The page you are looking for does not exist on our servers or has been migrated to a different secure partition. This query has been safely reverted by FDASmart smart filters.",
      btnHome: "Go Back Home",
      btnProducts: "Explore Jobs & Assets",
      btnDocs: "Read Platform Docs",
      cardBadge: "EMPTY PARTITION",
      cardTitle: "Cryptographic Protection",
      cardDesc: "Multi-signature smart contract securing all collaborative sessions on the Avalanche network."
    }
  };

  const activeContent = content[lang];

  return (
    <div id="not-found-view-root" className="min-h-[100dvh] bg-bg-primary text-text-primary flex flex-col font-sans relative overflow-x-hidden transition-colors duration-350">
      
      {/* Background Decorative Glow Circles */}
      <div className="absolute top-0 left-0 w-[500px] h-[500px] rounded-full bg-brand-cobalt/4 dark:bg-brand-cobalt/6 blur-[130px] pointer-events-none -z-10" />
      <div className="absolute bottom-10 right-0 w-[450px] h-[450px] rounded-full bg-purple-500/3 dark:bg-purple-500/5 blur-[120px] pointer-events-none -z-10" />

      {/* Top Header Row */}
      <header className="relative z-30 w-full max-w-[1280px] mx-auto px-6 sm:px-8 py-5 flex items-center justify-between select-none">
        <Link 
          href="/" 
          className="flex items-center gap-3.5 group transition-all duration-200"
        >
          <LogoSVG className="w-8 h-8 group-hover:scale-105 transition-transform duration-300" />
          <span className="text-2xl font-extrabold bg-gradient-to-r from-text-primary via-brand-cobalt to-[#0042D0] bg-clip-text text-transparent tracking-tight font-heading">
            FDASmart
          </span>
        </Link>

        {/* Right Switchers */}
        <div className="flex items-center gap-4">
          <button
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="flex items-center justify-center w-9 h-9 rounded-full bg-bg-card border border-border-primary text-text-primary shadow-sm hover:border-brand-cobalt/40 transition-all cursor-pointer active:scale-90"
            title={theme === 'light' ? 'Chế độ Tối' : 'Chế độ Sáng'}
          >
            {theme === 'light' ? (
              <Moon className="w-4.5 h-4.5 text-text-primary" />
            ) : (
              <Sun className="w-4.5 h-4.5 text-amber-400 rotate-12 transition-transform duration-300" />
            )}
          </button>

          <div className="relative">
            <button
              onClick={() => setIsLangMenuOpen(!isLangMenuOpen)}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-bg-card border border-border-primary hover:border-brand-cobalt/35 shadow-sm cursor-pointer text-xs font-bold tracking-wider text-text-primary transition-all active:scale-95"
            >
              <Globe className="w-3.5 h-3.5 text-text-muted" />
              <span>{lang}</span>
              <ChevronRight className={`w-3 h-3 text-text-muted/70 transition-transform duration-250 ${isLangMenuOpen ? "rotate-90" : ""}`} />
            </button>

            <AnimatePresence>
              {isLangMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40 cursor-default" onClick={() => setIsLangMenuOpen(false)} />
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.95 }}
                    transition={{ duration: 0.12 }}
                    className="absolute right-0 mt-2 z-50 w-28 bg-bg-card border border-border-primary rounded-2xl shadow-xl overflow-hidden py-1"
                  >
                    <button
                      onClick={() => handleLangChange('VN')}
                      className={`w-full text-left px-4 py-2.5 text-xs font-bold transition-colors ${lang === 'VN' ? 'bg-brand-cobalt/10 text-brand-cobalt' : 'text-text-primary hover:bg-bg-secondary'}`}
                    >
                      Tiếng Việt
                    </button>
                    <button
                      onClick={() => handleLangChange('EN')}
                      className={`w-full text-left px-4 py-2.5 text-xs font-bold transition-colors ${lang === 'EN' ? 'bg-brand-cobalt/10 text-brand-cobalt' : 'text-text-primary hover:bg-bg-secondary'}`}
                    >
                      English
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Main Container: Asymmetrical Layout */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-6 sm:px-8 py-10 md:py-20 grid grid-cols-1 md:grid-cols-12 gap-12 items-center select-none">
        
        {/* Left Column: Elegant display and controls (7 cols) */}
        <div className="md:col-span-7 flex flex-col items-start text-left space-y-6">
          
          {/* Badge Alert */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 font-extrabold text-[10.5px] uppercase tracking-wider">
            <ShieldAlert className="w-4 h-4 text-amber-500" />
            <span>{activeContent.badge}</span>
          </div>

          {/* Hero Numbers styled cleanly */}
          <h1 className="text-7xl md:text-9xl font-extrabold text-brand-cobalt dark:text-blue-500 tracking-tighter leading-none font-heading">
            404
          </h1>

          <h2 className="text-3xl sm:text-5xl font-extrabold text-text-primary tracking-tight leading-tight font-heading">
            {activeContent.title}
          </h2>

          <p className="text-text-muted text-base max-w-[60ch] leading-relaxed font-normal">
            {activeContent.desc}
          </p>

          {/* Action buttons with spring tactile feedback */}
          <div className="flex flex-col sm:flex-row gap-4 pt-6 w-full sm:w-auto">
            <button
              onClick={() => window.location.href = '/'}
              className="flex items-center justify-center gap-2 bg-brand-cobalt hover:bg-[#0042D0] text-white font-bold text-sm px-6 py-3.5 rounded-2xl transition-all shadow-md shadow-[#0052FF]/10 active:scale-95 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{activeContent.btnHome}</span>
            </button>

            <button
              onClick={() => window.location.href = '/#products'}
              className="flex items-center justify-center gap-2 bg-bg-card border border-border-primary hover:border-brand-cobalt/35 text-text-primary font-bold text-sm px-6 py-3.5 rounded-2xl transition-all active:scale-95 cursor-pointer"
            >
              <Briefcase className="w-4 h-4 text-text-muted" />
              <span>{activeContent.btnProducts}</span>
              <ArrowUpRight className="w-4 h-4 text-text-muted" />
            </button>

            <button
              onClick={() => window.location.href = '/docs'}
              className="flex items-center justify-center gap-2 bg-bg-card border border-border-primary hover:border-brand-cobalt/35 text-text-primary font-bold text-sm px-6 py-3.5 rounded-2xl transition-all active:scale-95 cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-text-muted" />
              <span>{activeContent.btnDocs}</span>
            </button>
          </div>
        </div>

        {/* Right Column: High-end abstract glassmorphic vault (5 cols) */}
        <div className="md:col-span-5 flex justify-center items-center">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 80, damping: 20 }}
            className="w-full max-w-[380px] p-8 rounded-[2.5rem] bg-white/[0.03] dark:bg-[#1E293B]/30 border border-black/[0.05] dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] shadow-[0_20px_40px_-15px_rgba(0,0,0,0.05)] relative overflow-hidden backdrop-blur-md"
          >
            {/* Visual gradient accent */}
            <div className="absolute -top-10 -right-10 w-40 h-40 bg-brand-cobalt/20 rounded-full blur-3xl pointer-events-none" />

            {/* Glass Box Core Elements */}
            <div className="flex flex-col items-center text-center relative z-10">
              
              {/* Outer circle layout */}
              <div className="w-40 h-40 rounded-full border border-dashed border-border-primary flex items-center justify-center relative mb-8 select-none">
                
                {/* Rotating compass ring */}
                <motion.div 
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 25, ease: "linear" }}
                  className="absolute inset-0 rounded-full border border-brand-cobalt/20 border-t-brand-cobalt"
                />

                {/* Floating main logo with shadow */}
                <motion.div 
                  animate={{ y: [-6, 6] }}
                  transition={{ repeat: Infinity, repeatType: "reverse", duration: 4, ease: "easeInOut" }}
                  className="w-20 h-20 rounded-2xl bg-bg-card border border-border-primary shadow-lg flex items-center justify-center text-brand-cobalt relative"
                >
                  <Compass className="w-10 h-10 animate-pulse text-brand-cobalt" />
                </motion.div>
              </div>

              {/* Tag / Badge */}
              <div className="px-2.5 py-1 rounded-md bg-[#0052FF]/8 text-brand-cobalt dark:text-blue-400 font-mono text-[10px] font-bold tracking-widest uppercase mb-3">
                {activeContent.cardBadge}
              </div>

              {/* Exquisite human copy details */}
              <h3 className="text-lg font-extrabold text-text-primary tracking-tight font-heading">
                {activeContent.cardTitle}
              </h3>
              
              <p className="text-xs text-text-muted mt-3 leading-relaxed max-w-[32ch]">
                {activeContent.cardDesc}
              </p>

              {/* Extra visual security lock seal */}
              <div className="mt-8 flex items-center gap-1.5 text-[10px] font-extrabold uppercase text-emerald-600 dark:text-emerald-400 tracking-wider">
                <svg className="w-3.5 h-3.5 text-emerald-500" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="2.5" />
                  <path d="M9 11L11 13L15 9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>OPENZEPPELIN SECURITY SEAL</span>
              </div>

            </div>
          </motion.div>
        </div>

      </main>

      {/* Footer copyright */}
      <footer className="w-full text-center py-6 text-[11px] text-text-muted border-t border-border-primary/40 select-none">
        <p>© {new Date().getFullYear()} FDASmart. All rights reserved.</p>
      </footer>

    </div>
  );
}
