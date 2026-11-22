"use client";

import React, { useCallback, useState, useEffect, useRef } from 'react';
import { motion, useScroll, useSpring, AnimatePresence } from 'motion/react';

import dynamic from 'next/dynamic';
import Header from './Header';
import HeroSection from '../landing/HeroSection';
import PartnersSection from '../landing/PartnersSection';
import LandingContent from '../landing/LandingContent';
import type { LandingAction } from '../landing/landing-types';
import { landingActionForTab, landingWorkspace, recallLandingAction, rememberLandingAction } from '../landing/landing-workspace';
import landingStyles from '../landing/landing-shell.module.css';
import Footer from '../landing/Footer';

// Sub-views for SPA routing
import LoadingOverlay from './LoadingOverlay';
import type { OnboardingData } from '../auth/OnboardingPageView';
import { toAuthUserData, type AuthUserData } from '../auth/authUserData';
import { type Session, canUseRole, completeOnboarding, getSession, isAdmin, legacyProfile, logout, needsOnboarding, restoreSession, useSession } from '@/lib/session';
import { takeReturnTo } from '@/lib/oauthConsent';
import { setApiLang } from '@/lib/api';
import { useAuthIntent } from '@/lib/authIntent';
import { PRIVY_ENABLED, walletBootHint } from '@/lib/privy';
import { landingRedirect, loginHandoffUrl, readLoginHandoff, readNav, useOpenRequests, workspaceHint, workspaceRedirect, writeNav, type LoginHandoff } from '@/lib/nav';
import { useSignInRequests } from '@/lib/signIn';
import { dropWalletParam, LOGIN_WALLET_PARAM, walletFromUrl } from '@/lib/wallets';
import workspaceBackground from '../workspace/workspace-background.module.css';

// Only the landing renders on first load; every other screen loads its code when opened.
const AuthView = dynamic(() => import('../auth/AuthView'));
const AIMatchingView = dynamic(() => import('../presentation/AIMatchingView'));
const DashboardView = dynamic(() => import('../workspace/DashboardView'));
const AdminWorkspaceView = dynamic(() => import('../admin/AdminWorkspaceView'));
const ProductPage = dynamic(() => import('../landing/ProductPage'));
const DocsView = dynamic(() => import('../landing/DocsView'));
const PricingPage = dynamic(() => import('../landing/PricingPage'));
const McpPage = dynamic(() => import('../landing/McpPage'));
const OnboardingPageView = dynamic(() => import('../auth/OnboardingPageView'));
const ProfileBasicsDialog = dynamic(() => import('../workspace/ProfileBasicsDialog'));
const DashboardHeader = dynamic(() => import('../workspace/DashboardHeader'));

type View = 'landing' | 'login' | 'register' | 'products' | 'pricing' | 'mcp' | 'aimatching' | 'escrow' | 'profile' | 'docs' | 'dashboard' | 'admin' | 'onboarding';
// Screens a reload may land on (?v=); login/register open as a modal instead.
const NAV_VIEWS: View[] = ['login', 'register', 'products', 'pricing', 'mcp', 'aimatching', 'escrow', 'docs', 'dashboard', 'admin', 'onboarding'];
const SIGNED_IN_VIEWS: View[] = ['dashboard', 'admin', 'onboarding'];
// Views whose screens call Privy/wagmi hooks: they wait for WalletProviders (ADR-056).
const WALLET_VIEWS: View[] = ['dashboard', 'admin', 'escrow'];

// Privy + wagmi, fetched once per tab and only when needed (ADR-056 D2).
type WalletModule = typeof import('../auth/WalletProviders');
let walletModule: Promise<WalletModule> | null = null;
const loadWallet = () => (walletModule ??= import('../auth/WalletProviders').catch((e) => {
  walletModule = null; // the next trigger tries again
  throw e;
}));

type WorkspaceRole = 'admin' | 'freelancer' | 'client';
/** The URL role is a hint: an account only gets a workspace its roles allow. */
function workspaceRole(s: Session, urlRole: string | undefined): WorkspaceRole {
  return urlRole && canUseRole(s, urlRole) ? urlRole : (legacyProfile(s).role as WorkspaceRole);
}
const defaultTab = (role: WorkspaceRole) => role === 'admin' ? 'admin-dashboard' : role === 'client' ? 'spending' : 'job-recommendations';

