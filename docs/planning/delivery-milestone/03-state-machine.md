# 03 — State machine

> Cập nhật vòng 4 (09/11/2026): X1-A, D2b, D2c, D6b, D22–D28 [PO ✔]. Phase 1 đã được phê duyệt có điều kiện; tự nghiệm thu vẫn bị khoá với `contract-v1`. Nhãn như `08`: **[PO ✔]** đã xác nhận · **[KT]** đề xuất kỹ thuật · **[LS]** cần luật sư · **[MỞ]** chờ PO. **Chưa triển khai** gì.

## 0. Nguyên tắc thiết kế [KT]

1. **Trạng thái suy ra, không lưu.** Lần nộp và quyết định nằm trong bảng **chỉ ghi thêm**. Trạng thái milestone và version là hàm thuần (`milestoneStates`) của các dòng đó, giống cách `progressLevel` đang làm (`JS/internal/usecase/progress.go`).
2. **Chỉ một trạng thái được lưu:** `job.contracts.status` thêm `completed`, qua `setStatus` + `contract_status_log`.
3. **Mọi thao tác ghi** (của người dùng hay của worker) chạy trong `ContractUsecase.locked` (khoá job → contract), **đọc lại dưới khoá** rồi mới quyết.
4. **Lưới an toàn ở DB:**
   - `UNIQUE (contract_id, milestone_seq, version)`
   - `UNIQUE (delivery_id)` của quyết định
   - trigger giới hạn version (D12)
   - trigger khoá milestone sau khi ký (D10)
5. **Sự kiện chỉ phát khi dòng thật sự được chèn**, trong cùng transaction (outbox), nên không có sự kiện trùng.
6. **Thời gian:** `now` = `u.now()` (UTC) như code hiện có. Mọi so sánh với hạn đều làm **dưới khoá**.

Ký hiệu: trạng thái viết HOA trong tài liệu; giá trị DB/API viết thường.

## 1. Năng lực tự nghiệm thu theo mẫu hợp đồng (O2, D8, X1 [PO ✔]; cách làm [KT]; điều khoản [LS])

```
autoAcceptBasis(c) = templateCaps[c.Template].AutoAccept      // bảng hằng trong code
templateCaps = { "contract-v1": {AutoAccept: false} }            // v1 không có điều khoản (contract-v1.txt:34-36)
```

- Suy ra từ `contracts.template`, cột đã có và cố định từ lúc ký. Không thêm cột, không đổi văn bản hay hash.
- Ý nghĩa với bảng chuyển trạng thái:

| | Mẫu có căn cứ (`AutoAccept = true`) | Mẫu không có căn cứ (`contract-v1`) |
|---|---|---|
| Client hành động sau `review_due_at` | 409 `REVIEW_WINDOW_CLOSED` (D1 [PO ✔]) | **Vẫn cho phép** (X1-A [PO ✔]) |
| Worker khi quá hạn | Ghi `AUTO_ACCEPTED` | Không ghi gì; nhắc hai bên `review_overdue` (số lần: D24 [PO ✔]) |
| Terminate khi có lần nộp quá hạn | Catch-up: ghi `AUTO_ACCEPTED` trước (D2b [PO ✔]) | **Không** tạo `AUTO_ACCEPTED` (D2b [PO ✔]) |
| Nhãn UI khi quá hạn chưa ghi | "Đang chờ hệ thống tự nghiệm thu" | "Quá hạn nghiệm thu" |

> Cho tới khi có mẫu hợp đồng mới có điều khoản đã được luật sư duyệt, **không hợp đồng nào thực sự tự nghiệm thu**. Code tự nghiệm thu vẫn được viết và test với một mẫu giả lập trong test.

## 2. Progress Report (đã có, ADR-020)

Không có state machine: mỗi cập nhật là một sự kiện chỉ ghi thêm (`POSTED`).

