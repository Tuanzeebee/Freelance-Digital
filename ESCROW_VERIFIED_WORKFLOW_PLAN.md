# PROVA — Verified Escrow Workflow: Implementation Plan

> **Đối tượng đọc:** AI coding agent (Claude Code hoặc tương đương) và người review (Tuấn).
> **Mục tiêu:** Xây luồng mua source code có escrow mô phỏng, tranh chấp, hoàn tiền, giải ngân an toàn và bằng chứng toàn vẹn neo trên Avalanche. Phạm vi là **Capstone Demo**, không xử lý tiền thật.
> **Chế độ thực thi:** **Checkpoint-gated.** Agent làm xong một phase thì DỪNG, ghi checkpoint và chờ người duyệt. Không tự chạy sang phase sau.

---

## 0. Quy tắc cho AI agent (đọc trước khi làm gì)

1. **Phân tích trước, code sau.** Phase 0 chỉ đọc source và viết báo cáo, không sửa bất kỳ file nào ngoài `docs/escrow/`.
2. **Code hiện có là nguồn sự thật.** Plan này đề xuất tên bảng, interface, endpoint. Nếu repo đã có thứ tương đương (`escrow-service`, `dispute-service`, `AssetRegistry.sol`, tích hợp SePay trên nhánh `feature/payment`, ADR-037, `PROJECT_ROADMAP.md`) thì **tái sử dụng hoặc mở rộng**, không viết lại song song. Mọi chỗ lệch giữa plan và code phải ghi vào Gap Report và hỏi trước khi quyết.
3. **Giao thức checkpoint.** Cuối mỗi phase:
   - Thêm một mục vào `docs/escrow/CHECKPOINT_LOG.md` theo mẫu ở §13.
   - In tóm tắt ngắn: đã làm gì, file nào đổi, test nào chạy và kết quả, quyết định nào cần người duyệt.
   - **Dừng.** Chỉ tiếp tục khi người review trả lời `OK P<n>` hoặc đưa yêu cầu sửa.
4. **Không tự quyết các mục trong §12 (Open Decisions).** Dùng giá trị mặc định đã ghi, đặt thành config và đánh dấu `// DECISION-<id>`.
5. **Mỗi phase phải có test tự động chạy xanh** trước khi xin checkpoint. Không được bỏ qua hay skip test để cho qua.
6. **Commit nhỏ, theo phase**, message dạng `escrow(P<n>): <mô tả>`. Không push và không merge vào nhánh chính nếu chưa được yêu cầu.
7. **Không bịa.** Chưa chắc API của SePay, Avalanche hay thư viện nào thì đọc tài liệu hoặc code có sẵn. Không đoán chữ ký hàm.

---

## 1. Bối cảnh và ràng buộc không được vi phạm (Non-negotiables)

| # | Ràng buộc | Lý do |
|---|-----------|-------|
| N1 | **Không có tiền thật.** Không dùng SePay Live key, không tài khoản ngân hàng thật trong code, seed hay config. | Demo đồ án; tránh rủi ro pháp lý thu hộ/chi hộ. |
| N2 | Prova **không bao giờ là nơi giữ tiền** trong thiết kế production. Mọi giữ, giải ngân, hoàn tiền đi qua `EscrowProvider`. | Production sẽ dùng ngân hàng hoặc tổ chức trung gian thanh toán được cấp phép. |
| N3 | **Không dùng crypto/token làm phương tiện thanh toán.** Blockchain chỉ lưu hash, Merkle root, chữ ký và trạng thái. Không lưu giá trị chuyển nhượng. | Quy định Việt Nam. |
| N4 | Simulator **không mang tên ngân hàng hay PSP thật** (không "BIDV Simulator", "Techcombank Mock", ...). Dùng tên `SandboxEscrowProvider`. | Không tự nhận liên kết khi chưa được chấp thuận. |
| N5 | UI ở chế độ sandbox phải luôn hiện banner: **"Môi trường thử nghiệm — giao dịch mô phỏng, không có tiền thật."** Không gọi số dư giả lập là "tiền được bảo đảm". | Trung thực với người dùng và hội đồng. |
| N6 | `LicensedEscrowProvider` chỉ là **stub**. Mọi method trả `ErrProviderNotConfigured`, và feature flag mặc định là `sandbox`. | Production chờ hợp đồng và rà soát pháp lý. |
| N7 | Số tiền là **số nguyên VND (int64)**. Không dùng float. | Tránh sai số. |

---

## 2. Phạm vi

