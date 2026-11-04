# P1 — Thiết kế: Verified Escrow Workflow (bản chốt để code)

> **Đối tượng:** owner duyệt; AI agent dùng file này làm nguồn sự thật cho P2–P12. Khi file này lệch với [ESCROW_VERIFIED_WORKFLOW_PLAN.md](../../ESCROW_VERIFIED_WORKFLOW_PLAN.md), file này thắng; khi lệch với code, xem lại [00_GAP_REPORT.md](00_GAP_REPORT.md) rồi hỏi.
> **Ngày:** 05/11/2026, bản 2 (sau "OK P1" và trả lời O1–O6, yêu cầu (a)(b)) · **Nhánh:** `feature/escrow` · **ADR:** [ADR-038](../decisions/038-verified-escrow-workflow.md) (Proposed).
> **Nguyên tắc chung:** mở rộng M05/M06 (và M03 ở P6, P8, P11), không viết lại; tôn trọng 8 nguyên tắc HANDOVER escrow §1 và 8 nguyên tắc HANDOVER dispute §1.

---

## 1. Quyết định của owner

**Vòng 1 (P0, 05/11/2026)**

| # | Quyết định | Áp dụng ở |
|---|---|---|
| Q1 | Giữ tên trạng thái hiện có; có bảng đối chiếu tên (mục 2) | toàn bộ |
| Q2 | Giữ anchor self-transfer `data=root`; `EvidenceAnchor.sol` vào backlog | P8, [backlog](../backlog/2026-11-05-evidence-anchor-contract.md) |
| Q3 | Workflow chỉ áp cho `FIAT_QR`; rail ví giữ nguyên, ngoài phạm vi | toàn bộ |
| Q4 | Bỏ `Hold`; SePay/sandbox chỉ cho demo, production cần provider có giấy phép giữ tiền, khi đó xem lại `Hold` | P3, ADR-038 |
| Q5 | Không mở thêm vòng "REVISE" do staff ra lệnh; dùng offer fix có sẵn (đã mở rộng theo (a)) | P6 |
| Q6 | Hoãn hoàn tiền một phần cho dispute thường | — |
| Q7 | Khiếu nại sau hoàn tất, cửa sổ 7–14 ngày, tối đa bằng holdback | P7 |
| Q8 | Giao hàng tối thiểu: code + slide, xem chỉ đọc có watermark, tải sau khi hoàn tất; phase cuối, cắt được | P11 |
| Q9 | Không Playwright | P10 |
| Q10 | Tắt anchor-before-release; có cảnh báo khi anchor chậm | P8 |

**Vòng 2 (P1, 05/11/2026)**

| # | Quyết định | Áp dụng ở |
|---|---|---|
| O1 | Chỉ dùng go-ethereum vì repo đã có, **pin cùng version với module anchor (blockchain-service `v1.17.6`)**. Domain có chainId + tên service; ký trên case id, kết quả, số tiền, hash bằng chứng, có nonce + deadline. **Địa chỉ khôi phục từ chữ ký phải khớp ví staff lưu trong DB; `X-User-Wallet` không thay được chữ ký** | P5, mục 6 |
| O2 | Slide = PDF trong gói. Thêm: đếm `ppt/slides/slideN.xml` của `.pptx` so với số trang PDF cùng tên, lệch thì cảnh báo buyer. Render pptx trên server: backlog | P11, mục 11 |
| O3 | Số tiền buyer nhập khi khiếu nại sau hoàn tất chỉ là **yêu cầu**; số cuối do staff quyết, **luôn hai người duyệt**, tối đa bằng holdback | P7, mục 8 |
| O4 | Đồng ý nguyên tắc (executor thay bước thực thi refund của S2); chờ owner chốt Checkpoint 2B | sau 2B |
| O5 | Mặc định `manual`. Service **từ chối khởi động** khi `APP_ENV=production` mà `ESCROW_PROVIDER=sandbox`; có test mọi `/dev/*` trả 404 ở production | P2 (route hiện có), P3, P4 |
| O6 | Staff có ví chỉ tạo trong script seed/demo | P10 |
| (a) | Buyer chấp nhận offer fix thì case **không đóng**: chờ bản sửa có hạn giao, tiền vẫn giữ; đóng khi bản sửa đã giao và qua kiểm R1; quá hạn thì buyer thắng hoặc chuyển staff | P6, mục 7 |
| (b) | Executor: idempotency key = `command_id` gửi kèm mọi lệnh provider; timeout gọi provider < lease (30 s / 60 s); lệnh hết lease mà không rõ kết quả → reconcile, **không gửi lại** | P4, mục 4.4 |

---

## 2. Bảng đối chiếu tên (plan ↔ code)

Tên bên phải là tên duy nhất dùng trong code, API, event, test. Tên bên trái chỉ xuất hiện trong tài liệu báo cáo.

