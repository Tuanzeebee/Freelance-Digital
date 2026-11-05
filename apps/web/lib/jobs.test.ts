import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setAccessToken } from './api';
import { formatVND } from './format';
import {
  ATTACH_ACCEPT,
  IMPORTANT_FIELDS,
  fieldLabel,
  formatFieldValue,
  jobChanges,
  revisionsSince,
  type JobRevision,
  type Attachment,
  daysOrUndefined,
  type Job,
  demoPriceTiers,
  formatBudget,
  proposalDefaults,
  nudge,
  MIN_VND,
  MAX_VND,
  MAX_DAYS,
  formatDeadline,
  downloadAttachment,
  draftDescription,
  isAllowedAttachment,
  jobKeys,
  MAX_NDA_TERMS,
  MAX_SUMMARY,
  NDA_DISCLAIMER,
  matchFreelancers,
  normalizeFigmaUrl,
  rejectReasonText,
  toJobInput,
  priceVsBudget,
  MAX_INVITE_MESSAGE,
  MAX_INVITES_PER_CALL,
  useMyInvitations,
  type Proposal,
  sortApplicants,
  uploadAttachment,
  useAccessLogPages,
  useFitScores,
  useJobBudgetSuggestion,
  useJobMutations,
  useJobNda,
  validateStep,
  type WizardState,
} from './jobs';

vi.mock('./assets', () => ({ sha256Hex: async () => 'ab'.repeat(32) }));

const base: WizardState = {
  title: 'Thiết kế logo cho quán cà phê',
  category: 'design',
  projectType: 'one_time',
  level: 'intermediate',
  skills: ['Illustrator'],
  description: 'Cần một logo đơn giản, hiện đại cho quán cà phê nhỏ ở quận 1, có bản vector và bản PNG.',
  deliverables: ['File vector', 'PNG'],
  targetAudience: '',
  figmaUrl: '',
  budgetType: 'range',
  budgetMin: '1.000.000',
  budgetMax: '2.000.000',
  fixedBudget: '',
  effortDays: '8',
  durationDays: '14',
  deadline: '2026-12-01',
  visibility: 'public',
  summary: '',
  ndaPenalty: '',
  ndaExtraTerms: '',
  ndaMode: '', // the P0 fields (penalty + extra terms); ADR-014 modes are tested below
  ndaTemplate: '',
  ndaArticles: [],
  ndaFileId: null,
};
const now = new Date('2026-10-13T05:00:00Z');

const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta: {} }), { status });
const fail = (status: number, code: string) =>
  new Response(JSON.stringify({ success: false, error: { code, message: 'm' }, meta: {} }), { status });

describe('attachments', () => {
  it('accepts only allowlisted attachments', () => {
    expect(isAllowedAttachment('Brief.PDF')).toBe(true);
    for (const n of ['a.rar', 'a.doc', 'a.psd', 'a.fig', 'a.svg', 'a.docm', 'noext', '']) expect(isAllowedAttachment(n)).toBe(false);
    for (const n of ['a.png', 'a.jpg', 'a.jpeg', 'a.webp', 'a.docx', 'a.zip']) expect(isAllowedAttachment(n)).toBe(true);
    expect(ATTACH_ACCEPT).toBe('.pdf,.png,.jpg,.jpeg,.webp,.docx,.zip');
  });
  it('explains reject reasons in both languages', () => {
    for (const r of ['type_mismatch', 'archive', 'macro', 'active_content', 'infected', 'heuristic', 'size']) {
      expect(rejectReasonText(r, 'VN')).not.toBe(rejectReasonText(undefined, 'VN'));
      expect(rejectReasonText(r, 'EN')).not.toBe(rejectReasonText(undefined, 'EN'));
    }
    expect(rejectReasonText('???', 'EN')).toBe(rejectReasonText(undefined, 'EN'));
  });
  it('a heuristic rejection reads as "could not be checked", not malware', () => {
    expect(rejectReasonText('heuristic', 'VN')).toMatch(/không kiểm tra được an toàn/);
    expect(rejectReasonText('heuristic', 'VN')).not.toMatch(/mã độc|đáng ngờ/);
    expect(rejectReasonText('heuristic', 'EN')).toMatch(/could not be safety-checked/);
  });
});

describe('normalizeFigmaUrl', () => {
  it('normalizes like the server', () => {
    expect(normalizeFigmaUrl('https://figma.com/design/AbCdEfGhIjKlMn/Landing?node-id=1-2&t=x')).toBe(
      'https://www.figma.com/design/AbCdEfGhIjKlMn?node-id=1-2',
    );
    expect(normalizeFigmaUrl('  https://WWW.figma.com/file/AbCdEfGhIj12/x  ')).toBe('https://www.figma.com/file/AbCdEfGhIj12');
    expect(normalizeFigmaUrl('https://www.figma.com/proto/AbCdEfGhIj12?node-id=1%3A2&utm=1')).toBe(
      'https://www.figma.com/proto/AbCdEfGhIj12?node-id=1%3A2',
    );
    for (const k of ['file', 'design', 'proto', 'board', 'slides']) {
      expect(normalizeFigmaUrl(`https://www.figma.com/${k}/AbCdEfGhIj12`)).toBe(`https://www.figma.com/${k}/AbCdEfGhIj12`);
    }
  });
  it('rejects everything else', () => {
    for (const u of [
      'http://www.figma.com/design/AbCdEfGhIj12',
      'https://figma.com.evil.io/design/AbCdEfGhIj12',
      'https://figma.com@evil.io/design/AbCdEfGhIj12',
      'https://user:pw@figma.com/design/AbCdEfGhIj12',
      'https://www.figma.com:8443/design/AbCdEfGhIj12',
      'https://www.figma.com:443/design/AbCdEfGhIj12',
      'https://www.figma.com./design/AbCdEfGhIj12',
      'https://www.figma.com/design/short',
      'https://www.figma.com/community/AbCdEfGhIj12',
      'https://www.figma.com/design',
      'https://www.figma.com/design/../file/AbCdEfGhIj12',
      'https://www.figma.com\\@evil.io/design/AbCdEfGhIj12',
      'https://www.figma.com/de\nsign/AbCdEfGhIj12',
      `https://www.figma.com/design/${'A'.repeat(2100)}`,
      'javascript:alert(1)',
      'not a url',
      '',
    ])
      expect(normalizeFigmaUrl(u), u.slice(0, 60)).toBeNull();
  });
});

