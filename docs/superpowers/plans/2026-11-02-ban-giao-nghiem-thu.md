# Bàn giao và nghiệm thu theo milestone (P3, không có tiền): kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Chạy **native, không subagent**. Dừng chờ owner duyệt ở ba chỗ: (1) mục "Câu hỏi cần owner chốt" trước Task 1, (2) sau Phase 1 (backend, Task 1–6), (3) sau Phase 2 (notification-service + web, Task 7–9). Phase 3 (E2E, tài liệu) làm sau khi owner duyệt Phase 2.

**Goal:**
- Freelancer nộp sản phẩm cho từng milestone của hợp đồng đã ký: ghi chú, link, file (quét virus, mã hoá như file brief). Hợp đồng một milestone là "bàn giao một lần".
- Client có màn **Bàn giao**: tải file, **Nghiệm thu** hoặc **Yêu cầu sửa** (trong số lần sửa đã ký). Freelancer nộp lại thành phiên bản mới.
- Hết thời hạn nghiệm thu mà client im lặng thì hệ thống tự nghiệm thu.
- Mọi milestone đã nghiệm thu thì hợp đồng chuyển `completed`.

**Architecture:**
- Toàn bộ ở **job-service**. Không có tiền: escrow-service không đổi, job-service không gọi nó (HANDOVER nguyên tắc 35, ADR-017 D1). Thay quyết định D7 của [spec Luồng A](../specs/2026-10-15-job-contract-escrow-rights-design.md) (nghiệm thu là endpoint của escrow) bằng **ADR-035**. Sự kiện `job.delivery_accepted` để escrow mới nghe sau này.
- File bàn giao dùng lại bảng `job.attachments` (`purpose = 'delivery'`), cùng luồng presigned PUT → `complete` → `filescan.Inspect` → clamd → AES-GCM.
- Hai bảng **chỉ-ghi-thêm**: `job.deliveries` (mỗi lần nộp là một dòng) và `job.delivery_reviews` (mỗi lần nộp tối đa một quyết định). Trạng thái milestone **suy ra** từ hai bảng, không lưu. Cả hai là nguồn mới của hash chain.
- Tự nghiệm thu chạy trong vòng nền có sẵn (goroutine nhắc trong `main.go`).
- Bốn routing key mới qua outbox; notification-service bind **trước**.
- Web: tab **"Bàn giao"** ở màn hợp đồng, chip "Một lần / Theo milestone" ở trình soạn hợp đồng.

**Tech Stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate; Next.js 14 + React Query + Vitest. Không thêm dependency.

**Spec:** [spec Luồng A](../specs/2026-10-15-job-contract-escrow-rights-design.md) §7 (P3), đã bỏ phần tiền theo [spec Đợt 2](../specs/2026-10-21-dot2-hop-dong-design.md) D1/D19. Bảng Q dưới đây là nguồn chính; chỗ nào khác spec thì Q thắng.

**Nhánh:** `feature/deliveries` tạo từ `main` (`8828172`, đã có migration `0013`). Không làm trên `feature/payment`.

## Câu hỏi cần owner chốt (trước Task 1)

| # | Câu hỏi | Đề xuất (mặc định nếu owner không đổi) |
|---|---|---|
| O1 | "Nộp 1 lần" nghĩa là gì? | **A:** hợp đồng chỉ có 1 milestone. Client chọn ở trình soạn hợp đồng bằng chip "Bàn giao một lần / Theo milestone". Server không đổi luật (1–5 milestone).<br>B: freelancer được nộp một lần cho nhiều milestone cùng lúc. Cần bảng nối lần nộp ↔ milestone và luật đếm lượt sửa cho nhiều milestone. Plan này **không** làm B. |
| O2 | Hết thời hạn nghiệm thu mà client không phản hồi? | **Tự nghiệm thu** (`auto_accepted`), như kịch bản §1 của spec Luồng A. Lưu ý: văn bản `contract-v1` chỉ ghi "Thời hạn nghiệm thu: N ngày kể từ khi bàn giao", không nói hệ quả. Plan hiện luật này ở màn Bàn giao cho cả hai bên. Câu này nên vào `contract-v2` (việc mở, không làm ở đây). |
| O3 | Client đã dùng hết số lần sửa? | Chỉ còn **Nghiệm thu**, hoặc chấm dứt hợp đồng (đã có). Chưa có tranh chấp: dispute-service chưa nối hợp đồng. |
| O4 | Milestone có phải nộp theo thứ tự không? | **Không.** Milestone nào cũng nộp được khi hợp đồng `signed`. |

## Quyết định khi lập plan

