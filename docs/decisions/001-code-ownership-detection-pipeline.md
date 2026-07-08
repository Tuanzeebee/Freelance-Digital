# ADR-001: Quy trình Detection Code Ownership trên Blockchain

- **Trạng thái:** Accepted (2026-07-08)
- **Người quyết định:** Team Freelance Digital Assets Platform
- **Phạm vi:** asset-service, ai-service (Module 3 similarity), blockchain-service, `contracts/AssetRegistry.sol`

---

## 1. Bối cảnh

Platform cần quy trình xác nhận quyền sở hữu (ownership) source code với 4 mục tiêu:

1. Phát hiện source code trùng lặp **trước khi** xác nhận quyền sở hữu.
2. Tránh cùng một project được đăng ký nhiều lần.
3. Hạn chế việc dùng source code của người khác để đăng ký ownership.
4. Đảm bảo dữ liệu ghi lên blockchain là hợp lệ.

Hiện trạng codebase tại thời điểm quyết định:

- **Detection Engine đã hoàn chỉnh**: `services/ai-service/app/similarity/module3_code/` — pipeline 2 stage (Stage 1: hybrid MinHash-LSH ∪ inverted fingerprint index; Stage 2: fusion AST/token/winnowing), F1 0.812, precision@0.8 = 0.973 trên test Tier-1. API `/check` + `/check/zip` (async 202 + poll), quét ZIP 10MB ≈ 9.4s. Engine chủ đích **không trả `is_violation`** — quyết định vi phạm thuộc tầng trên (xem `module3_code/FLOW.md` §13).
- **`contracts/contracts/AssetRegistry.sol`** đã có khung `Asset{owner, cid, fingerprint, createdAt}` + `register()`/`transfer()`; chưa có access control, commit-reveal, status/dispute.
- **asset-service, blockchain-service** (Go) là stub 501 — interface IPFS/RabbitMQ/repository/wallet đã khai báo nhưng chưa implement.

## 2. Quyết định

### 2.1. Thứ tự xử lý: Detection TRƯỚC, ghi blockchain SAU (kèm commit-reveal)

So sánh hai phương án:

| | **A. Detection trước → ghi chain** | **B. Ghi chain trước → detect sau** |
|---|---|---|
| **Ưu điểm** | Chain sạch — chỉ chứa asset đã verify (đúng mục tiêu 4). Không tốn gas cho asset bị reject. Contract đơn giản, không cần logic revoke phức tạp. Dispute xử lý off-chain, rẻ. | Timestamp ưu tiên tức thì (first-to-file). Không có cửa sổ để kẻ khác đăng ký chen ngang. Ít phụ thuộc gatekeeper tập trung. |
| **Nhược điểm** | Cửa sổ front-run giữa upload và register (kẻ xấu thấy code → đăng trước). Detection engine thành single point of trust. Timestamp ownership trễ theo độ trễ detection. | Chain bị "rác" bởi asset trùng/đạo — vi phạm trực tiếp mục tiêu bài toán. Phải xây revoke/slash on-chain → contract phức tạp, tốn gas, tăng attack surface. User mất gas cho asset bị thu hồi → UX tệ. Lịch sử on-chain immutable ghi vĩnh viễn cả dữ liệu không hợp lệ. |

**Quyết định: Phương án A**, vá nhược điểm front-run bằng **commit-reveal**:

- Ngay khi upload, gửi một tx `commit(keccak256(contentHash ‖ owner ‖ salt))` cực rẻ (~1 SSTORE, ~20k gas) để **khóa timestamp ưu tiên mà không lộ nội dung**.
- Detection PASS → reveal + `register()` đầy đủ. REJECT → commit hết hạn, vô hại.
- Phương án B bị loại vì mâu thuẫn với 3/4 mục tiêu; chi phí sửa sai on-chain luôn đắt hơn chi phí chặn từ đầu off-chain.

Lộ trình theo độ trưởng thành:

| Mức | Cơ chế |
|---|---|
| MVP | A thuần — timestamp off-chain do backend ký |
| Production | A + commit-reveal on-chain |
| Dài hạn | Thêm dispute window + jury |

### 2.2. Quy trình 3 pha: Commit sớm → Detect → Register

```
Pha 0 — COMMIT (đồng bộ, < 2s):
  User upload ZIP → asset-service:
    1. Validate: MIME sniff thật, size cap, zip-bomb guard (tái dùng logic zip_scan.py)
    2. Canonical hash: SHA-256 của bundle đã chuẩn hóa (sort entries, strip timestamps)
    3. Check nhanh trùng exact-hash: Redis → Postgres UNIQUE(content_hash) → 409 nếu trùng
    4. Ghi record PENDING vào Postgres + đẩy file lên IPFS (mã hóa)
    5. (Hardening) blockchain-service gửi commit(keccak256(contentHash‖owner‖salt))
       on-chain → khóa "priority timestamp" chống front-run
    6. Trả 202 + asset_id cho user

Pha 1 — DETECT (bất đồng bộ, giây → phút):
    7. asset-service publish event asset.uploaded lên RabbitMQ
    8. ai-service consume → chạy module3 pipeline:
       Stage 1: exact hash + MinHash-LSH ∪ inverted fingerprint index (recall cao, rẻ)
       Stage 2: AST/token/winnow fusion trên top-K candidates (precision cao)
    9. Verdict 3 nhánh theo score:
       - score < threshold_low  → PASS (auto)
       - score > threshold_high → REJECT (auto, kèm matched_spans làm bằng chứng)
       - ở giữa                 → HOLD → manual review / dispute queue
   10. ai-service publish detection.completed {asset_id, verdict, score, evidence}

Pha 2 — REGISTER (bất đồng bộ, chỉ khi PASS):
   11. blockchain-service consume → ký EIP-712 attestation + gửi tx
       register(assetId, cid, contentHash, fingerprintRoot) (reveal khớp commit ở bước 5)
   12. Retry 3 lần exponential backoff; verify receipt trước khi update DB
   13. Listener bắt event AssetRegistered → update Postgres REGISTERED
       → ai-service index hóa asset mới vào corpus (để phát hiện các upload sau)
   14. notification-service push WebSocket cho user
```

**Bất biến quan trọng:** asset chỉ được **index vào detection corpus sau khi REGISTERED** (bước 13). Nhờ đó corpus chỉ chứa asset hợp lệ, và mọi upload mới luôn được so với toàn bộ asset đã có ownership → chặn đăng ký trùng lẫn đạo code (mục tiêu 2, 3).

### 2.3. Dữ liệu on-chain vs off-chain

Nguyên tắc: **on-chain chỉ lưu cam kết (commitment) 32-byte; dữ liệu thật nằm off-chain; bất kỳ ai cầm dữ liệu off-chain đều tự verify được với commitment on-chain.**

**NÊN lưu on-chain** (bất biến, ≤32 bytes, cần cho việc chứng minh):

| Field | Ý nghĩa |
|---|---|
| `assetId` (bytes32) | keccak256(contentHash ‖ owner) — khóa định danh |
| `owner` (address) | Chủ sở hữu — thứ blockchain tồn tại để chứng minh |
| `contentHash` (bytes32) | SHA-256 canonical bundle — chứng minh "đúng nội dung này" |
| `fingerprintRoot` (bytes32) | Merkle root của winnowing fingerprint set — chứng minh membership từng fingerprint khi dispute mà không lộ toàn bộ |
| `cid` | Con trỏ IPFS tới metadata bundle |
| `committedAt` / `registeredAt` | block.timestamp — bằng chứng thời điểm |
| `status` (enum) | COMMITTED / ACTIVE / DISPUTED / REVOKED |

**KHÔNG lưu on-chain:**

