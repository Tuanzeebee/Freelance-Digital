import { afterEach, describe, expect, it } from 'vitest';

import { readNav, writeNav } from './nav';

describe('nav (screen mirrored in the URL so a reload lands on it)', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('round-trips the screen through the query string', () => {
    writeNav({ v: 'dashboard', role: 'client', tab: 'apply-job', job: 'j-1' });
    expect(window.location.search).toBe('?v=dashboard&role=client&tab=apply-job&job=j-1');
    expect(readNav()).toEqual({ v: 'dashboard', role: 'client', tab: 'apply-job', job: 'j-1' });
  });

  it('merges a patch, and an empty value removes the key', () => {
    writeNav({ v: 'dashboard', role: 'client', tab: 'apply-job', job: 'j-1' });
    writeNav({ tab: 'manage-jobs', job: '' });
    expect(readNav()).toEqual({ v: 'dashboard', role: 'client', tab: 'manage-jobs' });
    writeNav({ v: '', role: '', tab: '' });
    expect(window.location.search).toBe('');
  });

  it('keeps unrelated params and replaces the history entry instead of adding one', () => {
    window.history.replaceState(null, '', '/?ref=mail');
    const before = window.history.length;
    writeNav({ v: 'pricing' });
    expect(window.location.search).toBe('?ref=mail&v=pricing');
    expect(window.history.length).toBe(before);
  });
});
