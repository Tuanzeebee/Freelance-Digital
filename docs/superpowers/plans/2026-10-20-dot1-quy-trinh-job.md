# Đợt 1: quy trình job không cần hợp đồng: kế hoạch thực hiện

> **Cho agent thực hiện:** BẮT BUỘC dùng sub-skill superpowers:subagent-driven-development (khuyến nghị) hoặc superpowers:executing-plans, làm lần lượt từng task. Các bước dùng checkbox (`- [ ]`).
>
> **Dừng lại cho owner duyệt plan rồi mới code.** Có hai điểm dừng: sau T9 (xong phần A) và sau T15. Không push, không merge.

**Mục tiêu:**
- **Phía client:**
  - thấy ai ứng tuyển, kèm tên, hồ sơ và điểm phù hợp;
  - lọc, rút gọn và loại ứng viên;
  - thấy ai đã xem hoặc tải job NDA;
  - mời freelancer từ AI Matching và từ danh sách người đã xem;
  - sửa job trên một trang.
- **Phía freelancer:**
  - nhận lời mời;
  - được báo khi bị loại, khi job đổi và khi NDA đổi;
  - xác nhận lại hoặc rút đề xuất;
  - so sánh NDA mới với bản mình đã ký.
- **Dọn dẹp:** trang mockup "Dự án của tôi" bị xoá sau khi tách thành component dùng chung.

**Kiến trúc:**
- **job-service:**
  - thêm trạng thái phía client cho đề xuất, bảng lời mời (migration 0007), bảng lịch sử sửa job và cờ xác nhận lại (migration 0008);
  - phát 4 sự kiện mới qua outbox của Đợt 0.
- **notification-service:** biến 4 sự kiện đó thành thông báo.
- **user-service** thêm thẻ hồ sơ theo id; **ai-service** thêm chấm điểm cho một danh sách freelancer cho sẵn. Web gọi cả hai qua gateway.
- **Web:** tách `project-ui/` và dựng các màn mới trên đó.

**Tech stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate · Python 3.11 + FastAPI · Next.js 14 + React Query + Vitest · E2E Python (chỉ stdlib) trên `p3e2e`.

**Spec:** [docs/superpowers/specs/2026-10-20-dot1-quy-trinh-job-design.md](../specs/2026-10-20-dot1-quy-trinh-job-design.md). Các mã D1–D20 bên dưới trỏ vào spec này. Backlog nguồn: [2026-10-19-job-workflow-requests.md](../../backlog/2026-10-19-job-workflow-requests.md).

## Global Constraints

- **Dependency:** không thêm dependency nào, ở mọi module (D20). Cần thêm thì dừng lại hỏi owner.
- **Kiến trúc service:** layer `handler → usecase → repository → entity`. Không service nào gọi thẳng service khác; web gọi user-service và ai-service qua gateway.
- **Lỗi:** luôn wrap kèm context (`fmt.Errorf("X.Y: %w", err)`).
- **SQL:** chỉ dùng tham số. Schema chỉ đổi qua migration. Bảng chỉ-ghi-thêm phải có trigger chặn UPDATE, DELETE và TRUNCATE, cùng dạng 0004/0005.
- **Response:** dùng envelope `{success, data, error, meta}`. Riêng ai-service trả JSON thô như `/matching/match`.
- **Payload sự kiện (D15):** chỉ có id, tiêu đề, tên trường, số phiên bản và danh sách người nhận. Không bao giờ có giá trị cũ/mới, lời nhắn mời, nội dung NDA, mô tả, giá hay số ngày.
- **Freelancer chỉ biết khi bị loại (D4):** không response nào gửi tới freelancer được chứa `client_status`.
- **Trước khi sửa job-service:** đọc `services/job-service/HANDOVER.md`. Rule 29–30 của Đợt 0 vẫn áp dụng: phát sự kiện trong cùng transaction, và notification-service deploy trước.
- **Test Go:**
  - Chạy trong docker, vì AppControl chặn `go test` trên host. Dùng `golang:1.26-alpine` với `GOTOOLCHAIN=local`; chạy `-race` thì dùng `golang:1.26` với `CGO_ENABLED=1`.
  - Build và test lần lượt từng module.
  - Test tích hợp chỉ chạy trên `job-test-pg`, `notif-test-pg` hoặc một Postgres dùng một lần cho user-service; không bao giờ trên DB dev.
  - Tên test dạng `TestUsecaseName_Scenario_ExpectedResult`. Coverage usecase ≥ 80%.
- **Test web:** cuối mỗi task web phải đạt:
  - `npx vitest run` PASS;
  - `npm run lint` 0 lỗi, cảnh báo không tăng (mốc 9);
  - `npm run typecheck` sạch;
  - `npm run build` OK.
- **Câu chữ:** song ngữ VN/EN theo đúng spec §5. Các dòng có ghi chữ trong spec thì chép nguyên văn (D3, D7, D14, D17).
- **E2E:** chỉ chạy trên `p3e2e`, không đụng stack `freelance-digital-*`. Python chỉ dùng stdlib, ghi file với `newline=''`.
- **Commit:**
  - Theo Conventional Commits, scope là `job-service`, `notification-service`, `user-service`, `ai-service`, `api-gateway`, `web`, `e2e` hoặc `docs`.
  - Kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - File giữ nguyên kiểu xuống dòng (CRLF/LF) đang có.
  - Sửa code xong thì chạy `graphify update .`.

## Review Focus

1. **Client đổi trạng thái của đề xuất đã loại, hoặc freelancer nhìn trộm trạng thái.** Đổi từ `rejected` trả 409. `/me/proposals` không bao giờ có `client_status`; rút gọn hay đã xem thì freelancer không biết. Test: `TestSetClientStatus_FromRejected_InvalidState` và `TestHandler_MyProposals_NoClientStatusKey` (T1), E2E 19h.
2. **Lô lời mời đúng ở mép hạn mức, hoặc hai lô gửi song song.** Đã có 19 lời mời trong ngày, gửi thêm lô 2 người thì cả lô bị từ chối, không ghi gì, không phát sự kiện. Hai lô song song không bao giờ vượt 50. Test: `TestInvite_BatchCrossesDailyLimit_NothingWritten`, `TestInvite_ParallelBatches_NeverExceedTotal` (T2), E2E 19f.
3. **Ứng viên có hồ sơ private, đã xoá hoặc chưa có trong chỉ mục AI.** Trang vẫn hiện, kèm "Freelancer (hồ sơ riêng tư)" và "Chưa có dữ liệu"; không lỗi. Test: `TestProfileCards_PrivateSkippedUnlessOwner` (T3), `test_score_unknown_id_not_indexed` (T4), `JobApplicantsView: thiếu thẻ và thiếu điểm vẫn hiện` (T7).
4. **Client sửa job lần nữa trong lúc freelancer đang mở hộp "Vẫn giữ".** Server trả 409 `JOB_CHANGED`, web tải lại phần thay đổi, và freelancer không bao giờ xác nhận một bản chưa xem. Test: `TestReconfirm_StaleRevision_JobChanged` (T10), `MyProposalsView: JOB_CHANGED → tải lại thay đổi` (T13), E2E 20d.
5. **Chi tiết job NDA rò qua lịch sử sửa hoặc qua payload.** Freelancer chưa ký bản hiện tại gọi `GET /jobs/:id/revisions` thì bị chặn như khi đọc chi tiết. Payload `job.updated` không chứa giá trị nào. Test: `TestRevisions_NDAUnsigned_Denied`, `TestUpdate_EventPayload_HasNoValues` (T10), E2E 20f.

---

# Phần A: xem ứng viên và mời ứng tuyển (mục 9, 3, 7, 5)

### Task 1: job-service: trạng thái phía client, thống kê và lọc nhật ký truy cập

**Files:**
- Tạo `services/job-service/migrations/0007_triage_invitations.{up,down}.sql`: làm **cả** phần đề xuất **và** bảng `job.invitations` theo spec §3, để T2 không cần migration riêng. Bản down bỏ bảng rồi bỏ cột.
- Sửa:
  - `internal/entity/{proposal.go,job.go}`;
  - `internal/repository/{proposals.go,nda.go,store.go}`;
  - `internal/usecase/{proposal_usecase.go,events.go,job_usecase.go,nda_usecase.go}`;
  - `internal/handler/{handler.go,proposals.go}`.
- Test:
  - `internal/usecase/triage_integration_test.go`;
  - `internal/handler/proposals_test.go` (thêm case);
  - `internal/repository/migrations_test.go` (thêm 0007).

**Interfaces:**
- Dùng: `enqueueJobEvent`, `proposalEvent`, `lockJob`, `Tx.LockProposal` (Đợt 0, P0).
- **Entity:**
  - `entity.Proposal` thêm `ClientStatus string \`json:"client_status"\`` và `ClientStatusAt *time.Time \`json:"client_status_at"\``.
  - `entity.JobStats{Draft, Open, Closed, NewApplicants, PendingInvitations, NDAOpen int}` với json `draft, open, closed, new_applicants, pending_invitations, nda_open`.
