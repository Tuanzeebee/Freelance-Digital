# FDASmart — Backend Spec: Module 03 — Asset Management

> **Đối tượng đọc:** Claude Code (implementer) + Tuan (reviewer)
> **Service:** `services/asset-service` (Go 1.22 + Fiber v2) + worker `asset-worker` (cùng repo, binary riêng)
> **Phạm vi:** 10 features `asset-1` → `asset-10`
> **Phụ thuộc:** M01 Auth (JWT, ví), M02 Profile (rating, portfolio) — **đã có spec**. Đọc §1.
> **Phụ thuộc chưa có spec:** M04 AI Services (similarity), M05 Escrow, M06 Dispute, M13 Indexer — dùng **contract tạm** ở §5, §9.
> **Version:** v1 — Draft chờ sign-off 8 open decisions ở §12
> **Nguyên tắc:** Phase-gated. Dừng ở mỗi 🛑 CHECKPOINT, chờ `approved`.

---

## 0. TL;DR — Cái gì được build

| ID | Feature | Priority | Phase |
|----|---------|----------|-------|
| asset-1 | Upload & đăng ký asset (hash → AI check → IPFS → registerAsset + stake → mint NFT) | P0 | 2 + 3 |
| asset-2 | Danh sách asset marketplace (DB + Redis cache, paginate) | P0 | 4 |
| asset-3 | Chi tiết asset (info + preview + NFT info + explorer link) | P0 | 4 |
| asset-4 | Tìm kiếm & filter (Meilisearch) | P0 | 4 |
| asset-5 | Cập nhật title/description/price (không đổi file/hash) | P0 | 5 |
| asset-6 | Hủy niêm yết (delistAsset → rút stake) | P0 | 5 |
| asset-8 | Verify NFT ownership (ownerOf) | P0 | 6 |
| asset-7 | Preview watermarked | P1 | 2 (sinh) + 6 (hardening) |
| asset-9 | Analytics cho seller | P1 | 7 |
| asset-10 | Fork asset (v2, ghi nguồn gốc) | P2 | 8 |

**Non-goals (KHÔNG làm ở module này):**
- Mua bán / escrow / download file gốc sau khi mua → M05 Escrow. Asset-service chỉ **cung cấp gRPC** cấp quyền truy cập file (§8.3).
- Freeze / slash / report vi phạm → M06 Dispute. Asset-service chỉ **phản ứng** với event freeze/slash.
- Chạy model AI similarity → M04. Asset-service gọi và nhận kết quả.
- Viết smart contract → repo `packages/contracts`. Spec này chỉ định nghĩa **interface backend cần** (§4) để team contract implement đúng.
- Ký transaction thay user → **không bao giờ**. Non-custodial: seller tự ký bằng ví.

---

## 1. Mô hình tư duy: ai là source of truth?

Đây là điều quan trọng nhất của module. Đọc kỹ trước khi viết code.

| Dữ liệu | Source of truth | DB asset-service là gì |
|---|---|---|
| Asset tồn tại on-chain, `tokenId`, `contentHash`, `creator` | **Smart contract** | Projection (bản chiếu) cập nhật từ event |
| Owner hiện tại của NFT | **Smart contract** (`ownerOf`) | Projection, có thể trễ vài giây |
| Trạng thái active / delisted / frozen / slashed | **Smart contract** | Projection |
| Giá bán | **Smart contract** (xem D3) | Projection |
| Stake đã khoá | **Smart contract** | Chỉ hiển thị |
| Title, description, category, tags | **DB asset-service** | Source of truth |
| File gốc | **Private object storage** (mã hoá) | Chỉ giữ key + hash |
| Preview watermarked, metadata JSON | IPFS + CDN | Giữ CID |
| Views, clicks, analytics | **DB asset-service** | Source of truth |

**Hệ quả bắt buộc:**
1. Backend **không bao giờ** tự set `status = active` vì client bảo "tôi đã ký xong". Chỉ set khi **xác nhận được event on-chain** (qua receipt hoặc indexer, §6).
2. Nếu DB và chain lệch nhau → **chain thắng**. Có job reconcile (§6.4).
3. Mọi thao tác thay đổi trạng thái on-chain (register, delist, đổi giá) là **2 bước**: backend chuẩn bị tham số → seller ký bằng ví → backend xác nhận từ chain.

```
            ┌──────────── off-chain (asset-service) ─────────────┐   ┌─── on-chain ───┐
Seller ──▶  upload → hash → malware scan → AI similarity → preview │   │                │
            → IPFS (metadata + preview) → trả tx params            │   │                │
Seller ví ──────────────────────────── ký registerAsset() + stake ─────▶ AssetRegistry  │
            ◀──── receipt watcher / indexer (M13) ◀── event AssetRegistered ────────────┘
            status = active → publish asset.listed → Meilisearch, profile portfolio
```

---

## 2. Ranh giới service & phụ thuộc

```
api-gateway ─▶ asset-service (HTTP, đọc X-Account-* đã ký HMAC — như M02 D6)
                 ├─▶ PostgreSQL schema `asset`       (chỉ asset-service ghi)
                 ├─▶ Redis                            (cache list/detail, analytics counter, idempotency)
                 ├─▶ MinIO/S3                         (bucket `asset-originals` private, `asset-previews` public-read qua CDN)
                 ├─▶ IPFS pinning (Pinata hoặc kubo)  (metadata JSON + preview)
                 ├─▶ Meilisearch                      (index `assets`, chỉ asset-worker ghi)
                 ├─▶ gRPC ai-service (M04)            (similarity, async)
                 ├─▶ gRPC profile-service (M02)       (GetRatingSummary, GetPublicProfile)
                 ├─▶ EVM RPC (Avalanche)              (chỉ trong worker + endpoint verify §8.2)
                 └─▶ RabbitMQ                         (outbox publish + consume)
asset-worker   ─▶ upload pipeline, receipt watcher, search sync, analytics rollup, reconcile
```

