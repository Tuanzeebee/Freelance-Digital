# 05 — Đặc tả API

> Cập nhật vòng 4 (09/11/2026): D25–D28, D2c [PO ✔]; Phase 1 phê duyệt có điều kiện, tự nghiệm thu vẫn khoá với `contract-v1`. Nhãn: **[PO ✔]** · **[KT]** · **[LS]** · **[MỞ]** (như `08`). **Chưa triển khai.**
> Mọi route qua api-gateway. Gateway **không đổi**: đã chuyển `/contracts/*` tới job-service và yêu cầu token (`services/api-gateway/internal/proxy/proxy.go:176-179`).
> Response theo chuẩn `{success, data, error, meta}` (`JS/internal/handler/response.go`).
> `:seq` là số nguyên 1–5; `:id`, `:fid`, `:did` là UUID. Sai thì 404.

## 1. Endpoint [KT]

| # | Method + path | Rate limit | Ai | Thành công |
|---|---|---|---|---|
| A1 | `POST /contracts/:id/milestones/:seq/files` | `upload` 20/phút | Freelancer | 201 `{attachment, upload_url, expires_at}` |
| A2 | `POST /contracts/:id/milestones/:seq/files/:fid/complete` | `upload` | Freelancer | 200 `Attachment` |
| A3 | `DELETE /contracts/:id/milestones/:seq/files/:fid` | `write` 30/phút | Freelancer | 200 `{}` |
| A4 | `GET /contracts/:id/milestones/:seq/files/:fid/content[?reason_code=…&reason_text=…]` | `read` 120/phút + semaphore `downloads` | Hai bên, moderator | 200 bytes |
| A5 | `POST /contracts/:id/milestones/:seq/deliveries` | `write` | Freelancer | 201 `ContractView` |
| A6 | `POST /contracts/:id/deliveries/:did/accept` | `write` | Client | 200 `ContractView` |
| A7 | `POST /contracts/:id/deliveries/:did/request-revision` | `write` | Client | 200 `ContractView` |
| — | `POST /contracts/:id/terminate` (đã có) | `write` | Hai bên | 200 `ContractView`; thêm catch-up (D2b) và 409 `CONTRACT_COMPLETED` (D2c) |
| — | `GET /contracts/:id` (đã có) | `read` | Hai bên, moderator | 200 `ContractView` thêm `deliveries` |
| P2 | `POST /moderation/jobs/attachments/:aid/false-positive` {`reason`} | `write` | Moderator (không phải người upload) | 201; 400 lý do; 404; 409 `INVALID_STATE` (không phải `infected`), `STRIKE_ALREADY_REVIEWED` (D16, D16b [PO ✔]). Dưới `/moderation/jobs/*` để gateway không phải đổi |
| P4 | `POST /contracts/:id/progress` (đã có) | `write` | Freelancer | Thêm `links` (O6) |
| P6 | `POST /moderation/contracts/:id/retention-hold` | `write` | Moderator | 201 (D21 [MỞ]) |

## 2. Request / response

### A1: khai báo file
```json
{ "filename": "ui-v2.pdf", "size": 2203001, "sha256": "<64 hex>" }
```
- `purpose` do server đặt (`delivery`).
- Đuôi chấp nhận: **`.pdf .png .jpg .jpeg .webp .docx`**. **`.zip` bị từ chối** (D22 [PO ✔]): 400 `fields.filename = "zip files are not accepted in a delivery; send a link instead"`. Chặn ở usecase, **không** đổi `go-filescan` (O5).
- Size ≤ `ATTACH_MAX_BYTES` (50 MB). Ảnh còn bị giới hạn 5 MB / 4096 px ở bước kiểm duyệt (D26 [PO ✔]; web báo trước khi upload).
- Storage key `contracts/<cid>/<seq>/<aid>`.

### A2: hoàn tất
Không có body. Hành vi giống `Complete` hiện có:
- File đã xong thì gọi lại vẫn trả kết quả cũ.
- Sai size/hash, chưa tải lên, quá 24 giờ → 400 `VALIDATION_ERROR` (`ErrUploadMismatch`, `handler.go:219-220`).
- Máy quét không sẵn sàng → 503 `SCAN_UNAVAILABLE`.
- Bị từ chối → 200, `scan_status: "rejected"`, `reject_reason` (`type_mismatch`, `macro`, `active_content`, `infected`, `heuristic`, `size`, `inappropriate`…).
- Ảnh sạch → 200, `moderation: "pending"`. Nộp được khi thành `approved` (D4).

