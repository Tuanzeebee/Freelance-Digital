# P1 — Thiết kế: Verified Escrow Workflow (bản chốt để code)

> **Đối tượng:** owner duyệt; AI agent dùng file này làm nguồn sự thật cho P2–P12. Khi file này lệch với [ESCROW_VERIFIED_WORKFLOW_PLAN.md](../../ESCROW_VERIFIED_WORKFLOW_PLAN.md), file này thắng; khi lệch với code, xem lại [00_GAP_REPORT.md](00_GAP_REPORT.md) rồi hỏi.
> **Ngày:** 05/11/2026, bản 6 (P5: chữ ký lưu bảng riêng, route ví dưới `/staff`, một đồng hồ cho mọi usecase có mốc thời gian; bản 5 sau "OK P4") · **Nhánh:** `feature/escrow` · **ADR:** [ADR-038](../decisions/038-verified-escrow-workflow.md) (Proposed).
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
| O4 | Executor thay bước thực thi refund của S2 (owner 06/11, tách khỏi Checkpoint 2B của plan SePay, xem §14) | P6 |
| O5 | Mặc định `manual`. Service **từ chối khởi động** khi `APP_ENV=production` mà `ESCROW_PROVIDER=sandbox`; có test mọi `/dev/*` trả 404 ở production | P2 (route hiện có), P3, P4 |
| O6 | Staff có ví chỉ tạo trong script seed/demo | P10 |
| (a) | Buyer chấp nhận offer fix thì case **không đóng**: chờ bản sửa có hạn giao, tiền vẫn giữ; đóng khi bản sửa đã giao và qua kiểm R1; quá hạn thì buyer thắng hoặc chuyển staff | P6, mục 7 |
| (b) | Executor: idempotency key = `command_id` gửi kèm mọi lệnh provider; timeout gọi provider < lease (30 s / 60 s); lệnh hết lease mà không rõ kết quả → reconcile, **không gửi lại** | P4, mục 4.4 |

**Vòng 3 (P2, 05/11/2026)**

| # | Quyết định | Áp dụng ở |
|---|---|---|
| P2+ | Thêm test âm: làm hỏng chain của một đơn do test tạo, bộ kiểm bất biến #4 phải báo đỏ | P2 (đã làm) |
| O7 | Giữ `dispute.arbiter_wallets`. Chữ ký đăng ký là EIP-712 với **domain riêng** cho đăng ký trọng tài, có nonce; admin duyệt khác người đăng ký; có `valid_from`/`revoked_at`, **không xoá**; quyết định cũ verify theo ví còn hiệu lực **lúc ký**; lúc ký vẫn kiểm role staff từ auth context của gateway | P5, mục 6.3 |
| O8 | Quá hạn thì buyer thắng tự động (R8), với điều kiện: hạn tính theo **lúc seller nộp** bản sửa, không theo lúc R1 xong; nhắc seller trước hạn 24h; hoàn tiền đi qua executor; R8 ghi vào hash chain; seller vẫn appeal được | P6, mục 7 |
| (a') | Qua R1 chỉ chứng minh file nguyên vẹn, không chứng minh lỗi đã sửa. Bản sửa qua R1 → buyer có **3 ngày kiểm** (xem trước theo Q8); đồng ý hoặc hết hạn không phản hồi → seller thắng; từ chối → staff, **luôn hai người duyệt, có chữ ký EIP-712**; không có offer fix lần 2. Bản sửa không qua R1 → coi như chưa giao, seller nộp lại nếu còn hạn | P6, mục 7 |
| E2E | Từ P3: chạy lại E2E sau mỗi phase | mục 13 |

**Vòng 4 (P3, 05/11/2026)**

| # | Quyết định | Áp dụng ở |
|---|---|---|
| F1 | Sandbox chặn `command_id` dùng lại theo **dấu vân tay** (loại lệnh, đơn, số tiền, tiền tệ, người nhận), không chỉ số tiền | P4, 4.6 |
| F2 | Có mode "provider làm xong nhưng phản hồi mất": `timeout_then_success` (mất do timeout) đã có; thêm `success_response_lost` (làm xong rồi trả lỗi mạng ngay) | P4, 4.6 |
| F3 | `make e2e-reset`: dọn DB asset, Redis, Meilisearch, queue `e2e.*`, tạo lại anvil + deploy registry | P4 |
| F4 | Nhắc 24h: dispute-service phát event `dispute.*` qua outbox + UI đếm ngược; notification-service nhận event → backlog | P6, P9, 7.3 |
| O9 | "Nộp" = upload asset con **và** ký hash; ân hạn 24h chỉ khi phần đang chờ là của hệ thống, hết ân hạn mà hệ thống chưa xong → staff, không R8; chờ 10 phút trước R8 nhưng job đọc lại DB trước khi áp; mốc theo giờ DB lúc API nhận | P6, 7.1, 7.3 |
| O10 | Lõi inspect (stage + endpoint, code + PDF) lên P6, không cắt được; watermark/UI ở P11; thêm log truy cập (file nào, % đã xem) làm bằng chứng dispute, giới hạn số file/dòng; ADR ghi rõ "xem chỉ đọc vẫn copy được"; ước lượng lại | P6, P11, 11, 13 |
| P4a | Licensed "chưa cấu hình" = lỗi dừng, chuyển admin, không retry, không đánh dấu đã trả | P4, 4.4 |
| P4b | Resolve: bắt buộc lý do + mã tham chiếu chuyển khoản, người resolve khác người tạo lệnh, ghi hash chain; đề xuất phương án duyệt hai người (O11) | P4, 4.8 |
| P4c | P4 không đụng luồng hoàn tiền S2; refund qua executor làm ở P6 (O4, §14) | P4: executor chỉ cho payout |

**Vòng 5 (P4, 05/11/2026)**

| # | Quyết định | Áp dụng ở |
|---|---|---|
| O11 = A | Resolve luôn hai bước: người duyệt ≠ người đề xuất, cả hai ∉ người gây ra lệnh; "chưa trả" chỉ duyệt khi vừa Lookup và provider trả "không tìm thấy", kết quả Lookup hiện cho người duyệt; "đã trả" bắt buộc mã tham chiếu; đề xuất quá 24h hết hiệu lực; script demo có đủ 2 admin | P4, 4.8, P10 |
| O12 | Viewer tối thiểu (cây file + text + pdf.js, chưa watermark) ở P9 | P9 |
| R1 | Lý do + mã tham chiếu ở bảng giới hạn quyền + view kiểm toán admin; hash chain chỉ giữ hash | P4, 4.8 |
| R2 | `/dev/clock` tác động mọi luật tính theo hạn ở mọi service của workflow (escrow, dispute); lease/timeout theo giờ thật | P4 (escrow), P5 (dispute), mục 5 |
| R3 | E2E không phụ thuộc thứ tự chạy; `e2e_escrow` tự nối lại mạng anvil kể cả khi fail | P4 |
| R4 | HANDOVER ghi down `0014` cố ý từ chối khi đã có lệnh, khôi phục bằng `migrate force 14` | P4 |
| 6 | P6 chỉ làm phần executor cho refund (O4/O8), không đụng E2/E4/E6/E8 của Checkpoint 2B (chưa duyệt) | P6 |

**Bản 6 (lúc code P5, 05/11/2026, chờ owner xác nhận ở Checkpoint P5)**

| # | Thay đổi so với bản 5 | Lý do |
|---|---|---|
| V6.1 | Chữ ký lưu ở bảng `dispute.decision_signatures` (một dòng một chữ ký), không thêm cột vào `dispute.decisions` | Quyết định four-eyes có **hai** chữ ký (đề xuất nằm trên case tới lúc duyệt, rồi chữ ký duyệt) cho **một** dòng decision; cột trên `decisions` chỉ giữ được một |
| V6.2 | Route ví là `/staff/arbiter-wallets/:id/approve|revoke` (role `ADMIN` kiểm trong usecase), không phải `/admin/arbiter-wallets/...` | Gateway chỉ chuyển `/staff/*` tới dispute-service (`/admin/*` thuộc user-service); không phải sửa gateway |
| V6.3 | Mọi usecase của dispute ghi mốc thời gian được so với mốc của case (case, evidence, report) dùng cùng `Clock`; link evidence 60 s và link email cũng theo đồng hồ đó (phát và kiểm cùng một đồng hồ, tua chỉ làm link ngắn đi) | E2E P5: offset 2 s làm evidence (giờ thật) "trước" quyết định (giờ demo) → appeal 400. Có test hồi quy |
| V6.4 | Quyết định tự động / thoả thuận không có dòng chữ ký; `decided_via` (`deterministic_rule`, `agreement`) đã cho biết lý do, không thêm cột `signed` | Ít cột hơn, cùng thông tin |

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
    Currency  entity.Currency // chỉ VND (Q3)
    Recipient string          // người nhận, không phải dữ liệu cá nhân: "payout_account:<uuid>" (F1)
}