- Source code (to, đắt, lộ IP → IPFS mã hóa)
- Full fingerprint set / MinHash signatures (hàng nghìn giá trị — chỉ cần Merkle root)
- Similarity score, detection report, matched_spans (mutable, bằng chứng nội bộ → Postgres/MongoDB)
- Metadata hiển thị: title, description, tags, price (thay đổi được → MongoDB; neo hash qua CID)
- PII: email, tên user (GDPR — không xóa được on-chain)
- Log nghiệp vụ, trạng thái job detection

### 2.4. Thiết kế Smart Contract (blockchain chỉ phục vụ Ownership)

Giữ triết lý **registry tối giản** — mở rộng `AssetRegistry.sol` hiện có:

```solidity
contract AssetRegistry {                    // Solidity ^0.8.20, OpenZeppelin AccessControl
    bytes32 public constant REGISTRAR_ROLE; // backend oracle (blockchain-service)

    enum Status { NONE, COMMITTED, ACTIVE, DISPUTED, REVOKED }

    struct Asset {
        address owner;
        bytes32 contentHash;
        bytes32 fingerprintRoot;
        string  cid;
        uint64  committedAt;   // timestamp ưu tiên
        uint64  registeredAt;
        Status  status;
    }

    mapping(bytes32 => Asset) private assets;          // assetId => Asset
    mapping(bytes32 => bytes32) private commitments;   // commitHash => assetId placeholder

    // Pha 0: khóa timestamp, không lộ nội dung. Ai cũng gọi được, phí cực thấp.
    function commit(bytes32 commitHash) external;

    // Pha 2: chỉ REGISTRAR (sau khi detection PASS) hoặc owner kèm EIP-712
    // attestation ký bởi oracle. Verify reveal khớp commit nếu có.
    function register(bytes32 assetId, address owner, bytes32 contentHash,
                      bytes32 fingerprintRoot, string calldata cid,
                      bytes32 salt, bytes calldata attestation) external;

    function transfer(bytes32 assetId, address to) external;           // owner only
    function flagDispute(bytes32 assetId) external;                    // REGISTRAR
    function resolveDispute(bytes32 assetId, Status outcome) external; // REGISTRAR/jury

    function verifyOwnership(bytes32 assetId, bytes32 contentHash)
        external view returns (address owner, uint64 since);           // free, cho bên thứ 3

    event AssetCommitted(bytes32 indexed commitHash, uint64 at);
    event AssetRegistered(bytes32 indexed assetId, address indexed owner, bytes32 contentHash, string cid);
    event AssetTransferred(bytes32 indexed assetId, address indexed from, address indexed to);
    event AssetStatusChanged(bytes32 indexed assetId, Status status);
}
```

Quyết định thiết kế:

- **EIP-712 attestation** thay vì backend độc quyền gửi tx: oracle chỉ *ký* "asset này đã pass detection", user (hoặc relayer) gửi tx → user giữ quyền tự chủ, backend không giữ custody.
- **Không nhét ERC-721 vào registry**: registry là source of truth về ownership; NFT (Mint) là tầng optional bên trên — contract `AssetNFT` riêng đọc registry. Phù hợp glossary dự án (Mint là khái niệm riêng).
- Custom errors, events cho mọi state change (event listener của blockchain-service dựa vào đây), UNIQUE contentHash → revert `AssetAlreadyExists`.
- Pass Slither audit trước mainnet (rule dự án).

### 2.5. Kiến trúc tổng thể

```mermaid
flowchart LR
    U[User / Web / Mobile] --> GW[API Gateway<br/>Go+Fiber]
    GW --> AS[asset-service<br/>upload, hash, validate]
    AS --> IPFS[(IPFS/Pinata<br/>encrypted bundle)]
    AS --> PG[(PostgreSQL<br/>assets, status,<br/>detection reports)]
    AS --> RD[(Redis<br/>exact-hash cache,<br/>job status)]
    AS -- asset.uploaded --> MQ{{RabbitMQ}}
    MQ -- consume --> AI[ai-service<br/>module3 engine<br/>LSH + AST/winnow]
    AI --> IDX[(Fingerprint Index<br/>LSH + inverted)]
    AI -- detection.completed --> MQ
    MQ -- PASS --> BC[blockchain-service<br/>EIP-712 sign, tx, retry]
    BC --> AVAX[[AssetRegistry.sol<br/>Avalanche Fuji]]
    AVAX -- events --> BC
    BC -- registry.confirmed --> MQ
    MQ --> NT[notification-service<br/>WebSocket]
    NT --> U
    BC -.keys.-> VAULT[(Vault)]
```

