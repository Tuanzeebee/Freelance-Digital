"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowRight, 
  ArrowLeft, 
  Check, 
  Sparkles, 
  Briefcase, 
  Laptop, 
  Palette, 
  Building2, 
  Tv, 
  Smartphone, 
  Globe, 
  Search, 
  Users, 
  Radio, 
  ShieldCheck, 
  Zap, 
  Coins, 
  Wallet, 
  Building, 
  CreditCard, 
  Code2, 
  Music, 
  Megaphone, 
  Bot, 
  FileCheck, 
  Award, 
  Lock,
  ChevronRight,
  Shield,
  Sun,
  Moon,
  LogOut
} from 'lucide-react';
import { LogoSVG } from '../shared/LogoSVG';

export interface OnboardingData {
  role: 'client' | 'freelancer' | 'creator' | 'enterprise';
  source: 'youtube' | 'tiktok' | 'facebook_x' | 'google' | 'friend_referral' | 'tech_news' | 'other';
  domains: string[];
  primaryGoal: 'smart_escrow' | 'ai_matching' | 'nft_copyright' | 'instant_payout';
  walletPreference: 'web3_wallet' | 'vietnam_bank' | 'global_card';
}

interface OnboardingPageViewProps {
  lang: 'VN' | 'EN';
  setLang?: (lang: 'VN' | 'EN') => void;
  theme?: 'light' | 'dark';
  setTheme?: (theme: 'light' | 'dark') => void;
  currentUser?: { email: string; fullName: string } | null;
  onComplete: (data: OnboardingData) => void;
  onLogout?: () => void;
}

