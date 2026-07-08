# Large-Scale Ownership Detection — Thiết kế cho 1M–100M projects

> Tài liệu thiết kế (2026-07-06). Neo vào: engine Module 3 đã đo thật
> (winnowing blake2b + MinHash-LSH + inverted index + verify 2 tầng, 10MB≈9,4s
> đơn nhân), kiến trúc FDASmart (RabbitMQ/Redis/PostgreSQL/MongoDB/IPFS/k3s),
> và hợp đồng §13 (`is_suspect` ≠ `is_violation`; phán quyết = on-chain
> hash+timestamp + dispute/jury).

---

## 0. Nguyên tắc bất biến

1. **Chi phí mỗi upload không được phụ thuộc N** (số project trong kho).
   Mọi tầng phải là O(T) theo kích thước upload + O(K) ứng viên, N chỉ xuất
   hiện trong log-factor / phí lưu trữ.
2. **Similarity ≠ Violation.** Không tầng nào tự kết luận; đầu ra là cờ +
   bằng chứng + mức (safe→very_high) đưa vào quy trình dispute.
3. **On-chain chỉ giữ anchor** (Merkle root + timestamp + owner trong
   `AssetRegistry.sol`). Fingerprint/token không bao giờ lên chain (gas).
4. **Bằng chứng đọc được**: mọi cờ phải kèm matched_spans dòng-với-dòng —
   đây là lý do chọn fingerprint cục bộ thay vì embedding toàn cục.

---

## 1. Bốn tình huống nghiệp vụ

### 1.1 Chính chủ upload lại đúng project X

```
                    ┌─ Merkle root TRÙNG (exact) ──► IDEMPOTENT
                    │   trả về asset hiện có, đánh dấu "duplicate của chính
                    │   chủ". KHÔNG ownership mới, KHÔNG mint, KHÔNG ghi đè.
 A upload lại X ────┤
                    └─ Root KHÁC nhưng similarity very_high với asset
                        của CHÍNH A ──► đề nghị "NEW VERSION"
                        version++ trong lineage của asset_id cũ, anchor hash
                        mới on-chain, link parent_hash. Ownership date GIỮ
                        NGUYÊN ngày đăng ký gốc.
```

**Quyết định: version-lineage, không ghi đè, không ownership mới.**
Lý do: (a) on-chain là append-only — "ghi đè" là ảo tưởng, hash cũ vẫn tồn
tại vĩnh viễn; (b) lineage bảo toàn ngày-đăng-ký-sớm-nhất, chính là giá trị
pháp lý của hệ thống; (c) idempotent với exact-dup giúp client retry an toàn.
Nhận diện "chính chủ": so `owner_id` của asset khớp nhất với user đang upload
— rẻ, đã có sẵn trong metadata.

### 1.2 Người khác (B) upload project giống/gần giống X của A

Chính sách theo **mức + bằng chứng** (số positive-share đo trên test của từng
band: safe 1,5% · low 13% · medium 51% · high 73% · very_high 97,3%):

| Kết quả detection | Hành động đăng ký | Lý do |
|---|---|---|
| Exact (Merkle root trùng, owner khác) | **TỪ CHỐI** kèm bằng chứng: asset_id của A + timestamp on-chain | Không thể hai người độc lập tạo ra byte-giống-hệt cả project |
| very_high (≥0.8) + rare_shared cao | **GIỮ Ở PENDING** — không mint, thông báo cả A và B, mở cửa sổ xác minh ownership (chain-of-custody: git history có ký, timestamp sớm hơn, mã nguồn trung gian) → jury | precision 97% nhưng vẫn KHÔNG tự động từ chối vĩnh viễn (§13); B có thể là chủ thật upload muộn |
| medium / high | **CHO ĐĂNG KÝ + GẮN CỜ** cross-reference hai chiều, lưu report; A được notify và có quyền mở dispute | vùng xám thật (51–73%) — chặn tự động sẽ buộc tội oan hàng loạt |
| low / safe | Cho đăng ký bình thường, lưu log đối chiếu | nhiễu nền |

**Không bao giờ "từ chối im lặng"** ở mức similarity — chỉ exact-dup mới bị
từ chối thẳng, và cũng kèm đường link bằng chứng để B khiếu nại.

### 1.3 B copy X rồi chỉnh sửa một phần (near-duplicate)

Các phép né tránh và lớp phòng thủ tương ứng (tất cả ĐÃ có trong engine, đã
khóa bằng test):