// spec 2026-10-20-dot1 D12: the same fields and rules as job-service's jobChanges
describe('jobChanges', () => {
  const J = {
    title: 'Landing page', category: 'design', project_type: 'one_time', level: 'intermediate', skills: ['figma', 'ui'],
    description: 'Old description', deliverables: ['Figma file'], target_audience: 'Shops', figma_url: '', budget_type: 'range',
    budget_min_vnd: 5_000_000, budget_max_vnd: 10_000_000, duration_days: 14, deadline: '2030-01-31', summary: '', visibility: 'public',
  } as Job;
  const input = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ ...J, ...over });

  it('skills in another order are no change', () => {
    expect(jobChanges(J, input({ skills: ['ui', 'figma'] }))).toEqual([]);
  });

  it('a budget cut from 10tr to 8tr is one important change', () => {
    const c = jobChanges(J, input({ budget_max_vnd: 8_000_000 }));
    expect(c).toEqual([{ field: 'budget_max_vnd', old: 10_000_000, next: 8_000_000 }]);
    expect(IMPORTANT_FIELDS.has(c[0].field)).toBe(true);
  });

  it('a new title is a change that asks nobody to reconfirm', () => {
    const c = jobChanges(J, input({ title: 'Landing page v2' }));
    expect(c.map((x) => x.field)).toEqual(['title']);
    expect(IMPORTANT_FIELDS.has('title')).toBe(false);
  });

  it('fields that are not tracked (visibility, NDA) never count', () => {
    expect(jobChanges(J, input({ visibility: 'nda', nda_penalty_vnd: 5 }))).toEqual([]);
  });

  it('labels the fields as spec §5 names them; the three budget fields are one "ngân sách"', () => {
    for (const f of ['budget_type', 'budget_min_vnd', 'budget_max_vnd']) {
      expect(fieldLabel(f, 'VN')).toBe('ngân sách');
      expect(fieldLabel(f, 'EN')).toBe('budget');
    }
    expect(['description', 'deliverables', 'deadline', 'duration_days', 'skills', 'title', 'category', 'project_type', 'level', 'target_audience', 'figma_url', 'summary']
      .map((f) => fieldLabel(f, 'VN'))).toEqual(['mô tả', 'sản phẩm bàn giao', 'hạn chót', 'thời gian', 'kỹ năng', 'tiêu đề', 'danh mục', 'loại dự án', 'cấp độ', 'đối tượng', 'link Figma', 'tóm tắt']);
  });

  it('formats a value for "old → new": money, the deadline date, lists, empty', () => {
    expect(formatFieldValue('deadline', '2030-01-31', 'VN')).toBe(formatDeadline('2030-01-31'));
    expect(formatFieldValue('budget_max_vnd', 8_000_000, 'VN')).toBe(formatVND(8_000_000));
    expect(formatFieldValue('skills', ['figma', 'ui'], 'VN')).toBe('figma, ui');
    expect(formatFieldValue('target_audience', '', 'VN')).toBe('—');
    expect(formatFieldValue('deliverables', [], 'EN')).toBe('—');
  });
});

describe('revisionsSince', () => {
  it('keeps the revisions made after the given time, oldest first', () => {
    const rev = (n: number, at: string): JobRevision => ({ revision: n, changed: {}, important: true, created_at: at });
    const newestFirst = [rev(3, '2026-10-05T00:00:00Z'), rev(2, '2026-10-04T00:00:00Z'), rev(1, '2026-10-02T00:00:00Z')];
    expect(revisionsSince(newestFirst, '2026-10-03T00:00:00Z').map((r) => r.revision)).toEqual([2, 3]);
    expect(revisionsSince([], '2026-10-03T00:00:00Z')).toEqual([]);
  });
});

