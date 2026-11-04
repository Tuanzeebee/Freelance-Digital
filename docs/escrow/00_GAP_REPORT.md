# P0 — Gap Report: Verified Escrow Workflow ↔ code hiện có

> **Đối tượng:** owner (Tuấn) duyệt trước khi code; AI agent thực thi các phase sau.
> **Ngày:** 05/11/2026. Đọc từ `main` (đã gồm SePay `9c4ed1d`, admin_read `d75f8de`, plan `29a5b81`).
> **Nguồn đã đọc:** [ESCROW_VERIFIED_WORKFLOW_PLAN.md](../../ESCROW_VERIFIED_WORKFLOW_PLAN.md), [plan SePay 29/10](../superpowers/plans/2026-10-29-thanh-toan-vietqr-sepay.md), [ADR-037](../decisions/037-sepay-bank-transfer-provider.md), [HANDOVER escrow](../../services/escrow-service/HANDOVER.md), [HANDOVER dispute](../../services/dispute-service/HANDOVER.md), [PROJECT_ROADMAP.md](../../PROJECT_ROADMAP.md), code `services/escrow-service` (state, hashchain, merkle, money, settle, payout, funding, migrations 0001–0012, worker), `dispute-service` (case_usecase, migration 0001), `asset-service` `commerce_usecase.go`, `contracts/AssetRegistry.sol`.
> **Phạm vi P0:** chỉ đọc và viết báo cáo. Không file code nào bị sửa.

---

## Kết luận ngắn

1. **Khoảng 60–70% plan đã có trong M05/M06**, dưới tên khác: state machine một hàm `transition()`, hash chain theo đơn, ledger kép có trigger cân + append-only, outbox, row lock chống race confirm/dispute/auto-complete, holdback (= reserve), clawback, refund không vượt payment, dispute-service có seller offer fix + quyết định four-eyes + appeal, Merkle anchoring + proof public + `verify_proof.py`, SePay Test mode với lọc trùng.
2. **Plan có 6 chỗ sai hoặc mâu thuẫn với quy tắc đã chốt** (mục 3.1). Nếu code đúng theo chữ của plan sẽ phá nguyên tắc HANDOVER (tiền `int64`, anchor chặn luồng tiền, lưu payload webhook chưa xác thực) hoặc tự mâu thuẫn (S3 ↔ S9).
3. **Đề xuất: mở rộng M05/M06, không viết lại.** Giữ tên trạng thái hiện có, chỉ thêm phần thật sự thiếu: `EscrowProvider` + sandbox có fault injection + reconcile, tua giờ demo, chữ ký EIP-712 cho quyết định, khiếu nại sau giải ngân, (tuỳ owner) chế độ kiểm tra trước khi cấp quyền tải, script demo S1–S10.
4. **Có một bẫy migration thật** cho plan SePay Phần 3–5: số `0008–0011` đã nằm dưới `0012` đang chạy, golang-migrate sẽ bỏ qua (mục 4, R1).
5. **10 câu hỏi cần owner quyết** trước P1 (mục 6). Mỗi câu có đề xuất mặc định.

---

## 1. Hiện trạng từng thành phần

