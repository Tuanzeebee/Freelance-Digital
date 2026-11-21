"use client";

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  X, 
  Sparkles, 
  CheckCircle, 
  Lightbulb,
  ChevronDown,
  Briefcase,
  ArrowLeft, 
  ArrowRight, 
  Sliders, 
  ShieldCheck, 
  FileText, 
  Paperclip, 
  CheckCircle2,
  FlaskConical,
  AlertCircle,
  Loader2,
  UploadCloud,
  Check, 
  Zap,
  Search,
  Tag,
  PackageCheck,
  FileSpreadsheet,
  FileImage,
  FileCode2,
  History,
  Trash2
, FileUp, Upload
} from 'lucide-react';

import { ApiError, errorMessage } from '../../../lib/api';
import { formatBytes, formatVND, parseVND } from '../../../lib/format';
import MoneyInput from './MoneyInput';
import NdaPreviewDialog from './NdaPreviewDialog';
import NdaArticleEditor from '../nda/NdaArticleEditor';
import NdaVersionDialog from '../nda/NdaVersionDialog';
import { DetailsLayout } from '../project-ui';
import EditJobConfirmDialog from './EditJobConfirmDialog';
import JobLogoField from './JobLogoField';
import { AttachmentThumb } from '../shared/AttachmentImages';
import HelpTip from '../shared/HelpTip';
import AiOptimizeButton from '../billing/AiConfirmDialog';
import FieldHelp from './FieldHelp';
import JobAiSuggestions from './JobAiSuggestions';
import JobImportPanel from './JobImportPanel';
import { clearJobDraft, jobDraftKey, loadJobDraft, saveJobDraft } from '../../../lib/jobDraft';
import { useSession } from '../../../lib/session';
import { deadlineWarnings } from '../../../lib/jobDeadline';
import { assistInput, parseJobAiOutput, type JobAiOutput, type RowKey, type WizardPatch } from '../../../lib/jobAi';
import { useBillingMe, usePlans } from '../../../lib/billing';
import { firstStepToReview, IMPORT_ACCEPT } from '../../../lib/jobImport';
import type { HelpField } from '../../../lib/jobFieldHelp';
import {
  ATTACH_ACCEPT,
  MAX_NDA_TERMS,
  MAX_SUMMARY,
  MAX_VND,
  MIN_VND,
  NDA_DISCLAIMER,
  addDays,
  aiPriceTiers,
  demoPriceTiers,
  LEVEL_OPTIONS,
  isAllowedAttachment,
  jobChanges,
  rejectReasonText,
  toJobInput,
  uploadAttachment,
  useJob,
  useJobBudgetSuggestion,
  daysOrUndefined,
  useJobMutations,
  useJobProposals,
  useNdaTemplates,
  validateStep,
  vnToday,
  type Attachment,
  type FieldChange,
  type Job,
  type JobBudgetSuggestion,
  type JobCategory,
  type JobLevel,
  type JobStatus,
  type JobVisibility,
  type NdaArticle,
  type NdaMode,
  type ProjectType,
  type ScanStatus,
  type WizardState,
} from '../../../lib/jobs';

interface ClientPostJobViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  /** Re-open an existing job (e.g. "Edit job" from matching); omitted = empty form. */
  initialJob?: Job;
  onContinueToMatching: (job: Job) => void;
  /** "edit": an open job's steps 1-3 on one page, saved in place (spec 2026-10-20-dot1 D14). */
  layout?: 'wizard' | 'edit';
  onSaved?: (job: Job) => void;
  onCancel?: () => void;
}

const CATEGORY_OPTIONS: [JobCategory, string, string][] = [
  ['design', 'Thiết kế & UI/UX', 'UI/UX & Design'],
  ['programming', 'Lập trình Frontend / Fullstack', 'Frontend / Fullstack Dev'],
  ['blockchain', 'Smart Contract & Web3 DApp', 'Smart Contract & Web3'],
  ['writing', 'Viết lách & Content Marketing', 'Content & Copywriting'],
  ['marketing', 'Growth Marketing & SEO', 'Growth & Community'],
  ['music', 'Âm nhạc & Âm thanh', 'Music & Audio'],
];

/** Server field (snake_case, from VALIDATION_ERROR details) → the wizard step that edits it. */
const FIELD_STEP: Record<string, 1 | 2 | 3> = {
  title: 1, category: 1, project_type: 1, level: 1, skills: 1,
  visibility: 1, summary: 1, nda_penalty_vnd: 1, nda_extra_terms: 1,
  nda_mode: 1, nda_template: 1, nda_articles: 1, nda_file_id: 1,
  description: 2, deliverables: 2, target_audience: 2, figma_url: 2,
  budget_type: 3, budget_min_vnd: 3, budget_max_vnd: 3, duration_days: 3, deadline: 3,
};

