# Luồng A — yêu cầu mới về NDA, ứng viên, sửa job và bảng task (19/10/2026)

- **Người yêu cầu:** owner (Tuan), 19/10/2026, sau khi xong S2 (NDA linh hoạt, [ADR-014](../decisions/014-nda-templates-versions.md)).
- **Mục đích file:** gom 9 yêu cầu, ghi rõ code hiện có gì, đề xuất cách làm và thứ tự. Từ file này sẽ viết plan thực thi (`docs/superpowers/plans/`).
- **Nhánh hiện tại:** `feature/nda-flexible`, xếp chồng trên `feature/job-estimate-vn` và `feature/luong-a-p0`. Chưa push, chưa merge.

## Tóm tắt nhanh

| # | Yêu cầu | Trạng thái | Cần hợp đồng (P1)? |
|---|---|---|---|
| 1 | Danh sách điều khoản NDA chỉ hiện tiêu đề, bấm mới xem chi tiết | **Đã làm** (`549a10b`) | Không |
| 2 | Dấu `?` giải thích cho "Tóm tắt công khai", "Kiểu NDA", "Mẫu NDA" | **Đã làm** (`549a10b`) | Không |
| 3 | Ký NDA chỉ để xem, không nhận việc có được không | **Đã trả lời** (mục 3); câu giải thích trong NdaGate **Đã làm** (ADR-016 D3) | Không |
| 4 | Báo cho freelancer khi có NDA mới; khoá NDA sau khi đã nhận việc | 4A (báo + so sánh với bản đã ký) **Đã làm**, ADR-016 D16–D17; 4B (khoá) **Đã làm** ở Đợt 2 phần A, ADR-017 (Accepted 21/10) | Phần báo: không. Phần khoá: **có** |
| 5 | Từ AI Matching, client mời ngay vài freelancer ưng ý | **Đã làm**, ADR-016 D7, D11 | Không |
| 6 | Trang sửa job; đã có người ứng tuyển thì sửa phải báo họ | **Đã làm**, ADR-016 D12–D14 | Không |
| 7 | Xem ai ứng tuyển, ai đã xem/tải, độ phù hợp; chọn freelancer từ đó | Phần xem **Đã làm**, ADR-016 D4–D6, D10; phần thuê (nút Thuê → hợp đồng) **Đã làm** ở Đợt 2 phần A, ADR-017 (Accepted 21/10) | Phần xem: không. Phần thuê: **có** |
| 8 | Bảng task kiểu Trello tối giản: freelancer cấu hình, client xem tiến độ | Chưa làm: Đợt 2 phần B, [plan](../superpowers/plans/2026-10-21-dot2-phan-b-bang-task.md) chờ owner duyệt | **Có** |
| 9 | Tái dùng giao diện trang "Dự án của tôi" rồi xoá trang mockup đó | **Đã làm**, ADR-016 D1–D2 | Không |

**Việc nền phải làm trước:** hệ thống chưa có thông báo thật. Chuông trên header (`DashboardHeader.tsx`) đang là dữ liệu giả. `notification-service` chỉ nghe sự kiện của asset (`asset.events`), còn job-service chưa phát sự kiện nào (không có outbox, không có RabbitMQ). Các mục 4, 5, 6, 7 đều cần "báo cho freelancer", nên phải làm **Đợt 0** trước (xem cuối file).

---

## 1 và 2. Đã làm

- **Mục 1:** `NdaArticleEditor` chỉ hiện "Điều N. Tiêu đề", kèm biểu tượng khoá nếu là điều cố định. Nút **Xem chi tiết / Thu gọn** mở và đóng từng điều. Điều mới thêm tự mở sẵn để gõ. Điều đang mở vẫn giữ trạng thái mở khi bị đổi chỗ. Điều có lỗi vẫn hiện thông báo lỗi dù đang thu gọn.
- **Mục 2:** thêm component dùng chung `app/components/shared/HelpTip.tsx`: nút `?` có tooltip, hiện khi trỏ chuột, khi focus bằng bàn phím hoặc khi chạm trên điện thoại; bấm Esc để đóng. Đã gắn vào "Tóm tắt công khai", "Kiểu NDA" và "Mẫu NDA". Có thể dùng lại cho các trường khác.

## 3. Ký NDA chỉ để xem dự án, không nhận làm có được không?

