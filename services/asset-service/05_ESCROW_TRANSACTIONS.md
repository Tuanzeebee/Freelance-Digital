# FDASmart — Backend Spec: Module 05 — Escrow & Transactions

> **v1.1 (2026-09-28):** thanh toán **hai luồng** — `FIAT_QR` (không cần ví) **hoặc** `ONCHAIN_WALLET` (AVAX Fuji, ví tự quản), chung một state machine escrow. Mọi chỗ spec này lệch với quyết định mới (gRPC, BIGINT-only, job, reconcile, SETTLING_SPLIT, Idempotency-Key…) xem **[ADR-004](../../docs/decisions/004-escrow-dual-rail.md)** — ADR thắng khi mâu thuẫn.

> **Đối tượng đọc:** Claude Code (implementer) + Tuan (reviewer) + hội đồng (phần §1, §4, §13)
> **Service:** `services/escrow-service` (Go 1.22 + Fiber v2) + `escrow-worker` (cùng repo, binary riêng)
> **Phạm vi:** 9 features `escrow-1` → `escrow-9`, **đã viết lại theo kiến trúc thanh toán Prova** (§1)
> **Phụ thuộc:** M01 Auth, M02 Profile, M03 Asset (spec đã có, **M03 cần sửa — xem §15**)
> **Version:** v1 — Draft chờ sign-off 8 open decisions ở §13. **D1 là blocker pháp lý.**
> **Nguyên tắc:** Phase-gated. Dừng ở mỗi 🛑 CHECKPOINT, chờ `approved`.

---

## 0. Nguồn & độ tin cậy của spec này

Đọc mục này trước. Nó cho biết phần nào đã chắc, phần nào là giả định.

| Nguồn | Trạng thái |
|---|---|
| `feature-list.jsx` (escrow-1..9) | Đã đọc. **Flow on-chain trong đó (createEscrow → Lock MATIC, withdrawStake) KHÔNG dùng làm tham chiếu** — mâu thuẫn với kiến trúc đã chốt. |
| Ghi chú project Prova (overview + learnings) | Đã đọc. Là nguồn cho: order-bound QR, không giữ số dư, blockchain chỉ anchor, escrow trilemma, reserve fund, lệch 7 ngày claim vs ~113 ngày chargeback, verification-escrow substitution. |
| `00_TONG_HOP_RESEARCH_VA_LO_TRINH.md` | **Chưa đọc được** (không có trong phiên soạn spec). Mọi chi tiết cụ thể mà file đó có thể đã chốt (tên nhà cung cấp, số ngày, % phí...) ở đây đều là **giả định**, đánh dấu `[GIẢ ĐỊNH]`. Phase 0 phải đối chiếu lại với file này. |
| Đánh số module | ⚠️ Spec này đánh số theo **thứ tự feature-list** (M05 = Escrow). Prova dùng hệ **35 module** riêng (M01..M35, trong đó M11/M13 là verification). Hai hệ số **không trùng nhau**. Trong spec này, module Prova được ghi rõ là `Prova-M11`, `Prova-M13`. |

---

## 1. Kiến trúc đã chốt (tóm tắt từ Prova) & hệ quả cho code

### 1.1 Ba quyết định gốc
1. **Thanh toán = QR gắn với từng đơn (VietQR), không có số dư nội bộ.** Không có ví nội bộ, không nạp tiền trước, không "rút số dư". Mỗi đồng tiền đi vào đều gắn với đúng một đơn, và mỗi khoản chi ra (payout/refund) cũng gắn với đúng một đơn. Lý do: số dư lưu giữ lâu dài là thứ đẩy nền tảng vào vùng trung gian thanh toán cần giấy phép.
2. **Blockchain chỉ để anchoring bằng chứng trên testnet.** Không lock tiền on-chain, không stake crypto, không `createEscrow()` trên contract.
3. **Escrow trilemma:** không thể đồng thời có (a) bảo vệ buyer, (b) non-custodial, (c) miễn nhiễm chargeback/tra soát. Lập trường bảo vệ trước hội đồng: **giữ (a) + tối đa (b)**, còn (c) là **rủi ro có đo lường**, bù bằng **quỹ dự phòng nhỏ** và **holdback**.

### 1.2 Hệ quả bắt buộc cho code
| Không được làm | Thay bằng |
|---|---|
| Bảng `wallet_balance`, API nạp/rút tự do | Ledger kế toán kép **nội bộ** (§5.3), không lộ ra thành "số dư" cho user |
| Gộp nhiều đơn thành 1 payout tuỳ ý | Payout gắn `order_id`; gộp batch chỉ là cách *thực thi*, mỗi dòng vẫn truy về 1 đơn |
| Gọi RPC chain trong luồng tiền | Anchoring chạy nền, **lỗi anchor không bao giờ chặn luồng tiền** |
| Float cho tiền | `BIGINT` đơn vị **đồng (VND)** |
| Tin client báo "đã chuyển khoản" | Chỉ tin webhook của nhà cung cấp đã verify chữ ký + khớp mã đơn + khớp số tiền |

### 1.3 Chỗ chưa giải quyết (không được che đi)
- **D1 — Dòng tiền nhiều seller đi qua đâu** có thể tự nó kích hoạt yêu cầu giấy phép, kể cả khi đã bỏ số dư. Đây là blocker pháp lý mở. Code được viết sau interface `PaymentProvider` để **không bị chặn** trong lúc chờ kết luận pháp lý, và chạy demo bằng provider sandbox.
- Trích dẫn "Nghị định 284" chưa được xác minh (theo ghi chú Prova) — không ảnh hưởng trực tiếp code M05 nhưng ảnh hưởng lập luận loại trừ trong báo cáo.

---

## 2. Feature mapping (cũ → mới)

| ID | Feature-list ghi | Spec này làm |
|---|---|---|
| escrow-1 | createEscrow() → Lock MATIC | Tạo đơn → snapshot giá → sinh VietQR (mã đơn + số tiền chính xác, hết hạn 15p) → webhook xác nhận → `FUNDED` |
| escrow-2 | markDelivered() on-chain | **Đơn asset:** giao ngay khi FUNDED (cấp quyền tải). **Đơn job:** seller upload deliverable → chạy verifier → `DELIVERED` |
| escrow-3 | confirmDelivery() → NFT chuyển + release | Buyer xác nhận **hoặc** hết claim window → `COMPLETED` → tạo payout (trừ phí + holdback) |
| escrow-4 | claimRefundOnTimeout() | Job quá hạn giao → `REFUNDED` về đúng tài khoản nguồn |
| escrow-5 | Blockchain listener → UI | Event trạng thái đơn → RabbitMQ → notification (M08) → WebSocket |
| escrow-6 | Lịch sử + Polygonscan | Lịch sử đơn + **link anchor testnet** (chứng minh trạng thái không bị sửa) |
| escrow-7 | Signed download URL 24h | Giữ nguyên, gọi `asset.IssueDownloadURL` (M03 §8.3) |
| escrow-8 | withdrawStake() → MATIC | **Bỏ stake crypto.** Thay bằng hiển thị **holdback** đang giữ + ngày nhả (§6.4). Xem D5 |
| escrow-9 | Timeline ACTIVE/DELIVERED/... | Timeline theo state machine §4 |

