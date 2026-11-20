import { describe, expect, it } from 'vitest';

import { deadlineWarnings } from './jobDeadline';
import { addDays } from './jobs';

const today = '2026-11-21';

describe('deadlineWarnings', () => {
  it('flags a deadline of today or earlier', () => {
    expect(deadlineWarnings({ deadline: today, today })).toEqual(['past_or_today']);
    expect(deadlineWarnings({ deadline: '2026-11-01', today, effortDays: 3 })).toEqual(['past_or_today']);
  });

  it('flags a deadline more than 365 days away', () => {
    expect(deadlineWarnings({ deadline: addDays(today, 366), today })).toEqual(['too_far']);
    expect(deadlineWarnings({ deadline: addDays(today, 365), today })).toEqual([]);
  });

  it('flags a deadline closer than the work days', () => {
    expect(deadlineWarnings({ effortDays: 10, deadline: addDays(today, 5), today })).toContain('shorter_than_effort');
    expect(deadlineWarnings({ effortDays: 10, deadline: addDays(today, 10), today })).toEqual([]);
  });

  it('flags a duration shorter than the work days', () => {
    expect(deadlineWarnings({ effortDays: 5, durationDays: 3, deadline: addDays(today, 30), today })).toEqual(['duration_below_effort']);
  });

  it('is quiet for a consistent timeline or an unset deadline', () => {
    expect(deadlineWarnings({ effortDays: 5, durationDays: 10, deadline: addDays(today, 10), today })).toEqual([]);
    expect(deadlineWarnings({ effortDays: 5, deadline: '', today })).toEqual([]);
  });
});
