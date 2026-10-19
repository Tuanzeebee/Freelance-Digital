# S2 — NDA linh hoạt + phiên bản NDA: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (hoặc subagent-driven-development nếu owner chọn). Các bước dùng checkbox (`- [ ]`). **Dừng lại cho owner duyệt plan trước khi code.**

**Goal:** thêm chế độ NDA theo mẫu ngành (sửa được từng điều) và chế độ upload PDF. NDA được xem trước như một trang văn bản A4. Mỗi lần đổi NDA tạo một phiên bản mới, có xác nhận rõ ràng của client, và freelancer phải ký lại. Chữ ký và hash `nda-v1` cũ giữ nguyên giá trị.

**Architecture:**
- job-service chụp NDA thành các hàng append-only trong `job.nda_versions`. `jobs.nda_hash` luôn là hash hiện hành. Mọi lần ký đều trỏ khoá ngoại tới đúng phiên bản.
- Web dựng trang A4 từ các `articles` có cấu trúc. File PDF được hiển thị bằng `pdfjs-dist`.

**Tech stack:** Go 1.26 + Fiber + pgx + golang-migrate · Next.js 14 + React Query + Vitest · `pdfjs-dist` (dependency mới, đã được owner duyệt ở D4; ghim một phiên bản chính xác có tuổi ≥ 2 tuần).

**Spec:** [docs/superpowers/specs/2026-10-19-s2-nda-linh-hoat-design.md](../specs/2026-10-19-s2-nda-linh-hoat-design.md). Plan này cộng thêm 5 kiểm tra owner yêu cầu ngày 19/10 (mục C0). Chỗ nào plan khác spec thì theo plan, vì plan mới hơn và là ý của owner. Các chỗ khác được liệt kê ở mục "Thay đổi so với spec".

## Global Constraints

- Đọc `services/job-service/HANDOVER.md` trước khi sửa; rule 15–22 (P0) vẫn áp dụng.
- Không đổi một byte nào của `templates/nda-v1.txt` hay cách render v1. Golden test của P0 phải pass mà không được sửa.
- Schema chỉ đổi qua migration 0005. Test integration chỉ chạy trên Postgres dùng một lần (`job-test-pg`), không bao giờ trên DB dev. E2E chỉ chạy trên `p3e2e`.
- Mọi lỗi được wrap kèm context. SQL chỉ dùng tham số. Route mới phải có rate limit.
- Bốn mẫu tiếng Việt mang nhãn **"BẢN DEMO: chưa được luật sư xem, không dùng cho giao dịch thật"** ngay trong văn bản đã hash. Phải qua luật sư xem trước khi dùng thật; ghi điều này vào ADR-014 và HANDOVER.
- Go test chạy trong docker `golang:1.26-alpine`, có `GOTOOLCHAIN=local`. Build lần lượt từng cái, không song song.
- Python ghi file bằng `newline=''`.

## C0. Năm kiểm tra của owner → nơi xử lý → test