Phân vai:

- **asset-service** = orchestrator trạng thái: state machine `PENDING → DETECTING → PASSED/REJECTED/HOLD → REGISTERING → REGISTERED/FAILED` trong Postgres; mọi transition qua transaction.
- **ai-service** = pure function: nhận bundle, trả verdict + evidence. Không biết blockchain. Index chỉ nhận asset REGISTERED.
- **blockchain-service** = adapter duy nhất chạm chain: abigen bindings, wallet/Vault, retry, receipt verify, event listener (đối soát 2 chiều: tx gửi đi và event nghe về phải khớp).
- Toàn bộ cross-service qua RabbitMQ — không gọi service-to-service trực tiếp (nguyên tắc kiến trúc dự án).

### 2.6. Sequence Diagram

```mermaid
sequenceDiagram
    actor U as User
    participant GW as API Gateway
    participant AS as asset-service
    participant MQ as RabbitMQ
    participant AI as ai-service (module3)
    participant BC as blockchain-service
    participant SC as AssetRegistry (Fuji)
    participant NT as notification-service

    U->>GW: POST /assets/upload (ZIP)
    GW->>AS: forward
    AS->>AS: validate + canonical SHA-256
    AS->>AS: check exact-hash (Redis/PG) — 409 nếu trùng
    AS->>SC: (optional) commit(commitHash) — khóa timestamp
    AS->>AS: IPFS add (encrypted) + PG insert PENDING
    AS-->>U: 202 {asset_id}
    AS->>MQ: publish asset.uploaded
    MQ->>AI: consume
    AI->>AI: Stage1 LSH retrieval → Stage2 AST/token/winnow
    AI->>MQ: publish detection.completed {verdict, score, evidence}
    alt verdict = PASS
        MQ->>BC: consume
        BC->>BC: sign EIP-712 attestation (key từ Vault)
        BC->>SC: register(assetId, owner, contentHash, fpRoot, cid, salt, attestation)
        SC-->>BC: event AssetRegistered
        BC->>BC: verify receipt (3 retry, backoff)
        BC->>MQ: publish registry.confirmed
        MQ->>AS: update PG → REGISTERED
        MQ->>AI: index asset vào corpus
    else verdict = REJECT
        MQ->>AS: update PG → REJECTED (+ evidence spans)
    else verdict = HOLD
        MQ->>AS: update PG → HOLD → manual review queue
    end
    MQ->>NT: notify
    NT-->>U: WebSocket: kết quả + tx hash / lý do reject
```

### 2.7. Flow Diagram

```mermaid
flowchart TD
    A[Upload ZIP] --> B{Validate<br/>MIME/size/bomb}
    B -- fail --> R1[400 Reject]
    B -- ok --> C[Canonical SHA-256]
    C --> D{Exact hash<br/>đã tồn tại?}
    D -- có --> R2[409 Duplicate]
    D -- không --> E[commit on-chain optional<br/>+ IPFS + PG PENDING → 202]
    E --> F[Stage 1: LSH retrieval<br/>top-K candidates]
    F --> G[Stage 2: AST/token/winnow<br/>fusion score]
    G --> H{Score?}
    H -- "< t_low" --> I[PASS]
    H -- "> t_high" --> R3[REJECT + evidence]
    H -- giữa --> M[HOLD → manual review]
    M -- duyệt --> I
    M -- từ chối --> R3
    I --> J[EIP-712 attestation<br/>→ register tx]
    J --> K{Receipt OK?}
    K -- fail --> J2[Retry ≤3 backoff] --> K
    K -- ok --> L[PG REGISTERED<br/>+ index vào corpus<br/>+ notify user]
```

