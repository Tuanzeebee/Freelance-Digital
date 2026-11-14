# ADR-048: Gói dịch vụ (Free/Plus/Pro), AI Credit và giới hạn dự án

- **Trạng thái:** Proposed (2026-11-14) — Phase 2 (thiết kế) xong, Q-A/Q-B/Q-C đã chốt; chưa code
- **Người quyết định:** Tuan (owner). Câu trả lời Phase 1 ngày 14/11/2026 ghi ở §1.
- **Liên quan:** [ADR-011](011-payment-vietqr-primary-crypto-demo.md) (VietQR là kênh tiền thật), [ADR-037](037-sepay-bank-transfer-provider.md) (SePay, chỉ Test mode), [ADR-015](015-notifications-outbox-websocket-auth.md) (outbox + thông báo), [ADR-036](036-prova-admin-query.md) (`admin_read`), [ADR-033](033-kyc-manual-review.md) (KYC).
- **Module đã đóng bị chạm (owner đồng ý 14/11):** escrow-service, asset-service, job-service. Mỗi thay đổi ghi ở §8.

**ADR này không cho phép nhận tiền thật.** Rail VietQR đi qua SePay nên vẫn bị ADR-037 giới hạn ở Test mode. Rail Stripe chỉ chạy Stripe test mode. Bật tiền thật cho gói dịch vụ cần ADR riêng (xem §2).

---

## 1. Quyết định đã chốt (Phase 1, 14/11/2026)

| # | Nội dung |
|---|---|
| D1 | AI Generate dùng OpenAI (ChatGPT) API. Owner cấp key; key nằm trong Vault/biến môi trường, không commit. |
| D2 | Giá tính bằng VND. Plus: $1 tháng đầu, $5 các tháng sau. Pro: $20/tháng. Số VND chốt ở D15. |
| D3 | Chỉ trừ Credit khi người dùng bấm xác nhận "Tối ưu brief" / "Tối ưu mô tả". Xem trước và huỷ không trừ. Bỏ việc tự sinh mô tả hiện tại. |
| D4 | Plus: 10 dự án (cấu hình được). Pro: không giới hạn. Free: 3 + 2 (KYC) + 1 (Profile) = tối đa 6. |
| D5 | Credit cấp mỗi kỳ: Free 50/tháng, Plus 300/kỳ, Pro 800/kỳ. |
| D6 | Không chuyển Credit dư sang kỳ sau. Giá tháng đầu Plus chỉ dùng một lần mỗi tài khoản (CCCD đã duy nhất theo tài khoản nhờ `kyc_doc_numbers`, nên tài khoản đã KYC cũng là một danh tính). |
| D7 | Giá mỗi thao tác theo độ dài đầu vào: ngắn 10, dài 15 Credit, tối đa 15. Ngưỡng cấu hình được (đề xuất 1.000 ký tự). |
| D8 | Profile hoàn chỉnh = có `bio` + `headline` (mô tả ngắn) + ít nhất 1 skill. Avatar không bắt buộc. |
| D9 | Hai cách thanh toán: Stripe và VietQR. VietQR có hoá đơn. |
| D10 | Ân hạn 3 ngày sau khi hết kỳ. |
| D11 | Nâng cấp Plus → Pro giữa kỳ: kỳ Pro mới bắt đầu ngay, cộng phần chênh lệch Credit (800 − 300 = 500). Phần ngày Plus còn lại không hoàn. |
| D12 | ~~Khi vượt giới hạn dự án sau hết hạn: chỉ chặn tạo mới, không tự ẩn dự án nào.~~ **Thay bằng D18** (14/11/2026). Phần "chặn tạo mới ngay khi vượt" vẫn giữ. |
| D13 | Đợt này làm: slot + Credit + gating. "AI nâng cao", "thống kê hiệu suất", "quản lý kho nâng cao" là plan riêng. |
| D14 | Web responsive trước; Flutter để sau. |

## 2. Rủi ro chặn và câu hỏi còn mở

