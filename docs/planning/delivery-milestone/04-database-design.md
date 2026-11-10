# 04 — Thiết kế database (logical)

> Cập nhật vòng 4 (09/11/2026): D25–D28, D2c [PO ✔]; Phase 1 phê duyệt có điều kiện, tự nghiệm thu vẫn khoá với `contract-v1`. **Chỉ là thiết kế, chưa tạo migration.** Schema `job` của job-service.
> Nhãn: **[PO ✔]** · **[KT]** · **[LS]** · **[MỞ]** (như `08`).
> Số migration tiếp theo: `0018` (`0016` chưa từng có, golang-migrate chấp nhận chỗ trống).

## 1. Sơ đồ quan hệ

```
job.contracts 1──* job.contract_milestones (UNIQUE contract_id, seq) ◀─ trigger khoá sau khi ký (D10)
      │                     │ (contract_id, seq)
      │                     ▼
      ├──────────* job.deliveries ──1──0..1 job.delivery_reviews       ◀─ trigger version ≤ max_revisions+1 (D12)
      │                     │ 1
      │                     ▼ *
      ├──────────* job.attachments (purpose='delivery', contract_id, milestone_seq, delivery_id, object_purged_at)
      └──────────* job.retention_holds (P6, D21)
job.attachments 1──* job.strike_reviews (P2, D16)
job.chain_events ◀── kind mới: 'delivery', 'delivery_review'
job.contract_reminders ◀── kind mới: 'review_due_soon'
job.access_log ◀── 'download_delivery' (đã có) + reason_code/reason_text (D6b)
```

## 2. Bảng mới

### 2.1 `job.deliveries`: mỗi lần nộp một dòng, chỉ ghi thêm [KT]

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | UUID | PK |
| `contract_id` | UUID | NOT NULL; FK `(contract_id, milestone_seq)` → `contract_milestones(contract_id, seq)` |
| `milestone_seq` | INT | NOT NULL, CHECK 1–5 |
| `version` | INT | NOT NULL, CHECK ≥ 1 (số lần nộp; trong payload sự kiện gọi là `delivery_version` vì `version` đã là phiên bản hợp đồng, D28) |
| `note` | TEXT | NOT NULL, CHECK `char_length` 1–2000 |
| `links` | JSONB | NOT NULL DEFAULT `'[]'`, mảng, ≤ 5 phần tử |
| `manifest_hash` | BYTEA | NOT NULL, 32 byte |
| `account_id` | UUID | NOT NULL (freelancer) |
| `at` | TIMESTAMPTZ | NOT NULL |
| | | `UNIQUE (contract_id, milestone_seq, version)` |

- Index `(contract_id, at)`.
- Trigger chỉ ghi thêm (`job.forbid_mutation`, hàng + `TRUNCATE`).
- **Trigger `deliveries_version_cap` (D12 [PO ✔], cách làm [KT]):** `BEFORE INSERT`, từ chối khi `NEW.version > max_revisions + 1` của milestone tương ứng. Lớp phòng thủ thứ hai sau state machine. "Nháp" không tồn tại ở server và upload hỏng không tạo dòng ở đây, nên không cần loại trừ gì.

### 2.2 `job.delivery_reviews`: tối đa một quyết định mỗi version, chỉ ghi thêm [KT]

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | UUID | PK |
| `delivery_id` | UUID | NOT NULL **UNIQUE**, FK `deliveries` |
| `contract_id` | UUID | NOT NULL, FK `contracts` |
| `decision` | TEXT | CHECK IN (`accepted`, `revision_requested`, `auto_accepted`) |
| `reason` | TEXT | NOT NULL DEFAULT `''`; CHECK (`decision='revision_requested'`) = (`char_length(reason) BETWEEN 1 AND 1000`) |
| `account_id` | UUID | NULL; CHECK (`decision='auto_accepted'`) = (`account_id IS NULL`) |
| `at` | TIMESTAMPTZ | NOT NULL |

