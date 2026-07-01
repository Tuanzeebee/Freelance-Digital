"use client";

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { 
  CheckCircle2, 
  ExternalLink, 
  Star, 
  ArrowUpRight, 
  ChevronDown, 
  Search,
  Filter,
  Grid,
  Sparkles,
  Zap,
  Globe,
  Award
} from 'lucide-react';

interface PortfolioViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
}

type SortBy = 'newest' | 'value';

export default function PortfolioView({ lang = 'VN', theme = 'light' }: PortfolioViewProps) {
  const [activeTab, setActiveTab] = useState<'all' | 'completed' | 'nfts' | 'ratings'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'value'>('newest');

  const t = {
    VN: {
      title: "Portfolio on-chain",
      desc: "Danh mục dự án và thành tựu được lưu trữ vĩnh viễn trên blockchain.",
      stat1: "Tổng dự án hoàn thành",
      stat2: "Tổng giá trị giao dịch",
      stat3: "NFT sở hữu",
      stat4: "Đánh giá trung bình",
      vsLastMonth: "so với tháng trước",
      newNft: "NFT mới",
      tabs: {
        all: "Tất cả",
        completed: "Dự án đã hoàn thành",
        nfts: "NFT đã sở hữu",
        ratings: "Đánh giá nhận được"
      },
      sortBy: {
        newest: "Mới nhất",
        value: "Giá trị cao nhất"
      },
      project: "Dự án",
      client: "Client",
      completedDate: "Hoàn thành",
      value: "Giá trị",
      nft: "NFT",
      viewOnChain: "Xem trên blockchain",
      viewAllOnChain: "Xem tất cả trên blockchain",
      verified: "Đã xác minh"
    },
    EN: {
      title: "Portfolio on-chain",
      desc: "Project portfolio and cryptographic achievements stored permanently on-chain.",
      stat1: "Completed Projects",
      stat2: "Total Tx Value",
      stat3: "NFTs Owned",
      stat4: "Average Rating",
      vsLastMonth: "vs last month",
      newNft: "new NFTs",
      tabs: {
        all: "All",
        completed: "Completed Projects",
        nfts: "Owned NFTs",
        ratings: "Ratings Received"
      },
      sortBy: {
        newest: "Newest",
        value: "Highest Value"
      },
      project: "Project",
      client: "Client",
      completedDate: "Completed Date",
      value: "Value",
      nft: "NFT",
      viewOnChain: "View on blockchain",
      viewAllOnChain: "View all on blockchain",
      verified: "Verified"
    }
  }[lang];

  const projects = [
    {
      id: 1,
      title: "Landing Page Design",
      tags: ["Web Design", "UI/UX"],
      category: "completed",
      client: {
        name: "Trần Quang Huy",
        avatar: "https://picsum.photos/seed/huy/120/120",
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
      title: "Mobile App UI/UX",
      tags: ["UI/UX", "Mobile"],
      category: "completed",
      client: {
        name: "Lê Hoàng Nam",
        avatar: "https://picsum.photos/seed/nam/120/120",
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
      title: "Smart Contract Audit",
      tags: ["Blockchain", "Solidity"],
      category: "nfts",
      client: {
        name: "DEnft Studio",
        avatar: "https://picsum.photos/seed/studio/120/120",
        verified: true
      },
      date: "15/05/2025",
      value: "1,800 USDC",
      valueRaw: 1800,
      nftId: "#FDAS-2025-00098",
      bgGradient: "from-amber-500 via-orange-600 to-rose-700",
      type: "DeFi Protocol Audit"
    }
  ];

  const filteredProjects = projects.filter(p => {
    if (activeTab === 'all') return true;
    if (activeTab === 'completed') return p.category === 'completed';
    if (activeTab === 'nfts') return p.category === 'nfts' || p.nftId;
    return true; // default
  }).sort((a, b) => {
    if (sortBy === 'value') {
      return b.valueRaw - a.valueRaw;
    }
    return b.id - a.id; // simulation for newest
  });

  return (
    <div className="space-y-6">
      {/* ---------------- TITLE HEADER ---------------- */}
      <div className="text-left">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl sm:text-3xl font-black font-heading text-slate-900 dark:text-white tracking-tight">
            {t.title}
          </h1>
          <span className="w-5.5 h-5.5 rounded-full bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-sm">
            <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.5]" />
          </span>
        </div>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium mt-1">
          {t.desc}
        </p>
      </div>

      {/* ---------------- STATS GRID ---------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Stat 1 */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
          <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {t.stat1}
          </p>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-black font-heading text-slate-900 dark:text-white font-mono">24</span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/30 text-[9px] font-black text-emerald-600 dark:text-emerald-400">
              +18.8% {t.vsLastMonth}
            </span>
          </div>
        </div>

        {/* Stat 2 */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
          <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {t.stat2}
          </p>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-black font-heading text-slate-900 dark:text-white font-mono">12,540 <span className="text-xs text-slate-500">USDC</span></span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/30 text-[9px] font-black text-emerald-600 dark:text-emerald-400">
              +24.6% {t.vsLastMonth}
            </span>
          </div>
        </div>

        {/* Stat 3 */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
          <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {t.stat3}
          </p>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-black font-heading text-slate-900 dark:text-white font-mono">18</span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/30 text-[9px] font-black text-emerald-600 dark:text-emerald-400">
              +3 {t.newNft}
            </span>
          </div>
        </div>

        {/* Stat 4 */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left">
          <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {t.stat4}
          </p>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-black font-heading text-slate-900 dark:text-white font-mono">4.9<span className="text-xs text-slate-500">/5</span></span>
            <div className="flex items-center gap-0.5 ml-2">
              {[1,2,3,4,5].map(star => (
                <Star key={star} className="w-3 h-3 text-amber-500 fill-amber-500" />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ---------------- TABS AND SORT FILTER BAR ---------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/60 pb-3">
        {/* Left Side Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          {(['all', 'completed', 'nfts', 'ratings'] as const).map((tab) => {
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3.5 py-2 rounded-xl text-xs font-black tracking-tight whitespace-nowrap cursor-pointer transition-all duration-200 ${
                  isActive
                    ? 'bg-brand-cobalt text-white shadow-sm shadow-[#0052FF]/10'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                }`}
              >
                {t.tabs[tab]}
              </button>
            );
          })}
        </div>

        {/* Right Side Sorting Selector */}
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <div className="relative">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="appearance-none pl-3.5 pr-8 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] text-xs font-black text-slate-700 dark:text-slate-300 outline-none cursor-pointer focus:border-[#0052FF]/35"
            >
              <option value="newest">{t.sortBy.newest}</option>
              <option value="value">{t.sortBy.value}</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* ---------------- PROJECT ITEMS LIST ---------------- */}
      <div className="space-y-4">
        {filteredProjects.map((p) => (
          <div 
            key={p.id}
            className="group bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-5 hover:border-slate-300 dark:hover:border-slate-700 transition-all duration-300 shadow-[0_2px_12px_rgba(0,0,0,0.01)] text-left"
          >
            {/* Visual Thumbnail + Title/Tags Area */}
            <div className="flex items-center gap-4 min-w-0 flex-1">
              {/* Rich Simulated Dynamic Vector Canvas (Instead of raw unplash pictures) */}
              <div className={`w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-tr ${p.bgGradient} flex items-center justify-center shrink-0 shadow-inner relative overflow-hidden`}>
                <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:8px_8px]" />
                <Award className="w-6 h-6 text-white relative z-10" />
                <div className="absolute bottom-1 right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-white dark:border-slate-900" />
              </div>

              {/* Title & tags */}
              <div className="min-w-0 text-left">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 font-sans group-hover:text-[#0052FF] dark:group-hover:text-blue-400 transition-colors">
                    {p.title}
                  </h3>
                </div>
                <p className="text-[10px] font-bold text-slate-400 mt-0.5">{p.type}</p>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {p.tags.map(tag => (
                    <span key={tag} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 text-[9px] font-black">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Client Column */}
            <div className="flex items-center gap-2.5 md:w-44 shrink-0 text-left border-t border-slate-100 dark:border-slate-800 md:border-0 pt-3 md:pt-0">
              <img 
                src={p.client.avatar} 
                alt={p.client.name} 
                referrerPolicy="no-referrer"
                className="w-7.5 h-7.5 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              />
              <div className="text-left">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block leading-none mb-0.5">{t.client}</span>
                <span className="text-xs font-black text-slate-700 dark:text-slate-200 font-sans flex items-center gap-1">
                  {p.client.name}
                  <CheckCircle2 className="w-3 h-3 text-emerald-500 fill-emerald-500 shrink-0" />
                </span>
              </div>
            </div>

            {/* Completed Date Column */}
            <div className="md:w-32 shrink-0 text-left">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block leading-none mb-1">{t.completedDate}</span>
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 font-mono">
                {p.date}
              </span>
            </div>

            {/* Value Column */}
            <div className="md:w-28 shrink-0 text-left">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block leading-none mb-1">{t.value}</span>
              <span className="text-xs font-black text-[#0052FF] dark:text-blue-400 font-mono">
                {p.value}
              </span>
            </div>

            {/* NFT Deliverable Column */}
            <div className="flex items-center justify-between md:flex-col md:items-start md:w-44 shrink-0 border-t border-slate-100 dark:border-slate-800 md:border-0 pt-3 md:pt-0">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block leading-none mb-1">{t.nft}</span>
                <span className="text-xs font-black text-slate-800 dark:text-slate-200 font-mono">
                  {p.nftId}
                </span>
              </div>
              <a 
                href="#blockchain-tx-link"
                className="text-[10px] font-black text-brand-cobalt dark:text-blue-400 hover:underline flex items-center gap-1 mt-1 cursor-pointer"
              >
                <span>{t.viewOnChain}</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>

          </div>
        ))}
      </div>

      {/* ---------------- BOTTOM VERIFIED FOOTER LINK ---------------- */}
      <div className="flex justify-center pt-2">
        <a 
          href="#view-all-on-chain"
          className="flex items-center gap-1.5 px-5 py-3 bg-white dark:bg-[#121824] hover:bg-slate-50 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-black text-slate-700 dark:text-slate-200 tracking-wider shadow-sm transition-all duration-200 cursor-pointer"
        >
          <span>{t.viewAllOnChain}</span>
          <ArrowUpRight className="w-3.5 h-3.5 text-brand-cobalt" />
        </a>
      </div>
    </div>
  );
}
