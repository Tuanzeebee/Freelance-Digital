# Gói dịch vụ, AI Credit và giới hạn dự án — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (owner yêu cầu thực thi native, không subagent; dừng ở mỗi Checkpoint chờ owner duyệt). Steps dùng checkbox (`- [ ]`).

**Goal:** Free/Plus/Pro trả bằng VietQR (SePay test) hoặc Stripe (test), ví AI Credit giữ → trừ → hoàn, giới hạn dự án theo gói có cảnh báo và tự đóng sau 7 ngày, cùng 6 màn web.

**Architecture:** Service mới `billing-service` (Go + Fiber, schema `billing`) giữ gói, hoá đơn, lịch sử, ví Credit và generation. Escrow-service chỉ định tuyến tiền có mã `PVS…` sang billing qua outbox. Asset-service và job-service giữ bảng chiếu entitlement, tự kiểm và tự đóng phần vượt. ai-service gọi OpenAI qua queue. Web đọc mọi giá và giới hạn từ API.

**Tech Stack:** Go 1.26 toolchain + Fiber v2 + pgx v5 + amqp091 + golang-migrate; `github.com/stripe/stripe-go` (mới, D17); Python 3.11 + `openai` (mới, D17) + aio-pika có sẵn; Next.js 14 + react-query + Vitest.

**Spec:** [ADR-048](../../decisions/048-subscription-ai-credits.md) (D1–D18) · [UI spec](../specs/2026-11-14-subscription-ui-design.md) · [mockup](../specs/2026-11-14-subscription-ui-mockup.html)

## Global Constraints

- Layer `handler/ → usecase/ → repository/ → entity/`; usecase publish qua outbox trong cùng transaction; error luôn `fmt.Errorf("pkg.Func: %w", err)`.
- Không gọi service → service; chỉ qua gateway hoặc RabbitMQ exchange `fdasmart.events` (topic).
- Response envelope chuẩn `{success,data,error,meta}`; `402 INSUFFICIENT_CREDITS`, `403 PROJECT_LIMIT_REACHED`, `409` trùng/xung đột idempotency, `202` khi đã nhận generation.
- Giá VND (D15): Plus tháng đầu **26.000**, Plus **130.000**/tháng, Pro **520.000**/tháng; chu kỳ 30 ngày; ân hạn **3 ngày** (D10); tự đóng sau **7 ngày** (D18).
- Giới hạn (D4, D16): Free 3 + 2 (KYC) + 1 (profile), Plus 10, Pro NULL; đếm riêng asset `LISTED` và job `open`.
- Credit (D5–D7): Free 50/tháng, Plus 300, Pro 800, không chuyển dư; 10 Credit khi input ≤ 1.000 ký tự Unicode, 15 khi dài hơn.
- Profile hoàn chỉnh (D8): `bio` ≠ "" và `headline` ≠ "" và ≥ 1 skill.
- Không tiền thật: SePay chỉ Test mode (ADR-037), Stripe chỉ test key; production để trống `STRIPE_SECRET_KEY`.
- Secret (`OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`) chỉ từ env/Vault; không log body request, input AI, output AI.
- Thêm dependency chỉ hai cái ở D17, ghim phiên bản ổn định phát hành ≥ 2 tuần.
- Test usecase Go ≥ 80%; tên `TestUsecaseName_Scenario_ExpectedResult`; integration chạy Postgres thật.
- Web: token màu + `dark:`, chuỗi `t(lang, vn, en)`, tiền `formatVND`, theo `apps/web/DESIGN.md`; gọi skill `frontend-design` + `impeccable` khi làm UI.
- Commit Conventional Commits, scope = tên service; mỗi Checkpoint chạy `graphify update .`.

## Lệnh dùng chung

```bash
# Go unit + integration (AppControl chặn test binary trên host → chạy trong container, trong network compose)
export GOPATH="$USERPROFILE/go"
MSYS_NO_PATHCONV=1 docker run --rm --network freelance-digital_default \
  -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/<svc> -e GOTOOLCHAIN=local \
  -e TEST_DATABASE_URL=postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable \
  -e TEST_RABBITMQ_URL=amqp://guest:guest@rabbitmq:5672/ \
  golang:1.26-alpine go test ./... -cover
# Migration: make migrate-up (Windows: scripts/migrate.ps1); bảng version billing_service_schema_migrations
# ai-service: cd services/ai-service && pytest app/assist -q
# web: cd apps/web && npx vitest run lib/billing.test.ts app/components/billing && npm run typecheck
```

## Review Focus

1. **Bấm "Dùng 15 Credit" hai lần hoặc mạng retry** → chỉ một lần giữ Credit (Task D1 `TestCreditUsecase_Generate_SameKeyTwice_HoldsOnce`).
2. **SePay gửi lại cùng giao dịch / tiền tới sau khi hoá đơn hết hạn** → kích hoạt đúng một lần, invoice `expired` vẫn nhận (Task B3 `TestSubscriptionUsecase_ApplyPayment_Redelivered_ActivatesOnce`, `..._ExpiredInvoice_StillActivates`).
3. **Sweep tự đóng chạy hai pod cùng lúc** → không đóng quá `active − limit` (Task E3 `TestAutoClose_TwoSweepsConcurrent_ClosesExactlyExcess`).
4. **Kết quả AI tới sau khi sweep đã hoàn Credit** → bỏ qua, không trừ lại (Task D1 `TestCreditUsecase_Complete_AfterStaleRelease_Ignored`).
5. **Người dùng vừa đóng bớt job vừa đúng lúc sweep chạy** → sweep đếm lại trong transaction và không đóng thêm (Task E4 `TestJobAutoClose_UserClosedMeanwhile_NothingClosed`).

---

## Part A — billing-service: khung, gói, ví Credit

### Task A1: Khung service + migration 0001

