# Đợt 3 Phần B — Chấm dứt hợp đồng đã ký, mở lại job, người thay thế: kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.
>
> Chạy **native, không subagent**, dừng sau Phần B chờ owner duyệt. Owner chọn "viết plan rồi làm luôn" (22/10), nên plan này không có điểm dừng duyệt riêng.

**Goal:**
- Bên nào cũng chấm dứt được hợp đồng đã ký, có lý do và giải thích. Bên bị chấm dứt có quyền giải trình.
- Job đứng ở "đã đóng" sau khi chấm dứt; client mở lại được để tìm người mới, hoặc mời người thay thế.
- Hợp đồng mới chép được điều khoản và các milestone client chọn từ hợp đồng cũ.

**Architecture:**
- job-service: migration `0012_terminations`, `ContractUsecase.Terminate`/`RespondToTermination`, `JobUsecase.Reopen`, `Create` nhận `copy_from`, `BoardView.milestone_progress`; ba routing key mới qua outbox.
- notification-service: ba binding mới (triển khai **trước** job-service, nguyên tắc 30) và nội dung thông báo.
- web: hộp thoại chấm dứt, khung "Đã chấm dứt", mở lại job, nháp thay thế; gateway **không đổi** (đã chuyển `/jobs/*`, `/contracts/*`).

**Tech Stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate; Next.js 14 + React Query + Vitest. Không thêm dependency.

**Spec:** [Đợt 3 design](../specs/2026-10-22-dot3-quy-trinh-hop-dong-design.md) §3 (B1–B12), §6, §7 (G1–G8), §2.1 A9. Nguồn: [backlog Đợt 3](../../backlog/2026-10-22-job-workflow-requests-dot3.md) mục 4.

**Điều kiện bắt đầu:** Phần A xong và owner kiểm trên máy dev (`2a020ff`: E2E 123/123, `-race` xanh, UAT U51–U58 đã chạy). Owner chốt ngày 22/10: G1–G8 giữ như spec; G2 "chỉ tóm tắt"; mở lại job bắt nhập hạn mới khi cần; không báo ứng viên đã bị loại.

## Quyết định khi lập plan

