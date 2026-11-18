# Prova Mobile: đồng bộ với Web và sẵn sàng lên Google Play

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Làm trực tiếp, không dùng subagent triển khai. Steps dùng checkbox (`- [ ]`).

**Goal:** Sửa các luồng mobile đang lệch backend, đưa các tính năng web cần thiết sang mobile, và tạo bản Android App Bundle đáp ứng các chính sách Google Play đã đọc ngày 18/11/2026.

**Architecture:** Bản Play là build `PROVA_STORE_BUILD=true`, chỉ để xem và dùng dịch vụ: không có giao dịch mua trong app. Backend tái sử dụng API hiện có; phần mới là chặn và báo cáo người dùng (notification-service), đồng ý điều khoản và xoá tài khoản (user-service), các trang pháp lý công khai (web).

**Tech Stack:** Flutter 3.41, Riverpod 3, go_router, Dio; Go + Fiber; Next.js 14; PostgreSQL; RabbitMQ.

**Spec:** `docs/planning/2026-11-18-web-mobile-gap-analysis.md`, cộng các quyết định owner ngày 18/11/2026 ở mục "Quyết định".

## Câu lệnh goal đề xuất

```text
/goal Thực thi docs/superpowers/plans/2026-11-18-mobile-google-play-release.md từ task đầu tiên chưa tick đến hết Phase I, trong worktree D:/Cap2BlockChain/fd-mobile-play, nhánh feature/mobile-play-release. Làm trực tiếp, không dùng subagent. Tuân thủ Global Constraints. Commit sau mỗi task, tick checkbox và ghi tiến độ vào .superpowers/sdd/2026-11-18-mobile-play/progress.md. Không dừng giữa các phase, chỉ dừng khi gặp điều kiện STOP. Không push, không mở PR, không deploy, không chạy lên staging. Hoàn thành khi mọi Definition of Done đạt, kèm báo cáo cuối liệt kê bằng chứng và việc còn lại của owner.
```

## Quyết định

| # | Quyết định | Nguồn |
|---|---|---|
| Q1 | Phát hành trên Google Play | Owner 18/11 |
| Q2 | Gói dịch vụ: trong app chỉ xem gói và dùng Credit; mua trên web | Owner 18/11 |
| Q3 | Người bán trên mobile chỉ sửa giá và bật/tắt gói; Độc quyền để web | Owner 18/11 |
| Q4 | ADR-053 được duyệt, phải hoàn thiện trước phần sau mua (Task C0) | Owner 18/11 |
| Q5 | **Mặc định do Claude đề xuất, owner có thể bác:** bản Play không bán tài sản trong app, kể cả VietQR. Mua tài sản cũng làm trên web | Chính sách Payments: hàng số trong app phải dùng Play Billing, trừ ngoại lệ hẹp. App có giao hàng và tải gói nên khó vào ngoại lệ |

Hệ quả của Q5: chọn gói giấy phép khi mua, giỏ hàng, BE-01 và BE-02 trong báo cáo gap **rời khỏi plan này**. Chúng chỉ quay lại nếu Google hoặc tư vấn chính sách xác nhận được phép mua trong app.

## Owner cần cung cấp hoặc tự làm

Không có các giá trị này thì code vẫn chạy được, nhưng **không được nộp app**. Tuyệt đối không tự điền giá trị giả.

| # | Việc | Dùng ở |
|---|---|---|
| O1 | Tên pháp lý trùng tên developer trên Play, địa chỉ, email liên hệ quyền riêng tư | `NEXT_PUBLIC_LEGAL_ENTITY`, `NEXT_PUBLIC_LEGAL_ADDRESS`, `NEXT_PUBLIC_PRIVACY_EMAIL` |
| O2 | Loại tài khoản Play. Tài khoản cá nhân tạo sau 13/11/2023 cần closed test ít nhất 12 tester, liên tục 14 ngày | Lịch phát hành |
| O3 | Chốt package ID. Mặc định giữ `com.freelancedigital.mobile`; đổi sau khi upload là không được | Trước lần upload đầu |
| O4 | Rà soát pháp lý Điều khoản và Chính sách bảo mật do plan soạn | Trước khi nộp |
| O5 | Bật Privy test account, nhập thông tin vào Sign-in details | Reviewer đăng nhập |
| O6 | Đặt `PRIVY_APP_SECRET` trên server | Xoá user ở Privy |
| O7 | Duyệt deploy backend và web, cung cấp môi trường reviewer có dữ liệu mẫu | Trước closed test |
| O8 | Người phụ trách xử lý báo cáo vi phạm, mục tiêu 24 giờ | Moderation |
| O9 | Ảnh chụp, feature graphic, video nếu Play yêu cầu; điền Data safety, content rating, financial features | Play Console |

## Global Constraints

- Không thay stack. Dependency mới duy nhất được phép: `url_launcher` (đã có trong ADR-045). Không thêm gì khác.
- Mobile: `data/ → providers/ → presentation/`; repository có bản API và preview; điều hướng qua `RouteNames`; màn mới có widget test. Việc UI: gọi skill `frontend-design` và `impeccable`, đọc `apps/mobile/DESIGN.md`.
- Go: `handler → usecase → repository → entity`; wrap lỗi kèm context; thao tác nhiều bước dùng transaction; không gọi trực tiếp service sang service, dùng outbox/RabbitMQ; schema chỉ đổi qua migration có `.down.sql`; API theo envelope chuẩn; test tên `TestUsecaseName_Scenario_ExpectedResult`.
- Mọi màn có giao diện phải đạt đặc tả cùng mã ở mục "Đặc tả UI". Widget test chạy ở 393 × 852 và 320 × 640, với `textScaler` 1.0 và 1.3, không được tràn.
- User và Asset soft delete. Dữ liệu admin chỉ qua view `admin_read.*`.
- Không log token, email đầy đủ, ảnh giấy tờ hay nội dung tin nhắn.
- Bản Play: không có nút, đường link hay câu mời mua. Được phép dùng đúng một câu trung tính: `Giao dịch mua được thực hiện trên website Prova.` Không gắn link. Link pháp lý không được dẫn tới trang thanh toán.
- Không copy VND và token testnet cạnh nhau; NFT chỉ là bằng chứng kỹ thuật, không gọi là chứng nhận quyền tác giả.
- Đọc `HANDOVER.md` của module trước khi sửa escrow, dispute, asset, job.
- Windows: Go test chạy bằng `bash scripts/go-test.sh <service>`; không trỏ test vào DB dev. Docker build tuần tự.

## Lệnh kiểm tra dùng chung

```bash
# V-M (trong apps/mobile)
flutter analyze && flutter test
git checkout -- android/app/src/main/java/io/flutter/plugins/GeneratedPluginRegistrant.java

# V-G
bash scripts/go-test.sh <service>            # thêm WITH_RABBIT=1 khi test consumer

# V-W (trong apps/web)
npm run typecheck && npm run lint && npm test
```

Khi đổi model freezed hoặc provider: `dart run build_runner build -d`, commit file sinh ra.

Mỗi task theo đúng thứ tự: viết test, chạy thấy FAIL, code, chạy lệnh của task thấy PASS, commit. Cuối mỗi phase chạy đủ V-M và V-G/V-W của phần đã chạm, tự review diff, ghi kết quả vào progress.

## Điều kiện STOP

Dừng và báo owner khi:
1. Cần giá trị O1–O9 để đi tiếp mà không thể bỏ qua an toàn.
2. Cần dependency ngoài danh sách, đổi kiến trúc, hoặc đổi quyết định Q1–Q5.
3. Test nền đang xanh bị đỏ mà sau hai hướng sửa vẫn không rõ nguyên nhân.
4. ADR-053 lệch code ở điểm ảnh hưởng tiền.
5. Sắp cần push, PR, deploy, ghi vào staging/production, hoặc thao tác Play Console.

## Review Focus

Mỗi dòng đã có test ở task sở hữu.

