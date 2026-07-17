# user-service — Auth & Wallet (Module 01)

Go 1.25 + Fiber v2. Đăng nhập email (argon2id), ví SIWE (EIP-4361), 2FA TOTP,
Google OAuth (PKCE), JWT **RS256** + JWKS, refresh token opaque **rotation +
reuse detection**. Layered: `handler → usecase → repository → entity`;
events đi qua transactional outbox → RabbitMQ (`fdasmart.events`).

Spec đầy đủ: [01_AUTH_WALLET.md](./01_AUTH_WALLET.md) · API:
[api/openapi.yaml](./api/openapi.yaml) (được giữ khớp 100% bằng
`TestOpenAPIContract_RoutesMatchSpec`).

## Chạy local

```bash
# Từ repo root — Postgres, Redis, RabbitMQ, Mailhog (SMTP dev) + service
docker compose up -d postgres redis rabbitmq mailhog user-service

# Migrations (golang-migrate; KHÔNG sửa schema trực tiếp)
docker run --rm --network freelance-digital_default \
  -v ./services/user-service/migrations:/migrations migrate/migrate \
  -path=/migrations -database "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable" up
```

- Mailhog UI (xem OTP/reset mail): http://localhost:8025
- Health: `GET :8081/health` · JWKS: `GET :8081/.well-known/jwks.json`
- Env đầy đủ trong [.env.example](./.env.example). Dev không set
  `JWT_PRIVATE_KEY_PEM`/`TOTP_ENC_KEY` thì service tự sinh key ephemeral
  (log WARNING; session/2FA chết khi restart).

> ⚠️ Windows: nếu host đã có Postgres native chiếm port 5432, truy cập DB từ
> host qua bridge:
> `docker run -d --name pg-fwd --network freelance-digital_default -p 15432:5432 alpine/socat tcp-listen:5432,fork,reuseaddr tcp-connect:postgres:5432`

## Test

```bash
go test ./...                    # unit (coverage ≥80% ở usecase/token/crypto)
go vet ./... && gofmt -l .
gosec -exclude-dir=scripts ./... # security lint — 0 issue
govulncheck ./...                # 0 vulnerability

# Demo end-to-end (cần stack ở trên):
bash scripts/auth_demo.sh        # email: register→OTP→login→refresh→reuse→logout (11 bước)
go run ./scripts/wallet_demo     # SIWE với Hardhat dev keys (9 bước)
go run ./scripts/twofa_demo      # TOTP enroll→login 2 bước→recovery→disable (9 bước)
```

### Load test (k6, DoD: p95 < 200ms @ 100 rps)

```bash
go run ./scripts/loadtest_seed -n 200      # seed account loadtest*@fdasmart.local
# restart service với RATE_LIMIT_ENABLED=false (k6 bắn từ 1 IP; dev/staging only)
RATE_LIMIT_ENABLED=false docker compose up -d user-service
docker run --rm -i --network freelance-digital_default \
  -e BASE_URL=http://user-service:8081 -e RATE=100 grafana/k6 run - < scripts/k6/auth_load.js
```

Kết quả tham chiếu trên dev (Docker Desktop 16 vCPU): `/refresh` p95 **9.45ms** ✓;
`/login` bị chặn bởi chi phí argon2id spec-fixed (~93ms/op, ~35 login/s/instance)
nên **mục tiêu 100rps phải nghiệm thu trên staging ≥2 replica** — quyết định tại
[docs/decisions/2026-07-17-module01-login-p95-staging.md](../../docs/decisions/2026-07-17-module01-login-p95-staging.md).
Kit chạy trên k3s: [scripts/k6/staging/k6-job.yaml](./scripts/k6/staging/k6-job.yaml)
(seed → configmap → Job → đọc log; hướng dẫn ở đầu file).

## Sơ đồ flow chính