| Thành phần plan | Đã có ở đâu | Mức độ | Test hiện có |
|---|---|---|---|
| State machine + một hàm chuyển trạng thái | `escrow-service/internal/usecase/state.go` (`edges`, `transition()` là nơi duy nhất ghi `orders.status`, ghi event cùng transaction) | Đủ cho 8 trạng thái: `AWAITING_PAYMENT, EXPIRED, CANCELLED, CLAIM_WINDOW, DISPUTED, COMPLETED, REFUND_PENDING, REFUNDED` | `state_test.go`, integration |
| Khoá chống race | `repository/store.go:102` `LockOrder … FOR UPDATE`; `settle_usecase.go` `Dispute` kiểm `CLAIM_WINDOW` + `ClaimWindowEndsAt`; `AutoCompleteDue` khoá lại và kiểm lại trạng thái | Đủ cho S4 về mặt thiết kế | "spec test 21" (worker song song); **chưa có** test 100 lần dispute ↔ auto-complete |
| Hash chain event | `hashchain.go`: **SHA-256**, chain **theo từng đơn** (`seq` theo order), canonical JSON cố định; `order_events` append-only (trigger) | Đủ | `hashchain_test.go` |
| Ledger kép | `ledger_entries` (9 account cố định), trigger deferred cân theo `(txn_group, currency)`, append-only; `money.go` chia phí/holdback bằng `*big.Int` | Đủ | `money_test.go`, integration |
| Outbox | `escrow.outbox` + relay `FOR UPDATE SKIP LOCKED` | Đủ | có |
| Webhook + lọc trùng | `provider/sepay.go` (HMAC, ±300 s, bỏ tiền ra), `funding_usecase.go` `Fund()` idempotent theo `UNIQUE(provider, provider_txn_id)`; match `matched/amount_mismatch/wrong_sender/late/duplicate/unmatched` | Đủ cho S6, S10 | provider 100%, E2E 85/85 |
| Hết hạn, tiền muộn | worker expiry; `EXPIRED → CLAIM_WINDOW` khi tiền muộn chấp nhận được (ADR-004 P7) | Đủ | E2E |
| Reserve / holdback | `claim_window_policy` (holdback bps + ngày theo mức kiểm định), `holdbacks` HELD→RELEASED/CLAWED_BACK, `ReleaseDueHoldbacks` 5', risk tier 30% | Đủ (tên khác) | payout integration |
| Clawback | `payout_usecase.go` `clawback()`: holdback trước, `reserve_fund` sau; dùng cho admin và violation | Có; **chưa có** khiếu nại do buyer mở sau hoàn tất, chưa có số dư âm chặn rút | integration |
| Giải ngân / hoàn tiền | `payouts` SCHEDULED→PAID, `refunds` REQUESTED→REFUNDED, đều do admin chuyển tay rồi `mark-executed` (HANDOVER nguyên tắc 1) | Thủ công. **Không có** provider, idempotency key, reconcile, fault injection | integration, E2E |
| Dispute | dispute-service: mở case từ `escrow.disputed`; seller `accept_refund / offer (fix) / contest`; im lặng 72h → ANALYZING; staff claim/decide + four-eyes; appeal; `dispute.resolved` đúng một lần | Đủ cho S2. Outcome chỉ `favor_buyer/favor_seller` (**split hoãn, ADR-006 Q5**). Offer fix không có upload bản sửa | E2E 137/137 |
| Chữ ký arbiter EIP-712 | Không có | Mới | — |
| Merkle + anchor | `merkle.go` (lá `SHA-256(0x00‖h)`, nút `SHA-256(0x01‖l‖r)`, nút lẻ đẩy lên), `anchor_usecase.go`, blockchain-service gửi **self-transfer data=root** (không có contract); `GET /orders/:id/proof` public; `scripts/verify_proof.py` | Đủ cho "proof verify OK" (S1). S8 cần script sửa DB + báo đúng event | `merkle_test.go`, anchor integration, E2E |
| `EvidenceAnchor.sol` | Không có. `contracts/` chỉ có `AssetRegistry.sol` | Mới (nếu chọn, D7) | — |
| Seller ký hash | `AssetRegistry.register()` EIP-712 `ATTESTATION_TYPEHASH`, seller tự ký; `verifyOwnership(assetId, contentHash)` | Có | `AssetRegistry.test.js` |
| Giao hàng | asset-service: `GrantFromPayment` khi `payment.completed` → **buyer tải bản rõ ngay ở `CLAIM_WINDOW`**; link 5'/3 lần; server giải mã khi gửi; `RevokeFromRefund` thu hồi | Khác hẳn plan §9 (plan: chỉ xem bản kiểm tra tới khi RELEASED) | E2E p6 28/28 |
| Clock | Mỗi usecase có `now func() time.Time` tiêm được | Đủ cho unit test; **không có** tua giờ dùng chung cho service + worker | — |
| Banner sandbox, trang verify, timeline UI | `GET /orders/:id/timeline` có API; web chỉ có CheckoutPanel + MyOrdersView | UI mới | — |

