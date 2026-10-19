# ADR-012: Job bảo mật — ba mức hiển thị, NDA click-wrap và log truy cập (Luồng A, P0)

- **Trạng thái:** Proposed — chờ owner duyệt ở checkpoint P0 (đề xuất 2026-10-18). Chuyển sang Accepted sau khi owner chạy xong kịch bản UAT và duyệt.
- **Người quyết định:** Tuan (owner); đề xuất bởi Claude Code
- **Mở rộng bởi:** [ADR-014](014-nda-templates-versions.md) (19/10/2026). Q1 vẫn khoá NDA sau publish, nhưng nay đổi được bằng một phiên bản NDA mới, có xác nhận và yêu cầu ký lại. Q3 nay có nhiều mẫu theo ngành và có thể dùng file PDF thay cho văn bản; văn bản vẫn không chứa tiêu đề, mô tả hay `summary`.
- **Bổ sung:** [ADR-008](008-job-posting.md). Cổng đọc của ADR-008 ("job `open` ai cũng xem được") được thay bằng `readAccess`; các phần còn lại của ADR-008 giữ nguyên.
- **Tham chiếu:**
  - Spec: [2026-10-15-job-contract-escrow-rights-design.md](../superpowers/specs/2026-10-15-job-contract-escrow-rights-design.md) §4 (P0), §9, §10, §11, §12. Spec §12 ghi "ghi ADR-010"; ADR-010 và ADR-011 đã có nội dung khác nên quyết định này mang số 012.
  - Plan: [2026-10-18-luong-a-p0-confidential-jobs.md](../superpowers/plans/2026-10-18-luong-a-p0-confidential-jobs.md) (Q1–Q9, Phụ lục A là kịch bản UAT)
  - Phân tích nền: [Luồng A](../research/Phan_tich_Luong_A_Job_Marketplace.md) §1.6, §10
  - [HANDOVER job-service](../../services/job-service/HANDOVER.md)

---

## 1. Bối cảnh

Client muốn giao việc mà không lộ tài liệu cho người ngoài. Sau ADR-008, job-service có hai lỗ hổng so với mục tiêu đó (phân tích Luồng A §1.6):

- `publicJob` nhúng nguyên `entity.Job` nên JSON gửi cho khách và freelancer có `client_id`, tức là lộ ai đang thuê.
- Cổng đọc (`canRead`) chỉ xét "job `open` thì ai cũng đọc". Không có mức nào ở giữa "công khai hoàn toàn" và "chỉ chủ job".

Về luật, NDA chỉ răn đe và truy vết, không chặn tuyệt đối việc rò rỉ. Giá trị pháp lý nằm ở ba thứ: bên nhận đã đồng ý một văn bản cụ thể (Bộ luật Dân sự 2015 Điều 387, Điều 418 về phạt vi phạm), bằng chứng đó còn nguyên, và client đã áp dụng "biện pháp cần thiết" để giữ bí mật (Luật SHTT Điều 84). Vì vậy P0 làm cả cổng NDA lẫn log truy cập, không chỉ riêng cổng.

P0 đứng riêng được: không cần hợp đồng, escrow milestone hay RabbitMQ. Các phần đó thuộc P1–P4 của cùng spec.

## 2. Quyết định

### 2.1. Phạm vi P0

