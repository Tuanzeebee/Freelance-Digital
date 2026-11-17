"use client";

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Image from 'next/image';
import { ArrowLeft, AlertTriangle, CalendarDays, Clock3, Eye, FileText, LayoutGrid, List, Mail, Search, ShieldCheck, Star, Users, X } from 'lucide-react';

import { api, errorMessage } from '../../../lib/api';
import { avatarOrDefault } from '../../../lib/avatar';
import { contractStatusLabel, useContractMutations, useJobContracts, type Contract } from '../../../lib/contracts';
import { formatDate, formatVND } from '../../../lib/format';
import {
  formatBudget,
  formatDeadline,
  priceVsBudget,
  sortApplicants,
  useAccessLogPages,
  useFitScores,
  useJobInvitations,
  useJobMutations,
  useJobProposals,
  type AccessEntry,
  type ClientStatus,
  type Invitation,
  type JobView,
  type Proposal,
} from '../../../lib/jobs';
import { toProfileData, useProfileCards, type ProfileCard, type PublicProfile } from '../../../lib/profile';
import { Dialog, DIALOG_BTN, FilterTabs } from '../project-ui';
import ProfileView, { type FreelancerProfileData } from '../workspace/ProfileView';
import InviteDialog from './InviteDialog';
import ApplicantRow from './ApplicantRow';
import { useOpenChatAbout } from '../workspace/chat/useOpenChatAbout';
import styles from './job-applicants.module.css';
import ReplacementDialog, { type CopyChoice } from './ReplacementDialog';

type PageTab = 'applicants' | 'invited' | 'viewers';
type SortBy = 'fit' | 'price' | 'newest';

interface JobApplicantsViewProps {
  lang: 'VN' | 'EN';
  job: JobView;
  initialTab?: PageTab;
  onBack: () => void;
  /** Opens a contract on the contracts screen (after Thuê, or from a proposal that has one). */
  onOpenContract?: (contractId: string) => void;
  theme?: 'light' | 'dark';
}

const LINK = 'text-[11px] text-brand-cobalt dark:text-blue-400 font-extrabold hover:underline cursor-pointer';
const BADGE = 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border';
const ROW = 'bg-slate-50 dark:bg-slate-900/20 p-4 rounded-2xl border border-slate-100 dark:border-slate-800/40';

