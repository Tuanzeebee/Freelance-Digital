# P1 — Thiết kế: Verified Escrow Workflow (bản chốt để code)

> **Đối tượng:** owner duyệt; AI agent dùng file này làm nguồn sự thật cho P2–P11. Khi file này lệch với [ESCROW_VERIFIED_WORKFLOW_PLAN.md](../../ESCROW_VERIFIED_WORKFLOW_PLAN.md), file này thắng; khi lệch với code, xem lại [00_GAP_REPORT.md](00_GAP_REPORT.md) rồi hỏi.
> **Ngày:** 05/11/2026 · **Nhánh:** `feature/escrow` (từ `main` `026bae9`) · **ADR:** [ADR-038](../decisions/038-verified-escrow-workflow.md) (Proposed).
> **Nguyên tắc chung:** mở rộng M05/M06 (và M03 ở phase cuối), không viết lại; tôn trọng 8 nguyên tắc HANDOVER escrow §1 và 8 nguyên tắc HANDOVER dispute §1.

---

## 1. Quyết định của owner (05/11/2026)

| # | Quyết định | Áp dụng ở |
|---|---|---|
| Q1 | Giữ tên trạng thái hiện có; có bảng đối chiếu tên (mục 2) | toàn bộ |
| Q2 | Giữ anchor self-transfer `data=root`; `EvidenceAnchor.sol` vào backlog | P7, [backlog](../backlog/2026-11-05-evidence-anchor-contract.md) |
| Q3 | Workflow chỉ áp cho `FIAT_QR`; rail ví giữ nguyên, ngoài phạm vi | toàn bộ |
| Q4 | Bỏ `Hold`. ADR-038 ghi: SePay/sandbox chỉ cho demo; production cần provider có giấy phép giữ tiền, khi đó xem lại `Hold` | P3, ADR-038 |
| Q5 | Giữ offer fix hiện tại (không upload); chốt S3/S9 ở mục 8 | P5, P7 |
| Q6 | Hoãn hoàn tiền một phần do staff chọn số tiền | — |
| Q7 | Có khiếu nại sau hoàn tất, trong cửa sổ N ngày (7–14), tối đa bằng holdback | P6 |
| Q8 | Có, bản tối thiểu: code + slide, xem chỉ đọc có watermark, tải sau khi hoàn tất; phase cuối, cắt được | P10 |
| Q9 | Không Playwright | P9 |
| Q10 | Tắt anchor-before-release; thêm cảnh báo khi anchor chậm | P7 |

---

## 2. Bảng đối chiếu tên (plan ↔ code)

Tên bên phải là tên duy nhất được dùng trong code, API, event và test. Tên bên trái chỉ xuất hiện trong tài liệu báo cáo.

| Plan | Code | Ghi chú |
|---|---|---|
| `CREATED` / `AWAITING_PAYMENT` | `AWAITING_PAYMENT` | Đơn tạo ra là có QR luôn |
| `FUNDED` + `DELIVERED` | `CLAIM_WINDOW` | UI hiện "Đang kiểm tra" |
| `EXPIRED` | `EXPIRED` | Không terminal: tiền muộn → `CLAIM_WINDOW` (ADR-004 P7) |
| — | `CANCELLED` | Buyer huỷ đơn chưa trả |
| `AMOUNT_MISMATCH` | `payments.match_status = amount_mismatch` + refund `REQUESTED` | Đơn giữ `AWAITING_PAYMENT`; không có cạnh "chấp nhận" |
| `DISPUTED` | `DISPUTED` | |
| `REVISION_REQUESTED` | case dispute `NEGOTIATING` (offer fix) | Tối đa 1 lần/case |
| `RELEASE_PENDING` / `RELEASED` | đơn `COMPLETED` + `payouts` (`main`) + `provider_operations` | Trạng thái giải ngân nằm ở operation, không ở đơn |
| `RECONCILE_REQUIRED` | `provider_operations.status = UNKNOWN` | |
| `REFUND_PENDING` / `REFUNDED` | `REFUND_PENDING` / `REFUNDED` | |
| `PARTIALLY_REFUNDED` | — | Hoãn (Q6) |
| `POST_RELEASE_CLAIM` | `post_release_claims.status = OPEN` + case `post_release` | Đơn giữ `COMPLETED` |
| `CLOSED` | holdback `RELEASED` | Suy ra, không lưu trên đơn |
| reserve (`reserve_pct`, `reserve_hold_days`) | holdback (`claim_window_policy.holdback_bps`, `holdback_days`) | Hiện 10%, 30 ngày |
| `inspection_window` | `claim_window_policy.claim_window_days` | 7 / 5 / 3 ngày theo mức kiểm định |
| `dispute_response_deadline` | dispute-service `RESPONSE_WINDOW` | 72h |
| `escrow_events` | `escrow.order_events` | chain SHA-256 theo đơn |
| `payment_webhook_inbox` | `escrow.payments` UNIQUE `(provider, provider_txn_id)` | |
| `ledger_accounts` | CHECK `ledger_entries.account` | 9 account cố định |
| `disputes` / `dispute_decisions` | `dispute.cases` / `dispute.decisions` | |
| `anchor_batches` | `escrow.anchor_batches` + `anchor_leaves` | |
| `deliveries`, `license_status` | asset-service `entitlements` (`revoked_at`) | |
| `Transition()` | `usecase.transition()` dưới `LockOrder … FOR UPDATE` | |
| arbiter | staff dispute-service (moderator/admin) ký EIP-712 | |
| `/admin/sandbox/clock`, `/admin/sandbox/faults` | `POST /dev/clock`, `POST /dev/faults` | Cùng allow-list với `/dev/simulate-payment` |