| Plan | Code | Ghi chú |
|---|---|---|
| `CREATED` / `AWAITING_PAYMENT` | `AWAITING_PAYMENT` | Đơn tạo ra là có QR luôn |
| `FUNDED` + `DELIVERED` | `CLAIM_WINDOW` | UI hiện "Đang kiểm tra" |
| `EXPIRED` | `EXPIRED` | Không terminal: tiền muộn → `CLAIM_WINDOW` (ADR-004 P7) |
| — | `CANCELLED` | Buyer huỷ đơn chưa trả |
| `AMOUNT_MISMATCH` | `payments.match_status = amount_mismatch` + refund `REQUESTED` | Đơn giữ `AWAITING_PAYMENT`; không có cạnh "chấp nhận" |
| `DISPUTED` | `DISPUTED` | |
| `REVISION_REQUESTED` | case `NEGOTIATING` (offer) → `AWAITING_FIX` (buyer chấp nhận, mới) | Tối đa 1 offer/case; đơn giữ `DISPUTED` |
| bản sửa có hash ký mới | phiên bản mới của asset (`NEW_VERSION`), seller đăng ký `contentHash` mới trên `AssetRegistry` | |
| `RELEASE_PENDING` / `RELEASED` | đơn `COMPLETED` + `payouts` + `provider_operations` | Trạng thái giải ngân nằm ở operation |
| `RECONCILE_REQUIRED` | `provider_operations.status = UNKNOWN` | |
| `REFUND_PENDING` / `REFUNDED` | `REFUND_PENDING` / `REFUNDED` | |
| `PARTIALLY_REFUNDED` | — | Hoãn (Q6); claim sau hoàn tất có số tiền riêng (mục 8) |
| `POST_RELEASE_CLAIM` | `post_release_claims.status = OPEN` + case `post_release` | Đơn giữ `COMPLETED` |
| `CLOSED` | holdback `RELEASED` | Suy ra, không lưu trên đơn |
| reserve | holdback (`claim_window_policy.holdback_bps`, `holdback_days`) | 10%, 30 ngày |
| `inspection_window` | `claim_window_policy.claim_window_days` | 7 / 5 / 3 ngày theo mức kiểm định |
| `dispute_response_deadline` | dispute-service `RESPONSE_WINDOW` | 72h |
| `escrow_events` | `escrow.order_events` | chain SHA-256 theo đơn |
| `payment_webhook_inbox` | `escrow.payments` UNIQUE `(provider, provider_txn_id)` | |
| `ledger_accounts` | CHECK `ledger_entries.account` | 9 account cố định |
| `disputes` / `dispute_decisions` | `dispute.cases` / `dispute.decisions` | |
| `anchor_batches` | `escrow.anchor_batches` + `anchor_leaves` | |
| `deliveries`, `license_status` | asset-service `entitlements` (`revoked_at`) | |
| `Transition()` | `usecase.transition()` dưới `LockOrder … FOR UPDATE` | |
| arbiter | staff dispute-service (moderator/admin) có ví đã đăng ký (mục 6.3) | |
| allowlist arbiter | bảng `dispute.arbiter_wallets` | |
| idempotency key | `command_id` | |
| `/admin/sandbox/clock`, `/admin/sandbox/faults` | `POST /dev/clock`, `POST /dev/faults` | Cùng allow-list với `/dev/simulate-payment` |

---

## 3. State machine đơn hàng

**Không thêm trạng thái đơn.** Bảng `edges` trong `services/escrow-service/internal/usecase/state.go` là bảng cuối cùng, dùng chung cho code và `state_test.go`:

```
AWAITING_PAYMENT → CLAIM_WINDOW | EXPIRED | CANCELLED
EXPIRED          → CLAIM_WINDOW                       (tiền muộn)
CLAIM_WINDOW     → COMPLETED | DISPUTED
DISPUTED         → COMPLETED | REFUND_PENDING | CLAIM_WINDOW   (favor_seller | favor_buyer | rút)
REFUND_PENDING   → REFUNDED
```

- Trong lúc chờ bản sửa (mục 7) đơn vẫn `DISPUTED`, nên auto-complete bỏ qua và tiền vẫn giữ.
- `POST /orders/:id/dispute` trên đơn `COMPLETED` còn trong cửa sổ khiếu nại trả **409 `USE_POST_RELEASE_CLAIM`** thay vì `INVALID_STATE` chung (lõi S4). Hết cửa sổ thì giữ lỗi cũ.
- Sự kiện không đổi trạng thái (mở/đóng khiếu nại sau hoàn tất) ghi vào `order_events` với `from_status = to_status = COMPLETED` và `evidence_hash` = SHA-256 của payload canonical. Hàm mới `appendNote()` gọi `appendEvent()` có sẵn; `transition()` vẫn là nơi duy nhất ghi `orders.status`. P7 kiểm trước rằng không có CHECK/trigger nào chặn `from = to`.

---

## 4. Giải ngân và hoàn tiền qua provider

### 4.1 Interface

```go
// internal/provider/escrow.go
type OpKind string // "payout" | "refund"

type Command struct {
    ID       uuid.UUID // command_id = idempotency key, gửi kèm mọi lệnh tới provider
    Kind     OpKind
    OrderID  uuid.UUID
    Amount   *big.Int
    Currency entity.Currency // chỉ VND (Q3)
}

type Status string // SUCCEEDED | FAILED | UNKNOWN

type Result struct {
    Status      Status
    ProviderRef string
}

var (
    ErrProviderNotConfigured = errors.New("provider: escrow provider not configured")
    ErrRetryable             = errors.New("provider: temporary failure, command not executed") // 5xx
    ErrRejected              = errors.New("provider: rejected permanently")                    // 4xx
)

type EscrowProvider interface {
    // Execute gửi lệnh. Gửi lặp cùng Command.ID thì trả cùng kết quả, không làm lần hai.
    // Hết ctx (timeout) → Result{Status: UNKNOWN}.
    Execute(ctx context.Context, cmd Command) (Result, error)
    // Lookup hỏi provider về một command_id đã gửi; found=false nghĩa là provider chưa từng nhận lệnh đó.
    Lookup(ctx context.Context, commandID uuid.UUID) (res Result, found bool, err error)
}
```

