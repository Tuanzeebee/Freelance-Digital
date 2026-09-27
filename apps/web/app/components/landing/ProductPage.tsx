"use client";
 

import React, { useState } from 'react';
import { motion, AnimatePresence, Variants } from 'motion/react';
import { 
  Search, 
  Lock, 
  CheckCircle2, 
  Grid, 
  Briefcase, 
  Check, 
  MapPin, 
  Info, 
  X
} from 'lucide-react';

// Custom Enterprise Logo SVG for Prova
const LogoSVG = ({ className = "w-8 h-8" }: { className?: string }) => (
  <svg 
    xmlns="http://www.w3.org/2000/svg" 
    className={className} 
    viewBox="0 0 256 256"
    fill="none"
  >
    <defs>
      <linearGradient id="logoGradProd" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#0052FF" />
        <stop offset="100%" stopColor="#0035A0" />
      </linearGradient>
    </defs>
    <path 
      d="M128 20 L232 80 L232 176 L128 236 L24 176 L24 80 Z" 
      stroke="url(#logoGradProd)" 
      strokeWidth="16" 
      strokeLinejoin="round" 
      fill="url(#logoGradProd)"
      fillOpacity="0.08"
    />
    <path 
      d="M128 80 L196 112 L196 160 L128 128 L128 80 Z" 
      fill="url(#logoGradProd)" 
    />
    <path 
      d="M60 112 L128 144 L128 192 L60 160 L60 112 Z" 
      fill="url(#logoGradProd)" 
      opacity="0.9"
    />
    <path 
      d="M128 144 L196 176 L128 208 L60 176 Z" 
      fill="url(#logoGradProd)" 
      opacity="0.8"
    />
  </svg>
);