1. Bản Play vào được thanh toán qua đường phụ: thông báo, đơn đang chờ trả, deep link `/checkout/:id` (A3).
2. Tài khoản xoá khi còn đơn đang giữ tiền hoặc tranh chấp: dữ liệu giao dịch phải còn, thông tin cá nhân phải hết (E3).
3. Người bị chặn vẫn còn hội thoại cũ, gọi tới hoặc mở chat từ job/đơn (D1).
4. Lưu kỹ năng khi có kỹ năng chờ duyệt, hoặc khi server không trả `level`, `years` (B1, F2).
5. Sửa giá làm mất trường không hiện trên mobile của gói, nhất là gói Độc quyền (H1).

---

## Đặc tả UI

Đây là thay đổi trên giao diện Prova hiện có, không đổi nhận diện. Người dùng đang hoàn thành việc cụ thể, nên ưu tiên dễ quét, rõ hậu quả và thao tác bằng một tay. Web là nguồn nghiệp vụ, trạng thái và câu chữ tiếng Việt; **không chép bố cục web**. Đường dẫn web tính từ `apps/web/app/components/`.

Quy tắc chung:
- Dùng token trong `lib/core/config/theme/`, `AppText`, `PrimaryButton`, `SecondaryButton`, `AsyncView`; không viết màu hay cỡ chữ trực tiếp ở màn mới.
- Quyết định ngắn dùng bottom sheet nền `AppColors.surface`, có drag handle. Luồng dài hoặc pháp lý dùng màn riêng. Nút chính nằm trong vùng ngón cái, cố định ở đáy và tránh bàn phím.
- Mỗi màn có đủ trạng thái tải, rỗng, lỗi có nút thử lại, đang gửi và thành công. Khi đang gửi, không đóng sheet và không bấm lặp được.
- Thao tác làm mất tiền hoặc dữ liệu chỉ dùng màu `error` ở nút xác nhận cuối, không tô đỏ cả màn.
- Vùng chạm tối thiểu 44 × 44; icon-only có `Semantics`/tooltip; trạng thái không chỉ phân biệt bằng màu.

| Mã | Màn hoặc thành phần | Task | Nguồn web |
|---|---|---|---|
| UI-01 | Chi tiết tài sản bản Play | A3, B5 | `marketplace/AssetDetailsView.tsx` |
| UI-02 | Thu nhập & chi tiêu, Cài đặt bản Play | A4 | `wallet/MyWalletView.tsx` (chỉ phần VND) |
| UI-03 | Khu hành động chi tiết đơn | C2 | `marketplace/OrderEscrowDetail.tsx` |
| UI-04 | Sheet xác nhận hoàn tất | C2 | `marketplace/ConfirmCompletion.tsx` |
| UI-05 | Luồng báo vấn đề | C3 | `marketplace/DisputeForm.tsx` |
| UI-06 | Thẻ quyền lợi sau mua | C3 | `AfterPurchase` trong `OrderEscrowDetail.tsx` |
| UI-07 | Vụ việc sau hoàn tất | C4 | `marketplace/MyCasesView.tsx` |
| UI-08 | Báo cáo vi phạm tài sản | C5 | `marketplace/ReportViolationButton.tsx`, `lib/reports.ts` |
| UI-09 | Giấy phép của tôi | C6 | `marketplace/LicenseCertificate.tsx`, `shared/LicenseVerifyView.tsx` |
| UI-10 | Báo cáo và chặn | D3 | Màn mới |
| UI-11 | Đồng ý Điều khoản | D4 | Màn mới |
| UI-12 | Xoá tài khoản, mục pháp lý | E5, E6 | Màn mới, `shared/SettingsView.tsx` |
| UI-13 | Thông báo trước KYC | E7 | `workspace/KycWizard.tsx` |
| UI-14 | Cấp hồ sơ, bổ sung khi ứng tuyển | F1 | `workspace/ProfileLevelCard.tsx`, `workspace/ProfileBasicsDialog.tsx`, `freelancer/FreelancerApplyJobView.tsx` |
| UI-15 | Trình độ và đề xuất kỹ năng | F2 | `workspace/ProfileSkillsEditor.tsx` |
| UI-16 | Hạn mức dự án | F3 | `billing/LimitBanner.tsx`, `billing/LimitReachedDialog.tsx` |
| UI-17 | Tải thêm danh sách | F5 | `marketplace/AssetMarketplaceView.tsx` |
| UI-18 | Gói và AI Credit | G1 | `billing/BillingOverview.tsx`, `billing/CreditWallet.tsx` |
| UI-19 | Xác nhận dùng Credit | G2 | `billing/AiConfirmDialog.tsx` |
| UI-20 | Sửa giá theo gói | H1 | `marketplace/LicensesEditor.tsx`, `lib/licenses.ts` |

### UI-01: Chi tiết tài sản bản Play

- Giữ gallery, tiêu đề, xem trước, người bán. Giá một gói hiện `1.490.000đ`; nhiều gói hiện `Từ 1.490.000đ`.
- Thanh đáy bỏ `Mua ngay`. Bên trái là giá, bên dưới là câu trung tính; bên phải là `Nhắn người bán`. Câu trung tính là chữ thường, không có link.
- Menu `⋯` ở header chứa `Báo cáo vi phạm`.

### UI-02: Thu nhập & chi tiêu, Cài đặt bản Play

- Đổi tiêu đề `Ví` thành `Thu nhập & chi tiêu`, bỏ thẻ AVAX/Fuji và đóng khoảng trống.
- Cài đặt không còn `Ví đã liên kết`. Màn đăng nhập chỉ còn các cách không dùng ví.

### UI-03: Khu hành động chi tiết đơn

- `CLAIM_WINDOW`: hàng dưới có `Báo vấn đề` (viền) và `Xác nhận hoàn tất` (chính), phía trên là hạn còn lại.
- `COMPLETED`: bỏ hàng nút xác nhận, hiện UI-06 ngay dưới phần tải gói.
- `AWAITING_PAYMENT` ở bản Play: chỉ hiện trạng thái và câu trung tính, không có QR hay đếm ngược trả tiền.
- Thẻ giấy phép hiện gói của đơn, tên dự án nếu có và `Xem chứng nhận`.

### UI-04: Sheet xác nhận hoàn tất

```text
Bạn đã kiểm tra sản phẩm chưa?
Hãy mở thử tệp tải xuống, mã nguồn, tài liệu...
[Khối cảnh báo: báo lỗi được trong N ngày, ở đâu]
• Tiền sẽ chuyển cho người bán...
• Số hoàn tối đa chỉ còn phần Prova đang giữ...
Đang có vấn đề thì đừng xác nhận...   [Nhắn người bán]
--------------------------------------------- cố định
[ ] Tôi đã kiểm tra sản phẩm và đồng ý xác nhận hoàn tất.
[Quay lại]                 [Xác nhận (3s)]
```

- Nội dung cuộn được, phần tick và nút luôn thấy. Mở sheet ở đầu nội dung, không focus vào nút xác nhận.
- Nhãn nút theo web: `Xác nhận (3s)`, `Xác nhận hoàn tất`, `Đang xác nhận…`. Đơn không hỗ trợ báo lỗi sau hoàn tất dùng câu cảnh báo tương ứng của web.

### UI-05: Luồng báo vấn đề

Màn sheet gần toàn chiều cao, có thanh `Bước 1/3` thật vì đây là trình tự.

1. **Vấn đề:** khối `Khiếu nại dùng khi nào` thu gọn được, rồi danh sách radio 7 loại với nhãn web.
2. **Mô tả:** ô lý do có bộ đếm `n/2000`; `Thêm bằng chứng` mở chọn tệp; mỗi tệp một hàng có ảnh nhỏ hoặc icon, tên, dung lượng, nút bỏ, sau khi gửi là trạng thái tải.
3. **Xem lại:** tóm tắt loại và mô tả. Khiếu nại sau mua có ô số tiền, mặc định bằng mức tối đa, ghi `Tối đa X. Kiểm duyệt viên quyết số tiền cuối cùng.`; có ô `Tôi hiểu...`; nút đỏ `Gửi khiếu nại` hoặc `Gửi báo lỗi`.

