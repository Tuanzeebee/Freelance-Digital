# ADR-034: Chat theo dự án, đính kèm tệp và gọi thoại/video

**Trạng thái:** Đã chấp nhận (2026-11-04). Đã làm cả ba giai đoạn và kiểm tra trên máy local.
**Mở rộng:** [ADR-021](021-user-chat.md) (chat), [ADR-025](025-chat-presence.md) (online), [ADR-026](026-header-avatar-chat-notifications.md) (chuông). ADR-021 đã để đính kèm, lưu trữ, "đang nhập", gọi điện và tham chiếu job/hợp đồng ra ngoài phạm vi; ADR này làm các phần đó.

## Bối cảnh

Mục đích của chat là để người mua, người bán, khách hàng và freelancer biết mình đang nói với ai, về dự án nào. Một người bán có nhiều tài sản, hoặc một khách hàng có nhiều job và nhiều ứng viên, không phân biệt được tin nhắn nói về cái nào. Giao diện cũ (`ChatMessagesView` bản thiết kế) có thanh "Dự án liên kết", nút "Đổi dự án", thẻ xem trước link, tab Hộp thư/Lưu trữ, emoji, "đang nhập", đính kèm, gọi thoại và gọi video, nhưng toàn bộ là dữ liệu giả. Bản viết lại theo ADR-021 bỏ hết các phần này.

Rà soát phần mua bán tài sản cho thấy chat chưa nối vào bất kỳ đâu ngoài nút "Nhắn người bán" (nút này không gắn tài sản). Trang "Đơn hàng của tôi", danh sách ứng viên, lời mời, đề xuất và hợp đồng đều không có nút nhắn tin.

## Quyết định

### 1. Chủ đề của tin nhắn (giai đoạn 1)

1. **Mỗi cặp người dùng vẫn có đúng một hội thoại; từng tin nhắn có thể gắn một chủ đề** (`context_kind` + `context_id`, migration `0006`). Không tách hội thoại theo dự án, để hai người không phải tìm lại nhiều luồng.
2. **Bốn loại chủ đề**, chỉ những thứ hai người thật sự có chung:
   - `asset`: tài sản đang bán của một trong hai người, tài sản đã có đơn giữa hai người, hoặc đã được nhắc tới trước đó.
   - `order`: đơn mua giữa hai người. Đơn hết hạn hoặc đã huỷ chỉ hiện khi đã được nhắc tới.
   - `job`: một người là client, người kia có đề xuất (kể cả đã rút) hoặc lời mời trên job đó.
   - `contract`: hai người là client và freelancer của hợp đồng.
3. **Bảo mật job (ADR-012) được giữ nguyên:**
   - Job `anonymous`/`nda` ẩn danh tính client. Freelancer chỉ thấy job đó là chủ đề khi client đã lộ diện: có lời mời, có hợp đồng, hoặc client đã nhắn về job đó. Nếu không, freelancer mở chat theo job sẽ nhận 404 trước khi hội thoại được tạo, nên việc mở chat không làm lộ client.
   - Job `nda` mà freelancer chưa ký NDA chỉ hiện tóm tắt công khai (`redacted: true`), không hiện tiêu đề.
4. **Server kiểm tra chủ đề khi gửi.** Chủ đề không chung trả 400 giống chủ đề không tồn tại, nên không dò được.
5. **Nguồn dữ liệu: đọc trực tiếp, chỉ đọc**, các bảng `assets`, `escrow.orders`, `job.*` trong database chung, giống ADR-021 đọc `accounts`. Lựa chọn khác là đồng bộ qua RabbitMQ thành bảng chiếu riêng: sạch hơn nhưng phải sửa ba service. Owner chọn đọc trực tiếp. **Khi tách database phải chuyển sang projection qua RabbitMQ**; truy vấn nằm ở một chỗ (`chatContextsSQL`).
6. **Mở chat theo chủ đề**: `POST /chat/conversations {context, peer_id?}`. Không có `peer_id` thì server tự tìm người kia (người bán, bên còn lại của đơn/hợp đồng, client của job), nên freelancer không cần biết id của client.
7. **Chuông thông báo** ghi tên chủ đề theo góc nhìn người nhận (job NDA vẫn bị che với họ), không bao giờ chép nội dung tin.
8. **Lưu trữ theo từng người** (`first_archived_at`/`second_archived_at`). Tin nhắn mới đưa hội thoại về hộp thư của cả hai.
9. **"Đang nhập"** là sự kiện sống `chat.typing` qua fan-out WebSocket sẵn có (`chat.event`), không lưu. Web gửi tối đa một lần mỗi 3 giây.
10. **Thẻ xem trước chỉ dùng dữ liệu thật của platform.** Server không bao giờ tải trang ngoài (tránh SSRF và theo dõi); link ngoài chỉ là link.