| # | Quyết định |
|---|---|
| Q1 | **Tải file trước, nộp sau.** File tải lên gắn với `(contract_id, milestone_seq)`, `delivery_id` NULL ("file chờ nộp"). Lúc nộp, các file được chọn nhận `delivery_id`. File đã thuộc một lần nộp thì không xoá được nữa. Không có bản nháp lần nộp ở server: ghi chú và link nằm trong state của form. |
| Q2 | **Nội dung một lần nộp** (`DeliveryInput`):<br>• `note` 1–2000 ký tự, luật `checker.signed` (cấm ký tự điều khiển và Cf).<br>• `links` 0–5 URL, mỗi URL ≤ 500 ký tự, `net/url` parse được, scheme `https`, có host. **Không bao giờ fetch** (nguyên tắc 10).<br>• `file_ids` 0–10 id: file `clean` của đúng milestone đó, do chính freelancer tải, chưa thuộc lần nộp nào.<br>• Cần ít nhất 1 file hoặc 1 link.<br>• Sai thì 400 với `fields.note`, `fields.links`, `fields.links[i]`, `fields.file_ids`. |
| Q3 | **File bàn giao:** đuôi và size như file brief (`filescan.CleanFilename`, `AllowedExt`, `ATTACH_MAX_BYTES`), tối đa 10 file sống (không `rejected`, chưa xoá) cho mỗi milestone đang chờ nộp. Dùng `checkNotBlocked` như brief: file malware của freelancer cũng là strike. |
| Q4 | **Ai làm gì:**<br>• Tải, xoá file chờ nộp và nộp: chỉ freelancer của hợp đồng `signed`, milestone ở trạng thái `open` hoặc `revision_requested`.<br>• Nghiệm thu và yêu cầu sửa: chỉ client của hợp đồng `signed`, chỉ trên lần nộp mới nhất của milestone đang `in_review`.<br>• Đọc và tải file: hai bên và moderator. Người ngoài 404.<br>• Sai vai 403 `FORBIDDEN`; sai trạng thái 409 `INVALID_STATE`. |
| Q5 | **Trạng thái milestone** (hàm thuần `milestoneStates`): `open` (chưa nộp) · `in_review` (lần nộp mới nhất chưa có quyết định) · `revision_requested` · `accepted` (có quyết định `accepted` hoặc `auto_accepted`, không đổi nữa). Kèm theo: `revisions_used` (số quyết định `revision_requested`), `max_revisions` của milestone, `review_due_at` = thời điểm nộp + `review_days` × 24h (chỉ khi `in_review`). |
| Q6 | **Yêu cầu sửa:** `reason` 1–1000 ký tự (`checker.signed`). `revisions_used == max_revisions` thì 409 `REVISIONS_EXHAUSTED`. Lần nộp đã có quyết định thì 409 `ALREADY_REVIEWED` (bắt lỗi 23505 của unique `delivery_id`, không kiểm trước, như `ALREADY_RESPONDED`). Nghiệm thu không hoàn tác. |
| Q7 | **Tự nghiệm thu:** `ContractUsecase.AutoAccept(ctx)` chạy trong goroutine nhắc có sẵn, sau `reminders.Run`, cùng `REMINDER_INTERVAL`. Đọc không khoá các lần nộp quá `review_due_at` chưa có quyết định của hợp đồng `signed`. Với mỗi lần nộp: khoá job → hợp đồng, đọc lại, chèn quyết định `auto_accepted` (`account_id` NULL) bằng `ON CONFLICT (delivery_id) DO NOTHING`. Chỉ dòng mới chèn mới phát sự kiện. |
| Q8 | **Hoàn tất hợp đồng:** quyết định nào (tay hay tự động) làm mọi milestone `accepted` thì cùng transaction: `setStatus(completed)` lý do `all_milestones_accepted`, đặt `closed_at`, phát `job.contract_completed`. Hệ quả: bảng task khoá (409 `BOARD_LOCKED`, `locked: true`), tiến độ 409 (đã có: chỉ `signed`), vòng nhắc bỏ qua (đã có: chỉ quét `signed`), chấm dứt 409 (đã có). Job giữ `closed`/`hired`. |
| Q9 | **Nhắc milestone** (`milestone_due_soon`, `milestone_overdue`) bỏ qua milestone `in_review` hoặc `accepted`: gộp vào map `done` của `ReminderUsecase` cùng chỗ `doneOnBoard`. |
| Q10 | **Tải file bàn giao:** người tải không phải người upload thì ghi `access_log` action `download_delivery` (đã có trong CHECK từ `0005`) **trước** khi trả bytes, mỗi lần, không dedupe, fail-closed (như `download_nda`). Header tải như route file brief. Route file brief (`/jobs/:id/attachments/...`: `Content`, `Complete`, `Remove`) trả **404** cho file `purpose = 'delivery'`. |
| Q11 | **Manifest hash** của lần nộp: SHA-256 của `canonicalText` các dòng sau, theo thứ tự:<br>`contract:<id>`, `milestone:<seq>`, `version:<n>`, `note:<note>`, mỗi link `link:<url>` (theo thứ tự gửi), mỗi file `file:<sha256 hex> <size> <filename>` (sắp theo sha256 hex rồi filename).<br>Golden test ghim hash. Đổi định dạng thì mọi manifest cũ không kiểm lại được. |
| Q12 | **Hash chain:** thêm hai nguồn, subject `contract`: `delivery` (`job.deliveries`), `delivery_review` (`job.delivery_reviews`). Payload để tính hash có ghi chú và lý do; proof công khai chỉ có kind, thời điểm, hash. `verify_contract_proof.py` không đổi. |
| Q13 | **Sự kiện** (dạng `contractEvent`, cộng `milestone_seq`, `version`; riêng `accepted` thêm `auto`). Không ghi chú, lý do, link hay tên file. `schema_version` 1.<br>• `job.delivery_submitted` → client<br>• `job.delivery_revision_requested` → freelancer<br>• `job.delivery_accepted` → freelancer<br>• `job.contract_completed` → hai bên |
| Q14 | **Đọc:** `ContractView.deliveries` có khi hợp đồng `signed`, `terminated` hoặc `completed`. Gồm `milestones` (mỗi milestone: `seq`, `title`, `state`, `revisions_used`, `max_revisions`, `review_due_at`, `deliveries` mới nhất trước, mỗi lần nộp có file, `manifest_hash` hex và `review`) và `pending_files` (chỉ trả cho freelancer). Không có IP hay `account_id`. |
| Q15 | **Route** (gateway không đổi, đã chuyển `/contracts/*`):<br>• `POST /contracts/:id/milestones/:seq/files` (`upload`)<br>• `POST /contracts/:id/milestones/:seq/files/:fid/complete` (`upload`)<br>• `DELETE /contracts/:id/milestones/:seq/files/:fid` (`write`)<br>• `GET /contracts/:id/milestones/:seq/files/:fid/content` (`read`)<br>• `POST /contracts/:id/milestones/:seq/deliveries` → 201 `ContractView` (`write`)<br>• `POST /contracts/:id/deliveries/:did/accept` → 200 `ContractView` (`write`)<br>• `POST /contracts/:id/deliveries/:did/request-revision {reason}` → 200 `ContractView` (`write`)<br>Cùng tiền tố `/contracts/:id/milestones/:seq/files` cho tải/complete/xoá để web dùng lại `uploadAttachment`. |
| Q16 | **Web:**<br>• Tab "Bàn giao" (`?ctab=deliveries`) khi hợp đồng `signed`/`terminated`/`completed`. Tiêu đề "Bàn giao một lần" khi có 1 milestone, "Bàn giao theo milestone" khi nhiều hơn.<br>• Mỗi milestone: tiêu đề, số tiền, hạn, chip trạng thái ("Chưa nộp", "Chờ nghiệm thu · tự nghiệm thu lúc …", "Cần sửa (x/N)", "Đã nghiệm thu", "Tự nghiệm thu"), lịch sử phiên bản (ghi chú, link, file, manifest hash, quyết định và lý do).<br>• Freelancer: form nộp (ghi chú, tối đa 5 link, chọn file với trạng thái quét). Nút nộp tắt khi còn file `pending`.<br>• Client: "Nghiệm thu" (hộp xác nhận: không hoàn tác) và "Yêu cầu sửa (còn k lần)" (hộp lý do). Hết lượt thì chỉ còn Nghiệm thu và một câu theo O3.<br>• Câu luật tự nghiệm thu (O2) hiện cho cả hai bên.<br>• Link hiện dạng `<a target="_blank" rel="noopener noreferrer nofollow">`, kèm host.<br>• Hợp đồng `completed`: dải "Hợp đồng đã hoàn tất" ở đầu; nhãn trạng thái "Hoàn tất" ở danh sách.<br>• Trình soạn hợp đồng: chip "Bàn giao một lần / Theo milestone". Chọn "Một lần" khi đang có > 1 milestone thì hỏi lại rồi giữ milestone 1, ẩn "Thêm milestone". Chỉ là UI, payload `PUT /contracts/:id` không đổi kiểu. |
| Q17 | **Ngoài phạm vi:** tiền và escrow; tranh chấp khi hết lượt sửa; bản ghi quyền và chứng nhận (P4); fingerprint chống bán lại (Luồng B); nhắc client trước khi tự nghiệm thu; sửa hay rút lần nộp đã gửi; `contract-v2`; thống kê ở user-service; mobile; email. |

