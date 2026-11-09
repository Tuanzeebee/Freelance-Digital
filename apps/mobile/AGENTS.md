# apps/mobile — Prova Mobile (Flutter)

Quy tắc riêng cho `apps/mobile`, cộng thêm vào `CLAUDE.md` / `AGENTS.md` ở gốc repo.
Viết hoặc sửa widget: đọc `DESIGN.md` trong thư mục này trước.

## Trạng thái

App đang ở mức UI preview: các màn chạy bằng dữ liệu mẫu tại máy, chưa nối API Gateway, chưa có đăng nhập hay ví thật. Đăng job, mời, xác minh, upload chỉ là giao diện (`README.md`).

## Stack đang chạy

`pubspec.yaml` là nguồn: Flutter ≥ 3.27, Dart ≥ 3.6, `go_router`, `http`; font đóng gói sẵn trong `assets/fonts/` (không dùng `google_fonts`). Riverpod (ghi trong `CLAUDE.md` gốc) và các package skill `flutter` liệt kê (dio, web3dart, freezed, hive…) là stack đích, chưa cài; cần package nào thì hỏi trước khi thêm.

## Cấu trúc

- `lib/main.dart`, `lib/app.dart`: khởi động app, `MaterialApp.router` với `AppTheme.light()`.
- `lib/core/config/theme/`: token giao diện (xem `DESIGN.md`). `lib/core/router/`: `app_router.dart` và `RouteNames`. `lib/core/utils/design_scale.dart`: scale theo khung 393 × 852.
- `lib/features/<feature>/presentation/` (screen + `widgets/` riêng của feature), `data/` khi có dữ liệu. Feature hiện có: onboarding, auth, home, jobs, project, nft.
- `lib/shared/widgets/`: widget dùng chung.
- `test/`: widget test theo màn. `tool/render_*.dart`: render màn ra ảnh để so với ảnh mẫu (`docs/ui/FLUTTER_JOBS_REFERENCE.md`).

## Lệnh (chạy trong `apps/mobile`)

```bash
flutter pub get
flutter analyze        # flutter_lints + prefer_single_quotes
flutter test
flutter run            # hoặc `make mobile` từ gốc repo
```

Build APK cho máy thật và lỗi `libflutter.so`: xem `README.md`.

## Quy tắc

- Điều hướng qua `go_router` với hằng trong `RouteNames`.
- 5 tab gốc (`home`, `jobs`, `wallet`, `inbox`, `profile`) nằm trong `StatefulShellRoute` (`main_shell.dart`, bottom nav). Mở tab bằng `context.go` và màn chi tiết bằng `context.push`. Các màn con của Ví giữ thanh điều hướng.
- Mọi ảnh khai báo trong `flutter.assets` của `pubspec.yaml` phải có file thật, thiếu file thì đóng gói APK thất bại.
- Android tối thiểu API 31 (`android/app/build.gradle`).
- Màn hoặc widget mới đi kèm widget test trong `test/`.
