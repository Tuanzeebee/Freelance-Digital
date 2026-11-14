# Thiết kế UI: Gói dịch vụ, AI Credit, giới hạn dự án (Phase 3)

- **Ngày:** 2026-11-14 · **Trạng thái:** owner DUYỆT 14/11 (bản 2, bảng giá giữ 3 thẻ như bản 1)
- **Nghiệp vụ:** [ADR-048](../../decisions/048-subscription-ai-credits.md) (D1–D18)
- **Mockup:** [2026-11-14-subscription-ui-mockup.html](2026-11-14-subscription-ui-mockup.html). Mở bằng trình duyệt; thanh trên cùng chuyển giữa 6 màn + hộp xác nhận AI, có nút sáng/tối. Tailwind CDN chỉ để xem; code thật dùng token trong `apps/web/app/globals.css`.
- **Quy tắc:** [apps/web/DESIGN.md](../../../apps/web/DESIGN.md). Skill áp dụng: `frontend-design`, `impeccable` (critique bản 1: 25/40, snapshot ở `.impeccable/critique/`).

## 1. Hướng thiết kế (owner chọn: tối giản hơn nữa, sửa tất cả, có polish)

Màn vận hành (Gói của tôi, Ví Credit, Giới hạn, Lịch sử) ưu tiên đọc nhanh và nhất quán; bảng giá là màn thuyết phục. Cả hai dùng cùng một bộ token Prova, không thêm màu.

- **Bảng giá giữ 3 thẻ như bản 1** (owner chọn lại 14/11): Free có thang 3 → +2 KYC → +1 hồ sơ ngay trong thẻ, Plus là thẻ navy cố định `#0A2540` có nhãn "Tháng đầu 26.000 đ", Pro thẻ thường. Không còn bảng so sánh lặp lại; quyền lợi chung (giá Credit mỗi lần, phí 8%) gom vào một đoạn dưới 3 thẻ. Mobile xếp dọc theo thứ tự Free, Plus, Pro.
- **Bỏ chi tiết template:** không nhãn eyebrow chữ hoa, không chuỗi meta nối "·", không card lồng card, không glow (nút cobalt chỉ có bóng trung tính ở giao diện sáng), không ký tự Unicode thay icon (dùng lucide).
- **Danh sách thay card:** số liệu trên màn vận hành là danh sách có đường kẻ (`dl` + `divide-y`), card chỉ dùng cho khối thao tác (thanh toán, danh sách chọn).
- **Một chữ cho chu kỳ: "tháng".** Không dùng "kỳ" trên giao diện.
- Một font Plus Jakarta Sans, số dùng tabular-nums. JetBrains Mono chỉ cho mã thanh toán, số hoá đơn, MST.
- Chi tiết trình duyệt theo palette: `::selection` cobalt, `caret-color`, vòng focus cobalt 2px, `text-underline-offset`.

## 2. Đặt màn ở đâu

| Màn | Vị trí |
|---|---|
| Bảng giá | View `pricing` trong `ClientLayout` (Header đã link tới). **Thay hẳn** `app/components/landing/PricingPage.tsx`: bản cũ là dữ liệu giả (USDC, gói năm, tỷ giá cứng 25.400), trái ADR-011. Đọc `GET /billing/plans`. |
| Thanh toán | Sau khi chọn gói (đã đăng nhập). Chưa đăng nhập thì đi qua đăng nhập rồi quay lại, giữ đích như CTA landing. |
| Gói của tôi, Ví Credit, Giới hạn dự án, Lịch sử | Một mục sidebar workspace mới **"Gói & AI Credit"** (id `billing`, icon `Gem`) cho cả client và freelancer, đặt trên "Cài đặt"; bên trong 4 tab `FilterTabs`. Mobile vào từ menu tài khoản. |
| Huy hiệu gói | `UserProfileDropdown` hiện Free / Plus / Pro và dòng "Gói & AI Credit". |
| Hết chỗ khi đăng | API trả `403 PROJECT_LIMIT_REACHED` → `Dialog` "Đã dùng 10/10 tài sản đang bán" + "Quản lý dự án" / "Xem gói". Client không tự chặn trước. |
| Cảnh báo vượt giới hạn | Dải amber trên đầu workspace khi có `closes_at` (D18), link tới tab Giới hạn dự án. Thông báo qua notification-service lúc bắt đầu vượt, trước 2 ngày, và khi đã tự đóng. |

