# ADR-014 — NDA linh hoạt: mẫu theo ngành sửa từng điều, NDA bằng PDF, phiên bản NDA

- **Trạng thái:** Proposed (19/10/2026). Chờ owner duyệt bốn mẫu DEMO, các kiểm tra C1–C5 và kịch bản UAT U16–U22. **Các mẫu tiếng Việt phải được luật sư xem trước khi dùng với giao dịch thật.**
- **Người quyết định:** Tuan (owner); đề xuất bởi Claude Code
- **Mở rộng:** [ADR-012](012-job-confidentiality.md) Q1 (khoá NDA sau publish: nay đổi được bằng một **phiên bản mới**) và Q3 (văn bản NDA: nay có nhiều mẫu và cả file PDF). Các quyết định khác của ADR-012 giữ nguyên.
- **Spec:** [S2 design](../superpowers/specs/2026-10-19-s2-nda-linh-hoat-design.md) (commit `ca938b5`). **Plan:** [S2 plan](../superpowers/plans/2026-10-19-s2-nda-linh-hoat.md) (commit `2379ea3`, gồm bảng C0).
- **Yêu cầu gốc:** mục 1 và 2 của [backlog 18/10](../backlog/2026-10-18-luong-a-p0-followups.md).

## Bối cảnh

P0 chỉ có một văn bản `nda-v1`: render từ mức phạt và phạm vi bổ sung, băm SHA-256, khoá sau publish. Client cần chọn mẫu theo ngành, sửa điều khoản, hoặc dùng NDA riêng của mình. Người đọc cần thấy NDA trình bày như một văn bản thật. Muốn vậy hash phải tính theo từng mẫu hoặc theo file, và phải có cách đổi NDA của job đang mở mà không làm hỏng chữ ký cũ.

## Quyết định

| # | Quyết định |
|---|---|
| D1 | Có hai chế độ NDA. `template`: chọn một mẫu theo ngành rồi sửa từng điều. `file`: client tự upload PDF. Job P0 có `nda_mode` rỗng và giữ nguyên `nda-v1`. |
| D2 | Có bốn mẫu: `general-v2`, `software-v1`, `game-v1`, `uiux-v1`, nằm trong `internal/usecase/templates/*.json` cùng khung chung `nda-frame-v2.txt`. Nhãn "BẢN DEMO: chưa được luật sư xem, không dùng cho giao dịch thật." nằm **trong văn bản được hash**. Mỗi mẫu có golden hash riêng, nên muốn đổi chữ thì phải tạo mã mẫu mới. |
| D3 | Chế độ `file` chỉ nhận PDF. Hash là SHA-256 của file. Mức phạt nằm trong file, nên `penalty_vnd` để NULL. |
| D4 | Trang xem trước là một trang A4 dựng bằng HTML/CSS, nút "Tải PDF" dùng chức năng in của trình duyệt. File PDF được vẽ bằng `pdfjs-dist@4.10.38` (dependency duy nhất được thêm, ghim đúng phiên bản), `isEvalSupported: false`, tối đa 50 trang. |
| D5 | Điều khoá gồm điều phạt vi phạm (chứa token `%PENALTY%`, server điền số) và điều "Ghi nhận trên Prova". Hai điều này không sửa, không xoá, và mỗi điều có đúng một lần lúc publish. Các điều khác được sửa, thêm, xoá, đổi chỗ. Giới hạn: ≤ 20 điều, tiêu đề ≤ 120 ký tự, nội dung ≤ 3.000 ký tự, không có ký tự Cf. |
| D6 | File NDA dùng pipeline đính kèm sẵn có với `attachments.purpose = 'nda'`. Nó không nằm trong danh sách đính kèm và không tải được qua route brief. Muốn đọc file chỉ có `GET /jobs/:id/nda/file`. |
| D7 (sửa theo C4) | **Xem** văn bản NDA (`GET /nda`) không ghi log, vì người ta phải đọc NDA trước khi ký. **Tải** file NDA (`GET /nda/file`) thì được ghi `download_nda` mỗi lần, cho mọi người trừ chủ job. Việc ghi là fail-closed: không ghi được log thì không trả byte. |
| D8 | `nda-v1` giữ nguyên **từng byte**, cả mẫu lẫn cách render. Golden hash của P0 không đổi, và các chữ ký P0 vẫn có giá trị. |

