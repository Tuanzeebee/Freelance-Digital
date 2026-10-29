# Onboarding backend: kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Chạy **native, không subagent**. Dừng sau Phần A (backend) chờ owner duyệt, rồi mới làm Phần B (web).

**Goal:** server biết một tài khoản đã làm onboarding chưa và lưu câu trả lời, để khảo sát chỉ hiện ở lần đăng nhập đầu, trên mọi thiết bị.

**Architecture:**
- user-service thêm cột `accounts.onboarding_completed_at` (cờ hoàn tất) và bảng `account_onboarding` (câu trả lời).
- Route mới `PUT /me/onboarding`. Trong **một transaction**: đánh dấu hoàn tất, lưu câu trả lời, đặt persona (thay cho lời gọi `PUT /me/role` web đang gửi riêng).
- `/me` trả `account.onboarding_completed_at` (struct `Account` đã được serialize nguyên vào `/me`). Web bỏ luật tạm "tài khoản tạo < 5 phút + localStorage".
- Gateway không đổi: route `/me/*` còn lại đã đi vào user-service và cần access token (`services/api-gateway/internal/proxy/proxy.go`, dòng "rest").

**Tech Stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate (user-service); Next.js 14 + Vitest (web). Không thêm dependency.

**Spec:** yêu cầu của owner ngày 28/10/2026 (mục 5 và 6): "chỉ tài khoản login lần đầu mới làm onboarding, lần sau không hiện nữa; `/?v=onboarding` cũng phải đưa thẳng vào workspace" và "lập plan riêng để code backend cho onboarding". Giao diện 5 bước (đã bỏ bước thanh toán) và bản chặn tạm phía web đã làm cùng ngày, chưa commit, trên `fix/web-login-create-wallet`.

## Global Constraints

- Layer: `handler/ → usecase/ → repository/ → entity/`. Handler chỉ HTTP, usecase chỉ business logic.
- Error luôn wrap: `fmt.Errorf("OnboardingUsecase.Complete: %w", err)`, không `return err` trần.
- Thao tác nhiều bước → `repository.Tx.WithinTx`. SQL chỉ parameterized.
- Schema chỉ đổi qua migration `golang-migrate` (cặp `.up.sql` / `.down.sql`).
- Response theo envelope chuẩn (`handler.OK` / `handler.Fail`). Status: 200, 400, 401, 409, 429.
- Rate limit mọi endpoint public: `PUT /me/onboarding` 10 lần/giờ/tài khoản.
- Không log body request.
- Tên test Go: `TestUsecaseName_Scenario_ExpectedResult`. Usecase coverage ≥ 80%.
- Test Go chạy trong container (AppControl chặn `*.test.exe`): `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/user-service -e GOTOOLCHAIN=local golang:1.26-alpine go test ./...`
- File trong repo dùng CRLF: sửa bằng Edit tool, không dùng `sed -i`.

## Quyết định khi lập plan (owner xác nhận khi duyệt)

| # | Quyết định | Lý do |
|---|---|---|
| D1 | Cờ hoàn tất là cột `accounts.onboarding_completed_at timestamptz NULL` | `/me` đọc `accounts` sẵn; web chỉ cần một trường. |
| D2 | Migration **backfill** `onboarding_completed_at = created_at` cho mọi tài khoản đang có | Tài khoản cũ đã qua lần đăng nhập đầu, không bắt làm khảo sát. Hệ quả: tài khoản mới tạo trong lúc deploy cũng bị coi là xong. Chấp nhận được. |
| D3 | Câu trả lời ở bảng riêng `account_onboarding`, một dòng mỗi tài khoản, chỉ có khi người dùng thật sự nộp | Không trộn dữ liệu backfill vào thống kê "biết Prova qua kênh nào". |
| D4 | Chỉ làm **một lần**: lần nộp thứ hai → `409 ONBOARDING_ALREADY_DONE` | Đúng yêu cầu. Chặn đua hai tab bằng `UPDATE … WHERE onboarding_completed_at IS NULL`, không cần khóa riêng. |
| D5 | Persona map giống web hiện tại: `client`, `enterprise` → `CLIENT`; `freelancer`, `creator` → `BOTH` | Giữ hành vi đang chạy; nay nằm trong cùng transaction. |
| D6 | Giá trị hợp lệ lấy đúng id của web (bảng dưới). Usecase kiểm tra; DB có `CHECK` làm lớp chặn cuối | Validate input ở biên tin cậy. |
| D7 | Không publish event RabbitMQ, không có API thống kê cho admin | Chưa service nào cần. Thêm khi có người dùng dữ liệu. |
| D8 | Không cho sửa câu trả lời sau khi nộp | Màn tổng kết "có thể đổi trong cài đặt" chưa có màn cài đặt tương ứng. Làm khi có màn đó. |