- **Usecase:**
  - Hằng số `clientNew="new"`, `clientViewed="viewed"`, `clientShortlisted="shortlisted"`, `clientRejected="rejected"`.
  - `TopicProposalRejected = "job.proposal_rejected"`.
  - `func (u *ProposalUsecase) SetClientStatus(ctx context.Context, v Viewer, jobID, proposalID uuid.UUID, status string) (*entity.Proposal, error)`:
    - khoá job trước, rồi khoá proposal;
    - người không phải chủ job, hoặc proposal không thuộc job, nhận `ErrNotFound`;
    - job không `open`, proposal không `submitted`, hoặc đang `rejected` mà đổi sang trạng thái khác thì `ErrInvalidState`;
    - `status` lạ thì `ValidationError{"status"}`;
    - đặt lại đúng trạng thái đang có thì không ghi gì;
    - chuyển sang `rejected` thì gọi `enqueueJobEvent(…, TopicProposalRejected, proposalEvent(…))`.
  - `func (u *JobUsecase) Stats(ctx context.Context, v Viewer) (*entity.JobStats, error)`: vai client; đếm job chưa xoá của chính mình. `new_applicants` và `pending_invitations` chỉ đếm trên job `open`.
  - `AccessLog(ctx, v, jobID, cursor, action string)`: `action` nằm ngoài `"" | view_details | download | download_nda` thì `ValidationError{"action"}`.
- **Repository:**
  - `func (t *Tx) SetProposalClientStatus(ctx context.Context, id uuid.UUID, status string, at time.Time) error`;
  - `func (s *Store) JobStats(ctx context.Context, clientID uuid.UUID) (entity.JobStats, error)`: một query duy nhất;
  - `Store.AccessLog(ctx, jobID, action, after, limit)`.
- **Handler:**
  - `PUT /api/v1/jobs/:id/proposals/:pid/client-status` với body `{status}`, limiter mới `triage := h.rateLimit("triage", 120, time.Minute)`.
  - `GET /api/v1/me/jobs/stats` (read).
  - `GET /me/proposals`: mỗi item thành `{proposal, job_title, job_status, rejected}`. `proposal` nhúng `entity.Proposal` và che `ClientStatus`, `ClientStatusAt` bằng trường `*struct{}` có `omitempty`, đúng cách `publicJob` đang làm.
  - `?action=` truyền xuống `AccessLog`.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  TestSetClientStatus_NewToShortlisted_Saved: client_status=shortlisted, client_status_at≠nil, outbox không có job.proposal_rejected
  TestSetClientStatus_ShortlistedToViewed_Unshortlists
  TestSetClientStatus_Reject_EnqueuesRejected: payload đúng khoá {event_id,schema_version,job_id,job_title,client_id,proposal_id,freelancer_id,occurred_at}
  TestSetClientStatus_FromRejected_InvalidState: rejected → shortlisted/viewed → ErrInvalidState; rejected → rejected → không lỗi, không có event thứ hai
  TestSetClientStatus_NotOwner_NotFound / _ProposalOfOtherJob_NotFound / _ClosedJob_InvalidState / _Withdrawn_InvalidState / _BadStatus_Validation
  TestStats_CountsOnlyOwnLiveJobs: 1 nháp, 2 open (1 nda), 1 closed, 1 đã xoá; 3 đề xuất new (1 trên job closed) → {draft:1, open:2, closed:1, new_applicants:2, nda_open:1}
  TestStats_PendingInvitations_InvitedAndViewedOnOpenJobs: chèn thẳng 4 lời mời invited/viewed/applied/declined + 1 invited trên job closed → pending_invitations=2
  TestAccessLog_FilterByAction: 2 view_details + 1 download_nda → action=download_nda trả 1; action=x → ValidationError
  TestHandler_MyProposals_NoClientStatusKey: JSON của item không có chuỗi "client_status"; có "rejected":false, và "rejected":true khi đã bị loại
  TestMigration0007_UpDown
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Dựng `job-test-pg` theo HANDOVER §5 rồi chạy:
  ```bash
  MSYS_NO_PATHCONV=1 docker run --rm --network job-test -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod \
    -w /src/services/job-service -e GOTOOLCHAIN=local -e TEST_DATABASE_URL='postgres://t:t@job-test-pg:5432/t?sslmode=disable' \
    golang:1.26-alpine go test ./internal/... -run 'ClientStatus|Stats|AccessLog_Filter|MyProposals_NoClientStatus|0007' -v
  ```
  Mong đợi: FAIL.
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy `./...` với `-race`** (image `golang:1.26`, `CGO_ENABLED=1`). Mong đợi: PASS, kể cả toàn bộ test cũ; coverage usecase ≥ 80%.
- [ ] **Bước 5: commit** `feat(job-service): client-side proposal status, job stats and access-log filter`.

### Task 2: job-service: lời mời ứng tuyển

**Files:**
- Tạo:
  - `internal/entity/invitation.go`;
  - `internal/repository/invitations.go`;
  - `internal/usecase/invitation_usecase.go`;
  - `internal/handler/invitations.go`.
- Sửa:
  - `internal/usecase/{proposal_usecase.go,job_usecase.go,events.go,errors.go}`;
  - `internal/handler/handler.go`: hàm `New` thêm tham số và đăng ký route; `fail` map lỗi mới;
  - `main.go`.
- Test:
  - `internal/usecase/invitation_integration_test.go`;
  - `internal/handler/invitations_test.go`.

**Interfaces:**
- Dùng: bảng `job.invitations` (migration 0007, T1), `LinkFlags`, `lockJob`, `enqueueJobEvent`.
- **Entity:** `entity.Invitation{ID, JobID, FreelancerID uuid.UUID; InvitedBy uuid.UUID \`json:"-"\`; Message, Status string; CreatedAt, UpdatedAt time.Time}`.
- **Usecase:**
  - Hằng số `maxInvitesPerCall = 20`, `maxInvitesPerDay = 20` (cửa sổ trượt 24 giờ theo `created_at`), `maxInvitesPerJob = 50`, `maxInviteMessage = 500` (đếm ký tự sau khi trim).
  - `TopicInvitationCreated = "job.invitation_created"`. `jobEvent` thêm `FreelancerIDs []uuid.UUID \`json:"freelancer_ids,omitzero"\``.
  - `type InviteResult struct { Invited []entity.Invitation \`json:"invited"\`; Skipped []SkippedInvite \`json:"skipped"\` }` và `type SkippedInvite struct { FreelancerID uuid.UUID \`json:"freelancer_id"\`; Reason string \`json:"reason"\` }`, với `Reason` ∈ `already_invited | already_applied | own_account`.
  - `type InvitationLimitError struct{ DailyLeft, TotalLeft int }`; handler trả 429 `INVITATION_LIMIT`, details `{daily_left, total_left}`.
  - `type InvitationWithJob struct { Invitation *entity.Invitation \`json:"invitation"\`; JobTitle string \`json:"job_title"\`; JobStatus string \`json:"job_status"\` }`.
  - `NewInvitationUsecase(store *repository.Store) *InvitationUsecase` với các hàm:
    - `Invite(ctx, v Viewer, jobID uuid.UUID, ids []uuid.UUID, message string) (*InviteResult, error)`:
      - vai client;
      - chủ job; người khác nhận `ErrNotFound`;
      - job phải `open`, nếu không thì `ErrInvalidState`;
      - `ValidationError` cho: 0 id, hơn 20 id, lời nhắn quá dài, lời nhắn có ký tự điều khiển, hoặc `len(LinkFlags(message)) > 0` (thông báo `"contact details and links are not allowed"`);
      - id trùng trong request được gộp lại;
      - tất cả chạy dưới khoá dòng job; vượt hạn mức thì trả `*InvitationLimitError` và không ghi gì;
      - phát **một** sự kiện, chỉ với những người thật sự được mời. Không ai được mời thì không phát.
    - `ForJob(ctx, v Viewer, jobID uuid.UUID) ([]entity.Invitation, error)`: chủ job; mới nhất trước.
    - `Mine(ctx, v Viewer) ([]InvitationWithJob, error)`: vai freelancer; 100 dòng gần nhất; bỏ job đã xoá.
    - `Decline(ctx, v Viewer, id uuid.UUID) (*entity.Invitation, error)`: chỉ người được mời; người khác nhận `ErrNotFound`.
- **Đổi trạng thái lời mời từ chỗ khác:**
  - `JobUsecase.Get`: viewer là freelancer thì gọi `store.MarkInvitationViewed(ctx, jobID, accountID, now)`, tức chuyển `invited` sang `viewed`. Lỗi chỉ `log.Printf`, không làm hỏng việc đọc job.
  - `ProposalUsecase.Submit`: trong tx gọi `tx.MarkInvitationApplied(ctx, jobID, freelancerID, now)`, chuyển mọi trạng thái khác `applied` sang `applied`.
