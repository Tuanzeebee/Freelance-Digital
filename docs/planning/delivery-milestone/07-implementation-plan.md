# 07 — Kế hoạch triển khai

> Cập nhật vòng 4 (09/11/2026): D25–D28, D2c [PO ✔]; Phase 1 phê duyệt có điều kiện, tự nghiệm thu vẫn khoá với `contract-v1`. Nhãn: **[PO ✔]** · **[KT]** · **[LS]** · **[MỞ]** (như `08`). **Chưa triển khai** gì.
> **Phase 1: PO ✔ có điều kiện (09/11/2026)**, điều kiện ở `08` §5. Tự nghiệm thu vẫn khoá với `contract-v1`. **Code xong và PO duyệt 09/11/2026** (nhánh `feature/deliveries`, chưa commit). Phase 2 code xong và PO duyệt 09/11; Phase 3 (web) code xong và PO duyệt 10/11; Phase 4 code xong và PO duyệt 10/11; Phase 5 (E2E 152/152, ADR-041 Proposed, HANDOVER) xong và PO duyệt 10/11; Phase 6 xong 10/11 trừ D21 (PO để sau; production từ chối purge thật tới khi có hold), chờ PO duyệt; lệch so với plan ghi ở HANDOVER mục 8.
> Mỗi Phase dừng chờ PO duyệt. Làm native, không subagent. Nhánh `feature/deliveries` từ `main`.
> Thay plan cũ `docs/superpowers/plans/2026-11-02-ban-giao-nghiem-thu.md`: migration `0014` → `0018`, ADR-035 → **ADR-041**.

## 1. Tổng quan phase

| Phase | Nội dung | Service | Cần trước | Deploy riêng? |
|---|---|---|---|---|
| 1 | `0018`; file bàn giao (moderation D4, chặn `.zip` D22); nộp; nghiệm thu/sửa (hạn tuyệt đối D1 **chỉ khi có căn cứ**, X1-A cho mẫu không căn cứ); `reviewDueAt` (D23); hoàn tất; Terminate catch-up **chỉ khi có căn cứ** (D2b); invariant milestone (D10) và version (D12); audit + lý do bắt buộc của moderator (D6, D6b); route; chain; `HiredOn`; khoá bảng; guard `STRIKE_LIMIT ≥ 2` | job-service | **Đã đủ** (PO ✔ 09/11) | **Không** (phát routing key mới; chờ Phase 2, F10) |
| 2 | Worker tự nghiệm thu (gated theo mẫu, D8); nhắc 24 giờ (D3); nhắc quá hạn hai bên cho mẫu không căn cứ (X1-A, D24); reminder milestone bỏ qua IN_REVIEW/ACCEPTED; notification (binding, `AUTO_ACCEPTED` → hai bên); false positive strike (`0019`) | job-service, notification-service | Phase 1 ✔ + D16b ✔, D24 ✔ (09/11) | Có. Thứ tự: notification → `0018`/`0019` → job-service |
| 3 | Web: tab Bàn giao, client review (nút theo `review_open` server trả), nhãn trễ/quá hạn, chip Single, `completed` "Hoàn tất", câu D20 (tạm thời), cảnh báo link, "không nhận .zip", giới hạn ảnh 5 MB/4096 px báo **trước khi upload** (D26), câu giới hạn ảnh trong DOCX/PDF (D25), chọn lý do cho moderator, chuông | apps/web | Phase 2 | Có |
| 4 | Link trong báo cáo tiến độ (O6), `0020` | job-service, web | Phase 3 | Có |
| 5 | E2E, UAT, ADR-041, HANDOVER, security self-review, graphify | toàn bộ | Phase 1–4 + **D7, D17** | — |
| 6 | Retention: dọn file chờ nộp 30 ngày, purge 12 tháng, 410, dry-run, hold (`0021`) | job-service | **D21** [LS] | Có (dry-run mặc định) |

**Ngoài phạm vi:**
- Flutter (O9).
- Milestone Dependency (D9 [PO ✔]).
- Mẫu hợp đồng mới có điều khoản tự nghiệm thu: cần luật sư (O2, D8, X1). Chỉ thêm vào `templateCaps` khi văn bản đã được duyệt. Đến lúc đó, tự nghiệm thu không chạy cho hợp đồng thật.
- Hỗ trợ `.zip` trong bàn giao (D22): chỉ xem lại khi có giải nén an toàn, giới hạn tài nguyên, kiểm duyệt từng file.
- Mọi luồng tiền (D8).
- Sửa ADR-011/035/036/038.