**Quy tắc:**
1. Request path HTTP **không gọi RPC blockchain**, trừ đúng 1 endpoint `verify-ownership` (§8.2) — có cache + rate limit.
2. File lớn **không đi qua Go service**. Client upload thẳng lên MinIO bằng presigned multipart URL (§7.1).
3. Chỉ role `freelancer` được tạo/sửa/delist asset. Seller phải có **ít nhất 1 ví đã link** (M01 `account_wallets`) — ví dùng để ký phải khớp ví đã link.

---

## 3. Data model (PostgreSQL, schema `asset`)

> `goose` + `sqlc`, không GORM. PK uuid v7. Địa chỉ ví lowercase.

### 3.1 `assets`
```sql
CREATE TABLE asset.assets (
    id               UUID PRIMARY KEY,
    seller_id        UUID NOT NULL,                  -- auth account_id
    seller_wallet    TEXT NOT NULL,                  -- ví sẽ/đã ký registerAsset
    title            TEXT NOT NULL CHECK (char_length(title) BETWEEN 5 AND 120),
    description      TEXT CHECK (char_length(description) <= 5000),
    category         TEXT NOT NULL,                  -- FK logic tới asset.categories.slug
    asset_type       TEXT NOT NULL CHECK (asset_type IN
                       ('image','design_source','video','audio','document','code','3d_model','other')),
    tags             TEXT[] NOT NULL DEFAULT '{}',
    -- giá: projection từ chain (D3). Lưu wei dạng NUMERIC(78,0), KHÔNG dùng float.
    price_wei        NUMERIC(78,0),
    -- file
    content_hash     BYTEA NOT NULL,                 -- SHA-256 của file gốc, server tự tính
    file_size        BIGINT NOT NULL,
    mime_type        TEXT NOT NULL,
    original_key     TEXT NOT NULL,                  -- key trong bucket private, KHÔNG public
    dek_encrypted    BYTEA NOT NULL,                 -- data key mã hoá file (envelope, §7.4)
    preview_cid      TEXT,                           -- IPFS
    preview_cdn_key  TEXT,
    metadata_cid     TEXT,                           -- nếu D4 chọn IPFS metadata
    -- on-chain projection
    chain_id         BIGINT,
    contract_address TEXT,
    token_id         NUMERIC(78,0),
    register_tx_hash TEXT,
    owner_wallet     TEXT,                           -- projection của ownerOf
    stake_wei        NUMERIC(78,0),
    -- lineage (asset-10)
    parent_asset_id  UUID REFERENCES asset.assets(id),
    -- trạng thái
    status           TEXT NOT NULL DEFAULT 'draft',  -- xem §3.2
    status_reason    TEXT,
    ai_similarity    JSONB,                          -- kết quả M04 (top matches + score)
    locked_by_escrow UUID,                           -- != NULL: đang có escrow active (M05)
    version          INT NOT NULL DEFAULT 1,         -- optimistic locking cho update
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    listed_at        TIMESTAMPTZ
);
-- 1 file = 1 asset trên toàn sàn (chặn trùng tuyệt đối). Bỏ qua asset đã bị reject/huỷ nháp.
CREATE UNIQUE INDEX uniq_content_hash ON asset.assets(content_hash)
    WHERE status NOT IN ('upload_failed','ai_rejected','draft_abandoned');
CREATE UNIQUE INDEX uniq_token ON asset.assets(chain_id, contract_address, token_id)
    WHERE token_id IS NOT NULL;
CREATE INDEX ON asset.assets(seller_id, created_at DESC);
CREATE INDEX ON asset.assets(status, listed_at DESC) WHERE status = 'active';
```

### 3.2 State machine `assets.status` (bắt buộc enforce ở service layer, có test cho từng cạnh)

```
draft ──(client báo upload xong)──▶ processing
processing ──(hash/scan/preview/AI OK)──▶ ready_to_mint
processing ──(malware / lỗi file)──▶ upload_failed           [terminal]
processing ──(hash trùng / AI chặn)──▶ ai_rejected            [terminal]
processing ──(AI nghi ngờ, D6)──▶ pending_review ──(mod duyệt)──▶ ready_to_mint | ai_rejected
ready_to_mint ──(client gửi tx_hash)──▶ minting
minting ──(event AssetRegistered)──▶ active
minting ──(tx revert / timeout 30p)──▶ ready_to_mint          (cho thử lại)
active ──(event AssetDelisted)──▶ delisted                    [terminal cho listing]
active ──(event AssetFrozen, M06)──▶ frozen
frozen ──(event AssetUnfrozen)──▶ active
frozen ──(event AssetSlashed)──▶ slashed                      [terminal, NFT burned]
active ──(event Transfer sang buyer qua escrow, M05)──▶ sold  [terminal, theo D2]
draft/ready_to_mint ──(24h không động tĩnh / seller huỷ)──▶ draft_abandoned [terminal, dọn file]
```
- Chuyển trạng thái chỉ qua 1 hàm `transition(asset, event)` với bảng cạnh hợp lệ hardcode. Cạnh không hợp lệ → log error + **không** ghi (event đến sai thứ tự sẽ được reconcile xử lý).
- Mỗi transition ghi 1 dòng vào `asset_status_history`.