Plan gốc có 5 thao tác (`Hold`, `Release`, `Refund`, `ReleaseReserve`, `GetOperation`). Còn 2: `Hold` bỏ (Q4); ba thao tác tiền ra chỉ khác loại, nên gộp vào `Execute` với `Kind` (payout main và holdback đều là `payout`, phân biệt bằng `payouts.kind`).

### 4.2 Ba chế độ, `ESCROW_PROVIDER`

| Giá trị | Hành vi | Được phép ở |
|---|---|---|
| `manual` (**mặc định**) | Không chạy executor; admin chuyển tay rồi `mark-executed` như hiện nay | mọi môi trường |
| `sandbox` | Executor gọi `SandboxEscrowProvider`; tiền không đi đâu cả, chỉ ghi `sandbox_operations` | chỉ `APP_ENV` ∈ {`development`, `test`}. `config.Load` **từ chối khởi động** ở `production` (và mọi giá trị khác, cùng luật fail-closed với D8 của ADR-037) |
| `licensed` | `LicensedEscrowProvider`: mọi method trả `ErrProviderNotConfigured`; executor ghi command `FAILED` + metric | mọi môi trường (stub) |

Lý do mặc định `manual` (lệch plan N6): sandbox đánh dấu payout `PAID` mà không có tiền chuyển; mặc định `sandbox` có thể báo đã trả seller khi chưa trả. `// DECISION-O5`.

Khi `ESCROW_PROVIDER ≠ manual`, `POST /admin/{payouts,refunds}/:id/mark-executed` trả **409 `PROVIDER_MANAGED`**.

**Test bắt buộc (O5):**
- `TestLoad_ProductionWithSandboxProvider_Refused`, `TestLoad_StagingOrUnknownEnvWithSandboxProvider_Refused` (P3).
- `TestDevRoutes_ProductionStagingOrUnknownEnv_NotFound`: bảng gồm **mọi** route `/dev/*`. P2 viết cho route hiện có (`/dev/simulate-payment`); P3 thêm `/dev/faults`, P4 thêm `/dev/clock` vào cùng bảng.

### 4.3 Bảng `escrow.provider_commands`

```sql
CREATE TABLE escrow.provider_commands (
    command_id      UUID PRIMARY KEY,           -- idempotency key gửi tới provider
    payout_id       UUID REFERENCES escrow.payouts(id),
    refund_id       UUID REFERENCES escrow.refunds(id),
    CHECK ((payout_id IS NULL) <> (refund_id IS NULL)),
    provider        TEXT NOT NULL CHECK (provider IN ('sandbox','licensed')),
    status          TEXT NOT NULL CHECK (status IN ('PENDING','IN_FLIGHT','UNKNOWN','SUCCEEDED','FAILED','NEEDS_ADMIN')),
    provider_ref    TEXT CHECK (length(provider_ref) <= 64),
    last_error      TEXT CHECK (length(last_error) <= 200),  -- mã lỗi ngắn, không có dữ liệu cá nhân
    sends           SMALLINT NOT NULL DEFAULT 0,              -- số lần Execute với command_id này
    lookups         SMALLINT NOT NULL DEFAULT 0,              -- số lần Lookup
    lease_until     TIMESTAMPTZ,                              -- chỉ có khi IN_FLIGHT
    next_attempt_at TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL,
    CHECK ((status = 'IN_FLIGHT') = (lease_until IS NOT NULL))
);
-- mỗi payout/refund có tối đa một command chưa FAILED
CREATE UNIQUE INDEX uq_provider_cmd_payout ON escrow.provider_commands(payout_id) WHERE status <> 'FAILED';
CREATE UNIQUE INDEX uq_provider_cmd_refund ON escrow.provider_commands(refund_id) WHERE status <> 'FAILED';
CREATE INDEX idx_provider_cmd_due   ON escrow.provider_commands(next_attempt_at) WHERE status IN ('PENDING','UNKNOWN');
CREATE INDEX idx_provider_cmd_lease ON escrow.provider_commands(lease_until)     WHERE status = 'IN_FLIGHT';
```

- `command_id` sinh một lần khi tạo command, **không bao giờ đổi**. Mọi lần gửi lại và mọi lần hỏi đều dùng nó.
- `SUCCEEDED` là trạng thái cuối. Partial unique index + row lock bảo đảm không có hai command thành công cho một payout/refund.
- Một command mới (command_id mới) cho cùng payout/refund chỉ được tạo sau khi command cũ `FAILED`, tức provider đã nói rõ là không thực hiện.

### 4.4 Executor và reconcile (escrow-worker)

Hằng số: `PROVIDER_CALL_TIMEOUT = 30s`, `PROVIDER_LEASE = 60s`; `config.Load` từ chối nếu timeout ≥ lease. `PROVIDER_MAX_SENDS = 5`, `PROVIDER_MAX_LOOKUPS = 10`.

