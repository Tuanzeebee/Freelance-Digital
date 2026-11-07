# Màn hình tham chiếu của Prova Mobile

Các kích thước bên dưới là khung đo riêng của từng bản dựng. `DesignScale` 393 × 852 là helper chung. Khi sửa màn đang khớp ảnh, đọc cách màn đó tính tỉ lệ trước khi đổi kích thước. Khi dựng màn mới, dùng constraint, safe area và token theo `apps/mobile/DESIGN.md`.

## Welcome

- `OnboardingScreen` là màn khởi đầu ở `RouteNames.onboarding` (`/`). Nền navy phủ toàn khung, ảnh `backgroundwelcome.png` vừa theo chiều rộng và mờ ở đáy bằng `ShaderMask`. Logo ở phía trên, bên dưới là headline trắng và xanh sáng, mô tả, bốn dấu trang trí và CTA xanh đặc “Bắt đầu”.
- Khung 359 × 817, chiều rộng nội dung giới hạn 430. `SafeArea` bảo vệ nội dung, `LayoutBuilder` chừa chỗ cho CTA tối thiểu 48 px trước khi co khối chữ trên màn thấp. CTA dùng `context.go(RouteNames.login)`.
- Dùng `ProvaHeroIcon` và `PaginationDots` khi nối tiếp mẫu Welcome. Dấu trang ở màn này là chỉ báo tĩnh.

[Nguồn Welcome](../../../../apps/mobile/lib/features/onboarding/presentation/onboarding_screen.dart) · [Test căn chỉnh](../../../../apps/mobile/test/screen_alignment_test.dart)

## Login

- `LoginScreen` ở `RouteNames.login` (`/login`) dùng nền `backgroundlogin.png` trên hero navy. Logo và tiêu đề nằm trên hero, dưới là panel sáng bo góc trên với ba nhóm Email, Ví và Đăng nhập nhanh. Mỗi nhóm có nhãn và mô tả, các pill nhà cung cấp xuống dòng khi thiếu chỗ, phần điều khoản nằm cuối panel.
- Khung 384 × 784, chiều rộng nội dung tối đa 430. Hero tăng chiều cao theo text scale và inset trên. Cả hero và panel nằm trong nội dung cuộn để điều khoản và các lựa chọn vẫn tới được ở màn thấp.
- Từ selector, push `RouteNames.loginEmail`, `RouteNames.loginWallet` hoặc `RouteNames.loginSocial` để giữ đường quay lại. Ví và social có thể nhận query `provider` (`core`, `metamask`, `okx`, `google`, `github`). Ba màn con dùng `AuthOptionScaffold`. Email có form và ô OTP mẫu, ví và social có lựa chọn provider và phản hồi preview.

[Nguồn selector](../../../../apps/mobile/lib/features/auth/presentation/login_screen.dart) · [Scaffold form](../../../../apps/mobile/lib/features/auth/presentation/widgets/auth_option_scaffold.dart) · [Test selector](../../../../apps/mobile/test/login_screen_test.dart) · [Test form](../../../../apps/mobile/test/auth_options_test.dart)

## Trang chủ marketplace

- `HomeScreen` ở `RouteNames.home` (`/home`) lấy khung 354 × 817. Nội dung cuộn dọc theo thứ tự `HomeAppBar`, lời chào, ô tìm kiếm, hàng danh mục cuộn ngang, `HeroCard` navy có artwork bên phải, chấm chỉ báo, “Sản phẩm nổi bật”, dãy `ProjectCard` cuộn ngang và lối tắt Job.
- Dùng cùng lề cho logo, tìm kiếm, hero và đầu danh sách. Thẻ sản phẩm có ảnh, nút yêu thích độc lập, tên, giá VND màu xanh và điểm đánh giá. Giữ trạng thái rỗng khi tìm kiếm không có kết quả. Tìm kiếm lọc tên mẫu, chip danh mục đổi trạng thái chọn tại chỗ.
- `HomeBottomNav` nằm trong `Scaffold.bottomNavigationBar` và có safe area đáy. Tab thường đổi index tại chỗ. “Đăng bán” dẫn sang preview NFT. CTA hero, thẻ sản phẩm và “Xem tất cả” cùng dẫn tới `RouteNames.projectDetail` trong bản preview.

[Nguồn trang chủ](../../../../apps/mobile/lib/features/home/presentation/home_screen.dart) · [Widget trang chủ](../../../../apps/mobile/lib/features/home/presentation/widgets/) · [Test trang chủ](../../../../apps/mobile/test/home_screen_test.dart)

## Chi tiết sản phẩm

- `ProjectDetailScreen` ở `RouteNames.projectDetail` (`/project`) lấy khung 353 × 817. Dùng chung lề cho toolbar, ảnh chính, thumbnail, nội dung và thanh mua. Thứ tự đọc là toolbar quay lại/yêu thích/chia sẻ, ảnh chính với bộ đếm, thumbnail cuộn ngang, tên và giá, người bán, thống kê, chip công nghệ, panel xác thực và mô tả mở rộng.
- Thumbnail có viền cobalt khi được chọn, kèm nhãn và trạng thái `Semantics`. Dùng `Wrap` cho giá hiện tại, giá gạch và mức giảm. Giữ tín hiệu xác thực trong panel xanh nhạt với icon, tiêu đề và mô tả. Yêu thích, theo dõi và mở rộng mô tả là state cục bộ.
- Thanh mua nằm ngoài cuộn, có `SafeArea(top: false)`. “Nhắn tin” đang disabled, “Mua ngay” dẫn sang `RouteNames.nftOwnership` để xem preview NFT. Khi vào thẳng `/project`, nút quay lại về trang chủ nếu router không có màn trước. Nút chia sẻ hiện sao chép tên sản phẩm.

[Nguồn chi tiết](../../../../apps/mobile/lib/features/project/presentation/project_detail_screen.dart) · [Widget media](../../../../apps/mobile/lib/features/project/presentation/widgets/product_media.dart) · [Test chi tiết](../../../../apps/mobile/test/product_detail_test.dart)

## Đối chiếu bản preview

- `HomeArtwork`, `ProductMedia` và `LoginReferenceIcon` cắt các vùng ảnh mẫu để lấy artwork, ảnh sản phẩm hoặc icon thương hiệu. Dùng asset riêng cho artwork và media mới. Giữ văn bản, nút và trạng thái tương tác dưới dạng widget.
- Màu xanh cục bộ như `#0067FF`, CTA xanh đặc, chữ Inter và kích thước cố định theo ảnh là các lựa chọn của bản preview. Khi bổ sung thành phần mới, lấy màu và kiểu chữ từ theme. Khi chuẩn hóa một màn có sẵn, đối chiếu bố cục và các test trước khi đổi token.
- Nếu cần so hình selector hoặc các form đăng nhập, dùng công cụ render có sẵn và ảnh preview trong repo.

[Router](../../../../apps/mobile/lib/core/router/app_router.dart) · [Thiết kế mobile](../../../../apps/mobile/DESIGN.md) · [Công cụ render login](../../../../apps/mobile/tool/render_login.dart) · [Ảnh preview login](../../../../docs/ui/login-preview/)
