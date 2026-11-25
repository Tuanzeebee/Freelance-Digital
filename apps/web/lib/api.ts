// API client for the gateway (`/api/v1`, proxied same-origin by next.config
// rewrites). Speaks the backend envelope {success, data, error, meta}.
//
// Tokens: the access token lives only in memory (never localStorage); the
// refresh token is an httpOnly cookie set by user-service for
// `X-Client-Type: web` clients (decision D1). A 401 triggers one shared
// refresh and a single retry.

export const API_BASE = `${process.env.NEXT_PUBLIC_API_BASE ?? ''}/api/v1`;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface Envelope<T> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string; details?: unknown } | null;
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionEnd: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

// UI language, sent as Accept-Language so backend mails (OTP, reset, report
// confirmation) go out in the language the user is reading.
let uiLang: 'vi' | 'en' = 'vi';
export function setApiLang(lang: 'VN' | 'EN') {
  uiLang = lang === 'EN' ? 'en' : 'vi';
}

export function getAccessToken() {
  return accessToken;
}

/** Called when a refresh fails: the session is over (logged out elsewhere, expired). */
export function onSessionExpired(fn: (() => void) | null) {
  onSessionEnd = fn;
}

export interface TokenClaims {
  sub: string;
  username?: string;
  roles: string[];
  wallet?: string;
  exp: number;
}

/** Decodes the access token payload for UI decisions only — the backend
 * verifies every request; nothing here is trusted for authorization. */
export function tokenClaims(token = accessToken): TokenClaims | null {
  if (!token) return null;
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '=')));
    return { sub: json.sub, username: json.username || undefined, roles: json.roles ?? [], wallet: json.wallet || undefined, exp: json.exp };
  } catch {
    return null;
  }
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Skip the 401 → refresh → retry dance (used by the auth calls themselves). */
  noRefresh?: boolean;
}

async function send(path: string, opts: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { 'X-Client-Type': 'web', 'Accept-Language': uiLang, ...opts.headers };
  const multipart = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  if (opts.body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return fetch(API_BASE + path, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: multipart ? opts.body as FormData : opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
    signal: opts.signal,
  });
}

export interface ApiResponse<T> {
  status: number;
  data: T;
  headers: Headers;
}

async function parse<T>(res: Response): Promise<ApiResponse<T>> {
  if (res.status === 204) return { status: 204, data: undefined as T, headers: res.headers };
  let env: Envelope<T> | null = null;
  try {
    env = (await res.json()) as Envelope<T>;
  } catch {
    // gateway HTML error page, empty body, network proxy…
  }
  if (!res.ok || !env || env.success === false) {
    const err = env?.error;
    throw new ApiError(
      res.status,
      err?.code ?? (res.status >= 500 ? 'SERVER_ERROR' : 'HTTP_' + res.status),
      err?.message ?? res.statusText ?? 'Request failed',
      err?.details,
    );
  }
  return { status: res.status, data: env.data as T, headers: res.headers };
}

export interface AuthPayload {
  access_token: string;
  account?: { id: string; email: string; username?: string; display_name?: string };
}