Quay lại không mất dữ liệu. Thoát khi đã nhập phải hỏi xác nhận. Sau khi gửi, giữ màn tới khi tải tệp xong rồi mở vụ việc; tệp lỗi có `Nộp lại ở trang vụ việc`.

### UI-06: Thẻ quyền lợi sau mua

Một thẻ tiêu đề `Quyền lợi sau mua`, dùng câu của `AfterPurchase`:
- Còn hạn: báo được tới ngày nào, còn N ngày, hoàn tối đa X, nút `Báo lỗi sau mua`.
- Đã có yêu cầu: `OPEN`, `UPHELD` kèm số tiền, `REJECTED`, `WITHDRAWN`, kèm `Xem vụ việc`.
- `RAIL`, `NO_HOLDBACK`, hết hạn: câu tương ứng và `Mở trang tài sản`.

### UI-07: Vụ việc sau hoàn tất

Đầu màn có nhãn loại, rồi ba dòng số tiền: `Yêu cầu hoàn`, `Tối đa`, `Được duyệt` (chỉ khi đã có). Dùng `AppTypography.price` và căn phải. Bước tiến trình không có `Đang phân tích` với loại này.

### UI-08: Báo cáo vi phạm tài sản

Màn riêng, thứ tự: loại vi phạm (radio), `Tôi là chủ sở hữu quyền`, link gốc tuỳ chọn, tuyên bố có bộ đếm, cam kết thiện chí, nút đáy `Gửi báo cáo`. Lỗi chỉ hiện sau lần bấm gửi đầu tiên, ngay dưới trường. Thành công hiện mã vụ và `Xem vụ việc`.

### UI-09: Giấy phép của tôi

- Danh sách: tên tài sản, gói, ngày cấp, trạng thái bằng chữ. Rỗng: `Giấy phép sẽ xuất hiện ở đây sau khi đơn được thanh toán.`
- Chi tiết: mã bằng `AppTypography.mono` có nút sao chép; các hàng thông tin; điều khoản trong phần mở rộng; ghi rõ tên dự án hiện công khai khi tra mã. Không có in PDF.
- Tra mã: ô nhập ở đầu màn, kết quả hiện cùng trang.

### UI-10: Báo cáo và chặn

- Hội thoại: menu `⋯` có `Báo cáo`, `Chặn`. Nhấn giữ tin nhắn của người khác có `Báo cáo tin nhắn`. Hồ sơ và job có `Báo cáo` trong `⋯`.
- Sheet báo cáo: 6 lý do dạng radio, ghi chú tuỳ chọn tối đa 1000 ký tự, nút `Gửi báo cáo`. Thành công: `Đã nhận báo cáo. Prova sẽ xem xét.` và gợi ý `Chặn người này`.
- Xác nhận chặn nêu rõ: không nhắn, không gọi, họ không được thông báo.
- Sau khi chặn, ô nhập đổi thành dải `Bạn đã chặn người này` với `Bỏ chặn`; ẩn nút gọi. Người bị chặn chỉ thấy `Không thể gửi tin nhắn trong cuộc trò chuyện này.`
- `Cài đặt > Người đã chặn`: danh sách có `Bỏ chặn`, không có xác nhận thứ hai.

### UI-11: Đồng ý Điều khoản

Màn toàn trang không có nút quay lại: tiêu đề, 3 ý chính (nội dung bị cấm, báo cáo và xử lý, dữ liệu), hai link mở trang đầy đủ, ô đồng ý, nút `Đồng ý và tiếp tục`, nút phụ `Đăng xuất`.

### UI-12: Xoá tài khoản và mục pháp lý

- Cài đặt thêm nhóm `Pháp lý`: `Điều khoản`, `Chính sách bảo mật`. Nhóm tài khoản thêm `Xoá tài khoản` ở cuối.
- Màn xoá gồm: điều sẽ bị xoá, điều phải giữ lại, 30 ngày chờ và không đăng nhập được trong thời gian này, cảnh báo đơn hoặc tranh chấp đang chạy, ô nhập email, nút đỏ `Xoá tài khoản`.
- Thành công: về đăng nhập, thông báo ngày dự kiến xoá. Web dùng cùng thứ tự nội dung.

### UI-13: Thông báo trước KYC

Màn trước bước chụp: thu gì (giấy tờ, ảnh chân dung, họ tên, ngày sinh, số giấy tờ), để làm gì, ai xử lý, lưu bao lâu. Hai nút cùng mức nhìn thấy: `Không đồng ý`, `Đồng ý và tiếp tục`. Từ chối thì về trang trước và không mở camera.

### UI-14: Cấp hồ sơ và bổ sung khi ứng tuyển

- Thẻ ở Hồ sơ: `Level N: tên cấp`, thanh 3 đoạn, các nút việc còn thiếu dẫn thẳng tới trường cần sửa. Đạt hết thì thu về một dòng.
- Bản Play không dùng câu thưởng thêm lượt theo gói.
- Ứng tuyển thiếu thông tin: sheet chỉ hiện trường thiếu, lưu xong đóng và giữ nguyên thư ứng tuyển.

### UI-15: Trình độ và đề xuất kỹ năng

Danh sách kỹ năng có dòng phụ `Trung bình, 3 năm`. Chạm mở sheet: 3 lựa chọn trình độ, stepper số năm 0–50, `Xoá kỹ năng`. Tìm không thấy thì có `Đề xuất "từ khoá"`. Kỹ năng chờ duyệt có nhãn chữ.

### UI-16: Hạn mức dự án

Dòng `3/7 job đang mở` ở đầu danh sách. Đạt hạn mức đổi sang màu cảnh báo và nêu cách xử lý: đóng hoặc tạm dừng một mục. Khi server từ chối, sheet hiện cùng số liệu, không mời nâng gói ở bản Play.

### UI-17: Tải thêm danh sách

Tự tải khi gần cuối, có skeleton một hàng. Lỗi trang sau hiện `Tải thêm` ở cuối danh sách, giữ nguyên nội dung và vị trí cuộn.

### UI-18: Gói và AI Credit

```text
Gói hiện tại: Free        Kỳ đến 18/12/2026
Dự án: 3/7 tài sản · 2/7 job
--------------------------------
120 Credit còn lại
[thanh: đã dùng | đang xử lý | còn lại]
Giá mỗi lần
Lịch sử Credit
```

Số dư là điểm nhấn duy nhất của màn. Thanh có nhãn chữ cho từng phần. Lịch sử tải theo trang. Bản Play không có bảng so sánh giá, hoá đơn, nâng cấp hay gia hạn; chỉ có câu trung tính.

### UI-19: Xác nhận dùng Credit

Nút cạnh ô brief: `Tối ưu bằng AI, N Credit`. Sheet nêu chi phí, số dư trước và sau, nội dung được gửi tới OpenAI. Khi chạy có thể đóng sheet nhưng ô brief bị khoá. Kết quả hiện bản mới có `Dùng kết quả` và `Giữ bản cũ`. Hết Credit nêu số dư và ngày cấp lại, không mời mua.

### UI-20: Sửa giá theo gói

- Ba hàng Cá nhân, Thương mại, Mở rộng: công tắc, tên, giá hoặc `Đang tắt`. Chạm mở sheet nhập giá VND và xem quyền lợi.
- Gói Độc quyền hiện khoá, có `Quản lý trên web`, không phải link.
- Đáy màn có cam kết quyền bán và `Lưu thay đổi`, chỉ bật khi có thay đổi hợp lệ. Hiện rõ gói nào đã có người mua nếu server không cho sửa.

---

## Phase A: Nền tảng bản Play

### Task A1: Worktree và ADR-055

**Files:** Create `docs/decisions/055-mobile-google-play-store-build.md`; copy vào worktree `docs/planning/2026-11-18-web-mobile-gap-analysis.md` và file plan này. Modify `CLAUDE.md`, `AGENTS.md`, `apps/mobile/AGENTS.md`.

