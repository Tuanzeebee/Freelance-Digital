# Luồng A — P0 Job bảo mật (test-first) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Job có ba mức hiển thị `public / anonymous / nda`. Job `nda` chỉ mở mô tả và file sau khi ký NDA đúng hash. Mỗi lần xem chi tiết hay tải file của job `nda` được ghi log chỉ-ghi-thêm, chủ job đọc được. Kèm vá hai lỗ hổng: `client_id` lộ, và cổng đọc chỉ xét `open`.

**Architecture:**
- Chỉ sửa job-service (migration `0003_confidential`, entity, repository, usecase, handler) và web. Gateway không đổi code vì `/jobs/*` đã `RequireAuth`; chỉ thêm test.
- Một cổng đọc duy nhất `readAccess` thay `canRead`, dùng chung cho `Get`, `ListOpen` và `Content`.
- Không có RabbitMQ, outbox hay hash chain ở P0 (để P1).

**Tech Stack:** Go 1.26 + Fiber v2 + pgx, Postgres 16, Next.js 14 + React Query + Vitest/Testing Library, E2E Python stdlib.

**Spec:** [2026-10-15-job-contract-escrow-rights-design.md](../specs/2026-10-15-job-contract-escrow-rights-design.md) §4 (P0), §9 (hai dòng web đầu, Quản lý job), §10, §11 (dòng job-service), §12 (checkpoint P0). Phân tích nền: [Luồng A](../../research/Phan_tich_Luong_A_Job_Marketplace.md) §1.6, §10.

**Điều kiện trước khi chạy:**
1. Owner duyệt spec §4 cùng các quyết định Q1–Q9 bên dưới. Spec đang ghi "chờ owner duyệt bản viết".
2. Rẽ nhánh `feature/luong-a-p0` từ `feature/auth-privy` @ `9de5996`, vì nhánh này đã chứa `feature/job-posting`. Nếu owner merge job-posting vào `develop` trước thì rẽ từ `develop`.

---

## 0. Đối chiếu Luồng A với code (18/10/2026)

