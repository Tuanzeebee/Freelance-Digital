"use client";

import React, { useState } from 'react';
import { 
  Bold, Italic, Underline, List, ListOrdered, Link, Image as ImageIcon, Unlink, Plus, X, ArrowLeft, CheckCircle
} from 'lucide-react';
import DeFiDashboardMockup from '../presentation/DeFiDashboardMockup';

interface UpdatedAsset {
  title: string;
  description: string;
  category: string;
  subCategory: string;
  price: number;
  royalty: string;
  copies: string;
  tags: string[];
}

interface AssetUpdateViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onBack?: () => void;
  onSave?: (updatedAsset: UpdatedAsset) => void;
}

export default function AssetUpdateView({ lang, onBack, onSave }: AssetUpdateViewProps) {
  const isVN = lang === 'VN';
  
  // State variables for inputs
  const [title, setTitle] = useState('DeFi Dashboard dApp');
  const [description, setDescription] = useState(
    'DeFi Dashboard dApp được xây dựng với React, TailwindCSS và Web3.js. Ứng dụng giúp theo dõi danh mục đầu tư DeFi realtime, biểu đồ tài sản, lịch sử giao dịch và phân tích lợi nhuận.'
  );
  const [category, setCategory] = useState('Code');
  const [subCategory, setSubCategory] = useState('Web3 / DeFi');
  const [price, setPrice] = useState('1.25');
  const [royalty, setRoyalty] = useState('5');
  const [copies, setCopies] = useState('1');
  const [tags, setTags] = useState(['DeFi', 'Dashboard', 'React', 'Web3.js', 'TailwindCSS']);
  const [newTagInput, setNewTagInput] = useState('');
  const [isAddingTag, setIsAddingTag] = useState(false);
  
  // Success toast state
  const [showToast, setShowToast] = useState(false);

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    if (newTagInput.trim() && !tags.includes(newTagInput.trim())) {
      setTags([...tags, newTagInput.trim()]);
      setNewTagInput('');
      setIsAddingTag(false);
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter(t => t !== tagToRemove));
  };

  const handleUpdate = () => {
    if (onSave) {
      onSave({
        title,
        description,
        category,
        subCategory,
        price: parseFloat(price) || 1.25,
        royalty,
        copies,
        tags
      });
    }
    setShowToast(true);
    setTimeout(() => {
      setShowToast(false);
    }, 4000);
  };

  return (
    <div className="w-full max-w-6xl mx-auto p-4 md:p-6 bg-[#F8FAFC] dark:bg-[#0B0F17] rounded-3xl transition-colors duration-300">
      
      {/* Toast Notification */}
      {showToast && (
        <div className="fixed top-6 right-6 z-50 flex items-center gap-3 bg-emerald-600 text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-emerald-500/30 animate-in fade-in slide-in-from-top-4 duration-300">
          <CheckCircle className="w-5 h-5 text-emerald-100 shrink-0" />
          <div>
            <p className="font-bold text-sm">{isVN ? "Cập nhật thành công!" : "Updated successfully!"}</p>
            <p className="text-xs text-emerald-100 mt-0.5">
              {isVN ? "Thông tin asset đã được đồng bộ lên blockchain." : "Asset configurations synced on chain."}
            </p>
          </div>
        </div>
      )}

      {/* Breadcrumb / Top Bar */}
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
            {isVN ? "Cập nhật thông tin Asset" : "Update Asset Information"}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isVN ? "Cập nhật thông tin và các thiết lập cho asset của bạn" : "Update specifications and smart parameters for your digital asset"}
          </p>
        </div>
      </div>

      {/* Main Form Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Visual Previews & Description */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Main Visual Preview */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Tập tin Asset" : "Asset File Source"}
            </label>
            <div className="relative aspect-video rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 group">
              <DeFiDashboardMockup />
              <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center backdrop-blur-xs">
                <span className="text-xs font-extrabold bg-white text-slate-900 px-4 py-2 rounded-xl shadow-lg cursor-pointer hover:scale-105 active:scale-95 transition-transform">
                  {isVN ? "Xem full preview" : "View full preview"}
                </span>
              </div>
            </div>
            
            {/* Change File Trigger */}
            <div className="flex justify-center">
              <button className="px-4 py-2 text-xs font-extrabold border border-slate-200 dark:border-slate-800 hover:border-indigo-500 dark:hover:border-indigo-500 rounded-xl text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 transition-all cursor-pointer">
                {isVN ? "Thay đổi file" : "Replace file"}
              </button>
            </div>
          </div>

          {/* Mô tả Asset (Rich Editor Style) */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Mô tả Asset *" : "Asset Description *"}
            </label>
            <div className="bg-white dark:bg-[#121824] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-500 transition-all">
              
              {/* Fake Toolbar */}
              <div className="flex items-center gap-1 px-4 py-2 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-[#0F1422] text-slate-500 dark:text-slate-400">
                <button type="button" className="p-1.5 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800/80 transition-colors"><Bold className="w-3.5 h-3.5" /></button>
                <button type="button" className="p-1.5 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800/80 transition-colors"><Italic className="w-3.5 h-3.5" /></button>
                <button type="button" className="p-1.5 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800/80 transition-colors"><Underline className="w-3.5 h-3.5" /></button>
                <div className="w-px h-4 bg-slate-200 dark:bg-slate-800 mx-1"></div>
                <button type="button" className="p-1.5 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800/80 transition-colors"><List className="w-3.5 h-3.5" /></button>
                <button type="button" className="p-1.5 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800/80 transition-colors"><ListOrdered className="w-3.5 h-3.5" /></button>
                <div className="w-px h-4 bg-slate-200 dark:bg-slate-800 mx-1"></div>
                <button type="button" className="p-1.5 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800/80 transition-colors"><Link className="w-3.5 h-3.5" /></button>
                <button type="button" className="p-1.5 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800/80 transition-colors"><ImageIcon className="w-3.5 h-3.5" /></button>
                <button type="button" className="p-1.5 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800/80 transition-colors"><Unlink className="w-3.5 h-3.5" /></button>
              </div>

              {/* Textarea */}
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={1000}
                className="w-full px-4 py-3 min-h-[140px] text-xs leading-relaxed bg-transparent border-0 ring-0 focus:outline-none focus:ring-0 text-slate-800 dark:text-slate-100"
                placeholder={isVN ? "Mô tả chi tiết về sản phẩm..." : "Detailed descriptions..."}
              />

              {/* Character Limit Indicator */}
              <div className="px-4 py-2 bg-slate-50/30 dark:bg-slate-900/10 border-t border-slate-100/50 dark:border-slate-800/40 text-[10px] text-slate-400 text-right font-mono">
                {description.length}/1000
              </div>
            </div>
          </div>

          {/* Thumbnail Cover */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Ảnh bìa (Thumbnail)" : "Cover Artwork (Thumbnail)"}
            </label>
            <div className="flex items-center gap-4 bg-white dark:bg-[#121824] p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="w-24 h-16 rounded-xl overflow-hidden shrink-0 border border-slate-200 dark:border-slate-800">
                <DeFiDashboardMockup />
              </div>
              <div className="flex-1 space-y-1">
                <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">thumbnail_cover.png</p>
                <p className="text-[10px] text-slate-400 font-mono">1.25 MB • Ready</p>
              </div>
              <button className="px-3 py-1.5 text-[10px] font-extrabold border border-slate-200 dark:border-slate-800 hover:border-indigo-500 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 transition-all cursor-pointer">
                {isVN ? "Thay đổi" : "Replace"}
              </button>
            </div>
          </div>

        </div>

        {/* Right Column: Title, Category, Smart Pricing & Settings */}
        <div className="lg:col-span-7 space-y-5">
          
          {/* Title input */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Tiêu đề Asset *" : "Asset Title *"}
            </label>
            <input 
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-xs text-slate-800 dark:text-slate-100 font-bold transition-all"
              placeholder={isVN ? "Nhập tiêu đề asset..." : "Enter asset title..."}
            />
          </div>

          {/* Category selection */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                {isVN ? "Danh mục" : "Category"}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-xs text-slate-800 dark:text-slate-100 font-bold transition-all"
              >
                <option value="Code">Code</option>
                <option value="Design">{isVN ? "Design" : "Design"}</option>
                <option value="Music / Audio">{isVN ? "Music / Audio" : "Music / Audio"}</option>
                <option value="3D / Video">{isVN ? "3D / Video" : "3D / Video"}</option>
                <option value="Document">{isVN ? "Document" : "Document"}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                {isVN ? "Danh mục con" : "Sub-Category"}
              </label>
              <select
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-xs text-slate-800 dark:text-slate-100 font-bold transition-all"
              >
                <option value="Web3 / DeFi">Web3 / DeFi</option>
                <option value="Solidity / Contracts">Solidity / Contracts</option>
                <option value="UI Kits">UI Kits</option>
                <option value="Lo-Fi Beats">Lo-Fi Beats</option>
                <option value="3D Character Model">3D Character Model</option>
              </select>
            </div>
          </div>

          {/* Pricing input with USD conversion */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Giá bán" : "Listing Price"}
            </label>
            <div className="relative flex items-center rounded-xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-500 transition-all">
              <input
                type="text"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="flex-1 min-w-0 px-4 py-3 bg-transparent border-0 text-xs text-slate-800 dark:text-slate-100 font-bold font-mono focus:outline-none focus:ring-0"
              />
              
              {/* USD converter visual */}
              <div className="px-3 text-[10px] text-slate-400 border-r border-slate-150 dark:border-slate-800 shrink-0 font-bold">
                ~ ${Math.floor(parseFloat(price || '0') * 1960).toLocaleString()}
              </div>

              {/* Currency Dropdown selector */}
              <select className="px-3 py-1 text-xs font-extrabold text-slate-800 dark:text-slate-200 bg-transparent border-0 focus:ring-0 rounded-r-xl shrink-0 cursor-pointer">
                <option value="ETH">ETH</option>
                <option value="USDC">USDC</option>
                <option value="USDT">USDT</option>
              </select>
            </div>
            <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0 animate-pulse"></span>
              {isVN ? "Khuyến nghị: 1.20 - 1.35 ETH" : "Recommended: 1.20 - 1.35 ETH"}
            </p>
          </div>

          {/* Royalty settings */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Royalty" : "Creator Royalty"}
            </label>
            <div className="relative flex items-center rounded-xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-500 transition-all">
              <input
                type="text"
                value={royalty}
                onChange={(e) => setRoyalty(e.target.value)}
                className="flex-1 min-w-0 px-4 py-3 bg-transparent border-0 text-xs text-slate-800 dark:text-slate-100 font-bold font-mono focus:outline-none focus:ring-0"
              />
              <span className="px-4 text-xs font-bold text-slate-400 shrink-0 border-l border-slate-150 dark:border-slate-800">
                %
              </span>
            </div>
            <p className="text-[10px] text-slate-400 font-bold">
              {isVN ? "Bạn sẽ nhận được 5% từ mỗi giao dịch bán lại." : "You will receive 5% from every resale transaction."}
            </p>
          </div>

          {/* Quantity of copies */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Số lượng bản sao" : "Edition Supply"}
            </label>
            <select
              value={copies}
              onChange={(e) => setCopies(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-xs text-slate-800 dark:text-slate-100 font-bold font-mono transition-all cursor-pointer"
            >
              <option value="1">1</option>
              <option value="5">5</option>
              <option value="10">10</option>
              <option value="50">50</option>
              <option value="unlimited">{isVN ? "Không giới hạn" : "Unlimited"}</option>
            </select>
            <p className="text-[10px] text-slate-400 font-bold">
              {isVN ? "Để trống hoặc nhập 1 để tạo bản gốc duy nhất." : "Leave blank or select 1 for unique native artwork."}
            </p>
          </div>

          {/* Tags section */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              {isVN ? "Tags" : "Asset Metadata Tags"}
            </label>
            <div className="flex flex-wrap gap-2 items-center p-3 bg-white dark:bg-[#121824] rounded-2xl border border-slate-200 dark:border-slate-800 min-h-[50px]">
              {tags.map((tag) => (
                <span 
                  key={tag} 
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/60 transition-all hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/20 dark:hover:text-red-400 group cursor-pointer"
                  onClick={() => handleRemoveTag(tag)}
                  title={isVN ? "Click để xoá tag" : "Click to remove"}
                >
                  <span>{tag}</span>
                  <X className="w-3 h-3 text-indigo-400 group-hover:text-red-400 transition-colors" />
                </span>
              ))}

              {isAddingTag ? (
                <form onSubmit={handleAddTag} className="flex items-center gap-1">
                  <input
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    className="px-2 py-1 text-xs border border-indigo-400 rounded-lg bg-transparent text-slate-800 dark:text-slate-100 font-bold focus:outline-none"
                    placeholder="New Tag..."
                    autoFocus
                    onBlur={() => {
                      if (!newTagInput.trim()) setIsAddingTag(false);
                    }}
                  />
                  <button type="submit" className="p-1 rounded bg-indigo-600 text-white hover:bg-indigo-700 transition-colors">
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsAddingTag(true)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold border border-dashed border-slate-200 dark:border-slate-800 hover:border-indigo-500 text-slate-500 dark:text-slate-400 hover:text-indigo-600 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isVN ? "+ Thêm tag" : "+ Add tag"}</span>
                </button>
              )}
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800/80">
            <button 
              type="button"
              onClick={onBack}
              className="px-6 py-3 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 font-extrabold text-xs transition-all cursor-pointer"
            >
              {isVN ? "Hủy" : "Cancel"}
            </button>
            <button 
              type="button"
              onClick={handleUpdate}
              className="px-7 py-3 rounded-xl bg-brand-cobalt hover:bg-blue-600 active:scale-98 text-white font-extrabold text-xs shadow-md shadow-[#0052FF]/15 transition-all cursor-pointer"
            >
              {isVN ? "Cập nhật Asset" : "Update Asset"}
            </button>
          </div>

        </div>

      </div>

    </div>
  );
}
