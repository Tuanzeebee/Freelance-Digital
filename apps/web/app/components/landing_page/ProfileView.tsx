"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LayoutGrid, 
  FolderGit, 
  Image as ImageIcon, 
  ShoppingBag, 
  Star, 
  Wallet, 
  Bell, 
  Settings, 
  MapPin, 
  Globe, 
  CheckCircle2, 
  Edit2, 
  TrendingUp, 
  ArrowUpRight, 
  Check, 
  Sparkles,
  ChevronRight,
  ShieldCheck,
  Plus
} from 'lucide-react';

interface ProfileViewProps {
  lang: 'VN' | 'EN';
  onBack?: () => void;
  theme: 'light' | 'dark';
}

export default function ProfileView({ lang, onBack, theme }: ProfileViewProps) {
  const [activeSidebar, setActiveSidebar] = useState('overview');
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  
  // Profile editable state
  const [profile, setProfile] = useState({
    name: 'Nguyễn Minh Anh',
    handle: '@minhanh.dev',
    location: lang === 'VN' ? 'Hà Nội, Việt Nam' : 'Hanoi, Vietnam',
    bio: lang === 'VN' 
      ? 'UI/UX Designer & Frontend Developer với hơn 3 năm kinh nghiệm. Đam mê tạo ra trải nghiệm số tinh tế và hiệu quả.' 
      : 'UI/UX Designer & Frontend Developer with over 3 years of experience. Passionate about creating elegant and efficient digital experiences.'
  });

  const [editForm, setEditForm] = useState({ ...profile });

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setProfile({ ...editForm });
    setIsEditModalOpen(false);
  };

  // Translations
  const t = {
    VN: {
      overview: "Tổng quan",
      myProjects: "Dự án của tôi",
      nftAssets: "Tài sản NFT",
      orders: "Đơn hàng",
      reviews: "Đánh giá",
      walletPayment: "Ví & Thanh toán",
      notifications: "Thông báo",
      settings: "Cài đặt",
      editProfile: "Chỉnh sửa hồ sơ",
      saveChanges: "Lưu thay đổi",
      cancel: "Hủy",
      rating: "Đánh giá",
      completedProjects: "Dự án hoàn thành",
      earned: "Đã kiếm được",
      nftsOwned: "NFT sở hữu",
      featuredSkills: "Kỹ năng nổi bật",
      portfolioOnChain: "Portfolio on-chain",
      reputationScore: "Điểm uy tín",
      recentActivities: "Hoạt động gần đây",
      completedProjectItem: "Hoàn thành dự án \"Landing Page Design\"",
      mintNftItem: "Mint NFT cho tài sản",
      receivedReviewItem: "Nhận đánh giá 5 sao từ client",
      ago2Days: "2 ngày trước",
      ago5Days: "5 ngày trước",
      ago1Week: "1 tuần trước",
      viewDetails: "Xem chi tiết →",
      freelancerTitle: "Freelancer",
      editBio: "Giới thiệu bản thân",
      editLocation: "Địa điểm",
      editHandle: "Handle/Biệt danh",
      editName: "Họ và tên"
    },
    EN: {
      overview: "Overview",
      myProjects: "My Projects",
      nftAssets: "NFT Assets",
      orders: "Orders",
      reviews: "Reviews",
      walletPayment: "Wallet & Payments",
      notifications: "Notifications",
      settings: "Settings",
      editProfile: "Edit Profile",
      saveChanges: "Save Changes",
      cancel: "Cancel",
      rating: "Rating",
      completedProjects: "Completed Projects",
      earned: "Earned",
      nftsOwned: "NFTs Owned",
      featuredSkills: "Featured Skills",
      portfolioOnChain: "On-chain Portfolio",
      reputationScore: "Reputation Score",
      recentActivities: "Recent Activity",
      completedProjectItem: "Completed project \"Landing Page Design\"",
      mintNftItem: "Minted NFT for digital asset",
      receivedReviewItem: "Received 5-star review from client",
      ago2Days: "2 days ago",
      ago5Days: "5 days ago",
      ago1Week: "1 week ago",
      viewDetails: "View details →",
      freelancerTitle: "Freelancer",
      editBio: "Short Bio",
      editLocation: "Location",
      editHandle: "Handle/Nickname",
      editName: "Full Name"
    }
  }[lang];

  // Sidebar items
  const sidebarItems = [
    { id: 'overview', label: t.overview, icon: LayoutGrid },
    { id: 'projects', label: t.myProjects, icon: FolderGit },
    { id: 'nft', label: t.nftAssets, icon: ImageIcon },
    { id: 'orders', label: t.orders, icon: ShoppingBag },
    { id: 'reviews', label: t.reviews, icon: Star },
    { id: 'wallet', label: t.walletPayment, icon: Wallet },
    { id: 'notifications', label: t.notifications, icon: Bell, badge: 2 },
    { id: 'settings', label: t.settings, icon: Settings }
  ];

  // Stats cards data
  const stats = [
    { label: t.rating, value: "4.9 ★", desc: lang === 'VN' ? "Đánh giá" : "Rating", color: "from-amber-500/10 to-amber-600/5 text-amber-500" },
    { label: t.completedProjects, value: "27", desc: lang === 'VN' ? "Dự án hoàn thành" : "Completed Projects", color: "from-blue-500/10 to-blue-600/5 text-blue-500" },
    { label: t.earned, value: "AVAX 2.45", desc: lang === 'VN' ? "Đã kiếm được" : "Earned", color: "from-purple-500/10 to-purple-600/5 text-purple-500" },
    { label: t.nftsOwned, value: "12", desc: lang === 'VN' ? "NFT sở hữu" : "NFTs Owned", color: "from-emerald-500/10 to-emerald-600/5 text-emerald-500" }
  ];

  // Skill tags
  const skills = [
    "UI/UX Design", "Figma", "Web Design", "React", "Next.js", "TypeScript"
  ];

  return (
    <div className="w-full min-h-[90dvh] bg-bg-primary text-text-primary flex flex-col font-sans transition-colors duration-300">
      <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 md:px-8 py-6 flex-1 flex flex-col gap-8">
        
        {/* Right Content Column - matches mock style perfectly */}
        <div className="flex-1 flex flex-col gap-6 select-none">
          
          {/* Main profile identity card */}
          <section className="bg-bg-card border border-border-primary rounded-[2.5rem] p-6 sm:p-8 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.02)] relative overflow-hidden flex flex-col sm:flex-row items-center sm:items-start justify-between gap-6">
            <div className="absolute -top-12 -right-12 w-32 h-32 bg-brand-cobalt/4 rounded-full blur-2xl pointer-events-none" />
            
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-left">
              {/* Profile Avatar with status circle */}
              <div className="relative">
                <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border-4 border-bg-secondary overflow-hidden shadow-md flex items-center justify-center bg-brand-cobalt/5">
                  <img 
                    src="https://api.dicebear.com/7.x/adventurer/svg?seed=minhanh&backgroundColor=b6e3f4" 
                    alt="Nguyen Minh Anh Avatar"
                    className="w-full h-full object-cover scale-105"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="absolute bottom-1 right-2 w-5 h-5 bg-emerald-500 border-2 border-bg-card rounded-full shadow-sm animate-pulse" title="Active On-chain" />
              </div>

              {/* Identity texts */}
              <div className="flex flex-col gap-2">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <h1 className="text-2xl sm:text-3xl font-black text-text-primary tracking-tight font-heading flex items-center justify-center sm:justify-start gap-1.5">
                    {profile.name}
                    <CheckCircle2 className="w-5.5 h-5.5 text-blue-500 fill-blue-500/10 shrink-0" />
                  </h1>
                </div>

                {/* Subtitle location / handle row */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 text-xs text-text-muted font-semibold mt-1">
                  <span className="flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-text-muted/70" />
                    {profile.handle}
                  </span>
                  <span className="w-1 h-1 rounded-full bg-text-muted/45 hidden sm:inline-block" />
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-text-muted/70" />
                    {profile.location}
                  </span>
                </div>

                <p className="text-sm text-text-muted mt-3 leading-relaxed max-w-[55ch] font-medium">
                  {profile.bio}
                </p>
              </div>
            </div>

            {/* Edit Button */}
            <button
              onClick={() => {
                setEditForm({ ...profile });
                setIsEditModalOpen(true);
              }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-bg-card border border-border-primary hover:border-brand-cobalt/30 text-text-primary font-bold text-xs shadow-sm cursor-pointer transition-all active:scale-95 shrink-0 self-center sm:self-start"
            >
              <Edit2 className="w-3.5 h-3.5 text-text-muted" />
              <span>{t.editProfile}</span>
            </button>
          </section>

          {/* Stats Cards Grid - 4.9, 27, 2.45, 12 */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {stats.map((stat, i) => (
              <div 
                key={i}
                className="bg-bg-card border border-border-primary rounded-3xl p-5 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex flex-col justify-between group hover:border-brand-cobalt/20 transition-all duration-200"
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-text-muted">
                    {stat.desc}
                  </span>
                  <div className={`w-2.5 h-2.5 rounded-full bg-gradient-to-br ${stat.color}`} />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-text-primary tracking-tight font-heading">
                  {stat.value}
                </div>
              </div>
            ))}
          </section>

          {/* Featured Skills Grid */}
          <section className="bg-bg-card border border-border-primary rounded-3xl p-6 shadow-[0_12px_24px_rgba(0,0,0,0.01)]">
            <h2 className="text-sm font-black text-text-primary uppercase tracking-wider mb-4 flex items-center gap-2">
              <Sparkles className="w-4.5 h-4.5 text-brand-cobalt" />
              <span>{t.featuredSkills}</span>
            </h2>
            <div className="flex flex-wrap gap-2.5">
              {skills.map((skill, i) => (
                <span 
                  key={i}
                  className="px-4 py-2 rounded-xl bg-bg-secondary border border-border-primary text-text-primary text-xs font-bold transition-all duration-200 hover:border-brand-cobalt/30 select-none cursor-default"
                >
                  {skill}
                </span>
              ))}
            </div>
          </section>

          {/* Bottom Dual Column Layout (Portfolio & Recent Activities) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Portfolio on-chain card with sparkline chart */}
            <div className="bg-bg-card border border-border-primary rounded-3xl p-6 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-black text-text-primary uppercase tracking-wider">
                    {t.portfolioOnChain}
                  </h3>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    AVAX ESCROW SECURED
                  </span>
                </div>

                <div className="my-4">
                  <div className="text-xs font-bold text-text-muted mb-1">{t.reputationScore}</div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-4xl font-black text-brand-cobalt tracking-tighter">87</span>
                    <span className="text-base font-bold text-text-muted">/100</span>
                  </div>
                </div>

                {/* SVG Sparkline chart mirroring the mockup style */}
                <div className="w-full h-24 mt-4 relative overflow-hidden rounded-2xl bg-bg-secondary/40 border border-border-primary/50 flex items-end px-1.5">
                  <svg className="w-full h-20" viewBox="0 0 100 40" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0052FF" stopOpacity="0.25" />
                        <stop offset="100%" stopColor="#0052FF" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>
                    {/* Grid lines */}
                    <line x1="0" y1="10" x2="100" y2="10" stroke="rgba(0,82,255,0.04)" strokeWidth="0.5" />
                    <line x1="0" y1="20" x2="100" y2="20" stroke="rgba(0,82,255,0.04)" strokeWidth="0.5" />
                    <line x1="0" y1="30" x2="100" y2="30" stroke="rgba(0,82,255,0.04)" strokeWidth="0.5" />
                    
                    {/* Area path */}
                    <path 
                      d="M 0 35 Q 15 32 30 20 T 60 15 T 85 10 T 100 8 L 100 40 L 0 40 Z" 
                      fill="url(#chartGrad)" 
                    />
                    {/* Sparkline curve */}
                    <path 
                      d="M 0 35 Q 15 32 30 20 T 60 15 T 85 10 T 100 8" 
                      fill="none" 
                      stroke="#0052FF" 
                      strokeWidth="2" 
                      strokeLinecap="round"
                    />
                    {/* Interactive dot */}
                    <circle cx="100" cy="8" r="3.5" fill="#0052FF" stroke="#FFFFFF" strokeWidth="1.5" />
                  </svg>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-border-primary/40 flex justify-between items-center">
                <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  Verified Ledger Audit
                </span>
                <button className="text-xs font-bold text-brand-cobalt hover:underline cursor-pointer flex items-center gap-1">
                  <span>{t.viewDetails}</span>
                </button>
              </div>
            </div>

            {/* Recent Activity card */}
            <div className="bg-bg-card border border-border-primary rounded-3xl p-6 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex flex-col justify-between">
              <div>
                <h3 className="text-sm font-black text-text-primary uppercase tracking-wider mb-5">
                  {t.recentActivities}
                </h3>

                <div className="flex flex-col gap-4">
                  {/* Activity Item 1 */}
                  <div className="flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0 border border-emerald-500/15">
                      <Check className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-text-primary leading-snug truncate">
                        {t.completedProjectItem}
                      </p>
                      <span className="text-[10.5px] font-medium text-text-muted mt-0.5 block">
                        {t.ago2Days}
                      </span>
                    </div>
                  </div>

                  {/* Activity Item 2 */}
                  <div className="flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-xl bg-purple-500/10 flex items-center justify-center shrink-0 border border-purple-500/15">
                      <ImageIcon className="w-4.5 h-4.5 text-purple-600 dark:text-purple-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-text-primary leading-snug truncate">
                        {t.mintNftItem}
                      </p>
                      <span className="text-[10.5px] font-medium text-text-muted mt-0.5 block">
                        {t.ago5Days}
                      </span>
                    </div>
                  </div>

                  {/* Activity Item 3 */}
                  <div className="flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0 border border-amber-500/15">
                      <Star className="w-4.5 h-4.5 text-amber-600 dark:text-amber-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-text-primary leading-snug truncate">
                        {t.receivedReviewItem}
                      </p>
                      <span className="text-[10.5px] font-medium text-text-muted mt-0.5 block">
                        {t.ago1Week}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-border-primary/40 flex justify-end">
                <button className="text-xs font-bold text-brand-cobalt hover:underline cursor-pointer flex items-center gap-1">
                  <span>{t.viewDetails}</span>
                </button>
              </div>
            </div>

          </div>

        </div>

      </div>

      {/* Edit Profile Dialog Modal */}
      <AnimatePresence>
        {isEditModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Overlay */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-[#0A2540]/50 backdrop-blur-sm"
              onClick={() => setIsEditModalOpen(false)}
            />

            {/* Modal Body */}
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-bg-card border border-border-primary rounded-3xl p-6 w-full max-w-md relative z-10 shadow-2xl select-none"
            >
              <h3 className="text-lg font-black text-text-primary mb-4 font-heading">
                {t.editProfile}
              </h3>

              <form onSubmit={handleEditSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-text-muted mb-1">{t.editName}</label>
                  <input 
                    type="text" 
                    value={editForm.name} 
                    onChange={e => setEditForm({...editForm, name: e.target.value})}
                    className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-text-muted mb-1">{t.editHandle}</label>
                  <input 
                    type="text" 
                    value={editForm.handle} 
                    onChange={e => setEditForm({...editForm, handle: e.target.value})}
                    className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-text-muted mb-1">{t.editLocation}</label>
                  <input 
                    type="text" 
                    value={editForm.location} 
                    onChange={e => setEditForm({...editForm, location: e.target.value})}
                    className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-text-muted mb-1">{t.editBio}</label>
                  <textarea 
                    value={editForm.bio} 
                    onChange={e => setEditForm({...editForm, bio: e.target.value})}
                    className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50 h-24 resize-none"
                    required
                  />
                </div>

                <div className="flex gap-3 justify-end pt-2">
                  <button 
                    type="button" 
                    onClick={() => setIsEditModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-bg-secondary text-xs font-bold text-text-primary hover:bg-border-primary/20 cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button 
                    type="submit" 
                    className="px-4 py-2.5 rounded-xl bg-brand-cobalt text-xs font-bold text-white hover:bg-brand-cobalt/90 cursor-pointer shadow-md shadow-brand-cobalt/10"
                  >
                    {t.saveChanges}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