```
Mỗi 10 s:

A. Tạo command (một transaction):
   payout SCHEDULED đã tới hạn + seller có payout account + chưa có command sống
   refund "sẵn sàng chuyển" + chưa có command sống
   → INSERT provider_commands(command_id = uuid mới, status PENDING, next_attempt_at = now)

B. Gửi (mỗi command một transaction ngắn rồi gọi ngoài transaction):
   1. SELECT … WHERE status = 'PENDING' AND next_attempt_at ≤ now FOR UPDATE SKIP LOCKED LIMIT 20
      → status IN_FLIGHT, lease_until = now + 60s, sends += 1; commit
   2. provider.Execute(ctx với timeout 30s, Command{ID: command_id, …})
   3. Ghi kết quả (transaction, khoá payout/refund FOR UPDATE, chỉ khi command còn IN_FLIGHT):
      SUCCEEDED     → áp dụng (mục 4.5), status SUCCEEDED
      ErrRetryable  → PENDING, next_attempt_at = now + backoff(sends): 10s, 30s, 90s, 270s
                      (provider khẳng định chưa thực hiện, gửi lại cùng command_id là an toàn)
      UNKNOWN / hết timeout / lỗi mạng → UNKNOWN, next_attempt_at = now
      ErrRejected / ErrProviderNotConfigured → FAILED, last_error
      sends ≥ PROVIDER_MAX_SENDS mà vẫn ErrRetryable → NEEDS_ADMIN

C. Thu hồi lease (một câu UPDATE):
   status = 'IN_FLIGHT' AND lease_until < now → UNKNOWN
   (worker chết hoặc treo giữa chừng: KHÔNG gửi lại, chuyển cho reconcile)

D. Reconcile:
   SELECT … WHERE status = 'UNKNOWN' AND next_attempt_at ≤ now FOR UPDATE SKIP LOCKED
   → provider.Lookup(command_id), lookups += 1
      found, SUCCEEDED → áp dụng (mục 4.5), SUCCEEDED
      found, FAILED    → FAILED
      found=false      → PENDING (provider chưa từng nhận lệnh; gửi lại cùng command_id ở bước B)
      lỗi Lookup       → giữ UNKNOWN, next_attempt_at = now + 30s
      lookups ≥ PROVIDER_MAX_LOOKUPS → NEEDS_ADMIN
```

- Executor (bước B) **không bao giờ** gửi lại một command đã `IN_FLIGHT` hay `UNKNOWN`. Chỉ reconcile, sau khi Lookup trả "chưa nhận", mới đưa command về `PENDING`.
- Ghi kết quả ở B3 chỉ áp khi command còn `IN_FLIGHT` (`UPDATE … WHERE status = 'IN_FLIGHT'`). Nếu lease đã bị thu hồi trong lúc gọi (không xảy ra khi timeout 30 s < lease 60 s, nhưng vẫn chặn), kết quả muộn bị bỏ qua và reconcile tự hỏi lại.
- "Sẵn sàng chuyển" của refund hiện là `REQUESTED`; khi S2 (plan SePay Phần 4) được làm thì là `APPROVED` (O4, chờ 2B).
- Payout của seller chưa có payout account: không tạo command, payout giữ `SCHEDULED`.
- `NEEDS_ADMIN`: admin kiểm phía provider rồi chốt `SUCCEEDED` (kèm ref) hoặc `FAILED` qua `POST /admin/provider-commands/:id/resolve` (có audit).
- Metric: `escrow_provider_commands{status}` (gauge từ DB), `escrow_provider_calls_total{op,result}`.

### 4.5 Áp dụng kết quả thành công

Dùng lại phần sau kiểm quyền của `MarkPayoutPaid` / `MarkRefundExecuted` (tách thành hàm nội bộ): ledger, `order_events`, outbox `escrow.payout_paid` / `escrow.refunded`, đổi trạng thái payout/refund. `executed_ref = provider_ref`, actor `system`. Không viết lại logic ledger.

### 4.6 `SandboxEscrowProvider` và fault injection

Provider không chạm DB (quy tắc layer); sandbox nhận interface do repository implement:

```go
type SandboxStore interface {
    RecordExecution(ctx context.Context, cmd Command, ref string) (storedRef string, err error) // ON CONFLICT (command_id) trả ref cũ
    FindExecution(ctx context.Context, commandID uuid.UUID) (ref string, found bool, err error)
    TakeFault(ctx context.Context, kind OpKind) (Fault, error) // trừ remaining; hết thì mode "ok"
}
```

Bảng (cùng migration với 4.3): `escrow.sandbox_operations(command_id PK, kind, amount NUMERIC(78,0), provider_ref, executed_at)`, `escrow.sandbox_faults(kind PK, mode, remaining, latency_ms)`.

| Mode | `Execute` | `Lookup` sau đó |
|---|---|---|
| `ok` | ghi execution, SUCCEEDED | found, SUCCEEDED |
| `timeout_then_success` | ghi execution rồi chờ quá timeout của ctx | found, SUCCEEDED |
| `timeout_then_not_done` | không ghi, chờ quá timeout | found=false |
| `error_5xx` | không ghi, `ErrRetryable` | found=false |
| `reject_4xx` | không ghi, `ErrRejected` | found=false |
| `latency:<ms>` | ngủ `ms` (≤ 10 000) rồi như `ok` | found, SUCCEEDED |

Hai mode timeout chờ thật tới khi `ctx` hết hạn, để test đi đúng nhánh timeout của executor. Test đặt timeout ngắn (vd. 200 ms / lease 400 ms) qua config.

`POST /dev/faults {kind, mode, count}` (escrow-service, chỉ development/test, 404 nơi khác) ghi `sandbox_faults`; fault nằm trong DB vì service và worker là hai process.

### 4.7 Bất biến cần test (P2, P4)

1. Với mọi đơn: tổng payout `PAID` + tổng refund `REFUNDED` ≤ số tiền payment đã nhận.
2. Mỗi `txn_group` của ledger cân (trigger đã có; test duyệt toàn bộ ledger sau mỗi kịch bản).
3. Mỗi `command_id` có tối đa một dòng `sandbox_operations`; mỗi payout/refund có tối đa một command `SUCCEEDED` (S5 "không giải ngân hai lần").
4. `VerifyChain` của mọi đơn trả -1 sau mỗi kịch bản.

