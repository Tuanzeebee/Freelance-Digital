# Đăng Job (job-service + nối UI sẵn có) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Biến luồng Job từ mockup thành chức năng thật. Client đăng job, kèm file đã quét malware và link Figma đã kiểm tra. Freelancer xem job, tải file và ứng tuyển. AI Matching trả về freelancer thật. Giao diện hiện có được giữ nguyên.

**Architecture:**
- Thêm service Go mới `job-service` (Fiber, pgx, MinIO, Redis, ClamAV), làm theo đúng mẫu `dispute-service`.
- Kiểm tra file dùng package chung mới `packages/go-filescan`. Package này tách ra từ asset-service và dispute-service, đồng thời vá lỗi ClamAV và lỗi RTLO.
- AI Matching nhận hồ sơ freelancer thật qua sự kiện `profile.match_card`: user-service ghi outbox → RabbitMQ → ai-service. Web gọi AI Matching qua gateway.
- Web nối API qua `apps/web/lib/jobs.ts` (TanStack Query, theo mẫu `lib/assets.ts`).

**Tech Stack:** Go 1.26 toolchain · Fiber v2 · pgx v5 · minio-go v7 · go-redis v9 · ClamAV 1.4 · Python 3.11 FastAPI + aio_pika · Next.js 14.2 · TanStack Query v5 · Vitest + Testing Library.

**Spec:**
- `docs/research/Phan_tich_Plan_Dang_Job.md`: quyết định D1–D12 ở §5, an toàn file đính kèm và link ở §9, mở rộng sang tài sản số khác ở §10.
- Các quyết định chốt ngày 13/10/2026:
  - **D13:** lưu proposal ở mức tối thiểu (gửi/rút, xem danh sách ứng viên). Chưa có thuê/escrow.
  - **D5:** giữ UI "AI Giá" và nút "AI tối ưu mô tả", gắn nhãn demo, dùng số tính từ dữ liệu client nhập.
- Task 0 ghi tất cả các quyết định trên vào ADR-008.

## Global Constraints

- **Không thêm dependency mới.**
  - Go chỉ dùng các module đã có trong repo: `gofiber/fiber/v2 v2.52.12`, `jackc/pgx/v5 v5.9.2`, `minio/minio-go/v7 v7.0.77`, `redis/go-redis/v9 v9.7.3`, `google/uuid v1.6.0`, `packages/go-auth`.
  - `packages/go-filescan` chỉ dùng stdlib.
  - Web không thêm package npm nào.
  - Python dùng `aio_pika`, đã có sẵn trong detection consumer.
- **Toolchain Go:** `golang:1.26-alpine` với `GOTOOLCHAIN=local`. `go` directive: `1.22` cho go-filescan, `1.25.0` cho job-service (giống dispute-service). Sau `go mod tidy` không được tự sinh thêm dòng `toolchain`.
- **Lỗi Go:** luôn wrap theo dạng `fmt.Errorf("<Type>.<Method>: %w", err)`. SQL chỉ dùng tham số. Thao tác nhiều bước chạy trong transaction. Bảng `jobs` dùng soft delete (`deleted_at`).
- **Response:** envelope `{success,data,error,meta}`. Các mã lỗi:

  | Mã | HTTP | Ghi chú |
  |---|---|---|
  | `VALIDATION_ERROR` | 400 | `error.details = {"fields":{"<field>":"<msg>"}}`; `ErrUploadMismatch` cũng trả mã này (giống dispute) |
  | `FORBIDDEN`, `POSTING_BLOCKED`, `OWN_JOB` | 403 | |
  | `NOT_FOUND` | 404 | |
  | `INVALID_STATE`, `ATTACHMENTS_PENDING`, `ATTACHMENT_LIMIT`, `ALREADY_APPLIED` | 409 | `ATTACHMENTS_PENDING` có `details.pending_ids` |
  | `RATE_LIMITED` | 429 | |
  | `SCAN_UNAVAILABLE` | 503 | |

- **Rate limit** mọi endpoint của job-service: đọc 120/phút, ghi 30/phút, upload 20/phút. Khoá theo account, nếu không có thì theo IP từ `X-Forwarded-For`.
- **Không file nào tự PASS.** clamd lỗi ⇒ file giữ trạng thái `pending` và trả 503. File bị từ chối không bao giờ hiện cho freelancer.
- **Tiền:** VND số nguyên (`int64`). Luồng job không có USDC/USDT/ETH.
- **Taxonomy (D7):**
  - `category` ∈ {`design`, `programming`, `blockchain`, `writing`, `marketing`, `music`}
  - `level` ∈ {`beginner`, `intermediate`, `expert`}
  - `project_type` ∈ {`one_time`, `long_term`}
  - `budget_type` ∈ {`range`, `fixed`}
  - `job.status` ∈ {`draft`, `open`, `closed`}
  - `attachment.scan_status` ∈ {`pending`, `clean`, `rejected`}
  - `reject_reason` ∈ {`type_mismatch`, `archive`, `macro`, `active_content`, `infected`, `heuristic`, `size`}
- **Giới hạn [GIẢ ĐỊNH, chốt trong ADR-008]:**

  | Trường | Giới hạn |
  |---|---|
  | `title` | 10–120 ký tự |
  | `description` | 50–5000 ký tự |
  | `skills` | 1–15 mục, mỗi mục ≤ 50 ký tự |
  | `deliverables` | 1–10 mục, mỗi mục ≤ 200 ký tự |
  | `target_audience` | ≤ 300 ký tự |
  | Ngân sách | 100.000–2.000.000.000 VND; min ≤ max; `fixed` thì min = max |
  | `duration_days` | 1–365 |
  | `deadline` | sau hôm nay theo giờ `Asia/Ho_Chi_Minh`, tối đa +365 ngày |
  | Đính kèm | ≤ 10 file/job, ≤ 52428800 byte/file |
  | Link upload | TTL 15 phút |
  | Quét lại | khi lần quét cuối đã quá 168h |
  | Khoá đăng job | ≥ 2 file bị từ chối vì `infected` hoặc `heuristic` trong 720h |
  | Tạo job mới | ≤ 10 job/client trong 24h |
  | Proposal | giá 100.000–2.000.000.000 VND; 1–365 ngày; cover letter 50–1000 ký tự |

- **Vai trò** (lấy từ `goauth.Identity.Roles`):
  - Tạo, sửa, đóng job: `CLIENT` hoặc `BOTH`.
  - Ứng tuyển: `FREELANCER` hoặc `BOTH`.
  - Hàng chờ kiểm duyệt: `MODERATOR` hoặc `ADMIN`.
- **Test và commit:**
  - Tên test: `TestUsecaseName_Scenario_ExpectedResult`.
  - Commit theo Conventional Commits, mỗi commit kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Làm trên nhánh `feature/job-posting` (dùng superpowers:using-git-worktrees). Không commit thẳng vào `mobile`, `develop` hay `main`.
- **UI:**
  - Giữ nguyên class Tailwind, hiệu ứng `motion` và bố cục hiện có. Chuỗi song ngữ đi qua object `t`/`isVN` sẵn có trong từng view.
  - **Mọi thay đổi hiển thị trong danh sách U1–U8 (đã được duyệt ngày 13/10) phải gọi skill `frontend-design:frontend-design` trước khi sửa**, có thể dùng thêm `anthropic-skills:design-taste-frontend-v1`.
- **Sau mỗi task có sửa code:** chạy `graphify update .`.

### Lệnh dùng chung

Windows AppControl chặn test binary Go, nên test Go luôn chạy trong container:

```bash
# GOTEST <dir> <args>
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/<dir> \
  -e GOTOOLCHAIN=local golang:1.26-alpine go test <args>
# GOTEST_DB <dir> <args>: thêm vào lệnh trên (cần `make up` đang chạy, đã migrate):
#   --network freelance-digital_default -e TEST_DATABASE_URL='postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable'
# Migrate một service (từ repo root):
MSYS_NO_PATHCONV=1 docker run --rm --network freelance-digital_default -v "$(pwd -W)/services/<svc>/migrations:/migrations" \
  migrate/migrate -path=/migrations -database "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable&x-migrations-table=<svc_underscore>_schema_migrations" up
# WEBTEST <file>:  cd apps/web && npx vitest run <file>
# WEBTYPE:         cd apps/web && npm run typecheck
# PYTEST <path>:   cd services/ai-service && python -m pytest <path> -q
```

## Thay đổi UI (đã duyệt 13/10 — gọi frontend-design trước khi làm)

| # | Màn | Thay đổi | Task |
|---|---|---|---|
| U1 | Wizard B3 | Ô chọn tiền tệ USDC/USDT/ETH → hiển thị cố định **VND** (`formatVND`). Bỏ dòng "Gas fee Arbitrum" và "Phí sàn 0%". Bỏ ô chọn mốc escrow 1/2/3 (D4). Câu "Tổng ký quỹ cần nạp" → "Ký quỹ khi bạn chấp nhận ứng viên" (D3) | 15 |
| U2 | Wizard B2 | Ô mới "Link thiết kế (Figma)" đặt dưới dropzone. Mỗi file có chip trạng thái *Đang quét / An toàn / Bị từ chối + lý do* và nút xoá. Danh sách định dạng hẹp lại thành `.pdf,.png,.jpg,.jpeg,.webp,.docx,.zip` | 15 |
| U3 | Wizard B4 + màn AI Suggest | Badge "Ước lượng tham khảo — demo". Bỏ "AI Valuation Engine v3.2", "82/100", "96.8%". Ba mức giá tính từ ngân sách client nhập | 15, 18 |
| U4 | Wizard | Form khởi tạo **rỗng**, dùng placeholder thay cho dữ liệu mẫu. Lỗi kiểm tra hiện qua toast có sẵn thay cho `alert()` | 15 |
| U5 | AI Matching | Card chỉ hiển thị dữ liệu có thật: tên, avatar, headline, rating, skills, % khớp. Ẩn earned / NFTs / wallet / github. Thêm trạng thái rỗng và trạng thái lỗi | 18 |
| U6 | Job list + wizard | Tab danh mục theo đúng taxonomy: `dev` → Programming, thêm tab Blockchain. Wizard thêm option Âm nhạc | 15, 17 |
| U7 | Manage jobs | Tab *Đang làm / Hoàn thành* luôn trống ở bản này, có empty state. Số ứng viên là số thật; bấm vào mở **panel danh sách proposal** (UI mới, nhỏ) | 16 |
| U8 | Apply job | Bỏ ô đính kèm trong form ứng tuyển (proposal chưa có pipeline file). Thêm khối "Tài liệu của client" để tải các file đã sạch | 17 |

## Review Focus

1. **Client đóng tab khi file đang upload** → file kẹt `pending` mãi và job không publish được. Mong đợi: chủ job xoá được file `pending`; lỗi 409 `ATTACHMENTS_PENDING` trả về `pending_ids` để FE gợi ý "Xoá file đang treo". *(Task 7 `TestAttachment_RemovePending_UnblocksPublish`, Task 15 xử lý lỗi này)*
2. **Sửa một job đã `open` để chèn link Telegram/Zalo** → vẫn phải bị gắn cờ, không chỉ lúc publish mới gắn. *(Task 6 `TestJob_UpdateOpenAddsContact_Flagged`)*
3. **Bấm Publish hai lần hoặc thử lại sau lỗi mạng** → lần sau trả 200 với job hiện tại, không trả 409. *(Task 6 `TestJob_PublishTwice_Idempotent`)*
4. **Deadline sát nửa đêm** → "hôm nay" phải tính theo giờ Việt Nam, không theo UTC. *(Task 5 `TestValidatePublish_DeadlineTodayVN_Rejected`)*
5. **Index matching trống hoặc ai-service không chạy** → API trả 200 với `matches: []`; FE hiện trạng thái rỗng hoặc lỗi, không crash. *(Task 12 `test_match_empty_index_returns_empty_list`, Task 18)*

