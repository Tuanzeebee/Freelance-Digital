# Đợt 1: quy trình job không cần hợp đồng

- **Ngày:** 20/10/2026.
- **Nhánh:** `feature/job-workflow-dot1`, tách từ `feature/notifications` (Đợt 0). Đợt 1 dùng outbox, consumer và chuông thông báo của Đợt 0.
- **Nguồn yêu cầu:**
  - "Đợt 1" trong [backlog 19/10](../../backlog/2026-10-19-job-workflow-requests.md): mục 9, 3, 7 (phần xem), 5, 6, 4A.
  - Câu trả lời của owner:
    - Q1: **mời ứng tuyển**; freelancer vẫn tự đưa giá và thời gian.
    - Q2: 6 trường bắt xác nhận lại (mô tả, sản phẩm bàn giao, ngân sách, hạn chót, thời gian, kỹ năng). **Cho giảm ngân sách**, nhưng vẫn phải xác nhận lại.
    - Q3: client thấy **tên hiển thị và link hồ sơ** của người đã xem/tải job NDA, **không thấy IP**.
    - Q5: chỉ xoá mockup "Dự án của tôi" bên **web**.
- **Kết quả:** code xong thì ghi ADR-016 (Proposed).
- **Chia hai phần, mỗi phần chạy được và test được riêng:**
  - **Phần A:** mục 9, 3, 7, 5. Đây là phần xem ứng viên và mời ứng tuyển.
  - **Phần B:** mục 6, 4A. Đây là phần sửa job và thông báo NDA mới.

## 1. Quyết định

