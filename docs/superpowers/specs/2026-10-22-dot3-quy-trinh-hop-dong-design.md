# Đợt 3: sửa nhỏ, chấm dứt hợp đồng, nhắc tiến độ, Change Request (yêu cầu đã chốt)

- **Ngày:** 22/10/2026.
- **Trạng thái:** yêu cầu đã chốt với owner (5 lượt hỏi, 22/10). **Phần A đã làm** theo [plan phần A](../plans/2026-10-22-dot3-phan-a-sua-nho-toi-uu-form.md) (22/10), owner đã kiểm. **Phần B đã làm** theo [plan phần B](../plans/2026-10-22-dot3-phan-b-cham-dut-mo-lai.md) và [ADR-019](../../decisions/019-contract-termination-reopen.md) (22/10; owner giữ G1–G8, G2 "chỉ tóm tắt"), owner duyệt 22/10. **Phần C đã làm** theo [plan phần C](../plans/2026-10-22-dot3-phan-c-tien-do-nhac-han.md) và [ADR-020](../../decisions/020-start-plan-progress-reminders.md) (ADR riêng thay vì ADR-019; `schema_version` giữ 1, xem ADR-020 Q9), owner duyệt 22/10. Phần D chưa có plan.
- **Nguồn yêu cầu:** [backlog 22/10](../../backlog/2026-10-22-job-workflow-requests-dot3.md) (5 mục). File này **thay** phần "Đề xuất" và "Hỏi owner" của backlog ở những chỗ ghi khác.
- **Nhánh:** `feature/contracts-dot2` (đã có Đợt 2 phần A + B).
- **Ràng buộc vẫn giữ:** hợp đồng không có tiền (ADR-017 D1, NĐ 52/2024); thông báo chỉ trong ứng dụng (chuông + WebSocket, ADR-015), chưa có email; mọi thay đổi trạng thái đi qua transaction + outbox (HANDOVER job-service nguyên tắc 29–30); routing key `job.*` mới phải có binding ở notification-service và được triển khai trước job-service.

## 0. Chia phần (owner chốt: 4 phần nối tiếp)

| Phần | Nội dung | Mục backlog | Cần ADR |
|---|---|---|---|
| A | Sửa nhỏ: hiện "Bàn giao" và "Đối tượng"; dấu `*`; "Lĩnh vực" điền sẵn; chặn ký khi thông tin pháp lý chưa lưu. P0 tối ưu form (§2.1): ô cam kết chưa tick, câu cam kết theo ADR-011, điền sẵn giá và số ngày khi ứng tuyển, chip hợp đồng | 1, 2, 3 + [tối ưu form](../../backlog/2026-10-22-toi-uu-form.md) P0 | Không |
| B | Chấm dứt hợp đồng đã ký, mở lại job, mời người thay thế, nháp thay thế chép từ hợp đồng cũ | 4 | ADR-019 (sửa ADR-017 D2) |
| C | Xác nhận kế hoạch bắt đầu, cập nhật tiến độ, bộ nhắc hạn theo cấp | 5A | ADR-019 |
| D | Change Request → phụ lục hợp đồng ký riêng | 5B | ADR-019 |

Mỗi phần có plan, checkpoint và UAT riêng. Owner duyệt phần trước rồi mới làm phần sau (như Đợt 2).

## 1. Đối chiếu code (đã kiểm 22/10)

- Bước 2 của wizard ("Yêu cầu chi tiết & Bàn giao", `ClientPostJobView.tsx`) có 5 trường: `description`, `deliverables`, `target_audience`, `figma_url`, file đính kèm. `FreelancerApplyJobView.tsx` đã hiện mô tả, Figma và file; **chỉ thiếu `deliverables` và `target_audience`**. `summaryView` (`usecase/access.go`) đã xoá cả hai trường khi người đọc chưa ký NDA.
- `ContractUsecase.Cancel`: freelancer chỉ huỷ được hợp đồng `signed` (trước khi ký thì họ "từ chối"); client huỷ được `draft·sent·signed`. Có hiệu lực ngay, lý do là chữ tự do (`checkReason`).
- `ContractUsecase.Sign`: job sang `closed`/`hired`. Đề xuất của ứng viên khác **vẫn `submitted`**, họ chỉ nhận `job.closed`. Không có thao tác mở lại job.
- Lời mời (`InvitationUsecase`) và nộp đề xuất đều đòi job `open`.
- `readAccess`: sau khi job mở lại, freelancer cũ đã ký NDA hiện hành sẽ lại đọc được đầy đủ job NDA (`HasCurrentNDAAcceptance`).
- Milestone **không có trạng thái xong** (nghiệm thu nằm ngoài phạm vi, D19). Bảng task có thẻ gắn milestone tuỳ chọn và `SummarizeBoard` tính % hoàn thành.
- dispute-service chỉ có dispute cho đơn mua Asset (`OrderID`, `AssetID`), **không có** dispute cho hợp đồng job.
- Vòng nền có sẵn: `ChainUsecase.Run` được gọi định kỳ từ `main.go`.