---

## 3. Ranh giới service

```
api-gateway ─▶ escrow-service (HTTP; X-Account-* ký HMAC như M02-D6)
                 ├─▶ PostgreSQL schema `escrow`     (chỉ escrow-service ghi)
                 ├─▶ PaymentProvider (interface)    (sinh QR, nhận webhook, refund/payout nếu provider hỗ trợ)
                 ├─▶ gRPC asset-service (M03)       (GetAsset, IssueDownloadURL)
                 ├─▶ gRPC profile-service (M02)     (hiển thị tên/avatar)
                 ├─▶ gRPC verifier (Prova-M11/M13)  (kiểm định deliverable job, async)
                 ├─▶ Redis                          (idempotency key, rate limit, lock ngắn)
                 └─▶ RabbitMQ                       (outbox publish + consume)
escrow-worker  ─▶ hết hạn QR, đóng claim window, tạo payout, nhả holdback, anchoring batch, reconcile sao kê
```

- **Webhook endpoint** `/v1/payments/webhook/:provider` đi thẳng vào escrow-service (qua gateway nhưng **không** yêu cầu JWT), bảo vệ bằng chữ ký + allowlist IP (§7.2).
- Escrow-service **không** lưu file, **không** biết nội dung asset. Nó chỉ biết `asset_id` và giá snapshot.

---

## 4. State machine (thiết kế chính của module)

> Ghi chú Prova liệt kê "escrow state machine diagram" là artifact còn thiếu — đây là bản đề xuất.

### 4.1 Trạng thái đơn `orders.status`
```
                     ┌──────── (15p không nhận tiền) ────────▶ EXPIRED            [terminal]
CREATED ─▶ AWAITING_PAYMENT
                     └── webhook hợp lệ, đúng tiền ──▶ FUNDED
                                                        │
        ┌───────────── order_type = asset ──────────────┤
        ▼                                               ▼ order_type = job
   DELIVERED  (cấp quyền tải ngay)                 IN_PROGRESS ──(quá deadline, chưa giao)──▶ REFUND_PENDING
        │                                               │
        │                                     seller nộp deliverable
        │                                               ▼
        │                                          VERIFYING ──(verifier fail)──▶ IN_PROGRESS (seller sửa, tối đa N lần)
        │                                               │ verifier pass / không áp dụng
        │                                               ▼
        │                                          DELIVERED
        ▼                                               │
   CLAIM_WINDOW  ◀──────────────────────────────────────┘
        │  ├── buyer bấm "Xác nhận"          ──▶ COMPLETED
        │  ├── hết claim window, không dispute ──▶ COMPLETED
        │  └── buyer mở dispute (M06)          ──▶ DISPUTED
        ▼
DISPUTED ──(M06: favor seller)──▶ COMPLETED
         ──(M06: favor buyer) ──▶ REFUND_PENDING
         ──(M06: chia tỉ lệ, D7)─▶ SETTLING_SPLIT ─▶ COMPLETED (phần seller) + refund (phần buyer)

REFUND_PENDING ──(refund thực thi xong)──▶ REFUNDED                              [terminal]
COMPLETED      (payout được tạo riêng, xem §4.2)                                  [terminal cho order]
AWAITING_PAYMENT ──(buyer huỷ)──▶ CANCELLED                                       [terminal]
```

### 4.2 Trạng thái tiền tách riêng khỏi trạng thái đơn
Đơn `COMPLETED` không có nghĩa seller đã nhận tiền. Tiền có vòng đời riêng trong `payouts` và `refunds`:
```
payout:  SCHEDULED ─▶ PROCESSING ─▶ PAID | FAILED(retry) ─▶ ... 
holdback: HELD ─▶ RELEASED (sau holdback_days) | CLAWED_BACK (có tra soát/khiếu nại muộn)
refund:  REQUESTED ─▶ PROCESSING ─▶ REFUNDED | FAILED(→ xử lý thủ công)
```

### 4.3 Quy tắc
- Mọi chuyển trạng thái đi qua **một hàm** `transition(order, event, actor)` với bảng cạnh hardcode; cạnh không hợp lệ → `409 INVALID_TRANSITION`, không ghi gì.
- Mỗi transition ghi 1 dòng `order_events` (append-only) — đây là chuỗi được anchor (§8).
- Dùng `SELECT ... FOR UPDATE` trên dòng order trong mọi transition. Không có hai worker cùng chuyển 1 đơn.
- **Claim window độ dài là tham số**, không hardcode — nó là biến nghiên cứu (§4.4).

### 4.4 Verification-escrow substitution — điểm nối với nghiên cứu
Đóng góp học thuật của đề tài: kiểm định tự động thay thế/giảm yêu cầu escrow. Ở tầng code, điều đó thành:
```
claim_window = f(verification_level)
  verification_level ∈ { none, static_checked, functionally_verified }   [GIẢ ĐỊNH tên mức — chốt theo Prova-M11/M13]
  mặc định: none → 7 ngày, static_checked → 5 ngày, functionally_verified → 3 ngày   [GIẢ ĐỊNH số ngày]
```
- Bảng `claim_window_policy` lưu cấu hình, mỗi đơn **snapshot** policy lúc FUNDED (đổi policy không ảnh hưởng đơn cũ).
- Mỗi đơn ghi đủ dữ liệu cho nghiên cứu thực nghiệm: `verification_level`, `claim_window_days`, có dispute không, kết quả dispute, thời gian tới dispute, có tra soát ngân hàng không. Xuất qua view `escrow.research_dataset` (ẩn danh hoá, §10).
- Nếu hội đồng hỏi "sao không cho window = 0 khi đã verify": câu trả lời là dữ liệu thực nghiệm sẽ quyết — code phải cho phép thí nghiệm với các mức khác nhau mà không sửa code.

---

## 5. Data model (PostgreSQL, schema `escrow`)

> `goose` + `sqlc`, không GORM. PK uuid v7. **Tiền = BIGINT đồng.**

