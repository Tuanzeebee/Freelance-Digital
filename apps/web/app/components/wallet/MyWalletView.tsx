"use client";

import React from 'react';
import { 
  Wallet, 
  ChevronDown, 
  Eye, 
  CheckCircle, 
  Clock, 
  ArrowUpRight, 
  ArrowDownLeft, 
  ArrowRightLeft,
  Filter,
  MoreVertical,
  ShieldCheck
} from 'lucide-react';

interface MyWalletViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
}

export default function MyWalletView({ lang = 'VN' }: MyWalletViewProps) {
  const t = {
    VN: {
      title: "Ví của tôi",
      desc: "Quản lý tài sản số và giao dịch của bạn",
      deposit: "Nạp",
      withdraw: "Rút",
      transfer: "Chuyển",
      estAsset: "Tổng tài sản ước tính",
      days7: "7 ngày",
      bal: "Số dư ví",
      escrow: "Đang ký quỹ",
      pending: "Chờ nhận",
      received: "Đã nhận",
      assetHeader: "Tài sản",
      assetCol: "Tài sản",
      balCol: "Số dư",
      priceCol: "Giá (USD)",
      valCol: "Giá trị (USD)"
    },
    EN: {
      title: "My Wallet",
      desc: "Manage your digital assets and transactions",
      deposit: "Deposit",
      withdraw: "Withdraw",
      transfer: "Transfer",
      estAsset: "Estimated Total Assets",
      days7: "7 days",
      bal: "Wallet Balance",
      escrow: "In Escrow",
      pending: "Pending",
      received: "Received",
      assetHeader: "Assets",
      assetCol: "Asset",
      balCol: "Balance",
      priceCol: "Price (USD)",
      valCol: "Value (USD)"
    }
  }[lang];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="text-left">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {t.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-1">
            {t.desc}
          </p>
        </div>

        {/* Actions buttons */}
        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button className="flex items-center gap-1.5 px-4.5 py-2.5 rounded-xl bg-white dark:bg-[#1C2534] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-extrabold shadow-sm text-slate-700 dark:text-slate-200 transition-all active:scale-95 cursor-pointer">
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-500" />
            <span>{t.deposit}</span>
          </button>
          <button className="flex items-center gap-1.5 px-4.5 py-2.5 rounded-xl bg-white dark:bg-[#1C2534] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-extrabold shadow-sm text-slate-700 dark:text-slate-200 transition-all active:scale-95 cursor-pointer">
            <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" />
            <span>{t.withdraw}</span>
          </button>
          <button className="flex items-center gap-1.5 px-4.5 py-2.5 rounded-xl bg-[#0052FF] text-white hover:bg-[#0042D0] text-xs font-extrabold shadow-md shadow-[#0052FF]/10 transition-all active:scale-95 cursor-pointer">
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>{t.transfer}</span>
          </button>
        </div>
      </div>

      {/* Estimation Card and metrics row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Estimated assets large blue block chart element */}
        <div className="lg:col-span-2 rounded-3xl bg-gradient-to-br from-[#1E56FD] via-[#0A44FD] to-[#0135DE] p-6 text-white relative overflow-hidden shadow-xl shadow-[#0A44FD]/15 flex flex-col justify-between min-h-[220px]">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.12),transparent_40%)]" />
          
          {/* Top Row */}
          <div className="flex justify-between items-center z-10">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-white/80">{t.estAsset}</span>
              <Eye className="w-4 h-4 text-white/70 hover:text-white cursor-pointer" />
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/10 text-[10px] font-extrabold cursor-pointer">
              <span>{t.days7}</span>
              <ChevronDown className="w-3 h-3" />
            </div>
          </div>

          {/* Middle Row (Large balance indicator) */}
          <div className="my-3 z-10 text-left">
            <span className="text-3xl sm:text-4xl font-extrabold tracking-tight font-sans">2,458.75</span>
            <span className="text-lg font-extrabold tracking-wide ml-1.5 text-white/90">USD</span>
            <p className="text-xs font-bold text-white/80 mt-1 font-mono">≈ 0.0789 ETH</p>
          </div>

          {/* High-fidelity SVG chart replicating the line graph from the mockup exactly */}
          <div className="absolute bottom-0 left-0 right-0 h-[80px] pointer-events-none z-0">
            <svg viewBox="0 0 500 100" preserveAspectRatio="none" className="w-full h-full">
              <defs>
                <linearGradient id="chart-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              {/* Area Fill */}
              <path 
                d="M0,100 L0,80 Q70,40 140,65 T280,35 Q350,15 420,55 T500,20 L500,100 Z" 
                fill="url(#chart-grad)"
              />
              {/* Smooth trendline */}
              <path 
                d="M0,80 Q70,40 140,65 T280,35 Q350,15 420,55 T500,20" 
                fill="none" 
                stroke="#ffffff" 
                strokeWidth="2.5" 
                strokeLinecap="round"
              />
              {/* Glow points */}
              <circle cx="280" cy="35" r="4" fill="#ffffff" className="animate-pulse" />
              <circle cx="500" cy="20" r="4.5" fill="#ffffff" />
            </svg>
          </div>
        </div>

        {/* 4 smaller balance detail panels matching mockup precisely */}
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-4">
          <div className="rounded-2xl bg-white dark:bg-[#121824] p-4 border border-slate-200 dark:border-slate-800 flex items-center gap-3.5 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-[#0052FF]/10 text-[#0052FF] flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="text-left">
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500">{t.bal}</p>
              <p className="text-sm font-extrabold text-slate-800 dark:text-white mt-0.5">1,245.50 <span className="text-[10px] text-slate-400 dark:text-slate-500">USD</span></p>
              <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 leading-tight font-mono">0.0398 ETH</p>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121824] p-4 border border-slate-200 dark:border-slate-800 flex items-center gap-3.5 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="text-left">
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500">{t.escrow}</p>
              <p className="text-sm font-extrabold text-slate-800 dark:text-white mt-0.5">1,120.00 <span className="text-[10px] text-slate-400 dark:text-slate-500">USD</span></p>
              <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 leading-tight font-mono">0.0357 ETH</p>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121824] p-4 border border-slate-200 dark:border-slate-800 flex items-center gap-3.5 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-slate-500/10 text-slate-500 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="text-left">
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500">{t.pending}</p>
              <p className="text-sm font-extrabold text-slate-800 dark:text-white mt-0.5">93.25 <span className="text-[10px] text-slate-400 dark:text-slate-500">USD</span></p>
              <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 leading-tight font-mono">0.0034 ETH</p>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121824] p-4 border border-slate-200 dark:border-slate-800 flex items-center gap-3.5 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle className="w-5 h-5" />
            </div>
            <div className="text-left">
              <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500">{t.received}</p>
              <p className="text-sm font-extrabold text-slate-800 dark:text-white mt-0.5">2,340.20 <span className="text-[10px] text-slate-400 dark:text-slate-500">USD</span></p>
              <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 leading-tight font-mono">0.0745 ETH</p>
            </div>
          </div>
        </div>
      </div>

      {/* Asset Table exactly mimicking bottom panel */}
      <div className="rounded-3xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
            {t.assetHeader}
          </h2>
          <button className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer">
            <Filter className="w-4.5 h-4.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#10141F] text-[10px] font-extrabold uppercase text-slate-400 dark:text-slate-500 tracking-wider">
                <th className="py-4 px-6">{t.assetCol}</th>
                <th className="py-4 px-6 text-right">{t.balCol}</th>
                <th className="py-4 px-6 text-right">{t.priceCol}</th>
                <th className="py-4 px-6 text-right">{t.valCol}</th>
                <th className="py-4 px-6"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300">
              {/* ETH */}
              <tr className="hover:bg-slate-50/50 dark:hover:bg-[#161D2E] transition-colors">
                <td className="py-4 px-6 flex items-center gap-3">
                  <div className="w-7 h-7 rounded-full bg-[#ECF0FF] dark:bg-[#20293A] flex items-center justify-center text-[#0052FF] font-extrabold text-xs">
                    Ξ
                  </div>
                  <div>
                    <p className="font-extrabold text-slate-900 dark:text-white">Ethereum</p>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">ETH</p>
                  </div>
                </td>
                <td className="py-4 px-6 text-right font-mono font-bold">0.0789</td>
                <td className="py-4 px-6 text-right font-mono text-slate-400 dark:text-slate-500">3,105.25</td>
                <td className="py-4 px-6 text-right font-mono font-bold text-[#0052FF] dark:text-[#3B82F6]">245.89</td>
                <td className="py-4 px-6 text-center">
                  <button className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer">
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </td>
              </tr>

              {/* USDC */}
              <tr className="hover:bg-slate-50/50 dark:hover:bg-[#161D2E] transition-colors">
                <td className="py-4 px-6 flex items-center gap-3">
                  <div className="w-7 h-7 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-extrabold text-xs">
                    $
                  </div>
                  <div>
                    <p className="font-extrabold text-slate-900 dark:text-white">USD Coin</p>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">USDC</p>
                  </div>
                </td>
                <td className="py-4 px-6 text-right font-mono font-bold">1,245.50</td>
                <td className="py-4 px-6 text-right font-mono text-slate-400 dark:text-slate-500">1.00</td>
                <td className="py-4 px-6 text-right font-mono font-bold text-[#0052FF] dark:text-[#3B82F6]">1,245.50</td>
                <td className="py-4 px-6 text-center">
                  <button className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer">
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </td>
              </tr>

              {/* PROVA */}
              <tr className="hover:bg-slate-50/50 dark:hover:bg-[#161D2E] transition-colors">
                <td className="py-4 px-6 flex items-center gap-3">
                  <div className="w-7 h-7 rounded-full bg-blue-500/10 text-blue-500 flex items-center justify-center font-extrabold text-xs">
                    P
                  </div>
                  <div>
                    <p className="font-extrabold text-slate-900 dark:text-white">PROVA Token</p>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">PROVA</p>
                  </div>
                </td>
                <td className="py-4 px-6 text-right font-mono font-bold">3,250.00</td>
                <td className="py-4 px-6 text-right font-mono text-slate-400 dark:text-slate-500">0.297</td>
                <td className="py-4 px-6 text-right font-mono font-bold text-[#0052FF] dark:text-[#3B82F6]">965.25</td>
                <td className="py-4 px-6 text-center">
                  <button className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer">
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