---

## 2. Bảng ánh xạ plan ↔ code

Ký hiệu: **R** tái sử dụng nguyên trạng · **M** mở rộng · **N** mới · **X** xung đột (xem 3).

| Plan | Code | Loại | Ghi chú |
|---|---|---|---|
| `escrow_orders` | `escrow.orders` | R/M | Giữ. Thêm cột chỉ khi thêm trạng thái mới |
| `escrow_events` (chain toàn cục, keccak) | `escrow.order_events` (chain theo đơn, SHA-256) | **X** → R | 3.1-E2 |
| `payment_webhook_inbox` (lưu raw payload, cả request sai chữ ký) | `escrow.payments` UNIQUE + log từ chối D16 | **X** → R | 3.1-E5 |
| `provider_operations` | không có | N | Bảng mới duy nhất cần thiết cho P4–P5 của plan |
| `outbox` | `escrow.outbox` | R | |
| `ledger_accounts/entries` | `ledger_entries` (account là CHECK cố định) | R/M | Thêm account nếu cần (`seller_debt` cho S7) bằng migration đổi CHECK |
| `disputes / evidence / decisions` | schema `dispute` (case, evidence mã hoá + ClamAV, decisions append-only) | R/M | Thêm cột chữ ký EIP-712 vào `decisions` |
| `anchor_batches` | `escrow.anchor_batches/anchor_leaves` | R | `from_seq/to_seq` không áp dụng (chain theo đơn) |
| `deliveries` (key_ref, license_status) | asset-service `entitlements` (`revoked_at`), file sealed trên MinIO | R/M | 3.1-E10 |
| `Transition(ctx, id, event, expectedFrom)` | `transition(ctx, tx, o, to, actor, evidence, now)` dưới `LockOrder` | R | Khoá bi quan thay cho cột `version`; không cần thêm optimistic lock |
| `PaymentEventSource.ParseWebhook` | `provider.SePay.Parse`, `Sandbox.Parse` + `switch` (ADR-037 D7) | R | Không tách interface (D7) |
| `EscrowProvider` (Hold/Release/Refund/ReleaseReserve/GetOperation) | không có | N | Đề xuất bỏ `Hold` (6-Q4) |
| `SandboxEscrowProvider` + fault injection | không có | N | |
| `LicensedEscrowProvider` stub | không có | N | Vài dòng |
| Timer worker 10 s `SKIP LOCKED` | `escrow-worker` `every()`: expiry, auto-complete 1', holdback 5', anchor | R | Không cần viết lại |
| `Clock` interface + `CLOCK_OFFSET` | `now func() time.Time` | M | Offset phải dùng chung giữa 2 process → lưu DB/Redis, chỉ dev/test |
| Trạng thái `DELIVERED` | `CLAIM_WINDOW` | R (đổi nhãn UI) | |
| `RELEASE_PENDING / RELEASED / RECONCILE_REQUIRED` | đơn `COMPLETED` + `payouts` SCHEDULED/PAID | M | Đặt trạng thái giải ngân vào `provider_operations`/`payouts`, không vào đơn (3.2) |
| `REFUND_PENDING / REFUNDED` | có | R | |
| `AMOUNT_MISMATCH` | `payments.match_status = amount_mismatch` + refund REQUESTED, đơn giữ `AWAITING_PAYMENT` | R | 3.1-E8 |
| `REVISION_REQUESTED` | dispute-service `offer` fix (không upload) | M/X | 3.1-E9 |
| `PARTIALLY_REFUNDED` | không có (split hoãn) | N | 6-Q6 |
| `POST_RELEASE_CLAIM` | không có (chỉ clawback admin/violation) | N | Cần loại case mới ở dispute-service |
| `CLOSED` | holdback RELEASED | R | Suy ra, không cần trạng thái đơn mới |
| API `/escrow/orders…` | `/orders…`, `/me/orders`, `/admin/…` | R | Giữ đường dẫn hiện có; web và gateway đang dùng |
| `/disputes/{id}/decision` | `/staff/cases/:no/decide` | M | Thêm trường chữ ký |
| `/evidence/orders/{id}/proof` | `GET /orders/:id/proof` | R | |
| `/admin/sandbox/faults`, `/admin/sandbox/clock` | không có | N | Chỉ khi `APP_ENV` ∈ {development, test}, cùng allow-list D8 |
| Script `run.sh` | E2E Python stdlib (`asset-service/test/e2e`) | M | 3.1-E17 |

