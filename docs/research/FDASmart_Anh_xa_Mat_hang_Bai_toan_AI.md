# FDASmart — ÁNH XẠ MẶT HÀNG → BÀI TOÁN AI
### Phân tích: mỗi loại tài sản số cần bài toán riêng nào, ngoài Matching / Pricing / Detection (code–ảnh–nhạc) đã có

---

## 0. KẾT LUẬN TRƯỚC (đọc mục này là đủ nắm ý chính)

**Phát hiện quan trọng nhất khi đọc lại báo cáo:**

> 3 module hiện có của FDASmart (Matching, Pricing, Detection cho code/ảnh/nhạc) **đều chỉ trả lời một câu hỏi duy nhất: "Cái này có phải bản sao không?"**
>
> Trong khi đó, **7/10 nhóm scam** đã liệt kê ở báo cáo tổng hợp lại thuộc về **ba câu hỏi khác hoàn toàn chưa có ai trả lời**:
> - **"Cái này có an toàn không?"** (malware, backdoor, credential stealer, pickle RCE)
> - **"Cái này có chạy được / có đúng như mô tả không?"** (repo rỗng, template không render, dataset thiếu 90% dòng)
> - **"Người bán này có thật không?"** (sybil, wash trading, fake review)

→ **Khoảng trống lớn nhất KHÔNG nằm ở "thêm modality mới" (3D, video, font...) mà nằm ở "thêm loại câu hỏi mới".** Đây nên là đóng góp trung tâm của luận văn.

**Trả lời trực tiếp câu hỏi "mỗi mặt hàng có cần một bài toán riêng không?":**

**KHÔNG.** Ánh xạ là **nhiều–nhiều**, không phải 1:1. Nếu làm 1 module cho mỗi mặt hàng thì 16 mặt hàng = 16 module → bất khả thi cho capstone. Quy tắc quyết định:

> **Một mặt hàng chỉ cần bài toán RIÊNG khi nó đưa vào (a) một MODALITY mà fingerprint hiện có không biểu diễn được, HOẶC (b) một VECTOR GIAN LẬN mới.**
> Nếu không thỏa cả hai → nó **kế thừa** primitive đã có.

Ví dụ minh họa quy tắc:
- **Mobile app source (Flutter/RN)** → cùng modality (code), cùng vector gian lận → **kế thừa 100%**, không cần bài toán mới.
- **Icon/UI Kit** → cùng modality (ảnh) → **kế thừa** module ảnh.
- **n8n workflow** → modality MỚI (đồ thị JSON) + vector MỚI (rút credential) → **cần bài toán riêng**.
- **LoRA/checkpoint** → modality MỚI (tensor trọng số) + vector MỚI (pickle RCE) → **cần bài toán riêng**.

---

## 1. LỌC MẶT HÀNG THEO CUNG–CẦU (từ báo cáo tổng hợp)

Chỉ giữ những mặt hàng **cung đủ VÀ cầu đủ** — loại bỏ nhóm cung dư/cạnh tranh bão hòa.

| Tier | Mặt hàng | Cung | Cầu | Vì sao xếp tier này |
|:---:|---|:---:|:---:|---|
| **A** — Làm ngay | Source code / component / plugin | Cao | Cao | Cung nội địa ~560k nhân lực CNTT; cầu từ SME + dev |
| **A** | Template web / UI Kit | Cao | Cao | Envato tăng phí 50% → làn sóng tác giả di cư |
| **A** | Mobile app source (Flutter/RN) | Cao | Cao | Kế thừa 100% hạ tầng code, chi phí biên ~0 |
| **A** | AI automation (n8n / MCP) | TB–Cao | **Rất cao** | Cầu bùng nổ, cung còn ít → mất cân đối có lợi cho sàn mới |
| **A** | No-code template (Framer/Webflow/FlutterFlow) | Cao | Cao | Cung dồi dào từ designer, cầu từ non-tech founder |
| **B** — Growth | Smart contract / Web3 boilerplate | **Thấp** | TB–Cao | Cung thấp (cần chuyên môn) → biên lợi nhuận cao, nhưng khó tuyển seller |
| **B** | Dataset (đặc biệt NLP tiếng Việt) | **Thấp** | Cao | Cung hiếm nhất trong toàn bộ danh mục → ngách khác biệt |
| **B** | 3D model / Game asset | TB | Cao | Cầu cao, cung vừa; cần module 3D mới |
| **B** | LoRA / model AI / ComfyUI | TB–Cao | Cao | Civitai ~28k LoRA chứng minh cung cầu đều có |
| **B** | Prompt AI | TB | Cao | Cạnh tranh thấp nhưng dễ bị copy → giá trị đơn vị thấp |
| **C** — Chưa làm | Chrome extension / automation script | TB | TB | Cung cầu đủ nhưng rủi ro malware rất cao, để sau khi có scanner tốt |
| **C** | Voice / TTS pack | TB | TB–Cao | Vướng pháp lý quyền nhân thân giọng nói |
| **C** | Video / motion graphics | TB | Cao | Chi phí lưu trữ + băng thông cao, ROI thấp giai đoạn đầu |
| **✕** — Loại | Stock photo, E-book phổ thông, Nhạc | **Rất cao (dư)** | Cao | **Cung dư thừa + cạnh tranh bão hòa** → không tạo được khác biệt |
| **✕** | Font, học liệu/đề thi, streamer asset | TB | TB | Ngách nhỏ, không đủ tạo network effect |

