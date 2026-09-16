"use client";

import React from 'react';
import { 
  ArrowLeft, 
  Sparkles, 
  Briefcase, 
  CheckCircle2, 
  HelpCircle,
} from 'lucide-react';

interface ClientAISuggestProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  jobTitle?: string;
  onBack: () => void;
  onNext: () => void;
}

export default function ClientAISuggest({ 
  lang, 
  jobTitle = "Thiết kế Landing Page SaaS", 
  onBack, 
  onNext 
}: ClientAISuggestProps) {
  const isVN = lang === 'VN';

  return (
    <div className="space-y-6">
      
      {/* Upper Navigation Indicator exactly like Top-Right Mockup */}
      <div className="flex items-center justify-between">
        <button 
          onClick={onBack}
          className="flex items-center gap-2 text-xs font-extrabold text-slate-600 dark:text-slate-300 hover:text-[#0052FF]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isVN ? "AI Suggest giá cho Job (Client)" : "AI Job Pricing Suggester"}</span>
        </button>

        <HelpCircle className="w-5 h-5 text-slate-400 cursor-pointer hover:text-slate-600" />
      </div>

      {/* Crypto-Branded Progress Stepper exactly like Mockup */}
      <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl p-5 shadow-sm max-w-3xl mx-auto">
        <div className="flex items-center justify-between relative">
          
          {/* Connector Line */}
          <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-0.5 bg-slate-100 dark:bg-slate-800 z-0">
            <div className="h-full bg-[#0052FF] transition-all duration-300" style={{ width: '50%' }} />
          </div>

          {/* Step 1 */}
          <div className="flex flex-col items-center z-10">
            <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-[#0052FF] text-[#0052FF] flex items-center justify-center text-xs font-bold">
              ✓
            </div>
            <span className="text-[10px] font-bold text-slate-500 mt-1">{isVN ? "Thông tin Job" : "Job Information"}</span>
          </div>

          {/* Step 2 */}
          <div className="flex flex-col items-center z-10">
            <div className="w-8 h-8 rounded-full bg-[#0052FF] text-white flex items-center justify-center text-xs font-extrabold ring-4 ring-blue-50 dark:ring-blue-950/50">
              2
            </div>
            <span className="text-[10px] font-extrabold text-[#0052FF] dark:text-blue-400 mt-1">{isVN ? "AI Suggest giá" : "AI Price Suggest"}</span>
          </div>

          {/* Step 3 */}
          <div className="flex flex-col items-center z-10">
            <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center text-xs font-bold">
              3
            </div>
            <span className="text-[10px] font-bold text-slate-400 mt-1">{isVN ? "Xác nhận & Đăng" : "Confirm & Publish"}</span>
          </div>

        </div>
      </div>

      {/* Grid: 2 Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl mx-auto">
        
        {/* Left Column: Tóm tắt Job */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-sm flex flex-col justify-between">
          <div className="space-y-5">
            <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100 dark:border-slate-800/60">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-[#0052FF] flex items-center justify-center">
                <Briefcase className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">{isVN ? "Tóm tắt Job" : "Job Summary"}</h3>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading mt-0.5">{jobTitle}</h2>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed font-semibold bg-slate-50 dark:bg-slate-900/20 p-4 rounded-xl border border-slate-100 dark:border-slate-800/40">
              {isVN 
                ? "Thiết kế landing page hiện đại, tối ưu chuyển đổi cho sản phẩm SaaS. Bao gồm 5 section chính, responsive cho mọi thiết bị." 
                : "Design modern, high-converting landing page for a SaaS product. Includes 5 main sections, mobile responsive layout on all viewports."
              }
            </p>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="bg-slate-50 dark:bg-slate-900/30 p-3 rounded-xl border border-slate-100 dark:border-slate-800/40">
                <span className="text-slate-400 font-bold block">{isVN ? "Danh mục" : "Category"}</span>
                <span className="font-extrabold text-slate-900 dark:text-white mt-1 block">Web Design</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/30 p-3 rounded-xl border border-slate-100 dark:border-slate-800/40">
                <span className="text-slate-400 font-bold block">{isVN ? "Độ phức tạp" : "Complexity"}</span>
                <span className="font-extrabold text-slate-900 dark:text-white mt-1 block">{isVN ? "Trung bình" : "Medium"}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/30 p-3 rounded-xl border border-slate-100 dark:border-slate-800/40">
                <span className="text-slate-400 font-bold block">{isVN ? "Thời gian dự kiến" : "Estimated Duration"}</span>
                <span className="font-extrabold text-slate-900 dark:text-white mt-1 block">{isVN ? "5 – 7 ngày" : "5 – 7 days"}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/30 p-3 rounded-xl border border-slate-100 dark:border-slate-800/40">
                <span className="text-slate-400 font-bold block">{isVN ? "Nguồn dữ liệu" : "Data Pool"}</span>
                <span className="font-extrabold text-emerald-500 mt-1 block">1,248 Jobs Analyzed</span>
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">{isVN ? "Kỹ năng yêu cầu" : "Required Skills"}</span>
              <div className="flex flex-wrap gap-1.5">
                {['UI/UX Design', 'Figma', 'Web Design', 'Responsive Design'].map((skill) => (
                  <span 
                    key={skill}
                    className="px-2.5 py-1 bg-blue-50 dark:bg-blue-900/20 text-[#0052FF] dark:text-blue-400 text-[10px] font-extrabold rounded-lg border border-blue-100/30 dark:border-blue-900/10"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <button 
            onClick={onBack}
            className="w-full py-3 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all mt-6"
          >
            {isVN ? "Chỉnh sửa thông tin" : "Edit details"}
          </button>
        </div>

        {/* Right Column: AI Suggest giá */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-sm">
          
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-[#00D4B2] text-white flex items-center justify-center shadow-md">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-950 dark:text-white font-heading">{isVN ? "AI Suggest giá" : "AI Price Suggestion"}</h3>
                <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold mt-0.5">
                  {isVN ? "Dựa trên phân tích 1,248 job tương tự" : "Based on 1,248 similar platform jobs"}
                </p>
              </div>
            </div>
          </div>

          {/* Proposed Budget Metrics exactly like Mockup */}
          <div className="bg-slate-50 dark:bg-slate-900/40 border border-slate-200/40 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-extrabold uppercase tracking-wider block">
                {isVN ? "Khoảng giá tối ưu gợi ý" : "Suggested Optimal Range"}
              </span>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white font-heading tracking-tight mt-1">
                2,200 – 2,800 <span className="text-xs text-slate-500 font-extrabold uppercase">USDC</span>
              </p>
            </div>

            <div className="border-t border-slate-200/40 dark:border-slate-800/40 pt-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] text-slate-400 dark:text-slate-500 font-extrabold uppercase tracking-wider block">
                  {isVN ? "Giá đề xuất tối ưu" : "Optimal Suggested Rate"}
                </span>
                <p className="text-2xl font-extrabold text-[#0052FF] dark:text-blue-400 font-heading tracking-tight mt-0.5 flex items-baseline gap-1">
                  2,500 <span className="text-xs uppercase font-extrabold">USDC</span>
                  <span className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 text-[9px] font-extrabold rounded-md ml-1 inline-block align-middle">
                    {isVN ? "Khuyến nghị" : "Recommended"}
                  </span>
                </p>
              </div>
            </div>

            {/* Confidence Slider Gauge */}
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between items-center text-[10px] font-bold text-slate-400">
                <span>{isVN ? "Độ tin cậy:" : "Confidence Score:"} <strong className="text-slate-900 dark:text-white">92%</strong></span>
              </div>
              <div className="h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 rounded-full" style={{ width: '92%' }} />
              </div>
            </div>
          </div>

          {/* Breakdown List exactly like Mockup */}
          <div className="space-y-3.5">
            <h4 className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest">
              {isVN ? "Phân tích chi tiết" : "Detailed Breakdown Analysis"}
            </h4>

            <div className="space-y-2 text-xs font-bold text-slate-600 dark:text-slate-400">
              <div className="flex justify-between items-center">
                <span>{isVN ? "Mức giá trung bình" : "Average Market Price"}</span>
                <span className="text-slate-900 dark:text-white font-mono">2,450 USDC</span>
              </div>
              <div className="flex justify-between items-center">
                <span>{isVN ? "Độ phức tạp" : "Project Complexity Factor"}</span>
                <span className="text-emerald-500 font-mono">+150 USDC</span>
              </div>
              <div className="flex justify-between items-center">
                <span>{isVN ? "Thời gian dự kiến" : "Expected Duration Weight"}</span>
                <span className="text-emerald-500 font-mono">+100 USDC</span>
              </div>
              <div className="flex justify-between items-center">
                <span>{isVN ? "Cạnh tranh hiện tại" : "Current Talent Pool Competition"}</span>
                <span className="text-rose-500 font-mono">-200 USDC</span>
              </div>
            </div>
          </div>

          {/* Trust green alert banner */}
          <div className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/10 rounded-2xl p-4 flex gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold leading-relaxed">
              {isVN 
                ? "Mức giá này giúp bạn thu hút freelancer chất lượng và đảm bảo hoàn thành đúng thời gian." 
                : "This optimized rate helps attract top-tier vetted talent and guarantees prompt milestone completions."
              }
            </p>
          </div>

        </div>

      </div>

      {/* Bottom Control Buttons */}
      <div className="flex items-center justify-between max-w-5xl mx-auto pt-4 border-t border-slate-200/50 dark:border-slate-800/50">
        <button 
          onClick={onBack}
          className="px-6 py-3 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-extrabold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-all"
        >
          {isVN ? "Quay lại" : "Back"}
        </button>
        <button 
          onClick={onNext}
          className="px-10 py-3.5 bg-[#0052FF] hover:bg-[#0042D0] text-white font-extrabold text-xs rounded-xl shadow-lg shadow-[#0052FF]/10 hover:shadow-[#0052FF]/20 active:scale-98 transition-all"
        >
          {isVN ? "Tiếp tục" : "Continue"}
        </button>
      </div>

    </div>
  );
}
