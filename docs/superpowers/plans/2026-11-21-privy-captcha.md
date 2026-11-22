# Privy CAPTCHA (Phase 1a, B1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (owner chọn Native: tự làm trong session, không subagent, dừng sau Phase 1a để owner UAT). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đăng nhập Google/GitHub/email không còn kẹt ở "Không xác minh được bạn là người thật": nâng Privy 3.52.0, tải Privy sớm khi có ý định đăng nhập, và lỗi CAPTCHA tự tải lại trang tối đa 2 lần rồi mới báo lỗi.

**Architecture:** Mọi lần gọi cần CAPTCHA (`sendEmailCode`, `loginWithGoogle`, `loginWithGithub`) đi qua một wrapper trong `usePrivyLogin`. Gặp lỗi CAPTCHA thì wrapper lấy một lượt reload từ bộ đếm trong `sessionStorage` (tối đa 2 lượt / 5 phút), rồi `location.replace` sang URL handoff có sẵn (`?login=<method>#email=`, ADR-039). Sau reload, `ClientLayout` đọc handoff và `AuthView.autoStart` chạy lại đúng phương thức với email cũ. Hết lượt thì hiện lỗi kèm nút "Tải lại xác minh" (người dùng bấm, không tự lặp).

**Tech Stack:** Next.js 14, React 18.3, TypeScript, `@privy-io/react-auth` 3.52.0, Vitest + Testing Library.

**Spec:** phần "Audit" bên dưới + yêu cầu owner 21/11 (Phase 1a, phương án B1).

## Audit (tóm tắt, đã xong 21/11)

- CAPTCHA của Privy = Cloudflare Turnstile (sitekey của Privy). Privy Siteverify ở server của họ; backend Prova kiểm token Privy ở `privyExchange`.
- R1, bấm Google/GitHub khi Turnstile chưa có token (vừa mở đăng nhập, vừa Logout) → `captcha_failure` ngay: **Privy sửa ở 3.51.0** ("Fixed headless `initOAuth` … failing with `captcha_failure` after logout by executing captcha when needed"). Đã kiểm trong bundle 3.52.0: OAuth gọi chung hàm execute + chờ 20 s với email.
- R2, lỗi kẹt: Turnstile lỗi một lần thì status giữ `error` tới khi widget unmount hoặc tải lại trang. **Còn ở 3.52.0.**
- R3, token dùng một lần bị dùng lại ("Gửi mã" → "Gửi lại mã", hoặc gửi mã rồi bấm Google) → `invalid_captcha`. **Còn ở 3.52.0.**
- `useCaptcha` không được export ở 3.52.0, nên chỉ reload mới xoá được R2/R3 bằng đường chính thức (phương án B1).
- 3.49.1 → 3.52.0: changelog không có breaking change. Cần kiểm lại: 3.51.0 `userCanSign` luôn là boolean; 3.51.1 bỏ ví embedded không ký được khỏi danh sách ví; 3.52.0 bỏ wagmi khỏi cây dependency của react-auth (web tự cài wagmi).

## Global Constraints

- `@privy-io/react-auth` đúng `3.52.0` (pin, không `^`). Không thêm dependency khác.
- Giữ CAPTCHA của Privy. Không dùng `config.headless`, `@privy-io/react-auth/internal`, hay `window.turnstile`.
- Chỉ reload với mã `captcha_failure`, `captcha_timeout`, `invalid_captcha`, và chỉ từ `sendEmailCode` / `loginWithGoogle` / `loginWithGithub`.
- Tối đa **2** reload tự động trong **5 phút** (`CAPTCHA_RELOAD_LIMIT = 2`, `CAPTCHA_RELOAD_TTL_MS = 300_000`). Không đọc/ghi được storage thì không tự reload.
- Sau reload chỉ giữ email, đặt trong fragment URL như handoff hiện có, vì fragment không tới server. Không lưu OTP, CAPTCHA token, access/identity token.
- Log chỉ có: mã lỗi, phương thức, số lượt, ms từ lúc Privy ready, đã có iframe Turnstile hay chưa. Không có email, token, OTP.
- Không sửa backend, Flutter, Caddy/Cloudflare.
- Chỉ `apps/web` + lockfile gốc + ADR-010 phụ lục.
- Nhánh `fix/privy-captcha` tạo từ `origin/main` **sau khi owner duyệt plan này**.

## Review Focus