describe('validateStep', () => {
  it('passes a complete form', () => {
    for (const s of [1, 2, 3] as const) expect(validateStep(s, base, now, 'VN')).toEqual({});
  });
  it('validates the deadline in Vietnam time', () => {
    const late = new Date('2026-10-13T17:30:00Z'); // 00:30 on the 14th in Hanoi
    expect(validateStep(3, { ...base, deadline: '2026-10-14' }, late, 'VN').deadline).toBeTruthy();
    expect(validateStep(3, { ...base, deadline: '2026-10-15' }, late, 'VN').deadline).toBeUndefined();
    // 23:59 on the 13th in Hanoi: the 14th is still tomorrow.
    expect(validateStep(3, { ...base, deadline: '2026-10-14' }, new Date('2026-10-13T16:59:00Z'), 'VN').deadline).toBeUndefined();
  });
  it('bounds the deadline to today + 365 days and requires a date', () => {
    expect(validateStep(3, { ...base, deadline: '2027-10-13' }, now, 'EN').deadline).toBeUndefined();
    expect(validateStep(3, { ...base, deadline: '2027-10-14' }, now, 'EN').deadline).toBeTruthy();
    expect(validateStep(3, { ...base, deadline: '' }, now, 'EN').deadline).toBeTruthy();
    expect(validateStep(3, { ...base, deadline: '2026-02-30' }, now, 'EN').deadline).toBeTruthy();
  });
  it('step 1 limits', () => {
    expect(validateStep(1, { ...base, title: 'short' }, now, 'EN').title).toBeTruthy();
    expect(validateStep(1, { ...base, title: 'x'.repeat(121) }, now, 'EN').title).toBeTruthy();
    expect(validateStep(1, { ...base, title: 'x'.repeat(120) }, now, 'EN').title).toBeUndefined();
    expect(validateStep(1, { ...base, title: 'a title\u0000with NUL' }, now, 'EN').title).toBeTruthy();
    expect(validateStep(1, { ...base, category: '' }, now, 'EN').category).toBeTruthy();
    expect(validateStep(1, { ...base, skills: [] }, now, 'EN').skills).toBeTruthy();
    expect(validateStep(1, { ...base, skills: Array(16).fill('a') }, now, 'EN').skills).toBeTruthy();
    expect(validateStep(1, { ...base, skills: ['x'.repeat(51)] }, now, 'EN').skills).toBeTruthy();
    expect(validateStep(1, { ...base, skills: ['  '] }, now, 'EN').skills).toBeTruthy();
    // multibyte characters count as one
    expect(validateStep(1, { ...base, title: 'ệ'.repeat(10) }, now, 'EN').title).toBeUndefined();
  });
  it('step 1 NDA fields are checked only for an nda job', () => {
    const nda = { ...base, visibility: 'nda' as const, summary: 'Ứng dụng giao hàng, chưa công bố', ndaPenalty: '5.000.000' };
    const v = (d: Partial<WizardState>) => validateStep(1, { ...nda, ...d }, now, 'EN');
    expect(v({})).toEqual({});
    expect(v({ summary: '' }).summary).toBeTruthy();
    expect(v({ summary: '   ' }).summary).toBeTruthy();
    expect(v({ summary: 'x'.repeat(MAX_SUMMARY) }).summary).toBeUndefined();
    expect(v({ summary: 'x'.repeat(MAX_SUMMARY + 1) }).summary).toBeTruthy();
    expect(v({ summary: 'tóm tắt\u0000' }).summary).toBeTruthy();
    for (const ndaPenalty of ['', '99.999', '2.000.000.001']) expect(v({ ndaPenalty }).nda_penalty_vnd, ndaPenalty).toBeTruthy();
    expect(v({ ndaPenalty: '100.000' }).nda_penalty_vnd).toBeUndefined();
    expect(v({ ndaPenalty: '2.000.000.000' }).nda_penalty_vnd).toBeUndefined();
    expect(v({ ndaExtraTerms: 'x'.repeat(MAX_NDA_TERMS) }).nda_extra_terms).toBeUndefined();
    expect(v({ ndaExtraTerms: 'x'.repeat(MAX_NDA_TERMS + 1) }).nda_extra_terms).toBeTruthy();
    expect(v({ ndaExtraTerms: '' }).nda_extra_terms).toBeUndefined(); // optional
    // format characters (right-to-left override, zero-width space, byte order mark) would reorder or hide the signed words
    for (const bad of ['a\u202eb', 'a\u200bb', '\ufeffa', 'a\u0007']) {
      expect(v({ ndaExtraTerms: bad }).nda_extra_terms, JSON.stringify(bad)).toBe('Contains control or invisible formatting characters');
      expect(v({ summary: bad }).summary, JSON.stringify(bad)).toBe('Contains control or invisible formatting characters');
    }
    expect(v({ ndaExtraTerms: 'a\n\tb\r\nc' }).nda_extra_terms).toBeUndefined(); // newline and tab are fine
    expect(validateStep(1, { ...nda, ndaExtraTerms: 'a\u202eb' }, now, 'VN').nda_extra_terms).toBe('Chứa ký tự điều khiển hoặc ký tự định dạng ẩn');
    expect(validateStep(1, { ...nda, summary: '' }, now, 'VN').summary).not.toBe(v({ summary: '' }).summary);
    // public and anonymous ignore them, even when they hold junk left from an earlier choice
    for (const visibility of ['public', 'anonymous'] as const) {
      expect(validateStep(1, { ...base, visibility }, now, 'EN')).toEqual({});
      expect(validateStep(1, { ...base, visibility, summary: 'x'.repeat(999), ndaPenalty: '1', ndaExtraTerms: 'x'.repeat(9999) }, now, 'EN')).toEqual({});
    }
  });
  it('step 2 limits', () => {
    expect(validateStep(2, { ...base, description: 'x'.repeat(49) }, now, 'EN').description).toBeTruthy();
    expect(validateStep(2, { ...base, description: 'x'.repeat(5001) }, now, 'EN').description).toBeTruthy();
    expect(validateStep(2, { ...base, description: 'x'.repeat(40) + '\n\t' + 'y'.repeat(20) }, now, 'EN').description).toBeUndefined();
    expect(validateStep(2, { ...base, description: 'x'.repeat(60) + '\u0007' }, now, 'EN').description).toBeTruthy();
    expect(validateStep(2, { ...base, deliverables: [] }, now, 'EN').deliverables).toBeTruthy();
    expect(validateStep(2, { ...base, deliverables: Array(11).fill('a') }, now, 'EN').deliverables).toBeTruthy();
    expect(validateStep(2, { ...base, deliverables: ['x'.repeat(201)] }, now, 'EN').deliverables).toBeTruthy();
    expect(validateStep(2, { ...base, targetAudience: 'x'.repeat(301) }, now, 'EN').targetAudience).toBeTruthy();
    expect(validateStep(2, { ...base, figmaUrl: 'https://evil.io/x' }, now, 'EN').figmaUrl).toBeTruthy();
    expect(validateStep(2, { ...base, figmaUrl: 'https://www.figma.com/design/AbCdEfGhIj12' }, now, 'EN').figmaUrl).toBeUndefined();
  });
  it('step 3 budget rules', () => {
    const v = (d: Partial<WizardState>) => validateStep(3, { ...base, ...d }, now, 'EN');
    expect(v({ budgetMin: '99.999' }).budgetMin).toBeTruthy();
    expect(v({ budgetMax: '2.000.000.001' }).budgetMax).toBeTruthy();
    expect(v({ budgetMin: '3.000.000', budgetMax: '2.000.000' }).budgetMax).toBeTruthy();
    expect(v({ budgetMin: '', budgetMax: '' })).toMatchObject({ budgetMin: expect.any(String), budgetMax: expect.any(String) });
    expect(v({ budgetType: 'fixed', fixedBudget: '' }).fixedBudget).toBeTruthy();
    expect(v({ budgetType: 'fixed', fixedBudget: '5.000.000', budgetMin: '' })).toEqual({});
    expect(v({ durationDays: '0' }).durationDays).toBeTruthy();
    expect(v({ durationDays: '366' }).durationDays).toBeTruthy();
    expect(v({ durationDays: '1.5' }).durationDays).toBeTruthy();
    expect(v({ durationDays: '365' }).durationDays).toBeUndefined();
  });
  it('speaks the requested language', () => {
    const vn = validateStep(1, { ...base, title: '' }, now, 'VN').title;
    const en = validateStep(1, { ...base, title: '' }, now, 'EN').title;
    expect(vn).toBeTruthy();
    expect(en).toBeTruthy();
    expect(vn).not.toBe(en);
  });
});

