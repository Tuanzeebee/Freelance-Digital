"use client";

import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LayoutGrid, 
  MapPin, 
  Globe, 
  CheckCircle2, 
  Sparkles,
  ShieldCheck, 
  Plus, 
  Tags, 
  Sliders, 
  User, 
  X,
  UserCheck,
  Award,
  Github,
  Twitter,
  Save,
  Clock,
  Star,
  Image as ImageIcon,
  Wallet,
  ChevronRight,
  ArrowLeft,
  Send,
  Edit3,
  ExternalLink,
  ChevronDown
} from 'lucide-react';
import SkillTagsView from './SkillTagsView';
import TwoFactorAuthView from '../auth/TwoFactorAuthView';
import KycVerificationView from '../auth/KycVerificationView';
import MultiWalletView from '../wallet/MultiWalletView';
import { CoreWalletLogo, MetaMaskLogo, BinanceWalletLogo } from '../shared/WalletLogos';

export interface FreelancerProjectItem {
  id: number | string;
  title: string;
  tags: string[];
  category?: 'completed' | 'nfts' | 'all';
  client: {
    name: string;
    avatar: string;
    verified: boolean;
  };
  date: string;
  value: string;
  valueRaw?: number;
  nftId: string;
  bgGradient: string;
  type: string;
  status?: string;
}

export interface FreelancerProfileData {
  id: string;
  name: string;
  handle: string;
  role: string;
  email?: string;
  location?: string;
  timezone?: string;
  bio: string;
  github?: string;
  twitter?: string;
  telegram?: string;
  portfolioUrl?: string;
  walletAddress?: string;
  avatarUrl?: string;
  color?: string;
  avatarInitials?: string;
  rating?: string;
  reviewsCount?: number;
  hourlyRate?: number;
  completedProjects?: number;
  earnedAvax?: string;
  nftsOwned?: number;
  reputationScore?: number;
  matchScore?: number;
  skills?: string[];
  portfolioProjects?: FreelancerProjectItem[];
}

export interface ProfileViewProps {
  lang: 'VN' | 'EN';
  onBack?: () => void;
  theme: 'light' | 'dark';
  profileData?: Partial<FreelancerProfileData>;
  isClientViewing?: boolean;
  onInvite?: (freelancer: FreelancerProfileData) => void;
  onClose?: () => void;
  initialTab?: ProfileMainTab;
}

export type ProfileMainTab = 'overview' | 'portfolio' | 'edit' | 'wallets' | 'skills' | 'security' | 'kyc';
type EditModalTab = 'basic' | 'wallets' | 'skills' | 'security' | 'kyc';