| Điều kiện ghi | Lỗi |
|---|---|
| Người gọi là freelancer | 403 (client/moderator), 404 (người ngoài) |
| Hợp đồng `signed` | 409 `INVALID_STATE` (gồm `completed`, `terminated`) |
| Ghi chú 1–500 ký tự, ngày dự kiến trong 365 ngày | 400 |
| Phase 4 (O6): 0–3 link `https` | 400 `fields.links[i]` |

## 3. File chờ nộp

```
(khai báo .zip → 400 ngay, không tạo dòng; D22 [PO ✔])
DECLARED (scan pending) ──complete──▶ CLEAN ─┬─ (không phải ảnh) ──────────────────────────▶ SUBMITTABLE
        │                                    └─ (ảnh) MODERATION_PENDING ─safe─▶ SUBMITTABLE
        │                                                     ├─nsfw─▶ REJECTED (inappropriate, không strike)
        │                                                     └─error/timeout─▶ vẫn PENDING (sweep hỏi lại; KHÔNG tự duyệt, D4)
        ├─ sai MIME / malware ──▶ REJECTED (infected tính strike, D16)
        └─ không hoàn tất trong 24h ──▶ dọn (D13 [KT])
SUBMITTABLE ──nộp──▶ ATTACHED (delivery_id gán; không xoá, không đổi; DB chặn)
SUBMITTABLE ──freelancer xoá──▶ REMOVED (deleted_at)
SUBMITTABLE ──30 ngày kể từ upload thành công mà chưa nộp──▶ PURGED (D13 [PO ✔])
```

- Chỉ freelancer tải, xoá và nộp, khi milestone `OPEN`/`REVISION_REQUESTED` và hợp đồng `signed`.
- Đuôi bàn giao: `.pdf .png .jpg .jpeg .webp .docx` (D22). Ảnh > 5 MB hoặc > 4096 px → REJECTED `size` (giới hạn `go-imaging`, D26 [PO ✔]). Ảnh trong `.docx`/PDF không qua moderation (D25 [PO ✔], giới hạn được chấp nhận).
- Nộp kèm file không ở `SUBMITTABLE` → 400 `fields.file_ids`; chi tiết từng file nằm trong `details` (pending scan, moderation pending, rejected).
- **Khoá:** `ApplyModeration` khoá job → file (`attachment_usecase.go:394-395`). `Deliver` khoá job → contract → file. Cả hai lấy khoá job trước, nên chạy tuần tự, không deadlock.

## 4. Delivery Version (mỗi lần nộp = một dòng `job.deliveries`)

```
                 ┌── client Accept (now < due) ─────────────▶ ACCEPTED            (cuối)
IN_REVIEW ───────┼── client Request revision (now < due) ───▶ REVISION_REQUESTED  (cuối cho version)
                 ├── worker / Terminate catch-up (now ≥ due, có căn cứ) ─▶ AUTO_ACCEPTED (cuối)
                 └── hợp đồng terminated (chưa có quyết định) ─▶ CLOSED_UNREVIEWED (suy ra)
```

`due` = `review_due_at` = 00:00 giờ VN của ngày (ngày nộp theo giờ VN + `review_days` + 1), lưu UTC. Còn hạn ⇔ `now < due`; quá hạn ⇔ `now ≥ due`. Một hàm `reviewDueAt` dùng chung cho mọi nơi (D23 [PO ✔], định nghĩa đầy đủ ở `08` §4).

