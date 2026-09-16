# Lưu Trữ Kỹ Thuật & Đánh Giá Chi Phí — Tích Hợp QR Top-up

### Phân tích từ Codebase hiện tại + Lộ trình triển khai 1-7 tuần
*Ngày: 07/09/2026*

---

## 1. Hiện Trạng Codebase

Toàn bộ nhóm module thanh toán (M19-M25) **chưa có implementation**. Dưới đây là chi tiết:

### 1.1. Code Tồn Tại

| Component | File | Chức năng | Trạng thái |
|---|---|---|---|
| Web3 Wallet Signing | `blockchain-service/internal/wallet/wallet.go` | ECDSA signing cho on-chain tx | ✅ Tồn tại — minimal |
| SIWE Auth + Wallet Linking | `user-service/internal/handler/wallet_handler.go` | Web3 identity auth | ✅ Tồn tại — identity only |
| Wallet DB CRUD | `user-service/internal/repository/wallet_repository.go` | account_wallets table | ✅ Tồn tại |
| Wallet Auth Usecase | `user-service/internal/usecase/wallet_auth.go` | SIWE login/link logic | ✅ Tồn tại |
| Escrow Event Consumer | `user-service/internal/usecase/review_usecase.go` | Creates review eligibility from `escrow.completed` | ✅ Tồn tại — consumer only |
| RBAC Escrow Permissions | `user-service/migrations/0001_init_rbac.up.sql` | ESCROW module/function/permission definitions | ✅ Tồn tại — schema only |
| AssetRegistry.sol | `contracts/contracts/AssetRegistry.sol` | Asset registration (no payment/escrow) | ✅ Tồn tại |
| QR Payment Research | `docs/research/Giải pháp tích hợp nạp tiền qua mã QR` | Architecture doc for M20 Pay-Fiat | ✅ Tồn tại |
| Module Architecture Spec | `docs/research/Kien_truc_He_thong_Feature_Module.md` | Full 35-module spec | ✅ Tồn tại |

### 1.2. Code Chưa Tồn (Gap List)

| Module | Spec Reference | Mô tả | Trạng thái |
|---|---|---|---|
| **M19 Order** | F35, F43, F46 | Cart, checkout, order management, refunds, mã giảm giá | ❌ NOT IMPLEMENTED |
| **M20 Pay-Fiat** | F36 | VietQR, MoMo, ZaloPay, VNPay integration, QR generation, webhook handlers | ❌ NOT IMPLEMENTED |
| **M21 Pay-Chain** | F37, F38 | On-chain stablecoin payments, gasless transactions, relayer | ❌ NOT IMPLEMENTED |
| **M22 Escrow** | F39, F40 | Smart contract escrow, auto-release, seller staking, slash | ❌ NOT IMPLEMENTED |
| **M23 License/Entitlement** | F41 | NFT-based entitlement, download authorization | ❌ NOT IMPLEMENTED |
| **M25 Ledger & Payout** | F44, F45 | Internal ledger, balance tracking, withdrawal, reconciliation, VAT/invoice | ❌ NOT IMPLEMENTED |
| **Escrow Smart Contract** | — | Solidity contract for escrow, stake, slash, deposit, withdraw | ❌ NOT IMPLEMENTED |
| **Webhook Handlers** | — | Payment gateway callback endpoints | ❌ NOT IMPLEMENTED |
| **Payment Gateway Config** | — | API keys, merchant IDs, webhook secrets | ❌ NOT IMPLEMENTED |
| **Custodial Wallet** | F03 | Fiat balance management per user (M02 extension) | ❌ NOT IMPLEMENTED |
| **QR Code Generation** | — | Dynamic QR for bank transfers with unique transaction IDs | ❌ NOT IMPLEMENTED |
| **Reconciliation** | — | Matching webhook data with pending top-up requests | ❌ NOT IMPLEMENTED |
| **Escrow API Routes** | — | `/api/v1/escrows/*` endpoints (defined in RBAC but no handlers) | ❌ NOT IMPLEMENTED |

### 1.3. Kết Luận Hiện Trạng

- **Gateway proxy** (`api-gateway/internal/proxy/proxy.go`) chỉ route đến `user-service`, chưa có route cho payment/escrow/order
- **Docker Compose** chưa có service `payment-service`, `escrow-service`, `order-service`
- **Smart contract** chỉ có `AssetRegistry.sol` — chưa có `EscrowContract.sol`
- **User-service** có consumer `HandleEscrowCompleted` nhưng **chưa có service nào publish event** `escrow.completed`

---

## 2. So Sánh Cổng Thanh Toán Việt Nam

### 2.1. Bảng Tổng Hợp

