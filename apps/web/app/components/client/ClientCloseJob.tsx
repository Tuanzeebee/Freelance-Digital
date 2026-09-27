"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowLeft,  
  AlertTriangle, 
  HelpCircle, 
  Briefcase, 
  CheckCircle2,
} from 'lucide-react';

interface ClientCloseJobProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  selectedJob?: {
    id: string;
    title: string;
    category: string;
    postedDate: string;
    deadline: string;
    budget: string;
    applicants: number;
  };
  onBack: () => void;
  onConfirmSuccess: (actionType: 'close' | 'delete', reason: string) => void;
}

export default function ClientCloseJob({ 
  lang, 
  selectedJob = {
    id: '1',
    title: "Thiết kế Landing Page SaaS",
    category: "Web Design / UI/UX",
    postedDate: "20/05/2025",
    deadline: "01/06/2025",
    budget: "2,500 USDC",
    applicants: 3
  }, 
  onBack, 
  onConfirmSuccess 
}: ClientCloseJobProps) {
  const isVN = lang === 'VN';
  const [actionType, setActionType] = useState<'close' | 'delete'>('close');
  const [reason, setReason] = useState('Đã tìm được ứng viên phù hợp ngoài nền tảng');
  const [showConfirmSuccess, setShowConfirmSuccess] = useState(false);

  const reasons = isVN ? [
    "Chọn lý do...",
    "Đã tìm được ứng viên phù hợp ngoài nền tảng",
    "Đã tuyển đủ freelancer trên Prova",
    "Thay đổi kế hoạch kinh doanh / Huỷ dự án",
    "Muốn điều chỉnh lại yêu cầu công việc để đăng lại",
    "Khác"
  ] : [
    "Select a reason...",
    "Found matching candidate outside the platform",
    "Already hired enough freelancers on Prova",
    "Changed business plans / Cancelled project",
    "Need to adjust job specifications and re-post",
    "Other"
  ];

  const handleSubmit = () => {
    setShowConfirmSuccess(true);
    setTimeout(() => {
      setShowConfirmSuccess(false);
      onConfirmSuccess(actionType, reason);
    }, 2000);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      
      {/* Toast Notification for Success actions */}
      <AnimatePresence>
        {showConfirmSuccess && (
          <motion.div 
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-6 right-6 z-[110] bg-emerald-600 text-white px-5 py-3.5 rounded-2xl shadow-xl flex items-center gap-3 border border-emerald-500/30 text-xs font-extrabold"
          >
            <CheckCircle2 className="w-5 h-5" />
            <span>
              {isVN 
                ? `Đã thực hiện ${actionType === 'close' ? 'đóng' : 'xóa'} công việc thành công!` 
                : `Successfully ${actionType === 'close' ? 'closed' : 'deleted'} the job posting!`
              }
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Page upper layout header exactly like Mockup */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-200/50 dark:border-slate-800/50">
        <button 
          onClick={onBack}
          className="flex items-center gap-2 text-xs font-extrabold text-slate-600 dark:text-slate-300 hover:text-red-500"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isVN ? "Đóng / Xóa Job (Client)" : "Close / Delete Job Listing"}</span>
        </button>

        <HelpCircle className="w-5 h-5 text-slate-400" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Left Column: Job Details */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-sm flex flex-col justify-between">
          <div className="space-y-5">
            <div className="flex items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/60">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-rose-500 to-red-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Briefcase className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white font-heading">{selectedJob.title}</h2>
                <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 mt-0.5">{selectedJob.category}</p>
              </div>
            </div>

            {/* Status tag */}
            <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-900/30 px-4 py-3 rounded-xl border border-slate-100 dark:border-slate-800/40">
              <span className="text-xs font-bold text-slate-500">{isVN ? "Trạng thái tuyển dụng" : "Recruitment Status"}</span>
              <span className="px-2.5 py-0.5 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-500 text-[10px] font-extrabold rounded-md">
                {isVN ? "Đang tuyển" : "Active Recruiting"}
              </span>
            </div>

            {/* Basic Info list */}
            <div className="grid grid-cols-3 gap-3 text-xs py-1">
              <div className="space-y-1">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">{isVN ? "ĐĂNG NGÀY" : "POSTED ON"}</span>
                <span className="font-extrabold text-slate-800 dark:text-slate-200">{selectedJob.postedDate}</span>
              </div>
              <div className="space-y-1">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">{isVN ? "HẠN NỘP" : "DEADLINE"}</span>
                <span className="font-extrabold text-slate-800 dark:text-slate-200">{selectedJob.deadline}</span>
              </div>
              <div className="space-y-1">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">{isVN ? "NGÂN SÁCH" : "BUDGET"}</span>
                <span className="font-extrabold text-slate-850 dark:text-slate-100">{selectedJob.budget}</span>
              </div>
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800/60 my-2" />

            {/* Stats section exactly matching mockup 4 */}
            <div className="grid grid-cols-3 gap-4 text-center">
              <div className="bg-slate-50 dark:bg-slate-900/20 p-3.5 rounded-xl border border-slate-100 dark:border-slate-800/40">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white block">3</span>
                <span className="text-[10px] text-slate-400 font-bold block mt-0.5">{isVN ? "Ứng tuyển" : "Applicants"}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/20 p-3.5 rounded-xl border border-slate-100 dark:border-slate-800/40">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white block">45</span>
                <span className="text-[10px] text-slate-400 font-bold block mt-0.5">{isVN ? "Đã xem" : "Views"}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/20 p-3.5 rounded-xl border border-slate-100 dark:border-slate-800/40">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white block">12</span>
                <span className="text-[10px] text-slate-400 font-bold block mt-0.5">{isVN ? "Đã lưu" : "Saves"}</span>
              </div>
            </div>
          </div>

          <button 
            type="button"
            className="w-full py-3 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-xs font-extrabold text-[#0052FF] transition-all"
          >
            {isVN ? "Xem chi tiết Job" : "View Job Details"}
          </button>
        </div>

        {/* Right Column: Close Delete Options Form exactly matching mockup 4 */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-sm">
          <h3 className="text-base font-extrabold text-slate-950 dark:text-white font-heading">
            {isVN ? "Đóng hoặc Xóa Job" : "Close or Delete Job Listing"}
          </h3>

          {/* Yellow Warning alert block */}
          <div className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4 flex gap-3">
            <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs text-red-600 dark:text-red-400 font-bold">
                {isVN ? "Bạn có chắc chắn muốn đóng hoặc xóa job này?" : "Are you sure you want to close or delete this job?"}
              </p>
              <p className="text-[11px] text-red-500/80 dark:text-red-400/70 font-semibold mt-0.5">
                {isVN ? "Hành động này không thể hoàn tác." : "This security action cannot be undone."}
              </p>
            </div>
          </div>

          {/* Radio Options List */}
          <div className="space-y-3 pt-2">
            
            {/* Close Option */}
            <label 
              onClick={() => setActionType('close')}
              className={`flex items-start gap-3.5 p-4 rounded-xl border transition-all cursor-pointer select-none ${
                actionType === 'close' 
                  ? 'bg-blue-50/50 dark:bg-blue-950/20 border-blue-500/40' 
                  : 'bg-transparent border-slate-200 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-900/20'
              }`}
            >
              <input 
                type="radio" 
                name="action" 
                checked={actionType === 'close'}
                onChange={() => setActionType('close')}
                className="w-4 h-4 text-blue-600 focus:ring-blue-500 mt-0.5"
              />
              <div>
                <span className="text-xs font-extrabold text-slate-900 dark:text-white block">{isVN ? "Đóng Job" : "Close Job Listing"}</span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-semibold leading-relaxed block mt-1">
                  {isVN 
                    ? "Job sẽ được chuyển sang mục 'Đã đóng'. Freelancer sẽ không thể ứng tuyển nữa." 
                    : "The job listing will be moved to the 'Closed' tab. Freelancers can no longer submit any application proposals."
                  }
                </span>
              </div>
            </label>

            {/* Delete Option */}
            <label 
              onClick={() => setActionType('delete')}
              className={`flex items-start gap-3.5 p-4 rounded-xl border transition-all cursor-pointer select-none ${
                actionType === 'delete' 
                  ? 'bg-red-50/30 dark:bg-red-950/20 border-red-500/40' 
                  : 'bg-transparent border-slate-200 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-900/20'
              }`}
            >
              <input 
                type="radio" 
                name="action" 
                checked={actionType === 'delete'}
                onChange={() => setActionType('delete')}
                className="w-4 h-4 text-red-600 focus:ring-red-500 mt-0.5"
              />
              <div>
                <span className="text-xs font-extrabold text-slate-900 dark:text-white block">{isVN ? "Xóa Job" : "Delete Job Listing"}</span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-semibold leading-relaxed block mt-1">
                  {isVN 
                    ? "Job sẽ bị xóa vĩnh viễn khỏi hệ thống." 
                    : "Permanently purge the job listing data from our databases."
                  }
                </span>
              </div>
            </label>

          </div>

          {/* Reason Selection Dropdown */}
          <div className="space-y-2">
            <label className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">
              {isVN ? "Lý do (tùy chọn)" : "Reason for action (Optional)"}
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-4 py-3 text-xs font-bold rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-slate-850 dark:text-white outline-none focus:border-red-500"
            >
              {reasons.map((r, i) => (
                <option key={i} value={r} disabled={i === 0}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          {/* Form Actions */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onBack}
              className="flex-1 py-3 text-xs font-extrabold text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-800 transition-all text-center"
            >
              {isVN ? "Hủy" : "Cancel"}
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="flex-1 py-3 text-xs font-extrabold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-all shadow-md shadow-red-600/10 hover:shadow-red-600/20 active:scale-98 text-center"
            >
              {isVN ? "Xác nhận" : "Confirm Action"}
            </button>
          </div>

        </div>

      </div>

    </div>
  );
}