| # | Quyết định | Nguồn |
|---|---|---|
| D1 | **Thư mục `app/components/project-ui/`** gồm `StatCard`, `FilterTabs`, `ProgressBar`, `ProjectCard`, `DetailsLayout`, tách từ mockup `MyProjectsManagementView`/`ProjectDetailsView`. Component nhận chữ từ bên gọi, không tự dịch; có theme sáng/tối bằng class `dark:` như mockup. Sau khi áp vào màn thật thì **xoá** hai file mockup, mục menu `projects` của cả hai vai, nút "Projects" trên thanh tab mobile, khối route, state `projectSubTab`, cùng test và chuỗi liên quan. App mobile giữ nguyên (Q5). | Backlog + Q5 |
| D2 | **Quản lý job:** 4 `StatCard` (Đang tuyển · Ứng viên mới · Lời mời chờ trả lời · Job NDA đang mở) lấy từ `GET /me/jobs/stats`. Số đếm trên `FilterTabs` cũng lấy từ đó, vì đếm trên các trang đã tải sẽ sai khi danh sách dài. Tab `in_progress`/`completed` vẫn để trống như hiện tại, chờ hợp đồng ở Đợt 2. Thẻ job dùng `ProjectCard`. Nút "N ứng tuyển" và "Ai đã xem / tải" mở **trang ứng viên** thay cho drawer. Thêm nút **"Sửa"**: job nháp mở wizard như cũ, job đang mở mở trang sửa (D14). | Backlog |
| D3 | **Dòng giải thích trong NdaGate (mục 3)**, đặt ngay trên ô "Tôi đồng ý":<br>VI: "Ký NDA không bắt buộc bạn phải ứng tuyển. Dù không ứng tuyển, bạn vẫn phải giữ bí mật những gì đã xem và trả lại hoặc xoá tài liệu đúng thời hạn ghi trong NDA."<br>EN: "Signing the NDA does not commit you to apply. Even if you don't, you must keep what you saw confidential and return or delete the materials within the periods the NDA sets."<br>Câu trong backlog ghi cứng "2 năm / 7 ngày". Câu này thì không, vì client sửa được các điều không khoá, và NDA dạng PDF có điều khoản riêng. | Ruling |
| D4 | **Trạng thái phía client của đề xuất:** thêm cột `client_status` ∈ `new · viewed · shortlisted · rejected` (mặc định `new`) và `client_status_at`. Chuyển trạng thái:<ul><li>`viewed` khi client bấm "Xem chi tiết" lúc đề xuất còn `new`, hoặc khi bỏ khỏi danh sách rút gọn;</li><li>`shortlisted` từ `new` hoặc `viewed`;</li><li>`rejected` thì **không đổi lại được**.</li></ul>Chỉ đổi được khi job đang `open`. **Freelancer chỉ biết khi bị loại:** `/me/proposals` không trả `client_status` mà chỉ trả cờ `rejected`, và chỉ khi loại mới phát sự kiện `job.proposal_rejected`. | Backlog + ruling |
| D5 | **Thẻ hồ sơ:** user-service thêm `GET /api/v1/profile-cards?ids=…` (1–50 id). Endpoint dùng **đúng luật hiển thị của `GET /profiles/:username`**: hồ sơ public và unlisted thì trả về; hồ sơ private thì bỏ qua, trừ khi người gọi chính là chủ hồ sơ. Id không tồn tại cũng bỏ qua. Không đặt endpoint ở `/profiles/cards`, vì "cards" là một username hợp lệ và sẽ đụng route `/profiles/:username`. Freelancer có hồ sơ private hiện là "Freelancer (hồ sơ riêng tư)", không có link. | Q3 + ruling |
| D6 | **Điểm phù hợp:** ai-service thêm `POST /api/v1/matching/score` cho một danh sách freelancer cho sẵn (1–50). Trọng số dùng lại của `MatchingReRanker`. Điểm BM25 được **chia cho điểm BM25 cao nhất của câu truy vấn trên toàn chỉ mục**, không chuẩn hoá min–max trong nhóm; nếu không, một ứng viên đứng một mình luôn được 100%. Khi dịch vi→en hỏng, chỉ tính kỹ năng và đánh giá (`retrieval_method = "skills_only"`). Freelancer chưa có trong chỉ mục trả `indexed: false`, `score: null`. Web ghép thêm lý do "giá so với ngân sách" từ giá đề xuất. Chưa tính cấp độ, vì hồ sơ chưa có trường cấp độ chung. | Backlog + ruling |
| D7 | **Lời mời:** bảng `job.invitations`, unique `(job_id, freelancer_id)`, trạng thái `invited → viewed → applied`, hoặc `→ declined`.<ul><li>**Gửi:** client gửi `POST /jobs/:id/invitations` với tối đa 20 id mỗi lần. Chỉ chủ job gửi được, và job phải `open`. Mỗi job tối đa **20 lời mời trong 24 giờ** và **50 lời mời tổng cộng**. Vượt hạn mức thì **từ chối cả lô** (429 `INVITATION_LIMIT`).</li><li>**Lời nhắn:** ≤ 500 ký tự. Nếu `LinkFlags` bắt được số điện thoại, email hay link liên hệ thì **từ chối** (400). Mô tả job thì chỉ gắn cờ, vì có hàng kiểm duyệt đọc; lời nhắn thì không ai kiểm duyệt.</li><li>**Bỏ qua, không lỗi:** người đã được mời (`already_invited`), người đang có đề xuất (`already_applied`), và chính chủ job (`own_account`).</li><li>**Đổi trạng thái:** freelancer mở trang job thì chuyển `viewed`, nộp đề xuất thì `applied` (kể cả sau khi đã từ chối), bấm "Từ chối" thì `declined`. Đợt này không mời lại được sau khi bị từ chối.</li><li>**Không mở quyền xem:** lời mời không cho xem chi tiết; job NDA vẫn phải ký NDA.</li></ul> | Q1 + backlog |
| D8 | **Màn của freelancer:** menu freelancer bỏ `projects`, thêm hai màn:<ul><li>**"Đề xuất của tôi"** (`my-proposals`): xem các đề xuất, rút đề xuất, và ở phần B thì xác nhận lại.</li><li>**"Lời mời"** (`invitations`): xem lời nhắn, mở job, từ chối.</li></ul>Hiện web **chưa có màn nào** dùng `useMyProposals`, nên freelancer chưa thấy hay rút được đề xuất của mình. | Ruling |
| D9 | **Mở màn theo id job:** `DashboardView` có thêm `openJob(jobId, tab)` cho ba tab `apply-job`, `job-applicants` và `edit-job`. Hàm này dùng lại cơ chế khôi phục từ URL (`useJob`). `notificationTarget` trả thêm `jobId`, và chuông gọi `openJob` khi có `jobId`. Ba tab mới đều ghi id job lên URL (`?job=`), nên tải lại trang vẫn ở đúng màn đó. | Ruling |
| D10 | **Trang ứng viên** (`job-applicants`, của client, dùng `DetailsLayout`) có ba tab:<ul><li>**"Ứng viên":** thẻ hồ sơ, điểm phù hợp (`ProgressBar`) kèm lý do, giá, số ngày, huy hiệu "Được mời", trạng thái phía client. Sắp xếp theo điểm phù hợp (mặc định), theo giá hoặc theo thời gian nộp. Lọc theo Tất cả · Mới · Đã xem · Rút gọn · Đã loại. Hành động: Xem chi tiết, Rút gọn / Bỏ rút gọn, Loại (có hộp xác nhận), Xem hồ sơ.</li><li>**"Đã mời":** lời mời kèm trạng thái.</li><li>**"Ai đã xem / tải":** chỉ có ở job NDA. Hiện tên hiển thị kèm link hồ sơ, hành động dạng chữ dễ đọc, tên tệp, có lọc theo hành động (lọc ở server bằng `?action=`) và nút "Tải thêm". Người chưa ứng tuyển và chưa được mời có nút **"Mời ứng tuyển"**.</li></ul>"Xem hồ sơ" mở `ProfileView` giống AI Matching. | Backlog + Q3 |
| D11 | **AI Matching:** mỗi thẻ có ô chọn. Thanh dưới cùng có nút "Mời N người ứng tuyển", bấm vào mở hộp lời nhắn tuỳ chọn. Người đã được mời có huy hiệu "Đã mời" và không chọn được nữa. Job chưa `open` thì tắt nút và ghi "Đăng job trước khi mời". | Backlog |
| D12 | **Lịch sử sửa job (phần B):** bảng `job.job_revisions(job_id, revision, changed JSONB {field: [old, new]}, important, created_by, created_at)`. Bảng chỉ cho ghi thêm (trigger chặn UPDATE, DELETE, TRUNCATE như `nda_versions`).<ul><li>**Khi ghi:** chỉ ghi khi sửa job `open` và có ít nhất một trường đổi. Sửa nháp hoặc gửi lại y nguyên thì không ghi.</li><li>**Trường được theo dõi:** title, category, project_type, level, skills (so như tập hợp, nên đổi thứ tự không tính là đổi), description, deliverables, target_audience, figma_url, budget_type, budget_min_vnd, budget_max_vnd, duration_days, deadline, summary.</li><li>**`important`:** đúng khi đổi một trong 6 trường Q2, tức description, deliverables, budget_type/min/max, deadline, duration_days, skills. Giảm ngân sách cũng tính là quan trọng.</li><li>**Đọc lịch sử:** `GET /jobs/:id/revisions` dùng **cùng quyền với phần chi tiết job**: chủ job, kiểm duyệt viên, và người có quyền xem đầy đủ (job NDA thì phải đã ký bản hiện tại).</li></ul> | Q2 + backlog |
| D13 | **Xác nhận lại đề xuất (phần B):** thêm cột `proposals.reconfirm_revision` (NULL nghĩa là không có gì chờ) và `reconfirmed_at`.<ul><li>**Khi gắn cờ:** sửa có trường quan trọng thì mọi đề xuất `submitted` chưa bị loại nhận `reconfirm_revision` bằng số revision mới. Đề xuất đã chờ sẵn thì bị ghi đè.</li><li>**"Vẫn giữ":** `POST /me/proposals/:pid/reconfirm {revision, price_vnd, days}`. `revision` là bản freelancer vừa xem; nếu nó khác `reconfirm_revision` (vì client lại sửa trong lúc đó) thì trả 409 `JOB_CHANGED` và web tải lại phần thay đổi. Giới hạn giá và số ngày như khi nộp. Xong thì xoá cờ và ghi `reconfirmed_at`. Không phát sự kiện; client thấy kết quả trên trang ứng viên.</li><li>**"Rút":** dùng API rút có sẵn.</li><li>**Freelancer:** thấy thay đổi (cũ → mới) ở màn "Đề xuất của tôi", lấy từ `GET /jobs/:id/revisions`.</li><li>**Client:** thấy cờ "Chờ xác nhận lại" hoặc "Đã xác nhận lại lúc …" trên thẻ ứng viên.</li></ul> | Q2 + backlog |
| D14 | **Trang sửa job (phần B)** là tab `edit-job` cho job `open`, dùng lại `ClientPostJobView` với `layout="edit"`.<ul><li>**Bố cục:** bước 1–3 hiện liền nhau trên một trang; không có thanh bước, không có bước 4–5, không lưu nháp trên trình duyệt.</li><li>**NDA:** chế độ hiển thị và NDA chỉ để xem, kèm nút "Tạo phiên bản NDA mới" mở `NdaVersionDialog` có sẵn.</li><li>**Bấm "Lưu":** web tự tính danh sách trường đổi. Không đổi gì thì báo "Không có thay đổi". Nếu đã có người ứng tuyển, web hiện hộp xác nhận liệt kê từng trường cũ → mới và ghi rõ: "N freelancer đã ứng tuyển sẽ được thông báo", cùng các trường sẽ bắt họ xác nhận lại.</li></ul> | Backlog |
| D15 | **Payload sự kiện chỉ có id, tiêu đề, tên trường, số phiên bản và danh sách người nhận.** Không bao giờ có giá trị cũ/mới, lời nhắn mời hay nội dung NDA. Lý do giống D3 của Đợt 0: chi tiết job NDA không được rời job-service trong message. Muốn xem phần thay đổi thì vào trong app, nơi đã kiểm quyền. | Ruling (theo Đợt 0 D3) |
| D16 | **NDA mới (mục 4A, phần B):** `CreateNDAVersion` phát `job.nda_version_created` trong cùng transaction. Người nhận là những ai đã ký **bất kỳ** phiên bản nào, cộng người có đề xuất `submitted`, trừ chủ job. Không có ai thì vẫn phát, với `recipient_ids: []`, để dòng outbox ghi lại thời điểm có phiên bản mới. **Bằng chứng đã báo:** cột `created_at` của dòng thông báo (bảng chỉ ghi thêm, Đợt 0 D6) và `published_at` của dòng outbox. Không cần lưu thêm. | Backlog |
| D17 | **So sánh với bản đã ký (phần B):** khi người xem đã ký một phiên bản cũ mà chưa ký bản hiện tại, NdaGate có nút "So sánh với bản bạn đã ký (phiên bản K)", với K là bản mới nhất họ đã ký.<ul><li>**Cách ghép điều:** theo tiêu đề, bỏ khoảng trắng hai đầu và không phân biệt hoa thường; tiêu đề trùng thì ghép theo thứ tự xuất hiện. Kết quả mỗi điều là thêm, bỏ, sửa hoặc giữ nguyên.</li><li>**Mức phạt:** đổi mức phạt thì hiện một dòng in đậm "Mức phạt: X → Y".</li><li>**Khi không ghép được:** nếu một trong hai bản là PDF hoặc không có danh sách điều (bản P0 `nda-v1`), hiện "Không so sánh từng điều được; hãy đọc lại toàn bộ".</li></ul> | Backlog |
| D18 | **Gateway:** thêm<ul><li>`/me/invitations` và `/me/invitations/*` sang job-service;</li><li>`POST /matching/score` (RequireAuth, 30/phút mỗi tài khoản);</li><li>`GET /profile-cards` (RequireAuth, 120/phút mỗi tài khoản).</li></ul>`/jobs/*` và `/me/jobs/*` đã có route sẵn. | Ruling |
| D19 | **Thứ tự deploy:** notification-service phải lên trước job-service. Consumer coi routing key lạ là lỗi vĩnh viễn và đưa vào DLQ (HANDOVER rule 30). Vì vậy phần A **bind luôn cả 4 key mới**, kể cả hai key mà tới phần B mới phát. | HANDOVER |
| D20 | **Ngoài phạm vi:**<ul><li>thuê, hợp đồng, khoá NDA, bảng task (Đợt 2);</li><li>mobile và email;</li><li>mời lại sau khi đã bị từ chối;</li><li>thông báo khi từ chối lời mời hoặc khi xác nhận lại đề xuất;</li><li>ghi revision khi đổi tệp đính kèm;</li><li>khoá lạc quan cho sửa job, nghĩa là bản revision ở server luôn là bản đúng;</li><li>cấp độ trong điểm phù hợp;</li><li>phân trang cho đề xuất, lời mời và revision;</li><li>tự dọn dữ liệu cũ.</li></ul>Không thêm dependency nào. | Ruling |

