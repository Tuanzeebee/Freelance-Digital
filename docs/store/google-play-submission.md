# Hồ sơ nộp Prova Mobile lên Google Play

Dành cho owner khi điền Play Console. Nội dung bám theo code ở nhánh `feature/mobile-play-release` và chính sách Play đọc ngày 18/11/2026 (nguồn ở cuối [plan](../superpowers/plans/2026-11-18-mobile-google-play-release.md)).

Tài liệu này không khẳng định app sẽ được duyệt và không phải tư vấn pháp lý. Google quyết định khi xét duyệt. Trước khi điền, hãy đối chiếu lại câu hỏi trong Play Console vì biểu mẫu có thể đã đổi. Mục ghi **Cần owner xác nhận** là đề xuất, chưa phải câu trả lời cuối.

## 1. Thông tin store

| Mục | Nội dung đề xuất |
|---|---|
| Tên app (tối đa 30 ký tự) | Prova |
| Package ID | `com.freelancedigital.mobile` (O3, không đổi được sau lần upload đầu) |
| Phiên bản đầu | `1.0.0+2` (versionCode 1 đã bị dùng, lần upload sau dùng +3) (`apps/mobile/pubspec.yaml`) |
| Danh mục | Kinh doanh (Business) |
| Quảng cáo | Không có. Không có SDK quảng cáo trong `apps/mobile/pubspec.yaml` |
| Mua trong app | Không có |
| Website | `https://provaspace.app` |
| Chính sách bảo mật | `https://provaspace.app/privacy` |
| Xoá tài khoản | `https://provaspace.app/delete-account` |
| Tiêu chuẩn an toàn trẻ em | `https://provaspace.app/child-safety` |

**Mô tả ngắn (tối đa 80 ký tự)**

> Tìm việc freelance, quản lý hợp đồng và theo dõi tài sản số của bạn.

**Mô tả đầy đủ**

> Prova giúp freelancer và khách hàng làm việc với nhau trên điện thoại.
>
> Với freelancer: xem job phù hợp, gửi đề xuất, theo dõi hợp đồng và bàn giao sản phẩm. Hồ sơ hiển thị kỹ năng, kinh nghiệm và portfolio của bạn.
>
> Với khách hàng: đăng job, xem đề xuất, trao đổi với người làm và theo dõi tiến độ từng hợp đồng.
>
> Với người bán tài sản số: xem danh sách tài sản, sửa thông tin, điều chỉnh giá theo từng gói giấy phép và tạm ngừng bán khi cần.
>
> Bạn có thể nhắn tin, gọi thoại hoặc gọi video trong từng dự án, nhận thông báo khi có việc mới, báo cáo nội dung vi phạm và chặn người dùng khác.
>
> Giao dịch mua được thực hiện trên website Prova.

Không đưa vào mô tả: giá, khuyến mãi, lời mời mua, link thanh toán, từ khoá về tiền mã hoá, cam kết thu nhập. Ảnh chụp cũng không được lộ các nội dung đó.

## 2. Đối tượng và phân loại nội dung

| Câu hỏi | Đề xuất | Căn cứ |
|---|---|---|
| Đối tượng mục tiêu | 18 tuổi trở lên | App có hợp đồng, xác minh danh tính và giao dịch công việc |
| App có hấp dẫn trẻ em | Không | Nội dung và thiết kế phục vụ công việc |
| Nội dung do người dùng tạo | Có | Job, hồ sơ, chat, tệp đính kèm, tài sản |
| Người dùng tương tác với nhau | Có | Chat, gọi thoại, gọi video |
| Chia sẻ thông tin cá nhân giữa người dùng | Có | Hồ sơ công khai, trao đổi trong chat |
| Vị trí | Không thu thập | Manifest không có quyền vị trí |
| Cờ bạc, nội dung người lớn, bạo lực | Không | `apps/web/lib/legal.ts`, phần nội dung bị cấm |

Content rating phải trả lời trực tiếp trong bảng câu hỏi IARC trên Play Console (O9).

## 3. Tính năng tài chính

**Cần owner xác nhận.** Đề xuất: khai báo app không cung cấp tính năng tài chính trong danh sách của Play, gồm ví tiền mã hoá, sàn giao dịch, cho vay, chuyển tiền và thanh toán.

Căn cứ trong bản Play:

- Không có nút mua, QR, tiếp tục trả tiền hay link thanh toán: `apps/mobile/lib/shared/widgets/store_purchase_notice.dart`, cờ `AppConfig.storeBuild`, test `apps/mobile/test/billing_screen_test.dart`.
- Không tạo ví, không đăng nhập bằng ví, không hiện AVAX hay Fuji (ADR-055 mục D3).
- Chứng nhận NFT chỉ là bản ghi kỹ thuật chỉ đọc, không có giá hay giao dịch: `NftProofScreen` trong `apps/mobile/lib/features/marketplace/presentation/my_assets_screen.dart`.

Điểm owner cần cân nhắc với người tư vấn:

- App vẫn hiện lịch sử đơn, thu nhập và tài khoản nhận tiền, dù tiền đi qua web. Google có thể coi đây là thông tin tài chính. Mục này đã được khai ở Data safety.
- Người bán sửa giá trong app, nhưng giao dịch diễn ra trên web. Reviewer có thể hỏi điều này, nên phần 6 giải thích sẵn.
- ADR-055 ghi nhận Việt Nam không nằm trong danh sách quốc gia được phép cho tính năng ví và tài sản mã hoá. Đừng bật các tính năng đó trong bản Play.

## 4. Data safety

Bảng dưới là đề xuất để điền form, phải khớp `https://provaspace.app/privacy` (`apps/web/lib/legal.ts`). Mọi dữ liệu đều đi tới server Prova hoặc nhà cung cấp dịch vụ nêu trong bảng. **Cần owner xác nhận** cách phân loại "chia sẻ" vì Play loại trừ nhà cung cấp dịch vụ xử lý thay mặt nhà phát triển.

| Loại dữ liệu trên Play | Dữ liệu cụ thể | Mục đích | Bên nhận hoặc SDK | Bắt buộc | Code |
|---|---|---|---|---|---|
| Email | Email đăng nhập | Quản lý tài khoản, bảo mật | Prova, Privy (`privy_flutter`) | Có | `features/auth/` |
| Tên, ID người dùng | Tên hiển thị, username, mã tài khoản | Tài khoản, hồ sơ | Prova | Có | `features/profile/` |
| Giấy tờ định danh | Họ tên, ngày sinh, số giấy tờ, ảnh giấy tờ | Xác minh danh tính, chống gian lận | Prova | Không, chỉ khi xác minh | `features/account_settings/presentation/kyc_settings_screen.dart` |
| Ảnh | Ảnh chân dung KYC, ảnh đại diện, ảnh gửi trong app | KYC, hồ sơ, tính năng app | Prova | Không | `shared/media/pick_image.dart` |
| Tệp và tài liệu | Tệp brief, bàn giao, đính kèm | Tính năng app | Prova | Không | `shared/media/open_file.dart` |
| Tin nhắn trong app | Nội dung chat | Tính năng app, xử lý báo cáo | Prova | Không | `features/inbox/` |
| Âm thanh, video | Luồng cuộc gọi thời gian thực | Gọi trong dự án | Người gọi, TURN của Prova (`flutter_webrtc`) | Không | `features/inbox/data/webrtc_link.dart` |
| Thông tin tài chính | Lịch sử đơn, tài khoản nhận tiền, gói, Credit | Hiển thị đơn, chi trả | Prova | Không | `features/orders/`, `features/billing/`, `payout_account_screen.dart` |
| Nội dung khác do người dùng tạo | Job, đề xuất, hợp đồng, mô tả tài sản | Tính năng app | Prova | Không | `features/jobs/`, `features/marketplace/` |
| Nội dung gửi tới AI | Brief khi người dùng xác nhận dùng Credit | Viết lại nội dung | Prova, OpenAI | Không | `features/billing/presentation/ai_confirm_sheet.dart` |
| ID thiết bị | Mã nhận thông báo | Gửi thông báo | Prova, Firebase Cloud Messaging (`firebase_messaging`) | Không | `core/push/phone_push.dart` |
| Nhật ký | Nhật ký truy cập phục vụ bảo mật | Bảo mật, chống gian lận | Prova | Có | Phía server |

Đường dẫn trong cột Code tính từ `apps/mobile/lib/`.

Khai báo chung, kèm việc cần xác nhận:

- Mã hoá khi truyền: production dùng HTTPS qua Caddy. Owner kiểm lại `PROVA_API_BASE_URL` của bản phát hành là `https://`.
- Yêu cầu xoá dữ liệu: có, trong app và trên web. Khoá ngay, xoá dữ liệu cá nhân sau 30 ngày (`services/user-service/internal/usecase/account_deletion.go`).
- Dữ liệu được giữ sau khi xoá: đơn hàng, hoá đơn, tranh chấp, báo cáo vi phạm, nhật ký kiểm toán ở dạng đã ẩn danh, số giấy tờ đã băm, dữ liệu đã ghi lên blockchain (`RETAINED_DATA` trong `apps/web/lib/legal.ts`).
- Xác thực sinh trắc học chạy trên thiết bị, Prova không nhận dữ liệu sinh trắc (`features/auth/data/device_credentials.dart`).
- Không có SDK phân tích hành vi, quảng cáo hay báo lỗi trong `apps/mobile/pubspec.yaml`.

## 5. Quyền Android

Khai báo trong `apps/mobile/android/app/src/main/AndroidManifest.xml`. `scripts/verify-play-bundle.py` chặn các quyền bị cấm khi build.

| Quyền | Lý do | Code |
|---|---|---|
| `INTERNET`, `ACCESS_NETWORK_STATE` | Gọi API, kết nối cuộc gọi | `core/network/`, `features/inbox/data/webrtc_link.dart` |
| `POST_NOTIFICATIONS` | Thông báo tin nhắn, job, đơn | `core/push/phone_push.dart` |
| `USE_BIOMETRIC` | Đăng nhập nhanh do người dùng bật | `features/auth/data/device_credentials.dart` |
| `CAMERA` | Gọi video, chụp ảnh KYC hoặc ảnh đại diện khi người dùng chọn | `webrtc_link.dart`, `kyc_settings_screen.dart`, `edit_profile_screen.dart` |
| `RECORD_AUDIO` | Gọi thoại và video | `webrtc_link.dart` |
| `MODIFY_AUDIO_SETTINGS`, `BLUETOOTH_CONNECT` | Chuyển âm thanh cuộc gọi ra loa hoặc tai nghe | `webrtc_link.dart` |

Không dùng `READ_EXTERNAL_STORAGE` và `READ_MEDIA_*`: ảnh và tệp đi qua trình chọn của hệ thống, manifest loại bỏ các quyền này nếu plugin kéo vào.

## 6. Hướng dẫn cho reviewer

Dán vào mục App access. Tài khoản lấy từ Privy test account và chỉ nhập trong Sign-in details của Play Console (O5). **Không ghi mật khẩu, mã OTP hay thông tin đăng nhập thật vào tài liệu này hoặc vào git.**

> Prova là ứng dụng làm việc cho freelancer và khách hàng. Ứng dụng không bán hàng và không nhận thanh toán. Giao dịch mua được thực hiện trên website Prova.
>
> Đăng nhập: dùng thông tin trong mục App access. Lần đầu vào app, hãy đọc và đồng ý Điều khoản.
>
> Báo cáo nội dung: mở một cuộc trò chuyện, chạm nút ba chấm ở góc trên, chọn Báo cáo. Có thể báo cáo tin nhắn, người dùng và job.
>
> Chặn người dùng: trong cùng menu, chọn chặn. Danh sách đã chặn ở Cài đặt.
>
> Xoá tài khoản: Cài đặt, nhóm Pháp lý, Xoá tài khoản. Có thể yêu cầu trên web tại /delete-account.
>
> Chính sách bảo mật và Điều khoản: Cài đặt, nhóm Pháp lý.
>
> Người bán có thể sửa thông tin và giá của tài sản đã đăng. Việc này không tạo giao dịch trong app.

Môi trường reviewer phải có job, hội thoại mẫu và tài sản mẫu, không chứa dữ liệu người thật (O7).

## 7. Nội dung người dùng và moderation

Trong app đã có:

| Yêu cầu | Hiện trạng | Code |
|---|---|---|
| Đồng ý điều khoản trước khi dùng | Có, khoá app đến khi đồng ý | `features/auth/presentation/accept_terms_screen.dart`, `PUT /me/terms` |
| Báo cáo người dùng, tin nhắn, job | Có | `features/inbox/presentation/widgets/safety_sheets.dart`, `POST /chat/reports` |
| Chặn người dùng, có hiệu lực ở server | Có, gồm tin nhắn và cuộc gọi | `features/inbox/data/safety_repository.dart`, `services/notification-service/internal/repository/safety.go` |
| Đọc báo cáo phía vận hành | Có qua view `admin_read.safety_reports` | `services/notification-service/migrations/0012_blocks_reports.up.sql` |

