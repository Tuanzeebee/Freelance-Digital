"use client";

import React, { useState } from 'react';
import { 
  Flame, 
  Sparkles, 
  ArrowRight, 
  Clock, 
  CheckCircle2, 
  Star, 
  Bookmark, 
  Zap, 
  Target, 
  ChevronDown
} from 'lucide-react';

interface RecommendedJob {
  id: string;
  title: string;
  matchScore: number;
  matchType: 'hot' | 'speed' | 'target' | 'stable';
  tags: string[];
  clientName: string;
  budget: string;
  deadline: string;
  duration: string;
  complexity: string;
  bannerGradient: string;
  image: string;
}

interface FreelancerRecommendationsProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onSelectJob: (jobTitle: string, budget: string) => void;
  onViewAllJobs: () => void;
}

export default function FreelancerRecommendations({ 
  lang, 
  onSelectJob, 
  onViewAllJobs 
}: FreelancerRecommendationsProps) {
  const isVN = lang === 'VN';
  const [savedJobs, setSavedJobs] = useState<string[]>([]);

  // Sample recommendations exactly mirroring the Bottom-Left screen in the mockup
  const recommendations: RecommendedJob[] = [
    {
      id: 'rec-1',
      title: isVN ? 'Thiết kế Landing Page SaaS' : 'SaaS Landing Page Design',
      matchScore: 98,
      matchType: 'hot',
      tags: ['Web Design', 'UI/UX'],
      clientName: 'TechVision Studio',
      budget: '2,500 USDC',
      deadline: '01/06/2025',
      duration: isVN ? '10 ngày' : '10 days',
      complexity: isVN ? 'Trung bình' : 'Medium',
      bannerGradient: 'from-blue-600/30 to-indigo-900/40',
      image: 'https://picsum.photos/seed/tech-vision-saas/400/250'
    },
    {
      id: 'rec-2',
      title: isVN ? 'Thiết kế Mobile App UI/UX' : 'UI/UX Mobile App Design',
      matchScore: 95,
      matchType: 'speed',
      tags: ['UI/UX Design', 'Mobile'],
      clientName: 'StartupX',
      budget: '3,200 USDC',
      deadline: '03/06/2025',
      duration: '7 - 10 ' + (isVN ? 'ngày' : 'days'),
      complexity: isVN ? 'Cao' : 'High',
      bannerGradient: 'from-purple-600/30 to-indigo-900/40',
      image: 'https://picsum.photos/seed/mobile-app-startup/400/250'
    },
    {
      id: 'rec-3',
      title: isVN ? 'Thiết kế Logo & Brand Identity' : 'Logo & Brand Identity Design',
      matchScore: 92,
      matchType: 'target',
      tags: ['Brand Design', 'Graphic'],
      clientName: 'BrandHub',
      budget: '800 USDC',
      deadline: '25/05/2025',
      duration: '3 - 5 ' + (isVN ? 'ngày' : 'days'),
      complexity: isVN ? 'Trung bình' : 'Medium',
      bannerGradient: 'from-amber-600/30 to-rose-900/40',
      image: 'https://picsum.photos/seed/brand-hub-agency/400/250'
    },
    {
      id: 'rec-4',
      title: isVN ? 'Thiết kế Dashboard Crypto' : 'Crypto Dashboard UI Design',
      matchScore: 90,
      matchType: 'stable',
      tags: ['UI/UX Design', 'Dashboard'],
      clientName: 'CryptoFinance',
      budget: '2,800 USDC',
      deadline: '02/06/2025',
      duration: '5 - 7 ' + (isVN ? 'ngày' : 'days'),
      complexity: isVN ? 'Cao' : 'High',
      bannerGradient: 'from-emerald-600/30 to-teal-900/40',
      image: 'https://picsum.photos/seed/crypto-dashboard-fin/400/250'
    }
  ];

  const handleSaveToggle = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (savedJobs.includes(id)) {
      setSavedJobs(savedJobs.filter(j => j !== id));
    } else {
      setSavedJobs([...savedJobs, id]);
    }
  };

  const getMatchBadgeIcon = (type: RecommendedJob['matchType']) => {
    switch (type) {
      case 'hot':
        return <Flame className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />;
      case 'speed':
        return <Zap className="w-3.5 h-3.5 text-blue-500 fill-blue-500" />;
      case 'target':
        return <Target className="w-3.5 h-3.5 text-emerald-500" />;
      case 'stable':
        return <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />;
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Upper Title Area */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-[#0052FF]" />
            <span>{isVN ? 'Job Recommendations cho Freelancer' : 'Job Recommendations for Freelancer'}</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-1">
            {isVN 
              ? 'Hệ thống AI đã đối chiếu hồ sơ năng lực của bạn và đề xuất danh sách công việc phù hợp nhất.' 
              : 'Our system automatically matches your verified blockchain portfolio against active job openings.'
            }
          </p>
        </div>

        <button 
          onClick={onViewAllJobs}
          className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl text-xs font-extrabold text-[#0052FF] dark:text-blue-400 transition-all cursor-pointer"
        >
          <span>{isVN ? 'Tất cả Job' : 'All Jobs'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Grid: 4 cards mapped exactly matching mockup 3 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {recommendations.map((job) => {
          const isSaved = savedJobs.includes(job.id);
          return (
            <div 
              key={job.id}
              className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl p-4 flex flex-col justify-between hover:shadow-md transition-all group relative overflow-hidden"
            >
              <div>
                {/* Image Banner Container with gradient overlay */}
                <div className="h-28 rounded-xl relative overflow-hidden flex items-center justify-center mb-4 bg-slate-900">
                  <img 
                    src={job.image} 
                    alt={job.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-80"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/rec-job-fallback/400/250';
                    }}
                  />
                  {/* Subtle dark gradient overlay for text legibility */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/30" />

                  {/* Absolute Top Rating badge and Save icon */}
                  <div className="absolute top-2 left-2 right-2 flex justify-between items-center z-10">
                    <div className="px-2.5 py-1 bg-white/95 dark:bg-[#121824]/95 rounded-lg flex items-center gap-1 shadow-sm text-[10px] font-extrabold text-slate-800 dark:text-white">
                      {getMatchBadgeIcon(job.matchType)}
                      <span>{isVN ? `Độ phù hợp: ${job.matchScore}%` : `Match: ${job.matchScore}%`}</span>
                    </div>

                    <button 
                      onClick={(e) => handleSaveToggle(job.id, e)}
                      className="w-7 h-7 bg-white/95 dark:bg-[#121824]/95 hover:bg-white text-slate-400 hover:text-slate-900 rounded-full flex items-center justify-center shadow-sm cursor-pointer"
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-blue-600 text-blue-600' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* Tags Layout matching mockup 3 */}
                <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                  {job.tags.map((tag) => (
                    <span 
                      key={tag}
                      className="px-2 py-0.5 bg-blue-50/70 dark:bg-blue-900/15 text-[#0052FF] dark:text-blue-400 text-[9px] font-extrabold rounded"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                {/* Heading details */}
                <h3 className="text-xs font-extrabold text-slate-950 dark:text-white tracking-tight leading-snug group-hover:text-[#0052FF] transition-all min-h-[32px] line-clamp-2">
                  {job.title}
                </h3>

                <div className="flex items-center gap-1.5 mt-2 text-[10px] text-slate-400 font-bold">
                  <div className="w-4 h-4 rounded-full bg-blue-100 flex items-center justify-center font-extrabold text-[8px] text-[#0052FF]">
                    C
                  </div>
                  <span className="text-slate-800 dark:text-slate-200 font-extrabold">{job.clientName}</span>
                  <CheckCircle2 className="w-3 h-3 text-blue-500 fill-blue-500/10" />
                </div>

                {/* Divider */}
                <div className="border-t border-slate-100 dark:border-slate-800/60 my-3" />

                {/* Quick spec indicators exactly matching mockup 3 */}
                <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-400 font-bold pb-2">
                  <div>
                    <span className="block uppercase tracking-wider text-[8px] text-slate-400">{isVN ? "NGÂN SÁCH" : "BUDGET"}</span>
                    <span className="text-slate-950 dark:text-white font-extrabold mt-0.5 block">{job.budget}</span>
                  </div>
                  <div>
                    <span className="block uppercase tracking-wider text-[8px] text-slate-400">{isVN ? "HẠN NỘP" : "DEADLINE"}</span>
                    <span className="text-slate-950 dark:text-white font-extrabold mt-0.5 block">{job.deadline}</span>
                  </div>
                  <div className="col-span-2 pt-1 flex items-center gap-3 border-t border-slate-100 dark:border-slate-800/40 mt-1">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>{job.duration}</span>
                    </span>
                    <span>•</span>
                    <span className="text-[#0052FF] dark:text-blue-400 font-extrabold">{job.complexity}</span>
                  </div>
                </div>

              </div>

              {/* Action Trigger Button */}
              <button 
                onClick={() => onSelectJob(job.title, job.budget)}
                className="w-full mt-4 py-2.5 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/40 dark:hover:bg-slate-800 border border-slate-200/50 dark:border-slate-800 rounded-xl text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 transition-all text-center"
              >
                {isVN ? 'Xem chi tiết' : 'View Details'}
              </button>

            </div>
          );
        })}
      </div>

      {/* Expand Collapse Link exactly like Mockup */}
      <div className="pt-4 flex justify-center">
        <button 
          onClick={onViewAllJobs}
          className="flex items-center gap-1.5 px-6 py-2.5 bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-extrabold hover:bg-slate-50 transition-all shadow-sm"
        >
          <span>{isVN ? "Xem thêm job phù hợp" : "Load more matched jobs"}</span>
          <ChevronDown className="w-4 h-4 text-slate-400" />
        </button>
      </div>

    </div>
  );
}
