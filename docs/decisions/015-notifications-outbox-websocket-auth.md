# ADR-015 — Thông báo thật: outbox trong job-service, lưu Postgres ở notification-service, WebSocket có xác thực qua gateway

- **Trạng thái:** Accepted (21/10/2026). Owner duyệt ADR này sau khi UAT U23–U27 đạt 5/5 (mục 9 HANDOVER job-service). Code đã lên `main` qua PR #41 và `develop` qua PR #42.
- **Người quyết định:** Tuan (owner); đề xuất bởi Claude Code
- **Spec:** [Đợt 0 design](../superpowers/specs/2026-10-19-dot0-thong-bao-design.md) (D1–D14, commit `2da4c2a`). **Plan:** [Đợt 0 plan](../superpowers/plans/2026-10-19-dot0-thong-bao.md).
- **Yêu cầu gốc:** "Thứ tự đề xuất / Đợt 0" trong [backlog 19/10](../backlog/2026-10-19-job-workflow-requests.md).
- **Nhánh:** `feature/notifications` (commit `cd4e9bd..7542432`), tách từ `integration/stack-check`.

## Bối cảnh

Chuông trên header là dữ liệu giả. job-service không phát sự kiện nào. notification-service chỉ đẩy WebSocket cho hai sự kiện asset, không lưu gì, và route `GET /ws/:user_id` lấy user id từ URL mà không kiểm danh tính, nên ai cũng nghe được thông báo của người khác. Các mục 4–7 của backlog đều cần "báo cho freelancer", nên phải có nền thông báo thật trước.

## Quyết định (tóm tắt D1–D14 của spec)

| # | Quyết định |
|---|---|
| D1 | job-service ghi sự kiện vào `job.outbox` (migration 0006) **trong cùng transaction** với thay đổi nghiệp vụ. Relay chạy trong process job-service và publish lên exchange chung `fdasmart.events`. |
| D2 | Ba routing key: `job.proposal_submitted`, `job.proposal_withdrawn`, `job.closed` (`closed_by` = `owner` hoặc `moderation`). Client xoá job `open` còn đề xuất cũng phát `job.closed`. |
| D3 | Payload chỉ có id, tiêu đề job và lý do kiểm duyệt. Không có mô tả, bàn giao, thư ứng tuyển, giá, số ngày. |
| D4 | notification-service có Postgres (schema `notification`, migration 0001), tách handler, usecase, repository, entity. Mỗi cặp (sự kiện, người nhận) là một dòng; `UNIQUE (source_event_id, recipient_id)` chống trùng khi RabbitMQ gửi lại. |
| D5 | Không lưu câu chữ. Chỉ lưu `kind` và `data`; web dịch VI/EN. |
| D6 | Bảng thông báo chỉ cho đổi `read_at`, một lần, từ NULL sang có giá trị. Không DELETE, không TRUNCATE (trigger). |
| D7 | WebSocket chỉ đi qua gateway ở `GET /api/v1/ws`, token trong subprotocol `["prova.v1", "bearer.<token>"]`. Gateway kiểm JWT, dial upstream chỉ với 8 header danh tính đã ký HMAC; token không đi tiếp. Route `/ws/:user_id` bị xoá. |
| D8 | Gateway đóng socket đúng lúc token hết hạn (mã `4001`), ping 30 giây, frame từ trình duyệt lớn hơn 512 byte thì đóng. |
| D9 | Fan-out nhiều pod: consumer bền lưu thông báo rồi publish `notification.created`; mỗi pod có hàng đợi riêng (exclusive, auto-delete) và đẩy cho socket của mình. Publish này hỏng chỉ mất lượt đẩy realtime. |
| D10 | Hai sự kiện asset sẵn có (`detection.completed`, `registry.confirmed`) cũng được lưu thành thông báo. |
| D11 | Giới hạn theo tài khoản ở gateway: REST 120 lần/phút, mở WS 10 lần/phút. Hub giới hạn 10 socket mỗi tài khoản (socket thứ 11 đóng với `4008`). |
| D12 | Dependency được duyệt: `gofiber/websocket/v2` v2.2.1 (gateway), `jackc/pgx/v5` v5.9.2 và `packages/go-auth` (notification-service), `rabbitmq/amqp091-go` v1.13.0 (job-service). |
| D13 | notification-service vào nhóm core của compose; build context là gốc repo (compose và `cd-staging.yml`); job-service phụ thuộc rabbitmq. |
| D14 | Ngoài phạm vi: app mobile, email, xoá hoặc dọn thông báo cũ, sự kiện dispute/violation, các mock khác như `WalletNotificationCenter.tsx`. |

