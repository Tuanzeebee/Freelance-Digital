# FDASmart — Backend Spec: Module 02 — Profile & Portfolio

> **Đối tượng đọc:** Claude Code (implementer) + Tuan (reviewer)
> **Service:** `services/profile-service` (Go 1.22 + Fiber v2)
> **Phạm vi:** 7 features `profile-1` → `profile-7`
> **Phụ thuộc:** Module 01 (auth-service) — **đã xong**. Đọc §1 trước.
> **Version:** v1 — Draft chờ sign-off 6 open decisions ở §12
> **Nguyên tắc:** Phase-gated. Dừng ở mỗi CHECKPOINT, chờ `approved`.

---

## 0. TL;DR — Cái gì được build

| ID | Feature | Priority | Phase | Phụ thuộc ngoài |
|----|---------|----------|-------|-----------------|
| profile-1 | Xem profile cá nhân (mình) | P0 | 2 | auth |
| profile-2 | Cập nhật info (avatar/bio/skills/rate) | P0 | 2 | auth, storage |
| profile-4 | Xem profile người khác (public) | P0 | 2 | — |
| profile-5 | Skill tags (từ danh sách chuẩn) | P0 | 3 | AI matching (Module 04) |
| profile-7 | Rating & Review | P0 | 4 | escrow (Module 05) |
| profile-3 | Portfolio on-chain (NFT/assets/reviews) | P0 | 5 | asset (M03), escrow (M05), indexer |
| profile-6 | KYC (OCR + admin duyệt) | P2 | 6 | AI OCR (M04), admin (M11), storage |

**Non-goals (KHÔNG làm ở module này):**
- Không quản lý `account`/`password`/`role`/`status` — đó là auth-service. Profile chỉ *đọc* qua JWT + gRPC.
- Không tự query blockchain trong request path — portfolio đọc từ bảng đã được **indexer** (Module 13) ghi sẵn. Xem §6.
- Không tự chạy OCR — chỉ gọi AI-service (Module 04), nhận kết quả.
- Không xử lý escrow — chỉ *consume event* `escrow.completed` để mở quyền review.

---

## 1. 🔗 Ranh giới với auth-service (đọc kỹ, đây là gốc lỗi thường gặp)

```
JWT (từ auth) ─→ api-gateway verify RS256 offline ─→ profile-service
                                                        │  đọc claim: sub(account_id), role, wallet
                                                        ├─→ PostgreSQL (schema: profile)   ← service DUY NHẤT ghi
                                                        ├─→ gRPC auth.GetAccount           ← lấy email/status khi cần
                                                        ├─→ Redis (cache profile public)
                                                        └─→ RabbitMQ (pub/sub events)
```

**Quy tắc:**
1. `profile-service` **không** verify JWT lại — gateway đã làm. Nó đọc claims đã được gateway forward qua header `X-Account-Id`, `X-Account-Role`, `X-Wallet` (ký HMAC nội bộ để service không bị giả mạo header — xem D6).
2. `account_id` là **khoá ngoại logic** tới `auth.accounts.id`. Profile **không** có FK cứng cross-schema; toàn vẹn đảm bảo bằng event `auth.account.registered` (tạo profile rỗng) + `auth.account.verified`.
3. Khi cần `email` / `status` real-time (vd. KYC gửi mail) → gọi gRPC `auth.GetAccount(account_id)`. **Không** copy email sang schema profile (single source of truth).
4. `role` freelancer/client: profile đọc từ claim. Một số field chỉ áp dụng freelancer (skills, hourly_rate, portfolio) — validate theo role ở service layer.

**Consume từ auth (Phase 1 phải subscribe ngay):**
| Event | Hành động của profile-service |
|---|---|
| `auth.account.registered` | INSERT `profile.profiles` rỗng (id = account_id), tạo `username` mặc định |
| `auth.account.verified` | set `profiles.email_verified = true` (denormalized cho badge) |
| `auth.wallet.linked` | không lưu địa chỉ (auth giữ), nhưng invalidate cache portfolio |

