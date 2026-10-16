# Prova — Backend Spec: Module 01 — Authentication & Wallet

> **Đối tượng đọc:** Claude Code (implementer) + Tuan (reviewer)
> **Service:** `services/auth-service` (Go 1.22 + Fiber v2)
> **Phạm vi:** 9 features `auth-1` → `auth-9` trong feature-list
> **Version:** v1 — Draft chờ sign-off 6 open decisions ở §12
> **Nguyên tắc:** Không code trước khi §12 được chốt. Mỗi Phase có CHECKPOINT — dừng, báo cáo, chờ approve.

---

## 0. TL;DR — Cái gì được build

| ID | Feature | Priority | Phase |
|----|---------|----------|-------|
| auth-1 | Đăng ký email/password + verify OTP | P0 | 2 |
| auth-2 | Login email/password → JWT | P0 | 2 |
| auth-3 | Login bằng Wallet (SIWE / sign nonce) | P0 | 3 |
| auth-4 | Login Google OAuth | P1 | 5 |
| auth-5 | Refresh token (rotation + reuse detection) | P0 | 2 |
| auth-6 | Logout (revoke refresh) | P0 | 2 |
| auth-7 | Quên mật khẩu (reset link TTL 15p) | P0 | 2 |
| auth-8 | Multi-wallet (link thêm ví vào account) | P1 | 3 |
| auth-9 | 2FA / TOTP | P1 | 4 |

**Non-goals (KHÔNG làm ở module này):**
- KYC / OCR CMND (→ Module 02 Profile, `profile-6`)
- Profile data (bio, skills, avatar) — auth-service chỉ giữ `account`, không giữ profile
- Ký transaction on-chain (stake, mint NFT) — đó là Module 03 Asset
- Admin ban/suspend user — Module 11 Admin Panel (nhưng auth-service PHẢI đọc `status` để chặn login → xem §6.3)

---

## 1. Kiến trúc & Ranh giới service

```
apps/web (Next.js) ─┐
apps/mobile (Flutter)┼─→ api-gateway ─→ auth-service ─┬─→ PostgreSQL (schema: auth)
                     │                                 ├─→ Redis (nonce, rate-limit, denylist)
                     │                                 └─→ RabbitMQ (publish events)
                     └─→ (các service khác verify JWT bằng JWKS public key, KHÔNG gọi auth-service)
```

**Quy tắc bất di bất dịch:**
1. `auth-service` là **service duy nhất** ghi vào schema `auth`. Service khác muốn biết user → đọc JWT claims hoặc gọi gRPC `GetAccount`.
2. Các service khác **verify JWT offline** bằng public key lấy từ `GET /.well-known/jwks.json` (cache 10 phút). Không có network call mỗi request.
3. `auth-service` **không** biết gì về `freelancer`/`client` profile — nó chỉ biết `account.role`.

**Vị trí trong monorepo (Turborepo):**
```
services/auth-service/
├── cmd/server/main.go
├── internal/
│   ├── handler/        # Fiber handlers (HTTP layer, thin)
│   ├── service/        # Business logic (testable, không import fiber)
│   ├── repository/     # sqlc-generated + wrappers
│   ├── domain/         # entities, errors, interfaces
│   ├── token/          # JWT sign/verify, refresh rotation
│   ├── crypto/         # argon2id, AES-GCM, ecrecover
│   └── event/          # RabbitMQ publisher
├── db/migrations/      # goose
├── db/queries/         # sqlc .sql
├── api/openapi.yaml    # SOURCE OF TRUTH cho contract
└── test/
```

---

## 2. Data model (PostgreSQL, schema `auth`)

> Dùng `goose` cho migration, `sqlc` cho query codegen. **Không dùng ORM (GORM).**
> Tất cả PK là `uuid v7` (time-sortable) sinh ở app layer, không dùng `gen_random_uuid()`.

