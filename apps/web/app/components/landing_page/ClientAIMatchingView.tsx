"use client";

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Sparkles, 
  ChevronRight, 
  CheckCircle2, 
  Star, 
  Heart, 
  Info, 
  Search, 
  SlidersHorizontal,
  ChevronDown,
  ArrowRight,
  ShieldCheck,
  UserCheck,
  BookOpen,
  DollarSign,
  X,
  FileText
} from 'lucide-react';

interface ClientAIMatchingViewProps {
  lang: 'VN' | 'EN';
  projectData?: {
    title: string;
    category: string;
    budget: string;
    duration: string;
    skills: string[];
  };
  onEditJob: () => void;
  theme: 'light' | 'dark';
}

interface FreelancerProfile {
  id: string;
  name: string;
  role: string;
  matchScore: number;
  rating: string;
  reviewsCount: number;
  hourlyRate: number;
  completedProjects: number;
  skills: string[];
  color: string;
  avatarInitials: string;
  bio: string;
}

export default function ClientAIMatchingView({ lang, projectData, onEditJob, theme }: ClientAIMatchingViewProps) {
  const isVN = lang === 'VN';

  // Fallback defaults matching mockup exactly
  const title = projectData?.title || (isVN ? "Thiết kế landing page cho ứng dụng AI" : "Design landing page for AI application");
  const budget = projectData?.budget || "300 - 500 USDC";
  const duration = projectData?.duration || "5 - 7 ngày";
  const category = projectData?.category || (isVN ? "Thiết kế & Đồ họa" : "Design & Creative");
  const skills = projectData?.skills || ["UI/UX Design", "Figma", "Landing Page"];

  // States
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [selectedFreelancer, setSelectedFreelancer] = useState<FreelancerProfile | null>(null);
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

  // Freelancer lists (mocked matching image text, procedurally styled, no photographs!)
  const initialFreelancers = [
    {
      id: "minhanh",
      name: "Nguyễn Minh Anh",
      role: "UI/UX Designer",
      matchScore: 97,
      rating: "4.9",
      reviewsCount: 128,
      hourlyRate: 25,
      completedProjects: 47,
      skills: ["Figma", "UI/UX Design", "Web Design"],
      color: "from-teal-500 to-emerald-500",
      avatarInitials: "MA",
      bio: isVN 
        ? "Xin chào! Tôi có hơn 5 năm kinh nghiệm thiết kế website và ứng dụng di động cho các startup công nghệ. Sở trường của tôi là thiết kế landing page chuyển đổi cao, tối giản và hiện đại." 
        : "Hi! I have over 5 years of experience in UI/UX design. Specialized in crafting high-converting, modern and minimalist web landing pages."
    },
    {
      id: "hoangnam",
      name: "Lê Hoàng Nam",
      role: "UI/UX Designer",
      matchScore: 94,
      rating: "4.8",
      reviewsCount: 86,
      hourlyRate: 22,
      completedProjects: 32,
      skills: ["Figma", "Landing Page", "Webflow"],
      color: "from-blue-500 to-indigo-500",
      avatarInitials: "HN",
      bio: isVN
        ? "Chào bạn! Tôi chuyên phát triển Figma và đồng bộ sang Webflow. Các dự án của tôi luôn cam kết chất lượng chuẩn pixel-perfect, tối ưu SEO và responsive vượt trội."
        : "Hello! I focus on Figma and Webflow frontend alignment. I deliver pixel-perfect responsive layouts with highly robust search optimization."
    },
    {
      id: "ducminh",
      name: "Phạm Đức Minh",
      role: "UI/UX Designer",
      matchScore: 91,
      rating: "4.9",
      reviewsCount: 64,
      hourlyRate: 20,
      completedProjects: 28,
      skills: ["Figma", "UI/UX Design", "Prototyping"],
      color: "from-purple-500 to-pink-500",
      avatarInitials: "DM",
      bio: isVN
        ? "Kỹ sư thiết kế đồ họa & tương tác. Tôi có kinh nghiệm sâu trong việc làm hoạt ảnh chuyển động, xây dựng nguyên mẫu (prototyping) chất lượng cao để gọi vốn."
        : "Interactive prototype & designer. Highly experienced in responsive design micro-animations and mockups for venture backing."
    }
  ];

  const extraFreelancers = [
    {
      id: "haituan",
      name: "Trần Hải Tuấn",
      role: "Product Designer",
      matchScore: 89,
      rating: "4.7",
      reviewsCount: 42,
      hourlyRate: 30,
      completedProjects: 19,
      skills: ["Design System", "Figma", "SaaS Dashboard"],
      color: "from-amber-500 to-rose-500",
      avatarInitials: "HT",
      bio: "Product specialist focused on complex SaaS grids and structured workspace tools."
    },
    {
      id: "khanhvy",
      name: "Vũ Khánh Vy",
      role: "UI/UX Architect",
      matchScore: 86,
      rating: "5.0",
      reviewsCount: 19,
      hourlyRate: 28,
      completedProjects: 11,
      skills: ["UX Research", "Figma", "Wireframing"],
      color: "from-indigo-500 to-rose-500",
      avatarInitials: "KV",
      bio: "Experienced user experience researcher translating direct metrics into responsive interfaces."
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
          <h1 className="text-2xl md:text-3xl font-black font-heading tracking-tight text-slate-900 dark:text-white">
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
            <span className="text-xs font-black text-slate-900 dark:text-white">2,450 USDC</span>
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
              <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                {t.projectInfoCard}
              </h3>
              <span className="px-2.5 py-1 bg-blue-50 dark:bg-blue-900/15 text-blue-600 dark:text-blue-400 rounded-lg text-[10px] font-black">
                {category}
              </span>
            </div>

            <div className="space-y-4">
              <h4 className="text-base font-black text-slate-800 dark:text-slate-100 leading-snug">
                {title}
              </h4>

              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-400">{t.budget}:</span>
                  <span className="font-black text-slate-800 dark:text-slate-200">{budget}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-400">{t.time}:</span>
                  <span className="font-black text-slate-800 dark:text-slate-200">{duration}</span>
                </div>
              </div>

              {/* Skills required list */}
              <div className="space-y-2 pt-2">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
                  {t.skillsReq}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {skills.map((skill) => (
                    <span 
                      key={skill}
                      className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-black rounded-lg"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <button className="w-full py-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/60 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 text-xs font-black transition-all cursor-pointer">
              {t.viewDetails}
            </button>
          </div>

          {/* AI Analysis Card */}
          <div className="bg-gradient-to-br from-blue-50/40 to-indigo-50/20 dark:from-blue-950/20 dark:to-transparent border border-blue-100 dark:border-blue-900/30 rounded-[2rem] p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-blue-600 text-white rounded-lg">
                <Sparkles className="w-4 h-4" />
              </div>
              <span className="text-sm font-black font-heading text-slate-950 dark:text-white uppercase tracking-wider">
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
              <div className="flex justify-between text-[10px] font-black text-slate-400">
                <span>{t.completed}</span>
                <span className="text-blue-600 dark:text-blue-400 font-black">{analysisProgress}%</span>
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
            <h3 className="text-base font-black font-heading text-slate-900 dark:text-white">
              {t.topMatches}
            </h3>
            <button 
              onClick={() => setShowMoreMatches(!showMoreMatches)}
              className="text-xs font-black text-blue-600 hover:text-blue-700 dark:text-blue-400 transition-colors"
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
                  <div className="absolute top-0 left-0 w-8 h-8 bg-slate-50 dark:bg-slate-800 flex items-center justify-center rounded-br-2xl text-[10px] font-black text-slate-400 dark:text-slate-500">
                    {index + 1}
                  </div>

                  <div className="flex items-start md:items-center gap-4 pt-2 md:pt-0">
                    {/* Stylized UI Avatar Placeholder (Procedural, no photo!) */}
                    <div className={`w-14 h-14 rounded-full bg-gradient-to-br ${freelancer.color} flex items-center justify-center text-white font-black text-lg shadow-sm border border-white/10 shrink-0`}>
                      {freelancer.avatarInitials}
                    </div>

                    <div className="text-left space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black font-heading text-slate-900 dark:text-white">
                          {freelancer.name}
                        </span>
                        <div className="p-0.5 bg-blue-500/10 text-blue-500 rounded-full">
                          <UserCheck className="w-3.5 h-3.5" />
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/15 text-blue-600 dark:text-blue-400 text-[10px] font-black">
                          {freelancer.matchScore}% {t.matchScore}
                        </span>
                      </div>

                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {freelancer.role}
                      </p>

                      {/* Tags */}
                      <div className="flex flex-wrap gap-1.5 pt-1.5">
                        {freelancer.skills.map((skill) => (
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
                        <span className="font-black text-slate-900 dark:text-white">{freelancer.rating}</span>
                        <span className="text-slate-400">({freelancer.reviewsCount})</span>
                      </div>
                      <p className="text-[10px] font-bold text-slate-400 mt-1">
                        <span className="font-black text-slate-900 dark:text-slate-100">${freelancer.hourlyRate}</span> {t.hourlyRate}
                        <span className="mx-1.5">|</span>
                        <span>{t.completedPrj} <span className="font-black text-slate-900 dark:text-slate-100">{freelancer.completedProjects}</span> {t.projectsCount}</span>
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
                      >
                        <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
                      </button>
                      
                      <button 
                        onClick={() => setSelectedFreelancer(freelancer)}
                        className="px-4 py-2.5 bg-blue-50 dark:bg-blue-900/10 hover:bg-blue-100 dark:hover:bg-blue-900/20 text-blue-600 dark:text-blue-400 text-xs font-black rounded-xl transition-all cursor-pointer"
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
              className="w-full py-4 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-black text-slate-700 dark:text-slate-300 transition-all cursor-pointer"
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
                className="px-4 py-2 bg-white dark:bg-[#121824] hover:bg-slate-50 border border-slate-200 dark:border-slate-700/80 text-xs font-black rounded-xl text-slate-800 dark:text-slate-200 cursor-pointer shadow-sm shrink-0 transition-transform active:scale-95"
              >
                {t.editJobBtn}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* DETAIL MODAL (High Fidelity modal showing detailed stats) */}
      <AnimatePresence>
        {selectedFreelancer && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 max-w-2xl w-full rounded-[2.5rem] p-6 md:p-8 shadow-2xl relative overflow-y-auto max-h-[90vh]"
            >
              <button 
                onClick={() => setSelectedFreelancer(null)}
                className="absolute top-6 right-6 p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="space-y-6">
                <div className="flex items-center gap-4">
                  <div className={`w-16 h-16 rounded-full bg-gradient-to-br ${selectedFreelancer.color} flex items-center justify-center text-white font-black text-xl`}>
                    {selectedFreelancer.avatarInitials}
                  </div>
                  <div className="text-left">
                    <div className="flex items-center gap-2">
                      <h3 className="text-xl font-black text-slate-900 dark:text-white font-heading">
                        {selectedFreelancer.name}
                      </h3>
                      <div className="p-0.5 bg-blue-500/10 text-blue-500 rounded-full">
                        <UserCheck className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <p className="text-sm font-bold text-slate-500 dark:text-slate-400">{selectedFreelancer.role}</p>
                    <div className="flex items-center gap-1.5 text-xs text-amber-500 mt-1">
                      <Star className="w-3.5 h-3.5 fill-amber-400" />
                      <span className="font-black text-slate-950 dark:text-white">{selectedFreelancer.rating}</span>
                      <span className="text-slate-400">({selectedFreelancer.reviewsCount} {isVN ? 'đánh giá' : 'reviews'})</span>
                    </div>
                  </div>
                </div>

                {/* AI Score breakdown */}
                <div className="p-4 bg-gradient-to-r from-blue-500/10 to-indigo-500/5 dark:from-blue-950/20 dark:to-transparent rounded-2xl border border-blue-100 dark:border-blue-900/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-blue-600 dark:text-blue-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" /> {t.profileModal.matchingAnalysis}
                    </span>
                    <span className="text-xs font-black text-blue-600 dark:text-blue-400">{selectedFreelancer.matchScore}% Match</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200/50 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-600 rounded-full" style={{ width: `${selectedFreelancer.matchScore}%` }}></div>
                  </div>
                  <p className="text-[10px] font-bold text-slate-500 leading-relaxed">
                    {isVN 
                      ? `Ứng viên có kỹ năng phù hợp 100% với yêu cầu dự án của bạn. Đã từng hoàn thành ${selectedFreelancer.completedProjects} dự án tương tự trên blockchain với tỷ lệ đánh giá xuất sắc.`
                      : `Candidate skill set aligns 100% with your core project parameters. Over ${selectedFreelancer.completedProjects} similar projects completed on-chain with exceptional client feedback.`}
                  </p>
                </div>

                {/* Bio */}
                <div className="space-y-2 text-left">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    {t.profileModal.bio}
                  </h4>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-400 leading-relaxed">
                    {selectedFreelancer.bio}
                  </p>
                </div>

                {/* Skills */}
                <div className="space-y-2 text-left">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    {t.profileModal.skills}
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {selectedFreelancer.skills.map((skill: string) => (
                      <span 
                        key={skill}
                        className="px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-black rounded-lg"
                      >
                        {skill}
                      </span>
                    ))}
                    <span className="px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-black rounded-lg">Product Branding</span>
                    <span className="px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-black rounded-lg">Design Systems</span>
                  </div>
                </div>

                {/* Verification standard */}
                <div className="flex items-center gap-2 p-3 bg-slate-50 dark:bg-slate-900/40 rounded-xl border border-slate-200/60 dark:border-slate-800">
                  <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0" />
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 text-left">
                    {t.profileModal.verified}
                  </span>
                </div>

                {/* Action button */}
                <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800/60">
                  <button 
                    onClick={() => setSelectedFreelancer(null)}
                    className="px-5 py-2.5 text-xs font-black text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                  >
                    {t.profileModal.close}
                  </button>
                  <button 
                    onClick={() => {
                      alert(isVN ? `Đã gửi lời mời hợp tác thành công đến ${selectedFreelancer.name}!` : `Successfully sent hiring invitation to ${selectedFreelancer.name}!`);
                      setSelectedFreelancer(null);
                    }}
                    className="px-6 py-2.5 bg-blue-600 text-white text-xs font-black rounded-xl hover:bg-blue-700 cursor-pointer shadow-md shadow-blue-500/10 active:scale-95 transition-all"
                  >
                    {t.profileModal.hire}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
