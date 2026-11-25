'use client';
// Types, wizard validation, upload/download helpers and TanStack Query hooks for
// job-service (services/job-service). Shapes follow the server JSON exactly:
// unset enums/numbers come back as ""/0, unset times as null, and `flags` is
// only present for the job owner and moderators.
import { Boxes, Code2, Megaphone, Music, Palette, PenLine, type LucideIcon } from 'lucide-react';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { api, fetchRaw } from './api';
import { sha256Hex } from './assets';
import { formatVND, parseVND } from './format';

export type JobCategory = 'design' | 'programming' | 'blockchain' | 'writing' | 'marketing' | 'music';
export type JobLevel = 'beginner' | 'intermediate' | 'expert';
export type ProjectType = 'one_time' | 'long_term';
export type JobStatus = 'draft' | 'open' | 'closed';
export type ScanStatus = 'pending' | 'clean' | 'rejected';
/** `anonymous` reads like `public` until P1 (contracts reveal names); `nda` hides the details until the NDA is signed. */
export type JobVisibility = 'public' | 'anonymous' | 'nda';
type Lang = 'VN' | 'EN';

export interface Job {
  id: string;
  /** Absent for anyone but the owner and moderators. */
  client_id?: string;
  status: JobStatus;
  title: string;
  category: JobCategory | '';
  project_type: ProjectType | '';
  level: JobLevel | '';
  skills: string[];
  description: string;
  deliverables: string[];
  target_audience: string;
  figma_url: string;
  budget_type: 'range' | 'fixed' | '';
  budget_min_vnd: number;
  budget_max_vnd: number;
  duration_days: number;
  /** The client's work-day estimate behind the AI budget (ADR-013); 0 = not set. */
  effort_days?: number;
  /** YYYY-MM-DD or "". */
  deadline: string;
  visibility: JobVisibility;
  /** Public blurb of an nda job; the only description a stranger who has not signed sees. */
  summary: string;
  /** Agreed contractual penalty in VND; 0 when not an nda job. */
  nda_penalty_vnd: number;
  nda_extra_terms: string;
  /** "nda-v1" (P0) or an industry template code (ADR-014); "" in a draft. */
  nda_template: string;
  /** "" = the P0 nda-v1 text; "template" = articles; "file" = a PDF. */
  nda_mode: NdaMode;
  nda_articles: NdaArticle[] | null;
  nda_file_id: string | null;
  /** The current published NDA version, 0 before publish. */
  nda_version: number;
  /** The approved logo (ADR-035); null unless the job is public. */
  logo_id?: string | null;
  /** Absent for anyone but the owner and moderators. */
  flags?: string[];
  flagged_at?: string | null;
  close_reason: string;
  published_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Attachment {
  id: string;
  job_id: string;
  filename: string;
  size_bytes: number;
  mime_type: string;
  scan_status: ScanStatus;
  reject_reason: string;
  scanned_at: string | null;
  created_at: string;
  /** "nda" = the PDF of a file-mode NDA, never listed with the brief files; "logo" likewise (ADR-035). */
  purpose?: 'brief' | 'nda' | 'logo';
  /** AI check of an image (ADR-035): only `approved` images are shown to anyone but the owner. */
  moderation?: 'pending' | 'approved' | 'rejected' | null;
}

export interface JobView {
  job: Job;
  attachments: Attachment[];
  applicants_count: number;
  /** "summary": an nda job the viewer has not signed; description, files and Figma link are left out. */
  access: 'full' | 'summary';
  /** The owner's newest logo file in any moderation state (GET /jobs/:id only). */
  logo?: Attachment;
  /** The owner's stored AI matching result (GET /me/jobs only, ADR-058); absent = never run. */
  match?: { status: 'pending' | 'ready' | 'failed'; count: number; matched_at: string | null };
}

/** URL of a job's approved logo; `?v=` changes with the logo, so the browser cache never shows an old one. */
export function jobLogoUrl(job: Pick<Job, 'id' | 'logo_id'>): string | null {
  return job.logo_id ? `/api/v1/jobs/${job.id}/logo?v=${job.logo_id}` : null;
}

export const LOGO_ACCEPT = '.png,.jpg,.jpeg,.webp';
export const MAX_LOGO_BYTES = 2 << 20;

export type NdaMode = '' | 'template' | 'file';

/** One article of a template-mode NDA. A locked article (penalty, Prova log) cannot be edited. */
export interface NdaArticle {
  title: string;
  body: string;
  locked: boolean;
}

export interface NdaTemplate {
  code: string;
  name: string;
  articles: NdaArticle[];
}

/** One version of a job's NDA and its hash, which is what a freelancer signs (POST /jobs/:id/nda/accept). */
export interface NdaTerms {
  /** 0 = the owner's unpublished draft. */
  version: number;
  current: boolean;
  mode: 'template' | 'file';
  template: string;
  /** The whole text (template mode); "" for a PDF. */
  text: string;
  /** Template mode: the articles with the penalty written in; [] for nda-v1 and PDFs. */
  articles: NdaArticle[];
  file: { filename: string; size_bytes: number; scan_status: ScanStatus } | null;
  penalty_vnd: number;
  nda_hash: string;
  confirmed_at: string | null;
  /** The reader signed this version. */
  accepted: boolean;
  signed_versions: number[];
}

/** What a new NDA version would publish (POST /jobs/:id/nda/versions/preview). */
export interface NdaPreview {
  base_version: number;
  terms: NdaTerms;
}

/** The NDA part of a job, as the version routes take it. */
export interface NdaInput {
  nda_mode: 'template' | 'file';
  nda_template?: string;
  nda_articles?: NdaArticle[];
  nda_penalty_vnd?: number;
  nda_file_id?: string | null;
}

/** job-service limits for template articles (ADR-014). */
export const MAX_NDA_ARTICLES = 20;
export const MAX_ARTICLE_TITLE = 120;
export const MAX_ARTICLE_BODY = 3000;
/** PdfViewer draws at most this many pages; a longer file is downloaded instead. */
export const MAX_PDF_PAGES = 50;

/** One line of the owner's access log of an nda job. */
export interface AccessEntry {
  id: string;
  job_id: string;
  account_id: string;
  attachment_id: string | null;
  action: 'view_details' | 'download' | 'download_nda';
  at: string;
}

export interface Page<T> {
  items: T[];
  next_cursor?: string;
}

/** The client's own triage of a proposal (spec 2026-10-20-dot1 D4); never sent to the freelancer. */
export type ClientStatus = 'new' | 'viewed' | 'shortlisted' | 'rejected';

export interface Proposal {
  id: string;
  job_id: string;
  freelancer_id: string;
  price_vnd: number;
  days: number;
  cover_letter: string;
  status: 'submitted' | 'withdrawn';
  /** Absent for the freelancer. */
  client_status?: ClientStatus;
  client_status_at?: string | null;
  /** Moderators only. */
  flags?: string[];
  /** The job revision the freelancer must reconfirm against; null = nothing pending (spec D13). */
  reconfirm_revision: number | null;
  reconfirmed_at: string | null;
  created_at: string;
  updated_at: string;
  withdrawn_at: string | null;
}

/** One edit of an open job (GET /jobs/:id/revisions, newest first): each changed field's [old, new]. */
export interface JobRevision {
  revision: number;
  changed: Record<string, [unknown, unknown]>;
  important: boolean;
  created_at: string;
}

export interface MyProposal {
  proposal: Proposal;
  job_title: string;
  job_status: JobStatus;
  /** The client rejected it; the only client-side state a freelancer sees (spec D4). */
  rejected: boolean;
  /** Withdrawn because its contract was terminated, not by the freelancer (ADR-019, owner decision 2). */
  ended_by_termination: boolean;
}

/** An invitation to apply (spec D7); `applied` once the freelancer sent a proposal. */
export interface Invitation {
  id: string;
  job_id: string;
  freelancer_id: string;
  message: string;
  status: 'invited' | 'viewed' | 'applied' | 'declined';
  created_at: string;
  updated_at: string;
}

/** GET /me/invitations: the invitation with its job's title and status. */
export interface MyInvitation {
  invitation: Invitation;
  job_title: string;
  job_status: JobStatus;
}

/** POST /jobs/:id/invitations. Skipped (not an error): already_invited, already_applied, own_account, former_contractor. */
export interface InviteResult {
  invited: Invitation[];
  skipped: { freelancer_id: string; reason: string }[];
}

/** job-service invitation limits (spec D7). */
export const MAX_INVITE_MESSAGE = 500;
export const MAX_INVITES_PER_CALL = 20;

/** ai-service POST /matching/score, one per requested id. `score` is null when the freelancer is not indexed. */
export interface FitScore {
  id: string;
  indexed: boolean;
  /** 0..1 */
  score: number | null;
  matched_skills: string[];
  summary: string;
}

export interface MatchedFreelancer {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string;
  title: string;
  skills: string[];
  rating: number;
  final_score: number;
}

export interface WizardState {
  title: string;
  category: JobCategory | '';
  projectType: ProjectType;
  level: JobLevel;
  skills: string[];
  description: string;
  deliverables: string[];
  targetAudience: string;
  figmaUrl: string;
  budgetType: 'range' | 'fixed';
  budgetMin: string;
  budgetMax: string;
  fixedBudget: string;
  /** Work days the AI budget is computed for (ADR-013). Wizard-only: never sent to job-service. */
  effortDays: string;
  durationDays: string;
  deadline: string;
  visibility: JobVisibility;
  summary: string;
  /** VND, as typed (same format as the budget fields). */
  ndaPenalty: string;
  ndaExtraTerms: string;
  /** ADR-014. "" only for a job saved before templates existed (the P0 penalty + extra terms). */
  ndaMode: NdaMode;
  ndaTemplate: string;
  ndaArticles: NdaArticle[];
  /** The uploaded PDF (file mode). */
  ndaFileId: string | null;
}

export const CATEGORY: Record<JobCategory, { icon: LucideIcon; vn: string; en: string }> = {
  design: { icon: Palette, vn: 'Thiết kế', en: 'Design' },
  programming: { icon: Code2, vn: 'Lập trình', en: 'Programming' },
  blockchain: { icon: Boxes, vn: 'Blockchain', en: 'Blockchain' },
  writing: { icon: PenLine, vn: 'Viết lách', en: 'Writing' },
  marketing: { icon: Megaphone, vn: 'Marketing', en: 'Marketing' },
  music: { icon: Music, vn: 'Âm nhạc', en: 'Music' },
};

/** [value, vi label, en label], shared by the wizard and the freelancer cards. */
export const LEVEL_OPTIONS: [JobLevel, string, string][] = [
  ['beginner', 'Nhập môn (Junior: 1 - 2 năm)', 'Junior (1-2 yrs)'],
  ['intermediate', 'Trung cấp (Mid-level: 2 - 4 năm)', 'Mid-Level (2-4 yrs)'],
  ['expert', 'Chuyên gia cao cấp (Senior / Lead)', 'Senior / Expert'],
];

// ---- attachments -----------------------------------------------------------

export const ATTACH_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.docx,.zip';
const ATTACH_EXT = ATTACH_ACCEPT.split(',');

export function isAllowedAttachment(name: string): boolean {
  const i = name.lastIndexOf('.');
  return i >= 0 && ATTACH_EXT.includes(name.slice(i).toLowerCase());
}

const REJECT_TEXT: Record<string, [string, string]> = {
  type_mismatch: ['Nội dung tệp không khớp với đuôi tệp', 'File content does not match its extension'],
  archive: ['Tệp nén không hợp lệ hoặc quá phức tạp', 'Invalid or oversized archive'],
  macro: ['Tệp chứa macro', 'File contains macros'],
  active_content: ['Tệp chứa nội dung chủ động (script, liên kết ngoài)', 'File contains active content (scripts, external links)'],
  infected: ['Phát hiện mã độc', 'Malware detected'],
  heuristic: [
    'Tệp bị chặn vì không kiểm tra được an toàn (mã hoá/macro/quá giới hạn quét)',
    'File blocked because it could not be safety-checked (encrypted/macro/scan limit exceeded)',
  ],
  size: ['Tệp vượt quá dung lượng cho phép', 'File exceeds the size limit'],
  inappropriate: ['Ảnh không phù hợp, đã bị từ chối', 'Inappropriate image, rejected'],
};

export function rejectReasonText(reason: string | undefined, lang: Lang): string {
  const t = (reason && REJECT_TEXT[reason]) || ['Tệp bị từ chối', 'File rejected'];
  return lang === 'VN' ? t[0] : t[1];
}

// ---- Figma link (mirror of usecase.NormalizeFigmaURL) ------------------------

const FIGMA_KINDS = ['file', 'design', 'proto', 'board', 'slides'];
const FIGMA_KEY = /^[A-Za-z0-9]{10,}$/;

/** Canonical https://www.figma.com/<kind>/<key>[?node-id=…], or null. Same rules as the server. */
export function normalizeFigmaUrl(raw: string): string | null {
  raw = raw.trim();
  // The URL API silently fixes what Go's parser rejects or keeps literally; refuse those up front.
  if (raw.length > 2048 || /[\u0000-\u001f\u007f\\]/.test(raw)) return null;
  const authority = /^https:\/\/([^/?#]*)/i.exec(raw)?.[1];
  if (authority === undefined || /[@:]/.test(authority)) return null; // userinfo or explicit port (even :443)
  if (/(^|\/)\.\.?(\/|$)/.test(raw.slice(8 + authority.length).split(/[?#]/)[0])) return null; // dot segments
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const seg = u.pathname.replace(/^\//, '').split('/');
  if (u.protocol !== 'https:' || (u.host !== 'figma.com' && u.host !== 'www.figma.com')) return null;
  if (seg.length < 2 || !FIGMA_KINDS.includes(seg[0]) || !FIGMA_KEY.test(seg[1])) return null;
  let out = `https://www.figma.com/${seg[0]}/${seg[1]}`;
  const node = u.searchParams.get('node-id');
  if (node) {
    // URLSearchParams and Go's url.Values.Encode differ only on '*' and '~'.
    out += '?' + new URLSearchParams({ 'node-id': node }).toString().replace(/\*/g, '%2A').replace(/%7E/g, '~');
  }
  return out;
}

// ---- wizard validation (mirror of usecase.ValidatePublish) ---------------------

export const MIN_VND = 100_000;
export const MAX_VND = 2_000_000_000;
export const MAX_DAYS = 365;
/** job-service proposal cover letter length (characters, after trimming). */
export const MIN_LETTER = 50;
export const MAX_LETTER = 1000;
/** job-service ListOpen rejects a skills filter with more items than this. */
export const MAX_SEARCH_SKILLS = 15;
export const MAX_SUMMARY = 300;
export const MAX_NDA_TERMS = 2000;
/** Must be shown wherever an NDA is offered: [vi, en]. Wording is fixed by the plan; do not soften. */
export const NDA_DISCLAIMER: [vn: string, en: string] = [
  'NDA giúp răn đe và truy vết, không chặn tuyệt đối việc rò rỉ.',
  'An NDA deters and traces leaks; it cannot fully prevent them.',
];

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/; // not \n \r \t
const FORMAT = /\p{Cf}/u; // Unicode format characters
const runes = (s: string) => [...s.trim()].length;
const fmt = (n: number) => n.toLocaleString('vi-VN');

/** YYYY-MM-DD of `now` on the calendar in Vietnam, whatever the browser's own zone. */
export function vnToday(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * The deadline the reopen form starts from (Đợt 3 B8): the job's own while it is still after today and
 * within MAX_DAYS, else today + the job's duration (1 to MAX_DAYS days). The server checks it as on publishing.
 */
export function reopenDeadline(job: Pick<Job, 'deadline' | 'duration_days'>, today: string): string {
  if (validDate(job.deadline) && job.deadline > today && job.deadline <= addDays(today, MAX_DAYS)) return job.deadline;
  return addDays(today, Math.min(Math.max(job.duration_days || 1, 1), MAX_DAYS));
}

function validDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toISOString().slice(0, 10) === s && +m[1] >= 1;
}

/** One message per field, keyed by WizardState field (the NDA penalty and extra terms by their server names,
 *  so one label and FIELD_STEP entry serve client and server errors); {} means the step is valid. */
export function validateStep(step: 1 | 2 | 3, d: WizardState, now: Date, lang: Lang): Record<string, string> {
  const e: Record<string, string> = {};
  const say = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const fail = (k: string, vn: string, en: string) => {
    e[k] ??= say(vn, en);
  };
  const text = (k: string, v: string, lo: number, hi: number) => {
    const n = runes(v);
    if (CONTROL.test(v)) fail(k, 'Chứa ký tự điều khiển không hợp lệ', 'Contains control characters');
    else if (n > hi) fail(k, `Tối đa ${hi} ký tự`, `At most ${hi} characters`);
    else if (n < lo) fail(k, `Tối thiểu ${lo} ký tự`, `At least ${lo} characters`);
  };
  // Summary and extra terms are shown beside the NDA and hashed into it, so they also refuse Unicode format
  // characters (Cf: right-to-left override, zero-width space, byte order mark), like the server does.
  const shown = (k: string, v: string, hi: number) => {
    if (CONTROL.test(v) || FORMAT.test(v)) fail(k, 'Chứa ký tự điều khiển hoặc ký tự định dạng ẩn', 'Contains control or invisible formatting characters');
    else text(k, v, 0, hi);
  };
  const list = (k: string, vs: string[], lo: number, hi: number, hiLen: number) => {
    if (vs.length > hi) fail(k, `Tối đa ${hi} mục`, `At most ${hi} items`);
    else if (vs.length < lo) fail(k, `Cần ít nhất ${lo} mục`, `At least ${lo} item(s) required`);
    for (const v of vs) {
      if (CONTROL.test(v)) fail(k, 'Chứa ký tự điều khiển không hợp lệ', 'Contains control characters');
      else if (runes(v) > hiLen) fail(k, `Mỗi mục tối đa ${hiLen} ký tự`, `Each item at most ${hiLen} characters`);
      else if (runes(v) === 0) fail(k, 'Mục không được để trống', 'Items must not be empty');
    }
  };
  const money = (k: string, raw: string): number | null => {
    const v = parseVND(raw);
    if (v === null || v < MIN_VND || v > MAX_VND) {
      fail(k, `Nhập số tiền từ ${fmt(MIN_VND)} đến ${fmt(MAX_VND)} ₫`, `Enter an amount between ${fmt(MIN_VND)} and ${fmt(MAX_VND)} VND`);
      return null;
    }
    return v;
  };

  if (step === 1) {
    text('title', d.title, 10, 120);
    if (!d.category) fail('category', 'Chọn danh mục', 'Choose a category');
    list('skills', d.skills, 1, 15, 50);
    if (d.visibility === 'nda') {
      if (!d.summary.trim()) fail('summary', 'Nhập tóm tắt công khai', 'Enter a public summary');
      else shown('summary', d.summary, MAX_SUMMARY);
      if (d.ndaMode !== 'file') money('nda_penalty_vnd', d.ndaPenalty);
      if (d.ndaMode === '') shown('nda_extra_terms', d.ndaExtraTerms, MAX_NDA_TERMS);
      if (d.ndaMode === 'file' && !d.ndaFileId) fail('nda_file_id', 'Tải lên file NDA (PDF)', 'Upload the NDA file (PDF)');
      if (d.ndaMode === 'template') {
        if (!d.ndaTemplate) fail('nda_template', 'Chọn mẫu NDA', 'Choose an NDA template');
        if (d.ndaArticles.length > MAX_NDA_ARTICLES) fail('nda_articles', `Tối đa ${MAX_NDA_ARTICLES} điều`, `At most ${MAX_NDA_ARTICLES} articles`);
        d.ndaArticles.forEach((a, i) => {
          if (a.locked) return; // the server checks they are the template's own text
          if (!a.title.trim() || !a.body.trim()) fail(`nda_articles[${i}]`, `Điều ${i + 1}: cần tiêu đề và nội dung`, `Article ${i + 1}: needs a title and a body`);
          shown(`nda_articles[${i}].title`, a.title, MAX_ARTICLE_TITLE);
          shown(`nda_articles[${i}].body`, a.body, MAX_ARTICLE_BODY);
        });
      }
    }
  }

  if (step === 2) {
    text('description', d.description, 50, 5000);
    list('deliverables', d.deliverables, 1, 10, 200);
    text('targetAudience', d.targetAudience, 0, 300);
    if (d.figmaUrl.trim() && !normalizeFigmaUrl(d.figmaUrl)) {
      fail('figmaUrl', 'Link Figma không hợp lệ (cần https://figma.com/design/…)', 'Invalid Figma link (expected https://figma.com/design/…)');
    }
  }

  if (step === 3) {
    if (d.budgetType === 'fixed') {
      money('fixedBudget', d.fixedBudget);
    } else {
      const lo = money('budgetMin', d.budgetMin);
      const hi = money('budgetMax', d.budgetMax);
      if (lo !== null && hi !== null && lo > hi) fail('budgetMax', 'Phải lớn hơn hoặc bằng ngân sách tối thiểu', 'Must be at least the minimum budget');
    }
    const days = d.durationDays.trim();
    if (!/^\d{1,4}$/.test(days) || +days < 1 || +days > MAX_DAYS) {
      fail('durationDays', `Thời gian từ 1 đến ${MAX_DAYS} ngày`, `Duration must be 1 to ${MAX_DAYS} days`);
    }
    if (!d.deadline) {
      fail('deadline', 'Chọn hạn chót', 'Choose a deadline');
    } else if (!validDate(d.deadline)) {
      fail('deadline', 'Hạn chót phải là ngày hợp lệ (YYYY-MM-DD)', 'Deadline must be a valid date (YYYY-MM-DD)');
    } else {
      const today = vnToday(now);
      // ISO dates compare correctly as strings.
      if (d.deadline <= today || d.deadline > addDays(today, MAX_DAYS)) {
        fail('deadline', `Hạn chót phải sau hôm nay và trong vòng ${MAX_DAYS} ngày (giờ Việt Nam)`, `Deadline must be after today and within ${MAX_DAYS} days (Vietnam time)`);
      }
    }
  }
  return e;
}

/** Wizard state → snake_case body for POST/PUT /jobs. Unset numbers are 0, which the server reads as "not set" in a draft. */
export function toJobInput(d: WizardState): Record<string, unknown> {
  const fixed = d.budgetType === 'fixed';
  const min = parseVND(fixed ? d.fixedBudget : d.budgetMin) ?? 0;
  const max = fixed ? min : (parseVND(d.budgetMax) ?? 0);
  const days = Number(d.durationDays.trim());
  const figma = d.figmaUrl.trim();
  const nda = d.visibility === 'nda'; // anything else carries no summary, penalty or terms (the server clears them too)
  return {
    title: d.title.trim(),
    category: d.category,
    project_type: d.projectType,
    level: d.level,
    skills: d.skills.map((s) => s.trim()).filter(Boolean),
    description: d.description.trim(),
    deliverables: d.deliverables.map((s) => s.trim()).filter(Boolean),
    target_audience: d.targetAudience.trim(),
    figma_url: figma ? (normalizeFigmaUrl(figma) ?? figma) : '',
    budget_type: d.budgetType,
    budget_min_vnd: min,
    budget_max_vnd: max,
    duration_days: Number.isInteger(days) ? days : 0,
    effort_days: daysOrUndefined(d.effortDays) ?? 0,
    deadline: d.deadline,
    visibility: d.visibility,
    summary: nda ? d.summary.trim() : '',
    nda_penalty_vnd: nda && d.ndaMode !== 'file' ? (parseVND(d.ndaPenalty) ?? 0) : 0,
    nda_extra_terms: nda && d.ndaMode === '' ? d.ndaExtraTerms.trim() : '',
    nda_mode: nda ? d.ndaMode : '',
    nda_template: nda && d.ndaMode === 'template' ? d.ndaTemplate : '',
    nda_articles: nda && d.ndaMode === 'template' ? d.ndaArticles : null,
    nda_file_id: nda && d.ndaMode === 'file' ? d.ndaFileId : null,
  };
}

/** Demo price bands derived from the client's own budget (not a model output). Rounded to 10.000 VND. */
export function demoPriceTiers(minVnd: number, maxVnd: number): Record<'economy' | 'recommended' | 'premium', [number, number]> {
  const r = (v: number): number => Math.round(v / 10_000) * 10_000;
  return {
    economy: [r(minVnd * 0.8), r(minVnd)],
    recommended: [r(minVnd), r(maxVnd)],
    premium: [r(maxVnd), r(maxVnd * 1.3)],
  };
}

/** A starting description built only from what the client typed; only section labels are fixed text. */
export function draftDescription(d: WizardState, lang: Lang): string {
  const vn = lang === 'VN';
  const skills = d.skills.map((s) => s.trim()).filter(Boolean);
  const deliverables = d.deliverables.map((s) => s.trim()).filter(Boolean);
  const parts = [d.title.trim()];
  if (skills.length) parts.push(`${vn ? 'Kỹ năng' : 'Skills'}: ${skills.join(', ')}`);
  if (deliverables.length) parts.push(`${vn ? 'Bàn giao' : 'Deliverables'}:\n${deliverables.map((x) => `- ${x}`).join('\n')}`);
  if (d.targetAudience.trim()) parts.push(`${vn ? 'Đối tượng' : 'Audience'}: ${d.targetAudience.trim()}`);
  return parts.filter(Boolean).join('\n\n');
}

// ---- display helpers -----------------------------------------------------------

/** "1.000.000 ₫ – 2.000.000 ₫", a single value for a fixed/equal budget, "—" when nothing is set (drafts). */
export function formatBudget(j: Pick<Job, 'budget_type' | 'budget_min_vnd' | 'budget_max_vnd'>): string {
  if (!j.budget_min_vnd && !j.budget_max_vnd) return '—';
  if (j.budget_type === 'fixed' || j.budget_min_vnd === j.budget_max_vnd) return formatVND(j.budget_min_vnd);
  return `${formatVND(j.budget_min_vnd)} – ${formatVND(j.budget_max_vnd)}`;
}

/**
 * Starting price and days of a proposal (spec Đợt 3 A7): the midpoint of the job's valid budget, or its
 * one valid bound, and the job's duration; null where the job gives nothing usable. Only a suggestion: the
 * freelancer edits both and the server checks them as before (proposalTermsError).
 */
export function proposalDefaults(
  j: Pick<Job, 'budget_type' | 'budget_min_vnd' | 'budget_max_vnd' | 'duration_days'>,
): { priceVND: number | null; days: number | null } {
  const ok = (n: number) => Number.isInteger(n) && n >= MIN_VND && n <= MAX_VND;
  const lo = ok(j.budget_min_vnd) ? j.budget_min_vnd : null;
  const hi = ok(j.budget_max_vnd) ? j.budget_max_vnd : null;
  let priceVND: number | null = lo ?? hi;
  if (j.budget_type !== 'fixed' && lo !== null && hi !== null && lo <= hi) priceVND = Math.floor((lo + hi) / 2);
  const d = j.duration_days;
  return { priceVND, days: Number.isInteger(d) && d >= 1 && d <= MAX_DAYS ? d : null };
}

/** base moved by pct percent, rounded to a whole number and kept within [lo, hi]. */
export function nudge(base: number, pct: -25 | 0 | 25, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, Math.round(base * (1 + pct / 100))));
}

/** "2030-01-31" → "31/01/2030"; "" → "—". The deadline is a calendar date, not an instant. */
export function formatDeadline(ymd: string): string {
  return ymd ? ymd.split('-').reverse().join('/') : '—';
}

// ---- edits of an open job (spec 2026-10-20-dot1 D12) ---------------------------

/** The revisions made after `since` (a proposal's sending or last reconfirmation), oldest first. */
export function revisionsSince(revs: JobRevision[], since: string): JobRevision[] {
  const t = Date.parse(since);
  return revs.filter((r) => Date.parse(r.created_at) > t).sort((a, b) => a.revision - b.revision);
}

/** job-service checkTerms: a price of MIN_VND..MAX_VND and 1..MAX_DAYS whole days; the message, or null. */
export function proposalTermsError(price: number | null, days: string, lang: Lang): string | null {
  if (price === null || price < MIN_VND || price > MAX_VND) {
    return lang === 'VN'
      ? `Giá đề xuất phải từ ${formatVND(MIN_VND)} đến ${formatVND(MAX_VND)}.`
      : `Your price must be between ${formatVND(MIN_VND)} and ${formatVND(MAX_VND)}.`;
  }
  const d = days.trim();
  if (!/^\d{1,3}$/.test(d) || +d < 1 || +d > MAX_DAYS) {
    return lang === 'VN' ? `Thời gian hoàn thành phải từ 1 đến ${MAX_DAYS} ngày.` : `Delivery time must be 1 to ${MAX_DAYS} days.`;
  }
  return null;
}

/** One field an edit changes, as job_revisions.changed stores it. */
export interface FieldChange {
  field: string;
  old: unknown;
  next: unknown;
}

// job-service usecase/revisions.go trackedFields and importantFields: keep the two in step.
const TRACKED_FIELDS = ['title', 'category', 'project_type', 'level', 'skills', 'description', 'deliverables', 'target_audience',
  'figma_url', 'budget_type', 'budget_min_vnd', 'budget_max_vnd', 'duration_days', 'deadline', 'summary'] as const;
/** Changing one of these asks every applicant to reconfirm (owner answer Q2, a lower budget included). */
export const IMPORTANT_FIELDS: ReadonlySet<string> = new Set(['description', 'deliverables', 'budget_type', 'budget_min_vnd',
  'budget_max_vnd', 'deadline', 'duration_days', 'skills']);

const sameField = (f: string, a: unknown, b: unknown): boolean => {
  if (!Array.isArray(a) && !Array.isArray(b)) return a === b;
  const x = (a ?? []) as string[];
  const y = (b ?? []) as string[];
  if (f === 'skills') {
    const set = (l: string[]) => [...new Set(l)].sort().join('\n'); // a set: the order never counts
    return set(x) === set(y);
  }
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

/** What saving `input` (toJobInput) over `job` changes, in job-service's field order. */
export function jobChanges(job: Job, input: Record<string, unknown>): FieldChange[] {
  return TRACKED_FIELDS.filter((f) => !sameField(f, job[f], input[f])).map((f) => ({ field: f, old: job[f], next: input[f] }));
}

const FIELD_LABEL: Record<string, [string, string]> = {
  description: ['mô tả', 'description'],
  deliverables: ['sản phẩm bàn giao', 'deliverables'],
  budget_type: ['ngân sách', 'budget'],
  budget_min_vnd: ['ngân sách', 'budget'],
  budget_max_vnd: ['ngân sách', 'budget'],
  deadline: ['hạn chót', 'deadline'],
  duration_days: ['thời gian', 'duration'],
  skills: ['kỹ năng', 'skills'],
  title: ['tiêu đề', 'title'],
  category: ['danh mục', 'category'],
  project_type: ['loại dự án', 'project type'],
  level: ['cấp độ', 'level'],
  target_audience: ['đối tượng', 'audience'],
  figma_url: ['link Figma', 'Figma link'],
  summary: ['tóm tắt', 'summary'],
};

/** A tracked field's name as people read it (spec §5); the three budget fields read as one. */
export function fieldLabel(field: string, lang: Lang): string {
  return FIELD_LABEL[field]?.[lang === 'VN' ? 0 : 1] ?? field;
}

/** One side of "old → new": money in VND, the deadline as a date, a list joined, nothing as "—". */
export function formatFieldValue(field: string, value: unknown, lang: Lang): string {
  if (value == null || value === '' || (Array.isArray(value) && value.length === 0)) return '—';
  if (Array.isArray(value)) return value.join(', ');
  if (field === 'budget_min_vnd' || field === 'budget_max_vnd') return formatVND(Number(value));
  if (field === 'deadline') return formatDeadline(String(value));
  if (field === 'duration_days') return lang === 'VN' ? `${value} ngày` : `${value} days`;
  if (field === 'category') return CATEGORY[value as JobCategory]?.[lang === 'VN' ? 'vn' : 'en'] ?? String(value);
  return String(value);
}

/** Where a proposed price sits against the budget; `pct` is the rounded gap to the nearer bound. */
export function priceVsBudget(
  price: number,
  j: Pick<Job, 'budget_type' | 'budget_min_vnd' | 'budget_max_vnd'>,
): { kind: 'within' | 'above' | 'below'; pct: number } {
  const lo = j.budget_min_vnd;
  const hi = j.budget_type === 'fixed' ? j.budget_min_vnd : j.budget_max_vnd;
  if (hi > 0 && price > hi) return { kind: 'above', pct: Math.round(((price - hi) / hi) * 100) };
  if (lo > 0 && price < lo) return { kind: 'below', pct: Math.round(((lo - price) / lo) * 100) };
  return { kind: 'within', pct: 0 };
}

/** Applicants by fit (best first, unscored last), by price (lowest first) or newest first; ties go to whoever applied first. */
export function sortApplicants(ps: Proposal[], by: 'fit' | 'price' | 'newest', fit: Record<string, number | null>): Proposal[] {
  const at = (p: Proposal) => Date.parse(p.created_at);
  const score = (p: Proposal) => fit[p.freelancer_id] ?? null;
  const cmp = {
    fit: (a: Proposal, b: Proposal) => {
      const sa = score(a);
      const sb = score(b);
      if (sa === sb) return at(a) - at(b);
      if (sa === null) return 1;
      if (sb === null) return -1;
      return sb - sa;
    },
    price: (a: Proposal, b: Proposal) => a.price_vnd - b.price_vnd || at(a) - at(b),
    newest: (a: Proposal, b: Proposal) => at(b) - at(a),
  }[by];
  return [...ps].sort(cmp);
}

// ---- queries ---------------------------------------------------------------------

export interface OpenFilter {
  category?: JobCategory;
  q?: string;
  skills?: string[];
}

export const jobKeys = {
  all: ['jobs'] as const,
  mine: (status?: JobStatus) => ['jobs', 'mine', status ?? ''] as const,
  open: (f: OpenFilter) => ['jobs', 'open', f] as const,
  detail: (id: string) => ['jobs', 'detail', id] as const,
  proposals: (id: string) => ['jobs', 'proposals', id] as const,
  myProposals: ['jobs', 'my-proposals'] as const,
  myInvitations: ['jobs', 'my-invitations'] as const,
  /** version 0 = the current one; every version of a job sits under ['jobs', 'nda', id]. */
  nda: (id: string, version = 0) => ['jobs', 'nda', id, version] as const,
  ndaTemplates: ['jobs', 'nda-templates'] as const,
  accessLog: (id: string, action = '') => ['jobs', 'access-log', id, action] as const,
  invitations: (id: string) => ['jobs', 'invitations', id] as const,
  revisions: (id: string) => ['jobs', 'revisions', id] as const,
  stats: ['jobs', 'stats'] as const,
  matches: (id: string) => ['jobs', 'matches', id] as const,
  /** Not under 'jobs': a job write (shortlist, reject, ...) must not re-score (30/min at the gateway). */
  fit: (id: string, ids: string[]) => ['matching', 'fit', id, ids] as const,
};

const qs = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => v && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

const nextCursor = (last: Page<unknown>) => last.next_cursor || undefined;

/** The client's job counts (spec 2026-10-20-dot1 D2); new_applicants and pending_invitations count open jobs only. */
export interface JobStats {
  draft: number;
  open: number;
  closed: number;
  new_applicants: number;
  pending_invitations: number;
  nda_open: number;
}

export function useMyJobStats() {
  return useQuery({ queryKey: jobKeys.stats, queryFn: () => api<JobStats>('/me/jobs/stats') });
}

export function useMyJobs(status?: JobStatus) {
  return useInfiniteQuery({
    queryKey: jobKeys.mine(status),
    queryFn: ({ pageParam }) => api<Page<JobView>>(`/me/jobs${qs({ status, cursor: pageParam })}`),
    initialPageParam: '',
    getNextPageParam: nextCursor,
  });
}

export function useOpenJobs(f: OpenFilter, opts: { enabled?: boolean } = {}) {
  return useInfiniteQuery({
    enabled: opts.enabled ?? true,
    queryKey: jobKeys.open(f),
    queryFn: ({ pageParam }) =>
      api<Page<JobView>>(`/jobs${qs({ category: f.category, q: f.q, skills: f.skills?.join(','), cursor: pageParam })}`),
    initialPageParam: '',
    getNextPageParam: nextCursor,
    staleTime: 30_000,
  });
}

export const getJobView = (id: string) => api<JobView>(`/jobs/${id}`);

export function useJob(id?: string) {
  return useQuery({ queryKey: jobKeys.detail(id ?? ''), enabled: !!id, queryFn: () => getJobView(id!) });
}

export function useJobProposals(id?: string) {
  return useQuery({
    queryKey: jobKeys.proposals(id ?? ''),
    enabled: !!id,
    queryFn: async () => (await api<{ items: Proposal[] }>(`/jobs/${id}/proposals`)).items,
  });
}

/** One version of the NDA (0 = current) and its hash. Needs sign-in, so a guest gets a 401 straight away (no retry); `enabled` lets the caller wait for the modal to open. */
export function useJobNda(id: string | undefined, enabled: boolean, version = 0) {
  return useQuery({
    queryKey: jobKeys.nda(id ?? '', version),
    enabled: !!id && enabled,
    retry: false,
    queryFn: () => api<NdaTerms>(`/jobs/${id}/nda${version ? `?version=${version}` : ''}`),
  });
}

/** The industry NDA templates (fixed per deploy). */
export function useNdaTemplates(enabled = true) {
  return useQuery({
    queryKey: jobKeys.ndaTemplates,
    enabled,
    staleTime: Infinity,
    queryFn: () => api<NdaTemplate[]>('/jobs/nda-templates'),
  });
}

/** The PDF of a file-mode NDA (version 0 = current). Every download by anyone but the owner is logged (download_nda). */
export async function fetchNdaFile(jobId: string, version = 0): Promise<ArrayBuffer> {
  const res = await fetchRaw(`/jobs/${jobId}/nda/file${version ? `?version=${version}` : ''}`);
  return res.arrayBuffer();
}

/** The owner's access log (newest first), optionally of one action (filtered by the server). */
export function useAccessLogPages(id: string | undefined, action?: AccessEntry['action']) {
  return useInfiniteQuery({
    queryKey: jobKeys.accessLog(id ?? '', action),
    enabled: !!id,
    queryFn: ({ pageParam }) => api<Page<AccessEntry>>(`/jobs/${id}/access-log${qs({ action, cursor: pageParam })}`),
    initialPageParam: '',
    getNextPageParam: nextCursor,
  });
}

/** A job's edits, newest first; read with the same rights as its details (an unsigned nda job: NDA_REQUIRED). */
export function useJobRevisions(jobId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: jobKeys.revisions(jobId ?? ''),
    enabled: !!jobId && enabled,
    retry: false,
    queryFn: async () => (await api<{ items: JobRevision[] }>(`/jobs/${jobId}/revisions`)).items,
  });
}

/** The owner's invitations of a job, newest first (at most 50, the per-job cap). */
export function useJobInvitations(id: string | undefined) {
  return useQuery({
    queryKey: jobKeys.invitations(id ?? ''),
    enabled: !!id,
    queryFn: async () => (await api<{ items: Invitation[] }>(`/jobs/${id}/invitations`)).items,
  });
}

/** ai-service caps one scoring call at this many ids. */
const MAX_SCORE_IDS = 50;

/** Fit of each freelancer to the job, keyed by id. Raw ai-service JSON like matchFreelancers; no retry:
 *  the page shows "no data" instead. */
export function useFitScores(job: Job | undefined, ids: string[]) {
  return useQuery({
    queryKey: jobKeys.fit(job?.id ?? '', ids),
    enabled: !!job && ids.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const out: Record<string, FitScore> = {};
      for (let i = 0; i < ids.length; i += MAX_SCORE_IDS) {
        const res = await fetchRaw('/matching/score', {
          body: { title: job!.title, description: job!.description, required_skills: job!.skills, freelancer_ids: ids.slice(i, i + MAX_SCORE_IDS) },
        });
        for (const s of ((await res.json()) as { scores: FitScore[] }).scores) out[s.id] = s;
      }
      return out;
    },
  });
}

export function useMyProposals() {
  return useQuery({
    queryKey: jobKeys.myProposals,
    queryFn: async () => (await api<{ items: MyProposal[] }>('/me/proposals')).items,
  });
}

/** The freelancer's invitations, newest first (the latest 100; deleted jobs left out). */
export function useMyInvitations() {
  return useQuery({
    queryKey: jobKeys.myInvitations,
    queryFn: async () => (await api<{ items: MyInvitation[] }>('/me/invitations')).items,
  });
}

/** Every write invalidates all job caches (lists, details, proposal counts). */
export function useJobMutations() {
  const qc = useQueryClient();
  const onSuccess = () => qc.invalidateQueries({ queryKey: jobKeys.all });
  return {
    create: useMutation({ mutationFn: (input: Record<string, unknown>) => api<Job>('/jobs', { body: input }), onSuccess }),
    update: useMutation({
      mutationFn: (v: { id: string; input: Record<string, unknown> }) => api<Job>(`/jobs/${v.id}`, { method: 'PUT', body: v.input }),
      onSuccess,
    }),
    // An nda job needs the hash of the NDA preview the client confirmed (ADR-014 C2).
    publish: useMutation({
      mutationFn: (v: { id: string; ndaConfirmedHash?: string }) =>
        api<Job>(`/jobs/${v.id}/publish`, v.ndaConfirmedHash ? { body: { nda_confirmed_hash: v.ndaConfirmedHash } } : { method: 'POST' }),
      onSuccess,
    }),
    previewNdaVersion: useMutation({
      mutationFn: (v: { jobId: string; input: NdaInput }) => api<NdaPreview>(`/jobs/${v.jobId}/nda/versions/preview`, { body: v.input }),
    }),
    // The client confirms exactly the previewed content: its hash and the version it was built on.
    createNdaVersion: useMutation({
      mutationFn: (v: { jobId: string; input: NdaInput; baseVersion: number; confirmedHash: string }) =>
        api<{ version: number }>(`/jobs/${v.jobId}/nda/versions`, {
          body: { ...v.input, base_version: v.baseVersion, nda_confirmed_hash: v.confirmedHash, confirm: true },
        }),
      onSuccess,
    }),
    // The server parses a JSON body even when there is no reason.
    close: useMutation({
      mutationFn: (v: { id: string; reason?: string }) => api<Job>(`/jobs/${v.id}/close`, { body: { reason: v.reason ?? '' } }),
      onSuccess,
    }),
    // a job closed as hired whose contract was terminated opens again with a deadline (Đợt 3 B8)
    reopen: useMutation({
      mutationFn: (v: { jobId: string; deadline: string }) => api<Job>(`/jobs/${v.jobId}/reopen`, { body: { deadline: v.deadline } }),
      onSuccess,
    }),
    remove: useMutation({ mutationFn: (id: string) => api<void>(`/jobs/${id}`, { method: 'DELETE' }), onSuccess }),
    removeAttachment: useMutation({
      mutationFn: (v: { jobId: string; attachmentId: string }) =>
        api<void>(`/jobs/${v.jobId}/attachments/${v.attachmentId}`, { method: 'DELETE' }),
      onSuccess,
    }),
    submitProposal: useMutation({
      mutationFn: (v: { jobId: string; price_vnd: number; days: number; cover_letter: string }) =>
        api<Proposal>(`/jobs/${v.jobId}/proposals`, { body: { price_vnd: v.price_vnd, days: v.days, cover_letter: v.cover_letter } }),
      onSuccess,
    }),
    // Only the job's own detail and NDA state change; lists stay summaries (the server never unlocks them).
    acceptNda: useMutation({
      mutationFn: (v: { jobId: string; ndaHash: string }) =>
        api<{ job_id: string; account_id: string; accepted_at: string; version: number }>(`/jobs/${v.jobId}/nda/accept`, { body: { nda_hash: v.ndaHash } }),
      onSuccess: (_data, v) =>
        Promise.all([
          qc.invalidateQueries({ queryKey: jobKeys.detail(v.jobId) }),
          qc.invalidateQueries({ queryKey: ['jobs', 'nda', v.jobId] }),
        ]),
    }),
    setClientStatus: useMutation({
      mutationFn: (v: { jobId: string; proposalId: string; status: ClientStatus }) =>
        api<Proposal>(`/jobs/${v.jobId}/proposals/${v.proposalId}/client-status`, { method: 'PUT', body: { status: v.status } }),
      onSuccess,
    }),
    invite: useMutation({
      mutationFn: (v: { jobId: string; freelancerIds: string[]; message: string }) =>
        api<InviteResult>(`/jobs/${v.jobId}/invitations`, { body: { freelancer_ids: v.freelancerIds, message: v.message } }),
      onSuccess,
    }),
    declineInvitation: useMutation({
      mutationFn: (id: string) => api<Invitation>(`/me/invitations/${id}/decline`, { method: 'POST' }),
      onSuccess,
    }),
    withdrawProposal: useMutation({
      mutationFn: (proposalId: string) => api<Proposal>(`/me/proposals/${proposalId}/withdraw`, { method: 'POST' }),
      onSuccess,
    }),
    // `revision` is the one the freelancer read; an older one is 409 JOB_CHANGED (the client edited again).
    reconfirmProposal: useMutation({
      mutationFn: (v: { proposalId: string; revision: number; price_vnd: number; days: number }) =>
        api<Proposal>(`/me/proposals/${v.proposalId}/reconfirm`, { body: { revision: v.revision, price_vnd: v.price_vnd, days: v.days } }),
      onSuccess,
    }),
  };
}

// ---- attachments: upload / download ----------------------------------------------

const COMPLETE_RETRY_MS = [2000, 4000, 8000];
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * 1. sha256, 2. declare the file, 3. PUT the bytes straight to storage (no auth, no cookies),
 * 4. complete (the server scans). `complete` is retried on SCAN_UNAVAILABLE after 2s, 4s, 8s;
 * after that the error is thrown and the file stays `pending` (the owner can delete it).
 * `sleep` is injectable for tests. `purpose: 'nda'` uploads the PDF of a file-mode NDA (ADR-014), `'logo'` the job's logo (ADR-035).
 */
export async function uploadAttachment(
  jobId: string,
  file: File,
  onState: (a: Partial<Attachment> & { progress?: number }) => void,
  sleep: (ms: number) => Promise<void> = wait,
  purpose: 'brief' | 'nda' | 'logo' = 'brief',
): Promise<Attachment> {
  return uploadFile(`/jobs/${jobId}/attachments`, file, onState, sleep, purpose !== 'brief' ? { purpose } : {});
}

/**
 * The upload steps of uploadAttachment for any file collection at `base` (POST base declares, POST
 * base/:id/complete scans): a job's brief files, or a contract milestone's delivery files.
 */
export async function uploadFile<A extends Attachment = Attachment>(
  base: string,
  file: File,
  onState: (a: Partial<A> & { progress?: number }) => void,
  sleep: (ms: number) => Promise<void> = wait,
  extra: Record<string, string | number> = {},
): Promise<A> {
  const sha256 = await sha256Hex(file);
  if (!sha256) throw new Error('Cannot hash this file in the browser');
  const plan = await api<{ attachment: A; upload_url: string; expires_at: string }>(base, {
    body: { filename: file.name, size: file.size, sha256, ...extra },
  });
  const id = plan.attachment.id;
  onState({ ...plan.attachment, progress: 0 });

  const put = await fetch(plan.upload_url, { method: 'PUT', body: file, credentials: 'omit' });
  if (!put.ok) throw new Error(`Upload failed (${put.status})`);
  onState({ id, progress: 1 } as Partial<A> & { progress: number });

  for (let attempt = 0; ; attempt++) {
    try {
      const done = await api<A>(`${base}/${id}/complete`, { method: 'POST' });
      onState({ ...done, progress: 1 });
      return done;
    } catch (err) {
      const unavailable = (err as { code?: string }).code === 'SCAN_UNAVAILABLE';
      if (!unavailable || attempt >= COMPLETE_RETRY_MS.length) throw err;
      await sleep(COMPLETE_RETRY_MS[attempt]);
    }
  }
}

/** A brief file the browser can show inline (ADR-035). */
export const isImageAttachment = (a: Attachment) => /^image\/(png|jpeg|webp)$/.test(a.mime_type);

/**
 * An image attachment as an object URL, fetched like a download (so an nda job's read is logged) and kept
 * for the session. Its own key root: invalidating the job never refetches it. SCAN_UNAVAILABLE (all
 * download slots busy, or a re-scan pending) is retried 5 times, 0.5s to 8s apart.
 */
export function useAttachmentImage(jobId: string, a: Attachment, enabled: boolean): UseQueryResult<string> {
  return useQuery({
    queryKey: ['attachment-image', jobId, a.id],
    enabled,
    queryFn: async () => URL.createObjectURL(await (await fetchRaw(`/jobs/${jobId}/attachments/${a.id}/content`)).blob()),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: (n, err) => (err as { code?: string }).code === 'SCAN_UNAVAILABLE' && n < 5,
    retryDelay: (n) => 500 * 2 ** n,
  });
}

/** Authenticated download of a clean file: fetch → blob → <a download>. */
export async function downloadAttachment(jobId: string, a: Attachment): Promise<void> {
  return downloadFrom(`/jobs/${jobId}/attachments/${a.id}/content`, a.filename);
}

/** Authenticated download of `path` saved as `filename`. */
export async function downloadFrom(path: string, filename: string): Promise<void> {
  const res = await fetchRaw(path);
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link); // Firefox ignores click() on a detached anchor
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // revoking right away can cancel the download in Firefox/Safari
}

// ---- AI matching ------------------------------------------------------------------

/** The stored AI matching result of the owner's job (ADR-058). job-service runs matching when the job is
 *  published and again only when what the ranker reads changes (title, description or summary, skills).
 *  'none' = no stored result yet (a job published before ADR-058); stale = the job was edited and these
 *  matches are for its previous version while the new run is pending. */
export interface JobMatches {
  status: 'none' | 'pending' | 'ready' | 'failed';
  stale: boolean;
  retrieval_method: string;
  matches: MatchedFreelancer[];
  requested_at: string | null;
  matched_at: string | null;
}

/** A run still pending after this long is shown as failed, with "Retry": the request may be lost
 *  (a stack without ai-service, ADR-058). */
export const MATCH_TIMEOUT_MS = 60_000;

export function matchTimedOut(m: JobMatches | undefined, now = Date.now()): boolean {
  return m?.status === 'pending' && !!m.requested_at && now - Date.parse(m.requested_at) > MATCH_TIMEOUT_MS;
}

/** When a matching result was saved, as "20/11, 23:43" (day/month, 24-hour local time). Built by hand:
 *  toLocaleString gives "20-11" for vi-VN in some ICU builds. The same in both languages. */
export function formatSavedAt(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const getJobMatches = (id: string) => api<JobMatches>(`/jobs/${id}/matches`);
export const refreshJobMatches = (id: string) => api<JobMatches>(`/jobs/${id}/matches/refresh`, { method: 'POST' });

/** Polls every 3 s while a run is pending, until it lands or times out. */
export function useJobMatches(id?: string) {
  return useQuery({
    queryKey: jobKeys.matches(id ?? ''),
    enabled: !!id,
    queryFn: () => getJobMatches(id!),
    refetchInterval: (q) => (q.state.data?.status === 'pending' && !matchTimedOut(q.state.data) ? 3000 : false),
  });
}

// ---- AI job budget (ADR-013) ------------------------------------------------------

type Quantiles = { p25: number; p50: number; p75: number };

/** Budget = VN day rate (TopCV salary medians) x work days, in VND; work days from similar contracts. */
export interface JobBudgetSuggestion extends Quantiles {
  currency: 'VND';
  effort_days: Quantiles;
  /** The work days the budget is for: the client's, else effort_days.p50. */
  used_effort_days: number;
  effort_basis: 'category_service' | 'category' | 'global';
  effort_sample_size: number;
  day_rate: { lo: number; mid: number; hi: number };
  rate_level: JobLevel;
  rate_source: string;
  confidence: 'medium' | 'low';
  source: 'vn_salary_topcv_2025_2026';
  notes: string[];
}

/** A whole number of days in 1..365, else undefined (not sent). */
export function daysOrUndefined(s: string): number | undefined {
  const n = Number(s);
  return s.trim() && Number.isInteger(n) && n >= 1 && n <= 365 ? n : undefined;
}

/** Raw ai-service JSON like matching. No retry: the wizard falls back to its demo tiers. Only
 *  public job fields go out (title, skills), never the description (NDA, ADR-012). `enabled`
 *  keeps it off while the client is still typing the title in step 1. */
export function useJobBudgetSuggestion(
  category: JobCategory | '',
  level: JobLevel | '',
  title: string,
  skills: string[],
  effortDays: string,
  enabled: boolean,
) {
  const body = { category, level: level || undefined, title: title.trim().slice(0, 200) || undefined, skills: skills.slice(0, 20).map((s) => s.slice(0, 50)), effort_days: daysOrUndefined(effortDays) };
  return useQuery({
    queryKey: ['pricing', 'job-budget', body] as const,
    enabled: enabled && !!category,
    staleTime: Infinity, // the tables only change with a deploy
    retry: false,
    placeholderData: keepPreviousData, // no flicker while the client edits the work days
    queryFn: async (): Promise<JobBudgetSuggestion> => (await fetchRaw('/pricing/job-budget', { body })).json(),
  });
}

/** Step 4 tiers from the day-rate band: low/mid/high for a fixed budget; for a range, the
 *  lower half, the whole and the upper half of [low, high]. */
export function aiPriceTiers(
  s: Pick<JobBudgetSuggestion, 'p25' | 'p50' | 'p75'>,
  fixed: boolean,
): Record<'economy' | 'recommended' | 'premium', [number, number]> {
  return fixed
    ? { economy: [s.p25, s.p25], recommended: [s.p50, s.p50], premium: [s.p75, s.p75] }
    : { economy: [s.p25, s.p50], recommended: [s.p25, s.p75], premium: [s.p50, s.p75] };
}

/** A moderator or admin closes someone else's job (POST /moderation/jobs/:id/close). */
export function moderationCloseJob(id: string, reason: string) {
  return api<Job>(`/moderation/jobs/${id}/close`, { method: 'POST', body: { reason } });
}