---

## Part A — Bước 0: package quét file chung + vá ClamAV/RTLO

### Task 0: ADR-008

**Files:**
- Create: `docs/decisions/008-job-posting.md`
- Modify: `docs/research/Phan_tich_Plan_Dang_Job.md` (§5: D5 → đã chốt "giữ UI + nhãn demo"; D7 → taxonomy ở Global Constraints; D8 → vai trò ở Global Constraints; thêm D13)

- [ ] **Step 1:** Viết ADR theo khung của `docs/decisions/006-dispute-violation.md`. Nội dung gồm: Context (dẫn link tới bản phân tích); bảng quyết định D1–D13 kèm giá trị đã chọn; toàn bộ bảng "Giới hạn [GIẢ ĐỊNH]" ở trên; Consequences (thêm service mới, M03/M06 phải chạy lại E2E sau Part A); Hoãn (thuê/escrow theo job, milestone, AI giá thật, moderation UI, `pending_review`).
- [ ] **Step 2:** Commit `docs(job): add ADR-008 job posting decisions`.

### Task 1: `packages/go-filescan`: clamd client và làm sạch tên file

**Files:**
- Create: `packages/go-filescan/go.mod` (`module github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan`, `go 1.22`, không có require)
- Create: `packages/go-filescan/clamd.go`, `clamd_test.go`: chuyển nguyên văn từ `services/dispute-service/internal/scan/` (bản asset-service giống hệt). Đổi tên package thành `filescan`.
- Create: `packages/go-filescan/name.go`, `name_test.go`

**Interfaces — Produces:**
- `type Clamd struct{ Addr string; Timeout time.Duration }`, `func (c *Clamd) Scan(ctx context.Context, r io.Reader) (Result, error)`, `var ErrSizeLimit`
- `type Result struct{ Infected bool; Signature string }`, `func (r Result) Heuristic() bool`: trả true khi `Signature` có tiền tố `"Heuristics."`
- `func StripFormat(s string) string`: bỏ các rune thuộc `unicode.Cf` (U+202E, U+200B…)
- `func CleanFilename(s string) string`: giữ logic `cleanFilename` của dispute, thêm `StripFormat`

- [ ] **Step 1: Viết test lỗi**

```go
func TestResult_HeuristicPrefix_DetectedOnlyForHeuristics(t *testing.T) {
	if !(Result{Infected: true, Signature: "Heuristics.Encrypted.Zip"}).Heuristic() { t.Fatal("want heuristic") }
	if (Result{Infected: true, Signature: "Win.Test.EICAR_HDB-1"}).Heuristic() { t.Fatal("eicar is not heuristic") }
}
func TestCleanFilename_BidiAndControls_Stripped(t *testing.T) {
	for in, want := range map[string]string{
		"invoice‮fdp.exe": "invoicefdp.exe", "a​b.pdf": "ab.pdf",
		`..\..\evil.png`: "evil.png", "  report\x00.pdf ": "report.pdf", ".": "", `x"y.pdf`: "xy.pdf",
	} { if got := CleanFilename(in); got != want { t.Errorf("%q: got %q want %q", in, got, want) } }
	if n := len([]rune(CleanFilename(strings.Repeat("á", 300)))); n != 200 { t.Fatalf("len %d", n) }
}
```

- [ ] **Step 2:** `GOTEST packages/go-filescan ./... -run 'Heuristic|CleanFilename'` → FAIL (chưa định nghĩa).
- [ ] **Step 3:** Cài đặt `Heuristic`, `StripFormat`, `CleanFilename` trong `clamd.go` / `name.go`.
- [ ] **Step 4:** `GOTEST packages/go-filescan ./... -v` → PASS, gồm cả các test clamd đã chuyển sang.
- [ ] **Step 5:** Commit `feat(go-filescan): shared clamd client and bidi-safe filename cleaner`.

### Task 2: `go-filescan.Inspect`: allowlist + kiểm zip / docx / PDF

**Files:** Create `packages/go-filescan/inspect.go`, `inspect_test.go`

**Interfaces — Produces:**
```go
type Reject string
const (RejectNone Reject = ""; RejectType Reject = "type_mismatch"; RejectArchive Reject = "archive"
	RejectMacro Reject = "macro"; RejectActive Reject = "active_content")
type Verdict struct{ MIME string; Reject Reject; Detail string } // Detail chỉ để log/test, không trả cho client
type ZipLimits struct{ MaxFiles int; MaxTotal, MaxMember int64 }
var DefaultZipLimits = ZipLimits{MaxFiles: 1000, MaxTotal: 200 << 20, MaxMember: 50 << 20}
func AllowedExt(name string) bool                          // .pdf .png .jpg .jpeg .webp .docx .zip, không phân biệt hoa thường
func Inspect(name string, data []byte, lim ZipLimits) Verdict
```

**Luật (nằm trong `Inspect`; `MIME` = `http.DetectContentType(data)`):**

| Đuôi | MIME bắt buộc | Kiểm thêm |
|---|---|---|
| `.png .jpg .jpeg .webp` | `image/png` / `image/jpeg` / `image/webp` | — |
| `.pdf` | `application/pdf` | chứa một trong `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/RichMedia` ⇒ `active_content`. **Không** bắt `/OpenAction` (PDF hợp lệ dùng nhiều để đặt zoom). Đặt comment `// ponytail: raw token search; #xx-encoded names slip past — ClamAV PDF heuristics are the backstop; real parser if bypassed in practice` |
| `.zip` | `application/zip` | luật zip |
| `.docx` | `application/zip` | luật zip, cộng thêm: phải có `[Content_Types].xml` và một entry bắt đầu bằng `word/`, nếu không ⇒ `type_mismatch`. Có entry tên gốc `vbaProject.bin`, `oleObject*.bin` hoặc tiền tố `word/activeX/` ⇒ `macro` |
| khác | — | `type_mismatch` |