---

## 3. State machine đơn hàng

**Không thêm trạng thái mới.** Bảng `edges` trong `services/escrow-service/internal/usecase/state.go` là bảng cuối cùng, dùng chung cho code và `state_test.go`:

```
AWAITING_PAYMENT → CLAIM_WINDOW | EXPIRED | CANCELLED
EXPIRED          → CLAIM_WINDOW                       (tiền muộn)
CLAIM_WINDOW     → COMPLETED | DISPUTED
DISPUTED         → COMPLETED | REFUND_PENDING | CLAIM_WINDOW   (favor_seller | favor_buyer | rút)
REFUND_PENDING   → REFUNDED
```

Thay đổi duy nhất về hành vi: `POST /orders/:id/dispute` trên đơn `COMPLETED` còn trong cửa sổ khiếu nại trả **409 `USE_POST_RELEASE_CLAIM`** thay vì `INVALID_STATE` chung, để web hướng buyer sang khiếu nại sau hoàn tất (lõi S4). Hết cửa sổ thì giữ lỗi cũ.

Sự kiện không đổi trạng thái (mở/đóng khiếu nại sau hoàn tất) ghi vào `order_events` với `from_status = to_status = COMPLETED` và `evidence_hash` = SHA-256 của payload canonical. Hàm mới `appendNote()` gọi `appendEvent()` có sẵn; `transition()` vẫn là nơi duy nhất ghi `orders.status`. P6 kiểm trước rằng không có CHECK/trigger nào chặn `from = to`.

---

## 4. Giải ngân và hoàn tiền qua provider

### 4.1 Interface

```go
// internal/provider/escrow.go
type OpKind string // "payout" | "refund"

type Op struct {
    Key      string    // idempotency key, xem 4.3
    Kind     OpKind
    OrderID  uuid.UUID
    Amount   *big.Int
    Currency entity.Currency // chỉ VND (Q3)
}

type OpStatus string // SUCCEEDED | FAILED | UNKNOWN

type OpResult struct {
    Status      OpStatus
    ProviderRef string
}

var (
    ErrProviderNotConfigured = errors.New("provider: escrow provider not configured")
    ErrRetryable             = errors.New("provider: temporary failure")      // 5xx
    ErrRejected              = errors.New("provider: rejected permanently")  // 4xx
)

type EscrowProvider interface {
    Execute(ctx context.Context, op Op) (OpResult, error) // gọi lặp cùng Key → cùng kết quả, không làm lần hai
    Lookup(ctx context.Context, key string) (OpResult, bool, error) // bool = provider có biết Key này không
}
```

Plan gốc có 5 method (`Hold`, `Release`, `Refund`, `ReleaseReserve`, `GetOperation`). Ở đây còn 2: `Hold` bỏ (Q4); `Release`/`ReleaseReserve`/`Refund` khác nhau chỉ ở loại tiền ra, nên gộp thành `Execute` với `Kind` (payout main và payout holdback đều là `payout`, phân biệt bằng `payouts.kind`).

### 4.2 Ba chế độ, `ESCROW_PROVIDER`