---

## 5. Đồng hồ demo và banner

- `POST /dev/clock {advance_seconds}` (escrow-service, chỉ development/test). Chỉ tiến, không lùi. Offset ở `escrow.dev_clock` (một dòng).
- `now()` của usecase escrow (service và worker) = `time.Now() + offset`, offset đọc lại từ DB tối đa mỗi giây. Ngoài development/test không có route và không đọc offset.
- dispute-service không tua giờ: mọi thời hạn đã là env (`RESPONSE_WINDOW`, `REVIEW_SLA`, `APPEAL_WINDOW`, …, cộng `FIX_DELIVERY_MAX` mới ở mục 7). Stack demo đặt vài phút.
- Banner N5: `GET /orders/payment-methods` thêm `sandbox: true` khi `ESCROW_PROVIDER = sandbox` hoặc SePay dùng secret Test; web hiện "Môi trường thử nghiệm — giao dịch mô phỏng, không có tiền thật." ở checkout, đơn hàng, trang staff.

---

## 6. Quyết định dispute có chữ ký EIP-712

Áp cho case `order_dispute`, `system_dispute`, `post_release`; case `violation` để backlog.

### 6.1 Typed data

```
EIP712Domain(string name,string version,uint256 chainId)
  name = "Prova dispute-service", version = "1", chainId = 43113
  (không có contract để làm verifyingContract, Q2; tên service thay vai trò đó)

DisputeDecision(bytes32 caseId,uint8 action,uint8 outcome,uint256 amount,string currency,bytes32 evidenceHash,uint256 nonce,uint256 deadline)
  caseId       = 16 byte UUID của case, đệm 16 byte 0 bên trái
  action       = 1 decide · 2 approve (four-eyes) · 3 appeal_decide
  outcome      = 1 favor_buyer · 2 favor_seller
  amount       = số tiền quyết định chuyển cho buyer, đơn vị nhỏ nhất (VND: đồng):
                 dispute thường: favor_buyer = số tiền đơn, favor_seller = 0
                 post_release:   số staff duyệt, 0 ≤ amount ≤ holdback còn lại (mục 8)
  currency     = "VND"
  evidenceHash = SHA-256 của danh sách SHA-256 các evidence của case, sắp theo (created_at, id),
                 nối liền; case chưa có evidence → SHA-256 của chuỗi rỗng
  nonce        = số ngẫu nhiên 128 bit do client sinh
  deadline     = unix giây, now < deadline ≤ now + 15 phút
```

Struct cố định, hash tự viết theo EIP-712 bằng `crypto.Keccak256` của go-ethereum (không dùng `apitypes` động), nên phần encode nằm gọn trong một file có test vector.

### 6.2 Kiểm ở backend (dispute-service, trong `decide` / `approve` / appeal hiện có)

1. Tính digest; khôi phục địa chỉ từ chữ ký 65 byte (`crypto.SigToPub`, chuẩn hoá `v` 27/28).
2. Địa chỉ khôi phục phải là ví **đang hoạt động** của chính người gọi trong `dispute.arbiter_wallets` (mục 6.3), khớp theo `X-User-ID`. Không khớp → 403 `SIGNER_NOT_ALLOWED`. `X-User-Wallet` **không** được dùng để quyết định.
3. `amount`, `outcome`, `currency` trong chữ ký phải khớp đúng body request; `evidenceHash` phải bằng hash tính lại từ DB lúc nhận (có evidence mới → 409 `STALE_CASE`, staff tải lại).
4. Hết `deadline` → 400 `SIGNATURE_EXPIRED`; `(signer, nonce)` đã dùng → 409 `NONCE_REUSED` (UNIQUE ở DB).
5. Lưu vào `dispute.decisions`: `signer_address`, `signature` (65 byte), `typed_data_hash` (32 byte), `amount`; `typed_data_hash` vào payload `case_events`, nên được neo cùng Merkle root.
6. `DISPUTE_DECISION_SIGNATURE = required | off`, mặc định `off` (giữ hành vi M06); stack demo đặt `required`.
7. Chỉ quyết định của **staff** có chữ ký. Quyết định tự động (R1/R2/R3/R7, R8 mới ở mục 7) và đóng case do hai bên đồng ý ghi `signed: false` kèm lý do (`rule`, `agreement`).

### 6.3 Ví staff trong DB: `dispute.arbiter_wallets`

dispute-service không đọc được DB của user-service, và user-service chỉ ghi audit log khi link ví (không phát event). Vì vậy dispute-service tự giữ danh bạ ví staff:

```sql
CREATE TABLE dispute.arbiter_wallets (
    account_id     UUID NOT NULL,
    address        TEXT NOT NULL CHECK (address ~ '^0x[0-9a-f]{40}$'),
    proof_sig      BYTEA NOT NULL,        -- chữ ký ArbiterRegistration
    registered_at  TIMESTAMPTZ NOT NULL,
    approved_by    UUID,                  -- admin khác account_id
    approved_at    TIMESTAMPTZ,
    revoked_by     UUID,
    revoked_at     TIMESTAMPTZ,
    PRIMARY KEY (account_id, address),
    CHECK (approved_by IS DISTINCT FROM account_id)
);
CREATE UNIQUE INDEX uq_arbiter_wallet_active ON dispute.arbiter_wallets(address) WHERE revoked_at IS NULL;
```

