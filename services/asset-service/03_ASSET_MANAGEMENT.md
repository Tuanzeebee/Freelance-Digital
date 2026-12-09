# Prova — Backend Spec: Module 03 — Asset Management (v2)

> **Đối tượng đọc:** Claude Code (implementer) + Tuan (reviewer)
> **Service:** `services/asset-service` (Go 1.26 toolchain, `go 1.25` + Fiber v2) — 2 binary: `asset-service` (HTTP + consumer) và `asset-worker` (pipeline, outbox, search-sync, cron)
> **Phạm vi:** 10 features `asset-1` → `asset-10` + frontend marketplace
> **Quyết định kiến trúc:** [ADR-003](../../docs/decisions/003-asset-management-v2.md) (thay thế các giả định của v1). Nền: [ADR-001](../../docs/decisions/001-code-ownership-detection-pipeline.md), [ADR-002](../../docs/decisions/002-module3-execution-roadmap.md), [Ke_hoach M19–M21](../../docs/research/Ke_hoach_thuc_thi_M19_M20_M21_Dual_Rail_Checkout.md).
> **Phụ thuộc đã có:** M01 Auth (JWT, SIWE, `account_wallets`), M02 Profile (consumer `asset.listed/delisted`), ai-service similarity (`asset.uploaded → detection.completed`), `AssetRegistry.sol` (đã deploy Fuji).
> **Version:** v2 — 2026-09-27. Thay thế v1 (bản "FDASmart"), bản gốc giữ tại [03_ASSET_MANAGEMENT.v1.md](03_ASSET_MANAGEMENT.v1.md).
> **Nguyên tắc:** Phase-gated. Dừng ở mỗi 🛑 CHECKPOINT, chờ `approved`.

---

## 0. TL;DR

| ID | Feature | Priority | Phase |
|----|---------|----------|-------|
| asset-1 | Upload ZIP → kiểm định (hash, ClamAV, AI similarity) → seller tự ký `register()` on-chain | P0 | 3 + 4 |
| asset-2 | Danh sách marketplace (chỉ `LISTED`, cursor, cache Redis) | P0 | 5 |
| asset-3 | Chi tiết asset (info + preview + provenance on-chain + explorer link) | P0 | 5 |
| asset-4 | Tìm kiếm & filter (Meilisearch) | P0 | 5 |
| asset-5 | Cập nhật metadata + giá VND/AVAX (không đổi file/hash) | P0 | 5 |
| asset-6 | Niêm yết / hủy niêm yết (`sale_status`, off-chain) | P0 | 5 |
| asset-7 | Preview an toàn (cây thư mục + README, không lộ source) | P1 | 3 |
| asset-8 | Xác minh ownership (projection + FE tự đọc chain) | P0 | 6 |
| asset-9 | Analytics cho seller | P1 | 6 |
| asset-10 | Phiên bản mới của asset của chính mình (`parent_asset_id`) | P2 | 6 |

**Non-goals (KHÔNG làm ở module này):**
- Thanh toán, order, escrow → M19–M21 (payment-service). Asset-service chỉ **phát** `asset.listed/...` và **nghe** `payment.completed` để cấp quyền tải.
- Stake / slash / ERC-721 license NFT → không có trong contract hiện tại, không thêm ở đây (ADR-003 §3).
- Freeze/slash do dispute → Module Dispute.
- Chạy model AI → ai-service. Asset-service chỉ phát `asset.uploaded` và nghe `detection.completed`.
- Ký hay gửi transaction thay seller → **không bao giờ**. blockchain-service chỉ ký *attestation* (§4).
- Media ngoài ZIP (ảnh, video, audio, 3D) → future work (scope-decision).
- gRPC → không (ADR-003 Q6).

---

## 1. Ai là source of truth?

| Dữ liệu | Source of truth | DB asset-service |
|---|---|---|
| Asset đã đăng ký, `assetId`, `contentHash`, owner, trạng thái ACTIVE/DISPUTED/REVOKED | **`AssetRegistry` (Fuji)** | Projection, cập nhật từ receipt đã verify |
| Pipeline kiểm định (PENDING → PASSED/HOLD/REJECTED), lý do | **DB asset-service** | Source of truth |
| Title, description, category, tags, license | **DB asset-service** | Source of truth |
| Giá `price_vnd`, `price_avax_wei`, `sale_status` | **DB asset-service** (Ke_hoach §7.1) | Source of truth; payment-service giữ projection qua event |
| File gốc | **MinIO bucket `asset-originals`** (mã hoá envelope) | Chỉ giữ key + DEK đã mã hoá |
| Preview (tree + README) | DB `preview JSONB` | Source of truth |
| Quyền tải của buyer | DB `entitlements` (từ `payment.completed`) | Source of truth |
| Views, clicks | Redis (realtime) → DB `asset_stats_daily` | Source of truth |

**Hệ quả bắt buộc:**
1. `REGISTERED` chỉ được set khi blockchain-service đã **xác minh receipt** (đúng contract, đúng `assetId`, owner == `seller_wallet`) và phát `registry.confirmed`. Client gửi `tx_hash` chỉ là gợi ý.
2. Chỉ asset `REGISTERED` mới được `LISTED`.
3. Backend không có private key của user; khoá registrar chỉ dùng ký attestation.

