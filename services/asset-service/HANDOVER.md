# Module 03 — Asset Management: Handover

> **Trạng thái:** HOÀN TẤT — CP0 → CP7 đã duyệt (2026-09-27 → 2026-09-28).
> **Đọc file này trước** khi sửa bất cứ gì liên quan tới tài sản số (upload, kiểm định, đăng ký on-chain, marketplace, download, analytics) — cho người lẫn AI.
> Chi tiết thiết kế: [03_ASSET_MANAGEMENT.md](03_ASSET_MANAGEMENT.md) (spec v2) · Vận hành: [RUNBOOK.md](RUNBOOK.md) · API: [api/openapi.yaml](api/openapi.yaml) · Quyết định: [ADR-003](../../docs/decisions/003-asset-management-v2.md) · E2E: [test/e2e/](test/e2e/README.md)

---

## 1. Module này làm gì (30 giây)

Seller đăng **gói .zip** (source code / template web / mobile app / workflow) → hệ thống quét virus, kiểm tra zip, AI so trùng lặp → **seller tự ký `register()` bằng ví của mình** lên `AssetRegistry` (Avalanche Fuji) → niêm yết giá **VND + AVAX** → buyer xem preview (cây thư mục + README), mua (khi có payment-service) và tải file gốc **đã mã hoá** qua link ngắn hạn.

Nguyên tắc không được phá (DoD — grep để kiểm):
1. `REGISTERED` **chỉ** đạt qua `registry.confirmed` đã verify receipt — writer duy nhất `StatusUsecase.ApplyRegistry`.
2. Backend **không bao giờ gửi tx thay seller** (blockchain-service chỉ *ký* attestation EIP-712).
3. File gốc chỉ ra ngoài qua `GET /downloads/:token` có kiểm quyền; bucket MinIO private; `asset-originals` 100% ciphertext (AES-256-GCM envelope).
4. Identity chỉ từ header `X-User-*` do gateway ký HMAC (`goauth.InternalAuth`) — không đọc `c.Get("X-User-ID")` trần.
5. Không bundle nào bỏ qua ClamAV; hạ tầng lỗi ⇒ retry/requeue, **không bao giờ** tự PASS.
6. Không có "PASS" khi không so sánh gì: verdict lưu và trả ra luôn qua `entity.EffectiveVerdict`; báo cáo `GET /assets/:id/verification` nêu đã kiểm gì, chưa kiểm gì, không chứng minh gì. `status = PASSED` chỉ là trạng thái quy trình (được phép đăng ký), không phải kết luận an toàn hay nguyên bản. `detection_level` không rời service.

---

## 2. Luồng chính

```
Seller ─POST /assets (metadata)──────▶ DRAFT + presigned multipart (MinIO asset-staging, part 16MB, 1h)
Browser ─PUT parts (đọc header ETag)─▶ MinIO
Seller ─POST /assets/:id/upload-complete─▶ PENDING + job asset.process
asset-worker: size/sha256 → zip guards + canonical hash + preview → dup check → ClamAV
            → DETECTING + asset.uploaded{bundle_url presigned 15'} ──▶ ai-service
ai-service ─detection.completed{verdict}─▶ asset-service:
            PASS/REGISTER_FLAGGED/NOT_COVERED→PASSED · PENDING_REVIEW/NEW_VERSION→HOLD (NEW_VERSION có parent → PASSED)
            REJECT/SELF_DUPLICATE→REJECTED · ERROR→FAILED (sweep retry sau 15')
            + job asset.finalize: PASSED/HOLD → mã hoá vào asset-originals; rejected → xoá staging
PASSED → registry.attestation_requested ─▶ blockchain-service ký EIP-712 → registry.attestation_issued
Seller ─GET /:id/register-params (200 | 202 đang ký)─▶ ví seller gửi register(...) ─▶ AssetRegistry
Seller ─POST /:id/register-tx {tx_hash}─▶ REGISTERING → registry.tx_submitted
blockchain-service: poll receipt (≤30'), verify to==registry + log AssetRegistered(assetId, seller, contentHash)
            → registry.confirmed (ok | TX_REVERTED/WRONG_CONTRACT/NOT_THIS_ASSET/TX_TIMEOUT → về PASSED)
REGISTERED → PATCH giá (If-Match ETag) → POST /:id/list → LISTED + outbox asset.listed (fdasmart.events)
asset-worker: outbox relay → RabbitMQ; search-sync → Meilisearch (chỉ LISTED)
payment.completed (tương lai, payment-service) → entitlements → POST /:id/download → token 5' / 3 lượt
```

**State machine** (`internal/usecase/state.go`, CAS + ghi `asset_status_history`):
`DRAFT→{PENDING,ABANDONED}` · `PENDING→{DETECTING,UPLOAD_FAILED,REJECTED}` · `DETECTING→{PASSED,HOLD,REJECTED,FAILED}` · `FAILED→DETECTING` · `HOLD→{PASSED,REJECTED}` · `PASSED→{REGISTERING,ABANDONED}` · `REGISTERING→{REGISTERED,PASSED}`.
`sale_status` (`DRAFT/LISTED/PAUSED`) tách riêng; chỉ `REGISTERED` mới `LISTED`. `version` = **phiên bản nội dung** (ADR-002), **không** phải optimistic lock — ETag = `updated_at` (µs).

---

## 3. Sửa gì thì mở file nào

