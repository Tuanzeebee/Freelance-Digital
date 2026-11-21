# billing-service — Gói dịch vụ, AI Credit, giới hạn dự án: Handover

> **Trạng thái:** code xong Part A → G + billing admin Phần A–B (backend + Prova Admin, 15/11) trên nhánh `feature/subscription` (15/11/2026), các checkpoint A → F owner đã duyệt. Chưa merge.
> **Đọc file này trước** khi sửa bất cứ gì liên quan tới gói Free/Plus/Pro, hoá đơn gói, ví AI Credit hay giới hạn số dự án, dù người sửa là người hay AI.
> - Quyết định: [ADR-048](../../docs/decisions/048-subscription-ai-credits.md) (D1–D17, D12; D18 đã bỏ). ADR thắng mọi tài liệu khác.
> - Plan đã chạy: [2026-11-14-subscription-ai-credits.md](../../docs/superpowers/plans/2026-11-14-subscription-ai-credits.md); UI: [spec](../../docs/superpowers/specs/2026-11-14-subscription-ui-design.md).
> - Vận hành: [RUNBOOK.md](RUNBOOK.md). E2E: [`e2e_billing.py`](../asset-service/test/e2e/README.md) (39/39).

---

## 1. Service này làm gì (30 giây)

- Giữ **gói** của mỗi tài khoản (Free mặc định, Plus, Pro), **hoá đơn** từng lần trả, **lịch sử** thay đổi gói, **ví AI Credit** và các **lần chạy AI** đã trả Credit.
- Giá tính bằng VND và đọc từ bảng `billing.plans` (D15): Plus tháng đầu 26.000, Plus 130.000, Pro 520.000, chu kỳ 30 ngày, ân hạn 3 ngày (D10).
- **Không nhận tiền thật.** VietQR đi qua escrow-service + SePay, mà SePay chỉ được Test mode (ADR-037). Stripe chỉ nhận key `sk_test_`/`rk_test_`, config từ chối key khác. Bật tiền thật cần ADR mới.
- Không tự chặn đăng dự án: billing chỉ phát `billing.entitlement.changed`. asset-service và job-service giữ bảng chiếu `plan_limits` và tự kiểm khi đăng (D12).

## 2. Nguyên tắc không được phá

1. **Tiền chỉ đến qua escrow-service hoặc webhook Stripe đã ký.** Billing không có webhook ngân hàng riêng. escrow nhận chuyển khoản, thấy mã `PVS…` hợp lệ thì phát `billing.payment.received` qua outbox (ADR-048 §3).
2. **Trang web không bao giờ tự kết luận đã trả.** Hoá đơn chỉ thành `paid` khi một payment khớp đúng mã và đúng số tiền. Sai số tiền, hoá đơn đã void, hay mã không khớp hoá đơn nào → `payment_mismatch` cho admin đối soát tay, gói không đổi.
3. **Mỗi giao dịch ngân hàng được ghi đúng một lần:** index duy nhất `uq_subtx_provider` trên `(provider, provider_txn_id)` với `kind='payment_received'`.
4. **Nội dung gửi AI và kết quả chỉ giữ 24 giờ:** sweep xoá `output` của generation và trường `input` trong dòng outbox `ai.generate.requested` đã phát.
5. **Credit: giữ → trừ → hoàn.** `Generate` giữ Credit trong cùng transaction tạo generation. Kết quả OK thì commit (ledger dòng số 0, vì số dư đã trừ lúc giữ). Lỗi, output rỗng hoặc quá 3 phút không có kết quả thì hoàn. Kết quả đến muộn cho một lần đã kết thúc bị bỏ qua.
6. **Server quyết định giá Credit.** Client gửi `expected_cost`; lệch thì 409 `COST_CHANGED` kèm giá thật, không giữ gì. Đếm ký tự Unicode (`utf8.RuneCountInString`).
7. **Idempotency-Key bắt buộc** cho `POST /billing/checkout` và `POST /billing/ai/generations`. Cùng key cùng nội dung trả lại kết quả cũ; cùng key khác nội dung 409 `IDEMPOTENCY_CONFLICT`.
8. **Không log body request, input hay output AI, key Stripe/OpenAI.** Lỗi 500 chỉ log `op: err`.
9. **Một người trả cho một gói (rail rule):** Stripe chỉ bán gói mới và nâng cấp chính subscription Stripe của nó, tự gia hạn. VietQR bị từ chối khi Stripe còn tự gia hạn. Gia hạn hoặc nâng cấp bằng VietQR thì gói rời Stripe. Mục đích: không bao giờ thu hai lần.
10. Lớp Go như mọi service: `handler → usecase → repository → entity`, mọi thay đổi trạng thái + event trong một transaction (outbox). Sửa schema chỉ qua migration.