---

## 2. Data model (PostgreSQL, schema `profile`)

> `goose` migrations, `sqlc` queries. Không GORM. PK = uuid v7, riêng `profiles.id` = `account_id` (1-1).

### 2.1 `profiles` (profile-1, profile-2, profile-4)
```sql
CREATE TABLE profile.profiles (
    id             UUID PRIMARY KEY,          -- = auth.accounts.id (1-1)
    username       CITEXT UNIQUE NOT NULL,    -- slug cho /profile/:username
    display_name   TEXT,
    avatar_url     TEXT,                      -- key trong object storage, không phải URL đầy đủ
    cover_url      TEXT,
    bio            TEXT CHECK (char_length(bio) <= 1000),
    headline       TEXT CHECK (char_length(headline) <= 160),
    country        TEXT,                      -- ISO 3166-1 alpha-2
    languages      TEXT[] NOT NULL DEFAULT '{}',
    hourly_rate    NUMERIC(12,2),             -- chỉ freelancer; đơn vị: xem D2
    rate_currency  TEXT DEFAULT 'USD',
    availability   TEXT CHECK (availability IN ('available','busy','not_available')),
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,   -- denormalized từ auth event
    kyc_status     TEXT NOT NULL DEFAULT 'none'
                   CHECK (kyc_status IN ('none','pending','approved','rejected')),
    visibility     TEXT NOT NULL DEFAULT 'public'
                   CHECK (visibility IN ('public','unlisted','private')),
    -- rating rollup (denormalized từ reviews, cập nhật bằng trigger/service)
    rating_avg     NUMERIC(3,2) NOT NULL DEFAULT 0,
    rating_count   INT NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON profile.profiles(rating_avg DESC) WHERE visibility = 'public';
```

### 2.2 `skills` + `profile_skills` (profile-5)
```sql
-- Danh mục CHUẨN, seed sẵn, admin quản lý (không cho user tự thêm free-text)
CREATE TABLE profile.skills (
    id        UUID PRIMARY KEY,
    slug      TEXT UNIQUE NOT NULL,     -- 'react', 'solidity', 'ui-ux'
    name      TEXT NOT NULL,
    category  TEXT NOT NULL,            -- 'frontend','blockchain','design',...
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE profile.profile_skills (
    profile_id UUID NOT NULL REFERENCES profile.profiles(id) ON DELETE CASCADE,
    skill_id   UUID NOT NULL REFERENCES profile.skills(id),
    level      TEXT CHECK (level IN ('beginner','intermediate','expert')),
    years      SMALLINT CHECK (years BETWEEN 0 AND 50),
    PRIMARY KEY (profile_id, skill_id)
);
CREATE INDEX ON profile.profile_skills(skill_id);   -- cho AI matching query ngược
```
> profile-5 flow ghi *"AI dùng để matching"* → AI-service (M04) query `profile_skills` qua gRPC read-only `profile.ListSkills(profile_ids)`. Không cho AI-service đọc thẳng DB.

### 2.3 `reviews` (profile-7)
```sql
CREATE TABLE profile.reviews (
    id            UUID PRIMARY KEY,
    escrow_id     UUID NOT NULL,             -- từ escrow-service; 1 escrow = tối đa 2 review (2 chiều)
    reviewer_id   UUID NOT NULL,             -- account_id người đánh giá
    reviewee_id   UUID NOT NULL,             -- account_id người được đánh giá
    role_of_reviewer TEXT NOT NULL CHECK (role_of_reviewer IN ('buyer','seller')),
    rating        SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment       TEXT CHECK (char_length(comment) <= 2000),
    is_hidden     BOOLEAN NOT NULL DEFAULT FALSE,   -- moderator ẩn review vi phạm
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (escrow_id, reviewer_id)          -- mỗi bên review 1 lần cho 1 giao dịch
);
CREATE INDEX ON profile.reviews(reviewee_id) WHERE is_hidden = FALSE;
```
**Invariant sống còn (test bắt buộc):** chỉ tạo được review nếu `escrow_id` ở trạng thái `COMPLETED` **và** `reviewer_id` thực sự là buyer hoặc seller của escrow đó. Nguồn sự thật: event `escrow.completed` (§5), KHÔNG tin client gửi lên.