| Từ | Tới | Ai | Điều kiện (kiểm dưới khoá) | Ghi | Sự kiện (schema v2, D15) |
|---|---|---|---|---|---|
| — | IN_REVIEW | Freelancer | hợp đồng `signed`; milestone `OPEN`/`REVISION_REQUESTED`; `version ≤ max_revisions + 1` (D12); input hợp lệ; mọi file `SUBMITTABLE` | `deliveries`, gắn file | `job.delivery_submitted` → client |
| IN_REVIEW | ACCEPTED | Client | `signed`; version **mới nhất**; chưa có quyết định; `now < due` **hoặc** mẫu không có căn cứ (X1-A) | `delivery_reviews(accepted, client)` | `job.delivery_accepted{auto:false}` → freelancer |
| IN_REVIEW | REVISION_REQUESTED | Client | như trên + `revisions_used < max_revisions` + lý do 1–1000 | `delivery_reviews(revision_requested, reason)` | `job.delivery_revision_requested` → freelancer |
| IN_REVIEW | AUTO_ACCEPTED | Worker | `signed`; chưa có quyết định; `now ≥ due`; `autoAcceptBasis` | `delivery_reviews(auto_accepted, NULL)` `ON CONFLICT DO NOTHING` | `job.delivery_accepted{auto:true}` → **hai bên** (D3 [PO ✔]) |
| IN_REVIEW | AUTO_ACCEPTED | `Terminate` (catch-up) | như dòng trên (**chỉ khi `autoAcceptBasis`**), chạy **trước** khi đổi sang `terminated`, cùng transaction, cùng khoá (D2b [PO ✔]) | như trên | như trên |
| IN_REVIEW | CLOSED_UNREVIEWED | (suy ra) | `terminated`, version không có quyết định | không ghi | không |

Lỗi: 403 `FORBIDDEN` · 404 · 409 `INVALID_STATE` · 409 `REVISIONS_EXHAUSTED` · 409 `ALREADY_REVIEWED` · 409 `REVIEW_WINDOW_CLOSED` (D1).

## 5. Client Review

Mỗi version tối đa **một** quyết định (`UNIQUE delivery_id`). Không sửa, không xoá, không hoàn tác.

```
NONE ──▶ accepted | revision_requested | auto_accepted      (mọi nhánh là cuối)
```

`ACCEPTED` ≠ `AUTO_ACCEPTED` ở `decision`, `account_id` (NULL khi tự động), nhãn UI, cờ `auto` trong sự kiện và người nhận thông báo. Cả hai đều tính là "đã nghiệm thu" khi xét hoàn tất hợp đồng. **Cả hai đều không chuyển tiền và không chuyển quyền** (D8): theo `contract-v1.txt:45,48`, quyền chỉ chuyển khi "nghiệm thu **và thanh toán**".

## 6. Revision

Revision không có bảng riêng: một yêu cầu sửa là một quyết định `revision_requested`.

```
REQUESTED ──freelancer nộp version tiếp──▶ FULFILLED
REQUESTED ──hợp đồng terminated──▶ ABANDONED (suy ra)
```

- `revisions_used` = số quyết định `revision_requested` của milestone.
- Hết lượt (O4) → chỉ còn Accept hoặc Terminate; server trả 409 `REVISIONS_EXHAUSTED`.
- Version tối đa `max_revisions + 1` (D12 [PO ✔]): usecase chặn bằng state machine, DB chặn thêm bằng trigger [KT].

## 7. Milestone (suy ra)

```
OPEN ──nộp──▶ IN_REVIEW ──client accept (trước hạn)──▶ ACCEPTED
                 │      └──hết hạn (có căn cứ)──────────▶ AUTO_ACCEPTED
                 └─yêu cầu sửa─▶ REVISION_REQUESTED ──nộp lại──▶ IN_REVIEW
```

**Cờ hiển thị đi kèm** (không phải trạng thái lưu):
- `late` (D11 [PO ✔]): version đầu được nộp sau cuối ngày `due_date` giờ VN.
- `review_overdue`: IN_REVIEW, `now ≥ due`.
- `contract_ended`: hợp đồng `terminated`.

Khi hợp đồng `terminated`, UI hiển thị theo bảng sau:

| Trạng thái khi chấm dứt | UI hiển thị |
|---|---|
| ACCEPTED, AUTO_ACCEPTED | Giữ nguyên (O7) |
| IN_REVIEW | "Chấm dứt khi đang chờ nghiệm thu" |
| OPEN, REVISION_REQUESTED | "Chưa hoàn thành" |

