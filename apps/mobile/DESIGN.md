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
| `app_theme.dart` | `AppTheme.light()`: Material 3, chỉ có light theme |

Widget mới lấy màu, chữ, khoảng cách, bo góc từ các class này. Token mới thì thêm vào file token trước rồi mới dùng.

## Màu

- Brand: `brandCobalt` `#0052FF` (= `primary`, trùng cobalt của web), `brandCobaltLight` `#3B82F6` (= `secondary`), `brandCobaltCyan` `#38BDF8`.
- Nền tối (onboarding, hero, banner NFT): navy `#020617` → `#07113A` → `#030712`; dải `gradientDark` `#0A2540` → `#0F172A` → `#1E293B`.
- Nền sáng: `backgroundLight` / `surface` `#FFFFFF`, `surfaceSecondary` `#F6F7FB`.
- Chữ: `textPrimary` `#101426`, `textSecondary` `#6B7280`, `textHint` `#B0B7C3`; trên nền tối dùng `textOnDark`, `textOnDarkSub`.
- Semantic: `success` `#19C37D`, `warning` `#FFB020`, `error` `#EF4444`. Badge xác minh: `verified` trên `verifiedBg`.
- Gợi ý AI ở màn cập nhật hồ sơ dùng `aiAccent` trên `aiSurface`. Nút lưu của màn này dùng `AppGradients.cobalt` để khớp ảnh tham chiếu.
- Điểm matching: `AppColors.matchScoreColor(percent)`: ≥ 95 xanh lá, 80–94 cobalt, dưới 80 cam.
- Nút chính dùng `AppGradients.primary` (cobalt → cyan, trái sang phải).

## Chữ

- Heading, display: **Plus Jakarta Sans**. Body, label, price: **Inter**. Hash, địa chỉ ví, token ID: **JetBrains Mono** (`mono`, `monoSM`). Font tải qua `google_fonts`.
- Giá luôn `AppTypography.price` / `priceSmall`: màu primary, đậm 700.
- `AppTheme` map `textTheme` sang `AppTypography`; widget dùng `Theme.of(context).textTheme` hoặc gọi thẳng `AppTypography`.

## Bố cục

- Khung thiết kế 393 × 852 (`lib/core/utils/design_scale.dart`). Màn dựng theo ảnh mẫu scale bằng `context.sx` (ngang), `context.sy` (dọc), `context.ss` (cạnh nhỏ hơn).
- Lề ngang mỗi màn `AppSpacing.screenH` (20), tôn trọng safe area; vùng chạm tối thiểu 44 × 44.
- Card: `AppRadius.cardMD` (16) + `AppShadows.card`, nền `surface`. Button và chip bo pill.
- Điều hướng bằng `go_router`, đường dẫn lấy từ `RouteNames` (`lib/core/router/route_names.dart`).

## Widget dùng chung (`lib/shared/widgets/`)

`PrimaryButton`, `SecondaryButton`, `ProvaLogoMark` / `ProvaWordmark`, `SectionHeader`, `StatusAvatar`, `SkillChip`, `CategoryBadge`, `MatchScoreChip`, `VerifiedBadge`. Dùng lại trước khi viết widget mới; widget chỉ một feature dùng thì đặt trong `lib/features/<feature>/presentation/widgets/`.

## Nội dung

- Chữ hiển thị tiếng Việt, giữ thuật ngữ Web3 tiếng Anh khi cần (AI Matching, Smart Contract, NFT Ownership).
- Tiền thật là VND (ADR-011). Ví crypto chỉ là demo trên Fuji, phải gắn nhãn demo.

## Lệch giữa code và quy tắc (sửa khi chạm tới)

- Còn sót tím-xanh cũ `#3B5BFF` ở `info`, `borderFocus`, `matchMid` và bóng `cardElevated`, `button`; đích là `brandCobalt`.
- Nhiều màn trong `lib/features` còn viết `Color(0x…)` và `TextStyle` trực tiếp để khớp ảnh mẫu; khi sửa màn nào thì đưa màu, chữ của màn đó về token.
- Màn Job dùng dữ liệu mẫu tại máy (`lib/features/jobs/data/job_preview.dart`), giá bằng USDT/AVAX; khi nối backend đổi sang VND theo ADR-011.