| Mảnh | Đã có | Chưa có |
|---|---|---|
| Job | `draft/open/closed`; file mã hoá AES-GCM, SHA-256, ClamAV fail-closed, `no-store`; proposal nộp/rút; AI matching | `visibility`, NDA, `access_log` (job-service chỉ có migration `0001`, `0002`) |
| Lỗ hổng §1.6 | — | `publicJob` nhúng nguyên `entity.Job` nên lộ `client_id` ([handler.go:249](../../../services/job-service/internal/handler/handler.go#L249)); `canRead` chỉ xét `open` ([job_usecase.go:409](../../../services/job-service/internal/usecase/job_usecase.go#L409)) |
| Hợp đồng, escrow milestone, bàn giao, chứng nhận (P1–P4) | Escrow đơn asset, M06, `AssetRegistry.sol`; `ContractsManagementView.tsx` chỉ là mockup | Toàn bộ (không có bảng, route hay contract nào) |

Plan này chỉ làm **P0**. P1–P4 viết plan riêng sau checkpoint P0.

## Quyết định plan chốt (owner xác nhận cùng spec)

Spec để ngỏ những chỗ dưới đây. Plan chọn phương án an toàn và đơn giản nhất. Owner muốn khác thì sửa ở đây trước khi chạy.

| # | Quyết định | Lý do |
|---|---|---|
| Q1 | `visibility` cũng **khoá sau publish** (400 `fields.visibility`), giống `nda_penalty_vnd`, `nda_extra_terms` | Đổi `public→nda` sau khi người ngoài đã đọc thì NDA vô nghĩa; đổi `nda→public` làm mất giá trị chữ ký |
| Q2 | `nda_penalty_vnd` **bắt buộc** khi `nda` lúc publish | Điều 418 cần mức phạt đã thoả thuận; mẫu NDA in con số này |
| Q3 | Văn bản NDA **không** chứa tiêu đề, mô tả hay `summary`, chỉ chứa job ID, mức phạt, phạm vi bổ sung và mã mẫu | Tiêu đề và mô tả còn sửa được sau publish; nếu nằm trong văn bản thì mỗi lần sửa làm đổi hash và mất mọi chữ ký |
| Q4 | Chỉ `FREELANCER`/`BOTH` ký NDA được; chủ job nhận 403 `OWN_JOB`, vai trò khác nhận 403 `FORBIDDEN` | Spec ghi "đã đăng nhập, không phải chủ job". Thu hẹp lại để client khác không đọc được brief của đối thủ |
| Q5 | `access_log` chỉ ghi cho job `nda`, ghi mọi người không phải chủ job (kể cả moderator). Ghi log lỗi thì **không** trả chi tiết hay file (fail-closed, 500) | Log là bằng chứng "biện pháp cần thiết" (Điều 84). Job công khai thì log chỉ thêm tải ghi DB |
| Q6 | `GET /jobs` luôn trả job `nda` ở dạng tóm tắt, kể cả với người đã ký. Chi tiết chỉ qua `GET /jobs/:id` | Tránh mỗi trang danh sách phải chạy N truy vấn chữ ký |
| Q7 | Tải file của job `nda` khi chưa ký trả 403 `NDA_REQUIRED` (không phải 404) | Job đã công khai phần tóm tắt nên không cần giấu nó tồn tại; web hiện được lời nhắc ký |
| Q8 | `GET /jobs/:id/access-log` không trả IP hay user agent | IP chỉ lưu để xử lý tranh chấp, không đưa cho client |
| Q9 | Ở P0, `anonymous` hành xử như `public`, vì `client_id` đã che với mọi người không phải chủ job hay moderator | Khác biệt chỉ xuất hiện ở P1, khi hợp đồng lộ tên và địa chỉ |

**Dời sang P1** (cần bảng `contracts` hoặc hash chain): quy tắc "freelancer đã được thuê đọc được job `closed`" (§4.2); ghi NDA, chữ ký và `access_log` vào `chain_events` (§5.4).

## Global Constraints

- Go chạy trong docker `golang:1.26-alpine` với `GOTOOLCHAIN=local` (AppControl chặn `go test` trên host). Không thêm module nào: `embed`, `text/template`, `crypto/sha256`, `encoding/hex`, `net/netip` đều là stdlib.
- Layer `handler → usecase → repository → entity`. Lỗi luôn wrap: `fmt.Errorf("JobUsecase.AcceptNDA: %w", err)`.
- Schema chỉ đổi qua `golang-migrate`, bảng version `job_service_schema_migrations`, có file `.down.sql`.
- Thao tác nhiều bước chạy trong transaction. Có index cho mọi khoá ngoại và trường tìm kiếm.
- Envelope `{success,data,error,meta}` giữ nguyên. Mã lỗi mới: `NDA_REQUIRED` 403, `NDA_CHANGED` 409.
- Giới hạn trường: `summary` ≤ 300 ký tự (bắt buộc khi `nda`); `nda_penalty_vnd` 100.000–2.000.000.000; `nda_extra_terms` ≤ 2000 ký tự. Đều không có ký tự điều khiển (`hasControl`).
- `POST /jobs/:id/nda/accept`: 10 lần/phút mỗi tài khoản.
- Không log nội dung NDA, IP hay user agent.
- Tên test: `TestUsecaseName_Scenario_ExpectedResult`. Độ phủ `internal/usecase` ≥ 80%. Integration chỉ chạy trên Postgres dùng một lần ([HANDOVER §5](../../../services/job-service/HANDOVER.md)), không bao giờ trên DB của stack dev.
- E2E chỉ chạy trên stack `p3e2e`.
- Câu chữ bắt buộc, giữ nguyên văn: **"NDA giúp răn đe và truy vết, không chặn tuyệt đối việc rò rỉ."** (EN: "An NDA deters and traces leaks; it cannot fully prevent them.")
- Mẫu `nda-v1` có nhãn "BẢN DEMO" và phải được luật sư xem trước khi dùng với người dùng thật.
- Commit theo Conventional Commits, scope `job-service` / `web` / `api-gateway`.

## Review Focus

1. **Web luôn gửi nguyên body khi `PUT /jobs/:id`.** Job `nda` đang `open` mà sửa tiêu đề, với các trường NDA giữ nguyên, phải ra 200. Chỉ khi đổi giá trị trường NDA mới ra 400. Test: Task 2 `TestJob_UpdateOpenNDA_SameNDAFields_OK`.
2. **`nda_extra_terms` gõ trên Windows có `\r\n` và khoảng trắng cuối dòng.** Phải lưu và băm như bản LF đã cắt khoảng trắng; hai cách gõ cho ra cùng một hash. Test: Task 2 `TestRenderNDA_CRLFAndTrailingSpaces_SameHash`.
3. **Nháp wizard lưu trong localStorage từ trước bản này** (không có `visibility`) phải mở ra là `public`, không lỗi. Test: Task 6 `loadJobDraft` với nháp cũ.
4. **`nda_hash` sai định dạng** (rỗng, không phải hex, 31 byte) phải ra 400 `fields.nda_hash`, không phải 409 hay 500. Test: Task 4 `TestJob_AcceptNDA_MalformedHash_ValidationError`.
5. **Khách chưa đăng nhập bấm "Ký NDA"**: gateway trả 401. Web phải hiện lời nhắc đăng nhập, không văng lỗi. Test: Task 8.

---

## File Structure

| File | Trách nhiệm |
|---|---|
| `services/job-service/migrations/0003_confidential.{up,down}.sql` | Cột mới của `job.jobs`, `job.nda_acceptances`, `job.access_log`, trigger append-only |
| `services/job-service/internal/entity/job.go` | Thêm trường vào `Job`; thêm struct `NDAAcceptance`, `AccessEntry` |
| `services/job-service/internal/repository/store.go` | `jobColumns`/`scanJob`/`jobArgs`/`InsertJob`/`SaveJob` có thêm 6 cột |
| `services/job-service/internal/repository/nda.go` (mới) | SQL cho chữ ký NDA và access log |
| `services/job-service/internal/usecase/templates/nda-v1.txt` (mới) | Văn bản mẫu NDA, nhúng vào binary |
| `services/job-service/internal/usecase/nda.go` (mới) | `RenderNDA`, `canonicalText`, `formatVND` |
| `services/job-service/internal/usecase/access.go` (mới) | `Access`, `readAccess`, `summaryView` |
| `services/job-service/internal/usecase/nda_usecase.go` (mới) | Method `NDA`, `AcceptNDA`, `AccessLog` của `JobUsecase` (cùng receiver, khác file) |
| `services/job-service/internal/usecase/{validate,job_usecase,attachment_usecase,proposal_usecase,errors,viewer}.go` | Validate trường NDA, khoá sau publish, dùng `readAccess`, ghi log, `ErrNDARequired`/`ErrNDAChanged`, `Viewer.IP` |
| `services/job-service/internal/handler/handler.go` | Route mới, che `client_id`, `jobView.Access`, map lỗi, `viewerOf` điền IP |
| `services/api-gateway/internal/proxy/proxy_test.go` | Thêm dòng cho route NDA và access-log |
| `apps/web/lib/jobs.ts` | Kiểu, validate bước 1, `toJobInput`, hook `useJobNda`/`useAccessLog`, mutation `acceptNda`, `NDA_DISCLAIMER` |
| `apps/web/app/components/client/ClientPostJobView.tsx` | Bước 1: chọn hiển thị, trường NDA, xem trước NDA |
| `apps/web/app/components/freelancer/FreelancerApplyJobView.tsx` + `NdaGate.tsx` (mới) | Thẻ "Ký NDA để xem chi tiết" và modal ký |
| `apps/web/app/components/freelancer/FreelancerJobListView.tsx` | Nhãn "Bảo mật (NDA)", hiện `summary` thay mô tả |
| `apps/web/app/components/client/{ClientManageJobs,JobAccessLogPanel}.tsx` | Nút và panel "Ai đã xem / tải" |
| `services/asset-service/test/e2e/e2e_job.py` | Mục 10e và 16a–16m |
| `services/job-service/HANDOVER.md`, `docs/decisions/012-job-confidentiality.md` (mới) | Tài liệu sau phase |

---

### Task 1: Schema, entity, repository

**Files:**
- Create: `services/job-service/migrations/0003_confidential.up.sql`, `0003_confidential.down.sql`, `internal/repository/nda.go`
- Modify: `internal/entity/job.go`, `internal/repository/store.go`
- Test: `internal/repository/nda_integration_test.go` (mới, `package repository`, skip khi thiếu `TEST_DATABASE_URL`)

**Interfaces:**
- Produces:
  ```go
  // entity.Job thêm (đặt sau Deadline):
  Visibility    string `json:"visibility"`      // public | anonymous | nda
  Summary       string `json:"summary"`
  NDAPenaltyVND int64  `json:"nda_penalty_vnd"` // 0 = NULL
  NDAExtraTerms string `json:"nda_extra_terms"`
  NDATemplate   string `json:"nda_template"`    // "" | "nda-v1"
  NDAHash       []byte `json:"-"`

  type NDAAcceptance struct {
      JobID      uuid.UUID `json:"job_id"`
      AccountID  uuid.UUID `json:"account_id"`
      NDAHash    []byte    `json:"-"`
      AcceptedAt time.Time `json:"accepted_at"`
      IP         string    `json:"-"`
      UserAgent  string    `json:"-"`
  }
  type AccessEntry struct {
      ID           uuid.UUID  `json:"id"`
      JobID        uuid.UUID  `json:"job_id"`
      AccountID    uuid.UUID  `json:"account_id"`
      AttachmentID *uuid.UUID `json:"attachment_id"`
      Action       string     `json:"action"` // view_details | download
      ContentHash  []byte     `json:"-"`
      At           time.Time  `json:"at"`
      IP           string     `json:"-"`
  }

  func (s *Store) HasNDAAcceptance(ctx context.Context, jobID, accountID uuid.UUID, hash []byte) (bool, error)
  // INSERT ... ON CONFLICT DO NOTHING, rồi SELECT dòng (gọi lại trả accepted_at cũ)
  func (s *Store) InsertNDAAcceptance(ctx context.Context, a *entity.NDAAcceptance) (*entity.NDAAcceptance, error)
  // dedupe > 0: không chèn nếu đã có dòng cùng (job, account, action) với at > e.At - dedupe; so với e.At, không dùng now() của DB
  func (s *Store) LogAccess(ctx context.Context, e *entity.AccessEntry, dedupe time.Duration) error
  // mới nhất trước, keyset (at, id) DESC
  func (s *Store) AccessLog(ctx context.Context, jobID uuid.UUID, after *Cursor, limit int) ([]entity.AccessEntry, error)
  ```

- [ ] **Step 1: Viết migration** (schema theo spec §4.1, cộng thêm trigger append-only và CHECK độ dài để DB tự chặn dữ liệu sai)

```sql
-- 0003_confidential.up.sql
ALTER TABLE job.jobs
  ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','anonymous','nda')),
  ADD COLUMN summary TEXT NOT NULL DEFAULT '' CHECK (char_length(summary) <= 300),
  -- cận dưới 100.000 chỉ kiểm lúc publish (validate); nháp được lưu số nhỏ hơn, nên CHECK chỉ chặn ≤ 0, giống budget_min_vnd
  ADD COLUMN nda_penalty_vnd BIGINT CHECK (nda_penalty_vnd BETWEEN 1 AND 2000000000),
  ADD COLUMN nda_extra_terms TEXT NOT NULL DEFAULT '' CHECK (char_length(nda_extra_terms) <= 2000),
  ADD COLUMN nda_template TEXT,
  ADD COLUMN nda_hash BYTEA CHECK (nda_hash IS NULL OR octet_length(nda_hash) = 32);

CREATE FUNCTION job.forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END $$ LANGUAGE plpgsql;

CREATE TABLE job.nda_acceptances (
  job_id UUID NOT NULL REFERENCES job.jobs(id),
  account_id UUID NOT NULL,
  nda_hash BYTEA NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL,
  ip INET,
  user_agent TEXT NOT NULL DEFAULT '' CHECK (char_length(user_agent) <= 512),
  PRIMARY KEY (job_id, account_id, nda_hash)
);
CREATE TRIGGER nda_acceptances_append_only BEFORE UPDATE OR DELETE ON job.nda_acceptances
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();

CREATE TABLE job.access_log (
  id UUID PRIMARY KEY,
  job_id UUID NOT NULL REFERENCES job.jobs(id),
  account_id UUID NOT NULL,
  attachment_id UUID REFERENCES job.attachments(id),
  action TEXT NOT NULL CHECK (action IN ('view_details','download','download_delivery')),
  content_hash BYTEA,
  at TIMESTAMPTZ NOT NULL,
  ip INET
);
CREATE INDEX idx_access_log_job ON job.access_log (job_id, at DESC, id DESC);
CREATE INDEX idx_access_log_viewer ON job.access_log (job_id, account_id, action, at DESC);
CREATE INDEX idx_access_log_attachment ON job.access_log (attachment_id) WHERE attachment_id IS NOT NULL;
CREATE TRIGGER access_log_append_only BEFORE UPDATE OR DELETE ON job.access_log
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
```

File `.down.sql` xoá theo thứ tự ngược lại: hai bảng, function, rồi 6 cột. Trigger append-only lấy theo mẫu `dispute.forbid_mutation` ([0001_dispute.up.sql:12](../../../services/dispute-service/migrations/0001_dispute.up.sql#L12)).

- [ ] **Step 2: Viết test repository (đỏ)**

```go
func TestStore_NDAAcceptance_InsertTwice_KeepsFirstAcceptedAt(t *testing.T)
// chèn 2 lần cùng (job, account, hash), lần 2 có AcceptedAt muộn hơn → cả hai trả AcceptedAt của lần 1;
// HasNDAAcceptance(hash) == true; HasNDAAcceptance(hash khác) == false
func TestStore_AppendOnly_UpdateOrDelete_Rejected(t *testing.T)
// UPDATE và DELETE trên nda_acceptances và access_log → lỗi có SQLSTATE 55000
func TestStore_LogAccess_DedupeWindow_OneRowPerHour(t *testing.T)
// LogAccess(view_details, at=t0, 1h), lại tại t0+59m → 1 dòng; tại t0+61m → 2 dòng; download dedupe=0 → luôn chèn
func TestStore_AccessLog_NewestFirstKeyset_NoGaps(t *testing.T)
// 5 dòng, limit 2: ba trang 2+2+1, mới nhất trước, không trùng
func TestStore_SaveJob_NDAColumns_RoundTrip(t *testing.T)
// InsertJob với Visibility "nda", NDAPenaltyVND 5_000_000, NDAHash 32 byte → JobByID trả đúng; Job public: NDAPenaltyVND 0, NDAHash nil
```

Job tạo bằng `InTx(... InsertJob ...)` với `entity.Job` tối thiểu (`Status "draft"`).

- [ ] **Step 3: Chạy test, xác nhận đỏ**

Chạy theo lệnh ở HANDOVER §5 (Postgres `job-test-pg`, migrate `up`, rồi `go test ./internal/repository/ -run 'TestStore_' -v`).
Expected: FAIL (biên dịch lỗi: `HasNDAAcceptance` chưa có).

- [ ] **Step 4: Cài đặt**

- `jobColumns` thêm `visibility, summary, coalesce(nda_penalty_vnd,0), nda_extra_terms, coalesce(nda_template,''), nda_hash`.
- `InsertJob`/`SaveJob` ghi `nullif($n::bigint,0)` cho mức phạt và `nullif($n,'')` cho template.
- `ip` ghi bằng `nullif($n,'')::inet`.

- [ ] **Step 5: Chạy test, xác nhận xanh; chạy `migrate down 1` rồi `up` trên DB thử, cả hai thành công**

Run: `go test ./internal/repository/ ./internal/usecase/ -v`
Expected: PASS hết, kể cả 179 test cũ.

- [ ] **Step 6: Commit** `feat(job-service): schema for job visibility, NDA acceptances and access log`

---

### Task 2: Văn bản NDA, validate trường NDA, hash khi publish, khoá sau publish

**Files:**
- Create: `internal/usecase/nda.go`, `internal/usecase/templates/nda-v1.txt`, `internal/usecase/nda_test.go`
- Modify: `internal/usecase/validate.go`, `internal/usecase/job_usecase.go` (`tidy`, `applyInput`, `inputOf`, `Update`, `Publish`), `internal/usecase/validate_test.go`, `internal/usecase/job_integration_test.go`

**Interfaces:**
- Consumes: entity từ Task 1.
- Produces:
  ```go
  // JobInput thêm, ĐÚNG thứ tự này ở cuối struct (handler.jobRequest phải khớp từng trường để chuyển kiểu được):
  Visibility, Summary, NDAExtraTerms string
  NDAPenaltyVND                      int64

  const ndaTemplateV1 = "nda-v1"
  func RenderNDA(j *entity.Job) (text string, hash []byte, err error) // hash = sha256(text) sau canonicalText
  func canonicalText(s string) string // CRLF/CR → LF; cắt khoảng trắng và tab cuối mỗi dòng; kết thúc bằng đúng một "\n"
  func formatVND(n int64) string      // 5000000 → "5.000.000 đồng"
  ```

- [ ] **Step 1: Viết mẫu `templates/nda-v1.txt`** (nhúng bằng `//go:embed`, chạy bằng `text/template`; nội dung cố định như sau)

```text
THỎA THUẬN BẢO MẬT (NDA) - mẫu nda-v1
BẢN DEMO: chưa được luật sư xem, không dùng cho giao dịch thật.

Job: {{.JobID}} trên Prova.
Bên tiết lộ: chủ job (client) đã đăng job này.
Bên nhận: tài khoản Prova ký thỏa thuận này.

1. Thông tin mật gồm mô tả chi tiết, sản phẩm cần bàn giao, đối tượng, liên kết Figma, mọi tệp đính kèm của job và mọi thông tin bên tiết lộ cung cấp khi trao đổi.
2. Bên nhận chỉ dùng thông tin mật để đánh giá, ứng tuyển và thực hiện job này; không tiết lộ cho bên thứ ba; không dùng cho mục đích khác.
3. Khi job kết thúc hoặc bên tiết lộ yêu cầu, bên nhận xoá hoặc trả lại thông tin mật.
4. Nếu vi phạm, bên nhận chịu phạt vi phạm và bồi thường thiệt hại (Bộ luật Dân sự 2015, Điều 418). Mức phạt vi phạm: {{.Penalty}}. Bồi thường theo thiệt hại thực tế.
5. Nghĩa vụ giữ bí mật vẫn áp dụng khi hai bên không ký hợp đồng (Bộ luật Dân sự 2015, Điều 387).
6. Prova ghi lại thời điểm ký, mỗi lần xem chi tiết và mỗi lần tải tệp. NDA giúp răn đe và truy vết, không chặn tuyệt đối việc rò rỉ.
{{if .ExtraTerms}}
Phạm vi bảo mật bổ sung:
{{.ExtraTerms}}
{{end}}
```

- [ ] **Step 2: Viết test (đỏ)**

```go
func TestRenderNDA_SameJob_SameHash(t *testing.T)            // render 2 lần → cùng text, cùng hash; len(hash)==32
func TestRenderNDA_RequiredClauses_Present(t *testing.T)
// text chứa: job ID, "5.000.000 đồng", "phạt vi phạm và bồi thường thiệt hại", "Điều 418", "Điều 387",
// "nda-v1", "BẢN DEMO", "NDA giúp răn đe và truy vết, không chặn tuyệt đối việc rò rỉ."; không chứa "\r";
// không dòng nào kết thúc bằng " " hoặc "\t"; kết thúc bằng đúng một "\n"
func TestRenderNDA_CRLFAndTrailingSpaces_SameHash(t *testing.T)
// ExtraTerms "Không chia sẻ mã nguồn.  \r\nKhông đăng ảnh." và "Không chia sẻ mã nguồn.\nKhông đăng ảnh." → cùng hash
func TestRenderNDA_TitleChange_SameHash(t *testing.T)        // Q3: đổi Title/Description/Summary → hash không đổi
func TestFormatVND_Bounds(t *testing.T)                      // 100000 → "100.000 đồng"; 2000000000 → "2.000.000.000 đồng"
func TestValidatePublish_NDARules(t *testing.T)              // dạng bảng:
//   nda, summary "" → fields["summary"]="required"
//   nda, summary 301 ký tự → "at most 300 characters"
//   nda, penalty 0 → fields["nda_penalty_vnd"] (Q2); 99_999 và 2_000_000_001 → "must be between 100000 and 2000000000"
//   extra terms 2001 ký tự → fields["nda_extra_terms"]; summary chứa "\x00" → "contains control characters"
//   visibility "secret" → fields["visibility"]="must be one of: public, anonymous, nda"
//   public với mọi trường NDA rỗng → không lỗi
func TestJob_CreateDraft_EmptyVisibility_Public(t *testing.T)            // integration: Visibility "" → lưu "public"
func TestJob_PublicJob_NDAFieldsCleared(t *testing.T)                     // public có gửi penalty/extra terms → lưu 0/""; NDAHash nil sau publish
func TestJob_PublishNDA_HashAndTemplateSet(t *testing.T)
// publish job nda → NDATemplate "nda-v1", NDAHash == RenderNDA(job) hash; publish lần 2 → NDAHash không đổi
func TestJob_UpdateOpenNDA_SameNDAFields_OK(t *testing.T)                 // Review Focus 1: đổi Title, giữ trường NDA → 200, NDAHash không đổi
func TestJob_UpdateOpenNDA_ChangedNDAField_ValidationError(t *testing.T)
// dạng bảng, job đang open: đổi penalty → fields["nda_penalty_vnd"]; đổi extra terms → fields["nda_extra_terms"];
// đổi visibility nda→public và public→nda → fields["visibility"]; message "cannot change after publish"
func TestJob_UpdateDraftNDA_FieldsEditable(t *testing.T)                  // job còn draft thì đổi mọi trường NDA được
```

Thêm helper `ndaInput(tag string) JobInput` vào `job_integration_test.go`: `validInput(tag)` cộng `Visibility "nda"`, `Summary "Thiết kế lại trang bán hàng cho một thương hiệu cà phê"`, `NDAPenaltyVND 5_000_000`, `NDAExtraTerms "Không đăng ảnh thiết kế lên portfolio."`.

- [ ] **Step 3: Chạy test, xác nhận đỏ.** Run: `go test ./internal/usecase/ -run 'NDA|FormatVND|Visibility|PublicJob' -v`. Expected: FAIL (biên dịch lỗi).

- [ ] **Step 4: Cài đặt**
  - `tidy`: `Visibility` rỗng thành `"public"`; trim `Summary`; `NDAExtraTerms = strings.TrimRight(canonicalText(...), "\n")`.
  - `validate`: `c.enum("visibility", ...)` với `visibilities = []string{"public","anonymous","nda"}`; `c.text("summary", …, 0, 300)` (bắt buộc khi publish và `nda`); `c.amount("nda_penalty_vnd", …)` chỉ khi `nda` (publish thì cần ≥ 100.000); `c.text("nda_extra_terms", …, 0, 2000)`.
  - `applyInput`: chép bốn trường; `visibility != nda` thì xoá `NDAPenaltyVND`/`NDAExtraTerms`. `inputOf` trả lại đủ bốn trường.
  - `Update` khi `statusOpen`: so `visibility`, `nda_penalty_vnd`, `nda_extra_terms` cũ với mới **trước** `applyInput`; lệch thì trả `ValidationError` "cannot change after publish".
  - `Publish`: job `nda` thì gán `NDATemplate = ndaTemplateV1` và `NDAHash` từ `RenderNDA`, ngay trước `SaveJob`.

- [ ] **Step 5: Chạy toàn bộ `go test ./...`, xác nhận xanh** (test cũ của validate/job vẫn xanh vì `Visibility` rỗng thành `public`).

- [ ] **Step 6: Commit** `feat(job-service): NDA template, NDA field rules and hash at publish`

---

### Task 3: Cổng đọc `readAccess` (ma trận quyền), che chi tiết, chặn tải

**Files:**
- Create: `internal/usecase/access.go`, `internal/usecase/access_integration_test.go`
- Modify: `internal/usecase/job_usecase.go` (`Get`, `ListOpen`, `views`, xoá `canRead`), `internal/usecase/attachment_usecase.go` (`Content`), `internal/usecase/errors.go`

**Interfaces:**
- Consumes: `Store.HasNDAAcceptance` (Task 1), `Job.Visibility`/`NDAHash` (Task 2).
- Produces:
  ```go
  type Access int
  const (
      AccessNone    Access = iota // 404
      AccessSummary               // job nda chưa ký: chỉ phần công khai
      AccessFull                  // mọi thứ người ngoài được xem (file clean)
      AccessOwner                 // chủ job: mọi file chưa xoá
  )
  // owner → Owner; moderator → Full; status != open → None; visibility != nda → Full;
  // v == nil → Summary; có dòng nda_acceptances khớp j.NDAHash → Full; còn lại → Summary
  func readAccess(ctx context.Context, s *repository.Store, j *entity.Job, v *Viewer) (Access, error)
  // bản sao của jv: Description "", Deliverables [], TargetAudience "", FigmaURL "", Attachments [], Access "summary"
  func summaryView(jv JobView) JobView
  // JobView thêm: Access string `json:"access"` // "full" | "summary"; views() gán "full"
  var ErrNDARequired = errors.New("nda not accepted")
  ```

- [ ] **Step 1: Viết test (đỏ)**

```go
func TestReadAccess_VisibilityViewerMatrix_ExpectedLevel(t *testing.T)
// dạng bảng 3 mức × 6 người xem trên job open. "Đã ký" = chèn dòng khớp NDAHash; "NDA cũ" = chèn dòng với hash khác.
//                 public  anonymous  nda
// khách (nil)     Full    Full       Summary
// đã đăng nhập    Full    Full       Summary
// đã ký NDA       Full    Full       Full
// NDA cũ          Full    Full       Summary
// chủ job         Owner   Owner      Owner
// moderator       Full    Full       Full
func TestReadAccess_DraftOrClosed_NoneForStrangers(t *testing.T) // draft và closed: khách, freelancer đã ký → None; chủ, moderator không đổi
func TestJob_Get_NDAUnsigned_SummaryOnly(t *testing.T)
// có 1 file clean; khách và freelancer chưa ký: Access "summary", Description "", Deliverables rỗng, FigmaURL "",
// Attachments rỗng; Title, Summary, Skills, BudgetMinVND, Deadline giữ nguyên
func TestJob_Get_NDASigned_FullWithCleanFiles(t *testing.T)  // Access "full", Description đầy đủ, đúng 1 file clean
func TestJob_ListOpen_NDAJob_SummaryEvenWhenSigned(t *testing.T) // Q6: item của job nda luôn là summary, item của job public là full
func TestAttachment_Content_NDAUnsigned_NDARequired(t *testing.T)
// khách và freelancer chưa ký → errors.Is(err, ErrNDARequired); kể cả với attachment id không tồn tại (cổng job chạy trước)
func TestAttachment_Content_NDASigned_ReturnsBytes(t *testing.T)
```

Phần `Content` dùng `fakeBlob`/`fakeScanner` có sẵn ở `fakes_test.go`, như các test attachment hiện tại.

- [ ] **Step 2: Chạy test, xác nhận đỏ.** Run: `go test ./internal/usecase/ -run 'ReadAccess|NDAUnsigned|NDASigned|ListOpen_NDA' -v`. Expected: FAIL.

- [ ] **Step 3: Cài đặt**
  - `Get`: `None` thì `ErrNotFound`; `Summary` thì `summaryView`; còn lại `views(..., cleanOnly = access != AccessOwner)`.
  - `ListOpen`: sau `page`, item nào có `Visibility == "nda"` thì thay bằng `summaryView`. Thêm comment `ponytail:` theo Q6.
  - `Content`: kiểm `readAccess` **trước** khi tìm attachment (`None` thì `ErrNotFound`, `Summary` thì `ErrNDARequired`).
  - Xoá `canRead`; mọi chỗ gọi chuyển sang `readAccess`.

- [ ] **Step 4: Chạy `go test ./...`, xác nhận xanh** (`TestJob_StrangerReadsDraft_NotFound`, `TestJob_Get_AttachmentVisibility` vẫn xanh).

- [ ] **Step 5: Commit** `feat(job-service): one read gate for job visibility and NDA`

---

### Task 4: Ký NDA, ghi log truy cập, đọc log, proposal cần NDA

**Files:**
- Create: `internal/usecase/nda_usecase.go`, `internal/usecase/nda_integration_test.go`
- Modify: `internal/usecase/job_usecase.go` (`Get` ghi log), `internal/usecase/attachment_usecase.go` (`Content` ghi log), `internal/usecase/proposal_usecase.go` (`Submit`), `internal/usecase/viewer.go`, `internal/usecase/errors.go`

**Interfaces:**
- Consumes: `readAccess`, `RenderNDA`, các method Store của Task 1.
- Produces:
  ```go
  // Viewer thêm: IP string // từ X-Forwarded-For do gateway ghi; "" nếu không hợp lệ
  var ErrNDAChanged = errors.New("nda changed")

  type NDATerms struct {
      Text     string `json:"text"`
      Hash     string `json:"nda_hash"` // hex, 64 ký tự
      Template string `json:"template"`
      Accepted bool   `json:"accepted"`
  }
  // Ai đọc được job (readAccess != None) thì đọc được văn bản. Job không phải nda → ValidationError{"visibility": "job has no NDA"}.
  // Chủ job xem bản nháp: render từ trường hiện tại (để xem trước).
  func (u *JobUsecase) NDA(ctx context.Context, v *Viewer, jobID uuid.UUID) (*NDATerms, error)
  // Thứ tự kiểm: hex(hashHex) 32 byte, sai → ValidationError{"nda_hash": "must be 64 hex characters"};
  // !isFreelancer → ErrForbidden; readAccess(&v) None → ErrNotFound (đã gồm job draft/closed); chủ job → ErrOwnJob;
  // không phải nda → ValidationError{"visibility"}; hash != j.NDAHash → ErrNDAChanged.
  // userAgent cắt còn 512 rune. Gọi lại → trả dòng cũ (idempotent).
  func (u *JobUsecase) AcceptNDA(ctx context.Context, v Viewer, jobID uuid.UUID, hashHex, userAgent string) (*entity.NDAAcceptance, error)
  // Chủ job hoặc moderator; người khác → ErrNotFound. 50 dòng mỗi trang, dùng lại encodeCursor/decodeCursor.
  func (u *JobUsecase) AccessLog(ctx context.Context, v Viewer, jobID uuid.UUID, cursor string) (*Page[entity.AccessEntry], error)
  ```

- [ ] **Step 1: Viết test (đỏ)**

```go
func TestJob_NDA_SignedInFreelancer_TextAndHash(t *testing.T) // Hash == hex(j.NDAHash), Template "nda-v1", Accepted false
func TestJob_NDA_OwnerDraft_Preview(t *testing.T)             // chủ job, bản nháp nda → có Text; người ngoài với nháp → ErrNotFound
func TestJob_NDA_PublicJob_ValidationError(t *testing.T)
func TestJob_AcceptNDA_Valid_CreatedThenIdempotent(t *testing.T)
// lần 1 có AcceptedAt; lần 2 (đặt e.jobs.now muộn hơn 1 phút) trả AcceptedAt cũ; NDA(...).Accepted true;
// dòng DB có ip và user_agent đúng như đã truyền
func TestJob_AcceptNDA_MalformedHash_ValidationError(t *testing.T) // Review Focus 4: "", "xyz", 62 ký tự hex, 31 byte → fields["nda_hash"]
func TestJob_AcceptNDA_WrongHash_NDAChanged(t *testing.T)          // 64 số 0 → ErrNDAChanged
func TestJob_AcceptNDA_Rules(t *testing.T)
// dạng bảng: chủ job (BOTH) → ErrOwnJob; CLIENT → ErrForbidden; job public → ErrValidation;
// job closed → ErrNotFound (readAccess None); job draft của người khác → ErrNotFound
func TestJob_Get_NDASigned_LogsViewOncePerHour(t *testing.T)
// đặt e.jobs.now = t0: Get 2 lần → 1 dòng view_details; now = t0+61m → 2 dòng; dòng có ip của Viewer
func TestJob_Get_LogRules_OwnerAndPublicNotLogged(t *testing.T)    // chủ job xem job nda và freelancer xem job public → 0 dòng; moderator xem job nda → 1 dòng (Q5)
func TestAttachment_Content_NDASigned_LogsDownload(t *testing.T)   // mỗi lần tải 1 dòng download, attachment_id và content_hash đúng
func TestJob_AccessLog_OwnerAndModeratorOnly_NewestFirst(t *testing.T) // freelancer → ErrNotFound; chủ job → download trước view_details
func TestProposal_Submit_NDAUnsigned_NDARequired(t *testing.T)     // chưa ký → ErrNDARequired; ký xong → nộp thành công
```

- [ ] **Step 2: Chạy test, xác nhận đỏ.**

- [ ] **Step 3: Cài đặt**
  - `Get`: với job `nda`, `AccessFull` và `v` không phải chủ job thì gọi `LogAccess(view_details, dedupe 1h)` **trước khi trả**. Lỗi ghi log thì trả lỗi đã wrap (Q5, fail-closed).
  - `Content`: tương tự, ghi `download` (không dedupe) sau khi giải mã xong, trước khi trả bytes.
  - `Submit`: thêm kiểm `HasNDAAcceptance` sau bước kiểm trạng thái.

- [ ] **Step 4: Chạy `go test ./...` rồi kiểm độ phủ**

Run: `go test ./internal/usecase/ -cover`
Expected: PASS, `coverage: ≥ 80.0% of statements`.

- [ ] **Step 5: Commit** `feat(job-service): NDA acceptance, access log and NDA-gated proposals`

---

### Task 5: Handler, che `client_id`, route mới; test gateway

**Files:**
- Modify: `services/job-service/internal/handler/handler.go`, `internal/handler/handler_test.go`, `services/api-gateway/internal/proxy/proxy_test.go`

**Interfaces:**
- Consumes: `JobUsecase.NDA`, `AcceptNDA`, `AccessLog`, `ErrNDARequired`, `ErrNDAChanged`, `Viewer.IP`.
- Produces (HTTP, dưới `/api/v1`):
  - `GET /jobs/:id/nda` (requireIdentity, read) → 200 `NDATerms`
  - `POST /jobs/:id/nda/accept {nda_hash}` (requireIdentity, `rateLimit("nda", 10, time.Minute)`) → 201 `NDAAcceptance`
  - `GET /jobs/:id/access-log?cursor=` (requireIdentity, read) → 200 `{items, next_cursor}`
  - `jobView` thêm `Access string json:"access"`; `publicJob` thêm `ClientID *struct{} json:"client_id,omitempty"`
  - `jobRequest` thêm, đúng thứ tự của `JobInput`: `Visibility string json:"visibility"`, `Summary string json:"summary"`, `NDAExtraTerms string json:"nda_extra_terms"`, `NDAPenaltyVND int64 json:"nda_penalty_vnd"`

- [ ] **Step 1: Viết test (đỏ)**

```go
func TestJobView_ClientIDOnlyForOwnerAndModerator(t *testing.T)
// mở rộng bảng của TestJobView_FlagsOnlyForOwnerAndModerator: JSON của khách / freelancer / client khác
// KHÔNG có key "client_id"; chủ job / moderator / admin có, giá trị đúng
func TestRoutes_NDAAndAccessLog_RequireIdentity(t *testing.T) // không header ký: GET nda, POST nda/accept, GET access-log → 401
func TestFail_NDAErrors_Mapped(t *testing.T)                  // ErrNDARequired → 403 NDA_REQUIRED; ErrNDAChanged → 409 NDA_CHANGED
func TestViewerOf_ForwardedFor_IPSet(t *testing.T)            // XFF "203.0.113.7, 10.0.0.1" → IP "203.0.113.7"; XFF "not-an-ip" → ""
```

Thêm vào bảng `TestRegister_JobRoutes_ForwardToJobService` của gateway:

```go
{"GET", "/api/v1/jobs/7c0a/nda", false, 401, ""},
{"GET", "/api/v1/jobs/7c0a/nda", true, 200, "job"},
{"POST", "/api/v1/jobs/7c0a/nda/accept", false, 401, ""},
{"POST", "/api/v1/jobs/7c0a/nda/accept", true, 200, "job"},
{"GET", "/api/v1/jobs/7c0a/access-log", false, 401, ""},
{"GET", "/api/v1/jobs/7c0a/access-log", true, 200, "job"},
```

- [ ] **Step 2: Chạy test, xác nhận đỏ** (handler). Bảng gateway nhiều khả năng **xanh ngay**, vì `/jobs/*` đã `RequireAuth`. Nếu xanh thì đó là bằng chứng cho Kiến trúc, không phải lỗi.

- [ ] **Step 3: Cài đặt.** `viewerOf` gán `IP` bằng `netip.ParseAddr(clientIP(c))`, không hợp lệ thì `""`. `acceptNDA` truyền `c.Get(fiber.HeaderUserAgent)`.

- [ ] **Step 4: Chạy `go test ./...` cho job-service và api-gateway, xác nhận xanh; `go vet ./...` sạch.**

- [ ] **Step 5: Commit** `feat(job-service): NDA and access-log routes, hide client_id from strangers` (cộng `test(api-gateway): NDA and access-log routes need a token`)

---

### Task 6: Web — kiểu dữ liệu, validate, hook

**Files:**
- Modify: `apps/web/lib/jobs.ts`, `apps/web/lib/jobs.test.ts`, `apps/web/lib/jobDraft.test.ts`; khởi tạo trường mới trong `initialWizard` của `ClientPostJobView.tsx`

**Interfaces:**
- Produces:
  ```ts
  export type JobVisibility = 'public' | 'anonymous' | 'nda';
  // Job: client_id?: string (người ngoài không có); visibility; summary; nda_penalty_vnd; nda_extra_terms; nda_template
  // JobView: access: 'full' | 'summary'
  export interface NdaTerms { text: string; nda_hash: string; template: string; accepted: boolean }
  export interface AccessEntry { id: string; job_id: string; account_id: string; attachment_id: string | null; action: 'view_details' | 'download'; at: string }
  // WizardState thêm: visibility: JobVisibility; summary: string; ndaPenalty: string; ndaExtraTerms: string
  export const NDA_DISCLAIMER: [vn: string, en: string];
  export const MAX_SUMMARY = 300;
  export const MAX_NDA_TERMS = 2000;
  // jobKeys.nda(id) = ['jobs','nda',id]; jobKeys.accessLog(id) = ['jobs','access-log',id]
  export function useJobNda(id: string | undefined, enabled: boolean): UseQueryResult<NdaTerms>;
  export function useAccessLog(id: string | undefined): UseQueryResult<Page<AccessEntry>>; // chỉ trang đầu
  // useJobMutations() thêm acceptNda: mutationFn ({ jobId, ndaHash }); onSuccess invalidate jobKeys.detail(jobId) và jobKeys.nda(jobId)
  ```

- [ ] **Step 1: Viết test (đỏ)** trong `jobs.test.ts`:
  - `validateStep(1)` với `visibility 'nda'`: `summary` rỗng có lỗi `summary`; 301 ký tự có lỗi; `ndaPenalty` rỗng, `'99.999'`, `'2.000.000.001'` có lỗi `nda_penalty_vnd`; `ndaExtraTerms` 2001 ký tự có lỗi. `visibility 'public'` với trường NDA rỗng thì không lỗi.
  - `toJobInput`: `nda` thì gửi `visibility`, `summary`, `nda_penalty_vnd` (số), `nda_extra_terms`; `public` thì `nda_penalty_vnd: 0`, `nda_extra_terms: ''`.
  - `NDA_DISCLAIMER[0]` đúng nguyên văn câu bắt buộc.

  Trong `jobDraft.test.ts`: nháp `v: 1` cũ không có `visibility`/`summary`, nạp với `base` có `visibility: 'public'`, phải ra `visibility === 'public'` và giữ nguyên `title` (Review Focus 3).

- [ ] **Step 2: Chạy test, xác nhận đỏ.** Run: `cd apps/web && npx vitest run lib/jobs.test.ts lib/jobDraft.test.ts`. Expected: FAIL.

- [ ] **Step 3: Cài đặt.** Mock trong các file test component đang dựng `Job` đầy đủ (`client_id: 'c1'`, …): thêm `visibility: 'public', summary: '', nda_penalty_vnd: 0, nda_extra_terms: '', nda_template: ''` và `access: 'full'`, để `npm run typecheck` sạch.

- [ ] **Step 4: Chạy `npx vitest run`, `npm run typecheck`, `npm run lint`; xác nhận xanh** (141 test cũ cộng test mới; lint 0 lỗi).

- [ ] **Step 5: Commit** `feat(web): job visibility and NDA types, validation and hooks`

---

### Task 7: Web — wizard bước 1: chọn hiển thị và NDA

**Files:**
- Modify: `apps/web/app/components/client/ClientPostJobView.tsx`, `ClientPostJobView.test.tsx`

**Interfaces:**
- Consumes: `WizardState` mới, `useJobNda`, `NDA_DISCLAIMER`, `MoneyInput`, `saveJob()` có sẵn trong wizard.
- Produces: `FIELD_STEP` thêm `visibility`, `summary`, `nda_penalty_vnd`, `nda_extra_terms` → bước 1.

- [ ] **Step 1: Viết test (đỏ)** trong `ClientPostJobView.test.tsx`:
  - Bước 1 có nhóm radio "Hiển thị" với ba lựa chọn: "Công khai", "Ẩn danh", "Bảo mật (NDA)". Mặc định là "Công khai".
  - Chọn "Ẩn danh" thì hiện câu "Khi ký hợp đồng, hai bên sẽ thấy tên và địa chỉ của nhau."
  - Chọn "Bảo mật (NDA)" thì hiện ô "Tóm tắt công khai" (bộ đếm `/300`), ô "Mức phạt vi phạm (VND)" (MoneyInput), ô "Phạm vi bảo mật bổ sung", và câu `NDA_DISCLAIMER`.
  - Bấm "Tiếp" khi NDA thiếu tóm tắt thì không sang bước 2 và hiện lỗi ở ô tóm tắt.
  - Bấm "Xem trước NDA" thì gọi `saveJob` (mock `update.mutateAsync`), rồi modal hiện `text` lấy từ mock `useJobNda`.
  - Server trả 400 `fields.nda_penalty_vnd` khi publish thì wizard nhảy về bước 1 (theo `FIELD_STEP`).
  - Job `open` có `visibility: 'nda'` (sửa job đã đăng) thì radio và ba ô NDA bị `disabled`, kèm chú thích "Không đổi được sau khi đăng".

- [ ] **Step 2: Chạy test, xác nhận đỏ.** Run: `npx vitest run app/components/client/ClientPostJobView.test.tsx`

- [ ] **Step 3: Cài đặt.** Làm theo layout bước 1 hiện có; chuỗi song ngữ qua `t`/`isVN`.

- [ ] **Step 4: Chạy lại file test cùng `npm run typecheck`; xác nhận xanh.**

- [ ] **Step 5: Commit** `feat(web): visibility and NDA fields in the post-job wizard`

---

### Task 8: Web — freelancer: nhãn NDA, thẻ và modal ký

**Files:**
- Create: `apps/web/app/components/freelancer/NdaGate.tsx`, `NdaGate.test.tsx`
- Modify: `FreelancerApplyJobView.tsx`, `FreelancerApplyJobView.test.tsx`, `FreelancerJobListView.tsx`, `FreelancerJobListView.test.tsx`

**Interfaces:**
- Consumes: `useJob`, `useJobNda`, `useJobMutations().acceptNda`, `ApiError` (`lib/api`).
- Produces: `export default function NdaGate({ lang, view }: { lang: Lang; view: JobView })`. `FreelancerApplyJobView` dùng `const { data: detail } = useJob(view.access === 'summary' ? view.job.id : undefined)` và render từ `detail ?? view`.

- [ ] **Step 1: Viết test (đỏ)**
  - `NdaGate.test.tsx`:
    - Hiện tiêu đề "Ký NDA để xem chi tiết", `summary` của job và nút "Đọc và ký NDA".
    - Bấm nút thì modal hiện `text` của NDA. Ô "Tôi đã đọc và đồng ý NDA này" **chưa tick**, nút "Ký NDA" `disabled`.
    - Tick rồi bấm "Ký NDA" thì `acceptNda` được gọi với `{ jobId: 'j1', ndaHash: <hash từ terms> }`.
    - Lỗi `ApiError` 409 `NDA_CHANGED` thì gọi `refetch` của terms và hiện "NDA vừa thay đổi, vui lòng đọc lại."
    - `useJobNda` lỗi 401 thì hiện "Đăng nhập để ký NDA" (Review Focus 5).
    - Modal có câu `NDA_DISCLAIMER`.
  - `FreelancerApplyJobView.test.tsx`:
    - `access: 'summary'` thì có `NdaGate`; **không** có mô tả, khối "Tài liệu của client", link Figma hay form ứng tuyển.
    - Mock `useJob` trả `access: 'full'` thì hiện mô tả và form như cũ.
  - `FreelancerJobListView.test.tsx`: job `visibility: 'nda'` có nhãn "Bảo mật (NDA)", hiện `summary` thay mô tả; job `public` không có nhãn.

- [ ] **Step 2: Chạy test, xác nhận đỏ.**

- [ ] **Step 3: Cài đặt.**

- [ ] **Step 4: Chạy `npx vitest run` cùng `npm run typecheck`; xác nhận xanh.**

- [ ] **Step 5: Commit** `feat(web): NDA gate on confidential job details`

---

### Task 9: Web — client: "Ai đã xem / tải"

**Files:**
- Create: `apps/web/app/components/client/JobAccessLogPanel.tsx`, `JobAccessLogPanel.test.tsx`
- Modify: `ClientManageJobs.tsx`, `ClientManageJobs.test.tsx`

**Interfaces:**
- Consumes: `useAccessLog`, `JobView.attachments` (tra tên file theo `attachment_id`).
- Produces: `export default function JobAccessLogPanel({ lang, view, onClose }: { lang: Lang; view: JobView; onClose: () => void })`. Panel mở ra như `JobApplicantsPanel` (có `trigger` để trả focus về nút khi đóng).

- [ ] **Step 1: Viết test (đỏ)**
  - Mỗi dòng hiện 8 ký tự đầu của `account_id`, nhãn "Xem chi tiết" hoặc "Tải tệp <filename>", và thời điểm theo `vi-VN`.
  - Thứ tự đúng như API trả về (mới nhất trước).
  - Danh sách rỗng thì hiện "Chưa ai mở tài liệu của job này."
  - Không có cột IP.
  - `ClientManageJobs`: chỉ job `visibility: 'nda'` có nút "Ai đã xem / tải"; bấm nút thì mở panel.

- [ ] **Step 2: Chạy test, xác nhận đỏ.**

- [ ] **Step 3: Cài đặt.** Thêm comment `ponytail:` rằng panel chỉ hiện trang đầu (50 dòng) và có thể thêm "Xem thêm" bằng `next_cursor`.

- [ ] **Step 4: Chạy `npx vitest run`, `npm run typecheck`, `npm run lint`; xác nhận xanh.**

- [ ] **Step 5: Commit** `feat(web): who viewed or downloaded a confidential job`

---

### Task 10: E2E trên `p3e2e` + regression

**Files:**
- Modify: `services/asset-service/test/e2e/e2e_job.py`, `services/asset-service/test/e2e/README.md` (dòng `e2e_job.py`: mô tả và số assert)

**Interfaces:**
- Consumes: mọi route của Task 5. Dùng lại tài khoản sẵn có trong script (`client`, `freelancer`, `both`, `mod`), không đăng ký thêm (register giới hạn 5/giờ/IP).

- [ ] **Step 1: Viết assert mới (đỏ trên image cũ)**
  - **10e.** JSON `GET /jobs/:id` của khách và freelancer không có key `client_id`; của chủ job thì có.
  - **16a.** Client tạo nháp `nda` (summary, `nda_penalty_vnd` 5.000.000, `nda_extra_terms` có `"\r\n"`), thêm 1 PNG sạch, publish → 200, `visibility == "nda"`, `nda_template == "nda-v1"`.
  - **16b.** Khách `GET /jobs/:id` → `access == "summary"`, `description == ""`, `attachments == []`, không có `client_id`. Item trong `GET /jobs` cũng vậy.
  - **16c.** Khách `GET /jobs/:id/nda` → 401. Freelancer → 200, `text` chứa "phạt vi phạm và bồi thường thiệt hại" và **không** chứa `"\r"`, `nda_hash` dài 64 ký tự hex, `accepted == false`.
  - **16d.** Freelancer chưa ký: ứng tuyển → 403 `NDA_REQUIRED`; tải PNG → 403 `NDA_REQUIRED`.
  - **16e.** Ký với hash `"0"*64` → 409 `NDA_CHANGED`; với `"xyz"` → 400 `VALIDATION_ERROR` có `fields.nda_hash`.
  - **16f.** Chủ job ký → 403 `OWN_JOB`.
  - **16g.** Freelancer ký đúng hash → 201; ký lần nữa → 201 với cùng `accepted_at`; `GET /nda` → `accepted == true`.
  - **16h.** Freelancer `GET /jobs/:id` hai lần → `access == "full"`, mô tả đầy đủ, 1 file. Tải PNG → 200, đúng byte.
  - **16i.** Freelancer ứng tuyển → 201.
  - **16j.** Chủ job `PUT` nguyên body cũ, chỉ đổi `title` → 200. Đổi `nda_penalty_vnd` → 400 `fields.nda_penalty_vnd`.
  - **16k.** Chủ job `GET /jobs/:id/access-log` → đúng 1 `view_details` (dù GET 2 lần) và 1 `download` có `attachment_id`, không có key `ip`. Freelancer gọi → 404.
  - **16l.** `psql`: `DELETE FROM job.access_log WHERE job_id=…` không xoá được dòng nào (đếm trước và sau bằng nhau). `nda_acceptances` của freelancer có `ip` và `user_agent` khác rỗng.
  - **16m.** `both` (chưa ký) `GET /jobs/:id` → `summary`. `GET /jobs` với token của freelancer đã ký vẫn trả item `summary` (Q6).
  - Dọn dẹp: thêm job NDA vào vòng `close` ở cuối script.

- [ ] **Step 2: Build lại `job-service`, chạy migration, khởi động lại** (README E2E bước 1, 2, 4; chỉ build `job-service`, từng image một)

```bash
docker compose $F build job-service
# migration: vòng for ở README bước 2 (job-service lên version 3)
docker compose $F up -d --no-build job-service api-gateway
```

- [ ] **Step 3: Chạy E2E, xác nhận xanh hai lần liên tiếp**

Run: `cd services/asset-service/test/e2e && python e2e_job.py && python e2e_job.py`
Expected: `N/N passed` cả hai lần (34 assert cũ cộng 10e và 16a–16m).

- [ ] **Step 4: Regression các E2E dùng chung gateway:** `python e2e_dispute.py` (137/137) và `python e2e_escrow.py` (80/80). P0 không sửa hai module này; chạy để chắc gateway và stack vẫn ổn.

- [ ] **Step 5: Commit** `test(job-service): E2E for NDA jobs, access log and hidden client_id`

---

### Task 11: Demo/UAT thủ công, tài liệu, checkpoint P0

**Files:**
- Create: `docs/decisions/012-job-confidentiality.md` (ghi Q1–Q9 và phần dời sang P1; trạng thái Accepted sau khi owner duyệt)
- Modify: `services/job-service/HANDOVER.md` (trạng thái; nguyên tắc 4–5 về `readAccess` và NDA; bản đồ code; API; kết quả test; trần `ponytail:` mới), dòng "Trạng thái" của spec

- [ ] **Step 1: Chạy kịch bản UAT ở Phụ lục A** trên stack dev (`make up` + `make seed-demo` + web `npm run dev`). Ghi Đạt/Không đạt từng bước vào bảng "Kết quả UAT" của HANDOVER, kèm ngày và người chạy.
- [ ] **Step 2: Cập nhật HANDOVER, viết ADR-012**, chạy `graphify update .`.
- [ ] **Step 3: Chạy đủ bộ kiểm tra một lần cuối:**
  - `go test ./...` (job-service, api-gateway) trong docker
  - `npx vitest run`, `npm run typecheck`, `npm run lint`
  - `e2e_job.py`

  Dán số liệu thật vào HANDOVER §5a.
- [ ] **Step 4: Commit** `docs(job-service): P0 confidential jobs handover, ADR-012, UAT results`
- [ ] **Step 5: CHECKPOINT P0, owner duyệt** (spec §12: "Ma trận canRead xanh; demo job NDA"). Chỉ viết plan P1 sau khi owner duyệt.

---

## Phụ lục A — Kịch bản demo/UAT thủ công (P0)

**Môi trường:**
- Stack dev: `make up`, `make seed-demo`, rồi chạy web `cd apps/web && npm run dev`.
- Đăng nhập: Privy với email thật, không dùng mật khẩu (sửa 10/11/2026; `demo.*@example.com` không đăng nhập web được). Dùng 1 client (A), 2 freelancer (F1, F2), mỗi vai một email thật, và 1 cửa sổ ẩn danh chưa đăng nhập (G).
- Moderator: thêm role theo [docs/rbac.md](../../rbac.md) rồi đăng nhập lại.

| # | Ai | Thao tác | Kết quả mong đợi |
|---|---|---|---|
| U1 | A | Đăng job, bước 1 chọn "Bảo mật (NDA)" | Hiện ô Tóm tắt (/300), Mức phạt, Phạm vi bổ sung, và câu "NDA giúp răn đe và truy vết, không chặn tuyệt đối việc rò rỉ." |
| U2 | A | Bỏ trống tóm tắt, bấm Tiếp | Không sang bước 2, ô tóm tắt báo lỗi |
| U3 | A | Điền đủ, bấm "Xem trước NDA" | Modal hiện văn bản có nhãn "BẢN DEMO", mức phạt định dạng "5.000.000 đồng" và phạm vi bổ sung |
| U4 | A | Tải 1 file PDF, đi hết wizard, Đăng | Đăng thành công; trong "Quản lý job", job có nút "Ai đã xem / tải" |
| U5 | G | Mở bảng job, tìm job vừa đăng | Thẻ có nhãn "Bảo mật (NDA)", chỉ hiện tóm tắt, không có mô tả hay tệp |
| U6 | G | Mở chi tiết, bấm "Đọc và ký NDA" | Nhắc đăng nhập, không văng lỗi |
| U7 | F1 | Mở chi tiết job | Thấy thẻ "Ký NDA để xem chi tiết", không có form ứng tuyển |
| U8 | F1 | Mở modal, chưa tick | Nút "Ký NDA" bị khoá |
| U9 | F1 | Tick, bấm "Ký NDA" | Trang tải lại phần chi tiết: mô tả, tệp PDF, form ứng tuyển |
| U10 | F1 | Tải PDF, mở chi tiết thêm 2 lần, ứng tuyển | Tải đúng file; ứng tuyển thành công |
| U11 | F2 | Mở cùng job | Vẫn chỉ thấy tóm tắt (chưa ký) |
| U12 | A | Mở "Ai đã xem / tải" | Thấy F1: đúng 1 dòng "Xem chi tiết" và 1 dòng "Tải tệp …pdf", mới nhất trước, không có IP |
| U13 | A | Sửa job: đổi tiêu đề, Lưu | Lưu được; ba trường visibility, mức phạt, phạm vi bổ sung bị khoá; tóm tắt vẫn sửa được; có chú thích "Không đổi được sau khi đăng" |
| U14 | F1 | DevTools → Network, xem JSON của `GET /api/v1/jobs/:id` | Không có `client_id` |
| U15 | A | Đăng một job "Ẩn danh" | Có câu "Khi ký hợp đồng, hai bên sẽ thấy tên và địa chỉ của nhau."; G đọc được đầy đủ như job công khai (Q9) |

Không đạt bước nào thì mở `fix/*` và viết test tái hiện trước khi sửa (superpowers:systematic-debugging).
