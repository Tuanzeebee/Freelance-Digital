# 01 — Audit hiện trạng: Delivery & Milestone

> Phase 0, 09/11/2026. Đọc code trên nhánh `mobile-updateUi` (đã gồm `main` tới `305eebb9`). Chỉ đọc, không sửa code, DB hay cấu hình.
> Đường dẫn tính từ gốc repo. `JS` = `services/job-service`.

## 1. Kết luận nhanh

| # | Phát hiện | Bằng chứng |
|---|---|---|
| F1 | **Báo cáo tiến độ đã có** (Đợt 3 phần C, ADR-020): kế hoạch bắt đầu, cập nhật tiến độ, nhắc theo cấp. Chỉ có ghi chú và ngày dự kiến, **chưa có link hay file**. | `JS/migrations/0013_progress.up.sql`, `JS/internal/usecase/progress.go` (`UpdateProgress`), `apps/web/app/components/contracts/ProgressPanel.tsx` |
| F2 | **Bàn giao và nghiệm thu chưa có trong code.** Plan cũ `docs/superpowers/plans/2026-11-02-ban-giao-nghiem-thu.md` (chưa code) đã lỗi thời về số migration, số ADR và các CHECK. | grep `deliver` trong `JS/internal`: không có usecase hay bảng nào |
| F3 | Milestone chỉ là **điều khoản**, không có trạng thái: `title`, `amount_vnd`, `due_date`, `review_days` (3–14), `max_revisions` (0–3), 1–5 milestone. | `JS/migrations/0009_contracts.up.sql` (`job.contract_milestones`) |
| F4 | Hợp đồng **chưa có `completed`**: `draft, sent, signed, declined, cancelled, terminated`. | `JS/migrations/0012_terminations.up.sql:6-7` |
| F5 | Hợp đồng job **không có tiền** (ADR-017 D1, nguyên tắc 35). escrow-service chỉ xử lý đơn mua **asset** (`escrow.orders.asset_id`), không biết gì về job hay hợp đồng. | `JS/HANDOVER.md` nguyên tắc 35; `services/escrow-service/migrations/0001_escrow.up.sql` |
| F6 | **Mâu thuẫn tài liệu và code:** ADR-011 D1/D2 nhắc "client khi nạp milestone job" và "đơn `job_milestone`" có `amount_avax_wei`, nhưng không có `job_milestone` ở bất kỳ file `.go` hay `.sql` nào. | `docs/decisions/011-payment-vietqr-primary-crypto-demo.md` dòng D1, D2; Grep `job_milestone` trong `services/**/*.{go,sql}`: 0 kết quả |
| F7 | **Văn bản hợp đồng gắn chuyển quyền với "nghiệm thu VÀ thanh toán"**, mà hệ thống chưa có thanh toán cho hợp đồng job. Nghiệm thu một mình **không** làm quyền chuyển giao theo văn bản đã ký. | `JS/internal/usecase/templates/contract-v1.txt:45,48` |
| F8 | `contract-v1` chỉ ghi "Thời hạn nghiệm thu: N ngày kể từ khi bàn giao", **không nói hệ quả khi client im lặng**. Chưa có `contract-v2`. | `contract-v1.txt:34-36`; thư mục `templates/` chỉ có `contract-v1.txt` |
| F9 | `Store.HiredOn` chỉ tính `status = 'signed'`. Nếu thêm `completed` mà không sửa hàm này, **freelancer mất quyền đọc brief** của job ngay khi hợp đồng hoàn tất. | `JS/internal/repository/contracts.go:242-249`, dùng ở `access.go` (`readAccess`) |
| F10 | Relay outbox publish với `mandatory=true`. Một routing key chưa có binding sẽ bị trả về, dòng outbox đó không được đánh dấu, và **chặn mọi dòng sau** (nguyên tắc 30). Vì vậy notification-service phải bind trước khi job-service phát key mới. | `JS/HANDOVER.md` nguyên tắc 30, 64 |
| F11 | ADR-030 là "Docker memory — dev on WSL2, production on one 8 GB VPS", **không** phải ADR về thanh toán hay escrow. Liên quan ở đây chỉ một điểm: không thêm service hay container mới. | `docs/decisions/030-docker-memory-dev-prod.md:1` |

