import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, ApiError, errorMessage, fetchRaw, getAccessToken, isWalletRejection, onSessionExpired, request, setAccessToken, tokenClaims } from './api';

const ok = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ success: true, data, meta: {} }), { status, headers });
const fail = (status: number, code: string, message = 'nope') =>
  new Response(JSON.stringify({ success: false, error: { code, message }, meta: {} }), { status });

const jwt = (payload: object) => `h.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.s`;

describe('api', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken(null);
  });
  afterEach(() => {
    fetchMock.mockReset();
    onSessionExpired(null);
  });

  it('unwraps the envelope and sends web client + bearer headers', async () => {
    setAccessToken('tok');
    fetchMock.mockResolvedValueOnce(ok({ id: 1 }));
    expect(await api('/assets/1')).toEqual({ id: 1 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/assets/1');
    expect(init.headers['X-Client-Type']).toBe('web');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(init.credentials).toBe('same-origin');
  });

  it('turns error envelopes into ApiError with code', async () => {
    fetchMock.mockResolvedValueOnce(fail(409, 'PRICE_REQUIRED', 'set prices'));
    await expect(api('/assets/1/list', { method: 'POST' })).rejects.toMatchObject({ status: 409, code: 'PRICE_REQUIRED' });
  });

  it('maps non-JSON gateway errors', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>502</html>', { status: 502 }));
    await expect(api('/x')).rejects.toMatchObject({ status: 502, code: 'SERVER_ERROR' });
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    setAccessToken('old');
    fetchMock
      .mockResolvedValueOnce(fail(401, 'UNAUTHORIZED'))
      .mockResolvedValueOnce(ok({ access_token: 'new' }))
      .mockResolvedValueOnce(ok({ fine: true }));
    expect(await api('/me')).toEqual({ fine: true });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/auth/refresh');
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer new');
    expect(getAccessToken()).toBe('new');
  });

  it('shares one refresh between concurrent 401s', async () => {
    setAccessToken('old');
    let refreshes = 0;
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth/refresh')) {
        refreshes++;
        await new Promise((r) => setTimeout(r, 10));
        return ok({ access_token: 'new' });
      }
      const auth = (init.headers as Record<string, string>).Authorization;
      return auth === 'Bearer new' ? ok('ok') : fail(401, 'UNAUTHORIZED');
    });
    await Promise.all([api('/a'), api('/b'), api('/c')]);
    expect(refreshes).toBe(1);
  });

  it('ends the session when refresh fails', async () => {
    const ended = vi.fn();
    onSessionExpired(ended);
    setAccessToken('old');
    fetchMock.mockResolvedValueOnce(fail(401, 'UNAUTHORIZED')).mockResolvedValueOnce(fail(401, 'INVALID_REFRESH'));
    await expect(api('/me')).rejects.toBeInstanceOf(ApiError);
    expect(ended).toHaveBeenCalled();
    expect(getAccessToken()).toBeNull();
  });

  it('exposes status and headers (202 / ETag)', async () => {
    fetchMock.mockResolvedValueOnce(ok({ retry_after: 3 }, 202, { ETag: '"123"' }));
    const res = await request('/assets/1/register-params');
    expect(res.status).toBe(202);
    expect(res.headers.get('ETag')).toBe('"123"');
  });

  it('decodes token claims for UI gating only', () => {
    const t = jwt({ sub: 'acc', roles: ['FREELANCER'], wallet: '0xabc', exp: 1 });
    expect(tokenClaims(t)).toEqual({ sub: 'acc', roles: ['FREELANCER'], wallet: '0xabc', exp: 1 });
    expect(tokenClaims('garbage')).toBeNull();
  });

  it('localizes known error codes', () => {
    expect(errorMessage(new ApiError(400, 'WALLET_REQUIRED', 'x'), 'VN')).toMatch(/ví/);
    expect(errorMessage(new ApiError(400, 'WALLET_REQUIRED', 'raw'), 'EN')).toBe('raw');
    expect(errorMessage(new ApiError(409, 'ALREADY_PURCHASED', 'x'), 'VN')).toMatch(/đã mua/);
    // ADR-053: a stale order page gets a sentence, not "unknown error"
    expect(errorMessage(new ApiError(409, 'CLAIM_WINDOW_OVER', 'x'), 'VN')).toMatch(/hết thời hạn báo lỗi/);
    expect(errorMessage(new ApiError(409, 'ALREADY_CLAIMED', 'x'), 'VN')).toMatch(/đã có một yêu cầu/);
    expect(errorMessage(new ApiError(409, 'NO_HOLDBACK', 'x'), 'VN')).toMatch(/không còn khoản/);
    expect(errorMessage(new ApiError(409, 'USE_POST_RELEASE_CLAIM', 'x'), 'VN')).toMatch(/Báo lỗi sau mua/);
    expect(errorMessage(new ApiError(409, 'BOARD_LOCKED', 'x'), 'VN')).toBe('Hợp đồng đã kết thúc, bảng chỉ còn để xem.');
    expect(errorMessage(new ApiError(409, 'COLUMN_NOT_EMPTY', 'x'), 'VN')).toMatch(/Chuyển hết thẻ sang cột khác trước/);
    expect(errorMessage(new ApiError(409, 'BOARD_EXISTS', 'x'), 'VN')).toMatch(/đã có bảng task/);
    expect(errorMessage(new ApiError(403, 'EMBEDDED_WALLET_USE_PRIVY', 'x'), 'VN')).toMatch(/Google, GitHub/);
  });

  it('turns Privy error codes into plain sentences, never the raw code', () => {
    // sendCode / loginWithCode throw PrivyClientError-like objects carrying privyErrorCode.
    const thrown = Object.assign(new Error('Invalid captcha'), { privyErrorCode: 'invalid_captcha' });
    expect(errorMessage(thrown, 'VN')).toMatch(/người thật/);
    expect(errorMessage(thrown, 'EN')).toMatch(/human/);
    expect(errorMessage('invalid_credentials', 'VN')).toMatch(/Mã xác nhận/);
    expect(errorMessage('too_many_requests', 'VN')).toMatch(/đợi/);
    for (const code of ['something_new', 'oauth_unexpected']) {
      expect(errorMessage(code, 'VN')).not.toContain(code);
      expect(errorMessage(code, 'VN')).toMatch(/thử lại/);
    }
  });

  it('never shows raw server errors: 5xx and network failures get a friendly retry message', () => {
    for (const lang of ['VN', 'EN'] as const) {
      const internal = errorMessage(new ApiError(500, 'INTERNAL', 'internal error'), lang);
      expect(internal).not.toMatch(/internal error/i);
      expect(internal).toMatch(lang === 'VN' ? /trục trặc.*thử lại/ : /try again/);
      expect(errorMessage(new ApiError(502, 'SERVER_ERROR', 'Bad Gateway'), lang)).toBe(internal);
      expect(errorMessage(new TypeError('Failed to fetch'), lang)).toMatch(lang === 'VN' ? /kết nối/ : /connect/);
    }
    // A specific 5xx code keeps its own message.
    expect(errorMessage(new ApiError(503, 'SCAN_UNAVAILABLE', 'x'), 'VN')).toMatch(/quét/);
  });

  it('recognizes wallet rejections, even wrapped', () => {
    const wrapped = Object.assign(new Error('Request failed'), { cause: { code: 4001 } });
    expect(isWalletRejection(wrapped)).toBe(true);
    expect(isWalletRejection(Object.assign(new Error('x'), { name: 'UserRejectedRequestError' }))).toBe(true);
    expect(isWalletRejection(new Error('insufficient funds'))).toBe(false);
    expect(errorMessage(wrapped, 'VN')).toMatch(/từ chối/);
    expect(errorMessage(Object.assign(new Error('long details'), { shortMessage: 'short' }))).toBe('short');
  });
  it('explains pending wallet permission requests even when wrapped by wagmi/viem', () => {
    for (const pending of [{code:-32002},{cause:{cause:{code:-32002}}},{code:'-32002'}]) {
      expect(errorMessage(pending,'VN')).toContain('Ví đang có yêu cầu chờ xử lý');
      expect(errorMessage(pending,'EN')).toContain('already pending');
    }
  });
});

