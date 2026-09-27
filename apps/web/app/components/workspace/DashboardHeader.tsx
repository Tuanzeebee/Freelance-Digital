"use client";

import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ShieldCheck, 
  Search, 
  Bell, 
  Globe, 
  Moon, 
  Sun, 
  Home, 
  LogOut, 
  CheckCircle2, 
  Layers, 
  ChevronDown,
  X,
  Sparkles,
  ArrowRight,
  Briefcase,
  Coins,
  ShoppingCart,
  Trash2,
  ShoppingBag,
  Lock,
  Download,
} from 'lucide-react';
import { LogoSVG } from '../shared/LogoSVG';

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
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const [isNotiOpen, setIsNotiOpen] = useState(false);
  const [unreadNotiCount, setUnreadNotiCount] = useState(3);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [cartItems, setCartItems] = useState([
    {
      id: 'cart-1',
      title: 'DeFi Yield Aggregator v2 Protocol',
      category: 'Code',
      price: 1.25,
      license: 'Commercial',
      image: 'https://picsum.photos/seed/defi2/80/80'
    },
    {
      id: 'cart-2',
      title: 'Fintech Crypto Mobile UI/UX Kit',
      category: 'UI/UX Design',
      price: 0.45,
      license: 'Personal',
      image: 'https://picsum.photos/seed/figma2/80/80'
    }
  ]);

  // Cart deletion confirmation modal state
  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    item: { id: string; title: string; price: number } | null;
    isAll: boolean;
  }>({
    isOpen: false,
    item: null,
    isAll: false
  });

  // Deletion success toast/banner state
  const [deleteSuccessMessage, setDeleteSuccessMessage] = useState<string | null>(null);

  // Escrow Checkout Modal state
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [isProcessingCheckout, setIsProcessingCheckout] = useState(false);
  const [checkoutSuccessModal, setCheckoutSuccessModal] = useState<{
    isOpen: boolean;
    txHash: string;
    totalEth: number;
    totalUsd: number;
    items: Array<{ id: string; title: string; price: number; license: string; image?: string }>;
  } | null>(null);

  // Cart item deletion handlers
  const handleRequestDeleteItem = (item: { id: string; title: string; price: number }) => {
    setDeleteModal({ isOpen: true, item, isAll: false });
  };

  const handleRequestClearAll = () => {
    setDeleteModal({ isOpen: true, item: null, isAll: true });
  };

  const handleConfirmDelete = () => {
    if (deleteModal.isAll) {
      setCartItems([]);
      setDeleteSuccessMessage(
        lang === 'VN' 
          ? 'Đã xóa toàn bộ sản phẩm khỏi giỏ hàng thành công!' 
          : 'All items have been successfully removed from your cart!'
      );
    } else if (deleteModal.item) {
      const removedTitle = deleteModal.item.title;
      setCartItems(prev => prev.filter(i => i.id !== deleteModal.item!.id));
      setDeleteSuccessMessage(
        lang === 'VN'
          ? `Đã xóa "${removedTitle}" khỏi giỏ hàng thành công!`
          : `Successfully removed "${removedTitle}" from cart!`
      );
    }
    setDeleteModal({ isOpen: false, item: null, isAll: false });
    setTimeout(() => {
      setDeleteSuccessMessage(null);
    }, 3500);
  };

  // Escrow Checkout handlers
  const handleOpenCheckoutModal = () => {
    setIsCartOpen(false);
    setIsCheckoutModalOpen(true);
  };

  const handleConfirmEscrowPayment = () => {
    setIsProcessingCheckout(true);
    setTimeout(() => {
      const totalEth = cartItems.reduce((sum, item) => sum + item.price, 0);
      const totalUsd = totalEth * 1968;
      const purchasedItems = [...cartItems];
      const randomHash = '0x' + Array.from({ length: 40 }, () => Math.floor(Math.random() * 16).toString(16)).join('');

      setIsProcessingCheckout(false);
      setIsCheckoutModalOpen(false);
      setCartItems([]);
      setCheckoutSuccessModal({
        isOpen: true,
        txHash: randomHash,
        totalEth,
        totalUsd,
        items: purchasedItems
      });
    }, 1500);
  };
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
        if (setActiveSidebar) setActiveSidebar('ai-matching');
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
  ];

  const filteredSuggestions = searchQuery.trim() === ''
    ? searchSuggestions
    : searchSuggestions.filter(item => 
        item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.category.toLowerCase().includes(searchQuery.toLowerCase())
      );

  const notifications = [
    {
      id: 1,
      title: lang === 'VN' ? 'Ký quỹ Smart Escrow đã kích hoạt' : 'Smart Escrow Contract Activated',
      desc: lang === 'VN' ? 'Hợp đồng 2.500 USDC cho dự án Web3 dApp đã được bảo chứng trên Arbitrum.' : '2,500 USDC contract for Web3 dApp locked on Arbitrum.',
      time: '5m ago',
      unread: true
    },
    {
      id: 2,
      title: lang === 'VN' ? 'Đề xuất ứng tuyển mới' : 'New Job Proposal Received',
      desc: lang === 'VN' ? 'Freelancer Nguyễn Minh Anh vừa nộp hồ sơ kèm NFT Proof.' : 'Freelancer Nguyen Minh Anh submitted proposal with NFT Proof.',
      time: '24m ago',
      unread: true
    },
    {
      id: 3,
      title: lang === 'VN' ? 'AI Matching hoàn tất phân tích' : 'AI Matchmaking Completed',
      desc: lang === 'VN' ? 'Độ tương thích năng lực đạt 98.4% với yêu cầu dự án của bạn.' : 'Capability match score 98.4% reached for your project.',
      time: '1h ago',
      unread: true
    }
  ];

  const handleToggleTheme = () => {
    if (setTheme) {
      setTheme(theme === 'light' ? 'dark' : 'light');
    }
  };

  const getUserInitial = () => {
    if (currentUser?.fullName) {
      return currentUser.fullName.charAt(0).toUpperCase();
    }
    return userRole === 'freelancer' ? 'M' : 'H';
  };

  const getUserDisplayName = () => {
    if (currentUser?.fullName) return currentUser.fullName;
    if (userRole === 'freelancer') return 'Nguyễn Minh Anh';
    if (userRole === 'admin') return 'Admin Moderator';
    return 'Trần Quang Huy';
  };

  const getUserEmail = () => {
    if (currentUser?.email) return currentUser.email;
    if (userRole === 'freelancer') return 'freelancer@prova.network';
    if (userRole === 'admin') return 'security@prova.network';
    return 'client@prova.network';
  };

  return (
    <>
      <header className="sticky top-0 z-50 w-full bg-white dark:bg-[#121824] border-b border-border-primary/60 transition-colors duration-250 select-none">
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
          <div ref={searchContainerRef} className="hidden md:flex items-center flex-1 max-w-lg mx-3 relative z-50">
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

          {/* Direct Return to Home Button */}
          <button
            type="button"
            onClick={onHomeClick}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 border border-border-primary/50 text-text-muted hover:text-text-primary text-xs font-bold transition-all cursor-pointer shadow-2xs active:scale-95"
            title={lang === 'VN' ? 'Về Trang chủ' : 'Back to Home'}
          >
            <Home className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{lang === 'VN' ? 'Trang chủ' : 'Home'}</span>
          </button>

          {/* Notifications Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsNotiOpen(!isNotiOpen)}
              className="relative p-2 rounded-xl bg-bg-card hover:bg-bg-secondary border border-border-primary/60 text-text-primary transition-colors cursor-pointer active:scale-90"
              title={lang === 'VN' ? 'Thông báo' : 'Notifications'}
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4 text-text-primary" />
              {unreadNotiCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full ring-2 ring-white dark:ring-[#121824]" />
              )}
            </button>

            <AnimatePresence>
              {isNotiOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsNotiOpen(false)} />
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.95 }}
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    className="absolute right-0 mt-2 z-50 w-80 sm:w-92 bg-white dark:bg-[#121824] border border-border-primary/70 rounded-2xl shadow-2xl overflow-hidden p-0"
                  >
                    <div className="px-4 py-3 border-b border-border-primary/60 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/40">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-text-primary font-heading">
                          {lang === 'VN' ? 'Thông báo hệ thống' : 'Notifications'}
                        </span>
                        {unreadNotiCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-brand-cobalt text-white">
                            {unreadNotiCount}
                          </span>
                        )}
                      </div>
                      <button
                        onClick={() => setUnreadNotiCount(0)}
                        className="text-[11px] font-semibold text-brand-cobalt hover:underline cursor-pointer"
                      >
                        {lang === 'VN' ? 'Đã đọc tất cả' : 'Mark all read'}
                      </button>
                    </div>

                    <div className="divide-y divide-border-primary/40 max-h-80 overflow-y-auto">
                      {notifications.map((n) => (
                        <div key={n.id} className="p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-text-primary leading-snug">{n.title}</p>
                            <span className="text-[10px] text-text-muted whitespace-nowrap">{n.time}</span>
                          </div>
                          <p className="text-[11px] text-text-muted mt-1 leading-relaxed">{n.desc}</p>
                        </div>
                      ))}
                    </div>

                    <div className="p-2 border-t border-border-primary/40 text-center bg-slate-50/50 dark:bg-slate-900/30">
                      <button 
                        onClick={() => {
                          if (setActiveSidebar) setActiveSidebar('transactions');
                          setIsNotiOpen(false);
                        }}
                        className="text-xs font-bold text-brand-cobalt hover:underline cursor-pointer"
                      >
                        {lang === 'VN' ? 'Xem tất cả hoạt động' : 'View all activity'}
                      </button>
                    </div>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          {/* Shopping Cart Dropdown (Nút Giỏ hàng đặt giữa nút chuông và nút đổi theme) */}
          <div className="relative">
            <button
              id="header-cart-btn"
              type="button"
              onClick={() => setIsCartOpen(!isCartOpen)}
              className="relative p-2 rounded-xl bg-bg-card hover:bg-bg-secondary border border-border-primary/60 text-text-primary transition-colors cursor-pointer active:scale-90 group"
              title={lang === 'VN' ? 'Giỏ hàng tài sản số' : 'Digital Assets Cart'}
              aria-label="Shopping Cart"
            >
              <ShoppingCart className="w-4 h-4 text-text-primary group-hover:text-brand-cobalt transition-colors" />
              {cartItems.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-brand-cobalt text-white text-[9px] font-extrabold flex items-center justify-center shadow-xs ring-2 ring-white dark:ring-[#121824]">
                  {cartItems.length}
                </span>
              )}
            </button>

            <AnimatePresence>
              {isCartOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsCartOpen(false)} />
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.95 }}
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    className="absolute right-0 mt-2 z-50 w-80 sm:w-96 bg-white dark:bg-[#121824] border border-border-primary/70 rounded-2xl shadow-2xl overflow-hidden p-0 text-left"
                  >
                    {/* Cart Header */}
                    <div className="px-4 py-3 border-b border-border-primary/60 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/40">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center">
                          <ShoppingCart className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-extrabold uppercase tracking-wider text-text-primary font-heading">
                          {lang === 'VN' ? 'Giỏ hàng tài sản số' : 'Digital Assets Cart'}
                        </span>
                        {cartItems.length > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-brand-cobalt/15 text-brand-cobalt">
                            {cartItems.length} {lang === 'VN' ? 'mục' : 'items'}
                          </span>
                        )}
                      </div>
                      {cartItems.length > 0 && (
                        <button
                          type="button"
                          onClick={handleRequestClearAll}
                          className="text-[11px] font-semibold text-rose-500 hover:text-rose-600 transition-colors cursor-pointer"
                        >
                          {lang === 'VN' ? 'Xóa tất cả' : 'Clear all'}
                        </button>
                      )}
                    </div>

                    {/* Cart Content */}
                    {cartItems.length > 0 ? (
                      <>
                        <div className="divide-y divide-border-primary/40 max-h-72 overflow-y-auto p-1">
                          {cartItems.map((item) => (
                            <div key={item.id} className="p-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-xl transition-colors flex items-center gap-3">
                              <img
                                src={item.image}
                                alt={item.title}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-xl object-cover border border-border-primary/60 shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-text-primary truncate leading-tight">
                                  {item.title}
                                </p>
                                <div className="flex items-center gap-2 mt-1">
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                    {item.category}
                                  </span>
                                  <span className="text-[10px] text-text-muted">
                                    {item.license}
                                  </span>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-xs font-mono font-bold text-brand-cobalt">
                                  {item.price} ETH
                                </p>
                                <button
                                  type="button"
                                  onClick={() => handleRequestDeleteItem(item)}
                                  className="text-text-muted hover:text-rose-500 p-1 transition-colors cursor-pointer mt-0.5 inline-block"
                                  title={lang === 'VN' ? 'Xóa khỏi giỏ' : 'Remove'}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Cart Summary & Actions */}
                        <div className="p-4 border-t border-border-primary/50 bg-slate-50/60 dark:bg-slate-900/40 space-y-3">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-text-muted">{lang === 'VN' ? 'Tổng thanh toán:' : 'Total Amount:'}</span>
                            <div className="text-right">
                              <span className="text-sm font-bold font-mono text-brand-cobalt">
                                {cartItems.reduce((sum, item) => sum + item.price, 0).toFixed(2)} ETH
                              </span>
                              <p className="text-[10px] font-mono text-text-muted">
                                ≈ ${(cartItems.reduce((sum, item) => sum + item.price, 0) * 1968).toLocaleString()} USD
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (setActiveSidebar) setActiveSidebar('asset-marketplace');
                                setIsCartOpen(false);
                              }}
                              className="px-3 py-2 rounded-xl border border-border-primary/80 hover:bg-white dark:hover:bg-slate-800 text-text-primary text-xs font-bold transition-all text-center cursor-pointer"
                            >
                              {lang === 'VN' ? 'Xem chợ NFT' : 'Explore Assets'}
                            </button>

                            <button
                              type="button"
                              onClick={handleOpenCheckoutModal}
                              className="px-3 py-2 rounded-xl bg-gradient-to-r from-brand-cobalt to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white text-xs font-extrabold shadow-md shadow-brand-cobalt/25 transition-all text-center cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-blue-200" />
                              <span>{lang === 'VN' ? 'Thanh toán Escrow' : 'Escrow Checkout'}</span>
                            </button>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="p-8 text-center space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-text-muted mx-auto flex items-center justify-center">
                          <ShoppingBag className="w-6 h-6 opacity-40" />
                        </div>
                        <p className="text-xs font-bold text-text-primary">
                          {lang === 'VN' ? 'Giỏ hàng của bạn đang trống' : 'Your cart is empty'}
                        </p>
                        <p className="text-[11px] text-text-muted max-w-xs mx-auto">
                          {lang === 'VN' ? 'Khám phá các source code, UI/UX Kit và dApp Web3 trên Chợ NFT.' : 'Explore source code, UI/UX kits, and Web3 dApps on Marketplace.'}
                        </p>
                        {setActiveSidebar && (
                          <button
                            onClick={() => {
                              setActiveSidebar('asset-marketplace');
                              setIsCartOpen(false);
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-cobalt text-white text-xs font-bold hover:bg-blue-600 transition-colors shadow-sm cursor-pointer"
                          >
                            <span>{lang === 'VN' ? 'Khám phá Chợ NFT' : 'Browse Marketplace'}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </motion.div>
                </>
              )}
            </AnimatePresence>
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

          {/* User Account Profile Menu Dropdown */}
          <div className="relative pl-1">
            <button
              type="button"
              onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
              className="flex items-center gap-2 p-1.5 sm:px-3 sm:py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-blue-500/10 border border-border-primary/60 hover:border-brand-cobalt/30 transition-all cursor-pointer active:scale-95"
            >
              <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-brand-cobalt to-[#0042D0] text-white flex items-center justify-center text-xs font-extrabold shadow-sm">
                {getUserInitial()}
              </div>
              <div className="hidden md:flex flex-col text-left">
                <span className="text-xs font-bold text-text-primary leading-tight max-w-[110px] truncate">
                  {getUserDisplayName()}
                </span>
                <span className="text-[10px] font-semibold text-text-muted capitalize leading-none">
                  {userRole}
                </span>
              </div>
              <ChevronDown className={`w-3.5 h-3.5 text-text-muted transition-transform duration-200 hidden sm:block ${isProfileMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
              {isProfileMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsProfileMenuOpen(false)} />
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.95 }}
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    className="absolute right-0 mt-2 z-50 w-64 bg-white dark:bg-[#121824] border border-border-primary/70 rounded-2xl shadow-2xl overflow-hidden p-2 text-left"
                  >
                    {/* User Info Header */}
                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl mb-2">
                      <p className="text-xs font-extrabold text-text-primary truncate">{getUserDisplayName()}</p>
                      <p className="text-[11px] text-text-muted truncate mt-0.5">{getUserEmail()}</p>
                      <div className="mt-2 flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded text-[9px] font-extrabold uppercase bg-brand-cobalt text-white">
                          {userRole}
                        </span>
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> KYC Verified
                        </span>
                      </div>
                    </div>

                    {/* Switch Roles quick selector */}
                    {setUserRole && (
                      <div className="px-2 py-1.5">
                        <p className="text-[10px] font-extrabold uppercase text-text-muted tracking-wider mb-1.5">
                          {lang === 'VN' ? 'Đổi vai trò làm việc' : 'Switch Workspace'}
                        </p>
                        <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-slate-900/60 p-1 rounded-xl">
                          <button
                            onClick={() => {
                              setUserRole('client');
                              if (setActiveSidebar) setActiveSidebar('post-job');
                              setIsProfileMenuOpen(false);
                            }}
                            className={`py-1 rounded-lg text-[9px] font-extrabold uppercase transition-all cursor-pointer ${userRole === 'client' ? 'bg-blue-600 text-white shadow-xs' : 'text-text-muted hover:text-text-primary'}`}
                          >
                            Client
                          </button>
                          <button
                            onClick={() => {
                              setUserRole('freelancer');
                              if (setActiveSidebar) setActiveSidebar('job-recommendations');
                              setIsProfileMenuOpen(false);
                            }}
                            className={`py-1 rounded-lg text-[9px] font-extrabold uppercase transition-all cursor-pointer ${userRole === 'freelancer' ? 'bg-blue-600 text-white shadow-xs' : 'text-text-muted hover:text-text-primary'}`}
                          >
                            Free
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="my-1.5 h-[1px] bg-border-primary/50" />

                    {/* Navigation shortcuts inside Dashboard */}
                    <div className="space-y-0.5">
                      <button
                        onClick={() => {
                          if (setActiveSidebar) setActiveSidebar('profile');
                          setIsProfileMenuOpen(false);
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-text-primary hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <span>{lang === 'VN' ? 'Hồ sơ cá nhân' : 'My Profile'}</span>
                        <Sparkles className="w-3.5 h-3.5 text-brand-cobalt" />
                      </button>
                      <button
                        onClick={() => {
                          if (setActiveSidebar) setActiveSidebar('wallet');
                          setIsProfileMenuOpen(false);
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-text-primary hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <span>{lang === 'VN' ? 'Ví & Doanh thu' : 'Wallet & Earnings'}</span>
                        <span className="text-[10px] font-mono text-emerald-500 font-bold">2.500 USDC</span>
                      </button>
                      <button
                        onClick={() => {
                          if (setActiveSidebar) setActiveSidebar('settings');
                          setIsProfileMenuOpen(false);
                        }}
                        className="w-full flex items-center px-3 py-2 rounded-xl text-xs font-bold text-text-primary hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        {lang === 'VN' ? 'Cài đặt tài khoản' : 'Account Settings'}
                      </button>
                    </div>

                    <div className="my-1.5 h-[1px] bg-border-primary/50" />

                    {/* Exit to Landing Page */}
                    <button
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onHomeClick();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-text-muted hover:text-text-primary hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Home className="w-3.5 h-3.5" />
                      <span>{lang === 'VN' ? 'Quay lại Trang chủ' : 'Return to Landing Page'}</span>
                    </button>

                    {/* Logout Button */}
                    <button
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{lang === 'VN' ? 'Đăng xuất an toàn' : 'Sign Out Securely'}</span>
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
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

    {/* ========================================================================= */}
    {/* POPUP 1: MODAL XÁC NHẬN XÓA TÀI SẢN KHỎI GIỎ HÀNG */}
    {/* ========================================================================= */}
    <AnimatePresence>
      {deleteModal.isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setDeleteModal({ isOpen: false, item: null, isAll: false })}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="relative w-full max-w-md bg-white dark:bg-[#121824] border border-border-primary rounded-2xl shadow-2xl overflow-hidden p-6 z-10 text-left"
          >
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-extrabold font-heading text-text-primary">
                  {deleteModal.isAll 
                    ? (lang === 'VN' ? 'Xóa tất cả sản phẩm khỏi giỏ hàng?' : 'Clear all items from cart?')
                    : (lang === 'VN' ? 'Xác nhận xóa tài sản số?' : 'Remove asset from cart?')}
                </h3>
                <p className="text-xs text-text-muted mt-1.5 leading-relaxed">
                  {deleteModal.isAll 
                    ? (lang === 'VN' 
                        ? 'Toàn bộ tài sản số và giấy phép bản quyền đang chọn trong giỏ hàng sẽ bị xóa.' 
                        : 'All digital assets and selected licenses in your cart will be removed.')
                    : (lang === 'VN'
                        ? `Bạn có chắc muốn xóa "${deleteModal.item?.title}" (${deleteModal.item?.price} ETH) khỏi giỏ hàng?`
                        : `Are you sure you want to remove "${deleteModal.item?.title}" (${deleteModal.item?.price} ETH) from your cart?`)}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 mt-6 pt-4 border-t border-border-primary/50">
              <button
                type="button"
                onClick={() => setDeleteModal({ isOpen: false, item: null, isAll: false })}
                className="px-4 py-2.5 rounded-xl border border-border-primary hover:bg-slate-100 dark:hover:bg-slate-800 text-text-primary text-xs font-bold transition-all cursor-pointer"
              >
                {lang === 'VN' ? 'Hủy bỏ' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold shadow-md shadow-rose-500/20 transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'VN' ? 'Xác nhận xóa' : 'Confirm Delete'}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>

    {/* ========================================================================= */}
    {/* POPUP 2: TOAST THÔNG BÁO XÓA THÀNH CÔNG */}
    {/* ========================================================================= */}
    <AnimatePresence>
      {deleteSuccessMessage && (
        <motion.div
          initial={{ opacity: 0, y: -20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -20, scale: 0.95 }}
          transition={{ duration: 0.2 }}
          className="fixed top-20 right-4 sm:right-8 z-[110] flex items-center gap-3 px-4 py-3 bg-white dark:bg-[#121824] border border-emerald-500/30 text-text-primary rounded-2xl shadow-xl shadow-emerald-500/5 max-w-sm"
        >
          <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <p className="text-xs font-bold text-text-primary leading-tight">
            {deleteSuccessMessage}
          </p>
          <button
            type="button"
            onClick={() => setDeleteSuccessMessage(null)}
            className="text-text-muted hover:text-text-primary p-1 cursor-pointer ml-auto"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>

    {/* ========================================================================= */}
    {/* POPUP 3: MODAL XÁC NHẬN THANH TOÁN ESCROW KÝ QUỸ */}
    {/* ========================================================================= */}
    <AnimatePresence>
      {isCheckoutModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!isProcessingCheckout) setIsCheckoutModalOpen(false);
            }}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="relative w-full max-w-lg bg-white dark:bg-[#121824] border border-border-primary rounded-3xl shadow-2xl overflow-hidden p-6 z-10 text-left max-h-[90vh] flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-border-primary/60">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt border border-brand-cobalt/20 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold font-heading text-text-primary">
                    {lang === 'VN' ? 'Xác nhận Thanh toán & Ký quỹ Escrow' : 'Confirm Escrow Checkout'}
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">Arbitrum One L2 Escrow Vault</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isProcessingCheckout) setIsCheckoutModalOpen(false);
                }}
                className="p-2 rounded-xl text-text-muted hover:text-text-primary hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Order Items List */}
            <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
              <div className="space-y-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-text-muted font-heading">
                  {lang === 'VN' ? 'Danh sách tài sản số mua' : 'Purchased Digital Assets'} ({cartItems.length})
                </span>
                <div className="space-y-2">
                  {cartItems.map((item) => (
                    <div key={item.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border-primary/60 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={item.image}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-xl object-cover border border-border-primary/50 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-text-primary truncate">{item.title}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-brand-cobalt/10 text-brand-cobalt">
                              {item.license} License
                            </span>
                            <span className="text-[10px] text-text-muted">{item.category}</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-mono font-bold text-brand-cobalt">{item.price} ETH</p>
                        <p className="text-[10px] font-mono text-text-muted">≈ ${(item.price * 1968).toFixed(0)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Escrow Smart Contract Guarantee */}
              <div className="p-3.5 rounded-2xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-500/20 text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-extrabold">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{lang === 'VN' ? 'Cam kết bảo vệ quyền lợi Escrow 100%' : '100% Escrow Protection'}</span>
                </div>
                <p className="text-[11px] text-text-muted leading-relaxed">
                  {lang === 'VN' 
                    ? 'Số tiền ETH sẽ được khóa trong Smart Contract ký quỹ. Sau khi giao dịch hoàn tất, bạn lập tức nhận NFT chứng nhận quyền sở hữu và link tải full source code/asset.'
                    : 'Your ETH is securely locked in the Escrow Smart Contract. Once confirmed, you immediately receive the NFT Ownership Certificate and full source code download links.'}
                </p>
              </div>

              {/* Cost Summary Breakdown */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-border-primary/60 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-muted">{lang === 'VN' ? 'Tạm tính tài sản' : 'Assets Subtotal'}</span>
                  <span className="font-mono font-bold text-text-primary">
                    {cartItems.reduce((sum, item) => sum + item.price, 0).toFixed(2)} ETH
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-muted">{lang === 'VN' ? 'Phí nền tảng Escrow' : 'Escrow Vault Fee'}</span>
                  <span className="font-mono font-bold text-emerald-500">0.00 ETH (Free)</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-muted">{lang === 'VN' ? 'Ước tính phí Gas (Arbitrum)' : 'Est. Gas (Arbitrum)'}</span>
                  <span className="font-mono font-bold text-text-primary">~0.0001 ETH (~$0.02)</span>
                </div>
                <div className="pt-2 border-t border-border-primary/60 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-text-primary">{lang === 'VN' ? 'Tổng thanh toán Escrow' : 'Total Escrow Payment'}</span>
                  <div className="text-right">
                    <span className="text-base font-bold font-mono text-brand-cobalt">
                      {cartItems.reduce((sum, item) => sum + item.price, 0).toFixed(2)} ETH
                    </span>
                    <p className="text-[10px] font-mono text-text-muted">
                      ≈ ${(cartItems.reduce((sum, item) => sum + item.price, 0) * 1968).toLocaleString()} USD
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="pt-4 border-t border-border-primary/60 flex items-center justify-between gap-3">
              <div className="text-[11px] text-text-muted font-mono hidden sm:block">
                Ví: <span className="font-bold text-text-primary">0x7A3...8F2c</span>
              </div>
              <div className="flex items-center gap-2 ml-auto w-full sm:w-auto">
                <button
                  type="button"
                  disabled={isProcessingCheckout}
                  onClick={() => setIsCheckoutModalOpen(false)}
                  className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl border border-border-primary hover:bg-slate-100 dark:hover:bg-slate-800 text-text-primary text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                >
                  {lang === 'VN' ? 'Hủy bỏ' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={isProcessingCheckout}
                  onClick={handleConfirmEscrowPayment}
                  className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-gradient-to-r from-brand-cobalt to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white text-xs font-extrabold shadow-lg shadow-brand-cobalt/25 transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-95 disabled:opacity-60"
                >
                  {isProcessingCheckout ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>{lang === 'VN' ? 'Đang ký Hợp đồng Smart Contract...' : 'Signing Smart Contract...'}</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4 text-blue-200" />
                      <span>{lang === 'VN' ? 'Ký giao dịch & Thanh toán' : 'Sign & Pay Escrow'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>

    {/* ========================================================================= */}
    {/* POPUP 4: MODAL THANH TOÁN ESCROW THÀNH CÔNG */}
    {/* ========================================================================= */}
    <AnimatePresence>
      {checkoutSuccessModal?.isOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCheckoutSuccessModal(null)}
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="relative w-full max-w-lg bg-white dark:bg-[#121824] border border-border-primary rounded-3xl shadow-2xl overflow-hidden p-6 sm:p-8 z-10 text-center space-y-5 max-h-[90vh] flex flex-col"
          >
            {/* Animated Celebration Icon */}
            <div className="mx-auto w-16 h-16 rounded-3xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shadow-lg shadow-emerald-500/10">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xl font-extrabold font-heading text-text-primary">
                {lang === 'VN' ? 'Thanh toán Escrow Thành công! 🎉' : 'Escrow Payment Confirmed! 🎉'}
              </h3>
              <p className="text-xs text-text-muted max-w-sm mx-auto leading-relaxed">
                {lang === 'VN'
                  ? 'Khoản thanh toán đã được khóa an toàn trong Escrow Vault. Giấy chứng nhận quyền sở hữu NFT và mã nguồn đã được kích hoạt!'
                  : 'Funds securely locked in Escrow Vault. NFT Ownership Certificate and source code access have been unlocked!'}
              </p>
            </div>

            {/* Transaction Receipt Badge */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-border-primary/60 text-left space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-text-muted font-heading">
                  {lang === 'VN' ? 'Mã biên nhận On-Chain' : 'On-Chain Receipt'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  Arbitrum L2 · Verified
                </span>
              </div>
              <div className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-text-muted">TxHash:</span>
                  <span className="font-mono font-bold text-brand-cobalt text-[11px]">
                    {checkoutSuccessModal.txHash.slice(0, 10)}...{checkoutSuccessModal.txHash.slice(-8)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-text-muted">{lang === 'VN' ? 'Tổng giá trị ký quỹ:' : 'Total Escrow Amount:'}</span>
                  <span className="font-mono font-bold text-text-primary">
                    {checkoutSuccessModal.totalEth.toFixed(2)} ETH (≈ ${checkoutSuccessModal.totalUsd.toLocaleString()} USD)
                  </span>
                </div>
              </div>
            </div>

            {/* Unlocked Deliverables List */}
            <div className="space-y-2 text-left max-h-40 overflow-y-auto pr-1">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-text-muted font-heading">
                {lang === 'VN' ? 'Tài nguyên đã mở khóa' : 'Unlocked Deliverables'} ({checkoutSuccessModal.items.length})
              </span>
              {checkoutSuccessModal.items.map((item) => (
                <div key={item.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-border-primary/50 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-text-primary truncate">{item.title}</p>
                    <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold">
                      ✓ NFT Rights Unlocked
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      alert(lang === 'VN' ? `Đang tải mã nguồn "${item.title}.zip" về máy...` : `Downloading "${item.title}.zip"...`);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-brand-cobalt/10 hover:bg-brand-cobalt/20 text-brand-cobalt text-[10px] font-bold transition-colors cursor-pointer flex items-center gap-1 shrink-0"
                  >
                    <Download className="w-3 h-3" />
                    <span>{lang === 'VN' ? 'Tải tệp' : 'Download'}</span>
                  </button>
                </div>
              ))}
            </div>

            {/* Actions */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (setActiveSidebar) setActiveSidebar('portfolio');
                  setCheckoutSuccessModal(null);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-text-primary text-xs font-bold transition-all cursor-pointer"
              >
                {lang === 'VN' ? 'Xem Portfolio' : 'View Portfolio'}
              </button>
              <button
                type="button"
                onClick={() => setCheckoutSuccessModal(null)}
                className="px-4 py-2.5 rounded-xl bg-brand-cobalt hover:bg-blue-600 text-white text-xs font-extrabold shadow-md shadow-brand-cobalt/25 transition-all cursor-pointer"
              >
                {lang === 'VN' ? 'Hoàn tất & Đóng' : 'Done & Close'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>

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
