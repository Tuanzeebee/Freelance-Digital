# PROJECT_ROADMAP.md — Prova (Freelance Digital Assets Platform)

> **Đối tượng:** AI Agent mới vào dự án (và người review).
> **Ảnh chụp:** 03/11/2026, đọc từ working tree nhánh `feature/payment` HEAD `9c4ed1d` = `origin/main` `f883186` + 9 commit SePay (8 commit chưa push).
> **Phạm vi:** hiện trạng, mâu thuẫn tài liệu, rủi ro, thứ tự ưu tiên. File này không chép lại HANDOVER/ADR. Cần chi tiết thì mở link.
> **Khi các nguồn mâu thuẫn:** về *hiện trạng*, code thắng. Về *quy tắc làm việc*, theo [CLAUDE.md](CLAUDE.md) và mục "nguyên tắc không được phá" trong HANDOVER của module, nhưng đọc mục [7](#7-outdated--conflicting-documentation) trước khi tin một dòng tech stack. Spec module tự ghi "ADR thắng khi xung đột".

**Nhãn trạng thái dùng trong file**

| Nhãn | Nghĩa |
|---|---|
| `CODE` | Có route, migration, logic trong repo; đã đọc trong lần phân tích này |
| `CI` | Xanh trên GitHub Actions, run CI của `origin/main` `f883186` (01/11/2026) |
| `DOC` | Kết quả test/UAT chỉ theo HANDOVER/ADR; lần phân tích này không chạy lại |
| `MOCK` | UI dữ liệu cứng, không gọi API |
| `PLAN` | Chỉ có plan/spec, chưa có code |
| `OWNER` | Code xong, chờ owner: UAT, duyệt ADR hoặc quyết định |
| `BLOCKED` | Bị chặn bởi điều kiện ngoài code (pháp lý, hạ tầng) |

**Đọc theo thứ tự:** (1) mục 1–2 của file này, (2) HANDOVER của module sắp sửa: [asset](services/asset-service/HANDOVER.md), [escrow](services/escrow-service/HANDOVER.md), [dispute](services/dispute-service/HANDOVER.md), [job](services/job-service/HANDOVER.md); user-service và notification-service chỉ có README ([user](services/user-service/README.md), [notification](services/notification-service/README.md)), (3) ADR được HANDOVER trỏ tới, (4) mục 6–7 của file này.

---

## 1. Dự án là gì (bản hiện tại)

**Prova** (tên kỹ thuật cũ: FDASmart; tên repo: Freelance-Digital) là marketplace cho freelancer/developer Việt Nam, gồm hai luồng:

- **Luồng B, tài sản số.** Seller bán gói `.zip` (source code, template web, mobile app, workflow). Trước khi niêm yết, gói phải qua ClamAV (fail-closed), kiểm tra zip và AI similarity cho code. Seller tự ký `register()` lên `AssetRegistry` bằng ví của mình. Buyer trả tiền qua VietQR (kênh tiền thật, hiện mới chạy sandbox và SePay Test mode) hoặc ví AVAX (chỉ demo trên Fuji). Escrow chạy off-chain: giữ claim window, rồi admin payout thủ công. Nguồn: [HANDOVER M03 §1](services/asset-service/HANDOVER.md), [HANDOVER M05 §1](services/escrow-service/HANDOVER.md).
- **Luồng A, job.** Client đăng job (có thể bảo mật kèm NDA), freelancer ứng tuyển, có AI Matching. Hai bên ký hợp đồng không có tiền, dùng bảng task, cập nhật tiến độ, nhận nhắc hạn, chấm dứt hoặc mở lại job. Nguồn: [HANDOVER job-service](services/job-service/HANDOVER.md).
- **Blockchain chỉ làm hai việc.** (1) Registry quyền sở hữu asset. Đây không phải NFT ERC-721 ([AssetRegistry.sol:16](contracts/contracts/AssetRegistry.sol#L16): `AccessControl, EIP712`). (2) Neo Merkle root của các hash chain (đơn hàng, vụ tranh chấp, hợp đồng job) để ai cũng tự verify được. **Không có contract escrow, stake, slash hay mint.**
- **Mục tiêu:** đồ án capstone, nhắm tới người dùng thật. **Chưa có môi trường nào được deploy**: deploy staging đang tắt ([deploy.md:7](docs/runbooks/deploy.md#L7)).

### 1.1 Ý tưởng ban đầu và hiện tại

Dự án đã đổi hướng nhiều lần. Bảng dưới là các thay đổi lớn; tài liệu cũ vẫn mô tả cột "ban đầu".

| Chủ đề | Thiết kế ban đầu | Hiện tại (đã xác minh) | Bằng chứng |
|---|---|---|---|
| Escrow | Smart contract giữ tiền | `escrow-service` off-chain: state machine, ledger Postgres, payout tay | [ADR-004](docs/decisions/004-escrow-dual-rail.md), [ADR-011](docs/decisions/011-payment-vietqr-primary-crypto-demo.md); `contracts/` chỉ có `AssetRegistry.sol` |
| Stake / Slash | Seller lock AVAX, bị slash khi vi phạm | Không có. Thay bằng strike, holdback/clawback, gỡ asset, suspend tài khoản | [ADR-006](docs/decisions/006-dispute-violation.md); [HANDOVER M06 §1](services/dispute-service/HANDOVER.md) nguyên tắc 3 |
| NFT / Mint | Mint NFT cho mỗi asset | Registry EIP-712, không phải ERC-721 | [AssetRegistry.sol](contracts/contracts/AssetRegistry.sol) |
| Lưu file | IPFS qua Pinata | MinIO private, mã hoá AES-256-GCM; `cid` gửi lên chain là chuỗi rỗng | [ADR-003](docs/decisions/003-asset-management-v2.md) Q4, [docs/ipfsread.md](docs/ipfsread.md) |
| Metadata | MongoDB | Không dùng. Mọi dữ liệu ở Postgres, mỗi service một schema | [docker-compose.yml](docker-compose.yml) không có Mongo; không có code Go/Python nào gọi Mongo |
| Thanh toán | Ví crypto, USDT, nạp tiền | VietQR theo từng đơn là kênh tiền thật; ví chỉ là demo Fuji; không có số dư, nạp hay rút | [ADR-011](docs/decisions/011-payment-vietqr-primary-crypto-demo.md) |
| Đăng nhập | Email/password + JWT | Ví (SIWE) + Privy (Google/GitHub/email) + mã email dự phòng; password chỉ còn ở backend | [ADR-005](docs/decisions/005-passwordless-auth.md), [ADR-010](docs/decisions/010-independent-login-privy-wallet.md) |
| Matching | FAISS + SBERT | BM25 cho tiếng Anh; SBERT đa ngôn ngữ cho tiếng Việt, dịch vi→en → BM25 chỉ là fallback | [ai-service README](services/ai-service/README.md), [ADR-042](docs/decisions/042-matching-vietnamese-sbert-primary.md) |
| Pricing | XGBoost | Median theo subcategory; ngân sách job = đơn giá ngày công VN × số ngày | [ADR-009](docs/decisions/009-job-budget-pricing.md), [ADR-013](docs/decisions/013-job-budget-vn-rates-effort.md) |
| Deploy | k3s + Helm + Terraform | Docker Compose qua SSH lên một VPS 8 GB | [ADR-030](docs/decisions/030-docker-memory-dev-prod.md), [ADR-031](docs/decisions/031-ci-cd-artifacts-ssh-compose.md) |
| Trọng tâm | Asset marketplace (đóng góp nghiên cứu) | Từ 13/10 phần lớn công sức dồn vào job workflow (Luồng A) | `git log`, [HANDOVER job-service](services/job-service/HANDOVER.md); xung đột định vị C8 trong [00_TONG_HOP](docs/research/00_TONG_HOP_RESEARCH_VA_LO_TRINH.md) |
| Mobile | App Flutter đầy đủ | UI mẫu, dữ liệu cứng, không gọi API | [apps/mobile/README.md](apps/mobile/README.md) dòng 5–8 |

---

## 2. Kiến trúc hiện tại

```
Trình duyệt (Next.js 14, SPA)            Mobile (Flutter, UI mẫu, chưa nối API)
      │  HTTPS + WebSocket (/api/v1/ws, token trong subprotocol)
      ▼
api-gateway :8080   kiểm JWT, xoá header X-User-* từ client, ký lại bằng HMAC (packages/go-auth),
      │             rate limit theo tài khoản, proxy WS, chặn /api/v1/internal/*
      │ HTTP reverse proxy
      ├─ user-service :8081 ............ auth, ví, RBAC, profile, review, KYC, 2FA, onboarding
      ├─ asset-service :8082 + asset-worker .... upload, kiểm định, registry, marketplace, tải file
      ├─ escrow-service :8086 + escrow-worker .. đơn mua asset, VietQR/SePay, ví demo, payout/refund, anchor
      ├─ dispute-service :8087 + dispute-worker  dispute, violation, appeal, anchor
      ├─ job-service :8088 ............. job, NDA, proposal, hợp đồng, bảng task, tiến độ, anchor
      ├─ ai-service :8084 .............. matching, pricing (HTTP); similarity (chỉ qua queue)
      └─ notification-service :8085 .... thông báo, WebSocket, chat, presence

blockchain-service :8083   không có API nghiệp vụ; chỉ nói qua RabbitMQ + RPC Avalanche:
                           ký attestation EIP-712, verify receipt, verify thanh toán ví, gửi tx anchor
RabbitMQ   topic exchange `fdasmart.events` (sự kiện liên service) + `asset.events` (pipeline asset)
Postgres 16 (một DB, mỗi service một schema và một bảng version migration) · Redis 7 · MinIO
Meilisearch (tìm asset) · ClamAV · Mailhog (dev) · Prometheus/Grafana/Loki (profile `obs`)
```

| Service | Port | Migration (up) | File test Go/Py | Tài liệu chính |
|---|---|---|---|---|
| api-gateway | 8080 | 0 | 3 | [proxy.go](services/api-gateway/internal/proxy/proxy.go) (bảng route ở comment đầu file) |
| user-service | 8081 | 16 (tới `0016_kyc_identities`) | 53 | [README](services/user-service/README.md) |
| asset-service (+worker) | 8082 | 7 | 17 + E2E | [HANDOVER](services/asset-service/HANDOVER.md) |
| blockchain-service | 8083 | 0 | 3 | [README](services/blockchain-service/README.md) (lỗi thời, xem C20) |
| ai-service | 8084 | 0 | 37 pytest | [README](services/ai-service/README.md) |
| notification-service | 8085 | 5 | 16 | [README](services/notification-service/README.md) |
| escrow-service (+worker) | 8086 | 7 | 22 | [HANDOVER](services/escrow-service/HANDOVER.md), [RUNBOOK](services/escrow-service/RUNBOOK.md) |
| dispute-service (+worker) | 8087 | 6 | 18 | [HANDOVER](services/dispute-service/HANDOVER.md), [RUNBOOK](services/dispute-service/RUNBOOK.md) |
| job-service | 8088 | 13 (tới `0013_progress`) | 54 | [HANDOVER](services/job-service/HANDOVER.md) |

**Cơ chế dùng chung.** Đây là những thứ agent không tự suy ra được từ tên file:

- **Danh tính:** service chỉ đọc danh tính từ header `X-User-*` mà gateway đã ký HMAC (`goauth.InternalAuth`). Gateway xoá header client tự gửi ([middleware.go:14](services/api-gateway/internal/middleware/middleware.go#L14)). Step-up 2FA đi qua `X-User-AMR`.
- **Không gọi HTTP giữa các service:** đã kiểm. Trong Go chỉ có lời gọi HTTP ra ngoài (Meilisearch, OAuth, API chain) và tới RPC. Quy tắc "qua Gateway hoặc Queue" đang được giữ.
- **Outbox:** asset, escrow, dispute, job, user publish qua transactional outbox + relay. Thứ tự deploy: service consume (thường là notification-service) phải bind routing key mới **trước** service publish ([HANDOVER job](services/job-service/HANDOVER.md) nguyên tắc 30).
- **Hash chain + anchor:** escrow (`order_events`), dispute (`case_events`) và job (`chain_events`) gom event chưa neo thành Merkle root rồi phát `anchor.requested`. blockchain-service (giữ anchor key duy nhất, chỉ để trả gas) gửi tx rồi trả `anchor.confirmed`. Proof công khai ở `/orders/:id/proof`, `/cases/:no/proof`, `/contracts/:id/proof`.
- **File:** trình duyệt PUT presigned lên MinIO. Server đọc lại, chạy `filescan.Inspect` + ClamAV, rồi mã hoá AES-GCM. Package dùng chung: [packages/go-filescan](packages/go-filescan).
- **Tiền:** cột `NUMERIC(78,0)` kèm `currency`; trong Go dùng `*big.Int`, không dùng float.
- **Migration:** golang-migrate, mỗi service một bảng version `<svc>_schema_migrations`. user-service chạy trước (service compose `migrate`, [Makefile](Makefile) `migrate-up`).

---

## 3. Technology stack: khai báo và thực tế

| Hạng mục | CLAUDE.md ghi | Thực tế | Bằng chứng |
|---|---|---|---|
| Web | Next.js 14, Tailwind, **shadcn/ui**, wagmi v2 + viem | Next 14.2.5, Tailwind v4, React Query, Privy SDK 3.49.1, lucide, motion, pdf.js, tesseract.js, zxing-wasm. **Không có shadcn/ui** (không có `components.json`, Radix hay cva) | [apps/web/package.json](apps/web/package.json) |
| Điều hướng web | App Router | Ứng dụng một trang: chỉ 3 `page.tsx` (`/`, `/kyc-selfie`, `/oauth/callback`); màn hình chọn bằng state và query `?v=&role=&tab=` | [lib/nav.ts](apps/web/lib/nav.ts) |
| Mobile | Flutter, **Riverpod** | Flutter + go_router + http (http chưa được dùng). **Không có Riverpod** | [pubspec.yaml](apps/mobile/pubspec.yaml) |
| Go | 1.26 toolchain, Fiber v2 | Đúng | [ci.yml](.github/workflows/ci.yml) `go-version: "1.26"` |
| AI | **Python 3.11** | **Python 3.12** (image và CI) | [Dockerfile:2](services/ai-service/Dockerfile#L2) |
| Data | Postgres, Redis, **MongoDB**, **IPFS/Pinata** | Postgres, Redis, MinIO, Meilisearch. Không có Mongo, không có IPFS | mục 1.1 |
| Quét file | (không ghi) | ClamAV 1.4, cấu hình fail-closed | [HANDOVER M03 §6](services/asset-service/HANDOVER.md) |
| Blockchain | Hardhat, OpenZeppelin, **Slither**, **Foundry** | Hardhat + OZ 5, solc 0.8.28. **Không có Slither hay Foundry** trong repo/CI | [contracts/package.json](contracts/package.json) |
| Quan sát | Prometheus/Grafana/Loki/**Jaeger** | Có Prometheus/Grafana/Loki. Không có tracing. Chưa có alert rule | [docker-compose.yml](docker-compose.yml) profile `obs` |
| Bí mật | **HashiCorp Vault** | Chưa tích hợp. Key đọc từ env; chỉ có comment "production loads it from Vault" | [anchor.go:87](services/blockchain-service/internal/anchor/anchor.go#L87) |
| IaC | **Terraform (Hetzner)** | Placeholder, không có resource | [main.tf](infrastructure/terraform/main.tf) |
| WAF | **Cloudflare WAF** | Repo không có cấu hình; runbook mở port 3000/8080/9000 trực tiếp | [deploy.md](docs/runbooks/deploy.md) |
| E2E | **Playwright** | Không có. E2E là script Python/Node gọi API qua gateway | [test/e2e](services/asset-service/test/e2e/README.md), [scripts/e2e_*.mjs](scripts) |

---

## 4. Trạng thái tính năng theo module

### 4.1 Auth và ví (user-service; ADR-005, 010, 028, 029, 032)

| Tính năng | Trạng thái | Bằng chứng / ghi chú |
|---|---|---|
| Đăng nhập ví SIWE, link/unlink ví, lưu brand ví | `CODE` `CI` | [wallet_handler.go:44-51](services/user-service/internal/handler/wallet_handler.go#L44-L51); đổi ví chính hoãn ([ADR-029](docs/decisions/029-link-unlink-wallets-ui.md)) |
| Privy (Google/GitHub/email) qua `/auth/privy/exchange`, `/sync` | `CODE` | Chỉ bật khi có `NEXT_PUBLIC_PRIVY_APP_ID` ([lib/privy.ts:4](apps/web/lib/privy.ts#L4)) |
| Đăng nhập bằng mã email (dự phòng khi tắt Privy) | `CODE` | `/auth/email/start`, `/auth/email/verify` |
| Password register/login/reset | `CODE`, web không gọi | Chỉ còn cho E2E, script seed và smoke test |
| OAuth Google/GitHub trực tiếp | `CODE` | Có trang [oauth/callback](apps/web/app/oauth/callback/page.tsx) từ 29/09; luồng chính hiện là Privy. Chưa xác minh trang này còn được dùng |
| 2FA TOTP, recovery code, step-up | `CODE` | [ADR-032](docs/decisions/032-security-page-2fa-management.md) GĐ 1–2 xong; GĐ 3 (phiên đăng nhập) và GĐ 4 (cảnh báo, lịch sử) là `PLAN` |
| RBAC | `CODE` | [docs/rbac.md](docs/rbac.md) |
| JWT 15 phút / refresh 7 ngày | `CODE` | [config.go:123-124](services/user-service/internal/config/config.go#L123-L124) |
| Lỗi captcha Privy khi login headless | Chưa xác minh | Code chỉ map thông báo lỗi ([lib/api.ts:189-224](apps/web/lib/api.ts#L189-L224)), không có cơ chế reset captcha. Cần thử lại trên trình duyệt |

### 4.2 Profile, review, KYC, onboarding (user-service; ADR-022, 023, 033)

| Tính năng | Trạng thái | Bằng chứng / ghi chú |
|---|---|---|
| Profile của mình/công khai, avatar, kỹ năng, portfolio, thống kê | `CODE` | [profile_handler.go:44-57](services/user-service/internal/handler/profile_handler.go#L44-L57), [ADR-023](docs/decisions/023-profile-statistics-history.md) |
| Quyền đánh giá sau `escrow.completed` | `CODE`, đã sửa bug | Bug B1 (INSERT khai 8 cột nhưng chỉ có 5 giá trị) đã sửa ở `f5f4ac4`, có integration test. Các đơn hoàn tất từ 25/10 tới 29/10 chưa được bù dữ liệu (chỉ quan trọng nếu có môi trường thật) |
| Onboarding 5 bước (`PUT /me/onboarding`) | `CODE` | Migration `0013`, PR #54 |
| KYC duyệt tay; OCR/QR chạy trên trình duyệt người duyệt; selfie handoff; hàng đợi admin | `CODE` | [ADR-033](docs/decisions/033-kyc-manual-review.md) GĐ 1–2, migration 0014–0016; [KycReviewView](apps/web/app/components/admin/KycReviewView.tsx) là UI thật |
| KYC GĐ 4 (áp dụng khi rút tiền, thu hồi KYC) → GĐ 3 (eKYC tự động) | `PLAN` | Theo thứ tự trong ADR-033 dòng 3. Hiện chưa thu hồi được KYC |
| `/internal/profile-skills`, `/rating-summary`, `/public-profiles` | `CODE`, không ai gọi | [profile_handler.go:67-69](services/user-service/internal/handler/profile_handler.go#L67-L69); gateway chặn từ ngoài ([proxy.go:101](services/api-gateway/internal/proxy/proxy.go#L101)) |
| Đồng bộ NFT cho portfolio | Tạm thời | Poller [nftsync](services/user-service/internal/nftsync/nftsync.go#L5) chờ indexer M13 (`TODO(M13)`) |

### 4.3 Asset Management (asset-service, M03 — đã đóng CP7 28/09)

| Tính năng | Trạng thái | Bằng chứng / ghi chú |
|---|---|---|
| Upload multipart presigned, pipeline worker (ClamAV, kiểm zip, preview), mã hoá envelope | `CODE` `CI` `DOC` | [HANDOVER §8](services/asset-service/HANDOVER.md), E2E 34/34 |
| Đăng ký on-chain do seller ký (attestation EIP-712, verify receipt) | `CODE` `DOC` | E2E chạy trên Anvil. **Chưa từng chạy trên Fuji**; repo không ghi địa chỉ AssetRegistry nào trên Fuji |
| Niêm yết/gỡ, browse/search (Meili + Redis), ownership, entitlement, link tải, analytics, phiên bản | `CODE` `DOC` | HANDOVER phase 5–7 |
| Nháp upload, điều hướng bước, thay bundle | `CODE` | PR #55 |
| Chặn trùng tuyệt đối (cùng hash nội dung) | `CODE` | `UNIQUE` ở [0001_init_assets.up.sql:15](services/asset-service/migrations/0001_init_assets.up.sql#L15) |
| Chặn gần trùng giữa các seller trên platform (AI) | **Thiếu** | Xem R3: upload mới không được đưa vào index similarity |
| Kiểm duyệt | Chỉ API | `/moderation/assets/*`, chưa có UI |
| Ảnh preview/thumbnail cho asset | `PLAN` | Plan chưa commit [2026-11-02-anh-job-tai-san.md](docs/superpowers/plans/2026-11-02-anh-job-tai-san.md) |
| Trợ lý seller (mô tả, tag, giá) | `MOCK` | `ASSIST_IS_MOCK = true` ([lib/assist.ts:10](apps/web/lib/assist.ts#L10)), dù ai-service đã có `/pricing/suggest-price` (gateway không mở route này) |

### 4.4 AI service

| Năng lực | Trạng thái | Ghi chú |
|---|---|---|
| Matching `/matching/match` (job → freelancer), `/matching/score` (trang ứng viên) | `CODE` `DOC` | Gateway giới hạn 30/phút/tài khoản. Index cập nhật trực tiếp qua `profile.match_card`. Query tiếng Việt ~1,1–1,3 s, mục tiêu < 500 ms ([HANDOVER job:630](services/job-service/HANDOVER.md#L630)); `TRANSLATOR_WARMUP` chỉ xử lý lần nạp model đầu tiên |
| Pricing `/pricing/job-budget` (ADR-013) | `CODE` `OWNER` | ADR-013 còn Proposed |
| Pricing `/pricing/suggest-price` (giá asset, median baseline) | `CODE`, không được mở | Gateway không có route, web không gọi |
| Similarity (consumer `asset.uploaded` → `detection.completed`) | `CODE` | Chỉ cho code (tree-sitter + winnowing). Index là artifact tĩnh ghim bằng [artifacts.lock](services/ai-service/artifacts.lock). Không xử lý ảnh/3D |
| Test | `DOC` | Có job CI riêng; run trên `main` gần nhất bị skip vì ai-service không đổi |

### 4.5 Escrow và thanh toán (escrow-service, M05; ADR-004, 011, 034)

| Tính năng | Trạng thái | Bằng chứng / ghi chú |
|---|---|---|
| Đơn hai rail, claim window, xác nhận, tự hoàn tất, dispute → M06, payout/refund tay, holdback/clawback, hash chain + anchor + proof | `CODE` `CI` `DOC` | [HANDOVER §8](services/escrow-service/HANDOVER.md), E2E 80/80 |
| Provider SePay (chỉ Test mode) | `CODE` `OWNER` | Chỉ có trên `feature/payment`, **chưa push, chưa có CI**; [ADR-037](docs/decisions/037-sepay-bank-transfer-provider.md) Proposed; chờ Checkpoint 2B |
| Giả lập thanh toán `/dev/simulate-payment` | `CODE` | Chỉ có ở development/test (`e1dbb3e`) |
| S1 `provider_ref` (mig 0008), S2 kiểm soát refund (0009), S3 mã hoá `description_raw` (0010/0011), đối soát tự động | `PLAN` | [plan thanh toán](docs/superpowers/plans/2026-10-29-thanh-toan-vietqr-sepay.md) Phần 3–5 |
| Thí nghiệm SePay E2/E4/E6/E8; UAT TT1–TT9 | `OWNER` | [bằng chứng SePay](docs/backlog/2026-11-02-sepay-test-mode-evidence.md), [smoke](docs/backlog/2026-10-29-thanh-toan-smoke.md) |
| Web: checkout, "Đơn của tôi" | `CODE` | [CheckoutPanel](apps/web/app/components/marketplace/CheckoutPanel.tsx), [MyOrdersView](apps/web/app/components/marketplace/MyOrdersView.tsx) |
| Web: màn Escrow trong workspace; UI hàng đợi payout/refund cho admin | `MOCK` / thiếu | [EscrowView](apps/web/app/components/workspace/EscrowView.tsx) dữ liệu cứng; API admin đã có |
| Nhận tiền thật | `BLOCKED` | Mô hình C và NĐ 52/2024 cần luật sư + ADR mới thay ADR-011 ([HANDOVER §7:177](services/escrow-service/HANDOVER.md#L177)) |

### 4.6 Dispute và Violation (dispute-service, M06 — đã đóng CP9 02/10)

| Tính năng | Trạng thái | Ghi chú |
|---|---|---|
| Case từ `escrow.disputed`, phản hồi của seller, evidence (mã hoá, quét), hàng đợi staff, four-eyes, appeal, violation report có xác minh email khách, freeze, enforcement, strike, suspend, anchor + proof | `CODE` `CI` `DOC` | [HANDOVER §2](services/dispute-service/HANDOVER.md), E2E 137/137 |
| UI web | **Thiếu hoàn toàn** | [DisputeView](apps/web/app/components/admin/DisputeView.tsx) là `MOCK`; web không gọi `/cases`, `/reports`, `/staff`. Mở dispute chỉ làm được ở `/orders/:id/dispute` |
| Thông báo cho các bên | Thiếu | notification-service không consume `dispute.*`, `violation.*`, `escrow.*` (mục 9) |
| Content policy | `BLOCKED` trước khi có người dùng thật | `v1-draft` chưa rà soát pháp lý ([HANDOVER:275](services/dispute-service/HANDOVER.md#L275)) |
| Hoãn | `PLAN` | split, captcha cho report của khách, trang `/reports/verify`, producer AI thật |

### 4.7 Job workflow (job-service)

Mọi phần đã code trong bảng (tới migration `0013`) **đều đã lên `origin/main`**. Hai dòng cuối mới chỉ có plan.

| Phần | ADR | UAT / kiểm chứng còn thiếu |
|---|---|---|
| Đăng job, đính kèm (quét + mã hoá), proposal tối thiểu, AI Matching | [008](docs/decisions/008-job-posting.md) Accepted | — |
| Job bảo mật, NDA click-wrap, log truy cập (Luồng A P0) | [012](docs/decisions/012-job-confidentiality.md) **Proposed** | UAT U1–U15 chưa chạy |
| Ngân sách theo đơn giá ngày công VN | [013](docs/decisions/013-job-budget-vn-rates-effort.md) **Proposed** | Chờ duyệt bảng đơn giá |
| NDA theo mẫu ngành, NDA bằng PDF, phiên bản NDA | [014](docs/decisions/014-nda-templates-versions.md) **Proposed** | UAT U16–U22; mẫu chưa qua luật sư |
| Thông báo thật (outbox → notification → WS) | [015](docs/decisions/015-notifications-outbox-websocket-auth.md) Accepted | U23–U27 đạt |
| Đợt 1: xem ứng viên, mời ứng tuyển, sửa job, revision | [016](docs/decisions/016-job-workflow-dot1.md) Accepted | U28–U35 đạt |
| Đợt 2A: hợp đồng không có tiền, khoá NDA, hash chain | [017](docs/decisions/017-contracts-nda-lock-chain.md) Accepted | U36–U42 chưa chạy |
| Đợt 2B: bảng task | [018](docs/decisions/018-task-board.md) **Proposed** | U43–U50 |
| Đợt 3A: sửa nhỏ, tối ưu form | — | U51–U58 đạt |
| Đợt 3B: chấm dứt hợp đồng, mở lại job, người thay thế | [019](docs/decisions/019-contract-termination-reopen.md) Accepted | E2E 22k/23a–g và `-race` chờ máy dev; U59–U67 chưa chạy |
| Đợt 3C: kế hoạch bắt đầu, tiến độ, nhắc hạn | [020](docs/decisions/020-start-plan-progress-reminders.md) Accepted | E2E đoạn 24 và `-race` chờ máy dev; U68–U75 chưa chạy |
| Đợt 3D: Change Request / phụ lục | — | `PLAN` ([plan](docs/superpowers/plans/2026-10-22-dot3-phan-d-change-request-phu-luc.md)) |
| P3: bàn giao và nghiệm thu (không có tiền) | ADR-035 (dự kiến) | `PLAN` chưa commit ([plan](docs/superpowers/plans/2026-11-02-ban-giao-nghiem-thu.md)), chờ owner chốt O1–O4 |

Việc còn mở khác: `/metrics` mới là stub, chưa có UI kiểm duyệt job, xoá job không xoá object trên MinIO, chưa xoay vòng `JOB_DATA_KEY`. Danh sách đầy đủ: [HANDOVER §8](services/job-service/HANDOVER.md).

### 4.8 Thông báo và chat (notification-service; ADR-015, 021, 025, 026)

| Tính năng | Trạng thái | Ghi chú |
|---|---|---|
| Thông báo lưu Postgres, REST, WebSocket có xác thực qua gateway, fan-out nhiều pod | `CODE` `CI` | Consume `job.*` và sự kiện detection/registry của asset |
| Chat 1–1 (hội thoại, tin nhắn, đã đọc, tìm người), presence bằng Redis, chuông cho tin chat | `CODE` | [ADR-021](docs/decisions/021-user-chat.md), [025](docs/decisions/025-chat-presence.md), [026](docs/decisions/026-header-avatar-chat-notifications.md) |
| Email | Thiếu | Có `internal/email` nhưng không service nào import |
| Thông báo về escrow, dispute, violation, KYC | Thiếu | Không có binding |
| Công cụ replay DLQ, dọn dữ liệu cũ, phân trang chuông (mới hiện 20 tin) | Thiếu | [HANDOVER job §8](services/job-service/HANDOVER.md) mục Đợt 0 |

### 4.9 Blockchain và smart contract

| Thành phần | Trạng thái | Ghi chú |
|---|---|---|
| `AssetRegistry.sol`: commit, register (seller ký kèm attestation), transfer, flag/resolve dispute, verifyOwnership | `CODE` | Test Hardhat 377 dòng; job CI chạy theo path filter |
| blockchain-service: registrar, verifier thanh toán ví, anchorer | `CODE` | Mỗi phần tự tắt khi thiếu key hoặc địa chỉ ([main.go:38-110](services/blockchain-service/main.go#L38-L110)) |
| Listener sự kiện on-chain (`AssetTransferred`, `AssetStatusChanged`) | Stub | Chỉ có interface ([listener.go](services/blockchain-service/internal/listener/listener.go)); chuyển nhượng on-chain không cập nhật về DB |
| Deploy Fuji | Chưa | Không có địa chỉ trong repo; E2E dùng Anvil |
| Slither / Foundry | Chưa | Quy tắc bảo mật 7 của CLAUDE.md yêu cầu Slither trước mainnet |

### 4.10 Web (apps/web)

- **UI thật** (gọi API): đăng nhập (ví, Privy, mã email, MFA), onboarding, profile, link ví, chat, chuông thông báo, marketplace (duyệt, chi tiết, checkout, đơn của tôi, upload 4 bước có nháp), toàn bộ luồng job (đăng, quản lý, ứng tuyển, lời mời, đề xuất, hợp đồng, bảng task, tiến độ), KYC phía user và admin, trang bảo mật 2FA.
- **`MOCK` được gắn trong [DashboardView](apps/web/app/components/workspace/DashboardView.tsx):** AdminWorkspaceView (dòng 405), EscrowView (962, 975), DisputeView (988), PortfolioView (1078), SpendingDashboardView (1316), StakeOverviewView (1335), FinancialReportExportView (1353), UserManagementView (1371). Trong ví: DepositFunds, CryptoConverter, TransactionHistory ([MyWalletView:727-759](apps/web/app/components/wallet/MyWalletView.tsx#L727-L759)). Nhóm `landing/` và `presentation/` là trang giới thiệu.
- **Test:** 97 file Vitest. **CI không chạy chúng** (R2). Theo HANDOVER, 6 test `DashboardView` hỏng khi có `NEXT_PUBLIC_PRIVY_APP_ID` trong env.
- **File lớn:** [ClientPostJobView.tsx](apps/web/app/components/client/ClientPostJobView.tsx) dài 3.298 dòng.

### 4.11 Mobile (apps/mobile)

`MOCK`: chỉ có UI với dữ liệu mẫu, không gọi API, không có web3. CI chạy `flutter analyze`, `flutter test` (7 file) và build APK debug. Nhánh `origin/mobile-ui` (2 commit, 28/10: onboarding 5 bước + logo) chưa merge.

### 4.12 Hạ tầng và CI/CD

| Thành phần | Trạng thái | Ghi chú |
|---|---|---|
| Docker Compose theo profile (`worker`, `ai`, `chain`, `obs`, `web`, `full`) | `CODE` | `make up` / `up-assets` / `up-dev` / `up-full`; upload cần `worker` + `ai` |
| Overlay production cho một VPS 8 GB | `CODE` | [docker-compose.prod.yml](docker-compose.prod.yml), [ADR-030](docs/decisions/030-docker-memory-dev-prod.md) |
| CI | `CI` | Go: `go vet`, `go test -race` cho 8 service + go-filescan; web: lint/typecheck/build; ai: ruff + pytest; contracts; Flutter; kiểm compose. Chạy theo path filter |
| CD | `CODE` | Push `main` → build 10 image lên GHCR. **Bước deploy bị bỏ qua** khi chưa đặt `STAGING_DEPLOY_ENABLED` ([cd-staging.yml:94](.github/workflows/cd-staging.yml#L94)); production chạy tay |
| k8s manifest, Helm (một phần), Terraform, Jenkins | Di sản | ADR-031 đã thay k3s/Helm. Terraform là placeholder. Jenkins build ngay trên host ([Jenkinsfile:231](Jenkinsfile#L231)), lệch ADR-031 |
| Dashboard Grafana | `CODE` | Có `escrow.json`, `dispute.json`, `overview.json` ([monitoring/grafana/dashboards](monitoring/grafana/dashboards)). Chưa có alert rule nào |

---

## 5. Trạng thái Git

- 554 commit tính tới HEAD `feature/payment` (commit đầu tiên 21/05/2026); 61 PR, tất cả đã merge; **không có PR đang mở**.
- `origin/main` = `f883186` (01/11, PR #61 "2FA & KYC"). CI xanh với 8 service Go + go-filescan và web; contracts, mobile, AI bị skip vì không đổi. CD đã build đủ 10 image; bước Deploy bị skip.
- `feature/payment` (nhánh đang checkout) = `origin/main` + 9 commit SePay Phần 2B; **8 commit chưa push**, nên chưa có CI.
- `main` ở local chậm hơn `origin/main` 25 commit. Chạy `git fetch` trước khi tạo nhánh mới. Plan bàn giao vẫn ghi base cũ `8828172`.
- `origin/develop` chậm 184 commit, không có commit riêng. Nhánh này đã bị bỏ: các PR gần đây nhắm thẳng vào `main`.
- Chưa merge: `origin/mobile-ui`; ở local còn `backup/FE-before-strip-data` và `fix/web-login-create-wallet` (đã cherry-pick vào main thành `1f8aadd`).
- Chưa commit: hai plan ngày 02/11 (bàn giao, ảnh) và `graphify-out/cache/last_query_stamp`.

---

## 6. Lỗi, technical debt và rủi ro

### 6.1 Đã xác minh trong code ở lần phân tích này

| # | Vấn đề | Bằng chứng | Hậu quả / hướng xử lý |
|---|---|---|---|
| R1 | Rate limit cho request ẩn danh của escrow-service lấy key theo `c.IP()`, tức IP của gateway. Kết quả là webhook (600/phút) và proof (60/phút) dùng chung **một bucket toàn cục** | [handler.go:79](services/escrow-service/internal/handler/handler.go#L79), [:52](services/escrow-service/internal/handler/handler.go#L52), [:54](services/escrow-service/internal/handler/handler.go#L54); dispute/job/asset đọc X-Forwarded-For ([dispute handler.go:105-110](services/dispute-service/internal/handler/handler.go#L105-L110)) | Ai đó spam webhook không chữ ký là làm webhook SePay thật dính 429. SePay chỉ gửi lại một lần sau ~61 s (E1), nên giao dịch phải replay hoặc đối soát tay. Sửa một chỗ trong `rateLimit` theo mẫu `clientIP` |
| R2 | Job web trong CI không chạy Vitest | [ci.yml:100-102](.github/workflows/ci.yml#L100-L102) | 97 file test không chặn được merge. Cần thêm `npm run test` và sửa 6 test `DashboardView` (mock `lib/privy`) |
| R3 | Upload mới không bao giờ được thêm vào index similarity; `owner_of` luôn trả `None` | [consumer.py:56-67](services/ai-service/app/similarity/detection/consumer.py#L56-L67) | Seller khác upload lại bản sửa nhẹ thì không bị AI bắt, chỉ bắt được bản trùng hash tuyệt đối. Nhánh `SELF_DUPLICATE`/`NEW_VERSION` không bao giờ chạy. Comment trong code gọi việc này là "Bước 3", chưa làm |
| R4 | Các màn mock trái ADR-011 vẫn hiển thị cho người dùng: "tự quy đổi VND sang USDT/USDC", stake, escrow on-chain | [DepositFunds.tsx:659](apps/web/app/components/wallet/DepositFunds.tsx#L659), [DashboardView.tsx:1335](apps/web/app/components/workspace/DashboardView.tsx#L1335) | Người dùng và agent tưởng tính năng đã có. Owner chọn: ẩn, xoá hoặc gắn nhãn "concept" |
| R5 | Gateway và các service không cấu hình trusted proxy | [proxy.go:212](services/api-gateway/internal/proxy/proxy.go#L212), [:245](services/api-gateway/internal/proxy/proxy.go#L245); không có `ProxyHeader` ở service nào | Đặt sau Cloudflare hay reverse proxy thì mọi limit theo IP gom về IP của proxy. Phải kiểm khi deploy |
| R6 | Listener on-chain chỉ là stub; NFT portfolio dùng poller tạm | [listener.go](services/blockchain-service/internal/listener/listener.go), [user-service main.go:311](services/user-service/main.go#L311) | Trạng thái on-chain (transfer, dispute) không quay về DB |
| R7 | Hai plan chưa commit cùng nhận số **ADR-035** | [plan bàn giao](docs/superpowers/plans/2026-11-02-ban-giao-nghiem-thu.md), [plan ảnh](docs/superpowers/plans/2026-11-02-anh-job-tai-san.md) | Trùng số, như vụ đánh số lại ở PR #57. Chốt số trước khi viết ADR |
| R8 | Có mã chết hoặc chưa nối dây: `/internal/*` của user-service, `internal/email` của notification-service, `/pricing/suggest-price` | mục 4.2, 4.8, 4.4 | Mức thấp. Nối dây hoặc xoá khi chạm vào |
| R9 | Chưa có môi trường deploy nào; key nằm trong env, chưa có Vault | mục 4.12, mục 3 | Mọi số liệu hiệu năng/uptime trong CLAUDE.md chưa đo trên môi trường thật |

### 6.2 Nợ kỹ thuật còn mở (theo HANDOVER, `DOC`)

- **Khoá:** chưa xoay vòng `ASSET_KEK`, `ESCROW_DATA_KEY`, `JOB_DATA_KEY`. Mất KEK là mất toàn bộ file gốc ([HANDOVER M03 §7](services/asset-service/HANDOVER.md)).
- **Lưu giữ dữ liệu:** chưa purge file gốc của asset bị REJECTED; xoá job không xoá object; `job.outbox` và `notification.notifications` chỉ lớn dần.
- **Quan sát:** chưa có alert Prometheus; metrics của job-service là stub; chưa có cảnh báo tuổi chữ ký ClamAV; dòng outbox "độc" chặn các dòng sau.
- **Trần (`ponytail:`):** 45 dấu trong code (job 18, dispute 7, escrow 5, asset 4, user 3, ai 3, web 3, gateway 1, go-filescan 1). Liệt kê bằng skill `ponytail-debt` hoặc `git grep -n "ponytail:"`.
- **Phân trang cứng:** `/me/orders` 50 đơn, proposal 200, chuông 20 tin.
- **Văn bản chỉ-ghi-thêm có dữ liệu cá nhân** (thông tin pháp lý trong hợp đồng, tiêu đề thẻ, ghi chú chấm dứt) nên không xoá được theo yêu cầu (NĐ 13/2023). Cần thiết kế riêng ([backlog](docs/backlog/2026-10-22-du-lieu-cham-dut-truy-cap-luu-tru.md)).
- **Lệch ADR-011 D3:** `PriceFields`/`AssetAssist` hiện giá AVAX dưới giá VND mà không có nhãn demo ([HANDOVER M05:178](services/escrow-service/HANDOVER.md#L178)).
- **Chữ "escrow"** còn trong wizard đăng job và trang ứng tuyển, trái ADR-011 ([HANDOVER job:612](services/job-service/HANDOVER.md#L612)).

### 6.3 Khoảng trống kiểm thử

- Không có E2E trình duyệt (Playwright). E2E Python/Node chạy tay trên máy dev, không có trong CI.
- Đợt 3B/3C của job: E2E (22k, 23a–g, 24) và `go test -race` chưa chạy trên máy dev (HANDOVER job §8).
- Thanh toán: thí nghiệm SePay E2/E4/E6/E8 và UAT TT1–TT9 chưa chạy; chưa load test webhook.
- Storage adapter của asset-service không có unit test; handler `AcceptNDA` không có handler test.
- Test Go trên Windows: AppControl chặn `*.test.exe`, nên chạy trong container (lệnh ở §5 của mỗi HANDOVER).

### 6.4 Chặn bởi pháp lý (`BLOCKED`)

- **Tiền thật:** mô hình C (Prova nhận rồi chi) thuộc diện trung gian thanh toán theo NĐ 52/2024. Cần luật sư kết luận bằng văn bản, có ADR mới thay ADR-011, và xong checklist production ([plan thanh toán](docs/superpowers/plans/2026-10-29-thanh-toan-vietqr-sepay.md) mục cuối). Owner đã quyết làm lại escrow theo pháp lý.
- **Văn bản cần luật sư:** content policy `v1-draft`, mẫu `nda-v1` và 4 mẫu NDA DEMO, `contract-v1`.
- **Nghĩa vụ mới chỉ có trong ghi chú nội bộ** (đăng ký sàn, lưu dữ liệu tại VN, seller liên kết VNeID): cần xác minh nguồn chính thức ([ADR-037:97](docs/decisions/037-sepay-bank-transfer-provider.md#L97), [docs/rules and regulations](<docs/rules and regulations>)).

---

## 7. Outdated / Conflicting Documentation

Theo yêu cầu, chưa sửa hay xoá file nào. Cột cuối là đề xuất, cần owner duyệt (nhất là các dòng về CLAUDE.md, vì file đó là quy tắc dự án).

| # | File | Nội dung lỗi thời / mâu thuẫn | Thực tế (bằng chứng) | Đề xuất |
|---|---|---|---|---|
| C1 | [CLAUDE.md:17](CLAUDE.md#L17) | Data có MongoDB và IPFS/Pinata | Không dùng cả hai; file ở MinIO ([docs/ipfsread.md](docs/ipfsread.md) đã ghi rõ) | Sửa dòng Data: Postgres, Redis, MinIO, Meilisearch, ClamAV |
| C2 | [CLAUDE.md:19](CLAUDE.md#L19), [:78](CLAUDE.md#L78) | Jaeger, Vault, Cloudflare WAF, Terraform như thể đang dùng | Không có tracing; Vault chưa tích hợp; repo không có cấu hình WAF; Terraform là placeholder | Ghi là "đích, chưa có" |
| C3 | [CLAUDE.md:9-12](CLAUDE.md#L9-L12) | shadcn/ui; Riverpod; Python 3.11 | Không có shadcn, không có Riverpod; Python 3.12 | Sửa cho khớp mục 3 |
| C4 | [CLAUDE.md:45](CLAUDE.md#L45) | `make test` = "toàn bộ test" | `npx turbo run test` chỉ chạy workspace `apps/*` + `contracts` ([Makefile:100-101](Makefile#L100-L101), [package.json](package.json)); không gồm Go, Python, Flutter | Ghi lệnh thật cho từng loại test |
| C5 | [CLAUDE.md:48](CLAUDE.md#L48), [README.md](README.md) | cd-staging "tự động khi push main" | Chỉ tự build image; deploy tắt cho tới khi đặt `STAGING_DEPLOY_ENABLED` ([deploy.md:7](docs/runbooks/deploy.md#L7)) | Thêm điều kiện này |
| C6 | [CLAUDE.md:108](CLAUDE.md#L108) | Playwright E2E cho register, buy, report | Không có Playwright | Ghi thực trạng hoặc đưa vào roadmap |
| C7 | [CLAUDE.md:112-113](CLAUDE.md#L112-L113) | `develop` là nhánh tích hợp | `develop` chậm 184 commit; PR nhắm thẳng `main` | Chốt git flow: bỏ `develop` hay dùng lại |
| C8 | [CLAUDE.md:133-136](CLAUDE.md#L133-L136) | Glossary: Escrow = smart contract; Stake = AVAX phải lock; Mint = NFT | Không có contract nào như vậy; "Slash" trên thực tế là strike/holdback/clawback | Cập nhật glossary hoặc ghi "khái niệm đích" |
| C9 | [AGENTS.md](AGENTS.md) (cho Codex) | Bản cũ của CLAUDE.md: k3s + Helm (dòng 45, 47), MongoDB/IPFS (34–35), chỉ 6 service, lệnh `make dev`/`deploy-staging`/`logs service=` không tồn tại (250–255), đường dẫn `.Codex/`; thiếu quy tắc ADR-011 và bảng HANDOVER. Ngược lại, phần cuối file có ghi chú ADR-021…027 mà CLAUDE.md không có | [Makefile](Makefile), ADR-031 | Đồng bộ với CLAUDE.md và giữ phần ghi chú ADR, hoặc biến thành file trỏ sang CLAUDE.md |
| C10 | [README.md](README.md) | Chỉ 6 service; bảng port thiếu 8086–8088, MinIO, Meili, ClamAV, Mailhog; mô tả k8s/Helm là hạ tầng chính | [docker-compose.yml](docker-compose.yml) | Cập nhật layout, port, link runbook deploy |
| C11 | [apps/web/AGENTS.md](apps/web/AGENTS.md) (được [apps/web/CLAUDE.md](apps/web/CLAUDE.md) nạp) | "This is NOT the Next.js you know", bảo đọc `node_modules/next/dist/docs/` | Next 14.2.5; thư mục docs đó không tồn tại | Thay bằng: "Next 14.2.5, SPA điều hướng bằng state (`lib/nav.ts`)" |
| C12 | [docs/FLOWCHART.md](docs/FLOWCHART.md) | Header "Cập nhật 2026-09-09"; asset pin lên IPFS/Pinata (dòng 29, 39, 194–204); không có escrow, dispute, job service | ADR-003; mục 2 | Gắn nhãn lỗi thời hoặc vẽ lại |
| C13 | [docs/PROVA_TONG_QUAN_DE_BAO_VE.md](docs/PROVA_TONG_QUAN_DE_BAO_VE.md) (18/09) | Escrow chỉ là "kiến trúc, nghiên cứu" (dòng 770); viết trước escrow-service, dispute, job workflow, Privy | Các module đó đã lên main | Cập nhật bảng "đã có / chưa có" trước buổi bảo vệ (phần nói về contract vẫn đúng) |
| C14 | Header của các spec: [01_AUTH_WALLET.md](services/user-service/01_AUTH_WALLET.md), [02_PROFILE_PORTFOLIO.md](services/user-service/02_PROFILE_PORTFOLIO.md), [05_ESCROW_TRANSACTIONS.md](services/asset-service/05_ESCROW_TRANSACTIONS.md), [06_DISPUTE_VIOLATION.md](services/06_DISPUTE_VIOLATION.md) | Trỏ tới `services/auth-service`, `services/profile-service` (không tồn tại), Go 1.22, "Draft chờ sign-off". Spec M05 nằm trong thư mục asset-service, spec M06 nằm ở `services/` | Code ở user-service, escrow-service, dispute-service; Go 1.26 | Thêm banner "spec lịch sử; ADR và HANDOVER thắng" |
| C15 | [03_ASSET_MANAGEMENT.md](services/asset-service/03_ASSET_MANAGEMENT.md) | "`AssetRegistry.sol` (đã deploy Fuji)" | Repo không có địa chỉ Fuji; HANDOVER M03 §7 ghi luồng Fuji chưa chạy | Sửa thành "chưa deploy Fuji" |
| C16 | Dòng trạng thái của ADR | ADR-003 vẫn "Proposed — chờ CHECKPOINT 0" ([dòng 3](docs/decisions/003-asset-management-v2.md#L3)) dù M03 đã đóng CP7; ADR-012/013/014/018 Proposed trong khi code đã lên main; ADR-031 Proposed dù đã triển khai (PR #53); ADR-025/026/027/030 không có dòng trạng thái | git log, HANDOVER | Owner chốt trạng thái từng ADR |
| C17 | [HANDOVER job-service:3-9](services/job-service/HANDOVER.md#L3-L9) | "Chưa push, chưa merge", "nhánh `feature/job-posting` chưa push", "dòng CLAUDE.md chưa thêm" | Tất cả đã lên main (PR #39–#48); CLAUDE.md đã liệt kê job-service | Viết lại khối trạng thái ở đầu file |
| C18 | [HANDOVER escrow:155](services/escrow-service/HANDOVER.md#L155), [:193](services/escrow-service/HANDOVER.md#L193) | "asset-service vẫn còn lỗi kênh AMQP dùng chung"; "Helm chart: dùng manifest k8s thuần" | asset-service đã sửa ([rabbitmq.go:84](services/asset-service/internal/queue/rabbitmq.go#L84), HANDOVER M03 §7); ADR-031 bỏ k8s/Helm | Sửa hai dòng |
| C19 | [HANDOVER asset:189](services/asset-service/HANDOVER.md#L189) | "web chưa có trang `/oauth/callback`" | Trang có từ 29/09 ([page.tsx](apps/web/app/oauth/callback/page.tsx)); đăng nhập chính hiện qua Privy | Xoá dòng |
| C20 | [blockchain-service README](services/blockchain-service/README.md) | Chỉ consume `asset.events`; "never sends transactions" | Service còn verify thanh toán ví và **gửi tx anchor** ([anchor.go:178-185](services/blockchain-service/internal/anchor/anchor.go#L178-L185), [main.go:87-100](services/blockchain-service/main.go#L87-L100)) | Bổ sung verifier + anchorer; sửa thành "registrar không gửi tx" |
| C21 | [user-service README:234](services/user-service/README.md#L234) | "Migration 0012 backfill" (onboarding) | Migration onboarding là `0013` (đánh số lại ở PR #57) | Sửa số |
| C22 | [backlog thanh-toan-smoke](docs/backlog/2026-10-29-thanh-toan-smoke.md) | Bug B1 "đề xuất sửa (chờ owner duyệt)" | Đã sửa ở `f5f4ac4`, có integration test | Ghi "đã sửa", giữ lại ý bù dữ liệu |
| C23 | [docs/research/](docs/research) (tháng 9) | `scope-decision` (M01 chỉ email/password, bỏ OAuth và ví); `Kien_truc` (escrow/stake "đã có"); `Luu_tru_QR_Topup`, `Giải pháp nạp tiền` (topup/ví lưu ký đã bị bác); `FDASmart_Bao_cao_tong_hop` trùng byte với `Prova_Bao_cao_tong_hop`. Chính `00_TONG_HOP` (17/10, đối chiếu code 27/09) ghi D5 "`payment-service` :8086" | Thực tế là `escrow-service` :8086; Privy, job workflow ra đời sau | Thêm banner "tài liệu nghiên cứu lịch sử"; cập nhật `00_TONG_HOP` hoặc trỏ sang file này |
| C24 | [.claude/skills/](.claude/skills) (và bản sao [.agents/skills/](.agents/skills) cho Codex) | `smart-contract` dùng ví dụ `MIN_STAKE`; `flutter` có Riverpod/IPFS/stake; `infra` nhắm k8s/Helm; `go-service` (21/05) mô tả `pkg/`, `dto/`, `repository/postgres/`, migration `000001_`, JWT middleware riêng từng service; `nextjs` nhắc IPFS/mint | Service thật dùng `internal/db`, `internal/redisx`, danh tính qua go-auth, migration `0001_` | **Rủi ro cao**: skill được nạp vào agent. Cập nhật theo code thật |
| C25 | [Jenkinsfile](Jenkinsfile), [docs/jenkins-setup.md](docs/jenkins-setup.md), [infrastructure/k8s](infrastructure/k8s), [infrastructure/helm](infrastructure/helm) | Đường deploy song song: build trên host, manifest k8s | ADR-031 chọn image build ở CI + compose qua SSH | Owner chọn giữ (ghi rõ "tuỳ chọn, không dùng") hay xoá |
| C26 | Hai plan chưa commit ngày 02/11 | Cùng ghi ADR-035; plan bàn giao lấy base `8828172` | `origin/main` là `f883186` | Chốt số ADR; tạo nhánh từ `origin/main` |
| C27 | Thư mục snapshot `graphify-out/2026-*/` | `GRAPH_REPORT.md` cũ dùng số ADR cũ (vd ADR-028/029 cho Docker/CI) | ADR-030/031 | Chỉ đọc `graphify-out/GRAPH_REPORT.md` ở cấp trên cùng |
| C28 | Chữ trên UI web (landing) | "FAISS + Sentence-BERT" ([HowItWorksSection.tsx:13](apps/web/app/components/landing/HowItWorksSection.tsx#L13)) | BM25 + MT | Mức thấp; sửa khi chạm vào landing |

---

## 8. Quyết định kỹ thuật quan trọng (bất biến khi sửa code)

Danh sách đầy đủ nằm ở mục "nguyên tắc không được phá" của mỗi HANDOVER. Đây là những điều cắt ngang nhiều module:

1. **Thanh toán (ADR-011):** chỉ VietQR là tiền thật, tính bằng VND. Ví crypto chỉ chạy Fuji 43113, có nhãn demo, không quy đổi ra VND, và tắt ở môi trường có người dùng thật. SePay chỉ ở Test mode (ADR-037); production để trống `SEPAY_WEBHOOK_SECRET`.
2. **Không custody:** backend không bao giờ gửi tx thay seller; không service nào giữ key treasury. Tiền ra do admin chuyển tay rồi `mark-executed`. Key duy nhất gửi tx là anchor key, chỉ để trả gas.
3. **Chỉ webhook có chữ ký hoặc receipt đã verify mới fund được đơn.** Giá, seller, địa chỉ nhận luôn lấy từ snapshot phía server.
4. **dispute-service không chuyển tiền**, chỉ publish `dispute.resolved` đúng một lần. Điểm AI không bao giờ đổi trạng thái case; chỉ verdict tất định mới được tự động xử lý (ADR-006).
5. **Danh tính chỉ lấy từ header do gateway ký.**
6. **Bảng event và ledger chỉ ghi thêm** (có trigger chặn), có hash chain. Lỗi anchor không bao giờ chặn luồng tiền.
7. **File:** bucket private, quét fail-closed (`Heuristics.*` không phải malware), mã hoá trước khi lưu.
8. **Chỉ giao tiếp bằng event, qua outbox.** Consumer deploy trước producer.
9. **Hợp đồng job không có tiền** (ADR-017 D1). Plan bàn giao vẫn giữ: `job.delivery_accepted` để dành cho escrow sau này.
10. **Deploy (ADR-031):** image build ở CI, artifact của ai-service ghim bằng `artifacts.lock` (`make ai-artifacts` cần `gh auth login`), deploy bằng `scripts/deploy.sh` qua SSH.

---

## 9. Phụ thuộc giữa các module (luồng sự kiện)

```
Pipeline asset (exchange asset.events)
  asset-service --asset.uploaded--> ai-service --detection.completed--> asset-service
  asset-service --registry.attestation_requested--> blockchain-service --registry.attestation_issued--> asset-service
  (seller tự ký register() bằng ví) --registry.tx_submitted--> blockchain-service --registry.confirmed--> asset-service
  notification-service nghe detection.completed, registry.confirmed

Projection niêm yết
  asset-service --asset.listed / asset.delisted / asset.price_changed--> escrow (snapshot offer), user (portfolio), dispute

Mua hàng
  escrow --payment.completed--> asset (quyền tải)        escrow --escrow.refunded--> asset (thu hồi quyền)
  escrow --escrow.completed--> user (mở quyền đánh giá)   escrow --escrow.disputed--> dispute
  dispute --dispute.resolved / dispute.withdrawn--> escrow
  escrow --payment.chain_submitted--> blockchain --payment.chain_confirmed / chain_rejected--> escrow   (rail ví demo)

Vi phạm
  dispute --violation.frozen/unfrozen/enforced/restored--> asset
  dispute --violation.enforced/closed/restored, seller.risk_tier_raised--> escrow
  dispute --account.suspend_requested--> user
  dispute --dispute.analysis_requested--> asset-worker --asset.integrity_checked--> dispute
  user --profile.kyc_reviewed--> dispute

Matching:  user --profile.match_card--> ai-service (index BM25 sống)
Anchor:    escrow / dispute / job --anchor.requested--> blockchain --anchor.confirmed / anchor.failed--> service gửi
Job:       job --job.* (hơn 20 routing key)--> notification (chuông + WebSocket)
Chat:      nằm trong notification-service; checkpoint presence --> user (accounts.last_seen_at)
```

**Phụ thuộc khi chạy và deploy:** migration của user-service phải chạy trước (bảng `accounts`). Upload cần profile compose `worker` + `ai`. blockchain-service tự tắt từng phần khi thiếu RPC/key. ai-service cần artifact trước khi build image. notification-service phải bind trước khi job-service phát routing key mới.

**Phụ thuộc giữa các việc trong roadmap:**
- Tiền thật ← pháp lý + S1/S2/S3 + đối soát + KYC GĐ 4 + UI payout/refund + alert + quản lý secret.
- UI dispute ← không phụ thuộc gì (backend đã xong). Thông báo dispute ← binding mới ở notification-service.
- Similarity cho asset trên platform ← đưa asset REGISTERED vào index và ánh xạ owner ([consumer.py:56-60](services/ai-service/app/similarity/detection/consumer.py#L56-L60)).
- Ảnh job/asset ← owner duyệt dependency `golang.org/x/image` cho asset/job-service (D1 trong plan).
- Escrow theo job (sau này) ← bàn giao/nghiệm thu P3 ← hợp đồng (đã có).

---

## 10. Roadmap và thứ tự ưu tiên (đề xuất, owner quyết)

**P0 — Việc ngắn, mở khoá việc khác, ít rủi ro**
1. `feature/payment`: push 8 commit, chờ CI xanh, owner chạy Checkpoint 2B (E2/E4/E6/E8, UAT TT1–TT9), quyết ADR-037, rồi mở PR vào `main`.
2. Sửa R1 (key rate limit của escrow-service đọc X-Forwarded-For như các service khác) kèm test.
3. Thêm `npm run test` vào job web của CI; sửa 6 test `DashboardView` (R2).
4. Chốt số ADR-035 cho một trong hai plan (R7).
5. Owner duyệt việc sửa các tài liệu dễ làm agent hiểu sai nhất: C1–C11 và C24 (CLAUDE.md, AGENTS.md, apps/web/AGENTS.md, skills).

**P1 — Nghiệm thu những gì đã code (cần owner)**
6. Chạy UAT job (U1–U22, U36–U50, U59–U75) và E2E/`-race` của Đợt 3B/3C; chốt trạng thái ADR-003/012/013/014/018/031; viết lại header HANDOVER job (C16, C17).
7. Làm UI thật cho dispute/violation (xem case, nộp evidence, phản hồi của seller, appeal; hàng đợi staff; trang `/reports/verify`), kèm thông báo cho escrow/dispute/violation.
8. UI admin và kiểm duyệt cho payout/refund, asset, job (API đã có); thay AdminWorkspace/UserManagement đang mock.
9. Quyết số phận các màn mock trái ADR-011 (R4).

**P2 — Tính năng đã có plan**
10. Thanh toán Phần 3 (S1, mig 0008) → Phần 4 (S2, 0009) → Phần 5 (S3, 0010/0011) → đối soát tự động (D13).
11. P3 bàn giao và nghiệm thu (job-service), sau khi owner chốt O1–O4.
12. Ảnh cho job và asset (plan 02/11; D1, D8).
13. Đợt 3 Phần D: Change Request / phụ lục.
14. KYC GĐ 4 (chặn rút tiền khi chưa KYC, thu hồi KYC) → GĐ 3 eKYC; ADR-032 GĐ 3–4.
15. Matching tiếng Việt < 500 ms (cache bản dịch, dịch nền khi đăng job); thêm asset của platform vào index similarity (R3).

**P3 — Trước khi có người dùng thật / production**
16. Pháp lý: luật sư cho mô hình nhận tiền (NĐ 52/2024), content policy `v1`, các mẫu NDA/hợp đồng, thiết kế xoá dữ liệu cá nhân trong bảng chỉ-ghi-thêm, các nghĩa vụ sàn (mục 6.4).
17. Vận hành: VPS staging + bật `STAGING_DEPLOY_ENABLED`; quản lý secret (Vault hoặc tương đương); alert rule; xoay vòng khoá; cảnh báo ClamAV; công cụ outbox/DLQ; cấu hình trusted proxy (R5); load test webhook.
18. Blockchain: deploy AssetRegistry lên Fuji và ghi địa chỉ; chạy tay luồng MetaMask; chạy Slither (bắt buộc trước mainnet); listener/indexer M13 thay cho poller nftsync.
19. Mobile: chốt phạm vi (nối API, chọn state management) và merge hoặc bỏ `mobile-ui`.
20. Làm lại escrow theo pháp lý (phụ thuộc mục 16); dọn hạ tầng di sản (C25).

---

## 11. Việc đang chờ owner quyết (gom một chỗ)

- Checkpoint 2B SePay, ADR-037; câu hỏi Q14 (payout seller), Q15 (refund AVAX demo), Q16 (`payout_accounts`) ([HANDOVER M05 §7](services/escrow-service/HANDOVER.md)).
- Duyệt ADR-012/013/014/018 (đang Proposed) và cập nhật trạng thái ADR-003/031.
- Các UAT liệt kê ở mục 4.7.
- Hợp đồng `signed` bị huỷ trước Đợt 3: chạy truy vấn trên DB thật rồi duyệt danh sách id (HANDOVER job §8, Đợt 3B).
- Plan bàn giao O1–O4; plan ảnh D1 (dependency) và D8; số ADR-035.
- Chữ "escrow" còn trong wizard; số phận các màn mock; phạm vi mobile.
- Định vị sản phẩm: asset marketplace là lõi hay job workflow (C8 trong [00_TONG_HOP](docs/research/00_TONG_HOP_RESEARCH_VA_LO_TRINH.md)).
- Git flow: bỏ hay dùng lại `develop` (C7).

---

## 12. File này được kiểm chứng thế nào và khi nào cập nhật

- **Đã làm:** đọc route (Fiber/FastAPI), migration, consumer/routing key, config compose/CI, tìm import mock trong web; `git log`, `git branch`, `gh pr list`, `gh run list` / `gh run view` cho CI của `f883186`.
- **Không làm:** chạy test hay E2E ở máy local. Mọi con số E2E/UAT ghi `DOC` là theo HANDOVER. Lý do: AppControl chặn `go test` trên Windows, và E2E cần dựng stack riêng.
- **Cập nhật file này** khi merge một nhánh, khi một ADR đổi trạng thái, hoặc khi thêm hay đóng module. Sửa đúng mục bị ảnh hưởng và đổi ngày ảnh chụp ở đầu file.