**Khoảng trống cần owner xử lý trước khi nộp (O8):** Prova Admin chưa có màn riêng để xử lý báo cáo an toàn. Báo cáo đọc được qua danh mục dữ liệu admin, còn việc kiểm tra và xử lý đang làm thủ công.

Quy trình đề xuất, owner chốt người phụ trách:

1. Mỗi ngày làm việc, người trực xem báo cáo mới. Mục tiêu phản hồi trong 24 giờ.
2. Nội dung liên quan an toàn trẻ em được xử lý trước tiên và báo cơ quan có thẩm quyền theo `https://provaspace.app/child-safety`.
3. Nếu vi phạm, gỡ nội dung hoặc khoá tài khoản, rồi ghi lại quyết định và lý do.
4. Nếu không vi phạm, đóng báo cáo và ghi lý do.
5. Giữ một email liên hệ an toàn có người đọc, trùng với thông tin ở trang pháp lý (O1).

## 8. Closed test

- Nếu là tài khoản cá nhân tạo sau 13/11/2023: cần closed test với ít nhất 12 tester tham gia liên tục 14 ngày trước khi xin production (O2).
- Tải AAB bằng `bash scripts/build-play.sh` lên track closed test. Lệnh dừng nếu `targetSdk` dưới 36, có quyền bị cấm hoặc thư viện native không căn 16 KB.
- Giữ danh sách tester, ghi nhận phản hồi và các lần sửa để trả lời câu hỏi của Play khi xin production.

## 9. UAT trên máy thật

Các mục này chưa kiểm được bằng test tự động. Chạy trên ít nhất một máy Android 12 và một máy Android 15 hoặc mới hơn.

- [ ] Cài từ closed test, đăng nhập bằng email, đồng ý điều khoản.
- [ ] Bản cài không có đường mua, QR, ví, AVAX, Fuji ở Marketplace, chi tiết tài sản, đơn, thông báo, deep link `/checkout/...`.
- [ ] Chọn ảnh đại diện, chọn ảnh KYC, chụp ảnh bằng camera.
- [ ] Chọn và gửi tệp, tải và mở tệp bàn giao.
- [ ] Mở Chính sách bảo mật, Điều khoản, Xoá tài khoản bằng trình duyệt ngoài.
- [ ] Nhận thông báo đẩy, chạm vào mở đúng màn.
- [ ] Gọi thoại, gọi video giữa hai máy, chuyển loa, tai nghe Bluetooth.
- [ ] Bật đăng nhập sinh trắc, khoá và mở lại app.
- [ ] Báo cáo, chặn, bỏ chặn, người bị chặn không nhắn hoặc gọi được.
- [ ] Yêu cầu xoá tài khoản với tài khoản thử, kiểm tra bị khoá ngay và được xoá ở Privy sau hạn (O6).
- [ ] Sửa giá theo gói, tắt và bật gói, sửa tiêu đề và mô tả. Xem lại trên web.
- [ ] Dùng AI Credit tối ưu brief với số dư thật trên môi trường thử.
- [ ] Xem gói và lịch sử Credit.
- [ ] Màn hình nhỏ, chữ phóng to 130%, nút Back của Android.

## 10. Việc của owner

| Mã | Việc | Xong khi |
|---|---|---|
| O1 | Cung cấp tên pháp lý trùng tên developer trên Play, địa chỉ, email quyền riêng tư | Đặt `NEXT_PUBLIC_LEGAL_ENTITY`, `NEXT_PUBLIC_LEGAL_ADDRESS`, `NEXT_PUBLIC_PRIVACY_EMAIL` và trang pháp lý hiện đủ |
| O2 | Xác định loại tài khoản Play, lên lịch closed test | Có lịch và danh sách tester |
| O3 | Chốt package ID | Trước lần upload đầu |
| O4 | Rà soát pháp lý Điều khoản và Chính sách bảo mật | Có xác nhận của người rà soát |
| O5 | Bật Privy test account, nhập vào Sign-in details | Reviewer đăng nhập được |
| O6 | Đặt `PRIVY_APP_SECRET` trên server | Tài khoản hết hạn được xoá ở Privy |
| O7 | Duyệt deploy backend và web, chuẩn bị môi trường reviewer có dữ liệu mẫu | Các endpoint mới chạy trên môi trường đó |
| O8 | Chỉ định người xử lý báo cáo vi phạm, mục tiêu 24 giờ | Có người trực và quy trình ở phần 7 |
| O9 | Ảnh chụp, feature graphic, video nếu Play yêu cầu; điền Data safety, content rating, financial features | Các mục trong Play Console hoàn tất |
