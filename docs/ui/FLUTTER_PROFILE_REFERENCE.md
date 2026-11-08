# Tham chiếu bốn màn hồ sơ Prova Mobile

Bốn ảnh được tách trực tiếp từ ảnh người dùng cung cấp. Tọa độ tính từ góc trên trái ảnh gốc 1698 × 926. Khung dưới đây dùng phần hiển thị bên trong điện thoại. Flutter dùng safe area và thanh hệ thống của thiết bị.

| Màn | Khung gốc x, y, rộng, cao | Bố cục cần giữ |
| --- | --- | --- |
| [Hồ sơ cá nhân](profile-reference/01-ho-so-ca-nhan.png) | 37, 57, 377, 828 | Header logo giữa, avatar tròn khoảng 128 px cạnh danh tính, nút Chỉnh sửa bên phải, bio, kỹ năng, dải giá và trạng thái, bốn tab, số liệu 2 × 2. |
| [Cập nhật thông tin](profile-reference/02-cap-nhat-thong-tin.png) | 458, 57, 371, 828 | Header quay lại, tiêu đề có robot góc phải, avatar 76 px, ô bio và bộ đếm, khối gợi ý tím, kỹ năng có nút xóa/thêm, gợi ý kỹ năng nền xanh, giá và CTA Lưu cập nhật. |
| [Portfolio on-chain](profile-reference/03-portfolio-on-chain.png) | 871, 57, 372, 828 | Tiêu đề và mô tả, số liệu 2 × 2, thanh tab, dải NFT cuộn ngang có ảnh gần vuông, hai hàng tài sản nổi bật và thẻ bằng chứng on-chain. |
| [Hồ sơ người khác](profile-reference/04-ho-so-nguoi-khac.png) | 1288, 57, 372, 828 | Cover xanh sát mép, avatar chồng cover khoảng 50 px, nhóm Theo dõi / Nhắn tin / Thuê ngay bên phải, danh tính và bio, bốn ô số liệu, ba tab, dải tài sản và CTA xem portfolio. |

## Đối chiếu khi dựng Flutter

- Dùng `ProvaWordmark` và `NotificationBell` của app ở header. Ảnh tách giữ nguyên làm tài liệu. Chỉ avatar, cover, robot và ảnh sản phẩm được đóng gói làm media; chữ, số, badge và thao tác dùng widget.
- Khung tham chiếu rộng khoảng 374 px. Giữ lề nội dung 16–20 px, nền trắng, thẻ viền xanh xám nhẹ, tab cobalt, các dải ảnh cuộn ngang. Cho nhóm nút và số liệu xuống dòng khi chiều rộng hoặc cỡ chữ yêu cầu.
- Dữ liệu của cả bốn màn là preview. Giá dùng VND và chuỗi hiển thị là Avalanche Fuji theo quy ước dự án. Gợi ý AI, lưu hồ sơ và theo dõi chỉ thay đổi dữ liệu trong phiên xem trước.