```
Seller ─POST /assets──────────────▶ DRAFT + presigned multipart (MinIO asset-staging)
Seller ─PUT parts─────────────────▶ MinIO
Seller ─POST /:id/upload-complete─▶ PENDING ──▶ asset-worker: hash · guards · ClamAV · preview · dup
                                                 └─▶ DETECTING ─ asset.uploaded{bundle_url} ─▶ ai-service
ai-service ─ detection.completed ─▶ asset-service: PASSED | HOLD | REJECTED | FAILED
                                   └─ PASSED: mã hoá → asset-originals, xoá staging
asset-service ─ registry.attestation_requested ─▶ blockchain-service: ký RegisterAttestation ─ registry.attestation_issued ─▶ asset-service
Seller ─GET /:id/register-params─▶ {contract, args, attestation}
Seller ví ─register(...)──────────▶ AssetRegistry (Fuji)
Seller ─POST /:id/register-tx─────▶ REGISTERING ─ registry.tx_submitted ─▶ blockchain-service (verify receipt)
blockchain-service ─ registry.confirmed ─▶ asset-service: REGISTERED
Seller ─PATCH giá · POST /:id/list─▶ sale_status LISTED ─ outbox asset.listed (fdasmart.events) ─▶ user-service, payment-service
asset-worker ─ search-sync ─▶ Meilisearch
```

---

## 2. Ranh giới service & phụ thuộc

```
api-gateway ─▶ asset-service (HTTP; identity X-User-* ký HMAC, verify bằng goauth.InternalAuth)
                 ├─▶ PostgreSQL (bảng assets & phụ, chỉ asset-service ghi)
                 ├─▶ Redis     (cache list/detail, analytics counter, download token)
                 ├─▶ MinIO     (asset-staging: private, TTL 24h · asset-originals: private, ciphertext)
                 ├─▶ Meilisearch (index `assets`, chỉ asset-worker ghi)
                 ├─▶ ClamAV (clamd TCP, chỉ asset-worker)
                 └─▶ RabbitMQ  (asset.events: pipeline kỹ thuật · fdasmart.events: nghiệp vụ qua outbox)
asset-worker   ─▶ upload pipeline, outbox publisher, search-sync, cron dọn dẹp, analytics rollup
```

**Quy tắc:**
1. **Không** gọi RPC blockchain trong asset-service (kể cả verify ownership — FE tự đọc chain, §8.3).
2. **Không** gọi HTTP/gRPC sang service khác. Chỉ Gateway (vào) và RabbitMQ (ra/vào).
3. File lớn không đi qua Go HTTP handler: client upload thẳng MinIO bằng presigned multipart.
4. Chỉ role `FREELANCER` hoặc `BOTH` được tạo/sửa/niêm yết asset. Tạo asset yêu cầu `X-User-Wallet` (JWT có wallet claim sau SIWE) — thiếu → `400 WALLET_REQUIRED`.
5. Identity **chỉ** lấy từ `goauth.IdentityFromContext(c)`; không đọc header thô.

---

## 3. Data model (PostgreSQL)

> golang-migrate (`migrations/NNNN_*.up/down.sql`), query bằng **sqlc** (pgx/v5). Bảng version riêng: `x-migrations-table=asset_service_schema_migrations`. Không FK sang bảng service khác. Địa chỉ ví lowercase. Tiền: `BIGINT` (VND) / `NUMERIC(78,0)` (wei), cấm float.

### 3.1 `assets` (mở rộng bảng hiện có — migration `0003_asset_management`)
Cột đã có (0001/0002): `id, owner_id, content_hash CHAR(64) UNIQUE, cid, title, status, version, parent_hash, size_bytes, file_count, created_at, updated_at, deleted_at, detection_verdict, detection_level, detection_report JSONB, tx_hash, onchain_asset_id, registered_at`.

Thêm:
```sql
ALTER TABLE assets
  ALTER COLUMN content_hash DROP NOT NULL,                    -- DRAFT chưa có hash
  ADD COLUMN seller_wallet   VARCHAR(42),                     -- snapshot X-User-Wallet lúc tạo
  ADD COLUMN description     TEXT CHECK (char_length(description) <= 5000),
  ADD COLUMN category        VARCHAR(64),
  ADD COLUMN asset_type      VARCHAR(20) CHECK (asset_type IN ('source_code','template_web','mobile_app','workflow')),
  ADD COLUMN tags            TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN license         VARCHAR(20) NOT NULL DEFAULT 'personal'
                             CHECK (license IN ('personal','commercial','extended')),
  ADD COLUMN price_vnd       BIGINT CHECK (price_vnd IS NULL OR price_vnd > 0),
  ADD COLUMN price_avax_wei  NUMERIC(78,0) CHECK (price_avax_wei IS NULL OR price_avax_wei > 0),
  ADD COLUMN sale_status     VARCHAR(16) NOT NULL DEFAULT 'DRAFT'
                             CHECK (sale_status IN ('DRAFT','LISTED','PAUSED')),
  ADD COLUMN listed_at       TIMESTAMPTZ,
  ADD COLUMN status_reason   TEXT,
  ADD COLUMN staging_key     TEXT,
  ADD COLUMN original_key    TEXT,
  ADD COLUMN dek_encrypted   BYTEA,
  ADD COLUMN preview         JSONB,
  ADD COLUMN parent_asset_id UUID REFERENCES assets(id),
  ADD COLUMN attestation     JSONB,                           -- {nonce, deadline, signature, fingerprint_root, salt}
  ADD CONSTRAINT listed_requires_registered
      CHECK (sale_status <> 'LISTED' OR (status = 'REGISTERED' AND price_vnd IS NOT NULL AND price_avax_wei IS NOT NULL));
-- status CHECK mở rộng: + 'DRAFT','UPLOAD_FAILED','ABANDONED'
CREATE INDEX idx_assets_listed ON assets(listed_at DESC, id DESC) WHERE sale_status = 'LISTED' AND deleted_at IS NULL;
CREATE INDEX idx_assets_owner_created ON assets(owner_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_assets_tags ON assets USING GIN (tags);
CREATE INDEX idx_assets_parent ON assets(parent_asset_id) WHERE parent_asset_id IS NOT NULL;
```
`content_hash UNIQUE` giữ nguyên (NULL không đụng unique). Asset `REJECTED/UPLOAD_FAILED/ABANDONED` bị **soft delete** để giải phóng hash? → **Không**: giữ hash để chặn upload lại bản đã bị từ chối; seller khác upload trùng vẫn nhận 409 kèm lý do.

