// The post-job wizard's input, kept in this browser so a reload or a dropped
// connection loses nothing. One draft per account and job; cleared on publish.
// localStorage only: never a token, and the server copy (Lưu nháp) still wins
// when it is newer.
import type { WizardState } from './jobs';

export interface JobDraft {
  v: 1;
  savedAt: number;
  step: number;
  /** Server draft already created for it, so a reload keeps updating the same job. */
  jobId: string | null;
  wizard: WizardState;
}

const MAX_AGE_MS = 30 * 86_400_000;

const isArticle = (x: unknown): boolean => {
  const a = x as { title?: unknown; body?: unknown; locked?: unknown } | null;
  return !!a && typeof a.title === 'string' && typeof a.body === 'string' && typeof a.locked === 'boolean';
};

export const jobDraftKey = (accountId: string | undefined, jobId?: string) =>
  `prova_job_draft:${accountId ?? 'anon'}:${jobId ?? 'new'}`;

/** The stored draft, every field type-checked against `base` (a bad field falls back to it), or null. */
export function loadJobDraft(key: string, base: WizardState): JobDraft | null {
  let d: Partial<JobDraft> | null;
  try {
    d = JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
  if (!d || d.v !== 1 || typeof d.savedAt !== 'number' || Date.now() - d.savedAt > MAX_AGE_MS || !d.wizard) return null;
  const raw = d.wizard as unknown as Record<string, unknown>;
  const wizard = { ...base } as unknown as Record<string, unknown>;
  for (const [k, fallback] of Object.entries(base)) {
    const value = raw[k];
    const ok =
      k === 'ndaArticles'
        ? Array.isArray(value) && value.every(isArticle)
        : k === 'ndaFileId'
          ? value === null || typeof value === 'string'
          : k === 'ndaMode'
            ? value === '' || value === 'template' || value === 'file'
            : Array.isArray(fallback)
              ? Array.isArray(value) && value.every((x) => typeof x === 'string')
              : typeof value === typeof fallback;
    if (ok) wizard[k] = value;
  }
  const step = Number.isInteger(d.step) && (d.step as number) >= 1 && (d.step as number) <= 5 ? (d.step as number) : 1;
  return { v: 1, savedAt: d.savedAt, step, jobId: typeof d.jobId === 'string' ? d.jobId : null, wizard: wizard as unknown as WizardState };
}

/** false when storage is blocked (private mode, quota): the form still works, just unsaved. */
export function saveJobDraft(key: string, draft: JobDraft): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearJobDraft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // storage blocked: nothing was saved either
  }
}