1. Reload sinh vòng lặp khi Turnstile hỏng hẳn (VPN chặn `challenges.cloudflare.com`): sau 2 lượt phải dừng và hiện nút. Test ở Task 1 (`claim` lần 3 → `null`) và Task 2 (lần 3 → reject + `captchaStuck`).
2. `sessionStorage` bị chặn hoặc giá trị hỏng: không reload (bị chặn), coi là 0 (hỏng). Test ở Task 1.
3. Lỗi xác thực khác (`invalid_credentials`, `too_many_requests`) hoặc lỗi ở `verifyEmailCode`: không bao giờ reload, OTP đang nhập không mất. Test ở Task 2.
4. Email có ký tự đặc biệt (`a+b@x.vn`) phải đi qua reload nguyên vẹn. Test round-trip qua `readLoginHandoff` ở Task 1.
5. Thành công thì xoá bộ đếm, để lỗi lúc khác vẫn có đủ 2 lượt. Test ở Task 2.

---

### Task 0: Nhánh + nâng Privy 3.52.0

**Files:**
- Modify: `apps/web/package.json:17`, `package-lock.json`

- [ ] **Step 1:** `git fetch origin && git switch -c fix/privy-captcha origin/main`. Kiểm `git status` sạch. Graphify cache untracked thì để nguyên, không commit.
- [ ] **Step 2:** Ở gốc repo: `npm install @privy-io/react-auth@3.52.0 --save-exact -w apps/web`.
- [ ] **Step 3:** `npm ls @privy-io/react-auth` cho ra đúng một bản `3.52.0`. Ghi lại các gói phụ đổi version trong lockfile (`git diff --stat package-lock.json` + `@privy-io/js-sdk-core` 0.80.0, `@walletconnect/*` 2.26.0) để đưa vào báo cáo.
- [ ] **Step 4:** Trong `apps/web`: `npm run typecheck && npm run lint && npm test` → xanh như trên main. Đọc lại `lib/useEmbeddedWallet.ts`, `lib/useActiveWallet.ts`, `lib/privyWallet.ts`: có chỗ nào đọc `userCanSign` như tri-state, hoặc dựa vào ví embedded không ký được nằm trong `useWallets()` không. Có thì sửa và thêm test ngay trong task này.
- [ ] **Step 5:** `npm run build` thành công.
- [ ] **Step 6: Commit** `chore(web): upgrade @privy-io/react-auth to 3.52.0`

### Task 1: `lib/captchaRetry.ts`: nhận diện lỗi, bộ đếm reload, URL, log

**Files:**
- Create: `apps/web/lib/captchaRetry.ts`
- Test: `apps/web/lib/captchaRetry.test.ts`

**Interfaces:**
- Consumes: `LoginHandoff`, `readLoginHandoff` từ `lib/nav.ts`.
- Produces:
  - `CAPTCHA_RELOAD_LIMIT = 2`, `CAPTCHA_RELOAD_TTL_MS = 300_000`
  - `type CaptchaMethod = 'email' | 'google' | 'github'`
  - `privyErrorCode(err: unknown): string | undefined`: chuỗi, hoặc `err.privyErrorCode`
  - `isCaptchaError(err: unknown): boolean`
  - `claimCaptchaReload(now?: number): number | null`: trả lượt 1 hoặc 2 và ghi lại; `null` khi đã hết lượt hoặc storage lỗi
  - `clearCaptchaReloads(): void`
  - `captchaRetryUrl(h: Extract<LoginHandoff, { method: CaptchaMethod }>, href: string): string`
  - `reloadForCaptcha(url: string): void` = `window.location.replace(url)` (tách riêng để test mock)
  - `logLoginFailure(f: { code: string; method: CaptchaMethod; attempt: number | null; msSinceReady: number | null }): void`