## 3. Luồng chính

```
Web ── POST /billing/checkout ─► billing: hoá đơn open, mã PVS…, ảnh VietQR (15 phút)
Ngân hàng ─► SePay/sandbox webhook ─► escrow-service: mã PVS hợp lệ ─► outbox billing.payment.received
escrow-worker relay ─► RabbitMQ ─► billing: khớp mã + số tiền ─► hoá đơn paid, gói active, cấp Credit
                                         └► outbox billing.entitlement.changed ─► asset-service / job-service plan_limits
                                         └► outbox billing.subscription.activated ─► notification-service
Stripe Checkout ─► POST /billing/webhook/stripe (chữ ký Stripe) ─► cùng hàm kích hoạt
Sweep (mỗi BILLING_SWEEP_INTERVAL, mặc định 1m): nhắc gia hạn 3 ngày trước, active → grace → expired (về Free),
   hoàn Credit của generation quá 3 phút, làm mới Credit Free mỗi 30 ngày
AI: POST /billing/ai/generations ─► giữ Credit ─► outbox ai.generate.requested ─► ai-service (OpenAI)
    ─► ai.generate.completed ─► billing commit hoặc release; web poll GET /billing/ai/generations/:id
```

## 4. Sửa gì thì mở file nào

| Muốn sửa | File |
|---|---|
| Giá, giới hạn, Credit mỗi gói, giá mỗi lần AI | SUPER_ADMIN sửa ở Prova Admin → "Cấu hình gói" (`PUT /billing/admin/plans/:code`, `/ai-actions/:code`); giá trị gốc nằm trong migration 0001 |
| Thao tác admin (tặng/gia hạn gói, cộng/trừ Credit, tắt gia hạn, sửa gói), audit | `internal/usecase/admin_usecase.go`, `internal/repository/admin.go`, `internal/handler/admin_handler.go`; spec `docs/superpowers/specs/2026-11-15-billing-admin-design.md` |
| Luật thuần (giá hoá đơn, giới hạn có thưởng KYC/hồ sơ, giá Credit theo độ dài) | `internal/usecase/rules.go` (+ `rules_test.go`) |
| Báo giá AI cho MCP (ADR-060): quote 10 phút → xác nhận web hoặc elicitation (HMAC `MCP_CONFIRM_SECRET`, `goauth.VerifyConfirmation`) → run một lần dưới khoá hàng; MCP được huỷ, không được xác nhận | `internal/usecase/quote_usecase.go` (dùng `generateTx` của `credit_usecase.go`), `internal/repository/quotes.go`, `internal/handler/quote_handler.go`, migration 0009; sweep `ExpireAndPurge` trong `main.go` |
| Biên nhận generation (ADR-060 §9): JWS Ed25519 trên `GET /ai/generations/:id` cho `job_import`/`asset_draft_fill` đã xong và còn output; xoay khoá theo `docs/runbooks/mcp-connect.md` | `internal/usecase/receipt.go`, `packages/go-auth/receipt.go`, env `GEN_RECEIPT_SIGNING_KEY`, `scripts/gen-receipt-key.sh`; action `asset_draft_fill` 50 Credit = migration 0010 |
| Mở hoá đơn, kind/rail được phép, mã PVS, tạo mã mới | `internal/usecase/subscription_usecase.go` |
| Nhận tiền, kích hoạt, gia hạn, nâng cấp, mismatch | `internal/usecase/payment_usecase.go` |
| Stripe (Checkout, subscription update, webhook) | `internal/usecase/stripe_usecase.go`, `internal/provider/stripe.go`, `internal/handler/stripe_webhook.go` |
| Grace, hết hạn, nhắc gia hạn | `internal/usecase/sweep_usecase.go`, `internal/repository/sweep.go` |
| Ví, làm mới Credit Free | `internal/usecase/wallet_usecase.go`, `internal/repository/wallets.go` |
| Giữ/trừ/hoàn Credit, generation | `internal/usecase/credit_usecase.go`, `internal/repository/generations.go` |
| Tài khoản, KYC, hồ sơ hoàn chỉnh (chỗ thưởng) | `internal/usecase/account_usecase.go` |
| Route, mã lỗi HTTP | `internal/handler/*.go` (`failSub`, `failCredit`) |
| Event vào/ra | `internal/queue/consumer.go` (topic vào), `internal/queue/relay.go` (outbox), `main.go` (đăng ký handler) |
| Config, chặn cấu hình nguy hiểm ở production | `internal/config/config.go` |

