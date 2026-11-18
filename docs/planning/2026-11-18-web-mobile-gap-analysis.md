# Rà soát chênh lệch Web và Mobile, kế hoạch đưa tính năng lên Mobile (18/11/2026)

Nguồn đối chiếu: `main` tại `877b06ee`. Mobile thay đổi lần cuối ở `dfd73b4e` (13/11); từ đó web có thêm 73 commit.
Tài liệu trước: `docs/planning/2026-11-12-mobile-ui-gap-review.md` (các mục X1–X26, T1–T18 đã xử lý trong P0–P7, không lặp lại ở đây).

## 1. Kết luận

- Mobile đã phủ phần lớn luồng lõi bằng API thật: đăng nhập, hồ sơ, KYC, 2FA, job, NDA, đề xuất, hợp đồng, bàn giao, bảng task, Marketplace, mua VietQR, đơn hàng, tranh chấp, tài khoản nhận tiền, chat, gọi thoại/video, thông báo, FCM, ví.
- Khoảng cách chủ yếu đến từ các tính năng web thêm từ 13/11 đến 18/11: giấy phép theo gói (ADR-050), khiếu nại sau hoàn tất (ADR-053), báo cáo vi phạm (ADR-051), giỏ hàng (ADR-047), gói dịch vụ và AI Credit (ADR-048), cấp hồ sơ (ADR-049 và spec profile levels), hướng dẫn sử dụng (ADR-052).
- **Việc gấp không phải thêm màn mới.** Backend đã đổi trong khi mobile giữ logic cũ, nên 6 luồng đang sai (G01–G06), trong đó có một lỗi xoá dữ liệu người dùng (G01).
- **Backend gần như đủ.** Ngoài hai việc chỉ cần khi lên Google Play, phần phải sửa là 3 thay đổi nhỏ (BE-01 đến BE-03), không cần migration.
- Khuyến nghị thứ tự: Phase 0 sửa lệch, Phase 1–2 hoàn thiện luồng mua và sau mua, rồi mới mở rộng.

### Phạm vi kiểm chứng

| Đã làm | Chưa làm |
|---|---|
| Đọc code `apps/web`, `apps/mobile`, gateway và các service liên quan | Chưa chạy luồng trên điện thoại |
| So khớp endpoint bằng script (web 193, mobile 89, trùng 72), rồi kiểm tay vì mobile ghép đường dẫn bằng biến | Chưa tái hiện G01–G03 trên backend đang chạy; các kết luận này đọc từ code |
| Gọi API công khai của staging: cả 2 tài sản đang bán đều đã có dòng `licenses` | Staging chạy `e1c81cef`, chưa có các commit ADR-053 và ADR-054 |
| Đọc chính sách Google Play cho mục 5 | Chưa có ý kiến pháp lý; mục Play chỉ là cảnh báo cần xác nhận |
| Mốc mobile: `flutter analyze` không có lỗi, `flutter test` 542 test đều đạt | Bộ test hiện tại không phát hiện G01–G06 vì chưa có ca nào cho các hành vi mới này |

## 2. Feature Gap Analysis

Mức độ: **Cao** là sai dữ liệu, sai nghiệp vụ tiền hoặc chặn luồng chính; **TB** là thiếu hoặc gây hiểu nhầm nhưng có đường đi khác; **Thấp** là chưa tinh chỉnh.

### 2.1 Tính năng mobile đã có nhưng sai hoặc lạc hậu