### 3.3 Các bảng phụ
```sql
CREATE TABLE asset.asset_status_history (
    id UUID PRIMARY KEY, asset_id UUID NOT NULL REFERENCES asset.assets(id),
    from_status TEXT, to_status TEXT NOT NULL, cause TEXT NOT NULL,   -- 'chain:AssetRegistered', 'user', 'ai', 'reconcile'
    tx_hash TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE asset.categories (                 -- seed sẵn, admin quản lý (M11)
    slug TEXT PRIMARY KEY, name TEXT NOT NULL, parent_slug TEXT, is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE asset.upload_sessions (            -- asset-1, multipart presigned
    id UUID PRIMARY KEY, asset_id UUID NOT NULL REFERENCES asset.assets(id),
    s3_upload_id TEXT NOT NULL, declared_size BIGINT NOT NULL, declared_sha256 BYTEA,
    expires_at TIMESTAMPTZ NOT NULL, completed_at TIMESTAMPTZ
);

CREATE TABLE asset.chain_tx (                   -- mọi tx liên quan asset mà backend đang theo dõi
    tx_hash TEXT PRIMARY KEY, asset_id UUID NOT NULL REFERENCES asset.assets(id),
    kind TEXT NOT NULL CHECK (kind IN ('register','delist','set_price','withdraw_stake')),
    from_wallet TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','confirmed','reverted','dropped')),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(), confirmed_block BIGINT
);

CREATE TABLE asset.processed_chain_events (     -- idempotency cho event on-chain
    chain_id BIGINT, tx_hash TEXT, log_index INT, PRIMARY KEY (chain_id, tx_hash, log_index)
);

CREATE TABLE asset.asset_stats_daily (          -- asset-9
    asset_id UUID NOT NULL REFERENCES asset.assets(id), day DATE NOT NULL,
    views INT NOT NULL DEFAULT 0, unique_viewers INT NOT NULL DEFAULT 0,
    preview_clicks INT NOT NULL DEFAULT 0, buy_clicks INT NOT NULL DEFAULT 0,
    sales INT NOT NULL DEFAULT 0, revenue_wei NUMERIC(78,0) NOT NULL DEFAULT 0,
    PRIMARY KEY (asset_id, day)
);
```

---

## 4. Smart contract interface backend phụ thuộc (gửi team contract)

> Backend generate Go binding bằng `abigen` từ ABI trong `packages/contracts/out/`. **Không viết ABI tay.**
> Nếu contract hiện tại khác interface này → dừng lại, báo Tuan, không tự "chữa" ở backend.

```solidity
interface IAssetRegistry /* ERC-721 */ {
    // asset-1: 1 tx duy nhất = đăng ký + stake + mint (atomic). msg.value == stakeAmount().
    function registerAsset(bytes32 contentHash, string calldata tokenURI, uint256 price,
                           uint256 parentTokenId /* 0 nếu không fork */) external payable returns (uint256 tokenId);
    function setPrice(uint256 tokenId, uint256 newPrice) external;          // asset-5 (D3)
    function delistAsset(uint256 tokenId) external;                          // asset-6
    function withdrawStake(uint256 tokenId) external;                        // asset-6 / escrow-8
    function stakeAmount() external view returns (uint256);                  // KHÔNG hardcode "10" ở backend
    function assetInfo(uint256 tokenId) external view returns (
        bytes32 contentHash, address creator, uint256 price, bool isActive, bool isFrozen, uint256 stake);
    function hashRegistered(bytes32 contentHash) external view returns (bool);

    event AssetRegistered(uint256 indexed tokenId, address indexed creator, bytes32 contentHash,
                          uint256 price, uint256 parentTokenId);
    event PriceUpdated(uint256 indexed tokenId, uint256 price);
    event AssetDelisted(uint256 indexed tokenId);
    event StakeWithdrawn(uint256 indexed tokenId, address to, uint256 amount);
    event AssetFrozen(uint256 indexed tokenId, uint256 reportId);            // phát bởi M06
    event AssetUnfrozen(uint256 indexed tokenId);
    event AssetSlashed(uint256 indexed tokenId);                             // burn
    // Transfer(from,to,tokenId) chuẩn ERC-721
}
```
**Yêu cầu contract mà backend dựa vào (ghi rõ để team contract không bỏ sót):**
- `registerAsset` revert nếu `contentHash` đã tồn tại → lớp chặn trùng cuối cùng, kể cả khi backend bị bypass.
- `delistAsset` revert nếu asset đang frozen hoặc có escrow active.
- `withdrawStake` chỉ sau cooldown (D5) — chặn seller delist ngay khi thấy sắp bị report để trốn slash.
- `parentTokenId != 0` → require `msg.sender == creator(parentTokenId)`.

---

## 5. Contract tạm với các module chưa có spec

| Module | Hướng | Contract (sẽ chốt lại ở spec module đó) |
|---|---|---|
| M04 AI | asset → ai | gRPC `ai.CheckSimilarity({asset_id, content_hash, storage_key, mime_type, seller_id, exclude_asset_ids[]})` → trả `job_id` |
| M04 AI | ai → asset | event `ai.similarity_completed {asset_id, job_id, max_score, matches:[{asset_id, score}], verdict: pass|review|reject}` |
| M13 Indexer | indexer → asset | event `chain.asset_registry.log {chain_id, block, tx_hash, log_index, event_name, args}` |
| M05 Escrow | escrow → asset | `escrow.created {escrow_id, asset_id}` → set `locked_by_escrow`; `escrow.completed {escrow_id, asset_id, buyer_id, seller_id, amount_wei, completed_at}`; `escrow.cancelled/refunded {escrow_id, asset_id}` → clear lock |
| M05 Escrow | escrow → asset (gRPC) | `asset.IssueDownloadURL(asset_id, buyer_account_id)` (§8.3) |
| M06 Dispute | qua chain | `AssetFrozen/Unfrozen/Slashed` đi qua indexer như event on-chain khác |

Nếu M13 chưa có khi làm Phase 3 → **receipt watcher** (§6.2) là đủ để chạy E2E. Indexer là nguồn thứ 2 để bắt event không do asset-service khởi tạo (freeze, slash, transfer).

---

## 6. Luồng on-chain chi tiết

### 6.1 Chuẩn bị tx (asset-1, sau khi `ready_to_mint`)
`POST /v1/assets/:id/mint-params` → trả:
```json
{
  "chain_id": 43113,
  "contract": "0x...",
  "function": "registerAsset",
  "args": { "contentHash": "0x<sha256>", "tokenURI": "<D4>", "price": "<wei>", "parentTokenId": "0" },
  "value_wei": "<stakeAmount() đọc từ contract, cache 5p>",
  "expected_signer": "0x<seller_wallet>"
}
```
Frontend dùng wagmi/viem gửi tx. Backend **không** build raw tx, không giữ private key.