**Trong phạm vi (In):**
- State machine escrow đầy đủ, có hẹn giờ (timer).
- Nhận webhook SePay Test Mode: xác thực, lọc trùng, khớp số tiền.
- `EscrowProvider` adapter, `SandboxEscrowProvider` có giả lập lỗi (fault injection).
- Sổ cái kép (double-entry ledger) mô phỏng, reserve, thu hồi sau giải ngân.
- Dispute: bằng chứng, arbiter ký EIP-712, hoàn tiền toàn phần hoặc một phần, vòng sửa lỗi có giới hạn.
- Giao hàng số an toàn: bản mã hóa, cấp khóa khi giải ngân, đối chiếu hash với `AssetRegistry`.
- Hash chain mọi sự kiện, Merkle batch, neo root lên Avalanche (Fuji testnet), công cụ verify.
- Kịch bản demo S1–S9 (§11) chạy được bằng script và test e2e.

**Ngoài phạm vi (Out):**
- Tích hợp ngân hàng hoặc PSP thật, KYC thật, khấu trừ thuế thật. Chỉ để chỗ mở rộng trong ledger: cột `tax_withholding` mặc định 0.
- Hàng hóa vật lý và vận chuyển.
- Token, NFT có giá trị thanh toán.

---

## 3. Kiến trúc mục tiêu

```mermaid
flowchart TD
    A["Buyer đặt mua"] --> B["SePay Test Mode<br/>webhook tiền vào (lọc trùng theo id)"]
    B --> C["SandboxEscrowProvider<br/>FUNDED (HELD)"]
    C --> D["Giao bản mã hóa / kiểm tra trong sandbox<br/>hash khớp AssetRegistry (EIP-712)"]
    D --> E{"Kết quả hoặc hết hạn kiểm tra"}
    E -->|"Đạt / hết hạn"| R["RELEASE_PENDING<br/>khóa + kiểm tra không có dispute"]
    R --> F["Giải ngân (100% - reserve)<br/>reserve giữ N ngày"]
    E -->|"Có lỗi"| G["Dispute Service"]
    G --> H{"Arbiter quyết định (ký EIP-712)"}
    H -->|"Hoàn toàn phần / một phần"| I["Refund + thu hồi license"]
    H -->|"Seller sửa, tối đa 2 lần"| D
    H -->|"Seller quá hạn"| I
    F --> L["Khiếu nại sau giải ngân"] --> M["Trừ reserve / bù trừ doanh thu sau"]
    C & R & F & G & I & M -.->|"mỗi sự kiện"| J["Hash chain → Merkle root theo lô"]
    J --> K["Neo root lên Avalanche (EvidenceAnchor)"]
```

**Ranh giới service (đề xuất, chỉnh theo repo):**

| Thành phần | Trách nhiệm |
|------------|-------------|
| `escrow-service` | State machine, ledger, timer worker, release/refund orchestration, `EscrowProvider` adapter |
| `payment-ingest` (module trong escrow-service hoặc service riêng) | Webhook inbox SePay, xác thực, lọc trùng, khớp đơn |
| `dispute-service` | Mở dispute, bằng chứng, quyết định arbiter (EIP-712) |
| `evidence-service` (module) | Hash chain, Merkle batch, anchor lên chuỗi, API verify/proof |
| `delivery` (module) | Mã hóa artifact, cấp khóa, sandbox preview, thu hồi license |
| Contracts | `AssetRegistry.sol` (đã có) + `EvidenceAnchor.sol` (mới, xem DECISION-D7) |

Giao tiếp: REST nội bộ hoặc RabbitMQ theo pattern hiện có của repo. Event dùng **outbox pattern** (§7).

---

## 4. Domain model — State machine

### 4.1 Trạng thái

| State | Ý nghĩa |
|-------|---------|
| `CREATED` | Đơn được tạo, chưa phát QR |
| `AWAITING_PAYMENT` | Đã phát QR/VA, có `payment_expires_at` |
| `EXPIRED` | Hết hạn không thanh toán (terminal) |
| `AMOUNT_MISMATCH` | Tiền vào khác số tiền đơn, chờ xử lý thủ công |
| `FUNDED` | Provider xác nhận đang giữ tiền |
| `DELIVERED` | Đã cấp quyền truy cập bản kiểm tra; bắt đầu `inspection_deadline` |
| `DISPUTED` | Buyer mở khiếu nại trong thời gian kiểm tra |
| `REVISION_REQUESTED` | Arbiter cho seller sửa lỗi; `revision_count ≤ MAX_REVISIONS`, có `revision_deadline` |
| `RELEASE_PENDING` | Đã khóa để giải ngân; lệnh gửi provider đang xử lý |
| `RELEASED` | Đã giải ngân (trừ reserve); khóa giải mã đã cấp cho buyer |
| `REFUND_PENDING` | Lệnh hoàn tiền đang xử lý |
| `REFUNDED` | Hoàn toàn phần (terminal, trừ phần đối soát) |
| `PARTIALLY_REFUNDED` | Hoàn một phần; phần còn lại chuyển sang `RELEASE_PENDING` |
| `RECONCILE_REQUIRED` | Provider trả kết quả không xác định (timeout/5xx); chờ job đối soát |
| `POST_RELEASE_CLAIM` | Khiếu nại sau giải ngân, còn trong `claim_window` |
| `CLOSED` | Hết `reserve_hold_days`, reserve đã trả cho seller (terminal) |

