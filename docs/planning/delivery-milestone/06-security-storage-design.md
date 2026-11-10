# 06 — Bảo mật và lưu trữ

> Cập nhật vòng 4 (09/11/2026): D25–D28, D2c [PO ✔]; Phase 1 phê duyệt có điều kiện, tự nghiệm thu vẫn khoá với `contract-v1`. Nhãn: **[PO ✔]** · **[KT]** · **[LS]** · **[MỞ]** (như `08`). **Chưa triển khai.**

## 1. Nguyên tắc

- **Dùng lại hạ tầng file của job-service** (`JS/internal/usecase/attachment_usecase.go`, `packages/go-filescan`, bucket `job-staging`/`job-attachments` ở `docker-compose.yml:391-415`). Không thêm bucket, service, dependency, và không mở whitelist (O5 [PO ✔]).
- **Không file nào được phục vụ khi chưa quét**, và ảnh không được phục vụ khi chưa approved.
- **Không đưa file lên blockchain**, chỉ đưa hash.
- **Không sửa** ADR-011, ADR-035, ADR-036, ADR-038; **không đổi** `contract-v1.txt`. Thiết kế này chỉ dùng lại hành vi các ADR đó đã quy định.

## 2. Upload

```
Trình duyệt: SHA-256 → A1 khai báo {filename, size, sha256}
server: CleanFilename, AllowedExt, đuôi bàn giao ∈ {pdf,png,jpg,jpeg,webp,docx} (chặn .zip, D22),
        size ≤ ATTACH_MAX_BYTES (50MB), checkNotBlocked, quyền + trạng thái milestone,
        ≤ 10 file chờ nộp / milestone → attachments(purpose='delivery', pending) → presigned PUT (job-staging, 15 phút)
Trình duyệt: PUT
A2 complete: đọc lại, so size + SHA-256 → filescan.Inspect (MIME thật) → ClamAV → AES-GCM → job-attachments
        ảnh (MIME sniff png/jpeg/webp) → moderation=pending + gửi image.moderate (ADR-035, code có sẵn)
```

- **[KT]** Tách `finish` (từ `Complete`) và `openClean` (từ `Content`) để dùng chung. Test hiện có giữ xanh.
- **Moderation (D4 [PO ✔]):**
  - Ảnh chỉ nộp được khi `moderation = approved`.
  - `nsfw` → `rejected`, lý do `inappropriate`, **không** tính strike (HANDOVER nguyên tắc 68).
  - `error` hoặc ai-service không trả lời → giữ `pending`, sweep hỏi lại sau `MODERATION_RETRY_AFTER` (5 phút). **Không có đường tự cho qua** (`attachment_usecase.go:381-388`).
  - UI hiện "Đang kiểm duyệt ảnh"; freelancer có thể xoá ảnh đó hoặc chờ.
  - **Hệ quả vận hành:** ai-service chết thì mọi lần nộp có ảnh bị chặn. Cần cảnh báo Prometheus trên số ảnh `pending` quá 30 phút (`/metrics` của job-service hiện là stub, HANDOVER mục 8).
  - **Khả năng thực tế của code:** ảnh (MIME sniff png/jpeg/webp) tự vào moderation bất kể `purpose` (`attachment_usecase.go:296`), nên file bàn giao dùng được luôn, không sửa ADR-035. Kết quả moderation gắn theo `(job_id, attachment_id)`; file bàn giao có `job_id` = job của hợp đồng nên `ApplyModeration` chạy như cũ.
  - **Giới hạn kích thước ảnh:** bản kiểm duyệt dựng bằng `go-imaging` (`MaxBytes` 5 MB, `MaxEdge` 4096 px, `imaging.go:29-31`). Ảnh vượt mức bị từ chối `size` (`attachment_usecase.go:335-336`), không tính strike → D26 [PO ✔].
