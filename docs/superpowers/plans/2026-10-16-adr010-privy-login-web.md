# Đăng nhập Privy + ví nhúng (backend + web) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người dùng web đăng nhập bằng Google, GitHub hoặc mã email qua Privy. Lần đầu đăng nhập thì có ngay tài khoản Prova và ví nhúng trên Avalanche Fuji. Người dùng tự liên kết hoặc gỡ phương thức đăng nhập, bật 2FA thật, và tài khoản bị ban vẫn xem được ví và export key.

**Architecture:**
- Privy lo xác thực Google/GitHub/email. Client gửi access token và identity token của Privy tới `POST /auth/privy/exchange`.
- user-service xác minh hai token offline (ES256, `iss=privy.io`, `aud=PRIVY_APP_ID`), ánh xạ `privy_did → account_id` (bảng mới `privy_identities`), rồi cấp phiên Prova như hiện nay. Gateway, go-auth và refresh rotation **không đổi**.
- Web dùng `@privy-io/react-auth` ở chế độ headless, giữ giao diện hiện có. Ví nhúng được bọc thành connector wagmi v2.

**Tech Stack:** Go 1.26 toolchain · Fiber v2 · pgx v5 · golang-jwt v5 (đã có) · Next.js 14.2 · React 18.3 · wagmi v2 + viem · `@privy-io/react-auth` (mới, đã duyệt) · Vitest + Testing Library.

**Spec:** `docs/decisions/010-independent-login-privy-wallet.md` (Accepted 2026-10-16). Các quyết định owner chốt khi lập plan (2026-10-16):

- Plan này gồm **backend + web**. App Flutter có plan riêng.
- Owner đã có app Privy. App ID nằm trong `.env` gốc. Verification key owner bổ sung ở Task 5.
- App chỉ làm Android (dành cho plan Flutter).
- **Nối thật vào các màn có sẵn**, không làm trang mới. Phần mock không liên quan giữ nguyên.
- 2FA **tuỳ chọn** cho mọi người. Đợt này chỉ nối thật màn bật 2FA và hỏi mã ở bước exchange.
- Chế độ chỉ ví gồm **địa chỉ, số dư, export key**. Không có form chuyển tiền.
- **CP6 đóng ngay.** k6 đạt; mục Helm chấp nhận ở mức lint + template.
- **Dọn code OAuth/mã email cũ (P5) để đợt sau.** Đợt này chỉ ẩn khỏi UI.
- Giữ hướng A (Privy lo đăng nhập + ví). Owner đã cân nhắc và bỏ phương án tự làm ví.

## Global Constraints

- **Dependency mới chỉ có `@privy-io/react-auth`**, cài `--save-exact`. Go **không** thêm module nào: ES256 dùng `crypto/ecdsa` (stdlib) cùng `github.com/golang-jwt/jwt/v5` đã có.
- **Toolchain:** Go test chạy trong container (Windows Application Control chặn `*.test.exe`):
  `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/user-service -e GOTOOLCHAIN=local golang:1.26-alpine go test ./...`
  (chạy từ gốc worktree; user-service import `packages/go-auth` qua replace nên phải mount cả repo).
- **Kiến trúc Go:** `handler → usecase → repository → entity`. Lỗi luôn wrap `fmt.Errorf("<Type>.<Method>: %w", err)`. SQL chỉ dùng tham số. Ghi nhiều bước thì chạy trong `u.tx.WithinTx`.
- **Response** theo envelope chuẩn (`OK`, `Fail`, `Accepted` trong `internal/handler/response.go`). Mọi endpoint public phải có rate limit.
- **Phiên:** access 15 phút, refresh 7 ngày, không đổi. Token Privy dùng một lần ở exchange, **không lưu, không log**.
- **Web3:** chỉ wagmi v2 + viem, không ethers. Chain Fuji 43113. Theo ADR-011, số dư AVAX gắn nhãn demo và **không quy đổi** ra USD hay VND.
- **Migration** tiếp theo là `0009`.
- **Privy app secret không được dùng trong code.** Nó chỉ nằm trong `.env`.
- **Commit** theo Conventional Commits và kết thúc bằng dòng `Co-Authored-By` theo cấu hình phiên.

## Review Focus

1. **Hai tab hoặc bấm đúp khi đăng nhập lần đầu:** hai exchange cùng `privy_did` chạy song song phải ra **một** tài khoản → test `TestPrivyExchange_ConcurrentFirstLogin_OneAccount` (Task 3).
2. **Ghép token của hai người** (access token của A, identity token của B) phải bị từ chối, không tạo gì → `TestPrivyExchange_SubjectMismatch_Rejected` (Task 3).
3. **Token của app Privy khác, hết hạn, hoặc `alg` lạ** phải bị từ chối → `TestVerifyAccess_RejectsBadTokens` (Task 2).
4. **Ví nhúng xuất hiện sau exchange** (identity token đầu chưa có ví): `sync` sau đó phải gắn ví đúng một lần, gọi lại không tạo dòng trùng → `TestPrivySync_NewEmbeddedWallet_AttachedOnce` (Task 3).
5. **Tải lại trang khi đã có phiên Prova:** không được exchange lần nữa → test `skips exchange when a Prova session already exists` (Task 7).

