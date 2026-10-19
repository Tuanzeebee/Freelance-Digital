# Đợt 0: nền thông báo và vá xác thực WebSocket

- **Ngày:** 19/10/2026.
- **Nhánh:** `feature/notifications`. Nhánh tách từ `integration/stack-check`, là nhánh đang mở PR vào `develop`.
- **Nguồn yêu cầu:**
  - "Thứ tự đề xuất / Đợt 0" trong [backlog 19/10](../../backlog/2026-10-19-job-workflow-requests.md).
  - Câu trả lời của owner ngày 19/10:
    - Q6: làm Đợt 0 rồi mới tới Đợt 1.
    - Q7: chồng nhánh lên `develop` trước.
    - Phạm vi lần này: chỉ Đợt 0.
    - Dependency: đồng ý cả 3.
    - Xác thực WS: dùng token trong subprotocol.
    - Sự kiện: cả 4.
- **Kết quả:** ghi thành ADR-015 (Proposed) khi code xong.

## 1. Quyết định

| # | Quyết định | Ai chốt |
|---|---|---|
| D1 | job-service ghi sự kiện vào **outbox** (`job.outbox`, migration 0006) trong cùng transaction với thay đổi nghiệp vụ. Relay chạy ngay trong process job-service (không thêm worker) và publish lên exchange chung **`fdasmart.events`**, routing key `job.*`. Backlog ghi `job.events`, nhưng user-, escrow-, dispute- và blockchain-service đều dùng `fdasmart.events`, nên theo quy ước chung. | Ruling |
| D2 | Ba routing key: `job.proposal_submitted`, `job.proposal_withdrawn` và `job.closed` (có `closed_by` = `owner` hoặc `moderation`). **Client xoá một job đang `open` còn đề xuất** cũng phát `job.closed` (`closed_by=owner`), vì với freelancer, việc xoá chính là đóng job. | Owner (4 sự kiện) + ruling (xoá) |
| D3 | **Payload chỉ chứa id, tiêu đề job và lý do kiểm duyệt.** Tiêu đề vốn công khai, kể cả với job NDA (`summaryView` giữ title). Payload **không** có mô tả, bàn giao, thư ứng tuyển, giá hay số ngày. | Ruling |
| D4 | notification-service có Postgres: schema `notification`, migration 0001. Service được tách theo layer handler → usecase → repository → entity. Mỗi cặp (sự kiện, người nhận) là một dòng. `UNIQUE (source_event_id, recipient_id)` chống trùng khi RabbitMQ gửi lại. `source_event_id` là AMQP `MessageId`, tức id của dòng outbox; message nào thiếu `MessageId` thì dùng sha256(exchange \| routing key \| body). | Ruling |
| D5 | **Không lưu câu chữ thông báo.** Chỉ lưu `kind` và `data`; web dịch sang VI/EN (§4). Như vậy đổi câu chữ không cần migration, và thông báo theo đúng ngôn ngữ đang chọn. | Ruling |
| D6 | Bảng thông báo **chỉ cho đổi `read_at`, và chỉ một lần, từ NULL sang có giá trị**. Không được xoá hay TRUNCATE (trigger, giống job-service 0004). Đây là bằng chứng "đã báo lúc nào, đã đọc lúc nào" cho mục 4A ở Đợt 1. | Ruling |
| D7 | WebSocket chỉ đi qua gateway, ở `GET /api/v1/ws`. Trình duyệt gửi token trong subprotocol: `["prova.v1", "bearer.<access token>"]`. Gateway kiểm JWT bằng middleware sẵn có, rồi mở kết nối tới notification-service `GET /ws` chỉ với các header `X-User-*` đã ký HMAC. **Token không bao giờ đi tiếp** xuống service. notification-service kiểm bằng `goauth.InternalAuth`. **Route `/ws/:user_id` bị xoá.** | Owner |
| D8 | Gateway **đóng socket đúng lúc token hết hạn**, mã `4001` (`token_expired`). Web refresh token rồi nối lại. Gateway ping trình duyệt mỗi 30 giây. Trình duyệt không gửi gì lên; frame nào lớn hơn 512 byte thì đóng kết nối. | Ruling |
| D9 | **Fan-out khi có nhiều pod:** consumer bền (một hàng đợi chung) lưu thông báo. Sau đó nó publish `notification.created`. Mỗi pod có một hàng đợi riêng (exclusive, auto-delete) để đẩy cho các socket đang nối vào pod đó. Publish này hỏng thì chỉ mất lượt đẩy realtime; thông báo đã nằm trong DB, web vẫn thấy ở lần tải sau. Lý do: manifest `infrastructure/k8s/deployments/notification-service.yaml` để `replicas: 2`. | Ruling |
| D10 | Hai sự kiện asset sẵn có (`asset.events`: `detection.completed`, `registry.confirmed`) cũng được lưu thành thông báo. Trước giờ chúng chỉ được đẩy WS, mà chưa web nào nghe. | Ruling |
| D11 | Rate limit ở gateway tính theo tài khoản, dùng lại `aiLimit` sau khi tổng quát thành `perAccountLimit(n)`: REST thông báo 120 lần/phút, mở WS 10 lần/phút. Hub giới hạn **10 socket mỗi tài khoản**; socket thứ 11 bị đóng với mã `4008`. | Ruling |
| D12 | Dependency được duyệt; không có thư viện nào mới với monorepo: <ul><li>gateway thêm `github.com/gofiber/websocket/v2` v2.2.1 (kéo theo `fasthttp/websocket` để dial upstream);</li><li>notification-service thêm `github.com/jackc/pgx/v5` v5.9.2 và `packages/go-auth` (replace);</li><li>job-service thêm `github.com/rabbitmq/amqp091-go` v1.13.0.</li></ul>Web dùng `WebSocket` có sẵn của trình duyệt. | Owner |
| D13 | **Hạ tầng:**<ul><li>notification-service chuyển vào nhóm core của compose (bỏ `profiles`), vì `make up` phải có chuông.</li><li>Build context đổi thành thư mục gốc repo (do `replace` go-auth), sửa ở cả `docker-compose.yml` và `cd-staging.yml`.</li><li>job-service phụ thuộc rabbitmq.</li><li>Vẫn giữ cổng 8085 ra host như các service khác, vì mọi route giờ đều cần chữ ký HMAC.</li></ul> | Ruling |
| D14 | **Ngoài phạm vi:** <ul><li>app mobile (để lượt khác);</li><li>email;</li><li>xoá hoặc tự dọn thông báo cũ;</li><li>sự kiện của dispute/violation (ADR-006 vẫn hoãn);</li><li>các mock khác như `WalletNotificationCenter.tsx`.</li></ul> | Ruling |