## 3. Best Practices

**Bảo mật**

- Private key oracle trong Vault (rule dự án); attestation có `nonce + deadline` chống replay; REGISTRAR_ROLE revoke/rotate được.
- IPFS bundle mã hóa (AES-256, key trong Vault) — CID công khai nhưng nội dung không lộ; chỉ giải mã khi escrow release/dispute.
- MIME sniff thật + zip-bomb guard (tái dùng `zip_scan.py`: 500MB declared cap, 2000 files, 10MB/member, NUL sniff).
- Rate limit endpoint upload; idempotency key theo contentHash.
- Slither audit contract; test reentrancy/access-control/overflow.
- Detection engine không bao giờ trả `is_violation` — giữ ranh giới trách nhiệm pháp lý (đã hardcode trong module3).

**Hiệu năng**

- Exact-hash check ở Pha 0 chặn phần lớn duplicate với chi phí O(1) trước khi tốn compute AI.
- Stage 1 rẻ lọc trước, Stage 2 đắt chỉ chạy trên top-K (module3 đã làm: 10MB ≈ 9.4s).
- Job queue map sang RabbitMQ đúng như `module3_code/src/api/jobs.py` đã ghi chú; budget 10min/job → partial result.
- Redis cache verdict theo contentHash — re-upload cùng nội dung không chạy lại pipeline.

**Mở rộng**

- ai-service workers scale ngang theo queue depth (K8s HPA trên RabbitMQ metrics).
- Fingerprint index: bắt đầu in-process; khi corpus > ~10⁵ assets tách thành index service riêng, shard theo language.
- Event-driven toàn tuyến → thêm consumer mới (analytics, audit) không sửa producer.

**Chi phí giao dịch**

- Mỗi register ~3–4 SSTORE — struct packing (uint64 timestamps + enum chung 1 slot).
- Commit = 1 SSTORE (~20k gas) — đủ rẻ để làm mặc định.
- Không lưu string dài on-chain: cân nhắc CID dạng bytes32 (CIDv1 raw digest) thay vì string.
- Volume cao: registrar gom nhiều register vào 1 tx (multicall).
- Đọc (`verifyOwnership`) là view — miễn phí cho bên thứ 3.

## 4. Hệ quả

**Tích cực:**

- Chain chỉ chứa ownership hợp lệ; contract giữ được tối giản, dễ audit.
- Ba component hiện có (module3 engine, AssetRegistry.sol, Go service stubs) khớp thẳng vào kiến trúc — phần cần xây là "phần giữa": implement asset-service (IPFS/PG/hash), wire module3 vào ai-service router thật, implement blockchain-service (abigen, wallet, listener).
- Commit-reveal đóng cửa sổ front-run với chi phí không đáng kể.

**Đánh đổi / rủi ro chấp nhận:**

- Detection engine + oracle là điểm tin cậy tập trung (mitigate: EIP-712 attestation công khai verify được, dispute + jury ở giai đoạn sau).
- Ownership final chậm hơn vài giây → phút so với ghi chain trực tiếp (mitigate: committedAt vẫn giữ ưu tiên thời gian).
- False positive của detection chặn nhầm asset hợp lệ (mitigate: nhánh HOLD + manual review, precision@0.8 = 0.973).

## 5. Việc triển khai tiếp theo (ngoài phạm vi ADR này)

1. Mở rộng `AssetRegistry.sol` theo §2.4 + test Hardhat 100% coverage + Slither.
2. Implement asset-service: upload handler, canonical hash, IPFS client, RabbitMQ publisher, state machine.
3. Wire module3 engine vào `app/similarity/router.py` (thay stub) + RabbitMQ consumer.
4. Implement blockchain-service: abigen bindings, Vault wallet, tx retry, event listener.
5. Migration Postgres: bảng `assets` với UNIQUE(content_hash), status enum, index FK.
