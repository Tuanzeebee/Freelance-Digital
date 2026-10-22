"use client";

import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Star,
  FileText,
  CheckCircle,
  AlertCircle,
  Download,
  ExternalLink,
  Send,
  Lock,
  Briefcase,
} from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { formatBytes, formatVND, parseVND } from '../../../lib/format';
import {
  CATEGORY,
  MAX_DAYS,
  MAX_LETTER,
  MAX_VND,
  MIN_LETTER,
  MIN_VND,
  downloadAttachment,
  formatBudget,
  normalizeFigmaUrl,
  nudge,
  proposalDefaults,
  proposalTermsError,
  useJob,
  useJobMutations,
  type Attachment,
  type JobView,
} from '../../../lib/jobs';
import { useMyProfile } from '../../../lib/profile';
import { ChoiceChips } from '../project-ui';
import NdaGate from './NdaGate';

interface FreelancerApplyJobViewProps {
  lang: 'VN' | 'EN';
  job: JobView;
  onBack: () => void;
  onSubmitSuccess: () => void;
  theme: 'light' | 'dark';
}

/** The chips around a suggested value; −25% and +25% are relative to the suggestion, never to what is typed. */
const STEPS = [-25, 0, 25] as const;
/** At a limit two steps land on the same value; only "same" is kept then, so no value shows twice. */
function stepChips(base: number, lo: number, hi: number, same: string) {
  const at = (pct: (typeof STEPS)[number]) => nudge(base, pct, lo, hi);
  return STEPS.filter((pct) => pct === 0 || at(pct) !== at(0)).map((pct) => ({
    value: at(pct),
    label: pct === 0 ? same : pct < 0 ? `−${-pct}%` : `+${pct}%`,
  }));
}
/** 2500000 → "2.500.000", as a freelancer would type it (parseVND reads it back). */
const groupVND = (n: number) => n.toLocaleString('vi-VN');