**Luật zip** (mọi lỗi dưới đây đều trả `archive`):
- Tên entry chứa `..`, bắt đầu bằng `/`, chứa `\`, hoặc có ký tự ổ đĩa `X:`.
- Entry có `Flags&0x1` (mã hoá).
- Đuôi file thực thi: `.exe .dll .scr .com .bat .cmd .ps1 .vbs .vbe .js .jse .wsf .wsh .hta .jar .msi .apk .lnk .sh .app .dmg`.
- Archive lồng nhau: `.zip .rar .7z .tar .gz .tgz .bz2 .xz .cab .iso`.
- Số entry > `MaxFiles`.
- Kích thước khai báo của một entry > `MaxMember`, hoặc tổng kích thước khai báo > `MaxTotal`.
- Dung lượng giải nén thực tế, đọc qua `io.LimitReader`, vượt hai giới hạn trên (giống `asset-service/internal/usecase/zip.go`).
- File không mở được bằng `zip.NewReader`.

- [ ] **Step 1: Viết test lỗi.** Fixture tạo ngay trong test:
  - `mkZip(t, files map[string]string) []byte` dùng `archive/zip`.
  - Entry mã hoá: `CreateHeader` với `Flags |= 0x1`.
  - Header khai sai kích thước: `CreateRaw` với `UncompressedSize64` cố tình để lớn.
  - PNG: `"\x89PNG\r\n\x1a\n"+strings.Repeat("\x00", 64)`; PDF: `"%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF"`.

```go
func TestInspect_AllowedFiles_Pass(t *testing.T)                 // png, jpg, webp, pdf sạch, zip{README.md,src/a.go}, docx tối thiểu → Reject == ""
func TestInspect_ExtensionMagicMismatch_TypeMismatch(t *testing.T) // "a.png" chứa bytes zip; "a.pdf" chứa bytes png; "a.docx" thiếu [Content_Types].xml; "a.rar" → RejectType
func TestInspect_ZipExecutable_Archive(t *testing.T)              // "tools/setup.exe", "x.pdf.exe", "run.PS1" → RejectArchive
func TestInspect_ZipNestedEncryptedTraversal_Archive(t *testing.T) // "inner.zip", entry mã hoá, "../a.txt", "/etc/x", `a\b.txt` → RejectArchive
func TestInspect_ZipBomb_Archive(t *testing.T)                    // CreateRaw khai 1<<40; 2MB số 0 với lim{MaxMember:1<<20} → RejectArchive
func TestInspect_DocxMacro_Macro(t *testing.T)                    // word/vbaProject.bin; word/embeddings/oleObject1.bin → RejectMacro
func TestInspect_PDFActiveContent_Active(t *testing.T)            // "/JavaScript", "/Launch", "/EmbeddedFile" → RejectActive
func TestInspect_PDFOpenActionOnly_Pass(t *testing.T)             // "/OpenAction [3 0 R /Fit]" → RejectNone
func TestAllowedExt_Allowlist_Matches(t *testing.T)               // ".PDF" true; .rar .doc .psd .ai .sketch .fig .svg .docm false
```

- [ ] **Step 2:** `GOTEST packages/go-filescan ./... -run 'Inspect|AllowedExt'` → FAIL.
- [ ] **Step 3:** Cài đặt `inspect.go` theo bảng luật.
- [ ] **Step 4:** `GOTEST packages/go-filescan ./... -v` → PASS. Chạy thêm `go vet ./...` trên host, không lỗi.
- [ ] **Step 5:** Commit `feat(go-filescan): allowlist inspection for zip, docx and pdf uploads`.

### Task 3: Áp dụng cho asset/dispute + bật cờ ClamAV + chạy lại E2E (F1–F3)

**Files:**
- Modify: `infrastructure/docker/clamav/clamd.conf` và ConfigMap `clamd-config` trong `infrastructure/k8s/configmaps/asset-config.yaml`. Thêm:
  ```
  HeuristicAlerts yes
  AlertEncrypted yes
  AlertOLE2Macros yes
  AlertExceedsMax yes
  AlertBrokenExecutables yes
  MaxRecursion 10
  ```
- Delete: `services/asset-service/internal/scan/`, `services/dispute-service/internal/scan/`
- Modify: `go.mod` của asset-service và dispute-service: `require github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan v0.0.0-00010101000000-000000000000` + `replace … => ../../packages/go-filescan`
- Modify: Dockerfile của hai service: thêm `COPY packages/go-filescan/ packages/go-filescan/` ngay sau dòng COPY go-auth
- Modify: mọi chỗ import `internal/scan` → `filescan`: asset-service `usecase/worker_usecase.go`, `usecase/integrity_usecase.go`, wiring trong `main.go`/`cmd`, fakes trong test; dispute-service `main.go`, `usecase/evidence_usecase.go`, fakes
- Modify: dispute `usecase/evidence_usecase.go`: xoá `cleanFilename`, gọi `filescan.CleanFilename`
- Modify: asset `usecase/integrity_usecase.go`: `res.Malware = sr.Infected && !sr.Heuristic()`. Lý do: heuristic không phải "malware do scanner xác nhận", và luật R1 của M06 chỉ dựa trên malware xác nhận.
- Modify: asset `usecase/worker_usecase.go`: heuristic ⇒ reject với lý do `"HEURISTIC: "+sig`; các trường hợp khác giữ `"MALWARE: "+sig`
- Modify: asset `usecase/zip.go`: `PreviewEntry.Path` và `PreviewReadme.Path` đi qua `filescan.StripFormat`
- Modify: `services/asset-service/HANDOVER.md`, `services/dispute-service/HANDOVER.md`: thêm vào bảng "bẫy đã gặp" các mục: dùng go-filescan, cờ clamd, ý nghĩa của `Heuristics.*`, và lưu ý source bundle chứa macro sẽ bị từ chối (đánh đổi đã chấp nhận)

- [ ] **Step 1: Viết test lỗi**
  - `integrity_usecase_test.go`: `TestCheckIntegrity_HeuristicOnRescan_NotMalware`. Fake scanner trả `{Infected:true, Signature:"Heuristics.Encrypted.Zip"}` ⇒ `ScanOK==true`, `Malware==false`, giữ nguyên `Signature`.
  - `worker_usecase_test.go`: `TestProcess_HeuristicSignature_RejectedAsHeuristic` ⇒ trạng thái `UPLOAD_FAILED`, lý do có tiền tố `"HEURISTIC: "`.
  - `zip_test.go`: `TestInspectZip_BidiMemberName_Stripped`. Entry `"src/a‮gnp.go"` ⇒ `Preview.Tree[0].Path == "src/agnp.go"`.
- [ ] **Step 2:** `GOTEST services/asset-service ./internal/usecase/... -run 'Heuristic|Bidi'` → FAIL.
- [ ] **Step 3:** Thực hiện toàn bộ phần Modify/Delete ở trên. Chạy `go mod tidy` trong cả hai service.
- [ ] **Step 4:** `GOTEST services/asset-service ./...` và `GOTEST services/dispute-service ./...` → PASS. `go vet ./...` trên host sạch.
- [ ] **Step 5: E2E hồi quy.** Làm theo `services/asset-service/test/e2e/README.md`, nhớ recreate clamav để nạp config mới: `docker compose $F up -d --force-recreate clamav`.
  - Thêm vào `e2e_p3.py` một bước: zip chứa EICAR có cờ mã hoá giả (dùng `zipfile` của stdlib rồi bật bit 0 của general-purpose flag ở offset 6 của local header và offset 8 của central header) ⇒ upload `UPLOAD_FAILED`, lý do bắt đầu bằng `HEURISTIC:`.
  - Nếu clamd không bắt được cờ giả, tạo file mẫu bằng `zip -e` trong `alpine` và ghi chú lại tên chữ ký thực tế vào HANDOVER.
  - Chạy `e2e_p3.py` (34+1/34+1) và `e2e_dispute.py` (137/137) → toàn bộ PASS.
- [ ] **Step 6:** Commit `fix(scan): fail closed on encrypted/oversized/macro files and strip bidi from names` (asset + dispute + infra + HANDOVER).
- [ ] **CHECKPOINT A:** báo kết quả E2E cho người dùng, chờ duyệt rồi mới sang Part B.

---

## Part B — job-service

### Task 4: Khung service + migration 0001

**Files:**
- Create `services/job-service/`:
  - `go.mod`: các require giống dispute-service trừ `amqp091-go`, thêm go-filescan; 2 dòng `replace`
  - `main.go`: tạm thời chỉ có `/health` và `/metrics`; Task 8 sẽ nối wiring đầy đủ
  - `Dockerfile`: theo dispute; một binary; `EXPOSE 8088`; COPY go-auth và go-filescan
- Create, chép nguyên văn từ dispute-service rồi đổi import path: `internal/db/postgres.go`, `internal/redisx/redis.go`, `internal/storage/minio.go`, `internal/crypto/seal.go`, `seal_test.go`, `internal/handler/response.go`
- Create: `internal/config/config.go`, `config_test.go`. Đọc các biến:
  - `PORT`=8088, `DATABASE_URL`, `REDIS_URL`, `INTERNAL_HMAC_SECRET`, `APP_ENV`
  - `MINIO_ENDPOINT`, `MINIO_PUBLIC_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_USE_SSL`
  - `CLAMD_ADDR`=clamav:3310
  - `JOB_DATA_KEY`: chép `loadDataKey` của dispute; dev key `"prova-dev-job-key-not-for-prod!"` (32 byte); production bắt buộc phải set
  - `JOB_STAGING_BUCKET`=job-staging, `JOB_ATTACH_BUCKET`=job-attachments
  - `ATTACH_MAX_BYTES`=52428800, `ATTACH_MAX_FILES`=10, `ATTACH_UPLOAD_TTL`=15m, `RESCAN_AFTER`=168h
  - `STRIKE_LIMIT`=2, `STRIKE_WINDOW`=720h, `JOBS_PER_DAY`=10
  - Production mà `INTERNAL_HMAC_SECRET` để giá trị dev ⇒ lỗi (giống dispute)
- Create: `migrations/0001_jobs.up.sql` / `.down.sql` (xem SQL bên dưới)
- Modify:
  - `docker-compose.yml`: block `job-service`, port `8088:8088`, `REDIS_URL redis://redis:6379/4`, `depends_on` gồm postgres, redis, minio-init. `minio-init` tạo thêm `local/job-staging` và `local/job-attachments`, đặt `anonymous set none` cho cả hai, `ilm … --expire-days 1 local/job-staging`
  - `.dockerignore`: thêm `!services/job-service/`
  - `Makefile`: target `job:` (theo mẫu `dispute:`)
  - `.github/workflows/ci.yml`: filter `job-service` + đưa `services/job-service/**` và `packages/**` vào `go-services`; thêm entry matrix `job-service`
  - Thêm `infrastructure/k8s/deployments/job-service.yaml` và `infrastructure/k8s/services/job-service.yaml`, chép từ `dispute-service.yaml` rồi đổi tên, port, env

```sql
-- 0001_jobs.up.sql
CREATE SCHEMA IF NOT EXISTS job;
CREATE TABLE job.jobs (
  id UUID PRIMARY KEY, client_id UUID NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','open','closed')),
  title TEXT NOT NULL DEFAULT '', category TEXT CHECK (category IN ('design','programming','blockchain','writing','marketing','music')),
  project_type TEXT CHECK (project_type IN ('one_time','long_term')), level TEXT CHECK (level IN ('beginner','intermediate','expert')),
  skills TEXT[] NOT NULL DEFAULT '{}', description TEXT NOT NULL DEFAULT '', deliverables TEXT[] NOT NULL DEFAULT '{}',
  target_audience TEXT NOT NULL DEFAULT '', figma_url TEXT,
  budget_type TEXT CHECK (budget_type IN ('range','fixed')), budget_min_vnd BIGINT CHECK (budget_min_vnd > 0),
  budget_max_vnd BIGINT CHECK (budget_max_vnd >= budget_min_vnd), duration_days INT CHECK (duration_days BETWEEN 1 AND 365), deadline DATE,
  flags TEXT[] NOT NULL DEFAULT '{}', flagged_at TIMESTAMPTZ, close_reason TEXT,
  published_at TIMESTAMPTZ, closed_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL, deleted_at TIMESTAMPTZ);
CREATE INDEX idx_jobs_client ON job.jobs (client_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_jobs_open ON job.jobs (published_at DESC, id DESC) WHERE status = 'open' AND deleted_at IS NULL;
CREATE INDEX idx_jobs_category ON job.jobs (category, published_at DESC) WHERE status = 'open' AND deleted_at IS NULL;
CREATE INDEX idx_jobs_skills ON job.jobs USING GIN (skills);
CREATE INDEX idx_jobs_flagged ON job.jobs (flagged_at) WHERE flagged_at IS NOT NULL AND deleted_at IS NULL;
CREATE TABLE job.attachments (
  id UUID PRIMARY KEY, job_id UUID NOT NULL REFERENCES job.jobs(id), uploaded_by UUID NOT NULL,
  filename TEXT NOT NULL, size_bytes BIGINT NOT NULL, content_hash BYTEA NOT NULL, mime_type TEXT,
  scan_status TEXT NOT NULL CHECK (scan_status IN ('pending','clean','rejected')),
  reject_reason TEXT CHECK (reject_reason IN ('type_mismatch','archive','macro','active_content','infected','heuristic','size')),
  storage_key TEXT NOT NULL, scanned_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL, deleted_at TIMESTAMPTZ);
CREATE INDEX idx_attachments_job ON job.attachments (job_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_attachments_strikes ON job.attachments (uploaded_by, created_at) WHERE reject_reason IN ('infected','heuristic');
-- down: DROP SCHEMA job CASCADE;
```

- [ ] **Step 1: Viết test lỗi** trong `config_test.go`:
  - `TestLoad_Defaults_Applied`: `Port=="8088"`, `AttachMaxBytes==52428800`, `RescanAfter==168*time.Hour`, `StrikeLimit==2`, `JobsPerDay==10`.
  - `TestLoad_ProductionWithoutDataKey_Error`.
- [ ] **Step 2:** `GOTEST services/job-service ./internal/config/...` → FAIL.
- [ ] **Step 3:** Cài đặt config cùng các file khung và hạ tầng ở trên.
- [ ] **Step 4:** Kiểm tra:
  - `GOTEST services/job-service ./...` → PASS.
  - Chạy lệnh migrate với `job_service_schema_migrations`: `up` → `down` → `up` không lỗi.
  - `docker compose build job-service && docker compose up -d job-service && curl -s localhost:8088/health` → `{"status":"ok","service":"job-service"}`.
- [ ] **Step 5:** Commit `feat(job-service): scaffold service, schema and infra wiring`.

### Task 5: Kiểm tra dữ liệu job, link Figma và gắn cờ link (hàm thuần)

**Files:** Create `services/job-service/internal/usecase/{errors.go, validate.go, validate_test.go, links.go, links_test.go}`

**Interfaces — Produces:**
```go
var (ErrValidation, ErrForbidden, ErrNotFound, ErrInvalidState, ErrAttachmentsPending, ErrAttachmentLimit,
	ErrPostingBlocked, ErrRateLimited, ErrScanUnavailable, ErrUploadMismatch, ErrOwnJob, ErrAlreadyApplied error)
type ValidationError struct{ Fields map[string]string }       // Error() nối các field; Is(target) == (target == ErrValidation)
type PendingError struct{ IDs []uuid.UUID }                   // Is(target) == (target == ErrAttachmentsPending)
type JobInput struct {
	Title, Category, ProjectType, Level, Description, TargetAudience, FigmaURL, BudgetType string
	Skills, Deliverables []string
	BudgetMinVND, BudgetMaxVND int64
	DurationDays int
	Deadline string // "YYYY-MM-DD"; nháp được để trống
}
func ValidateDraft(in JobInput) error                 // chỉ kiểm giới hạn trên; enum nếu có giá trị phải hợp lệ; FigmaURL nếu có phải hợp lệ
func ValidatePublish(in JobInput, now time.Time) error // đủ mọi luật ở Global Constraints; "hôm nay" theo time.LoadLocation("Asia/Ho_Chi_Minh")
func NormalizeFigmaURL(raw string) (string, error)
func LinkFlags(texts ...string) []string               // mã cờ duy nhất, đã sắp xếp; nil nếu sạch
```

