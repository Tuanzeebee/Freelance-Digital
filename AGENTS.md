# AGENTS.md — Freelance Digital Assets Platform

> Đây là file bộ nhớ chính của Codex cho dự án.
> Codex PHẢI đọc file này trước khi làm bất kỳ task nào.
> Cập nhật file này mỗi khi có quyết định kiến trúc mới.

---

## 🎯 Project Overview

**Tên:** Freelance Digital Assets Platform
**Mô tả:** Nền tảng giao dịch tài sản số phi tập trung — AI Matching + Smart Contract Escrow + NFT Ownership
**Trạng thái:** Active Development
**Mục tiêu:** Production-grade, real users, Eureka 2025

---

## 🏗️ Tech Stack (KHÔNG được tự ý thay đổi)

### Frontend
- **Web:** Next.js 14 (App Router), TypeScript, TailwindCSS, shadcn/ui
- **Mobile:** Flutter 3.x, Dart, Riverpod (state management)
- **Web3:** wagmi v2 + viem (KHÔNG dùng ethers.js trực tiếp)

### Backend
- **API Gateway:** Go 1.26 toolchain (`golang:1.26-alpine`, `go.mod` ≥ 1.22) + Fiber v2
- **Services:** Go 1.26 toolchain + Fiber v2 (user, asset, blockchain, notification) — build/CI/test luôn dùng Go 1.26.x bản vá mới nhất; `go` directive chỉ nâng khi dependency cần (ADR-003 phụ lục)
- **AI Service:** Python 3.11 + FastAPI — matching BM25 + dịch vi→en (SBERT chỉ fallback), similarity tree-sitter + winnowing, pricing baseline median theo subcategory (XGBoost đã benchmark, thua baseline nên không serve), moderation ảnh bằng model NSFW local qua RabbitMQ (ADR-035)
- **Message Queue:** RabbitMQ (publish/consume pattern)

### Data
- **Primary DB:** PostgreSQL 16 (ACID transactions)
- **Cache:** Redis 7 (TTL-based, pub/sub)
- **Document:** MongoDB (metadata linh hoạt)
- **File Storage:** IPFS via Pinata SDK

### Blockchain
- **Network:** Avalanche Fuji Testnet → Avalanche Mainnet
- **Language:** Solidity ^0.8.20
- **Framework:** Hardhat + OpenZeppelin
- **Tools:** Slither (audit), Foundry (advanced testing)

### Infrastructure
- **Container:** Docker + Docker Compose (local)
- **Orchestration:** Kubernetes k3s (production)
- **CI/CD:** GitHub Actions
- **Package:** Helm Charts
- **IaC:** Terraform (Hetzner VPS)
- **Monitoring:** Prometheus + Grafana + Loki + Jaeger
- **Security:** Cloudflare WAF + HashiCorp Vault

---

## 📁 Monorepo Structure

```
freelance-platform/
├── apps/
│   ├── web/          ← Next.js
│   └── mobile/       ← Flutter
├── services/
│   ├── api-gateway/  ← Go + Fiber
│   ├── user-service/ ← Go + Fiber
│   ├── asset-service/← Go + Fiber
│   ├── blockchain-service/ ← Go + Fiber
│   ├── ai-service/   ← Python + FastAPI
│   └── notification-service/ ← Go + Fiber
├── contracts/        ← Solidity
├── infrastructure/
│   ├── k8s/
│   ├── helm/
│   ├── docker/
│   └── terraform/
├── monitoring/
├── .github/workflows/
├── .Codex/          ← Codex config
├── turbo.json
├── docker-compose.yml
└── Makefile
```

---

## 📐 Architecture Principles (PHẢI tuân thủ)

### 1. Service Communication
- **Sync:** HTTP/REST qua API Gateway (external requests)
- **Async:** RabbitMQ (cross-service events, blockchain tx)
- **Real-time:** WebSocket trong notification-service
- **KHÔNG** gọi trực tiếp service-to-service, phải qua Gateway hoặc Queue

