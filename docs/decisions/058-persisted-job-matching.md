# ADR-058: Lưu kết quả AI Matching theo job

- **Status:** Proposed (20/11/2026, chờ owner duyệt)
- **Context:** spec `docs/superpowers/specs/2026-11-20-job-matching-persist-design.md`, plan `docs/superpowers/plans/2026-11-20-job-matching-persist.md`, nhánh `feature/job-matching-persist`; liên quan ADR-008 (đăng job), ADR-012 (job bảo mật), ADR-035 (mẫu request/reply qua RabbitMQ), ADR-042 (SBERT tiếng Việt)

## Context

Trang AI Matching Engine gọi `POST /matching/match` từ trình duyệt mỗi lần mở. Kết quả chỉ nằm trong cache react-query trong bộ nhớ, với key `[job.id, job.updated_at]`. Vì vậy tải lại trang là chạy lại matching, và sửa bất kỳ trường nào (kể cả budget hay deadline) cũng chạy lại. Owner muốn: đăng job xong thì tự chạy matching một lần và lưu lại; mở lại job thì xem kết quả đã lưu; sửa job thì chỉ chạy lại khi thay đổi đó làm đổi kết quả.

## Decision

### D1. Chỉ chạy lại khi đầu vào của ranker đổi

Đầu vào là `{title, description, skills, top_k}`: skills đổi thành chữ thường, bỏ trùng và sắp xếp; `top_k = 10`. Hash là `sha256` hex của JSON đó (`usecase.matchInputOf`, `MatchInput.Hash`). Budget, deadline, category, level, NDA, đính kèm không đổi hash, vì ranker không đọc chúng. Khi ranker bắt đầu dùng thêm một trường, chỉ cần thêm trường đó vào `MatchInput`: payload và hash đổi theo cùng lúc.

### D2. job-service lưu, ai-service tính, hai bên nói chuyện qua RabbitMQ

Không service nào gọi trực tiếp service khác (quy tắc của CLAUDE.md).

- **Gửi yêu cầu:** `Publish`, và `Update` của job `open` khi hash khác `job_matches.input_hash`. Trong cùng transaction với việc lưu job: upsert `job.job_matches` (`status='pending'`), rồi ghi outbox `job.match_requested {event_id, schema_version 1, job_id, input_hash, title, description, required_skills, top_k, occurred_at}`.
- **Tính:** ai-service (`app/matching/job_consumer.py`, queue `ai-service.job-match`) chạy đúng hàm `/match` (có cache), rồi publish `job.matched {schema_version 1, job_id, input_hash, retrieval_method, matches}`. Khi lỗi thì publish `job.matched` có `error` là tên class của exception; không gửi kèm message, vì message có thể trích lại nội dung job.
- **Lưu:** job-service (`OnJobMatched`) chạy `UPDATE ... WHERE job_id AND input_hash`. Câu trả lời cho một bản job cũ (job đã bị sửa trong lúc đó) khớp 0 dòng và bị bỏ qua.
- `job.match_requested` chỉ gửi theo kiểu cố gắng (`queue.Mandatory` trả false), giống `image.moderate`. Stack không chạy ai-service (`make up`) thì không được giữ outbox lại. Yêu cầu bị mất thì dòng đứng ở `pending`; quá 60 giây, web hiện "Thử lại".

### D3. Mỗi job một dòng, chỉ giữ kết quả mới nhất

Bảng `job.job_matches(job_id PK, input_hash, result_hash, status, retrieval_method, matches jsonb, error, requested_at, matched_at)`, migration `0023`.

- `result_hash` là đầu vào đã sinh ra `matches`. Khi `result_hash` khác `input_hash`, kết quả bị đánh dấu `stale`: web vẫn hiện danh sách cũ, kèm dòng "Đang cập nhật theo bản job mới".
- Không lưu lịch sử. Bảng `job.jobs` không đổi.

### D4. API

- `GET /jobs/:id/matches`: chỉ chủ job; người khác nhận 404. Đọc được cả khi job đã đóng. Trả `{status: none|pending|ready|failed, stale, retrieval_method, matches, requested_at, matched_at}`; `none` là job đăng từ trước ADR này, web sẽ tự gọi refresh một lần.
- `POST /jobs/:id/matches/refresh`: chỉ chủ job, job phải `open` (nếu không thì 409). Trả 202 với `pending`. Giới hạn 30 lần/phút mỗi tài khoản, đặt ngay trong job-service.
- `GET /me/jobs`: mỗi job mang thêm `match {status, count, matched_at}` khi đã có kết quả lưu. Chỉ chủ job thấy trường này; danh sách công khai `GET /jobs` không bao giờ có nó.
- Web, lối vào duy nhất: card job ở Quản lý job có dòng **AI Matching** ("10 freelancer, lưu 20/11 14:32", "Đang tìm freelancer…", "Chưa có kết quả, xem lại", hoặc "Xem freelancer phù hợp" với job đang mở chưa chạy). Dòng này mở trang AI Matching của đúng job đó, kể cả job đã đóng; job nháp không có link. Mục "AI Matching Engine" trên sidebar, tab mobile "AI Match" và dropdown chọn job trên trang đều đã bị bỏ (owner 20/11). Ô tìm nhanh ở header dẫn về Quản lý job. Guided tour "Quản lý job" có thêm bước `jobs-match`.
- Trang AI Matching đọc route trên và poll mỗi 3 giây khi `pending`. Nút "Thử lại" (gọi refresh) **chỉ hiện khi lần chạy lỗi hoặc quá 60 giây chưa xong** (owner 20/11): kết quả đã có không chạy lại theo yêu cầu, để người dùng không bấm liên tục. Trang dùng cùng hệ CSS module với trang Ứng viên (`ai-matching.module.css`), có nút "Quay lại Quản lý job". Trên card ở Quản lý job, lối vào là một nút "AI Matching" kèm dòng mô tả ("10 freelancer, lưu 20/11, 23:43"). Hàm `matchFreelancers` của web bị xoá; route `/matching/match` của Gateway vẫn giữ.

### D5. Job `nda` chỉ gửi `summary`

Văn bản của một job `nda` gửi cho ranker là `summary` (phần công khai), không bao giờ là `description`. Lý do: HANDOVER của job-service (nguyên tắc 29/32) cấm chi tiết NDA rời job-service qua message, và `job.outbox` vẫn giữ payload sau khi gửi. Mô tả của job công khai vốn đã công khai qua `GET /jobs/:id`.

## Consequences

- Mở lại trang không chạy matching nữa. Sửa budget hay deadline giữ nguyên kết quả; sửa title, mô tả (hoặc summary với job nda) hay skills thì chạy lại một lần.
- Matching cho job `nda` yếu hơn: chỉ dựa trên title, summary và skills.
- Kết quả không tự cập nhật khi có freelancer mới đăng ký, và cũng không có nút chạy lại cho kết quả đã có (owner 20/11). Kết quả mới chỉ có khi chủ job sửa title, mô tả hay skills, hoặc khi lần chạy trước lỗi.
- Mobile (`job_recommendations_screen.dart`) chưa đổi; sau này dùng chung API này.
- Kiểm chứng ngày 20/11/2026:
  - Go job-service toàn bộ xanh, usecase coverage 87,3%.
  - pytest matching 95/95.
  - Vitest 1986/1986; typecheck, lint (0 lỗi) và build xanh.
  - E2E `e2e_matching.py` 18/18 trên stack `p3e2e`.