| # | Mức | Hiện trạng mobile | Đúng theo web/backend | Bằng chứng |
|---|---|---|---|---|
| G01 | **Cao** | Lưu kỹ năng chỉ gửi `skill_id`; model không đọc `level`, `years` | `PUT /profiles/me/skills` thay toàn bộ, nên **xoá trình độ và số năm đã nhập trên web** | `profile_repository.dart:100`, `profile_models.dart:74`, `profile_usecase.go:474`, `skill_repository.go:209` |
| G02 | **Cao** | Mua chỉ gửi `asset_id`, `payment_method` | Người mua phải chọn gói, đồng ý điều khoản, gói Thương mại phải có tên dự án. Không gửi `license` thì server lấy gói rẻ nhất và bỏ qua cả điều khoản lẫn tên dự án | `orders_store.dart:317`, `escrow-service/.../licenses.go:52-77`, web `lib/orders.ts:316` |
| G03 | **Cao** | Sửa giá gửi `PATCH {price_vnd}` | Tài sản đã có `licenses` bị từ chối, phải gửi cả bộ `licenses`. Mọi tài sản đang bán trên staging đều thuộc nhóm này | `seller_repository.dart:96`, `market_usecase.go:132` |
| G04 | **Cao** | Hộp xác nhận nói "bạn không khiếu nại đơn này được nữa"; nút "Xác nhận đã nhận" | Vẫn báo lỗi được trong 14 ngày, số hoàn giới hạn ở phần đang giữ. Phải có bước đọc, tick, chờ 3 giây (ADR-053 D8, D10) | `order_detail_screen.dart:232,342` |
| G05 | **Cao** | Đơn `COMPLETED` không còn đường báo lỗi; không đọc `post_release` | Khối "Quyền lợi sau mua" và `POST /orders/:id/claims` | `orders_store.dart:191`, ADR-053 D1, D8 |
| G06 | **Cao** | 19 loại thông báo hiện "Bạn có thông báo mới" và bấm không mở gì, kể cả trên khay Android: 7 `dispute.*`, 6 `violation.*`, 4 `billing.*`, 2 `wallet.topup.*`. Người bán có thể lỡ hạn trả lời tranh chấp | Web có đủ câu chữ và đích đến | `notification_text.dart:121,152`, `notification-service/.../build_dispute.go`, web `lib/notifications.ts:260` |
| G07 | TB | Hết hạn mức đăng hiện "Bạn không có quyền thực hiện thao tác này" | `403 PROJECT_LIMIT_REACHED` kèm `{limit, active}`; web giải thích và mời gỡ bớt hoặc nâng gói | `api_exception.dart`, `job-service/.../handler.go:219`, `asset_handler.go:125` |
| G08 | TB | `LICENSE_SOLD_OUT`, `ALREADY_PURCHASED`, `OFFER_UNAVAILABLE`, `ORDER_OPEN`, `RAIL_UNAVAILABLE`, `SELF_PURCHASE`, `CLAIM_WINDOW_CLOSED` hiện nguyên câu tiếng Anh của server | Câu tiếng Việt theo mã lỗi | `api_exception.dart`, `escrow-service/.../handler.go:131-169` |
| G09 | TB | Form khiếu nại chỉ có lý do, tối đa 1000 ký tự | Có loại vấn đề (7 loại), tối đa 2000 ký tự, xác nhận quy định, đính kèm tệp ngay trong form | `order_detail_screen.dart:877`, web `DisputeForm.tsx`, `lib/orders.ts:18` |
| G10 | TB | Màn vụ việc không phân biệt `post_release`, không hiện số tiền yêu cầu và mức tối đa | Vụ `post_release` có `amount`, `max_amount`, đi thẳng vào xét duyệt | `cases_repository.dart:60`, ADR-053 D5, D6 |
| G11 | TB | Marketplace chỉ đọc 24 tài sản đầu, không có `cursor`; "Tài sản của tôi" dừng ở 50 | API có `next_cursor`; web tải tiếp theo trang | `market_repository.dart:123`, `seller_repository.dart:83`, web `lib/assets.ts:192` |
| G12 | TB | Ứng tuyển không kiểm hồ sơ | Web chặn khi thiếu tiêu đề hoặc kỹ năng và cho điền ngay tại chỗ. Backend không kiểm, nên mobile đang lách được quy tắc này | web `FreelancerApplyJobView.tsx:118`, `lib/profileLevel.ts` |
| G13 | TB | Giá hiện như giá cố định; đơn hàng hiện giấy phép của tài sản | `price_vnd` nay là "giá từ"; đơn có `license_tier`, `project_name` riêng | `project_detail_screen.dart:137`, `orders_store.dart:179`, ADR-050 D4 |
| G14 | TB | Tệp nhận trong chat chỉ hiện tên, không mở được; không gửi được tệp | Web gửi, tải, mở tệp | `conversation_screen.dart:269,645` |
| G15 | Thấp | Tài khoản `SANDBOX` thấy tài sản demo như hàng thường, mua bằng VietQR thì bị từ chối | Tài sản demo không nhận VietQR (ADR-054) | `market_repository.dart:27`, `order_usecase.go:97` |
| G16 | Thấp | Tài sản thật vẫn có câu "dữ liệu xem trước", "dữ liệu mẫu" trong hộp thông tin | Câu chữ cho dữ liệu thật | `project_detail_screen.dart:444,451` |
| G17 | Thấp | Tour trang chủ mở lại mỗi lần chạy app, không nhớ theo tài khoản | Web lưu ở `accounts.tours_seen` | `home_tour.dart`, ADR-052 |
| G18 | Thấp | Icon giỏ hàng ở trang chủ thực ra mở "Đơn hàng của tôi" | Sẽ gây nhầm khi có giỏ thật | `home_app_bar.dart:105` |

