"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  X, 
  Sparkles, 
  CheckCircle, 
  Lightbulb, 
  Target, 
  Palette, 
  ChevronDown, 
  Info,
  DollarSign,
  Briefcase,
  AlertCircle
} from 'lucide-react';

interface ClientPostJobViewProps {
  lang: 'VN' | 'EN';
  onContinueToMatching: (projectData?: ProjectData) => void;
  theme: 'light' | 'dark';
}

interface ProjectData {
  title: string;
  category: string;
  budget: string;
  duration: string;
  skills: string[];
}

export default function ClientPostJobView({ lang, onContinueToMatching, theme }: ClientPostJobViewProps) {
  const isVN = lang === 'VN';

  // Form states
  const [jobTitle, setJobTitle] = useState(isVN ? 'Thiết kế landing page cho ứng dụng AI' : 'Design landing page for AI application');
  const [category, setCategory] = useState('Design');
  const [projectType, setProjectType] = useState<'once' | 'long'>('once');
  const [level, setLevel] = useState('Intermediate');
  const [skills, setSkills] = useState(['UI/UX Design', 'Figma', 'Landing Page']);
  const [newSkill, setNewSkill] = useState('');
  const [description, setDescription] = useState('');
  const [activeStep, setActiveStep] = useState(1);
  const [showToast, setShowToast] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [isOptimizing, setIsOptimizing] = useState(false);

  const t = {
    VN: {
      title: "Đăng Job mới",
      desc: "Mô tả chi tiết nhu cầu của bạn để AI tìm được freelancer phù hợp nhất.",
      step1: "Thông tin cơ bản",
      step2: "Yêu cầu chi tiết",
      step3: "Ngân sách & Thời gian",
      step4: "Xem trước & Đăng",
      
      formTitle: "Thông tin cơ bản",
      jobTitleLabel: "Tiêu đề công việc",
      jobTitlePlaceholder: "VD: Thiết kế landing page cho ứng dụng AI",
      categoryLabel: "Danh mục",
      categoryPlaceholder: "Thiết kế & Đồ họa",
      projectTypeLabel: "Loại dự án",
      typeOnce: "Một lần",
      typeLong: "Dài hạn",
      levelLabel: "Cấp độ",
      levelPlaceholder: "Trung cấp",
      skillsLabel: "Kỹ năng chính",
      addSkillPlaceholder: "Thêm kỹ năng...",
      descLabel: "Mô tả ngắn",
      descPlaceholder: "Tóm tắt ngắn gọn về công việc, mục tiêu và kết quả mong muốn...",
      
      aiSuggestions: "Gợi ý từ AI",
      aiSub: "Dựa trên mô tả của bạn, AI khuyên bạn nên:",
      aiBullet1: "Thêm file tham khảo để freelancer hiểu rõ hơn",
      aiBullet2: "Mô tả rõ đối tượng người dùng mục tiêu",
      aiBullet3: "Đề cập phong cách thiết kế mong muốn",
      aiOptimizeBtn: "Tối ưu mô tả với AI",
      aiOptimizing: "Đang phân tích và tối ưu...",
      
      aiBenefitTitle: "AI sẽ giúp bạn tìm đúng freelancer hơn",
      aiBenefit1: "Phân tích yêu cầu tự động",
      aiBenefit2: "Đề xuất bộ kỹ năng phù hợp",
      aiBenefit3: "Tìm freelancer có kinh nghiệm tương tự",
      
      btnDraft: "Lưu nháp",
      btnContinue: "Tiếp tục",
      draftSuccess: "Đã lưu bản nháp thành công!",
      errorFill: "Vui lòng nhập đầy đủ thông tin tiêu đề và mô tả."
    },
    EN: {
      title: "Post a New Job",
      desc: "Describe your requirements in detail so AI can match you with the best freelancer.",
      step1: "Basic Info",
      step2: "Detailed Requirements",
      step3: "Budget & Timeline",
      step4: "Preview & Publish",
      
      formTitle: "Basic Information",
      jobTitleLabel: "Job Title",
      jobTitlePlaceholder: "e.g. Design landing page for AI application",
      categoryLabel: "Category",
      categoryPlaceholder: "Design & Creative",
      projectTypeLabel: "Project Type",
      typeOnce: "One-time Project",
      typeLong: "Ongoing / Long-term",
      levelLabel: "Experience Level",
      levelPlaceholder: "Intermediate",
      skillsLabel: "Required Skills",
      addSkillPlaceholder: "Add skill...",
      descLabel: "Short Description",
      descPlaceholder: "Briefly summarize the role, objectives, and expected deliverables...",
      
      aiSuggestions: "AI Assistant Advice",
      aiSub: "Based on your draft, AI suggests you should:",
      aiBullet1: "Attach reference files for better clarity",
      aiBullet2: "Clearly describe target audience personas",
      aiBullet3: "Specify preferred design style guidelines",
      aiOptimizeBtn: "Optimize draft with AI",
      aiOptimizing: "Analyzing & rewriting...",
      
      aiBenefitTitle: "How AI simplifies your hiring",
      aiBenefit1: "Instant semantic requirement parsing",
      aiBenefit2: "Smart skill matrix recommendation",
      aiBenefit3: "Direct lookup of top matched talent",
      
      btnDraft: "Save Draft",
      btnContinue: "Continue",
      draftSuccess: "Draft saved successfully!",
      errorFill: "Please fill in the job title and short description."
    }
  }[lang];

  // Simulated AI Writer
  const handleAIOptimize = () => {
    setIsOptimizing(true);
    setTimeout(() => {
      setIsOptimizing(false);
      const optimizedText = isVN
        ? "Cần thiết kế landing page hiện đại, tối ưu UX/UI cho ứng dụng AI SaaS quản lý công việc và tự động hóa quy trình. Phong cách tối giản, sử dụng tông màu tối sang trọng kết hợp hiệu ứng neon tinh tế. Bàn giao đầy đủ file Figma responsive, thiết kế hệ thống component (Design System) chuẩn hóa."
        : "Seeking a modern landing page design optimized for UX/UI for an AI SaaS workflow and automation tool. Minimalist and sleek styling with custom dark theme layouts and premium neon accent elements. Deliverables must include fully responsive Figma prototype files and structured component-based Design Systems.";
      setDescription(optimizedText);
      setToastMsg(isVN ? "AI đã tối ưu mô tả công việc của bạn thành công!" : "AI has successfully enhanced your job description!");
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3000);
    }, 1500);
  };

  const handleAddSkill = (e: React.FormEvent) => {
    e.preventDefault();
    if (newSkill.trim() && !skills.includes(newSkill.trim())) {
      setSkills([...skills, newSkill.trim()]);
      setNewSkill('');
    }
  };

  const removeSkill = (tag: string) => {
    setSkills(skills.filter(s => s !== tag));
  };

  const handleSaveDraft = () => {
    setToastMsg(t.draftSuccess);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  };

  const handleSubmit = () => {
    if (!jobTitle || !description) {
      alert(t.errorFill);
      return;
    }
    // Call back to dashboard, transitions view to AI Matching view with custom project data!
    onContinueToMatching({
      title: jobTitle,
      category: isVN ? "Thiết kế & Đồ họa" : "Design & Creative",
      budget: "400 - 600 USDC",
      duration: "5 - 7 ngày",
      skills: skills,
    });
  };

  return (
    <div id="client-post-job-view" className="space-y-8">
      {/* Toast Notification */}
      <AnimatePresence>
        {showToast && (
          <motion.div 
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-6 right-6 z-[110] bg-emerald-600 text-white px-5 py-3.5 rounded-2xl shadow-xl flex items-center gap-3 border border-emerald-500/30 text-xs font-black"
          >
            <CheckCircle className="w-5 h-5" />
            <span>{toastMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/60 dark:border-slate-800/60 pb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-black font-heading tracking-tight text-slate-900 dark:text-white">
            {t.title}
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-semibold mt-1">
            {t.desc}
          </p>
        </div>

        {/* Header Badges */}
        <div className="flex items-center gap-3">
          <button className="relative p-2 rounded-xl bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all">
            <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-500"></span>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </button>
          <div className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl shadow-sm">
            <span className="w-5 h-5 rounded-full bg-blue-600/10 text-blue-600 flex items-center justify-center font-bold text-[10px]">C</span>
            <span className="text-xs font-black text-slate-900 dark:text-white">2,450 USDC</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </div>
      </div>

      {/* STEP INDICATORS */}
      <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl p-6 shadow-sm">
        <div className="max-w-4xl mx-auto flex items-center justify-between relative">
          {/* Connector Line */}
          <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-0.5 bg-slate-100 dark:bg-slate-800 z-0">
            <div 
              className="h-full bg-gradient-to-r from-blue-600 to-blue-500 transition-all duration-500"
              style={{ width: `${((activeStep - 1) / 3) * 100}%` }}
            />
          </div>

          {/* Step circles */}
          {[
            { step: 1, label: t.step1 },
            { step: 2, label: t.step2 },
            { step: 3, label: t.step3 },
            { step: 4, label: t.step4 }
          ].map((item) => {
            const isActive = activeStep === item.step;
            const isCompleted = activeStep > item.step;
            return (
              <div 
                key={item.step} 
                className="flex flex-col items-center z-10 cursor-pointer"
                onClick={() => setActiveStep(item.step)}
              >
                <div 
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-black transition-all ${
                    isActive 
                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20 scale-110 ring-4 ring-blue-50 dark:ring-blue-950/40' 
                      : isCompleted
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {isCompleted ? '✓' : item.step}
                </div>
                <span className={`text-[10px] md:text-xs font-bold mt-2.5 transition-colors ${
                  isActive ? 'text-blue-600 dark:text-blue-400 font-black' : 'text-slate-400 dark:text-slate-500'
                }`}>
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* CORE GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Form: 2 Columns on desktop */}
        <div className="lg:col-span-2 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2.5rem] p-6 md:p-8 space-y-6 shadow-sm">
          <div className="flex items-center gap-2 pb-4 border-b border-slate-100 dark:border-slate-800/60">
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-900/10 text-blue-600 dark:text-blue-400">
              <Briefcase className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-black font-heading text-slate-900 dark:text-white">
              {t.formTitle}
            </h2>
          </div>

          <div className="space-y-5">
            {/* Job Title */}
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider block">
                {t.jobTitleLabel}
              </label>
              <input 
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder={t.jobTitlePlaceholder}
                className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 focus:border-blue-500 dark:focus:border-blue-500 focus:bg-white text-xs font-bold text-slate-900 dark:text-white transition-all outline-none"
              />
            </div>

            {/* Category and Experience level in grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Category */}
              <div className="space-y-2">
                <label className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider block">
                  {t.categoryLabel}
                </label>
                <div className="relative">
                  <select 
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full appearance-none px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none transition-all focus:border-blue-500 focus:bg-white"
                  >
                    <option value="Design">{isVN ? 'Thiết kế & Đồ họa' : 'Design & Creative'}</option>
                    <option value="Programming">{isVN ? 'Lập trình & CNTT' : 'Programming & Tech'}</option>
                    <option value="Writing">{isVN ? 'Viết lách & Dịch thuật' : 'Writing & Translation'}</option>
                    <option value="Marketing">Marketing</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              {/* Experience Level */}
              <div className="space-y-2">
                <label className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider block">
                  {t.levelLabel}
                </label>
                <div className="relative">
                  <select 
                    value={level}
                    onChange={(e) => setLevel(e.target.value)}
                    className="w-full appearance-none px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none transition-all focus:border-blue-500 focus:bg-white"
                  >
                    <option value="Beginner">{isVN ? 'Nhập môn (Beginner)' : 'Beginner'}</option>
                    <option value="Intermediate">{isVN ? 'Trung cấp (Intermediate)' : 'Intermediate'}</option>
                    <option value="Expert">{isVN ? 'Chuyên gia (Expert)' : 'Expert'}</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Project Type */}
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider block">
                {t.projectTypeLabel}
              </label>
              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-200">
                  <input 
                    type="radio" 
                    name="projectType" 
                    checked={projectType === 'once'}
                    onChange={() => setProjectType('once')}
                    className="w-4.5 h-4.5 text-blue-600 focus:ring-blue-500" 
                  />
                  <span>{t.typeOnce}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-200">
                  <input 
                    type="radio" 
                    name="projectType" 
                    checked={projectType === 'long'}
                    onChange={() => setProjectType('long')}
                    className="w-4.5 h-4.5 text-blue-600 focus:ring-blue-500" 
                  />
                  <span>{t.typeLong}</span>
                </label>
              </div>
            </div>

            {/* Required Skills */}
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider block">
                {t.skillsLabel}
              </label>
              <div className="flex flex-wrap gap-2 p-2 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800">
                {skills.map((skill) => (
                  <span 
                    key={skill} 
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 dark:bg-blue-900/10 text-blue-600 dark:text-blue-400 text-xs font-bold rounded-lg"
                  >
                    {skill}
                    <button 
                      type="button" 
                      onClick={() => removeSkill(skill)}
                      className="text-blue-400 hover:text-blue-600 dark:hover:text-blue-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
                
                {/* Form to append skills */}
                <form onSubmit={handleAddSkill} className="inline-block flex-1 min-w-[120px]">
                  <input 
                    type="text"
                    value={newSkill}
                    onChange={(e) => setNewSkill(e.target.value)}
                    placeholder={t.addSkillPlaceholder}
                    className="w-full px-2 py-1 text-xs font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none placeholder-slate-400"
                  />
                </form>
              </div>
            </div>

            {/* Description */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                  {t.descLabel}
                </label>
                <span className="text-[10px] font-bold text-slate-400">
                  {description.length}/300
                </span>
              </div>
              <textarea 
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.descPlaceholder}
                maxLength={300}
                rows={5}
                className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 focus:border-blue-500 focus:bg-white text-xs font-bold text-slate-900 dark:text-white transition-all outline-none resize-none leading-relaxed"
              />
            </div>
          </div>

          {/* Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800/60">
            <button 
              type="button"
              onClick={handleSaveDraft}
              className="px-5 py-3 text-xs font-black text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-2xl cursor-pointer transition-all"
            >
              {t.btnDraft}
            </button>
            <button 
              type="button"
              onClick={handleSubmit}
              className="px-8 py-3.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-2xl shadow-lg shadow-blue-600/10 cursor-pointer hover:shadow-blue-600/20 active:scale-98 transition-all"
            >
              {t.btnContinue}
            </button>
          </div>
        </div>

        {/* Right Column: AI Assistance */}
        <div className="space-y-6">
          {/* AI Suggestions Card */}
          <div className="bg-gradient-to-br from-blue-50/40 to-blue-50/10 dark:from-blue-950/20 dark:to-transparent border border-blue-100 dark:border-blue-900/30 rounded-[2rem] p-6 space-y-5 relative overflow-hidden shadow-sm">
            <div className="absolute top-0 right-0 w-32 h-32 bg-blue-600/5 rounded-full blur-2xl pointer-events-none"></div>
            
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center">
                <Sparkles className="w-4.5 h-4.5" />
              </div>
              <div>
                <h3 className="text-sm font-black font-heading text-slate-900 dark:text-white">
                  {t.aiSuggestions}
                </h3>
                <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">
                  AI suggestions
                </p>
              </div>
            </div>

            <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
              {t.aiSub}
            </p>

            <div className="space-y-3">
              {[
                { text: t.aiBullet1, icon: Lightbulb, color: 'text-amber-500 bg-amber-500/10' },
                { text: t.aiBullet2, icon: Target, color: 'text-rose-500 bg-rose-500/10' },
                { text: t.aiBullet3, icon: Palette, color: 'text-emerald-500 bg-emerald-500/10' }
              ].map((bullet, idx) => (
                <div key={idx} className="flex gap-3">
                  <div className={`w-6 h-6 rounded-lg ${bullet.color} flex items-center justify-center shrink-0 mt-0.5`}>
                    <bullet.icon className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300 leading-normal">
                    {bullet.text}
                  </span>
                </div>
              ))}
            </div>

            {/* AI Action Button */}
            <button 
              onClick={handleAIOptimize}
              disabled={isOptimizing}
              className="w-full py-3.5 rounded-2xl bg-white dark:bg-[#121824] border border-blue-200 dark:border-blue-900 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/20 text-xs font-black shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95 disabled:opacity-75"
            >
              <Sparkles className={`w-4 h-4 ${isOptimizing ? 'animate-spin' : ''}`} />
              <span>{isOptimizing ? t.aiOptimizing : t.aiOptimizeBtn}</span>
            </button>
          </div>

          {/* AI Benefits Card */}
          <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2rem] p-6 space-y-4 shadow-sm">
            <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
              {t.aiBenefitTitle}
            </h4>

            <div className="space-y-3.5">
              {[t.aiBenefit1, t.aiBenefit2, t.aiBenefit3].map((benefit, idx) => (
                <div key={idx} className="flex items-center gap-3">
                  <div className="w-5 h-5 rounded-full bg-emerald-50 dark:bg-emerald-950/30 text-emerald-500 flex items-center justify-center shrink-0">
                    <CheckCircle className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {benefit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
