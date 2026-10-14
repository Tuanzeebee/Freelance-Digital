"use client";

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Sparkles, 
  Star, 
  Heart, 
  Info, 
  ChevronDown,
  UserCheck,
  Award,
} from 'lucide-react';
import ProfileView, { FreelancerProfileData } from '../workspace/ProfileView';
import { formatVND } from '../../../lib/format';
import type { Job } from '../../../lib/jobs';

interface ClientAIMatchingViewProps {
  lang: 'VN' | 'EN';
  /** The job just published; matching itself is wired in Task 18. */
  job?: Job;
  onEditJob: () => void;
  theme: 'light' | 'dark';
}

interface FreelancerMatchItem extends FreelancerProfileData {
  reviewsCount: number;
  color: string;
  avatarInitials: string;
}

export default function ClientAIMatchingView({ lang, job, onEditJob, theme }: ClientAIMatchingViewProps) {
  const isVN = lang === 'VN';

  // Fallback defaults matching mockup exactly
  const title = job?.title || (isVN ? "Thiết kế landing page cho ứng dụng AI" : "Design landing page for AI application");
  const budget = job?.budget_max_vnd
    ? job.budget_min_vnd === job.budget_max_vnd
      ? formatVND(job.budget_min_vnd)
      : `${formatVND(job.budget_min_vnd)} - ${formatVND(job.budget_max_vnd)}`
    : "300 - 500 USDC";
  const duration = job?.duration_days ? `${job.duration_days} ${isVN ? 'ngày' : 'days'}` : "5 - 7 ngày";
  const category = job?.category || (isVN ? "Thiết kế & Đồ họa" : "Design & Creative");
  const skills = job?.skills?.length ? job.skills : ["UI/UX Design", "Figma", "Landing Page"];

  // States
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [selectedFreelancer, setSelectedFreelancer] = useState<FreelancerMatchItem | null>(null);
  const [initialProfileTab, setInitialProfileTab] = useState<'overview' | 'portfolio'>('overview');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [showMoreMatches, setShowMoreMatches] = useState(false);

  // Smooth loading animation for the AI progress bar
  useEffect(() => {
    const interval = setInterval(() => {
      setAnalysisProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          return 100;
        }
        return prev + 5;
      });
    }, 40);
    return () => clearInterval(interval);
  }, []);

  const t = {
    VN: {
      title: "AI Matching Engine",
      desc: "AI đã phân tích yêu cầu và tìm thấy những freelancer phù hợp nhất cho dự án của bạn.",
      projectInfoCard: "Thông tin dự án",
      budget: "Ngân sách",
      time: "Thời gian",
      cat: "Danh mục",
      skillsReq: "Kỹ năng yêu cầu",
      viewDetails: "Xem chi tiết job",
      
      aiAnalysis: "AI Phân tích",
      analyzedPool: "Đã phân tích 128 freelancer",
      foundMatches: "Tìm thấy 12 freelancer phù hợp",
      avgAccuracy: "Độ chính xác trung bình: 92%",
      completed: "Hoàn thành",
      
      topMatches: "Top freelancer phù hợp",
      viewAllBtn: "Tất cả (12) →",
      matchScore: "độ phù hợp",
      completedPrj: "Đã hoàn thành",
      projectsCount: "dự án",
      hourlyRate: "USDC/giờ",
      viewProfile: "Xem hồ sơ",
      
      moreGigs: "Xem tất cả 12 gợi ý",
      notSatisfied: "Không tìm thấy phù hợp? Chỉnh sửa yêu cầu để AI tìm kiếm tốt hơn",
      editJobBtn: "Chỉnh sửa job",
      
      profileModal: {
        title: "Hồ sơ năng lực",
        close: "Đóng",
        matchingAnalysis: "Phân tích độ phù hợp từ AI",
        skills: "Kỹ năng nổi bật",
        verified: "Tài khoản đã xác minh thông tin cá nhân",
        hire: "Mời hợp tác",
        bio: "Tiểu sử & Kinh nghiệm"
      }
    },
    EN: {
      title: "AI Matching Engine",
      desc: "AI has parsed your requirements and located the top matching freelancers for your project.",
      projectInfoCard: "Project Information",
      budget: "Budget",
      time: "Timeline",
      cat: "Category",
      skillsReq: "Skills Required",
      viewDetails: "View job details",
      
      aiAnalysis: "AI Analysis",
      analyzedPool: "Analyzed 128 freelancers",
      foundMatches: "Found 12 matching candidates",
      avgAccuracy: "Average match accuracy: 92%",
      completed: "Completed",
      
      topMatches: "Top Matching Freelancers",
      viewAllBtn: "All (12) →",
      matchScore: "match score",
      completedPrj: "Completed",
      projectsCount: "projects",
      hourlyRate: "USDC/hr",
      viewProfile: "View Profile",
      
      moreGigs: "View all 12 recommendations",
      notSatisfied: "Not satisfied? Refine your job specifications to help AI find better matches",
      editJobBtn: "Edit job",
      
      profileModal: {
        title: "Freelancer Profile",
        close: "Close",
        matchingAnalysis: "AI Match breakdown",
        skills: "Core Skills",
        verified: "Identity and Wallet verification verified on-chain",
        hire: "Invite to Project",
        bio: "Bio & Portfolio Case Studies"
      }
    }
  }[lang];

  // Freelancer lists with complete data matching the Freelancer Profile Page & Portfolio
  const initialFreelancers: FreelancerMatchItem[] = [
    {
      id: "minhanh",
      name: "Nguyễn Minh Anh",
      handle: "@minhanh_design",
      role: "Senior UI/UX Designer & Web3 Specialist",
      location: "TP. Hồ Chí Minh, Việt Nam",
      avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80",
      matchScore: 97,
      rating: "4.9",
      reviewsCount: 128,
      hourlyRate: 25,
      completedProjects: 47,
      earnedAvax: "3,450 USDC",
      nftsOwned: 14,
      reputationScore: 98,
      walletAddress: "0x71C...89A2 (Core Wallet)",
      github: "minhanh-ui",
      twitter: "@minhanh_web3",
      portfolioUrl: "https://minhanh.design",
      skills: ["UI/UX Design", "Figma", "Web Design", "Design System", "Landing Page", "Prototyping"],
      color: "from-teal-500 to-emerald-500",
      avatarInitials: "MA",
      bio: isVN 
        ? "Xin chào! Tôi có hơn 5 năm kinh nghiệm thiết kế website và ứng dụng di động cho các startup công nghệ & Web3. Sở trường của tôi là thiết kế landing page chuyển đổi cao, tối giản và hiện đại chuẩn pixel-perfect." 
        : "Hi! I have over 5 years of experience in UI/UX design. Specialized in crafting high-converting, modern and minimalist web landing pages and Web3 dApps.",
      portfolioProjects: [
        {
          id: 'p1',
          title: 'DeFi DEX Lending Interface & Design System',
          type: 'Web3 & Fintech UI/UX',
          tags: ['Figma', 'UI/UX Design', 'Design System'],
          client: {
            name: 'Avalaunch Labs',
            avatar: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=100&auto=format&fit=crop&q=80',
            verified: true,
          },
          date: '15/02/2025',
          value: '1,250 USDC',
          nftId: '#FDAS-2025-00124',
          status: 'completed',
          bgGradient: 'from-blue-600 via-indigo-600 to-purple-600',
        },
        {
          id: 'p2',
          title: 'AI Agent Workspace & Analytics Canvas',
          type: 'AI Tooling & SaaS Design',
          tags: ['Figma', 'Landing Page', 'Prototyping'],
          client: {
            name: 'Nexus Intelligence',
            avatar: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=100&auto=format&fit=crop&q=80',
            verified: true,
          },
          date: '28/01/2025',
          value: '950 USDC',
          nftId: '#FDAS-2025-00289',
          status: 'completed',
          bgGradient: 'from-emerald-500 via-teal-600 to-cyan-600',
        },
        {
          id: 'p3',
          title: 'Avalanche Subnet Staking & Validator Portal',
          type: 'Blockchain Infrastructure UX',
          tags: ['Web Design', 'UI/UX Design'],
          client: {
            name: 'Subnet Capital',
            avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&auto=format&fit=crop&q=80',
            verified: true,
          },
          date: '10/01/2025',
          value: '1,800 USDC',
          nftId: '#FDAS-2025-00341',
          status: 'completed',
          bgGradient: 'from-purple-600 via-pink-600 to-rose-600',
        },
        {
          id: 'p4',
          title: 'Fintech Mobile Banking Onboarding Flow',
          type: 'Mobile UX & Design System',
          tags: ['Figma', 'Prototyping'],
          client: {
            name: 'PayFlow Asia',
            avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&auto=format&fit=crop&q=80',
            verified: true,
          },
          date: '22/12/2024',
          value: '750 USDC',
          nftId: '#FDAS-2024-00412',
          status: 'completed',
          bgGradient: 'from-amber-500 via-orange-600 to-rose-600',
        }
      ]
    },
    {
      id: "hoangnam",
      name: "Lê Hoàng Nam",
      handle: "@hoangnam_dev",
      role: "Senior UI Designer & Webflow Developer",
      location: "Hà Nội, Việt Nam",
      avatarUrl: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=300&auto=format&fit=crop&q=80",
      matchScore: 94,
      rating: "4.8",
      reviewsCount: 86,
      hourlyRate: 22,
      completedProjects: 32,
      earnedAvax: "2,800 USDC",
      nftsOwned: 11,
      reputationScore: 94,
      walletAddress: "0x89D...34B1 (MetaMask)",
      github: "hoangnam-webflow",
      twitter: "@nam_webflow",
      portfolioUrl: "https://namflow.dev",
      skills: ["Figma", "Landing Page", "Webflow", "HTML/CSS", "SEO Optimization"],
      color: "from-blue-500 to-indigo-500",
      avatarInitials: "HN",
      bio: isVN
        ? "Chào bạn! Tôi chuyên phát triển Figma và đồng bộ sang Webflow. Các dự án của tôi luôn cam kết chất lượng chuẩn pixel-perfect, tối ưu SEO và responsive vượt trội."
        : "Hello! I focus on Figma and Webflow frontend alignment. I deliver pixel-perfect responsive layouts with highly robust search optimization.",
      portfolioProjects: [
        {
          id: 'hn-p1',
          title: 'SaaS Marketing Landing Page & Webflow Engine',
          type: 'Webflow CMS & Interactive UI',
          tags: ['Figma', 'Landing Page', 'Webflow'],
          client: {
            name: 'CloudSync Tech',
            avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80',
            verified: true,
          },
          date: '05/02/2025',
          value: '850 USDC',
          nftId: '#FDAS-2025-00198',
          status: 'completed',
          bgGradient: 'from-blue-600 to-cyan-600',
        },
        {
          id: 'hn-p2',
          title: 'NFT Marketplace & Minting DApp UX',
          type: 'Crypto DApp UI',
          tags: ['Figma', 'Webflow'],
          client: {
            name: 'ArtChain Global',
            avatar: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=100&auto=format&fit=crop&q=80',
            verified: true,
          },
          date: '18/01/2025',
          value: '1,400 USDC',
          nftId: '#FDAS-2025-00256',
          status: 'completed',
          bgGradient: 'from-purple-600 to-pink-600',
        },
        {
          id: 'hn-p3',
          title: 'AI Prompting Playground & Interactive UI',
          type: 'AI SaaS Interface',
          tags: ['Landing Page', 'Figma'],
          client: {
            name: 'PromptMatrix',
            avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&auto=format&fit=crop&q=80',
            verified: true,
          },
          date: '02/01/2025',
          value: '1,100 USDC',
          nftId: '#FDAS-2025-00390',
          status: 'completed',
          bgGradient: 'from-emerald-600 to-teal-600',
        }
      ]
    },
    {
      id: "ducminh",
      name: "Phạm Đức Minh",
      handle: "@ducminh_proto",
      role: "Lead Interactive Prototyper & UI Engineer",
      location: "Đà Nẵng, Việt Nam",
      avatarUrl: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=300&auto=format&fit=crop&q=80",
      matchScore: 91,
      rating: "4.9",
      reviewsCount: 64,
      hourlyRate: 20,
      completedProjects: 28,
      earnedAvax: "2,200 USDC",
      nftsOwned: 9,
      reputationScore: 92,
      walletAddress: "0x43F...91E7 (Binance Wallet)",
      github: "ducminh-proto",
      twitter: "@minh_prototypes",
      portfolioUrl: "https://ducminh.dev",
      skills: ["Figma", "UI/UX Design", "Prototyping", "Motion Graphics", "Interaction Design"],
      color: "from-purple-500 to-pink-500",
      avatarInitials: "DM",
      bio: isVN
        ? "Kỹ sư thiết kế đồ họa & tương tác. Tôi có kinh nghiệm sâu trong việc làm hoạt ảnh chuyển động, xây dựng nguyên mẫu (prototyping) chất lượng cao cho các ứng dụng gọi vốn."
        : "Interactive prototype & designer. Highly experienced in responsive design micro-animations and mockups for venture backing.",
      portfolioProjects: [
        {
          id: 'dm-p1',
          title: 'High-Fidelity Mobile App Prototype (Series A Pitch)',
          type: 'Figma Interactive Prototype',
          tags: ['Figma', 'Prototyping', 'UI/UX Design'],
          client: {
            name: 'Ventura Labs',
            avatar: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=100&auto=format&fit=crop&q=80',
            verified: true,
          },
          date: '20/01/2025',
          value: '900 USDC',
          nftId: '#FDAS-2025-00177',
          status: 'completed',
          bgGradient: 'from-purple-600 via-indigo-600 to-blue-600',
        },
        {
          id: 'dm-p2',
          title: '3D Interactive Product Visualizer & WebGL UI',
          type: '3D & Figma Interface',
          tags: ['UI/UX Design', 'Prototyping'],
          client: {
            name: 'Spatial Reality',
            avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80',
            verified: true,
          },
          date: '08/01/2025',
          value: '1,300 USDC',
          nftId: '#FDAS-2025-00305',
          status: 'completed',
          bgGradient: 'from-amber-600 via-rose-600 to-purple-600',
        }
      ]
    }
  ];

  const extraFreelancers: FreelancerMatchItem[] = [
    {
      id: "haituan",
      name: "Trần Hải Tuấn",
      handle: "@haituan_ux",
      role: "Senior Product & SaaS Interface Designer",
      location: "TP. Hồ Chí Minh, Việt Nam",
      avatarUrl: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=300&auto=format&fit=crop&q=80",
      matchScore: 89,
      rating: "4.7",
      reviewsCount: 42,
      hourlyRate: 30,
      completedProjects: 19,
      earnedAvax: "3,100 USDC",
      nftsOwned: 8,
      reputationScore: 90,
      walletAddress: "0x12A...99C3 (Core Wallet)",
      skills: ["Design System", "Figma", "SaaS Dashboard", "B2B UX"],
      color: "from-amber-500 to-rose-500",
      avatarInitials: "HT",
      bio: "Product specialist focused on complex SaaS grids, high-density bento dashboards and structured workspace tools.",
      portfolioProjects: [
        {
          id: 'ht-p1',
          title: 'B2B Logistics Management Dashboard & Design System',
          type: 'SaaS Platform UX',
          tags: ['Design System', 'Figma', 'SaaS Dashboard'],
          client: {
            name: 'LogixOne Global',
            avatar: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=100&auto=format&fit=crop&q=80',
            verified: true,
          },
          date: '14/01/2025',
          value: '1,600 USDC',
          nftId: '#FDAS-2025-00411',
          status: 'completed',
          bgGradient: 'from-blue-600 to-emerald-600',
        }
      ]
    },
    {
      id: "khanhvy",
      name: "Vũ Khánh Vy",
      handle: "@khanhvy_ux",
      role: "Lead UX Researcher & Interaction Architect",
      location: "Hà Nội, Việt Nam",
      avatarUrl: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=300&auto=format&fit=crop&q=80",
      matchScore: 86,
      rating: "5.0",
      reviewsCount: 19,
      hourlyRate: 28,
      completedProjects: 11,
      earnedAvax: "1,950 USDC",
      nftsOwned: 6,
      reputationScore: 88,
      walletAddress: "0x55E...77A1 (MetaMask)",
      skills: ["UX Research", "Figma", "Wireframing", "Usability Testing"],
      color: "from-indigo-500 to-rose-500",
      avatarInitials: "KV",
      bio: "Experienced user experience researcher translating direct metrics and behavioral data into responsive interfaces.",
      portfolioProjects: [
        {
          id: 'kv-p1',
          title: 'E-commerce Checkout Flow Usability Overhaul',
          type: 'UX Research & Wireframing',
          tags: ['UX Research', 'Figma', 'Wireframing'],
          client: {
            name: 'RetailNext',
            avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80',
            verified: true,
          },
          date: '07/02/2025',
          value: '1,050 USDC',
          nftId: '#FDAS-2025-00502',
          status: 'completed',
          bgGradient: 'from-purple-600 to-pink-600',
        }
      ]
    }
  ];

  const displayedFreelancers = showMoreMatches 
    ? [...initialFreelancers, ...extraFreelancers] 
    : initialFreelancers;

  const toggleFavorite = (id: string) => {
    if (favorites.includes(id)) {
      setFavorites(favorites.filter(item => item !== id));
    } else {
      setFavorites([...favorites, id]);
    }
  };

  return (
    <div id="client-ai-matching-view" className="space-y-8">
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/60 dark:border-slate-800/60 pb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
            {t.title}
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-semibold mt-1">
            {t.desc}
          </p>
        </div>

        {/* Balance badge */}
        <div className="flex items-center gap-3">
          <button className="relative p-2 rounded-xl bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </button>
          <div className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl shadow-sm">
            <span className="w-5 h-5 rounded-full bg-blue-600/10 text-blue-600 flex items-center justify-center font-bold text-[10px]">C</span>
            <span className="text-xs font-extrabold text-slate-900 dark:text-white">2,450 USDC</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </div>
      </div>

      {/* CORE GRID LAYOUT */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column (Project Info & AI Progress) */}
        <div className="space-y-6 lg:col-span-1">
          {/* Project Details Card */}
          <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2rem] p-6 space-y-5 shadow-sm">
            <div className="flex justify-between items-start">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                {t.projectInfoCard}
              </h3>
              <span className="px-2.5 py-1 bg-blue-50 dark:bg-blue-900/15 text-blue-600 dark:text-blue-400 rounded-lg text-[10px] font-extrabold">
                {category}
              </span>
            </div>

            <div className="space-y-4">
              <h4 className="text-base font-extrabold text-slate-800 dark:text-slate-100 leading-snug">
                {title}
              </h4>

              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-400">{t.budget}:</span>
                  <span className="font-extrabold text-slate-800 dark:text-slate-200">{budget}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-400">{t.time}:</span>
                  <span className="font-extrabold text-slate-800 dark:text-slate-200">{duration}</span>
                </div>
              </div>

              {/* Skills required list */}
              <div className="space-y-2 pt-2">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest block">
                  {t.skillsReq}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {skills.map((skill) => (
                    <span 
                      key={skill}
                      className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-extrabold rounded-lg"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <button className="w-full py-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/60 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 text-xs font-extrabold transition-all cursor-pointer">
              {t.viewDetails}
            </button>
          </div>

          {/* AI Analysis Card */}
          <div className="bg-gradient-to-br from-blue-50/40 to-indigo-50/20 dark:from-blue-950/20 dark:to-transparent border border-blue-100 dark:border-blue-900/30 rounded-[2rem] p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-blue-600 text-white rounded-lg">
                <Sparkles className="w-4 h-4" />
              </div>
              <span className="text-sm font-extrabold font-heading text-slate-950 dark:text-white uppercase tracking-wider">
                {t.aiAnalysis}
              </span>
            </div>

            <div className="space-y-3 pt-2 text-xs">
              <div className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>
                <span className="font-bold">{t.analyzedPool}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>
                <span className="font-bold">{t.foundMatches}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>
                <span className="font-bold">{t.avgAccuracy}</span>
              </div>
            </div>

            {/* Simulated progress slider bar */}
            <div className="space-y-1.5 pt-4">
              <div className="flex justify-between text-[10px] font-extrabold text-slate-400">
                <span>{t.completed}</span>
                <span className="text-blue-600 dark:text-blue-400 font-extrabold">{analysisProgress}%</span>
              </div>
              <div className="w-full h-2 bg-slate-200/50 dark:bg-slate-800 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-blue-600 to-indigo-500 rounded-full transition-all duration-300"
                  style={{ width: `${analysisProgress}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Top matched freelancers list */}
        <div className="lg:col-span-2 space-y-6">
          <div className="flex justify-between items-center">
            <h3 className="text-base font-extrabold font-heading text-slate-900 dark:text-white">
              {t.topMatches}
            </h3>
            <button 
              onClick={() => setShowMoreMatches(!showMoreMatches)}
              className="text-xs font-extrabold text-blue-600 hover:text-blue-700 dark:text-blue-400 transition-colors"
            >
              {showMoreMatches ? (isVN ? "Thu gọn" : "Show less") : t.viewAllBtn}
            </button>
          </div>

          <div className="space-y-4">
            {displayedFreelancers.map((freelancer, index) => {
              const isFav = favorites.includes(freelancer.id);
              return (
                <motion.div 
                  key={freelancer.id}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.1 }}
                  className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all relative overflow-hidden"
                >
                  {/* Subtle Badge ranking 1, 2, 3 */}
                  <div className="absolute top-0 left-0 w-8 h-8 bg-slate-50 dark:bg-slate-800 flex items-center justify-center rounded-br-2xl text-[10px] font-extrabold text-slate-400 dark:text-slate-500">
                    {index + 1}
                  </div>

                  <div className="flex items-start md:items-center gap-4 pt-2 md:pt-0">
                    {/* Stylized UI Avatar Placeholder (Procedural, no photo!) */}
                    <div className={`w-14 h-14 rounded-full bg-gradient-to-br ${freelancer.color} flex items-center justify-center text-white font-extrabold text-lg shadow-sm border border-white/10 shrink-0`}>
                      {freelancer.avatarInitials}
                    </div>

                    <div className="text-left space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold font-heading text-slate-900 dark:text-white">
                          {freelancer.name}
                        </span>
                        <div className="p-0.5 bg-blue-500/10 text-blue-500 rounded-full">
                          <UserCheck className="w-3.5 h-3.5" />
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/15 text-blue-600 dark:text-blue-400 text-[10px] font-extrabold">
                          {freelancer.matchScore}% {t.matchScore}
                        </span>
                      </div>

                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {freelancer.role}
                      </p>

                      {/* Tags */}
                      <div className="flex flex-wrap gap-1.5 pt-1.5">
                        {(freelancer.skills ?? []).map((skill) => (
                          <span 
                            key={skill}
                            className="px-2 py-0.5 bg-slate-50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 text-[10px] font-bold rounded-lg border border-slate-100 dark:border-slate-800/40"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Rating, rate & Actions */}
                  <div className="flex flex-row md:flex-col items-end justify-between md:justify-center gap-4 shrink-0 border-t md:border-t-0 border-slate-100 dark:border-slate-800/60 pt-4 md:pt-0">
                    <div className="text-left md:text-right">
                      <div className="flex items-center md:justify-end gap-1 text-xs">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        <span className="font-extrabold text-slate-900 dark:text-white">{freelancer.rating}</span>
                        <span className="text-slate-400">({freelancer.reviewsCount})</span>
                      </div>
                      <p className="text-[10px] font-bold text-slate-400 mt-1">
                        <span className="font-extrabold text-slate-900 dark:text-slate-100">${freelancer.hourlyRate}</span> {t.hourlyRate}
                        <span className="mx-1.5">|</span>
                        <span>{t.completedPrj} <span className="font-extrabold text-slate-900 dark:text-slate-100">{freelancer.completedProjects}</span> {t.projectsCount}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => toggleFavorite(freelancer.id)}
                        className={`p-2.5 rounded-xl border transition-all ${
                          isFav 
                            ? 'bg-rose-50 border-rose-200 text-rose-500' 
                            : 'bg-white dark:bg-[#121824] border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-500'
                        }`}
                        title={isVN ? 'Lưu yêu thích' : 'Favorite'}
                      >
                        <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
                      </button>

                      <button 
                        onClick={() => {
                          setSelectedFreelancer(freelancer);
                          setInitialProfileTab('portfolio');
                        }}
                        className="px-3 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-extrabold rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                        title={isVN ? 'Xem portfolio on-chain' : 'View portfolio'}
                      >
                        <Award className="w-3.5 h-3.5 text-amber-500" />
                        <span className="hidden sm:inline">Portfolio</span>
                        <span className="px-1.5 py-0.2 bg-white dark:bg-slate-900 rounded-md text-[10px] font-mono text-slate-600 dark:text-slate-400">
                          {freelancer.portfolioProjects?.length || 4}
                        </span>
                      </button>
                      
                      <button 
                        onClick={() => {
                          setSelectedFreelancer(freelancer);
                          setInitialProfileTab('overview');
                        }}
                        className="px-4 py-2.5 bg-blue-50 dark:bg-blue-900/10 hover:bg-blue-100 dark:hover:bg-blue-900/20 text-blue-600 dark:text-blue-400 text-xs font-extrabold rounded-xl transition-all cursor-pointer"
                      >
                        {t.viewProfile}
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Bottom actions */}
          <div className="space-y-4 pt-2">
            <button 
              onClick={() => setShowMoreMatches(!showMoreMatches)}
              className="w-full py-4 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-extrabold text-slate-700 dark:text-slate-300 transition-all cursor-pointer"
            >
              {t.moreGigs}
            </button>

            {/* Alert bar */}
            <div className="p-4 bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Info className="w-5 h-5 text-blue-500 shrink-0" />
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 text-center sm:text-left leading-normal">
                  {t.notSatisfied}
                </span>
              </div>
              <button 
                onClick={onEditJob}
                className="px-4 py-2 bg-white dark:bg-[#121824] hover:bg-slate-50 border border-slate-200 dark:border-slate-700/80 text-xs font-extrabold rounded-xl text-slate-800 dark:text-slate-200 cursor-pointer shadow-sm shrink-0 transition-transform active:scale-95"
              >
                {t.editJobBtn}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* FULL FREELANCER PROFILE VIEW (Identical to Freelancer's Profile Page + Full On-Chain Portfolio) */}
      <AnimatePresence>
        {selectedFreelancer && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[120] bg-bg-primary overflow-y-auto flex flex-col"
          >
            {/* Embedded Profile View */}
            <ProfileView
              lang={lang}
              theme={theme}
              profileData={selectedFreelancer}
              isClientViewing={true}
              initialTab={initialProfileTab}
              onClose={() => setSelectedFreelancer(null)}
              onBack={() => setSelectedFreelancer(null)}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