- **Cấu trúc milestone** (số lượng, Single/Milestone) không đổi được sau khi ký: trigger DB (D10 [PO ✔], cách làm [KT]).
- Không có dependency (D9 [PO ✔]).

## 8. Contract

```
signed ──quyết định cuối làm mọi milestone ACCEPTED|AUTO_ACCEPTED──▶ completed   (mới)
signed ──Terminate──────────────────────────────────────────────▶ terminated  (đã có)
```

- `completed` chỉ được đặt trong `completeIfDone`, trong cùng transaction với quyết định cuối. Actor là `client`, `system` (worker) hoặc bên đang terminate (catch-up, xem dưới). Lý do `all_milestones_accepted`. `setStatus` chỉ chạy khi `status = signed`.
- Từ `completed`: Terminate, nộp, nghiệm thu, tiến độ, ghi bảng task đều trả 409. `Terminate` hiện trả `ErrInvalidState` khi khác `signed` (`termination.go`).
- **Catch-up trong Terminate (D2b, D2c [PO ✔], chỉ hợp đồng có căn cứ):** nếu catch-up làm mọi milestone accepted thì commit, hợp đồng `completed`, **không** chấm dứt, không ghi văn bản chấm dứt, không rút proposal; trả 409 `CONTRACT_COMPLETED`. Sentinel trả **sau** khi commit, để catch-up không bị rollback. Luồng đầy đủ ở §11.
- Terminate trên hợp đồng **đã** `completed` (không qua catch-up) cũng trả 409 `CONTRACT_COMPLETED` [KT], thống nhất với D2c.

## 9. Contract Termination (đã có) và tương tác

| Thứ tự | Kết quả |
|---|---|
| Accept → Terminate | Milestone giữ ACCEPTED; hợp đồng `terminated` |
| Terminate → Accept / Revision / Deliver | 409 `INVALID_STATE` |
| Terminate → worker | **No-op** (D2 [PO ✔]): worker đọc lại trạng thái dưới khoá, thấy khác `signed` thì bỏ qua |
| Quá hạn → Terminate (worker chưa chạy), hợp đồng **có** căn cứ | D2b: catch-up ghi AUTO_ACCEPTED trước. Nếu mọi milestone accepted → `completed` + 409 `CONTRACT_COMPLETED` (D2c); ngược lại → `terminated` |
| Quá hạn → Terminate, hợp đồng **không** có căn cứ | `terminated` ngay; **không** tạo AUTO_ACCEPTED (D2b); version thành CLOSED_UNREVIEWED |
| `completed` → Terminate | 409 `CONTRACT_COMPLETED` |
| Sau Terminate: tải file bằng chứng | Hai bên + moderator, tới khi purge (D5 [PO ✔]); quyền theo `contractRole`, không theo `readAccess` |

## 10. Concurrency và idempotency

