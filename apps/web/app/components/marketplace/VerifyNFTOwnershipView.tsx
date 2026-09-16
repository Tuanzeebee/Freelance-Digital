"use client";

import React, { useState } from 'react';
import { 
  ShieldCheck, Copy, Check, ExternalLink, ArrowLeft, Layers, Calendar, Disc, Cpu
} from 'lucide-react';

interface VerifyNFTOwnershipViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onBack?: () => void;
}

export default function VerifyNFTOwnershipView({ lang, onBack }: VerifyNFTOwnershipViewProps) {
  const isVN = lang === 'VN';
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(id);
    setTimeout(() => {
      setCopiedText(null);
    }, 2000);
  };

  return (
    <div className="w-full max-w-6xl mx-auto p-4 md:p-6 bg-[#F8FAFC] dark:bg-[#0B0F17] rounded-3xl transition-colors duration-300">
      
      {/* Header Bar */}
      <div className="flex items-center gap-2 mb-6">
        {onBack && (
          <button 
            onClick={onBack}
            className="p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-850 transition-colors text-slate-600 dark:text-slate-400 mr-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <div>
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            {isVN ? "Xác minh Tài sản" : "Asset On-chain Validator"}
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white leading-tight font-heading mt-0.5">
            {isVN ? "Verify NFT Ownership" : "Verify NFT Ownership"}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isVN ? "Xác minh quyền sở hữu NFT trên blockchain" : "Cryptographically verify and track asset ownership rights and lineage on Ethereum Mainnet."}
          </p>
        </div>
      </div>

      {/* Main Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Hex NFT Emblem & Details */}
        <div className="lg:col-span-5 flex flex-col items-center">
          <div className="w-full bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xl flex flex-col items-center text-center space-y-6">
            
            {/* Hexagon NFT Badge using CSS & SVG */}
            <div className="relative w-44 h-48 flex items-center justify-center filter drop-shadow-xl select-none group">
              <svg className="absolute w-full h-full text-indigo-600/10 dark:text-indigo-500/10 hover:text-indigo-600/15 transition-colors" viewBox="0 0 100 100">
                <polygon 
                  points="50,5 95,25 95,75 50,95 5,75 5,25" 
                  fill="currentColor" 
                  stroke="#4F46E5" 
                  strokeWidth="2"
                  strokeDasharray="1,2"
                />
              </svg>

              <div className="absolute inset-4">
                <svg className="w-full h-full text-indigo-600 dark:text-indigo-400" viewBox="0 0 100 100">
                  <polygon 
                    points="50,8 92,27 92,73 50,92 8,73 8,27" 
                    fill="none" 
                    stroke="currentColor" 
                    strokeWidth="1.5"
                  />
                </svg>
              </div>

              {/* Central NFT Emblem */}
              <div className="absolute z-10 flex flex-col items-center justify-center space-y-1">
                <div className="w-14 h-14 rounded-full bg-indigo-600/10 flex items-center justify-center border border-indigo-500/20 shadow-inner group-hover:scale-110 transition-transform duration-300">
                  <span className="text-xl font-bold tracking-widest text-indigo-600 dark:text-indigo-400 font-mono">NFT</span>
                </div>
                <span className="text-[9px] font-extrabold tracking-widest text-slate-400 uppercase mt-2">Verified Secure</span>
              </div>
            </div>

            {/* Title & metadata */}
            <div className="space-y-2 w-full">
              <h3 className="text-lg font-extrabold text-slate-800 dark:text-white">
                DeFi Dashboard dApp
              </h3>
              <p className="text-xs text-slate-400 font-mono">ID: #PROVA-2025-000123</p>
              
              <div className="flex gap-1.5 justify-center">
                <span className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/40">
                  Code
                </span>
                <span className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/40">
                  Web3 / DeFi
                </span>
              </div>
            </div>

            {/* Address fields */}
            <div className="w-full pt-4 border-t border-slate-100 dark:border-slate-850 space-y-3 text-left">
              
              {/* Owner Address */}
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                    {isVN ? "Chủ sở hữu (Owner)" : "Current Owner"}
                  </span>
                  <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-350">
                    0x7A3...8F2c
                  </span>
                </div>
                <button 
                  onClick={() => handleCopy('0x7A3b8e991206124578a1c8930c2c2f10b8F2c1f9', 'owner')}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-850 text-slate-500 hover:text-slate-800 transition-all cursor-pointer"
                >
                  {copiedText === 'owner' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* Creator Address */}
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                    {isVN ? "Tác giả (Creator)" : "Original Creator"}
                  </span>
                  <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-350">
                    0x7A3...8F2c
                  </span>
                </div>
                <button 
                  onClick={() => handleCopy('0x7A3b8e991206124578a1c8930c2c2f10b8F2c1f9', 'creator')}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-850 text-slate-500 hover:text-slate-800 transition-all cursor-pointer"
                >
                  {copiedText === 'creator' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

            </div>

          </div>
        </div>

        {/* Right Column: Verification Metadata & Transactions */}
        <div className="lg:col-span-7 space-y-5">
          
          {/* Proof verification details card */}
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-4">
            <h3 className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Thông tin xác minh" : "Verification Specifications"}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              {/* Blockchain field */}
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-850">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-500 shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">Blockchain</span>
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1 mt-0.5">
                    <span className="w-2 h-2 rounded-full bg-[#627EEA] shrink-0"></span>
                    Ethereum
                  </span>
                </div>
              </div>

              {/* Contract Address field */}
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-850">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-500 shrink-0">
                  <Cpu className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">Contract Address</span>
                  <div className="flex items-center justify-between gap-1.5 mt-0.5">
                    <span className="text-xs font-mono font-bold text-indigo-500 truncate">
                      0x1234...5678abcd
                    </span>
                    <a href="#etherscan-link" className="text-slate-400 hover:text-indigo-500 transition-colors">
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Token ID */}
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-850">
                <div className="w-8 h-8 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-500 shrink-0">
                  <Disc className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">Token ID</span>
                  <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-100 mt-0.5 block">
                    12345
                  </span>
                </div>
              </div>

              {/* Token Standard */}
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-850">
                <div className="w-8 h-8 rounded-lg bg-purple-500/10 flex items-center justify-center text-purple-500 shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">Token Standard</span>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 mt-0.5 block font-mono">
                    ERC-721
                  </span>
                </div>
              </div>

              {/* Minted Date */}
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-850 md:col-span-2">
                <div className="w-8 h-8 rounded-lg bg-rose-500/10 flex items-center justify-center text-rose-500 shrink-0">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">Minted Date</span>
                  <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-100 mt-0.5 block">
                    20/05/2025 14:30:25
                  </span>
                </div>
              </div>

              {/* Transaction Hash */}
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-850 md:col-span-2">
                <div className="w-8 h-8 rounded-lg bg-teal-500/10 flex items-center justify-center text-teal-500 shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">Transaction Hash</span>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-350 truncate">
                      0xabcd...efgh1234
                    </span>
                    <a href="#etherscan-link" className="text-slate-400 hover:text-indigo-500 transition-colors">
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>
                </div>
              </div>

            </div>

          </div>

          {/* Success Banner matching design */}
          <div className="bg-emerald-500/10 dark:bg-emerald-950/20 border border-emerald-500/25 rounded-2xl p-4 flex gap-3.5 items-start">
            <div className="p-1 rounded-full bg-emerald-500 text-white shrink-0 mt-0.5">
              <Check className="w-3.5 h-3.5 stroke-[4]" />
            </div>
            <div className="space-y-0.5">
              <h4 className="text-xs font-extrabold text-emerald-800 dark:text-emerald-400">
                {isVN ? "Xác minh thành công" : "Verification Successful"}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-normal">
                {isVN 
                  ? "NFT này là hợp lệ và quyền sở hữu đã được xác minh trên blockchain."
                  : "This cryptographic NFT token is perfectly genuine and currently registered securely in the target wallet address."
                }
              </p>
            </div>
          </div>

          {/* Transaction History Table */}
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-4">
            <h3 className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Lịch sử giao dịch" : "On-chain Transaction History"}
            </h3>

            {/* Custom Responsive Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-sans">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-850 text-slate-400 font-bold">
                    <th className="pb-2.5 font-medium">{isVN ? "Ngày" : "Date"}</th>
                    <th className="pb-2.5 font-medium">{isVN ? "Hành động" : "Action"}</th>
                    <th className="pb-2.5 font-medium">{isVN ? "Từ" : "From"}</th>
                    <th className="pb-2.5 font-medium">{isVN ? "Đến" : "To"}</th>
                    <th className="pb-2.5 font-medium text-right">Tx Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-850 text-slate-700 dark:text-slate-300">
                  <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-900/10 transition-colors">
                    <td className="py-3 font-mono text-[11px] text-slate-500">20/05/2025 14:30</td>
                    <td className="py-3 font-bold">
                      <span className="px-1.5 py-0.5 text-[10px] rounded-md bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400">
                        Mint
                      </span>
                    </td>
                    <td className="py-3 font-mono text-[11px]">0x000...0000</td>
                    <td className="py-3 font-mono text-[11px]">0x7A3...8F2c</td>
                    <td className="py-3 text-right font-mono text-[11px] text-indigo-500">
                      <div className="inline-flex items-center gap-1 justify-end">
                        <span>0xabcd...1234</span>
                        <ExternalLink className="w-3 h-3 text-slate-400 hover:text-indigo-500" />
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

        </div>

      </div>

    </div>
  );
}