- **Đăng ký:** staff ký `ArbiterRegistration(bytes32 accountId,address wallet,uint256 nonce,uint256 deadline)` (cùng domain 6.1) bằng ví của mình → `POST /staff/arbiter-wallets`. Backend khôi phục địa chỉ, phải bằng `wallet` (chứng minh giữ khoá).
- **Kích hoạt:** một admin **khác** duyệt (`POST /admin/arbiter-wallets/:account/:address/approve`). Chỉ ví đã duyệt, chưa thu hồi mới ký quyết định được.
- **Thu hồi:** admin `…/revoke`. Mọi thao tác ghi audit.
- Phương án khác (để owner biết): user-service phát event `wallet.linked/unlinked` qua outbox để dispute-service chiếu lại. Không chọn vì phải sửa user-service, cần backfill, và link ví không có nghĩa là được phép làm arbiter.

### 6.4 Dependency (O1)

`github.com/ethereum/go-ethereum v1.17.6` (đúng version của blockchain-service, nơi có module anchor) vào `services/dispute-service/go.mod`; chỉ import `crypto`. P5 kiểm `go` directive và `govulncheck` sau khi thêm.

**Web:** `useSignTypedData` của wagmi, ký bằng ví Privy embedded của staff.

**Test vector:** khoá thử cố định, ký bằng viem trong scratchpad (ngoài repo); digest + chữ ký ghi vào test Go kèm comment nguồn sinh.

---

## 7. Giao bản sửa sau offer fix (yêu cầu (a))

Hiện tại buyer chấp nhận offer thì case đóng ngay `favor_seller`, trước khi có bản sửa. Thiết kế mới:

```
AWAITING_SELLER ─offer(fix_due_at)─▶ NEGOTIATING ─buyer chấp nhận─▶ AWAITING_FIX   (mới)
                                                 ─buyer từ chối──▶ ANALYZING      (như cũ)
AWAITING_FIX ─seller giao phiên bản mới, đã đăng ký on-chain─▶ ANALYZING (kiểm R1 trên phiên bản đó)
   ANALYZING: R1/R2/R3 qua            → CLOSED favor_seller  (đóng theo "fix_delivered")
              R1/R2/R3 trượt          → CLOSED favor_buyer   (luật có sẵn)
AWAITING_FIX ─now > fix_due_at─▶ CLOSED favor_buyer   (luật mới R8_FIX_OVERDUE)
```

- **Tiền:** đơn giữ `DISPUTED` suốt thời gian chờ; escrow không đổi gì. `dispute.resolved` chỉ phát khi case CLOSED, như cũ.
- **Hạn giao:** `fix_due_at` seller đặt khi offer (≤ 30 ngày như hiện tại, giới hạn thêm bằng env `FIX_DELIVERY_MAX`, mặc định 30 ngày; demo đặt vài phút).
- **Quá hạn:** chọn **buyer thắng tự động** (R8, deterministic, đúng hướng duy nhất được tự động hoá theo HANDOVER dispute nguyên tắc 2). Phương án "chuyển staff" bỏ, vì seller đã tự đặt hạn và buyer đã chờ.
- **Bản sửa là gì:** phiên bản mới của cùng asset qua luồng `NEW_VERSION` có sẵn của asset-service (ClamAV, kiểm zip, similarity), seller ký `register()` cho `contentHash` mới trên `AssetRegistry`. Khi phiên bản đó `REGISTERED`, asset-service phát event (dùng event có sẵn nếu đủ, không thì thêm `asset.version_registered {asset_id, version, content_hash}`). Case `AWAITING_FIX` của đơn mua asset đó chuyển `ANALYZING` và gửi `dispute.analysis_requested` **kèm `version`**.
- **Kiểm R1 theo phiên bản:** `asset.integrity_checked` và `CheckIntegrity` thêm trường `version` (hiện chỉ kiểm bản gốc của đơn). Thiếu `version` = hành vi cũ.
- **Quyền tải:** khi case đóng `favor_seller` do `fix_delivered`, asset-service cấp entitlement cho buyer với phiên bản mới (bảng `entitlements` đã có `asset_version`); quyền phiên bản cũ giữ nguyên.
- **Buyer không vừa ý bản sửa:** vẫn còn khiếu nại sau hoàn tất (mục 8).
- **Kịch bản S3 (bản chốt):** dispute → seller offer fix → buyer chấp nhận → `AWAITING_FIX` → seller đăng phiên bản mới + ký hash mới → R1 qua → CLOSED favor_seller → đơn `COMPLETED`, buyer có quyền phiên bản mới. Thêm nhánh: quá hạn → favor_buyer → `REFUNDED`.

P6 kiểm trước khi code: cách `NEW_VERSION` gắn asset cha và version; event nào phát khi phiên bản `REGISTERED`; offer hiện có ràng buộc gì với `fix_due_at`.

---

## 8. Khiếu nại sau hoàn tất (Q7, O3)

| Tham số | Giá trị |
|---|---|
| `POST_RELEASE_CLAIM_DAYS` | **14** (`// DECISION-Q7`), tính từ `orders.completed_at` |
| Số tiền yêu cầu | buyer nhập, 1 ≤ requested ≤ holdback còn lại (`holdbacks.amount − clawed_amount`, `HELD`) |
| Số tiền cuối | staff quyết, **luôn four-eyes** (không theo ngưỡng moderator), 0 ≤ amount ≤ holdback còn lại **tại lúc quyết**; amount = 0 tương đương favor_seller |
| Số lần | 1 claim cho mỗi đơn |
| Rail | chỉ `FIAT_QR` |

