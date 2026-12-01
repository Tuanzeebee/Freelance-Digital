# Module 05 — Escrow & Transactions: Handover

> **Trạng thái:** HOÀN TẤT — CP0 → CP7 đã duyệt (2026-09-28 → 2026-09-29).
> **Đọc file này trước** khi sửa bất cứ gì liên quan tới mua bán, thanh toán, hoàn tiền, trả tiền seller hay proof, dù người sửa là người hay AI.
> Tài liệu liên quan:
> - Spec: [05_ESCROW_TRANSACTIONS.md](../asset-service/05_ESCROW_TRANSACTIONS.md). Phần nào xung đột thì ADR thắng.
> - Quyết định: [ADR-004](../../docs/decisions/004-escrow-dual-rail.md), [ADR-011](../../docs/decisions/011-payment-vietqr-primary-crypto-demo.md) (VietQR là kênh tiền thật, ví chỉ demo), [ADR-037](../../docs/decisions/037-sepay-bank-transfer-provider.md) (provider SePay, Proposed: chỉ Test mode, không cho phép tiền thật).
> - Vận hành: [RUNBOOK.md](RUNBOOK.md).
> - API: [api/openapi.yaml](api/openapi.yaml).
> - E2E: [asset-service/test/e2e](../asset-service/test/e2e/README.md) (`e2e_escrow.py`).

---

## 1. Module này làm gì (30 giây)

Buyer mua một asset và **chọn đúng một trong hai cách trả** (mỗi đơn chỉ một rail, không đổi giữa chừng):
- **Chuyển khoản QR (`FIAT_QR`), kênh tiền thật duy nhất (ADR-011):** không cần ví. Ảnh VietQR có sẵn số tiền và mã đơn; ngân hàng/provider gọi webhook có chữ ký. Có hai provider: `sandbox` (chỉ development/test, giả lập) và `sepay` (ADR-037, bật khi đặt `SEPAY_WEBHOOK_SECRET`; **chỉ Test mode**, chưa được nhận tiền thật). Cả hai dịch webhook thành `entity.IncomingPayment` rồi đi qua cùng `Fund()`.
- **Ví testnet qua contract (ADR-054):** chỉ tài khoản `SANDBOX`, xem mục riêng ở §3.
- **Ví Web3 (`ONCHAIN_WALLET`), chỉ demo (ADR-011):** AVAX testnet trên Fuji, gửi từ ví của chính buyer tới địa chỉ treasury, kèm mã tham chiếu 32 byte trong `data`. blockchain-service verify receipt. Vẫn giữ và vẫn làm tiếp cho demo, nhưng tắt ở môi trường có người dùng thật.

Sau khi tiền vào, cả hai rail đi chung một state machine:
- Đơn chuyển sang `CLAIM_WINDOW`, buyer tải được file ngay.
- Buyer xác nhận, hoặc hết window (tuỳ mức kiểm định) → `COMPLETED`: lên lịch payout cho seller và giữ lại holdback.
- Nếu khiếu nại trong window → admin phân xử → hoàn tiền về đúng nguồn, hoặc trả seller.

Mọi thay đổi trạng thái được hash-chain và anchor Merkle root lên chain; ai cũng tự verify được bằng script độc lập.

**Nguyên tắc không được phá (grep để kiểm):**
1. **Không service nào giữ private key treasury.** Tiền ra luôn do admin chuyển tay rồi ghi mã giao dịch (`mark-executed`). Key duy nhất trong hệ thống là anchor key, và key này chỉ dùng để trả gas.
2. Chỉ **webhook có chữ ký** hoặc **receipt đã verify** mới fund được đơn. Tx hash buyer gửi lên chỉ là gợi ý (`TestChainSubmission_TxHash_NeverMarksPaidAndBindsOneOrder`).
3. Giá, seller và địa chỉ nhận **luôn lấy từ snapshot phía server** (offer projection), không bao giờ lấy từ client.
4. Tiền là `NUMERIC(78,0)` cộng `currency`, trong Go dùng `*big.Int`. Không dùng float.
5. `order_events` và `ledger_entries` là append-only. Ledger cân theo `(txn_group, currency)` nhờ trigger deferred. Refund không vượt payment (trigger).
6. Identity chỉ lấy từ header `X-User-*` do gateway ký HMAC. Step-up 2FA lấy từ `X-User-AMR` (ký riêng).
7. Lỗi anchor không bao giờ chặn luồng tiền.
8. **Rail ví chỉ chạy trên Fuji 43113** (`config.Load` từ chối chain khác khi `APP_ENV=production`). Môi trường có người dùng thật để trống `PAYMENT_TREASURY_ADDRESS`. Muốn đưa ví lên mainnet hay nhận tiền thật thì phải có ADR mới thay ADR-011; chỉ đổi config là không đủ.

