# FDASmart — SPEC LÕI 5 MẶT HÀNG
### Tài liệu kép: (1) Spec giao agent code · (2) Tài liệu bảo vệ luận văn
*Phạm vi: Source code · Template web/UI kit · Mobile app (Flutter/RN) · Workflow n8n/MCP · 3D model/Game asset*

---

## 0. NGUYÊN TẮC THIẾT KẾ (đọc trước khi code)

> **Luận điểm trung tâm cần giữ xuyên suốt:** 5 mặt hàng này KHÔNG phải 5 module riêng biệt. Chúng là 5 **cấu hình khai báo** chạy trên cùng 4 tầng năng lực. Việc chứng minh 5 mặt hàng hoạt động chính là **bằng chứng thực nghiệm cho tính mở rộng (scalability)** của kiến trúc — đây là điều cần nói rõ trước hội đồng, không phải 5 lần lặp lại công việc.

```
┌─ TẦNG 3 — Verdict & Evidence (dùng chung 100%) ──────────────┐
│  Verify Orchestrator (M10) → Evidence Store (M18, hash+IPFS) │
└────────────────────────────────────────────────────────────┘
┌─ TẦNG 2 — Phân loại ML (chỉ nơi cần) ────────────────────────┐
│  Malware classifier (code, mobile) · reserved cho sau        │
└────────────────────────────────────────────────────────────┘
┌─ TẦNG 1 — Fingerprint / Near-duplicate (3 primitive) ────────┐
│  ① Text/AST (tree-sitter)  ② Raster/ảnh (pHash+CLIP)         │
│  ③ Graph (Weisfeiler-Lehman hash)                            │
│  + Corpus-Frequency Weighting Service (IDF dùng chung) ⭐    │
└────────────────────────────────────────────────────────────┘
┌─ TẦNG 0 — Kiểm chứng tất định (KHÔNG cần ML, verdict cứng) ──┐
│  Build runner · Render runner · Import/parse runner          │
│  → verdict tất định mới được trigger auto-slash               │
└────────────────────────────────────────────────────────────┘
```

**Quy tắc bất biến khi thêm mặt hàng mới (kể cả ngoài phạm vi 5 cái này):**
Một mặt hàng chỉ cần code MỚI khi nó đưa vào (a) modality mà 3 primitive chưa biểu diễn được, HOẶC (b) vector gian lận mới chưa có ai xử lý. Nếu không → chỉ cần 1 file cấu hình khai báo.

**Lifecycle chuẩn — áp dụng cho cả 5 mặt hàng, đây là điều tạo ra tính "lặp lại liên tục":**

```
Upload → Fingerprint (Tầng 1) → Corpus-frequency adjust
  → [Safety scan nếu applicable] (Tầng 2)
  → Functional verify (Tầng 0, tất định)
  → Verdict tổng hợp → Evidence hash (M18)
  → Listing + Preview (M09)
  → Giao dịch (escrow)
  → [F12] Cập nhật phiên bản → LẶP LẠI từ đầu vòng lặp
  → [F51] Review sau mua → tín hiệu cho Trust Score (M03)
```

Điểm mấu chốt: **F12 (version management) là động cơ lặp lại** — mỗi lần seller sửa lỗi/thêm tính năng, toàn bộ pipeline chạy lại. Đây là lý do 5 mặt hàng này được chọn thay vì dataset (mua 1 lần, không có "phiên bản 2").

---

## 1. MA TRẬN YÊU CẦU THEO MẶT HÀNG

| Mặt hàng | Primitive Tầng 1 | Tầng 2 (Safety) | Tầng 0 (Functional Verify) | Preview (M09) | Trigger lặp lại |
|---|---|:---:|---|---|---|
| **① Source code** | Text/AST | ✅ malware/secret scan | `install && build`, exit code | Log output + file tree | F12 version bump |
| **② Template web/UI kit** | Raster (screenshot) + AST nếu có JS | ⚠️ chỉ nếu nhúng JS | Headless render (Playwright), console error count | **Live iframe demo** | F12 + theo mùa (update lib) |
| **③ Mobile app (Flutter/RN)** | Text/AST (kế thừa 100% từ ①) | ✅ kế thừa từ ① | Build APK/IPA trong sandbox | Screenshot từ emulator (không chạy live) | F12 + version OS mới |
| **④ Workflow n8n/MCP** | Graph (WL-hash) | ✅✅ **ưu tiên cao nhất** — taint analysis rút credential | Import vào instance sandbox, parse thành công | Render đồ thị node trực quan | Node/API bên thứ 3 đổi version |
| **⑤ 3D model/Game asset** | Raster (multi-view render → kế thừa module ảnh) | — | Geometry check (poly count, manifold, UV) | **3D viewer tương tác (orbit/zoom)** | Re-topology/optimize version |