| Gateway | Loại | Phí/GD | Settlement | Phí hàng tháng | Sandbox | Webhook Auth |
|---|---|---|---|---|---|---|
| **VietQR** | QR Bank Transfer (NAPAS) | **0.8%** hoặc **1,600 VND** flat | Instant (247) | 132k-240k VND/th | ✅ | Bearer JWT + checksum |
| **Casso** | Bank Transaction Monitor | **0 VND** (subscription) | N/A (detect only) | 0-4.5tr VND/năm | ✅ | HMAC secure-token |
| **MoMo** | E-Wallet + Gateway | **1.1-1.8%** | T+1 đến T+2 | 0 | ✅ | HMAC-SHA256 |
| **VNPay** | Payment Gateway | **0.88-1.1%** | T+1 đến T+3 | Setup 2tr VND | ✅ | HMAC-SHA512 |
| **ZaloPay** | E-Wallet + Gateway | **1-2%** | T+1 đến T+2 | 0 | ✅ | HMAC-SHA256 |

### 2.2. Chi Tiết API

#### VietQR

| Endpoint | Method | URL (Production) | Mô tả |
|---|---|---|---|
| Generate QR | POST | `https://api.vietqr.org/vqr/api/qr/generate-customer` | Tạo QR động/tĩnh |
| Get Token | POST | `https://api.vietqr.org/vqr/api/token_generate` | Lấy bearer token |
| Check Transaction | POST | `https://api.vietqr.org/vqr/api/transactions/check-order` | Kiểm tra trạng thái GD |
| Transaction Sync | POST | YOUR endpoint | Nhận thông báo giao dịch |

**QR Types:**
- `qrType=0` — Dynamic QR (amount + orderId, hết hạn 15 phút)
- `qrType=1` — Static QR (không amount, user tự nhập)
- `qrType=3` — Semi-dynamic QR (amount fixed)

**Request Example:**
```json
{
  "bankCode": "970415",
  "bankAccount": "1234567890",
  "userBankName": "NGUYEN VAN A",
  "content": "TOPUP ORDER001",
  "qrType": 0,
  "amount": 100000,
  "orderId": "ORDER001",
  "transType": "C",
  "urlLink": "https://yourapp.com/payment/success"
}
```

**Webhook Callback:**
```json
{
  "bankaccount": "1234567890",
  "amount": "100000",
  "transType": "C",
  "content": "TOPUP ORDER001",
  "transactionid": "TXN-123",
  "transactiontime": "2026-09-07 12:30:00",
  "referencenumber": "REF-456",
  "orderId": "ORDER001"
}
```

#### Casso

| Endpoint | Method | URL | Mô tả |
|---|---|---|---|
| Create Webhook | POST | `https://oauth.casso.vn/v2/webhooks` | Đăng ký webhook URL |
| Get Transactions | GET | `https://oauth.casso.vn/v2/transactions` | Lấy danh sách GD |

**Casso KHÔNG PHẢI payment gateway** — chỉ là dịch vụ theo dõi giao dịch ngân hàng và gửi webhook khi phát hiện giao dịch mới.

**Webhook Callback:**
```json
{
  "error": 0,
  "data": {
    "id": 6785,
    "reference": "BANK_REF_ID",
    "description": "giao dich thu nghiem",
    "amount": 79000,
    "transactionDateTime": "2026-09-07 00:34:57",
    "accountNumber": "88888888",
    "bankName": "VPBank",
    "counterAccountName": "NGUYEN VAN A",
    "counterAccountNumber": "8888888888",
    "counterAccountBankId": "970415"
  }
}
```

#### MoMo

| Endpoint | Method | URL (Prod) | URL (Sandbox) |
|---|---|---|---|
| Create Payment | POST | `https://payment.momo.vn/v2/gateway/api/create` | `https://test-payment.momo.vn/v2/gateway/api/create` |
| Query Order | POST | `https://payment.momo.vn/v2/gateway/api/query` | `https://test-payment.momo.vn/v2/gateway/api/query` |
| Refund | POST | `https://payment.momo.vn/v2/gateway/api/refund` | `https://test-payment.momo.vn/v2/gateway/api/refund` |

**Request Example:**
```json
{
  "partnerCode": "M_PARTNER",
  "accessKey": "...",
  "requestId": "unique-request-id",
  "amount": 100000,
  "orderId": "ORDER-001",
  "orderInfo": "Top up account",
  "redirectUrl": "https://yourapp.com/return",
  "ipnUrl": "https://yourapp.com/api/momo/ipn",
  "requestType": "captureWallet",
  "lang": "vi"
}
```

**IPN Callback:**
```json
{
  "partnerCode": "M_PARTNER",
  "orderId": "ORDER-001",
  "amount": 100000,
  "resultCode": 0,
  "message": "Success",
  "transId": 123456789,
  "signature": "<HMAC-SHA256>"
}
```

