# ĐẶC TẢ THỰC THI ĐÃ THẨM ĐỊNH — M19/M20/M21 DUAL-RAIL CHECKOUT

> Trạng thái: **Sẵn sàng làm căn cứ cho lượt AI triển khai tiếp theo**  
> **Cập nhật 16/10/2026 ([ADR-011](../decisions/011-payment-vietqr-primary-crypto-demo.md)):** M21 (ví Fuji) chỉ còn là demo. Tiền thật chỉ đi qua VietQR (M20).  
> Ngày thẩm định: **16/09/2026**  
> Phạm vi: M19 Order tối giản + M20 Pay-Fiat bằng QR + M21 thanh toán bằng ví tự quản trên Avalanche Fuji  
> Không phải tư vấn pháp lý; mọi luồng tiền thật phải được pháp chế và đối tác thanh toán phê duyệt trước khi production.

## 1. Nguồn đã hợp nhất

Tài liệu này hợp nhất và thẩm định lại hai tài liệu chính:

- `docs/research/Kien_truc_He_thong_Feature_Module.md`
- `docs/research/Luu_tru_ky_thuat_va_danh_gia_chi_phi_QR_Topup.md`

Đồng thời đối chiếu với:

- `docs/research/scope-decision.md`
- quyết định sản phẩm bổ sung ngày 16/09/2026: giữ thanh toán ví cho người quen Web3 và QR cho người không quen ví
- code hiện có trong `services/`, `contracts/`, `apps/web/`, `docker-compose.yml` và `infrastructure/`
- tài liệu kỹ thuật chính thức của VietQR, MoMo, ZaloPay và VNPAY tại thời điểm thẩm định
- quy định thanh toán không dùng tiền mặt hiện hành được dẫn ở mục 15

Nếu tài liệu cũ mâu thuẫn với tài liệu này, **tài liệu này là nguồn thực thi cho M19/M20/M21**. Quyết định kiến trúc dài hạn vẫn phải được ghi thành ADR trong `docs/decisions/` trước khi production.

Quyết định bổ sung trên chỉ mở lại rail ví **self-custody trên Fuji**; không mở lại persistent balance, custodial wallet, mixed payment hoặc mainnet production đã bị loại trong `scope-decision.md`.

---

## 2. Kết luận điều hành

### 2.1. Quyết định phạm vi

**GO** cho MVP/thesis theo mô hình hai đường thanh toán:

- Một asset cho một order.
- Checkout cho chọn đúng một trong hai rail: `FIAT_QR` hoặc `ONCHAIN_WALLET`; một order không được trộn hai rail.
- Người dùng phổ thông có thể đăng nhập bằng email và thanh toán QR mà **không cần cài hoặc kết nối ví**.
- Người quen Web3 có thể kết nối MetaMask hoặc ví EVM tương thích và tự ký giao dịch; nền tảng không giữ private key của user.
- Kết nối ví là năng lực độc lập với cách thanh toán: user đã link ví vẫn có thể chọn QR, user trả QR có thể link ví sau.
- Giá VND và giá token/atomic amount đều do server snapshot từ catalog/quote; client không được gửi hoặc sửa số tiền.
- Một QR động hoặc một on-chain payment intent gắn với đúng một order và có thời hạn.
- VietQR sandbox/dev là provider thật đầu tiên.
- Có `fake` provider dùng cho unit/integration test và local demo.
- Trạng thái thanh toán chỉ được xác nhận từ webhook/IPN đã kiểm tra chữ ký hoặc từ API query của provider; redirect phía client không phải nguồn sự thật.
- Với rail ví, tx hash phía client chỉ là gợi ý; chỉ transaction/receipt đúng chain, sender, destination, amount, order reference và số confirmation yêu cầu mới được xác nhận.
- Khi thanh toán thành công, phát event `payment.completed` bằng transactional outbox.
- Rail ví chạy **Avalanche Fuji/test asset trước**. Mainnet hoặc crypto có giá trị thật là cổng phê duyệt pháp lý/merchant riêng, không phải mặc định của MVP.

Đăng nhập và thanh toán là hai trục độc lập:

| Trạng thái user | Lựa chọn checkout |
|---|---|
| Đăng nhập email, không có ví | QR; không hiện bước connect bắt buộc |
| Đăng nhập email, muốn trả bằng ví | Link ví và re-auth bằng SIWE để access token có wallet claim, rồi chọn rail ví |
| Đăng nhập bằng ví/SIWE | Được chọn ví **hoặc** QR |
| Đã link ví nhưng ví đang disconnect | Vẫn trả QR được; chỉ yêu cầu reconnect nếu chọn rail ví |

**NO-GO** trong lượt triển khai này:

- Nạp tiền vào số dư VND tồn tại lâu dài của user.
- Bảng `user_balances`, khả năng chuyển số dư, đổi tiền hoặc rút tiền tự do.
- Ví lưu ký, tự sinh ví cho user, lưu private key/seed phrase hoặc backend ký thay giao dịch thanh toán của user.
- Tự quy đổi VND/USD/USDT, `PLATFORM_COIN`, mixed payment hoặc tự fallback từ rail này sang rail khác.
- Thanh toán crypto giá trị thật/mainnet trước khi có phê duyệt pháp lý, token/treasury và mô hình merchant-of-record rõ ràng.
- Smart contract giữ VND thật; hợp đồng Solidity không thể trực tiếp giữ tiền pháp định.
- MoMo, ZaloPay, VNPAY và Casso trong cùng lượt đầu.
- Payout seller, hoàn tiền production, hóa đơn/VAT, KYC, admin reconciliation UI đầy đủ.
- Tuyên bố production-ready khi chưa có merchant agreement, sandbox credentials, runbook đối soát và rà soát pháp lý.

### 2.2. Đánh giá khả thi