describe('payload helpers', () => {
  it('maps wizard state to the API body in VND', () => {
    expect(toJobInput({ ...base, budgetType: 'fixed', fixedBudget: '5.000.000' })).toMatchObject({
      budget_type: 'fixed',
      budget_min_vnd: 5_000_000,
      budget_max_vnd: 5_000_000,
      project_type: 'one_time',
    });
    expect(toJobInput(base)).toMatchObject({
      title: base.title,
      category: 'design',
      level: 'intermediate',
      budget_type: 'range',
      budget_min_vnd: 1_000_000,
      budget_max_vnd: 2_000_000,
      duration_days: 14,
      deadline: '2026-12-01',
      skills: ['Illustrator'],
      deliverables: ['File vector', 'PNG'],
      target_audience: '',
      figma_url: '',
    });
  });
  it('sends the NDA fields for an nda job and clears them otherwise', () => {
    const nda = toJobInput({ ...base, visibility: 'nda', summary: '  Ứng dụng giao hàng  ', ndaPenalty: '5.000.000', ndaExtraTerms: ' Không chia sẻ mã nguồn \n' });
    expect(nda).toMatchObject({ visibility: 'nda', summary: 'Ứng dụng giao hàng', nda_penalty_vnd: 5_000_000, nda_extra_terms: 'Không chia sẻ mã nguồn' });
    for (const visibility of ['public', 'anonymous'] as const) {
      expect(toJobInput({ ...base, visibility, summary: 'x', ndaPenalty: '5.000.000', ndaExtraTerms: 'y' })).toMatchObject({
        visibility,
        summary: '',
        nda_penalty_vnd: 0,
        nda_extra_terms: '',
      });
    }
    // an unparsable or empty penalty is 0 ("not set" in a draft), never NaN
    expect(toJobInput({ ...base, visibility: 'nda', ndaPenalty: '' }).nda_penalty_vnd).toBe(0);
  });
  it('the NDA disclaimer is the mandated sentence', () => {
    expect(NDA_DISCLAIMER[0]).toBe('NDA giúp răn đe và truy vết, không chặn tuyệt đối việc rò rỉ.');
    expect(NDA_DISCLAIMER[1]).toBe('An NDA deters and traces leaks; it cannot fully prevent them.');
    expect(MAX_SUMMARY).toBe(300);
    expect(MAX_NDA_TERMS).toBe(2000);
  });
  it('sends the normalized Figma link and unset numbers as 0', () => {
    const b = toJobInput({ ...base, figmaUrl: 'https://figma.com/design/AbCdEfGhIjKlMn/x?t=1', budgetMin: '', budgetMax: '', durationDays: '' });
    expect(b).toMatchObject({ figma_url: 'https://www.figma.com/design/AbCdEfGhIjKlMn', budget_min_vnd: 0, budget_max_vnd: 0, duration_days: 0 });
  });
  it('derives demo tiers from the client budget', () => {
    expect(demoPriceTiers(1_000_000, 2_000_000)).toEqual({
      economy: [800_000, 1_000_000],
      recommended: [1_000_000, 2_000_000],
      premium: [2_000_000, 2_600_000],
    });
    expect(demoPriceTiers(1_234_567, 2_345_678).economy[0] % 10_000).toBe(0);
  });
  it('drafts the description from the client input only', () => {
    const d = draftDescription(
      { ...base, title: 'Logo cho quán cà phê', skills: ['Illustrator', 'Figma'], deliverables: ['File vector'], targetAudience: 'Gen Z' },
      'VN',
    );
    for (const s of ['Logo cho quán cà phê', 'Illustrator', 'Figma', 'File vector', 'Gen Z']) expect(d).toContain(s);
    expect(draftDescription({ ...base, targetAudience: '' }, 'EN')).not.toContain('undefined');
  });
  it('has stable query keys under one root', () => {
    expect(jobKeys.mine('draft')[0]).toBe(jobKeys.all[0]);
    expect(jobKeys.detail('1')).toEqual(['jobs', 'detail', '1']);
    expect(jobKeys.myProposals[0]).toBe(jobKeys.all[0]);
    expect(jobKeys.nda('1')).toEqual(['jobs', 'nda', '1', 0]);
    expect(jobKeys.nda('1', 2)).toEqual(['jobs', 'nda', '1', 2]);
    expect(jobKeys.ndaTemplates).toEqual(['jobs', 'nda-templates']);
    expect(jobKeys.accessLog('1')).toEqual(['jobs', 'access-log', '1', '']);
    expect(jobKeys.accessLog('1', 'download')).toEqual(['jobs', 'access-log', '1', 'download']);
    // fit scores live outside the jobs root, so a job write does not re-score (rate limited at the gateway)
    expect(jobKeys.fit('1', ['a'])[0]).not.toBe(jobKeys.all[0]);
  });
});