### 6.2 Xác nhận (receipt watcher)
1. Client `POST /v1/assets/:id/mint-tx {tx_hash}` → lưu `chain_tx(pending)`, asset → `minting`. Idempotent theo `tx_hash`.
2. Worker poll `eth_getTransactionReceipt` (backoff 2s → 30s, timeout 30 phút).
3. Receipt OK → **parse log `AssetRegistered` từ receipt** và kiểm tra:
   - `to == contract_address` đúng, `chain_id` đúng
   - `contentHash` trong log == `assets.content_hash`
   - `creator` == `assets.seller_wallet`
   - Sai bất kỳ → **không** kích hoạt, ghi `status_reason`, alert. (Chặn kiểu gửi tx_hash của người khác để "chiếm" asset.)
4. Đủ finality (D1: Avalanche finality ~1–2s → 1 confirmation; đặt config `CONFIRMATIONS`, default 1 cho Avalanche, **không hardcode**) → `active`, set token_id/owner/stake/price, publish `asset.listed`.
5. Receipt status = 0 (revert) → `chain_tx.reverted`, asset về `ready_to_mint`.

### 6.3 Event từ indexer
Consumer `chain.asset_registry.log` xử lý **mọi** event §4, dedupe bằng `processed_chain_events`. Nếu `AssetRegistered` đến trước receipt watcher → cũng kích hoạt được (cả 2 đường dùng chung hàm `applyChainEvent`).

### 6.4 Reconcile job (mỗi 10 phút)
Với asset `active|frozen|minting` cập nhật > 10 phút trước: gọi `assetInfo()` + `ownerOf()` (batch qua Multicall3) → so với DB → lệch thì sửa theo chain, ghi history `cause='reconcile'`, bắn metric `asset_reconcile_drift_total`. Metric này > 0 liên tục = indexer có vấn đề.

---

## 7. Upload pipeline (asset-1) & file handling

### 7.1 Luồng
```
1. POST /v1/assets                     {title, description, category, asset_type, price, tags, file_name, file_size, sha256?}
   → tạo asset(draft) + upload_session, trả presigned multipart URLs (part 16MB)
2. Client PUT từng part thẳng lên MinIO
3. POST /v1/assets/:id/upload-complete {parts:[{n, etag}]}
   → CompleteMultipartUpload → asset(processing) → enqueue job `asset.process`
4. Worker `asset.process`:
   a. Stream file từ bucket, TỰ TÍNH SHA-256 (không tin sha256 client gửi; nếu client có gửi mà lệch → upload_failed "corrupted")
   b. Check trùng: DB uniq_content_hash + contract.hashRegistered()  → trùng: ai_rejected "DUPLICATE_EXACT"
   c. Detect MIME bằng magic bytes, so với asset_type + allowlist (D7) → sai: upload_failed
   d. Malware scan (ClamAV sidecar)                                  → nhiễm: upload_failed + alert moderator
   e. Mã hoá file gốc (envelope, §7.4) → ghi lại object đã mã hoá, xoá object plaintext
   f. Sinh preview watermarked (§7.3) → CDN bucket + pin IPFS
   g. Gọi ai.CheckSimilarity (async) → chờ event ai.similarity_completed
5. Consumer ai.similarity_completed:
   pass → ready_to_mint | review → pending_review (D6) | reject → ai_rejected
6. Nếu D4 = IPFS metadata: build metadata JSON, pin, lưu metadata_cid
```
Client theo dõi tiến trình bằng `GET /v1/assets/:id` (poll 2s) hoặc SSE `GET /v1/assets/:id/events`. Không làm WebSocket riêng ở module này (M08 Notification lo realtime chung).

### 7.2 Nguyên tắc
- Mỗi bước của worker **idempotent** (chạy lại từ đầu không hỏng). Job lưu `step` đã xong để resume.
- Lỗi tạm thời (MinIO timeout, AI service down) → retry exponential, tối đa 5 lần → sau đó `processing` treo + alert, **không** tự pass (fail closed, xem D6).
- Draft/upload không hoàn tất sau 24h → `draft_abandoned`, cron xoá object + abort multipart.

### 7.3 Preview watermarked (asset-7)
| asset_type | Preview sinh ra |
|---|---|
| image, design_source (PNG/PSD/AI export) | max 1200px, JPEG q70, watermark lặp chéo "FDASmart • @username • preview" 30% opacity |
| document (PDF) | 3 trang đầu raster 150dpi + watermark, trang còn lại bị ẩn |
| video | 30s đầu, 480p, watermark overlay (ffmpeg) |
| audio | 30s đầu, 96kbps, chèn voice-tag mỗi 10s |
| code | cây thư mục + README đã render, không kèm source |
| 3d_model | ảnh render 4 góc (nếu không render được → ảnh placeholder) |

⚠️ **Nói thật với chính mình:** "Client thấy nhưng không download được" là **không thể đảm bảo** — thứ gì hiển thị trên màn hình đều chụp/quay được. Mục tiêu đúng là: preview **đủ để đánh giá, không đủ để dùng thay bản gốc**. Không làm DRM, không chặn chuột phải — tốn công mà vô ích. Bản gốc thì **tuyệt đối** không có đường nào ra ngoài trừ §8.3.

### 7.4 Mã hoá file gốc (envelope encryption)
- Mỗi asset 1 DEK ngẫu nhiên 32 bytes → mã hoá file AES-256-GCM (chunked, 64KB/chunk, streaming).
- DEK được mã hoá bằng KEK (env `ASSET_KEK` cho dev; Vault/KMS cho prod) → lưu `dek_encrypted`.
- Lý do: kể cả khi bucket bị lộ, file vẫn vô dụng; và xoay KEK không cần mã hoá lại file.

---

## 8. API Contract

> `api/openapi.yaml` là source of truth. Lỗi theo format M01 §8.

