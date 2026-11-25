# ADR-041 — Bàn giao và nghiệm thu theo milestone của hợp đồng job

- **Trạng thái:** Proposed (10/11/2026). Code và kiểm chứng xong Phase 1–6 (Phase 6 không có D21); chờ owner duyệt và chạy tay UAT U76–U88 (HANDOVER job-service mục 9).
- **Người quyết định:** Tuan (owner, PO); đề xuất bởi Claude Code.
- **Tài liệu nguồn:** [`docs/planning/delivery-milestone/`](../planning/delivery-milestone/) 01–08. Bảng quyết định đầy đủ ở [`08-open-decisions.md`](../planning/delivery-milestone/08-open-decisions.md); state machine ở `03`, schema ở `04`, API và sự kiện ở `05`, file/audit ở `06`, phase và DoD ở `07`. ADR này chỉ tóm tắt; chỗ nào lệch thì `08` và code thắng.
- **Nhánh:** `feature/deliveries` (worktree `fd-deliveries`, từ `main` 305eebb9), đã push, PR vào `main`.
- **Thay:** plan cũ `docs/superpowers/plans/2026-11-02-ban-giao-nghiem-thu.md` (số migration `0014` → `0018`, ADR-035 → 041).

## Bối cảnh

Sau Đợt 2–3 hai bên ký hợp đồng có milestone (ADR-017), có bảng task (ADR-018), kế hoạch và tiến độ (ADR-020), nhưng không có chỗ nào để freelancer **nộp sản phẩm** và client **nghiệm thu**. Hợp đồng `signed` chỉ kết thúc được bằng Terminate. Ràng buộc không đổi: không escrow, không giữ hay giải ngân tiền (ADR-011, NĐ 52/2024); mọi bước có ý nghĩa pháp lý phải để lại bằng chứng chỉ-ghi-thêm và vào hash chain của hợp đồng.

Mẫu hợp đồng duy nhất hôm nay (`contract-v1`) **không** có điều khoản tự nghiệm thu. Vì vậy tự nghiệm thu chỉ được xây sẵn, không bật.

## Quyết định

### Gốc (O1–O10, PO ✔)

| # | Quyết định |
|---|---|
| O1 | "Bàn giao một lần" = hợp đồng một milestone; chip "Bàn giao một lần / Theo milestone" ở trình soạn. |
| O2 | Tự nghiệm thu **chỉ** cho mẫu có điều khoản hợp lệ trong phiên bản đã ký (`templateCaps`, hằng trong code, không có biến môi trường). `contract-v1` = không. Bật cho mẫu mới chỉ sau khi luật sư duyệt điều khoản. |
| O3 | Không có Reject: chỉ Accept hoặc Request Revision; dừng hẳn thì Terminate. |
| O4 | Hết lượt sửa ⇒ chỉ Accept hoặc Terminate (409 `REVISIONS_EXHAUSTED`). |
| O5 | Không upload MP4/PSD/FIG/AI (dùng link); không mở rộng whitelist `go-filescan`. |
| O6 | Cập nhật tiến độ mang tối đa 3 link https. |
| O7 | Terminate được khi đang chờ nghiệm thu; giữ bằng chứng; milestone đã Accepted giữ nguyên. |
| O8 | Giữ file 12 tháng sau khi hợp đồng kết thúc (Phase 6, chưa làm). |
| O9 | Web trước, Flutter sau. |
| O10 | Milestone không bắt buộc thứ tự. |

### Chi tiết (D, PO ✔ trừ chỗ ghi khác)