---

## 2. Luồng chính

```
asset.listed/price_changed/delisted ──▶ offers (projection, bỏ qua event cũ hơn)
POST /orders {asset_id, payment_method}
  ├─ vietqr ──▶ QR img.vietqr.io + order_code (checksum) ──▶ webhook có chữ ký ─┐
  └─ ví ──▶ {to=treasury, value, data=ref32} ──▶ chain-submission (202) ──▶      │
           blockchain-service verify (confirmations) ──▶ payment.chain_confirmed ┤
                                                                                  ▼
             Fund(): match (matched / amount_mismatch / wrong_sender / late / duplicate / unmatched)
             ──▶ CLAIM_WINDOW + ledger + payment.completed (asset-service cấp quyền tải)
CLAIM_WINDOW ─confirm | auto-complete─▶ COMPLETED + payout main + holdback + escrow.completed (review mở)
             ─dispute─▶ DISPUTED ─admin resolve─▶ COMPLETED | REFUND_PENDING ─mark-executed─▶ REFUNDED
                                                                   (escrow.refunded → thu hồi quyền tải)
holdback-release (5') ──▶ payout holdback     clawback: holdback trước, reserve sau
escrow-worker mỗi ANCHOR_INTERVAL ──▶ Merkle root ──▶ anchor.requested ──▶ blockchain-service
  gửi self-transfer data=root ──▶ anchor.confirmed ──▶ GET /orders/:id/proof (public) ──▶ verify_proof.py
```

---

## 3. Sửa gì thì mở file nào

### Backend `services/escrow-service` (Go, 2 binary chung một image)
| Việc | File |
|---|---|
| State machine (bảng cạnh) | `internal/usecase/state.go` |
| Tạo đơn, QR/ví, lấy lại thông tin trả, huỷ, hết hạn, `/me/orders` | `internal/usecase/order_usecase.go`, `ordercode.go` |
| Nhận tiền và match (cả 2 rail), tiền muộn | `internal/usecase/funding_usecase.go` |
| Chia tiền (phí/holdback/reserve) | `internal/usecase/money.go` |
| Confirm, auto-complete, dispute, resolve | `internal/usecase/settle_usecase.go` |
| Tài khoản nhận tiền, payout/refund thủ công, holdback, clawback | `internal/usecase/payout_usecase.go` |
| Hash chain, Merkle, anchoring, proof | `hashchain.go`, `merkle.go`, `anchor_usecase.go` |
| Timeline, escrow-summary | `internal/usecase/read_usecase.go` |
| Offer projection | `internal/usecase/offer_usecase.go` |
| SQL (pgx viết tay, parameterized) | `internal/repository/*.go` |
| HTTP + mapping lỗi | `internal/handler/handler.go`, `payout_handler.go` |
| Provider sandbox (chữ ký webhook, URL QR) | `internal/provider/sandbox.go` |
| Provider SePay (HMAC `{timestamp}.{body}`, cửa sổ ±300 s, bỏ tiền ra/STK khác, parse payload) | `internal/provider/sepay.go` (provider không chạm DB; `switch` theo tên provider ở `handler.webhook`) |
| Provider giải ngân/hoàn tiền (ADR-038): interface `EscrowProvider` (`Execute`/`Lookup`, idempotent theo `command_id`), sandbox có fault injection, stub licensed; `ESCROW_PROVIDER` (`manual` mặc định, `sandbox` chỉ development/test, không thì từ chối khởi động) | `internal/provider/escrow.go`, `internal/repository/sandbox.go` (bảng `sandbox_operations`, `sandbox_faults`, migration 0013), `internal/config/config.go`, `POST /dev/faults` ở `handler.setFault` → `usecase/dev_usecase.go`. Lệnh dùng lại `command_id` bị chặn theo dấu vân tay (`Command.Fingerprint`) |
| Executor payout (ADR-038 P4): tạo lệnh, lease, gửi, reconcile; `NEEDS_ADMIN` + resolve (lý do, mã tham chiếu, khác người tạo, note vào hash chain); `PROVIDER_MANAGED`; đồng hồ demo `/dev/clock` | `usecase/executor_usecase.go` (cả `ResolveCommand`), `repository/provider_commands.go`, `usecase/clock.go` (`Clock`, `DevClock`), `usecase/state.go` `appendNote`, `usecase/resolution_usecase.go` (resolve hai admin: đề xuất → Lookup → duyệt), migration 0014–0015. **Chỉ payout VND**; refund vẫn admin `mark-executed` tới khi chốt Checkpoint 2B. Executor dùng giờ thật, không dùng đồng hồ demo |
| Niêm phong STK (AES-256-GCM) | `internal/crypto/seal.go` |
| Metrics | `internal/metrics`, `internal/handler/metrics.go`; gauge DB nằm trong `cmd/escrow-worker/main.go` |
| Worker jobs | `cmd/escrow-worker/main.go` |
| Schema | `migrations/0001…0005` (0005 = view `research_dataset`) |
| Script verify độc lập | `scripts/verify_proof.py` (chỉ dùng stdlib) |