### 4.2 Bảng chuyển trạng thái (nguồn sự thật cho code và test)

| Từ | Sự kiện / điều kiện | Đến | Ai kích hoạt |
|----|---------------------|-----|--------------|
| CREATED | `issue_payment` | AWAITING_PAYMENT | buyer |
| AWAITING_PAYMENT | webhook hợp lệ, `amount == order.amount` | FUNDED | system (payment-ingest) |
| AWAITING_PAYMENT | webhook hợp lệ, `amount != order.amount` | AMOUNT_MISMATCH | system |
| AWAITING_PAYMENT | `now > payment_expires_at` | EXPIRED | timer |
| AMOUNT_MISMATCH | admin chọn hoàn hoặc chấp nhận | REFUND_PENDING / FUNDED | admin |
| FUNDED | `grant_inspection_access` thành công | DELIVERED | system |
| DELIVERED | buyer `accept` | RELEASE_PENDING | buyer |
| DELIVERED | `now > inspection_deadline` và không có dispute | RELEASE_PENDING | timer |
| DELIVERED | buyer `open_dispute` (trước deadline) | DISPUTED | buyer |
| DISPUTED | quyết định `REFUND_FULL` | REFUND_PENDING | arbiter |
| DISPUTED | quyết định `REFUND_PARTIAL(x)` | REFUND_PENDING (cờ partial) | arbiter |
| DISPUTED | quyết định `REVISE` và `revision_count < MAX` | REVISION_REQUESTED | arbiter |
| DISPUTED | quyết định `REJECT_DISPUTE` | RELEASE_PENDING | arbiter |
| DISPUTED | seller không phản hồi quá `dispute_response_deadline` | REFUND_PENDING | timer |
| REVISION_REQUESTED | seller nộp bản sửa (hash mới đã ký) | DELIVERED (reset `inspection_deadline`) | seller |
| REVISION_REQUESTED | `now > revision_deadline` | REFUND_PENDING | timer |
| RELEASE_PENDING | provider `release` OK | RELEASED | system |
| RELEASE_PENDING | provider kết quả không xác định | RECONCILE_REQUIRED | system |
| REFUND_PENDING | provider `refund` OK, full | REFUNDED | system |
| REFUND_PENDING | provider `refund` OK, partial | PARTIALLY_REFUNDED → RELEASE_PENDING (phần còn lại) | system |
| REFUND_PENDING | provider kết quả không xác định | RECONCILE_REQUIRED | system |
| RECONCILE_REQUIRED | job đối soát hỏi provider: đã thực hiện | RELEASED / REFUNDED | reconcile job |
| RECONCILE_REQUIRED | job đối soát: chưa thực hiện | quay lại *_PENDING (retry cùng idempotency key) | reconcile job |
| RELEASED | buyer `post_release_claim` trong `claim_window` | POST_RELEASE_CLAIM | buyer |
| POST_RELEASE_CLAIM | arbiter chấp nhận | RELEASED (+ clawback từ reserve / bù trừ) | arbiter |
| POST_RELEASE_CLAIM | arbiter bác | RELEASED | arbiter |
| RELEASED | `now > released_at + reserve_hold_days` và không có claim mở | CLOSED (trả reserve) | timer |

**Quy tắc bắt buộc:**
- Mọi chuyển trạng thái đi qua **một hàm duy nhất** (`Transition(ctx, orderID, event, expectedFrom)`). Hàm này kiểm tra bảng trên, ghi `escrow_events` (hash chain) và outbox **trong cùng một DB transaction**.
- Chuyển trạng thái không có trong bảng thì trả `ErrInvalidTransition` và có test cho từng cặp không hợp lệ quan trọng.
- `open_dispute` chỉ hợp lệ khi state là `DELIVERED`. Khi state đã là `RELEASE_PENDING` thì **từ chối** và hướng buyer sang `post_release_claim`. Đây là lõi của kịch bản S4.

### 4.3 Timer

- Không dùng timer trong bộ nhớ. Mỗi đơn có cột deadline (`payment_expires_at`, `inspection_deadline`, `dispute_response_deadline`, `revision_deadline`, `reserve_release_at`).
- Một **timer worker** chạy định kỳ (mặc định 10 giây), lấy việc bằng `SELECT ... WHERE <deadline> < now() ... FOR UPDATE SKIP LOCKED LIMIT n`, rồi gọi `Transition`.
- Có thể tua nhanh thời gian cho demo bằng `CLOCK_OFFSET` hoặc inject `Clock` interface. **Bắt buộc dùng `Clock` interface** để test được.

### 4.4 Vai trò

`buyer`, `seller`, `arbiter`, `admin`, `system`. Arbiter tách khỏi admin. Quyết định của arbiter phải có chữ ký EIP-712 (§8.3).

