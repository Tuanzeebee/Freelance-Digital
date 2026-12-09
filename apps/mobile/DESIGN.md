# DESIGN.md — Prova Mobile (`apps/mobile`)

Quy tắc giao diện khi viết hoặc sửa widget Flutter. Nguồn sự thật là token trong `lib/core/config/theme/`; file này nói dùng token nào, ở đâu.
Brand chung với web: `DESIGN.md` ở gốc repo. Phân tích ảnh mẫu màn Job: `docs/ui/FLUTTER_JOBS_REFERENCE.md`.

## Token

| File | Nội dung |
| --- | --- |
| `app_colors.dart` | `AppColors`: brand cobalt, nền, chữ, viền, semantic, điểm matching |
| `app_gradients.dart` | `AppGradients`: `primary`, `cobalt`, `heroDark`, `onboarding`, `nftBanner`, `cardAccent` |
| `app_typography.dart` | `AppTypography`: display, heading, body, label, price, mono |
| `app_spacing.dart` | `AppSpacing`: thang 4px, `screenH` 20, `cardPadding`, `sectionGap` 24, `itemGap` 12 |
| `app_radius.dart` | `AppRadius`: 6 · 8 · 12 · 16 · 20 · 24 · pill; preset `cardMD`, `button`, `chip`, `input` (10) |
| `app_shadows.dart` | `AppShadows`: `card`, `cardElevated`, `button`, `nftGlow` |
| `app_theme.dart` | `AppTheme.light()` / `AppTheme.dark()`: Material 3, cùng cấu trúc, khác `brightness` |

Widget mới lấy màu, chữ, khoảng cách, bo góc từ các class này. Token mới thì thêm vào file token trước rồi mới dùng.

## Màu

- Brand: `brandCobalt` `#0052FF` (= `primary`, trùng cobalt của web), `brandCobaltLight` `#3B82F6` (= `secondary`), `brandCobaltCyan` `#38BDF8`.
- Nền tối (onboarding, hero, banner NFT): navy `#020617` → `#07113A` → `#030712`; dải `gradientDark` `#0A2540` → `#0F172A` → `#1E293B`.
- Thẻ số dư Ví dùng `AppGradients.wallet` từ `walletNavy` `#062B65` đến `darkBgMid`.
- Nền sáng: `backgroundLight` / `surface` `#FFFFFF`, `surfaceSecondary` `#F6F7FB`.
- Chữ: `textPrimary` `#101426`, `textSecondary` `#6B7280`, `textHint` `#B0B7C3`; trên nền tối dùng `textOnDark`, `textOnDarkSub`.
- Semantic: `success` `#19C37D`, `warning` `#FFB020`, `error` `#EF4444`. Badge xác minh: `verified` trên `verifiedBg`.
- Gợi ý AI ở màn cập nhật hồ sơ dùng `aiAccent` trên `aiSurface`. Nút lưu của màn này dùng `AppGradients.cobalt` để khớp ảnh tham chiếu.
- Icon nhóm chức năng của màn Thêm dùng cobalt, `aiAccent`, `utilityGreen` `#12917A`, `utilityAmber` `#A65620` và `utilityRose` `#C94467`; nền icon là cùng màu với alpha thấp, chữ vẫn dùng `textPrimary` / `textSecondary`.
- Điểm matching: `AppColors.matchScoreColor(percent)`: ≥ 95 xanh lá, 80–94 cobalt, dưới 80 cam.
- Nút chính dùng `AppGradients.primary` (cobalt → cyan, trái sang phải).
- CTA của năm bước onboarding dùng `AppGradients.onboardingAction` (cobalt → tím).
- Nền Xanh tối giản của Trang chủ dùng `AppGradients.homeBackgroundSimple`.
- Đăng nhập nhanh dùng artwork `backgroundlogin.png`, `AppGradients.quickLoginBackground` từ navy xuống nền sáng và panel trắng. Tài khoản lấy từ metadata của lần xác thực thật; tên trong công cụ render là dữ liệu minh họa. Nút sinh trắc học luôn có nhãn; OTP là một input autofill/paste có sáu ô hiển thị.
- Khám phá và hai nhóm Công việc/Tài sản số dùng `ExploreBackgroundTheme`: `canvas`, `top`, `bottom`, `ribbon`. Mặc định lấy các token `exploreCanvas` / `exploreAmbientTop` / `exploreAmbientBottom` / `exploreRibbon`; nền là gradient rất nhẹ với sóng vector alpha 0.20. Các token explore đổi theo chế độ tối (getter), không thay bitmap. Thẻ đọc lấy `colorScheme.surface`, viền `exploreBorder`, chữ phụ `exploreMuted`.

## Chế độ tối (ADR-066)