### 2.1 `accounts`
```sql
CREATE TABLE auth.accounts (
    id              UUID PRIMARY KEY,
    email           CITEXT UNIQUE,              -- NULL nếu wallet-only account
    password_hash   TEXT,                       -- NULL nếu wallet-only / OAuth-only
    role            TEXT NOT NULL DEFAULT 'client'
                    CHECK (role IN ('freelancer','client','moderator','admin','superadmin')),
    status          TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('pending_verification','active','suspended','banned','deleted')),
    email_verified_at TIMESTAMPTZ,
    totp_enabled    BOOLEAN NOT NULL DEFAULT FALSE,
    failed_login_count INT NOT NULL DEFAULT 0,
    locked_until    TIMESTAMPTZ,
    token_version   INT NOT NULL DEFAULT 1,     -- bump = kill toàn bộ session
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT has_identity CHECK (
        email IS NOT NULL OR EXISTS (SELECT 1)  -- xem §12-D2: constraint này phải enforce ở app layer
    )
);
```
> ⚠️ `guest` KHÔNG phải role trong DB — guest = không có JWT. Đừng tạo row cho guest.

### 2.2 `account_wallets` (auth-3, auth-8)
```sql
CREATE TABLE auth.account_wallets (
    id           UUID PRIMARY KEY,
    account_id   UUID NOT NULL REFERENCES auth.accounts(id) ON DELETE CASCADE,
    address      TEXT NOT NULL,        -- LOWERCASE hex, 0x-prefixed, 42 chars
    chain_id     BIGINT NOT NULL,      -- 43114 Avalanche mainnet / 43113 Fuji
    is_primary   BOOLEAN NOT NULL DEFAULT FALSE,
    label        TEXT,
    linked_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (address, chain_id)          -- 1 ví KHÔNG thuộc 2 account
);
CREATE UNIQUE INDEX one_primary_per_account
    ON auth.account_wallets(account_id) WHERE is_primary;
```
**Invariant bắt buộc test:** một `address` không bao giờ link được vào 2 account. Nếu ví đã tồn tại → trả `409 WALLET_ALREADY_LINKED`.

### 2.3 `refresh_tokens` (auth-5, auth-6)
```sql
CREATE TABLE auth.refresh_tokens (
    id          UUID PRIMARY KEY,          -- = jti
    account_id  UUID NOT NULL REFERENCES auth.accounts(id) ON DELETE CASCADE,
    token_hash  BYTEA NOT NULL,            -- SHA-256 của raw token. KHÔNG lưu plaintext.
    family_id   UUID NOT NULL,             -- rotation family, dùng cho reuse detection
    prev_id     UUID,                      -- token trước trong family
    expires_at  TIMESTAMPTZ NOT NULL,
    revoked_at  TIMESTAMPTZ,
    used_at     TIMESTAMPTZ,               -- != NULL nghĩa là đã rotate
    user_agent  TEXT,
    ip          INET,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON auth.refresh_tokens(account_id) WHERE revoked_at IS NULL;
CREATE INDEX ON auth.refresh_tokens(family_id);
```

### 2.4 `oauth_identities` (auth-4)
```sql
CREATE TABLE auth.oauth_identities (
    id           UUID PRIMARY KEY,
    account_id   UUID NOT NULL REFERENCES auth.accounts(id) ON DELETE CASCADE,
    provider     TEXT NOT NULL CHECK (provider IN ('google')),
    provider_uid TEXT NOT NULL,            -- Google 'sub', KHÔNG phải email
    email        CITEXT,
    linked_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (provider, provider_uid)
);
```

### 2.5 `totp_secrets` (auth-9)
```sql
CREATE TABLE auth.totp_secrets (
    account_id       UUID PRIMARY KEY REFERENCES auth.accounts(id) ON DELETE CASCADE,
    secret_encrypted BYTEA NOT NULL,       -- AES-256-GCM, key từ env/KMS
    nonce            BYTEA NOT NULL,
    confirmed_at     TIMESTAMPTZ,          -- NULL = đã setup nhưng chưa confirm code
    last_used_step   BIGINT,               -- chống replay trong cùng 30s window
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE auth.recovery_codes (
    id         UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES auth.accounts(id) ON DELETE CASCADE,
    code_hash  BYTEA NOT NULL,             -- argon2id
    used_at    TIMESTAMPTZ
);
```

### 2.6 `audit_log` (append-only)
```sql
CREATE TABLE auth.audit_log (
    id         UUID PRIMARY KEY,
    account_id UUID,
    event      TEXT NOT NULL,   -- login.success, login.failed, wallet.linked, 2fa.enabled, ...
    ip         INET,
    user_agent TEXT,
    metadata   JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```
> Không có UPDATE/DELETE trên bảng này. Grant chỉ INSERT + SELECT cho app role.