export default function FreelancerApplyJobView({ lang, job: listed, onBack, onSubmitSuccess }: FreelancerApplyJobViewProps) {
  const isVN = lang === 'VN';
  // Lists always carry an nda job as a summary; the detail is full once the freelancer has signed.
  const { data: detail } = useJob(listed.access === 'summary' ? listed.job.id : undefined);
  const view = detail ?? listed;
  const locked = view.access === 'summary';
  const { job } = view;

  const jobTitle = job.title;
  // ponytail: no client-name projection yet, so every client reads "Client"
  const clientName = 'Client';
  const budgetMinMax = formatBudget(job);
  const durationDays = isVN ? `${job.duration_days} ngày` : `${job.duration_days} days`;
  const skillsList = job.skills;
  const CategoryIcon = (job.category && CATEGORY[job.category]?.icon) || Briefcase;
  // Only files the scanner passed are ever offered to a freelancer.
  const documents = view.attachments.filter((a) => a.scan_status === 'clean');
  const figmaHref = job.figma_url ? normalizeFigmaUrl(job.figma_url) : null;

  // Price and days start from the job's budget and duration (spec Đợt 3 A7), worked out once when the page
  // opens: even an nda summary carries both, so a detail arriving later never overwrites what was typed.
  const [start] = useState(() => proposalDefaults(listed.job));
  const [proposedPrice, setProposedPrice] = useState(() => (start.priceVND === null ? '' : groupVND(start.priceVND)));
  const [proposedDays, setProposedDays] = useState(() => (start.days === null ? '' : String(start.days)));
  const [coverLetter, setCoverLetter] = useState('');
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [sent, setSent] = useState<{ price: number; days: number } | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  const [toastMsg, setToastMsg] = useState('');
  const [toastTone, setToastTone] = useState<'success' | 'error'>('success');
  const [showToast, setShowToast] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const { submitProposal } = useJobMutations();
  const profile = useMyProfile();
  const me = profile.data;
  const mySkills = (me?.skills ?? []).map((s) => s.name?.trim() ?? '').filter(Boolean);
  const priceValue = parseVND(proposedPrice);

  const triggerToast = (msg: string, tone: 'success' | 'error' = 'success') => {
    setToastMsg(msg);
    setToastTone(tone);
    setShowToast(true);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setShowToast(false), tone === 'error' ? 4500 : 2500);
  };

  const t = {
    VN: {
      title: "Ứng tuyển vào Job",
      desc: "Bước cuối cùng để gửi proposal và chinh phục khách hàng.",

      projectInfo: "Thông tin dự án",
      clientLabel: "Client (tác giả)",
      budgetLabel: "Ngân sách",
      timeLabel: "Thời gian",
      skillsLabel: "Kỹ năng yêu cầu",
      deliverablesLabel: "Sản phẩm bàn giao",
      audienceLabel: "Đối tượng người dùng mục tiêu",

      docsTitle: "Tài liệu của client",
      docsEmpty: "Client chưa đính kèm tài liệu nào.",
      figmaLink: "Xem thiết kế trên Figma",
      download: "Tải",

      aboutClient: "Về client",

      yourProposal: "Đề xuất của bạn",
      priceLabel: "Giá bạn đề xuất (VND)",
      pricePlaceholder: "VD: 1.500.000",
      deliveryLabel: "Thời gian hoàn thành (ngày)",
      deliveryPlaceholder: `1 - ${MAX_DAYS}`,
      deliveryUnit: "ngày",
      letterLabel: "Lời nhắn đến client",
      letterPlaceholder: "Giới thiệu kinh nghiệm phù hợp và cách bạn sẽ thực hiện dự án.",
      btnCancel: "Hủy",
      btnSubmit: "Gửi proposal",

      yourProfile: "Hồ sơ của bạn",
      ratingSub: "đánh giá",
      skillsTag: "Kỹ năng của bạn",
      profileLoading: "Đang tải hồ sơ...",
      profileError: "Không tải được hồ sơ của bạn.",
      noSkills: "Hồ sơ chưa có kỹ năng nào.",
      pricePreview: "Bạn sẽ đề xuất",
      priceChips: "Gợi ý giá",
      daysChips: "Gợi ý thời gian",
      chipsHint: "Chỉ là gợi ý theo ngân sách và thời gian của job, bạn sửa được.",
      chipSame: "Bằng",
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
      deliverablesLabel: "Deliverables",
      audienceLabel: "Target audience",

      docsTitle: "Client documents",
      docsEmpty: "The client has not attached any documents.",
      figmaLink: "View design on Figma",
      download: "Download",

      aboutClient: "Client History",

      yourProposal: "Your Proposal",
      priceLabel: "Proposed Rate (VND)",
      pricePlaceholder: "e.g. 1,500,000",
      deliveryLabel: "Delivery Time (days)",
      deliveryPlaceholder: `1 - ${MAX_DAYS}`,
      deliveryUnit: "days",
      letterLabel: "Cover Letter / Note",
      letterPlaceholder: "Describe your relevant experience and how you will deliver the project.",
      btnCancel: "Cancel",
      btnSubmit: "Submit Proposal",

      yourProfile: "Your Profile Status",
      ratingSub: "reviews",
      skillsTag: "Your Core Skills",
      profileLoading: "Loading your profile...",
      profileError: "Could not load your profile.",
      noSkills: "Your profile has no skills yet.",
      pricePreview: "You will offer",
      priceChips: "Price suggestions",
      daysChips: "Time suggestions",
      chipsHint: "Only suggestions from the job's budget and duration; edit them freely.",
      chipSame: "Same",
      btnFullProfile: "View Full Profile",

      successTitle: "Proposal Submitted!",
      successDesc: "Smart Contract escrow framework is prepared. Client has been notified to lock deposit upon acceptance.",
      btnReturn: "Back to Job Board"
    }
  }[lang];

  // Mirrors job-service validateProposal: price MIN..MAX VND, 1..365 days, cover letter 50..1000 characters after trimming.
  const validate = (): { price: number; days: number; letter: string } | string => {
    const price = parseVND(proposedPrice);
    const terms = proposalTermsError(price, proposedDays, lang);
    if (terms || price === null) return terms ?? '';
    const days = Number(proposedDays.trim());
    const letter = coverLetter.trim();
    const n = [...letter].length;
    if (n < MIN_LETTER || n > MAX_LETTER) {
      return isVN
        ? `Lời nhắn cần từ ${MIN_LETTER} đến ${MAX_LETTER} ký tự (hiện có ${n}).`
        : `Your cover letter needs ${MIN_LETTER} to ${MAX_LETTER} characters (currently ${n}).`;
    }
    return { price, days, letter };
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitProposal.isPending) return;
    const v = validate();
    if (typeof v === 'string') {
      triggerToast(v, 'error');
      return;
    }
    try {
      await submitProposal.mutateAsync({ jobId: job.id, price_vnd: v.price, days: v.days, cover_letter: v.letter });
      setSent({ price: v.price, days: v.days });
      setShowSuccessModal(true);
    } catch (err) {
      triggerToast(errorMessage(err, lang), 'error');
    }
  };

  const handleDownload = async (a: Attachment) => {
    if (downloading) return;
    setDownloading(a.id);
    try {
      await downloadAttachment(job.id, a);
    } catch (err) {
      triggerToast(errorMessage(err, lang), 'error');
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div id="freelancer-apply-job-view" className="space-y-6">

      {/* Toast Notification */}
      <AnimatePresence>
        {showToast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            role={toastTone === 'error' ? 'alert' : 'status'}
            className={`fixed top-5 right-5 z-[130] max-w-md text-white px-5 py-3 rounded-xl shadow-xl flex items-center gap-2.5 border text-sm font-bold ${
              toastTone === 'error' ? 'bg-rose-600 border-rose-500/30' : 'bg-emerald-600 border-emerald-500/30'
            }`}
          >
            {toastTone === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle className="w-4 h-4 shrink-0" />}
            <span>{toastMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* HEADER BAR */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/60 dark:border-slate-800/60 pb-5">
        <div className="flex items-center gap-3.5 text-left">
          <button
            onClick={onBack}
            aria-label={isVN ? 'Quay lại' : 'Back'}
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

      </div>

      {/* CORE LAYOUT GRID (3 columns: Project detail, Form input, Profile overview) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

        {/* Column 1: Project details (span 3) */}
        <div className="lg:col-span-3 space-y-6">
          {/* Project card */}
          <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl p-5 space-y-4 shadow-sm text-left">
            <div className="flex items-center gap-3">
              <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-slate-200/80 dark:border-slate-700/80 shadow-sm bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                <CategoryIcon className="w-6 h-6" />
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

            {!locked && job.description && (
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold leading-relaxed whitespace-pre-line break-words">
                {job.description}
              </p>
            )}

            {!locked && job.deliverables?.length > 0 && (
              <div className="space-y-1">
                <span id="apply-deliverables" className="text-[10px] text-slate-400 font-semibold block">{t.deliverablesLabel}</span>
                <ul aria-labelledby="apply-deliverables" className="list-disc pl-4 space-y-0.5 text-xs text-slate-700 dark:text-slate-300 font-semibold">
                  {job.deliverables.map((d, i) => (
                    <li key={i} className="break-words">{d}</li>
                  ))}
                </ul>
              </div>
            )}

            {!locked && job.target_audience && (
              <div className="space-y-0.5">
                <span className="text-[10px] text-slate-400 font-semibold block">{t.audienceLabel}</span>
                <p className="text-xs text-slate-700 dark:text-slate-300 font-semibold break-words">{job.target_audience}</p>
              </div>
            )}

            <div className="space-y-3 pt-2 text-xs font-semibold">
              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-400">{t.clientLabel}</span>
                <span className="text-slate-800 dark:text-slate-200 font-extrabold flex items-center gap-1.5">
                  {clientName}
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

          {/* Client documents: clean files + Figma link (replaces the freelancer upload box); behind the NDA for a confidential job */}
          {!locked && (
            <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl p-5 space-y-3 shadow-sm text-left">
              <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                {t.docsTitle}
              </h4>

              {documents.length === 0 && !figmaHref && (
                <p className="text-[11px] font-bold text-slate-400">{t.docsEmpty}</p>
              )}

              {documents.length > 0 && (
                <ul className="space-y-2">
                  {documents.map((a) => (
                    <li
                      key={a.id}
                      className="p-2.5 bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-500 flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200 leading-none truncate" title={a.filename}>{a.filename}</p>
                          <p className="text-[10px] text-slate-400 font-semibold mt-1">{formatBytes(a.size_bytes)}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownload(a)}
                        disabled={downloading !== null}
                        aria-label={`${t.download} ${a.filename}`}
                        className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-600 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {figmaHref && (
                <a
                  href={figmaHref}
                  target="_blank"
                  rel="nofollow noopener noreferrer ugc"
                  className="flex items-center justify-between gap-2 px-3 py-2.5 bg-slate-50 dark:bg-slate-900/40 hover:bg-slate-100 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-extrabold text-[#0052FF] dark:text-blue-400 transition-colors"
                >
                  <span>{t.figmaLink}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              )}
            </div>
          )}

          {/* Client summary Card: no client stats exist yet, so only the identity */}
          <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl p-5 space-y-4 shadow-sm text-left">
            <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
              {t.aboutClient}
            </h4>
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
              <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center font-extrabold text-[10px] text-[#0052FF]">
                C
              </div>
              <span>{clientName}</span>
            </div>
          </div>
        </div>

        {/* Column 2: Proposal Form (span 6) */}
        {locked ? (
          <div className="lg:col-span-6">
            <NdaGate lang={lang} view={view} />
          </div>
        ) : (
          <div className="lg:col-span-6 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2.5rem] p-6 md:p-8 space-y-6 shadow-sm">
            <div className="border-b border-slate-100 dark:border-slate-800/60 pb-4">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white uppercase tracking-wider text-left">
                {t.yourProposal}
              </h2>
            </div>

            <form onSubmit={handleApply} className="space-y-5 text-left">
              {/* Price Proposal */}
              <div className="space-y-2">
                <label htmlFor="proposal-price" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                  {t.priceLabel}
                </label>
                <div className="flex items-center gap-3">
                  <div className="relative flex-1">
                    <input
                      id="proposal-price"
                      type="text"
                      inputMode="numeric"
                      value={proposedPrice}
                      onChange={(e) => setProposedPrice(e.target.value)}
                      placeholder={t.pricePlaceholder}
                      className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-extrabold text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-[#121824]"
                    />
                  </div>
                  <span className="text-xs font-bold text-slate-400 shrink-0">
                    {lang === 'VN' ? `Ngân sách: ${budgetMinMax}` : `Budget range: ${budgetMinMax}`}
                  </span>
                </div>
                {proposedPrice.trim() !== '' && (
                  <p className="text-[11px] font-bold text-slate-400">
                    {t.pricePreview}: <span className="text-slate-800 dark:text-slate-200 font-extrabold">{formatVND(priceValue)}</span>
                  </p>
                )}
                {start.priceVND !== null && (
                  <ChoiceChips
                    ariaLabel={t.priceChips}
                    options={stepChips(start.priceVND, MIN_VND, MAX_VND, t.chipSame)}
                    value={priceValue}
                    onPick={(n) => setProposedPrice(groupVND(n))}
                  />
                )}
              </div>

              {/* Duration */}
              <div className="space-y-2">
                <label htmlFor="proposal-days" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                  {t.deliveryLabel}
                </label>
                <input
                  id="proposal-days"
                  type="text"
                  inputMode="numeric"
                  value={proposedDays}
                  onChange={(e) => setProposedDays(e.target.value)}
                  placeholder={t.deliveryPlaceholder}
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-extrabold text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-[#121824]"
                />
                {start.days !== null && (
                  <ChoiceChips
                    ariaLabel={t.daysChips}
                    options={stepChips(start.days, 1, MAX_DAYS, t.chipSame)}
                    value={/^\d+$/.test(proposedDays.trim()) ? Number(proposedDays) : null}
                    onPick={(n) => setProposedDays(String(n))}
                  />
                )}
                {(start.priceVND !== null || start.days !== null) && <p className="text-[11px] font-semibold text-slate-400">{t.chipsHint}</p>}
              </div>

              {/* Message/Cover letter */}
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label htmlFor="proposal-letter" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                    {t.letterLabel}
                  </label>
                  <span className="text-[10px] font-bold text-slate-400">{[...coverLetter.trim()].length}/{MAX_LETTER}</span>
                </div>
                <textarea
                  id="proposal-letter"
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  placeholder={t.letterPlaceholder}
                  rows={6}
                  maxLength={MAX_LETTER}
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white leading-relaxed focus:bg-white dark:focus:bg-[#121824] outline-none resize-none"
                />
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
                  disabled={submitProposal.isPending}
                  className="px-8 py-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-extrabold rounded-2xl shadow-lg shadow-blue-500/10 cursor-pointer active:scale-95 transition-all flex items-center gap-2"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.btnSubmit}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Column 3: Your profile overview (span 3) */}
        <div className="lg:col-span-3 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl p-5 md:p-6 space-y-6 shadow-sm text-left">
          {profile.isLoading ? (
            <p role="status" className="text-xs font-bold text-slate-400">{t.profileLoading}</p>
          ) : profile.error ? (
            <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">{t.profileError}</p>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800/60 pb-4">
                {/* Procedural Avatar (no photo) */}
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-teal-500 to-emerald-500 text-white font-extrabold text-base flex items-center justify-center border border-white/10 shrink-0">
                  {(me?.display_name?.trim() || '?').slice(0, 1).toUpperCase()}
                </div>
                <div className="text-left min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-heading leading-tight">
                    {me?.display_name || '—'}
                  </h3>
                  {me?.headline && <p className="text-[11px] text-slate-400 font-bold mt-0.5">{me.headline}</p>}
                  {!!me?.rating_count && (
                    <div className="flex items-center gap-1 text-[11px] text-amber-500 mt-1">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <span className="font-extrabold text-slate-900 dark:text-white">{me.rating_avg}</span>
                      <span className="text-slate-400">({me.rating_count} {t.ratingSub})</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Your Skills tag list */}
              <div className="space-y-2 pt-2">
                <h4 className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                  {t.skillsTag}
                </h4>
                {mySkills.length === 0 ? (
                  <p className="text-[11px] font-bold text-slate-400">{t.noSkills}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {mySkills.map((skill) => (
                      <span
                        key={skill}
                        className="px-2.5 py-1 bg-slate-50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400 text-[10px] font-extrabold rounded-lg border border-slate-100 dark:border-slate-800/40"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          <button className="w-full py-3 bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-xs font-extrabold rounded-xl transition-all cursor-pointer">
            {t.btnFullProfile}
          </button>
        </div>
      </div>

      {/* SUCCESS CONFIRMATION MODAL WITH ESCROW AND SMART CONTRACT SETUP DETAIL */}
      <AnimatePresence>
        {showSuccessModal && sent && (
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
                  <span className="text-slate-900 dark:text-white">{formatVND(sent.price)}</span>
                </div>
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span className="text-slate-500">Milestone timeline:</span>
                  <span className="text-slate-900 dark:text-white">{sent.days} {t.deliveryUnit}</span>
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