| # | Kiểm tra | Thiết kế (task) | Test (tên) |
|---|---|---|---|
| C1 | Một người có thể ký nhiều lần trên một job, mỗi lần gắn đúng phiên bản và hash; chữ ký cũ vẫn hợp lệ với phiên bản 1 | PK của `nda_acceptances` là `(job_id, account_id, nda_hash)` nên đã cho phép nhiều chữ ký. 0005 thêm **khoá ngoại** `(job_id, nda_hash) → nda_versions(job_id, hash)`. Không thêm cột vào bảng append-only, nên không cần UPDATE. Trước khi thêm khoá ngoại, migration kiểm mọi chữ ký cũ đều có phiên bản (DO-block, sai thì RAISE). (T1) | `TestMigration0005_LegacySigner_KeepsAccessAndMapsToVersion1` · `TestAcceptance_TwoVersions_TwoRowsSameAccount` · `TestAcceptance_HashWithoutVersion_RejectedByFK` |
| C2 | Tạo phiên bản phải có xác nhận rõ ràng của client cho đúng nội dung mới; ghi lại người làm, thời điểm, phiên bản, hash | Làm theo hai bước. **(a)** `POST /jobs/:id/nda/versions/preview` không ghi gì, chỉ trả `{text\|file, hash, base_version}`. **(b)** `POST /jobs/:id/nda/versions` cần đủ `base_version`, `confirmed_hash` (hash client đã xem) và `confirm: true`; server render lại, hash khác thì trả 409 `NDA_CHANGED`. Phiên bản lưu `created_by`, `confirmed_at`, `confirmed_ip`, `confirmed_user_agent`, `version`, `hash`, `confirmation='explicit'`. **Publish cũng cần `nda_confirmed_hash`** khi job là NDA, để phiên bản 1 cũng có xác nhận. Phiên bản 1 được backfill cho job cũ ghi `confirmation='backfill_p0'`. (T3, T4) | `TestCreateNDAVersion_WithoutConfirm_400` · `…_ConfirmedHashMismatch_409NDAChanged` · `…_RecordsActorTimeIPVersionHash` · `TestPublish_NDAJobWithoutConfirmedHash_400` |
| C3 | Backend kiểm theo phiên bản hiện hành trên **mọi** endpoint nội dung bảo vệ, kể cả khi có request đồng thời; giữ quyền xem phiên bản đã ký và đề xuất đã nộp | Thêm repo `HasCurrentNDAAcceptance(job, account)`: một câu SQL so `a.nda_hash = j.nda_hash` **ngay lúc chạy**. Câu này thay cho việc so với hash đã đọc trước đó, trong `readAccess`, `ListOpen` và `Submit` (ở `Submit` dùng bản Tx, trong khoá `LockJob`). Tạo phiên bản giữ cùng khoá `LockJob`, nên nộp đề xuất và tạo phiên bản chạy tuần tự. Các endpoint được kiểm: `GET /jobs/:id`, `GET /jobs` (danh sách), nội dung đính kèm brief, nộp đề xuất. Đề xuất đã nộp vẫn đọc được qua `ListMine` và `ListForJob`. Người đã ký được đọc `?version=n` của các phiên bản họ đã ký. (T3, T4) | `TestProtectedEndpoints_AfterNewVersion_OldSignerGetsSummary403AndNDARequired` (bảng gồm 4 endpoint) · `TestConcurrent_VersionBumpVsGet_NeverFullOnNewVersionWithoutSignature` · `TestConcurrent_VersionBumpVsSubmit_Serialized` · `TestNDA_OldSigner_CanReadSignedVersionNotOthers` · `TestProposals_SubmittedBeforeBump_StillListed` |
| C4 | D7 khớp với chính sách audit: xem NDA không ghi log, nhưng **tải file NDA thì có log** | `access_log.action` có thêm `'download_nda'` (0005 đổi CHECK). `GET /jobs/:id/nda/file` ghi log **mỗi lần**, cho mọi người không phải owner, kể cả moderator và người chưa ký (`AccessSummary`), và **fail-closed** giống `logRead`. Log ghi `content_hash` = hash của file. `GET /nda` (văn bản) không ghi log. (T3) | `TestNDAFile_UnsignedReader_LoggedDownloadNDA` · `TestNDAFile_LogFails_NoBytes` · `TestNDAFile_Owner_NotLogged` · `TestNDAText_NotLogged` |
| C5 | Tạo phiên bản là atomic và chống request đồng thời; 0005 giữ hash cũ và hành vi ký/truy cập cũ | Một transaction duy nhất: `LockJob` (FOR UPDATE), kiểm `base_version = current`, insert `version = current + 1`, cập nhật các cột NDA của job và `nda_hash`. Có `UNIQUE (job_id, version)` và `UNIQUE (job_id, hash)` làm lưới an toàn: vi phạm thì trả 409. Nếu nội dung trùng một phiên bản cũ thì trả 409 `NDA_VERSION_EXISTS` kèm số phiên bản đó. Phía migration: backfill rồi kiểm `nda_versions.hash = jobs.nda_hash` cho mọi job, sai thì RAISE. (T1, T3) | `TestConcurrent_TwoVersionPosts_OneWinsOtherNDAChanged` · `TestCreateNDAVersion_SameAsOld_409VersionExists` · `TestMigration0005_Backfill_HashesEqualJobs` · `TestMigration0005_Down_RefusesWithVersionsAbove1` |