### 2.2 Chức năng web có, mobile chưa có

| # | Chức năng | ADR | API sẵn có | Khuyến nghị |
|---|---|---|---|---|
| F01 | Chọn gói giấy phép khi mua | 050 | `GET /assets/:id`, `GET /offers/:id/licenses`, `POST /orders` | Làm, Phase 1 |
| F02 | Giấy phép của tôi, chứng nhận, tra mã | 050 | `GET /me/licenses`, `GET /licenses/:code` | Làm, Phase 1 |
| F03 | Khiếu nại sau hoàn tất | 053 | `POST /orders/:id/claims`, luồng evidence | Làm, Phase 2 |
| F04 | Báo cáo vi phạm tài sản | 006, 051 | `POST /assets/:id/reports` | Làm, Phase 2 |
| F05 | Giỏ hàng, trả lần lượt | 047 | `/me/cart`, `/me/cart/:id` | Làm, Phase 3 |
| F06 | Cấp hồ sơ L1/L2/L3 | spec 16/11 | Dữ liệu `/profiles/me` | Làm, Phase 4 |
| F07 | Trình độ, số năm kỹ năng; đề xuất kỹ năng mới | 049 | `/profiles/me/skills`, `/profiles/me/skills/proposals` | Làm, Phase 4 |
| F08 | Hạn mức dự án | 048 | `/me/jobs/limit`, `/me/assets/limit` | Làm, Phase 4 |
| F09 | Hướng dẫn sử dụng lưu theo tài khoản | 052 | `PUT /me/tours/:id` | Làm gọn, Phase 4 |
| F10 | Xem gói, ví AI Credit, lịch sử | 048 | `/billing/me`, `/billing/plans`, `/billing/credits/transactions` | Làm, Phase 5 |
| F11 | Tối ưu brief/mô tả bằng AI Credit | 048 | `/billing/ai/quote`, `/billing/ai/generations` | Làm, Phase 5 |
| F12 | Mua, gia hạn gói | 048 | `/billing/checkout`, `/billing/invoices` | **Chờ quyết định D1, D2** |
| F13 | Sửa giá theo gói, sửa thông tin và ảnh tài sản | 050, 035 | `PATCH /assets/:id`, `/assets/:id/images*` | Làm một phần, Phase 6 |
| F14 | Thống kê tài sản | 003 | `/me/assets/analytics` | Bản đọc gọn, Phase 6 |
| F15 | Gửi và mở tệp trong chat | 034 | `/chat/conversations/:id/attachments*` | Làm, Phase 7 |
| F16 | Điểm phù hợp của ứng viên, logo job | 035 | `/matching/score`, `/jobs/:id/logo` | Làm, Phase 7 |

### 2.3 Màn web chưa nên lấy làm chuẩn

`SpendingDashboardView`, `FinancialReportExportView` và `StakeOverviewView` không gọi dữ liệu thật: không import `lib/` nào và số liệu nằm ngay trong component. Không chuyển sang mobile cho tới khi web nối API. Mobile đã có màn ví, thu nhập, chi tiêu tính từ đơn hàng thật.

## 3. Mobile Migration Analysis

### 3.1 Chuyển sang, thiết kế lại cho điện thoại

Giữ nguyên nghiệp vụ và API, không sao chép bố cục web.

