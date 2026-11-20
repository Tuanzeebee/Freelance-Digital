"use client";

import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ShieldCheck, 
  Search, 
  Globe, 
  Moon, 
  Sun, 
  Layers, 
  X,
  Sparkles,
  ArrowRight,
  Briefcase,
  CircleHelp,
  Coins,
} from 'lucide-react';
import { LogoSVG } from '../shared/LogoSVG';
import NotificationBell from '../notifications/NotificationBell';
import CartDropdown from '../marketplace/CartDropdown';
import { useSession } from '@/lib/session';
import { isSandbox } from '@/lib/sandboxWallet';
import { requestOpen } from '@/lib/nav';
import UserProfileDropdown from '../shared/UserProfileDropdown';
import { requestTourHelp } from '../tour/TourProvider';

interface DashboardHeaderProps {
  lang: 'VN' | 'EN';
  setLang?: (lang: 'VN' | 'EN') => void;
  theme: 'light' | 'dark';
  setTheme?: (theme: 'light' | 'dark') => void;
  currentUser?: { email: string; fullName: string } | null;
  userRole?: 'client' | 'freelancer' | 'admin';
  setUserRole?: (role: 'client' | 'freelancer' | 'admin') => void;
  activeSidebar?: string;
  setActiveSidebar?: (tab: string) => void;
  onHomeClick: () => void;
  onLogout: () => void;
  onOpenMobileMenu?: () => void;
}