### 2.4 `review_eligibility` (bảng cổng — chống review giả)
```sql
CREATE TABLE profile.review_eligibility (
    escrow_id    UUID NOT NULL,
    buyer_id     UUID NOT NULL,
    seller_id    UUID NOT NULL,
    completed_at TIMESTAMPTZ NOT NULL,
    buyer_reviewed  BOOLEAN NOT NULL DEFAULT FALSE,
    seller_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
    review_deadline TIMESTAMPTZ NOT NULL,     -- completed_at + 14 ngày (D3)
    PRIMARY KEY (escrow_id)
);
```
> Ghi bởi consumer `escrow.completed`. Endpoint tạo review check bảng này, không check gì khác.

### 2.5 `portfolio_items` (profile-3) — **materialized, ghi bởi indexer/consumer**
```sql
CREATE TABLE profile.portfolio_items (
    id           UUID PRIMARY KEY,
    profile_id   UUID NOT NULL REFERENCES profile.profiles(id) ON DELETE CASCADE,
    kind         TEXT NOT NULL CHECK (kind IN ('nft_owned','asset_sold','asset_listed')),
    asset_id     UUID,                        -- ref asset-service
    nft_contract TEXT,
    token_id     TEXT,
    title        TEXT,
    thumbnail_url TEXT,
    tx_hash      TEXT,                        -- proof on-chain
    chain_id     BIGINT,
    occurred_at  TIMESTAMPTZ,                 -- block time
    metadata     JSONB NOT NULL DEFAULT '{}',
    UNIQUE (profile_id, kind, nft_contract, token_id)
);
CREATE INDEX ON profile.portfolio_items(profile_id, occurred_at DESC);
```
> **Profile-service KHÔNG query RPC blockchain.** Bảng này được điền bởi:
> - consumer `asset.sold`, `asset.listed` (từ M03/M05)
> - indexer (M13) ghi `nft_owned` khi phát hiện Transfer event tới ví của account.
> Request `GET /profile/:username/portfolio` chỉ SELECT bảng này → nhanh, không phụ thuộc RPC uptime.

### 2.6 `kyc_submissions` (profile-6)
```sql
CREATE TABLE profile.kyc_submissions (
    id            UUID PRIMARY KEY,
    profile_id    UUID NOT NULL REFERENCES profile.profiles(id) ON DELETE CASCADE,
    doc_type      TEXT NOT NULL CHECK (doc_type IN ('cccd','cmnd','passport')),
    front_key     TEXT NOT NULL,             -- object storage key, BUCKET RIÊNG private, mã hoá
    back_key      TEXT,
    selfie_key    TEXT,
    ocr_result    JSONB,                     -- kết quả từ AI-service (đã redact số nhạy cảm khi trả client)
    ocr_confidence NUMERIC(4,3),
    status        TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','ai_passed','ai_flagged','approved','rejected')),
    reviewed_by   UUID,                      -- admin account_id
    reject_reason TEXT,
    submitted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at   TIMESTAMPTZ
);
```
> ⚠️ Đây là **PII nhạy cảm nhất hệ thống.** Ảnh CCCD lưu ở bucket riêng, mã hoá at-rest, signed URL TTL ngắn, chỉ admin có role đọc được, và **xoá ảnh sau khi duyệt xong** (giữ lại chỉ hash + trạng thái). Xem §6.4.

---

## 3. API Contract

> `api/openapi.yaml` là source of truth. Lỗi theo format §8 của Module 01 (tái sử dụng).