| Phép chỉnh sửa | Bị hóa giải bởi |
|---|---|
| Đổi tên biến/hàm/class | ID→`<ID>` masking (ablation: score vẫn 1.0) |
| Đổi package/namespace, đổi import | import/package bị strip khỏi token stream |
| Format lại, thêm/xóa comment | tokenizer bỏ whitespace/comment |
| Đổi literal, hằng số | LIT→`<LIT>` masking |
| **Tách/gộp hàm** | winnowing là k-gram trên DÒNG TOKEN LIÊN TỤC — không biết ranh giới hàm; mọi đoạn ≥ 8 token sống sót qua tách/gộp vẫn sinh fingerprint chung. SequenceMatcher alignment bắt block bị di chuyển |
| Đảo thứ tự method/file | fingerprint không phụ thuộc vị trí; test E2E rename+relit+reorder → vẫn cờ |
| Thêm chức năng mới nhỏ | **containment** (|∩|/|fp(X)|) thay Jaccard: X nằm trong B bao nhiêu %, không bị pha loãng bởi phần B thêm; window mode align đúng vùng chép |
| Viết lại từ ý tưởng (không copy) | NGOÀI phạm vi bằng chứng sao chép (reimplemented recall 0.611 — khai báo trung thực); tier semantic (mục 4) chỉ mang tính tư vấn |

**Điểm project-level** (mới, cho scale): điểm từng file chưa đủ — cần gộp:
`project_score = Σ min(rare_fp(f_B) ∩ rare_fp(X)) / Σ rare_fp(X)` (containment
theo phía bị hại X, trọng số theo kích thước file) + bảng ghép file B↔file X
(greedy theo score, mỗi file X ghép tối đa 1 file B). Report: "B chứa 78% nội
dung đặc trưng của X, tập trung ở 12/15 file".

### 1.4 Scale 1M–100M projects → mục 2–6.

---

## 2. Kiến trúc funnel nhiều tầng (multi-stage)

```
                          UPLOAD (zip ≤100MB)
                                │
     ┌──────────────────────────▼───────────────────────────┐
     │ TẦNG 0 — EXACT (O(1), triệt 30–50% traffic dup/retry) │
     │  • blake2b từng file + Merkle root cả project         │
     │  • Bloom filter (RAM, ~1.2GB cho 10^9 hash @1% FP)    │
     │    chặn miss rẻ → KV store (Redis/Scylla) xác nhận    │
     │  • trùng root: chính chủ→idempotent | khác chủ→reject │
     └──────────────────────────┬───────────────────────────┘
                                │ (không exact-dup)
     ┌──────────────────────────▼───────────────────────────┐
     │ TẦNG 1 — RETRIEVAL (sublinear, ứng viên K≈100)        │
     │  normalize (strip import) → winnow blake2b →          │
     │  fp hiếm (DF-capped):                                 │
     │  • INVERTED INDEX fp→posting (shard 256 theo byte đầu)│
     │    → containment (bắt partial reuse) — tín hiệu chính │
     │  • MinHash-LSH (128 perm, seed 42) → Jaccard toàn file│
     │    — tín hiệu phụ cho near-dup cả file                │
     │  union + rank max(containment, est-jaccard) → top-K   │
     └──────────────────────────┬───────────────────────────┘
                                │ K projects
     ┌──────────────────────────▼───────────────────────────┐
     │ TẦNG 2 — VERIFY (chỉ trên K, engine hiện tại)         │
     │  token alignment + AST ratio + window mode + budget   │
     │  → score/level per file-pair → gộp project-level      │
     │  → matched_spans làm bằng chứng                       │
     └──────────────────────────┬───────────────────────────┘
                                │
     ┌──────────────────────────▼───────────────────────────┐
     │ TẦNG 3 — DECISION ROUTER (chính sách mục 1)           │
     │  self-dup / version / pending-review / flag / pass    │
     │  → PostgreSQL (asset, lineage) → blockchain-service   │
     │    (anchor root) → notification (WebSocket)           │
     └──────────────────────────────────────────────────────┘
     [TẦNG 4 — tùy chọn nghiên cứu] embedding + ANN (FAISS/
     Milvus) cho "viết lại từ ý tưởng" — CHỈ advisory, không
     bao giờ tự tạo cờ (không deterministic, không spans)
```

## 3. So sánh phương án kỹ thuật

