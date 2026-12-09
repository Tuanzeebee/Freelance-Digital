"use client";

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useQueryClient } from '@tanstack/react-query';
import { avatarOrDefault } from '../../../lib/avatar';
import { AlertCircle, ArrowLeft, MessageSquare, RefreshCw, Sparkles, Star, Users } from 'lucide-react';
import ProfileView, { FreelancerProfileData } from '../workspace/ProfileView';
import InviteDialog from './InviteDialog';
import ChatOpenError from '../workspace/chat/ChatOpenError';
import { useOpenChatAbout } from '../workspace/chat/useOpenChatAbout';
import { api, ApiError, errorMessage } from '../../../lib/api';
import {
  CATEGORY, formatBudget, formatSavedAt, jobKeys, matchTimedOut, MAX_INVITES_PER_CALL, refreshJobMatches, useJobInvitations, useJobMatches,
  type Job, type MatchedFreelancer,
} from '../../../lib/jobs';
import { toProfileData, type PublicProfile } from '../../../lib/profile';
import styles from './ai-matching.module.css';

interface ClientAIMatchingViewProps {
  lang: 'VN' | 'EN';
  /** The job to find freelancers for. */
  job?: Job;
  onEditJob: () => void;
  /** Back to Manage Jobs, the only way into this page (ADR-058). */
  onBack: () => void;
  theme: 'light' | 'dark';
}