**Nhận xét về cấu trúc cung–cầu:** Có một quy luật rõ khi đọc lại bảng — **nơi cung THẤP mà cầu CAO là nơi sàn mới dễ thắng nhất** (dataset tiếng Việt, smart contract boilerplate, AI automation), vì seller được ưu ái và không phải cạnh tranh giá. Ngược lại, nơi cung DƯ (stock photo, e-book) thì sàn mới không có gì để chào seller cả. Tier A được chọn vì cân bằng giữa "cung đủ để có hàng ngay" và "cầu đủ để có tiền ngay"; Tier B là nơi có biên lợi nhuận dài hạn.

---

## 2. VẤN ĐỀ BOILERPLATE — bài toán bạn nêu ra, và tại sao nó xứng đáng là đóng góp luận văn

### 2.1. Phát biểu bài toán

Bạn nêu đúng vấn đề cốt lõi của mọi hệ thống phát hiện đạo văn code:

> Hai project Laravel độc lập đều có `AuthServiceProvider`, middleware RBAC, `Handler.php` bắt 404/500, `BaseController`, migration `users` table... → **similarity thô có thể lên 60–80% dù không ai đạo văn ai.**

Nếu không xử lý, hệ quả là **false positive cao → seller bị oan → mất niềm tin → hỏng cả sàn.** False positive ở đây nguy hiểm hơn false negative, vì nó trừng phạt người dùng trung thực.

Phân loại theo taxonomy clone của **Roy & Cordy**: boilerplate là **Type-1/Type-2 clone hợp pháp** — trùng lặp về mặt văn bản nhưng **không mang tính chiếm đoạt**. Bài toán không phải "phát hiện trùng lặp" mà là **"phân biệt trùng lặp chiếm đoạt với trùng lặp hợp pháp"**.

### 2.2. Sáu kỹ thuật xử lý (kết hợp, không chọn một)

| # | Kỹ thuật | Cách làm | Chi phí |
|:---:|---|---|:---:|
| 1 | **Loại trừ cấu trúc** | Bỏ `vendor/`, `node_modules/`, `migrations/`, file generated, lockfile, `dist/`, `build/` trước khi fingerprint | Rất thấp |
| 2 | **Base-file exclusion** (kiểu MOSS) | Duy trì corpus boilerplate đã biết: scaffold của `create-react-app`, `laravel/laravel`, `nextjs starter`... Fingerprint nào khớp corpus này → **loại bỏ trước khi so sánh** | Thấp |
| 3 | **Corpus-frequency (IDF) weighting** ⭐ | Xây index `fingerprint → document frequency` trên toàn sàn. Fingerprint xuất hiện ở >X% asset → trọng số ≈ 0 | Thấp |
| 4 | **Winnowing** (Schleimer, Wilkerson, Aiken 2003) | Thuật toán nền của MOSS — chọn fingerprint độc lập vị trí, có đảm bảo lý thuyết về khoảng bỏ sót | TB |
| 5 | **Chấm điểm trên phần dư** | Similarity tính **chỉ trên phần code đặc trưng** sau khi trừ khối lượng chung. Báo cáo **cả 2 số**: raw similarity và adjusted similarity | Thấp |
| 6 | **Ngưỡng theo khối lượng tuyệt đối** | Không chỉ dùng %. Nếu 2 project trùng 90% nhưng phần trùng **toàn là boilerplate** → distinctive overlap ≈ 0 dòng → **KHÔNG phải đạo văn** | Thấp |