### 8.1 HTTP
| Method | Path | Auth | Feature | Note |
|---|---|---|---|---|
| POST | `/v1/assets` | freelancer | asset-1 | tạo draft + presigned URLs |
| POST | `/v1/assets/:id/upload-complete` | owner | asset-1 | kích hoạt pipeline |
| GET | `/v1/assets/:id/events` | owner | asset-1 | SSE tiến trình |
| POST | `/v1/assets/:id/mint-params` | owner | asset-1 | chỉ khi `ready_to_mint` |
| POST | `/v1/assets/:id/mint-tx` | owner | asset-1 | body `{tx_hash}`, idempotent |
| DELETE | `/v1/assets/:id` | owner | asset-1 | huỷ draft (chỉ trước `minting`) |
| GET | `/v1/assets` | — | asset-2 | list active, cursor pagination, sort `newest|price_asc|price_desc|popular` |
| GET | `/v1/assets/search` | — | asset-4 | proxy Meilisearch (không expose Meili ra ngoài) |
| GET | `/v1/assets/:id` | optional | asset-3 | public: bỏ field nội bộ; owner: thấy thêm status/reason/ai |
| GET | `/v1/categories` | — | asset-2/4 | cache 1h |
| PATCH | `/v1/assets/:id` | owner | asset-5 | title/description/category/tags; header `If-Match: <version>` |
| POST | `/v1/assets/:id/price-params` | owner | asset-5 | D3: trả params `setPrice()` |
| POST | `/v1/assets/:id/delist-params` | owner | asset-6 | kiểm tra trước: không frozen, không locked_by_escrow |
| POST | `/v1/assets/:id/chain-tx` | owner | asset-5/6 | body `{tx_hash, kind}` — chung cho delist/set_price/withdraw_stake |
| GET | `/v1/assets/:id/preview` | — | asset-7 | redirect 302 → CDN URL preview |
| GET | `/v1/assets/:id/verify-ownership` | — | asset-8 | §8.2 |
| POST | `/v1/assets/:id/track` | optional | asset-9 | body `{event: view|preview_click|buy_click}`, trả 204 |
| GET | `/v1/me/assets` | freelancer | asset-5/9 | tất cả asset của mình, mọi status |
| GET | `/v1/me/assets/analytics` | freelancer | asset-9 | `?from&to&asset_id` |
| POST | `/v1/assets/:id/fork` | owner | asset-10 | tạo draft mới với `parent_asset_id` |

### 8.2 Verify ownership (asset-8) — ngoại lệ duy nhất được gọi RPC trong request
```
GET /v1/assets/:id/verify-ownership
→ cache Redis 30s theo token → miss: gọi ownerOf(tokenId) qua RPC (primary + fallback provider, timeout 3s)
→ trả { owner_wallet, owner_account (username nếu ví đã link, else null), checked_at,
        block_number, contract, token_id, explorer_url, db_owner, in_sync: bool }
```
- `in_sync=false` → trigger reconcile ngay cho asset đó.
- RPC down → trả `503 CHAIN_UNAVAILABLE` + `db_owner` kèm cờ `stale: true`. **Không** giả vờ là đã verify.
- Rate limit 30/phút/IP. Frontend nên hiển thị thêm nút "Tự kiểm tra trên explorer" — verify thật sự là không cần tin backend.

### 8.3 gRPC (internal)
| RPC | Caller | Quy tắc |
|---|---|---|
| `asset.GetAsset(id)` | escrow, dispute, profile | bản public + on-chain fields |
| `asset.GetAssetsByIds(ids[])` | profile (portfolio), notification | batch, tối đa 100 |
| `asset.IssueDownloadURL(asset_id, account_id)` | **chỉ escrow-service** (mTLS/HMAC service identity) | check: có `escrow.completed` cho (asset, buyer) **và** `ownerOf(tokenId)` ∈ ví của buyer → giải mã qua proxy stream, signed URL TTL (M05 quyết, mặc định 24h), mỗi lần cấp ghi audit |
| `asset.LockForEscrow / Unlock` | escrow | idempotent theo escrow_id — nếu chọn đồng bộ thay vì event (chốt ở M05) |

> Download URL không trỏ thẳng object mã hoá — trỏ tới endpoint `download-proxy` của asset-service, endpoint này giải mã streaming. Token trong URL là JWT ngắn hạn có `asset_id`, `account_id`, `exp`, dùng tối đa N lần (Redis counter).

---

## 9. Events

**Publish (outbox, như M01/M02):**
| Routing key | Payload | Consumer |
|---|---|---|
| `asset.listed` | `{asset_id, seller_id, token_id, price_wei, category, listed_at}` | profile (portfolio), search sync, notification (follower — tương lai) |
| `asset.updated` | `{asset_id, changed_fields}` | search sync |
| `asset.price_changed` | `{asset_id, old, new}` | search sync |
| `asset.delisted` | `{asset_id, seller_id}` | profile, search sync |
| `asset.frozen` / `asset.unfrozen` | `{asset_id, report_id?}` | search sync, notification (seller) |
| `asset.slashed` | `{asset_id, seller_id}` | profile, search sync, notification |
| `asset.sold` | `{asset_id, seller_id, buyer_id, escrow_id, price_wei}` | profile, analytics |
| `asset.rejected` | `{asset_id, seller_id, reason}` | notification |
| `asset.review_required` | `{asset_id, similarity}` | moderator queue (M10) |

**Consume:**
| Routing key | Hành động |
|---|---|
| `chain.asset_registry.log` | `applyChainEvent` (dedupe theo tx_hash+log_index) |
| `ai.similarity_completed` | chuyển trạng thái processing → ready_to_mint / pending_review / ai_rejected |
| `moderation.asset_review_decided` | pending_review → ready_to_mint / ai_rejected |
| `escrow.created` / `cancelled` / `refunded` | set / clear `locked_by_escrow` |
| `escrow.completed` | ghi stats sales/revenue; trạng thái `sold` chỉ set khi nhận `Transfer` on-chain (chain thắng) |
| `profile.review_created` | cập nhật `seller_rating` trong search doc của mọi asset của seller đó |

---

## 10. Marketplace read path (asset-2, 3, 4)