export default function ProfileView({ 
  lang, 
  onBack, 
  theme, 
  profileData, 
  isClientViewing = false, 
  onInvite,
  onClose,
  initialTab = 'overview'
}: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<ProfileMainTab>(initialTab);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editModalTab, setEditModalTab] = useState<EditModalTab>('basic');
  const [saveSuccessToast, setSaveSuccessToast] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteSentToast, setInviteSentToast] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);

  // Portfolio tab sub-filters
  const [portfolioCategoryTab, setPortfolioCategoryTab] = useState<'all' | 'completed' | 'nfts' | 'ratings'>('all');
  const [portfolioSortBy, setPortfolioSortBy] = useState<'newest' | 'value'>('newest');
  const [selectedOnChainTx, setSelectedOnChainTx] = useState<string | null>(null);

  // Default fallback projects
  const defaultPortfolioProjects: FreelancerProjectItem[] = [
    {
      id: 1,
      title: lang === 'VN' ? "Thiết kế Landing Page AI SaaS" : "AI SaaS Landing Page Design",
      tags: ["Web Design", "UI/UX", "Figma", "Tailwind CSS"],
      category: "completed",
      client: {
        name: "Trần Quang Huy",
        avatar: "https://api.dicebear.com/7.x/adventurer/svg?seed=huy&backgroundColor=b6e3f4",
        verified: true
      },
      date: "20/05/2025",
      value: "1,250 USDC",
      valueRaw: 1250,
      nftId: "#FDAS-2025-00124",
      bgGradient: "from-blue-600 via-indigo-600 to-violet-700",
      type: "Website Landing Page"
    },
    {
      id: 2,
      title: lang === 'VN' ? "Giao diện Ứng dụng DeFi Wallet & Staking" : "DeFi Wallet & Staking Mobile App",
      tags: ["UI/UX", "Mobile", "Fintech", "Design System"],
      category: "completed",
      client: {
        name: "Lê Hoàng Nam",
        avatar: "https://api.dicebear.com/7.x/adventurer/svg?seed=nam&backgroundColor=d1e4ff",
        verified: true
      },
      date: "18/05/2025",
      value: "2,400 USDC",
      valueRaw: 2400,
      nftId: "#FDAS-2025-00105",
      bgGradient: "from-emerald-500 via-teal-600 to-cyan-700",
      type: "Fintech App Design"
    },
    {
      id: 3,
      title: lang === 'VN' ? "Smart Contract Audit & DEX UI" : "Smart Contract Audit & DEX UI",
      tags: ["Blockchain", "Solidity", "Avalanche", "Web3 UI"],
      category: "nfts",
      client: {
        name: "DEnft Studio",
        avatar: "https://api.dicebear.com/7.x/adventurer/svg?seed=studio&backgroundColor=ffd5dc",
        verified: true
      },
      date: "15/05/2025",
      value: "1,800 USDC",
      valueRaw: 1800,
      nftId: "#FDAS-2025-00098",
      bgGradient: "from-amber-500 via-orange-600 to-rose-700",
      type: "DeFi Protocol Interface"
    },
    {
      id: 4,
      title: lang === 'VN' ? "Design System & Figma Component Library" : "Design System & Figma Component Library",
      tags: ["Design System", "Figma", "Tokens", "Atomic Design"],
      category: "completed",
      client: {
        name: "TechVanguard DAO",
        avatar: "https://api.dicebear.com/7.x/adventurer/svg?seed=tech&backgroundColor=c1f4c5",
        verified: true
      },
      date: "02/05/2025",
      value: "1,950 USDC",
      valueRaw: 1950,
      nftId: "#FDAS-2025-00084",
      bgGradient: "from-indigo-600 via-purple-600 to-pink-600",
      type: "Design System Architecture"
    }
  ];

  // A client looks at a real freelancer: show only what the profile has, never the sample persona below.
  const sample = <T,>(v: T): T | undefined => (isClientViewing ? undefined : v);

  // Base profile state combined with profileData prop if provided
  const [profile, setProfile] = useState({
    id: profileData?.id || sample('minhanh') || '',
    name: profileData?.name || sample('Nguyễn Minh Anh') || '',
    handle: profileData?.handle || sample('@minhanh.dev') || '',
    role: profileData?.role || sample('Senior UI/UX Designer & Frontend Specialist') || '',
    email: profileData?.email || sample('minhanh.dev@prova.network'),
    location: profileData?.location || sample(lang === 'VN' ? 'Hà Nội, Việt Nam' : 'Hanoi, Vietnam'),
    timezone: profileData?.timezone || sample('UTC+7 (Asia/Ho_Chi_Minh)'),
    bio: profileData?.bio || sample(lang === 'VN' 
      ? 'UI/UX Designer & Frontend Developer với hơn 5 năm kinh nghiệm thiết kế website SaaS, Web3 và Landing page chuyển đổi cao. Sở trường xây dựng Design System và Prototype Figma chuẩn pixel-perfect.' 
      : 'UI/UX Designer & Frontend Developer with 5+ years experience crafting SaaS web, Web3 and high-converting landing pages. Specialized in Design Systems and pixel-perfect prototypes.') || '',
    github: profileData?.github || sample('minhanh-dev'),
    twitter: profileData?.twitter || sample('minhanh_web3'),
    telegram: profileData?.telegram || sample('@minhanh_avax'),
    portfolioUrl: profileData?.portfolioUrl || sample('https://minhanh.dev'),
    walletAddress: profileData?.walletAddress || sample('0x71C8...38A9'),
    avatarUrl: profileData?.avatarUrl || sample('https://api.dicebear.com/7.x/adventurer/svg?seed=minhanh&backgroundColor=b6e3f4'),
    rating: profileData?.rating || sample('4.9'),
    reviewsCount: profileData?.reviewsCount || sample(128),
    hourlyRate: profileData?.hourlyRate || sample(25),
    completedProjects: profileData?.completedProjects || sample(47),
    earnedAvax: profileData?.earnedAvax || sample('18,450 USDC'),
    nftsOwned: profileData?.nftsOwned || sample(14),
    reputationScore: profileData?.reputationScore || sample(92),
    matchScore: profileData?.matchScore || sample(97),
    color: profileData?.color || sample('from-teal-500 to-emerald-500'),
    avatarInitials: profileData?.avatarInitials || sample('MA')
  });

  const [editForm, setEditForm] = useState({ ...profile });

  // Skill tags state synced across profile and skill tag setup
  const [skills, setSkills] = useState<string[]>(
    profileData?.skills || (isClientViewing ? [] : [
      "UI/UX Design", "Figma", "Web Design", "React", "Next.js", "TypeScript", "Tailwind CSS", "Landing Page", "Design System", "Smart Contracts"
    ])
  );

  const portfolioProjectsList = profileData?.portfolioProjects || (isClientViewing ? [] : defaultPortfolioProjects);

  // Filtered portfolio items
  const filteredPortfolioProjects = portfolioProjectsList.filter(p => {
    if (portfolioCategoryTab === 'all') return true;
    if (portfolioCategoryTab === 'completed') return p.category === 'completed';
    if (portfolioCategoryTab === 'nfts') return p.category === 'nfts' || Boolean(p.nftId);
    return true;
  }).sort((a, b) => {
    if (portfolioSortBy === 'value') {
      return (b.valueRaw || 0) - (a.valueRaw || 0);
    }
    return Number(b.id) - Number(a.id);
  });

  // Detect whether user has modified any fields in the edit form
  const hasProfileChanges = useMemo(() => {
    return JSON.stringify(editForm) !== JSON.stringify(profile);
  }, [editForm, profile]);

  const handleCancelEdit = () => {
    setEditForm({ ...profile });
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setProfile({ ...editForm });
    setIsEditModalOpen(false);
    showToast();
  };

  const handleDirectSave = (e: React.FormEvent) => {
    e.preventDefault();
    setProfile({ ...editForm });
    showToast();
  };

  const showToast = () => {
    setSaveSuccessToast(true);
    setTimeout(() => {
      setSaveSuccessToast(false);
    }, 3000);
  };

  const handleSendInvite = () => {
    setInviteModalOpen(false);
    setInviteSentToast(true);
    if (onInvite) {
      onInvite({
        ...profile,
        skills,
        portfolioProjects: portfolioProjectsList
      });
    }
    setTimeout(() => {
      setInviteSentToast(false);
    }, 3500);
  };

  // Translations
  const t = {
    VN: {
      overviewTab: "Tổng quan hồ sơ",
      editProfileTab: "Chỉnh sửa thông tin",
      walletsTab: "Ví & Web3",
      skillsTab: "Skill Tags & Kỹ năng",
      securityTab: "Bảo mật & 2FA",
      kycTab: "Xác minh danh tính (KYC)",
      
      editProfile: "Chỉnh sửa hồ sơ",
      saveChanges: "Lưu thay đổi",
      cancel: "Hủy",
      rating: "Đánh giá",
      completedProjects: "Dự án hoàn thành",
      earned: "Đã kiếm được",
      nftsOwned: "NFT sở hữu",
      featuredSkills: "Kỹ năng nổi bật & Skill Tags",
      configureSkills: "Quản lý Skill tags",
      addSkillQuick: "+ Thêm skill",
      portfolioOnChain: "Portfolio on-chain",
      reputationScore: "Điểm uy tín Escrow",
      recentActivities: "Hoạt động & Giao dịch gần đây",
      completedProjectItem: "Hoàn thành milestone dự án \"Landing Page Design\"",
      mintNftItem: "Mint NFT chứng nhận Freelancer on-chain",
      receivedReviewItem: "Nhận đánh giá 5 sao từ đối tác DAO",
      ago2Days: "2 ngày trước",
      ago5Days: "5 ngày trước",
      ago1Week: "1 tuần trước",
      viewDetails: "Xem chi tiết →",
      
      // Trust badges
      verifiedBadge: "Đã xác minh KYC Cấp 2",
      twoFactorBadge: "2FA Đang kích hoạt",
      escrowProtectedBadge: "Bảo chứng Escrow 100%",
      reputationLevel: "Top Rated Freelancer",
      walletsConnectedBadge: "4 Ví Web3 đã liên kết",
      
      // Edit form labels
      editName: "Họ và tên",
      editHandle: "Username / Handle",
      editRole: "Vị trí chuyên môn / Role",
      editEmail: "Email hiển thị công khai",
      editLocation: "Địa điểm / Thành phố",
      editTimezone: "Múi giờ làm việc",
      editBio: "Tiểu sử & Giới thiệu",
      editGithub: "Tài khoản GitHub",
      editTwitter: "Tài khoản X (Twitter)",
      editTelegram: "Username Telegram",
      editPortfolio: "Website / Portfolio cá nhân",
      editWallet: "Địa chỉ ví nhận thanh toán (Avalanche)",
      avatarSectionTitle: "Ảnh đại diện & Avatar",
      avatarNote: "Ảnh đại diện công khai hiển thị trên các hợp đồng thông minh và danh mục freelancer.",
      changeAvatar: "Đổi ảnh ngẫu nhiên",
      saveSuccess: "Đã lưu thông tin hồ sơ thành công!",
      quickSetup: "Thiết lập nhanh",
      manageWallets: "Quản lý ví",
      securityCardTitle: "Bảo mật & Trạng thái tài khoản",
      securityCardDesc: "Các lớp bảo vệ tài sản và xác minh danh tính on-chain của bạn."
    },
    EN: {
      overviewTab: "Public Overview",
      editProfileTab: "Edit Profile",
      walletsTab: "Wallets & Multi-Chain",
      skillsTab: "Skill Tags & Expertise",
      securityTab: "Security & 2FA",
      kycTab: "Identity KYC",
      
      editProfile: "Edit Profile",
      saveChanges: "Save Changes",
      cancel: "Cancel",
      rating: "Rating",
      completedProjects: "Completed Projects",
      earned: "Earned",
      nftsOwned: "NFTs Owned",
      featuredSkills: "Featured Skills & Skill Tags",
      configureSkills: "Manage Skill Tags",
      addSkillQuick: "+ Add Skill",
      portfolioOnChain: "On-chain Portfolio",
      reputationScore: "Escrow Reputation Score",
      recentActivities: "Recent Escrow & Chain Activity",
      completedProjectItem: "Completed milestone for \"Landing Page Design\"",
      mintNftItem: "Minted Freelancer certificate NFT on-chain",
      receivedReviewItem: "Received 5-star review from DAO partner",
      ago2Days: "2 days ago",
      ago5Days: "5 days ago",
      ago1Week: "1 week ago",
      viewDetails: "View details →",
      
      // Trust badges
      verifiedBadge: "KYC Level 2 Verified",
      twoFactorBadge: "2FA Active",
      escrowProtectedBadge: "100% Escrow Secured",
      reputationLevel: "Top Rated Freelancer",
      walletsConnectedBadge: "4 Linked Web3 Wallets",
      
      // Edit form labels
      editName: "Full Name",
      editHandle: "Username / Handle",
      editRole: "Professional Title / Role",
      editEmail: "Public Contact Email",
      editLocation: "Location / City",
      editTimezone: "Working Timezone",
      editBio: "Biography / Summary",
      editGithub: "GitHub Username",
      editTwitter: "X (Twitter) Handle",
      editTelegram: "Telegram Username",
      editPortfolio: "Personal Portfolio URL",
      editWallet: "Payout Wallet (Avalanche)",
      avatarSectionTitle: "Avatar & Profile Image",
      avatarNote: "Your public avatar displayed on smart contracts and freelance listings.",
      changeAvatar: "Generate New Avatar",
      saveSuccess: "Profile updated successfully!",
      quickSetup: "Quick Setup",
      manageWallets: "Manage Wallets",
      securityCardTitle: "Security & Verification Status",
      securityCardDesc: "Your on-chain identity credentials and multi-factor protection layers."
    }
  }[lang];

  const randomizeAvatar = () => {
    const seed = Math.random().toString(36).substring(7);
    const newAvatar = `https://api.dicebear.com/7.x/adventurer/svg?seed=${seed}&backgroundColor=b6e3f4`;
    setEditForm(prev => ({ ...prev, avatarUrl: newAvatar }));
  };

  return (
    <div className="w-full min-h-[90dvh] bg-bg-primary text-text-primary flex flex-col font-sans transition-colors duration-300">
      
      {/* Toast notification: Save Profile */}
      <AnimatePresence>
        {saveSuccessToast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-20 right-6 z-50 bg-emerald-600 text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-extrabold"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{t.saveSuccess}</span>
          </motion.div>
        )}

        {/* Toast notification: Invite Sent */}
        {inviteSentToast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-20 right-6 z-50 bg-brand-cobalt text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-extrabold"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
            <span>{lang === 'VN' ? `Đã gửi lời mời hợp tác thành công tới ${profile.name}!` : `Collaboration invite sent to ${profile.name}!`}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="max-w-[1340px] w-full mx-auto px-4 sm:px-6 md:px-8 py-6 flex-1 flex flex-col gap-6">
        
        {/* ================= CLIENT VIEWING HEADER BAR (IF OPENED FROM CLIENT MATCHING) ================= */}
        {isClientViewing && (
          <div className="w-full bg-white dark:bg-[#121824] border border-border-primary rounded-3xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              {(onClose || onBack) && (
                <button
                  onClick={onClose || onBack}
                  className="px-4 py-2 rounded-xl bg-bg-secondary hover:bg-border-primary/30 border border-border-primary text-text-primary text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{lang === 'VN' ? 'Quay lại AI Matching' : 'Back to Matching'}</span>
                </button>
              )}

              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-extrabold">
                <Sparkles className="w-4 h-4 text-emerald-500 animate-pulse" />
                <span>{profile.matchScore}% {lang === 'VN' ? 'Phù hợp với yêu cầu dự án' : 'AI Match Score'}</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 self-end sm:self-auto">
              <button
                onClick={() => setIsFavorite(!isFavorite)}
                className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  isFavorite 
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-500' 
                    : 'bg-bg-secondary border-border-primary text-text-muted hover:text-text-primary'
                }`}
                title={lang === 'VN' ? 'Lưu ứng viên' : 'Bookmark candidate'}
              >
                <Star className={`w-4 h-4 ${isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                <span className="hidden sm:inline">{isFavorite ? (lang === 'VN' ? 'Đã lưu' : 'Saved') : (lang === 'VN' ? 'Lưu ứng viên' : 'Save')}</span>
              </button>

              <button
                onClick={() => setInviteModalOpen(true)}
                className="px-5 py-2.5 rounded-xl bg-brand-cobalt hover:bg-brand-cobalt/90 text-white text-xs font-extrabold shadow-md shadow-brand-cobalt/20 flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{lang === 'VN' ? 'Mời hợp tác ngay' : 'Invite to Project'}</span>
              </button>
            </div>
          </div>
        )}

        {/* ================= GITHUB / STEAM STYLE HERO PROFILE HEADER ================= */}
        <div className="bg-bg-card border border-border-primary rounded-[2.5rem] p-6 sm:p-8 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.02)] relative overflow-hidden flex flex-col gap-6">
          {/* Subtle ambient gradient mesh */}
          <div className="absolute top-0 right-0 w-96 h-48 bg-gradient-to-bl from-brand-cobalt/10 via-purple-500/5 to-transparent rounded-full blur-3xl pointer-events-none" />
          
          <div className="flex flex-col lg:flex-row items-center lg:items-start justify-between gap-6 relative z-10">
            {/* User Identity Column */}
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-left flex-1">
              {/* Avatar with live status ring */}
              <div className="relative group">
                <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl border-4 border-bg-secondary overflow-hidden shadow-lg flex items-center justify-center bg-brand-cobalt/5 transition-transform duration-300 group-hover:scale-105">
                  {profile.avatarUrl ? (
                    <img
                      src={profile.avatarUrl}
                      alt={profile.name}
                      className="w-full h-full object-cover scale-105"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="text-3xl font-extrabold text-brand-cobalt">{profile.avatarInitials}</span>
                  )}
                </div>
                {!isClientViewing && (
                  <div
                    className="absolute -bottom-1 -right-1 px-2 py-0.5 bg-emerald-500 border-2 border-bg-card rounded-full text-[9px] font-extrabold text-white shadow-sm flex items-center gap-1"
                    title="Online & Verified on Avalanche"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                    <span>ON-CHAIN</span>
                  </div>
                )}
              </div>

              {/* Text Info */}
              <div className="flex flex-col gap-2 flex-1 min-w-0">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-text-primary tracking-tight font-heading flex items-center gap-2">
                    <span>{profile.name}</span>
                    <CheckCircle2 className="w-5.5 h-5.5 text-blue-500 fill-blue-500/10 shrink-0" />
                  </h1>

                  {!isClientViewing && (
                    <span className="px-3 py-1 rounded-full bg-brand-cobalt/10 text-brand-cobalt text-[11px] font-extrabold border border-brand-cobalt/20">
                      {t.reputationLevel}
                    </span>
                  )}

                  {isClientViewing && profile.hourlyRate && (
                    <span className="px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold border border-emerald-500/20 font-mono">
                      {profile.hourlyRate} USDC/h
                    </span>
                  )}
                </div>

                {/* Subtitle location / handle / role */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 text-xs text-text-muted font-semibold">
                  <span className="text-text-primary font-bold">{profile.handle}</span>
                  {profile.role && (
                    <>
                      <span className="w-1 h-1 rounded-full bg-text-muted/45 hidden sm:inline-block" />
                      <span className="text-brand-cobalt font-medium">{profile.role}</span>
                    </>
                  )}
                  {profile.location && (
                    <>
                      <span className="w-1 h-1 rounded-full bg-text-muted/45 hidden sm:inline-block" />
                      <span className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-text-muted/70" />
                        {profile.location}
                      </span>
                    </>
                  )}
                </div>

                {profile.bio && (
                  <p className="text-xs sm:text-sm text-text-muted leading-relaxed max-w-[68ch] font-medium mt-1">
                    {profile.bio}
                  </p>
                )}

                {/* Social & Web3 badges row */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-2">
                  {profile.github && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-bg-secondary border border-border-primary text-[11px] font-bold text-text-muted hover:text-text-primary transition-colors">
                      <Github className="w-3.5 h-3.5" />
                      <span>{profile.github}</span>
                    </span>
                  )}
                  {profile.twitter && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-bg-secondary border border-border-primary text-[11px] font-bold text-text-muted hover:text-text-primary transition-colors">
                      <Twitter className="w-3.5 h-3.5" />
                      <span>{profile.twitter}</span>
                    </span>
                  )}
                  {profile.portfolioUrl && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-bg-secondary border border-border-primary text-[11px] font-bold text-text-muted hover:text-text-primary transition-colors">
                      <Globe className="w-3.5 h-3.5" />
                      <span>{profile.portfolioUrl.replace('https://', '')}</span>
                    </span>
                  )}
                  {!isClientViewing && (
                    <button
                      onClick={() => setActiveTab('wallets')}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer"
                      title={lang === 'VN' ? "Xem danh sách ví liên kết" : "View linked wallets"}
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>{profile.walletAddress}</span>
                      <ChevronRight className="w-3 h-3 text-emerald-500/70" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Action Buttons (Steam/GitHub Style) */}
            <div className="flex flex-wrap lg:flex-col items-center gap-2.5 shrink-0 self-center lg:self-start">
              {isClientViewing ? (
                <button
                  onClick={() => setInviteModalOpen(true)}
                  className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-brand-cobalt hover:bg-brand-cobalt/90 text-white font-extrabold text-xs shadow-lg shadow-brand-cobalt/25 cursor-pointer transition-all active:scale-95"
                >
                  <Send className="w-4 h-4" />
                  <span>{lang === 'VN' ? 'Mời vào dự án' : 'Hire / Invite'}</span>
                </button>
              ) : (
                <button
                  onClick={() => setIsEditModalOpen(true)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-brand-cobalt hover:bg-brand-cobalt/90 text-white font-bold text-xs shadow-md shadow-brand-cobalt/20 cursor-pointer transition-all active:scale-95"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{t.editProfile}</span>
                </button>
              )}

              {!isClientViewing && (
                <>
                  <button
                    onClick={() => setActiveTab('portfolio')}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-bg-secondary hover:bg-border-primary/30 border border-border-primary text-text-primary font-bold text-xs shadow-sm cursor-pointer transition-all active:scale-95"
                    title={lang === 'VN' ? "Xem các sản phẩm trong Portfolio" : "View Portfolio projects"}
                  >
                    <Award className="w-3.5 h-3.5 text-amber-500" />
                    <span>{portfolioProjectsList.length} {lang === 'VN' ? 'Dự án on-chain' : 'On-Chain Projects'}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('wallets')}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-bg-secondary hover:bg-border-primary/30 border border-border-primary text-text-primary font-bold text-xs shadow-sm cursor-pointer transition-all active:scale-95"
                    title={t.walletsTab}
                  >
                    <Wallet className="w-3.5 h-3.5 text-brand-cobalt" />
                    <span>{t.walletsConnectedBadge}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('security')}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-bg-secondary hover:bg-border-primary/30 border border-border-primary text-text-primary font-bold text-xs shadow-sm cursor-pointer transition-all active:scale-95"
                    title={t.securityTab}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{t.twoFactorBadge}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ================= GITHUB / STEAM STYLE TAB NAVIGATION ================= */}
        {!isClientViewing && (
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-bg-card border border-border-primary shadow-sm">
          {/* Tab 1: Overview */}
          <button
            onClick={() => setActiveTab('overview')}
            className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>{t.overviewTab}</span>
          </button>

          {/* Tab 2: Portfolio On-Chain (Highlight for User!) */}
          <button
            onClick={() => setActiveTab('portfolio')}
            className={`flex-1 min-w-[130px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'portfolio'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>{t.portfolioOnChain}</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-bg-card/40 text-current border border-current/20">
              {portfolioProjectsList.length}
            </span>
          </button>

          {/* Tab 3: Edit Profile (Only shown when not client viewing) */}
          {!isClientViewing && (
            <button
              onClick={() => setActiveTab('edit')}
              className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'edit'
                  ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                  : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
              }`}
            >
              <User className="w-4 h-4" />
              <span>{t.editProfileTab}</span>
            </button>
          )}

          {/* Tab 4: Wallets */}
          <button
            onClick={() => setActiveTab('wallets')}
            className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'wallets'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>{t.walletsTab}</span>
          </button>

          {/* Tab 5: Skills */}
          <button
            onClick={() => setActiveTab('skills')}
            className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'skills'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <Tags className="w-4 h-4" />
            <span>{t.skillsTab}</span>
          </button>

          {/* Tab 6: Security */}
          <button
            onClick={() => setActiveTab('security')}
            className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'security'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{t.securityTab}</span>
          </button>

          {/* Tab 7: KYC */}
          <button
            onClick={() => setActiveTab('kyc')}
            className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'kyc'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>{t.kycTab}</span>
          </button>
        </div>
        )}

        {/* ================= TAB 1: OVERVIEW (STEAM / GITHUB SHOWCASE) ================= */}
        {activeTab === 'overview' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="flex flex-col gap-6"
          >
            {!isClientViewing && (
            <>
            {/* Quick Security & Trust Status Summary Strip (GitHub / Steam Badges) */}
            <section className="bg-bg-card border border-border-primary rounded-3xl p-5 sm:p-6 shadow-[0_12px_24px_rgba(0,0,0,0.01)] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              
              {/* Linked Wallets Status */}
              <div className="flex items-center gap-4 p-3 rounded-2xl bg-bg-secondary/60 border border-border-primary/50">
                <div className="flex -space-x-2 shrink-0 items-center">
                  <div className="w-8 h-8 rounded-xl bg-bg-card border border-border-primary flex items-center justify-center shadow-xs overflow-hidden z-30">
                    <CoreWalletLogo className="w-5 h-5" />
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-bg-card border border-border-primary flex items-center justify-center shadow-xs overflow-hidden z-20">
                    <MetaMaskLogo className="w-5 h-5" />
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-bg-card border border-border-primary flex items-center justify-center shadow-xs overflow-hidden z-10">
                    <BinanceWalletLogo className="w-5 h-5" />
                  </div>
                </div>
                <div className="flex-1 min-w-0 text-left">
                  <div className="text-xs font-extrabold text-text-primary flex items-center gap-1.5">
                    <span>{lang === 'VN' ? "4 Ví Web3" : "4 Web3 Wallets"}</span>
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  </div>
                  <p className="text-[11px] text-text-muted truncate">Core, MetaMask, Binance, Coinbase</p>
                </div>
                <button
                  onClick={() => setActiveTab('wallets')}
                  className="px-3 py-1.5 rounded-xl bg-bg-card text-brand-cobalt hover:bg-brand-cobalt hover:text-white border border-border-primary text-xs font-bold transition-all cursor-pointer shrink-0"
                >
                  {t.manageWallets}
                </button>
              </div>

              {/* 2FA Status */}
              <div className="flex items-center gap-4 p-3 rounded-2xl bg-bg-secondary/60 border border-border-primary/50">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0 text-left">
                  <div className="text-xs font-extrabold text-text-primary flex items-center gap-1.5">
                    <span>{t.twoFactorBadge}</span>
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  </div>
                  <p className="text-[11px] text-text-muted truncate">Google Authenticator TOTP</p>
                </div>
                <button
                  onClick={() => setActiveTab('security')}
                  className="px-3 py-1.5 rounded-xl bg-bg-card text-brand-cobalt hover:bg-brand-cobalt hover:text-white border border-border-primary text-xs font-bold transition-all cursor-pointer shrink-0"
                >
                  {t.quickSetup}
                </button>
              </div>

              {/* KYC Status */}
              <div className="flex items-center gap-4 p-3 rounded-2xl bg-bg-secondary/60 border border-border-primary/50">
                <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0 text-left">
                  <div className="text-xs font-extrabold text-text-primary flex items-center gap-1.5">
                    <span>{t.verifiedBadge}</span>
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-500" />
                  </div>
                  <p className="text-[11px] text-text-muted truncate">On-Chain Identity Proven</p>
                </div>
                <button
                  onClick={() => setActiveTab('kyc')}
                  className="px-3 py-1.5 rounded-xl bg-bg-card text-brand-cobalt hover:bg-brand-cobalt hover:text-white border border-border-primary text-xs font-bold transition-all cursor-pointer shrink-0"
                >
                  {t.quickSetup}
                </button>
              </div>

              {/* Skills Status */}
              <div className="flex items-center gap-4 p-3 rounded-2xl bg-bg-secondary/60 border border-border-primary/50">
                <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                  <Tags className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0 text-left">
                  <div className="text-xs font-extrabold text-text-primary flex items-center gap-1.5">
                    <span>{skills.length} Skill Tags</span>
                  </div>
                  <p className="text-[11px] text-text-muted truncate">Verified Work Categories</p>
                </div>
                <button
                  onClick={() => setActiveTab('skills')}
                  className="px-3 py-1.5 rounded-xl bg-bg-card text-brand-cobalt hover:bg-brand-cobalt hover:text-white border border-border-primary text-xs font-bold transition-all cursor-pointer shrink-0"
                >
                  {t.quickSetup}
                </button>
              </div>
            </section>

            {/* Stats Cards Grid - Rating, Completed, Earned, NFTs */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-bg-card border border-border-primary rounded-3xl p-5 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex flex-col justify-between group hover:border-brand-cobalt/20 transition-all duration-200 text-left">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-text-muted">
                    {lang === 'VN' ? "Đánh giá uy tín" : "Rating Score"}
                  </span>
                  <div className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-amber-500/10 to-amber-600/5 text-amber-500" />
                </div>
                <div className="text-2xl sm:text-3xl font-bold text-text-primary tracking-tight font-heading font-mono">
                  {profile.rating} ★
                </div>
              </div>

              <div className="bg-bg-card border border-border-primary rounded-3xl p-5 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex flex-col justify-between group hover:border-brand-cobalt/20 transition-all duration-200 text-left">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-text-muted">
                    {lang === 'VN' ? "Dự án hoàn tất" : "Completed Projects"}
                  </span>
                  <div className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-blue-500/10 to-blue-600/5 text-blue-500" />
                </div>
                <div className="text-2xl sm:text-3xl font-bold text-text-primary tracking-tight font-heading font-mono">
                  {profile.completedProjects}
                </div>
              </div>

              <div className="bg-bg-card border border-border-primary rounded-3xl p-5 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex flex-col justify-between group hover:border-brand-cobalt/20 transition-all duration-200 text-left">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-text-muted">
                    {lang === 'VN' ? "Doanh thu Escrow" : "Escrow Earned"}
                  </span>
                  <div className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-purple-500/10 to-purple-600/5 text-purple-500" />
                </div>
                <div className="text-2xl sm:text-3xl font-bold text-text-primary tracking-tight font-heading font-mono">
                  {profile.earnedAvax}
                </div>
              </div>

              <div className="bg-bg-card border border-border-primary rounded-3xl p-5 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex flex-col justify-between group hover:border-brand-cobalt/20 transition-all duration-200 text-left">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-text-muted">
                    {lang === 'VN' ? "NFT chứng chỉ" : "NFT Credentials"}
                  </span>
                  <div className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-emerald-500/10 to-emerald-600/5 text-emerald-500" />
                </div>
                <div className="text-2xl sm:text-3xl font-bold text-text-primary tracking-tight font-heading font-mono">
                  {profile.nftsOwned}
                </div>
              </div>
            </section>
            </>
            )}

            {/* Featured Skills Grid */}
            {(!isClientViewing || skills.length > 0) && (
            <section className="bg-bg-card border border-border-primary rounded-3xl p-6 shadow-[0_12px_24px_rgba(0,0,0,0.01)] text-left">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="text-sm font-extrabold text-text-primary uppercase tracking-wider flex items-center gap-2">
                  <Sparkles className="w-4.5 h-4.5 text-brand-cobalt" />
                  <span>{t.featuredSkills}</span>
                </h2>

                {!isClientViewing && (
                  <button
                    onClick={() => setActiveTab('skills')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-brand-cobalt hover:bg-brand-cobalt/10 border border-brand-cobalt/20 transition-colors cursor-pointer"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>{t.configureSkills}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                {skills.map((skill, i) => (
                  <span 
                    key={i}
                    className="px-4 py-2 rounded-xl bg-bg-secondary border border-border-primary text-text-primary text-xs font-bold transition-all duration-200 hover:border-brand-cobalt/30 select-none cursor-default"
                  >
                    {skill}
                  </span>
                ))}

                {/* Quick Add / Manage Button Chip */}
                {!isClientViewing && (
                  <button
                    onClick={() => setActiveTab('skills')}
                    className="px-3.5 py-2 rounded-xl border border-dashed border-border-primary hover:border-brand-cobalt text-brand-cobalt text-xs font-bold transition-all duration-200 hover:bg-brand-cobalt/5 cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.addSkillQuick}</span>
                  </button>
                )}
              </div>
            </section>
            )}

            {/* Featured Portfolio Preview Banner & On-Chain Reputation Box */}
            {!isClientViewing && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-left">
              
              {/* Portfolio on-chain card with sparkline chart */}
              <div className="bg-bg-card border border-border-primary rounded-3xl p-6 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-extrabold text-text-primary uppercase tracking-wider flex items-center gap-2">
                      <Award className="w-4 h-4 text-brand-cobalt" />
                      <span>{t.portfolioOnChain}</span>
                    </h3>
                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      AVAX ESCROW SECURED
                    </span>
                  </div>

                  <div className="my-4">
                    <div className="text-xs font-bold text-text-muted mb-1">{t.reputationScore}</div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-4xl font-bold text-brand-cobalt tracking-tighter font-mono">{profile.reputationScore}</span>
                      <span className="text-base font-bold text-text-muted">/100</span>
                    </div>
                  </div>

                  {/* SVG Sparkline chart */}
                  <div className="w-full h-24 mt-4 relative overflow-hidden rounded-2xl bg-bg-secondary/40 border border-border-primary/50 flex items-end px-1.5">
                    <svg className="w-full h-full" viewBox="0 0 300 80" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="profileSparkline" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0052FF" stopOpacity="0.25" />
                          <stop offset="100%" stopColor="#0052FF" stopOpacity="0.0" />
                        </linearGradient>
                      </defs>
                      <path 
                        d="M0,60 Q40,50 80,55 T160,35 T220,40 T300,15 L300,80 L0,80 Z" 
                        fill="url(#profileSparkline)" 
                      />
                      <path 
                        d="M0,60 Q40,50 80,55 T160,35 T220,40 T300,15" 
                        fill="none" 
                        stroke="#0052FF" 
                        strokeWidth="3" 
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-border-primary/40 flex items-center justify-between text-xs font-semibold text-text-muted">
                  <span>Smart Contract V2 Verified</span>
                  <button
                    onClick={() => setActiveTab('portfolio')}
                    className="text-brand-cobalt font-bold hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>{lang === 'VN' ? 'Xem toàn bộ Portfolio' : 'View Full Portfolio'} ({portfolioProjectsList.length}) →</span>
                  </button>
                </div>
              </div>

              {/* Recent Activities List */}
              <div className="bg-bg-card border border-border-primary rounded-3xl p-6 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-extrabold text-text-primary uppercase tracking-wider">
                      {t.recentActivities}
                    </h3>
                    <Clock className="w-4 h-4 text-text-muted" />
                  </div>

                  <div className="space-y-4 my-2">
                    {/* Activity Item 1 */}
                    <div className="flex items-start gap-3.5 p-2 rounded-2xl hover:bg-bg-secondary/40 transition-colors">
                      <div className="w-9 h-9 rounded-xl bg-blue-500/10 flex items-center justify-center shrink-0 border border-blue-500/15">
                        <Award className="w-4.5 h-4.5 text-blue-600 dark:text-blue-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-text-primary leading-snug truncate">
                          {t.completedProjectItem}
                        </p>
                        <span className="text-[10.5px] font-medium text-text-muted mt-0.5 block">
                          {t.ago2Days}
                        </span>
                      </div>
                    </div>

                    {/* Activity Item 2 */}
                    <div className="flex items-start gap-3.5 p-2 rounded-2xl hover:bg-bg-secondary/40 transition-colors">
                      <div className="w-9 h-9 rounded-xl bg-purple-500/10 flex items-center justify-center shrink-0 border border-purple-500/15">
                        <ImageIcon className="w-4.5 h-4.5 text-purple-600 dark:text-purple-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-text-primary leading-snug truncate">
                          {t.mintNftItem}
                        </p>
                        <span className="text-[10.5px] font-medium text-text-muted mt-0.5 block">
                          {t.ago5Days}
                        </span>
                      </div>
                    </div>

                    {/* Activity Item 3 */}
                    <div className="flex items-start gap-3.5 p-2 rounded-2xl hover:bg-bg-secondary/40 transition-colors">
                      <div className="w-9 h-9 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0 border border-amber-500/15">
                        <Star className="w-4.5 h-4.5 text-amber-600 dark:text-amber-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-text-primary leading-snug truncate">
                          {t.receivedReviewItem}
                        </p>
                        <span className="text-[10.5px] font-medium text-text-muted mt-0.5 block">
                          {t.ago1Week}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-border-primary/40 flex justify-end">
                  <button 
                    onClick={() => setActiveTab('portfolio')}
                    className="text-xs font-bold text-brand-cobalt hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <span>{t.viewDetails}</span>
                  </button>
                </div>
              </div>

            </div>
            )}
          </motion.div>
        )}

        {/* ================= TAB 2: PORTFOLIO ON-CHAIN (FULL SHOWCASE) ================= */}
        {activeTab === 'portfolio' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="flex flex-col gap-6 text-left"
          >
            {/* Header & stats */}
            <div className="bg-bg-card border border-border-primary rounded-3xl p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-text-primary tracking-tight font-heading">
                    {lang === 'VN' ? 'Portfolio on-chain & Chứng nhận NFT' : 'On-Chain Portfolio & NFT Certifications'}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-extrabold border border-emerald-500/20">
                    {portfolioProjectsList.length} {lang === 'VN' ? 'Dự án' : 'Projects'}
                  </span>
                </div>
                <p className="text-xs text-text-muted mt-1 leading-relaxed max-w-3xl">
                  {lang === 'VN' 
                    ? 'Tất cả các sản phẩm và dự án dưới đây đã được hoàn thành qua hợp đồng ký quỹ Escrow và chứng nhận on-chain trên mạng Avalanche.' 
                    : 'All deliverables and projects below have been securely verified via smart contracts and on-chain escrow on Avalanche.'}
                </p>
              </div>

              {isClientViewing && (
                <button
                  onClick={() => setInviteModalOpen(true)}
                  className="px-6 py-3 rounded-2xl bg-brand-cobalt hover:bg-brand-cobalt/90 text-white text-xs font-extrabold shadow-md shadow-brand-cobalt/20 flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>{lang === 'VN' ? 'Mời hợp tác với chuyên gia này' : 'Hire / Invite Specialist'}</span>
                </button>
              )}
            </div>

            {/* Filter and sorting controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border-primary/60 pb-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
                <button
                  onClick={() => setPortfolioCategoryTab('all')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold tracking-tight whitespace-nowrap cursor-pointer transition-all ${
                    portfolioCategoryTab === 'all'
                      ? 'bg-brand-cobalt text-white shadow-sm shadow-brand-cobalt/10'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
                  }`}
                >
                  {lang === 'VN' ? 'Tất cả dự án' : 'All Projects'} ({portfolioProjectsList.length})
                </button>
                <button
                  onClick={() => setPortfolioCategoryTab('completed')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold tracking-tight whitespace-nowrap cursor-pointer transition-all ${
                    portfolioCategoryTab === 'completed'
                      ? 'bg-brand-cobalt text-white shadow-sm shadow-brand-cobalt/10'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
                  }`}
                >
                  {lang === 'VN' ? 'Dự án đã hoàn thành' : 'Completed Projects'}
                </button>
                <button
                  onClick={() => setPortfolioCategoryTab('nfts')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold tracking-tight whitespace-nowrap cursor-pointer transition-all ${
                    portfolioCategoryTab === 'nfts'
                      ? 'bg-brand-cobalt text-white shadow-sm shadow-brand-cobalt/10'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
                  }`}
                >
                  {lang === 'VN' ? 'NFT đã sở hữu' : 'Owned NFTs'}
                </button>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <div className="relative">
                  <select
                    value={portfolioSortBy}
                    onChange={(e) => setPortfolioSortBy(e.target.value as 'newest' | 'value')}
                    className="appearance-none pl-3.5 pr-8 py-2 rounded-xl border border-border-primary bg-bg-card text-xs font-extrabold text-text-primary outline-none cursor-pointer focus:border-brand-cobalt/35"
                  >
                    <option value="newest">{lang === 'VN' ? 'Mới nhất' : 'Newest'}</option>
                    <option value="value">{lang === 'VN' ? 'Giá trị cao nhất' : 'Highest Value'}</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Projects Grid List */}
            <div className="space-y-4">
              {filteredPortfolioProjects.map((p) => (
                <div 
                  key={p.id}
                  className="group bg-bg-card border border-border-primary rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-5 hover:border-brand-cobalt/30 transition-all duration-300 shadow-xs text-left"
                >
                  {/* Visual Thumbnail + Title/Tags Area */}
                  <div className="flex items-center gap-4 min-w-0 flex-1">
                    <div className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr ${p.bgGradient} flex items-center justify-center shrink-0 shadow-inner relative overflow-hidden`}>
                      <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:8px_8px]" />
                      <Award className="w-7 h-7 text-white relative z-10" />
                      <div className="absolute bottom-1 right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-bg-card" />
                    </div>

                    <div className="min-w-0 text-left">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm sm:text-base font-extrabold text-text-primary group-hover:text-brand-cobalt transition-colors">
                          {p.title}
                        </h3>
                      </div>
                      <p className="text-[11px] font-bold text-text-muted mt-0.5">{p.type}</p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {p.tags.map(tag => (
                          <span key={tag} className="px-2.5 py-0.5 rounded-md bg-bg-secondary text-text-muted text-[10px] font-bold border border-border-primary/50">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Client Column */}
                  <div className="flex items-center gap-3 border-t md:border-t-0 md:border-l border-border-primary/60 pt-3 md:pt-0 md:pl-5 shrink-0">
                    <div className="w-9 h-9 rounded-xl overflow-hidden bg-bg-secondary border border-border-primary shrink-0">
                      <img src={p.client.avatar} alt={p.client.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    </div>
                    <div className="text-left">
                      <p className="text-xs font-bold text-text-primary flex items-center gap-1">
                        <span>{p.client.name}</span>
                        {p.client.verified && <CheckCircle2 className="w-3.5 h-3.5 text-blue-500" />}
                      </p>
                      <p className="text-[10px] text-text-muted">{lang === 'VN' ? 'Khách hàng hoàn tất' : 'Verified Client'}</p>
                    </div>
                  </div>

                  {/* Date & Value Column */}
                  <div className="flex md:flex-col items-center md:items-end justify-between md:justify-center shrink-0 border-t md:border-t-0 md:border-l border-border-primary/60 pt-3 md:pt-0 md:pl-5">
                    <div className="text-left md:text-right">
                      <span className="text-sm sm:text-base font-bold text-text-primary font-mono">{p.value}</span>
                      <p className="text-[10px] font-medium text-text-muted mt-0.5 flex items-center md:justify-end gap-1">
                        <Clock className="w-3 h-3 text-text-muted" />
                        <span>{p.date}</span>
                      </p>
                    </div>
                    <div className="mt-1">
                      <span className="px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-600 dark:text-purple-400 text-[10px] font-mono font-bold border border-purple-500/20">
                        {p.nftId}
                      </span>
                    </div>
                  </div>

                  {/* Blockchain Explorer & Action */}
                  <div className="flex items-center gap-2 border-t md:border-t-0 md:border-l border-border-primary/60 pt-3 md:pt-0 md:pl-5 shrink-0">
                    <button
                      onClick={() => setSelectedOnChainTx(p.nftId)}
                      className="px-3.5 py-2 rounded-xl bg-bg-secondary hover:bg-border-primary/30 border border-border-primary text-text-primary text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                      title={lang === 'VN' ? 'Xem trên blockchain explorer' : 'View on chain'}
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-brand-cobalt" />
                      <span className="text-[11px]">{lang === 'VN' ? 'On-Chain' : 'Verify'}</span>
                    </button>

                    {isClientViewing && (
                      <button
                        onClick={() => setInviteModalOpen(true)}
                        className="px-3.5 py-2 rounded-xl bg-brand-cobalt text-white text-xs font-bold hover:bg-brand-cobalt/90 transition-all cursor-pointer shadow-xs active:scale-95"
                      >
                        {lang === 'VN' ? 'Mời dự án' : 'Invite'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {/* ================= TAB 2: EDIT PROFILE (GITHUB SETTINGS STYLE) ================= */}
        {activeTab === 'edit' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="w-full bg-bg-card border border-border-primary rounded-3xl p-6 sm:p-8 shadow-sm text-left"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-6 border-b border-border-primary/60">
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold text-text-primary font-heading">
                  {t.editProfileTab}
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  {lang === 'VN' 
                    ? 'Thông tin công khai này sẽ xuất hiện trên hồ sơ freelancer, danh mục Web3 và hợp đồng ký quỹ.' 
                    : 'This public profile information is visible across your freelancer portfolio and smart contracts.'}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={!hasProfileChanges}
                  className={`px-5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                    hasProfileChanges
                      ? 'bg-bg-secondary text-text-primary hover:bg-border-primary/30 border-border-primary cursor-pointer'
                      : 'bg-bg-secondary/40 text-text-muted/60 border-border-primary/40 cursor-not-allowed opacity-50'
                  }`}
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleDirectSave}
                  disabled={!hasProfileChanges}
                  className={`px-6 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                    hasProfileChanges
                      ? 'bg-brand-cobalt text-white hover:bg-brand-cobalt/90 cursor-pointer shadow-md shadow-brand-cobalt/20 active:scale-95'
                      : 'bg-bg-secondary/70 text-text-muted border border-border-primary/60 cursor-not-allowed opacity-50'
                  }`}
                >
                  <Save className="w-4 h-4" />
                  <span>{t.saveChanges}</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleDirectSave} className="space-y-6">
              {/* Avatar Changer Section */}
              <div className="p-4 rounded-2xl bg-bg-secondary/50 border border-border-primary flex flex-col sm:flex-row items-center gap-5">
                <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-border-primary bg-bg-secondary shrink-0 shadow-sm">
                  <img src={editForm.avatarUrl} alt="Avatar Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </div>
                <div className="flex-1 text-center sm:text-left">
                  <h4 className="text-xs font-bold text-text-primary">{t.avatarSectionTitle}</h4>
                  <p className="text-[11px] text-text-muted mt-0.5 leading-relaxed">{t.avatarNote}</p>
                </div>
                <button
                  type="button"
                  onClick={randomizeAvatar}
                  className="px-4 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-xs font-bold text-text-primary border border-border-primary cursor-pointer transition-colors shrink-0"
                >
                  {t.changeAvatar}
                </button>
              </div>

              {/* Basic Details Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <div>
                  <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editName}</label>
                  <input 
                    type="text" 
                    value={editForm.name} 
                    onChange={e => setEditForm({...editForm, name: e.target.value})}
                    className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editHandle}</label>
                  <input 
                    type="text" 
                    value={editForm.handle} 
                    onChange={e => setEditForm({...editForm, handle: e.target.value})}
                    className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editRole}</label>
                  <input 
                    type="text" 
                    value={editForm.role} 
                    onChange={e => setEditForm({...editForm, role: e.target.value})}
                    className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editEmail}</label>
                  <input 
                    type="email" 
                    value={editForm.email} 
                    onChange={e => setEditForm({...editForm, email: e.target.value})}
                    className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editLocation}</label>
                  <input 
                    type="text" 
                    value={editForm.location} 
                    onChange={e => setEditForm({...editForm, location: e.target.value})}
                    className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editTimezone}</label>
                  <input 
                    type="text" 
                    value={editForm.timezone} 
                    onChange={e => setEditForm({...editForm, timezone: e.target.value})}
                    className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editBio}</label>
                <textarea 
                  value={editForm.bio} 
                  onChange={e => setEditForm({...editForm, bio: e.target.value})}
                  className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50 h-28 resize-none leading-relaxed"
                  required
                />
              </div>

              {/* Social & Web3 Links */}
              <div className="pt-4 border-t border-border-primary/60">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-primary mb-4">
                  {lang === 'VN' ? 'Liên kết mạng xã hội & Ví Web3' : 'Social Profiles & Web3 Wallets'}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                      <Github className="w-3.5 h-3.5" /> {t.editGithub}
                    </label>
                    <input 
                      type="text" 
                      value={editForm.github} 
                      onChange={e => setEditForm({...editForm, github: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                      <Twitter className="w-3.5 h-3.5" /> {t.editTwitter}
                    </label>
                    <input 
                      type="text" 
                      value={editForm.twitter} 
                      onChange={e => setEditForm({...editForm, twitter: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5" /> {t.editPortfolio}
                    </label>
                    <input 
                      type="text" 
                      value={editForm.portfolioUrl} 
                      onChange={e => setEditForm({...editForm, portfolioUrl: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5" /> {t.editWallet}
                    </label>
                    <input 
                      type="text" 
                      value={editForm.walletAddress} 
                      onChange={e => setEditForm({...editForm, walletAddress: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    />
                  </div>
                </div>
              </div>
            </form>
          </motion.div>
        )}

        {/* ================= TAB 3: WALLETS & MULTI-CHAIN (EMBEDDED VIEW) ================= */}
        {activeTab === 'wallets' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <MultiWalletView 
              lang={lang} 
              theme={theme}
              isEmbedded={false}
            />
          </motion.div>
        )}

        {/* ================= TAB 4: SKILL TAGS (EMBEDDED VIEW) ================= */}
        {activeTab === 'skills' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <SkillTagsView 
              lang={lang} 
              theme={theme}
              isEmbedded={false}
              onSkillsUpdate={(updatedSkills) => {
                setSkills(updatedSkills);
              }}
            />
          </motion.div>
        )}

        {/* ================= TAB 5: 2FA SECURITY (EMBEDDED VIEW) ================= */}
        {activeTab === 'security' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <TwoFactorAuthView 
              lang={lang} 
              theme={theme}
              isEmbedded={false}
            />
          </motion.div>
        )}

        {/* ================= TAB 6: KYC VERIFICATION (EMBEDDED VIEW) ================= */}
        {activeTab === 'kyc' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <KycVerificationView 
              lang={lang} 
              theme={theme}
              isEmbedded={false}
            />
          </motion.div>
        )}

      </div>

      {/* ================= EDIT PROFILE MODAL (QUICK POPUP ACCESS) ================= */}
      <AnimatePresence>
        {isEditModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 overflow-y-auto">
            {/* Overlay */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#0A2540]/60 backdrop-blur-md"
              onClick={() => setIsEditModalOpen(false)}
            />

            {/* Modal Container */}
            <motion.div 
              initial={{ opacity: 0, scale: 0.96, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 15 }}
              className={`bg-bg-card border border-border-primary rounded-[2rem] p-5 sm:p-7 w-full ${
                editModalTab === 'skills' || editModalTab === 'kyc' || editModalTab === 'security' || editModalTab === 'wallets' ? 'max-w-4xl' : 'max-w-xl'
              } relative z-10 shadow-2xl transition-all duration-300 my-auto text-left max-h-[90vh] overflow-y-auto`}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-4 mb-5 border-b border-border-primary/60">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center">
                    {editModalTab === 'basic' && <User className="w-5 h-5" />}
                    {editModalTab === 'wallets' && <Wallet className="w-5 h-5" />}
                    {editModalTab === 'skills' && <Tags className="w-5 h-5" />}
                    {editModalTab === 'security' && <ShieldCheck className="w-5 h-5" />}
                    {editModalTab === 'kyc' && <UserCheck className="w-5 h-5" />}
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold text-text-primary font-heading">
                      {t.editProfile}
                    </h3>
                    <p className="text-xs text-text-muted">
                      {lang === 'VN' 
                        ? 'Cập nhật thông tin cá nhân, liên kết ví Web3, kỹ năng, bảo mật 2FA và KYC' 
                        : 'Manage personal details, linked wallets, skill tags, 2FA security, and identity KYC'}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setIsEditModalOpen(false)}
                  className="w-8 h-8 rounded-xl bg-bg-secondary hover:bg-border-primary/30 flex items-center justify-center text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Tab Navigation Buttons inside Modal */}
              <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-bg-secondary border border-border-primary/50 mb-6">
                <button
                  type="button"
                  onClick={() => setEditModalTab('basic')}
                  className={`flex-1 min-w-[85px] py-2 px-2.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    editModalTab === 'basic'
                      ? 'bg-brand-cobalt text-white shadow-sm'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-card/60'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{lang === 'VN' ? 'Cơ bản' : 'Basic'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditModalTab('wallets')}
                  className={`flex-1 min-w-[85px] py-2 px-2.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    editModalTab === 'wallets'
                      ? 'bg-brand-cobalt text-white shadow-sm'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-card/60'
                  }`}
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>{lang === 'VN' ? 'Ví Web3' : 'Wallets'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditModalTab('skills')}
                  className={`flex-1 min-w-[85px] py-2 px-2.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    editModalTab === 'skills'
                      ? 'bg-brand-cobalt text-white shadow-sm'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-card/60'
                  }`}
                >
                  <Tags className="w-3.5 h-3.5" />
                  <span>Skill Tags</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditModalTab('security')}
                  className={`flex-1 min-w-[85px] py-2 px-2.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    editModalTab === 'security'
                      ? 'bg-brand-cobalt text-white shadow-sm'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-card/60'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>2FA</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditModalTab('kyc')}
                  className={`flex-1 min-w-[85px] py-2 px-2.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    editModalTab === 'kyc'
                      ? 'bg-brand-cobalt text-white shadow-sm'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-card/60'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>KYC</span>
                </button>
              </div>

              {/* MODAL TAB 1: BASIC INFORMATION */}
              {editModalTab === 'basic' && (
                <form onSubmit={handleEditSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editName}</label>
                      <input 
                        type="text" 
                        value={editForm.name} 
                        onChange={e => setEditForm({...editForm, name: e.target.value})}
                        className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editHandle}</label>
                      <input 
                        type="text" 
                        value={editForm.handle} 
                        onChange={e => setEditForm({...editForm, handle: e.target.value})}
                        className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editRole}</label>
                      <input 
                        type="text" 
                        value={editForm.role} 
                        onChange={e => setEditForm({...editForm, role: e.target.value})}
                        className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editLocation}</label>
                      <input 
                        type="text" 
                        value={editForm.location} 
                        onChange={e => setEditForm({...editForm, location: e.target.value})}
                        className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editBio}</label>
                    <textarea 
                      value={editForm.bio} 
                      onChange={e => setEditForm({...editForm, bio: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50 h-24 resize-none leading-relaxed"
                      required
                    />
                  </div>

                  <div className="flex gap-3 justify-end pt-4 border-t border-border-primary/50">
                    <button 
                      type="button" 
                      onClick={() => setIsEditModalOpen(false)}
                      className="px-5 py-2.5 rounded-xl bg-bg-secondary text-xs font-bold text-text-primary hover:bg-border-primary/20 cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                    <button 
                      type="submit" 
                      className="px-6 py-2.5 rounded-xl bg-brand-cobalt text-xs font-bold text-white hover:bg-brand-cobalt/90 cursor-pointer shadow-md shadow-brand-cobalt/10"
                    >
                      {t.saveChanges}
                    </button>
                  </div>
                </form>
              )}

              {/* MODAL TAB 2: MULTI-WALLET */}
              {editModalTab === 'wallets' && (
                <div className="space-y-4">
                  <MultiWalletView 
                    lang={lang} 
                    theme={theme}
                    isEmbedded={true}
                  />
                </div>
              )}

              {/* MODAL TAB 3: SKILL TAGS */}
              {editModalTab === 'skills' && (
                <div className="space-y-4">
                  <SkillTagsView 
                    lang={lang} 
                    theme={theme}
                    isEmbedded={true}
                    onSkillsUpdate={(updatedSkills) => {
                      setSkills(updatedSkills);
                    }}
                    onClose={() => {
                      setIsEditModalOpen(false);
                    }}
                  />
                </div>
              )}

              {/* MODAL TAB 4: 2FA SECURITY */}
              {editModalTab === 'security' && (
                <div className="space-y-4">
                  <TwoFactorAuthView 
                    lang={lang} 
                    theme={theme}
                    isEmbedded={true}
                  />
                </div>
              )}

              {/* MODAL TAB 5: KYC VERIFICATION */}
              {editModalTab === 'kyc' && (
                <div className="space-y-4">
                  <KycVerificationView 
                    lang={lang} 
                    theme={theme}
                    isEmbedded={true}
                  />
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ================= CLIENT INVITATION MODAL ================= */}
      <AnimatePresence>
        {inviteModalOpen && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-bg-card border border-border-primary rounded-[2.5rem] p-6 sm:p-8 max-w-lg w-full shadow-2xl relative"
            >
              <button
                onClick={() => setInviteModalOpen(false)}
                className="absolute top-6 right-6 p-2 rounded-full bg-bg-secondary text-text-muted hover:text-text-primary transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3.5 mb-6">
                <div className="w-12 h-12 rounded-2xl overflow-hidden border border-border-primary shrink-0">
                  <img src={profile.avatarUrl} alt={profile.name} className="w-full h-full object-cover" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-text-primary">
                    {lang === 'VN' ? `Mời hợp tác: ${profile.name}` : `Invite ${profile.name}`}
                  </h3>
                  <p className="text-xs font-semibold text-text-muted">{profile.role}</p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-text-muted mb-1.5">
                    {lang === 'VN' ? "Dự án đề xuất" : "Select Job / Project"}
                  </label>
                  <input
                    type="text"
                    defaultValue={lang === 'VN' ? "Thiết kế Website & DApp Landing Page" : "Web & DApp Landing Page Design"}
                    className="w-full px-4 py-3 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-text-muted mb-1.5">
                      {lang === 'VN' ? "Ngân sách Escrow" : "Escrow Budget"}
                    </label>
                    <input
                      type="text"
                      defaultValue="1,200 USDC"
                      className="w-full px-4 py-3 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-text-muted mb-1.5">
                      {lang === 'VN' ? "Hạn bàn giao" : "Deadline"}
                    </label>
                    <input
                      type="text"
                      defaultValue={lang === 'VN' ? "14 ngày" : "14 days"}
                      className="w-full px-4 py-3 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-text-muted mb-1.5">
                    {lang === 'VN' ? "Lời nhắn cho Freelancer" : "Custom Message"}
                  </label>
                  <textarea
                    rows={3}
                    defaultValue={
                      lang === 'VN'
                        ? `Chào ${profile.name}, chúng tôi rất ấn tượng với portfolio và các dự án on-chain của bạn. Chúng tôi muốn mời bạn tham gia thiết kế cho dự án mới của chúng tôi qua hợp đồng thông minh Escrow.`
                        : `Hi ${profile.name}, we reviewed your on-chain portfolio and would like to invite you to collaborate on our upcoming project protected by smart escrow.`
                    }
                    className="w-full px-4 py-3 rounded-xl border border-border-primary bg-bg-secondary text-xs font-medium text-text-primary focus:outline-none focus:border-brand-cobalt/50 resize-none leading-relaxed"
                  />
                </div>

                <div className="p-3.5 rounded-2xl bg-brand-cobalt/5 border border-brand-cobalt/15 flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-brand-cobalt shrink-0" />
                  <p className="text-[11px] text-text-muted font-medium leading-tight">
                    {lang === 'VN'
                      ? "Khoản thanh toán được ký quỹ an toàn bằng Smart Contract trên Avalanche Fuji. Tiền chỉ giải ngân khi bạn phê duyệt sản phẩm."
                      : "Payments are held securely in Avalanche Smart Contracts and released upon milestone approval."}
                  </p>
                </div>
              </div>

              <div className="flex gap-3 justify-end mt-6 pt-4 border-t border-border-primary/50">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-bg-secondary text-xs font-bold text-text-primary hover:bg-border-primary/20 cursor-pointer"
                >
                  {lang === 'VN' ? "Hủy" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={handleSendInvite}
                  className="px-6 py-2.5 rounded-xl bg-brand-cobalt hover:bg-brand-cobalt/90 text-xs font-extrabold text-white cursor-pointer shadow-lg shadow-brand-cobalt/20 transition-all active:scale-95 flex items-center gap-2"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{lang === 'VN' ? "Gửi lời mời ngay" : "Send Invitation"}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ================= ON-CHAIN TX EXPLORER MODAL ================= */}
      <AnimatePresence>
        {selectedOnChainTx && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-bg-card border border-border-primary rounded-[2.5rem] p-6 sm:p-8 max-w-md w-full shadow-2xl relative space-y-4"
            >
              <button
                onClick={() => setSelectedOnChainTx(null)}
                className="absolute top-6 right-6 p-2 rounded-full bg-bg-secondary text-text-muted hover:text-text-primary transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3">
                <div className="p-3 bg-emerald-500/10 text-emerald-500 rounded-2xl">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-text-primary">
                    {lang === 'VN' ? "Chứng nhận On-Chain NFT" : "On-Chain NFT Verification"}
                  </h3>
                  <p className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-bold">{selectedOnChainTx}</p>
                </div>
              </div>

              <div className="p-4 bg-bg-secondary rounded-2xl border border-border-primary space-y-2.5 text-xs font-medium">
                <div className="flex justify-between items-center">
                  <span className="text-text-muted">Network:</span>
                  <span className="font-bold text-text-primary flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-red-500" />
                    Avalanche C-Chain (Fuji)
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-text-muted">Smart Contract:</span>
                  <span className="font-mono text-brand-cobalt font-bold">0xFD89...2A19</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-text-muted">Escrow Protocol:</span>
                  <span className="font-bold text-text-primary">FreeTrust Milestone v2.4</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-text-muted">Status:</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-extrabold">
                    VERIFIED & FINALIZED
                  </span>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={() => setSelectedOnChainTx(null)}
                  className="w-full py-3 rounded-xl bg-brand-cobalt text-xs font-extrabold text-white hover:bg-brand-cobalt/90 transition-all cursor-pointer"
                >
                  {lang === 'VN' ? "Đóng trình duyệt" : "Close"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
