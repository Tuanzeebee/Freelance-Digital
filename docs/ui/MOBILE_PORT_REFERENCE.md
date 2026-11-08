# Đối chiếu màn chuyển từ web sang mobile

Template gốc: `.agents/skills/flutterprova/references/screens.md` (commit `2ee6bba6`), không sửa file đó để khớp UI. Giá trị dưới đây đọc từ code của hai màn mẫu đang chạy:

- Trang chủ: `apps/mobile/lib/features/home/presentation/home_screen.dart`, `widgets/project_card.dart`, ảnh `assets/images/home_reference.png` (354 × 817).
- Chi tiết sản phẩm: `apps/mobile/lib/features/project/presentation/project_detail_screen.dart`, ảnh `assets/images/product_reference.png` (353 × 817).

Màn mới chọn mẫu gần nhất: Marketplace và Đơn hàng của tôi theo Trang chủ; Thanh toán và Chi tiết đơn theo Chi tiết sản phẩm.

## CP1: Giá trị trích từ template

### Hệ kích thước

| Mục | Giá trị | Nguồn |
| --- | --- | --- |
| Hệ số | `scale = bề ngang / 354` (Trang chủ), `/ 353` (Chi tiết). Chỉ nhân kích thước hình học (padding, cao, bo, icon); cỡ chữ không nhân | home_screen:66, project_detail:49 |
| Bề ngang tối đa | Nội dung tối đa 430 (Welcome, Login). Màn mới giới hạn `scale` theo 430 và căn giữa | screens.md |
| Lề ngang | `20 × scale` | home_screen:73, project_detail:50 |
| Lề trên | `max(57 × scale, safe area top)` (Trang chủ), `max(46 × scale, safe area top)` (Chi tiết) | home_screen:84, project_detail:60 |
| Chữ phóng to | Chiều cao ô tìm, chip nhân `max(1, textScale / 1.5)` | home_screen:124, 172 |

### Màu

| Token | Hex | Dùng ở template |
| --- | --- | --- |
| `blue` | `#0067FF` | Chip chọn, giá, link, viền focus, icon nhấn, tick xác minh |
| `ctaBlue` | `#0B67FF` | Nền nút "Mua ngay" |
| `ink` | `#071330` | Chữ chính, icon nút header |
| `muted` | `#7281A0` | Chữ phụ, icon thống kê, chevron |
| `cardMeta` | `#657596` | Dòng cuối thẻ sản phẩm |
| `iconMuted` | `#68799B` | Icon trong ô tìm |
| `hint` | `#9DAAC3` | Gợi ý ô tìm |
| `strike` | `#98A5BF` | Giá gạch |
| `chipText` | `#485B7F` | Chữ chip chưa chọn |
| `chipBg` / `chipBorder` | `#F5F7FB` / `#E8EDF6` | Chip chưa chọn |
| `searchFill` / `searchBorder` | `#F8FAFE` / `#DCE3F0` | Ô tìm |
| `cardBorder` | `#EDF0F7` | Viền thẻ sản phẩm |
| `thumbBg` | `#EDF1FA` | Nền ảnh thẻ |
| `headerButtonBg` | `#FAFBFD` | Nút tròn header |
| `tonalBg` | `#F5F7FB` | Nút "Nhắn tin" ở thanh đáy |
| `panelBg` / `panelIconBg` | `#EBF3FF` / `#DCEBFF` | Panel xác thực, vòng icon |
| `tagBg` / `tagText` | `#F0F3F9` / `#536589` | Tag công nghệ |
| `successBg` / `successText` | `#E4F9EF` / `#00A875` | Nhãn giảm giá |
| `outlineBorder` | `#8FBDFF` | Viền nút "Theo dõi" |
| `statDivider` | `#E5EAF3` | Vạch ngăn thống kê |
| `barBorder` | `#F0F3F8` | Viền trên thanh đáy |
| `dotInactive` | `#CED7EA` | Chấm chỉ báo |
| nền trang | `#FFFFFF` | Cả hai màn |

### Chữ

Mọi chữ đi qua `AppTypography.sized(n)`: dưới 17 là Inter, từ 17 là Plus Jakarta Sans. Hàm chữ của màn Chi tiết: `sized(size).copyWith(weight, color = ink, height = 1.3)`.