## 2. Luồng

```
Mời:      AI Matching / tab "Ai đã xem" ─POST /jobs/:id/invitations─▶ job-service ─outbox job.invitation_created─▶
          notification-service ─▶ chuông freelancer ─▶ màn "Lời mời" ─▶ mở job (viewed) ─▶ nộp đề xuất (applied)
Sàng lọc: trang ứng viên ─PUT …/proposals/:pid/client-status─▶ job-service (rejected ⇒ outbox job.proposal_rejected)
Sửa job:  trang sửa ─PUT /jobs/:id─▶ job-service: ghi revision + gắn cờ đề xuất (nếu sửa trường quan trọng) + outbox job.updated
          ─▶ freelancer: "Đề xuất của tôi" ─GET /jobs/:id/revisions─▶ xem thay đổi ─▶ "Vẫn giữ" (reconfirm) | "Rút"
NDA mới:  NdaVersionDialog ─POST /jobs/:id/nda/versions─▶ outbox job.nda_version_created ─▶ freelancer mở job ─▶
          NdaGate: so sánh với bản đã ký ─▶ ký lại
```

Mọi request từ web đều đi qua gateway. Không service nào gọi thẳng service khác.

## 3. Dữ liệu

### job-service, migration `0007_triage_invitations` (phần A)