// Fingerprint = SHA-256(kind \n order_id \n amount \n currency \n recipient): cùng command_id phải cùng dấu vân tay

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

Migration `0014` (P4) thêm: `account_id UUID REFERENCES payout_accounts` (người nhận chốt lúc tạo command, không đọc lại tài khoản đang dùng lúc trả), `created_by UUID` (admin gây ra command; `NULL` = hệ thống), `resolved_by`, `resolved_at`, `resolution_outcome` (`succeeded`|`failed`), `resolution_reason` (≤ 500), `resolution_ref` (≤ 128), CHECK `resolved_by IS DISTINCT FROM created_by`.

- `command_id` sinh một lần khi tạo command, **không bao giờ đổi**. Mọi lần gửi lại và mọi lần hỏi đều dùng nó.
- `SUCCEEDED` là trạng thái cuối. Partial unique index + row lock bảo đảm không có hai command thành công cho một payout/refund.
- **`FAILED` chỉ do admin resolve** (vòng 4): admin xác nhận tiền chưa đi. Mọi kết cục không thành công mà máy không tự hết được (reject, "chưa cấu hình", Lookup báo thất bại, vượt số lần gửi/hỏi) đều vào `NEEDS_ADMIN`. Nhờ đó không có vòng lặp "tạo command → bị từ chối → tạo command mới".
- Một command mới (command_id mới) cho cùng payout chỉ được tạo sau khi command cũ `FAILED`; command mới mang `created_by` = admin đã resolve `failed`, nên lần resolve sau phải là người khác.

### 4.4 Executor và reconcile (escrow-worker)

Hằng số (env): `PROVIDER_CALL_TIMEOUT = 30s`, `PROVIDER_LEASE = 60s`; `config.Load` từ chối nếu timeout ≥ lease. `PROVIDER_MAX_SENDS = 5`, `PROVIDER_MAX_LOOKUPS = 10`. Executor chỉ chạy khi `ESCROW_PROVIDER ≠ manual`, và dùng **giờ thật** (lease, backoff là chuyện process sống/chết, không phải giờ demo).

**Phạm vi P4 (P4c): chỉ payout VND.** Refund vẫn đi luồng admin `mark-executed` ở mọi chế độ cho tới khi phần executor cho refund (O4) được code ở P6.

```
Mỗi 10 s:

A. Tạo command (một transaction):
   payout SCHEDULED, VND, seller có payout account BANK đang dùng, chưa có command khác FAILED
   (refund: P6, O4)
   → INSERT provider_commands(command_id = uuid mới, account_id, status PENDING, next_attempt_at = now)
     ON CONFLICT DO NOTHING (partial unique index chặn hai worker cùng tạo)

B. Gửi (mỗi command một transaction ngắn rồi gọi ngoài transaction):
   1. SELECT … WHERE status = 'PENDING' AND next_attempt_at ≤ now FOR UPDATE SKIP LOCKED LIMIT 20
      → status IN_FLIGHT, lease_until = now + 60s, sends += 1; commit
   2. provider.Execute(ctx với timeout 30s, Command{ID: command_id, …})
   3. Ghi kết quả (transaction, khoá payout/refund FOR UPDATE, chỉ khi command còn IN_FLIGHT):
      SUCCEEDED     → áp dụng (mục 4.5), status SUCCEEDED
      ErrRetryable  → PENDING, next_attempt_at = now + backoff(sends): 10s, 30s, 90s, 270s
                      (provider khẳng định chưa thực hiện, gửi lại cùng command_id là an toàn)
      UNKNOWN / hết timeout / lỗi mạng → UNKNOWN, next_attempt_at = now
      ErrRejected / ErrProviderNotConfigured → NEEDS_ADMIN, last_error (dừng, không retry, payout giữ SCHEDULED)
      sends ≥ PROVIDER_MAX_SENDS mà vẫn ErrRetryable → NEEDS_ADMIN

C. Thu hồi lease (một câu UPDATE):
   status = 'IN_FLIGHT' AND lease_until < now → UNKNOWN
   (worker chết hoặc treo giữa chừng: KHÔNG gửi lại, chuyển cho reconcile)

D. Reconcile (nhận việc bằng cách đẩy next_attempt_at, không giữ transaction trong lúc gọi mạng):
   UPDATE … SET lookups += 1, next_attempt_at = now + 30s WHERE status = 'UNKNOWN' AND next_attempt_at ≤ now
     (chọn bằng FOR UPDATE SKIP LOCKED) RETURNING …; commit
   → provider.Lookup(command_id); ghi kết quả chỉ khi command còn UNKNOWN và lookups chưa đổi
      found, SUCCEEDED → áp dụng (mục 4.5), SUCCEEDED
      found, FAILED    → NEEDS_ADMIN
      found=false      → PENDING (provider chưa từng nhận lệnh; gửi lại cùng command_id ở bước B);
                         sends ≥ PROVIDER_MAX_SENDS → NEEDS_ADMIN
      ErrProviderNotConfigured → NEEDS_ADMIN
      lỗi Lookup       → giữ UNKNOWN (đã hẹn lại 30 s ở bước nhận việc)
      lookups ≥ PROVIDER_MAX_LOOKUPS → NEEDS_ADMIN
```

- Executor (bước B) **không bao giờ** gửi lại một command đã `IN_FLIGHT` hay `UNKNOWN`. Chỉ reconcile, sau khi Lookup trả "chưa nhận", mới đưa command về `PENDING`.
- Ghi kết quả ở B3 chỉ áp khi command còn `IN_FLIGHT` (`UPDATE … WHERE status = 'IN_FLIGHT'`). Nếu lease đã bị thu hồi trong lúc gọi (không xảy ra khi timeout 30 s < lease 60 s, nhưng vẫn chặn), kết quả muộn bị bỏ qua và reconcile tự hỏi lại.
- Payout của seller chưa có payout account: không tạo command, payout giữ `SCHEDULED`.
- `NEEDS_ADMIN`: admin kiểm phía provider rồi resolve (mục 4.8).
- Metric: gauge từ DB `escrow_provider_commands_needs_admin`, `escrow_provider_commands_unknown` (package metrics hiện chỉ có gauge không nhãn); counter `escrow_provider_calls_total{op,result}`.
- Khi `ESCROW_PROVIDER ≠ manual`: `POST /admin/payouts/:id/mark-executed` → 409 `PROVIDER_MANAGED`. Refund `mark-executed` giữ nguyên (P4c).