### 5.1 `orders`
```sql
CREATE TABLE escrow.orders (
    id                  UUID PRIMARY KEY,
    order_code          TEXT UNIQUE NOT NULL,      -- mã ngắn in trong nội dung CK, vd 'FDA7K2Q9M' (§7.1)
    order_type          TEXT NOT NULL CHECK (order_type IN ('asset','job')),
    buyer_id            UUID NOT NULL,
    seller_id           UUID NOT NULL CHECK (seller_id <> buyer_id),
    asset_id            UUID,                      -- order_type=asset
    job_id              UUID,                      -- order_type=job (M04 Job)
    proposal_id         UUID,
    -- tiền (snapshot tại lúc tạo đơn, KHÔNG đọc lại giá asset sau đó)
    amount              BIGINT NOT NULL CHECK (amount > 0),         -- buyer phải trả
    platform_fee        BIGINT NOT NULL CHECK (platform_fee >= 0),
    holdback_amount     BIGINT NOT NULL DEFAULT 0,
    seller_net          BIGINT NOT NULL,           -- amount - platform_fee (holdback trích từ đây khi payout)
    currency            TEXT NOT NULL DEFAULT 'VND' CHECK (currency = 'VND'),
    -- trạng thái
    status              TEXT NOT NULL,
    verification_level  TEXT NOT NULL DEFAULT 'none',
    claim_window_days   SMALLINT,                  -- snapshot từ policy khi FUNDED
    payment_expires_at  TIMESTAMPTZ NOT NULL,
    delivery_deadline   TIMESTAMPTZ,               -- job
    delivered_at        TIMESTAMPTZ,
    claim_window_ends_at TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    revision_count      SMALLINT NOT NULL DEFAULT 0,
    version             INT NOT NULL DEFAULT 1,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((order_type='asset' AND asset_id IS NOT NULL) OR (order_type='job' AND job_id IS NOT NULL)),
    CHECK (seller_net = amount - platform_fee)
);
CREATE INDEX ON escrow.orders(buyer_id, created_at DESC);
CREATE INDEX ON escrow.orders(seller_id, created_at DESC);
CREATE INDEX ON escrow.orders(status, claim_window_ends_at) WHERE status = 'CLAIM_WINDOW';
CREATE INDEX ON escrow.orders(status, payment_expires_at) WHERE status = 'AWAITING_PAYMENT';
-- 1 buyer không có 2 đơn đang chờ thanh toán cho cùng 1 asset
CREATE UNIQUE INDEX one_open_order ON escrow.orders(buyer_id, asset_id) WHERE status = 'AWAITING_PAYMENT';
```

### 5.2 Thanh toán, hoàn tiền, chi trả
```sql
CREATE TABLE escrow.payments (                  -- tiền VÀO, 1 dòng / 1 giao dịch ngân hàng nhận được
    id               UUID PRIMARY KEY,
    order_id         UUID REFERENCES escrow.orders(id),   -- NULL nếu không khớp được đơn nào
    provider         TEXT NOT NULL,
    provider_txn_id  TEXT NOT NULL,
    amount           BIGINT NOT NULL,
    description_raw  TEXT,                       -- nội dung CK gốc
    payer_account_enc BYTEA,                     -- STK người trả, MÃ HOÁ (cần cho refund)
    payer_name_enc   BYTEA,
    received_at      TIMESTAMPTZ NOT NULL,
    match_status     TEXT NOT NULL CHECK (match_status IN
                      ('matched','amount_mismatch','late_after_expiry','duplicate_for_order','unmatched')),
    raw_payload_hash BYTEA NOT NULL,              -- SHA-256 payload webhook (anchor được), không lưu payload thô có PII
    UNIQUE (provider, provider_txn_id)            -- chống xử lý webhook 2 lần
);

CREATE TABLE escrow.refunds (
    id UUID PRIMARY KEY, order_id UUID NOT NULL REFERENCES escrow.orders(id),
    payment_id UUID NOT NULL REFERENCES escrow.payments(id),  -- hoàn về ĐÚNG giao dịch nguồn
    amount BIGINT NOT NULL CHECK (amount > 0),
    reason TEXT NOT NULL,        -- 'job_timeout','dispute_buyer','dispute_split','amount_mismatch','late_payment'
    status TEXT NOT NULL DEFAULT 'REQUESTED',
    method TEXT NOT NULL,        -- 'provider_api' | 'manual_bank_transfer' (D6)
    executed_by UUID, executed_ref TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), executed_at TIMESTAMPTZ
);

CREATE TABLE escrow.payouts (
    id UUID PRIMARY KEY, order_id UUID NOT NULL UNIQUE REFERENCES escrow.orders(id),  -- 1 đơn = 1 payout
    seller_id UUID NOT NULL, amount BIGINT NOT NULL CHECK (amount >= 0),               -- seller_net - holdback
    status TEXT NOT NULL DEFAULT 'SCHEDULED', method TEXT NOT NULL,
    bank_account_ref UUID NOT NULL,              -- tham chiếu payout_accounts, KHÔNG copy STK
    executed_ref TEXT, scheduled_for TIMESTAMPTZ NOT NULL, executed_at TIMESTAMPTZ
);

CREATE TABLE escrow.holdbacks (
    order_id UUID PRIMARY KEY REFERENCES escrow.orders(id),
    amount BIGINT NOT NULL, status TEXT NOT NULL DEFAULT 'HELD',
    release_at TIMESTAMPTZ NOT NULL, released_payout_id UUID
);

CREATE TABLE escrow.payout_accounts (           -- TK ngân hàng nhận tiền của seller
    id UUID PRIMARY KEY, seller_id UUID NOT NULL,
    bank_bin TEXT NOT NULL,                      -- mã BIN ngân hàng (chuẩn Napas)
    account_number_enc BYTEA NOT NULL,           -- AES-256-GCM, key riêng
    account_number_last4 TEXT NOT NULL,
    account_name TEXT NOT NULL,
    verified_at TIMESTAMPTZ,                     -- D4
    is_default BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```
> ⚠️ STK ngân hàng là dữ liệu cá nhân (Nghị định 13/2023). Mã hoá at-rest, chỉ hiện 4 số cuối, không log, không đưa vào event. Truy cập bản rõ chỉ trong worker thực thi payout/refund và ghi audit.