export default function ClientLayout() {
  const [lang, setLang] = useState<'VN' | 'EN'>('VN');
  useEffect(() => setApiLang(lang), [lang]); // backend mails follow the UI language
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  // Hydration-safe: init cứng giá trị mặc định để lần render đầu ở client
  // khớp 100% với server. Giá trị thật từ localStorage chỉ đọc trong
  // useEffect mount (sau hydration) nên không gây mismatch.
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  
  // User session state — init null để khớp server, sync sau mount.
  const [currentUser, setCurrentUser] = useState<{ email: string; fullName: string; walletAddress?: string; role?: string } | null>(null);

  // Real-time synchronization of authentication state across windows, tabs and components
  useEffect(() => {
    const syncUser = (event: Event) => {
      try {
        if (event instanceof CustomEvent && event.detail !== undefined) {
          setCurrentUser(event.detail);
          return;
        }
        const saved = localStorage.getItem('prova_auth_user');
        setCurrentUser(saved ? JSON.parse(saved) : null);
      } catch {
        setCurrentUser(null);
      }
    };

    window.addEventListener('storage', syncUser);
    window.addEventListener('prova_auth_change', syncUser);
    return () => {
      window.removeEventListener('storage', syncUser);
      window.removeEventListener('prova_auth_change', syncUser);
    };
  }, []);

  // SPA view state - includes dedicated 'onboarding' page
  const [currentView, setViewState] = useState<View>('landing');
  // The one gate into the workspace (links, buttons, ?v= reloads): an account
  // that has not finished the first-sign-in survey gets the survey instead.
  const setCurrentView = (view: View) => {
    const s = getSession();
    setViewState((view === 'dashboard' || view === 'admin') && s && needsOnboarding(s) ? 'onboarding' : view);
  };
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Privy + wagmi arrive when sign-in, a session or a workspace screen needs them (ADR-056); until then
  // the first render matches the server (no providers) and the landing never downloads them.
  const session = useSession();
  const [wallet, setWallet] = useState<WalletModule | null>(null);
  const [walletAtBoot, setWalletAtBoot] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the URL after hydration on purpose
  useEffect(() => setWalletAtBoot(walletBootHint()), []);
  // Reaching for a sign-in button loads Privy early, so its captcha is done before the click.
  const [authIntent, setAuthIntent] = useState(false);
  useAuthIntent(() => setAuthIntent(true));
  // The public asset page reads the chain through wagmi: it asks for the providers the same way.
  const requestWallet = useCallback(() => setAuthIntent(true), []);
  // Workspace domain: the sign-in method the landing domain handed over (ADR-039).
  const [loginHandoff, setLoginHandoff] = useState<LoginHandoff | null>(null);

  const [onboardingInitialRole, setOnboardingInitialRole] = useState<'client' | 'freelancer' | 'admin'>('freelancer');
  const [onboardingInitialTab, setOnboardingInitialTab] = useState<string>('job-recommendations');

  // Web3 Trust Loading States
  const [isLoading, setIsLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState<{ VN: string; EN: string }>({
    VN: 'Đang chuẩn bị nội dung và kiểm tra bảo mật...',
    EN: 'Preparing content and checking security...'
  });

  const loadingContext = lang === 'VN' ? loadingMessages.VN : loadingMessages.EN;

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
    }, 450); // short beat: the overlay floats over the page instead of replacing it
  };

  const pendingLandingAction = useRef<LandingAction | null>(null);
  const enterWorkspace = async (action: LandingAction = 'get-started') => {
    pendingLandingAction.current = action;
    rememberLandingAction(action);
    // A reload may still be restoring the httpOnly-cookie session. A saved
    // display profile alone does not prove that the account is signed in.
    const session = getSession() ?? await restoreSession();
    if (!session) {
      setIsAuthModalOpen(true);
      return;
    }
    const profile = legacyProfile(session);
    const destination = landingWorkspace(session, action);
    setCurrentUser(profile);
    setIsAuthModalOpen(false);
    setOnboardingInitialRole(destination.role);
    setOnboardingInitialTab(destination.tab);
    if (!needsOnboarding(session)) { pendingLandingAction.current = null; rememberLandingAction(null); }
    navigateWithLoading(
      destination.view,
      'Đang mở bảng điều khiển của bạn...',
      'Opening your dashboard...',
    );
  };
  const handleLandingAction = (action: LandingAction) => {
    if (action === 'matching') navigateWithLoading('aimatching', 'Đang mở AI Matching...', 'Opening AI Matching...');
    else void enterWorkspace(action);
  };

  // Handles authentication callback - triggers mandatory onboarding ONLY for first-time login or new accounts
  const handleAuthSuccess = (userData: AuthUserData) => {
    setIsAuthModalOpen(false);
    // Signed in from an MCP consent or cost-confirmation page (ADR-060): go back there.
    const back = takeReturnTo();
    if (back) { window.location.assign(back); return; }
    const userPayload = {
      email: userData.email,
      fullName: userData.fullName,
      walletAddress: userData.walletAddress,
      role: userData.role || 'freelancer'
    };

    // 1. Immediately store session permanently
    localStorage.setItem('prova_auth_user', JSON.stringify(userPayload));

    // 2. Immediately update state so the Header recognizes it ON THE SPOT!
    setCurrentUser(userPayload);

    // 3. Dispatch global sync event so Header updates instantly
    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('prova_auth_change', { detail: userPayload }));

    if (userData.needsOnboarding) {
      // First-time login or newly registered account: route directly to dedicated Onboarding page!
      navigateWithLoading(
        'onboarding',
        lang === 'VN' 
          ? 'Xác thực thành công! Đang chuyển đến trang khảo sát Onboarding bắt buộc...' 
          : 'Authenticated! Routing to your dedicated Onboarding survey page...',
        lang === 'VN' 
          ? 'Xác thực thành công! Đang chuyển đến trang khảo sát Onboarding bắt buộc...' 
          : 'Authenticated! Routing to your dedicated Onboarding survey page...'
      );
    } else if (pendingLandingAction.current) {
      void enterWorkspace(pendingLandingAction.current);
    } else if (currentView === 'products') {
      // A guest signed in to buy or apply on the public products page: stay on the asset or job they had open.
    } else {
      // Returning user who already completed the onboarding survey previously
      if (isAdmin(getSession())) {
        setOnboardingInitialRole('admin');
        setOnboardingInitialTab('admin-dashboard');
        navigateWithLoading(
          'admin',
          lang === 'VN' ? 'Đăng nhập thành công! Đang tải không gian Quản trị viên...' : 'Login successful! Loading Admin workspace...',
          lang === 'VN' ? 'Đăng nhập thành công! Đang tải không gian Quản trị viên...' : 'Login successful! Loading Admin workspace...'
        );
      } else if (userData.role === 'client') {
        setOnboardingInitialRole('client');
        setOnboardingInitialTab('spending');
        navigateWithLoading(
          'dashboard',
          lang === 'VN' ? 'Đăng nhập thành công! Đang tải bảng điều khiển Khách hàng...' : 'Login successful! Loading Client workspace...',
          lang === 'VN' ? 'Đăng nhập thành công! Đang tải bảng điều khiển Khách hàng...' : 'Login successful! Loading Client workspace...'
        );
      } else {
        setOnboardingInitialRole('freelancer');
        setOnboardingInitialTab('job-recommendations');
        navigateWithLoading(
          'dashboard',
          lang === 'VN' ? 'Đăng nhập thành công! Đang tải bảng điều khiển Freelancer...' : 'Login successful! Loading Freelancer workspace...',
          lang === 'VN' ? 'Đăng nhập thành công! Đang tải bảng điều khiển Freelancer...' : 'Login successful! Loading Freelancer workspace...'
        );
      }
    }
  };

  // The real session lives in memory; a reload rebuilds it from the httpOnly
  // refresh cookie (and clears a stale display profile if that fails).
  // Set once the URL has been read: until then the URL must not be overwritten.
  const navReady = useRef(false);
  useEffect(() => {
    // A reload lands on the screen the URL names (lib/nav); signed-in screens wait for the session.
    const nav = readNav();
    const landingIntent = landingActionForTab(nav.tab) ?? recallLandingAction();
    if (landingIntent) { pendingLandingAction.current = landingIntent; rememberLandingAction(landingIntent); }
    const view = NAV_VIEWS.find((v) => v === nav.v);
    // After hydration on purpose: the static first render must match the server (landing).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (view && !SIGNED_IN_VIEWS.includes(view)) setCurrentView(view);
    // Back from the wallet install guide's reload (?wallet=): reopen sign-in over this same page.
    const loginWallet = walletFromUrl(LOGIN_WALLET_PARAM);
    // Workspace domain: the sign-in method picked on the landing domain (ADR-039).
    const handoff = readLoginHandoff();
    void restoreSession().then((s) => {
      setIsLoading(false);
      // A same-tab OAuth sign-in reloads the app: resume the MCP page that asked for it.
      const back = s ? takeReturnTo() : null;
      if (back) { window.location.assign(back); return; }
      if (s && landingIntent && (!view || ['dashboard', 'onboarding', 'login', 'register'].includes(view))) {
        const url = new URL(window.location.href);
        url.searchParams.delete('oauth');
        window.history.replaceState(null, '', url.toString());
        navReady.current = true;
        void enterWorkspace(landingIntent);
        return;
      }
      // Back from /oauth/callback: route the fresh session like a modal sign-in.
      if (new URLSearchParams(window.location.search).get('oauth') === 'ok') {
        window.history.replaceState(null, '', window.location.pathname);
        navReady.current = true;
        if (s) handleAuthSuccess(toAuthUserData(s));
        return;
      }
      if (s && view && SIGNED_IN_VIEWS.includes(view)) {
        const role = workspaceRole(s, nav.role);
        setOnboardingInitialRole(role);
        if (view === 'onboarding' && !needsOnboarding(s)) {
          // The survey is first-sign-in only: a stale ?v=onboarding lands in the workspace.
          setOnboardingInitialTab(defaultTab(role));
          setCurrentView(role === 'admin' ? 'admin' : 'dashboard');
        } else {
          // "billing" is the same tab in both roles, so a link without a role (Stripe's return) opens it too.
          if (nav.tab && (role === nav.role || (!nav.role && nav.tab === 'billing'))) setOnboardingInitialTab(nav.tab);
          setCurrentView(view === 'admin' && role !== 'admin' ? 'dashboard' : view);
        }
      } else if (view && SIGNED_IN_VIEWS.includes(view)) {
        // Signed out meanwhile: ask to sign in instead of showing an empty workspace.
        writeNav({ v: '', role: '', tab: '', job: '' }, { replace: true });
        setIsAuthModalOpen(true);
      }
      if (loginWallet) {
        if (s) dropWalletParam(LOGIN_WALLET_PARAM); // already signed in (e.g. in another tab)
        else setIsAuthModalOpen(true); // AuthView reads and drops the parameter
      }
      if (handoff && !s) {
        setLoginHandoff(handoff);
        setIsAuthModalOpen(true);
      }
      navReady.current = true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A role switch (account menu, bell) changes the dashboard's role; the header shows it too.
  useOpenRequests((r) => { if (r.role && canUseRole(getSession(), r.role)) setOnboardingInitialRole(r.role); });
  // "Sign in to buy / apply" on the public products page opens the modal over that page.
  useSignInRequests(() => setIsAuthModalOpen(true));

  // Browser Back/Forward: reopen the screen that history entry names (lib/nav pushes one per
  // screen). The workspace remounts (navEpoch) so it reads its tab, job and contract from the URL.
  const [navEpoch, setNavEpoch] = useState(0);
  useEffect(() => {
    const onPop = () => {
      if (!navReady.current) return;
      const nav = readNav();
      const view = NAV_VIEWS.find((v) => v === nav.v) ?? 'landing';
      const s = getSession();
      if (SIGNED_IN_VIEWS.includes(view)) {
        if (!s) { setCurrentView('landing'); return; }
        const role = workspaceRole(s, nav.role);
        setOnboardingInitialRole(role);
        setOnboardingInitialTab(nav.tab && role === nav.role ? nav.tab : defaultTab(role));
        setCurrentView(view === 'onboarding' && !needsOnboarding(s) ? (role === 'admin' ? 'admin' : 'dashboard') : view === 'admin' && role !== 'admin' ? 'dashboard' : view);
      } else {
        setCurrentView(view);
      }
      setNavEpoch((n) => n + 1);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Mirror the screen in the URL once the restore above has run (it must read the URL first).
  useEffect(() => {
    if (!navReady.current) return;
    writeNav(currentView === 'dashboard' || currentView === 'admin'
      ? { v: currentView }
      : { v: currentView === 'landing' ? '' : currentView, role: '', tab: '', job: '' });
  }, [currentView]);

  // Landing domain (ADR-039): every signed-in screen moves to the workspace origin, whose
  // ?v=dashboard opens the workspace or asks to sign in. Sign-in opens here; the method picked
  // in it moves there (handOffLogin) and starts again (loginHandoff).
  useEffect(() => {
    const to = workspaceRedirect(process.env.NEXT_PUBLIC_APP_URL, window.location.origin,
      SIGNED_IN_VIEWS.includes(currentView));
    if (to) {
      const target = new URL(to);
      if (currentView === 'dashboard') {
        target.searchParams.set('role', onboardingInitialRole);
        target.searchParams.set('tab', onboardingInitialTab);
      }
      window.location.assign(target.toString());
    }
    // Only redirect on a view change; the destination is set together with that view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentView]);
  const handOffLogin = (h: LoginHandoff) => {
    const to = loginHandoffUrl(process.env.NEXT_PUBLIC_APP_URL, window.location.origin, h);
    if (to) {
      const target = new URL(to);
      const action = pendingLandingAction.current;
      const tab = action === 'marketplace' ? 'asset-marketplace' : action === 'sell' ? 'asset-upload' : action === 'post-project' ? 'post-job' : action === 'wallet' ? 'wallet' : null;
      if (tab) target.searchParams.set('tab', tab);
      window.location.assign(target.toString());
    }
    return !!to;
  };

  // Workspace domain (ADR-039): the landing page lives on its own domain. URL to go back to it
  // (ws says whether this domain still holds a session), or null when it is this origin.
  const landingUrl = (signedIn: boolean) =>
    landingRedirect(process.env.NEXT_PUBLIC_LANDING_URL, window.location.origin, signedIn);
  const goHome = () => {
    const to = landingUrl(!!getSession());
    if (to) window.location.assign(to);
    else navigateWithLoading('landing', 'Đang quay lại trang chủ an toàn...', 'Routing safely back to homepage...');
  };
  // Landing domain: "Đăng nhập" reads "Vào workspace" while the workspace domain has a session.
  const [workspaceSignedIn, setWorkspaceSignedIn] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setWorkspaceSignedIn(workspaceHint()), []);

  const handleLogout = () => {
    pendingLandingAction.current = null;
    rememberLandingAction(null);
    // Revokes the refresh cookie server-side and clears the in-memory token.
    const loggedOut = logout();
    localStorage.removeItem('prova_auth_user');
    // NOTE: Keep connected_wallets and wallet_provider_map intact so the user does NOT lose their linked wallets!
    setCurrentUser(null);
    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('prova_auth_change', { detail: null }));

    const to = landingUrl(false);
    if (to) {
      // Leave only once the revoke went out: navigating away would cancel it.
      void loggedOut.finally(() => window.location.assign(to));
      return;
    }
    navigateWithLoading(
      'landing',
      lang === 'VN' ? 'Đang đăng xuất an toàn (Bảo lưu ví)...' : 'Signing out securely (Wallets retained)...',
      lang === 'VN' ? 'Đang đăng xuất an toàn (Bảo lưu ví)...' : 'Signing out securely (Wallets retained)...'
    );
  };

  const [askBasics, setAskBasics] = useState(false);
  const handleOnboardingComplete = async (data: OnboardingData) => {
    // Saved once server-side (it also sets the persona, which gates selling).
    // A failure throws back to the survey, which shows it and stays put.
    await completeOnboarding(data);
    // Once, right after the survey: a short basic profile (skippable; Apply Now asks again if needed).
    setAskBasics(true);

    if (pendingLandingAction.current && pendingLandingAction.current !== 'get-started') {
      await enterWorkspace(pendingLandingAction.current);
      return;
    }
    pendingLandingAction.current = null;
    rememberLandingAction(null);
    if (data.role === 'client') {
      setOnboardingInitialRole('client');
      setOnboardingInitialTab('spending');
      navigateWithLoading(
        'dashboard',
        'Hoàn thành khảo sát! Đang định hình không gian Khách hàng & Hợp đồng Smart Escrow...',
        'Survey completed! Configuring Client workspace & Smart Escrow...'
      );
    } else if (data.role === 'enterprise') {
      setOnboardingInitialRole('client');
      setOnboardingInitialTab('manage-jobs');
      navigateWithLoading(
        'dashboard',
        'Hoàn thành khảo sát! Đang khởi tạo không gian Doanh nghiệp & Quản lý tuyển dụng dự án...',
        'Survey completed! Initializing Enterprise workspace & Talent management suite...'
      );
    } else if (data.role === 'creator') {
      setOnboardingInitialRole('freelancer');
      setOnboardingInitialTab('asset-hub');
      navigateWithLoading(
        'dashboard',
        'Hoàn thành khảo sát! Đang thiết lập Studio Nhà sáng tạo NFT & Tác quyền số...',
        'Survey completed! Setting up NFT Creator Studio & Digital Copyright protection...'
      );
    } else {
      // freelancer
      setOnboardingInitialRole('freelancer');
      setOnboardingInitialTab('job-recommendations');
      navigateWithLoading(
        'dashboard',
        'Hoàn thành khảo sát! Đang kích hoạt hồ sơ Freelancer & Thuật toán AI gợi ý việc làm...',
        'Survey completed! Activating Freelancer profile & AI job matching algorithms...'
      );
    }
  };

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

  // Mount-sync: đọc localStorage 1 lần sau hydration (theme + session).
  // Chạy sau lần render đầu nên không gây hydration mismatch.
  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem('theme');
      if (savedTheme === 'dark' || savedTheme === 'light') {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setTheme(savedTheme);
      }
    } catch {
      // ignore
    }
    try {
      const savedUser = localStorage.getItem('prova_auth_user');
      if (savedUser) {
        setCurrentUser(JSON.parse(savedUser));
      }
    } catch {
      // ignore
    }
  }, []);

  // Bỏ qua lần sync đầu: inline script trong layout.tsx đã set .dark
  // trên <html> trước first paint — chạm lại sẽ gây nháy theme.
  const skipFirstThemeSync = useRef(true);
  useEffect(() => {
    if (skipFirstThemeSync.current) {
      skipFirstThemeSync.current = false;
      return;
    }
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('theme', theme);
    } catch {
      // ignore (SSR / private mode)
    }
  }, [theme]);

  const signInOpen = isAuthModalOpen || currentView === 'login' || currentView === 'register';
  const needWallet = walletAtBoot || !!session || signInOpen || authIntent || WALLET_VIEWS.includes(currentView);
  useEffect(() => {
    if (!needWallet || wallet) return;
    let live = true;
    loadWallet().then((m) => { if (live) setWallet(m); }, (e) => console.warn('Wallet providers failed to load', e));
    return () => { live = false; };
  }, [needWallet, wallet]);
  // Screens that call wallet hooks show an empty frame until the providers are there.
  const walletPending = <div aria-busy="true" className="min-h-screen" />;

  // Render content based on current view
  const renderContent = () => {
    if (!wallet && WALLET_VIEWS.includes(currentView)) return walletPending;
    switch (currentView) {
      case 'login':
      case 'register':
      case 'landing':
      default:
        return (
          <>
            <HeroSection lang={lang} onAction={handleLandingAction} />
            <PartnersSection lang={lang} />
            <LandingContent lang={lang} onAction={handleLandingAction} />
          </>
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
          <DashboardView 
            lang={lang} 
            setLang={setLang}
            theme={theme}
            setTheme={setTheme}
            initialActiveSidebar="escrow"
            onBack={() => setCurrentView('landing')}
          />
        );
      case 'products':
        return (
          <ProductPage
            lang={lang}
            theme={theme}
            onBack={() => setCurrentView('landing')}
            onAction={handleLandingAction}
            walletReady={!!wallet}
            onNeedWallet={requestWallet}
          />
        );
      case 'pricing':
        return (
          <PricingPage 
            lang={lang} 
            setLang={setLang}
            theme={theme}
            setTheme={setTheme}
            currentUser={currentUser}
            onBack={() => setCurrentView('landing')}
            onSelectPlan={(tab) => {
              if (!currentUser) {
                setIsAuthModalOpen(true);
              } else {
                if (tab) setOnboardingInitialTab(tab);
                setCurrentView('dashboard');
              }
            }}
          />
        );
      case 'mcp':
        return <McpPage lang={lang} />;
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
      case 'onboarding':
        return (
          <OnboardingPageView 
            lang={lang} 
            setLang={setLang}
            theme={theme}
            setTheme={setTheme}
            currentUser={currentUser}
            onComplete={handleOnboardingComplete}
            onLogout={handleLogout}
          />
        );
      case 'dashboard':
        return (
          <DashboardView 
            key={navEpoch}
            lang={lang} 
            setLang={setLang}
            theme={theme}
            setTheme={setTheme}
            currentUser={currentUser}
            onLogout={handleLogout}
            initialUserRole={onboardingInitialRole === 'admin' ? 'client' : onboardingInitialRole}
            initialActiveSidebar={onboardingInitialTab}
            onBack={() => setCurrentView('landing')}
          />
        );
      case 'admin':
        // isAdmin is the only admin gate on the web (ADR-036 D12); the server checks every call.
        if (!isAdmin(getSession())) {
          return (
            <DashboardView 
              lang={lang} 
              setLang={setLang}
              theme={theme}
              setTheme={setTheme}
              currentUser={currentUser}
              onLogout={handleLogout}
              initialUserRole={onboardingInitialRole === 'admin' ? 'client' : onboardingInitialRole}
              onBack={() => setCurrentView('landing')}
            />
          );
        }
        return <AdminWorkspaceView key={navEpoch} lang={lang} theme={theme} initialTab={onboardingInitialTab} />;
    }
  };

  const authModal = (
    <AnimatePresence>
      {signInOpen && (
        <AuthView
          lang={lang}
          isModal={true}
          onHandoff={handOffLogin}
          autoStart={loginHandoff}
          onBack={() => {
            pendingLandingAction.current = null;
            rememberLandingAction(null);
            setIsAuthModalOpen(false);
            setLoginHandoff(null);
            // Workspace domain, signed out: closing sign-in goes back to the landing domain.
            const to = currentView === 'landing' || currentView === 'login' || currentView === 'register' ? landingUrl(false) : null;
            if (to) window.location.assign(to);
            else if (currentView === 'login' || currentView === 'register') {
              setCurrentView('landing');
            }
          }}
          onAuthSuccess={(userData) => {
            setIsAuthModalOpen(false);
            setLoginHandoff(null);
            handleAuthSuccess(userData);
          }}
        />
      )}
    </AnimatePresence>
  );

  const page = (
    <section
      id="prova-root"
      aria-label="Prova"
      className={`${workspaceBackground.shell} ${currentView === 'landing' || currentView === 'login' || currentView === 'register' ? landingStyles.landingRoot : 'overflow-x-hidden'} relative w-full min-h-screen bg-bg-primary text-text-primary flex flex-col transition-colors duration-350`}
    >
      {/* Animated Top Progress Bar */}
      {currentView !== 'onboarding' && <motion.div
        id="scroll-progress-bar"
        className="fixed top-0 left-0 right-0 h-[3px] bg-brand-cobalt origin-left z-[100] pointer-events-none"
        style={{ scaleX }}
      />}

      {/* Conditional Header: Dedicated DashboardHeader when in dashboard/admin workspace, standard corporate Header elsewhere */}
      {currentView === 'dashboard' || currentView === 'admin' ? (
        <DashboardHeader
          lang={lang}
          setLang={setLang}
          theme={theme}
          setTheme={setTheme}
          currentUser={currentUser}
          userRole={currentView === 'admin' ? 'admin' : (onboardingInitialRole || 'client')}
          onHomeClick={goHome}
          onLogout={handleLogout}
        />
      ) : (
        currentView !== 'onboarding' && currentView !== 'docs' && (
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
            currentUser={currentUser}
            onLogout={handleLogout}
            onHomeClick={goHome}
            onAIMatchingClick={() => navigateWithLoading('aimatching', 'Đang khởi tạo hệ thống ghép cặp AI...', 'Initializing secure AI matchmaking metrics...')}
            onEscrowClick={() => navigateWithLoading('escrow', 'Đang thiết lập cổng giao dịch ký quỹ bảo chứng...', 'Establishing decentralized smart escrow gateway...')}
            onDashboardClick={() => navigateWithLoading('dashboard', 'Đang đồng bộ dữ liệu hoạt động...', 'Synchronizing secure performance and balance metrics...')}
            onAdminClick={() => {
              if (isAdmin(getSession())) {
                navigateWithLoading('admin', 'Đang kết nối trung tâm kiểm duyệt admin...', 'Connecting secure admin audit center...');
              } else {
                navigateWithLoading('dashboard', 'Tài khoản không có quyền truy cập trang Quản trị.', 'Account does not have admin privileges.');
              }
            }}
            onProductsClick={() => navigateWithLoading('products', 'Đang tải danh mục sản phẩm và giải pháp...', 'Loading technology products and solutions portfolio...')}
            onDocsClick={() => navigateWithLoading('docs', 'Đang truy xuất tài liệu kỹ thuật...', 'Compiling secure documentation and developer guides...')}
            onProfileClick={() => navigateWithLoading('dashboard', 'Đang truy cập tài liệu hồ sơ của bạn...', 'Accessing secure client profile metrics...')}
            onMcpClick={() => navigateWithLoading('mcp', 'Đang mở hướng dẫn kết nối MCP...', 'Opening the MCP setup guide...')}
            onPricingClick={() => navigateWithLoading('pricing', 'Đang tải bảng giá và các gói dịch vụ...', 'Loading pricing plans and escrow tiers...')}
            onAuthClick={() => {
              // "Vào workspace": the session is already there, so no sign-in to show.
              const to = workspaceSignedIn && workspaceRedirect(process.env.NEXT_PUBLIC_APP_URL, window.location.origin, true);
              if (to) window.location.assign(to);
              else setIsAuthModalOpen(true);
            }}
            workspaceSignedIn={workspaceSignedIn}
          />
        )
      )}

      {/* Main Content Area */}
      <main className="flex-grow">
        {renderContent()}
      </main>
      {askBasics && currentView === 'dashboard' && <ProfileBasicsDialog lang={lang} mode="onboarding"
        fields={{ name: true, headline: true, skills: canUseRole(getSession(), 'freelancer') }}
        onClose={() => setAskBasics(false)} onDone={() => setAskBasics(false)} />}

      {/* Centered Focused Login Modal with Blurred Backdrop */}
      {!wallet ? (
        signInOpen && <LoadingOverlay message={lang === 'VN' ? 'Đang mở đăng nhập...' : 'Opening sign-in...'} />
      ) : PRIVY_ENABLED ? (
        <wallet.PrivyLoginGate
          lang={lang}
          onSession={(s) => handleAuthSuccess(toAuthUserData(s))}
          onNeedsModal={() => setIsAuthModalOpen(true)}
        >
          {authModal}
        </wallet.PrivyLoginGate>
      ) : (
        authModal
      )}

      {/* Floating loading indicator: the current screen stays visible underneath */}
      <AnimatePresence>
        {isLoading && (
          <motion.div
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <LoadingOverlay message={loadingContext} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Corporate Technical Footer - hidden on workspace dashboards and onboarding */}
      {currentView !== 'onboarding' && currentView !== 'dashboard' && currentView !== 'admin' && (
        <Footer lang={lang} />
      )}

    </section>
  );
  // Wrapping the page when the providers arrive remounts it once; ClientLayout's own state stays (ADR-056 D3).
  return wallet ? <wallet.default>{page}</wallet.default> : page;
}