Nút nhắn tin có chủ đề chọn sẵn: trang tài sản, từng đơn mua/bán, danh sách ứng viên và lời mời (client), lời mời và đề xuất (freelancer), chi tiết hợp đồng.

### 2. Đính kèm tệp (giai đoạn 2)

11. **Luồng như bằng chứng tranh chấp:** khai báo (tên, dung lượng, SHA-256) → trình duyệt PUT thẳng lên bucket riêng tư `chat-staging` bằng link có hạn 15 phút → `complete`: server đọc lại, so dung lượng và hash, kiểm tra bằng `packages/go-filescan` (đuôi trong danh sách cho phép, MIME thật từ nội dung phải khớp đuôi, zip/docx không có tệp chạy, không zip bomb, PDF không có JavaScript/Launch/EmbeddedFile), quét ClamAV, rồi mới chép sang `chat-attachments`.
12. **Cho phép:** PNG, JPG, WebP, PDF, DOCX, ZIP; tối đa 25 MB (`CHAT_ATTACHMENT_MAX_BYTES`).
13. **Không quét được thì không nhận** (503, web thử lại sau 2, 4, 8 giây). Không cấu hình MinIO hoặc ClamAV thì tính năng tắt (503), không bao giờ nhận tệp chưa quét.
14. **Mỗi tệp gửi đúng một lần** (`messages.attachment_id` unique), chỉ người tải lên gửi được, chỉ hai người trong hội thoại tải về được. Tải về đi qua service với `Content-Type` đã sniff, `nosniff`, `Content-Disposition` (chỉ ảnh là `inline`), CSP `sandbox`, `no-store`.
15. **Thêm `minio-go v7.0.77`** cho notification-service (cùng bản các service khác, owner đã duyệt). `go-filescan` là package nội bộ.

### 3. Gọi thoại và video 1-1 (giai đoạn 3)

16. **WebRTC của trình duyệt, không thêm thư viện.** Âm thanh/hình ảnh đi thẳng giữa hai trình duyệt, hoặc qua TURN; không bao giờ qua server của platform, và không ghi âm.
17. **Tín hiệu qua REST + WebSocket sẵn có**, vì WebSocket của gateway chỉ đẩy xuống: `POST .../calls {media, sdp}`, `.../answer {sdp}`, `.../end`. Server chuyển tiếp qua sự kiện sống `chat.call.invite|answer|end`. ICE không trickle: chờ gom ứng viên tối đa 2,5 giây rồi gửi một SDP đầy đủ, để ít request (giới hạn 120/phút).
18. **Bảng `chat.calls`** (migration `0009`): `ringing` → `active` → `ended`, hoặc `missed`/`declined`. Chỉ callee trả lời được, trong 45 giây. Cuộc gọi mới thay thế cuộc gọi còn mở của hội thoại, để tab bị đóng đột ngột không chặn gọi lại. Mỗi cuộc gọi kết thúc để lại đúng một tin nhắn (client_id = id cuộc gọi). Gọi nhỡ tạo thông báo `chat.call_missed`; đọc hội thoại sẽ đánh dấu đã đọc.
19. **TURN là coturn**, xác thực `use-auth-secret`: notification-service cấp username `hết_hạn:account` và mật khẩu HMAC-SHA1 theo secret chung, sống 1 giờ. Secret không bao giờ ra trình duyệt. coturn từ chối peer nội bộ/loopback để không bị dùng làm cầu vào mạng trong.
20. **Đang có cuộc gọi thì cuộc gọi khác bị từ chối tự động.** Lớp cuộc gọi gắn vào toàn dashboard nên chuông đổ ở mọi tab.

## Hệ quả và giới hạn còn lại