| Giá trị | Hành vi | Được phép ở |
|---|---|---|
| `manual` (**mặc định trong code**) | Không chạy executor. Admin chuyển tay rồi `mark-executed` như hiện nay | mọi môi trường |
| `sandbox` | Executor gọi `SandboxEscrowProvider`; tiền không đi đâu cả, chỉ ghi `sandbox_operations` | chỉ `APP_ENV` ∈ {`development`, `test`}; `config.Load` từ chối ở môi trường khác |
| `licensed` | `LicensedEscrowProvider`: mọi method trả `ErrProviderNotConfigured`; executor ghi operation `FAILED` + metric | mọi môi trường (stub) |

**Lệch so với plan N6 (mặc định `sandbox`):** sandbox đánh dấu payout `PAID` mà không có tiền nào chuyển. Để mặc định trong code là `sandbox` thì một môi trường quên đặt biến sẽ báo đã trả seller trong khi chưa trả. Vì vậy mặc định là `manual`; compose dev và stack demo đặt `sandbox` tường minh. `// DECISION-Q4`.

Khi `ESCROW_PROVIDER ≠ manual`, `POST /admin/{payouts,refunds}/:id/mark-executed` trả **409 `PROVIDER_MANAGED`** để không có hai đường chuyển tiền cho cùng một khoản.

### 4.3 Bảng `escrow.provider_operations`

```sql
CREATE TABLE escrow.provider_operations (
    id              UUID PRIMARY KEY,
    payout_id       UUID REFERENCES escrow.payouts(id),
    refund_id       UUID REFERENCES escrow.refunds(id),
    CHECK ((payout_id IS NULL) <> (refund_id IS NULL)),
    provider        TEXT NOT NULL CHECK (provider IN ('sandbox','licensed')),
    idempotency_key TEXT NOT NULL UNIQUE,      -- 'payout:<uuid>:<attempt>' | 'refund:<uuid>:<attempt>'
    attempt         SMALLINT NOT NULL CHECK (attempt >= 1),
    status          TEXT NOT NULL CHECK (status IN ('PENDING','SUCCEEDED','FAILED','UNKNOWN','NEEDS_ADMIN')),
    provider_ref    TEXT CHECK (length(provider_ref) <= 64),
    last_error      TEXT CHECK (length(last_error) <= 200),   -- mã lỗi ngắn, không chứa dữ liệu cá nhân
    tries           SMALLINT NOT NULL DEFAULT 0,               -- số lần gọi provider với key này
    next_attempt_at TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL
);
-- tại một thời điểm, mỗi payout/refund có tối đa một operation chưa FAILED
CREATE UNIQUE INDEX uq_provider_ops_payout ON escrow.provider_operations(payout_id) WHERE status <> 'FAILED';
CREATE UNIQUE INDEX uq_provider_ops_refund ON escrow.provider_operations(refund_id) WHERE status <> 'FAILED';
CREATE INDEX idx_provider_ops_due ON escrow.provider_operations(next_attempt_at) WHERE status IN ('PENDING','UNKNOWN');
```

- Key cố định cho một `attempt`; retry và reconcile **luôn dùng lại key**. Chỉ khi provider từ chối vĩnh viễn (`FAILED`) thì admin mới tạo được `attempt + 1` (key mới).
- `SUCCEEDED` là trạng thái cuối; partial unique index cộng row lock bảo đảm không bao giờ có hai operation thành công cho một payout/refund.

### 4.4 Executor (escrow-worker, mỗi 10 s) và reconcile

```
1. Nhận việc (một transaction):
   payout SCHEDULED đã tới hạn + seller có payout account + chưa có operation sống   ┐ tạo operation PENDING
   refund ở trạng thái "sẵn sàng chuyển" + chưa có operation sống                     ┘ (attempt = 1)
2. Lấy operation PENDING/UNKNOWN có next_attempt_at ≤ now, FOR UPDATE SKIP LOCKED, LIMIT 20;
   tries += 1; next_attempt_at = now + 60s (lease: khoá dòng nhả lúc commit, lease giữ cho
   worker khác không lấy lại operation trong lúc đang gọi provider); commit.
3. Ngoài transaction:
   PENDING → provider.Execute(op)
   UNKNOWN → provider.Lookup(key): biết key → lấy kết quả; không biết → Execute(op) lại cùng key
4. Ghi kết quả (một transaction, khoá payout/refund FOR UPDATE):
   SUCCEEDED     → chạy đúng logic mark-executed hiện có (ledger, order_events, outbox,
                   escrow.refunded / escrow.payout_paid), executed_ref = provider_ref, actor = system
   ErrRetryable  → PENDING, next_attempt_at = now + backoff(tries) (10s, 30s, 90s, 270s)
   UNKNOWN/timeout → UNKNOWN, next_attempt_at = now + 30s
   ErrRejected / ErrProviderNotConfigured → FAILED, last_error
   tries ≥ PROVIDER_MAX_TRIES (5) mà chưa xong → NEEDS_ADMIN + metric
```