### 2.3. ⭐ Điểm tái sử dụng đẹp nhất trong toàn hệ thống

Kỹ thuật #3 (IDF weighting) **chính là logic BM25 mà Module 1 đang chạy** — chỉ khác đơn vị:

| | Module 1 (Matching) | Boilerplate-aware Detection |
|---|---|---|
| Đơn vị | Từ (term) | Code fingerprint / AST subtree |
| Tài liệu | Job posting | Asset trên sàn |
| Ý tưởng | Từ phổ biến ("the", "project") → trọng số thấp | Fingerprint phổ biến (RBAC, 404 handler) → trọng số thấp |
| Công thức | IDF trong BM25 | IDF trên fingerprint index |

→ **Bạn không cần học công thức mới.** Đây là cùng một trực giác thống kê áp lên đơn vị khác. Trong luận văn, điều này viết thành một đoạn rất mạnh: *"Chúng tôi cho thấy trọng số IDF — vốn là nền tảng của retrieval — có thể chuyển giao trực tiếp sang bài toán phát hiện đạo văn để triệt tiêu nhiễu boilerplate."*

### 2.4. Cách đánh giá (khớp với `hard-negative construction` bạn đã làm ở Module 3)

Đây chính là chỗ **hard-negative** của bạn phát huy tác dụng:

| Loại cặp | Ví dụ | Nhãn kỳ vọng |
|---|---|---|
| **Hard negative** ⭐ | 2 project Laravel độc lập, cùng scaffold, cùng RBAC | **KHÔNG đạo văn** |
| **Hard negative** | 2 dashboard Next.js dùng chung shadcn/ui | **KHÔNG đạo văn** |
| Positive | Project A đổi tên biến, đổi thư mục từ project B | **CÓ đạo văn** |
| Positive (khó) | Project A dịch từ Express sang Fastify của B | **CÓ đạo văn** (Type-4) |
| Easy negative | 2 project khác domain hoàn toàn | KHÔNG |

**Metric chính nên báo cáo:** **False Positive Rate trên tập hard-negative** — không phải accuracy tổng. Đây là chỉ số duy nhất phản ánh đúng rủi ro kinh doanh.

**Ablation study cho luận văn:** bật/tắt từng kỹ thuật #1–#6, đo FPR giảm bao nhiêu. Bảng ablation này là một chương hoàn chỉnh.

### 2.5. Tổng quát hóa — đây không chỉ là bài toán của code

Nguyên tắc "trừ đi cái phổ biến" **áp dụng cho MỌI mặt hàng**:

| Mặt hàng | "Boilerplate" tương ứng cần loại trừ |
|---|---|
| Template web | Bootstrap grid, reset.css, cấu trúc header/footer chuẩn |
| UI Kit / Icon | Hình khối cơ bản, icon phổ thông (hamburger, search, close) |
| Nhạc | Vòng hòa âm phổ biến (I–V–vi–IV), preset drum loop |
| 3D model | Primitive (cube, sphere), rig chuẩn, UV layout mặc định |
| n8n workflow | Node trigger/webhook chuẩn, pattern try-catch |
| Dataset | Dòng trùng từ nguồn public chung |

→ **Đề xuất kiến trúc:** tách **"Corpus-Frequency Weighting"** thành một **service dùng chung**, không nhét vào riêng module code. Mọi module detection đều gọi nó.

---

## 3. BẢNG ÁNH XẠ CHÍNH: MẶT HÀNG → BÀI TOÁN

Ký hiệu: ✅ = đã có | 🆕 = cần xây | ♻️ = kế thừa module có sẵn | — = không cần