export default function OnboardingPageView({
  lang,
  setLang,
  theme = 'dark',
  setTheme,
  currentUser,
  onComplete,
  onLogout
}: OnboardingPageViewProps) {
  // Step state: 1 to 6
  const [currentStep, setCurrentStep] = useState<number>(1);
  const totalSteps = 6;

  // Selections
  const [role, setRole] = useState<'client' | 'freelancer' | 'creator' | 'enterprise'>('freelancer');
  const [source, setSource] = useState<'youtube' | 'tiktok' | 'facebook_x' | 'google' | 'friend_referral' | 'tech_news' | 'other'>('youtube');
  const [selectedDomains, setSelectedDomains] = useState<string[]>(['web3_blockchain', 'ui_ux_design']);
  const [primaryGoal, setPrimaryGoal] = useState<'smart_escrow' | 'ai_matching' | 'nft_copyright' | 'instant_payout'>('smart_escrow');
  const [walletPreference, setWalletPreference] = useState<'web3_wallet' | 'vietnam_bank' | 'global_card'>('web3_wallet');

  // Random Genesis Member ID for the summary card
  const [genesisId] = useState<string>(() => `PROVA-${Math.floor(1000 + Math.random() * 9000)}`);

  const toggleDomain = (domainId: string) => {
    if (selectedDomains.includes(domainId)) {
      if (selectedDomains.length > 1) {
        setSelectedDomains(selectedDomains.filter(d => d !== domainId));
      }
    } else {
      setSelectedDomains([...selectedDomains, domainId]);
    }
  };

  const handleNext = () => {
    if (currentStep < totalSteps) {
      setCurrentStep(prev => prev + 1);
    } else {
      handleFinish();
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep(prev => prev - 1);
    }
  };

  const handleFinish = () => {
    const data: OnboardingData = {
      role,
      source,
      domains: selectedDomains,
      primaryGoal,
      walletPreference
    };
    localStorage.setItem('prova_onboarding_completed', 'true');
    localStorage.setItem('prova_user_preferences', JSON.stringify(data));
    onComplete(data);
  };

  // Step 1: Role Selection
  const roles = [
    {
      id: 'freelancer' as const,
      icon: Laptop,
      title: lang === 'VN' ? 'Freelancer / Chuyên gia độc lập' : 'Freelancer / Talent',
      badge: lang === 'VN' ? 'Tìm việc & Nhận thù lao' : 'Find Jobs & Earn',
      desc: lang === 'VN' 
        ? 'Nhận dự án Web3 & IT toàn cầu, bảo vệ thù lao 100% qua Smart Escrow và chứng nhận NFT tác quyền.'
        : 'Work on Web3 & tech projects worldwide with 100% smart escrow payment security and NFT proof-of-work.',
      tagColor: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
    },
    {
      id: 'client' as const,
      icon: Briefcase,
      title: lang === 'VN' ? 'Khách hàng / Nhà tuyển dụng' : 'Client / Hiring Enterprise',
      badge: lang === 'VN' ? 'Đăng việc & Thuê nhân sự' : 'Post Jobs & Hire',
      desc: lang === 'VN'
        ? 'Đăng việc, ghép cặp nhân tài nhanh trong 30 giây bằng AI Matching, nạp ký quỹ bảo chứng minh bạch.'
        : 'Post project requests, match elite talent in 30 seconds via AI Matching, and reserve funds securely in escrow.',
      tagColor: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20'
    },
    {
      id: 'creator' as const,
      icon: Palette,
      title: lang === 'VN' ? 'Creator / Tác giả tài sản số' : 'Digital Creator / NFT Seller',
      badge: lang === 'VN' ? 'Kinh doanh Asset' : 'Sell Digital Assets',
      desc: lang === 'VN'
        ? 'Bán beat âm nhạc, mô hình 3D, source code hoặc UI kit. Đăng ký tác quyền on-chain chống sao chép.'
        : 'Sell beats, 3D assets, source code and UI templates with on-chain copyright protection and AI defense.',
      tagColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
    },
    {
      id: 'enterprise' as const,
      icon: Building2,
      title: lang === 'VN' ? 'Studio / Doanh nghiệp Web3' : 'Agency / Web3 Studio',
      badge: lang === 'VN' ? 'Quy mô đội ngũ' : 'Team & Multi-seat',
      desc: lang === 'VN'
        ? 'Quản trị hợp đồng ký quỹ đa chữ ký (Multi-sig), phân bổ thù lao tự động cho team và kiểm toán on-chain.'
        : 'Manage multi-sig escrow contracts, auto-split team milestone payouts with real-time on-chain audits.',
      tagColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
    }
  ];

  // Step 2: Discovery Source
  const sources = [
    {
      id: 'youtube' as const,
      icon: Tv,
      title: 'YouTube',
      desc: lang === 'VN' ? 'Kênh review Web3, tutorial lập trình' : 'Web3 reviews & tech tutorials'
    },
    {
      id: 'tiktok' as const,
      icon: Smartphone,
      title: 'TikTok',
      desc: lang === 'VN' ? 'Video ngắn về việc làm Freelance' : 'Short video freelance guides'
    },
    {
      id: 'facebook_x' as const,
      icon: Globe,
      title: 'Facebook / X (Twitter)',
      desc: lang === 'VN' ? 'Cộng đồng công nghệ & Crypto' : 'Tech & Crypto communities'
    },
    {
      id: 'google' as const,
      icon: Search,
      title: 'Google Search',
      desc: lang === 'VN' ? 'Tìm kiếm giải pháp Smart Escrow' : 'Searched smart escrow solutions'
    },
    {
      id: 'friend_referral' as const,
      icon: Users,
      title: lang === 'VN' ? 'Được giới thiệu' : 'Friend Referral',
      desc: lang === 'VN' ? 'Bạn bè, đồng nghiệp chia sẻ' : 'Colleagues or friend invite'
    },
    {
      id: 'tech_news' as const,
      icon: Radio,
      title: lang === 'VN' ? 'Báo chí & Tech News' : 'Press & Media',
      desc: lang === 'VN' ? 'Tin tức công nghệ, VNExpress' : 'Tech media & crypto publications'
    }
  ];

  // Step 3: Specialty Domains
  const domains = [
    {
      id: 'web3_blockchain',
      icon: ShieldCheck,
      name: lang === 'VN' ? 'Web3 & Smart Contract' : 'Web3 & Smart Contracts',
      sub: 'Solidity, Rust, Avalanche, Arbitrum'
    },
    {
      id: 'ui_ux_design',
      icon: Palette,
      name: lang === 'VN' ? 'Thiết kế UI/UX & Brand' : 'UI/UX & Brand Identity',
      sub: 'Figma, Design Systems, Mobile Apps'
    },
    {
      id: 'fullstack_dev',
      icon: Code2,
      name: lang === 'VN' ? 'Lập trình Fullstack & App' : 'Fullstack Web & Mobile Dev',
      sub: 'Next.js, React, Node.js, Flutter'
    },
    {
      id: 'ai_ml',
      icon: Bot,
      name: lang === 'VN' ? 'Trí tuệ nhân tạo (AI / LLM)' : 'AI & Machine Learning',
      sub: 'LLMs, Prompt Eng, Agents, Python'
    },
    {
      id: 'audio_3d',
      icon: Music,
      name: lang === 'VN' ? 'Âm thanh & Đồ họa 3D' : 'Audio & 3D Modeling',
      sub: 'Blender, Unity, Sound Design, Beats'
    },
    {
      id: 'digital_marketing',
      icon: Megaphone,
      name: lang === 'VN' ? 'Growth & Marketing Web3' : 'Growth & Web3 Marketing',
      sub: 'SEO, KOLs, Community Telegram/X'
    }
  ];

  // Step 4: Primary Goal
  const goals = [
    {
      id: 'smart_escrow' as const,
      icon: ShieldCheck,
      title: lang === 'VN' ? 'Ký quỹ bảo chứng Smart Escrow 100%' : '100% Smart Escrow Protection',
      desc: lang === 'VN'
        ? 'Chống quỵt tiền, khóa thù lao an toàn on-chain và chỉ giải ngân khi nghiệm thu đúng cam kết.'
        : 'Zero unpaid gigs. Lock milestone funds transparently on-chain until delivery is approved.',
      tag: lang === 'VN' ? 'Ưu tiên số 1' : 'Top Priority'
    },
    {
      id: 'ai_matching' as const,
      icon: Zap,
      title: lang === 'VN' ? 'AI Matching phân tích ghép cặp tức thì' : 'Instant AI Skill Matching',
      desc: lang === 'VN'
        ? 'Thuật toán AI tự động quét portfolio và kết nối dự án phù hợp với năng lực trong 30 giây.'
        : 'AI neural matching evaluates portfolios to bridge compatible jobs in 30 seconds.',
      tag: lang === 'VN' ? 'Tốc độ cao' : 'High Speed'
    },
    {
      id: 'nft_copyright' as const,
      icon: FileCheck,
      title: lang === 'VN' ? 'Đăng ký tác quyền sản phẩm số on-chain' : 'On-Chain IP & NFT Copyright',
      desc: lang === 'VN'
        ? 'Đúc NFT bản quyền cho sản phẩm giao nộp, chống đạo nhái bằng AI Visual Hash.'
        : 'Mint immutable proof-of-work NFTs and defend original IP with perceptual hash defense.',
      tag: lang === 'VN' ? 'Bản quyền số' : 'IP Defense'
    },
    {
      id: 'instant_payout' as const,
      icon: Coins,
      title: lang === 'VN' ? 'Rút tiền siêu tốc qua VietQR & Crypto' : 'Instant Low-Fee Global Payouts',
      desc: lang === 'VN'
        ? 'Nhận tiền trong 3 giây về tài khoản ngân hàng Việt Nam hoặc ví Crypto với phí cực thấp.'
        : 'Receive earnings in 3 seconds to VN bank accounts (VietQR) or crypto wallets at near-zero fees.',
      tag: lang === 'VN' ? 'Rút tức thì' : 'Instant Cash'
    }
  ];

  // Step 5: Payment Channel
  const paymentMethods = [
    {
      id: 'web3_wallet' as const,
      icon: Wallet,
      title: lang === 'VN' ? 'Ví Web3 (Avalanche / Arbitrum / MetaMask)' : 'Web3 Crypto Wallet (AVAX / USDT / Arbitrum)',
      badge: 'Decentralized • Gas < $0.01',
      desc: lang === 'VN'
        ? 'Thanh toán trực tiếp bằng token USDC, USDT, AVAX với tốc độ giải ngân on-chain tức thì.'
        : 'Pay and withdraw directly using stablecoins and tokens with instantaneous settlement.'
    },
    {
      id: 'vietnam_bank' as const,
      icon: Building,
      title: lang === 'VN' ? 'Ngân hàng Việt Nam (VietQR 24/7 / MoMo / VNĐ)' : 'Vietnam Local Banks & VietQR 24/7',
      badge: 'Napas 24/7 • Miễn phí nạp rút',
      desc: lang === 'VN'
        ? 'Chuyển khoản liên ngân hàng quét mã VietQR tự động khớp lệnh trong 3 giây, hỗ trợ mọi ngân hàng VN.'
        : 'Instant domestic bank QR code settlement with 24/7 automated reconciliation.'
    },
    {
      id: 'global_card' as const,
      icon: CreditCard,
      title: lang === 'VN' ? 'Thẻ quốc tế (Visa / MasterCard / Stripe)' : 'International Cards (Visa / MasterCard / Stripe)',
      badge: 'Global 180+ Countries',
      desc: lang === 'VN'
        ? 'Dành cho khách hàng doanh nghiệp nước ngoài thanh toán thuận tiện bằng thẻ tín dụng quốc tế.'
        : 'Seamless corporate card billing for cross-border enterprise clients.'
    }
  ];

  // Step metadata
  const stepMeta = [
    { step: 1, title: lang === 'VN' ? 'Vai trò' : 'Role' },
    { step: 2, title: lang === 'VN' ? 'Kênh biết' : 'Source' },
    { step: 3, title: lang === 'VN' ? 'Lĩnh vực' : 'Domains' },
    { step: 4, title: lang === 'VN' ? 'Mục tiêu' : 'Objective' },
    { step: 5, title: lang === 'VN' ? 'Thanh toán' : 'Settlement' },
    { step: 6, title: lang === 'VN' ? 'Kích hoạt' : 'Launch' }
  ];

  return (
    <div className="h-[100dvh] max-h-[100dvh] w-full bg-slate-50 dark:bg-[#070D18] text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden select-none">
      
      {/* Sleek Onboarding Integrated Top Bar - Height 52px */}
      <header className="h-[52px] min-h-[52px] border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-[#0A1220]/95 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between z-20">
        
        {/* Brand & Mandatory Badge */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20">
              <LogoSVG className="w-5 h-5" />
            </div>
            <div className="hidden sm:block">
              <div className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-1.5 leading-none">
                <span>Prova</span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  ONBOARDING
                </span>
              </div>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 text-[11px] font-bold">
            <Lock className="w-3 h-3 text-amber-500" />
            <span>{lang === 'VN' ? 'Khảo sát bảo mật bắt buộc' : 'Mandatory Security Survey'}</span>
          </div>
        </div>

        {/* Step Progress Indicators */}
        <div className="flex items-center gap-1 sm:gap-2">
          {stepMeta.map((s) => {
            const isCurrent = currentStep === s.step;
            const isDone = currentStep > s.step;
            return (
              <div 
                key={s.step} 
                className="flex items-center gap-1.5"
              >
                <div 
                  className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold transition-all ${
                    isCurrent 
                      ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-500/20' 
                      : isDone 
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30' 
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isDone ? (
                    <Check className="w-3 h-3 stroke-[3]" />
                  ) : (
                    <span>{s.step}</span>
                  )}
                  <span className="hidden lg:inline">{s.title}</span>
                </div>
                {s.step < totalSteps && (
                  <div className={`hidden sm:block w-3 h-[2px] rounded-full ${isDone ? 'bg-emerald-500/50' : 'bg-slate-200 dark:bg-slate-800'}`} />
                )}
              </div>
            );
          })}
        </div>

        {/* Quick controls: User chip, Lang, Theme */}
        <div className="flex items-center gap-2">
          {currentUser && (
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span className="max-w-[110px] truncate">{currentUser.fullName}</span>
            </div>
          )}

          {/* Lang Toggle */}
          {setLang && (
            <button
              type="button"
              onClick={() => setLang(lang === 'VN' ? 'EN' : 'VN')}
              className="px-2 py-1 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              {lang === 'VN' ? 'EN' : 'VN'}
            </button>
          )}

          {/* Theme Toggle */}
          {setTheme && (
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
              title="Toggle Theme"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          )}

          {/* Logout if needed */}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-900/40 transition-colors cursor-pointer"
              title={lang === 'VN' ? 'Đăng xuất' : 'Logout'}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Main Single-Screen Content Canvas */}
      <div className="flex-1 min-h-0 w-full max-w-7xl mx-auto px-3 sm:px-6 py-3 sm:py-4 flex flex-col overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 h-full items-stretch min-h-0">
          
          {/* LEFT SIDEBAR: Live Genesis Pass & Compact Step Status (4 cols) */}
          <div className="hidden lg:flex lg:col-span-4 h-full flex-col justify-between gap-3 min-h-0">
            
            {/* Live Holographic Pass Preview Card */}
            <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-slate-900 via-[#0F1B33] to-slate-950 text-white border border-slate-700/60 shadow-lg relative overflow-hidden flex-shrink-0">
              <div className="absolute -top-12 -right-12 w-28 h-28 bg-blue-500/20 rounded-full blur-2xl pointer-events-none" />

              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-sm">
                    <Sparkles className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[11px] font-extrabold tracking-wider text-blue-400">PROVA GENESIS PASS</span>
                </div>
                <span className="text-[10px] font-mono bg-white/10 px-2 py-0.5 rounded border border-white/10 font-bold">
                  {genesisId}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center py-1 border-b border-white/10">
                  <span className="text-slate-400 text-[11px]">{lang === 'VN' ? 'Thành viên' : 'Member'}</span>
                  <span className="font-bold text-white truncate max-w-[150px]">
                    {currentUser ? currentUser.fullName : 'Web3 Pioneer'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-white/10">
                  <span className="text-slate-400 text-[11px]">{lang === 'VN' ? 'Vai trò chọn' : 'Role'}</span>
                  <span className="font-bold text-blue-300 capitalize text-[11px]">
                    {role === 'client' ? 'Client / Hiring' : role === 'freelancer' ? 'Freelancer Expert' : role === 'creator' ? 'NFT Creator' : 'Enterprise Studio'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-white/10">
                  <span className="text-slate-400 text-[11px]">{lang === 'VN' ? 'Lĩnh vực' : 'Domains'}</span>
                  <span className="font-semibold text-slate-200 text-[11px]">
                    {selectedDomains.length} {lang === 'VN' ? 'lĩnh vực' : 'domains'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-white/10">
                  <span className="text-slate-400 text-[11px]">{lang === 'VN' ? 'Thanh toán' : 'Settlement'}</span>
                  <span className="font-semibold text-slate-200 text-[11px]">
                    {walletPreference === 'web3_wallet' ? 'Web3 (AVAX/USDT)' : walletPreference === 'vietnam_bank' ? 'VietQR (VNĐ)' : 'Visa / Stripe'}
                  </span>
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                  <Award className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="text-[10px]">{lang === 'VN' ? '0% phí Escrow hợp đồng đầu' : '0% fee on first escrow'}</span>
                </div>
                <div className="flex items-center gap-1 text-slate-400 text-[10px] font-mono">
                  <Shield className="w-3 h-3 text-blue-400" />
                  <span>Arbitrum L2</span>
                </div>
              </div>
            </div>

            {/* Compact Milestone Checklist Navigation */}
            <div className="p-4 rounded-2xl bg-white dark:bg-[#0E1726] border border-slate-200 dark:border-slate-800 shadow-sm flex-1 flex flex-col justify-between min-h-0">
              <div>
                <div className="flex items-center justify-between text-xs font-bold mb-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {lang === 'VN' ? 'Tiến độ hoàn thành' : 'Survey Progress'}
                  </span>
                  <span className="text-[#0052FF] dark:text-blue-400 font-mono">
                    {Math.round((currentStep / totalSteps) * 100)}%
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mb-3">
                  <motion.div 
                    className="h-full bg-gradient-to-r from-blue-600 to-indigo-600 rounded-full"
                    animate={{ width: `${(currentStep / totalSteps) * 100}%` }}
                    transition={{ duration: 0.3 }}
                  />
                </div>

                <div className="space-y-1.5">
                  {stepMeta.map((s) => {
                    const isDone = currentStep > s.step;
                    const isCurrent = currentStep === s.step;
                    return (
                      <div 
                        key={s.step} 
                        className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs transition-colors ${
                          isCurrent 
                            ? 'bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 font-bold text-blue-600 dark:text-blue-400' 
                            : isDone
                            ? 'text-slate-700 dark:text-slate-300 opacity-90'
                            : 'text-slate-400 dark:text-slate-500 opacity-50'
                        }`}
                      >
                        <div className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-extrabold ${
                          isDone 
                            ? 'bg-emerald-500 text-white' 
                            : isCurrent 
                            ? 'bg-blue-600 text-white shadow-xs' 
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                        }`}>
                          {isDone ? <Check className="w-3 h-3 stroke-[3]" /> : s.step}
                        </div>
                        <span className="truncate">{s.title}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
                <span>CertiK Security Verified Protocol</span>
              </div>
            </div>

          </div>

          {/* RIGHT WORKSTATION: Interactive Step Card (8 cols) - 100% Height */}
          <div className="lg:col-span-8 h-full min-h-0 flex flex-col">
            <div className="h-full rounded-2xl sm:rounded-3xl bg-white dark:bg-[#0E1726] border border-slate-200 dark:border-slate-800 shadow-sm p-4 sm:p-6 flex flex-col justify-between min-h-0 overflow-hidden">
              
              {/* Step Dynamic Content Area */}
              <div className="flex-1 min-h-0 flex flex-col justify-between overflow-y-auto pr-1">
                <AnimatePresence mode="wait">
                  
                  {/* STEP 1: ROLE SELECTION */}
                  {currentStep === 1 && (
                    <motion.div
                      key="step-1"
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.2 }}
                      className="h-full flex flex-col justify-between"
                    >
                      <div className="mb-2 sm:mb-3">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#0052FF] dark:text-blue-400">
                          {lang === 'VN' ? 'BƯỚC 1/6 • XÁC ĐỊNH VAI TRÒ' : 'STEP 1/6 • DEFINE YOUR ROLE'}
                        </span>
                        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-0.5">
                          {lang === 'VN' ? 'Bạn tham gia Prova với tư cách nào?' : 'What brings you to Prova today?'}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {lang === 'VN' 
                            ? 'Chọn danh tính để hệ thống tự động tối ưu hóa các module hợp đồng Smart Escrow và gợi ý việc làm phù hợp.' 
                            : 'Select your primary role to configure contract workflows and tailored opportunities.'}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 my-auto">
                        {roles.map((item) => {
                          const isSelected = role === item.id;
                          const IconComponent = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setRole(item.id)}
                              className={`text-left p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border transition-all duration-150 flex flex-col justify-between cursor-pointer group ${
                                isSelected
                                  ? 'bg-blue-50/80 dark:bg-blue-950/30 border-blue-600 dark:border-blue-500 shadow-sm ring-2 ring-blue-500/20'
                                  : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/60'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-2">
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                                  isSelected 
                                    ? 'bg-blue-600 text-white shadow-xs' 
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}>
                                  <IconComponent className="w-4.5 h-4.5" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${item.tagColor}`}>
                                    {item.badge}
                                  </span>
                                  <div className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                                    isSelected ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 dark:border-slate-700'
                                  }`}>
                                    {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                  </div>
                                </div>
                              </div>

                              <div>
                                <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                                  {item.title}
                                </h4>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                                  {item.desc}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}

                  {/* STEP 2: DISCOVERY SOURCE */}
                  {currentStep === 2 && (
                    <motion.div
                      key="step-2"
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.2 }}
                      className="h-full flex flex-col justify-between"
                    >
                      <div className="mb-2 sm:mb-3">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#0052FF] dark:text-blue-400">
                          {lang === 'VN' ? 'BƯỚC 2/6 • KÊNH TIẾP CẬN' : 'STEP 2/6 • DISCOVERY SOURCE'}
                        </span>
                        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-0.5">
                          {lang === 'VN' ? 'Bạn biết đến Prova qua kênh nào?' : 'How did you hear about Prova?'}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {lang === 'VN' ? 'Giúp chúng tôi đo lường hiệu quả truyền thông và gửi tặng các ưu đãi tương ứng.' : 'Help us gauge our community reach.'}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 my-auto">
                        {sources.map((item) => {
                          const isSelected = source === item.id;
                          const IconComponent = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setSource(item.id)}
                              className={`p-3 rounded-xl border text-left transition-all duration-150 flex items-center justify-between cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-50/80 dark:bg-blue-950/30 border-blue-600 dark:border-blue-500 shadow-sm ring-1 ring-blue-500/20'
                                  : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 overflow-hidden">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                                  isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}>
                                  <IconComponent className="w-4 h-4" />
                                </div>
                                <div className="truncate">
                                  <div className="font-bold text-slate-900 dark:text-white text-xs truncate">
                                    {item.title}
                                  </div>
                                  <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                                    {item.desc}
                                  </div>
                                </div>
                              </div>
                              <div className={`w-4 h-4 rounded-full flex items-center justify-center border flex-shrink-0 ml-2 ${
                                isSelected ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 dark:border-slate-700'
                              }`}>
                                {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}

                  {/* STEP 3: SPECIALTY DOMAINS */}
                  {currentStep === 3 && (
                    <motion.div
                      key="step-3"
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.2 }}
                      className="h-full flex flex-col justify-between"
                    >
                      <div className="mb-2 sm:mb-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#0052FF] dark:text-blue-400">
                            {lang === 'VN' ? 'BƯỚC 3/6 • LĨNH VỰC HOẠT ĐỘNG' : 'STEP 3/6 • SPECIALTY DOMAINS'}
                          </span>
                          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            {selectedDomains.length} {lang === 'VN' ? 'đã chọn (có thể chọn nhiều)' : 'selected'}
                          </span>
                        </div>
                        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-0.5">
                          {lang === 'VN' ? 'Lĩnh vực hoặc kỹ năng bạn quan tâm?' : 'Select your primary skill domains'}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {lang === 'VN' ? 'Chọn ít nhất 1 lĩnh vực để cá nhân hóa nguồn cấp dự án và thuật toán AI Match.' : 'Pick at least one domain to calibrate your feed.'}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 my-auto">
                        {domains.map((item) => {
                          const isSelected = selectedDomains.includes(item.id);
                          const IconComponent = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => toggleDomain(item.id)}
                              className={`p-3 rounded-xl border text-left transition-all duration-150 flex items-center justify-between cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-50/80 dark:bg-blue-950/30 border-blue-600 dark:border-blue-500 shadow-sm ring-1 ring-blue-500/20'
                                  : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 overflow-hidden">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                                  isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}>
                                  <IconComponent className="w-4 h-4" />
                                </div>
                                <div className="truncate">
                                  <div className="font-bold text-slate-900 dark:text-white text-xs truncate">
                                    {item.name}
                                  </div>
                                  <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                                    {item.sub}
                                  </div>
                                </div>
                              </div>
                              <div className={`w-4 h-4 rounded flex items-center justify-center border flex-shrink-0 ml-2 ${
                                isSelected ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 dark:border-slate-700'
                              }`}>
                                {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}

                  {/* STEP 4: PRIMARY OBJECTIVE */}
                  {currentStep === 4 && (
                    <motion.div
                      key="step-4"
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.2 }}
                      className="h-full flex flex-col justify-between"
                    >
                      <div className="mb-2 sm:mb-3">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#0052FF] dark:text-blue-400">
                          {lang === 'VN' ? 'BƯỚC 4/6 • MỤC TIÊU TRỌNG TÂM' : 'STEP 4/6 • PRIMARY OBJECTIVE'}
                        </span>
                        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-0.5">
                          {lang === 'VN' ? 'Giá trị lớn nhất bạn tìm kiếm tại Prova?' : 'What core utility matters most to you?'}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {lang === 'VN' ? 'Chúng tôi sẽ làm nổi bật tính năng này trên thanh công cụ Bảng điều khiển của bạn.' : 'We will pin this priority capability to your dashboard quick actions.'}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 my-auto">
                        {goals.map((item) => {
                          const isSelected = primaryGoal === item.id;
                          const IconComponent = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setPrimaryGoal(item.id)}
                              className={`text-left p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border transition-all duration-150 flex flex-col justify-between cursor-pointer group ${
                                isSelected
                                  ? 'bg-blue-50/80 dark:bg-blue-950/30 border-blue-600 dark:border-blue-500 shadow-sm ring-2 ring-blue-500/20'
                                  : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-2">
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                                  isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}>
                                  <IconComponent className="w-4.5 h-4.5" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                                    {item.tag}
                                  </span>
                                  <div className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                                    isSelected ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 dark:border-slate-700'
                                  }`}>
                                    {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                  </div>
                                </div>
                              </div>
                              <div>
                                <h4 className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                                  {item.title}
                                </h4>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                                  {item.desc}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}

                  {/* STEP 5: PAYMENT & ESCROW PREFERENCE */}
                  {currentStep === 5 && (
                    <motion.div
                      key="step-5"
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.2 }}
                      className="h-full flex flex-col justify-between"
                    >
                      <div className="mb-2 sm:mb-3">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#0052FF] dark:text-blue-400">
                          {lang === 'VN' ? 'BƯỚC 5/6 • CỔNG THANH TOÁN & KÝ QUỸ' : 'STEP 5/6 • PAYMENT & ESCROW'}
                        </span>
                        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-0.5">
                          {lang === 'VN' ? 'Phương thức nạp rút & nhận thù lao ưa thích?' : 'Preferred settlement channel'}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {lang === 'VN' ? 'Bạn có thể linh hoạt liên kết thêm các phương thức khác bất kỳ lúc nào trong Ví của tôi.' : 'You can attach additional channels in My Wallet anytime.'}
                        </p>
                      </div>

                      <div className="space-y-2 sm:space-y-2.5 my-auto">
                        {paymentMethods.map((item) => {
                          const isSelected = walletPreference === item.id;
                          const IconComponent = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setWalletPreference(item.id)}
                              className={`w-full text-left p-3 sm:p-3.5 rounded-xl sm:rounded-2xl border transition-all duration-150 flex items-center justify-between cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-50/80 dark:bg-blue-950/30 border-blue-600 dark:border-blue-500 shadow-sm ring-2 ring-blue-500/20'
                                  : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center gap-3 overflow-hidden">
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                                  isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}>
                                  <IconComponent className="w-4.5 h-4.5" />
                                </div>
                                <div className="truncate">
                                  <div className="flex items-center gap-2">
                                    <h4 className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate">
                                      {item.title}
                                    </h4>
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 hidden sm:inline">
                                      {item.badge}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                    {item.desc}
                                  </p>
                                </div>
                              </div>
                              <div className={`w-4 h-4 rounded-full flex items-center justify-center border flex-shrink-0 ml-2 ${
                                isSelected ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 dark:border-slate-700'
                              }`}>
                                {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}

                  {/* STEP 6: VERIFICATION SUMMARY & WORKSPACE LAUNCH */}
                  {currentStep === 6 && (
                    <motion.div
                      key="step-6"
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.2 }}
                      className="h-full flex flex-col justify-between text-center py-1"
                    >
                      <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/25 mx-auto mb-1">
                        <Sparkles className="w-7 h-7 animate-pulse" />
                      </div>

                      <div>
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#0052FF] dark:text-blue-400">
                          {lang === 'VN' ? 'KHẢO SÁT HOÀN TẤT • SẴN SÀNG KÍCH HOẠT' : 'SURVEY COMPLETE • READY TO LAUNCH'}
                        </span>
                        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-0.5">
                          {lang === 'VN' ? 'Chào mừng bạn đến với Prova!' : 'Welcome to Your Prova Workspace!'}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
                          {lang === 'VN'
                            ? 'Hồ sơ đã được lưu trữ an toàn. Nhấn nút bên dưới để mở khóa toàn bộ Bảng điều khiển và Smart Escrow.'
                            : 'Your profile has been saved. Unlock your complete Dashboard and Smart Escrow workspace now.'}
                        </p>
                      </div>

                      {/* Summary Review Grid */}
                      <div className="max-w-md w-full mx-auto p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-left my-auto">
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="text-[9px] font-bold text-slate-400 uppercase">
                              {lang === 'VN' ? 'Vai trò' : 'Role'}
                            </span>
                            <div className="font-bold text-slate-900 dark:text-white text-xs truncate">
                              {role === 'client' ? 'Client / Hiring' : role === 'freelancer' ? 'Freelancer' : role === 'creator' ? 'NFT Creator' : 'Enterprise Studio'}
                            </div>
                          </div>

                          <div>
                            <span className="text-[9px] font-bold text-slate-400 uppercase">
                              {lang === 'VN' ? 'Kênh tiếp cận' : 'Source'}
                            </span>
                            <div className="font-bold text-slate-900 dark:text-white text-xs capitalize truncate">
                              {source}
                            </div>
                          </div>

                          <div>
                            <span className="text-[9px] font-bold text-slate-400 uppercase">
                              {lang === 'VN' ? 'Lĩnh vực' : 'Domains'}
                            </span>
                            <div className="font-semibold text-slate-700 dark:text-slate-300 text-xs">
                              {selectedDomains.length} {lang === 'VN' ? 'đã chọn' : 'active'}
                            </div>
                          </div>

                          <div>
                            <span className="text-[9px] font-bold text-slate-400 uppercase">
                              {lang === 'VN' ? 'Cổng thanh toán' : 'Settlement'}
                            </span>
                            <div className="font-semibold text-slate-700 dark:text-slate-300 text-xs truncate">
                              {walletPreference === 'web3_wallet' ? 'Web3 (AVAX)' : walletPreference === 'vietnam_bank' ? 'VietQR (VNĐ)' : 'Visa / Stripe'}
                            </div>
                          </div>
                        </div>

                        <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[10px]">
                          <span className="font-mono text-slate-400">ID: {genesisId}</span>
                          <span className="text-emerald-500 font-bold flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {lang === 'VN' ? 'Đã kích hoạt Genesis Pass' : 'Genesis Pass Activated'}
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Navigation Bottom Controls Bar - Fixed at bottom of the card, zero scroll needed */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-shrink-0">
                <div>
                  {currentStep > 1 ? (
                    <button
                      type="button"
                      onClick={handleBack}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{lang === 'VN' ? 'Quay lại' : 'Back'}</span>
                    </button>
                  ) : (
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5 pl-1 font-medium">
                      <Lock className="w-3 h-3 text-amber-500" />
                      <span>{lang === 'VN' ? 'Bước 1 bắt buộc' : 'Mandatory step'}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-mono font-bold text-slate-400">
                    {currentStep} / {totalSteps}
                  </span>

                  {currentStep < totalSteps ? (
                    <button
                      type="button"
                      onClick={handleNext}
                      className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold text-xs shadow-sm shadow-blue-500/20 flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      <span>{lang === 'VN' ? 'Tiếp tục' : 'Continue'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleFinish}
                      className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-lg shadow-blue-500/25 flex items-center gap-2 transition-all cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 animate-pulse" />
                      <span>{lang === 'VN' ? 'Kích hoạt Bảng điều khiển' : 'Launch Dashboard'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

            </div>
          </div>

        </div>
      </div>

    </div>
  );
}