## 2. Phần A: sửa nhỏ

| # | Yêu cầu | Owner chốt |
|---|---|---|
| A1 | **(Đã làm 22/10.)** Hiện **"Sản phẩm bàn giao"** (danh sách `deliverables`) và **"Đối tượng người dùng mục tiêu"** (`target_audience`) ngay dưới mô tả ở **trang ứng tuyển** và ở **màn chi tiết hợp đồng** (để freelancer đã ký xem lại phạm vi). Chỉ hiện khi được đọc đầy đủ; job NDA chưa ký vẫn ẩn. Trường rỗng thì không hiện khối đó. | Ứng tuyển + màn Hợp đồng |
| A2 | **(Đã làm 22/10.)** `Field` (`ContractDetail.tsx`) có prop `required`: hiện `*`, `aria-required`, kèm chú thích "* bắt buộc" một lần ở đầu mỗi form. Bật đúng theo luật của server (`validateContract`/`validateParty`, D5 Đợt 2): quyền, lãnh thổ, thời hạn license (khi chọn license), số ngày portfolio (khi chọn "sau một số ngày"), mỗi milestone (tiêu đề, số tiền, hạn, ngày nghiệm thu, số lần sửa), tên pháp lý, địa chỉ. "Lĩnh vực" **không** bắt buộc. | Như đề xuất |
| A3 | **(Đã làm 22/10.)** "Lĩnh vực" **điền sẵn, vẫn sửa được**: `ContractUsecase.Create` điền `field` bằng nhãn tiếng Việt của danh mục job (`design` → "Thiết kế", `programming` → "Lập trình", …, cùng bảng với `CATEGORY` ở `apps/web/lib/jobs.ts`). Chỉ đổi giá trị mặc định, vẫn `contract-v1` (golden hash không đổi). Hợp đồng đã tạo trước đó giữ nguyên. | Điền sẵn, sửa được |
| A4 | **(Đã làm 22/10.)** Nút **Ký bị tắt** khi (a) thông tin pháp lý **đã lưu** của mình thiếu tên hoặc địa chỉ, hoặc (b) form thông tin pháp lý đang có thay đổi chưa lưu. Ngay trên nút hiện dòng "Lưu thông tin pháp lý trước khi ký." Áp dụng cho **cả client lẫn freelancer**. Trạng thái "đã lưu và đủ / đang sửa dở" đưa lên `Loaded` rồi truyền xuống `Actions`. Server giữ nguyên (đã có 400 `PARTY_INFO_REQUIRED`). | Tắt nút + báo, cả 2 bên |

Test: Vitest cho A1 (job mở / job NDA chưa ký / trường rỗng), A2 (có `*` và `aria-required` đúng ô, kể cả ô có điều kiện), A4 (sửa không lưu → nút tắt + câu báo; lưu xong → bật; thiếu địa chỉ đã lưu → tắt). Go: test `Create` điền `field` theo danh mục.

### 2.1 P0 tối ưu form (owner chốt 22/10, từ [đề xuất tối ưu form](../../backlog/2026-10-22-toi-uu-form.md))

Phần A còn gồm các mục P0 dưới đây. **Chỉ sửa web**: giữ nguyên kiểu dữ liệu gửi server, luật kiểm tra, API và văn bản `contract-v1`. **Không có migration.** P1 và P2 của đề xuất **không** nằm trong Phần A (§2.2).

Đã kiểm backend trước khi chốt "chỉ web" (22/10):
- Giá đề xuất 100.000–2.000.000.000 VND, số ngày 1–365 (`checkTerms`). Trùng khoảng của ngân sách và thời gian job (`validate.go`), nên giá trị điền sẵn từ job luôn hợp lệ.
- Ngân sách `fixed` khi đăng thì `budget_min_vnd = budget_max_vnd`. Nháp có thể để 0, nhưng freelancer chỉ thấy job đã đăng.
- Luật hợp đồng (D5): nghiệm thu 3–14 ngày, sửa 0–3 lần, license 1–120 tháng, portfolio 1–365 ngày, lãnh thổ ≤ 100 ký tự. Mọi chip dưới đây nằm trong các khoảng này.