**Service khác đã sửa vì module này:**
- escrow-service: định tuyến mã `PVS…` sang billing (`usecase/funding_usecase.go`, `ordercode.go`, `events.go`), tài khoản sổ cái `subscription_revenue` (migration 0016).
- asset-service / job-service: `plan_limits`, consumer `billing.entitlement.changed`, kiểm khi `List` / `Publish` / `Reopen`, `GET /me/assets/limit`, `GET /me/jobs/limit`. Xem HANDOVER của từng service.
- user-service: phát `profile.completeness` (D8).
- notification-service: 4 loại thông báo `billing.*` (`usecase/build.go`).
- ai-service: `app/assist` (consumer OpenAI, không có model mặc định).
- api-gateway: `/billing/plans` public, `/billing/webhook/stripe` không token (120/phút/IP), `/billing/ai/generations` 10/phút/tài khoản, phần còn lại 60/phút.
- web: `apps/web/lib/billing.ts`, `app/components/billing/*`, bảng giá `landing/PricingPage.tsx`, mục sidebar `billing`.

## 5. API (tóm tắt; chi tiết ADR-048 §9)

| Route | Ghi chú |
|---|---|
| `GET /billing/plans` | public: `plans`, `ai_actions`, `rails` |
| `GET /billing/me` | gói, subscription, `project_limit`, ví, `intro_available` |
| `POST /billing/checkout` | `Idempotency-Key`; 201 `{invoice, qr}` hoặc `{invoice, checkout_url}` (Stripe) |
| `GET /billing/invoices`, `GET /billing/invoices/:id`, `POST /billing/invoices/:id/refresh` | refresh chỉ khi hoá đơn đã hết hạn (`INVOICE_NOT_EXPIRED`) |
| `POST /billing/subscription/renew` | `{renew}`: VietQR = nhắc gia hạn, Stripe = tự gia hạn |
| `GET /billing/credits/transactions`, `GET /billing/invoices`, `GET /billing/history` | `?page=1&size=20(≤100)&from=YYYY-MM-DD&to=YYYY-MM-DD&order=desc` hoặc `asc`, ngày theo giờ VN (to gồm cả ngày đó); trả `{items, page, size, total}` |
| `GET /billing/ai/quote`, `POST /billing/ai/generations`, `GET /billing/ai/generations/:id` | 402 `INSUFFICIENT_CREDITS`, 409 `COST_CHANGED` kèm `{cost, balance}`; 202 khi đã nhận |
| `GET /billing/admin/mismatches`, `POST /billing/admin/mismatches/:id/resolve` | chỉ ADMIN |
| `GET /billing/admin/accounts/:id`, `POST /billing/admin/accounts/:id/{grant,credits,renew-off}` | ADMIN, `reason` bắt buộc; không làm cho chính mình (400 `CANNOT_ACT_ON_SELF`); 409 `STRIPE_MANAGED`, `PLAN_CONFLICT`, `INSUFFICIENT_CREDITS`, `NO_LIVE_PLAN`; trả trạng thái như `/billing/me` |
| `GET /billing/admin/plans`, `PUT /billing/admin/plans/:code`, `PUT /billing/admin/ai-actions/:code` | GET: ADMIN; PUT: SUPER_ADMIN. Đổi `project_limit` phát lại `entitlement.changed` cho mọi tài khoản của gói (`republished`) |
| `POST /billing/webhook/stripe` | chữ ký Stripe, API version phải khớp stripe-go (`2026-10-28.endive`) |

Event ra: `billing.entitlement.changed` (có `version`, bên nhận bỏ bản cũ), `billing.subscription.activated|expired`, `billing.renewal_due`, `billing.payment_mismatch`, `ai.generate.requested`. Event vào: `billing.payment.received`, `ai.generate.completed`, `auth.account.registered`, `profile.kyc_reviewed`, `profile.completeness`. Không event nào phát mandatory (§6, bẫy 5).

