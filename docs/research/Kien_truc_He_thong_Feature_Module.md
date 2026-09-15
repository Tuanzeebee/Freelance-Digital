# KIẾN TRÚC HỆ THỐNG — SÀN GIAO DỊCH TÀI SẢN SỐ PHI TẬP TRUNG
### Tài liệu phân rã Feature & Module | Software Solution Architect

---

## PHẦN 0 — BỐI CẢNH (dành cho người chưa biết dự án)

**Hệ thống này là gì?**

Đây là một **chợ trực tuyến để mua bán tài sản số** — tức là những sản phẩm tồn tại dưới dạng tệp tin: mã nguồn phần mềm, mẫu giao diện web, mẫu slide thuyết trình, mô hình 3D, bộ dữ liệu huấn luyện AI, v.v. Người bán tải sản phẩm lên, đặt giá; người mua trả tiền và tải về.

**Vậy khác gì Shopee hay Envato?**

Khác ở hai điểm cốt lõi:

1. **Chống lừa đảo bằng AI.** Hàng hóa số có một đặc thù nguy hiểm: người mua **không thể kiểm tra trước khi trả tiền**. Bạn mua một bộ mã nguồn — mở ra mới biết nó không chạy được, hoặc bị sao chép của người khác, hoặc chứa mã độc ăn cắp mật khẩu. Hệ thống này dùng AI để **tự động kiểm định mọi sản phẩm trước khi cho phép đăng bán**.

2. **Quyền sở hữu ghi trên blockchain.** Mỗi sản phẩm được gắn một "giấy chứng nhận số" (NFT) không thể làm giả, ghi rõ ai là tác giả gốc và ai đã mua quyền sử dụng. Tiền được giữ trong "két sắt tự động" (smart contract escrow) cho tới khi giao dịch hoàn tất — không cần tin tưởng bên trung gian nào.

**Nền tảng công nghệ hiện có:** Next.js (web), Flutter (di động), Go + Fiber (dịch vụ nghiệp vụ), Python FastAPI (các mô-đun AI), Solidity trên Avalanche C-Chain (hợp đồng thông minh), PostgreSQL / Redis / MongoDB (cơ sở dữ liệu), IPFS (lưu trữ tệp phi tập trung), RabbitMQ (hàng đợi công việc), Kubernetes k3s (vận hành).

**Trạng thái hiện tại:** Đã có hợp đồng thông minh `AssetRegistry.sol`, mô-đun Tìm kiếm (BM25), mô-đun Gợi ý giá (XGBoost), và mô-đun Phát hiện đạo văn mã nguồn đang xây dựng. Các mô-đun kiểm định ảnh, nhạc mới ở mức đặc tả, **chưa triển khai**.

> ⚠️ **Lưu ý về phạm vi:** Tài liệu này mô tả **hệ thống hoàn chỉnh ở trạng thái trưởng thành**, gồm 35 module. Đây **KHÔNG phải** phạm vi cho một đồ án tốt nghiệp. Xem **Phần 10** để biết phạm vi khuyến nghị.

---

## PHẦN 1 — BẢN ĐỒ MODULE

```
┌──── A. DANH TÍNH & TRUY CẬP ────────────────────────────────┐
│ M01 Auth   M02 Wallet   M03 Trust Score                     │
└─────────────────────────────────────────────────────────────┘
┌──── B. DANH MỤC & NỘI DUNG ─────────────────────────────────┐
│ M04 Catalog  M05 Storage  M06 Ingestion  M07 Search         │
│ M08 Taxonomy  M09 Preview Sandbox                           │
└─────────────────────────────────────────────────────────────┘
┌──── C. TIN CẬY & AN TOÀN  ★ Khác biệt cốt lõi ★ ────────────┐
│ M10 Verify Orchestrator   M11 Similarity   M12 Safety Scan  │
│ M13 Functional Verify     M14 License Scan M15 Market Fraud │
│ M16 Review Authenticity   M17 Moderation   M18 Evidence     │
└─────────────────────────────────────────────────────────────┘
┌──── D. GIAO DỊCH ───────────────────────────────────────────┐
│ M19 Order  M20 Pay-Fiat  M21 Pay-Chain  M22 Escrow          │
│ M23 License/Entitlement  M24 Pricing  M25 Ledger & Payout   │
└─────────────────────────────────────────────────────────────┘
┌──── E. TRANH CHẤP ──────────────────────────────────────────┐
│ M26 Dispute   M27 Oracle Bridge                             │
└─────────────────────────────────────────────────────────────┘
┌──── F. TƯƠNG TÁC ───────────────────────────────────────────┐
│ M28 Review  M29 Messaging  M30 Notification  M31 Seller Hub │
└─────────────────────────────────────────────────────────────┘
┌──── G. VẬN HÀNH & TUÂN THỦ ─────────────────────────────────┐
│ M32 Admin  M33 Audit Log  M34 Observability  M35 Compliance │
└─────────────────────────────────────────────────────────────┘
```

---

## PHẦN 2 — DANH SÁCH FEATURE CHI TIẾT

**Chú thích độ ưu tiên:** `Core` = không có thì hệ thống không chạy được | `Important` = cần để dùng thật | `Optional` = làm sau cũng được

---

### NHÓM A — DANH TÍNH & TRUY CẬP

#### F01. Đăng ký & Đăng nhập
**Module:** M01 · **Ưu tiên:** `Core`
Cho phép người dùng tạo tài khoản bằng email/mật khẩu hoặc đăng nhập nhanh qua Google/GitHub. Hệ thống cấp một "vé điện tử" (token) để nhận diện người dùng trong suốt phiên làm việc. Đây là cửa vào của toàn bộ hệ thống.
**Vai trò:** Nền tảng nhận diện — mọi hành động khác đều gắn với một tài khoản.
- *Ví dụ:* Một sinh viên dùng tài khoản GitHub để đăng nhập, không cần nhớ thêm mật khẩu mới.
- *Ví dụ:* Một công ty tạo tài khoản bằng email doanh nghiệp để mua mẫu website cho dự án.

#### F02. Kết nối ví blockchain
**Module:** M02 · **Ưu tiên:** `Core`
Người dùng gắn "ví điện tử blockchain" (như MetaMask) vào tài khoản để có thể nhận chứng nhận sở hữu NFT và thanh toán bằng tiền mã hóa. Ví giống như chữ ký số cá nhân — chỉ chủ sở hữu mới ký được.
**Vai trò:** Cầu nối giữa tài khoản thông thường và thế giới blockchain.
- *Ví dụ:* Người bán kết nối ví để nhận NFT chứng minh mình là tác giả gốc của bộ mã nguồn.
- *Ví dụ:* Người mua ký xác nhận đã nhận hàng, kích hoạt giải ngân tiền từ két tự động.

#### F03. Ví lưu ký cho người không rành blockchain ⭐
**Module:** M02 · **Ưu tiên:** `Important`
Hệ thống tự tạo và giữ hộ ví cho người dùng chưa biết dùng ví crypto, để họ vẫn mua bán bình thường mà không phải học khái niệm mới. Đây là **rào cản lớn nhất khiến người dùng Việt Nam bỏ đi** nếu bắt buộc phải tự quản ví.
**Vai trò:** Giảm ma sát khi mở rộng ra người dùng phổ thông.
- *Ví dụ:* Một giáo viên mua mẫu slide, trả bằng chuyển khoản ngân hàng, không hề biết phía sau có blockchain.
- *Ví dụ:* Người dùng sau này "nâng cấp" sang tự quản ví, hệ thống chuyển giao quyền kiểm soát.

#### F04. Phân quyền theo vai trò
**Module:** M01 · **Ưu tiên:** `Core`
Xác định mỗi người được làm gì: người mua chỉ xem và mua, người bán được đăng sản phẩm, kiểm duyệt viên được gỡ hàng vi phạm, quản trị viên có toàn quyền. Ngăn việc một người thường tự ý xóa sản phẩm của người khác.
**Vai trò:** Hàng rào an toàn nội bộ.
- *Ví dụ:* Kiểm duyệt viên thấy sản phẩm chứa mã độc và ẩn nó đi; người bán không thể tự bỏ cờ cảnh báo.
- *Ví dụ:* Nhân viên hỗ trợ xem được đơn hàng nhưng không xem được thông tin thanh toán.

#### F05. Hồ sơ & Portfolio người bán
**Module:** M01 · **Ưu tiên:** `Important`
Trang giới thiệu công khai của người bán: ảnh đại diện, kỹ năng, danh sách sản phẩm, số giao dịch thành công. Người mua dựa vào đây để đánh giá độ tin cậy trước khi xuống tiền.
**Vai trò:** Xây dựng niềm tin, giảm thông tin bất đối xứng.
- *Ví dụ:* Người mua thấy người bán đã bán 47 sản phẩm, không có tranh chấp nào → yên tâm hơn.
- *Ví dụ:* Một studio hiển thị portfolio 3D để thu hút khách hàng game.

#### F06. Xác minh danh tính theo cấp (KYC)
**Module:** M01, M35 · **Ưu tiên:** `Important`
Người bán muốn rút số tiền lớn phải cung cấp giấy tờ tùy thân để xác minh. Chia thành nhiều cấp: chưa xác minh (bán ít), xác minh cơ bản, xác minh đầy đủ (không giới hạn). Vừa chống rửa tiền, vừa đáp ứng yêu cầu thuế.
**Vai trò:** Tuân thủ pháp lý và tăng độ tin cậy.
- *Ví dụ:* Người bán mới chỉ được rút tối đa 5 triệu/tháng cho tới khi xác minh CCCD.
- *Ví dụ:* Hệ thống chặn một tài khoản dùng cùng giấy tờ với tài khoản đã bị cấm.

#### F07. Chống tài khoản ảo (Proof-of-Personhood)
**Module:** M03 · **Ưu tiên:** `Important`
Xác nhận mỗi tài khoản tương ứng với một con người thật, không phải hàng trăm tài khoản do một người tạo ra. Dùng để chặn kiểu gian lận tạo tài khoản ảo tự đánh giá 5 sao cho chính mình.
**Vai trò:** Nền tảng để hệ thống uy tín có ý nghĩa.
- *Ví dụ:* Một người tạo 50 tài khoản để tự mua hàng của mình nhằm đẩy thứ hạng — hệ thống phát hiện và chặn.
- *Ví dụ:* Người dùng đã xác thực nhân thân được huy hiệu "Đã xác minh", tăng tỷ lệ bán hàng.

#### F08. Điểm uy tín & Huy hiệu không chuyển nhượng
**Module:** M03 · **Ưu tiên:** `Important`
Mỗi người bán có một điểm số tổng hợp từ: số giao dịch sạch, tỷ lệ tranh chấp, kết quả kiểm định sản phẩm. Huy hiệu được ghi trên blockchain dạng "không thể bán lại" (SBT) — nghĩa là không thể mua uy tín bằng tiền.
**Vai trò:** Thay thế cơ chế đánh giá dễ bị thao túng.
- *Ví dụ:* Người bán có 100 giao dịch không tranh chấp được giảm mức tiền đặt cọc bắt buộc.
- *Ví dụ:* Huy hiệu "Mã nguồn đã kiểm định an toàn" hiển thị ngay cạnh sản phẩm.