### Service khác đã sửa vì module này
- **blockchain-service:**
  - `internal/payment` (verifier rail ví);
  - `internal/anchor` (gửi anchor);
  - `internal/rpcretry` (quy tắc retry 3 lần);
  - queue route theo routing key;
  - RPC client timeout 15 s (`main.go`).
- **api-gateway** `internal/proxy/proxy.go`: route escrow; webhook và `GET /orders/:id/proof` là public.
- **packages/go-auth:** `X-User-AMR` và chữ ký riêng (step-up).
- **asset-service** (module đã đóng, chỉ sửa đúng phạm vi):
  - consumer `payment.completed` (có từ trước);
  - `escrow.refunded` → `entitlements.revoked_at` (migration 0006).
- **user-service:** consume `escrow.completed` → mở quyền review (contract đã có sẵn).

### Nhánh mã `PVS…` sang billing-service (ADR-048, 14/11/2026)
- Chuyển khoản có mã `PVS` + thân mã + ký tự kiểm (cùng dạng mã đơn, `usecase/ordercode.go` `BillingCodePrefix`) **không phải đơn escrow**: `FundingUsecase` đánh dấu `MatchBilling`, ghi sổ `bank_clearing` → `subscription_revenue` (migration 0016) và phát `billing.payment.received` qua outbox (`usecase/events.go`, payload chỉ provider, txn_id, mã, số tiền, thời điểm; không số tài khoản người trả).
- Escrow **không** biết hoá đơn, gói hay số tiền đúng: billing-service tự khớp và tự xử lý sai lệch (`payment_mismatch`). Mã đơn escrow và mã PVS không bao giờ trùng nhau nhờ tiền tố.
- Nội dung có cả mã đơn `FDA…` và mã `PVS…` thì đơn escrow thắng; mã PVS sai ký tự kiểm là `unmatched` như mọi mã lạ.
- Test: `TestFund_PVSContent_StoredAsBillingAndOneEvent`, `TestFund_PVSRedelivered_DuplicateNoSecondEvent`, `TestFund_FDAAndPVSBoth_OrderWins`, `TestFund_InvalidPVSChecksum_Unmatched`, `TestFindCodes_PVS_FoundFDAIgnored`, E2E `e2e_billing.py` 3d–3l. Xem `services/billing-service/HANDOVER.md`.

### Giấy phép theo gói (ADR-050, 16/11/2026)
- Offer chiếu thêm `licenses` (JSONB, migration 0017) từ `asset.listed`/`asset.price_changed`. Offer rỗng `licenses` = tài sản trước ADR-050: một giấy phép theo giá offer (`pickLicense` trả sớm).
- `POST /orders` nhận `license`, `project_name`, `accept_terms`. Có `license` thì bắt buộc `accept_terms` (ghi `terms_version` = `LicenseTermsVersion`, `terms_accepted_at`); Commercial bắt buộc tên dự án, Personal không được có; ≤ 120 ký tự, không ký tự điều khiển. Không gửi `license` = gói rẻ nhất (client cũ). Giá đơn là giá của gói đó (`priceOn`).
- Một đơn mở/đã trả **theo gói** (`existing`); Commercial mua lại được (mỗi giấy phép một sản phẩm).
- Suất Extended: `checkLicenseFree` khoá dòng offer trong transaction tạo đơn rồi đếm đơn đang giữ suất; khi nhận tiền `licenseStillGrantable` kiểm lại (khoá order trước, offer sau) — hết suất ⇒ `MatchLicenseUnavailable` và hoàn tiền lý do `license_unavailable`. Bán độc quyền ⇒ `cancelOthers` huỷ các đơn đang chờ của tài sản bằng `SKIP LOCKED` (không deadlock; khoản tiền của đơn bị bỏ qua lúc đó đi đường hoàn tiền trên).
- `payment.completed` mang `license_tier`, `license_slots`, `project_name`, `terms_version`, `terms_accepted_at` cho asset-service cấp mã giấy phép. Lỗi `LICENSE_SOLD_OUT` 409.
- `GET /offers/:id/licenses` công khai (rate limit, route ở gateway): `listed`, `exclusive_sold`, mỗi gói `slots`/`remaining`/`available`.
- Code: `usecase/licenses.go`, `order_usecase.go`, `funding_usecase.go`, `offer_usecase.go`, `repository/store.go` (`LicenseState`, `LockAwaitingForAsset`), `entity/order.go`. Test: `license_integration_test.go`; E2E `asset-service/test/e2e/e2e_licenses.py`.
- **Chưa đổi luồng tiền và thuế** (ADR-050 D7): escrow, phí, holdback giữ nguyên; rà soát pháp lý riêng trước khi thương mại hoá.