### 5.3 Ledger kế toán kép (nội bộ, không phải "số dư")
```sql
CREATE TABLE escrow.ledger_entries (
    id UUID PRIMARY KEY, txn_group UUID NOT NULL,     -- các dòng cùng 1 nghiệp vụ, tổng = 0
    order_id UUID REFERENCES escrow.orders(id),
    account TEXT NOT NULL,     -- 'bank_clearing','escrow_liability','seller_payable','platform_revenue',
                               -- 'holdback_liability','buyer_refundable','reserve_fund','unmatched_funds'
    amount BIGINT NOT NULL,    -- dương = nợ (debit), âm = có (credit)
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Constraint trigger: SUM(amount) theo txn_group phải = 0 lúc commit.
```
Ví dụ ghi sổ:
| Nghiệp vụ | Bút toán |
|---|---|
| Nhận tiền đơn 100.000đ | bank_clearing +100.000 / escrow_liability −100.000 |
| Đơn COMPLETED, phí 10%, holdback 10% | escrow_liability +100.000 / platform_revenue −10.000 / seller_payable −81.000 / holdback_liability −9.000 |
| Payout thực hiện | seller_payable +81.000 / bank_clearing −81.000 |
| Refund | escrow_liability +X / bank_clearing −X |
| Trích quỹ dự phòng | platform_revenue +r / reserve_fund −r |

Ledger dùng để: đối soát với sao kê ngân hàng, chứng minh **tiền đi vào đều có chỗ đi ra theo từng đơn**, và bảo vệ lập luận "không có số dư" trước hội đồng. **Không có API nào trả về "số dư của user"** — dashboard (escrow-9) tính từ `orders/payouts/holdbacks`.

### 5.4 Còn lại
```sql
CREATE TABLE escrow.order_events (               -- append-only, nguồn cho anchoring + timeline
    id UUID PRIMARY KEY, order_id UUID NOT NULL REFERENCES escrow.orders(id),
    seq INT NOT NULL, from_status TEXT, to_status TEXT NOT NULL,
    actor TEXT NOT NULL,       -- 'buyer','seller','system','provider_webhook','dispute_service','admin'
    evidence_hash BYTEA,       -- hash deliverable / verifier report / webhook payload
    event_hash BYTEA NOT NULL, -- SHA-256(prev_event_hash || canonical_json(this event)) — hash chain
    anchor_batch_id UUID, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (order_id, seq)
);

CREATE TABLE escrow.deliverables (               -- job
    id UUID PRIMARY KEY, order_id UUID NOT NULL REFERENCES escrow.orders(id),
    revision SMALLINT NOT NULL, storage_key TEXT NOT NULL, content_hash BYTEA NOT NULL,
    note TEXT, verifier_job_id TEXT, verifier_result JSONB, verifier_level TEXT,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE escrow.anchor_batches (
    id UUID PRIMARY KEY, merkle_root BYTEA NOT NULL, event_count INT NOT NULL,
    chain_id BIGINT NOT NULL, tx_hash TEXT, status TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), confirmed_at TIMESTAMPTZ
);

CREATE TABLE escrow.claim_window_policy (
    verification_level TEXT PRIMARY KEY, claim_window_days SMALLINT NOT NULL,
    holdback_percent NUMERIC(5,2) NOT NULL, holdback_days SMALLINT NOT NULL, updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE escrow.processed_messages (         -- idempotent consumer
    message_id TEXT PRIMARY KEY, processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

## 6. Luồng nghiệp vụ

### 6.1 Mua asset (escrow-1 → 3, 7)
```
1. POST /v1/orders {asset_id}
   - asset.GetAsset: status phải 'active', không frozen; seller ≠ buyer
   - snapshot amount = giá asset hiện tại (VND); fee = amount × fee_rate (làm tròn xuống đồng)
   - đã có đơn AWAITING_PAYMENT cùng (buyer, asset) → trả lại đơn đó (idempotent)
   - PaymentProvider.CreateQR(order_code, amount, expires=15p) → trả QR payload + ảnh
2. Buyer quét QR, chuyển khoản
3. Webhook → verify → match (§7.2) → FUNDED → ghi ledger → publish escrow.funded
4. order_type=asset: ngay lập tức DELIVERED → CLAIM_WINDOW (ends = now + claim_window_days)
   → buyer tải file qua GET /v1/orders/:id/download → asset.IssueDownloadURL
5a. Buyer POST /v1/orders/:id/confirm → COMPLETED
5b. Worker: claim_window_ends_at < now, không dispute → COMPLETED
6. COMPLETED → ghi ledger, tạo payout (SCHEDULED) + holdback → publish escrow.completed
```
**Vấn đề đã biết của hàng số:** không có "sự kiện giao hàng" sạch — buyer có file ngay sau FUNDED rồi vẫn có thể dispute. Đây là lý do có claim window, holdback, và lý do kiểm định tự động (M03 + Prova-M11/M13) là trọng tâm nghiên cứu: asset đã kiểm định chức năng lúc niêm yết thì rủi ro "không đúng mô tả" thấp hơn → window ngắn hơn.

### 6.2 Job (escrow-2, 4) — xem D3 về phạm vi
```
1. Client accept proposal ở M04-Job → event job.proposal_accepted → escrow tạo đơn job (amount = quoted_price, deadline)
   → client thanh toán QR như 6.1 → FUNDED → IN_PROGRESS
2. Seller POST /v1/orders/:id/deliverables (presigned upload như M03) → VERIFYING
   → gọi verifier (Prova-M11/M13) async → verifier.completed
     pass/không áp dụng → DELIVERED → CLAIM_WINDOW
     fail → IN_PROGRESS, revision_count+1 (tối đa 3 [GIẢ ĐỊNH]); vượt → buyer được quyền refund hoặc dispute
