"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Sparkles, 
  CheckCircle2, 
  Brain, 
  Clock, 
  Check, 
  Star,
  RefreshCw,
} from 'lucide-react';

import { formatVND } from '../../../lib/format';

interface AIMatchingViewProps {
  lang: 'VN' | 'EN';
  onPostProject?: () => void;
  theme: 'light' | 'dark';
}

// Sample profiles are priced in VND like every price on Prova (ADR-011).
const rateFrom = (vnd: number, lang: 'VN' | 'EN') => (lang === 'VN' ? `Từ ${formatVND(vnd)}/giờ` : `From ${formatVND(vnd)}/hr`);

export default function AIMatchingView({ lang }: AIMatchingViewProps) {
  // Custom interactive search / text area prompt
  const [promptInput, setPromptInput] = useState(
    lang === 'VN' 
      ? 'Thiết kế website landing page hiện đại cho sản phẩm SaaS, phong cách tối giản, responsive, sử dụng Figma hoặc Webflow.' 
      : 'Design a modern website landing page for a SaaS product, minimalist style, fully responsive, using Figma or Webflow.'
  );

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState(0);

  // Freelancers list
  const [freelancers, setFreelancers] = useState([
    {
      id: 'quynhanh',
      name: 'Trần Quỳnh Anh',
      avatar: 'https://api.dicebear.com/7.x/adventurer/svg?seed=quynhanh&backgroundColor=ffd5dc',
      role: 'UI/UX Designer',
      rating: '4.9 (120)',
      matchPercentage: 92,
      skills: ['Figma', 'UI/UX', 'Web Design'],
      rate: rateFrom(350000, lang),
      gender: 'female'
    },
    {
      id: 'hoangnam',
      name: 'Lê Hoàng Nam',
      avatar: 'https://api.dicebear.com/7.x/adventurer/svg?seed=hoangnam&backgroundColor=d1e4ff',
      role: 'Frontend Developer',
      rating: '4.8 (98)',
      matchPercentage: 89,
      skills: ['React', 'Next.js', 'TypeScript'],
      rate: rateFrom(450000, lang),
      gender: 'male'
    },
    {
      id: 'ducminh',
      name: 'Phạm Đức Minh',
      avatar: 'https://api.dicebear.com/7.x/adventurer/svg?seed=ducminh&backgroundColor=c1f4c5',
      role: 'Fullstack Developer',
      rating: '4.9 (76)',
      matchPercentage: 87,
      skills: ['Node.js', 'MongoDB', 'React'],
      rate: rateFrom(500000, lang),
      gender: 'male'
    }
  ]);

  // Run a real-looking interactive AI recommendation update cycle
  const handleAIMatch = () => {
    setIsAnalyzing(true);
    setAnalysisStep(1);

    // Step 1: Parsing requirements
    setTimeout(() => {
      setAnalysisStep(2);
    }, 900);

    // Step 2: Indexing pool & calculating semantic fit
    setTimeout(() => {
      setAnalysisStep(3);
    }, 1800);

    // Step 3: Finished, update match scores randomly or based on input text keywords
    setTimeout(() => {
      setIsAnalyzing(false);
      setAnalysisStep(0);

      // Simple keyword detection to dynamically adjust matches
      const txt = promptInput.toLowerCase();
      let updated = [...freelancers];

      if (txt.includes('figma') || txt.includes('design') || txt.includes('ui') || txt.includes('thiết kế')) {
        updated[0].matchPercentage = Math.min(99, Math.floor(Math.random() * 5) + 95); // Trần Quỳnh Anh rises
        updated[1].matchPercentage = Math.floor(Math.random() * 5) + 82;
        updated[2].matchPercentage = Math.floor(Math.random() * 5) + 75;
      } else if (txt.includes('react') || txt.includes('next') || txt.includes('frontend') || txt.includes('giao diện')) {
        updated[0].matchPercentage = Math.floor(Math.random() * 5) + 80;
        updated[1].matchPercentage = Math.min(99, Math.floor(Math.random() * 5) + 95); // Lê Hoàng Nam rises
        updated[2].matchPercentage = Math.floor(Math.random() * 5) + 82;
      } else if (txt.includes('fullstack') || txt.includes('node') || txt.includes('backend') || txt.includes('mongodb') || txt.includes('hệ thống')) {
        updated[0].matchPercentage = Math.floor(Math.random() * 5) + 72;
        updated[1].matchPercentage = Math.floor(Math.random() * 5) + 80;
        updated[2].matchPercentage = Math.min(99, Math.floor(Math.random() * 5) + 95); // Phạm Đức Minh rises
      } else {
        // Shuffle random slightly
        updated = updated.map(f => ({
          ...f,
          matchPercentage: Math.floor(Math.random() * 15) + 80
        })).sort((a, b) => b.matchPercentage - a.matchPercentage);
      }

      setFreelancers(updated);
    }, 2700);
  };

  // Translations
  const t = {
    VN: {
      discover: "Khám phá",
      aiMatching: "AI Matching",
      projects: "Dự án",
      nft: "NFT",
      dashboard: "Bảng điều khiển",
      postProject: "Đăng dự án",
      title: "Tìm đúng freelancer cho dự án của bạn",
      subtitle: "AI của chúng tôi phân tích yêu cầu dự án và tự động đề xuất những freelancer phù hợp nhất.",
      yourProjectReq: "Yêu cầu dự án của bạn",
      findFreelancerBtn: "Tìm freelancer phù hợp",
      topFreelancer: "Top freelancer phù hợp",
      viewAll: "Xem tất cả →",
      matchPercent: "phù hợp",
      benefit1Title: "Phân tích thông minh",
      benefit1Desc: "AI phân tích kỹ năng, kinh nghiệm và lịch sử dự án.",
      benefit2Title: "Đề xuất chính xác",
      benefit2Desc: "Đề xuất top Freelancer phù hợp nhất với yêu cầu.",
      benefit3Title: "Tiết kiệm thời gian",
      benefit3Desc: "Tìm đúng người chỉ trong vài giây thay vì hàng giờ.",
      analyzingText1: "Đang phân tích cấu trúc yêu cầu...",
      analyzingText2: "Đang so khớp với 10,000+ hồ sơ on-chain...",
      analyzingText3: "Tính toán chỉ số tương hợp tối ưu...",
      usdcHour: "/giờ",
      hireNow: "Liên hệ ngay",
      placeholderText: "Nhập mô tả dự án của bạn tại đây để AI so khớp...",
    },
    EN: {
      discover: "Explore",
      aiMatching: "AI Matching",
      projects: "Projects",
      nft: "NFT",
      dashboard: "Dashboard",
      postProject: "Post Project",
      title: "Find the Perfect Freelancer for Your Project",
      subtitle: "Our deep semantic AI analyzes your project goals and automatically recommends the top-performing specialists.",
      yourProjectReq: "Your Project Requirements",
      findFreelancerBtn: "Match Best Freelancers",
      topFreelancer: "Top Matching Freelancers",
      viewAll: "View All →",
      matchPercent: "fit",
      benefit1Title: "Smart AI Parsing",
      benefit1Desc: "Deep-scans on-chain skills, past deliverables, and success rate.",
      benefit2Title: "Precise Proposing",
      benefit2Desc: "Pinpoints the exact premium specialists best aligned for the gig.",
      benefit3Title: "Save Weeks of Sourcing",
      benefit3Desc: "Instantly connect with fully-vetted professionals within 3 seconds.",
      analyzingText1: "Deconstructing prompt semantics...",
      analyzingText2: "Querying 10,000+ audited talent profiles...",
      analyzingText3: "Evaluating optimal smart ledger compatibilities...",
      usdcHour: "/hr",
      hireNow: "Hire Specialist",
      placeholderText: "Describe your project scopes here to let our AI query...",
    }
  }[lang];

  return (
    <div className="w-full min-h-[90dvh] bg-bg-primary text-text-primary flex flex-col font-sans transition-colors duration-300 select-none">
      
      {/* Main Matching Grid */}
      <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 md:px-8 py-10 flex-1 flex flex-col gap-10">
        
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          
          {/* Left Input Section - 7 Columns */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-6">
            <div className="flex flex-col gap-4">
              <span className="text-[10.5px] font-extrabold text-brand-cobalt uppercase tracking-widest flex items-center gap-1.5">
                <Brain className="w-4 h-4" />
                {t.aiMatching}
              </span>
              
              <h2 className="text-3xl sm:text-4xl font-extrabold text-text-primary leading-tight font-heading tracking-tight">
                {t.title}
              </h2>
              
              <p className="text-sm text-text-muted font-medium leading-relaxed">
                {t.subtitle}
              </p>

              {/* Requirement Text Box Container */}
              <div className="mt-4 bg-bg-card border border-border-primary rounded-[2rem] p-6 shadow-[0_12px_32px_rgba(0,0,0,0.015)] relative">
                <div className="flex items-center justify-between mb-3 border-b border-border-primary/55 pb-3">
                  <span className="text-xs font-extrabold text-text-primary">
                    {t.yourProjectReq}
                  </span>
                  <Sparkles className="w-4 h-4 text-brand-cobalt animate-pulse" />
                </div>

                <textarea
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder={t.placeholderText}
                  disabled={isAnalyzing}
                  className="w-full min-h-[100px] text-xs font-semibold text-text-primary bg-transparent resize-none border-none outline-none focus:ring-0 leading-relaxed disabled:opacity-75"
                />

                {/* AI Interactive Loading overlay inside the container */}
                <AnimatePresence>
                  {isAnalyzing && (
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute inset-0 bg-bg-card/90 backdrop-blur-[2px] rounded-[2.5rem] flex flex-col items-center justify-center p-6 text-center select-none"
                    >
                      <RefreshCw className="w-8 h-8 text-brand-cobalt animate-spin mb-4" />
                      
                      <div className="h-5">
                        <AnimatePresence mode="wait">
                          <motion.p
                            key={analysisStep}
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -5 }}
                            className="text-xs font-bold text-brand-cobalt"
                          >
                            {analysisStep === 1 && t.analyzingText1}
                            {analysisStep === 2 && t.analyzingText2}
                            {analysisStep === 3 && t.analyzingText3}
                          </motion.p>
                        </AnimatePresence>
                      </div>

                      {/* Progress bar */}
                      <div className="w-48 bg-bg-secondary h-1.5 rounded-full mt-4 overflow-hidden border border-border-primary">
                        <motion.div 
                          initial={{ width: "0%" }}
                          animate={{ width: analysisStep === 1 ? "33%" : analysisStep === 2 ? "66%" : "100%" }}
                          transition={{ duration: 0.9 }}
                          className="h-full bg-brand-cobalt"
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Run Match Button */}
            <button
              onClick={handleAIMatch}
              disabled={isAnalyzing}
              className="w-full py-4 rounded-2xl bg-brand-cobalt hover:bg-[#0042D0] text-white text-xs font-extrabold tracking-wider transition-all duration-200 active:scale-95 shadow-lg shadow-brand-cobalt/15 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4.5 h-4.5" />
              <span>{t.findFreelancerBtn}</span>
            </button>
          </div>

          {/* Right Freelancers recommendation List - 5 Columns */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <div className="flex items-center justify-between px-2">
              <h3 className="text-sm font-extrabold text-text-primary uppercase tracking-wider">
                {t.topFreelancer}
              </h3>
              <button className="text-xs font-bold text-brand-cobalt hover:underline cursor-pointer">
                {t.viewAll}
              </button>
            </div>

            {/* Recommendations stack */}
            <div className="flex flex-col gap-4">
              {freelancers.map((f, i) => (
                <motion.div
                  layout
                  key={f.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "spring", stiffness: 100, damping: 20, delay: i * 0.1 }}
                  className="bg-bg-card border border-border-primary rounded-3xl p-5 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex flex-col sm:flex-row items-center sm:items-start justify-between gap-5 group hover:border-brand-cobalt/25 transition-all duration-300"
                >
                  <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 text-center sm:text-left">
                    {/* Rounded avatar container */}
                    <div className="w-16 h-16 rounded-full shrink-0 border border-border-primary overflow-hidden bg-bg-secondary flex items-center justify-center relative">
                      <img 
                        src={f.avatar} 
                        alt={f.name}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-center sm:justify-start gap-1.5">
                        <h4 className="text-sm font-extrabold text-text-primary font-heading tracking-tight">
                          {f.name}
                        </h4>
                        <CheckCircle2 className="w-4 h-4 text-blue-500 fill-blue-500/10" />
                      </div>
                      
                      <span className="text-xs font-semibold text-text-muted">
                        {f.role}
                      </span>

                      {/* Ratings & Price */}
                      <div className="flex items-center justify-center sm:justify-start gap-3 text-xs font-bold mt-1">
                        <span className="flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          <span className="text-text-primary">{f.rating}</span>
                        </span>
                        <span className="w-1 h-1 rounded-full bg-text-muted/40" />
                        <span className="text-brand-cobalt">{f.rate}</span>
                      </div>

                      {/* Skills array */}
                      <div className="flex flex-wrap gap-1.5 mt-2.5 justify-center sm:justify-start">
                        {f.skills.map((skill, sk) => (
                          <span 
                            key={sk} 
                            className="px-2.5 py-1 rounded bg-bg-secondary text-[10px] font-bold text-text-primary border border-border-secondary"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Match percentage / Hire actions */}
                  <div className="flex flex-col sm:items-end justify-between self-stretch sm:self-auto gap-4">
                    <div className="px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-extrabold tracking-wide flex items-center gap-1 self-center sm:self-auto">
                      <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                      <span>{f.matchPercentage}% {t.matchPercent}</span>
                    </div>

                    <button className="px-4 py-2 text-xs font-bold bg-bg-card border border-border-primary hover:border-brand-cobalt/35 text-text-primary rounded-xl cursor-pointer shadow-sm transition-all active:scale-95 whitespace-nowrap self-stretch sm:self-auto text-center">
                      {t.hireNow}
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
            <p className="px-2 text-[11px] text-text-muted">{lang === 'VN' ? 'Ví dụ minh hoạ' : 'Illustrative example'}</p>
          </div>

        </div>

        {/* Bottom Feature/Benefit row - exactly mimicking mockup layout */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-border-primary/45">
          
          <div className="bg-bg-card border border-border-primary rounded-[2rem] p-6 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-brand-cobalt/10 flex items-center justify-center shrink-0 border border-brand-cobalt/12">
              <Brain className="w-5 h-5 text-brand-cobalt" />
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-text-primary tracking-tight font-heading">
                {t.benefit1Title}
              </h4>
              <p className="text-xs text-text-muted mt-2 leading-relaxed font-semibold">
                {t.benefit1Desc}
              </p>
            </div>
          </div>

          <div className="bg-bg-card border border-border-primary rounded-[2rem] p-6 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-blue-500/10 flex items-center justify-center shrink-0 border border-blue-500/12">
              <Check className="w-5 h-5 text-blue-500" />
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-text-primary tracking-tight font-heading">
                {t.benefit2Title}
              </h4>
              <p className="text-xs text-text-muted mt-2 leading-relaxed font-semibold">
                {t.benefit2Desc}
              </p>
            </div>
          </div>

          <div className="bg-bg-card border border-border-primary rounded-[2rem] p-6 shadow-[0_12px_24px_rgba(0,0,0,0.01)] flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 flex items-center justify-center shrink-0 border border-emerald-500/12">
              <Clock className="w-5 h-5 text-emerald-500" />
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-text-primary tracking-tight font-heading">
                {t.benefit3Title}
              </h4>
              <p className="text-xs text-text-muted mt-2 leading-relaxed font-semibold">
                {t.benefit3Desc}
              </p>
            </div>
          </div>

        </div>

      </div>

    </div>
  );
}
