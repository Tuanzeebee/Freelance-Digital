# Chính sách nội dung & xử lý tranh chấp — v1-draft

> ⚠️ **BẢN TẠM — CHƯA ĐƯỢC RÀ SOÁT PHÁP LÝ.** Văn bản này chỉ mô tả đúng những gì hệ thống đang thực thi (ADR-006) để mỗi quyết định có một `policy_version` trỏ tới văn bản cụ thể. Phải thay bằng bản đã được rà soát pháp lý (spec 06 §11) trước khi demo công khai hoặc chạy với người dùng thật. Mọi con số đánh dấu `[GIẢ ĐỊNH]` là tham số cấu hình, chưa phải cam kết.
>
> `policy_version`: `v1-draft` · Hiệu lực từ: 2026-10-01 · Mã băm (SHA-256 của file với xuống dòng LF) được lưu trong `dispute.policy_versions`.

## 1. Phạm vi
Áp dụng cho mọi tài sản số (Asset) niêm yết trên nền tảng, mọi đơn mua qua Escrow, mọi tranh chấp (Dispute) giữa buyer và seller và mọi báo cáo vi phạm (Violation).

## 2. Nội dung bị cấm
Một Asset bị coi là vi phạm nếu thuộc một trong các loại (khớp `claim_type` của báo cáo):

| Loại | Mô tả ngắn |
|---|---|
| `copyright` | Sao chép tác phẩm của người khác mà không có quyền |
| `trademark` | Dùng nhãn hiệu của người khác gây nhầm lẫn |
| `malware` | Chứa mã độc (được máy quét xác nhận) |
| `illegal_content` | Nội dung bị pháp luật cấm |
| `fraud` | Mô tả gian dối nhằm chiếm đoạt tiền của buyer |
| `other` | Vi phạm khác, moderator phải nêu rõ lý do |

## 3. Báo cáo vi phạm
- Ai cũng có thể báo cáo. Khách (chưa đăng nhập) phải xác nhận qua email trước khi báo cáo được xét.
- Người báo cáo cam kết báo cáo với thiện chí. Báo cáo ác ý bị ghi **strike** cho người báo cáo; người có từ 3 strike ác ý còn hiệu lực thì báo cáo không được tính để tạm khoá asset.
- Giới hạn `[GIẢ ĐỊNH]`: 3 báo cáo/ngày cho mỗi người hoặc email, và cho mỗi địa chỉ IP.

## 4. Tạm khoá (freeze) trong lúc xem xét
Asset bị tạm ngừng bán trong lúc xem xét khi có một trong các căn cứ: mã độc do máy quét xác nhận; chủ sở hữu quyền đã xác minh danh tính (KYC) cùng độ tương đồng AI ≥ 0.95 `[GIẢ ĐỊNH]`; hoặc ≥ 3 báo cáo độc lập. Tạm khoá tối đa 7 ngày `[GIẢ ĐỊNH]`; quá hạn chưa xử lý thì tự gỡ và chuyển lên cấp cao hơn. Tạm khoá **không** phải là kết luận vi phạm.

## 5. Ai quyết định, quyết định thế nào
- **AI chỉ khuyến nghị**, không bao giờ tự quyết định một vụ việc.
- **Quy tắc tự động** chỉ được quyết định theo hướng có lợi cho buyer, và chỉ khi kiểm chứng được bằng máy: bản gốc bị sửa hoặc hỏng (R1), không giải nén được (R2), chứa mã độc (R3), asset đã bị gỡ vì vi phạm đã xác nhận (R7).
- Còn lại do người quyết: moderator với vụ ≤ 2.000.000 VND `[GIẢ ĐỊNH]`; vụ lớn hơn và mọi vụ AVAX cần một admin đề xuất và một admin khác duyệt.
- Mọi quyết định có lý do (tối thiểu 50 ký tự) mà cả hai bên đều đọc được, và ghi kèm `policy_version` của văn bản này.
- Staff là một bên của vụ (buyer, seller, người báo cáo) không được xử lý vụ đó.

## 6. Chế tài khi vi phạm được xác nhận
Chỉ thi hành sau khi moderator xác nhận **và** hai admin khác nhau đồng ý:
1. Gỡ asset khỏi nền tảng (giữ mã băm để không đăng lại được đúng gói đó).
2. Đơn còn trong thời hạn khiếu nại: hoàn tiền cho buyer theo quy tắc R7, sau thời hạn kháng cáo.
3. Đơn đã hoàn tất mà tiền giữ lại (holdback) chưa trả: thu hồi khoản đó cho buyer — **chỉ sau khi hết thời hạn kháng cáo**.
4. Seller nhận strike theo mức độ `[GIẢ ĐỊNH]`: malware / illegal_content / fraud = 3; copyright / trademark = 2; other = 1. Strike hết hạn sau 12 tháng `[GIẢ ĐỊNH]`.
5. Tổng strike còn hiệu lực ≥ 2 `[GIẢ ĐỊNH]`: các đơn sau của seller giữ lại 30% `[GIẢ ĐỊNH]`. Tổng ≥ 5 `[GIẢ ĐỊNH]`: tài khoản bị tạm ngưng — **chỉ sau khi hết thời hạn kháng cáo**.

## 7. Kháng cáo
- Bên thua được kháng cáo **một lần**, trong 7 ngày `[GIẢ ĐỊNH]` sau quyết định, với lý do (tối thiểu 100 ký tự) và ít nhất một bằng chứng **mới**.
- Người xét kháng cáo là admin không tham gia quyết định ban đầu. Quyết định kháng cáo là cuối cùng trên nền tảng.
- Kháng cáo thắng: strike bị thu hồi, asset được khôi phục (seller tự đăng bán lại), khoản giữ lại được trả bình thường, các đơn bị hoàn theo R7 quay về thời hạn khiếu nại bình thường.

## 8. Bằng chứng và quyền riêng tư
- Bằng chứng được quét mã độc, mã hoá khi lưu, và mỗi lần xem đều được ghi lại. Mặc định cả hai bên và staff đều xem được; staff có thể giới hạn với lý do ghi rõ.
- Lịch sử vụ việc được ghi thành chuỗi băm và neo lên blockchain; bản chứng minh công khai chỉ chứa mã băm và mô tả dạng mã, không chứa danh tính, nội dung bằng chứng hay tin nhắn.

## 9. Việc phải làm trước khi bỏ chữ "tạm"
- Rà soát pháp lý toàn văn (trách nhiệm khi quyết định tự động, trách nhiệm lưu trữ nội dung, Nghị định 13/2023 về dữ liệu cá nhân — spec 06 §11).
- Chốt các tham số `[GIẢ ĐỊNH]`.
- Phát hành bản thật thành `v1`, thêm vào `dispute.policy_versions` bằng một migration mới (không sửa bản này).