### 4.5 Áp dụng kết quả thành công

Dùng lại phần sau kiểm quyền của `MarkPayoutPaid` (tách thành hàm nội bộ): ledger, outbox `escrow.payout_paid`, đổi trạng thái payout. `executed_ref = provider_ref`, `executed_by = NULL` (hệ thống), `account_id` = tài khoản chốt trong command. Không viết lại logic ledger.

Thêm vào hash chain của đơn một **event ghi chú** (`from_status = to_status` = trạng thái hiện tại, actor `system`, `evidence_hash` = SHA-256 của JSON chuẩn `{command_id, kind, payout_id, provider_ref}`). Hiện payout trả tay không ghi `order_events`; P4 chỉ ghi cho payout qua provider và cho resolve, không đổi luồng tay.

### 4.6 `SandboxEscrowProvider` và fault injection

Provider không chạm DB (quy tắc layer); sandbox nhận interface do repository implement:

```go
type SandboxStore interface {
    RecordExecution(ctx context.Context, cmd Command, ref string) (storedRef string, err error) // ON CONFLICT (command_id) trả ref cũ
    FindExecution(ctx context.Context, commandID uuid.UUID) (ref string, found bool, err error)
    TakeFault(ctx context.Context, kind OpKind) (Fault, error) // trừ remaining; hết thì mode "ok"
}
```

Bảng (cùng migration với 4.3): `escrow.sandbox_operations(command_id PK, kind, amount NUMERIC(78,0), provider_ref, executed_at)`, `escrow.sandbox_faults(kind PK, mode, remaining, latency_ms)`. `0014` thêm `sandbox_operations.fingerprint` (32 byte): gửi lại cùng `command_id` mà dấu vân tay khác → `ErrIdempotencyConflict` (một `ErrRejected`), không thực hiện (F1).

| Mode | `Execute` | `Lookup` sau đó |
|---|---|---|
| `ok` | ghi execution, SUCCEEDED | found, SUCCEEDED |
| `timeout_then_success` | ghi execution rồi chờ quá timeout của ctx | found, SUCCEEDED |
| `timeout_then_not_done` | không ghi, chờ quá timeout | found=false |
| `error_5xx` | không ghi, `ErrRetryable` | found=false |
| `reject_4xx` | không ghi, `ErrRejected` | found=false |
| `success_response_lost` (F2) | ghi execution rồi trả lỗi mạng ngay (không phải lỗi sentinel) | found, SUCCEEDED |
| `latency` + `latency_ms` | ngủ `ms` (≤ 10 000) rồi như `ok`; ctx hết trước thì UNKNOWN, không thực hiện | found, SUCCEEDED / found=false |

Hai mode timeout chờ thật tới khi `ctx` hết hạn, để test đi đúng nhánh timeout của executor. Test đặt timeout ngắn (vd. 200 ms / lease 400 ms) qua config.

`POST /dev/faults {kind, mode, count}` (escrow-service, chỉ development/test, 404 nơi khác) ghi `sandbox_faults`; fault nằm trong DB vì service và worker là hai process.

### 4.7 Bất biến cần test (P2, P4)

1. Với mọi đơn: tổng payout `PAID` + tổng refund `REFUNDED` ≤ số tiền payment đã nhận.
2. Mỗi `txn_group` của ledger cân (trigger đã có; test duyệt toàn bộ ledger sau mỗi kịch bản).
3. Mỗi `command_id` có tối đa một dòng `sandbox_operations`; mỗi payout/refund có tối đa một command `SUCCEEDED` (S5 "không giải ngân hai lần").
4. `VerifyChain` của mọi đơn trả -1 sau mỗi kịch bản.

### 4.8 Resolve `NEEDS_ADMIN`: hai admin (P4b, O11 = A)

Một command `NEEDS_ADMIN` chỉ được giải quyết qua **hai bước, hai admin**:

| Bước | Endpoint (role `ADMIN`) | Quy tắc |
|---|---|---|
| Đề xuất | `POST /admin/provider-commands/:id/resolutions {outcome, reason, transfer_ref}` | Admin X **không** nằm trong `caused_by` của command. `reason` 10–500 ký tự. `succeeded` (đã chuyển ngoài provider) **bắt buộc** `transfer_ref` (mã giao dịch ngân hàng); `failed` (chưa chuyển) không bắt buộc. Mỗi command tối đa một đề xuất đang chờ (409 `PROPOSAL_PENDING`). Hết hạn sau **24h** (`expires_at`). Chưa có gì thay đổi về tiền |
| Lookup | `POST /admin/provider-commands/:id/resolution/lookup` | Hỏi provider ngay lúc đó và ghi kết quả (`lookup_at`, `lookup_found`, `lookup_status`) vào đề xuất đang chờ. `GET /admin/provider-commands/:id/resolution` hiện đề xuất kèm lý do, mã và kết quả Lookup cho người duyệt |
| Duyệt | `POST /admin/provider-commands/:id/resolution/approve` | Admin Y ≠ X và Y ∉ `caused_by` (403 `SAME_ACTOR`). Quá 24h → đề xuất thành `EXPIRED`, 409 `PROPOSAL_EXPIRED`. `failed` chỉ duyệt được khi có Lookup **sau lúc đề xuất**, **≤ 10 phút** trước lúc duyệt và provider trả **"không tìm thấy"** (409 `LOOKUP_REQUIRED`). `succeeded` → payout `PAID`, `executed_by` = Y, `executed_ref = transfer_ref`. `failed` → command `FAILED`; lượt executor sau tạo command mới với `caused_by = {X, Y}` |

- **Lưu trữ:** lý do, mã tham chiếu và kết quả Lookup ở bảng riêng `escrow.provider_resolutions` (migration `0015`; bỏ hai cột lý do/mã khỏi `provider_commands`). Bảng chỉ thêm; được sửa đúng một lần (`PROPOSED` → `APPROVED`/`EXPIRED`); trigger cấm sửa nội dung đề xuất, cấm xoá, cấm người trong `caused_by`; CHECK cấm tự duyệt, cấm duyệt `failed` không có Lookup "không tìm thấy".
- **Quyền:** `REVOKE ALL … FROM PUBLIC`; chỉ escrow-service (chủ bảng) đọc ghi; lý do/mã chỉ ra ngoài qua endpoint admin ở trên và view kiểm toán `admin_read.provider_resolutions` (GRANT cho `admin_reader`, ADR-036). Không vào log. **Giới hạn thật:** ở stack dev/E2E mọi service dùng chung user DB `freelance`, nên quyền DB chỉ tách được khi production dùng role riêng cho từng service (ADR-036); trước đó giới hạn nằm ở API và view.
- **Hash chain:** mỗi bước ghi một note (actor `admin`): đề xuất = hash của `{resolution_id, command_id, step, outcome, reason_sha256, transfer_ref_sha256, proposed_by}`; duyệt = hash của `{resolution_id, command_id, step, outcome, approved_by, lookup_status, lookup_at}`. Proof công khai chỉ thấy hash; ai giữ bản ghi trong bảng thì tính lại được để đối chiếu.
- **Đồng hồ:** hạn 24h và độ mới 10 phút là hạn nghiệp vụ, đi theo đồng hồ demo (mục 5).
- **Demo:** script ở P10 dùng hai tài khoản admin có sẵn của `make seed-admin` (`admin@example.com`, `admin2@example.com`) cho hai bước.
- **Licensed stub:** Lookup trả "chưa cấu hình", nên đề xuất `failed` không bao giờ duyệt được; chỉ `succeeded` (kèm mã chuyển khoản tay) đóng được command. Đúng ý: không ai khẳng định "chưa chuyển" khi provider không trả lời.

