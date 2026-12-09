# AGENTS.md — Freelance Digital Assets Platform

Nền tảng giao dịch tài sản số phi tập trung: AI Matching + Smart Contract Escrow + NFT Ownership.
Trạng thái: Active Development · Mục tiêu: production-grade, người dùng thật, Eureka 2025.
Cập nhật file này khi có quyết định kiến trúc mới. Chi tiết từng quyết định nằm trong `docs/decisions/`.
File này là bản sao của `CLAUDE.md` cho Codex: sửa `CLAUDE.md` trước rồi chép sang đây.

## Tech stack — KHÔNG tự ý thay đổi, KHÔNG thêm dependency khi chưa hỏi

- **Web:** Next.js 14 (App Router), TypeScript, TailwindCSS, shadcn/ui. Web3: wagmi v2 + viem, KHÔNG dùng ethers.js trực tiếp trong app. OCR giấy tờ KYC: tesseract.js chạy trên trình duyệt người duyệt; đọc QR: zxing-wasm trên trình duyệt (ADR-033). Hướng dẫn sử dụng (product tour): tự viết bằng `motion`, nội dung ở `apps/web/lib/tours.ts`, trạng thái đã xem ở `accounts.tours_seen` của user-service (ADR-052)
- **Mobile:** Flutter 3.x, Dart, Riverpod
  - Đăng nhập email OTP/MFA và sinh trắc học: Gateway + `local_auth`/`flutter_secure_storage`, bật bằng `PROVA_API_BASE_URL` (ADR-044). Các màn nghiệp vụ mobile đã nối API qua Gateway (ADR-045). Bản Google Play build bằng `PROVA_STORE_BUILD=true`: chỉ xem và dùng, không mua trong app, không có bề mặt crypto (ADR-055). Đăng nhập Google qua Privy chỉ trên Android 9+, máy Android 7–8 dùng OTP email. Ngôn ngữ VI/EN (`tr(vi, en)`) và chế độ sáng/tối (`AppPrefs`, màu trung tính là getter) theo ADR-066.
- **Go services:** Go 1.26 toolchain (`golang:1.26-alpine`) + Fiber v2. Build/CI/test luôn dùng bản vá 1.26.x mới nhất; `go.mod` ≥ 1.22, chỉ nâng `go` directive khi dependency cần (ADR-003 phụ lục)
- **AI service:** Python 3.11 + FastAPI
  - Matching: BM25 cho query tiếng Anh; SBERT đa ngôn ngữ cho query tiếng Việt có/không dấu, dịch vi→en → BM25 chỉ là fallback (ADR-042)
  - Similarity: tree-sitter + winnowing
  - Pricing: baseline median theo subcategory (XGBoost đã benchmark, thua baseline nên không serve)
  - Moderation: model NSFW local qua RabbitMQ (ADR-035)
  - AI gợi ý kỹ năng / sản phẩm bàn giao (15 Credit/lần) + tạo job từ tài liệu (50 Credit): kết quả JSON qua pipeline Credit ADR-048, đọc .docx/.xlsx bằng stdlib, không lưu file; import không tự đoán ngân sách/cấp độ/hình thức (ADR-059)
- **Queue:** RabbitMQ (publish/consume)
- **Data:** PostgreSQL 16 (ACID) · Redis 7 (TTL cache, pub/sub) · MongoDB (metadata linh hoạt) · IPFS qua Pinata SDK
- **Blockchain:** Solidity ^0.8.20, Hardhat + OpenZeppelin, Slither (audit), Foundry (advanced testing). Avalanche Fuji Testnet → Mainnet
- **Infra:** Docker Compose (local; staging/prod: compose qua SSH, ADR-031; image arm64 cho host Oracle A1, ADR-039) · Caddy (TLS, một domain cho landing + workspace, ADR-039; security header, ADR-057) · ngân sách tài nguyên một host: pool Postgres 10/process, giới hạn CPU container nặng, cache AI trong process (ADR-057) · coturn (TURN cho gọi chat, ADR-034) · GitHub Actions · Terraform (Hetzner VPS) · Prometheus/Grafana/Loki/Jaeger · Cloudflare WAF · HashiCorp Vault

## Monorepo

