# ADR-003: Module 03 Asset Management v2 — căn chỉnh spec với repo và các quyết định đã chốt

- **Trạng thái:** Proposed (2026-09-27) — chờ duyệt ở CHECKPOINT 0
- **Người quyết định:** Tuan (owner), đề xuất bởi Claude Code
- **Tham chiếu:**
  - [ADR-001 — Detection Code Ownership pipeline](001-code-ownership-detection-pipeline.md)
  - [ADR-002 — Roadmap thực thi Module 3](002-module3-execution-roadmap.md)
  - [Spec Module 03 v2](../../services/asset-service/03_ASSET_MANAGEMENT.md)
  - [Ke_hoach_thuc_thi_M19_M20_M21_Dual_Rail_Checkout.md](../research/Ke_hoach_thuc_thi_M19_M20_M21_Dual_Rail_Checkout.md)
  - [scope-decision.md](../research/scope-decision.md)

---

## 1. Bối cảnh

Spec `03_ASSET_MANAGEMENT.md` v1 được viết trước ADR-001/002 và trước quyết định thanh toán dual-rail. Đối chiếu với repo ngày 27/09/2026 cho thấy spec v1 giả định những thứ không tồn tại hoặc đã bị loại:

| Spec v1 giả định | Thực tế repo / quyết định đã chốt |
|---|---|
| Contract `registerAsset` payable + stake + `setPrice` + `delistAsset` + ERC-721 ở `packages/contracts` | `contracts/contracts/AssetRegistry.sol` chỉ có `commit / register(attestation) / transfer / flagDispute / resolveDispute`; không stake, không giá, không ERC-721 |
| Seller tự ký tx, non-custodial | blockchain-service gửi `register()` bằng `REGISTRAR_PRIVATE_KEY`; owner on-chain = ví server (trái ADR-001 §2.4) |
| Giá on-chain, bán 1-of-1 (`sold`) | Ke_hoach M19–M21: `price_vnd` + `price_avax_wei` trong catalog, nhiều buyer cho một asset |
| Đủ loại media (ảnh, video, audio, 3D…) | scope-decision + pipeline AI hiện có: chỉ ZIP source code / template |
| goose, gRPC | CLAUDE.md: golang-migrate; cấm gọi trực tiếp service-to-service |

Ngoài ra rà soát phát hiện 3 lỗi hiện hữu phải sửa trước khi làm tính năng:

1. **Lỗ hổng xác thực:** asset-service đọc `X-User-ID` thô, không kiểm chữ ký HMAC → ai gọi thẳng cổng 8082 cũng giả danh được bất kỳ user nào.
2. **Không đến được qua gateway:** API Gateway đẩy mọi `/api/v1/*` sang user-service.
3. **Bảng migration dùng chung:** `make migrate-up` chạy mọi service trên cùng bảng `schema_migrations` → migration của service sau bị bỏ qua khi version service trước lớn hơn.

## 2. Quyết định

| # | Quyết định | Lý do |
|---|---|---|
| Q1 | **Đăng ký on-chain non-custodial bằng EIP-712.** blockchain-service chỉ **ký `RegisterAttestation`** sau khi AI PASS; seller tự gửi `register()` bằng ví của mình; blockchain-service xác minh receipt. Bỏ đường backend gửi tx. | Owner on-chain = ví seller; đúng ADR-001 §2.4; contract đã hỗ trợ sẵn, không phải sửa/deploy lại |
| Q2 | **Giá & bán theo Ke_hoach M19–M21:** `price_vnd` + `price_avax_wei` trong DB asset-service, `sale_status DRAFT/LISTED/PAUSED`, license nhiều buyer. Không stake, không ERC-721, không trạng thái `sold` ở module này. | Tránh viết lại contract; nhất quán với thanh toán dual-rail; hợp với template/code (bán nhiều bản) |
| Q3 | **Chỉ ZIP** với `asset_type ∈ {source_code, template_web, mobile_app, workflow}`. Preview = cây thư mục + README. | Khớp scope-decision và pipeline similarity đang chạy |
| Q4 | **Hạ tầng:** MinIO (presigned multipart, file gốc private), Meilisearch (search), ClamAV (malware), sqlc (query type-safe). | Theo lựa chọn của owner |
| Q5 | **Giữ golang-migrate, không dùng goose.** sqlc đọc thẳng thư mục migration của golang-migrate. Mỗi service dùng bảng version riêng `x-migrations-table=<service>_schema_migrations`. | Rule cứng CLAUDE.md + Makefile; sửa bug bảng dùng chung |
| Q6 | **Không gRPC ở module này.** Quyền tải file của buyer đến từ event `payment.completed` (`fdasmart.events`) → bảng `entitlements`; tải qua endpoint có kiểm quyền. | CLAUDE.md cấm service-to-service; chưa có caller gRPC nào (escrow/payment chưa tồn tại) |
| Q7 | **Hai exchange:** pipeline kỹ thuật giữ `asset.events` (`asset.uploaded`, `detection.completed`, `registry.*`); sự kiện nghiệp vụ (`asset.listed/delisted/updated/price_changed`) đi `fdasmart.events` qua transactional outbox. | user-service/payment-service đã nghe `fdasmart.events`; không phá consumer ai/blockchain/notification hiện có |
| Q8 | **Giữ tên trạng thái hiện có** (`PENDING, DETECTING, PASSED, HOLD, REJECTED, REGISTERING, REGISTERED, FAILED`), thêm `DRAFT, UPLOAD_FAILED, ABANDONED`. Mọi chuyển trạng thái qua một hàm với bảng cạnh cố định, trong transaction, có lịch sử. | ADR-001 §2.5; tránh đổi tên phá notification/ai consumer |
| Q9 | **Optimistic lock bằng ETag = `updated_at`.** Cột `version` giữ nghĩa *phiên bản nội dung* (ADR-002). | Tránh xung đột ngữ nghĩa |
| Q10 | **Xác minh ownership trustless ở frontend** (viem `verifyOwnership`); backend chỉ trả projection + link explorer, không gọi RPC trong request path. | Người dùng không cần tin backend; bỏ RPC khỏi đường đọc |