---

### Task 0: Đóng CP6, commit tài liệu, tạo worktree

**Files:**
- Modify: `services/user-service/01_AUTH_WALLET.md` (§13 Definition of Done)
- Modify: `docs/decisions/2026-07-17-module01-login-p95-staging.md` (dòng trạng thái)
- Commit sẵn: `services/user-service/scripts/k6/auth_load.js`, `docs/decisions/010-independent-login-privy-wallet.md`, `docs/decisions/005-passwordless-auth.md`, `docs/decisions/007-embedded-wallet.md`, `.env.example`, file plan này

- [ ] **Step 1: Tick DoD §13.** Thay dòng k6 bằng: `- [x] k6 theo ADR-010 §5.1 (thay /login mật khẩu): đạt 2026-10-16 @100 rps — email_verify p95 14.0ms, siwe_verify 43.5ms, refresh 6.1ms, /me 2.4ms, gateway reject p99 1.15ms (6001/6001 bị chặn), 0 lỗi 5xx`. Dòng Helm đổi thành `- [x] Helm chart: lint + template pass; chưa deploy k3s vì chưa có cụm (owner chấp nhận 2026-10-16)`. Tick các dòng còn lại đã đạt từ Phase 6.
- [ ] **Step 2:** Dòng trạng thái của decision log 2026-07-17 đổi thành `Superseded (2026-10-16) bởi ADR-010 §5.1 (Q5)`.
- [ ] **Step 3: Commit trên `feature/job-posting`, chỉ các path ở trên.** Cây làm việc đang chứa thay đổi ADR-011 của phiên khác, nên **không** `git add -A`.
  ```bash
  git add services/user-service/01_AUTH_WALLET.md docs/decisions/2026-07-17-module01-login-p95-staging.md \
    services/user-service/scripts/k6/auth_load.js docs/decisions/010-independent-login-privy-wallet.md \
    docs/decisions/005-passwordless-auth.md docs/decisions/007-embedded-wallet.md .env.example \
    docs/superpowers/plans/2026-10-16-adr010-privy-login-web.md
  git commit -m "docs(auth): ADR-010 Privy login, CP6 sign-off with live-path k6"
  ```
- [ ] **Step 4: Tạo worktree** bằng skill `superpowers:using-git-worktrees`: nhánh `feature/auth-privy`, tách từ commit vừa tạo, đặt ở `D:/Cap2BlockChain/Freelance-Digital-privy`. Chép `.env` gốc sang worktree (file này bị git bỏ qua).

---

### Task 1: Bảng `privy_identities`, entity và repository

**Files:**
- Create: `services/user-service/migrations/0009_privy_identities.up.sql`, `.down.sql`
- Create: `services/user-service/internal/entity/privy.go`
- Create: `services/user-service/internal/repository/privy_repository.go`
- Modify: `services/user-service/internal/repository/querier.go` (thêm `Privy` vào `Repos` và `NewRepos`)

**Interfaces:**
- Produces:
  ```go
  // entity
  type LinkedMethod struct { Type string `json:"type"`; Label string `json:"label"` } // Type: email | google_oauth | github_oauth
  type PrivyIdentity struct { AccountID uuid.UUID; DID string; ContactEmail string; LinkedMethods []LinkedMethod; SyncedAt time.Time }
  // repository
  type PrivyRepository interface {
      GetByDID(ctx context.Context, did string) (*entity.PrivyIdentity, error)            // ErrNotFound
      GetByAccount(ctx context.Context, accountID uuid.UUID) (*entity.PrivyIdentity, error) // ErrNotFound
      Insert(ctx context.Context, p *entity.PrivyIdentity) error                           // ErrDuplicate khi trùng did hoặc account
      UpdateSnapshot(ctx context.Context, accountID uuid.UUID, contactEmail string, methods []entity.LinkedMethod, at time.Time) error
  }
  ```

- [ ] **Step 1: Viết migration up.**
  ```sql
  CREATE TABLE IF NOT EXISTS privy_identities (
      account_id     UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      privy_did      TEXT NOT NULL UNIQUE,      -- Privy DID, never the email (ADR-010 §3.2)
      contact_email  TEXT,                      -- verified email from Privy; NOT accounts.email (UNIQUE)
      linked_methods JSONB NOT NULL DEFAULT '[]',
      synced_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ```
  Bản down là `DROP TABLE IF EXISTS privy_identities;`.
- [ ] **Step 2: Implement `pgPrivyRepository`** theo mẫu `oauth_repository.go`. Lỗi unique violation (`23505`) đổi thành `ErrDuplicate`, giống cách `oauth_repository.go:67` đang làm. `contact_email` rỗng thì ghi NULL.
- [ ] **Step 3: Chạy migration lên, xuống, lên** trên Postgres của compose (container `migrate/migrate:v4.17.1` trong network `freelance-digital_default`, `MSYS_NO_PATHCONV=1`). Expected: cả ba lần không lỗi.
- [ ] **Step 4:** `go vet ./...` trong container. Expected: không có output.
- [ ] **Step 5: Commit** `feat(user-service): privy_identities table and repository`.

---

### Task 2: Gói `internal/privy`: xác minh token offline