### Phiên bản NDA

- `job.nda_versions(job_id, version, mode, template, penalty_vnd, extra_terms, articles, file_id, hash, created_by, confirmed_at, confirmed_ip, confirmed_user_agent, confirmation)` là bảng chỉ-ghi-thêm: trigger chặn UPDATE, DELETE và TRUNCATE. Có `UNIQUE (job_id, version)` và `UNIQUE (job_id, hash)`. `jobs.nda_hash` là hash của phiên bản hiện hành. `nda_version` được suy ra bằng subquery, không lưu thành cột.
- Phiên bản 1 được tạo lúc publish. Migration 0005 backfill phiên bản 1 cho mọi job P0 đã publish, với `confirmation = 'backfill_p0'`.
- Tạo phiên bản mới (chỉ chủ job, chỉ khi job `open`) đi qua hai bước. `POST /jobs/:id/nda/versions/preview` không ghi gì, chỉ trả văn bản hoặc file cùng hash. `POST /jobs/:id/nda/versions` phải có `base_version`, `nda_confirmed_hash` và `confirm: true`. Mọi bước chạy dưới khoá hàng `FOR UPDATE` của job, cùng khoá mà lệnh nộp đề xuất dùng.
- Chữ ký cũ và đề xuất cũ được giữ. Người đã ký phiên bản cũ mất quyền xem chi tiết cho tới khi ký lại, nhưng vẫn đọc lại được các phiên bản họ đã ký (`?version=n`). Chủ job và moderator đọc được mọi phiên bản.

### Năm kiểm tra của owner

| # | Thiết kế | Test chính |
|---|---|---|
| C1 | Một người có thể có nhiều chữ ký trên một job. Đây là PK cũ `(job_id, account_id, nda_hash)`, cộng thêm **FK** `(job_id, nda_hash) → nda_versions(job_id, hash)`. Migration kiểm rằng chữ ký nào cũng có phiên bản, nếu không thì RAISE. | `TestMigration0005_LegacySigner_KeepsAccessAndMapsToVersion1`, `TestAcceptance_TwoVersions_TwoRowsSameAccount`, `TestAcceptance_HashWithoutVersion_RejectedByFK` |
| C2 | Publish job NDA cần `nda_confirmed_hash`. Phiên bản mới cần preview, rồi `confirm` và hash. Mỗi phiên bản lưu người xác nhận, thời điểm, IP, user agent, số phiên bản, hash và `confirmation = 'explicit'`. | `TestPublish_NDAJobWithoutConfirmedHash_400`, `TestCreateNDAVersion_WithoutConfirm_400`, `…_ConfirmedHashMismatch_409NDAChanged`, `…_RecordsActorTimeIPVersionHash` |
| C3 | `HasCurrentNDAAcceptance` so `a.nda_hash = j.nda_hash` **ngay trong SQL**. Kiểm tra này áp dụng ở `readAccess` (chi tiết, file brief, danh sách) và ở `Submit` (trong khoá hàng). | `TestProtectedEndpoints_AfterNewVersion_…`, `TestConcurrent_VersionBumpVsGet_…`, `TestConcurrent_VersionBumpVsSubmit_Serialized`, `TestNDA_OldSigner_CanReadSignedVersionNotOthers`, `TestProposals_SubmittedBeforeBump_StillListed` |
| C4 | Hành động `download_nda` có trong CHECK của `access_log`, và được ghi mỗi lần tải. Bản ghi có `content_hash` của file. Xem văn bản NDA thì không ghi. | `TestNDAFile_DownloadAudit`, `TestNDAFile_LogFails_NoBytes`, `TestNDAText_NotLogged` |
| C5 | Một transaction duy nhất: khoá job, kiểm `base_version`, ghi phiên bản N+1, cập nhật job. Nếu nội dung giống phiên bản hiện hành thì trả 409 `NDA_UNCHANGED`; giống một phiên bản cũ thì trả 409 `NDA_VERSION_EXISTS` kèm số phiên bản. Migration kiểm hash của bản backfill trùng `jobs.nda_hash`. Bước down migration từ chối chạy khi đã có dữ liệu phiên bản thật. | `TestConcurrent_TwoVersionPosts_OneWinsOtherNDAChanged`, `TestCreateNDAVersion_SameAsOld_409VersionExists`, `TestMigration0005_Backfill_HashesEqualJobs`, `TestMigration0005_Down_RefusesWithVersionsAbove1` |

