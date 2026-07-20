# Module 02 — Profile & Portfolio: Sequence Diagrams & Flow

> Tài liệu mô tả luồng chạy (runtime flow) của Module 02, đi kèm spec `02_PROFILE_PORTFOLIO.md`.
> Diagram dùng cú pháp Mermaid — GitHub/VS Code render trực tiếp.

## Kiến trúc tổng thể (nền tảng của mọi flow)

```mermaid
flowchart LR
    Client[Web / Mobile] -->|Bearer JWT| GW[API Gateway<br/>Fiber]
    GW -->|verify JWT 1 lần<br/>ký X-Internal-Signature HMAC| US[user-service<br/>handler → usecase → repo]
    US --> PG[(PostgreSQL<br/>public schema)]
    US --> RD[(Redis<br/>cache TTL 60s)]
    US -->|publish outbox| MQ[[RabbitMQ<br/>fdasmart.events]]
    MQ -->|consume idempotent| US
    US --> FS[/Disk storage<br/>media + kyc-docs/]
    M11[M11 Admin] -.->|X-Internal-Token| US
    M04[M04 AI/OCR] -.->|X-Internal-Token| US

    style GW fill:#2d3748,color:#fff
    style US fill:#2d3748,color:#fff
```

**Nguyên tắc cứng phản ánh trong mọi flow:**
- user-service **KHÔNG verify JWT** — gateway verify 1 lần rồi ký HMAC-SHA256 lên header `X-User-*` (D6). Service chỉ tin chữ ký nội bộ.
- **KHÔNG query blockchain trong request path** — portfolio chỉ đọc từ bảng đã materialize sẵn bởi consumer.
- `profile.id == accounts.id` (1-1), **không copy email** sang bảng profile.
- Mọi write đa bước dùng **transaction**; mọi event consumer **idempotent**.

---

## Flow 1 — Bootstrap profile cùng transaction với account

Không dùng consumer `auth.account.registered` như spec gốc; vì Profile nằm chung `user-service` (D0), profile row được tạo **trong cùng tx** với account ở cả 3 đường: đăng ký email, wallet auto-register, OAuth.

```mermaid
sequenceDiagram
    participant C as Client
    participant GW as Gateway
    participant AU as AuthUsecase
    participant BS as bootstrapProfile()
    participant DB as PostgreSQL

    C->>GW: POST /auth/register
    GW->>AU: (public route)
    AU->>DB: BEGIN tx
    AU->>DB: INSERT accounts
    AU->>BS: bootstrapProfile(tx, accountID)
    BS->>DB: INSERT profiles (id = accountID,<br/>username = "user-{8 hex CUỐI của uuid}")
    Note over BS,DB: dùng 8 hex CUỐI (phần random)<br/>KHÔNG phải first8 — uuid v7 chung<br/>timestamp prefix → first8 trùng
    AU->>DB: INSERT auth_outbox (account.registered)
    AU->>DB: COMMIT
    AU-->>C: 202 Accepted
```

**Điểm quan trọng:** DoD "100% account có profile" được thỏa **tự nhiên** vì cùng tx — không có cửa sổ account tồn tại mà thiếu profile. `VerifyEmail` (OTP) flip `profiles.email_verified` cũng trong cùng tx.

---

## Flow 2 — Identity propagation (Gateway HMAC → user-service)

```mermaid
sequenceDiagram
    participant C as Client
    participant GW as Gateway
    participant MW as goauth Middleware
    participant SV as user-service

    C->>GW: GET /profiles/me + Bearer JWT
    GW->>GW: StripIdentityHeaders (xóa X-User-* client gửi vào)
    GW->>GW: verify JWT RS256 (JWKS offline)
    GW->>GW: set X-User-ID / X-User-Roles / X-User-Wallet
    GW->>GW: ký X-Internal-Signature = HMAC-SHA256(<br/>id|username|roles|wallet|ts, SECRET)<br/>+ X-Internal-Timestamp
    GW->>SV: proxy request kèm header đã ký
    SV->>MW: InternalAuth
    MW->>MW: check |now - ts| ≤ 60s (chống replay)
    MW->>MW: recompute HMAC, hmac.Equal
    alt chữ ký hợp lệ
        MW->>SV: set Identity vào ctx → handler chạy
    else spoof / sai chữ ký / hết hạn
        MW-->>C: 401 UNAUTHORIZED
    end
```

**Điểm quan trọng:** timestamp nằm **trong** payload HMAC → không thể sửa riêng `X-Internal-Timestamp` để nới cửa sổ replay. Gọi thẳng user-service (bypass gateway) → không có chữ ký → 401. Route `/api/v1/internal/*` bị gateway chặn 404 tuyệt đối.

---

## Flow 3 — Xem public profile (read-through cache, chỉ cho guest)