- **Chặn `.zip` (D22 [PO ✔]):**
  - Chặn ở usecase `SubmitDeliveryFile`; **không** đổi whitelist `go-filescan` (O5). UI ghi: "Không nhận file .zip; hãy gửi từng file hoặc dùng link".
  - Đổi đuôi không lọt: zip đổi thành `.pdf`/ảnh bị `Inspect` từ chối vì MIME không khớp; zip đổi thành `.docx` mà thiếu khung OOXML bị `checkDocx` từ chối (`inspect.go:268-287`).
  - Chỉ xem xét lại khi có giải nén an toàn, giới hạn tài nguyên và kiểm duyệt từng file bên trong.
- **Giới hạn được chấp nhận (D25 [PO ✔]):** `.docx` cũng là container zip. Ảnh trong `word/media/` và ảnh nhúng trong PDF **không** qua NSFW (chỉ ClamAV + kiểm cấu trúc), nên chặn `.zip` chưa đóng hết đường né D4. Đóng hẳn cần tách ảnh khỏi docx/pdf, tức sửa hành vi ADR-035 (ADR mới).

## 3. Download và quyền

- **Không phát presigned GET cho người dùng.** Mọi lần tải đi qua job-service (A4): ghi `access_log` **trước** khi trả bytes (fail-closed), quét lại nếu file cũ, kiểm quyền mỗi request. `PresignGet` chỉ dùng nội bộ cho ai-service.
- **Quyền tải theo `contractRole`, không theo `readAccess` (D5 [PO ✔]):**

| Người | Hợp đồng `signed` | `completed` | `terminated` | Sau purge |
|---|---|---|---|---|
| Client | ✔ | ✔ | ✔ | 410 |
| Freelancer | ✔ | ✔ | ✔ (dù brief job đã bị khoá theo `TerminatedOn`) | 410 |
| Moderator | ✔ + log + **lý do bắt buộc** (D6b) | như trái | như trái | 410 |
| Người ngoài | 404 | 404 | 404 | 404 |

- File chờ nộp: chỉ freelancer tải được.
- Ảnh chưa approved: chỉ người upload (giống `Content`, `attachment_usecase.go:619-621`).
- **Audit moderator (D6 [PO ✔]):** mọi lượt tải của moderator ghi `download_delivery`.
- **Lý do bắt buộc (D6b [PO ✔]):**
  - Moderator chọn mã lý do: `dispute_review`, `abuse_report`, `legal_request`, `other`. Với `other` thì mô tả 1–200 ký tự là bắt buộc. Thiếu → 400, **không** trả bytes, không ghi log.
  - Audit (`access_log`, chỉ ghi thêm, vào hash chain):

| Trường PO yêu cầu | Cột |
|---|---|
| moderator ID | `account_id` |
| file ID | `attachment_id` |
| Job ID | `job_id` |
| Delivery ID | suy ra qua `attachments.delivery_id`, bất biến (D27 [PO ✔], không thêm cột) |
| thời gian | `at` |
| hành động | `action = 'download_delivery'` |
| lý do | `reason_code`, `reason_text` |

  - Lý do chọn bừa vẫn qua; giá trị của nó là răn đe và để lại căn cứ (NĐ 13/2023, nguyên tắc mục đích).
  - Ngoài phạm vi: moderator đọc `GET /contracts/:id` hiện không ghi log; đưa vào backlog privacy.
- **Route brief chặn file bàn giao:** `Content`/`Complete`/`Remove` của `/jobs/:id/attachments/...` trả 404 khi `purpose = 'delivery'`. Lý do: `LockAttachment`/`AttachmentByID` không lọc `purpose` (`attachments.go:51-54,78-79`) và client là `AccessOwner`.
- **Giới hạn:** semaphore `downloads` (`handler.go:50`); file đọc cả vào RAM ≤ 50 MB. Host 8 GB (ADR-030), nên không nâng giới hạn khi chưa chuyển sang stream.
- **Header:** `attachment`, `nosniff`, `private, no-store` (dùng lại `sendAttachment`).

## 4. SHA-256 và hash chain