### Thay đổi so với spec

1. Thêm bước preview + `confirmed_hash` + `base_version` (C2), và publish job NDA cần `nda_confirmed_hash`. **Hệ quả:** web phải mở bản xem trước trước khi publish. E2E P0 (16a–16n) phải sửa để gửi hash.
2. Có khoá ngoại từ chữ ký tới phiên bản (C1).
3. Tải file NDA được ghi log `download_nda` (C4). Mục D7 trong spec chỉ còn áp dụng cho việc xem văn bản.
4. `HasCurrentNDAAcceptance` so hash trong SQL (C3).

## Review Focus

1. Một job `nda-v1` có cả `nda_extra_terms` lẫn chữ ký phải render lại ra **đúng byte** sau 0005, kể cả khi text có CRLF hoặc ký tự Unicode.
2. Client mở hai tab: tab 2 tạo phiên bản, sau đó tab 1 xác nhận nội dung cũ. Tab 1 phải nhận 409 `NDA_CHANGED` (do `base_version`), không được ghi đè.
3. File NDA đang `pending` vì ClamAV tắt: publish báo `NDA_FILE_SCANNING`; nút Đăng trên web bị khoá; có người đọc thì `rescan` chạy lại.
4. Gửi article khoá đã bị sửa, hoặc article có ký tự Cf, thì nhận 400 kèm tên field (`nda_articles[3].body`), không phải 500.
5. ID file NDA bị dùng ở route đính kèm thường thì trả 404; ID brief bị dùng ở `/nda/file` cũng trả 404. Không có đường nào mở brief cho người chưa ký.

---

### Task 1: Migration 0005 + repository

**Files:**
- Tạo `services/job-service/migrations/0005_nda_versions.{up,down}.sql`.
- Sửa `internal/repository/{store.go,nda.go,attachments.go}`.
- Tạo `internal/repository/nda_versions.go`.
- Sửa `internal/entity/job.go`.
- Test: `internal/repository/nda_versions_integration_test.go`.

**Interfaces (sinh ra):**
- `entity.NDAArticle{Title, Body string; Locked bool}`.
- `entity.NDAVersion{JobID; Version int; Mode, Template string; PenaltyVND *int64; ExtraTerms string; Articles []NDAArticle; FileID *uuid.UUID; Hash []byte; CreatedBy uuid.UUID; ConfirmedAt time.Time; ConfirmedIP, ConfirmedUA, Confirmation string}`.
- Thêm vào `Job`: `NDAMode string`, `NDAArticles []NDAArticle`, `NDAFileID *uuid.UUID`.
- Thêm vào `Attachment`: `Purpose string`.
- Repo:
  - `Tx.InsertNDAVersion(ctx, *NDAVersion) error`
  - `Tx.CurrentNDAVersion(ctx, jobID) (int, error)`
  - `Store.NDAVersion(ctx, jobID, version) (*NDAVersion, error)`
  - `Store.NDAVersionByHash(ctx, jobID, hash)`
  - `Store.SignedVersions(ctx, jobID, accountID) ([]int, error)`
  - `Store.HasCurrentNDAAcceptance(ctx, jobID, accountID) (bool, error)` và bản `Tx`.

**Nội dung 0005 up, theo thứ tự:**
1. Thêm cột vào `jobs`. Thêm `attachments.purpose`.
2. `CREATE TABLE job.nda_versions` với CHECK cho `mode`, `confirmation` (`explicit`/`backfill_p0`) và độ dài hash; hai ràng buộc UNIQUE; trigger append-only cho UPDATE, DELETE và TRUNCATE.
3. Backfill phiên bản 1 từ các job có `nda_hash`.
4. DO-block (C5) RAISE nếu có job nào mà `nda_versions.hash` khác `jobs.nda_hash`.
5. DO-block (C1) RAISE nếu có chữ ký không có phiên bản.
6. Thêm khoá ngoại từ acceptances tới phiên bản.
7. Đổi CHECK của `access_log.action` để thêm `download_nda`.