| Method | Path | Auth | Feature | Note |
|---|---|---|---|---|
| GET | `/v1/profiles/me` | access | profile-1 | full profile của chính mình (gồm private field) |
| PATCH | `/v1/profiles/me` | access | profile-2 | partial update; validate theo role |
| POST | `/v1/profiles/me/avatar` | access | profile-2 | multipart → resize → object storage → trả key |
| GET | `/v1/profiles/:username` | optional | profile-4 | public view; ẩn field theo `visibility` |
| GET | `/v1/profiles/:username/portfolio` | optional | profile-3 | SELECT `portfolio_items`, paginate |
| GET | `/v1/profiles/:username/reviews` | optional | profile-7 | list review công khai (is_hidden=false) |
| GET | `/v1/skills` | — | profile-5 | catalog skill chuẩn (cache 1h) |
| PUT | `/v1/profiles/me/skills` | access(freelancer) | profile-5 | set toàn bộ skills (replace) |
| GET | `/v1/profiles/me/review-eligibility` | access | profile-7 | list escrow mình được phép review |
| POST | `/v1/reviews` | access | profile-7 | body: escrow_id, rating, comment. Check eligibility. |
| GET | `/v1/profiles/me/kyc` | access | profile-6 | trạng thái KYC hiện tại |
| POST | `/v1/profiles/me/kyc` | access | profile-6 | multipart upload docs → tạo submission → gọi AI OCR async |
| GET | `/v1/username-available?u=` | — | profile-2 | check username trống |

**gRPC (internal, cho service khác gọi):**
| RPC | Caller | Mục đích |
|---|---|---|
| `profile.GetPublicProfile(account_id)` | notification, dispute | lấy display_name/avatar để render |
| `profile.ListSkills(profile_ids[])` | ai-service (M04) | matching |
| `profile.GetRatingSummary(account_id)` | asset, escrow | hiển thị rating seller trên card asset |

---

## 4. Business rules quan trọng

### 4.1 Username (profile-2, profile-4)
- Regex `^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$`, lowercase, unique, **immutable sau 1 lần đổi** (D5) hoặc cho đổi mỗi 30 ngày.
- Mặc định khi tạo từ event `auth.account.registered`: `user-{first8ofUUID}`. User đổi 1 lần ở onboarding.
- Blocklist: `admin`, `api`, `me`, `settings`, `support`,... (embed list, tránh giả mạo route).

### 4.2 Visibility (profile-4)
| `visibility` | Guest / người khác thấy | Chủ nhân thấy |
|---|---|---|
| `public` | full public fields | full |
| `unlisted` | thấy nếu có link trực tiếp, không index | full |
| `private` | 404 (giả vờ không tồn tại) | full |
Public fields = display_name, avatar, headline, bio, skills, rating, portfolio. **Không** public: email, country nếu user tắt, KYC docs, hourly_rate nếu availability=not_available (D2 tuỳ chọn).

### 4.3 Rating rollup (profile-7)
- Khi tạo/ẩn review → cập nhật `profiles.rating_avg`, `rating_count`. Làm trong **cùng transaction** với insert review (dùng `SELECT ... FOR UPDATE` trên profile row hoặc recompute bằng aggregate). Không dùng eventual consistency ở đây vì rating hiển thị ngay.
- `rating_avg` = trung bình các review `is_hidden=false`. Moderator ẩn 1 review → recompute.

### 4.4 Review gate (profile-7) — quy tắc chống gian lận
```
POST /reviews chỉ thành công khi TẤT CẢ đúng:
1. escrow_id có trong review_eligibility
2. reviewer_id (từ JWT) == buyer_id HOẶC seller_id của escrow đó
3. tương ứng buyer_reviewed / seller_reviewed == false
4. now() <= review_deadline
Ngược lại: 403 REVIEW_NOT_ELIGIBLE / 409 REVIEW_ALREADY_SUBMITTED / 410 REVIEW_WINDOW_CLOSED
```
Set `buyer_reviewed=true` (hoặc seller) trong cùng transaction với insert. Không tin bất kỳ field nào client gửi ngoài `escrow_id, rating, comment`.