| Mặt hàng | Là bản sao? | An toàn? | Chạy được / đúng mô tả? | License sạch? | Bài toán RIÊNG cần thêm |
|---|:---:|:---:|:---:|:---:|---|
| **Source code / plugin** | ✅ (+🆕 boilerplate-aware) | 🆕 | 🆕 | 🆕 | Boilerplate-aware similarity; Malware/secret scan; **Build verification** |
| **Mobile app source** | ♻️ code | ♻️ | 🆕 | ♻️ | *Không có bài toán mới* — chỉ thêm build target (APK/IPA) |
| **Template web / UI Kit** | ♻️ ảnh + 🆕 cấu trúc | ♻️ (nếu có JS) | 🆕 | 🆕 | **Layout/structural similarity**; Embedded asset license |
| **No-code template** | 🆕 | 🆕 | 🆕 | 🆕 | Graph/JSON similarity; Import verification |
| **AI automation (n8n/MCP)** | 🆕 | 🆕 **(ưu tiên)** | 🆕 | — | **Graph similarity**; **Taint analysis rút credential** |
| **Smart contract boilerplate** | 🆕 (bytecode) | 🆕 **(ưu tiên)** | 🆕 | — | **Vulnerability/honeypot detection**; Bytecode clone; Audit attestation |
| **LoRA / checkpoint / ComfyUI** | 🆕 | 🆕 **(ưu tiên)** | 🆕 | 🆕 | **Pickle/deserialization scan**; **Weight-tensor similarity** |
| **Dataset** | 🆕 | — | 🆕 **(ưu tiên)** | 🆕 | **PII scan**; **Label quality/poisoning**; **Public-dataset reupload** |
| **3D model / Game asset** | 🆕 | — | 🆕 | 🆕 | **3D shape similarity**; **Geometry/topology verification** |
| **Prompt AI** | ♻️ text | 🆕 | — | — | Prompt injection detection |
| **Chrome extension** | ♻️ code | 🆕 **(ưu tiên)** | 🆕 | ♻️ | Permission/manifest risk scoring |
| **Voice / TTS pack** | ♻️ nhạc | — | 🆕 | 🆕 | **Speaker verification (consent)** |
| **Video / motion graphics** | 🆕 | — | 🆕 | 🆕 | Video fingerprint; Embedded audio license |
| **E-book / khóa học** | 🆕 | — | 🆕 | 🆕 | Text plagiarism (MinHash/SimHash) |
| **Font** | ♻️ ảnh | 🆕 | 🆕 | 🆕 | Glyph outline hashing |
| **TOÀN SÀN (asset-agnostic)** | — | — | — | — | **Graph anomaly (sybil/wash)**; **Review authenticity**; **Claim-vs-artifact** |

---

## 4. CHI TIẾT CÁC BÀI TOÁN MỚI

### 4.1. Nhóm "CÓ AN TOÀN KHÔNG?" — vector gian lận chưa hề được xử lý

#### ⓐ Malware / Secret scan cho source code
- **Bài toán:** Binary classification + static analysis
- **Kỹ thuật:** Tái dùng **tree-sitter AST đã có** (không phải viết lại) → trích feature: gọi `eval()`, obfuscation (chuỗi base64 dài, tên biến 1 ký tự bất thường), network call tới host lạ, `child_process`, ghi file ngoài scope. Kết hợp **Semgrep** rules + **secret detection** (regex + entropy Shannon cho API key/private key) + classifier gradient boosting trên feature AST.
- **Tại sao ưu tiên:** Sonatype ghi nhận **454.648 package độc hại mới (2025), >99% trên npm**. Source code là mặt hàng lõi của bạn.
- **Chi phí:** CPU, chạy tốt trên k3s.

#### ⓑ Taint analysis cho workflow (n8n / MCP / ComfyUI)
- **Bài toán:** **Dataflow analysis trên đồ thị có hướng** — không phải ML
- **Kỹ thuật:** Coi workflow JSON là DAG. Đánh dấu **source** (node đọc credential, env var, file người dùng) và **sink** (HTTP request ra ngoài, webhook, write file). Chạy reachability: **có đường đi nào từ source → sink không?** Nếu có → cảnh báo rút credential.
- **Vì sao đây là bài toán hay cho luận văn:** Đây là vector tấn công **rất mới** (MCP server độc hại tăng cùng làn sóng MCP từ 100k → 8tr download trong 5 tháng), gần như chưa có sàn nào xử lý. Thuật toán lại **cổ điển và rẻ** (graph reachability) → khả thi tuyệt đối cho capstone.
- **Chi phí:** Rất thấp.