### Backend `services/asset-service` (Go, 2 binary cùng image)
| Việc | File |
|---|---|
| Route, rate limit, mapping lỗi → HTTP | `internal/handler/asset_handler.go`, `market_handler.go`, `commerce_handler.go`, `response.go` |
| Tạo draft, validate metadata, upload-complete, xoá | `internal/usecase/upload_usecase.go` |
| Pipeline worker (process / finalize / sweep / retry FAILED) | `internal/usecase/worker_usecase.go`, `cmd/asset-worker/main.go` |
| Zip guards, canonical hash, preview README | `internal/usecase/zip.go` |
| Verdict AI → trạng thái, registry.confirmed | `internal/usecase/status_usecase.go` |
| Báo cáo xác minh từng mục (`GET /assets/:id/verification`), quy tắc "không so gì thì không PASS" | `internal/entity/evidence.go`, `internal/usecase/verification_usecase.go` |
| Xem trước (PE-1 Part C, cờ `PREVIEW_ENABLED`, mặc định tắt → mọi route 404): ảnh đóng dấu (≤12 ảnh người bán tự chọn) và sơ đồ workflow n8n (chỉ allowlist id/tên/loại/vị trí/nối) | trạng thái + chọn `internal/usecase/preview_usecase.go`, `preview_paths.go`; render `preview_job.go`, `preview_workflow.go`, `packages/go-imaging/watermark.go`; kiểm duyệt/P1/supersede/sweep `preview_lifecycle.go`; phục vụ + khoá `preview_serving.go`, `redisx/previews.go`; route `handler/preview_handler.go`; DB `repository/preview_repository.go`, migration `0019` |
| Xem trước PDF (PE-1 Part D, cờ `PREVIEW_PDF_ENABLED`, mặc định tắt): 20 % số trang đầu (1..5) của một PDF trong gói, dựng trong container `pdf-renderer` tách biệt | client `internal/pdfclient/client.go`; đường render `renderPDF` trong `preview_job.go`; binary `cmd/pdf-renderer/` (server, child WASM, cache có checksum); compose service `pdf-renderer` + mạng `render` (internal); migration `0020`; kiểm cách ly `scripts/test-pdf-renderer-isolation.sh`; NOTICE |
| Xem trước tài liệu văn phòng (PE-2 Part A, ADR-065, cờ `PREVIEW_OFFICE_ENABLED`, mặc định tắt, cần cả `PREVIEW_PDF_ENABLED`): PPTX/DOCX/XLSX/ODP/ODT/PPT/DOC → LibreOffice ra PDF 25 trang đầu trong `office-renderer` → đường PDF | kiểm loại từ bytes + mã hoá `internal/officedoc/`; client `internal/officeclient/`; `renderOffice` + `drawPDF` dùng chung trong `preview_job.go`; binary `cmd/office-renderer/` (stdlib); image riêng `infrastructure/docker/office-renderer/Dockerfile` (stage `test` chạy LibreOffice thật); compose service `office-renderer` + mạng `office` (internal, tách khỏi `render`); migration `0021`; kiểm cách ly `scripts/test-office-renderer-isolation.sh`; E2E `test/e2e/e2e_office.py`; mobile chỉ xem trang `apps/mobile/lib/features/marketplace/presentation/widgets/asset_preview_pages.dart` |
| Bản chạy thử trang web tĩnh (PE-2 Part B, ADR-065, cờ `PREVIEW_SITE_ENABLED`, mặc định tắt): người bán chọn thư mục có `index.html` + đồng ý `site-v1`, chỉ file tĩnh trong allowlist, phiên 15 phút cho người đã đăng nhập trên origin riêng `<label>.<PREVIEW_SITE_DOMAIN>` | quy tắc chung (allowlist, loại nội dung, bỏ file, nhãn HMAC, `CleanPath`) `internal/site/`; đóng gói `renderSite` trong `usecase/preview_site.go`; phiên + quota + marker `usecase/preview_site_session.go`; `CreateSite` trong `preview_usecase.go`; binary `cmd/preview-gateway/` (stdlib, header + CSP ở `server.go`); route `POST /:id/previews/:pid/site-session`; migration `0022`; bucket `asset-previews`; compose `preview-gateway` + mạng `preview` (internal), `compose.e2e.yml` `preview-proxy` thay Caddy; kiểm cách ly `scripts/test-preview-gateway-isolation.sh`; E2E `test/e2e/e2e_site.py`, UAT `uat_web_site.cjs`; web `SitePreview.tsx`, `PreviewManager.tsx` |
| Bật bản xem trước ngay trong form đăng (chỉ web, spec `docs/superpowers/specs/2026-12-05-upload-preview-design.md`): trình duyệt đọc central directory của ZIP, nhận diện như server (`DetectOptions`, `NormalizeEntry`, `site.Roots`, `StripFormat`), bật công tắc mở hộp xác nhận "tự công khai" (06/12: thay phần "Xem lại bản xem trước"); gói qua kiểm định thì gọi đúng API cũ `preview-options` + `previews`, rồi trang tiến trình hỏi `GET previews` mỗi 3 s (tối đa 10 phút, chỉ khi trang còn mở) và gọi `publish` với `output_hash` khi READY; loại ảnh không có trong form (cần chọn ảnh, làm ở trang sửa) | đọc ZIP `apps/web/lib/bundleHash.ts` (`listBundle`); nhận diện `apps/web/lib/previewDetect.ts` (đổi quy tắc server ở `preview_paths.go`/`internal/site/` thì sửa cả đây và test ghim kết quả server); form + hộp xác nhận `UploadPreviewChoice.tsx`; tự tạo + tự công khai + dòng trạng thái `UploadPreviewStatus.tsx` (`useAutoPreviews`, một lần mỗi asset, 409 = đã có thì vẫn công khai); nối vào `UploadAssetView.tsx` (Section 6) |
| Biên nhận bằng chứng (PE-1 Part B, cờ `EVIDENCE_ENABLED`): cấp L1/L2 sau seal, ký Ed25519, chuỗi `event_hash`, anchor theo lô; báo cáo chỉ dùng biên nhận verify được với khoá đã công bố và đúng `content_hash` hiện tại | ký/verify `internal/evidence/{jws,claims,chain,merkle,fileroot}.go`; cấp `internal/usecase/evidence_usecase.go` (worker); anchor `evidence_anchor.go`; đọc `receipts_usecase.go`, `handler/verification_handler.go`; DB `repository/evidence_repository.go`, `evidence_anchor_repository.go`, migration `0018` (bảng append-only, down từ chối khi đã có biên nhận); khoá `config.LoadEvidenceSigner`, `scripts/gen-receipt-key.sh --evidence` |
| register-params / register-tx / attestation | `internal/usecase/register_usecase.go` |
| PATCH/ETag, list/unlist, browse, search, categories, search-sync, reindex | `internal/usecase/market_usecase.go` |
| Ownership, entitlement, download token, track, analytics, rollup, moderation | `internal/usecase/commerce_usecase.go` |
| Ảnh preview (ADR-035): upload, re-encode, kiểm duyệt NSFW, ảnh bìa, xoá, phục vụ bytes, sweeper | `internal/usecase/image_usecase.go`, `internal/handler/image_handler.go`, `packages/go-imaging` (re-encode dùng chung) |
| Giỏ hàng (ADR-047): `/me/cart`, lý do không mua được, giới hạn 50 | `internal/usecase/cart_usecase.go`, `internal/handler/cart_handler.go`, `internal/repository/cart_repository.go`, `queries/cart.sql`, `entity/cart.go` |
| Giấy phép theo gói (ADR-050): kiểm 3 gói khi PATCH, "giá từ", payload event | `internal/usecase/licenses.go`, `market_usecase.go` (`validatePatch`, `listedPayload`), `entity/asset.go` (`AssetLicense`, `EffectiveLicenses`) |
| Mã giấy phép, cấp/thu hồi, `/licenses/:code`, `/me/licenses` | `internal/usecase/issued_licenses.go` (`NewLicenseCode`, `grantLicense`, `VerifyLicense`, `checkSoldLicenses`), `commerce_repository.go` (`issueLicense`, `RevokeEntitlement`), `queries/licenses.sql`, `entity/license.go` |
| Bảng cạnh trạng thái | `internal/usecase/state.go` |
| Bản nháp tài sản từ kết quả AI Prova qua MCP (ADR-060): tạo DRAFT không file, mở upload sau | `internal/usecase/draft_from_generation.go` (`CreateDraftFromGeneration`, `OpenUploadSession`), `upload_usecase.go` (`startUpload` dùng chung với `CreateDraft`), `internal/repository/draft_repository.go` (`DraftRepository`, SQL tay, tách khỏi `AssetRepository` để fake không đổi), `internal/handler/draft_handler.go`, migration `0017` (`source_generation_id` + unique một phần); web `UploadAssetView.tsx` (`draftAssetId`, gọi `upload-session` thay `POST /assets`), `DashboardView.tsx` + `lib/nav.ts` (khoá `draft`) |
| AI điền form đăng bán từ gói (chỉ web + ai-service, spec `docs/superpowers/specs/2026-12-07-asset-ai-fill-design.md`): thanh ở đầu bước 1 chọn .zip một lần (cũng là gói tải lên), trình duyệt đọc tóm tắt (cây thư mục, README, manifest đã cắt, ≤ 8.000 ký tự, chỉ mở file trong whitelist, mỗi file ≤ 256 KB), lượt `asset_draft_fill` 50 Credit qua pipeline ADR-048, xem lại rồi mới điền; giấy phép + giá chỉ khi gói ghi rõ (`found`); danh mục mới = `other` + `category.new_name` thành tag. asset-service không đổi | tóm tắt `apps/web/lib/assetImport.ts` (`readBundleDigest`) + `readBundleMember` trong `lib/bundleHash.ts`; guard + áp dụng `lib/assetAi.ts`; panel `AssetImportPanel.tsx`, xem lại `AssetAiSuggestions.tsx`; nối vào `UploadAssetView.tsx` (ẩn khi mở lại asset đã tải lên, `resumeKey` `asset_draft_fill:<parent\|draft\|new>`); tour `upload-ai-fill` trong `lib/tours.ts`; ai-service `app/assist/schema.py` (`AssetCategoryF.new_name`) + `prompts.py` |
| SQL (sqlc) | `internal/repository/queries/*.sql` → regen `internal/repository/sqlcdb` (xem README "Code generation") |
| Repository | `internal/repository/{asset,market,commerce,outbox}_repository.go` |
| RabbitMQ (publisher, consumer, DLQ, reconnect, relay) | `internal/queue/{rabbitmq,consumer,publisher,relay}.go` |
| MinIO / ClamAV / Meilisearch / Redis | `internal/storage/minio.go`, `packages/go-filescan/clamd.go` (dùng chung với dispute-service, job-service), `internal/search/meili.go`, `internal/redisx/` |
| Mã hoá envelope | `internal/crypto/envelope.go` |
| Metrics Prometheus (stdlib) | `internal/metrics/metrics.go`, `internal/handler/metrics.go` |
| Env/config (fail-closed ở production) | `internal/config/config.go` |
| Migrations | `migrations/0001…0008` (golang-migrate, bảng version `asset_service_schema_migrations`; 0006 = `entitlements.revoked_at`, Module 05; 0008 = `assets.images` JSONB + view `asset_rows`, ADR-035; 0010 = `cart_items`, ADR-047; 0013 = `asset_licenses` + `asset_rows.licenses` + `cart_items.license`, 0014 = `issued_licenses`, ADR-050) |