### Khiếu nại sau hoàn tất (ADR-053, 18/11/2026)
- `POST /orders/:id/claims {category, reason, requested_amount}` (buyer, 201): đơn `COMPLETED`, `FIAT_QR`, trong `POST_RELEASE_CLAIM_DAYS` (14) từ `completed_at`, một lần mỗi đơn. 409 `CLAIM_WINDOW_OVER` / `NO_HOLDBACK` / `ALREADY_CLAIMED` / `INVALID_STATE`; `requested_amount` > holdback còn lại → 400. `/dispute` trên đơn COMPLETED còn hạn → 409 `USE_POST_RELEASE_CLAIM`.
- **Chỉ lấy từ holdback**, không bao giờ từ reserve: `settleClaim` kẹp `min(amount, holdback còn lại)` rồi gọi `clawback(..., "post_release_claim")`. Đơn giữ `COMPLETED`, không qua `transition()`, mỗi bước `appendNote`. Claim không còn `OPEN` = event lặp, bỏ qua.
- Claim `OPEN` ghim holdback: `HoldbackPinned` đếm cả claim mở, `DueHoldbacks` bỏ qua đơn có claim mở.
- `GET /orders/:id` có `post_release_claim_days` (mọi đơn) và `post_release {available, deadline, claim_days, max_amount, claim}` (đơn COMPLETED của buyer).
- `ApplyDisputeResolved` / `ApplyDisputeWithdrawn` rẽ nhánh theo `kind = post_release` của `caseMessage` (`amount` là số staff quyết).
- Code: migration 0018 (`escrow.post_release_claims`, view `admin_read.post_release_claims` không có lý do), `usecase/claim_usecase.go`, `settle_usecase.go`, `repository/claims.go`, `order_usecase.go` (`postRelease`), `handler.go` (`claimOrder`). Test: `claim_integration_test.go`, `repository/claims_integration_test.go`, `read_integration_test.go`; E2E `e2e_dispute.py` mục ADR-053.

### Ví testnet qua `ProvaEscrow` (ADR-054, 18/11/2026)
- Bật bằng `CRYPTO_SANDBOX_ENABLED`, chỉ cho tài khoản role `SANDBOX`. Projection: `escrow.sandbox_accounts` (`account.sandbox_changed`).
- Đơn: `payment_method=evm_escrow`, rail vẫn `ONCHAIN_WALLET`, đánh dấu bằng `escrow.contract_orders`. Code: `usecase/onchain_escrow.go`, `repository/onchain.go`, nhánh trong `order_usecase.go`.
- Luồng: `escrow.quote_requested` → blockchain-service ký → `escrow.quote_signed` → web gọi `deposit` → sweep 15 giây gửi `payment.escrow_lookup` → `payment.escrow_funded` (đọc `deals(orderRef)` ở block đủ xác nhận) → `FundingUsecase`.
- Giải ngân/hoàn tiền: job `chain-settle` tạo `escrow.chain_dispatches` và `chain.command`; kết quả về `chain.command_result`. `commandId` chống chạy hai lần trên contract.
- Nạp token: `usecase/topup_usecase.go`, `repository/topups.go`, `handler/topup_handler.go`. Token một lần, DB chỉ giữ SHA-256. Faucet ở blockchain-service (`internal/relay`).
- **Asset của seller sandbox không nhận VietQR hay rail treasury** (`OrderUsecase.DemoListing`), kể cả khi công tắc tắt.
- E2E: `services/asset-service/test/e2e/e2e_wallet_escrow.py`, `e2e_wallet_topup.py`. Vận hành và demo: `docs/runbooks/wallet-sandbox-demo.md`.

### Frontend `apps/web`
- `lib/orders.ts`: hook và helper.
- `marketplace/CheckoutPanel.tsx`: chọn rail, QR, ví, sau khi trả; chứa luôn `DownloadButton`. Có `license` (ADR-050) thì hỏi tên dự án (cảnh báo hiện công khai) + đồng ý điều khoản trước khi bật rail, và "Mua thêm một giấy phép" sau khi đã trả.
- `marketplace/MyOrdersView.tsx`: tab "Đơn hàng của tôi".
- Chưa có UI cho: tài khoản nhận tiền, hàng đợi admin, timeline, summary (mới có API).