#### VNPay

| Endpoint | Method | URL (Prod) | URL (Sandbox) |
|---|---|---|---|
| Create Payment URL | GET | `https://vnpayment.vn/paymentv2/vpcpay.html` | `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html` |
| Generate QR | GET | Same host + `vnp_Command=genqr` | Same |
| Query DR | POST | `https://vnpayment.vn/merchant_webapi/api/transaction` | Same |

**QR Generation (signed GET params):**
```
vnp_Version=2.1.0
vnp_Command=genqr
vnp_TmnCode=MERCHANT_CODE
vnp_Amount=10000000      // amount * 100
vnp_TxnRef=ORDER-001
vnp_OrderInfo=Top+up+account
vnp_CreateDate=20260907120000
vnp_ExpireDate=20260907121500
vnp_SecureHash=<HMAC-SHA512>
```

#### ZaloPay

| Endpoint | Method | URL (Prod) | URL (Sandbox) |
|---|---|---|---|
| Create Order | POST | `https://openapi.zalopay.vn/v2/create` | `https://sb-openapi.zalopay.vn/v2/create` |
| Query Order | POST | `https://openapi.zalopay.vn/v2/query` | `https://sb-openapi.zalopay.vn/v2/query` |
| Refund | POST | `https://openapi.zalopay.vn/v2/refund` | `https://sb-openapi.zalopay.vn/v2/refund` |

**Request Example:**
```json
{
  "app_id": 2553,
  "app_user": "user_001",
  "app_trans_id": "260907_order001",
  "app_time": 1757232000000,
  "amount": 100000,
  "item": "[]",
  "embed_data": "{}",
  "description": "Top up account",
  "mac": "<HMAC-SHA256>"
}
```

### 2.3. Hạn Mức Giao Dịch

| Gateway | Minimum | Maximum | Ghi chú |
|---|---|---|---|
| VietQR | Không có | Không có (phụ thuộc bank) | QR hết hạn 15 phút; content max 19-23 chars; orderId max 13 chars |
| Casso | Không có | Phụ thuộc tài khoản ngân hàng | Casso không có hạn mức riêng |
| MoMo | 1,000 VND | 50,000,000 VND/GD | Còn phụ thuộc tier KYC của user |
| VNPhường theo merchant agreement | Tùy thỏa thuận | Tùy thỏa thuận | Tương tự hạn mức ngân hàng |
| ZaloPay | Không có | Tùy phương thức | Wallet: ~10M VND/GD; Cards: theo hạn mức bank |

---

## 3. Luồng Kỹ Thuật Đề Xuất

### 3.1. Luồng Chính (Happy Path)