| Lớp | | Nội dung |
|---|---|---|
| File | Đã có | `content_hash` SHA-256, kiểm lúc `complete` |
| Lần nộp | [KT] | `manifest_hash` = SHA-256 `canonicalText`: `contract:`, `milestone:`, `version:`, `note:`, `link:` theo thứ tự gửi, `file:<sha256> <size> <filename>` sắp theo sha256 rồi filename. Golden test |
| Quyết định | [KT] | `delivery_review` vào chain (gồm `auto_accepted`) |
| Neo | Đã có | chain → Merkle → blockchain-service → Fuji 43113 |
| Proof | Đã có | `GET /contracts/:id/proof`, `verify_contract_proof.py`, không đổi; chỉ hash, không chữ |

- Payload chain của dòng cũ **không bao giờ đổi**. Khoá mới (`links` của tiến độ, lý do của moderator) chỉ thêm khi có giá trị.
- **External link (D19 [PO ✔]):**
  - Không fetch (nguyên tắc 10).
  - Hash chỉ bao chuỗi URL.
  - UI gợi ý link commit SHA (`/commit/<sha>`, `/tree/<sha>`), Figma `?version-id=`, hoặc kèm file export.
  - Câu cảnh báo: "Nội dung tại link có thể thay đổi; chỉ file đính kèm được Prova lưu và băm".

## 5. Strike (D16 [PO ✔], cách làm [KT], chi tiết D16b [PO ✔])

| Yêu cầu | Hiện có | Bổ sung |
|---|---|---|
| Lịch sử chung theo tài khoản | `CountStrikes` theo `uploaded_by` (`store.go:197-207`) | Giữ nguyên |
| Phân loại nguồn | `attachments.purpose` + `reject_reason` (`infected`/`heuristic`); log `SECURITY:` có job + account | Hiện nguồn trong công cụ moderator (sau) |
| Không khoá vì một lần | Chỉ `infected` tính; verdict muộn khi quét lại không tính; `STRIKE_LIMIT` mặc định **2** / 720 giờ | Config từ chối `STRIKE_LIMIT < 2` |
| False positive | **Không có** | `job.strike_reviews` (chỉ ghi thêm) + endpoint moderator; `CountStrikes` loại file đã đánh dấu |

## 6. Retention (D13 [PO ✔]; D21 [MỞ] [LS]); Phase 6

| Đối tượng | Hạn | Mốc | Hành động |
|---|---|---|---|
| File chờ nộp đã sạch, chưa gắn | **30 ngày** | `scanned_at` (upload thành công) | Xoá object + `deleted_at` (soft delete, nguyên tắc 12) |
| Dòng `pending` chưa từng hoàn tất | 24 giờ [KT] | `created_at` (quá `completeWindow`) | `deleted_at` (staging tự hết hạn sau 1 ngày) |
| File bị từ chối | Bytes đã xoá lúc quét | — | Giữ dòng (bằng chứng strike) |
| File đã nộp | **12 tháng** | `contracts.closed_at` | Xoá object, đặt `object_purged_at`; **giữ** dòng, `content_hash`, metadata, `deliveries`, `delivery_reviews`, chain |
| Hợp đồng `signed` (chưa đóng) | Không purge | `closed_at` NULL | — |
| Hợp đồng có hold hiệu lực (D21) | Không purge tới khi gỡ hold | — | Worker bỏ qua |

- **Sau purge:** A4 trả **410 `FILE_EXPIRED`** (D13 [PO ✔]): "File đã hết hạn lưu trữ; hash vẫn còn để kiểm chứng". View vẫn hiện tên, size, hash. Manifest và proof vẫn kiểm được.
- **Worker:** vòng nền trong `main.go` cùng kiểu reminder round, an toàn khi nhiều pod chạy (khoá file `FOR UPDATE SKIP LOCKED`, đặt cột rồi mới xoá object).
- **Dry-run (D13 [PO ✔]):** cấu hình `RETENTION_DRY_RUN` (mặc định `true` [KT]) chỉ ghi log số file và dung lượng sẽ xoá, không xoá gì. PO bật chạy thật sau khi xem log.
- **Tranh chấp (D21):**
  - Hiện **không có** tranh chấp cho hợp đồng job (dispute-service chưa nối, `01` F5), nên không có tín hiệu tự động.
  - Đề xuất [KT]: `job.retention_holds`, moderator đặt/gỡ có lý do; worker kiểm hold dưới khoá contract.
  - Thời hạn giữ khi có tranh chấp hoặc yêu cầu cơ quan nhà nước: [LS].
