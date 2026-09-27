"use client";

import React, { useState } from 'react';
import { 
  ArrowLeft, 
  ShieldCheck, 
} from 'lucide-react';

interface ProjectDetailsViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  onBackToWallet?: () => void;
}

type ProjectTab = 'summary' | 'requirements' | 'progress' | 'payment' | 'chat' | 'files';

export default function ProjectDetailsView({ lang = 'VN', onBackToWallet }: ProjectDetailsViewProps) {
  const [projectActiveTab, setProjectActiveTab] = useState<ProjectTab>('summary');

  const t = {
    VN: {
      back: "Quay lại",
      title: "Thiết kế Website Landing Page",
      statusInProgress: "Đang thực hiện",
      client: "Client",
      budget: "Ngân sách",
      deadline: "Hạn chót",
      id: "ID dự án",
      tabSummary: "Tổng quan",
      tabReqs: "Yêu cầu",
      tabProgress: "Tiến độ",
      tabPayment: "Thanh toán",
      tabChat: "Tin nhắn",
      tabFiles: "Tệp tin",
      descTitle: "Mô tả dự án",
      descContent: "Thiết kế website landing page cho sản phẩm SaaS quản lý công việc. Yêu cầu giao diện hiện đại, tối ưu UX/UI và responsive trên mọi thiết bị.",
      progressTitle: "Tiến độ dự án",
      paymentInfo: "Thông tin thanh toán",
      totalBudget: "Tổng ngân sách",
      escrowAmt: "Đã ký quỹ",
      releasedAmt: "Đã giải ngân",
      remainingAmt: "Còn lại",
      escrowBoxTitle: "Escrow thông minh",
      escrowBoxDesc: "600 USDC đã được client ký quỹ. Tiền sẽ được giải ngân khi bạn và client xác nhận hoàn thành dự án."
    },
    EN: {
      back: "Back",
      title: "Landing Page Website Design",
      statusInProgress: "In Progress",
      client: "Client",
      budget: "Budget",
      deadline: "Deadline",
      id: "Project ID",
      tabSummary: "Overview",
      tabReqs: "Requirements",
      tabProgress: "Progress",
      tabPayment: "Payment",
      tabChat: "Messages",
      tabFiles: "Files",
      descTitle: "Project Description",
      descContent: "Design a website landing page for a task management SaaS product. Modern UI/UX layout optimized for smooth experience and mobile responsive on all devices.",
      progressTitle: "Project Progress",
      paymentInfo: "Payment Summary",
      totalBudget: "Total Budget",
      escrowAmt: "Deposited Escrow",
      releasedAmt: "Released",
      remainingAmt: "Remaining",
      escrowBoxTitle: "Smart Escrow",
      escrowBoxDesc: "600 USDC has been safely locked in smart escrow by client. Funds will be released upon mutual completion."
    }
  }[lang];

  return (
    <div className="space-y-6">
      {/* Back link if action given */}
      {onBackToWallet && (
        <button 
          onClick={onBackToWallet}
          className="flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer self-start"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.back}</span>
        </button>
      )}

      {/* Main info block identical to mockup top left header */}
      <div className="p-6 rounded-3xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="text-left space-y-3 flex-1">
          <div className="flex items-center gap-3.5 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-extrabold font-sans text-slate-900 dark:text-white tracking-tight leading-snug">
              {t.title}
            </h2>
            <span className="px-3 py-1 rounded-full text-[10px] font-extrabold bg-emerald-500/10 border border-emerald-500/15 text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">
              {t.statusInProgress}
            </span>
          </div>

          {/* Quick summary cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2">
            <div className="flex items-center gap-2.5">
              <img 
                src="https://picsum.photos/seed/huy/80/80" 
                alt="Client avatar" 
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 object-cover"
              />
              <div className="text-left">
                <p className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-wider">{t.client}</p>
                <p className="text-xs font-extrabold text-slate-800 dark:text-white font-sans flex items-center gap-1">
                  Trần Quang Huy
                  <span className="text-[#0052FF]">✓</span>
                </p>
              </div>
            </div>

            <div className="text-left">
              <p className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-wider">{t.budget}</p>
              <p className="text-xs font-extrabold text-slate-800 dark:text-white">600 USDC</p>
            </div>

            <div className="text-left">
              <p className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-wider">{t.deadline}</p>
              <p className="text-xs font-extrabold text-slate-800 dark:text-white">20/05/2025</p>
            </div>

            <div className="text-left">
              <p className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-wider">{t.id}</p>
              <p className="text-xs font-mono font-bold text-slate-800 dark:text-white">#PROVA-2025-0487</p>
            </div>
          </div>
        </div>
      </div>

      {/* Tab Menu identical to mockup */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-6 overflow-x-auto scrollbar-none">
        {([
          { id: 'summary', label: t.tabSummary },
          { id: 'requirements', label: t.tabReqs },
          { id: 'progress', label: t.tabProgress },
          { id: 'payment', label: t.tabPayment },
          { id: 'chat', label: t.tabChat },
          { id: 'files', label: t.tabFiles }
        ] as const).map((tab) => {
          const isActive = projectActiveTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setProjectActiveTab(tab.id)}
              className={`text-xs font-extrabold tracking-wide whitespace-nowrap pb-3 cursor-pointer transition-all relative ${
                isActive ? 'text-[#0052FF] border-b-2 border-[#0052FF]' : 'text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab content wrapper split layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main detailed content area */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* Project description card */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 shadow-sm text-left space-y-4">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800 dark:text-white">
              {t.descTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed font-bold">
              {t.descContent}
            </p>

            {/* Tags identical to mockup */}
            <div className="flex flex-wrap gap-2 pt-2">
              {["UI/UX Design", "Figma", "Responsive", "Landing Page"].map((tag, i) => (
                <span 
                  key={i}
                  className="px-3 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>

          {/* Progress bar box matching layout precisely */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 shadow-sm text-left space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800 dark:text-white">
                {t.progressTitle}
              </h3>
              <span className="text-sm font-bold text-[#0052FF] font-mono">65%</span>
            </div>
            
            {/* Bar container */}
            <div className="w-full h-3.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-[#0052FF] rounded-full w-[65%] transition-all duration-500" />
            </div>
          </div>
        </div>

        {/* Right payment block matching layout precisely */}
        <div className="space-y-6">
          
          {/* Payment information */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 shadow-sm text-left space-y-4">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800 dark:text-white">
              {t.paymentInfo}
            </h3>
            
            <div className="space-y-3 text-xs font-bold">
              <div className="flex justify-between items-center pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-400 dark:text-slate-500">{t.totalBudget}</span>
                <span className="text-slate-800 dark:text-slate-200 font-extrabold">600 USDC</span>
              </div>
              <div className="flex justify-between items-center pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-400 dark:text-slate-500">{t.escrowAmt}</span>
                <span className="text-emerald-500 font-extrabold">600 USDC</span>
              </div>
              <div className="flex justify-between items-center pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-400 dark:text-slate-500">{t.releasedAmt}</span>
                <span className="text-slate-800 dark:text-slate-200 font-extrabold">0 USDC</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400 dark:text-slate-500">{t.remainingAmt}</span>
                <span className="text-[#0052FF] font-extrabold">600 USDC</span>
              </div>
            </div>
          </div>

          {/* Smart Escrow Status identical to mockup */}
          <div className="p-5 rounded-3xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 shadow-sm text-left flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-4.5 h-4.5" />
            </div>
            <div className="space-y-1">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                {t.escrowBoxTitle}
              </h4>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 leading-relaxed">
                <strong className="text-emerald-600 dark:text-emerald-400 font-extrabold">600 USDC</strong> {t.escrowBoxDesc.replace("600 USDC", "").trim()}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
