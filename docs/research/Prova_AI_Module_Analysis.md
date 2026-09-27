# Prova — Phân tích module AI/ML cho Digital Asset Marketplace

> **Phạm vi tài liệu:** Phân tích dựa trên [`FDASmart_Bao_cao_tong_hop.md`](./FDASmart_Bao_cao_tong_hop.md), hiện trạng repository và các benchmark đang được lưu cùng dự án. Đây là tài liệu phân tích/đề xuất, không phải tuyên bố rằng mọi module bên dưới đã được triển khai.
>
> **Nguyên tắc trung tâm:** Không biến mọi chức năng thành AI. Hash, parser, AST, static analysis, dependency scanner, sandbox và automated test được ưu tiên khi chúng tạo ra kết quả dễ kiểm chứng hơn model xác suất.

---

## 0. Tóm tắt điều hành

Prova cần AI ở một số điểm có giá trị rõ ràng: xếp hạng asset/freelancer phù hợp, tìm nội dung gần trùng sau khi bị chỉnh sửa, và—khi đã có đủ dữ liệu—phát hiện hành vi thị trường bất thường. Tuy nhiên, phần lớn dây chuyền bảo vệ marketplace nên dựa trên kỹ thuật tất định: xác thực tệp, hash, quét dependency/secret/license, build và test trong sandbox, lưu bằng chứng, rồi chuyển ca không chắc chắn cho moderator.

Kết luận chính:

- **Matching phù hợp với Prova**, nhưng “AI” không mặc định đồng nghĩa với deep learning. BM25 là baseline mạnh; embedding chỉ nên được dùng ở nhánh mà benchmark chứng minh có lợi.
- **Code similarity là năng lực AI/IR trưởng thành nhất hiện có của repo.** Nó tìm dấu hiệu sao chép và cung cấp vùng code khớp; nó không chứng minh quyền tác giả hoặc tự kết luận vi phạm.
- **UI/UX và template similarity nên là hybrid:** exact hash và perceptual hash trước, embedding hình ảnh và cấu trúc layer/component sau. Framework, design system và starter kit phổ biến là nguồn false positive lớn.
- **Asset security chủ yếu là security engineering, không phải “AI antivirus”.** Malware, vulnerability, leaked secret, malicious dependency và suspicious behavior là năm vấn đề khác nhau, cần output và bằng chứng khác nhau.
- **Sandbox không phải AI.** Security sandbox bảo vệ hạ tầng; safe preview giúp buyer trải nghiệm sản phẩm. Safe preview chỉ làm việc lấy toàn bộ source khó hơn, không thể biến nội dung đã render thành DRM tuyệt đối.
- **Listing compliance nên trả kết quả theo từng claim** (`pass`, `fail`, `unknown`), dựa trước hết vào build/test/static evidence. AI có thể trích claim hoặc nối claim với bằng chứng, không được tự tuyên bố seller nói dối.
- **Pricing hiện chưa có cơ sở để gọi là “AI định giá production”.** Benchmark trong repo chọn median theo subcategory làm serving baseline; XGBoost chỉ nên quay lại khi dữ liệu giao dịch thật vượt data gate và model thắng baseline đã chốt trước.
- **Graph fraud và review authenticity là future work.** Dữ liệu mô phỏng có thể chứng minh pipeline nghiên cứu, nhưng không đủ để biện minh cho enforcement production.

### Ưu tiên đề xuất

| Tier | Năng lực | Quyết định |
|---|---|---|
| **Tier 1 — Nên triển khai/hoàn thiện** | Matching; code similarity; UI/template similarity ở mức hash + preview; safety scan tất định; listing verification | Giá trị trực tiếp, bằng chứng rõ, phù hợp source code/template là phân khúc đầu tiên |
| **Tier 2 — Có thể triển khai** | Isolated preview; semantic visual similarity; pricing sau data gate | Có giá trị nhưng tăng chi phí vận hành hoặc phụ thuộc dữ liệu thật |
| **Tier 3 — Future research** | Graph fraud, review authenticity, 3D/audio/model-AI similarity | Thiếu volume, nhãn hoặc hạ tầng để vận hành đáng tin cậy ở MVP |
| **Non-AI** | MIME/archive validation, hash, secret/license/dependency scan, build/test, sandbox isolation, policy workflow | Dùng thuật toán và security engineering thay vì gắn nhãn AI |

---

## 1. Cách đọc kết quả: bằng chứng khác dự đoán

### 1.1. Bốn mức kết quả

| Mức | Ví dụ | Có thể kết luận gì? | Không được kết luận gì? |
|---|---|---|---|
| **Fact — sự kiện đo được** | SHA-256 giống nhau; build exit code 1; dependency `x@1.2.3` có advisory | Hệ thống quan sát được sự kiện cụ thể, có thể tái lập | Ý định gian lận hoặc quyền sở hữu pháp lý |
| **Deterministic finding — phát hiện theo luật** | Rule Semgrep khớp một call nguy hiểm; license SPDX xung đột policy | Rule nào khớp, ở file/dòng nào | Code chắc chắn bị khai thác hoặc seller cố ý cài backdoor |
| **Risk signal / prediction — tín hiệu xác suất** | Similarity 0,91; malware risk 0,82; anomaly score cao | Case giống các mẫu rủi ro và cần kiểm tra thêm | “92% đạo văn”, “82% chắc chắn là malware” |
| **Human/policy decision — quyết định nghiệp vụ** | Approve, hold, quarantine, reject, mở dispute | Hành động của marketplace sau khi cân bằng bằng chứng và policy | Không được che giấu rằng quyết định có yếu tố con người/policy |

Một score 0,92 chỉ có nghĩa theo định nghĩa của module đó. Với cosine similarity, nó là độ gần giữa hai vector; với classifier, nó có thể là xác suất đã hiệu chỉnh; với một rule engine, thậm chí không nên biểu diễn dưới dạng xác suất. Tài liệu và UI phải đặt score cạnh **evidence** và **limitation**, không hiển thị một con số bí ẩn như bằng chứng tuyệt đối.

### 1.2. Trạng thái năng lực trong tài liệu

- **Đã triển khai:** Có code/API trong repository.
- **Đã benchmark nhưng còn giới hạn:** Có số đo tái lập được, nhưng dataset hoặc setup chưa đại diện đầy đủ cho production Prova.
- **Mới đề xuất:** Có thiết kế khả thi nhưng chưa có implementation hoặc benchmark trong repo.

---

## 2. Reality check — repo hiện có gì?

| Năng lực | Hiện trạng xác nhận từ repo | Điều cần nói trung thực |
|---|---|---|
| **Matching** | FastAPI có `/api/v1/matching/match`; BM25 + dịch VI→EN; SBERT là fallback. Benchmark mới nhất đo BM25 `0.201` và SBERT-ANN `0.249` NDCG@10 trên 20.000 profile/150 query | Con số `BM25 0.210 vs SBERT 0.127` trong báo cáo tổng hợp là kết quả/setup cũ. Benchmark mới không tự động đổi kiến trúc production vì query, corpus và qrels khác; cần benchmark đúng traffic Prova |
| **Pricing** | API `/api/v1/pricing/suggest-price`; gate v3 chọn `median_subcategory_baseline`. XGBoost v3 cải thiện MedAE 8,94% nhưng không đạt ngưỡng 10%, thua về within-subcategory lift | Không gọi output hiện tại là “giá do XGBoost dự đoán”. Đây là gợi ý theo baseline thống kê, confidence tối đa ở bootstrap chỉ nên là `medium` |
| **Code similarity** | API `/api/v1/similarity/check`; tree-sitter + Winnowing + MinHash-LSH/inverted index + AST/token verification; F1 `0.8176`, precision tại score ≥0,8 là `0.9726` | Chỉ trả `is_suspect`, không trả `is_violation`; chưa hỗ trợ clone cross-language đáng tin cậy |
| **Image/UI similarity** | README cấp service nhắc perceptual hash, nhưng cây implementation hiện tại được xác nhận rõ nhất cho source code | Không mô tả CLIP/FAISS hay Figma structural scan như năng lực đã có |
| **Safety scan** | Có thiết kế trong tài liệu kiến trúc | Chưa có route/worker production được xác nhận trong AI service |
| **Sandbox / functional verification** | Có tài liệu nghiên cứu và module architecture | Chưa có isolated runner production được xác nhận |
| **Market fraud / review authenticity** | Có roadmap/model candidates | Chưa có volume, model production hoặc API được xác nhận |

Nguồn số đo nội bộ:

- [`matching/evaluation/results/benchmark_results.md`](../../services/ai-service/app/matching/evaluation/results/benchmark_results.md)
- [`pricing/README.md`](../../services/ai-service/app/pricing/README.md) và [`metrics_v3.json`](../../services/ai-service/app/pricing/reports/metrics_v3.json)
- [`similarity/module3_code/README.md`](../../services/ai-service/app/similarity/module3_code/README.md) và [`eval_tier1.json`](../../services/ai-service/app/similarity/module3_code/reports/eval_tier1.json)

---

## 3. Ma trận phủ Digital Asset

Ký hiệu: **T1** = Tier 1, **T2** = Tier 2, **T3** = future research, **D** = deterministic/non-AI, `—` = chưa có giá trị đủ rõ để làm riêng.

| Asset | Matching | Duplicate/similarity | Safety | Compliance/build | Preview | Ghi chú phạm vi |
|---|---:|---:|---:|---:|---:|---|
| Frontend/backend/full-stack source | T1 | T1: hash + token/AST | T1: static/dependency/secret | T1: build/test | T2 | Phân khúc lõi |
| Component/plugin/library | T1 | T1; cần loại boilerplate/vendor | T1: package + supply chain | T1: manifest/API/test | T2 | Phân khúc lõi |
| Smart contract | T1 | T1: source/bytecode hash + AST | T1: Slither/rule; dynamic test sau | T1: compile/test | T2 | Không coi audit scanner là bảo đảm an toàn |
| Figma/UI kit/design system | T1 | T1 hash/preview; T2 embedding/layer tree | D: validate embedded files/link | T1: frame/component/token counts | T2 server-rendered | Cần API/export có quyền hợp lệ |
| Website/dashboard/admin template | T1 | T1 hash/render; T2 semantic | T1 nếu có code | T1 render/build | T2 | Framework phổ biến gây false positive |
| Mobile UI template/source | T1 | Kế thừa code + UI pipeline | Kế thừa safety | T2 build do toolchain nặng | T2 | Không cần module AI riêng |
| n8n/MCP/no-code workflow | T2 | T3 graph hash | D: source→sink taint/reachability | D: import/parse test | T3 | Chưa mở thành MVP module riêng |
| Dataset | T2 | T3 MinHash trên row/hash | D + NLP cho PII | D: schema/row/label checks | — | PII scanner không chứng minh quyền thu thập dữ liệu |
| 3D/game asset | T2 | T3 multi-view/geometry | D: format/archive | D: topology/texture checks | T3 | Render và storage tốn tài nguyên |
| LoRA/checkpoint/ComfyUI | T2 | T3 tensor/graph hash | D: pickle opcode; ưu tiên safe format | D: load/shape/rank test | T3 | Không load pickle không tin cậy trong process chính |
| Audio/voice | T2 | T3 fingerprint/speaker embedding | D: format/metadata | D: duration/channel/license | T3 | Consent giọng nói là vấn đề pháp lý, không chỉ ML |