describe('network helpers', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('tok');
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  const att = { id: 'a1', filename: 'brief.pdf', size_bytes: 5, scan_status: 'pending' } as Attachment;
  const file = new File(['hello'], 'brief.pdf', { type: 'application/pdf' });
  const plan = () => ok({ attachment: att, upload_url: 'http://minio/put?sig=1', expires_at: 'x' }, 201);
  const stored = () => new Response(null, { status: 200 });

  it('uploads: declare, PUT straight to storage, complete', async () => {
    const states: unknown[] = [];
    fetchMock.mockResolvedValueOnce(plan()).mockResolvedValueOnce(stored()).mockResolvedValueOnce(ok({ ...att, scan_status: 'clean' }));
    const sleep = vi.fn();
    const res = await uploadAttachment('j1', file, (s) => states.push(s), sleep);
    expect(res.scan_status).toBe('clean');
    expect(sleep).not.toHaveBeenCalled();

    const [u1, i1] = fetchMock.mock.calls[0];
    expect(u1).toBe('/api/v1/jobs/j1/attachments');
    expect(JSON.parse(i1.body)).toEqual({ filename: 'brief.pdf', size: 5, sha256: 'ab'.repeat(32) });

    const [u2, i2] = fetchMock.mock.calls[1];
    expect(u2).toBe('http://minio/put?sig=1');
    expect(i2.method).toBe('PUT');
    expect(i2.body).toBe(file);
    expect(i2.credentials).toBe('omit');
    expect(i2.headers).toBeUndefined();

    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/jobs/j1/attachments/a1/complete');
    expect(fetchMock.mock.calls[2][1].method).toBe('POST');
    expect(states[0]).toMatchObject({ id: 'a1', scan_status: 'pending', progress: 0 });
    expect(states.at(-1)).toMatchObject({ id: 'a1', scan_status: 'clean', progress: 1 });
  });

  it('retries complete on SCAN_UNAVAILABLE after 2s, 4s, 8s', async () => {
    fetchMock
      .mockResolvedValueOnce(plan())
      .mockResolvedValueOnce(stored())
      .mockResolvedValueOnce(fail(503, 'SCAN_UNAVAILABLE'))
      .mockResolvedValueOnce(fail(503, 'SCAN_UNAVAILABLE'))
      .mockResolvedValueOnce(ok({ ...att, scan_status: 'clean' }));
    const sleep = vi.fn().mockResolvedValue(undefined);
    expect((await uploadAttachment('j1', file, () => {}, sleep)).scan_status).toBe('clean');
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([2000, 4000]);
  });

  it('gives up after 3 retries and leaves the file pending', async () => {
    fetchMock.mockResolvedValueOnce(plan()).mockResolvedValueOnce(stored());
    for (let i = 0; i < 4; i++) fetchMock.mockResolvedValueOnce(fail(503, 'SCAN_UNAVAILABLE'));
    const sleep = vi.fn().mockResolvedValue(undefined);
    await expect(uploadAttachment('j1', file, () => {}, sleep)).rejects.toMatchObject({ code: 'SCAN_UNAVAILABLE' });
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([2000, 4000, 8000]);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('does not retry other complete errors', async () => {
    fetchMock.mockResolvedValueOnce(plan()).mockResolvedValueOnce(stored()).mockResolvedValueOnce(fail(400, 'VALIDATION_ERROR'));
    const sleep = vi.fn();
    await expect(uploadAttachment('j1', file, () => {}, sleep)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(sleep).not.toHaveBeenCalled();
  });

  it('fails when the storage PUT is rejected, without calling complete', async () => {
    fetchMock.mockResolvedValueOnce(plan()).mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(uploadAttachment('j1', file, () => {}, vi.fn())).rejects.toThrow(/403/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('downloads through fetchRaw into an <a download> and revokes the URL only later', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(new Response('data', { status: 200 }));
    const create = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    const orig = { c: URL.createObjectURL, r: URL.revokeObjectURL };
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    let seen = { download: '', href: '', attached: false };
    let clicks = 0;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks++;
      seen = { download: this.download, href: this.href, attached: document.body.contains(this) };
    });
    try {
      await downloadAttachment('j1', att);
      // Firefox/Safari can cancel the download if the blob URL is revoked right after click().
      expect(revoke).not.toHaveBeenCalled();
      expect(document.body.querySelector('a[download]')).toBeNull();
      vi.advanceTimersByTime(60_000);
    } finally {
      vi.useRealTimers();
      click.mockRestore();
      URL.createObjectURL = orig.c;
      URL.revokeObjectURL = orig.r;
    }
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/jobs/j1/attachments/a1/content');
    expect(clicks).toBe(1);
    expect(seen).toEqual({ download: 'brief.pdf', href: 'blob:x', attached: true });
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });

  // The gateway forwards ai-service's JSON untouched: no {success,data} envelope.
  const raw = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it('calls the matching endpoint with the job fields and reads the raw body', async () => {
    fetchMock.mockResolvedValueOnce(raw({ retrieval_method: 'bm25', matches: [] }));
    const job = { title: 'Logo', description: 'desc', skills: ['Figma'] } as Job;
    expect(await matchFreelancers(job)).toEqual({ retrieval_method: 'bm25', matches: [] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/matching/match');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ title: 'Logo', description: 'desc', required_skills: ['Figma'], top_k: 10 });
    fetchMock.mockResolvedValueOnce(raw({ retrieval_method: 'bm25', matches: [] }));
    await matchFreelancers(job, 3);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).top_k).toBe(3);
  });

  // The exact body POST /api/v1/matching/match returned through the p3e2e gateway (2026-10-15, C1 live check).
  const LIVE_MATCH_BODY =
    '{"retrieval_method":"bm25","matches":[{"id":"c1-figma-0001","title":"Figma UI designer for landing pages","skills":["figma","ui-design"],"final_score":0.9104,"retrieval_score":-0.04556335553493751,"skill_match_score":1.0,"explanation":{"summary":"Trùng 2/2 skill yêu cầu: figma, ui-design","matched_skills":["figma","ui-design"],"skill_jaccard":1.0,"retrieval_score_norm":1.0,"rating_norm":0.92},"username":"lan.figma","display_name":"Lan Figma","avatar_url":"","rating":4.6}]}';

  it('parses the raw body captured from the live gateway', async () => {
    fetchMock.mockResolvedValueOnce(new Response(LIVE_MATCH_BODY, { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const job = { title: 'Figma landing page designer', description: 'Design a landing page in Figma for a coffee shop.', skills: ['figma', 'ui-design'] } as Job;
    const got = await matchFreelancers(job, 5);
    expect(got.retrieval_method).toBe('bm25');
    expect(got.matches.map((m) => [m.id, m.username, m.display_name, m.title, m.skills, m.rating, m.final_score])).toEqual([
      ['c1-figma-0001', 'lan.figma', 'Lan Figma', 'Figma UI designer for landing pages', ['figma', 'ui-design'], 4.6, 0.9104],
    ]);
  });

  it('matching: an error status still throws ApiError', async () => {
    fetchMock.mockResolvedValueOnce(fail(429, 'RATE_LIMITED'));
    const job = { title: 'Logo', description: 'desc', skills: [] } as unknown as Job;
    await expect(matchFreelancers(job)).rejects.toMatchObject({ name: 'ApiError', status: 429, code: 'RATE_LIMITED' });
  });
});

describe('NDA hooks', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('tok');
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });
  const setup = (retry: false | number = false) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry, retryDelay: 5 } } });
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
    return { qc, wrapper };
  };
  const terms = { text: 'NDA ...', nda_hash: 'ab'.repeat(32), template: 'nda-v1', accepted: false };

  it('useJobNda fetches the terms only when enabled, and a guest 401 is not retried', async () => {
    const { wrapper } = setup();
    const off = renderHook(() => useJobNda('j1', false), { wrapper });
    expect(off.result.current.fetchStatus).toBe('idle');
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(ok(terms));
    const on = renderHook(() => useJobNda('j1', true), { wrapper });
    await waitFor(() => expect(on.result.current.data).toEqual(terms));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/jobs/j1/nda');

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(fail(401, 'UNAUTHORIZED'));
    // the app's QueryClient retries by default; the hook must opt out so the sign-in prompt shows at once
    const guest = renderHook(() => useJobNda('j2', true), { wrapper: setup(3).wrapper });
    await waitFor(() => expect(guest.result.current.isError).toBe(true));
    expect(fetchMock.mock.calls.filter(([u]) => u === '/api/v1/jobs/j2/nda').length).toBe(1);
  });

  it('useAccessLogPages pages the log, optionally of one action', async () => {
    const entry = { id: 'e1', job_id: 'j1', account_id: 'a1', attachment_id: null, action: 'download_nda', at: '2026-10-18T01:00:00Z' };
    fetchMock.mockResolvedValueOnce(ok({ items: [entry], next_cursor: 'c2' })).mockResolvedValueOnce(ok({ items: [] }));
    const { result } = renderHook(() => useAccessLogPages('j1', 'download_nda'), { wrapper: setup().wrapper });
    await waitFor(() => expect(result.current.data?.pages[0].items).toEqual([entry]));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/jobs/j1/access-log?action=download_nda');
    expect(result.current.hasNextPage).toBe(true);
    await result.current.fetchNextPage();
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/jobs/j1/access-log?action=download_nda&cursor=c2');
  });

  it('useFitScores posts the ids in order through fetchRaw and keys the scores by id', async () => {
    const body = { retrieval_method: 'bm25', scores: [
      { id: 'f2', indexed: true, score: 0.5, matched_skills: ['figma'], summary: 'Trùng 1/2' },
      { id: 'f1', indexed: false, score: null, matched_skills: [], summary: '' },
    ] };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status: 200 }));
    const job = { id: 'j1', title: 'Logo', description: 'desc', skills: ['figma'] } as Job;
    const { result } = renderHook(() => useFitScores(job, ['f2', 'f1']), { wrapper: setup().wrapper });
    await waitFor(() => expect(result.current.data?.f2.score).toBe(0.5));
    expect(result.current.data?.f1).toEqual(body.scores[1]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/matching/score');
    expect(JSON.parse(init.body)).toEqual({ title: 'Logo', description: 'desc', required_skills: ['figma'], freelancer_ids: ['f2', 'f1'] });
  });

  it('useFitScores asks nothing without applicants', () => {
    renderHook(() => useFitScores({ id: 'j1', title: 'x', description: '', skills: [] } as unknown as Job, []), { wrapper: setup().wrapper });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('acceptNda posts the hash, then refreshes that job and its NDA terms only', async () => {
    const { qc, wrapper } = setup();
    fetchMock.mockResolvedValueOnce(ok({ job_id: 'j1', account_id: 'a1', accepted_at: 'x' }, 201));
    const spy = vi.spyOn(qc, 'invalidateQueries');
    const { result } = renderHook(() => useJobMutations().acceptNda, { wrapper });
    await result.current.mutateAsync({ jobId: 'j1', ndaHash: terms.nda_hash });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/jobs/j1/nda/accept');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ nda_hash: terms.nda_hash });
    expect(spy.mock.calls.map(([f]) => f?.queryKey)).toEqual([['jobs', 'detail', 'j1'], ['jobs', 'nda', 'j1']]);
  });
});