## 2. Phase 1: file dự kiến thay đổi

Gốc: `services/job-service/`.

**Tạo mới**
| File | Nội dung |
|---|---|
| `migrations/0018_deliveries.up.sql` / `.down.sql` | `04` §2.1, §2.2, §3.1–§3.6 (gồm `access_log.reason_code/reason_text`, reminder `review_due_soon`/`review_overdue`); trigger D10, D12, `attachments_delivery_frozen`; `down` từ chối khi có dữ liệu |
| `internal/repository/deliveries.go` | `InsertDelivery`, `InsertDeliveryReview` (23505 → sentinel), `InsertAutoReview` (`ON CONFLICT DO NOTHING`, trả đã chèn hay chưa), `Deliveries`, `DeliveryFiles`, `AttachToDelivery`, `CountPendingDeliveryFiles`, `LockDeliveryFile`, `OverdueReviewsFor(contractID, now)` (cho catch-up) |
| `internal/usecase/delivery.go` | `templateCaps`, `autoAcceptBasis`, `reviewDueAt` (D23), `validateDelivery`, `deliveryManifest`, `milestoneStates`, `Deliver`, `AcceptDelivery`, `RequestRevision`, `autoAcceptOverdue(tx, …)` (dùng chung cho worker Phase 2 và catch-up), `completeIfDone`, `deliveriesView` |
| `internal/usecase/delivery_files.go` | `SubmitDeliveryFile` (đuôi bàn giao, chặn `.zip`), `CompleteDeliveryFile`, `RemoveDeliveryFile`, `DeliveryFileContent` (quyền theo `contractRole`; log mọi người không phải người upload; moderator bắt buộc lý do) |
| `internal/handler/deliveries.go` | `registerDeliveries` + A1–A7 |
| Test | `usecase/delivery_test.go`, `delivery_integration_test.go`, `delivery_files_integration_test.go`, `delivery_migration_integration_test.go`, `handler/deliveries_test.go` |

**Sửa**
| File | Thay đổi |
|---|---|
| `internal/entity/contract.go` | `Delivery`, `DeliveryReview`; comment `Status` thêm `completed` |
| `internal/entity/job.go` (`Attachment`, dòng 120) | `ContractID`, `MilestoneSeq`, `DeliveryID` |
| `internal/repository/store.go` (`attachmentColumns` dòng 315, `scanAttachment` dòng 319) | Ba cột mới |
| `internal/repository/attachments.go` | Insert/Save ghi cột mới |
| `internal/repository/contracts.go` (`HiredOn` dòng 242) | `status IN ('signed','completed')` |
| `internal/repository/chain.go` (`unchainedSQL`) | Nhánh `delivery`, `delivery_review`; nhánh `access` thêm lý do **chỉ khi có** (payload dòng cũ không đổi) |
| `internal/repository/nda.go` (`logAccessSQL` dòng 71, nơi chèn `access_log`) | Ghi `reason_code`/`reason_text` |
| `internal/usecase/attachment_usecase.go` | Tách `finish`/`openClean`; route brief 404 với `purpose = 'delivery'` |
| `internal/usecase/contract_usecase.go` | `contractCompleted`; `ContractView.Deliveries`; `Get` dựng view cho `signed`/`terminated`/`completed` |
| `internal/usecase/termination.go` (`Terminate`) | Trong cùng `locked`: nếu `autoAcceptBasis` thì gọi `autoAcceptOverdue` **trước** `setStatus(terminated)` (D2b); mẫu không căn cứ thì bỏ qua bước này. Nếu catch-up làm mọi milestone accepted: `completed`, **không** terminate, trả 409 `CONTRACT_COMPLETED` sau khi commit (D2c [PO ✔]). Hợp đồng đã `completed` từ trước: cũng 409 `CONTRACT_COMPLETED` [KT]. Luồng: `03` §11 |
| `internal/usecase/events.go` | 4 topic (`job.delivery_submitted`, `job.delivery_revision_requested`, `job.delivery_accepted`, `job.contract_completed`); `jobEvent.Auto *bool`, `jobEvent.DeliveryVersion int` (`delivery_version`; không dùng `version`, vì đó là phiên bản hợp đồng); `schemaVersionFor(key)`: 2 cho đúng 4 key, 1 cho mọi key khác (D28). **Không** đổi hằng `eventSchemaVersion`, vì `anchor.requested` (`chain_usecase.go:59`) dùng nó |
| `internal/usecase/errors.go` | `ErrRevisionsExhausted`, `ErrAlreadyReviewed`, `ErrReviewWindowClosed`, `ErrContractCompleted` (`ErrFileExpired` để Phase 6) |
| `internal/usecase/board_usecase.go` (dòng 168, 318) | `completed` khoá bảng |
| `internal/handler/handler.go` (dòng 112, ~269) | `registerDeliveries`; ánh xạ lỗi mới |
| `internal/config/config.go` (dòng 129) | Từ chối `STRIKE_LIMIT < 2` (D16) |
| Test hiện có (`board_integration_test.go`, `chain_integration_test.go`, `access_integration_test.go`, `termination*_test.go`, `attachment*_test.go`, `config_test.go`, `events_integration_test.go`) | Ca `completed`, chain mới, `HiredOn`, route brief 404, catch-up, config; `wantEnvelope` (khoá version 1) giữ nguyên cho sự kiện cũ, thêm test khoá version 2 cho 4 key mới |