- [x] `git worktree add D:/Cap2BlockChain/fd-mobile-play -b feature/mobile-play-release main`.
- [x] Copy các file bị ignore từ checkout chính: `apps/mobile/android/key.properties`, `apps/mobile/android/upload-keystore.jks`, `apps/mobile/dart_defines.local.json`. Chạy `flutter pub get`.
- [x] Chạy V-M, kỳ vọng `No issues found` và 542 test đạt.
- [x] Viết ADR-055, trạng thái Accepted theo Q1–Q4, Q5 ghi "mặc định chờ owner bác nếu không đồng ý": build Play chỉ xem và dùng, an toàn nội dung, xoá tài khoản, dữ liệu, các nguồn chính sách. Sửa dòng Mobile đã cũ trong `CLAUDE.md` và chép sang `AGENTS.md`.
- [x] Commit `docs(mobile): record the Google Play release decisions (ADR-055)`.

### Task A2: Cờ build và script AAB

**Files:** Modify `apps/mobile/lib/core/config/app_config.dart`, `apps/mobile/android/app/build.gradle`, `apps/mobile/android/app/src/main/AndroidManifest.xml`, `apps/mobile/pubspec.yaml`. Create `scripts/build-play.sh`, `scripts/verify-play-bundle.py`. Test `apps/mobile/test/core/app_config_test.dart`.

**Interfaces — Produces:** `AppConfig.storeBuild: bool`, đọc từ `bool.fromEnvironment('PROVA_STORE_BUILD')`, mặc định `false`.

- [x] Test: `AppConfig(..., storeBuild: true).storeBuild == true`; constructor mặc định là `false`.
- [x] Manifest: thêm `xmlns:tools`, loại bằng `tools:node="remove"` các quyền `READ_EXTERNAL_STORAGE`, `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_MEDIA_AUDIO` do `open_filex` kéo vào.
- [x] Gradle: khi task chứa `bundleRelease` mà thiếu `key.properties` thì `throw GradleException`, không rơi về debug key. Pubspec đổi `version: 1.0.0+1`.
- [x] `build-play.sh`: `flutter build appbundle --release --dart-define-from-file=dart_defines.local.json --dart-define=PROVA_STORE_BUILD=true`, rồi gọi script kiểm tra.
- [x] `verify-play-bundle.py` (chỉ stdlib) báo lỗi nếu: `targetSdkVersion < 36`; manifest merged có `READ_EXTERNAL_STORAGE`, `READ_MEDIA_*`, `MANAGE_EXTERNAL_STORAGE`, `REQUEST_INSTALL_PACKAGES`, `QUERY_ALL_PACKAGES`, `USE_FULL_SCREEN_INTENT`, `SCHEDULE_EXACT_ALARM`, `USE_EXACT_ALARM`, hoặc `FOREGROUND_SERVICE*`; thư viện `.so` 64-bit có `p_align < 16384`.
- [x] Chạy `bash scripts/build-play.sh`. PASS khi AAB tồn tại và script in `PLAY BUNDLE OK`. Chạy V-M.
- [x] Trên máy thật nếu có: chọn ảnh, tệp, mở tệp tải về vẫn chạy. Không có máy thì ghi vào danh sách UAT.
- [x] Commit `feat(mobile): add the Play store build and bundle checks`.

### Task A3: Tắt mua hàng trong bản Play

**Files:** Modify `core/router/app_router.dart`, `features/project/presentation/project_detail_screen.dart`, `features/orders/presentation/order_detail_screen.dart`, các màn còn chữ mời mua (`home_tour.dart`, More, side menu, marketplace). Create `shared/widgets/store_purchase_notice.dart`. Test `test/store_build_purchase_test.dart`.

**Interfaces — Consumes:** `AppConfig.storeBuild`. **Produces:** `createAppRouter({bool storeBuild = false, ...})`; `StorePurchaseNotice`.

- [x] Test `storeBuild_assetDetail_hasNoBuyAction`: không có `Mua ngay`, không gọi `checkoutPath`; có đúng câu trung tính; không có widget link.
- [x] Test `storeBuild_checkoutRoute_redirectsToAssetDetail`: mở `/checkout/a1` về `/project/a1`, `OrdersStore.create` không được gọi.
- [x] Test `storeBuild_awaitingOrder_hidesPayment`: không có QR, không nút tiếp tục trả, không `simulatePaid`.
- [x] Test `normalBuild_keepsCheckout`: hành vi cũ giữ nguyên.
- [x] Code, rà `Mua`, `Thanh toán`, `giỏ` trong `lib/` và xử lý mọi chỗ mời mua ở bản Play. Tour trang chủ bỏ bước mua.
- [x] Chạy V-M. Commit `feat(mobile): remove in-app purchases from the Play build`.

### Task A4: Ẩn bề mặt crypto trong bản Play

**Files:** Modify nơi gọi `ensureEmbeddedWallet`, `login_screen.dart`, `prova_settings.dart`, `wallet_balance_screen.dart`, nhãn "Ví" ở More và màn ví, `nft_ownership_screen.dart`. Test `test/store_build_wallet_test.dart`.

- [x] Test `storeBuild_login_doesNotCreateEmbeddedWallet`: fake gateway ghi nhận 0 lần gọi, đăng nhập vẫn hoàn tất.
- [x] Test `storeBuild_hidesWalletLoginLinkedWalletsAndAvax`: không có đăng nhập ví, `Ví đã liên kết`, `AVAX`, `Fuji`.
- [x] Test `storeBuild_walletTitle_isEarningsAndSpending`: tiêu đề là `Thu nhập & chi tiêu`; số liệu VND từ `/me/escrow-summary` còn.
- [x] NFT proof chỉ hiện dữ liệu xác minh, không có giá hay giao dịch.
- [x] Chạy V-M. Commit `feat(mobile): hide crypto wallet features in the Play build`.

**Definition of Done Phase A:** AAB qua `verify-play-bundle.py`; bản Play không tạo đơn, không tạo ví nhúng, không hiện AVAX.

---

## Phase B: Sửa lệch nghiệp vụ

### Task B1: Lưu kỹ năng không làm mất trình độ

**Files:** Modify `features/profile/data/profile_models.dart`, `profile_repository.dart`, preview repository, nơi gọi `setSkills`. Test `test/profile_skills_test.dart`.

**Interfaces — Produces:** `ProfileSkill{skillId, name, category, String? level, int? years, String status}`; `ProfileRepository.setSkills(List<ProfileSkill>)`.

- [x] Test `setSkills_keepsLevelAndYears`: body gồm `{'skill_id':'s1','level':'expert','years':4}`; kỹ năng mới chỉ có `skill_id`.
- [x] Test `fromApi_missingLevelAndYears_sendsNeither`.
- [x] Code, build_runner, V-M. Commit `fix(mobile): keep skill level and years when saving skills`.

### Task B2: Không gửi sửa giá kiểu cũ

**Files:** Modify `seller_repository.dart`, `my_assets_screen.dart`. Test `test/seller_assets_test.dart`.

**Interfaces — Produces:** `SellerAsset.licenses: List<SellerLicense>`; `SellerLicense{tier, priceVnd, priceAvaxWei, slots, attributionRequired, priorLicenses, priorLicensesNote}`.

- [x] Test `assetWithLicenses_hidesQuickPrice`: không có hành động sửa giá nhanh, có `Sửa giá theo gói`.
- [x] Test `legacyAsset_keepsPricePatch`: body `{'price_vnd': 500000}`.
- [x] Tạm thời nút dẫn tới thông báo chờ Phase H. V-M. Commit `fix(mobile): stop legacy price edits on licensed assets`.

### Task B3: Đủ 19 loại thông báo

**Files:** Modify `features/inbox/data/notification_text.dart`. Test `test/notification_text_test.dart`.

- [x] Bảng test cho 7 `dispute.*`, 6 `violation.*`, 4 `billing.*`, 2 `wallet.topup.*`: không loại nào ra `Bạn có thông báo mới`. Case có mã vụ mở `RouteNames.casePath(no)`; không có mã mở `RouteNames.cases`.
- [x] Chép ngữ nghĩa từ `apps/web/lib/notifications.ts`, gồm `case_kind`, `post_release`. `billing.*` tạm không có route (Task G1 gắn). Trong bản Play, câu `billing.renewal_due` không chứa lời mời trả tiền.
- [x] V-M. Commit `fix(mobile): show dispute, violation and billing notifications`.