| # | Yêu cầu | Tiêu chí nghiệm thu |
|---|---|---|
| A5 | **(Đã sửa 22/10.)** **Ô cam kết khi đăng job mặc định chưa tick** (`agreedTerms = false`). Nút Đăng giữ hành vi hiện có: chưa tick thì báo "Vui lòng xác nhận điều khoản trước khi đăng job." và không gọi API. Không áp dụng cho "Lưu thay đổi" của job đã đăng (`handleSaveEdit`). | Mở bước 5 thì ô chưa tick. Bấm Đăng khi chưa tick → có thông báo, `publish` không được gọi. Tick rồi bấm → `publish` được gọi. Khôi phục bản nháp cục bộ cũng không tick sẵn. |
| A6 | **(Đã sửa 22/10.)** **Câu cam kết theo ADR-011**, không nhắc escrow, ký quỹ hay thanh toán: "Tôi cam kết thông tin job là chính xác và không vi phạm pháp luật hay quyền của bên thứ ba." (EN: "I confirm the job details are accurate and do not infringe the law or anyone else's rights."). | Bước 5 không còn chữ "Escrow" trong câu cam kết (test). Các chỗ khác của wizard còn nhắc escrow nằm ngoài A6 (§2.3). |
| A7 | **(Đã làm 22/10.)** **Trang ứng tuyển điền sẵn giá và số ngày:**<ul><li>**Giá** = trung điểm `floor((min + max) / 2)` khi cả hai mức hợp lệ (mỗi mức 100.000–2.000.000.000, min ≤ max). Chỉ một mức hợp lệ thì dùng mức đó; `fixed` thì là mức cố định. Không có mức hợp lệ thì để trống.</li><li>**Số ngày** = `duration_days` của job khi nằm trong 1–365, không thì để trống.</li><li>Chip **−25% / Bằng / +25%** cho cả giá (so với giá điền sẵn) và số ngày (so với `duration_days`). Kết quả làm tròn tới đồng / ngày gần nhất và kẹp trong khoảng của server (100.000–2.000.000.000; 1–365). Chip không có khi giá trị gốc trống.</li><li>Chỉ điền **một lần** khi dữ liệu job đã có. Không ghi đè số freelancer đã sửa, kể cả khi chi tiết job tải xong sau (job NDA vừa ký).</li><li>Freelancer luôn sửa được. Gửi đi vẫn là `price_vnd`, `days` như hiện nay, server kiểm như cũ.</li></ul> | Vitest: khoảng 2.000.000–3.000.001 → 2.500.000; chỉ max → max; `fixed` → mức đó; ngân sách 0 hoặc ngoài khoảng → trống; `duration_days` 14 → 14; chip −25% trên 2.500.000 → 1.875.000; giá trị kẹp ở biên; đã sửa tay rồi dữ liệu job tải lại thì không bị ghi đè; payload `submit` không đổi kiểu. |
| A8 | **(Đã làm 22/10.)** **Chip của trình soạn hợp đồng** (chỉ phần client soạn điều khoản; không gồm thông tin pháp lý, "Chia nhanh" hay gợi ý tiêu đề milestone, các mục đó thuộc P1):<ul><li>Ngày nghiệm thu: 3 / 5 / 7 / 14</li><li>Số lần sửa: 0 / 1 / 2 / 3</li><li>Thời hạn license: 12 / 24 / 36 / 60 tháng (chỉ khi chọn license)</li><li>Số ngày portfolio: 30 / 60 / 90 / 180 (chỉ khi "sau một số ngày")</li><li>Lãnh thổ: Việt Nam / Đông Nam Á / Toàn cầu</li></ul>Ô nhập cũ vẫn còn để tự nhập; bấm chip chỉ đặt giá trị vào ô. Chip đang trùng giá trị hiện tại thì hiện là đang chọn (`aria-pressed`). Chip là `button type="button"`, dùng được bằng bàn phím. | Vitest: bấm chip → ô đổi giá trị và `PUT /contracts/:id` gửi đúng số/chuỗi như khi gõ tay; chip license và portfolio chỉ hiện khi đúng lựa chọn; `aria-pressed` đúng; golden hash `contract-v1` không đổi (test Go có sẵn vẫn xanh vì không đụng server). |
| A9 | **Form mới của Đợt 3 làm theo [đề xuất §3.7](../../backlog/2026-10-22-toi-uu-form.md) ngay từ đầu.** Đây là P0 nhưng **giao cùng phần có API**: hộp thoại chấm dứt ở Phần B, kế hoạch bắt đầu và cập nhật tiến độ ở Phần C, Change Request ở Phần D. Tiêu chí nằm ở B12, C7, D9. | Xem B12, C7, D9 |