### 2. Layered Architecture (mỗi Go service)
```
handler/ → usecase/ → repository/ → entity/
              ↓
          queue/ (publish events)
```
- Handler: HTTP request/response ONLY
- Usecase: Business logic ONLY
- Repository: Database ONLY
- Entity: Struct definitions ONLY

### 3. Error Handling
```go
// Go — LUÔN wrap error với context
if err != nil {
    return fmt.Errorf("usecase.CreateAsset: %w", err)
}

// KHÔNG được
if err != nil {
    return err
}
```

### 4. Database
- LUÔN dùng transactions cho multi-step operations
- LUÔN có index cho foreign keys và search fields
- Migration dùng `golang-migrate`, KHÔNG sửa schema trực tiếp
- Soft delete (deleted_at) cho User, Asset — KHÔNG hard delete

### 5. Blockchain
- KHÔNG lưu private key trong code hoặc .env commit lên git
- Dùng Vault để manage secrets production
- Mọi blockchain call phải có retry logic (3 lần, exponential backoff)
- Luôn verify transaction receipt trước khi update DB

### 6. API Response Format (CHUẨN, không thay đổi)
```json
{
  "success": true,
  "data": {},
  "error": null,
  "meta": {
    "timestamp": "2025-01-01T00:00:00Z",
    "request_id": "uuid"
  }
}
```

### 7. HTTP Status Codes
- 200: OK
- 201: Created
- 202: Accepted (async, e.g. blockchain tx submitted)
- 400: Bad Request (validation error)
- 401: Unauthorized
- 403: Forbidden
- 404: Not Found
- 409: Conflict (duplicate hash, etc.)
- 429: Too Many Requests
- 500: Internal Server Error

---

## 🔐 Security Rules (KHÔNG BAO GIỜ vi phạm)

1. **KHÔNG** commit secrets, private keys, passwords lên Git
2. **KHÔNG** log sensitive data (password, token, private key)
3. **LUÔN** validate và sanitize input trước khi xử lý
4. **LUÔN** dùng parameterized queries (KHÔNG string concat SQL)
5. **LUÔN** rate limit mọi public endpoint
6. JWT access token TTL: 15 phút | Refresh token TTL: 7 ngày
7. Smart contract PHẢI pass Slither audit trước khi deploy mainnet
8. File upload PHẢI check MIME type thật (không tin Content-Type header)

---

## 🧪 Testing Requirements

### Go Services
- Unit test: usecase layer — coverage ≥ 80%
- Integration test: handler layer với test DB
- Naming: `TestUsecaseName_Scenario_ExpectedResult`

### Smart Contract
- Test coverage 100% cho happy path + edge cases
- Dùng Hardhat + ethers.js test
- Phải test: overflow, reentrancy, access control

### AI Service
- Test accuracy metrics (F1, Precision, Recall)
- Test API endpoints với pytest

### Frontend
- Component test: Vitest + Testing Library
- E2E: Playwright cho critical flows (register, buy, report)

---

## 🔄 Git Workflow

### Branch Strategy
```
main          ← Production only, protected
develop       ← Integration branch
feature/*     ← New features (feature/add-escrow-service)
fix/*         ← Bug fixes (fix/slash-calculation)
hotfix/*      ← Production hotfixes
```

### Commit Convention (Conventional Commits)
```
feat(asset-service): add IPFS upload handler
fix(smart-contract): correct slash percentage calculation
test(user-service): add JWT middleware unit tests
docs(api): update escrow endpoint documentation
chore(infra): update k8s resource limits
refactor(ai-service): optimize matching pipeline
```

### PR Rules
- KHÔNG merge trực tiếp vào main hoặc develop
- CI phải pass 100% trước khi merge
- Cần review nếu có team

---

## 📊 Performance Targets

| Metric | Target |
|--------|--------|
| API Gateway P99 latency | < 50ms |
| Asset listing (cached) | < 10ms |
| AI Matching response | < 500ms |
| Blockchain tx submit | < 2s (async) |
| Concurrent users | > 1,000 |
| Uptime | > 99.5% |

---

## 🗺️ Domain Glossary (dùng đúng tên, không tự ý đặt lại)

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

---

## ⚡ Quick Commands