---

## 4. Module 1 — AI Matching: Buyer/Client ↔ Asset/Freelancer

**Trạng thái:** Đã triển khai cho matching freelancer; asset retrieval là mở rộng đề xuất.

### Phần A — Giải thích dễ hiểu

**Module này làm gì?**  
Người mua mô tả nhu cầu bằng ngôn ngữ tự nhiên, ví dụ “cần dashboard React có biểu đồ và đăng nhập”. Module tìm các asset hoặc freelancer gần yêu cầu nhất rồi xếp hạng chúng.

**Vấn đề thực tế là gì?**  
Một marketplace có thể chứa hàng nghìn listing dùng từ ngữ khác nhau. Buyer viết “trang quản trị”, seller lại viết “admin dashboard”. Khớp từ khóa đơn giản có thể bỏ sót listing tốt; ngược lại, semantic model có thể tìm nội dung nghe giống nhưng thiếu công nghệ bắt buộc.

**Ai được hưởng lợi?**

- Buyer/client: giảm thời gian tìm kiếm.
- Seller/freelancer: listing phù hợp có cơ hội xuất hiện dù dùng cách diễn đạt khác.
- Marketplace: tăng conversion và giảm zero-result query.
- Moderator: không phải đối tượng chính; ranking không phải công cụ enforcement.

**Kết quả có ý nghĩa gì?**  
Một asset đứng thứ nhất nghĩa là nó đạt điểm ranking cao nhất trong candidate set tại thời điểm tìm kiếm. Điều đó không bảo đảm chất lượng, an toàn, bản quyền hoặc seller có thật sự đáp ứng mọi yêu cầu.

### Phần B — Technical Analysis

#### 1. Problem

Đây là bài toán **information retrieval** (truy hồi thông tin) và ranking. Prova có hai corpus khác nhau:

- `requirement → freelancer profile`;
- `requirement → asset listing`.

Hai corpus phải benchmark riêng. Không nên dùng metric freelancer để tuyên bố asset retrieval đã tốt.

#### 2. Input

- Title và description của yêu cầu.
- Required/preferred skills, technology, asset type, budget, license.
- Hồ sơ freelancer hoặc title/description/tags của asset.
- Tín hiệu tin cậy đã được policy cho phép như rating và completion rate.
- Không đưa thuộc tính nhạy cảm hoặc proxy phân biệt đối xử vào ranking.

#### 3. Processing Pipeline

```text
User requirement
    ↓
Validate + normalize language
    ↓
Hard filters: asset type / license / budget / required technology
    ↓
BM25 lexical retrieval
    ├── Vietnamese → approved translation → BM25
    └── Translation unavailable → multilingual embedding fallback
    ↓
Candidate re-ranking
    ↓
Top-k + matched reasons + retrieval_method
```

Hard constraint phải được lọc trước hoặc phạt rõ ràng; không để semantic similarity “bù” cho việc thiếu một yêu cầu bắt buộc.

#### 4. AI/ML component

- BM25 là thuật toán ranking thống kê, không phải neural AI nhưng là baseline phù hợp.
- Machine translation phục vụ query tiếng Việt.
- SBERT embedding tạo vector biểu diễn ngữ nghĩa; FAISS/HNSW tìm hàng xóm gần ở corpus lớn.
- Re-ranker có thể kết hợp retrieval score với skill overlap/rating, nhưng trọng số phải được đánh giá, không chọn theo cảm tính.

#### 5. Model / Algorithm

- **Bắt đầu:** BM25 cho query ngắn và nhiều keyword kỹ thuật.
- **Fallback/nhánh semantic:** model multilingual Sentence-BERT pretrained đang có trong repo.
- **Không fine-tune ở MVP** nếu chưa có click/purchase/relevance labels của Prova.
- Khi có dữ liệu: tạo human-judged qrels hoặc implicit feedback đã chống position bias; so sánh BM25, dense và hybrid bằng cùng split.
- Benchmark repo hiện cho thấy SBERT-ANN thắng BM25 trên query là full job posting, nhưng qrels dựa trên skill overlap và corpus cùng nguồn Upwork. Đây là tín hiệu để thử nghiệm, không phải bằng chứng universal.

#### 6. Output

```json
{
  "results": [
    {
      "candidate_id": "asset-123",
      "rank": 1,
      "score": 0.78,
      "matched_reasons": ["React", "TypeScript", "dashboard"],
      "missing_requirements": ["SSO"]
    }
  ],
  "retrieval_method": "bm25 | bm25_translated | sbert_fallback",
  "limitations": ["Safety and license are evaluated by separate modules"]
}
```

`score` dùng để xếp hạng trong cùng request; không nên diễn giải thành “78% phù hợp” nếu chưa hiệu chỉnh xác suất.

#### 7. Evidence

- Terms/skills nào khớp.
- Hard filters nào đã pass.
- Candidate được lấy từ lexical hay semantic index.
- Những requirement nào không tìm thấy.
- Phiên bản index/model và timestamp để tái lập.

Evidence của matching chỉ giải thích ranking, không chứng minh asset an toàn hoặc đúng mô tả.

#### 8. False Positive / False Negative

- **False positive:** listing lặp nhiều keyword “React/TypeScript/auth” nhưng chỉ là landing page sơ sài.
- **False positive:** semantic model coi “security dashboard” gần “security audit tool” dù mục đích khác.
- **False negative:** seller dùng từ đồng nghĩa hoặc tiếng Việt mà translation sai.
- **False negative:** profile giỏi nhưng mô tả ngắn, thiếu keyword.

Giảm lỗi bằng hard filters, matched/missing reasons và đánh giá riêng query ngắn, query dài, tiếng Việt, tiếng Anh.

#### 9. Feasibility

**Medium, đã có nền tảng hoạt động.** Phần khó không phải gọi model mà là xây ground truth đúng cho hai thị trường asset và freelancer, tránh qrels vòng tròn và đo conversion thực.

#### 10. Resource

| Thành phần | Ước lượng/đo hiện có |
|---|---|
| CPU | BM25 và query encoding chạy CPU được |
| RAM | Phụ thuộc corpus/index; cần đo theo số profile/asset thực |
| GPU | Không bắt buộc cho serving MVP; có thể thuê theo giờ nếu fine-tune |
| Storage | Text index + vector index; tăng gần tuyến tính theo corpus |
| Processing time | Benchmark repo: dense pipeline khoảng `39,5 ms P50` ở mô phỏng 1M vectors; P99 encode có thể vượt 50 ms |
| Infrastructure | Đã có FastAPI route; index build offline và load khi startup |

Các latency trên là số đo trong benchmark nội bộ, không phải SLA production cho mọi phần cứng/query.

---

## 5. Module 2 — Source-code Similarity / Duplicate Detection

**Trạng thái:** Đã triển khai và benchmark cho code; semantic/cross-language clone là future work.

### Phần A — Giải thích dễ hiểu

**Module này làm gì?**  
Khi seller upload source code, hệ thống tìm asset cũ có phần code giống đáng kể—even khi tên biến, format hoặc comment đã bị thay đổi.

**Vấn đề thực tế là gì?**  
Một người có thể tải project của seller khác, đổi tên file và biến rồi đăng bán lại. Exact hash không còn giống, nhưng cấu trúc và các đoạn code đặc trưng vẫn có thể trùng.

**Ai được hưởng lợi?**

- Seller gốc: có tín hiệu và vùng code cụ thể để bảo vệ công sức.
- Buyer: giảm nguy cơ mua bản reupload không có quyền.
- Marketplace/moderator: có candidate và evidence để review nhanh hơn.

**Kết quả có ý nghĩa gì?**  
`Similarity = 0.91` nghĩa là hai artifact giống nhau theo công thức đang dùng. Nó không tự chứng minh ai sao chép ai. Cần thêm owner, timestamp, license, nguồn công khai và human/dispute review.

### Phần B — Technical Analysis

#### 1. Problem

Phát hiện nhiều mức clone:

- exact copy;
- đổi format/comment/tên biến;
- copy một phần;
- fork hoặc dùng chung starter/template hợp pháp;
- reimplementation cùng logic nhưng khác cú pháp;
- cross-language clone.

Mục tiêu MVP là precision cao và evidence theo dòng cho exact/modified/partial clone cùng ngôn ngữ. Semantic và cross-language clone không nên block tự động.

#### 2. Input

- Source file hoặc ZIP project.
- Ngôn ngữ hoặc extension đã được hệ thống xác nhận.
- `asset_id`, seller/owner ID, content hash và license metadata.
- Corpus của asset đã được đăng ký hợp lệ.
- Danh sách path/vendor/generated files cần loại.

#### 3. Processing Pipeline

```text
Upload ZIP/source
    ↓
Archive guards + real file sniffing + path validation
    ↓
Exact content hash lookup
    ↓
Language detection + exclude vendor/generated/minified/binary files
    ↓
tree-sitter normalization
    ↓
Winnowing fingerprints
    ↓
Candidate retrieval: MinHash-LSH ∪ inverted fingerprint index
    ↓
Verification: AST + token + Winnowing
    ↓
Boilerplate/common-fingerprint suppression
    ↓
Project aggregation + matched spans
    ↓
Policy: pass / hold / exact duplicate handling
```

Exact hash phải chạy trước vì rẻ và chính xác về byte equality. Pipeline đắt hơn chỉ chạy khi hash không trùng.

#### 4. AI/ML component

Core hiện tại chủ yếu là parsing, fingerprinting, approximate retrieval và score fusion; không cần deep learning. “AI” nằm ở khả năng phát hiện near-duplicate qua biểu diễn cấu trúc/thống kê.

Code embedding chỉ nên thêm như tầng recall cho Type-4/semantic clone. Kết quả embedding phải là advisory vì khó giải thích và không cung cấp matched spans mạnh như fingerprint/AST.

#### 5. Model / Algorithm

- SHA-256/BLAKE2 cho exact identity.
- tree-sitter để parse/normalize đa ngôn ngữ.
- Winnowing để lấy fingerprint ổn định khi vị trí code thay đổi.
- MinHash-LSH và inverted index để lấy candidate nhanh.
- AST/token overlap để verify và chỉ ra vùng khớp.
- IDF/document-frequency để giảm trọng số fingerprint phổ biến.
- CodeBERT/GraphCodeBERT có thể benchmark sau cho semantic clone. GraphCodeBERT dùng data-flow trong pretraining và đã được đánh giá trên clone detection, nhưng không thay thế bằng chứng theo dòng và không được mặc định tổng quát tốt trên domain Prova.