**Files:**
- Create: `services/billing-service/{main.go,go.mod,Dockerfile}`, `internal/{config,db,queue,handler}/…` (chép mẫu job-service: `config.Load`, `db.Open`, `queue.RunConsumer` + `relay`, `handler/response.go` OK/Fail)
- Create: `services/billing-service/migrations/0001_billing.{up,down}.sql` — đúng §4 ADR-048 (gồm `overflow_grace_days`, `billing.outbox` giống `job.outbox`: `id uuid, seq bigserial, exchange, routing_key, payload jsonb, attempts, created_at, published_at`), seed `plans` + `ai_actions`; thêm so với §4: `invoices.idempotency_key TEXT NOT NULL` + `UNIQUE(account_id, idempotency_key)`, `CREATE SEQUENCE billing.entitlement_version_seq`
- Create: `migrations/0002_admin_read.{up,down}.sql` — view `admin_read.billing_subscriptions`, `admin_read.billing_invoices` (không `buyer_*`), `admin_read.billing_credit_usage`; `GRANT SELECT … TO admin_reader` (mẫu `job-service/migrations/0017_admin_read.up.sql`)
- Modify: `docker-compose.yml` (service `billing-service`, port `8089:8089`, `DATABASE_URL`, `RABBITMQ_URL`, `INTERNAL_HMAC_SECRET`), `.dockerignore` (`!services/billing-service/`), `Makefile` (`billing:` target), `scripts/migrate.ps1` nếu liệt kê service
- Test: `internal/repository/migrate_integration_test.go`

**Interfaces:**
- Produces: `GET /health`; `repository.Store` với `InTx(ctx, func(*Tx) error) error`, `Tx.Enqueue(ctx, exchange, routingKey string, payload []byte) error`, `Store.PublishPending` (y hệt job-service).

- [ ] **Step 1:** Viết `TestMigration_Seed_PlansAndActionsPresent`: sau migrate, `SELECT code, price_vnd, intro_price_vnd, project_limit, period_credits, overflow_grace_days FROM billing.plans ORDER BY price_vnd` = `free 0 NULL 3 50 7`, `plus 130000 26000 10 300 7`, `pro 520000 NULL NULL 800 7`; `ai_actions` có `job_brief_optimize` và `asset_description_optimize` với `10,15,1000,8000`.
- [ ] **Step 2:** Chạy → FAIL (chưa có schema).
- [ ] **Step 3:** Viết migration + khung service; `make migrate-up`.
- [ ] **Step 4:** Chạy lại → PASS; `docker compose up -d --build billing-service` và `curl localhost:8089/health` → 200.
- [ ] **Step 5:** Commit `feat(billing-service): scaffold service and billing schema`.

### Task A2: Tính giá Credit và giới hạn (hàm thuần)

**Files:** Create `internal/entity/{plan.go,wallet.go,subscription.go,invoice.go,generation.go,account.go}`, `internal/usecase/rules.go`, test `internal/usecase/rules_test.go`

**Interfaces — Produces:**
- `entity.Plan{Code string; PriceVND int64; IntroPriceVND *int64; PeriodDays int; ProjectLimit *int; KYCBonusSlots, ProfileBonusSlots, PeriodCredits, OverflowGraceDays int; StripePriceID string}`
- `entity.AIAction{Code string; ShortCost, LongCost, LongThresholdChars, MaxInputChars int; Enabled bool}`
- `entity.Account{ID uuid.UUID; KYCVerified, ProfileComplete bool; IntroUsedAt *time.Time; StripeCustomerID string}`
- `usecase.CreditCost(a entity.AIAction, input string) (int, error)` — `ErrActionDisabled`, `ErrInputEmpty`, `ErrInputTooLong`
- `usecase.EffectiveLimit(p entity.Plan, a entity.Account) *int` — bonus chỉ khi `p.Code == "free"`
- `usecase.NewPaymentCode() (string, error)`, `usecase.ValidPaymentCode(s string) bool` — `"PVS"` + 6 ký tự alphabet + 1 ký tự Luhn mod 32, cùng alphabet/thuật toán với `escrow-service/internal/usecase/ordercode.go` (chép, ghi chú nguồn)

- [ ] **Step 1:** Test: `TestCreditCost_1000Runes_Short` (1.000 ký tự "ệ" → 10), `TestCreditCost_1001Runes_Long` (→ 15), `TestCreditCost_OverMax_ErrInputTooLong` (8.001), `TestCreditCost_Disabled_Err`; `TestEffectiveLimit_FreeKYCAndProfile_6`, `TestEffectiveLimit_FreeNothing_3`, `TestEffectiveLimit_PlusIgnoresBonus_10`, `TestEffectiveLimit_Pro_Nil`; `TestPaymentCode_RoundTrip_Valid`, `TestPaymentCode_FDACode_Invalid` (một mã `FDA…` hợp lệ của escrow trả false), `TestPaymentCode_OneCharChanged_Invalid`.
- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3:** Viết entity + `rules.go`.
- [ ] **Step 4:** Chạy → PASS.
- [ ] **Step 5:** Commit `feat(billing-service): credit cost, project limit and payment code rules`.

### Task A3: Tài khoản + ví Credit từ event user-service

**Files:** Create `internal/repository/{accounts.go,wallets.go,credit_tx.go}`, `internal/usecase/account_usecase.go`, `internal/usecase/wallet_usecase.go`, tests `*_integration_test.go`, `account_usecase_test.go`; Modify `main.go` (handlers consumer), `internal/queue/consumer.go` (queue `billing-service.events`)

**Interfaces:**
- Consumes: `auth.account.registered {account_id, email, role, at}`; `profile.kyc_reviewed {account_id, kyc_status, at}` (`kyc_status == "verified"` → true); `profile.completeness {account_id, complete, at}` (Task E1 tạo).
- Produces: `AccountUsecase.OnRegistered(ctx, id uuid.UUID, at time.Time) error` (idempotent: tạo `accounts` + ví Free 50, kỳ `at → at+30d`, ledger `grant reason=free_monthly`); `OnKYCReviewed(ctx, id, verified bool)`; `OnProfileCompleteness(ctx, id, complete bool)` — mỗi lần đổi cờ thì gọi `publishEntitlement(tx, accountID)`.
- Produces: `WalletUsecase.Rollover(ctx, now time.Time) (int, error)` — ví `period_end < now`: ledger `expire = −balance`, `grant` theo gói hiện tại, `period_used=0`, kỳ mới; giữ `held`.
- Produces: `usecase.publishEntitlement(tx *repository.Tx, accountID uuid.UUID) error` → outbox `billing.entitlement.changed {account_id, plan, project_limit (null=không giới hạn), overflow_grace_days, version}`; `version` = `nextval('billing.entitlement_version_seq')`.

