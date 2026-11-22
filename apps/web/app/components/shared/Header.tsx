"use client";

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Moon, Sun, Menu, X, ChevronRight, ShieldCheck } from 'lucide-react';

import { LogoSVG } from './LogoSVG';
import UserProfileDropdown from './UserProfileDropdown';

export function VietnamFlagSVG({ className = "w-4 h-3" }: { className?: string }) {
  return (
    <svg 
      viewBox="0 0 30 20" 
      className={`shrink-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      <rect width="30" height="20" fill="#DA251D" />
      <polygon 
        points="15,4 16.54,8.76 21.56,8.76 17.5,11.71 19.05,16.47 15,13.53 10.95,16.47 12.5,11.71 8.44,8.76 13.46,8.76" 
        fill="#FFFF00" 
      />
    </svg>
  );
}

export function UKFlagSVG({ className = "w-4 h-3" }: { className?: string }) {
  return (
    <svg 
      viewBox="0 0 30 20" 
      className={`shrink-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      <rect width="30" height="20" fill="#012169" />
      {/* White Diagonals */}
      <line x1="0" y1="0" x2="30" y2="20" stroke="#FFFFFF" strokeWidth="4" />
      <line x1="30" y1="0" x2="0" y2="20" stroke="#FFFFFF" strokeWidth="4" />
      {/* Red Diagonals */}
      <line x1="0" y1="0" x2="30" y2="20" stroke="#C8102E" strokeWidth="2" />
      <line x1="30" y1="0" x2="0" y2="20" stroke="#C8102E" strokeWidth="2" />
      {/* White Cross */}
      <rect x="12" y="0" width="6" height="20" fill="#FFFFFF" />
      <rect x="0" y="7" width="30" height="6" fill="#FFFFFF" />
      {/* Red Cross */}
      <rect x="13.5" y="0" width="3" height="20" fill="#C8102E" />
      <rect x="0" y="8.5" width="30" height="3" fill="#C8102E" />
    </svg>
  );
}

interface HeaderProps {
  onboardingNavigation?: React.ReactNode;
  lang: 'VN' | 'EN';
  setLang: (lang: 'VN' | 'EN') => void;
  isLangMenuOpen: boolean;
  setIsLangMenuOpen: (open: boolean) => void;
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
  isMobileMenuOpen: boolean;
  setIsMobileMenuOpen: (open: boolean) => void;
  onAuthClick?: (mode: 'login' | 'register') => void;
  /** Landing domain: the workspace domain has a session, so the sign-in button opens the workspace. */
  workspaceSignedIn?: boolean;
  onHomeClick?: () => void;
  onProductsClick?: () => void;
  onPricingClick?: () => void;
  onMcpClick?: () => void;
  onAIMatchingClick?: () => void;
  onEscrowClick?: () => void;
  onProfileClick?: () => void;
  onDocsClick?: () => void;
  onDashboardClick?: () => void;
  onAdminClick?: () => void;
  currentUser?: { email: string; fullName: string; walletAddress?: string; role?: string } | null;
  onLogout?: () => void;
  currentView?: 'landing' | 'login' | 'register' | 'products' | 'pricing' | 'mcp' | 'aimatching' | 'escrow' | 'profile' | 'docs' | 'dashboard' | 'admin' | 'onboarding';
}

export default function Header({
  lang,
  setLang,
  isLangMenuOpen,
  setIsLangMenuOpen,
  theme,
  setTheme,
  isMobileMenuOpen,
  setIsMobileMenuOpen,
  onAuthClick,
  workspaceSignedIn = false,
  onHomeClick,
  onProductsClick,
  onPricingClick,
  onMcpClick,
  onAIMatchingClick,
  onEscrowClick,
  onProfileClick,
  onDocsClick,
  onDashboardClick,
  onAdminClick,
  currentUser,
  onLogout,
  onboardingNavigation,
  currentView = 'landing'
}: HeaderProps) {
  const [activeSection, setActiveSection] = React.useState('');

  // Hydration-safe: mounted=false ở lần render đầu (khớp server),
  // chỉ đọc localStorage sau mount.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  // Real-time reactive user state to guarantee immediate header synchronization
  const [eventUser, setEventUser] = React.useState<{ email: string; fullName: string; walletAddress?: string; role?: string } | null>(null);

  React.useEffect(() => {
    const handleAuthEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ email: string; fullName: string; walletAddress?: string; role?: string } | null>;
      if (customEvent && customEvent.detail !== undefined) {
        setEventUser(customEvent.detail);
      } else {
        try {
          const saved = localStorage.getItem('prova_auth_user');
          setEventUser(saved ? JSON.parse(saved) : null);
        } catch {
          setEventUser(null);
        }
      }
    };

    const handleStorage = () => {
      try {
        const saved = localStorage.getItem('prova_auth_user');
        setEventUser(saved ? JSON.parse(saved) : null);
      } catch {
        setEventUser(null);
      }
    };

    window.addEventListener('prova_auth_change', handleAuthEvent);
    window.addEventListener('storage', handleStorage);

    // Mount-sync: nạp session đã lưu (cho trường hợp prop currentUser về trễ).
    // Chạy sau hydration nên không gây mismatch với server.
    try {
      const saved = localStorage.getItem('prova_auth_user');
      if (saved) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setEventUser(JSON.parse(saved));
      }
    } catch {
      // ignore
    }
    return () => {
      window.removeEventListener('prova_auth_change', handleAuthEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // effectiveUser = null cho tới khi mounted → nav bản logged-out khớp server.
  // KHÔNG đọc localStorage trong render (từng là nguyên nhân hydration error).
  const effectiveUser = mounted ? (eventUser ?? currentUser ?? null) : null;

  React.useEffect(() => {
    const sections = ['service', 'pricing', 'docs'];
    const observers = sections.map(id => {
      const el = document.getElementById(id);
      if (!el) return null;
      
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            setActiveSection(id);
          } else setActiveSection(active => active === id ? '' : active);
        },
        { rootMargin: '-30% 0px -65% 0px' }
      );
      observer.observe(el);
      return { observer, el };
    });

    return () => {
      observers.forEach(item => {
        if (item) {
          item.observer.unobserve(item.el);
        }
      });
    };
  }, []);

  const navLinks = [
    { label: lang === 'EN' ? 'AI Matching' : 'AI Matching', href: '#aimatching', viewId: 'aimatching' },
    ...(effectiveUser ? [{ label: lang === 'EN' ? 'Dashboard' : 'Bảng điều khiển', href: '#dashboard', viewId: 'dashboard' }] : []),
    { label: lang === 'EN' ? 'Products' : 'Sản phẩm', href: '#products', viewId: 'products' },
    { label: 'MCP', href: '#mcp', viewId: 'mcp' },
    { label: lang === 'EN' ? 'Pricing' : 'Bảng giá', href: '#pricing', viewId: 'pricing' },
    { label: lang === 'EN' ? 'Docs' : 'Tài liệu', href: '#docs', viewId: 'docs' },
    ...(effectiveUser && effectiveUser.role === 'admin' 
      ? [{ label: lang === 'EN' ? 'Admin' : 'Quản trị', href: '#admin', viewId: 'admin' }] 
      : [])
  ];

  return (
    <>
      {/* Top Banner */}
      {!onboardingNavigation && <div data-landing-announcement={['landing', 'login', 'register'].includes(currentView) ? '' : undefined} className="w-full bg-[#0A2540] text-white/95 text-center py-2.5 px-4 text-[13px] font-medium tracking-normal flex items-center justify-center gap-2 relative z-40 select-none antialiased">
        <span className="inline-block px-2 py-0.5 bg-[#0052FF] text-white text-[11px] font-bold rounded-md tracking-wide mr-0.5">BETA</span>
        <span data-beta-full>
          {lang === 'EN' 
            ? 'Prova is in beta: VietQR payments run in test mode, the crypto wallet is a demo on Avalanche Fuji.'
            : 'Prova đang chạy thử: thanh toán VietQR ở chế độ test, ví crypto là bản demo trên Avalanche Fuji.'}
        </span>
        {['landing', 'login', 'register'].includes(currentView) && <span data-beta-compact className="hidden">{lang === 'VN' ? 'VietQR test · Ví crypto demo Fuji' : 'VietQR test · Crypto demo on Fuji'}</span>}
        <a 
          href="#solutions" 
          onClick={(e) => {
            e.preventDefault();
            const target = document.getElementById('solutions');
            if (target) {
              target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }}
          className="underline hover:text-white inline-flex items-center gap-0.5 ml-1 font-semibold text-blue-300 hover:text-white transition-colors"
        >
          {lang === 'EN' ? 'Try now' : 'Thử ngay'} <ChevronRight className="w-3.5 h-3.5" />
        </a>
      </div>}

      {/* Main Header / Navbar */}
      <header className="relative z-30 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 flex items-center justify-between gap-3 sm:gap-5 lg:gap-6 select-none antialiased">
        {/* Brand logo & name */}
        <a 
          id="brand-header-logo"
          href="#" 
          onClick={(e) => {
            e.preventDefault();
            if (onHomeClick) onHomeClick();
          }}
          className="flex items-center gap-2.5 sm:gap-3 group transition-all duration-200 shrink-0"
        >
          <LogoSVG className="w-8 h-8 sm:w-9 sm:h-9 group-hover:scale-105 transition-transform duration-300" />
          <span 
            className="text-2xl sm:text-[27px] font-extrabold text-text-primary tracking-tight transition-colors duration-300 font-heading"
          >
            Prova
          </span>
        </a>

        {/* Central Nav Links with balanced spacing */}
        {onboardingNavigation || <nav className="hidden lg:flex items-center gap-5 xl:gap-7 justify-center flex-1">
          {navLinks.map((link) => {
            const isActive = link.viewId 
              ? currentView === link.viewId 
              : (currentView === 'landing' && activeSection === link.href.slice(1));
            
            return (
              <a 
                key={link.href} 
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  if (link.viewId === 'aimatching') {
                    if (onAIMatchingClick) onAIMatchingClick();
                  } else if (link.viewId === 'escrow') {
                    if (onEscrowClick) onEscrowClick();
                  } else if (link.viewId === 'dashboard') {
                    if (onDashboardClick) onDashboardClick();
                  } else if (link.viewId === 'admin') {
                    if (onAdminClick) onAdminClick();
                  } else if (link.viewId === 'profile') {
                    if (onProfileClick) onProfileClick();
                  } else if (link.href === '#products') {
                    if (onProductsClick) {
                      onProductsClick();
                    } else {
                      window.location.href = '/products';
                    }
                  } else if (link.viewId === 'mcp') {
                    if (onMcpClick) onMcpClick();
                    else window.location.href = '/?v=mcp';
                  } else if (link.href === '#pricing') {
                    if (onPricingClick) {
                      onPricingClick();
                    } else {
                      window.location.href = '/pricing';
                    }
                  } else if (link.href === '#docs') {
                    if (onDocsClick) {
                      onDocsClick();
                    } else {
                      window.location.href = '/docs';
                    }
                  } else {
                    if (currentView !== 'landing') {
                      if (onHomeClick) onHomeClick();
                      setTimeout(() => {
                        const target = document.querySelector(link.href);
                        if (target) {
                          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }
                      }, 100);
                    } else {
                      const target = document.querySelector(link.href);
                      if (target) {
                        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }
                    }
                  }
                }}
                className={`text-[15px] font-semibold tracking-[-0.01em] relative px-1.5 py-1.5 transition-all duration-200 whitespace-nowrap ${
                  isActive ? 'text-brand-cobalt font-bold' : 'text-text-primary/80 hover:text-brand-cobalt'
                }`}
              >
                {link.label}
                {isActive && (
                  <motion.div
                    layoutId="active-nav-indicator"
                    className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-brand-cobalt rounded-full shadow-[0_1px_6px_rgba(0,82,255,0.4)]"
                    transition={{ type: 'spring', stiffness: 350, damping: 25 }}
                  />
                )}
              </a>
            );
          })}
        </nav>}

        {/* Right Switcher & Profile Controls */}
        <div className="flex items-center gap-2 sm:gap-3 lg:gap-3.5 shrink-0 ml-auto">
          {/* Admin Role Badge & Direct Access (ONLY for verified admin users) */}
          {effectiveUser?.role === 'admin' && (
            <button
              id="header-admin-role-btn"
              type="button"
              onClick={() => {
                if (onAdminClick) onAdminClick();
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95 shrink-0"
              title={lang === 'VN' ? 'Mở Cổng Quản Trị Viên' : 'Open Admin Portal'}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
              <span>{lang === 'EN' ? 'Admin Portal' : 'Quản trị'}</span>
            </button>
          )}

          {/* Global Dark Mode Toggle */}
          <button
            id="global-theme-toggle"
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-bg-card border border-border-primary text-text-primary shadow-sm hover:border-brand-cobalt/40 transition-all cursor-pointer active:scale-90 shrink-0"
            title={theme === 'light' ? 'Mở Chế độ Tối' : 'Mở Chế độ Sáng'}
            aria-label="Toggle Global Theme"
              aria-pressed={theme === 'dark'}
          >
            {theme === 'light' ? (
              <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-text-primary" />
            ) : (
              <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 rotate-12 transition-transform duration-300" />
            )}
          </button>

          {/* Language Selector with Flag Icons */}
          <div className="relative shrink-0">
            <button
              id="lang-menu-btn"
              onClick={() => setIsLangMenuOpen(!isLangMenuOpen)}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-bg-card border border-border-primary hover:border-brand-cobalt/35 shadow-sm cursor-pointer text-xs sm:text-sm font-semibold tracking-wide text-text-primary transition-all active:scale-95"
              title={lang === 'VN' ? 'Đổi ngôn ngữ (Hiện tại: Tiếng Việt)' : 'Switch language (Current: English)'}
              aria-label="Select language"
              aria-expanded={isLangMenuOpen}
              aria-controls="lang-selector-options"
            >
              {lang === 'VN' ? (
                <VietnamFlagSVG className="w-4 h-2.5 sm:w-4.5 sm:h-3 rounded-xs shadow-xs" />
              ) : (
                <UKFlagSVG className="w-4 h-2.5 sm:w-4.5 sm:h-3 rounded-xs shadow-xs" />
              )}
              <span className="font-bold">{lang}</span>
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
                    className="absolute right-0 mt-2 z-50 w-36 bg-bg-card border border-border-primary rounded-2xl shadow-xl overflow-hidden py-1.5 backdrop-blur-md"
                  >
                    <button
                      onClick={() => { setLang('VN'); setIsLangMenuOpen(false); }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-[13px] font-semibold transition-colors cursor-pointer ${
                        lang === 'VN' ? 'bg-brand-cobalt/10 text-brand-cobalt font-bold' : 'text-text-primary hover:bg-bg-secondary'
                      }`}
                    >
                      <VietnamFlagSVG className="w-4.5 h-3 rounded-xs shadow-xs" />
                      <span>Tiếng Việt</span>
                      {lang === 'VN' && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-brand-cobalt" />}
                    </button>
                    <button
                      onClick={() => { setLang('EN'); setIsLangMenuOpen(false); }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-[13px] font-semibold transition-colors cursor-pointer ${
                        lang === 'EN' ? 'bg-brand-cobalt/10 text-brand-cobalt font-bold' : 'text-text-primary hover:bg-bg-secondary'
                      }`}
                    >
                      <UKFlagSVG className="w-4.5 h-3 rounded-xs shadow-xs" />
                      <span>English</span>
                      {lang === 'EN' && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-brand-cobalt" />}
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          {effectiveUser ? (
            <UserProfileDropdown lang={lang} currentUser={effectiveUser} onLogout={onLogout} />
          ) : (
            <div className="hidden sm:flex items-center gap-2 sm:gap-3 shrink-0">
              <button
                id="btn-nav-login"
                data-auth-intent
                onClick={() => { if (onAuthClick) onAuthClick('login'); }}
                className="text-sm sm:text-[15px] font-bold px-5 py-2 rounded-full transition-all shadow-xs cursor-pointer active:scale-95 tracking-[-0.01em] bg-brand-cobalt hover:bg-[#0042D0] text-white shadow-brand-cobalt/20"
              >
                {workspaceSignedIn ? (lang === 'EN' ? 'Open workspace' : 'Vào workspace') : lang === 'EN' ? 'Login' : 'Đăng nhập'}
              </button>
            </div>
          )}

          {!onboardingNavigation && <button
            id="mobile-nav-toggle-btn"
            onClick={() => setIsMobileMenuOpen(true)}
            className="flex lg:hidden items-center justify-center p-2 rounded-full hover:bg-bg-secondary transition-colors cursor-pointer text-text-primary"
            aria-label="Open Mobile Menu"
            aria-expanded={isMobileMenuOpen}
            aria-controls="prova-mobile-menu"
          >
            <Menu className="w-6 h-6" />
          </button>}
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
              drag="x"
              dragDirectionLock
              dragConstraints={{ left: 0, right: 380 }}
              dragElastic={{ left: 0, right: 0.2 }}
              onDragEnd={(event, info) => {
                if (info.offset.x > 80 || info.velocity.x > 250) {
                  setIsMobileMenuOpen(false);
                }
              }}
              id="prova-mobile-menu"
              className="fixed right-0 top-0 w-[min(88vw,360px)] h-[100dvh] bg-bg-primary border-l border-border-primary shadow-[-12px_0_48px_rgba(0,0,0,0.25)] z-50 p-6 flex flex-col justify-between touch-pan-y"
            >
              {/* Drag vertical affordance pill on mobile to suggest swipe-to-dismiss gesture */}
              <div className="absolute left-1.5 top-1/2 -translate-y-1/2 w-1.5 h-12 bg-neutral-400/20 dark:bg-neutral-600/30 rounded-full z-50 pointer-events-none md:hidden" />

              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <LogoSVG className="w-7 h-7" />
                    <span 
                      className="text-xl font-extrabold text-text-primary tracking-tight font-heading"
                    >
                      Prova
                    </span>
                  </div>
                  <button
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="p-2 rounded-full hover:bg-bg-secondary transition-colors text-text-primary cursor-pointer"
                    aria-label="Close Mobile Menu"
                  >
                    <X className="w-5.5 h-5.5" />
                  </button>
                </div>

                {/* Mobile Language Switcher with Flag Icons */}
                <div className="flex items-center gap-2 p-1 bg-bg-secondary rounded-xl border border-border-primary my-4">
                  <button
                    onClick={() => setLang('VN')}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      lang === 'VN'
                        ? 'bg-bg-card text-brand-cobalt shadow-xs border border-border-primary'
                        : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    <VietnamFlagSVG className="w-4 h-2.5 rounded-xs shadow-xs" />
                    <span>Tiếng Việt</span>
                  </button>
                  <button
                    onClick={() => setLang('EN')}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      lang === 'EN'
                        ? 'bg-bg-card text-brand-cobalt shadow-xs border border-border-primary'
                        : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    <UKFlagSVG className="w-4 h-2.5 rounded-xs shadow-xs" />
                    <span>English</span>
                  </button>
                </div>

                <div className="h-[1px] bg-border-primary w-full mb-5" />

                <nav className="flex flex-col gap-5 text-left pl-2">
                  {navLinks.map((link, i) => {
                    const isActive = link.viewId 
                      ? currentView === link.viewId 
                      : (currentView === 'landing' && activeSection === link.href.slice(1));
                    
                    return (
                      <motion.a
                        key={link.href}
                        href={link.href}
                        initial={{ opacity: 0, x: 12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.18 + i * 0.07, duration: 0.4, ease: "easeOut" }}
                        onClick={(e) => {
                          e.preventDefault();
                          setIsMobileMenuOpen(false);
                          setTimeout(() => {
                            if (link.viewId === 'aimatching') {
                              if (onAIMatchingClick) onAIMatchingClick();
                            } else if (link.viewId === 'escrow') {
                              if (onEscrowClick) onEscrowClick();
                            } else if (link.viewId === 'dashboard') {
                              if (onDashboardClick) onDashboardClick();
                            } else if (link.viewId === 'admin') {
                              if (onAdminClick) onAdminClick();
                            } else if (link.viewId === 'profile') {
                              if (onProfileClick) onProfileClick();
                            } else if (link.href === '#products') {
                              if (onProductsClick) {
                                onProductsClick();
                              } else {
                                window.location.href = '/products';
                              }
                            } else if (link.viewId === 'mcp') {
                              if (onMcpClick) onMcpClick();
                              else window.location.href = '/?v=mcp';
                            } else if (link.href === '#pricing') {
                              if (onPricingClick) {
                                onPricingClick();
                              } else {
                                window.location.href = '/pricing';
                              }
                            } else if (link.href === '#docs') {
                              if (onDocsClick) {
                                onDocsClick();
                              } else {
                                window.location.href = '/docs';
                              }
                            } else {
                              if (currentView !== 'landing') {
                                if (onHomeClick) onHomeClick();
                                setTimeout(() => {
                                  const target = document.querySelector(link.href);
                                  if (target) {
                                    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                  }
                                }, 100);
                              } else {
                                const target = document.querySelector(link.href);
                                if (target) {
                                  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                }
                              }
                            }
                          }, 300);
                        }}
                        className={`text-[15px] font-semibold tracking-[-0.01em] transition-colors py-1.5 relative flex items-center ${
                          isActive ? 'text-brand-cobalt font-bold' : 'text-text-primary/90 hover:text-brand-cobalt'
                        }`}
                      >
                        {isActive && (
                          <motion.div
                            layoutId="active-nav-indicator-mobile"
                            className="absolute left-[-12px] top-1/2 -translate-y-1/2 w-1.5 h-5 bg-brand-cobalt rounded-r-md shadow-[0_0_8px_rgba(0,82,255,0.4)]"
                            transition={{ type: 'spring', stiffness: 350, damping: 25 }}
                          />
                        )}
                        <span>{link.label}</span>
                      </motion.a>
                    );
                  })}
                </nav>
              </div>

              <div className="flex flex-col gap-3 mt-auto">
                <div className="h-[1px] bg-border-primary w-full mb-2" />

                {/* Mobile Admin Portal Access - Only if user has admin role */}
                {effectiveUser?.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      if (onAdminClick) onAdminClick();
                    }}
                    className="w-full flex items-center justify-center gap-2 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 py-2.5 text-amber-600 dark:text-amber-400 font-bold text-sm rounded-xl transition-all cursor-pointer shadow-xs active:scale-95"
                  >
                    <ShieldCheck className="w-4 h-4 text-amber-500" />
                    <span>{lang === 'EN' ? 'Admin Portal' : 'Trang Quản Trị'}</span>
                  </button>
                )}

                {!effectiveUser && (
                  <>
                    <button
                      id="btn-mobile-login"
                      data-auth-intent
                      onClick={() => { setIsMobileMenuOpen(false); if (onAuthClick) onAuthClick('login'); }}
                      className="w-full flex items-center justify-center bg-brand-cobalt hover:bg-[#0042D0] py-3.5 text-white font-bold text-base rounded-xl transition-all shadow-md shadow-[#0052FF]/15 cursor-pointer"
                    >
                      {workspaceSignedIn ? (lang === 'EN' ? 'Open workspace' : 'Vào workspace') : lang === 'EN' ? 'Login' : 'Đăng nhập'}
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
