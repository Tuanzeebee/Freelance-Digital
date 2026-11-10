# 08 — Quyết định: đã chốt và còn mở

> Cập nhật vòng 4 (09/11/2026). **Phase 1 đã được PO phê duyệt có điều kiện** (§5). Tính năng tự nghiệm thu **vẫn bị khoá** với `contract-v1`.
> Phase 1–6 đã code (10/11/2026, nhánh `feature/deliveries`, chưa commit; Phase 6 không có D21); tóm tắt ở [ADR-041](../../decisions/041-job-delivery-acceptance.md).

**Nhãn**

| Nhãn | Nghĩa |
|---|---|
| **[PO ✔]** | PO đã xác nhận |
| **[KT]** | Đề xuất kỹ thuật (cách làm) |
| **[LS]** | Cần luật sư xác nhận trước khi dùng với hợp đồng hoặc người dùng thật |
| **[MỞ]** | Chờ PO |

**Không sửa:** ADR-011, ADR-035, ADR-036, ADR-038, `contract-v1.txt`, `canonicalText`, hash các hợp đồng đã ký.

## 1. Quyết định gốc O1–O10

| # | Quyết định | Nhãn |
|---|---|---|
| O1 | Single Delivery = hợp đồng 1 milestone; chip Single / Milestone ở trình soạn | [PO ✔] |
| **O2** | Tự nghiệm thu **chỉ** áp dụng cho hợp đồng có điều khoản tự nghiệm thu hợp lệ trong phiên bản đã ký. Với hợp đồng đó: hạn tuyệt đối (D1), nhắc trước 24 giờ (D3), `AUTO_ACCEPTED` ghi riêng với Accept của client. Hợp đồng **không** có điều khoản: không tự nghiệm thu, client vẫn thao tác sau hạn, nhắc hai bên (X1). Chỉ bật cho hợp đồng thật khi luật sư đã xác nhận điều khoản. | [PO ✔] [LS] |
| O3 | Không có Reject; chỉ Accept / Request Revision; dừng hẳn thì Terminate | [PO ✔] |
| O4 | Hết lượt sửa → chỉ Accept hoặc Terminate | [PO ✔] |
| O5 | Không upload MP4/PSD/FIG/AI (dùng link); không mở rộng whitelist `go-filescan` | [PO ✔] |
| O6 | Báo cáo tiến độ tối đa 3 link (Phase 4) | [PO ✔] |
| O7 | Terminate được khi In Review; giữ bằng chứng; Accepted giữ nguyên | [PO ✔] |
| O8 | File giữ 12 tháng sau khi hợp đồng kết thúc; xoá object, giữ hash + metadata | [PO ✔] |
| O9 | Web trước, Flutter sau | [PO ✔] |
| O10 | Milestone không bắt buộc thứ tự | [PO ✔] |

## 2. Quyết định D

### 2.1 Tự nghiệm thu, hạn, Terminate

| # | Quyết định | Nhãn |
|---|---|---|
| X1 | (A) Hợp đồng **không** có điều khoản: không tự nghiệm thu; client vẫn Accept/Request Revision sau hạn; nhắc hai bên. Hard deadline + `AUTO_ACCEPTED` chỉ cho hợp đồng **có** điều khoản hợp lệ | [PO ✔] [LS] |
| D1 | Với hợp đồng **có** điều khoản: từ `review_due_at`, client không Accept/Revision (409 `REVIEW_WINDOW_CLOSED`); worker ghi `AUTO_ACCEPTED` | [PO ✔] |
| D2 | Terminate dừng toàn bộ Auto Accept; worker chạy sau Terminate là no-op | [PO ✔] |
| D2b | Hợp đồng **có** điều khoản, lần nộp đã quá hạn mà worker chưa xử lý: Terminate ghi `AUTO_ACCEPTED` trước. Hợp đồng **không** có điều khoản: Terminate không tạo `AUTO_ACCEPTED`. Nguyên tử, có khoá, idempotent; milestone đã Accepted giữ nguyên | [PO ✔] |
| D2c | Nếu bước tự nghiệm thu trong Terminate làm **mọi** milestone Accepted thì hợp đồng thành `completed`, **không** Terminate, trả **409 `CONTRACT_COMPLETED`**. Nếu chưa `completed`: Terminate tiếp theo D2. Transaction, khoá, idempotency nhất quán với worker | [PO ✔] |
| D3 | Nhắc client một lần trước 24 giờ; `AUTO_ACCEPTED` báo **hai bên** | [PO ✔] |
| D23 | Deadline = cuối ngày giờ VN (`Asia/Ho_Chi_Minh`), lưu UTC, một quy tắc biên cho client, worker, backend; dùng lại cách tính deadline milestone (§4) | [PO ✔]; cách đếm "N ngày" [LS] |