| Hạng mục | Khả thi | Nhận định |
|---|:---:|---|
| Demo local với fake provider | **Rất cao** | Không phụ thuộc tài khoản merchant; kiểm thử được toàn bộ state machine và idempotency |
| VietQR sandbox order-bound | **Cao** | API và callback có tài liệu; phụ thuộc credentials/onboarding của provider |
| VietQR production order-bound | **Trung bình–cao** | Kỹ thuật khả thi; cần hợp đồng merchant, vận hành đối soát, bảo mật secret và quy trình xử lý lệch |
| MetaMask/ví EVM injected + SIWE | **Cao** | Backend đã có SIWE/multi-wallet; frontend đã cài wagmi v2 + viem nhưng UI hiện còn mô phỏng |
| Thanh toán ví trên Avalanche Fuji | **Trung bình–cao** | Kỹ thuật khả thi nhưng chưa có payment contract/listener; phải xác minh receipt/event server-side và xử lý reorg |
| WalletConnect/mobile wallet | **Trung bình** | UI có concept nhưng chưa có connector thật; có thể cần package/project ID mới nên phải xin chấp thuận trước khi thêm dependency |
| Thanh toán crypto production/mainnet | **Chưa GO** | Không chỉ là bài toán code; cần legal review, treasury/token, accounting, refund và vận hành chain |
| Multi-gateway trong một sprint | **Trung bình–thấp** | Mỗi provider có chữ ký, response, giới hạn và recovery flow khác nhau; không phải chỉ đổi URL |
| Ví VND nội bộ có nạp/rút | **Thấp trước khi có pháp lý** | Có dấu hiệu gần với tiền điện tử/ví điện tử; không được coi là extension kỹ thuật đơn thuần |
| Escrow VND thật trong smart contract | **Không khả thi trực tiếp** | Chỉ có thể mô phỏng testnet hoặc neo hash; tiền VND thực nằm ở ngân hàng/payment provider |
| Toàn bộ 35 module trong tài liệu kiến trúc | **Không khả thi trong một milestone** | Đây là kiến trúc đích; phải chia vòng. Lượt tiếp theo chỉ làm nền Order chung và hai adapter xác nhận tối thiểu |

### 2.3. Ước lượng thực tế

Sau khi có sandbox credentials và quyết định catalog price:

- Backend vertical slice fake provider: khoảng **4–6 ngày kỹ sư**.
- VietQR dev/sandbox + webhook/query recovery: khoảng **4–7 ngày kỹ sư**.
- Catalog prerequisite, gateway route, Compose, migrations và integration tests: khoảng **4–7 ngày kỹ sư**.
- UI QR tối thiểu + polling trạng thái: khoảng **2–4 ngày kỹ sư**.
- Wallet checkout Fuji (intent, contract/event verification, UI, tests): khoảng **7–12 ngày kỹ sư** sau nền Order chung.
- Hardening/observability/runbook: khoảng **4–6 ngày kỹ sư**.

Mốc **4–7 tuần** là hợp lý cho sandbox MVP có cả QR và ví Fuji nếu một người đã quen Go/PostgreSQL/RabbitMQ/Solidity. Production thường cần **8–12+ tuần** vì merchant onboarding, audit contract, đối soát, vận hành chain và pháp lý không chạy song song hoàn hảo. Ước tính cũ “5–7 tuần” chỉ hợp lý khi không tính multi-gateway và production readiness.

---

## 3. Hiện trạng codebase đã xác minh

### 3.1. Những gì thực sự đã có

- `services/user-service` có auth, RBAC, wallet identity và consumer `escrow.completed` để mở quyền review.
- Wallet backend đã có SIWE, multi-wallet, chain allowlist Fuji/Mainnet và ràng buộc một address không thuộc hai account.
- `services/asset-service` có upload, hash, IPFS adapter, detection state và đăng ký asset on-chain.
- `services/blockchain-service` chỉ xử lý đăng ký `AssetRegistry` sau detection.
- `contracts/contracts/AssetRegistry.sol` quản lý ownership/status của asset; **không có payment, escrow, stake, slash hoặc NFT entitlement**.
- `packages/go-auth` đã có cơ chế API Gateway ký `X-User-*` bằng HMAC và downstream verify bằng `goauth.InternalAuth`.
- `user-service` đã có mẫu transactional outbox có thể tham khảo.
- `apps/web/app/components/landing_page/ProductPage.tsx` chỉ đang mô phỏng payment bằng `setTimeout`, giá hard-code USD/AVAX và tx hash giả.
- `apps/web` đã cài `wagmi` v2 và `viem`, nhưng chưa có provider/config/connector thật; các màn hình MetaMask/WalletConnect hiện chủ yếu đổi state/localStorage bằng `setTimeout`.

### 3.2. Những gì chưa có

- Không có `payment-service`, `order-service`, `escrow-service` hoặc migration liên quan payment.
- API Gateway hiện chỉ proxy phần lớn `/api/v1/*` sang `user-service`; chưa route asset/payment đúng service.
- Asset schema chưa có `price_vnd` và trạng thái listing thương mại.
- Asset service chưa publish `asset.listed` dù user-service đã có consumer chờ event này.
- Không có payment webhook, reconciliation worker, accounting journal, entitlement hoặc payout.
- Không có payment smart contract, chain payment listener hoặc logic verify receipt gắn với order.
- Docker Compose, Kubernetes, Helm, Prometheus và Makefile chưa biết `payment-service`.

### 3.3. Ràng buộc repo phải giữ

- Go 1.22 + Fiber v2; PostgreSQL; Redis; RabbitMQ.
- Layer: `handler/ -> usecase/ -> repository/ -> entity/`, queue là adapter riêng.
- Không gọi trực tiếp service-to-service; dùng API Gateway cho ingress và RabbitMQ cho đồng bộ projection/event.
- Mọi multi-step write liên quan tiền phải nằm trong transaction.
- Error phải được wrap kèm context.
- Không log secret, token, full webhook payload hoặc thông tin ngân hàng nhạy cảm.
- Không thêm dependency mới nếu chưa được người dùng chấp thuận; ưu tiên package đã tồn tại trong repo và standard library.
- Frontend Web3 phải dùng wagmi v2 + viem, không gọi ethers.js trực tiếp. MetaMask/ví injected là scope đầu; WalletConnect chỉ thêm khi dependency/project ID được duyệt.
- Backend không bao giờ nhận private key của user. Mọi chain call phải retry tối đa 3 lần với exponential backoff và chỉ cập nhật DB sau khi receipt/event được xác minh.
- API user-facing dùng response envelope chuẩn. Webhook response là ngoại lệ vì phải tuân theo protocol của provider.

---

## 4. Các điểm sai hoặc thiếu trong tài liệu cũ

