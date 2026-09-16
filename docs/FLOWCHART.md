# FLOWCHART — Freelance Digital Assets Platform

> **Đối tượng:** Người chưa làm dự án — đọc xong là hiểu toàn bộ hệ thống.
> **Công nghệ:** Mermaid.js — render được trên GitHub, VS Code (plugin), GitLab.
> **Cập nhật:** 2026-09-09

---

## 1. Tổng quan kiến trúc hệ thống

Tất cả requests từ client đều đi qua **API Gateway**. Gateway xác thực JWT, ký lại identity headers, rồi forward đến service tương ứng. Các services giao tiếp với nhau qua **RabbitMQ** (async), KHÔNG gọi trực tiếp.

```mermaid
graph TB
    subgraph Clients
        WEB["🌐 Web App<br/>Next.js 14<br/>:3000"]
        MOB["📱 Mobile App<br/>Flutter 3.x"]
    end

    subgraph "API Gateway (:8080)"
        GW["API Gateway<br/>Go + Fiber"]
        GW_verify["JWT Verify<br/>(RS256 offline)"]
        GW_hmac["HMAC Sign<br/>(X-User-* headers)"]
        GW --> GW_verify --> GW_hmac
    end

    subgraph "Backend Services"
        US["👤 User Service<br/>:8081<br/>Auth, Profile, KYC,<br/>RBAC, Wallet"]
        AS["📦 Asset Service<br/>:8082<br/>Upload, IPFS,<br/>State Machine"]
        BS["⛓️ Blockchain Service<br/>:8083<br/>On-chain Registration,<br/>Dispute, Transfer"]
        AI["🤖 AI Service<br/>:8084<br/>Matching, Detection,<br/>Pricing"]
        NS["🔔 Notification Service<br/>:8085<br/>WebSocket,<br/>Real-time Push"]
    end

    subgraph "Data Layer"
        PG[("🐘 PostgreSQL<br/>Shared DB: freelance")]
        RD[("🔴 Redis<br/>OTP, Rate Limit,<br/>Cache")]
        MQ[("🐇 RabbitMQ<br/>asset.events<br/>fdasmart.events")]
        IPFS["📁 IPFS<br/>(Pinata SDK)"]
    end

    subgraph "Blockchain"
        AVAX["avax C-Chain<br/>Avalanche Fuji → Mainnet"]
        SC["📜 AssetRegistry.sol<br/>Solidity ^0.8.24"]
    end

    subgraph "Storage"
        MEDIA["📂 /data/media<br/>(Avatars)"]
        KYC["🔐 /data/kyc-docs<br/>(Encrypted)"]
    end

    WEB & MOB -->|"HTTP + JWT"| GW
    GW_hmac -->|"proxy"| US & AS & AI
    US --> PG & RD & MQ & MEDIA & KYC
    AS --> PG & MQ & IPFS
    BS --> MQ & AVAX
    AI --> MQ
    NS --> MQ
    AVAX -.->|"deploy"| SC
    MQ -.->|"pub/sub"| US & AS & BS & AI & NS
```

### Luồng thông tin tóm tắt

| Thành phần | Vai trò |
|------------|---------|
| **API Gateway** | Điểm vào duy nhất. Xác thực JWT RS256 offline, ký HMAC headers, rate limit, CORS |
| **User Service** | Đăng ký, đăng nhập, 2FA TOTP, Google OAuth, SIWE wallet, profile, RBAC, KYC |
| **Asset Service** | Upload ZIP bundle, validate, hash SHA-256, pin IPFS, quản lý state asset |
| **Blockchain Service** | Gọi smart contract trên Avalanche — register, transfer, dispute |
| **AI Service** | BM25 matching, AST diff + perceptual hash detection, XGBoost pricing |
| **Notification Service** | WebSocket push real-time cho từng user |
| **RabbitMQ** | Message broker async giữa các services |
| **PostgreSQL** | Database chính (shared giữa user-service và asset-service) |
| **IPFS** | Lưu trữ phi tập trung file assets |

---

## 2. Flow xác thực người dùng (Authentication)

### 2.1 Đăng ký & Xác minh email

