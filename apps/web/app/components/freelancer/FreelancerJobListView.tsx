"use client";

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { 
  Search, 
  ChevronDown, 
  SlidersHorizontal, 
  Bookmark, 
  ShieldCheck, 
  Layers,
  CheckCircle,
  Sparkles
} from 'lucide-react';

interface FreelancerJobListViewProps {
  lang: 'VN' | 'EN';
  onSelectJob: (job: JobListing) => void;
  theme: 'light' | 'dark';
}

interface JobListing {
  id: number;
  title: string;
  desc: string;
  skills: string[];
  category: 'design' | 'dev' | 'writing' | 'marketing' | 'music';
  featured: boolean;
  budget: string;
  duration: string;
  posted: string;
  image: string;
  clientName: string;
  clientAvatar?: string;
}

type JobTab = 'all' | 'design' | 'dev' | 'writing' | 'marketing' | 'music';

export default function FreelancerJobListView({ lang, onSelectJob }: FreelancerJobListViewProps) {
  const isVN = lang === 'VN';

  // Filters state
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<JobTab>('all');
  const [bookmarkedJobs, setBookmarkedJobs] = useState<number[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedBudget, setSelectedBudget] = useState('');

  const t = {
    VN: {
      title: "Danh sách Job",
      desc: "Khám phá các dự án phù hợp với kỹ năng của bạn.",
      searchPlaceholder: "Tìm kiếm job theo từ khóa...",
      catSelect: "Danh mục",
      skillsSelect: "Kỹ năng",
      budgetSelect: "Ngân sách",
      filterBtn: "Bộ lọc",
      
      tabAll: "Tất cả",
      tabDesign: "Thiết kế & Đồ họa",
      tabDev: "Lập trình & CNTT",
      tabWriting: "Viết lách & Dịch thuật",
      tabMarketing: "Marketing",
      tabMusic: "Âm nhạc & Âm thanh",
      
      sortBy: "Sắp xếp: Mới nhất",
      featured: "Nổi bật",
      verified: "Client đã xác minh",
      guaranteed: "Thanh toán bảo đảm",
      
      budgetLabel: "Ngân sách",
      timeLabel: "Thời gian",
      postedLabel: "Đăng tải",
      applyNow: "Ứng tuyển ngay",
      bookmarked: "Đã lưu vào danh sách yêu thích!"
    },
    EN: {
      title: "Job Board",
      desc: "Discover premium projects that match your expertise and skills.",
      searchPlaceholder: "Search jobs by keywords...",
      catSelect: "Category",
      skillsSelect: "Skills",
      budgetSelect: "Budget",
      filterBtn: "Filters",
      
      tabAll: "All",
      tabDesign: "Design & Creative",
      tabDev: "Programming & Tech",
      tabWriting: "Writing & Translation",
      tabMarketing: "Marketing",
      tabMusic: "Music & Audio",
      
      sortBy: "Sort by: Newest",
      featured: "Featured",
      verified: "Client Verified",
      guaranteed: "Secure Escrow Payment",
      
      budgetLabel: "Budget",
      timeLabel: "Duration",
      postedLabel: "Posted",
      applyNow: "Apply Now",
      bookmarked: "Added to favorites!"
    }
  }[lang];

  // Mocked job list based exactly on image mockup details!
  const initialJobs: JobListing[] = [
    {
      id: 1,
      title: isVN ? "Thiết kế landing page cho ứng dụng AI" : "Design landing page for AI application",
      desc: isVN 
        ? "Cần thiết kế landing page hiện đại, tối ưu UX/UI cho ứng dụng AI SaaS. Ưu tiên phong cách tối giản, chuyên nghiệp." 
        : "Need a modern landing page design optimized for UX/UI for an AI SaaS application. Preference for minimalist, professional style.",
      skills: ["UI/UX Design", "Figma", "Landing Page", "Web Design"],
      category: "design",
      featured: true,
      budget: "400 - 600 USDC",
      duration: "5 - 7 ngày",
      posted: isVN ? "15 phút trước" : "15 mins ago",
      image: "https://picsum.photos/seed/ai-landing-mockup/200/200",
      clientName: "Trần Quang Huy"
    },
    {
      id: 2,
      title: isVN ? "Phát triển Smart Contract trên Solidity" : "Develop Smart Contract on Solidity",
      desc: isVN 
        ? "Viết smart contract cho hệ thống escrow và nft marketplace. Yêu cầu tối ưu gas và bảo mật cao." 
        : "Develop highly secure smart contracts for escrow systems and NFT marketplaces. Gas optimization and strict security required.",
      skills: ["Solidity", "Smart Contract", "Ethereum", "Web3.js"],
      category: "dev",
      featured: false,
      budget: "800 - 1,200 USDC",
      duration: "10 - 14 ngày",
      posted: isVN ? "1 giờ trước" : "1 hr ago",
      image: "https://picsum.photos/seed/solidity-crypto-dev/200/200",
      clientName: "Nguyễn Thế Vĩ"
    },
    {
      id: 3,
      title: isVN ? "Thiết kế bộ nhận diện thương hiệu" : "Brand Identity Guidelines Design",
      desc: isVN 
        ? "Thiết kế logo, guideline và bộ nhận diện cho startup công nghệ blockchain." 
        : "Design custom logo, brand guidelines, and visual corporate identity for an upcoming blockchain tech startup.",
      skills: ["Branding", "Logo Design", "Illustrator", "Brand Guidelines"],
      category: "design",
      featured: false,
      budget: "300 - 500 USDC",
      duration: "7 - 10 ngày",
      posted: isVN ? "3 giờ trước" : "3 hrs ago",
      image: "https://picsum.photos/seed/branding-guidelines/200/200",
      clientName: "Phạm Minh Hoàng"
    },
    {
      id: 4,
      title: isVN ? "Xây dựng Frontend DApp Staking & Yield Farming" : "Build DApp Staking & Yield Farming Frontend",
      desc: isVN 
        ? "Tích hợp Wagmi, Ethers và Tailwind CSS vào dashboard DeFi có biểu đồ staking real-time." 
        : "Integrate Wagmi, Ethers, and Tailwind CSS into a DeFi dashboard featuring real-time staking charts.",
      skills: ["React", "Next.js", "TypeScript", "Tailwind", "Web3"],
      category: "dev",
      featured: false,
      budget: "1,200 - 1,800 USDC",
      duration: "14 - 21 ngày",
      posted: isVN ? "5 giờ trước" : "5 hrs ago",
      image: "https://picsum.photos/seed/defi-staking-app/200/200",
      clientName: "Alpha Capital Labs"
    },
    {
      id: 5,
      title: isVN ? "Thiết kế UI/UX Mobile App Ví Web3" : "UI/UX Mobile App Design for Web3 Wallet",
      desc: isVN 
        ? "Thiết kế giao diện mobile iOS/Android chuẩn Human Interface Guidelines cho ví đa chuỗi." 
        : "Design mobile iOS/Android UI following Human Interface Guidelines for a multi-chain non-custodial wallet.",
      skills: ["Mobile UI", "Figma", "Design System", "Crypto Wallet"],
      category: "design",
      featured: false,
      budget: "600 - 900 USDC",
      duration: "7 - 12 ngày",
      posted: isVN ? "6 giờ trước" : "6 hrs ago",
      image: "https://picsum.photos/seed/web3-mobile-wallet/200/200",
      clientName: "Hyperion Labs"
    }
  ];

  const filteredJobs = initialJobs.filter(job => {
    // Category tabs filter
    if (activeTab === 'design' && job.category !== 'design') return false;
    if (activeTab === 'dev' && job.category !== 'dev') return false;
    if (activeTab === 'writing' && job.category !== 'writing') return false;
    
    // Dropdown filters
    if (selectedCategory && job.category !== selectedCategory) return false;
    
    // Search text filter
    if (searchTerm) {
      const query = searchTerm.toLowerCase();
      const matchTitle = job.title.toLowerCase().includes(query);
      const matchDesc = job.desc.toLowerCase().includes(query);
      const matchSkills = job.skills.some(s => s.toLowerCase().includes(query));
      return matchTitle || matchDesc || matchSkills;
    }
    return true;
  });

  const toggleBookmark = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (bookmarkedJobs.includes(id)) {
      setBookmarkedJobs(bookmarkedJobs.filter(item => item !== id));
    } else {
      setBookmarkedJobs([...bookmarkedJobs, id]);
    }
  };

  return (
    <div id="freelancer-job-list-view" className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/60 dark:border-slate-800/60 pb-5">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
            {t.title}
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-semibold mt-1">
            {t.desc}
          </p>
        </div>

        {/* Balance Badge */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl shadow-sm">
            <span className="w-5 h-5 rounded-full bg-blue-600/10 text-blue-600 flex items-center justify-center font-bold text-[10px]">F</span>
            <span className="text-xs font-extrabold text-slate-900 dark:text-white">1,250 USDC</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </div>
      </div>

      {/* FILTER PANEL */}
      <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-2xl p-4 md:p-5 space-y-4 shadow-sm">
        {/* Row 1: Search Inputs & Dropdowns */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search bar */}
          <div className="md:col-span-5 relative">
            <Search className="w-4.5 h-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input 
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 transition-all outline-none"
            />
          </div>

          {/* Category Dropdown */}
          <div className="md:col-span-2 relative">
            <select 
              value={selectedCategory} 
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                if(e.target.value) setActiveTab(e.target.value as JobTab);
              }}
              className="w-full appearance-none pl-3.5 pr-8 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-extrabold text-slate-700 dark:text-slate-300 outline-none"
            >
              <option value="">{t.catSelect}</option>
              <option value="design">{isVN ? "Thiết kế & Đồ họa" : "Design & Creative"}</option>
              <option value="dev">{isVN ? "Lập trình & CNTT" : "Programming & Tech"}</option>
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Skills dropdown */}
          <div className="md:col-span-2 relative">
            <select className="w-full appearance-none pl-3.5 pr-8 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-extrabold text-slate-700 dark:text-slate-300 outline-none">
              <option value="">{t.skillsSelect}</option>
              <option value="figma">Figma</option>
              <option value="solidity">Solidity</option>
              <option value="branding">Branding</option>
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Budget dropdown */}
          <div className="md:col-span-2 relative">
            <select 
              value={selectedBudget}
              onChange={(e) => setSelectedBudget(e.target.value)}
              className="w-full appearance-none pl-3.5 pr-8 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-extrabold text-slate-700 dark:text-slate-300 outline-none"
            >
              <option value="">{t.budgetSelect}</option>
              <option value="low">300 - 500 USDC</option>
              <option value="mid">500 - 1000 USDC</option>
              <option value="high">&gt; 1000 USDC</option>
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Filter toggle button */}
          <div className="md:col-span-1">
            <button className="w-full py-2.5 bg-blue-50 dark:bg-blue-900/10 hover:bg-blue-100 dark:hover:bg-blue-900/20 border border-blue-100 dark:border-blue-900/20 text-blue-600 dark:text-blue-400 text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer">
              <SlidersHorizontal className="w-4.5 h-4.5" />
              <span className="md:hidden lg:inline">{t.filterBtn}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Sub-tabs Category Pills */}
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 dark:border-slate-800/60 pt-4 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-1.5">
            {([
              { id: 'all', label: t.tabAll },
              { id: 'design', label: t.tabDesign },
              { id: 'dev', label: t.tabDev },
              { id: 'writing', label: t.tabWriting },
              { id: 'marketing', label: t.tabMarketing },
              { id: 'music', label: t.tabMusic }
            ] as const).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button 
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap ${
                    isActive 
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-500/15' 
                      : 'bg-slate-50 dark:bg-slate-900/40 text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 text-xs font-extrabold text-slate-500">
            <span>{t.sortBy}</span>
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>
      </div>

      {/* JOBS BOARD LISTING */}
      <div className="space-y-4">
        {filteredJobs.length > 0 ? (
          filteredJobs.map((job) => {
            const isBookmarked = bookmarkedJobs.includes(job.id);
            return (
              <motion.div
                key={job.id}
                onClick={() => onSelectJob(job)}
                className="group bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700 rounded-3xl p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-sm transition-all cursor-pointer hover:shadow-md relative overflow-hidden"
              >
                {/* Featured glowing strip if active */}
                {job.featured && (
                  <div className="absolute top-0 bottom-0 left-0 w-1 bg-amber-500" />
                )}

                <div className="flex items-start gap-4">
                  {/* Job Image Thumbnail */}
                  <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden shrink-0 border border-slate-200/80 dark:border-slate-700/80 shadow-sm mt-1 md:mt-0 bg-slate-100 dark:bg-slate-800">
                    <img 
                      src={job.image} 
                      alt={job.title} 
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      onError={(e) => {
                        // Fallback placeholder if network fails
                        (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/job-project-fallback/200/200';
                      }}
                    />
                  </div>

                  <div className="text-left space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-extrabold font-heading text-slate-900 dark:text-white hover:text-blue-600 transition-colors">
                        {job.title}
                      </h3>
                      {job.featured && (
                        <span className="px-2.5 py-0.5 bg-amber-100 text-amber-700 dark:bg-amber-950/20 dark:text-amber-400 text-[10px] font-extrabold rounded-lg uppercase tracking-wider flex items-center gap-1">
                          <Sparkles className="w-3 h-3 fill-amber-500 text-amber-500" />
                          {t.featured}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 font-bold max-w-[65ch] leading-relaxed">
                      {job.desc}
                    </p>

                    {/* Skill Tags */}
                    <div className="flex flex-wrap gap-1.5 pt-1.5">
                      {job.skills.map(skill => (
                        <span 
                          key={skill}
                          className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 text-[10px] font-bold rounded-lg border border-slate-100 dark:border-slate-800/30"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>

                    {/* Verification standard */}
                    <div className="flex items-center gap-4 pt-2.5 text-[10px] font-extrabold text-slate-400">
                      <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>{t.verified}</span>
                      </div>
                      <div className="flex items-center gap-1 text-blue-600 dark:text-blue-400">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{t.guaranteed}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right side specs */}
                <div className="flex flex-row md:flex-col items-end justify-between md:justify-center gap-4 pt-4 md:pt-0 border-t md:border-t-0 border-slate-100 dark:border-slate-800/60">
                  <div className="text-left md:text-right text-[11px] font-bold text-slate-400 space-y-1 md:space-y-1.5">
                    <div className="flex items-center md:justify-end gap-1.5">
                      <span className="font-bold text-slate-400">{t.budgetLabel}:</span>
                      <span className="font-extrabold text-slate-900 dark:text-slate-100">{job.budget}</span>
                    </div>
                    <div className="flex items-center md:justify-end gap-1.5">
                      <span className="font-bold text-slate-400">{t.timeLabel}:</span>
                      <span className="font-extrabold text-slate-900 dark:text-slate-100">{job.duration}</span>
                    </div>
                    <div className="flex items-center md:justify-end gap-1.5 text-[10px]">
                      <span className="font-bold text-slate-400">{t.postedLabel}:</span>
                      <span className="font-extrabold text-slate-800 dark:text-slate-300">{job.posted}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button 
                      onClick={(e) => toggleBookmark(job.id, e)}
                      className={`p-2.5 rounded-xl border transition-all ${
                        isBookmarked 
                          ? 'bg-rose-50 border-rose-200 text-rose-500' 
                          : 'bg-white dark:bg-[#121824] border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-500'
                      }`}
                    >
                      <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-rose-500' : ''}`} />
                    </button>

                    <button 
                      onClick={() => onSelectJob(job)}
                      className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl transition-all shadow-sm active:scale-95 cursor-pointer"
                    >
                      {t.applyNow}
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })
        ) : (
          <div className="text-center p-12 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl space-y-3">
            <Layers className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-400">
              {isVN ? "Không tìm thấy công việc nào phù hợp." : "No jobs found matching your criteria."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