---

## 5. Đồng hồ demo và banner

- `POST /dev/clock {advance_seconds}` (escrow-service, chỉ development/test, role `ADMIN`), `GET /dev/clock` trả offset + giờ demo. Chỉ tiến, không lùi; một lần tối đa 400 ngày. Offset ở `escrow.dev_clock` (một dòng).
- `now()` của usecase escrow (service và worker) = `time.Now() + offset`, offset đọc lại từ DB tối đa mỗi giây (đọc lỗi thì giữ offset cũ). Ngoài development/test không có route và không đọc offset. Executor (4.4) và chữ ký webhook dùng giờ thật.
- **Mọi luật tính theo hạn ở mọi service của workflow đi theo cùng đồng hồ demo (vòng 5).** Hiện trạng sau P4: chỉ escrow-service. P5 làm phần dispute-service: `POST /dev/clock` của escrow ghi offset rồi phát `dev.clock_advanced {offset_seconds}` qua outbox (chỉ development/test); dispute-service (chỉ development/test) nhận event, lưu `dispute.dev_clock` và dùng `DevClock` như escrow cho mọi hạn (`RESPONSE_WINDOW`, `REVIEW_SLA`, `APPEAL_WINDOW`, `FREEZE_MAX`, sau này R8/R9 và ân hạn ở P6). Không service nào đọc DB của service khác. Env thời hạn ngắn vẫn dùng được cho stack demo.
- **Giờ thật, không tua:** lease, timeout gọi provider, backoff, khoảng chạy của worker, anchoring, cửa sổ ±300 s của chữ ký SePay, `deadline` của chữ ký EIP-712 (mục 6: chữ ký có hiệu lực thật, không theo giờ demo), TTL access/refresh token, rate limit.
- **Một service, một đồng hồ nghiệp vụ (bản 6, V6.3):** mọi mốc thời gian được đem so với hạn hay với mốc khác (case, event, evidence, report, quyết định, ví trọng tài) ghi bằng cùng `Clock`. Link ngắn hạn phát và kiểm trong cùng service (evidence 60 s, link email) cũng theo `Clock`. Gauge vận hành tính tại `Clock()`, không dùng `now()` của DB.
- **Đã làm ở P5:** dispute-service bật `DevClock` khi `APP_ENV` thô là `development`/`test` (APP_ENV trống không bật dù config mặc định là development), bind queue `dispute-service.dev` cho `dev.clock_advanced`, lưu `GREATEST(offset)` nên giao lại hay đảo thứ tự vô hại.
- Ngoài phạm vi workflow (job-service, asset-service) không theo đồng hồ demo.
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

0. **Role trước, chữ ký sau (O7):** kiểm role staff từ auth context HMAC của gateway (`X-User-Roles`) như hiện nay, cho từng endpoint `decide` / `approve` / appeal. Chữ ký không thay được role, role không thay được chữ ký. Staff bị gỡ role thì bị chặn ở bước này dù ví chưa thu hồi.
1. Tính digest; khôi phục địa chỉ từ chữ ký 65 byte (`crypto.SigToPub`, chuẩn hoá `v` 27/28).
2. Địa chỉ khôi phục phải là ví **đang hiệu lực** của chính người gọi trong `dispute.arbiter_wallets` (mục 6.3) tại thời điểm nhận, khớp theo `X-User-ID`. Không khớp → 403 `SIGNER_NOT_ALLOWED`. `X-User-Wallet` **không** được dùng để quyết định.
3. `amount`, `outcome`, `currency` trong chữ ký phải khớp đúng body request; `evidenceHash` phải bằng hash tính lại từ DB lúc nhận (có evidence mới → 409 `STALE_CASE`, staff tải lại).
4. Hết `deadline` → 400 `SIGNATURE_EXPIRED`; `(signer, nonce)` đã dùng → 409 `NONCE_REUSED` (UNIQUE ở DB).
5. Lưu vào `dispute.decision_signatures` (bản 6, V6.1; append-only, một dòng một chữ ký): `case_id`, `action`, `signer_account`, `arbiter_wallet_id`, `signer_address`, `outcome`, `amount`, `currency`, `evidence_hash`, `nonce`, `deadline` (unix giây đúng như đã ký), `typed_data_hash`, `signature` (65 byte), `signed_at` = lúc nhận theo đồng hồ nghiệp vụ, dùng khi verify lại (chữ ký sống tối đa 15 phút). Event `decision_signed` mang `typed_data_hash` làm payload, nên được neo cùng Merkle root. Chữ ký kiểm **sau** role, trạng thái, claim, trong cùng transaction với quyết định; bị từ chối thì không ghi gì.
6. `DISPUTE_DECISION_SIGNATURE = required | off`, mặc định `off` (giữ hành vi M06); stack demo đặt `required`.
7. Chỉ quyết định của **staff** có chữ ký. Quyết định tự động (R1/R2/R3/R7, R8/R9 mới ở mục 7) và đóng case do hai bên đồng ý không có dòng chữ ký; `decided_via` cho biết lý do (bản 6, V6.4). Từ chối một đề xuất four-eyes không chuyển tiền nên không ký. Flag `off` mà client vẫn gửi chữ ký thì chữ ký vẫn được kiểm đủ.
8. **Verify lại quyết định cũ** (`VerifyStoredSignatures`, `GET /staff/cases/:no/signatures`, dùng ở test và E2E): tính lại digest từ các cột đã lưu (phải bằng `typed_data_hash`), khôi phục địa chỉ, phải bằng `address` của dòng `arbiter_wallet_id` và cùng tài khoản, và `valid_from ≤ signed_at < coalesce(revoked_at, +∞)`. Ví bị thu hồi **sau** khi ký không làm hỏng quyết định cũ; quyết định nhận **sau** lúc thu hồi thì không hợp lệ.

### 6.3 Ví staff trong DB: `dispute.arbiter_wallets` (O7)

dispute-service không đọc được DB của user-service, và user-service chỉ ghi audit log khi link ví (không phát event). Vì vậy dispute-service tự giữ danh bạ ví trọng tài. Bảng **chỉ thêm và điền một lần**, không xoá, để quyết định cũ luôn verify được.

```sql
CREATE TABLE dispute.arbiter_wallets (
    id            UUID PRIMARY KEY,
    account_id    UUID NOT NULL,
    address       TEXT NOT NULL CHECK (address ~ '^0x[0-9a-f]{40}$'),
    reg_nonce     NUMERIC(78,0) NOT NULL,
    reg_deadline  TIMESTAMPTZ NOT NULL,
    proof_sig     BYTEA NOT NULL CHECK (length(proof_sig) = 65),   -- chữ ký ArbiterRegistration
    registered_at TIMESTAMPTZ NOT NULL,
    approved_by   UUID CHECK (approved_by <> account_id),          -- admin khác người đăng ký
    valid_from    TIMESTAMPTZ,                                     -- = lúc duyệt; NULL = chờ duyệt
    revoked_by    UUID,
    revoked_at    TIMESTAMPTZ,                                     -- thu hồi, hoặc từ chối khi còn chờ duyệt
    CHECK ((approved_by IS NULL) = (valid_from IS NULL)),
    CHECK ((revoked_by IS NULL) = (revoked_at IS NULL)),
    CHECK (revoked_at IS NULL OR valid_from IS NULL OR revoked_at >= valid_from),
    UNIQUE (address, reg_nonce)                                    -- chữ ký đăng ký không dùng lại được
);
-- một địa chỉ chỉ thuộc một staff còn sống; mỗi staff tối đa một ví đang dùng hoặc chờ duyệt
CREATE UNIQUE INDEX uq_arbiter_address_live ON dispute.arbiter_wallets(address)    WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX uq_arbiter_account_live ON dispute.arbiter_wallets(account_id) WHERE revoked_at IS NULL;
-- trigger: cấm DELETE; UPDATE chỉ được điền (approved_by, valid_from) một lần và (revoked_by, revoked_at)
-- một lần, mọi cột khác bất biến
```