3. Quá delivery_deadline mà chưa có deliverable → buyer bấm refund (escrow-4) HOẶC worker tự chuyển REFUND_PENDING sau deadline + 48h ân hạn [GIẢ ĐỊNH]
4. Từ CLAIM_WINDOW trở đi giống asset
```

### 6.3 Refund
- Luôn hoàn về **đúng tài khoản đã trả** (`refunds.payment_id` → `payments.payer_account_enc`). Không cho buyer nhập tài khoản khác — chặn rửa tiền kiểu "trả bằng TK A, hoàn về TK B".
- Thực thi theo D6: provider API nếu có, không thì hàng đợi `manual_bank_transfer` cho admin (M11) kèm file lệnh chi; admin nhập mã giao dịch → REFUNDED.
- Refund ≤ số tiền đã nhận của đơn. Test bắt buộc.

### 6.4 Payout, holdback, quỹ dự phòng (thay escrow-8 withdraw stake)
- Payout = `seller_net − holdback`, lịch chạy theo D6 (vd hằng ngày 10:00).
- Holdback giữ `holdback_percent` trong `holdback_days`, sau đó worker nhả thành payout bổ sung. Khoản bị tra soát/khiếu nại muộn → `CLAWED_BACK` từ holdback trước, thiếu thì lấy từ `reserve_fund`.
- Quỹ dự phòng = `reserve_rate` × platform_revenue mỗi đơn, ghi ledger. Dashboard admin hiển thị quỹ vs tổng rủi ro mở.
- **Về con số ~113 ngày chargeback trong ghi chú Prova:** con số đó điển hình cho **thẻ**. Với **chuyển khoản đẩy (push) qua VietQR**, cơ chế đòi lại tiền là tra soát/khiếu nại ngân hàng, thời hạn và khả năng thu hồi khác thẻ. `[CHƯA XÁC MINH]` — Phase 0 cần kiểm tra lại với tài liệu research, vì nó quyết định `holdback_days`. Spec không hardcode số nào.
- Seller xem trên dashboard: tổng đã nhận, đang trong claim window, holdback đang giữ + ngày nhả. **Không có nút "rút tiền".**

### 6.5 Dispute (điểm nối M06)
> Đã thay bằng hợp đồng event của ADR-006 (M06 Phase 2–8). Bản gốc dùng gRPC `OpenDispute` và `split`; cả hai **không** được làm.
- Buyer mở dispute bằng `POST /orders/:id/dispute` ở escrow (kiểm quyền + claim window đồng bộ). Đơn chuyển `DISPUTED`, **đóng băng** auto-complete, và phát `escrow.disputed {reason, category}`. dispute-service là nơi **duy nhất** tạo case (idempotent theo `order_id`).
- dispute-service phát `dispute.resolved {order_id, case_id, outcome: favor_buyer|favor_seller}` **đúng một lần**, chỉ khi case CLOSED/FINAL (hết appeal window hoặc sau kháng cáo). Escrow: favor_seller → COMPLETED, favor_buyer → REFUND_PENDING (hoàn toàn bộ về nguồn). `split` hoãn sau v1 (ADR-006 Q5).
- `dispute.withdrawn` → `DISPUTED → CLAIM_WINDOW`, không gia hạn window.
- Vi phạm đã xác nhận (`violation.enforced`): đơn còn CLAIM_WINDOW của asset đó → `DISPUTED` + `escrow.disputed {parent_case_id}` → dispute-service mở system dispute và quyết R7 favor_buyer. Đơn COMPLETED còn holdback HELD → **ghim** (`clawback_pending`). `violation.closed` → clawback phần đã ghim. `violation.restored` → nhả phần ghim và đặt lại tier. Escrow **không** tự mở dispute hệ thống (bỏ D7 cũ).
- `seller.risk_tier_raised` → đơn mới của seller giữ holdback `RISK_HOLDBACK_BPS`.
- Escrow-service **không** tự đánh giá tranh chấp. `POST /admin/orders/:id/resolve` chỉ còn là break-glass (RUNBOOK M06).

---

## 7. Thanh toán QR & webhook

### 7.1 Sinh QR
- Chuẩn VietQR (EMVCo), số tiền **cố định**, nội dung = `order_code`.
- `order_code`: 9–10 ký tự `[A-Z0-9]`, tiền tố `FDA`, bỏ ký tự dễ nhầm (0/O, 1/I), có 1 ký tự checksum để phát hiện gõ sai. Lý do: nhiều app ngân hàng cắt/biến đổi nội dung chuyển khoản; mã ngắn, không dấu, không khoảng trắng thì khớp ổn định hơn.
- Hết hạn 15 phút [GIẢ ĐỊNH]. Sau hết hạn, QR vẫn còn trong tay buyer → xử lý tiền đến muộn ở §7.3.

### 7.2 Webhook — quy tắc cứng
```
POST /v1/payments/webhook/:provider
1. Verify chữ ký theo spec của provider (HMAC/checksum) — sai → 401, ghi audit, KHÔNG xử lý
2. IP allowlist (nếu provider công bố)
3. Idempotency: INSERT payments ON CONFLICT (provider, provider_txn_id) DO NOTHING → đã có → trả 200 luôn
4. Tách order_code từ nội dung (regex khoan dung: bỏ dấu, bỏ khoảng trắng, uppercase, verify checksum)
5. Match:
   - không thấy đơn            → unmatched          → ledger unmatched_funds, hàng đợi admin
   - đơn AWAITING_PAYMENT & amount == đơn.amount → matched → FUNDED
   - amount ≠                  → amount_mismatch    → KHÔNG FUNDED, tự tạo refund toàn bộ (D8)
   - đơn EXPIRED/CANCELLED     → late_after_expiry  → xem 7.3
   - đơn đã FUNDED             → duplicate_for_order → refund toàn bộ khoản thừa
