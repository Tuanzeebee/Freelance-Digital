# S2 — NDA linh hoạt (mẫu theo ngành + sửa từng điều, hoặc upload PDF), xem trước dạng văn bản, phiên bản NDA

- **Ngày:** 19/10/2026 · **Nhánh:** `feature/nda-flexible` (tách từ `feature/job-estimate-vn`)
- **Nguồn yêu cầu:** mục 1 và 2 trong [backlog 18/10](../../backlog/2026-10-18-luong-a-p0-followups.md), cộng checklist owner gửi ngày 19/10 (§2).
- **Mở rộng:** [ADR-012](../../decisions/012-job-confidentiality.md). Mục Q3 cũ (chỉ một văn bản `nda-v1`) được mở rộng; Q1 (khoá sau publish) được thay bằng phiên bản (§4). Kết quả ghi ở ADR-014.

## 1. Quyết định

| # | Quyết định | Ai chốt |
|---|---|---|
| D1 | Có hai chế độ NDA. **`template`**: chọn mẫu theo ngành rồi sửa từng điều. **`file`**: upload PDF của client. | User |
| D2 | Các mẫu: `general-v2` (Chung), `software-v1` (Software Development), `game-v1` (Game Development), `uiux-v1` (UI/UX Design). Nội dung do Claude soạn, có nhãn "BẢN DEMO: chưa được luật sư xem"; owner xem lại. | User + ruling |
| D3 | Chế độ `file` **chỉ nhận PDF**. Hash là SHA-256 của file. Mức phạt không bắt buộc: UI ghi "mức phạt theo file của client" và lưu `nda_penalty_vnd` = NULL. | User |
| D4 | Xem trước dạng **trang A4 bằng HTML/CSS**, có nút "Tải PDF" chạy qua tính năng in của trình duyệt. File upload được hiển thị bằng **`pdfjs-dist`**, dependency duy nhất được thêm, ghim một phiên bản cố định. | User |
| D5 | Trong chế độ `template`, các phần **cố định không cho sửa** là: phần đầu (hai bên, Job ID), **điều phạt vi phạm** (lấy số từ ô mức phạt, ô này vẫn bắt buộc), điều Prova ghi log, và nhãn BẢN DEMO. Các điều còn lại được sửa, thêm hoặc xoá; tối đa 20 điều, tiêu đề ≤ 120 ký tự, nội dung ≤ 3.000 ký tự, chặn ký tự vô hình như P0. | Ruling |
| D6 | File NDA nằm trong pipeline đính kèm sẵn có với `purpose = 'nda'`. Nó **không** hiện trong danh sách đính kèm của job và **không** tải được qua route đính kèm thường. | Ruling |
| D7 | Không ghi access log khi xem NDA, vì đó là thoả thuận người ta phải đọc trước khi ký. Access log chỉ dành cho nội dung bí mật (ADR-012 Q5). | Ruling |
| D8 | Bản `nda-v1` giữ nguyên **từng byte** của mẫu và cách render. Job đã publish trên `nda-v1` vẫn ra đúng hash cũ, và chữ ký cũ vẫn có giá trị. | Owner (checklist 1) |

## 2. Checklist của owner → thiết kế → test