- "Sẵn sàng chuyển" của refund hiện là `REQUESTED`. Khi plan SePay Phần 4 (S2, four-eyes) được làm, điều kiện đổi thành `APPROVED`; executor thay bước `claim → EXECUTING → mark-executed` của S2. Bước duyệt hai người của S2 giữ nguyên. Plan SePay Phần 4 sẽ được viết lại theo mục này khi owner chốt Checkpoint 2B (O4).
- Payout của seller chưa có payout account: không tạo operation, payout giữ `SCHEDULED` (gauge `PayoutsScheduled` đã có). Script demo tạo sẵn account.
- Bước 4 dùng lại hàm nội bộ của `MarkPayoutPaid`/`MarkRefundExecuted` (tách phần sau kiểm quyền admin thành hàm không export), không viết lại logic ledger.
- Worker chết giữa chừng: operation giữ `PENDING`, hết lease thì vòng sau gọi lại **cùng key**; provider idempotent nên không chuyển hai lần.
- `NEEDS_ADMIN`: admin kiểm phía provider rồi chốt `SUCCEEDED` (kèm ref) hoặc `FAILED` qua `POST /admin/provider-operations/:id/resolve` (có audit); `FAILED` mới cho tạo attempt kế tiếp.
- Metric mới: `escrow_provider_operations{status}` (gauge từ DB), `escrow_provider_calls_total{kind,result}`.

### 4.5 `SandboxEscrowProvider` và fault injection

Provider không chạm DB (quy tắc layer). Sandbox nhận một interface do repository implement:

```go
type SandboxStore interface {
    RecordExecution(ctx context.Context, key string, kind OpKind, amount *big.Int, ref string) (storedRef string, err error) // ON CONFLICT (key) trả ref cũ
    FindExecution(ctx context.Context, key string) (ref string, found bool, err error)
    TakeFault(ctx context.Context, kind OpKind) (Fault, error) // trừ remaining, trả mode "ok" khi hết
}
```

Bảng (cùng migration với 4.3, có ở mọi môi trường nhưng chỉ sandbox ghi vào):
`escrow.sandbox_operations(idempotency_key PK, kind, amount NUMERIC(78,0), provider_ref, executed_at)` và `escrow.sandbox_faults(kind PK, mode, remaining, latency_ms)`.

| Mode | `Execute` | `Lookup` sau đó |
|---|---|---|
| `ok` | ghi execution, trả SUCCEEDED | biết key |
| `timeout_then_success` | ghi execution, rồi trả `UNKNOWN` | biết key → SUCCEEDED |
| `timeout_then_not_done` | không ghi, trả `UNKNOWN` | không biết key |
| `error_5xx` | không ghi, `ErrRetryable` | không biết key |
| `reject_4xx` | không ghi, `ErrRejected` | không biết key |
| `latency:<ms>` | ngủ `ms` (≤ 10 000) rồi như `ok` | biết key |

`POST /dev/faults {kind, mode, count}` (escrow-service; chỉ development/test, 404 ở nơi khác) ghi `sandbox_faults`. Vì service và worker là hai process, fault phải nằm trong DB.

### 4.6 Bất biến cần test (P2, P4)

1. Với mọi đơn: tổng payout `PAID` + tổng refund `REFUNDED` ≤ số tiền payment đã nhận.
2. Mỗi `txn_group` của ledger cân (trigger đã có; test duyệt toàn bộ ledger sau mỗi kịch bản).
3. Mỗi idempotency key có tối đa một dòng `sandbox_operations` (S5: "không giải ngân hai lần").
4. `VerifyChain` của mọi đơn trả -1 sau mỗi kịch bản.

---

## 5. Đồng hồ demo