### Service khác đã sửa vì module này
| Service | Thay đổi |
|---|---|
| `services/blockchain-service` | Viết lại: chỉ **ký** attestation (`internal/registrar`, `internal/wallet`), verify receipt, `ConsumeForever` reconnect; test trên simulated chain với bytecode thật `internal/contract/testdata/AssetRegistry.bin` |
| `services/api-gateway` | Route `/api/v1/assets*`, `/me/assets*`, `/me/cart*`, `/categories`, `/downloads/*`, `/moderation/*` → asset-service (`internal/proxy/proxy.go`); ghi đè `X-Forwarded-For`; không chạy ở production nếu thiếu `INTERNAL_HMAC_SECRET` |
| `services/ai-service` | `app/similarity/detection/consumer.py` dùng `bundle_url` trong event; `app/moderation/` chấm NSFW cho ảnh preview (ADR-035) |
| `services/user-service` | `PUT /api/v1/me/role` — user tự chọn persona `CLIENT/FREELANCER/BOTH` (atomic CTE, 10/giờ); ADMIN/MODERATOR chỉ admin gán |
| `contracts/` | **Không đổi** — dùng đường `register(..., attestation)` EIP-712 sẵn có |

### Frontend `apps/web`
| Việc | File |
|---|---|
| HTTP client (envelope, token trong memory, refresh 1 lần khi 401, `X-Client-Type: web`) | `lib/api.ts` |
| Session: login/OTP/MFA/SIWE, link ví, `ensureWalletSession`, `selectRole` | `lib/session.ts` |
| Hook react-query + upload multipart + sha256 | `lib/assets.ts` |
| Tiền tệ (VND `Intl`, wei↔AVAX bằng viem, không float) | `lib/format.ts` |
| wagmi (Fuji, injected) + ABI | `lib/wagmi.ts`, `lib/registry.ts`, `app/providers.tsx` |
| Proxy `/api/v1/*` → gateway (same-origin, không CORS) | `next.config.mjs` (`API_PROXY_URL`) |
| UI chung (Button, ErrorBox, WalletGate, RegisterOnChain, PreviewPanel…) | `app/components/marketplace/ui.tsx` |
| Màn hình | `marketplace/{AssetMarketplace,AssetSearch,AssetDetails,UploadAsset,AssetUpdate,AssetUnlist(=Tài sản của tôi),VerifyNFTOwnership,AssetAnalytics,AssetDuplicateFork(=Phiên bản mới)}View.tsx`, `presentation/AssetPreviewWatermarkView.tsx` |
| Auth thật / ví | `auth/AuthView.tsx`, `wallet/MultiWalletView.tsx`, `shared/ClientLayout.tsx` (restoreSession, logout, onboarding → persona) |
| Điều hướng Asset Hub | `workspace/DashboardView.tsx` (mục seller chỉ hiện khi FREELANCER/BOTH) |
| Giỏ hàng (ADR-047) | `lib/cart.ts`, `marketplace/{AddToCartButton,CartDropdown,CartView}.tsx`; tab `cart` trong `DashboardView.tsx`, mở bằng `requestOpen({ tab: 'cart', assetId? })` |
| Giấy phép (ADR-050) | `lib/licenses.ts` (quyền, điều khoản theo `TERMS_VERSION`, nháp của người bán; thuần, có test), `marketplace/LicensesEditor.tsx` (người bán), `LicensePicker.tsx` (người mua), `CheckoutPanel.tsx` (tên dự án + đồng ý điều khoản), `MyOrdersView.tsx` + `LicenseCertificate.tsx` (mã, chứng nhận in được), `shared/LicenseVerifyView.tsx` (`/verify?code=`) |

### Hạ tầng
`docker-compose.yml` (minio, minio-init, meilisearch, clamav, asset-worker — profile `worker`; blockchain-service — profile `chain`), `infrastructure/docker/clamav/clamd.conf` (giới hạn 600M + cờ fail-closed, xem §6), `infrastructure/k8s/{deployments/asset-service,asset-worker,asset-infra}.yaml`, `configmaps/asset-config.yaml`, `secrets/app-secrets.example.yaml` (`asset-secrets`), `monitoring/prometheus/prometheus.yml` (asset-worker :9090, RabbitMQ :15692).

---

## 4. API & sự kiện (tóm tắt — nguồn chuẩn là openapi.yaml)

**HTTP** (qua gateway `/api/v1`): `GET /assets` (browse, cursor) · `GET /assets/search` · `GET /categories` · `POST /assets` · `GET|PATCH|DELETE /assets/:id` · `POST /assets/:id/upload-complete` · `GET /assets/:id/register-params` · `POST /assets/:id/register-tx` · `POST /assets/:id/{list,unlist}` · `GET /assets/:id/ownership` · `POST /assets/:id/download` · `GET /downloads/:token` · `POST /assets/:id/track` · `GET /me/assets` · `GET /me/assets/analytics` · `GET|POST|DELETE /me/cart`, `DELETE /me/cart/:id` (ADR-047, body nhận `license`) · `GET /licenses/:code` (công khai, 30/phút) · `GET /me/licenses?role=buyer|seller` (ADR-050) · `GET /moderation/assets` · `POST /moderation/assets/:id/decision` · `GET /assets/:id/receipts` (cùng quyền xem với báo cáo) · `GET /assets/receipt-keys` (công khai, 60/phút, đăng ký trước `/:id`) · (user-service) `PUT /me/role`.