| Checklist | Thiết kế | Test chứng minh |
|---|---|---|
| 1. Giữ nguyên hash và cách render `nda-v1`; kiểm thử hồi quy trên dữ liệu NDA cũ | `templates/nda-v1.txt` và `RenderNDA` cho v1 không đổi. Migration 0005 tạo **phiên bản 1** cho mọi job NDA đã publish, chép đúng các trường cũ. | Golden test của P0 giữ nguyên. Thêm test integration: tạo job `nda-v1` theo schema 0004, cho người ký, migrate lên 0005, rồi kiểm tra hash render lại = `jobs.nda_hash` = `nda_versions.hash`, và người đã ký vẫn có `AccessFull`. |
| 2. Backend kiểm quyền trước khi trả nội dung bí mật, không phụ thuộc NdaGate | Mọi route mới đều đi qua `readAccess`. Mô tả và brief chỉ trả khi viewer có `AccessFull`. | Test handler, không qua web: người chưa ký gọi thẳng `GET /jobs/:id` thì nhận bản summary; gọi `GET …/attachments/:aid/content` thì nhận 403 `NDA_REQUIRED`. Áp dụng cho cả hai chế độ. |
| 3. Acceptance gắn với đúng hash; lưu danh tính, thời điểm và phiên bản | Bảng `nda_acceptances` giữ nguyên (account, hash, accepted_at, IP, UA, append-only). Phiên bản tra được qua `nda_versions(job_id, hash)`, vì hash là duy nhất trong một job. Response khi ký có thêm `version`. | Ký phiên bản 2 thì response có `version: 2`. Ký bằng hash của phiên bản 1 sau khi đã có phiên bản 2 thì nhận 409 `NDA_CHANGED`. |
| 4. NDA đã publish không bị ghi đè; có cách tạo phiên bản mới và ký lại | `job.nda_versions` là bảng append-only (§4). PATCH job vẫn khoá các trường NDA. Muốn đổi thì gọi `POST /jobs/:id/nda/versions`. | Sửa bằng PATCH thì nhận 400 `cannot change after publish`. Gọi POST versions thì phiên bản 2 được tạo; người đã ký phiên bản 1 chỉ còn `AccessSummary` cho tới khi ký lại; dòng của phiên bản 1 vẫn còn; UPDATE hay DELETE trên phiên bản đều bị trigger từ chối. |
| 5. PDF có quy trình kiểm an toàn rõ ràng | File đi qua `filescan.Inspect` (cấu trúc PDF, active content) rồi ClamAV, như brief. Publish hoặc tạo phiên bản bằng file thì báo lỗi theo trạng thái: `pending` → 409 `NDA_FILE_SCANNING`; `rejected` → 422 `NDA_FILE_REJECTED` kèm `reject_reason`; scanner không chạy → file ở lại `pending`, `rescan` có sẵn sẽ quét lại khi có người đọc, client thấy chip "đang quét" và nút Đăng bị khoá. File không phải PDF thì bị từ chối ngay lúc upload. | Test usecase cho cả ba trạng thái. Test đuôi `.docx` hoặc PNG với purpose `nda`. Test PDF có JavaScript bị `active_content`. |
| 6. Xem NDA khác với xem tài liệu bí mật | Hai route NDA (`/nda`, `/nda/file`) chỉ trả NDA, và mở cho cả viewer `AccessSummary`. Đính kèm `purpose = brief` vẫn cần `AccessFull`. File NDA không tải được qua route đính kèm thường (404), và brief không tải được qua `/nda/file`. | Người chưa ký: `GET /nda/file` → 200; `GET …/attachments/<brief>/content` → 403; `GET …/attachments/<nda file>/content` → 404. Xem NDA không mở quyền xem mô tả. |

## 3. Dữ liệu (migration `0005_nda_versions`)

- **Cột mới trên `job.jobs`:** đây là bản đang soạn; khi publish thì chụp lại thành phiên bản.
  - `nda_mode TEXT CHECK (nda_mode IN ('template','file'))`
  - `nda_articles JSONB NOT NULL DEFAULT '[]'`
  - `nda_file_id UUID REFERENCES job.attachments(id)`
- **`job.attachments.purpose`:** `TEXT NOT NULL DEFAULT 'brief' CHECK (purpose IN ('brief','nda'))`.
- **`job.nda_versions`:**
  - Cột: `job_id`, `version INT`, `mode`, `template`, `penalty_vnd`, `extra_terms` (dùng cho v1), `articles JSONB`, `file_id`, `hash BYTEA(32)`, `created_by`, `created_at`.
  - Khoá chính `(job_id, version)`. Ràng buộc `UNIQUE (job_id, hash)` và có index.
  - Trigger append-only, kể cả với TRUNCATE (giống 0004).