## Global Constraints

- Không subagent, không escrow hay luồng tiền, không merge. Không thêm dependency. Gateway không đổi. `contract-v1`, `RenderContract`, `canonicalText` và golden hash hiện có không đổi.
- Thứ tự triển khai: notification-service (4 binding) → migration `0014` → job-service → web.
- Layer `handler/ → usecase/ → repository/ → entity/`. Không `return err` trần. SQL có tham số. Nhiều bước thì dùng transaction. Index mọi FK. Bảng mới chỉ-ghi-thêm (trigger `job.forbid_mutation` cho UPDATE, DELETE, TRUNCATE). `0014.down` từ chối khi đã có dữ liệu.
- Thứ tự khoá: job → hợp đồng (→ file). Mọi thao tác ghi đi qua `ContractUsecase.locked`.
- Test viết trước. Go: tên `TestUsecaseName_Scenario_ExpectedResult`, usecase ≥ 80%, Postgres dùng một lần, `-p 1` (lệnh ở HANDOVER mục 5, chạy trong `golang:1.26-alpine`). Web: Vitest, không làm tăng 6 lỗi `DashboardView` có sẵn.
- Conventional Commits + footer `Co-Authored-By`.

## Review Focus

1. **Client tải file bàn giao qua route file brief** (`/jobs/:id/attachments/:aid/content`), hoặc xoá file của freelancer qua `DELETE /jobs/:id/attachments/:aid`: phải 404. → `TestAttachmentRoutes_DeliveryFile_NotFound` (Task 2).
2. **Client bấm "Yêu cầu sửa" đúng lúc vòng tự nghiệm thu chạy:** chỉ một quyết định, một sự kiện; bên thua nhận 409 `ALREADY_REVIEWED` hoặc thấy `accepted`. → `TestAutoAccept_ConcurrentWithRevision_OneReview` (Task 5).
3. **Freelancer bấm nộp hai lần (hai tab):** một lần nộp; lần hai 409 `INVALID_STATE`. → `TestDeliver_Twice_SecondInvalidState` (Task 3).
4. **Nộp kèm file còn `pending`, file `rejected`, file của milestone khác hay của người khác:** 400 `fields.file_ids`, không ghi gì. → `TestDeliver_BadFiles_ValidationNothingWritten` (Task 3).
5. **Milestone cuối được nghiệm thu khi milestone khác đã chấm dứt hay còn `in_review`:** chỉ `completed` khi **mọi** milestone `accepted`; hợp đồng `terminated` thì không nghiệm thu được nữa (409). → `TestAccept_LastMilestone_ContractCompleted`, `TestAccept_OtherStillInReview_StaysSigned`, `TestAccept_TerminatedContract_InvalidState` (Task 4).