#### ⓒ Pickle / deserialization scan cho model AI
- **Bài toán:** Static scan opcode
- **Kỹ thuật:** File `.ckpt`/`.pt` là Python pickle → **cho phép thực thi mã tùy ý khi load**. Scan opcode tìm `GLOBAL`/`REDUCE` gọi `os`, `subprocess`, `builtins.eval`. Chính sách: **ưu tiên/bắt buộc `.safetensors`**, cảnh báo mạnh với `.ckpt`.
- **Chi phí:** Rất thấp, deterministic, không cần ML.

#### ⓓ Vulnerability / honeypot detection cho smart contract
- **Bài toán:** Static analysis + classification
- **Kỹ thuật:** **Slither** + **Mythril** cho lỗ hổng (reentrancy, access control, integer issue). Riêng **honeypot** (contract cho mua nhưng chặn bán) có prior art học thuật rõ ràng — **HoneyBadger (Torres et al.)** — nên trích dẫn.
- **Ghi chú:** Loss do smart contract bug ~263 triệu USD chỉ trong H1/2025 → cầu cho lớp kiểm định này là thật.

---

### 4.2. Nhóm "CÓ CHẠY ĐƯỢC / ĐÚNG MÔ TẢ KHÔNG?" — ROI cao nhất, ML thấp nhất

> **Đây là nhóm bị bỏ sót hoàn toàn trong 2 báo cáo trước, và theo mình đây là nhóm đáng làm sớm nhất.** Lý do: nó chặn kiểu scam phổ biến nhất và đơn giản nhất — **bán cái hộp rỗng** — mà gần như **không cần ML gì cả**.

| Mặt hàng | Kiểm chứng | Cách làm |
|---|---|---|
| Source code | **Build verification** | Docker sandbox + timeout → `npm install && npm run build` / `composer install` → bắt exit code. Có build được không? |
| Mobile app | Build APK | Sandbox build Flutter/RN |
| Template web | **Render verification** | Headless browser (Playwright) mở template → screenshot → có lỗi console không? Có render trắng không? |
| Smart contract | Compile + test | `forge build` / `hardhat test` → pass bao nhiêu %? |
| Dataset | **Claim verification** | Mô tả nói "100k dòng, 5 nhãn" → đọc file đếm thật. Khớp không? |
| 3D model | **Geometry check** | `trimesh`: poly count đúng như mô tả? Non-manifold? Có texture kèm không? UV unwrap chưa? |
| LoRA / model | Load test | Load thử bằng `safetensors` → có đúng kiến trúc/rank như mô tả? |
| n8n workflow | Import test | Import vào n8n instance sandbox → có parse được không? |

**Đặc điểm chung của cả nhóm:** deterministic, không cần dữ liệu huấn luyện, không cần GPU, tỷ lệ false positive gần 0, và **kết quả có thể ký để đưa lên on-chain làm bằng chứng slash một cách thuyết phục** (khác với verdict ML vốn mang tính xác suất và dễ bị tranh cãi).

> **Gợi ý nghiên cứu:** trong luận văn, hãy tách bạch rõ **"verdict tất định"** (build fail = bằng chứng cứng) và **"verdict xác suất"** (ML nói 0.87 khả năng đạo văn = bằng chứng mềm). Chỉ verdict tất định mới nên tự động trigger slash; verdict xác suất phải đi qua cửa sổ tranh chấp/hội đồng. **Đây là một đóng góp thiết kế có giá trị và rất dễ bảo vệ trước hội đồng.**

---

### 4.3. Nhóm MODALITY MỚI — near-duplicate cho định dạng chưa hỗ trợ