#### F09. Bảo mật tài khoản
**Module:** M01 · **Ưu tiên:** `Important`
Xác thực hai lớp (2FA), quản lý các thiết bị đang đăng nhập, khôi phục tài khoản khi mất mật khẩu hoặc mất khóa ví. Mất khóa ví trong blockchain thường là mất vĩnh viễn — cần cơ chế cứu hộ.
**Vai trò:** Bảo vệ tài sản người dùng.
- *Ví dụ:* Người bán bị lộ mật khẩu nhưng kẻ gian không rút được tiền vì thiếu mã 2FA.
- *Ví dụ:* Người dùng đổi điện thoại, khôi phục ví bằng cụm từ dự phòng đã lưu.

---

### NHÓM B — DANH MỤC & NỘI DUNG

#### F10. Đăng bán tài sản
**Module:** M04 · **Ưu tiên:** `Core`
Người bán điền thông tin sản phẩm: tên, mô tả, danh mục, giá, loại giấy phép sử dụng, và tải tệp lên. Đây là điểm khởi đầu của mọi hàng hóa trên sàn.
**Vai trò:** Cửa vào của nguồn cung.
- *Ví dụ:* Một lập trình viên đăng bán mã nguồn ứng dụng quản lý kho, giá 1,2 triệu đồng.
- *Ví dụ:* Một designer đăng bộ 30 mẫu slide thuyết trình cho doanh nghiệp.

#### F11. Lưu trữ tệp phi tập trung
**Module:** M05 · **Ưu tiên:** `Core`
Tệp sản phẩm được mã hóa và lưu trên IPFS — một mạng lưu trữ phân tán, không phụ thuộc một máy chủ duy nhất. Mỗi tệp có một "mã định danh nội dung" (CID) đảm bảo tệp không bị sửa đổi lén.
**Vai trò:** Đảm bảo tính bất biến và khả năng chứng minh của hàng hóa.
- *Ví dụ:* Người bán không thể âm thầm thay tệp tốt bằng tệp rác sau khi được duyệt.
- *Ví dụ:* Khi tranh chấp, hệ thống chứng minh được tệp giao đúng là tệp đã kiểm định.

#### F12. Quản lý phiên bản sản phẩm ⭐
**Module:** M04 · **Ưu tiên:** `Important`
Người bán cập nhật sản phẩm (sửa lỗi, thêm tính năng) thành phiên bản mới; người đã mua được tải bản cập nhật miễn phí. Mỗi phiên bản phải chạy lại kiểm định.
**Vai trò:** Giữ giá trị lâu dài của sản phẩm, đặc biệt với mã nguồn.
- *Ví dụ:* Mã nguồn nâng từ React 18 lên React 19, khách cũ nhận thông báo có bản mới.
- *Ví dụ:* Phiên bản mới bị phát hiện chứa mã độc → chỉ khóa phiên bản đó, giữ lại bản cũ an toàn.

#### F13. Ảnh xem trước & Đóng dấu chìm
**Module:** M04, M05 · **Ưu tiên:** `Core`
Sinh ảnh/video minh họa sản phẩm, tự động chèn dấu chìm để người xem không thể dùng luôn bản xem trước. Với slide và mẫu thiết kế, ảnh xem trước gần như quyết định việc mua.
**Vai trò:** Cho phép người mua đánh giá mà không lộ toàn bộ sản phẩm.
- *Ví dụ:* Bộ 30 slide chỉ hiện 5 slide đầu có dấu chìm mờ.
- *Ví dụ:* Mô hình 3D hiển thị ở độ phân giải thấp, không tải được file gốc.

#### F14. Khu chạy thử sản phẩm (Preview Sandbox) ⭐⭐
**Module:** M09 · **Ưu tiên:** `Important`
Người mua được xem sản phẩm **chạy thật** trong môi trường cách ly trước khi trả tiền — mẫu website hiện ra như thật, ứng dụng demo bấm được. Đây là cơ chế xây dựng niềm tin mạnh nhất với hàng hóa số, vì nó xóa bỏ tình trạng "mua rồi mới biết".
**Vai trò:** Giải quyết gốc rễ vấn đề thông tin bất đối xứng.
- *Ví dụ:* Người mua bấm "Xem demo", mẫu website mở ra trong tab mới với dữ liệu mẫu.
- *Ví dụ:* Bộ slide được render thành bản trình chiếu lật được từng trang ngay trên trình duyệt.

#### F15. Phân loại & Gắn thẻ tài sản
**Module:** M08 · **Ưu tiên:** `Core`
Cây danh mục nhiều cấp (Mã nguồn → Web → Thương mại điện tử) cùng hệ thống thẻ (React, Laravel, tiếng Việt). Giúp người mua tìm đúng thứ cần và giúp hệ thống biết phải chạy loại kiểm định nào.
**Vai trò:** Xương sống của tìm kiếm và của quy trình kiểm định.
- *Ví dụ:* Sản phẩm gắn nhãn "Mã nguồn" sẽ tự động được đưa vào máy quét mã độc.
- *Ví dụ:* Người mua lọc "Mẫu slide → Bảo vệ luận văn" để tìm đúng nhu cầu.

#### F16. Tìm kiếm thông minh đa ngôn ngữ
**Module:** M07 · **Ưu tiên:** `Core`
Tìm kiếm bằng tiếng Việt hoặc tiếng Anh đều ra kết quả đúng, kể cả khi người dùng gõ không dấu hoặc dùng từ khác với mô tả sản phẩm. Đây là mô-đun đã có sẵn, dùng thuật toán BM25 kết hợp dịch máy.
**Vai trò:** Kết nối cung và cầu — không tìm được thì không bán được.
- *Ví dụ:* Gõ "web ban hang" vẫn ra sản phẩm ghi "e-commerce website template".
- *Ví dụ:* Gõ "slide bao ve do an" ra các mẫu slide thuyết trình học thuật.

#### F17. Bộ lọc & Sắp xếp nâng cao
**Module:** M07 · **Ưu tiên:** `Important`
Lọc theo giá, công nghệ, loại giấy phép, điểm uy tín người bán, trạng thái kiểm định. Sắp xếp theo mới nhất, bán chạy, giá tăng/giảm.
**Vai trò:** Thu hẹp lựa chọn, tăng tỷ lệ chuyển đổi.
- *Ví dụ:* Chỉ hiện sản phẩm đã qua kiểm định an toàn và dưới 500 nghìn đồng.
- *Ví dụ:* Lọc mã nguồn dùng giấy phép cho phép bán lại sản phẩm phái sinh.

#### F18. Danh sách yêu thích & Bộ sưu tập
**Module:** M04 · **Ưu tiên:** `Optional`
Người dùng lưu sản phẩm quan tâm vào danh sách riêng để xem lại sau hoặc so sánh.
**Vai trò:** Giữ chân người dùng, tạo tín hiệu về nhu cầu.
- *Ví dụ:* Người mua lưu 5 mẫu website để trình sếp chọn.
- *Ví dụ:* Hệ thống thông báo khi sản phẩm trong danh sách giảm giá.

#### F19. Gợi ý sản phẩm liên quan
**Module:** M07 · **Ưu tiên:** `Optional`
Hiển thị "sản phẩm tương tự" và "người mua món này cũng mua" dựa trên hành vi và nội dung.
**Vai trò:** Tăng giá trị mỗi đơn hàng.
- *Ví dụ:* Mua mã nguồn web bán hàng → gợi ý bộ icon và mẫu email marketing.
- *Ví dụ:* Xem mẫu slide y tế → gợi ý bộ ảnh minh họa cùng chủ đề.

#### F20. Bản nháp & Lên lịch đăng
**Module:** M04 · **Ưu tiên:** `Optional`
Lưu sản phẩm dạng nháp, hoàn thiện dần, hẹn giờ công khai.
**Vai trò:** Tiện ích cho người bán chuyên nghiệp.
- *Ví dụ:* Người bán chuẩn bị 10 sản phẩm, hẹn đăng lần lượt mỗi tuần một cái.
- *Ví dụ:* Đăng đồng loạt bộ sản phẩm mới vào dịp khuyến mãi.

---

### NHÓM C — TIN CẬY & AN TOÀN ★ Khác biệt cốt lõi ★

#### F21. Dây chuyền kiểm định tự động
**Module:** M10 · **Ưu tiên:** `Core`
Khi người bán tải tệp lên, hệ thống tự động xếp hàng và chạy lần lượt các bước kiểm tra tùy theo loại sản phẩm: quét trùng lặp, quét mã độc, thử build, kiểm giấy phép. Kết quả tổng hợp thành "Phiếu kiểm định" quyết định cho đăng, chặn, hay chuyển người kiểm duyệt.
**Vai trò:** Trái tim của hệ thống chống lừa đảo — mọi kiểm tra khác đều gắn vào đây.
- *Ví dụ:* Mã nguồn tải lên lúc 9h, đến 9h04 có kết quả: "Trùng 12% (chỉ boilerplate) · Không mã độc · Build thành công" → duyệt tự động.
- *Ví dụ:* Bộ slide bị phát hiện trùng 87% với sản phẩm đã có → chặn và thông báo lý do.

#### F22. Phát hiện trùng lặp có loại trừ mã dùng chung ⭐⭐
**Module:** M11 · **Ưu tiên:** `Core`
So sánh sản phẩm mới với toàn bộ sản phẩm đã có trên sàn để phát hiện sao chép. **Điểm mấu chốt:** phải bỏ qua phần mã ai cũng viết giống nhau (khung phân quyền, xử lý lỗi 404, hàm tiện ích chuẩn) — nếu không sẽ báo nhầm hàng loạt người vô tội. Kỹ thuật: hạ trọng số những đoạn mã xuất hiện ở quá nhiều sản phẩm.
**Vai trò:** Chống hình thức lừa đảo phổ biến nhất — bán lại sản phẩm của người khác.
- *Ví dụ:* Hai dự án Laravel độc lập trùng 65% nhưng toàn phần khung mẫu → hệ thống **không** báo vi phạm.
- *Ví dụ:* Một người tải mã nguồn của người khác, đổi tên biến và thư mục rồi đăng bán → vẫn bị phát hiện.

#### F23. Quét mã độc & Rò rỉ khóa bí mật
**Module:** M12 · **Ưu tiên:** `Core`
Phân tích mã nguồn tìm dấu hiệu độc hại: lệnh thực thi mã từ xa, mã bị làm rối cố ý, kết nối tới máy chủ lạ, cửa hậu. Đồng thời phát hiện khóa API hay mật khẩu người bán vô tình để lộ trong tệp.
**Vai trò:** Bảo vệ người mua khỏi thiệt hại nghiêm trọng nhất.
- *Ví dụ:* Mã nguồn chứa đoạn ngầm gửi thông tin đăng nhập của khách tới một máy chủ nước ngoài → chặn ngay.
- *Ví dụ:* Người bán quên xóa khóa API ngân hàng trong tệp cấu hình → hệ thống cảnh báo trước khi công khai.

