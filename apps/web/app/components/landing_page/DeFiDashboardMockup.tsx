import React from 'react';
import { ShieldCheck, ArrowUpRight, HelpCircle } from 'lucide-react';

interface DeFiDashboardMockupProps {
  watermarked?: boolean;
}

export default function DeFiDashboardMockup({ watermarked = false }: DeFiDashboardMockupProps) {
  return (
    <div className="relative w-full h-full bg-[#0D111A] text-slate-200 rounded-2xl overflow-hidden shadow-2xl border border-slate-800/80 font-sans select-none flex flex-col">
      {/* Watermark Overlay (Only when watermarked is true) */}
      {watermarked && (
        <div className="absolute inset-0 pointer-events-none z-30 flex items-center justify-center overflow-hidden">
          {/* Repeating Watermark Grid */}
          <div className="absolute inset-0 grid grid-cols-2 grid-rows-3 gap-8 opacity-15 transform -rotate-12 scale-125">
            {[...Array(6)].map((_, i) => (
              <div 
                key={i} 
                className="flex flex-col items-center justify-center border border-dashed border-white/40 p-4 rounded-xl"
              >
                <span className="text-xl font-black tracking-widest text-white">FDASmart</span>
                <span className="text-xs font-black text-white tracking-widest mt-0.5">PREVIEW ONLY</span>
              </div>
            ))}
          </div>
          
          {/* Prominent Center Watermark */}
          <div className="absolute transform -rotate-[22deg] bg-slate-900/90 border-2 border-red-500/30 px-12 py-6 rounded-2xl shadow-2xl backdrop-blur-md flex flex-col items-center justify-center z-40 animate-pulse border-dashed">
            <span className="text-4xl font-extrabold tracking-wider text-red-500/80">FDASmart</span>
            <span className="text-lg font-bold text-slate-400 tracking-widest mt-1">PREVIEW ONLY</span>
            <span className="text-[10px] text-slate-500 mt-2">Protected by FDASmart Escrow Protocol</span>
          </div>
        </div>
      )}

      {/* Mock Dashboard Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800/60 bg-[#0F1422]">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-lg bg-indigo-600 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4 text-white" />
          </div>
          <span className="text-xs font-black tracking-wide text-white">DeFi Dashboard dApp</span>
          <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">v1.2</span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>Mainnet Connected</span>
        </div>
      </div>

      {/* Main Grid Content */}
      <div className="flex-1 p-5 grid grid-cols-1 md:grid-cols-3 gap-4 overflow-y-auto">
        
        {/* Card 1: Portfolio Overview */}
        <div className="bg-[#121824] p-4 rounded-xl border border-slate-800/80 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-slate-400 text-[10px] uppercase font-bold tracking-wider">
              <span>Portfolio Overview</span>
              <HelpCircle className="w-3.5 h-3.5 text-slate-500" />
            </div>
            <div className="mt-2.5">
              <span className="text-2xl font-black text-white font-mono tracking-tight">$24,532.80</span>
              <div className="flex items-center gap-1 text-emerald-400 text-xs font-bold mt-1">
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>+12.5% (24H)</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800/60 space-y-2">
            <span className="text-[10px] font-bold text-slate-400 block mb-1">Assets by Chain</span>
            <div className="space-y-1.5">
              {[
                { name: 'Ethereum', pct: '45%', color: 'bg-indigo-500' },
                { name: 'Polygon', pct: '25%', color: 'bg-purple-500' },
                { name: 'BSC', pct: '20%', color: 'bg-amber-500' },
                { name: 'Solana', pct: '10%', color: 'bg-teal-500' }
              ].map((item, i) => (
                <div key={i} className="text-[10px] space-y-1">
                  <div className="flex justify-between font-medium">
                    <span className="text-slate-300">{item.name}</span>
                    <span className="text-slate-400 font-mono">{item.pct}</span>
                  </div>
                  <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div className={`h-full ${item.color} rounded-full`} style={{ width: item.pct }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Card 2: Portfolio Value Chart */}
        <div className="md:col-span-2 bg-[#121824] p-4 rounded-xl border border-slate-800/80 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Portfolio Value</span>
              <span className="text-sm font-black text-white font-mono mt-0.5 block">$24,532.80</span>
            </div>
            <div className="flex gap-1 text-[9px] font-bold">
              {['1W', '1M', '3M', '1Y', 'ALL'].map((t, i) => (
                <span 
                  key={i} 
                  className={`px-1.5 py-0.5 rounded ${t === '3M' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200 cursor-pointer'}`}
                >
                  {t}
                </span>
              ))}
            </div>
          </div>

          {/* SVG Line Chart */}
          <div className="flex-1 min-h-[90px] my-3 relative flex items-end">
            <svg className="w-full h-full min-h-[90px]" viewBox="0 0 300 100" preserveAspectRatio="none">
              <defs>
                <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              {/* Grid Lines */}
              <line x1="0" y1="20" x2="300" y2="20" stroke="#1F2937" strokeWidth="0.5" strokeDasharray="3,3" />
              <line x1="0" y1="50" x2="300" y2="50" stroke="#1F2937" strokeWidth="0.5" strokeDasharray="3,3" />
              <line x1="0" y1="80" x2="300" y2="80" stroke="#1F2937" strokeWidth="0.5" strokeDasharray="3,3" />
              
              {/* Chart Line Path */}
              <path 
                d="M 0 85 Q 30 75 60 40 T 120 60 T 180 20 T 240 50 T 300 15" 
                fill="none" 
                stroke="#6366F1" 
                strokeWidth="2" 
                strokeLinecap="round"
              />
              {/* Gradient Area */}
              <path 
                d="M 0 85 Q 30 75 60 40 T 120 60 T 180 20 T 240 50 T 300 15 L 300 100 L 0 100 Z" 
                fill="url(#chartGradient)" 
              />
              
              {/* Highlight Dot */}
              <circle cx="180" cy="20" r="4" fill="#6366F1" stroke="#FFFFFF" strokeWidth="1" />
            </svg>
          </div>

          <div className="flex justify-between text-[9px] text-slate-500 font-mono">
            <span>Jan</span>
            <span>Feb</span>
            <span>Mar</span>
            <span>Apr</span>
            <span>May</span>
            <span>Jun</span>
          </div>
        </div>

      </div>

      {/* Stats Bottom Bar */}
      <div className="bg-[#0F1422] border-t border-slate-800/60 p-4 grid grid-cols-4 gap-2 text-center text-xs">
        <div>
          <span className="text-[9px] text-slate-500 block uppercase font-bold">Total Assets</span>
          <span className="font-mono font-black text-slate-200 mt-0.5 block">$24,532.80</span>
        </div>
        <div>
          <span className="text-[9px] text-slate-500 block uppercase font-bold">Total Profit</span>
          <span className="font-mono font-black text-emerald-400 mt-0.5 block">+$2,532.80</span>
        </div>
        <div>
          <span className="text-[9px] text-slate-500 block uppercase font-bold">24H Change</span>
          <span className="font-mono font-black text-emerald-400 mt-0.5 block">+12.5%</span>
        </div>
        <div>
          <span className="text-[9px] text-slate-500 block uppercase font-bold">All Time High</span>
          <span className="font-mono font-black text-indigo-400 mt-0.5 block">$28,450.00</span>
        </div>
      </div>
    </div>
  );
}