- **Route:**
  - `POST /api/v1/jobs/:id/invitations` (write)
  - `GET /api/v1/jobs/:id/invitations` (read)
  - `GET /api/v1/me/invitations` (read)
  - `POST /api/v1/me/invitations/:id/decline` (write)

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  TestInvite_TwoFreelancers_CreatedAndOneEvent: 2 dòng invited; outbox 1 dòng job.invitation_created với freelancer_ids=[a,b]; payload không có "message"
  TestInvite_SkipsInvitedAppliedAndSelf: lần 2 mời a → skipped already_invited; f có đề xuất → already_applied; chủ job → own_account; không ai mới → 0 event
  TestInvite_BatchCrossesDailyLimit_NothingWritten: 19 lời mời trong 24h + lô [x,y] → *InvitationLimitError{DailyLeft:1,TotalLeft:31}; count không đổi; 0 event
  TestInvite_TotalLimit50: 50 lời mời cũ hơn 24h → lô [x] → TotalLeft:0
  TestInvite_ParallelBatches_NeverExceedTotal: 45 cũ + 2 goroutine mỗi bên 5 id → tổng ≤ 50, đúng 1 bên lỗi
  TestInvite_MessageWithPhone_Validation: "gọi 0912345678" → ValidationError{"message"}; 501 ký tự → ValidationError
  TestInvite_NotOwner_NotFound / _DraftJob_InvalidState / _FreelancerRole_Forbidden / _21IDs_Validation
  TestGet_InvitedFreelancer_MarksViewed: invited → viewed; applied giữ nguyên; client đọc không đổi gì
  TestSubmit_Invited_MarksApplied (kể cả từ declined)
  TestDecline_FromViewed_Declined / _Applied_InvalidState / _Twice_NoOp / _OtherFreelancer_NotFound
  TestMine_HidesDeletedJobs_NewestFirst
  TestHandler_InviteLimit_429WithDetails: body error.code=INVITATION_LIMIT, details.daily_left, details.total_left
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Dùng lệnh ở T1 với `-run 'Invite|Invitation|MarksViewed|MarksApplied|Decline|Mine_'`.
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy `./...` với `-race`.** Mong đợi: PASS; coverage usecase ≥ 80%.
- [ ] **Bước 5: commit** `feat(job-service): invite freelancers to apply`.

### Task 3: user-service: thẻ hồ sơ theo id, và các route mới ở gateway

**Files:**
- Sửa:
  - `services/user-service/internal/usecase/profile_usecase.go`;
  - `internal/handler/profile_handler.go`;
  - `README.md` (thêm dòng endpoint).
- Sửa:
  - `services/api-gateway/internal/proxy/proxy.go`: bảng chú thích và 4 route;
  - `services/api-gateway/README.md`.
- Test:
  - `services/user-service/internal/usecase/profile_usecase_test.go` (dùng repo giả như `fakeProfileRepo`);
  - test route ở handler;
  - `services/api-gateway/internal/proxy/proxy_test.go`.

**Interfaces:**
- **user-service:**
  - Kiểu `type ProfileCard struct { AccountID uuid.UUID \`json:"account_id"\`; Username, DisplayName, Headline string; AvatarURLs map[string]string; RatingAvg string; RatingCount int; KYCVerified bool; Skills []string }`, json `username, display_name, headline, avatar_urls, rating_avg, rating_count, kyc_verified, skills`.
  - Hằng số `maxProfileCards = 50`.
  - `func (u *ProfileUsecase) GetCards(ctx context.Context, ids []uuid.UUID, viewerID uuid.UUID) ([]ProfileCard, error)`:
    - dùng đúng luật D5;
    - giữ thứ tự id trong request, gộp id trùng;
    - skills lấy từ `ListSkillsByProfiles`, là danh sách tên;
    - đọc từng hồ sơ bằng `GetByAccountID`, kèm comment `ponytail:` về N query.
  - Route `r.Get("/profile-cards", requireIdentity, h.getCards)`. Query `ids` tách bằng dấu phẩy; 0 id, hơn 50 id hoặc id sai đều trả 400 `VALIDATION_ERROR`. Response `{cards}`.
- **Gateway** (đăng ký trước catch-all `/*`):
  - `api.Get("/profile-cards", cfg.RequireAuth, perAccountLimit(120), user)`;
  - `api.Post("/matching/score", cfg.RequireAuth, perAccountLimit(aiPerMinute), ai)`;
  - thêm `"/me/invitations", "/me/invitations/*"` vào vòng lặp route của job-service.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  TestGetCards_PublicAndUnlisted_ReturnedInRequestOrder: ids [b,a] → cards [b,a]; skills là tên
  TestProfileCards_PrivateSkippedUnlessOwner: private c → không có khi viewer≠c; có khi viewer==c
  TestGetCards_UnknownAndDuplicateIDs_Skipped: [a,a,unknown] → [a]
  TestHandler_ProfileCards_Validation: không có ids → 400; 51 id → 400; "x" → 400; không có identity → 401
  TestProxy_ProfileCards_RequiresAuth: không có token → 401; có token → tới user-service
  TestProxy_MatchingScore_RoutedAndLimited: lần thứ 31 trong một phút → 429
  TestProxy_MeInvitations_RoutedToJobService: GET /api/v1/me/invitations và POST /api/v1/me/invitations/x/decline tới job-service
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Chạy user-service rồi tới gateway, lần lượt, trong `golang:1.26-alpine` (`GOTOOLCHAIN=local`): `go test ./internal/... -run 'Cards|ProfileCards|MatchingScore|MeInvitations' -v`.
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy `./...` của cả hai module, lần lượt.** Mong đợi: PASS.
- [ ] **Bước 5: commit** hai commit:
  - `feat(user-service): profile cards by account id`;
  - `feat(api-gateway): route profile cards, match scoring and invitations`.

### Task 4: ai-service: chấm điểm cho danh sách freelancer cho sẵn

**Files:**
- Sửa:
  - `services/ai-service/app/matching/{router.py,schemas.py}`;
  - `services/bm25_index.py`, `services/reranker.py`;
  - `README.md` của matching.
- Test:
  - `app/matching/tests/test_matching_api.py`;
  - `test_bm25_index.py`;
  - `test_reranker.py`.

**Interfaces:**
- **Schema:**
  - `ScoreRequest(title: str ≤120, description: str ≤5000 = "", required_skills: list[str ≤50] ≤15 = [], freelancer_ids: list[str] min 1, max 50)`;
  - `FreelancerScore(id: str, indexed: bool, score: float | None, matched_skills: list[str], summary: str)`;
  - `ScoreResponse(retrieval_method: Literal["bm25", "bm25_translated", "skills_only"], scores: list[FreelancerScore])`.
- **Chỉ mục BM25:**
  - `FreelancerBM25Index.get(profile_id: str) -> dict | None`;
  - `FreelancerBM25Index.scores_for(query_text_en: str, ids: list[str]) -> tuple[dict[str, float], float]`: trả điểm thô của các id có trong chỉ mục và điểm cao nhất trên toàn chỉ mục. Chỉ mục trống thì trả `({}, 0.0)`.
- **Re-rank:** `MatchingReRanker.rerank(..., score_range: tuple[float, float] | None = None)`. Khi có `score_range` thì chuẩn hoá bằng `(lo, hi)` đó và kẹp vào [0, 1]. Khi không có thì giữ hành vi cũ, nên `/match` không đổi.
- **Router:**
  - `@router.post("/score", response_model=ScoreResponse)`.
  - Dịch vi→en như `/match`.
  - Dịch hỏng thì dùng `retrieval_method="skills_only"` và điểm truy hồi bằng 0.
  - Các id có trong chỉ mục: gọi `rerank(candidates, required_skills, "bm25_score", top_k=len(candidates), score_range=(0.0, max_raw))`.
  - Kết quả trả theo **thứ tự id trong request**.
  - Id không có trong chỉ mục: `indexed=False`, `score=None`, `matched_skills=[]`, `summary=""`.
  - `summary` lấy từ `explanation["summary"]`.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  test_score_single_applicant_not_full_retrieval: chỉ mục có 3 người, chấm 1 người khớp yếu → score < điểm của người khớp mạnh nhất khi chấm cả 3 bằng /score
  test_score_keeps_request_order: ids [c,a] → scores[0].id=="c"
  test_score_unknown_id_not_indexed: indexed false, score None
  test_score_translator_down_skills_only: Translator raise TranslationError → retrieval_method=="skills_only"; người khớp kỹ năng vẫn có score>0
  test_score_rejects_51_ids / test_score_rejects_empty_ids: 422
  test_scores_for_returns_corpus_max: max == điểm cao nhất của search(query, len(index))
  test_rerank_score_range_clamps: score_range=(0, 10), raw 12 → retrieval_score_norm 1.0
  test_match_unchanged: các test /match cũ vẫn PASS
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Lệnh: `cd services/ai-service && python -m pytest app/matching/tests -q -k "score or scores_for or score_range"`. Mong đợi: FAIL.
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy `python -m pytest -q` và `ruff check .`** Mong đợi: PASS và sạch.
- [ ] **Bước 5: commit** `feat(ai-service): score a given list of freelancers against a job`.

### Task 5: notification-service: 4 loại thông báo mới

**Files:**
- Sửa:
  - `services/notification-service/internal/usecase/build.go`;
  - `internal/consumer/consumer.go` (bindings);
  - `README.md` (bảng sự kiện).
- Test: `internal/usecase/build_test.go`, `internal/consumer/consumer_test.go` (nếu đã có test bindings).

**Interfaces:**
- **Routing key và kind** (kind trùng tên routing key): `TopicProposalRejected = "job.proposal_rejected"`, `TopicInvitationCreated = "job.invitation_created"`, `TopicJobUpdated = "job.updated"`, `TopicNDAVersionCreated = "job.nda_version_created"`.
- **`jobPayload` thêm:** `FreelancerID uuid.UUID`, `FreelancerIDs []uuid.UUID`, `Revision int`, `ChangedFields []string`, `Important bool`, `Version int`, `RecipientIDs []uuid.UUID`.
- **Mapping**, đúng bảng spec §3; mọi giá trị trong `data` là chuỗi:
  - `job.proposal_rejected` → `freelancer_id`, data `{job_id, job_title}`. Thiếu `freelancer_id` là lỗi vĩnh viễn (`ErrPermanent`).
  - `job.invitation_created` → mỗi phần tử của `freelancer_ids`, data `{job_id, job_title}`.
  - `job.updated` → mỗi phần tử của `applicant_ids`, data `{job_id, job_title, fields: strings.Join(changed_fields, ","), important: "1" hoặc ""}`.
  - `job.nda_version_created` → mỗi phần tử của `recipient_ids`, data `{job_id, job_title, version: strconv.Itoa(version)}`.
  - Danh sách người nhận rỗng thì không tạo thông báo nào và không lỗi.