---

## Phase 1 — job-service

### Task 1: Migration `0014_deliveries`, entity, repository

**Files:**
- Create `services/job-service/migrations/0014_deliveries.{up,down}.sql`
- Modify `internal/entity/{contract.go,job.go}`, `internal/repository/{attachments.go,store.go}`
- Create `internal/repository/deliveries.go`
- Test `internal/usecase/delivery_migration_integration_test.go`

**Schema (`0014.up`):**
- `job.deliveries(id UUID PK, contract_id UUID NOT NULL FK contracts, milestone_seq INT NOT NULL CHECK ≥ 1, version INT NOT NULL CHECK ≥ 1, note TEXT NOT NULL, links JSONB NOT NULL DEFAULT '[]', manifest_hash BYTEA NOT NULL, account_id UUID NOT NULL, at TIMESTAMPTZ NOT NULL, UNIQUE (contract_id, milestone_seq, version))`, index `(contract_id, at)`.
- `job.delivery_reviews(id UUID PK, delivery_id UUID NOT NULL UNIQUE FK deliveries, contract_id UUID NOT NULL FK contracts, decision TEXT NOT NULL CHECK IN ('accepted','revision_requested','auto_accepted'), reason TEXT NOT NULL DEFAULT '', account_id UUID NULL, at TIMESTAMPTZ NOT NULL)`, index `(contract_id, at)`.
- Trigger chỉ-ghi-thêm (hàng + `TRUNCATE`) cho cả hai bảng, theo khuôn `0013`.
- `job.attachments`: thêm `contract_id UUID NULL FK contracts`, `milestone_seq INT NULL`, `delivery_id UUID NULL FK deliveries`; nới CHECK `purpose` thêm `'delivery'`; `CHECK ((purpose = 'delivery') = (contract_id IS NOT NULL AND milestone_seq IS NOT NULL))`; index `(contract_id, milestone_seq) WHERE purpose = 'delivery' AND deleted_at IS NULL` và index `delivery_id`.
- `job.contracts`: CHECK `status` thêm `'completed'`.
- `job.chain_events`: CHECK `kind` thêm `'delivery'`, `'delivery_review'`.
- `0014.down`: khối `DO $$ … RAISE EXCEPTION 'refusing to roll back 0014_deliveries: …'` khi có dòng deliveries, reviews, file `delivery` hay hợp đồng `completed`.

**Interfaces (Produces):**
```go
// entity/contract.go
type Delivery struct {
	ID, ContractID uuid.UUID; MilestoneSeq, Version int; Note string; Links []string
	ManifestHash []byte `json:"-"`; AccountID uuid.UUID `json:"-"`; At time.Time
}
type DeliveryReview struct {
	ID, DeliveryID, ContractID uuid.UUID; Decision, Reason string
	AccountID *uuid.UUID `json:"-"`; At time.Time
}
// entity.Attachment thêm: ContractID *uuid.UUID `json:"-"`; MilestoneSeq int `json:"milestone_seq,omitempty"`; DeliveryID *uuid.UUID `json:"delivery_id,omitempty"`
```
Repository (`deliveries.go`; hàm đọc có ở cả `Store` và `Tx` theo khuôn có sẵn):
- `(*Tx).InsertDelivery(ctx, *entity.Delivery) error`
- `(*Tx).InsertDeliveryReview(ctx, *entity.DeliveryReview) error`: vi phạm unique `delivery_id` trả `ErrConflict` (hoặc lỗi sentinel mà `TerminationResponse` đang dùng cho 23505; dùng lại cái đó).
- `(*Tx).InsertAutoReview(ctx, *entity.DeliveryReview) (bool, error)`: `ON CONFLICT (delivery_id) DO NOTHING`, trả có chèn hay không.
- `Deliveries(ctx, contractID) ([]entity.Delivery, []entity.DeliveryReview, error)`
- `DeliveryFiles(ctx, contractID) ([]entity.Attachment, error)`: file `delivery` chưa xoá của hợp đồng.
- `(*Tx).AttachToDelivery(ctx, deliveryID uuid.UUID, fileIDs []uuid.UUID) error`
- `(*Store).DueReviews(ctx, now time.Time) ([]DueReview, error)` với `DueReview{ContractID, DeliveryID uuid.UUID}`: lần nộp chưa có quyết định, hợp đồng `signed`, `at + review_days * interval '1 day' <= now` (join milestone theo `(contract_id, seq)`).
- `attachmentColumns`, `scanAttachment`, `InsertAttachment` thêm ba cột mới.