```mermaid
sequenceDiagram
    participant V as Viewer
    participant H as ProfileHandler
    participant U as ProfileUsecase
    participant RD as Redis
    participant DB as PostgreSQL

    V->>H: GET /profiles/:username (optionalIdentity)
    H->>U: GetPublic(username, viewerID)
    alt guest (viewerID == Nil)
        U->>RD: GET pub:profile:{username}
        alt cache hit
            RD-->>U: JSON
            U-->>V: 200 (từ cache)
        else miss
            U->>DB: SELECT profile + skills
            alt visibility = private
                U-->>V: 404 (giả — không lộ tồn tại)
            else
                U->>RD: SET TTL 60s
                U-->>V: 200 (unlisted → header X-Robots-Tag: noindex)
            end
        end
    else viewer đã login
        Note over U: KHÔNG cache — owner có thể xem<br/>private của chính mình
        U->>DB: SELECT (bỏ qua Redis)
        U-->>V: 200 / 404 theo visibility
    end
```

**Điểm quan trọng:** private profile trả 404 (không phải 403) để không tiết lộ sự tồn tại. Owner đăng nhập luôn xem được profile private của mình → không cache path này. Ghi (`UpdateOwn`/`UploadAvatar`/`SetSkills`) invalidate key ngay.

---

## Flow 4 — Upload avatar (magic bytes + strip EXIF)

```mermaid
sequenceDiagram
    participant C as Client
    participant U as ProfileUsecase
    participant IM as imaging
    participant ST as Disk storage
    participant DB as PostgreSQL

    C->>U: POST /profiles/me/avatar (multipart, ≤8MB)
    U->>IM: ProcessAvatar(bytes)
    IM->>IM: http.DetectContentType (magic bytes,<br/>KHÔNG tin Content-Type header)
    alt không phải ảnh hợp lệ / bomb >8000px
        IM-->>C: 400 IMAGE_INVALID
    else
        IM->>IM: decode → center-crop vuông →<br/>resize 64/256/512 → re-encode JPEG q85<br/>(EXIF biến mất do re-encode)
        IM-->>U: 3 biến thể
        U->>ST: ghi key versioned theo unix ts
        U->>DB: SetAvatarKey + mirror sang accounts (cùng tx)
        U-->>C: 200 {3 URL}
    end
```

**Điểm quan trọng:** key gắn timestamp → tránh cache stale ở CDN/browser. Re-encode toàn bộ (không phẫu thuật metadata) đảm bảo EXIF/GPS bị loại sạch.

---

## Flow 5 — Review gate (chống gian lận đánh giá)

Review **chỉ** tạo được khi có bản ghi trong `review_eligibility` — bảng này chỉ được điền bởi event `escrow.completed` (M05), không bao giờ tin field client gửi.

```mermaid
sequenceDiagram
    participant M05 as M05 Escrow
    participant MQ as RabbitMQ
    participant RU as ReviewUsecase
    participant DB as PostgreSQL
    participant C as Buyer

    Note over M05,DB: (a) Mở quyền review khi giao dịch xong
    M05->>MQ: escrow.completed {escrow_id, buyer, seller, asset}
    MQ->>RU: HandleEscrowCompleted
    RU->>DB: INSERT review_eligibility ON CONFLICT DO NOTHING<br/>(deadline = completed_at + REVIEW_WINDOW 14d)
    RU->>DB: INSERT portfolio_items (asset_sold, seller)

    Note over C,DB: (b) Buyer gửi review
    C->>RU: POST /reviews {escrow_id, rating, comment}
    RU->>DB: SELECT eligibility FOR UPDATE
    alt không có eligibility
        RU-->>C: 403 REVIEW_NOT_ELIGIBLE
    else đã review rồi
        RU-->>C: 409 REVIEW_ALREADY_SUBMITTED
    else quá hạn (> deadline)
        RU-->>C: 410 REVIEW_WINDOW_CLOSED
    else hợp lệ
        RU->>DB: BEGIN tx
        RU->>DB: INSERT review (reviewee lấy từ eligibility,<br/>KHÔNG từ client)
        RU->>DB: mark eligibility used
        RU->>DB: RecomputeRating (rollup avg/count)
        RU->>DB: INSERT outbox profile.review_created
        RU->>DB: COMMIT
        RU-->>C: 201 Created
    end
```

**Điểm quan trọng:** `reviewee_id`, `rating_avg`, `is_hidden`… mà client cố nhét vào body đều **bị bỏ qua** — server chỉ đọc từ eligibility. Rating rollup nằm **cùng tx** với insert review. Race 5 request song song cùng escrow → đúng 1×201 + 4×409 nhờ `FOR UPDATE` + UNIQUE. `moderation.review_hidden` → ẩn review + recompute rollup.

---

## Flow 6 — Portfolio (materialize từ event, không đụng blockchain)