**Luật `NormalizeFigmaURL`** (dùng `net/url`):
- scheme phải là `https`; không có userinfo; không có port.
- Host khớp chính xác `figma.com` hoặc `www.figma.com`.
- Đoạn path đầu ∈ {`file`, `design`, `proto`, `board`, `slides`}; đoạn thứ hai khớp `^[A-Za-z0-9]{10,}$`.
- Độ dài ≤ 2048.
- Kết quả trả về: `https://www.figma.com/<kind>/<key>`, cộng `?node-id=<v>` nếu URL gốc có tham số này.

**Mã cờ của `LinkFlags`.** Bắt URL bằng regex `https?://[^\s<>"']+`, cộng tên miền trần `t.me/`, `zalo.me/`, `wa.me/`.

| Mã cờ | Khi nào |
|---|---|
| `ip_host` | host là địa chỉ IP |
| `punycode` | host chứa `xn--` |
| `userinfo` | URL có userinfo |
| `port` | có port khác 443/80 |
| `shortener` | `bit.ly`, `tinyurl.com`, `t.co`, `goo.gl`, `is.gd`, `cutt.ly`, `rb.gy` |
| `download_link` | path kết thúc bằng một đuôi thực thi ở Task 2 |
| `off_platform_contact` | `t.me`, `telegram.me`, `zalo.me`, `wa.me`, `m.me`, `discord.gg`, `skype:` |
| `phone` | số khớp `(?:\+84\|0)(?:\d[ .-]?){8,9}\d` |

- [ ] **Step 1: Viết test lỗi**

```go
func TestNormalizeFigmaURL_Valid_Canonical(t *testing.T) // design/…/Landing?node-id=1-2&t=x → "https://www.figma.com/design/AbCdEfGhIjKlMn?node-id=1-2"; figma.com/file/AbCdEfGhIj12/x → www…/file/AbCdEfGhIj12; proto, board, slides cũng hợp lệ
func TestNormalizeFigmaURL_Invalid_Error(t *testing.T)   // http://; figma.com.evil.io; figma.com@evil.io; :8443; xn--figm-abc.com; /community/file/123; /design/short; URL 2049 ký tự; "javascript:alert(1)"
func TestLinkFlags_Signals_Detected(t *testing.T)        // "liên hệ t.me/abc" → [off_platform_contact]; "zalo 0912 345 678" → [phone]; https://bit.ly/x → [shortener]; http://10.0.0.2/a → [ip_host]; https://xn--80ak6aa92e.com → [punycode]; https://a@b.com → [userinfo]; https://s.com:8080 → [port]; https://x.com/setup.exe → [download_link]
func TestLinkFlags_CleanText_Nil(t *testing.T)           // "xem https://github.com/org/repo" → nil
func TestValidatePublish_EachRule_FieldError(t *testing.T) // bảng: title 9 ký tự → fields["title"]; category "art"; skills rỗng / 16 mục; budget min>max; fixed mà min≠max; budget 99_999; duration 0; figma sai → fields["figma_url"]; errors.Is(err, ErrValidation)
func TestValidatePublish_DeadlineTodayVN_Rejected(t *testing.T) // now=2026-10-13T17:30:00Z (VN 14/10 00:30): "2026-10-14" → fields["deadline"]; "2026-10-15" ok; "2027-10-15" (quá +365) → lỗi
func TestValidateDraft_EmptyDraft_OK(t *testing.T)       // JobInput{Title:"x"} → nil; Category "art" → lỗi
```

- [ ] **Step 2:** `GOTEST services/job-service ./internal/usecase/... -run 'Figma|LinkFlags|Validate'` → FAIL.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** Chạy lại lệnh trên → PASS.
- [ ] **Step 5:** Commit `feat(job-service): job validation, figma link check and link flagging`.

### Task 6: Repository + JobUsecase

**Files:**
- Create: `internal/entity/job.go` (`Job`, `Attachment`, JSON snake_case theo tên cột; ẩn `storage_key`, `content_hash`, `deleted_at`, `uploaded_by` khỏi JSON)
- Create: `internal/repository/store.go` (mẫu `dispute-service/internal/repository/store.go`: `Store`, `InTx(ctx, func(*Tx) error)`)
- Create: `internal/usecase/{viewer.go, job_usecase.go, job_integration_test.go}`

**Interfaces — Consumes:** Task 5. **Produces:**
```go
type Viewer struct{ AccountID uuid.UUID; Roles []string } // isClient / isFreelancer / isModerator theo bảng vai trò
type JobSettings struct{ JobsPerDay, StrikeLimit int; StrikeWindow time.Duration }
type JobView struct{ Job *entity.Job `json:"job"`; Attachments []entity.Attachment `json:"attachments"`; ApplicantsCount int `json:"applicants_count"` }
type Page[T any] struct{ Items []T `json:"items"`; NextCursor string `json:"next_cursor,omitempty"` }
type OpenFilter struct{ Category, Q, Cursor string; Skills []string; Limit int } // Limit mặc định 20, tối đa 50
func NewJobUsecase(store *repository.Store, cfg JobSettings) *JobUsecase
func (u *JobUsecase) CreateDraft(ctx, v Viewer, in JobInput) (*entity.Job, error)
func (u *JobUsecase) Update(ctx, v Viewer, id uuid.UUID, in JobInput) (*entity.Job, error) // thay toàn bộ nội dung
func (u *JobUsecase) Publish(ctx, v Viewer, id uuid.UUID) (*entity.Job, error)
func (u *JobUsecase) Close(ctx, v Viewer, id uuid.UUID, reason string) (*entity.Job, error)
func (u *JobUsecase) Delete(ctx, v Viewer, id uuid.UUID) error
func (u *JobUsecase) Get(ctx, v *Viewer, id uuid.UUID) (*JobView, error) // v == nil: khách
func (u *JobUsecase) ListMine(ctx, v Viewer, status, cursor string) (*Page[JobView], error)
func (u *JobUsecase) ListOpen(ctx, f OpenFilter) (*Page[JobView], error)
func (u *JobUsecase) ListFlagged(ctx, v Viewer, cursor string) (*Page[JobView], error)
```

**Hành vi:**
- **Quyền:** người không phải chủ job nhận `ErrNotFound`, kể cả khi job tồn tại. Thiếu vai trò thì nhận `ErrForbidden`.
- **CreateDraft:**
  - Phải có vai trò CLIENT/BOTH.
  - Kiểm `ValidateDraft`.
  - Số file bị từ chối vì `infected`/`heuristic` trong `StrikeWindow` ≥ `StrikeLimit` ⇒ `ErrPostingBlocked`.
  - Số job tạo trong 24h ≥ `JobsPerDay` ⇒ `ErrRateLimited`.
  - Tạo job với `status=draft`, `flags=LinkFlags(title, description, target_audience, deliverables…)`, `figma_url` đã chuẩn hoá.
- **Update:**
  - `draft` ⇒ kiểm `ValidateDraft`; `open` ⇒ kiểm `ValidatePublish`; `closed` ⇒ `ErrInvalidState`.
  - Tính lại `flags`. Nếu job đang `open` và có cờ ⇒ đặt `flagged_at` khi trường này đang null, giữ mốc sớm nhất.
- **Publish:**
  - Job đã `open` ⇒ trả job hiện tại (idempotent). `closed` ⇒ `ErrInvalidState`.
  - Kiểm lại strike.
  - `ValidatePublish` chạy trên dữ liệu đã lưu.
  - Còn file `pending` ⇒ `&PendingError{IDs}`.
  - Sang `open` và đặt `published_at`. Có cờ ⇒ đặt `flagged_at`.
- **Close:**
  - Lý do dài 1–200 ký tự.
  - Chủ job đóng được; moderator cũng đóng được, khi đó lý do được thêm tiền tố `"moderation: "`.
  - `draft`/`open` → `closed`. Đã `closed` thì trả về như cũ.
- **Delete:** chủ job soft delete được ở mọi trạng thái.
- **Get:**
  - Job `open` thì ai cũng xem được. `draft`/`closed` chỉ chủ job hoặc moderator.
  - Chủ job thấy mọi file chưa bị xoá. Người khác chỉ thấy file `clean`.
- **ListOpen:**
  - `Q` lọc bằng `title ILIKE '%'||$1||'%'`, đã escape `%` `_`. Comment `// ponytail: ILIKE scan, Meilisearch when job volume grows`.
  - `Skills` lọc bằng `skills && $n`.
  - Phân trang keyset theo `(published_at, id)`, cursor là base64 của `"<RFC3339Nano>|<uuid>"`.
- **ListFlagged:** chỉ moderator/admin. Lấy job `open` có `flagged_at`, sắp xếp `flagged_at ASC`.
- `ApplicantsCount` để 0 cho tới Task 10.

- [ ] **Step 1: Viết test integration lỗi** (`newEnv(t)` theo mẫu `dispute-service/internal/usecase/integration_test.go`, bỏ qua khi thiếu `TEST_DATABASE_URL`; mỗi test dùng id ngẫu nhiên):

```go
func TestJob_CreateDraft_ClientRole_Draft(t *testing.T)            // Status "draft"; Viewer{Roles:{"FREELANCER"}} → ErrForbidden
func TestJob_CreateDraft_OverDailyLimit_RateLimited(t *testing.T)   // JobsPerDay=2: lần thứ 3 → ErrRateLimited
func TestJob_Publish_Valid_OpenWithPublishedAt(t *testing.T)
func TestJob_Publish_Invalid_ValidationFields(t *testing.T)         // nháp thiếu deadline → ValidationError.Fields["deadline"]
func TestJob_PublishTwice_Idempotent(t *testing.T)                  // lần 2 trả nil error, published_at giữ nguyên
func TestJob_PublishWithContact_FlaggedAndListed(t *testing.T)      // description có "t.me/x" → flags {"off_platform_contact"}, flagged_at != nil, có trong ListFlagged(moderator)
func TestJob_UpdateOpenAddsContact_Flagged(t *testing.T)            // publish sạch → Update thêm "zalo.me/1" → flagged_at được đặt
func TestJob_UpdateClosed_InvalidState(t *testing.T)
func TestJob_StrangerReadsDraft_NotFound(t *testing.T)              // Get(khách / client khác) nháp → ErrNotFound; job open → OK
func TestJob_ModeratorClose_ReasonPrefixed(t *testing.T)            // close_reason == "moderation: spam"; ListFlagged(CLIENT) → ErrForbidden
func TestJob_Delete_HiddenEverywhere(t *testing.T)                  // không còn trong ListMine/ListOpen; Get → ErrNotFound
func TestJob_ListOpen_FilterAndCursor(t *testing.T)                 // 3 job open cùng category, Limit 2 → 2 + cursor → 1; Skills{"Figma"} chỉ lấy job có Figma; Q "landing" khớp không phân biệt hoa thường; Q "100%" không lỗi
```

- [ ] **Step 2:** `GOTEST_DB services/job-service ./internal/usecase/... -run TestJob_` → FAIL.
- [ ] **Step 3:** Cài đặt entity, store, usecase.
- [ ] **Step 4:** Chạy lại → PASS. `-cover` cho package usecase ≥ 80% (tính cả Task 5).
- [ ] **Step 5:** Commit `feat(job-service): job lifecycle usecase and repository`.