### 3.2 State machine `status`
Một hàm `transition(ctx, tx, asset, to, cause)` với bảng cạnh cố định; cạnh không hợp lệ → `ErrInvalidTransition`, không ghi. Mỗi cạnh chạy trong DB transaction, dùng `UPDATE ... WHERE id=$1 AND status=$from` (compare-and-set) và ghi `asset_status_history`.

```
DRAFT        ─upload-complete──────────────▶ PENDING
DRAFT        ─24h / seller huỷ─────────────▶ ABANDONED          [terminal]
PENDING      ─worker OK────────────────────▶ DETECTING
PENDING      ─hash lệch / zip lỗi / virus──▶ UPLOAD_FAILED      [terminal]
PENDING      ─trùng hash seller khác───────▶ REJECTED           [terminal, reason DUPLICATE_EXACT]
DETECTING    ─PASS | REGISTER_FLAGGED──────▶ PASSED
DETECTING    ─PENDING_REVIEW | NEW_VERSION─▶ HOLD
DETECTING    ─REJECT | SELF_DUPLICATE──────▶ REJECTED           [terminal]
DETECTING    ─ERROR────────────────────────▶ FAILED
FAILED       ─retry (worker/admin)─────────▶ DETECTING
HOLD         ─moderator duyệt──────────────▶ PASSED
HOLD         ─moderator từ chối────────────▶ REJECTED
PASSED       ─seller gửi tx_hash───────────▶ REGISTERING
PASSED       ─7 ngày không đăng ký / huỷ───▶ ABANDONED
REGISTERING  ─registry.confirmed OK────────▶ REGISTERED
REGISTERING  ─revert / sai tx / timeout 30'▶ PASSED             (cho thử lại)
```
Map verdict ai-service (`app/similarity/detection/policy.py`) đủ 8 giá trị như trên (`NOT_COVERED` = không so được file nào, đi tiếp như `PASS` nhưng không được gọi là đã kiểm). `REGISTER_FLAGGED` → `PASSED`; cờ hiện ở `GET /assets/:id/verification` (`attention`), `detection_level` không còn trả ra API.

`sale_status` độc lập: `DRAFT → LISTED ⇄ PAUSED`; chỉ khi `status = REGISTERED` (CHECK constraint + usecase).

### 3.3 Bảng phụ (cùng migration 0003)
```sql
CREATE TABLE asset_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES assets(id),
  from_status VARCHAR(20), to_status VARCHAR(20) NOT NULL,
  cause VARCHAR(40) NOT NULL,          -- 'user','worker','ai','chain','moderator','cron'
  detail TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE INDEX ON asset_status_history(asset_id, created_at);

CREATE TABLE asset_categories (slug VARCHAR(64) PRIMARY KEY, name_vi TEXT NOT NULL, name_en TEXT NOT NULL,
  parent_slug VARCHAR(64) REFERENCES asset_categories(slug), is_active BOOLEAN NOT NULL DEFAULT TRUE);
-- seed: web-app, dashboard-admin, landing-page, ecommerce, mobile-app, api-backend, smart-contract, automation-workflow, ui-kit, other

CREATE TABLE upload_sessions (
  asset_id UUID PRIMARY KEY REFERENCES assets(id),
  s3_upload_id TEXT NOT NULL, object_key TEXT NOT NULL,
  declared_size BIGINT NOT NULL, declared_sha256 CHAR(64),
  expires_at TIMESTAMPTZ NOT NULL, completed_at TIMESTAMPTZ);

CREATE TABLE asset_outbox (             -- mẫu user-service auth_outbox
  id UUID PRIMARY KEY, exchange VARCHAR(40) NOT NULL, routing_key VARCHAR(80) NOT NULL,
  payload JSONB NOT NULL, attempts INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), published_at TIMESTAMPTZ);
CREATE INDEX ON asset_outbox(created_at) WHERE published_at IS NULL;

CREATE TABLE processed_events (consumer VARCHAR(40), event_id VARCHAR(100), processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (consumer, event_id));

CREATE TABLE entitlements (
  asset_id UUID NOT NULL REFERENCES assets(id), account_id UUID NOT NULL, order_id UUID NOT NULL UNIQUE,
  asset_version INT NOT NULL, granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (asset_id, account_id, order_id));
CREATE INDEX ON entitlements(account_id);

CREATE TABLE asset_download_audit (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), asset_id UUID NOT NULL,
  account_id UUID NOT NULL, reason VARCHAR(20) NOT NULL, ip INET, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());

CREATE TABLE asset_stats_daily (
  asset_id UUID NOT NULL REFERENCES assets(id), day DATE NOT NULL,
  views INT NOT NULL DEFAULT 0, unique_viewers INT NOT NULL DEFAULT 0,
  preview_clicks INT NOT NULL DEFAULT 0, buy_clicks INT NOT NULL DEFAULT 0,
  sales INT NOT NULL DEFAULT 0, revenue_vnd BIGINT NOT NULL DEFAULT 0,
  revenue_wei NUMERIC(78,0) NOT NULL DEFAULT 0, PRIMARY KEY (asset_id, day));
```

---

## 4. Hợp đồng on-chain (contract hiện có, KHÔNG sửa)

`contracts/contracts/AssetRegistry.sol` (Fuji 43113), EIP-712 domain `("AssetRegistry","1", chainId, contract)`:

```solidity
function register(bytes32 assetId, address owner, bytes32 contentHash, bytes32 fingerprintRoot,
                  string cid, bytes32 salt, uint256 nonce, uint256 deadline, bytes attestation) external;
// assetId == keccak256(abi.encodePacked(contentHash, owner)), contentHash chưa từng dùng,
// msg.sender có REGISTRAR_ROLE HOẶC attestation do registrar ký:
// RegisterAttestation(bytes32 assetId,address owner,bytes32 contentHash,bytes32 fingerprintRoot,bytes32 cidHash,uint256 nonce,uint256 deadline)
function verifyOwnership(bytes32 assetId, bytes32 contentHash) view returns (address owner, uint64 since);
function getAsset(bytes32 assetId) view returns (Asset);
event AssetRegistered(bytes32 indexed assetId, address indexed owner, bytes32 contentHash, string cid);
event AssetTransferred(bytes32 indexed assetId, address indexed from, address indexed to);
event AssetStatusChanged(bytes32 indexed assetId, Status status);
```

Tham số v2: `owner = seller_wallet`, `contentHash = 0x<content_hash>`, `fingerprintRoot = 0x0` (dành cho ai-service sau), `cid = ""` (file gốc không lên IPFS công khai), `salt = 0x0` (commit on-chain là tuỳ chọn, chưa dùng), `nonce` ngẫu nhiên 256-bit, `deadline = now + 30 phút`.

Contract đã chặn trùng `contentHash` toàn cục → lớp chặn trùng cuối cùng kể cả khi backend bị bypass.

---

## 5. Events

### 5.1 Pipeline kỹ thuật — exchange `asset.events` (giữ nguyên tên, mở rộng payload)
| Routing key | Producer → Consumer | Payload |
|---|---|---|
| `asset.process` | asset-service → asset-worker (queue `asset-worker.jobs`) | `{event_id, asset_id}` — sau upload-complete |
| `asset.finalize` | asset-service → asset-worker | `{event_id, asset_id}` — sau detection PASSED/HOLD/REJECTED (FAILED giữ staging để retry) |
| `asset.uploaded` | asset-worker → ai-service | `{event_id, asset_id, owner_id, seller_wallet, content_hash, bundle_url, parent_asset_id?}` — `bundle_url` = presigned GET 15 phút vào `asset-staging` |
| `detection.completed` | ai-service → asset-service, blockchain-service, notification | *không đổi* (xem `consumer.py`) |
| `registry.attestation_requested` | asset-service → blockchain-service | `{event_id, asset_id, owner_id, seller_wallet, content_hash}` (phát khi vào PASSED và khi attestation hết hạn) |
| `registry.attestation_issued` | blockchain-service → asset-service | `{event_id, asset_id, chain_id, contract, asset_id_onchain, owner, content_hash, fingerprint_root, cid, salt, nonce, deadline, signature}` |
| `registry.tx_submitted` | asset-service → blockchain-service | `{event_id, asset_id, owner_id, seller_wallet, content_hash, tx_hash}` — blockchain-service tự tính `assetId = keccak256(contentHash‖seller_wallet)`, không tin giá trị từ client |
| `registry.confirmed` | blockchain-service → asset-service, notification | *không đổi*: `{asset_id, owner_id, content_hash, verdict, onchain_asset_id, onchain_owner, tx_hash, block_number, error?}` |

blockchain-service: **bỏ** consumer `detection.completed`; chỉ nghe `registry.attestation_requested` (ký, không gửi tx) và `registry.tx_submitted` (verify). asset-service là bên điều phối (ADR-001 §2.5) nên ai-service không cần chuyển tiếp `seller_wallet`.

### 5.2 Nghiệp vụ — exchange `fdasmart.events`, qua `asset_outbox` (cùng transaction với thay đổi DB)
| Routing key | Payload | Consumer |
|---|---|---|
| `asset.listed` | `{event_id, schema_version:1, asset_id, seller_id, title, thumbnail_url:null, asset_version, price_vnd, price_avax_wei, occurred_at, at}` | user-service portfolio (đã có), payment-service offer projection |
| `asset.delisted` | `{event_id, schema_version, asset_id, seller_id, asset_version, occurred_at, at}` | user-service, payment-service |
| `asset.price_changed` | như `asset.listed` | payment-service |
| `asset.updated` | `{event_id, asset_id, changed_fields[], occurred_at}` | (search-sync nội bộ) |

`price_avax_wei` là **string** trong JSON. `at` giữ để tương thích `AssetListedEvent` của user-service.

### 5.3 Consume
| Exchange / key | Hành động | Idempotency |
|---|---|---|
| `asset.events` / `detection.completed` | DETECTING → PASSED/HOLD/REJECTED/FAILED; PASSED → job mã hoá | CAS trạng thái + `processed_events` |
| `asset.events` / `registry.attestation_issued` | lưu `attestation` nếu asset còn PASSED và owner khớp | `processed_events` |
| `asset.events` / `registry.confirmed` | REGISTERING → REGISTERED (hoặc → PASSED khi `error`) | CAS |
| `fdasmart.events` / `payment.completed` | insert `entitlements`, tăng sales/revenue | `UNIQUE(order_id)` |
| `fdasmart.events` / `moderation.asset_review_decided` | HOLD → PASSED/REJECTED | CAS — *chưa làm*: chưa có moderation-service; hiện quyết định qua HTTP `POST /moderation/assets/:id/decision` (MODERATOR/ADMIN). Thêm consumer khi service đó ra đời. |

Handler trả lỗi bọc `queue.ErrPermanent` (payload hỏng, cạnh không hợp lệ, event trùng/lệch thứ tự) → log + ack. Lỗi tạm thời → requeue 1 lần; lần giao lại vẫn lỗi → publish vào queue `asset-service.dlq` (kèm header exchange/routing key/lỗi gốc) rồi ack. DLQ publish tường minh thay vì `x-dead-letter-exchange` để không phải khai báo lại queue durable đang có.

