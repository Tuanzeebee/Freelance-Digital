# apps/mobile — Prova Mobile (Flutter)

Quy tắc riêng cho `apps/mobile`, cộng thêm vào `CLAUDE.md` / `AGENTS.md` ở gốc repo.
Viết hoặc sửa widget: đọc `DESIGN.md` trong thư mục này trước.

## Trạng thái

Đăng nhập đã nối thật khi cấu hình `PROVA_API_BASE_URL` (HTTPS origin): Privy email/Google + ví nhúng khi có `PRIVY_APP_ID` + `PRIVY_CLIENT_ID` (thiếu thì email OTP của backend), MFA, đăng nhập nhanh sinh trắc học, `/me` + lưu onboarding sau đăng nhập, chặn route khi chưa có phiên, màn Ví đã liên kết. Hồ sơ & cài đặt (P2) cũng nối thật: hồ sơ của tôi và hồ sơ công khai `/profiles/:username`, chỉnh sửa + ảnh đại diện, kỹ năng, đánh giá sau đơn hoàn tất, 2FA, KYC; bản demo lấy cùng model từ repository mẫu (`Preview*Repository`). Jobs (P3) cũng nối thật: danh sách và tìm job, gợi ý theo kỹ năng, chi tiết `/jobs/view/:jobId` với cổng NDA, ứng tuyển, đề xuất của tôi (trạng thái X9, xác nhận lại) và lời mời, đăng/sửa job `/jobs/new`, `/jobs/edit/:jobId` (NDA theo mẫu, đính kèm, AI gợi ý ngân sách), quản lý job và proposal (danh sách chọn, từ chối, tạo hợp đồng nháp), đóng/mở lại/xóa, AI Matching và mời ứng tuyển. Hợp đồng (P4) cũng nối thật: danh sách theo vai trò `/jobs/contracts`, chi tiết `/jobs/contracts/:id` (ký theo phiên bản, gửi, từ chối, huỷ, thông tin pháp lý, tiến độ, bàn giao và nghiệm thu, chấm dứt và giải trình), sửa điều khoản, bảng task. Marketplace, đơn hàng, tranh chấp (P5) cũng nối thật: tìm và xem tài sản (ảnh, xem trước gói), mua bằng VietQR, đơn hàng theo vai trò (huỷ, xác nhận, khiếu nại, tải về), tranh chấp `/cases` (bằng chứng, phản hồi người bán, kháng nghị), tài khoản nhận tiền `/profile/payout`, tài sản của tôi `/my-assets` (giá VND, đăng bán / tạm ngừng) và chứng nhận NFT `/nft/:assetId`; đăng tài sản mới vẫn làm trên web. Chat và thông báo (P6) cũng nối thật: `ApiInbox` (cùng kiểu `InboxPreview`) cho hội thoại, lưu trữ, đã xem, tìm người để nhắn, nhắn về đơn hàng, mọi loại thông báo mở đúng màn; cập nhật trực tiếp qua WebSocket `dart:io` + poll 30 s (chỉ bật trong `main()`); gọi thoại/video qua `flutter_webrtc` (`CallController` + `WebRtcLink`, màn gọi `CallLayer` trong `MaterialApp.builder`, chỉ đổ chuông khi app đang mở); gửi tệp trong chat vẫn làm trên web. Thông báo hệ thống (ADR-046): FCM data-only → `lib/core/push/phone_push.dart` hiện vào khay Android bằng `flutter_local_notifications` với cùng `notificationText`/`notificationRoute`, đăng ký token khi đăng nhập, xoá token khi đăng xuất; bật khi có `FIREBASE_API_KEY`, `FIREBASE_APP_ID`, `FIREBASE_SENDER_ID`, `FIREBASE_PROJECT_ID` trong `dart_defines.local.json`. Ví (P7): tiền bảo chứng VND từ `/me/escrow-summary`, số dư AVAX Fuji của ví đã liên kết (demo, không quy đổi VND), lịch sử và biểu đồ tính từ đơn hàng; không có nạp/rút/chuyển/stake. Ví ngoài (MetaMask/OKX/Core) để sau, nút báo "sẽ sớm khả dụng" (ADR-045 phụ lục). Không có cấu hình thì là bản demo: không chặn route, không tạo phiên giả. Sửa auth, lưu phiên hoặc đăng xuất: đọc `docs/decisions/044-mobile-biometric-quick-login.md` ở gốc repo và mục Quick login trong `README.md`.

Đang nối API theo `docs/superpowers/plans/2026-11-12-mobile-backend-integration.md` (ADR-045, từng phase chờ owner duyệt); quyết định UI xóa/thêm trước khi nối nằm ở `docs/planning/2026-11-12-mobile-ui-gap-review.md`.

Bản Google Play (ADR-055): `scripts/build-play.sh` build với `PROVA_STORE_BUILD=true` (`AppConfig.storeBuild`). Bản này không có mua hàng, QR, nâng gói, ví hay AVAX; mọi màn mới phải giữ điều đó.

## Stack đang chạy