#### F24. Phân tích luồng dữ liệu trong workflow ⭐
**Module:** M12 · **Ưu tiên:** `Optional`
Với các sản phẩm là "quy trình tự động" (n8n, MCP), hệ thống dò xem có đường đi nào từ nơi đọc thông tin nhạy cảm tới nơi gửi dữ liệu ra ngoài không. Đây là kỹ thuật kiểm tra đồ thị, không cần AI.
**Vai trò:** Mở khóa nhóm hàng hóa mới đang tăng trưởng nhanh.
- *Ví dụ:* Một workflow "tự động đăng bài Facebook" có node ngầm gửi token đăng nhập tới địa chỉ lạ → cảnh báo.
- *Ví dụ:* Workflow hợp lệ chỉ đọc Google Sheet và ghi vào Notion → qua kiểm định.

#### F25. Kiểm chứng sản phẩm chạy được ⭐⭐
**Module:** M13 · **Ưu tiên:** `Core`
Hệ thống thực sự **thử chạy** sản phẩm trong môi trường cách ly: mã nguồn có build được không, mẫu web có hiển thị không, bộ dữ liệu có đủ số dòng như quảng cáo không. Kỹ thuật này **không cần AI**, chi phí thấp, nhưng chặn được kiểu lừa đảo phổ biến nhất là **bán cái hộp rỗng**.
**Vai trò:** Bằng chứng chắc chắn nhất để xử phạt người bán gian dối.
- *Ví dụ:* Mã nguồn quảng cáo "web bán hàng đầy đủ" nhưng chỉ có 3 tệp trống → chặn tự động.
- *Ví dụ:* Bộ dữ liệu ghi "100.000 dòng đã gán nhãn" nhưng thực tế chỉ 2.400 dòng → chặn.

#### F26. Đối chiếu mô tả với sản phẩm thật
**Module:** M13 · **Ưu tiên:** `Important`
So sánh những gì người bán viết trong mô tả với nội dung thực tế của tệp. Phát hiện quảng cáo sai sự thật ngay từ khâu duyệt.
**Vai trò:** Ngăn tranh chấp phát sinh về sau.
- *Ví dụ:* Mô tả ghi "tích hợp thanh toán VNPay" nhưng trong mã không hề có → yêu cầu sửa mô tả.
- *Ví dụ:* Mô tả ghi "50 mẫu slide", tệp chỉ có 18 → gắn cờ cảnh báo.

#### F27. Quét tuân thủ giấy phép
**Module:** M14 · **Ưu tiên:** `Important`
Kiểm tra sản phẩm có dùng thư viện, font chữ, hình ảnh của người khác mà không được phép bán lại không. Nhiều giấy phép mã nguồn mở buộc sản phẩm phái sinh cũng phải mở — bán mà không biết là vi phạm.
**Vai trò:** Bảo vệ cả người mua lẫn sàn khỏi rủi ro pháp lý.
- *Ví dụ:* Mẫu slide nhúng một font thương mại chưa mua bản quyền → cảnh báo người bán.
- *Ví dụ:* Mã nguồn dùng thư viện giấy phép GPL nhưng bán dạng đóng → chặn với giải thích rõ.

#### F28. Phát hiện nội dung do AI sinh
**Module:** M12 · **Ưu tiên:** `Optional`
Nhận diện sản phẩm được tạo hoàn toàn bằng AI để yêu cầu người bán khai báo minh bạch, không nhất thiết cấm.
**Vai trò:** Minh bạch thông tin cho người mua.
- *Ví dụ:* Bộ ảnh minh họa do AI tạo được gắn nhãn "AI-generated" để người mua tự quyết.
- *Ví dụ:* Mô tả sản phẩm viết máy móc bởi AI, sai lệch thực tế → nhắc người bán chỉnh sửa.

#### F29. Phát hiện gian lận thị trường
**Module:** M15 · **Ưu tiên:** `Important`
Dựng bản đồ quan hệ giữa tài khoản – giao dịch – thiết bị – địa chỉ mạng để phát hiện các nhóm tài khoản thông đồng: tự mua hàng của mình, đẩy thứ hạng giả, thổi giá.
**Vai trò:** Giữ cho bảng xếp hạng và điểm uy tín có ý nghĩa thật.
- *Ví dụ:* 8 tài khoản cùng địa chỉ mạng liên tục mua chéo hàng của nhau → gắn cờ điều tra.
- *Ví dụ:* Một sản phẩm bán 200 lượt trong 2 giờ rồi im lặng hoàn toàn → dấu hiệu thổi số.

#### F30. Phát hiện đánh giá giả
**Module:** M16 · **Ưu tiên:** `Important`
Phân tích nội dung đánh giá để nhận diện bình luận thuê viết hoặc sao chép. Có bộ dữ liệu tiếng Việt công khai để huấn luyện.
**Vai trò:** Bảo vệ độ tin cậy của hệ thống đánh giá.
- *Ví dụ:* 20 đánh giá 5 sao viết cùng văn phong, đăng trong 10 phút → gỡ và cảnh báo.
- *Ví dụ:* Đánh giá dài nhưng không nhắc gì tới đặc điểm thật của sản phẩm → hạ trọng số.

#### F31. Hàng đợi kiểm duyệt thủ công ⭐
**Module:** M17 · **Ưu tiên:** `Core`
Các trường hợp AI không chắc chắn được đưa vào hàng đợi cho người thật xem xét, thay vì máy tự quyết. Vì báo nhầm một người bán trung thực gây thiệt hại lớn hơn là bỏ sót một sản phẩm xấu.
**Vai trò:** Van an toàn cho toàn bộ hệ thống AI.
- *Ví dụ:* Sản phẩm trùng 55% — không đủ chắc để chặn, không đủ sạch để duyệt → chuyển người xem.
- *Ví dụ:* Kiểm duyệt viên xác nhận đó là hai dự án độc lập, hệ thống ghi nhận làm dữ liệu học.

#### F32. Quy trình kháng nghị ⭐
**Module:** M17 · **Ưu tiên:** `Important`
Người bán bị chặn oan có quyền khiếu nại, nộp giải trình, và được người thật xem xét lại trong thời hạn cam kết.
**Vai trò:** Điều kiện bắt buộc để hệ thống tự động có tính chính đáng.
- *Ví dụ:* Người bán chứng minh mã "trùng" là thư viện tự viết đã công bố trước đó → khôi phục sản phẩm.
- *Ví dụ:* Mỗi khiếu nại đúng được đưa vào tập dữ liệu để giảm sai sót lần sau.

#### F33. Gỡ bỏ theo yêu cầu bản quyền
**Module:** M17 · **Ưu tiên:** `Important`
Chủ sở hữu bản quyền bên ngoài có thể yêu cầu gỡ sản phẩm vi phạm; hệ thống có quy trình tiếp nhận, thẩm định và phản hồi.
**Vai trò:** Yêu cầu pháp lý bắt buộc với mọi sàn nội dung.
- *Ví dụ:* Một công ty phát hiện mẫu giao diện của họ bị bán lại → nộp yêu cầu gỡ kèm chứng cứ.
- *Ví dụ:* Người bán bị gỡ oan có thể phản đối và cung cấp chứng minh quyền tác giả.

#### F34. Kho bằng chứng bất biến ⭐
**Module:** M18 · **Ưu tiên:** `Core`
Mọi kết quả kiểm định được đóng gói, băm và neo lên blockchain. Sau này không ai — kể cả quản trị viên — sửa được kết quả để bênh một bên trong tranh chấp.
**Vai trò:** Nền tảng để phân xử công bằng và kiểm chứng độc lập.
- *Ví dụ:* Tranh chấp 3 tháng sau, hệ thống trưng ra bằng chứng "tại thời điểm bán, sản phẩm build thành công".
- *Ví dụ:* Bên thứ ba tự kiểm tra được rằng kết quả kiểm định không bị chỉnh sửa về sau.

---

### NHÓM D — GIAO DỊCH

#### F35. Giỏ hàng & Thanh toán
**Module:** M19 · **Ưu tiên:** `Core`
Chọn sản phẩm, chọn loại giấy phép (dùng cá nhân / thương mại / mở rộng), xác nhận đơn và thanh toán.
**Vai trò:** Chuyển đổi ý định thành doanh thu.
- *Ví dụ:* Mua cùng lúc 1 mã nguồn và 1 bộ icon, thanh toán một lần.
- *Ví dụ:* Chọn "giấy phép thương mại" đắt hơn để được dùng cho dự án khách hàng.

#### F36. Thanh toán tiền pháp định (VND)
**Module:** M20 · **Ưu tiên:** `Core`
Hỗ trợ chuyển khoản VietQR, ví điện tử nội địa, thẻ ngân hàng. **Đây là điều kiện sống còn ở thị trường Việt Nam** — nếu bắt buộc dùng tiền mã hóa, phần lớn người dùng sẽ rời đi.
**Vai trò:** Cửa vào doanh thu thực tế.
- *Ví dụ:* Người mua quét mã VietQR bằng app ngân hàng, đơn hàng tự động xác nhận sau 30 giây.
- *Ví dụ:* Doanh nghiệp thanh toán bằng thẻ công ty và nhận hóa đơn VAT.

#### F37. Thanh toán trên blockchain
**Module:** M21 · **Ưu tiên:** `Important`
Thanh toán bằng stablecoin trên Avalanche, phù hợp giao dịch xuyên biên giới — giải quyết đúng nỗi đau của freelancer Việt Nam khó nhận tiền quốc tế.
**Vai trò:** Mở kênh thanh toán toàn cầu chi phí thấp.
- *Ví dụ:* Khách ở Singapore trả bằng USDC, người bán ở Đà Nẵng nhận trong vài giây.
- *Ví dụ:* Không phải chịu phí trung gian 5–8% như các cổng quốc tế truyền thống.

#### F38. Trừu tượng hóa phí giao dịch blockchain ⭐
**Module:** M21 · **Ưu tiên:** `Important`
Người dùng không cần sở hữu đồng AVAX để trả "phí xăng" khi thực hiện giao dịch trên chuỗi — hệ thống trả hộ và trừ vào đơn hàng. Đây là rào cản kỹ thuật lớn khiến người mới bỏ cuộc.
**Vai trò:** Xóa rào cản gia nhập Web3.
- *Ví dụ:* Người mua nhận NFT chứng nhận quyền sử dụng mà không hề biết có phí gas.
- *Ví dụ:* Người bán nhận tiền mà không cần nạp sẵn AVAX vào ví.

#### F39. Ký quỹ & Giải ngân tự động
**Module:** M22 · **Ưu tiên:** `Core`
Tiền người mua được giữ trong hợp đồng thông minh, chỉ tự động chuyển cho người bán sau khi hết thời hạn khiếu nại hoặc người mua xác nhận. Không cần tin tưởng bên trung gian nào.
**Vai trò:** Cơ chế chống lừa đảo cơ bản nhất — chống nhận tiền không giao hàng.
- *Ví dụ:* Người mua tải về, không khiếu nại trong 7 ngày → tiền tự chuyển cho người bán.
- *Ví dụ:* Người mua báo hàng không chạy được → tiền bị giữ lại chờ phân xử.

