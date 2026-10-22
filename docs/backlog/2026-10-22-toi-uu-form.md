# Đề xuất tối ưu form: giảm nhập tay bằng combobox, chip và điền sẵn (22/10/2026)

- **Người yêu cầu:** owner (Tuan), 22/10/2026: "Những trường nào cần nhập, có thể tối ưu hoá combobox để chọn hoặc đã nhập sẵn các thông tin, giảm thời gian người dùng nhập."
- **Trạng thái:** owner đã chốt §5 (22/10, xem §6). P0 nằm trong Phần A của Đợt 3 ([spec](../superpowers/specs/2026-10-22-dot3-quy-trinh-hop-dong-design.md) §2.1, kèm tiêu chí nghiệm thu); P1 và P2 làm riêng theo mức ưu tiên.
- **Phạm vi:** các form của luồng job, đối chiếu code ngày 22/10: wizard đăng job (`ClientPostJobView.tsx`), ứng tuyển (`FreelancerApplyJobView.tsx`), mời (`InviteDialog.tsx`), đóng job (`ClientCloseJob.tsx`), trình soạn hợp đồng và thông tin pháp lý (`ContractDetail.tsx`), thẻ task (`CardDialog.tsx`), và các form mới của Đợt 3.

## 1. Nguyên tắc

1. **Chỉ điền sẵn từ dữ liệu người dùng (hoặc bên kia) đã nhập**: job, đề xuất, hợp đồng trước, lần lưu trước. Giá trị điền sẵn luôn hiện rõ và sửa được. Không đoán thông tin pháp lý.
2. **Không bao giờ tick sẵn ô đồng ý hay cam kết.** Đồng ý phải là một thao tác chủ động (Luật GDĐT, NĐ 13/2023).
3. **Chip cho giá trị hay dùng, luôn kèm "Khác / tự nhập".** Giá trị lưu xuống server **cùng kiểu như hiện nay** (chuỗi, số, ngày), nên phần lớn đề xuất không đổi API, không đổi luật validate và không đổi văn bản `contract-v1`.
4. **Dùng lại combobox có sẵn** (catalog kỹ năng và bàn giao của wizard, `MoneyInput`). Không thêm dependency.
5. **Mặc định an toàn hơn là mặc định nhanh hơn** ở chỗ có hệ quả pháp lý (quyền, NDA, mức phạt): điền sẵn được, nhưng người dùng phải nhìn thấy và có thể đổi.

## 2. Phát hiện cần sửa ngay (không phụ thuộc lựa chọn của owner)

| # | Chỗ | Vấn đề | Sửa |
|---|---|---|---|
| F1 | Wizard bước 5, `agreedTerms` | Ô cam kết **đã tick sẵn** (`useState(true)`) | Mặc định `false`; bấm Đăng khi chưa tick thì báo như hiện có, không gọi API |
| F2 | Wizard bước 5, `termsLabel` | Câu cam kết nhắc "Smart Escrow", trái ADR-011 (đã ghi ở HANDOVER, UAT 21/10) | Đổi câu, bỏ chữ escrow |

## 3. Đề xuất theo từng form

Ký hiệu cột **Cách:** **Có** = đã có trong code, giữ nguyên · **Điền sẵn** = giá trị mặc định từ dữ liệu sẵn có · **Chip** = các nút chọn nhanh + tự nhập · **Combo** = ô tìm-và-chọn · **Tự sinh** = web ghép từ các trường khác, sửa được.

### 3.1 Wizard đăng job (client)