- [ ] **Step 1:** Test: `TestAccountUsecase_OnRegistered_Twice_OneWalletOneGrant`, `TestAccountUsecase_OnKYCReviewed_Verified_PublishesLimit5`, `TestAccountUsecase_OnKYCReviewed_Rejected_NoEvent`, `TestAccountUsecase_OnProfileCompleteness_AfterKYC_PublishesLimit6`, `TestWalletUsecase_Rollover_ExpiresBalanceKeepsHeld` (balance 30, held 15 → ledger expire −30, grant +50, held vẫn 15), `TestWalletUsecase_Rollover_NotDue_NoChange`, `TestEntitlement_VersionIncreases`.
- [ ] **Step 2:** FAIL → **Step 3:** viết → **Step 4:** PASS (cover usecase ≥ 80%).
- [ ] **Step 5:** Commit `feat(billing-service): accounts, free credit wallet and entitlement events`.

### Task A4: API đọc + gateway

**Files:** Create `internal/handler/{handler.go,plans_handler.go,me_handler.go}`, test `handler_integration_test.go`; Modify `services/api-gateway/internal/proxy/proxy.go` (+ `BillingServiceURL` env `BILLING_SERVICE_URL`, default `http://billing-service:8089`), `proxy_test.go`, `docker-compose.yml` (gateway env + depends_on)

**Interfaces — Produces:**
- `GET /billing/plans` (public) → `{plans:[{code,price_vnd,intro_price_vnd,project_limit,kyc_bonus_slots,profile_bonus_slots,period_credits,overflow_grace_days}], ai_actions:[{code,short_cost,long_cost,long_threshold_chars}], rails:["vietqr","stripe"?]}` — `stripe` chỉ khi `STRIPE_SECRET_KEY` ≠ "".
- `GET /billing/me` (auth) → `{plan, subscription|null, project_limit, wallet:{balance,held,period_granted,period_used,period_end}, intro_available}`.
- `GET /billing/credits/transactions?cursor=` (auth) → 20/trang, mới nhất trước.
- Gateway: `api.Get("/billing/plans", billing)`; `api.Post("/billing/webhook/stripe", perIPLimit, billing)`; `api.All("/billing/*", cfg.RequireAuth, perAccountLimit(60), billing)`; `api.Post("/billing/ai/generations", cfg.RequireAuth, perAccountLimit(10), billing)` đặt **trước** catch-all.

- [ ] **Step 1:** Test handler: plans không token 200 đủ 3 gói; `/billing/me` không identity 401; tài khoản mới → `plan=free, project_limit=3, wallet.balance=50, intro_available=true`. Test gateway: `/billing/me` không token 401, `/billing/plans` không token tới upstream.
- [ ] **Step 2–4:** FAIL → viết → PASS.
- [ ] **Step 5:** Commit `feat(billing-service): plans and me endpoints behind the gateway`.

**Checkpoint A** — chạy toàn bộ test billing + gateway, `graphify update .`, báo owner kết quả, **dừng chờ duyệt**.

---

## Part B — Gói trả bằng VietQR, vòng đời, lịch sử

### Task B1: Escrow định tuyến tiền mã `PVS`

**Files:** Modify `services/escrow-service/internal/usecase/ordercode.go` (`ValidCode(s, prefix string) bool`, `FindCodes(content, prefix string) []string`; `ValidOrderCode`/`FindOrderCodes` gọi qua với `"FDA"`), `internal/usecase/funding_usecase.go` (`locate` không thấy đơn → nếu có mã `PVS` → nhánh billing), `internal/entity/order.go` (`MatchBilling MatchStatus = "billing"`); Create `migrations/00NN_payments_billing.{up,down}.sql` (số = lớn nhất + 1; thêm `'billing'` vào CHECK `escrow.payments.match_status`); Tests `ordercode_test.go`, `funding_billing_integration_test.go`. Đọc `services/escrow-service/HANDOVER.md` trước.

**Interfaces — Produces:** outbox escrow `billing.payment.received {provider, txn_id, payment_code, amount_vnd, received_at}` trong cùng transaction với `InsertPayment(match_status='billing')`.

- [ ] **Step 1:** Test: `TestFindCodes_PVS_FoundFDAIgnored`; `TestFund_PVSContent_StoredAsBillingAndOneEvent`; `TestFund_PVSRedelivered_DuplicateNoSecondEvent`; `TestFund_FDAAndPVSBoth_OrderWins` (có đơn FDA thật → matched như cũ, không event billing); toàn bộ test escrow cũ vẫn xanh.
- [ ] **Step 2–4:** FAIL → viết → PASS (`go test ./...` escrow-service).
- [ ] **Step 5:** Commit `feat(escrow-service): route PVS bank transfers to billing`.

### Task B2: Checkout VietQR + hoá đơn

**Files:** Create `internal/repository/{invoices.go,subscriptions.go,subtx.go}`, `internal/usecase/subscription_usecase.go`, `internal/handler/checkout_handler.go`, tests. QR: dùng cùng nguồn VietQR như escrow (`VIETQR_BANK_BIN`, `VIETQR_ACCOUNT_NO`, `VIETQR_ACCOUNT_NAME` env; ảnh từ URL `img.vietqr.io` như `escrow-service/internal/provider/sandbox.go` `QRFor`).

