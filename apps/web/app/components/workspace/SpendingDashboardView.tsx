"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Wallet, 
  ShieldCheck, 
  ShoppingBag, 
  Layers, 
  Calendar, 
  ChevronDown, 
  ExternalLink,
  CreditCard,
  X
} from 'lucide-react';

interface SpendingDashboardViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onNavigateToEscrow?: () => void;
  onNavigateToWallet?: () => void;
  onNavigateToMarketplace?: () => void;
}

interface TransactionItem {
  id: string;
  type: 'buy_asset' | 'escrow_deposit' | 'platform_fee' | 'staking';
  typeName: string;
  typeBadgeColor: string;
  title: string;
  timestamp: string;
  amountEth: string;
  amountUsd: string;
  status: 'completed' | 'processing' | 'cancelled';
  statusText: string;
  txHash: string;
  category: string;
}

export default function SpendingDashboardView({
  lang,
  onNavigateToEscrow,
  onNavigateToMarketplace
}: SpendingDashboardViewProps) {
  const isVN = lang === 'VN';

  // Filters state
  const [selectedTimeRange, setSelectedTimeRange] = useState<string>('30d');
  const [isTimeDropdownOpen, setIsTimeDropdownOpen] = useState(false);
  const [activeChartPoint, setActiveChartPoint] = useState<number | null>(5); // Default to point 5 (05/05/2025)
  const [hoveredDonutSegment, setHoveredDonutSegment] = useState<number | null>(null);
  const [selectedTx, setSelectedTx] = useState<TransactionItem | null>(null);
  const [txFilter, setTxFilter] = useState<'all' | 'buy_asset' | 'escrow_deposit'>('all');

  // Chart data: Chi tiêu theo thời gian (dates matching image)
  const timeSeriesData = [
    { date: '20/04', eth: 1.15, usd: '3,920' },
    { date: '23/04', eth: 1.85, usd: '6,310' },
    { date: '26/04', eth: 1.40, usd: '4,780' },
    { date: '29/04', eth: 2.10, usd: '7,180' },
    { date: '02/05', eth: 1.75, usd: '5,980' },
    { date: '05/05', eth: 2.48, usd: '8,475' }, // Highlighted in image
    { date: '08/05', eth: 1.90, usd: '6,490' },
    { date: '11/05', eth: 2.65, usd: '9,050' },
    { date: '14/05', eth: 2.30, usd: '7,860' },
    { date: '17/05', eth: 2.95, usd: '10,080' },
  ];

  // Donut Breakdown Data (matching image: Assets mua 52%, Dịch vụ 24%, Phí nền tảng 12%, Stake/Khác 12%)
  const donutData = [
    { name: isVN ? 'Assets mua' : 'Purchased Assets', percent: 52, eth: '6.47 ETH', color: '#8B5CF6', hoverColor: '#7C3AED' },
    { name: isVN ? 'Dịch vụ' : 'Services & Gigs', percent: 24, eth: '2.98 ETH', color: '#3B82F6', hoverColor: '#2563EB' },
    { name: isVN ? 'Phí nền tảng' : 'Platform & Gas Fees', percent: 12, eth: '1.49 ETH', color: '#F59E0B', hoverColor: '#D97706' },
    { name: isVN ? 'Stake/Khác' : 'Stake & Others', percent: 12, eth: '1.49 ETH', color: '#EC4899', hoverColor: '#DB2777' },
  ];

  // Transactions list matching image
  const transactions: TransactionItem[] = [
    {
      id: 'tx-1',
      type: 'buy_asset',
      typeName: isVN ? 'Mua asset' : 'Buy asset',
      typeBadgeColor: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 border border-purple-200 dark:border-purple-800',
      title: 'Logo Design Pack #12',
      timestamp: '16/05/2025 14:32',
      amountEth: '- 0.45 ETH',
      amountUsd: '- $1,537.20',
      status: 'completed',
      statusText: isVN ? 'Hoàn tất' : 'Completed',
      txHash: '0x71a9...c4e2',
      category: 'Design & Graphics'
    },
    {
      id: 'tx-2',
      type: 'escrow_deposit',
      typeName: isVN ? 'Escrow deposit' : 'Escrow deposit',
      typeBadgeColor: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-200 dark:border-amber-800',
      title: 'Project UI/UX Design',
      timestamp: '14/05/2025 10:21',
      amountEth: '- 1.20 ETH',
      amountUsd: '- $4,099.20',
      status: 'processing',
      statusText: isVN ? 'Đang xử lý' : 'Processing',
      txHash: '0x88f2...9b11',
      category: 'Smart Escrow Contract'
    },
    {
      id: 'tx-3',
      type: 'buy_asset',
      typeName: isVN ? 'Mua asset' : 'Buy asset',
      typeBadgeColor: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 border border-purple-200 dark:border-purple-800',
      title: '3D Model Collection',
      timestamp: '12/05/2025 16:47',
      amountEth: '- 0.75 ETH',
      amountUsd: '- $2,562.00',
      status: 'completed',
      statusText: isVN ? 'Hoàn tất' : 'Completed',
      txHash: '0x33e4...51fa',
      category: '3D & Animation'
    },
    {
      id: 'tx-4',
      type: 'buy_asset',
      typeName: isVN ? 'Mua asset' : 'Buy asset',
      typeBadgeColor: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 border border-purple-200 dark:border-purple-800',
      title: 'Web3 dApp Starter Template',
      timestamp: '08/05/2025 09:15',
      amountEth: '- 0.50 ETH',
      amountUsd: '- $1,708.00',
      status: 'completed',
      statusText: isVN ? 'Hoàn tất' : 'Completed',
      txHash: '0x94c1...8812',
      category: 'Code & Smart Contracts'
    },
    {
      id: 'tx-5',
      type: 'escrow_deposit',
      typeName: isVN ? 'Escrow deposit' : 'Escrow deposit',
      typeBadgeColor: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-200 dark:border-amber-800',
      title: 'DeFi Lending Mobile App MVP',
      timestamp: '05/05/2025 11:00',
      amountEth: '- 2.48 ETH',
      amountUsd: '- $8,475.00',
      status: 'completed',
      statusText: isVN ? 'Hoàn tất' : 'Completed',
      txHash: '0x12d5...77c8',
      category: 'Full-Stack Development'
    }
  ];

  const filteredTransactions = transactions.filter(t => {
    if (txFilter === 'all') return true;
    return t.type === txFilter;
  });

  // Calculate SVG Line Chart path
  const chartHeight = 180;
  const chartWidth = 540;
  const maxEth = 4.0;
  
  const getCoordinates = (index: number, eth: number) => {
    const x = (index / (timeSeriesData.length - 1)) * (chartWidth - 40) + 20;
    const y = chartHeight - (eth / maxEth) * (chartHeight - 30) - 10;
    return { x, y };
  };

  const points = timeSeriesData.map((d, i) => getCoordinates(i, d.eth));
  const pathString = points.reduce((acc, point, i, arr) => {
    if (i === 0) return `M ${point.x} ${point.y}`;
    const prev = arr[i - 1];
    const cp1x = prev.x + (point.x - prev.x) / 2;
    const cp1y = prev.y;
    const cp2x = prev.x + (point.x - prev.x) / 2;
    const cp2y = point.y;
    return `${acc} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${point.x} ${point.y}`;
  }, '');

  const areaString = `${pathString} L ${points[points.length - 1].x} ${chartHeight} L ${points[0].x} ${chartHeight} Z`;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* ----------------- TOP HEADER ----------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
            Spending Dashboard
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1">
            {isVN 
              ? 'Tổng quan chi tiêu và tài sản của bạn trên nền tảng' 
              : 'Overview of your spending and assets on the platform'}
          </p>
        </div>

        {/* Period Selector Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsTimeDropdownOpen(!isTimeDropdownOpen)}
            className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 shadow-xs hover:border-blue-500 transition-all cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>
              {selectedTimeRange === '7d' ? (isVN ? '7 ngày qua' : 'Last 7 days') :
               selectedTimeRange === '30d' ? (isVN ? '30 ngày qua' : 'Last 30 days') :
               selectedTimeRange === '90d' ? (isVN ? '90 ngày qua' : 'Last 90 days') : (isVN ? 'Năm nay' : 'This Year')}
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isTimeDropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          <AnimatePresence>
            {isTimeDropdownOpen && (
              <motion.div
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 5 }}
                className="absolute right-0 mt-1.5 w-44 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-20 py-1.5 overflow-hidden"
              >
                {[
                  { id: '7d', labelVN: '7 ngày qua', labelEN: 'Last 7 days' },
                  { id: '30d', labelVN: '30 ngày qua', labelEN: 'Last 30 days' },
                  { id: '90d', labelVN: '90 ngày qua', labelEN: 'Last 90 days' },
                  { id: 'year', labelVN: 'Năm nay (2025)', labelEN: 'This Year (2025)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => {
                      setSelectedTimeRange(opt.id);
                      setIsTimeDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer flex items-center justify-between ${
                      selectedTimeRange === opt.id 
                        ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400' 
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span>{isVN ? opt.labelVN : opt.labelEN}</span>
                    {selectedTimeRange === opt.id && <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* ----------------- 4 METRICS CARDS (EXACT MATCH TO IMAGE) ----------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        
        {/* Card 1: Total spent */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs hover:border-purple-300 dark:hover:border-purple-800/60 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isVN ? 'Tổng chi tiêu' : 'Total spent'}
            </span>
            <div className="w-8 h-8 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-bold text-slate-900 dark:text-white font-mono tracking-tight">
              12.458 ETH
            </h3>
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1 font-mono">
              ≈ $42,560.32
            </p>
          </div>
        </div>

        {/* Card 2: Active escrows */}
        <div 
          onClick={onNavigateToEscrow}
          className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs hover:border-emerald-300 dark:hover:border-emerald-800/60 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isVN ? 'Ký quỹ đang active' : 'Active escrows'}
            </span>
            <div className="w-8 h-8 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-bold text-slate-900 dark:text-white font-mono tracking-tight">
              3.25 ETH
            </h3>
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1 font-mono">
              ≈ $11,120.40
            </p>
          </div>
        </div>

        {/* Card 3: Completed purchases */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs hover:border-indigo-300 dark:hover:border-indigo-800/60 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isVN ? 'Đơn hàng hoàn tất' : 'Completed purchases'}
            </span>
            <div className="w-8 h-8 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-bold text-slate-900 dark:text-white font-mono tracking-tight">
              8.73 ETH
            </h3>
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1 font-mono">
              ≈ $29,842.16
            </p>
          </div>
        </div>

        {/* Card 4: Assets owned */}
        <div 
          onClick={onNavigateToMarketplace}
          className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs hover:border-blue-300 dark:hover:border-blue-800/60 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isVN ? 'Tài sản sở hữu' : 'Assets owned'}
            </span>
            <div className="w-8 h-8 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-bold text-slate-900 dark:text-white font-mono tracking-tight">
              24
            </h3>
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1">
              NFTs & Files
            </p>
          </div>
        </div>

      </div>

      {/* ----------------- CHARTS ROW (TIME SERIES & DONUT BREAKDOWN) ----------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Chart: Chi tiêu theo thời gian (2/3 width) */}
        <div className="lg:col-span-2 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
                {isVN ? 'Chi tiêu theo thời gian' : 'Spending over time'}
              </h2>
              <p className="text-xs font-semibold text-slate-400 mt-0.5">
                {isVN ? 'Đơn vị tính bằng ETH qua các mốc thời gian' : 'Aggregated ETH spending across key dates'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-600" />
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ETH Volume</span>
            </div>
          </div>

          {/* SVG Interactive Curve Chart */}
          <div className="relative w-full h-[220px] flex items-center justify-center pt-2">
            {/* Background Grid Lines & Y-axis */}
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none text-[10px] font-mono font-bold text-slate-400 dark:text-slate-600">
              <div className="flex items-center w-full border-b border-dashed border-slate-100 dark:border-slate-800/60 pb-1">
                <span className="w-10">4 ETH</span>
                <div className="flex-1" />
              </div>
              <div className="flex items-center w-full border-b border-dashed border-slate-100 dark:border-slate-800/60 pb-1">
                <span className="w-10">3 ETH</span>
                <div className="flex-1" />
              </div>
              <div className="flex items-center w-full border-b border-dashed border-slate-100 dark:border-slate-800/60 pb-1">
                <span className="w-10">2 ETH</span>
                <div className="flex-1" />
              </div>
              <div className="flex items-center w-full border-b border-dashed border-slate-100 dark:border-slate-800/60 pb-1">
                <span className="w-10">1 ETH</span>
                <div className="flex-1" />
              </div>
              <div className="flex items-center w-full border-b border-slate-200 dark:border-slate-700/60 pb-1">
                <span className="w-10">0 ETH</span>
                <div className="flex-1" />
              </div>
            </div>

            {/* SVG Graph */}
            <svg 
              viewBox={`0 0 ${chartWidth} ${chartHeight}`} 
              className="w-full h-[180px] overflow-visible pl-10"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id="spendingGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Area fill */}
              <path d={areaString} fill="url(#spendingGradient)" />

              {/* Stroke line */}
              <path 
                d={pathString} 
                fill="none" 
                stroke="#8B5CF6" 
                strokeWidth="2.5" 
                strokeLinecap="round" 
              />

              {/* Points */}
              {points.map((p, idx) => {
                const isSelected = activeChartPoint === idx;
                return (
                  <g 
                    key={idx} 
                    className="cursor-pointer transition-all"
                    onClick={() => setActiveChartPoint(idx)}
                  >
                    <circle 
                      cx={p.x} 
                      cy={p.y} 
                      r={isSelected ? 6 : 4} 
                      fill={isSelected ? '#8B5CF6' : '#FFFFFF'} 
                      stroke="#8B5CF6" 
                      strokeWidth={isSelected ? 3 : 2} 
                      className="transition-all hover:scale-125"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Floating Tooltip matching image (e.g. 2.48 ETH | 05/05/2025) */}
            {activeChartPoint !== null && (
              <div 
                className="absolute z-10 -translate-x-1/2 pointer-events-none transition-all duration-200"
                style={{
                  left: `${((points[activeChartPoint].x + 40) / (chartWidth + 40)) * 100}%`,
                  top: `${(points[activeChartPoint].y / chartHeight) * 140}px`
                }}
              >
                <div className="bg-slate-900 text-white dark:bg-black border border-slate-700 px-3 py-1.5 rounded-xl shadow-xl text-center">
                  <p className="text-xs font-bold font-mono text-purple-400">
                    {timeSeriesData[activeChartPoint].eth} ETH
                  </p>
                  <p className="text-[10px] font-bold text-slate-300">
                    {timeSeriesData[activeChartPoint].date}/2025
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* X-Axis Labels */}
          <div className="flex justify-between pl-10 pt-2 text-[10px] font-bold font-mono text-slate-400 dark:text-slate-500">
            {timeSeriesData.map((d, i) => (
              <span 
                key={i} 
                onClick={() => setActiveChartPoint(i)}
                className={`cursor-pointer hover:text-purple-600 transition-colors ${activeChartPoint === i ? 'text-purple-600 dark:text-purple-400 font-extrabold' : ''}`}
              >
                {d.date}
              </span>
            ))}
          </div>
        </div>

        {/* Right Chart: Phân bố chi tiêu (1/3 width Donut) */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xs flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
              {isVN ? 'Phân bố chi tiêu' : 'Spending breakdown'}
            </h2>
            <p className="text-xs font-semibold text-slate-400 mt-0.5">
              {isVN ? 'Tỷ lệ theo từng danh mục dịch vụ' : 'Ratio per service category'}
            </p>
          </div>

          {/* Donut Chart with Center Text (Matching 12.45 ETH Tổng chi) */}
          <div className="relative flex items-center justify-center my-4">
            <svg className="w-44 h-44 transform -rotate-90" viewBox="0 0 100 100">
              {/* Slices calculated with strokeDasharray */}
              {/* Total circumference = 2 * PI * 38 ≈ 238.76 */}
              {(() => {
                let accumulatedOffset = 0;
                const circumference = 238.76;
                return donutData.map((item, idx) => {
                  const dashLength = (item.percent / 100) * circumference;
                  const strokeDasharray = `${dashLength} ${circumference - dashLength}`;
                  const strokeDashoffset = -accumulatedOffset;
                  accumulatedOffset += dashLength;

                  return (
                    <circle
                      key={idx}
                      cx="50"
                      cy="50"
                      r="38"
                      fill="transparent"
                      stroke={item.color}
                      strokeWidth="13"
                      strokeDasharray={strokeDasharray}
                      strokeDashoffset={strokeDashoffset}
                      className="transition-all duration-300 cursor-pointer hover:opacity-85"
                      onMouseEnter={() => setHoveredDonutSegment(idx)}
                      onMouseLeave={() => setHoveredDonutSegment(null)}
                    />
                  );
                });
              })()}
            </svg>

            {/* Donut Center Label */}
            <div className="absolute text-center pointer-events-none">
              <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white font-mono leading-none">
                12.45 ETH
              </p>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">
                {isVN ? 'Tổng chi' : 'Total spent'}
              </p>
            </div>
          </div>

          {/* Donut Legend */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/60">
            {donutData.map((item, idx) => (
              <div 
                key={idx} 
                onMouseEnter={() => setHoveredDonutSegment(idx)}
                onMouseLeave={() => setHoveredDonutSegment(null)}
                className={`flex items-center justify-between text-xs font-bold px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                  hoveredDonutSegment === idx ? 'bg-slate-50 dark:bg-slate-800/40' : ''
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-slate-700 dark:text-slate-300">{item.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 text-[11px] font-mono">{item.eth}</span>
                  <span className="text-slate-900 dark:text-white font-bold font-mono">{item.percent}%</span>
                </div>
              </div>
            ))}
          </div>

        </div>

      </div>

      {/* ----------------- BOTTOM RECENT TRANSACTIONS TABLE ----------------- */}
      <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
              {isVN ? 'Giao dịch gần đây' : 'Recent Transactions'}
            </h2>
            <p className="text-xs font-semibold text-slate-400 mt-0.5">
              {isVN ? 'Lịch sử thanh toán mua asset và nạp tiền ký quỹ' : 'Payment history of asset purchases and escrow funding'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-slate-100 dark:bg-slate-800/70 p-1 rounded-xl text-xs font-bold text-slate-500">
              <button 
                onClick={() => setTxFilter('all')}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${txFilter === 'all' ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs font-extrabold' : 'hover:text-slate-800 dark:hover:text-slate-200'}`}
              >
                {isVN ? 'Tất cả' : 'All'}
              </button>
              <button 
                onClick={() => setTxFilter('buy_asset')}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${txFilter === 'buy_asset' ? 'bg-white dark:bg-slate-900 text-purple-600 shadow-xs font-extrabold' : 'hover:text-slate-800 dark:hover:text-slate-200'}`}
              >
                {isVN ? 'Mua Asset' : 'Assets'}
              </button>
              <button 
                onClick={() => setTxFilter('escrow_deposit')}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${txFilter === 'escrow_deposit' ? 'bg-white dark:bg-slate-900 text-amber-600 shadow-xs font-extrabold' : 'hover:text-slate-800 dark:hover:text-slate-200'}`}
              >
                {isVN ? 'Ký quỹ Escrow' : 'Escrow'}
              </button>
            </div>

            <button 
              onClick={() => setSelectedTx(transactions[0])}
              className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline px-2 py-1 cursor-pointer"
            >
              {isVN ? 'Xem tất cả' : 'View all'}
            </button>
          </div>
        </div>

        {/* Transaction Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">{isVN ? 'Loại' : 'Type'}</th>
                <th className="py-3 px-4">{isVN ? 'Mô tả' : 'Description'}</th>
                <th className="py-3 px-4">{isVN ? 'Thời gian' : 'Date / Time'}</th>
                <th className="py-3 px-4">{isVN ? 'Số tiền' : 'Amount'}</th>
                <th className="py-3 px-4">{isVN ? 'Trạng thái' : 'Status'}</th>
                <th className="py-3 px-4 text-right">{isVN ? 'Chi tiết' : 'Details'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs font-semibold">
              {filteredTransactions.map((tx) => (
                <tr 
                  key={tx.id}
                  onClick={() => setSelectedTx(tx)}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors cursor-pointer group"
                >
                  {/* Type */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${tx.typeBadgeColor}`}>
                      {tx.typeName}
                    </span>
                  </td>

                  {/* Description */}
                  <td className="py-3.5 px-4">
                    <div className="flex flex-col">
                      <span className="font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {tx.title}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">
                        {tx.category} • TX: {tx.txHash}
                      </span>
                    </div>
                  </td>

                  {/* Timestamp */}
                  <td className="py-3.5 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                    {tx.timestamp}
                  </td>

                  {/* Amount */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex flex-col">
                      <span className="font-bold text-rose-600 dark:text-rose-400 font-mono">
                        {tx.amountEth}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {tx.amountUsd}
                      </span>
                    </div>
                  </td>

                  {/* Status */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    {tx.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        {tx.statusText}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                        {tx.statusText}
                      </span>
                    )}
                  </td>

                  {/* Action */}
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <button className="p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors">
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ----------------- TRANSACTION RECEIPT MODAL ----------------- */}
      <AnimatePresence>
        {selectedTx && (
          <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 max-w-md w-full rounded-3xl p-6 sm:p-8 shadow-2xl relative"
            >
              <button
                onClick={() => setSelectedTx(null)}
                className="absolute top-6 right-6 p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-5">
                <div className="w-12 h-12 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <CreditCard className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-heading">
                    {isVN ? 'Biên lai giao dịch On-Chain' : 'On-Chain Transaction Receipt'}
                  </h3>
                  <p className="text-xs font-mono text-slate-400">{selectedTx.txHash}</p>
                </div>
              </div>

              <div className="space-y-3 bg-slate-50 dark:bg-slate-900/40 p-4 rounded-2xl border border-slate-200/60 dark:border-slate-800 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">{isVN ? 'Mục chi tiêu' : 'Item'}:</span>
                  <span className="font-bold text-slate-900 dark:text-white">{selectedTx.title}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">{isVN ? 'Danh mục' : 'Category'}:</span>
                  <span className="font-bold text-slate-700 dark:text-slate-300">{selectedTx.category}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">{isVN ? 'Số tiền thanh toán' : 'Paid Amount'}:</span>
                  <span className="font-bold text-rose-600 dark:text-rose-400 font-mono text-sm">{selectedTx.amountEth}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">{isVN ? 'Thời gian' : 'Time'}:</span>
                  <span className="font-mono text-slate-600 dark:text-slate-400">{selectedTx.timestamp}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">{isVN ? 'Mạng Blockchain' : 'Network'}:</span>
                  <span className="font-bold text-blue-600 dark:text-blue-400">Avalanche C-Chain / Arbitrum L2</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">{isVN ? 'Trạng thái' : 'Status'}:</span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                    VERIFIED & FINALIZED
                  </span>
                </div>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  onClick={() => setSelectedTx(null)}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl transition-all shadow-md shadow-blue-500/10 cursor-pointer"
                >
                  {isVN ? 'Đóng biên lai' : 'Close Receipt'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