Dataset hiện có trong module gồm IR-Plag, ConPlag, SOCO/related corpora và hard negatives do pipeline tạo. Cần thêm hard negative gần marketplace: hai dashboard Next.js dùng cùng shadcn/ui, hai Laravel app cùng scaffold, hai Solidity contract kế thừa OpenZeppelin.

#### 6. Output

```json
{
  "is_suspect": true,
  "score": 0.87,
  "level": "high",
  "matched_asset_id": "asset-1234",
  "matched_files": [
    {
      "uploaded": "src/auth.ts",
      "existing": "lib/auth.ts",
      "matched_spans": [[18, 74], [102, 141]],
      "distinctive_overlap": 96
    }
  ],
  "evidence": ["rare fingerprints", "AST subtree overlap"],
  "limitations": ["same-language only", "is_suspect is not is_violation"],
  "recommended_action": "manual_review"
}
```

#### 7. Evidence

- Exact hash match và identity của asset cũ.
- File-to-file mapping.
- Matched line spans/token spans.
- Raw overlap và overlap sau khi trừ common/boilerplate.
- Rare fingerprint count/document frequency.
- Owner, license và timestamp lấy từ tầng nghiệp vụ/on-chain, không phải do model tự suy ra.

Một exact hash là bằng chứng hai file giống byte, nhưng vẫn chưa chứng minh vi phạm: cùng seller có thể upload version mới; license có thể cho phép fork; cả hai có thể lấy từ một upstream public repository.

#### 8. False Positive / False Negative

- **False positive:** hai project Next.js cùng dùng generated files, Tailwind config hoặc shadcn component.
- **False positive:** hai smart contract đều kế thừa OpenZeppelin.
- **False negative:** code được viết lại bằng ngôn ngữ khác hoặc thay đổi control flow lớn.
- **False negative:** phần bị copy quá nhỏ, không qua candidate threshold.
- **False negative:** Stage 1 không có fingerprint chung nên Stage 2 không bao giờ thấy cặp đó.

Metric quan trọng nhất cho marketplace là **false-positive rate trên hard negatives** và precision ở ngưỡng dùng để mở review, không chỉ accuracy/F1 tổng.

#### 9. Feasibility

**Medium, lõi hiện có khả thi.** Repo đã có API, ZIP guard, project aggregation, queue consumer và benchmark. Việc cần tiếp tục là calibration trên asset Prova, mở rộng corpus, giảm false positive theo framework và tích hợp đầy đủ state/evidence/dispute.

#### 10. Resource

| Thành phần | Ước lượng/đo hiện có |
|---|---|
| CPU | CPU-only; parse/fingerprint/verify chạy trong worker |
| RAM | ZIP được guard; index candidate cần đo theo corpus thực |
| GPU | Không cần cho core; chỉ cần nếu thử embedding ở quy mô lớn |
| Storage | Source fingerprint index + evidence; tăng theo số file/fingerprint |
| Processing time | Repo đo khoảng `5,4 s` cho 5 MB và `9,4 s` cho 10 MB trong setup hiện tại |
| Infrastructure | FastAPI + RabbitMQ consumer; ở production dùng queue/Redis status thay job in-process |

---

## 6. Module 3 — UI/UX và Template Similarity

**Trạng thái:** Mới đề xuất; có thể làm MVP bằng hash/preview trước khi thêm embedding và layer-tree.

### Phần A — Giải thích dễ hiểu

**Module này làm gì?**  
Module tìm UI kit, Figma design hoặc website template có khả năng là bản đăng lại hay bản chỉnh sửa nhẹ của asset đã có.

**Vấn đề thực tế là gì?**  
Một seller xấu có thể đổi màu, font, logo hoặc thứ tự vài section của template rồi bán lại. Exact hash sẽ không phát hiện. Nhưng hai dashboard dùng cùng Bootstrap grid hoặc cùng bộ icon phổ biến cũng có thể nhìn giống nhau mà không phải sao chép.

**Ai được hưởng lợi?**

- Designer/seller: được cảnh báo khi thiết kế bị reupload.
- Buyer: tránh mua asset không có quyền phân phối.
- Marketplace/moderator: xem được frame/layer/vùng hình ảnh nào giống nhau.

**Kết quả có ý nghĩa gì?**  
Visual similarity cao nghĩa là preview hoặc cấu trúc thiết kế gần nhau. Nó không chứng minh file nguồn giống nhau hay quyền sở hữu. Cần đối chiếu layer/component, asset nhúng, timestamp và license.

### Phần B — Technical Analysis

#### 1. Problem

Phát hiện exact copy, recolor, resize/crop, thay text/logo, copy một phần screen, copy component set, và template có cùng cấu trúc nhưng khác nội dung. UI/UX có hai biểu diễn cần kết hợp:

- **Raster/rendered representation:** screenshot, thumbnail, exported frame.
- **Structural representation:** frame/layer/component tree, design token, vector path và asset nhúng.

Chỉ dùng ảnh dễ bị đánh lừa bởi thay theme; chỉ dùng layer tree dễ bỏ sót asset đã flatten thành ảnh.

#### 2. Input

- File preview PNG/JPEG/WebP và vector SVG.
- Figma export/API response nếu seller cấp quyền hợp lệ.
- Frame/layer/component tree, component instance, design token.
- Template source và screenshot render ở viewport chuẩn.
- Metadata: asset ID, seller, license, tool/version.

Không yêu cầu buyer hoặc moderator mở file không tin cậy bằng ứng dụng desktop trên máy cá nhân.

#### 3. Processing Pipeline

```text
Upload design/template
    ↓
Validate format + strip unsafe metadata/script
    ↓
Exact file/content hash
    ↓
Render/export canonical previews at fixed viewports
    ↓
pHash/dHash candidate lookup
    ↓
Image embedding candidate lookup
    ↓
Optional layer/component-tree normalization and comparison
    ↓
Suppress common icons/framework/layout primitives
    ↓
Frame/layer evidence + adjusted similarity
    ↓
Human review for high-risk cross-seller matches
```

#### 4. AI/ML component

- CLIP/OpenCLIP-style image embedding là phần AI thực sự để tìm ảnh gần nhau về nội dung/semantic.
- pHash/dHash, vector-path hash và tree comparison là deterministic/statistical.
- OCR có thể hỗ trợ loại text động trước khi so hình, nhưng text giống nhau không nên tự tăng plagiarism score quá mạnh.

#### 5. Model / Algorithm

- **MVP:** SHA-256 + pHash/dHash trên preview chuẩn hóa.
- **Mở rộng:** pretrained CLIP/OpenCLIP embedding + FAISS/HNSW index. Bắt đầu pretrained; chưa fine-tune nếu chưa có cặp UI positive/hard-negative của Prova.
- **Cấu trúc:** canonical layer tree + tree edit distance hoặc Weisfeiler-Lehman-style hashing cho graph component.
- **Common-content suppression:** document frequency/IDF cho component, icon và layout primitive phổ biến—cùng trực giác với boilerplate code.
- Dataset đánh giá nên do Prova xây: original; recolor; crop; text/logo replacement; partial screen copy; cùng framework nhưng independent; cùng public UI kit theo license.

#### 6. Output

```json
{
  "similarity": 0.89,
  "risk_level": "high",
  "candidate_asset_id": "asset-ui-42",
  "matched_frames": ["Dashboard/Home", "Dashboard/Analytics"],
  "signals": {
    "exact_hash": false,
    "phash_distance": 6,
    "embedding_cosine": 0.89,
    "layer_tree_similarity": 0.74
  },
  "excluded_common_elements": ["search icon", "12-column grid"],
  "recommended_action": "manual_review"
}
```

#### 7. Evidence

- Exact hash hoặc perceptual-hash distance.
- Side-by-side preview và heatmap/vùng khớp.
- Frame/component/layer path khớp.
- Vector/asset nhúng giống nhau.
- Danh sách phần tử phổ biến đã bị loại khỏi score.
- Timestamp và license từ tầng nghiệp vụ.

Embedding score một mình là tín hiệu, không phải proof. Evidence tốt phải giúp moderator chỉ ra *phần nào* giống và phần đó có đặc trưng hay chỉ là pattern phổ biến.

#### 8. False Positive / False Negative

- **False positive:** hai admin dashboard dùng cùng Material/Bootstrap grid, icon và màu mặc định.
- **False positive:** hai seller đều dùng một public UI kit được license cho phép.
- **False negative:** asset bị đổi theme, thay ảnh và reorder section mạnh.
- **False negative:** preview chỉ lộ một phần nhỏ trong khi file nguồn bị copy gần toàn bộ.
- **False negative:** design được flatten hoặc render ở viewport khác.

Hard-negative set phải chứa nhiều design dùng chung framework/style guide. Metric chính là Precision@K/Recall@K và false-positive rate trên nhóm common-template.

#### 9. Feasibility

**Medium cho preview similarity; Hard cho source-level Figma verification.** Hash/pHash dễ triển khai. Embedding retrieval khả thi trên CPU ở quy mô nhỏ. Layer-tree cần quyền truy cập/export ổn định và canonicalization theo từng tool.

#### 10. Resource

| Thành phần | Capacity estimate cần benchmark |
|---|---|
| CPU | 2–4 vCPU/worker cho render + hash + embedding CPU |
| RAM | Khoảng 2–8 GB tùy browser/render batch và model |
| GPU | Không bắt buộc MVP; hữu ích cho batch embedding lớn/fine-tune |
| Storage | Canonical preview, vector index, structural fingerprint |
| Processing time | Hash dưới giây; render/embedding từ dưới giây đến vài giây/frame tùy phần cứng |
| Infrastructure | Headless renderer phải chạy tách biệt; vector index có thể nằm trong AI service ở MVP |

---

## 7. Module 4 — Asset Security / Malware Detection

**Trạng thái:** Mới đề xuất; nên xây phần deterministic trước, ML sau.

### Phần A — Giải thích dễ hiểu

**Module này làm gì?**  
Module kiểm tra asset có chứa code nguy hiểm, khóa bí mật bị lộ, dependency có lỗ hổng hoặc hành vi đáng ngờ trước khi buyer tải/chạy.

**Vấn đề thực tế là gì?**  
Một template có thể chạy đúng nhưng âm thầm gửi token đăng nhập ra ngoài. Một project khác không có malware cố ý nhưng dùng dependency có lỗ hổng. Một file `.env` chứa API key thật lại là secret exposure, không phải virus. Nếu gộp tất cả thành “AI phát hiện virus”, buyer và moderator sẽ hiểu sai rủi ro.

**Ai được hưởng lợi?**

- Buyer: giảm nguy cơ chạy artifact độc hại hoặc dễ bị khai thác.
- Seller trung thực: được cảnh báo để xóa secret/sửa dependency trước khi publish.
- Marketplace/moderator: có finding theo loại, file, dòng và rule để xử lý nhất quán.

**Kết quả có ý nghĩa gì?**  
Một scanner finding là bằng chứng rule/pattern/advisory đã khớp. Nó không luôn chứng minh exploit thực tế hay ý định độc hại. Risk classifier chỉ giúp ưu tiên review.