**Files:**
- Create: `services/user-service/internal/privy/privy.go`
- Test: `services/user-service/internal/privy/privy_test.go`

**Interfaces:**
- Produces:
  ```go
  var ErrInvalidToken = errors.New("privy: invalid token")
  type Identity struct {
      DID            string
      ContactEmail   string                // email đăng nhập > email Google > email GitHub; "" nếu không có
      DisplayName    string                // tên Google > username GitHub > phần trước @ của email
      EmbeddedWallet string                // địa chỉ ví Privy (lowercase 0x...), "" nếu chưa có
      Methods        []entity.LinkedMethod // chỉ email / google_oauth / github_oauth, không có ví
  }
  func NewVerifier(appID, verificationKeyPEM string) (*Verifier, error) // nhận PEM có "\n" escape; chỉ chấp nhận EC P-256
  func (v *Verifier) VerifyAccess(raw string) (did string, err error)
  func (v *Verifier) VerifyIdentity(raw string) (*Identity, error)
  ```
- Định dạng `linked_accounts` mà parser chấp nhận (claim kiểu **chuỗi JSON**, snake_case). Task 7 sẽ đối chiếu với token thật:
  `{"type":"email","address":…}`, `{"type":"google_oauth","subject":…,"email":…,"name":…}`, `{"type":"github_oauth","subject":…,"username":…,"email":…}`, `{"type":"wallet","address":…,"chain_type":"ethereum","wallet_client_type":"privy"}`.

- [ ] **Step 1: Viết test lỗi trước.** Test helper sinh khoá `ecdsa.GenerateKey(elliptic.P256(), rand.Reader)` rồi ký bằng `jwt.SigningMethodES256`.
  - `TestVerifyAccess_ValidToken_ReturnsDID`: `sub="did:privy:abc"`, `iss="privy.io"`, `aud="app-1"`, exp sau 1h → trả `"did:privy:abc"`.
  - `TestVerifyAccess_RejectsBadTokens` (bảng): `iss="evil"`, `aud="other-app"`, đã hết hạn 1 phút, ký bằng khoá P-256 khác, `alg=none`, HS256, `"not.a.jwt"` → mọi trường hợp đều `errors.Is(err, ErrInvalidToken)`.
  - `TestVerifyIdentity_ParsesLinkedAccounts`: linked_accounts gồm email `an@gmail.com`, Google (`name:"An"`), ví Privy `0xABC…`, ví MetaMask `0xDEF…` (`wallet_client_type:"metamask"`) → `ContactEmail=="an@gmail.com"`, `DisplayName=="An"`, `EmbeddedWallet=="0xabc…"` (lowercase), `Methods` đúng 2 phần tử `[email, google_oauth]`.
  - `TestVerifyIdentity_GitHubPrivateEmail_NoContactEmail`: chỉ có github_oauth với `email:null`, `username:"anvo"` → `ContactEmail==""`, `DisplayName=="anvo"`, không lỗi.
  - `TestNewVerifier_AcceptsEscapedNewlines`: PEM có `\n` dạng chữ → không lỗi.
  - `TestNewVerifier_RejectsNonP256Key`: khoá RSA → có lỗi.