- [ ] **Step 1: Write the failing tests** trong `captchaRetry.test.ts`:
  - `isCaptchaError` true với `'captcha_failure'`, `'captcha_timeout'`, `'invalid_captcha'` và `{ privyErrorCode: 'invalid_captcha' }`; false với `'invalid_credentials'`, `'too_many_requests'`, `new Error('x')`, `null`.
  - `claimCaptchaReload(t)` lần lượt trả `1`, `2`, `null`. `claimCaptchaReload(t + 300_001)` trả `1`, vì TTL tính từ lượt đầu.
  - `sessionStorage.setItem('prova.captchaReloads', '{bad')` thì `claimCaptchaReload()` trả `1`.
  - `vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error() })` thì trả `null`.
  - Sau `clearCaptchaReloads()`, `claimCaptchaReload()` trả `1`.
  - `captchaRetryUrl({ method: 'email', email: 'a+b@x.vn' }, 'https://provaspace.app/?v=products')` giữ `v=products`, có `login=email`, hash `#email=a%2Bb%40x.vn`. Gán URL đó vào `history.replaceState` rồi gọi `readLoginHandoff()` ra lại `{ method: 'email', email: 'a+b@x.vn' }`.
  - `captchaRetryUrl({ method: 'google' }, …)` không có hash.
  - `logLoginFailure({ code: 'captcha_failure', method: 'email', attempt: 1, msSinceReady: 120 })` gọi `console.warn` đúng một lần. `JSON.stringify` các tham số không chứa `@` và có `turnstile: false` (jsdom không có iframe `challenges.cloudflare.com`).
- [ ] **Step 2:** `npx vitest run lib/captchaRetry.test.ts` → FAIL (module chưa có).
- [ ] **Step 3: Implement** trong `captchaRetry.ts`. Bộ đếm là key `prova.captchaReloads` = `{"n":number,"at":ms}` (`at` = lúc lượt 1). `try/catch` bao mọi lần truy cập storage. `logLoginFailure` ghi `console.warn('[auth] login failed', { ...f, turnstile: !!document.querySelector('iframe[src*="challenges.cloudflare.com"]') })`. Selector DOM công khai này chỉ để chẩn đoán, không điều khiển widget.
- [ ] **Step 4:** Chạy lại → PASS.
- [ ] **Step 5: Commit** `feat(web): bounded captcha reload counter and safe login logging`

### Task 2: `usePrivyLogin`: wrapper CAPTCHA, `captchaStuck`, `reloadCaptcha`

**Files:**
- Modify: `apps/web/lib/usePrivyLogin.ts` (các hàm `loginWithGoogle`, `loginWithGithub`, `sendEmailCode` ở cuối file; thêm state/ref)
- Test: `apps/web/lib/usePrivyLogin.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces, thêm vào giá trị trả về của `usePrivyLogin`:
  - `captchaStuck: boolean`: true khi lỗi CAPTCHA mà không còn lượt reload
  - `reloadCaptcha(): void`: `clearCaptchaReloads()` rồi `reloadForCaptcha(captchaRetryUrl(<handoff lần gọi gần nhất>, location.href))`

- [ ] **Step 1: Write the failing tests.** `vi.mock('./captchaRetry', …)` giữ hàm thật, chỉ thay `reloadForCaptcha` bằng `vi.fn()`. Mock Privy như các test hiện có. Các test:
  - `sendEmailCode('a@x.vn')` với `sendCode` ném `{ privyErrorCode: 'captcha_failure' }` → `reloadForCaptcha` được gọi với URL chứa `login=email` và `#email=a%40x.vn`, promise không reject (kiểm bằng race với timeout 50 ms), `captchaStuck` false.
  - Gọi lại tới lần thứ 3 (bộ đếm đã 2) → reject đúng lỗi gốc, không gọi `reloadForCaptcha`, `captchaStuck` true.
  - `loginWithGoogle()` với `initOAuth` ném `captcha_timeout` → URL có `login=google`, không có hash.
  - `sendCode` ném `invalid_credentials` → reject, không reload, `sessionStorage.getItem('prova.captchaReloads')` vẫn `null`.
  - `verifyEmailCode('123456')` với `loginWithCode` ném `invalid_captcha` → reject, không reload.
  - `sendCode` thành công sau một lượt đã dùng → `prova.captchaReloads` bị xoá.
  - `captchaStuck` true, gọi `reloadCaptcha()` → bộ đếm xoá, `reloadForCaptcha` được gọi với handoff email cũ.
  - Mỗi lỗi Privy (cả `invalid_credentials`) gọi `console.warn` một lần, payload không chứa email.