**RabbitMQ**
| Exchange | Routing key | Producer → Consumer |
|---|---|---|
| `asset.events` | `asset.process`, `asset.finalize` | asset-service → asset-worker (queue `asset-worker.jobs`) |
| `asset.events` | `asset.uploaded` | asset-worker → ai-service |
| `asset.events` | `detection.completed` | ai-service → asset-service (`asset-service.status`) |
| `asset.events` | `registry.attestation_requested`, `registry.tx_submitted` | asset-service → blockchain-service (`blockchain-service.registrar`) |
| `asset.events` | `registry.attestation_issued`, `registry.confirmed` | blockchain-service → asset-service |
| `fdasmart.events` | `asset.listed/delisted/price_changed/updated` | asset-service (outbox) → user-service, search-sync (`asset-worker.search`), payment-service (tương lai) |
| `fdasmart.events` | `asset.registered` | asset-service (outbox, cùng transaction với REGISTERED trong `ApplyRegistry`) → user-service: portfolio loại `asset_registered`, hồ sơ hiện ô "Tài sản đã chứng nhận". Migration 0012 phát bù cho tài sản đã REGISTERED trước đó; deploy user-service trước asset-service để queue kịp bind, nếu không thì đặt lại `published_at` của các dòng đó |
| `fdasmart.events` | `payment.completed` | escrow-service (Module 05) → asset-service (entitlements; cùng transaction xoá asset khỏi giỏ của người mua, ADR-047) |
| `fdasmart.events` | `image.moderate` → `image.moderated.asset` | asset-service (outbox, `image_url` presigned 1h tới thumb) → ai-service (queue `ai-service.moderation`) → asset-service (`asset-service.status`, `ImageUsecase.HandleModerated`). `safe` ⇒ `approved` (+ `asset.updated` nếu LISTED), `nsfw` ⇒ `rejected` + xoá bytes, `error` ⇒ giữ `pending`; sweeper gửi lại sau `MODERATION_RETRY_AFTER` (ADR-035) |
| `fdasmart.events` | `escrow.refunded` | escrow-service → asset-service: `revokes_purchase=true` ⇒ `entitlements.revoked_at` (migration 0006), download 403 |
| `fdasmart.events` | `violation.frozen`, `violation.unfrozen` | dispute-service (Module 06) → asset-service (`asset-service.status`, `freeze_usecase.go`): freeze = PAUSED + `asset.delisted` nếu đang LISTED; seller không relist được (409 `ASSET_FROZEN`); gỡ freeze relist nếu freeze đã gỡ nó (bảng `asset_freezes`, migration 0007, ADR-006 Phase 5) |
| `fdasmart.events` | `violation.enforced` | dispute-service (Module 06) → asset-service (`freeze_usecase.go` `ApplyViolationEnforced`): gỡ asset = soft delete **giữ `content_hash`** (không upload lại được gói đó), PAUSED, xoá freeze, `asset.delisted` chỉ khi đang LISTED; idempotent (ADR-006 Phase 6) |
| `asset.events` | `asset.preview` | asset-service (tạo/chọn, cùng transaction qua outbox) và asset-worker (seal phiên bản con → `supersede` bản cha) → asset-worker (queue `asset-worker.preview`, action `scan`/`render`/`receipt`/`supersede`); kết quả NSFW quay về bằng `image.moderated.preview`. Sweep mỗi `PREVIEW_SWEEP_INTERVAL` (5m): hỏi lại trang chờ kiểm duyệt, đẩy lại việc kẹt quá `PREVIEW_STUCK_AFTER` (tối đa 3 lần rồi FAILED), hết hạn chọn ảnh sau 24h, xoá object theo attempt, xoá lượt xem > 90 ngày |
| `asset.events` | `asset.evidence` | asset-worker sau seal, asset-service khi `registry.confirmed` (chỉ khi `EVIDENCE_ENABLED`) → asset-worker (queue `asset-worker.evidence`); sweep 20 tài sản thiếu biên nhận mỗi `EVIDENCE_ANCHOR_INTERVAL` |
| `fdasmart.events` | `anchor.requested` → `anchor.confirmed` / `anchor.failed` | asset-worker (outbox, cùng transaction với lô) → blockchain-service → asset-service (`asset-service.status`, chỉ bind khi `EVIDENCE_ENABLED`). Lô của escrow/dispute/job bị bỏ qua (khớp id **và** root); lô chưa anchor sau `EVIDENCE_ANCHOR_RETRY` (30m) được gửi lại |
| `fdasmart.events` | `dispute.analysis_requested` → `asset.integrity_checked` | dispute-service (Module 06) → asset-worker (`asset-worker.integrity`, `integrity_usecase.go`): giải mã bản gốc, ZIP, canonical hash, ClamAV → trả facts. Lỗi KEK/ClamAV ⇒ retry, không bao giờ thành finding (ADR-006 Phase 4) |