```sql
ALTER TABLE job.proposals
  ADD COLUMN client_status TEXT NOT NULL DEFAULT 'new' CHECK (client_status IN ('new','viewed','shortlisted','rejected')),
  ADD COLUMN client_status_at TIMESTAMPTZ;
CREATE TABLE job.invitations (
  id UUID PRIMARY KEY, job_id UUID NOT NULL REFERENCES job.jobs(id), freelancer_id UUID NOT NULL,
  invited_by UUID NOT NULL, message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('invited','viewed','applied','declined')),
  created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (job_id, freelancer_id)
);
CREATE INDEX idx_invitations_freelancer ON job.invitations (freelancer_id, created_at DESC);
CREATE INDEX idx_invitations_job_created ON job.invitations (job_id, created_at);
```

### job-service, migration `0008_revisions_reconfirm` (phần B)

```sql
CREATE TABLE job.job_revisions (
  job_id UUID NOT NULL REFERENCES job.jobs(id), revision INT NOT NULL CHECK (revision >= 1),
  changed JSONB NOT NULL, important BOOLEAN NOT NULL, created_by UUID NOT NULL, created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (job_id, revision)
);
-- trigger chặn UPDATE/DELETE và TRUNCATE, cùng dạng với 0005 (nda_versions)
ALTER TABLE job.proposals ADD COLUMN reconfirm_revision INT, ADD COLUMN reconfirmed_at TIMESTAMPTZ;
```

