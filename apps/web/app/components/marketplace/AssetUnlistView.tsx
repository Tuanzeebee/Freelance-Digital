"use client";

import React, { useState } from 'react';
import { 
  AlertTriangle, Info, Check, Heart, Eye, ArrowLeft, CheckCircle
} from 'lucide-react';
import DeFiDashboardMockup from '../presentation/DeFiDashboardMockup';

interface AssetUnlistViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onBack?: () => void;
  onUnlistSuccess?: () => void;
}

export default function AssetUnlistView({ lang, onBack, onUnlistSuccess }: AssetUnlistViewProps) {
  const isVN = lang === 'VN';
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [isUnlisted, setIsUnlisted] = useState(false);
  const [showToast, setShowToast] = useState(false);

  const handleConfirmUnlist = () => {
    setIsUnlisted(true);
    setShowToast(true);
    if (onUnlistSuccess) {
      onUnlistSuccess();
    }
    setTimeout(() => {
      setShowToast(false);
    }, 4000);
  };

  return (
    <div className="w-full max-w-6xl mx-auto p-4 md:p-6 bg-[#F8FAFC] dark:bg-[#0B0F17] rounded-3xl transition-colors duration-300">
      
      {/* Toast notification */}
      {showToast && (
        <div className="fixed top-6 right-6 z-50 flex items-center gap-3 bg-red-600 text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-red-500/30 animate-in fade-in slide-in-from-top-4 duration-300">
          <CheckCircle className="w-5 h-5 text-red-100 shrink-0" />
          <div>
            <p className="font-bold text-sm">{isVN ? "Hủy niêm yết thành công!" : "Unlisted successfully!"}</p>
            <p className="text-xs text-red-100 mt-0.5">
              {isVN ? "Asset đã được chuyển sang trạng thái ngoại tuyến." : "Asset moved to offline state successfully."}
            </p>
          </div>
        </div>
      )}

      {/* Top Breadcrumb Bar */}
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
            {isVN ? "Quản lý Assets" : "Assets Management"}
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white leading-tight font-heading mt-0.5">
            {isVN ? "Hủy niêm yết Asset" : "Unlist Asset Marketplace"}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isVN ? "Hủy niêm yết asset khỏi marketplace. Asset sẽ không còn hiển thị công khai." : "Delist this asset from the public marketplace registry."}
          </p>
        </div>
      </div>

      {/* Grid Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Asset Detail Card Mockup */}
        <div className="lg:col-span-5">
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xl p-5 space-y-4">
            
            {/* Asset Preview Frame */}
            <div className="aspect-video w-full rounded-2xl overflow-hidden border border-slate-100 dark:border-slate-800/80">
              <DeFiDashboardMockup />
            </div>

            {/* Asset Status Badge */}
            <div className="flex items-center justify-between pt-1">
              <span className={`px-2.5 py-1 rounded-full text-[9px] font-extrabold uppercase tracking-wider ${
                isUnlisted 
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
              }`}>
                {isUnlisted 
                  ? (isVN ? "Chưa niêm yết" : "Unlisted")
                  : (isVN ? "Đang niêm yết" : "Listing Active")
                }
              </span>
              <span className="text-[10px] text-slate-400 font-mono">ID: #PROVA-2025-000123</span>
            </div>

            {/* Title & Info */}
            <div className="space-y-1.5">
              <h3 className="text-lg font-extrabold text-slate-800 dark:text-white leading-snug">
                DeFi Dashboard dApp
              </h3>
              
              <div className="flex flex-wrap gap-1.5">
                <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                  Code
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
                  Web3 / DeFi
                </span>
              </div>
            </div>

            {/* Price Detail */}
            <div className="flex items-baseline gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/60">
              <span className="text-xl font-bold text-slate-800 dark:text-slate-100 font-mono">
                1.25 ETH
              </span>
              <span className="text-xs font-bold text-slate-400 font-mono">
                ~ $2,450
              </span>
            </div>

            {/* Stats */}
            <div className="flex items-center gap-4 text-xs text-slate-400 font-bold font-mono">
              <div className="flex items-center gap-1">
                <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                <span>128</span>
              </div>
              <div className="flex items-center gap-1">
                <Eye className="w-4 h-4 text-slate-400" />
                <span>24</span>
              </div>
            </div>

          </div>
        </div>

        {/* Right Column: Unlist Forms & Warnings */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Danger Warning Box */}
          <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 rounded-2xl p-4 flex gap-3.5 items-start">
            <div className="p-2 rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h4 className="text-xs font-extrabold text-red-800 dark:text-red-400 uppercase tracking-wider">
                {isVN ? "Bạn có chắc chắn muốn hủy niêm yết asset này?" : "Are you sure you want to delist this asset?"}
              </h4>
              <p className="text-xs text-red-700/80 dark:text-red-350/80 leading-relaxed">
                {isVN 
                  ? "Asset sẽ được chuyển về trạng thái không niêm yết và chỉ bạn có thể xem. Bạn có thể niêm yết lại bất cứ lúc nào."
                  : "The asset will be moved to a private offline state and only you can view it. You can reactivate or re-list it at any time."
                }
              </p>
            </div>
          </div>

          {/* Reason Select Dropdown */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Lý do hủy niêm yết (tùy chọn)" : "Reason for delisting (optional)"}
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 text-xs text-slate-800 dark:text-slate-100 font-bold transition-all cursor-pointer"
            >
              <option value="">{isVN ? "Chọn lý do" : "Select reason"}</option>
              <option value="modify">{isVN ? "Muốn sửa đổi file nguồn" : "Want to modify source files"}</option>
              <option value="pricing">{isVN ? "Thay đổi chiến lược định giá" : "Adjusting pricing structures"}</option>
              <option value="security">{isVN ? "Tạm thời đóng để cập nhật bảo mật" : "Temporary close for security patching"}</option>
              <option value="other">{isVN ? "Khác" : "Other business reasons"}</option>
            </select>
          </div>

          {/* Additional Notes Textarea */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Ghi chú thêm (tùy chọn)" : "Additional notes (optional)"}
            </label>
            <div className="bg-white dark:bg-[#121824] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden focus-within:ring-2 focus-within:ring-red-500/20 focus-within:border-red-500 transition-all relative">
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 300))}
                className="w-full px-4 py-3 min-h-[100px] text-xs leading-relaxed bg-transparent border-0 ring-0 focus:outline-none focus:ring-0 text-slate-800 dark:text-slate-100"
                placeholder={isVN ? "Nhập ghi chú của bạn..." : "Write details..."}
              />
              <div className="px-4 py-2 bg-slate-50/30 text-[10px] text-slate-400 text-right font-mono border-t border-slate-100/50 dark:border-slate-800/40">
                {note.length}/300
              </div>
            </div>
          </div>

          {/* Important Information Box */}
          <div className="bg-blue-50/50 dark:bg-blue-950/10 border border-blue-100 dark:border-blue-900/30 rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
              <Info className="w-4 h-4 shrink-0" />
              <h4 className="text-xs font-extrabold uppercase tracking-wider">
                {isVN ? "Thông tin quan trọng" : "Important Information"}
              </h4>
            </div>

            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
              {[
                isVN ? "Asset sẽ không còn hiển thị trên marketplace" : "Asset will no longer be visible on the public marketplace listings.",
                isVN ? "Người khác không thể mua asset này" : "Other recruiters or users cannot purchase this asset anymore.",
                isVN ? "Bạn vẫn giữ toàn bộ quyền sở hữu NFT" : "You still retain full cryptographic ownership of the NFT itself.",
                isVN ? "Có thể niêm yết lại bất cứ lúc nào" : "You can easily reactivate or re-list this asset on-chain at any time."
              ].map((item, idx) => (
                <li key={idx} className="flex gap-2 items-center">
                  <span className="w-4 h-4 rounded-full bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Action Button Bar */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800/80">
            <button 
              type="button"
              onClick={onBack}
              className="px-6 py-3 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 font-extrabold text-xs transition-all cursor-pointer"
            >
              {isVN ? "Hủy bỏ" : "Cancel"}
            </button>
            <button 
              type="button"
              onClick={handleConfirmUnlist}
              disabled={isUnlisted}
              className={`px-7 py-3 rounded-xl font-extrabold text-xs transition-all flex items-center gap-2 cursor-pointer ${
                isUnlisted 
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed border border-slate-300 dark:border-slate-750'
                  : 'bg-red-600 hover:bg-red-700 active:scale-98 text-white shadow-md shadow-red-600/15'
              }`}
            >
              <span>{isVN ? "Xác nhận hủy niêm yết" : "Confirm Delisting"}</span>
            </button>
          </div>

        </div>

      </div>

    </div>
  );
}