| # | Quyết định | Nguồn |
|---|---|---|
| Q1 | Trạng thái mới `terminated` (G1). `POST /contracts/:id/cancel` trên hợp đồng `signed` thành 409 `INVALID_STATE`; huỷ trước khi ký giữ như cũ. Hợp đồng `cancelled` từ `signed` trước Đợt 3 giữ nguyên. | Spec B1, G1 |
| Q2 | **Bằng chứng chấm dứt** ở bảng mới chỉ-ghi-thêm `job.contract_termination_notes(id, contract_id, kind ∈ termination·response, role, account_id, reason_code, text, at)`, unique `(contract_id, kind)`: một lời chấm dứt và tối đa một lời giải trình. `contract_status_log` vẫn có một dòng `signed → terminated`, `reason` = mã lý do. `contracts` thêm `terminated_by`, `termination_reason` (mã) cho danh sách. | Spec B3–B5, G6 |
| Q3 | Hash chain có nguồn thứ tám: `termination_note` (subject `contract`). Proof công khai chỉ có kind, thời điểm, hash; `verify_contract_proof.py` không đổi. Chữ giải thích nằm trong bảng chỉ-ghi-thêm, như tiêu đề thẻ (nguyên tắc 50): ghi vào "Việc còn mở" về NĐ 13/2023. | Spec B5 |
| Q4 | `Terminate` trong một transaction (khoá job → hợp đồng, `locked` có sẵn): hợp đồng `terminated`, `closed_at`; ghi log trạng thái và note; **đề xuất của freelancer chuyển `withdrawn`** (không phát `job.proposal_withdrawn`); phát `job.contract_terminated` cho bên kia. Gửi lại khi đã `terminated` trả 200 trạng thái hiện tại, không ghi gì. Moderator 403, người ngoài 404. | Spec B6 |
| Q5 | Mã lý do (`reason_code`): cả hai bên `personal`, `out_of_scope`, `unreachable`, `other`; chỉ client `late`, `quality`. Mã sai vai hoặc lạ → 400 `fields.reason_code`. Giải thích 1–500 ký tự, cùng luật ký tự của hợp đồng (`checker.signed`). | Spec B4 |
| Q6 | `RespondToTermination`: chỉ bên **bị** chấm dứt, chỉ khi `terminated`, một lần (lần hai 409 `ALREADY_RESPONDED`); 1–500 ký tự; phát `job.contract_termination_response` cho bên đã chấm dứt. | Spec B5 |
| Q7 | **Freelancer cũ không quay lại job** (B7): nộp đề xuất → 409 `TERMINATED_ON_JOB` (mã riêng để web nói rõ lý do, thay cho `INVALID_STATE` của spec); lời mời bỏ qua với lý do `former_contractor`. Kiểm bằng "có hợp đồng `terminated` của `(job, freelancer)`", không cần bảng mới. | Spec B7 |
| Q8 | **G2:** `readAccess` của job NDA đang mở: freelancer có hợp đồng `terminated` trên job → `AccessSummary`, dù còn chữ ký NDA. Họ vẫn đọc hợp đồng và bảng cũ (chỉ đọc). | Owner 22/10 |
| Q9 | **Mở lại job:** `POST /jobs/:id/reopen {deadline}`, chỉ chủ job. Điều kiện: job `closed`, `close_reason = hired`, không có hợp đồng sống, hợp đồng gần nhất là `terminated`; không thì 409 `INVALID_STATE`. `deadline` bắt buộc, kiểm như lúc đăng (sau hôm nay giờ VN, ≤ 365 ngày; web điền sẵn hạn cũ nếu còn hợp lệ, không thì hôm nay + `duration_days`). Job sang `open`, xoá `close_reason` và `closed_at`. Gọi lại khi đã `open` → 200, không ghi gì. | Spec B8; owner 22/10 |
| Q10 | **Ghi lại lần mở lại (G3):** bảng chỉ-ghi-thêm `job.job_reopenings(id, job_id, contract_id, actor_id, deadline_before, deadline_after, at)`. Hạn đổi thì thêm một revision (`changed = {deadline: [cũ, mới]}`, quan trọng) và cờ xác nhận lại cho đề xuất còn sống chưa bị loại, như sửa job; **không** phát `job.updated` (một thông báo `job.reopened` đã đủ). | G3; owner 22/10 |
| Q11 | **Báo khi mở lại:** `job.reopened` tới `ActiveApplicantIDs` (đề xuất `submitted`, **không** bị loại; freelancer cũ đã `withdrawn` nên không có). Payload có `revision`, `changed_fields`, `important` khi hạn đổi, để chuông nói "hãy xác nhận lại đề xuất". | Spec B9; owner 22/10 |
| Q12 | **Mời người thay thế (B10):** cùng `reopen`, rồi web mở màn AI Matching của job (đã có `InviteDialog`). `DashboardView.openJob` nhận thêm tab `ai-matching`. | Spec B10 |
| Q13 | **Nháp thay thế (B11):** `POST /jobs/:id/contracts {proposal_id, copy_from?: {contract_id, milestone_seqs}}`. `copy_from.contract_id` phải là hợp đồng `terminated` của cùng job; `milestone_seqs` ⊂ milestone của nó, không trùng, 0–5. Chép quyền, thời hạn license, lãnh thổ, lĩnh vực, portfolio, và các milestone được chọn (đánh số lại 1..n, giữ giá trị, hạn, nghiệm thu, số lần sửa; hạn đã qua thì client sửa trước khi gửi, luật D5 vẫn chặn khi lưu và gửi). Không chọn milestone nào → milestone mặc định từ đề xuất như cũ. | Spec B11 |
| Q14 | **Tiến độ theo milestone:** `GET /contracts/:id/board` thêm `milestone_progress: [{seq, percent, units_total}]`, tính bằng `SummarizeBoard` trên thẻ gắn milestone đó (nguyên tắc 48: web không tự tính). Web tick sẵn milestone có `percent < 100` hoặc `units_total = 0`. | Spec B11 |
| Q15 | Bảng task của hợp đồng `terminated` chỉ đọc như `cancelled` (409 `BOARD_LOCKED`); tab "Bảng task" vẫn hiện. Chữ khoá đổi thành "Hợp đồng đã kết thúc, bảng chỉ còn để xem." | Spec B2 |
| Q16 | **Sự kiện:** `job.contract_terminated` (bên kia), `job.contract_termination_response` (bên đã chấm dứt) theo `contractEvent`; `job.reopened` theo `jobEvent` (`applicant_ids`, có `revision`/`changed_fields`/`important` khi hạn đổi). Không lý do, giải thích hay hạn trong payload (nguyên tắc 32, 42). | Spec §6 |
| Q17 | Form theo A9: chọn lý do thì điền câu mẫu vào giải thích **chỉ khi ô trống**; danh sách lý do theo vai; payload chỉ `reason_code` + `explanation`. (Chọn sẵn `late` ở cấp 3 thuộc Phần C.) | Spec A9, B12 |