| # | Tình huống | Cơ chế | Bảo đảm | Test |
|---|---|---|---|---|
| C1 | Client Accept đúng lúc worker chạy | Cả hai trong `locked`; bên sau đọc lại thấy đã có quyết định. Worker `ON CONFLICT DO NOTHING` và chỉ phát sự kiện khi đã chèn; client nhận 23505 → `ALREADY_REVIEWED` | 1 quyết định, 1 sự kiện, ≤ 1 lần `completed` | `TestAutoAccept_ConcurrentWithAccept_OneReviewOneEvent` |
| C2 | Client Request revision sát hạn | Dưới khoá: `now < due` → chèn; `now ≥ due` → 409 `REVIEW_WINDOW_CLOSED` (mẫu có căn cứ, D1) | Không có hai quyết định; không quyết định nào sau hạn | `TestRequestRevision_AtDue_ReviewWindowClosed`, `TestRequestRevision_JustBeforeDue_Recorded` |
| C3 | Freelancer nộp hai lần (hai tab) | `locked`; lần hai thấy IN_REVIEW → 409; thêm UNIQUE version | 1 version | `TestDeliver_Twice_SecondInvalidState` |
| C4 | Hai lần nộp gắn chung một file | Khoá file `FOR UPDATE`, kiểm `delivery_id IS NULL`; trigger cấm đổi `delivery_id` | File thuộc đúng 1 version | `TestDeliver_FileAlreadyAttached_Validation` |
| C5 | **Terminate song song với worker** | Cùng khoá contract. Worker thắng → AUTO_ACCEPTED rồi Terminate. Terminate thắng → worker đọc lại thấy `terminated` → no-op | Không có quyết định nào sau `terminated` | `TestAutoAccept_AfterTerminate_NoOp`, `TestTerminate_ConcurrentWithAutoAccept_Consistent` |
| C6 | Quá hạn rồi Terminate trước khi worker chạy | Catch-up trong `Terminate`, chỉ khi `autoAcceptBasis` (D2b [PO ✔]); `ON CONFLICT DO NOTHING`; gọi lại Terminate thì không có gì mới để chèn | Kết quả không phụ thuộc lịch worker; idempotent | `TestTerminate_PastDueInReview_AutoAcceptedFirst`, `TestTerminate_PastDueNoBasis_NoAutoAccepted`, `TestTerminate_CatchUpCompletesAll_ContractCompleted409` |
| C7 | Hai milestone cuối được accept cùng lúc | Cùng khoá contract → tuần tự; `setStatus` chỉ khi `signed` | 1 dòng `signed→completed`, 1 `job.contract_completed` | `TestAccept_LastTwoConcurrent_CompletedOnce` |
| C8 | Nhiều pod chạy worker | Đọc không khoá → khoá từng hợp đồng → đọc lại (mẫu `ReminderUsecase.Run`; `AutoCompleteDue` escrow `settle_usecase.go:225`) | Idempotent | `TestAutoAccept_RunTwice_OneReviewOneEvent` |
| C9 | Nhắc 24 giờ gửi sau khi client đã quyết | Đọc lại dưới khoá; UNIQUE `contract_reminders(…, anchor='delivery:<id>')` | Không nhắc thừa, không nhắc trùng | `TestReviewReminder_AfterDecision_NotSent` |
| C10 | Ảnh nhận verdict moderation đúng lúc nộp | Cùng khoá job trước. Nộp thấy `pending` → 400; verdict tới sau thì lần nộp kế tiếp mới dùng được | Không nộp ảnh chưa duyệt (D4) | `TestDeliver_ImageModerationPending_Validation` |
| C11 | Verdict `error` hoặc ai-service chết | Ảnh ở `pending`; sweep hỏi lại; **không** có nhánh tự duyệt | Không tự cho qua (D4) | `TestDeliver_ModerationError_StaysBlocked` |
| C12 | Sự kiện trùng ở RabbitMQ | Outbox cùng transaction; notification `UNIQUE(source_event_id, recipient_id)` | Không trùng thông báo | đã có (E2E 18j) |
| C13 | Purge chạy đúng lúc đang tải | Purge đặt `object_purged_at` dưới khoá file rồi mới xoá object; download đọc dòng trước, nếu object mất thì trả 410 | Không trả bytes dở dang; trả 410 nhất quán | `TestDeliveryFileContent_PurgedDuringDownload_410` |
| C14 | Purge gặp hợp đồng có hold (D21) | Worker kiểm hold dưới khoá contract | Không xoá bằng chứng khi đang giữ | P6 |
| C15 | Client sửa milestone sau khi ký (lỗi code hoặc SQL tay) | Trigger D10 | DB từ chối (`55000`) | `TestMilestones_AfterSigned_TriggerRejects` |
| C16 | Đồng hồ lệch giữa các pod | Hạn tính từ `deliveries.at` lưu DB; so sánh dưới khoá | Lệch vài giây, không gây trùng (nhờ unique) | — |
| C17 | Request tới đúng biên `due` (D23) | `now < due` còn hạn, `now ≥ due` quá hạn; cùng một hàm `reviewDueAt` cho client-path, worker và catch-up | Không có khoảng mà cả client lẫn worker cùng hợp lệ | `TestReviewDueAt_VNMidnightBoundary`, `TestAccept_ExactlyAtDue_ReviewWindowClosed` |
| C18 | Hợp đồng không có căn cứ, quá hạn: client Accept đúng lúc vòng nhắc `review_overdue` chạy | Cùng khoá; vòng nhắc đọc lại, thấy đã có quyết định thì không nhắc | Không nhắc sau quyết định | `TestReviewOverdueReminder_AfterAccept_NotSent` |