---

## 3. Xung đột và đề xuất xử lý

### 3.1 Chỗ plan sai hoặc tự mâu thuẫn

| # | Plan nói | Vấn đề | Đề xuất |
|---|---|---|---|
| **E1** | N7: tiền là `int64` VND | Phá HANDOVER nguyên tắc 4 (`NUMERIC(78,0)` + `*big.Int`, dùng chung cho VND và wei). Mục đích của N7 (không float) đã đạt | Giữ `*big.Int`. Sửa N7 trong 01_DESIGN |
| **E2** | Hash chain **toàn cục** (`bigserial`, `prev_hash` của event trước bất kỳ), anchor đòi `fromSeq = toSeq_trước + 1` | Mọi giao dịch tranh nhau một "đầu chain" → tuần tự hoá toàn hệ thống. Hiện escrow, dispute, job mỗi nơi một chain theo đối tượng, cùng một anchor key; ràng buộc seq liên tục không áp được cho 3 nguồn | Giữ chain theo đơn. Bỏ ràng buộc `fromSeq/toSeq` |
| **E3** | Merkle kiểu OpenZeppelin sorted pairs, keccak | Merkle hiện có tách miền lá/nút (0x00/0x01), không nhân đôi nút lẻ, đã có `verify_proof.py` và proof đã neo. Đổi thuật toán làm proof cũ không verify được. Plan tự cho phép giữ hàm hash của repo (D8) | Giữ SHA-256 + Merkle hiện có (D8 = sha256). Chỉ cần `MerkleProof.verify` on-chain nếu chọn contract có verify; mà verify off-chain đã đủ |
| **E4** | D6: anchor-before-release, chờ `CONFIRMED` rồi mới giải ngân | Phá HANDOVER nguyên tắc 7 ("lỗi anchor không bao giờ chặn luồng tiền"); Fuji/RPC chậm là treo giải ngân | Mặc định **tắt**. Nếu owner muốn demo, chỉ bật ở sandbox và có timeout: hết hạn thì giải ngân, ghi event `anchor_skipped` |
| **E5** | Inbox lưu `raw_payload` + `signature_ok`, kể cả request sai chữ ký | Ngược ADR-037 D12 (không lưu toàn bộ payload), D16 (không lưu request chưa xác thực), quy tắc log (không lưu `content`, tên người trả) | Giữ `payments` + UNIQUE; làm D15/D16 của plan SePay Phần 3 |
| **E6** | `EXPIRED` là terminal | Tiền tới sau hạn sẽ không có chỗ ghi. Code hiện có nhận tiền muộn (P7) hoặc tạo refund | Giữ `EXPIRED → CLAIM_WINDOW` (tiền muộn) |
| E7 | Không có `CANCELLED` | Buyer huỷ đơn chưa trả đang có | Giữ |
| **E8** | `AMOUNT_MISMATCH` → admin "chấp nhận" → `FUNDED` | Chấp nhận số tiền khác giá phá nguyên tắc 3 (giá lấy từ snapshot) và lệch split phí/holdback đã chụp | Chỉ hoàn tiền (luồng hiện có). Không thêm cạnh "chấp nhận" |
| **E9** | S3: seller nộp bản sửa có hash mới đã ký; S9: artifact khác hash đã ký trong AssetRegistry thì chặn | Bản sửa luôn có hash khác hash đã đăng ký → theo S9 mọi bản sửa đều bị chặn, trừ khi seller **đăng ký lại on-chain** (ký + trả gas) cho mỗi bản sửa | Chọn một (6-Q5). Đề xuất: bản sửa = phiên bản mới của asset, seller ký lại EIP-712 (`register` asset mới hoặc chữ ký off-chain theo domain AssetRegistry); S9 kiểm hash tải lên ↔ hash seller ký cho **phiên bản đó** |
| E10 | "Cấp khoá giải mã cho buyer khi RELEASED" | Thiết kế hiện tại tốt hơn: khoá không bao giờ rời server, server giải mã khi gửi. Đưa khoá cho buyer không thêm gì | "Cấp khoá" = bật entitlement; "thu hồi" = `revoked_at` (đã có) |
| E11 | `RELEASE_PENDING/RECONCILE_REQUIRED` là trạng thái đơn | Hiện đơn `COMPLETED` rồi payout là thực thể riêng (main + holdback, có thể nhiều lần). Đưa trạng thái giải ngân vào đơn sẽ trộn hai vòng đời, và holdback giải ngân sau 30 ngày cũng cần RECONCILE riêng | Trạng thái giải ngân nằm ở `provider_operations` (gắn `payout_id`/`refund_id`). Đơn chỉ biết `COMPLETED/REFUNDED` |
| E12 | `PARTIALLY_REFUNDED → RELEASE_PENDING (phần còn lại)` | Không nói phần còn lại chia phí/holdback thế nào; buyer có giữ license không | Nếu làm split (6-Q6): phần còn lại chia theo bps đã chụp; buyer giữ license; ghi rõ trong 01_DESIGN |
| E13 | `POST_RELEASE_CLAIM` → arbiter quyết | dispute-service chỉ mở case từ `escrow.disputed` của đơn `CLAIM_WINDOW`. Khiếu nại sau hoàn tất cần loại case mới, event mới, kết quả là clawback (không phải refund từ escrow đang giữ) | Thêm kind `post_release` ở dispute-service; kết quả favor_buyer → escrow chạy `clawback()` có sẵn + refund |
| E14 | Domain EIP-712 arbiter: `verifyingContract = EvidenceAnchor` | Gắn chữ ký vào contract có thể không tồn tại (D7) | Domain `Prova Dispute`/`1`/chainId 43113, không có `verifyingContract` nếu bỏ contract |
| E15 | Tách `arbiter` khỏi `admin` | dispute-service đã có staff (moderator/admin) + four-eyes + "người quyết không xét appeal" | arbiter = staff ký quyết định; allowlist = địa chỉ ví đã link của staff. Không thêm role mới nếu owner đồng ý |
| E16 | E2E bằng Playwright | Repo không có Playwright (ROADMAP §3); thêm là dependency mới | Hỏi (6-Q9). Mặc định: E2E API bằng Python + kiểm UI bằng tay |
| E17 | `scripts/escrow-demo/run.sh` | Máy owner chạy `make` qua cmd.exe; E2E repo là Python stdlib | Viết `scripts/escrow_demo.py S1..S10` (stdlib) |
| E18 | N2: Prova không bao giờ giữ tiền | Với SePay Test mode, tiền (ảo) vẫn về STK Prova = mô hình C. `SandboxEscrowProvider` chỉ là seam đặt tên | Ghi trung thực trong REPORT_NOTES: seam đã có, mô hình A cần đối tác được cấp phép; hiện chạy mô hình C trên tiền ảo |
| E19 | N3: không dùng crypto làm phương tiện thanh toán | Rail ví AVAX demo đang có theo ADR-011 | Workflow này chỉ áp cho `FIAT_QR`; rail ví giữ nguyên, tắt trong kịch bản demo (6-Q3) |