- [ ] **Step 2: Chạy test** `… go test ./internal/privy/ -v`. Expected: FAIL vì package chưa có.
- [ ] **Step 3: Implement.** Dùng `jwt.Parse` với `jwt.WithValidMethods([]string{"ES256"})`, `jwt.WithIssuer("privy.io")`, `jwt.WithAudience(appID)`, `jwt.WithExpirationRequired()`, `jwt.WithLeeway(30*time.Second)`. Lỗi từ thư viện wrap thành `ErrInvalidToken`. `linked_accounts` bị thiếu hoặc không parse được thì coi như rỗng.
- [ ] **Step 4: Chạy lại.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(user-service): offline Privy token verifier`.

---

### Task 3: Usecase `PrivyExchange` và `PrivySync`

**Files:**
- Create: `services/user-service/internal/usecase/privy_auth.go`
- Modify: `services/user-service/internal/usecase/auth_usecase.go` (field mới trong `AuthDeps`/`AuthUsecase`, thêm lỗi `ErrPrivyNotConfigured`, `ErrPrivyIdentityMismatch`)
- Test: `services/user-service/internal/usecase/privy_auth_test.go` (+ `fakePrivyRepo`; thêm field `privy *fakePrivyRepo` vào `authFixture`, helper `fx.withPrivy(t)` trả về hàm mint token)

**Interfaces:**
- Consumes: `privy.Verifier`, `privy.Identity` (Task 2); `repository.PrivyRepository` (Task 1).
- Produces:
  ```go
  // AuthDeps: Privy *privy.Verifier (nil = chưa cấu hình); PrivyRepo repository.PrivyRepository
  func (u *AuthUsecase) PrivyExchange(ctx context.Context, accessToken, identityToken string, meta SessionMeta) (*AuthOutput, error)
  func (u *AuthUsecase) PrivySync(ctx context.Context, accountID uuid.UUID, identityToken string, meta SessionMeta) ([]entity.LinkedMethod, error)
  ```

Hành vi (ADR-010 §3.2–3.6):
- `sub` của access token khác `sub` của identity token thì trả `ErrInvalidToken`.
- **DID mới:** trong **một** transaction tạo `Account{Status: active, Email: "", DisplayName: id.DisplayName}`, profile (`bootstrapProfile`, `EmailVerified = id.ContactEmail != ""`), role mặc định, dòng `privy_identities`, ví nhúng nếu có (`WalletType "embedded"`, `ChainID 43113`, `IsPrimary` khi chưa có ví nào, `VerifiedAt` = now), và outbox `auth.account.registered` với `email: nil`.
  - Nếu `PrivyRepo.Insert` trả `ErrDuplicate` (tab khác vừa tạo xong) thì rollback, đọc lại bằng `GetByDID`, rồi đăng nhập vào tài khoản đó.
- **DID đã có:** gọi `syncPrivyIdentity`, tức là so ảnh chụp `linked_methods`. Khác thì `UpdateSnapshot`, audit `privy.methods_changed`, và gửi email thông báo tới `ContactEmail` nếu có (best effort: lỗi chỉ audit, không làm hỏng đăng nhập). Ví nhúng chưa gắn thì gắn và phát outbox `auth.wallet.linked`.
- Ví nhúng **thuộc tài khoản khác** thì bỏ qua, audit `privy.wallet_conflict`, đăng nhập vẫn thành công.
- Sau đó chạy `guardAccountLoginable`. Tài khoản bị ban hoặc suspend trả `ErrAccountBanned`/`ErrAccountSuspended`, là các mã có sẵn. Web coi hai mã này là tín hiệu vào chế độ chỉ ví.
- Nếu `acct.TOTPEnabled`: gọi `issueMFAToken` và trả `AuthOutput{MFARequired: true, MFAToken: …}`, giống `EmailVerify`.
- Ngược lại: `UpdateLastLogin`, phát sự kiện `auth.login.succeeded` (`method: "privy"`), rồi `issueSession(ctx, acct, []string{"privy"}, meta)`.
- **`PrivySync`:** DID trong token phải đúng là DID của `accountID`, nếu không trả `ErrPrivyIdentityMismatch`. Sau đó gọi `syncPrivyIdentity` và trả các phương thức hiện tại.

- [ ] **Step 1: Viết test lỗi trước:**
  - `TestPrivyExchange_NewDID_CreatesAccountProfileWalletAndSession`: account active, `Email==""`; dòng privy có did và contact email; ví embedded là ví chính, chain 43113; outbox có `auth.account.registered`; output có `AccessToken` và `RefreshToken`.
  - `TestPrivyExchange_KnownDID_LogsIntoSameAccount`: gọi hai lần với cùng DID → cùng `account.ID`, kho account chỉ có 1 bản ghi.
  - `TestPrivyExchange_SameEmailDifferentDID_CreatesTwoAccounts`: hai DID cùng có email `an@gmail.com` → 2 tài khoản (Q1).
  - `TestPrivyExchange_SubjectMismatch_Rejected`: `ErrInvalidToken`, không tạo account nào.
  - `TestPrivyExchange_NotConfigured`: verifier nil → `ErrPrivyNotConfigured`.
  - `TestPrivyExchange_BannedAccount_ReturnsErrAccountBanned` và `…Suspended…`.
  - `TestPrivyExchange_TOTPEnabled_ReturnsMFAToken`: `MFARequired` true, `AccessToken` rỗng.
  - `TestPrivyExchange_ConcurrentFirstLogin_OneAccount`: fake repo cho `GetByDID` trả NotFound lần đầu, `Insert` trả `ErrDuplicate`, lần đọc sau trả bản ghi đã có → đăng nhập vào tài khoản đó, không có account thừa.
  - `TestPrivyExchange_EmbeddedWalletOwnedElsewhere_LoginSucceedsWalletSkipped`: có audit `privy.wallet_conflict`.
  - `TestPrivyExchange_NoEmbeddedWallet_NoWalletRow`.
  - `TestPrivyExchange_MethodsChanged_NotifiesContactEmail`: ảnh chụp `[email]`, token `[email, github_oauth]` → `fakeSender` nhận 1 mail tới contact email, có audit `privy.methods_changed`.
  - `TestPrivyExchange_NoContactEmail_NoMailNoError`.
  - `TestPrivySync_DIDOfOtherAccount_Rejected`: `ErrPrivyIdentityMismatch`.
  - `TestPrivySync_NewEmbeddedWallet_AttachedOnce`: sync hai lần → đúng 1 dòng ví.
- [ ] **Step 2: Chạy** `… go test ./internal/usecase/ -run 'TestPrivy' -v`. Expected: FAIL (chưa có method).
- [ ] **Step 3: Implement** theo hành vi ở trên. Helper dùng chung: `func (u *AuthUsecase) syncPrivyIdentity(ctx context.Context, acct *entity.Account, prev *entity.PrivyIdentity, id *privy.Identity, meta SessionMeta) error`. Phần tạo mới: `func (u *AuthUsecase) registerPrivyAccount(ctx context.Context, id *privy.Identity) (*entity.Account, error)`. Mail thông báo dùng `email.T(ctx, vi, en)`, tiêu đề `"Phương thức đăng nhập Prova đã thay đổi"`.
- [ ] **Step 4: Chạy lại toàn bộ** `… go test ./internal/usecase/ -cover`. Expected: PASS, coverage usecase ≥ 80%.
- [ ] **Step 5: Commit** `feat(user-service): Privy token exchange and identity sync`.

---

### Task 4: Handler, route, config, wiring, OpenAPI, compose và Helm

**Files:**
- Create: `services/user-service/internal/handler/privy_handler.go`
- Modify: `internal/handler/auth_handler.go` (gọi `h.registerPrivyRoutes(g, requireAuth, rl)` cạnh `registerWalletRoutes`; `mapAuthError` thêm 2 lỗi mới)
- Modify: `internal/config/config.go` (`PrivyAppID` ← `PRIVY_APP_ID`, `PrivyVerificationKey` ← `PRIVY_VERIFICATION_KEY`), `main.go` (wiring)
- Modify: `api/openapi.yaml`, `docker-compose.yml` (env của user-service), `infrastructure/helm/user-service/values.yaml`

**Interfaces:**
- Consumes: `PrivyExchange`, `PrivySync` (Task 3).
- Produces (web dùng ở Task 6):
  - `POST /api/v1/auth/privy/exchange`, body `{"access_token":"…","identity_token":"…"}` (cả hai bắt buộc, tối đa 8192 ký tự). Response giống `emailVerify`: `{mfa_required, mfa_token}` hoặc `deliverAuth` (web nhận refresh cookie, client khác nhận refresh trong body). Rate limit `RouteLimit{"privy-exchange", 30, 15 * time.Minute}`.
  - `POST /api/v1/auth/privy/sync` (requireAuth), body `{"identity_token":"…"}` → `200 {"linked_methods":[{"type","label"}]}`.
  - Lỗi mới: `ErrPrivyNotConfigured` → `503 PRIVY_NOT_CONFIGURED`; `ErrPrivyIdentityMismatch` → `403 PRIVY_IDENTITY_MISMATCH`. `ErrInvalidToken`, `ErrAccountBanned`, `ErrAccountSuspended` dùng mapping có sẵn.

- [ ] **Step 1: Thêm hai path vào `api/openapi.yaml`.** Chạy `… go test ./internal/handler/ -run TestOpenAPIContract -v`. Expected: FAIL, vì spec có route mà code chưa có.
- [ ] **Step 2: Implement handler và wiring.** Trong `main.go`, nếu cả `PRIVY_APP_ID` và `PRIVY_VERIFICATION_KEY` đều có thì gọi `privy.NewVerifier`; parse lỗi thì service **dừng ngay khi khởi động**. Thiếu một trong hai thì truyền `nil` (endpoint trả 503). Compose: `PRIVY_APP_ID: ${PRIVY_APP_ID:-}`, `PRIVY_VERIFICATION_KEY: ${PRIVY_VERIFICATION_KEY:-}`. Helm: `PRIVY_APP_ID` trong `env`, verification key ghi chú vào secret `user-service-secrets`.
- [ ] **Step 3: Chạy contract test và toàn bộ test của service.** Expected: PASS.
- [ ] **Step 4: Smoke.** Rebuild user-service (`RATE_LIMIT_ENABLED=false docker compose up -d --build user-service`), rồi `curl -s -XPOST localhost:8081/api/v1/auth/privy/exchange -H 'Content-Type: application/json' -d '{"access_token":"x","identity_token":"y"}'`. Expected: `503 PRIVY_NOT_CONFIGURED` khi `.env` chưa có verification key, `401` khi đã có.
- [ ] **Step 5: Commit** `feat(user-service): /auth/privy/exchange and /auth/privy/sync`.

---

### Task 5: Checkpoint với owner: cấu hình Privy dev (không code)

- [ ] **Step 1: Nhờ owner kiểm tra trên dashboard Privy** (ADR-010 §5):
  - (a) Login methods bật **email, Google, GitHub**. GitHub cần OAuth App với callback do Privy cung cấp.
  - (b) **User management → Authentication → Advanced → "Return user data in an identity token" = ON.**
  - (c) Allowed origins có `http://localhost:3000`.
  - (d) Login method transfer **tắt** (mặc định đã tắt).
  - (e) Copy **Verification key** (Configuration → App settings) vào `.env` của worktree, biến `PRIVY_VERIFICATION_KEY`, một dòng, xuống dòng viết thành `\n`.
