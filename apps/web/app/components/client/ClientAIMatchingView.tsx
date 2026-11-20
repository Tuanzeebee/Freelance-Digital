"use client";

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useQueryClient } from '@tanstack/react-query';
import { avatarOrDefault } from '../../../lib/avatar';
import {
  Sparkles,
  Star,
  Heart,
  Info,
  Users,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import ProfileView, { FreelancerProfileData } from '../workspace/ProfileView';
import InviteDialog from './InviteDialog';
import { api, ApiError, errorMessage } from '../../../lib/api';
import {
  CATEGORY, formatBudget, jobKeys, matchTimedOut, MAX_INVITES_PER_CALL, refreshJobMatches, useJobInvitations, useJobMatches,
  useMyJobs, type Job, type MatchedFreelancer,
} from '../../../lib/jobs';
import { toProfileData, type PublicProfile } from '../../../lib/profile';

interface ClientAIMatchingViewProps {
  lang: 'VN' | 'EN';
  /** The job to find freelancers for. */
  job?: Job;
  onEditJob: () => void;
  /** Show another of the client's jobs (the picker, or the newest open job when none is selected). */
  onSelectJob: (job: Job) => void;
  theme: 'light' | 'dark';
}

export default function ClientAIMatchingView({ lang, job, onEditJob, onSelectJob, theme }: ClientAIMatchingViewProps) {
  const isVN = lang === 'VN';

  const cat = job?.category ? CATEGORY[job.category] : null;
  const category = cat ? (isVN ? cat.vn : cat.en) : '';

  // States
  const [selectedFreelancer, setSelectedFreelancer] = useState<FreelancerProfileData | null>(null);
  const [openingProfile, setOpeningProfile] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [inviting, setInviting] = useState(false);
  const invited = new Set((useJobInvitations(job?.id).data ?? []).map((i) => i.freelancer_id));
  const canInvite = job?.status === 'open';
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // The result job-service stored for this job (ADR-058): it reruns matching itself when an edit changes
  // what the ranker reads, so opening the page never runs it again.
  const queryClient = useQueryClient();
  const matches = useJobMatches(job?.id);
  const stored = matches.data;
  const status = matchTimedOut(stored) ? 'failed' : stored?.status;
  const freelancers = stored?.matches ?? [];
  const [running, setRunning] = useState(false);
  const openJobs = (useMyJobs('open').data?.pages ?? []).flatMap((p) => p.items.map((v) => v.job));
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 4500);
  };

  const runAgain = async () => {
    if (!job) return;
    setRunning(true);
    try {
      queryClient.setQueryData(jobKeys.matches(job.id), await refreshJobMatches(job.id));
    } catch (err) {
      showToast(errorMessage(err, lang));
    } finally {
      setRunning(false);
    }
  };

  // A job published before ADR-058 has no stored result: ask for one run, once per job.
  const askedFor = useRef<string | null>(null);
  useEffect(() => {
    if (job?.status === 'open' && stored?.status === 'none' && askedFor.current !== job.id) {
      askedFor.current = job.id;
      void runAgain();
    }
  }); // every render: askedFor keeps it to one call per job

  // Opened from the sidebar with no job: show the newest open one.
  const firstOpen = openJobs[0];
  useEffect(() => {
    if (!job && firstOpen) onSelectJob(firstOpen);
  }, [job, firstOpen, onSelectJob]);

  const openProfile = async (f: MatchedFreelancer) => {
    setOpeningProfile(f.username);
    try {
      const p = await api<PublicProfile>(`/profiles/${encodeURIComponent(f.username)}`);
      setSelectedFreelancer(toProfileData(p, { ...f, score: f.final_score }));
    } catch (err) {
      showToast(errorMessage(err, lang));
    } finally {
      setOpeningProfile(null);
    }
  };

  const unavailable = matches.error instanceof ApiError && (matches.error.status === 502 || matches.error.status === 503);

  const t = {
    VN: {
      title: "AI Matching Engine",
      desc: "AI đã phân tích yêu cầu và tìm thấy những freelancer phù hợp nhất cho dự án của bạn.",
      projectInfoCard: "Thông tin dự án",
      budget: "Ngân sách",
      time: "Thời gian",
      skillsReq: "Kỹ năng yêu cầu",
      viewDetails: "Xem chi tiết job",

      aiAnalysis: "AI Phân tích",
      searching: "Đang tìm freelancer phù hợp...",
      found: (n: number) => `Tìm thấy ${n} freelancer phù hợp`,
      completed: "Hoàn thành",

      topMatches: "Top freelancer phù hợp",
      matchScore: "khớp",
      viewProfile: "Xem hồ sơ",
      loadingProfile: "Đang tải...",

      noJob: "Bạn chưa có job đang mở. Đăng một job để AI tìm freelancer phù hợp.",
      empty: "Chưa có freelancer phù hợp với job này. Hãy thử bổ sung hoặc đổi kỹ năng yêu cầu rồi chạy lại.",
      unavailable: "AI Matching tạm thời không khả dụng. Vui lòng thử lại sau ít phút.",
      retry: "Thử lại",
      notSatisfied: "Không tìm thấy phù hợp? Chỉnh sửa yêu cầu để AI tìm kiếm tốt hơn",
      editJobBtn: "Chỉnh sửa job",
      pick: (name: string) => `Chọn ${name}`,
      invited: "Đã mời",
      inviteN: (n: number) => `Mời ${n} người ứng tuyển`,
      pickedN: (n: number) => `Đã chọn ${n}/${MAX_INVITES_PER_CALL} người`,
      publishFirst: "Đăng job trước khi mời",
      pickJob: "Chọn job",
      savedAt: (at: string) => `Kết quả lưu lúc ${at}, khớp với bản job hiện tại`,
      updating: "Đang cập nhật theo bản job mới",
      runFailed: "Lần chạy AI Matching gần nhất chưa xong. Chạy lại để lấy kết quả mới.",
      runAgain: "Chạy lại",
      noResult: "Chưa có kết quả mới",
      openOnly: "AI Matching chỉ chạy cho job đang mở.",
    },
    EN: {
      title: "AI Matching Engine",
      desc: "AI has parsed your requirements and located the top matching freelancers for your project.",
      projectInfoCard: "Project Information",
      budget: "Budget",
      time: "Timeline",
      skillsReq: "Skills Required",
      viewDetails: "View job details",

      aiAnalysis: "AI Analysis",
      searching: "Finding matching freelancers...",
      found: (n: number) => `Found ${n} matching ${n === 1 ? 'freelancer' : 'freelancers'}`,
      completed: "Completed",

      topMatches: "Top Matching Freelancers",
      matchScore: "match",
      viewProfile: "View Profile",
      loadingProfile: "Loading...",

      noJob: "You have no open job yet. Post one and AI will find matching freelancers.",
      empty: "No matching freelancer yet. Try adding or changing the required skills, then run it again.",
      unavailable: "AI Matching is temporarily unavailable. Please try again in a few minutes.",
      retry: "Try again",
      notSatisfied: "Not satisfied? Refine your job specifications to help AI find better matches",
      editJobBtn: "Edit job",
      pick: (name: string) => `Select ${name}`,
      invited: "Invited",
      inviteN: (n: number) => `Invite ${n} to apply`,
      pickedN: (n: number) => `${n}/${MAX_INVITES_PER_CALL} selected`,
      publishFirst: "Publish the job before inviting",
      pickJob: "Pick a job",
      savedAt: (at: string) => `Saved at ${at}, matches the current job version`,
      updating: "Updating for the new job version",
      runFailed: "The last AI Matching run did not finish. Run it again to get new results.",
      runAgain: "Run again",
      noResult: "No new result yet",
      openOnly: "AI Matching runs for open jobs only.",
    }
  }[lang];

  const togglePick = (id: string) => {
    if (picked.includes(id)) setPicked(picked.filter((x) => x !== id));
    else if (picked.length < MAX_INVITES_PER_CALL) setPicked([...picked, id]); // one invite call takes at most 20
  };

  const toggleFavorite = (id: string) => {
    if (favorites.includes(id)) {
      setFavorites(favorites.filter(item => item !== id));
    } else {
      setFavorites([...favorites, id]);
    }
  };

  // The open jobs, plus the shown one when it is not open (a draft or closed job opened from Manage Jobs).
  const pickable = job && !openJobs.some((j) => j.id === job.id) ? [job, ...openJobs] : openJobs;
  const savedAt = stored?.matched_at
    ? new Date(stored.matched_at).toLocaleString(isVN ? 'vi-VN' : 'en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
    : '';
  // A job that is not open is never matched: no stored result there means "not run", not "searching".
  const notRun = status === 'none' && job?.status !== 'open';
  const searchingNow = matches.isLoading || status === 'pending' || (status === 'none' && !notRun);

  return (
    <div id="client-ai-matching-view" className="space-y-8">
      {/* HEADER SECTION */}
      <div data-tour="match-header" className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/60 dark:border-slate-800/60 pb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
            {t.title}
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-semibold mt-1">
            {t.desc}
          </p>
        </div>

        {pickable.length > 0 && (
          <label className="flex flex-col gap-1 md:w-72">
            <span className="sr-only">{t.pickJob}</span>
            <select
              aria-label={t.pickJob}
              value={job?.id ?? ''}
              onChange={(e) => {
                const next = pickable.find((j) => j.id === e.target.value);
                if (next) onSelectJob(next);
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 text-xs font-extrabold text-slate-800 dark:text-slate-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt"
            >
              {!job && <option value="">{t.pickJob}</option>}
              {pickable.map((j) => (
                <option key={j.id} value={j.id}>{j.title}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {!job ? (
        <div className="text-center p-12 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl">
          <p className="text-xs font-bold text-slate-400">{t.noJob}</p>
        </div>
      ) : (
      /* CORE GRID LAYOUT */
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

        {/* Left Column (Project Info & AI Progress) */}
        <div data-tour="match-brief" className="space-y-6 lg:col-span-1">
          {/* Project Details Card */}
          <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2rem] p-6 space-y-5 shadow-sm">
            <div className="flex justify-between items-start">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                {t.projectInfoCard}
              </h3>
              <span className="px-2.5 py-1 bg-blue-50 dark:bg-blue-900/15 text-blue-600 dark:text-blue-400 rounded-lg text-[10px] font-extrabold">
                {category}
              </span>
            </div>

            <div className="space-y-4">
              <h4 className="text-base font-extrabold text-slate-800 dark:text-slate-100 leading-snug">
                {job.title}
              </h4>

              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-400">{t.budget}:</span>
                  <span className="font-extrabold text-slate-800 dark:text-slate-200">{formatBudget(job)}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-400">{t.time}:</span>
                  <span className="font-extrabold text-slate-800 dark:text-slate-200">{job.duration_days} {isVN ? 'ngày' : 'days'}</span>
                </div>
              </div>

              {/* Skills required list */}
              <div className="space-y-2 pt-2">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest block">
                  {t.skillsReq}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {job.skills.map((skill) => (
                    <span
                      key={skill}
                      className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-extrabold rounded-lg"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <button className="w-full py-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/60 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 text-xs font-extrabold transition-all cursor-pointer">
              {t.viewDetails}
            </button>
          </div>

          {/* AI Analysis Card */}
          <div className="bg-gradient-to-br from-blue-50/40 to-indigo-50/20 dark:from-blue-950/20 dark:to-transparent border border-blue-100 dark:border-blue-900/30 rounded-[2rem] p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-blue-600 text-white rounded-lg">
                <Sparkles className="w-4 h-4" />
              </div>
              <span className="text-sm font-extrabold font-heading text-slate-950 dark:text-white uppercase tracking-wider">
                {t.aiAnalysis}
              </span>
            </div>

            <div className="space-y-3 pt-2 text-xs">
              <div role="status" className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
                <span className={`w-1.5 h-1.5 rounded-full ${status === 'failed' ? 'bg-amber-500' : 'bg-blue-600'} ${searchingNow ? 'motion-safe:animate-pulse' : ''}`}></span>
                <span className="font-bold">
                  {matches.isError ? '—' : status === 'ready' ? t.found(freelancers.length) : status === 'failed' || notRun ? t.noResult : t.searching}
                </span>
              </div>
              {stored?.stale && status === 'pending' && (
                <p className="pl-4 font-semibold text-slate-500 dark:text-slate-400">{t.updating}</p>
              )}
              {status === 'ready' && savedAt && (
                <p className="pl-4 font-semibold text-slate-500 dark:text-slate-400">{t.savedAt(savedAt)}</p>
              )}
            </div>

            {job.status === 'open' && (status === 'ready' || status === 'failed') && (
              <button
                type="button"
                onClick={runAgain}
                disabled={running}
                className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline cursor-pointer disabled:opacity-60 disabled:cursor-wait"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${running ? 'motion-safe:animate-spin' : ''}`} />
                {status === 'failed' ? t.retry : t.runAgain}
              </button>
            )}

            {status === 'ready' && (
              <div className="space-y-1.5 pt-4">
                <div className="flex justify-between text-[10px] font-extrabold text-slate-400">
                  <span>{t.completed}</span>
                  <span className="text-blue-600 dark:text-blue-400 font-extrabold">100%</span>
                </div>
                <div className="w-full h-2 bg-slate-200/50 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full w-full bg-gradient-to-r from-blue-600 to-indigo-500 rounded-full" />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Top matched freelancers list */}
        <div data-tour="match-results" className="lg:col-span-2 space-y-6">
          <div className="flex justify-between items-center">
            <h3 className="text-base font-extrabold font-heading text-slate-900 dark:text-white">
              {t.topMatches}
            </h3>
          </div>

          {searchingNow && freelancers.length === 0 ? (
            <p className="text-xs font-bold text-slate-400 text-center py-12">{t.searching}</p>
          ) : notRun ? (
            <div className="text-center p-12 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl space-y-3">
              <Users className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-xs font-bold text-slate-400">{t.openOnly}</p>
            </div>
          ) : status === 'failed' && freelancers.length === 0 ? (
            <div role="alert" className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/20 rounded-2xl p-4">
              <p className="text-xs text-amber-700 dark:text-amber-400 font-bold">{t.runFailed}</p>
            </div>
          ) : matches.isError ? (
            <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4">
              <p className="text-xs text-red-600 dark:text-red-400 font-bold">{unavailable ? t.unavailable : errorMessage(matches.error, lang)}</p>
              <button type="button" onClick={() => matches.refetch()} className="mt-2 text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline cursor-pointer">
                {t.retry}
              </button>
            </div>
          ) : freelancers.length === 0 ? (
            <div className="text-center p-12 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl space-y-3">
              <Users className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-xs font-bold text-slate-400">{t.empty}</p>
            </div>
          ) : (
          <div className="space-y-4">
            {freelancers.map((freelancer, index) => {
              const isFav = favorites.includes(freelancer.id);
              const name = freelancer.display_name || freelancer.username;
              const isPicked = picked.includes(freelancer.id);
              const wasInvited = invited.has(freelancer.id);
              return (
                <motion.div
                  key={freelancer.id}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.1 }}
                  className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all relative overflow-hidden"
                >
                  {/* Subtle Badge ranking 1, 2, 3 */}
                  <div className="absolute top-0 left-0 w-8 h-8 bg-slate-50 dark:bg-slate-800 flex items-center justify-center rounded-br-2xl text-[10px] font-extrabold text-slate-400 dark:text-slate-500">
                    {index + 1}
                  </div>

                  <div className="flex items-start md:items-center gap-4 pt-2 md:pt-0">
                    <input
                      type="checkbox"
                      aria-label={t.pick(name)}
                      checked={isPicked}
                      onChange={() => togglePick(freelancer.id)}
                      disabled={!canInvite || wasInvited || (!isPicked && picked.length >= MAX_INVITES_PER_CALL)}
                      className="mt-1 md:mt-0 w-4 h-4 shrink-0 accent-blue-600 cursor-pointer disabled:cursor-not-allowed"
                    />
                    <img
                      src={avatarOrDefault(freelancer.avatar_url, freelancer.id)}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-full object-cover shadow-sm border border-white/10 shrink-0"
                    />

                    <div className="text-left space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold font-heading text-slate-900 dark:text-white">
                          {freelancer.display_name || freelancer.username}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/15 text-blue-600 dark:text-blue-400 text-[10px] font-extrabold">
                          {Math.round(freelancer.final_score * 100)}% {t.matchScore}
                        </span>
                        {wasInvited && (
                          <span className="px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-400 text-[10px] font-extrabold">{t.invited}</span>
                        )}
                      </div>

                      {freelancer.title && (
                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                          {freelancer.title}
                        </p>
                      )}

                      {/* Tags */}
                      <div className="flex flex-wrap gap-1.5 pt-1.5">
                        {freelancer.skills.map((skill) => (
                          <span
                            key={skill}
                            className="px-2 py-0.5 bg-slate-50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 text-[10px] font-bold rounded-lg border border-slate-100 dark:border-slate-800/40"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Rating & Actions */}
                  <div className="flex flex-row md:flex-col items-end justify-between md:justify-center gap-4 shrink-0 border-t md:border-t-0 border-slate-100 dark:border-slate-800/60 pt-4 md:pt-0">
                    {freelancer.rating > 0 && (
                      <div className="flex items-center md:justify-end gap-1 text-xs">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        <span className="font-extrabold text-slate-900 dark:text-white">{freelancer.rating.toFixed(1)}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => toggleFavorite(freelancer.id)}
                        className={`p-2.5 rounded-xl border transition-all ${
                          isFav
                            ? 'bg-rose-50 border-rose-200 text-rose-500'
                            : 'bg-white dark:bg-[#121824] border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-500'
                        }`}
                        title={isVN ? 'Lưu yêu thích' : 'Favorite'}
                      >
                        <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
                      </button>

                      {freelancer.username && (
                        <button 
                          onClick={() => openProfile(freelancer)}
                          disabled={openingProfile !== null}
                          className="px-4 py-2.5 bg-blue-50 dark:bg-blue-900/10 hover:bg-blue-100 dark:hover:bg-blue-900/20 text-blue-600 dark:text-blue-400 text-xs font-extrabold rounded-xl transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                        >
                          {openingProfile === freelancer.username ? t.loadingProfile : t.viewProfile}
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
          )}

          {/* Invite bar: the picked freelancers, once the job is open */}
          {freelancers.length > 0 && (
            <div className="sticky bottom-4 z-10 p-4 bg-white/95 dark:bg-[#121824]/95 backdrop-blur border border-slate-200/60 dark:border-slate-800 rounded-2xl shadow-lg flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{canInvite ? t.pickedN(picked.length) : t.publishFirst}</span>
              <button
                type="button"
                onClick={() => setInviting(true)}
                disabled={!canInvite || picked.length === 0}
                className="px-4 py-2 bg-brand-cobalt hover:opacity-90 text-white text-xs font-extrabold rounded-xl cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t.inviteN(picked.length)}
              </button>
            </div>
          )}

          {/* Bottom actions */}
          <div className="space-y-4 pt-2">
            {/* Alert bar */}
            <div className="p-4 bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Info className="w-5 h-5 text-blue-500 shrink-0" />
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 text-center sm:text-left leading-normal">
                  {t.notSatisfied}
                </span>
              </div>
              <button
                onClick={onEditJob}
                className="px-4 py-2 bg-white dark:bg-[#121824] hover:bg-slate-50 border border-slate-200 dark:border-slate-700/80 text-xs font-extrabold rounded-xl text-slate-800 dark:text-slate-200 cursor-pointer shadow-sm shrink-0 transition-transform active:scale-95"
              >
                {t.editJobBtn}
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {inviting && job && (
        <InviteDialog lang={lang} jobId={job.id} freelancerIds={picked} onClose={() => setInviting(false)} onDone={() => setPicked([])} />
      )}

      {/* Toast: the public profile could not be loaded */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            role="alert"
            className="fixed top-5 right-5 z-[130] max-w-md text-white px-5 py-3 rounded-xl shadow-xl flex items-center gap-2.5 border text-sm font-bold bg-rose-600 border-rose-500/30"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FREELANCER PROFILE VIEW: the freelancer's real public profile, read-only for the client */}
      <AnimatePresence>
        {selectedFreelancer && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[120] bg-bg-primary overflow-y-auto flex flex-col"
          >
            {/* Embedded Profile View */}
            <ProfileView
              lang={lang}
              theme={theme}
              profileData={selectedFreelancer}
              isClientViewing={true}
              onClose={() => setSelectedFreelancer(null)}
              onBack={() => setSelectedFreelancer(null)}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