---

## 6. Luồng on-chain chi tiết (asset-1 phần 2)

1. `detection.completed` PASS → asset-service chuyển PASSED + outbox `registry.attestation_requested` (cùng transaction) → blockchain-service ký → `registry.attestation_issued` → asset-service lưu `attestation`.
2. `GET /api/v1/assets/:id/register-params` (owner, status `PASSED`):
   - attestation còn ≥ 2 phút → `200`:
     ```json
     { "chain_id": 43113, "contract": "0x…", "function": "register",
       "args": { "assetId": "0x…", "owner": "0x<seller_wallet>", "contentHash": "0x…",
                 "fingerprintRoot": "0x00…", "cid": "", "salt": "0x00…",
                 "nonce": "123…", "deadline": "1759…", "attestation": "0x…" },
       "expected_signer": "0x<seller_wallet>", "explorer_base": "https://testnet.snowtrace.io" }
     ```
   - chưa có / sắp hết hạn → outbox `registry.attestation_requested`, `202 {retry_after: 3}`.
3. Frontend (wagmi `useWriteContract`) gửi đúng args; kiểm chain = 43113 và ví đang kết nối == `expected_signer` trước khi ký.
4. `POST /api/v1/assets/:id/register-tx {tx_hash}` → validate `^0x[0-9a-f]{64}$` → PASSED → REGISTERING, lưu `tx_hash`, outbox `registry.tx_submitted`. Gửi lại cùng hash → `202` idempotent; hash khác khi đang REGISTERING → `409`.
5. blockchain-service: `WaitMined` (timeout 30 phút, retry RPC 3 lần backoff) → verify `receipt.status==1`, `receipt.To == contract`, log `AssetRegistered` có `assetId` đúng, `owner == seller_wallet`, `contentHash` đúng → `registry.confirmed`. Sai bất kỳ → `registry.confirmed{error}` → asset về PASSED + `status_reason`.
6. Tx của người khác đăng ký hộ với đúng attestation vẫn hợp lệ (owner vẫn là seller, không ai chiếm được).
7. Timeout 30 phút do **blockchain-service** giữ (poll receipt 3s, lỗi RPC chỉ log + poll tiếp) → `registry.confirmed{error: TX_TIMEOUT}`. Nếu tx vẫn được mine sau đó: seller gửi lại đúng `tx_hash` cũ → verify thành công → REGISTERED (xin attestation mới sẽ revert `AssetAlreadyExists`). Tắt service giữa chừng → requeue, không báo lỗi giả.
8. Mã lỗi `status_reason` khi về PASSED: `REGISTRATION_FAILED: TX_REVERTED | WRONG_CONTRACT | NOT_THIS_ASSET | TX_TIMEOUT`.

---

## 7. Upload pipeline (asset-1 phần 1, asset-7)

### 7.1 Luồng
```
1. POST /api/v1/assets
   {title, description, category, asset_type, tags[], license, file_name, file_size, sha256?, parent_asset_id?}
   → validate (file_name *.zip, 1 ≤ file_size ≤ MAX_UPLOAD_BYTES=500MB, category tồn tại, tags ≤ 10 × 32 ký tự)
   → DRAFT + upload_session + CreateMultipartUpload (asset-staging/{asset_id}/bundle.zip)
   → 201 {asset, upload: {part_size: 16MB, parts:[{n, url}], expires_at}}
2. Client PUT từng part thẳng MinIO (URL presigned 1h)
3. POST /api/v1/assets/:id/upload-complete {parts:[{n, etag}]}
   → CompleteMultipartUpload → kiểm size thật == declared → DRAFT → PENDING → enqueue job
4. asset-worker `asset.process` (idempotent theo bước, retry 5× backoff 2s→60s; hết lượt → requeue 1 lần → `asset-service.dlq`, asset **giữ PENDING** (fail closed) và sweep 24h đưa về UPLOAD_FAILED "TIMEOUT"; không bao giờ tự PASS):
   a. Mở object bằng io.ReaderAt (range GET) → zip guards (magic PK, traversal, member ≤ 10MB, ≤ 2000 file, tổng giải nén ≤ 500MB, tỉ lệ nén ≤ 100) — tái dùng usecase/zip.go
   b. Canonical content hash (thuật toán zip.go hiện tại) — so sha256 client (nếu có) chỉ là checksum tải lên
   c. Dup (pipeline bất đồng bộ nên không "trả asset cũ" được): cùng owner → REJECTED `DUPLICATE_SELF: <asset_id cũ>`; khác owner → REJECTED `DUPLICATE_EXACT: <asset_id cũ>` (bằng chứng theo ADR-002 §2.2a; FE dẫn sang asset cũ)
   d. ClamAV INSTREAM toàn file; FOUND → UPLOAD_FAILED "MALWARE" + log cảnh báo; clamd lỗi → retry (fail closed)
   e. Preview: {tree:[{path,size}] ≤ 2000, readme: {path, text ≤ 20KB}, languages:{ext:count}, file_count, size_bytes}
   f. PENDING → DETECTING + outbox asset.uploaded{bundle_url}
5. detection.completed → PASSED/HOLD/REJECTED kèm job `asset.finalize` (outbox): PASSED/HOLD → mã hoá envelope → asset-originals/{asset_id}/{version}-{rand8}.bin (key riêng mỗi lần thử để redelivery không ghi đè bản đã seal), xoá staging
   REJECTED / UPLOAD_FAILED → xoá staging
```