**Cách làm [KT]:**
- `autoAcceptBasis(c) = templateCaps[c.Template].AutoAccept`, là bảng hằng trong code. Hiện chỉ có `contract-v1 → false`.
- **Không có cờ cấu hình** nào bật được tự nghiệm thu. Muốn bật thì phải thêm một mẫu mới vào code sau khi luật sư duyệt. Đây là "khoá" cho `contract-v1`.
- Test dùng một mẫu giả lập chỉ tồn tại trong test.

### 2.2 File, quyền, audit

| # | Quyết định | Nhãn | Thực tế code / cách làm |
|---|---|---|---|
| D4 | Ảnh phải được moderation approved mới nộp; lỗi/timeout không tự cho qua | [PO ✔] | Ảnh (MIME sniff png/jpeg/webp) tự vào moderation bất kể `purpose` (`attachment_usecase.go:296`); `error` không đổi gì, sweep hỏi lại sau 5 phút, không có nhánh tự duyệt (`:381-388`) |
| D5 | Hai bên tải bằng chứng trong suốt retention, kể cả sau Terminate | [PO ✔] | [KT] Quyền theo `contractRole`, không theo `readAccess` |
| D6, D6b | Moderator tải phải có audit log và **bắt buộc** mã lý do (`dispute_review`, `abuse_report`, `legal_request`, `other`; `other` phải mô tả). Log gồm moderator ID, file ID, Job/Delivery ID, thời gian, hành động, lý do | [PO ✔] | [KT] `access_log`: `account_id`, `attachment_id`, `job_id`, `at`, `action='download_delivery'`, `reason_code`, `reason_text` (cột mới) |
| D22 | Chặn `.zip` trong Delivery Submission (MVP); ghi rõ ở UI và tài liệu | [PO ✔] | [KT] Chặn ở usecase; đuôi bàn giao `.pdf .png .jpg .jpeg .webp .docx`; không đổi `go-filescan` |
| **D25** | **Chấp nhận** giới hạn: ảnh nhúng trong DOCX/PDF **không** qua NSFW (chỉ ClamAV + kiểm cấu trúc). Ghi rõ ở UI và HANDOVER. **Không được tuyên bố** mọi ảnh trong tài liệu đã kiểm duyệt. Xử lý triệt để cần ADR mới + đánh giá tác động ADR-035 | [PO ✔] | Câu UI: "Ảnh lẻ (PNG, JPG, WebP) được kiểm duyệt tự động. Ảnh nằm bên trong DOCX hoặc PDF chỉ được quét virus, chưa được kiểm duyệt nội dung." |
| **D26** | **Giữ** ảnh tối đa 5 MB và 4096 px. UI báo **trước khi upload**; gợi ý xuất PDF hoặc dùng link | [PO ✔] | Giới hạn của `go-imaging` (`imaging.go:29-31`). [KT] Web kiểm `file.size` trước khi khai báo và đọc kích thước ảnh trong trình duyệt (`createImageBitmap`, không thêm dependency) để báo sớm; server vẫn là bên quyết định (từ chối `size`, không strike) |
| **D27** | **Không** thêm cột Delivery ID vào audit log. Truy ra Delivery qua File ID. Quan hệ file ↔ lần nộp **bất biến** sau khi gắn | [PO ✔] | [KT] Trigger `attachments_delivery_frozen` cấm đổi `delivery_id`, `contract_id`, `milestone_seq`, `content_hash`, `storage_key`, `filename` và cấm `deleted_at` khi đã gắn (`04` §3.1). Retention chỉ đặt `object_purged_at`, không đụng quan hệ. Truy vấn audit: `access_log.attachment_id → attachments.delivery_id → deliveries` |
| D13 | File chưa gắn xoá sau 30 ngày kể từ upload thành công; file bàn giao giữ 12 tháng từ `closed_at`; hết hạn 410 `FILE_EXPIRED`; worker + dry-run | [PO ✔] | Phase 6 |
| D16 | Strike chung theo tài khoản, phân loại nguồn, hỗ trợ false positive, không khoá vì một lần | [PO ✔] | [KT] Phase 1: guard `STRIKE_LIMIT ≥ 2`; Phase 2: `strike_reviews` (D16b) |
| D19 | Không fetch link; khuyến khích commit SHA / version ID | [PO ✔] | — |
| D20 | Câu thông báo lưu trữ bằng chứng ghi rõ là nội dung tạm thời chờ rà soát pháp lý | [PO ✔] [LS] | — |

### 2.3 Sự kiện (D15, D28)

| # | Quyết định | Nhãn |
|---|---|---|
| D15 / **D28** | **Đúng bốn** sự kiện mới dùng `schema_version = 2`: `job.delivery_submitted`, `job.delivery_revision_requested`, `job.delivery_accepted`, `job.contract_completed`. Sự kiện nhắc hạn (`job.contract_reminder`, `job.contract_overdue`, kể cả giá trị `reminder` mới) và **mọi** sự kiện cũ giữ `1` | [PO ✔] |