## 2. Job & Contract

### 2.1 Vòng đời
- **Job:** `draft → open → closed` (`JS/internal/usecase/job_usecase.go:22-24`). Ký hợp đồng thì job thành `closed` với `close_reason = 'hired'` (`contract_usecase.go:632`, `Sign`).
- **Contract:** `draft ⇄ sent → signed`. Từ `sent` có thể sang `declined`; từ `draft` hoặc `sent` có thể sang `cancelled`; từ `signed` có thể sang `terminated`. Mỗi lần đổi trạng thái gọi `setStatus` và ghi `contract_status_log` (`contract_usecase.go:204-208`).
- **Mọi thao tác ghi** chạy trong `ContractUsecase.locked`, khoá theo thứ tự **job → contract** (`contract_usecase.go:211-230`). Reminder round dùng đúng thứ tự này (`reminder_usecase.go`, `remind`).
- **Quyền:** `contractRole` trả `client`, `freelancer` (chỉ khi hợp đồng đã gửi), `moderator` hoặc `""` (`contract_usecase.go:100-112`). Người ngoài nhận 404, sai vai nhận 403, sai trạng thái nhận 409 `INVALID_STATE`.
- **Đọc:** `Get` dựng `ContractView`, gồm `Termination` khi `terminated` và `Progress` khi `signed`/`terminated` (`contract_usecase.go:448-496`). Đây là chỗ gắn thêm `Deliveries`.

### 2.2 Single vs Milestone
- Hợp đồng mới có **một milestone mặc định** "Toàn bộ công việc", `review_days = 5`, `max_revisions = 2` (`contract_usecase.go:33-37, 288-293`). Client thêm tối đa 5 milestone ở trình soạn (`ContractDetail.tsx:979-981`).
- **Không có cờ "Single/Milestone"** ở DB hay UI. Single tương đương hợp đồng có 1 milestone (khớp O1).
- Milestone được **ghi lại toàn bộ** mỗi lần sửa trước khi ký (`ReplaceMilestones`, `id` mới mỗi lần). Sau khi ký thì không sửa được nữa (spec Đợt 2 D19). Phần D (Change Request, phụ lục) **chưa làm**.

### 2.3 Terminate
- Một trong hai bên chấm dứt hợp đồng `signed`, kèm mã lý do và giải trình; bên kia trả lời được một lần (`termination.go`, `Terminate`, `RespondToTermination`).
- Cùng transaction: hợp đồng `terminated`, `closed_at`, ghi `contract_termination_notes`, rút proposal, phát `job.contract_terminated` + `job.board_changed`.
- Sau đó: bảng task khoá (`board_usecase.go:168`), tiến độ trả 409 (`progressWriter` chỉ nhận `signed`), reminder bỏ qua (`JS/internal/repository/progress.go:148` chỉ quét `signed`).

### 2.4 Revision và Change Request
- `revisions.go` là **revision của job** (sửa tin tuyển dụng), không liên quan tới sửa sản phẩm.
- Change Request (Phần D) chưa có code (memory `deliveries-plan-status`, HANDOVER mục 8).

### 2.5 API hợp đồng hiện có (`JS/internal/handler/contracts.go:18-31`, gateway chuyển `/contracts/*` ở `services/api-gateway/internal/proxy/proxy.go:176-179`)
`GET /contracts/:id/proof` (công khai) · `GET|PUT /contracts/:id` · `POST /contracts/:id/{send,sign,decline,cancel,terminate,termination-response,start-plan,progress}` · `PUT /contracts/:id/party` · `/contracts/:id/board…` (`handlers/boards.go`).
Rate limit theo scope: `read` 120/phút, `write` 30/phút, `upload` 20/phút (`handler.go:65-70`).