```
apps/web/                       Next.js — quy tắc riêng: apps/web/AGENTS.md, giao diện: apps/web/DESIGN.md
apps/mobile/                    Flutter — quy tắc riêng: apps/mobile/AGENTS.md, giao diện: apps/mobile/DESIGN.md
services/api-gateway/           Go + Fiber — cửa vào duy nhất cho request bên ngoài
services/user-service/          Go + Fiber
services/asset-service/         Go + Fiber
services/blockchain-service/    Go + Fiber
services/escrow-service/        Go + Fiber — Module 05 (xem HANDOVER)
services/dispute-service/       Go + Fiber — Module 06 (xem HANDOVER)
services/job-service/           Go + Fiber — đăng job (ADR-008, xem HANDOVER); kết quả AI Matching lưu theo job (ADR-058)
services/notification-service/  Go + Fiber — WebSocket real-time, thông báo lưu Postgres + WS qua gateway (ADR-015); chat theo dự án, đính kèm, gọi thoại/video WebRTC + coturn (ADR-034)
services/billing-service/       Go + Fiber — gói Free/Plus/Pro, hoá đơn gói (VietQR qua escrow, Stripe test), ví AI Credit (ADR-048, xem HANDOVER); báo giá AI cho MCP + biên nhận Ed25519 (ADR-060)
services/mcp-server/            Go — MCP server không trạng thái cho Claude/ChatGPT, mọi lệnh đi qua Gateway bằng token của user (ADR-060, runbook docs/runbooks/mcp-connect.md)
services/ai-service/            Python + FastAPI
contracts/                      Solidity
infrastructure/{k8s,helm,docker,terraform}/
monitoring/  .github/workflows/  .claude/  docs/decisions/
turbo.json  docker-compose.yml  Makefile
```

## Lệnh

```bash
make up                        # core services bằng Docker Compose (up-assets: + upload/AI, up-full: tất cả)
make test                      # toàn bộ test
make lint                      # lint mọi service
make migrate-up                # chạy DB migrations
# deploy: GitHub Actions cd-staging (tự động khi push main), cd-production (thủ công) — docs/runbooks/deploy.md
make logs                      # log mọi service; một service: docker compose logs -f api-gateway
```
Danh sách đầy đủ: `make help`.

## Kiến trúc — PHẢI tuân thủ

### Giao tiếp giữa service
- Sync: HTTP/REST qua API Gateway · Async: RabbitMQ (event liên service, blockchain tx) · Real-time: WebSocket trong notification-service
- **KHÔNG** gọi trực tiếp service → service; luôn đi qua Gateway hoặc Queue
- **MCP (ADR-060):** OAuth AS trong user-service (zitadel/oidc), token MCP `aud=prova-mcp` chỉ qua được allowlist route của Gateway (guard test đi hết bảng route). Lượt AI tốn Credit phải có người dùng xác nhận (trang web hoặc elicitation do mcp-server ký), không tin lời model; bản nháp job/asset chỉ tạo từ biên nhận billing ký, không có tool sửa/đăng
- **Dashboard theo vai trò (ADR-061):** số liệu chi tiêu/thu nhập đọc từ `/me/escrow-stats`, `/me/job-stats`, `/billing/stats`, mỗi service tự trả phần của mình; giá trị hợp đồng job hiện riêng, ghi rõ chưa thanh toán qua Prova, không cộng vào tổng; tiền gói chỉ tính VietQR

### Layer trong mỗi Go service
`handler/ → usecase/ → repository/ → entity/`, usecase publish event qua `queue/`.
Handler chỉ HTTP request/response · Usecase chỉ business logic · Repository chỉ DB · Entity chỉ struct.

### Error (Go)
Luôn wrap kèm context, không bao giờ `return err` trần:
```go
return fmt.Errorf("usecase.CreateAsset: %w", err)
```

### Database
- Thao tác nhiều bước → luôn dùng transaction
- Index cho mọi foreign key và field tìm kiếm
- Schema chỉ đổi qua migration `golang-migrate`, không sửa trực tiếp
- User, Asset: soft delete (`deleted_at`), KHÔNG hard delete
- Dữ liệu cho admin chỉ đi qua view `admin_read.*` do service sở hữu bảng định nghĩa và tự GRANT cho `admin_reader` (ADR-036)