// Custom luxury trust SVGs to foster high transaction trust
const TrustShieldGoldSVG = ({ className = "w-10 h-10" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FBBF24" />
        <stop offset="50%" stopColor="#F59E0B" />
        <stop offset="100%" stopColor="#D97706" />
      </linearGradient>
      <linearGradient id="shieldBg" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#0F172A" />
        <stop offset="100%" stopColor="#1E293B" />
      </linearGradient>
    </defs>
    <path d="M32 4L12 12C12 28 20 48 32 58C44 48 52 28 52 12L32 4Z" fill="url(#shieldBg)" stroke="url(#goldGrad)" strokeWidth="3" strokeLinejoin="round" />
    <path d="M32 8L15 14.8C15 28.5 21.8 45.4 32 54C42.2 45.4 49 28.5 49 14.8L32 8Z" fill="url(#goldGrad)" fillOpacity="0.08" />
    <path d="M22 30L28 36L42 22" stroke="url(#goldGrad)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const CopyrightKeySVG = ({ className = "w-10 h-10" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="blueGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#0052FF" />
        <stop offset="100%" stopColor="#0035A0" />
      </linearGradient>
      <linearGradient id="keyBg" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#1E293B" />
        <stop offset="100%" stopColor="#0F172A" />
      </linearGradient>
    </defs>
    <rect x="8" y="16" width="48" height="32" rx="8" fill="url(#keyBg)" stroke="url(#blueGrad)" strokeWidth="3" />
    <circle cx="24" cy="32" r="8" stroke="url(#blueGrad)" strokeWidth="3" />
    <path d="M32 32H50M42 32V26M46 32V26" stroke="url(#blueGrad)" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

const AuditCertifiedSVG = ({ className = "w-10 h-10" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="emeraldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#10B981" />
        <stop offset="100%" stopColor="#047857" />
      </linearGradient>
    </defs>
    <path d="M12 20C12 11.1634 19.1634 4 28 4H44C48.4183 4 52 7.58172 52 12V52C52 56.4183 48.4183 60 44 60H12V20Z" fill="#0F172A" stroke="url(#emeraldGrad)" strokeWidth="3" />
    <circle cx="32" cy="32" r="12" fill="url(#emeraldGrad)" fillOpacity="0.15" stroke="url(#emeraldGrad)" strokeWidth="2" />
    <path d="M26 31.5L30 35.5L38 27.5" stroke="url(#emeraldGrad)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <line x1="18" y1="14" x2="38" y2="14" stroke="url(#emeraldGrad)" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

// High-trust luxury gold star for ratings backboned by a secure gradient
const TrustStarColorSVG = ({ className = "w-3 h-3" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="premiumGoldStar" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#F59E0B" />
        <stop offset="100%" stopColor="#D97706" />
      </linearGradient>
    </defs>
    <path 
      d="M12 2L14.81 8.27L21.64 8.82L16.45 13.3L18.06 20.02L12 16.31L5.94 20.02L7.55 13.3L2.36 8.82L9.19 8.27L12 2Z" 
      fill="url(#premiumGoldStar)" 
      stroke="#B45309" 
      strokeWidth="1" 
      strokeLinejoin="round" 
    />
  </svg>
);

// Elegant cybernetic sparkle icon for AI Matching Engine & AI Recommended status
const CyberSparkleSVG = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="aiMatchPurple" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#8B5CF6" />
        <stop offset="100%" stopColor="#6366F1" />
      </linearGradient>
    </defs>
    <path d="M12 1.5C12 7.29899 16.701 12 22.5 12C16.701 12 12 16.701 12 22.5C12 16.701 7.29899 12 1.5 12C7.29899 12 12 7.29899 12 1.5Z" fill="url(#aiMatchPurple)" />
    <path d="M12 7C12 9.76142 14.2386 12 17 12C14.2386 12 12 14.2386 12 17C12 14.2386 9.76142 12 7 12C9.76142 12 12 9.76142 12 7Z" fill="#FFF" />
  </svg>
);

// Custom on-chain escrow enabled indicator with beautiful verified shield icon
const OnChainEscrowBadgeSVG = ({ className = "w-4 h-4", label = "On-Chain Escrow Enabled" }: { className?: string; label?: string }) => (
  <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/8 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-extrabold text-[10.5px] uppercase tracking-wide justify-center select-none shadow-sm">
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="#10B981" fillOpacity="0.12" stroke="#10B981" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M9 11L11 13L15 9" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span>{label}</span>
  </div>
);

// Custom smart contract locking badge indicator showing secure lock icon
const SmartContractLockBadgeSVG = ({ className = "w-4 h-4", label = "Smart Contract Lock" }: { className?: string; label?: string }) => (
  <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-500/8 border border-purple-500/20 text-purple-600 dark:text-purple-400 font-extrabold text-[10.5px] uppercase tracking-wide justify-center select-none shadow-sm">
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="secLockGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
      </defs>
      <rect x="5" y="10" width="14" height="11" rx="2" fill="url(#secLockGrad)" fillOpacity="0.1" stroke="url(#secLockGrad)" strokeWidth="2" />
      <path d="M8 10V6.5a4 4 0 118 0V10" stroke="url(#secLockGrad)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="15.5" r="1.5" fill="url(#secLockGrad)" />
    </svg>
    <span>{label}</span>
  </div>
);

// Framer Motion presets
const fadeUp: Variants = {
  hidden: { opacity: 0, y: 15 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: "easeOut" } }
};

interface AssetProduct {
  id: string;
  title: string;
  titleVN: string;
  category: string;
  categoryVN: string;
  priceUSD: number;
  priceAVAX: number;
  rating: number;
  reviewCount: number;
  sellerName: string;
  sellerAvatar: string;
  nftId: string;
  image: string;
  desc: string;
  descVN: string;
  aiRecommended: boolean;
  matchScore: number;
  verified: boolean;
}

interface FreelanceJob {
  id: string;
  title: string;
  titleVN: string;
  buyerName: string;
  buyerType: string;
  buyerTypeVN: string;
  budgetUSD: number;
  budgetCrypto: string;
  duration: string;
  durationVN: string;
  desc: string;
  descVN: string;
  skills: string[];
  escrowProtected?: boolean;
  aiMatchScore: number;
  location: string;
}

interface ProductPageProps {
  lang: 'VN' | 'EN';
  setLang: (lang: 'VN' | 'EN') => void;
  onBack: () => void;
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
}

export default function ProductPage({ lang, onBack }: ProductPageProps) {
  // Page tab: 'asset' (Digital Asset Marketplace) or 'job' (Freelance Job Marketplace)
  const [activeTab, setActiveTab] = useState<'asset' | 'job'>('asset');
  
  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedPriceRange, setSelectedPriceRange] = useState('All');
  const [selectedRating, setSelectedRating] = useState('All');
  
  // Job Filters
  const [selectedSkill, setSelectedSkill] = useState('All');
  const [selectedBudgetRange, setSelectedBudgetRange] = useState('All');
  const [selectedBuyerType, setSelectedBuyerType] = useState('All');
  
  // AI matching boost and query customize
  const [aiRecommendedOnly, setAiRecommendedOnly] = useState(false);
  const [aiCustomSkill, setAiCustomSkill] = useState('');
  const customSkillsList = ['Solidity', 'UI Kits', 'React', 'AVAX'];

  // Modals / Transaction States
  const [selectedEscrowProduct, setSelectedEscrowProduct] = useState<AssetProduct | null>(null);
  const [selectedEscrowJob, setSelectedEscrowJob] = useState<FreelanceJob | null>(null);
  const [paymentStep, setPaymentStep] = useState<1 | 2 | 3 | 4>(1);
  const [isProcessingTx, setIsProcessingTx] = useState(false);
  const [txHash, setTxHash] = useState('');
  const [applyCoverLetter, setApplyCoverLetter] = useState('');
  const [applySuccess, setApplySuccess] = useState(false);

  // Static Assets - 6 Elite digital assets with high fidelity details
  const ALL_ASSETS = [
    {
      id: 'asset-1',
      title: 'Aura UI Kit - Web3 Dashboard & Subgraph Visualizer',
      titleVN: 'Aura UI Kit - Giao diện Dashboard Web3 & Trực quan hóa Subgraph',
      category: 'UI/UX Templates',
      categoryVN: 'Giao diện UI/UX',
      priceUSD: 299,
      priceAVAX: 5.8,
      rating: 4.9,
      reviewCount: 38,
      sellerName: 'Võ Minh Đức',
      sellerAvatar: 'https://picsum.photos/seed/duc/100/100',
      nftId: 'ERC-721 #1034',
      image: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=600&q=80',
      desc: 'Complete React Dashboard UI with real-time Graph integration, clean charts, Tailwind configs, and modular widgets.',
      descVN: 'Bộ giao diện React Dashboard hoàn chỉnh tích hợp truy vấn dữ liệu Graph, Tailwind CSS cấu hình sẵn và thiết kế tối giản tối ưu.',
      aiRecommended: true,
      matchScore: 98,
      verified: true,
    },
    {
      id: 'asset-2',
      title: 'Solidity Multi-Sig Escrow Smart Contract Pattern',
      titleVN: 'Mẫu Smart Contract Ký Quỹ Đa Chữ Ký (Multi-Sig Escrow)',
      category: 'Code & Smart Contracts',
      categoryVN: 'Mã nguồn & Smart Contract',
      priceUSD: 650,
      priceAVAX: 12.5,
      rating: 5.0,
      reviewCount: 24,
      sellerName: 'Lê Hoàng Long',
      sellerAvatar: 'https://picsum.photos/seed/long/100/100',
      nftId: 'ERC-721 #1492',
      image: 'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?auto=format&fit=crop&w=600&q=80',
      desc: 'Audited and optimized Multi-Sig Escrow library for Avalanche. Supports variable milestones, arbitration tokens, and instant fee-splits.',
      descVN: 'Thư viện Escrow đa chữ ký đã được kiểm toán cho Avalanche. Hỗ trợ nhiều giai đoạn bàn giao, định đoạt trọng tài và tự động chia phí.',
      aiRecommended: true,
      matchScore: 95,
      verified: true,
    },
    {
      id: 'asset-3',
      title: 'Cyberpunk Lofi Synth Audio Package (12 Tracks)',
      titleVN: 'Gói Bản Nhạc Điện Tử Cyberpunk Lofi (12 Nhạc Phẩm)',
      category: 'Audio & Music',
      categoryVN: 'Âm thanh & Âm nhạc',
      priceUSD: 89,
      priceAVAX: 1.7,
      rating: 4.8,
      reviewCount: 19,
      sellerName: 'Nguyễn Hải Đăng',
      sellerAvatar: 'https://picsum.photos/seed/dang/100/100',
      nftId: 'ERC-721 #2031',
      image: 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?auto=format&fit=crop&w=600&q=80',
      desc: 'Immersive soundscapes for streaming, UI feedback loops, metaverse background ambient, and high-quality WAV renders.',
      descVN: 'Nhạc nền metaverse sống động dải tần cao cho livestream, hiệu ứng âm thanh UI, tệp WAV chất lượng studio có chứng minh sở hữu độc quyền.',
      aiRecommended: false,
      matchScore: 84,
      verified: true,
    },
    {
      id: 'asset-4',
      title: 'Avalanche Validator Node Client Dashboard Template',
      titleVN: 'Mẫu Giao Diện Quản Lý Nút Validator Mạng lưới Avalanche',
      category: 'UI/UX Templates',
      categoryVN: 'Giao diện UI/UX',
      priceUSD: 180,
      priceAVAX: 3.5,
      rating: 4.7,
      reviewCount: 14,
      sellerName: 'Trần Anh Tú',
      sellerAvatar: 'https://picsum.photos/seed/tu/100/100',
      nftId: 'ERC-721 #4928',
      image: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=600&q=80',
      desc: 'Elegant frontend design representing node uptime, delegators pool representation, accumulated rewards, and pending updates warnings.',
      descVN: 'Thiết kế tối ưu theo dõi hoạt động nút mạng, thị phần ủy quyền staking, phần thưởng tích lũy thời gian thực và cảnh báo rủi ro.',
      aiRecommended: true,
      matchScore: 91,
      verified: true,
    },
    {
      id: 'asset-5',
      title: 'Decentralized Identity (DID) Mobile Wallet UI Pack',
      titleVN: 'Bộ Giao Diện Ví Di Động Định Danh Phi Tập Trung (DID)',
      category: 'UI/UX Templates',
      categoryVN: 'Giao diện UI/UX',
      priceUSD: 420,
      priceAVAX: 8.1,
      rating: 4.9,
      reviewCount: 31,
      sellerName: 'Phạm Thùy Linh',
      sellerAvatar: 'https://picsum.photos/seed/linh/100/100',
      nftId: 'ERC-721 #8372',
      image: 'https://images.unsplash.com/photo-1596558450268-9c2a02b3c380?auto=format&fit=crop&w=600&q=80',
      desc: 'Breathtaking Figma UI Kit and React Native templates tailored for secure verifiable credentials presentation and storage logins.',
      descVN: 'Bộ Kit thiết kế Figma và mã nguồn React Native hoàn chỉnh cho các ứng dụng định danh cá nhân phi tập trung, bảo mật sinh trắc học.',
      aiRecommended: false,
      matchScore: 88,
      verified: true,
    },
    {
      id: 'asset-6',
      title: 'Full-stack Rust / WASM Zero Knowledge Proof Circuit',
      titleVN: 'Hệ Thống Mạch Chứng Minh Không Tiết Lộ Thông Tin ZKP Rust/WASM',
      category: 'Code & Smart Contracts',
      categoryVN: 'Mã nguồn & Smart Contract',
      priceUSD: 1200,
      priceAVAX: 23.0,
      rating: 5.0,
      reviewCount: 11,
      sellerName: 'Bùi Tiến Dũng',
      sellerAvatar: 'https://picsum.photos/seed/dung/100/100',
      nftId: 'ERC-721 #9482',
      image: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=600&q=80',
      desc: 'Advanced privacy-preserving circuits compiles to WASM for browser-adjacent proof generation. Integrates seamlessly with on-chain verifiers.',
      descVN: 'Mạch toán học ZKP bảo mật cao biên dịch qua WebAssembly giúp tạo minh chứng trực tiếp trên trình duyệt mà không lộ dữ liệu thô.',
      aiRecommended: true,
      matchScore: 97,
      verified: true,
    }
  ];

  // Static Jobs - 5 High fidelity jobs with custom attributes
  const ALL_JOBS = [
    {
      id: 'job-1',
      title: 'Smart Contract Auditor for Lending Protocol Launch',
      titleVN: 'Kiểm Toán Smart Contract Cho Giao Thức Cho Vay Web3',
      buyerName: 'Vinci Labs',
      buyerType: 'Startups & SMEs',
      buyerTypeVN: 'Doanh nghiệp Nhỏ & Vừa (SME)',
      budgetUSD: 3500,
      budgetCrypto: '68 AVAX',
      duration: '3 weeks',
      durationVN: '3 tuần',
      desc: 'Looking for an experienced auditor to evaluate our Compound-based rate models, flashloan protection wrappers, and signature validation checks.',
      descVN: 'Tìm kiếm chuyên gia uy tín rà soát cấu trúc lãi suất Compound, lớp phòng vệ chống tấn công Flashloan và các hàm kiểm tra chữ ký.',
      skills: ['Solidity', 'Rust', 'Security Audit', 'AVAX'],
      escrowProtected: true,
      aiMatchScore: 98,
      location: 'Hồ Chí Minh, VN'
    },
    {
      id: 'job-2',
      title: 'Rebranding & Web3 Landings for DeFi Aggregator',
      titleVN: 'Tái Định Vị Thương Hiệu & Thiết Kế Trang Chủ Công Cụ DeFi',
      buyerName: 'TomoChain Studio',
      buyerType: 'Startups & SMEs',
      buyerTypeVN: 'Dự án Khởi nghiệp (Startup)',
      budgetUSD: 1200,
      budgetCrypto: '23 AVAX',
      duration: '2 weeks',
      durationVN: '2 tuần',
      desc: 'Clean corporate yet futuristic digital visual language requested. Deliverables include brand style guide, color palette, logo vector and Figma UI kit.',
      descVN: 'Cần thiết kế nhận diện thương hiệu công nghệ tương lai hiện đại. Bàn giao gồm style guide, bảng màu, thiết kế logo và tệp Figma UI Kit.',
      skills: ['Figma', 'UI Kits', 'Branding', 'Vector'],
      escrowProtected: true,
      aiMatchScore: 94,
      location: 'Hà Nội, VN'
    },
    {
      id: 'job-3',
      title: 'Subquery Integration & API Hook Customization',
      titleVN: 'Tích Hợp Dữ Liệu Subquery & Tối Ưu Hóa API Hooks',
      buyerName: 'Krypton Web3',
      buyerType: 'Startups & SMEs',
      buyerTypeVN: 'Doanh nghiệp Nhỏ & Vừa (SME)',
      budgetUSD: 800,
      budgetCrypto: '15 AVAX',
      duration: '10 days',
      durationVN: '10 ngày',
      desc: 'We require a lightweight indexing connector service to fetch real-time transaction history from Avalanche and serve onto our React client.',
      descVN: 'Chúng tôi cần dịch vụ lập chỉ mục mượt mà để đồng bộ hóa lịch sử giao dịch từ blockchain Avalanche lên ứng dụng React.',
      skills: ['React', 'TypeScript', 'GraphQL', 'Subquery'],
      escrowProtected: true,
      aiMatchScore: 87,
      location: 'Đà Nẵng, VN'
    },
    {
      id: 'job-4',
      title: 'Product Explainer Voiceover & Cinematic Sound Design',
      titleVN: 'Sản Xuất Giọng Đọc Minh Họa & Thiết Kế Âm Thanh Video',
      buyerName: 'Avalanche Vietnam Community',
      buyerType: 'Individual Creators',
      buyerTypeVN: 'Cá nhân / Sáng tạo tự do',
      budgetUSD: 600,
      budgetCrypto: '11.5 AVAX',
      duration: '5 days',
      durationVN: '5 ngày',
      desc: 'Create futuristic ambient music and clear professional Vietnamese narration for a 2-minute introductory explainer video of Web3 storage.',
      descVN: 'Sản xuất nhạc nền điện tử và đọc thuyết minh tiếng Việt chuẩn, chuyên nghiệp cho video hướng dẫn sử dụng giải pháp lưu trữ phi tập trung.',
      skills: ['Audio Production', 'Voiceover', 'Video', 'Ambient'],
      escrowProtected: true,
      aiMatchScore: 91,
      location: 'Cần Thơ, VN'
    },
    {
      id: 'job-5',
      title: 'Rust Developer to Design custom Cross-chain dApp Bridge',
      titleVN: 'Nhà Phát Triển Rust Xây Dựng Cầu Nối dApp Đa Chuỗi',
      buyerName: 'Nami Corporation',
      buyerType: 'Enterprise Corporations',
      buyerTypeVN: 'Tập đoàn Enterprise',
      budgetUSD: 5000,
      budgetCrypto: '96 AVAX',
      duration: '1 month',
      durationVN: '1 tháng',
      desc: 'Enterprise-grade relayer design. Knowledge in elliptic curve signatures, state proof relays, dynamic fee algorithms, and latency mitigation.',
      descVN: 'Hệ thống chuyển phát dữ liệu trung chuyển đa mạng. Đòi hỏi kinh nghiệm về chữ ký mật mã đường cong elliptic, thuật toán phí động.',
      skills: ['Rust', 'Blockchain Systems', 'Solidity', 'WASM'],
      escrowProtected: true,
      aiMatchScore: 96,
      location: 'Hồ Chí Minh, VN'
    }
  ];

  // Helper filtering logic for Assets
  const filteredAssets = ALL_ASSETS.filter(item => {
    // 1. Search Query
    const query = searchQuery.trim().toLowerCase();
    if (query) {
      const matchTitle = item.title.toLowerCase().includes(query) || item.titleVN.toLowerCase().includes(query);
      const matchDesc = item.desc.toLowerCase().includes(query) || item.descVN.toLowerCase().includes(query);
      const matchSeller = item.sellerName.toLowerCase().includes(query);
      if (!matchTitle && !matchDesc && !matchSeller) return false;
    }

    // 2. Category
    if (selectedCategory !== 'All') {
      if (item.category !== selectedCategory) return false;
    }

    // 3. Price range
    if (selectedPriceRange !== 'All') {
      if (selectedPriceRange === '<100' && item.priceUSD >= 100) return false;
      if (selectedPriceRange === '100-500' && (item.priceUSD < 100 || item.priceUSD > 500)) return false;
      if (selectedPriceRange === '>500' && item.priceUSD <= 500) return false;
    }

    // 4. Rating
    if (selectedRating !== 'All') {
      const minRating = parseFloat(selectedRating);
      if (item.rating < minRating) return false;
    }

    // 5. AI recommendations only
    if (aiRecommendedOnly && !item.aiRecommended) {
      return false;
    }

    return true;
  });

  // Helper filtering logic for Jobs
  const filteredJobs = ALL_JOBS.filter(job => {
    // 1. Search Query
    const query = searchQuery.trim().toLowerCase();
    if (query) {
      const matchTitle = job.title.toLowerCase().includes(query) || job.titleVN.toLowerCase().includes(query);
      const matchDesc = job.desc.toLowerCase().includes(query) || job.descVN.toLowerCase().includes(query);
      const matchBuyer = job.buyerName.toLowerCase().includes(query);
      const matchSkill = job.skills.some(sk => sk.toLowerCase().includes(query));
      if (!matchTitle && !matchDesc && !matchBuyer && !matchSkill) return false;
    }

    // 2. Skill match
    if (selectedSkill !== 'All') {
      if (!job.skills.includes(selectedSkill)) return false;
    }

    // 3. Budget range
    if (selectedBudgetRange !== 'All') {
      if (selectedBudgetRange === '<500' && job.budgetUSD >= 500) return false;
      if (selectedBudgetRange === '500-2000' && (job.budgetUSD < 500 || job.budgetUSD > 2000)) return false;
      if (selectedBudgetRange === '>2000' && job.budgetUSD <= 2000) return false;
    }

    // 4. Buyer Type
    if (selectedBuyerType !== 'All') {
      if (job.buyerType !== selectedBuyerType) return false;
    }

    // 5. AI Recommended high-score threshold (e.g., 90%+)
    if (aiRecommendedOnly && job.aiMatchScore < 90) {
      return false;
    }

    return true;
  });

  // Handle simulation of smart contract escrow purchase flow
  const handleBuyEscrowClick = (product: AssetProduct, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedEscrowProduct(product);
    setPaymentStep(1);
    setIsProcessingTx(false);
    setTxHash('');
  };

  const executePaymentSimulation = () => {
    setIsProcessingTx(true);
    setPaymentStep(2);

    // Simulate Step 2 after 1.2s
    setTimeout(() => {
      setPaymentStep(3);
      // Simulate Step 3 after 1.2s
      setTimeout(() => {
        setPaymentStep(4);
        setIsProcessingTx(false);
        // Real-looking mock Avalanche transaction digest
        setTxHash('0x4039cb01e4aacc5471d87e0fa0c12da9f874bc7e49221147a329ceabefda' + Math.floor(Math.random() * 900000 + 100000) + 'ab');
      }, 1500);
    }, 1500);
  };

  const handleApplyJobClick = (job: FreelanceJob, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedEscrowJob(job);
    setApplyCoverLetter(lang === 'VN' 
      ? `Xin chào ${job.buyerName}, tôi vô cùng hứng thú với việc làm này. Tôi có hơn 2 năm kinh nghiệm làm việc với các hệ thống Web3, đặc biệt là các mảng liên quan đến bộ kĩ năng bạn yêu cầu. Tôi cam kết bàn giao chất lượng nỗ lực cao nhất qua Escrow bảo mật.`
      : `Hi ${job.buyerName}, I am highly interested in this project. I have extensive experience working under exactly your skill specifications and have completed several on-chain deliverables securely indexed by IPFS. Looking forward to connecting!`
    );
    setApplySuccess(false);
  };

  const executeApplySimulation = () => {
    setIsProcessingTx(true);
    setTimeout(() => {
      setIsProcessingTx(false);
      setApplySuccess(true);
      // Automatically close modal after success message runs
      setTimeout(() => {
        setSelectedEscrowJob(null);
        setApplySuccess(false);
      }, 2500);
    }, 1200);
  };

  return (
    <div id="product-page-view-root" className="min-h-screen bg-bg-primary text-text-primary flex flex-col font-sans relative overflow-x-hidden transition-colors duration-350">
      
      {/* Visual background ambient gradient or glowing circles representation */}
      <div className="absolute top-0 left-0 w-[550px] h-[550px] rounded-full bg-brand-cobalt/4 dark:bg-brand-cobalt/6 blur-[150px] pointer-events-none -z-10" />
      <div className="absolute top-1/3 right-0 w-[450px] h-[450px] rounded-full bg-purple-500/3 dark:bg-purple-500/5 blur-[140px] pointer-events-none -z-10" />

      <main className="flex-1 max-w-[1280px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 select-none">
        
        {/* Simple elegant breadcrumb navigation */}
        <div className="flex items-center gap-2 mb-8 text-xs font-semibold text-text-muted select-none">
          <button onClick={onBack} className="hover:text-brand-cobalt transition-colors duration-200">
            {lang === 'VN' ? 'Trang chủ' : 'Home'}
          </button>
          <span>/</span>
          <span className="text-text-primary font-bold">
            {lang === 'VN' ? 'Đảm Bảo Ký Quỹ Đồi Tác &' : 'Product Escrow Exchange'}
          </span>
        </div>
        
        {/* ── HERO BANNER SECTION (Clean layout, no direct CTA, high trust indicators) ── */}
        <section className="mb-12 relative overflow-hidden bg-bg-secondary border border-border-primary/10 rounded-3xl p-8 sm:p-12 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
          <div className="absolute top-0 right-0 w-[300px] h-[300px] bg-gradient-to-br from-brand-cobalt/10 via-[#0052FF]/2 to-transparent rounded-full blur-3xl pointer-events-none" />
          
          <div className="relative z-10">
            {/* Trust badge indicator */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-extrabold text-[10.5px] uppercase tracking-wider mb-5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>{lang === 'VN' ? 'HỆ THỐNG GIAO DỊCH BẢO CHỨNG AN TOÀN' : '100% SECURE SMART ESCROW'}</span>
            </div>
            
            <h1 className="text-3xl sm:text-5xl font-extrabold text-text-primary tracking-tight leading-[1.12]" style={{ fontFamily: 'var(--font-heading)' }}>
              {lang === 'VN' 
                ? 'Tìm Kiếm Tài Sản Số &' 
                : 'Explore Digital Assets &'}
              <br />
              <span className="bg-gradient-to-r from-brand-cobalt to-indigo-600 bg-clip-text text-transparent">
                {lang === 'VN' ? 'Việc Làm & Dự Án Freelance Web3' : 'Freelance Jobs on Avalanche'}
              </span>
            </h1>

            <p className="text-text-muted text-sm sm:text-base font-normal mt-4 max-w-2xl leading-relaxed">
              {lang === 'VN'
                ? 'Tìm kiếm, trao đổi tài sản số chất lượng cao hoặc đăng tải yêu cầu việc làm/dự án thuê các lập trình viên Web3 tài năng làm việc qua hợp đồng ký quỹ bảo chứng an toàn.'
                : 'Instantly download premium verified code or hire elite Web3 professionals. Escrow deposits are safely secured in Prova multi-signature contracts on-chain, and released only upon your milestone completion feedback.'}
            </p>

            {/* HIGH-TRUST DIGITAL DEPOSIT CERTIFICATES */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-10 pt-8 border-t border-border-primary/60">
              
              <div className="flex items-start gap-4 p-4.5 rounded-2xl bg-bg-card border border-border-primary shadow-sm hover:shadow-md transition-shadow">
                <TrustShieldGoldSVG className="w-11 h-11 shrink-0" />
                <div>
                  <span className="text-text-primary text-xs font-extrabold block uppercase tracking-tight">
                    {lang === 'VN' ? '100% Hợp Đồng Ký Quỹ' : 'Escrow Secured'}
                  </span>
                  <p className="text-[11px] text-text-muted mt-1 leading-relaxed">
                    {lang === 'VN'
                      ? 'Dòng tiền được khóa bảo chứng bởi hợp đồng thông minh Multi-Sig đạt tiêu chuẩn bảo mật OpenZeppelin.'
                      : 'Funds safely stored on secure audited multisig contracts, with zero exposure to counterparty trust.'}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-4.5 rounded-2xl bg-bg-card border border-border-primary shadow-sm hover:shadow-md transition-shadow">
                <CopyrightKeySVG className="w-11 h-11 shrink-0" />
                <div>
                  <span className="text-text-primary text-xs font-extrabold block uppercase tracking-tight">
                    {lang === 'VN' ? 'NFT Bảo Hộ Bản Quyền' : 'Copyright NFT Transferred'}
                  </span>
                  <p className="text-[11px] text-text-muted mt-1 leading-relaxed">
                    {lang === 'VN'
                      ? 'Mỗi giao dịch mã nguồn thành công sẽ tự động đúc/mã hoá bản quyền sở hữu thành NFT gửi về ví của bạn.'
                      : 'Intellectual properties are tokenized on IPFS and minted as NFTs directly to confirm legal ownership.'}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-4.5 rounded-2xl bg-bg-card border border-border-primary shadow-sm hover:shadow-md transition-shadow">
                <AuditCertifiedSVG className="w-11 h-11 shrink-0" />
                <div>
                  <span className="text-text-primary text-xs font-extrabold block uppercase tracking-tight">
                    {lang === 'VN' ? 'Đã Kiểm Toán CertiK' : 'CertiK Audited & Verified'}
                  </span>
                  <p className="text-[11px] text-text-muted mt-1 leading-relaxed">
                    {lang === 'VN'
                      ? 'Hệ thống kiểm toán tự động liên tục bảo đảm không lỗ hổng, bảo vệ quyền lợi chuyển khoản tối đa.'
                      : 'Continuous on-chain auditing checks with real-time tracking signals to safeguard client assets.'}
                  </p>
                </div>
              </div>

            </div>
          </div>
        </section>

        {/* ── CENTRAL CATALOG CONTAINER ── */}
        <div className="w-full space-y-8">
          
          <div className="space-y-8">
            
            {/* ── BẮT BUỘC: TAB SWITCHER MODE SELECTION (Two large visual toggles) ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 select-none">
              
              {/* Tap Selection 1: View Assets (Digital Asset Marketplace) */}
              <button
                id="tab-btn-browse-assets"
                onClick={() => {
                  setActiveTab('asset');
                  setSearchQuery('');
                  setAiRecommendedOnly(false);
                }}
                className={`relative overflow-hidden flex items-center justify-between p-6 rounded-2xl border text-left transition-all cursor-pointer group hover:shadow-md ${
                  activeTab === 'asset' 
                    ? 'bg-bg-secondary border-brand-cobalt/40 shadow-sm ring-1 ring-brand-cobalt/10' 
                    : 'bg-bg-card border-border-primary hover:border-border-primary/80'
                }`}
              >
                {activeTab === 'asset' && (
                  <div className="absolute top-0 left-0 w-1.5 h-full bg-brand-cobalt" />
                )}
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-colors ${
                    activeTab === 'asset' ? 'bg-brand-cobalt/10 text-brand-cobalt' : 'bg-bg-secondary text-text-muted group-hover:text-brand-cobalt'
                  }`}>
                    <Grid className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-extrabold tracking-widest text-[#0052FF] block mb-0.5">DIGITAL ASSET MARKETPLACE</span>
                    <h3 className="text-base font-extrabold text-text-primary tracking-tight">
                      {lang === 'VN' ? 'Xem Danh Sách Asset' : 'Browse Digital Assets'}
                    </h3>
                    <span className="text-xs text-text-muted block mt-0.5">
                      {lang === 'VN' ? 'Mã nguồn, UI kit, template bàn giao liền tay' : 'Source code, premium visual packages'}
                    </span>
                  </div>
                </div>
                {/* Visual badge representing quantity count */}
                <div className="bg-bg-primary border border-border-primary px-3 py-1.5 rounded-xl font-mono text-[11px] font-bold text-text-primary shrink-0 hidden sm:block">
                  4,240 Assets
                </div>
              </button>

              {/* Tap Selection 2: View Jobs (Freelance Job Marketplace) */}
              <button
                id="tab-btn-browse-jobs"
                onClick={() => {
                  setActiveTab('job');
                  setSearchQuery('');
                  setAiRecommendedOnly(false);
                }}
                className={`relative overflow-hidden flex items-center justify-between p-6 rounded-2xl border text-left transition-all cursor-pointer group hover:shadow-md ${
                  activeTab === 'job' 
                    ? 'bg-bg-secondary border-purple-600/40 shadow-sm ring-1 ring-purple-600/10' 
                    : 'bg-bg-card border-border-primary hover:border-border-primary/80'
                }`}
              >
                {activeTab === 'job' && (
                  <div className="absolute top-0 left-0 w-1.5 h-full bg-purple-600" />
                )}
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-colors ${
                    activeTab === 'job' ? 'bg-purple-600/10 text-purple-600' : 'bg-bg-secondary text-text-muted group-hover:text-purple-600'
                  }`}>
                    <Briefcase className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-extrabold tracking-widest text-purple-600 block mb-0.5">FREELANCE PROJECTS & TASKS</span>
                    <h3 className="text-base font-extrabold text-text-primary tracking-tight">
                      {lang === 'VN' ? 'Danh Sách Việc Làm Freelance' : 'Browse Freelance Jobs'}
                    </h3>
                    <span className="text-xs text-text-muted block mt-0.5">
                      {lang === 'VN' ? 'Nhận hoặc đăng việc làm/nhiệm vụ thuê freelancer ký quỹ' : 'Interactive milestone projects'}
                    </span>
                  </div>
                </div>
                {/* Visual badge representing quantity count */}
                <div className="bg-bg-primary border border-border-primary px-3 py-1.5 rounded-xl font-mono text-[11px] font-bold text-text-primary shrink-0 hidden sm:block">
                  890 Active
                </div>
              </button>

            </div>

            {/* ── FILTER & AI CUSTOM CONTROL BAR ── */}
            <div className="bg-bg-card border border-border-primary rounded-3xl p-5 shadow-sm space-y-4">
              
              {/* Top row: Responsive keyword search bar & AI Switcher */}
              <div className="flex flex-col md:flex-row items-stretch md:items-center gap-4 justify-between select-none">
                
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder={
                      activeTab === 'asset' 
                        ? (lang === 'VN' ? 'Tìm tên sản phẩm, bộ thiết kế UI, smart contract...' : 'Search assets, UI dashboard, rust modules...')
                        : (lang === 'VN' ? 'Tìm kiếm việc đề xuất, kỹ năng solidity...' : 'Search specific Web3 gigs, client name...')
                    }
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-bg-secondary placeholder:text-text-muted/60 border border-border-primary py-3 pl-10 pr-4 rounded-xl text-xs font-semibold focus:outline-none focus:border-brand-cobalt transition-colors"
                  />
                </div>

                <div className="flex items-center gap-3">
                  {/* AI recommended switcher */}
                  <button
                    onClick={() => setAiRecommendedOnly(!aiRecommendedOnly)}
                    className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                      aiRecommendedOnly 
                        ? 'bg-purple-500/10 border-purple-500/30 text-purple-600 shadow-sm' 
                        : 'bg-bg-secondary border-border-primary text-text-muted hover:text-text-primary'
                    }`}
                  >
                    <CyberSparkleSVG className="w-3.5 h-3.5" />
                    <span>{lang === 'VN' ? 'Chỉ xem Đề xuất AI' : 'AI Match Only'}</span>
                  </button>
                </div>
              </div>

              {/* Bottom row: Tab-specific drop downs */}
              {activeTab === 'asset' ? (
                /* Asset Specific Filters */
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-border-primary/60 select-none">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-text-muted font-extrabold uppercase tracking-wider block">{lang === 'VN' ? 'Hạng Mục' : 'Category'}</label>
                    <select
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value)}
                      className="w-full bg-bg-secondary border border-border-primary rounded-xl px-2.5 py-2 text-xs font-medium text-text-primary focus:outline-none focus:border-brand-cobalt"
                    >
                      <option value="All">{lang === 'VN' ? 'Tất cả' : 'All Categories'}</option>
                      <option value="UI/UX Templates">{lang === 'VN' ? 'UI/UX Templates' : 'UI/UX Templates'}</option>
                      <option value="Code & Smart Contracts">{lang === 'VN' ? 'Code & Contracts' : 'Code & Contracts'}</option>
                      <option value="Audio & Music">{lang === 'VN' ? 'Audio & Music' : 'Audio & Music'}</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-text-muted font-extrabold uppercase tracking-wider block">{lang === 'VN' ? 'Khoảng Giá' : 'Price range'}</label>
                    <select
                      value={selectedPriceRange}
                      onChange={(e) => setSelectedPriceRange(e.target.value)}
                      className="w-full bg-bg-secondary border border-border-primary rounded-xl px-2.5 py-2 text-xs font-medium text-text-primary focus:outline-none focus:border-brand-cobalt"
                    >
                      <option value="All">{lang === 'VN' ? 'Tất cả giá' : 'All Prices'}</option>
                      <option value="<100">&lt; $100</option>
                      <option value="100-500">$100 - $500</option>
                      <option value=">500">&gt; $500</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-text-muted font-extrabold uppercase tracking-wider block">{lang === 'VN' ? 'Đánh Giá Sao' : 'Rating threshold'}</label>
                    <select
                      value={selectedRating}
                      onChange={(e) => setSelectedRating(e.target.value)}
                      className="w-full bg-bg-secondary border border-border-primary rounded-xl px-2.5 py-2 text-xs font-medium text-text-primary focus:outline-none focus:border-brand-cobalt"
                    >
                      <option value="All">{lang === 'VN' ? 'Tất cả đánh giá' : 'All Levels'}</option>
                      <option value="4.8">4.8+ ★</option>
                      <option value="4.9">4.9+ ★</option>
                      <option value="5.0">5.0 ★</option>
                    </select>
                  </div>

                  <div className="space-y-1.5 flex flex-col justify-end">
                    <div className="text-[9px] text-[#0052FF] font-extrabold uppercase tracking-wide leading-relaxed block pl-1">
                      {lang === 'VN' ? '✓ NFT PHÊ DUYỆT' : '✓ NFT VERIFIED'}
                    </div>
                    <OnChainEscrowBadgeSVG label={lang === 'VN' ? 'Ký Quỹ On-Chain' : 'On-Chain Escrow'} />
                  </div>
                </div>
              ) : (
                /* Job Marketplace Specific Filters */
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-border-primary/60 select-none">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-text-muted font-extrabold uppercase tracking-wider block">{lang === 'VN' ? 'Yêu Cầu Kỹ Năng' : 'Required Skills'}</label>
                    <select
                      value={selectedSkill}
                      onChange={(e) => setSelectedSkill(e.target.value)}
                      className="w-full bg-bg-secondary border border-border-primary rounded-xl px-2.5 py-2 text-xs font-medium text-text-primary focus:outline-none focus:border-brand-cobalt"
                    >
                      <option value="All">{lang === 'VN' ? 'Tất cả kỹ năng' : 'All Skills'}</option>
                      <option value="Solidity">Solidity</option>
                      <option value="Rust">Rust</option>
                      <option value="Figma">Figma / UI Design</option>
                      <option value="React">React / Web3</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-text-muted font-extrabold uppercase tracking-wider block">{lang === 'VN' ? 'Ngân Sách' : 'Budget range'}</label>
                    <select
                      value={selectedBudgetRange}
                      onChange={(e) => setSelectedBudgetRange(e.target.value)}
                      className="w-full bg-bg-secondary border border-border-primary rounded-xl px-2.5 py-2 text-xs font-medium text-text-primary focus:outline-none focus:border-brand-cobalt"
                    >
                      <option value="All">{lang === 'VN' ? 'Tất cả ngân sách' : 'All Budgets'}</option>
                      <option value="<500">&lt; $500</option>
                      <option value="500-2000">$500 - $2000</option>
                      <option value=">2000">&gt; $2000</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-text-muted font-extrabold uppercase tracking-wider block">{lang === 'VN' ? 'Loại Đối Tác' : 'Buyer profile'}</label>
                    <select
                      value={selectedBuyerType}
                      onChange={(e) => setSelectedBuyerType(e.target.value)}
                      className="w-full bg-bg-secondary border border-border-primary rounded-xl px-2.5 py-2 text-xs font-medium text-text-primary focus:outline-none focus:border-brand-cobalt"
                    >
                      <option value="All">{lang === 'VN' ? 'Tất cả đối tác' : 'All Buyers'}</option>
                      <option value="Startups & SMEs">Startups & SMEs</option>
                      <option value="Enterprise Corporations">Enterprise Entities</option>
                    </select>
                  </div>

                  <div className="space-y-1.5 flex flex-col justify-end">
                    <span className="text-[9px] text-purple-600 font-extrabold uppercase tracking-widest pl-1">Escrow Protections</span>
                    <SmartContractLockBadgeSVG label={lang === 'VN' ? 'Khóa Smart Contract' : 'Smart Contract Lock'} />
                  </div>
                </div>
              )}

              {/* Top AI Match score customizer - Lets users tweak their own profile attributes and see scores recalculate */}
              <div className="p-3 bg-bg-primary rounded-2xl border border-border-primary/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 select-none">
                <div className="flex items-center gap-2">
                  <div className="p-1 bg-purple-500/10 text-purple-500 rounded-lg shrink-0">
                    <CyberSparkleSVG className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-text-primary block leading-tight">
                      {lang === 'VN' ? 'Hiệu chỉnh Độ tương đồng AI' : 'Interactive AI Match Tweak Engine'}
                    </span>
                    <span className="text-[10px] text-text-muted">
                      {lang === 'VN' ? 'Chọn kĩ năng để bộ máy AI chấm điểm độ khớp của bạn với job/sản phẩm tức thì' : 'Customise profile credentials tags to view scores recalculate.'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center flex-wrap gap-1 w-full sm:w-auto">
                  {customSkillsList.map(tag => (
                    <button
                      key={tag}
                      onClick={() => {
                        // Toggle skills list filter simulation
                        setAiCustomSkill(tag);
                        if (activeTab === 'asset') {
                          setSelectedCategory(tag === 'UI Kits' ? 'UI/UX Templates' : 'All');
                        } else {
                          setSelectedSkill(tag);
                        }
                      }}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                        aiCustomSkill === tag || (activeTab === 'job' && selectedSkill === tag)
                          ? 'bg-purple-500 text-white'
                          : 'bg-bg-card border border-border-primary text-text-muted hover:text-text-primary'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      setAiCustomSkill('');
                      setSelectedSkill('All');
                      setSelectedCategory('All');
                    }}
                    className="text-[10px] text-text-muted hover:text-brand-cobalt underline px-1.5"
                  >
                    {lang === 'VN' ? 'Đặt lại' : 'Reset'}
                  </button>
                </div>
              </div>

            </div>

            {/* ── INTERACTIVE CATALOGS LISTINGS (Loading skeletons vs catalog cards grid) ── */}
            <div className="min-h-[520px]">
              {activeTab === 'asset' ? (
                
                /* TAB 1: ASSET MARKETPLACE CONTENT */
                <motion.div
                  key="asset-tab-wrapper"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                >
                  {filteredAssets.length === 0 ? (
                    /* Elegant empty state */
                    <div id="asset-empty-state" className="bg-bg-card border border-border-primary/80 rounded-3xl p-12 text-center select-none">
                      <div className="w-14 h-14 bg-bg-secondary text-text-muted flex items-center justify-center rounded-2xl mx-auto mb-4">
                        <Info className="w-6 h-6" />
                      </div>
                      <h3 className="text-base font-bold text-text-primary">
                        {lang === 'VN' ? 'Không tìm thấy sản phẩm số nào phù hợp' : 'No Digital Assets Found'}
                      </h3>
                      <p className="text-xs text-text-muted max-w-sm mx-auto mt-2 leading-relaxed">
                        {lang === 'VN' 
                          ? 'Vui lòng hạ thấp mức lọc khoảng giá, đặt lại các lựa chọn từ khóa tìm kiếm để thu về hàng trăm kết quả tối ưu.' 
                          : 'Try modifying your search query or reset your category toggles to expose further secure assets.'}
                      </p>
                      <button
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedCategory('All');
                          setSelectedPriceRange('All');
                          setSelectedRating('All');
                          setAiRecommendedOnly(false);
                        }}
                        className="mt-5 px-5 py-2.5 bg-brand-cobalt hover:bg-[#0042D0] text-white font-bold text-xs rounded-xl active:scale-95 cursor-pointer"
                      >
                        {lang === 'VN' ? 'Đặt lại bộ lọc' : 'Reset Filters'}
                      </button>
                    </div>
                  ) : (
                    <div id="asset-catalog-grid" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {filteredAssets.map((asset) => (
                        <motion.div 
                          key={asset.id} 
                          variants={fadeUp}
                          initial="hidden"
                          animate="visible"
                          whileHover={{ y: -3 }}
                          className="group bg-bg-card border border-border-primary hover:border-brand-cobalt/30 hover:shadow-[0_12px_24px_rgba(0,82,255,0.04)] rounded-3xl p-4.5 flex flex-col justify-between transition-all duration-300 relative"
                        >
                          {/* Top Image showcase */}
                          <div className="relative w-full h-42 rounded-2xl overflow-hidden mb-4 bg-bg-secondary">
                            <img 
                              src={asset.image} 
                              alt={asset.title} 
                              className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-500" 
                              referrerPolicy="no-referrer"
                            />
                            {/* Category Badge overlay */}
                            <span className="absolute top-2.5 left-2.5 bg-bg-card/90 backdrop-blur-md text-text-primary px-2.5 py-1 rounded-lg text-[10px] font-bold border border-border-primary/75">
                              {lang === 'VN' ? asset.categoryVN : asset.category}
                            </span>

                            {/* AI Match Score or Recommended icon overlay */}
                            {asset.aiRecommended && (
                              <div className="absolute top-2.5 right-2.5 bg-purple-650/90 backdrop-blur-md text-white px-2.5 py-1.5 rounded-xl text-[10.5px] font-extrabold flex items-center gap-1.5 shadow-md select-none border border-purple-500/20">
                                <CyberSparkleSVG className="w-3.5 h-3.5 shrink-0" />
                                <span>{asset.matchScore}% AI Match</span>
                              </div>
                            )}
                          </div>

                          {/* Seller Info row */}
                          <div className="flex items-center gap-2 mb-2 px-1">
                            <img src={asset.sellerAvatar} alt={asset.sellerName} className="w-5 h-5 rounded-full object-cover shrink-0 border border-border-primary" referrerPolicy="no-referrer" />
                            <span className="text-[11px] text-text-muted font-bold">{asset.sellerName}</span>
                            <div className="flex items-center gap-1.5 ml-auto bg-amber-500/8 border border-amber-500/15 pl-1.5 pr-2 py-0.5 rounded-lg">
                              <TrustStarColorSVG className="w-3.5 h-3.5 shrink-0" />
                              <span className="text-amber-600 dark:text-amber-400 font-extrabold text-[11px] leading-none">{asset.rating.toFixed(1)}</span>
                              <span className="text-[10px] text-text-muted font-semibold leading-none">({asset.reviewCount})</span>
                            </div>
                          </div>

                          {/* Technical attributes description */}
                          <div className="flex-1 px-1 mb-4">
                            <h4 className="text-sm font-extrabold text-text-primary tracking-tight leading-tight group-hover:text-brand-cobalt transition-colors duration-200">
                              {lang === 'VN' ? asset.titleVN : asset.title}
                            </h4>
                            <p className="text-[11.5px] text-text-muted mt-2 leading-relaxed line-clamp-2">
                              {lang === 'VN' ? asset.descVN : asset.desc}
                            </p>
                          </div>

                          {/* Price & On-Chain Badge */}
                          <div className="bg-bg-secondary rounded-2xl p-3 mb-4 flex items-center justify-between select-none">
                            <div>
                              <span className="text-[10px] text-text-muted font-bold block leading-none">{lang === 'VN' ? 'GIÁ TÀI SẢN' : 'ASSET BUDGET'}</span>
                              <div className="flex items-baseline gap-1.5 mt-1">
                                <span className="text-sm font-extrabold text-text-primary">${asset.priceUSD}</span>
                                <span className="text-xs font-mono font-bold text-brand-cobalt">({asset.priceAVAX} AVAX)</span>
                              </div>
                            </div>
                            
                            <div className="text-right">
                              <span className="text-[9px] uppercase font-extrabold text-emerald-500 tracking-wider block leading-none">On-Chain Token</span>
                              <span className="text-[10px] font-mono text-text-muted block mt-1">{asset.nftId}</span>
                            </div>
                          </div>

                          {/* Interactive Buy Escrow CTAs */}
                          <div className="grid grid-cols-2 gap-2 mt-auto">
                            <button
                              onClick={(e) => { e.stopPropagation(); alert(lang === 'VN' ? 'Đang mở file nén xem thử tài liệu của sản phẩm tương đồng...' : 'Direct asset exploratory documentation file loaded.'); }}
                              className="py-2 px-3 border border-border-primary hover:border-brand-cobalt/25 text-text-primary font-bold text-xs rounded-xl hover:bg-bg-secondary select-none text-center transition-all cursor-pointer active:scale-95"
                            >
                              {lang === 'VN' ? 'Xem Mẫu' : 'View Asset'}
                            </button>
                            <button
                              onClick={(e) => handleBuyEscrowClick(asset, e)}
                              className="py-2 px-3 bg-brand-cobalt hover:bg-[#0042D0] text-white font-bold text-xs rounded-xl shadow-[0_4px_12px_rgba(0,82,255,0.08)] select-none text-center transition-all cursor-pointer active:scale-95 flex items-center justify-center gap-1.5"
                            >
                              <Lock className="w-3 h-3" />
                              <span>{lang === 'VN' ? 'Ký quỹ ngay' : 'Buy with Escrow'}</span>
                            </button>
                          </div>

                        </motion.div>
                      ))}
                    </div>
                  )}
                </motion.div>
              ) : (
                
                /* TAB 2: JOB BOARD MARKETPLACE CONTENT */
                <motion.div
                  key="job-tab-wrapper"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                >
                  {filteredJobs.length === 0 ? (
                    /* Elegant empty state */
                    <div id="job-empty-state" className="bg-bg-card border border-border-primary/80 rounded-3xl p-12 text-center select-none">
                      <div className="w-14 h-14 bg-bg-secondary text-text-muted flex items-center justify-center rounded-2xl mx-auto mb-4">
                        <Briefcase className="w-6 h-6" />
                      </div>
                      <h3 className="text-base font-bold text-text-primary">
                        {lang === 'VN' ? 'Không tìm thấy yêu cầu dự án / việc làm nào' : 'No Open Web3 Gigs Found'}
                      </h3>
                      <p className="text-xs text-text-muted max-w-sm mx-auto mt-2 leading-relaxed">
                        {lang === 'VN' 
                          ? 'Vui lòng hạ thấp mức lọc kỹ năng, đặt lại khoảng ngân sách để tìm kiếm việc làm và dự án phù hợp nhất.' 
                          : 'Try modifying your search target criteria or expand budget options.'}
                      </p>
                      <button
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedSkill('All');
                          setSelectedBudgetRange('All');
                          setSelectedBuyerType('All');
                          setAiRecommendedOnly(false);
                        }}
                        className="mt-5 px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl active:scale-95 cursor-pointer"
                      >
                        {lang === 'VN' ? 'Đặt lại bộ lọc' : 'Reset Filters'}
                      </button>
                    </div>
                  ) : (
                    <div id="job-catalog-list" className="space-y-4">
                      {filteredJobs.map((job) => (
                        <motion.div 
                          key={job.id}
                          variants={fadeUp}
                          initial="hidden"
                          animate="visible"
                          whileHover={{ x: 2 }}
                          className="group bg-bg-card border border-border-primary hover:border-purple-600/30 hover:shadow-sm rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 transition-all duration-200"
                        >
                          {/* Core Job Body Column */}
                          <div className="flex-1 space-y-3.5">
                            
                            {/* Tags layer */}
                            <div className="flex flex-wrap items-center gap-2 select-none">
                              <span className="bg-purple-600/10 text-purple-600 text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg">
                                {lang === 'VN' ? job.buyerTypeVN : job.buyerType}
                              </span>
                              <span className="bg-emerald-500/8 text-emerald-600 dark:text-emerald-400 border border-emerald-500/15 text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-xl flex items-center gap-1.5 shadow-sm">
                                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="2.5" />
                                </svg>
                                <span>{lang === 'VN' ? 'Đã Ký Quỹ Đảm Bảo' : 'Escrow Collateral Locked'}</span>
                              </span>
                              <div className="bg-purple-600/95 text-white border border-purple-500/20 text-[10.5px] font-extrabold px-2.5 py-1.5 rounded-xl flex items-center gap-1.5 ml-auto md:ml-0 shadow-md">
                                <CyberSparkleSVG className="w-3.5 h-3.5 shrink-0" />
                                <span>{job.aiMatchScore}% AI Match</span>
                              </div>
                            </div>

                            {/* Title & Client details */}
                            <div>
                              <h4 className="text-base font-extrabold text-text-primary tracking-tight leading-snug group-hover:text-purple-600 transition-colors duration-200">
                                {lang === 'VN' ? job.titleVN : job.title}
                              </h4>
                              <div className="flex items-center gap-3 text-[11.5px] text-text-muted mt-1 font-semibold">
                                <span className="text-text-primary">{job.buyerName}</span>
                                <span>•</span>
                                <span className="flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5" />
                                  <span>{job.location}</span>
                                </span>
                              </div>
                            </div>

                            {/* Job Brief Desc */}
                            <p className="text-xs text-text-muted leading-relaxed max-w-xl">
                              {lang === 'VN' ? job.descVN : job.desc}
                            </p>

                            {/* Skills Tag Cloud */}
                            <div className="flex flex-wrap items-center gap-1.5 select-none">
                              {job.skills.map((sk) => (
                                <span key={sk} className="bg-bg-secondary text-text-primary px-2.5 py-1 rounded-lg text-[10px] font-bold border border-border-primary/50">
                                  {sk}
                                </span>
                              ))}
                            </div>

                          </div>

                          {/* Budget Column & Applied action buttons - Grid pattern on mobile */}
                          <div className="w-full md:w-54 shrink-0 bg-bg-secondary/70 p-4 rounded-2xl border border-border-primary/85 flex md:flex-col justify-between md:justify-center items-center gap-4 select-none">
                            
                            <div className="md:text-center">
                              <span className="text-[10px] text-text-muted font-bold block">{lang === 'VN' ? 'NGÂN SÁCH ĐỀ ĐĂNG' : 'PROJECT BUDGET'}</span>
                              <span className="text-base font-extrabold text-text-primary mt-1 block">${job.budgetUSD}</span>
                              <span className="text-[11px] font-mono text-purple-600 font-bold block mt-0.5">({job.budgetCrypto})</span>
                              <span className="text-[10px] text-text-muted block mt-1">
                                {lang === 'VN' ? `Kỳ hạn: ${job.durationVN}` : `Duration: ${job.duration}`}
                              </span>
                            </div>

                            {/* Apply CTA operations */}
                            <div className="flex flex-col gap-2 w-32 md:w-full">
                              <button
                                onClick={(e) => { e.stopPropagation(); alert(lang === 'VN' ? 'Mở tệp tin thông tin chi tiết nhiệm vụ và mô tả thiết kế đầy đủ...' : 'Detailed project handbook files extracted.'); }}
                                className="w-full py-2 px-2.5 text-center text-xs font-bold border border-border-primary hover:border-purple-600/35 hover:bg-bg-primary text-text-primary rounded-xl transition-all cursor-pointer active:scale-95"
                              >
                                {lang === 'VN' ? 'Chi Tiết Việc Làm' : 'View Job'}
                              </button>
                              <button
                                onClick={(e) => handleApplyJobClick(job, e)}
                                className="w-full py-2 px-2.5 text-center text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-xl transition-all cursor-pointer active:scale-95 shadow-sm"
                              >
                                {lang === 'VN' ? 'Đăng Ký Làm' : 'Apply Job'}
                              </button>
                            </div>

                          </div>

                        </motion.div>
                      ))}
                    </div>
                  )}
                </motion.div>

              )}
            </div>

          </div>

        </div>

      </main>

      {/* ── INTERACTIVE DIALOG: ESCROW DIGITAL ASSETS CHECKOUT SIMULATOR ── */}
      <AnimatePresence>
        {selectedEscrowProduct && (
          <div id="escrow-modal-overlay" className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => { if (!isProcessingTx) setSelectedEscrowProduct(null); }}
              className="absolute inset-0 bg-black/55 backdrop-blur-sm"
            />

            {/* Content Container */}
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative bg-bg-card border border-border-primary w-full max-w-lg rounded-3xl p-6 sm:p-8 shadow-2xl overflow-hidden select-none"
            >
              
              <div className="flex justify-between items-start pb-4 border-b border-border-primary mb-5">
                <div className="flex items-center gap-2">
                  <LogoSVG className="w-6 h-6 text-brand-cobalt" />
                  <h3 className="text-base font-extrabold tracking-tight text-text-primary uppercase" style={{ fontFamily: 'var(--font-heading)' }}>
                    {lang === 'VN' ? 'Ký Quỹ Smart Contract' : 'Escrow Contract Order'}
                  </h3>
                </div>
                {!isProcessingTx && (
                  <button 
                    onClick={() => setSelectedEscrowProduct(null)}
                    className="p-1 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-secondary transition-all cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Order summary block */}
              <div className="bg-bg-secondary rounded-2xl p-4 mb-5 border border-border-primary/75 space-y-3">
                <div className="flex items-start gap-4">
                  <img src={selectedEscrowProduct.image} alt={selectedEscrowProduct.title} className="w-14 h-14 rounded-xl object-cover shrink-0" referrerPolicy="no-referrer" />
                  <div>
                    <span className="text-[9px] uppercase font-extrabold tracking-widest text-[#0052FF] block leading-none">{selectedEscrowProduct.categoryVN}</span>
                    <h4 className="text-xs font-bold text-text-primary mt-1.5 leading-snug">
                      {lang === 'VN' ? selectedEscrowProduct.titleVN : selectedEscrowProduct.title}
                    </h4>
                    <span className="text-[10px] text-text-muted block mt-0.5">By {selectedEscrowProduct.sellerName}</span>
                  </div>
                </div>

                <div className="h-px bg-border-primary/50 w-full" />

                <div className="flex justify-between items-baseline pt-1">
                  <span className="text-xs text-text-muted">{lang === 'VN' ? 'Tổng số tiền ký quỹ' : 'Escrow Total Locked'}</span>
                  <div className="text-right">
                    <span className="text-sm font-extrabold text-text-primary block">${selectedEscrowProduct.priceUSD}</span>
                    <span className="text-[11px] font-mono font-bold text-brand-cobalt block">{selectedEscrowProduct.priceAVAX} AVAX</span>
                  </div>
                </div>
              </div>

              {/* 4-Step Escrow Ledger Animation Loop */}
              <div className="space-y-3.5 mb-6">
                
                {/* Step 1 */}
                <div className={`p-3 rounded-xl border flex items-center justify-between transition-all ${
                  paymentStep === 1 
                    ? 'bg-brand-cobalt/5 border-brand-cobalt/35 text-brand-cobalt' 
                    : (paymentStep > 1 ? 'bg-emerald-500/5 border-emerald-500/15 text-emerald-500' : 'bg-bg-primary/50 border-border-primary/40 text-text-muted')
                }`}>
                  <div className="flex items-center gap-3">
                    <div className="w-6 h-6 rounded-md bg-current/10 flex items-center justify-center font-mono text-[10px] font-bold">1</div>
                    <div>
                      <span className="text-xs font-bold block leading-none">{lang === 'VN' ? 'Thiết lập Ký Quỹ Đa ký' : 'Init Escrow Agreement'}</span>
                      <span className="text-[9.5px] opacity-75 mt-1 block">{lang === 'VN' ? 'Khởi tạo ví rào trên chuỗi Avalanche' : 'Bind secure multisig terms'}</span>
                    </div>
                  </div>
                  {paymentStep > 1 ? <Check className="w-4 h-4" /> : <div className="w-1.5 h-1.5 rounded-full bg-current animate-ping" />}
                </div>

                {/* Step 2 */}
                <div className={`p-3 rounded-xl border flex items-center justify-between transition-all ${
                  paymentStep === 2 
                    ? 'bg-brand-cobalt/5 border-brand-cobalt/35 text-brand-cobalt' 
                    : (paymentStep > 2 ? 'bg-emerald-500/5 border-emerald-500/15 text-emerald-500' : 'bg-bg-primary/50 border-border-primary/40 text-text-muted')
                }`}>
                  <div className="flex items-center gap-3">
                    <div className="w-6 h-6 rounded-md bg-current/10 flex items-center justify-center font-mono text-[10px] font-bold">2</div>
                    <div>
                      <span className="text-xs font-bold block leading-none">{lang === 'VN' ? 'Khóa Đặt cọc quỹ (AVAX)' : 'Lock Collateral (Gas Included)'}</span>
                      <span className="text-[9.5px] opacity-75 mt-1 block">{lang === 'VN' ? 'Ví Web3 chuyển lệnh khóa tài sản bảo đảm' : 'Transfer tokens securely into multi-sig lock'}</span>
                    </div>
                  </div>
                  {paymentStep > 2 ? <Check className="w-4 h-4" /> : (paymentStep === 2 ? <div className="w-3.5 h-3.5 border-2 border-brand-cobalt/20 border-t-brand-cobalt rounded-full animate-spin" /> : null)}
                </div>

                {/* Step 3 */}
                <div className={`p-3 rounded-xl border flex items-center justify-between transition-all ${
                  paymentStep === 3 
                    ? 'bg-brand-cobalt/5 border-brand-cobalt/35 text-brand-cobalt' 
                    : (paymentStep > 3 ? 'bg-emerald-500/5 border-emerald-500/15 text-emerald-500' : 'bg-bg-primary/50 border-border-primary/40 text-text-muted')
                }`}>
                  <div className="flex items-center gap-3">
                    <div className="w-6 h-6 rounded-md bg-current/10 flex items-center justify-center font-mono text-[10px] font-bold">3</div>
                    <div>
                      <span className="text-xs font-bold block leading-none">{lang === 'VN' ? 'Tạo Token Fingerprint ERC-721' : 'Tokenizer Content Fingerprint'}</span>
                      <span className="text-[9.5px] opacity-75 mt-1 block">{lang === 'VN' ? 'Mint và liên kết IPFS Asset vào tài sản' : 'Bind digital copyright NFT index for transfer'}</span>
                    </div>
                  </div>
                  {paymentStep > 3 ? <Check className="w-4 h-4" /> : (paymentStep === 3 ? <div className="w-3.5 h-3.5 border-2 border-brand-cobalt/20 border-t-brand-cobalt rounded-full animate-spin" /> : null)}
                </div>

                {/* Step 4 */}
                <div className={`p-3 rounded-xl border flex items-center justify-between transition-all ${
                  paymentStep === 4 
                    ? 'bg-emerald-500/5 border-emerald-500/20 text-emerald-500' 
                    : 'bg-bg-primary/50 border-border-primary/40 text-text-muted'
                }`}>
                  <div className="flex items-center gap-3">
                    <div className="w-6 h-6 rounded-md bg-current/10 flex items-center justify-center font-mono text-[10px] font-bold">4</div>
                    <div>
                      <span className="text-xs font-bold block leading-none">{lang === 'VN' ? 'Thanh toán Hoàn Tất • Có thể Tải Về' : 'Escrow Secured Successfully • Instant Access'}</span>
                      <span className="text-[9.5px] opacity-75 mt-1 block">{lang === 'VN' ? 'Đã cấp chứng chỉ quyền sở hữu vĩnh viễn' : 'IPFS download link unlocked on-chain'}</span>
                    </div>
                  </div>
                  {paymentStep === 4 ? <CheckCircle2 className="w-4 h-4 text-emerald-500 fill-emerald-500/10" /> : null}
                </div>

              </div>

              {/* Action Operations inside modal */}
              <div className="space-y-3">
                {paymentStep === 1 && (
                  <>
                    <button
                      onClick={executePaymentSimulation}
                      className="w-full py-3.5 bg-brand-cobalt hover:bg-[#0042D0] text-white font-bold text-sm rounded-xl transition-all cursor-pointer active:scale-98 flex items-center justify-center gap-2 shadow-lg shadow-[#0052FF]/10"
                    >
                      <Lock className="w-4 h-4" />
                      <span>{lang === 'VN' ? 'Ký Quỹ Ngay bằng ví liên kết' : 'Confirm & Execute Escrow Smart Contract'}</span>
                    </button>
                    <p className="text-[10px] text-text-muted text-center leading-relaxed">
                      {lang === 'VN' 
                        ? 'Lưu ý: Thao tác giả lập ký quỹ này sẽ gửi tín hiệu minh họa hoàn toàn an toàn tới ví của bạn.' 
                        : 'Note: Executing simulated order signs custom milestone variables safely to local memory ledger.'}
                    </p>
                  </>
                )}

                {isProcessingTx && (
                  <div className="bg-bg-secondary p-3 rounded-2xl border border-border-primary/80 flex items-center gap-3">
                    <div className="w-4 h-4 border-2 border-brand-cobalt border-t-transparent rounded-full animate-spin shrink-0" />
                    <span className="text-xs text-text-muted">
                      {lang === 'VN' 
                        ? 'Đang phát sóng giao dịch tới dApp Node Avalanche, vui lòng không tắt cửa sổ...' 
                        : 'Broadcasting transactions payload to Avalanche validator node...'}
                    </span>
                  </div>
                )}

                {paymentStep === 4 && (
                  <div className="space-y-3.5">
                    <div className="bg-emerald-500/5 border border-emerald-500/15 rounded-2xl p-3 text-center">
                      <span className="text-xs font-bold text-emerald-500 block">✓ {lang === 'VN' ? 'KÝ QUỸ THÀNH CÔNG!' : 'ESCROW DEPOSITED SUCCESSFULLY!'}</span>
                      <div className="text-[10px] text-text-muted mt-2 select-text font-mono">TxHash: {txHash}</div>
                    </div>
                    
                    <button
                      onClick={() => setSelectedEscrowProduct(null)}
                      className="w-full py-3 bg-bg-secondary hover:bg-bg-primary text-text-primary border border-border-primary font-bold text-xs rounded-xl transition-all cursor-pointer text-center"
                    >
                      {lang === 'VN' ? 'Đóng hội thoại' : 'Close and Access Asset Files'}
                    </button>
                  </div>
                )}
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── INTERACTIVE DIALOG: JOB BOARD APPLY SLIDEOVER ── */}
      <AnimatePresence>
        {selectedEscrowJob && (
          <div id="job-modal-overlay" className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => { if (!isProcessingTx) setSelectedEscrowJob(null); }}
              className="absolute inset-0 bg-black/55 backdrop-blur-sm"
            />

            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative bg-bg-card border border-border-primary w-full max-w-lg rounded-3xl p-6 sm:p-8 shadow-2xl overflow-hidden select-none"
            >
              
              <div className="flex justify-between items-start pb-4 border-b border-border-primary mb-5">
                <div className="flex items-center gap-2">
                  <CyberSparkleSVG className="w-5 h-5 animate-pulse" />
                  <h3 className="text-base font-extrabold tracking-tight text-text-primary uppercase" style={{ fontFamily: 'var(--font-heading)' }}>
                    {lang === 'VN' ? 'ĐĂNG KÝ NHẬN VIỆC LÀM / DỰ ÁN (AI MATCHED)' : 'Submit Freelancer Pitch'}
                  </h3>
                </div>
                {!isProcessingTx && (
                  <button 
                    onClick={() => setSelectedEscrowJob(null)}
                    className="p-1 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-secondary transition-all cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Job summary info */}
              <div className="bg-bg-secondary rounded-2xl p-4 mb-4 border border-border-primary select-none text-left">
                <span className="text-[10px] font-extrabold uppercase text-purple-600 block leading-none">{selectedEscrowJob.buyerName}</span>
                <h4 className="text-xs font-bold text-text-primary mt-1.5 leading-snug">
                  {lang === 'VN' ? selectedEscrowJob.titleVN : selectedEscrowJob.title}
                </h4>
                <div className="flex items-center gap-3 mt-2 text-[10.5px] text-text-muted font-bold block">
                  <span>{lang === 'VN' ? 'Ngân sách ký quỹ: ' : 'Escrow budget: '} <strong className="text-text-primary">${selectedEscrowJob.budgetUSD}</strong></span>
                  <span>•</span>
                  <span>{selectedEscrowJob.budgetCrypto}</span>
                </div>
              </div>

              {/* Submit cover letter text component */}
              <div className="space-y-2 mb-5">
                <label className="text-[10px] text-text-muted uppercase font-extrabold tracking-widest block text-left">
                  {lang === 'VN' ? 'Đề xuất giá & Thư ứng lý thuyết' : 'Your Freelance Pitch & Delivery Plan'}
                </label>
                <textarea
                  value={applyCoverLetter}
                  onChange={(e) => setApplyCoverLetter(e.target.value)}
                  rows={4}
                  className="w-full bg-bg-secondary border border-border-primary rounded-xl p-3 text-xs text-text-primary focus:outline-none focus:border-purple-600 font-medium"
                />
              </div>

              {/* Match Score Gauge indicator */}
              <div className="mb-6 p-3 bg-purple-600/5 rounded-2xl border border-purple-600/15 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CyberSparkleSVG className="w-4 h-4 shrink-0" />
                  <div>
                    <span className="text-xs font-bold text-text-primary block">{lang === 'VN' ? 'Chuẩn Hóa Kỹ Năng AI' : 'AI Capability Fit Score'}</span>
                    <span className="text-[10px] text-text-muted">{lang === 'VN' ? 'Thư đề xuất phù hợp chặt chẽ với thông số dự án' : 'Capability validated on public GitHub / on-chain history.'}</span>
                  </div>
                </div>
                <div className="bg-purple-600 text-white font-extrabold px-3 py-1.5 rounded-xl text-xs">
                  {selectedEscrowJob.aiMatchScore}% Match
                </div>
              </div>

              {/* CTA Submission Actions */}
              <div className="space-y-3">
                {applySuccess ? (
                  <div className="p-3 bg-emerald-500/5 border border-emerald-500/15 rounded-2xl text-center">
                    <span className="text-xs font-bold text-emerald-500 block">✓ {lang === 'VN' ? 'ĐĂNG KÝ NHẬN VIỆC THÀNH CÔNG!' : 'APPLICATION SUBMITTED SECURELY!'}</span>
                    <span className="text-[10px] text-text-muted block mt-1">
                      {lang === 'VN' 
                        ? 'Bộ máy AI đã tự động phân tích và đưa thông tin ví của bạn lên vị trí đề xuất hàng đầu cho đối tác yêu cầu việc làm này.' 
                        : 'Your matching certificate is registered. Buyer has been notified to set up smart contract escrow.'}
                    </span>
                  </div>
                ) : (
                  <>
                    <button
                      onClick={executeApplySimulation}
                      className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl active:scale-95 transition-all text-center flex items-center justify-center gap-2 cursor-pointer"
                      disabled={isProcessingTx}
                    >
                      {isProcessingTx ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin font-bold" />
                          <span>{lang === 'VN' ? 'Đang gửi qua dApp...' : 'Indexing submission...'}</span>
                        </>
                      ) : (
                        <>
                          <Briefcase className="w-3.5 h-3.5" />
                          <span>{lang === 'VN' ? 'Xác nhận Nộp Đơn Qua AI Matching' : 'Apply for this Job'}</span>
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => setSelectedEscrowJob(null)}
                      className="w-full py-2.5 bg-bg-secondary hover:bg-bg-primary text-text-primary border border-border-primary font-bold text-xs rounded-xl active:scale-95 transition-all text-center cursor-pointer"
                    >
                      {lang === 'VN' ? 'Hủy' : 'Cancel'}
                    </button>
                  </>
                )}
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── FOOTER RETAINING ALL BRAND AFFILIATES ── */}
      <footer className="border-t border-border-primary py-8 bg-bg-secondary mt-16 text-center select-none">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 text-xs text-text-muted space-y-3">
          <div className="flex justify-center items-center gap-2.5">
            <LogoSVG className="w-5 h-5 text-brand-cobalt" />
            <span className="font-extrabold text-text-primary">Prova Inc.</span>
          </div>
          <p>
            {lang === 'VN' 
              ? 'Nền tảng giao dịch tài sản chuyển nhượng và thuê khoán phi tập trung hàng đầu châu Á.' 
              : 'The premium security-audited decentralized workspace on Avalanche blockchain infrastructure.'}
          </p>
          <div className="text-[11px] text-text-muted">
            © 2026 Prova. All rights reserved. Secured by Avalanche & OpenZeppelin Smart Contracts.
          </div>
        </div>
      </footer>

    </div>
  );
}