export default function ClientAIMatchingView({ lang, job, onEditJob, onBack, theme }: ClientAIMatchingViewProps) {
  const isVN = lang === 'VN';

  const cat = job?.category ? CATEGORY[job.category] : null;
  const category = cat ? (isVN ? cat.vn : cat.en) : '';

  // States
  const [selectedFreelancer, setSelectedFreelancer] = useState<FreelancerProfileData | null>(null);
  const [openingProfile, setOpeningProfile] = useState<string | null>(null);
  // Message a match straight away: about this job once they applied or were invited, a plain chat before that.
  const chat = useOpenChatAbout();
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
      back: "Quay lại Quản lý job",
      projectInfoCard: "Thông tin dự án",
      budget: "Ngân sách",
      time: "Thời gian",
      skillsReq: "Kỹ năng yêu cầu",

      aiAnalysis: "AI phân tích",
      searching: "Đang tìm freelancer phù hợp…",
      found: (n: number) => `Tìm thấy ${n} freelancer phù hợp`,

      topMatches: "Top freelancer phù hợp",
      matchScore: "khớp",
      viewProfile: "Xem hồ sơ",
      loadingProfile: "Đang tải…",

      noJob: "Mở AI Matching từ nút trên mỗi job trong Quản lý job.",
      empty: "Chưa có freelancer phù hợp với job này. Thử bổ sung hoặc đổi kỹ năng yêu cầu.",
      unavailable: "AI Matching tạm thời không khả dụng. Vui lòng thử lại sau ít phút.",
      retry: "Thử lại",
      notSatisfied: "Chưa ưng danh sách? Sửa kỹ năng hoặc mô tả job, AI sẽ tự tìm lại theo bản mới.",
      editJobBtn: "Chỉnh sửa job",
      pick: (name: string) => `Chọn ${name}`,
      invited: "Đã mời",
      inviteN: (n: number) => `Mời ${n} người ứng tuyển`,
      pickedN: (n: number) => `Đã chọn ${n}/${MAX_INVITES_PER_CALL} người`,
      publishFirst: "Đăng job trước khi mời",
      closedJob: "Job đã đóng, không mời thêm được",
      savedAt: (at: string) => `Kết quả lưu lúc ${at}, khớp với bản job hiện tại`,
      updating: "Đang cập nhật theo bản job mới",
      runFailed: "Lần chạy AI Matching gần nhất chưa xong. Bấm Thử lại để lấy kết quả mới.",
      noResult: "Chưa có kết quả mới",
      openOnly: "AI Matching chỉ chạy cho job đang mở.",
    },
    EN: {
      title: "AI Matching Engine",
      desc: "AI has parsed your requirements and located the top matching freelancers for your project.",
      back: "Back to Manage Jobs",
      projectInfoCard: "Project information",
      budget: "Budget",
      time: "Timeline",
      skillsReq: "Skills required",

      aiAnalysis: "AI Analysis",
      searching: "Finding matching freelancers…",
      found: (n: number) => `Found ${n} matching ${n === 1 ? 'freelancer' : 'freelancers'}`,

      topMatches: "Top matching freelancers",
      matchScore: "match",
      viewProfile: "View profile",
      loadingProfile: "Loading…",

      noJob: "Open AI Matching from the button on each job in Manage Jobs.",
      empty: "No matching freelancer yet. Try adding or changing the required skills.",
      unavailable: "AI Matching is temporarily unavailable. Please try again in a few minutes.",
      retry: "Try again",
      notSatisfied: "Not happy with the list? Change the skills or description and AI matches the new version by itself.",
      editJobBtn: "Edit job",
      pick: (name: string) => `Select ${name}`,
      invited: "Invited",
      inviteN: (n: number) => `Invite ${n} to apply`,
      pickedN: (n: number) => `${n}/${MAX_INVITES_PER_CALL} selected`,
      publishFirst: "Publish the job before inviting",
      closedJob: "This job is closed, no more invitations",
      savedAt: (at: string) => `Saved at ${at}, matches the current job version`,
      updating: "Updating for the new job version",
      runFailed: "The last AI Matching run did not finish. Use Try again to get new results.",
      noResult: "No new result yet",
      openOnly: "AI Matching runs for open jobs only.",
    }
  }[lang];

  const togglePick = (id: string) => {
    if (picked.includes(id)) setPicked(picked.filter((x) => x !== id));
    else if (picked.length < MAX_INVITES_PER_CALL) setPicked([...picked, id]); // one invite call takes at most 20
  };

  const savedAt = stored?.matched_at ? formatSavedAt(stored.matched_at) : '';
  // A job that is not open is never matched: no stored result there means "not run", not "searching".
  const notRun = status === 'none' && job?.status !== 'open';
  const searchingNow = matches.isLoading || status === 'pending' || (status === 'none' && !notRun);

  return (
    <div id="client-ai-matching-view" className={styles.page}>
      <header data-tour="match-header" className={styles.header}>
        <button type="button" onClick={onBack} className={styles.back}><ArrowLeft aria-hidden="true" />{t.back}</button>
        <h1>{t.title}</h1>
        <p>{t.desc}</p>
      </header>

      {!job ? (
        <div className={styles.state}>{t.noJob}</div>
      ) : (
        <div className={styles.columns}>
          <main data-tour="match-results" className={styles.main}>
            <h2>{t.topMatches}</h2>

            {searchingNow && freelancers.length === 0 ? (
              <div className={styles.state}>{t.searching}</div>
            ) : notRun ? (
              <div className={styles.state}><Users aria-hidden="true" />{t.openOnly}</div>
            ) : status === 'failed' && freelancers.length === 0 ? (
              <div role="alert" className={styles.alert}>{t.runFailed}</div>
            ) : matches.isError ? (
              <div role="alert" className={styles.alert} data-tone="error">
                {unavailable ? t.unavailable : errorMessage(matches.error, lang)}
                <button type="button" onClick={() => matches.refetch()}>{t.retry}</button>
              </div>
            ) : freelancers.length === 0 ? (
              <div className={styles.state}><Users aria-hidden="true" />{t.empty}</div>
            ) : (
              <ol className={styles.results}>
                {freelancers.map((freelancer, index) => {
                  const name = freelancer.display_name || freelancer.username;
                  const isPicked = picked.includes(freelancer.id);
                  const wasInvited = invited.has(freelancer.id);
                  const pct = Math.round(freelancer.final_score * 100);
                  return (
                    <li key={freelancer.id} className={styles.row} data-selected={isPicked}>
                      <span className={styles.number} aria-hidden="true">{index + 1}</span>
                      <input
                        type="checkbox"
                        aria-label={t.pick(name)}
                        checked={isPicked}
                        onChange={() => togglePick(freelancer.id)}
                        disabled={!canInvite || wasInvited || (!isPicked && picked.length >= MAX_INVITES_PER_CALL)}
                        className={styles.check}
                      />
                      <img src={avatarOrDefault(freelancer.avatar_url, freelancer.id)} alt="" referrerPolicy="no-referrer" className={styles.avatar} />
                      <div className={styles.identity}>
                        <h3>{name}{wasInvited && <span className={styles.invited}>{t.invited}</span>}</h3>
                        {freelancer.title && <p>{freelancer.title}</p>}
                        <div className={styles.skills}>{freelancer.skills.map((skill) => <span key={skill}>{skill}</span>)}</div>
                      </div>
                      <div className={styles.fit}>
                        <div className={styles.ring} style={{ '--fit': `${pct}%` } as React.CSSProperties}><span>{pct}%</span></div>
                        <small>{t.matchScore}</small>
                      </div>
                      {freelancer.rating > 0 && (
                        <div className={styles.rating}><Star aria-hidden="true" />{freelancer.rating.toFixed(1)}</div>
                      )}
                      <div className={styles.rowActions}>
                        <button
                          type="button"
                          onClick={() => chat.open({ kind: 'job', id: job.id }, { peer: freelancer.id, fallbackPeer: freelancer.id })}
                          disabled={chat.opening}
                          aria-label={isVN ? `Nhắn tin cho ${name}` : `Message ${name}`}
                          title={isVN ? 'Nhắn tin' : 'Message'}
                          className={styles.iconButton}
                        >
                          <MessageSquare aria-hidden="true" />
                        </button>
                        {freelancer.username && (
                          <button type="button" onClick={() => openProfile(freelancer)} disabled={openingProfile !== null} className={styles.profileButton}>
                            {openingProfile === freelancer.username ? t.loadingProfile : t.viewProfile}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            <ChatOpenError lang={lang} failed={chat.failed} hidden={chat.hidden} />

            {freelancers.length > 0 && (
              <div className={styles.inviteBar}>
                <span>{canInvite ? t.pickedN(picked.length) : job.status === 'closed' ? t.closedJob : t.publishFirst}</span>
                <button type="button" onClick={() => setInviting(true)} disabled={!canInvite || picked.length === 0} className={styles.primaryButton}>
                  {t.inviteN(picked.length)}
                </button>
              </div>
            )}
          </main>

          <aside data-tour="match-brief" className={styles.side}>
            <section>
              <h2>{t.projectInfoCard}</h2>
              {category && <span className={styles.pill}>{category}</span>}
              <h3>{job.title}</h3>
              <dl className={styles.facts}>
                <div><dt>{t.budget}</dt><dd>{formatBudget(job)}</dd></div>
                <div><dt>{t.time}</dt><dd>{job.duration_days} {isVN ? 'ngày' : 'days'}</dd></div>
              </dl>
              {job.skills.length > 0 && (
                <div className={styles.skills} aria-label={t.skillsReq}>{job.skills.map((skill) => <span key={skill}>{skill}</span>)}</div>
              )}
            </section>

            <section>
              <h2><Sparkles aria-hidden="true" />{t.aiAnalysis}</h2>
              <div role="status" className={styles.status}>
                <span className={styles.dot} data-tone={status === 'failed' ? 'warn' : undefined} data-busy={searchingNow} />
                <span>{matches.isError ? '—' : status === 'ready' ? t.found(freelancers.length) : status === 'failed' || notRun ? t.noResult : t.searching}</span>
              </div>
              {stored?.stale && status === 'pending' && <p className={styles.note}>{t.updating}</p>}
              {status === 'ready' && savedAt && <p className={styles.note}>{t.savedAt(savedAt)}</p>}
              {status === 'failed' && freelancers.length > 0 && <p className={styles.note}>{t.runFailed}</p>}
              {/* Only a failed (or timed-out) run can be asked for again: a stored result is not rerun on demand (owner 20/11). */}
              {job.status === 'open' && status === 'failed' && (
                <button type="button" onClick={runAgain} disabled={running} className={styles.textButton}>
                  <RefreshCw aria-hidden="true" />{t.retry}
                </button>
              )}
            </section>

            <section>
              <p className={styles.hint}>{t.notSatisfied}</p>
              <button type="button" onClick={onEditJob} className={styles.secondaryButton}>{t.editJobBtn}</button>
            </section>
          </aside>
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