**Được.** Ký NDA không bắt buộc freelancer phải ứng tuyển hay nhận việc. NDA chỉ ràng buộc việc **giữ bí mật**. Theo các mẫu hiện tại (`general-v2`, `software-v1`…):

- **"Thời hạn bảo mật":** nghĩa vụ bảo mật có hiệu lực từ lúc ký, kéo dài **2 năm kể từ khi job kết thúc, kể cả khi hai bên không ký hợp đồng**.
- **"Trả lại và huỷ thông tin":** nếu **không được chọn**, freelancer phải xoá hoặc trả lại tài liệu mật trong **7 ngày**.
- **"Mục đích sử dụng":** chỉ được dùng thông tin để đánh giá, ứng tuyển và làm job này.

Nói cách khác: xem rồi bỏ qua thì được, nhưng không được tiết lộ hay dùng những gì đã xem.

**Việc nhỏ đề xuất:** hiện màn ký NDA chưa nói điều này. Nên thêm một dòng vào `NdaGate`: "Ký NDA không bắt buộc bạn phải ứng tuyển. Bạn vẫn phải giữ bí mật những gì đã xem trong 2 năm và xoá tài liệu trong 7 ngày nếu không được chọn." Làm ở Đợt 1.

## 4. Thông báo khi có NDA mới; khoá NDA sau khi đã nhận việc

**Hiện có:**
- Client tạo được phiên bản NDA mới. Người đã ký phiên bản cũ bị khoá phần chi tiết cho tới khi ký lại, nhưng vẫn đọc lại được bản mình đã ký (ADR-014, C3). Đề xuất họ đã nộp vẫn giữ.
- Họ **chỉ biết** có phiên bản mới khi tự mở lại job. Chưa có thông báo nào.
- Job đóng thì không tạo được phiên bản mới (server trả `INVALID_STATE`). Nhưng chưa có khái niệm "đã nhận việc", vì hợp đồng (P1) chưa làm.

**Đề xuất phần A (không cần hợp đồng, Đợt 1):**
1. Khi tạo phiên bản N+1, job-service phát sự kiện `job.nda_version_created` qua outbox. Sự kiện gồm job, phiên bản, danh sách người đã ký phiên bản cũ và người đã ứng tuyển.
2. notification-service tạo thông báo cho từng người: "Client đã đổi NDA của job X (phiên bản 2). Bạn cần đọc và ký lại để tiếp tục xem chi tiết." Thông báo có link tới job.
3. Thêm màn **"So sánh với bản bạn đã ký"** trong `NdaGate`. Màn này so từng điều: điều thêm, điều bỏ, điều sửa. Đổi mức phạt thì tô đậm. Freelancer thấy ngay chỗ thay đổi, không phải đọc lại cả văn bản.
4. Ghi lại thời điểm thông báo đã được gửi, để sau này có bằng chứng khi tranh chấp.

**Đề xuất phần B (cần hợp đồng, Đợt 2):**
- Từ lúc hợp đồng chuyển sang `sent` (đã gửi cho freelancer), không tạo phiên bản NDA mới được nữa. Server trả 409 `NDA_LOCKED_BY_CONTRACT`. Sau khi ký thì job chuyển `closed`, nên đã tự bị chặn.
- Nếu thật sự cần đổi NDA khi đang thương lượng: đổi NDA phải làm hợp đồng lên `version+1`, nghĩa là **cả hai phải ký lại hợp đồng**, giống cách spec P1 xử lý khi sửa thông tin pháp lý. Cách làm đề xuất: văn bản hợp đồng `contract-v1` ghi rõ "NDA áp dụng: phiên bản N, mã SHA-256 …". Như vậy mọi thay đổi NDA đều làm chữ ký cũ mất hiệu lực, và freelancer được báo cùng với phần so sánh ở mục 3 trên.
- Cần sửa spec P1 §5.3 để thêm dòng NDA này vào văn bản hợp đồng.

## 5. Từ AI Matching, client mời ngay vài freelancer

**Hiện có:**
- Mỗi kết quả trong `ClientAIMatchingView` chỉ có "Yêu thích" (lưu trên trình duyệt) và "Xem hồ sơ".
- Đề xuất (proposal) chỉ do freelancer tự nộp.