- **List (asset-2):** chỉ `status='active'`. Cursor = `(listed_at, id)` base64. Page size tối đa 48. Cache Redis key theo hash của query, TTL 60s; invalidate theo tag `assets:list` khi có `asset.listed/delisted/frozen/...`.
- **Detail (asset-3):** cache 5 phút key `asset:{id}`, invalidate khi asset đổi. Gộp: asset + `profile.GetPublicProfile(seller)` + `GetRatingSummary(seller)` + `explorer_url = {EXPLORER_BASE}/token/{contract}?a={tokenId}` (EXPLORER_BASE từ config — D1). Asset `frozen` → vẫn trả detail nhưng kèm `under_review: true`, nút mua bị disable. `slashed`/`delisted` → 410 Gone với lý do ngắn.
- **Search (asset-4):** Meilisearch index `assets`, doc = `{id, title, description, tags, category, asset_type, price_wei (chuyển sang số AVAX float CHỈ để sort/filter), seller_username, seller_rating, listed_at, popularity}`. Filterable: `category, asset_type, price, seller_rating`. Sortable: `price, listed_at, popularity`. Chỉ asset `active` nằm trong index — asset rời `active` phải bị xoá khỏi index trong < 5s.
- **"Filter theo rating"** trong feature-list = **rating của seller** (review là per-giao dịch/per-người ở M02, asset không có rating riêng). Xem D8 nếu muốn rating riêng cho asset.
- Meilisearch **không phải** source of truth. Có command `asset-worker reindex` rebuild toàn bộ từ DB.

---

## 11. Test plan (định nghĩa "xong")

### Unit
- State machine: mọi cạnh hợp lệ pass, mọi cạnh không hợp lệ bị từ chối (table-driven test sinh từ bảng cạnh)
- SHA-256 streaming khớp `sha256sum` với file 1KB / 100MB
- AES-GCM chunked: mã hoá → giải mã khớp byte; sửa 1 byte ciphertext → giải mã fail
- Parse log `AssetRegistered` từ receipt fixture thật (lấy từ Fuji)

### Integration (testcontainers: Postgres, Redis, MinIO, Meilisearch, RabbitMQ; Anvil fork cho chain)
1. Upload happy path: draft → processing → ready_to_mint → mint-tx → active; `asset.listed` được publish
2. Client gửi sha256 sai → upload_failed "corrupted"
3. Upload file đã tồn tại (hash trùng) → ai_rejected DUPLICATE_EXACT
4. File `.exe` đổi tên `.png` → upload_failed (magic bytes)
5. File EICAR test → upload_failed + alert
6. Object gốc trong bucket là ciphertext, không còn plaintext
7. AI trả `review` → pending_review, `asset.review_required` publish
8. AI service down → retry, asset vẫn `processing`, **không** tự pass
9. mint-tx với tx_hash của asset khác / contentHash khác → không kích hoạt
10. mint-tx với tx do ví khác ký (không phải seller_wallet) → không kích hoạt
11. Tx revert → asset về ready_to_mint
12. Gửi mint-tx 2 lần cùng hash → idempotent, 1 dòng chain_tx
13. Event `AssetRegistered` đến từ indexer trước receipt → vẫn active đúng 1 lần
14. Cùng log event đến 2 lần → xử lý 1 lần
15. Client (role=client) tạo asset → 403
16. Freelancer chưa link ví → 400 WALLET_REQUIRED
17. PATCH với `If-Match` cũ → 412; PATCH field `content_hash`/`price_wei` bị bỏ qua/400
18. Delist khi `locked_by_escrow` → 409 ASSET_LOCKED
19. Delist khi frozen → 409 ASSET_FROZEN
20. `AssetFrozen` → rời khỏi list + search trong < 5s, detail `under_review:true`
21. `AssetSlashed` → status slashed, detail 410
22. List: cursor pagination không trùng/không sót khi có asset mới chen vào giữa
23. Search filter category + price range + sort price_asc đúng
24. verify-ownership: khớp ownerOf trên Anvil; RPC chết → 503 + stale
25. Reconcile: sửa tay DB owner sai → job sửa lại theo chain
26. IssueDownloadURL: buyer chưa có escrow.completed → từ chối; caller không phải escrow-service → từ chối
27. Track view: 100 view từ cùng 1 viewer/ngày → unique_viewers = 1; view của chính seller không tính
28. Fork: parent của người khác → 403; fork được bỏ qua similarity với parent nhưng vẫn bị chặn nếu trùng hash tuyệt đối

**Coverage `internal/service` + `internal/chain` + `internal/crypto` ≥ 80%. `gosec`/`govulncheck` clean.**

---

## 12. 🔴 OPEN DECISIONS — cần Tuan sign-off trước Phase 1

**D1. Chain, stake, finality (kế thừa M01-D5, M02-D1).** Feature-list ghi "Stake 10 MATIC" + Polygonscan.
- 👉 **Đề xuất:** Avalanche C-Chain (Fuji 43113 / mainnet 43114), explorer Snowtrace, stake đọc từ `stakeAmount()` của contract (không hardcode 10). Nếu chốt Avalanche thì cần quyết lại **mức stake** vì 10 AVAX ≠ 10 MATIC về giá trị (chênh rất nhiều lần) — mức stake quá cao sẽ giết seller mới. Đề xuất stake tính theo USD cố định (vd. ~$5–10) quy ra AVAX, set bởi admin trong contract.

**D2. Asset bán 1 lần (1-of-1) hay bán nhiều lần (license)?** Feature escrow-3 ghi *"NFT chuyển buyer"* ⇒ 1 asset = 1 NFT = 1 người mua, xong là `sold`.
- (a) 1-of-1 ERC-721 — đúng feature-list, đơn giản, hợp tác phẩm độc bản / source code bàn giao quyền.
- (b) License ERC-1155 — bán nhiều bản cho nhiều buyer (kiểu stock asset/template). Thay đổi lớn: contract, escrow, portfolio, analytics.
- 👉 **Đề xuất: (a) cho v1**, ghi rõ trong đồ án là giới hạn có chủ đích. Nhưng Tuan cần xác nhận vì với marketplace digital asset (template, icon pack...) mô hình (b) mới phổ biến — hội đồng có thể hỏi.