describe('AI job budget (ADR-013)', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('tok');
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { retry: 3 } } }) }, children);

  it('daysOrUndefined keeps whole days in 1..365 only', () => {
    expect(['8', ' 365 ', '0', '366', '1.5', '', 'abc'].map(daysOrUndefined)).toEqual([8, 365, undefined, undefined, undefined, undefined, undefined]);
  });

  it('sends only public fields plus the work days, and waits until it is enabled', async () => {
    const skills = Array.from({ length: 25 }, (_, i) => `s${i}`);
    const off = renderHook(() => useJobBudgetSuggestion('design', 'beginner', 'Logo', skills, '8', false), { wrapper });
    expect(off.result.current.fetchStatus).toBe('idle');
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ p25: 1 }), { status: 200 }));
    const on = renderHook(() => useJobBudgetSuggestion('design', 'beginner', ' Logo ', skills, '8', true), { wrapper });
    await waitFor(() => expect(on.result.current.data).toEqual({ p25: 1 }));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/pricing/job-budget');
    expect(JSON.parse(init.body)).toEqual({ category: 'design', level: 'beginner', title: 'Logo', skills: skills.slice(0, 20), effort_days: 8 });
  });

  it('a bad work-day value is not sent, and an error is not retried', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 429 }));
    const { result } = renderHook(() => useJobBudgetSuggestion('design', '', '', [], '0', true), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ category: 'design', skills: [] });
  });

  it('the work days are saved with the job, a bad value as 0 (ADR-013 D4, amended)', () => {
    expect(toJobInput({ ...base, effortDays: '5' }).effort_days).toBe(5);
    expect(toJobInput({ ...base, effortDays: '0' }).effort_days).toBe(0);
    expect(toJobInput({ ...base, effortDays: '' }).effort_days).toBe(0);
  });
});