### Task B4: Mã lỗi tiếng Việt

**Files:** Modify `core/network/api_exception.dart`. Test `test/core/api_exception_test.dart`.

- [x] Bảng test: `PROJECT_LIMIT_REACHED`, `LICENSE_SOLD_OUT`, `ALREADY_PURCHASED`, `OFFER_UNAVAILABLE`, `ORDER_OPEN`, `RAIL_UNAVAILABLE`, `SELF_PURCHASE`, `CLAIM_WINDOW_CLOSED`, `CLAIM_WINDOW_OVER`, `NO_HOLDBACK`, `ALREADY_CLAIMED`, `USE_POST_RELEASE_CLAIM`, `INSUFFICIENT_CREDITS`, `COST_CHANGED`, `CHAT_BLOCKED`, `ACCOUNT_DELETION_PENDING`, `TERMS_VERSION_INVALID` đều có câu tiếng Việt.
- [x] Đọc `details.limit`, `details.active` để hiện `active/limit` với hạn mức.
- [x] V-M. Commit `fix(mobile): translate purchase, claim and limit errors`.

### Task B5: Câu chữ và tài sản demo

**Files:** Modify `marketplace_preview.dart` (model), `market_repository.dart`, `project_detail_screen.dart`, `marketplace_screen.dart`. Test thêm vào `test/marketplace_*_test.dart`.

- [x] Test `demoAsset_isHiddenFromMobileListing`: asset `demo:true` không xuất hiện.
- [x] Test `realAsset_trustInfo_hasNoSampleWording`: không còn `dữ liệu mẫu`, `dữ liệu xem trước`.
- [x] Test `multipleLicenses_showsFromPrice`: giá hiện `Từ ...`.
- [x] V-M. Commit `fix(mobile): hide demo listings and correct asset wording`.

**Definition of Done Phase B:** G01, G03, G06, G07, G08, G13 (phần giá), G15, G16 có test xanh.

---

## Phase C: Sau mua

### Task C0: Hoàn thiện và duyệt ADR-053

**Files:** Modify `docs/decisions/053-order-problem-reports-post-release-claims.md`.

- [x] Đối chiếu D1–D11 với escrow, dispute, web; ghi mỗi quyết định: đạt, lệch, hoặc còn thiếu. Bổ sung phần áp dụng cho mobile.
- [x] Chạy `WITH_RABBIT=1 bash scripts/go-test.sh escrow-service`, `WITH_RABBIT=1 bash scripts/go-test.sh dispute-service`, và test web liên quan.
- [x] Sửa lệch nhỏ kèm test. Lệch ảnh hưởng tiền: STOP.
- [x] Đổi trạng thái thành `Accepted (owner duyệt 18/11/2026)`.
- [x] Commit `docs(escrow): complete and accept ADR-053`.

### Task C1: Model đơn hàng

**Files:** Modify `orders_preview.dart` (`Order`), `orders_store.dart`. Test `test/orders_api_test.dart`.

**Interfaces — Produces:** `Order.licenseTier`, `projectName`, `postRelease: PostRelease?`, `postReleaseClaimDays`, `postReleaseClaims`; `PostRelease{available, blocked, deadline, claimDays, maxAmountVnd, claim}`; `OrderClaim{status, requestedVnd, approvedVnd, createdAt}`; `OrdersStore.claim(Order, {category, reason, requestedVnd})`; `dispute(Order, {category, reason})`.

- [x] Test parse đủ trường; `claim` gửi `requested_amount` là chuỗi số nguyên; `dispute` gửi `category`.
- [x] Đơn hiện gói từ `license_tier`; `null` là đơn cũ, dùng giấy phép của tài sản.
- [x] V-M. Commit `feat(mobile): read license and post-release data on orders`.

### Task C2: Xác nhận hoàn tất

**Files:** Create `features/orders/presentation/widgets/confirm_completion_sheet.dart`. Modify `order_detail_screen.dart`. Test `test/confirm_completion_test.dart`.

- [x] Test `confirmButton_disabledUntilCheckedAndThreeSeconds`: dùng `tester.pump(Duration(seconds: 3))`; chưa tick hoặc chưa đủ 3 giây thì không gọi `confirm`.
- [x] Test `sheet_statesFundsReleaseAndClaimLimit`: nêu tiền chuyển cho người bán, còn `N` ngày báo lỗi từ server, số hoàn giới hạn ở phần đang giữ. Không còn câu `không khiếu nại`.
- [x] Nút đổi thành `Xác nhận hoàn tất`, `Báo vấn đề`. V-M. Commit `feat(mobile): confirm completion with the ADR-053 check`.

### Task C3: Báo vấn đề và khiếu nại sau hoàn tất

**Files:** Create `features/orders/presentation/widgets/problem_report_sheet.dart`, `post_release_card.dart`. Modify `order_detail_screen.dart`. Test `test/problem_report_test.dart`.

**Interfaces — Consumes:** `CasesRepository.evidenceFile`, `pickFilesProvider`.

- [x] Test form: 7 loại `not_as_described, not_working, missing_files, corrupted_file, malware, license_issue, other`; lý do 10–2000 ký tự; phải tick quy định.
- [x] Test `claim_rejectsAmountAboveMax`, `claim_acceptsOneToMax`.
- [x] Test giới hạn tệp: tối đa 10 tệp, 50 MB, đúng đuôi trong ADR-053 D7.
- [x] Test `evidenceFailure_keepsCaseAndShowsRetryHint`: lỗi tải không rollback khiếu nại; chờ vụ tối đa 20 giây.
- [x] Test thẻ quyền lợi cho `available`, `blocked`, hết hạn, `OPEN`, `UPHELD`, `REJECTED`, `WITHDRAWN`.
- [x] V-M. Commit `feat(mobile): report order problems and post-release claims`.

### Task C4: Vụ việc `post_release`

**Files:** Modify `cases_repository.dart`, `cases_screens.dart`. Test `test/cases_test.dart`.

- [x] Test parse `amount`, `max_amount`, `kind`; màn hiện `Khiếu nại sau hoàn tất`, số yêu cầu, mức tối đa, số được duyệt; bước ANALYZING không hiện với loại này.
- [x] V-M. Commit `feat(mobile): show post-release cases`.

### Task C5: Báo cáo vi phạm tài sản

**Files:** Create `features/marketplace/data/report_repository.dart`, `features/marketplace/presentation/report_asset_screen.dart`. Modify `project_detail_screen.dart`, router, `RouteNames`. Test `test/report_asset_test.dart`.

**Interfaces — Produces:** `ReportRepository.submit(assetId, ReportInput) → ReportReceipt`; route `/project/:assetId/report`.

- [x] Test body đúng `claim_type, is_rights_holder, original_url, statement, good_faith_ack`; `statement` 30–5000 ký tự theo rune; URL chỉ http/https, tối đa 2000; phải có cam kết.
- [x] Sau khi gửi hiện `case_no`, mở được vụ. V-M. Commit `feat(mobile): report asset violations`.

### Task C6: Giấy phép của tôi

**Files:** Create `features/orders/data/licenses_repository.dart`, `features/orders/presentation/my_licenses_screen.dart`. Modify router, `order_detail_screen.dart`. Test `test/my_licenses_test.dart`.

- [x] Test đọc `/me/licenses?role=buyer`, chi tiết có mã, gói, tên dự án, ngày cấp, trạng thái `ACTIVE/REVOKED`; sao chép mã.
- [x] Test tra mã `/licenses/:code`: 404 báo không tìm thấy; không hiện thông tin người mua.
- [x] V-M. Commit `feat(mobile): show issued licenses`.

**Definition of Done Phase C:** ADR-053 Accepted; đơn hoàn tất trong hạn gửi được khiếu nại; G04, G05, G09, G10 đóng.

---

## Phase D: An toàn nội dung người dùng

### Task D1: Chặn người dùng trong chat