Holdback giữ 30 ngày > 14 ngày. Nếu `holdback_bps = 0`, holdback đã clawback hết, hoặc policy sau này đặt `holdback_days ≤ POST_RELEASE_CLAIM_DAYS`, endpoint trả 409 `NO_HOLDBACK`. Vì tiền không vượt holdback nên **không cần sổ nợ seller**.

**Luồng:**
1. `POST /orders/:id/claims {requested_amount, reason, category}` (buyer). Một transaction: khoá đơn (`COMPLETED`, còn cửa sổ) và holdback; insert `escrow.post_release_claims(order_id PK, requested_amount, approved_amount NULL, reason, status OPEN, case_id NULL, created_at, resolved_at)`; `appendNote`; outbox `escrow.claim_opened`.
2. `ReleaseDueHoldbacks` bỏ qua holdback có claim `OPEN`.
3. dispute-service: `escrow.claim_opened` → case kind `post_release`, quy trình case như cũ; quyết định có `amount` (ký ở mục 6, cả người quyết và người duyệt ký cùng số). Khi CLOSED/FINAL: `dispute.resolved` thêm `case_kind` và `amount`.
4. escrow `ApplyDisputeResolved` cho đơn `COMPLETED` có claim `OPEN`:
   - amount > 0 → `clawback(min(amount, holdback còn lại))` + refund `REQUESTED` (lý do mới `post_release_claim`, `revokes_purchase = false`) → claim `UPHELD`, `approved_amount`.
   - amount = 0 / favor_seller → claim `REJECTED`; holdback nhả theo lịch.
   - `dispute.withdrawn` → `WITHDRAWN`.
   Idempotent: claim không còn `OPEN` thì bỏ qua. Mỗi nhánh `appendNote`.

Lưu ý: số tiền trên dispute thường vẫn nhị phân (Q6); chỉ case `post_release` có số tiền do staff quyết.

---

## 9. S9 và toàn vẹn bản giao

**S9 (bản chốt):** bản lưu trên server của phiên bản đơn đã mua khác `contentHash` seller đã ký trong `AssetRegistry` (bị tráo hoặc hỏng) → không cấp quyền tải, ghi audit + metric; buyer khiếu nại → luật `R1_HASH_MISMATCH` có sẵn quyết `favor_buyer` → hoàn tiền.

Kiểm ở asset-service lúc nhận `payment.completed`, trước khi cấp quyền: dùng lại `CheckIntegrity` (giải mã + so hash). Cache kết quả theo `(asset_id, asset_version)` 24h. Bản sửa ở mục 7 đi qua cùng kiểm này với phiên bản mới.

---

## 10. Anchoring và cảnh báo

- Giữ SHA-256, Merkle tách miền, self-transfer `data=root`, `GET /orders/:id/proof`, `scripts/verify_proof.py`. Lỗi anchor không chặn tiền (HANDOVER nguyên tắc 7). Không anchor-before-release (Q10).
- **Cảnh báo (Q10):** `rule_files` trong `monitoring/prometheus/prometheus.yml` + `monitoring/prometheus/alerts.yml`: `EscrowAnchorLagHigh: escrow_anchor_lag_seconds > 1800 for 10m` (3 × `ANCHOR_INTERVAL` 10 phút), cùng luật cho dispute/job nếu có metric tương ứng (kiểm ở P8). Chưa có Alertmanager: cảnh báo hiện ở trang Alerts của Prometheus và panel Grafana có ngưỡng; gửi thông báo ra ngoài để backlog.
- **S8:** `services/escrow-service/scripts/tamper_demo.py` (stdlib) chỉ chạy khi DB/host là stack demo (`p3e2e`), dùng `SET session_replication_role = replica` trong session superuser để vượt trigger append-only, sửa một dòng `order_events`. `verify_proof.py` in **seq của event đầu tiên bị lệch và id batch** thay vì chỉ exit 1.

---

## 11. Giao hàng tối thiểu (Q8, O2 — phase cuối, cắt được)

| Mục | Thiết kế |
|---|---|
| Cờ | `DELIVERY_MODE = immediate \| inspect_then_download` ở asset-service; **mặc định `immediate`** (hành vi M03), stack demo đặt `inspect_then_download`. Cắt phase thì không đổi gì |
| Quyền | `entitlements` thêm `stage` (`inspect` \| `full`), dữ liệu cũ = `full`. `payment.completed` → `inspect`; `escrow.completed` → `full` (asset-service bind thêm routing key); refund thu hồi như cũ |
| Tải | `IssueDownload` chỉ khi `stage = full` (hoặc chủ asset) |
| Xem | `GET /assets/:id/inspect/tree`, `GET /assets/:id/inspect/file?path=` cho buyer `inspect`/`full`. **Code:** file text theo whitelist đuôi, ≤ 512 KB, UTF-8, `text/plain`. **Slide:** `.pdf` trong gói, ≤ 10 MB, `inline`, `Cache-Control: no-store`, render bằng pdf.js (đã có). File khác chỉ hiện tên. Mỗi lượt xem ghi `asset_download_audit` `reason = inspect` |
| Đếm slide (O2) | Với mỗi `X.pptx` trong gói, server mở pptx (zip lồng trong zip, giới hạn kích thước) và đếm entry `ppt/slides/slideN.xml`; tree trả `slide_count` + PDF cùng tên `X.pdf` nếu có. Web lấy số trang PDF từ pdf.js; **lệch, hoặc không có PDF cùng tên → cảnh báo buyer** "Bản PDF có thể không khớp file trình chiếu gốc (N slide / M trang)". Render pptx trên server: backlog |
| Watermark | lớp phủ trên web: tên tài khoản buyer + thời điểm, lặp chéo vùng xem |
| Giới hạn ghi rõ | Xem được thì sao chép được; watermark chỉ răn đe, truy vết. Không render HTML/Markdown (chống XSS); giới hạn số file/kích thước khi đọc zip; dùng lại `go-filescan` |