| Chức năng | Thiết kế trên mobile |
|---|---|
| Chọn giấy phép | Bottom sheet từ nút "Mua": 1–3 thẻ gói có giá, quyền chính, số suất còn lại. Nút mua cố định ở đáy, hiện giá của gói đang chọn. Tên dự án chỉ hiện với Thương mại. Điều khoản mở rộng được, có ô đồng ý. Chỉ một gói thì bỏ bước chọn, vẫn giữ đồng ý điều khoản |
| Xác nhận hoàn tất | Sheet toàn chiều cao: điều sẽ thay đổi, ô "đã kiểm tra", nút bật sau 3 giây |
| Báo vấn đề, khiếu nại sau mua | Một form 3 bước cho cả hai giai đoạn: loại vấn đề, mô tả và bằng chứng (ảnh, tệp), số tiền và xác nhận. Tải tệp sau khi vụ đã mở; lỗi tải không chặn khiếu nại |
| Quyền lợi sau mua | Thẻ trong chi tiết đơn: còn N ngày, hoàn tối đa X, trạng thái khiếu nại |
| Giấy phép của tôi | Danh sách trong tab Đơn hàng; chi tiết có mã, nút sao chép và chia sẻ. Ghi rõ tên dự án là thông tin công khai khi tra mã |
| Giỏ hàng | Màn riêng có chọn nhiều món. Thanh toán thành chuỗi "Món 1/3", mỗi món một QR, tạo đơn khi tới lượt |
| Báo cáo vi phạm | Mục trong menu ⋯ ở chi tiết tài sản, mở form toàn màn hình |
| Cấp hồ sơ | Thẻ gọn ở Hồ sơ với danh sách việc còn thiếu; khi ứng tuyển, mở sheet điền đúng phần thiếu rồi quay lại form |
| Trình độ kỹ năng | Bottom sheet cho từng kỹ năng, không đặt thanh trượt trong danh sách dài |
| AI Credit | Sheet xác nhận có số Credit, cảnh báo nội dung gửi tới OpenAI, kết quả xem trước trước khi thay vào form |
| Hướng dẫn | Chỉ giữ tour trang chủ và một tour đăng job, không chuyển 15 tour web |

### 3.2 Giữ trên web

| Chức năng | Lý do |
|---|---|
| Đăng tài sản mới, đăng ký on-chain, phiên bản mới | Tệp lớn, cần ví và giao dịch on-chain; quyết định P5 vẫn đúng |
| Khai báo gói Độc quyền và giấy phép cũ | Hệ quả pháp lý lớn, nhập liệu dài |
| Soạn NDA, tải NDA PDF, so sánh phiên bản NDA | Cần đọc và so sánh văn bản dài |
| Prova Admin, duyệt KYC, xét xử tranh chấp, ví trọng tài | Công cụ nội bộ, cần màn lớn và ký EIP-712 |
| Ví testnet, nạp QR Sandbox (ADR-054) | Chỉ để demo, tắt mặc định. Mobile chỉ cần xử lý G15 |
| In hoá đơn, Stripe | In là tính năng trình duyệt; Stripe chỉ ở test mode |
| Landing, SEO, tài liệu, trang xác minh công khai | Là nội dung web; mobile có thể mở link |
| Ví ngoài MetaMask/OKX/Core | Đã để sau theo ADR-045 |

## 4. Backend Impact Analysis

API hiện tại đáp ứng toàn bộ Phase 0–7, trừ ba thay đổi dưới đây. Gateway đã định tuyến mọi endpoint cần dùng. `POST /auth/privy/exchange`, Bearer token, WebSocket và FCM không phải đổi.

| # | Service | Thay đổi | Vì sao | Migration |
|---|---|---|---|---|
| BE-01 | escrow-service | Khi tài sản có `licenses`, `POST /orders` bắt buộc `license` và `accept_terms`; bỏ nhánh tự chọn gói rẻ nhất | Đóng lỗ hổng G02 ở phía server. **Chỉ làm sau khi APK mới đã thay bản cũ**, và phải sửa E2E đang dùng API cũ, kiểm mọi luồng web đều gửi lựa chọn | Không |
| BE-02 | escrow-service | Nhận `terms_version` từ client, lệch với bản hiện hành thì trả `409 TERMS_CHANGED` | App cập nhật chậm hơn web. Không có kiểm tra này, server có thể ghi người mua đồng ý bản điều khoản họ chưa thấy | Không |
| BE-03 | user-service | Thêm id tour mobile vào `entity.TourIDs` (ví dụ `mobile-home`, `mobile-post-job`) | Id lạ bị `400 UNKNOWN_TOUR`; dùng chung `main` thì xem trên web sẽ tắt tour mobile | Không |

