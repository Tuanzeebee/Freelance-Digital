"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowLeft, 
  ChevronDown, 
  ShieldCheck, 
  Star, 
  FileText, 
  X, 
  CheckCircle, 
  Upload, 
  Send,
  Lock,
} from 'lucide-react';

interface FreelancerApplyJobViewProps {
  lang: 'VN' | 'EN';
  jobData?: {
    id?: number;
    title: string;
    desc?: string;
    skills?: string[];
    budget: string;
    duration?: string;
    clientName?: string;
    image?: string;
  };
  onBack: () => void;
  onSubmitSuccess: () => void;
  theme: 'light' | 'dark';
}

export default function FreelancerApplyJobView({ lang, jobData, onBack, onSubmitSuccess }: FreelancerApplyJobViewProps) {
  const isVN = lang === 'VN';

  // Fallbacks exactly matching image mockup
  const jobTitle = jobData?.title || (isVN ? "Thiết kế landing page cho ứng dụng AI" : "Design landing page for AI application");
  const clientName = jobData?.clientName || (isVN ? "Trần Quang Huy" : "Harry Tran");
  const budgetMinMax = jobData?.budget || "400 - 600 USDC";
  const durationDays = jobData?.duration || "5 - 7 ngày";
  const skillsList = jobData?.skills || ["UI/UX Design", "Figma", "Landing Page", "Web Design"];
  const jobImage = jobData?.image || "https://picsum.photos/seed/ai-landing-mockup/200/200";

  // Forms
  const [proposedPrice, setProposedPrice] = useState('450');
  const [proposedDays, setProposedDays] = useState('5');
  const [coverLetter, setCoverLetter] = useState(
    isVN 
      ? "Xin chào, tôi rất hứng thú với dự án của bạn. Tôi có kinh nghiệm thiết kế landing page cho các ứng dụng AI và SaaS. Tôi cam kết mang đến thiết kế hiện đại, tối ưu UX và đúng deadline. Rất mong được hợp tác!"
      : "Hello, I am extremely interested in your project. I have extensive experience designing landing pages for AI & SaaS platforms. I promise to deliver a modern, UX-optimized layout strictly on deadline. Looking forward to our collaboration!"
  );
  const [hasFile, setHasFile] = useState(true);
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  const t = {
    VN: {
      title: "Ứng tuyển vào Job",
      desc: "Bước cuối cùng để gửi proposal và chinh phục khách hàng.",
      
      projectInfo: "Thông tin dự án",
      clientLabel: "Client (tác giả)",
      budgetLabel: "Ngân sách",
      timeLabel: "Thời gian",
      skillsLabel: "Kỹ năng yêu cầu",
      
      aboutClient: "Về client",
      projectsPosted: "Dự án đã đăng",
      completionRate: "Tỷ lệ hoàn thành",
      
      yourProposal: "Đề xuất của bạn",
      priceLabel: "Giá bạn đề xuất (USDC)",
      deliveryLabel: "Thời gian hoàn thành",
      deliveryUnit: "ngày",
      letterLabel: "Lời nhắn đến client",
      fileLabel: "File đính kèm (tối đa 5MB)",
      btnCancel: "Hủy",
      btnSubmit: "Gửi proposal",
      
      yourProfile: "Hồ sơ của bạn",
      profileRole: "UI/UX Designer",
      ratingSub: "đánh giá",
      completedPrj: "Đã hoàn thành",
      projectsCount: "dự án",
      profileRate: "Tỷ lệ hoàn thành",
      responseTime: "Thời gian phản hồi",
      skillsTag: "Kỹ năng của bạn",
      btnFullProfile: "Xem hồ sơ đầy đủ",
      
      successTitle: "Đã gửi Proposal thành công!",
      successDesc: "Hệ thống Smart Contract đã sẵn sàng để khóa tiền ký quỹ khi client chấp nhận proposal của bạn.",
      btnReturn: "Quay lại danh sách job"
    },
    EN: {
      title: "Submit a Proposal",
      desc: "Finalize your offer details and pitch directly to the client.",
      
      projectInfo: "Project Details",
      clientLabel: "Client Owner",
      budgetLabel: "Budget Estimate",
      timeLabel: "Duration",
      skillsLabel: "Skills Required",
      
      aboutClient: "Client History",
      projectsPosted: "Projects Posted",
      completionRate: "Completion Rate",
      
      yourProposal: "Your Proposal",
      priceLabel: "Proposed Rate (USDC)",
      deliveryLabel: "Delivery Time",
      deliveryUnit: "days",
      letterLabel: "Cover Letter / Note",
      fileLabel: "Attached File (Max 5MB)",
      btnCancel: "Cancel",
      btnSubmit: "Submit Proposal",
      
      yourProfile: "Your Profile Status",
      profileRole: "UI/UX Designer",
      ratingSub: "reviews",
      completedPrj: "Completed",
      projectsCount: "projects",
      profileRate: "Completion rate",
      responseTime: "Response time",
      skillsTag: "Your Core Skills",
      btnFullProfile: "View Full Profile",
      
      successTitle: "Proposal Submitted!",
      successDesc: "Smart Contract escrow framework is prepared. Client has been notified to lock deposit upon acceptance.",
      btnReturn: "Back to Job Board"
    }
  }[lang];

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuccessModal(true);
  };

  return (
    <div id="freelancer-apply-job-view" className="space-y-6">
      
      {/* HEADER BAR */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/60 dark:border-slate-800/60 pb-5">
        <div className="flex items-center gap-3.5 text-left">
          <button 
            onClick={onBack}
            className="p-2.5 rounded-xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl md:text-2xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
              {t.title}
            </h1>
            <p className="text-xs text-slate-400 font-bold mt-0.5">
              {t.desc}
            </p>
          </div>
        </div>

        {/* Balance Badge */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl shadow-sm">
            <span className="w-5 h-5 rounded-full bg-blue-600/10 text-blue-600 flex items-center justify-center font-bold text-[10px]">F</span>
            <span className="text-xs font-extrabold text-slate-900 dark:text-white">1,250 USDC</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </div>
      </div>

      {/* CORE LAYOUT GRID (3 columns: Project detail, Form input, Profile overview) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Column 1: Project details (span 3) */}
        <div className="lg:col-span-3 space-y-6">
          {/* Project card */}
          <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl p-5 space-y-4 shadow-sm text-left">
            <div className="flex items-center gap-3">
              <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-slate-200/80 dark:border-slate-700/80 shadow-sm bg-slate-100 dark:bg-slate-800">
                <img
                  src={jobImage}
                  alt={jobTitle}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/job-apply-fallback/200/200';
                  }}
                />
              </div>
              <div>
                <h3 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">
                  {t.projectInfo}
                </h3>
                <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400">Escrow Protected</span>
              </div>
            </div>

            <h4 className="text-base font-extrabold text-slate-900 dark:text-white font-heading leading-snug">
              {jobTitle}
            </h4>

            <div className="space-y-3 pt-2 text-xs font-semibold">
              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-400">{t.clientLabel}</span>
                <span className="text-slate-800 dark:text-slate-200 font-extrabold flex items-center gap-1.5">
                  {clientName}
                  <ShieldCheck className="w-4 h-4 text-emerald-500 fill-emerald-500/10" />
                </span>
              </div>

              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-400">{t.budgetLabel}</span>
                <span className="text-slate-800 dark:text-slate-200 font-extrabold">{budgetMinMax}</span>
              </div>

              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-400">{t.timeLabel}</span>
                <span className="text-slate-800 dark:text-slate-200 font-extrabold">{durationDays}</span>
              </div>
            </div>

            {/* Required Skills tags */}
            <div className="space-y-1.5 pt-2">
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                {t.skillsLabel}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {skillsList.map(skill => (
                  <span 
                    key={skill}
                    className="px-2.5 py-1 bg-slate-50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 text-[10px] font-bold rounded-lg border border-slate-100 dark:border-slate-800/40"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Client summary Card */}
          <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl p-5 space-y-4 shadow-sm text-left">
            <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
              {t.aboutClient}
            </h4>
            <div className="space-y-3 text-xs font-bold text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-1">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                <span className="font-extrabold text-slate-900 dark:text-white">4.9</span>
                <span className="text-slate-400">/ 5.0</span>
              </div>
              <div className="flex justify-between">
                <span>{t.projectsPosted}:</span>
                <span className="text-slate-900 dark:text-white font-extrabold">12</span>
              </div>
              <div className="flex justify-between">
                <span>{t.completionRate}:</span>
                <span className="text-slate-900 dark:text-white font-extrabold">98%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Column 2: Proposal Form (span 6) */}
        <div className="lg:col-span-6 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2.5rem] p-6 md:p-8 space-y-6 shadow-sm">
          <div className="border-b border-slate-100 dark:border-slate-800/60 pb-4">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white uppercase tracking-wider text-left">
              {t.yourProposal}
            </h2>
          </div>

          <form onSubmit={handleApply} className="space-y-5 text-left">
            {/* Price Proposal */}
            <div className="space-y-2">
              <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                {t.priceLabel}
              </label>
              <div className="flex items-center gap-3">
                <div className="relative flex-1">
                  <input 
                    type="number"
                    value={proposedPrice}
                    onChange={(e) => setProposedPrice(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-extrabold text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-[#121824]"
                  />
                </div>
                <span className="text-xs font-bold text-slate-400 shrink-0">
                  {lang === 'VN' ? `Ngân sách: ${budgetMinMax}` : `Budget range: ${budgetMinMax}`}
                </span>
              </div>
            </div>

            {/* Duration */}
            <div className="space-y-2">
              <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                {t.deliveryLabel}
              </label>
              <div className="relative">
                <select 
                  value={proposedDays}
                  onChange={(e) => setProposedDays(e.target.value)}
                  className="w-full appearance-none px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-extrabold text-slate-900 dark:text-white outline-none"
                >
                  <option value="3">3 {t.deliveryUnit}</option>
                  <option value="5">5 {t.deliveryUnit}</option>
                  <option value="7">7 {t.deliveryUnit}</option>
                  <option value="10">10 {t.deliveryUnit}</option>
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Message/Cover letter */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                  {t.letterLabel}
                </label>
                <span className="text-[10px] font-bold text-slate-400">{coverLetter.length}/1000</span>
              </div>
              <textarea 
                value={coverLetter}
                onChange={(e) => setCoverLetter(e.target.value)}
                rows={6}
                maxLength={1000}
                className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white leading-relaxed focus:bg-white dark:focus:bg-[#121824] outline-none resize-none"
              />
            </div>

            {/* File Attachment Upload Preview */}
            <div className="space-y-2">
              <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                {t.fileLabel}
              </label>

              <AnimatePresence>
                {hasFile ? (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    className="p-3.5 bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-500 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="text-left">
                        <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200 leading-none">Portfolio_LandingPage.pdf</p>
                        <p className="text-[10px] text-slate-400 font-semibold mt-1">2.4 MB</p>
                      </div>
                    </div>
                    <button 
                      type="button"
                      onClick={() => setHasFile(false)}
                      className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-600 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </motion.div>
                ) : (
                  <button 
                    type="button"
                    onClick={() => setHasFile(true)}
                    className="w-full p-6 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl flex flex-col items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-900/40 cursor-pointer text-slate-400 hover:text-slate-600 transition-all"
                  >
                    <Upload className="w-6 h-6" />
                    <span className="text-xs font-bold">{isVN ? "Tải lên tài liệu hoặc Portfolio" : "Upload documents or portfolio"}</span>
                  </button>
                )}
              </AnimatePresence>
            </div>

            {/* Buttons */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800/60">
              <button 
                type="button"
                onClick={onBack}
                className="px-5 py-3 text-xs font-extrabold text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl cursor-pointer transition-colors"
              >
                {t.btnCancel}
              </button>
              <button 
                type="submit"
                className="px-8 py-3.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-2xl shadow-lg shadow-blue-500/10 cursor-pointer active:scale-95 transition-all flex items-center gap-2"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{t.btnSubmit}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Column 3: Your profile overview (span 3) */}
        <div className="lg:col-span-3 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl p-5 md:p-6 space-y-6 shadow-sm text-left">
          <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800/60 pb-4">
            {/* Procedural Avatar (no photo) */}
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-teal-500 to-emerald-500 text-white font-extrabold text-base flex items-center justify-center border border-white/10 shrink-0">
              MA
            </div>
            <div className="text-left">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-heading leading-tight">
                Nguyễn Minh Anh
              </h3>
              <p className="text-[11px] text-slate-400 font-bold mt-0.5">{t.profileRole}</p>
              <div className="flex items-center gap-1 text-[11px] text-amber-500 mt-1">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                <span className="font-extrabold text-slate-900 dark:text-white">4.9</span>
                <span className="text-slate-400">({t.ratingSub})</span>
              </div>
            </div>
          </div>

          <div className="space-y-4 text-xs font-semibold text-slate-600 dark:text-slate-400">
            <div className="flex justify-between items-center">
              <span>{t.completedPrj}:</span>
              <span className="text-slate-900 dark:text-white font-extrabold">47 {t.projectsCount}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t.profileRate}:</span>
              <span className="text-slate-900 dark:text-white font-extrabold">98%</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t.responseTime}:</span>
              <span className="text-slate-900 dark:text-white font-extrabold">1 giờ</span>
            </div>
          </div>

          {/* Your Skills tag list */}
          <div className="space-y-2 pt-2">
            <h4 className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
              {t.skillsTag}
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {["UI/UX Design", "Figma", "Landing Page", "Web Design", "Prototyping"].map((skill) => (
                <span 
                  key={skill}
                  className="px-2.5 py-1 bg-slate-50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 text-[10px] font-extrabold rounded-lg border border-slate-100 dark:border-slate-800/40"
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>

          <button className="w-full py-3 bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-xs font-extrabold rounded-xl transition-all cursor-pointer">
            {t.btnFullProfile}
          </button>
        </div>
      </div>

      {/* SUCCESS CONFIRMATION MODAL WITH ESCROW AND SMART CONTRACT SETUP DETAIL */}
      <AnimatePresence>
        {showSuccessModal && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 max-w-md w-full rounded-3xl p-6 md:p-8 text-center space-y-5 shadow-2xl relative"
            >
              <div className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-950/30 text-emerald-500 flex items-center justify-center mx-auto scale-110">
                <CheckCircle className="w-9 h-9" />
              </div>

              <div className="space-y-2">
                <h3 className="text-xl font-extrabold font-heading text-slate-900 dark:text-white">
                  {t.successTitle}
                </h3>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t.successDesc}
                </p>
              </div>

              {/* Secure Escrow representation details */}
              <div className="p-4 bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-slate-200/60 dark:border-slate-800 text-left space-y-2.5">
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span className="text-slate-500">Proposal rate:</span>
                  <span className="text-slate-900 dark:text-white">{proposedPrice} USDC</span>
                </div>
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span className="text-slate-500">Milestone timeline:</span>
                  <span className="text-slate-900 dark:text-white">{proposedDays} {t.deliveryUnit}</span>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800 text-[10px] text-slate-400 font-bold">
                  <Lock className="w-3.5 h-3.5 text-blue-500" />
                  <span>On-Chain Escrow Prepared for secure locking.</span>
                </div>
              </div>

              <button 
                onClick={() => {
                  setShowSuccessModal(false);
                  onSubmitSuccess();
                }}
                className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-2xl cursor-pointer shadow-md shadow-blue-500/10 active:scale-95 transition-all"
              >
                {t.btnReturn}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