### 2.2 Không thuộc Phần A

- **P1** (đợt sau, plan riêng): điền sẵn thông tin pháp lý (chờ hồ sơ pháp lý ở user-service, [backlog riêng](../../backlog/2026-10-22-ho-so-phap-ly.md), không chặn P0); "Chia nhanh" milestone; gợi ý tiêu đề milestone từ bàn giao; chip đối tượng và thời gian ở wizard; danh mục lọc catalog; tóm tắt công khai tự sinh; tạo thẻ từ milestone; chip lý do từ chối/huỷ hợp đồng; lời mời điền sẵn.
- **P2:** đăng job tương tự; mẫu tiêu đề; khung mô tả và lời nhắn; chip giấy phép thành phần có sẵn.
- **Hoãn:** chip mức phạt NDA theo % ngân sách, chờ mẫu NDA qua rà soát pháp lý.

### 2.3 Ghi nhận khi kiểm A6, chưa xử lý

Wizard còn nhiều chữ hứa escrow, trái ADR-011: mô tả bước 3 ("Smart Contract Escrow bảo chứng an toàn 100%"), thẻ "Bảo chứng Escrow thông minh", "Tóm tắt Ký quỹ (Escrow)", huy hiệu "Escrow Protected", "Tích hợp Smart Escrow bảo chứng 100%". Ngoài wizard cũng còn: onboarding, header, dashboard, landing. Những chỗ này nằm ngoài A6 vì owner chỉ chốt câu cam kết; cần owner quyết có quét toàn bộ trong một việc riêng hay không.

## 3. Phần B: chấm dứt hợp đồng và tiếp tục job

**Đã làm 22/10** theo [plan phần B](../plans/2026-10-22-dot3-phan-b-cham-dut-mo-lai.md) (bảng Q1–Q17 chốt chi tiết từng mục dưới đây) và [ADR-019](../../decisions/019-contract-termination-reopen.md). Khác spec một chỗ: freelancer cũ nộp lại đề xuất nhận 409 `TERMINATED_ON_JOB` (mã riêng, thay cho `INVALID_STATE`) để web nói rõ lý do.