| Nội dung cũ | Kết quả thẩm định | Điều chỉnh bắt buộc |
|---|---|---|
| `AssetRegistry.sol` đã có escrow/stake/slash | **Sai** | Contract chỉ có asset registry, transfer và dispute status |
| M19–M25 chưa được triển khai | **Đúng về cơ bản** | Chỉ có RBAC schema và consumer downstream, không có producer/payment engine |
| `payment-service` dùng port `8085` | **Xung đột** | `notification-service` đang dùng 8085; dùng **8086** cho payment-service |
| Schema FK tới `users(id)` | **Sai tên và coupling** | User table thật là `accounts`; giống asset-service, không tạo cross-service FK, chỉ lưu UUID đã xác thực |
| `ledger_entries` có signed amount là double-entry | **Sai** | Đó là transaction history một phía. Double-entry cần journal + tối thiểu hai postings cân bằng |
| Top-up tạo `user_balances` | **Mâu thuẫn scope-decision** | Bỏ persistent balance; thanh toán gắn trực tiếp một order |
| `TOPUP {uuid[:8]}` | **Yếu** | 8 hex chỉ ~32 bit và dễ chạm giới hạn provider; sinh merchant reference ngẫu nhiên/sequence, unique trong DB, tối đa 13 ký tự cho VietQR |
| Mọi webhook duplicate chỉ cần thấy event tồn tại rồi bỏ qua | **Thiếu** | Nếu bản ghi tồn tại nhưng `processed_at IS NULL`, phải retry xử lý; chỉ skip khi đã xử lý thành công |
| Publish RabbitMQ sau commit | **Có thể mất event** | Ghi outbox trong cùng DB transaction rồi worker publish/retry |
| Gateway fallback tự động VietQR -> MoMo | **Không an toàn mặc định** | Không tự tạo giao dịch thứ hai khi provider đầu đã có khả năng nhận tiền; user phải chọn/retry rõ ràng |
| Mọi webhook trả generic HTTP 200 | **Sai protocol** | Mỗi provider yêu cầu body/RspCode riêng; adapter phải tạo acknowledgement đúng chuẩn |
| Full raw webhook JSONB lưu vô hạn | **Rủi ro PII** | Lưu hash + payload đã redact; raw body chỉ mã hóa/retention ngắn nếu thật sự cần tranh chấp |
| IP whitelist là bảo vệ chung | **Không đủ** | Chữ ký/checksum là bắt buộc; allowlist chỉ là lớp bổ sung nếu provider công bố dải IP ổn định |
| MoMo tối đa 50 triệu cho mọi luồng | **Không thể khẳng định chung** | Hạn mức phụ thuộc payment method/merchant; tài liệu one-time card hiện nêu tối đa 10 triệu VND |
| VNPAY `vnp_Command=genqr` là luồng chuẩn | **Chưa được nguồn chính thức hiện tại xác nhận** | Bắt đầu từ documented `vnp_Command=pay`; chỉ dùng QR-specific command khi merchant spec cấp riêng xác nhận |
| Callback là đủ | **Thiếu recovery** | ZaloPay chính thức cảnh báo callback có thể miss; mọi provider adapter cần `QueryPayment` hoặc reconciliation job khi có hỗ trợ |
| Giá gateway và tên gói là hằng số | **Không đúng** | Giá là dữ liệu thương mại thay đổi theo thời gian/hợp đồng; không hard-code trong code hoặc acceptance test |
| UI đã liệt kê MetaMask/WalletConnect nghĩa là đã tích hợp ví | **Sai** | UI hiện mô phỏng bằng state/localStorage; phải kết nối connector thật, SIWE thật và xử lý reject/sai chain |
| Có tx hash từ browser là đã thanh toán | **Sai và nguy hiểm** | Tx hash là input không tin cậy; backend phải xác minh transaction/receipt, chain, sender, destination, amount, order reference và confirmations |

---

## 5. Kiến trúc đích tối thiểu

### 5.1. Biên service

Chỉ thêm **một** service mới trong vertical slice và mở rộng service blockchain hiện có:

```text
services/payment-service/       # Order + điều phối trạng thái hai rail
services/blockchain-service/    # thêm verifier/listener payment Fuji; không giữ key user
```

Không tách `order-service`, `ledger-service` hay `reconciliation-service` ở giai đoạn này. Tách khi có tải/ownership độc lập thật sự, không tách để “đẹp kiến trúc”.

### 5.2. Dòng dữ liệu

```text
Seller sets authoritative VND price + Fuji AVAX amount
    -> asset-service validates REGISTERED + ownership
    -> DB transaction: listing + outbox(asset.listed)
    -> RabbitMQ fdasmart.events
    -> payment-service upserts local offer projection

Buyer POST /api/v1/orders
    -> api-gateway verifies JWT, signs identity headers
    -> payment-service verifies InternalAuth
    -> reads local offer projection; snapshots seller/version/price
    -> creates order + exactly one payment attempt

FIAT_QR
    -> VietQR/fake provider creates order-bound QR
    -> client displays QR and polls GET /orders/:id

Provider webhook/IPN
    -> public gateway route, no JWT
    -> payment-service verifies provider signature/checksum first
    -> stores idempotency record
    -> locks order/attempt row
    -> validates reference, amount, status and expiry
    -> DB transaction: PAID + webhook processed + outbox(payment.completed)
    -> outbox worker publishes RabbitMQ fdasmart.events

ONCHAIN_WALLET
    -> payment-service returns Fuji chain/treasury/amount/order reference
    -> browser connects an injected EVM wallet through wagmi/viem
    -> user signs and submits from their own wallet
    -> client POSTs tx hash as an untrusted hint; order remains PENDING_PAYMENT
    -> blockchain-service verifies receipt/event after required confirmations
    -> blockchain-service publishes payment.chain_confirmed to fdasmart.events
    -> payment-service validates intent snapshot and atomically writes PAID + outbox(payment.completed)
```

QR users never pass through wallet connect. Wallet users never send seed phrase/private key to any backend. Nếu user trả QR nhưng muốn nhận ownership on-chain, entitlement ban đầu gắn với account; họ có thể link ví sau để claim/transfer trong một flow riêng.

`payer_wallet` phải lấy từ `X-User-Wallet` trong identity header đã được Gateway ký HMAC, không lấy từ body. Rail ví yêu cầu access token vừa được cấp/re-auth bằng SIWE; rail QR chỉ cần account auth bình thường. Đây là cách tối thiểu để tái sử dụng auth hiện có mà không tạo wallet projection mới trong payment-service.

### 5.3. Không dùng synchronous service-to-service

`payment-service` không được query trực tiếp `asset-service`, `blockchain-service` hoặc đọc bảng service khác. Nó dùng projection/event từ `fdasmart.events`. Điều này tuân thủ nguyên tắc repo và làm amount snapshot có thể audit.

---

## 6. State machine

### 6.1. Order

```text
CREATED
  -> PENDING_PAYMENT
  -> PAYMENT_INIT_FAILED

PENDING_PAYMENT
  -> PAID
  -> EXPIRED
  -> PAYMENT_FAILED
  -> MANUAL_REVIEW

EXPIRED
  -> MANUAL_REVIEW    # tiền đến muộn, không auto-credit/auto-entitle
```

Không cho phép chuyển ngược từ `PAID`. Refund là aggregate/flow riêng ở giai đoạn sau.