**Files:** Create `services/notification-service/migrations/0012_blocks_reports.{up,down}.sql`, `internal/repository/safety.go`, `internal/usecase/chat_safety.go`, `internal/handler/chat_safety.go`, tests.

Schema: `notification.chat_blocks(blocker_id UUID, blocked_id UUID, created_at, PRIMARY KEY(blocker_id, blocked_id), CHECK(blocker_id<>blocked_id))`, index `blocked_id`.

**Interfaces — Produces:** `PUT /chat/blocks/:accountId`, `DELETE /chat/blocks/:accountId`, `GET /chat/blocks`; `usecase.ErrChatBlocked` → `403 CHAT_BLOCKED`; `ChatStore.ChatBlocked(ctx, a, b) (bool, error)` kiểm cả hai chiều.

- [x] Tests: `TestChatSend_BlockedEitherWay_ReturnsErrChatBlocked`, `TestStartCall_Blocked_NoInviteSignal`, `TestChatOpen_Blocked_ReturnsErrChatBlocked`, `TestChatOpenAbout_Blocked_ReturnsErrChatBlocked`, `TestChatUsers_Blocked_ExcludedBothWays`, `TestAnswerCall_BlockedAfterRinging_Rejected`, `TestChatBlock_Self_ReturnsValidation`, `TestChatBlock_Twice_Idempotent`.
- [x] Không báo cho người bị chặn. Lịch sử giữ nguyên.
- [x] V-G `notification-service`. Commit `feat(notification-service): block users in chat`.

### Task D2: Báo cáo người dùng, tin nhắn, job

**Files:** cùng migration 0012, thêm view `admin_read.safety_reports` + GRANT cho `admin_reader`; `internal/repository/safety.go`, `internal/usecase/chat_safety.go`, handler, tests.

Schema: `notification.safety_reports(id, reporter_id, target_kind CHECK IN ('user','message','job'), target_account_id, target_id TEXT, conversation_id, message_snapshot, reason CHECK IN ('harassment','spam','fraud','illegal','sexual','other'), note, created_at)`, unique `(reporter_id, target_kind, target_id)`.

**Interfaces — Produces:** `POST /chat/reports {target_kind, target_id, conversation_id?, reason, note?}` → `201`, lặp lại → `200` cùng `report_id`.

- [x] Tests: `TestReportMessage_Member_StoresServerSnapshot` (nội dung lấy từ DB, bỏ qua client), `TestReportMessage_NonMember_ReturnsNotFound`, `TestReport_Duplicate_ReturnsSameID`, `TestReport_NoteTooLong_ReturnsValidation` (tối đa 1000), `TestReport_DailyLimit_Returns429` (20/ngày).
- [x] View không có email. Thêm test migration đọc view.
- [x] V-G. Commit `feat(notification-service): accept safety reports`.

### Task D3: Giao diện chặn và báo cáo

**Files:** Create `features/inbox/data/safety_repository.dart`, `features/inbox/presentation/widgets/safety_sheets.dart`, `features/account_settings/presentation/blocked_users_screen.dart`. Modify `conversation_screen.dart`, `public_profile_screen.dart`, màn chi tiết job, `prova_settings.dart`, router, call layer. Test `test/safety_flow_test.dart`.

- [x] Test menu hội thoại có `Báo cáo` và `Chặn`; nhấn giữ tin nhắn có `Báo cáo tin nhắn`; hồ sơ công khai và job có báo cáo.
- [x] Test chặn xong: ô nhập bị khoá, nút gọi ẩn, Cài đặt có danh sách và `Bỏ chặn`.
- [x] Test `CHAT_BLOCKED` hiện câu trung tính, không nói ai chặn ai.
- [x] V-M. Commit `feat(mobile): report and block users`.

### Task D4: Đồng ý Điều khoản trước khi tạo nội dung

**Files:** Create `services/user-service/migrations/0022_account_terms_deletion.{up,down}.sql`, `internal/usecase/terms_usecase.go`. Modify `entity/account.go`, `repository/account_repository.go`, `handler/me_handler.go`. Mobile: create `features/auth/presentation/accept_terms_screen.dart`; modify `me.dart`, `app_router.dart`, `route_names.dart`. Tests hai phía.

Migration thêm: `terms_accepted_version TEXT`, `terms_accepted_at TIMESTAMPTZ`, `deletion_requested_at TIMESTAMPTZ`, `deletion_purge_at TIMESTAMPTZ`, partial index trên `deletion_purge_at`.

**Interfaces — Produces:** `entity.PlatformTermsVersion = "2026-11"`; `PUT /me/terms {version}`; `/me` trả `terms_accepted_version`; mobile `Me.termsAcceptedVersion`, route `/terms/accept`.

- [x] Go tests: `TestTerms_CurrentVersion_Stored`, `TestTerms_OldVersion_ReturnsInvalid` (`400 TERMS_VERSION_INVALID`), `TestTerms_Repeat_Idempotent`.
- [x] Mobile tests: chưa đồng ý thì mọi route đăng nhập chuyển sang `/terms/accept`; không có nút tắt; đồng ý xong về đích cũ; lỗi mạng không mở khoá; có link Điều khoản và Chính sách.
- [x] V-G `user-service`, V-M. Commit `feat: require accepting the platform terms on mobile`.

**Definition of Done Phase D:** Chặn có hiệu lực ở server với tin nhắn và cuộc gọi; báo cáo đọc được trong Prova Admin; người dùng phải đồng ý Điều khoản trước khi dùng.

---

## Phase E: Pháp lý và xoá tài khoản

### Task E1: Trang công khai

**Files:** Create `apps/web/lib/legal.ts`, `apps/web/lib/legal.test.ts`, `apps/web/app/privacy/page.tsx`, `apps/web/app/terms/page.tsx`, `apps/web/app/delete-account/page.tsx`, `apps/web/app/child-safety/page.tsx`. Modify `apps/web/app/sitemap.ts`, `robots.ts` nếu cần.

- [x] Test: bốn trang có `h1`; không có link tới `/pricing`, `?v=`, Marketplace, thanh toán; `legalReady()` trả `false` khi thiếu `NEXT_PUBLIC_LEGAL_ENTITY`, `NEXT_PUBLIC_LEGAL_ADDRESS`, `NEXT_PUBLIC_PRIVACY_EMAIL`.
- [x] Nội dung Chính sách: bên vận hành và liên hệ; dữ liệu thu thập gồm tài khoản, hồ sơ, KYC và ảnh giấy tờ, tin nhắn, tệp, giao dịch, thiết bị, thông báo; mục đích; bên nhận gồm Privy, Firebase, OpenAI, ngân hàng hoặc SePay, hạ tầng lưu trữ; bảo mật; lưu giữ và xoá; dữ liệu on-chain không xoá được; quyền người dùng.
- [x] Điều khoản: dựa trên `docs/policies/content-policy-v1-draft.md`, định nghĩa nội dung bị cấm, không dung thứ lạm dụng, cách báo cáo và xử lý. Không đưa con số luật chưa được xác nhận. Ghi trong commit rằng cần O4.
- [x] `/delete-account` nêu tên Prova, các bước trong app và web, email hỗ trợ, dữ liệu bị xoá, dữ liệu được giữ, thời gian 30 ngày.
- [x] V-W. Commit `feat(web): publish privacy, terms and account deletion pages`.

### Task E2: Yêu cầu xoá tài khoản

**Files:** Create `services/user-service/internal/usecase/account_deletion.go`, test. Modify `ban.go` hoặc nơi chặn tại `auth_usecase.go:197`, `rbac_usecase.go:226`, `account_repository.go`, `me_handler.go`, `cmd/main`.

**Interfaces — Produces:** `POST /me/deletion {email}` → `202 {purge_at}`; `AccountDeletionUsecase.Request(ctx, accountID, email, jti, accessExpiresAt)`; lỗi đăng nhập `403 ACCOUNT_DELETION_PENDING`; event `auth.account.deletion_requested {account_id, purge_at}`.