```
Email login:  POST /auth/login ──argon2id verify──> guardAccountLoginable()
              ├─ totp_enabled? → {mfa_required, mfa_token} → POST /auth/mfa/verify
              └─ OK → access JWT (RS256, 15m) + refresh opaque (rotation family)

Refresh:      POST /auth/refresh → token đã used? → REVOKE cả family (TOKEN_REUSED)
                                 → OK: cấp cặp mới cùng family, prev_id nối chuỗi

Wallet SIWE:  POST /auth/wallet/nonce (Redis GETDEL) → ký personal_sign
              → POST /auth/wallet/verify → ví lạ: auto-tạo account pending_profile (D2)

Services khác verify token OFFLINE qua packages/go-auth + /.well-known/jwks.json.
```

## Runbook — 3 sự cố thường gặp

### 1. Hàng loạt 401 sau khi deploy / restart
**Triệu chứng:** mọi access token bị từ chối `invalid or expired token`.
**Nguyên nhân thường gặp:** service khởi động không có `JWT_PRIVATE_KEY_PEM`
→ tự sinh key ephemeral, kid đổi, JWKS không còn khớp token cũ.
**Xử lý:** kiểm tra log boot có
`WARNING: JWT_PRIVATE_KEY_PEM not set` không; nếu có, set lại đúng PEM trong
secret rồi restart. Khi **rotate key chủ động**: đưa public key cũ vào
`JWT_PUBLIC_KEY_PEM_SECONDARY` để token 15 phút cuối vẫn verify được; client
gặp 401 chỉ cần gọi `/auth/refresh`.

### 2. User kêu "bị đăng xuất liên tục" / 401 TOKEN_REUSED
**Triệu chứng:** refresh trả `401 TOKEN_REUSED`, cả family bị revoke.
**Nguyên nhân:** (a) client retry request refresh (token là single-use — đây là
bug client, hay gặp khi FE gọi refresh song song 2 tab), hoặc (b) refresh token
thực sự bị đánh cắp và kẻ tấn công dùng trước — cơ chế hoạt động ĐÚNG.
**Xử lý:** tra `refresh_tokens` theo `family_id` (cột `used_at`, `user_agent`,
`ip`): 2 lần dùng cùng token cách nhau vài giây + cùng UA ⇒ lỗi client;
UA/IP lạ ⇒ nghi án chiếm đoạt — khuyên user đổi password (tự revoke toàn bộ
session) và kiểm tra audit log `refresh.reuse_detected`.

### 3. Không nhận được OTP / mail reset
**Triệu chứng:** register trả 202 nhưng mailbox trống.
**Chẩn đoán theo thứ tự:**
1. Log boot có `WARNING: SMTP_HOST not set — OTP/reset emails are dropped`
   → thiếu config SMTP (dev: `SMTP_HOST=mailhog`, xem mail ở :8025).
2. `docker compose logs user-service | grep "email"` — lỗi gửi SMTP sẽ được
   log (không chứa nội dung OTP).
3. Redis còn sống không? OTP lưu ở `auth:otp:*` TTL 600s — Redis down thì
   verify sẽ fail dù mail đã tới: `docker compose exec redis redis-cli ping`.
4. Email đã tồn tại → theo thiết kế anti-enumeration, hệ thống gửi **mail
   cảnh báo** thay vì OTP và vẫn trả 202 — đây không phải bug.

## Cấu trúc

```
api/openapi.yaml        # contract (test giữ khớp implementation)
migrations/             # golang-migrate, 0001→0004
internal/
  config/ crypto/ db/ email/ entity/ event/ handler/
  middleware/ oauth/ redisx/ repository/ token/ usecase/
scripts/                # auth_demo.sh, wallet_demo, twofa_demo,
                        # loadtest_seed, k6/auth_load.js
```

Deploy k3s: Helm chart tại `infrastructure/helm/user-service`
(liveness/readiness `/health`, secret ngoài git — xem NOTES.txt của chart).