Chỉ cần nếu phát hành trên Google Play (Phase 8):

| # | Service | Thay đổi | Migration |
|---|---|---|---|
| BE-04 | user-service và các service giữ dữ liệu cá nhân | Yêu cầu xoá tài khoản từ app và web. Hiện chưa có endpoint. Phải xử lý tài khoản còn đơn, tranh chấp, hợp đồng; dữ liệu cần lưu theo luật phải được nêu rõ | Có |
| BE-05 | notification-service | Chặn người dùng trong chat. Hiện cả web và backend đều chưa có | Có |

Không cần làm: API riêng cho mobile, service mới, bản sao logic giấy phép ở backend, phân trang `/me/orders` (web cũng dùng 50 đơn mới nhất).

Ghi chú tài liệu: ADR-048 viết `/assets/me/limit`, `/jobs/me/limit`, còn route thật là `/me/assets/limit`, `/me/jobs/limit`. Dòng Mobile trong `CLAUDE.md` vẫn nói màn nghiệp vụ dùng dữ liệu preview, không còn đúng.

## 5. Quyết định cần owner chốt

> **Cập nhật 18/11/2026:** owner chọn lên Google Play, chỉ xem gói và dùng Credit, chỉ sửa giá và bật/tắt gói, duyệt ADR-053 sau khi hoàn thiện. Plan thực thi thay cho mục 6: `docs/superpowers/plans/2026-11-18-mobile-google-play-release.md`. Plan mặc định bản Play không bán tài sản trong app, nên chọn giấy phép khi mua, giỏ hàng, BE-01 và BE-02 tạm rời phạm vi.

| # | Câu hỏi | Khuyến nghị | Ảnh hưởng |
|---|---|---|---|
| D1 | Mobile có phát hành trên Google Play không, hay tiếp tục phát APK? | Chốt trước Phase 5 | Quyết định Phase 8 và cách bán gói |
| D2 | Có cho mua gói dịch vụ trong app không? | Trước mắt không: làm bản xem gói và dùng Credit. Nếu giữ APK, thêm VietQR sau | Google Play thường yêu cầu Play Billing cho hàng số dùng trong app, và không cho dẫn người dùng ra kênh trả tiền khác |
| D3 | Mua tài sản số bằng VietQR trong app có hợp lệ trên Play không? | Xin xác nhận chính sách trước khi nộp app | Ngoại lệ của Play khá hẹp: nội dung chỉ dùng được ngoài app. App hiện cho tải gói đã mua, nên cần xem xét kỹ |
| D4 | Người bán sửa giá theo gói trên mobile tới mức nào? | Chỉ sửa giá và bật/tắt Cá nhân, Thương mại, Mở rộng nhiều suất. Độc quyền để web | Phạm vi Phase 6 |
| D5 | ADR-053 và ADR-054 đang Proposed: có coi là chốt để mobile bám theo? | Duyệt ADR-053 trước Phase 2 | Tránh làm lại Phase 2 |

Nguồn chính sách: [Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en), [Understanding the Payments policy](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en), [User Generated Content](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en), [Account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en).

## 6. Implementation Plan

Độ phức tạp, ước lượng thô cho một người: **S** tối đa 2 ngày, **M** 3–5 ngày, **L** trên 5 ngày.

| Phase | Nội dung | Ưu tiên | Phức tạp | Phụ thuộc |
|---|---|---|---|---|
| 0 | Sửa lệch nghiệp vụ hiện có | P0 | M | Không |
| 1 | Mua theo giấy phép, chứng nhận | P0 | M | Phase 0 |
| 2 | Sau mua: xác nhận, báo vấn đề, vi phạm | P0 | M | Phase 1, D5 |
| 3 | Giỏ hàng, phân trang Marketplace | P1 | M | Phase 1 |
| 4 | Hồ sơ, kỹ năng, hạn mức, tour | P1 | M | Phase 0 |
| 5 | Gói dịch vụ, AI Credit | P2 | M, thành L nếu có mua gói | Phase 4, D1, D2 |
| 6 | Công cụ người bán | P2 | M | Phase 1, D4 |
| 7 | Tệp chat, điểm phù hợp, logo job | P2 | M | Không |
| 8 | Điều kiện lên Google Play | Theo D1 | L | D1, D3 |