Bản down có guard giống 0003: từ chối nếu còn phiên bản > 1, còn job có `nda_mode`, còn file `purpose = 'nda'` hoặc còn log `download_nda`.

- [ ] Viết test integration trước:
  - `TestMigration0005_LegacySigner_KeepsAccessAndMapsToVersion1`: migrate lên 4, dùng SQL tạo job `nda-v1` có extra terms chứa CRLF và Unicode, kèm một chữ ký; migrate lên 5; kiểm `HasCurrentNDAAcceptance` là true, có phiên bản 1 với hash bằng `nda_hash` của job và `confirmation = backfill_p0`.
  - `TestMigration0005_Backfill_HashesEqualJobs`.
  - `TestMigration0005_Down_RefusesWithVersionsAbove1`: guard từ chối, sau đó `force 5` để khôi phục.
  - `TestAcceptance_TwoVersions_TwoRowsSameAccount`.
  - `TestAcceptance_HashWithoutVersion_RejectedByFK`.
  - `TestNDAVersions_AppendOnly_UpdateDeleteTruncate55000`.
  - `TestInsertNDAVersion_DuplicateVersionOrHash_UniqueViolation`.
  - `TestHasCurrentNDAAcceptance_ComparesInSQL`: ký phiên bản 1, đổi `nda_hash` của job sang hash phiên bản 2, kiểm kết quả là false mà không phải đọc lại job.
- [ ] Chạy `docker run --rm --network job-test -e TEST_DATABASE_URL=… golang:1.26-alpine go test ./internal/repository/ -run 'Migration0005|Acceptance|NDAVersion|HasCurrent' -v`, mong đợi FAIL. Sau đó implement, chạy lại, mong đợi PASS.
- [ ] Commit `feat(job-service): migration 0005 NDA versions, FK from acceptances, download_nda audit action`.

### Task 2: Mẫu NDA + render + kiểm articles

**Files:**
- Tạo `internal/usecase/templates/{general-v2,software-v1,game-v1,uiux-v1}.json`. Mỗi file có `{code, name, articles:[{title, body, locked}]}`; `locked` dùng cho điều phạt (chứa `{{.Penalty}}`) và điều Prova ghi log.
- Tạo `internal/usecase/templates/nda-frame-v2.txt`: phần đầu (Job ID, phiên bản, hai bên, nhãn BẢN DEMO) và phần cuối.
- Sửa `internal/usecase/nda.go`, `internal/usecase/validate.go`.

**Interfaces:**
- `NDATemplates() []NDATemplate` (đã sắp thứ tự).
- `RenderNDA(j *entity.Job) (text, hash, err)`, giữ nguyên chữ ký hàm:
  - `nda-v1` → đường render cũ, không đổi.
  - `mode = template` → khung v2 + articles.
  - `mode = file` → `text = ""`, `hash = content_hash` của file. Hàm nhận file qua tham số mới `RenderNDAWith(j, file *entity.Attachment)`; `RenderNDA` chỉ gọi tới đó với `nil` cho trường hợp không có file.
- `ValidateNDAArticles(template string, arts []NDAArticle) map[string]string`: điều khoá phải trùng từng byte với mẫu; ≤ 20 điều; tiêu đề ≤ 120, nội dung ≤ 3.000; không có ký tự Cf; không rỗng.

- [ ] Viết test trước:
  - `TestRenderNDA_V1_GoldenUnchanged`: test P0 giữ nguyên, **không được sửa**.
  - `TestRenderNDA_EachV2Template_Golden`: mỗi mẫu một hash golden.
  - `TestRenderNDA_V2_ContainsDemoLabelAndJobIDAndVersion`.
  - `TestValidateNDAArticles_LockedEdited_400`.
  - `…_TooMany`, `…_CfChar`, `…_Empty`.
  - `TestNDATemplates_AllMarkedDemoAndHaveLockedPenalty`.
