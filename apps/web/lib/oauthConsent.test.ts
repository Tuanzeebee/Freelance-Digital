import { beforeEach, describe, expect, it } from 'vitest';
import { buildApproveBody, isReturnPath, rememberReturnTo, takeReturnTo } from './oauthConsent';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('buildApproveBody', () => {
  it('keeps only the ticked scopes, once each', () => {
    expect(buildApproveBody(['search', 'search', 'ai.generate'])).toEqual({ decision: 'approve', scopes: ['search', 'ai.generate'] });
  });
  it('refuses an empty set', () => {
    expect(() => buildApproveBody([])).toThrow();
  });
  it('adds the authenticator code without spaces', () => {
    expect(buildApproveBody(['credits'], ' 123 456 ').mfa_code).toBe('123456');
  });
});

describe('return path', () => {
  beforeEach(() => sessionStorage.clear());
  it('stores and returns an allowed page once', () => {
    rememberReturnTo(`/connect/authorize?id=${ID}`);
    expect(takeReturnTo()).toBe(`/connect/authorize?id=${ID}`);
    expect(takeReturnTo()).toBeNull();
  });
  it('never stores another page or an outside URL', () => {
    for (const p of ['https://evil.example', '//evil.example', `/connect/authorize?id=${ID}&x=1`, '/?v=dashboard', `/ai/confirm/${ID}/../x`]) {
      expect(isReturnPath(p)).toBe(false);
      rememberReturnTo(p);
      expect(takeReturnTo()).toBeNull();
    }
    expect(isReturnPath(`/ai/confirm/${ID}`)).toBe(true);
  });
});
