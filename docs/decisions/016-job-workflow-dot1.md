# ADR-016 — Quy trình job không cần hợp đồng (Đợt 1): xem ứng viên, mời ứng tuyển, sửa job, báo NDA mới

- **Trạng thái:** Accepted (21/10/2026). Owner duyệt phần A ngày 20/10. Ngày 21/10 owner duyệt phần B, ADR này và kết quả UAT U28–U35 (8/8 đạt).
- **Người quyết định:** Tuan (owner); đề xuất bởi Claude Code
- **Spec:** [Đợt 1 design](../superpowers/specs/2026-10-20-dot1-quy-trinh-job-design.md) (D1–D20). **Plan:** [Đợt 1 plan](../superpowers/plans/2026-10-20-dot1-quy-trinh-job.md) (T1–T15).
- **Yêu cầu gốc:** mục 3, 4A, 5, 6, 7 (phần xem) và 9 của [backlog 19/10](../backlog/2026-10-19-job-workflow-requests.md), cùng câu trả lời Q1, Q2, Q3, Q5 của owner.
- **Nhánh:** `feature/job-workflow-dot1` (commit `938b30f..` HEAD), tách từ `feature/notifications` tại `25f390e`. Ngày 21/10 nhánh này đã được merge fast-forward vào `feature/notifications` tại `596c738`. Dùng outbox, consumer và chuông của Đợt 0 ([ADR-015](015-notifications-outbox-websocket-auth.md)).

## Bối cảnh

Sau Đợt 0, client đã nhận được thông báo khi có đề xuất, nhưng vẫn chưa làm gì được với ứng viên: chỉ có một drawer liệt kê đề xuất, không có điểm phù hợp, không mời được ai, và chỉ sửa được job qua wizard 5 bước. Freelancer không có màn nào để xem hay rút đề xuất của mình. Khi client sửa job hoặc đổi NDA, người đã ứng tuyển không được báo. Tất cả những việc này đều không cần hợp đồng, nên làm trước Đợt 2.

## Quyết định (tóm tắt D1–D20 của spec)

| # | Quyết định |
|---|---|
| D1 | Thư mục `app/components/project-ui/` (`StatCard`, `FilterTabs`, `ProgressBar`, `ProjectCard`, `DetailsLayout`, thêm `Dialog`) tách từ mockup "Dự án của tôi". Mockup, menu `projects` của cả hai vai và nút mobile đã bị xoá. Mobile giữ nguyên (Q5). |
| D2 | Quản lý job: 4 thẻ số từ `GET /me/jobs/stats`, số trên tab lọc cũng lấy từ đó; thẻ job dùng `ProjectCard`; "N ứng tuyển" và "Ai đã xem / tải" mở trang ứng viên; "Sửa" mở wizard cho nháp, trang sửa cho job đang mở. |
| D3 | NdaGate có câu "Ký NDA không bắt buộc bạn phải ứng tuyển…" ngay trên ô đồng ý (mục 3). |
| D4 | `proposals.client_status` (`new · viewed · shortlisted · rejected`, loại thì không đổi lại). Freelancer chỉ biết qua cờ `rejected` và thông báo `job.proposal_rejected`. |
| D5 | user-service `GET /profile-cards?ids=` (1–50) theo đúng luật hiển thị của `GET /profiles/:username`; hồ sơ private bị bỏ qua. |
| D6 | ai-service `POST /matching/score` cho 1–50 freelancer cho sẵn; BM25 chia cho điểm cao nhất trên toàn chỉ mục; chưa có trong chỉ mục thì `indexed: false`. |
| D7 | `job.invitations`: `invited → viewed → applied` hoặc `declined`; tối đa 20 id mỗi lần, 20 lời mời mỗi 24 giờ và 50 lời mời mỗi job, vượt thì từ chối cả lô (429 `INVITATION_LIMIT`); lời nhắn ≤ 500 ký tự, không có số điện thoại, email hay link liên hệ. |
| D8 | Freelancer có hai màn mới: "Đề xuất của tôi" và "Lời mời". |
| D9 | `DashboardView.openJob(jobId, tab)` cho `apply-job`, `job-applicants`, `edit-job`; cả ba ghi `?job=` lên URL. |
| D10 | Trang ứng viên ba tab (Ứng viên · Đã mời · Ai đã xem / tải), sắp xếp theo điểm phù hợp, giá hoặc lúc nộp; rút gọn, loại có hộp xác nhận; người xem hiện bằng tên và link hồ sơ, không có IP (Q3). |
| D11 | AI Matching chọn tối đa 20 người rồi "Mời N người ứng tuyển"; người đã mời có huy hiệu và không chọn lại được. |
| D12 | `job.job_revisions` chỉ ghi thêm: một dòng mỗi lần sửa job `open` có ít nhất một trong 15 trường được theo dõi đổi (skills so như tập hợp). `important` khi đổi một trong 6 trường Q2, giảm ngân sách cũng tính. |
| D13 | `proposals.reconfirm_revision` và `reconfirmed_at`. Sửa quan trọng gắn cờ mọi đề xuất `submitted` chưa bị loại; "Vẫn giữ" gửi kèm `revision` vừa đọc, lệch thì 409 `JOB_CHANGED`. |
| D14 | Trang sửa job: `ClientPostJobView layout="edit"`, bước 1–3 trên một trang, không lưu nháp trình duyệt; NDA chỉ xem kèm nút "Tạo phiên bản NDA mới"; có người ứng tuyển thì hộp xác nhận liệt kê từng trường cũ → mới. |
| D15 | Payload sự kiện chỉ có id, tiêu đề, tên trường, số phiên bản và danh sách người nhận; không bao giờ có giá trị, lời nhắn mời hay nội dung NDA. |
| D16 | `job.nda_version_created` cho mọi người đã ký bất kỳ phiên bản nào cộng người có đề xuất `submitted`, trừ chủ job; danh sách rỗng vẫn phát (`recipient_ids: []`). |
| D17 | NdaGate có nút "So sánh với bản bạn đã ký (phiên bản K)"; ghép điều theo tiêu đề (trim, không phân biệt hoa thường, trùng thì theo thứ tự); đổi mức phạt thì một dòng in đậm; PDF hoặc bản không có điều thì "Không so sánh từng điều được; hãy đọc lại toàn bộ". |
| D18 | Gateway: `/me/invitations*` sang job-service; `POST /matching/score` (30/phút/tài khoản); `GET /profile-cards` (120/phút/tài khoản). |
| D19 | notification-service bind cả 4 routing key mới từ phần A, nên phải lên trước job-service (HANDOVER nguyên tắc 30). |
| D20 | Ngoài phạm vi: thuê, hợp đồng, khoá NDA, bảng task (Đợt 2); mobile, email; mời lại sau khi bị từ chối; báo khi từ chối lời mời hay khi xác nhận lại; revision cho tệp đính kèm; khoá lạc quan khi sửa job; cấp độ trong điểm phù hợp; phân trang đề xuất, lời mời, revision; dọn dữ liệu cũ. Không thêm dependency. |