### Sự kiện mới (exchange `fdasmart.events`, schema_version 1)

Mọi sự kiện đều có sẵn `event_id`, `schema_version`, `job_id`, `job_title`, `client_id`, `occurred_at` như Đợt 0. Phần riêng của từng sự kiện:

| Routing key | Khoá thêm | Người nhận (notification-service) | `kind` và `data` |
|---|---|---|---|
| `job.proposal_rejected` | `proposal_id`, `freelancer_id` | `freelancer_id` | `job.proposal_rejected` {job_id, job_title} |
| `job.invitation_created` | `freelancer_ids` (mảng, chỉ những người vừa được mời) | từng phần tử | `job.invitation_created` {job_id, job_title} |
| `job.updated` | `revision`, `changed_fields` (mảng tên trường), `important`, `applicant_ids` | từng applicant; chỉ phát khi có ít nhất một applicant | `job.updated` {job_id, job_title, fields: "description,budget_max_vnd", important: "1" hoặc ""} |
| `job.nda_version_created` | `version`, `recipient_ids` | từng phần tử | `job.nda_version_created` {job_id, job_title, version: "2"} |

Giá trị trong `data` đều là chuỗi, theo đúng kiểu web đang đọc (`AppNotification.data`).

## 4. API

Mọi route nằm dưới `/api/v1`, trả envelope chuẩn. Ở job-service, `write` là 30 lần/phút và `read` là 120 lần/phút, giống Đợt 0.