- `POST /dev/clock {advance_seconds}` (escrow-service, chỉ development/test). Chỉ tiến, không lùi. Offset lưu ở `escrow.dev_clock` (một dòng).
- `now()` của mọi usecase escrow (service và worker) = `time.Now() + offset`, offset đọc lại từ DB tối đa mỗi giây. Production không có route nên offset luôn 0; `config.Load` không đọc offset khi `APP_ENV` ngoài development/test.
- dispute-service **không** tua giờ: mọi thời hạn của nó đã là env (`RESPONSE_WINDOW`, `REVIEW_SLA`, `APPEAL_WINDOW`, …). Stack demo đặt các giá trị ngắn (vài phút).
- Banner N5: `GET /orders/payment-methods` thêm `sandbox: true` khi `ESCROW_PROVIDER = sandbox` hoặc SePay đang dùng secret Test; web hiện banner "Môi trường thử nghiệm — giao dịch mô phỏng, không có tiền thật." ở checkout, đơn hàng và trang staff.

---

## 6. Quyết định dispute có chữ ký EIP-712

Áp cho case `order_dispute`, `system_dispute` và `post_release` (mục 7); case `violation` để backlog.

**Typed data:**

```
EIP712Domain(string name,string version,uint256 chainId)
  name = "Prova Dispute", version = "1", chainId = 43113        (không có verifyingContract, Q2)

DisputeDecision(bytes32 caseId,uint8 action,uint8 outcome,bytes32 caseHead,uint256 nonce,uint256 deadline)
  caseId   = 16 byte UUID của case, đệm 16 byte 0 bên trái
  action   = 1 decide · 2 approve (four-eyes) · 3 appeal_decide
  outcome  = 1 favor_buyer · 2 favor_seller
  caseHead = event_hash của case_events mới nhất mà staff thấy lúc ký
  nonce    = số ngẫu nhiên 128 bit do client sinh
  deadline = unix giây, now < deadline ≤ now + 15 phút
```

**Backend (dispute-service, trong `decide`/`approve` hiện có):**
1. Tính digest, khôi phục địa chỉ từ chữ ký 65 byte.
2. Địa chỉ phải bằng `X-User-Wallet` của người gọi (ví chính, đã ký HMAC ở gateway) **và** nằm trong `DISPUTE_ARBITERS` (env, danh sách địa chỉ). Sai → 403 `SIGNER_NOT_ALLOWED`.
3. `caseHead` ≠ head hiện tại → 409 `STALE_CASE` (staff phải tải lại case).
4. Hết `deadline` → 400 `SIGNATURE_EXPIRED`. `(signer, nonce)` đã dùng → 409 `NONCE_REUSED` (UNIQUE ở DB).
5. Lưu vào `dispute.decisions`: `signer_address`, `signature` (65 byte), `typed_data_hash` (32 byte); `typed_data_hash` đi vào payload `case_events`, nên được neo cùng Merkle root.
6. `DISPUTE_DECISION_SIGNATURE = required | off`, mặc định `off` (giữ hành vi M06); stack demo đặt `required`.
7. Chỉ quyết định của **staff** có chữ ký. Quyết định tự động (luật R1/R2/R3/R7) và đóng case do hai bên đồng ý không có người ký; payload event ghi `signed: false` kèm lý do (`rule`, `agreement`).

**Web:** `useSignTypedData` của wagmi (đã có trong app), ký bằng ví Privy embedded của staff.

**Dependency (O1):** verify cần keccak256 + secp256k1 recover. Đề xuất thêm `github.com/ethereum/go-ethereum` v1.17.x vào `services/dispute-service` (đã dùng ở user-service và blockchain-service; dùng `signer/core/apitypes.TypedDataAndHash` + `crypto.SigToPub`). Phương án khác: tự encode EIP-712 với `x/crypto/sha3` + `decred/secp256k1`, ít code phụ thuộc hơn nhưng tự viết phần encode dễ sai. **Chờ owner duyệt.**

**Test vector:** một khoá thử cố định ký bằng viem (script trong scratchpad, ngoài repo), ghi digest + chữ ký vào test Go; ghi rõ nguồn sinh vector trong comment.

---

## 7. Khiếu nại sau hoàn tất (Q7)