> **Nhận xét cho phần trình bày hội đồng:** hàng ④ (workflow) là mặt hàng duy nhất trong 5 cái cần primitive MỚI (Graph) — đây là chỗ đáng đầu tư luận điểm học thuật nhất vì thuật toán rẻ (graph reachability, không cần dữ liệu huấn luyện) nhưng giải quyết vector tấn công hoàn toàn mới.

---

## 2. CHI TIẾT TỪNG MẶT HÀNG

### ① Source Code / Component

**Ánh xạ F/M:** F10, F12, F21–F27 (M04, M10, M11, M12, M13, M14)

**Pipeline kiểm định:**
1. Loại trừ cấu trúc: bỏ `vendor/`, `node_modules/`, `.git/`, lockfile, `dist/`, `build/`.
2. tree-sitter parse → AST → Winnowing fingerprint.
3. So khớp fingerprint index toàn sàn → **raw similarity**.
4. Corpus-Frequency Weighting: fingerprint có document-frequency > ngưỡng X% → trọng số ≈ 0 → **adjusted similarity**.
5. Malware/secret scan: Semgrep rules + entropy-based secret detection + classifier nhẹ trên feature AST.
6. Functional verify: chạy `npm install && npm run build` / `composer install` trong container timeout 5 phút → exit code + log.
7. Verdict tổng hợp: `PASS` nếu adjusted_similarity < ngưỡng AND build_success AND no_malware; `REJECT` nếu build_fail HOẶC malware CAO; còn lại → `MANUAL_QUEUE` (F31).