### Phần B — Technical Analysis

#### 1. Problem

Phải tách năm bài toán:

| Bài toán | Câu hỏi | Evidence chính |
|---|---|---|
| **Malware/backdoor** | Code có chủ đích gây hại hoặc duy trì truy cập trái phép? | Signature/rule, control/data flow, runtime behavior |
| **Vulnerability** | Code hợp pháp có lỗi có thể bị khai thác? | CWE/rule, path, tool output, reproduction |
| **Secret exposure** | Artifact chứa credential/token/private key? | Redacted match, file/line, rule ID |
| **Malicious/known-vulnerable dependency** | Package có advisory hoặc dấu hiệu supply-chain bất thường? | Package/version, lockfile path, advisory/provenance |
| **Suspicious behavior** | Khi chạy, process làm gì bất thường? | DNS/network/process/filesystem trace |

Một package có CVE không đồng nghĩa malware; một call `eval()` không tự động là backdoor; network access không luôn độc hại.

#### 2. Input

- Artifact/ZIP sau archive validation.
- Source code, binary/script, manifest và lockfile.
- SBOM (Software Bill of Materials—danh sách thành phần phần mềm) nếu có.
- Smart contract source/bytecode/config.
- Asset type/runtime profile và network policy.
- Không gửi nội dung secret thật vào log, analytics hoặc model bên ngoài.

#### 3. Processing Pipeline

```text
Upload
  ↓
MIME/magic-byte + archive/path/size validation
  ↓
Exact malware hash / YARA-like signature where applicable
  ↓
Static code scan (Semgrep; Slither for Solidity)
  ↓
Secret scan with redacted output
  ↓
Manifest/lockfile → dependency + vulnerability + license scan
  ↓
Optional AST feature classifier for unresolved cases
  ↓
Selected cases only → isolated dynamic analysis
  ↓
Findings grouped by type/severity/evidence
  ↓
Policy: pass / hold / quarantine / reject malformed input
```

Static scan phải chạy trước sandbox để chặn input rõ ràng nguy hiểm và giảm số job runtime đắt đỏ.

#### 4. AI/ML component

- Core là rule/static analysis và advisory matching, không cần AI.
- Gradient boosting hoặc anomaly classifier trên AST/manifest/runtime features có thể xếp hạng ca chưa rõ sau khi có labeled data.
- LLM có thể tóm tắt finding cho moderator nhưng không được là scanner duy nhất hoặc tự đổi severity.
- Model output không được tự động slash seller.

#### 5. Model / Algorithm

- Semgrep rules cho first-party source; rule ID và source range phải được giữ.
- Slither cho Solidity; kết quả audit tool không phải chứng nhận contract an toàn.
- Gitleaks-style pattern + entropy cho secret, luôn redact value.
- OSV-Scanner/SBOM matching cho known vulnerable dependency.
- SPDX expression/policy cho license; đây là compliance, không phải malware.
- YARA/signature/hash cho binary/mẫu đã biết nếu asset scope cần.
- Classifier nhẹ: gradient boosting trên AST opcode/import/call/obfuscation/runtime features, chỉ sau khi có benign/malicious corpus gần domain marketplace.

Tài liệu chính thức xác nhận Semgrep dựa trên rule/pattern và data-flow analysis; OSV-Scanner nối dependency với advisory có phiên bản bị ảnh hưởng. Đây là evidence giải thích được, phù hợp làm nền trước ML.

#### 6. Output

```json
{
  "status": "findings",
  "risk_level": "high",
  "findings": [
    {
      "category": "secret",
      "severity": "critical",
      "rule_id": "generic-api-key",
      "location": "config/.env:4",
      "observed": "credential pattern detected",
      "redacted": true
    },
    {
      "category": "dependency_vulnerability",
      "package": "example-lib@1.2.3",
      "advisory": "OSV-...",
      "dependency_path": ["app", "example-lib@1.2.3"]
    }
  ],
  "prediction": {"malware_risk": 0.71, "calibrated": false},
  "recommended_action": "quarantine_and_review"
}
```

Không trả raw secret. `malware_risk` phải nằm tách khỏi deterministic findings và khai báo có/không calibration.

#### 7. Evidence

- File, line/span, rule ID và rule version.
- Package/version, dependency path và advisory.
- Redacted secret fingerprint, không lưu secret plaintext.
- AST/data-flow path hoặc opcode/signature.
- Sandbox trace: process tree, DNS/domain, outbound connection, file writes.
- Artifact content hash và scanner/container version để tái lập.

#### 8. False Positive / False Negative

- **False positive:** test fixture chứa fake API key; installer hợp pháp dùng `child_process`; analytics hợp pháp tạo network call.
- **False positive:** CVE không reachable trong configuration thực.
- **False negative:** malware dùng obfuscation, download payload sau hoặc kích hoạt theo thời gian/environment.
- **False negative:** dependency mới độc hại nhưng chưa có advisory/signature.
- **False negative:** secret dùng format riêng không có rule.

Allowlist phải hẹp, versioned, có lý do và reviewer; không tắt cả category scanner vì một false positive.

#### 9. Feasibility

**Medium cho static/dependency/secret scan; Hard cho malware intent và dynamic analysis.** Tier 1 nên triển khai phần deterministic và quarantine policy. Classifier chỉ thêm khi chứng minh tăng recall mà không làm false-positive vượt khả năng review.

#### 10. Resource

| Thành phần | Capacity estimate cần benchmark |
|---|---|
| CPU | 2–4 vCPU/job cho scan source/dependency; Solidity/toolchain có thể nặng hơn |
| RAM | 2–4 GB/job thông thường; giới hạn cứng theo asset type |
| GPU | Không cần cho Tier 1 |
| Storage | Artifact tạm, SBOM, SARIF/JSON report; retention theo policy |
| Processing time | Vài giây đến vài phút tùy repo/dependency graph; đặt timeout |
| Infrastructure | Queue worker; dynamic scan dùng isolated runner riêng, không chạy trên process AI/API |

---

## 8. Module 5 — Sandbox / Safe Preview

**Trạng thái:** Mới đề xuất; đây là security infrastructure, không phải AI.

### Phần A — Giải thích dễ hiểu

**Module này làm gì?**  
Sandbox là phòng thử cách ly. Prova chạy asset trong môi trường tạm, giới hạn quyền và tài nguyên, rồi cho buyer xem kết quả qua một URL ngắn hạn.

**Vấn đề thực tế là gì?**  
Buyer muốn biết template có chạy không trước khi trả tiền, nhưng chạy code lạ trực tiếp trên server Prova có thể làm lộ secret, phá hệ thống hoặc tấn công dịch vụ khác.

**Ai được hưởng lợi?**

- Buyer: thử giao diện/chức năng cơ bản trước khi mua.
- Seller: chứng minh asset render/build được mà chưa phát toàn bộ source.
- Marketplace: giảm tranh chấp “không chạy/không giống preview”.
- Admin/security team: có boundary và log để kiểm soát code không tin cậy.

**Kết quả có ý nghĩa gì?**  
“Preview chạy thành công” chỉ chứng minh artifact chạy trong runtime và test scenario đó. Nó không bảo đảm không có logic bomb, không có lỗ hổng hoặc chạy được trên mọi máy buyer.

### Phần B — Technical Analysis

#### 1. Problem

Sandbox giải quyết **an toàn thực thi**; preview protection giải quyết **hạn chế phân phối source trước khi mua**. Hai mục tiêu liên quan nhưng không giống nhau:

- Security sandbox ngăn code chạm host/internal network/secret và giới hạn DoS.
- Preview protection chỉ gửi UI/render/output cần thiết cho buyer.

Một frontend đã gửi JavaScript/assets vào browser vẫn có thể bị inspect hoặc chụp lại. Watermark, compiled bundle và remote rendering là deterrence, không phải DRM tuyệt đối.

#### 2. Input

- Artifact đã qua file validation và static scan.
- Runtime profile do taxonomy/policy chọn, không cho seller tùy ý privileged mode.
- Build/start command nằm trong allowlist/template hoặc được review.
- CPU/RAM/disk/time/network limits.
- Không mount Vault token, database production, cloud metadata credential hoặc source của buyer khác.

#### 3. Processing Pipeline

```text
Validated artifact
    ↓
Select immutable runtime image + dependency policy
    ↓
Create one-shot isolated job
    ↓
Read-only root filesystem + ephemeral writable volume
    ↓
Drop capabilities / non-root / seccomp + gVisor or microVM boundary
    ↓
Network deny-by-default; explicit proxy/allowlist if build requires download
    ↓
CPU/RAM/PID/disk/time quota
    ↓
Build/start + health check
    ↓
Short-lived preview URL through reverse proxy
    ↓
Collect redacted logs/behavior → terminate and destroy environment
```

Dependency download nên tách thành controlled build step với cache/proxy; runtime preview không cần internet mặc định.

#### 4. AI/ML component

**AI không cần thiết — isolation, policy, quota và process lifecycle là bài toán hệ thống tất định.** Anomaly model có thể đọc runtime telemetry trong tương lai nhưng không thay thế sandbox boundary.

#### 5. Model / Algorithm

- OCI container runtime với user namespace/cgroup/seccomp là baseline.
- gVisor thêm application-kernel boundary và tích hợp Docker/Kubernetes; trade-off là compatibility và overhead system call.
- Firecracker microVM phù hợp khi cần boundary kiểu VM mạnh hơn; vận hành phức tạp hơn.
- k3s Job, RuntimeClass, NetworkPolicy, resource quota, TTL và termination controller.
- Không tự viết sandbox engine. Dùng runtime được duy trì và patch thường xuyên.

#### 6. Output

```json
{
  "session_id": "preview-abc",
  "status": "ready | build_failed | policy_blocked | timed_out | terminated",
  "preview_url": "https://preview.example/session-token",
  "expires_at": "...",
  "build": {"exit_code": 0, "log_ref": "evidence://..."},
  "limits": {"cpu": "1", "memory_mb": 1024, "timeout_seconds": 120},
  "observations": ["no outbound network", "2 child processes"],
  "limitations": ["Preview does not prevent screenshots or client-side inspection"]
}
```

URL phải ngắn hạn, gắn session, chống đoán, rate-limited và không tiết lộ path nội bộ.

#### 7. Evidence

- Runtime image digest và policy version.
- Build/start exit code, redacted log và health check.
- Process tree, resource usage, kill reason.
- Network attempts, domain/IP đích và policy action.
- Filesystem write summary, không công khai toàn bộ file nhạy cảm.
- Artifact hash nối session với upload ban đầu.

Runtime behavior là observation. Một DNS request không tự chứng minh exfiltration; absence of observed behavior cũng không chứng minh code vô hại.

#### 8. False Positive / False Negative