6. Trả 200 nhanh (<1s); việc nặng (publish, cấp quyền) chạy qua outbox
```
- Provider thường **gửi lại** webhook nếu không nhận 200 — bước 3 làm việc đó an toàn.
- **Reconcile sao kê** mỗi 15 phút: gọi API lịch sử giao dịch của provider, bù những giao dịch webhook bị mất. Webhook không đáng tin 100%.

### 7.3 Tiền đến muộn (sau khi đơn hết hạn)
- Nếu asset vẫn `active` và giá không đổi → **chấp nhận**, đưa đơn về FUNDED (D8), log `late_accept`.
- Ngược lại → refund toàn bộ.

### 7.4 Interface `PaymentProvider`
```go
type PaymentProvider interface {
    Name() string
    CreateQR(ctx context.Context, orderCode string, amount int64, expiresAt time.Time) (QRPayload, error)
    VerifyWebhook(r *http.Request, body []byte) (IncomingPayment, error)   // lỗi = chữ ký sai
    ListTransactions(ctx context.Context, from, to time.Time) ([]IncomingPayment, error) // reconcile
    Refund(ctx context.Context, p Payment, amount int64) (RefundResult, error)          // có thể ErrNotSupported
    Payout(ctx context.Context, acct PayoutAccount, amount int64, ref string) (PayoutResult, error) // có thể ErrNotSupported
}
```
Implement **trong spec này**: `sandbox` (giả lập đầy đủ, có endpoint `/dev/simulate-payment` chỉ bật ở môi trường dev/demo). Provider thật chọn ở D1/D2 — chỉ viết khi D1 đã có kết luận pháp lý. Refund/Payout `ErrNotSupported` → rơi về hàng đợi thủ công.

---

## 8. Anchoring bằng chứng (thay "Polygonscan link")

- Mỗi `order_events` có `event_hash` nối chuỗi với event trước của cùng đơn (hash chain) → sửa 1 event ở giữa là vỡ chuỗi.
- Worker mỗi 10 phút [GIẢ ĐỊNH]: gom các event chưa anchor → Merkle tree → ghi `merkle_root` lên testnet (1 tx gọi contract `EvidenceAnchor.anchor(bytes32 root, uint256 count)` hoặc tx data thuần — D-chain kế thừa M01-D5).
- `GET /v1/orders/:id/proof` → trả danh sách event + Merkle proof + tx hash + explorer link. Ai cũng tự verify được mà không cần tin backend.
- **Anchoring lỗi không chặn gì cả**: đơn vẫn chạy bình thường, batch được retry, metric `anchor_lag_seconds` cảnh báo khi > 1h.
- Không đưa PII lên chain — chỉ hash.

---

## 9. API Contract

> `api/openapi.yaml` là source of truth. Lỗi theo format M01 §8. Mọi POST tạo/đổi tiền nhận header `Idempotency-Key`.

| Method | Path | Auth | Feature |
|---|---|---|---|
| POST | `/v1/orders` | client/freelancer (buyer) | escrow-1 |
| GET | `/v1/orders/:id` | buyer/seller/admin | escrow-5, 9 |
| GET | `/v1/orders/:id/payment-qr` | buyer | escrow-1 (lấy lại QR khi còn hạn) |
| POST | `/v1/orders/:id/cancel` | buyer | chỉ khi AWAITING_PAYMENT |
| POST | `/v1/orders/:id/deliverables` | seller | escrow-2 (job) |
| POST | `/v1/orders/:id/confirm` | buyer | escrow-3 |
| POST | `/v1/orders/:id/refund-request` | buyer | escrow-4 (job quá hạn) |
| GET | `/v1/orders/:id/download` | buyer | escrow-7 → asset.IssueDownloadURL |
| GET | `/v1/orders/:id/timeline` | buyer/seller | escrow-9 |
| GET | `/v1/orders/:id/proof` | public (chỉ hash, không PII) | escrow-6 |
| GET | `/v1/me/orders` | auth | escrow-6 `?role=buyer|seller&status=&cursor=` |
| GET | `/v1/me/escrow-summary` | auth | escrow-9 (đang trong window, holdback, đã nhận...) |
| GET/POST/DELETE | `/v1/me/payout-accounts` | freelancer | escrow-8 thay thế (step-up 2FA từ M01 khi thêm/sửa) |
| POST | `/v1/payments/webhook/:provider` | chữ ký provider | escrow-1 |
| POST | `/dev/simulate-payment` | chỉ dev/demo | test & demo |
| GET | `/v1/admin/payments/unmatched` | admin | vận hành |
| POST | `/v1/admin/refunds/:id/mark-executed` | admin | refund thủ công |
| POST | `/v1/admin/payouts/:id/mark-executed` | admin | payout thủ công |

**gRPC (internal):** `escrow.OpenDispute` (M06), `escrow.GetOrder` (M06, M08), `escrow.HasCompletedPurchase(buyer_id, asset_id)` (M03 dùng trong `IssueDownloadURL`).

---

## 10. Events

**Publish (outbox):**
| Routing key | Payload | Consumer |
|---|---|---|
| `escrow.created` | `{order_id, order_type, buyer_id, seller_id, asset_id?, job_id?, amount}` | notification, analytics M03 |
| `escrow.funded` | `{order_id, ...}` | notification (seller), job-service |
| `escrow.delivered` | `{order_id, verification_level}` | notification (buyer) |
| `escrow.completed` | **`{escrow_id, buyer_id, seller_id, asset_id, job_id, completed_at, amount}`** — đúng contract đã cam kết ở M02 §12 và M03 §16 (`amount` là VND, không còn `amount_wei`) | profile (review gate, portfolio), asset (stats), notification |
| `escrow.refunded` | `{order_id, amount, reason}` | notification, asset |
| `escrow.cancelled` / `escrow.expired` | `{order_id}` | asset |
| `escrow.disputed` | snapshot đơn + `{reason, category, parent_case_id?}` | dispute-service (mở case), notification |
| `escrow.payout_paid` | `{order_id, seller_id, amount}` | notification |

**Consume:**
| Routing key | Hành động |
|---|---|
| `job.proposal_accepted` | tạo đơn job (D3) |
| `verifier.completed` | VERIFYING → DELIVERED / IN_PROGRESS |
| `dispute.resolved` `{order_id, case_id, outcome}` | DISPUTED → COMPLETED (favor_seller) / REFUND_PENDING (favor_buyer); split hoãn |
| `dispute.withdrawn` `{order_id, case_id}` | DISPUTED → CLAIM_WINDOW (không gia hạn) |
| `violation.enforced` `{case_id, case_no, asset_id, seller_id}` | đơn CLAIM_WINDOW → DISPUTED + `escrow.disputed{parent_case_id}`; đơn COMPLETED có holdback HELD → ghim |
| `violation.closed` `{case_id, case_no}` | clawback các holdback đã ghim |
| `violation.restored` `{case_id, case_no, seller_id, seller_tier}` | nhả holdback ghim, đặt lại tier |
| `seller.risk_tier_raised` `{seller_id, tier, case_id}` | `escrow.seller_risk` (tier chỉ tăng) |
| ~~`asset.frozen` / `asset.slashed`~~ | bỏ (ADR-006 Q2): asset bị freeze/gỡ → `asset.delisted` đã chặn đơn mới; dispute hệ thống do M06 mở |

Dataset nghiên cứu: view `escrow.research_dataset` (order_id băm, verification_level, claim_window_days, amount bucket, disputed, outcome, hours_to_dispute, clawed_back) — **không có buyer_id/seller_id thật**.

---

## 11. Test plan

### Unit
- State machine: mọi cạnh hợp lệ/không hợp lệ (table-driven từ bảng cạnh)
- Tính phí, holdback, làm tròn: tổng các phần luôn = amount (property test, 10k giá ngẫu nhiên)
- `order_code` checksum; parser nội dung CK với 20 biến thể thật (có dấu, có khoảng trắng, bị cắt, lẫn chữ khác)
- Hash chain event + Merkle proof verify

### Integration (testcontainers: Postgres, Redis, RabbitMQ; provider sandbox; Anvil cho anchor)
1. Mua asset happy path: tạo đơn → simulate payment → FUNDED → DELIVERED → CLAIM_WINDOW → confirm → COMPLETED → payout SCHEDULED; `escrow.completed` đúng payload
2. Auto-complete khi hết claim window
3. Tạo đơn lần 2 cùng asset khi đơn cũ còn chờ → trả lại đơn cũ
4. Buyer mua asset của chính mình → 400
5. Asset frozen → không tạo được đơn
6. Webhook chữ ký sai → 401, không có payment
7. Webhook gửi 2 lần → 1 payment, 1 lần FUNDED
8. Sai số tiền → amount_mismatch, không FUNDED, refund được tạo
9. Nội dung CK không có mã → unmatched, vào hàng đợi admin
10. Tiền đến sau hết hạn, asset còn active → late_accept FUNDED; asset đã delist → refund
11. Tiền đến 2 lần cho cùng đơn → khoản sau refund toàn bộ
12. Reconcile bắt được giao dịch mà webhook bị mất
13. Job: deliverable → verifier fail → IN_PROGRESS; pass → DELIVERED
14. Job quá hạn → refund-request → REFUND_PENDING → admin mark executed → REFUNDED
15. Refund về đúng payment nguồn; refund > số đã nhận → bị chặn
16. Dispute trong window → DISPUTED, auto-complete không chạy
17. Dispute sau window → từ chối
18. dispute.resolved favor_buyer → refund; favor_seller → COMPLETED + payout
19. Holdback nhả đúng ngày; clawback lấy từ holdback trước rồi reserve_fund
20. Ledger: sau mọi test, mọi txn_group tổng = 0; tổng bank_clearing khớp tổng tiền vào − tiền ra
21. Hai worker cùng auto-complete 1 đơn → chỉ 1 COMPLETED, 1 payout
22. Download: buyer chưa FUNDED → 403; người khác → 403
23. payout_accounts: STK lưu mã hoá, API chỉ trả 4 số cuối; thêm TK không có step-up → 403
24. Anchor: sửa tay 1 event trong DB → proof verify fail; RPC chết → đơn vẫn chạy, batch retry
25. Đổi claim_window_policy không ảnh hưởng đơn đã FUNDED
26. research_dataset không chứa account_id thật

**Coverage `internal/service`, `internal/ledger`, `internal/payment` ≥ 85%** (cao hơn module khác vì là tiền). `gosec`/`govulncheck` clean.

---

## 12. Phases & CHECKPOINT

### Phase 0 — Đối chiếu & chốt
- Đọc `00_TONG_HOP_RESEARCH_VA_LO_TRINH.md` + tài liệu Prova liên quan; liệt kê mọi chỗ spec này lệch với research (đặc biệt các mục `[GIẢ ĐỊNH]`, `[CHƯA XÁC MINH]`).
- Recommendation cho D1–D8. **Không code.**
- 🛑 **CHECKPOINT 0**

### Phase 1 — Skeleton, schema, ledger, state machine
- Migrations §5 + trigger cân ledger, sqlc, config (fee_rate, reserve_rate, policy seed), `transition()` + bảng cạnh, hash chain event, outbox, docker-compose.
- 🛑 **CHECKPOINT 1:** unit test state machine + ledger + làm tròn xanh.

### Phase 2 — Đơn asset + QR + webhook (sandbox)
- `PaymentProvider` + sandbox, tạo đơn, QR, webhook pipeline §7.2, hết hạn, tiền muộn, reconcile, hàng đợi unmatched.
- 🛑 **CHECKPOINT 2:** test 3–12 pass. Demo: tạo đơn → QR → simulate → FUNDED.

### Phase 3 — Giao hàng asset, claim window, hoàn tất
- DELIVERED ngay, download qua M03, confirm, auto-complete worker, `escrow.completed`.
- 🛑 **CHECKPOINT 3:** test 1, 2, 21, 22, 25 pass. Chạy E2E với profile-service: review mở được sau COMPLETED.

### Phase 4 — Job flow (nếu D3 giữ trong phạm vi)
- Tạo đơn từ proposal, deliverables, verifier client (stub có cấu hình), revision, timeout refund.
- 🛑 **CHECKPOINT 4:** test 13, 14 pass.

### Phase 5 — Refund, payout, holdback, reserve, dispute hook
- Payout scheduler, payout_accounts mã hoá + step-up, holdback release/clawback, reserve fund, gRPC OpenDispute, consumer dispute.resolved, màn admin thủ công.
- 🛑 **CHECKPOINT 5:** test 15–20, 23 pass. **Review riêng luồng tiền ra** (chỗ dễ mất tiền nhất).

### Phase 6 — Anchoring
- Merkle batch, contract/tx anchor trên testnet, `/proof`.
- 🛑 **CHECKPOINT 6:** test 24 pass. Demo verify proof bằng script độc lập (không dùng code backend).

### Phase 7 — Read APIs, dashboard, dataset nghiên cứu
- `/me/orders`, timeline, escrow-summary, research_dataset.
- 🛑 **CHECKPOINT 7:** test 26 pass.

### Phase 8 — Hardening
- Load test webhook (500 webhook/phút có trùng lặp), gosec/govulncheck, Grafana (unmatched count, anchor lag, payout fail), runbook (webhook ngừng, tiền không khớp, anchor treo), Helm.
- 🛑 **CHECKPOINT 8:** DoD §14.

---

## 13. 🔴 OPEN DECISIONS

**D1. Dòng tiền đi qua tài khoản nào? (BLOCKER PHÁP LÝ — không phải quyết định kỹ thuật)**
- (a) **Thẳng tài khoản seller:** QR của seller, nền tảng không chạm tiền. An toàn pháp lý nhất, nhưng **mất bảo vệ buyer** — không có gì để giữ trong claim window.
- (b) **Tài khoản thu của nền tảng** rồi chi lại seller: có escrow thật, nhưng đây chính là câu hỏi "gom tiền nhiều seller" có thể cần giấy phép trung gian thanh toán.
- (c) **Đối tác có giấy phép** thu hộ/chi hộ và giữ tiền: đúng hướng sản phẩm thật, nhưng cần xác minh đối tác nào ở VN cung cấp dịch vụ này cho marketplace, điều kiện, chi phí. `[CHƯA XÁC MINH]`
- (d) **Đồ án chạy sandbox**, không xử lý tiền thật; báo cáo trình bày (c) là kiến trúc triển khai thật, kèm phân tích pháp lý.
- 👉 **Đề xuất: (d) cho code + demo, (c) cho báo cáo**, với điều kiện mục "multi-seller fund routing" trong research được viết rõ mức độ tin cậy. Code không phụ thuộc lựa chọn nhờ `PaymentProvider`. Đây là câu hội đồng gần như chắc chắn hỏi — cần câu trả lời có nguồn, không phải lập luận kỹ thuật.

**D2. Provider nhận webhook chuyển khoản.** Có các dịch vụ bắt biến động số dư/chuyển khoản và bắn webhook (ví dụ loại dịch vụ như Casso, SePay, PayOS) — `[CHƯA XÁC MINH]` tính năng refund/payout API và điều kiện pháp lý của từng bên. 👉 Chọn sau D1; spec chỉ yêu cầu interface §7.4.

**D3. Job escrow có trong phạm vi v1 không?** Feature-list có job-5 "tạo escrow với người được chọn", nhưng ghi chú Prova tập trung vào **mua asset số** (source code, template, workflow...).
- 👉 **Đề xuất:** state machine giữ nhánh job (rẻ), nhưng **Phase 4 là tuỳ chọn** — chỉ làm nếu Job module (M04) cũng nằm trong Tier 1. Cần Tuan đối chiếu với `scope-decision.md`.

**D4. Xác minh tài khoản nhận tiền của seller.** Không xác minh → seller nhập STK người khác (rửa tiền/nhầm). 👉 Tên chủ TK phải khớp tên KYC (M02 profile-6) **hoặc** xác minh bằng giao dịch 1.000đ ngược chiều. Với sandbox: chỉ kiểm tra định dạng + ghi `verified_at = null`.

**D5. Stake của seller (escrow-8, asset-1) thay bằng gì?** Stake crypto đã bị loại.
- (a) Không stake, chỉ holdback + reserve fund.
- (b) Seller mới bị holdback cao hơn (vd 30% trong 30 ngày), giảm dần theo lịch sử tốt — "stake ngầm" bằng chính doanh thu.
- 👉 **Đề xuất: (b).** Giữ được ý răn đe của stake mà không cần seller nạp tiền trước (nạp trước = số dư = vấn đề pháp lý). Thêm cột `seller_tier` vào policy.

**D6. Thực thi refund/payout.** 👉 v1: hàng đợi thủ công cho admin (file lệnh chi + nhập mã GD), provider API khi có. Lịch payout hằng ngày.

**D7. Asset bị freeze/slash khi đơn đang trong claim window.** 👉 Tự mở dispute hệ thống cho mọi đơn còn trong window của asset đó; đơn đã COMPLETED thì chỉ tác động qua holdback. Chia tỉ lệ (split) do M06 quyết.

**D8. Chính sách tiền lệch/muộn.** 👉 Lệch số tiền → hoàn toàn bộ, không chấp nhận một phần (đơn giản, tránh tranh cãi). Tiền muộn → chấp nhận nếu asset còn active và giá không đổi, ngược lại hoàn.

Ngoài ra cần Tuan cung cấp số liệu thay các `[GIẢ ĐỊNH]`: phí nền tảng %, reserve rate %, claim window theo từng mức kiểm định, holdback % và số ngày, thời hạn QR.

---

## 14. Definition of Done

- [ ] 26/26 integration test pass, coverage ≥ 85% ở service/ledger/payment
- [ ] Không tồn tại API/bảng nào thể hiện "số dư user" có thể nạp/rút
- [ ] Mọi khoản tiền vào/ra truy về đúng 1 đơn; ledger cân 100%
- [ ] Webhook: chữ ký, idempotency, reconcile đều có test
- [ ] STK ngân hàng mã hoá, chỉ lộ 4 số cuối, có audit khi giải mã
- [ ] Proof anchoring verify được bằng script độc lập
- [ ] `escrow.completed` payload khớp contract M02/M03
- [ ] Mọi `[GIẢ ĐỊNH]` đã được thay bằng số liệu chốt hoặc ghi rõ trong báo cáo là tham số thí nghiệm
- [ ] `gosec` không HIGH, `govulncheck` clean; Helm + runbook

---

## 15. ⚠️ Ảnh hưởng ngược lên M01–M03 (cần sửa trước khi code M03)

Spec M03 đã viết theo feature-list cũ (on-chain). Với kiến trúc Prova, các điểm sau **sai** và phải sửa:

| M03 hiện ghi | Phải thành |
|---|---|
| `registerAsset()` payable + stake 10 AVAX | Không stake. Chỉ **anchor content hash** (proof-of-existence), có thể dùng chung batch anchoring §8 |
| D3: giá on-chain `setPrice()` | Giá ở DB asset-service, escrow **snapshot** lúc tạo đơn; tiền được xác minh bằng khớp số tiền webhook, không cần chain |
| D2: 1-of-1 NFT, `sold` khi Transfer | Hàng mục tiêu là source code/template/workflow → **bán nhiều lần theo license** là mặc định tự nhiên. SBT license là tuỳ chọn (Prova: "optional extra") |
| `locked_by_escrow` chặn delist/sửa giá | Không cần khoá asset (bán nhiều lần); giá đã snapshot trong đơn |
| `price_wei NUMERIC(78,0)` | `price BIGINT` (VND) |
| receipt watcher / reconcile ownerOf / verify-ownership (asset-8) | Thay bằng verify **proof anchoring** của content hash |
| `IssueDownloadURL` kiểm tra `ownerOf` | Kiểm tra `escrow.HasCompletedPurchase` hoặc đơn đang `CLAIM_WINDOW` |

M01 (wallet login, multi-wallet) vẫn đúng kỹ thuật nhưng mất vai trò trung tâm — có thể hạ ưu tiên xuống P1/P2. M02 không bị ảnh hưởng trừ `portfolio_items` (bỏ `nft_owned` nếu không làm SBT).

**Đề xuất:** viết lại M03 thành v2 trước khi Claude Code bắt đầu M03 Phase 1.

---

## 16. Prompt để chạy trong Claude Code

```
Đọc kỹ 05_ESCROW_TRANSACTIONS.md, kèm 02_PROFILE_PORTFOLIO.md và
03_ASSET_MANAGEMENT.md (lưu ý §15 của spec 05: M03 có chỗ đã lỗi thời).
Đọc thêm docs/research/00_TONG_HOP_RESEARCH_VA_LO_TRINH.md.