| Phương án | Vai trò trong thiết kế | Ưu | Nhược | Kết luận |
|---|---|---|---|---|
| Hash Index (blake2b/Merkle) | Tầng 0 | O(1), tuyệt đối chắc, anchor on-chain luôn | chỉ bắt exact | **Dùng** |
| Bloom Filter | trước KV tầng 0 | RAM nhỏ, chặn miss ~O(1) | false positive nhỏ (cần xác nhận lại KV) | **Dùng** (tối ưu, không phải tầng detection) |
| Winnowing Fingerprint | nguyên liệu tầng 1+2 | bằng chứng CỤC BỘ (spans), sống sót mọi chỉnh sửa cục bộ, deterministic | tốn storage nhất | **Dùng** — xương sống |
| Inverted Index fp→doc | tầng 1 chính | containment tự nhiên → partial reuse; đã chứng minh trên SOCO (LSH-only recall 0.69 → hybrid 0.954) | posting skew với fp phổ biến → **cap bằng DF** (fp có DF>cap bị loại — vừa giảm FP vừa giảm storage, một cơ chế 2 tác dụng) | **Dùng** |
| MinHash + LSH | tầng 1 phụ | sketch 1KB/file cố định; sublinear; seed tái lập | Jaccard toàn file ≈ 0 khi partial reuse → mù với case quan trọng nhất | **Dùng kèm**, không đứng một mình |
| SimHash | — | 8B/doc, cực rẻ | 1 vector/cả file → granularity kém hơn MinHash, càng mù partial reuse; không cộng thêm gì so với cặp trên | **Bỏ** |
| Vector Embedding + ANN (FAISS/Milvus) | tầng 4 tùy chọn | recall cho reimplementation (điểm mù hiện tại) | không deterministic (§9), không spans → không đứng được trước jury; GPU cost; drift theo model version | **Advisory only**, sau MVP |
| Hybrid Search | = tổng thiết kế | lấy điểm mạnh từng tầng | độ phức tạp vận hành | **Chính là kiến trúc này** |

## 4. Lưu trữ fingerprint

```
Per FILE (đã chuẩn hóa, import-stripped):
  fp_set     : sorted u64[], delta-encoded varint  (~400 fp × ~3B ≈ 1.2KB)
  minhash    : 128 × u64 = 1KB
  tok_stream : vocab-id array (chỉ cần cho tầng 2; nén ~2B/token)
Per PROJECT:
  merkle_root, file tree + per-file blake2b  → PostgreSQL (asset) + MongoDB (tree)
  fp blobs + tok streams                      → object storage (S3/MinIO), path theo content-hash (dedup tự nhiên giữa version)
Global:
  inverted index: fp(u64) → posting[(project_id u32, file_id u32)]
    shard = fp >> 56 (256 shard), backend ScyllaDB/RocksDB
    CAP: fp có DF > D_max (vd 1000) → chuyển vào "common set", loại khỏi index
  bloom filter exact-hash: RAM mỗi API node
  LSH bands: Redis cluster (band-bucket → doc list)
```

**Ước lượng dung lượng** (giả định project trung bình 300 file source, 200
winnow fp/file = 60k fp/project):

| Quy mô | Postings (16B/entry) | MinHash | Tok streams | Tổng thô |
|---|---|---|---|---|
| 1M projects | 6×10^10 × 16B ≈ **1 TB** | 0.3 TB | ~1.5 TB | ~3 TB — 1 cụm Scylla 3 node NVMe |
| 100M projects | ~100 TB | 30 TB | 150 TB | ~280 TB — 256 shard × ~1TB + object storage lạnh |

Giảm thực tế: DF-cap cắt 20–40% postings (fp phổ biến là fp có posting dài
nhất); dedup content-hash giữa version; tok streams để ở tier lạnh (chỉ đọc
khi vào tầng 2, K≈100 file/lần).

**Chi phí tham khảo** (đơn giá cloud phổ thông): 1M projects ≈ 3TB NVMe+S3 ≈
vài trăm USD/tháng; 100M ≈ 30–60k USD/tháng hạ tầng lưu trữ + ~50–100 worker
CPU cho throughput 1 upload/giây-worker. Compute mỗi upload KHÔNG đổi theo N.

## 5. Độ phức tạp

