# ADR-048: Thông báo tranh chấp, form báo cáo vi phạm, chống khiếu nại ác ý

- **Trạng thái:** Proposed (15/11/2026), nhánh `feature/dispute-resolution`
- **Bổ sung cho:** [ADR-006](006-dispute-violation.md) (Module 06), [ADR-015](015-notifications-outbox-websocket-auth.md) (thông báo)
- **Không thay đổi:** luồng tiền, ADR-011, ADR-038 (verified escrow), chữ ký EIP-712 của quyết định (P5)

## Bối cảnh

Rà soát Module 06 ngày 13–15/11/2026 cho thấy backend tranh chấp đã đủ, nhưng phía người dùng còn hở:

- Không bên nào được báo khi có tranh chấp. Seller im lặng 72 giờ thì vụ chuyển cho moderator (D4), nên không có thông báo là bất lợi cho seller.
- Web không có form gửi báo cáo vi phạm (không chỗ nào gọi `POST /assets/:id/reports`), và chưa có trang `/reports/verify` cho khách.
- Web không gửi `category` khi buyer mở khiếu nại, nên mọi vụ tới moderator đều là `other`.
- Không có cơ chế nào với buyer khiếu nại không căn cứ. Strike `buyer_abusive_dispute` có trong schema từ migration 0001 nhưng chưa dùng.

Tham khảo khi thiết kế phần chống lạm dụng: quy định hoàn tiền của Envato (chỉ hoàn khi không đúng mô tả hoặc không chạy được, không hoàn vì đổi ý), chính sách "abusive buyer" của eBay (biện pháp tăng dần theo mức lạm dụng), và Bisq (đặt cọc hai bên, không áp dụng được vì phải giữ tiền).

## Quyết định

| # | Quyết định |
|---|---|
| D1 | **notification-service nhận 13 event có sẵn** của dispute-service: `dispute.opened`, `seller_responded`, `escalated`, `decided`, `appealed`, `resolved`, `withdrawn`, và `violation.frozen`, `unfrozen`, `rejected`, `enforced`, `closed`, `restored`. Không sửa dispute-service. Người nhận lấy từ `buyer_id`, `seller_id` của payload (bảng trong `build_dispute.go`). |
| D2 | **Thông báo chỉ chứa mã vụ và giá trị enum.** `reason`, `action`, `outcome`, `decided_via` chỉ được chép khi khớp `^[a-z][a-z_]{0,39}$`; `case_no` phải đúng dạng `DSP-/VIO-`. Chữ tự do thêm vào payload sau này không bao giờ lọt vào thông báo. Web không ghi cứng số giờ, số ngày (là tham số cấu hình). |
| D3 | **Không báo seller khi asset vừa bị báo cáo** (`violation.reported` không được bind), để không báo trước cho người vi phạm khi kiểm duyệt chưa xem. Người báo cáo chưa được báo vì payload không có danh sách người báo cáo; người đã đăng nhập theo dõi ở "Vụ việc của tôi". |
| D4 | **Form báo cáo vi phạm** ở trang chi tiết asset, cho người đã đăng nhập và khách (khách nhập email, xác nhận qua `/reports/verify`). Kiểm trước giống server (đếm ký tự theo rune, link chỉ `http(s)`). Chủ asset không thấy nút. |
| D5 | **Trang `/reports/verify`** xác nhận bằng nút bấm (POST), không xác nhận khi mở link. Token bị xoá khỏi thanh địa chỉ ngay khi đọc; trang khai báo `referrer: no-referrer` và `noindex`; `robots.txt` chặn `/reports/`. |
| D6 | **Form mở khiếu nại dùng chung** (`DisputeForm`) cho trang thanh toán và trang đơn: buyer chọn `category`, đọc lý do *được* và *không được* khiếu nại, tick "tôi hiểu" mới gửi được. |
| D7 | **Lịch sử khiếu nại của buyer cho nhân viên** (`buyer_history` trong `GET /cases/:no`, chỉ staff, chỉ order dispute): số vụ đã mở, buyer đúng, bị bác bởi phán quyết, đã rút, đang chạy, strike ác ý còn hiệu lực, tính trong thời hạn strike (`STRIKE_TTL`). Thoả thuận nhận bản sửa không tính là bị bác. Chỉ để người đọc; không luật nào dựa vào nó (D1 của ADR-006). |
| D8 | **Admin ghi nhận khiếu nại ác ý là bước riêng, sau khi vụ đã đóng:** `POST /staff/cases/:no/buyer-abuse {rationale}` chỉ cho admin, chỉ khi vụ order dispute ở `CLOSED`/`FINAL` và phán quyết đang hiệu lực là `favor_seller` không phải thoả thuận. Tạo một strike `buyer_abusive_dispute` (mức 1, hết hạn theo `STRIKE_TTL`) và một `case_event` trong hash chain, trạng thái vụ không đổi. Mỗi vụ một lần (409 `ALREADY_RECORDED`, kể cả sau khi thu hồi). `POST …/buyer-abuse/revoke` do **một admin khác** thực hiện. |
| D9 | Tách bước ở D8 để **không đụng luồng quyết định có chữ ký EIP-712** (đổi struct ký là đổi domain `version`, HANDOVER M06 nguyên tắc 9), không cần migration, và không đánh dấu khi bên thua còn kháng cáo được. |
| D10 | Console staff có ô **mở vụ theo mã**, vì hàng đợi không liệt kê vụ đã đóng. Server vẫn trả 404 cho nhân viên là một bên của vụ. |
| D11 | **`GET /cases/:no` trả `appeals`** (lý do, bên kháng nghị, id bằng chứng mới, thời điểm) cho staff và buyer/seller; người báo cáo không nhận. `appellant_id`, `reviewer_id` chỉ staff thấy. Trước đó lý do kháng nghị chỉ nằm trong `dispute.appeals`, admin xét kháng nghị không đọc được. Chỉ thêm dữ liệu đọc, không migration. |
| D12 | **Console nhận kháng nghị** ở `APPEALED`: chỉ admin, không phải người đã ra hoặc duyệt phán quyết ban đầu (như `claimAppeal`), một người một lúc. Console hiển thị lý do kháng nghị kèm tên bằng chứng mới. |
| D13 | **Console cho vụ vi phạm:** hiển thị các báo cáo (loại, có phải chủ sở hữu quyền, tài khoản hay khách, link bản gốc chỉ khi là `http(s)`, mở với `noopener noreferrer nofollow`); hỏi thêm người báo cáo hoặc seller (khách không hỏi được); khi bác báo cáo thì chọn báo cáo ý xấu; ở `CONFIRMED` admin đề xuất gỡ asset hoặc bác báo cáo, admin khác duyệt hoặc từ chối kèm ghi chú 10–2000 ký tự. Bước này không ký EIP-712 vì vi phạm không chuyển tiền. |
| D14 | **Phía các bên:** banner khi kiểm duyệt viên hỏi đúng bên mình (`AWAITING_INFO`, `awaiting_party`), nút tải tệp bằng chứng đã quét sạch qua `GET /cases/:no/evidence/:id/content` (tải về, không mở trong trình duyệt), và hiển thị kháng nghị cho bên còn lại. |