- [ ] **Step 2:** `npx vitest run lib/usePrivyLogin.test.ts` → các test mới FAIL, test cũ vẫn PASS.
- [ ] **Step 3: Implement.** `readyAt` ref lưu `Date.now()` khi `ready` lên true. Hàm nội bộ `guard(method, handoff, start)`:
  - `start()` thành công thì `clearCaptchaReloads()` và `setCaptchaStuck(false)`.
  - Lỗi: luôn `logLoginFailure`. Không phải lỗi CAPTCHA thì ném lại.
  - Lỗi CAPTCHA: `claimCaptchaReload()`. Có lượt thì `reloadForCaptcha(...)` và trả `new Promise<never>(() => {})`, vì trang đang rời đi nên không hiện lỗi. `null` thì `setCaptchaStuck(true)` rồi ném lại.
  - `lastHandoff` ref lưu handoff của lần gọi gần nhất. `verifyEmailCode` không đi qua `guard`.
  - Thứ tự hiện có (`setState(IDLE)`, `markFreshLogin()`) giữ nguyên.
- [ ] **Step 4:** Chạy lại cả file → PASS, toàn bộ test cũ vẫn xanh.
- [ ] **Step 5: Commit** `fix(web): reload at most twice on Privy captcha errors, then stop`

### Task 3: AuthView: nút "Tải lại xác minh"

**Files:**
- Modify: `apps/web/app/components/auth/AuthView.tsx:246-247` (`errorAlert`)
- Test: `apps/web/app/components/auth/AuthView.test.tsx`

**Interfaces:**
- Consumes: `privy.captchaStuck`, `privy.reloadCaptcha` (Task 2, qua `PrivyLoginContext`).

- [ ] **Step 1: Write the failing tests:**
  - Context có `captchaStuck: true` và có lỗi → có nút với accessible name "Tải lại xác minh" (EN "Reload verification"); bấm thì gọi `reloadCaptcha` một lần.
  - `captchaStuck: false` → không có nút.
  - Context `null` (Privy tắt) → không có nút.
- [ ] **Step 2:** `npx vitest run app/components/auth/AuthView.test.tsx` → FAIL.
- [ ] **Step 3: Implement:** khi `privy?.captchaStuck`, thêm nút phụ dưới `errorAlert`, dùng lại class nút phụ có sẵn trong file (theo `DESIGN.md`). Thông báo lỗi giữ nguyên chữ hiện tại của `invalid_captcha` trong `lib/api.ts`.
- [ ] **Step 4:** Chạy lại → PASS.
- [ ] **Step 5: Commit** `feat(web): manual captcha reload once automatic retries are used up`

### Task 4: Preload Privy khi hover/focus/touch nút Đăng nhập

**Files:**
- Create: `apps/web/lib/authIntent.ts`, Test: `apps/web/lib/authIntent.test.ts`
- Modify: `apps/web/app/components/shared/Header.tsx:419-421` (`#btn-nav-login`), `:623-625` (`#btn-mobile-login`): thêm `data-auth-intent`
- Modify: `apps/web/app/components/shared/ClientLayout.tsx:512-513`: state `authIntent`, thêm vào `needWallet`

**Interfaces:**
- Produces: `useAuthIntent(onIntent: () => void): void` gắn một listener uỷ quyền ở `document` (`pointerover`, `focusin`, `touchstart`, passive). Gọi `onIntent` khi target nằm trong `[data-auth-intent]`. Cleanup khi unmount.

- [ ] **Step 1: Write the failing tests** trong `authIntent.test.ts`: `pointerover`, `focusin`, `touchstart` trên phần tử con của `<button data-auth-intent>` đều gọi `onIntent`; trên phần tử khác thì không; sau unmount thì không gọi nữa.
- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3: Implement** `useAuthIntent`. Trong `ClientLayout`: `const [authIntent, setAuthIntent] = useState(false)`, gọi `useAuthIntent(() => setAuthIntent(true))` (chỉ khi chưa có session), và `needWallet = walletAtBoot || !!session || signInOpen || authIntent || WALLET_VIEWS.includes(currentView)`. Khi đó `PrivyProvider` mount, `ready`, và Turnstile của Privy chạy trước lúc bấm. Thêm `data-auth-intent` vào hai nút Header.
- [ ] **Step 4:** PASS. Thêm vào test `ClientLayout` hiện có (nếu có harness): render landing chưa hover thì không import `WalletProviders`, giữ ADR-056.
- [ ] **Step 5: Commit** `perf(web): start Privy and its captcha when the sign-in button is approached`

### Task 5: Kiểm tra tổng + ADR + graphify

**Files:**
- Modify: `docs/decisions/010-independent-login-privy-wallet.md`: thêm "Phụ lục 2026-11-21: CAPTCHA Privy" (nguyên nhân R1–R3, 3.52.0, B1 reload ≤2/5 phút, không headless, Phase 2 Cloudflare tách ADR riêng)