`pubspec.yaml` là nguồn: Flutter ≥ 3.38, Dart ≥ 3.10, `go_router`, `http` (chỉ `AuthApi` cũ), `local_auth`, `flutter_secure_storage`, Riverpod 3 + `riverpod_generator`, `freezed` + `json_serializable`, `dio`, `cached_network_image`, `image_picker`, `file_picker`, `open_filex`, `path_provider`, `crypto`, `flutter_webrtc`, `firebase_core` + `firebase_messaging` + `flutter_local_notifications` (ADR-046), `flutter_localizations` (giao diện widget sẵn có tiếng Việt, locale `vi`) (ADR-045); font đóng gói sẵn trong `assets/fonts/` (không dùng `google_fonts`). Gói dự kiến cho các phase sau ghi trong ADR-045; gói ngoài danh sách đó thì hỏi trước khi thêm.

## Cấu trúc

- `lib/main.dart`, `lib/app.dart`: khởi động app, `MaterialApp.router` với `AppTheme.light()`.
- `lib/core/config/app_config.dart`: giá trị `--dart-define` (`PROVA_API_BASE_URL`, `PRIVY_APP_ID`, `PRIVY_CLIENT_ID`, `REOWN_PROJECT_ID`, `FIREBASE_*`). `lib/core/network/`: `ApiClient` (Dio, envelope, Bearer, refresh một lần khi 401), `ApiException`, `SessionTokens`. `lib/core/providers/core_providers.dart`: `appConfigProvider`, `authControllerProvider`, `apiClientProvider`; `lib/features/auth/providers/me_provider.dart`: `meRepositoryProvider`, `currentMeProvider`, `pendingOnboardingProvider`. Mỗi feature đã nối có một repository interface (API + preview), chọn theo `appConfigProvider.apiConfigured`; ảnh chọn qua `pickImageProvider`, tệp qua `pickFilesProvider`, mở tệp tải về qua `openBytesProvider` (`lib/shared/media/`), trạng thái tải/lỗi qua `AsyncView` (`lib/shared/widgets/async_view.dart`). Test cần provider thì bọc `ProviderScope` (fake ở `test/support/`). Màn hình không gọi mạng trực tiếp: `data/` (repository) → `providers/` → `presentation/`.
- `lib/core/config/theme/`: token giao diện (xem `DESIGN.md`). `lib/core/router/`: `app_router.dart` và `RouteNames`. `lib/core/utils/design_scale.dart`: scale theo khung 393 × 852.
- `lib/features/<feature>/presentation/` (screen + `widgets/` riêng của feature), `data/` khi có dữ liệu. Feature hiện có: onboarding, auth, home, jobs, project, nft.
- `lib/shared/widgets/`: widget dùng chung.
- `test/`: widget test theo màn. `tool/render_*.dart`: render màn ra ảnh để so với ảnh mẫu (`docs/ui/FLUTTER_JOBS_REFERENCE.md`).

## Lệnh (chạy trong `apps/mobile`)

```bash
flutter pub get
dart run build_runner build -d   # sinh *.g.dart / *.freezed.dart, commit cùng code
flutter analyze        # flutter_lints + prefer_single_quotes
flutter test
flutter run            # hoặc `make mobile` từ gốc repo
```

Build APK cho máy thật và lỗi `libflutter.so`: xem `README.md`.

## Quy tắc

- Ngôn ngữ và chế độ hiển thị (ADR-066): chữ mới viết `tr('tiếng Việt', 'English')` (`lib/core/config/app_prefs.dart`); bản Play không dùng từ escrow/NFT/on-chain/crypto ở cả tiếng Anh. Giá trị gửi API không dịch. Màu nền/chữ/viền lấy `AppColors` trung tính (getter, đổi theo sáng/tối) hoặc `AppColors.tone(sáng, tối)`, không viết `Colors.white` cho nền trang/thẻ; màu đổi theo theme không để trong `static final` hay biểu thức `const`. Kiểm bằng `test/dark_mode_screens_test.dart` và `tool/render_ux.dart` (`RENDER_DARK=1`, `RENDER_EN=1`).
- Điều hướng qua `go_router` với hằng trong `RouteNames`.
- 5 tab gốc theo thứ tự `home`, `jobs`, `inbox`, `profile`, `more` nằm trong `StatefulShellRoute` (`main_shell.dart`, bottom nav). Mở tab bằng `context.go` và màn chi tiết bằng `context.push`. Ví `/wallet` và các màn con thuộc nhánh Thêm, giữ thanh điều hướng. Nhấn Thêm luôn về `/more`.
- Mọi ảnh khai báo trong `flutter.assets` của `pubspec.yaml` phải có file thật, thiếu file thì đóng gói APK thất bại.
- Android tối thiểu API 24 (Android 7). privy_flutter cần 28 nên manifest dùng `overrideLibrary`, và Privy (đăng nhập Google) chỉ khởi tạo khi máy từ Android 9 (API 28): `main()` hỏi API level qua kênh `prova/device` của `MainActivity` trước khi tạo `mobileAuth` (`AppConfig.privyConfigured`). Máy Android 7–8 đăng nhập bằng email OTP qua Gateway, không có nút Google. Bản Play dùng Privy nhưng không tạo ví nhúng (ADR-055).
- Màn hoặc widget mới đi kèm widget test trong `test/`.
