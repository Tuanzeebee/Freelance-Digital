"use client";

import React, { useState } from 'react';
import { 
  Copy, 
  Check, 
  Plus, 
  X, 
  Info, 
  ArrowLeft, 
  CheckCircle,
} from 'lucide-react';
import DeFiDashboardMockup from '../presentation/DeFiDashboardMockup';

interface ForkedAsset {
  title: string;
  desc: string;
  category: string;
  tags: string[];
  isPrivate: boolean;
}

interface AssetDuplicateForkViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onBack?: () => void;
  onForkSuccess?: (newItem: ForkedAsset) => void;
}

export default function AssetDuplicateForkView({ lang, onBack, onForkSuccess }: AssetDuplicateForkViewProps) {
  const isVN = lang === 'VN';
  const [copiedText, setCopiedText] = useState(false);
  const [newTitle, setNewTitle] = useState('DeFi Dashboard dApp v2');
  const [newDesc, setNewDesc] = useState(
    isVN 
      ? 'Phiên bản nâng cấp với giao diện mới, tối ưu hiệu năng và bổ sung thống kê real-time.' 
      : 'Upgraded layout with high-fidelity components, performance tuning and live telemetry.'
  );
  const [category, setCategory] = useState('Code');
  const [tags, setTags] = useState(['DeFi', 'Dashboard', 'React', 'Web3.js']);
  const [tagInput, setTagInput] = useState('');
  const [showTagInput, setShowTagInput] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [forkingStatus, setForkingStatus] = useState<'idle' | 'progress' | 'success'>('idle');

  const handleCopy = () => {
    navigator.clipboard.writeText('0x71A3b8e991206124578a1c8930c2c2f10b8F2c1f9');
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handleRemoveTag = (indexToRemove: number) => {
    setTags(tags.filter((_, idx) => idx !== indexToRemove));
  };

  const handleAddTag = () => {
    if (tagInput.trim()) {
      setTags([...tags, tagInput.trim()]);
      setTagInput('');
      setShowTagInput(false);
    }
  };

  const triggerFork = () => {
    setForkingStatus('progress');
    setTimeout(() => {
      setForkingStatus('success');
      setTimeout(() => {
        if (onForkSuccess) {
          onForkSuccess({
            title: newTitle,
            desc: newDesc,
            category,
            tags,
            isPrivate
          });
        }
      }, 2000);
    }, 2500);
  };

  return (
    <div className="w-full max-w-6xl mx-auto p-4 md:p-6 bg-[#F8FAFC] dark:bg-[#0B0F17] rounded-3xl transition-colors duration-300">
      
      {/* Toast Overlay for Fork Animation Status */}
      {forkingStatus === 'progress' && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-8 max-w-sm w-full text-center space-y-5 shadow-2xl animate-in scale-in-95 duration-250">
            <div className="relative w-16 h-16 mx-auto">
              <div className="absolute inset-0 rounded-full border-4 border-indigo-100 dark:border-indigo-950/40" />
              <div className="absolute inset-0 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
            </div>
            <div>
              <p className="font-extrabold text-slate-800 dark:text-white">
                {isVN ? "Đang tiến hành Fork..." : "Forking Asset..."}
              </p>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                {isVN 
                  ? "Đang nhân bản mã nguồn và khởi tạo Smart Contract mới trên chuỗi..." 
                  : "Cloning secure source repository and generating deployment smart contract instances..."
                }
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Success State Overlay */}
      {forkingStatus === 'success' && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-8 max-w-sm w-full text-center space-y-5 shadow-2xl animate-in scale-in-95 duration-250">
            <div className="w-16 h-16 mx-auto bg-emerald-500/10 rounded-full flex items-center justify-center text-emerald-500">
              <CheckCircle className="w-10 h-10" />
            </div>
            <div>
              <p className="font-extrabold text-slate-800 dark:text-white text-lg">
                {isVN ? "Fork thành công!" : "Asset Forked successfully!"}
              </p>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                {isVN 
                  ? "Phiên bản v2 đã được lưu vào danh sách tài sản của bạn." 
                  : "Your fork version has been registered and initialized in your asset collection."
                }
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Header Row */}
      <div className="flex items-center gap-3 mb-6">
        {onBack && (
          <button 
            onClick={onBack}
            className="p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-850 transition-colors text-slate-600 dark:text-slate-400 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <div>
          <span className="text-xs font-extrabold text-indigo-500 uppercase tracking-widest">
            {isVN ? "Nhân bản tài sản" : "Developer Mode"}
          </span>
          <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-none mt-1">
            {isVN ? "Duplicate / Fork Asset (v2 của project)" : "Duplicate / Fork Asset (v2)"}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {isVN 
              ? "Tạo phiên bản mới của asset để phát triển hoặc chỉnh sửa" 
              : "Generate a standalone fork of the parent asset to update, patch, or maintain customized variations"
            }
          </p>
        </div>
      </div>

      {/* Main Container Split: 40% Left (Source Asset Info) | 60% Right (New Asset Config Form) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column (40% width): Parent Asset Details */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-sm space-y-4">
            <h3 className="text-xs font-extrabold text-slate-400 uppercase tracking-widest border-b border-slate-100 dark:border-slate-800/60 pb-3">
              {isVN ? "Thông tin asset gốc" : "Original Parent Asset"}
            </h3>

            {/* Miniature dApp Sandbox Screen Mockup */}
            <div className="w-full aspect-video rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800/80 bg-slate-950 flex items-center justify-center relative shadow-inner">
              <div className="absolute inset-0 scale-[0.6] origin-center pointer-events-none opacity-85">
                <DeFiDashboardMockup watermarked={false} />
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/40 via-transparent to-transparent pointer-events-none" />
              <div className="absolute bottom-2.5 right-2.5 bg-slate-900/80 border border-slate-800/50 backdrop-blur-md px-2 py-1 rounded text-[9px] font-mono font-bold text-slate-300">
                1080p Sample
              </div>
            </div>

            {/* Asset Details */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <h4 className="text-base font-extrabold text-slate-800 dark:text-white">
                  DeFi Dashboard dApp
                </h4>
                <span className="px-2 py-0.5 text-[9px] font-extrabold tracking-wider uppercase bg-indigo-500/10 text-indigo-500 rounded border border-indigo-500/15">
                  Code
                </span>
              </div>

              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-350">
                <div className="flex justify-between items-center py-1 border-b border-slate-50 dark:border-slate-800/30">
                  <span className="text-slate-400 font-bold">ID</span>
                  <span className="font-mono font-bold">#FDA-2025-000123</span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-50 dark:border-slate-800/30">
                  <span className="text-slate-400 font-bold">Owner</span>
                  <div className="flex items-center gap-1.5 font-mono">
                    <span className="font-bold">0x71A3...8F2c</span>
                    <button 
                      onClick={handleCopy}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                    >
                      {copiedText ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-50 dark:border-slate-800/30">
                  <span className="text-slate-400 font-bold">Minted on</span>
                  <span className="font-mono font-bold">10/05/2025</span>
                </div>

                <div className="flex justify-between items-center py-1">
                  <span className="text-slate-400 font-bold">Blockchain</span>
                  <span className="flex items-center gap-1 font-bold text-slate-700 dark:text-slate-300">
                    <span className="w-2 h-2 rounded-full bg-[#627EEA] shrink-0" />
                    Ethereum
                  </span>
                </div>
              </div>

            </div>

          </div>

          {/* Legal/Escrow Alert Info card */}
          <div className="bg-blue-500/10 dark:bg-blue-950/20 border border-blue-500/25 rounded-2xl p-4 flex gap-3">
            <Info className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-600 dark:text-slate-350 leading-relaxed">
              {isVN 
                ? "Khi duplicate, bạn sẽ là owner của asset mới. Asset gốc vẫn giữ nguyên và không bị ảnh hưởng." 
                : "Upon duplication you acquire complete owner privileges of the newly branched clone. The primary root asset remains untouched on-chain."
              }
            </p>
          </div>

        </div>

        {/* Right Column (60% width): Fork Setup Form */}
        <div className="lg:col-span-7 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 md:p-6 shadow-sm">
          <h3 className="text-xs font-extrabold text-slate-400 uppercase tracking-widest border-b border-slate-100 dark:border-slate-800/60 pb-3 mb-5">
            {isVN ? "Thông tin asset mới" : "New Fork Configuration"}
          </h3>

          <div className="space-y-4">
            
            {/* New Title Field */}
            <div className="space-y-1.5 text-left">
              <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {isVN ? "Tên asset mới" : "New Asset Title"} <span className="text-rose-500">*</span>
              </label>
              <input 
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="w-full px-4 py-2.5 bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500 transition-colors"
                placeholder={isVN ? "Nhập tên mới..." : "Enter fork title..."}
              />
            </div>

            {/* Description Area */}
            <div className="space-y-1.5 text-left">
              <div className="flex justify-between items-center">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                  {isVN ? "Mô tả" : "Description"}
                </label>
                <span className="text-[10px] text-slate-400 font-mono font-bold">
                  {newDesc.length}/300
                </span>
              </div>
              <textarea 
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value.slice(0, 300))}
                className="w-full h-24 px-4 py-2.5 bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500 transition-colors resize-none leading-relaxed"
                placeholder={isVN ? "Mô tả vắn tắt về bản nâng cấp này..." : "Brief description of changes..."}
              />
            </div>

            {/* Category Select Dropdown */}
            <div className="space-y-1.5 text-left">
              <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {isVN ? "Danh mục" : "Category"}
              </label>
              <select 
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-4 py-2.5 bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-850 dark:text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors"
              >
                <option value="Code">Code / Scripts</option>
                <option value="Design">Design Kit</option>
                <option value="Music">Music / Sound FX</option>
                <option value="3D">3D Model / Assets</option>
              </select>
            </div>

            {/* Tags flow layout */}
            <div className="space-y-1.5 text-left">
              <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 block">
                Tags
              </label>
              <div className="flex flex-wrap items-center gap-1.5 p-2 bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-2xl">
                
                {tags.map((tag, idx) => (
                  <span 
                    key={idx}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/40 rounded-xl"
                  >
                    <span>{tag}</span>
                    <button 
                      onClick={() => handleRemoveTag(idx)}
                      className="p-0.5 hover:bg-indigo-200/50 dark:hover:bg-indigo-900/50 rounded transition-colors text-indigo-400 hover:text-indigo-600 cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}

                {/* Tag Input Add workflow */}
                {showTagInput ? (
                  <div className="inline-flex items-center gap-1 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-850 px-2 py-0.5 rounded-lg">
                    <input 
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddTag()}
                      className="w-16 bg-transparent text-[10px] font-bold text-slate-800 dark:text-white focus:outline-none"
                      autoFocus
                    />
                    <button 
                      onClick={handleAddTag}
                      className="p-0.5 text-indigo-500 hover:text-indigo-700 cursor-pointer"
                    >
                      <Check className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ) : (
                  <button 
                    onClick={() => setShowTagInput(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-extrabold text-slate-500 hover:text-indigo-500 transition-colors border border-dashed border-slate-300 dark:border-slate-700 rounded-xl cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{isVN ? "Thêm tag" : "Add Tag"}</span>
                  </button>
                )}

              </div>
            </div>

            {/* Private Mode Toggle */}
            <div className="flex items-center justify-between p-3 bg-[#F8FAFC] dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-2xl mt-2 text-left">
              <div>
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300 block">
                  {isVN ? "Tạo phiên bản riêng tư (chỉ mình bạn)" : "Create Private Fork Option"}
                </span>
                <span className="text-[10px] text-slate-400 block mt-0.5 font-bold">
                  {isVN ? "Asset sẽ không hiển thị trên marketplace" : "This asset clone will be shielded from public search and marketplace visibility"}
                </span>
              </div>

              {/* Slider Toggle Switch */}
              <button 
                onClick={() => setIsPrivate(!isPrivate)}
                className={`w-10 h-5.5 rounded-full p-0.5 transition-colors duration-250 cursor-pointer ${isPrivate ? 'bg-[#0052FF]' : 'bg-slate-300 dark:bg-slate-700'}`}
              >
                <div className={`w-4.5 h-4.5 rounded-full bg-white shadow transform transition-transform duration-250 ${isPrivate ? 'translate-x-4.5' : 'translate-x-0'}`} />
              </button>
            </div>

          </div>

          {/* Action Row matching design */}
          <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/60">
            {onBack && (
              <button 
                onClick={onBack}
                className="px-5 py-2.5 bg-white dark:bg-[#1C2534] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-extrabold rounded-xl text-slate-750 dark:text-slate-250 transition-all cursor-pointer"
              >
                {isVN ? "Hủy" : "Cancel"}
              </button>
            )}
            <button 
              onClick={triggerFork}
              className="px-5 py-2.5 bg-[#0052FF] hover:bg-blue-600 active:scale-98 text-white font-extrabold text-xs rounded-xl shadow-md shadow-[#0052FF]/10 transition-all cursor-pointer"
            >
              {isVN ? "Tạo bản mới" : "Create Fork Version"}
            </button>
          </div>

        </div>

      </div>

    </div>
  );
}