- Index `(contract_id, at)`.
- Trigger chỉ ghi thêm.
- `auto_accepted` tách hẳn với `accepted` ở cả `decision` lẫn `account_id` (O2, D3).

### 2.3 `job.strike_reviews`: đánh dấu false positive, chỉ ghi thêm (Phase 2, D16 [PO ✔], cách làm [KT], chi tiết D16b [PO ✔])

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | UUID | PK |
| `attachment_id` | UUID | NOT NULL UNIQUE, FK `attachments` |
| `decision` | TEXT | CHECK IN (`false_positive`) |
| `reason` | TEXT | NOT NULL, 1–500 |
| `reviewer_id` | UUID | NOT NULL |
| `at` | TIMESTAMPTZ | NOT NULL |

- `CountStrikes` (`store.go:197-207`) thêm `AND NOT EXISTS (SELECT 1 FROM job.strike_reviews r WHERE r.attachment_id = a.id)`.
- **Nguồn phát hiện** đã có sẵn ở `attachments.purpose` (`brief`/`nda`/`logo`/`delivery`) và `reject_reason` (`infected`/`heuristic`), không thêm cột.

### 2.4 `job.retention_holds`: giữ bằng chứng khi tranh chấp, chỉ ghi thêm (Phase 6, D21 [MỞ], [LS])

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | UUID | PK |
| `contract_id` | UUID | NOT NULL, FK `contracts` |
| `action` | TEXT | CHECK IN (`hold`, `release`) |
| `reason` | TEXT | NOT NULL, 1–500 |
| `actor_id` | UUID | NOT NULL |
| `at` | TIMESTAMPTZ | NOT NULL |

- Hold hiệu lực = dòng mới nhất của hợp đồng là `hold`.
- Index `(contract_id, at DESC)`.

## 3. Bảng sửa

### 3.1 `job.attachments` [KT]
- Thêm `contract_id UUID NULL` (FK), `milestone_seq INT NULL`, `delivery_id UUID NULL` (FK `deliveries`).
- CHECK `purpose` thành (`brief`, `nda`, `logo`, `delivery`). Hiện là 3 giá trị, `0014_job_logo.up.sql:3-4`.
- CHECK `(purpose='delivery') = (contract_id IS NOT NULL AND milestone_seq IS NOT NULL)`.
- CHECK `delivery_id IS NULL OR purpose='delivery'`.
- `job_id` vẫn NOT NULL = `contracts.job_id`. Nhờ đó strike, moderation (`image.moderated.job`, `ApplyModeration(jobID, id)`) và `access_log` chạy như cũ, không sửa ADR-035.
- Trigger `attachments_delivery_frozen`: khi `OLD.delivery_id IS NOT NULL`, từ chối đổi `delivery_id`, `contract_id`, `milestone_seq`, `content_hash`, `storage_key`, `filename` và từ chối đặt `deleted_at`. **Vẫn cho đổi** `scan_status`, `reject_reason`, `scanned_at`, `moderation*` (quét lại có thể phát hiện malware) và `object_purged_at` (retention).
- Phase 6 (D13): thêm `object_purged_at TIMESTAMPTZ NULL`. Đặt khi đã xoá object; dòng, hash và metadata giữ nguyên. Không dùng `deleted_at` vì cột đó nghĩa là "người dùng xoá".
- Index:
  - `(contract_id, milestone_seq) WHERE purpose='delivery' AND deleted_at IS NULL`
  - `(delivery_id) WHERE delivery_id IS NOT NULL`
  - `(contract_id)`
  - Phase 6: `(scanned_at) WHERE purpose='delivery' AND delivery_id IS NULL AND deleted_at IS NULL` cho việc dọn file sau 30 ngày.

### 3.2 `job.contracts`
- CHECK `status` thêm `completed` [KT].
- `uq_contracts_live_job` không đổi.
- **Không thêm cột chế độ Single/Milestone** (suy ra từ số milestone). **Không thêm cột auto-accept**: suy ra từ `template` (D8 [PO ✔], cách làm [KT]).