Rail ví có trạng thái chi tiết ở `payment_attempts`: `SUBMITTED -> CONFIRMING -> PAID`. Order vẫn ở `PENDING_PAYMENT` cho tới khi backend xác minh đủ confirmations; user hủy ký, sai chain hoặc tx revert không được làm order thành `PAID`.

### 6.2. Webhook

```text
RECEIVED -> VERIFIED -> PROCESSED
                 \-> REJECTED
                 \-> NEEDS_RETRY
                 \-> MANUAL_REVIEW
```

State transition phải dùng row lock hoặc conditional update để hai callback đồng thời không tạo hai lần hoàn tất.

### 6.3. Chain confirmation

```text
REPORTED -> RECEIPT_FOUND -> CONFIRMING -> VERIFIED -> PROCESSED
      \-> REVERTED
      \-> REJECTED          # sai chain/contract/token/amount/reference/sender
      \-> NEEDS_RETRY       # RPC/network tạm thời
      \-> MANUAL_REVIEW     # reorg hoặc tiền đến sau expiry
```

Chain listener phải idempotent theo `(chain_id, tx_hash)`. Không hoàn tất order chỉ vì `eth_getTransactionReceipt` trả status thành công nếu transaction fields không khớp payment intent.

---

## 7. Data model đề xuất

Không copy schema `topup_requests/user_balances/ledger_entries` từ tài liệu cũ.

### 7.1. Asset commerce prerequisite

Migration mới của asset-service:

```sql
ALTER TABLE assets
    ADD COLUMN price_vnd BIGINT,
    ADD COLUMN price_avax_wei NUMERIC(78,0),
    ADD COLUMN sale_status VARCHAR(16) NOT NULL DEFAULT 'DRAFT'
        CHECK (sale_status IN ('DRAFT','LISTED','PAUSED')),
    ADD CONSTRAINT assets_price_vnd_positive
        CHECK (price_vnd IS NULL OR price_vnd > 0),
    ADD CONSTRAINT assets_price_avax_wei_positive
        CHECK (price_avax_wei IS NULL OR price_avax_wei > 0);

CREATE INDEX idx_assets_sale_status
    ON assets(sale_status)
    WHERE deleted_at IS NULL;

CREATE TABLE asset_outbox_events (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    topic          VARCHAR(80) NOT NULL,
    aggregate_id   UUID NOT NULL,
    payload        JSONB NOT NULL,
    attempts       INTEGER NOT NULL DEFAULT 0,
    published_at   TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_asset_outbox_pending
    ON asset_outbox_events(created_at)
    WHERE published_at IS NULL;
```

Chỉ asset `status='REGISTERED'` mới được chuyển `sale_status='LISTED'`. Để hiện cả hai lựa chọn checkout, listing phải có cả `price_vnd` và `price_avax_wei`; hai giá là dữ liệu catalog độc lập, không để frontend tự quy đổi tỷ giá. Phase Fuji chỉ hỗ trợ native AVAX và chain `43113` để giữ scope nhỏ.

### 7.2. Payment-service

Schema logic tối thiểu; AI triển khai phải tạo migration up/down bằng `golang-migrate`.

```sql
CREATE TABLE payment_offers (
    asset_id       UUID PRIMARY KEY,
    seller_id      UUID NOT NULL,
    asset_version  INTEGER NOT NULL,
    price_vnd      BIGINT NOT NULL CHECK (price_vnd > 0),
    price_avax_wei NUMERIC(78,0) NOT NULL CHECK (price_avax_wei > 0),
    listed         BOOLEAN NOT NULL,
    occurred_at    TIMESTAMPTZ NOT NULL,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE orders (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_id          UUID NOT NULL,
    seller_id         UUID NOT NULL,
    asset_id          UUID NOT NULL,
    asset_version     INTEGER NOT NULL,
    payment_rail      VARCHAR(20) NOT NULL
        CHECK (payment_rail IN ('FIAT_QR','ONCHAIN_WALLET')),
    payment_method    VARCHAR(32) NOT NULL,
    amount_vnd        BIGINT CHECK (amount_vnd > 0),
    amount_wei        NUMERIC(78,0) CHECK (amount_wei > 0),
    payer_wallet      VARCHAR(42),
    chain_id          BIGINT,
    destination       VARCHAR(42),
    idempotency_key   VARCHAR(64) NOT NULL,
    status            VARCHAR(24) NOT NULL
        CHECK (status IN ('CREATED','PENDING_PAYMENT','PAYMENT_INIT_FAILED',
                          'PAID','EXPIRED','PAYMENT_FAILED','MANUAL_REVIEW')),
    expires_at        TIMESTAMPTZ,
    paid_at           TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (buyer_id, idempotency_key),
    CHECK (buyer_id <> seller_id),
    CHECK (
      (payment_rail = 'FIAT_QR' AND payment_method = 'vietqr'
       AND amount_vnd IS NOT NULL AND amount_wei IS NULL
       AND payer_wallet IS NULL AND chain_id IS NULL AND destination IS NULL)
      OR
      (payment_rail = 'ONCHAIN_WALLET' AND payment_method = 'avalanche_fuji_native'
       AND amount_vnd IS NULL AND amount_wei IS NOT NULL
       AND payer_wallet IS NOT NULL AND chain_id = 43113 AND destination IS NOT NULL)
    )
);

CREATE INDEX idx_orders_buyer_created ON orders(buyer_id, created_at DESC);
CREATE INDEX idx_orders_status_expiry ON orders(status, expires_at);

CREATE TABLE payment_attempts (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                 UUID NOT NULL REFERENCES orders(id),
    payment_rail             VARCHAR(20) NOT NULL,
    payment_method           VARCHAR(32) NOT NULL,
    merchant_reference       VARCHAR(32) NOT NULL,
    provider_order_id        VARCHAR(128),
    provider_transaction_id  VARCHAR(128),
    qr_data                  TEXT,
    qr_url                   TEXT,
    chain_id                 BIGINT,
    tx_hash                  VARCHAR(66),
    tx_block_number          BIGINT,
    tx_confirmations         INTEGER,
    status                   VARCHAR(24) NOT NULL
        CHECK (status IN ('CREATED','PENDING','SUBMITTED','CONFIRMING','PAID',
                          'FAILED','REVERTED','EXPIRED','MANUAL_REVIEW')),
    expires_at               TIMESTAMPTZ,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (payment_method, merchant_reference),
    UNIQUE (payment_method, provider_order_id),
    UNIQUE (payment_method, provider_transaction_id),
    UNIQUE (chain_id, tx_hash)
);

CREATE TABLE payment_webhook_events (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider           VARCHAR(20) NOT NULL,
    event_key          VARCHAR(160) NOT NULL,
    payload_sha256     CHAR(64) NOT NULL,
    sanitized_payload  JSONB,
    verified_at        TIMESTAMPTZ,
    processed_at       TIMESTAMPTZ,
    order_id           UUID REFERENCES orders(id),
    last_error         TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, event_key)
);

CREATE TABLE chain_payment_events (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chain_id           BIGINT NOT NULL,
    tx_hash            VARCHAR(66) NOT NULL,
    payload_sha256     CHAR(64) NOT NULL,
    verified_at        TIMESTAMPTZ,
    processed_at       TIMESTAMPTZ,
    order_id           UUID REFERENCES orders(id),
    last_error         TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (chain_id, tx_hash)
);

CREATE TABLE payment_outbox_events (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    topic          VARCHAR(80) NOT NULL,
    aggregate_id   UUID NOT NULL,
    payload        JSONB NOT NULL,
    attempts       INTEGER NOT NULL DEFAULT 0,
    published_at   TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payment_outbox_pending
    ON payment_outbox_events(created_at)
    WHERE published_at IS NULL;
```