```mermaid
sequenceDiagram
    autonumber
    participant C as 🌐 Client
    participant GW as ⚙️ API Gateway
    participant US as 👤 User Service
    participant DB as 🐘 PostgreSQL
    participant RD as 🔴 Redis
    participant SMTP as 📧 SMTP (Mailhog)

    Note over C,SMTP: === PHASE 1: Đăng ký ===
    C->>GW: POST /auth/register {email, password, username}
    GW->>GW: Verify JWT (nếu có) → Strip X-User-* → Sign HMAC
    GW->>US: Forward request + HMAC headers
    US->>US: Validate input (email format, password strength, username)
    US->>DB: Hash password (argon2id) → INSERT accounts + profiles (1 TX)
    US->>RD: Store OTP (6 digits, TTL 600s)
    US->>SMTP: Send verification email
    US-->>GW: 201 Created {message: "Check email for OTP"}
    GW-->>C: 201

    Note over C,SMTP: === PHASE 2: Xác minh email ===
    C->>GW: POST /auth/verify-email {email, otp}
    GW->>US: Forward
    US->>RD: Get OTP by email → Compare
    US->>DB: UPDATE accounts SET email_verified = true
    US->>RD: Delete OTP
    US-->>GW: 200 OK
    GW-->>C: 200
```

### 2.2 Đăng nhập & JWT lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant C as 🌐 Client
    participant GW as ⚙️ API Gateway
    participant US as 👤 User Service
    participant DB as 🐘 PostgreSQL
    participant RD as 🔴 Redis

    Note over C,RD: === PHASE 3: Đăng nhập ===
    C->>GW: POST /auth/login {email, password}
    GW->>US: Forward + HMAC headers
    US->>DB: SELECT account by email
    US->>US: Verify argon2id hash
    US->>DB: Check account status & lockout

    alt TOTP enabled
        US-->>GW: 200 {mfa_token: "..."}
        GW-->>C: "Enter 2FA code"
        C->>GW: POST /auth/mfa/verify {mfa_token, code}
        GW->>US: Forward
        US->>US: Verify TOTP code
    end

    US->>DB: INSERT refresh token (family ID, opaque, 7d TTL)
    US->>US: Generate RS256 access token (15min)
    US-->>GW: 200 {access_token, refresh_token}
    GW-->>C: Store refresh_token (httpOnly cookie / response body)

    Note over C,RD: === PHASE 4: Sử dụng API ===
    C->>GW: GET /api/v1/profiles/me<br/>Authorization: Bearer <access_token>
    GW->>GW: Verify RS256 offline via JWKS
    GW->>GW: Strip inbound X-User-* → Sign X-User-ID, X-User-Roles with HMAC
    GW->>US: Forward + HMAC headers
    US->>US: Verify HMAC (KHÔNG verify JWT lại)
    US-->>GW: 200 {profile data}
    GW-->>C: 200

    Note over C,RD: === PHASE 5: Refresh Token Rotation ===
    C->>GW: POST /auth/refresh {refresh_token}
    GW->>US: Forward
    US->>DB: Find refresh token by family_id
    US->>US: Check reuse detection (nếu token đã dùng → revoke toàn family)
    US->>DB: DELETE old token → INSERT new token (new family_id)
    US->>US: Generate new access token
    US-->>GW: 200 {access_token, refresh_token}
    GW-->>C: New tokens