- **Backfill:** mỗi job có `nda_hash` sẽ có một phiên bản 1 với `template = nda_template`, `penalty`, `extra_terms` và `hash` chép từ job.
- **Migration down:** từ chối chạy nếu còn phiên bản > 1 hoặc job có `nda_mode` khác NULL, giống guard của 0003.
- `jobs.nda_hash` vẫn là hash **hiện hành**, nên `readAccess` không phải đổi.

## 4. Phiên bản NDA

- **Publish:** chụp bản đang soạn thành phiên bản 1; ghi `jobs.nda_hash` là hash của nó.
- **`POST /jobs/:id/nda/versions`:**
  - Chỉ owner gọi được, khi job đang `open` và có visibility `nda`.
  - Body cùng dạng với phần NDA của job: mode, template, articles, penalty hoặc `file_id`.
  - Kiểm tra giống lúc publish, kể cả quy trình file ở checklist 5.
  - Hash trùng với phiên bản hiện hành thì trả 409 `NDA_UNCHANGED`.
  - Khi hợp lệ: trong một transaction, `SELECT … FOR UPDATE` job, insert phiên bản N+1, cập nhật các cột NDA của job và `nda_hash`.
- **Hệ quả:** người đã ký phiên bản cũ mất quyền xem chi tiết (đúng luật "văn bản cũ không tính" của P0). Họ thấy NdaGate với dòng "Client đã cập nhật NDA lên phiên bản N, bạn cần ký lại". Đề xuất đã nộp vẫn giữ nguyên.
- **Đổi visibility sau publish vẫn bị khoá** (Q1 cũ). Phiên bản chỉ thay nội dung NDA.
- **`GET /jobs/:id/nda?version=n`:**
  - Owner và moderator đọc được mọi phiên bản.
  - Freelancer chỉ đọc được phiên bản hiện hành, cộng các phiên bản mà chính họ đã ký, để xem lại đúng văn bản mình đã ký.
  - Các trường hợp còn lại trả 404.

## 5. API

| Route | Ai | Ghi chú |
|---|---|---|
| `GET /jobs/nda-templates` | Đã đăng nhập | Danh sách `{code, name, articles, locked}`, lấy từ các file mẫu embed trong binary. Khai báo **trước** `/jobs/:id`. |
| `GET /jobs/:id/nda[?version=n]` | `readAccess` ≥ Summary, quyền theo §4 | `{version, mode, template, articles?, text?, file?:{filename,size_bytes}, penalty_vnd?, hash, accepted, signed_versions[], published_at}` |
| `GET /jobs/:id/nda/file[?version=n]` | Như trên | Trả byte PDF với header tải xuống như hiện nay (`attachment`, `nosniff`, `no-store`). Web đọc thành ArrayBuffer để đưa cho pdf.js. |
| `POST /jobs/:id/nda/accept` | Như P0 | Response có thêm `version`. |
| `POST /jobs/:id/nda/versions` | Owner | §4. Rate limit 10/phút, giống accept. |
| `POST /jobs/:id/attachments` | Owner | Body có thêm `purpose: "nda"`, chỉ nhận đuôi `.pdf`, một file NDA cho mỗi bản soạn. |

Mã lỗi mới: `NDA_FILE_SCANNING` (409), `NDA_FILE_REJECTED` (422), `NDA_UNCHANGED` (409).

## 6. Văn bản và render

- **Render cho `template`:** gồm phần đầu cố định (Job ID, hai bên), các điều theo thứ tự (điều khoá và điều đã sửa), và phần cuối cố định. Văn bản đi qua `canonicalText` rồi tính SHA-256, như P0.
- **Một nguồn cho cả trang lẫn hash:** server trả `articles` có cấu trúc **và** `text`. Web dựng trang A4 từ `articles`; hash tính trên `text` dựng từ đúng các articles đó.
- **`NdaDocument` (web), trang A4:**
  - Phần đầu: "CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM / Độc lập – Tự do – Hạnh phúc", tiêu đề "THOẢ THUẬN BẢO MẬT THÔNG TIN", số = Job ID · phiên bản N.
  - Căn cứ: Bộ luật Dân sự 2015, Luật Giao dịch điện tử 2023.
  - Bên A là chủ job trên Prova; Bên B là tài khoản ký.
  - Thân văn bản: Điều 1…n.
  - Khối ký: Bên A "xác nhận khi publish, <ngày>"; Bên B "đã ký điện tử lúc <giờ>" hoặc "chưa ký".
  - Chân trang: mã SHA-256 rút gọn, trang x/y, watermark BẢN DEMO.
  - Có CSS `@media print` để chỉ in trang văn bản.