### Task 7: AttachmentUsecase (upload → kiểm → quét → mã hoá → tải về)

**Files:** Create `internal/usecase/{attachment_usecase.go, attachment_integration_test.go, fakes_test.go}`. `fakeBlob` và `fakeScanner` chép từ fakes của dispute; `fakeScanner` có thêm các trường `res filescan.Result` và `err error`.

**Interfaces — Consumes:** Task 1, Task 2, Task 6. **Produces:**
```go
type Blob interface {
	PresignPut(ctx context.Context, bucket, key string, ttl time.Duration) (string, error)
	Get(ctx context.Context, bucket, key string, max int64) ([]byte, error)
	Put(ctx context.Context, bucket, key string, data []byte) error
	Remove(ctx context.Context, bucket, key string) error
}
type Scanner interface{ Scan(ctx context.Context, r io.Reader) (filescan.Result, error) }
type AttachmentSettings struct{ StagingBucket, AttachBucket string; MaxBytes int64; MaxFiles int
	UploadTTL, RescanAfter, StrikeWindow time.Duration; StrikeLimit int; DataKey []byte }
type AttachmentRequest struct{ Filename string; Size int64; SHA256 string }
type AttachmentUpload struct{ Attachment *entity.Attachment `json:"attachment"`; UploadURL string `json:"upload_url"`; ExpiresAt time.Time `json:"expires_at"` }
func NewAttachmentUsecase(store *repository.Store, blob Blob, sc Scanner, cfg AttachmentSettings) *AttachmentUsecase
func (u *AttachmentUsecase) Submit(ctx, v Viewer, jobID uuid.UUID, in AttachmentRequest) (*AttachmentUpload, error)
func (u *AttachmentUsecase) Complete(ctx, v Viewer, jobID, id uuid.UUID) (*entity.Attachment, error)
func (u *AttachmentUsecase) Remove(ctx, v Viewer, jobID, id uuid.UUID) error
func (u *AttachmentUsecase) Content(ctx, v *Viewer, jobID, id uuid.UUID) (*entity.Attachment, []byte, error)
```

**Hành vi:**
- **Submit:**
  - Chỉ chủ job, job đang `draft` hoặc `open`.
  - `name := filescan.CleanFilename`; tên rỗng hoặc `!AllowedExt` ⇒ `ValidationError{"filename"}`.
  - Kích thước 1..`MaxBytes`; sha256 đủ 64 ký tự hex.
  - Số file chưa xoá và chưa bị từ chối ≥ `MaxFiles` ⇒ `ErrAttachmentLimit`.
  - Kiểm strike.
  - `storage_key = "jobs/<job>/<id>"`, tạo presigned PUT vào bucket staging.
- **Complete** (theo luồng `dispute-service/internal/usecase/evidence_usecase.go:238`):
  1. Đã xử lý xong trước đó (không còn `pending`) ⇒ trả kết quả cũ.
  2. Chưa có object ⇒ `ErrUploadMismatch`.
  3. Size hoặc hash không khớp ⇒ `ErrUploadMismatch`, file vẫn `pending`.
  4. `filescan.Inspect` trả lý do từ chối ⇒ `rejected` với lý do đó; xoá staging; **trả 200** kèm attachment.
  5. Scan báo `ErrSizeLimit` ⇒ `rejected/size`. Scan lỗi khác ⇒ `ErrScanUnavailable`, file vẫn `pending`.
  6. `Infected` ⇒ `rejected` với lý do `heuristic` hoặc `infected`; ghi log `SECURITY:` kèm chữ ký (không bao giờ trả chữ ký cho client).
  7. Sạch ⇒ `crypto.Seal` → `Put` vào bucket attach → `clean`, `mime_type`, `scanned_at`.
  8. Ghi trạng thái dưới `LockAttachment`; nếu có request song song đã ghi trước thì trả kết quả của nó.
- **Remove:** chủ job, ở mọi trạng thái. Soft delete và xoá object ở cả staging lẫn attach.
- **Content:**
  - Quyền xem giống `Get` của job; chỉ trả file `clean`, nếu không ⇒ `ErrNotFound`.
  - Lần quét cuối cũ hơn `RescanAfter` ⇒ quét lại bản đã giải mã. Bị nhiễm ⇒ chuyển `rejected`, xoá object, trả `ErrNotFound`. Scan lỗi ⇒ `ErrScanUnavailable`. Sạch ⇒ cập nhật `scanned_at`.
  - Comment `// ponytail: whole file in memory (≤ 50MB), stream when limits grow`.

- [ ] **Step 1: Viết test integration lỗi**

```go
func TestAttachment_CleanPNG_SealedAndClean(t *testing.T)       // blob attach chứa bản đã Seal (khác bytes gốc); ScanStatus "clean"; MimeType "image/png"
func TestAttachment_EICAR_RejectedInfected(t *testing.T)        // scanner trả Infected → rejected/infected; staging bị xoá; Get(khách) không thấy file
func TestAttachment_Heuristic_RejectedHeuristic(t *testing.T)   // "Heuristics.Encrypted.Zip" → reject_reason "heuristic"
func TestAttachment_ZipWithExe_RejectedArchive(t *testing.T)    // scanner không được gọi (fakeScanner.calls == 0)
func TestAttachment_ScannerDown_PendingAnd503(t *testing.T)     // scanner err → ErrScanUnavailable; vẫn pending; Publish → PendingError
func TestAttachment_HashMismatch_StaysPending(t *testing.T)
func TestAttachment_DisallowedExt_Validation(t *testing.T)      // "brief.rar", "a.svg" → ValidationError Fields["filename"]
func TestAttachment_OverLimit_AttachmentLimit(t *testing.T)     // MaxFiles=2: file thứ 3 → ErrAttachmentLimit; file bị reject không tính vào giới hạn
func TestAttachment_RemovePending_UnblocksPublish(t *testing.T) // Publish → PendingError{IDs:[id]}; Remove(id) → Publish OK
func TestAttachment_TwoMalwareUploads_PostingBlocked(t *testing.T) // StrikeLimit=2: hai lần infected → Submit/CreateDraft/Publish → ErrPostingBlocked
func TestAttachment_StaleRescanInfected_NotFound(t *testing.T)  // scanned_at lùi 8 ngày; scanner giờ báo infected → ErrNotFound + rejected
func TestAttachment_ClosedJobContent_OwnerOnly(t *testing.T)    // job closed: chủ job tải được; freelancer → ErrNotFound
```

- [ ] **Step 2:** `GOTEST_DB services/job-service ./internal/usecase/... -run TestAttachment_` → FAIL.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** Chạy lại → PASS; toàn package `-cover` ≥ 80%.
- [ ] **Step 5:** Commit `feat(job-service): attachment upload pipeline with inspection, clamd scan and rescan`.

### Task 8: Handler, routes, wiring, gateway

**Files:**
- Create: `internal/handler/handler.go`, `handler_test.go`
  - `Register(app, requireIdentity, optionalIdentity fiber.Handler)`
  - `rateLimit` chép từ dispute handler
  - `viewerOf(c)` lấy từ `goauth.IdentityFromContext`
  - `fail(c, op, err)` theo bảng mã lỗi; `ValidationError` ⇒ `details.fields`; `PendingError` ⇒ `details.pending_ids`
- Modify: `main.go`: nối config, db, redis, minio, clamd (timeout 2 phút), usecases, `BodyLimit 64<<10`
- Modify: `services/api-gateway/internal/proxy/proxy.go` + `proxy_test.go`: thêm `JobServiceURL` (env `JOB_SERVICE_URL`, mặc định `http://job-service:8088`); `docker-compose.yml` thêm env này cho api-gateway

**Routes** (job-service, tiền tố `/api/v1`; nhóm rate limit `read` / `write` / `upload`):

| Route | Auth | Nhóm | Kết quả |
|---|---|---|---|
| `GET /jobs?category=&q=&skills=a,b&cursor=` | optional | read | `Page[JobView]` |
| `GET /jobs/:id` | optional | read | `JobView` |
| `POST /jobs` | require | write | 201 `Job` |
| `PUT /jobs/:id` | require | write | 200 `Job` |
| `POST /jobs/:id/publish` | require | write | 200 `Job` |
| `POST /jobs/:id/close` `{reason}` | require | write | 200 `Job` |
| `DELETE /jobs/:id` | require | write | 204 |
| `GET /me/jobs?status=&cursor=` | require | read | `Page[JobView]` |
| `POST /jobs/:id/attachments` `{filename,size,sha256}` | require | upload | 201 `AttachmentUpload` |
| `POST /jobs/:id/attachments/:aid/complete` | require | upload | 200 `Attachment` |
| `DELETE /jobs/:id/attachments/:aid` | require | write | 204 |
| `GET /jobs/:id/attachments/:aid/content` | optional | read | bytes |
| `GET /moderation/jobs?cursor=` | require | read | `Page[JobView]` |
| `POST /moderation/jobs/:id/close` `{reason}` | require | write | 200 `Job` |

Header của route `content`:
- `Content-Type` = `mime_type` đã lưu
- `Content-Disposition: attachment; filename*=UTF-8''<url.PathEscape(name)>`
- `X-Content-Type-Options: nosniff`
- `Cache-Control: private, no-store`

**Gateway:** đặt **trước** catch-all `api.All("/*", …, user)`:
```go
api.Get("/jobs", cfg.OptionalAuth, job); api.Get("/jobs/:id", cfg.OptionalAuth, job)
api.Get("/jobs/:id/attachments/:aid/content", cfg.OptionalAuth, job)
for _, p := range []string{"/jobs", "/jobs/*", "/me/jobs", "/me/jobs/*", "/me/proposals", "/me/proposals/*", "/moderation/jobs", "/moderation/jobs/*"} {
	api.All(p, cfg.RequireAuth, job)
}
```

- [ ] **Step 1: Viết test lỗi**
  - `handler_test.go`: `TestFail_SentinelErrors_StatusAndCode`, dạng bảng: mỗi sentinel lỗi → đúng `(status, code)`; `ValidationError` → `details.fields.title`; `PendingError` → `details.pending_ids`.
  - `TestRegister_WriteWithoutIdentity_401`: `POST /api/v1/jobs` không có header nội bộ.
  - `proxy_test.go`: `TestRegister_JobRoutes_ForwardToJobService`. `GET /api/v1/jobs` không có token → tới upstream job; `POST /api/v1/jobs` không có token → 401; `GET /api/v1/me/jobs` có token → tới job, không tới user.
- [ ] **Step 2:** `GOTEST services/job-service ./internal/handler/...` và `GOTEST services/api-gateway ./internal/proxy/...` → FAIL.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:**
  - Hai lệnh test trên → PASS.
  - `docker compose up -d --build job-service api-gateway`.
  - `curl -s localhost:8080/api/v1/jobs` → `{"success":true,"data":{"items":[]…`.
- [ ] **Step 5:** Commit `feat(job-service): HTTP API, rate limits and gateway routes`.

### Task 9: E2E `e2e_job.py`