const VISIBILITIES: JobVisibility[] = ['public', 'anonymous', 'nda'];
/** nda_articles[3].body → nda_articles: the step and label of a server field. */
const baseField = (k: string) => k.replace(/\[.*$/, '');
const DEFAULT_NDA_TEMPLATE = 'general-v2';
/** Characters as the server counts them: after trimming, one per code point. */
const charCount = (s: string) => [...s.trim()].length;
const TEXTAREA =
  'w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border focus:bg-white dark:focus:bg-[#121824] text-xs md:text-sm font-medium text-slate-900 dark:text-white transition-all outline-none resize-none leading-relaxed disabled:opacity-60 disabled:cursor-not-allowed';
const borderFor = (bad: boolean) => (bad ? 'border-rose-400 dark:border-rose-700 focus:border-rose-500' : 'border-slate-200 dark:border-slate-800 focus:border-blue-500');

const MAX_FILE_BYTES = 52_428_800; // job-service per-file limit
const DEFAULT_DAYS = '7';
const EPOCH = new Date(0);

/** One row of the attachment list: a server attachment, or a file still being declared/uploaded. */
interface UploadItem {
  key: string;
  id?: string;
  name: string;
  size: number;
  status: ScanStatus;
  uploading: boolean;
  reason?: string;
  error?: string;
  /** Named in an ATTACHMENTS_PENDING error: blocks publishing until removed. */
  stuck?: boolean;
  mime?: string;
  /** AI check of an image (ADR-035). */
  moderation?: Attachment['moderation'];
  /** Object URL of an image picked in this tab. */
  preview?: string;
}

// A server file still `pending` with no upload running in this tab (e.g. the tab was closed mid-upload) blocks publishing.
const toItem = (a: Attachment): UploadItem => ({
  key: a.id, id: a.id, name: a.filename, size: a.size_bytes, status: a.scan_status, uploading: false,
  reason: a.reject_reason || undefined, stuck: a.scan_status === 'pending', mime: a.mime_type, moderation: a.moderation,
});

const amountInput = (n: number | undefined) => (n && n > 0 ? String(n) : '');
const groupVND = (n: number) => n.toLocaleString('vi-VN');

/** Wizard fields from an existing job, or an empty form (deadline = today in Vietnam + default duration). */
function initialWizard(job: Job | undefined, now: Date): WizardState {
  const days = job?.duration_days ? String(job.duration_days) : DEFAULT_DAYS;
  const fixed = job?.budget_type === 'fixed';
  return {
    title: job?.title ?? '',
    category: job?.category ?? '',
    projectType: job?.project_type || 'one_time',
    level: job?.level || 'intermediate',
    skills: job?.skills ?? [],
    description: job?.description ?? '',
    deliverables: job?.deliverables ?? [],
    targetAudience: job?.target_audience ?? '',
    figmaUrl: job?.figma_url ?? '',
    budgetType: fixed ? 'fixed' : 'range',
    budgetMin: fixed ? '' : amountInput(job?.budget_min_vnd),
    budgetMax: fixed ? '' : amountInput(job?.budget_max_vnd),
    fixedBudget: fixed ? amountInput(job?.budget_min_vnd) : '',
    effortDays: job?.effort_days ? String(job.effort_days) : '',
    durationDays: days,
    deadline: job?.deadline || addDays(vnToday(now), Number(days)),
    visibility: job?.visibility || 'public',
    summary: job?.summary ?? '',
    ndaPenalty: amountInput(job?.nda_penalty_vnd),
    ndaExtraTerms: job?.nda_extra_terms ?? '',
    // ADR-014: a new NDA starts from an industry template; an nda job saved before keeps its P0 fields ("").
    ndaMode: job?.nda_mode || (job?.visibility === 'nda' ? '' : 'template'),
    ndaTemplate: job?.nda_mode === 'template' ? job.nda_template : DEFAULT_NDA_TEMPLATE,
    ndaArticles: job?.nda_articles ?? [],
    ndaFileId: job?.nda_file_id ?? null,
  };
}

interface SkillOption {
  name: string;
  category: 'Design' | 'Frontend' | 'Backend' | 'Web3' | 'AI' | 'Marketing';
  popular?: boolean;
}

interface DeliverableOption {
  name: string;
  category: 'Design' | 'Frontend' | 'Backend' | 'Web3' | 'Docs';
  popular?: boolean;
}

const SKILL_CATALOG: SkillOption[] = [
  // Design & UI/UX
  { name: 'UI/UX Design', category: 'Design', popular: true },
  { name: 'Figma', category: 'Design', popular: true },
  { name: 'Landing Page', category: 'Design', popular: true },
  { name: 'Design System', category: 'Design', popular: true },
  { name: 'Prototyping', category: 'Design' },
  { name: 'Mobile App Design', category: 'Design' },
  { name: 'Wireframing', category: 'Design' },
  { name: 'Adobe Illustrator', category: 'Design' },
  { name: 'Adobe Photoshop', category: 'Design' },
  { name: '3D UI / Spline', category: 'Design' },
  
  // Frontend
  { name: 'React', category: 'Frontend', popular: true },
  { name: 'Next.js', category: 'Frontend', popular: true },
  { name: 'Tailwind CSS', category: 'Frontend', popular: true },
  { name: 'TypeScript', category: 'Frontend', popular: true },
  { name: 'JavaScript', category: 'Frontend' },
  { name: 'Vue.js', category: 'Frontend' },
  { name: 'HTML5/CSS3', category: 'Frontend' },
  { name: 'Three.js / WebGL', category: 'Frontend' },
  { name: 'Framer Motion', category: 'Frontend' },

  // Web3 & Blockchain
  { name: 'Web3', category: 'Web3', popular: true },
  { name: 'Smart Contract', category: 'Web3', popular: true },
  { name: 'Solidity', category: 'Web3', popular: true },
  { name: 'Arbitrum', category: 'Web3' },
  { name: 'Ethereum', category: 'Web3' },
  { name: 'Rust (Solana)', category: 'Web3' },
  { name: 'Ethers.js / Wagmi', category: 'Web3' },
  { name: 'DeFi Protocol', category: 'Web3' },
  { name: 'NFT Minting', category: 'Web3' },

  // Backend
  { name: 'Node.js', category: 'Backend', popular: true },
  { name: 'Python', category: 'Backend', popular: true },
  { name: 'Express.js', category: 'Backend' },
  { name: 'PostgreSQL', category: 'Backend' },
  { name: 'MongoDB', category: 'Backend' },
  { name: 'GraphQL', category: 'Backend' },
  { name: 'REST API', category: 'Backend' },
  { name: 'Docker', category: 'Backend' },

  // AI & Data
  { name: 'AI / Machine Learning', category: 'AI', popular: true },
  { name: 'Prompt Engineering', category: 'AI', popular: true },
  { name: 'OpenAI API', category: 'AI' },
  { name: 'Gemini API', category: 'AI' },
  { name: 'LangChain', category: 'AI' },
  { name: 'PyTorch / TensorFlow', category: 'AI' },

  // Marketing & Content
  { name: 'Content Writing', category: 'Marketing', popular: true },
  { name: 'Copywriting', category: 'Marketing', popular: true },
  { name: 'SEO Optimization', category: 'Marketing' },
  { name: 'Growth Marketing', category: 'Marketing' },
  { name: 'Community Management', category: 'Marketing' }
];

// job-service limit (ValidatePublish: deliverables 1..10).
const MAX_DELIVERABLES = 10;

const DELIVERABLE_CATALOG: DeliverableOption[] = [
  // Design
  { name: 'Figma Prototype hoàn chỉnh (Desktop & Mobile)', category: 'Design', popular: true },
  { name: 'Design System & Bộ UI Components tiêu chuẩn', category: 'Design', popular: true },
  { name: 'Bộ Asset xuất SVG/PNG độ phân giải cao', category: 'Design', popular: true },
  { name: 'Wireframes & User Flow Diagrams', category: 'Design' },
  { name: 'Brand Guidelines Kit & Typography Spec', category: 'Design' },
  
  // Frontend
  { name: 'Mã nguồn sạch Clean Code trên GitHub Repo', category: 'Frontend', popular: true },
  { name: 'Tối ưu Responsive hoàn chỉnh (Mobile, Tablet, Desktop)', category: 'Frontend', popular: true },
  { name: 'Tối ưu SEO & Performance Lighthouse 95+', category: 'Frontend' },
  { name: 'Tích hợp Web3 Wallet (MetaMask, Rainbow, Phantom)', category: 'Frontend' },
  
  // Backend & Smart Contract
  { name: 'Smart Contract Verified trên Etherscan/Arbiscan', category: 'Web3', popular: true },
  { name: 'Bản báo cáo Unit Tests & Security Audit', category: 'Web3' },
  { name: 'REST API / GraphQL Endpoint kèm Swagger Docs', category: 'Backend' },
  { name: 'Cơ sở dữ liệu Database Schema & Migration scripts', category: 'Backend' },

  // Docs
  { name: 'Tài liệu hướng dẫn bàn giao (Handoff Documentation)', category: 'Docs', popular: true },
  { name: 'Video hướng dẫn vận hành & cài đặt', category: 'Docs' }
];

/** "Nhập lại từ đầu" remounts the wizard on an empty form (or the saved job). */
export default function ClientPostJobView(props: ClientPostJobViewProps) {
  const [round, setRound] = useState(0);
  return <PostJobWizard key={round} {...props} onStartOver={() => setRound((r) => r + 1)} />;
}

// The wizard's steps, or in edit mode all three in one detail page (never animated out one by one).
function StepFrame({ edit, title, badge, backLabel, onBack, footer, children }: {
  edit: boolean; title: string; badge: string; backLabel: string; onBack?: () => void; footer: React.ReactNode; children: React.ReactNode;
}) {
  if (!edit) return <AnimatePresence mode="wait">{children}</AnimatePresence>;
  return (
    <DetailsLayout
      title={title}
      badges={<span className="px-3 py-1 rounded-full text-[10px] font-extrabold border uppercase tracking-wide bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20">{badge}</span>}
      onBack={onBack}
      backLabel={backLabel}
    >
      {children}
      {footer}
    </DetailsLayout>
  );
}

function PostJobWizard({ lang, initialJob, onContinueToMatching, onStartOver, layout = 'wizard', onSaved, onCancel }: ClientPostJobViewProps & { onStartOver: () => void }) {
  const isVN = lang === 'VN';
  const edit = layout === 'edit';
  const { create, update, publish, removeAttachment } = useJobMutations();
  // What the client typed survives a reload or a dropped connection (lib/jobDraft);
  // a job saved on the server after that local copy wins over it.
  const draftKey = jobDraftKey(useSession()?.accountId, initialJob?.id);
  const [{ init, restored }] = useState(() => {
    const blank = initialWizard(initialJob, new Date());
    const d = edit ? null : loadJobDraft(draftKey, blank);
    const fresh = d && !(initialJob && Date.parse(initialJob.updated_at) > d.savedAt) ? d : null;
    const saved = fresh?.wizard ?? blank;
    // loadJobDraft only checks that visibility is a string; anything but a known choice reads as public.
    return { init: VISIBILITIES.includes(saved.visibility) ? saved : { ...saved, visibility: 'public' as const }, restored: fresh };
  });
  const [showRestored, setShowRestored] = useState(!!restored);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(restored?.savedAt ?? null);

  // Wizard active step: 1 to 5
  const [activeStep, setActiveStep] = useState<number>(restored?.step ?? 1);

  // The job this wizard edits; created as a draft on the first save or file upload.
  const [jobId, setJobId] = useState<string | null>(initialJob?.id ?? restored?.jobId ?? null);
  const [jobStatus, setJobStatus] = useState<JobStatus | null>(initialJob?.status ?? (restored?.jobId ? 'draft' : null));
  const createOnce = useRef<Promise<Job> | null>(null);
  const uploadSeq = useRef(0);
  // Rows the client removed while their upload was still running (by row key).
  const removedKeys = useRef(new Set<string>());
  const [removing, setRemoving] = useState<string[]>([]);

  // Step 1: Thông tin cơ bản (Basic Info)
  const [jobTitle, setJobTitle] = useState(init.title);
  const [category, setCategory] = useState<JobCategory | ''>(init.category);
  const [projectType, setProjectType] = useState<ProjectType>(init.projectType);
  const [level, setLevel] = useState<JobLevel>(init.level);
  const [skills, setSkills] = useState<string[]>(init.skills);
  const [newSkill, setNewSkill] = useState('');
  
  // Skills Combobox specific state
  const [isSkillsOpen, setIsSkillsOpen] = useState(false);
  const [selectedSkillCategory, setSelectedSkillCategory] = useState<'All' | 'Design' | 'Frontend' | 'Web3' | 'Backend' | 'AI' | 'Marketing'>('All');
  const skillsComboboxRef = useRef<HTMLDivElement>(null);

  // Step 2: Yêu cầu chi tiết (Detailed Requirements)
  const [description, setDescription] = useState(init.description);

  // Deliverables Combobox specific state
  const [deliverables, setDeliverables] = useState<string[]>(init.deliverables);
  const [newDeliverable, setNewDeliverable] = useState('');
  const [isDeliverablesOpen, setIsDeliverablesOpen] = useState(false);
  const [selectedDeliverableCategory, setSelectedDeliverableCategory] = useState<'All' | 'Design' | 'Frontend' | 'Backend' | 'Web3' | 'Docs'>('All');
  const deliverablesComboboxRef = useRef<HTMLDivElement>(null);
  const deliverableInputRef = useRef<HTMLInputElement>(null);

  const [targetAudience, setTargetAudience] = useState(init.targetAudience);
  const [figmaUrl, setFigmaUrl] = useState(init.figmaUrl);
  const [figmaTouched, setFigmaTouched] = useState(false);

  // Who may read the details, and the NDA terms. The server freezes visibility, penalty and extra terms once the job is open.
  const [visibility, setVisibility] = useState<JobVisibility>(init.visibility);
  const [summary, setSummary] = useState(init.summary);
  const [ndaPenalty, setNdaPenalty] = useState(init.ndaPenalty);
  const [ndaExtraTerms, setNdaExtraTerms] = useState(init.ndaExtraTerms);
  const [ndaMode, setNdaMode] = useState<NdaMode>(init.ndaMode);
  const [ndaTemplate, setNdaTemplate] = useState(init.ndaTemplate);
  const [ndaArticles, setNdaArticles] = useState<NdaArticle[]>(init.ndaArticles);
  const [ndaFileId, setNdaFileId] = useState<string | null>(init.ndaFileId);
  // The PDF of a file-mode NDA while it uploads and is scanned; publishing waits for `clean`.
  const [ndaFile, setNdaFile] = useState<{ name: string; status: ScanStatus; reason?: string; error?: string; uploading?: boolean } | null>(null);
  const templatesQuery = useNdaTemplates(visibility === 'nda');
  const ndaTemplates = templatesQuery.data ?? [];
  const currentTemplate = ndaTemplates.find((x) => x.code === ndaTemplate);
  // A template chosen with no articles yet gets the template's own (once they load).
  if (ndaMode === 'template' && currentTemplate && ndaArticles.length === 0) setNdaArticles(currentTemplate.articles.map((a) => ({ ...a })));
  // The publish confirmation: the NDA preview with a tick box, publishing with the hash on screen (ADR-014 C2).
  const [ndaConfirm, setNdaConfirm] = useState<{ trigger: HTMLElement; jobId: string } | null>(null);
  // NDA errors show under their field once the client tried to move on, publish or preview.
  const [ndaTouched, setNdaTouched] = useState(false);
  // The open "Xem trước NDA" dialog (and the button to give focus back to); previewing = saving the draft first.
  const [ndaPreview, setNdaPreview] = useState<{ trigger: HTMLElement } | null>(null);
  const [previewing, setPreviewing] = useState(false);

  // File Upload Attachments state (a re-opened job brings its server-side files, incl. pending/rejected)
  const [attachments, setAttachments] = useState<UploadItem[]>([]);
  const { data: savedJob } = useJob(initialJob?.id ?? restored?.jobId ?? undefined);
  // Who an edit's job.updated reaches (ActiveApplicantIDs): live proposals the client has not rejected.
  // applicants_count also counts rejected ones; it stands in until the owner's list loads.
  const proposals = useJobProposals(edit ? initialJob?.id : undefined);
  const notified = proposals.data
    ? proposals.data.filter((p) => p.status === 'submitted' && p.client_status !== 'rejected').length
    : savedJob?.applicants_count ?? 0;
  const [seededFrom, setSeededFrom] = useState<typeof savedJob>();
  if (savedJob && !seededFrom) {
    setSeededFrom(savedJob);
    setAttachments((prev) => [...savedJob.attachments.map(toItem), ...prev]);
  }
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Step 3: Ngân sách & Thời gian (Budget & Timeline)
  const [pricingType, setPricingType] = useState<'range' | 'fixed'>(init.budgetType);
  const [budgetMin, setBudgetMin] = useState(init.budgetMin);
  const [budgetMax, setBudgetMax] = useState(init.budgetMax);
  const [fixedBudget, setFixedBudget] = useState(init.fixedBudget);
  const [effortDays, setEffortDays] = useState(init.effortDays);
  const [durationDays, setDurationDays] = useState(init.durationDays);
  const [deadlineDate, setDeadlineDate] = useState(init.deadline);
  // The default deadline follows the duration until the client picks a date.
  const [deadlineTouched, setDeadlineTouched] = useState(!!initialJob?.deadline || !!restored);

  // ADR-013: AI budget = VN day rate x work days. The work days and the budget are prefilled once
  // per suggestion, only into fields the client has not typed in, so whatever the client types
  // wins; a budget the AI filled follows the work days. No data (ai-service down,
  // rate-limited) = step 4 keeps its demo tiers.
  const budgetAI = useJobBudgetSuggestion(category, level, jobTitle, skills, effortDays, activeStep >= 3);
  const aiBudget = budgetAI.data;
  const [aiFilled, setAiFilled] = useState(''); // the budget fields as the AI last filled them
  const fillAIBudget = (s: JobBudgetSuggestion) => {
    if (pricingType === 'fixed') {
      setFixedBudget(String(s.p50));
      setAiFilled(String(s.p50));
    } else {
      setBudgetMin(String(s.p25));
      setBudgetMax(String(s.p75));
      setAiFilled(`${s.p25}|${s.p75}`);
    }
  };
  const prefillKey = aiBudget && activeStep === 3 ? [pricingType, aiBudget.p25, aiBudget.p50, aiBudget.p75].join(':') : '';
  const [prefilledKey, setPrefilledKey] = useState('');
  if (aiBudget && prefillKey && prefillKey !== prefilledKey) {
    setPrefilledKey(prefillKey);
    const current = pricingType === 'fixed' ? fixedBudget : `${budgetMin}|${budgetMax}`;
    if (current === (pricingType === 'fixed' ? '' : '|') || current === aiFilled) fillAIBudget(aiBudget);
  }
  const effortKey = aiBudget && activeStep === 3 ? String(aiBudget.effort_days.p50) : '';
  const [effortFilledKey, setEffortFilledKey] = useState('');
  if (effortKey && effortKey !== effortFilledKey) {
    setEffortFilledKey(effortKey);
    if (!effortDays) setEffortDays(effortKey);
  }
  const effort = daysOrUndefined(effortDays);

  // Step 4: AI Suggest giá (AI Price Suggester)
  const [aiPriceTier, setAiPriceTier] = useState<'economy' | 'recommended' | 'premium'>('recommended');
  // Local until Apply; null = the middle of the selected tier.
  const [sliderPrice, setSliderPrice] = useState<number | null>(null);
  const [appliedAISuggestion, setAppliedAISuggestion] = useState(false);

  // Step 5: Xem trước & Đăng
  const [agreedTerms, setAgreedTerms] = useState(false); // consent is never pre-ticked
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Notification Toast
  const [showToast, setShowToast] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [toastTone, setToastTone] = useState<'success' | 'error'>('success');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const wizard: WizardState = {
    title: jobTitle, category, projectType, level, skills, description, deliverables, targetAudience, figmaUrl,
    budgetType: pricingType, budgetMin, budgetMax, fixedBudget, effortDays, durationDays, deadline: deadlineDate,
    visibility, summary, ndaPenalty, ndaExtraTerms, ndaMode, ndaTemplate, ndaArticles, ndaFileId,
  };
  // Keep a local copy once the client changed anything (debounced; nothing is written for an untouched form).
  const draftJson = JSON.stringify([wizard, activeStep, jobId]);
  const [mountJson] = useState(draftJson);
  useEffect(() => {
    if (edit || draftJson === mountJson) return;
    const timer = setTimeout(() => {
      const [w, step, id] = JSON.parse(draftJson);
      const at = Date.now();
      if (saveJobDraft(draftKey, { v: 1, savedAt: at, step, jobId: id, wizard: w })) setDraftSavedAt(at);
    }, 400);
    return () => clearTimeout(timer);
  }, [edit, draftKey, draftJson, mountJson]);
  const startOver = () => {
    clearJobDraft(draftKey);
    onStartOver();
  };
  const savedTime = (at: number) => new Date(at).toLocaleTimeString(isVN ? 'vi-VN' : 'en-GB', { hour: '2-digit', minute: '2-digit' });

  // Shown under the field once it has been left; step-2 rules don't depend on the date.
  const figmaError = figmaTouched ? validateStep(2, wizard, EPOCH, lang).figmaUrl : undefined;
  const ndaErrors: Record<string, string> = ndaTouched && visibility === 'nda' ? validateStep(1, wizard, EPOCH, lang) : {};
  // Past publishing the server rejects a new visibility, penalty or extra terms (the summary may still change).
  const ndaLocked = jobStatus !== null && jobStatus !== 'draft';
  const cleanFiles = attachments.filter((a) => a.status === 'clean');

  // Close comboboxes when clicked outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (skillsComboboxRef.current && !skillsComboboxRef.current.contains(event.target as Node)) {
        setIsSkillsOpen(false);
      }
      if (deliverablesComboboxRef.current && !deliverablesComboboxRef.current.contains(event.target as Node)) {
        setIsDeliverablesOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const triggerToast = (msg: string, tone: 'success' | 'error' = 'success') => {
    setToastMsg(msg);
    setToastTone(tone);
    setShowToast(true);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setShowToast(false), tone === 'error' ? 4500 : 2500);
  };

  const t = {
    VN: {
      title: "Đăng Job mới",
      subtitle: "Đăng dự án trong 5 bước, kèm ngân sách gợi ý từ AI và AI Matching tìm freelancer phù hợp.",
      step1: "1. Cơ bản",
      step2: "2. Yêu cầu",
      step3: "3. Ngân sách",
      step4: "4. AI Giá",
      step5: "5. Xem lại",
      
      btnBack: "Quay lại",
      btnContinue: "Tiếp tục",
      btnSaveDraft: "Lưu nháp",
      editTitle: "Sửa job",
      editBack: "Quản lý job",
      saveChanges: "Lưu thay đổi",
      cancelEdit: "Huỷ",
      noChanges: "Không có thay đổi",
      editSaved: "Đã lưu thay đổi",
      newNdaVersion: "Tạo phiên bản NDA mới",
      btnPublish: "🚀 Xác nhận & Đăng Job ngay",
      draftSuccess: "Đã lưu bản nháp công việc thành công!",
      appliedAISuccess: "Đã cập nhật ngân sách theo mức giá đã chọn!",
      termsRequired: "Vui lòng xác nhận điều khoản trước khi đăng job.",
      statusLabel: "Trạng thái:",
      statusNew: "Chưa lưu",
      draftSavedAt: "Đã lưu nháp trên máy lúc",
      draftRestored: "Đã khôi phục nội dung bạn nhập dở, lưu lúc",
      draftStartOver: "Nhập lại từ đầu",
      draftDismiss: "Ẩn thông báo",
      statusDraft: "Bản nháp",
      statusOpen: "Đang tuyển",
      statusClosed: "Đã đóng",
      
      step1Title: "Thông tin cơ bản của Job",
      step1Desc: "Xác định rõ vai trò, lĩnh vực và các kỹ năng cốt lõi cần tuyển dụng.",
      jobTitleLabel: "Tiêu đề công việc",
      jobTitlePlaceholder: "VD: Thiết kế landing page cho ứng dụng AI",
      categoryLabel: "Danh mục dự án",
      categoryPlaceholder: "Chọn danh mục dự án",
      projectTypeLabel: "Hình thức hợp tác",
      typeOnce: "Dự án một lần",
      typeLong: "Dài hạn (Retainer / Ongoing)",
      levelLabel: "Cấp độ kinh nghiệm",
      skillsLabel: "Kỹ năng chuyên môn chính (Skills)",
      skillsComboboxPlaceholder: "Tìm hoặc nhập kỹ năng mới...",
      selectedSkillsCount: "Đã chọn",
      skillsCatalogAll: "Tất cả",
      visibilityLabel: "Hiển thị",
      visPublic: "Công khai",
      visPublicDesc: "Ai cũng đọc được mô tả và tệp đính kèm.",
      visAnonymous: "Ẩn danh",
      visAnonymousDesc: "Tin đăng không hiện tên bạn.",
      visNda: "Bảo mật (NDA)",
      visNdaDesc: "Chỉ phần tóm tắt là công khai. Freelancer phải ký NDA mới đọc được chi tiết.",
      anonymousNote: "Khi ký hợp đồng, hai bên sẽ thấy tên và địa chỉ của nhau.",
      ndaLockedNote: "Không đổi được sau khi đăng",
      summaryLabel: "Tóm tắt công khai",
      summaryHint: "Người chưa ký NDA chỉ thấy đoạn này. Đừng ghi thông tin mật vào đây.",
      helpAbout: (field: string) => `Giải thích: ${field}`,
      summaryHelp: "Viết 1–2 câu cho biết đây là loại việc gì, ví dụ: \"Thiết kế lại app đặt món cho một chuỗi nhà hàng\". Freelancer chưa ký NDA chỉ thấy đoạn này, nên đừng ghi tên khách hàng, số liệu hay chi tiết mật. Bắt buộc, tối đa 300 ký tự.",
      ndaModeHelp: "Mẫu theo ngành: chọn một mẫu soạn sẵn rồi sửa từng điều, mức phạt nhập ở ô bên dưới. Tải lên PDF: dùng NDA riêng của bạn, mức phạt lấy theo file; file được quét an toàn trước khi đăng.",
      ndaTemplateHelp: "Chọn mẫu gần nhất với loại job (Chung, Phần mềm, Game, UI/UX); mỗi mẫu có điều khoản riêng cho ngành đó. Điều phạt vi phạm và điều ghi nhận trên Prova bị khoá. Các mẫu là bản DEMO, cần luật sư xem trước khi dùng thật.",
      summaryPlaceholder: "VD: Ứng dụng ví cho thị trường Việt Nam, cần thiết kế giao diện",
      ndaPenaltyLabel: "Mức phạt vi phạm",
      ndaPenaltyHint: "Số tiền freelancer phải trả nếu vi phạm NDA. Mẫu NDA in đúng con số này.",
      ndaExtraLabel: "Phạm vi bảo mật bổ sung",
      ndaExtraPlaceholder: "Tuỳ chọn: thông tin nào cũng được coi là mật, thời hạn bảo mật…",
      ndaExtraHint: "Phạm vi này hiện công khai cùng văn bản NDA — đừng ghi chính thông tin mật vào đây.",
      ndaPreviewBtn: "Xem trước NDA",
      ndaModeLabel: "Kiểu NDA",
      ndaModeTemplate: "Mẫu theo ngành",
      ndaModeTemplateDesc: "Chọn mẫu, sửa từng điều. Điều về mức phạt được khoá.",
      ndaModeFile: "Tải lên PDF của bạn",
      ndaModeFileDesc: "NDA riêng của bạn. File được quét an toàn trước khi đăng.",
      ndaTemplateLabel: "Mẫu NDA",
      ndaArticlesLabel: "Điều khoản NDA",
      ndaFileLabel: "File NDA (PDF)",
      ndaFilePick: "Chọn file PDF",
      ndaFileReplace: "Chọn file khác",
      ndaFileRemove: "Xoá file",
      ndaFileOnlyPdf: "Chỉ nhận file .pdf",
      ndaScan: { pending: "Đang quét an toàn...", clean: "Đã quét: an toàn", rejected: "Bị từ chối" } as Record<ScanStatus, string>,
      ndaFileScanningToast: "File NDA vẫn đang được quét, hãy đợi rồi đăng lại.",
      ndaVersionNote: "NDA đã đăng không sửa được ở đây: tạo phiên bản mới trong Quản lý job.",
      ndaDemoNote: "Các mẫu là BẢN DEMO, chưa được luật sư xem.",

      step2Title: "Yêu cầu chi tiết & Bàn giao",
      step2Desc: "Mô tả cụ thể mục tiêu, phạm vi và các tiêu chuẩn đầu ra của dự án.",
      descLabel: "Mô tả chi tiết công việc",
      descPlaceholder: "Nêu chi tiết bối cảnh dự án, các luồng chức năng, đối tượng mục tiêu...",
            aiDraftDone: "AI đã viết lại mô tả, hãy kiểm tra trước khi đăng.",
      deliverablesLabel: "Danh sách sản phẩm bàn giao (Deliverables)",
      deliverablesComboboxPlaceholder: "Tìm hoặc nhập sản phẩm bàn giao...",
      deliverablesCount: "Đã thêm",
      deliverablesCustom: "Thêm mục khác (tự nhập)",
      deliverablesHint: "Không có trong danh sách? Gõ tên sản phẩm bàn giao rồi nhấn Enter. Tối đa 10 mục, mỗi mục 200 ký tự.",
      deliverablesMax: "Tối đa 10 sản phẩm bàn giao.",
      targetAudienceLabel: "Đối tượng người dùng mục tiêu",
      targetAudiencePlaceholder: "VD: Người dùng Web3, doanh nghiệp B2B SaaS",
      attachmentsLabel: "Ảnh minh hoạ hoặc tài liệu (không bắt buộc)",
      dropzoneText: "Kéo thả tài liệu đặc tả, brief hoặc file thiết kế vào đây (PDF, PNG, JPG, WEBP, DOCX, ZIP)",
      dropzoneSub: "hoặc nhấp để chọn tệp từ máy tính (Tối đa 50MB)",
      fileRefused: "Không nhận tệp (chỉ PDF, PNG, JPG, WEBP, DOCX, ZIP, tối đa 50MB):",
      scanUploading: "Đang tải lên",
      scanScanning: "Đang quét",
      scanClean: "An toàn",
      scanRejected: "Bị từ chối",
      moderationPending: "Đang kiểm duyệt",
      scanStuck: "Chưa quét xong",
      uploadFailed: "Tải lên thất bại",
      scanBusyToast: "Đang quét tệp, vui lòng đợi.",
      invalidState: "Job đã đóng hoặc đổi trạng thái, hãy tải lại.",
      invalidField: "Giá trị chưa hợp lệ, vui lòng kiểm tra lại.",
      stuckHint: "Xoá tệp này để đăng job, rồi tải lại nếu cần.",
      removeFile: "Xoá tệp",
      pendingFilesToast: "Còn tệp chưa quét xong. Xoá các tệp được đánh dấu rồi đăng lại.",
      figmaLabel: "Link thiết kế (Figma)",
      figmaHint: "Chỉ nhận link figma.com: file, design, proto, board hoặc slides.",
      
      step3Title: "Thiết lập Ngân sách & Thời hạn",
      step3Desc: "Cấu hình ngân sách minh bạch với Smart Contract Escrow bảo chứng an toàn 100%.",
      pricingTypeLabel: "Hình thức báo giá",
      rangePricing: "Khoảng giá (Min - Max)",
      fixedPricing: "Giá cố định (Fixed)",
      currencyLabel: "Đơn vị thanh toán",
      budgetMinLabel: "Tối thiểu (Min)",
      budgetMaxLabel: "Tối đa (Max)",
      fixedBudgetLabel: "Ngân sách cố định",
      escrowOnAccept: "Ký quỹ khi bạn chấp nhận ứng viên",
      escrowOnAcceptValue: "Theo giá bạn chấp nhận",
      durationLabel: "Thời gian hoàn thành",
      days: "ngày",
      deadlineLabel: "Hạn chót bàn giao",
      escrowGuarantee: "Bảo chứng Escrow thông minh",
      escrowDesc: "Ngân sách được khóa trong Smart Contract và chỉ giải ngân khi bạn nghiệm thu đạt yêu cầu.",
      
      step4Title: "AI Suggest giá cho Job (Client)",
      step4Desc: "Ba mức giá tham khảo tính từ ngân sách bạn nhập ở Bước 3, chưa dùng dữ liệu thị trường.",
      demoBadge: "Ước lượng tham khảo — demo",
      yourBudget: "Ngân sách của bạn",
      tierEconomy: "Phổ thông",
      tierRecommended: "Khuyên dùng (Optimal)",
      tierPremium: "Chuyên gia cao cấp",
      tierEconomyDesc: "Phù hợp freelancer mới hoặc phạm vi công việc gọn.",
      tierRecommendedDesc: "Giữ nguyên khoảng ngân sách bạn đã nhập.",
      tierPremiumDesc: "Dành cho freelancer nhiều kinh nghiệm hoặc agency.",
      tierEconomyRule: "• 80% – 100% ngân sách tối thiểu",
      tierRecommendedRule: "• Đúng khoảng ngân sách của bạn",
      tierPremiumRule: "• 100% – 130% ngân sách tối đa",
      selectedTier: "Mức giá đã chọn",
      sliderLow: "Tiết kiệm",
      sliderMid: "Khuyên dùng",
      sliderHigh: "Cao cấp",
      btnApplyAI: "Áp dụng mức giá đã chọn vào ngân sách",
      appliedLabel: "Đã áp dụng",
      aiFactorsTitle: "Về ước lượng này",
      estimateNote: "Các mức giá được làm tròn đến 10.000 ₫. Đây là bản demo: chưa dựa trên dữ liệu thị trường hay mô hình AI, chỉ để bạn cân nhắc trước khi đăng.",
      aiBudgetTitle: "AI đề xuất",
      aiBudgetMid: "mức giữa",
      aiBudgetReuse: "Dùng lại giá AI",
      aiBudgetLoading: "AI đang tính ngân sách tham khảo…",
      aiBudgetError: "Chưa lấy được gợi ý giá từ AI, bạn cứ nhập ngân sách như bình thường.",
      aiBasis: (days: number, lo: string, hi: string, cat: string, lvl: string) => `${days} ngày công × ${lo} – ${hi} ₫/ngày (${cat}, ${lvl}), đơn giá quy từ lương trung vị TopCV 2025–2026.`,
      aiEffortBasis: (n: string, lo: number, hi: number) => `Khối lượng gợi ý từ ${n} hợp đồng freelance tương tự, thường ${lo} – ${hi} ngày công. Bạn sửa tuỳ ý.`,
      aiBorrowedRate: "Nguồn chưa có số riêng cho nhóm này nên dùng đơn giá của nhóm gần nhất.",
      effortLabel: "Khối lượng ước tính (ngày công)",
      effortHint: "1 ngày công = 8 giờ làm việc. Ngân sách AI tính theo số này.",
      effortTime: (n: number) => `Làm toàn thời gian thì cần khoảng ${n} ngày làm việc.`,
      effortTooShort: (n: number) => `Thời hạn ngắn hơn khối lượng ${n} ngày công: freelancer sẽ phải làm quá 8 giờ mỗi ngày.`,
      deadlinePast: "Hạn chót phải sau hôm nay.",
      deadlineTooFar: "Hạn chót phải trong vòng 365 ngày tới.",
      deadlineShort: (n: number) => `Hạn chót ngắn hơn ${n} ngày công: freelancer khó kịp bàn giao.`,
      aiAssistTitle: "Trợ lý AI",
      aiAssistDesc: "Gợi ý sản phẩm bàn giao, kỹ năng, đối tượng, ngày công và thời hạn từ những gì bạn đã nhập. Chọn mục nào mới điền mục đó.",
      aiAssistNeeds: "Nhập tiêu đề và mô tả (ít nhất 30 ký tự) để Trợ lý AI có thông tin gợi ý.",
      aiAssistBtn: "Trợ lý AI",
      aiAssistRunning: "AI đang gợi ý…",
      aiAssistConfirm: "Dùng Trợ lý AI?",
      aiAssistFailed: (n: number) => `AI chưa trả được kết quả. Đã hoàn ${n} Credit.`,
      aiAssistNote: "AI chỉ gợi ý: bạn xem, sửa và chọn từng mục trước khi điền vào form.",
      aiAssistBadOutput: "AI trả về kết quả không đọc được. Hãy thử lại.",
      aiApplied: "Đã điền các mục bạn chọn. Hãy kiểm tra lại trước khi đăng.",
      aiNdaYes: "Có, cần NDA",
      aiImportBtn: "Tạo job từ tài liệu",
      aiImportTitle: "Đã có file mô tả công việc?",
      aiImportDesc: "Tải lên Word, Excel hoặc PDF, AI điền sẵn job để bạn kiểm tra rồi đăng.",
      aiLowConfidence: "Ít dữ liệu, chỉ nên xem để tham khảo.",
      aiBadge: "Gợi ý AI · đơn giá ngày công Việt Nam",
      step4DescAI: "Ba mức giá tính từ đơn giá ngày công tại Việt Nam nhân với khối lượng ở bước 3. Kéo thanh trượt để chỉnh theo ý bạn.",
      tierRecommendedDescAI: "Đơn giá giữa của thị trường cho khối lượng này.",
      // [fixed budget, range]
      tierEconomyRuleAI: ["• Đơn giá thấp × số ngày công", "• Nửa dưới khoảng đơn giá (thấp – giữa)"],
      tierRecommendedRuleAI: ["• Đơn giá giữa × số ngày công", "• Cả khoảng đơn giá (thấp – cao)"],
      tierPremiumRuleAI: ["• Đơn giá cao × số ngày công", "• Nửa trên khoảng đơn giá (giữa – cao)"],
      estimateNoteAI: "Đơn giá ngày công quy từ lương tháng trung vị (thấp – cao) trong Báo cáo thị trường tuyển dụng 2025–2026 của TopCV: lương ÷ 22 ngày × 1,215 (21,5% bảo hiểm người thuê phải đóng). Khối lượng gợi ý lấy từ số giờ thật của các hợp đồng freelance tương tự. Làm tròn đến 100.000 ₫. Mức cuối cùng do bạn quyết định.",
      
      step5Title: "Xem trước & Xác nhận Đăng Job",
      step5Desc: "Kiểm tra lại toàn bộ thông tin dự án trước khi phát hành lên sàn đấu thầu.",
      termsLabel: "Tôi cam kết thông tin job là chính xác và không vi phạm pháp luật hay quyền của bên thứ ba.",
      readyToMatch: "AI Matching Engine sẽ tìm kiếm freelancer phù hợp ngay sau khi đăng."
    },
    EN: {
      title: "Post a New Job",
      subtitle: "Post a project in 5 steps, with an AI budget suggestion and AI matching to find freelancers.",
      step1: "1. Basic Info",
      step2: "2. Requirements",
      step3: "3. Budget",
      step4: "4. AI Pricing",
      step5: "5. Review",
      
      btnBack: "Back",
      btnContinue: "Continue",
      btnSaveDraft: "Save Draft",
      editTitle: "Edit job",
      editBack: "Manage jobs",
      saveChanges: "Save changes",
      cancelEdit: "Cancel",
      noChanges: "No changes",
      editSaved: "Changes saved",
      newNdaVersion: "Create a new NDA version",
      btnPublish: "🚀 Confirm & Publish Job",
      draftSuccess: "Job draft saved successfully!",
      appliedAISuccess: "Budget updated to the selected price!",
      termsRequired: "Please agree to the terms before publishing.",
      statusLabel: "Status:",
      statusNew: "Not saved",
      draftSavedAt: "Draft saved on this device at",
      draftRestored: "Restored what you were typing, saved at",
      draftStartOver: "Start over",
      draftDismiss: "Hide notice",
      statusDraft: "Draft",
      statusOpen: "Open",
      statusClosed: "Closed",
      
      step1Title: "Basic Job Information",
      step1Desc: "Specify the job role, category, and core competencies required.",
      jobTitleLabel: "Job Title",
      jobTitlePlaceholder: "e.g. Design landing page for AI application",
      categoryLabel: "Category",
      categoryPlaceholder: "Choose a category",
      projectTypeLabel: "Engagement Model",
      typeOnce: "One-time Project",
      typeLong: "Ongoing / Retainer Collaboration",
      levelLabel: "Experience Level",
      skillsLabel: "Key Required Skills",
      skillsComboboxPlaceholder: "Search or type new skill...",
      selectedSkillsCount: "Selected",
      skillsCatalogAll: "All",
      visibilityLabel: "Visibility",
      visPublic: "Public",
      visPublicDesc: "Anyone can read the description and files.",
      visAnonymous: "Anonymous",
      visAnonymousDesc: "The listing does not show your name.",
      visNda: "Confidential (NDA)",
      visNdaDesc: "Only the summary is public. Freelancers must sign an NDA to read the details.",
      anonymousNote: "When the contract is signed, both sides will see each other's name and address.",
      ndaLockedNote: "Cannot be changed after publishing",
      summaryLabel: "Public summary",
      summaryHint: "Anyone who has not signed the NDA sees only this. Keep confidential details out of it.",
      helpAbout: (field: string) => `About: ${field}`,
      summaryHelp: "One or two sentences on what kind of work this is, e.g. \"Redesign the ordering app of a restaurant chain\". Freelancers who have not signed the NDA see only this, so leave out client names, figures and confidential details. Required, at most 300 characters.",
      ndaModeHelp: "Industry template: start from a ready-made template and edit each article; the penalty goes in the field below. Upload a PDF: use your own NDA, with the penalty as written in it; the file is safety-scanned before publishing.",
      ndaTemplateHelp: "Pick the template closest to the job (General, Software, Game, UI/UX); each has articles for that field. The penalty article and the Prova record article are locked. The templates are DEMOS and need a lawyer's review before real use.",
      summaryPlaceholder: "e.g. A wallet app for the Vietnamese market, needs interface design",
      ndaPenaltyLabel: "Breach penalty",
      ndaPenaltyHint: "What the freelancer pays for breaching the NDA. The NDA template prints this exact amount.",
      ndaExtraLabel: "Extra confidentiality terms",
      ndaExtraPlaceholder: "Optional: what else counts as confidential, how long the duty lasts…",
      ndaExtraHint: "These terms are shown publicly with the NDA text — do not put the secret itself here.",
      ndaPreviewBtn: "Preview NDA",
      ndaModeLabel: "NDA type",
      ndaModeTemplate: "Industry template",
      ndaModeTemplateDesc: "Pick a template and edit each article. The penalty article is locked.",
      ndaModeFile: "Upload your own PDF",
      ndaModeFileDesc: "Your own NDA. The file is safety-scanned before publishing.",
      ndaTemplateLabel: "NDA template",
      ndaArticlesLabel: "NDA articles",
      ndaFileLabel: "NDA file (PDF)",
      ndaFilePick: "Choose a PDF",
      ndaFileReplace: "Choose another file",
      ndaFileRemove: "Remove file",
      ndaFileOnlyPdf: "Only .pdf files",
      ndaScan: { pending: "Scanning...", clean: "Scanned: safe", rejected: "Rejected" } as Record<ScanStatus, string>,
      ndaFileScanningToast: "The NDA file is still being scanned; wait, then publish again.",
      ndaVersionNote: "A published NDA is not edited here: create a new version in Manage jobs.",
      ndaDemoNote: "The templates are DEMOS, not reviewed by a lawyer.",

      step2Title: "Detailed Requirements & Deliverables",
      step2Desc: "Describe project scope, specifications, and exact expected deliverables.",
      descLabel: "Detailed Description",
      descPlaceholder: "Detail the project background, user flows, objectives...",
            aiDraftDone: "AI rewrote the description; check it before posting.",
      deliverablesLabel: "Expected Deliverables",
      deliverablesComboboxPlaceholder: "Search or add expected deliverable...",
      deliverablesCount: "Items",
      deliverablesCustom: "Add another deliverable (type your own)",
      deliverablesHint: "Not in the list? Type your own deliverable and press Enter. Up to 10 items, 200 characters each.",
      deliverablesMax: "Up to 10 deliverables.",
      targetAudienceLabel: "Target Audience",
      targetAudiencePlaceholder: "e.g. Web3 users, B2B SaaS teams",
      attachmentsLabel: "Illustrations or documents (optional)",
      dropzoneText: "Drag & drop project specs, briefs, or design files here (PDF, PNG, JPG, WEBP, DOCX, ZIP)",
      dropzoneSub: "or click to browse from computer (Max 50MB)",
      fileRefused: "Not accepted (PDF, PNG, JPG, WEBP, DOCX, ZIP only, max 50MB):",
      scanUploading: "Uploading",
      scanScanning: "Scanning",
      scanClean: "Safe",
      scanRejected: "Rejected",
      moderationPending: "Under review",
      scanStuck: "Scan not finished",
      uploadFailed: "Upload failed",
      scanBusyToast: "Files are still being scanned, please wait.",
      invalidState: "This job was closed or changed state. Reload and try again.",
      invalidField: "This value is not valid, please check it.",
      stuckHint: "Remove this file to publish, then upload it again if needed.",
      removeFile: "Remove file",
      pendingFilesToast: "Some files haven't finished scanning. Remove the marked files, then publish again.",
      figmaLabel: "Design link (Figma)",
      figmaHint: "figma.com links only: file, design, proto, board or slides.",
      
      step3Title: "Budget & Timeline Setup",
      step3Desc: "Transparent pricing secured with 100% smart contract escrow protection.",
      pricingTypeLabel: "Pricing Model",
      rangePricing: "Price Range (Min - Max)",
      fixedPricing: "Fixed Price",
      currencyLabel: "Settlement Currency",
      budgetMinLabel: "Minimum",
      budgetMaxLabel: "Maximum",
      fixedBudgetLabel: "Fixed budget",
      escrowOnAccept: "Escrow is funded when you accept a freelancer",
      escrowOnAcceptValue: "The price you accept",
      durationLabel: "Expected Duration",
      days: "days",
      deadlineLabel: "Final Deadline",
      escrowGuarantee: "Smart Escrow Security",
      escrowDesc: "Funds are locked safely in smart escrow and released only after you approve the delivery.",
      
      step4Title: "AI Job Pricing Suggester (Client)",
      step4Desc: "Three reference price bands derived from the budget you entered in step 3. No market data is used yet.",
      demoBadge: "Reference estimate — demo",
      yourBudget: "Your budget",
      tierEconomy: "Economy",
      tierRecommended: "Recommended (Top Talent)",
      tierPremium: "Premium Specialist",
      tierEconomyDesc: "Suits newer freelancers or a tightly scoped job.",
      tierRecommendedDesc: "Keeps the budget range you entered.",
      tierPremiumDesc: "For experienced freelancers or agencies.",
      tierEconomyRule: "• 80% – 100% of your minimum",
      tierRecommendedRule: "• Exactly your budget range",
      tierPremiumRule: "• 100% – 130% of your maximum",
      selectedTier: "Selected price",
      sliderLow: "Economy",
      sliderMid: "Recommended",
      sliderHigh: "Premium",
      btnApplyAI: "Apply selected price to budget",
      appliedLabel: "Applied",
      aiFactorsTitle: "About this estimate",
      estimateNote: "Prices are rounded to 10,000 VND. This is a demo: it is not based on market data or an AI model, it is only a reference before you publish.",
      aiBudgetTitle: "AI suggests",
      aiBudgetMid: "midpoint",
      aiBudgetReuse: "Use AI price again",
      aiBudgetLoading: "AI is estimating a reference budget…",
      aiBudgetError: "Could not get an AI price suggestion, enter your budget as usual.",
      aiBasis: (days: number, lo: string, hi: string, cat: string, lvl: string) => `${days} work days × ${lo} – ${hi} VND/day (${cat}, ${lvl}), day rates from TopCV 2025–2026 median salaries.`,
      aiEffortBasis: (n: string, lo: number, hi: number) => `Work days suggested from ${n} similar freelance contracts, usually ${lo} – ${hi} days. Edit as you like.`,
      aiBorrowedRate: "The source has no figure for this group, so the nearest group's rate is used.",
      effortLabel: "Estimated effort (work days)",
      effortHint: "1 work day = 8 working hours. The AI budget is computed from this.",
      effortTime: (n: number) => `Full-time, this takes about ${n} working days.`,
      effortTooShort: (n: number) => `The duration is shorter than the ${n} work days: the freelancer would have to work over 8 hours a day.`,
      deadlinePast: "The deadline must be after today.",
      deadlineTooFar: "The deadline must be within the next 365 days.",
      deadlineShort: (n: number) => `The deadline is closer than the ${n} work days: the freelancer will struggle to deliver in time.`,
      aiAssistTitle: "AI Assistant",
      aiAssistDesc: "AI reads what you have entered and suggests deliverables, audience, work days, duration and skills. Only what you pick goes into the form.",
      aiAssistNeeds: "Enter a title and a description (at least 30 characters, Step 2) so the AI Assistant has something to work from.",
      aiAssistBtn: "AI Assistant",
      aiAssistRunning: "AI is suggesting…",
      aiAssistConfirm: "Use the AI Assistant?",
      aiAssistFailed: (n: number) => `The AI did not return a result. ${n} Credits refunded.`,
      aiAssistNote: "AI only suggests: you review, edit and pick each item before it goes into the form.",
      aiAssistBadOutput: "The AI returned something unreadable. Please try again.",
      aiApplied: "The items you picked are filled in. Check them before publishing.",
      aiNdaYes: "Yes, NDA needed",
      aiImportBtn: "Create from a document",
      aiImportTitle: "Already have a job brief?",
      aiImportDesc: "Upload Word, Excel or PDF; AI fills in the job for you to check and publish.",
      aiLowConfidence: "Little data: treat it as a rough reference.",
      aiBadge: "AI suggestion · Vietnamese day rates",
      step4DescAI: "Three price levels from Vietnamese day rates times the effort in step 3. Drag the slider to adjust.",
      tierRecommendedDescAI: "The market's middle day rate for this effort.",
      tierEconomyRuleAI: ["• Low day rate × work days", "• Lower half of the day-rate band (low – mid)"],
      tierRecommendedRuleAI: ["• Middle day rate × work days", "• The whole day-rate band (low – high)"],
      tierPremiumRuleAI: ["• High day rate × work days", "• Upper half of the day-rate band (mid – high)"],
      estimateNoteAI: "Day rates come from the low – high median monthly salaries in TopCV's 2025–2026 Recruitment Market Report: salary ÷ 22 days × 1.215 (the 21.5% insurance an employer pays). Suggested effort comes from real hours of similar freelance contracts. Rounded to 100,000 VND. The final amount is your call.",
      
      step5Title: "Preview & Confirm Publication",
      step5Desc: "Review all project specifications before broadcasting to the decentralized talent pool.",
      termsLabel: "I confirm the job details are accurate and do not infringe the law or anyone else's rights.",
      readyToMatch: "AI Matching Engine is primed to identify top matching candidates immediately."
    }
  }[lang];

  // ADR-059: Smart Assist / Job Import review. Nothing reaches the form until "Apply" (D9, D12).
  const [aiReview, setAiReview] = useState<{ mode: 'assist' | 'import'; output: JobAiOutput } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  // A file picked from the bar goes straight to the import panel (reading it is free).
  const [importFile, setImportFile] = useState<File | undefined>();
  const importInput = useRef<HTMLInputElement>(null);
  const assistBtn = useRef<HTMLButtonElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const aiPlans = usePlans();
  const billingMe = useBillingMe();
  const assistCost = aiPlans.data?.ai_actions.find((a) => a.code === 'job_smart_assist')?.short_cost;
  const importCost = aiPlans.data?.ai_actions.find((a) => a.code === 'job_import')?.short_cost;
  const assistReady = charCount(jobTitle) > 0 && charCount(description) >= 30;
  const askAi = () => {
    const b = assistBtn.current;
    if (!b || b.disabled) {
      triggerToast(t.aiAssistNeeds, 'error');
      return;
    }
    b.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    b.click();
  };
  const showReview = (mode: 'assist' | 'import', raw: string) => {
    const output = parseJobAiOutput(raw);
    if (!output) {
      triggerToast(t.aiAssistBadOutput, 'error');
      return;
    }
    setAiReview({ mode, output });
    requestAnimationFrame(() => reviewRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }));
  };
  // A wizard default is not the user's own value: only a changed one needs "Replace".
  const assistFilled: Partial<Record<RowKey, boolean>> = {
    title: !!jobTitle.trim(),
    category: !!category,
    project_type: !!initialJob || projectType !== 'one_time',
    level: !!initialJob || level !== 'intermediate',
    description: !!description.trim(),
    target_audience: !!targetAudience.trim(),
    effort_days: !!effortDays.trim(),
    duration_days: !!initialJob || durationDays !== DEFAULT_DAYS,
    budget: !!(budgetMin || budgetMax || fixedBudget),
    nda: visibility === 'nda',
  };
  const days = (n: unknown) => (isVN ? `${n} ngày` : `${n} days`);
  const aiCurrent = (): Partial<Record<RowKey, string>> => ({
    title: jobTitle, category: optionLabel(CATEGORY_OPTIONS, category), level: optionLabel(LEVEL_OPTIONS, level),
    project_type: projectType === 'one_time' ? t.typeOnce : t.typeLong,
    description: description.length > 80 ? `${description.slice(0, 80)}…` : description,
    target_audience: targetAudience, effort_days: effortDays && days(effortDays), duration_days: days(durationDays),
    budget: pricingType === 'fixed' ? fixedBudget && `${groupVND(Number(fixedBudget))} VND`
      : [budgetMin, budgetMax].filter(Boolean).map((v) => groupVND(Number(v))).join(' – '),
  });
  const aiFormat = (key: RowKey, v: unknown): string => {
    if (key === 'category') return optionLabel(CATEGORY_OPTIONS, String(v));
    if (key === 'level') return optionLabel(LEVEL_OPTIONS, String(v));
    if (key === 'project_type') return v === 'one_time' ? t.typeOnce : t.typeLong;
    if (key === 'effort_days' || key === 'duration_days') return days(v);
    if (key === 'nda') return t.aiNdaYes;
    if (key === 'budget') {
      const [lo, hi] = v as [number | null, number | null];
      return [lo, hi].map((x) => (x == null ? '?' : groupVND(x))).join(' – ') + ' VND';
    }
    return Array.isArray(v) ? v.join(', ') : String(v ?? '');
  };
  const applyAi = (patch: WizardPatch) => {
    if (patch.title !== undefined) setJobTitle(patch.title);
    if (patch.category) setCategory(patch.category);
    if (patch.projectType) setProjectType(patch.projectType);
    if (patch.level) setLevel(patch.level);
    if (patch.skills) setSkills(patch.skills);
    if (patch.description !== undefined) setDescription(patch.description);
    if (patch.deliverables) setDeliverables(patch.deliverables);
    if (patch.targetAudience !== undefined) setTargetAudience(patch.targetAudience);
    if (patch.effortDays) setEffortDays(patch.effortDays);
    if (patch.durationDays) setDurationDays(patch.durationDays);
    if (patch.deadline) setDeadlineDate(patch.deadline);
    if (patch.budgetType) setPricingType(patch.budgetType);
    if (patch.budgetMin) setBudgetMin(patch.budgetMin);
    if (patch.budgetMax) setBudgetMax(patch.budgetMax);
    if (patch.visibility) setVisibility(patch.visibility);
    // Import: go where the user still has something to confirm or add (nothing is saved here).
    if (aiReview?.mode === 'import' && !edit) setActiveStep(firstStepToReview(aiReview.output));
    setAiReview(null);
    triggerToast(t.aiApplied);
  };
  const aiLabels = {
    title: t.jobTitleLabel, category: t.categoryLabel, project_type: t.projectTypeLabel, level: t.levelLabel,
    skills: t.skillsLabel, description: t.descLabel, deliverables: t.deliverablesLabel, target_audience: t.targetAudienceLabel,
    effort_days: t.effortLabel, duration_days: t.durationLabel, deadline: t.deadlineLabel, budget: isVN ? 'Ngân sách' : 'Budget',
    budget_min_vnd: t.budgetMinLabel, budget_max_vnd: t.budgetMaxLabel, nda: t.visibilityLabel, nda_required: t.visibilityLabel,
  };

  // ADR-059: the "?" beside each label (free help; AI-suggestable fields also open Smart Assist).
  // Only deliverables and skills show the AI link outside the "?": one run fills every field,
  // so a price beside each field would read as 50 Credits per field.
  const help = (field: HelpField, label: string) => (
    <FieldHelp field={field} lang={lang} label={label} onAskAi={askAi} aiCost={assistCost}
      inlineAi={field === 'deliverables' || field === 'skills'} aiReady={assistReady} />
  );

  const visText: Record<JobVisibility, [title: string, desc: string]> = {
    public: [t.visPublic, t.visPublicDesc],
    anonymous: [t.visAnonymous, t.visAnonymousDesc],
    nda: [t.visNda, t.visNdaDesc],
  };

  // Helper actions for Skills
  const toggleSkill = (skillName: string) => {
    if (skills.includes(skillName)) {
      setSkills(skills.filter(s => s !== skillName));
    } else {
      setSkills([...skills, skillName]);
    }
  };

  const handleAddCustomSkill = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newSkill.trim();
    if (trimmed && !skills.includes(trimmed)) {
      setSkills([...skills, trimmed]);
      setNewSkill('');
    }
  };

  const removeSkill = (tag: string) => {
    setSkills(skills.filter(s => s !== tag));
  };

  // Helper actions for Deliverables (job-service: at most MAX_DELIVERABLES, each <= 200 chars)
  const deliverablesFull = () => {
    if (deliverables.length < MAX_DELIVERABLES) return false;
    triggerToast(t.deliverablesMax, 'error');
    return true;
  };

  const toggleDeliverable = (item: string) => {
    if (deliverables.includes(item)) {
      setDeliverables(deliverables.filter(d => d !== item));
    } else if (!deliverablesFull()) {
      setDeliverables([...deliverables, item]);
    }
  };

  const handleAddCustomDeliverable = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newDeliverable.trim();
    if (trimmed && !deliverables.includes(trimmed) && !deliverablesFull()) {
      setDeliverables([...deliverables, trimmed]);
      setNewDeliverable('');
    }
  };

  const removeDeliverable = (index: number) => {
    setDeliverables(deliverables.filter((_, i) => i !== index));
  };

  // ---- job-service wiring --------------------------------------------------

  // Field labels by wizard key (validateStep) and by server key (VALIDATION_ERROR details).
  const fixedBudgetMode = pricingType === 'fixed';
  const fieldLabel: Record<string, string> = {
    title: t.jobTitleLabel, category: t.categoryLabel, skills: t.skillsLabel, level: t.levelLabel, project_type: t.projectTypeLabel,
    visibility: t.visibilityLabel, summary: t.summaryLabel, nda_penalty_vnd: t.ndaPenaltyLabel, nda_extra_terms: t.ndaExtraLabel,
    nda_mode: t.ndaModeLabel, nda_template: t.ndaTemplateLabel, nda_articles: t.ndaArticlesLabel, nda_file_id: t.ndaFileLabel,
    description: t.descLabel, deliverables: t.deliverablesLabel,
    targetAudience: t.targetAudienceLabel, target_audience: t.targetAudienceLabel, figmaUrl: t.figmaLabel, figma_url: t.figmaLabel,
    budget_type: t.pricingTypeLabel, budgetMin: t.budgetMinLabel, budgetMax: t.budgetMaxLabel, fixedBudget: t.fixedBudgetLabel,
    budget_min_vnd: fixedBudgetMode ? t.fixedBudgetLabel : t.budgetMinLabel,
    budget_max_vnd: fixedBudgetMode ? t.fixedBudgetLabel : t.budgetMaxLabel,
    durationDays: t.durationLabel, duration_days: t.durationLabel, deadline: t.deadlineLabel,
  };

  /** First client-side error of a step as "Label: message", or null. */
  const stepError = (step: 1 | 2 | 3): string | null => {
    const [key, msg] = Object.entries(validateStep(step, wizard, new Date(), lang))[0] ?? [];
    return key ? `${fieldLabel[key] ?? fieldLabel[baseField(key)] ?? key}: ${msg}` : null;
  };

  const goToStep = (step: 1 | 2 | 3) => {
    if (edit) document.getElementById(`job-step-${step}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    else setActiveStep(step);
  };

  const showApiError = (err: unknown) => {
    if (err instanceof ApiError && err.code === 'ATTACHMENTS_PENDING') {
      const ids = (err.details as { pending_ids?: string[] } | undefined)?.pending_ids ?? [];
      setAttachments((prev) => [
        ...prev.map((a) => (a.id && ids.includes(a.id) ? { ...a, stuck: true } : a)),
        // A file the list doesn't know (tab closed mid-upload): still offer to remove it.
        ...ids
          .filter((id) => !prev.some((a) => a.id === id))
          .map((id): UploadItem => ({ key: id, id, name: id, size: 0, status: 'pending', uploading: false, stuck: true })),
      ]);
      goToStep(2);
      triggerToast(t.pendingFilesToast, 'error');
      return;
    }
    if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
      const fields = (err.details as { fields?: Record<string, string> } | undefined)?.fields ?? {};
      // Go encodes map keys alphabetically; pick the field on the earliest step instead.
      const stepOf = (k: string) => FIELD_STEP[baseField(k)];
      const key = Object.keys(fields).filter(stepOf).sort((a, b) => stepOf(a) - stepOf(b))[0];
      if (key) {
        setNdaTouched(true);
        goToStep(stepOf(key));
        triggerToast(stepError(stepOf(key)) ?? `${fieldLabel[baseField(key)] ?? key}: ${t.invalidField}`, 'error');
        return;
      }
    }
    if (err instanceof ApiError && (err.code === 'NDA_FILE_SCANNING' || err.code === 'NDA_FILE_REJECTED')) goToStep(1);
    if (err instanceof ApiError && err.code === 'INVALID_STATE') {
      triggerToast(t.invalidState, 'error');
      return;
    }
    triggerToast(errorMessage(err, lang), 'error');
  };

  const remember = (job: Job): Job => {
    setJobId(job.id);
    setJobStatus(job.status);
    return job;
  };

  // Single-flight create: a file drop and a "Save draft" click must not make two drafts.
  const createDraft = (): Promise<Job> =>
    (createOnce.current ??= create.mutateAsync(toJobInput(wizard)).then(remember, (err: unknown) => {
      createOnce.current = null;
      throw err;
    }));

  /** Create the draft, or save the current form onto the existing job. */
  const saveJob = async (): Promise<Job> => {
    const id = jobId ?? (createOnce.current ? (await createOnce.current).id : null);
    return id ? remember(await update.mutateAsync({ id, input: toJobInput(wizard) })) : createDraft();
  };

  const handleSaveDraft = async () => {
    try {
      await saveJob();
      triggerToast(t.draftSuccess);
    } catch (err) {
      showApiError(err);
    }
  };

  // The server renders the NDA from the job's saved fields, so save the form first (an open job's NDA fields are frozen: nothing to save).
  const openNdaPreview = async (e: React.MouseEvent<HTMLButtonElement>) => {
    const trigger = e.currentTarget;
    setNdaTouched(true);
    // The text prints the penalty and the extra terms; previewing it with either invalid would only mislead.
    const errs = validateStep(1, wizard, EPOCH, lang);
    const bad = errs.nda_penalty_vnd ? 'nda_penalty_vnd' : errs.nda_extra_terms ? 'nda_extra_terms' : null;
    if (bad) {
      triggerToast(`${fieldLabel[bad]}: ${errs[bad]}`, 'error');
      return;
    }
    setPreviewing(true);
    try {
      if (!ndaLocked) await saveJob();
      setNdaPreview({ trigger });
    } catch (err) {
      showApiError(err);
    } finally {
      setPreviewing(false);
    }
  };

  // The PDF of a file-mode NDA: uploaded with purpose "nda" (never listed with the brief files).
  // Picking another file replaces the old one, which is then deleted (best effort: a leftover
  // NDA file is never listed or served, it only takes space).
  const handleNdaFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') || file.size <= 0 || file.size > MAX_FILE_BYTES) {
      triggerToast(t.ndaFileOnlyPdf, 'error');
      return;
    }
    let id: string;
    try {
      id = jobId ?? (await createDraft()).id;
    } catch (err) {
      showApiError(err);
      return;
    }
    const previous = ndaFileId;
    setNdaFile({ name: file.name, status: 'pending', uploading: true });
    try {
      const done = await uploadAttachment(
        id,
        file,
        (st) => {
          if (st.id) setNdaFileId(st.id);
          setNdaFile((prev) => ({ name: file.name, status: st.scan_status ?? prev?.status ?? 'pending', reason: st.reject_reason || prev?.reason, uploading: true }));
        },
        undefined,
        'nda',
      );
      setNdaFile((prev) => prev && { ...prev, uploading: false });
      if (previous && previous !== done.id) dropNdaFile(id, previous, done.id).catch(() => {});
    } catch (err) {
      setNdaFile((prev) => ({ name: file.name, status: prev?.status ?? 'pending', error: errorMessage(err, lang), uploading: false }));
    }
  };

  // The server refuses to delete the file a job still points to, so the job is saved without it (or
  // with its replacement `keep`) first.
  const dropNdaFile = async (id: string, fileId: string, keep: string | null) => {
    remember(await update.mutateAsync({ id, input: toJobInput({ ...wizard, ndaFileId: keep }) }));
    await removeAttachment.mutateAsync({ jobId: id, attachmentId: fileId });
  };

  const handleRemoveNdaFile = async () => {
    if (ndaFileId && jobId) {
      setNdaFile((prev) => prev && { ...prev, uploading: true });
      try {
        await dropNdaFile(jobId, ndaFileId, null);
      } catch (err) {
        setNdaFile((prev) => prev && { ...prev, uploading: false });
        showApiError(err);
        return;
      }
    }
    setNdaFileId(null);
    setNdaFile(null);
  };

  // File Upload Handlers (Supports both Drag & Drop and Manual selection)
  const handleFiles = async (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (fileInputRef.current) fileInputRef.current.value = ''; // picking the same file again still fires onChange
    const ok = (f: File) => isAllowedAttachment(f.name) && f.size > 0 && f.size <= MAX_FILE_BYTES;
    const refused = list.filter((f) => !ok(f));
    if (refused.length) triggerToast(`${t.fileRefused} ${refused.map((f) => f.name).join(', ')}`, 'error');
    const accepted = list.filter(ok);
    if (!accepted.length) return;

    let id: string;
    try {
      id = jobId ?? (await createDraft()).id;
    } catch (err) {
      showApiError(err);
      return;
    }

    await Promise.all(
      accepted.map(async (file) => {
        const key = `local-${uploadSeq.current++}`;
        const removed = () => removedKeys.current.has(key);
        const patch = (p: Partial<UploadItem>) => {
          if (!removed()) setAttachments((prev) => prev.map((a) => (a.key === key ? { ...a, ...p } : a)));
        };
        // Removed before the server named it: delete it as soon as the id is known, so it can never turn clean and visible.
        let serverId: string | undefined;
        let dropped = false;
        const dropIfRemoved = () => {
          if (dropped || !serverId || !removed()) return;
          dropped = true;
          const attachmentId = serverId;
          removeAttachment.mutateAsync({ jobId: id, attachmentId }).catch((err: unknown) => {
            removedKeys.current.delete(key); // could not delete: bring the row back so the client can retry
            setAttachments((prev) => [
              ...prev,
              { key, id: attachmentId, name: file.name, size: file.size, status: 'pending', uploading: false, error: errorMessage(err, lang) },
            ]);
          });
        };
        const preview = /(png|jpe?g|webp)$/i.test(file.name) ? URL.createObjectURL?.(file) : undefined; // optional nicety
        setAttachments((prev) => [...prev, { key, name: file.name, size: file.size, status: 'pending', uploading: true, preview }]);
        try {
          await uploadAttachment(id, file, (s) => {
            serverId ??= s.id;
            dropIfRemoved();
            patch({
              ...(s.id && { id: s.id }),
              ...(s.scan_status && { status: s.scan_status }),
              ...(s.reject_reason && { reason: s.reject_reason }),
              ...(s.mime_type && { mime: s.mime_type }),
              ...(s.moderation !== undefined && { moderation: s.moderation }),
              uploading: s.progress === 0,
            });
          });
        } catch (err) {
          // With an id the file stays `pending` on the server and the owner can remove it; without one nothing was stored.
          patch({ uploading: false, error: errorMessage(err, lang) });
        }
        dropIfRemoved();
      }),
    );
  };

  const handleRemoveAttachment = async (item: UploadItem) => {
    if (removing.includes(item.key)) return;
    if (item.id && jobId) {
      setRemoving((prev) => [...prev, item.key]);
      try {
        await removeAttachment.mutateAsync({ jobId, attachmentId: item.id });
      } catch (err) {
        showApiError(err);
        return;
      } finally {
        setRemoving((prev) => prev.filter((k) => k !== item.key));
      }
    } else {
      // Still being declared (no id yet): handleFiles deletes it on the server once the id arrives.
      removedKeys.current.add(item.key);
    }
    setAttachments((prev) => prev.filter((a) => a.key !== item.key));
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    handleFiles(e.dataTransfer.files);
  };

  // Filter skills for combobox
  const filteredSkillCatalog = SKILL_CATALOG.filter((item) => {
    const matchesCategory = selectedSkillCategory === 'All' || item.category === selectedSkillCategory;
    const matchesSearch = item.name.toLowerCase().includes(newSkill.toLowerCase().trim());
    return matchesCategory && matchesSearch;
  });

  const isExactSkillMatch = SKILL_CATALOG.some(
    item => item.name.toLowerCase() === newSkill.toLowerCase().trim()
  );

  // Filter deliverables for combobox
  const filteredDeliverableCatalog = DELIVERABLE_CATALOG.filter((item) => {
    const matchesCategory = selectedDeliverableCategory === 'All' || item.category === selectedDeliverableCategory;
    const matchesSearch = item.name.toLowerCase().includes(newDeliverable.toLowerCase().trim());
    return matchesCategory && matchesSearch;
  });

  const isExactDeliverableMatch = DELIVERABLE_CATALOG.some(
    item => item.name.toLowerCase() === newDeliverable.toLowerCase().trim()
  );

  // AI only rewrites what the client wrote, after they confirm the Credit cost (ADR-048).
  const [aiBusy, setAiBusy] = useState(false);

  // Step 4 tiers: the AI's market quantiles when ai-service answered; otherwise demo tiers from
  // the client's own budget (fixed = one amount, "recommended" = that budget, unrounded).
  const tierLo = parseVND(pricingType === 'fixed' ? fixedBudget : budgetMin) ?? 0;
  const tierHi = pricingType === 'fixed' ? tierLo : (parseVND(budgetMax) ?? 0);
  const tiers = aiBudget
    ? aiPriceTiers(aiBudget, pricingType === 'fixed')
    : { ...demoPriceTiers(tierLo, tierHi), recommended: [tierLo, tierHi] as [number, number] };
  const ruleIdx = pricingType === 'fixed' ? 0 : 1;
  const sliderMin = tiers.economy[0];
  const sliderMax = tiers.premium[1];
  const tierMid = ([lo, hi]: [number, number]) => (lo + hi) / 2;
  const price = sliderPrice ?? tierMid(tiers[aiPriceTier]);
  const tierOf = (v: number): 'economy' | 'recommended' | 'premium' => {
    if (!aiBudget) return v < tiers.recommended[0] ? 'economy' : v > tiers.recommended[1] ? 'premium' : 'recommended';
    // AI tiers overlap (range) or are points (fixed): the nearest tier centre wins.
    return (['economy', 'recommended', 'premium'] as const).reduce((a, b) =>
      Math.abs(v - tierMid(tiers[b])) < Math.abs(v - tierMid(tiers[a])) ? b : a);
  };
  const tierText = ([lo, hi]: [number, number]) => (lo === hi ? groupVND(lo) : `${groupVND(lo)} - ${groupVND(hi)}`);
  const vnd = (s: string) => formatVND(parseVND(s));
  const budgetText = pricingType === 'range' ? `${vnd(budgetMin)} - ${vnd(budgetMax)}` : vnd(fixedBudget);
  const optionLabel = <V extends string>(opts: [V, string, string][], v: string) => {
    const o = opts.find(([value]) => value === v);
    return o ? (isVN ? o[1] : o[2]) : v;
  };
  const aiBasisText = (s: JobBudgetSuggestion) => [
    t.aiBasis(s.used_effort_days, groupVND(s.day_rate.lo), groupVND(s.day_rate.hi), optionLabel(CATEGORY_OPTIONS, category), optionLabel(LEVEL_OPTIONS, s.rate_level)),
    t.aiEffortBasis(s.effort_sample_size.toLocaleString(isVN ? 'vi-VN' : 'en-US'), s.effort_days.p25, s.effort_days.p75),
    s.notes.some((n) => n.includes('_uses_')) && t.aiBorrowedRate,
    s.confidence === 'low' && t.aiLowConfidence,
  ].filter(Boolean).join(' ');

  // Apply is the only write: a band as wide as the selected tier, centred on the slider price
  // (an untouched slider = exactly that tier), clamped to the job-service budget limits.
  const handleApplyAISuggestion = () => {
    const clamp = (v: number) => Math.min(MAX_VND, Math.max(MIN_VND, Math.round(v)));
    if (pricingType === 'fixed') {
      setFixedBudget(String(clamp(price)));
    } else {
      const [lo, hi] = tiers[aiPriceTier];
      setBudgetMin(String(clamp(price - (hi - lo) / 2)));
      setBudgetMax(String(clamp(price + (hi - lo) / 2)));
    }
    // Demo tiers: the new budget *is* the recommended band now. AI tiers stay where the client put them.
    if (!aiBudget) {
      setSliderPrice(null);
      setAiPriceTier('recommended');
    }
    setAppliedAISuggestion(true);
    triggerToast(t.appliedAISuccess);
  };

  const pickTier = (tier: 'economy' | 'recommended' | 'premium') => {
    setAiPriceTier(tier);
    setSliderPrice(null);
    setAppliedAISuggestion(false);
  };

  const handlePublishJob = async () => {
    if (attachments.some((a) => a.status === 'pending' && !a.error && !a.stuck)) {
      triggerToast(t.scanBusyToast, 'error');
      return;
    }
    if (!agreedTerms) {
      triggerToast(t.termsRequired, 'error');
      return;
    }
    for (const step of [1, 2, 3] as const) {
      const err = stepError(step);
      if (err) {
        setNdaTouched(true);
        setActiveStep(step);
        triggerToast(err, 'error');
        return;
      }
    }
    if (visibility === 'nda' && ndaMode === 'file' && ndaFile?.status === 'pending') {
      triggerToast(t.ndaFileScanningToast, 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const saved = await saveJob();
      if (visibility === 'nda' && saved.status === 'draft') {
        // The client reads the NDA as the server will hash it and confirms it; publishing happens from the dialog.
        setNdaConfirm({ trigger: (document.activeElement as HTMLElement) ?? document.body, jobId: saved.id });
        return;
      }
      // Publish is idempotent server-side: re-publishing an open job returns it unchanged.
      const published = remember(await publish.mutateAsync({ id: saved.id }));
      clearJobDraft(draftKey);
      onContinueToMatching(published);
    } catch (err) {
      showApiError(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const publishConfirmedNda = async (ndaHash: string) => {
    const id = ndaConfirm?.jobId;
    if (!id) return;
    try {
      const published = remember(await publish.mutateAsync({ id, ndaConfirmedHash: ndaHash }));
      setNdaConfirm(null);
      clearJobDraft(draftKey);
      onContinueToMatching(published);
    } catch (err) {
      setNdaConfirm(null);
      showApiError(err);
    }
  };

  // Edit page (D14): the client sees what changes, and who is told, before the PUT.
  const [confirmEdit, setConfirmEdit] = useState<FieldChange[] | null>(null);
  const [ndaVersionFrom, setNdaVersionFrom] = useState<HTMLElement | null>(null);
  const putEdit = async () => {
    if (!jobId) return;
    setIsSubmitting(true);
    try {
      const saved = remember(await update.mutateAsync({ id: jobId, input: toJobInput(wizard) }));
      setConfirmEdit(null);
      triggerToast(t.editSaved);
      onSaved?.(saved);
    } catch (err) {
      setConfirmEdit(null);
      showApiError(err);
    } finally {
      setIsSubmitting(false);
    }
  };
  const handleSaveEdit = async () => {
    for (const step of [1, 2, 3] as const) {
      const err = stepError(step);
      if (err) {
        setNdaTouched(true);
        goToStep(step);
        triggerToast(err, 'error');
        return;
      }
    }
    const base = savedJob?.job ?? initialJob;
    const changes = base ? jobChanges(base, toJobInput(wizard)) : [];
    if (changes.length === 0) {
      triggerToast(t.noChanges);
      return;
    }
    if (notified > 0) setConfirmEdit(changes);
    else await putEdit();
  };

  // Validation before going to next step
  const handleNextStep = () => {
    const err = activeStep <= 3 ? stepError(activeStep as 1 | 2 | 3) : null;
    if (err) {
      setNdaTouched(true);
      triggerToast(err, 'error');
      return;
    }
    if (activeStep < 5) {
      setActiveStep(activeStep + 1);
    }
  };

  const handlePrevStep = () => {
    if (activeStep > 1) {
      setActiveStep(activeStep - 1);
    }
  };

  return (
    <div id="client-post-job-view" className="space-y-4 max-w-5xl mx-auto pb-6">
      {/* Toast Notification */}
      <AnimatePresence>
        {showToast && (
          <motion.div 
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            role={toastTone === 'error' ? 'alert' : 'status'}
            className={`fixed top-5 right-5 z-[110] max-w-md text-white px-5 py-3 rounded-xl shadow-xl flex items-center gap-2.5 border text-sm font-bold ${
              toastTone === 'error' ? 'bg-rose-600 border-rose-500/30' : 'bg-emerald-600 border-emerald-500/30'
            }`}
          >
            {toastTone === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle className="w-4 h-4 shrink-0" />}
            <span>{toastMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {ndaPreview && jobId && (
        <NdaPreviewDialog lang={lang} jobId={jobId} returnFocusTo={ndaPreview.trigger} onClose={() => setNdaPreview(null)} />
      )}
      {ndaConfirm && (
        <NdaPreviewDialog
          lang={lang}
          jobId={ndaConfirm.jobId}
          returnFocusTo={ndaConfirm.trigger}
          onClose={() => setNdaConfirm(null)}
          onConfirm={publishConfirmedNda}
        />
      )}

      {confirmEdit && (
        <EditJobConfirmDialog
          lang={lang}
          changes={confirmEdit}
          applicants={notified}
          saving={isSubmitting}
          onConfirm={putEdit}
          onCancel={() => setConfirmEdit(null)}
        />
      )}
      {ndaVersionFrom && (savedJob?.job ?? initialJob) && (
        <NdaVersionDialog lang={lang} job={(savedJob?.job ?? initialJob) as Job} returnFocusTo={ndaVersionFrom} onClose={() => setNdaVersionFrom(null)} />
      )}

      {/* COMPACT HEADER SECTION */}
      {!edit && (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-slate-800/70">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 shadow-2xs">
            <Briefcase className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl md:text-2xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
                {t.title}
              </h1>
              <span className="px-2.5 py-0.5 rounded-md text-xs font-extrabold uppercase tracking-wider bg-blue-600/10 text-blue-600 dark:text-blue-400">
                Step {activeStep}/5
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium line-clamp-1">
              {t.subtitle}
            </p>
          </div>
        </div>

        {/* Job status pill (was a placeholder wallet balance) */}
        <div className="flex items-center gap-2.5 self-start sm:self-auto px-3.5 py-1.5 bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800 rounded-xl shadow-2xs">
          <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center text-xs font-bold">
            <FileText className="w-3 h-3" />
          </div>
          <span className="text-xs font-bold text-slate-400 uppercase">{t.statusLabel}</span>
          <span className="text-sm font-extrabold text-slate-900 dark:text-white">
            {jobStatus === 'open' ? t.statusOpen : jobStatus === 'closed' ? t.statusClosed : jobStatus === 'draft' ? t.statusDraft : t.statusNew}
          </span>
          {draftSavedAt && (
            <span className="pl-2.5 border-l border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-400">
              {t.draftSavedAt} {savedTime(draftSavedAt)}
            </span>
          )}
        </div>
      </div>
      )}

      {/* Restored from this browser after a reload or a dropped connection */}
      {showRestored && restored && (
        <div role="status" className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 text-xs md:text-sm font-bold text-indigo-700 dark:text-indigo-300">
          <span className="flex items-center gap-2">
            <History className="w-4 h-4 shrink-0" aria-hidden />
            {t.draftRestored} {savedTime(restored.savedAt)}.
          </span>
          <div className="flex items-center gap-1.5 self-end sm:self-auto">
            <button type="button" onClick={startOver} className="px-3 py-1 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/40 cursor-pointer">
              {t.draftStartOver}
            </button>
            <button type="button" onClick={() => setShowRestored(false)} aria-label={t.draftDismiss} className="p-1 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/40 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* COMPACT 5-STEP INDICATOR PROGRESS BAR */}
      {!edit && (
      <div data-tour="postjob-steps" className="bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-2.5 md:p-3 shadow-2xs">
        <div className="grid grid-cols-5 gap-2 md:gap-2.5">
          {[
            { step: 1, label: t.step1, sub: isVN ? "Cơ bản" : "Basic" },
            { step: 2, label: t.step2, sub: isVN ? "Yêu cầu" : "Scope" },
            { step: 3, label: t.step3, sub: isVN ? "Ngân sách" : "Budget" },
            { step: 4, label: t.step4, sub: isVN ? "AI Giá" : "AI Pricing" },
            { step: 5, label: t.step5, sub: isVN ? "Xem lại" : "Publish" }
          ].map((item) => {
            const isActive = activeStep === item.step;
            const isCompleted = activeStep > item.step;
            return (
              <button 
                key={item.step} 
                onClick={() => {
                  if (item.step <= activeStep) {
                    setActiveStep(item.step);
                  }
                }}
                className={`flex items-center justify-center gap-2 py-2 px-2.5 rounded-xl transition-all cursor-pointer ${
                  isActive 
                    ? 'bg-blue-600 text-white shadow-xs font-extrabold' 
                    : isCompleted
                      ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100/60 font-bold'
                      : 'bg-slate-50 dark:bg-slate-900/40 text-slate-400 dark:text-slate-500 opacity-60 cursor-not-allowed font-medium'
                }`}
              >
                <div 
                  className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                    isActive 
                      ? 'bg-white/20 text-white' 
                      : isCompleted
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  {isCompleted ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : item.step}
                </div>
                <span className="text-xs md:text-sm truncate hidden sm:inline font-bold">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* DYNAMIC STEP CONTENT */}
      {(edit || activeStep <= 3) && (
        <div ref={reviewRef} className="space-y-3 scroll-mt-4">
          {!edit && (
            <div data-tour="postjob-ai-import" className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 px-4 py-3.5 rounded-2xl bg-white dark:bg-[#121824] border border-blue-200/80 dark:border-blue-900/50 shadow-[0_8px_24px_-14px_rgba(0,82,255,0.35)] text-left">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0"><FileUp className="w-5 h-5" aria-hidden /></span>
                <div className="min-w-0">
                  <p className="text-sm md:text-[15px] font-extrabold text-slate-900 dark:text-white">{t.aiImportTitle}</p>
                  <p className="text-xs md:text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">{t.aiImportDesc}</p>
                </div>
              </div>
              <input ref={importInput} type="file" data-job-import accept={IMPORT_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) { setImportFile(f); setImportOpen(true); }
                }} />
              <button type="button" onClick={() => importInput.current?.click()}
                className="shrink-0 inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold shadow-[0_8px_18px_-8px_rgba(0,82,255,0.7)] cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">
                <Upload className="w-4 h-4" aria-hidden />
                {t.aiImportBtn}
                {importCost != null && <span className="px-2 py-0.5 rounded-full bg-white/20 text-xs">{importCost} Credit</span>}
              </button>
            </div>
          )}
          {importOpen && !edit && (
            <JobImportPanel key={importFile ? `${importFile.name}-${importFile.lastModified}` : 'none'} lang={lang} initialFile={importFile}
              onClose={() => { setImportOpen(false); setImportFile(undefined); }}
              onResult={(raw) => { setImportOpen(false); setImportFile(undefined); showReview('import', raw); }} />
          )}
          {aiReview && (
            <JobAiSuggestions
              key={JSON.stringify(aiReview.output).length + aiReview.mode}
              lang={lang}
              mode={aiReview.mode}
              output={aiReview.output}
              labels={aiLabels}
              format={aiFormat}
              current={aiCurrent()}
              ctx={{ filled: assistFilled, deliverables, skills, today: vnToday(new Date()), deadlineTouched }}
              balance={billingMe.data?.wallet.balance}
              onApply={applyAi}
              onClose={() => setAiReview(null)}
            />
          )}
        </div>
      )}

      <StepFrame
        edit={edit}
        title={initialJob?.title || t.editTitle}
        badge={t.statusOpen}
        backLabel={t.editBack}
        onBack={onCancel}
        footer={
          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={onCancel} className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all">
              {t.cancelEdit}
            </button>
            <button
              type="button"
              onClick={handleSaveEdit}
              disabled={isSubmitting}
              className="px-7 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs md:text-sm font-extrabold rounded-xl shadow-md shadow-blue-600/10 cursor-pointer transition-all"
            >
              {t.saveChanges}
            </button>
          </div>
        }
      >
        
        {/* ==================== STEP 1: THÔNG TIN CƠ BẢN (ĐĂNG JOB MỚI) ==================== */}
        {(activeStep === 1 || edit) && (
          <motion.div
            id="job-step-1"
            data-tour={edit ? undefined : 'postjob-step-1'}
            key="step-1-basic-info"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-4"
          >
            {/* Left 2 Cols: Form */}
            <div className="lg:col-span-2 bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-5 md:p-6 space-y-4 shadow-2xs">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/60">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                  <h2 className="text-base font-extrabold font-heading text-slate-900 dark:text-white">
                    {t.step1Title}
                  </h2>
                </div>
                <span className="text-xs text-slate-400 font-bold">{t.step1Desc}</span>
              </div>

              <div className="space-y-4">
                {/* Job Title */}
                <div className="space-y-1.5 text-left">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.jobTitleLabel} <span className="text-rose-500">*</span>{help('title', t.jobTitleLabel)}
                  </label>
                  <input 
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder={t.jobTitlePlaceholder}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 focus:border-blue-500 dark:focus:border-blue-500 focus:bg-white dark:focus:bg-[#121824] text-sm font-bold text-slate-900 dark:text-white transition-all outline-none"
                  />
                </div>

                <JobLogoField
                  lang={lang}
                  visible={visibility === 'public'}
                  jobId={jobId}
                  initial={savedJob?.logo}
                  ensureJob={async () => jobId ?? (await createDraft()).id}
                  onRemove={async (id, attachmentId) => { await removeAttachment.mutateAsync({ jobId: id, attachmentId }); }}
                />

                {/* Category & Level */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-left">
                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                      {t.categoryLabel}{help('category', t.categoryLabel)}
                    </label>
                    <div className="relative">
                      <select 
                        value={category}
                        onChange={(e) => setCategory(e.target.value as JobCategory | '')}
                        className="w-full appearance-none px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-white outline-none transition-all focus:border-blue-500 focus:bg-white dark:focus:bg-[#121824]"
                      >
                        <option value="" disabled>{t.categoryPlaceholder}</option>
                        {CATEGORY_OPTIONS.map(([value, vn, en]) => (
                          <option key={value} value={value}>{isVN ? vn : en}</option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                      {t.levelLabel}{help('level', t.levelLabel)}
                    </label>
                    <div className="relative">
                      <select 
                        value={level}
                        onChange={(e) => setLevel(e.target.value as JobLevel)}
                        className="w-full appearance-none px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-white outline-none transition-all focus:border-blue-500 focus:bg-white dark:focus:bg-[#121824]"
                      >
                        {LEVEL_OPTIONS.map(([value, vn, en]) => (
                          <option key={value} value={value}>{isVN ? vn : en}</option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Project Type */}
                <div className="space-y-1.5 text-left">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.projectTypeLabel}{help('projectType', t.projectTypeLabel)}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div 
                      onClick={() => setProjectType('one_time')}
                      className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center gap-3 ${
                        projectType === 'one_time' 
                          ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20 ring-1 ring-blue-500/30' 
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <input 
                        type="radio" 
                        name="projectType" 
                        checked={projectType === 'one_time'}
                        onChange={() => setProjectType('one_time')}
                        className="text-blue-600 focus:ring-blue-500 w-4 h-4" 
                      />
                      <div>
                        <p className="text-xs md:text-sm font-extrabold text-slate-900 dark:text-white">{t.typeOnce}</p>
                        <p className="text-xs text-slate-400">{isVN ? 'Thanh toán khi nghiệm thu' : 'Paid on acceptance'}</p>
                      </div>
                    </div>

                    <div 
                      onClick={() => setProjectType('long_term')}
                      className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center gap-3 ${
                        projectType === 'long_term' 
                          ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20 ring-1 ring-blue-500/30' 
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <input 
                        type="radio" 
                        name="projectType" 
                        checked={projectType === 'long_term'}
                        onChange={() => setProjectType('long_term')}
                        className="text-blue-600 focus:ring-blue-500 w-4 h-4" 
                      />
                      <div>
                        <p className="text-xs md:text-sm font-extrabold text-slate-900 dark:text-white">{t.typeLong}</p>
                        <p className="text-xs text-slate-400">Retainer theo tháng/tuần</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ================= SKILLS COMBOBOX SECTION ================= */}
                <div data-tour="postjob-skills" className="space-y-1.5 text-left relative" ref={skillsComboboxRef}>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                      {t.skillsLabel} <span className="text-rose-500">*</span>{help('skills', t.skillsLabel)}
                    </label>
                    <span className="text-xs font-bold text-slate-400">
                      {t.selectedSkillsCount}: <strong className="text-blue-600 dark:text-blue-400 font-extrabold">{skills.length}</strong>
                    </span>
                  </div>

                  {/* Combobox Main Input Box with Selected Chips */}
                  <div 
                    onClick={() => setIsSkillsOpen(true)}
                    className={`p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border transition-all cursor-text flex flex-wrap items-center gap-2 min-h-[46px] ${
                      isSkillsOpen 
                        ? 'border-blue-500 ring-2 ring-blue-500/20 bg-white dark:bg-[#121824]' 
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    {/* Selected skill chips */}
                    {skills.map((skill) => (
                      <span 
                        key={skill} 
                        className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 dark:bg-blue-900/25 text-blue-600 dark:text-blue-400 text-xs font-bold rounded-lg border border-blue-200/60 dark:border-blue-800/60 transition-all hover:bg-blue-100/60"
                      >
                        <Tag className="w-3 h-3 opacity-70" />
                        <span>{skill}</span>
                        <button 
                          type="button" 
                          onClick={(e) => {
                            e.stopPropagation();
                            removeSkill(skill);
                          }}
                          className="text-blue-400 hover:text-blue-700 dark:hover:text-blue-200 cursor-pointer p-0.5 rounded"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}

                    {/* Integrated Search / Type Input */}
                    <div className="flex-1 min-w-[150px] flex items-center gap-2 px-1">
                      <Search className="w-4 h-4 text-slate-400 shrink-0" />
                      <input 
                        type="text"
                        value={newSkill}
                        onChange={(e) => {
                          setNewSkill(e.target.value);
                          if (!isSkillsOpen) setIsSkillsOpen(true);
                        }}
                        onFocus={() => setIsSkillsOpen(true)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomSkill();
                          } else if (e.key === 'Escape') {
                            setIsSkillsOpen(false);
                          }
                        }}
                        placeholder={skills.length === 0 ? t.skillsComboboxPlaceholder : (isVN ? "Gõ thêm kỹ năng..." : "Add more skills...")}
                        className="w-full text-sm font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none placeholder-slate-400"
                      />
                    </div>

                    {/* Dropdown indicator button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsSkillsOpen(!isSkillsOpen);
                      }}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-md transition-transform"
                    >
                      <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isSkillsOpen ? 'rotate-180 text-blue-600' : ''}`} />
                    </button>
                  </div>

                  {/* Combobox Dropdown Menu */}
                  <AnimatePresence>
                    {isSkillsOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -4, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.98 }}
                        transition={{ duration: 0.15 }}
                        className="absolute left-0 right-0 top-[102%] z-50 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-3.5 space-y-3"
                      >
                        {/* Category filter pills inside dropdown */}
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                          {[
                            { id: 'All', label: t.skillsCatalogAll },
                            { id: 'Design', label: 'UI/UX' },
                            { id: 'Frontend', label: 'Frontend' },
                            { id: 'Web3', label: 'Web3' },
                            { id: 'Backend', label: 'Backend' },
                            { id: 'AI', label: 'AI/ML' },
                            { id: 'Marketing', label: 'Content' }
                          ].map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setSelectedSkillCategory(cat.id as typeof selectedSkillCategory)}
                              className={`px-3 py-1 rounded-lg text-xs font-extrabold shrink-0 transition-all cursor-pointer ${
                                selectedSkillCategory === cat.id
                                  ? 'bg-blue-600 text-white shadow-2xs'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                            >
                              {cat.label}
                            </button>
                          ))}
                        </div>

                        {/* Custom Skill creation row if user typed non-existing */}
                        {newSkill.trim() && !isExactSkillMatch && (
                          <div 
                            onClick={() => handleAddCustomSkill()}
                            className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 flex items-center justify-between text-xs md:text-sm font-bold text-blue-600 dark:text-blue-400 cursor-pointer hover:bg-blue-100/70 transition-all"
                          >
                            <div className="flex items-center gap-2">
                              <Plus className="w-4 h-4" />
                              <span>{isVN ? `Thêm kỹ năng mới: "${newSkill.trim()}"` : `Add custom skill: "${newSkill.trim()}"`}</span>
                            </div>
                            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-blue-600 text-white">
                              Enter ↵
                            </span>
                          </div>
                        )}

                        {/* Filtered skill choices grid */}
                        <div className="max-h-52 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2 pr-1">
                          {filteredSkillCatalog.map((item) => {
                            const isSelected = skills.includes(item.name);
                            return (
                              <button
                                key={item.name}
                                type="button"
                                onClick={() => toggleSkill(item.name)}
                                className={`flex items-center justify-between p-2.5 rounded-xl text-left text-xs font-bold transition-all cursor-pointer border ${
                                  isSelected 
                                    ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-400 dark:border-blue-800 text-blue-600 dark:text-blue-400 font-extrabold' 
                                    : 'bg-slate-50 dark:bg-slate-900/30 border-slate-100 dark:border-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-blue-300 hover:bg-white dark:hover:bg-[#1a2333]'
                                }`}
                              >
                                <div className="truncate pr-1">
                                  <p className="truncate text-xs font-bold">{item.name}</p>
                                  <span className="text-[10px] text-slate-400 font-normal">{item.category}</span>
                                </div>
                                <div className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                                  isSelected 
                                    ? 'bg-blue-600 text-white' 
                                    : 'border border-slate-300 dark:border-slate-700'
                                }`}>
                                  {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                                </div>
                              </button>
                            );
                          })}

                          {filteredSkillCatalog.length === 0 && !newSkill.trim() && (
                            <div className="col-span-full py-4 text-center text-xs text-slate-400">
                              {isVN ? "Không tìm thấy kỹ năng phù hợp." : "No matching skills found."}
                            </div>
                          )}
                        </div>

                        {/* Dropdown footer quick hint */}
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-400">
                          <span>{isVN ? "Bấm để chọn / bỏ chọn kỹ năng" : "Click to select / unselect skills"}</span>
                          <button
                            type="button"
                            onClick={() => setIsSkillsOpen(false)}
                            className="font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            {isVN ? "Xong (Đóng)" : "Done"}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Quick Preset suggestion pills */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    <span className="text-[10px] text-slate-400 font-bold">{isVN ? "Gợi ý phổ biến:" : "Popular:"}</span>
                    {['Tailwind CSS', 'Next.js', 'React', 'Smart Contract', 'Solidity', 'Design System', 'AI / Machine Learning'].map((suggest) => {
                      const isSelected = skills.includes(suggest);
                      return (
                        <button
                          key={suggest}
                          type="button"
                          onClick={() => toggleSkill(suggest)}
                          className={`text-xs font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-900/30 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isSelected ? '✓ ' : '+ '}{suggest}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* ================= VISIBILITY & NDA ================= */}
                <fieldset data-tour="postjob-visibility" className="space-y-1.5 text-left min-w-0">
                  <legend className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block mb-1.5">
                    {t.visibilityLabel}{help('nda', t.visibilityLabel)}
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {VISIBILITIES.map((v) => (
                      <label
                        key={v}
                        className={`p-3 rounded-xl border transition-all flex items-start gap-3 ${
                          visibility === v
                            ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20 ring-1 ring-blue-500/30'
                            : 'border-slate-200 dark:border-slate-800'
                        } ${ndaLocked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:border-slate-300'}`}
                      >
                        <input
                          type="radio"
                          name="visibility"
                          value={v}
                          checked={visibility === v}
                          disabled={ndaLocked}
                          onChange={() => setVisibility(v)}
                          aria-labelledby={`visibility-${v}`}
                          aria-describedby={`visibility-${v}-desc`}
                          className="mt-0.5 text-blue-600 focus:ring-blue-500 w-4 h-4 shrink-0"
                        />
                        <span className="min-w-0">
                          <span id={`visibility-${v}`} className="block text-xs md:text-sm font-extrabold text-slate-900 dark:text-white">{visText[v][0]}</span>
                          <span id={`visibility-${v}-desc`} className="block text-xs text-slate-400">{visText[v][1]}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  {ndaLocked && <p className="text-xs font-bold text-slate-400">{t.ndaLockedNote}</p>}
                  {visibility === 'anonymous' && <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{t.anonymousNote}</p>}
                </fieldset>

                {visibility === 'nda' && (
                  <div className="space-y-4 text-left p-4 rounded-xl border border-blue-200/70 dark:border-blue-900/40 bg-blue-50/30 dark:bg-blue-950/10">
                    {/* Public summary: all a stranger sees of the job */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          <label htmlFor="nda-summary" className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                            {t.summaryLabel} <span className="text-rose-500">*</span>
                          </label>
                          <HelpTip label={t.helpAbout(t.summaryLabel)} text={t.summaryHelp} />
                        </span>
                        <span className={`text-xs font-bold ${charCount(summary) > MAX_SUMMARY ? 'text-rose-500' : 'text-slate-400'}`}>
                          {charCount(summary)}/{MAX_SUMMARY}
                        </span>
                      </div>
                      <textarea
                        id="nda-summary"
                        value={summary}
                        onChange={(e) => setSummary(e.target.value)}
                        placeholder={t.summaryPlaceholder}
                        rows={3}
                        aria-invalid={!!ndaErrors.summary || undefined}
                        aria-describedby={ndaErrors.summary ? 'nda-summary-error' : 'nda-summary-hint'}
                        className={`${TEXTAREA} ${borderFor(!!ndaErrors.summary)}`}
                      />
                      {ndaErrors.summary ? (
                        <p id="nda-summary-error" className="text-xs font-bold text-rose-500">{ndaErrors.summary}</p>
                      ) : (
                        <p id="nda-summary-hint" className="text-xs text-slate-400">{t.summaryHint}</p>
                      )}
                    </div>

                    {/* ADR-014: industry template (edited article by article) or the client's own PDF */}
                    {ndaLocked ? (
                      edit ? (
                        <button type="button" onClick={(e) => setNdaVersionFrom(e.currentTarget)} className="text-xs font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline cursor-pointer">
                          {t.newNdaVersion}
                        </button>
                      ) : (
                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{t.ndaVersionNote}</p>
                      )
                    ) : (
                      <fieldset className="space-y-1.5 min-w-0">
                        <legend className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                          {t.ndaModeLabel}
                          <HelpTip label={t.helpAbout(t.ndaModeLabel)} text={t.ndaModeHelp} />
                        </legend>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {(['template', 'file'] as const).map((m) => (
                            <label key={m} className={`p-3 rounded-xl border flex items-start gap-3 cursor-pointer ${ndaMode === m ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20' : 'border-slate-200 dark:border-slate-800'}`}>
                              <input type="radio" name="nda-mode" value={m} checked={ndaMode === m} onChange={() => setNdaMode(m)} className="mt-0.5 w-4 h-4 shrink-0" />
                              <span className="min-w-0">
                                <span className="block text-xs md:text-sm font-extrabold text-slate-900 dark:text-white">{m === 'template' ? t.ndaModeTemplate : t.ndaModeFile}</span>
                                <span className="block text-xs text-slate-400">{m === 'template' ? t.ndaModeTemplateDesc : t.ndaModeFileDesc}</span>
                              </span>
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    )}

                    {ndaMode === 'template' && (
                      <div className="space-y-3">
                        <div>
                          <span className="flex items-center gap-1">
                            <label htmlFor="nda-template" className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                              {t.ndaTemplateLabel}
                            </label>
                            <HelpTip label={t.helpAbout(t.ndaTemplateLabel)} text={t.ndaTemplateHelp} />
                          </span>
                          <select
                            id="nda-template"
                            value={ndaTemplate}
                            disabled={ndaLocked}
                            onChange={(e) => {
                              setNdaTemplate(e.target.value);
                              setNdaArticles([]); // refilled from the new template
                            }}
                            className="mt-1.5 block w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-xs font-medium normal-case tracking-normal"
                          >
                            {ndaTemplates.map((x) => (
                              <option key={x.code} value={x.code}>{x.name}</option>
                            ))}
                          </select>
                        </div>
                        <p className="text-xs font-bold text-amber-700 dark:text-amber-400">{t.ndaDemoNote}</p>
                        <NdaArticleEditor lang={lang} articles={ndaArticles} template={currentTemplate} onChange={setNdaArticles} disabled={ndaLocked} errors={ndaErrors} />
                      </div>
                    )}

                    {ndaMode === 'file' && (
                      <div className="space-y-1.5">
                        <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                          {t.ndaFileLabel} <span className="text-rose-500">*</span>
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-extrabold ${ndaLocked || ndaFile?.uploading ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50'}`}>
                            <FileText className="w-4 h-4" aria-hidden />
                            {ndaFile || ndaFileId ? t.ndaFileReplace : t.ndaFilePick}
                            <input
                              type="file"
                              accept=".pdf,application/pdf"
                              disabled={ndaLocked || ndaFile?.uploading}
                              className="sr-only"
                              aria-label={t.ndaFileLabel}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = ''; // picking the same file again still fires onChange
                                handleNdaFile(f);
                              }}
                            />
                          </label>
                          {(ndaFile || ndaFileId) && !ndaLocked && (
                            <button
                              type="button"
                              onClick={handleRemoveNdaFile}
                              disabled={ndaFile?.uploading}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/50 text-xs font-extrabold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden />
                              {t.ndaFileRemove}
                            </button>
                          )}
                        </div>
                        {ndaFile && (
                          <p role="status" className={`text-xs font-bold ${ndaFile.status === 'rejected' || ndaFile.error ? 'text-rose-500' : ndaFile.status === 'clean' ? 'text-emerald-600' : 'text-slate-500'}`}>
                            {ndaFile.name}: {t.ndaScan[ndaFile.status]}
                            {ndaFile.reason ? ` (${rejectReasonText(ndaFile.reason, lang)})` : ''}
                            {ndaFile.error ? ` (${ndaFile.error})` : ''}
                          </p>
                        )}
                        {!ndaFile && ndaFileId && (
                          <p className="text-xs font-bold text-slate-500">{isVN ? 'Đã có file NDA (bấm Xem trước NDA để đọc lại).' : 'An NDA file is attached (Preview NDA to read it).'}</p>
                        )}
                        {ndaErrors.nda_file_id && <p className="text-xs font-bold text-rose-500">{ndaErrors.nda_file_id}</p>}
                      </div>
                    )}

                    {/* Penalty (VND): printed in the NDA, frozen after publish */}
                    {ndaMode !== 'file' && (
                    <div className="space-y-1.5">
                      <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                        {t.ndaPenaltyLabel} (VND) <span className="text-rose-500">*</span>
                      </span>
                      <MoneyInput
                        value={ndaPenalty}
                        onChange={setNdaPenalty}
                        ariaLabel={`${t.ndaPenaltyLabel} (VND)`}
                        placeholder={isVN ? 'VD: 50.000.000' : 'e.g. 50.000.000'}
                        disabled={ndaLocked}
                        invalid={!!ndaErrors.nda_penalty_vnd}
                        describedBy={ndaErrors.nda_penalty_vnd ? 'nda-penalty-error' : 'nda-penalty-hint'}
                      />
                      {ndaErrors.nda_penalty_vnd ? (
                        <p id="nda-penalty-error" className="text-xs font-bold text-rose-500">{ndaErrors.nda_penalty_vnd}</p>
                      ) : (
                        <p id="nda-penalty-hint" className="text-xs text-slate-400">{t.ndaPenaltyHint}</p>
                      )}
                    </div>
                    )}

                    {/* Extra confidentiality terms (P0 nda-v1 only): optional, frozen after publish */}
                    {ndaMode === '' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label htmlFor="nda-extra-terms" className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                          {t.ndaExtraLabel}
                        </label>
                        <span className={`text-xs font-bold ${charCount(ndaExtraTerms) > MAX_NDA_TERMS ? 'text-rose-500' : 'text-slate-400'}`}>
                          {charCount(ndaExtraTerms)}/{MAX_NDA_TERMS}
                        </span>
                      </div>
                      <textarea
                        id="nda-extra-terms"
                        value={ndaExtraTerms}
                        onChange={(e) => setNdaExtraTerms(e.target.value)}
                        placeholder={t.ndaExtraPlaceholder}
                        rows={3}
                        disabled={ndaLocked}
                        aria-invalid={!!ndaErrors.nda_extra_terms || undefined}
                        aria-describedby={ndaErrors.nda_extra_terms ? 'nda-extra-terms-error' : 'nda-extra-terms-hint'}
                        className={`${TEXTAREA} ${borderFor(!!ndaErrors.nda_extra_terms)}`}
                      />
                      {ndaErrors.nda_extra_terms ? (
                        <p id="nda-extra-terms-error" className="text-xs font-bold text-rose-500">{ndaErrors.nda_extra_terms}</p>
                      ) : (
                        <p id="nda-extra-terms-hint" className="text-xs text-slate-400">{t.ndaExtraHint}</p>
                      )}
                    </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-blue-100/60 dark:border-blue-900/30">
                      <p className="flex items-start gap-2 text-xs font-bold text-amber-700 dark:text-amber-400">
                        <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden />
                        {NDA_DISCLAIMER[isVN ? 0 : 1]}
                      </p>
                      <button
                        type="button"
                        onClick={openNdaPreview}
                        disabled={previewing}
                        className="px-4 py-2 shrink-0 text-xs font-extrabold text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900/50 hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-xl cursor-pointer transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-wait"
                      >
                        {previewing && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />}
                        {t.ndaPreviewBtn}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Step 1 Actions */}
              {!edit && (
              <div data-tour="postjob-actions" className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800/60">
                <button 
                  type="button"
                  onClick={handleSaveDraft}
                  className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all"
                >
                  {t.btnSaveDraft}
                </button>
                <button 
                  type="button"
                  onClick={handleNextStep}
                  className="px-7 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs md:text-sm font-extrabold rounded-xl shadow-md shadow-blue-600/10 cursor-pointer hover:shadow-blue-600/20 active:scale-98 transition-all flex items-center gap-2"
                >
                  <span>{t.btnContinue}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              )}
            </div>

            {/* Right Column: AI Assistance */}
            <div data-tour="postjob-ai" className="space-y-3.5">
              <div className="bg-gradient-to-br from-blue-50/50 to-indigo-50/20 dark:from-blue-950/20 dark:to-transparent border border-blue-100 dark:border-blue-900/30 rounded-2xl p-5 space-y-3.5 text-left shadow-2xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-2xs">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold font-heading text-slate-900 dark:text-white">
                      Trợ lý AI Prova
                    </h3>
                    <p className="text-[10px] text-slate-400 font-bold uppercase">Smart Posting Helper</p>
                  </div>
                </div>

                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isVN 
                    ? "Ở Bước 3, AI điền sẵn ngân sách tham khảo theo danh mục dự án; Bước 4 gợi ý ba mức giá để bạn chỉnh theo ý."
                    : "In Step 3, AI prefills a reference budget for your category; Step 4 suggests three price levels you can adjust."}
                </p>

                <div className="space-y-2.5 pt-2 border-t border-blue-100/60 dark:border-blue-900/30">
                  <div className="flex items-center gap-2.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Chuẩn hóa từ khóa kỹ năng & Deliverables</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>{isVN ? "Gợi ý 3 mức giá tham khảo từ ngân sách của bạn" : "3 reference price bands from your budget"}</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Tích hợp Smart Escrow bảo chứng 100%</span>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ==================== STEP 2: YÊU CẦU CHI TIẾT (DETAILED REQUIREMENTS) ==================== */}
        {(activeStep === 2 || edit) && (
          <motion.div
            id="job-step-2"
            data-tour={edit ? undefined : 'postjob-step-2'}
            key="step-2-requirements"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-4"
          >
            {/* Left 2 Cols: Form */}
            <div className="lg:col-span-2 bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-5 md:p-6 space-y-4 shadow-2xs text-left">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/60">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                  <h2 className="text-base font-extrabold font-heading text-slate-900 dark:text-white">
                    {t.step2Title}
                  </h2>
                </div>
                <span className="text-xs text-slate-400 font-bold">{t.step2Desc}</span>
              </div>

              {/* Description */}
              <div data-tour="postjob-description" className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    {t.descLabel} <span className="text-rose-500">*</span>{help('description', t.descLabel)}
                  </label>
                  <AiOptimizeButton lang={lang} action="job_brief_optimize" text={description} onBusy={setAiBusy}
                    onApply={(out) => { setDescription(out); triggerToast(t.aiDraftDone); }} />
                </div>
                <textarea 
                  value={description}
                  readOnly={aiBusy}
                  aria-busy={aiBusy}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t.descPlaceholder}
                  rows={3}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 focus:border-blue-500 dark:focus:border-blue-500 focus:bg-white dark:focus:bg-[#121824] text-xs md:text-sm font-medium text-slate-900 dark:text-white transition-all outline-none resize-none leading-relaxed"
                />
              </div>

              {/* ================= DELIVERABLES COMBOBOX SECTION ================= */}
              <div data-tour="postjob-deliverables" className="space-y-1.5 relative" ref={deliverablesComboboxRef}>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.deliverablesLabel} <span className="text-rose-500">*</span>{help('deliverables', t.deliverablesLabel)}
                  </label>
                  <span className="text-xs font-bold text-slate-400">
                    {t.deliverablesCount}: <strong className="text-indigo-600 dark:text-indigo-400 font-extrabold">{deliverables.length}</strong>
                  </span>
                </div>

                {/* Combobox Main Input Box with Selected Deliverable Chips */}
                <div 
                  onClick={() => setIsDeliverablesOpen(true)}
                  className={`p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border transition-all cursor-text flex flex-wrap items-center gap-2 min-h-[46px] ${
                    isDeliverablesOpen 
                      ? 'border-indigo-500 ring-2 ring-indigo-500/20 bg-white dark:bg-[#121824]' 
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                  }`}
                >
                  {/* Selected Deliverable chips */}
                  {deliverables.map((item, idx) => (
                    <span 
                      key={idx} 
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 dark:bg-indigo-900/25 text-indigo-700 dark:text-indigo-300 text-xs font-bold rounded-lg border border-indigo-200/60 dark:border-indigo-800/60 transition-all hover:bg-indigo-100/60"
                    >
                      <PackageCheck className="w-3.5 h-3.5 opacity-80 text-indigo-600 dark:text-indigo-400" />
                      <span className="max-w-[280px] truncate">{item}</span>
                      <button 
                        type="button" 
                        onClick={(e) => {
                          e.stopPropagation();
                          removeDeliverable(idx);
                        }}
                        className="text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-200 cursor-pointer p-0.5 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}

                  {/* Integrated Search / Type Input */}
                  <div className="flex-1 min-w-[160px] flex items-center gap-2 px-1">
                    <Search className="w-4 h-4 text-slate-400 shrink-0" />
                    <input 
                      ref={deliverableInputRef}
                      type="text"
                      maxLength={200}
                      aria-label={t.deliverablesLabel}
                      value={newDeliverable}
                      onChange={(e) => {
                        setNewDeliverable(e.target.value);
                        if (!isDeliverablesOpen) setIsDeliverablesOpen(true);
                      }}
                      onFocus={() => setIsDeliverablesOpen(true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomDeliverable();
                        } else if (e.key === 'Escape') {
                          setIsDeliverablesOpen(false);
                        }
                      }}
                      placeholder={deliverables.length === 0 ? t.deliverablesComboboxPlaceholder : (isVN ? "Gõ thêm sản phẩm bàn giao..." : "Add more deliverables...")}
                      className="w-full text-sm font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none placeholder-slate-400"
                    />
                  </div>

                  {/* Dropdown indicator button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsDeliverablesOpen(!isDeliverablesOpen);
                    }}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-md transition-transform"
                  >
                    <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isDeliverablesOpen ? 'rotate-180 text-indigo-600' : ''}`} />
                  </button>
                </div>

                {/* Combobox Dropdown Menu */}
                <AnimatePresence>
                  {isDeliverablesOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 right-0 top-[102%] z-50 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-3.5 space-y-3"
                    >
                      {/* Category filter pills inside dropdown */}
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                        {[
                          { id: 'All', label: 'Tất cả' },
                          { id: 'Design', label: 'Design & UI' },
                          { id: 'Frontend', label: 'Frontend & Code' },
                          { id: 'Web3', label: 'Smart Contract' },
                          { id: 'Backend', label: 'Backend API' },
                          { id: 'Docs', label: 'Tài liệu' }
                        ].map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setSelectedDeliverableCategory(cat.id as typeof selectedDeliverableCategory)}
                            className={`px-3 py-1 rounded-lg text-xs font-extrabold shrink-0 transition-all cursor-pointer ${
                              selectedDeliverableCategory === cat.id
                                ? 'bg-indigo-600 text-white shadow-2xs'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>

                      {/* Always-visible way to add a deliverable that is not in the catalog */}
                      {!newDeliverable.trim() && (
                        <button
                          type="button"
                          onClick={() => deliverableInputRef.current?.focus()}
                          className="w-full p-2.5 rounded-xl border border-dashed border-indigo-300 dark:border-indigo-800 flex items-center gap-2 text-xs md:text-sm font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/40 transition-colors cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>{t.deliverablesCustom}</span>
                        </button>
                      )}

                      {/* Custom Deliverable creation row if user typed non-existing */}
                      {newDeliverable.trim() && !isExactDeliverableMatch && (
                        <div 
                          onClick={() => handleAddCustomDeliverable()}
                          className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/50 flex items-center justify-between text-xs md:text-sm font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer hover:bg-indigo-100/70 transition-all"
                        >
                          <div className="flex items-center gap-2">
                            <Plus className="w-4 h-4" />
                            <span>{isVN ? `Thêm sản phẩm bàn giao mới: "${newDeliverable.trim()}"` : `Add custom deliverable: "${newDeliverable.trim()}"`}</span>
                          </div>
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-indigo-600 text-white">
                            Enter ↵
                          </span>
                        </div>
                      )}

                      {/* Filtered Deliverables choices list */}
                      <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                        {filteredDeliverableCatalog.map((item) => {
                          const isSelected = deliverables.includes(item.name);
                          return (
                            <button
                              key={item.name}
                              type="button"
                              onClick={() => toggleDeliverable(item.name)}
                              className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left text-xs md:text-sm font-bold transition-all cursor-pointer border ${
                                isSelected 
                                  ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-400 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-extrabold' 
                                  : 'bg-slate-50 dark:bg-slate-900/30 border-slate-100 dark:border-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-indigo-300 hover:bg-white dark:hover:bg-[#1a2333]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 truncate pr-2">
                                <PackageCheck className={`w-4 h-4 shrink-0 ${isSelected ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
                                <span className="truncate">{item.name}</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-200/60 dark:bg-slate-800 text-slate-500 font-medium">
                                  {item.category}
                                </span>
                                <div className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                                  isSelected 
                                    ? 'bg-indigo-600 text-white' 
                                    : 'border border-slate-300 dark:border-slate-700'
                                }`}>
                                  {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                                </div>
                              </div>
                            </button>
                          );
                        })}

                        {filteredDeliverableCatalog.length === 0 && !newDeliverable.trim() && (
                          <div className="py-4 text-center text-xs text-slate-400">
                            {isVN ? "Không tìm thấy sản phẩm bàn giao phù hợp." : "No matching deliverables found."}
                          </div>
                        )}
                      </div>

                      {/* Dropdown footer quick hint */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-400">
                        <span>{isVN ? "Bấm để chọn / bỏ chọn mục bàn giao" : "Click to select / unselect deliverables"}</span>
                        <button
                          type="button"
                          onClick={() => setIsDeliverablesOpen(false)}
                          className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          {isVN ? "Xong (Đóng)" : "Done"}
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                <p className="text-xs text-slate-400">{t.deliverablesHint}</p>
              </div>

              {/* Target Audience */}
              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                  {t.targetAudienceLabel}{help('targetAudience', t.targetAudienceLabel)}
                </label>
                <input 
                  type="text"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  placeholder={t.targetAudiencePlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs md:text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                />
              </div>

              {/* ================= FILE UPLOAD ZONE (DRAG & DROP + CLICK) ================= */}
              <div data-tour="postjob-files" className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.attachmentsLabel}
                  </label>
                  <span className="text-xs font-bold text-slate-400">
                    {attachments.length} {isVN ? "tệp đã tải lên" : "files attached"}
                  </span>
                </div>

                {/* Hidden File Input */}
                <input 
                  type="file"
                  ref={fileInputRef}
                  multiple
                  onChange={(e) => handleFiles(e.target.files)}
                  className="hidden"
                  accept={ATTACH_ACCEPT}
                />

                {/* Drag & Drop Box */}
                <div 
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`${t.dropzoneText} ${t.dropzoneSub}`}
                  className={`p-4 rounded-2xl border-2 border-dashed transition-all cursor-pointer text-center space-y-1.5 ${
                    isDraggingFile
                      ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/40 scale-[1.01]'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/30 hover:border-blue-400 hover:bg-slate-50 dark:hover:bg-slate-900/50'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center">
                    <UploadCloud className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs md:text-sm font-bold text-slate-800 dark:text-slate-200">
                      {t.dropzoneText}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {t.dropzoneSub}
                    </p>
                  </div>
                </div>

                {/* Uploaded Files list: one scan-status chip per file */}
                {attachments.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {attachments.map((file) => {
                      let FileIcon = FileText;
                      if (file.name.endsWith('.zip')) FileIcon = FileSpreadsheet;
                      else if (file.name.match(/\.(png|jpg|jpeg|webp)$/i)) FileIcon = FileImage;
                      else if (file.name.endsWith('.docx')) FileIcon = FileCode2;

                      const stuck = file.stuck && file.status === 'pending';
                      const amber = 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400';
                      const chip =
                        file.status === 'clean' && file.moderation === 'pending'
                          ? { label: t.moderationPending, cls: amber, Icon: Loader2, spin: true }
                        : file.status === 'clean'
                          ? { label: t.scanClean, cls: 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400', Icon: ShieldCheck, spin: false }
                          : file.status === 'rejected'
                            ? { label: t.scanRejected, cls: 'bg-rose-50 dark:bg-rose-900/20 text-rose-600 dark:text-rose-400', Icon: AlertCircle, spin: false }
                            : file.error && !file.id
                              ? { label: t.uploadFailed, cls: 'bg-rose-50 dark:bg-rose-900/20 text-rose-600 dark:text-rose-400', Icon: AlertCircle, spin: false }
                              : file.error || stuck
                                ? { label: t.scanStuck, cls: amber, Icon: AlertCircle, spin: false }
                              : { label: file.uploading ? t.scanUploading : t.scanScanning, cls: amber, Icon: Loader2, spin: true };
                      const note =
                        file.status === 'rejected' ? rejectReasonText(file.reason, lang)
                          : stuck ? t.stuckHint
                            : file.status === 'pending' ? file.error : undefined;

                      return (
                        <div
                          key={file.key}
                          className={`flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border text-xs font-bold ${
                            file.status === 'rejected' || stuck || (file.error && !file.id)
                              ? 'border-rose-200 dark:border-rose-900/50'
                              : 'border-slate-200/80 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 truncate pr-2">
                            {file.status !== 'rejected' && file.preview ? (
                              <img src={file.preview} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                            ) : file.status === 'clean' && file.moderation === 'approved' && file.id && jobId && !!file.mime?.startsWith('image/') ? (
                              <AttachmentThumb jobId={jobId} id={file.id} mime={file.mime!} />
                            ) : (
                              <div className="w-7 h-7 rounded-lg bg-blue-100/70 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                                <FileIcon className="w-4 h-4" />
                              </div>
                            )}
                            {/* Live region: scan results (especially a rejection) are announced with the file name. */}
                            <div className="truncate" role="status" aria-live="polite" aria-atomic="true">
                              <p className="truncate text-xs text-slate-800 dark:text-slate-200 font-bold">{file.name}</p>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                {file.size > 0 && <span className="text-[10px] text-slate-400">{formatBytes(file.size)}</span>}
                                <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase ${chip.cls}`}>
                                  <chip.Icon className={`w-3 h-3 ${chip.spin ? 'animate-spin motion-reduce:animate-none' : ''}`} />
                                  <span>{chip.label}</span>
                                </span>
                              </div>
                              {note && (
                                <p className="truncate text-[10px] font-bold text-rose-500 mt-0.5" title={note}>{note}</p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveAttachment(file);
                            }}
                            disabled={removing.includes(file.key)}
                            className="text-slate-400 hover:text-rose-500 p-1 rounded cursor-pointer shrink-0 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            title={t.removeFile}
                            aria-label={`${t.removeFile} ${file.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Figma link (U2): checked with the same rules as the server */}
              <div data-tour="postjob-figma" className="space-y-1.5">
                <label htmlFor="figma-url" className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                  {t.figmaLabel}
                </label>
                <input
                  id="figma-url"
                  type="url"
                  inputMode="url"
                  value={figmaUrl}
                  onChange={(e) => setFigmaUrl(e.target.value)}
                  onBlur={() => setFigmaTouched(true)}
                  placeholder="https://www.figma.com/design/…"
                  aria-invalid={!!figmaError}
                  aria-describedby={figmaError ? 'figma-url-error' : 'figma-url-hint'}
                  className={`w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border text-xs md:text-sm font-bold text-slate-900 dark:text-white outline-none ${
                    figmaError
                      ? 'border-rose-400 dark:border-rose-700 focus:border-rose-500'
                      : 'border-slate-200 dark:border-slate-800 focus:border-blue-500'
                  }`}
                />
                {figmaError ? (
                  <p id="figma-url-error" className="text-xs font-bold text-rose-500">{figmaError}</p>
                ) : (
                  <p id="figma-url-hint" className="text-xs text-slate-400">{t.figmaHint}</p>
                )}
              </div>

              {/* Actions */}
              {!edit && (
              <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800/60">
                <button 
                  type="button"
                  onClick={handlePrevStep}
                  className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{t.btnBack}</span>
                </button>
                <div className="flex items-center gap-2.5">
                  <button 
                    type="button"
                    onClick={handleSaveDraft}
                    className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all"
                  >
                    {t.btnSaveDraft}
                  </button>
                  <button 
                    type="button"
                    onClick={handleNextStep}
                    className="px-7 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs md:text-sm font-extrabold rounded-xl shadow-md shadow-blue-600/10 cursor-pointer hover:shadow-blue-600/20 active:scale-98 transition-all flex items-center gap-2"
                  >
                    <span>{t.btnContinue}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
              )}
            </div>

            {/* Right Guide */}
            <div className="space-y-3.5 text-left">
              <div data-tour="postjob-ai-assist" className="bg-white dark:bg-[#121824] border border-blue-200/70 dark:border-blue-900/40 rounded-2xl p-5 space-y-2.5 shadow-2xs">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden />
                  <span>{t.aiAssistTitle}</span>
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{assistReady ? t.aiAssistDesc : t.aiAssistNeeds}</p>
                <div className="flex justify-start">
                  <AiOptimizeButton
                    lang={lang}
                    action="job_smart_assist"
                    buttonRef={assistBtn}
                    text={assistReady ? assistInput({ title: jobTitle, category, projectType, level, skills, description, deliverables, targetAudience, effortDays, durationDays }) : ''}
                    onApply={(raw) => showReview('assist', raw)}
                    labels={{ idle: t.aiAssistBtn, running: t.aiAssistRunning, title: t.aiAssistConfirm, failed: t.aiAssistFailed, note: t.aiAssistNote }}
                  />
                </div>
              </div>
              <div className="bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-5 space-y-3 shadow-2xs">
                <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <Lightbulb className="w-4 h-4 text-amber-500" />
                  <span>Mẹo viết yêu cầu rõ ràng</span>
                </h4>
                <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
                  <p>• Liệt kê định dạng tệp cần nhận khi nghiệm thu (Figma, GitHub repo...).</p>
                  <p>• Đính kèm link tham khảo website/app phong cách bạn thích.</p>
                  <p>• Xác định các mốc duyệt bản thảo (Wireframe ➔ UI ➔ Final).</p>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ==================== STEP 3: NGÂN SÁCH & THỜI GIAN (BUDGET & TIMELINE) ==================== */}
        {(activeStep === 3 || edit) && (
          <motion.div
            id="job-step-3"
            data-tour={edit ? undefined : 'postjob-step-3'}
            key="step-3-budget"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-4"
          >
            {/* Left 2 Cols: Form */}
            <div className="lg:col-span-2 bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-5 md:p-6 space-y-4 shadow-2xs text-left">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/60">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                  <h2 className="text-base font-extrabold font-heading text-slate-900 dark:text-white">
                    {t.step3Title}
                  </h2>
                </div>
                <span className="text-xs text-slate-400 font-bold">{t.step3Desc}</span>
              </div>

              {/* Pricing Type & Currency */}
              <div data-tour="postjob-budget" className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    {t.pricingTypeLabel}{help('budget', t.pricingTypeLabel)}
                  </label>
                  <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800" title={t.currencyLabel}>
                    <span className="px-3 py-1 rounded-lg text-xs font-extrabold bg-blue-600 text-white shadow-2xs">VND</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div 
                    onClick={() => setPricingType('range')}
                    className={`p-3 rounded-xl border cursor-pointer transition-all ${
                      pricingType === 'range' 
                        ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20 ring-1 ring-blue-500/30' 
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs md:text-sm font-extrabold text-slate-900 dark:text-white">{t.rangePricing}</p>
                    <p className="text-xs text-slate-400 mt-0.5">Freelancer chào giá linh hoạt trong khoảng</p>
                  </div>

                  <div 
                    onClick={() => setPricingType('fixed')}
                    className={`p-3 rounded-xl border cursor-pointer transition-all ${
                      pricingType === 'fixed' 
                        ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20 ring-1 ring-blue-500/30' 
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs md:text-sm font-extrabold text-slate-900 dark:text-white">{t.fixedPricing}</p>
                    <p className="text-xs text-slate-400 mt-0.5">Ngân sách cố định chính xác cho dự án</p>
                  </div>
                </div>

                {/* Effort: the AI budget is day rate x these work days (ADR-013) */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center">
                    <label htmlFor="effort-days" className="text-xs font-bold text-slate-500">{t.effortLabel}</label>
                    {help('effortDays', t.effortLabel)}
                  </div>
                  <div className="relative">
                    <input
                      id="effort-days"
                      type="number"
                      min={1}
                      max={365}
                      value={effortDays}
                      onChange={(e) => setEffortDays(e.target.value)}
                      className="w-full pl-3.5 pr-14 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-extrabold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">{t.days}</span>
                  </div>
                  <p className="text-xs text-slate-400">{t.effortHint}</p>
                </div>

                {/* Inputs for budget */}
                {pricingType === 'range' ? (
                  <div className="grid grid-cols-2 gap-3.5 pt-1">
                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-slate-500">{t.budgetMinLabel}</span>
                      <MoneyInput value={budgetMin} onChange={setBudgetMin} ariaLabel={t.budgetMinLabel} placeholder={isVN ? 'VD: 5.000.000' : 'e.g. 5.000.000'} />
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-slate-500">{t.budgetMaxLabel}</span>
                      <MoneyInput value={budgetMax} onChange={setBudgetMax} ariaLabel={t.budgetMaxLabel} placeholder={isVN ? 'VD: 10.000.000' : 'e.g. 10.000.000'} />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5 pt-1">
                    <span className="text-xs font-bold text-slate-500">{t.fixedBudgetLabel}</span>
                    <MoneyInput value={fixedBudget} onChange={setFixedBudget} ariaLabel={t.fixedBudgetLabel} placeholder={isVN ? 'VD: 8.000.000' : 'e.g. 8.000.000'} />
                  </div>
                )}

                {aiBudget ? (
                  <div className="p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                      <div className="text-xs space-y-0.5">
                        <p className="font-extrabold text-slate-900 dark:text-white">
                          {t.aiBudgetTitle}: {groupVND(aiBudget.p25)} – {groupVND(aiBudget.p75)} VND
                          <span className="font-bold text-slate-500 dark:text-slate-400"> · {t.aiBudgetMid} {groupVND(aiBudget.p50)} VND</span>
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 font-medium leading-relaxed">{aiBasisText(aiBudget)}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => fillAIBudget(aiBudget)}
                      className="shrink-0 px-3 py-2 rounded-lg text-xs font-extrabold text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900/50 hover:bg-blue-50 dark:hover:bg-blue-900/30 cursor-pointer transition-all"
                    >
                      {t.aiBudgetReuse}
                    </button>
                  </div>
                ) : budgetAI.isFetching ? (
                  <p className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {t.aiBudgetLoading}
                  </p>
                ) : budgetAI.isError ? (
                  <p className="text-xs font-medium text-slate-400">{t.aiBudgetError}</p>
                ) : null}
              </div>

              {/* Timeline & Duration */}
              <div data-tour="postjob-timeline" className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.durationLabel}{help('durationDays', t.durationLabel)}
                  </label>
                  <div className="relative">
                    <input 
                      type="number"
                      value={durationDays}
                      onChange={(e) => {
                        setDurationDays(e.target.value);
                        const days = Number(e.target.value);
                        if (!deadlineTouched && Number.isInteger(days) && days >= 1 && days <= 365) {
                          setDeadlineDate(addDays(vnToday(new Date()), days));
                        }
                      }}
                      className="w-full pl-3.5 pr-14 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-extrabold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">{t.days}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.deadlineLabel}{help('deadline', t.deadlineLabel)}
                  </label>
                  <div className="relative">
                    <input 
                      type="date"
                      value={deadlineDate}
                      onChange={(e) => {
                        setDeadlineDate(e.target.value);
                        setDeadlineTouched(true);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>
              {(() => {
                const warns = deadlineWarnings({ effortDays: effort, durationDays: daysOrUndefined(durationDays), deadline: deadlineDate, today: vnToday(new Date()) });
                if (warns.length === 0) {
                  return effort !== undefined && <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.effortTime(effort)}</p>;
                }
                const text = {
                  past_or_today: t.deadlinePast,
                  too_far: t.deadlineTooFar,
                  shorter_than_effort: t.deadlineShort(effort ?? 0),
                  duration_below_effort: t.effortTooShort(effort ?? 0),
                };
                return (
                  <ul role="status" className="space-y-1">
                    {warns.map((w) => <li key={w} className="text-xs font-bold text-amber-600 dark:text-amber-400">{text[w]}</li>)}
                  </ul>
                );
              })()}

              {/* Escrow Guarantee Card */}
              <div data-tour="postjob-escrow" className="p-3 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/30 flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <p className="font-extrabold text-emerald-800 dark:text-emerald-300 text-xs md:text-sm">{t.escrowGuarantee}</p>
                  <p className="text-emerald-700/80 dark:text-emerald-400/80 text-xs font-medium leading-relaxed mt-0.5">
                    {t.escrowDesc}
                  </p>
                </div>
              </div>

              {/* Actions */}
              {!edit && (
              <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800/60">
                <button 
                  type="button"
                  onClick={handlePrevStep}
                  className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{t.btnBack}</span>
                </button>
                <div className="flex items-center gap-2.5">
                  <button 
                    type="button"
                    onClick={handleSaveDraft}
                    className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all"
                  >
                    {t.btnSaveDraft}
                  </button>
                  <button 
                    type="button"
                    onClick={handleNextStep}
                    className="px-7 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs md:text-sm font-extrabold rounded-xl shadow-md shadow-blue-600/10 cursor-pointer hover:shadow-blue-600/20 active:scale-98 transition-all flex items-center gap-2"
                  >
                    <span>{t.btnContinue} (Khảo sát AI)</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
              )}
            </div>

            {/* Right Cost Summary Info */}
            <div className="space-y-3.5 text-left">
              <div data-tour="postjob-summary" className="bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-5 space-y-3.5 shadow-2xs">
                <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                  Tóm tắt Ký quỹ (Escrow)
                </h4>
                <div className="space-y-2.5 text-xs md:text-sm">
                  <div className="flex justify-between text-slate-500 font-medium text-xs">
                    <span>{isVN ? 'Ngân sách dự kiến' : 'Planned budget'}</span>
                    <span className="font-bold text-slate-900 dark:text-white text-right">
                      {budgetText}
                    </span>
                  </div>
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex justify-between gap-3 font-extrabold text-slate-900 dark:text-white text-sm">
                    <span>{t.escrowOnAccept}</span>
                    <span className="text-blue-600 dark:text-blue-400 text-right">
                      {t.escrowOnAcceptValue}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ==================== STEP 4: AI SUGGEST GIÁ CHO JOB (CLIENT) ==================== */}
        {activeStep === 4 && (
          <motion.div
            key="step-4-ai-suggest"
            data-tour="postjob-step-4"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-4 text-left"
          >
            {/* Top Analysis Banner */}
            <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 rounded-2xl p-4 md:p-5 text-white shadow-md relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-3.5">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-extrabold">
                  {aiBudget ? <Sparkles className="w-4 h-4 text-amber-300" /> : <FlaskConical className="w-4 h-4 text-amber-300" />}
                  <span>{aiBudget ? t.aiBadge : t.demoBadge}</span>
                </div>
                <h2 className="text-lg md:text-xl font-extrabold font-heading tracking-tight">
                  {t.step4Title}
                </h2>
                <p className="text-xs md:text-sm text-white/80 font-medium">
                  {aiBudget ? t.step4DescAI : t.step4Desc}
                </p>
              </div>

              <div className="flex items-center gap-3.5 bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-xl border border-white/20 self-start md:self-auto">
                <div className="text-center px-2">
                  <p className="text-[10px] text-white/70 font-bold uppercase">{t.yourBudget}</p>
                  <p className="text-lg font-extrabold text-amber-300">{budgetText}</p>
                </div>
              </div>
            </div>

            {/* Core 3 Tiers Comparison Grid */}
            <div data-tour="postjob-tiers" className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {/* Tier 1: Economy */}
              <div 
                onClick={() => pickTier('economy')}
                className={`bg-white dark:bg-[#121824] rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between ${
                  aiPriceTier === 'economy' 
                    ? 'border-blue-500 shadow-sm ring-2 ring-blue-500/20' 
                    : 'border-slate-200/70 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">{t.tierEconomy}</span>
                    {aiPriceTier === 'economy' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                  </div>
                  <div className="text-2xl font-extrabold font-heading text-slate-900 dark:text-white">
                    {tierText(tiers.economy)} <span className="text-sm font-bold text-slate-400">VND</span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium leading-relaxed">
                    {t.tierEconomyDesc}
                  </p>
                </div>
                <div className="pt-2.5 mt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                  <p>{aiBudget ? t.tierEconomyRuleAI[ruleIdx] : t.tierEconomyRule}</p>
                </div>
              </div>

              {/* Tier 2: Recommended (AI Optimal) */}
              <div 
                onClick={() => pickTier('recommended')}
                className={`bg-white dark:bg-[#121824] rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between relative ${
                  aiPriceTier === 'recommended' 
                    ? 'border-blue-600 shadow-md ring-2 ring-blue-500/20' 
                    : 'border-slate-200/70 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-extrabold text-blue-600 dark:text-blue-400 uppercase tracking-wider flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t.tierRecommended}</span>
                    </span>
                    {aiPriceTier === 'recommended' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                  </div>
                  <div className="text-2xl font-extrabold font-heading text-slate-900 dark:text-white">
                    {tierText(tiers.recommended)} <span className="text-sm font-bold text-slate-400">VND</span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium leading-relaxed">
                    {aiBudget ? t.tierRecommendedDescAI : t.tierRecommendedDesc}
                  </p>
                </div>
                <div className="pt-2.5 mt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                  <p>{aiBudget ? t.tierRecommendedRuleAI[ruleIdx] : t.tierRecommendedRule}</p>
                </div>
              </div>

              {/* Tier 3: Premium */}
              <div 
                onClick={() => pickTier('premium')}
                className={`bg-white dark:bg-[#121824] rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between ${
                  aiPriceTier === 'premium' 
                    ? 'border-blue-500 shadow-sm ring-2 ring-blue-500/20' 
                    : 'border-slate-200/70 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">{t.tierPremium}</span>
                    {aiPriceTier === 'premium' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                  </div>
                  <div className="text-2xl font-extrabold font-heading text-slate-900 dark:text-white">
                    {tierText(tiers.premium)} <span className="text-sm font-bold text-slate-400">VND</span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium leading-relaxed">
                    {t.tierPremiumDesc}
                  </p>
                </div>
                <div className="pt-2.5 mt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                  <p>{aiBudget ? t.tierPremiumRuleAI[ruleIdx] : t.tierPremiumRule}</p>
                </div>
              </div>
            </div>

            {/* Fine Tuning Slider & AI Cost Drivers Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Slider tuning */}
              <div data-tour="postjob-tune" className="bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800 rounded-2xl p-4 space-y-3.5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-blue-600" />
                    <h3 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                      {t.selectedTier}
                    </h3>
                  </div>
                  <span className="text-base font-extrabold text-blue-600 dark:text-blue-400">
                    {groupVND(Math.round(price))} VND
                  </span>
                </div>

                <input
                  type="range"
                  min={sliderMin}
                  max={sliderMax}
                  step={10_000}
                  value={price}
                  aria-label={t.selectedTier}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSliderPrice(val);
                    setAiPriceTier(tierOf(val));
                    setAppliedAISuggestion(false);
                  }}
                  className="w-full accent-blue-600 cursor-pointer h-2 bg-slate-100 dark:bg-slate-800 rounded-lg"
                />

                <div className="flex justify-between text-xs font-bold text-slate-400">
                  <span>{groupVND(sliderMin)} ({t.sliderLow})</span>
                  <span>{groupVND(Math.round(aiBudget ? aiBudget.p50 : tierMid(tiers.recommended)))} ({t.sliderMid})</span>
                  <span>{groupVND(sliderMax)} ({t.sliderHigh})</span>
                </div>

                <button
                  type="button"
                  onClick={handleApplyAISuggestion}
                  className={`w-full py-3 rounded-xl text-xs md:text-sm font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-2xs ${
                    appliedAISuggestion 
                      ? 'bg-emerald-600 text-white' 
                      : 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 hover:bg-blue-100'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{appliedAISuggestion ? `✓ ${t.appliedLabel}: ${budgetText}` : t.btnApplyAI}</span>
                </button>
              </div>

              {/* Factors */}
              <div data-tour="postjob-factors" className="bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-2xs">
                <h3 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                  {t.aiFactorsTitle}
                </h3>
                <p className="text-xs md:text-sm font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
                  {aiBudget ? t.estimateNoteAI : t.estimateNote}
                </p>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-200/70 dark:border-slate-800/60">
              <button 
                type="button"
                onClick={handlePrevStep}
                className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t.btnBack}</span>
              </button>
              <div className="flex items-center gap-2.5">
                <button 
                  type="button"
                  onClick={handleSaveDraft}
                  className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all"
                >
                  {t.btnSaveDraft}
                </button>
                <button 
                  type="button"
                  onClick={handleNextStep}
                  className="px-7 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs md:text-sm font-extrabold rounded-xl shadow-md shadow-blue-600/10 cursor-pointer hover:shadow-blue-600/20 active:scale-98 transition-all flex items-center gap-2"
                >
                  <span>{t.btnContinue} (Sang bước Xem trước)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {/* ==================== STEP 5: XEM TRƯỚC & ĐĂNG (PREVIEW & PUBLISH) ==================== */}
        {activeStep === 5 && (
          <motion.div
            key="step-5-preview"
            data-tour="postjob-step-5"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-4 text-left max-w-4xl mx-auto"
          >
            {/* Published Job Preview Mockup Card */}
            <div data-tour="postjob-preview" className="bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 md:p-6 space-y-4 shadow-md relative overflow-hidden">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-3.5 pb-3.5 border-b border-slate-100 dark:border-slate-800">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold uppercase bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                      {optionLabel(CATEGORY_OPTIONS, category)}
                    </span>
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold uppercase bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                      Escrow Protected
                    </span>
                    <span className="text-xs font-bold text-slate-400">• {projectType === 'one_time' ? t.typeOnce : t.typeLong}</span>
                  </div>
                  <h3 className="text-lg md:text-xl font-extrabold font-heading text-slate-900 dark:text-white leading-snug">
                    {jobTitle}
                  </h3>
                  <p className="text-xs md:text-sm font-bold text-slate-500">
                    {isVN ? 'Cấp độ' : 'Level'}: <span className="text-blue-600 dark:text-blue-400">{optionLabel(LEVEL_OPTIONS, level)}</span>
                  </p>
                </div>

                <div className="bg-slate-50 dark:bg-slate-900/60 p-3.5 rounded-xl border border-slate-200/70 dark:border-slate-800 shrink-0 text-left md:text-right">
                  <p className="text-xs font-bold text-slate-400 uppercase">Ngân sách dự án</p>
                  <p className="text-lg font-extrabold text-blue-600 dark:text-blue-400 font-heading">
                    {budgetText}
                  </p>
                  <p className="text-xs font-bold text-slate-500 mt-0.5">Thời hạn: {durationDays} {t.days}</p>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">Mô tả công việc</h4>
                <p className="text-xs md:text-sm text-slate-700 dark:text-slate-300 font-medium leading-relaxed whitespace-pre-line">
                  {description}
                </p>
              </div>

              {/* Skills */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">Kỹ năng yêu cầu</h4>
                <div className="flex flex-wrap gap-2">
                  {skills.map((skill) => (
                    <span 
                      key={skill}
                      className="px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg text-xs font-bold"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              {/* Deliverables */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">Sản phẩm bàn giao</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {deliverables.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs md:text-sm font-bold text-slate-700 dark:text-slate-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="truncate">{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Attachments preview: freelancers only ever see clean files */}
              {cleanFiles.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <h4 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">Tài liệu đính kèm ({cleanFiles.length})</h4>
                  <div className="flex flex-wrap gap-2">
                    {cleanFiles.map((file) => (
                      <span key={file.key} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300">
                        <Paperclip className="w-3.5 h-3.5 text-blue-500" />
                        <span>{file.name} ({formatBytes(file.size)})</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Terms confirmation */}
            <div data-tour="postjob-terms" className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
              <input 
                type="checkbox"
                id="terms-check"
                checked={agreedTerms}
                onChange={(e) => setAgreedTerms(e.target.checked)}
                className="mt-0.5 w-4 h-4 text-blue-600 rounded focus:ring-blue-500 cursor-pointer"
              />
              <label htmlFor="terms-check" className="text-xs md:text-sm font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                {t.termsLabel}
              </label>
            </div>

            {/* Actions */}
            <div data-tour="postjob-publish" className="flex items-center justify-between pt-4 border-t border-slate-200/70 dark:border-slate-800/60">
              <button 
                type="button"
                onClick={handlePrevStep}
                className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t.btnBack}</span>
              </button>
              <div className="flex items-center gap-2.5">
                <button 
                  type="button"
                  onClick={handleSaveDraft}
                  className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all"
                >
                  {t.btnSaveDraft}
                </button>
                <button 
                  type="button"
                  onClick={handlePublishJob}
                  disabled={isSubmitting}
                  className="px-7 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs md:text-sm font-extrabold rounded-xl shadow-lg shadow-blue-600/20 cursor-pointer hover:shadow-blue-600/30 active:scale-98 transition-all flex items-center gap-2 disabled:opacity-75"
                >
                  <Zap className={`w-4 h-4 ${isSubmitting ? 'animate-bounce' : ''}`} />
                  <span>{isSubmitting ? "Đang phát hành..." : t.btnPublish}</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}

      </StepFrame>
    </div>
  );
}