const STATUS: Record<ClientStatus, [string, string, string]> = {
  new: ['Mới', 'New', 'bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 border-blue-100 dark:border-blue-900/30'],
  viewed: ['Đã xem', 'Viewed', 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700/60'],
  shortlisted: ['Rút gọn', 'Shortlisted', 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'],
  rejected: ['Đã loại', 'Rejected', 'bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 border-red-200/60 dark:border-red-900/20'],
};
const INVITE_STATUS: Record<Invitation['status'], [string, string]> = {
  invited: ['Chưa xem', 'Not seen yet'],
  viewed: ['Đã xem job', 'Viewed the job'],
  applied: ['Đã ứng tuyển', 'Applied'],
  declined: ['Đã từ chối', 'Declined'],
};

// The client's page for one job (spec 2026-10-20-dot1 D10): applicants with profile cards, fit score and triage; the
// invitations sent; and, for an nda job, who viewed or downloaded what. Names come from profile cards; a private profile
// shows as "Freelancer (hồ sơ riêng tư)". The server never sends IP or user agent, so none is shown.
export default function JobApplicantsView({ lang, job: view, initialTab = 'applicants', onBack, onOpenContract, theme = 'light' }: JobApplicantsViewProps) {
  const isVN = lang === 'VN';
  const t = (vn: string, en: string) => (isVN ? vn : en);
  // A job with many applicants: each chat is about this job, so both sides know which one (ADR-034).
  const chat = useOpenChatAbout();
  const messageButton = (freelancerId: string) => (
    <button type="button" disabled={chat.opening} onClick={() => chat.open({ kind: 'job', id: job.id }, { peer: freelancerId })} className={LINK}>
      {t('Nhắn tin', 'Message')}
    </button>
  );
  const { job } = view;
  const nda = job.visibility === 'nda';
  const [tab, setTab] = useState<PageTab>(initialTab === 'viewers' && !nda ? 'applicants' : initialTab);
  const [sortBy, setSortBy] = useState<SortBy>('fit');
  const [filter, setFilter] = useState<'all' | ClientStatus>('all');
  const [action, setAction] = useState<'' | AccessEntry['action']>('');
  const [search, setSearch] = useState('');
  const [layout, setLayout] = useState<'list' | 'grid'>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [rejecting, setRejecting] = useState<{ p: Proposal; trigger: HTMLElement } | null>(null);
  const [profile, setProfile] = useState<FreelancerProfileData | null>(null);
  const [profileError, setProfileError] = useState('');
  const [inviteIds, setInviteIds] = useState<string[] | null>(null);

  const proposals = useJobProposals(job.id);
  const list = proposals.data ?? [];
  const invitationsQuery = useJobInvitations(job.id);
  const invitations = invitationsQuery.data ?? [];
  const log = useAccessLogPages(nda ? job.id : undefined, action || undefined);
  const entries = log.data?.pages.flatMap((p) => p.items) ?? [];
  const fit = useFitScores(job, list.map((p) => p.freelancer_id)).data;
  const cards =
    useProfileCards([...list.map((p) => p.freelancer_id), ...invitations.map((i) => i.freelancer_id), ...entries.map((e) => e.account_id)]).data ?? {};
  const { setClientStatus } = useJobMutations();
  // Hiring (spec 2026-10-21-dot2 D4): one live contract per job, so Thuê is off while one is drafted, sent or signed.
  const contracts = useJobContracts(job.id).data ?? [];
  const live = contracts.find((k) => k.status === 'draft' || k.status === 'sent' || k.status === 'signed');
  const contractOf = (p: Proposal): Contract | undefined => contracts.find((k) => k.proposal_id === p.id);
  // After a termination (Đợt 3 B11) Thuê asks what to copy from the job's latest terminated contract (the list is newest first).
  const previous = live ? undefined : contracts.find((k) => k.status === 'terminated');
  const [replacing, setReplacing] = useState<{ p: Proposal; trigger: HTMLElement } | null>(null);
  const { create: createContract } = useContractMutations();
  const [hireError, setHireError] = useState('');
  const hire = async (p: Proposal, copy?: CopyChoice) => {
    setHireError('');
    try {
      const cv = await createContract.mutateAsync({ jobId: job.id, proposalId: p.id, ...(copy && { copyFrom: copy }) });
      setReplacing(null);
      onOpenContract?.(cv.contract.id);
    } catch (err) {
      setReplacing(null);
      setHireError(errorMessage(err, lang));
    }
  };
  // Marking a proposal viewed is best effort; only a failed shortlist or reject is worth showing.
  const triageError = setClientStatus.error && setClientStatus.variables?.status !== 'viewed' ? setClientStatus.error : null;

  const invited = new Set(invitations.map((i) => i.freelancer_id));
  const statusOf = (p: Proposal): ClientStatus => p.client_status ?? 'new';
  const scoreOf = (id: string) => fit?.[id]?.score ?? null;
  const shown = sortApplicants(
    list.filter((p) => (filter === 'all' || statusOf(p) === filter) && [cards[p.freelancer_id]?.display_name, cards[p.freelancer_id]?.username, cards[p.freelancer_id]?.headline, ...(cards[p.freelancer_id]?.skills ?? []), p.cover_letter].join(' ').toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())),
    sortBy,
    Object.fromEntries(list.map((p) => [p.freelancer_id, scoreOf(p.freelancer_id)])),
  );
  const nameOf = (id: string) => cards[id]?.display_name || cards[id]?.username || t('Freelancer (hồ sơ riêng tư)', 'Freelancer (private profile)');
  const setStatus = (p: Proposal, status: ClientStatus) => setClientStatus.mutate({ jobId: job.id, proposalId: p.id, status });

  const openProfile = async (c: ProfileCard) => {
    setProfileError('');
    try {
      const p = await api<PublicProfile>(`/profiles/${encodeURIComponent(c.username)}`);
      setProfile(toProfileData(p, { id: c.account_id, display_name: c.display_name, avatar_url: c.avatar_urls?.md, title: c.headline, score: scoreOf(c.account_id) ?? undefined }));
    } catch (err) {
      setProfileError(errorMessage(err, lang));
    }
  };

  const toggle = (p: Proposal) => {
    setSelectedId(p.id);
    const open = expanded.includes(p.id);
    setExpanded(open ? expanded.filter((id) => id !== p.id) : [...expanded, p.id]);
    if (!open && statusOf(p) === 'new' && job.status === 'open' && p.status === 'submitted') setStatus(p, 'viewed');
  };

  // A name that opens the profile when there is a card; plain text for a private profile.
  const nameLink = (id: string) =>
    cards[id] ? (
      <button type="button" onClick={() => openProfile(cards[id])} className="text-sm font-extrabold text-slate-900 dark:text-white hover:underline cursor-pointer text-left break-words">
        {nameOf(id)}
      </button>
    ) : (
      <span className="text-sm font-extrabold text-slate-500 dark:text-slate-400">{nameOf(id)}</span>
    );

  const actionLabel = (e: AccessEntry) => {
    if (e.action === 'view_details') return t('Xem chi tiết', 'Viewed the details');
    if (e.action === 'download_nda') return t('Tải file NDA', 'Downloaded the NDA file');
    const file = view.attachments.find((f) => f.id === e.attachment_id);
    return file ? t(`Tải tệp ${file.filename}`, `Downloaded ${file.filename}`) : t('Tải tệp (đã xoá)', 'Downloaded a file (removed)');
  };

  const loadError = (error: unknown, retry: () => void) => (
    <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4 flex gap-3">
      <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
      <div>
        <p className="text-xs text-red-600 dark:text-red-400 font-bold">{errorMessage(error, lang)}</p>
        <button type="button" onClick={retry} className={`mt-2 ${LINK}`}>
          {t('Thử lại', 'Try again')}
        </button>
      </div>
    </div>
  );
  const empty = (Icon: typeof Users, text: string) => (
    <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
      <Icon className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
      <p className="text-sm font-extrabold text-slate-900 dark:text-white">{text}</p>
    </div>
  );

  const applicantsTab = (
    <>
      <div className={styles.statusFilters}>
        <FilterTabs
          ariaLabel={t('Lọc ứng viên', 'Filter applicants')}
          tabs={[
            { id: 'all', label: t('Tất cả', 'All'), count: list.length },
            ...(Object.keys(STATUS) as ClientStatus[]).map((s) => ({
              id: s,
              label: isVN ? STATUS[s][0] : STATUS[s][1],
              count: list.filter((p) => statusOf(p) === s).length,
            })),
          ]}
          active={filter}
          onChange={setFilter}
        />
      </div>
      <div className={styles.filters}>
        <label className={styles.search}><Search aria-hidden="true" /><input type="search" aria-label={t('Tìm kiếm ứng viên', 'Search applicants')} placeholder={t('Tìm kiếm theo tên, kỹ năng, mô tả...', 'Search by name, skill, description...')} value={search} onChange={e => setSearch(e.target.value)} /></label>
        <select aria-label={t('Trạng thái ứng viên', 'Applicant status')} value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
          <option value="all">{t('Tất cả trạng thái', 'All statuses')}</option>
          {(Object.keys(STATUS) as ClientStatus[]).map(status => <option key={status} value={status}>{isVN ? STATUS[status][0] : STATUS[status][1]}</option>)}
        </select>
        <select
          aria-label={t('Sắp xếp', 'Sort')}
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortBy)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121824] text-xs font-bold text-slate-700 dark:text-slate-300"
        >
          <option value="fit">{t('Độ phù hợp', 'Best fit')}</option>
          <option value="price">{t('Giá thấp nhất', 'Lowest price')}</option>
          <option value="newest">{t('Mới nhất', 'Newest')}</option>
        </select>
        <button type="button" aria-label={t('Dạng danh sách', 'List view')} aria-pressed={layout === 'list'} onClick={() => setLayout('list')}><List aria-hidden="true" /></button>
        <button type="button" aria-label={t('Dạng lưới', 'Grid view')} aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')}><LayoutGrid aria-hidden="true" /></button>
      </div>
      {hireError && (
        <p role="alert" className="text-[11px] font-bold text-red-600 dark:text-red-400">
          {hireError}
        </p>
      )}
      {triageError && (
        <p role="alert" className="text-[11px] font-bold text-red-600 dark:text-red-400">
          {errorMessage(triageError, lang)}
        </p>
      )}
      {proposals.isLoading ? (
        <p role="status" className="text-xs font-bold text-slate-400 text-center py-10">
          {t('Đang tải...', 'Loading...')}
        </p>
      ) : proposals.error ? (
        loadError(proposals.error, () => proposals.refetch())
      ) : shown.length === 0 ? (
        empty(Users, list.length ? t('Không có ứng viên nào ở mục này.', 'No applicants here.') : t('Chưa có ai ứng tuyển', 'No applicants yet'))
      ) : (
        shown.map((p, index) => {
          const id = p.freelancer_id;
          const card = cards[id];
          const status = statusOf(p);
          const score = fit?.[id];
          const vs = priceVsBudget(p.price_vnd, job);
          const open = expanded.includes(p.id);
          const canTriage = job.status === 'open' && p.status === 'submitted' && status !== 'rejected';
          const contract = contractOf(p);
          const canHire = canTriage && !live && p.reconfirm_revision == null;
          return (
            <article key={p.id} aria-label={nameOf(id)}>
              <ApplicantRow
                index={index}
                card={card}
                score={score?.score ?? null}
                summary={score?.summary}
                selected={selectedId === p.id}
                fitLabel={t('Độ phù hợp', 'Fit')}
                noData={t('Chưa có dữ liệu', 'No data yet')}
                tags={[...new Set(card?.skills ?? [])]}
                title={nameOf(id)}
                description={card?.headline || undefined}
                badges={
                  <>
                    {invited.has(id) && (
                      <span className={`${BADGE} bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20`}>{t('Được mời', 'Invited')}</span>
                    )}
                    {p.status === 'submitted' && p.reconfirm_revision != null && (
                      <span className={`${BADGE} bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20`}>{t('Chờ xác nhận lại', 'Awaiting reconfirmation')}</span>
                    )}
                    {p.status === 'submitted' && p.reconfirm_revision == null && p.reconfirmed_at && (
                      <span className={`${BADGE} bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20`}>
                        {t(`Đã xác nhận lại lúc ${formatDate(p.reconfirmed_at, lang)}`, `Reconfirmed at ${formatDate(p.reconfirmed_at, lang)}`)}
                      </span>
                    )}
                    {contract && (
                      <span className={`${BADGE} bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20`}>
                        {contractStatusLabel(contract.status, lang)}
                      </span>
                    )}
                    {p.status === 'withdrawn' ? (
                      <span className={`${BADGE} ${STATUS.viewed[2]}`}>{t('Đã rút', 'Withdrawn')}</span>
                    ) : (
                      <span className={`${BADGE} ${STATUS[status][2]}`}>{isVN ? STATUS[status][0] : STATUS[status][1]}</span>
                    )}
                  </>
                }
                meta={[
                  {
                    label: t('Giá đề xuất', 'Proposed price'),
                    value: (
                      <>
                        <span className="block">{formatVND(p.price_vnd)}</span>
                        <span className={`block text-[10px] ${vs.kind === 'within' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                          {vs.kind === 'within'
                            ? t('Trong ngân sách', 'Within budget')
                            : vs.kind === 'above'
                              ? t(`Cao hơn ngân sách ${vs.pct}%`, `${vs.pct}% over budget`)
                              : t(`Thấp hơn ngân sách ${vs.pct}%`, `${vs.pct}% under budget`)}
                        </span>
                      </>
                    ),
                  },
                  { label: t('Thời gian', 'Duration'), value: t(`${p.days} ngày`, `${p.days} days`) },
                  { label: t('Nộp lúc', 'Sent'), value: formatDate(p.created_at, lang) },
                ]}
                actions={
                  <>
                    {card && (
                      <button type="button" onClick={() => openProfile(card)} className={LINK}>
                        {t('Xem hồ sơ', 'View profile')}
                      </button>
                    )}
                    {messageButton(p.freelancer_id)}
                    <button type="button" aria-expanded={open} onClick={() => toggle(p)} className={LINK}>
                      {open ? t('Thu gọn', 'Hide') : t('Xem chi tiết', 'View details')}
                    </button>
                    {contract && onOpenContract && (
                      <button type="button" onClick={() => onOpenContract(contract.id)} className={LINK}>
                        {t('Mở hợp đồng', 'Open contract')}
                      </button>
                    )}
                    {canHire && (
                      <button
                        type="button"
                        onClick={(e) => (previous ? setReplacing({ p, trigger: e.currentTarget }) : hire(p))}
                        disabled={createContract.isPending}
                        className="px-3 py-1.5 rounded-xl bg-brand-cobalt text-white hover:opacity-90 text-xs font-bold transition-opacity cursor-pointer disabled:opacity-60"
                      >
                        {t('Thuê', 'Hire')}
                      </button>
                    )}
                    {canTriage && (
                      <button
                        type="button"
                        onClick={() => setStatus(p, status === 'shortlisted' ? 'viewed' : 'shortlisted')}
                        disabled={setClientStatus.isPending}
                        className="px-3 py-1.5 rounded-xl border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {status === 'shortlisted' ? t('Bỏ rút gọn', 'Unshortlist') : t('Rút gọn', 'Shortlist')}
                      </button>
                    )}
                    {canTriage && (
                      <button
                        type="button"
                        onClick={(e) => setRejecting({ p, trigger: e.currentTarget })}
                        disabled={setClientStatus.isPending}
                        className="px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {t('Loại', 'Reject')}
                      </button>
                    )}
                  </>
                }
              >
                {/* Plain text node: line breaks kept, links never turned into anchors. */}
                {open && <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">{p.cover_letter}</p>}
              </ApplicantRow>
            </article>
          );
        })
      )}
    </>
  );

  const invitedTab = invitationsQuery.isLoading ? (
    <p role="status" className="text-xs font-bold text-slate-400 text-center py-10">
      {t('Đang tải...', 'Loading...')}
    </p>
  ) : invitationsQuery.error ? (
    loadError(invitationsQuery.error, () => invitationsQuery.refetch())
  ) : invitations.length === 0 ? (
    empty(Mail, t('Chưa mời ai ứng tuyển job này.', 'Nobody has been invited to this job yet.'))
  ) : (
    <ul className="space-y-3">
      {invitations.map((i) => (
        <li key={i.id} className={`${ROW} space-y-1`}>
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-3">{nameLink(i.freelancer_id)}{messageButton(i.freelancer_id)}</span>
            <span className={`${BADGE} ${STATUS[i.status === 'applied' ? 'shortlisted' : i.status === 'declined' ? 'rejected' : 'viewed'][2]}`}>
              {isVN ? INVITE_STATUS[i.status][0] : INVITE_STATUS[i.status][1]}
            </span>
          </div>
          {i.message && <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">{i.message}</p>}
          <p className="text-[11px] text-slate-400 dark:text-slate-500 font-bold">{formatDate(i.created_at, lang)}</p>
        </li>
      ))}
    </ul>
  );

  const applied = new Set(list.filter((p) => p.status === 'submitted').map((p) => p.freelancer_id));
  const offered = new Set<string>();
  const viewersTab = (
    <>
      <FilterTabs
        ariaLabel={t('Lọc theo hành động', 'Filter by action')}
        tabs={[
          { id: '' as const, label: t('Tất cả', 'All') },
          { id: 'view_details' as const, label: t('Xem', 'Views') },
          { id: 'download' as const, label: t('Tải tệp', 'Files') },
          { id: 'download_nda' as const, label: t('Tải NDA', 'NDA file') },
        ]}
        active={action}
        onChange={setAction}
      />
      {log.isLoading ? (
        <p role="status" className="text-xs font-bold text-slate-400 text-center py-10">
          {t('Đang tải...', 'Loading...')}
        </p>
      ) : log.error ? (
        loadError(log.error, () => log.refetch())
      ) : entries.length === 0 ? (
        empty(Eye, t('Chưa ai mở tài liệu của job này.', "Nobody has opened this job's documents yet."))
      ) : (
        <ul className="space-y-3">
          {entries.map((e) => {
            // One "Mời ứng tuyển" per person, on their newest row, for whoever has no open proposal and no invitation.
            const invitable = job.status === 'open' && !applied.has(e.account_id) && !invited.has(e.account_id) && !offered.has(e.account_id);
            if (invitable) offered.add(e.account_id);
            return (
              <li key={e.id} className={`${ROW} space-y-1`}>
                <div className="flex items-center justify-between gap-3">
                  {nameLink(e.account_id)}
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 font-bold shrink-0">{formatDate(e.at, lang)}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 break-words">{actionLabel(e)}</p>
                  {invitable && (
                    <button type="button" onClick={() => setInviteIds([e.account_id])} className={`${LINK} shrink-0`}>
                      {t('Mời ứng tuyển', 'Invite to apply')}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {log.hasNextPage && (
        <button
          type="button"
          onClick={() => log.fetchNextPage()}
          disabled={log.isFetchingNextPage}
          className="w-full py-3 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-xs font-extrabold text-[#0052FF] transition-all disabled:opacity-60"
        >
          {log.isFetchingNextPage ? t('Đang tải...', 'Loading...') : t('Tải thêm', 'Load more')}
        </button>
      )}
    </>
  );

  const submitted = proposals.data ? list.filter((p) => p.status === 'submitted').length : view.applicants_count;

  return (
    <>
      <div className={styles.page}>
        <header className={styles.header}>
          <button type="button" onClick={onBack} className={styles.back}><ArrowLeft aria-hidden="true" />{t('Quay lại danh sách job', 'Back to jobs')}</button>
          <div className={styles.heading}><h1>{t('Ứng viên cho dự án', 'Project applicants')}</h1><span className={styles.jobStatus}>{job.status === 'open' ? t('Đang tuyển', 'Recruiting') : job.status === 'draft' ? t('Nháp', 'Draft') : t('Đã đóng', 'Closed')}</span></div>
          <p>{t('Xem và quản lý các ứng viên gửi đề xuất cho dự án của bạn.', 'Review and manage proposals for your project.')}</p>
          {chat.failed && <p role="alert" className="text-xs text-rose-600">{t('Không mở được cuộc trò chuyện. Vui lòng thử lại.', 'Could not open the chat. Please try again.')}</p>}
        </header>
        <div className={styles.columns}>
          <div className={styles.main}>
            <section className={styles.jobSummary} aria-label={t('Tóm tắt job', 'Job summary')}>
              <div className={styles.jobImage} aria-hidden="true" />
              <div className={styles.jobInfo}>
                <h2>{job.title}</h2>
                <div className={styles.skills}>{[...new Set(job.skills)].map(skill => <span key={skill}>{skill}</span>)}</div>
                <p className={styles.description}>{job.description}</p>
                <dl className={styles.jobMeta}>
                  {[
                    { icon: FileText, label: t('Ngân sách', 'Budget'), value: formatBudget(job) },
                    { icon: CalendarDays, label: t('Hạn chót', 'Deadline'), value: job.deadline ? formatDeadline(job.deadline) : '—' },
                    { icon: Clock3, label: t('Đăng ngày', 'Posted'), value: formatDate(job.published_at ?? job.created_at, lang) },
                    { icon: Users, label: t('Đang ứng tuyển', 'Active proposals'), value: submitted },
                  ].map(({ icon: Icon, label, value }) => <div key={label}><Icon aria-hidden="true" /><div><dt>{label}</dt><dd>{value}</dd></div></div>)}
                </dl>
                <details className={styles.jobDetails}><summary>{t('Xem chi tiết job', 'View job details')}</summary><p>{job.description}</p>{job.deliverables.length > 0 && <ul>{job.deliverables.map((item, i) => <li key={i}>{item}</li>)}</ul>}</details>
              </div>
            </section>
            <div className={styles.tabs}>
              <FilterTabs ariaLabel={t('Mục của job', 'Job sections')} tabs={[
                { id: 'applicants' as const, label: t('Ứng viên', 'Applicants'), count: proposals.data?.length },
                { id: 'invited' as const, label: t('Đã mời', 'Invited'), count: invitationsQuery.data?.length },
                ...(nda ? [{ id: 'viewers' as const, label: t('Ai đã xem / tải', 'Who viewed / downloaded') }] : []),
              ]} active={tab} onChange={setTab} />
            </div>
            {profileError && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{profileError}</p>}
            <div className={styles.results} data-layout={layout}>{tab === 'applicants' ? applicantsTab : tab === 'invited' ? invitedTab : viewersTab}</div>
          </div>
          <aside className={styles.preview} aria-label={t('Hồ sơ ứng viên', 'Applicant profile')}>
            <div className={styles.previewTitle}><h2>{t('Hồ sơ ứng viên', 'Applicant profile')}</h2>{selectedId && <button type="button" aria-label={t('Đóng xem nhanh', 'Close preview')} onClick={() => setSelectedId(null)}><X aria-hidden="true" /></button>}</div>
            {(() => {
              const p = list.find(item => item.id === selectedId);
              const card = p && cards[p.freelancer_id];
              return p ? <>
                <div className={styles.cover} aria-hidden="true" />
                <div className={styles.previewIdentity}>
                  <div className={styles.avatar}>{card && <Image src={avatarOrDefault(card.avatar_urls?.md, card.account_id)} alt="" width={64} height={64} unoptimized />}</div>
                  <h3>{nameOf(p.freelancer_id)}{card?.kyc_verified && <ShieldCheck aria-label={t('Đã xác minh danh tính', 'Identity verified')} />}</h3>
                  {card?.headline && <p>{card.headline}</p>}
                  {card && <button type="button" className={LINK} onClick={() => openProfile(card)}>{t('Xem hồ sơ đầy đủ', 'View full profile')}</button>}
                </div>
                <section><h3>{t('Kỹ năng nổi bật', 'Skills')}</h3><div className={styles.skills}>{[...new Set(card?.skills ?? [])].map(skill => <span key={skill}>{skill}</span>)}</div></section>
                <section><h3>{t('Đề xuất', 'Proposal')}</h3><dl className={styles.previewMeta}><div><dt>{t('Giá đề xuất', 'Proposed price')}</dt><dd>{formatVND(p.price_vnd)}</dd></div><div><dt>{t('Thời gian', 'Duration')}</dt><dd>{t(`${p.days} ngày`, `${p.days} days`)}</dd></div></dl></section>
                <section><h3>{t('Dự án tiêu biểu', 'Featured projects')}</h3><div className={styles.portfolio}><span /><span /><span /></div></section>
                <section><h3>{t('Đánh giá từ client', 'Client ratings')}</h3>{card && card.rating_count > 0 && <p className={styles.rating}><Star aria-hidden="true" />{card.rating_avg} · {card.rating_count} {t('đánh giá', 'ratings')}</p>}</section>
              </> : <><div className={styles.cover} aria-hidden="true" /><p className={styles.selectHint}>{t('Chọn “Xem chi tiết” để xem nhanh thông tin ứng viên.', 'Choose “View details” to preview an applicant.')}</p></>;
            })()}
          </aside>
        </div>
      </div>

      {rejecting && (
        <Dialog
          title={t(`Loại ${nameOf(rejecting.p.freelancer_id)}?`, `Reject ${nameOf(rejecting.p.freelancer_id)}?`)}
          returnFocusTo={rejecting.trigger}
          onClose={() => setRejecting(null)}
          actions={
            <>
              <button type="button" onClick={() => setRejecting(null)} className={DIALOG_BTN.cancel}>
                {t('Huỷ', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatus(rejecting.p, 'rejected');
                  setRejecting(null);
                }}
                className={DIALOG_BTN.danger}
              >
                {t('Loại ứng viên', 'Reject applicant')}
              </button>
            </>
          }
        >
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">
            {t('Freelancer sẽ được báo là không được chọn. Không hoàn tác được.', 'The freelancer will be told they were not selected. This cannot be undone.')}
          </p>
        </Dialog>
      )}

      {inviteIds && <InviteDialog lang={lang} jobId={job.id} freelancerIds={inviteIds} onClose={() => setInviteIds(null)} />}
      {replacing && previous && (
        <ReplacementDialog
          lang={lang}
          previous={previous}
          name={nameOf(replacing.p.freelancer_id)}
          pending={createContract.isPending}
          trigger={replacing.trigger}
          onClose={() => setReplacing(null)}
          onConfirm={(copy) => hire(replacing.p, copy)}
        />
      )}

      {/* The freelancer's public profile, read-only for the client (same as AI Matching). */}
      <AnimatePresence>
        {profile && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[120] bg-bg-primary overflow-y-auto flex flex-col"
          >
            <ProfileView lang={lang} theme={theme} profileData={profile} isClientViewing onClose={() => setProfile(null)} onBack={() => setProfile(null)} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