### 2.7 Không lưu ở Postgres — chỉ Redis
| Dữ liệu | Key | TTL |
|---|---|---|
| Wallet nonce | `auth:nonce:{address}:{nonce}` | 300s, single-use (DEL sau verify) |
| Email OTP | `auth:otp:{account_id}` (hash của OTP) | 600s |
| Password reset token | `auth:pwreset:{sha256(token)}` | 900s, single-use |
| Rate limit counters | `auth:rl:{scope}:{key}` | xem §7 |
| Access-token denylist (jti) | `auth:denylist:{jti}` | = TTL còn lại của token |

---

## 3. Token design (auth-2, auth-5, auth-6)

### 3.1 Access token
- **Format:** JWT, **RS256** (không HS256 — service khác chỉ cần public key).
- **TTL:** 15 phút.
- **Key rotation:** 2 keypair active, expose qua `/.well-known/jwks.json`, `kid` trong header.
- **Claims:**
```json
{
  "iss": "https://api.fdasmart.io",
  "sub": "<account_id uuid>",
  "aud": "fdasmart-api",
  "exp": 1710000900, "iat": 1710000000, "jti": "<uuid>",
  "role": "freelancer",
  "tv": 1,
  "wallet": "0xabc...",
  "amr": ["pwd", "otp"]
}
```
- `tv` (token_version): mọi service **phải** so với `accounts.token_version`? **KHÔNG** — offline verify không đọc DB được. `tv` chỉ dùng bởi `/auth/refresh`: khi refresh, so `tv` trong refresh record với DB; lệch → từ chối. Ban user → bump `token_version` + revoke toàn bộ refresh token → user chết session tối đa sau 15 phút. **Chấp nhận cửa sổ 15 phút này** (xem D4 §12 nếu muốn khác).

### 3.2 Refresh token
- **Format:** opaque random 32 bytes → base64url. **Không phải JWT.**
- **TTL:** 7 ngày. **Rotation bắt buộc**: mỗi lần gọi `/auth/refresh` → cấp token mới, đánh dấu token cũ `used_at`.
- **Reuse detection:** nếu nhận refresh token đã có `used_at != NULL` → **revoke toàn bộ `family_id`**, ghi audit `refresh.reuse_detected`, trả `401`. Đây là cơ chế chống token theft — phải có test case.
- **Lưu trữ:** chỉ `sha256(token)` trong DB.
- **Transport:** xem D1 §12 (httpOnly cookie vs response body).

---

## 4. API Contract

> `api/openapi.yaml` là source of truth. Bảng dưới là tóm tắt. Mọi lỗi trả theo §8.

| Method | Path | Auth | Feature | Note |
|---|---|---|---|---|
| POST | `/v1/auth/register` | — | auth-1 | body: email, password. Trả `202`, gửi OTP. |
| POST | `/v1/auth/verify-email` | — | auth-1 | body: email, otp (6 số). Sai 5 lần → invalidate OTP. |
| POST | `/v1/auth/resend-otp` | — | auth-1 | rate limit chặt |
| POST | `/v1/auth/login` | — | auth-2 | Nếu `totp_enabled` → trả `mfa_required` + `mfa_token` (TTL 5p), KHÔNG trả access token |
| POST | `/v1/auth/mfa/verify` | mfa_token | auth-9 | body: code (TOTP hoặc recovery). Trả token pair. |
| POST | `/v1/auth/wallet/nonce` | — | auth-3 | body: address, chainId → trả SIWE message string |
| POST | `/v1/auth/wallet/verify` | — | auth-3 | body: message, signature → token pair (auto-register nếu ví mới, xem D2) |
| POST | `/v1/auth/refresh` | refresh | auth-5 | rotation + reuse detection |
| POST | `/v1/auth/logout` | access | auth-6 | revoke refresh hiện tại + denylist jti access |
| POST | `/v1/auth/logout-all` | access | auth-6 | revoke toàn bộ family của account |
| POST | `/v1/auth/forgot-password` | — | auth-7 | **luôn trả `202`** dù email không tồn tại (chống enumeration) |
| POST | `/v1/auth/reset-password` | — | auth-7 | body: token, new_password → revoke ALL refresh tokens |
| GET | `/v1/auth/oauth/google` | — | auth-4 | redirect, set `state` + PKCE verifier vào cookie |
| GET | `/v1/auth/oauth/google/callback` | — | auth-4 | verify state → link/create → token pair |
| GET | `/v1/auth/wallets` | access | auth-8 | list ví của account |
| POST | `/v1/auth/wallets/nonce` | access | auth-8 | nonce để **link** (khác nonce login: bind với account_id) |
| POST | `/v1/auth/wallets` | access | auth-8 | verify signature → link ví |
| DELETE | `/v1/auth/wallets/:id` | access | auth-8 | không cho xoá ví cuối cùng nếu account không có password |
| POST | `/v1/auth/2fa/setup` | access | auth-9 | trả otpauth:// URI + QR base64 (chưa enable) |
| POST | `/v1/auth/2fa/confirm` | access | auth-9 | body: code → enable + trả 10 recovery codes (**hiện 1 lần duy nhất**) |
| DELETE | `/v1/auth/2fa` | access + code | auth-9 | tắt 2FA, bắt buộc nhập code hiện tại |
| GET | `/v1/auth/me` | access | — | account info tối thiểu (id, email, role, wallets, totp_enabled) |
| GET | `/.well-known/jwks.json` | — | — | public keys, cache 600s |