export default function DashboardHeader({
  lang,
  setLang,
  theme,
  setTheme,
  currentUser,
  userRole = 'client',
  setUserRole,
  setActiveSidebar,
  onHomeClick,
  onLogout
}: DashboardHeaderProps) {
  const session = useSession();
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const mobileSearchContainerRef = useRef<HTMLDivElement>(null);
  const mobileSearchBtnRef = useRef<HTMLButtonElement>(null);

  // Global Keyboard Shortcut (Cmd+K / Ctrl+K & ESC)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsSearchFocused(prev => {
          if (!prev) {
            setTimeout(() => searchInputRef.current?.focus(), 50);
          }
          return !prev;
        });
      }
      if (e.key === 'Escape') {
        setIsSearchFocused(false);
        setIsMobileSearchOpen(false);
        searchInputRef.current?.blur();
        mobileSearchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close search when clicking outside search container or on backdrop
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      // If user clicked or tapped the mobile toggle button, let button's onClick handle the toggle
      if (mobileSearchBtnRef.current && mobileSearchBtnRef.current.contains(target)) {
        return;
      }

      const insideDesktop = searchContainerRef.current && searchContainerRef.current.contains(target);
      const insideMobile = mobileSearchContainerRef.current && mobileSearchContainerRef.current.contains(target);

      if (!insideDesktop && !insideMobile) {
        setIsSearchFocused(false);
        setIsMobileSearchOpen(false);
      }
    };

    if (isSearchFocused || isMobileSearchOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isSearchFocused, isMobileSearchOpen]);

  const searchSuggestions = [
    {
      id: 'post-job',
      title: lang === 'VN' ? 'Đăng Job mới' : 'Post a New Job',
      category: lang === 'VN' ? 'Hành động nhanh' : 'Quick Action',
      icon: Briefcase,
      badge: 'Client',
      badgeColor: 'bg-blue-500/10 text-blue-600 border-blue-500/20',
      action: () => {
        if (setUserRole) setUserRole('client');
        if (setActiveSidebar) setActiveSidebar('post-job');
        setIsSearchFocused(false);
        setIsMobileSearchOpen(false);
      }
    },
    {
      id: 'job-list',
      title: lang === 'VN' ? 'Tìm việc làm Web3' : 'Browse Web3 Jobs',
      category: lang === 'VN' ? 'Thị trường' : 'Marketplace',
      icon: Search,
      badge: 'Freelancer',
      badgeColor: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20',
      action: () => {
        if (setUserRole) setUserRole('freelancer');
        if (setActiveSidebar) setActiveSidebar('job-list');
        setIsSearchFocused(false);
        setIsMobileSearchOpen(false);
      }
    },
    {
      id: 'ai-matching',
      title: lang === 'VN' ? 'AI Matching & Đề xuất tài năng' : 'AI Talent Matching & Suggestions',
      category: lang === 'VN' ? 'Trí tuệ nhân tạo' : 'AI Engine',
      icon: Sparkles,
      badge: 'Smart Match',
      badgeColor: 'bg-purple-500/10 text-purple-600 border-purple-500/20',
      action: () => {
        if (setActiveSidebar) setActiveSidebar('manage-jobs'); // AI Matching opens from each job there (ADR-058)
        setIsSearchFocused(false);
        setIsMobileSearchOpen(false);
      }
    },
    {
      id: 'escrow',
      title: lang === 'VN' ? 'Quản lý Hợp đồng Ký quỹ Smart Escrow' : 'Smart Escrow Contracts & Milestones',
      category: lang === 'VN' ? 'Hợp đồng' : 'Escrow',
      icon: ShieldCheck,
      badge: 'Arbitrum L2',
      badgeColor: 'bg-indigo-500/10 text-indigo-600 border-indigo-500/20',
      action: () => {
        if (setActiveSidebar) setActiveSidebar('escrow');
        setIsSearchFocused(false);
        setIsMobileSearchOpen(false);
      }
    },
    {
      id: 'wallet',
      title: lang === 'VN' ? 'Ví Web3 & Lịch sử giao dịch' : 'Web3 Multi-Wallet & Balances',
      category: lang === 'VN' ? 'Tài chính' : 'Finance',
      icon: Coins,
      badge: 'USDC / ETH',
      badgeColor: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
      action: () => {
        if (setActiveSidebar) setActiveSidebar('wallet');
        setIsSearchFocused(false);
        setIsMobileSearchOpen(false);
      }
    },
    {
      id: 'asset-marketplace',
      title: lang === 'VN' ? 'Thị trường NFT Deliverable Assets' : 'NFT Deliverable Asset Marketplace',
      category: lang === 'VN' ? 'Tài sản số' : 'Digital Assets',
      icon: Layers,
      badge: 'ERC-721',
      badgeColor: 'bg-cyan-500/10 text-cyan-600 border-cyan-500/20',
      action: () => {
        if (setActiveSidebar) setActiveSidebar('asset-marketplace');
        setIsSearchFocused(false);
        setIsMobileSearchOpen(false);
      }
    }
  ].filter((item) => item.id !== 'wallet' || isSandbox(session)); // ADR-054: testnet wallet only

  const filteredSuggestions = searchQuery.trim() === ''
    ? searchSuggestions
    : searchSuggestions.filter(item => 
        item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.category.toLowerCase().includes(searchQuery.toLowerCase())
      );

  const handleToggleTheme = () => {
    if (setTheme) {
      setTheme(theme === 'light' ? 'dark' : 'light');
    }
  };



  return (
    <>
      <header data-workspace-surface="header" className="sticky top-0 z-50 w-full bg-white dark:bg-[#121824] border-b border-border-primary/60 transition-colors duration-250 select-none">
        <div className="w-full px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          
          {/* Left Section: Brand Logo & Workspace Title */}
          <div className="flex items-center gap-3 sm:gap-6 shrink-0">
            <button
              type="button"
              onClick={onHomeClick}
              className="flex items-center gap-2.5 group cursor-pointer text-left focus:outline-none"
              title={lang === 'VN' ? 'Nhấn để về Trang chủ Prova' : 'Click to go back to Homepage'}
            >
              <LogoSVG className="w-7 h-7 sm:w-8 sm:h-8 group-hover:scale-105 transition-transform duration-200" />
              <div className="flex flex-col">
                <span className="text-lg sm:text-xl font-extrabold bg-gradient-to-r from-text-primary via-brand-cobalt to-[#0042D0] bg-clip-text text-transparent tracking-tight font-heading leading-tight">
                  Prova
                </span>
                <span className="text-[9px] font-bold tracking-wider uppercase text-text-muted leading-none hidden sm:block">
                  Workspace
                </span>
              </div>
            </button>
          </div>

          {/* Center Section: Interactive Illuminated In-Place Search Bar & Anchored Dropdown */}
          <div ref={searchContainerRef} data-tour="search" className="hidden md:flex items-center flex-1 max-w-lg mx-3 relative z-50">
            <div
              onClick={() => {
                setIsSearchFocused(true);
                searchInputRef.current?.focus();
              }}
              className={`relative w-full flex items-center transition-all duration-250 rounded-xl border cursor-text ${
                isSearchFocused
                  ? 'bg-white dark:bg-[#161F2E] border-brand-cobalt ring-4 ring-brand-cobalt/35 dark:ring-brand-cobalt/45 shadow-[0_0_35px_rgba(0,102,255,0.4)] dark:shadow-[0_0_40px_rgba(0,102,255,0.6)] z-50'
                  : 'bg-slate-100/90 dark:bg-slate-900/70 border-slate-200/80 dark:border-slate-800/90 hover:border-brand-cobalt/40 shadow-2xs hover:shadow-md'
              }`}
            >
              <Search
                className={`w-4 h-4 absolute left-3.5 transition-all duration-200 shrink-0 pointer-events-none ${
                  isSearchFocused ? 'text-brand-cobalt scale-110' : 'text-slate-400'
                }`}
              />
              <input
                ref={searchInputRef}
                id="workspace-search-input"
                type="text"
                value={searchQuery}
                onFocus={() => setIsSearchFocused(true)}
                onClick={(e) => {
                  e.stopPropagation();
                  setIsSearchFocused(true);
                }}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  lang === 'VN'
                    ? 'Tìm kiếm job, hợp đồng, NFT asset, tính năng...'
                    : 'Search jobs, contracts, NFT assets, features...'
                }
                className="w-full pl-10 pr-16 py-2 bg-transparent text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none"
              />
              <div className="absolute right-2.5 flex items-center gap-1.5">
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="hidden xl:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-200/60 dark:bg-slate-800 border border-slate-300/60 dark:border-slate-700/80 rounded shadow-2xs pointer-events-none">
                    <kbd className="font-sans">⌘</kbd>K
                  </span>
                )}
              </div>
            </div>

            {/* Anchored Suggestions Dropdown right under the illuminated search input */}
            <AnimatePresence>
              {isSearchFocused && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-[#121824] border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.35)] overflow-hidden z-50 p-2"
                >
                  <div className="px-3 py-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800/80 pb-2 mb-1">
                    <span>{lang === 'VN' ? 'Điều hướng & Thao tác nhanh' : 'Quick Navigation & Actions'}</span>
                    <span className="font-mono text-[9px] lowercase font-normal">ESC to close</span>
                  </div>

                  <div className="max-h-[320px] overflow-y-auto space-y-1">
                    {filteredSuggestions.length > 0 ? (
                      filteredSuggestions.map((item) => {
                        const IconComponent = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={item.action}
                            className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 border border-transparent hover:border-slate-200/60 dark:hover:border-slate-700/60 transition-all group text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-brand-cobalt flex items-center justify-center group-hover:scale-105 transition-transform shrink-0">
                                <IconComponent className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-brand-cobalt transition-colors truncate">
                                  {item.title}
                                </div>
                                <div className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                                  {item.category}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold border ${item.badgeColor}`}>
                                {item.badge}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-brand-cobalt group-hover:translate-x-0.5 transition-all" />
                            </div>
                          </button>
                        );
                      })
                    ) : (
                      <div className="py-6 text-center">
                        <Search className="w-6 h-6 text-slate-300 dark:text-slate-600 mx-auto mb-1.5 opacity-50" />
                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                          {lang === 'VN' ? 'Không tìm thấy kết quả phù hợp' : 'No matching results found'}
                        </p>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Right Section: Web3 Status, Actions, Noti, Language & Profile Avatar */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            
            {/* Mobile Search Button (1st tap opens, 2nd tap closes) */}
            <button
              ref={mobileSearchBtnRef}
              id="header-mobile-search-toggle-btn"
              type="button"
              onClick={() => {
                setIsMobileSearchOpen(prev => {
                  const nextState = !prev;
                  setIsSearchFocused(nextState);
                  if (nextState) {
                    setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
                  } else {
                    mobileSearchInputRef.current?.blur();
                  }
                  return nextState;
                });
              }}
              className={`md:hidden p-2 rounded-xl border transition-all cursor-pointer active:scale-95 ${
                isMobileSearchOpen
                  ? 'bg-brand-cobalt text-white border-brand-cobalt shadow-md shadow-brand-cobalt/25 ring-2 ring-brand-cobalt/30'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 border-border-primary/50 text-text-muted hover:text-text-primary'
              }`}
              title={
                lang === 'VN'
                  ? (isMobileSearchOpen ? 'Đóng tìm kiếm (nhấn lại để đóng)' : 'Mở tìm kiếm nhanh')
                  : (isMobileSearchOpen ? 'Close search (tap to close)' : 'Open quick search')
              }
              aria-expanded={isMobileSearchOpen}
              aria-label={lang === 'VN' ? 'Bật/Tắt thanh tìm kiếm' : 'Toggle search bar'}
            >
              {isMobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>
          
          {/* Arbitrum L2 Web3 Status Pill */}
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="hidden xl:inline text-[11px] font-mono font-semibold">0x7A3...8F2c</span>
            <span className="px-1.5 py-0.2 rounded text-[9px] font-extrabold uppercase bg-emerald-500/20">L2 Sync</span>
          </div>

          {userRole !== 'admin' && (
            <button
              type="button"
              data-tour="help"
              onClick={requestTourHelp}
              className="p-2 rounded-xl bg-bg-card hover:bg-bg-secondary border border-border-primary/60 text-text-primary transition-colors cursor-pointer active:scale-90 focus-visible:outline-2 focus-visible:outline-brand-cobalt"
              title={lang === 'VN' ? 'Xem hướng dẫn trang này' : "Show this page's guide"}
              aria-label={lang === 'VN' ? 'Xem hướng dẫn trang này' : "Show this page's guide"}
            >
              <CircleHelp className="w-4 h-4" />
            </button>
          )}

          <div data-tour="notifications" className="flex">
            <NotificationBell lang={lang} enabled={!!session} />
          </div>

          <div data-tour="cart" className="flex">
            <CartDropdown lang={lang} />
          </div>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={handleToggleTheme}
            className="p-2 rounded-xl bg-bg-card hover:bg-bg-secondary border border-border-primary/60 text-text-primary transition-colors cursor-pointer active:scale-90"
            title={theme === 'light' ? 'Chuyển sang Chế độ Tối' : 'Chuyển sang Chế độ Sáng'}
            aria-label="Toggle Theme"
          >
            {theme === 'light' ? (
              <Moon className="w-4 h-4 text-text-primary" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400 rotate-12 transition-transform duration-250" />
            )}
          </button>

          {/* Language Switcher */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setIsLangMenuOpen(!isLangMenuOpen)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg-card hover:bg-bg-secondary border border-border-primary/60 text-xs font-bold text-text-primary transition-colors cursor-pointer active:scale-95"
            >
              <Globe className="w-3.5 h-3.5 text-text-muted" />
              <span>{lang}</span>
            </button>

            <AnimatePresence>
              {isLangMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsLangMenuOpen(false)} />
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.95 }}
                    className="absolute right-0 mt-2 z-50 w-28 bg-white dark:bg-[#121824] border border-border-primary/60 rounded-xl shadow-xl overflow-hidden py-1"
                  >
                    <button
                      onClick={() => { if (setLang) setLang('VN'); setIsLangMenuOpen(false); }}
                      className={`w-full text-left px-3 py-2 text-xs font-bold transition-colors ${lang === 'VN' ? 'bg-brand-cobalt/10 text-brand-cobalt' : 'text-text-primary hover:bg-bg-secondary'}`}
                    >
                      Tiếng Việt
                    </button>
                    <button
                      onClick={() => { if (setLang) setLang('EN'); setIsLangMenuOpen(false); }}
                      className={`w-full text-left px-3 py-2 text-xs font-bold transition-colors ${lang === 'EN' ? 'bg-brand-cobalt/10 text-brand-cobalt' : 'text-text-primary hover:bg-bg-secondary'}`}
                    >
                      English
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          <div data-tour="account-menu" className="flex">
          <UserProfileDropdown lang={lang} userRole={userRole} currentUser={currentUser}
            onNavigate={userRole === 'admin' ? undefined : tab => { if (setActiveSidebar) setActiveSidebar(tab); else requestOpen({tab}); }}
            roleSwitch={userRole !== 'admin'} onLogout={onLogout} />
          </div>

        </div>

      </div>

      {/* ---------------- MOBILE EXPANDABLE SEARCH BAR (INSIDE HEADER) ---------------- */}
      <AnimatePresence>
        {isMobileSearchOpen && (
          <motion.div
            ref={mobileSearchContainerRef}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="md:hidden px-4 pb-3 pt-1 border-t border-slate-200/60 dark:border-slate-800/60 overflow-hidden relative z-50 bg-white dark:bg-[#121824]"
          >
            <div className="relative flex items-center rounded-xl border border-brand-cobalt ring-4 ring-brand-cobalt/35 bg-white dark:bg-[#161F2E] shadow-[0_0_25px_rgba(0,102,255,0.35)]">
              <Search className="w-4 h-4 absolute left-3 text-brand-cobalt pointer-events-none" />
              <input
                ref={mobileSearchInputRef}
                id="workspace-mobile-search-input"
                type="text"
                value={searchQuery}
                onFocus={() => {
                  setIsSearchFocused(true);
                  setIsMobileSearchOpen(true);
                }}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'VN' ? 'Tìm kiếm nhanh job, hợp đồng, NFT...' : 'Search jobs, escrow, NFTs...'}
                className="w-full pl-9 pr-20 py-2.5 bg-transparent text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none"
              />
              <div className="absolute right-2.5 flex items-center gap-1.5">
                {searchQuery && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSearchQuery('');
                      mobileSearchInputRef.current?.focus();
                    }}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                    title={lang === 'VN' ? 'Xóa nội dung' : 'Clear search'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsMobileSearchOpen(false);
                    setIsSearchFocused(false);
                    mobileSearchInputRef.current?.blur();
                  }}
                  className="px-2 py-0.5 rounded-md text-[10px] font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 transition-colors cursor-pointer"
                  title={lang === 'VN' ? 'Đóng tìm kiếm' : 'Close search'}
                >
                  {lang === 'VN' ? 'Đóng' : 'Close'}
                </button>
              </div>
            </div>

            {/* Mobile Suggestions list */}
            <div className="mt-2 bg-white dark:bg-[#121824] rounded-xl border border-slate-200 dark:border-slate-800 p-2 max-h-60 overflow-y-auto space-y-1 shadow-xl">
              <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                {lang === 'VN' ? 'Gợi ý nhanh' : 'Quick Actions'}
              </div>
              {filteredSuggestions.length > 0 ? (
                filteredSuggestions.map((item) => {
                  const IconComp = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.action}
                      className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/80 text-left transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-brand-cobalt flex items-center justify-center shrink-0">
                          <IconComp className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                            {item.title}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {item.category}
                          </div>
                        </div>
                      </div>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border shrink-0 ${item.badgeColor}`}>
                        {item.badge}
                      </span>
                    </button>
                  );
                })
              ) : (
                <div className="py-4 text-center text-xs text-slate-400">
                  {lang === 'VN' ? 'Không tìm thấy kết quả' : 'No results found'}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>

    {/* ---------------- DARKENED BACKDROP FOR OUTSIDE (PORTALED TO DOCUMENT BODY) ---------------- */}
    {typeof document !== 'undefined' &&
      createPortal(
        <AnimatePresence>
          {(isSearchFocused || isMobileSearchOpen) && (
            <motion.div
              key="workspace-search-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onMouseDown={() => {
                setIsSearchFocused(false);
                setIsMobileSearchOpen(false);
                searchInputRef.current?.blur();
                mobileSearchInputRef.current?.blur();
              }}
              onTouchStart={() => {
                setIsSearchFocused(false);
                setIsMobileSearchOpen(false);
                searchInputRef.current?.blur();
                mobileSearchInputRef.current?.blur();
              }}
              onClick={() => {
                setIsSearchFocused(false);
                setIsMobileSearchOpen(false);
                searchInputRef.current?.blur();
                mobileSearchInputRef.current?.blur();
              }}
              className="fixed inset-0 top-16 z-40 bg-slate-950/75 dark:bg-black/80 backdrop-blur-[2px] transition-opacity cursor-pointer pointer-events-auto"
            />
          )}
        </AnimatePresence>,
        document.body
      )}
  </>
  );
}