### 3.3 `job.contract_milestones`: invariant sau khi ký (D10 [PO ✔], cách làm [KT])
- Trigger `contract_milestones_locked_after_send`: `BEFORE INSERT OR UPDATE OR DELETE`, đọc `status` của hợp đồng cha; từ chối (`55000`) khi không ở `draft`/`sent`.
- **Tương thích:** `Create` chèn hợp đồng (`draft`) rồi mới chèn milestone; `Update` chỉ chạy khi `draft`/`sent` (`contract_usecase.go:294,327,341`).
- Không động tới dữ liệu đã ký và không đổi hash.
- Phần D (phụ lục) sau này phải dùng bảng riêng.

### 3.4 `job.chain_events`
CHECK `kind` thêm `delivery`, `delivery_review` [KT]. Danh sách hiện tại ở `0013_progress.up.sql:54-57`.

### 3.5 `job.contract_reminders`
- CHECK `kind` thêm `review_due_soon` và `review_overdue` [KT].
  - `review_due_soon`: `level=1`, gửi client một lần trước 24 giờ (D3 [PO ✔]).
  - `review_overdue`: chỉ cho hợp đồng **không** có căn cứ tự nghiệm thu, nhắc hai bên khi quá hạn (X1-A [PO ✔]). Cấp và số lần theo D24 [PO ✔] (đề xuất cấp 2 lúc quá hạn + cấp 3 sau 7 ngày, anchor `delivery:<id>`; CHECK `level` 1–3 đã đủ).
- `anchor='delivery:<id>'`, `milestone_seq` = milestone của lần nộp. UNIQUE `(contract_id, kind, milestone_seq, anchor)` có sẵn bảo đảm không nhắc trùng. Muốn hai lần cùng kind (D24) thì lần sau dùng anchor `delivery:<id>:7d`.

### 3.6 `job.access_log` (D6, D6b [PO ✔])
- Action `download_delivery` đã có (`0003`, `0005`), dùng cho mọi người tải không phải người upload, **gồm moderator**.
- Thêm `reason_code TEXT NULL` CHECK IN (`dispute_review`, `abuse_report`, `legal_request`, `other`) và `reason_text TEXT NOT NULL DEFAULT ''` [KT].
  - CHECK định dạng: `reason_code IS NOT NULL OR reason_text = ''` và `reason_code <> 'other' OR char_length(reason_text) BETWEEN 1 AND 200`.
  - DB không biết vai người tải, nên luật "moderator **bắt buộc** có lý do" nằm ở usecase.
  - Các trường audit PO yêu cầu: moderator ID = `account_id`; file ID = `attachment_id`; Job ID = `job_id`; thời gian = `at`; hành động = `action`; lý do = `reason_code`/`reason_text`. Delivery ID suy ra qua `attachments.delivery_id` (bất biến sau khi gắn, trigger §3.1). **Không** thêm cột Delivery ID (D27 [PO ✔]).
  - Thêm cột với default không xung đột trigger chỉ ghi thêm (đó là DDL).
  - Nhánh `access` của `unchainedSQL` chỉ thêm khoá lý do **khi có giá trị**, nên payload dòng cũ không đổi.

### 3.7 Phase 4: `job.contract_progress_updates` (O6 [PO ✔])
- `links JSONB NOT NULL DEFAULT '[]'`, ≤ 3 phần tử.
- Nhánh `progress_update` của `unchainedSQL` chỉ thêm khoá `links` khi mảng khác rỗng, để payload dòng cũ dựng lại ra đúng hash cũ.

### 3.8 Không đổi
- `contract-v1.txt`, `contract_versions`, `contract_signatures` và mọi hash đã ký.
- View `admin_read.*` (ADR-036, D7 [MỞ]). `admin_read.contracts` tự thấy `completed` vì đọc thẳng cột `status`.

