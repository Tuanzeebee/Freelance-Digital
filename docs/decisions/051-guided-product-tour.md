# ADR-051: Hướng dẫn sử dụng trong workspace web (guided product tour)

- **Status:** Proposed (17/11/2026, chờ owner duyệt)
- **Context:** spec `docs/superpowers/specs/2026-11-17-guided-tour-design.md`, plan `docs/superpowers/plans/2026-11-17-guided-tour.md`, ADR-011 (VietQR là tiền thật, ví crypto chỉ demo Fuji), ADR-015 (onboarding)

## Context

Người dùng mới làm xong khảo sát onboarding và hộp thoại hồ sơ bước đầu (`ProfileBasicsDialog`) thì vào thẳng workspace có khoảng 30 màn mà không có gì giải thích. Owner muốn có một tour dẫn đi một vòng, rồi giới thiệu từng chức năng chính ở lần đầu người dùng mở chức năng đó. Người dùng phải xem lại được bằng dấu **?** trên trang đang xem hoặc trong **Cài đặt**.

## Decision

### D1. Phạm vi

Một **tour chính** (`main`: sidebar, nhóm chợ tài sản, tìm kiếm, thông báo, menu tài khoản, nút ?) và các **tour màn**:

| id | Vai trò | Màn |
|---|---|---|
| `manage-jobs` | client | `manage-jobs` |
| `post-job` | client | `post-job`, bước 1 của wizard (thanh bước, kỹ năng, chế độ hiển thị, trợ lý AI, Lưu nháp / Tiếp tục) |
| `post-job-scope` | client | `post-job`, bước 2 (mô tả, sản phẩm bàn giao, đính kèm, link Figma) |
| `post-job-budget` | client | `post-job`, bước 3 (ngân sách, thời hạn, escrow, tóm tắt ký quỹ) |
| `post-job-pricing` | client | `post-job`, bước 4 (ba mức giá, thanh trượt, cách tính) |
| `post-job-review` | client | `post-job`, bước 5 (bản xem trước, xác nhận, Đăng / Lưu nháp) |
| `ai-matching` | client | `ai-matching` |
| `job-list` | freelancer | `job-list`, `job-recommendations` |
| `my-proposals` | freelancer | `my-proposals` |
| `contracts` | cả hai | `contracts`, `in-progress` |
| `messages` | cả hai | `messages` |
| `wallet` | cả hai | `wallet` |
| `asset-marketplace` | cả hai | `asset-marketplace` |
| `asset-upload` | cả hai | `asset-upload` (bốn chặng, thông tin tài sản, giấy phép và giá, gói .zip, ảnh xem trước, tải lên và kiểm định). Form nằm sau cổng ví, nên tour chỉ bật khi ví đã xác thực đã kết nối |

Chỉ làm cho web. Mobile đã có guided tour riêng. Admin workspace không có tour. Owner yêu cầu thêm tour `post-job` (17/11) vì đăng job phức tạp, rồi thêm tour cho bước 2–5 của wizard và tour riêng cho Đăng bán tài sản số (`asset-upload`, trước đó là hai bước cuối của tour chợ).

**Một màn, nhiều tour theo bước wizard.** Tour có thể khai báo `scope`: phần tử gốc của một bước wizard (`data-tour="postjob-step-N"`). Tour chỉ áp dụng khi phần tử đó đang hiện, nên mỗi bước tự bật tour của nó ở lần đầu mở, và ? mở tour của bước đang xem. Khi sửa job (cả 5 bước hiện cùng lúc) các bước không gắn `scope`, nên không tour nào tự bật. Tour bước 2–5 có `inSettings: false`: Cài đặt không mở thẳng được một bước giữa wizard, nên chỉ xem lại bằng ?.

### D2. Lưu trạng thái "đã xem" ở user-service