Giá trị hợp lệ (copy từ `apps/web/app/components/auth/OnboardingPageView.tsx`):

| Trường | Giá trị |
|---|---|
| `persona` | `client`, `freelancer`, `creator`, `enterprise` |
| `source` | `youtube`, `tiktok`, `facebook_x`, `google`, `friend_referral`, `tech_news`, `other` |
| `domains` | 1–12 phần tử, không trùng, mỗi phần tử thuộc: `web3_blockchain`, `fullstack_dev`, `ui_ux_design`, `ai_ml`, `mobile_app`, `templates_no_code`, `audio_3d`, `audio_music`, `digital_marketing`, `writing_translation`, `education_coaching`, `other` |
| `primary_goal` | `smart_escrow`, `ai_matching`, `nft_copyright`, `instant_payout` |

## Review Focus

1. **Nộp hai lần cùng lúc (hai tab, bấm đúp)**: đúng một lần thành công, lần kia 409, không có dòng `account_onboarding` thứ hai. Test: T2 `TestOnboardingUsecase_Complete_AlreadyDone_ReturnsErrOnboardingDone` + T1 `TestAccountRepository_MarkOnboarded_SecondCall_ReturnsFalse`.
2. **Lỗi giữa chừng (đặt role lỗi)**: không được còn cờ hoàn tất mà role chưa đổi. Test: T2 `TestOnboardingUsecase_Complete_RoleFails_ReturnsWrappedError` (fake tx trả lỗi; integration T1 chứng minh rollback thật).
3. **Domains rác**: rỗng, trùng, > 12, id lạ → 400, không chạm DB. Test: T2 bảng `TestOnboardingUsecase_Complete_InvalidInput_ReturnsErrInvalidOnboarding`.
4. **Tài khoản cũ sau deploy**: không bị đưa vào khảo sát. Test: T1 migration backfill (kiểm `onboarding_completed_at IS NOT NULL` cho tài khoản có sẵn) + T4 `needsOnboarding` theo trường server.
5. **API lỗi khi bấm "Hoàn tất"**: web ở lại màn tổng kết, báo lỗi, không vào workspace rồi lần sau bắt làm lại. Test: T4 `shows an error and stays on the summary when saving fails`.

---

## Phần A — Backend (user-service)

### Task 1: Migration, entity, repository

**Files:**
- Create: `services/user-service/migrations/0012_account_onboarding.up.sql`, `0012_account_onboarding.down.sql`
- Create: `services/user-service/internal/entity/onboarding.go`
- Create: `services/user-service/internal/repository/onboarding_repository.go`
- Modify: `services/user-service/internal/entity/account.go` (thêm trường)
- Modify: `services/user-service/internal/repository/account_repository.go` (`accountColumns`, `scan`, method mới)
- Modify: `services/user-service/internal/repository/querier.go` (`Repos.Onboarding`)
- Modify: mọi fake `AccountRepository` trong test (`internal/usecase/rbac_usecase_test.go` `fakeAccountRepo` và các fake khác mà compiler báo) — thêm method mới
- Test: `services/user-service/internal/repository/onboarding_integration_test.go`

**Interfaces:**
- Produces:
  - `entity.Account.OnboardingCompletedAt *time.Time` với tag `json:"onboarding_completed_at,omitempty"`
  - `entity.Onboarding{AccountID uuid.UUID; Persona, Source string; Domains []string; PrimaryGoal string; CreatedAt time.Time}`
  - `entity.OnboardingPersonas`, `entity.OnboardingSources`, `entity.OnboardingDomains`, `entity.OnboardingGoals` — `[]string` theo bảng giá trị
  - `AccountRepository.MarkOnboarded(ctx context.Context, id uuid.UUID, at time.Time) (bool, error)` — `false` khi đã đánh dấu trước đó
  - `repository.OnboardingRepository` với `Create(ctx context.Context, o *entity.Onboarding) error`; `NewOnboardingRepository(q Querier) OnboardingRepository`; `Repos.Onboarding`

- [ ] **Step 1: Migration.** `0012_account_onboarding.up.sql`:

```sql
ALTER TABLE accounts ADD COLUMN onboarding_completed_at timestamptz;
-- Accounts that exist before this release are past their first sign-in.
UPDATE accounts SET onboarding_completed_at = created_at;

CREATE TABLE account_onboarding (
    account_id   uuid PRIMARY KEY REFERENCES accounts(id),
    persona      text NOT NULL CHECK (persona IN ('client','freelancer','creator','enterprise')),
    source       text NOT NULL CHECK (source IN ('youtube','tiktok','facebook_x','google','friend_referral','tech_news','other')),
    domains      text[] NOT NULL CHECK (cardinality(domains) BETWEEN 1 AND 12),
    primary_goal text NOT NULL CHECK (primary_goal IN ('smart_escrow','ai_matching','nft_copyright','instant_payout')),
    created_at   timestamptz NOT NULL DEFAULT now()
);
```

`down`: `DROP TABLE account_onboarding; ALTER TABLE accounts DROP COLUMN onboarding_completed_at;`. Khóa chính `account_id` đã là index cho FK.

- [ ] **Step 2: Viết integration test (fail).** `onboarding_integration_test.go`, skip khi thiếu `PROFILE_TEST_DATABASE_URL` (giống `handler/profile_overview_integration_test.go`):
  - `TestAccountRepository_MarkOnboarded_FirstCall_ReturnsTrue`: tạo account có `onboarding_completed_at` NULL → `MarkOnboarded` trả `true`; `GetByID(...).OnboardingCompletedAt` khác nil.
  - `TestAccountRepository_MarkOnboarded_SecondCall_ReturnsFalse`: gọi lần hai → `false`, không lỗi.
  - `TestOnboardingRepository_Create_RollsBackWithTx`: trong `NewTx(pool).WithinTx` gọi `MarkOnboarded` + `Create` rồi trả lỗi → sau đó `GetByID` vẫn NULL và không có dòng `account_onboarding`.
  - `TestOnboardingRepository_Create_RejectsUnknownSource`: `source = "radio"` → lỗi (CHECK).

- [ ] **Step 3: Chạy.** DB test dùng một lần: tạo database riêng (vd `user_onboarding_test`) trên Postgres của compose, chạy `migrate/migrate` lên nó trong network `freelance-digital_default`, rồi chạy test trong container cùng network với `-e PROFILE_TEST_DATABASE_URL=postgres://freelance:freelance@postgres:5432/user_onboarding_test?sslmode=disable`. Lệnh: `go test -count=1 -run 'Onboard' ./internal/repository/`. Expected: FAIL (undefined).

- [ ] **Step 4: Cài đặt.**
  - `accountColumns` thêm `onboarding_completed_at` cuối danh sách; `scan` đọc vào `*time.Time`.
  - `MarkOnboarded`: `UPDATE accounts SET onboarding_completed_at = $2, updated_at = now() WHERE id = $1 AND onboarding_completed_at IS NULL AND deleted_at IS NULL`; trả `RowsAffected() == 1`.
  - `Create`: `INSERT INTO account_onboarding (account_id, persona, source, domains, primary_goal) VALUES ($1,$2,$3,$4,$5)`.
  - Thêm method vào các fake `AccountRepository` cho tới khi `go vet ./...` sạch.

- [ ] **Step 5: Chạy lại.** Expected: PASS. Rồi `migrate up` → `migrate down 1` → `migrate up` trên DB test sạch, không lỗi.

- [ ] **Step 6: Commit** `feat(user-service): store onboarding completion and answers`

### Task 2: `OnboardingUsecase.Complete`

**Files:**
- Create: `services/user-service/internal/usecase/onboarding_usecase.go`
- Test: `services/user-service/internal/usecase/onboarding_usecase_test.go`

**Interfaces:**
- Consumes: T1 (`Repos.Accounts.MarkOnboarded`, `Repos.Onboarding.Create`, `entity.Onboarding*` lists); `Repos.RBAC.GetRoleByCode`, `Repos.RBAC.ReplaceRole`; `usecase.PersonaRoles`.
- Produces:
  - `type OnboardingInput struct { Persona, Source string; Domains []string; PrimaryGoal string }`
  - `NewOnboardingUsecase(tx repository.Tx, now func() time.Time) *OnboardingUsecase`
  - `(*OnboardingUsecase).Complete(ctx context.Context, accountID uuid.UUID, in OnboardingInput) (time.Time, error)` — trả thời điểm hoàn tất
  - `var ErrInvalidOnboarding = errors.New("invalid onboarding answers")`, `var ErrOnboardingDone = errors.New("onboarding already completed")`