## 11. Luồng transaction [KT]

Ba đường ghi quyết định dùng **chung** khoá, chung `reviewDueAt`, chung `autoAcceptOverdue`, chung `completeIfDone`, nên luôn cho cùng một kết quả.

```
autoAcceptOverdue(tx, j, c, now) → (inserted int)        // gọi khi đang giữ khoá job → contract
  if !autoAcceptBasis(c) || c.Status != signed: return 0  // contract-v1: luôn 0 (O2, X1)
  for mỗi milestone có version mới nhất chưa có quyết định và now ≥ reviewDueAt(version.at, m.review_days):
      ok := InsertAutoReview(... ON CONFLICT (delivery_id) DO NOTHING)
      if ok: enqueue job.delivery_accepted{auto:true, schema_version:2} → client + freelancer
  completeIfDone(tx, j, c, now, actor=system)            // mọi milestone accepted → setStatus(completed) + job.contract_completed

AcceptDelivery / RequestRevision(v, id, did)           // client
  locked(job → contract):
    vai, trạng thái signed, did là version mới nhất, chưa có quyết định
    if autoAcceptBasis(c) && now ≥ reviewDueAt: return ErrReviewWindowClosed   // D1; contract-v1 bỏ qua (X1)
    (revision) revisions_used < max_revisions, lý do hợp lệ
    InsertDeliveryReview (23505 → ErrAlreadyReviewed)
    enqueue sự kiện (schema 2); (accept) completeIfDone(actor=client)

Worker (Phase 2, chưa làm)
  đọc không khoá danh sách ứng viên → với mỗi hợp đồng: locked(job → contract): autoAcceptOverdue(...)
  (đọc lại dưới khoá; hợp đồng không còn signed → 0, D2 no-op)

Terminate(v, id, code, text)                           // D2, D2b, D2c
  locked(job → contract):
    vai; status terminated → nil (như hiện nay); status completed → ErrContractCompleted
    status ≠ signed → ErrInvalidState; validate lý do
    autoAcceptOverdue(tx, j, c, now)                   // contract-v1: không làm gì
    if c.Status == completed: completedByCatchUp = true; return nil     // commit catch-up, KHÔNG terminate
    terminate như code hiện có (status log, note, rút proposal, sự kiện)
  if completedByCatchUp: return view, ErrContractCompleted              // 409 sau khi commit
```

**Idempotency:**
- Gọi lại Terminate sau D2c → hợp đồng đã `completed` → 409 `CONTRACT_COMPLETED`, không ghi gì thêm.
- Gọi lại sau khi đã `terminated` → trả view (hành vi hiện có).
- `autoAcceptOverdue` chạy lặp không chèn thêm nhờ `ON CONFLICT`, và chỉ phát sự kiện cho dòng thật sự được chèn.

**Audit file ↔ lần nộp (D27 [PO ✔]):** `access_log.attachment_id → attachments.delivery_id → deliveries`. Trigger `attachments_delivery_frozen` làm cho đường truy ngược này không đổi được sau khi gắn.

**Payload sự kiện:**
- `version` vẫn là phiên bản **hợp đồng** (như mọi sự kiện hợp đồng hiện nay).
- Số lần nộp đi bằng khoá mới `delivery_version`.
- Bốn key mới mang `schema_version = 2` (D28).