**Files:**
- Create: `services/asset-service/test/e2e/e2e_job.py`: chỉ dùng stdlib, tái dùng helper đăng nhập và chọn persona của `e2e_persona.py`
- Modify: `compose.e2e.yml` (`job-service: ports: !override ["28088:8088"]`), `README.md`: thêm dòng vào bảng và thêm job-service vào lệnh build

- [ ] **Step 1: Viết script.** Các assert, đánh số:
  1. Client (persona CLIENT) tạo nháp → 201.
  2. Upload PNG sạch qua presigned PUT, rồi gọi complete → `clean`.
  3. Upload EICAR → `rejected` / `infected`.
  4. Zip chứa `setup.exe` → `rejected` / `archive`.
  5. `brief.rar` → 400 `VALIDATION_ERROR`.
  6. Tạo thêm một file nhưng chưa PUT → publish → 409 `ATTACHMENTS_PENDING` có `pending_ids` → xoá file đó.
  7. Figma `https://figma.com.evil.io/design/AbCdEfGhIj12` → 400 `fields.figma_url`.
  8. Figma hợp lệ → publish → 200.
  9. Publish lần 2 → 200.
  10. Khách `GET /jobs` thấy job, chỉ có 1 attachment, tải về → bytes bằng PNG gốc, header `nosniff` + `attachment`.
  11. Freelancer `POST /jobs` → 403.
  12. Job có `t.me/x` → moderator thấy trong `/moderation/jobs`, đóng job → job không còn trong `/jobs`.
  13. Đăng thêm một EICAR nữa → lần tạo nháp tiếp theo → 403 `POSTING_BLOCKED`.
  14. Bản ghi đã lưu trong MinIO (`job-attachments`) không chứa header PNG (đã mã hoá).
- [ ] **Step 2:** Dựng stack theo README (thêm `job-service` vào vòng lặp build), chạy `python e2e_job.py` trong thư mục e2e → PASS mọi assert.
- [ ] **Step 3:** Viết `services/job-service/HANDOVER.md` theo khung HANDOVER của dispute: nguyên tắc không được phá, bản đồ "sửa gì mở file nào", bẫy đã gặp, việc còn mở.
- [ ] **Step 4:** Commit `test(job-service): end-to-end job posting and attachment safety`.
- [ ] **CHECKPOINT B:** báo kết quả E2E, chờ duyệt.

---

## Part C — Proposal tối thiểu (D13)

### Task 10: Proposals

**Files:**
- Create: `services/job-service/migrations/0002_proposals.{up,down}.sql`
- Create: `internal/entity/proposal.go`, `internal/usecase/proposal_usecase.go`, `proposal_integration_test.go`
- Modify: `internal/repository/store.go` (thêm proposal SQL + `ApplicantsCount(ctx, jobIDs []uuid.UUID) (map[uuid.UUID]int, error)`); `job_usecase.go` (điền `ApplicantsCount` trong `Get`/`ListMine`/`ListOpen`); `handler.go` (routes); `main.go`

```sql
CREATE TABLE job.proposals (
  id UUID PRIMARY KEY, job_id UUID NOT NULL REFERENCES job.jobs(id), freelancer_id UUID NOT NULL,
  price_vnd BIGINT NOT NULL CHECK (price_vnd BETWEEN 100000 AND 2000000000), days INT NOT NULL CHECK (days BETWEEN 1 AND 365),
  cover_letter TEXT NOT NULL, flags TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL CHECK (status IN ('submitted','withdrawn')),
  created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL, withdrawn_at TIMESTAMPTZ);
CREATE UNIQUE INDEX uq_proposals_active ON job.proposals (job_id, freelancer_id) WHERE status = 'submitted';
CREATE INDEX idx_proposals_job ON job.proposals (job_id, created_at DESC);
CREATE INDEX idx_proposals_freelancer ON job.proposals (freelancer_id, created_at DESC);
```

**Interfaces — Produces:**
```go
type ProposalInput struct{ PriceVND int64; Days int; CoverLetter string }
type ProposalWithJob struct{ Proposal *entity.Proposal `json:"proposal"`; JobTitle string `json:"job_title"`; JobStatus string `json:"job_status"` }
func NewProposalUsecase(store *repository.Store) *ProposalUsecase
func (u *ProposalUsecase) Submit(ctx, v Viewer, jobID uuid.UUID, in ProposalInput) (*entity.Proposal, error)
func (u *ProposalUsecase) Withdraw(ctx, v Viewer, id uuid.UUID) (*entity.Proposal, error)
func (u *ProposalUsecase) ListForJob(ctx, v Viewer, jobID uuid.UUID) ([]entity.Proposal, error) // chỉ chủ job
func (u *ProposalUsecase) ListMine(ctx, v Viewer) ([]ProposalWithJob, error)
```

**Routes:**

| Route | Nhóm | Kết quả |
|---|---|---|
| `POST /jobs/:id/proposals` | write | 201 |
| `GET /jobs/:id/proposals` | read | |
| `GET /me/proposals` | read | |
| `POST /me/proposals/:pid/withdraw` | write | |

**Luật:**
- Phải có vai trò FREELANCER/BOTH.
- Job phải đang `open`, nếu không ⇒ `ErrInvalidState`.
- Ứng tuyển vào job của chính mình ⇒ `ErrOwnJob`.
- Đã có proposal `submitted` cho job này ⇒ `ErrAlreadyApplied` (bắt vi phạm unique index).
- Kiểm giới hạn của proposal; `flags = LinkFlags(cover_letter)`.
- Đóng job không thay đổi proposal.

- [ ] **Step 1: Viết test lỗi**

```go
func TestProposal_Submit_FreelancerOnOpenJob_Submitted(t *testing.T) // ApplicantsCount của Get(job) == 1
func TestProposal_SubmitTwice_AlreadyApplied(t *testing.T)           // rút rồi gửi lại → OK
func TestProposal_OwnJob_OwnJobError(t *testing.T)                   // tài khoản BOTH ứng tuyển job của chính mình
func TestProposal_DraftOrClosedJob_InvalidState(t *testing.T)
func TestProposal_ClientRole_Forbidden(t *testing.T)
func TestProposal_CoverLetterContact_Flagged(t *testing.T)           // "add zalo 0912345678" → flags {"phone"}
func TestProposal_ListForJob_OwnerOnly(t *testing.T)                 // freelancer khác → ErrNotFound
```

- [ ] **Step 2:** Migrate 0002, chạy `GOTEST_DB services/job-service ./internal/usecase/... -run TestProposal_` → FAIL.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** Chạy lại → PASS. Thêm vào `e2e_job.py`: freelancer ứng tuyển → 201, ứng tuyển lần 2 → 409 `ALREADY_APPLIED`, client thấy `applicants_count == 1` → PASS.
- [ ] **Step 5:** Commit `feat(job-service): minimal proposals (submit, withdraw, list)`.

---

## Part D — AI Matching với freelancer thật

### Task 11: user-service phát `profile.match_card`

**Files:**
- Create: `services/user-service/internal/usecase/match_card.go`, `match_card_test.go`
- Modify: `internal/usecase/profile_usecase.go`: `UpdateOwn` (khi `changed` không rỗng) và `SetSkills` mỗi nơi thêm một `r.Outbox.Insert(ctx, "profile.match_card", matchCard(...))` trong cùng transaction với event hiện có
- Create: `services/user-service/scripts/backfill_match_cards.sql`; Makefile target `matching-backfill`: `docker compose exec -T postgres psql -U freelance -d freelance < services/user-service/scripts/backfill_match_cards.sql`

**Interfaces — Produces:**
- `func matchCard(p *entity.Profile, skillNames []string, roles []string, at time.Time) map[string]any`
- Các key của card: `account_id, username, display_name, avatar_url, headline, bio, skills, rating (float64, parse lỗi ⇒ 0), rating_count, active, at`
- `active = p.Visibility == entity.VisibilityPublic && roles chứa "FREELANCER" hoặc "BOTH"`
- `skillNames` là tên các skill vừa được ghi (trong `SetSkills`, dùng cùng truy vấn mà hàm này dùng để trả response).

Đặt comment `// ponytail: card refreshes on profile/skills edits only; persona switch or suspension waits for the next edit or make matching-backfill`.

**Backfill SQL:**
- `INSERT INTO auth_outbox (id, routing_key, payload) SELECT gen_random_uuid(), 'profile.match_card', jsonb_build_object(...) FROM profiles p`
- Skills lấy bằng `LEFT JOIN LATERAL` kết hợp `array_agg(s.name ORDER BY s.name)` qua `profile_skills` và `skills`.
- `active` = visibility `'public'` **và** `EXISTS` một role đang hoạt động có code `FREELANCER`/`BOTH` (qua `account_roles` + `roles`, kiểm tên cột trong `0001_init_rbac.up.sql`).
- Phát cho **mọi** profile, để các card cũ được chuyển về `active=false`.

- [ ] **Step 1: Viết test lỗi**

```go
func TestMatchCard_PublicFreelancer_Active(t *testing.T)   // roles {"FREELANCER"}, visibility public → active true; skills giữ nguyên thứ tự
func TestMatchCard_PrivateOrClient_Inactive(t *testing.T)  // private → false; roles {"CLIENT"} → false
func TestMatchCard_Rating_Parsed(t *testing.T)             // "4.50" → 4.5; "" → 0
func TestUpdateOwn_Changed_EmitsMatchCard(t *testing.T)    // trong file test profile usecase hiện có: outbox fake nhận cả "profile.updated" và "profile.match_card"
func TestSetSkills_EmitsMatchCardWithNames(t *testing.T)
```

- [ ] **Step 2:** `GOTEST services/user-service ./internal/usecase/... -run 'MatchCard|EmitsMatchCard'` → FAIL.
- [ ] **Step 3:** Cài đặt. Sửa các kỳ vọng outbox trong test cũ nếu chúng đếm số event.
- [ ] **Step 4:**
  - `GOTEST services/user-service ./...` → PASS.
  - Chạy `make matching-backfill` trên stack dev → `SELECT count(*) FROM auth_outbox WHERE routing_key='profile.match_card'` bằng số profile.
- [ ] **Step 5:** Commit `feat(user-service): publish profile.match_card for AI matching`.

### Task 12: ai-service nhận card, upsert/remove, lưu index

**Files:**
- Modify: `services/ai-service/app/matching/services/bm25_index.py`
  - `upsert(profile: dict) -> None`: thay profile cùng `id`, nếu chưa có thì thêm, rồi rebuild trong lock
  - `remove(profile_id: str) -> bool`
  - `save()`: ghi vào `path.with_suffix(".tmp")` rồi `os.replace`
- Modify: `app/matching/services/sbert_fallback.py`: `upsert` / `remove`, chỉ khi `loaded`. Rebuild bằng `build_index(self.freelancer_data)` sau khi sửa danh sách.
- Modify: `app/matching/schemas.py`
  - `FreelancerProfile` thêm `username: str = ""`, `display_name: str = ""`, `avatar_url: str = ""`
  - `MatchedFreelancer` thêm 3 trường đó cùng `rating: float = 0.0`
- Modify: `app/matching/router.py`
  - `apply_match_card(card: dict) -> None`: `active` ⇒ `upsert(card_to_profile(card))`, ngược lại ⇒ `remove(card["account_id"])`; sau đó `_bm25_index.save(_INDEX_PATH)`
  - `card_to_profile(card) -> dict` = `{id: account_id, title: headline or display_name, skills, bio, specializations: "", rating, completion_rate: 0.0, username, display_name, avatar_url}`
  - `match()` trả về các trường mới