Ghi chú triển khai:

- `merchant_reference` của VietQR phải tối đa 13 ký tự, Latin/alphanumeric và unique.
- `merchant_reference` của rail ví là order reference ổn định được mã hóa vào transaction input; không chứa PII.
- `destination` là public treasury address cấu hình cho Fuji, không phải private key registrar đang dùng để đăng ký asset.
- Unique nullable columns trong PostgreSQL cho phép nhiều `NULL`; đây là hành vi mong muốn trước khi provider trả ID.
- Không có FK từ `buyer_id/seller_id` sang `accounts`; service ownership được giữ như pattern hiện có của asset-service.
- Không lưu `balance_after`; vertical slice này không có stored balance. Số AVAX hiển thị từ `amount_wei`, không dùng floating point.
- Nếu sau này cần accounting thật, thêm `journals` và `postings` với invariant tổng debit = tổng credit, không đổi tên history một phía thành double-entry.

---

## 8. API contract tối thiểu

### 8.1. Tạo order + chọn đúng một payment method

QR:

```http
POST /api/v1/orders
Authorization: Bearer <access-token>
Idempotency-Key: <1..64 chars>
Content-Type: application/json

{
  "asset_id": "uuid",
  "payment_method": "vietqr"
}
```

Client **không gửi** `amount`, `seller_id`, `currency` hoặc `status`.

`Idempotency-Key` bind với fingerprint `(buyer_id, asset_id, payment_method)`. Gửi lại cùng key và cùng fingerprint trả order cũ; cùng key nhưng đổi rail/method trả `409`. Không đổi rail trên order đã tạo—user phải tạo order mới với key mới.

Success `201 Created`:

```json
{
  "success": true,
  "data": {
    "order_id": "uuid",
    "status": "PENDING_PAYMENT",
    "payment_rail": "FIAT_QR",
    "asset_id": "uuid",
    "amount_vnd": 500000,
    "currency": "VND",
    "payment": {
      "provider": "vietqr",
      "qr_data": "000201...",
      "qr_url": "https://...",
      "expires_at": "2026-09-16T12:15:00Z"
    }
  },
  "error": null,
  "meta": {
    "timestamp": "2026-09-16T12:00:00Z",
    "request_id": "uuid"
  }
}
```

Ví Fuji dùng cùng endpoint nhưng request là:

```json
{
  "asset_id": "uuid",
  "payment_method": "avalanche_fuji_native"
}
```

Rail này chỉ được tạo khi request đã xác thực có wallet đã link. Response không chứa QR:

```json
{
  "success": true,
  "data": {
    "order_id": "uuid",
    "status": "PENDING_PAYMENT",
    "payment_rail": "ONCHAIN_WALLET",
    "payment": {
      "method": "avalanche_fuji_native",
      "chain_id": 43113,
      "from": "0x-linked-wallet",
      "to": "0x-fuji-treasury",
      "amount_wei": "10000000000000000",
      "data": "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "expires_at": "2026-09-16T12:15:00Z"
    }
  },
  "error": null,
  "meta": {
    "timestamp": "2026-09-16T12:00:00Z",
    "request_id": "uuid"
  }
}
```

`amount_wei` là string để không mất chính xác trong JavaScript; `data` là order reference 32 byte đã hex-encode. Frontend chỉ truyền nguyên các field server cấp vào `sendTransaction`; không tự tính amount, destination hoặc calldata.

### 8.2. Xem trạng thái order

```http
GET /api/v1/orders/:id
```

Chỉ buyer của order (và admin ở phase sau) được đọc. UI poll với backoff; không poll nhanh hơn 2 giây.

### 8.3. Webhook/IPN

```http
POST /api/v1/payment-webhooks/:provider
```

- Public route, không JWT.
- Verify chữ ký/checksum trên **raw body/query chính xác** trước khi parse sang normalized event.
- Response body/status theo contract của provider, không dùng envelope chung.
- Không dựa vào redirect URL để cập nhật `PAID`.

### 8.4. Báo tx hash của rail ví

```http
POST /api/v1/orders/:id/chain-submission
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "chain_id": 43113,
  "tx_hash": "0x..."
}
```

- Chỉ buyer của order được gọi; order phải thuộc rail `ONCHAIN_WALLET` và còn pending.
- Endpoint trả `202 Accepted`, ghi tx hash + outbox `payment.chain_submitted`; **không** trả `PAID`.
- Duplicate cùng tx hash là idempotent. Một tx hash không được gắn cho hai order.
- `blockchain-service` consume event, query transaction/receipt với 3 lần retry/backoff và phát confirmation sau đủ confirmations.

### 8.5. Health

```http
GET /health
```

Chỉ phản ánh process sống. Readiness kiểm tra PostgreSQL/RabbitMQ riêng ở deployment phase.

---

## 9. Fiat provider và chain verifier

Interface fiat chỉ được tạo vì vertical slice có ít nhất hai implementation thật sự dùng: `fake` và `vietqr`. Không ép chain payment vào interface webhook của ngân hàng.

```go
type FiatProvider interface {
    CreatePayment(context.Context, CreatePaymentRequest) (CreatePaymentResult, error)
    VerifyAndParseWebhook(context.Context, []byte, http.Header, url.Values) (WebhookEvent, error)
    QueryPayment(context.Context, string) (PaymentStatus, error)
    Acknowledge(WebhookResult) ProviderResponse
}
```

Rail chain dùng seam nhỏ trong `blockchain-service`, tương tự `registrar.Chain` hiện có:

```go
type PaymentChain interface {
    TransactionByHash(context.Context, common.Hash) (*types.Transaction, bool, error)
    TransactionReceipt(context.Context, common.Hash) (*types.Receipt, error)
    BlockNumber(context.Context) (uint64, error)
}
```