---

## 5. Wallet Auth — chi tiết (auth-3, auth-8)

### 5.1 Dùng chuẩn EIP-4361 (SIWE), KHÔNG tự chế message
Message server sinh ra:
```
api.fdasmart.io wants you to sign in with your Ethereum account:
0xAbC...123

Sign in to Prova. This request will not trigger a blockchain transaction or cost any gas.

URI: https://fdasmart.io
Version: 1
Chain ID: 43113
Nonce: 8f3kd9s0PqR2mZx7
Issued At: 2026-07-15T10:00:00Z
Expiration Time: 2026-07-15T10:05:00Z
```

### 5.2 Flow verify
```
1. Client POST /wallet/nonce {address, chainId}
2. Server: validate address (EIP-55 checksum hoặc lowercase hex 42 char)
   → sinh nonce (crypto/rand, 16 bytes base62)
   → SET Redis auth:nonce:{addr}:{nonce} = 1, TTL 300s
   → trả full SIWE message string
3. Client: wallet.personal_sign(message)
4. Client POST /wallet/verify {message, signature}
5. Server:
   a. Parse SIWE message (dùng lib, không regex tay)
   b. Check domain == config.Domain          → sai: 400 SIWE_DOMAIN_MISMATCH
   c. Check chainId ∈ allowed set            → sai: 400 SIWE_CHAIN_UNSUPPORTED
   d. Check Expiration Time > now            → sai: 401 SIWE_EXPIRED
   e. GETDEL Redis nonce (atomic)            → miss: 401 SIWE_NONCE_INVALID  ← chống replay
   f. ecrecover(keccak256(EIP-191 prefix + msg), sig) → recovered address
   g. recovered == message.address (lowercase compare) → sai: 401 SIWE_BAD_SIGNATURE
   h. Lookup account_wallets → có: login. Không: xem D2 §12.
```
**BẮT BUỘC:** bước (e) phải là `GETDEL` (atomic), không phải `GET` rồi `DEL` — nếu không sẽ có race cho phép replay 2 lần.

### 5.3 Nonce cho link ví (auth-8) khác nonce login
Message link phải chứa dòng `Resources: - fdasmart:link-wallet:{account_id}`, và server verify `account_id` khớp JWT đang gọi. Không tái dùng endpoint login-nonce — nếu không, kẻ tấn công có thể lừa user ký nonce login rồi dùng để link ví vào account khác.

### 5.4 Thư viện
- Go: `github.com/ethereum/go-ethereum/crypto` (ecrecover) + `github.com/spruceid/siwe-go` (parse/validate).
- **Không** implement ecrecover bằng tay.

---

## 6. Security requirements (non-negotiable)

### 6.1 Password
- Hash: **argon2id**, params: `time=3, memory=64MB, threads=4, keyLen=32, saltLen=16`.
- Policy: min 10 ký tự, check với danh sách 10k password phổ biến (embed file), **không** bắt buộc ký tự đặc biệt (NIST 800-63B).
- So sánh hash: `subtle.ConstantTimeCompare`.