### 3.2 Đề xuất cấu trúc trạng thái (thay §4.1 của plan)

```
AWAITING_PAYMENT ─tiền đúng─▶ CLAIM_WINDOW (= DELIVERED, đang kiểm tra)
      │ hết hạn ▶ EXPIRED ─tiền muộn─▶ CLAIM_WINDOW        │ huỷ ▶ CANCELLED
CLAIM_WINDOW ─accept | hết window─▶ COMPLETED ──▶ provider_operations RELEASE (main)
             ─dispute─▶ DISPUTED ─favor_seller─▶ COMPLETED          │ SUCCEEDED/UNKNOWN→reconcile
                                 ─favor_buyer─▶ REFUND_PENDING ─provider REFUND─▶ REFUNDED
                                 ─(Q6) split─▶ REFUND_PENDING(partial) ─▶ COMPLETED (phần còn lại)
                                 ─withdraw─▶ CLAIM_WINDOW
COMPLETED ─(Q7) claim trong claim_window─▶ case post_release ─favor_buyer─▶ clawback (holdback → reserve → nợ seller)
holdback hết hạn ─▶ provider_operations RELEASE_RESERVE  (CLOSED = suy ra, không lưu)
```

Lợi ích: không đổi tên trạng thái nào. Nếu đổi tên, phải sửa cùng lúc `apps/web/lib/orders.ts`, view `research_dataset`, view `admin_read.*`, contract event với dispute-service và asset-service, `e2e_escrow.py` (85 check) và `e2e_dispute.py` (137 check).