---

## 12. Migration

Quy tắc (ADR-038 D12): **số migration = số lớn nhất đang có của service + 1, cấp lúc tạo**. Escrow đang ở `0012`; dispute `0007`; asset `0009`.

| Phase | Service | Nội dung |
|---|---|---|
| P3 | escrow | `provider_commands`, `sandbox_operations`, `sandbox_faults` |
| P4 | escrow | `dev_clock` |
| P5 | dispute | `arbiter_wallets`; `decisions` thêm `signer_address`, `signature`, `typed_data_hash`, `amount`; `decision_nonces(signer, nonce)` UNIQUE |
| P6 | dispute (+ asset nếu cần event mới) | trạng thái case `AWAITING_FIX`, cột `fix_due_at` nếu chưa có |
| P7 | escrow + dispute | `post_release_claims`, CHECK `refunds.reason`; CHECK `cases.kind` thêm `post_release` |
| P8 | asset | cache kết quả toàn vẹn theo `(asset_id, asset_version)` nếu cần bảng |
| P11 | asset | `entitlements.stage` |

Mỗi migration có `.down.sql`, test up/down/up trên DB test, và SQL được trình ở checkpoint của phase.

---

## 13. Phase thực thi

Mỗi phase: test viết cùng code, test xanh (không skip), commit Conventional Commits, ghi `CHECKPOINT_LOG.md`, **dừng** chờ `OK P<n>`. Hồi quy `e2e_escrow.py`, `e2e_dispute.py`, `e2e_p6.py` ở mọi phase sửa service tương ứng.

| Phase | Nội dung | Service | Kịch bản / test chính | Ước lượng |
|---|---|---|---|---|
| **P2** | Test cho những gì đã có: S4 (dispute ↔ auto-complete, 100 vòng song song, `-race`), S6 (7 webhook, có đảo thứ tự), S10, bất biến 4.7 #1 #2 #4, `/dev/*` 404 ngoài development/test | escrow (chỉ test) | mục P2 trong CHECKPOINT_LOG | 1 ngày |
| **P3** | Interface 4.1, sandbox + fault (4.6), licensed stub, `ESCROW_PROVIDER` + từ chối khởi động (4.2), `POST /dev/faults`, migration | escrow | idempotency theo command_id; từng mode; config | 1,5 ngày |
| **P4** | Executor + lease + reconcile (4.4), `PROVIDER_MANAGED`, `/admin/provider-commands/:id/resolve`, đồng hồ demo (5), metric | escrow | S1 backend, S5, lease hết hạn → reconcile không gửi lại, bất biến 4.7 #3 | 2 ngày |
| **P5** | EIP-712 (6), `arbiter_wallets`, go-ethereum v1.17.6 | dispute | S2; chữ ký sai/hết hạn/nonce lặp/ví chưa duyệt/ví người khác/sửa amount/evidence mới | 3–4 ngày |
| **P6** | Giao bản sửa (7): `AWAITING_FIX`, R8, R1 theo phiên bản, entitlement phiên bản mới | dispute + asset | S3, S3 quá hạn | 2–3 ngày |
| **P7** | Khiếu nại sau hoàn tất (8), 409 `USE_POST_RELEASE_CLAIM` | escrow + dispute | S7, S4 nhánh từ chối | 2 ngày |
| **P8** | S8 + `verify_proof.py`; cảnh báo anchor (10); kiểm toàn vẹn trước cấp quyền (9) | escrow + asset + monitoring | S8, S9 | 1,5 ngày |
| **P9** | Web: timeline, đếm ngược, nút theo trạng thái (confirm/dispute/claim/chấp nhận offer), trang staff ký quyết định + đăng ký ví, trang verify, banner N5, bảng fault/clock (dev/test) | web | Vitest + UAT tay | 3–4 ngày |
| **P10** | `scripts/escrow_demo.py S1..S10` (stdlib; tạo staff có ví theo O6), mục E2E mới, CI | e2e | S1–S10 | 1,5 ngày |
| **P11** | Giao hàng tối thiểu (11) — **cắt được** | asset + web | tải bị chặn trước `COMPLETED`, xem được trong window, thu hồi sau refund, cảnh báo slide lệch | 2–3 ngày |
| **P12** | `docs/escrow/REPORT_NOTES.md` | docs | — | 0,5 ngày |

Tổng ~20–25 ngày công; bỏ P11 còn ~18–22.

**Kịch bản ↔ phase:** S1 P4 (+ proof P8) · S2 P5 · S3 P6 · S4 P2 + P7 · S5 P4 · S6 P2 · S7 P7 · S8 P8 · S9 P8 · S10 P2. Tất cả chạy lại bằng script ở P10.

---

## 14. Câu hỏi còn mở

| # | Câu hỏi | Đề xuất | Chặn |
|---|---|---|---|
| O4 | Bước thực thi refund của S2 chuyển sang executor | chờ owner chốt Checkpoint 2B | viết lại plan SePay Phần 4 |
| O7 | Ví staff giữ ở `dispute.arbiter_wallets` (đăng ký bằng chữ ký + admin khác duyệt) thay vì đọc ví từ user-service (mục 6.3) | Có | P5 |
| O8 | Bản sửa quá hạn → buyer thắng tự động (R8), không chuyển staff (mục 7) | Có | P6 |