```bash
make dev          # Chạy toàn bộ local với Docker Compose
make test         # Chạy toàn bộ test
make lint         # Lint tất cả services
make migrate-up   # Chạy DB migrations
make deploy-staging # Deploy lên staging
make logs service=api-gateway # Xem logs
```

---

## 📝 Khi Codex làm task, PHẢI:

1. Đọc AGENTS.md này trước (đã làm rồi ✓)
2. Đọc SKILL.md của domain liên quan
3. Tuân thủ layered architecture
4. Viết test cùng lúc với code (không sau)
5. Không tự thêm dependencies mới khi chưa hỏi
6. Log mọi quyết định kiến trúc quan trọng vào `docs/decisions/`
7. Compact context khi > 60% bằng lệnh `/compact`

## graphify

Chat User–User: see `docs/decisions/021-user-chat.md`. Text chat is owned by a separate module inside notification-service (schema `chat`); Gateway routes `/api/v1/chat/*`. Messages commit before best-effort RabbitMQ/WebSocket fan-out; REST polling recovers missed nudges. Never treat the socket as durable storage or expose confidential Job metadata through chat.

Wallet/profile identity: see `docs/decisions/022-wallet-profile-identity.md`. Prefer EIP-6963 and dedicated OKX/Core providers; never open a generic wallet for another brand. Own profile reads/writes `/profiles/me`, synchronizes the session after a successful save, and uses account-scoped cache keys. Never substitute sample personal details for missing API data.
Wallet sign-in is single-flight within a tab, including modal remounts. Treat wrapped RPC -32002 as a pending wallet request; guide the user to resolve it in the extension and never automatically retry permission requests.

Profile statistics/history: see `docs/decisions/023-profile-statistics-history.md`. Keep these sections visible with real empty states. Reuse profiles/reviews/review_eligibility/portfolio_items/audit_logs. Reputation uses verified visible reviews; no reviews means unknown. Money stays integer strings grouped by currency; audit history must never expose private authentication/KYC data.
Preserve the original profile layout and icons when connecting real data: hero, seven tabs, four setup cards, statistics, skills, reputation and activity. Use real state for badges and counts; do not replace styled sections with plain text or restore sample achievements.
Profile wallet brand logos match dedicated connectors to linked addresses and use account-scoped observed display metadata. Never infer a brand from the legacy hardcoded wallet_type or from an installed extension alone; unknown brands keep the generic icon.

Account navigation/discovery/search: see `docs/decisions/024-account-navigation-wallet-discovery.md`. Account menu links must have real URLs and use requestOpen when the header has no sidebar setter. Detect late wallet providers without reload; never infer installation from opening a store. Chat supports Vietnamese name words and wallet addresses while excluding self/deleted/banned accounts.
The homepage Get started CTA checks the real session (waiting for restore when needed): signed out opens login, signed in opens the role's dashboard directly. Cached display profiles alone must never trigger signed-in navigation.

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.
Chat presence: see `docs/decisions/025-chat-presence.md`. Notification-service tracks each authenticated socket in Redis (30s ping, 90s expiry); never use a process-local boolean for account presence. User-service owns `accounts.last_seen_at`, updated monotonically from throttled RabbitMQ checkpoints. Only conversation participants see presence; Redis failures mean unknown, not offline.
Header/chat notifications: see `docs/decisions/026-header-avatar-chat-notifications.md`. Render the real session avatar. New message and recipient bell notification commit atomically; retries never duplicate notifications. Chat reads clear only matching notifications up to the read sequence. Bell clicks open the conversation ID, including older threads, without switching roles.
Public and workspace headers share UserProfileDropdown; keep logout inside that menu rather than adding a separate landing logout icon.
Hydration: see `docs/decisions/027-hydration-safe-loading.md`. Keep initial server/client markup identical. Loading animations use CSS motion-safe/motion-reduce variants; never branch the initial DOM on a browser-only reduced-motion preference.
Keep the application root as `<section id="prova-root">`: the bundled React runtime can mistake an externally prepended body div for a generic div root. Header and page remain server-rendered; preserve the foreign-node hydration regression test. Navbar owns the theme switch and account summary; do not duplicate those widgets in the workspace sidebar.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