Checklist 5 (PDF an toàn): file PDF đi qua `Inspect` (từ chối `/JavaScript`, `/Launch`, `/EmbeddedFile`, `/RichMedia`), rồi ClamAV. Publish khi file đang quét trả 409 `NDA_FILE_SCANNING`. File bị từ chối trả 422 `NDA_FILE_REJECTED` kèm `reject_reason`. Khi ClamAV ngừng, file giữ `pending`; người đọc tới thì file được quét lại.

Checklist 6 (xem NDA khác với xem nội dung mật): người chưa ký vẫn được đọc NDA, cả văn bản lẫn PDF. Đọc NDA không mở thêm quyền nào: brief vẫn trả 403 `NDA_REQUIRED`, chi tiết vẫn là summary. ID của file NDA gọi qua route brief trả 404. Không thể đặt một brief làm `nda_file_id`.

## Hệ quả

- **API mới:** `GET /jobs/nda-templates`, `GET /jobs/:id/nda?version=`, `GET /jobs/:id/nda/file?version=`, `POST /jobs/:id/nda/versions/preview`, `POST /jobs/:id/nda/versions`. Các route này có rate limit, giới hạn NDA là 10 lượt/phút. Body của `POST /jobs/:id/publish` có thêm `{nda_confirmed_hash}`. Body upload có thêm `purpose`.
- **Thay đổi không tương thích với client P0:** publish job NDA mà không gửi hash thì nhận 400. Web mới mở bản xem trước, yêu cầu tick xác nhận rồi mới gửi hash.
- **Web:** worker của pdf.js được `predev`/`prebuild` copy vào `public/` (file này nằm trong gitignore). Lý do: Next 14 minify file `.mjs` của worker như một script thường và làm hỏng build.
- **E2E:** `e2e_job.py` đạt 63/63 trên `p3e2e`. Migration 0005 đã chạy trên dữ liệu P0 thật của stack đó: 5 job được backfill, 5 chữ ký được giữ.

## Việc mở

- **Luật sư xem bốn mẫu** trước khi dùng thật. Khi đổi chữ thì tạo mã mẫu mới (`*-v2`), không sửa file đang dùng.
- Chữ ký số / chữ ký điện tử có giá trị pháp lý theo Luật Giao dịch điện tử 2023 (CA, VNeID): hiện tại là click-wrap cộng hash.
- DOCX, và tự soạn NDA từ đầu không qua mẫu: chưa làm.
- Trong hộp thoại tạo phiên bản bằng file, chủ job chỉ thấy tên file và hash, không thấy bản vẽ PDF, vì `NDAFile` chỉ phục vụ file của phiên bản đã có hoặc của bản nháp.
- Chưa có kiểm thử trình duyệt thật cho pdf.js, phần in A4 và luồng wizard. Vitest đang dùng mock; owner chạy U16–U22 trong HANDOVER.
- `Store/Tx.HasNDAAcceptance(hash)` không còn được code chạy thật gọi tới, chỉ còn test P0 dùng. Có thể xoá cùng các test đó.
