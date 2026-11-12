# Prova — kiểm tra cảnh báo và cuộn landing `/`

## Chẩn đoán đã xác nhận

1. **ScrollTrigger bị bỏ qua ở lần mount đầu.** Hook layout của gallery chạy trước lúc React gắn ref của section cha; `sectionRef.current` còn `null`, nên callback kết thúc. Bộ đo WebGL ghi nhận 3.042 draw calls khi xoay bằng phím nhưng **0 draw calls khi cuộn**. Test hồi quy dựng đúng thứ tự ref cha/con đã fail trước sửa và pass sau sửa.
2. **Biên dịch shader trong lượt cuộn đầu.** Sau khi sửa liên kết cuộn, khối kính đi vào camera phản chiếu và phát sinh thêm hai lần compile shader + một lần link program. Hai lượt đo ghi nhận long task **288ms** và **135ms**; cuộn ngược không phát sinh shader mới. [Bằng chứng sau khi chỉ sửa liên kết](after-binding.json), [đo shader riêng](shader-diagnostic/report.json).
3. **Điểm kết thúc animation không trùng điểm nhả sticky.** Range cũ lấy `bottom bottom`, chênh với chiều cao thực của sticky stage. Khi animation hoạt động, hàng Asset còn đi qua nhãn người dùng và gợi ý cuộn.

## Thay đổi

- Tìm section từ DOM của gallery nếu ref cha chưa sẵn sàng. Giữ cleanup GSAP theo media query và khi unmount.
- Tính range từ `section.offsetHeight - sticky.offsetHeight`; scrub 0,35s. Copy desktop dịch lên tối đa 80px, gợi ý kéo/cuộn mờ đi để nhường chỗ cho hàng Asset. Mobile vẫn có vùng gallery riêng và cuộn native.
- Chuẩn bị shader bằng `compileAsync` cho camera chính, camera phản chiếu và các mặt kính trước khi bật tương tác. Giữ artwork HTML trong lúc chuẩn bị. Nếu chuẩn bị lỗi/unmount thì dispose và giữ fallback hoạt động. Vật liệu kính, phản chiếu, geometry và DPR không bị giảm.
- Nhãn mang nội dung ở preview tối thiểu 12px; bỏ glow/filter trang trí ở thumbnail code/3D/âm thanh, dùng token theo theme. Tăng chữ của fallback mobile lên 11px. Mã nguồn nhỏ bên trong ảnh minh họa vẫn là artwork, đã ẩn khỏi accessibility tree.

## Đo sau sửa

Môi trường: Chromium headless, **GPU NVIDIA RTX 3050 Laptop qua D3D11**, viewport 1440×900, DPR 1,5. Dùng gesture cuộn gốc qua CDP, không dùng SwiftShader cho phép đo hiệu năng. [JSON đầy đủ](after/report.json).

| Chỉ số | Lượt cuộn xuống sau sửa |
| --- | ---: |
| Compile/link shader phát sinh | **0** |
| Long task trên main thread | **0** |
| Frame time P95 | **7,1ms** |
| Draw calls khi cuộn qua hero | **17.186** — 3D đã thực sự cập nhật |
| Draw calls khi cuộn phần nội dung ngoài hero | **0** — gallery ngừng render |

Cuộn ngược: 0 shader mới, 0 long task, P95 7,1ms. Xoay bằng phím vẫn có render thực. Đây là kết quả trên cấu hình đo này; không phải cam kết FPS trên mọi thiết bị. Một khoảng frame trên 34ms vẫn xuất hiện trong mẫu cuộn xuống, nên không diễn giải thành “mọi frame đều hoàn hảo”.

## Đối chiếu ảnh extension

Ảnh owner gửi có card trắng lồng trong visual và khung Marketplace dày. Bản `/` được đo hiện tại có `previewBorder: 0px`, nhãn 12px và khung ứng dụng mảnh. Vì chưa có origin đầy đủ của ảnh, không quy kết nguyên nhân khác phiên bản cho cache hay deploy.

Con số **117 anti-patterns** của extension không được xem là 117 lỗi nghiệp vụ độc lập. Nhãn màu sắc/glow cần đối chiếu với thương hiệu Prova và nội dung minh họa. Những glow thừa và chữ nhỏ đã được cải thiện; màu navy/cobalt nhận diện được giữ.

Impeccable engine 0.1.18 trên bản local đã build: [source](source.json), [desktop 1440×900](desktop.json), [mobile 390×844](mobile.json) đều **0 findings**. Kết quả này thuộc các target trên, không khẳng định extension ở tab khác sẽ có cùng số đếm.

## Kiểm tra

- [62 tests liên quan](tests.log) pass, gồm test mới cho thứ tự ref/layout effect, range sticky, render theo progress, shader đang chuẩn bị khi unmount và shader lỗi.
- [Production build](build.log) pass, gồm kiểm tra TypeScript. ESLint component và test đã sửa pass.
- [Browser QA](browser/report.json) và [log](browser-qa.log) pass trên 320, 390, 768, 1024 và 1440px: kéo/xoay, Home/phím mũi tên, cuộn xuống/ngược, cảm ứng CDP, context loss/restore, reduced motion, WebGL fallback và menu/theme. Không có lỗi runtime/shader; sáu trạng thái kiểm tra tương phản đều không có failure.
- [Ảnh khi cuộn sau sửa](after/scroll-600.png), [trước khi dời copy](before-copy-shift.png), [hero đầu trang](after/hero.png).
- [Graphify update](graphify.log) chạy theo quy định repository; cảnh báo parser Android Gradle có sẵn nằm ngoài thay đổi web.

Không thay đổi session, role, đường đi CTA, API, thanh toán hoặc dependency.