```

---

## 3. Flow Upload & Đăng ký tài sản (Asset Registration)

Đây là **core flow** của toàn bộ platform — từ lúc user upload file đến khi tài sản được đăng ký trên blockchain.

```mermaid
sequenceDiagram
    autonumber
    participant C as 🌐 Client
    participant GW as ⚙️ API Gateway
    participant AS as 📦 Asset Service
    participant DB as 🐘 PostgreSQL
    participant IPFS as 📁 IPFS (Pinata)
    participant MQ as 🐇 RabbitMQ
    participant AI as 🤖 AI Service
    participant BS as ⛓️ Blockchain Service
    participant SC as 📜 Smart Contract
    participant NS as 🔔 Notification Service

    Note over C,NS: === PHASE 1: Upload ===
    C->>GW: POST /assets/upload (ZIP bundle + metadata)
    GW->>GW: Verify JWT → Sign HMAC
    GW->>AS: Forward + HMAC headers

    AS->>AS: Validate ZIP structure (required files)
    AS->>AS: Compute SHA-256 content hash
    AS->>DB: Check UNIQUE content_hash (reject duplicate)

    AS->>IPFS: Pin ZIP bundle via Pinata SDK
    IPFS-->>AS: CID (Content Identifier)

    AS->>DB: INSERT asset (status=PENDING, CID, content_hash)
    AS->>MQ: Publish "asset.uploaded" to asset.events exchange
    AS-->>GW: 202 Accepted {asset_id, status: "PENDING"}
    GW-->>C: 202 (async — kết quả sẽ qua WebSocket)

    Note over C,NS: === PHASE 2: AI Detection (async) ===
    MQ->>AI: Consume "asset.uploaded" (queue: ai-service.detection)
    AI->>IPFS: Download bundle from CID
    AI->>AI: Run similarity detection:
    AI->>AI: ├─ Code: AST diff + tokenization
    AI->>AI: └─ Image: Perceptual hash (pHash)

    alt No match found
        AI->>AI: Verdict = PASS
    else Partial match
        AI->>AI: Verdict = REGISTER_FLAGGED (warning)
    else Exact match
        AI->>AI: Verdict = REJECTED (violation)
    end

    AI->>MQ: Publish "detection.completed" {verdict, evidence, asset_id}

    Note over C,NS: === PHASE 3: Parallel processing (3 consumers) ===

    par Asset Service — Update status
        MQ->>AS: Consume "detection.completed" (queue: asset-service.status)
        AS->>DB: UPDATE asset SET status = verdict
    and Blockchain Service — On-chain registration
        MQ->>BS: Consume "detection.completed" (queue: blockchain-service.registrar)
        BS->>SC: contract.register(assetId, owner, contentHash, CID, ...)
        SC-->>BS: tx hash + block number
        BS->>MQ: Publish "registry.confirmed" {tx_hash, block, status}
    and Notification Service — Push notification
        MQ->>NS: Consume "detection.completed" (queue: notification-service.events)
        NS->>NS: Push WebSocket to asset owner
    end

    Note over C,NS: === PHASE 4: On-chain confirmation ===
    MQ->>AS: Consume "registry.confirmed" (queue: asset-service.status)
    AS->>DB: UPDATE asset SET tx_hash, block_number, status=REGISTERED

    MQ->>NS: Consume "registry.confirmed" (queue: notification-service.events)
    NS->>NS: Push "Asset registered on blockchain!" via WebSocket
```

### Asset State Machine

```mermaid
stateDiagram-v2
    [*] --> PENDING: Upload ZIP
    PENDING --> DETECTING: asset.uploaded
    DETECTING --> PASSED: verdict = PASS
    DETECTING --> REJECTED: verdict = REJECTED
    DETECTING --> HOLD: verdict = REGISTER_FLAGGED
    DETECTING --> ERROR: detection failed
    PASSED --> REGISTERING: blockchain tx submitted
    HOLD --> REGISTERING: manual override / auto-register
    REGISTERING --> REGISTERED: registry.confirmed (success)
    REGISTERING --> FAILED: registry.confirmed (revert)
    REGISTERED --> DISPUTED: flagDispute()
    DISPUTED --> ACTIVE: resolveDispute(ACTIVE)
    DISPUTED --> REVOKED: resolveDispute(REVOKED)
```

---

## 4. Event Bus Architecture (RabbitMQ)

### 4.1 Exchange: `asset.events`

Quản lý lifecycle của asset — từ upload đến on-chain registration.

```mermaid
graph LR
    subgraph "Publishers"
        AS_PUB["📦 Asset Service<br/>(upload)"]
        AI_PUB["🤖 AI Service<br/>(detection)"]
        BS_PUB["⛓️ Blockchain Service<br/>(registration)"]
    end

    subgraph "Exchange: asset.events (topic, durable)"
        EX1["asset.events"]
    end

    subgraph "Routing Keys"
        RK1["asset.uploaded"]
        RK2["detection.completed"]
        RK3["registry.confirmed"]
    end

    subgraph "Queues & Consumers"
        Q1["ai-service.detection"]
        Q2["asset-service.status"]
        Q3["blockchain-service.registrar"]
        Q4["notification-service.events"]
    end

    AS_PUB -->|"asset.uploaded"| EX1
    AI_PUB -->|"detection.completed"| EX1
    BS_PUB -->|"registry.confirmed"| EX1

    EX1 --> RK1 --> Q1
    EX1 --> RK2 --> Q2
    EX1 --> RK2 --> Q3
    EX1 --> RK2 --> Q4
    EX1 --> RK3 --> Q2
    EX1 --> RK3 --> Q4
