import { afterEach, describe, expect, it } from 'vitest';

import { clearJobDraft, jobDraftKey, loadJobDraft, saveJobDraft } from './jobDraft';
import type { WizardState } from './jobs';

const base: WizardState = {
  title: '', category: '', projectType: 'one_time', level: 'intermediate', skills: [], description: '',
  deliverables: [], targetAudience: '', figmaUrl: '', budgetType: 'range', budgetMin: '', budgetMax: '',
  fixedBudget: '', effortDays: '', durationDays: '14', deadline: '2026-10-29',
  visibility: 'public', summary: '', ndaPenalty: '', ndaExtraTerms: '', ndaMode: '', ndaTemplate: '', ndaArticles: [], ndaFileId: null,
};

describe('jobDraft (wizard input kept in this browser until the job is published)', () => {
  afterEach(() => localStorage.clear());

  it('keys drafts per account and per job', () => {
    expect(jobDraftKey('acc-1')).toBe('prova_job_draft:acc-1:new');
    expect(jobDraftKey('acc-1', 'j9')).toBe('prova_job_draft:acc-1:j9');
  });

  it('round-trips a draft and fills fields an older copy did not have', () => {
    const key = jobDraftKey('acc-1');
    const older: Partial<WizardState> = { ...base, title: 'Logo quán cà phê', skills: ['Figma'] };
    delete older.figmaUrl; // a copy saved before the field existed
    saveJobDraft(key, { v: 1, savedAt: Date.now(), step: 3, jobId: 'j1', wizard: older as WizardState });
    const d = loadJobDraft(key, base);
    expect(d?.step).toBe(3);
    expect(d?.jobId).toBe('j1');
    expect(d?.wizard).toEqual({ ...base, title: 'Logo quán cà phê', skills: ['Figma'] });
  });

  it('opens a draft saved before the NDA fields existed as public, keeping what was typed', () => {
    const key = jobDraftKey('acc-1');
    const old: Partial<WizardState> = { ...base, title: 'Logo quán cà phê' };
    for (const k of ['visibility', 'summary', 'ndaPenalty', 'ndaExtraTerms'] as const) delete old[k];
    saveJobDraft(key, { v: 1, savedAt: Date.now(), step: 2, jobId: null, wizard: old as WizardState });
    const d = loadJobDraft(key, base);
    expect(d?.wizard.visibility).toBe('public');
    expect(d?.wizard.title).toBe('Logo quán cà phê');
    expect(d?.wizard).toMatchObject({ summary: '', ndaPenalty: '', ndaExtraTerms: '' });
  });

  it('ignores corrupt, wrongly typed and month-old drafts', () => {
    const key = jobDraftKey('acc-1');
    localStorage.setItem(key, '{not json');
    expect(loadJobDraft(key, base)).toBeNull();

    saveJobDraft(key, { v: 1, savedAt: Date.now(), step: 9, jobId: null, wizard: { ...base, skills: 'Figma' as unknown as string[], title: 42 as unknown as string } });
    const d = loadJobDraft(key, base);
    expect(d?.wizard.skills).toEqual([]);
    expect(d?.wizard.title).toBe('');
    expect(d?.step).toBe(1);

    saveJobDraft(key, { v: 1, savedAt: Date.now() - 31 * 86_400_000, step: 2, jobId: null, wizard: base });
    expect(loadJobDraft(key, base)).toBeNull();
  });

  it('clears a draft', () => {
    const key = jobDraftKey('acc-1');
    saveJobDraft(key, { v: 1, savedAt: Date.now(), step: 1, jobId: null, wizard: base });
    clearJobDraft(key);
    expect(loadJobDraft(key, base)).toBeNull();
  });
});