---

## 5. Data model (PostgreSQL — đề xuất)

> Kiểm tra migration hiện có trước. Ưu tiên ALTER bảng có sẵn hơn tạo bảng trùng nghĩa.

```sql
-- Đơn escrow
escrow_orders (
  id                 uuid pk,
  listing_id         uuid not null,
  asset_content_hash bytes32/char(66) not null,   -- hash đã đăng ký trong AssetRegistry
  buyer_id, seller_id uuid not null,
  amount_vnd         bigint not null check (amount_vnd > 0),
  fee_vnd            bigint not null default 0,
  reserve_vnd        bigint not null default 0,
  state              text not null,
  version            int not null default 0,       -- optimistic lock
  revision_count     int not null default 0,
  payment_code       text unique,                  -- mã trong nội dung CK / VA
  payment_expires_at, inspection_deadline, dispute_response_deadline,
  revision_deadline, released_at, reserve_release_at timestamptz,
  created_at, updated_at timestamptz
)

-- Sự kiện append-only, hash chain toàn cục
escrow_events (
  seq          bigserial pk,
  order_id     uuid not null,
  event_type   text not null,
  from_state   text, to_state text,
  actor_type   text, actor_id text,
  payload      jsonb not null,          -- canonical JSON
  prev_hash    char(66) not null,
  event_hash   char(66) not null unique,
  anchor_batch_id uuid null,
  created_at   timestamptz not null
)
-- Chặn UPDATE/DELETE bằng trigger hoặc quyền DB (append-only).

-- Inbox webhook (lọc trùng)
payment_webhook_inbox (
  provider text, provider_txn_id text, -- id giao dịch SePay
  raw_payload jsonb, signature_ok bool,
  received_at timestamptz, processed_at timestamptz null,
  result text,
  primary key (provider, provider_txn_id)
)

-- Lệnh gửi provider (idempotency + đối soát)
provider_operations (
  id uuid pk, order_id uuid, kind text,       -- HOLD | RELEASE | REFUND | CLAWBACK
  idempotency_key text unique,                -- "<orderId>:<kind>:<attempt-group>"
  amount_vnd bigint, status text,             -- PENDING | SUCCEEDED | FAILED | UNKNOWN
  provider_ref text null, last_error text null,
  attempts int, next_attempt_at timestamptz,
  created_at, updated_at
)

-- Outbox
outbox (id bigserial, topic text, payload jsonb, created_at, published_at null)

-- Sổ cái kép (mô phỏng)
ledger_accounts (id, code text unique, kind text)   -- vd: escrow_held:<order>, seller_payable:<seller>, seller_reserve:<seller>, buyer_refund:<buyer>, platform_fee, sandbox_bank
ledger_entries  (id, journal_id uuid, account_id, amount_vnd bigint, -- dương = nợ, âm = có
                 order_id, created_at)
-- Bất biến: SUM(amount_vnd) theo journal_id = 0. Có test property-based.

-- Dispute
disputes (id, order_id, opened_by, reason_code, description, status,
          opened_at, deadline, kind)              -- kind: PRE_RELEASE | POST_RELEASE
dispute_evidence (id, dispute_id, submitted_by, file_uri, sha256, created_at)
dispute_decisions (id, dispute_id, outcome, refund_amount_vnd, reason,
                   arbiter_address, eip712_signature, nonce, decided_at)

-- Anchoring
anchor_batches (id uuid, from_seq, to_seq, leaf_count, merkle_root char(66),
                chain_id, contract_address, tx_hash, block_number,
                status text,  -- BUILT | SUBMITTED | CONFIRMED | FAILED
                created_at, confirmed_at)

-- Giao hàng
deliveries (id, order_id, artifact_uri, artifact_sha256, encrypted bool,
            key_ref text,      -- tham chiếu khóa trong KMS/secret store, không lưu khóa thô
            key_released_at null, license_status text)  -- ACTIVE | REVOKED
```

---

## 6. Interfaces (Go — đề xuất, đổi theo convention của repo)

```go
type PaymentEventSource interface {
    // Xác thực + chuẩn hóa webhook; không đổi state.
    ParseWebhook(r *http.Request) (PaymentEvent, error)
}

type EscrowProvider interface {
    Hold(ctx context.Context, req HoldRequest) (OpResult, error)
    Release(ctx context.Context, req ReleaseRequest) (OpResult, error)   // to seller, amount = amount - fee - reserve
    Refund(ctx context.Context, req RefundRequest) (OpResult, error)     // full hoặc partial
    ReleaseReserve(ctx context.Context, req ReserveRequest) (OpResult, error)
    GetOperation(ctx context.Context, idempotencyKey string) (OpResult, error) // dùng cho đối soát
}

type OpResult struct {
    Status      OpStatus // SUCCEEDED | FAILED | UNKNOWN
    ProviderRef string
}
```