- [x] Tests: `TestDeletionRequest_EmailMatches_SetsPurgeIn30Days`, `TestDeletionRequest_WrongEmail_NoChange`, `TestDeletionRequest_RevokesSessionsAndDenylistsToken`, `TestDeletionRequest_Repeat_KeepsPurgeDate`, `TestLogin_PendingDeletion_ReturnsPending`, `TestRefresh_PendingDeletion_Rejected`, `TestDeletionRequest_StaffRole_Refused`.
- [x] So email không phân biệt hoa thường. Cập nhật tài khoản, thu hồi token, outbox trong một transaction. Route có rate limit 5/giờ.
- [x] V-G. Commit `feat(user-service): request account deletion`.

### Task E3: Xoá dữ liệu sau 30 ngày

**Files:** Modify `account_deletion.go`, `internal/privy/privy.go`, `internal/config/config.go`, repository liên quan, `cmd/main`, `.env.example` nếu có, tests.

**Interfaces — Produces:** `RunSweep(ctx)`; `PurgeDue(ctx)`; `privy.Client.DeleteUser(ctx, did)` gọi `DELETE https://api.privy.io/v1/users/{did}`, Basic auth bằng app ID và `PRIVY_APP_SECRET`, header `privy-app-id`; event `auth.account.deleted {account_id}`.

- [ ] Tests: `TestPurge_Due_AnonymizesAccountAndProfile`, `TestPurge_NotDue_NoChange`, `TestPurge_RemovesWalletsOAuthPrivyTotpSkillsPortfolio`, `TestPurge_DeletesKYCImages`, `TestPurge_KeepsAccountIDForOrdersAndCases`, `TestPurge_PrivyFails_RetriesNextSweep`, `TestPurge_PrivyNotFound_Continues`, `TestPurge_Twice_Idempotent`, `TestPurge_EmailCanRegisterAgain`.
- [ ] Email thành `deleted+<id>@deleted.invalid`; đặt `deleted_at`. Giữ audit, đánh giá ẩn danh, số giấy tờ đã băm phục vụ chống gian lận, đơn và vụ việc ở service khác; các mục này phải khớp Chính sách.
- [ ] Không có `PRIVY_APP_SECRET`: log cảnh báo không kèm định danh, giữ tài khoản ở trạng thái chờ, không xoá một nửa.
- [ ] V-G. Commit `feat(user-service): purge deleted accounts after the grace period`.

### Task E4: Service khác xử lý sự kiện xoá

**Files:** `services/notification-service/internal/queue/*`, usecase, repository; `services/asset-service/internal/queue/*`, usecase; `services/job-service/internal/queue/*`, usecase; tests. Đọc HANDOVER trước.

- [ ] Khi `deletion_requested`: notification xoá device token; asset tạm dừng tài sản `LISTED` với lý do `ACCOUNT_DELETION`; job đóng job `open` với lý do tương ứng. Nếu CHECK chặn lý do, thêm migration kế tiếp của service.
- [ ] Khi `deleted`: notification xoá blocks, thay nội dung tin nhắn của tài khoản bằng `Tin nhắn đã bị xoá`, xoá tệp chat của họ.
- [ ] Test mỗi consumer: idempotent, event lặp không đổi kết quả, không đụng đơn đang giữ tiền, hợp đồng, tranh chấp.
- [ ] `WITH_RABBIT=1 bash scripts/go-test.sh` từng service. Commit `feat: apply account deletion across services`.

### Task E5: Xoá tài khoản trên web

**Files:** Modify `apps/web/lib/session.ts`, `apps/web/app/components/shared/SettingsView.tsx`, thông báo đăng nhập. Tests cạnh file.

- [ ] Test: phải nhập đúng email mới bật nút; thành công thì đăng xuất; `ACCOUNT_DELETION_PENDING` có câu hướng dẫn liên hệ.
- [ ] V-W. Commit `feat(web): let users delete their account`.

### Task E6: Xoá tài khoản và link pháp lý trên mobile

**Files:** Add `url_launcher` vào `apps/mobile/pubspec.yaml`. Create `shared/media/open_url.dart`, `features/account_settings/presentation/delete_account_screen.dart`. Modify `prova_settings.dart`, `login_screen.dart`, `quick_login_screen.dart`, `accept_terms_screen.dart`, `me_repository.dart`, router. Test `test/delete_account_test.dart`, `test/legal_links_test.dart`.

**Interfaces — Produces:** `openUrlProvider`, chỉ mở `$origin/privacy`, `/terms`, `/delete-account`.

- [ ] Test Cài đặt có `Xoá tài khoản`, `Điều khoản`, `Chính sách bảo mật`; các chữ ở màn đăng nhập bấm được.
- [ ] Test màn xoá nêu dữ liệu bị xoá, dữ liệu được giữ, 30 ngày, cảnh báo đơn đang chạy; sai email không gửi; thành công thì xoá phiên, token sinh trắc học và về đăng nhập.
- [ ] V-M. Commit `feat(mobile): delete account and open legal pages`.

### Task E7: Thông báo dữ liệu nhạy cảm

**Files:** Modify `kyc_settings_screen.dart`, luồng xin camera và micro trong gọi, AI sheet ở Task G2. Test `test/kyc_disclosure_test.dart`.

- [ ] Test `kyc_showsDisclosureBeforeCamera`: trước khi mở camera có màn nêu dữ liệu, mục đích, nơi xử lý, thời hạn; có `Đồng ý` và `Không đồng ý`; từ chối thì không gọi `pickImage`.
- [ ] Nếu đổi chữ đồng ý: tăng `KYC_CONSENT_VERSION` cùng backend.
- [ ] Xin camera và micro đúng lúc bắt đầu cuộc gọi, từ chối thì báo rõ.
- [ ] V-M. Commit `feat(mobile): disclose sensitive data before KYC capture`.

**Definition of Done Phase E:** Có đường xoá tài khoản trong app và trên web; dữ liệu cá nhân được xoá sau hạn, dữ liệu giao dịch còn; Chính sách đọc được công khai và mở được trong app.

---

## Phase F: Hồ sơ, hạn mức, phân trang

### Task F1: Cấp hồ sơ và kiểm tra khi ứng tuyển

**Files:** Create `features/profile/data/profile_level.dart`, `features/profile/presentation/widgets/profile_level_card.dart`, `features/jobs/presentation/widgets/apply_profile_sheet.dart`. Modify `profile_screen.dart`, `job_application_screen.dart`. Test `test/profile_level_test.dart`.

- [ ] Bảng test giống `apps/web/lib/profileLevel.test.ts`: L1, L2 (`headline`, `bio`, 1 kỹ năng), L3 (KYC approved, không cần L2), `applyMissing`.
- [ ] Test thiếu tiêu đề hoặc kỹ năng: nút gửi tắt, sheet mở, điền xong form vẫn giữ nội dung.
- [ ] V-M. Commit `feat(mobile): profile levels and the apply check`.

### Task F2: Trình độ và đề xuất kỹ năng

**Files:** Modify `skill_tags_screen.dart`, `profile_repository.dart`. Test `test/skill_editor_test.dart`.

- [ ] Test chọn `beginner/intermediate/expert`, số năm 0–50; đề xuất gửi `/profiles/me/skills/proposals`; kỹ năng `pending` có nhãn `Chờ duyệt` và được giữ khi lưu.
- [ ] V-M. Commit `feat(mobile): edit skill level and propose skills`.

### Task F3: Hạn mức

**Files:** Modify `jobs_repository.dart`, `seller_repository.dart`, `manage_jobs_screen.dart`, `my_assets_screen.dart`. Test thêm vào test tương ứng.

- [ ] Test đọc `/me/jobs/limit`, `/me/assets/limit`; hiện `3/7`; `limit:null` là không giới hạn; bản Play không mời nâng gói.
- [ ] V-M. Commit `feat(mobile): show project limits`.

### Task F4: Tour theo tài khoản

**Files:** Modify `services/user-service/internal/entity/tour.go`, test; `apps/web/lib/tours.ts` nếu test đồng bộ yêu cầu; mobile `me.dart`, `home_tour.dart`, `main_shell` hoặc nơi tự mở tour.