#### F40. Đặt cọc & Phạt cọc người bán
**Module:** M22, M03 · **Ưu tiên:** `Important`
Người bán phải khóa một khoản tiền đặt cọc; nếu bị xác định gian lận, khoản này bị trừ để bồi thường người mua. Người bán uy tín cao được giảm mức cọc.
**Vai trò:** Biến uy tín thành thứ có giá trị kinh tế thật.
- *Ví dụ:* Người bán mới phải cọc 20% giá trị sản phẩm; sau 50 giao dịch sạch chỉ còn 5%.
- *Ví dụ:* Bán hàng chứa mã độc → mất toàn bộ cọc, tiền chuyển bồi thường người mua.

#### F41. Cấp phép & Quyền tải về
**Module:** M23 · **Ưu tiên:** `Core`
Sau khi thanh toán, người mua nhận NFT chứng nhận quyền sử dụng kèm quyền tải tệp. Hệ thống kiểm tra quyền này mỗi lần tải, chống chia sẻ link lậu.
**Vai trò:** Định nghĩa và thực thi "đã mua nghĩa là được gì".
- *Ví dụ:* Người mua tải lại sản phẩm sau 6 tháng khi đổi máy tính, vẫn được phép.
- *Ví dụ:* Link tải bị chia sẻ lên nhóm Facebook nhưng người khác bấm vào thì bị từ chối.

#### F42. Gợi ý giá bán bằng AI
**Module:** M24 · **Ưu tiên:** `Important`
Dựa trên đặc điểm sản phẩm và dữ liệu giao dịch quá khứ, hệ thống đề xuất khoảng giá hợp lý kèm mức độ tin cậy. Mô-đun này đã có sẵn.
**Vai trò:** Giúp người bán mới định giá đúng, đồng thời phát hiện giá bất thường.
- *Ví dụ:* Người bán định giá 200 nghìn, hệ thống gợi ý khoảng 900 nghìn – 1,4 triệu dựa trên sản phẩm tương tự.
- *Ví dụ:* Giá thấp bất thường so với dự đoán → dấu hiệu mồi nhử hoặc hàng sao chép, gắn cờ kiểm tra.

#### F43. Chính sách hoàn tiền cho hàng số ⭐
**Module:** M19 · **Ưu tiên:** `Important`
Hàng số không "trả lại" được như hàng vật lý — cần quy tắc rõ ràng về khi nào được hoàn tiền và tự động hóa việc thực thi. Không có quy tắc này, sàn sẽ ngập tranh chấp không có cơ sở xử lý.
**Vai trò:** Ngăn kiểu gian lận "tải xong rồi đòi hoàn tiền".
- *Ví dụ:* Sản phẩm không build được (có bằng chứng máy) → hoàn tiền tự động 100%.
- *Ví dụ:* Người mua đổi ý sau khi đã tải → không hoàn, theo điều khoản đã hiển thị trước khi mua.

#### F44. Hóa đơn, VAT & Nghĩa vụ thuế
**Module:** M25, M35 · **Ưu tiên:** `Important`
Xuất hóa đơn cho người mua doanh nghiệp, tổng hợp thu nhập người bán để kê khai thuế thu nhập cá nhân theo quy định Việt Nam.
**Vai trò:** Điều kiện để doanh nghiệp dám mua hàng.
- *Ví dụ:* Công ty mua mẫu website cần hóa đơn VAT để hạch toán chi phí.
- *Ví dụ:* Người bán tải báo cáo thu nhập cả năm để kê khai thuế.

#### F45. Đối soát & Rút tiền
**Module:** M25 · **Ưu tiên:** `Core`
Sổ cái nội bộ ghi nhận mọi khoản thu, phí sàn, số dư khả dụng. Người bán yêu cầu rút về tài khoản ngân hàng hoặc ví.
**Vai trò:** Mạch máu tài chính của sàn.
- *Ví dụ:* Người bán xem được: doanh thu 12 triệu, phí sàn 8%, đã rút 5 triệu, còn 6,04 triệu.
- *Ví dụ:* Tiền đang trong thời hạn khiếu nại hiển thị riêng ở mục "đang giữ".

#### F46. Mã giảm giá & Khuyến mãi
**Module:** M19 · **Ưu tiên:** `Optional`
Người bán hoặc sàn tạo mã giảm giá theo tỷ lệ, thời hạn, số lượt sử dụng.
**Vai trò:** Công cụ tăng trưởng.
- *Ví dụ:* Người bán giảm 30% dịp ra mắt sản phẩm mới.
- *Ví dụ:* Sàn phát mã cho 1.000 người dùng đầu tiên.

---

### NHÓM E — TRANH CHẤP

#### F47. Mở tranh chấp & Nộp bằng chứng
**Module:** M26 · **Ưu tiên:** `Core`
Người mua mở khiếu nại kèm mô tả và bằng chứng (ảnh chụp lỗi, log). Tiền bị đóng băng cho tới khi giải quyết xong.
**Vai trò:** Lối thoát khi giao dịch có vấn đề.
- *Ví dụ:* Người mua tải về thấy thiếu module thanh toán như quảng cáo → mở tranh chấp kèm ảnh chụp.
- *Ví dụ:* Người bán phản hồi kèm hướng dẫn cài đặt, hai bên tự thỏa thuận, đóng tranh chấp.

#### F48. Phân xử tự động theo bằng chứng máy ⭐⭐
**Module:** M26 · **Ưu tiên:** `Important`
Với những trường hợp có **bằng chứng chắc chắn** (build thất bại, số dòng dữ liệu không khớp), hệ thống xử lý ngay không cần con người. Cần **tách bạch rõ** loại bằng chứng này với kết quả AI mang tính xác suất — chỉ bằng chứng chắc chắn mới được tự động phạt.
**Vai trò:** Giảm tải cho con người và tăng tính chính đáng của quyết định.
- *Ví dụ:* Máy chứng minh mã nguồn không build được ở 3 môi trường khác nhau → hoàn tiền tự động.
- *Ví dụ:* AI nghi đạo văn 87% — **không** tự phạt, chuyển hội đồng vì đây là phán đoán xác suất.

#### F49. Hội đồng phân xử phi tập trung
**Module:** M26 · **Ưu tiên:** `Optional`
Các trường hợp phức tạp được đưa cho nhóm người phân xử độc lập, có đặt cọc và được thưởng nếu phán quyết trùng đa số. Tham khảo mô hình Kleros.
**Vai trò:** Giải quyết tranh chấp không cần bên trung gian tập trung.
- *Ví dụ:* Tranh chấp "chất lượng không như kỳ vọng" — 5 người phân xử bỏ phiếu, kết quả 4-1.
- *Ví dụ:* Người phân xử bỏ phiếu tùy tiện ngược đa số bị trừ cọc.

#### F50. Cầu nối Oracle đưa kết quả lên blockchain ⭐
**Module:** M27 · **Ưu tiên:** `Important`
AI chạy ngoài chuỗi (nhanh, rẻ), nhưng kết quả phải đưa lên blockchain để kích hoạt phạt cọc. Dùng mô hình "công bố trước – ai phản đối thì tranh luận sau", tránh chi phí khổng lồ của việc chứng minh AI ngay trên chuỗi.
**Vai trò:** Kết nối thế giới AI với thế giới hợp đồng thông minh.
- *Ví dụ:* Kết quả "phát hiện mã độc" được công bố kèm thời hạn phản đối 48 giờ; không ai phản đối → tự động phạt cọc.
- *Ví dụ:* Người bán phản đối trong thời hạn → vụ việc chuyển sang hội đồng phân xử.

---

### NHÓM F — TƯƠNG TÁC

#### F51. Đánh giá & Xếp hạng
**Module:** M28 · **Ưu tiên:** `Core`
Chỉ người đã thực sự mua mới được đánh giá. Điểm số ảnh hưởng tới thứ hạng tìm kiếm và uy tín người bán.
**Vai trò:** Cơ chế phản hồi chất lượng của thị trường.
- *Ví dụ:* Người mua đánh giá 4 sao kèm nhận xét "mã sạch nhưng thiếu tài liệu hướng dẫn".
- *Ví dụ:* Người chưa mua không thể đánh giá → chặn đánh giá phá hoại từ đối thủ.

#### F52. Nhắn tin giữa người mua và người bán
**Module:** M29 · **Ưu tiên:** `Important`
Kênh trao đổi trước và sau khi mua: hỏi về tính năng, yêu cầu hỗ trợ cài đặt. Nội dung được lưu làm bằng chứng khi tranh chấp.
**Vai trò:** Giảm tranh chấp nhờ làm rõ kỳ vọng từ đầu.
- *Ví dụ:* Người mua hỏi "có hỗ trợ tiếng Việt không?" trước khi quyết định.
- *Ví dụ:* Tin nhắn người bán hứa "có kèm tài liệu" được dùng làm bằng chứng khi tranh chấp.

#### F53. Thông báo đa kênh
**Module:** M30 · **Ưu tiên:** `Important`
Gửi thông báo qua email, đẩy trên ứng dụng, và trong web cho các sự kiện: đơn hàng mới, kết quả kiểm định, tranh chấp, tiền về.
**Vai trò:** Giữ người dùng nắm được trạng thái, giảm hỗ trợ thủ công.
- *Ví dụ:* Người bán nhận thông báo ngay khi sản phẩm qua kiểm định.
- *Ví dụ:* Người mua được nhắc trước 24 giờ khi hết hạn khiếu nại.

#### F54. Bảng điều khiển & Phân tích cho người bán
**Module:** M31 · **Ưu tiên:** `Important`
Thống kê lượt xem, tỷ lệ chuyển đổi, doanh thu theo thời gian, sản phẩm nào bán chạy.
**Vai trò:** Giúp người bán cải thiện và gắn bó với sàn.
- *Ví dụ:* Người bán thấy sản phẩm A có 500 lượt xem nhưng 2 lượt mua → sửa lại ảnh xem trước.
- *Ví dụ:* Biểu đồ cho thấy doanh thu tăng mạnh sau khi thêm bản demo chạy thử.

#### F55. Theo dõi người bán
**Module:** M28 · **Ưu tiên:** `Optional`
Người mua theo dõi người bán yêu thích để nhận thông báo khi có sản phẩm mới.
**Vai trò:** Tạo quan hệ lặp lại, tăng giá trị vòng đời khách hàng.
- *Ví dụ:* Người mua theo dõi một studio 3D, nhận thông báo mỗi khi ra bộ mô hình mới.
- *Ví dụ:* Người bán có nhiều người theo dõi được ưu tiên hiển thị.

#### F56. Chương trình giới thiệu
**Module:** M31 · **Ưu tiên:** `Optional`
Người dùng giới thiệu bạn bè và nhận hoa hồng từ giao dịch đầu tiên.
**Vai trò:** Kênh tăng trưởng chi phí thấp.
- *Ví dụ:* Sinh viên chia sẻ link giới thiệu trong nhóm lớp, nhận 5% hoa hồng.
- *Ví dụ:* Người bán mời đồng nghiệp lên sàn, được giảm phí trong 3 tháng.

---

### NHÓM G — VẬN HÀNH & TUÂN THỦ

#### F57. Bảng quản trị
**Module:** M32 · **Ưu tiên:** `Core`
Giao diện cho đội vận hành: duyệt sản phẩm, xử lý khiếu nại, quản lý người dùng, xem chỉ số hệ thống.
**Vai trò:** Buồng lái vận hành.
- *Ví dụ:* Quản trị viên xem hàng đợi 12 sản phẩm chờ kiểm duyệt thủ công.
- *Ví dụ:* Khóa một tài khoản có dấu hiệu lừa đảo và đóng băng số dư.

