# ADR-018 — Bảng task theo hợp đồng (Đợt 2 phần B)

- **Trạng thái:** Proposed (21/10/2026). Code và kiểm chứng xong; chờ owner duyệt và chạy tay UAT U43–U50 (HANDOVER job-service mục 9).
- **Người quyết định:** Tuan (owner); đề xuất bởi Claude Code
- **Spec:** [Đợt 2 design](../superpowers/specs/2026-10-21-dot2-hop-dong-design.md) §7. **Plan:** [Đợt 2 phần B](../superpowers/plans/2026-10-21-dot2-phan-b-bang-task.md) (T1–T11; bảng quyết định B1–B16 là nguồn gốc của bảng dưới đây).
- **Yêu cầu gốc:** mục 8 của [backlog 19/10](../backlog/2026-10-19-job-workflow-requests.md), câu trả lời Q4 và Q8 của owner, và các câu trả lời ngày 21/10/2026 (không đính kèm, % theo mục checklist, 15 giây cộng đẩy WebSocket, khoá khi huỷ, freelancer chọn mẫu, chỉ xoá cột rỗng, sáu màu nhãn, lưu trữ thay cho xoá).
- **Nhánh:** `feature/contracts-dot2`, tiếp ngay sau phần A (ADR-017). Chưa push, chưa merge.

## Bối cảnh

Sau phần A hai bên đã ký hợp đồng nhưng không có chỗ nào cho thấy công việc đang đến đâu. Client cần biết tiến độ mà không phải hỏi; freelancer cần một bảng việc gọn mà không bị ép theo quy trình của người khác. Ràng buộc không đổi từ phần A: không escrow, không nạp, giữ hay giải ngân tiền; mọi thay đổi có ý nghĩa tiến độ phải để lại bằng chứng trong hash chain của hợp đồng.

## Quyết định (B1–B16 của plan)

| # | Quyết định |
|---|---|
| B1 | Mỗi hợp đồng `signed` có tối đa một bảng, do **freelancer** tạo lần đầu mở tab "Bảng task", chọn một trong ba mẫu (gợi ý theo category của job). Trước đó client thấy "Freelancer chưa tạo bảng task". |
| B2 | Mẫu cột theo ngôn ngữ lúc tạo (VI hoặc EN), cột cuối là "Xong": `code` (Việc cần làm / Đang làm / Review / Xong), `uiux` (Ý tưởng / Phác thảo / Chỉnh sửa / Duyệt), `assets` (Nội dung / Thiết kế / Hoàn thiện / Xong). `programming`, `blockchain` → `code`; `design` → `uiux`; `writing`, `marketing`, `music` → `assets`. |
| B3 | 1–6 cột; đổi tên, thêm, đổi thứ tự được; luôn đúng một cột "Xong", dời dấu được nhưng không xoá được. Chỉ xoá được cột **rỗng**, kể cả thẻ lưu trữ: còn thẻ thì 409 `COLUMN_NOT_EMPTY`. |
| B4 | Thẻ: tiêu đề, mô tả, checklist, hạn, nhãn, milestone tuỳ chọn. **Chưa có tệp đính kèm** (làm cùng bàn giao ở P3). |
| B5 | Nhãn là sáu màu cố định (`red`, `orange`, `yellow`, `green`, `blue`, `purple`); mỗi bảng đặt tên cho từng màu; một thẻ gắn 0–6 màu. |
| B6 | **Lưu trữ thay cho xoá thẻ:** thẻ lưu trữ rời bảng và không tính vào %, nằm ở mục "Đã lưu trữ" (ai xem được bảng đều đọc), freelancer khôi phục về cuối cột cũ. |
| B7 | **% theo đơn vị:** mỗi mục checklist là một đơn vị, thẻ không checklist là một. Thẻ ở cột "Xong": mọi đơn vị xong; ở cột khác: mục đã tick (thẻ không checklist chưa xong). Làm tròn xuống; thẻ lưu trữ không tính; bảng chưa có thẻ ⇒ 0% kèm "Chưa có thẻ". |
| B8 | Quá hạn: hạn trước hôm nay (giờ VN), không ở cột "Xong", chưa lưu trữ. |
| B9 | Chỉ freelancer sửa. Client và moderator chỉ đọc (tóm tắt cộng cả bảng); người khác 404. Không bình luận, không duyệt thẻ (Q4). |
| B10 | Hợp đồng `signed` bị huỷ (từ Đợt 3: bị chấm dứt, [ADR-019](019-contract-termination-reopen.md)) ⇒ bảng chỉ đọc với cả hai bên, ghi trả 409 `BOARD_LOCKED`. Hợp đồng chưa `signed` thì không tạo được bảng (409 `INVALID_STATE`). |
| B11 | `job.board_events` chỉ ghi thêm, mỗi thao tác ghi một dòng. Dòng thời gian cho client chỉ hiện `card_created`, `card_moved`, `card_done`, `checklist_checked` (50 dòng mới nhất); các thao tác khác vẫn được ghi nhưng không hiện. |
| B12 | `board_events` là nguồn thứ bảy của hash chain (subject `contract`, kind `board_event`); proof công khai chỉ thêm kind, thời điểm và hash; `verify_contract_proof.py` không đổi. |
| B13 | Cập nhật gần như tức thời: web làm mới 15 giây; mỗi lượt ghi phát `job.board_changed` (chỉ id); notification-service không lưu, không có chuông, chỉ đẩy tin WebSocket `{"type":"board.changed","contract_id"}`. |
| B14 | Web: tab "Bảng task" trong chi tiết hợp đồng; tab "Đang thực hiện" của Quản lý job (client) và menu "Đang làm" (freelancer) liệt kê hợp đồng đã ký kèm %; URL `?contract=…&ctab=board`. |
| B15 | Freelancer kéo thả thẻ giữa các cột và trong một cột, kéo cột; mỗi thẻ có nút ←/→ cho bàn phím và điện thoại. |
| B16 | Ngoài phạm vi: tệp đính kèm, bình luận, duyệt thẻ, giao việc cho nhiều người, automation, chuông thông báo về bảng, mobile, email, đánh dấu hợp đồng hoàn thành. |