**R1 — Stripe không mở tài khoản cho doanh nghiệp đăng ký tại Việt Nam.** Stripe chỉ hỗ trợ VN làm nơi nhận payout xuyên biên giới, không phải merchant ([Stripe changelog 01/2026](https://docs.stripe.com/changelog/clover/2026-01-28/cross-border-payouts-new-countries)). Muốn dùng Stripe thật phải có pháp nhân ở nước được hỗ trợ (vd. Singapore) hoặc dùng Merchant of Record. Rail Stripe trong thiết kế này chạy được trên Stripe test mode và bật/tắt bằng `STRIPE_SECRET_KEY`. Production để trống cho tới khi có pháp nhân + ADR mới. Stripe cũng là kênh tiền thật ngoài VietQR, nên mâu thuẫn ADR-011 §3. Vì vậy ADR bật tiền thật phải sửa ADR-011 cho phạm vi gói dịch vụ.

**R2 — "Hoá đơn" cho VietQR.** Hoá đơn điện tử hợp lệ (NĐ 123/2020, sửa bởi NĐ 70/2025) phải phát hành qua nhà cung cấp hoá đơn điện tử (VNPT, Viettel, MISA…) và có mã CQT. Đợt này làm **biên nhận/hoá đơn nội bộ**: có số, in hoặc lưu PDF bằng trình in của trình duyệt, ghi thông tin người mua (tên, MST, địa chỉ, không bắt buộc). Nối nhà cung cấp hoá đơn điện tử là plan riêng, cần luật sư/kế toán xác nhận.

**R3 — Dữ liệu gửi sang OpenAI.** Nội dung brief/mô tả rời khỏi VN (NĐ 13/2023, NĐ 333). Hộp xác nhận ghi rõ "nội dung sẽ được gửi tới OpenAI để xử lý". Không gửi tên, email, SĐT. Cấu hình OpenAI không lưu dữ liệu để huấn luyện (mặc định của API).

**Quyết định bổ sung (owner chốt 14/11/2026):**

| # | Nội dung |
|---|---|
| D15 (Q-A) | Giá VND: Plus tháng đầu **26.000 đ**, Plus **130.000 đ**/tháng, Pro **520.000 đ**/tháng. Giá nằm trong bảng `billing.plans`, đổi qua migration hoặc admin. |
| D16 (Q-B) | **Đếm riêng từng loại, cùng một giới hạn.** Asset LISTED tính vào giới hạn asset, job open tính vào giới hạn job (vd. Plus: 10 asset LISTED **và** 10 job open). Draft không tính. Mỗi service tự kiểm trong transaction của mình, không gọi service khác. |
| D18 | **Tự đóng phần vượt sau thời hạn cảnh báo** (owner thêm 14/11/2026). Vượt giới hạn → chặn tạo mới ngay + cảnh báo. Sau `overflow_grace_days` ngày (cấu hình, đề xuất **7**) mà vẫn vượt, hệ thống tự tạm dừng asset / đóng job đủ để về đúng giới hạn, theo thứ tự §7.1. Không bao giờ tự đóng dự án đang có giao dịch, hợp đồng hoặc tranh chấp. Không xoá dữ liệu; khôi phục được khi còn chỗ. |
| D17 (Q-C) | Dùng **SDK chính thức**: `github.com/stripe/stripe-go` (billing-service) và `openai` Python (ai-service). Phiên bản chính xác ghim lúc code (Phase 4), lấy bản ổn định đã phát hành ít nhất 2 tuần. Lý do: kiểm chữ ký webhook bằng `webhook.ConstructEvent` đã được kiểm chứng, ghim API version, retry và idempotency key có sẵn, type an toàn. Bảo mật đường truyền: cả hai SDK chỉ gọi HTTPS (TLS 1.2+), kiểm chứng chỉ mặc định, không tắt `InsecureSkipVerify`. Key chỉ đọc từ Vault/env, không log request body (chứa nội dung người dùng). |

## 3. Kiến trúc

```
web ─► gateway ─► billing-service (MỚI, Go+Fiber, schema billing.*)
                    ├─ plans, subscriptions, invoices, subscription_transactions
                    ├─ credit_wallets, credit_transactions, ai_generations, ai_actions
                    ├─ webhook Stripe (POST /billing/webhook/stripe, kiểm bằng stripe-go)
                    └─ sweep mỗi phút: hết hạn, ân hạn, xoay kỳ Credit, nhắc gia hạn, generation treo

escrow-service webhook SePay ─(nội dung có mã PVS…)─► outbox billing.payment.received ─► billing
user-service ─► profile.kyc_reviewed (đã có), profile.completeness (MỚI) ─► billing
billing ─► billing.entitlement.changed ─► asset-service, job-service (bảng chiếu giới hạn)
billing ─► ai.generate.requested ─► ai-service (gọi OpenAI) ─► ai.generate.completed ─► billing
billing ─► billing.renewal_due / billing.subscription.* ─► notification-service
```

Lý do chọn:

- **Service mới thay vì nhét vào service khác.** User-service đã lớn. Escrow sắp làm lại theo NĐ 52 và có máy trạng thái riêng của đơn mua asset. Gói dịch vụ là doanh thu trực tiếp của Prova, không có người bán, không có claim window.
- **Một STK, một webhook SePay.** Escrow-service vẫn là nơi duy nhất nhận webhook ngân hàng: kiểm chữ ký, STK, chống trùng `UNIQUE(provider, provider_txn_id)`. Khi nội dung không có mã đơn `FDA…` mà có mã gói `PVS…`, escrow ghi `payments.match_status = 'billing'` và chèn outbox `billing.payment.received` **trong cùng transaction**. Không có hệ thống thanh toán song song, và webhook trùng không phát event hai lần.
- **Stripe đi thẳng vào billing.** Stripe không dùng STK, nên webhook không qua escrow.
- **AI qua queue**, giống luồng kiểm duyệt NSFW và M03. Gọi OpenAI mất 3–15 giây, không giữ kết nối HTTP. Không gọi trực tiếp service sang service.
- **Chặn slot tại chỗ.** Asset-service và job-service giữ bảng chiếu `plan_limits` (cách escrow giữ `offers`), rồi kiểm giới hạn trong transaction khi đổi trạng thái.

## 4. Schema (`services/billing-service/migrations/0001_billing.up.sql`)

```sql
CREATE SCHEMA IF NOT EXISTS billing;

-- Cấu hình gói. Free không có dòng subscription; không có subscription sống = free.
CREATE TABLE billing.plans (
    code                TEXT PRIMARY KEY CHECK (code IN ('free','plus','pro')),
    price_vnd           BIGINT NOT NULL CHECK (price_vnd >= 0),
    intro_price_vnd     BIGINT CHECK (intro_price_vnd > 0),     -- chỉ plus: kỳ đầu
    period_days         INT    NOT NULL DEFAULT 30 CHECK (period_days > 0),
    project_limit       INT    CHECK (project_limit > 0),       -- NULL = không giới hạn
    overflow_grace_days INT    NOT NULL DEFAULT 7 CHECK (overflow_grace_days > 0), -- D18
    kyc_bonus_slots     INT    NOT NULL DEFAULT 0,              -- free: 2
    profile_bonus_slots INT    NOT NULL DEFAULT 0,              -- free: 1
    period_credits      INT    NOT NULL CHECK (period_credits >= 0),
    stripe_price_id     TEXT,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO billing.plans (code, price_vnd, intro_price_vnd, project_limit, kyc_bonus_slots, profile_bonus_slots, period_credits) VALUES
    ('free', 0,      NULL,  3,    2, 1, 50),
    ('plus', 130000, 26000, 10,   0, 0, 300),   -- D15
    ('pro',  520000, NULL,  NULL, 0, 0, 800);

-- Giá Credit mỗi thao tác AI (D7). Frontend đọc qua API, không hardcode.
CREATE TABLE billing.ai_actions (
    code                 TEXT PRIMARY KEY,         -- 'job_brief_optimize' | 'asset_description_optimize'
    short_cost           INT  NOT NULL CHECK (short_cost > 0),
    long_cost            INT  NOT NULL CHECK (long_cost >= short_cost),
    long_threshold_chars INT  NOT NULL CHECK (long_threshold_chars > 0),
    max_input_chars      INT  NOT NULL,
    enabled              BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO billing.ai_actions VALUES
    ('job_brief_optimize',         10, 15, 1000, 8000, TRUE),
    ('asset_description_optimize', 10, 15, 1000, 8000, TRUE);

-- Bảng chiếu tài khoản từ user-service (KYC, profile) + giá tháng đầu đã dùng.
CREATE TABLE billing.accounts (
    account_id       UUID PRIMARY KEY,
    kyc_verified     BOOLEAN NOT NULL DEFAULT FALSE,
    profile_complete BOOLEAN NOT NULL DEFAULT FALSE,
    intro_used_at    TIMESTAMPTZ,
    stripe_customer_id TEXT UNIQUE,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE billing.subscriptions (
    id                     UUID PRIMARY KEY,
    account_id             UUID NOT NULL REFERENCES billing.accounts(account_id),
    plan_code              TEXT NOT NULL REFERENCES billing.plans(code) CHECK (plan_code <> 'free'),
    rail                   TEXT NOT NULL CHECK (rail IN ('vietqr','stripe')),
    status                 TEXT NOT NULL CHECK (status IN ('active','grace','expired')),
    current_period_start   TIMESTAMPTZ NOT NULL,
    current_period_end     TIMESTAMPTZ NOT NULL,
    grace_ends_at          TIMESTAMPTZ,
    renew                  BOOLEAN NOT NULL DEFAULT TRUE, -- vietqr: gửi nhắc; stripe: NOT cancel_at_period_end
    reminded_at            TIMESTAMPTZ,                   -- nhắc gia hạn của kỳ hiện tại đã gửi
    stripe_subscription_id TEXT UNIQUE,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (current_period_end > current_period_start)
);
-- Mỗi tài khoản tối đa một gói đang sống.
CREATE UNIQUE INDEX uq_subscriptions_live ON billing.subscriptions(account_id) WHERE status IN ('active','grace');
CREATE INDEX idx_subscriptions_period_end ON billing.subscriptions(current_period_end) WHERE status = 'active';
CREATE INDEX idx_subscriptions_grace_end  ON billing.subscriptions(grace_ends_at) WHERE status = 'grace';

-- Một lần thanh toán cần thu (cả hai rail). Số tiền chốt lúc tạo; đổi giá plan không ảnh hưởng hoá đơn đã mở.
CREATE TABLE billing.invoices (
    id                  UUID PRIMARY KEY,
    number              TEXT NOT NULL UNIQUE,            -- 'PRV-2026-000123', cấp từ sequence
    account_id          UUID NOT NULL REFERENCES billing.accounts(account_id),
    subscription_id     UUID REFERENCES billing.subscriptions(id),
    kind                TEXT NOT NULL CHECK (kind IN ('new','renewal','upgrade')),
    plan_code           TEXT NOT NULL REFERENCES billing.plans(code),
    rail                TEXT NOT NULL CHECK (rail IN ('vietqr','stripe')),
    amount_vnd          BIGINT NOT NULL CHECK (amount_vnd > 0),
    is_intro            BOOLEAN NOT NULL DEFAULT FALSE,
    payment_code        TEXT UNIQUE,                      -- vietqr: 'PVS' + 6 + check
    stripe_session_id   TEXT UNIQUE,
    stripe_invoice_id   TEXT UNIQUE,
    status              TEXT NOT NULL CHECK (status IN ('open','paid','expired','void')),
    expires_at          TIMESTAMPTZ NOT NULL,
    paid_at             TIMESTAMPTZ,
    buyer_name          TEXT, buyer_tax_code TEXT, buyer_address TEXT, -- cho hoá đơn (R2), không bắt buộc
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE SEQUENCE billing.invoice_number_seq;
-- Mỗi tài khoản tối đa một hoá đơn đang mở; mở hoá đơn mới thì void hoá đơn cũ trong cùng transaction.
CREATE UNIQUE INDEX uq_invoices_open ON billing.invoices(account_id) WHERE status = 'open';
CREATE INDEX idx_invoices_account ON billing.invoices(account_id, created_at DESC);
CREATE INDEX idx_invoices_expires ON billing.invoices(expires_at) WHERE status = 'open';

-- Lịch sử thanh toán và thay đổi gói (append-only; audit + màn Subscription History).
CREATE TABLE billing.subscription_transactions (
    id              BIGSERIAL PRIMARY KEY,
    account_id      UUID NOT NULL,
    subscription_id UUID REFERENCES billing.subscriptions(id),
    invoice_id      UUID REFERENCES billing.invoices(id),
    kind            TEXT NOT NULL CHECK (kind IN (
                      'payment_received','payment_mismatch','payment_failed','refunded',
                      'activated','renewed','upgraded','renew_off','renew_on','grace_started','expired')),
    provider        TEXT,                   -- 'sepay' | 'sandbox' | 'stripe'
    provider_txn_id TEXT,                   -- id giao dịch ngân hàng / Stripe event id
    amount_vnd      BIGINT,
    plan_from       TEXT, plan_to TEXT,
    actor           TEXT NOT NULL,          -- 'user' | 'system' | 'provider_webhook' | 'admin'
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Chống xử lý trùng một khoản tiền / một event Stripe.
CREATE UNIQUE INDEX uq_subtx_provider ON billing.subscription_transactions(provider, provider_txn_id)
    WHERE provider_txn_id IS NOT NULL;
CREATE INDEX idx_subtx_account ON billing.subscription_transactions(account_id, created_at DESC);

CREATE TABLE billing.credit_wallets (
    account_id     UUID PRIMARY KEY REFERENCES billing.accounts(account_id),
    balance        INT NOT NULL CHECK (balance >= 0),    -- còn dùng được (không gồm đang giữ)
    held           INT NOT NULL DEFAULT 0 CHECK (held >= 0),
    period_granted INT NOT NULL CHECK (period_granted >= 0), -- "Tổng" trên màn Wallet
    period_used    INT NOT NULL DEFAULT 0 CHECK (period_used >= 0),
    period_start   TIMESTAMPTZ NOT NULL,
    period_end     TIMESTAMPTZ NOT NULL,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_wallets_period_end ON billing.credit_wallets(period_end);

CREATE TABLE billing.ai_generations (
    id              UUID PRIMARY KEY,
    account_id      UUID NOT NULL REFERENCES billing.accounts(account_id),
    idempotency_key TEXT NOT NULL,
    action          TEXT NOT NULL REFERENCES billing.ai_actions(code),
    cost            INT  NOT NULL CHECK (cost > 0),
    input_hash      BYTEA NOT NULL,                       -- SHA-256 đầu vào; cùng key khác input → 409
    status          TEXT NOT NULL CHECK (status IN ('pending','succeeded','failed')),
    output          TEXT,                                 -- xoá sau 24h (sweep)
    error_code      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at     TIMESTAMPTZ,
    UNIQUE (account_id, idempotency_key)
);
CREATE INDEX idx_generations_pending ON billing.ai_generations(created_at) WHERE status = 'pending';

-- Sổ Credit append-only; amount là thay đổi của balance (hold âm, release/grant dương).
CREATE TABLE billing.credit_transactions (
    id            BIGSERIAL PRIMARY KEY,
    account_id    UUID NOT NULL REFERENCES billing.accounts(account_id),
    kind          TEXT NOT NULL CHECK (kind IN ('grant','hold','commit','release','expire','adjust')),
    amount        INT  NOT NULL,
    generation_id UUID REFERENCES billing.ai_generations(id),
    reason        TEXT,                 -- 'free_monthly' | 'plus_period' | 'upgrade_diff' | 'admin' ...
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_credit_tx_account ON billing.credit_transactions(account_id, created_at DESC);
-- Mỗi generation chỉ có một hold và một commit/release.
CREATE UNIQUE INDEX uq_credit_tx_generation ON billing.credit_transactions(generation_id, kind)
    WHERE generation_id IS NOT NULL;

CREATE TABLE billing.outbox ( /* giống outbox user-service: id, routing_key, payload, created_at, published_at */ );
-- + admin_read.billing_* views và GRANT cho admin_reader (ADR-036)
```

`project_limit` áp riêng cho từng loại (D16): asset LISTED và job open mỗi loại tối đa `project_limit`.

Không thêm trạng thái Hidden/Archived mới (tự đóng ở D18 dùng luôn trạng thái có sẵn):

| Yêu cầu | Trạng thái có sẵn |
|---|---|
| Active | asset `sale_status = LISTED`, job `status = open` |
| Hidden | asset `PAUSED` (`MarketUsecase` đã có tạm dừng/bán lại) |
| Archived / Completed | job `closed` (có `close_reason`), `Reopen` đã có |

## 5. Vòng đời gói

```
           mua (invoice paid)                hết kỳ, chưa gia hạn             +3 ngày
 [free] ───────────────────► [active] ───────────────────────► [grace] ─────────────► [expired] ⇒ quyền lợi free
                               ▲  │  trả hoá đơn renewal (trong active/grace)  │
                               │  └──────────── kỳ mới = cũ.end + 30 ngày ◄────┘
                               └── nâng cấp: kỳ Pro mới bắt đầu ngay (D11)
```

| Sự kiện | Xử lý |
|---|---|
| Mua lần đầu | `POST /billing/checkout` tạo invoice `new`. Plus và `intro_used_at IS NULL` → `amount = intro_price_vnd`, `is_intro`. Trả tiền → trong 1 transaction: invoice `paid`, tạo subscription `active` (kỳ = now → now + 30 ngày), `intro_used_at = now`, đặt lại ví Credit theo §6, ghi `payment_received` + `activated`, outbox `billing.entitlement.changed`. |
| Gia hạn VietQR | Không trừ tự động. Sweep gửi `billing.renewal_due` lúc còn 3 ngày (nếu `renew`), một lần mỗi kỳ (`reminded_at`). Người dùng mở invoice `renewal`. Trả trong `active`/`grace` → kỳ mới bắt đầu từ `current_period_end` cũ (không mất ngày). Trả sau khi `expired` → coi như mua mới (kỳ bắt đầu từ lúc trả). |
| Gia hạn Stripe | Stripe tự trừ. `invoice.paid` → `renewed`. `invoice.payment_failed` → ghi `payment_failed`, gói vẫn chạy tới hết kỳ rồi vào `grace` như VietQR. `customer.subscription.deleted` → `expired` khi hết kỳ. |
| "Huỷ gia hạn" | `renew = false`. VietQR: ngừng nhắc. Stripe: `cancel_at_period_end = true`. Gói chạy tới hết kỳ, không hoàn tiền. Bật lại được khi chưa hết kỳ. |
| Nâng cấp Plus → Pro | Invoice `upgrade` với giá Pro đầy đủ. Trả tiền → subscription đổi `plan_code`, kỳ mới bắt đầu ngay, Credit `+ (pro.period_credits − plus.period_credits)`, ghi `upgraded`. Stripe: đổi price, `proration_behavior=none`, `billing_cycle_anchor=now`. |
| Hạ cấp Pro → Plus | Đợt này không làm đổi gói giữa kỳ: tắt gia hạn Pro, hết kỳ thì mua Plus. Giữ đơn giản và không có hoàn tiền. |
| Hết ân hạn | `expired`, entitlement về Free (3 + bonus KYC/profile), ví Credit xoay về kỳ Free (§6). Dự án vượt giới hạn mới đi theo §7.1 (cảnh báo → tự đóng sau `overflow_grace_days`). |
| Tiền sai số tiền | VietQR: `payment_mismatch`, invoice vẫn `open`, vào hàng đối soát admin (hoàn tay theo ADR-037 D6). |
| Tiền đến khi invoice đã `expired` | Vẫn nhận (tiền đã vào STK) nếu invoice không bị `void`. Invoice `void` (đã có invoice mới) → `payment_mismatch` cho admin. |
| Webhook/event trùng | `uq_subtx_provider` từ chối dòng thứ hai → bỏ qua, trả 200. |

Mọi chuyển trạng thái chạy trong một transaction có `SELECT … FOR UPDATE` dòng subscription/invoice. Sweep dùng `FOR UPDATE SKIP LOCKED`, nên chạy nhiều bản cùng lúc vẫn an toàn.

## 6. Ví Credit

**Báo giá (không ghi gì):** `cost = len(input) ≤ long_threshold_chars ? short_cost : long_cost` (đếm ký tự Unicode). `GET /billing/ai/quote?action=…&chars=…` trả `{cost, balance}` để hiện trong hộp xác nhận.

**Generate (sau khi bấm xác nhận):** `POST /billing/ai/generations`, header `Idempotency-Key` (UUID do trình duyệt sinh mỗi lần bấm xác nhận), body `{action, input, expected_cost}`.

1. Server tự tính lại `cost`. Khác `expected_cost` → `409 COST_CHANGED` (người dùng xác nhận lại).
2. Một transaction: đã có `(account_id, key)` → cùng `input_hash` thì trả lại generation cũ (retry không trừ hai lần), khác `input_hash` → `409 IDEMPOTENCY_CONFLICT`. Chưa có → `UPDATE credit_wallets SET balance = balance - cost, held = held + cost WHERE account_id = $1 AND balance >= cost`. 0 dòng → `402 INSUFFICIENT_CREDITS`. Rồi chèn generation `pending`, ledger `hold`, outbox `ai.generate.requested {generation_id, action, input, lang}`.
3. Trả `202 {generation_id, status: "pending"}`. Web poll `GET /billing/ai/generations/:id` mỗi 1,5 giây (sau này có thể đẩy qua WS).
4. ai-service gọi OpenAI và publish `ai.generate.completed {generation_id, ok, output | error_code}`.
5. Billing tiêu thụ: `UPDATE ai_generations SET status = … WHERE id = $1 AND status = 'pending'`. Chỉ khi 1 dòng đổi thì ghi `commit` (`held -= cost, period_used += cost`) hoặc `release` (`held -= cost, balance += cost`). Event trùng không làm gì.
6. Sweep: generation `pending` quá 3 phút → `failed` + `release`. Kết quả đến muộn sau đó bị bỏ qua (trạng thái đã khác `pending`).

**Không âm:** `CHECK (balance >= 0)` ở DB cộng điều kiện `balance >= cost` trong cùng câu `UPDATE`. Không có đường nào trừ mà không qua câu này.

**Xoay kỳ (sweep, khi `period_end < now`):** ghi `expire = −balance`, rồi `grant` theo gói hiện tại: `balance = period_credits`, `period_granted = period_credits`, `period_used = 0`, kỳ mới. Phần `held` giữ nguyên. Generation còn treo sau khi xoay kỳ mà thất bại thì release cộng vào kỳ mới (tối đa 15 Credit, chấp nhận được).

| Sự kiện gói | Ví |
|---|---|
| Tài khoản mới | Tạo ví Free: 50, kỳ 30 ngày từ lúc tạo. |
| Free → Plus/Pro | Hết hạn số Credit Free còn lại, cấp theo gói, kỳ ví = kỳ subscription. |
| Gia hạn | Xoay kỳ (không chuyển dư, D6). |
| Plus → Pro giữa kỳ | `grant +500` (reason `upgrade_diff`), kỳ ví = kỳ Pro mới. |
| Hết hạn → Free | Xoay về Free 50, kỳ 30 ngày từ lúc hết hạn. |

Chống lợi dụng đổi gói: cộng phần chênh lệch chỉ xảy ra trong transaction trả tiền invoice `upgrade`, mà mỗi invoice chỉ được trả một lần.

## 7. Giới hạn dự án

**Billing tính giới hạn:** `limit = plan.project_limit + (free ? kyc_bonus·kyc_verified + profile_bonus·profile_complete : 0)`, NULL = không giới hạn. Mỗi khi gói, KYC hoặc profile thay đổi thì publish `billing.entitlement.changed {account_id, plan, project_limit, version}`. `version` tăng dần; bên nhận bỏ qua event có version cũ hơn.

**Asset-service và job-service:** thêm bảng `plan_limits(account_id PK, project_limit INT NULL, plan TEXT, version BIGINT, overflow_grace_days INT, over_limit_since TIMESTAMPTZ, warned_at TIMESTAMPTZ)` (asset-service đã có bảng `entitlements` cho quyền tải nên không dùng tên đó). Chưa có dòng thì dùng 3 (giới hạn Free cơ bản, an toàn khi event chưa tới).

**Chỗ kiểm** (trong transaction, khoá dòng `plan_limits` bằng `FOR UPDATE` để hai request đồng thời không cùng lọt):

- asset: `MarketUsecase.List` (DRAFT/PAUSED → LISTED): `count(LISTED, owner) < limit`, không thì `403 PROJECT_LIMIT_REACHED` kèm `{limit, active}`.
- job: `JobUsecase.Publish` (draft → open) và `JobUsecase.Reopen` (closed → open): `count(open, client) < limit`.

Không kiểm khi tạm dừng/đóng (luôn được phép), nên người dùng luôn tự giảm được số dự án. Màn Project Limit Management cho chọn dự án để tạm dừng/đóng, và cho thấy trước dự án nào sẽ bị tự đóng, vào ngày nào (§7.1).

### 7.1 Tự đóng phần vượt (D18)

**Khi nào bắt đầu đếm.** Mỗi service tự kiểm sau mọi thay đổi entitlement hoặc số dự án: `active_count > limit` và chưa có mốc → ghi `plan_limits.over_limit_since = now()` cho loại đó (asset-service một mốc, job-service một mốc), outbox `project.limit_exceeded {account_id, kind, active, limit, closes_at}`. `active_count ≤ limit` → xoá mốc (người dùng đã tự đóng bớt hoặc đã nâng cấp), outbox `project.limit_resolved`. Nâng cấp làm `limit` tăng nên tự xoá mốc.

**Thời hạn.** `closes_at = over_limit_since + overflow_grace_days`. Billing gửi `overflow_grace_days` trong `billing.entitlement.changed` (cột mới `billing.plans.overflow_grace_days`, mặc định 7, chỉ dùng cho dòng `free` vì Plus/Pro hết hạn đều rơi về Free). Thông báo: lúc bắt đầu vượt, trước 2 ngày, và khi đã tự đóng (notification-service, qua event).

**Sweep mỗi giờ** ở asset-service và job-service: tài khoản có `over_limit_since + grace ≤ now` → trong một transaction khoá dòng entitlement, đếm lại, chọn `active − limit` dự án theo thứ tự dưới, đổi trạng thái, ghi lý do, outbox `project.auto_closed {account_id, kind, ids}`.

| Loại | Không bao giờ chọn | Thứ tự chọn (đầu danh sách bị đóng trước) |
|---|---|---|
| Asset (`LISTED → PAUSED`, `pause_reason = 'plan_limit'`) | Có đơn ở `AWAITING_PAYMENT`, `CLAIM_WINDOW`, `DISPUTED`, `REFUND_PENDING` | 1. Chưa từng bán được (không có đơn `COMPLETED`) · 2. Giá VND thấp nhất · 3. Đăng bán lâu nhất |
| Job (`open → closed`, `close_reason = 'plan_limit'`) | Có hợp đồng đang hiệu lực, đề xuất đã chấp nhận, hoặc tranh chấp mở | 1. Chưa có đề xuất nào · 2. `budget_max_vnd` thấp nhất · 3. Mở lâu nhất |

Asset-service hiện chỉ nghe `payment.completed` và `escrow.refunded`, nên cần thêm bảng chiếu `asset_open_orders(asset_id, order_id, status)` cập nhật từ các event escrow đã có (`escrow.created/funded/cancelled/expired/refunded`, đơn tranh chấp, `payment.completed`). "Đã từng bán" lấy từ `payment.completed` (asset-service đã lưu quyền tải của người mua). Job-service tự biết hợp đồng/đề xuất của mình. Nếu sau khi loại trừ vẫn không đủ dự án để về giới hạn thì đóng hết số được phép, giữ mốc, và người dùng vẫn bị chặn tạo mới.

**Biết trước.** `GET /assets/me/limit` và `GET /jobs/me/limit` trả `{active, limit, closes_at, candidates: [id]}`, lấy theo cùng hàm chọn với sweep, để màn hình hiện đúng dự án nào sẽ bị đóng và ngày nào. Người dùng tự đóng bớt dự án khác thì danh sách đổi theo.

**Khôi phục.** Asset `PAUSED` / job `closed` có lý do `plan_limit` hiện nút "Khôi phục" ở màn Giới hạn dự án. Khôi phục đi qua đúng `MarketUsecase.List` / `JobUsecase.Reopen`, nên vẫn kiểm giới hạn: còn chỗ (hoặc đã nâng cấp) thì được, không thì `403 PROJECT_LIMIT_REACHED`. Không tự mở lại khi nâng cấp, vì người dùng có thể không muốn mở lại hết.

**Đếm:** `GET /assets/me/limit` và `GET /jobs/me/limit` (mỗi service tự trả số của mình, xem §7.1). Web ghép với `GET /billing/me` để hiện "8/10 asset · 3/10 job".

## 8. Thay đổi ở service khác

| Service | Thay đổi |
|---|---|
| **escrow-service** | Migration: thêm `'billing'` vào CHECK `payments.match_status`. `Fund()`: `locate` không thấy đơn `FDA…` mà nội dung có mã `PVS…` hợp lệ → chèn payment `match_status='billing'` + outbox `billing.payment.received {provider, txn_id, payment_code, amount_vnd, received_at}` trong cùng transaction. `ordercode.go`: thêm `ValidCode(s, prefix)` dùng chung Luhn. Không đổi máy trạng thái đơn, ledger hay webhook handler. |
| **asset-service** | Migration `plan_limits` và cột `assets.pause_reason`, bảng chiếu `asset_open_orders` + consumer các event `escrow.*`, consumer `billing.entitlement.changed`, kiểm ở `MarketUsecase.List`, sweep tự tạm dừng (§7.1), `GET /assets/me/limit`. |
| **job-service** | Như asset-service, kiểm ở `Publish`/`Reopen`, sweep tự đóng với `close_reason = 'plan_limit'` (cột đã có, kiểu TEXT), `GET /jobs/me/limit`. |
| **user-service** | Outbox `profile.completeness {account_id, complete}` khi bio/headline/skills thay đổi làm đổi trạng thái (D8). Billing tiêu thụ hai event có sẵn, không sửa: `profile.kyc_reviewed` (cộng slot KYC) và `auth.account.registered` (tạo ví Free). |
| **ai-service** | Consumer `ai.generate.requested` → OpenAI qua SDK `openai` (D17) (model trong env `OPENAI_MODEL`, key `OPENAI_API_KEY`, timeout 60 giây, retry 3 lần backoff) → publish `ai.generate.completed`. Prompt tiếng Việt/Anh cho 2 thao tác, giới hạn độ dài đầu ra. pytest với OpenAI giả. |
| **notification-service** | Thêm loại thông báo cho `project.limit_exceeded`, `project.auto_closed`, nhắc trước 2 ngày, `billing.renewal_due`, `billing.subscription.activated/expired`, `billing.payment_mismatch` vào `usecase/build.go`. |
| **api-gateway** | Proxy `/billing/*` (cần đăng nhập, trừ webhook Stripe). `POST /billing/ai/generations` giới hạn 10/phút mỗi tài khoản. Webhook Stripe public, kiểm chữ ký ở billing, rate limit theo IP. |
| **web** | Bỏ tự sinh trong `AssetAssist.tsx`, thay mock bằng API thật + hộp xác nhận Credit. Thêm 6 màn ở Phase 3. |
| **infra** | Service mới trong `docker-compose.yml`, image arm64, Caddy không đổi (đi qua gateway), biến `OPENAI_*`, `STRIPE_*` trong Vault. |

## 9. API billing-service

| Method | Path | Mô tả |
|---|---|---|
| GET | `/billing/plans` | Public: gói, giá VND, quyền lợi, giá Credit mỗi thao tác. |
| GET | `/billing/me` | Gói hiện tại, kỳ, trạng thái, `renew`, giới hạn dự án, ví Credit. |
| POST | `/billing/checkout` | `{plan, kind, rail, buyer?}` → invoice. VietQR: ảnh QR + `payment_code`. Stripe: `checkout_url`. `Idempotency-Key` bắt buộc. |
| GET | `/billing/invoices` · `/billing/invoices/:id` | Lịch sử + chi tiết/hoá đơn in được (chỉ chủ tài khoản). |
| POST | `/billing/subscription/renew` | `{renew: bool}` bật/tắt gia hạn. |
| GET | `/billing/history` | `subscription_transactions` của tôi, phân trang. |
| GET | `/billing/credits/transactions` | Lịch sử Credit, phân trang. |
| GET | `/billing/ai/quote` | Báo giá Credit (§6). |
| POST | `/billing/ai/generations` | Giữ Credit + gửi yêu cầu (§6). |
| GET | `/billing/ai/generations/:id` | Trạng thái + kết quả. |
| POST | `/billing/webhook/stripe` | Kiểm chữ ký `Stripe-Signature` bằng `webhook.ConstructEvent`, lệch ≤ 300 giây. |
| GET | `/billing/admin/mismatches` | Admin: tiền sai số tiền/void cần xử lý. |

Response theo envelope chuẩn. `402` dành cho hết Credit, `403 PROJECT_LIMIT_REACHED` cho hết slot, `409` cho trùng hoặc xung đột idempotency.

## 10. Kế hoạch test (Phase 5)

- **Unit usecase (≥ 80%):** tính giá theo độ dài, tính giới hạn (free + bonus, plus, pro), máy trạng thái gói, quy tắc giá tháng đầu một lần, xoay kỳ Credit.
- **Integration (Postgres thật, trong docker):** hold → commit, hold → release, retry cùng key không trừ hai lần, cùng key khác input → 409, 50 request đồng thời không làm âm số dư, event completed trùng, generation treo bị sweep hoàn, webhook SePay trùng không kích hoạt hai lần, sai số tiền, tiền đến khi invoice expired/void, gia hạn trong grace không mất ngày, hết ân hạn về Free, nâng cấp cộng chênh lệch một lần, chữ ký Stripe sai/quá hạn, kiểm slot đồng thời ở asset/job, tự đóng: chưa tới hạn thì không đóng, tới hạn đóng đúng `active − limit` theo thứ tự §7.1, không chọn dự án có đơn/hợp đồng/tranh chấp, tự đóng bớt trước hạn thì xoá mốc, nâng cấp thì xoá mốc, sweep chạy hai lần không đóng thêm, khôi phục vẫn kiểm giới hạn.
- **E2E (`test/e2e`):** mua Plus qua sandbox webhook → slot 10 → hết hạn giả lập → chặn tạo mới → nâng cấp lại.
- **Web (Vitest):** hộp xác nhận Credit, huỷ không gọi API, `COST_CHANGED` hỏi lại. Playwright: luồng mua gói.
