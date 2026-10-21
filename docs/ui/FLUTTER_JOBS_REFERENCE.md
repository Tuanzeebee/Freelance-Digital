# Prova Flutter — Job UI reference

Phân tích và triển khai ngày 12/10/2026 từ `89c2aa22-bddc-4802-98ad-5d38f65db9df.png`.

## Phân tích ảnh

Ảnh 1698 × 926 px gồm bốn điện thoại: Đăng job mới, AI Matching Engine, Danh sách Job và Ứng tuyển. Vùng màn hình bên trong mỗi khung khoảng 384 × 892 px, không tính viền máy. UI Flutter dùng chiều rộng 384 làm chuẩn, scale theo chiều rộng, nội dung cuộn theo chiều cao và tôn trọng safe area. Status bar và khung điện thoại không được vẽ giả vào app.

| Thành phần | Kích thước tham chiếu |
| --- | --- |
| Header | Logo ở giữa, nút quay lại bên trái, cao khoảng 48 px |
| Lề | Card 10 px, nội dung form 24 px, thanh nút 18 px |
| Chữ | Tiêu đề 22–24 px, nội dung 12–14 px, metadata/chip 11–12 px |
| Card | Bo góc 15 px, viền nhạt 1 px, bóng nhẹ |
| Input | Bo góc 10 px, multiline và lỗi validation |
| CTA | Rộng theo màn hình, bo góc 12 px, cao tối thiểu 44 px |
| Matching | Avatar trái, tên/role giữa, vòng điểm 96%/92% bên phải |

Màu xấp xỉ bằng quan sát: navy `#0C1047`, chữ phụ `#53658C`, cobalt `#005BFF`, chip `#E7F2FF`, viền `#DFE6F2`, nền trắng pha xanh nhẹ. Đây không phải token thiết kế gốc. Dùng Inter qua typography hiện có, không thêm dependency.

Header dùng logo Prova chung của dự án (`ProvaWordmark` và `ProvaLogoMark`), căn giữa với biểu tượng hexagon và chữ Pro/va hai màu. Robot, avatar và thumbnail portfolio được clip từ ảnh tham chiếu bằng `ReferenceArtwork`. Chữ, card, form, chip, icon và nút là widget Flutter. Logo thương hiệu và biểu tượng danh mục dùng logo hiện có/Material Icons nên khác với minh họa chữ P trong ảnh mẫu.

## Mở màn hình

Từ Trang chủ, cuộn xuống các nút Danh sách Job, Đăng job mới và AI Matching. Chạm một job để mở Ứng tuyển.

| Route | Màn hình |
| --- | --- |
| `/jobs/new` | Đăng job mới |
| `/jobs/matching` | AI Matching Engine |
| `/jobs` | Danh sách Job |
| `/jobs/apply` | Ứng tuyển; mặc định job đầu tiên nếu không có dữ liệu truyền vào |

Form đăng job truyền title, ngân sách, thời gian, kỹ năng và mô tả sang Matching. Danh sách Job hỗ trợ search, chọn danh mục, lưu và lọc job đã lưu. Matching hỗ trợ lưu freelancer, mời trong bản xem trước và xem profile/chi tiết. Form ứng tuyển kiểm tra thư giới thiệu, mức phí dương và URL portfolio.

Đây là UI preview với dữ liệu mẫu và state trong màn hình. Chưa gọi API, chạy AI, gửi lời mời thật, đăng job hoặc lưu hồ sơ. Xác minh hồ sơ và điểm matching là dữ liệu của ảnh mẫu. Upload chưa tích hợp bộ chọn file/dịch vụ lưu trữ; nút chọn file giải thích giới hạn này. Counter và số lượng danh sách phản ánh dữ liệu preview thực tế, nên khác một số con số minh họa trong ảnh.

## Render và kiểm tra

- [Đăng job mới](jobs-preview/create-job.png)
- [AI Matching](jobs-preview/ai-matching.png)
- [Danh sách Job](jobs-preview/jobs.png)
- [Ứng tuyển](jobs-preview/application.png)

Ảnh render từ widget Flutter ở viewport 384 × 892, PNG 2×, font Inter; đã kiểm tra trực quan. Chưa kiểm chứng trên thiết bị thật.

```sh
cd apps/mobile
flutter test --no-pub
flutter analyze --no-pub
flutter test --no-pub tool/render_jobs.dart --dart-define=PREVIEW_FONT=<đường-dẫn-Inter.ttf>
```

Công cụ render yêu cầu một file Inter.ttf có sẵn, nạp font và Material Icons offline trong test harness. Widget test kiểm tra search/category, dữ liệu form qua điều hướng, validation ngân sách/mức phí, kỹ năng tùy chọn dài, và cả bốn màn hình ở 320 × 568 / 430 × 932 với text scale 1.5 và safe insets.