- **False positive:** build fail vì registry tạm lỗi hoặc package đã bị gỡ, không phải asset giả.
- **False positive:** app cần API hợp pháp nhưng network deny làm preview hỏng.
- **False negative:** logic bomb chỉ chạy sau nhiều ngày, theo geo/IP hoặc sau khi buyer nhập secret thật.
- **False negative:** payload dùng kênh chưa log hoặc khai thác sandbox escape chưa biết.

Vì vậy `build_failed` là bằng chứng sản phẩm không build trong môi trường khai báo, không tự động là bằng chứng seller scam.

#### 9. Feasibility

**Hard.** Container demo dễ; vận hành multi-tenant untrusted-code sandbox an toàn mới khó. MVP nên giới hạn asset/runtime hỗ trợ, deny network, dùng worker pool riêng và chỉ mở preview sau static gate. Không colocate với database, Vault hoặc control-plane nhạy cảm.

#### 10. Resource

| Thành phần | Capacity estimate cần benchmark |
|---|---|
| CPU | Khoảng 0,5–2 vCPU/session; build có thể cần nhiều hơn |
| RAM | 512 MB–2 GB/session theo runtime |
| GPU | Không |
| Storage | Ephemeral disk 0,5–5 GB/session; xóa khi kết thúc |
| Processing time | Cold build khoảng 30–300 giây; preview TTL ngắn |
| Infrastructure | Dedicated tainted worker pool, runtime isolation, network egress proxy, image patching và monitoring |

---

## 9. Module 6 — Listing ↔ Asset Compliance Verification

**Trạng thái:** Mới đề xuất; nên ưu tiên structured claims và deterministic verification.

### Phần A — Giải thích dễ hiểu

**Module này làm gì?**  
Module kiểm tra từng điều seller nói trong listing có bằng chứng tương ứng trong asset hay không. Ví dụ seller ghi “React + TypeScript, 20 reusable components, có authentication và build thành công”.

**Vấn đề thực tế là gì?**  
Listing có thể phóng đại hoặc mô tả mơ hồ. Buyer không thể tải toàn bộ source trước khi mua để đếm component, chạy build hoặc kiểm tra authentication.

**Ai được hưởng lợi?**

- Buyer: biết claim nào đã kiểm chứng, claim nào chưa thể kiểm chứng.
- Seller: có verification badge dựa trên evidence cụ thể thay vì quảng cáo chung chung.
- Marketplace/moderator: giải quyết dispute dựa trên report có thể tái lập.

**Kết quả có ý nghĩa gì?**  
`PASS` cho claim “build thành công” nghĩa là lệnh build pass trong runtime/version đã ghi. `UNKNOWN` không phải fail; nó nghĩa là hệ thống chưa có phép kiểm tra đáng tin cậy. `FAIL` cho claim kỹ thuật không tự chứng minh seller cố tình lừa đảo.

### Phần B — Technical Analysis

#### 1. Problem

Biến mô tả tự nhiên thành các claim kiểm chứng được, ánh xạ claim sang evidence collector phù hợp và tránh suy diễn vượt quá bằng chứng. Claim gồm ba loại:

- **Structured/verifiable:** framework, language, file count, component count theo định nghĩa, build/test, dependency, license.
- **Partially verifiable:** “có authentication”, “responsive”, “accessible”, “production-ready”.
- **Subjective/non-verifiable:** “đẹp”, “hiện đại”, “tốt nhất”, “enterprise-grade”.

Loại cuối không nên nhận badge kỹ thuật.

#### 2. Input

- Listing title/description/tags và các trường claim có cấu trúc.
- Asset type, declared runtime/toolchain/version.
- Source/ZIP, manifest, dependency lockfile, test/build config.
- Seller-provided test scenario hoặc demo credentials giả lập, không dùng secret thật.
- Output từ similarity, safety, license và sandbox/build runner.

#### 3. Processing Pipeline

```text
Listing + structured declaration
    ↓
Normalize claims into testable predicates
    ↓
Classify: deterministic / partial / subjective
    ↓
Static evidence: manifests, AST, routes, components, dependencies
    ↓
Build/test/render in isolated runner
    ↓
Optional semantic matching for unstructured descriptions
    ↓
Per-claim result: pass / fail / unknown / error
    ↓
Evidence-linked compliance report
    ↓
Seller correction or moderator review
```

Ưu tiên form có cấu trúc khi seller đăng asset. Đây là giải pháp rẻ và chính xác hơn dùng LLM để đoán mọi claim từ prose.

#### 4. AI/ML component

- AI có thể trích claim từ description, gom synonym và nối câu mô tả với evidence candidate.
- Embedding/LLM không được trực tiếp quyết định `PASS` cho claim kỹ thuật.
- Static analysis, manifest inspection, test và build là nguồn quyết định chính.
- Với MVP, structured fields + rules có thể phủ phần lớn claim có giá trị mà không cần model mới.

#### 5. Model / Algorithm

- JSON schema/taxonomy cho claim theo asset type.
- Parser manifest và AST query cho technology/route/component/API evidence.
- Test command và Playwright/headless render cho behavior có kịch bản.
- Existing multilingual embedding có thể tìm câu listing liên quan tới evidence; bắt đầu pretrained, không fine-tune.
- LLM chỉ tùy chọn cho claim extraction/explanation, output phải map về predicate đã cho phép và được validate.
- Dataset đánh giá: listing–artifact pair có claim được human label `supported`, `contradicted`, `unknown`.

#### 6. Output

```json
{
  "claims": [
    {
      "claim": "React + TypeScript",
      "status": "pass",
      "evidence": ["package.json: react", "tsconfig.json present"]
    },
    {
      "claim": "20 reusable components",
      "status": "unknown",
      "reason": "No agreed reusable-component definition for this framework"
    },
    {
      "claim": "build succeeds",
      "status": "fail",
      "evidence": ["runner image digest ...", "exit code 1", "redacted log ref ..."]
    }
  ],
  "summary": {"pass": 1, "fail": 1, "unknown": 1},
  "recommended_action": "seller_correction"
}
```

Không rút gọn report thành một score “listing truthful 67%”; tỷ lệ như vậy che mất bản chất và độ quan trọng khác nhau của từng claim.

#### 7. Evidence

- File/manifest/dependency và line/path cụ thể.
- Build/test exit code, runtime image, command, log đã redact.
- Screenshot/DOM/accessibility report cho UI claim.
- API route/component/contract function phát hiện bởi parser.
- Claim extractor version và normalized predicate.
- Lý do `unknown`, gồm thiếu artifact, claim chủ quan hoặc verifier chưa hỗ trợ.

#### 8. False Positive / False Negative

- **False positive:** parser thấy route `/login` rồi kết luận có authentication hoàn chỉnh.
- **False positive:** đếm mọi file `.tsx` là reusable component.
- **False negative:** auth được cung cấp bởi external service/config không có trong artifact.
- **False negative:** build fail do registry/network/toolchain không tái lập, không phải asset hỏng.
- **Ambiguity:** “responsive” cần viewport/test case cụ thể; “20 components” cần định nghĩa component.

Mọi claim phải có định nghĩa kiểm tra trước khi chạy. Nếu không định nghĩa được, trả `unknown` thay vì phỏng đoán.

#### 9. Feasibility

**Medium.** Structured metadata và manifest/build verification khả thi cho MVP. Kiểm chứng feature semantic tổng quát là Hard và dễ tạo ảo giác chính xác; nên mở rộng theo taxonomy từng asset, không cố xây một verifier “hiểu mọi sản phẩm”.

#### 10. Resource

| Thành phần | Capacity estimate cần benchmark |
|---|---|
| CPU | Static checks nhẹ; build/render dùng khoảng 1–4 vCPU/job |
| RAM | 1–4 GB/job theo toolchain/browser |
| GPU | Không cần MVP |
| Storage | Artifact tạm + build cache có kiểm soát + evidence log |
| Processing time | Static vài giây; build/test/render 30 giây đến nhiều phút |
| Infrastructure | Tái dùng verify orchestrator và isolated runner, không tạo service riêng |

---

## 10. Module 7 — Pricing Guidance

**Trạng thái:** API đã triển khai; serving hiện tại là baseline thống kê, model ML chưa vượt gate.

### Phần A — Giải thích dễ hiểu

**Module này làm gì?**  
Module gợi ý một khoảng giá tham khảo cho seller dựa trên nhóm sản phẩm và dữ liệu đã có. Seller vẫn là người quyết định giá.

**Vấn đề thực tế là gì?**  
Seller mới không biết dashboard source nên có giá 500 nghìn hay 5 triệu đồng. Buyer cũng khó nhận ra giá rất bất thường. Nhưng nếu Prova chưa có đủ giao dịch thật, model có thể học giá gig freelance hoặc listing price không phản ánh giá mua bán asset.

**Ai được hưởng lợi?**

- Seller: có mốc tham khảo và khoảng giá, tránh đặt quá lệch.
- Buyer: thấy mức giá so với các asset tương đồng, không phải “giá được AI chứng nhận”.
- Marketplace: có tín hiệu outlier để review, nhưng không coi giá thấp/cao là fraud proof.

**Kết quả có ý nghĩa gì?**  
P25/P50/P75 mô tả phân bố giá tham chiếu; không phải giá trị nội tại hay bảo đảm bán được. Confidence cho biết độ phù hợp của dữ liệu/mode, không phải xác suất “giá đúng”.

### Phần B — Technical Analysis

#### 1. Problem

Ước lượng khoảng giá cho asset mới trong điều kiện cold start, domain shift và label dễ leakage. Cần phân biệt:

- listing price với transaction price đã chốt;
- service/gig freelance với digital asset bán nhiều lần;
- category/subcategory effect với feature thật sự có thêm thông tin;
- price guidance với fraud/anomaly detection.

#### 2. Input

- Asset type và subcategory.
- Description, technology, scope/completeness, license, bundle level.
- Evidence không nhạy cảm: file count/size, component/feature count theo định nghĩa.
- Historical successful transaction price của Prova khi có.
- Không dùng actual effort/duration nếu nó được biết sau giao dịch hoặc là proxy trực tiếp của label.

#### 3. Processing Pipeline

```text
Pricing request
    ↓
Validate + normalize declared fields
    ↓
Choose mode
    ├── rule_based: catalog/data trống
    ├── bootstrap: external proxy data
    └── marketplace: đủ Prova completed transactions
    ↓
Baseline by subcategory + empirical P25/P50/P75
    ↓
Optional model/comparable-assets candidate
    ↓
Pre-registered gate against baseline
    ↓
Mismatch guard: seller text vs artifact evidence
    ↓
Range + confidence + pricing_source + factors
```

Nếu model không thắng gate, service phải tự quay về baseline; không phục vụ model chỉ để UI có chữ “AI”.

#### 4. AI/ML component

- Hiện tại serving decision là `median_subcategory_baseline`, không phải ML.
- XGBoost regression và comparable-asset model là candidates cho marketplace mode.
- Text parser/prefill có thể hỗ trợ seller điền form, nhưng seller sửa được và hệ thống phải lưu `declared_by`.
- Residual/anomaly score chỉ có ý nghĩa khi pricing model hoặc baseline đã được kiểm định; nó là review signal, không phải proof wash trading.