- **`PdfViewer` (web):**
  - Dùng `pdfjs-dist`, tải bằng `next/dynamic`; worker nạp qua `new URL(…, import.meta.url)`.
  - Bật `isEvalSupported: false`, không dùng scripting của viewer. Mỗi trang vẽ ra một canvas, có nút trang trước và trang sau.
  - Tối đa 50 trang; nhiều hơn thì báo "file quá dài, hãy tải về".

## 7. Web

- **Bước 1, phần NDA:**
  - Một radio chọn "Dùng mẫu" hoặc "Upload PDF".
  - **Mẫu:** combobox gồm bốn mẫu, rồi một editor theo từng điều (tiêu đề + textarea; thêm, xoá, kéo lên/xuống bằng nút; nút "Khôi phục mẫu"). Điều bị khoá hiển thị xám. Ô mức phạt giữ nguyên.
  - **PDF:** dropzone chỉ nhận PDF, kèm chip trạng thái quét.
  - Nút "Xem trước" mở `NdaDocument` hoặc `PdfViewer`.
- **Sau publish:** ở trang quản lý job có nút "Tạo phiên bản NDA mới". Nút này mở cùng editor, kèm cảnh báo "Freelancer đã ký sẽ phải ký lại", rồi gọi POST versions.
- **NdaGate (freelancer):** hiện tài liệu, ô tick đồng ý và nút ký. Nếu `signed_versions` không rỗng và không chứa phiên bản hiện hành thì hiện dòng "cần ký lại".

## 8. Test

- **Go unit:**
  - Render từng mẫu.
  - Golden hash cho mỗi mẫu mới, và golden hash `nda-v1` không đổi.
  - Giới hạn và ký tự vô hình trong articles.
  - Không sửa được điều bị khoá: request gửi điều khoá đã sửa thì nhận 400.
  - Penalty theo chế độ.
  - Quy trình file với `pending`, `rejected`, không phải PDF.
  - Phiên bản: N+1, `NDA_UNCHANGED`, chỉ owner, chỉ khi `open`.
  - Quyền đọc `?version`.
- **Integration** (Postgres dùng một lần):
  - Migration 0005 lên và xuống, cả trường hợp guard từ chối.
  - Hồi quy theo checklist 1.
  - Trigger append-only.
  - Tạo phiên bản đồng thời: hai POST song song ra hai version liên tiếp, không trùng số.
- **Handler:** các trường hợp trong cột "Test" của §2.
- **E2E** (`e2e_job.py` trên `p3e2e`):
  - Job dùng mẫu: ký → xem chi tiết → tạo phiên bản 2 → mất quyền → ký lại.
  - Job dùng file: upload PDF → chờ `clean` → publish → ký.
  - Người chưa ký không đọc được brief, kể cả khi gọi thẳng route.
- **Web (Vitest):**
  - Đổi chế độ.
  - Chọn mẫu thì nạp các điều; editor; điều khoá không sửa được.
  - `NdaDocument` render đủ phần đầu, các điều và khối ký.
  - `PdfViewer` (mock pdfjs).
  - NdaGate báo cần ký lại.

## 9. Ngoài phạm vi

- Chữ ký số theo Luật GDĐT. Hiện vẫn là click-wrap, ghi hash, giờ, IP và UA.
- File DOCX.
- Sinh PDF thật từ phía server.
- Bên A ký lại khi có phiên bản mới; owner xác nhận bằng chính lần gọi tạo phiên bản.