- Mọi request mang `IdempotencyKey`. Gọi lặp với cùng key phải trả **cùng kết quả**, không thực hiện lần hai.
- Implementation:
  - `SandboxEscrowProvider`: lưu "tài khoản giả lập" trong ledger (`sandbox_bank`), có **fault injection** (§6.1).
  - `LicensedEscrowProvider`: stub, trả `ErrProviderNotConfigured` (N6).
- Chọn bằng config `ESCROW_PROVIDER=sandbox|licensed`; mặc định `sandbox`.
- Trong production, nhiều khả năng một đối tác vừa thu tiền vừa giữ tiền. Vì thế cho phép một struct implement cả `PaymentEventSource` và `EscrowProvider`.

### 6.1 Fault injection (SandboxEscrowProvider)

Cấu hình qua endpoint admin `POST /admin/sandbox/faults` (chỉ bật khi sandbox) hoặc env:

| Mode | Hành vi |
|------|---------|
| `ok` | Thành công ngay |
| `timeout_then_success` | Trả timeout cho client nhưng **thực ra đã thực hiện**; `GetOperation` trả SUCCEEDED |
| `timeout_then_not_done` | Timeout và chưa thực hiện; `GetOperation` trả not found |
| `error_5xx` | Lỗi tạm thời, retry được |
| `reject_4xx` | Từ chối vĩnh viễn |
| `latency:<ms>` | Trễ có chủ đích |

Fault có thể áp cho từng `kind` (HOLD/RELEASE/REFUND) và cho N lần gọi tiếp theo.

---

## 7. Concurrency, idempotency, nhất quán

1. **Webhook:** insert vào `payment_webhook_inbox` theo khóa `(provider, provider_txn_id)`; trùng thì trả 200 và bỏ qua. SePay có thể gọi lại webhook nhiều lần, nên bên nhận phải tự kiểm tra tính duy nhất. Xác thực theo kiểu chứng thực đã cấu hình (API key/OAuth); payload không hợp lệ trả 4xx và ghi log. Trả 200 nhanh; xử lý sau qua worker nếu cần.
2. **Khớp đơn:** theo `payment_code` hoặc VA. Không tìm thấy đơn thì ghi `result=UNMATCHED` để admin xử lý.
3. **Chuyển trạng thái:** `UPDATE escrow_orders SET state=$to, version=version+1 WHERE id=$id AND state=$from AND version=$v`. 0 dòng bị ảnh hưởng nghĩa là xung đột: trả `ErrConcurrentModification` để caller đọc lại và quyết định.
4. **Release an toàn (lõi kịch bản S4):**
   - Bước 1, trong một transaction: khóa đơn (`FOR UPDATE`), kiểm tra `state ∈ {DELIVERED (đã accept/hết hạn), DISPUTED→REJECT}` và **không có dispute OPEN**, chuyển sang `RELEASE_PENDING`, tạo `provider_operations(RELEASE, PENDING)`, ghi event và outbox. Commit.
   - Bước 2, ngoài transaction: gọi `provider.Release` với idempotency key.
   - Bước 3: cập nhật kết quả. `UNKNOWN` thì chuyển `RECONCILE_REQUIRED`.
   - `open_dispute` cũng khóa cùng dòng `FOR UPDATE`, nên hai thao tác được tuần tự hóa: thao tác nào tới trước thì thắng, thao tác sau thấy state mới và bị từ chối đúng luật.
5. **Reconcile job:** quét `provider_operations` có status `UNKNOWN`/`PENDING` quá hạn, gọi `GetOperation`, rồi chốt kết quả hoặc retry **cùng key**. Tối đa N lần, sau đó gắn cờ cho admin.
6. **Outbox publisher:** đọc `outbox` chưa publish và đẩy lên RabbitMQ. Consumer phải idempotent.
7. **Bất biến cần test:**
   - Một đơn không bao giờ có cả RELEASE và REFUND cùng `SUCCEEDED` vượt quá `amount_vnd`.
   - Tổng ledger theo mỗi journal bằng 0.
   - `escrow_events` liên tục: `event[n].prev_hash == event[n-1].event_hash`.

---

## 8. Blockchain và bằng chứng

### 8.1 Hash chain
- `event_hash = keccak256(prev_hash || canonical_json(event_without_hashes))`. Canonical JSON dùng key sắp xếp, không khoảng trắng, số nguyên dạng chuỗi nếu cần. Viết một hàm duy nhất và test với vector cố định.
- Genesis: `prev_hash = 0x00…00`.
- Dùng keccak256 để verify được bằng Solidity nếu cần. Nếu repo đã chọn sha256 thì giữ theo repo và ghi chú.