- [ ] **Step 1: Test (failing).** `TestDeliveryMigration_Constraints`: CHECK `decision`; unique `(contract_id, milestone_seq, version)` và `delivery_id`; hai bảng từ chối UPDATE, DELETE, TRUNCATE (`55000`); file `delivery` thiếu `contract_id` bị CHECK từ chối; `contracts.status = 'completed'` được nhận; `chain_events` nhận hai kind mới; `0014.down` từ chối khi có dữ liệu (chạy trong transaction rồi rollback). `TestDueReviews_OnlyOverdueUnreviewedSigned`.
- [ ] **Step 2–4:** FAIL → code → PASS (lệnh HANDOVER mục 5, chạy `migrate … up` tới 0014).
- [ ] **Step 5: Commit.** `feat(job-service): delivery and review tables (migration 0014)`

### Task 2: File bàn giao

**Files:**
- Modify `internal/usecase/attachment_usecase.go`
- Create `internal/usecase/delivery_files.go`
- Test `internal/usecase/delivery_files_integration_test.go`

**Interfaces:**
- Consumes: Task 1 repository; `contractRole`, `checkNotBlocked`, `ContractUsecase`-style lock order (job → contract) qua `lockJob` + `tx.LockContract`.
- Produces:
  - Tách khỏi `Complete` (sau phần kiểm quyền) `func (u *AttachmentUsecase) finish(ctx, jobID uuid.UUID, a *entity.Attachment) (*entity.Attachment, error)`: tải staging, so size/hash, `verdict`, lưu dưới `lockAttachment`, dọn object. `Complete` gọi lại nó; hành vi cũ không đổi.
  - Tách khỏi `Content` `func (u *AttachmentUsecase) openClean(ctx, a *entity.Attachment) (*entity.Attachment, []byte, error)`: lấy bản mã, `crypto.Open`, quét lại khi cũ.
  - `const purposeDelivery = "delivery"`; `Content`, `Complete`, `Remove` trả `ErrNotFound` khi `a.Purpose == purposeDelivery`.
  - `SubmitDeliveryFile(ctx, v Viewer, contractID uuid.UUID, seq int, in AttachmentRequest) (*AttachmentUpload, error)`: storage key `contracts/<cid>/<seq>/<aid>`.
  - `CompleteDeliveryFile(ctx, v Viewer, contractID uuid.UUID, seq int, fileID uuid.UUID) (*entity.Attachment, error)`
  - `RemoveDeliveryFile(ctx, v Viewer, contractID uuid.UUID, seq int, fileID uuid.UUID) error`: chỉ khi `DeliveryID == nil`, không thì 409 `INVALID_STATE`.
  - `DeliveryFileContent(ctx, v *Viewer, contractID uuid.UUID, seq int, fileID uuid.UUID) (*entity.Attachment, []byte, error)`
  - Hàm thuần trạng thái milestone (Q5), đặt ở `internal/usecase/delivery.go`, Task 3 và 4 dùng lại:
    ```go
    func milestoneStates(ms []entity.Milestone, ds []entity.Delivery, rs []entity.DeliveryReview) []MilestoneDelivery
    type MilestoneDelivery struct {
    	Seq int `json:"seq"`; Title string `json:"title"`; State string `json:"state"`
    	RevisionsUsed int `json:"revisions_used"`; MaxRevisions int `json:"max_revisions"`
    	ReviewDueAt *time.Time `json:"review_due_at"`; Deliveries []DeliveryView `json:"deliveries"`
    }
    type DeliveryView struct {
    	entity.Delivery; ManifestHash string `json:"manifest_hash"`
    	Files []entity.Attachment `json:"files"`; Review *entity.DeliveryReview `json:"review"`
    }
    // hằng: milestoneOpen, milestoneInReview, milestoneRevisionRequested, milestoneAccepted
    ```

- [ ] **Step 1: Test (failing).**
  - `TestMilestoneStates_Table` (open; in_review với `review_due_at`; revision_requested đếm `revisions_used`; accepted; auto_accepted là accepted)
  - `TestDeliveryFile_Freelancer_UploadCompleteClean`
  - `TestDeliveryFile_ClientOrModerator_Forbidden_Stranger404_NotSigned409`
  - `TestDeliveryFile_MilestoneInReviewOrAccepted_InvalidState`
  - `TestDeliveryFile_LimitTenPerMilestone`
  - `TestDeliveryFile_Infected_RejectedAndStrike`
  - `TestDeliveryFileContent_ClientDownload_LogsDownloadDelivery`
  - `TestDeliveryFileContent_LogFails_NoBytes`
  - `TestDeliveryFileContent_UploaderDownload_NotLogged`
  - `TestDeliveryFileRemove_AlreadyDelivered_InvalidState`
  - `TestAttachmentRoutes_DeliveryFile_NotFound` (Review Focus 1: `Content`, `Complete`, `Remove` của route brief)
  - Test có sẵn của `AttachmentUsecase` vẫn xanh sau khi tách `finish`/`openClean`.