### 2.6 Bảng task
- Thẻ có thể gắn `milestone_seq` (`board.go:71,130`). `MilestoneSummaries` tính % theo milestone. Reminder bỏ qua milestone 100% xong trên bảng (`reminder_usecase.go`, `doneOnBoard`).
- `Locked` chỉ khi `cancelled`/`terminated` (`board_usecase.go:168,318`). Thêm `completed` thì phải sửa hai chỗ này.

## 3. Escrow & Blockchain

### 3.1 Escrow (chỉ asset)
- Trạng thái đơn: `AWAITING_PAYMENT, CLAIM_WINDOW, DISPUTED, COMPLETED, REFUND_PENDING, REFUNDED, EXPIRED, CANCELLED` (`escrow-service/migrations/0001_escrow.up.sql:67-68`).
- Giải ngân: `CLAIM_WINDOW` → buyer xác nhận, hoặc **tự hoàn tất** khi hết hạn (`settle_usecase.go:225`, `AutoCompleteDue`), rồi tới payout và holdback (`escrow-service/HANDOVER.md` mục 2). `AutoCompleteDue` là **mẫu đáng dùng lại** cho tự nghiệm thu: đọc danh sách quá hạn không khoá, rồi khoá từng dòng, đọc lại trạng thái và hạn, chỉ một worker thắng.
- ADR-038 D11: xem chỉ đọc + watermark + log % đã xem cho **đơn asset**. Không áp dụng trực tiếp cho hợp đồng job. Ghi nhận cho lúc nối tiền sau này.
- **Sự kiện có thể ảnh hưởng thanh toán (tương lai):** `job.delivery_accepted` (gồm `auto`) và `job.contract_completed`. Hiện không service nào nghe. Không thiết kế cơ chế giữ tiền trong đợt này.

### 3.2 Outbox / Event
- Usecase chỉ ghi `job.outbox` trong cùng transaction (`events.go:122-134`, `enqueueJobEvent`). Relay publish (`queue.RunOutboxRelay`, `main.go`).
- Payload theo danh sách cho phép, không chứa chữ tự do (`events.go:57-99`, nguyên tắc 29, 32).
- notification-service chống trùng bằng `UNIQUE (source_event_id, recipient_id)` (`notification-service/migrations/0001_notifications.up.sql:14`). Routing key lạ thì lỗi permanent (`build.go:138-145`).

### 3.3 Hash chain và neo Fuji
- `job.chain_events` (chỉ ghi thêm). Các nguồn là nhánh của `unchainedSQL` (`JS/internal/repository/chain.go:40+`). Đã có `contract_version`, `contract_signature`, `contract_status`, `board_event`, `termination_note`, `start_plan`, `progress_update`, `contract_reminder`.
- `ChainUsecase.Run` gom Merkle root, phát `anchor.requested`; blockchain-service gửi self-transfer `data=root` lên Fuji 43113 và trả `anchor.confirmed`/`anchor.failed` (`chain_usecase.go:22-64`, `main.go`).
- Proof công khai chỉ có kind, thời điểm, `payload_hash`; chữ không ra ngoài (`chain_usecase.go:273,310`; `verify_contract_proof.py`). Verify dùng `payload_hash` đã lưu, **không dựng lại payload từ bảng nguồn**.

## 4. File storage & security