### 7.2 Mã hoá file gốc (envelope)
- Mỗi asset 1 DEK 32 byte ngẫu nhiên → AES-256-GCM theo chunk 64KB; nonce = prefix ngẫu nhiên 4B ‖ counter 8B; AAD = `asset_id ‖ chunk_index ‖ is_last` (chống cắt/đổi thứ tự chunk).
- DEK mã hoá bằng KEK (`ASSET_KEK` base64 32B cho dev; Vault Transit cho prod) → `dek_encrypted`. Có `kek_id` trong header để xoay KEK.
- Chỉ stdlib `crypto/aes`, `crypto/cipher`.

### 7.3 Preview (asset-7)
Chỉ cây thư mục + README đã cắt + thống kê ngôn ngữ. Không trả nội dung source. README render ở frontend dạng text/markdown an toàn (không `dangerouslySetInnerHTML`). Mục tiêu: **đủ để đánh giá, không đủ để dùng thay bản gốc**.

---

## 8. API Contract

> Base `/api/v1`, qua API Gateway. Envelope chuẩn `{success, data, error:{code,message,details?}, meta:{timestamp, request_id}}`. `openapi.yaml` ở `services/asset-service/api/openapi.yaml` là source of truth (viết ở Phase 1).

### 8.1 HTTP
| Method | Path | Auth | Feature | Note |
|---|---|---|---|---|
| POST | `/assets` | FREELANCER/BOTH + wallet | asset-1 | tạo DRAFT + presigned; rate limit 20/giờ |
| POST | `/assets/:id/upload-complete` | owner | asset-1 | |
| DELETE | `/assets/:id` | owner | asset-1 | chỉ trước REGISTERING (soft delete + dọn object) |
| GET | `/assets/:id/register-params` | owner | asset-1 | 200 hoặc 202 |
| POST | `/assets/:id/register-tx` | owner | asset-1 | `{tx_hash}` → 202 |
| GET | `/assets` | public | asset-2 | chỉ LISTED; `?cursor&limit≤48&sort=newest|price_asc|price_desc|popular&category&asset_type` |
| GET | `/assets/search` | public | asset-4 | `?q&category&asset_type&min_vnd&max_vnd&sort&page` (Meili) |
| GET | `/assets/:id` | optional | asset-3 | public chỉ LISTED (khác → 404); owner thấy mọi field |
| GET | `/categories` | public | asset-2 | cache 1h |
| PATCH | `/assets/:id` | owner | asset-5 | title/description/category/tags/license/price_vnd/price_avax_wei; `If-Match` bắt buộc → 412 nếu lệch; field khác → 400 |
| POST | `/assets/:id/list` | owner | asset-6 | cần REGISTERED + đủ 2 giá → 409 `ASSET_NOT_REGISTERED` / `PRICE_REQUIRED` |
| POST | `/assets/:id/unlist` | owner | asset-6 | LISTED → PAUSED |
| GET | `/assets/:id/ownership` | public | asset-8 | §8.3 |
| POST | `/assets/:id/download` | owner hoặc có entitlement | — | trả `{url, expires_at}` token 5 phút, 3 lượt |
| GET | `/downloads/:token` | token | — | stream giải mã, `Content-Disposition: attachment` |
| POST | `/assets/:id/track` | optional | asset-9 | `{event: view|preview_click|buy_click}` → 204; rate limit 60/phút/IP |
| GET | `/me/assets` | FREELANCER/BOTH | asset-5/9 | mọi status, cursor |
| GET | `/me/assets/analytics` | FREELANCER/BOTH | asset-9 | `?from&to&asset_id` |
| POST | `/moderation/assets/:id/decision` | MODERATOR/ADMIN | — | `{decision: approve|reject, reason}` cho HOLD |

Phiên bản mới (asset-10) = `POST /assets` với `parent_asset_id` của asset **mình sở hữu** (khác → 403).

### 8.2 Mã lỗi
`UNAUTHORIZED 401, FORBIDDEN 403, WALLET_REQUIRED 400, VALIDATION_ERROR 400, NOT_FOUND 404, ASSET_ALREADY_EXISTS 409, INVALID_STATE 409, ASSET_NOT_REGISTERED 409, PRICE_REQUIRED 409, PRECONDITION_FAILED 412, PRECONDITION_REQUIRED 428, UPLOAD_INCOMPLETE 409, RATE_LIMITED 429, INTERNAL 500`.

### 8.3 Ownership (asset-8)
`GET /assets/:id/ownership` → `{registered: bool, chain_id, contract, onchain_asset_id, content_hash, owner_wallet, tx_hash, registered_at, explorer_tx_url, explorer_address_url}` — thuần DB, không RPC.
Frontend tự gọi `verifyOwnership(onchain_asset_id, content_hash)` bằng viem; khác `owner_wallet` → hiển thị cảnh báo "lệch với chain — chain là nguồn đúng".

---

## 9. Marketplace read path (asset-2, 3, 4)

- **List:** index `idx_assets_listed`; cursor base64 `(listed_at, id)`; cache Redis key = hash query, TTL 60s; bump `assets:list:gen` khi có list/unlist/update giá.
- **Detail:** cache `asset:{id}` 5 phút, xoá khi đổi. Public response: `id, title, description, category, asset_type, tags, license, price_vnd, price_avax_wei, preview, file_count, size_bytes, detection_level, seller_id, seller_wallet, onchain_asset_id, registered_at, listed_at, version, parent_asset_id`. Không trả `staging_key, original_key, dek_encrypted, detection_report, attestation`.
- **Search:** index `assets` (primary key `id`), doc = public fields + `price_vnd` (số nguyên) + `popularity`. Filterable: `category, asset_type, price_vnd, license`. Sortable: `price_vnd, listed_at, popularity`. Searchable: `title, description, tags`. Chỉ LISTED; search-sync (asset-worker, queue riêng `asset-worker.search`) nghe `asset.listed|delisted|price_changed|updated` trên `fdasmart.events`, đọc lại DB cho mỗi event (DB là nguồn sự thật, không phụ thuộc thứ tự) và xoá doc khi rời LISTED (đo được ~0.5s). Lệnh `asset-worker reindex` rebuild từ DB. Sort `popular` ở `/assets` hoãn tới Phase 6 (cần analytics); search đã nhận `popular` (popularity = 0 tới lúc đó).
- Meilisearch **không** là source of truth; lỗi Meili → `/assets/search` trả 503 `SEARCH_UNAVAILABLE`, `/assets` (DB) vẫn chạy.