## 3. Từng màn

**Bảng giá.** Tiêu đề, một câu nói rõ gói chỉ đổi số dự án và Credit. Ba thẻ gói, một đoạn quyền lợi chung. Ba câu hỏi dạng `dl`, trong đó có luật tự đóng sau 7 ngày. Nút theo người xem: chưa đăng nhập → "Bắt đầu miễn phí" / "Dùng Plus với 26.000 đ"; đã dùng giá tháng đầu → "Chọn Plus"; gói hiện tại → nút khoá "Gói hiện tại".

**Thanh toán, 2 bước.** Bước 1: xác nhận gói + thông tin hoá đơn (không bắt buộc), xong thì thu gọn thành một dòng có "Sửa". Bước 2: VietQR | Thẻ quốc tế (rail server tắt thì ẩn). VietQR dùng lại phần QR của `CheckoutPanel` (ảnh, số tiền, `CopyValue` mã `PVS…` vùng chạm 44px, đếm ngược `role="status"`) + `SandboxBanner`. Trạng thái mã hết hạn có "Tạo mã mới" và nói rõ tiền đã chuyển vẫn được ghi nhận. Tóm tắt nằm **trên** QR ở mobile, dính bên phải ở desktop. Có link "Đổi gói". Trang chỉ hiện điều billing-service báo, không tự kết luận đã trả.

**Gói của tôi.** Tên gói + `StatusBadge` (emerald Đang hoạt động / amber Đang ân hạn / slate Đã hết hạn), một câu trạng thái có ngày cụ thể. Nút chính đổi theo trạng thái: ân hạn → "Gia hạn"; đang hoạt động → "Gia hạn sớm" là nút phụ, "Nâng cấp Pro" là nút chính. Hai cột danh sách: Đang dùng (tài sản, job, Credit với thanh tiến trình) và Gia hạn (cách trả, tháng gần nhất, công tắc nhắc trước 3 ngày; Stripe: "Tự động gia hạn"). Free: dòng gợi ý KYC/hồ sơ khi còn chỗ thưởng chưa nhận.

**Ví Credit.** Số còn lại lớn, ngày làm mới. Thanh 3 đoạn có `aria-label` đọc đủ số, chú thích ô vuông màu + chữ (đã dùng dùng slate đủ đậm). Giá mỗi thao tác đọc từ API. Lịch sử phân trang.

**Giới hạn dự án.** Dòng giới hạn hiện tại + link nhận chỗ thưởng. Khi vượt: dải amber "7 job đang mở, giới hạn là 5… nếu đến 21/11 vẫn vượt, hệ thống sẽ đóng 2 job được đánh dấu" + "Nâng cấp Plus". Tab Tài sản x/y · Job x/y. Danh sách chọn nhiều; mỗi dòng có badge **"Tự đóng 21/11"** cho đúng các dự án sweep sẽ chọn (`candidates` từ `GET …/me/limit`) hoặc **"Không tự đóng"** cho dự án có đơn/hợp đồng/tranh chấp; badge xuống dưới ở mobile. Một đoạn giải thích thứ tự chọn (ADR-048 §7.1). "Đóng job đã chọn" / "Tạm dừng đã chọn" luôn qua `Dialog` xác nhận nêu tên dự án. Mục **"Hệ thống đã đóng"** liệt kê dự án có lý do `plan_limit` với nút "Khôi phục" (vẫn kiểm giới hạn ở server).