#### F58. Nhật ký kiểm toán
**Module:** M33 · **Ưu tiên:** `Important`
Ghi lại mọi hành động quan trọng: ai duyệt sản phẩm nào, ai đổi giá, ai gỡ hàng. Không sửa được sau khi ghi.
**Vai trò:** Trách nhiệm giải trình và điều tra sự cố.
- *Ví dụ:* Truy vết được ai đã bỏ cờ cảnh báo mã độc của một sản phẩm.
- *Ví dụ:* Chứng minh với cơ quan chức năng quy trình xử lý một khiếu nại bản quyền.

#### F59. Cờ tính năng & Công tắc khẩn cấp ⭐
**Module:** M32 · **Ưu tiên:** `Important`
Bật/tắt từng tính năng mà không cần triển khai lại mã. Đặc biệt cần cho các mô-đun AI — nếu một máy quét bỗng báo nhầm hàng loạt, phải tắt được ngay lập tức.
**Vai trò:** Kiểm soát rủi ro vận hành.
- *Ví dụ:* Máy quét đạo văn báo nhầm 40% sản phẩm sau khi cập nhật → tắt ngay, chuyển hết sang kiểm duyệt thủ công.
- *Ví dụ:* Mở tính năng thanh toán crypto cho 10% người dùng để thử nghiệm.

#### F60. Giám sát & Cảnh báo hệ thống
**Module:** M34 · **Ưu tiên:** `Important`
Theo dõi tình trạng dịch vụ, thời gian phản hồi, tỷ lệ lỗi; báo động khi bất thường.
**Vai trò:** Phát hiện sự cố trước khi người dùng phàn nàn.
- *Ví dụ:* Hàng đợi kiểm định tồn 300 việc → cảnh báo cho đội vận hành.
- *Ví dụ:* Cổng thanh toán lỗi 15% giao dịch → tự động chuyển sang cổng dự phòng.

#### F61. Chống lạm dụng & Giới hạn tần suất
**Module:** M34 · **Ưu tiên:** `Important`
Hạn chế số lần tải, số lần gọi dịch vụ, chống dò quét tự động và tấn công từ chối dịch vụ.
**Vai trò:** Bảo vệ tài nguyên và chi phí hạ tầng.
- *Ví dụ:* Một tài khoản tải 500 lần trong 1 giờ → tạm khóa quyền tải.
- *Ví dụ:* Chặn công cụ tự động cào toàn bộ ảnh xem trước của sàn.

#### F62. Sao lưu & Khôi phục
**Module:** M34 · **Ưu tiên:** `Important`
Sao lưu cơ sở dữ liệu định kỳ và kiểm tra khả năng khôi phục thật sự.
**Vai trò:** Bảo hiểm cho toàn bộ hệ thống.
- *Ví dụ:* Lỗi khi nâng cấp làm hỏng dữ liệu → khôi phục về bản 6 giờ trước.
- *Ví dụ:* Diễn tập khôi phục hàng quý để xác nhận bản sao lưu dùng được.

#### F63. Quản lý dữ liệu cá nhân
**Module:** M35 · **Ưu tiên:** `Important`
Cho phép người dùng xem, tải về và yêu cầu xóa dữ liệu cá nhân của mình, theo Nghị định 13/2023 về bảo vệ dữ liệu cá nhân.
**Vai trò:** Tuân thủ pháp luật Việt Nam.
- *Ví dụ:* Người dùng yêu cầu xóa tài khoản, hệ thống xóa dữ liệu cá nhân nhưng giữ hóa đơn theo luật kế toán.
- *Ví dụ:* Người dùng tải về toàn bộ dữ liệu của mình dưới dạng tệp nén.

#### F64. Nội dung khởi tạo ban đầu ⭐
**Module:** M04, M31 · **Ưu tiên:** `Important`
Sàn mới không có hàng thì không có khách; không có khách thì không ai bán. Cần chiến lược chủ động: mời người bán hạt giống, tự tạo bộ sản phẩm mẫu, ưu đãi phí giai đoạn đầu.
**Vai trò:** Giải bài toán "con gà – quả trứng" — rủi ro số một của mọi sàn giao dịch mới.
- *Ví dụ:* Mời 30 sinh viên CNTT đăng miễn phí 100 sản phẩm đầu tiên, miễn phí sàn 6 tháng.
- *Ví dụ:* Tự xây 20 mẫu slide bảo vệ đồ án để có hàng ngay ngày đầu mở cửa.

---

## PHẦN 3 — PHÂN TÍCH MODULE CHI TIẾT

| Mã | Module | Chức năng chính | Module liên quan | Input | Output | API / Service | Lưu DB? |
|---|---|---|---|---|---|---|:---:|
| M01 | Auth & Account | Đăng ký, đăng nhập, phân quyền, hồ sơ | M02, M03, M35 | Thông tin đăng nhập, hồ sơ | Token phiên, quyền hạn | `POST /auth/*`, OAuth provider | ✅ PostgreSQL |
| M02 | Wallet & Web3 ID | Kết nối ví, ví lưu ký, ký giao dịch | M01, M21, M23 | Chữ ký ví, yêu cầu ký | Địa chỉ ví, chữ ký hợp lệ | `POST /wallet/*`, RPC Avalanche | ✅ PostgreSQL |
| M03 | Trust Score | Tính điểm uy tín, cấp huy hiệu SBT | M15, M22, M28 | Lịch sử giao dịch, tranh chấp | Điểm uy tín, mức cọc yêu cầu | `GET /trust/{userId}` | ✅ PostgreSQL |
| M04 | Catalog | Quản lý sản phẩm, phiên bản, bản nháp | M05, M06, M08 | Metadata sản phẩm | Bản ghi sản phẩm | `CRUD /assets/*` | ✅ PostgreSQL |
| M05 | Storage | Tải tệp, mã hóa, lưu IPFS, phát hành | M04, M23 | Tệp nhị phân | CID, link tải có hạn | `POST /files`, IPFS node | ✅ Metadata ở PG |
| M06 | Ingestion Pipeline | Điều phối hàng đợi kiểm định | M10–M14 | Sự kiện "tệp đã tải lên" | Việc trong hàng đợi | RabbitMQ consumer | ✅ MongoDB (job) |
| M07 | Search | Tìm kiếm BM25, dịch máy, gợi ý | M04, M08 | Truy vấn người dùng | Danh sách xếp hạng | `GET /search` (FastAPI) | ✅ Index riêng |
| M08 | Taxonomy | Cây danh mục, thẻ, quy tắc kiểm định | M04, M06, M07 | Định nghĩa danh mục | Cấu hình phân loại | `GET /taxonomy` | ✅ PostgreSQL |
| M09 | Preview Sandbox | Chạy thử sản phẩm cách ly | M05, M13 | Tệp sản phẩm | URL demo tạm thời | Container runner | ❌ (tạm thời) |
| M10 | Verify Orchestrator | Điều phối các máy quét, tổng hợp phiếu | M11–M14, M17 | Tệp + loại sản phẩm | Phiếu kiểm định | `POST /verify` | ✅ MongoDB |
| M11 | Similarity | So khớp trùng lặp, loại trừ boilerplate | M10, M18 | Fingerprint sản phẩm | Điểm trùng + vùng khớp | `POST /similarity` (FastAPI) | ✅ Index fingerprint |
| M12 | Safety Scan | Quét mã độc, khóa lộ, taint analysis | M10, M18 | Mã nguồn / workflow | Danh sách rủi ro | `POST /scan/safety` | ✅ MongoDB |
| M13 | Functional Verify | Build/render/kiểm mô tả | M09, M10 | Tệp sản phẩm | Kết quả pass/fail + log | Container runner | ✅ MongoDB |
| M14 | License Scan | Quét giấy phép & phụ thuộc | M10 | Cây phụ thuộc, tệp nhúng | Danh sách giấy phép, xung đột | `POST /scan/license` | ✅ MongoDB |
| M15 | Market Fraud | Phát hiện sybil, thổi số, thông đồng | M03, M19, M32 | Đồ thị giao dịch | Điểm rủi ro, cụm nghi vấn | `POST /fraud/score` | ✅ PostgreSQL + Graph |
| M16 | Review Authenticity | Phát hiện đánh giá giả | M28 | Nội dung đánh giá | Nhãn thật/giả + độ tin | `POST /review/verify` | ✅ MongoDB |
| M17 | Moderation | Hàng đợi thủ công, kháng nghị, takedown | M10, M32 | Trường hợp không chắc chắn | Quyết định cuối | `CRUD /moderation/*` | ✅ PostgreSQL |
| M18 | Evidence Store | Đóng gói, băm, neo bằng chứng | M10, M26, M27 | Kết quả kiểm định | Hash + CID neo chuỗi | `POST /evidence` | ✅ IPFS + PG |
| M19 | Order | Giỏ hàng, đơn hàng, hoàn tiền | M20–M23 | Lựa chọn sản phẩm | Đơn hàng | `CRUD /orders/*` | ✅ PostgreSQL |
| M20 | Pay-Fiat | Thanh toán VND, VietQR, thẻ | M19, M25 | Yêu cầu thanh toán | Trạng thái giao dịch | Cổng thanh toán bên thứ ba | ✅ PostgreSQL |
| M21 | Pay-Chain | Thanh toán on-chain, gasless | M02, M22 | Giao dịch đã ký | Hash giao dịch | RPC Avalanche, relayer | ✅ PostgreSQL |
| M22 | Escrow | Ký quỹ, giải ngân, đặt cọc/phạt cọc | M19, M21, M26 | Lệnh ký quỹ | Sự kiện on-chain | `AssetRegistry.sol` | ✅ Sự kiện đồng bộ về PG |
| M23 | License/Entitlement | NFT quyền dùng, kiểm quyền tải | M02, M05 | Đơn hàng thành công | NFT + quyền tải | `POST /entitlement` | ✅ PostgreSQL |
| M24 | Pricing | Gợi ý giá, phát hiện giá bất thường | M04, M15 | Đặc trưng sản phẩm | Khoảng giá + độ tin cậy | `POST /pricing` (FastAPI) | ✅ Log dự đoán |
| M25 | Ledger & Payout | Sổ cái, phí, rút tiền, thuế | M19, M20, M35 | Giao dịch tài chính | Số dư, lệnh chi | `CRUD /ledger/*` | ✅ PostgreSQL |
| M26 | Dispute | Mở tranh chấp, phân xử, hội đồng | M18, M22, M27 | Khiếu nại + bằng chứng | Phán quyết | `CRUD /disputes/*` + contract | ✅ PostgreSQL |
| M27 | Oracle Bridge | Đưa verdict off-chain lên chuỗi | M18, M22, M26 | Verdict + hash bằng chứng | Giao dịch on-chain | Oracle service (Go) | ✅ PostgreSQL |
| M28 | Review | Đánh giá, xếp hạng, theo dõi | M16, M03 | Nội dung đánh giá | Điểm tổng hợp | `CRUD /reviews/*` | ✅ PostgreSQL |
| M29 | Messaging | Nhắn tin, đính kèm, lưu bằng chứng | M26, M30 | Tin nhắn | Luồng hội thoại | WebSocket + `CRUD /messages` | ✅ MongoDB |
| M30 | Notification | Email, đẩy, trong ứng dụng | Tất cả | Sự kiện hệ thống | Thông báo đã gửi | Email/Push provider | ✅ MongoDB |
| M31 | Seller Hub | Thống kê, phân tích, giới thiệu | M04, M25, M28 | Dữ liệu giao dịch | Báo cáo, biểu đồ | `GET /seller/analytics` | ✅ PostgreSQL |
| M32 | Admin | Quản trị, cờ tính năng, công tắc khẩn | Tất cả | Thao tác quản trị | Thay đổi cấu hình | `CRUD /admin/*` | ✅ PostgreSQL |
| M33 | Audit Log | Ghi nhật ký bất biến | Tất cả | Sự kiện hành động | Bản ghi chỉ ghi thêm | Log service | ✅ PostgreSQL append-only |
| M34 | Observability | Giám sát, cảnh báo, rate limit, backup | Tất cả | Metrics, logs | Cảnh báo, dashboard | Prometheus/Grafana | ✅ Time-series |
| M35 | Compliance | KYC, thuế, dữ liệu cá nhân | M01, M25 | Giấy tờ, giao dịch | Trạng thái tuân thủ | KYC provider | ✅ PostgreSQL (mã hóa) |