#### 5. Model / Algorithm

- Baseline: median và empirical quantiles theo subcategory với fallback hierarchy.
- Candidate: XGBoost cho tabular/non-linear interactions; kNN/comparable assets cho explanation.
- Split theo seller/time để tránh cùng seller hoặc tương lai lọt sang train/test.
- Data gate hiện được repo đề xuất: chuyển sang marketplace retraining khi có ít nhất khoảng `300` completed transactions trên mỗi asset type; chỉ học từ giá chốt thành công.
- Serving gate: model phải vượt median-subcategory ít nhất 10% theo MedAE, không tệ hơn trong within-subcategory lift/Spearman, và interval coverage đạt vùng đã định trước. Gate phải chốt trước khi nhìn test result.
- Fine-tuning model ngôn ngữ không phải ưu tiên; pricing là tabular/data-quality problem trước.

#### 6. Output

```json
{
  "suggested_price": 1300000,
  "price_range": {"p25": 900000, "p50": 1300000, "p75": 1800000},
  "currency": "VND",
  "mode": "bootstrap",
  "pricing_source": "median_subcategory_baseline",
  "confidence": "medium",
  "top_factors": ["subcategory", "license_type"],
  "flags": ["proxy_data_not_marketplace_transactions"],
  "limitations": ["Seller decides final price"]
}
```

#### 7. Evidence

- Data source/mode và sample count của group.
- Quantiles/comparable assets không lộ thông tin riêng tư.
- Model/baseline version, split date và benchmark result.
- Top factors với cảnh báo rằng feature importance không chứng minh quan hệ nhân quả.
- Mismatch flags nối với evidence artifact, không chỉ seller text.

#### 8. False Positive / False Negative

- **False guidance:** proxy Fiverr/Upwork khác thị trường one-time digital asset.
- **False anomaly:** asset đắt vì exclusive license/bundle/support mà feature chưa ghi nhận.
- **Missed anomaly:** wash trade lặp lại ở mức giá trông bình thường.
- **Bias:** category hiếm bị kéo về median category lớn.
- **Leakage:** dùng listing price hoặc actual effort gần như chép label vào feature.

Đánh giá phải báo cáo theo subcategory, seller mới, asset type mới và time split; metric pooled có thể che lỗi ở nhóm nhỏ.

#### 9. Feasibility

**Easy cho baseline; Hard cho AI pricing đáng tin cậy.** Repo đã chứng minh kết quả negative có giá trị: XGBoost chưa vượt baseline theo gate. Quyết định đúng là phục vụ baseline trung thực và thu thập dữ liệu, không tăng độ phức tạp model.

#### 10. Resource

| Thành phần | Ước lượng/đo hiện có |
|---|---|
| CPU | Baseline/XGBoost serving CPU-only |
| RAM | Nhỏ; artifact/stats load một lần lúc startup |
| GPU | Không cần |
| Storage | Transaction features, corrections, model/report versioned |
| Processing time | Repo đo `suggest()` khoảng `0,1 ms P50`, `0,8 ms P99` trong setup hiện tại |
| Infrastructure | API stateless; retraining offline, model promotion qua gate |

---

## 11. Module 8 — Market Fraud: Sybil, Wash Trading, Collusion và Fake Review

**Trạng thái:** Future research; chưa đủ dữ liệu production để train/enforce đáng tin cậy.

### Phần A — Giải thích dễ hiểu

**Module này làm gì?**  
Module tìm các nhóm tài khoản có hành vi bất thường, ví dụ nhiều tài khoản mua qua lại để tạo doanh số giả, cùng thiết bị tạo review giả, hoặc seller tự giao dịch với mạng lưới liên quan.

**Vấn đề thực tế là gì?**  
Một giao dịch riêng lẻ có thể trông bình thường. Gian lận chỉ lộ ra khi nhìn quan hệ giữa user, seller, asset, thiết bị, thời gian và payment event.

**Ai được hưởng lợi?**

- Buyer/seller trung thực: ranking, rating và giá không bị thao túng.
- Marketplace: giảm incentive abuse và chargeback ring.
- Moderator: có cluster/timeline/evidence để điều tra thay vì một score vô nghĩa.

**Kết quả có ý nghĩa gì?**  
Anomaly score cao nghĩa là hành vi khác baseline hoặc gần pattern nghi vấn. Nó không chứng minh các tài khoản thuộc cùng một người. Shared IP có thể là gia đình, trường học, coworking hoặc NAT.

### Phần B — Technical Analysis

#### 1. Problem

Phát hiện event/account bất thường và cụm phối hợp trong graph động, đồng thời kiểm soát privacy, label scarcity, concept drift và feedback loop. Review authenticity là subproblem riêng: nội dung text chỉ là một tín hiệu; verified purchase, timing và graph relation thường quan trọng hơn.

#### 2. Input

- User, seller, asset, order, review và dispute IDs.
- Timestamp, amount, asset/category và event type.
- Device/IP/payment identifiers đã pseudonymize và giới hạn retention.
- KYC/PoP status nếu policy/pháp lý cho phép.
- Không đưa raw PII vào feature store/model log.

#### 3. Processing Pipeline

```text
Marketplace events
    ↓
Validate + deduplicate + pseudonymize
    ↓
Windowed rule features: velocity, reciprocity, self-dealing, reuse
    ↓
Rule alerts for explainable obvious cases
    ↓
Isolation Forest / robust anomaly baseline
    ↓
Build temporal heterogeneous graph
    ↓
Only after enough labeled volume: GraphSAGE/GAT experiment
    ↓
Cluster + timeline + reason codes
    ↓
Manual investigation / step-up verification
    ↓
Outcome labels feed evaluation, not immediate self-training
```

#### 4. AI/ML component

- Isolation Forest hoặc robust outlier detection có thể hỗ trợ khi label ít.
- GraphSAGE/GAT là candidate cho collusion pattern nhiều hop, chỉ phù hợp sau khi có graph đủ lớn và nhãn điều tra.
- PhoBERT/ViSoBERT có thể là tín hiệu text cho fake review, nhưng không nên tách khỏi purchase/timing/account evidence.
- Rule engine phải tồn tại trước ML để có baseline, reason code và guardrail.

#### 5. Model / Algorithm

- Rules: transaction velocity, reciprocal trades, device/payment reuse, review burst, repeated amount/timing.
- Isolation Forest trên feature cửa sổ thời gian; cần calibration theo segment.
- Community detection/connected components cho investigation, không tự gọi community là fraud ring.
- GraphSAGE/GAT với temporal/entity split; simulation chỉ dùng stress test/ablation.
- Review text: pretrained Vietnamese encoder fine-tune sau khi có đủ review Prova; dataset công khai chỉ là bootstrap vì domain shift.
- Không train production model chỉ trên synthetic attack rồi tuyên bố hiệu quả thực tế.

#### 6. Output

```json
{
  "entity_id": "user-42",
  "risk_level": "high",
  "anomaly_score": 0.86,
  "reason_codes": ["reciprocal_trading", "device_reuse", "review_burst"],
  "cluster_members": ["user-42", "user-77", "seller-9"],
  "evidence_refs": ["timeline://case-123", "graph://cluster-88"],
  "model_version": "iforest-candidate-v1",
  "recommended_action": "manual_review_or_step_up_verification"
}
```

Không hiển thị device/IP raw cho moderator không cần quyền; reason code không được tiết lộ chi tiết đủ để attacker né detection.

#### 7. Evidence

- Timeline giao dịch/review.
- Edge type và event tạo liên kết trong cluster.
- Rule threshold đã kích hoạt.
- Feature contribution/model version.
- Moderator outcome và appeal result.
- Data lineage/retention policy cho identifier nhạy cảm.

Graph edge là mối liên hệ quan sát được, không tự chứng minh identity hoặc collusion.

#### 8. False Positive / False Negative

- **False positive:** nhiều user ở trường/công ty dùng cùng NAT hoặc thiết bị lab.
- **False positive:** seller chạy promotion tạo purchase/review burst hợp lệ.
- **False negative:** ring hoạt động chậm, chia thiết bị/payment hoặc dùng account lâu năm.
- **False negative:** fraud pattern mới khác simulation/train period.
- **Bias:** seller mới hoặc thị trường nhỏ tự nhiên có pattern thưa/lệch hơn nhóm lớn.

Metric cần ưu tiên precision tại review capacity, recall theo attack family, false-positive theo segment và thời gian phát hiện; AUC tổng không đủ.

#### 9. Feasibility

**Research-heavy.** Có thể làm rule baseline và simulation cho luận văn. Production ML cần volume, nhãn điều tra, privacy review, appeal workflow và monitoring drift. Vì vậy module này thuộc Tier 3, không phải P0 dù báo cáo tổng hợp ban đầu xếp cao.

#### 10. Resource

| Thành phần | Capacity estimate cần benchmark |
|---|---|
| CPU | Rule/Isolation Forest chạy CPU; graph feature batch có thể nặng |
| RAM | Phụ thuộc graph window; bắt đầu bằng aggregate trong PostgreSQL thay graph DB riêng |
| GPU | Không cần baseline; tùy chọn cho offline GNN experiment |
| Storage | Event history, pseudonymous graph edges, model/decision audit |
| Processing time | Near-real-time rule; batch anomaly/graph theo giờ/ngày ở giai đoạn đầu |
| Infrastructure | Tái dùng PostgreSQL/RabbitMQ; chỉ thêm graph store khi profiler và volume chứng minh cần |

---

## 12. Bảng phân biệt AI và Non-AI

| Module/capability | AI cần thiết? | Phương pháp chính | AI đóng vai trò gì? | Evidence |
|---|---|---|---|---|
| Matching | **Có thể có; không bắt buộc ở mọi query** | Hard filter + BM25 + optional embedding/rerank | Semantic retrieval/translation/fallback | Matched/missing requirements, retrieval method |
| Exact duplicate | **Không** | Cryptographic hash | Không | Content hash + asset/timestamp |
| Source-code near-duplicate | **Hybrid/statistical** | Winnowing + MinHash-LSH + AST/token + IDF | Embedding tùy chọn cho semantic clone | File/span/fingerprint/AST overlap |
| UI/template duplicate | **Hybrid** | pHash/dHash + structural comparison | CLIP-style visual embedding | Matched frame/layer/region |
| MIME/archive validation | **Không** | Magic bytes, parser, size/path guard | Không | Validation result và rejected member |
| Secret detection | **Không nhất thiết** | Pattern + entropy + validation | Có thể ưu tiên finding | Redacted finding + rule/file/line |
| Dependency vulnerability | **Không** | Manifest/lockfile/SBOM + advisory matching | Không | Package/version/path/advisory |
| License compliance | **Không** | SPDX expression + policy | Không | Detected license + dependency path/conflict |
| Static security scan | **Hybrid** | Semgrep/Slither/rules/data flow | Classifier có thể rank ca chưa rõ | Rule, source range, data-flow path |
| Malware behavior | **Hybrid** | Static + sandbox trace | Risk classification/anomaly | Process/network/filesystem observation |
| Sandbox isolation | **Không** | Container/runtime/VM, quota, network policy | Không | Runtime digest, policy, resource/behavior log |
| Listing verification | **Hybrid** | Structured claim + parser + build/test/render | Claim extraction/semantic mapping | Per-claim evidence và `pass/fail/unknown` |
| Pricing | **Chưa cần ML ở cold start** | Median/quantile baseline | XGBoost/comps chỉ khi thắng gate | Data mode, sample count, benchmark, range |
| Market fraud | **Có thể, nhưng chưa đủ dữ liệu** | Rules + Isolation Forest; GNN sau | Tìm anomaly/collusion candidate | Timeline, edges, reason codes |
| Review authenticity | **Future hybrid** | Verified-purchase/timing/device + text | PhoBERT/ViSoBERT text signal | Review/order/account evidence |