- **Bindings:** thêm 4 cặp `{ExchangePlatformEvents, key}` (D19).

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  TestBuild_ProposalRejected_TellsFreelancer: 1 thông báo, recipient=freelancer_id, data keys đúng {job_id,job_title}
  TestBuild_ProposalRejected_NoFreelancer_Permanent
  TestBuild_InvitationCreated_OnePerFreelancer: 3 id → 3 thông báo cùng SourceEventID
  TestBuild_JobUpdated_FieldsJoinedImportantFlag: ["description","skills"], important → fields=="description,skills", important=="1"; không important → ""
  TestBuild_NDAVersionCreated_VersionAsString: version 2 → "2"
  TestBuild_ExtraPayloadKeys_NotCopied: payload có "description","message" → không xuất hiện trong data
  TestBindings_IncludeDot1Keys: bindings chứa đủ 4 key mới
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Lệnh: `go test ./internal/... -run 'Build_|Bindings' -v` trong `golang:1.26-alpine` (thư mục `services/notification-service`).
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy `./...` với `-race`.** Mong đợi: PASS.
- [ ] **Bước 5: commit** `feat(notification-service): notify rejections, invitations, job edits and new NDA versions`.

### Task 6: web: `project-ui/`, Quản lý job, xoá mockup

**Files:**
- Tạo `apps/web/app/components/project-ui/`:
  - `StatCard.tsx`, `FilterTabs.tsx`, `ProgressBar.tsx`, `ProjectCard.tsx`, `DetailsLayout.tsx`, `index.ts`;
  - `project-ui.test.tsx`.
- Sửa:
  - `app/components/client/ClientManageJobs.tsx` và test của nó;
  - `lib/jobs.ts`;
  - `app/components/workspace/DashboardView.tsx` và test của nó.
- Xoá:
  - `app/components/workspace/MyProjectsManagementView.tsx`;
  - `app/components/workspace/ProjectDetailsView.tsx`.

**Interfaces:**
- **Component**, style lấy nguyên từ mockup (đọc `MyProjectsManagementView.tsx` và `ProjectDetailsView.tsx` trước khi xoá). Không component nào tự dịch chữ.
  - `StatCard({label: string; value: ReactNode; sub?: ReactNode; icon: LucideIcon; tone?: 'cobalt' | 'emerald' | 'amber' | 'violet'})`.
  - `FilterTabs<T extends string>({tabs: {id: T; label: string; count?: number}[]; active: T; onChange: (id: T) => void; ariaLabel: string})`: `role="tablist"`; mỗi tab là `role="tab"` có `aria-selected`; số đếm là pill.
  - `ProgressBar({value: number; label: string; tone?: 'cobalt' | 'emerald' | 'amber'})`: `role="progressbar"` với `aria-valuenow` (làm tròn, kẹp trong 0–100), `aria-valuemin=0`, `aria-valuemax=100`, `aria-label=label`.
  - `ProjectCard({title: ReactNode; chip?: string; description?: ReactNode; badges?: ReactNode; meta?: {label: string; value: ReactNode}[]; tags?: string[]; actions?: ReactNode; children?: ReactNode})`: `meta` tối đa 4 ô, lưới `grid-cols-2 md:grid-cols-4`.
  - `DetailsLayout({title: ReactNode; badges?: ReactNode; summary?: ReactNode; onBack?: () => void; backLabel?: string; tabs?: ReactNode; aside?: ReactNode; children: ReactNode})`: lưới `lg:grid-cols-3`; phần chính `lg:col-span-2`; `aside` ở cột phải.
- **`lib/jobs.ts`:**
  - kiểu `JobStats`;
  - `jobKeys.stats = ['jobs', 'stats'] as const`;
  - `useMyJobStats()` gọi `GET /me/jobs/stats`.
- **`ClientManageJobs`:**
  - 4 `StatCard` theo D2;
  - `FilterTabs` có số đếm lấy từ stats (`all = draft + open + closed`);
  - mỗi thẻ là `ProjectCard`;
  - nút "Sửa" gọi prop mới `onEditJob(job: JobView)`, chỉ hiện cho nháp và job đang mở;
  - nút ứng viên và nút nhật ký truy cập **giữ** drawer hiện tại (T7 sẽ đổi).
- **`DashboardView`:**
  - xoá import mockup, khối route `projects`, `setProjectSubTab`, hai mục menu `projects`, hai nút "Projects" trên thanh tab mobile, chuỗi `projects`, và `'projects'` trong danh sách tab đã biết;
  - `onEditJob`: nháp thì `setCreatedJob` + `setEditingJob(true)` + tab `post-job`; job đang mở thì tạm đi cùng đường đó cho tới T12.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  FilterTabs: role=tablist; tab active có aria-selected=true; bấm gọi onChange(id); count hiện trong pill
  ProgressBar: value 140 → aria-valuenow=100; value 42.6 → 43
  StatCard / ProjectCard / DetailsLayout: render label/title/meta/aside; onBack hiện nút backLabel
  ClientManageJobs: stats {draft:1,open:2,closed:3,new_applicants:4,pending_invitations:5,nda_open:1} → thẻ "Đang tuyển" 2, "Ứng viên mới" 4, "Lời mời chờ trả lời" 5, "Job NDA đang mở" 1; tab "Tất cả" count 6
  ClientManageJobs: nút "Sửa" có ở nháp và open, không có ở closed; bấm → onEditJob(view)
  DashboardView: không còn mục menu "Dự án của tôi" / "My Projects" cho client và freelancer
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Lệnh: `cd apps/web && npx vitest run app/components/project-ui app/components/client/ClientManageJobs.test.tsx app/components/workspace/DashboardView.test.tsx`.
- [ ] **Bước 3: viết code** theo Interfaces. Sau đó chạy `grep -rn "MyProjectsManagementView\|ProjectDetailsView\|setProjectSubTab" apps/web/app`; mong đợi không còn kết quả.
- [ ] **Bước 4: chạy các bước kiểm tra web ở Global Constraints.**
- [ ] **Bước 5: commit** `feat(web): shared project-ui components on Manage Jobs; drop the My Projects mockup`.

### Task 7: web: trang ứng viên, thẻ hồ sơ, điểm phù hợp, nhật ký truy cập

**Files:**
- Tạo:
  - `apps/web/app/components/client/JobApplicantsView.tsx`;
  - `JobApplicantsView.test.tsx`.
- Sửa:
  - `lib/jobs.ts`, `lib/profile.ts`, `lib/notifications.ts`, `lib/jobs.test.ts`;
  - `app/components/client/{ClientManageJobs.tsx,ClientAIMatchingView.tsx}`;
  - `app/components/workspace/{DashboardView.tsx,DashboardHeader.tsx}`;
  - `app/components/notifications/NotificationBell.tsx` và test của nó.
- Xoá:
  - `app/components/client/JobApplicantsPanel.tsx`;
  - `JobAccessLogPanel.tsx` và `JobAccessLogPanel.test.tsx`. Chuyển các case còn đúng sang `JobApplicantsView.test.tsx`.

**Interfaces:**
- **`lib/profile.ts`:**
  - kiểu `ProfileCard` theo spec §4;
  - `useProfileCards(ids: string[])`: chia id thành từng nhóm 50, query key là danh sách id đã sắp xếp, `staleTime` 60 giây;
  - chuyển `toProfileData` và `initialsOf` từ `ClientAIMatchingView` sang đây, đổi chữ ký thành `toProfileData(p: PublicProfile, fb: {id: string; display_name?: string; avatar_url?: string; title?: string; rating?: number; score?: number})`. `ClientAIMatchingView` gọi bản mới.
- **`lib/jobs.ts`:**
  - `type ClientStatus = 'new' | 'viewed' | 'shortlisted' | 'rejected'`;
  - `Proposal` thêm `client_status?: ClientStatus` và `client_status_at?: string | null`;
  - kiểu `Invitation`;
  - `jobKeys.invitations(id)`, `jobKeys.fit(id, ids)`;
  - `useJobInvitations(jobId)`;
  - `useAccessLogPages(jobId, action?: AccessEntry['action'])`: `useInfiniteQuery` có `?action=&cursor=`, thay cho `useAccessLog`;
  - `useFitScores(job: Job | undefined, ids: string[])`: gọi `POST /matching/score` bằng `fetchRaw` như `matchFreelancers`; `staleTime` 5 phút; `retry: false`;
  - mutation `setClientStatus({jobId, proposalId, status})`;
  - hàm thuần `priceVsBudget(price: number, j: Pick<Job, 'budget_type' | 'budget_min_vnd' | 'budget_max_vnd'>): {kind: 'within' | 'above' | 'below'; pct: number}`, với `pct` là % lệch khỏi biên gần nhất, làm tròn;
  - hàm thuần `sortApplicants(ps: Proposal[], by: 'fit' | 'price' | 'newest', fit: Record<string, number | null>): Proposal[]`. Với `fit`, người có điểm `null` xếp cuối; hai người bằng điểm thì ai nộp trước đứng trước.
