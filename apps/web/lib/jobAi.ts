// AI Smart Assist / Job Import output and how picked suggestions reach the wizard (ADR-059).
// Pure: parse the JSON ai-service returned (it already validated it; this guard keeps a bad
// reply from crashing the form), turn it into review rows, and build the form patch from what
// the user ticked. Nothing is applied unless ticked (D9); a field the user filled changes only
// with replace (D12); lists (deliverables, skills) merge instead of replacing.
import { addDays, type JobCategory, type JobLevel, type ProjectType } from './jobs';

export type AiStatus = 'found' | 'inferred' | 'unclear';

export interface AiField<T> {
  value: T | null;
  status: AiStatus;
  reason: string;
}

export interface AiDeliverable {
  name: string;
  explanation: string;
  expected_result: string;
  status: AiStatus;
}

export interface JobAiOutput {
  title?: AiField<string>;
  category?: AiField<JobCategory>;
  project_type?: AiField<ProjectType>;
  description?: AiField<string>;
  budget_min_vnd?: AiField<number>;
  budget_max_vnd?: AiField<number>;
  nda_required?: AiField<boolean>;
  level?: AiField<JobLevel>;
  skills?: AiField<string[]>;
  deliverables: AiDeliverable[];
  target_audience?: AiField<string>;
  effort_days?: AiField<number>;
  duration_days?: AiField<number>;
  missing: string[];
}

export const MAX_DELIVERABLES = 10;
export const MAX_SKILLS = 15;
const STATUSES: readonly string[] = ['found', 'inferred', 'unclear'];
const CATEGORIES: readonly string[] = ['design', 'programming', 'blockchain', 'writing', 'marketing', 'music'];
const LEVELS: readonly string[] = ['beginner', 'intermediate', 'expert'];
const TYPES: readonly string[] = ['one_time', 'long_term'];

type Check = (v: unknown) => boolean;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str: Check = (v) => typeof v === 'string';
const oneOf = (xs: readonly string[]): Check => (v) => typeof v === 'string' && xs.includes(v);
const int = (lo: number, hi: number): Check => (v) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const strList: Check = (v) => Array.isArray(v) && v.every(str);

const FIELDS: Record<string, Check> = {
  title: str, category: oneOf(CATEGORIES), project_type: oneOf(TYPES), description: str,
  budget_min_vnd: int(0, Number.MAX_SAFE_INTEGER), budget_max_vnd: int(0, Number.MAX_SAFE_INTEGER),
  nda_required: (v) => typeof v === 'boolean', level: oneOf(LEVELS), skills: strList,
  target_audience: str, effort_days: int(1, 365), duration_days: int(1, 365),
};

/** The output of a succeeded generation, or null when it is not the ADR-059 shape. */
export function parseJobAiOutput(raw: string): JobAiOutput | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(data)) return null;
  // Per-field actions (skills) send no deliverables / missing: treat them as empty.
  data.deliverables ??= [];
  data.missing ??= [];
  if (!strList(data.missing) || !Array.isArray(data.deliverables)) return null;
  if (data.deliverables.length > MAX_DELIVERABLES) return null;
  for (const d of data.deliverables) {
    if (!isObj(d) || !str(d.name) || !str(d.explanation) || !str(d.expected_result) || !oneOf(STATUSES)(d.status)) return null;
  }
  for (const [k, check] of Object.entries(FIELDS)) {
    const f = data[k];
    if (f === undefined) continue;
    if (!isObj(f) || !oneOf(STATUSES)(f.status) || !str(f.reason)) return null;
    if (f.value !== null && !check(f.value)) return null;
  }
  return data as unknown as JobAiOutput;
}

/** One reviewable suggestion. value null = nothing to apply, shown as "needs confirming". */
export type RowKey =
  | 'title' | 'category' | 'project_type' | 'description' | 'budget' | 'nda' | 'level' | 'skills'
  | 'target_audience' | 'effort_days' | 'duration_days' | `deliverable:${number}`;

export interface Row {
  key: RowKey;
  value: string | number | string[] | [number | null, number | null] | boolean | null;
  status: AiStatus;
  reason: string;
  /** Deliverables only. */
  explanation?: string;
  expected?: string;
}

const ORDER = ['title', 'category', 'project_type', 'level', 'skills', 'description', 'target_audience', 'effort_days', 'duration_days'] as const;

