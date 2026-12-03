import { describe, expect, it } from 'vitest';

import { checkTone, checkedLine, codeLabel, notCheckedLines, statusLabel, type Check } from './verification';

const check = (over: Partial<Check>): Check => ({
  id: 'malware', status: 'not_run', coverage: 'none', checked: {}, skipped: {}, not_checked: [],
  evidence: 'none', does_not_prove: [], legacy: false, ...over,
});

describe('checkTone', () => {
  it('is green only for passed with full coverage', () => {
    expect(checkTone(check({ status: 'passed', coverage: 'full' }))).toBe('good');
    expect(checkTone(check({ status: 'passed', coverage: 'partial' }))).toBe('info');
    expect(checkTone(check({ id: 'similarity_reference', status: 'passed', coverage: 'partial' }))).toBe('info');
    expect(checkTone(check({ id: 'similarity_reference', status: 'not_covered' }))).toBe('muted');
    expect(checkTone(check({ status: 'attention', coverage: 'full' }))).toBe('warn');
    expect(checkTone(check({ status: 'failed', coverage: 'full' }))).toBe('bad');
    expect(checkTone(check({}))).toBe('muted');
  });

  it('never turns missing or unknown data into a pass', () => {
    const broken = [
      { status: 'passed', coverage: 'none' }, { status: 'passed' }, { status: 'passed', coverage: 'FULL' },
      { status: 'PASS', coverage: 'full' }, { coverage: 'full' }, {}, { status: null, coverage: null },
    ];
    for (const b of broken) expect(checkTone(b as unknown as Check), JSON.stringify(b)).toBe('muted');
    expect(checkTone(undefined as unknown as Check)).toBe('muted');
  });
});

describe('statusLabel', () => {
  it('says Not checked for what was not checked, in both languages', () => {
    expect(statusLabel('EN', check({}))).toBe('Not checked');
    expect(statusLabel('VN', check({}))).toBe('Chưa kiểm');
    expect(statusLabel('EN', check({ status: 'not_covered' }))).toBe('Not checked: nothing to compare');
    expect(statusLabel('VN', check({ status: 'not_covered' }))).toBe('Chưa kiểm: không có gì để so');
    expect(statusLabel('EN', check({ status: 'passed', coverage: 'partial' }))).toBe('Passed, partly checked');
    expect(statusLabel('EN', check({ status: 'passed', coverage: 'none' }))).toBe('Not checked');
    expect(statusLabel('EN', check({ status: 'attention' }))).toBe('Worth reading');
  });
});

describe('what was and was not checked', () => {
  const similarity = check({
    id: 'similarity_reference', status: 'not_covered', checked: { files: 0, of_files: 11, similar_files: 0 },
    skipped: { not_source_ext: 9, reason_not_recorded: 2 }, not_checked: ['prova_catalogue'],
    reference: { name: 'research-corpus', documents: 15429, contains_prova_assets: false },
  });

  it('shows the real fraction and the reference', () => {
    expect(checkedLine('EN', similarity)).toContain('0 / 11 files');
    expect(checkedLine('EN', similarity)).toContain('15,429');
    expect(checkedLine('VN', similarity)).toContain('0 / 11 tệp');
  });

  it('lists every skip reason and limit, and says modified copies are not detected', () => {
    const lines = notCheckedLines('EN', similarity).join('\n');
    expect(lines).toMatch(/9 files.*not supported source code/i);
    expect(lines).toMatch(/2 files.*reason not recorded/i);
    expect(lines).toMatch(/other sellers.*Prova/i);
    expect(lines).toMatch(/modified or near-duplicate copies/i);
  });

  it('a match is described without accusing anyone', () => {
    const line = checkedLine('EN', { ...similarity, status: 'attention', coverage: 'partial', checked: { files: 3, of_files: 3, similar_files: 2 } });
    expect(line).toContain('2 files');
    expect(line).toMatch(/not a copyright finding/i);
    expect(line).not.toMatch(/copied|stolen|infring/i);
  });

  it('an unknown code is shown, not hidden', () => {
    expect(codeLabel('EN', 'some_new_limit')).toBe('some new limit');
  });
});