### 8.2 Merkle batch và anchoring
- Batcher gom các event chưa neo theo cửa sổ `ANCHOR_INTERVAL` (mặc định 5 phút) **hoặc khi bị force**. Lá là `event_hash`, sắp theo `seq`. Dùng Merkle tree kiểu OpenZeppelin (sorted pairs) để `MerkleProof.verify` dùng được.
- **Anchor-before-release (DECISION-D6):** khi đơn vào `RELEASE_PENDING`, force một batch chứa event đó và chờ `CONFIRMED` rồi mới gọi `provider.Release`. Có cờ `ANCHOR_BEFORE_RELEASE=true|false`.
- Contract `EvidenceAnchor.sol` (Avalanche Fuji):
  ```solidity
  event Anchored(bytes32 indexed root, uint64 fromSeq, uint64 toSeq, uint32 leafCount, uint256 batchNo);
  function anchor(bytes32 root, uint64 fromSeq, uint64 toSeq, uint32 leafCount) external onlyRole(ANCHORER_ROLE);
  function verify(bytes32 root, bytes32 leaf, bytes32[] calldata proof) external pure returns (bool);
  ```
  Ràng buộc: `fromSeq` của batch mới phải bằng `toSeq + 1` của batch trước (không hở, không chồng). Không lưu payload hay dữ liệu cá nhân on-chain.
- API:
  - `GET /evidence/orders/{id}/proof`: trả các event của đơn kèm Merkle proof, root, tx hash.
  - CLI hoặc trang `verify`: tính lại hash từ DB, so với root on-chain, báo **khớp** hoặc **bị sửa** (kịch bản S8).
- **Ghi đúng phạm vi trong tài liệu:** proof chứng minh dữ liệu không bị sửa *sau thời điểm neo*. Nó không chứng minh dữ liệu đúng, và không chống được việc sửa trước khi neo. Tần suất neo là một trade-off cần nêu.

### 8.3 EIP-712
- **Seller:** dùng cơ chế ký sẵn có của `AssetRegistry` (kiểm tra struct hiện tại). Bản giao (kể cả bản sửa) phải có `artifact_sha256` khớp với hash seller đã ký. Không khớp thì chặn giao hàng (kịch bản S9).
- **Arbiter:** ký quyết định:
  ```
  DisputeDecision(bytes32 orderId, bytes32 disputeId, uint8 outcome, uint64 refundAmountVnd, bytes32 evidenceRoot, uint64 nonce, uint64 deadline)
  ```
  Domain: name `Prova Dispute`, version `1`, chainId Fuji, verifyingContract = `EvidenceAnchor` (hoặc theo DECISION-D7). Backend verify chữ ký và địa chỉ arbiter nằm trong allowlist trước khi `Transition`. Chữ ký được lưu và đưa vào payload event, nên cũng được neo.

---

## 9. Giao hàng số (source code)

- Khi `FUNDED`: tạo bản artifact **mã hóa** (AES-256-GCM) và lưu khóa ở secret store hoặc bảng tách biệt có mã hóa. Không log khóa.
- `DELIVERED`: buyer được truy cập **chế độ kiểm tra**: xem cây thư mục và nội dung file trên web (read-only, watermark theo buyer), xem kết quả chạy test hoặc build do hệ thống chạy trong sandbox nếu có sẵn hạ tầng. Không cho tải bản rõ.
- `RELEASED`: cấp khóa giải mã hoặc link tải bản rõ, `license_status=ACTIVE`.
- `REFUNDED`: `license_status=REVOKED`, vô hiệu link và khóa.
- Ghi rõ trong tài liệu: thu hồi license là biện pháp hợp đồng và kỹ thuật; không ngăn tuyệt đối việc sao chép những gì đã xem.
- Nếu hạ tầng sandbox chạy code chưa có thì Phase 9 chỉ làm viewer read-only và ghi phần chạy test vào backlog.

---

## 10. API và event (đề xuất)

| Method | Path | Vai trò | Ghi chú |
|--------|------|---------|---------|
| POST | `/escrow/orders` | buyer | tạo đơn từ listing |
| POST | `/escrow/orders/{id}/payment` | buyer | phát QR/VA (SePay Test Mode) |
| POST | `/webhooks/sepay` | system | inbox + lọc trùng |
| GET | `/escrow/orders/{id}` | buyer/seller/arbiter | state, deadlines, timeline |
| POST | `/escrow/orders/{id}/accept` | buyer | → RELEASE_PENDING |
| POST | `/escrow/orders/{id}/disputes` | buyer | chỉ khi DELIVERED |
| POST | `/disputes/{id}/evidence` | buyer/seller | upload + sha256 |
| POST | `/disputes/{id}/decision` | arbiter | body có chữ ký EIP-712 |
| POST | `/escrow/orders/{id}/revisions` | seller | bản sửa có hash đã ký |
| POST | `/escrow/orders/{id}/claims` | buyer | khiếu nại sau giải ngân |
| GET | `/evidence/orders/{id}/proof` | public/đã đăng nhập | proof + tx |
| POST | `/admin/sandbox/faults` | admin | chỉ khi sandbox |
| POST | `/admin/sandbox/clock` | admin | tua thời gian demo, chỉ sandbox |