- [ ] **Step 2:** Tạo `apps/web/.env.local` (git đã bỏ qua) với `NEXT_PUBLIC_PRIVY_APP_ID` lấy từ `.env` gốc. Restart user-service rồi chạy lại smoke của Task 4. Expected: `401 INVALID_TOKEN` (đã cấu hình, token giả bị từ chối).

---

### Task 6: Web: cài SDK, `PrivyProvider`, API phiên

**Files:**
- Modify: `apps/web/package.json` (+ lockfile)
- Create: `apps/web/lib/privy.ts`
- Modify: `apps/web/app/providers.tsx`, `apps/web/lib/session.ts`, `apps/web/Dockerfile` (`ARG`/`ENV NEXT_PUBLIC_PRIVY_APP_ID` ở stage build), `docker-compose.yml` (build arg của web)
- Test: `apps/web/lib/session.test.ts` (mới)

**Interfaces:**
- Produces:
  ```ts
  // lib/privy.ts
  export const PRIVY_APP_ID: string;          // process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? ''
  export const PRIVY_ENABLED: boolean;        // !!PRIVY_APP_ID — component dùng hook Privy chỉ được mount khi true
  // lib/session.ts
  export async function privyExchange(accessToken: string, identityToken: string): Promise<LoginResult>;
  export async function privySync(identityToken: string): Promise<{ type: string; label: string }[]>;
  export function isRestrictedError(err: unknown): boolean; // ApiError code ACCOUNT_BANNED | ACCOUNT_SUSPENDED
  ```

