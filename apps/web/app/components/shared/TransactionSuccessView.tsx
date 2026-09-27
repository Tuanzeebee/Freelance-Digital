"use client";

import React from 'react';
import { 
  Check, 
  Copy, 
  ExternalLink 
} from 'lucide-react';

interface TransactionSuccessViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  onViewNFTs?: () => void;
  onBackToProject?: () => void;
}

export default function TransactionSuccessView({ 
  lang = 'VN', 
  onViewNFTs,
  onBackToProject
}: TransactionSuccessViewProps) {
  
  const t = {
    VN: {
      statusCompleted: "Giao dịch hoàn thành!",
      statusCompletedDesc: "Dự án đã được hoàn thành và thanh toán thành công.",
      title: "Thiết kế Website Landing Page",
      completedGrid: {
        project: "Dự án",
        client: "Client",
        amount: "Số tiền",
        time: "Hoàn thành lúc",
        tx: "Mã giao dịch",
        nft: "NFT bàn giao",
        etherscan: "Xem trên Etherscan"
      },
      nftOwnership: "NFT Ownership",
      nftMinted: "Tài sản đã được mint NFT",
      nftDesc: "Quyền sở hữu và bằng chứng bàn giao đã được lưu trữ trên blockchain.",
      viewMyNFT: "Xem NFT của tôi",
      backToProject: "Quay về dự án"
    },
    EN: {
      statusCompleted: "Transaction Complete!",
      statusCompletedDesc: "The project has been completed and payment was successful.",
      title: "Landing Page Website Design",
      completedGrid: {
        project: "Project",
        client: "Client",
        amount: "Amount",
        time: "Completed at",
        tx: "Transaction Hash",
        nft: "Deliverable NFT",
        etherscan: "View on Etherscan"
      },
      nftOwnership: "NFT Ownership",
      nftMinted: "Asset minted as NFT",
      nftDesc: "Ownership rights and delivery proof have been cryptographically secured on chain.",
      viewMyNFT: "View My NFTs",
      backToProject: "Back to Project"
    }
  }[lang];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      {/* Left Transaction Details area (3 cols) */}
      <div className="lg:col-span-3 bg-white dark:bg-[#121824] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6 text-center">
        {/* Huge Green check badge */}
        <div className="mx-auto w-14 h-14 rounded-full bg-emerald-500/15 border-2 border-emerald-500 flex items-center justify-center text-emerald-500">
          <Check className="w-8 h-8 stroke-[3.5]" />
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold font-sans text-slate-900 dark:text-white tracking-tight">
            {t.statusCompleted}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-bold">
            {t.statusCompletedDesc}
          </p>
        </div>

        {/* Invoice grid identical to mockup list */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 text-xs font-bold text-left bg-slate-50/20 dark:bg-[#10141F]/30">
          <div className="p-4 flex items-center justify-between">
            <span className="text-slate-400 dark:text-slate-500">{t.completedGrid.project}</span>
            <span className="text-slate-800 dark:text-white font-extrabold truncate max-w-[200px]">{t.title}</span>
          </div>
          <div className="p-4 flex items-center justify-between">
            <span className="text-slate-400 dark:text-slate-500">{t.completedGrid.client}</span>
            <div className="flex items-center gap-1.5">
              <img 
                src="https://picsum.photos/seed/huy/80/80" 
                alt="Client avatar" 
                referrerPolicy="no-referrer"
                className="w-5.5 h-5.5 rounded-full border border-slate-200 dark:border-slate-700 object-cover"
              />
              <span className="text-slate-800 dark:text-white font-extrabold">Trần Quang Huy</span>
              <span className="text-[#0052FF]">✓</span>
            </div>
          </div>
          <div className="p-4 flex items-center justify-between">
            <span className="text-slate-400 dark:text-slate-500">{t.completedGrid.amount}</span>
            <span className="text-emerald-500 font-extrabold">600 USDC</span>
          </div>
          <div className="p-4 flex items-center justify-between">
            <span className="text-slate-400 dark:text-slate-500">{t.completedGrid.time}</span>
            <span className="text-slate-800 dark:text-white font-extrabold">18/05/2025 - 14:30</span>
          </div>
          <div className="p-4 flex items-center justify-between">
            <span className="text-slate-400 dark:text-slate-500">{t.completedGrid.tx}</span>
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-800 dark:text-white">
              <span>0x8f3a...7b9c2d</span>
              <button className="p-1 text-slate-400 hover:text-[#0052FF] rounded cursor-pointer">
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="p-4 flex items-center justify-between">
            <span className="text-slate-400 dark:text-slate-500">{t.completedGrid.nft}</span>
            <a 
              href="#" 
              onClick={(e) => e.preventDefault()}
              className="text-[#0052FF] hover:underline flex items-center gap-1 font-extrabold cursor-pointer"
            >
              <span>{t.completedGrid.etherscan}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Actions buttons */}
        <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
          <button 
            onClick={onViewNFTs}
            className="w-full sm:flex-1 py-3 px-5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 font-extrabold hover:bg-slate-50 dark:hover:bg-slate-800 text-xs transition-all active:scale-95 cursor-pointer shadow-sm"
          >
            {t.viewMyNFT}
          </button>
          <button 
            onClick={onBackToProject}
            className="w-full sm:flex-1 py-3 px-5 rounded-xl bg-[#0052FF] hover:bg-[#0042D0] text-white font-extrabold text-xs shadow-md shadow-[#0052FF]/10 transition-all active:scale-95 cursor-pointer"
          >
            {t.backToProject}
          </button>
        </div>
      </div>

      {/* Right NFT Ownership block (2 cols) */}
      <div className="lg:col-span-2 rounded-3xl bg-gradient-to-tr from-[#0F172A] to-[#1E293B] dark:from-[#080B11] dark:to-[#172033] p-6 text-white text-center shadow-lg flex flex-col justify-between border border-white/5 relative overflow-hidden min-h-[450px]">
        {/* Decorative grids */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.06),transparent_65%)] pointer-events-none" />
        
        <div className="flex items-center justify-between z-10 text-white/50 text-[10px] font-extrabold uppercase tracking-wider">
          <span>{t.nftOwnership}</span>
          <span className="p-1 px-2.5 bg-white/10 rounded-full text-white text-[9px] flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            MINTED
          </span>
        </div>

        {/* Holographic Glowing 3D Cube Graphic element representing NFT asset */}
        <div className="my-8 relative flex items-center justify-center z-10">
          {/* Inner glowing core */}
          <div className="absolute w-28 h-28 bg-[#0052FF]/20 rounded-full blur-2xl animate-pulse" />
          
          {/* Cube graphic mimicking mockup precisely */}
          <div className="w-36 h-36 relative flex items-center justify-center">
            <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-[0_8px_16px_rgba(0,82,255,0.25)]">
              {/* 3D Isometric cube paths */}
              {/* Top face */}
              <polygon points="50,15 80,30 50,45 20,30" fill="#3B82F6" opacity="0.6" stroke="#ffffff" strokeWidth="0.5" />
              {/* Left face */}
              <polygon points="20,30 50,45 50,80 20,65" fill="#1D4ED8" opacity="0.8" stroke="#ffffff" strokeWidth="0.5" />
              {/* Right face */}
              <polygon points="50,45 80,30 80,65 50,80" fill="#1E40AF" stroke="#ffffff" strokeWidth="0.5" />
              
              {/* Glowing accents */}
              <circle cx="50" cy="45" r="3" fill="#ffffff" />
              <circle cx="80" cy="30" r="2" fill="#60A5FA" />
              <circle cx="20" cy="30" r="2" fill="#60A5FA" />
              <circle cx="50" cy="80" r="2" fill="#60A5FA" />
            </svg>
          </div>

          {/* Checked Verification Circle overlapping mockup NFT */}
          <div className="absolute bottom-2 right-12 bg-emerald-500 border-4 border-[#0F172A] shadow-md rounded-full p-1.5 text-white flex items-center justify-center scale-110">
            <Check className="w-4 h-4 stroke-[4]" />
          </div>
        </div>

        {/* Metadata labels */}
        <div className="space-y-2 text-center z-10">
          <h3 className="text-base font-extrabold tracking-tight text-white/95">
            {t.nftMinted}
          </h3>
          <p className="text-xs text-white/60 leading-relaxed font-bold max-w-[250px] mx-auto">
            {t.nftDesc}
          </p>
        </div>

        {/* Embedded view token CTA */}
        <button 
          onClick={onViewNFTs}
          className="w-full mt-4 py-3 bg-white/10 hover:bg-white/20 text-white font-extrabold rounded-xl text-xs tracking-wider transition-all z-10 cursor-pointer border border-white/10"
        >
          {t.viewMyNFT}
        </button>
      </div>
    </div>
  );
}