**Lịch sử.** Bảng hoá đơn cuộn ngang trong khung (khung `relative` để nhãn ẩn không làm tràn trang), danh sách thay đổi gói. "Xem hoá đơn" mở trang in được (`@media print`), ghi rõ là hoá đơn nội bộ, chưa phải hoá đơn điện tử (ADR-048 R2).

**Hộp xác nhận AI** (trong `AssetAssist` và form đăng job). Bỏ tự sinh khi nhập tiêu đề. Nút "Tối ưu bằng AI, N Credit" lấy giá từ `GET /billing/ai/quote`. Dialog: độ dài nội dung, số dư trước → sau, một câu gộp cam kết (chỉ trừ khi có kết quả, gửi tới OpenAI không kèm tên/liên hệ). "Huỷ" không gọi API; "Dùng N Credit" sinh `Idempotency-Key` một lần cho lần bấm đó. Trạng thái: đang tối ưu (ô mô tả khoá), lỗi ("Chưa tối ưu được mô tả. Đã hoàn N Credit." + Thử lại mở lại dialog), `409 COST_CHANGED` (mở lại với giá mới), không đủ Credit (nút chính thành "Xem gói").

## 4. Component dùng lại

`project-ui`: `StatCard` (chỉ khi cần), `FilterTabs`, `ProgressBar`, `Dialog` + `DIALOG_BTN`. `marketplace/ui.tsx`: `card`, `Button`, `PageHeader`, `Segmented`, `ErrorBox`, `EmptyState`, `Shimmer`, `CopyValue`, `StatusBadge`. `shared`: `SandboxBanner`, `HelpTip`. Phần QR tách từ `CheckoutPanel` thành component dùng chung, không chép code. Không thêm package UI.

Code mới: `lib/billing.ts` (types + hook react-query như `lib/orders.ts`), `app/components/billing/` (PricingPlans, BillingCheckout, BillingOverview, CreditWallet, ProjectLimits, BillingHistory, InvoicePrint, AiConfirmDialog, LimitBanner).

## 5. Đã kiểm trên mockup (14/11)

- 375px và 1280px, sáng và tối; không tràn ngang ở cả 7 màn (`scrollWidth = clientWidth`).
- Detector impeccable: 34 → 15 cảnh báo; hết glow, card lồng card, chấm pulse, sọc nền, type phẳng. 15 còn lại là padding/màu chữ do class Tailwind CDN mà detector tĩnh không đọc được, đã xem bằng ảnh chụp.
- Đã bỏ một câu hứa không có căn cứ ("liên hệ trong 1 ngày làm việc") và sửa câu sai về công tắc nhắc gia hạn.

## 6. Checklist khi code

- Màu qua token + `dark:`; trạng thái emerald/amber/rose theo DESIGN.md.
- Chuỗi VN + EN qua `t(lang, vn, en)`; tiền qua `formatVND`; ngày tháng thật từ API.
- Loading skeleton, lỗi có Thử lại, empty state thật (chưa có hoá đơn, chưa dùng Credit, không có dự án bị đóng).
- `aria-label` cho nút chỉ có icon, `useDialogFocus`, `focus-visible`; thanh meter có chữ đi kèm; vùng chạm ≥ 44px.
- Responsive `sm`/`md`/`lg`; bảng cuộn ngang trong khung, trang không cuộn ngang.
- Chạy `impeccable detect` trên component thật sau khi code.

## 7. Cần owner duyệt

1. ~~Thang dự án làm điểm nhấn~~ → owner chọn giữ 3 thẻ như bản 1 (đã sửa mockup 14/11).
2. Thanh toán 2 bước (hoá đơn trước QR).
3. Giao diện luật tự đóng: dải cảnh báo có ngày, badge "Tự đóng 21/11" trên đúng dự án sẽ bị đóng, mục "Hệ thống đã đóng" có Khôi phục.
4. Thời hạn cảnh báo 7 ngày (cấu hình được).