### 6.2 Chống user enumeration
- `/forgot-password` → luôn `202 Accepted`, nội dung giống hệt nhau.
- `/login` sai email vs sai password → **cùng một error** `401 INVALID_CREDENTIALS`, và **cùng thời gian phản hồi** (nếu email không tồn tại vẫn phải chạy 1 lần argon2id với dummy hash).
- `/register` email đã tồn tại → vẫn trả `202`, nhưng gửi email "ai đó vừa thử đăng ký bằng email của bạn" thay vì OTP.

### 6.3 Account status gate
Mọi đường cấp token (login, wallet verify, oauth, refresh, mfa/verify) phải check:
```
status == 'banned'    → 403 ACCOUNT_BANNED
status == 'suspended' → 403 ACCOUNT_SUSPENDED (kèm suspended_until nếu có)
status == 'pending_verification' → 403 EMAIL_NOT_VERIFIED
locked_until > now()  → 423 ACCOUNT_LOCKED
```
Đây là điểm tích hợp với Module 11 (Admin ban user). Viết 1 hàm `guardAccountLoginable(acc)` và gọi ở **cả 5** entry point — test phải cover cả 5.

### 6.4 Brute force
- `failed_login_count` +1 mỗi lần sai password. Đạt 10 → `locked_until = now() + 15 min`, reset counter. Login thành công → reset về 0.
- Rate limit riêng theo IP (§7) chồng lên trên.

### 6.5 2FA
- TOTP: RFC 6238, SHA-1, 6 digits, step 30s, **skew ±1 step**.
- Chống replay: lưu `last_used_step`; nếu code hợp lệ nhưng `step <= last_used_step` → reject.
- Secret mã hoá AES-256-GCM, key từ `TOTP_ENC_KEY` env (32 bytes, base64). **Không** lưu plaintext, không log.
- Recovery codes: 10 codes, mỗi code 10 ký tự base32, hash bằng argon2id, dùng 1 lần.
- Tắt 2FA / xoá ví / đổi password → **bắt buộc step-up** (nhập lại password hoặc TOTP code).

### 6.6 Khác
- CORS allowlist cụ thể, không `*`.
- Nếu chọn cookie refresh (D1): `HttpOnly; Secure; SameSite=Strict; Path=/v1/auth/refresh` + CSRF double-submit token.
- Không log: password, token, TOTP secret, signature. Có middleware redact.
- Mọi input validate bằng `go-playground/validator` ở handler layer.

---

## 7. Rate limiting (Redis, sliding window)

| Endpoint | Theo IP | Theo key (email/address/account) |
|---|---|---|
| `/login` | 20 / 15p | 5 / 15p per email |
| `/register` | 5 / 1h | — |
| `/verify-email`, `/resend-otp` | 10 / 1h | 3 resend / 1h per email |
| `/wallet/nonce` | 30 / 15p | 10 / 15p per address |
| `/wallet/verify` | 20 / 15p | — |
| `/forgot-password` | 5 / 1h | 3 / 1h per email |
| `/refresh` | 60 / 15p | — |
| `/mfa/verify` | — | 5 / 15p per account → vượt: lock 15p |

Vượt → `429` + header `Retry-After`.

---

## 8. Error format (thống nhất toàn hệ thống)

```json
{
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Email hoặc mật khẩu không đúng",
    "request_id": "01J8X..."
  }
}
```
Danh sách code bắt buộc định nghĩa trong `internal/domain/errors.go`:
`INVALID_CREDENTIALS, EMAIL_NOT_VERIFIED, ACCOUNT_LOCKED, ACCOUNT_BANNED, ACCOUNT_SUSPENDED, MFA_REQUIRED, MFA_INVALID_CODE, TOKEN_EXPIRED, TOKEN_INVALID, TOKEN_REUSED, SIWE_NONCE_INVALID, SIWE_BAD_SIGNATURE, SIWE_DOMAIN_MISMATCH, SIWE_CHAIN_UNSUPPORTED, SIWE_EXPIRED, WALLET_ALREADY_LINKED, WALLET_LAST_CREDENTIAL, EMAIL_TAKEN, WEAK_PASSWORD, RATE_LIMITED, OAUTH_STATE_MISMATCH`

**Không bao giờ** trả stack trace / SQL error ra client.

---

## 9. Events (RabbitMQ, exchange `fdasmart.events`, type topic)