**Dữ liệu cần:**
- Corpus boilerplate đã biết (scaffold Laravel, CRA, Next.js) để base-file exclusion.
- Tập hard-negative tự xây: 2 project độc lập cùng scaffold → nhãn KHÔNG đạo văn.
- Dataset malware công khai (Sonatype/Backstabber's Knife Collection).

**Metric báo cáo (luận văn):**
- **FPR trên tập hard-negative** (chỉ số chính, không phải accuracy tổng).
- Precision/Recall malware scan.
- Build success rate theo ngôn ngữ/framework.
- Ablation: bật/tắt từng kỹ thuật #1–#6 (loại trừ cấu trúc, base-file, IDF, Winnowing, residual scoring, ngưỡng tuyệt đối) → đo FPR giảm bao nhiêu.

---

### ② Template Web / UI Kit

**Ánh xạ F/M:** F13, F14, F22 (biến thể), M04, M05, M09, M13

**Pipeline kiểm định:**
1. Nếu có JS → chạy qua nhánh Text/AST như code (mức độ nhẹ hơn).
2. **Layout/structural similarity**: tree edit distance trên layer-tree (HTML DOM tree hoặc Figma/PSD layer tree) — cùng họ thuật toán với AST similarity của ①.
3. Render bằng headless browser (Playwright) → screenshot → đẩy qua module ảnh (pHash + CLIP) để so khớp trực quan với các template đã có.
4. Functional verify: mở template trong sandbox, đếm console error, kiểm tra có render trắng (blank page) không, đo thời gian load.
5. Preview Sandbox (M09): tạo iframe cách ly, dữ liệu mẫu giả (mock data), TTL ngắn, không cho tải file gốc.

**Dữ liệu cần:**
- Không cần dataset huấn luyện — toàn bộ tất định + tái dùng module ảnh đã có.

**Metric báo cáo:**
- Structural similarity score phân bố (để chọn ngưỡng).
- Console error rate trước/sau khi chặn template lỗi.
- Thời gian preview sandbox khởi tạo (latency UX quan trọng).

---

### ③ Mobile App Source (Flutter/RN)

**Ánh xạ F/M:** kế thừa toàn bộ nhóm C như ①, chỉ thêm build target

**Pipeline kiểm định:**
1. **Không có bài toán fingerprint mới** — dùng thẳng pipeline Text/AST của ①.
2. Malware/secret scan: kế thừa 100%, chỉ thêm rule đặc thù mobile (permission-scope trong `AndroidManifest.xml`/`Info.plist`).
3. Functional verify **mới duy nhất**: build APK (`flutter build apk` / `react-native run-android` trong Docker) → cài lên emulator headless → chụp screenshot màn hình chính (bằng chứng "app mở được", không cần test UI sâu).

**Vì sao đưa vào 5 mặt hàng lõi dù không có bài toán mới:** đây chính là **bằng chứng thực nghiệm rẻ nhất** cho luận điểm "chi phí biên mở rộng ≈ 0" — nên trình bày kèm số liệu: X dòng code mới / Y giờ effort so với việc coi nó là module riêng.

**Metric báo cáo:**
- Effort thực tế thêm mặt hàng này (giờ công / dòng code) — số liệu định lượng cho luận điểm scalability.
- Build success rate Flutter vs React Native.

---

### ④ Workflow Tự động (n8n / MCP / ComfyUI)

**Ánh xạ F/M:** F24 (taint analysis), bài toán MỚI — chưa có mã M chính thức, đề xuất gắn vào M12 (Safety Scan) nhánh mới

**Pipeline kiểm định:**
1. Parse workflow JSON → chuẩn hóa thành DAG (bỏ tên node do user đặt, giữ node-type + cấu trúc cạnh).
2. **Graph similarity**: Weisfeiler-Lehman graph hashing hoặc graph edit distance → phát hiện fork/reupload workflow.
3. **Taint analysis (ưu tiên cao nhất, KHÔNG cần ML):**
   - Đánh dấu **source node**: đọc credential, biến môi trường, file người dùng.
   - Đánh dấu **sink node**: HTTP request ra ngoài domain lạ, webhook, ghi file ngoài scope.
   - Chạy reachability: có đường đi source → sink không? Nếu có → cảnh báo rút credential.
4. Functional verify: import workflow vào instance n8n sandbox → parse thành công (không chạy thật, chỉ kiểm tra cấu trúc hợp lệ).
5. Preview: render trực tiếp đồ thị node (không cần chạy) — bản thân sơ đồ đã là "demo".

**Vì sao đây là điểm sáng học thuật nhất:**
- Vector tấn công **hoàn toàn mới**, gần như chưa sàn nào xử lý (MCP server độc hại tăng theo cấp số nhân).
- Thuật toán **cổ điển và rẻ** (graph reachability là bài toán O(V+E), không cần dữ liệu huấn luyện) → khả thi tuyệt đối cho capstone, dễ implement, dễ giải thích trước hội đồng không chuyên ML.

**Metric báo cáo:**
- True positive rate trên tập workflow có credential-exfiltration path tự tạo (vì chưa có dataset công khai, cần tự dựng test set — nêu rõ đây là threat-to-validity trong luận văn).
- False positive rate trên workflow hợp lệ (ví dụ: workflow đọc Google Sheet ghi Notion — pattern hợp lệ phổ biến).

---

### ⑤ 3D Model / Game Asset

**Ánh xạ F/M:** bài toán mới, đề xuất M11 nhánh mở rộng

**Pipeline kiểm định:**
1. **Multi-view render**: dựng 12–24 góc nhìn của model → đẩy thẳng qua module ảnh đã có (pHash + CLIP) — không cần PointNet hay embedding 3D chuyên biệt.
2. So khớp fingerprint ảnh đa góc với index toàn sàn → phát hiện rip/reupload model.
3. **Geometry/topology verification (Tầng 0, tất định)**: dùng `trimesh` kiểm tra poly count có khớp mô tả không, model có non-manifold không, có UV unwrap chưa, có kèm texture không.
4. Preview: 3D viewer tương tác (orbit/pan/zoom) trực tiếp trên web — đây là "wow factor" mạnh nhất trong 5 mặt hàng để demo trước hội đồng.

**Dữ liệu cần:**
- Không cần huấn luyện — toàn bộ tái dùng module ảnh + thư viện hình học có sẵn.

**Metric báo cáo:**
- Precision@k cho retrieval multi-view (bao nhiêu góc nhìn tối thiểu để đạt độ chính xác chấp nhận được — đây là một câu hỏi nghiên cứu nhỏ, hay để đưa vào ablation).
- Chi phí render tính theo giây/model (điểm cần cảnh giác — tài liệu gốc đã gắn nhãn "Cao" cho hạng mục này).

---

## 3. DỊCH VỤ DÙNG CHUNG (bắt buộc code trước tiên)

### 3.1. Corpus-Frequency Weighting Service ⭐

Service độc lập, KHÔNG gắn cứng vào module nào — mọi primitive gọi chung.

```
POST /corpus-freq/query
Body: { fingerprints: string[] }
Response: { fingerprint: string, doc_frequency: int, weight: float }[]

POST /corpus-freq/index
Body: { asset_id: string, fingerprints: string[] }
→ tăng document-frequency cho các fingerprint mới upload
```

Công thức: `weight = 1 / log(1 + doc_frequency)` (biến thể IDF — cùng trực giác với BM25 của M07 Search đã có).

### 3.2. Verify Orchestrator (M10) — interface chuẩn

Mọi verifier (5 mặt hàng) implement cùng 1 interface để Orchestrator gọi thống nhất:

```go
// verify/orchestrator/verifier.go
type AssetType string

const (
    AssetSourceCode AssetType = "source_code"
    AssetTemplate   AssetType = "template_web"
    AssetMobileApp  AssetType = "mobile_app"
    AssetWorkflow   AssetType = "workflow"
    Asset3DModel    AssetType = "3d_model"
)

type VerifyRequest struct {
    AssetID   string
    AssetType AssetType
    FileRefs  []string // IPFS CIDs
    Metadata  map[string]interface{} // mô tả seller khai báo, dùng cho claim-verification
}

type VerdictType string

const (
    VerdictPass         VerdictType = "PASS"          // tất định, đủ điều kiện auto-approve
    VerdictReject       VerdictType = "REJECT"         // tất định, đủ điều kiện auto-reject
    VerdictManualReview VerdictType = "MANUAL_REVIEW"  // xác suất, chuyển F31
)

type VerifyResult struct {
    AssetID       string
    Verdict       VerdictType
    IsDeterministic bool          // true nếu verdict tới từ Tầng 0 → được phép trigger slash
    Confidence    float64          // chỉ có ý nghĩa khi IsDeterministic=false
    Findings      []Finding
    EvidenceHash  string           // trước khi trả về phải gọi Evidence Store (M18)
}

type Finding struct {
    Layer       string // "similarity" | "safety" | "functional" | "claim_match"
    Label       string
    Score       float64
    Detail      string
}

// Mỗi mặt hàng implement interface này
type Verifier interface {
    Fingerprint(ctx context.Context, req VerifyRequest) ([]Finding, error)
    SafetyScan(ctx context.Context, req VerifyRequest) ([]Finding, error)   // no-op nếu không applicable
    FunctionalVerify(ctx context.Context, req VerifyRequest) (Finding, error) // luôn tất định
    Preview(ctx context.Context, req VerifyRequest) (PreviewRef, error)
}
```

Orchestrator gọi tuần tự `Fingerprint → SafetyScan → FunctionalVerify`, gộp Findings, áp rule tổng hợp verdict (KHÔNG hard-code rule riêng cho từng mặt hàng — rule tổng hợp nằm ở Orchestrator, dùng chung):

```go
func aggregateVerdict(findings []Finding) (VerdictType, bool) {
    for _, f := range findings {
        if f.Layer == "functional" && f.Label == "fail" {
            return VerdictReject, true // tất định
        }
        if f.Layer == "safety" && f.Score > SAFETY_HARD_THRESHOLD {
            return VerdictReject, true // tất định — malware xác định rõ
        }
    }
    maxProbFinding := maxScore(findings, isProbabilistic)
    if maxProbFinding.Score < LOW_RISK_THRESHOLD {
        return VerdictPass, false
    }
    return VerdictManualReview, false
}
```

### 3.3. Sandbox Runner dùng chung (Tầng 0)

Một runner interface, 5 mặt hàng chỉ khai báo lệnh khác nhau — **không viết 5 runner riêng**:

```go
type SandboxJob struct {
    AssetType   AssetType
    Command     string        // ví dụ: "npm install && npm run build"
    TimeoutSec  int
    Image       string        // docker image tương ứng loại asset
}

type SandboxResult struct {
    ExitCode int
    Stdout   string
    Stderr   string
    Artifacts []string // screenshot, APK path, render output...
}

func RunSandbox(ctx context.Context, job SandboxJob) (SandboxResult, error)
```

Cấu hình khai báo cho từng mặt hàng (đây chính là "file cấu hình" thay vì "module mới"):

```yaml
# config/verifiers/source_code.yaml
asset_type: source_code
docker_image: fdasmart/build-node:latest
command: "npm install && npm run build"
timeout_sec: 300
fingerprint_primitive: text_ast

# config/verifiers/template_web.yaml
asset_type: template_web
docker_image: fdasmart/playwright:latest
command: "node render_check.js --entry index.html"
timeout_sec: 60
fingerprint_primitive: raster

# config/verifiers/workflow.yaml
asset_type: workflow
docker_image: fdasmart/n8n-sandbox:latest
command: "n8n import:workflow --input workflow.json --dry-run"
timeout_sec: 30
fingerprint_primitive: graph
safety_scan: taint_analysis   # cờ bật taint analysis riêng cho loại này

# config/verifiers/3d_model.yaml
asset_type: 3d_model
docker_image: fdasmart/trimesh-blender:latest
command: "python geometry_check.py --model {file} --claimed_polycount {meta.polycount}"
timeout_sec: 120
fingerprint_primitive: raster_multiview

# config/verifiers/mobile_app.yaml
asset_type: mobile_app
docker_image: fdasmart/flutter-build:latest
command: "flutter build apk --release"
timeout_sec: 600
fingerprint_primitive: text_ast   # kế thừa từ source_code
```

---

## 4. HƯỚNG CODE CHO AGENT — TRÌNH TỰ THỰC HIỆN

> Đưa nguyên khối này cho agent (Claude Code) làm system prompt / task list. Thứ tự bắt buộc — không nhảy cóc, vì Tầng 3→0 phụ thuộc ngược từ dưới lên khi chạy nhưng phải build từ trên xuống (interface trước, implementation sau).

### Phase 0 — Hạ tầng dùng chung (làm trước, không phụ thuộc mặt hàng nào)
1. Tạo `verify-service` (Go + Fiber) với interface `Verifier` như mục 3.2.
2. Implement `Evidence Store` (M18): nhận `VerifyResult` → serialize → hash SHA-256 → upload IPFS → trả CID.
3. Implement `Corpus-Frequency Weighting Service` (Python FastAPI hoặc Go, tùy độ phức tạp — khuyến nghị Go vì chỉ là key-value counter, không cần ML stack).
4. Implement `Sandbox Runner` dùng chung — nhận `SandboxJob`, chạy Docker container với timeout, trả `SandboxResult`. Dùng Go + Docker SDK hoặc gọi qua k3s Job API.
5. **Acceptance criteria Phase 0:** gọi `RunSandbox` với 1 job giả (`echo hello`) → nhận đúng exit code + stdout trong < 2s; gọi Evidence Store với payload giả → nhận CID hợp lệ.

### Phase 1 — 3 Primitive Fingerprint (Python FastAPI, tái dùng tối đa)
1. **Text/AST primitive**: mở rộng module M11 Similarity đã có (tree-sitter) → thêm bước loại trừ boilerplate (corpus-frequency call).
2. **Raster primitive**: pHash/dHash (thư viện `imagehash`) + CLIP ViT-B/32 embedding + FAISS index. Chuẩn hóa API để nhận multi-view (nhiều ảnh cho 1 asset_id) — cần cho mặt hàng ⑤.
3. **Graph primitive** (MỚI): parse JSON workflow → networkx DiGraph → Weisfeiler-Lehman hash (`networkx.weisfeiler_lehman_graph_hash`).
4. **Acceptance criteria Phase 1:** với 2 file trùng 100% → similarity = 1.0; với 2 project khác domain hoàn toàn → similarity < 0.1; với 2 project cùng scaffold (hard-negative) → **adjusted similarity < ngưỡng cảnh báo** (đây là test bắt buộc phải pass trước khi merge).

### Phase 2 — Functional Verify cho từng mặt hàng (dùng chung Sandbox Runner, chỉ khác Docker image + command)
Thứ tự khuyến nghị (từ dễ đến khó, để agent build có thể demo sớm):
1. **Source code** — build runner Node/PHP, dễ nhất, có sẵn nhiều ví dụ Docker image.
2. **Template web** — thêm Playwright, viết `render_check.js` đếm console.error + kiểm tra document.body không rỗng.
3. **Mobile app** — build APK, image Docker Flutter (nặng nhất về setup, để sau khi Phase 2.1 chạy ổn).
4. **Workflow** — cần dựng n8n instance trong Docker, thêm bước taint analysis riêng (xem 4.1 dưới).
5. **3D model** — cần `trimesh` + có thể cần `blender --background` cho render multi-view, image Docker nặng nhất.

**4.1. Taint analysis cho workflow — pseudo-code cụ thể để agent bám theo:**

```python
# verify/workflow/taint.py
import networkx as nx

SOURCE_NODE_TYPES = {"credentials", "env_var_read", "file_read_user_scope"}
SINK_NODE_TYPES = {"http_request_external", "webhook_out", "file_write_external"}

def build_graph(workflow_json: dict) -> nx.DiGraph:
    g = nx.DiGraph()
    for node in workflow_json["nodes"]:
        g.add_node(node["id"], type=node["type"])
    for edge in workflow_json["connections"]:
        g.add_edge(edge["source"], edge["target"])
    return g

def find_taint_paths(g: nx.DiGraph) -> list[list[str]]:
    sources = [n for n, d in g.nodes(data=True) if d["type"] in SOURCE_NODE_TYPES]
    sinks   = [n for n, d in g.nodes(data=True) if d["type"] in SINK_NODE_TYPES]
    findings = []
    for s in sources:
        for t in sinks:
            if nx.has_path(g, s, t):
                findings.append(nx.shortest_path(g, s, t))
    return findings  # danh sách rỗng = an toàn; có phần tử = cảnh báo rút credential
```

**Acceptance criteria Phase 2:** với mỗi mặt hàng, chuẩn bị 1 file "good" (build/render/import thành công) và 1 file "bad" (build fail có chủ đích) → verdict phải khớp tất định 100% trên tập test này trước khi coi Phase 2 hoàn thành.

### Phase 3 — Preview Renderer (5 renderer, dùng chung `PreviewRef` interface)
1. Source code: trả về log output + file tree dạng JSON (không cần renderer đồ họa).
2. Template web: sandbox iframe với mock data, TTL 15 phút, watermark nếu cần.
3. Mobile app: screenshot tĩnh từ emulator headless (không live preview vì chi phí cao).
4. Workflow: render đồ thị bằng thư viện graph visualization (ví dụ `vis-network` phía frontend, backend chỉ trả node/edge JSON).
5. 3D model: trả GLB/GLTF đã nén cho frontend dùng `three.js`/`model-viewer` hiển thị orbit/zoom.

**Acceptance criteria Phase 3:** mỗi renderer trả về trong < 5 giây cho asset kích thước trung bình (ngưỡng cụ thể agent nên đo thực tế và ghi log — đừng hard-code giả định).

### Phase 4 — API Gateway wiring
1. `POST /api/v1/assets/:id/verify` → gọi Orchestrator → trả `VerifyResult`.
2. `GET /api/v1/assets/:id/preview` → route theo `asset_type` tới renderer tương ứng.
3. Route theo `asset_type` để chọn `config/verifiers/*.yaml` — đây là chỗ thể hiện rõ nhất "cấu hình khai báo, không phải code riêng".

### Phase 5 — Test & Benchmark Harness (bắt buộc trước khi trình hội đồng)
1. Viết script chạy ablation cho mặt hàng ① (bật/tắt kỹ thuật #1–#6) → xuất bảng CSV/Markdown tự động.
2. Viết bộ test set hard-negative cho cả 5 mặt hàng (tối thiểu 10 cặp mỗi loại — tự tạo vì không có dataset công khai cho hầu hết).
3. Đo latency end-to-end cho từng mặt hàng (upload → verdict) — đây là số liệu "hệ thống" cần cho KPI mục 6.6 của báo cáo tổng hợp.

---

## 5. NGƯỠNG QUYẾT ĐỊNH & RỦI RO (áp dụng chung)

| Ngưỡng | Hành động khi vượt | Áp dụng cho |
|---|---|---|
| FPR similarity > 5–10% trên hard-negative | Chuyển toàn bộ case biên sang F31 human-in-the-loop, không auto-reject | ①②③ |
| Taint analysis path tìm thấy nhưng node type chưa được gán nhãn rõ | Mặc định `MANUAL_REVIEW`, không auto-reject (tránh chặn oan workflow hợp lệ mới) | ④ |
| Sandbox timeout (build/render quá lâu) | Verdict = `MANUAL_REVIEW`, KHÔNG coi là `REJECT` tự động (tránh phạt oan do hạ tầng chậm) | tất cả |
| Chi phí render 3D/multi-view vượt ngân sách CPU dự kiến | Giới hạn số góc render (12 thay vì 24), hoặc hàng đợi riêng có rate-limit | ⑤ |
| Corpus-frequency service không phản hồi | Fallback: dùng raw similarity (không adjust), gắn cờ `degraded_mode=true` trong Evidence | ①②⑤ |

---

## 6. BẢNG TRUY VẾT (traceability) VỀ TÀI LIỆU GỐC

Để bảo vệ trước hội đồng, mỗi quyết định thiết kế trong file này nên trỏ ngược về nguồn:

| Quyết định trong file này | Nguồn gốc |
|---|---|
| Tách verdict tất định/xác suất | `Kien_truc_He_thong_Feature_Module.md` F48, mục PHẦN 10 |
| Corpus-Frequency = biến thể IDF của BM25 | `FDASmart_Anh_xa_Mat_hang_Bai_toan_AI.md` mục 2.3 |
| Taint analysis cho workflow là graph reachability, không cần ML | `FDASmart_Anh_xa_Mat_hang_Bai_toan_AI.md` mục 4.1ⓑ |
| Module ảnh là primitive có đòn bẩy cao nhất (3D, video, font đều tái dùng) | `FDASmart_Anh_xa_Mat_hang_Bai_toan_AI.md` mục 4.3 |
| 5 mặt hàng chỉ cần 3 primitive (không phải 5) | `FDASmart_Anh_xa_Mat_hang_Bai_toan_AI.md` mục 5 |
| Chi phí M13 build runner là "tốn CPU nhất hệ thống" | `Kien_truc_He_thong_Feature_Module.md` PHẦN 6 |

---

## 7. GIẢ ĐỊNH CẦN ĐỐI CHIẾU LẠI TRƯỚC KHI TRIỂN KHAI

- **Giả định:** Corpus-Frequency Weighting Service được tách riêng (không nhúng vào M11) — điều này CHƯA có trong 35-module spec gốc, là đề xuất mới của file này. Cần xác nhận với giảng viên hướng dẫn liệu tách service riêng có làm tăng phức tạp vận hành không đáng có cho quy mô capstone hay không, so với việc nhúng thẳng vào M11.
- **Giả định:** Docker image riêng cho từng mặt hàng (5 image) — cần kiểm tra tổng dung lượng disk trên hạ tầng k3s $15–20/tháng có đủ không, đặc biệt image Flutter và Blender thường rất nặng (vài GB).
- **Chưa kiểm chứng:** ngưỡng thời gian preview renderer "< 5 giây" là số đề xuất chủ quan của mình, chưa đo trên hạ tầng thật — nên coi là giả thuyết cần benchmark, không phải yêu cầu cứng.
- **Rủi ro phạm vi:** làm sâu cả 5 mặt hàng song song (theo lựa chọn của bạn) nghĩa là Phase 2–3 sẽ tốn nhiều thời gian nhất — nếu timeline gấp, thứ tự ưu tiên dừng sớm hợp lý nhất là ①②④ trước (rẻ, nhanh, đủ đa dạng để chứng minh luận điểm), ③⑤ có thể để giai đoạn sau vì chi phí hạ tầng (Docker image nặng) cao hơn nhiều so với giá trị học thuật tăng thêm.