| Trường | Bắt buộc | Hiện tại | Đề xuất | Cách | Đổi server |
|---|---|---|---|---|---|
| Tiêu đề | ✔ | Chữ tự do | Gợi ý 3–5 mẫu theo danh mục (vd. Thiết kế: "Thiết kế logo và bộ nhận diện cho …") khi ô còn trống | Chip | Không |
| Danh mục | ✔ | Thẻ chọn 6 danh mục | Đưa lên đầu bước 1; danh mục đã chọn **lọc sẵn** tab của catalog kỹ năng và bàn giao (hiện hai catalog có tab riêng, mặc định "Tất cả") | Có + lọc | Không |
| Hình thức hợp tác, cấp độ | ✔ | Mặc định `one_time`, `intermediate` | Giữ | Có | Không |
| Kỹ năng | ✔ | Combobox catalog + tự nhập | Thêm 5 chip "gợi ý theo danh mục" ngay dưới ô | Combo + Chip | Không |
| Mô tả | ✔ | Chữ tự do + "Tối ưu bằng AI (demo)" | Nút "Chèn khung" theo danh mục: *Bối cảnh / Phạm vi / Tiêu chí nghiệm thu / Không bao gồm* | Tự sinh | Không |
| Sản phẩm bàn giao | | Combobox catalog + tự nhập | Lọc theo danh mục (như kỹ năng) | Combo | Không |
| Đối tượng mục tiêu | | Chữ tự do | Chip: Doanh nghiệp B2B, Người dùng phổ thông, Sinh viên, SME, Người dùng Web3, Nội bộ công ty + tự nhập; lưu chuỗi nối bằng ", " (≤ giới hạn hiện có) | Chip | Không |
| Link Figma | | Có kiểm link | Giữ | Có | Không |
| Ngân sách | ✔ | AI điền sẵn theo danh mục, cấp độ, kỹ năng | Giữ | Có | Không |
| Thời gian hoàn thành | ✔ | Ô số | Chip 3 / 7 / 14 / 30 / 60 ngày; hạn chót vẫn tự tính (đã có) | Chip | Không |
| Tóm tắt công khai (job ẩn danh, NDA) | ✔ khi ẩn danh/NDA | Chữ tự do | Tự sinh từ danh mục, cấp độ, kỹ năng, thời gian, **không lấy mô tả** (để không lộ nội dung mật), sửa được | Tự sinh | Không |
| Mẫu NDA | ✔ khi NDA | Có mẫu mặc định | Giữ | Có | Không |
| Mức phạt NDA | | `MoneyInput` trống | Chip theo ngân sách tối đa: 50% / 100% / 200%, hoặc tự nhập (xem §5 Q4) | Chip | Không |
| Ô cam kết | ✔ | Tick sẵn | Xem F1, F2 | Sửa | Không |
| *(mới)* Đăng job tương tự | | Không có | Ở Quản lý job: "Đăng job tương tự" tạo nháp mới chép mọi trường **trừ** file đính kèm, NDA đã đăng và hạn chót (hạn tính lại từ thời gian) | Điền sẵn | Không (web gọi API tạo nháp có sẵn) |

### 3.2 Ứng tuyển (freelancer)

| Trường | Bắt buộc | Hiện tại | Đề xuất | Cách | Đổi server |
|---|---|---|---|---|---|
| Giá đề xuất (VND) | ✔ | Trống | Điền sẵn theo ngân sách của job (xem §5 Q3); chip "Mức thấp / Giữa / Cao" của khoảng ngân sách | Điền sẵn + Chip | Không |
| Số ngày | ✔ | Trống | Điền sẵn `duration_days` của job; chip −25% / bằng / +25% | Điền sẵn + Chip | Không |
| Lời nhắn | | Chữ tự do | Nút "Chèn khung": *Kinh nghiệm liên quan / Cách tôi sẽ làm / Câu hỏi cho bạn*; nút "Dùng lại lời nhắn lần trước" (chỉ lưu ở trình duyệt, `localStorage` có try/catch) | Tự sinh | Không |

### 3.3 Mời ứng tuyển, đóng job

| Form | Trường | Đề xuất | Đổi server |
|---|---|---|---|
| Mời | Lời nhắn | Điền sẵn một câu mời có tên job, sửa được | Không |
| Đóng job | Lý do | Đã là ô chọn, giữ | Không |

### 3.4 Trình soạn hợp đồng (client)