**D3. Giá nằm ở đâu?** Nếu giá chỉ ở DB, buyer có thể gọi `createEscrow()` với số tiền thấp hơn → contract phải biết giá thật.
- (a) Giá on-chain (`setPrice()` do seller ký) — trustless, mỗi lần đổi giá tốn gas (rẻ trên Avalanche).
- (b) Giá off-chain + backend ký EIP-712 "price quote" có hạn, escrow contract verify chữ ký backend — đổi giá miễn phí nhưng backend thành bên được tin cậy.
- 👉 **Đề xuất: (a).** Nhất quán với tinh thần decentralized của đề tài, logic contract đơn giản hơn, và giải thích với hội đồng dễ hơn.

**D4. `tokenURI` trỏ đâu?**
- (a) IPFS metadata JSON (immutable) — chuẩn NFT, nhưng sửa title (asset-5) thì metadata NFT không đổi theo.
- (b) API endpoint `https://api.fdasmart.io/v1/nft/{tokenId}` (dynamic) — sửa gì cũng phản ánh ngay, nhưng phụ thuộc server.
- (c) Hybrid: tokenURI → API; phần bất biến (contentHash, creator, parentTokenId) đã nằm on-chain; JSON trả về có kèm link IPFS của preview.
- 👉 **Đề xuất: (c).** Phần cần chứng minh (hash, creator) đã on-chain nên không mất tính xác thực; asset-5 hoạt động đúng như feature-list mô tả.

**D5. Cooldown rút stake sau delist.** Không có cooldown → seller thấy bị report là delist + rút stake ngay, trốn slash.
- 👉 **Đề xuất:** contract enforce 7 ngày sau delist mới `withdrawStake()`, và không rút được khi đang frozen. Đây là yêu cầu cho team contract — backend chỉ hiển thị `withdrawable_at`.

**D6. AI similarity: chặn cứng hay chờ duyệt? Và khi AI chết?**
- Đề xuất ngưỡng: `score ≥ 0.95` → reject tự động; `0.80–0.95` → `pending_review` cho moderator; `< 0.80` → pass. (Ngưỡng là config, sẽ tinh chỉnh ở M04 với dữ liệu thật.)
- AI service chết → **fail closed** (asset đứng ở `processing`, không tự pass). Lý do: toàn bộ giá trị của sàn là chống đạo nhái; để lọt 1 lần là mất uy tín.
- 👉 Cần Tuan xác nhận 3 ngưỡng + chính sách fail closed.

**D7. Giới hạn file.**
- 👉 **Đề xuất:** tối đa 500MB/file, 1 file/asset (nhiều file → zip). Allowlist MIME theo `asset_type` (PNG/JPEG/WEBP/SVG/PSD/AI/FIG export, PDF/DOCX, MP4/MOV, MP3/WAV, ZIP, GLB/FBX/OBJ). SVG phải sanitize (chống XSS) trước khi làm preview. Zip: kiểm tra zip-bomb (tỉ lệ nén, tổng dung lượng giải nén ≤ 2GB) trước khi quét malware.

**D8. Rating trong filter (asset-4).**
- (a) Dùng rating seller (từ M02) — không cần thêm gì.
- (b) Thêm rating riêng cho từng asset — phải sửa M02 (review gắn với asset_id) và với D2(a) mỗi asset chỉ có tối đa 1 review ⇒ gần như vô nghĩa.
- 👉 **Đề xuất: (a).**

---

## 13. Phases & CHECKPOINT

> Dừng ở mỗi 🛑, in báo cáo (files, test pass/fail, lệnh verify), chờ `approved`.

### Phase 0 — Chốt quyết định
- Phân tích D1–D8, recommendation. Kiểm tra `packages/contracts` đã có `AssetRegistry` chưa và khớp §4 tới đâu — liệt kê chỗ lệch. **Không code.**
- 🛑 **CHECKPOINT 0**

### Phase 1 — Skeleton + Schema + Chain binding
- Migrations §3, sqlc, config (chain_id, contract, RPC primary/fallback, explorer base, confirmations, KEK), Fiber + middleware như M02, `abigen` binding, Multicall3 client, outbox, docker-compose (Postgres, Redis, MinIO, Meilisearch, RabbitMQ, ClamAV, Anvil), seed categories, openapi đầy đủ.
- 🛑 **CHECKPOINT 1:** `make up && make migrate && make test` xanh; binding gọi được `stakeAmount()` trên Anvil (contract deploy bằng script Foundry).

### Phase 2 — Upload pipeline off-chain (asset-1 phần 1, asset-7 sinh preview)
- Presigned multipart, upload-complete, worker 4a–4f, envelope encryption, preview generators, AI client (stub trả `pass` có cấu hình được), SSE tiến trình, dọn draft 24h.
- 🛑 **CHECKPOINT 2:** test 2–8, 15, 16 pass. Demo upload 1 ảnh + 1 PDF + 1 zip, show preview + object đã mã hoá.

### Phase 3 — Đăng ký on-chain (asset-1 phần 2)
- mint-params, mint-tx, receipt watcher, `applyChainEvent`, consumer indexer, processed_chain_events, publish `asset.listed`.
- 🛑 **CHECKPOINT 3:** test 1, 9–14 pass trên Anvil. **Demo trên Fuji với MetaMask thật**: upload → ký → asset active → xem token trên Snowtrace.

### Phase 4 — Marketplace read (asset-2, 3, 4)
- List + cursor + cache, detail + gộp profile, search sync worker + proxy search + reindex command.
- 🛑 **CHECKPOINT 4:** test 20 (phần search), 22, 23 pass. Đo p95 list/search < 150ms với 10k asset seed.