- [ ] **Step 1:** Trong `apps/web`: `npm run typecheck && npm run lint && npm test && npm run build`, tất cả xanh. Ghi số test.
- [ ] **Step 2:** Xác nhận diff không chạm `services/`, `apps/mobile/`, `infrastructure/`: `git diff --stat origin/main...` chỉ có `apps/web/**`, `package-lock.json`, `docs/**`.
- [ ] **Step 3:** `graphify update .`
- [ ] **Step 4: Commit** `docs(adr-010): Privy captcha addendum` (kèm graphify nếu có đổi)
- [ ] **Step 5:** Tự review diff (self-review, không subagent). Báo cáo owner: commit, file, dependency changes, kết quả test, những gì chưa tự động hoá được. **Dừng chờ UAT.** Không push/PR khi owner chưa bảo.

---

## Không tự động hoá được (nói rõ trong báo cáo)

- Turnstile thật thành công/thất bại: Playwright/headless luôn lỗi 600010. Unit test chỉ mock mã lỗi Privy, không giả lập CAPTCHA thật thành công.
- R1 thật sự hết sau nâng cấp, preload có làm Turnstile chạy sớm không, và token hết hạn sau 5 phút: chỉ kiểm được trên trình duyệt thật.

## Checklist UAT thủ công (trình duyệt thật: Chrome + một trình duyệt khác, local `npm run dev` hoặc staging)

Mở DevTools: tab Console lọc `[auth]`, tab Network/Elements tìm `challenges.cloudflare.com`.

| ID | Bước | Kỳ vọng |
|----|------|---------|
| U1 | Đăng nhập Google → Logout → bấm Google ngay (< 1 s) | Chuyển sang Google, không lỗi CAPTCHA |
| U2 | Như U1 với GitHub | Như trên |
| U3 | Email: nhập email → Gửi mã → nhập OTP | Vào workspace như cũ |
| U4 | Gửi mã → đợi hết cooldown → "Gửi lại mã" | Mã mới tới. Nếu Privy trả `invalid_captcha`: trang tự tải lại một lần, form email còn nguyên, mã được gửi lại tự động; Console có `[auth] login failed … attempt: 1` |
| U5 | Gửi mã → quay lại → bấm Google | Sang Google (có thể qua 1 lần reload) |
| U6 | DevTools → Network request blocking `challenges.cloudflare.com` → Gửi mã | Tự reload lần 1, lần 2, rồi dừng: lỗi + nút "Tải lại xác minh"; Console có attempt 1, 2, rồi `attempt: null`; **không reload lần 3** |
| U7 | Tiếp U6: bỏ chặn → bấm "Tải lại xác minh" | Tải lại, tự gửi mã, đăng nhập được |
| U8 | Như U6 nhưng đợi > 5 phút rồi thử lại | Có lại 2 lượt tự động |
| U9 | Mở modal, để > 5 phút, rồi Gửi mã | Gửi được (Privy tự làm mới token hết hạn) |
| U10 | Nhập OTP sai | Lỗi "Mã xác nhận không đúng…", **không reload**, OTP form giữ nguyên |
| U11 | Hover nút Đăng nhập, đợi 3 s, chưa bấm | Có iframe `challenges.cloudflare.com` trước khi bấm |
| U12 | Vào landing, không hover gì | Network không tải chunk Privy (ADR-056) |
| U13 | Đăng ký tài khoản mới bằng email và bằng Google | Onboarding chạy như cũ |
| U14 | Tài khoản có TOTP đăng nhập | Bước 2FA như cũ |
| U15 | Ví (MetaMask/OKX) đăng nhập, ví embedded hiện trong Ví | Như cũ (kiểm thay đổi ví của 3.51.x) |
| U16 | Tìm Console/Network: có email, OTP hoặc token trong log `[auth]` không | Không có |
| U17 | Mobile Flutter đăng nhập email OTP | Không đổi (không đụng tới) |

## Phase 2 (không làm đợt này)

Sau khi Phase 1a qua UAT: ADR riêng cho proxy Cloudflare, WAF managed rules, Managed Challenge chỉ cho HTML, rate-limit `/api/auth/*`. Bắt buộc: Caddy/Gateway tin dải IP Cloudflare và đọc `CF-Connecting-IP`; TLS Full (strict); MinIO và TURN giữ DNS only; không bật Bot Fight Mode toàn domain; không thêm Turnstile riêng cho Login/Register.