- **`JobApplicantsView({lang, job: JobView, initialTab?: 'applicants' | 'invited' | 'viewers', onBack})`:**
  - **Bố cục:** `DetailsLayout`; `aside` có tóm tắt job (ngân sách, hạn chót, số ứng viên).
  - **Tab "Ứng viên":** làm đúng D10.
    - Bấm "Xem chi tiết" lúc trạng thái còn `new` thì gọi `setClientStatus('viewed')`; lỗi bỏ qua.
    - "Loại" mở hộp xác nhận với câu: "Freelancer sẽ được báo là không được chọn. Không hoàn tác được." / "The freelancer will be told they were not selected. This cannot be undone."
    - "Xem hồ sơ" gọi `/profiles/:username` rồi mở `ProfileView`.
  - **Tab "Đã mời":** chỉ đọc ở task này.
  - **Tab "Ai đã xem / tải":** chỉ có khi `visibility === 'nda'`.
    - Tên hành động: "Xem chi tiết" / "Tải tệp {tên}" / "Tải file NDA".
    - Tên tệp lấy theo `attachment_id` từ `job.attachments`; không tìm thấy thì ghi "tệp đã xoá".
- **`DashboardView`:**
  - thêm `openJob(jobId: string, tab: 'apply-job' | 'job-applicants' | 'edit-job')` (D9);
  - tab `job-applicants`, có id job trên URL và được khôi phục khi tải lại; thêm `'job-applicants'` vào danh sách tab đã biết ở cuối file;
  - `ClientManageJobs` thêm prop `onOpenApplicants(job: JobView, tab?: 'applicants' | 'viewers')`, thay cho drawer.
- **Thông báo:**
  - `notificationTarget` trả `{role?, tab, jobId?}`;
  - `job.proposal_submitted` và `job.proposal_withdrawn` đổi đích sang `{role: 'client', tab: 'job-applicants', jobId}`;
  - `NotificationBell` thêm prop `openJob?`, có `jobId` thì gọi `openJob`; `DashboardHeader` truyền xuống.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  priceVsBudget: range 5–10tr, 12tr → {above, 20}; 4tr → {below, 20}; 7tr → {within, 0}; fixed 10tr, 10tr → within
  sortApplicants: fit [0.9, null, 0.5] → [0.9, 0.5, null]; price tăng dần; newest giảm dần
  useFitScores: body có freelancer_ids theo thứ tự; dùng fetchRaw (không unwrap envelope)
  JobApplicantsView: 3 đề xuất + 2 thẻ + điểm → tên, % phù hợp (ProgressBar), "trong ngân sách"/"cao hơn ngân sách 20%"
  JobApplicantsView: thiếu thẻ và thiếu điểm vẫn hiện: id không có thẻ → "Freelancer (hồ sơ riêng tư)" không có link; điểm null → "Chưa có dữ liệu"
  JobApplicantsView: lọc "Rút gọn" chỉ hiện shortlisted; số đếm đúng; "Xem chi tiết" trên new → PUT client-status viewed
  JobApplicantsView: "Loại" → hộp xác nhận đúng câu chữ → PUT rejected; thẻ đã loại không còn nút Rút gọn/Loại
  JobApplicantsView: job public → không có tab "Ai đã xem / tải"; job nda → lọc download_nda gọi ?action=download_nda; "Tải thêm" gọi cursor
  JobApplicantsView: tiêu đề/thư có markup '<img src=x onerror=alert(1)>' → không có <img>
  notificationTarget: job.proposal_submitted → {role:'client', tab:'job-applicants', jobId:'J'}
  NotificationBell: mục có jobId → openJob('J','job-applicants')
  DashboardView: ?tab=job-applicants&job=J → tải lại vẫn mở trang ứng viên của J; job 404 → về manage-jobs
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Lệnh: `cd apps/web && npx vitest run app/components/client lib app/components/notifications app/components/workspace`.
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy các bước kiểm tra web ở Global Constraints.**
- [ ] **Bước 5: commit** `feat(web): applicants page with profiles, fit score, shortlist and access log`.

### Task 8: web: mời ứng tuyển, màn của freelancer, dòng giải thích NDA

**Files:**
- Tạo:
  - `apps/web/app/components/client/InviteDialog.tsx`;
  - `app/components/freelancer/{MyProposalsView.tsx,MyInvitationsView.tsx}` cùng test.
- Sửa:
  - `lib/jobs.ts`, `lib/notifications.ts` và test;
  - `app/components/client/{ClientAIMatchingView.tsx,JobApplicantsView.tsx}` và test;
  - `app/components/freelancer/NdaGate.tsx` và test;
  - `app/components/workspace/DashboardView.tsx`.

**Interfaces:**
- **`lib/jobs.ts`:**
  - `MyProposal` thêm `rejected: boolean`;
  - kiểu `MyInvitation {invitation: Invitation; job_title: string; job_status: JobStatus}`;
  - `jobKeys.myInvitations`, `useMyInvitations()`;
  - mutation `invite({jobId, freelancerIds, message})` trả `{invited: Invitation[]; skipped: {freelancer_id: string; reason: string}[]}`;
  - mutation `declineInvitation(id)`;
  - `MAX_INVITE_MESSAGE = 500`, `MAX_INVITES_PER_CALL = 20`.
- **`InviteDialog({lang, jobId, freelancerIds: string[], onClose, onDone})`:**
  - ô lời nhắn có bộ đếm ký tự;
  - lỗi `INVITATION_LIMIT` hiện câu "Hôm nay còn mời được {daily_left} người; job này còn {total_left} lời mời" / "You can invite {daily_left} more today; this job has {total_left} invitations left";
  - thành công hiện câu "Đã mời {n} người" và, nếu có, thêm "; {m} người đã được mời hoặc đã ứng tuyển trước đó".
- **`ClientAIMatchingView`:** làm theo D11. Chọn tối đa 20 người; huy hiệu "Đã mời" lấy từ `useJobInvitations`.
- **`JobApplicantsView`, tab "Ai đã xem / tải":** người không có đề xuất đang mở và không có lời mời thì có nút "Mời ứng tuyển", mở `InviteDialog` với một id.
- **`MyProposalsView({lang, onOpenJob(jobId)})`:**
  - `FilterTabs`: Đang chờ (submitted và không bị loại) · Bị loại · Đã rút;
  - mỗi đề xuất là một `ProjectCard` gồm tiêu đề job, giá, số ngày, ngày gửi và huy hiệu;
  - nút "Xem job";
  - nút "Rút đề xuất" có hộp xác nhận.
- **`MyInvitationsView({lang, onOpenJob(jobId)})`:**
  - mỗi lời mời là một `ProjectCard` có lời nhắn (hiện dạng text, giữ xuống dòng) và huy hiệu trạng thái;
  - nút "Xem job & ứng tuyển";
  - nút "Từ chối" cho lời mời `invited` hoặc `viewed`.
- **`DashboardView`:** menu freelancer thêm `my-proposals` ("Đề xuất của tôi" / "My proposals") và `invitations` ("Lời mời" / "Invitations"), cả hai thêm vào danh sách tab đã biết ở cuối file. `onOpenJob` gọi `openJob(jobId, 'apply-job')`.
- **`NdaGate`:** thêm câu D3, chép nguyên văn.
- **Thông báo:** `notificationText` và `notificationTarget` cho `job.proposal_rejected` và `job.invitation_created`, đúng spec §5.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  ClientAIMatchingView: chọn 2 thẻ → "Mời 2 người ứng tuyển"; người đã mời có badge "Đã mời", checkbox disabled; job draft → nút disabled + "Đăng job trước khi mời"; chọn thẻ 21 bị chặn
  InviteDialog: 501 ký tự → nút gửi disabled; INVITATION_LIMIT details {daily_left:1,total_left:31} → đúng câu chữ; kết quả 2 invited + 1 skipped → "Đã mời 2 người; 1 người đã được mời hoặc đã ứng tuyển trước đó"
  JobApplicantsView: viewer không có đề xuất/lời mời → nút "Mời ứng tuyển"; viewer đã ứng tuyển → không có nút
  MyProposalsView: rejected → tab "Bị loại"; "Rút đề xuất" → xác nhận → POST withdraw; "Xem job" → onOpenJob(job_id)
  MyInvitationsView: lời nhắn '<b>x</b>' hiện nguyên văn; "Từ chối" chỉ có ở invited/viewed → POST decline
  NdaGate: có đúng câu D3 (VN và EN)
  notificationText: job.proposal_rejected và job.invitation_created × VN/EN khớp spec §5
  notificationTarget: job.invitation_created → {role:'freelancer', tab:'invitations'}; job.proposal_rejected → {role:'freelancer', tab:'my-proposals'}
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Lệnh: `cd apps/web && npx vitest run app/components lib`.
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy các bước kiểm tra web ở Global Constraints.**
- [ ] **Bước 5: commit** `feat(web): invite freelancers, freelancer proposals and invitations screens, NDA note`.

### Task 9: E2E phần A trên `p3e2e`

**Files:**
- Sửa `services/asset-service/test/e2e/e2e_job.py`: thêm mục 19.
- Sửa `services/asset-service/test/e2e/README.md`: thêm ai-service vào danh sách build, ghi profile `ai`, cập nhật số check.

**Interfaces:**
- Dùng các helper sẵn có: `new_account`, `api`, `http`, `psql`, `open_job`, `notif_wait`.
- **Chuẩn bị:**
  - Bật ai-service: `COMPOSE_PROFILES=worker,chain,ai`.
  - Chạy `services/user-service/scripts/backfill_match_cards.sql`, như README đang hướng dẫn cho đo p95.