| # | Quyết định | Owner chốt |
|---|---|---|
| B1 | **Tách hai khái niệm.** Huỷ trước khi ký (`draft·sent → cancelled`, của client) giữ như cũ. Hợp đồng `signed` thì chỉ còn **chấm dứt**: trạng thái mới `terminated`. `POST /contracts/:id/cancel` trên hợp đồng `signed` trả 409 `INVALID_STATE` và web dùng route chấm dứt. | Ruling |
| B2 | **Có hiệu lực ngay khi gửi**, bên kia được báo. Không cần bên kia đồng ý, không có ngày ngừng làm dự kiến. Bảng task chuyển sang chỉ đọc (như hợp đồng `cancelled`, ADR-018 B10). | Ngay khi gửi, chỉ báo |
| B3 | **Bên nào cũng chấm dứt được**, cùng một luồng: `POST /contracts/:id/terminate {reason_code, explanation}`. Giải thích bắt buộc, 1–500 ký tự, cùng luật ký tự như các chuỗi khác của hợp đồng. | Có, cùng luồng |
| B4 | **Lý do** (`reason_code`):<ul><li>Cả hai bên: `personal` (lý do cá nhân / quá tải), `out_of_scope` (yêu cầu ngoài phạm vi), `unreachable` (không liên lạc được bên kia), `other` (khác).</li><li>Chỉ client: `late` (freelancer không bắt đầu hoặc trễ hạn), `quality` (chất lượng không đạt tiêu chí).</li></ul>Mã sai vai → 400. | Owner chọn 4 nhóm + "Khác" |
| B5 | **Giải trình:** bên bị chấm dứt có một ô giải trình (1–500 ký tự, gửi một lần), được ghi lại chỉ-ghi-thêm và vào hash chain, rồi báo bên kia. Chưa nối dispute-service (cấp 4 ở §4 hoãn). | Hoãn tranh chấp, chỉ ghi giải trình |
| B6 | **Trong một transaction khi chấm dứt** (khoá job → hợp đồng → bảng, như hiện nay): hợp đồng `terminated` + `contract_status_log` (lý do, giải thích, người chấm dứt); **đề xuất của freelancer đó chuyển `withdrawn`**; phát `job.contract_terminated` cho bên kia. Job vẫn `closed`/`hired`, **không** tự mở lại (backlog 4.5). Gửi lại khi đã `terminated` thì trả 200 với trạng thái hiện tại, không thêm dòng log hay sự kiện. | Ruling theo backlog |
| B7 | **Freelancer đã chấm dứt hoặc bị chấm dứt không quay lại job đó:** không nộp đề xuất và không nhận lời mời của job đó nữa (409 `INVALID_STATE`, dựa vào việc có hợp đồng `terminated` của `(job, freelancer)`, không cần bảng mới). Họ vẫn đọc được hợp đồng cũ và bảng cũ (chỉ đọc). | Không: đề xuất tự rút, không nộp lại |
| B8 | **Mở lại job:** `POST /jobs/:id/reopen`, chỉ chủ job. Chỉ được khi job `closed` với `close_reason = hired`, hợp đồng gần nhất là `terminated` và không có hợp đồng sống. Nếu không thì 409 `INVALID_STATE`. Job sang `open`, xoá `close_reason`/`closed_at`, giữ nguyên mô tả, ngân sách, kỹ năng, NDA. Ghi lại thời điểm mở lại (xem §7 G3). Gọi lại khi đã `open` thì trả 200, không có sự kiện. | Ruling |
| B9 | **Báo ứng viên cũ khi mở lại:** mọi ứng viên còn đề xuất `submitted` (trừ người đã chấm dứt, vì đề xuất đã `withdrawn`) nhận `job.reopened`. Đề xuất của họ vẫn còn trong danh sách ứng viên của client. | Giữ đề xuất, báo tất cả |
| B10 | **Mời người thay thế** dùng chung thao tác mở lại: job mở lại bình thường (hiện lại trên bảng job), rồi web dẫn sang màn gợi ý AI Matching / mời có sẵn của Đợt 1. Không có chế độ "chỉ mời". | Mở lại bình thường + màn mời |
| B11 | **Nháp thay thế:** khi client tạo hợp đồng mới cho job đã có hợp đồng `terminated`, web cho chọn "Chép từ hợp đồng trước": điều khoản (quyền, lãnh thổ, lĩnh vực, portfolio) và các milestone được **client tick chọn**. Mỗi milestone hiện kèm % tiến độ từ bảng cũ (`SummarizeBoard` theo milestone); mặc định tick những milestone chưa đạt 100% hoặc chưa có thẻ. Hạn đã qua thì client phải sửa mới gửi được (luật D5 Đợt 2 giữ nguyên). Hợp đồng mới có id, lịch sử, chữ ký và **bảng task mới trống**; không chép thẻ của người cũ. | Chép điều khoản + milestone, client tick chọn |
| B12 | **Web:** trên hợp đồng `signed`, nút "Chấm dứt hợp đồng" mở hộp thoại (chọn lý do + giải thích + câu cảnh báo "có hiệu lực ngay, bảng task sẽ khoá"). Hợp đồng `terminated` hiện lý do, người chấm dứt, ô giải trình (cho bên bị chấm dứt) và, với client, hai nút **"Mở lại job để tìm người mới"** và **"Mời người thay thế"**. Chuông: các loại thông báo mới (§6).<br>**Tối ưu form (A9, P0):** ô chọn lý do chỉ hiện các mã của vai mình (B4). Chọn lý do thì điền một câu mẫu vào ô giải thích **chỉ khi ô còn trống**, không ghi đè chữ đã gõ. Ở cấp 3 (C4), client mở hộp thoại thì `late` được chọn sẵn. **Tiêu chí:** Vitest kiểm danh sách lý do theo vai, câu mẫu không ghi đè, `late` chọn sẵn ở cấp 3, payload chỉ có `reason_code` + `explanation`. | Ruling |

Ngoài phạm vi phần B (ghi vào "Việc còn mở"): job tiếp nối (phương án C của backlog), huỷ hẳn dự án như một hướng riêng (client chỉ cần không mở lại), nối dispute-service, tiền và escrow.

## 4. Phần C: kế hoạch bắt đầu, tiến độ, nhắc hạn theo cấp