### 4.5 Skills (profile-5)
- Chỉ nhận `skill_id` tồn tại trong catalog + `is_active=true`. Free-text bị từ chối (400 SKILL_UNKNOWN).
- Tối đa 20 skill/profile.
- Chỉ role `freelancer` được set skills. Client gọi → 403.

---

## 5. Events

**Consume (subscribe):**
| Routing key | Nguồn | Hành động |
|---|---|---|
| `auth.account.registered` | M01 | tạo profile rỗng |
| `auth.account.verified` | M01 | set email_verified |
| `auth.wallet.linked` | M01 | invalidate cache portfolio |
| `escrow.completed` | M05 | INSERT `review_eligibility`, INSERT `portfolio_items(asset_sold)` cho seller |
| `asset.listed` / `asset.delisted` | M03 | upsert `portfolio_items(asset_listed)` |
| `nft.transferred` | M13 indexer | upsert `portfolio_items(nft_owned)` |
| `moderation.review_hidden` | M10 | set review.is_hidden + recompute rating |
| `kyc.ocr_completed` | M04 | cập nhật ocr_result/confidence, chuyển status ai_passed/ai_flagged |
| `admin.kyc_reviewed` | M11 | set status approved/rejected + `profiles.kyc_status` |

**Publish:**
| Routing key | Payload | Consumer |
|---|---|---|
| `profile.updated` | `{account_id, changed_fields}` | search-indexer (Meilisearch) |
| `profile.kyc_submitted` | `{account_id, submission_id}` | ai-service (trigger OCR), admin queue |
| `profile.review_created` | `{reviewee_id, rating, escrow_id}` | notification |
| `profile.skills_updated` | `{account_id, skill_ids}` | ai-service (rebuild matching index) |

Dùng **transactional outbox** như Module 01. Idempotent consumer (mọi handler dùng `escrow_id`/`event_id` làm khoá dedupe — event có thể đến 2 lần).

---

## 6. Portfolio & KYC — chi tiết nhạy cảm

### 6.1 Portfolio KHÔNG query blockchain trong request
Lý do: RPC chậm + rate-limited + có thể down. Data on-chain được indexer (M13) đẩy vào `portfolio_items` qua event. Request chỉ đọc bảng local. Nếu M13 chưa xong khi làm Phase 5:
- **Stub tạm:** một cron job gọi 1 RPC `alchemy_getNFTs`/Snowtrace API mỗi 5 phút cho freelancer active, ghi vào `portfolio_items`. Đánh dấu `// TODO: thay bằng M13 indexer`. Đây là fallback, không phải kiến trúc chính thức.

### 6.2 Chain (nhất quán với Module 01 D5)
`portfolio_items.chain_id` + `tx_hash` link ra explorer. **Avalanche → Snowtrace**, không phải Polygonscan. Feature-list ghi Polygonscan là do bản nháp — xác nhận lại ở D1.

### 6.3 Avatar/cover upload (profile-2)
- Nhận multipart, max 5MB, chỉ `image/jpeg|png|webp`. Validate bằng magic bytes, không tin `Content-Type`.
- Resize server-side thành 3 size (thumb 64, md 256, lg 512), strip EXIF (chống lộ GPS), convert webp.
- Lưu object storage (MinIO/S3), DB chỉ giữ key. Trả CDN URL khi đọc.

