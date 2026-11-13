# Prova landing — kiểm tra toàn trang ngày 12/11/2026

## Implementation integrity

Landing giữ nhận diện Prova, ba nhóm người dùng, năm giá trị sản phẩm và các CTA theo hành trình hiện có. Công nghệ nền tảng nằm ngay sau Hero. VietQR vẫn ghi Test; ví crypto vẫn ghi Demo Fuji. Không thay đổi quyền, session, onboarding hoặc nghiệp vụ thanh toán.

Theo ảnh owner cung cấp, đã bỏ CTA **Bắt đầu ngay trên header** và toolbar **trái / reset / phải** của gallery. Điều hướng chính và CTA trong nội dung được giữ. Gallery tiếp tục nhận kéo ngang, cuộn, phím trái/phải và Home; hướng dẫn bàn phím được nối vào accessible description.

## Kết quả detector

Dùng skill Impeccable 4.8.0 trong repository, engine **0.1.18**. Đây là lượt quét mới sau khi owner cài extension; không dùng kết quả engine cũ của lượt thiết kế trước.

| Bề mặt | Trước sửa | Sau sửa |
| --- | ---: | ---: |
| Toàn trang desktop, 1440 × 900 | 58 findings | 0 |
| Toàn trang mobile, 390 × 844 | 32 findings | 0 |
| Source các file UI đã thay đổi | — | 0 |

Finding là số lần detector phát hiện, có lặp giữa selector và viewport, không phải số lỗi nghiệp vụ độc lập. JSON gốc: [desktop](desktop.json), [mobile](mobile.json), [desktop sau sửa](desktop-final.json), [mobile sau sửa](mobile-final.json), [source sau sửa](source-final.json).

Lượt source ban đầu quét cả thư mục `landing` còn bắt ba cảnh báo cũ trong `DocsView.tsx` và `ProductPage.tsx`. Hai màn đó không thuộc landing `/` đang yêu cầu và không được sửa trong lượt này. Kết quả 0 ở trên không có nghĩa toàn bộ ứng dụng đã được audit.

## Các vấn đề đã xử lý

| Mức | Vấn đề và ảnh hưởng | Cách xử lý |
| --- | --- | --- |
| P1 | Chữ accent ở theme tối có tỷ lệ 3,29–4,45:1; chữ trắng trên nút đăng nhập đạt 3,68:1. Khó đọc trên card/badge. | Thêm token `--landing-accent-ink`, dùng xanh đậm ở theme sáng và xanh sáng ở theme tối. Nút đăng nhập trên landing giữ cobalt cố định với chữ trắng. Kiểm tra riêng popup ngôn ngữ và menu mobile khi mở. |
| P2 | Chữ mang nội dung trong preview Marketplace, nhãn file và sơ đồ chỉ 8–10px ở một số breakpoint. | Tăng tối thiểu lên 11px; thông báo beta và facts trên điện thoại dễ đọc hơn. Chỉ hình mã nguồn trang trí, đã ẩn khỏi accessibility tree, giữ tỷ lệ minh họa. |
| P3 | Mười cảnh báo khung lồng nhau ở visual nhóm người dùng, giá trị và hành trình. | Bỏ card trắng/shadow bên trong; Marketplace giữ một khung ứng dụng, danh sách Asset không lặp thêm viền card. |
| P3 | Wordmark dùng gradient và còn class `undefined` ở hai preview. | Wordmark dùng một màu theo theme; bỏ hai tham chiếu CSS không tồn tại. |
| P3 | Vùng bấm menu chưa đồng đều. | Đặt nút/ngôn ngữ/link menu mobile tối thiểu 44px; panel có thể cuộn ở màn hình thấp. |

## Đánh giá trong phạm vi landing

| Hạng mục | Điểm / 4 | Căn cứ |
| --- | ---: | --- |
| Accessibility | 3 | Nhãn, focus gallery, bàn phím, reduced motion và tương phản được kiểm tra; chưa phải chứng nhận WCAG hay đánh giá bằng screen reader thực tế. |
| Performance | 3 | Renderer tải động, render theo nhu cầu, DPR giới hạn và cleanup được giữ; không đo FPS trên GPU điện thoại thật. |
| Theming | 4 | Hero/navy cố định theo thiết kế; phần nội dung, chữ accent và các menu có kiểm tra sáng/tối. |
| Responsive | 4 | 320, 390, 768, 1024, 1440px không tràn ngang; tương tác cảm ứng được tổng hợp qua Chromium CDP. |
| Implementation integrity | 4 | Nội dung, thương hiệu và đường đi CTA hiện có được giữ; các nhóm cảnh báo đã được đối chiếu và xử lý. |
| **Tổng** | **18/20** | **Excellent trong phạm vi kiểm tra này** |

## Bằng chứng kiểm tra

- [59 tests liên quan](tests.log) pass; [9 tests Header](header-final-tests.log) pass sau thay đổi Header cuối. Bao gồm session restore, CTA qua đăng nhập/onboarding và các trạng thái gallery.
- [Production build](build.log) pass, gồm kiểm tra TypeScript. ESLint các component TSX đã sửa pass.
- [Browser report](browser/report.json) và [log](browser-qa.log): kiểm tra viewport, điều khiển đã bỏ, pixel render khi kéo/cuộn/bàn phím, context recovery, ngôn ngữ/theme/menu, reduced motion và WebGL fallback. So sánh tương phản chữ trên nền được tính từ CSS ở cả hai theme và trạng thái menu mở.
- Lượt browser cuối pass toàn bộ: sáu trạng thái tương phản đều không còn failure, không có uncaught browser error. Phép đo menu chờ opacity của menu và các mục đạt trạng thái mở hoàn toàn, tránh đánh giá mẫu đang fade như màu chữ tĩnh.
- Kiểm tra cảm ứng dùng Chromium với sự kiện CDP thật trong môi trường giả lập; chưa kiểm tra thiết bị cầm tay vật lý. Một lần kiểm tra pixel theo timeout cố định không ghi nhận thay đổi; [tái hiện riêng](touch-diagnostic.json) ghi nhận pointer events và pixel đổi đúng. Harness sau đó chờ frame render hoàn tất trong giới hạn 5 giây thay vì giả định GPU luôn hoàn tất sau 650ms.
- Kiểm tra browser dùng anonymous API fixture; không phát sinh giao dịch thật. Các hành vi session/CTA được kiểm tra bằng unit test.
- [Graphify update](graphify.log) hoàn tất. Cảnh báo parser Android Gradle có sẵn không thuộc phạm vi thay đổi web này.

## Ảnh sau sửa

- [Desktop](browser/desktop-1440.png), [desktop toàn trang](browser/viewport-1440.png), [desktop khi cuộn](browser/desktop-scrolled.png).
- [Mobile 390px](browser/mobile-390.png), [mobile toàn trang](browser/viewport-390.png), [mobile 320px](browser/mobile-320.png).
- [English + dark theme](browser/english-dark.png), [reduced motion](browser/reduced-motion.png), [WebGL fallback](browser/webgl-fallback.png).

Không còn P0/P1 được xác nhận đang mở trong phạm vi landing đã kiểm tra. Kết quả detector không thay thế việc xem giao diện và thử tương tác; cả hai đã được thực hiện trong lượt này.