**Không đổi:** api-gateway, escrow, dispute, blockchain, notification-service, web, `contract-v1.txt`, `canonicalText`, golden hash hiện có, `go.mod`, ADR-011/035/036/038, `packages/go-filescan`, `packages/go-imaging`.

**Phase 1 KHÔNG gồm** (điều kiện 5 của PO): worker tự nghiệm thu và vòng nhắc mới (Phase 2), binding/thông báo (Phase 2), `strike_reviews` (Phase 2), web (Phase 3), link tiến độ (Phase 4), E2E/ADR-041/HANDOVER đầy đủ (Phase 5), retention/410 (Phase 6). `autoAcceptOverdue` có trong Phase 1 **chỉ** vì Terminate catch-up cần; với `contract-v1` nó trả 0.

## 3. Phase 2–6: file dự kiến

- **Phase 2:**
  - job-service: `usecase/delivery.go` (`AutoAccept` gọi `autoAcceptOverdue`, chỉ hợp đồng có căn cứ), `reminder.go`/`reminder_usecase.go` (`review_due_soon`; `review_overdue` cho mẫu không căn cứ theo D24; bỏ qua milestone IN_REVIEW/ACCEPTED), `repository/deliveries.go` (`DueReviews`), `config.go` (`REVIEW_REMINDER_BEFORE=24h`), `main.go` (gọi `AutoAccept` sau `reminders.Run`).
  - Strike: `migrations/0019_strike_reviews.*`, `repository/store.go` (`CountStrikes`), endpoint moderator trong `handler/handler.go` cạnh `/moderation/jobs`.
  - notification-service: `internal/consumer/consumer.go` (bindings), `internal/usecase/build.go` (thêm key vào nhánh `contractNotifications`, chữ cho `review_due_soon` và `AUTO_ACCEPTED`) + test.
- **Phase 3** (`apps/web`):
  - `lib/jobs.ts` (tách `uploadFile` từ `uploadAttachment` dòng 1011)
  - `lib/deliveries.ts` (+ test)
  - `lib/contracts.ts` (`completed` / "Hoàn tất", `ContractTab` thêm `'deliveries'`, `ContractView.deliveries`)
  - `lib/notifications.ts`
  - `app/components/contracts/DeliveriesTab.tsx` (+ test)
  - `ContractDetail.tsx` (tab dòng ~184, dải hoàn tất, chip ở `Editor` dòng 871+)
  - `InProgressView.tsx` / `ContractsView.tsx`
- **Phase 4:** `migrations/0020_progress_links.*`, `usecase/progress.go`, `repository/progress.go`, `repository/chain.go`, web `ProgressPanel.tsx`, `lib/contracts.ts`.
- **Phase 5:**
  - `services/asset-service/test/e2e/e2e_job.py`
  - `docs/decisions/041-job-delivery-acceptance.md` (Proposed)
  - `services/job-service/HANDOVER.md` (nguyên tắc 71+, bản đồ code, API, UAT, việc mở)
  - `services/notification-service/README.md`
  - `CLAUDE.md`/`AGENTS.md` (chỉ khi PO duyệt)
  - `graphify update .`
- **Phase 6:**
  - `migrations/0021_retention.*`
  - `usecase/retention.go` (+ test)
  - `repository/retention.go`
  - `config.go` (`RETENTION_DRY_RUN`, `RETENTION_INTERVAL`, `DELIVERY_RETENTION=8760h`, `PENDING_FILE_RETENTION=720h`)
  - `main.go`
  - `delivery_files.go` (410 `FILE_EXPIRED`)
  - Endpoint moderator đặt/gỡ hold (D21)