| # | Quyết định | Lý do |
|---|---|---|
| P1 | Job có `visibility` ∈ `public`, `anonymous`, `nda` (migration `0003_confidential`). Job `nda` có `summary` công khai (≤ 300 ký tự), mức phạt, phạm vi bổ sung. | Cho client chọn mức bảo mật theo từng job. |
| P2 | **Một cổng đọc duy nhất `readAccess`** (`usecase/access.go`) trả `none` / `summary` / `full` / `owner`. `Get` và tải file đi qua nó; `ListOpen` luôn trả tóm tắt cho job `nda` mà không cần nó (Q6). Hàng chờ kiểm duyệt chỉ moderator vào được, trả đủ nội dung và không qua `readAccess`, nhưng ghi log như `Get` (Q5, R8). | Hai cổng sẽ lệch nhau; lỗ hổng cũ chính là cổng đọc rải rác. |
| P3 | NDA là click-wrap mẫu `nda-v1` nhúng trong binary (`text/template`). Văn bản được chuẩn hoá (LF, bỏ khoảng trắng cuối dòng); `nda_hash` = SHA-256 của văn bản, tính lúc publish. Chữ ký gắn với hash, nên đổi văn bản là mất chữ ký. | Hash là thứ người ký thật sự đồng ý; văn bản cố định thì bằng chứng kiểm lại được. |
| P4 | `nda_acceptances` và `access_log` **chỉ-ghi-thêm**, khoá bằng trigger `job.forbid_mutation` (UPDATE/DELETE bị từ chối ở mức DB). | Log mà sửa được thì không còn là bằng chứng. |
| P5 | `client_id` bị che với mọi người không phải chủ job hay moderator, ở cả ba mức. Proposal vào job `nda` chưa ký trả 403 `NDA_REQUIRED`. | Vá lỗ hổng §1.6; không ứng tuyển được vào thứ chưa đọc hợp lệ. |
| P6 | Không có RabbitMQ, outbox, hash chain, hợp đồng hay escrow milestone ở P0. Gateway không đổi code (`/jobs/*` đã `RequireAuth`), chỉ thêm dòng test. | Giữ P0 nhỏ và đứng riêng được. |
| P7 | Mẫu `nda-v1` mang nhãn "BẢN DEMO" và phải được luật sư xem trước khi dùng với người dùng thật. UI luôn ghi: "NDA giúp răn đe và truy vết, không chặn tuyệt đối việc rò rỉ." | Không hứa quá khả năng của NDA. |

### 2.2. Q1–Q9 (chốt trong plan; owner xem plan kèm bảng này rồi cho chạy ngày 18/10/2026)

| # | Quyết định | Lý do |
|---|---|---|
| Q1 | `visibility` cũng **khoá sau publish** (400 `fields.visibility`), giống `nda_penalty_vnd` và `nda_extra_terms`. | Đổi `public→nda` sau khi người ngoài đã đọc thì NDA vô nghĩa; đổi `nda→public` làm mất giá trị chữ ký. |
| Q2 | `nda_penalty_vnd` **bắt buộc** khi `nda` lúc publish (100.000–2.000.000.000 VND). | Điều 418 cần mức phạt đã thoả thuận; mẫu NDA in con số này. |
| Q3 | Văn bản NDA **không** chứa tiêu đề, mô tả hay `summary`; chỉ có job ID, mức phạt, phạm vi bổ sung và mã mẫu. | Tiêu đề và mô tả còn sửa được sau publish; nếu nằm trong văn bản thì mỗi lần sửa đổi hash và mất mọi chữ ký. |
| Q4 | Chỉ `FREELANCER`/`BOTH` ký NDA được; chủ job nhận 403 `OWN_JOB`, vai trò khác nhận 403 `FORBIDDEN`. | Spec ghi "không phải chủ job"; thu hẹp lại để client khác không đọc được brief của đối thủ. |
| Q5 | `access_log` chỉ ghi cho job `nda`, ghi mọi người không phải chủ job (kể cả moderator). Ghi log lỗi thì **không** trả chi tiết hay file (fail-closed, 500). `view_details` ghi tối đa 1 dòng mỗi người mỗi job mỗi giờ; mỗi lần tải file đều ghi. Hàng chờ kiểm duyệt (`GET /moderation/jobs`) cũng tính là đọc chi tiết: mỗi job `nda` trên trang được ghi một `view_details` cho moderator, và ghi lỗi thì không trả trang. | Log là bằng chứng "biện pháp cần thiết" (Điều 84). Job công khai thì log chỉ thêm tải ghi DB. |
| Q6 | `GET /jobs` luôn trả job `nda` ở dạng tóm tắt, kể cả với người đã ký. Chi tiết chỉ qua `GET /jobs/:id`. | Tránh mỗi trang danh sách phải chạy N truy vấn chữ ký. |
| Q7 | Tải file của job `nda` khi chưa ký trả 403 `NDA_REQUIRED` (không phải 404). | Phần tóm tắt đã công khai nên không cần giấu job tồn tại; web hiện được lời nhắc ký. |
| Q8 | `GET /jobs/:id/access-log` không trả IP hay user agent. | IP chỉ lưu để xử lý tranh chấp, không đưa cho client. |
| Q9 | Ở P0, `anonymous` hành xử như `public`. | `client_id` đã che với mọi người không phải chủ job hay moderator; khác biệt chỉ xuất hiện ở P1, khi hợp đồng lộ tên và địa chỉ. |