### A4: tải file
- Moderator **bắt buộc** `reason_code` ∈ `dispute_review | abuse_report | legal_request | other`. Khi `other` thì `reason_text` 1–200 ký tự (D6b [PO ✔]). Thiếu → 400 `fields.reason_code` / `fields.reason_text`.
- Client và freelancer không gửi lý do; nếu gửi thì server bỏ qua.
- Ghi `access_log` **trước** khi trả bytes (fail-closed) cho mọi người tải không phải người upload. Bản ghi gồm moderator/người tải (`account_id`), file (`attachment_id`), `job_id`, thời gian, `action='download_delivery'`, lý do. Delivery ID suy ra từ file qua `attachments.delivery_id`, bất biến sau khi gắn (D27 [PO ✔]).
- Sau purge → **410 `FILE_EXPIRED`** (D13 [PO ✔]).

### A5: nộp bàn giao
```json
{
  "note": "Đã sửa màu brand và thêm màn đăng nhập",
  "links": ["https://github.com/acme/app/commit/3f9a…"],
  "file_ids": ["<uuid>", "<uuid>"]
}
```

| Trường | Luật |
|---|---|
| `note` | 1–2000 ký tự sau trim, không ký tự điều khiển hay Cf |
| `links` | 0–5; ≤ 500 ký tự; `https`; có host; không userinfo; **không fetch** (D19) |
| `file_ids` | 0–10; mỗi file `clean`, ảnh phải `moderation = approved` (D4), `purpose = delivery`, cùng hợp đồng + milestone, do chính người gọi tải, chưa gắn, chưa xoá |
| Chung | ≥ 1 file hoặc ≥ 1 link; version mới ≤ `max_revisions + 1` (D12) |

Lỗi file trả 400 `fields.file_ids` với `details.files[]` = `{id, problem}`, trong đó `problem` ∈ `scanning`, `moderation_pending`, `rejected`, `not_yours`, `wrong_milestone`, `already_attached`.

### A6: nghiệm thu
Không có body. Không hoàn tác.

### A7: yêu cầu sửa
```json
{ "reason": "Màu nút chính chưa đúng brand guideline mục 2.1" }
```
`reason` 1–1000 ký tự.

**Hạn của A6/A7 (D1, X1 [PO ✔]):**
- Hợp đồng **có** điều khoản tự nghiệm thu: `now ≥ review_due_at` → 409 `REVIEW_WINDOW_CLOSED`.
- Hợp đồng **không** có điều khoản (mọi `contract-v1`): vẫn nhận sau hạn.

### Phần thêm vào `ContractView`
```json
"deliveries": {
  "auto_accept": false,
  "milestones": [{
    "seq": 1, "title": "Thiết kế UI", "state": "in_review",
    "revisions_used": 1, "max_revisions": 2,
    "review_due_at": "2026-11-23T17:00:00Z", "review_open": true, "review_overdue": false,
    "late": false, "contract_ended": false,
    "deliveries": [{
      "id": "…", "version": 2, "note": "…", "links": ["https://…"], "at": "…",
      "manifest_hash": "<64 hex>",
      "files": [{ "id": "…", "filename": "ui-v2.pdf", "size_bytes": 2203001, "mime_type": "application/pdf",
                  "scan_status": "clean", "moderation": null, "expired": false }],
      "review": null
    }]
  }],
  "pending_files": []
}
```
- `auto_accept` = `autoAcceptBasis` của hợp đồng (X1).
- `review_open`, `review_overdue` do **server** tính (D23). Web không tự tính hạn.
- `review`: `{decision: "accepted"|"revision_requested"|"auto_accepted", reason, at}`.
- `expired`: file đã purge (D13).
- `deliveries` có giá trị khi hợp đồng `signed`, `terminated` (đã từng ký) hoặc `completed`.
- `pending_files` chỉ trả cho freelancer.
- **Không bao giờ trả** `account_id`, IP, `content_hash` thô, `storage_key`.

## 3. Phân quyền

| Thao tác | Client | Freelancer | Moderator | Người ngoài |
|---|---|---|---|---|
| A1–A3, A5 | 403 | ✔ (`signed`, milestone OPEN/REVISION_REQUESTED) | 403 | 404 |
| A6, A7 | ✔ (`signed`, version mới nhất, IN_REVIEW, hạn theo §2) | 403 | 403 | 404 |
| A4 (file đã nộp) | ✔ kể cả sau Terminate (D5) | ✔ kể cả sau Terminate (D5) | ✔ + lý do (D6b) | 404 |
| A4 (file chờ nộp) | 404 | ✔ | 404 | 404 |
| `GET` | ✔ | ✔ (+ `pending_files`) | ✔ | 404 |