Phase 1 và Phase 4 có thể làm song song sau Phase 0.

Quy tắc thực thi: mỗi phase viết task chi tiết khi bắt đầu, làm trực tiếp không dùng subagent, dừng để owner duyệt sau mỗi phase. Việc UI dùng skill `frontend-design` và `impeccable`, tuân theo `apps/mobile/DESIGN.md`. Giữ cấu trúc `data/ → providers/ → presentation/`, mỗi repository có bản API và bản preview. Không thêm dependency khi chưa hỏi; các phase dưới đây không cần gói mới.

### Phase 0: Sửa lệch nghiệp vụ hiện có

Xử lý G01, G03, G04 (câu chữ), G06, G07, G08, G15, G16.

**Mobile**
- `ProfileSkill` đọc `level`, `years`; lưu kỹ năng gửi lại đúng giá trị cũ của từng kỹ năng.
- `SellerAsset` đọc `licenses`. Tài sản có gói thì ẩn sửa giá nhanh, báo "Sửa giá theo gói trên web" cho tới Phase 6.
- Đổi câu trong hộp xác nhận cho đúng ADR-053.
- Thêm câu chữ và đích đến cho `dispute.*`, `violation.*` (mở `/cases/:no` khi có mã vụ); `billing.*`, `wallet.topup.*` có câu chữ, chưa có đích.
- Thêm thông báo cho các mã lỗi ở G07, G08.
- Đọc cờ `demo`, ẩn nút VietQR với tài sản demo. Sửa câu "dữ liệu mẫu".

**Backend:** không.

**Testing:** test repository cho payload kỹ năng và parse `licenses`; bảng test `notificationText` và `notificationRoute` cho đủ 19 loại; test `ApiException` theo mã; widget test màn tài sản có gói.

**Acceptance Criteria**
- Kỹ năng có trình độ và số năm đặt trên web, sau khi thêm hoặc bớt kỹ năng trên mobile, vẫn giữ nguyên giá trị.
- Không còn đường nào trên mobile gửi `PATCH {price_vnd}` cho tài sản có `licenses`.
- Cả 19 loại thông báo có câu riêng, kể cả trên khay Android; thông báo tranh chấp mở đúng vụ.
- Hết hạn mức hiện số `active/limit`, không còn "không có quyền".
- `flutter analyze` sạch, `flutter test` xanh, UAT trên máy thật.

### Phase 1: Mua theo giấy phép và chứng nhận

Xử lý G02, G13, F01, F02.

**Mobile**
- Model `AssetLicense` theo tier, giá, số suất, yêu cầu ghi nguồn; đọc `licenses` và `GET /offers/:id/licenses`.
- Sheet chọn gói; `OrdersStore.create` nhận `license`, `projectName`, `acceptTerms`; `openFor` so cả gói.
- Hiện "Từ X đ" khi có nhiều gói; đơn hàng hiện `license_tier`, `project_name`.
- Chuyển quyền lợi và điều khoản từ `lib/licenses.ts` sang Dart, kèm `termsVersion`.
- Màn Giấy phép của tôi và chi tiết chứng nhận; nhập mã để tra cứu.

**Backend:** BE-02 trước khi phát hành app; BE-01 sau khi APK mới đã được cài thay bản cũ.

**Testing:** bảng test đối chiếu quy tắc với web: Thương mại thiếu tên dự án, Cá nhân có tên dự án, hết suất, đã mua, đơn đang mở khác gói. Integration test escrow cho BE-01, BE-02. E2E `test/e2e` luồng mua từng gói.