## 4. Test strategy

| Lớp | Nội dung | Ngưỡng |
|---|---|---|
| Unit Go | `validateDelivery`; manifest golden; `milestoneStates` (mọi trạng thái, cờ `late`/`review_overdue`/`contract_ended`); `reviewDueAt` (D23: 23:59:59.999999 và 00:00:00 giờ VN, cuối tháng, `review_days` 3 và 14); `autoAcceptBasis` (`contract-v1` = false); `dueReminders` với `review_due_soon`/`review_overdue`; validate lý do moderator; đuôi bàn giao (`.zip` bị chặn, `.ZIP` hoa cũng bị chặn) | — |
| Integration Go (Postgres dùng một lần, `-p 1`, `-race` trong `golang:1.26` + `CGO_ENABLED=1`) | Mọi test ở §2 và C1–C18 của `03`; X1-A (v1 sau hạn vẫn Accept được, không tạo AUTO_ACCEPTED); D2b hai nhánh; trigger D10/D12/frozen; `down` từ chối | usecase ≥ 80% |
| Handler | Mã lỗi (`REVIEW_WINDOW_CLOSED`, `REVISIONS_EXHAUSTED`, `ALREADY_REVIEWED`, `CONTRACT_COMPLETED`, `FILE_EXPIRED`), `:seq` sai → 404, header tải, lý do moderator thiếu → 400 | — |
| notification-service | Mỗi key → đúng người (`AUTO_ACCEPTED` → hai bên); `data` chỉ có khoá cho phép; danh sách binding | — |
| Web (Vitest) | Tab theo vai; hết lượt; quá hạn (409 hiện thông báo); ảnh đang kiểm duyệt; moderator; `completed`; link `rel`; chip Single; câu D20 có "tạm thời" | Không tăng 6 lỗi `DashboardView` |
| E2E (`e2e_job.py`, `p3e2e`) | Luồng 2 milestone (bên dưới) | 100%, ghi số thật |

**Kịch bản E2E (Phase 5):**
1. F tải PDF + một ảnh (chờ moderation approved) cho milestone 1, nộp kèm link.
2. C tải file (có `download_delivery`); route brief với id đó → 404.
3. C yêu cầu sửa → F nộp v2 → C nghiệm thu.
4. F nộp milestone 2 → C nghiệm thu → `completed`, hai bên nhận `job.contract_completed`; ghi bảng task → 409 `BOARD_LOCKED`; F vẫn đọc được brief.
5. Hợp đồng khác: F nộp → Terminate → F và C vẫn tải được file (D5); thao tác client → 409.
6. Moderator tải file không lý do → 400; có lý do → `access_log` đủ trường (D6b). Khai báo `.zip` → 400 (D22).
7. X1-A và D2b **không** kiểm ở E2E: `review_days` ≥ 3 và job-service không có đồng hồ demo (khác escrow, ADR-038 D6). Hai luật này được kiểm bằng test tích hợp với `now` giả.
8. `DELETE` trên bảng mới bị trigger từ chối; `UPDATE contract_milestones` sau khi ký bị từ chối.
9. Proof có `delivery`/`delivery_review`, không có chữ.

Tự nghiệm thu và catch-up kiểm bằng test tích hợp với đồng hồ giả và mẫu giả lập có căn cứ (vì `contract-v1` không có căn cứ).

## 5. Definition of Done