- **Chữ ký đăng ký, domain riêng:** `EIP712Domain(string name,string version,uint256 chainId)` với `name = "Prova arbiter-registration"`, `version = "1"`, `chainId = 43113`. Domain separator khác domain quyết định (6.1), nên chữ ký đăng ký không bao giờ được chấp nhận như một quyết định và ngược lại. Struct: `ArbiterRegistration(bytes32 accountId,address wallet,uint256 nonce,uint256 deadline)`; `accountId` đệm như `caseId`; `nonce` 128 bit ngẫu nhiên do client sinh; `now < deadline ≤ now + 15 phút`.
- **Đăng ký:** `POST /staff/arbiter-wallets {wallet, nonce, deadline, signature}`. Role staff (`MODERATOR`/`ADMIN`/`SUPER_ADMIN`) từ auth context gateway; `accountId` lấy từ `X-User-ID`, không từ body. Backend khôi phục địa chỉ, phải bằng `wallet` (chứng minh giữ khoá). Nonce lặp → 409 `NONCE_REUSED`; hết hạn → 400 `SIGNATURE_EXPIRED`.
- **Duyệt:** `POST /staff/arbiter-wallets/:id/approve` (bản 6, V6.2), role `ADMIN`/`SUPER_ADMIN` kiểm trong usecase, người duyệt ≠ `account_id` (usecase trả 403, CHECK ở DB chặn lần nữa). Ghi `valid_from = now`.
- **Thu hồi / từ chối:** `POST /staff/arbiter-wallets/:id/revoke`, ghi `revoked_at`. Dòng không bị xoá; đăng ký đã từ chối không duyệt lại được (trigger + CHECK). Staff đổi ví = thu hồi ví cũ rồi đăng ký ví mới.
- **Đọc:** `GET /staff/arbiter-wallets` (admin thấy tất cả, lọc `?state=pending|active|revoked`; staff khác chỉ thấy ví mình), `GET /staff/arbiter-wallets/typed-data?wallet=` và `GET /staff/cases/:no/typed-data?action=&outcome=` trả payload để ký (client thêm `nonce`, `deadline`).
- **Hiệu lực:** ví hiệu lực tại thời điểm t khi `valid_from ≤ t < coalesce(revoked_at, +∞)`. Lúc nhận quyết định dùng t = now (6.2 bước 2); lúc verify lại dùng t = `decided_at` (6.2 bước 8).
- **Nhật ký:** bảng chỉ thêm và điền một lần nên tự nó là nhật ký (ai đăng ký, ai duyệt, ai thu hồi, lúc nào); không thêm bảng audit. Metric `dispute_arbiter_wallets{state}`.
- Phương án khác (để owner biết): user-service phát event `wallet.linked/unlinked` qua outbox để dispute-service chiếu lại. Không chọn vì phải sửa user-service, cần backfill, và link ví không có nghĩa là được phép làm arbiter.

### 6.4 Dependency (O1)

`github.com/ethereum/go-ethereum v1.17.6` (đúng version của blockchain-service, nơi có module anchor) vào `services/dispute-service/go.mod`; chỉ import `crypto`. P5 kiểm `go` directive và `govulncheck` sau khi thêm.

**Web:** `useSignTypedData` của wagmi, ký bằng ví Privy embedded của staff.

**Test vector:** khoá thử cố định, ký bằng viem trong scratchpad (ngoài repo); digest + chữ ký ghi vào test Go kèm comment nguồn sinh.

---

## 7. Giao bản sửa sau offer fix (yêu cầu (a), sửa ở vòng 3: (a'), O8)

Hiện tại buyer chấp nhận offer thì case đóng ngay `favor_seller`, trước khi có bản sửa. Qua R1 cũng chưa đủ: R1 chỉ chứng minh file nguyên vẹn đúng hash seller đã ký, không chứng minh lỗi đã được sửa. Thiết kế mới cho buyer kiểm bản sửa trước khi seller thắng.

### 7.1 Bản sửa là gì (đã kiểm code ở vòng 3)

Bản sửa là **asset con** do chính seller upload với `parent_asset_id` = asset của đơn (luồng `NEW_VERSION` có sẵn: verdict `NEW_VERSION` có `parent_asset_id` → `PASSED`), rồi seller ký `register()` cho `contentHash` mới trên `AssetRegistry` → `REGISTERED`. Đi qua đủ ClamAV, kiểm zip, similarity như mọi asset. `CheckIntegrity` đã nhận `{case_id, asset_id}` nên kiểm R1 bản sửa chỉ cần gửi `asset_id` của asset con; **không cần thêm trường `version`**.

**"Nộp" (O9, vòng 4) = upload asset con + ký hash.** Upload mà chưa ký thì không tính. "Ký" là lúc asset-service nhận tx `register()` của seller qua `POST /assets/:id/register-tx` có sẵn (asset → `REGISTERING`). Mọi mốc là **giờ DB lúc API nhận** (`now()` của Postgres asset-service, không lấy giờ client hay giờ app); P6 kiểm `assets.created_at` có đang lấy giờ DB không, nếu không thì sửa.

asset-service phát một routing key cho asset con (chỉ khi có `parent_asset_id`), qua outbox, cùng transaction với bước đổi trạng thái tương ứng:

`asset.version_progress {asset_id, parent_asset_id, owner_id, stage, uploaded_at, ready_at, signed_at, at}`, `stage` ∈ `uploaded` (tạo asset con) · `ready_to_sign` (`PASSED`, seller ký được) · `signed` (nhận tx, `REGISTERING`) · `registered` · `rejected` (`REJECTED`/`FAILED`/tx revert).

dispute-service chiếu các mốc này vào case (`fix_asset_id`, `fix_uploaded_at`, `fix_ready_at`, `fix_signed_at`, `fix_stage`). Không đọc DB của asset-service.

### 7.2 Máy trạng thái case

```
AWAITING_SELLER ─offer(fix_due_at)─▶ NEGOTIATING ─buyer chấp nhận─▶ AWAITING_FIX            (mới)
                                                 ─buyer từ chối──▶ ANALYZING               (như cũ)

AWAITING_FIX  ─version_progress signed, đúng hạn (bảng 7.3)─▶ FIX_SUBMITTED              (mới)
AWAITING_FIX  ─tới fix_due_at + FIX_EVENT_LAG, kiểm lại DB─▶ (bảng 7.3): R8 · ân hạn · staff

FIX_SUBMITTED ─version_progress registered─▶ gửi dispute.analysis_requested{asset_id = asset con}
FIX_SUBMITTED ─R1/R2/R3 qua─▶ FIX_REVIEW, review_due_at = now + FIX_REVIEW_WINDOW         (mới)
FIX_SUBMITTED ─R1/R2/R3 trượt, hoặc version_progress rejected─▶ AWAITING_FIX  (coi như chưa giao)
FIX_SUBMITTED ─hết ân hạn mà hệ thống chưa xong─▶ IN_REVIEW (staff), không áp R8

FIX_REVIEW ─buyer đồng ý─────────────────▶ CLOSED favor_seller          (agreement "fix_accepted")
FIX_REVIEW ─now > review_due_at──────────▶ APPEAL_WINDOW favor_seller   R9_FIX_REVIEW_TIMEOUT
FIX_REVIEW ─buyer từ chối (lý do + ≥ 1 evidence)─▶ IN_REVIEW, four_eyes = true
              IN_REVIEW → AWAITING_APPROVAL → APPEAL_WINDOW  (luôn hai người, cả hai ký EIP-712)
```