```
┌──────────────────────────────────────────────────────────────────────┐
│                     USER (Mobile/Web App)                            │
│  1. Nhập số tiền muốn nạp (ví dụ: 500,000 VND)                    │
│  2. Chọn phương thức: [VietQR] [MoMo] [ZaloPay] [VNPay]            │
└────────────────────────────┬─────────────────────────────────────────┘
                             │ POST /api/v1/topups
                             │ Body: { amount: 500000, method: "vietqr" }
                             ▼
┌──────────────────────────────────────────────────────────────────────┐
│  API GATEWAY (Go + Fiber)                                           │
│  → Route: POST /api/v1/topups/* → payment-service                   │
│  → Rate limit: 5 GD/phút/user (Redis)                              │
└────────────────────────────┬─────────────────────────────────────────┘
                             │
                             ▼
┌──────────────────────────────────────────────────────────────────────┐
│  PAYMENT SERVICE (Go + Fiber) — Module M20                           │
│                                                                      │
│  ┌─────────────────────────────────────────────────────────────────┐ │
│  │ Step 1: Tạo Top-up Request                                     │ │
│  │  - Sinh `topup_id` UUID                                        │ │
│  │  - Tạo unique content: "TOPUP {topup_id[:8]}"                  │ │
│  │  - Lưu vào DB (BEGIN TRANSACTION):                             │ │
│  │    INSERT INTO topup_requests                                  │ │
│  │    (id, user_id, amount, method, content, status, expires_at)  │ │
│  │  - expires_at = NOW() + 15 phút                                │ │
│  └──────────────────────────┬──────────────────────────────────────┘ │
│                             │                                        │
│  ┌──────────────────────────▼──────────────────────────────────────┐ │
│  │ Step 2: Gọi Cổng Thanh Toán                                    │ │
│  │                                                                 │ │
│  │  if method == "vietqr":                                         │ │
│  │    → POST api.vietqr.org/vqr/api/qr/generate-customer          │ │
│  │    → Response: qrImageUrl, content                              │ │
│  │                                                                 │ │
│  │  if method == "momo":                                           │ │
│  │    → POST payment.momo.vn/v2/gateway/api/create                │ │
│  │    → Response: qrCode (base64), payUrl                         │ │
│  │                                                                 │ │
│  │  if method == "zalopay":                                        │ │
│  │    → POST openapi.zalopay.vn/v2/create                         │ │
│  │    → Response: qr_code (VietQR NAPAS string)                   │ │
│  │                                                                 │ │
│  │  if method == "vnpay":                                          │ │
│  │    → GET vnpayment.vn/paymentv2/vpcpay.html?signed_params      │ │
│  │    → Response: payment URL (hiển thị QR)                       │ │
│  └──────────────────────────┬──────────────────────────────────────┘ │
│                             │                                        │
│  ┌──────────────────────────▼──────────────────────────────────────┐ │
│  │ Step 3: Trả QR cho User                                        │ │
│  │  Response: {                                                   │ │
│  │    topup_id,                                                   │ │
│  │    qr_image: "data:image/png;base64,...",                      │ │
│  │    amount: 500000,                                             │ │
│  │    expires_at: "2026-09-07T12:15:00Z",                         │ │
│  │    method: "vietqr",                                           │ │
│  │    content: "TOPUP a1b2c3d4"                                   │ │
│  │  }                                                             │ │
│  │  QR expires sau 15 phút (VietQR dynamic)                       │ │
│  └─────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────┘
                             │
                             ▼ User quét QR bằng app ngân hàng/ví
                             │ Xác nhận thanh toán trên điện thoại
                             │
┌──────────────────────────────────────────────────────────────────────┐
│  CỔNG THANH TOÁN → WEBHOOK CALLBACK                                 │
│                                                                      │
│  [VietQR Transaction Sync] ──┐                                      │
│  [MoMo IPN Callback] ────────┤                                      │
│  [ZaloPay Callback] ─────────┤──▶ POST /api/v1/webhooks/{provider}  │
│  [VNPay IPN] ────────────────┤                                      │
│  [Casso Webhook] ────────────┘  (backup detection)                  │
└────────────────────────────┬─────────────────────────────────────────┘
                             │
                             ▼
┌──────────────────────────────────────────────────────────────────────┐
│  WEBHOOK HANDLER (payment-service)                                   │
│                                                                      │
│  Step 4: Xác thực Webhook                                          │
│  ├─ Verify signature (HMAC-SHA256/512 tùy gateway)                  │
│  ├─ Check source IP (VietQR, MoMo có IP whitelist)                 │
│  ├─ Check idempotency: event_id đã xử lý chưa?                    │
│  │   → INSERT INTO webhook_events (provider, event_id, payload)    │
│  │   → Nếu duplicate → return 200 OK, skip processing              │
│  └─ Nếu không hợp lệ → return 401/400, log warning                 │
│                                                                      │
│  Step 5: Đối soát                                                  │
│  ├─ Trích xuất topup_id từ content/description                      │
│  ├─ SELECT * FROM topup_requests WHERE id = topup_id               │
│  ├─ Kiểm tra:                                                      │
│  │   ├─ amount khớp?                                               │
│  │   ├─ status == 'pending'?                                       │
│  │   └─ expires_at > NOW()?                                        │
│  └─ Nếu không khớp →标记 "cần kiểm tra thủ công" (M32 Admin)       │
│                                                                      │
│  Step 6: Cập nhật Số dư (DB TRANSACTION)                           │
│  ├─ BEGIN TRANSACTION                                              │
│  ├─ UPDATE topup_requests SET status='completed', completed_at=NOW │
│  ├─ INSERT INTO ledger_entries                                     │
│  │   (user_id, type='topup', amount=+500000, reference_id=topup_id)│
│  ├─ INSERT INTO user_balances ... ON CONFLICT DO UPDATE             │
│  │   SET available = available + 500000, updated_at=NOW()          │
│  ├─ COMMIT                                                         │
│  └─ Nếu lỗi → ROLLBACK, return 500, retry sau                    │
│                                                                      │
│  Step 7: Publish Event                                              │
│  ├─ RabbitMQ: publish "topup.completed"                             │
│  │   { user_id, amount, method, topup_id, completed_at }           │
│  └─ notification-service consume → gửi push/email cho user         │
└──────────────────────────────────────────────────────────────────────┘
```

### 3.2. Luồng Xử Lý Ngoại Lệ