**Đề xuất (Đợt 1):**
- Mỗi thẻ freelancer có ô chọn. Thanh dưới cùng có nút **"Mời N người ứng tuyển"**, kèm lời nhắn tuỳ chọn (≤ 500 ký tự, cùng luật chặn liên hệ ngoài nền tảng như mô tả job).
- **Server:**
  - Bảng `job.invitations(job_id, freelancer_id, invited_by, message, status ∈ invited|viewed|applied|declined, created_at)`, unique `(job_id, freelancer_id)`.
  - `POST /jobs/:id/invitations {freelancer_ids, message}`: chỉ chủ job, job phải `open`. Giới hạn ví dụ 20 lời mời mỗi job mỗi ngày, tối đa 50 mỗi job, để chống spam.
  - `GET /me/invitations` cho freelancer.
  - `POST /invitations/:id/decline`.
- **Freelancer:**
  - Nhận thông báo. Có tab **"Lời mời"** ở trang job của freelancer.
  - Bấm vào thì mở job như bình thường. Job NDA vẫn phải ký NDA mới xem chi tiết, vì lời mời không mở quyền xem.
  - Nộp đề xuất thì lời mời chuyển sang `applied`.
- **Client:** thấy trạng thái lời mời (đã xem / đã ứng tuyển / từ chối) trong trang ứng viên ở mục 7.
- **Lưu ý:** spec Luồng A §13 để "mức chỉ người được mời" ngoài phạm vi. Mục này khác: job vẫn công khai hoặc NDA như cũ, chỉ thêm lời mời.

**Câu hỏi Q1:** "ứng tuyển luôn vài người" là **mời họ ứng tuyển** (freelancer vẫn tự nộp giá và thời gian), hay client **chọn thẳng để thuê**? Thuê thẳng thì cần hợp đồng, và mỗi job chỉ thuê được một người (spec §13 không cho nhiều freelancer trên một job). Đề xuất: làm lời mời trước.

## 6. Trang sửa job; báo cho người đã ứng tuyển

**Hiện có:**
- Chưa có trang sửa riêng. Muốn sửa phải đi vòng qua AI Suggest rồi về wizard 5 bước.
- Server cho sửa job đang `open`, trừ các trường NDA, nhưng không ghi lại đã sửa gì và không báo cho ai.

**Đề xuất (Đợt 1):**
- **Trang "Chỉnh sửa job" một trang:**
  - Các phần: thông tin cơ bản, mô tả và bàn giao, ngân sách và thời hạn, tệp đính kèm. Dùng lại các ô của wizard.
  - Mở từ nút **"Sửa"** trên thẻ job ở Quản lý job.
  - NDA vẫn sửa bằng "Tạo phiên bản NDA mới".
- **Chưa có ai ứng tuyển:** lưu như bình thường.
- **Đã có ứng viên:**
  - Trước khi lưu, hiện hộp xác nhận: "3 freelancer đã ứng tuyển sẽ được thông báo về thay đổi này". Kèm danh sách trường đổi, dạng cũ → mới.
  - Server ghi `job.job_revisions(job_id, revision, changed JSONB {field: [old, new]}, by, at)`. Bảng này chỉ-ghi-thêm, giống `nda_versions`, làm bằng chứng khi tranh chấp.
  - Phát `job.updated`; mỗi ứng viên nhận thông báo kèm phần thay đổi.
  - Nếu đổi **trường quan trọng** (mô tả, sản phẩm bàn giao, ngân sách, hạn chót, thời gian, kỹ năng), đề xuất cũ được gắn cờ "job đã đổi sau khi bạn nộp". Freelancer bấm **"Vẫn giữ đề xuất"** (có thể sửa giá và thời gian) hoặc **"Rút"**. Client thấy cờ này ở trang ứng viên.

**Câu hỏi Q2:** những trường nào là "quan trọng"? Có cấm hẳn **giảm ngân sách** khi đã có người ứng tuyển không?

## 7. Trang ứng viên và "ai đã xem / tải"

**Hiện có:**
- `JobApplicantsPanel` chỉ hiện giá, số ngày và thư ứng tuyển. **Không có tên hay hồ sơ freelancer**, vì server chỉ trả `freelancer_id`.
- `JobAccessLogPanel` chỉ hiện 8 ký tự đầu của `account_id`.
- user-service chỉ cho xem hồ sơ theo `username`, chưa có API lấy nhiều thẻ hồ sơ theo `account_id`.
- ai-service `/matching/match` trả top-K từ toàn bộ chỉ mục, chưa chấm điểm được cho một danh sách người cho sẵn.

