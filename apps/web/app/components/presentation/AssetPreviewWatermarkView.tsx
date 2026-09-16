"use client";

import React, { useState } from 'react';
import { 
  ChevronLeft, ChevronRight, Maximize2, ShieldAlert, ShoppingCart, CheckCircle, ArrowLeft
} from 'lucide-react';
import DeFiDashboardMockup from './DeFiDashboardMockup';

interface PurchasedAsset {
  id: string;
  title: string;
  price: number;
}

interface AssetPreviewWatermarkViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  price?: number;
  onBack?: () => void;
  onPurchaseSuccess?: (item: PurchasedAsset) => void;
}

export default function AssetPreviewWatermarkView({ lang, price = 1.25, onBack, onPurchaseSuccess }: AssetPreviewWatermarkViewProps) {
  const isVN = lang === 'VN';
  const [currentSlide, setCurrentSlide] = useState(1);
  const totalSlides = 6;
  
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showPurchaseToast, setShowPurchaseToast] = useState(false);

  const handleNextSlide = () => {
    setCurrentSlide(prev => (prev === totalSlides ? 1 : prev + 1));
  };

  const handlePrevSlide = () => {
    setCurrentSlide(prev => (prev === 1 ? totalSlides : prev - 1));
  };

  const handleBuyNow = () => {
    setShowPurchaseToast(true);
    if (onPurchaseSuccess) {
      onPurchaseSuccess({ id: 'defi-dashboard', title: 'DeFi Dashboard dApp', price });
    }
    setTimeout(() => {
      setShowPurchaseToast(false);
    }, 4500);
  };

  return (
    <div className="w-full max-w-6xl mx-auto p-4 md:p-6 bg-[#F8FAFC] dark:bg-[#0B0F17] rounded-3xl transition-colors duration-300">
      
      {/* Toast Alert */}
      {showPurchaseToast && (
        <div className="fixed top-6 right-6 z-50 flex items-center gap-3.5 bg-indigo-600 text-white px-5 py-4 rounded-2xl shadow-2xl border border-indigo-500/30 animate-in fade-in slide-in-from-top-4 duration-300">
          <CheckCircle className="w-5 h-5 text-indigo-100 shrink-0" />
          <div>
            <p className="font-bold text-sm">
              {isVN ? "Smart Escrow đã được tạo!" : "Smart Escrow initialized!"}
            </p>
            <p className="text-xs text-indigo-100 mt-0.5 max-w-[280px]">
              {isVN 
                ? "Giao dịch 1.25 ETH đã được khóa tạm thời trên Smart Contract. Quyền truy cập file nguồn đã mở khóa." 
                : "Transaction of 1.25 ETH safely locked on smart contract escrow. File content unlocked."
              }
            </p>
          </div>
        </div>
      )}

      {/* Breadcrumb / Top Row */}
      <div className="flex items-center gap-2 mb-5">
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
            {isVN ? "Giao diện khách hàng / Khách" : "Client Portal / Guest View"}
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white leading-tight font-heading mt-0.5">
            {isVN ? "Preview Asset (Watermarked)" : "Preview Asset (Watermarked)"}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isVN ? "Xem trước asset với watermark. Bản xem trước có giới hạn và không bao gồm file gốc." : "Examine high-fidelity sample slides with randomized secure watermarks prior to escrow deployment."}
          </p>
        </div>
      </div>

      {/* Main Immersive Stage Viewer Container */}
      <div className={`relative bg-slate-950 rounded-3xl border border-slate-900 overflow-hidden flex flex-col transition-all duration-350 shadow-2xl ${
        isFullscreen ? 'fixed inset-4 z-50 bg-slate-950' : 'aspect-video w-full'
      }`}>
        
        {/* Stage Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900/40 border-b border-slate-900/60 text-slate-300 z-10">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <span>DeFi Dashboard dApp</span>
              <span className="px-1.5 py-0.5 text-[8px] font-bold bg-slate-800 text-slate-400 rounded tracking-wider border border-slate-700">
                SLIDE {currentSlide}
              </span>
            </h3>
            <p className="text-[10px] text-slate-400 mt-0.5">
              {isVN ? "Tạo bởi" : "created by"} <span className="font-mono text-indigo-400 font-bold hover:underline cursor-pointer">0x7A3...8F2c</span>
            </p>
          </div>

          <div className="flex items-center gap-4">
            {/* Slide Pagination */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-slate-400">
                {currentSlide} / {totalSlides}
              </span>
              <div className="flex items-center gap-1 bg-slate-800/80 rounded-xl p-1 border border-slate-700/50">
                <button 
                  onClick={handlePrevSlide}
                  className="p-1.5 rounded-lg hover:bg-slate-700/80 active:scale-90 text-slate-300 hover:text-white transition-all cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button 
                  onClick={handleNextSlide}
                  className="p-1.5 rounded-lg hover:bg-slate-700/80 active:scale-90 text-slate-300 hover:text-white transition-all cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Fullscreen toggle button */}
            <button 
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/50 text-slate-300 hover:text-white active:scale-95 transition-all cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Big Dashboard Canvas with Watermark */}
        <div className="flex-1 relative p-6 bg-[#090C15] flex items-center justify-center overflow-hidden">
          {/* Main Visual Component */}
          <div className="w-full h-full max-w-4xl mx-auto transition-transform duration-300">
            {currentSlide === 1 && <DeFiDashboardMockup watermarked={true} />}
            {currentSlide !== 1 && (
              <div className="relative w-full h-full bg-[#0D111A] text-slate-200 rounded-2xl overflow-hidden shadow-2xl border border-slate-800/80 font-sans p-6 flex flex-col justify-between">
                
                {/* Simulated Watermark */}
                <div className="absolute inset-0 pointer-events-none z-30 flex items-center justify-center">
                  <div className="absolute transform -rotate-[22deg] bg-slate-900/90 border-2 border-red-500/30 px-12 py-6 rounded-2xl shadow-2xl backdrop-blur-md flex flex-col items-center justify-center z-40 animate-pulse">
                    <span className="text-4xl font-extrabold tracking-wider text-red-500/80">Prova</span>
                    <span className="text-lg font-bold text-slate-400 tracking-widest mt-1">PREVIEW ONLY</span>
                  </div>
                </div>

                <div className="border-b border-slate-850 pb-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {currentSlide === 2 ? "Transaction Logs & Smart Contracts" : currentSlide === 3 ? "Wallet Connection & Security Ledger" : "Asset Configuration View"}
                  </h4>
                  <p className="text-lg font-extrabold text-white mt-1">
                    {currentSlide === 2 ? "ERC-721 Token Standard Protocol" : currentSlide === 3 ? "Multi-Sig Wallet Integrations" : "Dynamic UI Kit & Color Tokens"}
                  </p>
                </div>

                {/* Nice grid lists or stats */}
                <div className="grid grid-cols-2 gap-4 flex-1 my-6 text-xs">
                  <div className="bg-slate-900/50 border border-slate-800/50 p-4 rounded-xl">
                    <p className="font-extrabold text-slate-400 mb-2 uppercase tracking-wider text-[10px]">Methods Implemented</p>
                    <ul className="space-y-1.5 text-slate-350 font-mono text-[10px]">
                      <li>• mintWithEscrowGuarantee()</li>
                      <li>• confirmDeliverySignature()</li>
                      <li>• refundLockedCapital()</li>
                      <li>• triggerArbitration()</li>
                    </ul>
                  </div>
                  <div className="bg-slate-900/50 border border-slate-800/50 p-4 rounded-xl">
                    <p className="font-extrabold text-slate-400 mb-2 uppercase tracking-wider text-[10px]">Performance Metrics</p>
                    <div className="space-y-2">
                      <div>
                        <div className="flex justify-between mb-1 font-bold">
                          <span>Security Grade</span>
                          <span className="text-emerald-400">A+</span>
                        </div>
                        <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500 w-11/12" />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between mb-1 font-bold">
                          <span>Gas Efficiency</span>
                          <span className="text-blue-400">98%</span>
                        </div>
                        <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-500 w-10/12" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="text-[10px] text-slate-500 font-mono text-center">
                  Slide {currentSlide} / {totalSlides} • Securely compiled via Prova compiler
                </div>
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Bottom Row bar matching mockup */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-5 pt-4 border-t border-slate-150 dark:border-slate-850">
        <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 text-xs">
          <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            {isVN 
              ? "Đây là bản xem trước. File gốc có chất lượng cao hơn và không có watermark." 
              : "This is a watermarked review session. The genuine deliverable file holds higher resolution without protective tags."
            }
          </span>
        </div>

        <button
          onClick={handleBuyNow}
          className="w-full sm:w-auto px-6 py-3.5 bg-[#0052FF] hover:bg-blue-600 active:scale-98 text-white font-extrabold text-xs rounded-xl shadow-md shadow-[#0052FF]/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          <ShoppingCart className="w-4 h-4 shrink-0" />
          <span>{isVN ? `Mua ngay ${price} ETH` : `Buy Now ${price} ETH`}</span>
        </button>
      </div>

    </div>
  );
}