```mermaid
sequenceDiagram
    participant IDX as M13 Indexer / M03
    participant MQ as RabbitMQ
    participant PU as PortfolioUsecase
    participant WR as WalletRepo
    participant DB as PostgreSQL

    IDX->>MQ: nft.transferred {from_addr, to_addr, contract, token_id}
    MQ->>PU: HandleNFTTransferred
    PU->>WR: accountOf(to_addr)
    PU->>WR: accountOf(from_addr)
    Note over PU: resolve CẢ HAI trước khi ghi
    alt to là account platform
        PU->>DB: INSERT portfolio_items (nft_owned)<br/>ON CONFLICT DO NOTHING (idempotent)
    end
    alt from là account platform AND from != to
        PU->>DB: DELETE nft_owned của from
    end
    Note over PU,DB: from == to (2 ví CÙNG account,<br/>multi-wallet M01) → KHÔNG delete<br/>row vừa insert → giữ ownership
```

Consumer khác: `asset.listed` → upsert `asset_listed`; `asset.delisted` → delete; `escrow.completed` → thêm `asset_sold`.

**Điểm quan trọng:** đọc portfolio (`GET /profiles/:username/portfolio`) chỉ là `SELECT` trên bảng đã materialize — **không** gọi RPC node, đạt target latency. Địa chỉ không thuộc account nào (mint/burn/bên ngoài) bị bỏ qua, không lỗi.

---

## Flow 7 — KYC (mã hóa at-rest, mask PII, xóa ảnh sau duyệt)

```mermaid
sequenceDiagram
    participant C as Client
    participant KU as KYCUsecase
    participant ST as Private storage
    participant DB as PostgreSQL
    participant M04 as M04 OCR
    participant M11 as M11 Admin

    Note over C,DB: (1) Submit
    C->>KU: POST /profiles/me/kyc (ảnh CCCD/passport)
    KU->>DB: COUNT hôm nay ≥ 3? → 429
    KU->>KU: validate magic bytes, sha256 hash
    KU->>ST: ghi AES-256-GCM (nonce‖ciphertext)
    KU->>DB: INSERT kyc + set kyc_status=pending<br/>+ outbox profile.kyc_submitted (CHỈ keys)
    Note right of KU: KHÔNG log ảnh / số CCCD

    Note over M04,DB: (2) OCR async
    M04->>KU: kyc.ocr_completed {submission_id, confidence, fields}
    KU->>DB: confidence ≥ 0.85 ? ai_passed : ai_flagged
    Note right of KU: KHÔNG log body

    Note over C,KU: (3) Client xem lại — mask
    C->>KU: GET /profiles/me/kyc
    KU->>KU: redactOCR — id_number → "********1234"<br/>fail-closed: field không phải string → "****"
    KU-->>C: 200 (số CCCD đã mask)

    Note over M11,DB: (4) Admin duyệt
    M11->>KU: POST /internal/kyc/review (X-Internal-Token)
    KU->>DB: set status + badge verified (cùng tx)
    KU->>ST: XÓA ảnh (retention 0, kể cả khi reject)
    Note right of KU: giữ lại hash, xóa ảnh gốc
```

**Điểm quan trọng:** ảnh vào bucket **private mã hóa** (không phải /media public). Số CCCD **luôn mask** khi trả client, `redactOCR` **fail-closed** (field lạ kiểu → redact thẳng thay vì lộ). Ảnh **bị xóa** sau khi admin duyệt (đạt/không đạt đều xóa), chỉ giữ hash để audit. Mỗi lần admin đọc ảnh → audit log `kyc.image_read`, response `Cache-Control: no-store`.

---

## Bảng đối chiếu flow ↔ code

| Flow | Handler / Consumer | Usecase | File chính |
|------|-------------------|---------|-----------|
| 1. Bootstrap profile | (trong Register/OAuth/wallet) | `bootstrapProfile` | `usecase/profile_bootstrap.go` |
| 2. Identity HMAC | `goauth.InternalAuth` | — | `packages/go-auth/internal_hmac.go` |
| 3. Public profile + cache | `getPublic` | `GetPublic` | `usecase/profile_usecase.go:349` |
| 4. Upload avatar | `uploadAvatar` | `UploadAvatar` | `usecase/profile_usecase.go:567` + `imaging/avatar.go` |
| 5. Review gate | `createReview` / `HandleEscrowCompleted` | `CreateReview` | `usecase/review_usecase.go:65` |
| 6. Portfolio events | `HandleNFTTransferred` / `HandleAsset*` | `PortfolioUsecase` | `usecase/portfolio_usecase.go` |
| 7. KYC | `postKYC` / `getKYC` / `internalKYCReview` | `Submit`/`Review`/`HandleOCRCompleted` | `usecase/kyc_usecase.go` |

> Routing đầy đủ: `internal/handler/profile_handler.go:40`. Định tuyến gateway: `services/api-gateway/internal/proxy/proxy.go`.
