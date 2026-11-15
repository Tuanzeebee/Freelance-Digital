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
  Banknote,
  CalendarDays,
  UserRound,
  ArrowRight,
  Lightbulb,
} from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { formatBytes, formatVND, parseVND } from '../../../lib/format';
import {
  MAX_DAYS,
  MAX_LETTER,
  MAX_VND,
  MIN_LETTER,
  MIN_VND,
  downloadAttachment,
  isImageAttachment,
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
import { useQueryClient } from '@tanstack/react-query';
import { MY_PROFILE_KEY, updateMyProfile, useMyProfile } from '../../../lib/profile';
import { applyMissing } from '../../../lib/profileLevel';
import ProfileSkillsEditor from '../workspace/ProfileSkillsEditor';
import { ChoiceChips } from '../project-ui';
import NdaGate from './NdaGate';
import { JobLogo } from '../shared/JobLogo';
import { AttachmentImages } from '../shared/AttachmentImages';
import styles from './apply-job.module.css';

interface FreelancerApplyJobViewProps {
  lang: 'VN' | 'EN';
  job: JobView;
  onBack: () => void;
  onSubmitSuccess: () => void;
  onViewProfile?: () => void;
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

export default function FreelancerApplyJobView({ lang, job: listed, onBack, onSubmitSuccess, onViewProfile }: FreelancerApplyJobViewProps) {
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
  // Only files the scanner passed are ever offered to a freelancer.
  const documents = view.attachments.filter((a) => a.scan_status === 'clean');
  // Images show inline (the server only lists approved ones to a freelancer, ADR-035); other files stay a download list.
  const images = documents.filter(isImageAttachment);
  const files = documents.filter((a) => !isImageAttachment(a));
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
  // Apply Now needs a headline and one skill; only checked once the profile has loaded.
  const missing = me ? applyMissing(me) : [];
  const checkRef = useRef<HTMLElement>(null);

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
    if (submitProposal.isPending || missing.length) return;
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
    <div id="freelancer-apply-job-view" className={styles.page}>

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

      <header className={styles.header}>
        <button type="button" onClick={onBack} aria-label={isVN ? 'Quay lại' : 'Back'} className={styles.back}><ArrowLeft aria-hidden="true" />{isVN ? 'Quay lại danh sách job' : 'Back to job list'}</button>
        <h1>{t.title}</h1>
        <p>{isVN ? 'Gửi đề xuất của bạn và thể hiện bạn là ứng viên phù hợp nhất cho dự án này.' : 'Send your proposal and show why you are a great fit for this project.'}</p>
      </header>

      <div className={styles.columns}>
        <div className={styles.projectColumn}>
          <section className={styles.panel} aria-label={t.projectInfo}>
            <h2>{isVN ? 'Chi tiết dự án' : 'Project details'}</h2>
            <div className={styles.projectHeading}>
              <JobLogo job={job} size={70} />
              <div><span className={styles.escrow}><Lock aria-hidden="true" />Escrow Protected</span><h3>{jobTitle}</h3></div>
            </div>
            {!locked && job.description && <p className={styles.description}>{job.description}</p>}
            <dl className={styles.details}>
              {!locked && job.deliverables?.length > 0 && <div><dt><FileText aria-hidden="true" /><span id="apply-deliverables">{t.deliverablesLabel}</span></dt><dd><ul aria-labelledby="apply-deliverables">{job.deliverables.map((d, i) => <li key={i}>{d}</li>)}</ul></dd></div>}
              {!locked && job.target_audience && <div><dt><UserRound aria-hidden="true" />{t.audienceLabel}</dt><dd>{job.target_audience}</dd></div>}
              <div><dt><UserRound aria-hidden="true" />{t.clientLabel}</dt><dd>{clientName}</dd></div>
              <div><dt><Banknote aria-hidden="true" />{t.budgetLabel}</dt><dd className={styles.budget}>{budgetMinMax}</dd></div>
              <div><dt><CalendarDays aria-hidden="true" />{t.timeLabel}</dt><dd>{durationDays}</dd></div>
              <div><dt><FileText aria-hidden="true" />{t.skillsLabel}</dt><dd className={styles.skills}>{skillsList.map(skill => <span key={skill}>{skill}</span>)}</dd></div>
            </dl>
          </section>

          {!locked && <section className={styles.panel} aria-label={t.docsTitle}>
            <div className={styles.sectionHeading}><h2>{t.docsTitle}</h2><span>{documents.length} {isVN ? 'tệp' : 'files'}</span></div>
            {documents.length === 0 && !figmaHref && <p className={styles.muted}>{t.docsEmpty}</p>}
            <AttachmentImages lang={lang} jobId={job.id} items={images} onDownload={handleDownload} />
            <ul className={styles.documents} aria-label={t.docsTitle}>{files.map(a => <li key={a.id}>
              <FileText aria-hidden="true" /><div><strong title={a.filename}>{a.filename}</strong><small>{formatBytes(a.size_bytes)}</small></div>
              <button type="button" onClick={() => handleDownload(a)} disabled={downloading !== null} aria-label={`${t.download} ${a.filename}`}><Download aria-hidden="true" /></button>
            </li>)}</ul>
            {figmaHref && <a className={styles.figma} href={figmaHref} target="_blank" rel="nofollow noopener noreferrer ugc"><ExternalLink aria-hidden="true" /><span>{t.figmaLink}</span><ArrowRight aria-hidden="true" /></a>}
          </section>}

          <section className={styles.panel}><h2>{t.aboutClient}</h2><div className={styles.client}><div aria-hidden="true" className={styles.clientAvatar} /><strong>{clientName}</strong></div></section>
        </div>

        {locked ? <div className={styles.gate}><NdaGate lang={lang} view={view} /></div> : <section className={`${styles.panel} ${styles.proposal}`} aria-label={t.yourProposal}>
          <h2>{t.yourProposal}</h2>
          <p className={styles.formIntro}>{isVN ? 'Hãy đưa ra đề xuất chi tiết, rõ ràng và thuyết phục để tăng cơ hội được chọn.' : 'Make your proposal clear and specific to help the client choose.'}</p>
          {missing.length > 0 && <ApplyProfileCheck lang={lang} missing={missing} sectionRef={checkRef} />}
          <form onSubmit={handleApply} className={styles.form}>
            <div className={styles.field}>
              <label htmlFor="proposal-price">{t.priceLabel}<span aria-hidden="true"> *</span></label>
              <div className={styles.inputWrap}><Banknote aria-hidden="true" /><input id="proposal-price" type="text" inputMode="numeric" aria-required="true" value={proposedPrice} onChange={e => setProposedPrice(e.target.value)} placeholder={t.pricePlaceholder} /><span>VND</span></div>
              <p className={styles.budgetHint}>{t.budgetLabel}: {budgetMinMax}</p>
              {start.priceVND !== null && <ChoiceChips ariaLabel={t.priceChips} options={stepChips(start.priceVND, MIN_VND, MAX_VND, t.chipSame).map(o => ({ ...o, description: formatVND(o.value) }))} value={priceValue} onPick={n => setProposedPrice(groupVND(n))} />}
              {proposedPrice.trim() !== '' && <p className={styles.hint}><Lightbulb aria-hidden="true" /><span>{t.pricePreview}: <strong>{formatVND(priceValue)}</strong></span></p>}
            </div>

            <div className={styles.field}>
              <label htmlFor="proposal-days">{t.deliveryLabel}<span aria-hidden="true"> *</span></label>
              <div className={styles.inputWrap}><CalendarDays aria-hidden="true" /><input id="proposal-days" type="text" inputMode="numeric" aria-required="true" value={proposedDays} onChange={e => setProposedDays(e.target.value)} placeholder={t.deliveryPlaceholder} /><span>{t.deliveryUnit}</span></div>
              {start.days !== null && <ChoiceChips ariaLabel={t.daysChips} options={stepChips(start.days, 1, MAX_DAYS, t.chipSame).map(o => ({ ...o, description: `${o.value} ${t.deliveryUnit}` }))} value={/^\d+$/.test(proposedDays.trim()) ? Number(proposedDays) : null} onPick={n => setProposedDays(String(n))} />}
              {(start.priceVND !== null || start.days !== null) && <p className={styles.hint}><Lightbulb aria-hidden="true" /><span>{t.chipsHint}</span></p>}
            </div>

            <div className={styles.field}>
              <label htmlFor="proposal-letter">{t.letterLabel}<span aria-hidden="true"> *</span></label>
              <div className={styles.letter}><textarea id="proposal-letter" aria-required="true" value={coverLetter} onChange={e => setCoverLetter(e.target.value)} placeholder={t.letterPlaceholder} rows={6} maxLength={MAX_LETTER} /><p aria-live="polite">{[...coverLetter.trim()].length}/{MAX_LETTER}</p></div>
            </div>
            {missing.length > 0 && <p className={styles.checkReason}>{isVN
              ? `Bổ sung ${missing.length === 2 ? 'tiêu đề và kỹ năng' : missing[0] === 'headline' ? 'tiêu đề hồ sơ' : 'kỹ năng'} để gửi proposal.`
              : `Add ${missing.length === 2 ? 'a headline and a skill' : missing[0] === 'headline' ? 'a profile headline' : 'a skill'} to send the proposal.`}{' '}
              <button type="button" onClick={() => { checkRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); checkRef.current?.querySelector<HTMLElement>('input, button')?.focus(); }}>{isVN ? 'Bổ sung ngay' : 'Add it now'}</button></p>}
            <div className={styles.actions}><button type="button" onClick={onBack}>{t.btnCancel}</button><button type="submit" disabled={submitProposal.isPending || missing.length > 0} data-blocked={missing.length > 0 || undefined} className={styles.submit}><Send aria-hidden="true" />{t.btnSubmit}</button></div>
          </form>
        </section>}

        <aside className={`${styles.panel} ${styles.profile}`} aria-label={t.yourProfile}>
          <h2>{t.yourProfile}</h2>
          {profile.isLoading ? <p role="status" className={styles.muted}>{t.profileLoading}</p> : profile.error ? <p role="alert" className={styles.error}>{t.profileError}</p> : <>
            <div className={styles.identity}>
              <div className={styles.avatar} aria-hidden="true">{(me?.display_name?.trim() || '?').slice(0, 1).toUpperCase()}</div>
              <div><h3>{me?.display_name || '—'}</h3>{me?.headline && <p>{me.headline}</p>}</div>
            </div>
            {!!me?.rating_count && <div className={styles.rating}><Star aria-hidden="true" /><strong>{me.rating_avg}</strong><span>({me.rating_count} {t.ratingSub})</span></div>}
            <section className={styles.profileSkills}><h3>{t.skillsTag}</h3>{mySkills.length === 0 ? <p className={styles.muted}>{t.noSkills}</p> : <div className={styles.skills}>{mySkills.map(skill => <span key={skill}>{skill}</span>)}</div>}</section>
          </>}
          {onViewProfile && <button type="button" onClick={onViewProfile} className={styles.fullProfile}><UserRound aria-hidden="true" />{t.btnFullProfile}<ArrowRight aria-hidden="true" /></button>}
        </aside>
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

/** Fills what Apply Now needs (headline, one skill) in place; the proposal being typed stays in the parent. */
function ApplyProfileCheck({ lang, missing, sectionRef }: { lang: 'VN' | 'EN'; missing: ('headline' | 'skills')[]; sectionRef: React.RefObject<HTMLElement | null> }) {
  const isVN = lang === 'VN';
  const qc = useQueryClient();
  const [headline, setHeadline] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const saveHeadline = async () => {
    const value = headline.trim();
    if (!value || saving) return;
    setSaving(true); setError('');
    try {
      await updateMyProfile({ headline: value });
      await qc.invalidateQueries({ queryKey: MY_PROFILE_KEY });
    } catch (err) {
      setError(errorMessage(err, lang)); // the typed headline stays
    } finally {
      setSaving(false);
    }
  };
  return <section ref={sectionRef} aria-labelledby="apply-check-title" className={styles.check}>
    <h3 id="apply-check-title">{isVN ? 'Bổ sung hồ sơ' : 'Complete your profile'}</h3>
    <p>{isVN ? 'Client đọc tiêu đề và kỹ năng của bạn đầu tiên. Bổ sung một lần, những lần sau ứng tuyển ngay.' : 'Clients read your headline and skills first. Add them once and apply straight away next time.'}</p>
    {missing.includes('headline') && <div className={styles.field}>
      <label htmlFor="apply-check-headline">{isVN ? 'Tiêu đề hồ sơ' : 'Profile headline'}</label>
      <div className={styles.checkRow}>
        <div className={styles.inputWrap}><input id="apply-check-headline" type="text" maxLength={160} value={headline} onChange={e => setHeadline(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void saveHeadline(); } }}
          placeholder={isVN ? 'VD: UI designer cho ứng dụng SaaS' : 'e.g. UI designer for SaaS apps'} /></div>
        <button type="button" onClick={saveHeadline} disabled={saving || !headline.trim()} aria-busy={saving || undefined}>{isVN ? 'Lưu và tiếp tục' : 'Save and continue'}</button>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </div>}
    {missing.includes('skills') && <ProfileSkillsEditor lang={lang} compact />}
  </section>;
}