Điểm quan trọng: “không cần AI” không có nghĩa năng lực kém quan trọng. File validation, sandbox, build/test và evidence store là những lớp ngăn tổn thất trực tiếp nhất.

---

## 13. Kiến trúc tổng thể đề xuất

### 13.1. Nguyên tắc kiến trúc

1. External request đi qua API Gateway.
2. `asset-service` giữ state machine và policy; AI service chỉ tạo finding/signal/evidence.
3. Cross-service processing bất đồng bộ qua RabbitMQ; không tạo direct service-to-service call trái với nguyên tắc repo.
4. Scanner nhẹ chạy trước runner đắt; artifact nguy hiểm không được đưa vào sandbox preview công khai.
5. On-chain chỉ giữ commitment/hash/CID cần kiểm chứng, không lưu source, PII, secret, similarity score hoặc log dài.
6. `blockchain-service` là adapter duy nhất gửi transaction, retry tối đa ba lần với exponential backoff và verify receipt trước khi cập nhật DB.
7. Model không tự quyết định `violation` hay `slash`; policy/human/dispute tạo quyết định cuối.

### 13.2. Data flow

```mermaid
flowchart TD
    U[Seller upload + listing] --> G[API Gateway]
    G --> A[asset-service<br/>validate request + state machine]
    A --> V[File validation<br/>MIME · archive · exact hash]
    V -->|invalid| R0[Reject malformed upload<br/>not a fraud verdict]
    V -->|valid| Q[(RabbitMQ<br/>asset.uploaded / verification jobs)]

    Q --> S1[Similarity workers<br/>code · UI/template]
    Q --> S2[Safety workers<br/>static · secret · dependency · license]
    Q --> S3[Isolated runner<br/>build · test · render · behavior]
    Q --> S4[Compliance aggregator<br/>per-claim report]

    S1 --> QR[(RabbitMQ results)]
    S2 --> QR
    S3 --> QR
    S4 --> QR

    QR --> A
    A --> P{Policy}
    P -->|low risk + required checks pass| AP[Approve]
    P -->|uncertain/probabilistic| H[Hold + moderator review]
    P -->|unsafe artifact| X[Quarantine]
    H -->|approved| AP
    H -->|rejected after evidence/dispute| RJ[Reject]

    A --> PG[(PostgreSQL<br/>asset/job state)]
    A --> MG[(MongoDB<br/>flexible reports)]
    A --> RD[(Redis<br/>status + TTL)]
    A --> IP[(IPFS<br/>encrypted artifact/evidence)]

    AP --> BQ[(RabbitMQ<br/>registration request)]
    BQ --> BC[blockchain-service<br/>sign · retry · receipt verify]
    BC --> C[Avalanche<br/>commitment/hash + CID]
    BC --> A
    A --> N[notification-service<br/>WebSocket update]
```

Module 3 source-code detection hiện đã dùng event `asset.uploaded` và `detection.completed` theo ADR. Tên event cho scanner mới trong sơ đồ là khái niệm; chỉ chuẩn hóa thành contract versioned khi bắt đầu implementation.

### 13.3. State machine tối thiểu

```text
UPLOADED
  → VALIDATING
  → VERIFYING
      ├─→ HOLD_REVIEW
      ├─→ QUARANTINED
      └─→ VERIFIED
  → REGISTERING
  → REGISTERED

Mọi bước có thể → FAILED_RETRYABLE hoặc REJECTED,
nhưng reason phải phân biệt lỗi hệ thống, finding kỹ thuật và quyết định policy.
```

### 13.4. Phân vai dữ liệu

| Store | Dữ liệu | Không lưu |
|---|---|---|
| PostgreSQL | Asset/job state, seller/owner relation, decision, transaction/outbox | Source blob và scanner log dài |
| MongoDB | Report linh hoạt, per-module finding/evidence metadata | Raw secret, private key |
| Redis | Progress, lock, status cache, preview/session TTL | Bằng chứng duy nhất cần lưu dài hạn |
| IPFS/object storage | Artifact mã hóa, report/evidence bundle lớn | Plaintext private source công khai |
| Fingerprint/vector index | Hash/fingerprint/embedding cần retrieval | PII không cần cho similarity |
| Avalanche | Owner/commitment/content or evidence digest/CID cần thiết | PII, source, score, matched spans, model prediction |

### 13.5. Security sandbox và preview protection

| Mục tiêu | Cách làm | Giới hạn phải công bố |
|---|---|---|
| Bảo vệ host/tenant | Isolated runtime, non-root, read-only root, dropped capabilities, network deny, quota, timeout | Không có sandbox nào bảo đảm không có zero-day/escape |
| Không lộ secret hạ tầng | Không mount secret; chặn metadata/internal network; egress proxy | App cần API thật phải dùng mock hoặc allowlist có kiểm soát |
| Hạn chế lấy source trước mua | Server-side render/compiled bundle, watermark, short-lived session | Buyer vẫn có thể chụp màn hình hoặc inspect asset đã gửi tới browser |
| Tái lập dispute | Runtime image digest, command, logs, artifact hash | External registry outage có thể khiến build không tái lập |

---

## 14. Interface khái niệm và policy

Tài liệu này không thay đổi API hiện có. Khi các module mới được triển khai, chúng nên quy về một envelope khái niệm để `asset-service` tổng hợp; wire schema cuối cùng phải được version hóa riêng.

```json
{
  "module": "similarity | safety | functional | compliance | fraud",
  "module_version": "...",
  "artifact_hash": "...",
  "execution_status": "completed | partial | timed_out | error",
  "result": "pass | findings | unknown",
  "risk_level": "low | medium | high | critical | not_applicable",
  "score": null,
  "score_semantics": null,
  "evidence": [
    {
      "type": "hash | source_span | rule | advisory | build_log | runtime_trace",
      "locator": "...",
      "observed": "...",
      "evidence_hash": "..."
    }
  ],
  "limitations": [],
  "recommended_action": "approve | seller_fix | hold_review | quarantine"
}
```

Quy tắc:

- `execution_status=error` không được biến thành `pass`.
- `unknown` không được biến thành `fail` chỉ để có verdict nhị phân.
- `score_semantics` bắt buộc nếu có score; nêu rõ cosine, anomaly score, calibrated probability hay composite score.
- Evidence locator không được tiết lộ source của seller khác cho user không có quyền.
- Secret phải redact trước queue/log/database.

### 14.1. Policy action theo evidence

| Tình huống | Hành động mặc định | Lý do |
|---|---|---|
| MIME/archive/path/size invalid | Reject upload | Input không an toàn/hợp lệ; chưa phải fraud finding |
| Exact hash, cùng owner | Version/self-duplicate flow | Không buộc tội owner tự sao chép |
| Exact hash, khác seller | Hold + ownership/license review | Byte identity mạnh nhưng quyền phân phối vẫn cần xác minh |
| High near-similarity | Hold/manual review | Tín hiệu xác suất; phải xem spans/common code/license |
| Secret detected | Quarantine report, redact, yêu cầu seller revoke/remove | Tránh phát tán credential; không lưu raw value |
| Known vulnerable dependency | Warn/hold theo severity/reachability policy | Vulnerability không đồng nghĩa malware |
| Build/test fail | Claim fail + seller fix | Có thể do artifact hoặc môi trường; không tự gắn nhãn scam |
| Suspicious runtime exfiltration signal | Quarantine + security review | Cần giữ trace và điều tra intent/allowlist |
| AI/anomaly score cao, không có evidence cứng | Manual review/step-up verification | Không auto-reject, không auto-slash |
| Violation đã qua dispute/human decision | Áp policy/slash theo contract | Decision tách khỏi model prediction |

---

## 15. Kế hoạch đánh giá và test scenarios

### 15.1. Matching

- Tách benchmark asset và freelancer; query VI/EN, ngắn/dài, zero-result.
- Human relevance labels hoặc qrels độc lập với feature của re-ranker.
- NDCG@10, MRR, Precision@K, Recall@K, latency P50/P95/P99.
- Kiểm tra hard constraint không bị semantic score ghi đè.
- A/B online chỉ khi có traffic và guardrail về zero-result/diversity.

### 15.2. Code similarity

- Positive: exact, rename, reformat, comment removal, partial copy, obfuscation.
- Hard negative: cùng Next.js/Laravel/OpenZeppelin/shadcn starter nhưng độc lập.
- Separate split theo project/source để tránh cùng project leak qua train/test.
- Precision/Recall/F1, candidate recall Stage 1, precision tại review threshold, FPR hard-negative.
- Ablation: exclude vendor/generated, IDF/common fingerprint, AST/token/Winnowing.
- Kiểm tra `is_violation` không bao giờ xuất hiện trong engine response.

### 15.3. UI/template similarity

- Positive: recolor, crop, resize, text/logo replacement, partial frame copy, flatten.
- Hard negative: cùng design system/framework/public icon set.
- Precision@K, Recall@K, FPR common-template; đánh giá riêng raster và structural path.
- Reviewer phải nhìn được side-by-side evidence, không chỉ score.

### 15.4. Security scan

- Benign/malicious fixtures tách theo family/repository; không split cùng malware family ngẫu nhiên giữa train/test.
- Test riêng secret, vulnerability, malicious dependency, malware và behavior.
- Scanner rule regression: file/line/rule ID ổn định; secret luôn redact.
- Precision/Recall/F1 theo category, scan time, timeout/error rate, unresolved finding rate.
- Dynamic cases: blocked egress, fork bomb/resource exhaustion, filesystem write, delayed behavior trong giới hạn test.

### 15.5. Sandbox và functional verification

- Container không root; không có privileged/capability không cần thiết.
- Không đọc được host path, service account, cloud metadata, DB/Vault/internal service.
- Network deny-by-default hoạt động; allowlist không cho DNS rebinding/redirect bypass.
- CPU/RAM/PID/disk/time limit buộc kill đúng và dọn sạch job/volume.
- Preview URL hết hạn, không đoán được và không truy cập session khác.
- Build failure phân biệt dependency outage, timeout, policy block và artifact error.
- Red-team/patching định kỳ; không tuyên bố “sandbox tuyệt đối an toàn”.