| Phần tử | Cỡ / độ đậm / line-height / màu |
| --- | --- |
| Tên sản phẩm (Chi tiết) | 18 → 17 / w700 / 1.39 / ink |
| Giá lớn | `sized(20, base: price)` / blue |
| Tiêu đề mục ("Sản phẩm nổi bật") | 16 / w700 / 1.375 / ink |
| Tiêu đề mục ("Mô tả sản phẩm") | 14 / w700 / 1.3 / ink |
| Link ("Xem tất cả", "Xem thêm") | 12 / w400 (Trang chủ), w600 (Chi tiết) / blue |
| Ô tìm, chữ và gợi ý | 12 / w400 / ink, hint |
| Chip | 12 / w600 khi chọn, w400 khi chưa chọn |
| Tên thẻ | 12.5 / w600 / 1.35 / ink |
| Giá thẻ | `sized(15, base: price)` / 1.4 / blue |
| Dòng cuối thẻ | 12 / w400 / 1.3 / cardMeta |
| Tên người bán | 14 / w600 / ink |
| Dòng phụ | 12 / w400 / muted |
| Thống kê | 11.5 / w400 / muted |
| Tag | 10.5 / w400 / tagText |
| Tiêu đề panel | 11.5 / w700 / ink |
| Mô tả panel | 9.5 / w400 / muted |
| Đoạn mô tả | 12.5 / w400 / 1.5 / muted |
| Nút CTA | 14 / w600 / trắng |
| Nút viền | 11 / w600 / blue |

### Component (kích thước nhân `scale`)

| Component | Giá trị |
| --- | --- |
| Nút tròn header | 34 × 34, `IconButton.filled`, nền headerButtonBg, icon ink, padding 0; các nút cách nhau 6 |
| Ô tìm | Cao 42, bo 16, viền 1px searchBorder (focus 1px blue), nền searchFill, contentPadding 0; icon trước `search_rounded` 21 iconMuted, icon sau `tune_rounded` 21 iconMuted |
| Chip danh mục | Rộng 86 (chip đầu) / 83, cao 35, bo 15, padding 0, cách nhau 8. Chọn: nền và viền blue, chữ trắng. Chưa chọn: nền chipBg, viền chipBorder, chữ chipText |
| Thẻ sản phẩm | Rộng 130, nền trắng, bo 11, viền 1px cardBorder, không shadow. Ảnh cao 88, nền thumbBg. Nút yêu thích tròn trắng 32, cách trên 6, cách phải 4, tim 18 blue (`favorite_border_rounded` / `favorite_rounded`). Phần chữ padding trái 6, trên 8, phải 4, dưới 10; khoảng cách tên→giá 4, giá→dòng cuối 5; icon dòng cuối 16, cách chữ 2 |
| Khoảng cách thẻ | 10 |
| Panel | Nền panelBg, bo 13, padding dọc 14, ngang 13, các hàng cách 7. Hàng: vòng 34 nền panelIconBg, icon 23 blue, cách 9, chevron 17 muted |
| Tag | Nền tagBg, bo 12, padding 10 × 4, cách 5 |
| Nút viền | Viền 1px outlineBorder, bo 8, cao tối thiểu 30, padding ngang 12, chữ blue |
| Thanh đáy | Nền trắng, viền trên 1px barBorder, padding lề ngang × 8 dọc, `SafeArea(top: false)` |
| Nút tonal | 50 × 52, nền tonalBg, bo 13, icon 22 blue |
| Nút CTA | `FilledButton`, nền ctaBlue, cao 52, bo 13, padding dọc 14, icon 21 bên trái, không gradient, không shadow |
| Hàng thống kê | Icon 13 muted, cách chữ 4; vạch ngăn 1 × 14, statDivider, cách hai bên 13 |
| Khoảng cách dọc | Header → nội dung 12; ô tìm → chip 12; tiêu đề mục → nội dung 13 (Trang chủ) / 9 (Chi tiết); giữa các khối 13–21 |

### Icon

Material Icons của Flutter, kiểu `_rounded` cho điều hướng và hành động (`arrow_back_rounded`, `favorite_border_rounded`, `ios_share_rounded`, `search_rounded`, `tune_rounded`, `arrow_forward_rounded`, `star_rounded`, `verified_rounded`, `auto_awesome_rounded`, `chevron_right_rounded`), kiểu `_outlined` cho thông tin (`sms_outlined`, `shopping_bag_outlined`, `inventory_2_outlined`, `schedule_outlined`, `verified_user_outlined`).

