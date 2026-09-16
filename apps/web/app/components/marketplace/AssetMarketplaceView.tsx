"use client";

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { 
  Search, 
  Bell, 
  ShoppingCart, 
  Wallet, 
  Heart, 
  Play, 
  Pause, 
  Sparkles, 
  Layers, 
  ChevronDown,
  CheckCircle2
} from 'lucide-react';

export interface Asset {
  id: string;
  title: string;
  description: string;
  category: string;
  price: number;
  tags: string[];
  type: 'code' | 'music' | 'design' | 'video' | 'document' | 'other';
  author: string;
  authorAddress: string;
  likes: number;
  views: number;
  isVerified: boolean;
  isNew?: boolean;
  license?: string;
  musicDuration?: string;
  isPlayable?: boolean;
}

interface AssetMarketplaceViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  assets: Asset[];
  onSelectAsset: (assetId: string) => void;
  onNavigateToSearch: (query: string) => void;
  onNavigateToUpload: () => void;
}

export default function AssetMarketplaceView({ 
  lang, 
  assets, 
  onSelectAsset, 
  onNavigateToSearch,
  onNavigateToUpload 
}: AssetMarketplaceViewProps) {
  const isVN = lang === 'VN';
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [likedAssets, setLikedAssets] = useState<string[]>([]);
  const [playingMusicId, setPlayingMusicId] = useState<string | null>(null);
  const [isWalletConnected, setIsWalletConnected] = useState(false);

  // Toggle Like Action
  const handleLike = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (likedAssets.includes(id)) {
      setLikedAssets(likedAssets.filter(item => item !== id));
    } else {
      setLikedAssets([...likedAssets, id]);
    }
  };

  // Toggle Music Audio Simulation Playback
  const handlePlayMusic = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (playingMusicId === id) {
      setPlayingMusicId(null);
    } else {
      setPlayingMusicId(id);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigateToSearch(searchQuery);
  };

  const filteredAssets = activeCategory === 'all' 
    ? assets 
    : assets.filter(item => item.type === activeCategory);

  // Render a high-fidelity visual preview component purely in CSS/SVG to comply with "no photos" directive!
  const renderVisualPreview = (item: Asset) => {
    const isPlaying = playingMusicId === item.id;
    
    switch (item.type) {
      case 'code':
        return (
          <div className="relative w-full h-40 rounded-t-2xl bg-slate-950 flex flex-col justify-between p-4 overflow-hidden border-b border-slate-900 select-none">
            {/* Terminal Mock Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              </div>
              <span className="text-[9px] font-mono text-slate-500 uppercase font-bold tracking-widest">{item.title.split(' ')[0]}.sol</span>
            </div>
            {/* Code Lines Mockup */}
            <div className="font-mono text-[9px] text-emerald-400 space-y-1 my-2">
              <p className="text-blue-400"><span className="text-purple-400">pragma</span> solidity ^0.8.20;</p>
              <p><span className="text-purple-400">contract</span> <span className="text-yellow-400">{item.title.replace(/\s+/g, '')}</span> {"{"}</p>
              <p className="pl-3 text-slate-500">{"// Real-time dashboard analytics core"}</p>
              <p className="pl-3"><span className="text-purple-400">mapping</span>(address =&gt; uint) <span className="text-rose-400">balances</span>;</p>
              <p className="pl-3"><span className="text-purple-400">function</span> <span className="text-cyan-400">verifyOwnership</span>() <span className="text-pink-400">public</span> view ...</p>
            </div>
            {/* Decorative Grid Line chart overlay */}
            <div className="absolute bottom-0 left-0 right-0 h-10 bg-gradient-to-t from-blue-600/10 to-transparent pointer-events-none flex items-end">
              <svg className="w-full h-6 text-blue-500/30" viewBox="0 0 100 10" preserveAspectRatio="none">
                <path d="M0,8 Q15,2 30,7 T60,3 T80,8 T100,2" fill="none" stroke="currentColor" strokeWidth="1" />
              </svg>
            </div>
          </div>
        );

      case 'music':
        return (
          <div className="relative w-full h-40 rounded-t-2xl bg-gradient-to-tr from-purple-900 via-indigo-950 to-pink-950 flex flex-col justify-between p-4 overflow-hidden border-b border-purple-950 select-none">
            {/* Pulsing visual sound wave overlay */}
            <div className="absolute inset-0 flex items-center justify-center opacity-40">
              <div className="flex items-center gap-1">
                {[4, 8, 12, 10, 6, 8, 11, 4, 9, 14, 5, 8, 12, 6, 9].map((h, i) => (
                  <motion.div 
                    key={i} 
                    animate={isPlaying ? { height: [h*1.5, h*0.5, h*2, h*1.5] } : { height: h }}
                    transition={{ repeat: Infinity, duration: 1.2, delay: i * 0.05 }}
                    className="w-1 bg-gradient-to-t from-pink-500 to-purple-400 rounded-full"
                    style={{ height: h }}
                  />
                ))}
              </div>
            </div>

            {/* Vinyl Disc overlay decorative */}
            <div className="absolute -right-6 -bottom-6 w-24 h-24 rounded-full border border-pink-500/20 bg-[#0B0C10] flex items-center justify-center animate-[spin_10s_linear_infinite]">
              <div className="w-16 h-16 rounded-full border border-pink-400/10 flex items-center justify-center">
                <div className="w-8 h-8 rounded-full border border-pink-400/20 bg-slate-900" />
              </div>
            </div>

            <div className="flex items-center justify-between z-10">
              <span className="px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-400 text-[8px] font-extrabold uppercase tracking-wider">Audio Beat</span>
              {item.musicDuration && (
                <span className="px-2 py-0.5 rounded-full bg-black/40 text-white/80 font-mono text-[9px] font-bold">
                  {item.musicDuration}
                </span>
              )}
            </div>

            {/* Play trigger overlay button */}
            <button 
              type="button"
              onClick={(e) => handlePlayMusic(item.id, e)}
              className="w-10 h-10 rounded-full bg-white text-indigo-950 shadow-lg flex items-center justify-center mx-auto z-10 cursor-pointer hover:scale-110 active:scale-95 transition-all self-center"
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-indigo-950 text-indigo-950" /> : <Play className="w-5 h-5 fill-indigo-950 text-indigo-950 ml-0.5" />}
            </button>

            <div className="text-[8px] font-mono text-purple-300 z-10 truncate font-semibold">
              {isPlaying ? '⚡ SIMULATING BITSTREAM STEREO PLAYBACK...' : 'TAP TO HEAR PREVIEW'}
            </div>
          </div>
        );

      case 'design':
        return (
          <div className="relative w-full h-40 rounded-t-2xl bg-gradient-to-tr from-slate-100 to-slate-200 dark:from-slate-900 dark:to-slate-950 flex flex-col justify-between p-4 overflow-hidden border-b border-slate-200/40 dark:border-slate-800 select-none">
            {/* Visual Layers Stack mimicking UI kit layouts */}
            <div className="absolute inset-x-6 top-6 bottom-4 bg-white dark:bg-[#121824] rounded-xl border border-slate-200/60 dark:border-slate-800 shadow-sm p-3 flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <div className="w-1/3 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                <div className="w-4 h-4 rounded-full bg-indigo-500/20 flex items-center justify-center"><Layers className="w-2.5 h-2.5 text-indigo-500" /></div>
              </div>
              <div className="grid grid-cols-3 gap-1.5 my-1">
                <div className="h-6 rounded-lg bg-indigo-500/10 border border-indigo-500/10 flex items-center justify-center">
                  <div className="w-4 h-1 rounded-full bg-indigo-500" />
                </div>
                <div className="h-6 rounded-lg bg-emerald-500/10 border border-emerald-500/10 flex items-center justify-center">
                  <div className="w-4 h-1 rounded-full bg-emerald-500" />
                </div>
                <div className="h-6 rounded-lg bg-amber-500/10 border border-amber-500/10 flex items-center justify-center">
                  <div className="w-4 h-1 rounded-full bg-amber-500" />
                </div>
              </div>
              <div className="w-2/3 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800" />
            </div>
            
            <div className="z-10">
              <span className="px-2 py-0.5 rounded-full bg-indigo-500/10 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[8px] font-extrabold uppercase tracking-wider">UI/UX Kit</span>
            </div>
            <div />
          </div>
        );

      case 'video':
        return (
          <div className="relative w-full h-40 rounded-t-2xl bg-[#090D16] flex flex-col justify-between p-4 overflow-hidden border-b border-slate-900 select-none">
            {/* 3D Wireframe / Coordinate Spherical Grid */}
            <div className="absolute inset-0 flex items-center justify-center opacity-30">
              <div className="w-24 h-24 rounded-full border-2 border-dashed border-cyan-500/60 animate-[spin_12s_linear_infinite]" />
              <div className="absolute w-16 h-16 rounded-full border border-dashed border-purple-500/50 animate-[spin_6s_linear_infinite_reverse]" />
              <div className="absolute w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-500 to-purple-600 shadow-lg shadow-cyan-500/20" />
            </div>

            <div className="flex justify-between items-center z-10">
              <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-400 text-[8px] font-extrabold uppercase tracking-wider">3D Model</span>
              <span className="text-[8px] font-mono text-cyan-400 uppercase tracking-widest bg-cyan-950/40 px-2 py-0.5 rounded-full">obj / fbx</span>
            </div>
            <div />
          </div>
        );

      case 'document':
        return (
          <div className="relative w-full h-40 rounded-t-2xl bg-gradient-to-b from-slate-50 to-slate-100 dark:from-slate-900 dark:to-slate-950 flex flex-col justify-between p-4 overflow-hidden border-b border-slate-200/40 dark:border-slate-800 select-none">
            {/* Page content mockup lines */}
            <div className="absolute inset-x-8 top-6 bottom-4 bg-white dark:bg-[#121824] rounded-lg shadow-sm border border-slate-200/40 dark:border-slate-800 p-4 space-y-2">
              <div className="w-12 h-2.5 rounded bg-blue-600" />
              <div className="w-full h-1.5 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="w-5/6 h-1.5 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="w-full h-1.5 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="w-4/6 h-1.5 rounded bg-slate-200 dark:bg-slate-800" />
            </div>

            <div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[8px] font-extrabold uppercase tracking-wider">Business PDF</span>
            </div>
            <div />
          </div>
        );

      default:
        return (
          <div className="relative w-full h-40 rounded-t-2xl bg-gradient-to-tr from-amber-500/10 to-orange-500/10 flex flex-col justify-between p-4 border-b border-slate-200/40 dark:border-slate-800/60 select-none">
            <div className="flex justify-between items-center z-10">
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-500 text-[8px] font-extrabold uppercase tracking-wider">Other Asset</span>
            </div>
            <div className="mx-auto"><Sparkles className="w-8 h-8 text-amber-500/60" /></div>
            <div />
          </div>
        );
    }
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      
      {/* BRAND & TOP CONTROLLER BAR (Matches Top Right Panel) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-slate-200/60 dark:border-slate-800/60">
        <div>
          <h1 className="text-3xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            Marketplace
            <span className="text-[10px] py-1 px-2.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold uppercase tracking-wider">
              Prova Smart Contracts
            </span>
          </h1>
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            {isVN ? 'Khám phá hàng nghìn tài sản số chất lượng từ cộng đồng' : 'Discover thousands of high quality digital assets directly verified on-chain'}
          </p>
        </div>

        {/* SEARCH & ACCELERATORS (Matches Top Right Panel header elements) */}
        <div className="flex flex-wrap items-center gap-4">
          {/* Main search form */}
          <form onSubmit={handleSearchSubmit} className="relative w-full sm:w-64">
            <input 
              type="text"
              placeholder={isVN ? 'Tìm kiếm assets...' : 'Search assets...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full px-4 py-2.5 pl-10 text-xs bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl focus:border-blue-600 focus:outline-none transition-colors"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          </form>

          {/* Icon Indicators */}
          <div className="flex items-center gap-2">
            <button className="w-10 h-10 rounded-xl bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-blue-600 cursor-pointer transition-colors relative">
              <Bell className="w-4 h-4" />
              <span className="absolute top-2.5 right-2.5 w-1.5 h-1.5 rounded-full bg-rose-500"></span>
            </button>
            <button 
              onClick={() => onSelectAsset('defi-dashboard')}
              className="w-10 h-10 rounded-xl bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-blue-600 cursor-pointer transition-colors"
            >
              <ShoppingCart className="w-4 h-4" />
            </button>
          </div>

          {/* WALLET BUTTON */}
          <button 
            onClick={() => setIsWalletConnected(!isWalletConnected)}
            className={`px-5 py-2.5 text-xs font-extrabold rounded-xl transition-all inline-flex items-center gap-2 cursor-pointer shadow-md shadow-blue-500/10 ${
              isWalletConnected 
                ? 'bg-emerald-600 text-white hover:bg-emerald-700' 
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>{isWalletConnected ? (isVN ? 'Đã kết nối ví' : 'Wallet Connected') : (isVN ? 'Kết nối ví' : 'Connect Wallet')}</span>
          </button>
        </div>
      </div>

      {/* FILTER BUTTONS ROW (Matches exactly Top Right horizontal filter selectors) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2">
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-1">
          {[
            { id: 'all', label: isVN ? 'Tất cả' : 'All Assets' },
            { id: 'code', label: isVN ? 'Code' : 'Code' },
            { id: 'music', label: isVN ? 'Music / Audio' : 'Music / Audio' },
            { id: 'design', label: isVN ? 'Design' : 'Design' },
            { id: 'video', label: isVN ? '3D / Video' : '3D / Video' },
            { id: 'document', label: isVN ? 'Document' : 'Document' },
            { id: 'other', label: isVN ? 'Khác' : 'Others' }
          ].map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`px-4.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer transition-all ${
                activeCategory === cat.id 
                  ? 'bg-blue-600 text-white shadow-sm' 
                  : 'bg-white dark:bg-[#121824] text-slate-500 dark:text-slate-400 border border-slate-200/60 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Mới nhất dropdown on right */}
        <div className="flex items-center gap-2 self-end">
          <span className="text-[10px] font-bold text-slate-400">{isVN ? 'Sắp xếp:' : 'Sort:'}</span>
          <button className="px-3.5 py-2 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
            <span>{isVN ? 'Mới nhất' : 'Newest'}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>
        </div>
      </div>

      {/* DYNAMIC ASSETS GRID LIST */}
      {filteredAssets.length === 0 ? (
        <div className="text-center py-20 bg-white dark:bg-[#121824] rounded-3xl border border-slate-100 dark:border-slate-800/40">
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
            {isVN ? 'Không tìm thấy asset nào trong danh mục này.' : 'No assets found matching this category.'}
          </p>
          <button 
            onClick={onNavigateToUpload}
            className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-extrabold"
          >
            {isVN ? 'Upload Asset đầu tiên!' : 'Upload your first Asset!'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {filteredAssets.map((item) => {
            const isLiked = likedAssets.includes(item.id);
            return (
              <div 
                key={item.id}
                onClick={() => onSelectAsset(item.id)}
                className="group bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl overflow-hidden cursor-pointer hover:shadow-lg hover:border-blue-500/50 dark:hover:border-blue-500/40 transition-all flex flex-col justify-between"
              >
                {/* Visual Header Illustration Box */}
                {renderVisualPreview(item)}

                {/* Body Content Details */}
                <div className="p-4 space-y-3 flex-grow flex flex-col justify-between">
                  <div className="space-y-1">
                    {/* Category Label and Author Address */}
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span className="text-blue-600 dark:text-blue-400 uppercase tracking-widest font-extrabold">
                        {item.category.split(' ')[0]}
                      </span>
                      <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1 font-mono">
                        {item.authorAddress}
                        {item.isVerified && <CheckCircle2 className="w-3 h-3 text-emerald-500 fill-emerald-500/20" />}
                      </span>
                    </div>

                    {/* Asset Name Title */}
                    <h3 className="text-xs font-extrabold text-slate-900 dark:text-white leading-tight group-hover:text-blue-600 transition-colors">
                      {item.title}
                    </h3>
                  </div>

                  {/* Pricing Conversion & Likes Info */}
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800/40 mt-auto">
                    <div>
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {item.price} ETH
                      </p>
                      <p className="text-[9px] font-bold text-slate-400">
                        ≈ ${(item.price * 1968).toLocaleString([], { maximumFractionDigits: 0 })}
                      </p>
                    </div>

                    {/* LIKES BUTTON */}
                    <button 
                      type="button"
                      onClick={(e) => handleLike(item.id, e)}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold transition-colors cursor-pointer ${
                        isLiked 
                          ? 'bg-rose-50 dark:bg-rose-950/20 text-rose-500' 
                          : 'bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:bg-slate-100'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
                      <span>{item.likes + (isLiked ? 1 : 0)}</span>
                    </button>
                  </div>
                </div>

              </div>
            );
          })}
        </div>
      )}

      {/* Guest switcher watermark matching exact watermark at bottom left in marketplace mockup panel */}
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