### Hạ tầng
- `docker-compose.yml`: escrow-service :8086, escrow-worker; `ANCHOR_PRIVATE_KEY` của blockchain-service để trống, tức anchoring tắt.
- k8s: `infrastructure/k8s/{deployments,services,configmaps}/escrow-*`; secret mẫu `escrow-secrets` và `blockchain-secrets`.
- Prometheus: job `escrow-service` và `escrow-worker`. Grafana: dashboard `escrow.json`.

---

## 4. API & sự kiện (tóm tắt; nguồn chuẩn là openapi.yaml)

**API:**
- Public: `POST /payments/webhook/:provider` (xác thực bằng chữ ký; `sepay` 404 khi `SEPAY_WEBHOOK_SECRET` rỗng; `sandbox` chỉ bật khi `APP_ENV` được đặt tường minh là `development` hoặc `test` (để trống = tắt), còn lại 404, ADR-037 D8), `GET /orders/:id/proof` (chỉ trả hash).
- Buyer/seller: `POST /orders`, `GET /orders/payment-methods` (rail đang bật; ví chỉ có khi đặt treasury, ADR-011), `GET /orders/:id`, `GET /orders/:id/timeline`, `POST /orders/:id/{cancel,chain-submission,confirm,dispute,claims}` (`claims`: ADR-053), `GET /me/orders?role=&asset_id=&status=`, `GET /me/escrow-summary`, `GET|POST|DELETE /me/payout-accounts` (POST cần step-up).
- Admin: `GET /admin/payments/unmatched`, `POST /admin/orders/:id/{resolve,clawback}`, `GET /admin/{payouts,refunds}[?status=]`, `GET /admin/{payouts,refunds}/:id/instructions` (có audit), `POST /admin/{payouts,refunds}/:id/mark-executed`.
- Dev (chỉ `APP_ENV` = `development`/`test`, cùng allow-list với webhook sandbox; tắt ở staging và production): `POST /dev/simulate-payment`.

**Publish** (`fdasmart.events`, qua outbox):
- `escrow.created`, `escrow.funded`, `escrow.cancelled`, `escrow.expired`, `escrow.completed`, `escrow.disputed`, `escrow.refunded{revokes_purchase}`, `escrow.payout_paid`;
- `payment.completed` (contract Ke_hoach §10.3, asset-service consume);
- `payment.chain_submitted`, `anchor.requested`;
- `escrow.claim_opened` (ADR-053: `requested_amount`, `max_amount` = holdback còn lại, `category`, `reason`);
- `dev.clock_advanced {event_id, offset_seconds}` (chỉ development/test, cùng commit với `POST /dev/clock`; offset là tổng, dispute-service giữ giá trị lớn nhất, verified escrow P5).

**Consume:**
- `asset.listed`, `asset.price_changed`, `asset.delisted` (queue `escrow-service.catalog`);
- `payment.chain_confirmed`, `payment.chain_rejected`, `anchor.confirmed`, `anchor.failed` (queue `escrow-service.payments`);
- `dispute.resolved`, `dispute.withdrawn` từ dispute-service (queue `escrow-service.disputes`, ADR-006 Q3/Q6). `escrow.disputed` mang thêm `reason`, `category` để dispute-service mở case.
- `violation.enforced`, `seller.risk_tier_raised` (cùng queue, ADR-006 Phase 6, `internal/usecase/violation_usecase.go`): asset bị gỡ vì vi phạm → đơn CLAIM_WINDOW thành DISPUTED + `escrow.disputed` kèm `parent_case_id` (dispute-service quyết R7 favor_buyer, tiền đi đường `dispute.resolved`); đơn COMPLETED còn holdback HELD → **ghim** (`clawback_pending`, `ReleaseDueHoldbacks` bỏ qua); `violation.closed` (hết appeal window) mới clawback (`clawback()` dùng chung với seam admin). `escrow.violation_actions` chặn làm hai lần. Seller có tier > 0 (`escrow.seller_risk`, migration 0007) → đơn mới giữ holdback `RISK_HOLDBACK_BPS` (3000).

**Dataset nghiên cứu:** view `escrow.research_dataset`. Mỗi đơn đã trả tiền là một dòng, gồm: `order_ref` (hash), rail, mức kiểm định, số ngày window, bucket số tiền, tháng, trạng thái cuối, có dispute không, kết quả dispute, số giờ tới dispute, số giờ tới lúc hoàn tất, ai hoàn tất (buyer hay hết window), tiền muộn, số lỗi thanh toán, clawback. **Không có id nào.**

---