### 3.3 Xung đột với plan SePay đang dở

| Plan SePay | Verified escrow | Đề xuất |
|---|---|---|
| Phần 3 S1 `provider_ref` + D15 + D16 | Reconcile cần `provider_ref` | Làm S1 **trước** P2 của plan này |
| Phần 4 S2: refund REQUESTED → APPROVED (four-eyes ≥ 2.000.000) → EXECUTING → REFUNDED, admin chuyển tay | Refund đi qua `EscrowProvider` có idempotency + reconcile | Gộp: four-eyes giữ nguyên ở bước duyệt; bước "EXECUTING → REFUNDED" do provider làm (sandbox tự động, manual = hành vi hiện tại). Viết lại Phần 4 trong 01_DESIGN, không code hai lần |
| Phần 5 S3 mã hoá `description_raw` | Không liên quan | Độc lập, làm khi nào cũng được |
| Checkpoint 2B (UAT TT1–TT16, E2/E4/E6/E8) chưa duyệt | Plan này dựa vào SePay | Owner chốt 2B trước, hoặc ghi rõ là chạy song song |

---

## 4. Rủi ro kỹ thuật

| # | Rủi ro | Mức | Giảm thiểu |
|---|---|---|---|
| **R1** | **Số migration:** plan SePay dành `0008–0011`, nhưng escrow đã có `0012_admin_read`. DB ở version 12 thì `migrate up` chỉ áp version > 12, nên `0008` **không bao giờ chạy** trên DB đã migrate (chỉ chạy trên DB mới) | Cao | Mọi migration mới của escrow đánh số từ `0013`. Sửa plan SePay mục Phần 3–5 |
| R2 | Sửa 3 module đã đóng (M03, M05, M06): hồi quy | Cao | Mỗi phase chạy lại `e2e_escrow`, `e2e_dispute`, `e2e_p6`; đọc HANDOVER trước khi sửa |
| R3 | Endpoint fault/clock lọt ra staging/production | Cao | Cùng allow-list `APP_ENV` ∈ {development, test} như `/dev/simulate-payment` (D8); test 404 ở staging/production/rỗng |
| R4 | Tua giờ: service và worker là 2 process; offset trong RAM sẽ lệch | Trung bình | Offset lưu một chỗ (bảng `escrow.sandbox_clock` hoặc Redis), đọc qua `now()` |
| R5 | Viewer source code trên web (nếu Q8 = có): XSS, file lớn, zip bomb | Trung bình | Chỉ trả text đã escape, giới hạn kích thước/số file, tái dùng `go-filescan`; không render HTML/Markdown |
| R6 | Đổi thời điểm cấp quyền tải (Q8) làm hỏng luồng TT5 đã UAT và E2E p6 | Trung bình | Cờ cấu hình; sửa E2E cùng lúc |
| R7 | Arbiter cần ví để ký EIP-712; staff có thể chưa link ví | Thấp | Dùng ví Privy đã có (ADR-010); allowlist theo địa chỉ ví đã link |
| R8 | Test race 100 lần chạy trong container Go, có `-race` (cần CGO) | Thấp | `golang:1.26` (không alpine) hoặc cài gcc trong alpine |
| R9 | RAM 6 GB WSL | Thấp | Không thêm service mới; mọi module nằm trong escrow-service/dispute-service hiện có |
| R10 | Plan bị đọc như "Prova không giữ tiền" trước hội đồng | Pháp lý | REPORT_NOTES ghi đúng: mô hình C trên tiền ảo; seam cho mô hình A |