**Đề xuất phần xem (Đợt 1):**
- **Trang "Ứng viên của job"**, thay cho drawer, mở từ "N ứng tuyển":
  - Mỗi đề xuất có thẻ freelancer: ảnh, tên hiển thị, chức danh, đánh giá, kỹ năng khớp. Có thêm **điểm phù hợp** (0–100%) kèm lý do ngắn (kỹ năng khớp, cấp độ, giá so với ngân sách).
  - Sắp xếp theo điểm phù hợp, giá hoặc thời gian nộp.
  - Lọc: mới, đã xem, rút gọn (shortlist), đã loại.
  - Trạng thái lời mời ở mục 5 cũng hiện ở đây.
- **Hành động ở Đợt 1:**
  - "Đưa vào danh sách rút gọn" và "Loại". Proposal thêm trạng thái client thấy được; freelancer chỉ được báo khi bị loại.
  - "Xem hồ sơ".
- **Tab "Ai đã xem / tải"** dùng chung trang này:
  - Hiện tên và thẻ hồ sơ thay vì mã tài khoản.
  - Hành động hiển thị dễ đọc: Xem chi tiết, Tải tệp, Tải file NDA (`download_nda`).
  - Có lọc theo hành động. Người đã xem nhưng chưa ứng tuyển có nút **"Mời ứng tuyển"** (dùng lời mời ở mục 5).
- **API cần thêm:**
  - user-service `GET /profiles/cards?ids=…` (≤ 50 id): chỉ trả trường công khai.
  - ai-service `POST /matching/score {job, freelancer_ids}`: chấm điểm cho một danh sách người cho sẵn.
  - Web gọi hai API này qua gateway, không có service gọi thẳng service khác.

**Phần thuê (Đợt 2, cần hợp đồng):** nút **"Thuê"** mở trình soạn hợp đồng theo spec P1 §5.2. Lưu ý mảng escrow đang chờ làm lại vì NĐ 52/2024. Hợp đồng có thể ký trước, phần tiền milestone làm sau.

**Câu hỏi Q3:** cho client thấy **tên thật** của người đã xem hoặc tải trong một job NDA? Họ đã ký NDA, và NDA có ghi là Prova lưu lại việc truy cập. Đề xuất: hiện tên hiển thị kèm link hồ sơ, không hiện IP.

## 8. Bảng task tối giản (kiểu Trello)

**Đã làm (21/10/2026, Đợt 2 phần B, [ADR-018](../decisions/018-task-board.md), Proposed):** bảng task theo hợp đồng đã ký, như đề xuất dưới đây với các chốt của owner: không tệp đính kèm, % theo mục checklist, làm mới 15 giây cộng tin WebSocket, khoá khi hợp đồng huỷ, freelancer chọn mẫu, chỉ xoá cột rỗng, sáu màu nhãn, lưu trữ thay cho xoá. Câu hỏi Q4 trả lời: không bình luận, không duyệt thẻ.

**Hiện có:**
- Spec P2 §6.3 có bảng task đơn giản: 3 cột cố định, task gắn với milestone của escrow, chỉ có tiêu đề.
- Escrow đang chờ làm lại vì vướng pháp lý, nên không nên để bảng task phụ thuộc escrow.

**Đề xuất (Đợt 2, sau khi có hợp đồng):** mỗi hợp đồng có một bảng task. Milestone chỉ là nhãn tuỳ chọn trên thẻ, không bắt buộc.

- **Freelancer (đầy đủ nhưng gọn):**
  - Cột: mặc định theo loại việc, đổi tên, thêm hoặc xoá, kéo thả đổi thứ tự, tối đa 6 cột. Một cột được đánh dấu là "Xong".
    - Code: Việc cần làm / Đang làm / Review / Xong.
    - UI/UX: Ý tưởng / Phác thảo / Chỉnh sửa / Duyệt.
    - Slide và tài sản nhỏ: Nội dung / Thiết kế / Hoàn thiện / Xong.
  - Thẻ có: tiêu đề, mô tả, checklist, hạn chót, nhãn, tệp đính kèm (đi qua pipeline quét có sẵn), milestone tuỳ chọn.
  - Thao tác: kéo thả, cộng nút ←/→ cho bàn phím và điện thoại.