- **Ví testnet (ADR-054):** `POST /wallet/topups`, `GET /wallet/topups/:id`, `GET /me/wallet/activity` (cần role `SANDBOX`); `POST /sandbox/topups/:id/preview|confirm` công khai, token trong body, mọi lỗi là `400 TOPUP_INVALID`, 10 lần/phút/IP. `GET /orders/payment-methods?asset_id=` trả đúng rail dùng được cho asset đó.

## 5. Kiểm tra sau khi sửa

```bash
# Unit + integration (Windows: AppControl chặn *.test.exe → chạy trong container; DB test là postgres dùng một lần)
docker network create escrow-it; docker run -d --name escrow-it-pg --network escrow-it -e POSTGRES_PASSWORD=pg -e POSTGRES_DB=t postgres:16-alpine
MSYS_NO_PATHCONV=1 docker run --rm --network escrow-it -v "$(pwd -W)/services/escrow-service/migrations:/m" migrate/migrate:v4.17.1 \
  -path /m -database "postgres://postgres:pg@escrow-it-pg:5432/t?sslmode=disable&x-migrations-table=escrow_service_schema_migrations" up
MSYS_NO_PATHCONV=1 docker run --rm --network escrow-it -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/escrow-service \
  -e GOTOOLCHAIN=local -e TEST_DATABASE_URL="postgres://postgres:pg@escrow-it-pg:5432/t?sslmode=disable" golang:1.26-alpine go test -p 1 -cover ./...
# E2E (stack cô lập p3e2e, port lệch) — xem asset-service/test/e2e/README.md, chạy python e2e_escrow.py
```

Số liệu lần cuối (2026-09-29, Go 1.26.8):
- Coverage: usecase 85.9%, metrics 95.3%, crypto 88.9%, provider 100%.
- E2E `e2e_escrow.py`: **80/80**.
- `govulncheck`: 0. `gosec`: không có HIGH/MEDIUM.

---

## 6. Bẫy đã gặp (đừng giẫm lại)

- **Trong transaction chỉ đọc qua `tx`, không qua `store`:** `store.X` xin kết nối thứ hai từ pool; khi mọi kết nối đều đang giữ transaction thì treo vĩnh viễn (01/12/2026). Cần đọc thì thêm method trên `Tx`. Test mẫu: pool 1 kết nối, `one_connection_integration_test.go`.
- **Down migration `0014`/`0015` cố ý từ chối khi đã có dữ liệu** (`provider_commands` / `provider_resolutions` có dòng): rollback sẽ mất "đã trả cho ai" và "ai đề xuất, ai duyệt". golang-migrate để version ở `13 dirty` (hoặc `14 dirty`) sau lần từ chối đó; khôi phục bằng `migrate ... force 14` (hoặc `force 15`), schema vẫn nguyên. Muốn rollback thật thì xuất dữ liệu ra trước, có owner duyệt.

