# Verified Escrow — Checkpoint log

## P0 — Phân tích source — 2026-11-05
**Trạng thái:** Đã duyệt (owner, 05/11/2026: "OK P0", trả lời Q1–Q10; Checkpoint 2B của plan SePay chốt riêng)
**Đã làm:** đọc plan, plan SePay 29/10, ADR-037, HANDOVER escrow/dispute, PROJECT_ROADMAP, code escrow/dispute/asset/contracts; viết [00_GAP_REPORT.md](00_GAP_REPORT.md).
**File thay đổi:** `docs/escrow/00_GAP_REPORT.md`, `docs/escrow/CHECKPOINT_LOG.md` (mới, chưa commit). Không sửa code.
**Test:** không chạy (P0 chỉ đọc).
**Lệch so với plan:** 19 điểm (Gap Report §3.1); đề xuất mở rộng M05/M06 thay vì viết lại; thứ tự phase mới (§5).
**Cần quyết định:** Q1–Q10 (Gap Report §6).
**Rủi ro/ghi chú:** R1 — migration SePay `0008–0011` sẽ bị golang-migrate bỏ qua vì đã có `0012`.

## P1 — Kiểm tra trước khi viết ADR — 2026-11-05

Owner yêu cầu kiểm hai điểm còn mở của P0 trước khi viết ADR-038.

**1. Số lần offer fix tối đa: 1 lần mỗi case (giới hạn do cấu trúc, không có hằng số).**
- `dispute-service/internal/usecase/case_usecase.go` `SellerRespond`: chỉ chạy khi case ở `AWAITING_SELLER`; `offer` chuyển case sang `NEGOTIATING`.
- `internal/usecase/state.go`: `NEGOTIATING` chỉ đi tới `ANALYZING` (buyer từ chối) hoặc `CLOSED` (buyer chấp nhận), không quay lại `AWAITING_SELLER`. Vậy seller chỉ đề nghị sửa được một lần.
- `fix_due_at` phải nằm trong 30 ngày tới (`maxFixDays = 30`). Buyer chấp nhận thì case đóng ngay theo hướng `favor_seller`, **trước khi bản sửa được giao**; hệ thống không kiểm bản sửa có tới hay không. Offer không có upload (khớp Q5).

**2. Staff đã link ví chưa: mới 1/3.**
- DB dev `freelance` (bật tạm `freelance-digital-postgres-1` để đọc, đã tắt lại). Role staff: `ADMIN` 3 tài khoản, `SUPER_ADMIN` 2 (trùng tài khoản), `MODERATOR` 0.
- Chỉ **1/3** tài khoản staff có ví: ví `embedded` (Privy), `is_primary`, đã verify. 2 tài khoản còn lại không có ví.
- Code: gateway đã truyền ví chính của người gọi qua header `X-User-Wallet` (ký HMAC, `packages/go-auth/internal_hmac.go`; claim lấy từ `PrimaryWallet`, `user-service auth_usecase.go:737`). dispute-service đọc được ví người gọi mà không phải gọi service khác.
- Hệ quả: muốn demo four-eyes có ký EIP-712 thì cần **≥ 2 staff có ví**; script demo phải tự tạo.
- dispute-service **chưa có** thư viện secp256k1/keccak. go-ethereum đã có ở user-service (v1.17.0) và blockchain-service (v1.17.6). Thêm vào dispute-service là dependency mới của module này, cần owner duyệt (01_DESIGN O1).

## P1 — Chốt thiết kế — 2026-11-05
**Trạng thái:** Đã duyệt (owner, 05/11/2026: "OK P1", trả lời O1–O6, thêm yêu cầu (a) chờ bản sửa, (b) command_id + lease). 01_DESIGN và ADR-038 sửa thành bản 2 theo các trả lời này; còn mở O4 (chờ 2B), O7 (ví arbiter ở dispute DB), O8 (quá hạn bản sửa → buyer thắng)
**Đã làm:** [01_DESIGN.md](01_DESIGN.md) (bảng đối chiếu tên, state machine giữ nguyên, `EscrowProvider` 2 thao tác + `provider_operations` + executor/reconcile có lease, sandbox + fault, đồng hồ demo, EIP-712 cho quyết định staff, khiếu nại sau hoàn tất 14 ngày ≤ holdback, chốt S3/S9, cảnh báo anchor, giao hàng tối thiểu, migration theo phase, phase P2–P11); [ADR-038](../decisions/038-verified-escrow-workflow.md) (Proposed); backlog `EvidenceAnchor.sol`; ghi chú số migration (R1) trong plan SePay, ADR-037, HANDOVER escrow.
**File thay đổi:** `docs/escrow/01_DESIGN.md`, `docs/decisions/038-verified-escrow-workflow.md`, `docs/backlog/2026-11-05-evidence-anchor-contract.md` (mới); `docs/escrow/CHECKPOINT_LOG.md`, `docs/superpowers/plans/2026-10-29-thanh-toan-vietqr-sepay.md`, `docs/decisions/037-sepay-bank-transfer-provider.md`, `services/escrow-service/HANDOVER.md` (chỉ thêm ghi chú). Không sửa code.
**Test:** không có (phase thiết kế). Bảng `edges` trong `state.go` giữ nguyên, nên `state_test.go` hiện có vẫn là test của bảng chuyển trạng thái.
**Lệch so với plan:** mặc định `ESCROW_PROVIDER=manual` thay vì `sandbox` (01_DESIGN §4.2); endpoint demo dùng tiền tố `/dev/` thay vì `/admin/sandbox/`; không có sổ nợ seller (claim ≤ holdback); S3, S9 định nghĩa lại (§8).
**Cần quyết định:** O1–O6 (01_DESIGN §13). O1 (go-ethereum cho dispute-service) chặn P5; O4 gắn với Checkpoint 2B.
**Rủi ro/ghi chú:** self-review (không subagent) đã sửa một lỗi thiết kế: executor nhả khoá trước khi gọi provider, nên thêm lease 60 s để hai worker không gọi trùng operation. CLAUDE.md chưa thêm dòng ADR-038 (chờ Accepted).

## P2 — Test cho những gì đã có (S4, S6, S10, bất biến, /dev/*) — 2026-11-05
**Trạng thái:** Đã duyệt (owner, 05/11/2026: "OK P2"; thêm test âm cho bộ kiểm hash chain; chốt O7, O8 có điều kiện; sửa (a); từ P3 chạy E2E sau mỗi phase)
**Đã làm:** chỉ thêm test, không sửa code production.
- `TestSettle_DisputeRacesAutoComplete_ExactlyOneWins` (S4): 100 vòng; đồng hồ của buyer ở trước hạn 1 ms, của worker ở sau hạn 1 ms, nên cả hai đều hợp lệ theo đồng hồ của mình. Mỗi vòng kiểm đúng một bên thắng: hoặc `DISPUTED` + 1 `escrow.disputed` + 0 `escrow.completed`, hoặc `COMPLETED` + 1 `escrow.completed` + 0 `escrow.disputed` và dispute nhận `ErrInvalidState`. 1/3 số vòng xuất phát cùng lúc; 2/3 cho một bên đi trước 5 ms. Test bắt buộc cả hai kết quả đều xảy ra.
- `TestFund_SePaySameTransferSevenTimesOutOfOrder_FundsOnce` (S6): một giao dịch SePay gửi 7 lần. 6 bản chạy song song, mỗi bản ký lại với timestamp khác nhau và thứ tự bị xáo. Bản thứ 7 tới sau khi buyer đã confirm. Kết quả: 1 matched, 6 duplicate, 1 payment, 1 event `CLAIM_WINDOW`, 1 `payment.completed`; đơn vẫn `COMPLETED`.
- `TestFund_WrongAmount_AdminRefundsOrderStaysUnpaid` (S10): chuyển thiếu và chuyển dư → `amount_mismatch`; 2 refund nằm trong hàng đợi admin; admin `mark-executed` xong thì đơn vẫn `AWAITING_PAYMENT` và không thu hồi quyền mua; chuyển đúng sau đó thì fund được.
- `TestInvariants_AfterPayoutHoldbackAndDisputeRefund_Hold`: trả payout main, nhả rồi trả holdback, dispute favor_buyer rồi refund. Helper `assertInvariants` kiểm bất biến #1 (payout PAID + refund REFUNDED ≤ tiền nhận) và #2 (ledger cân) trên **toàn DB test**, #4 (hash chain) trên các đơn của test. Helper này chạy ở cuối cả 4 test.
- `TestDevRoutes_ProductionStagingOrUnknownEnv_NotFound` (O5): danh sách route `/dev/*` lấy động từ app ở chế độ dev, nên `/dev/faults` (P3) và `/dev/clock` (P4) tự được kiểm. `APP_ENV` ∈ {production, staging, "", prod, dev, Development, test2} → 404 hết.
**File thay đổi:** `services/escrow-service/internal/usecase/scenario_integration_test.go`, `services/escrow-service/internal/handler/devroutes_test.go` (mới); `graphify-out/` (graphify update).
**Test:**
- `go test -p 1 -count=1 -cover ./...` (golang:1.26-alpine, Postgres 16 dùng một lần, migrate tới 0012) → toàn bộ ok; usecase 85.6%, provider 100%.
- `go test -race -p 1 -count=1 -cover ./...` (golang:1.26, go1.26.10) → toàn bộ ok, không có DATA RACE; `go vet ./...` sạch; `gofmt -l` sạch.
- S4 riêng dưới `-race`, chạy 3 lần: dispute/auto-complete thắng 64/36, 67/33, 66/34.
- E2E không chạy lại vì không đổi code production.
**Lệch so với plan:** bất biến #4 chỉ kiểm được trên đơn của chính test, vì DB test dùng chung có các chain cố ý làm hỏng (`store_integration_test.go:175` hash giả; `TestAnchor_EventEditedInDB_ProofFails`). Ở test S4, đơn thua vòng race nhận `ErrInvalidState`; mã 409 `USE_POST_RELEASE_CLAIM` thuộc P7.
**Cần quyết định:** không.
**Rủi ro/ghi chú:**
- Lần chạy đầu đỏ ở bất biến #4. Lỗi nằm ở phạm vi kiểm của test, không phải ở code (xem dòng "Lệch").
- Lần chạy `-race` đầu, dispute thắng 100/0, tức nhánh "auto-complete thắng" không được kiểm lần nào. Đã sửa bằng các vòng cho một bên đi trước và bắt buộc cả hai kết quả xảy ra.
- Worker trong S4 dọn mọi đơn đến hạn của DB dùng chung (đúng hành vi thật), nên có thể đổi trạng thái fixture của test khác chạy trước. Thứ tự hiện tại không làm test nào đỏ.