| Trường | Bắt buộc | Hiện tại | Đề xuất | Cách | Đổi server |
|---|---|---|---|---|---|
| Milestone | ✔ | Điền sẵn 1 milestone "Toàn bộ công việc" từ giá và số ngày của đề xuất | Thêm nút **"Chia nhanh"**: 1 / 2 (50–50) / 3 (30–40–30) milestone, tự chia số tiền (làm tròn nghìn, phần dư vào milestone cuối) và rải hạn đều theo số ngày đề xuất | Tự sinh | Không |
| Tiêu đề milestone | ✔ | Chữ tự do | Combo gợi ý từ **danh sách bàn giao của job** | Combo | Không |
| Ngày nghiệm thu | ✔ | Ô số, mặc định 5 | Chip 3 / 5 / 7 / 14 | Chip | Không |
| Số lần sửa | ✔ | Ô số, mặc định 2 | Nút chọn 0 / 1 / 2 / 3 | Chip | Không |
| Quyền | ✔ | Radio, mặc định chuyển nhượng | Giữ | Có | Không |
| Thời hạn license (tháng) | ✔ khi license | Ô số | Chip 12 / 24 / 36 / 60 | Chip | Không |
| Lãnh thổ | ✔ | Chữ, mặc định "Việt Nam" | Combo: Việt Nam / Đông Nam Á / Toàn cầu + tự nhập | Combo | Không |
| Lĩnh vực | | Trống | Điền sẵn danh mục job (spec Đợt 3 A3) | Điền sẵn | Có (A3, đã chốt) |
| Portfolio, số ngày | ✔ khi "sau một số ngày" | Select + ô số | Chip số ngày 30 / 60 / 90 / 180 | Chip | Không |
| Tên pháp lý, địa chỉ | ✔ | Trống ở mỗi hợp đồng mới | Điền sẵn từ hồ sơ pháp lý của user-service (owner chọn Q2 (b), [backlog riêng](2026-10-22-ho-so-phap-ly.md)) | Điền sẵn | Có (user-service) |

### 3.5 Thông tin pháp lý và thành phần có sẵn (freelancer)

| Trường | Đề xuất | Cách | Đổi server |
|---|---|---|---|
| Tên pháp lý, địa chỉ | Như 3.4 | Điền sẵn | Có (user-service) |
| Thành phần có sẵn: tên | Combo gợi ý: Google Fonts, bộ icon, thư viện mã nguồn mở, ảnh stock | Combo | Không |
| Thành phần có sẵn: giấy phép/chủ sở hữu | Chip: MIT, Apache-2.0, CC BY 4.0, SIL OFL, Đã mua bản quyền + tự nhập | Chip | Không |
| *(mới)* Chép thành phần từ hợp đồng trước | Nút "Dùng danh sách lần trước" | Điền sẵn | Có (cùng hồ sơ pháp lý, P1) |

### 3.6 Từ chối, huỷ hợp đồng; thẻ task

| Form | Trường | Đề xuất | Đổi server |
|---|---|---|---|
| Từ chối / huỷ hợp đồng | Lý do (chữ tự do, bắt buộc) | Chip câu mẫu (vd. "Điều khoản quyền chưa phù hợp", "Hạn quá gấp") điền vào ô, sửa được | Không |
| Thẻ task | Hạn | Khi chọn milestone cho thẻ thì điền sẵn hạn của milestone đó | Không |
| Thẻ task | *(mới)* Tạo nhanh | Ở bảng trống: "Tạo thẻ từ milestone" (mỗi milestone một thẻ, gắn sẵn milestone và hạn) | Không (gọi route tạo thẻ có sẵn) |

### 3.7 Form mới của Đợt 3: làm theo cách này ngay từ đầu

| Form | Đề xuất |
|---|---|
| Chấm dứt hợp đồng (B3–B4) | Ô chọn lý do theo vai; chọn lý do thì điền một câu mẫu vào ô giải thích (bắt buộc), sửa được. Ở cấp 3, chọn sẵn `late` (đã chốt C4) |
| Kế hoạch bắt đầu (C1) | Chip Hôm nay / Ngày mai / Thứ Hai tới, mặc định **ngày mai**; ghi chú tuỳ chọn |
| Cập nhật tiến độ (C2) | Chip trạng thái nhanh: "Đúng tiến độ", "Chậm 1–2 ngày", "Cần client phản hồi", "Đã xong phần …"; chip điền câu vào ghi chú (bắt buộc), sửa được. "Hạn mới dự kiến" chỉ hiện khi chọn "Chậm" |
| Change Request (D2) | Chọn milestone từ ô chọn; **điền sẵn giá trị hiện hành** (số tiền, hạn, số lần sửa), người dùng chỉ sửa phần đổi; web hiện chênh lệch tiền/ngày tự tính. Chip số ngày phát sinh +1 / +3 / +7 |
| Ký phụ lục (D5) | Như ký hợp đồng: thông tin pháp lý lấy từ hợp đồng, không nhập lại |