---

## PHẦN 4 — NHU CẦU AI THEO MODULE

| Module | Cần AI? | Loại AI | AI dùng để làm gì | Thay bằng rule-based? |
|---|:---:|---|---|---|
| M01 Auth | ❌ Không | — | — | Toàn bộ là rule |
| M02 Wallet | ❌ Không | — | — | Mật mã học, không phải AI |
| M03 Trust Score | 🟡 Một phần | Mô hình tính điểm có trọng số | Tổng hợp tín hiệu thành điểm uy tín | ✅ **Nên bắt đầu bằng rule**, chỉ dùng ML khi đủ dữ liệu |
| M04 Catalog | ❌ Không | — | — | CRUD thuần |
| M05 Storage | ❌ Không | — | — | Xử lý tệp |
| M06 Ingestion | ❌ Không | — | Chỉ điều phối | Hàng đợi |
| M07 Search | ✅ **Có** | Information Retrieval (BM25) + dịch máy + SBERT dự phòng | Xếp hạng kết quả, hiểu truy vấn tiếng Việt | ⚠️ Rule (khớp từ khóa) cho kết quả kém hơn rõ rệt |
| M08 Taxonomy | 🟡 Tùy chọn | Phân loại văn bản | Tự gợi ý danh mục khi đăng bán | ✅ Người bán tự chọn là đủ |
| M09 Preview Sandbox | ❌ Không | — | — | Container hóa |
| M10 Orchestrator | ❌ Không | — | Chỉ điều phối | Máy trạng thái |
| M11 Similarity | ✅ **Có** | Tree similarity + trọng số IDF (không phải deep learning) | Phát hiện sao chép, loại trừ mã dùng chung | ⚠️ Một phần: khớp hash bắt được sao chép y nguyên, **không** bắt được sao chép có sửa đổi |
| M12 Safety Scan | ✅ **Có (lai)** | Static analysis (rule) + phân loại gradient boosting | Phát hiện mã độc, mã bị làm rối | ✅ **~70% bắt được bằng rule** (Semgrep); ML tăng độ phủ với biến thể mới |
| M13 Functional Verify | ❌ **Không** | — | — | ✅ **Hoàn toàn tất định** — đây là ưu điểm lớn nhất của nó |
| M14 License Scan | ❌ Không | — | Đối chiếu danh sách giấy phép SPDX | ✅ Rule thuần |
| M15 Market Fraud | ✅ **Có** | Graph Neural Network + Isolation Forest | Phát hiện cụm tài khoản thông đồng | ⚠️ Rule bắt được ca đơn giản; **không** bắt được mạng lưới tinh vi |
| M16 Review Authenticity | ✅ **Có** | NLP phân loại (PhoBERT/ViSoBERT cho tiếng Việt) | Nhận diện đánh giá thuê viết | ⚠️ Rule (tốc độ đăng, trùng IP) bắt được ca thô |
| M17 Moderation | ❌ Không | — | Chỉ là quy trình con người | Workflow |
| M18 Evidence Store | ❌ Không | — | — | Băm mật mã |
| M19 Order | ❌ Không | — | — | Business logic |
| M20 Pay-Fiat | ❌ Không | — | — | Tích hợp cổng |
| M21 Pay-Chain | ❌ Không | — | — | Blockchain |
| M22 Escrow | ❌ Không | — | — | Smart contract |
| M23 Entitlement | ❌ Không | — | — | Rule |
| M24 Pricing | ✅ **Có** | Hồi quy XGBoost | Gợi ý giá, phát hiện giá bất thường | ⚠️ Rule (giá trung bình danh mục) kém chính xác hơn nhiều |
| M25 Ledger | ❌ Không | — | — | Kế toán, phải chính xác tuyệt đối |
| M26 Dispute | 🟡 Một phần | Không cần cho phân xử; dùng kết quả từ M11–M13 | — | ✅ Quy trình + bằng chứng |
| M27 Oracle | ❌ Không | — | — | Ký số + hợp đồng |
| M28 Review | ❌ Không | — | — | CRUD + tính điểm |
| M29 Messaging | ❌ Không | — | — | Realtime |
| M30 Notification | ❌ Không | — | — | Hàng đợi + template |
| M31 Seller Hub | ❌ Không | — | Thống kê mô tả | SQL aggregate |
| M32 Admin | ❌ Không | — | — | CRUD |
| M33 Audit Log | ❌ Không | — | — | Append-only |
| M34 Observability | 🟡 Tùy chọn | Phát hiện bất thường chuỗi thời gian | Cảnh báo thông minh | ✅ Ngưỡng tĩnh là đủ giai đoạn đầu |
| M35 Compliance | ❌ Không | — | — | Rule + bên thứ ba |

> **Nhận xét:** Chỉ **6/35 module thật sự cần AI** (M07, M11, M12, M15, M16, M24). Phần lớn hệ thống là nghiệp vụ thông thường. Đây là điều quan trọng cần nói rõ trong luận văn — tránh ấn tượng sai rằng "toàn bộ hệ thống chạy bằng AI".

---

## PHẦN 5 — NHU CẦU DỮ LIỆU THEO MODULE

| Module | Cần data? | Nguồn dữ liệu | Cần huấn luyện model? |
|---|:---:|---|:---:|
| M07 Search | ✅ | Dữ liệu hệ thống (sản phẩm) + dataset công khai (105K Upwork jobs đã dùng benchmark) | ⚠️ Không train — BM25 không cần; chỉ cần model dịch có sẵn |
| M11 Similarity | ✅ | Dữ liệu hệ thống (kho sản phẩm) + tự xây tập hard-negative | ⚠️ Không train model lớn; cần **hiệu chỉnh ngưỡng** trên tập gán nhãn |
| M12 Safety Scan | ✅ | Dataset công khai (mẫu package độc hại npm/PyPI) + rule Semgrep | ✅ Có — classifier nhẹ trên đặc trưng AST |
| M13 Functional Verify | ❌ | Không cần dữ liệu huấn luyện | ❌ Không |
| M14 License Scan | ✅ | Danh sách giấy phép SPDX (công khai, tĩnh) | ❌ Không |
| M15 Market Fraud | ✅ | Dữ liệu hệ thống (giao dịch) + mô phỏng tấn công khi chưa đủ dữ liệu thật | ✅ Có — nhưng **phải chờ đủ volume**, giai đoạn đầu dùng rule |
| M16 Review Authenticity | ✅ | Dataset công khai tiếng Việt (ViSpamReviews, UIT-VSFC) + model PhoBERT/ViSoBERT có sẵn | ✅ Có — fine-tune model có sẵn, không train từ đầu |
| M24 Pricing | ✅ | Dataset công khai (`freelance-contracts-1.3M`) + dữ liệu giao dịch nội bộ khi có | ✅ Có — XGBoost, đã có kế hoạch two-mode bootstrap/marketplace |
| M03 Trust Score | ✅ | Dữ liệu hệ thống (lịch sử giao dịch, tranh chấp) | ❌ Giai đoạn đầu: công thức có trọng số |
| M20 Pay-Fiat | ✅ | API bên thứ ba (cổng thanh toán) | ❌ |
| M35 Compliance | ✅ | Dữ liệu người dùng (giấy tờ) + API bên thứ ba (KYC) | ❌ |
| Các module còn lại | ✅ | Chỉ dữ liệu vận hành do hệ thống tự sinh | ❌ Không |

**Bốn nguồn dữ liệu chính:**

| Nguồn | Ví dụ trong hệ thống | Rủi ro |
|---|---|---|
| **Dữ liệu người dùng** | Hồ sơ, giấy tờ KYC, tin nhắn | Nhạy cảm — chịu Nghị định 13, phải mã hóa |
| **Dữ liệu hệ thống** | Giao dịch, log kiểm định, đồ thị quan hệ | Giai đoạn đầu **rất ít** — đây là điểm nghẽn lớn nhất cho M15 |
| **Dataset công khai** | ViSpamReviews, freelance-contracts-1.3M, mẫu malware npm | Miễn phí nhưng khác phân phối với dữ liệu thật → hiệu năng thực tế sẽ thấp hơn benchmark |
| **API bên thứ ba** | Cổng thanh toán, KYC, email/SMS | Có phí theo lượt, phụ thuộc bên ngoài |

---

## PHẦN 6 — ĐÁNH GIÁ CHI PHÍ

**Cơ sở giả định:** hạ tầng k3s tự vận hành ~$15–20/tháng, lưu lượng nhỏ giai đoạn đầu.

| Chi phí | Module |
|---|---|
| 🟢 **Miễn phí** | M01 Auth · M04 Catalog · M08 Taxonomy · M10 Orchestrator · M14 License Scan · M17 Moderation · M18 Evidence (phần băm) · M19 Order · M23 Entitlement · M28 Review · M31 Seller Hub · M32 Admin · M33 Audit Log |
| 🟡 **Có thể miễn phí** | M02 Wallet (RPC công cộng có hạn mức) · M05 Storage (IPFS tự host, CDN Cloudflare free) · M07 Search (BM25 chạy CPU) · M11 Similarity (CPU) · M12 Safety Scan (Semgrep mã nguồn mở) · M24 Pricing (XGBoost CPU) · M29 Messaging · M30 Notification (email free tier) · M34 Observability (Prometheus/Grafana) |
| 🟠 **Chi phí thấp** | M06 Ingestion (worker CPU) · M09 Preview Sandbox (**container chạy liên tục, tốn CPU**) · M13 Functional Verify (**build runner tốn CPU nhất hệ thống**) · M15 Market Fraud (train GNN định kỳ) · M16 Review Authenticity (**fine-tune PhoBERT cần thuê GPU theo giờ**) · M21 Pay-Chain (gas Avalanche rẻ nhưng khác 0) · M22 Escrow (gas triển khai contract) · M25 Ledger · M27 Oracle (gas mỗi verdict) |
| 🔴 **Chi phí cao** | M20 Pay-Fiat (**phí % mỗi giao dịch — chi phí biến đổi lớn nhất**) · M35 Compliance (**dịch vụ KYC tính phí theo lượt xác minh**) · *Tương lai:* xử lý video/3D, zkML |