- Thêm phụ thuộc chiều đọc của notification-service vào schema asset/escrow/job. Đổi cột ở các service đó phải chạy test tích hợp chat.
- Danh sách hội thoại chỉ hiện loại chủ đề gần nhất ("Về tài sản"), không hiện tên, để không phải chạy truy vấn chủ đề cho 100 hội thoại mỗi lần poll.
- Gọi điện không có cuộc gọi nhóm, chia sẻ màn hình hay ghi âm. Nếu cả hai tab đóng đột ngột khi đang gọi, bản ghi ở trạng thái `active` đến cuộc gọi kế tiếp và không có tin nhắn kết thúc.
- Không có TURN thì người dùng 4G/mạng công ty có thể không kết nối được. Production bắt buộc `CHAT_TURN_SECRET`, `TURN_REALM`, `TURN_EXTERNAL_IP`, `TURN_PUBLIC_HOST`; mở 3478/udp+tcp và 49160–49200/udp trên VPS, bản ghi DNS của TURN để DNS-only.
- Nối chat với tranh chấp (đính kèm đoạn chat của đơn làm bằng chứng) chưa làm; cần quyết định riêng.

## Phụ lục 2026-12-09: hỏi client trước khi ứng tuyển, nhắn freelancer từ AI Matching

- Freelancer được mở chat với client của một job **công khai** (`visibility='public'`), đang mở và chưa xoá, kể cả khi chưa gửi đề xuất. `OpenAbout` với chủ đề job: nếu job chưa là chủ đề chung (chưa có đề xuất/lời mời) mà `ChatJobOpenToAsk` đúng thì mở hội thoại thường và trả `context: null`. Job ẩn danh và NDA vẫn 404 như cũ, vì ADR-012 giấu danh tính client.
- Quy tắc chủ đề chung (`chatContextsSQL`) không đổi: job chỉ gắn được vào tin nhắn khi có đề xuất hoặc lời mời, nên tin nhắn trước khi ứng tuyển không mang chủ đề.
- Web: trang ứng tuyển có nút "Nhắn tin cho client" (chỉ job công khai). AI Matching thay nút yêu thích (chưa từng lưu đi đâu) bằng nút nhắn tin; nếu freelancer chưa có đề xuất/lời mời thì mở chat thường qua `fallbackPeer`.

## Sửa lỗi phát hiện khi làm

- Tài khoản tạo bằng email chưa có username (`NULL`) làm danh sách hội thoại trả 500, và không tìm được theo tên vì `username||' '||display_name` thành `NULL`. Truy vấn đã dùng `COALESCE`; migration `0007` dựng lại index tìm kiếm với biểu thức an toàn với `NULL`.

## Kiểm tra (2026-11-04, local)

- Go: `go test ./...` của notification-service pass; usecase coverage 91,3%. Test tích hợp với PostgreSQL tạm (`CHAT_TEST_DATABASE_URL`) pass: chủ đề tài sản/đơn, job công khai/ẩn danh/NDA, lưu trữ, tìm người kia, tài khoản không username, vòng đời đính kèm, cuộc gọi (trả lời, hết chuông, bị thay thế, nhỡ, từ chối).
- Web: 1198 test Vitest pass, `tsc` sạch, ESLint không lỗi mới.
- Migration 0006–0009 đã chạy local; notification-service, api-gateway và web đã build lại; coturn chạy.
- `scripts/e2e_chat_context.mjs` qua gateway thật pass:
  - chủ đề rỗng, chủ đề không chung bị từ chối, "đang nhập" tới đúng người, lưu trữ theo người;
  - PNG thật được kiểm tra, quét, gửi một lần và người kia tải về đúng byte; file chạy đổi đuôi `.pdf` bị chặn ở bước kiểm tra loại; zip chứa EICAR bị ClamAV chặn (`Eicar-Test-Signature`);
  - TURN credential đúng dạng, mời/trả lời/kết thúc tới đúng người qua socket, người gọi không tự trả lời được, tin nhắn cuộc gọi và chuông gọi nhỡ.
- Smoke test chỉ thử tín hiệu cuộc gọi, không thử âm thanh/hình ảnh thật. Chưa kiểm bằng hai trình duyệt thật cho cuộc gọi và đính kèm qua giao diện.