**Bổ sung sau "OK P2" (05/11/2026):**
- `TestInvariants_TamperedChainOfOwnOrder_Reported`: tạo đơn, bộ kiểm bất biến xanh; tắt trigger append-only, sửa `actor` của event seq 2, bật lại trigger; bộ kiểm phải trả lỗi "invariant 4" kèm id đơn đó. `assertInvariants` tách thành `checkInvariants` (trả `error`) + wrapper `Fatal`, để test âm gọi được. Chạy với các test S6/S10/bất biến khác trên Postgres 16 dùng một lần: ok.
- Thiết kế bản 3 (01_DESIGN §1 vòng 3, §6.2, §6.3, §7, §11–§14; ADR-038 D7, D9, D11):
  - O7: domain EIP-712 riêng `Prova arbiter-registration` có nonce; duyệt khác người; `valid_from`/`revoked_at`, cấm DELETE bằng trigger; `VerifyStoredDecision` verify theo ví hiệu lực lúc `decided_at`; role staff kiểm trước chữ ký.
  - O8 + (a'): đã kiểm code: bản sửa là **asset con** (`parent_asset_id`), không phải version của cùng asset; `CheckIntegrity` nhận `asset_id` nên không cần trường `version`. Trạng thái mới `AWAITING_FIX` → `FIX_SUBMITTED` → `FIX_REVIEW` (72h); R8 theo `submitted_at` của asset con; R9 khi buyer hết hạn kiểm; buyer từ chối → `four_eyes` luôn bật; nhắc 24h qua notification-service (hiện chỉ nhận event job, phải bind thêm).
  - Hệ quả: lõi xem chỉ đọc chuyển từ P11 lên P6 (O10); P6 thành 4–5 ngày.
- Câu hỏi mới: O9 (`FIX_PROCESSING_GRACE` 24h, `FIX_EVENT_LAG` 10 phút), O10 (lõi xem lên P6). Không chặn P3.

## P3 — EscrowProvider, sandbox + fault injection, licensed stub, ESCROW_PROVIDER — 2026-11-05
**Trạng thái:** Đã duyệt (owner, 05/11/2026: "OK P3"; thêm vân tay sandbox, mode phản hồi mất, `make e2e-reset`; chốt O9, O10 và yêu cầu P4)
**Đã làm:**
- Migration escrow `0013_provider_commands` (đúng §4.3 và §4.6): `provider_commands` (partial unique index: tối đa 1 command chưa `FAILED` mỗi payout/refund; CHECK `IN_FLIGHT` ⇔ có `lease_until`), `sandbox_operations` (PK `command_id`, `provider_ref` UNIQUE, chỉ VND), `sandbox_faults`. `provider_commands` mới có bảng; executor dùng nó ở P4.
- `internal/provider/escrow.go`: `EscrowProvider{Execute, Lookup}`, `Command{ID = command_id, Kind, OrderID, Amount, Currency}`, `ErrProviderNotConfigured` / `ErrRetryable` / `ErrRejected`. Tên `EscrowSandbox` / `EscrowLicensed`, vì `provider.Sandbox` đã là provider webhook thanh toán.
  - `EscrowSandbox`: kiểm lệnh (id, kind, chỉ VND, amount > 0), lấy fault, rồi ghi execution **một lần mỗi `command_id`**; dùng lại id với kind/amount khác → `ErrRejected`. Mode `timeout_*` chờ tới khi ctx hết hạn và trả `UNKNOWN`; `latency` mà ctx hết trước thì trả `UNKNOWN` và không thực hiện.
  - `EscrowLicensed`: mọi lệnh `ErrProviderNotConfigured`.
- `internal/repository/sandbox.go`: `RecordExecution` (INSERT … ON CONFLICT DO NOTHING rồi SELECT ở **câu lệnh thứ hai**, vì dòng do transaction khác vừa commit chỉ hiện ra với câu lệnh mới), `FindExecution`, `TakeFault` (UPDATE … `remaining > 0` RETURNING, nên hai lời gọi đồng thời không lấy chung một fault), `SetFault`.
- `config`: `ESCROW_PROVIDER` = `manual` (mặc định) | `sandbox` | `licensed`; `sandbox` ngoài `APP_ENV` development/test → **từ chối khởi động**; giá trị lạ → từ chối.
- `POST /dev/faults {kind, mode, count, latency_ms}`: chỉ khi `DevRoute`, cần identity + `ADMIN`; `DevUsecase.SetFault` kiểm input. openapi đã cập nhật.
**File thay đổi:** `migrations/0013_provider_commands.{up,down}.sql`, `internal/provider/escrow.go` (+ `escrow_test.go`), `internal/repository/sandbox.go` (+ `sandbox_integration_test.go`), `internal/usecase/dev_usecase.go` (+ `dev_integration_test.go`), `internal/handler/handler.go`, `internal/handler/devroutes_test.go`, `internal/config/config.go` (+ test), `main.go`, `api/openapi.yaml`, `HANDOVER.md`.
**Test:**
- `go vet ./...` sạch; `go test -race -p 1 -count=1 -cover ./...` (golang:1.26, Postgres 16 dùng một lần, migrate tới 0013) → toàn bộ ok, không có DATA RACE. Coverage: provider 97.8%, usecase 85.4%, config 74.1%.
- Test mới: idempotency (cùng id 2 lần → 1 execution, cùng ref; 20 goroutine cùng id trên Postgres → 1 dòng, cùng ref), id dùng lại với amount/kind khác → reject, lệnh sai → reject, từng fault mode (Execute + Lookup sau đó), fault theo `count` rồi về ok (20 lời gọi đồng thời, count 5 → đúng 5 fault), store lỗi → không thành công cũng không reject (tức "unknown"), `timeout_then_success` trên Postgres → Lookup thấy + gửi lại trả cùng ref, licensed → `ErrProviderNotConfigured`, `TestLoad_ProductionWithSandboxProvider_Refused`, `TestLoad_StagingOrUnknownEnvWithSandboxProvider_Refused`, `/dev/faults` (401/403/400 ×7, nằm trong bảng route `/dev/*` trả 404 ngoài development/test).
- Migration `0013` up → down 1 → up trên DB test: ok, 3 bảng có lại.
- Smoke trên image vừa build: `APP_ENV=production` hoặc `staging` + `ESCROW_PROVIDER=sandbox` → exit 1 với thông báo config.
- **E2E** (stack `p3e2e`, image escrow build lại từ nhánh này, migration 0013 chạy trên DB stack): `e2e_escrow.py` **85/85**, `e2e_dispute.py` **137/137**, `e2e_p6.py` **28/28**.
**Lệch so với plan:** không. Executor, `PROVIDER_MANAGED`, `/admin/provider-commands/:id/resolve` thuộc P4 như §13.
**Cần quyết định:** không (O9, O10 từ vòng 3 vẫn mở, không chặn P4).
**Rủi ro/ghi chú:**
- Lần chạy E2E đầu, `e2e_p6` đỏ 3 check của asset-service (sort popular, popularity trong search, `asset.delisted` sau khi RabbitMQ bật lại). Nguyên nhân là dữ liệu cũ của stack: asset của lần chạy trước có popularity cao hơn, Meilisearch còn document cũ, queue `e2e.p6` còn message ngày 03/11. Dọn theo README (chỉ DB test: `TRUNCATE assets CASCADE`, `FLUSHALL` Redis, reindex, purge queue) rồi chạy một lần → 28/28. Script này cần DB asset sạch mỗi lần chạy (lần chạy liền sau bị `DUPLICATE_EXACT`).
- Lần chạy `e2e_dispute` đầu, 136/137: `verify_proof.py` chạy trên host không đọc được tx anchor. Từ trong mạng docker anvil vẫn trả lời; chỉ cổng forward ra host trả rỗng, sau khi container anvil cũ được `docker start` lại. Tạo lại anvil + deploy lại `AssetRegistry` + restart blockchain-service → dispute 137/137, chạy lại escrow 85/85. **Sửa chẩn đoán (P4):** nguyên nhân thật là `e2e_escrow.py` ngắt anvil khỏi mạng rồi nối lại (bước "RPC down"); sau đó Docker Desktop bỏ cổng host 8545. Chính script đã ghi chú điều này (dòng 329). Xem P4.
- Chưa có code nào gọi provider; E2E chạy với `ESCROW_PROVIDER` mặc định `manual`, nên chứng minh P3 không đổi hành vi hiện có. Đường sandbox được kiểm ở test Go; E2E của nó vào P4/P10.

## P4 — Executor payout, reconcile, resolve, đồng hồ demo — 2026-11-05
**Trạng thái:** Đã duyệt (owner, 05/11/2026: "OK P4"; O11 = A, O12 đồng ý; làm rõ quyền lưu lý do/mã, đồng hồ demo cho mọi service, E2E không phụ thuộc thứ tự, ghi chú down 0014; không vào P6 khi chưa chốt 2B)
**Đã làm:**
- Migration escrow `0014_executor`: `provider_commands` thêm `account_id` (người nhận chốt lúc tạo lệnh), `created_by`, cột resolve; CHECK người resolve ≠ `created_by`, CHECK resolve đủ cột; `sandbox_operations.fingerprint`; mode `success_response_lost`; bảng `dev_clock`. Down **từ chối** khi `provider_commands` đã có dòng (xem Rủi ro).
- Vân tay sandbox (F1): `Command.Recipient` = `payout_account:<uuid>`; `Fingerprint()` = SHA-256 của loại, đơn, số tiền, tiền tệ, người nhận; gửi lại cùng id mà khác vân tay → `ErrIdempotencyConflict`, không thực hiện.
- Mode "làm xong nhưng phản hồi mất" (F2): `timeout_then_success` đã có từ P3 (mất do timeout); thêm `success_response_lost` (làm xong rồi trả lỗi mạng ngay). Cả hai có test kết thúc bằng đúng một lần trả.
- `ExecutorUsecase` (escrow-worker, mỗi 10 s, chỉ khi `ESCROW_PROVIDER ≠ manual`, **chỉ payout VND**): tạo lệnh (`INSERT … SELECT … ON CONFLICT DO NOTHING`) → thu hồi lease hết hạn thành `UNKNOWN` → gửi (claim `FOR UPDATE SKIP LOCKED`, timeout 30 s < lease 60 s) → reconcile (`Lookup`; nhận việc bằng cách đẩy `next_attempt_at`, không giữ transaction trong lúc gọi mạng). Chỉ ghi kết quả khi command vẫn đúng lượt đã nhận (`sends`/`lookups` không đổi). Dùng giờ thật.
- Kết cục:
  - thành công → `payPayout` (tách từ `MarkPayoutPaid`, `executed_by = NULL`) + note vào hash chain (actor `system`, hash của `{command_id, kind, payout_id, provider_ref}`);
  - 5xx → backoff 10/30/90/270 s, cùng `command_id`;
  - timeout / phản hồi mất / lỗi mạng → `UNKNOWN`;
  - **reject, licensed "chưa cấu hình", vượt `PROVIDER_MAX_SENDS`/`MAX_LOOKUPS`, Lookup báo thất bại → `NEEDS_ADMIN`**: dừng, không retry, payout giữ `SCHEDULED` (P4a). `FAILED` chỉ do admin.
- `POST /admin/provider-commands/:id/resolve {outcome, reason, transfer_ref}` + `GET /admin/provider-commands?status=` (P4b):
  - lý do 10–500 ký tự và mã tham chiếu 1–128 ký tự bắt buộc cho cả hai kết cục;
  - người resolve ≠ `created_by` (403 `SAME_ACTOR`, CHECK ở DB chặn lần nữa);
  - `succeeded` → payout `PAID` với `executed_by` = người resolve; `failed` → lượt sau tạo lệnh mới mang `created_by` = người resolve;
  - mỗi resolve ghi note vào hash chain (actor `admin`, chỉ hash của lý do và mã). API không trả lý do/mã.
- `PROVIDER_MANAGED`: `mark-executed` của payout VND → 409 khi `ESCROW_PROVIDER ≠ manual`; refund `mark-executed` giữ nguyên (P4c, chưa đụng S2).
- Đồng hồ demo: `usecase.Clock` (order, funding, settle, payout); `DevClock` = giờ thật + offset đọc từ DB mỗi giây; `GET`/`POST /dev/clock` (admin, chỉ tiến, tối đa 400 ngày một lần). Executor và anchoring dùng giờ thật.
- Metric: `escrow_provider_calls_total{op,result}`, gauge `escrow_provider_commands_needs_admin`, `escrow_provider_commands_unknown` (package metrics chỉ có gauge không nhãn nên tách hai gauge thay vì `{status}`).
- `make e2e-reset` (`scripts/e2e-reset.sh`, F3): chỉ đụng container `p3e2e-*` và `anvil`; TRUNCATE assets, FLUSHALL, reindex, purge queue `e2e.*`, tạo lại anvil + deploy registry + restart blockchain-service.
- Docs: 01_DESIGN bản 4 + ADR-038 (commit `502d02d`): O9, O10 (log inspect, giới hạn, hạn chế copy), ước lượng lại ~25–29 ngày; backlog thông báo hạn bản sửa; openapi; HANDOVER; README E2E (thứ tự chạy).
**Test:**
- `go vet` sạch; `go test -race -p 1 -count=1 -cover ./...` → toàn bộ ok, không có DATA RACE. Coverage: usecase 83.9%, provider 96.9%, config 77.8%. Riêng usecase chạy 3 lần liên tiếp trên cùng một DB không dọn: 3/3 ok.
- Kịch bản mới (`executor_integration_test.go`):
  - S1: payout trả một lần cho tài khoản đã chốt, hệ thống trả, note đúng hash.
  - S5: 4 goroutine × 5 lượt → 1 lần trả, 1 lần gửi.
  - Lease hết sau khi provider đã làm → reconcile trả, **không gửi lại** (`sends` = 1).
  - Lease hết trước khi provider nhận → gửi lại **cùng** `command_id` (`sends` = 2, 1 execution).
  - Hai mode phản hồi mất.
  - 5xx hai lần, backoff đúng 10 s rồi 30 s.
  - Reject và vượt số lần → `NEEDS_ADMIN`, không retry.
  - Licensed → `NEEDS_ADMIN`, không ghi ledger.
  - Resolve: input sai ×3, không phải admin, id lạ, resolve hai lần.
  - Resolve `succeeded`: note hash khớp.
  - Resolve `failed` → lệnh mới mang người resolve → cùng người 403, người khác ok; DB từ chối `resolved_by = created_by`.
  - `PROVIDER_MANAGED`, refund vẫn làm tay.
  - Đồng hồ demo: chỉ tiến, `AutoCompleteDue` thấy +8 ngày.
  - Bất biến #3 (mỗi payout tối đa một command `SUCCEEDED`, payout đó `PAID`) thêm vào `checkInvariants`, chạy cuối mỗi kịch bản.
- **Mutation:** cho lease hết hạn chuyển `PENDING` (tức gửi lại) thay vì `UNKNOWN` → test lease đỏ (`sends` = 2). Đã khôi phục.
- Handler: resolve/list/clock trả 401/403/400/404 trước khi chạm DB (13 trường hợp); `/dev/clock` nằm trong bảng `/dev/*` trả 404 ngoài development/test.
- Migration `0014`: DB mới up → down → up ok; DB đã có command → down bị từ chối, cột và dữ liệu còn nguyên.
- **E2E** (`p3e2e`, image escrow build lại, migration 0014 áp lên DB stack, `make e2e-reset` trước): `e2e_p6` **28/28**, `e2e_escrow` **85/85**, `e2e_dispute` **137/137** (chạy sau `make e2e-reset`, xem Rủi ro).
- **Smoke process thật:** chạy thêm một escrow-worker trên stack với `ESCROW_PROVIDER=sandbox`. Sau 2 lượt (batch 20) nó trả hết 32 payout VND đang chờ: 32 command `SUCCEEDED`, tổng `sends` 32, 32 dòng sandbox, 32 note `system` trong chain. Trên DB stack, bất biến #1, #2, #3 = 0. Đã gỡ worker phụ.
**Lệch so với plan:** gauge tách hai tên thay vì nhãn `{status}`; `FAILED` chỉ do admin (thiết kế bản 3 để reject tự động thành `FAILED`, sẽ sinh vòng lặp tạo lệnh). Cả hai đã ghi vào 01_DESIGN bản 4.
**Cần quyết định:**
- **O11: resolve có cần hai người duyệt không.** Cả hai kết cục đều nguy hiểm: `succeeded` đánh dấu đã trả khi không có tiền đi; `failed` sai (tiền thật ra đã đi) dẫn tới trả hai lần.
  - **A (đề xuất).** Mọi resolve đi hai bước. Admin X đề xuất (lý do + mã), chưa có gì thay đổi; admin Y (khác X và khác `created_by`) duyệt thì mới áp dụng. Cả hai bước ghi note vào chain. Cần thêm cột `proposed_by/at/outcome`; khoảng 0,5 ngày, làm ngay trong P4 hoặc đầu P5; UI ở P9.
  - **B.** Hai người chỉ khi số tiền vượt ngưỡng (vd. ngưỡng moderator của dispute, 2.000.000 VND); dưới ngưỡng một người. Rẻ hơn khi vận hành, nhưng nhiều khoản nhỏ cộng lại không ai duyệt.
  - **C.** Giữ như hiện tại: một người, khác `created_by`, có lý do + mã + note chain. Đơn giản nhất, nhưng một admin vẫn tự đánh dấu được một payout là đã trả.
- 2B: refund qua executor và R8 refund qua executor vẫn chờ (P4 không đụng refund).
**Rủi ro/ghi chú:**
- **Thứ tự E2E:** `e2e_escrow.py` ngắt anvil khỏi mạng rồi nối lại; sau đó Docker Desktop bỏ cổng host 8545, nên `verify_proof.py` của dispute (chạy từ host) đỏ với "Remote end closed connection". P4 gặp lại đúng như vậy (136/137) khi dispute chạy sau escrow; chạy `make e2e-reset` rồi chạy lại → 137/137. README E2E đã ghi: chạy dispute trước escrow, hoặc `make e2e-reset` ở giữa. Chẩn đoán "do `docker start`" ở P3 là sai, đã sửa ở mục P3.
- Down `0014` bị từ chối thì golang-migrate để version ở `13 dirty`; operator chạy `migrate force 14` để về đúng trạng thái. Chủ ý: down không được âm thầm xoá thông tin "đã trả cho ai".
- Executor quét mọi payout `SCHEDULED` trong DB; test executor dọn trước bằng sandbox không fault. Trên stack thật đây là hành vi đúng: bật sandbox là trả mọi payout đang chờ có tài khoản ngân hàng (smoke đã trả 32 payout cũ của các lần E2E).
- Lý do và mã tham chiếu resolve nằm ở DB, không vào log, API hay proof (proof chỉ có hash).

**Bổ sung sau "OK P4" (05/11/2026): resolve hai admin (O11 = A) và các làm rõ**
- Migration escrow `0015_resolution_approval`:
  - bảng `provider_resolutions` (đề xuất → duyệt);
  - `provider_commands.created_by` đổi thành `caused_by UUID[]` (cả hai admin của lần "chưa trả" trước đó); bỏ cột lý do/mã khỏi `provider_commands`;
  - trigger cấm người trong `caused_by`, cấm sửa nội dung đề xuất, cấm xoá; CHECK cấm tự duyệt, "đã trả" phải có mã, "chưa trả" chỉ `APPROVED` khi có Lookup "không tìm thấy" sau lúc đề xuất;
  - view `admin_read.provider_resolutions` (GRANT `admin_reader`); `REVOKE ALL … FROM PUBLIC`;
  - up từ chối nếu còn resolve một người của 0014; down từ chối khi đã có resolution.
- Endpoint: `POST …/resolutions` (đề xuất), `POST …/resolution/lookup`, `POST …/resolution/approve`, `GET …/resolution` (admin; có lý do, mã, kết quả Lookup cho người duyệt). Bỏ `POST …/resolve` một bước. Lỗi mới: `PROPOSAL_PENDING`, `PROPOSAL_EXPIRED`, `NO_PROPOSAL`, `LOOKUP_REQUIRED`, `PROVIDER_NOT_CONFIGURED`.
- Quy tắc theo yêu cầu: người duyệt ≠ người đề xuất, cả hai ∉ `caused_by`; "chưa trả" cần Lookup sau lúc đề xuất, ≤ 10 phút, trả "không tìm thấy"; "đã trả" bắt buộc mã; đề xuất quá 24h → `EXPIRED`. Mỗi bước ghi một note vào hash chain (chỉ hash). escrow-service giờ cũng dựng provider (cho Lookup của admin).
- **Quyền DB, nói thật:** ở stack dev/E2E mọi service dùng chung user DB `freelance`, nên `REVOKE` chưa tách được gì ở đó; giới hạn thật hiện nằm ở API (chỉ endpoint admin trả lý do/mã) và view kiểm toán. Tách hẳn cần role DB riêng cho từng service ở production (ADR-036).
- `/dev/clock`: **sau P4 chỉ mới tác động lên escrow-service.** Dispute-service (RESPONSE/APPEAL/REVIEW, sau này R8/R9) làm ở P5 qua event `dev.clock_advanced` (01_DESIGN §5). Lease, timeout, backoff, cửa sổ chữ ký SePay, `deadline` EIP-712 vẫn giờ thật.
- Demo hai admin: `make seed-admin` đã tạo `admin@example.com` + `admin2@example.com`; script P10 dùng cả hai.
- **E2E không phụ thuộc thứ tự:**
  - anvil tạo trên mạng `bridge` (giữ cổng host) rồi nối thêm `p3e2e_default`, nên bước "RPC down" của `e2e_escrow` (ngắt `p3e2e_default`) không mất cổng 8545. Đã thử: ngắt → host vẫn trả lời, trong mạng thì không; nối lại → cả hai ok.
  - `e2e_escrow` nối lại mạng bằng `finally` + `atexit`, và thêm check cuối "cổng host vẫn trả lời" (85 → 86 check).
  - `e2e_p6` bỏ bốn giả định DB sạch: nội dung bundle riêng mỗi lần chạy (trước đó lần chạy thứ hai bị `DUPLICATE_EXACT`), IP client riêng mỗi lần chạy (`/track` giới hạn 60/phút/IP), purge queue `e2e.p6` trước khi dùng và tìm event theo `asset_id`, kiểm popular theo thứ tự giảm dần thay vì "đứng đầu", đếm download theo asset.
  - `make e2e-reset` giờ chỉ là tuỳ chọn.
- HANDOVER escrow §6: down `0014`/`0015` cố ý từ chối khi đã có dữ liệu; khôi phục bằng `migrate force 14`/`force 15`.
**Test:**
- `go test -race -p 1 -count=1 -cover ./...` → toàn bộ ok, không có DATA RACE (usecase 83.8%, provider 97.0%). Test resolve mới:
  - input sai ×4 / không phải admin / id lạ / command không kẹt;
  - "đã trả": proposer tự duyệt 403, đề xuất thứ hai 409, người khác duyệt → `PAID` bởi người duyệt, hai note hash khớp, chi tiết admin có lý do/mã;
  - "chưa trả": không Lookup → 409, Lookup cũ hơn 10 phút → 409, Lookup mới "không tìm thấy" → `FAILED` → lệnh mới mang `caused_by = {X, Y}` → X, Y không đề xuất hay duyệt được, người khác được;
  - provider thật ra đã làm → Lookup thấy `SUCCEEDED` → "chưa trả" bị từ chối;
  - quá 24h → `EXPIRED`, đề xuất mới được;
  - manual không có provider → 409;
  - DB chặn sửa đề xuất, xoá, tự duyệt, người gây ra lệnh đề xuất; view kiểm toán trả lý do/mã.
- Migration: DB mới up → down 2 → up ok; DB có resolution → down `0015` bị từ chối.
- **E2E** (image escrow build lại, `0015` áp lên stack): `make e2e-reset` rồi chạy **escrow trước, dispute sau** → 86/86, 137/137; p6 ngay sau đó, trước khi sửa → 25/28 (ba giả định DB sạch nêu trên). Sau khi sửa, chạy **không reset** p6, p6, dispute, escrow, p6 → 28/28, 28/28, 137/137, 86/86, 28/28.

## P5 — Quyết định dispute ký EIP-712, sổ ví trọng tài, đồng hồ demo ở dispute — 2026-11-05
**Trạng thái:** **Đã duyệt (`OK P5`, 06/11)**, kèm 2 việc làm ở đầu P6: domain EIP-712 lấy chainId từ config và thêm salt theo môi trường; hiệu lực ví và deadline chữ ký theo giờ thật. Owner chốt O13, O14 ngày 05/11: O13 giữ V6.1–V6.4; O14 nâng `amqp091-go` v1.14.0 ở nhánh riêng `fix/amqp091-1.14` (đã merge, PR #68)
**Đã làm:**
- Dependency (O1): `github.com/ethereum/go-ethereum v1.17.6` vào `services/dispute-service/go.mod`, chỉ import `crypto`, `common`, `common/math`, `common/hexutil` (test). Directive `go 1.25.0` giữ nguyên. Kéo theo các gói indirect: `x/crypto` 0.55, `x/net` 0.58, `x/sys` 0.47, `holiman/uint256`, `decred secp256k1`.
- `internal/eip712`:
  - hash tay hai struct cố định (01_DESIGN §6.1, §6.3), không parser động;
  - `Recover` bắt buộc 65 byte, chặn s cao (chữ ký thứ hai của cùng thông điệp), nhận `v` 27/28 hoặc 0/1;
  - typed data JSON cho client (wagmi `useSignTypedData`).
- Migration dispute **`0008_signed_decisions`** (SQL ở `services/dispute-service/migrations/0008_signed_decisions.up.sql`, trình duyệt ở đây):
  - `dispute.dev_clock` (một dòng, `offset_seconds ≥ 0`);
  - `dispute.arbiter_wallets` đúng §6.3:
    - CHECK địa chỉ thường, `approved_by <> account_id`, cặp approve và cặp revoke đủ hoặc trống, `revoked_at ≥ valid_from`;
    - UNIQUE `(address, reg_nonce)`; index một phần một địa chỉ còn sống và một ví sống cho mỗi staff;
    - trigger `arbiter_wallet_fill_once`: cấm DELETE, cột đăng ký bất biến, approve và revoke mỗi thứ điền một lần, đăng ký đã từ chối không duyệt được;
  - `dispute.decision_signatures`: append-only (`forbid_mutation`), UNIQUE `(signer_address, nonce)`, index theo case và theo ví, CHECK độ dài hash 32, chữ ký 65, `action ∈ {1,2,3}`, `outcome ∈ {1,2}`;
  - view `admin_read.arbiter_wallets` và `admin_read.decision_signatures` (không có `proof_sig`, chữ ký, nonce), GRANT `admin_reader`;
  - **down từ chối khi đã có ví.**
- Kiểm chữ ký (`usecase/signature_usecase.go`, gọi từ `DecideSigned`, `ApproveSigned`, `decideAppeal`):
  - thứ tự: role, trạng thái, claim, rồi mới chữ ký, trong cùng transaction với quyết định;
  - `deadline` theo giờ thật (`now < deadline ≤ now + 15'`);
  - `evidence_hash` client gửi phải bằng hash tính lại từ DB, nếu không → 409 `STALE_CASE`;
  - digest dựng từ case trong DB: `amount` = số tiền đơn nếu favor_buyer, 0 nếu favor_seller; tiền tệ của case;
  - địa chỉ khôi phục phải là ví hiệu lực tại giờ nghiệp vụ của **chính người gọi**, nếu không → 403 `SIGNER_NOT_ALLOWED`;
  - nonce lặp → 409 `NONCE_REUSED` (UNIQUE ở DB);
  - mỗi chữ ký một dòng + event `decision_signed`, payload = typed-data hash (vào hash chain, được neo);
  - chỉ case `order_dispute`/`system_dispute`; violation để backlog như §6;
  - `DISPUTE_DECISION_SIGNATURE=off` (mặc định) mà vẫn gửi chữ ký thì vẫn kiểm đủ.
- Sổ ví:
  - đăng ký: role staff, `accountId` lấy từ `X-User-ID`, chữ ký `ArbiterRegistration` phải do chính ví đó ký;
  - duyệt: admin khác người đăng ký; thu hồi/từ chối: admin, không xoá;
  - danh sách: admin thấy tất cả, staff thấy ví mình;
  - endpoint trả payload để ký;
  - gauge `dispute_arbiter_wallets{state}`.
- `VerifyStoredSignatures` (`GET /staff/cases/:no/signatures`) tính lại digest từ các cột, khôi phục địa chỉ, so với ví đã ghi (cùng tài khoản), và kiểm `valid_from ≤ signed_at < revoked_at`.
- Đồng hồ demo:
  - escrow: `POST /dev/clock` cùng commit ghi outbox `dev.clock_advanced {event_id, offset_seconds}` (tổng offset); `AdvanceDevClock` chuyển thành method của `Tx`;
  - dispute-service: chỉ khi `APP_ENV` thô là `development`/`test`, bind queue `dispute-service.dev`, lưu `GREATEST`; service và worker dùng `DevClock`;
  - các hạn đi theo nó: RESPONSE, ANALYSIS, REVIEW, APPEAL, INFO, FREEZE, STRIKE, CLAIM; R8/R9 và ân hạn sẽ theo khi làm P6;
  - **xác nhận cho câu hỏi của owner ở P4:** sau P5, `/dev/clock` tác động lên mọi luật tính theo hạn của escrow và dispute. Lease, timeout, backoff, `deadline` EIP-712, anchoring, rate limit vẫn theo giờ thật.
- Route ví nằm dưới `/staff/arbiter-wallets` vì gateway chỉ chuyển `/staff/*` cho dispute; không sửa gateway.

**Lệch so với thiết kế (01_DESIGN bản 6, cần owner xác nhận):**
- **V6.1:** chữ ký ở bảng riêng `decision_signatures`, không thêm cột vào `decisions`. Lý do: four-eyes có hai chữ ký cho một dòng decision.
- **V6.2:** route `/staff/arbiter-wallets/:id/approve|revoke` thay cho `/admin/...`.
- **V6.3:** evidence và report cũng dùng `Clock`; link 60 s và link email theo đồng hồ đó. Lý do: lỗi thật gặp ở E2E, xem Test.
- **V6.4:** quyết định tự động không có dòng chữ ký; `decided_via` đã cho biết lý do, không thêm cột `signed`.

**Test vector:** sinh độc lập bằng viem 2 (`hashTypedData`, `signTypedData`), khoá Anvil #1 (khoá thử công khai). Script nằm ngoài repo, chép lại ở đây để chạy lại (`node`, từ gốc repo, viem có sẵn trong `node_modules`):

```js
import { createRequire } from 'node:module'
const require = createRequire(process.cwd() + '/package.json')
const { privateKeyToAccount } = require('viem/accounts')
const { hashTypedData } = require('viem')
const account = privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d') // Anvil #1
const decision = { domain: { name: 'Prova dispute-service', version: '1', chainId: 43113 },
  types: { DisputeDecision: [{ name: 'caseId', type: 'bytes32' }, { name: 'action', type: 'uint8' }, { name: 'outcome', type: 'uint8' },
    { name: 'amount', type: 'uint256' }, { name: 'currency', type: 'string' }, { name: 'evidenceHash', type: 'bytes32' },
    { name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' }] }, primaryType: 'DisputeDecision',
  message: { caseId: '0x' + '0'.repeat(32) + '0123456789abcdef0123456789abcdef', action: 1, outcome: 1, amount: 150000n, currency: 'VND',
    evidenceHash: '0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', nonce: 123456789012345678901234567890n, deadline: 1793851200n } }
const registration = { domain: { name: 'Prova arbiter-registration', version: '1', chainId: 43113 },
  types: { ArbiterRegistration: [{ name: 'accountId', type: 'bytes32' }, { name: 'wallet', type: 'address' },
    { name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' }] }, primaryType: 'ArbiterRegistration',
  message: { accountId: '0x' + '0'.repeat(32) + 'fedcba9876543210fedcba9876543210', wallet: account.address, nonce: 42n, deadline: 1793851200n } }
for (const td of [decision, registration]) console.log(hashTypedData(td), await account.signTypedData(td))
```

Kết quả:
- decision: digest `0x0749a5a7…f7230`, chữ ký `0xfa6568a9…6e9021b`;
- registration: digest `0x0e839df4…a97bd`, chữ ký `0x227714c6…5e1a51c`.

Bản đầy đủ nằm trong `internal/eip712/eip712_test.go`. `cast wallet sign --data` của Foundry ra **cùng chữ ký** cho vector decision, và E2E ký bằng `cast`. Như vậy có ba bản cài đặt khớp nhau: Go, viem, Foundry.

**Test:**
- `go test -race -p 1 -count=1 -cover ./...` (dispute) → toàn bộ ok, không có DATA RACE. Coverage: usecase 85.5%, eip712 96.0%, config 65.4% (trước đó không có test), handler 37.0%.
- Test mới:
  - eip712: digest và chữ ký khớp viem cho cả hai struct; mỗi trường ký đổi digest; chữ ký đăng ký không khôi phục ra người ký khi dùng làm quyết định; 64 byte, s cao → từ chối; `v` 0/1 → nhận.
  - Sổ ví:
    - không phải staff, địa chỉ sai, chữ ký ngắn, deadline quá hạn hay quá 15', khoá khác ký, ký cho tài khoản khác → bị từ chối;
    - đăng ký → pending; ví sống thứ hai → 409; tự duyệt hay moderator duyệt → 403; id lạ → 404; duyệt → active; duyệt lần hai → 409;
    - thu hồi → revoked; thu hồi lần hai → 409; phát lại chữ ký đăng ký sau thu hồi → `NONCE_REUSED`; đăng ký đã từ chối → không duyệt được;
    - DB chặn DELETE, sửa địa chỉ, sửa `revoked_at`, duyệt sau từ chối, tự duyệt bằng SQL.
  - Decide khi `required` (S2):
    - không ký → `SIGNATURE_REQUIRED`; ví chỉ pending → 403;
    - deadline quá hạn hoặc quá 15', chữ ký ngắn, nonce âm → bị từ chối;
    - ký favor_seller mà gửi favor_buyer, ký như approve, ví của moderator khác, chữ ký đăng ký, số tiền khác → `SIGNER_NOT_ALLOWED`;
    - mất role → 404 (role kiểm trước); evidence mới sau khi ký → `STALE_CASE`; bị từ chối thì không ghi gì;
    - chữ ký đúng → APPEAL_WINDOW, có một dòng chữ ký, payload event = typed-data hash, chain nguyên;
    - cùng nonce ở case khác → `NONCE_REUSED`; verify lại hợp lệ; bên đương sự gọi verify → 403.
  - Four-eyes: hai chữ ký (đề xuất, duyệt), duyệt không ký → 400, người duyệt ký outcome khác → 403, từ chối không cần ký.
  - Thu hồi sau khi ký: quyết định cũ vẫn hợp lệ; quyết định sau thu hồi → 403; sửa amount, `signed_at` trước `valid_from`, tài khoản khác → không verify; UPDATE bảng chữ ký bị chặn.
  - Appeal ký `appeal_decide` (ký như decide thì bị từ chối).
  - Typed data khớp với thứ backend kiểm.
  - Dev clock: payload sai → lỗi permanent; offset chỉ tăng (`GREATEST`); `DevClock.Now` +8 ngày; hạn 72h của seller qua theo đồng hồ demo.
  - Hồi quy V6.3: offset 2 s, nộp evidence ngay sau quyết định → appeal được. Đã thử bỏ bản sửa thì test fail đúng lỗi E2E.
  - Handler: route mới cần identity, input sai 400/404, map đủ mã lỗi mới.
  - Config: cờ chữ ký (giá trị lạ → không khởi động); `DevClock` chỉ khi `APP_ENV` ghi rõ development/test.
- escrow: `go test -race` toàn bộ ok (usecase 83.7%, provider 97.0%); test dev clock thêm assert outbox `dev.clock_advanced` mang đúng tổng offset.
- Migration 0008: DB mới up → down → up ok; DB có ví → down bị từ chối (`dispute 0008 down refused: arbiter wallets exist`) → `force 8` khôi phục.
- `govulncheck` (dispute): go-ethereum không có lỗ hổng nào code gọi tới. **Một lỗ hổng code có gọi, có từ trước P5:** GO-2026-6700 ở `rabbitmq/amqp091-go v1.13.0` (`Dial`), cùng bản ở cả 7 service Go, bản sửa `v1.14.0`. Chưa nâng vì nâng dependency cần owner duyệt.
- **E2E** (image escrow và dispute build lại, `0008` áp lên stack):
  - `e2e_dispute.py` lần đầu → **158/158** (137 cũ + 21 check P5).
  - Lần chạy dispute thứ hai, **sau khi offset khác 0**, ra **151/158**: 7 check appeal fail vì lỗi trộn đồng hồ V6.3.
  - Sau khi sửa, chạy không reset: dispute, escrow, p6, dispute → **158/158, 86/86, 28/28, 158/158**. Offset escrow và dispute khớp nhau (4 s).

**Rủi ro / còn mở:**
- Stack E2E vẫn để `DISPUTE_DECISION_SIGNATURE` off (các phase trước quyết định không ký). E2E với `required` làm ở P10 cùng script demo; trang ký trên web làm ở P9.
- Ở stack dev, mọi service dùng chung user DB, nên GRANT của view admin không tách được quyền (như P4).
- Chữ ký cho case violation vẫn ở backlog.
- **Chưa vào P6:** chờ owner chốt Checkpoint 2B.

**Câu hỏi cho owner:**
- **O13:** đồng ý V6.1–V6.4 không?
- **O14:** có nâng `amqp091-go` lên `v1.14.0` cho cả 7 service (một PR riêng, ngoài workflow escrow) không?

## P9a — Web cho phần đã có (P3–P5), kéo lên trước theo yêu cầu owner — 2026-11-05
**Trạng thái:** Owner duyệt phần 1 (05/11, "Duyệt làm luôn nhé nối api luôn thử nhé") và yêu cầu làm tiếp bốn mục "chưa làm". Phần 2 ở cuối mục này, **chờ duyệt**. Đây là một phần của P9 (01_DESIGN §13), làm trước P6–P8 vì owner hỏi "đã có UI chưa, chưa có thì thêm". **P9 chưa xong.** Còn phần buyer/seller (timeline đơn, đếm ngược, nút theo trạng thái, offer, bản sửa), trang verify và trang của moderator.

**Trước đó:** `DisputeView`, `EscrowView`, `AdminDemoFlows` là mock dữ liệu cứng, không gọi API. Không có UI nào cho `/staff/*`, ví trọng tài, chữ ký EIP-712, provider command hay `/dev/clock`.

**Đã làm (apps/web):**
- Tab mới ở Prova Admin, nhóm "Xét xử & giải ngân":
  - **Xét xử tranh chấp** (`DisputeConsoleView`):
    - hàng chờ theo trạng thái, hạn tính theo giờ nghiệp vụ (giờ thật + offset `/dev/clock`);
    - case: bằng chứng (sha256, mở qua link 60 s), trao đổi, gợi ý phân tích, hash chain kèm trạng thái neo;
    - claim; quyết định ký EIP-712 (ví ký đúng payload server dựng mà staff đã xem; tiến trình 3 bước);
    - four-eyes: duyệt có ký đúng outcome đề xuất, người đề xuất không thấy nút duyệt, trả lại có ghi chú 10–2000 ký tự;
    - vi phạm: quyết định không ký;
    - chữ ký đã lưu được kiểm lại.
  - **Ví trọng tài** (`ArbiterWalletsView`): ký `ArbiterRegistration` (domain riêng) để đăng ký; admin khác duyệt (không thấy nút duyệt cho ví của chính mình); thu hồi có xác nhận.
  - **Lệnh giải ngân** (`ProviderCommandsView`):
    - đề xuất kết luận (lý do 10–500 ký tự, mã giao dịch bắt buộc khi `succeeded`);
    - tra cứu provider;
    - duyệt có xác nhận; "thất bại" chỉ duyệt được khi có lookup ≤ 10 phút, sau lúc đề xuất, trả "không tìm thấy".
- Nhóm Demo: **Đồng hồ & lỗi demo** (`DemoControlsView`): tua +1 giờ … +7 ngày, đặt fault sandbox. Ngoài development/test hiện "không có bảng điều khiển demo" (`/dev/*` 404).
- Banner N5 (`SandboxBanner`) ở checkout, "Đơn hàng của tôi" và mọi tab mới, theo `sandbox` của `GET /orders/payment-methods`.
- `lib/disputes.ts`, `lib/escrowAdmin.ts`; thông báo tiếng Việt cho các mã lỗi mới trong `lib/api.ts`.
- Ký bằng wagmi `useSignTypedData`; ví được chuyển sang Fuji trước khi ký, vì ví từ chối typed data khác chain.

**Backend (nhỏ, cần cho web):**
- `api-gateway`: chuyển tiếp `/admin/provider-commands` và `/admin/provider-commands/*` tới escrow-service. P4 thêm route ở escrow nhưng quên gateway, nên qua gateway là 404; E2E P4 gọi thẳng escrow nên không bắt được.
- `escrow-service`: `GET /orders/payment-methods` trả thêm `sandbox` (= development/test, cùng điều kiện với `/dev/*`), openapi cập nhật (01_DESIGN §5).

**Test:**
- Web:
  - `vitest` toàn bộ **122 file / 1349 test** xanh; `tsc` sạch; eslint sạch trên các file đã sửa.
  - Test mới:
    - payload sau `toSignable` hash ra **đúng digest vector Go** `0x0749a5a7…f7230`, chữ ký vector recover ra Anvil #1;
    - console: ký đúng payload và gửi nonce/deadline/evidence_hash, lý do ngắn thì khoá nút, hiện `STALE_CASE`, không tự duyệt đề xuất của mình, duyệt đề xuất của admin khác bằng `action=approve` + outcome đã đề xuất;
    - ví: đăng ký ký domain registration và body không có `account_id`, chỉ ví người khác có nút duyệt;
    - `lookupFresh`, `formatOffset`.
- Go: `api-gateway/internal/proxy` (3 case route mới), `escrow-service/internal/handler` (`TestPaymentMethods_SandboxFlagFollowsDevRoute`) xanh.
- **E2E** (`p3e2e`, image gateway và escrow build lại, không reset):
  - `e2e_admin.py` **34/34** (28 + 6 check route web qua gateway: sandbox, provider-commands admin 200 / user 403, arbiter-wallets, queue, dev clock);
  - `e2e_dispute` **158/158**, `e2e_escrow` **86/86**, `e2e_p6` **28/28**.
- Xem giao diện: chụp bằng Chromium headless trên `next dev`, API giả lập trong trình duyệt. Đã xem console, ví, lệnh giải ngân, demo, cả sáng/tối, desktop 1440 và mobile 390. Sau lần xem: hạn trong hàng chờ rút còn 2 đơn vị, thêm tab mobile "Xét xử tranh chấp".

**Chưa làm / rủi ro:**
- Chưa ký thật bằng MetaMask trên stack (UAT tay): test dùng ví giả lập. Payload khớp vector Go nên phía ký đúng chuẩn; cần owner thử một lượt với ví thật.
- MODERATOR chưa vào được console: `ClientLayout` chỉ mở Prova Admin cho ADMIN, nên quyết định ≤ 2.000.000 ₫ của moderator vẫn chỉ qua API. Làm ở P9 cùng trang moderator.
- Chưa chạy `next build`: có `next dev` đang chạy ở cổng 3000 (AGENTS.md: dừng dev trước khi build).
- `DisputeView`, `EscrowView`, `AdminDemoFlows` (mock) vẫn giữ nguyên, thay ở P9.

### P9a phần 2 — moderator, phía buyer/seller, trang verify, build, UAT trên stack thật — 2026-11-05
**Đã làm:**
- **Moderator:** dashboard hiện "Xét xử tranh chấp" và "Ví trọng tài" cho MODERATOR (cùng chỗ với "Duyệt KYC"). ADMIN vẫn dùng Prova Admin.
- **Buyer/seller:**
  - "Đơn hàng của tôi" có nút **Chi tiết bảo chứng** (`OrderEscrowDetail`):
    - tiến trình 3 bước, đếm ngược hạn thanh toán hoặc hạn khiếu nại;
    - lịch sử hash chain kèm trạng thái neo, dòng tiền (`GET /orders/:id/timeline`);
    - xác nhận đã nhận, khiếu nại kèm lý do;
    - link sang case, link "Kiểm chứng trên chain".
  - Mục "Giao dịch bảo chứng" của dashboard dùng view này thay cho mock `EscrowView`.
  - "Tranh chấp & Bản quyền" dùng `MyCasesView` thay cho mock `DisputeView`:
    - danh sách `/me/cases`; trang case có tiến trình 4 bước và đếm ngược;
    - quyết định, trao đổi, bằng chứng (văn bản, liên kết, tệp qua presigned PUT, quét virus, thử lại khi 503), chuỗi sự kiện;
    - thao tác theo vai và trạng thái:
      - seller: hoàn tiền, đề xuất sửa kèm hạn ≤ 29 ngày, hoặc phản đối;
      - buyer: rút khiếu nại, trả lời đề xuất;
      - cả hai bên: chấp nhận quyết định;
      - bên thua: kháng nghị một lần, bắt buộc kèm bằng chứng nộp sau quyết định.
- **Đồng hồ:** `GET /cases/:no` và `GET /orders/:id` trả thêm `now` theo giờ nghiệp vụ (dispute, escrow; openapi escrow cập nhật). Web đếm ngược từ đó, nên vẫn đúng khi đồng hồ demo chạy trước giờ trình duyệt; buyer/seller không gọi được `/dev/clock`.
- **Trang `/verify`** (public, ngoài `ClientLayout`): `?order=` / `?case=`.
  - Trình duyệt tự kiểm cả ba lớp như `verify_proof.py`: hash chain (JSON giống Go, kể cả escape HTML), đường Merkle, tx neo qua RPC người dùng chọn (dữ liệu = root, người gửi = địa chỉ neo, chain id đúng).
  - Trường địa chỉ neo công bố là tuỳ chọn.
  - Code: `lib/verifyProof.ts`.
- **Build:** `next.config` có `distDir` lấy từ `NEXT_DIST_DIR` (mặc định `.next`), để build cạnh `next dev` đang chạy; `.gitignore` bỏ qua `/.next-*/`.
- Sửa console staff: evidence `link` và `screenshot` hiển thị đúng (backend dùng `link`, không phải `url`).

**Test:**
- Web: `vitest` **125 file / 1366 test** xanh; `tsc` sạch; eslint sạch trên các file đã sửa.
- `next build` (production) **thành công**, có route `/verify`.
- Test mới:
  - `verifyProof.test.ts`: chạy trên **proof thật** của stack (order 5 sự kiện, case 8 sự kiện, đều đã được `verify_proof.py` báo VERIFIED); sửa một sự kiện → lỗi đúng tại sự kiện đó; tx sai dữ liệu, sai người gửi, revert, sai chain → fail; chưa neo → pending; escape giống Go;
  - `cases.test.ts`: thao tác theo vai/trạng thái, bên thua, các bước, đếm ngược theo giờ server;
  - `MyCasesView.test.tsx`: seller phản đối, đếm ngược theo đồng hồ demo, kháng nghị chỉ với bằng chứng mới, bên thắng chỉ chấp nhận được.
- Go race (Postgres tạm): escrow toàn bộ ok (usecase 83.7%), dispute toàn bộ ok (usecase 85.5%), kèm assert `now` = giờ nghiệp vụ.
- **UAT trên stack thật** (`services/asset-service/test/e2e/uat_web_escrow.cjs`, bản build production ở :3100 trỏ vào gateway p3e2e, dispute-service chạy `DISPUTE_DECISION_SIGNATURE=required`): **26/26**.
  - Năm tài khoản thật: buyer, seller, hai admin, một moderator.
  - Buyer mở chi tiết bảo chứng (banner N5, đếm ngược, timeline) rồi khiếu nại trên UI; case được tạo, link hiện ra.
  - Seller phản đối trên UI → IN_REVIEW.
  - Hai admin ký `ArbiterRegistration` bằng ví inject (khoá ngẫu nhiên mỗi lần chạy), rồi duyệt ví của nhau.
  - Admin A claim và ký quyết định → APPEAL_WINDOW; chữ ký kiểm lại hợp lệ; DB có đúng ví.
  - Case 3.000.000 ₫: A đề xuất có ký → AWAITING_APPROVAL; B duyệt có ký → APPEAL_WINDOW, **hai chữ ký**, cả hai kiểm lại hợp lệ.
  - Moderator vào console từ dashboard, hàng chờ tải được.
  - Buyer thua thấy form kháng nghị và chấp nhận quyết định.
  - Trang `/verify` (khách): sau lượt neo, **case 10/10 và order "Đã kiểm chứng"** trên Anvil.
  - Sau UAT: dispute-service trả về `off`, server :3100 đã tắt.
- UAT bắt được hai lỗi, đều đã sửa:
  - sau khi khiếu nại, link sang case không hiện, vì case mở bất đồng bộ qua event → web hỏi lại mỗi 3 s tới khi có case;
  - ví giả lập của UAT đưa `domain.chainId` dạng chuỗi cho viem nên ký sai → đây là lỗi của shim, không phải của web (MetaMask parse số; unit test với vector Go đã khớp).
- **E2E** sau khi đổi backend (image escrow + dispute build lại, dispute-service đã trả về `off`): `e2e_dispute` **158/158**, `e2e_escrow` **86/86**, `e2e_p6` **28/28**, `e2e_admin` **34/34**.

**Còn mở:**
- Chưa ký bằng **MetaMask thật bấm tay**: UAT dùng ví inject ký đúng chuẩn EIP-1193. Lần cuối cần owner bấm thử một lượt.
- `playwright-core` chưa phải dependency của repo (script hướng dẫn cài ngoài repo). Muốn đưa UAT vào CI thì cần owner duyệt thêm devDependency.
- Mục "Lịch sử giao dịch" (`transactions`) vẫn dùng mock `EscrowView`; `AdminDemoFlows` (mock) vẫn ở nhóm Demo.
- Phần P9 phụ thuộc P6–P8 chưa làm: đồng ý/từ chối bản sửa, ân hạn, claim sau hoàn tất, cảnh báo anchor.


## Bổ sung theo owner 06/11 (trước khi duyệt P5)
- **O4/O8** ("Duyệt luôn", làm rõ 06/11 là phương án (b)): refund S2 và refund R8 đi qua executor. Checkpoint 2B của plan SePay (E2/E4/E6/E8 + UAT) **chưa duyệt**; P6 không đụng E2/E4/E6/E8. Ghi ở `01_DESIGN.md` §14.
- **P5, test âm bổ sung** (`7a30d2b`):
  - ký trên chainId 31337 (Anvil) hoặc dưới tên domain khác → `SIGNER_NOT_ALLOWED`;
  - khoá chưa đăng ký ví → `SIGNER_NOT_ALLOWED`;
  - four-eyes, người đề xuất tự duyệt bằng ví của mình → 403;
  - người duyệt dùng ví của người đề xuất → `SIGNER_NOT_ALLOWED`;
  - đổi chain, name hoặc version của domain thì digest đổi.
  - Integration với Postgres: escrow và dispute ok, coverage usecase 83.6% và 85.5%.
- **`/verify`** (`f264f57`):
  - test khoá tập key JSON của `GET /orders/:id/proof` và `GET /cases/:no/proof`;
  - chỉ có hash, Merkle proof, root, tx, cùng enum trạng thái, role, thời điểm và summary cố định mà event hash phủ;
  - không có id tài khoản, tên, email, số tiền hay nội dung evidence.
- **`playwright-core`** thành devDependency ở gốc (`2102ae0`, owner duyệt): bản 1.65.0, UAT 26/26.
- Sửa timing trong UAT: không có ai-service thì case chờ `ANALYSIS_TIMEOUT` 60 s, nên script chờ 120 s.

## P6 phần 1 — Domain EIP-712 theo môi trường, giờ thật cho bảo mật — 2026-11-06
**Trạng thái:** Chờ duyệt. Đây là 2 việc owner giao kèm "OK P5". Phần còn lại của P6 (fix delivery, refund qua executor) chưa bắt đầu.

**Đã làm:**
- **Domain:**
  - `EIP712Domain(string name,string version,uint256 chainId,bytes32 salt)`;
  - chainId lấy từ `EIP712_CHAIN_ID` (mặc định 43113, giá trị không hợp lệ thì không khởi động);
  - `salt = keccak256("prova:" + APP_ENV)`, chung cho domain quyết định và domain đăng ký ví;
  - `eip712.NewDomains(chainID, env)`; mọi `Digest`/typed data nhận domain qua tham số, không còn biến toàn cục;
  - `CaseSettings.Domains` bắt buộc: thiếu thì `NewCaseUsecase` panic, nên service không chạy lên với domain mặc định;
  - typed data trả về có `salt`. Web chỉ đổi kiểu `ServerTypedData`, vì viem tự suy `EIP712Domain` từ các trường có mặt. E2E dựng `EIP712Domain` theo đúng các trường server trả.
- **Đồng hồ** (ADR-038 D6):
  - `registered_at`, `valid_from`, `revoked_at`, `signed_at` và deadline chữ ký theo **giờ thật** (`realNow`);
  - đồng hồ demo chỉ dời hạn nghiệp vụ; event `decision_signed` vẫn mang giờ nghiệp vụ như mọi case event.
  - Trả lời câu hỏi của owner: trước P6, cả ba mốc dùng cùng một đồng hồ, nhưng là **đồng hồ nghiệp vụ**. Giờ cả ba cùng là giờ thật.
- **Hệ quả:** chữ ký đã lưu trước P6 (domain không có salt) không verify lại được nữa. Chỉ có ở DB dev/E2E, vì staging để `DISPUTE_DECISION_SIGNATURE=off` và chưa có ai ký.
- ADR-038 D6/D7 và `services/dispute-service/HANDOVER.md` đã cập nhật.

**Test vector** (viem, khoá Anvil #1, chain 43113, salt `test` = `0x1b2d0b1e…0760722a`). Giống script P5, thêm `salt: keccak256(toBytes('prova:test'))` vào cả hai domain:
- decision: digest `0x196d95c5…510aa8`;
- registration: digest `0x29a2bfa1…2535d6`.

Ba bản cài đặt khớp nhau: Go (`eip712_test.go`), viem (`apps/web/lib/disputes.test.ts`), Foundry `cast` (E2E).

**Test:**
- dispute với Postgres: race toàn bộ ok, **0 skip**. Coverage usecase 85.4%, eip712 96.7%, config 66.7%.
- Test mới:
  - salt của staging bị từ chối, cả quyết định lẫn đăng ký ví (`SIGNER_NOT_ALLOWED`);
  - đổi chain, name, version hoặc salt (staging, development) thì digest đổi;
  - typed data mang chainId và salt;
  - `EIP712_CHAIN_ID`: mặc định 43113, đặt 43114 thì nhận, giá trị sai thì không khởi động;
  - `TestSecurityTimes_RealClock_DemoClockOnlyBusiness`: đồng hồ demo chạy trước 10 ngày mà `registered_at`/`valid_from`/`signed_at`/`revoked_at` vẫn là giờ thật, event là giờ nghiệp vụ, chữ ký cũ vẫn hợp lệ, ví đã thu hồi không ký được.
- Web: vitest 1366/1366, tsc sạch, `next build` ok.
- **E2E** trên p3e2e (image dispute build lại; stack có clamav, asset-worker, blockchain-service):
  - dispute 158/158, escrow 86/86, p6 28/28, admin 34/34;
  - UAT web 26/26.

**Bổ sung theo owner 06/11 (vòng 2, vẫn trong P6 phần 1):**
- `DISPUTE_DECISION_SIGNATURE=required` mà `APP_ENV` rỗng thì service từ chối khởi động (salt lấy từ `APP_ENV`); `off` thì vẫn chạy.
- Migration `0009`: mỗi dòng `decision_signatures` lưu `chain_id` + `domain_salt` lúc verify; `VerifyStoredSignatures` dựng domain từ giá trị đã lưu, không từ config hiện tại.
  - Cột thêm không có default nên không ghi lại dòng nào, trigger append-only giữ nguyên. CHECK `NOT VALID` bắt buộc mọi dòng mới phải có đủ hai giá trị; dòng cũ giữ NULL và bị báo "không verify được".
  - Chữ ký đăng ký ví (`proof_sig`) chỉ kiểm lúc đăng ký, không verify lại, nên không lưu domain.
- HANDOVER §6: chữ ký dev trước `320266e` không verify được, kèm lệnh dọn DB dev (đã chạy trên p3e2e: xoá 22 dòng).
- Test mới: `TestVerifyStoredSignatures_StoredDomain_NotCurrentConfig` (đổi config sang 31337/staging thì chữ ký cũ vẫn hợp lệ; sửa salt/chain đã lưu thì hỏng; dòng không có domain không qua; INSERT thiếu domain bị CHECK chặn), `TestLoad_SignatureRequired_EmptyAppEnv_Refused`.
- dispute với Postgres: race toàn bộ ok, 0 skip, migration 0009 down/up ok. E2E: dispute 158/158, escrow 86/86, p6 28/28, admin 34/34; UAT web 26/26. Dòng ký mới trên stack có `chain_id` 43113 + salt.
- §14 sửa theo phương án (b): Checkpoint 2B của plan SePay chưa duyệt; P6 chỉ làm executor cho refund.