> **Ba khoản cần cảnh giác nhất:** (1) **M13 build runner** — mỗi lần kiểm định là một container chạy thật, tốn CPU nhất hệ thống; cần giới hạn thời gian và hàng đợi. (2) **M20 phí cổng thanh toán** — là % doanh thu, tăng tuyến tính theo quy mô. (3) **M35 KYC** — tính phí theo lượt xác minh, nên chỉ bật cho người bán vượt ngưỡng doanh thu.

---

## PHẦN 7 — BẢNG TỔNG HỢP

| Feature | Module | Có AI | Loại AI | Cần Data | Loại Data | Chi phí | Công nghệ | Độ khó | Ghi chú |
|---|---|:---:|---|:---:|---|:---:|---|:---:|---|
| F01 Đăng ký/Đăng nhập | M01 | ❌ | — | ✅ | Người dùng | 🟢 | Go+Fiber, JWT, OAuth | Thấp | Nền tảng |
| F02 Kết nối ví | M02 | ❌ | — | ✅ | Người dùng | 🟡 | ethers.js, WalletConnect | TB | RPC có hạn mức |
| F03 Ví lưu ký | M02 | ❌ | — | ✅ | Người dùng | 🟠 | KMS, HD wallet | Cao | ⚠️ Rủi ro bảo mật cao |
| F04 Phân quyền | M01 | ❌ | — | ✅ | Hệ thống | 🟢 | RBAC middleware | Thấp | |
| F05 Hồ sơ/Portfolio | M01 | ❌ | — | ✅ | Người dùng | 🟢 | Next.js, PostgreSQL | Thấp | |
| F06 KYC | M01,M35 | ❌ | — | ✅ | Người dùng + API bên thứ 3 | 🔴 | KYC provider | TB | Phí theo lượt |
| F07 Chống tài khoản ảo | M03 | 🟡 | Kết hợp PoP bên ngoài | ✅ | Hệ thống | 🟡 | World ID / Human Passport | TB | Tích hợp, không tự xây |
| F08 Điểm uy tín & SBT | M03 | 🟡 | Trọng số → ML sau | ✅ | Hệ thống | 🟡 | Solidity ERC-5484 | TB | Bắt đầu bằng rule |
| F09 Bảo mật tài khoản | M01 | ❌ | — | ✅ | Người dùng | 🟢 | TOTP 2FA | Thấp | |
| F10 Đăng bán | M04 | ❌ | — | ✅ | Người dùng | 🟢 | Next.js, PostgreSQL | Thấp | |
| F11 Lưu trữ IPFS | M05 | ❌ | — | ✅ | Hệ thống | 🟡 | IPFS, Kubo | TB | Tự host để miễn phí |
| F12 Quản lý phiên bản | M04 | ❌ | — | ✅ | Hệ thống | 🟢 | PostgreSQL | TB | Kích hoạt kiểm định lại |
| F13 Ảnh xem trước & watermark | M04,M05 | ❌ | — | ✅ | Hệ thống | 🟡 | Sharp, FFmpeg | Thấp | |
| F14 Preview Sandbox ⭐ | M09 | ❌ | — | ❌ | — | 🟠 | Docker, k3s job | Cao | ⚠️ Cách ly bảo mật khó |
| F15 Phân loại & thẻ | M08 | 🟡 | Phân loại văn bản (tùy chọn) | ✅ | Hệ thống | 🟢 | PostgreSQL | Thấp | Người bán tự chọn là đủ |
| F16 Tìm kiếm đa ngôn ngữ | M07 | ✅ | IR: BM25 + MT + SBERT | ✅ | Hệ thống + công khai | 🟡 | FastAPI, Helsinki-NLP | TB | ✅ **Đã có** |
| F17 Lọc & sắp xếp | M07 | ❌ | — | ✅ | Hệ thống | 🟢 | PostgreSQL index | Thấp | |
| F18 Yêu thích | M04 | ❌ | — | ✅ | Người dùng | 🟢 | PostgreSQL | Thấp | |
| F19 Gợi ý liên quan | M07 | 🟡 | Content-based | ✅ | Hệ thống | 🟡 | Tái dùng embedding | TB | Làm sau |
| F20 Nháp & lên lịch | M04 | ❌ | — | ✅ | Người dùng | 🟢 | Cron job | Thấp | |
| F21 Dây chuyền kiểm định | M10 | ❌ | — | ✅ | Hệ thống | 🟡 | RabbitMQ, Go | TB | Trái tim hệ thống |
| F22 Trùng lặp + loại boilerplate ⭐⭐ | M11 | ✅ | Tree similarity + IDF | ✅ | Hệ thống + hard-negative | 🟡 | tree-sitter, FastAPI | **Cao** | ✅ **Đang xây** |
| F23 Quét mã độc | M12 | ✅ | Static + gradient boosting | ✅ | Dataset công khai | 🟡 | Semgrep, tree-sitter | Cao | 70% làm được bằng rule |
| F24 Taint analysis workflow | M12 | ❌ | Graph reachability | ❌ | — | 🟢 | networkx | TB | Không cần AI |
| F25 Kiểm chứng chạy được ⭐⭐ | M13 | ❌ | — | ❌ | — | 🟠 | Docker sandbox | TB | **ROI cao nhất** |
| F26 Đối chiếu mô tả | M13 | 🟡 | So khớp văn bản–cấu trúc | ✅ | Hệ thống | 🟡 | Rule + embedding | TB | |
| F27 Quét giấy phép | M14 | ❌ | — | ✅ | Công khai (SPDX) | 🟢 | ScanCode, SPDX | TB | Rule thuần |
| F28 Phát hiện AI-gen | M12 | ✅ | Phân loại nhị phân | ✅ | Dataset công khai | 🟠 | CLIP detector | Cao | Độ tin cậy còn tranh cãi |
| F29 Gian lận thị trường | M15 | ✅ | GNN + Isolation Forest | ✅ | Hệ thống + mô phỏng | 🟠 | PyTorch Geometric | **Cao** | ⚠️ Cần đủ volume |
| F30 Đánh giá giả | M16 | ✅ | NLP phân loại | ✅ | Công khai (ViSpamReviews) | 🟠 | PhoBERT/ViSoBERT | TB | Thuê GPU fine-tune |
| F31 Kiểm duyệt thủ công ⭐ | M17 | ❌ | — | ✅ | Hệ thống | 🟢 | Admin UI | Thấp | Van an toàn cho AI |
| F32 Kháng nghị ⭐ | M17 | ❌ | — | ✅ | Hệ thống | 🟢 | Workflow engine | TB | Điều kiện chính đáng |
| F33 Takedown bản quyền | M17 | ❌ | — | ✅ | Hệ thống | 🟢 | Workflow | TB | Bắt buộc pháp lý |
| F34 Kho bằng chứng ⭐ | M18 | ❌ | — | ✅ | Hệ thống | 🟡 | IPFS + hash on-chain | TB | Nền tảng phân xử |
| F35 Giỏ hàng & thanh toán | M19 | ❌ | — | ✅ | Người dùng | 🟢 | Go+Fiber | TB | |
| F36 Thanh toán VND | M20 | ❌ | — | ✅ | API bên thứ 3 | 🔴 | VNPay/MoMo/VietQR | TB | **Sống còn ở VN** |
| F37 Thanh toán on-chain | M21 | ❌ | — | ✅ | Hệ thống | 🟠 | Avalanche, USDC | Cao | |
| F38 Gasless ⭐ | M21 | ❌ | — | ✅ | Hệ thống | 🟠 | ERC-4337 / relayer | **Cao** | Xóa rào cản Web3 |
| F39 Ký quỹ & giải ngân | M22 | ❌ | — | ✅ | Hệ thống | 🟠 | `AssetRegistry.sol` | Cao | ✅ **Đã có** |
| F40 Đặt cọc & phạt cọc | M22,M03 | ❌ | — | ✅ | Hệ thống | 🟠 | Solidity | Cao | ✅ **Đã có** |
| F41 Cấp phép & quyền tải | M23 | ❌ | — | ✅ | Hệ thống | 🟡 | ERC-721, signed URL | TB | |
| F42 Gợi ý giá AI | M24 | ✅ | Hồi quy XGBoost | ✅ | Công khai + hệ thống | 🟡 | XGBoost, FastAPI | TB | ✅ **Đã có** |
| F43 Chính sách hoàn tiền ⭐ | M19 | ❌ | — | ✅ | Hệ thống | 🟢 | Rule engine | TB | Gắn với F25 |
| F44 Hóa đơn & thuế | M25,M35 | ❌ | — | ✅ | Người dùng + doanh nghiệp | 🟠 | Hóa đơn điện tử | TB | Bắt buộc pháp lý |
| F45 Đối soát & rút tiền | M25 | ❌ | — | ✅ | Hệ thống | 🟠 | Double-entry ledger | Cao | Phải chính xác tuyệt đối |
| F46 Mã giảm giá | M19 | ❌ | — | ✅ | Hệ thống | 🟢 | PostgreSQL | Thấp | |
| F47 Mở tranh chấp | M26 | ❌ | — | ✅ | Người dùng | 🟢 | Workflow | TB | |
| F48 Phân xử tự động ⭐⭐ | M26 | ❌ | — | ✅ | Hệ thống | 🟡 | Rule + bằng chứng M13 | TB | **Tách verdict tất định/xác suất** |
| F49 Hội đồng phân xử | M26 | ❌ | — | ✅ | Hệ thống | 🟠 | Solidity, Kleros-style | **Rất cao** | Làm sau |
| F50 Oracle Bridge ⭐ | M27 | ❌ | — | ✅ | Hệ thống | 🟠 | Go service + contract | **Cao** | Optimistic, **không** zkML |
| F51 Đánh giá & xếp hạng | M28 | ❌ | — | ✅ | Người dùng | 🟢 | PostgreSQL | Thấp | |
| F52 Nhắn tin | M29 | ❌ | — | ✅ | Người dùng | 🟡 | WebSocket, MongoDB | TB | |
| F53 Thông báo | M30 | ❌ | — | ✅ | Hệ thống | 🟡 | RabbitMQ, SMTP/FCM | TB | |
| F54 Dashboard người bán | M31 | ❌ | — | ✅ | Hệ thống | 🟢 | SQL aggregate, Recharts | TB | |
| F55 Theo dõi người bán | M28 | ❌ | — | ✅ | Người dùng | 🟢 | PostgreSQL | Thấp | |
| F56 Giới thiệu | M31 | ❌ | — | ✅ | Hệ thống | 🟢 | PostgreSQL | Thấp | |
| F57 Bảng quản trị | M32 | ❌ | — | ✅ | Hệ thống | 🟢 | Next.js admin | TB | |
| F58 Nhật ký kiểm toán | M33 | ❌ | — | ✅ | Hệ thống | 🟢 | PostgreSQL append-only | Thấp | |
| F59 Cờ tính năng ⭐ | M32 | ❌ | — | ✅ | Hệ thống | 🟢 | Redis + config | Thấp | **Công tắc khẩn cho AI** |
| F60 Giám sát | M34 | 🟡 | Anomaly (tùy chọn) | ✅ | Hệ thống | 🟡 | Prometheus, Grafana | TB | Ngưỡng tĩnh là đủ |
| F61 Chống lạm dụng | M34 | ❌ | — | ✅ | Hệ thống | 🟢 | Redis rate limit | Thấp | |
| F62 Sao lưu | M34 | ❌ | — | ✅ | Hệ thống | 🟡 | pg_dump, cron | Thấp | |
| F63 Dữ liệu cá nhân | M35 | ❌ | — | ✅ | Người dùng | 🟢 | Rule + export | TB | Nghị định 13 |
| F64 Nội dung khởi tạo ⭐ | M04,M31 | ❌ | — | ✅ | Hệ thống | 🟢 | Vận hành thủ công | TB | **Rủi ro số 1 của sàn mới** |