**Interfaces — Produces:**
- `SubscriptionUsecase.Checkout(ctx, acct uuid.UUID, in CheckoutInput) (*entity.Invoice, error)`; `CheckoutInput{Plan string; Kind string /*new|renewal|upgrade*/; Rail string; IdempotencyKey string; BuyerName, BuyerTaxCode, BuyerAddress string}`.
- Luật: `kind` phải khớp trạng thái (`new` khi không có gói sống; `renewal` khi `active|grace` cùng plan; `upgrade` chỉ plus→pro) — sai → `ErrKindNotAllowed` (409). Plus + `intro_used_at IS NULL` + `kind=new` → `amount = intro_price_vnd`, `is_intro`. Hoá đơn mở cũ → `void` trong cùng tx. `expires_at = now + 15 phút`. `number = 'PRV-' || năm || '-' || lpad(nextval,6,'0')`. Cùng `IdempotencyKey` (cột `idempotency_key` có từ A1) → trả lại hoá đơn cũ.
- `POST /billing/checkout` (header `Idempotency-Key` bắt buộc, 400 nếu thiếu) → `{invoice:{id,number,amount_vnd,expires_at,status}, qr:{image_url,payment_code,bank,account_name}}`; `GET /billing/invoices`, `GET /billing/invoices/:id` (người khác 404), `POST /billing/invoices/:id/refresh` (hoá đơn `expired` → tạo hoá đơn mới cùng plan/kind).

- [ ] **Step 1:** Test: `TestCheckout_PlusFirstTime_Intro26000`, `TestCheckout_PlusIntroUsed_130000`, `TestCheckout_ProNeverIntro_520000`, `TestCheckout_NewWhileActive_409`, `TestCheckout_UpgradeFromPro_409`, `TestCheckout_SameIdempotencyKey_SameInvoice`, `TestCheckout_SecondCheckout_VoidsFirst`, `TestInvoices_OtherAccount_404`, handler thiếu `Idempotency-Key` 400.
- [ ] **Step 2–4:** FAIL → viết → PASS.
- [ ] **Step 5:** Commit `feat(billing-service): VietQR checkout and invoices`.

### Task B3: Nhận tiền → kích hoạt / gia hạn / nâng cấp

**Files:** Modify `subscription_usecase.go` (+ `ApplyPayment`), `main.go` (handler `billing.payment.received`); tests `subscription_payment_integration_test.go`

**Interfaces — Produces:** `SubscriptionUsecase.ApplyPayment(ctx, p PaymentReceived) error`; `PaymentReceived{Provider, TxnID, PaymentCode string; AmountVND int64; ReceivedAt time.Time}`. Một transaction, `FOR UPDATE` invoice theo `payment_code`:
- chèn `subscription_transactions(kind=payment_received, provider, provider_txn_id)` trước — trùng `uq_subtx_provider` → return nil (đã xử lý);
- không thấy invoice / invoice `void` / sai số tiền → `payment_mismatch` + outbox `billing.payment_mismatch {account_id?, invoice_id?, provider, txn_id, amount_vnd}`; invoice giữ nguyên;
- `open|expired` đúng số tiền → `paid`; `new`: tạo subscription `active` kỳ `received_at → +30d`, `intro_used_at`; `renewal`: kỳ mới bắt đầu từ `current_period_end` cũ nếu gói `active|grace`, từ `received_at` nếu `expired`, `status=active`, `reminded_at=NULL`; `upgrade`: `plan_code=pro`, kỳ mới từ `received_at`, ví `grant +(pro−plus) reason=upgrade_diff`;
- ví: `new`/`renewal` → expire số dư + grant `period_credits`, kỳ ví = kỳ subscription;
- ghi `activated|renewed|upgraded`, outbox `billing.subscription.activated {account_id, plan, period_end}` + `publishEntitlement`.

- [ ] **Step 1:** Test: `TestApplyPayment_NewPlus_ActiveAnd300Credits`, `TestApplyPayment_Redelivered_ActivatesOnce`, `TestApplyPayment_ExpiredInvoice_StillActivates`, `TestApplyPayment_VoidInvoice_Mismatch`, `TestApplyPayment_WrongAmount_MismatchInvoiceStaysOpen`, `TestApplyPayment_RenewalInGrace_StartsAtOldEnd`, `TestApplyPayment_RenewalAfterExpired_StartsNow`, `TestApplyPayment_UpgradePlusToPro_Plus500OnceAndNewPeriod`, `TestApplyPayment_IntroUsedSetOnlyForIntro`.
- [ ] **Step 2–4:** FAIL → viết → PASS.
- [ ] **Step 5:** Commit `feat(billing-service): activate, renew and upgrade on payment`.

### Task B4: Sweep vòng đời + gia hạn + lịch sử

**Files:** Create `internal/usecase/sweep.go`, `internal/handler/subscription_handler.go`; Modify `main.go` (ticker 1 phút, chạy `Sweep`), tests `sweep_integration_test.go`

**Interfaces — Produces:** `SubscriptionUsecase.Sweep(ctx, now time.Time) error` gồm (mỗi bước `FOR UPDATE SKIP LOCKED`, batch 100):
1. invoice `open` quá `expires_at` → `expired`;
2. subscription `active`, `rail=vietqr`, `renew`, `reminded_at IS NULL`, `period_end − 3d ≤ now` → outbox `billing.renewal_due {account_id, plan, period_end, amount_vnd}`, `reminded_at=now`;
3. `active` và `period_end ≤ now` → `grace`, `grace_ends_at = period_end + 3d`, ghi `grace_started`;
4. `grace` và `grace_ends_at ≤ now` → `expired`, ghi `expired`, ví về Free (expire + grant 50, kỳ `now → +30d`), outbox `billing.subscription.expired` + `publishEntitlement`;
5. `WalletUsecase.Rollover(now)`;
6. generation `pending` quá 3 phút → Task D1 `CreditUsecase.ReleaseStale`.
- `POST /billing/subscription/renew {renew: bool}` → ghi `renew_on|renew_off`; Stripe → Task C1. `GET /billing/history?cursor=` → `subscription_transactions` của tôi. `GET /billing/admin/mismatches` (identity có role ADMIN, không thì 403) → các dòng `payment_mismatch` chưa xử lý; `POST /billing/admin/mismatches/:id/resolve {note}` ghi `actor=admin` (hoàn tiền vẫn làm tay theo ADR-037 D6).