- [ ] **Step 1: Chọn phiên bản.** Chạy `npm view @privy-io/react-auth version peerDependencies`. Peer deps phải chấp nhận React 18.3 và **không** đòi wagmi v3. Nếu không thoả thì **DỪNG, báo owner**. Nếu thoả thì `npm i -w apps/web --save-exact @privy-io/react-auth@<version>`.
- [ ] **Step 2: Viết test lỗi trước** (mock `fetch` như `lib/api.test.ts`):
  - `privyExchange posts both tokens to /auth/privy/exchange` (body có `access_token` và `identity_token`).
  - `privyExchange returns { mfaToken } when mfa_required`.
  - `privyExchange stores the access token and loads /me on success`.
  - `privySync posts identity_token and returns linked_methods`.
  - `isRestrictedError is true for ACCOUNT_BANNED and ACCOUNT_SUSPENDED, false for INVALID_TOKEN`.
- [ ] **Step 3: Chạy** `cd apps/web && npx vitest run lib/session.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.** `privyExchange` dùng lại `acceptOrMFA`. Trong `providers.tsx`, khi `PRIVY_ENABLED` thì bọc `PrivyProvider` (bên ngoài `WagmiProvider`) với config `{ loginMethods: ['email','google','github'], embeddedWallets: { ethereum: { createOnLogin: 'users-without-wallets' } }, defaultChain: avalancheFuji, supportedChains: [avalancheFuji] }`. Đối chiếu tên khoá với type của bản đã cài (`npx tsc --noEmit`).
- [ ] **Step 5: Chạy** vitest và `npx tsc --noEmit`. Expected: PASS, không có lỗi type.
- [ ] **Step 6: Commit** `feat(web): Privy provider and session exchange API`.

---

### Task 7: Web: `AuthView` đăng nhập qua Privy

**Files:**
- Create: `apps/web/lib/usePrivyLogin.ts`
- Test: `apps/web/lib/usePrivyLogin.test.ts` (`renderHook`, `vi.mock('@privy-io/react-auth')`)
- Modify: `apps/web/app/components/auth/AuthView.tsx`, `apps/web/app/components/shared/ClientLayout.tsx` (logout gọi thêm `logout()` của Privy)

**Interfaces:**
- Consumes: `privyExchange`, `isRestrictedError`, `getSession` (Task 6, `lib/session.ts`).
- Produces:
  ```ts
  export type PrivyLoginStatus = 'idle' | 'exchanging' | 'mfa' | 'restricted' | 'done' | 'error';
  export function usePrivyLogin(onSession: (s: Session) => void): {
    status: PrivyLoginStatus; mfaToken?: string; error?: string;
    loginWithGoogle(): void; loginWithGithub(): void;
    sendEmailCode(email: string): Promise<void>; verifyEmailCode(code: string): Promise<void>;
  };
  ```
  Hook dùng `useLoginWithOAuth`, `useLoginWithEmail`, `usePrivy` (`authenticated`, `getAccessToken`) và `useIdentityToken`. Khi Privy đã `authenticated`, đã có identity token và **chưa có phiên Prova** thì exchange **một lần** (dùng ref).

- [ ] **Step 1: Viết test lỗi trước:**
  - `exchanges exactly once when Privy becomes authenticated` (rerender 2 lần → `privyExchange` được gọi 1 lần).
  - `does not exchange while identity token is missing`.
  - `skips exchange when a Prova session already exists`.
  - `goes to mfa with mfaToken when exchange returns mfaToken`.
  - `goes to restricted when exchange fails with ACCOUNT_BANNED`.
- [ ] **Step 2: Chạy.** Expected: FAIL.
- [ ] **Step 3: Implement hook và nối vào `AuthView`.**
  - Nút Google/GitHub gọi `loginWithGoogle`/`loginWithGithub`.
  - Tab email gọi `sendEmailCode`/`verifyEmailCode`.
  - Bước MFA giữ `verifyMfa` (đã có).
  - `status === 'restricted'` thì render `WalletOnlyView` (Task 10; tạm thời là một placeholder có chữ "Chế độ chỉ ví" cho tới Task 10).
  - Bỏ import `oauthUrl`, `emailStart`, `emailVerify` khỏi `AuthView`. Các hàm đó **vẫn nằm trong** `session.ts` cho tới P5. Tab ví (SIWE) giữ nguyên.
- [ ] **Step 4: Chạy** vitest và `tsc`. Expected: PASS.
- [ ] **Step 5: Nghiệm thu thật** (Next dev phải chạy ở `:3000`, `API_PROXY_URL=http://localhost:8080`, stack compose). **Dừng và báo owner ngay** nếu mục 3 hoặc mục 5 sai:
  1. Đăng nhập Google → vào được. `GET /auth/wallets` có ví `embedded` chain 43113.
  2. Đăng xuất rồi đăng nhập Google lại → cùng `account.id`.
  3. Mã email với **cùng** địa chỉ Gmail → **tài khoản khác** (Q1). Nếu ra cùng tài khoản thì ADR-010 §6 bảo quay về hướng B.
  4. Đăng nhập GitHub trên web chạy được.
  5. Lấy identity token thật (cookie `privy-id-token`), decode phần payload, so field `linked_accounts` với định dạng ở Task 2. Thêm test `TestVerifyIdentity_RealPayloadShape`, dùng payload thật đã **xoá email và địa chỉ**, ký lại bằng khoá test. Field nào khác thì sửa parser ở Task 2.
  6. Ghi lại email chứa mã OTP do Privy gửi: tên người gửi, logo, có chữ "Prova" không (ADR-010 §6). Nếu không có tên Prova thì thêm dòng "Mã được gửi qua Privy, đối tác bảo mật của Prova" dưới ô nhập mã.