Event (outbox topic): `escrow.order.state_changed`, `escrow.payment.received`, `escrow.dispute.opened`, `escrow.dispute.decided`, `evidence.batch.anchored`.

---

## 11. Kịch bản demo (bắt buộc có script và test e2e)

| ID | Kịch bản | Kỳ vọng |
|----|----------|---------|
| S1 | Happy path: mua → thanh toán mô phỏng → kiểm tra → accept | RELEASED, reserve giữ lại, khóa giải mã cấp, proof verify OK |
| S2 | Dispute → arbiter REFUND_FULL | REFUNDED, license REVOKED, ledger cân |
| S3 | Dispute → REVISE → seller nộp bản sửa (hash ký mới) → accept | revision_count=1, RELEASED |
| S4 | **Race:** buyer mở dispute đúng lúc timer chuyển RELEASE_PENDING (chạy song song ≥100 lần) | Mỗi lần đúng một bên thắng; không bao giờ vừa release vừa có dispute OPEN; dispute bị từ chối được hướng sang claim |
| S5 | Provider `timeout_then_success` khi RELEASE | RECONCILE_REQUIRED → reconcile → RELEASED, **không giải ngân hai lần** |
| S6 | SePay gửi trùng một webhook 7 lần, có lần đảo thứ tự | Chỉ 1 lần FUNDED |
| S7 | Khiếu nại sau giải ngân được chấp nhận | Clawback từ reserve; thiếu thì ghi nợ seller và chặn rút |
| S8 | Sửa tay một dòng trong `escrow_events` sau khi neo | Verifier báo không khớp đúng event/batch |
| S9 | Seller nộp artifact có hash khác hash đã ký trong AssetRegistry | Chặn giao hàng, ghi event |
| S10 | Tiền vào sai số tiền | AMOUNT_MISMATCH, admin xử lý |

Script demo: `scripts/escrow-demo/run.sh <S1..S10>` (hoặc Makefile target) dùng API thật + SePay Test Mode (hoặc giả lập payload nếu không có mạng) + `/admin/sandbox/clock`.

---

## 12. Open Decisions (agent dùng mặc định, KHÔNG tự đổi; ghi `// DECISION-Dx`)

| ID | Quyết định | Mặc định đề xuất |
|----|------------|------------------|
| D1 | `inspection_window` | 72 giờ |
| D2 | `MAX_REVISIONS`, `revision_deadline` | 2 lần, 48 giờ mỗi lần |
| D3 | `dispute_response_deadline` cho seller | 48 giờ |
| D4 | `reserve_pct`, `reserve_hold_days`, `claim_window` | 10%, 30 ngày, 30 ngày |
| D5 | `ANCHOR_INTERVAL` | 5 phút |
| D6 | Anchor-before-release | Bật |
| D7 | Contract neo: `EvidenceAnchor.sol` riêng hay mở rộng `AssetRegistry` | Riêng (giảm rủi ro sửa contract đã test) |
| D8 | Hàm hash: keccak256 hay sha256 | keccak256 trừ khi repo đã chuẩn hóa khác |
| D9 | Phí nền tảng | 0 trong demo (cột có sẵn) |
| D10 | Hoàn tiền một phần do ai đề xuất | Chỉ arbiter |

---

## 13. Các phase và checkpoint

> Mỗi phase: **Mục tiêu → Việc làm → Đầu ra → Tiêu chí qua → STOP.**

### P0 — Phân tích source (không sửa code)
- Đọc cấu trúc monorepo, `PROJECT_ROADMAP.md`, ADR-037 và các ADR liên quan, `escrow-service`, `dispute-service`, `AssetRegistry.sol` cùng bộ test Hardhat, nhánh `feature/payment` (tích hợp SePay), migrations, cách dùng RabbitMQ/Redis, CI.
- **Đầu ra:** `docs/escrow/00_GAP_REPORT.md` gồm:
  1. Hiện trạng từng thành phần: đã có gì, file nào, mức độ hoàn thiện, test hiện có.
  2. Bảng ánh xạ plan ↔ code: tái sử dụng / mở rộng / mới / xung đột.
  3. Các xung đột với plan và đề xuất xử lý.
  4. Rủi ro kỹ thuật.
  5. Ước lượng công sức theo phase.
- **STOP** — chờ duyệt Gap Report.

### P1 — Chốt thiết kế
- Cập nhật plan theo Gap Report thành `docs/escrow/01_DESIGN.md`. Viết ADR mới (ví dụ `ADR-0xx-verified-escrow-workflow.md`) theo template ADR của repo.
- Chốt bảng chuyển trạng thái cuối cùng (§4.2) dưới dạng file dữ liệu (YAML/Go table) dùng chung cho code và test.
- **STOP.**