### Blockchain
- Mọi blockchain call có retry 3 lần, exponential backoff
- Verify transaction receipt trước khi cập nhật DB
- Private key chỉ nằm trong Vault (prod), không bao giờ trong code hay `.env` commit lên git
- **Thanh toán (ADR-011):** tiền thật chỉ đi qua VietQR, giá tính bằng VND. Rail ví crypto (`ONCHAIN_WALLET`) vẫn giữ và vẫn làm tiếp, nhưng chỉ là demo trên Fuji 43113: gắn nhãn demo, không quy đổi ra VND, tắt ở môi trường có người dùng thật. Chỉ bật với tiền thật khi có ADR mới sau khi luật cho phép
- **Ví testnet (ADR-054):** tài khoản role `SANDBOX` (admin cấp) trả tài sản demo qua contract `ProvaEscrow` (`evm_escrow`) và nạp token qua QR tới trang Sandbox Bank. Chỉ Fuji/Sepolia, tắt mặc định bằng `CRYPTO_SANDBOX_ENABLED`, không tỉ giá, không đổi ra tiền; asset của seller sandbox không nhận rail tiền thật. Key chỉ ở blockchain-service. Demo: `docs/runbooks/wallet-sandbox-demo.md`
- **Avalanche showcase (ADR-063):** Avalanche là lớp niềm tin, không phải lớp tiền. Contract Fuji đã verify trên Snowtrace (`contracts/hardhat.config.cjs`); địa chỉ, tx mẫu và cách tự kiểm ở mục "Built on Avalanche" của `README.md`
- **Verified marketplace PE-1 (ADR-064):** báo cáo kiểm tra chỉ ghi điều đã chạy; biên nhận Ed25519 neo Merkle root on-chain (`EVIDENCE_ENABLED`); xem trước đóng dấu cho ảnh/workflow (`PREVIEW_ENABLED`) và PDF dựng trong sidecar `pdf-renderer` không secret, mạng internal (`PREVIEW_PDF_ENABLED`). Cả ba mặc định tắt, bật theo thứ tự ở `docs/runbooks/deploy.md`
- **Biên nhận bằng chứng (ADR-064):** asset-worker ký L1/L2 sau khi seal, anchor theo lô; khoá chỉ ở asset-worker, tắt bằng `EVIDENCE_ENABLED`.
- **Xem trước PE-2 (ADR-065):** tài liệu Office chuyển PDF trong sidecar `office-renderer` (LibreOffice không engine script, mạng internal `office`, `PREVIEW_OFFICE_ENABLED`); trang web tĩnh của seller chạy thử ở origin riêng `<label>.provaspace.me` qua `preview-gateway` (chỉ đọc MinIO, mạng internal `preview`, phiên 15 phút cho người đã đăng nhập, `PREVIEW_SITE_ENABLED`). Mã seller không bao giờ chạy trong app chính. Cả hai mặc định tắt; domain và chứng chỉ theo `docs/runbooks/deploy.md`

### API response — chuẩn cố định, không thay đổi
```json
{
  "success": true,
  "data": {},
  "error": null,
  "meta": { "timestamp": "2025-01-01T00:00:00Z", "request_id": "uuid" }
}
```
HTTP status theo chuẩn REST (200, 201, 400, 401, 403, 404, 500). Quy ước riêng của dự án:
`202` khi tác vụ async đã được nhận (vd. đã submit blockchain tx) · `409` khi trùng (vd. duplicate hash) · `429` khi vượt rate limit.

## Bảo mật — KHÔNG BAO GIỜ vi phạm

1. Không commit secret, private key, password lên Git
2. Không log dữ liệu nhạy cảm (password, token, private key)
3. Validate + sanitize mọi input; SQL chỉ dùng parameterized query, không nối chuỗi
4. Rate limit mọi public endpoint
5. JWT: access token 15 phút, refresh token 7 ngày
6. Upload file: kiểm MIME type thật từ nội dung, không tin header `Content-Type`
7. Smart contract phải pass Slither trước khi deploy mainnet

## Test — viết cùng lúc với code, không để sau

- **Go:** unit test usecase coverage ≥ 80%; integration test handler với test DB; tên test `TestUsecaseName_Scenario_ExpectedResult`
- **Smart contract:** Hardhat + ethers.js (chỉ trong test contract); 100% happy path + edge case; bắt buộc test overflow, reentrancy, access control
- **AI service:** pytest cho endpoint; đo F1, Precision, Recall
- **Frontend:** Vitest + Testing Library; Playwright E2E cho flow register, buy, report

## Git