## 2. Luồng

1. Usecase của job-service (`Submit`, `Withdraw`, `Close`, `Delete`) gọi `tx.Enqueue(...)` **trong cùng transaction**. Nếu transaction rollback thì không có sự kiện.
2. Relay đọc các dòng chưa publish theo thứ tự `seq`, dùng `FOR UPDATE SKIP LOCKED` nên nhiều pod chạy cùng lúc vẫn an toàn. Nó publish với `MessageId` = id của dòng, rồi đánh dấu đã publish. Khi RabbitMQ chết, API vẫn chạy bình thường: dòng nằm chờ, relay thử lại sau 5 giây.
3. notification-service consume hàng đợi bền `notification-service.events` (ack thủ công). Hàng đợi gắn với `fdasmart.events` ×3 key `job.*` và với `asset.events` ×2 key.
   - Usecase `Ingest` dựng danh sách thông báo (hàm thuần), rồi `INSERT … ON CONFLICT DO NOTHING RETURNING`.
   - Với từng dòng **mới chèn**, publish `notification.created`.
   - Lỗi payload thì ack và bỏ. Lỗi tạm thời thì requeue một lần; hỏng lần nữa thì đưa vào `notification-service.dlq`. Cách xử lý này giống hệt dispute-service (`Decide`).