Quyền tải dựa trên vai trong hợp đồng (`contractRole`), **không** qua `readAccess` của job (D5).

## 4. Lỗi

| HTTP | Code | Khi |
|---|---|---|
| 400 | `VALIDATION_ERROR` + `details.fields` | Input sai; bytes không khớp khai báo; `.zip` (D22); thiếu lý do moderator (D6b); file không nộp được (`details.files`) |
| 403 | `FORBIDDEN` | Sai vai |
| 403 | `POSTING_BLOCKED` | Tài khoản bị khoá vì strike (`checkNotBlocked`) |
| 404 | `NOT_FOUND` | Không phải bên của hợp đồng; id sai; file brief qua route bàn giao hoặc ngược lại |
| 409 | `INVALID_STATE` | Sai trạng thái hợp đồng hoặc milestone; xoá file đã gắn |
| 409 | `REVISIONS_EXHAUSTED` (mới) | Hết lượt sửa |
| 409 | `ALREADY_REVIEWED` (mới) | Version đã có quyết định |
| 409 | `REVIEW_WINDOW_CLOSED` (mới, D1) | Hết hạn, chỉ hợp đồng có điều khoản |
| 409 | `CONTRACT_COMPLETED` (mới, D2c [PO ✔]) | Terminate mà catch-up làm hợp đồng hoàn tất; hoặc Terminate trên hợp đồng đã `completed` ([KT], hiện code trả `INVALID_STATE`) |
| 409 | `ATTACHMENT_LIMIT` | Đủ 10 file chờ nộp cho milestone |
| 410 | `FILE_EXPIRED` (mới, D13) | File đã purge |
| 429 | `RATE_LIMITED` | Vượt limiter |
| 503 | `SCAN_UNAVAILABLE` | ClamAV không sẵn sàng hoặc hết slot tải |

Sentinel mới (`JS/internal/usecase/errors.go`): `ErrRevisionsExhausted`, `ErrAlreadyReviewed`, `ErrReviewWindowClosed`, `ErrContractCompleted`, `ErrFileExpired`. Ánh xạ ở `JS/internal/handler/handler.go` cạnh `ErrBoardLocked`.

## 5. Sự kiện (outbox → `fdasmart.events`)

| Routing key | `schema_version` | Người nhận | Khoá thêm |
|---|---|---|---|
| `job.delivery_submitted` | **2** | client | `milestone_seq`, `delivery_version` |
| `job.delivery_revision_requested` | **2** | freelancer | `milestone_seq`, `delivery_version` |
| `job.delivery_accepted` | **2** | `auto:false` → freelancer; `auto:true` → **hai bên** (D3) | `milestone_seq`, `delivery_version`, `auto` |
| `job.contract_completed` | **2** | hai bên | — |
| `job.contract_reminder`, `reminder: "review_due_soon"` | 1 (D28 [PO ✔]) | client | `milestone_seq` |
| `job.contract_overdue`, `reminder: "review_overdue"` (X1-A) | 1 (D28 [PO ✔]) | hai bên | `milestone_seq`, `level` (D24 [PO ✔]) |

- Payload **không** có ghi chú, lý do, link hay tên file (nguyên tắc 29, 32).
- Chỉ job-service và notification-service dùng sự kiện `job.*`; notification-service không đọc `schema_version`, nên version 2 không làm vỡ consumer.
- [KT] `schemaVersionFor(key)` trả 2 cho **đúng** 4 key trên, 1 cho mọi key khác. Hằng `eventSchemaVersion` (`events.go:50`) giữ nguyên, vì `anchor.requested` (`chain_usecase.go:59`, blockchain-service đọc) cũng dùng nó.
- Số lần nộp đi bằng khoá **`delivery_version`**. `version` trong payload sự kiện hợp đồng đã là phiên bản hợp đồng (`contractEvent`; notification ghi `data.version`, `build.go:249`), nên không dùng lại.
- Bằng chứng tương thích (consumer, khoá lạ, routing key lạ, web): `08` §2.3.
- notification-service phải có binding và bản dựng thông báo **trước** khi job-service phát (F10).
- **Không** consumer nào của các sự kiện này được chuyển tiền (D8).

## 6. Header khi tải (A4)
Dùng lại `sendAttachment`: `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, `Content-Type` là MIME đã sniff.