export function buildRows(o: JobAiOutput): Row[] {
  const rows: Row[] = [];
  for (const k of ORDER) {
    const f = o[k];
    if (f) rows.push({ key: k, value: f.value, status: f.status, reason: f.reason });
  }
  const lo = o.budget_min_vnd, hi = o.budget_max_vnd;
  if (lo || hi) {
    const v: [number | null, number | null] = [lo?.value ?? null, hi?.value ?? null];
    const status: AiStatus = [lo?.status, hi?.status].includes('unclear') ? 'unclear' : lo?.status ?? hi?.status ?? 'unclear';
    rows.push({ key: 'budget', value: v[0] == null && v[1] == null ? null : v, status, reason: lo?.reason || hi?.reason || '' });
  }
  // Only a "yes" changes the form; "no NDA" is the wizard's default already.
  if (o.nda_required?.value === true) rows.push({ key: 'nda', value: true, status: o.nda_required.status, reason: o.nda_required.reason });
  o.deliverables.forEach((d, i) => rows.push({
    key: `deliverable:${i}`, value: d.name, status: d.status, reason: '', explanation: d.explanation, expected: d.expected_result,
  }));
  return rows;
}

/** Applicable when there is a value; an empty list or text counts as nothing. */
export const applicable = (r: Row) =>
  r.value !== null && r.value !== '' && !(Array.isArray(r.value) && r.value.every((x) => x === null || x === ''));

export interface Pick {
  key: RowKey;
  checked: boolean;
  /** The suggestion, possibly edited by the user. */
  value: Row['value'];
  /** Overwrite a field the user already filled (D12). */
  replace: boolean;
}

/** The wizard fields a suggestion can touch, as the wizard holds them. */
export interface WizardPatch {
  title?: string;
  category?: JobCategory;
  projectType?: ProjectType;
  level?: JobLevel;
  skills?: string[];
  description?: string;
  deliverables?: string[];
  targetAudience?: string;
  effortDays?: string;
  durationDays?: string;
  deadline?: string;
  budgetType?: 'range';
  budgetMin?: string;
  budgetMax?: string;
  visibility?: 'nda';
}

export interface ApplyContext {
  /** Fields the user has a value in (wizard defaults do not count). */
  filled: Partial<Record<RowKey, boolean>>;
  deliverables: string[];
  skills: string[];
  today: string;
  deadlineTouched: boolean;
}

function merge(base: string[], add: string[], max: number): string[] {
  const out = [...base];
  const seen = new Set(base.map((x) => x.trim().toLowerCase()));
  for (const raw of add) {
    const x = raw.trim();
    if (!x || seen.has(x.toLowerCase()) || out.length >= max) continue;
    seen.add(x.toLowerCase());
    out.push(x);
  }
  return out;
}

export function applyPicks(picks: Pick[], ctx: ApplyContext): WizardPatch {
  const p: WizardPatch = {};
  const newDeliverables: string[] = [];
  for (const k of picks) {
    if (!k.checked || k.value === null) continue;
    if (k.key.startsWith('deliverable:')) {
      newDeliverables.push(String(k.value));
      continue;
    }
    if (k.key === 'skills') {
      p.skills = merge(ctx.skills, k.value as string[], MAX_SKILLS);
      continue;
    }
    if (ctx.filled[k.key] && !k.replace) continue;
    switch (k.key) {
      case 'title': p.title = String(k.value); break;
      case 'category': p.category = k.value as JobCategory; break;
      case 'project_type': p.projectType = k.value as ProjectType; break;
      case 'level': p.level = k.value as JobLevel; break;
      case 'description': p.description = String(k.value); break;
      case 'target_audience': p.targetAudience = String(k.value); break;
      case 'effort_days': p.effortDays = String(k.value); break;
      case 'duration_days': {
        p.durationDays = String(k.value);
        if (!ctx.deadlineTouched) p.deadline = addDays(ctx.today, Number(k.value));
        break;
      }
      case 'budget': {
        const [lo, hi] = k.value as [number | null, number | null];
        p.budgetType = 'range';
        if (lo != null) p.budgetMin = String(lo);
        if (hi != null) p.budgetMax = String(hi);
        break;
      }
      case 'nda': p.visibility = 'nda'; break;
    }
  }
  if (newDeliverables.length) p.deliverables = merge(ctx.deliverables, newDeliverables, MAX_DELIVERABLES);
  return p;
}

/** The JSON Smart Assist reads: the form so far (no NDA text, no files). */
export function assistInput(f: {
  title: string; category: string; projectType: string; level: string; skills: string[]; description: string;
  deliverables: string[]; targetAudience: string; effortDays: string; durationDays: string;
}): string {
  const n = (s: string) => (s.trim() && Number.isFinite(Number(s)) ? Number(s) : null);
  return JSON.stringify({
    title: f.title.trim(), category: f.category, project_type: f.projectType, level: f.level, skills: f.skills,
    description: f.description.trim(), deliverables: f.deliverables, target_audience: f.targetAudience.trim(),
    effort_days: n(f.effortDays), duration_days: n(f.durationDays),
  });
}