## Quyết định lúc thi công (ngoài D1–D20)

| # | Quyết định | Lý do |
|---|---|---|
| E1 | Chuông mở màn qua sự kiện window `prova:open` (`lib/nav` `requestOpen`/`useOpenRequests`), không truyền setter xuống `DashboardHeader`. | `ClientLayout` render header ngoài `DashboardView` và chưa bao giờ truyền setter điều hướng, nên chuông của Đợt 0 thực ra không điều hướng được. |
| E2 | Query key của điểm phù hợp là `['matching','fit',jobId,ids]`, nằm ngoài gốc `jobs`. | Mọi thao tác ghi job đều invalidate `jobs`; nếu nằm trong đó thì mỗi lần rút gọn lại gọi `/matching/score` (30/phút). |
| E3 | Mọi response cho freelancer về đề xuất của họ (`/me/proposals`, nộp, rút, xác nhận lại) đi qua `toOwnProposal`, không có `client_status`. Sửa sau review phần A (`5ecdce6`), có E2E 19m. | Trước khi sửa, response của nộp và rút để lộ `viewed`/`shortlisted` (trái D4). |
| E4 | `Reconfirm` của tài khoản không phải freelancer là 403 `FORBIDDEN` (giống `Withdraw`); đề xuất đã bị loại là 409 `INVALID_STATE`; danh sách revision giới hạn 200 bản mới nhất; 0008 có thêm CHECK `changed` là object và `reconfirm_revision >= 1`. | Plan chỉ nói 404 cho đề xuất của người khác; đề xuất bị loại thì không còn gì để giữ. |
| E5 | `diffNda` trả kết quả theo thứ tự bản mới; điều bị bỏ đứng ngay sau điều còn giữ mà nó đi theo. Phần so sánh hiện ngay dưới các nút của NdaGate, không mở hộp thoại. | D17 không nói thứ tự. Cách này cho đúng ví dụ của plan và giữ điều thêm ở giữa đúng chỗ. |
| E6 | Trang sửa giữ cột phải của từng bước, chỉ bỏ nút bước; `activeStep` đứng ở 1 nên gợi ý ngân sách AI không chạy và không bao giờ điền đè ngân sách đã đăng. Link `edit-job` của job không còn `open` quay về Quản lý job. | Ít thay đổi nhất trong một file 3.000 dòng. |
| E7 | Hộp xác nhận sửa job hiện mỗi trường một dòng và bỏ dòng trùng. | Ba trường ngân sách cùng nhãn "ngân sách"; giá cố định đổi cả min lẫn max. |
| E8 | Kiểm giá và số ngày dùng chung `proposalTermsError` (`lib/jobs.ts`) cho form ứng tuyển và hộp "Vẫn giữ". | "Kiểm như form ứng tuyển" mà không có bản sao thứ hai. |
| E9 | "Đề xuất của tôi" mở ở tab "Cần xác nhận lại" khi có đề xuất chờ; đề xuất có cờ trên job đã đóng vẫn ở "Đang chờ". | Thông báo `job.updated` đưa freelancer tới màn này; server không cho xác nhận lại trên job đã đóng. |
| E10 | E2E: mục 19 có thêm 19m (phần A 87 check), mục 20 có 8 check (tổng 95); mục 20 dùng lại tài khoản của mục 19. | Đăng ký giới hạn 5 lần/giờ/IP và lượt chạy đã dùng hết. |
| E11 | user-service thêm `/profile-cards` vào `api/openapi.yaml`; bảng route của gateway nằm ở comment đầu `proxy.go`; route từ chối lời mời là `/me/invitations/:iid/decline`. | Contract test của user-service đòi spec khớp route; README gateway không có danh sách route. |
| E12 | Nút "Bộ lọc" không làm gì ở Quản lý job bị xoá. | Nút giả. |
| E13 | Sửa sau self-review phần B (`167728c`): đọc `GET /jobs/:id/revisions` của job NDA ghi `view_details` như đọc chi tiết (fail-closed); "Vẫn giữ" ở job NDA cần đã ký NDA hiện hành, không thì 403 `NDA_REQUIRED`. Có E2E 20i (tổng 96). | Trước khi sửa, người đã ký đọc được mô tả cũ và mới mà không để lại dấu vết, và người chưa ký bản mới vẫn giữ được đề xuất cho một bản job họ không đọc được. |