| # | Quyết định | Owner chốt |
|---|---|---|
| C1 | **Freelancer xác nhận kế hoạch bắt đầu sau khi ký:** `POST /contracts/:id/start-plan {start_date, note?}`. Ngày từ hôm nay (giờ VN) tới hạn milestone đầu tiên. Không đổi văn bản hợp đồng, vẫn `contract-v1`. Sửa lại được: mỗi lần sửa thêm một dòng mới (chỉ ghi thêm), báo client. | Freelancer xác nhận |
| C2 | **Cập nhật tiến độ:** `POST /contracts/:id/progress {note, expected_date?}` (ghi chú 1–500 ký tự; hạn mới dự kiến là tuỳ chọn, chỉ để thông tin, không đổi hạn milestone trong hợp đồng). Chỉ ghi thêm, báo client. | Nút cập nhật + hoạt động bảng |
| C3 | **"Có phản hồi"** để dừng leo cấp = một trong: xác nhận/sửa kế hoạch bắt đầu, cập nhật tiến độ, hoặc thao tác tiến độ trên bảng (`card_created`, `card_moved`, `card_done`, `checklist_checked`, đúng bốn action của dòng thời gian, nguyên tắc 46) sau thời điểm nhắc. **Không** dùng đăng nhập hay thời gian không thao tác. | Như trên |
| C4 | **Vòng nền** trong job-service (mặc định mỗi 15 phút, cấu hình env, chạy như `ChainUsecase.Run`, an toàn khi nhiều pod chạy cùng lúc) quét hợp đồng `signed` và áp các mốc:<ul><li>Ký xong 24h chưa xác nhận kế hoạch → **cấp 1**: nhắc freelancer.</li><li>Tới ngày bắt đầu đã xác nhận mà chưa có phản hồi (C3) → **cấp 1**: nhắc freelancer.</li><li>Quá ngày bắt đầu 24h vẫn chưa phản hồi → **cấp 2**: đánh dấu quá hạn, báo cả hai bên, freelancer có **48h** để phản hồi.</li><li>Hết 48h đó → **cấp 3**: báo cả hai bên; ở màn hợp đồng của client, nút "Chấm dứt & tìm người khác" được đưa lên đầu, điền sẵn lý do `late`; freelancer được báo và có ô giải trình (B5).</li><li>Trước hạn milestone 24h → nhắc freelancer cập nhật tiến độ.</li><li>Milestone quá hạn (hạn trước hôm nay giờ VN) → cảnh báo hai bên, freelancer được mời ghi lý do (một lần cập nhật tiến độ).</li></ul>Mọi số giờ (24h, 24h, 48h, 24h) là mặc định cố định cho mọi hợp đồng, đọc từ env của job-service. | Mặc định cố định + env; 48h |
| C5 | **Không nhắc trùng:** mỗi lần nhắc là một dòng chỉ-ghi-thêm (`contract_id`, loại mốc, milestone nếu có, thời điểm), có unique key theo `(contract, loại, milestone, mốc)` nên vòng chạy lại hay nhiều pod không gửi hai lần. Dòng nhắc là bằng chứng và vào hash chain. Phản hồi (C3) làm cấp hiện tại về 0; lần trễ sau bắt đầu lại từ cấp 1. | Ruling |
| C6 | **Cấp 4 (tranh chấp) hoãn:** không tự kết luận ai có lỗi. Chỉ hiện câu "Nếu hai bên bất đồng, hãy ghi giải trình; chức năng tranh chấp cho hợp đồng job sẽ có sau." | Hoãn |
| C7 | **Web:** khung "Tiến độ" ở màn hợp đồng: kế hoạch bắt đầu, các lần cập nhật, cấp nhắc hiện tại (huy hiệu "Quá hạn" ở cấp 2–3, cả trong danh sách "Đang làm"). Freelancer có nút "Xác nhận kế hoạch bắt đầu" và "Cập nhật tiến độ".<br>**Tối ưu form (A9, P0):**<ul><li>Kế hoạch bắt đầu: chip Hôm nay / Ngày mai / Thứ Hai tới (giờ VN), mặc định **ngày mai**. Chip nào ra ngày ngoài khoảng của C1 thì bị tắt.</li><li>Cập nhật tiến độ: chip "Đúng tiến độ", "Chậm 1–2 ngày", "Cần client phản hồi". Chip chèn câu vào ghi chú (bắt buộc) khi ô trống, sửa được. Ô "Hạn mới dự kiến" chỉ hiện khi chọn "Chậm 1–2 ngày" và được điền sẵn hôm nay + 2.</li></ul>**Tiêu chí:** Vitest kiểm ngày mặc định, chip tắt khi ra ngoài khoảng, chèn câu không ghi đè, ô hạn mới ẩn hay hiện đúng, payload đúng kiểu C1/C2. | Ruling |