- [ ] **Step 2–4:** FAIL → code → PASS.
- [ ] **Step 5: Commit.** `feat(job-service): delivery files with scan, sealing and download log`

### Task 3: Nộp bàn giao, trạng thái milestone, manifest

**Files:**
- Create `internal/usecase/delivery.go`
- Modify `internal/usecase/contract_usecase.go` (`ContractView.Deliveries`, `Get`), `internal/usecase/events.go`
- Test `internal/usecase/delivery_test.go`, `delivery_integration_test.go`

**Interfaces (Produces):**
```go
type DeliveryInput struct { Note string; Links []string; FileIDs []uuid.UUID }
func validateDelivery(in DeliveryInput) error                     // Q2
func deliveryManifest(contractID uuid.UUID, seq, version int, note string, links []string, files []entity.Attachment) []byte // Q11
type DeliveriesView struct { Milestones []MilestoneDelivery `json:"milestones"`; PendingFiles []entity.Attachment `json:"pending_files"` }
// ContractView thêm: Deliveries *DeliveriesView `json:"deliveries"`
func (u *ContractUsecase) Deliver(ctx, v Viewer, id uuid.UUID, seq int, in DeliveryInput) (*ContractView, error)
const ( TopicDeliverySubmitted = "job.delivery_submitted"; TopicDeliveryRevisionRequested = "job.delivery_revision_requested"
	TopicDeliveryAccepted = "job.delivery_accepted"; TopicContractCompleted = "job.contract_completed" )
// contractCompleted = "completed"
```
`Deliver` trong `locked`: kiểm Q4, `validateDelivery`, khoá từng file (`lockAttachment`) và kiểm Q2, version = số lần nộp của milestone + 1, `InsertDelivery`, `AttachToDelivery`, `enqueueJobEvent(TopicDeliverySubmitted, …)` tới client.

- [ ] **Step 1: Test (failing).**
  - `TestValidateDelivery_Fields` (bảng: note rỗng/2001 ký tự/có U+202E; 6 link; `http://`; `javascript:`; không file không link)
  - `TestDeliveryManifest_Golden_HashPinned` (hợp đồng, seq, version, note, 2 link, 2 file cố định)
  - `TestDeliver_Freelancer_RowFilesEventAndView`
  - `TestDeliver_AfterRevision_VersionTwo`
  - `TestDeliver_Twice_SecondInvalidState` (Review Focus 3)
  - `TestDeliver_BadFiles_ValidationNothingWritten` (Review Focus 4)
  - `TestDeliver_NotFreelancer_Forbidden_Stranger404_NotSigned409`
  - `TestContractGet_Deliveries_PendingFilesOnlyForFreelancer`
  - `TestDeliver_EventPayload_NoNoteLinksOrFilenames`
- [ ] **Step 2–4:** FAIL → code → PASS.
- [ ] **Step 5: Commit.** `feat(job-service): submit a milestone delivery with a manifest hash`

### Task 4: Nghiệm thu, yêu cầu sửa, hoàn tất hợp đồng

**Files:**
- Modify `internal/usecase/delivery.go`, `board_usecase.go` (`completed` khoá bảng: nhánh `case contractCancelled, contractTerminated, contractCompleted` và `Locked`), `errors` của usecase (thêm `ErrRevisionsExhausted`, `ErrAlreadyReviewed`)
- Test `delivery_integration_test.go`, `board_integration_test.go`

**Interfaces (Produces):**
- `func (u *ContractUsecase) AcceptDelivery(ctx, v Viewer, id, deliveryID uuid.UUID) (*ContractView, error)`
- `func (u *ContractUsecase) RequestRevision(ctx, v Viewer, id, deliveryID uuid.UUID, reason string) (*ContractView, error)`
- `func completeIfDone(ctx, tx *repository.Tx, j *entity.Job, c *entity.Contract, now time.Time) error`: dùng chung cho tay và tự động (Task 5); gọi `milestoneStates`, mọi milestone `accepted` thì Q8.

- [ ] **Step 1: Test (failing).**
  - `TestAccept_Client_ReviewRowEventFreelancerTold`
  - `TestRequestRevision_WithinLimit_FreelancerToldAndCanDeliverAgain`
  - `TestRequestRevision_Exhausted_RevisionsExhausted`
  - `TestRequestRevision_ReasonFields`
  - `TestReview_Twice_AlreadyReviewed`
  - `TestReview_NotLatestOrNotInReview_InvalidState`
  - `TestReview_NotClient_Forbidden_Stranger404`
  - `TestAccept_LastMilestone_ContractCompleted` (status, `closed_at`, status log, `job.contract_completed` tới hai bên)
  - `TestAccept_OtherStillInReview_StaysSigned`
  - `TestAccept_TerminatedContract_InvalidState`
  - `TestBoardWrite_ContractCompleted_BoardLocked`
  - `TestContractProgress_Completed_InvalidState`