Giới hạn (lấy theo đề xuất trong plan; owner bảo làm ngày 21/10 mà không sửa con số nào): cột 1–6, tên 1–40; thẻ đang hiện ≤ 300 mỗi bảng; tiêu đề 1–120, mô tả ≤ 4000; checklist ≤ 30 mục, mỗi mục 1–200; tên nhãn ≤ 30; hạn muộn nhất hôm nay + 730 ngày, không có giới hạn dưới; mọi chữ cấm ký tự điều khiển và ký tự định dạng ẩn (Cf); limiter ghi `board` 120 lần/phút/tài khoản (kéo thả sinh nhiều lượt ghi), đọc dùng `read` 120/phút.

## Hệ quả

- **Dữ liệu mới:** migration `0011_boards` (`boards`, `board_columns`, `board_cards`, `card_checklist_items`, `board_events`) và nới CHECK của `chain_events.kind`. `board_events` chỉ ghi thêm; `0011.down` từ chối khi còn dòng.
- **Không dependency mới:** kéo thả dùng HTML5 Drag and Drop của trình duyệt; mọi gói Go và npm giữ nguyên.
- **Quy ước cho job-service:** nguyên tắc 45–50 trong HANDOVER. Thứ tự khoá của mọi lượt ghi bảng là job → hợp đồng → bảng, như `ContractUsecase.locked`.
- **notification-service:** thêm `BuildSignals`/`Signal` và loại tin thứ hai trên WebSocket; thân tin thông báo cũ không đổi, nên hai bản sống chung được lúc cập nhật cuốn chiếu. Binding `job.board_changed` phải triển khai trước job-service.
- **Tiêu đề thẻ nằm trong payload hash chain và trong bảng chỉ ghi thêm**, nên chưa xoá được theo yêu cầu (cùng nhóm với thông tin pháp lý, NĐ 13/2023). Proof công khai không lộ chúng. Cần thiết kế riêng trước khi có người dùng thật.
- **Cột chỉ kéo thả được bằng chuột hay cảm ứng**; chưa có nút bàn phím đổi thứ tự cột.

## Kiểm chứng

Chạy ngày 21/10/2026 trên nhánh `feature/contracts-dot2` (HEAD `30d9d4a`, trước commit tài liệu):

- **Go:** job-service `go vet` sạch, `go test -race -p 1 -cover ./...` xanh, usecase 88.2%; notification-service `-race` xanh; api-gateway `-race` xanh (thêm ba ca đường lồng `/contracts/:id/board/…`).
- **Web:** Vitest 592/592 (58 file); `tsc --noEmit` sạch; lint 0 lỗi (9 cảnh báo cũ); `next build` qua.
- **E2E trên `p3e2e`** (job-service và notification-service build lại từng cái một, migration 0011, Anvil tạo lại): `e2e_job` 122/122, trong đó đoạn mới 22a–22l (board_event ANCHORED trên Anvil, `verify_contract_proof.py` VERIFIED, proof không có chữ của thẻ); `e2e_dispute` 137/137; `e2e_escrow` 80/80; `e2e_p3` 35/35 sau khi dọn `assets` và Redis như README dặn (trên volume đã chạy nhiều lần nó báo 33/35 do dữ liệu cũ).
- **UAT U43–U50:** chưa chạy (cần owner). Chưa có kiểm thử trình duyệt thật cho kéo thả (không có Playwright trong repo): U44 là chỗ duy nhất kiểm hành vi thật.

## Việc mở

Xem HANDOVER job-service mục 8, phần "Đợt 2 phần B".