| Phase | DoD |
|---|---|
| **1** | `0018` up/down trên DB dùng một lần; `down` từ chối khi có dữ liệu. Test §2 xanh + `-race`; usecase ≥ 80%; `go vet` sạch. Có test cho: C1–C7, C10, C11, C15, C17; D1 (409 sau hạn, chỉ mẫu có căn cứ); X1-A (mẫu v1 sau hạn vẫn thao tác được); D2b (hai nhánh); D2c (catch-up hoàn tất → `completed` + 409, không terminate; gọi lại → 409, không ghi thêm); D27 (trigger cấm đổi `delivery_id` và cấm xoá file đã gắn; truy ngược log → lần nộp); D28 (đúng 4 key mang version 2, reminder và `anchor.requested` giữ 1, khoá `delivery_version`); `contract-v1` không bao giờ sinh `auto_accepted`; D10, D12 (trigger); D5 (tải sau Terminate); D6/D6b (log + lý do bắt buộc); D22 (`.zip` 400); D23 (biên nửa đêm VN); route brief 404; `HiredOn`. Không đổi gateway, `contract-v1`, ADR. Báo số liệu thật, dừng. |
| **2** | Worker idempotent (C1, C8), no-op sau Terminate (C5), chỉ chạy với mẫu có căn cứ (D8). Nhắc 24 giờ đúng một lần (C9). Nhắc quá hạn hai bên cho mẫu không căn cứ, không nhắc sau quyết định (C18). `AUTO_ACCEPTED` báo hai bên. False positive loại khỏi `CountStrikes`. notification-service có binding + test. Thứ tự deploy ghi rõ. Dừng. |
| **3** | Tab đúng ba vai; nút khớp server (cả trường hợp quá hạn); nhãn trễ; ảnh đang kiểm duyệt; "Hoàn tất"; câu D20 có ghi "tạm thời"; cảnh báo link/zip; VN/EN đủ; `tsc`, lint, build, Vitest xanh; ảnh chụp hai vai. Dừng. |
| **4** | `0020` up/down; 0–3 link; payload chain dòng cũ không đổi (test). Dừng. |
| **5** | E2E xanh (số thật); UAT trong HANDOVER; ADR-041 Proposed; HANDOVER; security self-review (ghi rõ là tự review); graphify. Không push hay PR khi PO chưa bảo. |
| **6** | Dry-run in đúng số file/dung lượng; chạy thật chỉ khi PO bật; purge giữ metadata + hash, proof vẫn kiểm được; 410 `FILE_EXPIRED`; hold chặn purge; file chờ nộp xoá sau 30 ngày; nhiều pod an toàn. |

## 6. Risk assessment

| # | Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|---|
| R1 | Deploy job-service trước binding → outbox kẹt mọi sự kiện | TB | Cao | Thứ tự deploy cố định; Phase 1 không deploy riêng |
| R2 | File bàn giao lộ qua route brief | TB | Cao | Chặn `purpose` + test |
| R3 | Nghiệm thu hai lần, sự kiện trùng | Thấp | Cao | Khoá + UNIQUE + `ON CONFLICT` + sự kiện chỉ khi chèn |
| R4 | Terminate và worker cho kết quả phụ thuộc thời điểm | TB | TB | Catch-up trong `Terminate` (D2b); worker no-op sau Terminate (D2) |
| R5 | Milestone v1 kẹt sau hạn (D1 × D8) | — | — | **Đã xử lý**: X1-A [PO ✔] (mẫu không căn cứ không có hard deadline) |
| R6 | Tự nghiệm thu thiếu cơ sở pháp lý | — | Pháp lý | Chỉ bật theo mẫu có căn cứ (D8); `contract-v2` qua luật sư |
| R7 | Nghiệm thu bị hiểu là đã chuyển quyền hoặc tiền | TB | Pháp lý | Chữ UI theo D8; bất biến không giải ngân |
| R8 | ai-service chết chặn nộp có ảnh | TB | TB | Có chủ đích (D4); alert; freelancer xoá ảnh hoặc chờ |
| R9 | Ảnh né NSFW: `.zip` đã chặn (D22); còn ảnh trong `.docx`/PDF | TB | TB | D25 [PO ✔] (chấp nhận, ghi giới hạn) |
| R16 | Ảnh thiết kế > 5 MB / 4096 px bị từ chối | Cao với mockup | Thấp | D26 [PO ✔]; UI báo trước khi upload |
| R17 | Client và server tính hạn lệch nhau | Thấp | TB | Web không tự tính; chỉ dùng `review_open`/`review_due_at` server trả; một hàm `reviewDueAt` (D23) |
| R10 | Purge xoá bằng chứng đang tranh chấp | Thấp (chưa có tranh chấp job) | Cao | Hold (D21) trước khi bật chạy thật |
| R11 | Freelancer mất quyền brief khi `completed` | Cao nếu quên | TB | Sửa `HiredOn` ở Phase 1 + test |
| R12 | Dữ liệu cá nhân trong chữ tự do | TB | Pháp lý | Backlog privacy; câu D20 tạm thời |
| R13 | False positive khoá tài khoản | Thấp | TB | Ngưỡng ≥ 2 + `strike_reviews` (D16) |
| R14 | Mâu thuẫn ADR-011 và code | — | Thấp | Ghi ở `01` F6; không sửa ADR (D17) |
| R15 | Phần D sau này cần đổi milestone đã ký | Thấp | TB | Trigger D10 buộc phụ lục đi bảng riêng |