```

| Routing Key | Publisher | Consumers | Mục đích |
|-------------|-----------|-----------|----------|
| `asset.uploaded` | asset-service | ai-service | Trigger AI detection |
| `detection.completed` | ai-service | asset-service, blockchain-service, notification-service | Cập nhật status + register on-chain + push notification |
| `registry.confirmed` | blockchain-service | asset-service, notification-service | Lưu tx hash + notify user |

### 4.2 Exchange: `fdasmart.events`

Quản lý business events跨越 services (profile, escrow, moderation, KYC).

```mermaid
graph LR
    subgraph "Publishers"
        US_PUB["👤 User Service<br/>(outbox pattern)"]
        FUTURE_PUB["🔮 Future Services<br/>(escrow, moderation)"]
    end

    subgraph "Exchange: fdasmart.events (topic, durable)"
        EX2["fdasmart.events"]
    end

    subgraph "Routing Keys"
        RK_U1["profile.updated"]
        RK_U2["profile.skills_updated"]
        RK_U3["profile.review_created"]
        RK_U4["profile.kyc_submitted"]
        RK_F1["escrow.completed"]
        RK_F2["moderation.review_hidden"]
        RK_F3["asset.listed"]
        RK_F4["asset.delisted"]
        RK_F5["nft.transferred"]
        RK_F6["kyc.ocr_completed"]
        RK_F7["admin.kyc_reviewed"]
    end

    subgraph "Consumers"
        US_CON["👤 User Service<br/>(consumer)"]
    end

    US_PUB -->|"outbox TX"| EX2
    FUTURE_PUB -.->|"future"| EX2

    EX2 --> RK_U1 & RK_U2 & RK_U3 & RK_U4
    EX2 --> RK_F1 & RK_F2 & RK_F3 & RK_F4 & RK_F5 & RK_F6 & RK_F7

    RK_U1 & RK_U2 & RK_U3 & RK_U4 --> US_CON
    RK_F1 & RK_F2 & RK_F3 & RK_F4 & RK_F5 & RK_F6 & RK_F7 -.->|"future"| US_CON
```

| Routing Key | Publisher | Consumer | Mục đích |
|-------------|-----------|----------|----------|
| `profile.updated` | user-service (outbox) | — | Notify other services về profile change |
| `escrow.completed` | escrow-service (future) | user-service | Mở review eligibility gate |
| `moderation.review_hidden` | moderation (future) | user-service | Ẩn review bị reject |
| `asset.listed` / `delisted` | asset-service (future) | user-service | Cập nhật portfolio |
| `nft.transferred` | blockchain (future) | user-service | Cập nhật ownership |

---

## 5. Flow AI Matching

Ghép cặp Freelancer ↔ Job bằng AI. Hỗ trợ cả query tiếng Anh và tiếng Việt.

```mermaid
sequenceDiagram
    autonumber
    participant C as 🌐 Client
    participant GW as ⚙️ API Gateway
    participant AI as 🤖 AI Service
    participant US as 👤 User Service (internal)

    C->>GW: POST /matching/match<br/>{query: "Need React developer", lang: "en"}
    GW->>AI: Forward + HMAC headers

    alt Language = English
        AI->>AI: Query EN → Tokenize
        AI->>AI: BM25 Search (in-memory index)
        AI->>AI: Re-rank by relevance score
        AI->>AI: Return top-K freelancers
    else Language = Vietnamese
        AI->>AI: Query VI → Machine Translate vi→en
        AI->>AI: BM25 Search (translated query)

        alt MT succeeds
            AI->>AI: Re-rank by relevance score
        else MT fails
            AI->>AI: Fallback: SBERT multilingual embedding
            AI->>AI: Cosine similarity re-rank
        end

        AI->>AI: Return top-K freelancers
    end

    AI-->>GW: 200 {matches: [{freelancer_id, score, reason}]}
    GW-->>C: 200

    Note over C,US: === Freelancer Registration (indexing) ===
    C->>GW: POST /matching/freelancer/register<br/>{skills, experience, portfolio}
    GW->>AI: Forward
    AI->>AI: Add to BM25 index (in-memory + pickle persistence)
    AI-->>GW: 200 OK