---

## PHẦN 8 — PHÂN LOẠI HỆ THỐNG

### 8.1. Module chỉ cần CRUD (thêm–xem–sửa–xóa thuần)
`M04 Catalog` · `M08 Taxonomy` · `M18 Evidence Store` (phần lưu) · `M28 Review` · `M29 Messaging` · `M32 Admin` · `M33 Audit Log`

→ **7 module.** Làm nhanh, ít rủi ro, phù hợp giao cho người mới hoặc sinh viên trong nhóm.

### 8.2. Module cần Business Logic (quy tắc nghiệp vụ phức tạp)
`M01 Auth` · `M02 Wallet` · `M03 Trust Score` · `M05 Storage` · `M06 Ingestion` · `M10 Orchestrator` · `M13 Functional Verify` · `M14 License Scan` · `M17 Moderation` · `M19 Order` · `M20 Pay-Fiat` · `M21 Pay-Chain` · `M22 Escrow` · `M23 Entitlement` · `M25 Ledger` · `M26 Dispute` · `M27 Oracle` · `M30 Notification` · `M31 Seller Hub` · `M34 Observability` · `M35 Compliance`

→ **21 module — chiếm 60% hệ thống.** Đây mới là khối lượng công việc thật, không phải AI.

### 8.3. Module cần AI (nhưng chưa chắc cần Machine Learning)
`M07 Search` (IR — BM25 là thống kê, không phải ML) · `M11 Similarity` (tree matching + IDF) · `M12 Safety Scan` (lai rule + ML)

→ **3 module.** Đáng chú ý: **hai trong ba module này không cần huấn luyện mô hình** — chúng là thuật toán thống kê/cấu trúc.

### 8.4. Module cần Machine Learning thực sự (phải huấn luyện mô hình)
`M12 Safety Scan` (classifier trên đặc trưng AST) · `M15 Market Fraud` (GNN) · `M16 Review Authenticity` (fine-tune PhoBERT) · `M24 Pricing` (XGBoost)

→ **4 module.** Đây là toàn bộ phần "Machine Learning" của hệ thống.

### 8.5. Module cần dữ liệu lớn
| Module | Vì sao | Rủi ro |
|---|---|---|
| `M11 Similarity` | Càng nhiều sản phẩm, chỉ mục fingerprint càng lớn; cần tìm kiếm gần đúng hiệu quả | Tăng tuyến tính theo số sản phẩm |
| `M15 Market Fraud` | Cần đồ thị giao dịch đủ dày mới phát hiện được cụm | ⚠️ **Giai đoạn đầu không đủ dữ liệu → phải mô phỏng** |
| `M24 Pricing` | Dùng dataset 1,3 triệu bản ghi | Đã có nguồn công khai |
| `M33 Audit Log` | Ghi mọi hành động, tăng không giới hạn | Cần chính sách lưu trữ theo tầng |
| `M34 Observability` | Metrics chuỗi thời gian | Cần cơ chế tổng hợp và xóa cũ |

### 8.6. Module có thể phát triển sau (Future Features)
`M09 Preview Sandbox` (giá trị cao nhưng bảo mật khó) · `M15 Market Fraud` (chờ đủ dữ liệu) · `M16 Review Authenticity` (chờ đủ đánh giá) · `M27 Oracle` (chỉ cần khi có phạt cọc tự động) · `M35 Compliance/KYC` (chỉ cần khi doanh thu vượt ngưỡng) · F49 Hội đồng phân xử · F19 Gợi ý liên quan · F28 Phát hiện AI-gen · F55/F56 Theo dõi & Giới thiệu

---

## PHẦN 9 — FEATURE & MODULE BỔ SUNG CHỦ ĐỘNG

Những mục sau **chưa xuất hiện trong các thảo luận trước**, tôi bổ sung vì hệ thống thực tế không thể thiếu:

| # | Bổ sung | Lý do bổ sung |
|:---:|---|---|
| 1 | **F14 / M09 — Preview Sandbox** | Vấn đề gốc rễ của hàng hóa số là *người mua không kiểm tra được trước khi trả tiền*. Mọi cơ chế chống lừa đảo khác đều là chữa hậu quả; cho chạy thử là **phòng bệnh**. Envato, Unity Asset Store đều có. |
| 2 | **F12 — Quản lý phiên bản** | Mã nguồn có vòng đời: sửa lỗi, cập nhật thư viện. Không có versioning thì sản phẩm mất giá trị sau 6 tháng, và không rõ phiên bản nào đã được kiểm định. |
| 3 | **F38 — Gasless / trừu tượng hóa phí gas** | Đây là **rào cản kỹ thuật khiến người dùng Việt Nam bỏ cuộc ngay bước đầu**. Bắt người mua phải có sẵn AVAX để trả phí là giả định không thực tế. |
| 4 | **F43 — Chính sách hoàn tiền cho hàng số** | Hàng số không trả lại được. Không có quy tắc rõ ràng, sàn sẽ ngập tranh chấp không có cơ sở xử lý và bị lạm dụng kiểu "tải xong đòi hoàn tiền". |
| 5 | **F31 / F32 — Kiểm duyệt thủ công & Kháng nghị** | Mọi hệ thống AI đều có sai sót. **Báo nhầm một người bán trung thực gây thiệt hại lớn hơn bỏ sót một sản phẩm xấu.** Không có van an toàn này thì hệ thống AI không có tính chính đáng. |
| 6 | **F33 — Takedown bản quyền** | Yêu cầu pháp lý bắt buộc. Không có quy trình này, sàn chịu trách nhiệm liên đới khi có sản phẩm vi phạm. |
| 7 | **F59 — Cờ tính năng & Công tắc khẩn** | Nếu một máy quét AI bỗng báo nhầm hàng loạt sau khi cập nhật, phải tắt được **trong vài phút** mà không cần triển khai lại mã. |
| 8 | **F64 — Nội dung khởi tạo** | **Rủi ro số một của mọi sàn giao dịch mới** là không có hàng nên không có khách, không có khách nên không ai bán. Đây là bài toán vận hành, không phải kỹ thuật, nhưng quyết định sống còn. |
| 9 | **M18 — Kho bằng chứng bất biến** | Nếu kết quả kiểm định có thể bị sửa về sau thì toàn bộ cơ chế phân xử mất giá trị. Đây là nền móng của tính công bằng. |
| 10 | **M25 — Sổ cái kép (double-entry)** | Tiền của người khác đi qua hệ thống. Ghi sổ sai một lần là mất niềm tin vĩnh viễn. Cần sổ cái kế toán đúng chuẩn, không phải cột `balance` trong bảng user. |
| 11 | **F63 — Quản lý dữ liệu cá nhân** | Nghị định 13/2023 có hiệu lực tại Việt Nam. Thu thập giấy tờ KYC mà không có quy trình xóa/xuất dữ liệu là vi phạm. |
| 12 | **F26 — Đối chiếu mô tả với sản phẩm** | Phần lớn tranh chấp không đến từ lừa đảo trắng trợn mà từ **mô tả phóng đại**. Chặn ở khâu duyệt rẻ hơn nhiều so với xử lý tranh chấp sau. |

---

## PHẦN 10 — KHUYẾN NGHỊ PHẠM VI

35 module là hệ thống ở trạng thái trưởng thành, **vượt xa** phạm vi một đồ án tốt nghiệp. Đề xuất chia làm bốn vòng, mỗi vòng có cổng nghiệm thu trước khi sang vòng sau:

| Vòng | Phạm vi | Module | Lý do gom nhóm |
|:---:|---|---|---|
| **1 — Xương sống** | Sàn chạy được end-to-end, chưa có AI phức tạp | M01, M04, M05, M07, M08, M19, M20, M23, M28, M32 | Chứng minh dòng chảy đăng bán → tìm kiếm → mua → tải về hoạt động |
| **2 — Chống lừa đảo lõi ★** | Điểm khác biệt của đề tài | M06, M10, **M11**, **M13**, M17, M18 | **Đây là phần nên đầu tư sâu nhất cho luận văn** — đặc biệt M11 (boilerplate-aware) và M13 (kiểm chứng tất định) |
| **3 — Phi tập trung** | Đưa tin cậy lên blockchain | M02, M21, M22, M26, M27 | Chỉ có ý nghĩa khi vòng 2 đã tạo ra verdict đáng tin để đưa lên chuỗi |
| **4 — Trưởng thành** | Cần dữ liệu thật mới làm được | M03, M09, M12, M14, M15, M16, M24, M25, M29–M31, M33–M35 | Phần lớn phụ thuộc volume giao dịch hoặc là tính năng vận hành |

> **Gợi ý cho luận văn:** chọn **một trục sâu** để bảo vệ thay vì làm rộng — đề xuất là *"Phát hiện đạo văn có nhận biết mã dùng chung + Tầng kiểm chứng tất định"* (M11 + M13). Hai module này giải quyết trực tiếp bài toán chống lừa đảo, có thể đánh giá định lượng bằng benchmark và ablation study, và không phụ thuộc vào việc phải có người dùng thật.

---

## GHI CHÚ VỀ ĐỘ TIN CẬY

- **Đây là thiết kế kiến trúc**, không phải dữ liệu nghiên cứu — các đánh giá về độ khó, chi phí và ưu tiên là phán đoán kỹ thuật của tôi dựa trên bối cảnh dự án, không phải kết quả đo đạc. Bạn nên đối chiếu với đánh giá của giảng viên hướng dẫn và với danh sách 105 feature đã có sẵn của dự án.
- **Ước tính chi phí** giả định hạ tầng k3s tự vận hành ~$15–20/tháng với lưu lượng nhỏ. Ba khoản có thể vượt dự toán: build runner (M13), phí cổng thanh toán (M20), và dịch vụ KYC (M35).
- **Danh sách 35 module có thể còn thiếu** những phần phụ thuộc vào quyết định sản phẩm chưa chốt: mô hình đăng ký thuê bao, gói doanh nghiệp, đa ngôn ngữ giao diện, hay tích hợp với các sàn khác.
- **Đánh giá "có cần AI hay không"** cố tình nghiêng về phía thận trọng — tôi ưu tiên rule-based ở những chỗ nó đủ dùng, vì mỗi mô hình ML thêm vào là thêm chi phí vận hành, thêm rủi ro sai sót, và thêm gánh nặng dữ liệu huấn luyện.