| Ngoại lệ | Xử lý |
|---|---|
| **User chuyển sai nội dung** | Webhook arrives nhưng không match topup_id → flag cho admin reconciliation (M32) |
| **User chuyển sai số tiền** | Amount không khớp → flag thủ công, KHÔNG tự động credit |
| **QR hết hạn (15 phút)** | User still pays → webhook arrives nhưng topup_request đã expired → flag thủ công |
| **Webhook fail (gateway retry)** | Casso/MoMo retry lên 3 lần; VietQR retry tùy config; Always return 200 OK khi xử lý xong |
| **Gateway outage** | Fallback sang gateway khác (VietQR primary → MoMo backup) hoặc hiển thị "thử lại sau" |
| **Double webhook (idempotent)** | Check webhook_events.event_id → nếu đã có → skip, return 200 OK |
| **DB transaction fail** | ROLLBACK, return 500, gateway sẽ retry webhook |

---

## 4. Database Schema

### 4.1. Top-up Requests

```sql
CREATE TABLE topup_requests (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id),
    amount            BIGINT NOT NULL,  -- VND, integer (không dùng decimal)
    method            VARCHAR(20) NOT NULL CHECK (method IN ('vietqr','momo','zalopay','vnpay')),
    status            VARCHAR(20) NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','completed','failed','expired','manual_review')),
    gateway_order_id  VARCHAR(64),  -- mã từ cổng thanh toán
    content           VARCHAR(32) NOT NULL UNIQUE,  -- nội dung chuyển khoản duy nhất
    qr_image_url      TEXT,
    expires_at        TIMESTAMPTZ NOT NULL,
    completed_at      TIMESTAMPTZ,
    failure_reason    TEXT,  -- lý do fail (dành cho admin)
    reviewed_by       UUID REFERENCES users(id),  -- admin xử lý thủ công
    reviewed_at       TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_topup_user_status ON topup_requests(user_id, status);
CREATE INDEX idx_topup_content ON topup_requests(content);
CREATE INDEX idx_topup_gateway_order ON topup_requests(gateway_order_id);
CREATE INDEX idx_topup_pending_expires ON topup_requests(status, expires_at)
    WHERE status = 'pending';
```

### 4.2. Ledger Entries (Double-Entry)

```sql
CREATE TABLE ledger_entries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id),
    type            VARCHAR(20) NOT NULL
                    CHECK (type IN ('topup','purchase','escrow_lock','escrow_release','payout','slash','refund')),
    amount          BIGINT NOT NULL,  -- positive = credit, negative = debit
    balance_after   BIGINT NOT NULL,  -- số dư sau giao dịch (snapshot)
    reference_type  VARCHAR(32),  -- 'topup_request','order','escrow','payout'
    reference_id    UUID,
    description     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ledger_user ON ledger_entries(user_id, created_at);
CREATE INDEX idx_ledger_reference ON ledger_entries(reference_type, reference_id);
```

### 4.3. User Balances

```sql
CREATE TABLE user_balances (
    user_id     UUID PRIMARY KEY REFERENCES users(id),
    available   BIGINT NOT NULL DEFAULT 0,  -- số dư khả dụng (rút được, mua hàng được)
    locked      BIGINT NOT NULL DEFAULT 0,  -- đang trong escrow (không dùng được)
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (available >= 0),
    CHECK (locked >= 0)
);
```

### 4.4. Webhook Events (Idempotency + Audit)

```sql
CREATE TABLE webhook_events (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider          VARCHAR(20) NOT NULL,
    event_id          VARCHAR(128) NOT NULL,  -- unique ID từ gateway
    payload           JSONB NOT NULL,
    processed         BOOLEAN NOT NULL DEFAULT FALSE,
    topup_request_id  UUID REFERENCES topup_requests(id),
    error_message     TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(provider, event_id)
);

CREATE INDEX idx_webhook_unprocessed ON webhook_events(provider, processed)
    WHERE processed = FALSE;
```

---

## 5. Đánh Giá Chi Phí

### 5.1. Chi Phí Theo Từng Gateway

| Gateway | Phí/GD | Phí hàng tháng | Sandbox | Phù hợp cho |
|---|---|---|---|---|
| **VietQR (Pro Flex)** | 0.8% + VAT | 132k-240k VND | ✅ | Giao dịch nhỏ, frequent |
| **VietQR (Pro Fix)** | 1,600 VND + VAT | 132k-240k VND | ✅ | Giao dịch lớn |
| **Casso** | 0 VND | 0-4.5tr VND/năm | ✅ | Backup webhook detection |
| **MoMo** | 1.1-1.8% | 0 | ✅ | Ví điện tử 50M+ user |
| **VNPay** | 0.88-1.1% | Setup 2tr VND | ✅ | Đa phương thức, phổ biến nhất |
| **ZaloPay** | 1-2% | 0 | ✅ | Zalo ecosystem |

### 5.2. Mô Phỏng Chi Phí Theo Quy Mô

#### Scenario A: 100 GD/tháng, avg 300k VND/GD