**Kiểm tra tương thích (D28: consumer, enum validation, serialization) trên code hiện tại:**

| Điểm | Bằng chứng | Kết luận |
|---|---|---|
| Ai tiêu thụ `job.*` | Grep `"job.` trong `services/**/*.{go,py}`: chỉ job-service (producer, test) và notification-service (consumer); E2E `e2e_job.py` | Một consumer duy nhất |
| Consumer có đọc/kiểm `schema_version`? | notification-service: chỉ có trong comment (`build.go:19`); struct `jobPayload` không có trường này (`build.go:79-100`) | Version 2 không làm vỡ consumer |
| Trường lạ trong payload | Không chỗ nào dùng `DisallowUnknownFields` (grep job-service + notification-service); `encoding/json` bỏ qua khoá lạ | Thêm `auto`, `delivery_version` an toàn |
| Routing key lạ | `BuildNotifications` trả `ErrPermanent` cho key không biết (`build.go:138-145`) → DLQ | Phải thêm binding + nhánh build **trước** khi job-service phát (Phase 2), như nguyên tắc 30/64 |
| Giá trị `reminder` lạ ở web | Nhánh `default` "Có nhắc nhở về tiến độ job…" (`apps/web/lib/notifications.ts:286`); kind lạ → "Bạn có thông báo mới", không có link (`:245`, `:333`) | Không vỡ UI trước Phase 3 |
| Va chạm khoá payload | `version` **đã** là phiên bản hợp đồng (`contractEvent`, `events.go`; notification ghi `data.version`, `build.go:249`) | [KT] Số lần nộp dùng khoá mới **`delivery_version`**; không dùng lại `version` |
| Hằng version chung | `eventSchemaVersion = 1` (`events.go:50`) được `enqueueJobEvent` đóng dấu, và **cũng** dùng cho `anchor.requested` (`chain_usecase.go:59`), sự kiện blockchain-service đọc | [KT] Thêm `schemaVersionFor(key)`: 2 cho đúng bốn key, 1 cho mọi key khác. `anchor.requested` giữ nguyên hằng 1 |
| Test hiện có | `wantEnvelope` khoá `schema_version == 1` (`events_integration_test.go:72`) cho sự kiện cũ | Giữ nguyên; thêm test riêng khoá `2` cho bốn key mới và `1` cho reminder |

### 2.4 Khác

| # | Quyết định | Nhãn |
|---|---|---|
| D8 | UI không thay điều khoản; Auto Accept theo căn cứ + phiên bản hợp đồng; **không** giải ngân hoặc hành động tài chính dựa trên `AUTO_ACCEPTED` khi chưa có căn cứ và phê duyệt | [PO ✔] [LS] |
| D9 | Không làm Milestone Dependency | [PO ✔] |
| D10 | Invariant cấu trúc milestone sau khi ký ([KT] trigger) | [PO ✔] |
| D11 | Chỉ nhãn nộp trễ | [PO ✔] |
| D12 | Version tối đa `max_revisions + 1` | [PO ✔] |
| D14 | Không rút lần nộp đã gửi | [PO ✔] |
| D18 | Nhãn "Hoàn tất"; không đổi trạng thái job | [PO ✔] |

## 3. Kiểm tra nhất quán O2 · X1 · D1 · D2 · D2b · D2c

| Tình huống | Có điều khoản (`autoAcceptBasis = true`) | Không điều khoản (`contract-v1`) | Mâu thuẫn? |
|---|---|---|---|
| Client thao tác, `now < T` | Được | Được | Không |
| Client thao tác, `now ≥ T` | 409 `REVIEW_WINDOW_CLOSED` (D1) | Được (X1) | Không: D1 chỉ áp cho cột trái (O2) |
| Worker, `now ≥ T` | Ghi `AUTO_ACCEPTED` (D1) | Không ghi; chỉ nhắc (X1, Phase 2) | Không |
| Worker sau Terminate | No-op (D2) | No-op (D2) | Không |
| Terminate, có lần nộp quá hạn chưa xử lý | Ghi `AUTO_ACCEPTED` trước (D2b) → nếu mọi milestone accepted: `completed` + 409 `CONTRACT_COMPLETED` (D2c); ngược lại `terminated` | `terminated` ngay, không `AUTO_ACCEPTED` (D2b) | Không |
| Terminate, không có lần nộp quá hạn | `terminated` (D2) | `terminated` (D2) | Không |
| Terminate trên hợp đồng đã `completed` | 409 `CONTRACT_COMPLETED` [KT: thống nhất mã với D2c; hiện code trả `INVALID_STATE`] | như trái | Không |
| Milestone đã Accepted trước Terminate | Giữ nguyên (O7, D2b) | Giữ nguyên | Không |
| Tài chính | Không có hành động nào (D8) | Không có | Không |

