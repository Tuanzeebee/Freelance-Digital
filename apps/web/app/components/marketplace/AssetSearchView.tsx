"use client";

import React, { useState } from 'react';
import { 
  Search, 
  X, 
  SlidersHorizontal, 
  ChevronDown, 
  Eye, 
  Trash2, 
  CheckSquare, 
  Square, 
  Save,
} from 'lucide-react';
import { Asset } from './AssetMarketplaceView';

interface AssetSearchViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  initialQuery?: string;
  assets: Asset[];
  onSelectAsset: (assetId: string) => void;
  onClearFilters?: () => void;
}

export default function AssetSearchView({ 
  lang, 
  initialQuery = '', 
  onSelectAsset 
}: AssetSearchViewProps) {
  const isVN = lang === 'VN';
  const [query, setQuery] = useState(initialQuery);
  const [activeTags, setActiveTags] = useState<string[]>(['DeFi', 'React', 'dApp']);
  const [selectedSubTab, setSelectedSubTab] = useState('all');
  
  // Checkbox filters
  const [categoryFilters, setCategoryFilters] = useState<Record<string, boolean>>({
    all: true,
    code: false,
    music: false,
    design: false,
    video: false,
    document: false
  });

  const [blockchainFilters, setBlockchainFilters] = useState<Record<string, boolean>>({
    all: true,
    ethereum: false,
    polygon: false,
    bnb: false,
    solana: false
  });

  const removeActiveTag = (tag: string) => {
    setActiveTags(activeTags.filter(t => t !== tag));
  };

  const handleClearAll = () => {
    setActiveTags([]);
    setQuery('');
    setCategoryFilters({ all: true, code: false, music: false, design: false, video: false, document: false });
    setBlockchainFilters({ all: true, ethereum: false, polygon: false, bnb: false, solana: false });
  };

  const toggleCategoryFilter = (key: string) => {
    if (key === 'all') {
      setCategoryFilters({ all: true, code: false, music: false, design: false, video: false, document: false });
    } else {
      setCategoryFilters({
        ...categoryFilters,
        all: false,
        [key]: !categoryFilters[key]
      });
    }
  };

  const toggleBlockchainFilter = (key: string) => {
    if (key === 'all') {
      setBlockchainFilters({ all: true, ethereum: false, polygon: false, bnb: false, solana: false });
    } else {
      setBlockchainFilters({
        ...blockchainFilters,
        all: false,
        [key]: !blockchainFilters[key]
      });
    }
  };

  // Static high-fidelity linear row list items as requested in bottom-right mockup
  const linearResults = [
    {
      id: 'defi-dashboard',
      title: 'DeFi Dashboard dApp',
      creator: '0x7A3...8F2c',
      description: 'DeFi Dashboard với analytics real-time và quản lý portfolio.',
      tags: ['DeFi', 'React', 'Web3', 'Dashboard'],
      price: 1.25,
      views: 512,
      type: 'code',
      gradient: 'from-blue-600 to-indigo-900'
    },
    {
      id: 'yield-bot',
      title: 'DeFi Yield Farming Bot',
      creator: 'YieldMaster',
      description: 'Bot tự động compound yield trên nhiều protocol.',
      tags: ['DeFi', 'Bot', 'Solidity', 'Automation'],
      price: 0.85,
      views: 324,
      type: 'code',
      gradient: 'from-emerald-600 to-teal-900'
    },
    {
      id: 'finance-kit',
      title: 'DeFi Landing Page Template',
      creator: 'WebCraft',
      description: 'Template landing page hiện đại cho DeFi project.',
      tags: ['DeFi', 'Landing Page', 'React', 'Tailwind'],
      price: 0.45,
      views: 189,
      type: 'design',
      gradient: 'from-purple-600 to-pink-900'
    },
    {
      id: 'analytics-music',
      title: 'DeFi Analytics Music',
      creator: 'SoundLab',
      description: 'Nhạc nền chill điện tử cho dashboard và website.',
      tags: ['DeFi', 'Music', 'Background', 'Chill'],
      price: 0.30,
      views: 580,
      type: 'music',
      gradient: 'from-indigo-600 to-purple-900'
    }
  ];

  const handleRowClick = (id: string) => {
    onSelectAsset(id);
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      
      {/* HEADER SECTION */}
      <div className="border-b border-slate-200/60 dark:border-slate-800/60 pb-6 text-left">
        <h1 className="text-3xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
          {isVN ? 'Tìm kiếm Assets' : 'Search Assets'}
        </h1>
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1">
          {isVN ? 'Tìm kiếm và lọc tài sản số theo nhu cầu của bạn' : 'Query and filter verified smart assets across multi-chain registers'}
        </p>
      </div>

      {/* MASSIVE SEARCH BAR INPUT PANEL (Matches Bottom Right panel) */}
      <div className="bg-white dark:bg-[#121824] p-5 rounded-3xl border border-slate-100 dark:border-slate-800/40 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch gap-3">
          <div className="relative flex-1">
            <input 
              type="text"
              placeholder={isVN ? 'Tìm kiếm assets, tác giả, tags...' : 'Search assets, authors, metadata, tags...'}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full px-5 py-3.5 pl-12 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-blue-600 focus:outline-none transition-colors"
            />
            <Search className="w-4.5 h-4.5 text-slate-400 absolute left-4.5 top-4" />
          </div>
          
          <div className="flex items-center gap-2">
            <button 
              type="button" 
              onClick={handleClearAll}
              className="px-4.5 py-3.5 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-600 dark:text-slate-400 text-xs font-extrabold rounded-xl cursor-pointer transition-colors inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-500" />
              <span>{isVN ? 'Xóa bộ lọc' : 'Clear Filters'}</span>
            </button>
            
            <button 
              type="button"
              onClick={() => alert(isVN ? 'Đã lưu cấu hình tìm kiếm!' : 'Saved search state on-chain!')}
              className="px-4.5 py-3.5 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 text-xs font-extrabold rounded-xl cursor-pointer transition-colors inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isVN ? 'Lưu tìm kiếm' : 'Save Search'}</span>
            </button>
          </div>
        </div>

        {/* ACTIVE PILLS ROW (Matches bottom-right mockup tags list) */}
        {activeTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/40 text-left">
            <span className="text-[10px] font-bold text-slate-400 mr-2 uppercase tracking-widest">
              {isVN ? 'Đang lọc:' : 'Active Tags:'}
            </span>
            {activeTags.map((tag) => (
              <span 
                key={tag} 
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[10px] font-extrabold bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 border border-blue-100/40 dark:border-blue-900/10"
              >
                <span>{tag}</span>
                <X className="w-3 h-3 cursor-pointer hover:text-rose-500 text-blue-500" onClick={() => removeActiveTag(tag)} />
              </span>
            ))}
          </div>
        )}
      </div>

      {/* QUICK SUB-CATEGORY CHOREOGRAPHY BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-1">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1">
          {[
            { id: 'all', label: isVN ? 'Tất cả (248)' : 'All (248)' },
            { id: 'code', label: isVN ? 'Code (120)' : 'Code (120)' },
            { id: 'music', label: isVN ? 'Music (45)' : 'Music (45)' },
            { id: 'design', label: isVN ? 'Design (58)' : 'Design (58)' },
            { id: 'video', label: isVN ? '3D / Video (15)' : '3D / Video (15)' },
            { id: 'document', label: isVN ? 'Document (10)' : 'Document (10)' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedSubTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-xl text-[11px] font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                selectedSubTab === tab.id 
                  ? 'bg-blue-600 text-white shadow-sm' 
                  : 'bg-white dark:bg-[#121824] text-slate-500 dark:text-slate-400 border border-slate-200/60 dark:border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Sort dropdown on right */}
        <div className="flex items-center gap-1.5 self-end">
          <span className="text-[10px] font-bold text-slate-400">{isVN ? 'Sắp xếp:' : 'Sort:'}</span>
          <button className="px-3 py-1.5 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
            <span>{isVN ? 'Phổ biến nhất' : 'Most Popular'}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>
        </div>
      </div>

      {/* CORE SPLIT GRID BODY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start text-left">
        
        {/* LEFT COLUMN: FILTERS BLOCK (4 cols out of 12) */}
        <div className="lg:col-span-3 space-y-6">
          <div className="bg-white dark:bg-[#121824] p-6 rounded-3xl border border-slate-100 dark:border-slate-800/40 shadow-sm space-y-6">
            
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <SlidersHorizontal className="w-4 h-4 text-blue-600" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
                {isVN ? 'Bộ lọc tìm kiếm' : 'Filter Criteria'}
              </h3>
            </div>

            {/* DANH MỤC CATEGORIES */}
            <div className="space-y-3">
              <h4 className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                {isVN ? 'Danh mục' : 'Category'}
              </h4>
              <div className="space-y-2.5">
                {[
                  { id: 'all', label: isVN ? 'Tất cả danh mục' : 'All Categories' },
                  { id: 'code', label: isVN ? 'Code (120)' : 'Code (120)' },
                  { id: 'music', label: isVN ? 'Music / Audio (45)' : 'Music / Audio (45)' },
                  { id: 'design', label: isVN ? 'Design (58)' : 'Design (58)' },
                  { id: 'video', label: isVN ? '3D / Video (15)' : '3D / Video (15)' },
                  { id: 'document', label: isVN ? 'Document (10)' : 'Document (10)' }
                ].map((item) => {
                  const isChecked = categoryFilters[item.id];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleCategoryFilter(item.id)}
                      className="w-full flex items-center gap-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 cursor-pointer"
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-300 dark:text-slate-700 shrink-0" />
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* BLOCKCHAIN SELECTS */}
            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                {isVN ? 'Blockchain' : 'Blockchain Networks'}
              </h4>
              <div className="space-y-2.5">
                {[
                  { id: 'all', label: isVN ? 'Tất cả' : 'All Ledger Chains' },
                  { id: 'ethereum', label: 'Ethereum (180)' },
                  { id: 'polygon', label: 'Polygon (32)' },
                  { id: 'bnb', label: 'BNB Chain (18)' },
                  { id: 'solana', label: 'Solana (12)' }
                ].map((item) => {
                  const isChecked = blockchainFilters[item.id];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleBlockchainFilter(item.id)}
                      className="w-full flex items-center gap-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 cursor-pointer"
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-300 dark:text-slate-700 shrink-0" />
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

          </div>
        </div>

        {/* RIGHT COLUMN: SEARCH RESULTS LINEAR ROADITEMS (8 cols out of 12) */}
        <div className="lg:col-span-9 space-y-4">
          
          {linearResults.map((item) => (
            <div 
              key={item.id}
              onClick={() => handleRowClick(item.id)}
              className="group bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl p-4.5 flex flex-col sm:flex-row items-stretch gap-4.5 cursor-pointer hover:border-blue-500 hover:shadow-md transition-all"
            >
              
              {/* Left thumbnail preview box (No photos - Pure styled CSS representation) */}
              <div className={`w-full sm:w-36 h-28 shrink-0 rounded-xl bg-gradient-to-br ${item.gradient} overflow-hidden p-3 relative flex flex-col justify-between select-none shadow-inner`}>
                <div className="flex items-center justify-between">
                  <span className="w-2 h-2 rounded-full bg-white/40 animate-pulse" />
                  <span className="text-[7px] font-mono text-white/50 uppercase tracking-widest">{item.type}</span>
                </div>
                {item.type === 'code' && <div className="font-mono text-[7px] text-emerald-400 leading-none">Mapping balance_of;</div>}
                {item.type === 'music' && <div className="w-full flex gap-0.5 items-end h-6"><div className="w-0.5 h-3 bg-white" /><div className="w-0.5 h-5 bg-white" /><div className="w-0.5 h-2 bg-white" /><div className="w-0.5 h-4 bg-white" /></div>}
                {item.type === 'design' && <div className="w-full h-8 rounded bg-white/10 border border-white/10" />}
                <span className="text-[8px] font-extrabold text-white/40 uppercase tracking-wider">{item.type || 'PRO'}</span>
              </div>

              {/* Mid column descriptive details */}
              <div className="flex-1 flex flex-col justify-between space-y-2">
                <div className="space-y-1">
                  
                  {/* Title and Author check line */}
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold text-slate-900 dark:text-white leading-tight group-hover:text-blue-600 transition-colors">
                      {item.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1 text-[10px] text-slate-400 font-mono font-bold">
                    <span>by {item.creator}</span>
                    <span className="w-3 h-3 rounded-full bg-blue-500 text-white flex items-center justify-center text-[7px] font-extrabold">✓</span>
                  </div>

                  <p className="text-[11px] font-semibold text-slate-500 leading-relaxed max-w-xl">
                    {item.description}
                  </p>
                </div>

                {/* Sub row pills */}
                <div className="flex flex-wrap gap-1.5">
                  {item.tags.map((tag) => (
                    <span 
                      key={tag}
                      className="px-2 py-0.5 rounded-md text-[9px] font-extrabold bg-slate-50 dark:bg-slate-900 text-slate-400 border border-slate-100 dark:border-slate-800"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* Right column pricing and downloads metrics */}
              <div className="sm:w-36 shrink-0 flex flex-row sm:flex-col justify-between items-end border-t sm:border-t-0 sm:border-l border-slate-100 dark:border-slate-800 pt-3 sm:pt-0 sm:pl-4.5">
                <div className="text-left sm:text-right">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white font-heading">
                    {item.price} ETH
                  </p>
                  <p className="text-[10px] font-bold text-slate-400 mt-0.5">
                    ≈ ${(item.price * 1968).toLocaleString([], { maximumFractionDigits: 0 })}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400">
                  <Eye className="w-3.5 h-3.5" />
                  <span>{item.views}</span>
                </div>
              </div>

            </div>
          ))}

        </div>

      </div>

      {/* Guest switcher watermark matching exact watermark at bottom left in search mockup panel */}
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
