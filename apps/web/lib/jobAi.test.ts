import { describe, expect, it } from 'vitest';

import { applicable, applyPicks, assistInput, buildRows, parseJobAiOutput, type ApplyContext, type Pick } from './jobAi';

const F = (value: unknown, status = 'found', reason = 'r') => ({ value, status, reason });
const sample = {
  title: F('Thiết kế logo quán cà phê'),
  category: F('design'),
  project_type: F(null, 'unclear'),
  level: F(null, 'unclear'),
  budget_min_vnd: F(null, 'unclear'),
  budget_max_vnd: F(5000000),
  nda_required: F(false, 'inferred'),
  skills: F(['Illustrator']),
  deliverables: [{ name: 'Logo', explanation: 'Biểu tượng', expected_result: 'SVG', status: 'found' }],
  target_audience: F('Khách trẻ', 'inferred'),
  effort_days: F(5, 'inferred'),
  duration_days: F(14, 'inferred'),
  missing: ['level'],
};
const ctx = (over: Partial<ApplyContext> = {}): ApplyContext => ({
  filled: {}, deliverables: [], skills: [], today: '2026-11-21', deadlineTouched: false, ...over,
});
const pick = (key: Pick['key'], value: Pick['value'], checked = true, replace = false): Pick => ({ key, value, checked, replace });

describe('parseJobAiOutput', () => {
  it('accepts a valid reply', () => {
    expect(parseJobAiOutput(JSON.stringify(sample))?.title?.value).toBe('Thiết kế logo quán cà phê');
  });

  it.each([
    ['bad level', { ...sample, level: F('senior') }],
    ['effort 0', { ...sample, effort_days: F(0) }],
    ['11 deliverables', { ...sample, deliverables: Array(11).fill(sample.deliverables[0]) }],
    ['bad status', { ...sample, title: F('x', 'maybe') }],
    ['missing not a list', { ...sample, missing: 'level' }],
  ])('rejects %s', (_, bad) => {
    expect(parseJobAiOutput(JSON.stringify(bad))).toBeNull();
  });

  it('rejects text that is not JSON', () => {
    expect(parseJobAiOutput('Đây là job của bạn')).toBeNull();
  });
});

describe('buildRows', () => {
  it('turns fields into rows, budget into one row, a "no NDA" into none', () => {
    const rows = buildRows(parseJobAiOutput(JSON.stringify(sample))!);
    const keys = rows.map((r) => r.key);
    expect(keys).toContain('budget');
    expect(keys).not.toContain('nda');
    expect(rows.find((r) => r.key === 'budget')).toMatchObject({ value: [null, 5000000], status: 'unclear' });
    expect(rows.find((r) => r.key === 'level')).toMatchObject({ value: null, status: 'unclear' });
    expect(applicable(rows.find((r) => r.key === 'level')!)).toBe(false);
    expect(rows.find((r) => r.key === 'deliverable:0')).toMatchObject({ value: 'Logo', explanation: 'Biểu tượng', expected: 'SVG' });
  });
});

describe('applyPicks', () => {
  it('applies nothing that is not ticked', () => {
    expect(applyPicks([pick('title', 'A', false), pick('deliverable:0', 'Logo', false)], ctx())).toEqual({});
  });

  it('keeps a filled field unless Replace is chosen', () => {
    const filled = ctx({ filled: { title: true } });
    expect(applyPicks([pick('title', 'Logo B')], filled)).toEqual({});
    expect(applyPicks([pick('title', 'Logo B', true, true)], filled)).toEqual({ title: 'Logo B' });
    expect(applyPicks([pick('title', 'Logo B')], ctx())).toEqual({ title: 'Logo B' });
  });

  it('merges deliverables case-insensitively up to 10', () => {
    expect(applyPicks([pick('deliverable:0', 'logo'), pick('deliverable:1', 'Banner')], ctx({ deliverables: ['Logo'] })).deliverables)
      .toEqual(['Logo', 'Banner']);
    const nine = Array.from({ length: 9 }, (_, i) => `D${i}`);
    const p = applyPicks([pick('deliverable:0', 'X'), pick('deliverable:1', 'Y'), pick('deliverable:2', 'Z')], ctx({ deliverables: nine }));
    expect(p.deliverables).toHaveLength(10);
  });

  it('merges skills even when some are already there', () => {
    expect(applyPicks([pick('skills', ['Figma', 'figma ', 'UI'])], ctx({ skills: ['Figma'], filled: { skills: true } })).skills)
      .toEqual(['Figma', 'UI']);
  });

  it('moves the deadline with the duration only while the user has not picked one', () => {
    expect(applyPicks([pick('duration_days', 14)], ctx())).toEqual({ durationDays: '14', deadline: '2026-12-05' });
    expect(applyPicks([pick('duration_days', 14)], ctx({ deadlineTouched: true }))).toEqual({ durationDays: '14' });
  });

  it('fills the budget as a range and turns on NDA', () => {
    expect(applyPicks([pick('budget', [null, 5000000]), pick('nda', true)], ctx()))
      .toEqual({ budgetType: 'range', budgetMax: '5000000', visibility: 'nda' });
  });

  it('skips a picked row with no value', () => {
    expect(applyPicks([pick('level', null)], ctx())).toEqual({});
  });
});

describe('assistInput', () => {
  it('sends the form as snake_case JSON with numbers', () => {
    const j = JSON.parse(assistInput({
      title: ' Logo ', category: 'design', projectType: 'one_time', level: 'beginner', skills: ['Figma'],
      description: 'Mô tả', deliverables: ['Logo'], targetAudience: '', effortDays: '5', durationDays: '',
    }));
    expect(j).toEqual({
      title: 'Logo', category: 'design', project_type: 'one_time', level: 'beginner', skills: ['Figma'],
      description: 'Mô tả', deliverables: ['Logo'], target_audience: '', effort_days: 5, duration_days: null,
    });
  });
});

describe('per-field output', () => {
  it('a skills-only reply parses with empty deliverables and missing', () => {
    const o = parseJobAiOutput(JSON.stringify({ skills: F(['Figma'], 'inferred'), level: F('beginner', 'inferred') }));
    expect(o?.deliverables).toEqual([]);
    expect(o?.missing).toEqual([]);
    expect(buildRows(o!).map((r) => r.key)).toEqual(['level', 'skills']);
  });
});