- [ ] **Step 2–4:** FAIL → code → PASS.
- [ ] **Step 5: Commit.** `feat(job-service): accept or request revision of a delivery, complete the contract`

### Task 5: Tự nghiệm thu, nhắc milestone bỏ qua milestone đã nộp

**Files:**
- Modify `internal/usecase/delivery.go`, `reminder_usecase.go`, `main.go` (gọi `contracts.AutoAccept(ctx)` sau `reminders.Run` trong cùng goroutine, lỗi chỉ ghi log)
- Test `delivery_integration_test.go`, `reminder_integration_test.go`

**Interfaces (Produces):** `func (u *ContractUsecase) AutoAccept(ctx context.Context) (int, error)` (số lần nộp được tự nghiệm thu; lỗi của từng hợp đồng gộp bằng `errors.Join`, như `ReminderUsecase.Run`).

- [ ] **Step 1: Test (failing).**
  - `TestAutoAccept_PastReviewDue_AutoAcceptedEventAuto`
  - `TestAutoAccept_BeforeReviewDue_Nothing`
  - `TestAutoAccept_RunTwice_OneReviewOneEvent`
  - `TestAutoAccept_ConcurrentWithRevision_OneReview` (Review Focus 2)
  - `TestAutoAccept_LastMilestone_ContractCompleted`
  - `TestAutoAccept_TerminatedContract_Skipped`
  - `TestReminderRun_MilestoneInReviewOrAccepted_Skipped`
- [ ] **Step 2–4:** FAIL → code → PASS.
- [ ] **Step 5: Commit.** `feat(job-service): auto-accept a delivery after the review period`

### Task 6: Handler, route, hash chain

**Files:**
- Create `internal/handler/deliveries.go` (+ `deliveries_test.go`)
- Modify `internal/handler/handler.go` (gọi `registerDeliveries(api, requireIdentity, read, write, upload)`), `internal/handler/response.go` (map `ErrRevisionsExhausted` → 409 `REVISIONS_EXHAUSTED`, `ErrAlreadyReviewed` → 409 `ALREADY_REVIEWED`), `internal/repository/chain.go` (`unchainedSQL` thêm hai nhánh Q12)
- Test `internal/usecase/chain_integration_test.go`

**Interfaces:** route theo Q15. `:seq` là số nguyên 1–5, sai thì 404. Body nộp: `{note, links, file_ids}` (`file_ids` là chuỗi UUID; sai thì 400 `fields.file_ids`). Tải file dùng cùng helper ghi header với `attachmentContent`.

- [ ] **Step 1: Test (failing).**
  - `TestHandler_Deliver_201ContractView`
  - `TestHandler_DeliveryRoutes_BadSeqOrID_404`
  - `TestHandler_RequestRevision_Exhausted_409Code`
  - `TestHandler_DeliveryFileContent_Headers` (`attachment`, `nosniff`, `private, no-store`)
  - `TestChain_Deliveries_ChainedUnderContract_ProofHasNoNoteOrReason`
- [ ] **Step 2–4:** FAIL → code → PASS. Chạy toàn bộ `go test -p 1 -cover ./...` và `go vet ./...` của job-service; ghi % usecase.
- [ ] **Step 5: Commit.** `feat(job-service): delivery routes and hash chain sources`
- [ ] **Step 6: DỪNG.** Báo owner số liệu thật (test, coverage). Chờ duyệt Phase 1.

## Phase 2 — notification-service và web

### Task 7: notification-service

**Files:** `services/notification-service/internal/usecase/build.go`, `internal/consumer/consumer.go` (+ test)

- [ ] **Step 1: Test (failing).**
  - `TestBuild_DeliveryEvents_OneEachRecipient` (bốn key Q13)
  - `TestBuild_DeliveryEvents_DataKeysOnly` (`data` chỉ có `contract_id`, `job_id`, `job_title`, `milestone_seq`, `version`, `auto`)
  - Danh sách binding viết tay ở `consumer_test.go` thêm bốn key.
- [ ] **Step 2–4:** FAIL → code → PASS.
- [ ] **Step 5: Commit.** `feat(notification-service): delivery and contract completed notifications`

### Task 8: web, lib

**Files:**
- Modify `apps/web/lib/jobs.ts`: tách `uploadAttachment` thành `uploadFile(base: string, file, onState, sleep?, extra?)`; `uploadAttachment(jobId, …)` gọi `uploadFile('/jobs/${jobId}/attachments', …)`. Test cũ của `uploadAttachment` giữ nguyên.
- Create `apps/web/lib/deliveries.ts` (+ `deliveries.test.ts`): type `DeliveriesView`, `MilestoneDelivery`, `DeliveryView`; `uploadDeliveryFile(contractId, seq, file, onState)`, `removeDeliveryFile`, `downloadDeliveryFile`, `deliver(contractId, seq, input)`, `acceptDelivery`, `requestRevision`; hàm thuần `validateDelivery` (cùng luật Q2), `revisionsLeft(m)`, `milestoneStateLabel(lang, m)`.
- Modify `apps/web/lib/contracts.ts` (`ContractView.deliveries`, status `completed` và nhãn "Hoàn tất", `ContractTab` thêm `'deliveries'`), `apps/web/lib/notifications.ts` (chữ và đích của bốn kind; đích là màn hợp đồng `ctab=deliveries`).