4. Mỗi pod nhận `notification.created` từ hàng đợi riêng, gọi `hub.Broadcast(recipient, {"type":"notification","notification":{…}})`.
5. Web: khi nhận message thì invalidate query `['notifications']`, chuông tự tải lại. Khi socket đóng:
   - mã `4001`: gọi `refreshSession()` rồi nối lại; refresh thất bại thì dừng hẳn;
   - mã khác: nối lại với backoff 1 → 2 → 4 … tối đa 30 giây.

## 3. Dữ liệu

### job-service, migration `0006_outbox`

- Bảng `job.outbox`: `id UUID PK DEFAULT gen_random_uuid()`, `seq BIGSERIAL`, `exchange TEXT`, `routing_key TEXT`, `payload JSONB`, `attempts INT DEFAULT 0`, `created_at TIMESTAMPTZ DEFAULT now()`, `published_at TIMESTAMPTZ`.
- Index `(seq) WHERE published_at IS NULL`.
- Migration down từ chối chạy nếu còn dòng chưa publish.

### notification-service, migration `0001_notifications`

- Bảng `notification.notifications`:
  - `id UUID PK DEFAULT gen_random_uuid()`
  - `recipient_id UUID NOT NULL`
  - `kind TEXT NOT NULL CHECK (kind ~ '^[a-z_]+\.[a-z_]+$')`
  - `data JSONB NOT NULL DEFAULT '{}'`
  - `source_event_id TEXT NOT NULL`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
  - `read_at TIMESTAMPTZ`
  - `UNIQUE (source_event_id, recipient_id)`
- Index:
  - `(recipient_id, created_at DESC, id DESC)` để phân trang;
  - `(recipient_id) WHERE read_at IS NULL` để đếm chưa đọc.
- Trigger `BEFORE UPDATE OR DELETE` và `BEFORE TRUNCATE`: chỉ cho phép UPDATE mà mọi cột giữ nguyên, trừ `read_at` đi từ NULL sang có giá trị.
- Migration down từ chối chạy nếu bảng còn dòng.

### Payload `job.*` (schema_version 1)

```json
{ "event_id": "uuid", "schema_version": 1, "job_id": "uuid", "job_title": "…", "client_id": "uuid",
  "proposal_id": "uuid", "freelancer_id": "uuid",
  "closed_by": "owner|moderation", "reason": "…", "applicant_ids": ["uuid"],
  "occurred_at": "RFC3339" }
```

- Hai sự kiện đề xuất có `proposal_id` và `freelancer_id`.
- `job.closed` có `closed_by` và `applicant_ids`: những freelancer có đề xuất `submitted` lúc đóng, kể cả khi danh sách rỗng.
- `reason` chỉ có khi `closed_by=moderation`, và đã bỏ tiền tố `moderation: ` mà job-service ghi vào DB.

### Mapping sự kiện → thông báo

| Routing key | Người nhận | `kind` | `data` |
|---|---|---|---|
| `job.proposal_submitted` | `client_id` | `job.proposal_submitted` | `job_id`, `job_title`, `proposal_id` |
| `job.proposal_withdrawn` | `client_id` | `job.proposal_withdrawn` | `job_id`, `job_title`, `proposal_id` |
| `job.closed` | từng `applicant_ids` | `job.closed` | `job_id`, `job_title` |
| `job.closed` (`closed_by=moderation`) | thêm `client_id` | `job.removed_by_moderation` | `job_id`, `job_title`, `reason` |
| `detection.completed` | `owner_id` | `asset.detection_completed` | `asset_id`, `verdict`, `level` |
| `registry.confirmed` | `owner_id` | `asset.registry_confirmed` | `asset_id`, `tx_hash`, `error` |

`data` chỉ chứa đúng các khoá ở bảng này. Routing key lạ hoặc payload hỏng đều bị coi là lỗi vĩnh viễn: ack và ghi log.

## 4. API và giao thức WS

### REST

Đi qua gateway, cần token. notification-service kiểm `InternalAuth`. Response theo envelope chuẩn.