| Routing key | Payload | Consumer dự kiến |
|---|---|---|
| `auth.account.registered` | `{account_id, email, role, at}` | notification (welcome mail), profile (tạo profile rỗng) |
| `auth.account.verified` | `{account_id, at}` | profile |
| `auth.wallet.linked` | `{account_id, address, chain_id, is_primary, at}` | asset-service, profile |
| `auth.login.succeeded` | `{account_id, method, ip, at}` | analytics |
| `auth.login.suspicious` | `{account_id, reason, ip, at}` | notification (cảnh báo mail), moderator |
| `auth.password.changed` | `{account_id, at}` | notification |
| `auth.2fa.enabled` / `disabled` | `{account_id, at}` | notification |

Publish **sau khi commit DB** (transactional outbox — bảng `auth.outbox` + worker poll 1s). Không publish trong transaction, không publish trước commit.

---

## 10. Test plan (định nghĩa "xong")

### 10.1 Unit (không cần DB)
- argon2id hash/verify, timing an toàn
- SIWE message parse + ecrecover với vector cố định (hardcode 3 cặp address/signature đã biết đúng)
- TOTP generate/verify với thời gian giả (inject `clock` interface)
- JWT sign/verify, expired, sai kid, sai signature

### 10.2 Integration (testcontainers: Postgres + Redis)
Bắt buộc pass 24 case:
1. Register → OTP → verify → login thành công
2. Register email trùng → vẫn 202, không tạo account thứ 2
3. Login sai password 10 lần → 423 ACCOUNT_LOCKED
4. Login khi `status=banned` → 403
5. Login khi `status=pending_verification` → 403 EMAIL_NOT_VERIFIED
6. Login khi `totp_enabled` → trả `mfa_required`, **không** trả access token
7. MFA verify đúng → trả token pair
8. MFA verify sai 5 lần → lock
9. Recovery code dùng 1 lần → lần 2 fail
10. Refresh → token mới, token cũ `used_at` set
11. **Refresh reuse** → toàn bộ family revoked, 401 TOKEN_REUSED
12. Refresh sau khi logout → 401
13. Logout-all → mọi refresh token của account revoked
14. Reset password → mọi refresh token revoked
15. Wallet nonce → sign → verify → login ok
16. Wallet verify với nonce đã dùng → 401 SIWE_NONCE_INVALID
17. Wallet verify với nonce hết hạn → 401 SIWE_EXPIRED
18. Wallet verify với signature của address khác → 401 SIWE_BAD_SIGNATURE
19. Wallet verify với chainId lạ → 400
20. Link ví đã thuộc account khác → 409 WALLET_ALREADY_LINKED
21. Link ví dùng nonce login (không có Resources binding) → 400
22. Xoá ví cuối cùng của wallet-only account → 400 WALLET_LAST_CREDENTIAL
23. Rate limit login → 429 sau ngưỡng
24. JWKS endpoint trả đúng kid đang dùng để ký

### 10.3 Security check tự động
- `gosec ./...` không có finding HIGH
- `govulncheck ./...` clean
- Test: không có endpoint nào leak khác biệt timing > 50ms giữa "email tồn tại" và "không tồn tại" trên `/login`

**Coverage tối thiểu `internal/service` + `internal/token` + `internal/crypto`: 80%.**

---

## 11. Phases & CHECKPOINT

> Claude Code: **DỪNG ở mỗi CHECKPOINT**, in ra báo cáo, chờ Tuan gõ `approved` mới đi tiếp. Không tự nhảy phase.

### Phase 0 — Chốt quyết định
- Đọc §12, trình bày recommendation cho từng D1–D6.
- 🛑 **CHECKPOINT 0:** Tuan chốt 6 quyết định. Không viết dòng code nào trước mốc này.

### Phase 1 — Skeleton + Schema
- `goose` migrations (§2), `sqlc.yaml` + queries, config loader, Fiber app + middleware (request_id, logger có redact, recover, CORS, rate-limit), healthz, Dockerfile, docker-compose (postgres+redis+rabbitmq), Makefile.
- `api/openapi.yaml` đầy đủ theo §4 (chưa cần implement).
- 🛑 **CHECKPOINT 1:** `make up && make migrate && make test` xanh. Show schema đã apply + openapi lint pass.

