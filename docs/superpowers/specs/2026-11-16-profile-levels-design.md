# Cấp hồ sơ, kỹ năng dạng kéo, kiểm tra hồ sơ khi ứng tuyển

- **Ngày:** 16/11/2026
- **Trạng thái:** Chờ owner duyệt
- **Liên quan:** ADR-048 (D4, D8: giới hạn dự án và thưởng hồ sơ), ADR-033 (KYC)

## Mục tiêu

Người dùng tự điền hồ sơ mà không thấy bị ép. Mỗi lần được hỏi thông tin, họ thấy rõ mình nhận lại gì. Họ chỉ bị chặn khi thật sự cần, và khi bị chặn thì điền ngay tại chỗ.

**Đạt khi:**
- Trang hồ sơ cho biết cấp hiện tại, các mục còn thiếu, và phần thưởng của cấp tiếp theo.
- Mỗi kỹ năng có cấp độ và số năm, đều chỉnh bằng thanh kéo.
- Bấm Apply Now khi thiếu headline hoặc kỹ năng thì bổ sung được ngay trong màn ứng tuyển. Nội dung đơn đang soạn không mất.

**Ngoài phạm vi (đợt sau):**
- Kinh nghiệm và Học vấn.
- Tính sản phẩm đã đăng trên chợ là portfolio.
- Chặn ứng tuyển ở phía server (job-service).

## 1. Ba cấp hồ sơ

| Cấp | Điều kiện | Quyền lợi (gói Free) |
|---|---|---|
| L1 Cơ bản | Mặc định sau khi đăng ký: tên hiển thị, username, email đã xác minh | 3 dự án / 3 job (`project_limit`) |
| L2 Hoàn chỉnh | `ProfileComplete` hiện tại (ADR-048 D8): bio, headline, ít nhất 1 kỹ năng. Avatar và link portfolio là mục gợi ý, không bắt buộc | **+2** dự án / +2 job (hiện là +1) |
| L3 KYC Verified | KYC được duyệt. Độc lập với L2 | +2 dự án / +2 job (như hiện tại), huy hiệu Verified |

- L3 không cần đạt L2 trước. Công thức `EffectiveLimit` trong billing giữ nguyên.
- Giao diện vẫn vẽ 3 bậc. Người đã KYC nhưng chưa đủ L2 thấy L3 đã đạt và L2 còn thiếu mục nào.
- Cấp hiển thị là cấp cao nhất đã đạt theo thứ tự L1 → L2 → L3. Người có KYC nhưng thiếu L2 hiển thị "L3", kèm một dòng nhắc hoàn thiện L2.
- Với gói Free, tối đa là 3 + 2 + 2 = 7 (trước đây là 6).

**Thay đổi ở backend:**
- Migration mới của billing-service: `UPDATE billing.plans SET profile_bonus_slots = 2 WHERE code = 'free'`. Bản down đặt lại về 1.
- ADR-048 D4 cập nhật thành "Free: 3 + 2 (KYC) + 2 (Profile) = tối đa 7". D8 giữ nguyên.
- user-service không đổi, vì định nghĩa "hoàn chỉnh" giữ nguyên và không cần job tính lại.
- Cấp được tính ở web từ dữ liệu `useMyProfile`, gồm `bio`, `headline`, `skills` và `kyc_status`. Không thêm field mới vào API.

## 2. Làm người dùng chịu điền

- **Thẻ "Cấp hồ sơ"** ở đầu trang Hồ sơ. Thẻ gồm thanh 3 bậc, cấp hiện tại và danh sách việc còn thiếu.
  - Ví dụ một dòng: "Thêm giới thiệu (bio), còn 1 mục nữa là +2 dự án/job".
  - Bấm vào một mục thì cuộn tới đúng ô và focus vào đó.
  - Các mục gợi ý (avatar, link portfolio, mạng xã hội) nằm dưới nhãn "Gợi ý thêm", không ghi phần thưởng.
- **Nhắc trên Dashboard:** một dòng nhỏ, có nút ẩn. Ẩn rồi thì không hiện lại trong 7 ngày (lưu `localStorage`, có try/catch). Không bật popup khi đăng nhập.
- **Ghi nhận khi xong:** lưu hồ sơ mà lên cấp thì hiện toast "Đã lên Level 2, +2 lượt đăng dự án/job".
- **Không cắt dữ liệu:** người dùng đang điền dở mà rời đi thì vẫn dùng cơ chế nháp hiện có của từng form.