| Route | Trả về |
|---|---|
| `GET /api/v1/me/notifications?limit=20&cursor=…` | `{items:[{id,kind,data,created_at,read_at}], next_cursor, unread_count}`. `limit` từ 1 tới 50, mặc định 20; ngoài khoảng đó trả 400 `VALIDATION_ERROR`. Cursor là keyset `(created_at, id)`, base64. |
| `POST /api/v1/me/notifications/:id/read` | 200 kèm thông báo. Gọi lần hai thì giữ nguyên `read_at` đầu tiên. Thông báo của người khác hoặc không tồn tại: 404 `NOT_FOUND`. Id sai định dạng: 400. |
| `POST /api/v1/me/notifications/read-all` | 200 kèm `{updated: n}`. Route này đăng ký **trước** `:id`. |

### WS

- **Trình duyệt:** `new WebSocket(WS_URL, ["prova.v1", "bearer." + accessToken])`.
  - `WS_URL` lấy từ `NEXT_PUBLIC_WS_URL`. Nếu không đặt thì dùng `ws(s)://<host hiện tại>/api/v1/ws`.
  - JWT chỉ gồm ký tự base64url và dấu `.`, nên hợp lệ làm giá trị subprotocol.
- **Gateway `GET /api/v1/ws`:**
  - Request không phải upgrade: 426.
  - Thiếu subprotocol `bearer.` hoặc token sai: 401, trả trước khi upgrade.
  - Mở WS quá 10 lần/phút: 429.
  - Hợp lệ: chọn subprotocol `prova.v1` rồi nối tới upstream `ws://notification-service:8085/ws`, chỉ kèm 8 header danh tính của goauth.
  - Không log header `Sec-WebSocket-Protocol`.
  - Không cần kiểm `Origin`: trình duyệt không tự đính kèm token như cookie, nên trang lạ không có token để mở kết nối.
- **notification-service `GET /ws`:** `InternalAuth` rồi upgrade. Server gửi message:

  ```json
  {"type":"notification","notification":{"id":"…","kind":"…","data":{},"created_at":"…","read_at":null}}
  ```

- **Mã đóng socket:**
  - `4001`: token hết hạn.
  - `4008`: quá 10 socket.
  - `1000`: đóng bình thường.

### Câu chữ trên web

`{title}` là `data.job_title`.

| `kind` | VI | EN | Bấm vào thì |
|---|---|---|---|
| `job.proposal_submitted` | Có đề xuất mới cho job “{title}” | New proposal for “{title}” | role client, tab `manage-jobs` |
| `job.proposal_withdrawn` | Một freelancer đã rút đề xuất khỏi job “{title}” | A freelancer withdrew from “{title}” | role client, `manage-jobs` |
| `job.closed` | Job “{title}” đã đóng, đề xuất của bạn không còn được xét | “{title}” was closed; your proposal is no longer considered | role freelancer, `job-list` |
| `job.removed_by_moderation` | Job “{title}” đã bị kiểm duyệt gỡ: {reason} | “{title}” was removed by moderation: {reason} | role client, `manage-jobs` |
| `asset.detection_completed` | Đã có kết quả kiểm tra tài sản ({verdict}) | Asset check finished ({verdict}) | `asset-unlist` |
| `asset.registry_confirmed` | Tài sản đã được ghi lên blockchain, hoặc báo lỗi nếu có `error` | Asset recorded on chain (or the error) | `asset-unlist` |
| khác | Bạn có thông báo mới | You have a new notification | không điều hướng |

Đợt 1 sẽ đổi đích đến thành trang ứng viên (mục 7) và tab "Lời mời" (mục 5).

## 5. Rủi ro và giới hạn đã biết

- Bảng `job.outbox` và `notification.notifications` lớn dần, vì chưa có retention. Đến khoảng vài triệu dòng thì thêm partition theo tháng hoặc job dọn bản đã publish.
- Một job hàng nghìn ứng viên bị đóng thì sinh một sự kiện rất dài và hàng nghìn dòng trong một transaction. Mức chấp nhận được là 1.000 ứng viên; có test với 300.
- Next 14 có thể không chuyển tiếp WebSocket qua `rewrites`. Khi đó môi trường dev đặt `NEXT_PUBLIC_WS_URL=ws://localhost:8080/api/v1/ws`. Ở prod, ingress phải chuyển `/api/v1/ws` tới gateway với header Upgrade (ghi vào README của notification-service).