| Gateway | Phí GD/tháng | Phí cố định/tháng | **Tổng tháng** | **Tỷ lệ hiệu dụng** |
|---|---|---|---|---|
| VietQR (0.8%) | 240,000 | 132,000 | **372,000 VND** | **1.24%** |
| VietQR (1,600) | 160,000 | 132,000 | **292,000 VND** | **0.97%** |
| MoMo (1.5%) | 450,000 | 0 | **450,000 VND** | **1.50%** |
| VNPay (1%) | 300,000 | 167,000* | **467,000 VND** | **1.56%** |
| ZaloPay (1.5%) | 450,000 | 0 | **450,000 VND** | **1.50%** |

*VNPay setup 2tr amortized 12 tháng = ~167k/tháng

#### Scenario B: 500 GD/tháng, avg 500k VND/GD

| Gateway | Phí GD/tháng | Phí cố định/tháng | **Tổng tháng** | **Tỷ lệ hiệu dụng** |
|---|---|---|---|---|
| VietQR (0.8%) | 2,000,000 | 132,000 | **2,132,000 VND** | **0.85%** |
| VietQR (1,600) | 800,000 | 132,000 | **932,000 VND** | **0.37%** |
| MoMo (1.5%) | 3,750,000 | 0 | **3,750,000 VND** | **1.50%** |
| VNPay (1%) | 2,500,000 | 167,000 | **2,667,000 VND** | **1.07%** |
| ZaloPay (1.5%) | 3,750,000 | 0 | **3,750,000 VND** | **1.50%** |

#### Scenario C: 1,000 GD/tháng, avg 500k VND/GD

| Gateway | Phí GD/tháng | Phí cố định/tháng | **Tổng tháng** | **Tỷ lệ hiệu dụng** |
|---|---|---|---|---|
| VietQR (0.8%) | 4,000,000 | 132,000 | **4,132,000 VND** | **0.83%** |
| **VietQR (1,600)** | **1,600,000** | **132,000** | **1,732,000 VND** | **0.35%** |
| MoMo (1.5%) | 7,500,000 | 0 | **7,500,000 VND** | **1.50%** |
| VNPay (1%) | 5,000,000 | 167,000 | **5,167,000 VND** | **1.03%** |
| ZaloPay (1.5%) | 7,500,000 | 0 | **7,500,000 VND** | **1.50%** |

### 5.3. Kết Luận Chi Phí

- **VietQR Pro Fix (1,600 VND/GD)** là rẻ nhất — từ 0.35% ở volume cao
- **MoMo/ZaloPay** đắt nhất (1.5%) nhưng cần thiết để cover người dùng ví điện tử
- **Chi phí cố định** của VietQR (132k-240k/tháng) chỉ có ý nghĩa khi volume > 100 GD/tháng
- **Khuyến nghị**: Dùng VietQR làm primary (chiếm ~70% volume), MoMo/ZaloPay làm secondary (~30%)

### 5.4. Chi Phí Phát Triển

| Hạng mục | Thời gian | Ước tính chi phí (nếu thuê) |
|---|---|---|
| Payment-service skeleton + VietQR | 2-3 tuần | 15-25 triệu VND |
| Webhook handler + Ledger + Idempotency | 1-2 tuần | 10-15 triệu VND |
| MoMo/ZaloPay integration | 1 tuần | 5-10 triệu VND |
| Admin reconciliation UI | 1 tuần | 5-8 triệu VND |
| Testing + Deployment | 1 tuần | 5-8 triệu VND |
| **Tổng** | **5-7 tuần** | **40-66 triệu VND** |

---

## 6. Kiến Trúc Tổng Thể

### 6.1. Component Mới

```
┌─────────────────────────────────────────────────────────────┐
│  NEW: payment-service (Go + Fiber)                           │
│                                                              │
│  handler/                                                    │
│    topup_handler.go       ← POST /api/v1/topups             │
│    webhook_handler.go     ← POST /api/v1/webhooks/:provider │
│    balance_handler.go     ← GET  /api/v1/balances           │
│                                                              │
│  usecase/                                                    │
│    topup_usecase.go       ← Tạo QR, quản lý trạng thái     │
│    reconciliation_usecase.go ← Đối soát, xử lý ngoại lệ   │
│    balance_usecase.go     ← Query balance, history           │
│                                                              │
│  repository/                                                 │
│    topup_repository.go    ← topup_requests CRUD             │
│    ledger_repository.go   ← ledger_entries, user_balances   │
│                                                              │
│  gateway/                ← Tích hợp API bên thứ 3          │
│    interface.go           ← PaymentGateway interface         │
│    vietqr_gateway.go                                      │
│    momo_gateway.go                                          │
│    zalopay_gateway.go                                       │
│    vnpay_gateway.go                                         │
│    casso_gateway.go                                         │
│                                                              │
│  entity/                                                     │
│    topup.go, ledger.go, balance.go, webhook.go              │
│                                                              │
│  queue/                                                      │
│    event_publisher.go     ← Publish topup.completed          │
└─────────────────────────────────────────────────────────────┘
```