Chỉ tạo interface này vì production dùng RPC thật và test dùng fake; không thêm factory/SDK mới nếu `go-ethereum` hiện có đã đủ.

Yêu cầu:

- HTTP client có timeout; không dùng `http.DefaultClient`.
- Retry tối đa 3 lần với exponential backoff chỉ cho lỗi mạng/5xx an toàn; không retry mù request tạo payment nếu provider không cam kết idempotency.
- Dùng merchant reference/request ID ổn định để provider deduplicate.
- Không log authorization header, secret, bank account đầy đủ hoặc raw callback.
- Base URL, credentials và timeout lấy từ env/Vault; không hard-code production URL vào business logic.
- `fake` provider hỗ trợ deterministic success/failure/duplicate/late callback để test.
- Chain verifier allowlist đúng chain `43113`, destination và wallet snapshot; so sánh `value` bằng số nguyên, kiểm tra input order reference, receipt status, confirmations và expiry.
- Reorg trước ngưỡng confirmation giữ trạng thái `CONFIRMING`; reorg sau khi đã phát confirmation chuyển `MANUAL_REVIEW`, không tự phát completion lần hai.

---

## 10. Event contract

### 10.1. Catalog events

Exchange: `fdasmart.events`

`asset.events` hiện được dùng cho pipeline kỹ thuật upload/detection/registry. Các event nghiệp vụ `asset.listed|delisted|price_changed` phải đi qua exchange platform-wide `fdasmart.events`, đúng với consumer đã tồn tại trong user-service.

```json
{
  "event_id": "uuid",
  "schema_version": 1,
  "asset_id": "uuid",
  "seller_id": "uuid",
  "asset_version": 1,
  "price_vnd": 500000,
  "price_avax_wei": "10000000000000000",
  "occurred_at": "2026-09-16T12:00:00Z"
}
```

Routing keys:

- `asset.listed`
- `asset.delisted`
- `asset.price_changed`

Consumer payment-service upsert idempotent và bỏ event cũ hơn `occurred_at`/version hiện có.

### 10.2. Chain submission và confirmation

Exchange: `fdasmart.events`

Routing key `payment.chain_submitted`:

```json
{
  "event_id": "uuid",
  "schema_version": 1,
  "order_id": "uuid",
  "payment_attempt_id": "uuid",
  "chain_id": 43113,
  "tx_hash": "0x...",
  "expected_from": "0x-linked-wallet",
  "expected_to": "0x-fuji-treasury",
  "expected_amount_wei": "10000000000000000",
  "expected_data": "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "expires_at": "2026-09-16T12:15:00Z"
}
```

Routing key `payment.chain_confirmed`:

```json
{
  "event_id": "uuid",
  "schema_version": 1,
  "order_id": "uuid",
  "payment_attempt_id": "uuid",
  "chain_id": 43113,
  "tx_hash": "0x...",
  "block_number": 123456,
  "confirmations": 3,
  "from": "0x-linked-wallet",
  "to": "0x-fuji-treasury",
  "amount_wei": "10000000000000000",
  "data": "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "confirmed_at": "2026-09-16T12:03:00Z"
}
```

`blockchain-service` không quyết định order `PAID`; nó chỉ xác minh sự kiện chain. `payment-service` mới đối chiếu confirmation với snapshot và hoàn tất state transition.

### 10.3. Payment completed

Exchange: `fdasmart.events`  
Routing key: `payment.completed`

```json
{
  "event_id": "uuid",
  "schema_version": 1,
  "order_id": "uuid",
  "payment_attempt_id": "uuid",
  "buyer_id": "uuid",
  "seller_id": "uuid",
  "asset_id": "uuid",
  "asset_version": 1,
  "payment_rail": "FIAT_QR",
  "payment_method": "vietqr",
  "amount_vnd": 500000,
  "amount_wei": null,
  "chain_id": null,
  "provider_transaction_id": "redacted-or-provider-id",
  "tx_hash": null,
  "paid_at": "2026-09-16T12:03:00Z"
}
```

Với rail ví: `payment_rail="ONCHAIN_WALLET"`, `amount_vnd/provider_transaction_id` là `null`; `amount_wei`, `chain_id` và `tx_hash` có giá trị. Consumer phải branch theo `payment_rail`, không suy luận rail từ field nullable.

Không phát `escrow.completed` từ payment-service. Escrow và entitlement là consumer/aggregate khác, chỉ triển khai sau khi state machine và mô hình pháp lý được chốt.

---

## 11. Kế hoạch file và thứ tự triển khai

### Phase A — Catalog commerce prerequisite

Files dự kiến:

- `services/asset-service/migrations/0003_asset_commerce.up.sql`
- `services/asset-service/migrations/0003_asset_commerce.down.sql`
- `services/asset-service/internal/entity/asset.go`
- `services/asset-service/internal/repository/asset_repository.go`
- `services/asset-service/internal/usecase/listing_usecase.go`
- `services/asset-service/internal/usecase/listing_usecase_test.go`
- `services/asset-service/internal/handler/asset_handler.go`
- asset domain outbox/publisher files tối thiểu để phát `asset.listed|delisted|price_changed` lên `fdasmart.events`; không đổi exchange `asset.events` đang phục vụ detection pipeline
- `services/api-gateway/internal/proxy/proxy.go` và test route tương ứng để proxy `/api/v1/assets/*` sang asset-service trước catch-all

Checkpoint A:

- Seller không thể list asset của người khác.
- Asset chưa `REGISTERED` không thể list.
- `price_vnd` và `price_avax_wei` phải là số nguyên > 0; không dùng float hoặc amount từ client.
- Listing và outbox event được commit cùng transaction.
- Payment projection test nhận được listing event idempotently.

### Phase B — Nền Order chung + fake QR/fake chain confirmation

Cấu trúc tối thiểu:

```text
services/payment-service/
├── main.go
├── go.mod
├── Dockerfile
├── migrations/
│   ├── 0001_payment.up.sql
│   └── 0001_payment.down.sql
└── internal/
    ├── config/config.go
    ├── db/postgres.go
    ├── entity/payment.go
    ├── handler/order_handler.go
    ├── handler/webhook_handler.go
    ├── handler/chain_submission_handler.go
    ├── handler/response.go
    ├── provider/provider.go
    ├── provider/fake.go
    ├── repository/payment_repository.go
    ├── usecase/order_usecase.go
    ├── usecase/webhook_usecase.go
    ├── usecase/chain_confirmation_usecase.go
    └── queue/outbox.go
```

Checkpoint B:

- `go test ./...` xanh.
- Tạo order dùng amount snapshot server-side.
- Cùng `Idempotency-Key` trả lại cùng order.
- Mỗi order chỉ có một rail; QR không yêu cầu wallet, wallet order yêu cầu wallet đã link.
- Fake webhook lặp/concurrent chỉ tạo đúng một `payment.completed` outbox event.
- Fake `payment.chain_confirmed` lặp/concurrent cũng chỉ hoàn tất order đúng một lần.
- Sai amount, sai reference, late payment không bao giờ tự chuyển `PAID`.

### Phase C1 — VietQR dev/sandbox

Files bổ sung:

- `services/payment-service/internal/provider/vietqr.go`
- `services/payment-service/internal/provider/vietqr_test.go` dùng `httptest.Server`
- config/env examples, không chứa secret thật
- reconciliation worker query các order pending/uncertain

Checkpoint C1:

- Unit test đúng giới hạn `content <= 23`, `orderId <= 13` và ký/xác thực theo merchant spec được cấp.
- Không cần network thật để chạy unit tests.
- Live sandbox test là opt-in và skip nếu không có credentials.
- Webhook/IPN không hợp lệ không ghi thay đổi tài chính.

### Phase C2 — Wallet checkout trên Avalanche Fuji

Không tạo smart contract mới cho bản Fuji tối thiểu. Frontend gửi native AVAX đến một treasury address công khai với order reference trong transaction input; backend xác minh toàn bộ transaction/receipt. Cách này chỉ dành cho testnet MVP, không tự động nâng lên mainnet.

Files tối thiểu:

- `services/blockchain-service/internal/payment/verifier.go`
- `services/blockchain-service/internal/payment/verifier_test.go`
- consumer `payment.chain_submitted` và publisher `payment.chain_confirmed` trên `fdasmart.events`
- cấu hình `FUJI_RPC_URL`, `PAYMENT_TREASURY_ADDRESS`, `PAYMENT_CONFIRMATIONS`; không có treasury private key trong service
- web config dùng `createConfig`, Avalanche Fuji và injected connector từ wagmi/viem đã cài

Checkpoint C2:

- MetaMask và một ví EVM injected khác có thể connect, SIWE/link wallet thật và gửi giao dịch Fuji.
- Scope “ví khác” đầu tiên là các extension EVM injected/EIP-6963 như Rabby hoặc Coinbase Wallet; không hiển thị connector chưa hoạt động.
- User từ chối connect/sign, sai chain hoặc tx revert có UX rõ ràng và order không thành `PAID`.
- Verifier bác tx sai `from`, `to`, `value`, input reference, chain, receipt status hoặc hết hạn.
- Tx hash giả/không tồn tại chỉ ở pending/retry; không mutate tài chính.
- Đủ confirmations mới phát `payment.chain_confirmed`; duplicate event idempotent.
- WalletConnect/mobile bridge chưa nằm trong checkpoint nếu cần dependency hoặc project ID mới; injected wallets đã đủ chứng minh “MetaMask hoặc ví EVM khác”.

### Phase D — Routing và local infrastructure

- Thêm `PaymentServiceURL` vào API Gateway config.
- Route authenticated `/api/v1/orders*` và public `/api/v1/payment-webhooks/*` sang payment-service trước catch-all user-service.
- Thêm payment-service port **8086** vào `docker-compose.yml`.
- Vì payment-service dùng `packages/go-auth`, Compose phải build từ repo root với Dockerfile riêng giống user-service/api-gateway; không dùng `build: ./services/payment-service`.
- Reuse `INTERNAL_HMAC_SECRET`, `DATABASE_URL`, `RABBITMQ_URL`, `REDIS_URL`.
- Thêm `payment` target vào Makefile và health-check script.
- Chưa cần K8s/Helm trước khi Phase A–C pass.

### Phase E — Web UI tối thiểu

- Thay `executePaymentSimulation` bằng call `POST /api/v1/orders`.
- Hiển thị hai lựa chọn rõ ràng: **Thanh toán QR** và **Thanh toán bằng ví**.
- QR là đường không cần ví: hiển thị `amount_vnd`, QR và thời hạn thật.
- Ví là đường self-custody: kết nối MetaMask hoặc ví EVM injected, SIWE/link nếu cần, kiểm tra Fuji, rồi gửi đúng `to/value/data` server cấp bằng wagmi/viem.
- Poll `GET /api/v1/orders/:id` với backoff, dừng ở terminal state.
- Xóa tx hash Avalanche giả khỏi fiat flow.
- Không dùng `setTimeout`, random address hoặc localStorage state làm bằng chứng đã kết nối/thanh toán.
- Không thêm testing dependency mới khi chưa được chấp thuận; nếu chưa có Vitest, hoàn tất backend trước và ghi rõ frontend test blocker.

---

## 12. Test matrix bắt buộc

### Usecase

- `TestCreateOrder_ListedOffer_CreatesPendingPayment`
- `TestCreateOrder_ClientCannotControlAmount`
- `TestCreateOrder_SelfPurchase_Rejected`
- `TestCreateOrder_SameIdempotencyKey_ReturnsSameOrder`
- `TestCreateOrder_UnlistedOrStaleOffer_Rejected`
- `TestCreateOrder_QRWithoutWallet_CreatesPendingPayment`
- `TestCreateOrder_WalletRailWithoutLinkedWallet_Rejected`
- `TestCreateOrder_WalletRail_SnapshotsWeiAndWallet`
- `TestWebhook_ValidPayment_CompletesExactlyOnce`
- `TestWebhook_DuplicateConcurrent_NoDoubleCompletion`
- `TestWebhook_InvalidSignature_NoMutation`
- `TestWebhook_AmountMismatch_ManualReview`
- `TestWebhook_UnknownReference_ManualReview`
- `TestWebhook_LatePayment_ManualReview`
- `TestWebhook_DBFailure_RollsBackOrderEventAndOutbox`
- `TestChainSubmission_TxHashNeverMarksPaid`
- `TestChainConfirmation_ValidPayment_CompletesExactlyOnce`
- `TestChainConfirmation_DuplicateConcurrent_NoDoubleCompletion`
- `TestChainConfirmation_WrongChainFromToValueOrReference_Rejected`
- `TestChainConfirmation_RevertedOrInsufficientConfirmations_NotPaid`
- `TestChainConfirmation_LateOrReorg_ManualReview`
- `TestOutbox_PublishFailure_RemainsPendingForRetry`

### Handler/integration

- Authenticated order route rejects missing/forged internal signature.
- Public webhook route is reachable without JWT but cannot pass invalid provider verification.
- Chain-submission route yêu cầu buyer auth; forged HMAC/wallet hoặc tx hash đã dùng bị từ chối.
- Response envelope của client API đúng chuẩn repo.
- Provider acknowledgement đúng fixture chính thức.
- Migration up/down chạy trên PostgreSQL test DB.