- [ ] **Step 1:** Test: `TestSweep_InvoiceExpired`, `TestSweep_RenewalDueOnce` (chạy 2 lần, 1 event), `TestSweep_RenewOff_NoReminder`, `TestSweep_ActiveEnded_Grace3Days`, `TestSweep_GraceEnded_ExpiredFree50AndEntitlement3`, `TestSweep_TwoConcurrent_NoDoubleTransition`, `TestRenew_Toggle_RecordsHistory`, `TestAdminMismatches_NonAdmin_403`.
- [ ] **Step 2–4:** FAIL → viết → PASS.
- [ ] **Step 5:** Commit `feat(billing-service): lifecycle sweep, renew toggle and history`.

**Checkpoint B** — test escrow + billing xanh; thử tay: checkout → `POST /dev/simulate-payment` của escrow (sandbox) với nội dung `PVS…` → `/billing/me` ra Plus. `graphify update .`, **dừng chờ duyệt**.

---

## Part C — Stripe (test mode)

### Task C1: Checkout Session + webhook

**Files:** Modify `services/billing-service/go.mod` (`github.com/stripe/stripe-go/v8x` — bản ổn định mới nhất ≥ 2 tuần, ghim chính xác); Create `internal/provider/stripe.go`, `internal/handler/stripe_webhook.go`; Modify `subscription_usecase.go`; migration `0003_stripe_prices` nếu cần cột; tests `stripe_test.go` (server giả `httptest` cho API Stripe), `stripe_webhook_test.go`.

**Interfaces — Produces:**
- `provider.Stripe` (nil khi `STRIPE_SECRET_KEY` rỗng): `CreateCheckout(ctx, inv entity.Invoice, customerID string, priceID string, introCoupon string) (url string, sessionID string, err error)` — `mode=subscription`, `client_reference_id=invoice.id`, `metadata.account_id`, idempotency key = `invoice.id`; Plus tháng đầu dùng coupon `STRIPE_PLUS_INTRO_COUPON` (giảm 104.000 VND, `duration=once`).
- `POST /billing/webhook/stripe`: `webhook.ConstructEvent(body, sig, STRIPE_WEBHOOK_SECRET)` (lệch 300 s); xử lý `checkout.session.completed` (→ `ApplyPayment` với `Provider="stripe"`, `TxnID=event.id`, `PaymentCode` = invoice qua `client_reference_id`), `invoice.paid` (gia hạn: tạo invoice `renewal` paid + kỳ mới), `invoice.payment_failed` (ghi `payment_failed`, không đổi trạng thái), `customer.subscription.deleted` (`renew=false`); event khác → 200 bỏ qua. Trùng `event.id` → 200 không làm gì.
- `POST /billing/subscription/renew` với rail stripe → `cancel_at_period_end = !renew`.

- [ ] **Step 1:** Test: `TestStripeWebhook_BadSignature_400`, `TestStripeWebhook_OldTimestamp_400`, `TestStripeWebhook_SessionCompleted_ActivatesPlus`, `TestStripeWebhook_SameEventTwice_Once`, `TestStripeWebhook_PaymentFailed_StaysActive`, `TestStripeWebhook_UnknownType_200`, `TestPlans_NoStripeKey_RailsOnlyVietQR`.
- [ ] **Step 2–4:** FAIL → viết → PASS.
- [ ] **Step 5:** Commit `feat(billing-service): Stripe test-mode checkout and webhook`.

**Checkpoint C** — thử với Stripe test key của owner + `stripe listen --forward-to localhost:8080/api/v1/billing/webhook/stripe`. **Dừng chờ duyệt.**

---

## Part D — AI Generate có Credit

### Task D1: Báo giá, giữ, trừ, hoàn

**Files:** Create `internal/repository/generations.go`, `internal/usecase/credit_usecase.go`, `internal/handler/ai_handler.go`, tests `credit_usecase_test.go`, `credit_integration_test.go`; Modify `main.go` (handler `ai.generate.completed`)

**Interfaces — Produces:**
- `CreditUsecase.Quote(ctx, acct uuid.UUID, action string, chars int) (cost, balance int, err error)` — `GET /billing/ai/quote?action=&chars=`.
- `CreditUsecase.Generate(ctx, acct uuid.UUID, in GenerateInput) (*entity.Generation, error)`; `GenerateInput{Action, Input, Lang string /*VN|EN*/; ExpectedCost int; IdempotencyKey string}`. Lỗi: `ErrCostChanged` (409 `COST_CHANGED`, kèm `cost`), `ErrIdempotencyConflict` (409), `ErrInsufficientCredits` (402, kèm `cost`, `balance`). Giữ bằng một câu `UPDATE … SET balance=balance-$c, held=held+$c WHERE account_id=$1 AND balance>=$c`; outbox `ai.generate.requested {generation_id, action, input, lang}`. `POST /billing/ai/generations` → 202 `{generation_id, status}`; `GET /billing/ai/generations/:id` → `{status, output?, error_code?, cost}` (người khác 404).
- `CreditUsecase.Complete(ctx, r GenerateResult) error`; `GenerateResult{GenerationID uuid.UUID; OK bool; Output, ErrorCode string}` — chỉ khi `UPDATE … WHERE status='pending'` đổi 1 dòng: OK → `commit` (`held-=c, period_used+=c`), lỗi → `release` (`held-=c, balance+=c`).
- `CreditUsecase.ReleaseStale(ctx, now time.Time) (int, error)` — pending > 3 phút → `failed`, `error_code=timeout`, release. Sweep xoá `output` sau 24 giờ.

- [ ] **Step 1:** Test: `TestCreditUsecase_Generate_HoldsAndQueues`, `TestCreditUsecase_Generate_SameKeyTwice_HoldsOnce`, `TestCreditUsecase_Generate_SameKeyOtherInput_Conflict`, `TestCreditUsecase_Generate_CostChanged_409`, `TestCreditUsecase_Generate_NotEnough_402NoHold`, `TestCreditUsecase_Generate_50Concurrent_NeverNegative` (ví 50, 50 request cost 10 → đúng 5 thành công), `TestCreditUsecase_Complete_OK_Commit`, `TestCreditUsecase_Complete_Fail_Release`, `TestCreditUsecase_Complete_Twice_Once`, `TestCreditUsecase_Complete_AfterStaleRelease_Ignored`, `TestCreditUsecase_ReleaseStale_3Min`.
- [ ] **Step 2–4:** FAIL → viết → PASS.
- [ ] **Step 5:** Commit `feat(billing-service): AI credit quote, hold, commit and refund`.