**Các check 19a–19l:**
- **19a.** C mời F1, F2 trong một lần gọi: 201, 2 người trong `invited`. F1 nhận `job.invitation_created`, và các khoá trong `data` nằm gọn trong `{job_id, job_title}`.
- **19b.** Mời F1 lần nữa: `skipped` ghi `already_invited`. Mời chính C: `own_account`.
- **19c.** F1 mở `GET /jobs/:id`: lời mời chuyển `viewed` (xem bằng `GET /jobs/:id/invitations` của C).
- **19d.** F1 nộp đề xuất: lời mời chuyển `applied`.
- **19e.** F2 từ chối: `declined`. Từ chối lần nữa: 200. F1 từ chối lời mời đã `applied`: 409.
- **19f.** Mời thêm 18 id ngẫu nhiên (tổng 20 trong ngày), rồi mời thêm 1 id: 429 `INVITATION_LIMIT` với `daily_left=0`. Số dòng trong `job.invitations` của job không đổi.
- **19g.** Lời nhắn "gọi 0912345678": 400.
- **19h.**
  - C đưa đề xuất của F1 vào danh sách rút gọn.
  - `/me/proposals` của F1 không chứa chuỗi `client_status`, và `rejected=false`.
  - C loại đề xuất: F1 nhận `job.proposal_rejected`, và `rejected=true`.
  - Đổi trạng thái tiếp: 409.
- **19i.** `GET /me/jobs/stats` của C đúng số job open, `new_applicants` và `pending_invitations`.
- **19j.** `GET /profile-cards?ids=<F1>,<P>` (P có hồ sơ private): chỉ có thẻ của F1. 51 id: 400. Không có token: 401.
- **19k.** `POST /matching/score` qua gateway: 200; `scores` giữ đúng thứ tự id; id lạ trả `indexed=false`.
- **19l.** Job NDA: F ký NDA rồi tải file NDA. `access-log?action=download_nda` chỉ trả các dòng `download_nda`. `action=x` trả 400.

**Các bước:**

- [ ] **Bước 1: dựng lại stack.**
  - Build lần lượt (một image một lần) job-service, notification-service, user-service, api-gateway và ai-service từ worktree.
  - Chạy migration của job-service (0007).
  - `docker compose -p p3e2e … up -d --no-build`.
  - **notification-service phải lên trước job-service.**
- [ ] **Bước 2: viết mục 19** và chạy `PYTHONIOENCODING=utf-8 python e2e_job.py`. Mong đợi: tất cả PASS (74 cũ + 12 mới = 86/86).
- [ ] **Bước 3: chạy lại `e2e_p3`, `e2e_dispute` và `e2e_escrow`** theo thứ tự này, hoặc tạo lại anvil như README. Mong đợi: 35/35, 137/137, 80/80.
- [ ] **Bước 4: commit** `test(e2e): invitations, triage, profile cards and fit score`.

**⏸ Điểm dừng 1:** phần A đã chạy được và test được. Báo owner kết quả rồi đi tiếp phần B; không chờ duyệt, trừ khi owner đã dặn khác.

---

# Phần B: sửa job và NDA mới (mục 6, 4A)

### Task 10: job-service: lịch sử sửa, cờ xác nhận lại, `job.updated`

**Files:**
- Tạo `migrations/0008_revisions_reconfirm.{up,down}.sql` theo spec §3, có trigger chỉ-ghi-thêm. Bản down từ chối chạy khi bảng đã có dòng, theo cùng cách 0006.
- Tạo `internal/entity/revision.go`, `internal/repository/revisions.go`, `internal/usecase/revisions.go`.
- Sửa:
  - `internal/usecase/{job_usecase.go,proposal_usecase.go,events.go,errors.go}`;
  - `internal/repository/proposals.go`;
  - `internal/entity/proposal.go`;
  - `internal/handler/{handler.go,proposals.go}`.
- Test: `internal/usecase/revisions_integration_test.go`, `internal/usecase/revisions_test.go` (hàm thuần), handler.

**Interfaces:**
- **Entity:**
  - `entity.JobRevision{JobID uuid.UUID \`json:"-"\`; Revision int; Changed map[string][2]any; Important bool; CreatedBy uuid.UUID \`json:"-"\`; CreatedAt time.Time}`, json `revision, changed, important, created_at`;
  - `entity.Proposal` thêm `ReconfirmRevision *int \`json:"reconfirm_revision"\`` và `ReconfirmedAt *time.Time \`json:"reconfirmed_at"\``. Hai trường này được trả cho cả client lẫn freelancer.
- **Usecase, phần thuần (`revisions.go`):**
  - `var trackedFields = []string{"title", "category", "project_type", "level", "skills", "description", "deliverables", "target_audience", "figma_url", "budget_type", "budget_min_vnd", "budget_max_vnd", "duration_days", "deadline", "summary"}`;
  - `var importantFields = map[string]bool{"description": true, "deliverables": true, "budget_type": true, "budget_min_vnd": true, "budget_max_vnd": true, "deadline": true, "duration_days": true, "skills": true}`;
  - `func jobChanges(old, next *entity.Job) (changed map[string][2]any, important bool)`: so skills như tập hợp; giá trị `[old, new]` lấy từ entity.
- **Thay đổi trong `JobUsecase.Update`:**
  - Chụp bản sao job trước `applyInput`.
  - Nếu job `open` và `len(changed) > 0` thì:
    - `rev = tx.MaxRevision(jobID) + 1`, rồi `tx.InsertRevision`;
    - nếu `important` thì `tx.FlagProposalsForReconfirm(ctx, jobID, rev)`, áp cho proposal `submitted` có `client_status <> 'rejected'`;
    - `ids := tx.ActiveApplicantIDs(ctx, jobID)`, tức `submitted` và chưa bị loại;
    - nếu `len(ids) > 0` thì phát `job.updated` với `{revision, changed_fields (sắp xếp), important, applicant_ids}`.
  - `TopicJobUpdated = "job.updated"`. `jobEvent` thêm `Revision int \`json:"revision,omitempty"\``, `ChangedFields []string \`json:"changed_fields,omitzero"\`` và `Important *bool \`json:"important,omitempty"\``. Dùng con trỏ để `false` vẫn có mặt trong payload.
- **Đọc lịch sử:** `func (u *JobUsecase) Revisions(ctx context.Context, v *Viewer, jobID uuid.UUID) ([]entity.JobRevision, error)`. Dùng `readable`; quyền chỉ có phần tóm tắt thì trả lỗi giống phần chi tiết bị khoá (`ErrNDARequired`). Mới nhất trước.
- **Xác nhận lại:** `func (u *ProposalUsecase) Reconfirm(ctx context.Context, v Viewer, proposalID uuid.UUID, revision int, priceVND int64, days int) (*entity.Proposal, error)`:
  - khoá job trước, rồi khoá proposal;
  - không phải chủ proposal thì `ErrNotFound`;
  - không có gì chờ, proposal không `submitted`, hoặc job không `open` thì `ErrInvalidState`;
  - `revision` khác `*ReconfirmRevision` thì lỗi mới `ErrJobChanged`, handler trả 409 `JOB_CHANGED`;
  - giá và số ngày kiểm như `validateProposal`, nhưng bỏ qua thư ứng tuyển;
  - lưu giá và số ngày mới, `reconfirm_revision = NULL`, `reconfirmed_at = now`.
- **Route:**
  - `GET /api/v1/jobs/:id/revisions`, với `requireIdentity` và `read`. Gateway cũng bắt đăng nhập cho đường này (`/jobs/*`);
  - `POST /api/v1/me/proposals/:pid/reconfirm` (write).

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  TestJobChanges_SkillsReorder_NoChange / _BudgetDecrease_Important / _TitleOnly_NotImportant / _Deadline_Important
  TestUpdate_OpenWithApplicants_RevisionFlagAndEvent: sửa description → revision 1 {description:[old,new]}, important; 2 đề xuất reconfirm_revision=1; outbox job.updated applicant_ids 2 id, changed_fields ["description"], important true
  TestUpdate_EventPayload_HasNoValues: payload không chứa mô tả cũ lẫn mới
  TestUpdate_TitleOnly_NoFlag_EventImportantFalse: payload có "important":false; reconfirm_revision vẫn NULL
  TestUpdate_RejectedApplicant_NotFlaggedNotNotified
  TestUpdate_NoApplicants_RevisionNoEvent / _Draft_NoRevision / _SameBody_NoRevision
  TestUpdate_TwiceImportant_FlagOverwritten: revision 1 rồi 2 → reconfirm_revision=2
  TestRevisions_OwnerAndSignedFreelancer_Read / TestRevisions_NDAUnsigned_Denied / _OtherFreelancer_PublicJob_Read
  TestReconfirm_Valid_ClearsFlag: giá/số ngày mới lưu; reconfirm_revision NULL; reconfirmed_at≠nil
  TestReconfirm_StaleRevision_JobChanged / _NothingPending_InvalidState / _OtherFreelancer_NotFound / _ClosedJob_InvalidState / _PriceOutOfRange_Validation
  TestRevisionsTable_UpdateDeleteTruncate_Rejected (trigger)
  TestMigration0008_UpDown
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Dùng lệnh ở T1 với `-run 'JobChanges|Update_|Revisions|Reconfirm|0008'`.
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy `./...` với `-race`.** Mong đợi: PASS; coverage usecase ≥ 80%.
- [ ] **Bước 5: commit** `feat(job-service): job revisions, reconfirmation flag and job.updated`.