- **Client (tối thiểu, chỉ xem):**
  - Thanh **% hoàn thành**: số thẻ ở cột "Xong" chia tổng số thẻ. Nếu thẻ có checklist thì tính theo từng mục.
  - Số thẻ theo từng cột, thẻ quá hạn, dòng thời gian các thay đổi gần đây.
  - Không sửa được bảng.
- **Dữ liệu:**
  - Các bảng `job.boards`, `job.board_columns`, `job.board_cards`, `job.card_checklist_items`.
  - Bảng `job.board_events` chỉ-ghi-thêm, đưa vào hash chain của hợp đồng theo spec §5.4, để làm bằng chứng tiến độ khi tranh chấp.
  - Migration số 0006 trở đi, vì 0005 đã dùng cho `nda_versions`.
- **Cập nhật:** làm mới mỗi 15 giây theo spec. Khi Đợt 0 đã có WebSocket thì chuyển sang đẩy thời gian thực.
- **Ngoài phạm vi bản đầu:** bình luận và nhắn tin (spec §13), phân việc cho nhiều người, power-up, automation.

**Câu hỏi Q4:** client có cần **duyệt thẻ** ("Chấp nhận" hoặc "Yêu cầu sửa" ở cột Review) hay **bình luận** không? Spec hiện để bình luận ngoài phạm vi. Duyệt thẻ thì nên làm cùng phần bàn giao ở P3.

## 9. Tái dùng giao diện "Quản lý Dự án của tôi" rồi xoá mockup

**Hiện có:**
- `app/components/workspace/MyProjectsManagementView.tsx` (459 dòng) và `ProjectDetailsView.tsx` (249 dòng) là mockup, dữ liệu viết cứng (USDC, Arbitrum, ảnh picsum).
- Hai trang mở từ menu `projects` trong `DashboardView`.
- `ContractsManagementView.tsx` (1.733 dòng) cũng là mockup, có thể dùng cho không gian hợp đồng ở Đợt 2.

**Phần dùng lại được:**
- 4 thẻ thống kê ở đầu trang (tổng, đang chạy, hoàn thành, giá trị).
- Thanh lọc dạng tab có số đếm.
- Ô tìm kiếm.
- Thẻ dự án có thanh tiến độ, huy hiệu trạng thái và nhãn.
- Bố cục trang chi tiết: tiêu đề, khối mô tả, cột bên phải chứa thông tin.

**Đề xuất (Đợt 1, việc đầu tiên):**
1. Tách các phần trên thành component trong `app/components/project-ui/`: `StatCard`, `FilterTabs`, `ProgressBar`, `ProjectCard`, `DetailsLayout`. Dùng song ngữ và theme sáng/tối giống hiện tại.
2. Áp vào **Quản lý job**: thẻ thống kê (job đang tuyển, ứng viên mới, lời mời chờ, job NDA), tab lọc và thẻ job. Áp thêm vào trang ứng viên ở mục 7 và trang sửa job ở mục 6.
3. Sau đó **xoá** `MyProjectsManagementView.tsx`, `ProjectDetailsView.tsx`, mục menu `projects`, route trong `DashboardView`, cùng test và chuỗi liên quan. Chạy lại `tsc`, vitest, lint và `next build`.
4. Ở Đợt 2, không gian hợp đồng và bảng task dùng `DetailsLayout` và `ProgressBar`.

**Câu hỏi Q5:** app mobile có màn "project" riêng (`apps/mobile/lib/features/project/…`). Xoá luôn bên mobile không? Đề xuất: chỉ xoá bên web, mobile để lượt khác.

---

## Thứ tự đề xuất để lập plan