---

## 10. Test plan (Definition of "xong")

### Unit
- State machine: mọi cạnh hợp lệ pass, mọi cặp không có trong bảng bị từ chối (sinh từ bảng).
- Map đủ 7 verdict.
- Canonical hash qua ReaderAt khớp hash của bản đọc từ RAM hiện tại.
- Envelope AES-GCM: round-trip; sửa 1 byte / đổi thứ tự chunk / cắt chunk cuối → giải mã fail.
- EIP-712 digest (blockchain-service) khớp digest contract tính (fixture sinh từ hardhat test).

### Integration (Postgres/Redis/MinIO/Meilisearch/RabbitMQ thật trong docker network, chỉ chạy khi có `TEST_DATABASE_URL`…; hardhat node cho chain)
1. Happy path: DRAFT → PENDING → DETECTING → PASSED → REGISTERING → REGISTERED → LISTED; `asset.listed` trên `fdasmart.events` đúng payload
2. `X-User-ID` không có chữ ký HMAC → 401
3. Role CLIENT tạo asset → 403; FREELANCER không có wallet claim → 400 WALLET_REQUIRED
4. Upload-complete khi part thiếu → 409 UPLOAD_INCOMPLETE
5. Không phải ZIP / traversal / zip-bomb → UPLOAD_FAILED
6. EICAR trong zip → UPLOAD_FAILED MALWARE
7. Trùng hash seller khác → REJECTED DUPLICATE_EXACT; cùng seller → trả asset cũ
8. Sau PASSED, object trong `asset-originals` là ciphertext, staging đã xoá
9. AI trả PENDING_REVIEW → HOLD; moderator approve → PASSED
10. AI trả ERROR / ai-service tắt → không bao giờ tới PASSED
11. register-params khi chưa có attestation → 202 + `registry.attestation_requested`
12. register-tx 2 lần cùng hash → 1 event; hash khác → 409
13. Tx do contract khác / assetId khác / owner khác → về PASSED, không REGISTERED
14. Tx revert → về PASSED
15. `registry.confirmed` đến 2 lần → xử lý 1 lần
16. PATCH thiếu If-Match → 428; If-Match cũ → 412; sửa `content_hash` → 400
17. List khi chưa REGISTERED → 409; thiếu giá → 409
18. Unlist → biến khỏi `/assets` và search < 5s; detail public → 404
19. Cursor pagination không trùng/sót khi chèn asset mới
20. Search filter category + khoảng giá + sort price_asc đúng; Meili tắt → 503, `/assets` vẫn 200
21. Download: owner OK; buyer không entitlement → 403; `payment.completed` giả → buyer OK; token dùng quá 3 lần → 410; audit ghi đủ
22. `payment.completed` lặp → 1 entitlement
23. Track: 100 view cùng viewer/ngày → unique 1; view của owner không tính
24. Phiên bản mới với parent của người khác → 403
25. Outbox: RabbitMQ tắt khi list → DB commit, event phát lại sau khi RabbitMQ lên

**Coverage usecase + crypto + storage ≥ 80%. `gosec` không HIGH, `govulncheck` sạch.**

---

## 11. Quyết định (đã chốt — ADR-003)

| D | Nội dung | Kết quả |
|---|---|---|
| D1 | Chain / explorer | Avalanche Fuji 43113, Snowtrace testnet; mainnet ngoài scope. Không stake. |
| D2 | 1-of-1 hay license | **License, nhiều buyer** (Ke_hoach). Không `sold`. |
| D3 | Giá ở đâu | **DB**: `price_vnd` + `price_avax_wei`; payment-service snapshot qua event. |
| D4 | tokenURI | Không ERC-721 → không áp dụng. Provenance = `assetId`/`contentHash` trong AssetRegistry. |
| D5 | Cooldown stake | Không có stake → không áp dụng. |
| D6 | AI: ngưỡng & khi AI chết | Theo policy 6 nhánh ADR-002 (ai-service); **fail closed**. |
| D7 | Giới hạn file | 1 ZIP/asset, ≤ 500MB nén, ≤ 500MB giải nén, member ≤ 10MB, ≤ 2000 file (cấu hình env). |
| D8 | Rating trong filter | Không ở module này (review theo giao dịch ở M02); thêm khi có payment. |

---

## 12. Phases & CHECKPOINT

> Dừng ở mỗi 🛑, báo cáo (files, test pass/fail, lệnh verify), chờ `approved`.

| Phase | Nội dung | 🛑 Checkpoint |
|---|---|---|
| 0 | Spec v2 này + ADR-003 | Tuan duyệt |
| 1 | go-auth InternalAuth, gateway route, Dockerfile build root, bảng migration riêng, compose MinIO/Meili/ClamAV, `openapi.yaml` | Test 2, 3; `make migrate-up` áp đủ mọi service |
| 2 | Migration 0003, sqlc, state machine + history, outbox + publisher `fdasmart.events`, DLQ | migrate up/down; unit state machine; repo integration |
| 3 | Presigned multipart, asset-worker pipeline, ClamAV, preview, envelope, dọn dẹp; ai-service dùng `bundle_url` | Test 4–10 |
| 4 | blockchain-service ký attestation + verify tx; register-params / register-tx | Test 11–15; demo Fuji MetaMask thật |
| 5 | PATCH/list/unlist, list/detail/search, search-sync, reindex | Test 16–20; p95 list/search < 150ms với 10k asset |
| 6 | Ownership, entitlement + download, track + analytics, moderation decision, phiên bản mới | Test 21–25 |
| F | Frontend (song song từ Phase 3) — xem §14 | vitest + typecheck + lint; E2E luồng seller |
| 7 | gosec/govulncheck, metrics, k8s `asset-worker` + infra, README + runbook | DoD §13 |