**Acceptance Criteria**
- Mọi đơn tạo từ mobile có `license_tier`, `terms_version`, `terms_accepted_at`.
- Không mua được gói Thương mại khi thiếu tên dự án; gói hết suất không chọn được.
- Giá trên màn thanh toán đúng bằng `amount_vnd` của đơn.
- Sau khi trả tiền, chứng nhận xuất hiện và mã tra được; kết quả tra không có thông tin người mua.
- Điều khoản đổi phiên bản thì app báo tải lại, không tạo đơn.

### Phase 2: Sau mua

Xử lý G04 (đầy đủ), G05, G09, G10, F03, F04.

**Mobile**
- Sheet xác nhận hoàn tất theo ADR-053 D10.
- Form báo vấn đề dùng chung cho tranh chấp và khiếu nại sau mua; tái dùng `evidenceFile` có sẵn, chờ vụ xuất hiện rồi tải tuần tự.
- Thẻ quyền lợi sau mua từ `post_release`, xử lý `Blocked`, hết hạn, đã khiếu nại.
- Màn vụ việc hiện loại `post_release`, số yêu cầu, mức tối đa, số được duyệt.
- Form báo cáo vi phạm: loại, tuyên bố 30–5000 ký tự, link gốc, cam kết thiện chí.

**Backend:** không.

**Testing:** test repository cho `claims`, `reports`; widget test đủ trạng thái `post_release`; test chờ vụ và tải tệp lỗi; E2E tranh chấp trong hạn, khiếu nại sau hoàn tất, hết hạn, khiếu nại lần hai.

**Acceptance Criteria**
- Nút xác nhận chỉ bật sau khi tick và đủ 3 giây.
- Đơn hoàn tất trong hạn gửi được khiếu nại với `1 ≤ số tiền ≤ max_amount`; mỗi đơn một lần.
- Tệp lỗi không làm mất khiếu nại và có hướng dẫn nộp lại ở trang vụ.
- Hết hạn thì chỉ còn đường báo cáo vi phạm.
- Báo cáo vi phạm khi đã đăng nhập trả về mã vụ.

### Phase 3: Giỏ hàng và phân trang

Xử lý G11, G18, F05.

**Mobile**
- `CartRepository` (API và preview), màn giỏ, nút thêm giỏ kèm gói đã chọn, badge số món.
- Trả lần lượt theo hàng đợi chụp lúc bấm thanh toán; đơn chỉ tạo khi tới lượt.
- Hiện lý do món không mua được (`DELETED`, `OWNED`, `FROZEN`, `UNLISTED`, `LICENSE_UNAVAILABLE`).
- Tải thêm theo `next_cursor` ở Marketplace và Tài sản của tôi. Đổi icon đơn hàng ở trang chủ.

**Backend:** không.

**Testing:** test hàng đợi khi món bị bán hoặc gỡ giữa chừng, thoát giữa chuỗi; test phân trang không trùng; E2E giỏ hai món.

**Acceptance Criteria**
- Giỏ đồng bộ giữa web và mobile.
- Trả 3 món tạo đúng 3 đơn, món chưa tới lượt chưa có đơn; thoát giữa chừng không mất món chưa trả.
- Cuộn Marketplace đọc hết danh sách, không trùng và không thiếu.

### Phase 4: Hồ sơ, kỹ năng, hạn mức, tour

Xử lý G12, G17, F06–F09.

**Mobile**
- Chuyển `profileLevel`, `applyMissing` sang Dart; thẻ cấp hồ sơ; chặn ứng tuyển kèm sheet điền phần thiếu.
- Sửa trình độ và số năm; đề xuất kỹ năng mới, hiện trạng thái chờ duyệt.
- Hiện `active/limit` ở Quản lý job và Tài sản của tôi.
- `Me` đọc `tours_seen`; tour dùng id riêng và lưu qua API.

**Backend:** BE-03.

**Testing:** bảng test cấp hồ sơ giống test web; widget test chặn ứng tuyển; test handler `/me/tours` với id mới.

**Acceptance Criteria**
- Cùng một hồ sơ cho cùng cấp trên web và mobile.
- Thiếu tiêu đề hoặc kỹ năng thì không gửi được đề xuất, điền xong quay về form còn nguyên nội dung.
- Tour đã xem không tự mở lại, kể cả sau khi cài lại app; xem tour web không ảnh hưởng tour mobile.