### 6.4 KYC (profile-6) — bảo mật cấp cao nhất
```
POST /kyc:
1. Upload ảnh → BUCKET PRIVATE riêng (kyc-docs), SSE mã hoá at-rest
2. Tạo kyc_submission status=pending
3. Publish profile.kyc_submitted → AI-service OCR async (KHÔNG block request)
4. AI trả kyc.ocr_completed → status ai_passed (conf>=threshold) hoặc ai_flagged
5. Vào hàng đợi admin (M11). Admin duyệt → admin.kyc_reviewed
6. status=approved → profiles.kyc_status=approved, badge Verified
7. XOÁ ảnh gốc khỏi bucket (giữ hash + ocr_result đã redact). Retention: 0 ngày sau duyệt.
```
Bắt buộc:
- Ảnh CCCD chỉ admin role đọc được, qua signed URL TTL 60s, mỗi lần đọc ghi audit.
- OCR result trả client phải **mask** số CCCD (chỉ hiện 4 số cuối).
- Không log nội dung OCR. Không đưa ảnh KYC vào event payload — chỉ đưa key.
- Endpoint này rate limit rất chặt: 3 submission / 24h / account.

---

## 7. Test plan (định nghĩa "xong")

### Integration (testcontainers: Postgres + Redis, mock gRPC auth, mock event bus)
1. Nhận `auth.account.registered` → profile rỗng được tạo, username mặc định đúng
2. PATCH profile → field cập nhật, `profile.updated` được publish
3. Client (role=client) set skills → 403
4. Freelancer set 21 skills → 400 (max 20)
5. Set skill_id không tồn tại → 400 SKILL_UNKNOWN
6. GET profile `private` bởi người khác → 404
7. GET profile `public` → ẩn đúng field private
8. Username trùng → 409; username trong blocklist → 400
9. **Review gate:** POST review khi escrow chưa completed → 403 REVIEW_NOT_ELIGIBLE
10. Nhận `escrow.completed` → review_eligibility + portfolio_item(asset_sold) tạo
11. POST review hợp lệ → tạo được, rating_avg/count cập nhật đúng trong cùng tx
12. POST review lần 2 cùng escrow cùng người → 409 REVIEW_ALREADY_SUBMITTED
13. POST review sau deadline → 410 REVIEW_WINDOW_CLOSED
14. POST review bởi người không phải buyer/seller của escrow → 403
15. `moderation.review_hidden` → review ẩn, rating_avg recompute giảm đúng
16. Portfolio: nhận `nft.transferred` 2 lần cùng token → chỉ 1 row (idempotent UNIQUE)
17. Avatar upload file .exe đổi tên .png → 400 (magic bytes check)
18. KYC submit → status pending, ảnh vào bucket private, `profile.kyc_submitted` publish
19. `kyc.ocr_completed` conf thấp → status ai_flagged
20. `admin.kyc_reviewed` approved → kyc_status=approved, ảnh gốc bị xoá
21. GET kyc result → số CCCD bị mask
22. gRPC GetRatingSummary trả đúng avg/count

**Coverage `internal/service` ≥ 80%. `gosec`/`govulncheck` clean (KYC là bề mặt tấn công lớn).**

---

## 8. Phases & CHECKPOINT

> Dừng ở mỗi 🛑, báo cáo, chờ `approved`.

### Phase 0 — Chốt quyết định
- Trình bày recommendation cho D1–D6 §12. Không code.
- 🛑 **CHECKPOINT 0**

### Phase 1 — Skeleton + Schema + Auth integration
- Migrations (§2), sqlc, config, Fiber app + middleware (nhận `X-Account-*` header đã ký, verify HMAC nội bộ — D6), gRPC client tới auth (`GetAccount`), consumer `auth.account.*` (tạo profile rỗng), outbox, healthz, docker-compose, seed `skills` catalog.
- `api/openapi.yaml` đầy đủ.
- 🛑 **CHECKPOINT 1:** đăng ký user ở auth-service → profile rỗng tự sinh. Test case 1 pass.

### Phase 2 — Profile CRUD + public view (profile-1,2,4)
- GET/PATCH me, avatar upload+resize, GET :username với visibility, username rules.
- 🛑 **CHECKPOINT 2:** test 2,6,7,8,17 pass. Demo curl.