| # | Bài toán | Kỹ thuật | Tái dùng gì? | Chi phí |
|:---:|---|---|---|:---:|
| 1 | **Graph similarity** (n8n, ComfyUI, no-code) | **Weisfeiler-Lehman graph hashing** hoặc graph edit distance trên DAG. Chuẩn hóa: bỏ tên node do user đặt, giữ topology + node type | — | Thấp |
| 2 | **Layout/structural similarity** (template, Figma/PSD) | ⭐ **Tree edit distance trên layer-tree** — *cùng họ thuật toán với AST của Module 3*. Kết hợp render screenshot → đẩy qua module ảnh đã có | ✅ Module ảnh + ✅ logic AST | TB |
| 3 | **3D shape similarity** | Multi-view render (12–24 góc) → đẩy **thẳng qua module ảnh đã có**. Đường rẻ nhất, không cần PointNet | ✅ Module ảnh | TB |
| 4 | **Weight-tensor similarity** (LoRA) | Hash/cosine similarity trực tiếp trên tensor trọng số sau chuẩn hóa. LoRA rank thấp → vector nhỏ → rất rẻ | — | Rất thấp |
| 5 | **Video fingerprint** | Trích keyframe → **đẩy qua module ảnh đã có** → so khớp chuỗi (sequence alignment) | ✅ Module ảnh | TB |
| 6 | **Text plagiarism** (e-book, khóa học) | MinHash/SimHash shingling + SBERT cho paraphrase | ✅ SBERT (fallback Module 1) | Thấp |
| 7 | **Tabular reupload** (dataset) | MinHash/LSH trên hash từng dòng → so với fingerprint của dataset public (Kaggle/HF) | — | Thấp |
| 8 | **Glyph outline hashing** (font) | Render bộ glyph chuẩn → module ảnh; hoặc hash trực tiếp outline vector | ✅ Module ảnh | Thấp |
| 9 | **Speaker verification** (voice pack) | Speaker embedding (ECAPA-TDNN / Resemblyzer) → so với tập tham chiếu người nổi tiếng → phát hiện clone không consent | ✅ hạ tầng audio | TB |

> ⭐ **Nhận xét quan trọng về đòn bẩy:** Module **ảnh** hiện có của bạn là tài sản có đòn bẩy cao nhất trong hệ thống — nó phục vụ được **3D (multi-view), video (keyframe), template (screenshot), font (glyph render), UI kit** chỉ bằng một lớp tiền xử lý mỏng. Nên đầu tư làm module ảnh thật vững thay vì xây thêm module mới cho từng loại.

---

### 4.4. Nhóm ASSET-AGNOSTIC — một module phục vụ mọi mặt hàng

| Bài toán | Kỹ thuật | Ghi chú |
|---|---|---|
| **Graph anomaly** (sybil, wash trading, collusion ring) | GraphSAGE/GAT + Isolation Forest trên đồ thị user–giao dịch–device–IP | Không phụ thuộc loại tài sản. Thiếu dữ liệu → bootstrap bằng **simulation attack** |
| **Review authenticity** | PhoBERT/ViSoBERT (VN) — dataset **ViSpamReviews** có sẵn | Dùng chung cho mọi mặt hàng |
| **Claim-vs-artifact consistency** | So khớp mô tả sản phẩm ↔ nội dung thực tế của artifact | Một module, dùng cho mọi loại — bổ trợ cho nhóm 4.2 |
| **Corpus-frequency weighting** ⭐ | Service tính IDF trên fingerprint, dùng chung mọi module detection | Xem mục 2.5 |
| **Anomaly trên residual của Pricing** | Thêm lớp phát hiện bất thường trên sai số mô hình XGBoost **đã có** | **Chi phí ~0** — quick win rõ nhất |

---

## 5. KIẾN TRÚC PHÂN TẦNG ĐỀ XUẤT

Thay vì "1 module / 1 mặt hàng", tổ chức theo **tầng năng lực**:

```
┌─ TẦNG 3 — Thị trường (asset-agnostic) ──────────────────┐
│  Graph anomaly · Review authenticity · Seller risk score │
└──────────────────────────────────────────────────────────┘
┌─ TẦNG 2 — Phân loại ML ─────────────────────────────────┐
│  Malware classifier · AI-gen detection · Review NLP      │
└──────────────────────────────────────────────────────────┘
┌─ TẦNG 1 — Fingerprint / Near-duplicate ─────────────────┐
│  Chỉ 5 primitive phủ 16 mặt hàng:                        │
│  ① Text/AST  ② Raster(ảnh) ③ Audio  ④ Graph  ⑤ Tensor   │
│  + Corpus-frequency weighting (dùng chung) ⭐            │
└──────────────────────────────────────────────────────────┘
┌─ TẦNG 0 — Kiểm chứng tất định (KHÔNG cần ML) ───────────┐
│  Build/render verify · Format validate · Claim check     │
│  Pickle scan · Taint analysis · Geometry check           │
│  → RẺ NHẤT, CHẶN NHIỀU SCAM NHẤT, LÀM TRƯỚC TIÊN         │
└──────────────────────────────────────────────────────────┘
```