### Task D2: ai-service gọi OpenAI

**Files:** Modify `services/ai-service/requirements.txt` (`openai==<bản ổn định ≥ 2 tuần>`); Create `app/assist/{__init__.py,prompts.py,generator.py,consumer.py}`, `app/assist/tests/{test_generator.py,test_consumer.py}`; Modify app startup (nơi đang khởi động `moderation.consumer.run_consumer`) để chạy thêm `assist.consumer.run_consumer` khi `OPENAI_API_KEY` ≠ ""; `docker-compose.yml` ai-service env `OPENAI_API_KEY`, `OPENAI_MODEL` (mặc định do owner chọn), `OPENAI_TIMEOUT=60`.

**Interfaces:**
- Consumes `ai.generate.requested`; Produces `ai.generate.completed {generation_id, ok, output?, error_code?}` (`error_code` ∈ `timeout|rate_limited|provider_error|empty_output`).
- `generate(action: str, text: str, lang: str, client) -> str` — prompt theo `action` (`job_brief_optimize`, `asset_description_optimize`), giữ nghĩa, không bịa tính năng, trả cùng ngôn ngữ, tối đa 1.200 từ; retry 3 lần backoff 1/2/4 s cho lỗi tạm; không log `text`/output.

- [ ] **Step 1:** pytest: `test_generate_uses_action_prompt` (client giả ghi lại messages), `test_generate_retries_then_ok`, `test_generate_empty_output_raises`, `test_handle_request_success_publishes_ok`, `test_handle_request_provider_error_publishes_failed`, `test_consumer_disabled_without_key`.
- [ ] **Step 2–4:** FAIL → viết → PASS (`pytest app/assist -q`).
- [ ] **Step 5:** Commit `feat(ai-service): OpenAI assist consumer for credit generations`.

**Checkpoint D** — thử với key OpenAI của owner: generate → completed → ví trừ đúng; tắt ai-service → sau 3 phút Credit hoàn. **Dừng chờ duyệt.**

---

## Part E — Giới hạn dự án và tự đóng

### Task E1: user-service phát `profile.completeness`

**Files:** Modify `services/user-service/internal/usecase/profile_usecase.go` (sau khi lưu bio/headline/skills), test `profile_usecase_test.go`

**Interfaces — Produces:** `usecase.ProfileComplete(p entity.Profile) bool` (D8); outbox `profile.completeness {account_id, complete, at}` chỉ khi giá trị đổi so với trước khi lưu.

- [ ] **Step 1:** Test: `TestProfileComplete_AllThree_True`, `TestProfileComplete_NoSkill_False`, `TestProfileUsecase_Update_BecomesComplete_EmitsOnce`, `TestProfileUsecase_Update_StillComplete_NoEvent`.
- [ ] **Step 2–4 → Step 5:** Commit `feat(user-service): emit profile completeness for plan bonus`.

### Task E2: asset-service — entitlement, đơn đang mở, kiểm khi đăng bán

**Files:** Create `services/asset-service/migrations/00NN_plan_limits.{up,down}.sql` (`plan_limits(account_id PK, plan, project_limit NULL, overflow_grace_days, version, over_limit_since NULL, warned_at NULL)` — tên `entitlements` đã dùng cho quyền tải, `asset_open_orders(order_id PK, asset_id, status)` + index `asset_id`, cột `assets.pause_reason TEXT NULL`), `internal/usecase/limit_usecase.go`, `internal/repository/limits.go`, tests; Modify `market_usecase.go` (`List`), consumer (`billing.entitlement.changed`, `escrow.created|funded|disputed|completed|cancelled|expired|refunded`), `handler` (`GET /assets/me/limit`). Đọc `services/asset-service/HANDOVER.md` trước.

**Interfaces — Produces:**
- `LimitUsecase.OnEntitlement(ctx, e Entitlement) error` (bỏ qua `version` cũ hơn) → gọi `reconcile(tx, owner)`.
- `LimitUsecase.reconcile(tx, owner uuid.UUID) error` — `active > limit` và `over_limit_since IS NULL` → đặt mốc + outbox `project.limit_exceeded {account_id, kind:"asset", active, limit, closes_at}`; `active ≤ limit` và có mốc → xoá + `project.limit_resolved`. Gọi sau `OnEntitlement`, `List`, pause, xoá asset.
- `MarketUsecase.List`: trong tx, `SELECT … FROM plan_limits WHERE account_id=$1 FOR UPDATE` (không có dòng → limit 3), `count(LISTED) >= limit` → `ErrProjectLimit` (403 `PROJECT_LIMIT_REACHED` `{limit, active}`); relist asset có `pause_reason='plan_limit'` đi đúng đường này và xoá `pause_reason`.
- `GET /assets/me/limit` → `{active, limit, closes_at, candidates:[asset_id], auto_closed:[{id,title,paused_at}]}`; `candidates` = `autoCloseCandidates(tx, owner, n)` của Task E3.

- [ ] **Step 1:** Test: `TestMarketList_AtLimit_403`, `TestMarketList_NoEntitlementRow_Limit3`, `TestMarketList_ProNil_Unlimited`, `TestMarketList_Concurrent_TwoAtLastSlot_OneWins`, `TestOnEntitlement_OldVersion_Ignored`, `TestReconcile_OverLimit_SetsMarkAndEventOnce`, `TestReconcile_BackUnder_ClearsMark`, `TestOpenOrders_CreatedThenCompleted_NotOpen`.
- [ ] **Step 2–4 → Step 5:** Commit `feat(asset-service): plan limit projection and listing check`.

### Task E3: asset-service — tự tạm dừng phần vượt

**Files:** Modify `limit_usecase.go` (+ `AutoCloseSweep`, `autoCloseCandidates`), `main.go` / worker (ticker 1 giờ), tests `autoclose_integration_test.go`