| Tham số | Giá trị | Ghi chú |
|---|---|---|
| `POST_RELEASE_CLAIM_DAYS` | **14** (`// DECISION-Q7`, khoảng owner cho phép 7–14) | Tính từ `orders.completed_at` |
| Số tiền | buyer nhập, 1 ≤ amount ≤ holdback còn lại | holdback = `holdbacks.amount − clawed_amount`, trạng thái `HELD` |
| Số lần | 1 claim cho mỗi đơn | UNIQUE `order_id` |
| Rail | chỉ `FIAT_QR` | Q3 |

Holdback giữ 30 ngày > 14 ngày nên luôn còn khi cửa sổ claim mở. Nếu sau này policy đặt `holdback_days < POST_RELEASE_CLAIM_DAYS`, `holdback_bps = 0`, hoặc holdback đã bị clawback hết, endpoint trả 409 `NO_HOLDBACK` và không mở claim. **Vì số tiền không bao giờ vượt holdback, không cần sổ nợ seller** (plan S7 "ghi nợ seller và chặn rút" không còn xảy ra).

**Luồng:**
1. `POST /orders/:id/claims {amount, reason, category}` (buyer). Trong một transaction: khoá đơn (`COMPLETED`, còn cửa sổ), khoá holdback (`HELD`, đủ tiền); insert `escrow.post_release_claims(order_id PK, amount, reason, status OPEN, case_id NULL, created_at, resolved_at)`; `appendNote` (mục 3); outbox `escrow.claim_opened` (snapshot đơn + amount + reason + category).
2. `ReleaseDueHoldbacks` bỏ qua holdback có claim `OPEN` (giống cách đang bỏ qua `clawback_pending`).
3. dispute-service consume `escrow.claim_opened` → case kind mới `post_release` (đi đúng quy trình case hiện có: seller trả lời, staff quyết, four-eyes theo ngưỡng, appeal) → khi CLOSED/FINAL publish `dispute.resolved` như cũ, thêm trường `case_kind`.
4. escrow `ApplyDisputeResolved`: đơn `COMPLETED` có claim `OPEN`:
   - `favor_buyer` → `clawback(amount)` có sẵn (holdback trước) + refund `REQUESTED` (lý do mới `post_release_claim`, `revokes_purchase = false`, buyer giữ quyền tải) → claim `UPHELD`.
   - `favor_seller` → claim `REJECTED`, holdback được nhả theo lịch cũ.
   - `dispute.withdrawn` → claim `WITHDRAWN`.
   Mỗi nhánh `appendNote` + idempotent (claim không còn `OPEN` thì bỏ qua).

Migration: escrow (bảng claim + mở rộng CHECK `refunds.reason`), dispute (CHECK `cases.kind` thêm `post_release`).

---

## 8. Chốt mâu thuẫn S3 ↔ S9

Gốc mâu thuẫn: bản sửa luôn có hash mới, nên S9 ("hash khác hash đã ký thì chặn") sẽ chặn mọi bản sửa nếu bản sửa được upload. Theo Q5 không có upload bản sửa, nên hai kịch bản được định nghĩa lại cho khớp code:

| | Plan gốc | Bản chốt |
|---|---|---|
| **S3** | REVISE → seller nộp bản sửa (hash ký mới) → accept → `revision_count=1` | Dispute → seller `offer` fix (tối đa 1 lần/case) → buyer chấp nhận → case CLOSED `favor_seller` → đơn `COMPLETED`. Bản sửa giao ngoài hệ thống. Nếu bản sửa không tới, buyer dùng khiếu nại sau hoàn tất (mục 7) |
| **S9** | Seller nộp artifact khác hash đã ký | **Bản lưu trên server** khác `contentHash` seller đã ký trong `AssetRegistry` (bị tráo hoặc hỏng) → không cấp quyền tải, ghi audit. Buyer khiếu nại → luật deterministic `R1_HASH_MISMATCH` có sẵn quyết `favor_buyer` → hoàn tiền |

Kiểm S9 đặt ở asset-service, lúc nhận `payment.completed` và trước khi cấp quyền: dùng lại `CheckIntegrity` (giải mã + so hash). Cache kết quả theo `(asset_id, asset_version)` để không giải mã cả gói ở mỗi lần mua; mỗi lần mua vẫn kiểm lại nếu cache quá 24h.

Upload bản sửa + seller ký lại hash cho phiên bản mới: **backlog** (cần đăng ký phiên bản mới lên `AssetRegistry`).

---

## 9. Anchoring và cảnh báo