## 5. Phần D: Change Request và phụ lục

| # | Quyết định | Owner chốt |
|---|---|---|
| D1 | **Cả hai bên mở được CR** trên hợp đồng `signed`. Client mở khi đổi yêu cầu (freelancer báo giá và số ngày, rồi client duyệt). Freelancer mở khi phát hiện việc phát sinh (client duyệt). Người duyệt luôn là bên kia. | Cả hai bên |
| D2 | **Nội dung CR:** mô tả, lý do, thay đổi milestone (thêm milestone mới; đổi số tiền, hạn hoặc số lần sửa của milestone có sẵn), chi phí phát sinh (VND, có thể 0) và ảnh hưởng tới hạn (số ngày). Luật trường như D5 Đợt 2 (1–5 milestone sau khi áp, số tiền 100.000–2.000.000.000, hạn không giảm dần…). | Backlog 5B |
| D3 | **Trạng thái:** `draft → pending → approved → implemented`, `pending → rejected`, `draft·pending → withdrawn` (người mở rút). Client mở CR thì ở `draft` cho tới khi freelancer điền báo giá rồi gửi `pending`; freelancer mở thì gửi thẳng `pending`. **Đang chờ thì không đổi gì** trên hợp đồng hay bảng. | Backlog 5B |
| D4 | **Tối đa 2 CR đang mở** mỗi hợp đồng: mỗi bên tối đa 1 CR ở `draft·pending·approved` (chưa `implemented`). Vượt thì 409 `CHANGE_REQUEST_LIMIT`. Màn hợp đồng hiện bộ đếm: số CR mỗi bên đã mở, tổng tiền và tổng ngày phát sinh đã duyệt. **Không** có nút báo cáo lạm dụng ở Đợt 3. | Tối đa 2, báo cáo hoãn |
| D5 | **CR duyệt → phụ lục ký riêng.** Mỗi CR `approved` sinh một **phụ lục** từ mẫu mới `amendment-v1` (đóng băng, golden hash như `contract-v1`): mã hợp đồng, số phụ lục, version và hash hợp đồng gốc, các thay đổi milestone, lý do, câu "Bản demo: Prova chưa thu, giữ hay chi tiền…". Hai bên ký phụ lục theo `(amendment_id, hash)` giống `Sign`; đủ hai chữ ký thì CR `implemented` và có hiệu lực. **Hợp đồng gốc giữ nguyên `signed`, version và hash** (không đụng nguyên tắc 37). Milestone hiệu lực = milestone gốc + các phụ lục đã ký theo thứ tự. | Phụ lục riêng, ký riêng |
| D6 | **Milestone hiệu lực** được dùng ở mọi chỗ cần hạn hay số tiền: màn hợp đồng, bộ nhắc hạn (phần C), chọn milestone cho thẻ trên bảng, chép sang nháp thay thế (B11). Bảng phụ lục, chữ ký phụ lục và log trạng thái CR đều chỉ-ghi-thêm và vào hash chain (subject `contract`). | Ruling |
| D7 | **Hợp đồng bị chấm dứt** khi còn CR mở thì mọi CR `draft·pending·approved` chuyển `withdrawn` trong cùng transaction. | Ruling |
| D8 | **Câu chữ ở web** (hướng dẫn, không phải luật của server): "Sửa trong phạm vi và trong số lần sửa đã thoả thuận thì không tính thêm. Sửa lỗi do làm sai tiêu chí nghiệm thu không phải Change Request." | Backlog 5B |
| D9 | **Tối ưu form (A9, P0):**<ul><li>Chọn milestone trong ô chọn (milestone hiệu lực, D6) thì điền sẵn số tiền, hạn và số lần sửa hiện hành; người dùng chỉ sửa phần đổi.</li><li>Web tự tính và hiện chênh lệch tiền và ngày so với bản hiện hành.</li><li>Chip số ngày phát sinh +1 / +3 / +7.</li><li>Ký phụ lục không bắt nhập lại thông tin pháp lý.</li></ul>**Tiêu chí:** Vitest kiểm giá trị điền sẵn đúng milestone hiệu lực, chênh lệch hiện đúng, payload chỉ chứa trường thay đổi theo D2. | Owner (P0) |

"Thêm tiền" chỉ là điều khoản trong văn bản. Prova không thu hay chi gì (ADR-017 D1); nối với thanh toán thật cần ADR mới.

