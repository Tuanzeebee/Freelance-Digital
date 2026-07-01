"use client";

import React, { useState, useEffect } from 'react';
import { motion, useScroll, useSpring, AnimatePresence } from 'motion/react';

import Header from './Header';
import HeroSection from './HeroSection';
import StatTicker from './StatTicker';
import PartnersSection from './PartnersSection';
import HowItWorksSection from './HowItWorksSection';
import ShowcaseSection from './ShowcaseSection';
import TrustSection from './TrustSection';
import ReviewsSection from './ReviewsSection';
import MetricsSection from './MetricsSection';
import Footer from './Footer';

// Sub-views for SPA routing
import AuthView from './AuthView';
import AIMatchingView from './AIMatchingView';
import EscrowView from './EscrowView';
import DashboardView from './DashboardView';
import ProductPage from './ProductPage';
import DocsView from './DocsView';
import PricingSection from './PricingSection';
import LoadingPage from './LoadingPage';

export default function ClientLayout() {
  const [lang, setLang] = useState<'VN' | 'EN'>('VN');
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  
  // SPA view state
  const [currentView, setCurrentView] = useState<'landing' | 'login' | 'register' | 'products' | 'pricing' | 'aimatching' | 'escrow' | 'profile' | 'docs' | 'dashboard'>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  // Web3 Trust Loading States
  const [isLoading, setIsLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState<{ VN: string; EN: string }>({
    VN: 'Đang chuẩn bị nội dung và kiểm tra bảo mật...',
    EN: 'Preparing content and checking security...'
  });

  const loadingContext = lang === 'VN' ? loadingMessages.VN : loadingMessages.EN;

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 2400); // Elegant initial check sequence
    return () => clearTimeout(timer);
  }, []);

  // Unified function to change views with a realistic Web3-themed loading delay
  const navigateWithLoading = (
    targetView: typeof currentView, 
    msgVN: string, 
    msgEN: string,
    actionBeforeChange?: () => void
  ) => {
    setLoadingMessages({ VN: msgVN, EN: msgEN });
    setIsLoading(true);
    
    setTimeout(() => {
      if (actionBeforeChange) {
        actionBeforeChange();
      }
      setCurrentView(targetView);
      setIsLoading(false);
    }, 1800); // Perfect duration to appreciate the high trust indicators
  };

  useEffect(() => {
    // Only access localstorage on client side to avoid hydration errors
    const saved = localStorage.getItem('theme');
    if (saved === 'dark' || saved === 'light') {
      let active = true;
      window.requestAnimationFrame(() => {
        if (active) {
          setTheme(saved);
        }
      });
      return () => {
        active = false;
      };
    }
  }, []);

  // Reset scroll position on view transitions
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentView]);

  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  // Helper helper to handle section scroll
  const scrollToSection = (id: string) => {
    setCurrentView('landing');
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 150);
  };

  // Render content based on current view
  const renderContent = () => {
    switch (currentView) {
      case 'login':
        return (
          <AuthView 
            lang={lang} 
            defaultMode="login" 
            onBack={() => setCurrentView('landing')} 
          />
        );
      case 'register':
        return (
          <AuthView 
            lang={lang} 
            defaultMode="register" 
            onBack={() => setCurrentView('landing')} 
          />
        );
      case 'aimatching':
        return (
          <AIMatchingView 
            lang={lang} 
            theme={theme}
            onPostProject={() => setCurrentView('dashboard')}
          />
        );
      case 'escrow':
        return (
          <EscrowView 
            lang={lang} 
            theme={theme}
            onStartProject={() => setCurrentView('dashboard')}
          />
        );
      case 'products':
        return (
          <ProductPage 
            lang={lang} 
            setLang={setLang}
            theme={theme}
            setTheme={setTheme}
            onBack={() => setCurrentView('landing')}
          />
        );
      case 'docs':
        return (
          <DocsView 
            lang={lang} 
            setLang={setLang}
            theme={theme}
            setTheme={setTheme}
            onBack={() => setCurrentView('landing')}
          />
        );
      case 'dashboard':
        return (
          <DashboardView 
            lang={lang} 
            theme={theme}
            onBack={() => setCurrentView('landing')}
          />
        );
      case 'landing':
      default:
        return (
          <>
            {/* Main Interactive Hero View */}
            <HeroSection 
              lang={lang} 
              onGetStarted={() => {
                setAuthMode('register');
                setCurrentView('register');
              }}
              onLearnMore={() => scrollToSection('solutions')}
            />

            {/* Infinite Scrolling Stats Bar */}
            <StatTicker />

            {/* Security Infrastructure & Partners */}
            <PartnersSection lang={lang} />

            {/* Operational 4 Steps Guide */}
            <HowItWorksSection lang={lang} />

            {/* Interactive 3D NFT Showcase Section */}
            <ShowcaseSection lang={lang} />

            {/* Compact Pricing Section */}
            <PricingSection lang={lang} />

            {/* Compact Trust Stack */}
            <TrustSection lang={lang} />

            {/* Client Reviews Section */}
            <ReviewsSection lang={lang} />

            {/* High Performance Metrics Grid */}
            <MetricsSection lang={lang} />
          </>
        );
    }
  };

  return (
    <div 
      id="fdasmart-root"
      className="relative w-full min-h-screen bg-bg-primary text-text-primary overflow-x-hidden flex flex-col transition-colors duration-350"
    >
      {/* Animated Top Progress Bar */}
      <motion.div
        id="scroll-progress-bar"
        className="fixed top-0 left-0 right-0 h-[3px] bg-brand-cobalt origin-left z-[100] pointer-events-none"
        style={{ scaleX }}
      />

      {/* Corporate Header */}
      <Header
        lang={lang}
        setLang={setLang}
        isLangMenuOpen={isLangMenuOpen}
        setIsLangMenuOpen={setIsLangMenuOpen}
        theme={theme}
        setTheme={setTheme}
        isMobileMenuOpen={isMobileMenuOpen}
        setIsMobileMenuOpen={setIsMobileMenuOpen}
        currentView={currentView}
        onHomeClick={() => navigateWithLoading('landing', 'Đang quay lại trang chủ an toàn...', 'Routing safely back to homepage...')}
        onAIMatchingClick={() => navigateWithLoading('aimatching', 'Đang khởi tạo hệ thống ghép cặp AI...', 'Initializing secure AI matchmaking metrics...')}
        onEscrowClick={() => navigateWithLoading('escrow', 'Đang thiết lập cổng giao dịch ký quỹ bảo chứng...', 'Establishing decentralized smart escrow gateway...')}
        onDashboardClick={() => navigateWithLoading('dashboard', 'Đang đồng bộ dữ liệu hoạt động...', 'Synchronizing secure performance and balance metrics...')}
        onProductsClick={() => navigateWithLoading('products', 'Đang tải danh mục sản phẩm và giải pháp...', 'Loading technology products and solutions portfolio...')}
        onDocsClick={() => navigateWithLoading('docs', 'Đang truy xuất tài liệu kỹ thuật...', 'Compiling secure documentation and developer guides...')}
        onProfileClick={() => navigateWithLoading('dashboard', 'Đang truy cập tài liệu hồ sơ của bạn...', 'Accessing secure client profile metrics...')}
        onPricingClick={() => scrollToSection('pricing')}
        onAuthClick={(mode) => {
          navigateWithLoading(
            mode === 'login' ? 'login' : 'register', 
            mode === 'login' ? 'Đang thiết lập cổng đăng nhập an toàn...' : 'Đang khởi tạo biểu mẫu đăng ký thành viên...',
            mode === 'login' ? 'Establishing secure login tunnel...' : 'Initializing membership registration form...',
            () => setAuthMode(mode)
          );
        }}
      />

      {/* Main Content Area */}
      <main className="flex-grow">
        {renderContent()}
      </main>

      {/* Dynamic Web3 Trust-Assured Loading Page overlay */}
      <AnimatePresence>
        {isLoading && (
          <motion.div
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="fixed inset-0 z-[9999]"
          >
            <LoadingPage 
              lang={lang} 
              contextMessage={loadingContext}
              onComplete={() => setIsLoading(false)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Corporate Technical Footer */}
      <Footer lang={lang} />
    </div>
  );
}