/** Exchanges the refresh cookie for a new access token (single-flight). */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'X-Client-Type': 'web' },
        credentials: 'same-origin',
      });
      const { data } = await parse<AuthPayload>(res);
      accessToken = data.access_token;
      return true;
    } catch {
      accessToken = null;
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** send + one refresh-and-retry on 401. */
async function sendAuthed(path: string, opts: RequestOptions): Promise<Response> {
  let res = await send(path, opts);
  if (res.status === 401 && !opts.noRefresh) {
    if (await refreshSession()) {
      res = await send(path, opts);
    } else {
      onSessionEnd?.();
    }
  }
  return res;
}

/** Full response: status/headers matter for 200 vs 202 and ETags. */
export async function request<T>(path: string, opts: RequestOptions = {}): Promise<ApiResponse<T>> {
  return parse<T>(await sendAuthed(path, opts));
}

/** The untouched Response for binary bodies (file downloads); errors still throw ApiError. */
export async function fetchRaw(path: string, opts: RequestOptions = {}): Promise<Response> {
  const res = await sendAuthed(path, opts);
  if (!res.ok) await parse<never>(res);
  return res;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  return (await request<T>(path, opts)).data;
}

const SERVER_TROUBLE = {
  VN: 'Hệ thống đang gặp trục trặc, vui lòng thử lại sau ít phút.',
  EN: 'The system is having trouble right now, please try again in a moment.',
};
const OFFLINE = {
  VN: 'Không kết nối được tới máy chủ, hãy kiểm tra mạng rồi thử lại.',
  EN: 'Could not connect to the server, check your connection and try again.',
};

// Privy sign-in error codes (PrivyErrorCode) in words an end user can act on.
const PRIVY_ERRORS: Record<string, { VN: string; EN: string }> = {
  invalid_captcha: {
    VN: 'Không xác minh được bạn là người thật. Hãy tắt VPN hoặc tiện ích chặn quảng cáo, tải lại trang rồi thử lại.',
    EN: 'We could not confirm you are human. Turn off any VPN or ad blocker, reload the page and try again.',
  },
  invalid_credentials: {
    VN: 'Mã xác nhận không đúng hoặc đã hết hạn. Hãy kiểm tra email và nhập lại, hoặc gửi mã mới.',
    EN: 'The code is wrong or has expired. Check your email and try again, or send a new code.',
  },
  too_many_requests: {
    VN: 'Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.',
    EN: 'Too many attempts. Please wait a few minutes and try again.',
  },
  disallowed_login_method: {
    VN: 'Cách đăng nhập này tạm thời chưa dùng được. Hãy chọn cách đăng nhập khác.',
    EN: 'This sign-in method is not available right now. Please choose another one.',
  },
  disallowed_plus_email: {
    VN: 'Không dùng được địa chỉ email có dấu "+". Hãy dùng địa chỉ email chính.',
    EN: 'Email addresses with "+" are not accepted. Please use your main address.',
  },
  linked_to_another_user: {
    VN: 'Tài khoản này đã được liên kết với một người dùng Prova khác.',
    EN: 'This account is already linked to another Prova user.',
  },
  oauth_account_suspended: {
    VN: 'Tài khoản Google hoặc GitHub của bạn đang bị nhà cung cấp tạm khoá.',
    EN: 'Your Google or GitHub account is suspended by the provider.',
  },
  allowlist_rejected: { VN: 'Tài khoản này chưa được phép đăng nhập vào Prova.', EN: 'This account is not allowed to sign in to Prova yet.' },
  oauth_user_denied: { VN: 'Bạn đã huỷ đăng nhập.', EN: 'You cancelled the sign-in.' },
  identity_token_missing: {
    VN: 'Hệ thống đăng nhập đang được cấu hình. Vui lòng thử lại sau ít phút.',
    EN: 'Sign-in is being set up. Please try again in a few minutes.',
  },
};
PRIVY_ERRORS.captcha_failure = PRIVY_ERRORS.captcha_timeout = PRIVY_ERRORS.invalid_captcha;
PRIVY_ERRORS.exited_auth_flow = PRIVY_ERRORS.oauth_user_denied;
const PRIVY_UNKNOWN = {
  VN: 'Đăng nhập chưa thành công. Vui lòng thử lại.',
  EN: 'Sign-in did not go through. Please try again.',
};

/**
 * A human message for an error, in the UI language. A plain string is a Privy error code
 * (login.onError); a thrown Privy error carries the same code in privyErrorCode.
 */
export function errorMessage(err: unknown, lang: 'VN' | 'EN' = 'VN'): string {
  const privyCode = typeof err === 'string' ? err : (err as { privyErrorCode?: string } | null)?.privyErrorCode;
  if (privyCode) return (PRIVY_ERRORS[privyCode] ?? PRIVY_UNKNOWN)[lang];
  if (err instanceof ApiError) {
    const vn: Record<string, string> = {
      UNAUTHORIZED: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.',
      ACCOUNT_DELETION_PENDING: 'Tài khoản này đang chờ xoá nên không đăng nhập được. Liên hệ Prova nếu bạn cần hỗ trợ.',
      DELETION_EMAIL_MISMATCH: 'Thông tin xác nhận không khớp với tài khoản.',
      STAFF_ACCOUNT: 'Tài khoản nhân sự không tự xoá được. Hãy liên hệ quản trị viên.',
      FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
      NOT_FOUND: 'Không tìm thấy dữ liệu.',
      // Also the 10 jobs / 24h posting quota (same code), so no "a few minutes" promise.
      RATE_LIMITED: 'Bạn đã vượt giới hạn thao tác cho phép, vui lòng thử lại sau.',
      WALLET_NOT_FOUND: 'Không thấy ví của tài khoản trong cửa sổ này. Hãy mở bằng trình duyệt có cài ví đó (cửa sổ ẩn danh thường tắt tiện ích ví), hoặc tải lại trang rồi thử lại.',
      WALLET_REQUIRED: 'Cần đăng nhập bằng ví đã liên kết để thực hiện thao tác này.',
      EMBEDDED_WALLET_USE_PRIVY: 'Ví Prova (ví nhúng) chỉ đăng nhập được bằng Google, GitHub hoặc mã email.',
      WALLET_NOT_PRIMARY: 'Ví đang kết nối không phải ví chính của tài khoản. Hãy chuyển sang ví chính trong ví của bạn rồi thử lại.',
      SEARCH_UNAVAILABLE: 'Tìm kiếm tạm thời gián đoạn, hãy dùng danh sách Marketplace.',
      PRECONDITION_FAILED: 'Tài sản vừa được thay đổi ở nơi khác, hãy tải lại rồi sửa tiếp.',
      DOWNLOAD_EXPIRED: 'Link tải đã hết hạn hoặc hết lượt, hãy tạo link mới.',
      SERVER_ERROR: SERVER_TROUBLE.VN,
      // escrow-service checkout
      SELF_PURCHASE: 'Bạn không thể mua tài sản của chính mình.',
      RAIL_UNAVAILABLE: 'Tài sản này chưa hỗ trợ phương thức thanh toán đã chọn.',
      OFFER_UNAVAILABLE: 'Tài sản hiện không còn được bán.',
      ALREADY_PURCHASED: 'Bạn đã mua tài sản này rồi.',
      ORDER_OPEN: 'Bạn còn một đơn chưa thanh toán bằng phương thức khác — hãy thanh toán hoặc huỷ đơn đó trước.',
      TX_ALREADY_USED: 'Giao dịch này đã được dùng cho một đơn khác.',
      WRONG_CHAIN: 'Giao dịch không nằm trên mạng Avalanche Fuji.',
      CLAIM_WINDOW_CLOSED: 'Đã hết thời hạn khiếu nại cho đơn này.',
      // post-release claims (ADR-053)
      CLAIM_WINDOW_OVER: 'Đã hết thời hạn báo lỗi sau mua cho đơn này. Nếu có mã độc hoặc vi phạm bản quyền, hãy dùng Báo cáo vi phạm.',
      NO_HOLDBACK: 'Đơn này không còn khoản giữ lại nào để hoàn, nên không gửi được yêu cầu hoàn tiền sau mua.',
      ALREADY_CLAIMED: 'Đơn này đã có một yêu cầu sau mua. Theo dõi ở mục Tranh chấp & Bản quyền.',
      USE_POST_RELEASE_CLAIM: 'Đơn đã hoàn tất. Hãy dùng nút Báo lỗi sau mua trong trang đơn hàng.',
      // testnet wallet (ADR-054)
      SANDBOX_REQUIRED: 'Chức năng này chỉ dành cho tài khoản sandbox do quản trị viên cấp.',
      SELLER_WALLET_MISSING: 'Người bán chưa chọn ví nhận token testnet.',
      CHAIN_MANAGED: 'Khoản này được thực hiện trên chain, không đánh dấu thủ công được.',
      TOPUP_QUOTA: 'Bạn đã dùng hết lượt nạp testnet hôm nay.',
      TOPUP_INVALID: 'Mã nạp không hợp lệ hoặc đã hết hạn.',
      // Shared by orders and jobs, so it names neither.
      INVALID_STATE: 'Dữ liệu đã chuyển sang trạng thái khác nên không thể thực hiện thao tác này, hãy tải lại.',
      // job-service
      POSTING_BLOCKED: 'Bạn tạm thời không thể đăng job vì đã có tệp tải lên bị phát hiện chứa mã độc.',
      ATTACHMENTS_PENDING: 'Một số tệp đính kèm vẫn đang được quét hoặc chưa tải lên xong.',
      ATTACHMENT_LIMIT: 'Job này đã đạt số tệp đính kèm tối đa.',
      SCAN_UNAVAILABLE: 'Hệ thống quét tệp đang bận, vui lòng thử lại sau ít phút.',
      OWN_JOB: 'Bạn không thể ứng tuyển vào job của chính mình.',
      ALREADY_APPLIED: 'Bạn đã ứng tuyển vào job này rồi.',
      // NDA (ADR-014)
      NDA_REQUIRED: 'Bạn cần ký NDA hiện hành của job này trước.',
      NDA_CHANGED: 'NDA vừa thay đổi ở nơi khác, hãy xem lại rồi xác nhận.',
      NDA_UNCHANGED: 'Nội dung NDA mới giống hệt phiên bản hiện hành.',
      NDA_VERSION_EXISTS: 'Nội dung này trùng một phiên bản NDA cũ.',
      NDA_FILE_SCANNING: 'File NDA vẫn đang được quét an toàn, hãy đợi rồi thử lại.',
      NDA_FILE_REJECTED: 'File NDA bị từ chối khi quét an toàn, hãy tải lên file khác.',
      // contracts (spec 2026-10-21-dot2)
      CONTRACT_EXISTS: 'Job này đã có một hợp đồng đang soạn, chờ ký hoặc đã ký.',
      CONTRACT_CHANGED: 'Hợp đồng vừa đổi sang phiên bản mới, hãy đọc lại rồi ký.',
      PARTY_INFO_REQUIRED: 'Cả hai bên phải điền tên pháp lý và địa chỉ trước khi ký.',
      NDA_LOCKED_BY_CONTRACT:
        'Hợp đồng đã gửi cho freelancer. Sửa hợp đồng (đưa về nháp) rồi mới tạo phiên bản NDA mới; hai bên sẽ phải ký lại.',
      // task boards (plan 2026-10-21-dot2-phan-b)
      BOARD_EXISTS: 'Hợp đồng này đã có bảng task.',
      BOARD_LOCKED: 'Hợp đồng đã kết thúc, bảng chỉ còn để xem.',
      COLUMN_NOT_EMPTY: 'Chuyển hết thẻ sang cột khác trước (kể cả thẻ đã lưu trữ).',
      // terminations (plan 2026-10-22-dot3-phan-b)
      TERMINATED_ON_JOB: 'Hợp đồng của bạn ở job này đã bị chấm dứt nên bạn không thể ứng tuyển lại.',
      ALREADY_RESPONDED: 'Bạn đã gửi giải trình cho lần chấm dứt này rồi.',
      // deliveries (docs/planning/delivery-milestone 05 §4)
      REVISIONS_EXHAUSTED: 'Milestone này đã hết lượt yêu cầu sửa. Bạn có thể nghiệm thu hoặc chấm dứt hợp đồng.',
      ALREADY_REVIEWED: 'Lần nộp này đã có quyết định, hãy tải lại.',
      REVIEW_WINDOW_CLOSED: 'Đã hết hạn nghiệm thu lần nộp này.',
      CONTRACT_COMPLETED: 'Mọi milestone đã được nghiệm thu, hợp đồng đã hoàn tất.',
      FILE_EXPIRED: 'File đã hết hạn lưu trữ; tên, dung lượng và mã băm vẫn còn để kiểm chứng.',
      // milestone payment record (ADR-062 G7)
      PAYMENT_CLOSED: 'Thanh toán của milestone này đã được xác nhận, hoặc hợp đồng chưa ký nên chưa ghi nhận được.',
      DECLARATION_OPEN: 'Lần ghi nhận trước vẫn đang chờ freelancer xác nhận.',
      DECLARATION_ANSWERED: 'Lần ghi nhận này đã được freelancer trả lời, hãy tải lại.',
      DECLARATIONS_EXHAUSTED: 'Milestone này đã có 3 lần ghi nhận thanh toán. Nếu vẫn chưa thống nhất, hãy liên hệ Prova.',
      // dispute-service: EIP-712 signed rulings and arbiter wallets (docs/escrow/01_DESIGN.md §6)
      SIGNATURE_REQUIRED: 'Cần ký quyết định bằng ví trọng tài đã được duyệt.',
      BAD_SIGNATURE: 'Chữ ký không hợp lệ.',
      SIGNATURE_EXPIRED: 'Chữ ký đã quá hạn (tối đa 15 phút), hãy ký lại.',
      SIGNER_NOT_ALLOWED: 'Ví vừa ký không phải ví trọng tài đang hiệu lực của bạn.',
      NONCE_REUSED: 'Chữ ký này đã được dùng, hãy ký lại.',
      STALE_CASE: 'Bằng chứng của case vừa thay đổi sau khi bạn ký. Tải lại case rồi ký lại.',
      WALLET_EXISTS: 'Bạn hoặc địa chỉ này đã có một ví trọng tài còn hiệu lực hay đang chờ duyệt. Thu hồi ví đó trước.',
      CLAIMED: 'Một kiểm duyệt viên khác đang xử lý case này.',
      NOT_CLAIMED: 'Nhận xử lý case trước khi ra quyết định.',
      // escrow-service: two-admin resolution (§4.8)
      SAME_ACTOR: 'Người duyệt phải khác người đề xuất và khác người đã gây ra lệnh này.',
      PROPOSAL_EXPIRED: 'Đề xuất đã quá 24 giờ, hãy đề xuất lại.',
      PROPOSAL_PENDING: 'Lệnh này đang có một đề xuất chờ duyệt.',
      NO_PROPOSAL: 'Lệnh này chưa có đề xuất nào.',
      LOOKUP_REQUIRED: 'Kết luận "thất bại" cần một lần tra cứu provider sau lúc đề xuất, trong 10 phút gần nhất, và provider trả "không tìm thấy".',
      // billing-service (ADR-048)
      KIND_NOT_ALLOWED: 'Gói của bạn vừa thay đổi nên không mua được lựa chọn này nữa, hãy tải lại trang.',
      PROVIDER_ERROR: 'Cổng thanh toán đang từ chối yêu cầu, hãy thử lại sau ít phút hoặc chọn VietQR.',
      NO_LIVE_PLAN: 'Bạn chưa có gói trả phí nào đang dùng.',
      INVOICE_NOT_EXPIRED: 'Mã thanh toán này vẫn còn hiệu lực, hãy dùng mã hiện tại.',
      INSUFFICIENT_CREDITS: 'Không đủ AI Credit cho lần này. Credit làm mới đầu tháng, hoặc nâng cấp gói để có thêm.',
      COST_CHANGED: 'Số Credit cần dùng vừa thay đổi, hãy xác nhận lại.',
      ACTION_UNAVAILABLE: 'Tính năng AI này đang tạm tắt.',
      INPUT_EMPTY: 'Hãy viết nội dung trước khi nhờ AI tối ưu.',
      INPUT_TOO_LONG: 'Nội dung quá dài để AI tối ưu, hãy rút gọn bớt.',
      IDEMPOTENCY_CONFLICT: 'Yêu cầu này đã được gửi với nội dung khác, hãy thử lại.',
      PROJECT_LIMIT_REACHED: 'Bạn đã dùng hết số dự án của gói hiện tại. Đóng bớt dự án hoặc nâng cấp gói để đăng thêm.',
    };
    const known = lang === 'VN' && vn[err.code];
    if (known) return known;
    // Raw 5xx text ("internal error", "Bad Gateway") means nothing to a user.
    if (err.status >= 500) return SERVER_TROUBLE[lang];
    return err.message;
  }
  // fetch() rejects with a TypeError when the network or the gateway is unreachable.
  if (err instanceof TypeError && /fetch|network|load failed/i.test(err.message)) return OFFLINE[lang];
  if (isWalletRequestPending(err)) return lang === 'VN'
    ? 'Ví đang có yêu cầu chờ xử lý. Hãy mở tiện ích ví để xác nhận hoặc hủy yêu cầu trước đó, rồi thử lại.'
    : 'A wallet request is already pending. Open your wallet extension to approve or reject the previous request, then try again.';
  if (isWalletRejection(err)) return lang === 'VN' ? 'Bạn đã từ chối trong ví.' : 'You rejected the request in your wallet.';
  // viem errors carry a one-line shortMessage; message has the whole stack of details.
  if (err instanceof Error) return (err as Error & { shortMessage?: string }).shortMessage ?? err.message;
  return lang === 'VN' ? 'Đã có lỗi xảy ra.' : 'Something went wrong.';
}

/** A pending wallet RPC (-32002), possibly wrapped by wagmi/viem. */
export function isWalletRequestPending(err: unknown): boolean {
  let e = err as { code?: number | string; cause?: unknown } | undefined;
  for (let depth = 0; e && depth < 10; depth++, e = e.cause as typeof e) {
    if (e.code === -32002 || e.code === '-32002') return true;
  }
  return false;
}

/** The user pressed "Reject" in the wallet (EIP-1193 4001, viem UserRejectedRequestError). */
export function isWalletRejection(err: unknown): boolean {
  for (let e = err as { code?: number; name?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.code === 4001 || e.name === 'UserRejectedRequestError') return true;
  }
  return false;
}