- [ ] Chạy `go test ./internal/usecase/ -run 'RenderNDA|ValidateNDAArticles|NDATemplates'`: FAIL, implement, PASS.
- [ ] Soạn nội dung bốn mẫu bằng tiếng Việt: bảo mật mã nguồn và thông tin truy cập (software); GDD, asset và bản build chưa phát hành (game); file thiết kế, Figma, nghiên cứu người dùng và tài sản thương hiệu (UI/UX); điều khoản chung (general). Mẫu nào cũng có nhãn BẢN DEMO.
- [ ] Commit `feat(job-service): industry NDA templates with editable articles; nda-v1 untouched`.

### Task 3: Usecase — publish có xác nhận, phiên bản, file, quyền, audit

**Files:**
- Sửa `internal/usecase/{job_usecase.go,nda_usecase.go,attachment_usecase.go,access.go,proposal_usecase.go,errors.go}`.
- Test trong `internal/usecase/*_test.go`, dùng store thật trên Postgres dùng một lần, như P0.

**Interfaces:**
- `PreviewNDAVersion(ctx, v Viewer, jobID, in NDAInput) (*NDAPreview, error)`.
- `CreateNDAVersion(ctx, v Viewer, jobID, in NDAInput, baseVersion int, confirmedHash string, confirm bool, ua string) (*entity.NDAVersion, error)`.
- `Publish(ctx, v, id, confirmedHash string)`.
- `NDA(ctx, v, jobID, version int)`: `version = 0` nghĩa là phiên bản hiện hành.
- `NDAFile(ctx, v *Viewer, jobID uuid.UUID, version int) (*entity.Attachment, []byte, error)`.
- Lỗi mới: `ErrNDAFileScanning`, `ErrNDAFileRejected{Reason}`, `ErrNDAUnchanged`, `ErrNDAVersionExists{Version}`.

- [ ] Viết test trước, ứng với các mục trong C0:
  - **C2:** `TestPublish_NDAJobWithoutConfirmedHash_400`, `TestPublish_ConfirmedHashStale_409NDAChanged`, `TestCreateNDAVersion_WithoutConfirm_400`, `…_ConfirmedHashMismatch_409NDAChanged`, `…_RecordsActorTimeIPVersionHash`, `…_NotOwner_404`, `…_NotOpen_InvalidState`, `…_VisibilityChange_400`.
  - **C5:** `TestCreateNDAVersion_BaseVersionStale_409NDAChanged`, `…_SameAsCurrent_409Unchanged`, `…_SameAsOld_409VersionExists`, `TestConcurrent_TwoVersionPosts_OneWinsOtherNDAChanged` (hai goroutine, cùng `base_version`).
  - **C3:** `TestProtectedEndpoints_AfterNewVersion_OldSignerGetsSummary403AndNDARequired`, chạy bảng qua Get, ListOpen, nội dung đính kèm brief và Submit; `TestConcurrent_VersionBumpVsGet_NeverFullOnNewVersionWithoutSignature`, giữ transaction tạo phiên bản ở một barrier rồi Get trước và sau khi commit; `TestConcurrent_VersionBumpVsSubmit_Serialized`; `TestNDA_OldSigner_CanReadSignedVersionNotOthers`; `TestProposals_SubmittedBeforeBump_StillListed`; `TestAcceptNDA_ReturnsVersion`.
  - **File (checklist 5):** `TestPublish_FileMode_Pending_409Scanning`, `…_Rejected_422WithReason`, `…_Clean_OK_PenaltyNil`, `TestUploadNDA_NotPDF_400`, `TestUploadNDA_PDFWithJS_RejectedActiveContent`, `TestNDAFile_ScannerDown_StaysPendingThenRescan`.
  - **Phân tách (checklist 6):** `TestAttachmentContent_NDAPurpose_404`, `TestNDAFile_BriefID_404`, `TestNDAFile_UnsignedReader_200ButDetailsStillSummary`, `TestGet_ListsNoNDAPurposeAttachments`.
  - **C4:** `TestNDAFile_UnsignedReader_LoggedDownloadNDA`, `TestNDAFile_Moderator_Logged`, `TestNDAFile_Owner_NotLogged`, `TestNDAFile_LogFails_NoBytes`, `TestNDAText_NotLogged`.
  - **Hồi quy:** toàn bộ test P0 phải pass mà không sửa. Ngoại lệ duy nhất: các test publish job NDA phải gửi `confirmedHash`, và mỗi chỗ sửa đó được liệt kê trong commit.