| Tham số (env dispute-service) | Mặc định | Demo |
|---|---|---|
| `FIX_DELIVERY_MAX` (giới hạn `fix_due_at` khi offer, cùng mức 30 ngày hiện có) | 30 ngày | vài phút |
| `FIX_REVIEW_WINDOW` (buyer kiểm bản sửa) | **72h** | vài phút |
| `FIX_REMINDER_BEFORE` (nhắc seller) | **24h** | 1 phút |
| `FIX_EVENT_LAG` (chờ event tới muộn qua queue trước khi quyết) | **10 phút** (O9) | 10 giây |
| `FIX_PROCESSING_GRACE` (ân hạn khi phần đang chờ là của hệ thống) | **24h** (O9) | vài phút |

### 7.3 Quy tắc

**Quyết định ở hạn (O9).** Job chạy lúc `fix_due_at + FIX_EVENT_LAG`. Trước khi quyết, nó **đọc lại case từ DB của dispute-service trong transaction có khoá dòng**, không dùng giá trị đã nạp trước đó. Rồi xét asset con tốt nhất (đi xa nhất) có `uploaded_at ≤ fix_due_at`:

| Tại thời điểm `fix_due_at`, phần đang chờ là | Ví dụ | Kết quả |
|---|---|---|
| không có asset con nào upload trước hạn | seller không nộp | **R8** |
| của **seller**: đã `ready_to_sign` trước hạn nhưng chưa ký trước hạn | seller quên ký | **R8** |
| của **hệ thống**: upload trước hạn nhưng `ready_at > fix_due_at` (ClamAV/similarity còn chạy lúc hạn) | detection chậm | **ân hạn** tới `fix_due_at + FIX_PROCESSING_GRACE`; seller phải ký trong ân hạn |
| của **hệ thống**: đã ký trước hạn, tx chưa xác nhận hoặc R1 chưa xong | Anvil/Fuji chậm | **ân hạn** |

**Hết ân hạn:** nếu phần đang chờ vẫn là của hệ thống (chưa `ready_to_sign`, `REGISTERING`, R1 chưa có kết quả) → `IN_REVIEW` cho staff, ghi lý do `system_pending`, **không áp R8**. Nếu phần đang chờ đã chuyển sang seller (ready trong ân hạn nhưng không ký) → R8.