### 2.3. Phán quyết của controller trong lúc làm (R1–R9)

| # | Quyết định | Lý do |
|---|---|---|
| R1 | Khoá sau publish so sánh các trường NDA **hiệu lực** (sau khi chuẩn hoá và sau luật "xoá khi `visibility` ≠ `nda`"), không so thân request thô. | Job `public` đang `open` mà PUT mang một `nda_penalty_vnd` lạc thì không đổi gì đã lưu, không nên ra 400. |
| R2 | E2E 16f kỳ vọng 403 `FORBIDDEN` (tài khoản chỉ có role `CLIENT` bị chặn ở bước kiểm vai trò trước bước kiểm chủ job). `OWN_JOB` do test usecase với chủ job `BOTH` phủ. | Thứ tự kiểm của usecase (Q4) đúng; sửa kỳ vọng của E2E, không đổi code. |
| R3 | Task 11 không chạy tay UAT; HANDOVER có bảng "Kết quả UAT (P0)" trống cho owner điền ở checkpoint. | Agent không có trình duyệt, Playwright chưa được duyệt. |
| R4 | Giữ khoá snake_case (`visibility`, `summary`, `nda_penalty_vnd`, `nda_extra_terms`) trong `validateStep` của wizard. | Trùng tên trường của server nên một dòng `FIELD_STEP` phục vụ cả lỗi phía client lẫn phía server. |
| R5 | Job `nda` đang `open`: wizard khoá `visibility`, mức phạt và phạm vi bổ sung, nhưng **tóm tắt công khai vẫn sửa được**. | Server chỉ khoá ba trường đó (Q1) và `summary` không nằm trong văn bản NDA (Q3), nên sửa nó không ảnh hưởng chữ ký. Bước U13 trong Phụ lục A đã sửa theo. |
| R6 | Task 10 bỏ qua hồi quy `e2e_dispute.py` và `e2e_escrow.py`. | Diff của nhánh không đụng escrow, dispute, user, asset, `packages/` hay compose; chỉ `proxy_test.go` của gateway. |
| R7 | Giữ thêm assert E2E 16n (moderator đọc đủ, bị ghi log, đọc được log). Tổng 49 assert. | Khớp Q5 và usecase; plan liệt kê thiếu một dòng. |
| R8 | `ListFlagged` (hàng chờ kiểm duyệt) ghi `view_details` cho mỗi job `nda` trên trang, cùng dedupe 1 giờ và IP của moderator; chủ job là moderator thì không ghi; ghi lỗi ⇒ trả lỗi, không trả trang. Trang vẫn đủ nội dung. | Review Task 11 thấy đây là đường trả chi tiết job `nda` cho người không phải chủ job mà không ghi log, trái Q5. Moderator cần nội dung để kiểm duyệt nên không che; sửa code thay vì thu hẹp tài liệu. |
| R9 | `Close` của moderator (`POST /jobs/:id/close` hay `POST /moderation/jobs/:id/close`) trả nguyên job nên cũng ghi `view_details` cho job `nda`, kể cả khi đóng lại job đã đóng, trong cùng transaction đóng; ghi lỗi ⇒ không đóng, không trả job. | Review cuối thấy đường thứ ba trả chi tiết job `nda` cho người không phải chủ job mà không ghi log (sau `Get` và `ListFlagged`), trái Q5. |