## Global Constraints

- Không subagent. Không escrow hay luồng tiền. Không đổi quyết định đã chốt. Không merge.
- Không thêm dependency. Gateway không đổi. `contract-v1`, `RenderContract`, `canonicalText`, golden hash không đổi.
- Thứ tự triển khai: notification-service (3 binding) → migration `0012` → job-service → web.
- Layer `handler/ → usecase/ → repository/ → entity/`; không `return err` trần; SQL tham số; nhiều bước trong transaction; index mọi FK; bảng bằng chứng chỉ-ghi-thêm (trigger `job.forbid_mutation`), `0012.down` từ chối khi có dữ liệu.
- Thứ tự khoá: job → hợp đồng (→ bảng), như `ContractUsecase.locked` và `BoardUsecase.lockedBoard`.
- Test viết trước. Go: `TestUsecaseName_Scenario_ExpectedResult`, usecase ≥ 80%, Postgres dùng một lần, `-p 1`. Web: Vitest, không làm tăng số test hỏng sẵn.
- Conventional Commits; mỗi commit kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` và `Claude-Session: …`.

## Review Focus

1. **Chấm dứt đồng thời với một lượt ghi bảng:** lượt ghi sau trả `BOARD_LOCKED`, không deadlock. → T2 `TestBoardWrite_ContractTerminated_BoardLocked` (khoá job → hợp đồng → bảng như `lockedBoard`).
2. **Hai bên cùng bấm chấm dứt:** một lần chuyển trạng thái, một note, một sự kiện. → T2 `TestContractTerminate_Twice_OneNoteOneEvent`.
3. **Freelancer cũ đọc lại brief job NDA sau khi mở lại:** chỉ tóm tắt. → T3 `TestReadAccess_TerminatedFreelancer_NDAJobReopened_Summary`.
4. **Mở lại khi còn hợp đồng sống, hoặc job đóng vì lý do khác:** 409, không đổi gì. → T3 `TestJobReopen_NotAfterTermination_InvalidState`.
5. **Sự kiện mới chưa có binding:** chặn outbox. → T6 thêm binding + test danh sách; triển khai notification-service trước.
6. **Payload không lộ lý do hay giải thích.** → T2/T3 test khoá payload; T6 test `data`.

---

### Task 1: Migration `0012_terminations`, entity, repository

**Files:** Create `services/job-service/migrations/0012_terminations.{up,down}.sql`; Modify `internal/entity/contract.go`, `internal/repository/contracts.go`, `internal/repository/store.go` (job reopenings), `internal/repository/chain.go`; Test `internal/usecase/termination_migration_integration_test.go`

**Interfaces:**
- `entity.Contract` + `TerminatedBy string json:"terminated_by"`, `TerminationReason string json:"termination_reason"`.
- `entity.TerminationNote{ID, ContractID, AccountID uuid.UUID; Kind, Role, ReasonCode, Text string; At time.Time}`; `entity.JobReopening{ID, JobID, ContractID, ActorID uuid.UUID; DeadlineBefore, DeadlineAfter string; At time.Time}`.
- `*repository.Tx`: `InsertTerminationNote` (`ErrAlreadyResponded` khi trùng `(contract, kind)`), `WithdrawProposal(ctx, id, now)`, `LatestContractForJob(ctx, jobID)`, `InsertJobReopening`; `*repository.Store`: `TerminationNotes(ctx, contractID)`, `TerminatedOn(ctx, jobID, accountID) (bool, error)`; `*repository.Tx.TerminatedOn` (cùng câu, trong transaction).

- [x] **Step 1: Test (failing).** `TestTerminationMigration_Constraints`: `contracts.status` nhận `terminated`; note kind lạ bị CHECK; note thứ hai cùng `(contract, kind)` bị unique; `contract_termination_notes` và `job_reopenings` từ chối UPDATE, DELETE, TRUNCATE (`55000`); `chain_events` nhận kind `termination_note`; `0012.down` từ chối khi có note (transaction rồi rollback).
- [x] **Step 2:** chạy trên `job-test-pg` chưa migrate 0012. Expected: FAIL.
- [x] **Step 3: Code.** Migration (nới CHECK `contracts.status`, hai cột mới có CHECK, hai bảng, index FK, trigger, nới `chain_events_kind_check`; down trả lại như cũ khi rỗng), entity, repository, nguồn chuỗi thứ tám trong `unchainedSQL`.
- [x] **Step 4:** migrate lên 12, PASS.
- [x] **Step 5: Commit.** `feat(job-service): termination and reopening tables (migration 0012)`

### Task 2: `Terminate`, `RespondToTermination`, các chỗ chặn liên quan

**Files:** Modify `internal/usecase/{contract.go,contract_usecase.go,errors.go,events.go,board_usecase.go,proposal_usecase.go,invitation_usecase.go,access.go}`; Test `internal/usecase/termination_integration_test.go`, `contract_test.go`

**Interfaces:**
- `ContractUsecase.Terminate(ctx, v Viewer, id uuid.UUID, reasonCode, explanation string) (*ContractView, error)`; `RespondToTermination(ctx, v, id, text) (*ContractView, error)`.
- `ContractView.Termination *TerminationView` = `{by_role, reason_code, explanation, at, response: {role, text, at} | null}`, nil khi chưa chấm dứt.
- Lỗi: `ErrAlreadyResponded`, `ErrTerminatedOnJob`. Topic: `TopicContractTerminated`, `TopicContractTerminationResponse`.
- `validateTermination(role, code, text) error` (thuần).

- [x] **Step 1: Test (failing).**
  - `TestValidateTermination_ReasonByRole` (client `late` được, freelancer `late` 400; mã lạ 400; giải thích 0/501 ký tự, RLO 400).
  - `TestContractTerminate_Freelancer_TerminatedProposalWithdrawnClientTold` (trạng thái, `terminated_by`, log `signed → terminated`, note, đề xuất `withdrawn`, một `job.contract_terminated` cho client; payload chỉ khoá cho phép; job vẫn `closed/hired`).
  - `TestContractTerminate_Client_FreelancerTold`.
  - `TestContractTerminate_Twice_OneNoteOneEvent` (cả cùng bên lẫn bên kia gọi lần hai).
  - `TestContractTerminate_NotSigned_InvalidState_ModeratorForbidden_StrangerNotFound`.
  - `TestContractCancel_Signed_InvalidState` (sửa test cũ đang huỷ hợp đồng đã ký sang `Terminate`).
  - `TestContractTerminate_BoardWriteAfter_BoardLocked`.
  - `TestTerminationResponse_OtherPartyOnce_TerminatorToldAndRefused` (bên chấm dứt 403, lần hai `ErrAlreadyResponded`, một sự kiện).
  - `TestProposalSubmit_FormerContractor_TerminatedOnJob`; `TestInvite_FormerContractor_Skipped`.
  - `TestContractGet_TerminationVisibleToBothAndModerator`.
- [x] **Step 2:** chạy. Expected: FAIL.
- [x] **Step 3: Code.** `lockedBoard` và `BoardView.Locked` coi `terminated` như `cancelled`.
- [x] **Step 4:** PASS; cả bộ `-p 1 -cover`.
- [x] **Step 5: Commit.** `feat(job-service): terminate a signed contract, with a reason and a reply`

### Task 3: `Reopen` và G2

**Files:** Modify `internal/usecase/{job_usecase.go,revisions.go,events.go,access.go}`; Test `internal/usecase/reopen_integration_test.go`

**Interfaces:** `JobUsecase.Reopen(ctx, v Viewer, id uuid.UUID, deadline string) (*entity.Job, error)`; `TopicJobReopened = "job.reopened"`; `addRevision(...)` tách từ `recordRevision` để ghi revision và cờ xác nhận lại mà không phát `job.updated`.

- [x] **Step 1: Test (failing).**
  - `TestJobReopen_AfterTermination_OpenAndApplicantsTold` (job `open`, `close_reason` rỗng, một `job_reopenings`, `job.reopened` tới ứng viên còn sống chưa bị loại, không tới người bị loại và freelancer cũ).
  - `TestJobReopen_NewDeadline_RevisionAndReconfirm_NoJobUpdated`; `TestJobReopen_SameDeadline_NoRevision`.
  - `TestJobReopen_NotAfterTermination_InvalidState` (job `open`, đóng bởi client, đóng `hired` còn hợp đồng `signed`, hợp đồng gần nhất `cancelled`).
  - `TestJobReopen_BadDeadline_400`, `TestJobReopen_NotOwner_NotFound`, `TestJobReopen_Twice_NoSecondEvent`.
  - `TestReadAccess_TerminatedFreelancer_NDAJobReopened_Summary` (người khác đã ký NDA vẫn đọc đầy đủ).
  - `TestJobReopen_ThenHireAgain_NewContract` (tạo hợp đồng mới cho đề xuất khác được).
- [x] **Step 2–4:** FAIL → code → PASS.
- [x] **Step 5: Commit.** `feat(job-service): reopen a job after its contract was terminated`

### Task 4: Nháp thay thế và tiến độ theo milestone

**Files:** Modify `internal/usecase/{contract_usecase.go,board.go,board_usecase.go}`; Test `contract_integration_test.go`, `board_test.go`, `board_integration_test.go`

**Interfaces:** `ContractUsecase.Create(ctx, v, jobID, proposalID uuid.UUID, copy *CopyFrom)`; `CopyFrom{ContractID uuid.UUID; MilestoneSeqs []int}`; `BoardView.MilestoneProgress []MilestoneProgress` (`{seq, percent, units_total}`); `MilestoneSummaries(cols, cards, items, milestones, now) []MilestoneProgress` (thuần).

- [x] **Step 1: Test (failing).**
  - `TestMilestoneSummaries_PerMilestone` (thẻ không gắn milestone không tính; milestone không thẻ → 0/0).
  - `TestContractCreate_CopyFromTerminated_TermsAndChosenMilestones` (đánh số lại, hạn đã qua vẫn tạo được nháp; gửi thì 400 `due_date`).
  - `TestContractCreate_CopyFrom_NotTerminatedOrOtherJob_400` (khi làm: mọi trường hợp đều 400 `copy_from.contract_id`, không lộ hợp đồng có tồn tại hay không), `TestContractCreate_CopyFrom_BadSeqs_400`.
  - `TestBoardGet_MilestoneProgress`.
- [x] **Step 2–4:** FAIL → code → PASS.
- [x] **Step 5: Commit.** `feat(job-service): a replacement draft copies the terminated contract`

### Task 5: Handler, route, mã lỗi

**Files:** Modify `internal/handler/{contracts.go,handler.go,response.go}`; Test `internal/handler/contracts_test.go`, `handler_test.go`

**Route:** `POST /contracts/:id/terminate {reason_code, explanation}`, `POST /contracts/:id/termination-response {text}`, `POST /jobs/:id/reopen {deadline}` (đều `requireIdentity`, limiter `write`); `POST /jobs/:id/contracts` nhận `copy_from`. Lỗi: `ALREADY_RESPONDED` 409, `TERMINATED_ON_JOB` 409.

- [x] **Step 1–4:** test handler (route có limiter, body sai 400, lỗi map đúng mã) → code → PASS.
- [x] **Step 5: Commit.** `feat(job-service): terminate, reply and reopen routes`

### Task 6: notification-service

**Files:** Modify `services/notification-service/internal/usecase/build.go`, `internal/consumer/consumer.go`, `README.md`; Test `internal/usecase/build_dot3_test.go`, `internal/consumer/consumer_test.go`

- [x] **Step 1: Test (failing).** `job.contract_terminated` / `job.contract_termination_response` → mỗi `recipient_ids` một thông báo, `data` đúng khoá `job_id, job_title, contract_id, version`; `job.reopened` → mỗi `applicant_ids` một thông báo, `data` = `job_id, job_title, fields, important`; payload thiếu `contract_id` → `ErrPermanent`; danh sách binding có ba key.
- [x] **Step 2–4:** FAIL → code → PASS.
- [x] **Step 5: Commit.** `feat(notification-service): termination, reply and reopen notifications`

### Task 7: web — lib

**Files:** Modify `apps/web/lib/{contracts.ts,jobs.ts,notifications.ts,api.ts,boards.ts}` (+ test)

- `ContractStatus` thêm `terminated`; `TERMINATION_REASONS` (mã, nhãn VN/EN, câu mẫu, vai); `reasonsFor(role)`; `useContractMutations` thêm `terminate`, `respond`; `create` nhận `copyFrom`; `ContractView.termination`; `BoardView.milestone_progress`.
- `useJobMutations().reopen({jobId, deadline})`; `reopenDeadline(job, today)` (hạn cũ nếu còn hợp lệ, không thì hôm nay + `duration_days`, kẹp 365).
- Chuông: ba kind mới (chữ + nơi mở). Mã lỗi `TERMINATED_ON_JOB`, `ALREADY_RESPONDED`; `BOARD_LOCKED` đổi chữ (Q15). Lý do bỏ qua lời mời `former_contractor`.

- [x] **Step 1–4:** test thuần (`reasonsFor`, `reopenDeadline`, chữ và đích của ba kind) → code → PASS.
- [x] **Step 5: Commit.** `feat(web): termination, reopen and replacement in the client libraries`

### Task 8: web — màn hợp đồng

**Files:** Modify `apps/web/app/components/contracts/{ContractDetail.tsx,BoardTab.tsx,BoardView.tsx,ContractsView.tsx}` (+ test); `apps/web/app/components/workspace/DashboardView.tsx` (`openJob` nhận `ai-matching`)

- Hợp đồng `signed`: nút "Chấm dứt hợp đồng" (thay "Huỷ hợp đồng") mở `TerminateDialog` (Q17, cảnh báo "có hiệu lực ngay, bảng task sẽ khoá").
- Hợp đồng `terminated`: khung "Đã chấm dứt" (ai, lý do, giải thích, thời điểm, giải trình hoặc ô giải trình cho bên bị chấm dứt); với client: "Mở lại job để tìm người mới" và "Mời người thay thế", cùng mở `ReopenDialog` (hạn chót điền sẵn), xong thì mở trang ứng viên hoặc AI Matching của job.
- Tab bảng vẫn có khi `terminated`; chữ khoá theo Q15. Danh sách hợp đồng: `terminated` vào nhóm "Đã đóng".

- [x] **Step 1–4:** test (nút theo trạng thái và vai, lý do theo vai, câu mẫu không ghi đè, payload; khung đã chấm dứt cho hai bên; giải trình một lần; mở lại gửi `deadline` và điều hướng đúng) → code → PASS.
- [x] **Step 5: Commit.** `feat(web): terminate a contract and continue the job`

### Task 9: web — thuê người thay thế, ứng tuyển, lời mời

**Files:** Modify `apps/web/app/components/client/{JobApplicantsView.tsx,InviteDialog.tsx}`, `apps/web/app/components/freelancer/FreelancerApplyJobView.tsx` (+ test)

- "Thuê" trên job có hợp đồng `terminated` gần nhất: hộp "Chép từ hợp đồng trước" (mặc định bật), danh sách milestone cũ kèm % (Q14), tick sẵn theo Q14 → `create({copyFrom})`.
- Trang ứng tuyển: 409 `TERMINATED_ON_JOB` hiện câu rõ ràng. Lời mời: lý do bỏ qua `former_contractor`.

- [x] **Step 1–4:** test → code → PASS.
- [x] **Step 5: Commit.** `feat(web): hire a replacement from the terminated contract`

### Task 10: E2E và kiểm tra toàn bộ

**Files:** Modify `services/asset-service/test/e2e/e2e_job.py` (đoạn 23), README E2E; các test cũ đang huỷ hợp đồng đã ký (21, 22k) chuyển sang chấm dứt.

- [x] **Step 1:** Viết đoạn 23 nối tiếp 22: F1 chấm dứt (lý do sai vai 400; đúng 200; lần hai 200 không thêm sự kiện); bảng 409 `BOARD_LOCKED`; C nhận `job.contract_terminated`; giải trình của C (bên bị chấm dứt) một lần; F1 nộp lại 409 `TERMINATED_ON_JOB`; mở lại với hạn cũ đã qua 400, hạn mới 200; ứng viên còn sống nhận `job.reopened`, người bị loại không; F1 đọc job NDA chỉ tóm tắt; thuê F2 với `copy_from`; proof có `termination_note` ANCHORED, không chữ giải thích.
- [x] **Step 2: Chạy** những gì chạy được ở session: Go job-service và notification-service (`-p 1 -cover`), Vitest, `tsc`, lint, build; `py_compile` cho E2E. E2E và `-race` chạy trên máy dev (session cloud không build được image, xem HANDOVER).
- [x] **Step 3: Commit.** `test(job-service): termination and reopen E2E`

### Task 11: Tài liệu, review, dừng

**Files:** Create `docs/decisions/019-contract-termination-reopen.md` (Proposed); Modify `services/job-service/HANDOVER.md` (trạng thái, nguyên tắc 52+, bản đồ code, API, việc còn mở, UAT U59+), spec Đợt 3 (B đã làm), backlog mục 4, `services/notification-service/README.md`.

- [x] **Step 1:** Viết tài liệu. UAT đề xuất: U59 freelancer chấm dứt; U60 client chấm dứt và lý do riêng; U61 giải trình; U62 bảng khoá; U63 mở lại và hạn chót; U64 thông báo ứng viên (người bị loại không nhận); U65 mời người thay thế; U66 nháp chép milestone; U67 freelancer cũ không ứng tuyển lại và chỉ thấy tóm tắt job NDA.
- [x] **Step 2:** `graphify update .` (bản 0.9.61).
- [x] **Step 3:** Commit `docs(job-service): Đợt 3 part B, ADR-019 proposed` và `chore(graph): refresh graphify`.
- [x] **Step 4:** Tự review cả Phần B. Lỗi Critical/Important sửa theo TDD; Minor ghi lại.
- [x] **Step 5:** Push, báo cáo owner bằng số liệu thật, dừng. Không sang Phần C.
