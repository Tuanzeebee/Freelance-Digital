import { describe, expect, it } from 'vitest';

import { contactErrors, FIELD_FOR_CODE, isValidHandle, normalizeHandle, socialUrl } from './profileFields';

describe('social handles', () => {
  it('keeps only the username of a pasted profile link or @name', () => {
    expect(normalizeHandle('github', 'https://github.com/octocat/')).toBe('octocat');
    expect(normalizeHandle('github', 'www.github.com/octocat?tab=repos')).toBe('octocat');
    expect(normalizeHandle('twitter', 'https://x.com/jack')).toBe('jack');
    expect(normalizeHandle('twitter', 'twitter.com/jack/status/1')).toBe('jack');
    expect(normalizeHandle('twitter', '@jack')).toBe('jack');
    expect(normalizeHandle('telegram', 'https://t.me/prova_support')).toBe('prova_support');
    expect(normalizeHandle('telegram', ' @prova_support ')).toBe('prova_support');
    expect(normalizeHandle('github', 'gitlab.com/someone')).toBe('gitlab.com/someone'); // another site stays visible as invalid
  });

  it('accepts what each network allows, like user-service', () => {
    expect(isValidHandle('github', 'octo-cat')).toBe(true);
    expect(isValidHandle('github', '-octocat')).toBe(false);
    expect(isValidHandle('github', 'octo--cat')).toBe(false);
    expect(isValidHandle('github', 'a'.repeat(40))).toBe(false);
    expect(isValidHandle('twitter', 'jack_dorsey')).toBe(true);
    expect(isValidHandle('twitter', 'a'.repeat(16))).toBe(false);
    expect(isValidHandle('telegram', 'prova_support')).toBe(true);
    expect(isValidHandle('telegram', 'abcd')).toBe(false);
    expect(isValidHandle('telegram', '1abcde')).toBe(false);
    expect(isValidHandle('telegram', 'abcde_')).toBe(false);
  });

  it('links stored handles, including legacy pasted URLs, and not invalid ones', () => {
    expect(socialUrl('github', 'octocat')).toBe('https://github.com/octocat');
    expect(socialUrl('github', 'https://github.com/octocat')).toBe('https://github.com/octocat');
    expect(socialUrl('telegram', 'prova_support')).toBe('https://t.me/prova_support');
    expect(socialUrl('twitter', 'not a handle')).toBeUndefined();
    expect(socialUrl('twitter', '')).toBeUndefined();
  });
});

describe('contactErrors', () => {
  it('reports each invalid changed field with its own message', () => {
    const errors = contactErrors({ email: 'bad', github: '-x', twitter: 'a'.repeat(16), telegram: 'abc', portfolioUrl: 'example.com' }, {}, 'EN');
    expect(Object.keys(errors).sort()).toEqual(['email', 'github', 'portfolioUrl', 'telegram', 'twitter']);
    expect(errors.telegram).toContain('5–32');
    expect(errors.portfolioUrl).toContain('https://');
  });

  it('ignores unchanged and cleared values, so an old value never blocks another save', () => {
    expect(contactErrors({ github: 'https://github.com/legacy' }, { github: 'https://github.com/legacy' }, 'EN')).toEqual({});
    expect(contactErrors({ telegram: '' }, { telegram: 'old_name' }, 'EN')).toEqual({});
    expect(contactErrors({ portfolioUrl: 'https://example.com/me', email: 'me@example.com' }, {}, 'VN')).toEqual({});
  });

  it('maps every user-service field code to a form field', () => {
    expect(FIELD_FOR_CODE).toEqual({
      INVALID_CONTACT_EMAIL: 'email', INVALID_GITHUB: 'github', INVALID_TWITTER: 'twitter', INVALID_TELEGRAM: 'telegram',
      INVALID_PORTFOLIO_URL: 'portfolioUrl', INVALID_TIMEZONE: 'timezone', INVALID_COUNTRY: 'country', INVALID_LOCATION: 'location',
    });
  });
});