- Giữ nguyên SHA-256, Merkle tách miền, self-transfer `data=root`, `GET /orders/:id/proof`, `scripts/verify_proof.py`. Lỗi anchor không chặn luồng tiền (HANDOVER nguyên tắc 7). Anchor-before-release: không làm (Q10).
- **Cảnh báo anchor chậm (Q10):** thêm `rule_files` vào `monitoring/prometheus/prometheus.yml` và file `monitoring/prometheus/alerts.yml`:
  `EscrowAnchorLagHigh: escrow_anchor_lag_seconds > 1800 for 10m` (3 × `ANCHOR_INTERVAL` 10 phút), cùng luật cho dispute và job nếu có metric tương ứng (kiểm ở P7). Repo chưa có Alertmanager: cảnh báo hiện ở trang Alerts của Prometheus và panel Grafana có ngưỡng. Gửi thông báo ra ngoài để backlog.
- **S8:** script `services/escrow-service/scripts/tamper_demo.py` (stdlib) chỉ chạy được khi tên DB/host là stack demo (`p3e2e`), dùng `SET session_replication_role = replica` trong một session superuser để vượt trigger append-only, sửa một dòng `order_events`. `verify_proof.py` được mở rộng để in **seq của event đầu tiên bị lệch và id batch** thay vì chỉ exit 1.

---

## 10. Giao hàng tối thiểu (Q8, phase cuối, cắt được)

| Mục | Thiết kế |
|---|---|
| Cờ | `DELIVERY_MODE = immediate \| inspect_then_download` ở asset-service; **mặc định `immediate`** (hành vi M03 hiện tại), stack demo đặt `inspect_then_download`. Cắt phase thì không đổi gì |
| Quyền | `entitlements` thêm `stage` (`inspect` \| `full`), dữ liệu cũ = `full`. `payment.completed` → `inspect`; `escrow.completed` → `full` (asset-service bind thêm routing key); `escrow.refunded{revokes_purchase}` → thu hồi như cũ |
| Tải | `IssueDownload` chỉ khi `stage = full` (hoặc chủ asset) |
| Xem | `GET /assets/:id/inspect/tree` và `GET /assets/:id/inspect/file?path=` cho buyer có quyền `inspect`/`full`. **Code** = file text theo whitelist đuôi, ≤ 512 KB, UTF-8, trả `text/plain` đã chuẩn hoá; **slide** = file `.pdf` trong gói, ≤ 10 MB, `inline`, `Cache-Control: no-store`, render bằng pdf.js (đã có trong web). File khác chỉ hiện tên. Mỗi lượt xem ghi `asset_download_audit` với `reason = inspect` |
| Watermark | lớp phủ trên web: tên tài khoản buyer + thời điểm, lặp chéo trên vùng xem |
| Giới hạn ghi rõ | xem được thì sao chép được; watermark chỉ răn đe và truy vết. Không render HTML/Markdown (chống XSS); giới hạn số file/kích thước khi đọc zip, dùng lại `go-filescan` |

**Giả định cần owner xác nhận (O2):** "slide" = file PDF nằm trong gói. `.pptx/.key` chỉ liệt kê tên (render cần thư viện mới).

---

## 11. Migration

Quy tắc mới (R1 của Gap Report): **số migration cấp lúc tạo = số lớn nhất đang có của service + 1**. golang-migrate chỉ áp version lớn hơn version hiện tại của DB, nên không được chèn số nhỏ hơn số đã chạy. Escrow đang ở `0012`, nên các số `0008–0011` mà plan SePay giữ chỗ không dùng được nữa (đã ghi chú trong plan SePay, ADR-037, HANDOVER escrow).

| Phase | Service | Nội dung |
|---|---|---|
| P3 | escrow | `provider_operations`, `sandbox_operations`, `sandbox_faults` |
| P4 | escrow | `dev_clock` |
| P5 | dispute | `decisions` thêm `signer_address`, `signature`, `typed_data_hash`; `decision_nonces(signer, nonce)` UNIQUE |
| P6 | escrow + dispute | `post_release_claims`, CHECK `refunds.reason`; CHECK `cases.kind` |
| P10 | asset | `entitlements.stage` |

Mỗi migration có `.down.sql`, test up/down/up trên DB test, và câu SQL được trình ở checkpoint của phase đó.

---

## 12. Phase thực thi