- [ ] Implement: `readAccess`, `ListOpen` và `Submit` chuyển sang `HasCurrentNDAAcceptance`. `CreateNDAVersion` chạy trong `u.store.InTx`: `LockJob` → kiểm → `InsertNDAVersion` → `UpdateJobNDA`. `NDAFile` gọi `readable` (≥ Summary), lấy đúng file của phiên bản, ghi log `download_nda` (fail-closed), rồi trả byte.
- [ ] Chạy `go test ./internal/usecase/ -cover`: PASS, coverage usecase ≥ 80% (P0 đạt 93%).
- [ ] Commit `feat(job-service): confirmed NDA versions, file-mode NDA, current-version access checks, NDA download audit`.

### Task 4: Handler + gateway

**Files:**
- Sửa `internal/handler/handler.go`, `internal/handler/handler_test.go`, `services/api-gateway/internal/proxy/proxy_test.go`.
- Thêm route `GET /jobs/nda-templates`, khai báo trước `:id`.
- Thêm `GET /jobs/:id/nda?version=`, `GET /jobs/:id/nda/file?version=`, `POST /jobs/:id/nda/versions/preview` và `POST /jobs/:id/nda/versions`, mỗi route rate limit 10 lượt/phút.
- `POST …/publish` có thêm body `{nda_confirmed_hash}`. Upload nhận thêm `purpose`.
- `fail()` ánh xạ các lỗi mới sang mã 409/422.

- [ ] Viết test trước:
  - `TestHandler_NDATemplates_RouteNotShadowedByID`.
  - `TestHandler_NDAFile_DownloadHeaders`: `attachment`, `nosniff`, `no-store`, `application/pdf`.
  - `TestHandler_ProtectedRoutes_NoNdaGateNeeded`: gọi thẳng, không qua web, theo các hàng của C3.
  - `TestHandler_NewErrorCodes_Mapping`.
  - `TestHandler_Version_QueryParamValidation`: `version` không phải số, ≤ 0 hoặc quá lớn thì trả 400.
  - Gateway: thêm các hàng cho bốn route mới vào `proxy_test`. Code gateway không đổi, vì `/jobs/*` đã có `RequireAuth`.
- [ ] Chạy `go test ./...` cho job-service và api-gateway, mong đợi PASS.
- [ ] Commit `feat(job-service): routes for NDA templates, versions, NDA file`.

### Task 5: E2E trên `p3e2e`

**Files:** sửa `services/asset-service/test/e2e/e2e_job.py` và README.

- [ ] Sửa 16a–16n để publish có gửi `nda_confirmed_hash`.
- [ ] Thêm các assert:
  - **17a–17f, mẫu:** publish software-v1 → F1 ký → xem chi tiết → client preview và tạo phiên bản 2 → F1 chỉ còn summary, nộp đề xuất bị 403 → F1 ký lại → xem lại được → F1 đọc được phiên bản 1 mình đã ký.
  - **17g–17k, file:** upload PDF → chờ `clean` → publish với `content_hash` → F2 tải `/nda/file` → access log có `download_nda` → F2 gọi thẳng route brief thì bị 403.
  - **17l–17m:** gửi PDF có JavaScript thì bị từ chối; publish khi file còn `pending` thì nhận 409.
