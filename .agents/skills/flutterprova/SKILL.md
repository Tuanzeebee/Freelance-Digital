---
name: flutterprova
description: Use when creating, modifying, or reviewing Flutter UI in the Prova app under apps/mobile, including Welcome, sign-in, marketplace home, product detail, and new screens that should match the existing mobile design.
---

# Flutter Prova

Dùng các màn Flutter đang chạy để chọn bố cục và tương tác. Dùng quy ước thiết kế mobile và token hiện hành để triển khai màn mới.

## Chọn mẫu theo màn

| Công việc | Đọc phần tương ứng trong bản đồ màn hình |
| --- | --- |
| Welcome, hero toàn màn, CTA ở đáy | Welcome |
| Chọn cách đăng nhập, email OTP, ví, social | Login |
| Trang chủ, tìm kiếm, danh mục, thẻ sản phẩm, tab đáy | Trang chủ marketplace |
| Gallery, giá, người bán, tín hiệu xác thực, CTA mua | Chi tiết sản phẩm |

[Bản đồ màn hình](references/screens.md) dẫn đến widget, route và test đang chạy. Với màn mới, chọn mẫu gần nhất theo mục đích của màn.

## Triển khai

1. Đọc `apps/mobile/AGENTS.md` và `apps/mobile/DESIGN.md`. Dùng `lib/core/config/theme/` làm nguồn token và `pubspec.yaml` làm nguồn dependency, asset thực tế. Giữ stack hiện có và chỉ thêm package khi người dùng đồng ý.
2. Đặt màn trong `lib/features/<feature>/presentation/`, đặt widget riêng của feature trong `presentation/widgets/`. Kiểm tra `lib/shared/widgets/` để dùng lại CTA, logo, header, chip và badge. Dùng `AppTheme.light()` và điều hướng qua `go_router` với `RouteNames`.
3. Giữ navy cho Welcome và hero, nền trắng cho nội dung đọc, cobalt cho hành động và trạng thái chọn. Dùng `AppTypography` cho Plus Jakarta Sans ở heading, Inter ở nội dung và giá, JetBrains Mono cho hash và ví. Dùng `AppSpacing.screenH` (20), `AppRadius`, `AppGradients` và `AppShadows` cho màn mới. Những số đo riêng ở bốn màn hiện tại phục vụ việc khớp ảnh tham chiếu.
4. Dựng chữ, điều khiển và bố cục bằng widget Flutter. Dùng ảnh cho minh họa hoặc media sản phẩm, khai báo file thật trong `pubspec.yaml`. Dùng `SafeArea` hoặc insets cho vùng hệ thống, đặt thanh đáy ngoài phần cuộn, giữ vùng chạm tối thiểu 44 × 44 và cho nội dung xuống dòng hoặc cuộn khi chật.
5. Viết UI tiếng Việt, giữ thuật ngữ domain như AI Matching, Smart Escrow và NFT Ownership. Hiển thị giá giao dịch bằng VND. Khi flow còn là preview, chỉ hiển thị trạng thái mẫu và giữ hành vi theo route hiện có. Ví crypto là demo trên Fuji và cần nhãn demo khi hiển thị rail thanh toán.

## Kiểm tra khi sửa Flutter

Thêm hoặc cập nhật widget test cho màn và tương tác thay đổi. Đối chiếu căn lề, cuộn, CTA, safe area và text scale 1.5 trên thiết bị hẹp như 320 × 568. Với form đăng nhập, kiểm tra thêm bàn phím và khả năng cuộn tới thao tác cuối. Chạy `flutter analyze` và `flutter test` từ `apps/mobile`, dùng test theo màn trong bản đồ để kiểm tra nhanh.