Mỗi phase: test viết cùng code, test xanh (không skip), commit `<type>(<scope>): …` (Conventional Commits theo CLAUDE.md), ghi `CHECKPOINT_LOG.md`, **dừng** chờ `OK P<n>`. Hồi quy: `e2e_escrow.py`, `e2e_dispute.py`, `e2e_p6.py` chạy lại ở mọi phase sửa service tương ứng.

| Phase | Nội dung | Service | Kịch bản / test chính | Ước lượng |
|---|---|---|---|---|
| **P2** | Test cho những gì đã có: S4 (dispute ↔ auto-complete, 100 vòng song song, `go test -race`), S6 (7 webhook, có đảo thứ tự, `sandbox` và `sepay`), S10, bất biến 4.6 #1 #2 #4 | escrow (chỉ test) | `TestSettle_DisputeRacesAutoComplete_ExactlyOneWins`, `TestFund_SameWebhookSevenTimesOutOfOrder_FundsOnce`, `TestFund_WrongAmount_RefundRequestedOrderUnchanged` | 1 ngày |
| **P3** | Interface 4.1, sandbox + fault (4.5), licensed stub, `ESCROW_PROVIDER` (4.2), `POST /dev/faults`, migration | escrow | idempotency cùng key; từng mode; `config` từ chối sandbox ngoài dev/test; `/dev/faults` 404 ở staging/production/rỗng | 1,5 ngày |
| **P4** | Executor + reconcile (4.4), `PROVIDER_MANAGED`, đồng hồ demo (5), metric | escrow | S1 backend, S5, bất biến 4.6 #3 | 2 ngày |
| **P5** | Ký EIP-712 (6) — chờ O1 | dispute | S2; chữ ký sai/hết hạn/nonce lặp/ngoài allowlist/không phải ví người gọi/case cũ | 2–3 ngày |
| **P6** | Khiếu nại sau hoàn tất (7), 409 `USE_POST_RELEASE_CLAIM` | escrow + dispute | S7, S4 nhánh từ chối, S3 bản chốt | 2 ngày |
| **P7** | S8 + `verify_proof.py` chỉ đúng event/batch; cảnh báo anchor (9); kiểm toàn vẹn trước khi cấp quyền (S9, mục 8) | escrow + asset + monitoring | S8, S9 | 1,5 ngày |
| **P8** | Web: timeline đơn, đếm ngược, nút theo trạng thái (confirm/dispute/claim), trang staff ký quyết định, trang verify proof, banner N5, bảng fault/clock (dev/test) — theo `apps/web/DESIGN.md` | web | Vitest + UAT tay | 3 ngày |
| **P9** | `scripts/escrow_demo.py S1..S10` (stdlib, gọi API thật + `/dev/*`), mục mới trong E2E, CI | e2e | S1–S10 | 1,5 ngày |
| **P10** | Giao hàng tối thiểu (10) — **cắt được** | asset + web | tải bị chặn trước `COMPLETED`; xem được trong window; thu hồi sau refund | 2–3 ngày |
| **P11** | `docs/escrow/REPORT_NOTES.md` | docs | — | 0,5 ngày |

Tổng ~17–20 ngày công; bỏ P10 còn ~15–17.

**Kịch bản ↔ phase:** S1 P4 (+ proof P7) · S2 P5 · S3 P6 · S4 P2 + P6 · S5 P4 · S6 P2 · S7 P6 · S8 P7 · S9 P7 · S10 P2. Tất cả chạy lại bằng script ở P9.

---

## 13. Câu hỏi còn mở (cần owner trước phase tương ứng)

| # | Câu hỏi | Đề xuất | Chặn |
|---|---|---|---|
| O1 | Thêm `go-ethereum` v1.17.x vào dispute-service để verify EIP-712? | Có | P5 |
| O2 | "Slide" = PDF trong gói; `.pptx` chỉ hiện tên? | Có | P10 |
| O3 | `POST_RELEASE_CLAIM_DAYS = 14`, buyer tự nhập số tiền ≤ holdback? | Có | P6 |
| O4 | Khi chốt Checkpoint 2B: thay bước thực thi refund của S2 (claim → EXECUTING → mark-executed) bằng executor ở 4.4, giữ bước duyệt hai người? | Có | Viết lại plan SePay Phần 4 |
| O5 | Mặc định `ESCROW_PROVIDER = manual` (lệch N6) | Có (lý do ở 4.2) | P3 |
| O6 | Tạo ≥ 2 staff có ví trong script demo (DB dev hiện chỉ 1/3 staff có ví) | Có | P5, P9 |
