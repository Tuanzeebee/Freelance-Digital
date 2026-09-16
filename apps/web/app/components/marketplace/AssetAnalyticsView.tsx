"use client";

import React, { useState } from 'react';
import { 
  Calendar, 
  ChevronDown, 
  ArrowUpRight, 
  FileCode, 
  Music, 
  Palette, 
  ArrowLeft 
} from 'lucide-react';

interface AssetAnalyticsViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onBack?: () => void;
}

export default function AssetAnalyticsView({ lang, onBack }: AssetAnalyticsViewProps) {
  const isVN = lang === 'VN';
  const [selectedRange, setSelectedRange] = useState('30_days');

  // Multi-language text maps
  const t = {
    title: isVN ? "Asset Analytics" : "Asset Analytics",
    desc: isVN ? "Theo dõi hiệu suất và doanh thu của asset" : "Track performance and revenue metrics for your registered digital assets",
    range30: isVN ? "30 ngày qua" : "Last 30 days",
    range7: isVN ? "7 ngày qua" : "Last 7 days",
    range90: isVN ? "90 ngày qua" : "Last 90 days",
    revenue: isVN ? "Tổng doanh thu" : "Total Revenue",
    sales: isVN ? "Tổng lượt bán" : "Total Sales",
    views: isVN ? "Tổng lượt xem" : "Total Views",
    likes: isVN ? "Lượt yêu thích" : "Favorites",
    revenueChart: isVN ? "Doanh thu" : "Revenue Over Time",
    distribution: isVN ? "Phân bố doanh thu" : "Revenue Distribution",
    topPerformance: isVN ? "Top asset hiệu suất cao" : "Top Performing Assets",
    viewAll: isVN ? "Xem tất cả" : "View All",
    vsLast30: isVN ? "so với 30 ngày trước" : "vs last 30 days",
    salesUnit: isVN ? "Lượt bán" : "Sales",
    viewsUnit: isVN ? "Lượt xem" : "Views",
    likesUnit: isVN ? "Yêu thích" : "Likes"
  };

  const topAssets = [
    {
      id: 'defi-dashboard',
      title: 'DeFi Dashboard dApp',
      type: 'Code',
      revenue: '2.45 ETH',
      sales: 12,
      views: 512,
      likes: 128,
      bg: 'bg-indigo-500/10 text-indigo-500'
    },
    {
      id: 'lo-fi-beat',
      title: 'Lo-Fi Chill Beat #32',
      type: 'Music',
      revenue: '1.80 ETH',
      sales: 8,
      views: 320,
      likes: 86,
      bg: 'bg-emerald-500/10 text-emerald-500'
    },
    {
      id: 'finance-ui',
      title: 'Finance Mobile UI Kit',
      type: 'Design',
      revenue: '1.25 ETH',
      sales: 6,
      views: 210,
      likes: 52,
      bg: 'bg-pink-500/10 text-pink-500'
    }
  ];

  return (
    <div className="w-full max-w-6xl mx-auto p-4 md:p-6 bg-[#F8FAFC] dark:bg-[#0B0F17] rounded-3xl transition-colors duration-300">
      
      {/* Top Title Bar */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
        <div className="flex items-center gap-3">
          {onBack && (
            <button 
              onClick={onBack}
              className="p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-850 transition-colors text-slate-600 dark:text-slate-400 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <span className="text-xs font-extrabold text-indigo-500 uppercase tracking-widest">
              {isVN ? "Phân tích doanh số" : "Seller Metrics"}
            </span>
            <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-none mt-1">
              {t.title}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t.desc}
            </p>
          </div>
        </div>

        {/* Calendar Dropdown Selector */}
        <div className="relative group self-start md:self-auto">
          <button className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all cursor-pointer">
            <Calendar className="w-4 h-4 text-indigo-500 shrink-0" />
            <span>{selectedRange === '30_days' ? t.range30 : selectedRange === '7_days' ? t.range7 : t.range90}</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>
          
          <div className="absolute right-0 mt-2 w-40 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl py-1 z-30 hidden group-hover:block">
            <button 
              onClick={() => setSelectedRange('7_days')}
              className="w-full text-left px-4 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-350 font-bold"
            >
              {t.range7}
            </button>
            <button 
              onClick={() => setSelectedRange('30_days')}
              className="w-full text-left px-4 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-350 font-bold"
            >
              {t.range30}
            </button>
            <button 
              onClick={() => setSelectedRange('90_days')}
              className="w-full text-left px-4 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-350 font-bold"
            >
              {t.range90}
            </button>
          </div>
        </div>
      </div>

      {/* Grid of 4 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5 mb-6">
        
        {/* Card 1: Total Revenue */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-sm hover:shadow-md transition-all">
          <p className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
            {t.revenue}
          </p>
          <div className="mt-2.5 flex items-baseline gap-1">
            <span className="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-white">12.45</span>
            <span className="text-sm font-bold text-slate-900 dark:text-white font-mono">ETH</span>
          </div>
          <p className="text-xs text-slate-400 font-mono mt-0.5">≈ $24,850.45</p>
          <div className="mt-3 inline-flex items-center gap-1 bg-emerald-500/10 dark:bg-emerald-500/5 px-2 py-1 rounded-lg text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
            <ArrowUpRight className="w-3 h-3 shrink-0 stroke-[3]" />
            <span>18.6% {t.vsLast30}</span>
          </div>
        </div>

        {/* Card 2: Total Sales */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-sm hover:shadow-md transition-all">
          <p className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
            {t.sales}
          </p>
          <div className="mt-2.5 flex items-baseline">
            <span className="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-white">24</span>
          </div>
          <p className="text-xs text-slate-450 font-mono mt-0.5">&nbsp;</p>
          <div className="mt-3 inline-flex items-center gap-1 bg-emerald-500/10 dark:bg-emerald-500/5 px-2 py-1 rounded-lg text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
            <ArrowUpRight className="w-3 h-3 shrink-0 stroke-[3]" />
            <span>12.5% {t.vsLast30}</span>
          </div>
        </div>

        {/* Card 3: Total Views */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-sm hover:shadow-md transition-all">
          <p className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
            {t.views}
          </p>
          <div className="mt-2.5 flex items-baseline">
            <span className="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-white">1,284</span>
          </div>
          <p className="text-xs text-slate-450 font-mono mt-0.5">&nbsp;</p>
          <div className="mt-3 inline-flex items-center gap-1 bg-emerald-500/10 dark:bg-emerald-500/5 px-2 py-1 rounded-lg text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
            <ArrowUpRight className="w-3 h-3 shrink-0 stroke-[3]" />
            <span>25.3% {t.vsLast30}</span>
          </div>
        </div>

        {/* Card 4: Favorites */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-sm hover:shadow-md transition-all">
          <p className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
            {t.likes}
          </p>
          <div className="mt-2.5 flex items-baseline">
            <span className="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-white">312</span>
          </div>
          <p className="text-xs text-slate-450 font-mono mt-0.5">&nbsp;</p>
          <div className="mt-3 inline-flex items-center gap-1 bg-emerald-500/10 dark:bg-emerald-500/5 px-2 py-1 rounded-lg text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
            <ArrowUpRight className="w-3 h-3 shrink-0 stroke-[3]" />
            <span>8.7% {t.vsLast30}</span>
          </div>
        </div>

      </div>

      {/* Main Charts Grid Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        
        {/* Left Card: Doanh thu Chart Line Graph (8 cols) */}
        <div className="lg:col-span-8 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 md:p-6 shadow-sm relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4 border-b border-slate-100 dark:border-slate-800/60 pb-3">
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-white uppercase tracking-wider">
              {t.revenueChart}
            </h3>
            
            {/* Legend Tag for selected element */}
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ETH</span>
            </div>
          </div>

          {/* Interactive Chart Canvas with custom high-fidelity SVG */}
          <div className="relative w-full h-64 mt-2">
            
            {/* Tooltip Overlay matching the mock layout: 1.25 ETH on 10/05/2025 */}
            <div className="absolute top-2 left-1/2 transform -translate-x-1/2 md:translate-x-10 bg-[#0B0F17] text-white text-[10px] rounded-xl px-3 py-2 shadow-xl border border-slate-800/80 z-20 flex flex-col items-center select-none pointer-events-none">
              <span className="font-extrabold text-white">1.25 ETH</span>
              <span className="text-[8px] text-slate-400 font-mono mt-0.5">10/05/2025</span>
            </div>

            {/* Grid Helper Guidelines background */}
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none text-[10px] font-mono text-slate-400/80 pr-10">
              <div className="w-full flex items-center gap-4">
                <span className="w-12 text-right">2 ETH</span>
                <div className="flex-1 h-px bg-slate-100 dark:bg-slate-800/50" />
              </div>
              <div className="w-full flex items-center gap-4">
                <span className="w-12 text-right">1.5 ETH</span>
                <div className="flex-1 h-px bg-slate-100 dark:bg-slate-800/50" />
              </div>
              <div className="w-full flex items-center gap-4">
                <span className="w-12 text-right">1 ETH</span>
                <div className="flex-1 h-px bg-slate-100 dark:bg-slate-800/50" />
              </div>
              <div className="w-full flex items-center gap-4">
                <span className="w-12 text-right">0.5 ETH</span>
                <div className="flex-1 h-px bg-slate-100 dark:bg-slate-800/50" />
              </div>
              <div className="w-full flex items-center gap-4">
                <span className="w-12 text-right">0 ETH</span>
                <div className="flex-1 h-px bg-slate-100 dark:bg-slate-800/50" />
              </div>
            </div>

            {/* High-fidelity vector graph representing revenue progression smoothly */}
            <div className="absolute inset-y-0 left-16 right-0 z-10">
              <svg className="w-full h-full" viewBox="0 0 450 180" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="revenue-area-gradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Area under line */}
                <path 
                  d="M 10 150 L 10 140 Q 40 155 75 110 T 150 120 Q 210 70 270 95 T 355 80 Q 410 130 440 60 L 440 178 L 10 178 Z" 
                  fill="url(#revenue-area-gradient)"
                />

                {/* Main line path */}
                <path 
                  d="M 10 140 Q 40 155 75 110 T 150 120 Q 210 70 270 95 T 355 80 Q 410 130 440 60" 
                  fill="none" 
                  stroke="#4F46E5" 
                  strokeWidth="3.5" 
                  strokeLinecap="round"
                />

                {/* Interaction points */}
                <circle cx="75" cy="110" r="4.5" fill="#4F46E5" stroke="#ffffff" strokeWidth="2" className="cursor-pointer" />
                <circle cx="150" cy="120" r="4.5" fill="#4F46E5" stroke="#ffffff" strokeWidth="2" className="cursor-pointer" />
                <circle cx="270" cy="95" r="5.5" fill="#4F46E5" stroke="#ffffff" strokeWidth="2.5" className="cursor-pointer shadow-lg animate-pulse" />
                <circle cx="355" cy="80" r="4.5" fill="#4F46E5" stroke="#ffffff" strokeWidth="2" className="cursor-pointer" />
                <circle cx="440" cy="60" r="4.5" fill="#4F46E5" stroke="#ffffff" strokeWidth="2" className="cursor-pointer" />
              </svg>
            </div>

          </div>

          {/* Horizontal X-Axis timeline scale */}
          <div className="flex justify-between text-[10px] font-mono text-slate-400 pl-16 pr-1 mt-3">
            <span>20/04</span>
            <span>25/04</span>
            <span>30/04</span>
            <span>05/05</span>
            <span>10/05</span>
            <span>15/05</span>
            <span>20/05</span>
          </div>

        </div>

        {/* Right Card: Phân bố doanh thu Doughnut Chart (4 cols) */}
        <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-white uppercase tracking-wider border-b border-slate-100 dark:border-slate-800/60 pb-3">
              {t.distribution}
            </h3>
          </div>

          {/* Doughnut Chart Vector Display */}
          <div className="my-6 flex items-center justify-center relative">
            <svg className="w-36 h-36 transform -rotate-90" viewBox="0 0 36 36">
              {/* Outer track or sections */}
              <circle cx="18" cy="18" r="15.915" fill="none" stroke="#E2E8F0" strokeWidth="3" className="dark:stroke-slate-800" />
              
              {/* Code: 40% (stroke-dasharray: 40 60) -> strokeColor: Indigo-500 */}
              <circle cx="18" cy="18" r="15.915" fill="none" stroke="#4F46E5" strokeWidth="3.2" strokeDasharray="40 60" strokeDashoffset="100" />
              
              {/* Design: 25% (stroke-dasharray: 25 75) -> strokeColor: Blue-500 */}
              <circle cx="18" cy="18" r="15.915" fill="none" stroke="#0052FF" strokeWidth="3.2" strokeDasharray="25 75" strokeDashoffset="60" />
              
              {/* Music: 20% (stroke-dasharray: 20 80) -> strokeColor: Emerald-500 */}
              <circle cx="18" cy="18" r="15.915" fill="none" stroke="#10B981" strokeWidth="3.2" strokeDasharray="20 80" strokeDashoffset="35" />

              {/* 3D/Video: 10% (stroke-dasharray: 10 90) -> strokeColor: Pink-500 */}
              <circle cx="18" cy="18" r="15.915" fill="none" stroke="#EC4899" strokeWidth="3.2" strokeDasharray="10 90" strokeDashoffset="15" />

              {/* Khác: 5% (stroke-dasharray: 5 95) -> strokeColor: Slate-400 */}
              <circle cx="18" cy="18" r="15.915" fill="none" stroke="#94A3B8" strokeWidth="3.2" strokeDasharray="5 95" strokeDashoffset="5" />
            </svg>

            {/* Inner text inside doughnut circle */}
            <div className="absolute flex flex-col items-center">
              <span className="text-base font-extrabold text-slate-800 dark:text-white">12.45</span>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest font-mono">ETH</span>
            </div>
          </div>

          {/* List Legends list with precision matching the mock */}
          <div className="space-y-2 text-xs border-t border-slate-100 dark:border-slate-800/60 pt-4">
            
            {/* Code category row */}
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#4F46E5] shrink-0" />
                <span className="font-bold text-slate-700 dark:text-slate-300">Code</span>
              </div>
              <span className="font-mono font-bold text-slate-500">40%</span>
            </div>

            {/* Design category row */}
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0052FF] shrink-0" />
                <span className="font-bold text-slate-700 dark:text-slate-300">Design</span>
              </div>
              <span className="font-mono font-bold text-slate-500">25%</span>
            </div>

            {/* Music/Audio category row */}
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] shrink-0" />
                <span className="font-bold text-slate-700 dark:text-slate-300">Music / Audio</span>
              </div>
              <span className="font-mono font-bold text-slate-500">20%</span>
            </div>

            {/* 3D/Video category row */}
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EC4899] shrink-0" />
                <span className="font-bold text-slate-700 dark:text-slate-300">3D / Video</span>
              </div>
              <span className="font-mono font-bold text-slate-500">10%</span>
            </div>

            {/* Khác category row */}
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#94A3B8] shrink-0" />
                <span className="font-bold text-slate-700 dark:text-slate-300">{isVN ? "Khác" : "Others"}</span>
              </div>
              <span className="font-mono font-bold text-slate-500">5%</span>
            </div>

          </div>

        </div>

      </div>

      {/* Top Performing Asset list bar container */}
      <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-sm">
        <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-100 dark:border-slate-800/60">
          <h3 className="text-sm font-extrabold text-slate-800 dark:text-white uppercase tracking-wider">
            {t.topPerformance}
          </h3>
          <button className="text-xs font-bold text-indigo-500 hover:underline cursor-pointer">
            {t.viewAll}
          </button>
        </div>

        {/* List structure with responsive cells */}
        <div className="space-y-3">
          {topAssets.map((asset) => (
            <div 
              key={asset.id}
              className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-900/40 border border-slate-100 dark:border-slate-850 transition-all gap-4"
            >
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-extrabold text-xs shrink-0 ${asset.bg}`}>
                  {asset.type === 'Code' ? <FileCode className="w-5 h-5" /> : asset.type === 'Music' ? <Music className="w-5 h-5" /> : <Palette className="w-5 h-5" />}
                </div>
                <div>
                  <h4 className="text-sm font-extrabold text-slate-800 dark:text-white leading-tight">
                    {asset.title}
                  </h4>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[9px] font-extrabold tracking-widest uppercase bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-2 py-0.5 rounded-md border border-slate-200/50 dark:border-slate-700/50">
                      {asset.type}
                    </span>
                  </div>
                </div>
              </div>

              {/* Stats column indicators */}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs w-full sm:w-auto justify-between sm:justify-end">
                <div className="text-left sm:text-right min-w-[70px]">
                  <p className="text-[9px] text-slate-400 uppercase font-extrabold tracking-wider leading-none">Doanh thu</p>
                  <p className="text-xs font-bold text-slate-900 dark:text-white font-mono mt-1">{asset.revenue}</p>
                </div>

                <div className="text-left sm:text-right min-w-[50px]">
                  <p className="text-[9px] text-slate-400 uppercase font-extrabold tracking-wider leading-none">{t.salesUnit}</p>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-300 font-mono mt-1">{asset.sales}</p>
                </div>

                <div className="text-left sm:text-right min-w-[50px]">
                  <p className="text-[9px] text-slate-400 uppercase font-extrabold tracking-wider leading-none">{t.viewsUnit}</p>
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-400 font-mono mt-1">{asset.views}</p>
                </div>

                <div className="text-left sm:text-right min-w-[50px]">
                  <p className="text-[9px] text-slate-400 uppercase font-extrabold tracking-wider leading-none">{t.likesUnit}</p>
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-400 font-mono mt-1">{asset.likes}</p>
                </div>
              </div>

            </div>
          ))}
        </div>

      </div>

    </div>
  );
}