- Branch: `main` (prod, protected) · `develop` (integration) · `feature/*` · `fix/*` · `hotfix/*`
- Không merge thẳng vào `main`/`develop`; CI phải pass 100%; cần review nếu có team
- Conventional Commits, scope là tên service/khu vực, type: `feat` `fix` `test` `docs` `chore` `refactor`
  - vd. `feat(asset-service): add IPFS upload handler`, `fix(smart-contract): correct slash percentage calculation`

## Hiệu năng mục tiêu

| Metric | Target |
|--------|--------|
| API Gateway P99 latency | < 50ms |
| Asset listing (cached) | < 10ms |
| AI Matching response | < 500ms |
| Blockchain tx submit | < 2s (async) |
| Concurrent users | > 1,000 |
| Uptime | > 99.5% |

## Domain glossary — dùng đúng tên, không tự đặt lại

| Term | Nghĩa |
|------|-------|
| Asset | Tài sản số được đăng ký trên platform |
| Escrow | Smart contract giữ tiền trung gian |
| Slash | Phạt kinh tế bằng cách trừ stake |
| Stake | Số AVAX seller phải lock để đăng Asset |
| Mint | Tạo NFT đại diện cho Asset |
| Matching | AI ghép cặp Job ↔ Freelancer |
| Similarity | AI phát hiện trùng lặp nội dung |
| Dispute | Tranh chấp giữa buyer và seller |
| Violation | Vi phạm bản quyền được report |

## Module đã hoàn tất — đọc HANDOVER trước khi sửa

| Module | Handover | Quyết định |
|--------|----------|------------|
| 03 Asset Management | `services/asset-service/HANDOVER.md` | `docs/decisions/003-asset-management-v2.md`, `050-asset-license-tiers.md`, `064-evidence-receipts.md` |
| 05 Escrow & Transactions (VietQR thật, ví crypto demo; provider SePay chỉ Test mode, chưa cho phép tiền thật) | `services/escrow-service/HANDOVER.md` | `docs/decisions/004-escrow-dual-rail.md`, `011-payment-vietqr-primary-crypto-demo.md`, `037-sepay-bank-transfer-provider.md`, `050-asset-license-tiers.md`, `053-order-problem-reports-post-release-claims.md`, `054-crypto-wallet-sandbox.md` |
| 06 Dispute & Violation (tranh chấp, báo cáo vi phạm, appeal) | `services/dispute-service/HANDOVER.md` (+ `RUNBOOK.md`) | `docs/decisions/006-dispute-violation.md`, `053-order-problem-reports-post-release-claims.md` |
| Job Posting & quy trình job (đăng job, NDA, đề xuất, mời ứng tuyển, sửa job, thông báo, hợp đồng, bảng task) | `services/job-service/HANDOVER.md` | `docs/decisions/008-job-posting.md`, `012-job-confidentiality.md`, `014-nda-templates-versions.md`, `015-notifications-outbox-websocket-auth.md`, `016-job-workflow-dot1.md`, `017-contracts-nda-lock-chain.md`, `018-task-board.md`, `058-persisted-job-matching.md`, `059-ai-smart-job-posting.md` |

Mỗi HANDOVER có: nguyên tắc không được phá, bản đồ "sửa gì mở file nào", bẫy đã gặp, việc còn mở.

## Quy trình mỗi task

1. Đọc SKILL.md của domain liên quan, và HANDOVER nếu chạm vào module ở bảng trên
2. Tuân thủ layered architecture và các quy tắc ở trên
3. Viết test cùng lúc với code
4. Không thêm dependency mới khi chưa hỏi
5. Ghi quyết định kiến trúc quan trọng vào `docs/decisions/`
6. Đối với những chức năng chưa quen thuộc, đừng viết từ con số 0, hãy tìm kiếm các dự án mã nguồn mở trên GitHub để so sánh ý tưởng trước rồi bắt tay vào làm

## graphify

Knowledge graph của codebase nằm ở `graphify-out/`.
- Câu hỏi về codebase: chạy `graphify query "<question>"` trước (khi có `graphify-out/graph.json`); quan hệ dùng `graphify path "<A>" "<B>"`; khái niệm dùng `graphify explain "<concept>"`
- Điều hướng rộng: dùng `graphify-out/wiki/index.md` nếu có, thay vì duyệt source thô
- Chỉ đọc `graphify-out/GRAPH_REPORT.md` khi review kiến trúc tổng thể hoặc query/path/explain không đủ
- Sau khi sửa code: chạy `graphify update .` (chỉ AST, không tốn API)