- **Kênh AMQP dùng chung giữa các consumer** gây lỗi 503 "unexpected command received" và message kẹt unacked. escrow và blockchain đã chuyển sang mỗi consumer một channel. asset-service vẫn còn lỗi này; lúc stack khởi động thấy log 503 rồi tự nối lại.
- **Contract `payment.completed`:** sai kiểu (UUID, `payment_rail`, `amount_vnd` là số nguyên / `amount_wei` là chuỗi, `paid_at` RFC3339) thì asset-service **drop im lặng**. Xem `commerce_usecase.go`.
- **RPC không có timeout:** socket keep-alive chết làm consumer treo vô hạn thay vì fail. Đã sửa bằng `http.Client{Timeout: 15s}`. Đừng quay lại dùng `ethclient.Dial` trần.
- **Reset Anvil nhưng giữ DB** làm tx hash lặp lại (cùng key, nonce, data), dẫn tới `TX_ALREADY_USED` / `KeyError: chain_submission`. Test phải dùng data ngẫu nhiên.
- **Docker Desktop mất port publish** sau `network disconnect/connect`. Vì vậy script verify trong E2E chạy bên trong network `p3e2e_default`.
- **E2E đặt `ANCHOR_INTERVAL=1h`:** mỗi tx anchor tạo một block Anvil (automine), sẽ cộng thêm confirmation cho các check thanh toán. Muốn chạy một lượt anchor thì restart `p3e2e-escrow-worker-1` (mọi job chạy một lần lúc khởi động).
- **Sau khi `TRUNCATE assets` trên DB E2E** phải `FLUSHALL` Redis p3e2e; nếu không, rollup của asset-worker fail vì FK.
- **Chạy thử checkout trên trình duyệt:** Next dev phải chạy ở :3000 (SIWE domain); mỗi buyer dùng một account Anvil riêng (ví chỉ link được với một account); đăng ký tài khoản bị rate limit theo IP.
- **Fiber handler:** `Fail()` trả `nil` sau khi đã ghi response. Muốn dừng sớm thì `return Fail(...)`, đừng dùng lại error của nó. `withID(c, fn)` đã xử lý chuyện này.
- **SePay: tiền ra.** Webhook `transferType="out"` (hoặc `accountNumber` khác STK nhận) phải trả 200 `{ignored:true}` và không ghi gì, nhưng chữ ký vẫn kiểm trước (tiền ra mà sai chữ ký là 401). Cấu hình SePay chỉ "Money in". Thử tiền ra (E6) chưa chạy.
- **SePay: thiếu STK người trả.** Webhook SePay không có STK/tên người gửi. `Fund()` vẫn fund đơn (`payer_account_enc` NULL); hoàn tiền về nguồn phải do admin tra người chuyển theo `referenceCode` trên sao kê/SePay (hiện chưa lưu `referenceCode`: S1; kiểm soát refund: S2, Phần 3–4 của plan).
- **SePay: retry.** Tài liệu SePay nói retry 8 lần (1-1-2-3-5-8-13 phút, ~33 phút). Quan sát ở Test mode (02/11/2026, E1): **chỉ 1 lần gửi lại sau ~61 s**, rồi không gửi nữa. Mỗi lần retry được ký lại (timestamp mới, chữ ký mới; body và `id` giữ nguyên). Live chưa kiểm (Q17). Đừng thiết kế playbook dựa vào ~33 phút retry: endpoint lỗi quá ~1 phút thì phải replay tay từ delivery log SePay hoặc đối soát.
- **SePay: `code` và `id`.** `code` đến dưới dạng chuỗi rỗng `""`, không phải `null`; mã đơn `FDA…` do escrow tự tìm trong `content`, không dùng `code`. "Test send" trên dashboard gửi `id = 0` nên bị 400 `BAD_PAYLOAD` (đúng thiết kế). Webhook `id` (số nguyên) ≠ `id` của API v2 (UUID); khớp hai bên bằng `referenceCode` = `reference_number`. Cloudflare của SePay chặn User-Agent mặc định của thư viện (`Error 1010`): client đối soát phải tự đặt User-Agent.
- **SePay: Test vs Live.** Không có cờ Test/Live trong payload hay header; hai chế độ chỉ tách bằng secret riêng. Production để trống `SEPAY_WEBHOOK_SECRET`; secret Live chỉ ở Vault.
- **Python sửa file CRLF** (vd `apps/web/lib/api.ts`, `proxy.go`) phải giữ nguyên `\r\n`.

---

- **Tài khoản sandbox và rail tiền thật:** thêm rail mới thì phải giữ kiểm tra `IsSandbox(seller)` trong `CreateOrder`, nếu không tiền thật có thể vào tài sản demo.
- **Đơn contract không chờ chain-submission:** hash từ web chỉ báo "xem ngay"; đóng trình duyệt sau khi ký thì sweep vẫn ghi nhận đơn. Đừng biến hash thành điều kiện.

## 7. Việc còn mở / nợ kỹ thuật