### 15.6. Listing compliance

- Mỗi claim có định nghĩa predicate và expected evidence.
- Test `pass`, `fail`, `unknown`, tool error và missing artifact.
- Claim subjective luôn `unknown/not_verifiable`, không ép nhị phân.
- Đo precision/recall theo claim type, unknown rate, build reproducibility và human agreement.
- Test chống prompt injection trong listing nếu dùng LLM extractor; output vẫn phải qua schema allowlist.

### 15.7. Pricing

- Seller-aware và time-aware split; không dùng listing price/actual effort gây leakage.
- Baseline median subcategory luôn xuất hiện trong benchmark.
- MedAE, MAE, Spearman, interval coverage và within-subcategory lift.
- Cold start, unseen seller, sparse subcategory, exclusive license/outlier.
- Model không đạt pre-registered gate thì serving vẫn là baseline.

### 15.8. Market fraud

- Rules trên known scenarios trước; synthetic attack chỉ là stress test.
- Temporal/entity split, không để cùng ring leak qua train/test.
- Precision tại review capacity, recall theo attack family, false-positive theo segment, detection delay.
- Shared NAT/device và promotion burst là hard negatives bắt buộc.
- Enforcement test luôn cần human/policy step; model score không trực tiếp ban/slash.

---

## 16. Tổng hợp tài nguyên

| Module | CPU | RAM | GPU | Storage | Thời gian | Độ phức tạp hạ tầng |
|---|---|---|---|---|---|---|
| Matching | CPU serving | Theo text/vector index | Không bắt buộc | BM25 + vector index | Repo dense ~39,5 ms P50 trong benchmark | Medium |
| Code similarity | 2–4 vCPU worker | Theo index/ZIP guard | Không | Fingerprint + evidence | Repo 5 MB ~5,4 s; 10 MB ~9,4 s | Medium |
| UI/template similarity | 2–4 vCPU worker | 2–8 GB khi render/model | Optional batch | Preview + vector/tree index | Dưới giây đến vài giây/frame, cần đo | Medium |
| Static safety scan | 2–4 vCPU/job | 2–4 GB/job | Không | SBOM/report/cache | Vài giây–phút | Medium |
| Sandbox/preview | 0,5–2 vCPU/session | 0,5–2 GB/session | Không | 0,5–5 GB ephemeral | Cold build 30–300 s, cần đo | **High** |
| Listing compliance | Chia sẻ static/runner | 1–4 GB/job | Không | Evidence/build cache | Vài giây–phút | Medium |
| Pricing | CPU rất thấp | Nhỏ | Không | Stats/model/report | Repo `suggest()` ~0,1 ms P50 | Low |
| Market fraud | CPU baseline/batch | Theo graph window | Optional offline GNN | Event/edge history | Rule near-real-time; batch giờ/ngày | High/data-heavy |

Các con số không lấy từ benchmark repo được xem là **capacity estimate**, không phải cam kết SLA. Trước production phải load test trên hardware và asset distribution thật.

---

## 17. Screening các module khác trong báo cáo

| Candidate | Quyết định | AI thực sự cần ở đâu? | Vì sao chưa là MVP |
|---|---|---|---|
| Audio fingerprint | Tier 3 | Speaker/audio embedding chỉ cho biến thể semantic; fingerprint có thể non-AI | Ngoài asset scope đầu tiên, cần corpus/reference rights |
| 3D similarity | Tier 3 | Multi-view CLIP hoặc point-cloud embedding | Render/storage/ground truth tốn kém |
| Dataset quality/PII | Tier 3 hybrid | NER có thể hỗ trợ PII; schema/statistics/rule là lõi | Privacy/legal scope lớn; quality phụ thuộc domain |
| LoRA/model similarity | Tier 3 hybrid | Tensor embedding/cosine có thể dùng; hash/opcode scan deterministic | Safe loading và provenance khó; không load pickle trực tiếp |
| AI-generated content detection | Tier 3 research | Classifier | Generalization yếu qua generator/compression; không chứng minh ownership |
| Review authenticity | Tier 3 hybrid | Text classifier chỉ là một signal | Chưa đủ review/labels Prova; verified purchase và graph quan trọng hơn |
| Deepfake identity | Tích hợp ngoài, không tự train | Liveness/vendor risk engine | High-stakes identity; cần privacy/legal/vendor assessment |
| Prompt injection | Tier 3/deterministic trước | Classifier có thể hỗ trợ | Chỉ cần khi bán prompt/RAG/workflow; allowlist/sandbox vẫn là boundary |
| Trust score | Rule trước | ML chỉ khi có outcome labels | Score dễ tạo feedback loop và bias, chưa cần cho lõi verification |

---

## 18. Bảng kết luận

| Module | User Problem | AI/ML | Non-AI | Evidence | Feasibility | Priority |
|---|---|---|---|---|---|---|
| Matching | Khó tìm asset/freelancer phù hợp | Translation, embedding, rerank khi thắng benchmark | Hard filter, BM25 | Matched/missing requirements, method | Medium; đã có | **Tier 1** |
| Code Similarity | Reupload/clone source | Optional code embedding | Hash, Winnowing, MinHash, AST/token, IDF | File/span/fingerprint/timestamp | Medium; đã có lõi | **Tier 1** |
| UI/Template Similarity | Recolor/crop/reupload design/template | CLIP-style embedding | Hash, pHash, layer/tree comparison | Frame/layer/region/common-content | Medium | **Tier 1 hash; Tier 2 semantic** |
| Asset Security | Malware, vuln, secret, dependency risk | Classifier/ranking sau data | Validation, Semgrep, Slither, secret/OSV/SPDX scan | Rule/path/advisory/runtime trace | Medium–Hard | **Tier 1 deterministic** |
| Sandbox/Safe Preview | Buyer không thử được asset an toàn | Không bắt buộc | Isolation, network/resource policy, runner | Build/runtime/process/network log | Hard | **Tier 2** |
| Listing Compliance | Listing không khớp artifact | Claim extraction/semantic mapping | Structured claims, parser, build/test/render | Per-claim evidence | Medium | **Tier 1** |
| Pricing | Seller không có mốc giá | XGBoost/comps sau data gate | Median/quantile baseline | Source/mode/sample/benchmark | Easy baseline; hard ML | **Tier 2 ML** |
| Market Fraud | Sybil/wash/collusion/fake review | Isolation Forest, GNN, text model | Rules, graph/timeline review | Reason code, edges, events | Research-heavy | **Tier 3** |

### Tier 1 — Nên triển khai/hoàn thiện

1. Hoàn thiện integration và evaluation của matching, code similarity.
2. Thêm UI/template exact/perceptual-hash path trước semantic model.
3. Xây validation + secret/dependency/license/static scan với evidence có thể tái lập.
4. Xây claim schema và functional verification cho source code/template.
5. Giữ human review làm van an toàn cho mọi probabilistic verdict.

### Tier 2 — Có thể triển khai

1. Isolated build/render preview sau khi có worker pool tách biệt và security hardening.
2. Visual embedding/layer-tree cho UI khi đã có hard-negative evaluation set.
3. ML pricing chỉ sau ≥300 giao dịch hoàn tất/asset type và model thắng gate định trước.

### Tier 3 — Future research

1. Market graph anomaly, review authenticity.
2. Audio/3D/tensor/model-AI similarity.
3. AI-generated-content/deepfake detection.

### Non-AI — Không nên gắn nhãn AI

- MIME/magic-byte/archive validation.
- Exact content hash và signature.
- Secret/dependency/license scanning nền tảng.
- Build, unit/integration test, render và import validation.
- Sandbox isolation, network/filesystem/resource policy.
- Evidence hashing, moderation, dispute, blockchain receipt verification.

---

## 19. Giới hạn và giả định

- Tài liệu ưu tiên asset scope **source code, component/plugin, UI/UX và template**. Workflow, dataset, 3D, model AI, voice/audio là kiến trúc mở rộng, không phải cam kết MVP.
- Benchmark nội bộ phản ánh dataset/setup cụ thể. Matching qrels dựa trên skill overlap; pricing dùng proxy market; similarity chưa đại diện đầy đủ mọi language/framework.
- Các resource estimate ngoài số đo repo phải benchmark lại trên k3s/VPS thật.
- Static analysis không chứng minh absence of vulnerability; sandbox run không chứng minh absence of dormant behavior.
- Similarity/provenance không tự giải quyết copyright. Quyền sở hữu/phân phối cần license, timestamp, nguồn upstream và dispute process.
- Model/version/tool/rule thay đổi theo thời gian; evidence bundle phải lưu version/digest để tái lập.
- Những số liệu thị trường trong báo cáo tổng hợp không được dùng để khẳng định hiệu năng kỹ thuật của module.
- Tài liệu không thay đổi public API, event contract, database schema hoặc smart contract hiện có.

---

## 20. Nguồn tham khảo

### Nguồn nội bộ

- [`FDASmart_Bao_cao_tong_hop.md`](./FDASmart_Bao_cao_tong_hop.md)
- [`Prova_Anh_xa_Mat_hang_Bai_toan_AI.md`](./Prova_Anh_xa_Mat_hang_Bai_toan_AI.md)
- [`Kien_truc_He_thong_Feature_Module.md`](./Kien_truc_He_thong_Feature_Module.md)
- [`scope-decision.md`](./scope-decision.md)
- [`ADR-001 — Code Ownership Detection Pipeline`](../decisions/001-code-ownership-detection-pipeline.md)
- [`ADR-002 — Module 3 Execution Roadmap`](../decisions/002-module3-execution-roadmap.md)
- [`AI Matching benchmark`](../../services/ai-service/app/matching/evaluation/results/benchmark_results.md)
- [`Pricing v3 status`](../../services/ai-service/app/pricing/README.md)
- [`Source-code similarity status`](../../services/ai-service/app/similarity/module3_code/README.md)

### Nguồn kỹ thuật sơ cấp/chính thức

- [GraphCodeBERT: Pre-training Code Representations with Data Flow](https://arxiv.org/abs/2009.08366)
- [Semgrep Code — rule và data-flow static analysis](https://docs.semgrep.dev/semgrep-code/overview)
- [OSV-Scanner — dependency vulnerability scanning](https://google.github.io/osv-scanner/)
- [Gitleaks — secret detection](https://github.com/gitleaks/gitleaks)
- [SPDX specifications và license list](https://spdx.dev/specifications/)
- [Slither — Solidity static analyzer](https://github.com/crytic/slither)
- [gVisor architecture và isolation model](https://gvisor.dev/docs/)
- [Firecracker microVM](https://github.com/firecracker-microvm/firecracker)

Các nguồn công cụ bên ngoài được kiểm tra lại ngày **20/09/2026**. Quyết định triển khai phải kiểm tra version, license và security advisory tại thời điểm thực hiện.