### Phase 3 — Skills (profile-5)
- Catalog, PUT skills, gRPC ListSkills, publish `skills_updated`.
- 🛑 **CHECKPOINT 3:** test 3,4,5 pass.

### Phase 4 — Reviews (profile-7)
- Consumer `escrow.completed` → eligibility, POST reviews + gate, rating rollup, consumer `review_hidden`.
- 🛑 **CHECKPOINT 4:** test 9–15,22 pass. **Đây là phần dễ có lỗ hổng nhất — review gate phải chặt.**

### Phase 5 — Portfolio (profile-3)
- Consumer `asset.*` + `nft.transferred`, GET portfolio, stub RPC fallback (§6.1).
- 🛑 **CHECKPOINT 5:** test 16 pass. Demo portfolio 1 freelancer có NFT thật trên Fuji.

### Phase 6 — KYC (profile-6) — P2, làm cuối
- Upload private bucket, OCR async, admin queue integration, mask + xoá ảnh.
- 🛑 **CHECKPOINT 6:** test 18–21 pass. Security review riêng cho luồng KYC.

### Phase 7 — Hardening
- gosec/govulncheck, load test, cache layer, Helm, README + runbook.
- 🛑 **CHECKPOINT 7:** DoD §13.

---

## 9. 🔴 OPEN DECISIONS — cần sign-off trước Phase 1

**D1. Chain & explorer (kế thừa D5 Module 01).** Feature-list ghi Polygonscan/MATIC nhưng stack là Avalanche. `portfolio_items.chain_id` và link explorer phụ thuộc.
- 👉 **Đề xuất: Avalanche (Fuji 43113 dev / 43114 prod), explorer = Snowtrace.** Nhất quán toàn hệ thống. Cần Tuan xác nhận 1 lần cho tất cả module.

**D2. `hourly_rate` — đơn vị & hiển thị.**
- (a) Fiat (USD) thuần — dễ hiểu, cần tỷ giá khi thanh toán bằng AVAX.
- (b) Crypto (AVAX/USDC) — khớp thanh toán on-chain nhưng UX khó với người mới.
- (c) Lưu USD, hiển thị quy đổi AVAX realtime.
- 👉 **Đề xuất: (c).** `hourly_rate` chỉ là thông tin tham khảo trên profile (thanh toán thật đi qua escrow theo giá asset), nên USD + quy đổi hiển thị là đủ.

**D3. Cửa sổ review sau khi escrow completed.**
- (a) 14 ngày (đề xuất) — đủ để user quay lại đánh giá, không để treo vô hạn.
- (b) 30 ngày. (c) Không giới hạn.
- 👉 **Đề xuất: (a) 14 ngày.** Sau đó eligibility đóng, giữ chất lượng review (đánh giá khi trải nghiệm còn tươi).

**D4. Review có công khai danh tính reviewer không?**
- (a) Hiện username reviewer — minh bạch, nhưng có thể bị trả đũa.
- (b) Ẩn danh ("Buyer verified") — bảo vệ người đánh giá.
- (c) Hiện username nhưng cho phép report review độc hại.
- 👉 **Đề xuất: (a) + (c).** Marketplace cần minh bạch; kèm cơ chế moderator ẩn review vi phạm (đã có `is_hidden`).

**D5. Username đổi được mấy lần?**
- (a) Cố định vĩnh viễn sau lần set đầu — đơn giản, không sợ mạo danh/SEO abuse.
- (b) Đổi mỗi 30 ngày, giữ lịch sử redirect.
- 👉 **Đề xuất: (b).** Linh hoạt hơn, nhưng cần bảng `username_history` + redirect 301. Nếu muốn tối giản v1 thì chọn (a).