---

## 5. Plan thực thi đề xuất (thay §13 P1–P12)

Thứ tự đổi so với plan gốc: làm **test chứng minh những gì đã có** trước (rẻ, không schema), rồi mới thêm phần mới. Mỗi phase dừng chờ `OK P<n>`.

| Phase | Nội dung | Phụ thuộc | Migration | Kịch bản | Ước lượng |
|---|---|---|---|---|---|
| **P1** | `01_DESIGN.md` + ADR-038 (Proposed): bảng trạng thái mục 3.2 dạng Go table dùng chung code/test, trả lời Q1–Q10, sửa plan SePay Phần 3–5 (R1, 3.3) | Owner trả lời mục 6 | — | — | 0,5 ngày |
| **P2** | Test cho thứ đã có: S4 (dispute ↔ auto-complete, 100 vòng song song, `-race`), S6 (7 lần, đảo thứ tự, cả `sandbox` và `sepay`), S10, bất biến "refund + payout ≤ amount", ledger cân theo mọi `txn_group` | P1 | — | S4, S6, S10 | 1 ngày |
| **P3** | SePay Phần 3 (S1 `provider_ref` + D15 + D16) nếu owner cho làm ở đây | Checkpoint 2B | `0013` | — | 1 ngày |
| **P4** | `EscrowProvider` (Release, Refund, ReleaseReserve, GetOperation) + `provider_operations` (idempotency key UNIQUE) + `SandboxEscrowProvider` (ledger `sandbox`, fault modes) + `ManualProvider` (= hành vi mark-executed hiện tại) + `LicensedEscrowProvider` stub; `ESCROW_PROVIDER=sandbox|manual|licensed`; endpoint fault (dev/test) | P1, P3 | `0014` | idempotency, từng fault | 2 ngày |
| **P5** | Executor payout/refund qua provider + reconcile job (UNKNOWN/PENDING quá hạn → `GetOperation` → chốt hoặc retry cùng key, tối đa N lần rồi cờ admin) + four-eyes refund (gộp S2) + tua giờ dùng chung | P4 | `0015` | S1 backend, S5 | 2–3 ngày |
| **P6** | dispute-service: chữ ký EIP-712 cho quyết định (verify + allowlist + nonce + deadline, lưu vào `decisions`, hash vào `case_events`); (Q6) split; (Q5) bản sửa có hash ký mới | P1 | dispute `0007+` | S2, S3, chữ ký sai/hết hạn/nonce lặp/ngoài allowlist | 2–3 ngày |
| **P7** | (Q7) Khiếu nại sau hoàn tất: case kind `post_release`, clawback holdback → reserve → `seller_debt`, payout bị chặn khi nợ > 0 | P5, P6 | escrow + dispute | S7 | 2 ngày |
| **P8** | Anchoring: script S8 (sửa một dòng trong DB demo riêng bằng cách tắt trigger trong session superuser) + `verify_proof.py` báo đúng event/batch lệch; (Q2) `EvidenceAnchor.sol` + Hardhat test nếu chọn | P2 | — | S8, proof S1 | 1 ngày (+1,5 nếu có contract) |
| **P9** | (Q8) Giao hàng: cấp entitlement ở `escrow.completed` thay vì `payment.completed` (cờ), viewer read-only trong window; S9 | P1 | asset `0008+` | S9 | 2–4 ngày |
| **P10** | Web: timeline đơn, countdown, nút theo trạng thái, trang staff ký quyết định, trang verify, banner sandbox (N5), bảng fault/clock (dev/test) | P5–P9 | — | UAT | 3 ngày |
| **P11** | `scripts/escrow_demo.py S1..S10` + mục E2E mới + CI | P10 | — | S1–S10 | 1–2 ngày |
| **P12** | `REPORT_NOTES.md` | P11 | — | — | 0,5 ngày |