| Hạng mục | Hiện có | Bằng chứng |
|---|---|---|
| Provider | MinIO (S3 API). Bucket riêng tư `job-staging` (tự xoá sau 1 ngày), `job-attachments` | `docker-compose.yml:391-415` |
| Upload | Khai báo (tên, size, SHA-256) → presigned **PUT** vào staging (TTL `ATTACH_UPLOAD_TTL` 15 phút) → `complete` | `attachment_usecase.go:118-190` (`Submit`), `config.go:92` |
| Kiểm tra | Đọc lại, so size + SHA-256 → `filescan.Inspect` (MIME thật từ nội dung, cấu trúc zip/docx/pdf) → ClamAV → mã hoá AES-GCM (`JOB_DATA_KEY`) → bucket chính | `attachment_usecase.go:196-325` (`Complete`, `verdict`) |
| Whitelist | `.pdf .png .jpg .jpeg .webp .docx .zip` | `packages/go-filescan/inspect.go:74-78`, test `inspect_test.go:488-499` |
| Dung lượng | 50 MB/file (`ATTACH_MAX_BYTES`), đọc cả file vào RAM (`ponytail`) | `config.go:123`, `attachment_usecase.go` (Complete) |
| Ảnh | Ảnh lẻ qua kiểm duyệt NSFW (ADR-035); ảnh trong `.zip` **chỉ qua ClamAV** | `attachment_usecase.go:296-310`; HANDOVER mục 8 |
| Strike | File malware làm khoá đăng tải theo tài khoản (`checkNotBlocked`) | `job_usecase.go:632-641`, `store.go:200` |
| Download | **Không có presigned GET cho người dùng**: tải đi qua job-service, giải mã, quét lại nếu cũ (`RESCAN_AFTER`), semaphore `downloads`, header `attachment` + `nosniff` + `no-store` | `attachment_usecase.go:591-648` (`Content`), `handler.go:50,695-712` |
| Log | `job.access_log` (chỉ ghi thêm), action đã có `download_delivery` từ `0003` (chưa dùng), fail-closed | `0003_confidential.up.sql:27-36`, `0005_nda_versions.up.sql:74-77`, HANDOVER nguyên tắc 18 |
| Retention | Không có job dọn dẹp. Xoá job chỉ đặt `deleted_at`, object còn lại | HANDOVER mục 8 ("Xoá job không xoá object") |
| Không fetch link | Nguyên tắc 10 (SSRF) | HANDOVER nguyên tắc 10 |

**Rủi ro khi tái dùng `job.attachments`:**
- `LockAttachment` và `AttachmentByID` **không lọc `purpose`** (`attachments.go:51-54,78-79`). Route file brief (`Content`, `Remove`) sẽ trả hoặc xoá được file bàn giao nếu không chặn theo `purpose`.
- Các truy vấn liệt kê và đếm đã lọc `purpose = 'brief'` (`attachments.go:44-45`, `store.go:212-213,331-333`), nên file bàn giao không lọt vào brief.

## 5. Database & backend

- **Migration:** golang-migrate, mỗi service một bảng version. job-service có `0001…0015`, `0017`; **`0016` chưa từng tồn tại** (`git log --all` không có). Số tiếp theo là **`0018`**. ADR tiếp theo là **041**.
- **Quy ước:**
  - Bảng bằng chứng chỉ ghi thêm, dùng trigger `job.forbid_mutation` (hàng + `TRUNCATE`).
  - Mỗi lần thêm nguồn hash chain phải đổi CHECK `chain_events.kind`.
  - Migration `down` từ chối chạy khi đã có dữ liệu (`0013_progress.down.sql`).
  - View admin ở `admin_read.*` (`0017_admin_read.up.sql`, ADR-036).
- **Concurrency:**
  - Khoá hàng `FOR UPDATE` theo thứ tự job → contract.
  - Unique key + `ON CONFLICT DO NOTHING` cho idempotency (`contract_reminders` UNIQUE, `InsertSignature` `ON CONFLICT DO NOTHING`).
  - Bắt 23505 thành lỗi nghiệp vụ (`InsertTerminationNote` → `ErrNoteExists` → `ErrAlreadyResponded`, `contracts.go:186-196`).
  - Hash chain dùng advisory lock (`chain.go`, `LockChaining`).
