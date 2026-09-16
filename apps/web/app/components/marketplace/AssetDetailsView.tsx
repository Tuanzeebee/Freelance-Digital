"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowLeft, 
  CheckCircle, 
  Copy, 
  ShieldCheck, 
  ShoppingCart, 
  Tag, 
  Star, 
  Cpu, 
  ChevronRight,
  Share2
} from 'lucide-react';
import { Asset } from './AssetMarketplaceView';

interface AssetDetailsViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  asset: Asset;
  onBack: () => void;
  onPurchaseSuccess?: (asset: Asset) => void;
}

export default function AssetDetailsView({ lang, asset, onBack, onPurchaseSuccess }: AssetDetailsViewProps) {
  const isVN = lang === 'VN';
  const [activeTab, setActiveTab] = useState('desc');
  const [copiedToken, setCopiedToken] = useState(false);
  const [selectedThumbnail, setSelectedThumbnail] = useState(0);
  const [isPurchased, setIsPurchased] = useState(false);
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [offerPrice, setOfferPrice] = useState('1.10');

  const copyTokenId = () => {
    navigator.clipboard.writeText("#PROVA-2025-000123");
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
  };

  const handlePurchase = () => {
    setIsPurchased(true);
    if (onPurchaseSuccess) {
      setTimeout(() => {
        onPurchaseSuccess(asset);
      }, 1500);
    }
  };

  // Thumbnail list for mockup
  const thumbnails = [
    { id: 0, title: 'Overview' },
    { id: 1, title: 'Analytics' },
    { id: 2, title: 'Portfolio' },
    { id: 3, title: 'Transactions' },
    { id: 4, title: 'Settings' }
  ];

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      
      {/* BREADCRUMB HEADER (Matches exactly Bottom Left screen breadcrumbs) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/60 dark:border-slate-800/60 pb-5">
        <div className="flex items-center gap-2 text-xs font-extrabold">
          <button 
            type="button" 
            onClick={onBack}
            className="text-slate-500 hover:text-blue-600 cursor-pointer inline-flex items-center gap-1.5 uppercase tracking-wider"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Marketplace</span>
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-slate-400 uppercase">{asset.type}</span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-blue-600 dark:text-blue-400 truncate">{asset.title}</span>
        </div>

        {/* Share Action */}
        <button className="px-3.5 py-1.5 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-600 transition-colors cursor-pointer">
          <Share2 className="w-3.5 h-3.5" />
          <span>{isVN ? 'Chia sẻ' : 'Share'}</span>
        </button>
      </div>

      {/* TWO COLUMN SPECIFIC SCREEN GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* COLUMN 1: PREVIEWS & NFT DATA (7 cols out of 12) */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* LARGE GRAPHICAL VISUALIZATION (No photos - Pure CSS design dashboard mockup) */}
          <div className="relative w-full aspect-[16/10] rounded-3xl bg-[#090D16] border border-slate-900 overflow-hidden shadow-2xl p-6 select-none flex flex-col justify-between">
            {/* Embedded glowing grids background */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-blue-900/20 via-slate-950/80 to-black pointer-events-none" />
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:24px_24px]" />

            {/* Inner Top Mockup App Bar */}
            <div className="flex items-center justify-between z-10 border-b border-white/5 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 rounded-lg bg-blue-600 flex items-center justify-center text-white"><Cpu className="w-4 h-4" /></div>
                <span className="text-xs font-extrabold font-heading text-white tracking-wider uppercase">DeFi Smart dApp</span>
              </div>
              <div className="flex items-center gap-1.5 text-[9px] font-mono text-slate-400 bg-white/5 px-2.5 py-1 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>LEDGER NETWORK LIVE</span>
              </div>
            </div>

            {/* Active Subview Visual Display depending on selected thumbnail */}
            <div className="flex-1 my-4 grid grid-cols-12 gap-4 z-10">
              
              {/* Left sidebar inside mockup */}
              <div className="col-span-3 border-r border-white/5 space-y-2 pr-2 hidden sm:block text-[9px] font-bold text-slate-400">
                <div className="p-1.5 rounded-lg bg-blue-600/10 text-blue-400 border border-blue-500/10">Dashboard</div>
                <div className="p-1.5 rounded-lg hover:bg-white/5">Portfolio</div>
                <div className="p-1.5 rounded-lg hover:bg-white/5">Staking Pool</div>
                <div className="p-1.5 rounded-lg hover:bg-white/5">Bridge L2</div>
              </div>

              {/* Main content area inside mockup */}
              <div className="col-span-12 sm:col-span-9 flex flex-col justify-between h-full space-y-4">
                
                {/* Stats row inside mockup */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl bg-white/5 border border-white/5">
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Total Portfolio</p>
                    <p className="text-xs font-extrabold text-white mt-1">$124,580</p>
                    <p className="text-[7px] text-emerald-400 mt-0.5 font-bold">▲ +12.4%</p>
                  </div>
                  <div className="p-3 rounded-xl bg-white/5 border border-white/5">
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Staking Yield</p>
                    <p className="text-xs font-extrabold text-cyan-400 mt-1">4.25 ETH</p>
                    <p className="text-[7px] text-slate-400 mt-0.5">APR: 18.2%</p>
                  </div>
                  <div className="p-3 rounded-xl bg-white/5 border border-white/5">
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Network Fee</p>
                    <p className="text-xs font-extrabold text-rose-400 mt-1">0.001 ETH</p>
                    <p className="text-[7px] text-slate-400 mt-0.5">Gas: 15 Gwei</p>
                  </div>
                </div>

                {/* Simulated Chart with dynamic SVG */}
                <div className="flex-grow p-3 rounded-xl bg-white/5 border border-white/5 flex flex-col justify-between">
                  <div className="flex justify-between items-center text-[8px] font-bold">
                    <span className="text-slate-300">Earnings Yield History</span>
                    <span className="text-blue-400">Ethereum Mainnet</span>
                  </div>
                  
                  {/* Glowing SVG Path representing chart */}
                  <div className="relative h-16 w-full mt-2 flex items-end">
                    <svg className="w-full h-full text-blue-500" viewBox="0 0 100 30" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="chart-glow" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.4" />
                          <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0" />
                        </linearGradient>
                      </defs>
                      <path d="M0,25 Q15,10 30,22 T60,8 T90,15 L100,5" fill="none" stroke="currentColor" strokeWidth="1.5" className="drop-shadow-[0_2px_8px_rgba(59,130,246,0.5)]" />
                      <path d="M0,25 Q15,10 30,22 T60,8 T90,15 L100,5 L100,30 L0,30 Z" fill="url(#chart-glow)" />
                    </svg>
                  </div>
                </div>

              </div>

            </div>

            {/* Bottom active tab description mockup inside view */}
            <div className="flex items-center justify-between text-[8px] font-bold text-slate-500 z-10 border-t border-white/5 pt-2">
              <span>DESIGNED BY MOCKUP GENERATOR</span>
              <span>TOKEN SECURE STACK V1</span>
            </div>
          </div>

          {/* FIVE THUMBNAILS CAROUSEL BELOW WITH OVERLAY (+6) */}
          <div className="grid grid-cols-6 gap-3">
            {thumbnails.map((t, idx) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedThumbnail(idx)}
                className={`aspect-[4/3] rounded-xl border overflow-hidden bg-slate-950 relative flex items-center justify-center p-1.5 cursor-pointer transition-all ${
                  selectedThumbnail === idx 
                    ? 'border-blue-600 ring-2 ring-blue-500/20' 
                    : 'border-slate-200/40 dark:border-slate-800'
                }`}
              >
                {/* Micro chart or representation */}
                <div className="w-full h-full flex flex-col justify-between items-center opacity-60 group-hover:opacity-100">
                  <div className="w-full flex justify-between">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-700" />
                  </div>
                  <span className="text-[7px] font-bold text-slate-400 text-center truncate w-full">{t.title}</span>
                  <div className="w-full h-1 bg-slate-800 rounded-full" />
                </div>
              </button>
            ))}
            
            {/* The final "+6" Thumbnail box as shown in mockup */}
            <div className="aspect-[4/3] rounded-xl border border-slate-200/40 dark:border-slate-800 bg-slate-900/80 flex items-center justify-center relative select-none">
              <span className="text-xs font-extrabold text-white">+6</span>
            </div>
          </div>

          {/* NFT OWNERSHIP BLOCK (Matches bottom-left visual) */}
          <div className="bg-white dark:bg-[#121824] p-6 rounded-3xl border border-slate-100 dark:border-slate-800/40 shadow-sm space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider leading-none">
                  NFT Ownership
                </h3>
                <p className="text-[10px] font-bold text-slate-400 mt-1">
                  {isVN ? 'Asset này được đăng ký bản quyền trên blockchain' : 'This asset is officially cryptographically secured on blockchain'}
                </p>
              </div>
            </div>

            {/* Information Grid layout */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800/40 text-left">
              <div>
                <p className="text-[10px] font-bold text-slate-400">{isVN ? 'Token ID' : 'Token ID'}</p>
                <div className="flex items-center gap-1 mt-1">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-mono">#PROVA-000123</span>
                  <button type="button" onClick={copyTokenId} className="text-slate-400 hover:text-blue-600">
                    <Copy className="w-3 h-3" />
                  </button>
                </div>
                {copiedToken && <span className="text-[8px] font-extrabold text-emerald-500">Copied!</span>}
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400">{isVN ? 'Blockchain' : 'Blockchain'}</p>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-1 flex items-center gap-1 font-mono">
                  Ethereum
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400">{isVN ? 'Chuẩn' : 'Token Standard'}</p>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-1 font-mono">ERC-721</p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400">{isVN ? 'Owner' : 'Owner Address'}</p>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-1 font-mono truncate max-w-[80px]">
                  {asset.authorAddress}
                </p>
              </div>
            </div>
          </div>

          {/* DETAIL TABS (Mô tả, Thông tin kỹ thuật, License, Lịch sử, Đánh giá) */}
          <div className="bg-white dark:bg-[#121824] p-6 rounded-3xl border border-slate-100 dark:border-slate-800/40 shadow-sm space-y-4">
            <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-100 dark:border-slate-800 pb-2">
              {[
                { id: 'desc', label: isVN ? 'Mô tả chi tiết' : 'Full Description' },
                { id: 'tech', label: isVN ? 'Thông tin kỹ thuật' : 'Technical Specifications' },
                { id: 'license', label: isVN ? 'License' : 'License Terms' },
                { id: 'history', label: isVN ? 'Lịch sử giao dịch' : 'Ledger History' },
                { id: 'reviews', label: isVN ? 'Đánh giá (28)' : 'Reviews (28)' }
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                    activeTab === tab.id 
                      ? 'bg-blue-50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400' 
                      : 'text-slate-400 hover:text-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* TAB CONTENT PANEL DISPLAY */}
            <div className="text-slate-600 dark:text-slate-300 text-xs leading-relaxed text-left min-h-[120px]">
              {activeTab === 'desc' && (
                <div className="space-y-4">
                  <p>{asset.description}</p>
                  
                  {/* Tính năng nổi bật header matches mockup exactly */}
                  <div className="space-y-2 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/50">
                    <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                      {isVN ? 'Tính năng nổi bật:' : 'Core Key Highlights:'}
                    </h4>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-semibold text-slate-500">
                      <li className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                        <span>Dashboard trực quan, real-time</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                        <span>Kết nối ví đa nền tảng</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                        <span>Theo dõi portfolio & PnL</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                        <span>Tích hợp nhiều DeFi Protocols</span>
                      </li>
                    </ul>
                  </div>
                </div>
              )}

              {activeTab === 'tech' && (
                <div className="space-y-2 font-mono text-[10px] bg-slate-50 dark:bg-slate-900 p-4 rounded-xl">
                  <p><span className="text-slate-400">Compiler:</span> Solidity v0.8.20+commit.a1b2c3d4</p>
                  <p><span className="text-slate-400">Libraries:</span> OpenZeppelin ERC721, ERC721Enumerable</p>
                  <p><span className="text-slate-400">Optimization:</span> Enabled (200 runs)</p>
                  <p><span className="text-slate-400">Front-End:</span> React v18, NextJS, TailwindCSS, Ethers.js</p>
                </div>
              )}

              {activeTab === 'license' && (
                <p className="font-semibold text-slate-500">
                  {isVN 
                    ? 'Bản quyền sử dụng Thương mại Không độc quyền. Bạn được phép deploy, sửa đổi và phân phối phục vụ mục đích kinh doanh thương mại nhưng không được bán lại trực tiếp mã nguồn gốc.' 
                    : 'Non-Exclusive Commercial License. You are permitted to deploy, refactor and build products for end-user monetization. Direct redistribution of the raw source files is strictly prohibited.'}
                </p>
              )}

              {activeTab === 'history' && (
                <div className="space-y-3 font-mono text-[9px]">
                  <div className="flex justify-between p-2 rounded bg-slate-50 dark:bg-slate-900">
                    <span className="text-blue-500 font-bold">MINT ON-CHAIN</span>
                    <span className="text-slate-400">Block #1827492</span>
                    <span className="text-slate-500">0x7A3...8F2c</span>
                  </div>
                  <div className="flex justify-between p-2 rounded bg-slate-50 dark:bg-slate-900">
                    <span className="text-emerald-500 font-bold">VERIFIED AUDIT</span>
                    <span className="text-slate-400">Score 98/100</span>
                    <span className="text-slate-500">Prova Validator</span>
                  </div>
                </div>
              )}

              {activeTab === 'reviews' && (
                <div className="space-y-3">
                  {[
                    { author: 'WebMasterPro', rating: 5, date: '21/05/2025', comment: isVN ? 'Code viết cực kỳ sạch và dễ mở rộng. Recharts tích hợp mượt mà.' : 'Super clean code, well commented, recharts integration is beautiful.' },
                    { author: 'CryptoCoder99', rating: 4.8, date: '18/05/2025', comment: isVN ? 'Giao diện mượt mà tuyệt đối, phản hồi nhanh chóng.' : 'Absolutely lightning fast load speeds and pristine responsive UI.' }
                  ].map((rev, i) => (
                    <div key={i} className="p-3 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center justify-between text-[10px] font-bold">
                        <span className="text-slate-700 dark:text-slate-300">{rev.author}</span>
                        <span className="text-slate-400 font-mono">{rev.date}</span>
                      </div>
                      <div className="flex items-center gap-1 my-1 text-amber-500">
                        <Star className="w-3 h-3 fill-amber-500" />
                        <span className="text-[10px] font-extrabold">{rev.rating}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 font-semibold">{rev.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* COLUMN 2: TITLE META, PRICING & ACTIONS (5 cols out of 12) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-[#121824] p-6 sm:p-8 rounded-3xl border border-slate-100 dark:border-slate-800/40 shadow-sm space-y-6">
            
            {/* Title, tags and rating details header */}
            <div className="space-y-3 text-left">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg text-[9px] font-extrabold uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  {asset.type.toUpperCase()}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[9px] font-extrabold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  ✓ {isVN ? 'Đã xác minh' : 'Verified'}
                </span>
              </div>

              <h2 className="text-2xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white leading-tight">
                {asset.title}
              </h2>

              {/* Creator details row */}
              <div className="flex items-center gap-3 pt-2">
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-extrabold text-[10px] flex items-center justify-center border border-white/10 shrink-0">
                  MA
                </div>
                <div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-mono">{asset.authorAddress}</span>
                    <span className="w-3 h-3 rounded-full bg-blue-500 text-white flex items-center justify-center text-[7px] font-extrabold">✓</span>
                  </div>
                  <div className="flex items-center gap-1 mt-0.5">
                    <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                    <span className="text-[10px] font-extrabold text-slate-700 dark:text-slate-300">4.9</span>
                    <span className="text-[10px] font-bold text-slate-400">(28 {isVN ? 'đánh giá' : 'reviews'})</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Description paragraph details */}
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-relaxed text-left">
              {isVN 
                ? 'DeFi Dashboard dApp được xây dựng với React, TailwindCSS và Web3.js theo quy trình tối ưu, mang lại giao diện mượt mà để quản lý danh mục đầu tư tài sản số real-time.' 
                : 'DeFi Dashboard dApp is strictly engineered using React, TailwindCSS, and Web3.js to enable fluid on-chain state monitoring and real-time smart wallet portfolio analytics.'}
            </p>

            {/* PRICING BLOCK (Matches mockup layout exactly) */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 text-left space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{isVN ? 'Giá bán' : 'On-Chain Price'}</span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-extrabold font-heading text-slate-900 dark:text-white">{asset.price} ETH</span>
                <span className="text-xs font-bold text-slate-400">≈ ${(asset.price * 1968).toLocaleString([], { maximumFractionDigits: 0 })} USD</span>
              </div>
            </div>

            {/* CORE ACTION CALL-TO-ACTIONS */}
            <div className="space-y-3">
              <AnimatePresence mode="wait">
                {isPurchased ? (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 rounded-xl text-center text-xs font-extrabold"
                  >
                    🎉 {isVN ? 'Yêu cầu thanh toán hoàn thành!' : 'Purchase completed successfully!'}
                  </motion.div>
                ) : (
                  <button
                    type="button"
                    onClick={handlePurchase}
                    className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl cursor-pointer transition-transform active:scale-98 shadow-lg shadow-blue-500/15"
                  >
                    {isVN ? 'Mua ngay' : 'Purchase Now'}
                  </button>
                )}
              </AnimatePresence>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => alert(isVN ? 'Đã thêm vào giỏ hàng!' : 'Added to shopping cart!')}
                  className="py-3 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-extrabold rounded-xl cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>{isVN ? 'Thêm giỏ hàng' : 'Add to Cart'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsOfferModalOpen(true)}
                  className="py-3 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-extrabold rounded-xl cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Tag className="w-4 h-4" />
                  <span>{isVN ? 'Đề xuất giá' : 'Make Offer'}</span>
                </button>
              </div>
            </div>

            {/* SECURITY ESCROW BADGING MATCHING MOCKUP */}
            <div className="flex items-center gap-2.5 justify-center py-2 text-slate-400">
              <ShieldCheck className="w-4.5 h-4.5 text-blue-600 shrink-0" />
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                {isVN ? 'Thanh toán an toàn với Smart Contract Escrow' : 'Secured via Decoupled Smart Escrow'}
              </span>
            </div>

            {/* WHAT YOU GET LISTING CHECKBOXS */}
            <div className="p-5 rounded-2xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-900/30 text-left space-y-3">
              <div>
                <h4 className="text-[11px] font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                  {isVN ? 'Bạn sẽ nhận được' : 'What You Will Receive'}
                </h4>
                <p className="text-[9px] font-bold text-slate-400 mt-0.5">
                  {isVN ? 'Đóng gói bàn giao tự động:' : 'Delivered instantly upon purchase:'}
                </p>
              </div>

              <div className="space-y-2.5 text-xs font-semibold text-slate-500">
                {[
                  isVN ? 'File code asset gốc (.zip)' : 'Raw source code asset archive (.zip)',
                  isVN ? 'NFT quyền sở hữu trí tuệ' : 'On-chain cryptographic NFT ownership deed',
                  isVN ? 'License sử dụng thương mại' : 'Digital developer commercial license key'
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2.5">
                    <CheckCircle className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

          </div>
        </div>

      </div>

      {/* Offer Price Modal Popup */}
      {isOfferModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[9999] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#121824] rounded-3xl p-6 max-w-sm w-full border border-slate-100 dark:border-slate-800 shadow-xl space-y-4">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white text-left">
              {isVN ? 'Đề xuất giá của bạn' : 'Propose New Price Offer'}
            </h3>
            <p className="text-xs text-slate-400 text-left leading-relaxed">
              {isVN ? 'Bản quyền và token ID sẽ được giải ngân theo mức giá bạn thỏa thuận nếu được đồng ý.' : 'Your customized smart contract proposal will be forwarded to the copyright owner.'}
            </p>
            <div className="space-y-1 text-left">
              <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest">Offer Price (ETH)</label>
              <input 
                type="number"
                step="0.01"
                value={offerPrice}
                onChange={(e) => setOfferPrice(e.target.value)}
                className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="flex gap-3">
              <button 
                onClick={() => setIsOfferModalOpen(false)}
                className="flex-1 py-2.5 border border-slate-200 text-xs font-extrabold rounded-xl cursor-pointer"
              >
                {isVN ? 'Hủy' : 'Cancel'}
              </button>
              <button 
                onClick={() => {
                  setIsOfferModalOpen(false);
                  alert(isVN ? 'Đề xuất giá đã được lưu lại trên blockchain!' : 'Offer proposal submitted successfully!');
                }}
                className="flex-1 py-2.5 bg-blue-600 text-white text-xs font-extrabold rounded-xl cursor-pointer"
              >
                {isVN ? 'Gửi đề xuất' : 'Submit Offer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Guest switcher watermark matching exact watermark at bottom left in details panel */}
      <div className="flex items-center justify-between p-4 bg-slate-100/60 dark:bg-slate-900/40 rounded-2xl border border-slate-200/40 dark:border-slate-800/60 text-slate-500">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-slate-300 dark:bg-slate-800 text-xs font-extrabold flex items-center justify-center text-slate-600 dark:text-slate-400">K</div>
          <div className="text-left">
            <p className="text-[10px] font-extrabold leading-none text-slate-700 dark:text-slate-300">Khách</p>
            <p className="text-[8px] font-semibold leading-tight text-slate-400 mt-0.5">Guest Access</p>
          </div>
        </div>
        <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 font-mono">Verified Ledger Protocol Sandbox Mode</p>
      </div>

    </div>
  );
}