- [ ] **Step 6: Commit** `feat(web): sign in with Google, GitHub and email via Privy`.

---

### Task 8: Web: ví nhúng trong wagmi và thẻ ví thật

**Files:**
- Create: `apps/web/lib/privyWallet.ts`, `apps/web/lib/useEmbeddedWallet.ts`
- Test: `apps/web/lib/privyWallet.test.ts`
- Modify: `apps/web/lib/wagmi.ts` (thêm connector), `apps/web/app/components/wallet/WalletBalance.tsx` (prop mới `avax?: string`), `apps/web/app/components/wallet/MyWalletView.tsx` (chỉ phần `<WalletBalance …>` ở khoảng dòng 534)

**Interfaces:**
- Produces:
  ```ts
  // lib/privyWallet.ts
  export function setPrivyProvider(p: EIP1193Provider | undefined): void;
  export const privyConnector: CreateConnectorFn; // injected({ target: () => ({ id: 'privy', name: 'Prova Wallet', provider: () => current }) })
  // lib/useEmbeddedWallet.ts — mount 1 lần trong ClientLayout khi PRIVY_ENABLED
  export function useEmbeddedWallet(): { address?: `0x${string}`; ready: boolean };
  ```
  `useEmbeddedWallet` lấy ví có `walletClientType === 'privy'` từ `useWallets()`, gọi `getEthereumProvider()` rồi `setPrivyProvider`. Nếu phiên Prova chưa có địa chỉ đó trong `session.wallets` thì gọi `privySync(identityToken)` **một lần** (Review Focus 4).

- [ ] **Step 1: Viết test lỗi trước:**
  - `privy connector exposes the provider set via setPrivyProvider`.
  - `privy connector has no provider before one is set` (`getProvider()` trả `undefined`).
- [ ] **Step 2: Chạy.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Thêm `privyConnector` vào `connectors` trong `wagmiConfig` (cạnh `injected()`).
  - `WalletBalance`: khi có `avax` thì hiện `"{avax} AVAX"` kèm nhãn `"Fuji · demo"`, **không** hiện các số USD (ADR-011).
  - `MyWalletView` truyền `walletAddress` và `avax` thật (`useBalance({ address, chainId: 43113 })`, format bằng `formatEther`).
  - Thêm nút "Export key" cạnh thẻ ví, gọi `exportWallet` của Privy.
- [ ] **Step 4: Chạy** vitest và `tsc`. Kiểm tay: thẻ ví hiện đúng địa chỉ ví nhúng, số dư Fuji (nạp từ faucet thấy số đổi), Export key mở modal của Privy.
- [ ] **Step 5: Commit** `feat(web): embedded wallet connector and live wallet card`.

---

### Task 9: Web: Cài đặt → phương thức đăng nhập, và 2FA thật

**Files:**
- Create: `apps/web/app/components/shared/LoginMethodsSection.tsx`, `apps/web/lib/twofa.ts`
- Test: `apps/web/app/components/shared/LoginMethodsSection.test.tsx`, `apps/web/lib/twofa.test.ts`
- Modify: `apps/web/app/components/shared/SettingsView.tsx` (mount section khi `PRIVY_ENABLED`), `apps/web/app/components/auth/TwoFactorAuthView.tsx` (bỏ QR SVG giả, gọi API thật)

**Interfaces:**
- Produces:
  ```ts
  // lib/twofa.ts — backend: POST /auth/2fa/setup → {otpauth_url, qr_png_base64}; POST /auth/2fa/confirm {code} → {enabled, recovery_codes}; DELETE /auth/2fa
  export async function totpSetup(): Promise<{ otpauthUrl: string; qrPngBase64: string }>;
  export async function totpConfirm(code: string): Promise<{ recoveryCodes: string[] }>;
  export async function totpDisable(code: string): Promise<void>;
  ```
  Kiểm body của `DELETE /auth/2fa` ở `mfa_handler.go` trước khi viết `totpDisable`.

