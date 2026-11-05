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
**Trạng thái:** Chờ duyệt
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
- Lần chạy `e2e_dispute` đầu, 136/137: `verify_proof.py` chạy trên host không đọc được tx anchor. Từ trong mạng docker anvil vẫn trả lời; chỉ cổng forward ra host trả rỗng, sau khi container anvil cũ được `docker start` lại. Tạo lại anvil + deploy lại `AssetRegistry` + restart blockchain-service → dispute 137/137, chạy lại escrow 85/85.
- Chưa có code nào gọi provider; E2E chạy với `ESCROW_PROVIDER` mặc định `manual`, nên chứng minh P3 không đổi hành vi hiện có. Đường sandbox được kiểm ở test Go; E2E của nó vào P4/P10.