## 4. Truy vấn chính

| Mục đích | Logic |
|---|---|
| View hợp đồng | `deliveries` + `delivery_reviews` + file `delivery` theo `contract_id` |
| Đến hạn tự nghiệm thu (worker, đọc không khoá) | Lần nộp chưa có review ⋈ hợp đồng `signed` **và mẫu có căn cứ** (lọc trong Go bằng `templateCaps`) ⋈ milestone; `review_due_at ≤ now`. Sau đó khoá job → contract và **đọc lại** từng dòng |
| Đến hạn nhắc 24 giờ | `review_due_at − 24h ≤ now`, chưa có reminder anchor `delivery:<id>`, chưa có review |
| Đến hạn nhắc quá hạn (X1-A) | Hợp đồng `signed` **không** có căn cứ; `review_due_at ≤ now`; chưa có review; chưa có `review_overdue` cùng anchor |
| Dọn file chờ nộp (P6) | `purpose='delivery' AND delivery_id IS NULL AND deleted_at IS NULL AND scan_status='clean' AND scanned_at < now − 30 ngày`; thêm dòng `pending` có `created_at < now − 24h` |
| Purge file đã nộp (P6) | Hợp đồng `closed_at < now − 12 tháng`, không có hold hiệu lực, file `object_purged_at IS NULL` |

`review_due_at` = 00:00 giờ VN của ngày (ngày nộp theo `Asia/Ho_Chi_Minh` + `review_days` + 1), lưu UTC (D23 [PO ✔], `08` §4). **Không lưu** thành cột: tính bằng một hàm Go thuần (`reviewDueAt`, dùng lại `vnToday` ở `board.go:148`), dùng chung cho worker, view, kiểm hạn khi client ghi và catch-up. Truy vấn SQL chỉ lọc thô (vd. `d.at <= now - (m.review_days * interval '1 day')`) để lấy ứng viên; quyết định cuối cùng làm trong Go dưới khoá.

## 5. Migration plan (chưa tạo file)

| File dự kiến | Phase | Nội dung | `down` |
|---|---|---|---|
| `0018_deliveries` | 1 | §2.1, §2.2, §3.1 (trừ `object_purged_at`), §3.2–§3.6 | Từ chối khi có dữ liệu mới (deliveries, reviews, file `delivery`, `completed`, reminder `review_due_soon`/`review_overdue`, `access_log.reason_code` khác NULL, chain kind mới); ngược lại DROP trigger, cột, bảng và khôi phục CHECK cũ |
| `0019_strike_reviews` | 2 | §2.3 | Từ chối khi có dòng |
| `0020_progress_links` | 4 | §3.7 | Từ chối khi có `links <> '[]'` |
| `0021_retention` | 6 | §2.4, `attachments.object_purged_at`, index dọn dẹp | Từ chối khi có hold hoặc object đã purge |

- **Thứ tự triển khai** (F10, nguyên tắc 30): notification-service (binding) → migration → job-service → web.
- Trigger D10 (`0018`) phải lên **cùng lúc hoặc trước** job-service mới. Code cũ không vi phạm nó.

## 6. Bảo toàn dữ liệu cũ

- Không UPDATE hay DELETE dòng nào hiện có. File cũ có ba cột mới NULL nên thoả CHECK.
- Hợp đồng `signed` cũ: milestone là OPEN, nộp được. Mẫu là `contract-v1` nên **không tự nghiệm thu** (X1-A [PO ✔]); quá hạn thì client vẫn thao tác được và hai bên được nhắc.
- `.zip` bị chặn ở tầng usecase cho file bàn giao (D22 [PO ✔]), không cần ràng buộc DB; file brief `.zip` cũ không bị ảnh hưởng.
- Hợp đồng đã `terminated`/`cancelled` trước `0018`: không có lần nộp, retention chỉ áp cho file `delivery` nên không bị ảnh hưởng.