## 4. Ưu tiên đề xuất

| Mức | Nội dung | Lý do |
|---|---|---|
| P0 | F1, F2; ứng tuyển điền sẵn giá và số ngày; chip của trình soạn hợp đồng (3.4, trừ thông tin pháp lý); form Đợt 3 theo 3.7 | Rẻ, chỉ web, chạm form dùng nhiều nhất |
| P1 | Thông tin pháp lý điền sẵn (Q2); "Chia nhanh" milestone; tiêu đề milestone từ bàn giao; chip đối tượng và thời gian; danh mục lọc catalog; tóm tắt công khai tự sinh; thẻ task từ milestone | Cần một route mới (Q2) hoặc thêm logic web vừa phải |
| P2 | Đăng job tương tự; mẫu tiêu đề; khung mô tả và lời nhắn; chip giấy phép; chip mức phạt NDA (Q4) | Giá trị thấp hơn hoặc cần owner quyết thêm |

## 5. Cần owner chọn

- **Q1:** gộp vào Đợt 3 ở đâu: mở rộng Phần A, hay thành phần riêng?
- **Q2:** lấy thông tin pháp lý điền sẵn từ đâu?
  - (a) Bản lưu gần nhất ở hợp đồng khác, qua route mới của job-service `GET /me/party-defaults`. Chỉ đọc dòng của chính tài khoản, không gọi service khác.
  - (b) Hồ sơ pháp lý riêng ở user-service, người dùng nhập một lần trong Hồ sơ. Việc lớn hơn, chạm Module 01.
- **Q3:** giá điền sẵn khi ứng tuyển: giữa khoảng ngân sách, mức tối thiểu, hay để trống và chỉ có chip?
- **Q4:** chip mức phạt NDA theo % ngân sách: có làm không? Đây là gợi ý có hệ quả pháp lý; mẫu NDA chưa qua luật sư.

## 6. Owner chốt (22/10/2026)

| # | Quyết định |
|---|---|
| Q1 | P0 gộp vào **Phần A** của Đợt 3. P0 = F1 (ô cam kết chưa tick), F2 (câu cam kết theo ADR-011), điền sẵn giá và số ngày ở trang ứng tuyển, chip của trình soạn hợp đồng (3.4, trừ thông tin pháp lý), form mới của Đợt 3 theo 3.7. Form 3.7 giao cùng Phần B, C, D vì cần API của các phần đó. P1 và P2 **không** gộp vào P0. Chỉ sửa web với các mục đã xác định là web-only; không mở rộng API khi không cần. |
| Q2 | Phương án **(b)**: hồ sơ pháp lý riêng trong user-service, lập kế hoạch riêng ([backlog](2026-10-22-ho-so-phap-ly.md)), **không chặn P0**. Người dùng chủ động lưu và cập nhật; hồ sơ **không** tự sửa hợp đồng đã ký. |
| Q3 | Giá = trung điểm khoảng ngân sách hợp lệ; chỉ một mức thì dùng mức đó; không có ngân sách hợp lệ thì để trống. Freelancer luôn sửa được. Chip −25% / Bằng / +25% chỉ là gợi ý, không đổi luật kiểm tra của server. |
| Q4 | Chip mức phạt NDA theo % ngân sách: **chưa làm**, hoãn tới khi mẫu NDA được rà soát pháp lý. |

**Diễn giải khi ghi spec:** chip −25% / Bằng / +25% áp cho cả giá (so với giá điền sẵn) và số ngày (so với `duration_days`). Chip "Mức thấp / Giữa / Cao" của 3.2 bỏ, thay bằng chip này.