- [ ] **Step 1: Test (failing).** Vitest: `validateDelivery` khớp bảng `TestValidateDelivery_Fields`; `uploadDeliveryFile` gọi đúng ba URL (`…/milestones/2/files`, PUT presigned, `…/files/f1/complete`) và thử lại khi `SCAN_UNAVAILABLE`; `revisionsLeft`; nhãn trạng thái có "tự nghiệm thu lúc …" theo giờ VN; bốn kind thông báo có chữ và đích.
- [ ] **Step 2–4:** FAIL → code → PASS. `tsc`, lint.
- [ ] **Step 5: Commit.** `feat(web): delivery types, uploads and actions in the client libraries`

### Task 9: web, tab Bàn giao và trình soạn

**Files:**
- Create `apps/web/app/components/contracts/DeliveriesTab.tsx` (+ `DeliveriesTab.test.tsx`)
- Modify `ContractDetail.tsx` (tab thứ ba, dải hoàn tất, chip ở `Editor`; export `ReasonDialog` để dùng lại), `ContractListCard.tsx`/`ContractsView.tsx` nếu nhãn trạng thái không lấy từ lib.

- [ ] **Step 1: Test (failing).** Vitest + Testing Library:
  - Freelancer, milestone `open`: thấy form; nút nộp tắt khi còn file `pending`; nộp gửi đúng `{note, links, file_ids}`.
  - Client, `in_review`: thấy "Nghiệm thu" và "Yêu cầu sửa (còn 2 lần)"; hết lượt chỉ còn Nghiệm thu kèm câu O3; xác nhận nghiệm thu gọi `accept`; lý do rỗng không gửi.
  - Một milestone: tiêu đề "Bàn giao một lần"; nhiều milestone: "Bàn giao theo milestone".
  - Link có `rel="noopener noreferrer nofollow"`.
  - `completed`: dải hoàn tất; tab bảng task chỉ đọc.
  - Moderator: không có nút nào.
  - Editor: chip "Một lần" khi có 3 milestone hỏi lại rồi gửi `PUT` với 1 milestone; ẩn "Thêm milestone".
- [ ] **Step 2–4:** FAIL → code → PASS. `tsc`, lint, `next build`.
- [ ] **Step 5: Commit.** `feat(web): deliveries tab with accept, revision and one-shot delivery`
- [ ] **Step 6: DỪNG.** Báo owner số liệu thật, kèm ảnh chụp màn Bàn giao của hai vai (skill `run`). Chờ duyệt Phase 2.

## Phase 3 — E2E và tài liệu

### Task 10: E2E

- [ ] Thêm đoạn 25 vào `services/asset-service/test/e2e/e2e_job.py`. Hợp đồng 2 milestone, ký xong:
  - F tải file cho milestone 1 (chờ clamd), nộp kèm 1 link. C nhận `job.delivery_submitted`.
  - C tải file: `access_log` có `download_delivery`. C gọi route file brief với id file đó: 404.
  - C yêu cầu sửa. F nhận thông báo. F nộp lại: version 2. C nghiệm thu.
  - F nộp milestone 2. C nghiệm thu: hợp đồng `completed`, hai bên nhận `job.contract_completed`, ghi bảng task 409 `BOARD_LOCKED`, tiến độ 409.
  - `DELETE` trên `job.deliveries` và `job.delivery_reviews` bị trigger từ chối.
  - Sau khi neo: proof có `delivery`, `delivery_review` ANCHORED, không có ghi chú hay lý do.
  - Tự nghiệm thu không chạy ở E2E (cần chờ ≥ 3 ngày); đã có test tích hợp với đồng hồ giả ở Task 5.
- [ ] Chạy E2E trên stack cô lập `-p p3e2e`, và `-race` của job-service. Ghi số thật.
- [ ] **Commit.** `test(job-service): delivery and acceptance E2E`

### Task 11: Tài liệu, review, dừng

- [ ] ADR-035 (Proposed): bàn giao và nghiệm thu ở job-service, không tiền; thay D7 spec Luồng A; tự nghiệm thu; O1–O4 như owner chốt.
- [ ] HANDOVER job-service: dòng trạng thái, nguyên tắc 65+ (Q1, Q4, Q6–Q12), bản đồ code, API, sự kiện, việc mở (`contract-v2` câu tự nghiệm thu, tranh chấp khi hết lượt sửa, nhắc client trước khi tự nghiệm thu, P4), UAT U76+.
- [ ] README notification-service (bốn key). Spec Luồng A §7: ghi "đã làm, không tiền, xem ADR-035".
- [ ] `graphify update .`
- [ ] Tự review cả nhánh; sửa lỗi theo TDD.
- [ ] Báo cáo bằng số liệu thật, dừng. Không push hay mở PR khi owner chưa bảo. Dòng "Module đã hoàn tất" trong `CLAUDE.md` chỉ thêm khi owner duyệt.
