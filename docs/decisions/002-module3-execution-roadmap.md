# ADR-002: Roadmap thực thi Module 3 — hợp nhất ADR-001 và LARGE_SCALE_DETECTION

- **Trạng thái:** Accepted (2026-07-08)
- **Người quyết định:** Team Freelance Digital Assets Platform
- **Tham chiếu:**
  - [ADR-001 — Quy trình Detection Code Ownership trên Blockchain](001-code-ownership-detection-pipeline.md)
  - [LARGE_SCALE_DETECTION.md — Thiết kế cho 1M–100M projects](../../services/ai-service/app/similarity/module3_code/docs/LARGE_SCALE_DETECTION.md)

---

## 1. Bối cảnh

Module 3 (code similarity / ownership detection) có 2 tài liệu thiết kế song song, cần quyết định thứ tự thực thi:

- **ADR-001** (Accepted 2026-07-08): quy trình sản phẩm end-to-end Commit → Detect → Register, commit-reveal, thiết kế `AssetRegistry.sol`, phân vai asset-service / ai-service / blockchain-service.
- **LARGE_SCALE_DETECTION.md** (2026-07-06): thiết kế scale 1M–100M projects — funnel 4 tầng (exact+Bloom → inverted∪LSH → verify → decision router), hạ tầng Scylla/shard, bảng chính sách quyết định theo owner + band, đường di trú từ engine hiện tại (§7).

Hiện trạng: engine module3 đã hoàn chỉnh và đo thật (F1 0.812, precision@0.8 = 0.973 trên test Tier-1) nhưng **chưa nối vào đâu** — router ai-service còn stub, asset-service/blockchain-service trả 501, `AssetRegistry.sol` mới có khung.

## 2. Quyết định

### 2.1. Thực thi ADR-001 trước; LARGE_SCALE là đường di trú kích hoạt theo ngưỡng corpus

1. **Đường găng sản phẩm**: engine tốt đến đâu cũng vô nghĩa khi chưa có pipeline upload → detect → register chạy thật. ADR-001 xây "phần giữa" còn thiếu.
2. **Quan hệ phụ thuộc**: LARGE_SCALE tự khai báo là *đường di trú, không viết lại* (§7) — nó giả định pipeline end-to-end đã tồn tại. Không có gì để "scale" khi chưa có gì chạy.
3. **Chồng lấn có lợi**: Pha 0 của ADR-001 (exact-hash check) chính là Tầng 0 của LARGE_SCALE — thứ mà LARGE_SCALE §7 gọi là "việc mới duy nhất ở tầng 0". Làm ADR-001 là tự động hoàn thành Tầng 0.
4. **Chi phí**: hạ tầng LARGE_SCALE (Scylla sharded posting, Bloom ~1.2GB, Redis cluster LSH bands) chỉ cần khi corpus > ~10⁵ assets — chính ADR-001 §3 "Mở rộng" cũng đặt ngưỡng này. Corpus hiện tại ≈ 0.

### 2.2. Không chọn 1 bỏ 1 — kéo 3 phần "rẻ nhưng giá trị" của LARGE_SCALE vào ADR-001 ngay

Ba hạng mục sau lấy từ LARGE_SCALE nhưng chi phí hạ tầng ≈ 0, và ADR-001 đằng nào cũng cần khi implement. Đây là **spec bổ sung cho bước 2** của roadmap (§2.3):

**(a) Chính sách quyết định owner-aware theo band** (LARGE_SCALE §1.1–1.2) — thay cho verdict 3 nhánh phẳng PASS/REJECT/HOLD ở bước 9 của ADR-001:

| Tình huống | Hành động |
|---|---|
| Chính chủ + exact-dup (Merkle root trùng) | **Idempotent** — trả về asset hiện có, không 409, không ownership mới |
| Chính chủ + very_high với asset của chính mình | Đề nghị **NEW VERSION** — version-lineage, anchor hash mới, giữ nguyên ngày đăng ký gốc |
| Khác chủ + exact | **Từ chối** kèm bằng chứng (asset_id + timestamp on-chain của chủ gốc) |
| Khác chủ + very_high (≥0.8) | **PENDING** — không register, notify cả 2 bên, cửa sổ xác minh → jury |
| Khác chủ + medium/high | **Đăng ký + gắn cờ** cross-reference 2 chiều; chủ gốc được notify, có quyền mở dispute |
| low/safe | Pass, lưu log đối chiếu |

Nguyên tắc giữ nguyên từ cả 2 tài liệu: không bao giờ "từ chối im lặng"; engine không trả `is_violation` — phán quyết thuộc tầng decision router + dispute. Chính sách này chặn ngay các case UX gặp từ ngày đầu (re-upload hợp lệ, đăng version mới), không phải chỉ ở 1M scale.

**(b) Điểm project-level containment** (LARGE_SCALE §1.3): engine hiện chấm theo file-pair; verdict cho cả ZIP cần công thức gộp:

```
project_score = Σ min(rare_fp(f_B) ∩ rare_fp(X)) / Σ rare_fp(X)
```

(containment theo phía bị hại X, trọng số theo kích thước file) + bảng ghép file B↔file X (greedy theo score, mỗi file X ghép tối đa 1 file B). Bổ sung vào engine kèm test — bước 9 của ADR-001 cần cái này để verdict đúng ở mức project.

**(c) Seam cho scale**: trừu tượng hóa FingerprintStore / LSH store thành interface trong module3, để sau này swap in-process dict → Scylla/Redis đúng bảng di trú §7 mà không sửa engine. Chỉ là ranh giới code — **không dựng hạ tầng mới bây giờ**.

### 2.3. Thứ tự triển khai (sắp lại ADR-001 §5)

| Bước | Việc | Vì sao thứ tự này | Tiêu chí "xong" |
|---|---|---|---|
| 1 | Migration Postgres (bảng `assets`, UNIQUE(content_hash), status enum, index FK) + asset-service Pha 0: upload handler, canonical SHA-256, exact-dup check (idempotent chính chủ / 409 khác chủ), IPFS client, publish `asset.uploaded` | Nền của mọi thứ; hoàn thành luôn Tầng 0 của LARGE_SCALE | Upload ZIP qua Gateway → 202 + asset_id; re-upload cùng nội dung → idempotent; unit test usecase ≥ 80% |
| 2 | Wire module3 vào router ai-service thật + RabbitMQ consumer + decision router theo band (§2.2a) + điểm project-level (§2.2b) + storage seam (§2.2c) | Biến engine thành service thật | Event `asset.uploaded` → `detection.completed` với verdict theo band + evidence spans; test policy đủ 6 nhánh bảng §2.2a |
| 3 | blockchain-service (abigen, Vault wallet, tx retry 3 lần backoff, event listener) + mở rộng `AssetRegistry.sol` theo ADR-001 §2.4 (commit-reveal, EIP-712, status enum) | Song song được với bước 2. MVP dùng timestamp backend-ký trước, commit on-chain thêm sau (đúng bảng lộ trình ADR-001 §2.1) | Hardhat coverage 100% happy path + edge cases (reentrancy/access control/overflow); pass Slither; PASS verdict → asset REGISTERED trên Fuji, receipt verified |
| 4 | notification-service wiring: WebSocket kết quả + notify 2 chiều khi PENDING/flag (cả chủ gốc lẫn người upload) | Phụ thuộc event từ bước 1–3 | User nhận kết quả + tx hash / lý do reject qua WebSocket; case flag: cả A và B đều nhận notify |

Bất biến giữ nguyên từ cả 2 tài liệu: asset chỉ được **index vào detection corpus sau khi REGISTERED/accepted**, ghi async + idempotent theo content-hash.

### 2.4. Danh mục hoãn + ngưỡng kích hoạt

| Hạng mục (LARGE_SCALE) | Ngưỡng kích hoạt |
|---|---|
| Bloom filter exact-hash trên RAM API node | Traffic upload đủ lớn để KV lookup thành bottleneck (đo P99 Pha 0 > 500ms) |
| Sharded posting store (ScyllaDB/RocksDB, 256 shard) | Corpus > ~10⁵ assets hoặc in-process index không vừa RAM worker |
| Redis cluster cho LSH band-buckets | Cùng ngưỡng với posting store |
| Bảng DF materialized cập nhật batch | Khi tách index service riêng |
| Tầng 4 embedding + ANN (FAISS/Milvus) cho reimplementation | Sau MVP, chỉ advisory — không bao giờ tự tạo cờ (không deterministic, không spans) |

## 3. Hệ quả

**Tích cực:**

- Một đường thực thi duy nhất, không phải chọn giữa 2 tài liệu; LARGE_SCALE trở thành phụ lục scale có ngưỡng kích hoạt rõ ràng thay vì việc phải làm ngay.
- Chính sách owner-aware và project-level score được đưa vào từ MVP — tránh phải sửa decision router và schema lineage sau này.
- Storage seam giữ chi phí di trú về sau ở mức swap implementation, không viết lại engine.

**Đánh đổi / rủi ro chấp nhận:**

- Bước 2 nặng hơn so với chỉ wire verdict 3 nhánh (thêm policy 6 nhánh + công thức project-level + test) — chấp nhận vì đây là logic sản phẩm cốt lõi, làm sau đắt hơn.
- Version-lineage cần thêm cột `parent_hash`/`version` trong schema từ bước 1 dù tính năng chỉ dùng từ bước 2 — chấp nhận để tránh migration lần 2.
- Hạ tầng scale bị hoãn có chủ đích: nếu corpus tăng đột biến vượt 10⁵ sớm hơn dự kiến, phải kích hoạt di trú §7 gấp (mitigate: seam đã có sẵn từ bước 2).