- [ ] **Step 1: Viết test lỗi trước:**
  - `totpSetup maps otpauth_url and qr_png_base64`.
  - `totpConfirm posts code and returns recovery_codes`.
  - `LoginMethodsSection lists linked Google, GitHub and email`.
  - `unlink is disabled when only one method is linked`.
  - `linking success calls privySync with the fresh identity token`.
  - `linking an identity owned by another user shows the conflict message`: hiện câu `"Phương thức này đã gắn với một tài khoản khác. Hãy đăng nhập tài khoản đó, gỡ phương thức ra rồi thử lại."`
- [ ] **Step 2: Chạy.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Section liên kết dùng `useLinkAccount` (`linkGoogle`, `linkGithub`, `linkEmail`) và `usePrivy().unlinkGoogle/unlinkGithub/unlinkEmail`. Sau mỗi thao tác thành công thì gọi `privySync`.
  - `TwoFactorAuthView`: bước 1 gọi `totpSetup`, hiện `<img src={'data:image/png;base64,' + qrPngBase64}>` cùng secret đọc từ `otpauthUrl`. Bước 2 gọi `totpConfirm`. Bước 3 hiện recovery codes kèm nút copy. Danh sách app gợi ý (Google/Microsoft Authenticator…) giữ nguyên. Lỗi hiển thị qua `errorMessage`.
- [ ] **Step 4: Chạy** vitest và `tsc`. Kiểm tay:
  - Bật 2FA bằng Google Authenticator.
  - Đăng xuất, đăng nhập Google → bị hỏi mã TOTP → vào được.
  - Liên kết GitHub, rồi đăng nhập bằng GitHub → **cùng tài khoản, cùng ví**.
  - Hộp thư Mailhog nhận email "Phương thức đăng nhập Prova đã thay đổi".
- [ ] **Step 5: Commit** `feat(web): manage linked login methods and real TOTP setup`.

---

### Task 10: Web: chế độ chỉ ví cho tài khoản bị ban/suspend

**Files:**
- Create: `apps/web/app/components/wallet/WalletOnlyView.tsx`
- Test: `apps/web/app/components/wallet/WalletOnlyView.test.tsx`
- Modify: `apps/web/app/components/auth/AuthView.tsx` (thay placeholder của Task 7)

**Interfaces:**
- Consumes: `useEmbeddedWallet` (Task 8), `exportWallet`/`logout` của Privy.
- Produces: `export default function WalletOnlyView(props: { lang: 'VN' | 'EN'; onLogout: () => void })`.

- [ ] **Step 1: Viết test lỗi trước:**
  - `shows address, AVAX balance and Export key`.
  - `never calls the Prova API`: `fetch` chỉ được gọi tới RPC, không có URL `/api/v1`.
  - `logout signs out of Privy`.
- [ ] **Step 2: Chạy.** Expected: FAIL.
- [ ] **Step 3: Implement.** Hiện tiêu đề `"Tài khoản đang bị hạn chế. Bạn vẫn xem được ví và có thể export key để chuyển tài sản đi."`, địa chỉ (có nút copy), số dư AVAX gắn nhãn Fuji demo, nút Export key, nút Đăng xuất.
- [ ] **Step 4: Chạy** vitest và `tsc`. Kiểm tay: ban một tài khoản dev (`UPDATE accounts SET is_banned = true …` trên Postgres dev cổng 5433), đăng nhập Google → thấy chế độ chỉ ví, Export key hoạt động.
- [ ] **Step 5: Commit** `feat(web): wallet-only mode for restricted accounts`.

---

### Task 11: Tài liệu, kiểm tra toàn bộ, bàn giao

**Files:**
- Modify: `services/user-service/README.md` (mục Privy: env, 5 bước dashboard, sự cố `PRIVY_NOT_CONFIGURED` / sai định dạng verification key)
- Modify: `docs/decisions/010-independent-login-privy-wallet.md` (ghi kết quả các kiểm tra ở §6; ghi rằng đợt này dùng mã có sẵn `ACCOUNT_BANNED`/`ACCOUNT_SUSPENDED` thay cho `ACCOUNT_RESTRICTED`; web hiện **chưa có CSP**, việc thêm CSP để lại)

- [ ] **Step 1:** Chạy `go test ./...`, `go vet ./...` và `govulncheck ./...` cho user-service trong container. Expected: PASS, 0 lỗ hổng reachable.
- [ ] **Step 2:** Chạy `cd apps/web && npx vitest run && npx tsc --noEmit && npm run build`. Expected: PASS.
- [ ] **Step 3:** Cập nhật hai tài liệu trên. Chạy `graphify update .`.
- [ ] **Step 4: Commit** `docs(auth): Privy login runbook and ADR-010 verification notes`.
- [ ] **Step 5:** Dùng skill `superpowers:finishing-a-development-branch` để chọn merge hay mở PR.

## Không nằm trong plan này

- App Flutter (Android): plan riêng, viết sau khi Task 7 xác nhận định dạng token.
- k6 cho `/auth/privy/exchange` (ADR-010 §5.1, P4).
- Gỡ OAuth và mã email cũ của user-service (P5).
- Bắt buộc 2FA với seller/admin, thêm CSP cho web, GitHub trên app, ví ngoài trên app.