**Ba hệ quả quan trọng của cách tổ chức này:**

1. **16 mặt hàng chỉ cần 5 fingerprint primitive** — bạn đã có 3/5 (text/AST, ảnh, audio). Chỉ cần thêm **graph** và **tensor**.
2. **Tầng 0 chặn nhiều scam nhất nhưng gần như không cần ML** — nghịch lý đáng viết vào phần thảo luận của luận văn.
3. Mỗi mặt hàng mới về sau chỉ là **một file cấu hình khai báo "dùng primitive nào"**, không phải một module mới → chi phí mở rộng gần bằng 0. Đây chính là luận điểm **scalability** để bảo vệ trước hội đồng.

---

## 6. THỨ TỰ XÂY ĐỀ XUẤT

| Đợt | Hạng mục | Vì sao ở đây | Mặt hàng mở khóa |
|:---:|---|---|---|
| **1** | Boilerplate-aware weighting cho Module 3 | Sửa lỗi FPR của module **đang có** — không sửa thì mọi thứ sau đều nhiễu | Code, mobile app |
| **1** | Anomaly layer trên Pricing | Chi phí ~0, tái dùng model có sẵn | Toàn sàn |
| **1** | **Tầng 0: build/render verification** | Rẻ nhất, chặn scam "hộp rỗng", verdict tất định → slash được | Code, template, mobile |
| **2** | Malware/secret scan (code) | Bảo vệ mặt hàng lõi | Code, plugin, extension |
| **2** | Graph primitive + taint analysis | Mở khóa **AI automation** — nhóm cầu cao/cung thấp | n8n, MCP, ComfyUI, no-code |
| **3** | Multi-view render → module ảnh | Chi phí thấp nhờ tái dùng | 3D, game asset, video, font |
| **3** | Tensor similarity + pickle scan | Mở khóa LoRA/model | LoRA, checkpoint |
| **3** | Dataset: PII + label quality + reupload | Mở khóa ngách **cung thấp nhất** | Dataset, NLP tiếng Việt |
| **4** | Graph anomaly + Review authenticity | Cần đủ volume giao dịch mới train được | Toàn sàn |
| **4** | Smart contract vuln/honeypot | Chuyên môn cao, cung seller thấp | Web3 boilerplate |

---

## 7. GIẢ ĐỊNH & LƯU Ý

- **Giả định:** Mình hiểu module Detection hiện tại của bạn đã phủ code, ảnh, nhạc theo đúng mô tả bạn đưa. Nếu module ảnh mới chỉ ở mức pHash mà chưa có CLIP embedding, thì phần "tái dùng cho 3D/video/font" ở mục 4.3 sẽ yếu hơn đáng kể — nên kiểm tra lại năng lực thực tế của module ảnh trước khi dựa vào nó làm đòn bẩy.
- **Giả định:** Ước tính chi phí (Thấp/TB/Cao) dựa trên hạ tầng k3s ~$15–20/tháng và giả định lưu lượng nhỏ giai đoạn capstone. Riêng multi-view render 3D và fine-tune PhoBERT có thể cần thuê GPU theo giờ, tách khỏi budget vận hành.
- **Chưa kiểm chứng:** Con số "454.648 malware package (2025)" và "263 triệu USD loss smart contract H1/2025" lấy từ báo cáo trước; nên xác minh lại nguồn gốc trước khi đưa vào luận văn.
- **Rủi ro phạm vi:** Danh sách bài toán ở đây **vượt xa** quy mô một capstone. Nên chọn **1 trục sâu** để bảo vệ (gợi ý: *boilerplate-aware similarity + tầng kiểm chứng tất định*), và trình bày phần còn lại như **kiến trúc mở rộng/future work** — sẽ thuyết phục hơn nhiều so với làm hời hợt 11 module.
- **Về thuật toán được nhắc:** Winnowing/MOSS, HoneyBadger, taxonomy clone Roy & Cordy, Weisfeiler-Lehman hashing đều là prior art có thật và nên trích dẫn, nhưng mình chưa tra cứu lại chi tiết từng bài báo trong phiên này — hãy kiểm tra năm xuất bản và tên tác giả chính xác trước khi trích.