describe('display helpers', () => {
  it('formatBudget: range, fixed, equal and unset', () => {
    const one = (budget_type: Job['budget_type'], budget_min_vnd: number, budget_max_vnd: number) =>
      formatBudget({ budget_type, budget_min_vnd, budget_max_vnd }).replace(/\s/g, ' ');
    expect(one('range', 1_000_000, 2_000_000)).toBe('1.000.000 ₫ – 2.000.000 ₫');
    expect(one('fixed', 500_000, 500_000)).toBe('500.000 ₫');
    expect(one('range', 500_000, 500_000)).toBe('500.000 ₫');
    expect(one('', 0, 0)).toBe('—');
  });

  it('formatDeadline turns a calendar date into dd/mm/yyyy', () => {
    expect(formatDeadline('2030-01-31')).toBe('31/01/2030');
    expect(formatDeadline('')).toBe('—');
  });
});

describe('applicant helpers (spec 2026-10-20-dot1 D10)', () => {
  const range = { budget_type: 'range', budget_min_vnd: 5_000_000, budget_max_vnd: 10_000_000 } as const;
  it('priceVsBudget: within, above or below the budget by a rounded percent', () => {
    expect(priceVsBudget(12_000_000, range)).toEqual({ kind: 'above', pct: 20 });
    expect(priceVsBudget(4_000_000, range)).toEqual({ kind: 'below', pct: 20 });
    expect(priceVsBudget(7_000_000, range)).toEqual({ kind: 'within', pct: 0 });
    expect(priceVsBudget(10_000_000, { budget_type: 'fixed', budget_min_vnd: 10_000_000, budget_max_vnd: 10_000_000 })).toEqual({ kind: 'within', pct: 0 });
    expect(priceVsBudget(3_333_333, range)).toEqual({ kind: 'below', pct: 33 });
  });

  const p = (id: string, price: number, created: string) => ({ id, freelancer_id: 'f' + id, price_vnd: price, created_at: created }) as Proposal;
  const list = [p('1', 9, '2026-10-01T00:00:00Z'), p('2', 3, '2026-10-03T00:00:00Z'), p('3', 5, '2026-10-02T00:00:00Z'), p('4', 7, '2026-10-04T00:00:00Z')];
  const fit = { f1: 0.9, f2: null, f3: 0.5, f4: 0.5 };
  it('sortApplicants by fit: unscored last, ties to whoever applied first', () => {
    expect(sortApplicants(list, 'fit', fit).map((x) => x.id)).toEqual(['1', '3', '4', '2']);
  });
  it('sortApplicants by price ascending and by newest', () => {
    expect(sortApplicants(list, 'price', fit).map((x) => x.id)).toEqual(['2', '3', '4', '1']);
    expect(sortApplicants(list, 'newest', fit).map((x) => x.id)).toEqual(['4', '2', '3', '1']);
  });
});