- Create: `app/matching/consumer.py`
  - `async def run_profile_consumer(rabbit_url: str) -> None`
  - Exchange `fdasmart.events` (topic, durable), queue `ai-service.match-cards` (durable), bind `profile.match_card`
  - JSON hỏng ⇒ log rồi ack, không requeue
  - Theo đúng quy ước reconnect/ack của `app/similarity/detection/consumer.py`
- Modify: `main.py`: trong `lifespan`, khởi chạy `run_profile_consumer` cạnh detection consumer khi có `RABBITMQ_URL`
- Modify: `docker-compose.yml`, service ai-service: `BM25_INDEX_PATH: /data/matching/bm25_platform.pkl` + volume `matching-data:/data/matching`. Khai báo volume. Index production bắt đầu rỗng, chỉ chứa freelancer thật; pickle Upwork vẫn dùng cho benchmark offline.
- Tests:
  - Modify `app/matching/tests/test_bm25_index.py`, `test_matching_api.py`
  - Create `app/matching/tests/test_match_card.py`

- [ ] **Step 1: Viết test lỗi**

```python
def test_upsert_replaces_same_id(): ...            # upsert {"id":"a","title":"Go dev"} rồi {"id":"a","title":"Figma designer"} → len == 1; search "figma" ra "a"
def test_remove_drops_profile(): ...               # remove("a") → True, len == 0; remove("x") → False
def test_save_is_atomic(tmp_path): ...             # save → không còn file .tmp; load lại khớp
def test_apply_match_card_active_upserts_and_persists(tmp_path, monkeypatch): ...  # monkeypatch router._INDEX_PATH; card active → file tồn tại, index chứa username
def test_apply_match_card_inactive_removes(tmp_path, monkeypatch): ...
def test_match_returns_profile_fields(client): ... # sau khi register card, /match trả về username, display_name, avatar_url, rating
def test_match_empty_index_returns_empty_list(client, monkeypatch): ... # index rỗng → 200, matches == []
```

- [ ] **Step 2:** `PYTEST app/matching/tests` → FAIL.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:**
  - `PYTEST app/matching/tests` → PASS (cả test cũ).
  - `docker compose --profile ai up -d --build ai-service`, chạy `make matching-backfill` → `GET localhost:8084/api/v1/matching/health` cho thấy `bm25_index_size` bằng số freelancer public.
  - Restart ai-service → size giữ nguyên.
- [ ] **Step 5:** Commit `feat(ai-service): live freelancer index from profile.match_card events`.

### Task 13: Route AI Matching trên gateway

**Files:** Modify `services/api-gateway/internal/proxy/proxy.go`, `proxy_test.go`; `docker-compose.yml` (api-gateway: `AI_SERVICE_URL: http://ai-service:8084`).

**Interfaces — Produces:** `POST /api/v1/matching/match` (RequireAuth) → ai-service. **Chỉ** mở route này, không route nào khác dưới `/matching` (`/freelancer/register` không được lộ ra ngoài). Đặt comment `// ponytail: no per-account limit here; add a gateway limiter if /matching/match is abused`.

- [ ] **Step 1:** Viết test lỗi `TestRegister_MatchingOnlyMatchRoute`:
  - `POST /api/v1/matching/match` có token → tới upstream ai; không có token → 401.
  - `POST /api/v1/matching/freelancer/register` có token → **không** tới upstream ai.
- [ ] **Step 2:** `GOTEST services/api-gateway ./internal/proxy/...` → FAIL.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** Chạy lại → PASS. `curl` qua gateway kèm token dev → JSON có `retrieval_method`.
- [ ] **Step 5:** Commit `feat(api-gateway): expose AI matching endpoint behind auth`.

---

## Part E — Nối UI sẵn có (gọi `frontend-design:frontend-design` trước mỗi task có mã U)

### Task 14: `lib/jobs.ts` + `fetchRaw` + thông báo lỗi

**Files:**
- Create: `apps/web/lib/jobs.ts`, `jobs.test.ts`
- Modify: `apps/web/lib/api.ts`
  - `export async function fetchRaw(path: string, opts?: RequestOptions): Promise<Response>`: dùng chung `send`, có 401 → refresh → thử lại một lần; `!res.ok` thì chuyển qua `parse` để ném `ApiError`
  - Thêm vào map VN của `errorMessage`: `POSTING_BLOCKED`, `ATTACHMENTS_PENDING`, `ATTACHMENT_LIMIT`, `SCAN_UNAVAILABLE`, `OWN_JOB`, `ALREADY_APPLIED`
- Modify: `apps/web/lib/api.test.ts`

**Interfaces — Produces** (khớp JSON của Task 6–13):
```ts
export type JobCategory = 'design'|'programming'|'blockchain'|'writing'|'marketing'|'music';
export type JobLevel = 'beginner'|'intermediate'|'expert'; export type ProjectType = 'one_time'|'long_term';
export type JobStatus = 'draft'|'open'|'closed'; export type ScanStatus = 'pending'|'clean'|'rejected';
export interface Job { id: string; client_id: string; status: JobStatus; title: string; category?: JobCategory; project_type?: ProjectType;
  level?: JobLevel; skills: string[]; description: string; deliverables: string[]; target_audience: string; figma_url?: string;
  budget_type?: 'range'|'fixed'; budget_min_vnd?: number; budget_max_vnd?: number; duration_days?: number; deadline?: string;
  flags: string[]; published_at?: string; closed_at?: string; close_reason?: string; created_at: string; updated_at: string }
export interface Attachment { id: string; filename: string; size_bytes: number; mime_type?: string; scan_status: ScanStatus; reject_reason?: string; created_at: string }
export interface JobView { job: Job; attachments: Attachment[]; applicants_count: number }
export interface Proposal { id: string; job_id: string; freelancer_id: string; price_vnd: number; days: number; cover_letter: string; status: 'submitted'|'withdrawn'; created_at: string }
export interface MatchedFreelancer { id: string; username: string; display_name: string; avatar_url: string; title: string; skills: string[]; rating: number; final_score: number }
export interface WizardState { title: string; category: JobCategory | ''; projectType: ProjectType; level: JobLevel; skills: string[];
  description: string; deliverables: string[]; targetAudience: string; figmaUrl: string; budgetType: 'range'|'fixed';
  budgetMin: string; budgetMax: string; fixedBudget: string; durationDays: string; deadline: string }
export const ATTACH_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.docx,.zip';
export function isAllowedAttachment(name: string): boolean;
export function normalizeFigmaUrl(raw: string): string | null;          // giống hệt luật server (Task 5)
export function validateStep(step: 1|2|3, d: WizardState, now: Date, lang: 'VN'|'EN'): Record<string, string>; // giống luật publish
export function toJobInput(d: WizardState): Record<string, unknown>;   // body snake_case; VND qua parseVND
export function demoPriceTiers(minVnd: number, maxVnd: number): Record<'economy'|'recommended'|'premium', [number, number]>;
export function draftDescription(d: WizardState, lang: 'VN'|'EN'): string; // dựng từ title/skills/deliverables/audience; không có văn bản cố định nào khác
export function rejectReasonText(reason: string | undefined, lang: 'VN'|'EN'): string;
export const jobKeys: { all; mine(status?); open(f); detail(id); proposals(id); myProposals };
export function useMyJobs(status?: JobStatus); export function useOpenJobs(f: { category?: JobCategory; q?: string; skills?: string[] });
export function useJob(id?: string); export function useJobProposals(id?: string); export function useMyProposals();
export function useJobMutations(): { create; update; publish; close; remove; removeAttachment; submitProposal; withdrawProposal }; // mỗi mutation invalidate jobKeys.all
export async function uploadAttachment(jobId: string, file: File, onState: (a: Partial<Attachment> & { progress?: number }) => void): Promise<Attachment>;
export async function downloadAttachment(jobId: string, a: Attachment): Promise<void>; // fetchRaw → blob → <a download>
export async function matchFreelancers(job: Job, topK?: number): Promise<{ retrieval_method: string; matches: MatchedFreelancer[] }>;
```

- `demoPriceTiers`: `economy=[0.8·min, min]`, `recommended=[min, max]`, `premium=[max, 1.3·max]`, làm tròn tới 10.000 VND.
- `uploadAttachment`:
  1. `sha256Hex` (từ `lib/assets.ts`).
  2. `POST /jobs/:id/attachments`.
  3. `fetch(upload_url, {method:'PUT', body:file})`.
  4. `POST …/complete`. Gặp `SCAN_UNAVAILABLE` thì thử lại sau 2s, 4s, 8s; hết lượt thì ném lỗi, file vẫn `pending`.

- [ ] **Step 1: Viết test lỗi** (`jobs.test.ts`, `api.test.ts`):

```ts
it('accepts only allowlisted attachments', () => { expect(isAllowedAttachment('Brief.PDF')).toBe(true);
  for (const n of ['a.rar','a.doc','a.psd','a.fig','a.svg','a.docm']) expect(isAllowedAttachment(n)).toBe(false); });
it('normalizes figma like the server', () => {
  expect(normalizeFigmaUrl('https://figma.com/design/AbCdEfGhIjKlMn/Landing?node-id=1-2&t=x')).toBe('https://www.figma.com/design/AbCdEfGhIjKlMn?node-id=1-2');
  for (const u of ['http://www.figma.com/design/AbCdEfGhIj12','https://figma.com.evil.io/design/AbCdEfGhIj12','https://figma.com@evil.io/design/AbCdEfGhIj12','https://www.figma.com/design/short'])
    expect(normalizeFigmaUrl(u)).toBeNull(); });
it('validates the deadline in Vietnam time', () => { const now = new Date('2026-10-13T17:30:00Z');
  expect(validateStep(3, { ...base, deadline: '2026-10-14' }, now, 'VN').deadline).toBeTruthy();
  expect(validateStep(3, { ...base, deadline: '2026-10-15' }, now, 'VN').deadline).toBeUndefined(); });
it('maps wizard state to the API body in VND', () => { expect(toJobInput({ ...base, budgetType: 'fixed', fixedBudget: '5.000.000' }))
  .toMatchObject({ budget_type: 'fixed', budget_min_vnd: 5_000_000, budget_max_vnd: 5_000_000, project_type: 'one_time' }); });
it('derives demo tiers from the client budget', () => { expect(demoPriceTiers(1_000_000, 2_000_000))
  .toEqual({ economy: [800_000, 1_000_000], recommended: [1_000_000, 2_000_000], premium: [2_000_000, 2_600_000] }); });
it('drafts the description from the client input only', () => { expect(draftDescription({ ...base, title: 'Logo cho quán cà phê', skills: ['Illustrator'] }, 'VN'))
  .toContain('Logo cho quán cà phê'); });
// api.test.ts
it('fetchRaw refreshes once on 401', async () => { /* fetch mock: 401 → refresh 200 → 200 bytes; expect 3 calls, body ok */ });
```

- [ ] **Step 2:** `WEBTEST lib/jobs.test.ts lib/api.test.ts` → FAIL.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** `WEBTEST lib` → PASS; `WEBTYPE` → sạch.
- [ ] **Step 5:** Commit `feat(web): jobs API client, wizard validation and attachment upload`.