| Bước | Chi phí (T = token upload, F = fp hiếm, K = ứng viên) |
|---|---|
| Exact hash + bloom | O(số file) |
| Normalize + winnow | O(T) — đo thật: 10MB ≈ 5–9s đơn nhân |
| Tầng 1 lookup | O(F × posting_cap) — posting bị cap nên bound chặt; F ≈ 0.4T/k |
| Tầng 2 verify | O(K × T_c) với budget cứng 3s + pruning (đo: prune 87–96%) |
| Ghi index | O(F) append, async sau khi trả kết quả |
| **Tổng theo N** | **O(1)** ngoài log-factor của KV — mục tiêu đạt |

## 6. Quy trình upload → kết quả

### Flow tổng (funnel) — xem sơ đồ mục 2.

### Sequence diagram

```
User      Gateway    ai-service   RabbitMQ   Worker      FPStore/KV   Postgres   blockchain-svc  Notify
 │ zip ►│                                                                                    
 │      │ auth,rate ►│                                                                       
 │      │            │ job_id ◄─ enqueue ►│                                                  
 │ ◄─── 202 {job_id} │                    │                                                  
 │ poll /ws          │                    │ ► consume ►│                                     
 │                   │                    │            │ unzip, filter (zip_scan)            
 │                   │                    │            │ blake2b files + merkle root         
 │                   │                    │            │ ►── exact lookup ──► FPStore        
 │                   │                    │            │ ◄─ hit? ──┘                         
 │                   │                    │            │  [hit chính chủ → idempotent/version]
 │                   │                    │            │  [hit khác chủ → reject + evidence] │
 │                   │                    │            │ normalize→winnow→ Stage1 (inverted+LSH)
 │                   │                    │            │ Stage2 verify top-K (budget/pruning)│
 │                   │                    │            │ project-level score + level + spans │
 │                   │                    │            │ ►─ asset row / pending / flag ─► Postgres
 │                   │                    │            │ ►─ (nếu pass/version) anchor root ─► blockchain-svc ─► AssetRegistry.sol
 │                   │                    │            │ ►─ async: ghi fp vào index (sau khi trả kq)
 │                   │                    │            │ ►─ progress/kết quả ─────────────► Notify (WS)
 │ ◄──────────────────────── kết quả + level + spans + hành động ──────────────────────────┘
 │  [nếu pending-review/flag: cả A và B nhận notify; A có nút "mở dispute" → oracle + jury → slash]
```

**Thứ tự quan trọng**: chỉ GHI fingerprint của project mới vào index SAU khi
detection xong và asset được chấp nhận/pending — tránh project tự match chính
nó và tránh index rác từ upload bị từ chối. Ghi async, idempotent theo
content-hash.

## 7. Đường di trú từ Module 3 hiện tại (không viết lại)

| Hiện tại (in-process) | Scale-out tương đương |
|---|---|
| `FingerprintLSH.posting` dict | ScyllaDB/RocksDB sharded posting |
| `FingerprintLSH.minhashes` + datasketch LSH | Redis cluster band-buckets |
| `docs.pkl` tok/struct ids | object storage blobs, cache LRU trên worker |
| `common_df` map | bảng DF materialized, cập nhật batch hằng ngày |
| `JobManager` in-process | RabbitMQ + worker pool k3s (HPA) |
| exact-dup (chưa có) | bảng content-hash + bloom — **việc mới duy nhất ở tầng 0** |
| engine Stage2 | GIỮ NGUYÊN — đã có budget/pruning/window |

## 8. Kiến trúc đề xuất cuối cùng cho ownership trên blockchain

**Hybrid 4 tầng: Exact-hash (+Bloom) → Inverted-fingerprint (DF-capped) ∪
MinHash-LSH → Verify alignment (budget) → Decision router**, với:
- Winnowing fingerprint làm đơn vị bằng chứng (deterministic, blake2b, có
  spans — đứng được trước jury và khớp triết lý on-chain anchor);
- Containment làm tín hiệu retrieval chính (partial reuse là kịch bản tấn
  công thực tế nhất);
- Version-lineage cho chính chủ, pending-review cho very_high khác chủ,
  không bao giờ auto-verdict (§13);
- Embedding/ANN chỉ là tầng tư vấn tương lai cho reimplementation.

Lý do chọn (so với thuần-LSH hoặc thuần-embedding): đã có số đo thật chứng
minh hybrid thắng LSH-only (recall 0.69→0.954); embedding không cho bằng
chứng dòng-với-dòng — mà bằng chứng, không phải điểm số, mới là thứ hệ thống
ownership cần đưa vào tranh chấp on-chain.