- **Tiền:** đơn giữ `DISPUTED` suốt thời gian chờ và kiểm; escrow không đổi gì. `dispute.resolved` chỉ phát khi CLOSED/FINAL, như cũ. favor_buyer → escrow tạo refund như mọi dispute. Refund qua executor làm ở P6 (O4/O8, mục 4.4, §14): tới lúc đó R8 refund đi luồng admin hiện tại. Không có đường tiền riêng cho R8.
- **Nộp lại:** bản sửa trượt R1/R2/R3 hoặc bị asset-service từ chối = chưa giao; case về `AWAITING_FIX`, seller upload asset con khác nếu còn hạn (trượt sau hạn thì không còn hạn → R8 ở lượt quét sau; đây là lỗi của bản nộp, không phải hệ thống chậm). Không giới hạn số lần, hạn đã chặn.
- **Nhắc hạn (O8, vòng 4):** `AdvanceDue` quét `AWAITING_FIX` có `fix_due_at − FIX_REMINDER_BEFORE ≤ now` và `fix_reminded_at IS NULL` → ghi `fix_reminded_at`, outbox `dispute.fix_due_soon {case_no, seller_id, fix_due_at}`; bản sửa trượt → outbox `dispute.fix_not_accepted {case_no, seller_id, reason, fix_due_at}`. Web hiện **đếm ngược** tới `fix_due_at` (và tới hết ân hạn nếu đang ân hạn) ở trang case của seller và buyer (P9). notification-service nhận các event này: **backlog** ([2026-11-05-dispute-fix-notifications.md](../backlog/2026-11-05-dispute-fix-notifications.md)).
- **Buyer kiểm (a'):** khi vào `FIX_REVIEW`, outbox `dispute.fix_ready {case_id, order_id, buyer_id, fix_asset_id, review_due_at}` → asset-service cấp entitlement `stage = inspect` cho asset con (nguồn = order của đơn), buyer xem chỉ đọc (mục 11) nhưng **không tải được**. Seller thắng → `dispute.resolved` thêm `fix_asset_id` → asset-service nâng lên `full`. Buyer thắng → refund thu hồi quyền theo order như hiện nay; P6 kiểm việc thu hồi theo order có gồm asset con. Log xem (mục 11) là bằng chứng khi buyer từ chối.
- **Buyer từ chối (a'):** phải có lý do và ít nhất 1 evidence (cùng giới hạn của appeal). Case sang `IN_REVIEW` với `four_eyes = true`: luôn qua `AWAITING_APPROVAL` dù số tiền dưới ngưỡng moderator; cả người quyết và người duyệt ký EIP-712 (mục 6). **Không có offer fix lần 2:** `SellerRespond` chỉ cho offer ở `AWAITING_SELLER`, và không có cạnh nào quay lại đó (cạnh `AWAITING_SELLER → NEGOTIATING` là đường duy nhất). Test khẳng định điều này.
- **Appeal (O8):** R8 và R9 đi qua `APPEAL_WINDOW` như mọi luật tự động nên bên thua (seller với R8, buyer với R9) appeal được theo luật có sẵn. Đóng do buyer đồng ý là agreement nên không appeal.
- **Hash chain (O8):** mọi bước trên đi qua `transition()` nên đều có `case_events` (luật trong `action`/summary, hash payload: `fix_asset_id`, các mốc `uploaded_at`/`ready_at`/`signed_at`, kết quả R1, lý do ân hạn), được neo cùng Merkle root của dispute. Phía escrow, refund ghi `order_events` như cũ.
- **Nhiều buyer cùng asset:** mỗi case `AWAITING_FIX` của cùng seller và asset cha nhận cùng một asset con, xử lý độc lập.
- **Buyer không vừa ý sau khi đã đồng ý:** vẫn còn khiếu nại sau hoàn tất (mục 8).

### 7.4 Kịch bản S3

1. dispute → seller offer fix → buyer chấp nhận → `AWAITING_FIX`.
2. Seller upload asset con + ký hash mới → `FIX_SUBMITTED` → `REGISTERED` → R1 qua → `FIX_REVIEW`; buyer xem chỉ đọc.
3. Nhánh: buyer đồng ý → CLOSED favor_seller → đơn `COMPLETED`, buyer có quyền `full` trên asset con · hết 72h → R9 → appeal window → CLOSED favor_seller · buyer từ chối → staff hai người ký → kết quả bất kỳ.
4. Nhánh lỗi: bản sửa trượt R1 → `AWAITING_FIX` → nộp lại đúng hạn → tiếp bước 2 · không nộp → nhắc 24h trước → quá hạn → R8 → appeal window → CLOSED favor_buyer → refund → `REFUNDED` · upload sát hạn, detection còn chạy lúc hạn → ân hạn → seller ký trong ân hạn → tiếp bước 2 · tx chưa xác nhận hết ân hạn → staff.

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

**Đã làm (P7, 18/11/2026, [ADR-053](../decisions/053-order-problem-reports-post-release-claims.md)).** Lệch so với trên: không có cột `case_id` (case tìm theo `order_id`); `dispute.resolved` dùng trường `kind` có sẵn thay cho `case_kind`; case `post_release` bỏ qua ANALYZING và rule tự động; `favor_buyer` cần amount ≥ 1 (amount 0 chỉ đi bằng `favor_seller`).

---

## 9. S9 và toàn vẹn bản giao

**S9 (bản chốt):** bản lưu trên server của phiên bản đơn đã mua khác `contentHash` seller đã ký trong `AssetRegistry` (bị tráo hoặc hỏng) → không cấp quyền tải, ghi audit + metric; buyer khiếu nại → luật `R1_HASH_MISMATCH` có sẵn quyết `favor_buyer` → hoàn tiền.

Kiểm ở asset-service lúc nhận `payment.completed`, trước khi cấp quyền: dùng lại `CheckIntegrity` (giải mã + so hash). Cache kết quả theo `(asset_id, asset_version)` 24h. Bản sửa ở mục 7 là asset con nên được kiểm R1 riêng bằng `asset_id` của nó.

---

## 10. Anchoring và cảnh báo

- Giữ SHA-256, Merkle tách miền, self-transfer `data=root`, `GET /orders/:id/proof`, `scripts/verify_proof.py`. Lỗi anchor không chặn tiền (HANDOVER nguyên tắc 7). Không anchor-before-release (Q10).
- **Cảnh báo (Q10):** `rule_files` trong `monitoring/prometheus/prometheus.yml` + `monitoring/prometheus/alerts.yml`: `EscrowAnchorLagHigh: escrow_anchor_lag_seconds > 1800 for 10m` (3 × `ANCHOR_INTERVAL` 10 phút), cùng luật cho dispute/job nếu có metric tương ứng (kiểm ở P8). Chưa có Alertmanager: cảnh báo hiện ở trang Alerts của Prometheus và panel Grafana có ngưỡng; gửi thông báo ra ngoài để backlog.
- **S8:** `services/escrow-service/scripts/tamper_demo.py` (stdlib) chỉ chạy khi DB/host là stack demo (`p3e2e`), dùng `SET session_replication_role = replica` trong session superuser để vượt trigger append-only, sửa một dòng `order_events`. `verify_proof.py` in **seq của event đầu tiên bị lệch và id batch** thay vì chỉ exit 1.

---

## 11. Giao hàng tối thiểu (Q8, O2)

**Tách hai phần (O10, vòng 4):** buyer kiểm bản sửa (mục 7, (a')) cần xem chỉ đọc, nên **lõi xem** (`entitlements.stage`, endpoint inspect cho code + PDF, log truy cập, giới hạn xem) chuyển lên **P6** và **không cắt được**. Watermark, UI xem, cờ `DELIVERY_MODE` (chặn tải bản gốc trước `escrow.completed`) và đếm slide pptx ở P11.

**Hạn chế phải nói rõ (ADR-038 D11):** xem chỉ đọc **vẫn copy được** (chụp màn hình, chép tay, đọc lưu lượng mạng). Inspect, watermark và log chỉ răn đe và để lại bằng chứng; chúng không ngăn được việc lấy nội dung đã xem.

| Mục | Thiết kế |
|---|---|
| Cờ | `DELIVERY_MODE = immediate \| inspect_then_download` ở asset-service; **mặc định `immediate`** (hành vi M03), stack demo đặt `inspect_then_download`. Cắt phase thì không đổi gì |
| Quyền | `entitlements` thêm `stage` (`inspect` \| `full`), dữ liệu cũ = `full` (**P6**). Bản sửa: `dispute.fix_ready` → `inspect`, `dispute.resolved` favor_seller có `fix_asset_id` → `full` (**P6**). Bản gốc khi `inspect_then_download`: `payment.completed` → `inspect`; `escrow.completed` → `full` (asset-service bind thêm routing key) (**P11**); refund thu hồi như cũ |
| Tải | `IssueDownload` chỉ khi `stage = full` (hoặc chủ asset) |
| Xem (**P6**) | `GET /assets/:id/inspect/tree`, `GET /assets/:id/inspect/file?path=&from=&to=` cho buyer `inspect`/`full`. **Code:** file text theo whitelist đuôi, UTF-8, `text/plain`, trả theo **khoảng dòng** (tối đa 500 dòng một lần), để server đo được đã xem bao nhiêu. **Slide:** `.pdf` trong gói, ≤ 10 MB, `inline`, `Cache-Control: no-store`, render bằng pdf.js (đã có). File khác chỉ hiện tên |
| Log truy cập (**P6**, O10) | Bảng append-only `asset.inspect_access_log(id, asset_id, account_id, order_id, path, kind code\|pdf, from_line, to_line, total_lines, at)` (trigger cấm UPDATE/DELETE). **% đã xem** do server đo: code = số dòng khác nhau đã trả / tổng số dòng của các file text; PDF = đã trả cả file hay chưa (server không biết trang nào được đọc; số trang web báo về chỉ ghi kèm nhãn `client_reported`, không dùng để quyết). Làm bằng chứng dispute: khi buyer từ chối bản sửa hoặc mở dispute, dispute-service gửi `dispute.inspect_summary_requested {case_id, asset_id, account_id}`; asset-worker trả `asset.inspect_summary {files_viewed, lines_viewed, lines_total, pct, pdf_served, first_at, last_at}`; dispute lưu như evidence hệ thống (hash vào `case_events`). Không đọc chéo DB |
| Giới hạn xem (**P6**, O10) | Env asset-service: `INSPECT_MAX_FILES` = 200 file khác nhau mỗi (buyer, asset), `INSPECT_MAX_LINES_PER_DAY` = 20 000 dòng mỗi (buyer, asset), `INSPECT_MAX_PDF_PER_DAY` = 20 lượt tải PDF. Vượt → 429 `INSPECT_LIMIT`, có ghi log. Giới hạn đọc zip như M03 (`go-filescan`) |
| Đếm slide (O2) | Với mỗi `X.pptx` trong gói, server mở pptx (zip lồng trong zip, giới hạn kích thước) và đếm entry `ppt/slides/slideN.xml`; tree trả `slide_count` + PDF cùng tên `X.pdf` nếu có. Web lấy số trang PDF từ pdf.js; **lệch, hoặc không có PDF cùng tên → cảnh báo buyer** "Bản PDF có thể không khớp file trình chiếu gốc (N slide / M trang)". Render pptx trên server: backlog |
| Watermark (**P11**) | lớp phủ trên web: tên tài khoản buyer + thời điểm, lặp chéo vùng xem |
| An toàn hiển thị | Không render HTML/Markdown (chống XSS); `nosniff`; giới hạn số file/kích thước khi đọc zip |

---

## 12. Migration

Quy tắc (ADR-038 D12): **số migration = số lớn nhất đang có của service + 1, cấp lúc tạo**. Escrow đang ở `0012`; dispute `0007`; asset `0009`.

| Phase | Service | Nội dung |
|---|---|---|
| P3 | escrow | `provider_commands`, `sandbox_operations`, `sandbox_faults` |
| P3 | escrow | (đã áp) `0013_provider_commands` |
| P4 | escrow | `0014`: `dev_clock`; `sandbox_operations.fingerprint`; mode `success_response_lost`; `provider_commands` thêm `account_id`, `created_by`, cột resolve. `0015`: `provider_resolutions` (hai admin), view `admin_read.provider_resolutions`; `created_by` → `caused_by UUID[]`, bỏ cột lý do/mã khỏi `provider_commands`. Down của cả hai **từ chối** khi đã có dữ liệu |
| P5 | dispute | (đã áp) `0008_signed_decisions`: `dev_clock` (mục 5); `arbiter_wallets` (6.3, trigger cấm DELETE và chỉ điền một lần); `decision_signatures` (append-only, UNIQUE `(signer_address, nonce)`, bản 6 V6.1); view `admin_read.arbiter_wallets`, `admin_read.decision_signatures`. Down **từ chối** khi đã có ví |
| P6 | dispute | trạng thái `AWAITING_FIX`, `FIX_SUBMITTED`, `FIX_REVIEW`; cột `fix_due_at` (nếu chưa tách khỏi `offer` JSONB), `fix_asset_id`, `fix_uploaded_at`, `fix_ready_at`, `fix_signed_at`, `fix_stage`, `fix_grace_until`, `fix_reminded_at`, `review_due_at`, `four_eyes` |
| P6 | asset | `entitlements.stage`; `inspect_access_log` (append-only); outbox event `asset.version_progress`, `asset.inspect_summary` |
| P7 | escrow + dispute | `post_release_claims`, CHECK `refunds.reason`; CHECK `cases.kind` thêm `post_release` |
| P8 | asset | cache kết quả toàn vẹn theo `(asset_id, asset_version)` nếu cần bảng |

Mỗi migration có `.down.sql`, test up/down/up trên DB test, và SQL được trình ở checkpoint của phase.

---

## 13. Phase thực thi

Mỗi phase: test viết cùng code, test xanh (không skip), commit Conventional Commits, ghi `CHECKPOINT_LOG.md`, **dừng** chờ `OK P<n>`. **Từ P3, sau mỗi phase chạy lại E2E** (`e2e_escrow.py`, `e2e_dispute.py`, `e2e_p6.py`, cộng E2E của service bị sửa) trên stack `p3e2e` dựng lại từ image mới, ghi số check vào CHECKPOINT_LOG.

| Phase | Nội dung | Service | Kịch bản / test chính | Ước lượng |
|---|---|---|---|---|
| **P2** | Test cho những gì đã có: S4 (dispute ↔ auto-complete, 100 vòng song song, `-race`), S6 (7 webhook, có đảo thứ tự), S10, bất biến 4.7 #1 #2 #4, `/dev/*` 404 ngoài development/test | escrow (chỉ test) | mục P2 trong CHECKPOINT_LOG | 1 ngày |
| **P3** | Interface 4.1, sandbox + fault (4.6), licensed stub, `ESCROW_PROVIDER` + từ chối khởi động (4.2), `POST /dev/faults`, migration | escrow | idempotency theo command_id; từng mode; config | 1,5 ngày |
| **P4** | Executor **chỉ cho payout** + lease + reconcile (4.4), `PROVIDER_MANAGED`, resolve có lý do + mã tham chiếu + khác người tạo + hash chain (4.8), fingerprint sandbox, mode `success_response_lost`, đồng hồ demo (5), metric, `make e2e-reset` | escrow | S1 backend, S5, lease hết hạn → reconcile không gửi lại, licensed → admin không retry, bất biến 4.7 #3 | 3 ngày |
| **P5** | EIP-712 (6), `arbiter_wallets` (domain đăng ký riêng, duyệt khác người, thu hồi không xoá), verify quyết định cũ theo ví hiệu lực lúc ký, go-ethereum v1.17.6; đồng hồ demo ở dispute-service qua `dev.clock_advanced` (5) | dispute (+ escrow phát event) | S2; chữ ký sai/hết hạn/nonce lặp/ví chưa duyệt/ví đã thu hồi/ví người khác/sửa amount/evidence mới/chữ ký đăng ký dùng làm quyết định/mất role staff; quyết định cũ vẫn verify sau khi thu hồi ví | 3–4 ngày |
| **P6** | Giao bản sửa (7): `AWAITING_FIX` → `FIX_SUBMITTED` → `FIX_REVIEW`, "nộp" = upload + ký, bảng quyết định ở hạn + ân hạn → staff, R9, event nhắc 24h qua outbox, buyer từ chối → hai người ký; lõi xem chỉ đọc + log truy cập + giới hạn (11) | dispute + asset | S3 các nhánh của 7.4; event tới muộn; detection chậm → ân hạn; tx kẹt → staff; không có offer lần 2; R8 ghi chain + appeal được; % đã xem; 429 khi vượt giới hạn | 5–6 ngày |
| **P7** ✅ | Khiếu nại sau hoàn tất (8), 409 `USE_POST_RELEASE_CLAIM` (xong 18/11, ADR-053) | escrow + dispute | S7, S4 nhánh từ chối | 2 ngày |
| **P8** | S8 + `verify_proof.py`; cảnh báo anchor (10); kiểm toàn vẹn trước cấp quyền (9) | escrow + asset + monitoring | S8, S9 | 1,5 ngày |
| **P9** | Web: timeline, đếm ngược (claim window, hạn bản sửa, ân hạn, hạn kiểm), nút theo trạng thái (confirm/dispute/claim/chấp nhận offer/đồng ý hoặc từ chối bản sửa), trang staff ký quyết định + đăng ký ví + resolve provider command, trang verify, banner N5, bảng fault/clock (dev/test) | web | Vitest + UAT tay | 3–4 ngày |
| **P10** | `scripts/escrow_demo.py S1..S10` (stdlib; tạo staff có ví theo O6; dùng hai admin của `make seed-admin` cho resolve hai bước), mục E2E mới, CI | e2e | S1–S10 | 1,5 ngày |
| **P11** | UI xem chỉ đọc + watermark, `DELIVERY_MODE`, đếm slide (11) | asset + web | tải bản gốc bị chặn trước `COMPLETED`, xem được trong window, thu hồi sau refund, cảnh báo slide lệch | 2,5–3 ngày |
| **P12** | `docs/escrow/REPORT_NOTES.md` | docs | — | 0,5 ngày |

**Ước lượng lại (vòng 4):** P2 1 · P3 1,5 · P4 3 · P5 3–4 · P6 5–6 · P7 2 · P8 1,5 · P9 3–4 · P10 1,5 · P11 2,5–3 · P12 0,5 → **~25–29 ngày công** (bản 3: 22–27). Đã xong P2–P3 (2,5). P11 không còn cắt trọn được nếu muốn buyer kiểm bản sửa trên web (O12).

**Kịch bản ↔ phase:** S1 P4 (+ proof P8) · S2 P5 · S3 P6 · S4 P2 + P7 · S5 P4 · S6 P2 · S7 P7 · S8 P8 · S9 P8 · S10 P2. Tất cả chạy lại bằng script ở P10.

---

## 14. Câu hỏi còn mở

| # | Câu hỏi | Đề xuất | Chặn |
|---|---|---|---|
| — | (không còn câu hỏi mở) | | |

Đã đóng ở vòng 3: O7 (giữ `arbiter_wallets`, mục 6.3), O8 (R8 có điều kiện, mục 7). Đã đóng ở vòng 4: O9 (mục 7.3), O10 (mục 11). Đã đóng ở vòng 5: O11 = A (mục 4.8), O12 (viewer tối thiểu ở P9). Đã đóng 05/11 (owner "Chốt O13, O14"): O13 = giữ V6.1–V6.4 như đã code ở P5; O14 = nâng `amqp091-go` lên v1.14.0 cho cả 7 service ở nhánh riêng `fix/amqp091-1.14` (từ `main`), ngoài workflow escrow. Đã đóng 06/11 (owner chọn (b)): O4/O8: refund S2 và refund R8 đi qua executor. Checkpoint 2B của plan SePay (E2/E4/E6/E8 + UAT) CHƯA duyệt. P6 làm phần executor cho refund và không đụng E2/E4/E6/E8. Luồng admin `mark-executed` cho refund chỉ còn tới khi phần này được code.
