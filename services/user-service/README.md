# user-service — Auth & Wallet (Module 01) + Profile & Portfolio (Module 02)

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

---

# Module 02 — Profile & Portfolio

Spec: `02_PROFILE_PORTFOLIO.md`. Profile sống CÙNG service này (quyết định
CP0-D0): row `profiles` được tạo **cùng transaction** với `accounts` nên không
bao giờ có account thiếu profile.

## Kiến trúc nhanh

```
client ─→ api-gateway (verify JWT, ký HMAC X-User-*) ─→ user-service
                                                          ├─ profiles/skills/reviews/... (Postgres, schema public)
                                                          ├─ Redis: cache public profile (TTL 60s) + rate limit
                                                          ├─ /data/media  (avatar, serve qua /media)
                                                          ├─ /data/kyc-docs (AES-256-GCM, KHÔNG bao giờ public)
                                                          └─ RabbitMQ: outbox publish + consumer queue user-service.profile
```

- **D6**: route profile KHÔNG verify JWT — tin header `X-User-*` đã được
  gateway ký HMAC (`INTERNAL_HMAC_SECRET`). Gọi thẳng service không chữ ký → 401.
- **/internal/***: surface service-to-service (`X-Internal-Token`), gateway chặn
  từ ngoài: `profile-skills` (M04), `rating-summary` (M03/M05),
  `public-profiles` (M08/M06), `kyc/pending|review|:id/image` (M11).
- **Consume**: `escrow.completed`, `moderation.review_hidden`, `asset.listed`,
  `asset.delisted`, `nft.transferred`, `kyc.ocr_completed`, `admin.kyc_reviewed`
  — tất cả idempotent (dedupe bằng natural key), poison message drop sau 1 redelivery.
- **Publish** (outbox): `profile.updated`, `profile.skills_updated`,
  `profile.review_created`, `profile.kyc_submitted`.

## Env Module 02

| Env | Default | Ghi chú |
|---|---|---|
| `INTERNAL_HMAC_SECRET` | dev-internal-secret | PHẢI đặt ở production (refuse default), khớp gateway |
| `MEDIA_DIR` / `MEDIA_BASE_URL` | ./data/media / :8081/media | avatar store + URL public |
| `KYC_DIR` | ./data/kyc-docs | private, KHÔNG nằm sau /media |
| `KYC_ENC_KEY` | (ephemeral dev) | 32B base64; PHẢI đặt ngoài dev — mất key = mất ảnh đang chờ duyệt |
| `KYC_CONF_THRESHOLD` / `KYC_MAX_PER_DAY` | 0.85 / 3 | ngưỡng OCR, quota submit |
| `REVIEW_WINDOW` | 336h | D3: cửa sổ review sau escrow.completed |
| `NFT_FALLBACK_ENABLED` | false | §6.1 cron Glacier — XOÁ khi M13 indexer chạy, không chạy song song |

## Load test Module 02

```bash
docker run --rm --network freelance-digital_default \
  -v ./services/user-service/scripts/k6:/scripts \
  grafana/k6 run -e BASE_URL=http://api-gateway:8080 -e USERNAME=<public-username> \
  /scripts/profile_load.js     # threshold: p95 < 50ms cho profile + skills (cached)
```

## Runbook Module 02 — 3 sự cố thường gặp

### 4. Profile route trả 401 hàng loạt (qua gateway vẫn 401)
`INTERNAL_HMAC_SECRET` của gateway và user-service lệch nhau (hoặc một bên
vừa đổi secret, bên kia chưa restart). Đối chiếu env 2 container; log gateway
không có gì (nó ký được), log user-service cũng không log chi tiết chữ ký —
xác nhận bằng cách gọi thẳng service với chữ ký tự tính. Đồng bộ secret →
restart cả hai.

### 5. Review gate "mở mãi không thấy" sau khi escrow xong
`review_eligibility` trống dù escrow completed. Thứ tự chẩn đoán:
1. RabbitMQ sống? Queue `user-service.profile` có consumer?
   `docker compose exec rabbitmq rabbitmqctl list_queues name consumers messages`
2. Log user-service có `consumer: DROP escrow.completed after redelivery` →
   payload M05 thiếu field bắt buộc `{escrow_id, buyer_id, seller_id}` — sửa
   phía publisher, KHÔNG nới validation (contract spec §12).
3. Event đến trước khi service boot? Queue durable — message chờ sẵn, chỉ cần
   consumer nối lại là xử lý (idempotent, replay vô hại).

### 6. KYC: admin không mở được ảnh (404) hoặc decrypt lỗi
1. 404 sau khi đã duyệt là **đúng thiết kế** (retention 0 — ảnh bị xoá, chỉ còn
   `doc_hashes`).
2. Decrypt lỗi trên submission đang chờ: `KYC_ENC_KEY` đã đổi/restart với key
   ephemeral (log boot có `WARNING: KYC_ENC_KEY not set`). Ảnh cũ không cứu
   được — yêu cầu user submit lại (quota 3/24h tính theo DB).
3. Mọi lần đọc ảnh có audit: `SELECT * FROM audit_logs WHERE action='kyc.image_read'`.

## Cấu trúc

```
api/openapi.yaml        # contract (test giữ khớp implementation 2 chiều)
migrations/             # golang-migrate, 0001→0006
internal/
  config/ crypto/ db/ email/ entity/ event/ handler/ imaging/
  middleware/ nftsync/ oauth/ redisx/ repository/ storage/ token/ usecase/
scripts/                # auth_demo.sh, wallet_demo, twofa_demo,
                        # loadtest_seed, k6/auth_load.js, k6/profile_load.js
```

Deploy k3s: Helm chart tại `infrastructure/helm/user-service` (PVC media + kyc;
secret cần thêm `INTERNAL_HMAC_SECRET`, `KYC_ENC_KEY`)
(liveness/readiness `/health`, secret ngoài git — xem NOTES.txt của chart).