**Ảnh preview (ADR-035):** `POST /assets/:id/images` (presigned PUT vào `asset-staging`, 15') → `POST …/:img/complete` (sniff, ≤ 5MB, ≤ 4096px, decode + encode lại thành `thumb`/`lg` JPEG ở bucket `asset-media`, `pending`) → kiểm duyệt → chỉ ảnh `approved` vào `Public()`, browse, Meilisearch, `thumbnail_url` và `GET /assets/:id/images/:img/:size` (không cần đăng nhập, `public, max-age=3600`). Tối đa 8 ảnh chưa bị từ chối; ảnh `approved` đầu tiên là ảnh bìa. `POST …/:img/cover`, `DELETE …/:img`.

Lỗi xử lý 2 lần → `asset-service.dlq` (header `x-original-*`, `x-error`). Mọi handler idempotent (CAS + `processed_events`).

---

## 5. Kiểm tra sau khi sửa

```bash
# Unit (Windows: AppControl chặn *.test.exe → chạy trong container)
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod \
  -w /src/services/asset-service -e GOTOOLCHAIN=local golang:1.26-alpine go test ./...
# tương tự cho blockchain-service, api-gateway, user-service

# Frontend
cd apps/web && npm test && npm run typecheck && npm run lint && npx next build

# E2E (stack cô lập, port lệch) — xem test/e2e/README.md
```
Số liệu lần cuối (2026-09-28, Go 1.26.8): unit pass cả 5 service Go; coverage usecase 83.9% / crypto 82.4% / metrics 94.4%; E2E **124/124** (P3 34, P4 16, P5 31 — p95 list 3.7 ms, search 5.5 ms, P6 28, P7 15) + persona 10/10; vitest 21/21; `gosec` không HIGH; `govulncheck` 0.

Sau khi sửa code: `graphify update .`; cập nhật `openapi.yaml` nếu đổi API; ghi quyết định kiến trúc vào ADR-003 (phụ lục) hoặc ADR mới.

---

### Giới hạn tài sản đang bán theo gói (ADR-048 D12/D16, 14/11/2026)
- `plan_limits` là bảng chiếu `billing.entitlement.changed` (chỉ nhận `version` mới hơn; không có dòng = Free 3; `project_limit` NULL = không giới hạn). Tên `entitlements` đã dùng cho quyền tải nên không dùng lại.
- `MarketUsecase.List` khoá dòng giới hạn trong cùng transaction rồi đếm `sale_status='LISTED'`; đủ chỗ thì 403 `PROJECT_LIMIT_REACHED {limit, active}`. Hai lần đăng bán tranh chỗ cuối: chỉ một lần qua.
- **Vượt giới hạn sau khi hết gói không tạm dừng, không ẩn tài sản nào**: vẫn hiện, vẫn bán được; chỉ chặn đăng bán thêm. Không sweep, không consumer `escrow.*` cho việc này.
- `GET /me/assets/limit` → `{active, limit}` (chỉ tài khoản bán được). Code: `usecase/limit_usecase.go`, `repository/limits.go` + `queries/limits.sql`, migration 0011. Test: `TestMarketList_AtLimit_403`, `TestMarketList_Concurrent_TwoAtLastSlot_OneWins`, `TestDowngrade_OverLimit_ListingsStayOnSale_NewOneRefused`.

### Giấy phép theo gói (ADR-050, 16/11/2026)
- Một tài sản bán tối đa 3 giấy phép (`asset_licenses`: personal / commercial / extended), mỗi gói một giá; người mua chọn đúng một gói mỗi đơn. Cột `license` / `price_vnd` / `price_avax_wei` trên `assets` giờ là **"giá từ"** (gói rẻ nhất), ghi lại mỗi lần PATCH `licenses`.
- **Không backfill:** tài sản chưa có dòng nào bán một giấy phép từ cột cũ (`EffectiveLicenses`). PATCH kiểu cũ (`license`/`price_*`) trên tài sản đã có dòng → 400 field `licenses`; gửi `licenses` kèm field cũ cũng 400. PATCH `licenses` phải có `rights_warranty: true` (ghi `warranty_at`).
- Extended có 1–10 suất; 1 = độc quyền và bắt buộc khai báo giấy phép đã cấp ngoài Prova (`prior_licenses` none/some + ghi chú). Sau khi bán, số suất chỉ trong khoảng [số đã bán, số suất ít nhất từng hứa]; khai báo bị khoá sau khi bán độc quyền.
- `payment.completed` mang `license_tier`, `license_slots`, `project_name`, `terms_version`, `terms_accepted_at`. `GrantFromPayment` cấp entitlement **và** dòng `issued_licenses` (snapshot: hash, phiên bản, điều khoản, số giấy phép đã cấp trước trên Prova, khai báo của người bán) trong cùng transaction. Bán độc quyền ⇒ PAUSED + `asset.delisted`; `SetSaleStatus` chặn niêm yết lại (409 `EXCLUSIVE_SOLD`). Giấy phép cấp trước đó vẫn hiệu lực (không hồi tố).
- `escrow.refunded` thu hồi entitlement và giấy phép trong cùng transaction (`revoked_at`).
- Bán gói độc quyền chuyển tài sản sang `PAUSED`. `GET /assets/:id` của tài sản không `LISTED` vẫn trả bản công khai cho người **còn entitlement** (trang này là nơi họ tải file và xem đơn); người khác nhận 404.
- Mã `PRV-XXXX-XXXX-C` (Crockford base32, ký tự kiểm có trọng số); verify chuẩn hoá chữ thường/ký tự dễ nhầm. `GET /licenses/:code` **không trả buyer/seller id** (chỉ tên dự án) — đừng thêm. Giỏ: cờ OWNED tính theo gói, Commercial luôn mua lại được (mỗi giấy phép một sản phẩm).
- Test: `licenses_test.go`, `licenses_integration_test.go`, `issued_licenses_test.go`, `issued_integration_test.go`; E2E `test/e2e/e2e_licenses.py`.

## 6. Bẫy đã gặp (đừng giẫm lại)

| Triệu chứng | Nguyên nhân / cách xử lý |
|---|---|
| Migration asset bị bỏ qua | Các service dùng chung DB: mỗi service phải có bảng version riêng `x-migrations-table=<svc>_schema_migrations` (Makefile đã làm) |
| `42P08 inconsistent types deduced for parameter` | Trong sqlc query cần ép kiểu tường minh (`@to_status::text`) |
| Image `minio/minio`, `minio/mc` không pull được | Dùng `pgsty/minio`, `pgsty/mc` (đã pin) |
| Bản nháp từ MCP (ADR-060) không có `upload_sessions` | Đúng thiết kế: `upload-complete` trả 409 `INVALID_STATE` (không phải 404) tới khi `POST /assets/:id/upload-session` mở phiên; gọi lại khi phiên cũ chưa xong thì thay phiên và abort multipart cũ. Sweep DRAFT > 24h → ABANDONED áp như cũ (đã có test), nên bản nháp chưa tải gói sẽ bị bỏ sau 24h, bằng thời hạn biên nhận. Giá AI gợi ý không bao giờ lưu: tài sản chỉ có giá sau REGISTERED. Thiếu `GEN_RECEIPT_PUBLIC_KEYS` = hai route trả 503 |
| ClamAV báo lỗi với bundle > 100MB | Tăng `StreamMaxLength/MaxScanSize/MaxFileSize` = 600M (`clamd.conf`, ConfigMap `clamd-config`) |
| Browser upload lỗi "Storage did not expose ETag" | MinIO phải cho phép origin web (`MINIO_API_CORS_ALLOW_ORIGIN`) — MinIO mặc định đã expose `Etag` (đã kiểm) |
| asset-service chết khi RabbitMQ restart | Đã sửa: redial trong `channel()` + `ConsumeForever` (asset-service, asset-worker, blockchain-service) |
| Simulated chain báo lỗi PUSH0 khi deploy | Đặt GasLimit cố định khi deploy trong test |
| Shutdown giữa chừng bị tính là verify thất bại | ctx cancel ⇒ trả lỗi, không publish thất bại |
| Header zip khai size ≥ 2^63 lọt qua giới hạn | Đã sửa: so sánh bằng `uint64` (`zip.go`), có test |
| Asset `FAILED` kẹt mãi | Đã sửa: sweep đưa `FAILED→DETECTING` sau 15' (chưa có trần số lần — `ponytail:` note) |
| Ingress k8s trả `/` cho mọi API | Đã bỏ `rewrite-target: /` |
| RabbitMQ container "unhealthy" trên máy yếu | Healthcheck dùng `nc -z localhost 5672` (CLI diagnostics quá chậm) |
| Docker Desktop treo khi build | Build **tuần tự** từng image; tăng RAM Docker Desktop |
| Coverage `go test -cover` nhiều package ra số thấp bất thường | Đo từng package (`-coverprofile`) — package không có test làm lệch |
| Stack dev của user chiếm port mặc định | E2E dùng project `p3e2e` + `test/e2e/compose.e2e.yml` (port 28xxx/29xxx) — **không** đụng stack `freelance-digital` |
| Upload "quét mãi không xong" (kẹt PENDING/DETECTING) | 3 nguyên nhân đã gặp 2026-09-28: (1) dev stack chạy `make up` không có profile `worker`/`ai` → dùng `make up-assets`; (2) compose thiếu `RABBITMQ_URL` cho ai-service → consumer detection tắt im lặng (đã thêm); (3) broker tạo lại không có queue → message bị drop là unroutable (publisher nay tự khai báo `asset-worker.jobs`, rabbitmq có volume, sweep gửi lại việc cho PENDING > 10' / DETECTING > 30'). Pipeline thật: gói nhỏ PENDING→PASSED ≈ 3 s |
| Seller mới không upload được (403) | Tài khoản mặc định là CLIENT → FE nút "Trở thành người bán" gọi `PUT /me/role` rồi refresh token |
| Go 1.22 không vá được lỗ hổng | Toolchain chuẩn = **Go 1.26.x** (`golang:1.26-alpine`, CI `setup-go 1.26`); `go` directive nâng 1.25.0 chỉ ở module cần (ADR-003 phụ lục) |
| Sửa client ClamAV ở đâu? | `internal/scan` đã xoá (2026-10-13, ADR-008 Bước 0). Client clamd nằm ở `packages/go-filescan` (stdlib, `replace => ../../packages/go-filescan`, Dockerfile `COPY packages/go-filescan/`), dùng chung với dispute-service và job-service. Lỗi có tiền tố `filescan.Clamd:`, giới hạn stream là `filescan.ErrSizeLimit` |
| clamd trả `OK` cho file nó không quét hết được (fail-open) | Đã bật trong `clamd.conf` + ConfigMap `clamd-config`: `HeuristicAlerts`, `AlertEncrypted`, `AlertOLE2Macros`, `AlertExceedsMax`, `AlertBrokenExecutables` (= yes), `MaxRecursion 10`. File mã hoá, vượt giới hạn (kể cả `MaxScanTime`, ghim 300 s từ 2026-10-15 thay cho mặc định 120 s để bundle gần trần 500MB quét kịp), có macro VBA, PE hỏng, lồng > 10 tầng ⇒ chữ ký `Heuristics.*`. Đổi config phải tạo lại container: `docker compose … up -d --force-recreate clamav` |
| `Heuristics.*` có phải malware không? | **Không.** Đó là "không quét được / đáng ngờ", không phải chữ ký malware đã biết (`Result.Heuristic()`). Upload: `UPLOAD_FAILED` lý do `HEURISTIC: <sig>` (malware thật vẫn là `MALWARE: <sig>`). Re-check cho M06 (`integrity_usecase.go`): `scan_ok=true`, `malware=false`, giữ `signature` cho staff đọc ⇒ R3 và freeze `malware_confirmed` không tự kích hoạt. Chữ ký thật đã thấy trên ClamAV 1.4 (E2E `e2e_p3.py`, 2026-10-13): zip bật bit mã hoá ⇒ `Heuristics.Encrypted.Zip`; EICAR ⇒ `Eicar-Test-Signature` |
| Gói source có file Office chứa macro bị từ chối | `AlertOLE2Macros` báo **mọi** macro VBA (`Heuristics.OLE2.ContainsMacros` theo tài liệu ClamAV, chưa quan sát trong E2E), kể cả `.xlsm/.docm` vô hại trong source bundle. Đánh đổi đã chấp nhận (ADR-008 K3, plan Task 3): seller gỡ macro hoặc bỏ file đó. Asset niêm yết trước 2026-10-13 có macro sẽ ra `Heuristics.*` khi re-check (không bị coi là malware) |
| Tên file trong preview hiện sai thứ tự / đổi đuôi | Ký tự bidi/zero-width (U+202E…) trong tên member: `zip.go` cho `PreviewEntry.Path` và `PreviewReadme.Path` qua `filescan.StripFormat`. Canonical hash vẫn dùng tên gốc (không đổi hash của asset cũ) |
| Món đã mua vẫn nằm trong giỏ | Giỏ chỉ rời món khi asset-service nhận `payment.completed` (`GrantEntitlement` xoá dòng `cart_items`). Relay outbox của escrow nằm ở **escrow-worker**: thiếu nó thì đơn đã `CLAIM_WINDOW` mà sự kiện vẫn nằm trong `escrow.outbox`. Hoàn tiền không đưa món trở lại giỏ |
| Test xoá `assets` bị FK chặn | `cart_items` và `entitlements` tham chiếu `assets` không cascade (asset không bao giờ bị xoá cứng). Test dọn bảng phải xoá các bảng con trước; bảng bằng chứng (migration 0018) chặn `DELETE` từng dòng bằng trigger nên test phải `TRUNCATE evidence_anchor_leaves, evidence_anchor_batches, evidence_receipts, asset_files` trước |
| Khoá xem trước (Redis) | Chỉ lưu sha256 của khoá (`asset:pv:key:<hash>`) và tập `asset:pv:set:<previewID>` để `RevokeAll` khi tắt/huỷ đăng/xoá/thay phiên bản. Khoá sinh cùng lúc với RevokeAll có thể sống sót, nên mỗi request trang PHẢI kiểm lại dòng preview (status, published, attempt, content_hash) và quyền xem tài sản theo viewer ghi trong khoá; đừng bỏ bước đó vì "đã có khoá" |
| Object của attempt cũ còn lại mãi | Sweep xoá object theo attempt rồi đặt `purged_below`, không quay lại attempt cũ. Worker đã mất claim mà vẫn đang upload thì tự xoá object attempt của mình khi Move cuối thua CAS (`lostClaim` trong `preview_job.go`). Worker chết giữa chừng sau lần purge thì object còn lại: đó là giới hạn đã ghi nhận |
| Dấu chấm giữa trong watermark | `basicfont` không có U+00B7: vẽ thẳng thì ra ô vuông đặc. `labelMask` (packages/go-imaging) vẽ tay một chấm 2×2; đổi chữ của watermark thì kiểm lại từng ký tự có trong font |
| Khoá xem trước lọt vào log | Khoá nằm trong URL (`?s=`). Gateway và asset-service không có access log; Caddy có error log (`http.log.error`, vd. 502 khi upstream khởi động lại) ghi cả URI. `log default` trong `infrastructure/docker/caddy/Caddyfile` thay `?s=`, `token`, `code`, `state` và token trong path `/downloads/`, `/evidence-links/`, `/kyc/handoff/` bằng `REDACTED`. Thêm `log` cho site thì dùng đúng filter đó; đổi Caddyfile thì chạy `bash scripts/check-caddy-log-redaction.sh` |
| Khoá cũ sống lại sau khi đăng lại | Unpublish ghi DB rồi mới `RevokeAll`; Redis lỗi giữa chừng thì key còn đó. Grant `pages` mang `published` (published_at, ns) và `Page` đòi khớp với bản đăng hiện tại, nên đăng lại không mở lại key cũ. Đừng bỏ phép so này |
| Id node n8n lộ khi chọn nhãn chung | Id node là chữ tự do (người bán đặt được "Fetch-orders"). `Graph.WithLabels(generic)` đánh lại id `n1..nN` và nối lại cạnh; chế độ `names` giữ id (C-6) |
| Macro trong tài liệu văn phòng | Image `office-renderer` (Debian `-nogui`, không recommends) **không có** engine script: không `libsblo`/`basprov` (Basic, VBA cũng cần), không pyuno, không JRE. `TestReal_NoScriptEngineInImage` đỏ nếu lần bump image kéo engine vào; khi đó phải chứng minh lại profile cứng bằng fixture macro thật sự chạy được |
| office-renderer báo `OFFICE_CORRUPT` cho file quá nặng | OOM giết `soffice.bin` nhưng `oosplash` vẫn thoát bình thường, không có PDF. Server so bộ đếm `oom_kill` trong `/sys/fs/cgroup/memory.events` trước/sau mỗi tài liệu → `OFFICE_LIMIT`. Đừng bỏ phép so này |
| LibreOffice "no valid pipe path found" | Root read-only: LibreOffice đặt pipe ở `/tmp` (bỏ qua `TMPDIR`) → cần tmpfs `/tmp` (16m, noexec). Tiến trình mồ côi được `init: true` dọn, nếu không zombie sẽ lấp đầy `pids_limit 64` |
| File đúng định dạng mà LibreOffice không mở | Import filter bị ép theo phần mở rộng (`--infilter`, `officedoc.Filter`): docx đổi đuôi thành pptx là `OFFICE_CORRUPT`, không bao giờ rơi sang parser khác |
| Phiên chạy thử vẫn mở sau khi gỡ công khai | Gateway không có DB: nó đọc marker `site/<id>/live/<publication>` mỗi request. Publish/unpublish/disable/delete/supersede gọi `killSite` (xoá cả `site/<id>/live/`) và `publication` tăng, nên nhãn cũ trỏ vào marker đã chết. Marker được ghi lười trong `SiteSession` rồi đọc lại preview; đổi giữa chừng thì xoá marker và trả 404. Đừng copy file khi đăng lại: chỉ marker mới |
| Trang chạy thử gọi API ngoài / gửi form | CSP của gateway (`connect-src 'none'`, `form-action 'none'`) cộng sandbox iframe (không `allow-forms`, `allow-popups`, `allow-top-navigation`). `allow-same-origin` chỉ là origin riêng của nhãn, không phải Prova. Ảnh/script qua https vẫn có thể mang dữ liệu ra ngoài: ghi chú trung thực trên UI nói vậy |
| go-pdfium mở được file của host | Mặc định go-pdfium mount `/` của host vào guest WASM. `newPool` (`cmd/pdf-renderer/child.go`) luôn đặt `wazero.NewFSConfig()` rỗng; `TestChild_HostFilesystem_NotReachable` giữ điều này. Đừng bỏ `FSConfig` |
| PDF mã hoá không bao giờ tới renderer | ClamAV (`AlertEncrypted yes`) từ chối cả gói lúc upload (`Heuristics.Encrypted.PDF`). Mã `PDF_ENCRYPTED` chỉ còn là lớp phòng thủ thứ ba (unit test của renderer); E2E kiểm lúc upload |
| Một file PDF trên 10 MiB | `InspectZip` từ chối mọi member > 10 MiB ngay khi upload, nên `too_large` của PDF chỉ xảy ra khi header zip nói dối (worker đọc qua giới hạn 10 MiB + 1) |
| pdf-renderer 503 sau khi khởi động | Nó dựng lại cache biên dịch (~18 s, x86-64; 24 s trên A1) trước khi `/health` trả 200; worker chờ 2 s rồi 8 s trong cùng job, rồi trả message về hàng đợi |
| Gateway 500 sau khi tạo lại asset-service | Proxy của gateway giữ địa chỉ container cũ một lúc (cache DNS của fasthttp). E2E restart gateway sau `--force-recreate`; deploy tạo lại cả gateway khi image đổi |
| Worker render cũ ghi đè bản mới | Mỗi lần nhận việc là attempt+1, mọi ghi là CAS trên (status, attempt), object nằm dưới `previews/<pid>/<attempt>/`. Đừng ghi vào preview mà không kèm attempt; trạng thái FAILED/DISABLED bị trigger DB khoá |
| Test xoá `assets` bị FK chặn bởi preview | `asset_previews`, `preview_candidates`, `preview_pages`, `preview_views` tham chiếu `assets`; thêm chúng vào `TRUNCATE` của test dọn bảng |
| Tắt `EVIDENCE_ENABLED` sau khi đã bật | Binding `anchor.*` cũ còn trên `asset-service.status`; consumer ack im lặng routing key lạ nên vô hại. Báo cáo quay về như Part A (`evidence_status = unavailable`), biên nhận đã có vẫn nằm nguyên trong DB. `EVIDENCE_SIGNING_KEY` chỉ ở asset-worker; kid của nó phải có trong `EVIDENCE_PUBLIC_KEYS` (của cả hai process) nếu không worker từ chối khởi động. Khi xoay khoá giữ kid cũ trong `EVIDENCE_PUBLIC_KEYS`, nếu không biên nhận cũ thành "không verify được" và bị bỏ qua |
| Thêm ảnh làm form sửa báo 412 | Không xảy ra: sửa ảnh **không** đổi `updated_at` (là ETag của PATCH). Đừng "sửa" query `SetAssetImages` cho nó bump `updated_at` |
| Ảnh tải lên mãi "Đang kiểm duyệt" | ai-service không chạy hoặc model không nạp được (`NSFW model unavailable — moderation consumer disabled` trong log) ⇒ fail-closed, ảnh nằm `pending`. Khi ai-service lên lại, message trong queue durable được xử lý tiếp và sweeper (`MODERATION_RETRY_AFTER`, mặc định 5m) gửi lại yêu cầu |
| `e2e_p3.py` đỏ 3 check "AI ERROR → FAILED" khi ai-service đang chạy | ai-service thật (có index similarity) cũng trả `detection.completed`, tranh với verdict giả của script. Chạy `e2e_p3.py` khi `p3e2e-ai-service-1` dừng; `e2e_images.py` cần nó chạy (script tự start) |
| clamav E2E không lên: `Incorrect argument format for option LogTime` | `clamd.conf` bị checkout CRLF (clamd không chấp nhận `yes\r`). Từ 2026-10-14 `.gitattributes` gốc có `infrastructure/docker/clamav/*.conf text eol=lf` nên checkout mới tự ra LF; chỉ worktree cũ cần xoá file rồi `git checkout -- infrastructure/docker/clamav/clamd.conf` (hoặc `sed -i 's/\r$//' infrastructure/docker/clamav/clamd.conf`) rồi restart clamav |
| Hai người mở bản chạy thử cùng giây dùng chung một origin, ăn chung rate limit (429) | Nhãn trước D1 chỉ gồm preview, publication và hạn tính theo giây. Nhãn v2 có 4 byte nonce ngẫu nhiên (`internal/site/label.go`, chuỗi phân tách `prova-site-label-v2`). Đừng bỏ nonce; đổi cấu trúc nhãn thì đổi chuỗi phân tách và giữ 58 ký tự (nhãn DNS tối đa 63) |
| Bật cờ Site trên staging/production mà không có chứng chỉ | Caddy chỉ nạp block `*.{$PREVIEW_SITE_DOMAIN}` qua `import /etc/caddy/preview-tls/*.caddy`; thư mục mặc định `caddy/preview-off` rỗng nên không có site, phiên trả nhãn nhưng trình duyệt không mở được. Đặt `origin.pem`, `origin.key`, `site.caddy` vào `PREVIEW_TLS_DIR` theo `docs/runbooks/deploy.md` trước khi bật cờ |
| p3e2e vẫn chạy code cũ sau khi build asset-service | Mỗi service có image tên riêng (`p3e2e-asset-worker`, `p3e2e-pdf-renderer`, `p3e2e-preview-gateway`…) dù cùng Dockerfile. Build xong phải `docker tag` image mới sang các tên đó (so image id) rồi mới `up --force-recreate` |
| Log Caddy lộ nhãn phiên | Nhãn là bearer 15 phút: filter log toàn cục xoá chuỗi 58 ký tự ở `host`, SNI, `Origin`, `Referer`. Thêm field log mới chứa host thì thêm filter và chạy `scripts/check-caddy-log-redaction.sh` |

Quirk máy dev Windows: `export GOPATH="$USERPROFILE/go"` trước lệnh `go`; `MSYS_NO_PATHCONV=1` cho `docker run -v`; `core.autocrlf=true` nên `gofmt -l` báo sai do CRLF — kiểm bằng `tr -d '\r' < f | gofmt -l`.

---

## 7. Việc còn mở / nợ kỹ thuật

| Mục | Ghi chú |
|---|---|
| Thanh toán | Đã có: `services/escrow-service` (Module 05, ADR-004) phát `payment.completed` / `escrow.refunded`; checkout 2 luồng ở `marketplace/CheckoutPanel.tsx` |
| ~~Consumer dùng chung channel~~ | **Đã sửa (ADR-006 Phase 5):** mỗi consumer một channel riêng, đóng khi dừng (`consumerChannel()` như escrow). Trước đó E2E bắt được consumer zombie giữ message `asset-worker.integrity` sau khi worker khởi động lại |
| Demo Fuji thật | Cần `ASSET_REGISTRY_ADDRESS` + `REGISTRAR_PRIVATE_KEY` có `REGISTRAR_ROLE` (Vault); luồng MetaMask chưa chạy tay trên Fuji |
| Moderation | Chỉ có HTTP (`/moderation/*`), chưa có moderation-service / UI admin |
| Xoay vòng `ASSET_KEK` | Chưa tự động (phải re-wrap `dek_encrypted`); mất KEK = mất toàn bộ file gốc |
| File gốc của asset bị REJECTED | Vẫn giữ (đã mã hoá); chưa có chính sách purge |
| Retry FAILED không có trần | `ponytail:` trong `worker_usecase.go` |
| Ảnh của asset bị owner xoá (soft delete trước khi đăng ký) | Object ở `asset-media` vẫn còn (bytes đã 404); chưa có job dọn |
| Sweeper ảnh quét cả bảng | `ponytail:` trong `image_usecase.go` (`images @> '[{"status":"pending"}]'`); thêm GIN index khi bảng `assets` lớn |
| Metrics tự viết (stdlib) | Đổi sang `prometheus/client_golang` nếu cần gauge/process metrics (`ponytail:` trong `metrics.go`) |
| Storage adapter | Chưa có unit test, chỉ E2E |
| Google OAuth trên web | Backend có, web chưa có trang `/oauth/callback` |
| Dispute / DISPUTED / REVOKED | Chờ Module Dispute + chain listener `AssetStatusChanged` |
| PE-2 trên staging | Chờ: build image arm64 web + ai-service, chứng chỉ Origin CA cho `provaspace.me` (owner làm theo `docs/runbooks/deploy.md`), rồi deploy cờ tắt → bật Office → bật Site + smoke test (C4/C5) |
| Public Suffix List cho `provaspace.me` | Bản nháp `docs/runbooks/psl-provaspace-me.md`; reviewer thường từ chối dưới ~3.000 người dùng. Trước khi vào PSL, cookie một phiên đặt cho `provaspace.me` gửi được sang phiên khác (gateway không đọc cookie) |
| preview-gateway trần ~340 req/s | Chạm 0,5 CPU ở 200 người xem (`docs/perf/2026-12-04-pe2.md`). Cần hơn: cache marker 1–2 s trong gateway hoặc nâng `cpus` |
| Chỉ một môi trường giữ được wildcard `*.provaspace.me` | Hiện là staging. Production cần domain/zone riêng hoặc chuyển record khi lên production |

---

## 8. Lịch sử phase

| Phase | Nội dung | Kết quả |
|---|---|---|
| Giỏ hàng | ADR-047: `cart_items`, `/me/cart`, web giỏ + trả lần lượt từng món (13/11/2026); `e2e_cart.py` 23/23 | xong, chờ duyệt |
| Giấy phép | ADR-050: 3 gói/tài sản, suất Extended + độc quyền, mã giấy phép + `/verify`, web bán/chọn/chứng nhận (16/11/2026); `e2e_licenses.py` | xong, chờ duyệt |
| PE-1 B | ADR-064: biên nhận bằng chứng ký Ed25519 (L1/L2), chuỗi `event_hash`, anchor theo lô trên Anvil, `/assets/:id/receipts`, `/receipt-keys`, `/verify?asset=` kiểm biên nhận + gói đã tải, `scripts/verify_asset.mjs` (02/12/2026); `e2e_evidence.py` 32/32 | xong, chờ duyệt (STOP B) |
| PE-1 C | ADR-064 phần C (D-17): xem trước có đóng dấu (ảnh trong gói, sơ đồ n8n), người bán chọn ≤12 ảnh rồi xem lại và xác nhận, khoá 15 phút trong Redis thu hồi tức thì, biên nhận P1_RENDER, kiểm duyệt NSFW fail-closed, thay phiên bản là ngừng, cờ `PREVIEW_ENABLED` (mặc định tắt) (02/12/2026); `e2e_preview.py` 62/62 | đã duyệt (D-18) |
| PE-1 D | ADR-064 phần D (D-18, D-19): xem trước PDF (20 % số trang đầu, 1..5) dựng trong `pdf-renderer` (WASM, FS rỗng, 192 MiB, 20 s, tiến trình con mỗi tài liệu, container không secret trên mạng internal), go-pdfium v1.21.5 + wazero v1.12.0, `go 1.26.0`, cờ `PREVIEW_PDF_ENABLED` (mặc định tắt) (02/12/2026); `e2e_preview.py` 84/84, script cách ly ISOLATED | đã duyệt (D-20) |
| PE-1 E | ADR-064 đóng chương trình (D-21): `asset_preview_failures_total{strategy,code}`, dashboard `monitoring/grafana/dashboards/asset-preview.json`, job Prometheus `rabbitmq-queues` (độ sâu theo queue), RUNBOOK §1–§3 cho receipt/preview/pdf-renderer, mục "PE-1 flags" trong `docs/runbooks/deploy.md`; regression toàn bộ + diễn tập rollback + k6 A/B (03/12/2026) | đã duyệt (D-22) |
| PE-2 A | ADR-065 phần A (D-23): xem trước tài liệu văn phòng qua `office-renderer` (LibreOffice 26.8, không engine script, profile mới mỗi tài liệu, giết cả process group ở 60 s, OOM → `OFFICE_LIMIT`, mạng `office` riêng), biên nhận P1 có PDF trung gian, web seller/buyer, mobile xem trang đã công khai (04/12/2026) | đã duyệt (D-24) |
| PE-2 B | ADR-065 phần B: bản chạy thử trang web tĩnh (allowlist + đồng ý `site-v1`, ClamAV từng file, manifest là thứ được ký), `preview-gateway` trên mạng `preview` chỉ thấy MinIO (user chỉ đọc `site/*`), nhãn HMAC 15 phút + marker thu hồi tức thì, phiên chỉ cho người đã đăng nhập (30/ngày), web tab Chạy thử (04/12/2026); `e2e_site.py` 51/51, `uat_web_site.cjs` 25/25, cách ly ISOLATED | đã duyệt (D-24) |
| PE-2 C | ADR-065 phần C (D-25): `<label>.provaspace.me` sau Cloudflare (Origin CA, Full strict), block Caddy chỉ nạp khi có chứng chỉ, filter log nhãn, compose prod không có key/mật khẩu dev, gate G-A trên A1 đạt (giới hạn giữ nguyên), `.env` staging có secret mới, cờ chưa bật; `c2_caddy_tls_check.py` 8/8 (04/12/2026) | đã duyệt (D-26); merge vào `main` 438c1d5d (PR #141); Site chờ domain chuyển sang Cloudflare |
| PE-2 D | Regression toàn bộ, diễn tập rollback về `main` trên schema 0022, k6 A/B đạt E-5, tải preview-gateway 200 VU; sửa nhãn v2 (nonce) sau khi đo; panel Grafana + job Prometheus `preview-gateway` (04/12/2026) | đã duyệt (D-26), ADR-065 Accepted |
| Upload preview tự công khai | Bật công tắc = xác nhận công khai; bỏ phần xem lại, trang tiến trình tự công khai khi READY, tải lại cùng tab vẫn tiếp tục, thử lại khi `preview-options` trả 422 ngay sau PASSED (06/12/2026, chỉ web): vitest web 2364/2364 + tsc + lint; E2E trình duyệt trên p3e2e: deck tự công khai sau 14 s, site tự công khai sau khi tải lại trang | chờ duyệt PR |
| Upload preview | Bật bản xem trước trong form đăng, chỉ web (05/12/2026): vitest web 2358/2358 + tsc; E2E trình duyệt trên p3e2e với `prova-smoke-deck.zip` (office, dựng + công khai), `react-todo-demo.zip` (site + đồng ý, phiên chạy thử, công khai), công tắc tắt (0 bản xem trước); `e2e_preview.py`, `e2e_office.py`, `e2e_site.py` chạy lại | chờ duyệt PR |
| 0 | Spec v2 + ADR-003 (EIP-712 non-custodial, giá VND+AVAX, chỉ ZIP, MinIO/Meili/ClamAV/sqlc) | duyệt |
| 1 | go-auth InternalAuth, gateway route, bảng migration riêng, compose infra | duyệt |
| 2 | Migration 0003, sqlc, state machine CAS + history, outbox, DLQ | duyệt |
| 3 | Presigned multipart, asset-worker, ClamAV, preview, envelope encryption | E2E 34/34 |
| 4 | blockchain-service ký attestation + verify receipt; register-params / register-tx | E2E 16/16 (Anvil) |
| 5 | PATCH/ETag, list/unlist, browse/search, Redis cache + rate limit, Meilisearch | E2E 31/31, p95 < 10 ms |
| 6 | Ownership, entitlement + download, tracking/analytics, moderation, phiên bản mới | E2E 28/28 |
| F | Frontend nối API thật (auth, ví, upload 4 bước, marketplace…) | vitest 21/21, build sạch |
| 7 | gosec/govulncheck, Go 1.26, metrics, retry FAILED, reconnect, k8s, runbook, `PUT /me/role` | E2E 15/15 + hồi quy 124/124 |