## 6. Sự kiện mới (thêm binding ở notification-service trước)

Payload theo `contractEvent` (id, tiêu đề job, version, người nhận); không lý do, giải thích, số tiền hay nội dung CR (nguyên tắc 32, 42).

| Routing key | Người nhận | Phần |
|---|---|---|
| `job.contract_terminated` | bên kia | B |
| `job.contract_termination_response` | bên đã chấm dứt (khi có giải trình) | B |
| `job.reopened` | ứng viên còn `submitted` | B |
| `job.contract_start_planned` | client | C |
| `job.contract_progress` | client | C |
| `job.contract_reminder` | freelancer (cấp 1, trước hạn milestone) | C |
| `job.contract_overdue` | cả hai bên (cấp 2, cấp 3, milestone quá hạn); payload có thêm `level` (đổi `schema_version`) | C |
| `job.change_request_*` (`opened`, `quoted`, `approved`, `rejected`, `withdrawn`) | bên kia | D |
| `job.amendment_party_signed`, `job.amendment_signed` | bên kia / cả hai bên | D |

Tên key cuối cùng chốt trong plan từng phần.

## 7. Giả định (owner chưa trả lời trực tiếp, sửa được trước khi viết plan)

| # | Giả định | Lý do |
|---|---|---|
| G1 | Trạng thái mới là `terminated`, **không** dùng lại `cancelled` kèm cột phụ. Hợp đồng đã `cancelled` từ `signed` trước Đợt 3 giữ nguyên, không chuyển. | Phân biệt rõ trên UI, trong log và trong tab "Hoàn thành / Đã chấm dứt" sau này |
| G2 | Freelancer đã chấm dứt hay bị chấm dứt chỉ đọc được **mức tóm tắt** của job NDA sau khi job mở lại, dù vẫn còn chữ ký NDA. Họ vẫn bị ràng buộc bởi NDA đã ký. Job công khai thì ai cũng đọc được như thường. | Backlog 4: "freelancer cũ mất quyền đọc job khi hợp đồng chấm dứt"; code hiện tại sẽ trả lại quyền đọc đầy đủ |
| G3 | Mở lại job ghi một dòng vào `job_revisions` (hoặc log riêng chỉ-ghi-thêm) để lịch sử job thấy "mở lại lúc…". Hiện revision chỉ ghi khi `Update` trên job `open`. | Chọn cách cụ thể trong plan phần B |
| G4 | Mỗi job **không giới hạn** số lần chấm dứt rồi mở lại. | Chưa thấy cần chặn; có thể thêm hạn mức sau |
| G5 | Moderator chỉ đọc mọi thứ mới (chấm dứt, tiến độ, nhắc, CR, phụ lục), không thao tác. | Như hợp đồng hiện nay (D6 Đợt 2) |
| G6 | Mọi bảng mới đều chỉ-ghi-thêm (trigger `job.forbid_mutation`), trừ hàng trạng thái của CR và phụ lục (có log trạng thái riêng chỉ-ghi-thêm, như `contracts` + `contract_status_log`). Mỗi phần một migration (`0012`, `0013`, `0014`), down từ chối khi đã có dữ liệu. | Nguyên tắc 38 |
| G7 | Rate limit dùng limiter `write` (30/phút) cho mọi route ghi mới; gateway thêm route mới dưới `/contracts*` và `/jobs/:id/reopen` (RequireAuth). | Như D17 Đợt 2 |
| G8 | Không mobile, không email ở Đợt 3. | Ràng buộc chung |

## 8. Kiểm thử (mỗi phần)

- Go: unit test usecase ≥ 80%, integration test với test DB cho mọi chuyển trạng thái, idempotent (gửi lại chấm dứt, mở lại, vòng nhắc chạy hai lần hoặc hai pod cùng lúc), quyền (người ngoài 404, moderator 403 khi ghi, sai vai 403/400), outbox (một dòng mỗi sự kiện, payload chỉ có khoá cho phép), hash chain (nguồn mới vào chuỗi, proof không lộ nội dung), migration up/down.
- Web: Vitest + Testing Library cho mọi hộp thoại và trạng thái mới.
- E2E `e2e_job.py`: thêm kịch bản cho từng phần (chấm dứt → mở lại → thuê người mới; nhắc cấp 1→3 với đồng hồ giả hoặc env mốc ngắn; CR → phụ lục → ký → milestone hiệu lực).
- UAT tay: danh sách U51+ trong HANDOVER mục 9, viết khi lập plan.
