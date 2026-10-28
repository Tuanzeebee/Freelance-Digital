"use client";

import React, { useEffect, useState } from 'react';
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
  ShieldCheck, 
  Shield,
  Coins, 
  Wallet, 
  Building, 
  CreditCard, 
  Code2, 
  Music, 
  Megaphone, 
  FileBadge,
  Lock,
  ChevronRight,
  UserRound,
  Layers,
  Percent,
  Monitor,
  Paintbrush,
  ChartColumn,
  Smartphone,
  Settings,
  Box,
  FileText,
  GraduationCap,
  Ellipsis,
  Info,
  Target
} from 'lucide-react';
import { LogoSVG } from '../shared/LogoSVG';
import Header from '../shared/Header';
import styles from './onboarding.module.css';
import DiscoverySourceIcon from './DiscoverySourceIcon';
import OnboardingSummary, { type OnboardingSummaryRow } from './OnboardingSummary';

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
  const [genesisId, setGenesisId] = useState('PROVA-0000');
  useEffect(() => {
    // Keep the decorative pass number identical on the server and first client render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGenesisId(`PROVA-${Math.floor(1000 + Math.random() * 9000)}`);
  }, []);
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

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
        : 'Work on Web3 and tech projects with secure payments and proof-of-work.'
    },
    {
      id: 'client' as const,
      icon: Briefcase,
      title: lang === 'VN' ? 'Khách hàng / Nhà tuyển dụng' : 'Client',
      badge: lang === 'VN' ? 'Đăng việc & Thuê nhân sự' : 'Post Jobs',
      desc: lang === 'VN'
        ? 'Đăng việc, ghép cặp nhân tài nhanh trong 30 giây bằng AI Matching, nạp ký quỹ bảo chứng minh bạch.'
        : 'Post projects, find verified talent, and manage work from start to finish.'
    },
    {
      id: 'creator' as const,
      icon: Palette,
      title: lang === 'VN' ? 'Creator / Tác giả tài sản số' : 'Digital Creator / NFT Seller',
      badge: lang === 'VN' ? 'Kinh doanh Asset' : 'Sell Digital Assets',
      desc: lang === 'VN'
        ? 'Bán beat âm nhạc, mô hình 3D, source code hoặc UI kit. Đăng ký tác quyền on-chain chống sao chép.'
        : 'Sell digital assets, source code and UI templates with on-chain copyright protection.'
    },
    {
      id: 'enterprise' as const,
      icon: Building2,
      title: lang === 'VN' ? 'Studio / Doanh nghiệp Web3' : 'Agency / Web3 Studio',
      badge: lang === 'VN' ? 'Quy mô đội ngũ' : 'Team & Collaborate',
      desc: lang === 'VN'
        ? 'Quản trị hợp đồng ký quỹ đa chữ ký (Multi-sig), phân bổ thù lao tự động cho team và kiểm toán on-chain.'
        : 'Manage multiple creators, use multi-sig escrow contracts, and streamline team payouts.'
    }
  ];

  // Step 2: Discovery Source
  const sources = [
    {
      id: 'youtube' as const,
      title: 'YouTube',
      desc: lang === 'VN' ? 'Tôi biết đến Prova qua video hoặc nhà sáng tạo trên YouTube.' : 'I found Prova through YouTube videos or creators.'
    },
    {
      id: 'tiktok' as const,
      title: 'TikTok',
      desc: lang === 'VN' ? 'Tôi thấy Prova trên TikTok hoặc qua video ngắn.' : 'I saw Prova on TikTok or short-form content.'
    },
    {
      id: 'facebook_x' as const,
      title: 'Facebook / X',
      desc: lang === 'VN' ? 'Tôi biết đến Prova qua Facebook, X (Twitter) hoặc mạng xã hội khác.' : 'I found Prova on Facebook, X (Twitter) or other social media.'
    },
    {
      id: 'google' as const,
      title: 'Google Search',
      desc: lang === 'VN' ? 'Tôi tìm kiếm trên Google và thấy Prova.' : 'I searched on Google and found Prova.'
    },
    {
      id: 'friend_referral' as const,
      title: lang === 'VN' ? 'Được giới thiệu' : 'Friend Referral',
      desc: lang === 'VN' ? 'Bạn bè hoặc đồng nghiệp đã giới thiệu Prova cho tôi.' : 'A friend or colleague recommended Prova.'
    },
    {
      id: 'tech_news' as const,
      title: lang === 'VN' ? 'Tin công nghệ' : 'Tech News',
      desc: lang === 'VN' ? 'Tôi đọc về Prova trên trang tin công nghệ hoặc blog.' : 'I read about Prova in a tech news site or blog.'
    },
    {
      id: 'other' as const,
      title: lang === 'VN' ? 'Khác' : 'Other',
      desc: lang === 'VN' ? 'Một nguồn khác.' : 'Another source.'
    }
  ];

  // Step 3: Specialty Domains
  const domains = [
    {
      id: 'web3_blockchain',
      icon: Code2,
      name: 'Web3 & Blockchain',
      sub: lang === 'VN' ? 'Smart contract, dApp, DeFi, NFT, hạ tầng' : 'Smart contracts, dApps, DeFi, NFT, infrastructure'
    },
    {
      id: 'fullstack_dev',
      icon: Monitor,
      name: lang === 'VN' ? 'Phát triển phần mềm' : 'Software Development',
      sub: lang === 'VN' ? 'Web, di động, backend, API, đám mây' : 'Web, mobile, backend, APIs, cloud'
    },
    {
      id: 'ui_ux_design',
      icon: Paintbrush,
      name: lang === 'VN' ? 'UI/UX & Thiết kế sản phẩm' : 'UI/UX & Product Design',
      sub: lang === 'VN' ? 'Thiết kế web, ứng dụng, thương hiệu, sản phẩm' : 'Web design, mobile app, brand, product'
    },
    {
      id: 'ai_ml',
      icon: ChartColumn,
      name: lang === 'VN' ? 'Dữ liệu & AI' : 'Data & AI',
      sub: lang === 'VN' ? 'Học máy, phân tích dữ liệu, tích hợp AI' : 'Machine learning, data analysis, AI integration'
    },
    {
      id: 'mobile_app',
      icon: Smartphone,
      name: lang === 'VN' ? 'Ứng dụng di động' : 'Mobile App',
      sub: lang === 'VN' ? 'iOS, Android, đa nền tảng' : 'iOS, Android, cross-platform'
    },
    {
      id: 'templates_no_code',
      icon: Settings,
      name: lang === 'VN' ? 'Template & No-code' : 'Templates & No-code',
      sub: lang === 'VN' ? 'Mẫu website, bộ SaaS, tự động hóa' : 'Website templates, SaaS kits, automation'
    },
    {
      id: 'audio_3d',
      icon: Box,
      name: lang === 'VN' ? '3D & Tài sản số' : '3D & Digital Assets',
      sub: lang === 'VN' ? 'Mô hình 3D, tài sản game, minh họa' : '3D models, game assets, illustrations'
    },
    {
      id: 'audio_music',
      icon: Music,
      name: lang === 'VN' ? 'Âm thanh & Âm nhạc' : 'Audio & Music',
      sub: lang === 'VN' ? 'Sản xuất nhạc, thiết kế âm thanh, giọng đọc, beat' : 'Music production, sound design, voice, beat'
    },
    {
      id: 'digital_marketing',
      icon: Megaphone,
      name: 'Marketing',
      sub: lang === 'VN' ? 'Nội dung, mạng xã hội, SEO, tăng trưởng' : 'Content, social media, SEO, growth'
    },
    {
      id: 'writing_translation',
      icon: FileText,
      name: lang === 'VN' ? 'Viết & Dịch thuật' : 'Writing & Translation',
      sub: lang === 'VN' ? 'Viết kỹ thuật, nội dung, bản địa hóa' : 'Technical writing, content, localization'
    },
    {
      id: 'education_coaching',
      icon: GraduationCap,
      name: lang === 'VN' ? 'Giáo dục & Đào tạo' : 'Education & Coaching',
      sub: lang === 'VN' ? 'Khóa học, hướng dẫn, cố vấn' : 'Courses, tutorials, mentoring'
    },
    {
      id: 'other',
      icon: Ellipsis,
      name: lang === 'VN' ? 'Khác' : 'Other',
      sub: lang === 'VN' ? 'Một lĩnh vực khác' : 'Another domain'
    }
  ];

  // Step 4: Primary Goal
  const goals = [
    {
      id: 'smart_escrow' as const,
      icon: Shield,
      title: lang === 'VN' ? 'Ký quỹ bảo chứng Smart Escrow 100%' : '100% Smart Escrow Protection',
      desc: lang === 'VN'
        ? 'Giữ an toàn khoản thanh toán theo cột mốc và chỉ giải ngân khi công việc được duyệt.'
        : 'Lock milestone funds securely and release payments only when work is approved.',
      tag: lang === 'VN' ? 'Ưu tiên số 1' : 'Top Priority'
    },
    {
      id: 'ai_matching' as const,
      icon: Sparkles,
      title: lang === 'VN' ? 'AI Matching phân tích ghép cặp tức thì' : 'Instant AI Skill Matching',
      desc: lang === 'VN'
        ? 'Dùng AI kết nối dự án và nhân tài dựa trên kỹ năng và mức độ phù hợp của portfolio.'
        : 'Use AI to match projects and talent in seconds based on skills and portfolio fit.',
      tag: lang === 'VN' ? 'Tốc độ cao' : 'High Speed'
    },
    {
      id: 'nft_copyright' as const,
      icon: FileBadge,
      title: lang === 'VN' ? 'Bảo vệ quyền sở hữu on-chain' : 'On-Chain IP Protection',
      desc: lang === 'VN'
        ? 'Đăng ký bằng chứng công việc và bảo vệ tài sản số gốc bằng hồ sơ bất biến.'
        : 'Register proof-of-work and protect original digital assets with immutable records.',
      tag: lang === 'VN' ? 'Bản quyền số' : 'IP Defense'
    },
    {
      id: 'instant_payout' as const,
      icon: Coins,
      title: lang === 'VN' ? 'Thanh toán toàn cầu tức thì' : 'Instant Global Payouts',
      desc: lang === 'VN'
        ? 'Nhận thanh toán nhanh qua crypto hoặc ngân hàng địa phương với phí thấp và quyết toán đáng tin cậy.'
        : 'Get paid quickly through crypto or local bank rails with low fees and reliable settlement.',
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

  const summaryRows: OnboardingSummaryRow[] = [
    { step: 1, label: lang === 'VN' ? 'Vai trò' : 'Role', icon: <Monitor />, value: roles.find(item => item.id === role)?.title },
    { step: 2, label: lang === 'VN' ? 'Nguồn giới thiệu' : 'Source', icon: <DiscoverySourceIcon source={source} />, value: sources.find(item => item.id === source)?.title },
    { step: 3, label: lang === 'VN' ? 'Lĩnh vực' : 'Domains', icon: <Layers />, value: <div className={styles.summaryDomains}>{selectedDomains.map(id => <span key={id}>{domains.find(item => item.id === id)?.name ?? id}</span>)}</div> },
    { step: 4, label: lang === 'VN' ? 'Mục tiêu chính' : 'Primary Goal', icon: <Target />, value: goals.find(item => item.id === primaryGoal)?.title },
    { step: 5, label: lang === 'VN' ? 'Phương thức thanh toán' : 'Settlement Preference', icon: <Wallet />, value: walletPreference === 'web3_wallet' ? 'Web3 Wallet (AVAX, USDT)' : walletPreference === 'vietnam_bank' ? 'VietQR (VNĐ)' : 'Visa / Mastercard / Stripe' },
  ];

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <Header lang={lang} setLang={setLang ?? (() => {})} theme={theme} setTheme={setTheme ?? (() => {})}
          isLangMenuOpen={isLangMenuOpen} setIsLangMenuOpen={setIsLangMenuOpen}
          isMobileMenuOpen={isMobileMenuOpen} setIsMobileMenuOpen={setIsMobileMenuOpen}
          currentUser={currentUser} onLogout={onLogout} currentView="onboarding"
          onHomeClick={() => { window.location.href = '/'; }}
          onboardingNavigation={<div className={styles.headerNavigation}>
            <span className={styles.onboardingBadge}>ONBOARDING</span>
            {currentStep === 1 && <span className={styles.surveyBadge}><ShieldCheck size={20} />{lang === 'VN' ? 'Khảo sát bảo mật bắt buộc' : 'Mandatory Security Survey'}</span>}
            <nav aria-label={lang === 'VN' ? 'Tiến độ onboarding' : 'Onboarding progress'} className={styles.headerSteps}>
              {stepMeta.map(s => <span key={s.step} aria-current={currentStep === s.step ? 'step' : undefined} className={currentStep >= s.step ? styles.activeStep : ''}>
                {currentStep > s.step ? <Check size={18} /> : s.step}
              </span>)}
            </nav>
          </div>}
        />
      </div>
      <div className={styles.canvas}>
        <div className={styles.layout}>
          <aside className={styles.sidebar}>
            <section className={styles.pass} aria-label="Genesis Pass">
              <div className={styles.passHeading}>
                <div><div className={styles.passBrand}><LogoSVG /><span>PROVA</span></div><p>GENESIS PASS</p></div>
                <span className={styles.passId}>{genesisId}</span>
              </div>
              <dl className={styles.passDetails}>
                {[
                  { icon: UserRound, label: lang === 'VN' ? 'Thành viên' : 'Member', value: currentUser?.fullName || (lang === 'VN' ? 'Tài khoản' : 'Account') },
                  { icon: Briefcase, label: lang === 'VN' ? 'Vai trò' : 'Role', value: role === 'client' ? 'Client / Hiring' : role === 'freelancer' ? 'Freelancer Expert' : role === 'creator' ? 'NFT Creator' : 'Enterprise Studio' },
                  { icon: Layers, label: lang === 'VN' ? 'Lĩnh vực' : 'Domains', value: `${selectedDomains.length} ${lang === 'VN' ? 'lĩnh vực' : 'domains'}` },
                  { icon: CreditCard, label: lang === 'VN' ? 'Thanh toán' : 'Settlement', value: walletPreference === 'web3_wallet' ? 'Web3 (AVAX/USDT)' : walletPreference === 'vietnam_bank' ? 'VietQR (VNĐ)' : 'Visa / Stripe' },
                ].map(({ icon: Icon, label, value }) => <div key={label}><span className={styles.passIcon}><Icon size={23} /></span><div><dt>{label}</dt><dd>{value}</dd></div></div>)}
              </dl>
              <div className={styles.passBenefits}><span><Percent size={25} />{lang === 'VN' ? '0% phí Escrow hợp đồng đầu' : '0% fee on first escrow'}</span><span><LogoSVG variant="white" className="w-5 h-5" />Avalanche Fuji</span></div>
            </section>
            <section className={styles.progress}>
              <div className={styles.progressHeading}><h2>{lang === 'VN' ? 'Tiến độ hoàn thành' : currentStep === 1 ? 'Survey Progress' : 'Onboarding Progress'}</h2><strong>{currentStep === 1 ? '17%' : `${currentStep}/${totalSteps}`}</strong></div>
              <div className={styles.progressTrack} role="progressbar" aria-label={lang === 'VN' ? 'Tiến độ hoàn thành' : currentStep === 1 ? 'Survey Progress' : 'Onboarding Progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(currentStep / totalSteps * 100)}><div style={{ width: `${currentStep / totalSteps * 100}%` }} /></div>
              <ol className={styles.progressSteps}>{stepMeta.map(s => <li key={s.step} data-complete={currentStep > s.step || undefined} aria-current={currentStep === s.step ? 'step' : undefined}><span>{currentStep > s.step ? <Check size={16} /> : s.step}</span><span>{s.title}</span><ChevronRight size={18} /></li>)}</ol>
              <div className={styles.security}><ShieldCheck size={25} /><span>{lang === 'VN' ? 'Bảo mật hợp đồng Smart Escrow' : 'Smart Escrow Protocol Security'}</span><ChevronRight size={18} /></div>
            </section>
          </aside>
          <div className={styles.workstation}>
            <div className={`${styles.panel} ${currentStep === 3 ? styles.domainPanel : ''} ${currentStep === 4 ? styles.goalPanel : ''} ${currentStep === 6 ? styles.summaryPanel : ''}`}>
              <div className={styles.content}>
                <AnimatePresence mode="wait">
                  {currentStep === 1 && (
                    <motion.div key="step-1" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className={styles.roleStep}>
                      <div className={styles.intro}>
                        <span>{lang === 'VN' ? 'BƯỚC 1/6 • XÁC ĐỊNH VAI TRÒ' : 'STEP 1/6 • DEFINE YOUR ROLE'}</span>
                        <h1>{lang === 'VN' ? 'Bạn tham gia Prova với tư cách nào?' : 'What brings you to Prova today?'}</h1>
                        <p>{lang === 'VN' ? 'Chọn vai trò chính để cá nhân hóa quy trình hợp đồng và cơ hội dành cho bạn.' : 'Select a primary role to tailor your contract workflows and opportunities.'}</p>
                      </div>
                      <div className={styles.roles}>
                        {roles.map(item => {
                          const Icon = item.icon;
                          return <button key={item.id} type="button" aria-pressed={role === item.id} onClick={() => setRole(item.id)} className={styles.roleCard}>
                            <span className={styles.roleIcon}><Icon size={46} strokeWidth={1.5} /></span>
                            <span className={styles.roleCopy}><strong>{item.title}</strong><span className={styles.roleBadge}>{item.badge}</span><span className={styles.roleDescription}>{item.desc}</span></span>
                            <span className={styles.selection}>{role === item.id && <Check size={22} />}</span>
                          </button>;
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
                      className={styles.sourceStep}
                    >
                      <div className={`${styles.intro} ${styles.sourceIntro}`}>
                        <span>
                          {lang === 'VN' ? 'BƯỚC 2/6 • KÊNH TIẾP CẬN' : 'STEP 2/6 • DISCOVERY'}
                        </span>
                        <h2 id="onboarding-source-title">
                          {lang === 'VN' ? 'Bạn biết đến Prova qua kênh nào?' : 'How did you hear about Prova?'}
                        </h2>
                        <p>
                          {lang === 'VN' ? 'Hãy cho chúng tôi biết bạn đã tìm thấy Prova như thế nào để cải thiện trải nghiệm và gợi ý cơ hội phù hợp hơn.' : 'Help us understand how you found us. This helps us improve and show you more relevant opportunities.'}
                        </p>
                      </div>

                      <div className={styles.sources} role="group" aria-labelledby="onboarding-source-title">
                        {sources.map((item) => {
                          const isSelected = source === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setSource(item.id)}
                              aria-pressed={isSelected}
                              className={styles.sourceCard}
                            >
                              <span className={styles.sourceIcon} data-source={item.id}><DiscoverySourceIcon source={item.id} /></span>
                              <strong>{item.title}</strong>
                              <span className={styles.sourceDescription}>{item.desc}</span>
                              <span className={styles.selection} aria-hidden="true">{isSelected && <Check size={18} />}</span>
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
                      className={styles.domainStep}
                    >
                      <div className={`${styles.intro} ${styles.domainIntro}`}>
                        <div className={styles.domainHeading}>
                          <span>
                            {lang === 'VN' ? 'BƯỚC 3/6 • LĨNH VỰC CHUYÊN MÔN' : 'STEP 3/6 • EXPERTISE DOMAINS'}
                          </span>
                          <span id="onboarding-domain-hint" className={styles.domainHint}>
                            <Info size={15} aria-hidden="true" />{lang === 'VN' ? 'Chọn ít nhất 1 lĩnh vực' : 'Select at least 1 domain'}
                          </span>
                        </div>
                        <h2 id="onboarding-domain-title">
                          {lang === 'VN' ? 'Bạn làm việc trong lĩnh vực nào?' : 'What domains do you work in?'}
                        </h2>
                        <p>
                          {lang === 'VN' ? 'Chọn những lĩnh vực bạn hoạt động nhiều nhất. Bạn có thể chọn nhiều lĩnh vực.' : 'Select the areas you’re most active in. You can choose multiple domains.'}
                        </p>
                      </div>

                      <div className={styles.domains} role="group" aria-labelledby="onboarding-domain-title" aria-describedby="onboarding-domain-hint">
                        {domains.map((item) => {
                          const isSelected = selectedDomains.includes(item.id);
                          const IconComponent = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => toggleDomain(item.id)}
                              aria-pressed={isSelected}
                              className={styles.domainCard}
                            >
                              <span className={styles.domainIcon}><IconComponent size={30} strokeWidth={1.8} aria-hidden="true" /></span>
                              <strong>{item.name}</strong>
                              <span className={styles.domainDescription}>{item.sub}</span>
                              <span className={styles.selection} aria-hidden="true">{isSelected && <Check size={17} />}</span>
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
                      className={styles.goalStep}
                    >
                      <div className={`${styles.intro} ${styles.goalIntro}`}>
                        <span>
                          {lang === 'VN' ? 'BƯỚC 4/6 • MỤC TIÊU TRỌNG TÂM' : 'STEP 4/6 • PRIMARY OBJECTIVE'}
                        </span>
                        <h2 id="onboarding-goal-title">
                          {lang === 'VN' ? 'Điều gì quan trọng nhất với bạn trên Prova?' : 'What matters most to you on Prova?'}
                        </h2>
                        <p>
                          {lang === 'VN' ? 'Chọn giá trị cốt lõi bạn muốn ưu tiên trong bảng điều khiển và quy trình làm việc.' : 'Choose the core value you want us to prioritize in your dashboard and workflows.'}
                        </p>
                      </div>

                      <div className={styles.goals} role="group" aria-labelledby="onboarding-goal-title">
                        {goals.map((item) => {
                          const isSelected = primaryGoal === item.id;
                          const IconComponent = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setPrimaryGoal(item.id)}
                              aria-pressed={isSelected}
                              className={styles.goalCard}
                            >
                              <span className={styles.goalIcon}><IconComponent size={58} strokeWidth={2} aria-hidden="true" />{item.id === 'smart_escrow' && <Lock className={styles.goalLock} size={28} aria-hidden="true" />}</span>
                              <span className={styles.goalCopy}>
                                <span className={styles.goalTag}>{item.tag}</span>
                                <strong>{item.title}</strong>
                                <span className={styles.goalDescription}>{item.desc}</span>
                              </span>
                              <span className={styles.selection} aria-hidden="true">{isSelected && <Check size={22} />}</span>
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
                      className={styles.summaryContent}
                    >
                      <OnboardingSummary lang={lang} name={currentUser?.fullName} rows={summaryRows} onEdit={setCurrentStep} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Shared controls for moving between steps and completing setup. */}
              <div className={styles.footer}>
                <div>
                  {currentStep > 1 ? (
                    <button
                      type="button"
                      onClick={handleBack}
                      className={styles.backButton}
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
                  {currentStep < totalSteps && <span className="text-xs font-mono font-bold text-slate-400">
                    {currentStep} / {totalSteps}
                  </span>}

                  {currentStep < totalSteps ? (
                    <button
                      type="button"
                      onClick={handleNext}
                      className={styles.continueButton}
                    >
                      <span>{lang === 'VN' ? 'Tiếp tục' : 'Continue'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <>
                    <Sparkles className={styles.completeSparkles} aria-hidden="true" />
                    <button
                      type="button"
                      onClick={handleFinish}
                      className={styles.completeButton}
                    >
                      <span>{lang === 'VN' ? 'Hoàn tất thiết lập' : 'Complete Onboarding'}</span>
                      <ArrowRight size={26} aria-hidden="true" />
                    </button>
                    </>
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