| # | Quyết định |
|---|---|
| X1 | Hợp đồng **không** điều khoản: không tự nghiệm thu; client vẫn Accept/Request Revision sau hạn; nhắc hai bên. |
| D1 | Hợp đồng **có** điều khoản: từ `review_due_at` client không thao tác (409 `REVIEW_WINDOW_CLOSED`), worker ghi `auto_accepted`. |
| D2, D2b, D2c | Terminate dừng tự nghiệm thu. Với mẫu có điều khoản, Terminate tự nghiệm thu các lần nộp đã quá hạn trước; nếu vì thế mọi milestone accepted thì hợp đồng thành `completed` và Terminate trả 409 `CONTRACT_COMPLETED`. Mẫu không điều khoản: Terminate không tạo `auto_accepted`. |
| D3 | Nhắc client một lần trước hạn (`REVIEW_REMINDER_BEFORE`, 24h); `auto_accepted` báo hai bên. |
| D23 | Hạn nghiệm thu `T = 00:00 giờ VN của (ngày nộp + review_days + 1)`, lưu UTC; còn hạn ⇔ `now < T`. Một hàm `reviewDueAt` cho view, kiểm hạn, worker. Cách đếm "N ngày" cần luật sư. |
| D24 | Nhắc quá hạn nghiệm thu (mẫu không điều khoản) đúng 2 lần, hai bên: lúc quá hạn và 7 ngày sau lần đó. |
| D4 | Ảnh lẻ phải moderation `approved` mới nộp được; lỗi hay timeout không tự cho qua. |
| D5 | Hai bên tải file bàn giao trong suốt thời gian giữ, kể cả sau Terminate (quyền theo `contractRole`). |
| D6, D6b | Moderator tải file bàn giao bắt buộc mã lý do (`dispute_review`, `abuse_report`, `legal_request`, `other` kèm mô tả 1–200); mỗi lượt tải của người không phải người upload ghi `access_log` (`download_delivery`, `reason_code`, `reason_text`) **trước** khi trả bytes. |
| D7 | **Chưa** tạo view `admin_read` cho bàn giao (theo đề xuất; PO không phản đối khi bắt đầu Phase 5). Admin chưa có màn nào cần nó; thêm khi có, theo ADR-036. |
| D8 | Không giải ngân hay hành động tài chính nào dựa trên `auto_accepted`. |
| D9–D12 | Không có phụ thuộc milestone; cấu trúc milestone khoá sau khi gửi (trigger); chỉ gắn nhãn "nộp trễ"; tối đa `max_revisions + 1` lần nộp mỗi milestone (trigger). |
| D14 | Không rút lần nộp đã gửi. |
| D16, D16b | Strike vẫn theo tài khoản; `STRIKE_LIMIT ≥ 2`. Moderator đánh dấu một file `infected` là false positive (lý do 1–500, không phải file của chính mình, một lần, hiệu lực ngay, không báo người dùng); bảng chỉ-ghi-thêm `job.strike_reviews`. |
| D17 | **Không sửa ADR-011.** ADR-011 D1/D2 nhắc đơn `job_milestone` có `amount_avax_wei`, nhưng không có `job_milestone` nào trong code (`01` F6). Nghiệm thu milestone ở ADR này không tạo đơn, không chạm escrow. Khi nào làm thanh toán theo milestone thì ADR đó định nghĩa lại `job_milestone`. |
| D18 | Nhãn "Hoàn tất" cho hợp đồng `completed`; trạng thái job không đổi. |
| D19 | Không bao giờ fetch link; khuyến khích link commit SHA hay version ID. |
| D20 | Câu thông báo lưu bằng chứng ghi rõ là nội dung tạm thời chờ rà soát pháp lý. |
| D22 | Chặn `.zip` trong bàn giao; đuôi nhận `.pdf .png .jpg .jpeg .webp .docx`. |
| D25 | Ảnh nhúng trong DOCX/PDF **không** qua NSFW (chỉ ClamAV + kiểm cấu trúc); UI nói rõ, không tuyên bố mọi ảnh đã kiểm duyệt. |
| D26 | Ảnh tối đa 5 MB và 4096 px (`go-imaging`); web báo trước khi upload. |
| D27 | Không thêm cột delivery trên `access_log`; truy qua `attachment_id → attachments.delivery_id`. Quan hệ file ↔ lần nộp bất biến (trigger). |
| D28 | Đúng bốn sự kiện mới mang `schema_version` 2: `job.delivery_submitted`, `job.delivery_revision_requested`, `job.delivery_accepted`, `job.contract_completed`. Số lần nộp đi bằng `delivery_version`; `version` vẫn là phiên bản hợp đồng. Mọi sự kiện khác giữ 1. |

**D13 (Phase 6):** file chưa nộp xoá sau 30 ngày (khai báo không hoàn tất: sau 24 giờ), file đã nộp xoá object 12 tháng sau khi hợp đồng đóng, giữ dòng, hash và mọi bằng chứng; tải trả 410 `FILE_EXPIRED`; `RETENTION_DRY_RUN` mặc định `true`.

**D21** (giữ file khi có tranh chấp): **đóng bởi [ADR-062](062-job-dispute-payment-record-legal-hold.md) G1–G5** (24/11/2026); đoạn dưới là bối cảnh lúc viết. Chưa quyết: **D21** (giữ file khi có tranh chấp, cần luật sư). Owner bảo để sau (10/11/2026). Vì chưa có hold, job-service ở production **từ chối** `RETENTION_DRY_RUN=false` (rủi ro R10: xoá bằng chứng đang tranh chấp); bỏ chặn khi D21 xong.

## Thiết kế

