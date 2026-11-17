import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api, ApiError } from './api';
import { checkReport, submitFailure, submitReport, tokenFromSearch, verifyFailure, verifyReportEmail, type ReportInput } from './reports';

vi.mock('./api', async (original) => ({ ...await original<typeof import('./api')>(), api: vi.fn() }));

const TOKEN = 'A'.repeat(42) + 'w'; // 43 base64url chars = 32 bytes, as report_usecase.go emits

beforeEach(() => vi.mocked(api).mockReset());

describe('tokenFromSearch', () => {
  it('TokenFromSearch_WellFormed_ReturnsToken', () => {
    expect(tokenFromSearch(`?token=${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromSearch(`?token=${TOKEN}&utm=x`)).toBe(TOKEN);
  });

  it('TokenFromSearch_MissingOrMalformed_ReturnsNull', () => {
    expect(tokenFromSearch('')).toBeNull();
    expect(tokenFromSearch('?token=')).toBeNull();
    expect(tokenFromSearch('?token=short')).toBeNull();
    expect(tokenFromSearch(`?token=${TOKEN.slice(1)}+`)).toBeNull(); // '+' is base64, not base64url
    expect(tokenFromSearch(`?token=${TOKEN}A`)).toBeNull(); // one char too long
  });
});

describe('verifyReportEmail', () => {
  it('VerifyReportEmail_PostsTheTokenWithoutRefresh', async () => {
    vi.mocked(api).mockResolvedValue({ report_id: 'r', status: 'received', case_no: 'VIO-2026-000007' });
    await expect(verifyReportEmail(TOKEN)).resolves.toMatchObject({ case_no: 'VIO-2026-000007' });
    expect(api).toHaveBeenCalledWith('/reports/verify-email', { body: { token: TOKEN }, noRefresh: true });
  });
});

const draft = (over: Partial<ReportInput> = {}): ReportInput => ({
  claim_type: 'copyright', is_rights_holder: false, original_url: '', good_faith_ack: true,
  statement: 'x'.repeat(30), email: 'a@b.co', ...over,
});

describe('checkReport', () => {
  it('CheckReport_CountsCharactersLikeTheServer', () => {
    expect(checkReport(draft(), false)).toBeNull();
    expect(checkReport(draft({ statement: 'x'.repeat(29) }), false)).toBe('statement');
    expect(checkReport(draft({ statement: `  ${'x'.repeat(29)}  ` }), false)).toBe('statement'); // trimmed first
    expect(checkReport(draft({ statement: 'ử'.repeat(30) }), false)).toBeNull(); // Vietnamese letters count once
    expect(checkReport(draft({ statement: '😀'.repeat(30) }), false)).toBeNull(); // runes, not UTF-16 units
    expect(checkReport(draft({ statement: 'x'.repeat(5001) }), false)).toBe('statement');
  });

  it('CheckReport_LinkMustBeHttp', () => {
    expect(checkReport(draft({ original_url: 'https://example.com/a' }), false)).toBeNull();
    expect(checkReport(draft({ original_url: 'ftp://example.com' }), false)).toBe('url');
    expect(checkReport(draft({ original_url: 'not a link' }), false)).toBe('url');
    expect(checkReport(draft({ original_url: `https://e.com/${'a'.repeat(2000)}` }), false)).toBe('url');
  });

  it('CheckReport_EmailOnlyForGuests_GoodFaithAlways', () => {
    expect(checkReport(draft({ email: '' }), false)).toBeNull();
    expect(checkReport(draft({ email: '' }), true)).toBe('email');
    expect(checkReport(draft({ email: 'no-at-sign' }), true)).toBe('email');
    expect(checkReport(draft({ good_faith_ack: false }), false)).toBe('good_faith');
  });
});

describe('submitReport', () => {
  it('SubmitReport_SignedIn_SendsNoEmail_Guest_SendsIt', async () => {
    vi.mocked(api).mockResolvedValue({ report_id: 'r', status: 'received' });
    await submitReport('a 1', draft({ statement: ` ${'y'.repeat(30)} ` }), false);
    expect(api).toHaveBeenLastCalledWith('/assets/a%201/reports', {
      body: { claim_type: 'copyright', is_rights_holder: false, original_url: '', good_faith_ack: true, statement: 'y'.repeat(30) },
    });
    await submitReport('a', draft({ email: ' g@x.io ' }), true);
    expect(vi.mocked(api).mock.calls[1][1]).toMatchObject({ body: { email: 'g@x.io' } });
  });

  it('SubmitFailure_MapsTheServerRefusals', () => {
    expect(submitFailure(new ApiError(403, 'FORBIDDEN', 'x'))).toBe('own_asset');
    expect(submitFailure(new ApiError(409, 'USE_DISPUTE', 'x'))).toBe('use_dispute');
    expect(submitFailure(new ApiError(429, 'RATE_LIMITED', 'x'))).toBe('rate_limited');
    expect(submitFailure(new ApiError(404, 'NOT_FOUND', 'x'))).toBe('not_found');
    expect(submitFailure(new ApiError(400, 'VALIDATION_ERROR', 'x'))).toBe('invalid');
    expect(submitFailure(new Error('offline'))).toBe('error');
  });
});

describe('verifyFailure', () => {
  it('VerifyFailure_MapsStatusToWhatTheGuestIsTold', () => {
    expect(verifyFailure(new ApiError(404, 'NOT_FOUND', 'x'))).toBe('expired');
    expect(verifyFailure(new ApiError(429, 'RATE_LIMITED', 'x'))).toBe('rate_limited');
    expect(verifyFailure(new ApiError(500, 'SERVER_ERROR', 'x'))).toBe('error');
    expect(verifyFailure(new TypeError('Failed to fetch'))).toBe('error');
  });
});