- Thông báo cho người dùng về hạn lưu: gộp với câu D20.

## 7. Privacy và audit

- `note`, `reason`, tên file, link là chữ tự do, có thể chứa dữ liệu cá nhân. Chúng nằm trong bảng chỉ ghi thêm và payload chain (chain chỉ lưu hash). Cùng nhóm với `docs/backlog/2026-10-22-du-lieu-cham-dut-truy-cap-luu-tru.md`, **chưa có kết luận**; thiết kế này không tự chọn cơ chế xoá chữ. Retention 12 tháng (D13) chỉ áp cho **object file**, không áp cho chữ.
- Payload sự kiện không có chữ tự do (nguyên tắc 29, 32). Log không có nội dung, IP hay token.
- **Câu thông báo (D20 [PO ✔] [LS]):** hiện ở form nộp và hộp yêu cầu sửa, có ghi rõ **"Nội dung tạm thời, chờ rà soát pháp lý"**.
- **Audit trail:** `deliveries`, `delivery_reviews`, `contract_status_log`, `access_log`, `strike_reviews`, `retention_holds` đều chỉ ghi thêm. Bốn bảng đầu vào chain.

## 8. Thanh toán (D8 [PO ✔] [LS])

- Hợp đồng job **không có tiền** (ADR-017 D1). Thiết kế này **không** thêm consumer nào cho sự kiện delivery.
- **Bất biến:** `job.delivery_accepted` (kể cả `auto: true`) và `job.contract_completed` **không được** tự kích hoạt giải ngân. Muốn nối tiền phải có ADR mới, phê duyệt của người, và giải pháp theo NĐ 52/2024. Phù hợp ADR-011 D5, không sửa ADR-011 hay ADR-038.
- Xem trước có watermark (ADR-038 D11) chỉ cân nhắc khi có ADR nối tiền.

## 9. Giới hạn đã biết

| # | Giới hạn | Xử lý |
|---|---|---|
| L1 | Ảnh trong `.zip` né NSFW → đã chặn `.zip` (D22 [PO ✔]); ảnh trong `.docx`/PDF vẫn né được | D25 [PO ✔]: chấp nhận cho MVP, ghi ở UI + HANDOVER, không tuyên bố đã kiểm duyệt ảnh trong tài liệu; xử lý triệt để cần ADR mới |
| L1b | Ảnh > 5 MB hoặc > 4096 px bị từ chối | D26 [PO ✔]: giữ giới hạn, UI báo trước khi upload |
| L2 | Client tải bản đầy đủ trước khi nghiệm thu | Chưa có tiền; `max_revisions` chặn số lượt; watermark khi có ADR nối tiền |
| L3 | Nội dung link đổi được | §4 |
| L4 | 50 MB/file, whitelist cố định | O5; UI ghi rõ |
| L5 | Quét lại có thể đổi file **đã nộp** thành `rejected` | Lần nộp còn, file không tải được; UI "File bị gỡ sau khi quét lại" |
| L6 | Chưa xoay khoá `JOB_DATA_KEY` | HANDOVER mục 8 |
| L7 | ai-service chết thì nộp có ảnh bị chặn | Có chủ đích (D4); cần alert |
| L8 | Tự nghiệm thu không chạy với `contract-v1`; chỉ bật khi có mẫu có điều khoản đã được luật sư duyệt | X1-A, O2 [PO ✔] [LS] |
