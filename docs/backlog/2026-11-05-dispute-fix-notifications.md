# Backlog: thông báo hạn giao bản sửa (ADR-038 D9)

**Nguồn:** owner, 05/11/2026 sau "OK P3": nhắc seller 24h trước hạn do dispute-service phát event qua outbox và web hiện đếm ngược; phần notification-service nhận event để backlog.

**Đã có khi làm P6/P9:** dispute-service phát `dispute.fix_due_soon {case_no, seller_id, fix_due_at}` và `dispute.fix_not_accepted {case_no, seller_id, reason, fix_due_at}` qua outbox; web hiện đếm ngược ở trang case.

**Còn lại:**
- notification-service: bind hai routing key trên exchange của dispute-service (hiện chỉ bind event của job-service, `internal/consumer/consumer.go`), tạo thông báo + đẩy WebSocket cho seller.
- Mẫu nội dung tiếng Việt; không đưa lý do chi tiết hay dữ liệu buyer vào thông báo.
- E2E: thông báo tới đúng seller, không tới buyer.