| Việc | Ghi chú |
|---|---|
| **Làm lại escrow theo pháp lý** (owner quyết 2026-10-16) | M05 hiện là **mô hình C** (Prova nhận tiền tập trung rồi phân phối; rail ví = treasury Prova giữ AVAX). NĐ 52/2024/NĐ-CP xếp thu hộ/chi hộ, ví điện tử, cổng thanh toán vào dịch vụ trung gian thanh toán, cần giấy phép. Ba mô hình A/B/C và các lưu ý ở [ADR-010 §3.7](../../docs/decisions/010-independent-login-privy-wallet.md). Cần tư vấn pháp lý trước khi chạy tiền thật. |
| Bật rail ví với tiền thật | chờ luật cho phép + luật sư xác nhận + ADR mới (ADR-011 D5) |
| Provider thật (SePay/Casso/PayOS…) + reconcile sao kê (spec test 12) | SePay **đã code** (`sepay.go`, ADR-037) nhưng **chưa bật tiền thật**: chỉ Test mode, production để trống secret; tiền thật chờ pháp lý + ADR mới. Chưa tách `PaymentProvider`: `handler.webhook` `switch` theo tên (ADR-037 D7); tách khi có provider thứ ba hoặc khi `switch` khó giữ (ADR-004 P10) |
| **Đối soát tự động** (ADR-037 D13) | Bắt buộc trước tiền thật vì retry SePay yếu. Plan riêng. Khoá ghép: `referenceCode` (webhook) = `reference_number` (API v2) → cần `provider_ref` (S1). Client phải đặt User-Agent riêng |
| **Verified escrow** ([ADR-038](../../docs/decisions/038-verified-escrow-workflow.md), Proposed) | Thiết kế ở `docs/escrow/01_DESIGN.md`; tiến độ ở `docs/escrow/CHECKPOINT_LOG.md` (P3: provider + sandbox + migration 0013). **Số migration:** golang-migrate không áp version nhỏ hơn `0012` đã có, nên `0008–0011` ở các dòng S1–S3 dưới đây đổi thành số lớn nhất + 1 lúc tạo |
| **S1** `provider_ref` + cảnh báo trùng `id` khác payload (D15) + log từ chối tối thiểu (D16) | Phần 3 của plan, migration `0008` (đổi số, xem dòng trên), chưa code. `IncomingPayment.ProviderRef` đã có nhưng chưa được lưu |
| **S2** kiểm soát refund (hai người duyệt ≥ 2.000.000 VND, nhận xử lý, chuyển đúng một lần) | Phần 4, migration `0009`, chưa code. Q14 (payout seller), Q15 (refund AVAX demo) mở |
| **S3** mã hoá có phiên bản cho `description_raw` | Phần 5, migration `0010` rồi `0011`, chưa code. Hiện `description_raw` còn bản rõ. Q16 (`payout_accounts`) mở |
| Thí nghiệm SePay chưa chạy: E2 (replay tay), E4, E6 (tiền ra), E8 (đổi secret) | xem [bằng chứng](../../docs/backlog/2026-11-02-sepay-test-mode-evidence.md); hoàn thành trước khi tin playbook RUNBOOK |
| Không có API xử lý payment `unmatched` | hiện admin hoàn tay qua ngân hàng (RUNBOOK) |
| UI cho tài khoản nhận tiền / hàng đợi admin / timeline / summary | API đã có |
| `asset.frozen` / `asset.slashed` → tự mở dispute (D7) | **bỏ** (ADR-006 Q2): chỉ dispute-service tạo case |
| Dispute chia tỉ lệ (split) | hoãn sau v1 (ADR-006 Q5). M06 đã nối: tiền đi theo `dispute.resolved`; `POST /admin/orders/:id/resolve` giữ làm break-glass |
| Holdback theo `seller_tier` (D5b) | policy hiện chỉ theo `verification_level` |
| Load test webhook (500/phút có trùng lặp, spec Phase 8) | chưa chạy; idempotency đã có test concurrency |
| Alert rules Prometheus | mới có dashboard; PromQL gợi ý ở RUNBOOK §2 |
| Helm chart | repo đang dùng manifest k8s thuần như các module khác |
| Phân trang `/me/orders` | trả 50 đơn mới nhất (`ponytail:` trong code) |
| Xoay vòng `ESCROW_DATA_KEY` | chưa hỗ trợ |
| Anchor lag: anti-join toàn bảng mỗi lần scrape | `ponytail:`; thêm watermark khi `order_events` lên hàng triệu dòng |
| Job flow (spec Phase 4) | bỏ theo quyết định U2 |

---

## 8. Lịch sử phase

| Phase | Nội dung | Kiểm chứng |
|---|---|---|
| 0 | ADR-004 dual-rail, đối chiếu spec 05 với Ke_hoach | CP0 |
| 1 | Skeleton, schema, state machine, big.Int split, order code, hash chain, ledger, outbox, projection | unit + integration, CP1 |
| 2 | Tạo đơn trên 2 rail, webhook sandbox, chain-submission, verifier blockchain-service, hết hạn, tiền muộn | E2E 31/31, CP2 |
| 3 | Confirm, auto-complete, dispute/resolve, `escrow.completed` → review | E2E 45/45, CP3 |
| 4 | Frontend checkout 2 luồng, `/me/orders`, sửa kênh AMQP | Chrome thật, CP4 |
| 5 | Payout/refund thủ công, tài khoản nhận tiền + step-up, holdback, clawback, thu hồi quyền tải | E2E 62/62, CP5 |
| 6 | Anchoring Merkle → tx, `/proof` public, `verify_proof.py`, sửa timeout RPC | E2E 72/72, CP6 |
| 7 | Timeline, escrow-summary, filter status, `research_dataset` (test 26), metrics + dashboard, k8s, gosec/govulncheck, RUNBOOK, HANDOVER | E2E 80/80, CP7 |
| ADR-050 | Đơn theo gói giấy phép, suất Extended, độc quyền huỷ đơn chờ, `GET /offers/:id/licenses`, payload `payment.completed` (16/11/2026) | integration 9/9, `e2e_licenses.py` 29/29, chờ duyệt |