- [ ] Test Go chấp nhận `mobile-home`, `mobile-post-job`. Test web không tự hiện hai id này.
- [ ] Test mobile: đã có id thì không tự mở; hoàn tất hoặc bỏ qua gọi `PUT /me/tours/mobile-home`; lỗi lưu không chặn app.
- [ ] V-G, V-M, V-W. Commit `feat: remember mobile tours per account`.

### Task F5: Phân trang

**Files:** Modify `market_repository.dart`, `market_providers.dart`, `marketplace_screen.dart`, `seller_repository.dart`, `my_assets_screen.dart`. Test thêm.

**Interfaces — Produces:** `MarketPage{items, nextCursor}`; `MarketRepository.browse(filter, {cursor})`.

- [ ] Test cuộn tải trang 2 bằng `cursor`, không trùng id; hết `next_cursor` thì dừng; lỗi trang sau giữ danh sách đang có.
- [ ] V-M. Commit `feat(mobile): page marketplace and seller assets`.

**Definition of Done Phase F:** G11, G12, G17 đóng; dữ liệu kỹ năng đồng nhất với web.

---

## Phase G: Gói và AI Credit

### Task G1: Xem gói và Credit

**Files:** Create `features/billing/data/billing_repository.dart`, `features/billing/providers/billing_providers.dart`, `features/billing/presentation/billing_screen.dart`. Modify router, More, `notification_text.dart`. Test `test/billing_screen_test.dart`.

**Interfaces — Produces:** `BillingRepository.me()`, `creditTransactions(page)`; route `/billing`.

- [ ] Test hiện gói, kỳ, trạng thái, hạn mức, số dư, đã dùng, lịch sử Credit.
- [ ] Test bản Play không có `/billing/checkout`, nút nâng cấp, gia hạn, giá khuyến mãi, QR hay link. Chỉ có câu trung tính ở phần gói.
- [ ] `billing.*` mở `/billing`. V-M. Commit `feat(mobile): view plan and AI credits`.

### Task G2: Dùng Credit tối ưu brief

**Files:** Create `features/billing/presentation/ai_confirm_sheet.dart`. Modify `billing_repository.dart`, `create_job_screen.dart`. Test `test/ai_confirm_test.dart`.

**Interfaces — Produces:** `quote(action, chars)`, `generate(action, input, expectedCost, idempotencyKey)`, `generation(id)`; khoá sinh bằng `Random.secure()`.

- [ ] Test huỷ không gọi `generate`; thử lại dùng cùng khoá; `COST_CHANGED` hỏi lại; `INSUFFICIENT_CREDITS` báo hết Credit, không mời mua; poll 1,5 giây; kết quả xem trước, chỉ thay form khi bấm `Dùng kết quả`.
- [ ] Sheet ghi nội dung được gửi tới OpenAI. V-M. Commit `feat(mobile): optimize job briefs with AI credits`.

**Definition of Done Phase G:** Dùng được Credit; bản Play không có đường mua.

---

## Phase H: Công cụ người bán

### Task H1: Sửa giá và bật/tắt gói

**Files:** Create `features/marketplace/data/license_rules.dart`, `features/marketplace/presentation/edit_licenses_screen.dart`. Modify `seller_repository.dart`, `my_assets_screen.dart`, router. Test `test/edit_licenses_test.dart`.

**Interfaces — Produces:** `SellerRepository.setLicenses(SellerAsset, List<SellerLicense>)`, gửi `PATCH /assets/:id {licenses, rights_warranty:true}` với `If-Match`.

- [ ] Test giữ nguyên `price_avax_wei`, `slots`, `attribution_required`, `prior_licenses`, `prior_licenses_note` của mọi gói.
- [ ] Test gói Độc quyền (`extended`, `slots==1`) chỉ đọc, kèm `Quản lý trên web` không có link mua; không được tắt hết gói; bắt buộc tick cam kết quyền; `412` báo tải lại.
- [ ] Test không tăng hoặc giảm suất trên mobile.
- [ ] V-M. Commit `feat(mobile): edit license prices and availability`.

### Task H2: Sửa thông tin cơ bản

**Files:** Modify `seller_repository.dart`, `my_assets_screen.dart` hoặc màn sửa mới. Test thêm.

- [ ] Test sửa tiêu đề, mô tả với `If-Match`; lỗi validate hiện đúng trường. Không làm upload hay đổi ảnh trong plan này.
- [ ] V-M. Commit `feat(mobile): edit asset title and description`.

**Definition of Done Phase H:** G03 đóng hoàn toàn.

---

## Phase I: Hồ sơ nộp và kiểm tra cuối

### Task I1: Tài liệu nộp Play

**Files:** Create `docs/store/google-play-submission.md`.

- [ ] Viết: thông tin store tiếng Việt; hướng dẫn reviewer không chứa mật khẩu hay OTP thật; bảng Data safety theo từng SDK và dữ liệu; đề xuất Financial features là câu trả lời **cần owner xác nhận**; content rating; đối tượng 18+; danh sách quyền và lý do; quy trình moderation; closed test; UAT máy thật; checklist O1–O9.
- [ ] Mỗi khai báo trỏ tới code tương ứng. Không ghi "đảm bảo được duyệt".
- [ ] Commit `docs(mobile): prepare the Google Play submission pack`.

### Task I2: Kiểm tra toàn bộ

- [ ] Chạy V-M; V-G cho `user-service`, `notification-service`, `escrow-service`, `dispute-service`, `asset-service`, `job-service`; V-W; E2E liên quan trong `test/e2e`.
- [ ] `bash scripts/build-play.sh`, lưu kết quả kiểm tra. Build web bằng `npm run build`.
- [ ] Render UI-01 đến UI-20 bằng công cụ `apps/mobile/tool/render_*.dart` ở 393 × 852 và 320 × 640, xem từng ảnh, sửa lỗi bố cục. Lưu ảnh ngoài git và ghi đường dẫn vào progress.
- [ ] Rà `lib/` với bản Play cho `checkout`, `Mua ngay`, `AVAX`, `Fuji`, `dữ liệu mẫu`; mọi kết quả còn lại phải giải thích được.
- [ ] Chạy `graphify update .`, commit `chore(graphify): update graph`.
- [ ] Viết báo cáo cuối vào progress: commit, số test, đường dẫn AAB, phần chưa kiểm trên máy thật, việc owner.

## Definition of Done toàn plan

- Mọi task A1–I2 đã tick, lệnh kiểm tra xanh, cây làm việc sạch.
- AAB release ký bằng upload key, `targetSdk 36`, không có quyền bị cấm, native 16 KB.
- Bản Play không có mua trong app, không tạo ví, có điều khoản, báo cáo, chặn, xoá tài khoản, Chính sách bảo mật.
- Báo cáo cuối nêu rõ việc chưa thể tự làm. Không tuyên bố app chắc chắn được duyệt.

## Ngoài plan

Gửi tệp trong chat, điểm phù hợp ứng viên, logo job, thống kê tài sản, mua trong app, Play Billing, giỏ hàng trên mobile, iOS.

## Nguồn chính sách đã đọc ngày 18/11/2026

[Target API](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) · [16 KB](https://developer.android.com/guide/practices/page-sizes) · [Closed test](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) · [Chuẩn bị review](https://support.google.com/googleplay/android-developer/answer/9859455?hl=en) · [Payments](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en) · [Giải thích Payments](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en) · [Ví và sàn crypto](https://support.google.com/googleplay/android-developer/answer/16329703?hl=en) · [Nội dung blockchain](https://support.google.com/googleplay/android-developer/answer/13607354?hl=en) · [Financial features](https://support.google.com/googleplay/android-developer/answer/13849271?hl=en) · [UGC](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en) · [User Data](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en) · [Xoá tài khoản](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) · [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) · [Quyền truy cập ảnh](https://support.google.com/googleplay/android-developer/answer/14115180?hl=en) · [Privy test accounts](https://docs.privy.io/recipes/using-test-accounts) · [Privy xoá user](https://docs.privy.io/api-reference/users/delete)