---

## 13. Definition of Done

Trạng thái sau Phase 7 (2026-09-28):

- [x] Test: E2E P3–P7 = 124/124 pass trên Go 1.26 (2026-09-28: 34 + 16 + 31 + 28 + 15); coverage usecase 83.9%, crypto 82.4%, metrics 94.4%; storage (adapter MinIO) chỉ phủ bằng E2E
- [x] Không đường nào lấy file gốc ngoài `/downloads/:token` có kiểm quyền; bucket không public (`mc anonymous set none` ở compose + k8s)
- [x] Object trong `asset-originals` 100% ciphertext; staging tự xoá (finalize + ILM 1 ngày)
- [x] `REGISTERED` chỉ đạt qua `registry.confirmed` đã verify receipt — writer duy nhất: `StatusUsecase.ApplyRegistry`
- [x] Không code nào gửi tx thay seller (không `SendTransaction`/`Transact`/`NewKeyedTransactor` trong blockchain-service)
- [x] Identity chỉ qua `goauth.InternalAuth`; không còn `c.Get("X-User-ID")`
- [ ] `asset.listed` đến user-service và payment-service — user-service ✓; payment-service chưa tồn tại
- [x] `openapi.yaml` khớp implementation (cập nhật mỗi phase; Phase 7 không đổi API)
- [x] `gosec` không HIGH; `govulncheck` 0 lỗ hổng (Go 1.26.8, 2026-09-28) cho asset-service, blockchain-service, api-gateway, user-service — xem [RUNBOOK §5](RUNBOOK.md); README + runbook ✓

---

## 14. Frontend (apps/web) — đã triển khai (Phase F)

**Nền tảng (`apps/web/lib/`):**
- `api.ts`: gọi `/api/v1` cùng origin (Next `rewrites` → `API_PROXY_URL`, không CORS), parse envelope → `ApiError{status, code, details}`, access token **chỉ trong memory**, refresh single-flight 1 lần khi 401 (cookie httpOnly D1, `X-Client-Type: web`).
- `session.ts`: login / register → OTP / MFA / SIWE, `restoreSession()` khi load trang, `ensureWalletSession()` (link ví + SIWE lại để token mang `wallet`); localStorage chỉ giữ profile hiển thị (`prova_auth_user`), không token.
- `wagmi.ts` (Fuji + injected), `registry.ts` (ABI `register`, `verifyOwnership`), `format.ts` (VND `Intl`, wei ↔ AVAX qua viem — không float).
- `assets.ts`: hook react-query cho mọi endpoint §8, `uploadParts` (XHR, 3 part song song, retry 3×, đọc ETag), `sha256Hex` (≤100MB), `fetchRegisterParams` (poll 202).

**View (`app/components/marketplace/`, chung `ui.tsx`):** Marketplace (browse, filter loại/danh mục, sort, cursor), Search (Meili, khoảng giá, phân trang, 503 hiển thị), Details (preview tree/README dạng text, ownership + `verifyOwnership` đọc thẳng chain, track view/preview/buy, nút Mua chờ payment-service, quản lý cho owner), Upload 4 bước (metadata + giá → multipart có progress → poll kiểm định → `WalletGate` + `writeContract register()` + `TxStatus` → `register-tx` → niêm yết), Update (PATCH + `If-Match`, 412 → tải lại giữ nội dung đang sửa), "Tài sản của tôi" (AssetUnlistView: list/unlist/xoá/đăng ký tiếp), Verify ownership, Analytics, "Phiên bản mới" (AssetDuplicateForkView = Upload với `parent_asset_id`), Preview người mua. `AuthView` (email/password, OTP, MFA, SIWE qua wagmi), `MultiWalletView` (link/unlink thật). Sidebar Dashboard: mục seller chỉ hiện khi role FREELANCER/BOTH; StakeOverview ẩn.

**Deps thêm:** `@tanstack/react-query`; dev `vitest`, `@testing-library/react`, `jsdom` (không cần `zod`).

**Còn thiếu:** self-service chọn vai trò seller ở user-service (hiện chỉ admin RBAC gán FREELANCER); checkout (payment-service); Google OAuth trên web (backend có, chưa có trang `/oauth/callback`).

---

## 15. Ghi chú cho module sau
- **payment-service (M19–M21):** consume `asset.listed/delisted/price_changed` (§5.2) → `payment_offers`; publish `payment.completed{event_id, order_id, buyer_id, seller_id, asset_id, asset_version, payment_rail, amount_vnd, amount_wei, paid_at}` → asset-service cấp entitlement.
- **Dispute:** khi có chain listener cho `AssetStatusChanged`, asset-service thêm trạng thái hiển thị `DISPUTED/REVOKED` (tự động unlist khi REVOKED).
- **ai-service:** hiện `decide()` không nhận `exact` và `_unknown_owner` luôn None → REJECT/SELF_DUPLICATE/NEW_VERSION không phát sinh; trùng tuyệt đối đã chặn ở asset-service (bước 4c). Nối owner lookup khi làm phiên bản mới (asset-10). `fingerprint_root` khi có.
- **Feature-list / UI copy:** thay "MATIC/Polygonscan/ETH" bằng AVAX (Fuji) + VND.