## 3. Kỹ năng dạng kéo

Sửa trong `ProfileSkillsEditor`, mỗi kỹ năng đã chọn có 2 thanh kéo:
- **Cấp độ:** `<input type="range" min=0 max=2 step=1>`, ánh xạ sang beginner / intermediate / expert. Bên dưới có 3 nhãn (Cơ bản, Trung cấp, Chuyên gia). Có `aria-valuetext` là tên cấp.
- **Số năm:** `<input type="range" min=0 max=20 step=1>`. Số hiện ngay bên cạnh, ví dụ "3 năm". Kéo tới 20 thì hiện "20+ năm".
- **Dữ liệu cũ có số năm > 20:** vẫn hiện "20+" và giữ nguyên giá trị đã lưu cho tới khi người dùng kéo. Backend vẫn giới hạn 50, không đổi.
- Thanh kéo là input gốc của trình duyệt, không thêm dependency. Dùng được bằng phím mũi tên. Màu theo token `brand-cobalt` (`accent-color`).
- `ClientPostJobView` có ô năm/cấp tương tự. Đợt này **không** đổi ô đó.

## 4. Luồng Apply Now

```
Job Detail → Apply Now → FreelancerApplyJobView
   ├─ thiếu headline hoặc kỹ năng → khối "Bổ sung hồ sơ" (ngay trên form)
   │      headline + chọn kỹ năng (dùng chung thanh kéo)
   │      "Lưu và tiếp tục" → lưu hồ sơ → khối ẩn, nút Nộp đơn bật
   └─ đủ → form ứng tuyển như hiện tại → Submit → tạo proposal
```

- **Kiểm tra:** `headline.trim() !== ''` và có ít nhất 1 kỹ năng, đọc từ `useMyProfile`.
- **Khi thiếu:** form ứng tuyển vẫn hiện để người dùng soạn trước, nhưng nút Nộp đơn bị tắt. Cạnh nút có dòng lý do, kèm link cuộn tới khối bổ sung.
- **Lưu:** headline đi qua API cập nhật hồ sơ hiện có, kỹ năng qua `PUT /profiles/me/skills`. Lưu xong thì invalidate `MY_PROFILE_KEY`. Giá, số ngày và thư đang nhập nằm trong state của form nên không mất.
- **Lưu lỗi:** hiện lỗi ngay trong khối, giữ nguyên nội dung đã nhập.
- **Tách component:** phần chọn kỹ năng gọn tách thành `SkillPicker`, dùng chung với `ProfileSkillsEditor`, để không viết logic chọn kỹ năng hai lần.

## 5. Kiểm thử

- **Go (billing):** test `EffectiveLimit` với `profile_bonus_slots = 2` cho 4 trường hợp: không bonus, chỉ KYC, chỉ profile, cả hai = 7. Chạy migration up/down.
- **Vitest:**
  - Thẻ cấp hồ sơ: L1/L2/L3, mục thiếu, trường hợp KYC nhưng thiếu L2.
  - Thanh kéo: phím mũi tên đổi cấp và năm, "20+", giá trị cũ > 20 giữ nguyên.
  - Cổng Apply: thiếu thì khối hiện và nút tắt; lưu xong thì nút bật và thư đã nhập còn nguyên; đủ thì không có khối.
- Tên test theo quy ước `TestX_Scenario_Expected`.

## Sửa đổi 16/11/2026 (owner)

- **Cổng Apply là modal bắt buộc** (thay khối nằm trên form ở §4): vào màn ứng tuyển mà thiếu headline hoặc kỹ năng thì modal "Bổ sung hồ sơ để ứng tuyển" mở ngay. Đóng, Esc hoặc bấm nền thì quay về job, không ứng tuyển được. Lưu đủ thì modal tự đóng. Nút Gửi vẫn tắt khi còn thiếu.
- **Modal "Hồ sơ cơ bản" sau onboarding:** hiện một lần ngay sau khảo sát, gồm tên hiển thị (điền sẵn), headline, và kỹ năng nếu tài khoản là freelancer. Lưu qua `PATCH /profiles/me` (đồng bộ session khi đổi tên) và `PUT /profiles/me/skills`. Có nút "Để sau". Không có avatar và username.
- Cả hai dùng chung `ProfileBasicsDialog` (`apps/web/app/components/workspace/`), theo mẫu dialog có sẵn (`useDialogFocus`).