## 3. Hệ quả

**Tích cực**
- Owner on-chain là ví seller → bằng chứng provenance có giá trị thật; backend không giữ quyền sở hữu tài sản của ai.
- Không phải sửa hay deploy lại contract.
- Sửa được 3 lỗi hiện hữu (xác thực, routing, migration) trước khi mở rộng.
- Frontend có đường ký thật bằng wagmi/viem thay vì mô phỏng.

**Tiêu cực / đánh đổi**
- Seller phải có AVAX Fuji trả gas và thao tác MetaMask (thêm 1 bước UX). Không gasless ở v2.
- `REGISTRAR_PRIVATE_KEY` vẫn tồn tại nhưng chỉ để **ký attestation** — lộ key thì kẻ xấu ký được attestation giả → vẫn cần Vault ở production.
- Compose thêm MinIO, Meilisearch, ClamAV (~3GB RAM dev).
- DB dev hiện có phải chạy `migrate force` một lần khi đổi sang bảng version riêng.

**Không làm (ghi nhận cho module sau)**
- Stake/slash, escrow, ERC-721 license NFT → nếu cần, thiết kế ở module Escrow riêng, không nhồi vào AssetRegistry.
- Freeze/slash tự động từ dispute → Module Dispute; asset-service sẽ nghe `AssetStatusChanged` khi có chain listener.
- gRPC → chỉ thêm khi có caller thật và được phép theo kiến trúc.

## Phụ lục — Phase 7 (2026-09-27)

- **Metrics:** exporter Prometheus viết bằng stdlib (`services/asset-service/internal/metrics`, counter + histogram, text format 0.0.4) thay vì thêm `prometheus/client_golang` (CLAUDE.md: không tự thêm dependency). Label chỉ lấy từ tập cố định (routing key, route template, verdict đã biết) để chặn cardinality. Chuyển sang client_golang nếu cần gauge/process metrics.
- **Queue lag:** đọc từ plugin `rabbitmq_prometheus` (:15692) thay vì tự đo.
- **Retry detection:** sweep tự đưa `FAILED` (ai-service lỗi) về `DETECTING` sau 15 phút — hiện thực cạnh `FAILED → DETECTING` vốn có trong state machine nhưng chưa có trigger.
- **Go toolchain (quyết định 2026-09-28, user giao "chọn hướng tốt nhất"):** Go 1.22 đã EOL (không còn vá bảo mật) và repo đã lệch sẵn (user-service `go 1.25.0`, mọi Dockerfile `golang:1.26-alpine` từ commit 30f49c7). Chốt: **một toolchain build duy nhất Go 1.26.x** (Dockerfile, CI `setup-go 1.26`, Jenkins `GO_IMAGE`), `go` directive chỉ nâng lên `1.25.0` ở module có dependency vá lỗi đòi hỏi (asset-service: pgx 5.9.2/x-net/x-text; blockchain-service: go-ethereum 1.17.6); api-gateway, notification-service, go-auth giữ `go 1.22` vì chưa cần. Kết quả: govulncheck 0 lỗ hổng ở 4 service. CLAUDE.md/AGENTS.md cập nhật tương ứng.
- **Vá toolchain và dependency (2026-10-17):**
  - **Nguyên nhân:** image `golang:1.26-alpine` cache trên máy dev bị cũ (go1.26.8). govulncheck vì vậy báo 11 lỗ hổng reachable trong stdlib (`net/http`, `crypto/tls`, `net/textproto`); cả 11 đều đã được vá ở go1.26.9. Riêng dependency còn hai nhóm lỗi:
    - `golang.org/x/text` v0.39.0 (GO-2026-6629) ở asset-, dispute-, escrow- và job-service;
    - `amqp091-go` v1.12.0 (8 lỗi) và `fiber` v2.52.5 ở notification-service.
  - **Đã nâng:** cả ba dependency lên đúng bản các service khác trong repo đang dùng, là x/text v0.41.0, amqp091-go v1.13.0 và fiber v2.52.12. `go` directive không đổi.
  - **Để luôn build bằng bản vá 1.26.x mới nhất:**
    - CI dùng `setup-go` với `check-latest: true`;
    - Jenkins chạy `docker run --pull=always`;
    - `make build` chạy `--pull`;
    - dòng `toolchain` được nâng lên go1.26.9.
  - **Kết quả trên go1.26.9:** 10/10 module pass build, vet và test, và govulncheck báo 0 lỗ hổng ở cả 10.
  - **Thử Go 1.27.2:** 10/10 module pass build, vet và test. Repo vẫn giữ Go 1.26 theo quyết định ở trên. Chuyển sang 1.27 cần một quyết định riêng, vì phải đổi Dockerfile, CI, Jenkins và dòng tech stack trong CLAUDE.md.
- **asset-service `go 1.26.0` (2026-12-02, PE-1 Part D, D-18/D-19):** go-pdfium ≥ 1.20 đòi `go 1.26.0`, nên directive của asset-service nâng từ 1.25.0. Hai dependency mới chỉ được `cmd/pdf-renderer` import (go-pdfium v1.21.5, wazero v1.12.0); binary API và asset-worker không link chúng. `go mod tidy` nâng theo yêu cầu tối thiểu x/crypto v0.58.0, x/net v0.61.0, x/sync v0.25.0, x/sys v0.49.0, x/text v0.44.0. govulncheck: 0 lỗ hổng reachable.