describe('fetchRaw', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('old');
  });
  afterEach(() => {
    fetchMock.mockReset();
    onSessionExpired(null);
  });

  it('refreshes once on 401 and returns the raw response', async () => {
    fetchMock
      .mockResolvedValueOnce(fail(401, 'UNAUTHORIZED'))
      .mockResolvedValueOnce(ok({ access_token: 'new' }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    const res = await fetchRaw('/jobs/1/attachments/2/content');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer new');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('throws ApiError with the envelope code when not ok', async () => {
    fetchMock.mockResolvedValueOnce(fail(503, 'SCAN_UNAVAILABLE', 'busy'));
    await expect(fetchRaw('/x')).rejects.toMatchObject({ status: 503, code: 'SCAN_UNAVAILABLE' });
  });

  it('ends the session when the refresh fails', async () => {
    const ended = vi.fn();
    onSessionExpired(ended);
    fetchMock.mockResolvedValueOnce(fail(401, 'UNAUTHORIZED')).mockResolvedValueOnce(fail(401, 'UNAUTHORIZED'));
    await expect(fetchRaw('/x')).rejects.toMatchObject({ status: 401 });
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('has VN messages for the job flow codes', () => {
    for (const code of ['POSTING_BLOCKED', 'ATTACHMENTS_PENDING', 'ATTACHMENT_LIMIT', 'SCAN_UNAVAILABLE', 'OWN_JOB', 'ALREADY_APPLIED']) {
      expect(errorMessage(new ApiError(409, code, 'english original'), 'VN')).not.toBe('english original');
      expect(errorMessage(new ApiError(409, code, 'english original'), 'EN')).toBe('english original');
    }
  });

  it('job flow wording: no "Đơn hàng" on INVALID_STATE, no "vài phút" promise on RATE_LIMITED (10 jobs/24h)', () => {
    expect(errorMessage(new ApiError(409, 'INVALID_STATE', 'x'), 'VN')).not.toMatch(/Đơn hàng/);
    expect(errorMessage(new ApiError(429, 'RATE_LIMITED', 'x'), 'VN')).not.toMatch(/phút/);
    // Only files detected as malware ('infected') count towards the posting block.
    expect(errorMessage(new ApiError(403, 'POSTING_BLOCKED', 'x'), 'VN')).toMatch(/mã độc/);
  });
});