### Không có trong template, đề xuất bằng token trên

| Phần | Đề xuất |
| --- | --- |
| Tiêu đề trên header (Đơn hàng, Thanh toán, Chi tiết đơn) | Cạnh nút tròn, kiểu tiêu đề mục 16 / w700 / ink |
| Ảnh chưa có | Khung thumbBg, icon loại tài sản ở giữa, màu hint |
| Dòng cuối thẻ Marketplace (thay sao giả) | Icon loại tài sản 16 cardMeta, chữ "Loại • Giấy phép" 12 cardMeta, tick `verified_rounded` 14 blue khi đã đăng ký on-chain |
| Tab Đã mua / Đã bán | Chip danh mục |
| Chip bộ lọc đang áp dụng | Tag, thêm icon `close_rounded` 14 tagText |
| Nút phụ có chữ (Xoá bộ lọc…) | Nút tonal: nền tonalBg, bo 13, cao 52, chữ 14 / w600 / blue |
| Sheet lọc, sắp xếp, khiếu nại | Nền trắng; tiêu đề 16 / w700; nhãn mục 14 / w700; chip, nút CTA, nút tonal như trên |
| Ô nhập nhiều dòng | Kiểu ô tìm (searchFill, searchBorder, bo 16, focus blue) |
| Công tắc | Track bật blue |

### Đã chốt ngoài template (owner, 08/11/2026)

| Giá trị | Chốt | Dùng ở |
| --- | --- | --- |
| Màu cảnh báo | Nền `#FFF4DC`, chữ `#8A5300` (họ `AppColors.warning`) | Chip "Đang khiếu nại", ghi chú "Giữ nguyên nội dung chuyển khoản" |
| Màu nguy hiểm | `#EF4444` (`AppColors.error`) | Nút "Huỷ đơn", "Gửi khiếu nại" |
| Dòng cuối thẻ Marketplace | Giữ một dòng, cắt bằng dấu … khi thẻ hẹp | Thẻ Marketplace |

## Hiện trạng các màn đã chuyển

| Màn | Route | Nguồn | Test |
| --- | --- | --- | --- |
| Marketplace | `RouteNames.marketplace` (`/marketplace?q=&type=`) | `features/marketplace/presentation/marketplace_screen.dart` | `test/marketplace_screen_test.dart` |
| Thanh toán | `RouteNames.checkout` (`/checkout/:assetId`) | `features/orders/presentation/checkout_screen.dart` | `test/orders_flow_test.dart` |
| Đơn hàng của tôi | `RouteNames.orders` | `features/orders/presentation/my_orders_screen.dart` | `test/orders_flow_test.dart` |
| Chi tiết đơn | `/orders/:orderId` | `features/orders/presentation/order_detail_screen.dart` | `test/orders_flow_test.dart` |

- Marketplace mở từ Trang chủ (nhấn tìm trên bàn phím, chip danh mục, "Xem tất cả"). Chức năng: tìm theo tên và tag, lọc loại tài sản, sheet lọc (giá, giấy phép, chỉ on-chain) báo trước số kết quả, chip bộ lọc đang áp dụng, sắp xếp 5 kiểu. Dữ liệu mẫu ở `features/marketplace/data/marketplace_preview.dart`, field theo `PublicAsset`.
- Thanh toán mở từ "Mua ngay". Chỉ VietQR (ví Fuji tắt theo ADR-011). Chờ chuyển khoản: nhãn xem trước, đếm ngược 15 phút, QR mẫu, thông tin chuyển khoản có nút sao chép, cảnh báo nội dung, huỷ đơn; hết hạn hoặc huỷ thì tạo đơn mới.
- Đơn hàng của tôi mở từ Hồ sơ → Hoạt động của tôi. Tab Đã mua / Đã bán. Chi tiết đơn: trạng thái, mã đơn, tiến trình 3 bước, hạn khiếu nại, ghi chú theo trạng thái và vai trò, tải gói, link NFT khi on-chain, thông tin đơn, lịch sử hash chain; người mua trong thời gian khiếu nại có "Khiếu nại" và "Xác nhận đã nhận".
- Trạng thái đơn do `OrdersPreview` giữ, đồng hồ inject được để test hết hạn.
- Ảnh preview: `docs/ui/port-preview/`, render bằng `flutter test --no-pub tool/render_screens.dart`.