| Route | Ai gọi | Giới hạn | Kết quả, lỗi |
|---|---|---|---|
| `PUT /jobs/:id/proposals/:pid/client-status {status: viewed\|shortlisted\|rejected}` | chủ job; người khác nhận 404 | `triage` 120/phút | 200 trả proposal. Job không `open`, hoặc đổi từ `rejected`, thì 409 `INVALID_STATE`. Đặt lại đúng trạng thái đang có thì 200 và không làm gì. |
| `GET /me/jobs/stats` | client | read | `{draft, open, closed, new_applicants, pending_invitations, nda_open}`. Hai số `new_applicants` và `pending_invitations` chỉ đếm trên job đang `open`. |
| `GET /jobs/:id/access-log?action=&cursor=` | chủ job, kiểm duyệt viên | read | Như cũ, thêm lọc theo `action`. `action` lạ trả 400. |
| `GET /me/proposals` | freelancer | read | Mỗi item thêm `rejected: bool`. Bỏ `client_status` khỏi `proposal`. Phần B thêm `reconfirm_revision`, `reconfirmed_at`. |
| `GET /jobs/:id/proposals` | chủ job | read | Mỗi proposal thêm `client_status`, `client_status_at`. Phần B thêm `reconfirm_revision`, `reconfirmed_at`. |
| `POST /jobs/:id/invitations {freelancer_ids, message}` | chủ job (vai client); job `open` | write | 201 `{invited: [...], skipped: [{freelancer_id, reason}]}`. 400 khi có 0 hoặc hơn 20 id, id sai, hoặc lời nhắn quá dài hay có thông tin liên hệ. 409 `INVALID_STATE`. 429 `INVITATION_LIMIT` kèm `{daily_left, total_left}`. |
| `GET /jobs/:id/invitations` | chủ job | read | `{items}`, mới nhất trước, tối đa 50 (cũng là trần tổng). |
| `GET /me/invitations` | freelancer | read | `{items: [{invitation, job_title, job_status}]}`, mới nhất trước, 100 dòng gần nhất, không hiện job đã xoá. |
| `POST /me/invitations/:id/decline` | người được mời; người khác nhận 404 | write | Chuyển `invited` hoặc `viewed` sang `declined`. Đã `applied` thì 409 `INVALID_STATE`. Đã `declined` thì 200 và không làm gì. |
| `GET /jobs/:id/revisions` (B) | xem D12 | read | `{items: [{revision, changed, important, created_at}]}`, mới nhất trước. |
| `POST /me/proposals/:pid/reconfirm {revision, price_vnd, days}` (B) | chủ đề xuất | write | 200 trả proposal. Không có gì chờ, job không `open` hoặc đề xuất không `submitted` thì 409 `INVALID_STATE`. `revision` khác bản đang chờ thì 409 `JOB_CHANGED`. 400 theo giới hạn khi nộp đề xuất. |
| `GET /profile-cards?ids=` (user-service) | mọi tài khoản đã đăng nhập | 120/phút ở gateway | `{cards: [{account_id, username, display_name, headline, avatar_urls, rating_avg, rating_count, kyc_verified, skills: [tên]}]}`, giữ thứ tự id trong request. 400 khi không có id, hơn 50 id, hoặc id sai. |
| `POST /matching/score {title, description, required_skills, freelancer_ids}` (ai-service) | mọi tài khoản đã đăng nhập | 30/phút ở gateway | JSON thô như `/matching/match`: `{retrieval_method, scores: [{id, indexed, score, matched_skills, summary}]}`. |