- **Dữ liệu:** migration `0018_deliveries` (`job.deliveries`, `job.delivery_reviews` chỉ-ghi-thêm; `attachments.contract_id/milestone_seq/delivery_id`, `purpose = 'delivery'`; trigger khoá cấu trúc milestone, trần số lần nộp, khoá quan hệ file ↔ lần nộp; `access_log.reason_code/reason_text`; `contracts.status = 'completed'`), `0019_strike_reviews`, `0020_progress_links` (`links JSONB`, tối đa 3), `0021_retention` (`attachments.object_purged_at`, index dọn dẹp). Mọi `down` từ chối khi đã có dữ liệu không quay lại được.
- **Trạng thái milestone** là tính toán (`milestoneStates`), không lưu: `open`, `in_review`, `revision_requested`, `accepted`, `auto_accepted`, kèm `review_due_at`, `review_open`, `review_overdue`, `late`, `contract_ended`.
- **Ghi:** mọi lượt trong `locked` (khoá job rồi hợp đồng); `UNIQUE(delivery_id)` trên quyết định; tự nghiệm thu `ON CONFLICT DO NOTHING`, chỉ dòng mới phát sự kiện. Milestone cuối accepted ⇒ hợp đồng `completed` trong cùng transaction, bảng task khoá.
- **Bằng chứng:** `manifest_hash` (SHA-256 của ghi chú, link, hash các file) trên mỗi lần nộp; `delivery` và `delivery_review` là hai nguồn mới của hash chain hợp đồng (proof công khai chỉ có kind, thời điểm, hash). Nhánh `progress_update` chỉ thêm khoá `links` khi có link, nên hash của các dòng cũ không đổi.
- **API (job-service, qua gateway `/contracts/*`):** khai báo/hoàn tất/xoá/tải file bàn giao `…/milestones/:seq/files…`, nộp `POST …/milestones/:seq/deliveries`, `POST …/deliveries/:did/accept`, `POST …/deliveries/:did/request-revision`, `POST /moderation/jobs/attachments/:aid/false-positive`. Bàn giao đi kèm `GET /contracts/:id` (khối `deliveries`).
- **Web:** tab "Bàn giao & nghiệm thu" (`?ctab=deliveries`), dải "Hoàn tất", ô link ở form cập nhật tiến độ, chữ cho 4 thông báo mới và 2 loại nhắc.

## Lệch so với plan

1. Trigger D10 chỉ khoá `contract_id/seq/review_days/max_revisions` và INSERT/DELETE sau khi gửi; `due_date/title/amount_vnd` vẫn sửa được (nhắc hạn và tiến độ cần).
2. Lỗi từng file khi nộp nằm ở `fields["file_ids[i]"]` (`not_found`, `already_attached`, `scanning`, `rejected`, `moderation_pending`).
3. Terminate trả 409 `CONTRACT_COMPLETED` không kèm view; client đọc lại. Terminate hợp đồng đã `completed` cũng trả mã này (trước là `INVALID_STATE`).
4. Route false positive đặt dưới `/moderation/jobs/*` để gateway không phải đổi.
5. File bàn giao trả thêm `milestone_seq` (JSON `omitempty`; file brief không đổi) để web xếp file chờ nộp theo milestone.

## Hệ quả

- **Thứ tự deploy:** notification-service (binding 4 key mới) → migration `0018`–`0021` → job-service → web. Job-service mới phát routing key mới; deploy ngược thứ tự thì sự kiện vào DLQ.
- **Không dependency mới** (Go, npm, Python).
- **Ghi chú, link và lý do sửa nằm trong payload hash chain và bảng chỉ-ghi-thêm**, nên chưa xoá được theo yêu cầu (cùng nhóm với ADR-018, ADR-020; NĐ 13/2023). Proof công khai không lộ chúng.
- **Cần luật sư:** điều khoản tự nghiệm thu cho mẫu mới (O2, X1), cách đếm "N ngày" (D23), câu "nghiệm thu **và thanh toán**" của `contract-v1.txt` (D8), câu D20, thời hạn giữ khi tranh chấp (D21).
- **Flutter** chưa có màn bàn giao (O9).

## Kiểm chứng

Ngày 10/11/2026, worktree `fd-deliveries`:

- **Go:** job-service xanh, usecase 87.5%, `-race` xanh; notification-service xanh (kể cả test binding với RabbitMQ thật), usecase 91.4%.
- **Web:** `tsc` sạch, lint 0 lỗi (10 cảnh báo cũ), Vitest 1413/1413, `next build` qua.
- **E2E `e2e_job.py` trên `p3e2e`:** 152/152 (mục mới 26a–26j: hai hợp đồng, nộp/tải có log/sửa/nghiệm thu/hoàn tất, bảng khoá, ảnh được ai-service duyệt rồi nộp, Terminate khi đang chờ nghiệm thu, link tiến độ, strike oan, `delivery`/`delivery_review` ANCHORED trên Anvil và `verify_contract_proof.py` VERIFIED). Migration `0018`–`0020` chạy trên volume E2E có sẵn dữ liệu cũ, sạch; volume được sao lưu trước và khôi phục sau.
- **Go, thêm ở Phase 5:** `TestDelivery_Deliver_ImageNotApproved_Refused` (D4); chạy lại toàn bộ job-service xanh, usecase 87.5%.
- **Phase 6 (retention, 10/11/2026):** job-service `go vet` sạch, `go test -p 1 -cover ./...` xanh (usecase 87.5%, config 91.1%), `-race` xanh; 4 test tích hợp mới (dry run, xoá/purge, nhiều pod, purge đúng lúc tải → 410) + test migration `0021` + test config; web tsc sạch, lint 0 lỗi (10 cảnh báo cũ), Vitest 1414/1414, `next build` qua; E2E `e2e_job.py` 153/153 với 26k (purge thật trên MinIO qua vòng lúc khởi động, 410 cho client và moderator, `verify_contract_proof.py` VERIFIED sau purge).
- **UAT U76–U87:** chưa chạy (cần owner).
- **Security self-review:** HANDOVER mục 8 (tự review, không phải review độc lập).

## Việc mở

HANDOVER job-service mục 8, phần "Bàn giao & nghiệm thu".