## Quyết định lúc thi công (ngoài D1–D14)

| # | Quyết định | Lý do |
|---|---|---|
| E1 | Relay dùng **publisher confirms và `mandatory=true`**. Dòng chỉ được đánh dấu đã publish sau khi broker ack. `basic.return` (không có queue nào nhận) tính là lỗi publish, dòng ở lại; chờ ack tối đa 10 giây. Commit `73b7fdc`. | Không có confirm thì tin bị broker bỏ vẫn bị đánh dấu "đã gửi", tức mất sự kiện âm thầm. |
| E2 | Hệ quả của E1: routing key `job.*` không có queue nào gắn thì outbox **đứng chờ** (head-of-line blocking). Không mất gì. notification-service bind cả ba key lúc khởi động. | Chọn không mất sự kiện thay vì chạy tiếp. |
| E3 | Route REST nằm dưới `/api/v1/me/notifications` (`GET` danh sách, `POST …/read-all` đăng ký trước `:id`, `POST …/:id/read`), không phải `/me/notifications` như plan. WebSocket vẫn ở `/ws`. | `forward()` của gateway giữ nguyên URL gốc khi chuyển tiếp. |
| E4 | Sửa hub (`6280386`): gofiber/websocket tái dùng wrapper `*Conn`, nên một lượt broadcast đang chạy có thể ghi vào wrapper đã được tài khoản khác dùng lại. Mỗi entry trong hub là `{mu, gone}`: `Unregister` chờ lượt ghi đang chạy, `Broadcast` bỏ qua entry đã `gone`. Hạn chót ghi 10 giây. **Không bao giờ ghi vào socket ngoài hub.** | Trước khi sửa, thông báo của người này có thể tới socket của người khác. |
| E5 | Sửa pong ở gateway (`cefde13`): sau khi gateway gửi frame đóng, pong của client không còn kéo dài socket. | Trước khi sửa, client có thể giữ socket mở mãi. |
| E6 | Gateway đổi `aiLimit` thành `perAccountLimit(n)`. Hai route REST thông báo **dùng chung một limiter 120/phút/tài khoản**; mở WS là 10/phút. | D11 yêu cầu giới hạn theo tài khoản cho cả thông báo lẫn AI. |
| E7 | Proxy WS: ping 30 giây, hạn pong 60 giây; frame client bị bỏ, đọc tối đa 512 byte; token hết hạn đóng `4001` (`token_expired`); dial upstream lỗi đóng `1011`; **mã đóng của upstream (`4008`, `1000`…) được chuyển tiếp** cho trình duyệt; dial upstream chỉ có 8 header goauth, không có token. | Trình duyệt cần biết vì sao bị đóng để quyết định nối lại. |
| E8 | `useNotificationSocket` ở web **khoá theo `useSession()?.accountId`**: nối sau khi tải lại trang khôi phục phiên, và nối lại khi đổi tài khoản. Sau `4001`: refresh rồi nối lại ngay một lần; `4001` lần hai không có message xen giữa thì đi qua backoff thường. Commit `f7c4515`. Backoff 1, 2, 4… tới 30 giây, và **chỉ reset khi một socket đã mở ít nhất 10 giây rồi mới đóng**: gateway nhận upgrade trước khi dial upstream, nên `onopen` không chứng minh gì, và đóng `1011`/`4008`/`4001` ngay sau khi mở vẫn tăng backoff. Mọi lần nối lại, kể cả lần nối ngay sau `4001`, đều làm mới danh sách khi mở. | Nối trước khi phiên khôi phục xong thì sau F5 chuông không cập nhật. |
| E9 | **Consumer lỗi:** lỗi tạm thời chờ 3 giây (`reconnectDelay`; tắt service thì thôi chờ) rồi requeue một lần, lần sau vẫn lỗi thì vào `notification-service.dlq`, giống dispute-service. Payload hỏng thì ack và ghi log. | Dùng lại cách đã chạy ở dispute-service. Prefetch là 1 nên tin requeue quay lại ngay; không chờ thì một lần Postgres khởi động lại 10 giây cũng đẩy mọi sự kiện tới trong lúc đó vào DLQ. |
| E10 | `go` directive của notification-service đổi từ 1.22 lên 1.25.0 vì pgx v5.9.2 đòi (job-service đã như vậy). | Dependency cần. |
| E11 | **Rewrite của `next dev` có chuyển tiếp WebSocket upgrade.** Đã kiểm trên Next 14.2.5 với stack `p3e2e`: trả 101 và nhận frame đẩy. Vì vậy `NEXT_PUBLIC_WS_URL` là tuỳ chọn khi dev (cùng origin chạy được). `next start` ở production chưa kiểm; ingress phải chuyển `/api/v1/ws` tới gateway kèm header Upgrade. | Kết quả kiểm thật, thay cho rủi ro "có thể không chuyển tiếp" trong spec §5. |