- Migration `0020_account_tours`: `accounts.tours_seen text[] NOT NULL DEFAULT '{}'`.
- `GET /me` trả `account.tours_seen`. `PUT /me/tours/:id` thêm một id (idempotent), trả `{tours_seen}`. Id lạ trả `400 UNKNOWN_TOUR`. Rate limit 60 lần/giờ.
- Danh sách id cố định ở `entity.TourIDs` (Go) và `TOUR_IDS` (`apps/web/lib/tours.ts`). Test hai bên giữ hai danh sách giống nhau.
- Xem lại tour không gọi server. Lần đầu xem hết hoặc bấm Bỏ qua mới ghi. Web cập nhật session trước rồi mới gửi, nên nếu ghi lỗi thì tour vẫn không bật lại trong phiên đó.

### D3. Bộ chạy tour tự viết, không thêm dependency

- `lib/tours.ts`: nội dung tour (VN + EN) là dữ liệu thuần. Mỗi bước chỉ vào phần tử `[data-tour="..."]`.
- `TourOverlay`: khung sáng viền cobalt quanh phần tử và card bước (Quay lại, Tiếp/Xong, Bỏ qua; phím mũi tên và Esc; giữ focus bằng `useDialogFocus`; tôn trọng `prefers-reduced-motion`). Chuyển bước chậm theo yêu cầu owner: khung sáng trượt 0,6s, card hiện sau 0,25s trong 0,4s. Vị trí card tính theo chiều cao đo thật, nên card nằm trên phần tử không che nó. Dưới 640px, card thành bottom sheet. Bước có phần tử không có trên màn hoặc kích thước 0 thì bị bỏ qua; không còn bước nào thì tour tự đóng.
- `TourProvider` bọc `DashboardView`. Cứ 500ms kiểm tra một lần khi chưa có tour nào mở. Tour được chọn là tour mà ? hoặc Cài đặt vừa yêu cầu (giữ trong 5 giây), nếu không có thì là tour tự bật (`pickAutoTour`: tour chính cho tới khi đã xem, sau đó là tour của màn hiện tại cho tới khi đã xem). Tour chỉ bật khi không có hộp thoại `aria-modal` nào khác đang mở và có ít nhất một phần tử của tour đang hiện.
  - Quy tắc này thay cho việc móc vào sự kiện đóng `ProfileBasicsDialog` như spec viết: tour chính tự chờ hộp thoại hồ sơ đóng, tour màn tự chờ dữ liệu render xong, không phải truyền prop qua ba chỗ `ClientLayout` render `DashboardView`.
- Rời màn khi tour màn đang mở thì tour đóng và chưa tính là đã xem.
- Nút ? nằm trong `DashboardHeader`, mà header thuộc `ClientLayout` (bên ngoài provider), nên nút phát sự kiện `window` `prova:tour-help`. Provider chọn tour ở mỗi lần kiểm tra, không chọn lúc bấm, vì bước wizard mới còn đang chạy animation vào: tour của màn (hoặc bước) đang hiện; sau 1 giây vẫn không có thì mở tour chính.
- Cài đặt có tab "Hướng dẫn sử dụng": danh sách tour theo vai trò, dấu "Đã xem", nút "Xem lại" (chuyển sang màn của tour rồi chạy).

### D4. Nội dung

Tour chỉ mô tả những gì đang có. Tour ví ghi rõ thanh toán thật đi qua VietQR bằng VND, còn số dư crypto chạy trên Fuji và chỉ là demo (ADR-011).

## Consequences

- Tài khoản cũ có `tours_seen = {}`, nên sẽ thấy tour chính một lần ở lần vào workspace kế tiếp. Spec đã duyệt điều này vì người dùng hiện tại chưa từng có hướng dẫn.
- Đổi UI làm mất `data-tour` thì bước đó bị bỏ qua, không lỗi. Test `lib/tours.test.ts` kiểm mọi target còn được đánh dấu trong `app/components`.
- Kiểm tra trên trình duyệt thật: `apps/web/e2e/uat_web_tour.cjs` (36/36 ngày 17/11/2026).

## Chưa làm

- Tour cho các màn còn lại (đơn hàng, tranh chấp, gói AI Credit...).
- Đếm số người hoàn thành hoặc bỏ qua tour.