- [ ] **Step 1: Viết test (fail).** Dùng `fakeTx` có sẵn (`auth_usecase_test.go`) với fake repos ghi lại lời gọi.
  - `TestOnboardingUsecase_Complete_Freelancer_MarksSavesAndGrantsBoth`: `{freelancer, youtube, [web3_blockchain, ui_ux_design], smart_escrow}` → trả `now()`; `MarkOnboarded` gọi 1 lần; `Create` nhận đúng 4 trường; `ReplaceRole` nhận id role `BOTH`, revoke id của `CLIENT` và `FREELANCER`.
  - `TestOnboardingUsecase_Complete_Enterprise_GrantsClient`: persona `enterprise` → `ReplaceRole` nhận `CLIENT`.
  - `TestOnboardingUsecase_Complete_AlreadyDone_ReturnsErrOnboardingDone`: `MarkOnboarded` trả `false` → `errors.Is(err, ErrOnboardingDone)`; `Create` và `ReplaceRole` không được gọi.
  - `TestOnboardingUsecase_Complete_InvalidInput_ReturnsErrInvalidOnboarding` (bảng): persona `admin`; source `radio`; goal `""`; domains `nil`; domains có `"hacking"`; domains trùng `[ai_ml, ai_ml]`; 13 phần tử. Mỗi case: `errors.Is(err, ErrInvalidOnboarding)` và `WithinTx` không được gọi.
  - `TestOnboardingUsecase_Complete_TrimsAndLowercases`: `" Freelancer "` được chấp nhận như `freelancer`.
  - `TestOnboardingUsecase_Complete_RoleFails_ReturnsWrappedError`: `ReplaceRole` lỗi → err chứa `"OnboardingUsecase.Complete"` và `errors.Is` ra lỗi gốc.

- [ ] **Step 2: Chạy** `go test -count=1 -run TestOnboardingUsecase ./internal/usecase/`. Expected: FAIL (undefined).

- [ ] **Step 3: Cài đặt.** Chuẩn hóa (`strings.ToLower(strings.TrimSpace)`) rồi validate **trước** khi mở transaction. Trong `WithinTx`: `MarkOnboarded` (false → `ErrOnboardingDone`) → `Onboarding.Create` → đặt persona (D5) bằng `GetRoleByCode` + `ReplaceRole(ctx, id, target, others, &id)` như `RBACUsecase.SelectPersona`. Không gọi `SelectPersona` (nó dùng repo ngoài transaction).

- [ ] **Step 4: Chạy lại cả gói** với `-cover`. Expected: PASS, usecase ≥ 80%.

- [ ] **Step 5: Commit** `feat(user-service): complete onboarding in one transaction`

### Task 3: Route `PUT /me/onboarding`

**Files:**
- Modify: `services/user-service/internal/handler/me_handler.go`
- Modify: `services/user-service/main.go:289` (truyền usecase vào `NewMeHandler`)
- Modify: `services/user-service/README.md` (danh sách route + mã lỗi mới)
- Test: `services/user-service/internal/handler/me_onboarding_test.go`

**Interfaces:**
- Consumes: T2 `OnboardingUsecase.Complete`, `ErrInvalidOnboarding`, `ErrOnboardingDone`; `RBACUsecase.AccountRoles`.
- Produces (web dùng ở T4):
  - Request `PUT /api/v1/me/onboarding`, body `{"persona": "...", "source": "...", "domains": ["..."], "primary_goal": "..."}`
  - 200 `data: {"onboarding_completed_at": "<RFC3339>", "roles": [...]}`
  - 400 `VALIDATION_ERROR` (JSON hỏng hoặc `ErrInvalidOnboarding`), 401 `UNAUTHENTICATED`, 409 `ONBOARDING_ALREADY_DONE`, 429 (rate limit), 500 `INTERNAL`
  - `NewMeHandler(accounts, rbac, wallets, onboarding *usecase.OnboardingUsecase)`

- [ ] **Step 1: Viết test (fail).** Fiber app + middleware đặt account id giả (theo cách các handler test hiện có làm), usecase dựng trên fake tx:
  - `TestMeHandler_Onboarding_Valid_Returns200WithTimestampAndRoles`
  - `TestMeHandler_Onboarding_SecondSubmit_Returns409`
  - `TestMeHandler_Onboarding_BadSource_Returns400`
  - `TestMeHandler_Onboarding_MalformedJSON_Returns400`
  - `TestMeHandler_Onboarding_NoAccount_Returns401`

- [ ] **Step 2: Chạy** `go test -count=1 -run TestMeHandler_Onboarding ./internal/handler/`. Expected: FAIL.

- [ ] **Step 3: Cài đặt.** `r.Put("/me/onboarding", requireAuth, rl(RouteLimit{"me-onboarding", 10, time.Hour}), h.completeOnboarding)`. Lỗi 500 log `me.completeOnboarding: %v` (không log body). `main.go`: `usecase.NewOnboardingUsecase(txRunner, time.Now)`.