**Interfaces — Produces:**
- `autoCloseCandidates(tx, owner uuid.UUID, n int) ([]uuid.UUID, error)` — asset `LISTED` của owner, loại có dòng `asset_open_orders`; sắp `(đã bán: EXISTS dòng `entitlements` quyền tải của người mua) ASC, price_vnd ASC NULLS FIRST, listed_at ASC`; lấy `n`.
- `LimitUsecase.AutoCloseSweep(ctx, now time.Time) (int, error)` — tài khoản `over_limit_since + overflow_grace_days ≤ now` (`FOR UPDATE SKIP LOCKED` dòng `plan_limits`), đếm lại, `n = active − limit`, `SetSaleStatus(PAUSED)` + `pause_reason='plan_limit'`, outbox `project.auto_closed {account_id, kind:"asset", ids}`, `reconcile`.

- [ ] **Step 1:** Test: `TestAutoClose_BeforeDeadline_Nothing`, `TestAutoClose_PausesExactlyExcess`, `TestAutoClose_Order_UnsoldThenCheapest`, `TestAutoClose_SkipsOpenOrder`, `TestAutoClose_NotEnoughCandidates_KeepsMark`, `TestAutoClose_TwoSweepsConcurrent_ClosesExactlyExcess`, `TestAutoClose_UpgradedBefore_NoPause`, `TestRelist_PlanLimitPaused_NeedsSlot`.
- [ ] **Step 2–4 → Step 5:** Commit `feat(asset-service): auto-pause listings over the plan limit`.

### Task E4: job-service — kiểm khi đăng + tự đóng

**Files:** Create `services/job-service/migrations/00NN_plan_limits.{up,down}.sql` (`job.plan_limits` như E2), `internal/usecase/limit_usecase.go`, `internal/repository/limits.go`, tests; Modify `job_usecase.go` (`Publish`, `Reopen`, close), consumer (`billing.entitlement.changed`), handler `GET /jobs/me/limit`, `main.go` (ticker 1 giờ). Đọc `services/job-service/HANDOVER.md` trước.

**Interfaces — Produces:** cùng hình dạng E2/E3 với `kind:"job"`:
- `Publish`/`Reopen`: `count(status='open') >= limit` → 403 `PROJECT_LIMIT_REACHED`.
- `autoCloseCandidates`: job `open` của client, loại job có hợp đồng chưa kết thúc, đề xuất đã chấp nhận, hoặc tranh chấp mở; sắp `(có đề xuất) ASC, budget_max_vnd ASC, published_at ASC`.
- `AutoCloseSweep`: đóng bằng đúng hàm đóng job hiện có (để applicant nhận `job.closed` như cũ) với `close_reason='plan_limit'`.
- `GET /jobs/me/limit` → `{active, limit, closes_at, candidates:[job_id], auto_closed:[{id,title,closed_at}]}`.

- [ ] **Step 1:** Test: `TestPublish_AtLimit_403`, `TestReopen_AtLimit_403`, `TestJobAutoClose_PicksNoProposalsThenLowestBudget`, `TestJobAutoClose_SkipsActiveContract`, `TestJobAutoClose_UserClosedMeanwhile_NothingClosed`, `TestJobAutoClose_ApplicantsGetJobClosed`, `TestJobLimit_CandidatesMatchSweep`.
- [ ] **Step 2–4 → Step 5:** Commit `feat(job-service): plan limit check and auto-close`.

### Task E5: Thông báo

**Files:** Modify `services/notification-service/internal/usecase/build.go` (+ test `build_test.go`), consumer bindings.

**Interfaces — Consumes:** `project.limit_exceeded`, `project.auto_closed`, `billing.renewal_due`, `billing.subscription.activated`, `billing.subscription.expired`, `billing.payment_mismatch`. Nhắc "còn 2 ngày" cho `project.limit_exceeded`: notification-service không có lịch → asset/job sweep phát thêm `project.limit_closing_soon` khi `closes_at − 2d ≤ now` một lần (cột `warned_at` trong `plan_limits`).

- [ ] **Step 1:** Test: mỗi routing key ra đúng `kind` + data chỉ id/số/ngày (không tiêu đề job nda); `closing_soon` gửi một lần.
- [ ] **Step 2–4 → Step 5:** Commit `feat(notification-service): plan, renewal and limit notifications`.

**Checkpoint E** — test 5 service xanh; thử tay: tài khoản Free 7 job → banner/notification → đẩy `over_limit_since` lùi 7 ngày → sweep đóng đúng 2 job. **Dừng chờ duyệt.**

---

## Part F — Web

Trước khi code mỗi task UI: gọi skill `frontend-design` và `impeccable` (theo memory owner); bám mockup đã duyệt (bảng giá 3 thẻ).

### Task F1: `lib/billing.ts`

**Files:** Create `apps/web/lib/billing.ts`, `apps/web/lib/billing.test.ts`

**Interfaces — Produces:** types `Plan`, `AiAction`, `BillingMe`, `Invoice`, `CheckoutResult`, `CreditTx`, `HistoryItem`, `Generation`, `ProjectLimit`; hooks `usePlans()`, `useBillingMe()`, `useInvoices()`, `useInvoice(id)`, `useCreditTransactions()`, `useBillingHistory()`, `useAssetLimit()`, `useJobLimit()`; mutations `useCheckout()` (sinh `Idempotency-Key` bằng `crypto.randomUUID()` mỗi lần mở checkout), `useSetRenew()`, `useRefreshInvoice()`, `useGenerate()` (key sinh mỗi lần bấm xác nhận, retry dùng lại key), `useGenerationPoll(id)` (1,5 s, dừng khi `succeeded|failed`); `creditCostFor(action: AiAction, text: string): number` (đếm ký tự Unicode bằng `Array.from(text).length`, chỉ để hiện; server quyết định).

- [ ] **Step 1:** Vitest: `creditCostFor` 1.000/1.001 ký tự tiếng Việt → 10/15; `useGenerate` gửi cùng header khi retry; poll dừng ở `failed`.
- [ ] **Step 2–4 → Step 5:** Commit `feat(web): billing client and hooks`.

### Task F2: Bảng giá + Thanh toán