- **Worker nền:** goroutine trong `main.go`: outbox relay, anchor round, reminder round (`REMINDER_INTERVAL`), moderation sweep. An toàn khi nhiều pod chạy cùng lúc. **Không có scheduler riêng, không có Redis queue**. Redis chỉ dùng cho rate limit (`redisx.NewRateLimiter`).
- **Notification:** job-service ghi outbox → RabbitMQ `fdasmart.events` → notification-service ghi Postgres + đẩy WS. Binding viết tay ở `consumer.go:34+`. Builder chung cho sự kiện hợp đồng ở `build.go:134-138` (`contractNotifications`, gửi theo `recipient_ids`).

## 6. Frontend (Next.js)

- **Màn hợp đồng:** `apps/web/app/components/contracts/ContractDetail.tsx` (1086 dòng).
  - Tab `ContractTab = 'doc' | 'board'` (dòng 110), điều khiển qua `?ctab=`.
  - `hasBoard` khi `signed`, hoặc khi `cancelled`/`terminated` đã từng ký (dòng 144).
  - Tab ở dòng 184. Cột chính hiện `ProgressPanel`, `Termination`, `Editor` (dòng 197-205).
- **Trình soạn:** `Editor` (dòng 871+). Milestone có ô `review_days` và `max_revisions` (dòng 968-970), nút thêm milestone (dòng 979). Đây là chỗ đặt chip Single / Milestone.
- **Danh sách:** `ContractsView.tsx`, `ContractListCard.tsx`, `InProgressView.tsx` (chỉ lọc `signed`, dòng 21). Tab "Hoàn thành" của Quản lý job **trống** (HANDOVER mục 8, B16).
- **Lib:**
  - `apps/web/lib/contracts.ts`: `ContractView.progress` (dòng 122-123), `contractStatusLabel` (dòng 402-412, chưa có `completed`).
  - `apps/web/lib/jobs.ts:1011` `uploadAttachment` (hash trong trình duyệt → PUT presigned → `complete` có thử lại khi `SCAN_UNAVAILABLE`), cứng tiền tố `/jobs/:id/attachments`.
- **Role:** `my_role` từ server (`client | freelancer | moderator`). UI ẩn nút theo vai; server vẫn là nơi quyết định.
- **Quy ước:** `apps/web/DESIGN.md`:
  - Token màu; dùng lại `project-ui`, rồi `marketplace/ui.tsx`, rồi `shared`, rồi shadcn.
  - Chuỗi có đủ hai thứ tiếng (`t(vn, en)`).
  - Hash dùng `font-mono` + `CopyValue`.
  - Trạng thái: emerald (xong), amber (chờ), rose (lỗi).

## 7. Có thể tái sử dụng

| Cần | Dùng lại | Ghi chú |
|---|---|---|
| Khoá + kiểm vai + trạng thái | `ContractUsecase.locked`, `contractRole`, `setStatus` | Giữ thứ tự khoá job → contract |
| File bàn giao | Luồng `Submit`/`Complete`/`verdict`/`Content` của `AttachmentUsecase`, `filescan`, ClamAV, `crypto.Seal/Open`, semaphore download, `access_log` (`download_delivery`) | Tách hàm dùng chung; chặn route brief theo `purpose` |
| Bằng chứng | Mẫu bảng chỉ ghi thêm + nhánh mới trong `unchainedSQL` | Proof công khai không đổi định dạng |
| Thông báo | `enqueueJobEvent`, `contractEvent`, `contractNotifications` | Thêm routing key, thêm binding trước |
| Tự nghiệm thu | Reminder round trong `main.go`; mẫu `AutoCompleteDue` của escrow | Không cần worker hay service mới |
| Nhắc trước hạn (O2) | `job.contract_reminders` (UNIQUE chống gửi trùng, anchor) | Thêm kind mới, anchor theo delivery |
| Upload web | `uploadAttachment` | Tách thành `uploadFile(base, …)` |
| Validate chữ | `checker.signed` (chặn ký tự điều khiển và Cf) | Như termination và progress |

**Không cần service mới:** mọi dữ liệu và luồng liên quan đã nằm ở job-service, và CLAUDE.md cấm gọi trực tiếp service → service.