### Phase 5 — Update, giá, delist, freeze/slash (asset-5, 6)
- PATCH + optimistic lock, price-params/delist-params/chain-tx, lock theo escrow event, xử lý Frozen/Unfrozen/Slashed/Transfer, reconcile job.
- 🛑 **CHECKPOINT 5:** test 17–21, 25 pass.

### Phase 6 — Verify ownership + download gRPC (asset-8, hardening asset-7)
- verify-ownership có cache/fallback, `IssueDownloadURL` + download-proxy giải mã streaming, audit.
- 🛑 **CHECKPOINT 6:** test 24, 26 pass. Security review riêng cho đường download (đây là chỗ tiền của seller nằm).

### Phase 7 — Analytics (asset-9)
- `/track` (Redis INCR + HyperLogLog unique viewer, bỏ owner & bot theo UA), rollup mỗi giờ vào `asset_stats_daily`, API analytics (views, CTR = preview_clicks/views, conversion = sales/unique_viewers, revenue).
- 🛑 **CHECKPOINT 7:** test 27 pass.

### Phase 8 — Fork (asset-10) — P2
- `/fork`, `parent_asset_id`, `parentTokenId` trong mint-params, loại parent khỏi similarity check.
- 🛑 **CHECKPOINT 8:** test 28 pass.

### Phase 9 — Hardening
- gosec/govulncheck, k6 load test read path, Grafana (pipeline duration, reconcile drift, RPC error rate), Helm chart (asset-service + asset-worker + ClamAV), README + runbook (RPC down, indexer lag, Meili lệch).
- 🛑 **CHECKPOINT 9:** DoD §14.

---

## 14. Definition of Done

- [ ] 28/28 integration test pass, coverage ≥ 80% ở service/chain/crypto
- [ ] Không có đường nào lấy được file gốc ngoài `IssueDownloadURL` (kiểm tra thủ công: bucket policy, CDN, IPFS chỉ chứa preview/metadata)
- [ ] File gốc trong storage là ciphertext 100%
- [ ] Backend không giữ private key nào của user; không có code ký tx thay user
- [ ] Trạng thái `active` chỉ đạt được qua event on-chain đã verify (review code: grep mọi chỗ set status)
- [ ] Reconcile drift = 0 sau 24h chạy trên Fuji
- [ ] Asset rời `active` biến mất khỏi search < 5s
- [ ] `openapi.yaml` khớp implementation; gRPC proto export ở `packages/proto/asset`
- [ ] `gosec` không HIGH, `govulncheck` clean
- [ ] Helm deploy k3s OK; README + runbook 3 sự cố

---

## 15. Prompt để chạy trong Claude Code

```
Đọc kỹ 03_ASSET_MANAGEMENT.md, kèm 01_AUTH_WALLET.md và 02_PROFILE_PORTFOLIO.md
để hiểu contract với auth và profile.

Chế độ PHASE-GATED: dừng ở mỗi 🛑 CHECKPOINT, in báo cáo (files, test
pass/fail, lệnh verify), chờ tôi gõ "approved". Không nhảy phase.

Bắt đầu Phase 0: phân tích 8 open decisions §12, đưa recommendation của bạn,
và đối chiếu contract trong packages/contracts với interface §4 — liệt kê
mọi chỗ lệch. Đừng viết code.

Ràng buộc cứng — vi phạm là fail:
- Go + Fiber v2 + sqlc + goose. KHÔNG GORM. Binding contract bằng abigen.
- Chain là source of truth cho tồn tại/owner/giá/trạng thái. Backend KHÔNG set
  status=active nếu chưa verify log AssetRegistered (đúng contract, đúng
  contentHash, đúng creator).
- Non-custodial: không giữ private key, không ký tx thay user.
- SHA-256 do server tự tính; không tin hash client gửi.
- File lớn upload thẳng MinIO qua presigned multipart, không stream qua Go.
- File gốc mã hoá envelope AES-256-GCM; chỉ ra ngoài qua IssueDownloadURL.
- Tiền dùng NUMERIC(78,0) / *big.Int. Cấm float cho wei.
- Request path không gọi RPC, trừ verify-ownership (có cache + fallback).
- Mọi consumer idempotent; event on-chain dedupe theo (chain_id, tx_hash, log_index).
- AI service lỗi → fail closed, không tự pass.
- Simplicity first: không thêm gì ngoài spec.
```

---

## 16. Ghi chú cho module sau

- **M04 AI Services:** phải cung cấp `ai.CheckSimilarity` async + event `ai.similarity_completed` đúng schema §5, và nhận `exclude_asset_ids` (cho fork). Ngưỡng D6 sẽ được hiệu chỉnh ở đó.
- **M05 Escrow:** 
  - `createEscrow()` phải đọc **giá on-chain** (D3a) — không nhận amount tuỳ ý từ buyer.
  - Phải publish `escrow.created/completed/cancelled/refunded` có `asset_id` (asset-service dùng để lock/unlock).
  - `escrow.completed` payload đã cam kết với M02: `{escrow_id, buyer_id, seller_id, asset_id, completed_at}` + thêm `amount_wei` cho analytics.
  - Download sau mua đi qua `asset.IssueDownloadURL` — escrow-service **không** tự đọc bucket.
  - escrow-8 "Withdraw stake" trùng với asset-6 → dùng chung `withdrawStake()` và chung endpoint `chain-tx kind=withdraw_stake` ở asset-service; M05 không làm lại.
- **M06 Dispute:** `reportViolation()` phải phát `AssetFrozen(tokenId, reportId)`; slash phát `AssetSlashed`. Asset-service chỉ nghe, không có API freeze.
- **M13 Indexer:** phải index contract `AssetRegistry` (mọi event §4 + Transfer) và publish `chain.asset_registry.log`. Khi M13 xong, receipt watcher vẫn giữ (cho UX nhanh), indexer là lưới an toàn.
- **Feature-list cần sửa** (nếu D1 chốt Avalanche): asset-1 "Stake 10 MATIC", asset-3/asset-8 "Polygonscan", escrow-1/4/8 "MATIC". Gom sửa 1 lần.