**D6. Trust giữa gateway và profile-service (identity propagation).** Gateway verify JWT rồi forward `account_id` qua header. Làm sao profile-service tin header không bị giả (nếu ai đó gọi thẳng service, bypass gateway)?
- (a) Header ký HMAC bằng shared secret gateway↔service, service verify.
- (b) mTLS trong service mesh (Linkerd/Istio) — service chỉ nhận request từ gateway.
- (c) Profile-service tự verify JWT lại (bỏ qua tối ưu offline của gateway).
- 👉 **Đề xuất: (a) cho v1** (đơn giản, đủ an toàn khi network nội bộ), nâng lên (b) khi có service mesh. Tránh (c) vì lặp việc verify ở mọi service.

---

## 10. Definition of Done

- [ ] 22/22 integration test pass, coverage ≥ 80%
- [ ] `gosec` không HIGH, `govulncheck` clean — đặc biệt luồng KYC & upload
- [ ] `openapi.yaml` khớp implementation (contract test)
- [ ] Profile rỗng tự sinh 100% khi có account mới (không có account nào thiếu profile)
- [ ] Review gate không thể bypass (được pen-test thủ công 3 kịch bản gian lận)
- [ ] Ảnh KYC: mã hoá at-rest, xoá sau duyệt, chỉ admin đọc qua signed URL có audit
- [ ] EXIF bị strip khỏi mọi ảnh public
- [ ] gRPC `GetPublicProfile/ListSkills/GetRatingSummary` export cho service khác
- [ ] Helm deploy k3s OK; README + runbook

---

## 11. Prompt để chạy trong Claude Code

```
Đọc kỹ 02_PROFILE_PORTFOLIO.md và 01_AUTH_WALLET.md (để hiểu contract auth).

Chế độ PHASE-GATED: dừng ở mỗi 🛑 CHECKPOINT, in báo cáo (files,
test pass/fail, lệnh verify), chờ tôi gõ "approved". Không nhảy phase.

Bắt đầu Phase 0: phân tích 6 open decisions §9, đưa recommendation
của bạn. Đừng viết code.

Ràng buộc cứng — vi phạm là fail:
- Go + Fiber v2 + sqlc + goose. KHÔNG GORM.
- profile-service KHÔNG verify JWT (gateway làm) và KHÔNG query blockchain
  trong request path — portfolio đọc từ bảng materialized.
- profile.id == auth account_id (1-1), KHÔNG copy email sang schema profile.
- Review chỉ tạo được khi có trong review_eligibility (từ escrow.completed),
  không tin field client. rating rollup trong cùng transaction.
- KYC: ảnh vào bucket private mã hoá, mask số CCCD, xoá ảnh sau duyệt, không log.
- Upload validate bằng magic bytes + strip EXIF.
- Mọi event consumer idempotent (dedupe theo event_id/escrow_id).
- Simplicity first: không thêm gì ngoài spec.
```

---

## 12. Ghi chú cho module sau

Những điểm module này **cố tình để hở**:
- `portfolio_items` cần indexer (M13). Phase 5 dùng cron RPC fallback tạm — khi làm M13 phải thay và **xoá** cron stub, không để chạy song song (sẽ ghi trùng).
- `escrow.completed` payload phải chứa đủ `{escrow_id, buyer_id, seller_id, asset_id, completed_at}`. Khi viết spec Module 05, đảm bảo event này publish đúng field — nếu thiếu, review gate & portfolio vỡ. **Đây là contract giữa 2 module, ghi vào spec M05.**
- `kyc.ocr_completed` từ AI-service (M04): thống nhất schema `{submission_id, confidence, fields:{name, id_number, dob, ...}}`. Định nghĩa chính thức ở spec M04.
- Badge "Verified" hiển thị dựa trên `kyc_status=approved` + `email_verified`. Frontend đọc từ `GetPublicProfile`.
- Khi Module 11 (Admin) build KYC review queue, nó gọi gRPC `profile.AdminListKyc` / `profile.AdminReviewKyc` — chỉ admin role. Stub 2 RPC này ở Phase 6 để M11 không phải sửa kiến trúc.