### Phase 5: Gói dịch vụ và AI Credit

Xử lý F10, F11; F12 chỉ làm khi D1, D2 cho phép.

**Mobile**
- Màn Gói và Credit: gói hiện tại, kỳ, hạn mức, số dư, lịch sử.
- Sheet xác nhận AI ở đăng job và mô tả tài sản; khoá idempotency sinh bằng `Random.secure()`; poll kết quả.
- Xử lý `INSUFFICIENT_CREDITS`, `COST_CHANGED`; gắn đích cho `billing.*`.
- Nếu được duyệt mua: hoá đơn và QR dùng lại widget thanh toán VietQR.

**Backend:** không. ADR mới ghi quyết định bán gói trên mobile.

**Testing:** test huỷ không gọi API, thử lại không trừ hai lần, đổi giá thì hỏi lại; E2E trừ Credit và hoàn khi lỗi.

**Acceptance Criteria**
- Số dư và gói khớp web.
- Xem trước và huỷ không trừ Credit; lỗi xử lý thì Credit được hoàn.
- Bản phát hành trên Play không có nút hoặc link mua trái với quyết định D2.

### Phase 6: Công cụ người bán

Xử lý F13, F14 và phần còn lại của G03.

**Mobile**
- Sửa giá, bật/tắt gói trong phạm vi D4, gửi đủ bộ `licenses` kèm `rights_warranty`, giữ nguyên trường của gói không sửa.
- Sửa tiêu đề, mô tả, ảnh bìa; thống kê dạng đọc.

**Backend:** không.

**Testing:** test giữ nguyên `prior_licenses`, `slots`, `attribution_required`; test giảm suất dưới số đã bán; xung đột `If-Match`.

**Acceptance Criteria**
- Sửa trên mobile không làm đổi gói Độc quyền hay các trường không hiển thị.
- Giá "từ" cập nhật đúng sau khi lưu; sửa đồng thời báo tải lại, không ghi đè.

### Phase 7: Tệp chat và tiện ích job

Xử lý G14, F15, F16.

**Mobile**
- Gửi, tải, mở tệp chat bằng `file_picker`, `open_filex`, luồng upload có sẵn; hiện trạng thái quét.
- Điểm phù hợp trong danh sách ứng viên; chọn logo khi đăng job.

**Backend:** không.

**Testing:** test luồng upload, tệp chưa quét xong, tệp bị từ chối; widget test tin nhắn tệp.

**Acceptance Criteria**
- Tệp gửi từ mobile mở được trên web và ngược lại.
- Tệp chưa quét sạch không tải được.

### Phase 8: Điều kiện lên Google Play

Chỉ làm khi D1 chọn phát hành trên Play.

**Mobile:** yêu cầu xoá tài khoản, chặn và báo cáo người dùng trong chat, xử lý kết quả D2 và D3.

**Backend:** BE-04, BE-05, trang xoá tài khoản trên web.

**Testing:** integration test xoá và lưu giữ dữ liệu; test người bị chặn không nhắn hoặc gọi được; rà checklist Play Console.

**Acceptance Criteria**
- Xoá tài khoản làm được cả trong app lẫn trên web, dữ liệu phải giữ được nêu trong chính sách riêng tư.
- Chặn có hiệu lực với tin nhắn, cuộc gọi và thông báo.
- Cách thu tiền đã được xác nhận phù hợp chính sách trước khi nộp app.

## 7. Rủi ro

| Rủi ro | Cách xử lý |
|---|---|
| Quy tắc giấy phép, cấp hồ sơ tồn tại ở cả TypeScript và Dart | Dùng chung bộ ca kiểm thử; backend vẫn là nơi kiểm cuối |
| Điều khoản trên app cũ lệch bản hiện hành | BE-02 |
| Bật BE-01 quá sớm làm APK cũ không mua được | Chỉ bật sau khi thay APK trên các máy đang dùng |
| ADR-053, ADR-054 còn đổi | D5, duyệt trước khi làm Phase 2 |
| Đơn tạo từ mobile trước Phase 1 thiếu điều khoản | Hiện SePay chỉ ở Test mode nên chưa có tiền thật; phải xong Phase 1 trước khi bật tiền thật |