## Hệ quả

- **API mới (qua gateway, `/api/v1`):** `GET /me/notifications?limit=&cursor=`, `POST /me/notifications/read-all`, `POST /me/notifications/:id/read`, `GET /ws`. Response theo envelope chuẩn.
- **Sự kiện mới:** `job.proposal_submitted`, `job.proposal_withdrawn`, `job.closed` trên `fdasmart.events`, `schema_version` 1; thêm `notification.created` cho fan-out nội bộ.
- **Dữ liệu mới:** `job.outbox` (migration 0006, down từ chối khi còn dòng chưa publish) và `notification.notifications` (migration 0001, down từ chối khi còn dòng).
- **Bảo mật:** `/ws/:user_id` đã bị xoá. Mọi route của notification-service trừ `/health` đều cần chữ ký HMAC của gateway. Token không đi từ gateway xuống service và không được log (kể cả header `Sec-WebSocket-Protocol`).
- **Hạ tầng:** `make up` có chuông. Vẫn mở cổng 8085 ra host.
- **Quy ước cho job-service:** nguyên tắc 29 và 30 trong HANDOVER (mọi thay đổi trạng thái cần báo đi qua `Tx.Enqueue` trong cùng transaction; không publish thẳng từ usecase).
- **Kiểm chứng:** Go (job-service, notification-service, api-gateway) xanh với `-race`; vitest 369/369; lint 0 lỗi, 9 cảnh báo (baseline); typecheck và build qua. E2E trên `p3e2e`: `e2e_job` 74/74 (thêm 18a–18k), `e2e_p3` 35/35, dispute 137/137, escrow 80/80. Sau khi dừng rồi bật lại RabbitMQ, không service nào cần khởi động lại.

## Việc mở

- **Outbox:** chưa xử lý dòng "độc" (publish hỏng mãi) và chưa có trần hay cảnh báo cho `attempts`. Một dòng như vậy chặn các dòng sau (E2).
- **DLQ:** chưa có công cụ replay `notification-service.dlq` và chưa có timeout cho từng message khi ingest. Replay thủ công bằng shovel hoặc publish lại từ giao diện RabbitMQ.
- **Retention:** `job.outbox` và `notification.notifications` lớn dần, chưa có dọn hay partition (spec §5).
- **Fan-out:** một goroutine ghi tuần tự nên một socket nghẽn làm chậm lượt đẩy của pod đó tới 10 giây.
- **Phạm vi:** app mobile, email, sự kiện dispute và violation (ADR-006 vẫn hoãn).
- **Web:** chuông chỉ hiện 20 thông báo mới nhất, chưa phân trang. Đợt 1 đổi đích khi bấm sang trang ứng viên.
- **Production:** đường WebSocket qua `next start` và ingress thật chưa kiểm; làm khi có ingress.
- **Job rất lớn:** đóng job có hàng nghìn ứng viên sinh một sự kiện dài và hàng nghìn dòng trong một transaction. Chấp nhận tới 1.000 ứng viên, có test với 300.