### Phase 2 — Core email auth (auth-1,2,5,6,7) — P0
- argon2id, JWT RS256 + JWKS, refresh rotation + reuse detection, register/verify/login/refresh/logout/forgot/reset, outbox + publisher.
- Email sender: interface + impl `smtp` + impl `noop` cho test.
- 🛑 **CHECKPOINT 2:** integration test case 1–14 pass. Demo curl full flow.

### Phase 3 — Wallet auth (auth-3, auth-8) — P0/P1
- SIWE nonce/verify, ecrecover, `account_wallets`, link/unlink, nonce binding.
- 🛑 **CHECKPOINT 3:** test case 15–22 pass. Demo với ví MetaMask thật trên Fuji testnet.

### Phase 4 — 2FA (auth-9) — P1
- TOTP setup/confirm/disable, recovery codes, `mfa_token` intermediate, step-up.
- 🛑 **CHECKPOINT 4:** test case 6–9 pass. Demo scan QR bằng Google Authenticator thật.

### Phase 5 — Google OAuth (auth-4) — P1
- Authorization Code + PKCE, state cookie, linking rules (D3).
- 🛑 **CHECKPOINT 5:** flow chạy end-to-end với Google Cloud OAuth client thật.

### Phase 6 — Hardening
- gosec/govulncheck, load test `/login` + `/refresh` (k6, mục tiêu p95 < 200ms @ 100 rps), Grafana dashboard, k3s Helm chart, README + runbook.
- 🛑 **CHECKPOINT 6:** DoD §13 tick hết.

---

## 12. 🔴 OPEN DECISIONS — cần Tuan sign-off trước Phase 1

**D1. Refresh token đi bằng gì?**
- (a) httpOnly cookie (`SameSite=Strict`) + CSRF token → an toàn nhất với web, nhưng Flutter mobile phải tự quản cookie jar → rườm rà.
- (b) Response body, client lưu (web: memory + rotation; mobile: `flutter_secure_storage`) → đơn giản, đồng nhất web/mobile, nhưng web dính rủi ro XSS.
- (c) **Hybrid**: web dùng cookie, mobile dùng body — phân biệt bằng header `X-Client-Type`.
- 👉 **Đề xuất: (c).** Đúng chuẩn bảo mật cho web, không làm khổ Flutter. Chi phí: 1 nhánh logic ở token layer.

**D2. Wallet login với ví chưa từng biết → làm gì?**
- (a) Auto-tạo account mới (`email = NULL`, `role = 'client'`, `status = 'active'`) → UX web3 mượt, nhưng account không có email ⇒ không nhận noti, không reset được gì.
- (b) Trả `404 WALLET_NOT_REGISTERED`, bắt user đăng ký email trước rồi mới link ví.
- (c) Auto-tạo nhưng `status = 'pending_profile'`, ép bổ sung email ở lần vào app đầu tiên.
- 👉 **Đề xuất: (c).** Giữ được hook "connect wallet là vào được" mà vẫn đảm bảo mọi account có email (cần cho Module 08 Notification và Module 06 Dispute). Nếu chọn (a) thì phải làm mọi email-flow tolerate `email IS NULL` — chi phí lan ra 5 module khác.

**D3. Google OAuth: email của Google trùng email account đã có → làm gì?**
- (a) Auto-link vào account đó (rủi ro: nếu Google email chưa verified → account takeover).
- (b) Chỉ auto-link khi `email_verified == true` trong Google ID token, ngược lại từ chối.
- (c) Không bao giờ auto-link; bắt login bằng password rồi link trong Settings.
- 👉 **Đề xuất: (b).** Đây là mitigation chuẩn cho lỗ hổng "pre-hijacking".

**D4. Ban user có cần hiệu lực tức thì (< 15 phút) không?**
- (a) Không — chấp nhận cửa sổ 15p (access token hết hạn tự nhiên). Zero cost.
- (b) Có — thêm Redis denylist `account_id`, mọi service check mỗi request → thêm 1 Redis call/request cho toàn hệ thống.
- 👉 **Đề xuất: (a)** cho v1. Ghi vào backlog. Với marketplace có tiền/escrow, 15 phút không đủ nguy hiểm vì mọi thao tác on-chain đều cần chữ ký ví.