### P2 — Schema, state machine core, ledger
- Migrations; `Transition()`; hash chain khi ghi event; ledger kép; `Clock` interface.
- Test: mọi transition hợp lệ, các transition không hợp lệ chính, bất biến ledger (property-based), tính liên tục của hash chain, vector test hash cố định.
- **STOP.**

### P3 — Payment ingest (SePay Test Mode)
- Endpoint webhook, xác thực, inbox lọc trùng, khớp `payment_code`/VA, AMOUNT_MISMATCH, phát QR.
- Test: S6, S10, payload sai, chữ ký sai. Test tích hợp với SePay Test Mode nếu có credential test, nếu không thì dùng payload mẫu từ tài liệu SePay (ghi rõ nguồn).
- **STOP.**

### P4 — EscrowProvider adapter + SandboxEscrowProvider + fault injection
- Interface, sandbox implementation, stub licensed, config flag, endpoint fault và clock (chỉ sandbox).
- Test: idempotency (gọi lặp cùng key), từng fault mode.
- **STOP.**

### P5 — Release/refund orchestration, timer worker, reconcile, outbox
- Luồng §7.4, timer worker `SKIP LOCKED`, reconcile job, outbox publisher.
- Test: S1 (backend), **S4 (chạy song song ≥100 lần, có race detector `go test -race`)**, S5.
- **STOP.**

### P6 — Dispute + EIP-712 arbiter
- Mở dispute, bằng chứng (sha256), quyết định có chữ ký, allowlist arbiter, revision loop có giới hạn, partial refund, timeout seller.
- Test: S2, S3, chữ ký sai hoặc hết hạn, nonce dùng lại, arbiter không trong allowlist.
- **STOP.**

### P7 — Reserve, post-release claim, clawback
- Reserve hold và release theo timer, claim window, clawback từ reserve, số dư âm của seller chặn rút.
- Test: S7, đóng đơn CLOSED đúng hạn.
- **STOP.**

### P8 — Anchoring + verifier
- `EvidenceAnchor.sol` + Hardhat tests (ít nhất: anchor hợp lệ, hở/chồng seq bị từ chối, sai role bị từ chối, verify proof đúng/sai), deploy script Fuji, batcher, anchor-before-release, API proof, CLI/trang verify.
- Test: S8, verify proof của S1.
- **STOP.**

### P9 — Giao hàng số
- Mã hóa artifact, viewer read-only có watermark, cấp/thu hồi khóa, đối chiếu hash AssetRegistry.
- Test: S9, buyer không tải được bản rõ trước RELEASED, khóa bị vô hiệu sau REFUNDED.
- **STOP.**

### P10 — Frontend (Next.js; Flutter nếu trong phạm vi)
- Trang đơn hàng: timeline sự kiện, countdown deadline, nút accept/dispute/claim theo state, trang arbiter (ký bằng ví), trang verify proof, banner sandbox (N5), bảng điều khiển fault/clock cho demo.
- Tuân thủ `DESIGN.md` của repo.
- **STOP.**

### P11 — E2E + script demo
- Script S1–S10, test e2e (Playwright hoặc công cụ repo đang dùng), cập nhật CI.
- **STOP.**

### P12 — Tài liệu cho báo cáo tốt nghiệp
- `docs/escrow/REPORT_NOTES.md`:
  - Phân biệt **đã hiện thực và kiểm thử** với **cần đối tác được cấp phép mới triển khai thương mại được**.
  - Giới hạn của Merkle proof và của thu hồi license.
  - Bảng thuộc tính kỹ thuật ↔ bằng chứng test.
  - Lộ trình thay `SandboxEscrowProvider` bằng `LicensedEscrowProvider`.
- **STOP — hoàn tất.**

### Mẫu mục trong `CHECKPOINT_LOG.md`

```markdown
## P<n> — <tên phase> — <YYYY-MM-DD>
**Trạng thái:** Chờ duyệt
**Đã làm:** ...
**File thay đổi:** ...
**Test:** <lệnh> → <kết quả: x passed / 0 failed>
**Lệch so với plan:** ...
**Cần quyết định:** ...
**Rủi ro/ghi chú:** ...
```

---

## 14. Không được làm

- Không dùng SePay Live, không đưa thông tin tài khoản ngân hàng thật, private key mainnet hay secret vào repo.
- Không đặt tên simulator theo ngân hàng/PSP thật.
- Không lưu dữ liệu cá nhân, nội dung source code hay số tiền kèm danh tính lên chain. Chỉ hash và root.
- Không sửa logic `AssetRegistry.sol` đã có test nếu chưa được duyệt (D7).
- Không xóa hoặc sửa `escrow_events` (append-only). Kịch bản S8 sửa dữ liệu chỉ trong DB demo riêng, qua script.
- Không đánh dấu phase xong khi test đỏ, test bị skip, hoặc còn TODO chặn luồng chính.
- Không gộp nhiều phase trong một lần chạy.