### Task 11: thông báo NDA mới và màn so sánh với bản đã ký

**Files:**
- Sửa:
  - `services/job-service/internal/usecase/{nda_usecase.go,events.go}`;
  - `services/job-service/internal/repository/nda_versions.go`.
- Tạo:
  - `apps/web/lib/ndaDiff.ts` và `lib/ndaDiff.test.ts`;
  - `apps/web/app/components/nda/NdaDiffView.tsx`.
- Sửa:
  - `app/components/freelancer/NdaGate.tsx` và test;
  - `lib/notifications.ts` và test.
- Test Go: `internal/usecase/nda_event_integration_test.go`.

**Interfaces:**
- **job-service:**
  - `TopicNDAVersionCreated = "job.nda_version_created"`;
  - `jobEvent` thêm `Version int \`json:"version,omitempty"\`` và `RecipientIDs []uuid.UUID \`json:"recipient_ids,omitzero"\``;
  - `func (t *Tx) NDASignerIDs(ctx context.Context, jobID uuid.UUID) ([]uuid.UUID, error)`: tập `account_id` khác nhau trong `job.nda_acceptances`;
  - trong tx của `CreateNDAVersion`, sau `SaveJob`: người nhận = (`NDASignerIDs` ∪ `SubmittedFreelancerIDs`) trừ chủ job, sắp xếp. Phát sự kiện ngay cả khi danh sách rỗng, với `recipient_ids: []`, vì đây là bằng chứng có phiên bản mới (D16).
- **Web, so sánh NDA:**
  - Kiểu `type NdaDiff = {comparable: false} | {comparable: true; penalty?: [number, number]; articles: {kind: 'added' | 'removed' | 'changed' | 'same'; title: string; old?: string; next?: string}[]}`.
  - Hàm `diffNda(old: NdaTerms, next: NdaTerms): NdaDiff`:
    - trả `comparable: false` khi một trong hai bản là `file`, hoặc một trong hai không có `articles`;
    - ghép điều theo D17;
    - `penalty` chỉ có khi `penalty_vnd` khác nhau.
  - `NdaDiffView({lang, diff})`:
    - điều thêm: viền xanh; điều bỏ: gạch ngang; điều sửa: hiện bản cũ và bản mới;
    - dòng mức phạt in đậm;
    - không so được thì hiện câu D17.
  - `NdaGate`: khi `terms.signed_versions.length > 0 && !terms.accepted`, hiện nút "So sánh với bản bạn đã ký (phiên bản K)". Bấm vào thì tải `useJobNda(jobId, true, K)` rồi hiện `NdaDiffView`.
- **Thông báo:** `notificationText` và `notificationTarget` cho `job.nda_version_created` đúng spec §5, đích là `{role: 'freelancer', tab: 'apply-job', jobId}`.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  TestCreateNDAVersion_EnqueuesRecipients: S1 ký v1 không ứng tuyển, F ký v1 + nộp → recipient_ids=[F,S1] (sắp xếp), version=2, không có chủ job; payload không có articles/text/penalty
  TestCreateNDAVersion_NoSigners_EventWithEmptyList: "recipient_ids":[]
  TestCreateNDAVersion_Failed_NoEvent: ErrNDAChanged / ErrNDAUnchanged → 0 event
  diffNda: thêm điều 3, bỏ điều 2, sửa thân điều 1 → [changed, removed, added]; tiêu đề khác hoa thường vẫn ghép; 2 điều trùng tiêu đề ghép theo thứ tự
  diffNda: penalty 10tr → 20tr → penalty [10000000, 20000000]; file mode → comparable false; articles rỗng → comparable false
  NdaGate: signed_versions [1], current 2, chưa ký → nút "So sánh với bản bạn đã ký (phiên bản 1)" → tải ?version=1 → có "Mức phạt: 10.000.000 ₫ → 20.000.000 ₫" in đậm
  NdaGate: chưa ký bản nào → không có nút so sánh
  notificationText/notificationTarget job.nda_version_created × VN/EN
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Chạy Go như T1 với `-run CreateNDAVersion_`, và `npx vitest run lib/ndaDiff.test.ts app/components/freelancer lib/notifications.test.ts`.
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy `./...` của job-service với `-race`, rồi các bước kiểm tra web ở Global Constraints.**
- [ ] **Bước 5: commit** hai commit:
  - `feat(job-service): announce new NDA versions to signers and applicants`;
  - `feat(web): compare a new NDA with the version you signed`.

### Task 12: web: trang sửa job một trang

**Files:**
- Sửa:
  - `apps/web/app/components/client/ClientPostJobView.tsx` và test của nó;
  - `lib/jobs.ts` và test của nó;
  - `app/components/workspace/DashboardView.tsx`;
  - `app/components/client/ClientManageJobs.tsx`.
- Tạo `app/components/client/EditJobConfirmDialog.tsx`.

**Interfaces:**
- **`lib/jobs.ts`:**
  - `type FieldChange = {field: string; old: unknown; next: unknown}`;
  - `jobChanges(job: Job, input: Record<string, unknown>): FieldChange[]`, theo cùng danh sách trường và luật so skills như `trackedFields` ở T10. Input là kết quả của `toJobInput`;
  - `IMPORTANT_FIELDS: ReadonlySet<string>`, trùng với `importantFields` ở T10;
  - `fieldLabel(field: string, lang): string`, đúng bảng tên ở spec §5;
  - `formatFieldValue(field, value, lang): string`: tiền thì dùng `formatVND`, ngày thì `formatDeadline`, mảng thì nối bằng ", ", rỗng thì "—".
- **`ClientPostJobView`** thêm props `layout?: 'wizard' | 'edit'`, `onSaved?: (job: Job) => void` và `onCancel?: () => void`. Với `layout="edit"`, làm đúng D14:
  - khối bước N (N = 1, 2, 3) render khi `activeStep === N || layout === 'edit'`; ở `edit` cả ba nằm trong một `DetailsLayout`;
  - ở `edit` không bọc các bước trong `AnimatePresence mode="wait"`;
  - không đọc và không ghi nháp trình duyệt;
  - lỗi `VALIDATION_ERROR` cuộn tới đúng ô theo `FIELD_STEP`.
- **`EditJobConfirmDialog({lang, changes: FieldChange[], applicants: number, onConfirm, onCancel})`:**
  - dòng tiêu đề "N freelancer đã ứng tuyển sẽ được thông báo về thay đổi này" / "N freelancers who applied will be told about this change";
  - mỗi thay đổi là một dòng "{nhãn}: {cũ} → {mới}";
  - nếu có trường quan trọng, thêm dòng "Họ sẽ cần xác nhận lại đề xuất vì bạn đổi: {các nhãn quan trọng}" / "They will need to reconfirm because you changed: …".
- **Luồng "Lưu":**
  - không có thay đổi: báo "Không có thay đổi" / "No changes";
  - `applicants_count > 0`: mở hộp xác nhận rồi mới `PUT`;
  - ngược lại thì `PUT` luôn;
  - thành công thì gọi `onSaved`.
- **`DashboardView`:** tab `edit-job`, có id job trên URL, thêm vào danh sách tab đã biết ở cuối file. `ClientManageJobs.onEditJob` mở `edit-job` cho job `open` qua `openJob(id, 'edit-job')`; nháp vẫn mở wizard như T6.

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  jobChanges: đổi thứ tự skills → []; ngân sách 10tr→8tr → [{budget_max_vnd}], IMPORTANT_FIELDS.has → true; title → không quan trọng
  fieldLabel: budget_min_vnd/budget_max_vnd/budget_type → "ngân sách"; formatFieldValue(deadline) dùng formatDeadline
  ClientPostJobView layout=edit: không có thanh bước; ô tiêu đề, mô tả, ngân sách cùng hiện; không có nút "Đăng job"; NDA chỉ đọc + nút "Tạo phiên bản NDA mới"
  ClientPostJobView layout=edit: không thay đổi → "Không có thay đổi", không PUT
  ClientPostJobView layout=edit + applicants_count 3: sửa mô tả → hộp xác nhận "3 freelancer đã ứng tuyển…" + "mô tả: … → …" + dòng xác nhận lại; Huỷ → không PUT; Xác nhận → PUT rồi onSaved
  ClientPostJobView layout=edit: localStorage không có khoá nháp sau khi gõ
  ClientPostJobView layout=wizard: các test cũ vẫn PASS
  DashboardView: Sửa trên job open → tab edit-job, ?job=id; tải lại vẫn ở edit-job
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Lệnh: `cd apps/web && npx vitest run app/components/client lib/jobs.test.ts app/components/workspace`.
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy các bước kiểm tra web ở Global Constraints.**
- [ ] **Bước 5: commit** `feat(web): single-page job edit with change confirmation`.

### Task 13: web: xác nhận lại đề xuất sau khi job đổi

**Files:**
- Sửa:
  - `apps/web/lib/jobs.ts`, `lib/notifications.ts` và test;
  - `app/components/freelancer/MyProposalsView.tsx` và test;
  - `app/components/client/JobApplicantsView.tsx` và test.