## 6. Kiểm tra sau khi sửa

```bash
# unit + integration trên Postgres dùng một lần (tmpfs, tự xoá); KHÔNG trỏ TEST_DATABASE_URL vào DB stack dev
scripts/go-test.sh billing-service ./... -cover
# E2E: services/asset-service/test/e2e/README.md → python e2e_billing.py (39/39)
```

## 7. Bẫy đã gặp

1. **Deadlock khi Stripe webhook và sweep cùng chạm một subscription:** các dòng bị khoá ngoại tham chiếu (account, subscription, invoice) khoá bằng `FOR NO KEY UPDATE`, không `FOR UPDATE` (commit a9970ac0). Đường nhận tiền khoá hoá đơn → tài khoản → subscription; thêm đường mới thì giữ cùng thứ tự.
2. **Stripe API `endive` đòi `billing_cycle_anchor[type]=now`** khi nâng cấp; thiếu là 400 (30131a03). Event destination trên Stripe phải đặt cùng API version với stripe-go, nếu không `ConstructEvent` từ chối mọi webhook.
3. **Stripe quay về `/workspace/billing` là 404:** SPA chỉ có `/?v=dashboard&tab=billing`. Mặc định đã sửa; staging phải đặt `STRIPE_SUCCESS_URL` / `STRIPE_CANCEL_URL` cùng dạng.
4. **`docker compose up billing-service` kéo theo service `migrate`** của checkout đang đứng, có thể áp migration của nhánh khác lên DB dev. Dùng `--no-deps` và chạy migration billing riêng.
5. **Event billing không mandatory:** consumer ở asset/job/notification ra sau; một event mandatory không có queue sẽ chặn cả outbox. Hệ quả: event phát trước khi queue tồn tại bị mất, asset/job khi không có dòng `plan_limits` coi như Free 3.
6. **Tài khoản cũ không có `auth.account.registered`:** mọi lối vào đều `ensureAccount` (tạo tài khoản + ví Free nếu thiếu).
7. **Ràng buộc `current_period_end > current_period_start`:** test lùi thời gian phải lùi cả hai mốc.
8. **Gateway chuyển nguyên đường dẫn `/api/v1/...`** sang service (`base + OriginalURL`), nên mọi route của billing đăng ký dưới `/api/v1` như các service khác. Bản đầu thiếu tiền tố: E2E gọi thẳng service nên không lộ, chỉ lộ khi đi qua gateway (sửa 15/11).
9. ai-service: không có `OPENAI_MODEL` mặc định; thiếu key hoặc model thì consumer không chạy và billing hoàn Credit sau 3 phút. `OPENAI_TIMEOUT` 40 s để 4 lần thử vẫn nằm trong cửa sổ 3 phút.
10. **Gói `manual` (admin tặng)** không có hoá đơn, `renew=false`, không bị nhắc gia hạn (sweep chỉ nhắc `vietqr`), vẫn đi qua ân hạn → Free. Admin không gia hạn được gói Stripe (`STRIPE_MANAGED`): Stripe tự tính kỳ.
11. **Đổi giá chỉ áp dụng hoá đơn mới:** hoá đơn đang mở giữ số tiền đã chốt; Stripe tự tạo Price mới theo lookup key giá. Báo trước cho người dùng là việc của admin.

## 8. Việc còn mở

- **Tiền thật:** cần ADR mới (giấy phép trung gian thanh toán, hoá đơn điện tử R2). Hoá đơn hiện là hoá đơn nội bộ.
- **`overflow_grace_days`** còn trong `billing.plans` và payload `billing.entitlement.changed` từ thời D18; bên nhận bỏ qua. Xoá bằng migration khi tiện.
- **Backfill `profile.completeness`** cho tài khoản đã có hồ sơ đầy đủ trước khi user-service phát event (chưa làm).
- **Staging Stripe:** đặt API version `2026-10-28.endive` cho event destination, `STRIPE_SUCCESS_URL` / `STRIPE_CANCEL_URL`.
- **openapi.yaml riêng cho billing-service** chưa có; nguồn chuẩn là ADR-048 §9 + bảng §5 ở trên.
- **Image ai-service** cần build lại với `openai==3.41.0` (cần `ai-artifacts`); đã test consumer chạy riêng.
- Gateway route billing mới có unit test; E2E gọi thẳng service bằng header nội bộ đã ký.