Chế độ PHASE-GATED: dừng ở mỗi 🛑 CHECKPOINT, in báo cáo, chờ "approved".

Bắt đầu Phase 0: đối chiếu spec với file research, liệt kê mọi mục
[GIẢ ĐỊNH]/[CHƯA XÁC MINH] và giá trị research đã chốt (nếu có), rồi đưa
recommendation cho D1–D8. Đừng viết code.

Ràng buộc cứng — vi phạm là fail:
- KHÔNG có số dư nội bộ, KHÔNG nạp/rút tự do. Mọi tiền vào/ra gắn 1 order.
- KHÔNG lock tiền on-chain, KHÔNG stake crypto. Chain chỉ để anchor hash.
- Tiền = BIGINT đồng VND. Cấm float.
- Mọi chuyển trạng thái qua transition() + SELECT FOR UPDATE.
- Webhook: verify chữ ký, idempotent theo provider_txn_id, khớp đúng số tiền.
- Refund chỉ về đúng tài khoản nguồn.
- Ledger kép, tổng mỗi txn_group = 0 (constraint trigger).
- Lỗi anchoring không bao giờ chặn luồng tiền.
- STK ngân hàng mã hoá, không log, không vào event.
- Chỉ implement provider sandbox cho tới khi D1 có kết luận.
- Simplicity first: không thêm gì ngoài spec.
```