## Hệ quả

- **API mới (qua gateway, `/api/v1`):**
  - Phần A: `PUT /jobs/:id/proposals/:pid/client-status`, `POST`/`GET /jobs/:id/invitations`, `GET /me/invitations`, `POST /me/invitations/:iid/decline`, `GET /me/jobs/stats`, `GET /jobs/:id/access-log?action=`, `GET /profile-cards?ids=`, `POST /matching/score`.
  - Phần B: `GET /jobs/:id/revisions` (job NDA: ghi `view_details`), `POST /me/proposals/:pid/reconfirm {revision, price_vnd, days}` (job NDA: cần NDA hiện hành); mã lỗi mới `JOB_CHANGED` 409.
- **Sự kiện mới** trên `fdasmart.events`, `schema_version` 1: `job.proposal_rejected`, `job.invitation_created`, `job.updated`, `job.nda_version_created`. notification-service lưu thành 4 loại thông báo cùng tên.
- **Dữ liệu mới:** migration `0007_triage_invitations` (`client_status`, `job.invitations`) và `0008_revisions_reconfirm` (`job.job_revisions` chỉ ghi thêm, `reconfirm_revision`, `reconfirmed_at`; down từ chối khi đã có revision).
- **Web:** trang ứng viên, mời từ AI Matching và từ tab người xem, "Đề xuất của tôi" (kèm xác nhận lại), "Lời mời", trang sửa job, so sánh NDA, đích bấm thông báo mới.
- **Quy ước cho job-service:** nguyên tắc 31–34 trong HANDOVER.
- **Kiểm chứng phần B:**
  - Go job-service `go vet` và `go test -race ./...` xanh, usecase 89.5%.
  - Vitest 460/460 (cả bộ, hạn mặc định 5 giây, chạy lại khi máy rảnh); lint 0 lỗi (9 cảnh báo cũ ở `wallet/*`); typecheck và build qua. Trong lúc làm T12–T13, máy bị chương trình ngoài chiếm 63–85% CPU nên 12–16 test chậm của wizard và dashboard từng quá hạn khi chạy cả bộ; chạy riêng từng file thì xanh.
  - E2E trên `p3e2e`: `e2e_job` 95/95 (thêm 20a–20h), `e2e_p3` 35/35, `e2e_dispute` 137/137, `e2e_escrow` 80/80; sau khi sửa E13, `e2e_job` 96/96 (thêm 20i).

## Việc mở

- **D20:** hợp đồng, khoá NDA, bảng task (Đợt 2); mobile, email; mời lại sau khi bị từ chối; thông báo khi từ chối lời mời hay khi xác nhận lại; revision cho tệp đính kèm; khoá lạc quan khi sửa job (revision ở server luôn đúng); cấp độ trong điểm phù hợp; phân trang đề xuất, lời mời, revision (revision giới hạn 200); dọn dữ liệu cũ.
- **Spec §6:**
  - Lời mời không kiểm được người nhận có phải freelancer không; spam bị chặn bằng hạn mức theo job.
  - `/matching/score` dịch vi→en mỗi lần (khoảng 1 giây CPU); web cache 5 phút.
  - Thẻ hồ sơ đọc từng hồ sơ một (`ponytail:`); dùng `ANY($1)` nếu chậm.
  - Đánh dấu lời mời `viewed` là một UPDATE trên đường đọc job; lỗi chỉ ghi log.
- **Minor để sau:** lời nhắn mời chưa chặn ký tự định dạng Unicode (RLO); chỉ người được mời thấy, dưới dạng chữ thường.
- **CLAUDE.md** (owner duyệt ngày 21/10): đã thêm `job-service` vào bảng "Module đã hoàn tất" với HANDOVER `services/job-service/HANDOVER.md` và các ADR 008, 012, 014, 015, 016.