### 6.2. Payment Gateway Interface

```go
// gateway/interface.go
type PaymentGateway interface {
    // Tạo QR code cho top-up
    CreateQR(ctx context.Context, req CreateQRRequest) (*CreateQRResponse, error)

    // Xác thực webhook signature
    ValidateWebhook(payload []byte, headers map[string]string) error

    // Parse webhook payload thành统一 format
    ParseWebhook(payload []byte) (*WebhookEvent, error)

    // Trả về tên gateway
    Name() string
}

type CreateQRRequest struct {
    OrderID string
    Amount  int64   // VND
    Content string  // unique content cho reconciliation
    ExpiresAt time.Time
}

type CreateQRResponse struct {
    QRImageURL string  // URL hoặc base64
    QRData     string  // raw QR string (VietQR NAPAS format)
    ExpiresAt  time.Time
}

type WebhookEvent struct {
    GatewayOrderID string
    Amount         int64
    Status         string  // "completed", "failed"
    ReferenceID    string  // bank reference number
    TransactedAt   time.Time
    RawPayload     []byte
}
```

### 6.3. Thay Đổi Cần Thiết Trên Codebase Hiện Có

| File | Thay đổi |
|---|---|
| `api-gateway/internal/proxy/proxy.go` | Thêm route group `/api/v1/topups/*` → payment-service |
| `docker-compose.yml` | Thêm service `payment-service` với env vars cho gateway API keys |
| `user-service/internal/usecase/review_usecase.go` | Consumer `topup.completed` event (nếu cần) |
| `notification-service/` | Thêm handler cho event `topup.completed` → push notification |

### 6.4. Environment Variables

```env
# Payment Service
PAYMENT_SERVICE_PORT=8085
DATABASE_URL=postgres://...

# VietQR
VIETQR_API_KEY=...
VIETQR_SECRET_KEY=...
VIETQR_BANK_CODE=970415
VIETQR_BANK_ACCOUNT=...
VIETQR_USER_BANK_NAME=...
VIETQR_WEBHOOK_SECRET=...
VIETQR_BASE_URL=https://api.vietqr.org

# MoMo
MOMO_PARTNER_CODE=...
MOMO_ACCESS_KEY=...
MOMO_SECRET_KEY=...
MOMO_API_URL=https://payment.momo.vn/v2/gateway/api
MOMO_REDIRECT_URL=https://yourapp.com/payment/return
MOMO_IPN_URL=https://yourapp.com/api/webhooks/momo

# ZaloPay
ZALOPAY_APP_ID=...
ZALOPAY_KEY1=...
ZALOPAY_KEY2=...
ZALOPAY_API_URL=https://openapi.zalopay.vn/v2
ZALOPAY_CALLBACK_URL=https://yourapp.com/api/webhooks/zalopay

# VNPay
VNPAY_TMN_CODE=...
VNPAY_HASH_SECRET=...
VNPAY_API_URL=https://vnpayment.vn/paymentv2
VNPAY_RETURN_URL=https://yourapp.com/payment/return
VNPAY_IPN_URL=https://yourapp.com/api/webhooks/vnpay

# Casso (backup webhook detection)
CASSO_API_KEY=...
CASSO_WEBHOOK_SECRET=...
CASSO_API_URL=https://oauth.casso.vn/v2
```

---

## 7. Lộ Trình Triển Khai

### Giai đoạn 1: Foundation (Tuần 1-3)

| Task | Chi tiết | Deliverable |
|---|---|---|
| Tạo payment-service skeleton | Go + Fiber, kết nối DB, health check | `services/payment-service/` |
| DB migration | Top-up requests, ledger, balances, webhook events | `migrations/` |
| VietQR gateway integration | CreateQR + webhook parse | `gateway/vietqr_gateway.go` |
| Top-up handler | POST /api/v1/topups | `handler/topup_handler.go` |
| Top-up usecase | Tạo QR, lưu request,manage status | `usecase/topup_usecase.go` |
| API gateway routing | Thêm route → payment-service | `proxy.go` update |
| Docker compose | Thêm payment-service | `docker-compose.yml` update |

### Giai đoạn 2: Webhook + Ledger (Tuần 4-5)