Kết luận: **không còn mâu thuẫn** giữa O2, X1, D1, D2, D2b, D2c. Điểm [KT] duy nhất mới: Terminate trên hợp đồng **đã** `completed` cũng trả `CONTRACT_COMPLETED` thay vì `INVALID_STATE` (đã ghi vào `05`).

## 4. Định nghĩa hạn nghiệm thu (D23)

```
D = ngày lịch (Asia/Ho_Chi_Minh) của deliveries.at
T = review_due_at = vnToday(at).AddDate(0, 0, review_days + 1)      // 00:00:00 giờ VN của D + N + 1
    (vnToday: board.go:148; cùng công thức với deadline milestone vnDayStart(due).AddDate(0,0,1), reminder.go)
Lưu/trả về UTC, microsecond.   Còn hạn ⇔ now < T.   Quá hạn ⇔ now ≥ T.   Nhắc 24h ⇔ now ≥ T − 24h.
```

- Ví dụ `review_days` = 3: nộp 20/11 23:59 VN → T = `2026-11-23T17:00:00Z`; nộp 21/11 00:00 VN → T = 25/11 00:00 VN.
- Một hàm `reviewDueAt` dùng chung cho view, kiểm hạn khi client ghi, worker và catch-up.
- Web không tự tính hạn; chỉ hiển thị `review_due_at` + `review_open` server trả.

## 5. Phase 1: phê duyệt có điều kiện [PO ✔]

**Điều kiện PO đặt:**
1. Không bật tự nghiệm thu cho `contract-v1`.
2. Chỉ bật cho mẫu mới sau khi luật sư xác nhận điều khoản.
3. Không giải ngân hoặc hành động tài chính dựa trên `AUTO_ACCEPTED` khi chưa có căn cứ hợp đồng và phê duyệt.
4. Giữ nguyên các giới hạn file và bảo mật đã chốt.
5. Không làm trước nội dung Phase 2, 5, 6.

**Cách bảo đảm [KT]:**
1. `templateCaps` chỉ có `contract-v1: false`; không có biến môi trường bật được.
2. Muốn bật thì phải sửa code, có review.
3. Phase 1 không thêm consumer nào; không chạm escrow.
4. Whitelist, 50 MB, 5 MB/4096 px, `.zip` bị chặn, moderation, ClamAV, log fail-closed giữ nguyên.
5. Phase 1 **không** có: worker tự nghiệm thu, vòng nhắc mới, binding/thông báo ở notification-service, `strike_reviews`, web, E2E, ADR-041, retention.

**Hệ quả cần biết:**
- Code `autoAcceptOverdue` có trong Phase 1, vì Terminate catch-up (D2b) dùng nó. Với `contract-v1` nó không bao giờ chạy.
- Phase 1 ghi sự kiện mới vào outbox, nên **không được deploy riêng** trước Phase 2 (nguyên tắc 30, F10).

**Phase 1 nghiệm thu: PO ✔ (09/11/2026).** Chốt thêm cùng ngày:
- **D24 [PO ✔]:** nhắc quá hạn nghiệm thu cho hợp đồng không điều khoản đúng **2 lần**, cả hai bên: lúc quá hạn (anchor `delivery:<id>`) và sau 7 ngày nếu vẫn chưa xử lý (anchor `delivery:<id>:7d`). Không nhắc thêm.
- **D16b [PO ✔]:** chỉ **moderator** đánh dấu false positive, **bắt buộc lý do** 1–500 ký tự, chỉ ghi thêm (`job.strike_reviews`), **hiệu lực ngay** (`CountStrikes` loại file đó), **không thông báo** người dùng.

## 6. Còn chờ PO

| # | Vấn đề | Chặn |
|---|---|---|
| D7 | View `admin_read` cho deliveries: **theo đề xuất, chưa tạo** (ghi ở ADR-041; PO đổi được) | — |
| D17 | ADR-011 nhắc `job_milestone` không có trong code: **theo đề xuất, không sửa ADR-011**, ghi chú trong ADR-041 (PO đổi được) | — |
| D21 | Legal hold khi tranh chấp (đề xuất `job.retention_holds`) [LS]. PO để sau (10/11/2026); tới lúc đó production từ chối `RETENTION_DRY_RUN=false` | Bật purge thật ở production |

**Cần luật sư:**
- Điều khoản tự nghiệm thu cho mẫu mới (O2, X1)
- Cách đếm "N ngày" (D23)
- Câu chữ sau nghiệm thu về quyền ("nghiệm thu **và thanh toán**", `contract-v1.txt:45,48`; D8)
- Câu D20
- Thời hạn giữ khi tranh chấp (D21)
