"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Download, 
  Calendar,  
  FileText, 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  Layers, 
  ChevronRight,  
  Printer, 
  X, 
  Sparkles,
  ShieldCheck,
  Receipt,
  ArrowLeft,
  type LucideIcon
} from 'lucide-react';

interface FinancialReportExportViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  userRole?: 'client' | 'freelancer' | 'admin';
  onBack?: () => void;
}

interface ReportCategoryItem {
  id: string;
  title: string;
  desc: string;
  icon: LucideIcon;
  color: string;
  count: number;
  totalEth: string;
}

export default function FinancialReportExportView({
  lang,
  onBack
}: FinancialReportExportViewProps) {
  const isVN = lang === 'VN';

  // Filter States (matching image: 01/05/2025 - 31/05/2025)
  const [dateRange, setDateRange] = useState<string>('01/05/2025 - 31/05/2025');
  const [reportType, setReportType] = useState<string>('all');
  const [isExportingCSV, setIsExportingCSV] = useState(false);
  const [showPDFModal, setShowPDFModal] = useState(false);
  const [selectedReportDetail, setSelectedReportDetail] = useState<ReportCategoryItem | null>(null);
  const [activeBarIndex, setActiveBarIndex] = useState<number | null>(5); // Default to 25/05

  // Income vs Expense Bar Chart Data (Dates matching image)
  const barChartData = [
    { date: '01/05', income: 4.8, expense: 3.2, incomeUsd: '$16,400', expenseUsd: '$10,950' },
    { date: '05/05', income: 3.2, expense: 4.5, incomeUsd: '$10,950', expenseUsd: '$15,400' },
    { date: '10/05', income: 5.1, expense: 2.8, incomeUsd: '$17,450', expenseUsd: '$9,580' },
    { date: '15/05', income: 6.2, expense: 3.9, incomeUsd: '$21,200', expenseUsd: '$13,350' },
    { date: '20/05', income: 7.5, expense: 4.8, incomeUsd: '$25,680', expenseUsd: '$16,430' },
    { date: '25/05', income: 8.4, expense: 5.2, incomeUsd: '$28,750', expenseUsd: '$17,800' },
    { date: '30/05', income: 5.9, expense: 3.7, incomeUsd: '$20,200', expenseUsd: '$12,660' },
  ];

  // Report detail cards matching image
  const reportCategories: ReportCategoryItem[] = [
    {
      id: 'all_tx',
      title: isVN ? 'Tất cả giao dịch' : 'All Transactions',
      desc: isVN ? 'Đầy đủ lịch sử giao dịch' : 'Complete transaction history',
      icon: Layers,
      color: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800',
      count: 48,
      totalEth: '44.00 ETH'
    },
    {
      id: 'asset_revenue',
      title: isVN ? 'Doanh thu từ bán asset' : 'Asset Sales Revenue',
      desc: isVN ? 'Chi tiết các giao dịch bán hàng' : 'Detailed sales & NFT royalties',
      icon: DollarSign,
      color: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800',
      count: 26,
      totalEth: '25.68 ETH'
    },
    {
      id: 'platform_fees',
      title: isVN ? 'Chi phí nền tảng' : 'Platform & Gas Fees',
      desc: isVN ? 'Phí dịch vụ và gas fee' : 'Smart contract service & gas fees',
      icon: Receipt,
      color: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800',
      count: 14,
      totalEth: '2.45 ETH'
    },
    {
      id: 'tax_estimation',
      title: isVN ? 'Thuế (ước tính)' : 'Tax Estimation (Est.)',
      desc: isVN ? 'Tổng hợp để khai thuế' : 'Compiled for corporate tax filings',
      icon: FileText,
      color: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-200 dark:border-purple-800',
      count: 8,
      totalEth: '1.47 ETH'
    }
  ];

  // Actual CSV Generator
  const handleExportCSV = () => {
    setIsExportingCSV(true);
    setTimeout(() => {
      const csvContent = [
        ['Date', 'Type', 'Description', 'Income (ETH)', 'Expense (ETH)', 'Net (ETH)', 'TxHash', 'Status'],
        ['01/05/2025', 'Asset Sale', 'UI Design System', '4.80', '0.00', '+4.80', '0x1a8f...99d2', 'Finalized'],
        ['05/05/2025', 'Escrow Deposit', 'Full-Stack dApp Dev', '0.00', '4.50', '-4.50', '0x7e2c...11a4', 'Completed'],
        ['10/05/2025', 'Royalty Claim', 'Music Beat Pack #4', '5.10', '0.00', '+5.10', '0x88bb...33c9', 'Finalized'],
        ['15/05/2025', 'Platform Fee', 'Arbitrum Gas & Service', '0.00', '3.90', '-3.90', '0x22de...55fa', 'Finalized'],
        ['20/05/2025', 'Staking Reward', 'Validator Yield May', '7.50', '0.00', '+7.50', '0x44aa...8811', 'Finalized'],
        ['25/05/2025', 'Consulting Gig', 'Smart Contract Audit', '8.40', '0.00', '+8.40', '0x9911...44bb', 'Finalized'],
        ['30/05/2025', 'Software License', 'Code Template Pro v2', '5.90', '0.00', '+5.90', '0x55ff...22ee', 'Finalized'],
      ].map(e => e.join(',')).join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `Prova_Financial_Report_${dateRange.replace(/[\s/]/g, '_')}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setIsExportingCSV(false);
    }, 800);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* ----------------- HEADER ----------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              title={isVN ? "Quay lại" : "Go back"}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
              {isVN ? 'Export báo cáo tài chính' : 'Financial Statement Export'}
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1">
              {isVN 
                ? 'Tải xuống báo cáo giao dịch, doanh thu và chi phí theo thời gian' 
                : 'Download transaction, revenue and expense reports for accounting and tax compliance'}
            </p>
          </div>
        </div>
      </div>

      {/* ----------------- FILTER BAR (MATCHING IMAGE EXACTLY) ----------------- */}
      <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
            {/* Date Range Selector */}
            <div className="flex-1 max-w-xs">
              <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">
                {isVN ? 'Chọn khoảng thời gian' : 'Date range'}
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {/* Report Type Selector */}
            <div className="w-full sm:w-48">
              <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">
                {isVN ? 'Loại báo cáo' : 'Report Type'}
              </label>
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="all">{isVN ? 'Tất cả' : 'All Reports'}</option>
                <option value="revenue">{isVN ? 'Doanh thu' : 'Revenue Only'}</option>
                <option value="expense">{isVN ? 'Chi phí' : 'Expenses Only'}</option>
                <option value="tax">{isVN ? 'Khai thuế (Tax)' : 'Tax Statements'}</option>
              </select>
            </div>
          </div>

          {/* Action Buttons: Export CSV & Export PDF (Matching Image) */}
          <div className="flex items-center gap-3 pt-2 lg:pt-0">
            <button
              onClick={handleExportCSV}
              disabled={isExportingCSV}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-extrabold rounded-xl transition-all shadow-xs cursor-pointer active:scale-95"
            >
              <Download className={`w-4 h-4 text-blue-600 dark:text-blue-400 ${isExportingCSV ? 'animate-bounce' : ''}`} />
              <span>{isExportingCSV ? (isVN ? 'Đang xuất...' : 'Exporting...') : 'Export CSV'}</span>
            </button>

            <button
              onClick={() => setShowPDFModal(true)}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 bg-brand-cobalt hover:bg-[#0042D0] text-white text-xs font-extrabold rounded-xl transition-all shadow-md shadow-[#0052FF]/15 cursor-pointer active:scale-95"
            >
              <Download className="w-4 h-4" />
              <span>Export PDF</span>
            </button>
          </div>

        </div>
      </div>

      {/* ----------------- 4 METRICS CARDS (EXACT MATCH TO IMAGE) ----------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        
        {/* Card 1: Tổng thu nhập */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isVN ? 'Tổng thu nhập' : 'Total Revenue'}
            </span>
            <div className="w-8 h-8 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono tracking-tight">
              25.68 ETH
            </h3>
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1 font-mono">
              ≈ $87,452.30
            </p>
          </div>
        </div>

        {/* Card 2: Tổng chi phí */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isVN ? 'Tổng chi phí' : 'Total Expenses'}
            </span>
            <div className="w-8 h-8 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-bold text-rose-600 dark:text-rose-400 font-mono tracking-tight">
              18.32 ETH
            </h3>
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1 font-mono">
              ≈ $62,730.14
            </p>
          </div>
        </div>

        {/* Card 3: Lợi nhuận ròng */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isVN ? 'Lợi nhuận ròng' : 'Net Profit'}
            </span>
            <div className="w-8 h-8 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-bold text-blue-600 dark:text-blue-400 font-mono tracking-tight">
              7.36 ETH
            </h3>
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1 font-mono">
              ≈ $24,722.16
            </p>
          </div>
        </div>

        {/* Card 4: Số giao dịch */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isVN ? 'Số giao dịch' : 'Total Transactions'}
            </span>
            <div className="w-8 h-8 rounded-full bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-bold text-slate-900 dark:text-white font-mono tracking-tight">
              48
            </h3>
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1">
              {isVN ? 'Giao dịch on-chain' : 'On-chain records'}
            </p>
          </div>
        </div>

      </div>

      {/* ----------------- BOTTOM ROW: BIỂU ĐỒ THU CHI (60%) & BÁO CÁO CHI TIẾT (40%) ----------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        
        {/* Left 3/5: Biểu đồ thu chi */}
        <div className="lg:col-span-3 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
                  {isVN ? 'Biểu đồ thu chi' : 'Income vs Expense'}
                </h2>
                <p className="text-xs font-semibold text-slate-400 mt-0.5">
                  {isVN ? 'So sánh dòng tiền theo từng tuần trong tháng' : 'Weekly cash flow comparison in ETH'}
                </p>
              </div>

              {/* Legend matching image */}
              <div className="flex items-center gap-4 text-xs font-bold">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-[#8B5CF6]" />
                  <span className="text-slate-600 dark:text-slate-300">{isVN ? 'Thu nhập' : 'Income'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-[#38BDF8]" />
                  <span className="text-slate-600 dark:text-slate-300">{isVN ? 'Chi phí' : 'Expense'}</span>
                </div>
              </div>
            </div>

            {/* Custom Bar Chart View */}
            <div className="relative h-56 flex items-end justify-between gap-3 pt-8 pb-6 border-b border-slate-100 dark:border-slate-800/80">
              
              {/* Y-Axis guide lines */}
              <div className="absolute inset-0 flex flex-col justify-between pointer-events-none text-[9px] font-mono text-slate-400 dark:text-slate-600">
                <div className="border-b border-dashed border-slate-100 dark:border-slate-800/50 pb-0.5">8 ETH</div>
                <div className="border-b border-dashed border-slate-100 dark:border-slate-800/50 pb-0.5">6 ETH</div>
                <div className="border-b border-dashed border-slate-100 dark:border-slate-800/50 pb-0.5">4 ETH</div>
                <div className="border-b border-dashed border-slate-100 dark:border-slate-800/50 pb-0.5">2 ETH</div>
                <div className="border-b border-slate-200 dark:border-slate-700/60 pb-0.5">0 ETH</div>
              </div>

              {/* Bars Columns */}
              {barChartData.map((item, idx) => {
                const isSelected = activeBarIndex === idx;
                const maxVal = 9.0;
                const incomeHeight = (item.income / maxVal) * 100;
                const expenseHeight = (item.expense / maxVal) * 100;

                return (
                  <div 
                    key={idx}
                    onClick={() => setActiveBarIndex(idx)}
                    className="relative flex-1 flex items-end justify-center gap-1.5 h-full z-10 cursor-pointer group"
                  >
                    {/* Income Bar (Purple) */}
                    <div 
                      style={{ height: `${incomeHeight}%` }}
                      className={`w-3.5 sm:w-5 rounded-t-md bg-[#8B5CF6] transition-all duration-300 group-hover:brightness-110 ${
                        isSelected ? 'ring-2 ring-purple-400 ring-offset-2 dark:ring-offset-[#121824]' : 'opacity-90'
                      }`}
                    />

                    {/* Expense Bar (Cyan) */}
                    <div 
                      style={{ height: `${expenseHeight}%` }}
                      className={`w-3.5 sm:w-5 rounded-t-md bg-[#38BDF8] transition-all duration-300 group-hover:brightness-110 ${
                        isSelected ? 'ring-2 ring-cyan-400 ring-offset-2 dark:ring-offset-[#121824]' : 'opacity-90'
                      }`}
                    />

                    {/* Floating Tooltip */}
                    {isSelected && (
                      <div className="absolute -top-12 left-1/2 -translate-x-1/2 bg-slate-900 text-white dark:bg-black border border-slate-700 px-2.5 py-1 rounded-xl shadow-xl whitespace-nowrap z-20 pointer-events-none text-[10px] font-bold">
                        <p className="text-purple-300">+{item.income} ETH ({item.incomeUsd})</p>
                        <p className="text-cyan-300">-{item.expense} ETH ({item.expenseUsd})</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* X-Axis labels */}
            <div className="flex justify-between pt-2 text-[10px] font-mono font-bold text-slate-400 dark:text-slate-500">
              {barChartData.map((d, i) => (
                <span 
                  key={i} 
                  onClick={() => setActiveBarIndex(i)}
                  className={`cursor-pointer hover:text-slate-800 dark:hover:text-slate-200 transition-colors ${activeBarIndex === i ? 'text-blue-600 dark:text-blue-400 font-extrabold' : ''}`}
                >
                  {d.date}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Right 2/5: Báo cáo chi tiết */}
        <div className="lg:col-span-2 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xs flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white mb-1">
              {isVN ? 'Báo cáo chi tiết' : 'Detailed Statements'}
            </h2>
            <p className="text-xs font-semibold text-slate-400 mb-4">
              {isVN ? 'Chọn danh mục để xem chi tiết và tải mẫu khai thuế' : 'Select category to inspect audit items'}
            </p>

            <div className="space-y-3">
              {reportCategories.map((cat) => {
                const IconComponent = cat.icon;
                return (
                  <div
                    key={cat.id}
                    onClick={() => setSelectedReportDetail(cat)}
                    className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${cat.color} group-hover:scale-105 transition-transform`}>
                        <IconComponent className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {cat.title}
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">
                          {cat.desc}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              {isVN ? 'Chuẩn kế toán IFRS & Web3 Tax' : 'IFRS & Web3 Compliant Tax Ledger'}
            </span>
          </div>
        </div>

      </div>

      {/* ----------------- PDF TAX & ACCOUNTING MODAL ----------------- */}
      <AnimatePresence>
        {showPDFModal && (
          <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 max-w-2xl w-full rounded-3xl p-6 sm:p-8 shadow-2xl relative max-h-[90vh] overflow-y-auto"
            >
              <button
                onClick={() => setShowPDFModal(false)}
                className="absolute top-6 right-6 p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Printer className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                    {isVN ? 'Bản in Báo Cáo Tài Chính & Khai Thuế' : 'Financial Statement & Tax Report'}
                  </h3>
                  <p className="text-xs font-mono text-slate-400">
                    Prova Protocol • Period: {dateRange}
                  </p>
                </div>
              </div>

              {/* Printable Document Box */}
              <div className="bg-slate-50 dark:bg-slate-900/60 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4 font-sans text-xs">
                <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <p className="font-extrabold text-sm text-slate-900 dark:text-white">PROVA PROTOCOL LTD.</p>
                    <p className="text-slate-400 text-[10px]">Avalanche C-Chain & Arbitrum Smart Escrow</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-slate-700 dark:text-slate-300">Statement ID: #PROVA-TAX-2025-05</p>
                    <p className="text-slate-400 text-[10px]">Date: 31/05/2025</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 py-2">
                  <div className="p-3 bg-white dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700/60">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">{isVN ? 'Tổng doanh thu (Gross)' : 'Gross Revenue'}</span>
                    <p className="text-base font-bold text-emerald-600 font-mono">25.6800 ETH</p>
                    <p className="text-[10px] text-slate-400 font-mono">≈ $87,452.30 USD</p>
                  </div>
                  <div className="p-3 bg-white dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700/60">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">{isVN ? 'Tổng chi phí & Gas' : 'Total Expenses & Gas'}</span>
                    <p className="text-base font-bold text-rose-600 font-mono">18.3200 ETH</p>
                    <p className="text-[10px] text-slate-400 font-mono">≈ $62,730.14 USD</p>
                  </div>
                </div>

                <div className="p-3 bg-blue-50 dark:bg-blue-950/30 rounded-xl border border-blue-200 dark:border-blue-800 flex justify-between items-center">
                  <span className="font-extrabold text-slate-900 dark:text-white">{isVN ? 'Thu nhập chịu thuế ròng (Net Taxable Income)' : 'Net Taxable Income'}:</span>
                  <span className="text-base font-bold text-blue-600 dark:text-blue-400 font-mono">+7.3600 ETH ($24,722.16)</span>
                </div>

                <p className="text-[10px] text-slate-400 leading-relaxed italic">
                  * Báo cáo được tạo tự động từ sổ cái hợp đồng thông minh Smart Escrow Prova. Chứng chỉ xác thực tính toán đã được đối chiếu băm on-chain.
                </p>
              </div>

              <div className="mt-6 flex gap-3">
                <button
                  onClick={() => setShowPDFModal(false)}
                  className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-extrabold rounded-xl hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  {isVN ? 'Đóng' : 'Close'}
                </button>
                <button
                  onClick={() => {
                    window.print();
                    setShowPDFModal(false);
                  }}
                  className="flex-1 py-3 bg-brand-cobalt hover:bg-[#0042D0] text-white text-xs font-extrabold rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isVN ? 'In / Lưu PDF ngay' : 'Print / Save PDF'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ----------------- CATEGORY DETAIL MODAL ----------------- */}
      <AnimatePresence>
        {selectedReportDetail && (
          <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 max-w-lg w-full rounded-3xl p-6 sm:p-8 shadow-2xl relative"
            >
              <button
                onClick={() => setSelectedReportDetail(null)}
                className="absolute top-6 right-6 p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-5">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center border ${selectedReportDetail.color}`}>
                  <selectedReportDetail.icon className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-heading">
                    {selectedReportDetail.title}
                  </h3>
                  <p className="text-xs font-semibold text-slate-400">{selectedReportDetail.desc}</p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800 space-y-2 text-xs mb-4">
                <div className="flex justify-between">
                  <span className="text-slate-400">{isVN ? 'Số mục ghi nhận' : 'Recorded entries'}:</span>
                  <span className="font-bold text-slate-900 dark:text-white">{selectedReportDetail.count} items</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">{isVN ? 'Tổng khối lượng ETH' : 'Total Volume'}:</span>
                  <span className="font-bold text-blue-600 dark:text-blue-400 font-mono text-sm">{selectedReportDetail.totalEth}</span>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setSelectedReportDetail(null)}
                  className="flex-1 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-extrabold rounded-xl hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  {isVN ? 'Đóng' : 'Close'}
                </button>
                <button
                  onClick={() => {
                    handleExportCSV();
                    setSelectedReportDetail(null);
                  }}
                  className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl transition-all shadow-md shadow-blue-500/10 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isVN ? 'Tải mục này (.CSV)' : 'Download this (.CSV)'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