**Interfaces:**
- **`lib/jobs.ts`:**
  - `Proposal` thêm `reconfirm_revision: number | null` và `reconfirmed_at: string | null`;
  - kiểu `JobRevision {revision: number; changed: Record<string, [unknown, unknown]>; important: boolean; created_at: string}`;
  - `jobKeys.revisions(id)`, `useJobRevisions(jobId, enabled)`;
  - mutation `reconfirmProposal({proposalId, revision, price_vnd, days})`;
  - hàm thuần `revisionsSince(revs: JobRevision[], since: string): JobRevision[]`: lấy các bản có `created_at > since`, cũ nhất trước.
- **`MyProposalsView`:**
  - thêm tab "Cần xác nhận lại" cho đề xuất có `reconfirm_revision != null`;
  - mỗi đề xuất trong tab hiện khung "Job đã đổi sau khi bạn nộp" / "The job changed after you applied";
  - khung liệt kê `revisionsSince(…, reconfirmed_at ?? created_at)`, mỗi thay đổi là "{nhãn}: {cũ} → {mới}" (dùng `fieldLabel` và `formatFieldValue` của T12);
  - nút "Vẫn giữ đề xuất" mở hộp có giá và số ngày điền sẵn, kiểm như form ứng tuyển, gửi kèm `revision = reconfirm_revision`;
  - nút "Rút" dùng hành động rút có sẵn;
  - nhận `JOB_CHANGED` thì refetch đề xuất và lịch sử, rồi hiện "Client vừa sửa job thêm lần nữa, hãy xem lại thay đổi" / "The client edited the job again; review the changes".
- **`JobApplicantsView`:** thêm huy hiệu "Chờ xác nhận lại" / "Awaiting reconfirmation", và "Đã xác nhận lại lúc {thời gian}" / "Reconfirmed at {time}".
- **Thông báo:** `notificationText` và `notificationTarget` cho `job.updated` đúng spec §5. `fields` tách bằng dấu phẩy, đổi sang nhãn bằng `fieldLabel`, gộp các nhãn trùng nhau (ngân sách).

**Các bước:**

- [ ] **Bước 1: viết test (đang fail).**
  ```text
  revisionsSince: 3 bản, since giữa bản 1 và 2 → [2,3]
  MyProposalsView: reconfirm_revision 2 → tab "Cần xác nhận lại" có khung + "ngân sách: 10.000.000 ₫ → 8.000.000 ₫"
  MyProposalsView: "Vẫn giữ đề xuất" → hộp có giá/số ngày điền sẵn → POST reconfirm {revision:2, price_vnd, days}
  MyProposalsView: JOB_CHANGED → tải lại thay đổi: refetch revisions + proposals, hiện đúng câu
  JobApplicantsView: badge "Chờ xác nhận lại"; reconfirmed_at → "Đã xác nhận lại lúc …"
  notificationText job.updated: fields "budget_min_vnd,budget_max_vnd,description", important "1" → "Client đã sửa job “X”: ngân sách, mô tả — hãy xác nhận lại đề xuất"; EN tương ứng
  notificationTarget job.updated → {role:'freelancer', tab:'my-proposals'}
  ```
- [ ] **Bước 2: chạy test, xác nhận fail.** Lệnh: `cd apps/web && npx vitest run app/components lib`.
- [ ] **Bước 3: viết code** theo Interfaces.
- [ ] **Bước 4: chạy các bước kiểm tra web ở Global Constraints.**
- [ ] **Bước 5: commit** `feat(web): reconfirm or withdraw a proposal after the job changed`.

### Task 14: E2E phần B trên `p3e2e`

**Files:** sửa `services/asset-service/test/e2e/e2e_job.py` (thêm mục 20) và `README.md`.

**Các check 20a–20h:**
- **20a.** C sửa mô tả của job đang mở có 2 người ứng tuyển F1, F2. `job.job_revisions` có revision 1, `important=true`. Cả F1 và F2 nhận `job.updated`, với `data.fields == "description"` và `important == "1"`.
- **20b.** Cả hai đề xuất có `reconfirm_revision=1`. C thấy đúng như vậy ở `GET /jobs/:id/proposals`.
- **20c.** F1 gọi `reconfirm {revision: 1, price_vnd, days}`: 200, cờ được xoá. Gọi lại: 409 `INVALID_STATE`.
- **20d.** C sửa ngân sách: revision 2. F2 gọi `reconfirm` với `revision: 1`: 409 `JOB_CHANGED`. Gọi với `revision: 2`: 200.
- **20e.** C chỉ sửa tiêu đề: có revision, `important=false`, không gắn cờ. F nhận `job.updated` với `important == ""`.
- **20f.**
  - Job NDA: F3 đã ký v1, chưa ký bản hiện tại. F3 gọi `GET /jobs/:id/revisions` thì bị chặn, cùng mã lỗi với khi đọc chi tiết.
  - `data` của `job.updated` không chứa mô tả cũ lẫn mới.
- **20g.** C tạo NDA v2: F (đã ứng tuyển) và S (chỉ ký v1) đều nhận `job.nda_version_created` với `version == "2"`. C không nhận.
- **20h.** psql `UPDATE job.job_revisions …` và `DELETE …` đều báo lỗi từ trigger.

**Các bước:**

- [ ] **Bước 1:** build lại job-service, chạy migration 0008, rồi recreate service.
- [ ] **Bước 2:** viết mục 20 và chạy `e2e_job.py`. Mong đợi: 86 + 8 = 94/94.
- [ ] **Bước 3:** chạy lại `e2e_p3`, `e2e_dispute` và `e2e_escrow`. Mong đợi: 35/35, 137/137, 80/80.
- [ ] **Bước 4: commit** `test(e2e): job edits, reconfirmation and new NDA notices`.

### Task 15: tài liệu

**Files:**
- Tạo `docs/decisions/016-job-workflow-dot1.md` (Proposed): tóm tắt D1–D20, cùng các ruling phát sinh lúc làm.
- Sửa `services/job-service/HANDOVER.md`:
  - rule mới: client_status không được lộ cho freelancer; payload chỉ có tên trường; revision chỉ-ghi-thêm; xác nhận lại phải kèm revision;
  - bảng sự kiện thêm 4 dòng;
  - bản đồ "sửa gì mở file nào";
  - UAT U28–U35 (xem dưới);
  - việc còn mở = D20 và §6 của spec.
- Sửa:
  - `services/notification-service/README.md` (bảng kind);
  - `services/user-service/README.md`;
  - `services/ai-service` README (`/matching/score`);
  - `services/api-gateway/README.md`.
- Sửa `docs/backlog/2026-10-19-job-workflow-requests.md`: mục 3, 4A, 5, 6, 7 (phần xem) và 9 chuyển thành "Đã làm (chờ owner duyệt)".
- Sửa `CLAUDE.md`, bảng module: chỉ khi owner duyệt; ghi đề xuất vào ADR, không tự sửa.

**UAT cho owner:**
- **U28.** Mời 2 freelancer từ AI Matching, rồi xem trạng thái lời mời ở tab "Đã mời".
- **U29.** Freelancer nhận lời mời, mở job (chuyển `viewed`), rồi nộp đề xuất (chuyển `applied`).
- **U30.** Trang ứng viên: điểm phù hợp, sắp xếp, lọc, rút gọn, loại (freelancer nhận thông báo).
- **U31.** Job NDA: tab "Ai đã xem / tải" hiện tên và link hồ sơ, không có IP; mời một người đã xem.
- **U32.** Sửa job đang có ứng viên: hộp xác nhận liệt kê thay đổi; freelancer nhận thông báo.
- **U33.** Freelancer "Vẫn giữ" (đổi giá) và "Rút" sau khi job đổi; client thấy cờ trên thẻ.
- **U34.** Tạo NDA v2: người đã ký nhận thông báo, mở job thấy phần so sánh, rồi ký lại.
- **U35.** Menu "Dự án của tôi" đã biến mất ở cả hai vai; Quản lý job dùng giao diện mới.

**Các bước:**

- [ ] **Bước 1:** viết các tài liệu trên.
- [ ] **Bước 2:** chạy `graphify update .`.
- [ ] **Bước 3: commit** `docs: ADR-016, job-service handover and UAT for wave 1`.

## Thứ tự và điểm dừng

| Task | Phụ thuộc | Mức model khi chạy subagent |
|---|---|---|
| T1 trạng thái client, thống kê | — | trung bình |
| T2 lời mời | migration 0007 ở T1 | trung bình |
| T3 thẻ hồ sơ + gateway | — | trung bình |
| T4 chấm điểm ai-service | — | trung bình |
| T5 notification-service | hợp đồng payload (spec §3) | rẻ |
| T6 project-ui + Quản lý job | `/me/jobs/stats` ở T1 | trung bình |
| T7 trang ứng viên | T1, T3, T4, T6 | mạnh (nhiều file, điều hướng) |
| T8 mời + màn freelancer | T2, T5, T7 | trung bình |
| T9 E2E phần A | T1–T8 | trung bình |
| T10 revision + xác nhận lại | T1 | mạnh (transaction, quyền NDA) |
| T11 NDA mới + so sánh | T5, T10 (cùng `events.go`) | trung bình |
| T12 trang sửa job | T10 | mạnh (file wizard 3.152 dòng) |
| T13 xác nhận lại trên web | T8, T10, T12 | trung bình |
| T14 E2E phần B | T10–T13 | trung bình |
| T15 tài liệu | T14 | rẻ |

**Điểm dừng:**
- Sau T9: báo kết quả phần A.
- Sau T15: cho owner duyệt UAT U28–U35, ADR-016 và cách đưa nhánh lên.

Không push, không mở PR.