- [ ] **Step 4: Chạy cả service:** `go vet ./... && go test -race -p 1 -cover ./...`. Expected: PASS.

- [ ] **Step 5: Kiểm qua gateway.** `make up`, chạy migration, đăng nhập một tài khoản mới tạo, rồi `curl -X PUT .../api/v1/me/onboarding` qua gateway với access token: lần 1 → 200, lần 2 → 409; `GET /api/v1/me` có `account.onboarding_completed_at`. Một tài khoản có từ trước khi migrate có sẵn `onboarding_completed_at`.

- [ ] **Step 6: Commit** `feat(user-service): add PUT /me/onboarding`

**⏸ Dừng — owner duyệt Phần A** (kèm output test + curl).

---

## Phần B — Web

### Task 4: Web dùng trạng thái từ server

**Files:**
- Modify: `apps/web/lib/session.ts`
- Modify: `apps/web/app/components/shared/ClientLayout.tsx` (`handleOnboardingComplete`)
- Modify: `apps/web/app/components/auth/OnboardingPageView.tsx` (`onComplete` trả Promise, trạng thái đang lưu, lỗi)
- Test: `apps/web/lib/session.test.ts`, `apps/web/app/components/auth/OnboardingPageView.test.tsx`, `apps/web/app/components/shared/ClientLayout.test.tsx`

**Interfaces:**
- Consumes: T3 route và response.
- Produces:
  - `Session.onboardingCompletedAt?: number` (ms; đọc từ `me.account.onboarding_completed_at`)
  - `needsOnboarding(s: Session): boolean` → `!s.onboardingCompletedAt` (bỏ tham số `now`, bỏ localStorage)
  - `completeOnboarding(data: OnboardingData): Promise<Session>` — `PUT /me/onboarding` (map `role` → `persona`, `primaryGoal` → `primary_goal`), rồi `refreshSession()` (token mang role mới) và `loadMe()`. Coi `409` là thành công (đã xong ở tab khác).
  - Xóa `markOnboarded` và key `prova_onboarded:*`.
  - `OnboardingPageViewProps.onComplete: (data: OnboardingData) => Promise<void>`

- [ ] **Step 1: Viết test (fail).**
  - `session.test.ts`: `needsOnboarding` đúng/sai theo `onboardingCompletedAt`; `completeOnboarding` gửi đúng body snake_case; 409 vẫn resolve và gọi `loadMe`.
  - `OnboardingPageView.test.tsx`: `shows an error and stays on the summary when saving fails` (onComplete reject → còn heading tổng kết, có `role="alert"`, nút bấm lại được); nút "Hoàn tất thiết lập" bị `disabled` khi đang lưu.
  - `ClientLayout.test.tsx`: sửa 2 case `?v=onboarding` hiện có sang dùng `onboardingCompletedAt` thay cho `createdAt` / localStorage; thêm case tài khoản **cũ** (tạo 1 giờ trước) nhưng `onboardingCompletedAt` rỗng vẫn thấy khảo sát.

- [ ] **Step 2: Chạy** `npx vitest run lib/session.test.ts app/components/auth app/components/shared/ClientLayout.test.tsx` trong `apps/web`. Expected: FAIL.

- [ ] **Step 3: Cài đặt.** `handleOnboardingComplete` thành `async`: `await completeOnboarding(data)` rồi mới `navigateWithLoading(...)`; bỏ lời gọi `selectRole` riêng (server đặt persona). Lỗi ném lại để `OnboardingPageView` hiện thông báo (VN: "Chưa lưu được khảo sát. Vui lòng thử lại." / EN: "Could not save your answers. Please try again."). `toAuthUserData` giữ nguyên chữ ký.

- [ ] **Step 4: Chạy lại**, rồi `npx tsc --noEmit`, `npx eslint app lib`, `npx vitest run`. Expected: PASS.

- [ ] **Step 5: Kiểm thật.** `make up` + `npm run dev`: tài khoản mới đăng nhập → khảo sát → hoàn tất → workspace. Đăng xuất, đăng nhập lại (và ở trình duyệt khác) → thẳng workspace. Mở `/?v=onboarding` → workspace.

- [ ] **Step 6: Commit** `feat(web): read onboarding status from the server`

**⏸ Dừng — owner duyệt Phần B + UAT.**

## Ngoài phạm vi

- Sửa câu trả lời sau khi nộp (D8), thống kê nguồn cho admin, event `user.onboarded` (D7).
- Mobile app (Flutter) chưa có onboarding.