### Task 15: Wizard đăng job (U1–U4, U6)

**Files:**
- Modify: `apps/web/app/components/client/ClientPostJobView.tsx`
- Modify: `apps/web/app/components/workspace/DashboardView.tsx`: state `createdProjectData` → `createdJob: Job | null`; truyền `initialJob` khi quay lại sửa job
- Create: `apps/web/app/components/client/ClientPostJobView.test.tsx`

**Interfaces — Consumes:** Task 14. **Produces:** `ClientPostJobViewProps = { lang; theme; initialJob?: Job; onContinueToMatching: (job: Job) => void }`. Xoá type `ProjectData`.

- [ ] **Step 1:** Gọi skill `frontend-design:frontend-design` với yêu cầu: giữ nguyên ngôn ngữ thiết kế hiện tại của wizard; thiết kế ô Figma, chip trạng thái quét, badge demo và bước 3 với VND (U1–U4). Ghi kết quả (class Tailwind cho từng phần tử mới) vào commit message hoặc comment PR.
- [ ] **Step 2: Viết test component lỗi** (`vi.mock('../../../lib/jobs', …)`):
  - Render với `lang='VN'` → ô tiêu đề rỗng; bấm "Tiếp tục" → hiện toast chứa thông báo lỗi tiêu đề và vẫn ở bước 1.
  - Thuộc tính `accept` của `input[type=file]` bằng `ATTACH_ACCEPT`.
  - Nhập Figma `https://figma.com.evil.io/design/AbCdEfGhIj12` → hiện lỗi ngay dưới ô.
  - Bước 4 có chữ "demo" và **không** có "96.8%" hay "v3.2".
- [ ] **Step 3:** `WEBTEST app/components/client/ClientPostJobView.test.tsx` → FAIL.
- [ ] **Step 4: Cài đặt.** Chỉ đổi dữ liệu và hành vi, giữ nguyên markup và class trừ các mục U:
  - **Khởi tạo state:** lấy từ `initialJob` nếu có, ngược lại để rỗng. `deadline` mặc định là hôm nay (giờ VN) + `durationDays`.
  - **`handleNextStep`:** gọi `validateStep`; lỗi đầu tiên hiện qua `triggerToast`, không dùng `alert`.
  - **Category:** các option dùng giá trị của taxonomy, thêm option `music`. Level dùng `beginner/intermediate/expert`.
  - **`handleFiles`:** nếu chưa có `jobId` thì `create` một nháp trước. Lọc `isAllowedAttachment`. Mỗi file gọi `uploadAttachment` và cập nhật chip trạng thái. Nút xoá gọi `removeAttachment`.
  - **"Lưu nháp":** `create` hoặc `update`.
  - **Publish:** `update` → `publish` → `onContinueToMatching(job)`. Gặp `ATTACHMENTS_PENDING` ⇒ toast + đánh dấu các file trong `pending_ids` kèm nút xoá. Gặp `VALIDATION_ERROR` ⇒ nhảy về bước chứa field lỗi đầu tiên.
  - **Bước 3:** VND (U1). **Bước 4:** `demoPriceTiers`; "Apply" đặt ngân sách theo mức giá đã chọn (U3).
  - **`handleAIOptimize`:** dùng `draftDescription`.
- [ ] **Step 5:** `WEBTEST app/components/client` → PASS; `WEBTYPE` sạch; `cd apps/web && npm run lint` sạch.
- [ ] **Step 6: Kiểm tra tay** với stack `make up` + `npm run dev` (hoặc skill `run`). Làm trọn luồng: đăng job kèm PNG + EICAR + `.rar` → chip đúng trạng thái → publish → sang màn matching. Chụp màn hình B2, B3, B4 cho người dùng duyệt.
- [ ] **Step 7:** Commit `feat(web): wire post-job wizard to job-service with safe attachments`.

### Task 16: Manage jobs, Close job, panel ứng viên (U7)

**Files:**
- Modify: `apps/web/app/components/client/ClientManageJobs.tsx`
  - Dùng `useMyJobs`
  - Map tab: `recruiting`↔`open`, `closed`↔`closed`, thêm tab Nháp↔`draft`; tab `in_progress`/`completed` có empty state
  - `applicants` = `applicants_count`; ảnh card: icon theo category thay cho picsum
- Modify: `ClientCloseJob.tsx`: dùng `JobView`; "close" → `close(reason)`, "delete" → `remove`
- Create: `apps/web/app/components/client/JobApplicantsPanel.tsx`: drawer liệt kê proposal (giá VND, số ngày, cover letter, ngày gửi), làm theo kết quả design-taste
- Modify: `DashboardView.tsx`: `selectedCloseJob: JobView`
- Test: `ClientManageJobs.test.tsx`

- [ ] **Step 1:** Gọi `frontend-design:frontend-design` cho panel ứng viên và empty state (U7).
- [ ] **Step 2: Viết test lỗi:**
  - Mock `useMyJobs` trả 2 job (`open` có `applicants_count` 3, `draft`) → tab "Tất cả" hiện 2 card, card open hiện "3".
  - Tab "Hoàn thành" hiện empty state.
- [ ] **Step 3:** `WEBTEST app/components/client/ClientManageJobs.test.tsx` → FAIL.
- [ ] **Step 4:** Cài đặt.
- [ ] **Step 5:** Test → PASS; `WEBTYPE` sạch. Kiểm tra tay: đóng và xoá job thì danh sách cập nhật; panel hiện proposal tạo ở Task 10.
- [ ] **Step 6:** Commit `feat(web): manage, close and review applicants of real jobs`.

### Task 17: Phía freelancer: danh sách job, gợi ý, ứng tuyển, tải file (U6, U8)

**Files:**
- Modify: `apps/web/app/components/freelancer/FreelancerJobListView.tsx`
  - `useOpenJobs({category, q})`; tab theo taxonomy (U6)
  - `budget` hiển thị `formatVND(min)–formatVND(max)`; `posted` = `formatDate(published_at)`
  - `clientName` lấy từ `client_id`: tạm hiện "Client" (ponytail: chưa có projection tên client)
- Modify: `FreelancerRecommendations.tsx`: lấy skill của mình qua `api('/profiles/me')` → `useOpenJobs({skills})`; trạng thái rỗng khi profile chưa có skill
- Modify: `FreelancerApplyJobView.tsx`
  - Nhận `job: JobView`; submit → `submitProposal`; `ALREADY_APPLIED`/`OWN_JOB` → toast
  - Bỏ ô đính kèm; thêm khối "Tài liệu của client" gồm danh sách `attachments` + nút tải (`downloadAttachment`) + link Figma (`rel="nofollow noopener noreferrer ugc"`, `target="_blank"`) (U8)
- Modify: `DashboardView.tsx`: `selectedJobData: JobView`
- Test: `FreelancerApplyJobView.test.tsx`

- [ ] **Step 1:** Gọi `frontend-design:frontend-design` cho khối "Tài liệu của client" và tab mới (U6, U8).
- [ ] **Step 2: Viết test lỗi:**
  - Render với job có 1 attachment `clean` + `figma_url` → có nút tải và link Figma mang `rel` chứa `noopener`.
  - Submit với cover letter 30 ký tự → toast lỗi, không gọi `submitProposal`.
  - Submit hợp lệ → gọi `submitProposal` với `{price_vnd, days, cover_letter}`.
- [ ] **Step 3:** `WEBTEST app/components/freelancer` → FAIL.
- [ ] **Step 4:** Cài đặt.
- [ ] **Step 5:** Test → PASS; `WEBTYPE` sạch. Kiểm tra tay: freelancer thấy job vừa đăng ở Task 15, tải được PNG, ứng tuyển → client thấy ở panel.
- [ ] **Step 6:** Commit `feat(web): freelancer job board, recommendations and proposals`.

### Task 18: AI Matching và màn AI Suggest (U3, U5)

**Files:**
- Modify: `apps/web/app/components/client/ClientAIMatchingView.tsx`
  - Props `job?: Job`
  - Gọi `matchFreelancers(job, 10)`; `matchScore = Math.round(final_score*100)`
  - Card chỉ dùng các trường của `MatchedFreelancer`; "Xem hồ sơ" → `api('/profiles/' + username)`
  - Xoá `initialFreelancers`, `extraFreelancers` và chữ "Analyzed 128"
  - Trạng thái: đang tải / rỗng ("Chưa có freelancer phù hợp…") / lỗi `ApiError` 502/503 ("AI Matching tạm thời không khả dụng") (U5)
- Modify: `ClientAISuggest.tsx`: nhận `job?: Job`; dùng `demoPriceTiers` + badge demo (U3)
- Modify: `DashboardView.tsx`: truyền `createdJob`
- Test: `ClientAIMatchingView.test.tsx`

- [ ] **Step 1:** Gọi `frontend-design:frontend-design` cho card rút gọn và các trạng thái rỗng/lỗi (U5).
- [ ] **Step 2: Viết test lỗi** (mock `matchFreelancers`):
  - Trả 2 match → hiện 2 card với `display_name` và "92%" cho `final_score` 0.92.
  - Trả `[]` → empty state.
  - Ném `ApiError(503)` → thông báo lỗi, không crash.
- [ ] **Step 3:** `WEBTEST app/components/client/ClientAIMatchingView.test.tsx` → FAIL.
- [ ] **Step 4:** Cài đặt.
- [ ] **Step 5:** Test → PASS; `WEBTYPE` sạch. Kiểm tra tay: sau `make matching-backfill`, đăng job có skill trùng với một freelancer thật → freelancer đó xuất hiện trong kết quả.
- [ ] **Step 6:** Commit `feat(web): real AI matching results and demo-labelled price hints`.

### Task 19: Khép module

**Files:**
- Modify: `CLAUDE.md`, bảng "Module đã hoàn tất": thêm dòng Job Posting → `services/job-service/HANDOVER.md` / ADR-008. **Chỉ làm sau khi người dùng duyệt checkpoint cuối.**
- Modify: `docs/research/Phan_tich_Plan_Dang_Job.md`: ghi chú trạng thái "đã triển khai Phase 1–3 + D13"
- Modify: `services/job-service/HANDOVER.md`: bổ sung proposals, matching, bảng các trần `ponytail:`

- [ ] **Step 1:** Chạy đủ bộ kiểm tra:
  - `GOTEST packages/go-filescan ./...`
  - `GOTEST services/{asset,dispute,job,user}-service ./...`
  - `GOTEST services/api-gateway ./...`
  - `PYTEST app/matching/tests`
  - `cd apps/web && npm test && npm run typecheck && npm run lint`
  - E2E: `e2e_p3.py`, `e2e_dispute.py`, `e2e_job.py`
  - → tất cả PASS.
- [ ] **Step 2:** Đo p95 của `POST /api/v1/matching/match` qua gateway với 20 request liên tiếp, so với mục tiêu < 500ms. Ghi kết quả vào HANDOVER, kể cả khi không đạt.
- [ ] **Step 3:** `graphify update .`; liệt kê các comment `ponytail:` mới (skill `ponytail:ponytail-debt`) vào HANDOVER.
- [ ] **Step 4:** Commit `docs(job): handover and module status`.
- [ ] **CHECKPOINT CUỐI:** trình bày cho người dùng; dùng superpowers:finishing-a-development-branch để chọn cách merge/PR.