## 5. Web

- **Tab mới trong `DashboardView`:**
  - Của client: `job-applicants`, `edit-job` (phần B).
  - Của freelancer: `my-proposals`, `invitations`.
  - Cả bốn tab có trong danh sách tab đã biết ở cuối file.
  - `job-applicants` và `edit-job` ghi `?job=` lên URL.
- **Đích khi bấm thông báo (`notificationTarget`):**

| kind | Vai | Tab | jobId |
|---|---|---|---|
| `job.proposal_submitted`, `job.proposal_withdrawn` | client | `job-applicants` | có (trước đây là `manage-jobs`) |
| `job.proposal_rejected`, `job.updated` | freelancer | `my-proposals` | — |
| `job.invitation_created` | freelancer | `invitations` | — |
| `job.nda_version_created` | freelancer | `apply-job` | có |

- **Câu chữ thông báo (VI / EN):**
  - `job.proposal_rejected`: "Đề xuất của bạn cho job “X” không được chọn" / "Your proposal for “X” was not selected".
  - `job.invitation_created`: "Bạn được mời ứng tuyển job “X”" / "You were invited to apply to “X”".
  - `job.updated`: "Client đã sửa job “X”: {các trường}". Nếu `important` thì thêm " — hãy xác nhận lại đề xuất". EN: "The client edited “X”: {fields}", và nếu `important` thì thêm " — please reconfirm your proposal".
  - `job.nda_version_created`: "Client đã đổi NDA của job “X” (phiên bản N). Đọc và ký lại để tiếp tục xem chi tiết." / "The client changed the NDA of “X” (version N). Read and sign it again to keep seeing the details."
- **Tên trường hiển thị:** do web đặt.
  - VI: mô tả, sản phẩm bàn giao, ngân sách, hạn chót, thời gian, kỹ năng, tiêu đề, danh mục, loại dự án, cấp độ, đối tượng, link Figma, tóm tắt.
  - `budget_type`/`budget_min_vnd`/`budget_max_vnd` gộp lại thành "ngân sách".

## 6. Rủi ro và giới hạn đã biết

- **Lời mời không kiểm được người nhận có phải freelancer không**, vì job-service không có danh bạ tài khoản. Việc spam được chặn bằng hạn mức theo job (D7) và hạn mức tạo job sẵn có.
- **`/matching/score` dịch vi→en mỗi lần gọi**, tốn khoảng 1 giây CPU. Web cache kết quả 5 phút cho mỗi bộ (job, danh sách id).
- **Thẻ hồ sơ đọc từng hồ sơ một** (tối đa 50 query, theo cách `GetPublicProfiles` đang làm). Có `ponytail:` ghi lại; chuyển sang `ANY($1)` nếu chậm.
- **Đánh dấu `viewed` cho lời mời là một UPDATE trên đường đọc job.** Nếu UPDATE lỗi thì chỉ ghi log, trang job vẫn trả về bình thường.
- **Client có thể sửa job trong lúc freelancer đang xác nhận lại.** Đề xuất nhận cờ của revision mới hơn (D13 ghi đè). Lần "Vẫn giữ" gửi kèm revision cũ sẽ nhận 409 `JOB_CHANGED`, nên freelancer không bao giờ xác nhận một bản mình chưa xem.