- [ ] Chạy E2E trên stack `p3e2e`, mong đợi tất cả pass. Báo lại tổng số assert mới.
- [ ] Commit `test(job-service): e2e for NDA templates, versions and PDF NDA`.

### Task 6: Web

**Files:**
- `apps/web/package.json`: thêm `pdfjs-dist` với phiên bản ghim chính xác.
- `apps/web/lib/jobs.ts`: types, `useNdaTemplates`, `useJobNda(id, enabled, version?)`, `previewNdaVersion`, `createNdaVersion`, publish có `ndaConfirmedHash`, `WizardState.ndaMode/ndaTemplate/ndaArticles/ndaFileId`.
- Tạo `apps/web/app/components/nda/{NdaDocument.tsx,PdfViewer.tsx,NdaArticleEditor.tsx,NdaVersionDialog.tsx}` cùng các file test.
- Sửa `ClientPostJobView.tsx` (bước 1 và luồng publish: xem trước → tick xác nhận → publish), `NdaPreviewDialog.tsx`, `freelancer/NdaGate.tsx`, `client/ClientManageJobs.tsx` (nút "Tạo phiên bản NDA mới").

- [ ] Viết test trước:
  - `NdaDocument` render quốc hiệu, tiêu đề, Job ID + phiên bản, các điều theo thứ tự, khối ký (đã ký / chưa ký), hash rút gọn, nhãn BẢN DEMO; nút "Tải PDF" gọi `window.print`.
  - `PdfViewer`: mock `pdfjs-dist`; render đủ số trang; file > 50 trang thì hiện thông báo; lỗi thì hiện chỗ thử lại; tham số `isEvalSupported: false` được truyền vào.
  - `NdaArticleEditor`: điều khoá không sửa được; thêm, xoá, lên/xuống; "Khôi phục mẫu"; hiển thị giới hạn 20 điều và 3.000 ký tự.
  - Wizard bước 1: đổi chế độ; chọn mẫu thì nạp các điều; chế độ PDF chỉ nhận `.pdf`; chip `pending` khoá nút Đăng; publish job NDA bắt buộc phải mở bản xem trước và tick xác nhận rồi mới gửi `nda_confirmed_hash`.
  - `NdaVersionDialog`: preview → tick "Tôi xác nhận nội dung mới; freelancer đã ký sẽ phải ký lại" → gửi `{base_version, confirmed_hash, confirm: true}`; 409 `NDA_CHANGED` thì báo "NDA vừa đổi ở nơi khác, hãy xem lại".
  - NdaGate: `signed_versions` không chứa phiên bản hiện hành thì hiện "cần ký lại"; có link xem lại phiên bản đã ký.
- [ ] Chạy `npx vitest run`, `npx tsc --noEmit` và `npm run lint`, mong đợi PASS, 0 lỗi; số cảnh báo không tăng so với 9 hiện có.
- [ ] Commit `feat(web): NDA template editor, A4 NDA document, pdf.js viewer, NDA versions`.

### Task 7: Tài liệu

- [ ] Viết `docs/decisions/014-nda-templates-versions.md`: các quyết định, C1–C5, lý do sửa D7, nhãn DEMO kèm yêu cầu luật sư xem, và các việc mở (chữ ký số theo Luật GDĐT, DOCX).
- [ ] Ghi chú vào ADR-012 rằng Q1 và Q3 được mở rộng bởi ADR-014.
- [ ] Cập nhật HANDOVER job-service: rule mới (không sửa `nda-v1`; phiên bản là append-only; xác nhận bằng hash), bản đồ code, API, và bảng UAT bổ sung U16–U22 cho owner tự chạy.
- [ ] Đánh dấu mục 1 và 2 trong backlog. Chạy `graphify update .`.
- [ ] Commit `docs(job-service): ADR-014 NDA templates and versions`.

## Thứ tự và điểm dừng

T1 → T2 → T3 → T4 → T5 → T6 → T7. Sau mỗi task chạy lại toàn bộ test của service đó trước khi commit. Kết thúc thì tổng hợp kết quả và dừng cho owner duyệt; không merge, không push.