Người dùng chọn Sáng (mặc định) / Tối / Theo hệ thống trong Cài đặt; `AppPrefs` (`lib/core/config/app_prefs.dart`) giữ lựa chọn. Màu trung tính trong `AppColors` là getter có hai giá trị, tông "Navy Prova"; màu brand, semantic và chữ trên nền tối giữ `const`:

| Token | Sáng | Tối |
| --- | --- | --- |
| `surfaceSecondary`, `backgroundLight` (nền trang) | `#F6F7FB` / `#FFFFFF` | `#020617` |
| `surface` (thẻ, sheet, thanh điều hướng) | `#FFFFFF` | `#0F172A` |
| `textPrimary` | `#101426` | `#F1F5F9` |
| `textSecondary`, `exploreMuted` | `#6B7280` / `#5D687A` | `#94A3B8` |
| `textHint` | `#B0B7C3` | `#64748B` |
| `border`, `divider`, `exploreBorder` | `#E5E7EB` / `#F0F1F5` / `#E0E5ED` | `#1E293B` |
| `borderSoft` | `#EEF2F7` | `#172033` |
| `aiSurface` | `#F1EEFE` | `#1E1A3A` |
| `verifiedBg` | `#ECFDF5` | `#0B2E22` |
| `exploreCanvas` / `exploreSelected` | `#F5F8FD` / `#E9F0FF` | `#020617` / `#10204A` |

Vì là getter nên các màu này và các kiểu chữ `AppTypography` mang màu trung tính không dùng được trong biểu thức `const`. Nền trang và thẻ lấy `AppColors.surface*`, không viết `Colors.white`; chữ lấy `textPrimary` / `textSecondary`. Màu nhạt riêng của từng màn (nền badge, chip) cần cặp tối thì để ở `AppColors`.

## Chữ

- Heading, display: **Plus Jakarta Sans**. Body, label, price: **Inter**. Hash, địa chỉ ví, token ID: **JetBrains Mono** (`mono`, `monoSM`). Font đóng gói trong `assets/fonts/` và khai báo ở `pubspec.yaml` → `fonts:` (không tải lúc chạy); giấy phép OFL đăng ký trong `main.dart`.
- Thang cỡ chữ cố định: 11 · 12 · 13 · 14 · 15 · 16 · 17 · 20 · 24 · 32 (`AppTypography.ramp`). Từ 17 trở lên dùng Plus Jakarta Sans, dưới 17 dùng Inter. Cỡ chữ **không** nhân theo bề ngang màn hình; chữ theo cài đặt cỡ chữ của hệ thống (`textScaler`).
- Widget mới dùng `AppText` (`lib/shared/widgets/app_text.dart`): `AppText.headingLG(...)`, `AppText.body(...)`, `AppText.price(...)`…, chỉ chỉnh `color`, `weight`. Cần `TextStyle` (vd. `hintStyle`) thì lấy `AppTypography.<role>`.
- Màn dựng theo ảnh mẫu truyền cỡ đo được vào `AppTypography.sized(n, base: …)`: nó chọn cỡ gần nhất trên thang, font và letter spacing tương ứng. Không tự đặt `fontSize` hay `letterSpacing` âm.
- Logo chữ (`ProvaWordmark`, chữ "Prova" ở màn chào) và chữ nằm trong hình minh hoạ được scale theo hình, không theo thang.
- Giá luôn `AppTypography.price` / `priceSmall`: màu primary, đậm 700, số đều nhau (tabular).
- `AppTheme` điền đủ mọi slot `textTheme` từ `AppTypography`, nên chữ mặc định của Material (button, TextField, ListTile, SnackBar, dialog) cũng là Inter.

## Bố cục