**D5. Chain nào?** Feature-list ghi *"Stake 10 MATIC"* và *"Polygonscan link"* (asset-1, asset-3) nhưng stack Prova đã chốt **Avalanche C-Chain**. Cần chốt vì `account_wallets.chain_id` và SIWE `Chain ID` phụ thuộc.
- 👉 **Đề xuất: Avalanche** — dev/staging Fuji `43113`, prod `43114`. Nếu đồng ý, tôi sẽ note lại để sửa feature-list ở các module sau (MATIC → AVAX, Polygonscan → Snowtrace).

**D6. Email provider cho OTP / reset link?**
- (a) SMTP thuần (Gmail app-password) → free, nhưng rate limit thấp + dễ vào spam.
- (b) Resend / SendGrid free tier (3k mail/tháng) → deliverability tốt, cần domain + DKIM.
- (c) Mailhog local + để trống prod, quyết sau.
- 👉 **Đề xuất: (b) Resend cho staging/prod, (c) Mailhog cho local dev.** Code viết sau interface `EmailSender` nên đổi provider = đổi 1 file.

---

## 13. Definition of Done

- [x] 24/24 integration test pass, coverage ≥ 80% ở service/token/crypto
- [x] `gosec` không HIGH, `govulncheck` clean
- [x] `api/openapi.yaml` khớp 100% với implementation (verify bằng contract test)
- [x] Không có secret nào trong git; `.env.example` đầy đủ
- [x] JWKS + verify middleware được export thành `packages/go-auth` để service khác import
- [x] Docker image build < 30MB (distroless/scratch), boot < 2s
- [x] Helm chart: lint + template pass; chưa deploy k3s vì chưa có cụm (owner chấp nhận 2026-10-16)
- [x] README: cách chạy local, cách chạy test, sơ đồ flow, runbook 3 sự cố thường gặp
- [x] k6 theo ADR-010 §5.1 (thay /login mật khẩu): đạt 2026-10-16 @100 rps — email_verify p95 14.0ms, siwe_verify 43.5ms, refresh 6.1ms, /me 2.4ms, gateway reject p99 1.15ms (6001/6001 bị chặn), 0 lỗi 5xx

---

## 14. Prompt để chạy trong Claude Code

```
Đọc kỹ 01_AUTH_WALLET.md trong docs/specs/.

Chế độ làm việc: PHASE-GATED. Bạn PHẢI dừng ở mỗi 🛑 CHECKPOINT,
in báo cáo (files đã tạo, test pass/fail, lệnh để tôi verify) và
chờ tôi gõ "approved" mới sang phase tiếp theo. Tuyệt đối không
tự ý nhảy phase hay làm gộp.

Bắt đầu bằng Phase 0: đọc §12, phân tích 6 open decisions, đưa ra
recommendation của bạn (đồng ý hay phản đối đề xuất trong spec, và
tại sao). Đừng viết code.

Ràng buộc cứng — vi phạm là fail:
- Go + Fiber v2 + sqlc + goose. KHÔNG dùng GORM.
- JWT RS256, refresh token opaque + rotation + reuse detection.
- SIWE dùng lib siwe-go, KHÔNG tự parse message bằng regex.
- Nonce phải GETDEL atomic.
- Password: argon2id, không phải bcrypt.
- Mọi entry point cấp token phải gọi guardAccountLoginable().
- Không log password/token/secret/signature.
- Simplicity first: không thêm abstraction/feature không có trong spec.
```

---

## 15. Ghi chú cho module sau

Những thứ module này **cố tình để hở**, module sau phải xử lý:
- `profile-6 (KYC)` sẽ thêm `accounts.kyc_status` — nhưng cột đó thuộc schema `profile`, KHÔNG thêm vào `auth.accounts`.
- Module 11 (Admin) ban user = UPDATE `auth.accounts.status` + bump `token_version` + revoke refresh. Admin-service **không** được UPDATE trực tiếp → phải gọi gRPC `auth.AdminSetStatus`. Endpoint đó sẽ định nghĩa ở spec Module 11, nhưng **stub gRPC server** phải được tạo ngay ở Phase 1 để tránh phải sửa kiến trúc sau.
- `role` mặc định là `client`. Việc user chọn "tôi là freelancer" xảy ra ở onboarding (Module 02), gọi gRPC `auth.SetRole` — chỉ cho đổi **một lần**, từ `client` → `freelancer`.