## Hệ quả

- Không có migration mới, không có dependency mới, không đổi hợp đồng event của dispute-service.
- Strike `buyer_abusive_dispute` hiện chỉ hiển thị cho nhân viên; chưa có biện pháp tự động nào.
- Đủ luồng trên web từ lúc mở vụ tới `FINAL` cho cả khiếu nại đơn lẫn vi phạm. Duyệt gỡ asset và xét kháng nghị luôn cần một admin thứ hai.
- `GET /cases/:no` của staff chạy thêm một truy vấn trên `dispute.cases` (dùng `idx_cases_buyer`).

## Việc mở

- **B4.4, hạn chế buyer tái phạm** (ví dụ ≥ 3 strike thì không mở khiếu nại mới, 409): cần escrow lưu danh sách qua event mới và trả lỗi ở `POST /orders/:id/dispute`. Chạm escrow (luồng verified escrow), chờ owner escrow đồng ý.
- **Cho nhân viên thấy buyer đã tải file lúc nào:** dữ liệu ở `asset_download_audit` (asset-service) nhưng không có event; cần sửa asset-worker (M03).
- **Nhắc 24 giờ trước hạn trả lời của seller:** cần sửa `AdvanceDue` và thêm migration, cùng chỗ với P6 (ADR-038). Khi P6 xong, notification-service bind thêm `dispute.fix_due_soon`, `dispute.fix_not_accepted` ([backlog](../backlog/2026-11-05-dispute-fix-notifications.md)).
- **Thông báo cho người báo cáo:** cần `reporter_ids` (chỉ tài khoản) trong payload `violation.*`.
- **Báo cho người được hỏi thêm:** `RequestInfo` chưa phát event nào, nên cả seller lẫn người báo cáo chỉ thấy banner khi tự mở vụ. Cần event mới (vd. `violation.info_requested`); báo người báo cáo còn cần `reporter_ids`.
- **Số liệu cho staff** (`GET /staff/metrics`) chưa có giao diện.
- Chặn tận gốc việc "tải xong rồi đòi tiền" là P11 (chỉ xem thử trong thời gian khiếu nại), thuộc ADR-038.