**Đợt 0 — Nền thông báo** (bắt buộc cho các mục 4, 5, 6, 7): **Đã làm**, owner duyệt ngày 21/10 (ADR-015 Accepted). Code nằm trên nhánh `feature/notifications`, đã vào `main` và `develop`; xem [ADR-015](../decisions/015-notifications-outbox-websocket-auth.md) và UAT U23–U27 trong HANDOVER của job-service. Nội dung dưới đây là yêu cầu gốc.
- job-service: outbox, publisher RabbitMQ (exchange `job.events`) và test. Khi làm, exchange thật là `fdasmart.events`, không phải `job.events` (ADR-015).
- notification-service:
  - Consumer `job.*`.
  - Bảng `notifications` trong Postgres.
  - API `GET /me/notifications`, `POST /me/notifications/:id/read`, `POST /me/notifications/read-all`.
  - Đẩy qua WebSocket. Phải **sửa lỗ hổng xác thực WebSocket** trước khi dùng thật. Hiện `GET /ws/:user_id` (`notification-service/main.go`) lấy user id từ URL mà không kiểm tra danh tính, nên ai cũng nghe được thông báo của người khác. Sửa: đi qua gateway, lấy user id từ header đã ký (`goauth.InternalAuth`) hoặc từ một vé WebSocket ngắn hạn, không lấy từ path.
- Web: chuông thông báo trên header dùng dữ liệu thật.
- Theo CLAUDE.md, thông báo đi qua hàng đợi, không có service gọi thẳng service khác.

**Đợt 1 — Không cần hợp đồng**: **Đã làm**, owner duyệt ngày 21/10 (ADR-016 Accepted). Code nằm trên nhánh `feature/job-workflow-dot1`, đã merge vào `feature/notifications`; xem [ADR-016](../decisions/016-job-workflow-dot1.md) và UAT U28–U35 trong HANDOVER của job-service. Thứ tự đã làm:
1. Mục 9: tách component, áp vào Quản lý job, xoá mockup.
2. Mục 3: thêm câu giải thích trong `NdaGate`.
3. Mục 7: trang ứng viên, tab ai đã xem/tải, điểm phù hợp, rút gọn/loại.
4. Mục 5: lời mời từ AI Matching và từ tab ai đã xem.
5. Mục 6: trang sửa job, lịch sử sửa, thông báo, cờ "job đã đổi".
6. Mục 4A: thông báo khi có phiên bản NDA mới, màn so sánh với bản đã ký.

**Đợt 2 — Cần hợp đồng** (Luồng A P1, theo spec có sẵn; spec riêng [2026-10-21-dot2](../superpowers/specs/2026-10-21-dot2-hop-dong-design.md)):
1. Nút Thuê → hợp đồng (spec §5). Thêm vào văn bản hợp đồng dòng NDA áp dụng (phiên bản + hash). **Đã làm** (phần A, ADR-017 Accepted 21/10), kèm hash chain và neo lên Fuji (Q9). Không có tiền trong hợp đồng.
2. Mục 4B: khoá NDA từ lúc hợp đồng `sent`; đổi NDA thì phải ký lại hợp đồng. **Đã làm** (phần A).
3. Mục 8: bảng task gắn với hợp đồng, không phụ thuộc escrow. Phần B, chưa làm; plan chờ owner duyệt.

**Mỗi đợt:** viết spec ngắn, plan có bảng kiểm tra và test như S2, test cùng code (Go ≥ 80% usecase, E2E trên `p3e2e`, Vitest), thêm UAT vào HANDOVER, ghi ADR, chạy `graphify update .`, rồi dừng cho owner duyệt.

## Câu hỏi cần owner chốt trước khi lập plan

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q1 | Mục 5: mời ứng tuyển, hay thuê thẳng? | Mời ứng tuyển |
| Q2 | Mục 6: trường nào bắt ứng viên xác nhận lại? Cấm giảm ngân sách khi đã có người ứng tuyển? | Mô tả, bàn giao, ngân sách, hạn, thời gian, kỹ năng. Cho giảm nhưng bắt xác nhận lại |
| Q3 | Mục 7: hiện tên người đã xem/tải job NDA cho client? | Hiện tên hiển thị và link hồ sơ, không IP |
| Q4 | Mục 8: client có duyệt thẻ hoặc bình luận không? | Bản đầu chỉ xem; duyệt làm cùng P3 bàn giao |
| Q5 | Mục 9: xoá cả màn project bên mobile? | Chỉ web |
| Q6 | Làm Đợt 0 và Đợt 1 trước, hay ưu tiên hợp đồng (Đợt 2)? | Đợt 0 rồi Đợt 1 |
| Q7 | Merge ba nhánh đang xếp chồng trước khi bắt đầu, để plan mới rẽ từ `develop`? | Nên merge (qua PR) trước |
