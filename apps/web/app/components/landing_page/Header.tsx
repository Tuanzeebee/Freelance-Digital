"use client";

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Globe, Moon, Sun, Menu, X, ChevronRight } from 'lucide-react';
import { LogoSVG } from './LogoSVG';

interface HeaderProps {
  lang: 'VN' | 'EN';
  setLang: (lang: 'VN' | 'EN') => void;
  isLangMenuOpen: boolean;
  setIsLangMenuOpen: (open: boolean) => void;
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
  isMobileMenuOpen: boolean;
  setIsMobileMenuOpen: (open: boolean) => void;
}

export default function Header({
  lang,
  setLang,
  isLangMenuOpen,
  setIsLangMenuOpen,
  theme,
  setTheme,
  isMobileMenuOpen,
  setIsMobileMenuOpen
}: HeaderProps) {
  const navLinks = [
    { label: lang === 'EN' ? 'Products' : 'Sản phẩm', href: '#service' },
    { label: lang === 'EN' ? 'Solutions' : 'Giải pháp', href: '#solutions' },
    { label: lang === 'EN' ? 'Pricing' : 'Bảng giá', href: '#pricing' },
    { label: lang === 'EN' ? 'Docs' : 'Tài liệu', href: '#docs' }
  ];

  return (
    <>
      {/* Top Banner */}
      <div className="w-full bg-[#0A2540] text-white/90 text-center py-2 px-4 text-xs font-medium tracking-wide flex items-center justify-center gap-1.5 relative z-40 select-none">
        <span className="inline-block px-1.5 py-0.5 bg-[#0052FF] text-white text-[9px] font-bold rounded mr-1">UPDATE</span>
        <span>
          {lang === 'EN' 
            ? 'FDASmart has integrated Arbitrum L2 instant settlement and Smart Escrow.' 
            : 'FDASmart đã tích hợp nền tảng thanh toán tức thời Arbitrum L2 và Smart Escrow.'}
        </span>
        <a href="#solutions" className="underline hover:text-white inline-flex items-center gap-0.5 ml-1 font-semibold">
          {lang === 'EN' ? 'Try now' : 'Thử ngay'} <ChevronRight className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Main Header / Navbar */}
      <header className="relative z-30 w-full max-w-[1280px] mx-auto px-6 sm:px-8 py-5 flex items-center justify-between select-none">
        {/* Brand logo */}
        <a 
          id="brand-header-logo"
          href="#" 
          className="flex items-center gap-3.5 group transition-all duration-200"
        >
          <LogoSVG className="w-8 h-8 group-hover:scale-105 transition-transform duration-300" />
          <span 
            className="text-2xl font-black bg-gradient-to-r from-text-primary via-brand-cobalt to-[#0042D0] bg-clip-text text-transparent tracking-tight transition-colors duration-300 font-heading"
          >
            FDASmart
          </span>
        </a>

        {/* Central Nav Links */}
        <nav className="hidden md:flex items-center gap-8 lg:gap-10">
          {navLinks.map((link) => (
            <a key={link.href} href={link.href} className="text-sm font-semibold text-text-primary/90 hover:text-brand-cobalt transition-colors">
              {link.label}
            </a>
          ))}
        </nav>

        {/* Right Switcher & CTA */}
        <div className="flex items-center gap-4">
          {/* Global Dark Mode Toggle */}
          <button
            id="global-theme-toggle"
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="flex items-center justify-center w-9 h-9 rounded-full bg-bg-card border border-border-primary text-text-primary shadow-sm hover:border-brand-cobalt/40 transition-all cursor-pointer active:scale-90"
            title={theme === 'light' ? 'Mở Chế độ Tối' : 'Mở Chế độ Sáng'}
            aria-label="Toggle Global Theme"
          >
            {theme === 'light' ? (
              <Moon className="w-4 h-4 text-text-primary" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400 rotate-12 transition-transform duration-300" />
            )}
          </button>

          <div className="relative">
            <button
              id="lang-menu-btn"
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
                    id="lang-selector-options"
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.95 }}
                    transition={{ duration: 0.15, ease: "easeOut" }}
                    className="absolute right-0 mt-2 z-50 w-28 bg-bg-card border border-border-primary rounded-2xl shadow-xl overflow-hidden py-1"
                  >
                    <button
                      onClick={() => { setLang('VN'); setIsLangMenuOpen(false); }}
                      className={`w-full text-left px-4 py-2.5 text-xs font-bold transition-colors ${lang === 'VN' ? 'bg-brand-cobalt/10 text-brand-cobalt' : 'text-text-primary hover:bg-bg-secondary'}`}
                    >
                      Tiếng Việt
                    </button>
                    <button
                      onClick={() => { setLang('EN'); setIsLangMenuOpen(false); }}
                      className={`w-full text-left px-4 py-2.5 text-xs font-bold transition-colors ${lang === 'EN' ? 'bg-brand-cobalt/10 text-brand-cobalt' : 'text-text-primary hover:bg-bg-secondary'}`}
                    >
                      English
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          <div className="hidden sm:flex items-center gap-2">
            <a
              href="#login"
              className="text-xs font-bold text-text-primary hover:text-brand-cobalt px-3.5 py-2 rounded-full transition-colors"
            >
              {lang === 'EN' ? 'Login' : 'Đăng nhập'}
            </a>
            <a
              href="#register"
              className="bg-brand-cobalt hover:bg-[#0042D0] text-white font-bold text-xs px-4 py-2 rounded-full transition-colors shadow-sm"
            >
              {lang === 'EN' ? 'Register' : 'Đăng ký'}
            </a>
          </div>

          <button
            id="mobile-nav-toggle-btn"
            onClick={() => setIsMobileMenuOpen(true)}
            className="flex md:hidden items-center justify-center p-2 rounded-full hover:bg-bg-secondary transition-colors cursor-pointer text-text-primary"
            aria-label="Open Mobile Menu"
          >
            <Menu className="w-6 h-6" />
          </button>
        </div>
      </header>

      {/* Slide-in Mobile Menu Sheet */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="fixed inset-0 z-50 bg-[#0A2540]/40 backdrop-blur-[4px]"
              onClick={() => setIsMobileMenuOpen(false)}
            />

            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ ease: [0.22, 1, 0.36, 1], duration: 0.45 }}
              className="fixed right-0 top-0 w-[min(88vw,360px)] h-[100dvh] bg-bg-primary border-l border-border-primary shadow-[-12px_0_48px_rgba(0,0,0,0.25)] z-50 p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <LogoSVG className="w-7 h-7" />
                    <span 
                      className="text-xl font-black bg-gradient-to-r from-text-primary to-brand-cobalt bg-clip-text text-transparent tracking-tight font-heading"
                    >
                      FDASmart
                    </span>
                  </div>
                  <button
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="p-2 rounded-full hover:bg-bg-secondary transition-colors text-text-primary"
                    aria-label="Close Mobile Menu"
                  >
                    <X className="w-5.5 h-5.5" />
                  </button>
                </div>

                <div className="h-[1px] bg-border-primary w-full my-6" />

                <nav className="flex flex-col gap-5 text-left">
                  {navLinks.map((link, i) => (
                    <motion.a
                      key={link.href}
                      href={link.href}
                      initial={{ opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.18 + i * 0.07, duration: 0.4, ease: "easeOut" }}
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="text-base font-bold text-text-primary hover:text-brand-cobalt transition-colors py-1"
                    >
                      {link.label}
                    </motion.a>
                  ))}
                </nav>
              </div>

              <div className="flex flex-col gap-3 mt-auto">
                <div className="h-[1px] bg-border-primary w-full mb-4" />
                <a
                  href="#login"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center justify-center text-sm font-bold text-text-primary hover:text-brand-cobalt bg-bg-secondary hover:bg-bg-secondary/80 py-3.5 rounded-xl transition-all"
                >
                  {lang === 'EN' ? 'Login' : 'Đăng nhập'}
                </a>
                <a
                  href="#register"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center justify-center bg-brand-cobalt hover:bg-[#0042D0] py-3.5 text-white font-bold text-sm rounded-xl transition-all shadow-md shadow-[#0052FF]/10 hover:shadow-[#0052FF]/15"
                >
                  {lang === 'EN' ? 'Register' : 'Đăng ký'}
                </a>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