## 3. Trạng thái

Proposed — chờ owner duyệt ở checkpoint P0. Điều kiện để chuyển sang Accepted:

- Owner chạy kịch bản UAT U1–U15 (Phụ lục A của plan; bảng kết quả ở [HANDOVER job-service](../../services/job-service/HANDOVER.md), mục "Kết quả UAT (P0)") và ghi Đạt/Không đạt.
- Bước không đạt thì mở `fix/*`, viết test tái hiện trước khi sửa.
- Chỉ viết plan P1 sau khi ADR này được duyệt.

## 4. Hệ quả

**Tích cực:**
- Client chọn được mức bảo mật theo từng job; job `nda` chỉ lộ phần tóm tắt cho tới khi freelancer ký đúng hash.
- Có bằng chứng truy vết: ai ký văn bản nào lúc nào (kèm IP và user agent, lưu nội bộ), ai xem chi tiết, ai tải file nào. Chủ job và moderator đọc được log; IP không bao giờ ra API.
- `client_id` hết lộ ở mọi route; cổng đọc chỉ còn một chỗ để kiểm.

**Giới hạn đã biết (không giấu):**
- NDA chỉ răn đe và truy vết. Người đã ký vẫn chụp màn hình được.
- `nda-v1` là bản demo, chưa qua luật sư.
- Log và chữ ký nằm trong Postgres, chống sửa bằng trigger. Người có quyền quản trị DB vẫn có thể gỡ trigger; chống được điều đó cần hash chain (xem "Dời sang P1").
- Văn bản `nda-v1` bị đóng băng sau khi đã có job publish theo nó: sửa file mẫu làm mọi lần ký tiếp theo trả 409 `NDA_CHANGED`. Muốn đổi câu chữ thì thêm `nda-v2`, không sửa `nda-v1`. Một golden test ghim hash của `nda-v1` và `NDA()` từ chối (500, có log) phát văn bản lệch với `nda_hash` đã lưu.
- **Không có đường lùi an toàn về job-service trước P0 sau khi đã có job `nda`:** code cũ không biết `visibility` nên phát chi tiết và file của mọi job `open` cho bất kỳ ai. `0003_confidential.down.sql` vì thế từ chối chạy khi còn job `nda`, chữ ký hay dòng log (rollback chỉ an toàn trên DB chưa từng có dữ liệu bảo mật); golang-migrate để lại version `dirty` sau lần từ chối, gỡ bằng `force`. Guard không chặn được việc chạy image cũ.
- **Web xoá toàn bộ cache React Query mỗi khi tài khoản đăng nhập đổi** (đăng nhập, đăng xuất, hết phiên, đổi tài khoản), để người kế tiếp trong cùng tab không thấy chi tiết job `nda` hay log của người trước. Chi phí là một lần tải lại dữ liệu.
- `entity.Job` trả `nda_penalty_vnd` và `nda_extra_terms` cho cả người chưa ký. Có chủ ý: văn bản NDA đọc được trước khi ký.

**Dời sang P1** (cần bảng `contracts` hoặc hash chain, nên chưa làm ở P0):
- **Freelancer đã được thuê đọc được job `closed`** (spec §4.2). Hiện `readAccess` cho người ngoài đọc job `open` thôi. P0 chưa có bước "thuê" nên chưa có ai mất quyền đọc; khi P1 thêm hợp đồng `signed|completed` thì phải thêm quy tắc này, nếu không freelancer mất brief ngay sau khi ký.
- **Ghi NDA, chữ ký và `access_log` vào hash chain `chain_events` rồi neo Merkle** (spec §5.4). Cần outbox và publisher RabbitMQ mà job-service chưa có.

**Không đổi:** state machine job, luật file đính kèm và quét ClamAV, proposal tối thiểu (ADR-008), envelope API. Mã lỗi mới là `NDA_REQUIRED` (403) và `NDA_CHANGED` (409).
