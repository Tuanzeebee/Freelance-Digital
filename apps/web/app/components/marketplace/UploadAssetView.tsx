"use client";

import React, { useState } from 'react';
import { 
  Code, 
  Music, 
  Palette, 
  Video, 
  FileText, 
  HelpCircle, 
  UploadCloud, 
  Plus, 
  X, 
  ChevronRight,
  Sparkles,
  ArrowRight
} from 'lucide-react';

interface NewAsset {
  id: string;
  title: string;
  description: string;
  category: string;
  price: number;
  tags: string[];
  type: 'design' | 'other' | 'code' | 'video' | 'music' | 'document';
  author: string;
  authorAddress: string;
  likes: number;
  views: number;
  isVerified: boolean;
  isNew: boolean;
  license?: string;
}

interface UploadAssetViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onNavigateToMarketplace: () => void;
  onAddAsset?: (newAsset: NewAsset) => void;
}

export default function UploadAssetView({ lang, onNavigateToMarketplace, onAddAsset }: UploadAssetViewProps) {
  const isVN = lang === 'VN';
  const [selectedType, setSelectedType] = useState<'design' | 'other' | 'code' | 'video' | 'music' | 'document'>('code');
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  
  // Form values
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('1.25');
  const [licenseType, setLicenseType] = useState<'commercial' | 'personal' | 'exclusive' | 'open-source'>('commercial');
  const [tags, setTags] = useState<string[]>(['DeFi', 'React', 'dApp']);
  const [tagInput, setTagInput] = useState('');

  const assetTypes: { id: 'design' | 'other' | 'code' | 'video' | 'music' | 'document'; label: string; desc: string; icon: React.ComponentType<{ className?: string }>; color: string; }[] = [
    { id: 'code', label: isVN ? 'Code' : 'Code', desc: isVN ? 'Source code, Script, dApp...' : 'Source code, Script, dApp...', icon: Code, color: 'from-blue-500/10 to-indigo-500/10 hover:border-blue-500' },
    { id: 'music', label: isVN ? 'Music / Audio' : 'Music / Audio', desc: isVN ? 'Bài hát, Beat, Soundtrack...' : 'Songs, Beats, Soundtracks...', icon: Music, color: 'from-pink-500/10 to-rose-500/10 hover:border-pink-500' },
    { id: 'design', label: isVN ? 'Design' : 'Design', desc: isVN ? 'UI/UX, Graphic, Illustration...' : 'UI/UX, Graphics, Illustrations...', icon: Palette, color: 'from-amber-500/10 to-orange-500/10 hover:border-amber-500' },
    { id: 'video', label: isVN ? '3D / Video' : '3D / Video', desc: isVN ? '3D Model, Animation, Video...' : '3D Models, Animations, Videos...', icon: Video, color: 'from-violet-500/10 to-purple-500/10 hover:border-violet-500' },
    { id: 'document', label: isVN ? 'Document' : 'Document', desc: isVN ? 'Ebook, Template, v.v...' : 'Ebooks, Templates, docs...', icon: FileText, color: 'from-emerald-500/10 to-teal-500/10 hover:border-emerald-500' },
    { id: 'other', label: isVN ? 'Khác' : 'Other', desc: isVN ? 'Loại tài sản khác' : 'Other dynamic assets', icon: HelpCircle, color: 'from-slate-500/10 to-slate-600/10 hover:border-slate-500' }
  ];

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setSelectedFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && tagInput.trim()) {
      if (!tags.includes(tagInput.trim())) {
        setTags([...tags, tagInput.trim()]);
      }
      setTagInput('');
    }
  };

  const removeTag = (tagToRemove: string) => {
    setTags(tags.filter(t => t !== tagToRemove));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title) return;

    // Trigger adding mock asset to our registry if listener exists
    if (onAddAsset) {
      onAddAsset({
        id: 'user-asset-' + Date.now(),
        title: title,
        description: description || (isVN ? 'Asset số chất lượng cao được đăng ký bản quyền blockchain.' : 'High-quality digital asset registered with copyright on blockchain.'),
        category: category || (selectedType === 'code' ? 'Code' : selectedType === 'music' ? 'Music' : selectedType === 'design' ? 'Design' : 'Other'),
        price: parseFloat(price) || 1.25,
        tags: tags,
        type: selectedType,
        author: 'Nguyễn Minh Anh',
        authorAddress: '0x7A3...8F2c',
        likes: 0,
        views: 1,
        isVerified: true,
        isNew: true,
        license: licenseType
      });
    }

    // Direct navigate to marketplace to let user find it!
    onNavigateToMarketplace();
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      
      {/* HEADER STATEMENT (Matching Mockup Left-Top panel) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/60 dark:border-slate-800/60 pb-6">
        <div>
          <h1 className="text-3xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
            {isVN ? 'Upload & Đăng ký Asset' : 'Upload & Register Asset'}
          </h1>
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            {isVN 
              ? 'Upload tài sản số của bản và đăng ký bản quyền trên blockchain' 
              : 'Upload your digital asset and establish secure copyright registration on blockchain'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 px-4 py-2 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 rounded-2xl text-xs font-extrabold border border-blue-100/60 dark:border-blue-900/10">
          <Sparkles className="w-4 h-4 text-blue-500" />
          <span>Freelancer Panel: Nguyễn Minh Anh</span>
        </div>
      </div>

      {/* HORIZONTAL STEPS CHOREOGRAPHY (Exact matches labels) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-white dark:bg-[#121824] p-5 rounded-3xl border border-slate-100 dark:border-slate-800/40 shadow-[0_8px_30px_rgb(0,0,0,0.02)]">
        {[
          { step: 1, label: isVN ? 'Upload & Thông tin' : 'Upload & Information', active: true },
          { step: 2, label: isVN ? 'Quyền sở hữu' : 'Ownership Rights', active: false },
          { step: 3, label: isVN ? 'Thiết lập bán' : 'Pricing & Sales', active: false },
          { step: 4, label: isVN ? 'Xác nhận' : 'Confirmation', active: false }
        ].map((item, idx) => (
          <div key={item.step} className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-full font-extrabold text-xs flex items-center justify-center shrink-0 ${
              item.active 
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20' 
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
            }`}>
              {item.step}
            </div>
            <div className="text-left">
              <p className={`text-xs font-extrabold ${item.active ? 'text-slate-900 dark:text-white' : 'text-slate-400 dark:text-slate-500'}`}>
                {item.label}
              </p>
            </div>
            {idx < 3 && <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-700 hidden md:block ml-auto" />}
          </div>
        ))}
      </div>

      {/* CORE SPLIT SCREEN GRID FORM */}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* COLUMN 1: LOẠI ASSET & FILE UPLOAD (6 cols out of 12) */}
        <div className="lg:col-span-7 space-y-8">
          
          {/* LOẠI ASSET (Matching grid options with specific icons/gradient states) */}
          <div className="bg-white dark:bg-[#121824] p-6 sm:p-8 rounded-3xl border border-slate-100 dark:border-slate-800/40 shadow-sm space-y-6">
            <h2 className="text-base font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
              {isVN ? 'Loại Asset' : 'Asset Type'}
            </h2>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {assetTypes.map((type) => {
                const Icon = type.icon;
                const isSelected = selectedType === type.id;
                return (
                  <button
                    type="button"
                    key={type.id}
                    onClick={() => setSelectedType(type.id)}
                    className={`p-4 rounded-2xl border text-left transition-all relative flex flex-row items-center gap-4 cursor-pointer ${
                      isSelected 
                        ? 'border-blue-600 bg-blue-50/20 dark:bg-blue-950/20 shadow-sm' 
                        : 'border-slate-200/70 dark:border-slate-800/60 bg-transparent hover:bg-slate-50/50 dark:hover:bg-slate-900/30'
                    }`}
                  >
                    <div className={`w-11 h-11 rounded-xl bg-gradient-to-tr ${type.color} flex items-center justify-center shrink-0`}>
                      <Icon className={`w-5 h-5 ${isSelected ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white leading-tight">
                        {type.label}
                      </p>
                      <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 mt-0.5 truncate leading-tight">
                        {type.desc}
                      </p>
                    </div>
                    {isSelected && (
                      <div className="absolute top-3 right-3 w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center text-[8px] font-bold">
                        ✓
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* FILE UPLOAD ZONE (Perfect responsive drag indicator) */}
          <div className="bg-white dark:bg-[#121824] p-6 sm:p-8 rounded-3xl border border-slate-100 dark:border-slate-800/40 shadow-sm space-y-6">
            <h2 className="text-base font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
              {isVN ? 'File Asset' : 'Asset File Upload'}
            </h2>
            
            <div 
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-3xl p-8 text-center transition-all flex flex-col items-center justify-center min-h-[220px] ${
                dragActive 
                  ? 'border-blue-600 bg-blue-50/10' 
                  : selectedFile 
                    ? 'border-emerald-500/60 bg-emerald-50/10' 
                    : 'border-slate-200 dark:border-slate-800/80 hover:border-blue-500'
              }`}
            >
              <input 
                type="file" 
                id="asset-file-picker" 
                className="hidden" 
                onChange={handleFileSelect}
                accept=".zip,.rar,.mp3,.wav,.mp4,.png,.pdf,.json,.sol"
              />
              
              <div className={`w-14 h-14 rounded-full flex items-center justify-center mb-4 ${
                selectedFile ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
              }`}>
                <UploadCloud className="w-7 h-7" />
              </div>

              {selectedFile ? (
                <div className="space-y-2">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {selectedFile.name}
                  </p>
                  <p className="text-[10px] font-bold text-slate-400">
                    {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                  </p>
                  <button 
                    type="button" 
                    onClick={() => setSelectedFile(null)}
                    className="mt-2 text-[10px] font-extrabold text-rose-500 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" /> {isVN ? 'Xóa file' : 'Remove file'}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                    {isVN ? 'Kéo & thả file vào đây hoặc' : 'Drag & drop your files here or'}
                  </p>
                  <label 
                    htmlFor="asset-file-picker"
                    className="inline-flex px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl shadow-md shadow-blue-500/10 cursor-pointer transition-transform active:scale-95"
                  >
                    {isVN ? 'Chọn file' : 'Browse File'}
                  </label>
                  <p className="text-[10px] font-bold text-slate-400 leading-tight">
                    {isVN 
                      ? 'Hỗ trợ: .zip, .rar, .mp3, .wav, .mp4, .png, .pdf, .json, .sol, v.v... (Tối đa 2GB)' 
                      : 'Supports: .zip, .rar, .mp3, .wav, .mp4, .png, .pdf, .json, .sol, etc (Max 2GB)'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* COLUMN 2: ASSET DETAILS META FORM (5 cols out of 12) */}
        <div className="lg:col-span-5 space-y-8">
          <div className="bg-white dark:bg-[#121824] p-6 sm:p-8 rounded-3xl border border-slate-100 dark:border-slate-800/40 shadow-sm space-y-6">
            <h2 className="text-base font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
              {isVN ? 'Thông tin chi tiết' : 'Asset Information'}
            </h2>

            <div className="space-y-5">
              
              {/* ASSET TITLE */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                  {isVN ? 'Tiêu đề Asset *' : 'Asset Title *'}
                </label>
                <input 
                  type="text"
                  required
                  placeholder={isVN ? 'Nhập tiêu đề asset của bạn' : 'Enter your asset title'}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-blue-600 focus:outline-none transition-colors"
                />
              </div>

              {/* ASSET DESCRIPTION */}
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                    {isVN ? 'Mô tả Asset *' : 'Asset Description *'}
                  </label>
                  <span className="text-[10px] font-bold text-slate-400">
                    {description.length}/1000
                  </span>
                </div>
                <textarea 
                  required
                  rows={4}
                  placeholder={isVN ? 'Mô tả chi tiết về asset, tính năng, công dụng...' : 'Detail features, technology stack, licensing benefits...'}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={1000}
                  className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-blue-600 focus:outline-none transition-colors resize-none"
                />
              </div>

              {/* ASSET CATEGORY SELECT */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                  {isVN ? 'Danh mục' : 'Category'}
                </label>
                <select 
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-blue-600 focus:outline-none transition-colors cursor-pointer"
                >
                  <option value="">{isVN ? 'Chọn danh mục' : 'Select category'}</option>
                  <option value="DeFi dApp">DeFi Application</option>
                  <option value="Lo-Fi Chill Beat">Music & Chill Beats</option>
                  <option value="Finance UI Kit">UI/UX Kits & Figma</option>
                  <option value="3D Sci-Fi Models">3D Models</option>
                  <option value="Smart Contracts">Blockchain Solidity Contracts</option>
                  <option value="SaaS Templates">Website & Landing Templates</option>
                </select>
              </div>

              {/* PRICE SETTING FIELD (Adding for robustness to represent the value) */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>{isVN ? 'Mức giá đề xuất (ETH) *' : 'Suggested Pricing (ETH) *'}</span>
                  <span className="text-[10px] font-bold text-slate-400">≈ ${(parseFloat(price || '0') * 1968).toLocaleString()} USD</span>
                </label>
                <input 
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="1.25"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-blue-600 focus:outline-none transition-colors"
                />
              </div>

              {/* LOẠI GIẤY PHÉP SỬ DỤNG (Module M04) */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>{isVN ? 'Loại giấy phép sử dụng (License Type) *' : 'License Type *'}</span>
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-bold">M04 · Core</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { id: 'commercial', nameVN: 'Thương mại (Commercial)', descVN: 'Dùng cho dự án kinh doanh kiếm tiền' },
                    { id: 'personal', nameVN: 'Cá nhân (Personal)', descVN: 'Phi thương mại, học tập, nghiên cứu' },
                    { id: 'exclusive', nameVN: 'Độc quyền (Exclusive NFT)', descVN: 'Chuyển nhượng 100% quyền sở hữu' },
                    { id: 'open-source', nameVN: 'Mã nguồn mở (Open Source)', descVN: 'MIT / Apache 2.0 tự do phát triển' }
                  ].map((lic) => (
                    <button
                      type="button"
                      key={lic.id}
                      onClick={() => setLicenseType(lic.id as typeof licenseType)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        licenseType === lic.id
                          ? 'border-blue-600 bg-blue-50/20 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 font-bold shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      <p className="text-[11px] font-extrabold leading-tight">{lic.nameVN}</p>
                      <p className="text-[9px] text-slate-400 mt-0.5 leading-tight">{lic.descVN}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* ASSET TAGS */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                  {isVN ? 'Tags' : 'Tags'}
                </label>
                <div className="relative">
                  <input 
                    type="text"
                    placeholder={isVN ? 'Thêm tag và nhấn Enter' : 'Add tag and press Enter'}
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={handleAddTag}
                    className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-blue-600 focus:outline-none transition-colors"
                  />
                  <div className="absolute right-3 top-2.5 flex items-center justify-center text-slate-400">
                    <Plus className="w-4 h-4 cursor-pointer hover:text-blue-600" onClick={() => {
                      if (tagInput.trim() && !tags.includes(tagInput.trim())) {
                        setTags([...tags, tagInput.trim()]);
                        setTagInput('');
                      }
                    }} />
                  </div>
                </div>

                {/* Display list of entered tags */}
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {tags.map((tag) => (
                      <span 
                        key={tag} 
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                      >
                        {tag}
                        <X 
                          className="w-2.5 h-2.5 cursor-pointer hover:text-rose-500 text-slate-400" 
                          onClick={() => removeTag(tag)}
                        />
                      </span>
                    ))}
                  </div>
                )}
              </div>

            </div>

            {/* BUTTONS ROW (Matching mockup layout) */}
            <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-100 dark:border-slate-800/40">
              <button
                type="button"
                onClick={onNavigateToMarketplace}
                className="flex-1 py-3 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-extrabold rounded-xl cursor-pointer transition-colors"
              >
                {isVN ? 'Hủy' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={!title}
                className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold rounded-xl cursor-pointer transition-all inline-flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/10"
              >
                <span>{isVN ? 'Tiếp tục' : 'Continue'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

          </div>
        </div>

      </form>

    </div>
  );
}