| Task | Chi tiết | Deliverable |
|---|---|---|
| Webhook handler | POST /api/v1/webhooks/:provider | `handler/webhook_handler.go` |
| Signature verification | HMAC-SHA256/512 cho từng gateway | `gateway/validate.go` |
| Idempotency layer | webhook_events table, check trước khi process | `repository/webhook_repository.go` |
| Ledger logic | Double-entry, balance update trong DB transaction | `usecase/ledger_usecase.go` |
| Event publishing | RabbitMQ publish `topup.completed` | `queue/event_publisher.go` |
| Reconciliation usecase | Xử lý nội dung sai, amount sai, hết hạn | `usecase/reconciliation_usecase.go` |

### Giai đoạn 3: Multi-Gateway (Tuần 6)

| Task | Chi tiết | Deliverable |
|---|---|---|
| MoMo integration | CreatePayment + IPN callback | `gateway/momo_gateway.go` |
| ZaloPay integration | CreateOrder + callback | `gateway/zalopay_gateway.go` |
| Casso backup | Webhook detection cho bank transfer | `gateway/casso_gateway.go` |
| Gateway selector | Chọn gateway theo user preference + fallback logic | `usecase/gateway_selector.go` |

### Giai đoạn 4: Admin + Production Ready (Tuần 7)

| Task | Chi tiết | Deliverable |
|---|---|---|
| Admin reconciliation UI | Xem danh sách manual_review, approve/reject | `admin/` routes |
| Rate limiting | Redis rate limit: 5 GD/phút/user | Middleware |
| Monitoring | Prometheus metrics cho topup latency, success rate | `metrics/` |
| Testing | Unit test usecase, integration test webhook handler | `*_test.go` |
| Documentation | API docs, operational runbook | `docs/` |

### Bảng Tổng Hợp Lộ Trình

```
Tuần 1-3:  ████████████████████  Foundation + VietQR
Tuần 4-5:  ██████████████        Webhook + Ledger
Tuần 6:    ████████              Multi-Gateway
Tuần 7:    ████████              Admin + Production
           ─────────────────────────────────────────
           1   2   3   4   5   6   7
```

---

## 8. Rủi Ro & Khuyến Nghị

| # | Rủi ro | Mức độ | Xác suất | Khuyến nghị |
|---|---|---|---|---|
| 1 | **Webhook giả mạo** | Rất cao | Trung bình | Verify signature + IP whitelist + idempotency key |
| 2 | **Double-credit (webhook retry)** | Rất cao | Cao | DB transaction + idempotency trên webhook_events |
| 3 | **User chuyển sai nội dung** | Cao | Cao | Fallback: admin reconciliation UI (M32) |
| 4 | **User chuyển sai số tiền** | Cao | Trung bình | Flag thủ công, KHÔNG tự động credit |
| 5 | **Gateway outage** | Trung bình | Thấp | Multi-gateway fallback (VietQR → MoMo) |
| 6 | **Rate limit attack** | Trung bình | Thấp | Redis rate limit: 5 GD/phút/user |
| 7 | **QR hết hạn nhưng user vẫn trả** | Trung bình | Trung bình | Flag thủ công cho admin xử lý |
| 8 | **Phí gateway tăng** | Thấp | Thấp | Abstract gateway interface, dễ switch |
| 9 | **Nghị định 13/2023 về PII** | Trung bình | — | Không lưu CCCD trong payment-service, chỉ lưu user_id |
| 10 | **DB migration failure** | Trung bình | Thấp | Test migration trên staging trước khi production |

---

## 9. Tài Liệu Tham Khảo

- [1] VietQR API Documentation — https://api.vietqr.vn
- [2] Casso Developer — https://developer.casso.vn
- [3] MoMo Developer Portal — https://developers.momo.vn
- [4] VNPay Documentation — https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html
- [5] ZaloPay Developer — https://developer.zalopay.vn
- [6].docs/research/Giải pháp tích hợp nạp tiền qua mã QR — Tài liệu nghiên cứu gốc
- [7] docs/research/Kien_truc_He_thong_Feature_Module.md — Kiến trúc 35 module
- [8] docs/research/FDASmart_Bao_cao_tong_hop.md — Báo cáo tổng hợp thị trường

---

## 10. Kết Luận

1. **Toàn bộ module thanh toán (M19-M25) chưa có code** — đây là blank slate, cần xây từ đầu
2. **VietQR Pro Fix (1,600 VND/GD)** là phương án rẻ nhất cho thị trường VN
3. **Multi-gateway** (VietQR primary + MoMo backup) cần thiết để cover đa dạng user
4. **Tổng thời gian triển khai: 5-7 tuần** cho MVP thanh toán fiat hoàn chỉnh
5. **Chi phí phát triển: 40-66 triệu VND** (nếu thuê) hoặc 0 VND (nếu team tự làm)
6. **Chi phí vận hành: ~1.7-7.5 triệu VND/tháng** tùy volume và gateway mix