- Khung thiết kế 393 × 852 (`lib/core/utils/design_scale.dart`). Màn dựng theo ảnh mẫu scale bằng `context.sx` (ngang), `context.sy` (dọc), `context.ss` (cạnh nhỏ hơn).
- Responsive dùng chung: `lib/core/utils/responsive.dart`. `context.responsive` cho hạng màn `small` (< 360), `phone` (360–599), `tablet` (≥ 600, gồm điện thoại xoay ngang); `scale` / `s(n)` / `scaleFor(frame)` scale hình học, kẹp trong khoảng 0.85–1.15 (không scale chữ); `pick(phone:, small:, tablet:)` chọn giá trị theo hạng. `ResponsiveCenter` giữ cột nội dung (lề `gutter`, tablet rộng tối đa 840). `AdaptiveRow` chia hàng thành các ô rộng bằng nhau, chuyển sang cuộn ngang khi ô hẹp hơn `minItemWidth`. Màn mới dùng các helper này, không tự viết `MediaQuery.sizeOf(context).width / n`. Trang chủ và thanh điều hướng đã chuyển sang; các màn khác chuyển dần.
- Lề ngang mỗi màn `AppSpacing.screenH` (20), tôn trọng safe area; vùng chạm tối thiểu 44 × 44.
- Card: `AppRadius.cardMD` (16) + `AppShadows.card`, nền `surface`. Button và chip bo pill.
- Điều hướng bằng `go_router`, đường dẫn lấy từ `RouteNames` (`lib/core/router/route_names.dart`).
- Thanh dưới: Trang chủ, Khám phá, Tin nhắn, Tài khoản, Thêm. Màn Thêm là danh mục chức năng với nhóm Truy cập nhanh có thể tùy chỉnh trong phiên và nhóm Quản lý & tiện ích. Ô tìm chức năng nằm trong header: cuộn xuống thì thay logo bằng ô tìm, cuộn lên thì đóng tìm và khôi phục danh sách; chạm icon tìm kiếm cũng mở được ô này. Cuộn không tự bật bàn phím, nút X xóa từ khóa hoặc đóng ô khi trống. Ví nằm trong nhánh Thêm; lưới chức năng giảm số cột khi chữ lớn, không thu nhỏ chữ để ép bố cục.
- Header Khám phá, hai hub Công việc/Tài sản số, Tài khoản và Thêm dùng `ProvaTabAppBar.plain`: nền surface trắng, bo hai góc dưới 24, bóng nhẹ, logo Prova giữ màu và bốn icon tối (tìm kiếm, đơn hàng, thông báo, menu). Trang chủ giữ header kính trên nền xanh hiện có. Riêng `/more`, thanh dưới thu lại khi người dùng cuộn xuống và hiện khi cuộn lên; đổi màn sẽ hiện lại, tôn trọng cài đặt giảm chuyển động.
- `/jobs` là trang Khám phá: hai nút mở `/jobs/workspace` và `/jobs/assets`, sau đó là ba job VND và năm tài sản cuộn ngang. Hai hub và danh sách job đầy đủ `/jobs/list` giữ tab Khám phá đang chọn; chạm lại tab về `/jobs`. Lưới hub hai cột chuyển một cột khi chữ lớn. Mục Hợp đồng `/jobs/contracts` hiện là trạng thái trống, không suy ra hợp đồng từ job mẫu.

## Widget dùng chung (`lib/shared/widgets/`)

`AppText`, `PrimaryButton`, `SecondaryButton`, `ProvaLogoMark` / `ProvaWordmark`, `SectionHeader`, `StatusAvatar`, `SkillChip`, `CategoryBadge`, `MatchScoreChip`, `VerifiedBadge`. Dùng lại trước khi viết widget mới; widget chỉ một feature dùng thì đặt trong `lib/features/<feature>/presentation/widgets/`.

## Nội dung

- Chữ hiển thị tiếng Việt (mặc định) hoặc tiếng Anh theo Cài đặt, viết `tr('…', '…')` (ADR-066); giữ thuật ngữ Web3 tiếng Anh khi cần (AI Matching, Smart Contract, NFT Ownership).
- Tiền thật là VND (ADR-011). Ví crypto chỉ là demo trên Fuji, phải gắn nhãn demo. Giá hiển thị qua `formatVnd` (`lib/core/utils/formatters.dart`): `1.490.000đ`.
- Tài sản chưa có ảnh xem trước dùng `AssetThumb` (`features/marketplace/presentation/widgets/`): nền `RefTokens.thumbBg`, icon loại tài sản ở giữa màu `RefTokens.hint`, không phóng to ảnh nhỏ. Màn chuyển từ web lấy giá trị từ `RefTokens` / `ref_widgets.dart` (bảng ở `docs/ui/MOBILE_PORT_REFERENCE.md`).

## Lệch giữa code và quy tắc (sửa khi chạm tới)

- Còn sót tím-xanh cũ `#3B5BFF` ở `info`, `borderFocus`, `matchMid` và bóng `cardElevated`, `button`; đích là `brandCobalt`.
- Nhiều màn trong `lib/features` còn viết `Color(0x…)` trực tiếp để khớp ảnh mẫu; khi sửa màn nào thì đưa màu của màn đó về token. Chữ đã theo thang (`AppTypography.sized`); 5 helper chữ riêng của feature (`_text`, `authText`, `JobsStyle.text`, `workspaceText`) chỉ còn là lớp mỏng trên `sized`, khi viết lại màn thì thay bằng `AppText`.
- Màn Job dùng dữ liệu mẫu tại máy (`lib/features/jobs/data/job_preview.dart`), giá bằng USDT/AVAX; khi nối backend đổi sang VND theo ADR-011.