```

### AI Matching Pipeline (chi tiết)

```mermaid
graph TB
    INPUT["🔍 User Query<br/>'Cần developer React'"]
    LANG{"Language?"}

    subgraph "English Path"
        EN_TOK["Tokenize EN"]
        EN_BM25["BM25 Search"]
        EN_RANK["Re-rank"]
    end

    subgraph "Vietnamese Path"
        VI_MT["Machine Translate<br/>vi → en"]
        MT_OK{"MT success?"}
        VI_BM25["BM25 Search<br/>(translated)"]
        VI_SBERT["SBERT Multilingual<br/>Fallback"]
        VI_RANK["Re-rank"]
    end

    TOP_K["📊 Top-K Results<br/>+ Match Score + Reason"]

    INPUT --> LANG
    LANG -->|"EN"| EN_TOK --> EN_BM25 --> EN_RANK
    LANG -->|"VI"| VI_MT --> MT_OK
    MT_OK -->|"Yes"| VI_BM25 --> VI_RANK
    MT_OK -->|"No"| VI_SBERT --> VI_RANK
    EN_RANK --> TOP_K
    VI_RANK --> TOP_K
```

---

## 6. Database Schema

### 6.1 Entity Relationship Diagram

```mermaid
erDiagram
    accounts ||--o| profiles : "has"
    accounts ||--o{ account_wallets : "owns"
    accounts ||--o{ refresh_tokens : "has"
    accounts ||--o{ login_history : "logs"
    accounts ||--o{ audit_logs : "audited"
    accounts ||--o{ kyc_submissions : "submits"
    accounts ||--o{ oauth_links : "linked via"

    profiles ||--o{ profile_skills : "has"
    profiles ||--o{ portfolio_items : "showcases"
    profiles ||--o{ reviews_received : "receives"
    profiles ||--o{ reviews_written : "writes"

    skills ||--o{ profile_skills : "tagged"

    accounts {
        uuid id PK
        string email UK
        string username UK
        string password_hash
        boolean email_verified
        boolean is_active
        boolean mfa_enabled
        timestamp created_at
        timestamp deleted_at "soft delete"
    }

    profiles {
        uuid id PK
        uuid account_id FK
        string display_name
        string avatar_url
        text bio
        jsonb metadata
        timestamp updated_at
    }

    account_wallets {
        uuid id PK
        uuid account_id FK
        string address UK "EVM address"
        string chain_id
        boolean is_primary
        timestamp linked_at
    }

    skills {
        uuid id PK
        string name UK
        string category
    }

    profile_skills {
        uuid profile_id FK
        uuid skill_id FK
        int proficiency "1-5"
    }

    assets {
        uuid id PK
        uuid owner_id FK → accounts
        string content_hash UK "SHA-256"
        string cid "IPFS CID"
        string status "PENDING|DETECTING|PASSED|REJECTED|REGISTERED|..."
        jsonb detection_results
        string tx_hash "on-chain tx"
        int block_number
        timestamp created_at
        timestamp deleted_at "soft delete"
    }

    refresh_tokens {
        uuid id PK
        uuid account_id FK
        string token_hash UK
        string family_id "rotation family"
        boolean is_revoked
        timestamp expires_at
        timestamp created_at
    }

    login_history {
        uuid id PK
        uuid account_id FK
        string ip
        string user_agent
        boolean success
        timestamp created_at
    }

    kyc_submissions {
        uuid id PK
        uuid account_id FK
        string status "PENDING|APPROVED|REJECTED"
        jsonb documents
        timestamp submitted_at
    }

    oauth_links {
        uuid id PK
        uuid account_id FK
        string provider "google"
        string provider_uid UK
        timestamp linked_at
    }

    audit_logs {
        uuid id PK
        uuid account_id FK
        string action
        jsonb details
        timestamp created_at "monthly partitioned"
    }
```

### 6.2 Database Connections per Service

| Service | PostgreSQL | Redis | RabbitMQ | IPFS | File System |
|---------|:----------:|:-----:|:--------:|:----:|:-----------:|
| api-gateway | ❌ | ❌ | ❌ | ❌ | ❌ |
| user-service | ✅ shared | ✅ | ✅ pub+sub | ❌ | ✅ media+kyc |
| asset-service | ✅ shared | ❌ | ✅ pub+sub | ✅ Pinata | ❌ |
| blockchain-service | ❌ | ❌ | ✅ pub+sub | ❌ | ❌ |
| ai-service | ❌ | ❌ | ✅ pub+sub | ❌ | ✅ models |
| notification-service | ❌ | ❌ | ✅ sub only | ❌ | ❌ |

---

## 7. Glossary — Thuật ngữ & Giải thích

| Thuật ngữ | Viết tắt | Giải thích đơn giản |
|-----------|----------|---------------------|
| **JWT** | JSON Web Token | "Vé xác thực" — mã token chứa thông tin user, hết hạn sau 15 phút |
| **RS256** | RSA Signature SHA-256 | Thuật toán ký JWT dùng cặp khóa công khai/riêng (asymmetric) |
| **JWKS** | JSON Web Key Set | Web endpoint (`/.well-known/jwks.json`) chứa khóa công khai để verify JWT offline |
| **HMAC** | Hash-based Message Auth Code | Mã xác thực dùng chung 1 secret key — nhanh hơn JWT, dùng cho internal calls |
| **Refresh Token** | — | Token dài hạn (7 ngày) dùng để lấy lại access token mới mà không cần login lại |
| **Token Rotation** | — | Mỗi lần refresh → xóa token cũ, tạo token mới. Nếu token cũ bị dùng lại = phát hiện bị đánh cắp |
| **MFA** | Multi-Factor Authentication | Xác thực 2 lớp — sau khi nhập password, phải nhập thêm mã từ Google Authenticator |
| **TOTP** | Time-based One-Time Password | Mã 6 chữ số thay đổi mỗi 30 giây (Google Authenticator) |
| **SIWE** | Sign-In With Ethereum | Đăng nhập bằng ví MetaMask — user ký 1 message, server verify signature |
| **RBAC** | Role-Based Access Control | Phân quyền dựa trên vai trò (Admin, Seller, Buyer) |
| **KYC** | Know Your Customer | Xác minh danh tính — upload CMND/CCCD, server duyệt trước khi cho giao dịch |
| **IPFS** | InterPlanetary File System | Hệ thống lưu trữ phi tập trung — file được phân mảnh và distribute toàn cầu |
| **Pinata** | — | Dịch vụ "pin" (giữ) file trên IPFS — đảm bảo file không bị xóa |
| **CID** | Content Identifier | Mã hash duy nhất đại diện cho 1 file trên IPFS — thay đổi nếu file thay đổi |
| **Content Hash** | SHA-256 | Hash 256-bit của nội dung asset — dùng để phát hiện file trùng lặp |
| **Escrow** | — | Ký quỹ — tiền người mua giữ trung gian trong smart contract, giải phóng khi xác nhận giao dịch thành công |
| **Slash** | — | Phạt kinh tế — khi vi phạm, một phần stake (AVAX) bị trừ để răn đe |
| **Stake** | — | Số AVAX seller phải lock (đặt cọc) khi đăng asset — cam kết chất lượng |
| **BM25** | Best Matching 25 | Thuật toán tìm kiếm văn bản cổ điển — đếm tần suất từ khóa, tính điểm liên quan |
| **SBERT** | Sentence-BERT | AI "hiểu nghĩa" câu — biến câu thành vector số, so sánh khoảng cách |
| **AST** | Abstract Syntax Tree | Cây biểu diễn cấu trúc mã nguồn — dùng để so sánh code trùng lặp |
| **pHash** | Perceptual Hash | "Vân tay hình ảnh" — dù resize/change filter vẫn nhận ra hình giống nhau |
| **Outbox Pattern** | — | Đảm bảo publish event + update DB trong 1 transaction — không mất event |
| **State Machine** | — | Mô hình trạng thái — asset chỉ chuyển từ trạng thái này sang trạng thái khác theo quy tắc |
| **WebSocket** | — | Kết nối real-time hai chiều — server push notification ngay lập tức mà không cần client hỏi lại |
| **Soft Delete** | — | Không xóa thật, chỉ đánh dấu `deleted_at` — dữ liệu vẫn giữ để audit/recovery |

---

> **Cập nhật:** Khi thêm service mới hoặc thay đổi kiến trúc, cập nhật file này cùng lúc với `CLAUDE.md`.