**Files:** Create `app/components/billing/{PricingPlans.tsx,BillingCheckout.tsx,PaymentQR.tsx}` + tests; Modify `app/components/landing/PricingPage.tsx` (thay toàn bộ nội dung bằng `PricingPlans`, bỏ USDC/gói năm/tỷ giá cứng), `marketplace/CheckoutPanel.tsx` (dùng `PaymentQR` chung, không đổi hành vi).

**Interfaces:** `PricingPlans({lang, me?: BillingMe, onChoose(plan)})`; `BillingCheckout({lang, plan, kind})` — bước 1 hoá đơn, bước 2 QR/Stripe, trạng thái hết hạn + "Tạo mã mới", link "Đổi gói"; `PaymentQR({lang, imageUrl, amountVnd, code, expiresAt, status})`.

- [ ] **Step 1:** Test: 3 thẻ đọc giá từ API (26.000/130.000/520.000), `intro_available=false` → nút "Chọn Plus"; gói hiện tại khoá; checkout không cho tới bước 2 khi chưa xác nhận bước 1; hết hạn hiện "Tạo mã mới"; không có `stripe` trong `rails` → không hiện tab thẻ.
- [ ] **Step 2–4:** FAIL → viết → PASS + `npm run typecheck`.
- [ ] **Step 5:** Commit `feat(web): pricing cards and plan checkout`.

### Task F3: Workspace "Gói & AI Credit"

**Files:** Create `app/components/billing/{BillingWorkspace.tsx,BillingOverview.tsx,CreditWallet.tsx,ProjectLimits.tsx,BillingHistory.tsx,InvoicePrint.tsx,LimitBanner.tsx,LimitReachedDialog.tsx}` + tests; Modify `workspace/DashboardView.tsx` (mục sidebar `billing`, icon `Gem`, trên "Cài đặt", cả hai role), `shared/UserProfileDropdown.tsx` (huy hiệu gói + link), form đăng tài sản và đăng job (bắt `403 PROJECT_LIMIT_REACHED` → `LimitReachedDialog`).

- [ ] **Step 1:** Test: overview ân hạn → nút chính "Gia hạn"; ví hiện `aria-label` đủ số; giới hạn hiện badge "Tự đóng dd/mm" đúng `candidates`, "Không tự đóng" khi không nằm trong `candidates` và có đơn/hợp đồng (field `protected` từ API), đóng hàng loạt mở dialog nêu tên; "Khôi phục" gọi relist/reopen và hiện lỗi 403 tại chỗ; lịch sử rỗng → empty state.
- [ ] **Step 2–4 → Step 5:** Commit `feat(web): billing workspace, credit wallet and project limits`.

### Task F4: Hộp xác nhận AI

**Files:** Create `app/components/billing/AiConfirmDialog.tsx` + test; Modify `marketplace/AssetAssist.tsx` (bỏ auto-draft `useEffect`, nút "Tối ưu bằng AI, N Credit" → dialog → `useGenerate` → điền kết quả, giữ Hoàn tác), `lib/assist.ts` (`draftDescription` không còn dùng cho mô tả; giữ tag/price mock), form job brief (`client/ClientPostJobView.tsx` ô mô tả) dùng cùng dialog với `action=job_brief_optimize`.

- [ ] **Step 1:** Test: gõ tiêu đề không còn tự sinh; Huỷ không gọi API; 1.240 ký tự hiện 15 và "210 còn 195"; `409 COST_CHANGED` mở lại với giá mới; `402` → nút "Xem gói"; `failed` → "Đã hoàn N Credit" + Thử lại mở lại dialog.
- [ ] **Step 2–4 → Step 5:** Commit `feat(web): confirm-before-generate AI with credits`.

**Checkpoint F** — `impeccable detect` trên `app/components/billing`, ảnh chụp 375/1280 sáng/tối, UAT với owner. **Dừng chờ duyệt.**

---

## Part G — E2E, tài liệu

### Task G1: `e2e_billing.py`

**Files:** Create `services/asset-service/test/e2e/e2e_billing.py`; Modify `compose.e2e.yml` (billing-service, `SEPAY` sandbox, sweep interval ngắn `BILLING_SWEEP_INTERVAL=2s`, `LIMIT_SWEEP_INTERVAL=2s`, ai-service với OpenAI giả qua `OPENAI_BASE_URL` trỏ một stub), `README.md` bảng kết quả.

Kịch bản: đăng ký → Free 50 Credit, limit 3 → KYC duyệt → limit 5 → checkout Plus 26.000 → sandbox webhook `PVS…` → Plus, 300 Credit, limit 10 → gửi lại webhook → không đổi → generate (stub OK) → −10 → generate (stub lỗi) → hoàn → hết hạn giả lập (đẩy `current_period_end`) → grace → expired → Free 5 → 7 job đang mở → `project.limit_exceeded` → lùi mốc 7 ngày → sweep đóng đúng 2 job chưa có đề xuất → reopen 403 → nâng cấp → reopen 200.

- [ ] **Step 1:** Viết script → chạy trên stack `p3e2e` → toàn bộ PASS, ghi số vào README.
- [ ] **Step 2:** Commit `test(billing-service): end-to-end plan, credit and limit flow`.

### Task G2: Tài liệu

**Files:** Create `services/billing-service/HANDOVER.md` (nguyên tắc không được phá, bản đồ sửa gì mở file nào, bẫy, việc còn mở) + `RUNBOOK.md` (đối soát `payment_mismatch`, replay webhook, xoay key); Modify `CLAUDE.md` + `AGENTS.md` (thêm `services/billing-service/` vào monorepo, dòng module vào bảng "Module đã hoàn tất" chỉ khi owner duyệt), ADR-048 trạng thái, `escrow-service/HANDOVER.md` (nhánh `PVS`), `asset-service`/`job-service` HANDOVER (luật giới hạn + tự đóng).

- [ ] **Step 1:** Viết → `graphify update .` → commit `docs(billing-service): handover, runbook and ADR-048 status`.

**Checkpoint cuối** — tự review toàn branch bằng skill `code-review` (native, không subagent theo memory owner) + `security-review` cho phần thanh toán/webhook; owner chọn PR.
