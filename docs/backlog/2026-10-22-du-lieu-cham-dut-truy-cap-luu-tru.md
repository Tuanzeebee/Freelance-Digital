# Văn bản chấm dứt hợp đồng và giải trình: quyền truy cập, thời hạn lưu trữ, bảo vệ dữ liệu cá nhân (22/10/2026)

- **Người yêu cầu:** owner (Tuan), 22/10/2026, khi xem báo cáo Đợt 3 Phần B ([ADR-019](../decisions/019-contract-termination-reopen.md), mục "Quyết định của owner sau review", điểm 3).
- **Trạng thái:** đầu việc riêng, **chưa có spec hay plan**, chưa ai làm. Không chặn việc duyệt Phần B.
- **Phạm vi hiện tại giữ nguyên:** lý do, giải thích và giải trình vẫn chỉ-ghi-thêm và vào hash chain như ADR-019 (Q2, Q3). Đầu việc này không đổi điều đó; nó trả lời câu hỏi "ai đọc, giữ bao lâu, xoá hay ẩn danh thế nào" trước khi có người dùng thật.
- **Không kết luận trước:** chưa có căn cứ để nói các văn bản này phải lưu vĩnh viễn. Nghị định 13/2023/NĐ-CP là một nguồn cần xét, không phải căn cứ duy nhất; thời hạn lưu và nghĩa vụ xoá cần ý kiến người có chuyên môn pháp lý.

## Hiện có (đã kiểm 22/10 trong code)

- **Nơi lưu chữ:** `job.contract_termination_notes` (`reason_code`, `text`, `role`, `account_id`, `at`), trigger `job.forbid_mutation` chặn `UPDATE`, `DELETE`, `TRUNCATE` (migration `0012`).
- **Hash chain:** `job.chain_events` chỉ lưu `payload_hash`, `prev_hash`, `event_hash`, không lưu chữ. Payload được dựng lại từ bảng nguồn (`unchainedSQL`, nguồn `termination_note`, gồm cả `text`). Proof công khai chỉ có kind, thời điểm, hash.
- **Ai đọc được:** hai bên của hợp đồng và moderator (`GET /contracts/:id`, trường `termination`). Người khác 404. Payload sự kiện `job.contract_terminated` và `job.contract_termination_response` chỉ có id (nguyên tắc 32, 42), nên chữ không vào RabbitMQ, outbox hay bảng thông báo.
- **Log truy cập:** chưa ghi riêng ai đã đọc văn bản chấm dứt.
- **Cùng nhóm dữ liệu:** thông tin pháp lý trong văn bản hợp đồng đã ký (ADR-017) và tiêu đề thẻ trong `board_events` (ADR-018) có cùng tính chất (chỉ-ghi-thêm, vào chain). Từ Đợt 3 phần C ([ADR-020](../decisions/020-start-plan-progress-reminders.md)) thêm ghi chú kế hoạch bắt đầu và ghi chú cập nhật tiến độ (`job.contract_start_plans`, `job.contract_progress_updates`), cũng chữ tự do, cũng hai bên và moderator đọc. Nên giải quyết chung một thiết kế.

## Câu hỏi cần trả lời (để spec chốt)

1. **Quyền truy cập:** ngoài hai bên và moderator, ai được đọc (dispute-service khi nối giải trình, spec Đợt 3 §4 cấp 4)? Moderator đọc có cần lý do và có ghi log không? Người đã rời platform (tài khoản bị xoá mềm) còn đọc được không?
2. **Thời hạn lưu:** giữ bao lâu sau khi hợp đồng kết thúc? Có khác nhau giữa mã lý do (dữ liệu có cấu trúc) và chữ tự do (có thể chứa dữ liệu cá nhân của bên kia) không? Hết hạn thì làm gì?
3. **Yêu cầu của chủ thể dữ liệu:** người viết hoặc người bị nhắc tới yêu cầu xoá hay hạn chế xử lý thì xử lý thế nào, trong khi bên kia có thể cần văn bản làm bằng chứng?
4. **Cơ chế kỹ thuật** (chỉ để cân nhắc, chưa chọn): tách chữ ra kho riêng xoá được, chain chỉ giữ hash (bản ghi bị xoá thì verify báo "nội dung đã xoá theo yêu cầu" thay vì "sai"); hoặc ẩn danh hoá; hoặc mã hoá theo khoá từng bản ghi rồi huỷ khoá. Mỗi cách phải giữ được kiểm chứng cho các sự kiện còn lại của chain.
5. **Log truy cập:** có cần ghi ai đã đọc văn bản chấm dứt (như `view_details` của job NDA) không?
6. **Thông báo cho người dùng:** form chấm dứt và giải trình có cần câu nói rõ văn bản được lưu làm bằng chứng, ai đọc được, giữ bao lâu không?

## Cần trước khi làm

- Ý kiến pháp lý về thời hạn lưu và nghĩa vụ xoá (NĐ 13/2023 và các quy định khác có liên quan tới hợp đồng, bằng chứng tranh chấp).
- Owner chọn có gộp với thông tin pháp lý của hợp đồng và tiêu đề thẻ thành một spec chung hay không.