### Không dùng như tiêu chí thành công

- Không dùng redirect browser làm bằng chứng payment.
- Không dùng việc provider trả HTTP 200 khi create QR để coi order đã paid.
- Không dùng số dòng code, số gateway hoặc UI animation làm KPI.

---

## 13. Definition of Done cho vertical slice

Vertical slice hoàn thành khi tất cả điều kiện sau đúng:

1. Asset đã verified/registered mới được list với `price_vnd` và `price_avax_wei` server-side.
2. Buyer tạo một order order-bound với đúng một rail mà không thể sửa amount/seller/destination.
3. Fake QR và fake chain confirmation chạy end-to-end trong CI/local; QR user không cần wallet.
4. VietQR adapter có unit test bằng local HTTP server; live sandbox là opt-in.
5. Webhook/IPN verify trước khi mutate và xử lý duplicate/concurrency exactly-once ở mức business transition.
6. Order completion và outbox event cùng một DB transaction.
7. API Gateway route đúng service; payment-service verify HMAC identity.
8. Wallet checkout trên Fuji xác minh server-side và không custody tài sản/private key của user; mainnet bị tắt mặc định.
9. Không có persistent user balance, mixed payment, payout hoặc real-money escrow trong code.
10. Không có secret/PII trong git hoặc logs.
11. `go test ./...` xanh cho service bị sửa; migration up/down được kiểm tra.
12. `graphify update .` được chạy sau khi code thay đổi.

---

## 14. Stop conditions cho AI triển khai

AI phải dừng và báo rõ thay vì tự đoán nếu gặp một trong các điều kiện:

- Yêu cầu chuyển sang persistent VND balance, nạp/rút hoặc chuyển tiền giữa user.
- Yêu cầu dùng fiat thật/mainnet crypto trước merchant contract, token/treasury decision và legal review.
- Yêu cầu backend giữ private key/seed phrase user, tự tạo custodial wallet hoặc ký thay user.
- Provider spec/credentials thực tế khác contract trong fixture.
- Cần thêm dependency mới chưa có trong repo.
- Cần chọn mô hình payout/escrow thật hoặc ai là merchant of record.
- Catalog chưa có nguồn giá VND authoritative nhưng vẫn bị yêu cầu nhận amount từ client.

Thiếu sandbox credentials hoặc Fuji RPC **không phải blocker** cho Phase A/B/C1/C2 unit test: dùng fake provider, fake chain và `httptest.Server`, không gọi internet trong test.

---

## 15. Đối chiếu nguồn chính thức

Những điểm dưới đây đã được kiểm tra tại ngày thẩm định; vẫn phải đọc merchant spec được cấp khi triển khai:

- VietQR Generate API hiện công bố dev/prod endpoint, `content` tối đa 23 ký tự và `orderId` tối đa 13 ký tự: [VietQR Generate API](https://api.vietqr.vn/vi/api-vietqr-callback/goi-api-generate-vietqr-code).
- VietQR công bố gói phí theo tỷ lệ 0,8% + VAT và mức cố định 1.600 VND/giao dịch + VAT; tên gói hiện tại không hoàn toàn trùng tài liệu cũ: [VietQR overview](https://api.vietqr.vn/vi/tong-quan/gioi-thieu-chung).
- MoMo dùng HMAC-SHA256, IPN server-to-server và hạn mức phụ thuộc payment method; trang one-time card hiện nêu 1.000–10.000.000 VND: [MoMo one-time payment](https://developers.momo.vn/v3/vi/docs/payment/api/credit/onetime/).
- ZaloPay cảnh báo callback có thể bị miss và yêu cầu chủ động query trạng thái: [ZaloPay Gateway guide](https://developer.zalopay.vn/v2/docs/gateway/guide.html).
- VNPAY yêu cầu checksum trước khi xử lý, IPN server-to-server và provider-specific `RspCode`: [VNPAY payment integration](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html).
- Nghị định 52/2024/NĐ-CP định nghĩa tiền điện tử/ví điện tử và khung thanh toán không dùng tiền mặt: [Cổng thông tin văn bản Chính phủ](https://vanban.chinhphu.vn/?docid=210262&pageid=27160).
- Bản hợp nhất mới về hoạt động cung ứng dịch vụ trung gian thanh toán là 76/VBHN-NHNN ngày 26/05/2026: [Văn bản hợp nhất 76/VBHN-NHNN](https://vanban.chinhphu.vn/?docid=218681&pageid=27160).
- Wallet self-custody và giao dịch Fuji có thể dùng cho MVP kỹ thuật; **không suy ra quyền vận hành thanh toán crypto mainnet**. Nghị quyết 05/2025/NQ-CP và Nghị định 284/2026/NĐ-CP điều chỉnh/thực thi thí điểm thị trường tài sản mã hóa, không phải giấy phép để dự án tự vận hành sàn crypto.

Chi phí MoMo/ZaloPay/VNPAY, settlement và monthly fee không được coi là đã xác minh nếu chỉ có bảng trong tài liệu cũ. Lấy quotation/merchant agreement làm nguồn sự thật.

---

## 16. Lệnh giao việc cho lượt AI tiếp theo

```text
Đọc AGENTS.md và docs/research/Ke_hoach_thuc_thi_M19_M20_M21_Dual_Rail_Checkout.md.
Triển khai Phase A rồi Phase B, dừng ở Checkpoint B. Data model và test phải giữ hai rail
FIAT_QR/ONCHAIN_WALLET, nhưng chưa làm RPC thật hoặc UI ở lượt này. Không làm multi-gateway,
persistent balance, payout, mainnet crypto, custodial wallet hoặc smart-contract escrow.

Trước khi sửa code:
1. chạy graphify query cho asset listing, wallet/SIWE, API gateway routing, outbox và InternalAuth;
2. đọc toàn bộ file sẽ sửa và grep mọi caller;
3. giữ diff tối thiểu, dùng dependency đã có trong repo;
4. viết test cùng code;
5. chạy test của asset-service, payment-service và api-gateway;
6. chạy graphify update . sau khi code thay đổi.

Nếu catalog projection hoặc transactional outbox không thể hoàn tất an toàn trong một lượt,
ưu tiên hoàn tất Phase A với test xanh; không nhận amount từ client để lách dependency.

Không biến wallet thành điều kiện bắt buộc cho QR. Không đánh dấu PAID từ tx hash phía client;
Phase B chỉ nhận fake payment.chain_confirmed đã qua usecase validation/idempotency.
```