describe('invitations (spec 2026-10-20-dot1 D7)', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('tok');
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });
  const setup = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return function Wrapper({ children }: { children: ReactNode }) {
      return createElement(QueryClientProvider, { client: qc }, children);
    };
  };

  it('limits match job-service', () => {
    expect(MAX_INVITE_MESSAGE).toBe(500);
    expect(MAX_INVITES_PER_CALL).toBe(20);
  });

  it('invite posts the ids and the message; declineInvitation posts to that invitation', async () => {
    fetchMock.mockResolvedValueOnce(ok({ invited: [], skipped: [] }, 201)).mockResolvedValueOnce(ok({ id: 'i1', status: 'declined' }));
    const { result } = renderHook(() => useJobMutations(), { wrapper: setup() });
    await result.current.invite.mutateAsync({ jobId: 'j1', freelancerIds: ['f1', 'f2'], message: 'Chào' });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/jobs/j1/invitations');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ freelancer_ids: ['f1', 'f2'], message: 'Chào' });
    await result.current.declineInvitation.mutateAsync('i1');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/me/invitations/i1/decline');
    expect(fetchMock.mock.calls[1][1].method).toBe('POST');
  });

  it('useMyInvitations reads the items', async () => {
    const item = { invitation: { id: 'i1' }, job_title: 'Logo', job_status: 'open' };
    fetchMock.mockResolvedValueOnce(ok({ items: [item] }));
    const { result } = renderHook(() => useMyInvitations(), { wrapper: setup() });
    await waitFor(() => expect(result.current.data).toEqual([item]));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/me/invitations');
  });
});

describe('proposalDefaults (spec Đợt 3 A7)', () => {
  const j = (budget_type: 'range' | 'fixed', budget_min_vnd: number, budget_max_vnd: number, duration_days = 14) =>
    ({ budget_type, budget_min_vnd, budget_max_vnd, duration_days });

  it('the price is the midpoint of a valid range, rounded down to the dong', () => {
    expect(proposalDefaults(j('range', 2_000_000, 3_000_001)).priceVND).toBe(2_500_000);
  });

  it('one valid bound is used as is; a fixed budget is its amount', () => {
    expect(proposalDefaults(j('range', 0, 3_000_000)).priceVND).toBe(3_000_000);
    expect(proposalDefaults(j('range', 2_000_000, 0)).priceVND).toBe(2_000_000);
    expect(proposalDefaults(j('fixed', 4_000_000, 4_000_000)).priceVND).toBe(4_000_000);
  });

  it('no valid budget leaves the price empty', () => {
    expect(proposalDefaults(j('range', 0, 0)).priceVND).toBeNull();
    expect(proposalDefaults(j('range', 50_000, MAX_VND + 1)).priceVND).toBeNull();
  });

  it('min above max with both in range: the server never publishes it, the minimum is used', () => {
    expect(proposalDefaults(j('range', 3_000_000, 2_000_000)).priceVND).toBe(3_000_000);
  });

  it('the days are the job duration when within 1..MAX_DAYS, else empty', () => {
    expect(proposalDefaults(j('range', 0, 0, 14)).days).toBe(14);
    expect(proposalDefaults(j('range', 0, 0, 0)).days).toBeNull();
    expect(proposalDefaults(j('range', 0, 0, MAX_DAYS + 35)).days).toBeNull();
  });
});

describe('nudge', () => {
  it('moves a base by ±25% and keeps it within the server limits', () => {
    expect(nudge(2_500_000, -25, MIN_VND, MAX_VND)).toBe(1_875_000);
    expect(nudge(2_500_000, 0, MIN_VND, MAX_VND)).toBe(2_500_000);
    expect(nudge(2_500_000, 25, MIN_VND, MAX_VND)).toBe(3_125_000);
    expect(nudge(MIN_VND, -25, MIN_VND, MAX_VND)).toBe(MIN_VND);
    expect(nudge(MAX_DAYS, 25, 1, MAX_DAYS)).toBe(MAX_DAYS);
    expect(nudge(1, -25, 1, MAX_DAYS)).toBe(1);
    expect(nudge(14, -25, 1, MAX_DAYS)).toBe(11); // 10.5 rounds up
  });
});