Tổng ước lượng: **~19–25 ngày công** nếu chọn đủ Q5–Q8; **~10–12 ngày** nếu bỏ Q5, Q6, Q8 (giữ giao hàng và dispute như hiện tại).

---

## 6. Câu hỏi cần owner quyết trước P1

| # | Câu hỏi | Đề xuất mặc định |
|---|---|---|
| Q1 | Giữ tên trạng thái hiện có (mục 3.2) hay đổi sang 16 trạng thái của plan? | **Giữ**, chỉ đổi nhãn hiển thị (`CLAIM_WINDOW` hiện "Đang kiểm tra") |
| Q2 | D7: viết `EvidenceAnchor.sol` hay giữ self-transfer `data=root`? | **Giữ self-transfer** (đã verify được trên explorer, không thêm contract cần audit). Viết contract chỉ nếu hội đồng cần event có index |
| Q3 | Workflow chỉ áp cho `FIAT_QR`, rail ví giữ nguyên ngoài phạm vi? | **Có** |
| Q4 | Bỏ `Hold` khỏi `EscrowProvider` (tiền đã "giữ" khi `Fund()` ghi ledger)? | **Bỏ**; thêm khi có đối tác thật |
| Q5 | Bản sửa trong dispute: seller upload bản mới + ký lại hash (S3 + S9), hay giữ offer fix không upload như hiện tại? | Giữ hiện tại cho demo; làm S3/S9 chỉ nếu hội đồng cần thấy "hash bản sửa" |
| Q6 | Hoàn tiền một phần (gỡ ADR-006 Q5 "hoãn split")? | **Hoãn**; S2 chạy với hoàn toàn phần |
| Q7 | Khiếu nại sau hoàn tất do buyer mở (S7)? | **Có** (clawback đã có, chỉ thiếu cửa vào) |
| Q8 | Đổi giao hàng: buyer chỉ xem bản kiểm tra tới khi `COMPLETED`, rồi mới tải? | Hỏi owner; đây là thay đổi sản phẩm lớn nhất (M03 + UAT TT5) |
| Q9 | Thêm Playwright (dependency mới)? | **Không**; E2E API Python + UAT tay |
| Q10 | D6 anchor-before-release? | **Tắt** (HANDOVER nguyên tắc 7); nếu bật thì chỉ sandbox, có timeout |

Các giá trị D1–D4 của plan (72h, 2 lần sửa, 48h, 10%/30 ngày) **không đặt mới**: map vào `claim_window_policy` (window + holdback theo mức kiểm định) và `ResponseWindow` 72h của dispute-service. Đổi số chỉ là đổi dữ liệu policy, không cần code.

---

## 7. Self-review

Self-review, không dùng subagent. Đã kiểm lại: mọi tên file/hàm trích ở trên tồn tại trên `main` lúc đọc; số migration (`0001–0007`, `0012`); hash là SHA-256 trong `hashchain.go` và `merkle.go`; dispute outcome chỉ `favor_buyer/favor_seller` (`dispute` migration 0001 dòng 6, 153); entitlement cấp ở `GrantFromPayment` (`commerce_usecase.go:135`). **Chưa kiểm**: số lần sửa tối đa của offer fix ở dispute-service, và staff hiện có ví link hay không (R7).
