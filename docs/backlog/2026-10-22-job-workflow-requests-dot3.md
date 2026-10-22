# Yêu cầu mới sau Đợt 2: ứng tuyển, hợp đồng, chấm dứt và nhắc tiến độ (22/10/2026)

- **Người yêu cầu:** owner (Tuan), 22/10/2026, sau khi xong code Đợt 2 phần B (bảng task, [ADR-018](../decisions/018-task-board.md), Proposed).
- **Mục đích file:** ghi lại 5 yêu cầu để làm sau. **Chưa làm gì.** Khi bắt đầu thì viết plan ở `docs/superpowers/plans/` từ file này, và hỏi owner các câu ở cuối mỗi mục.
- **Đã chốt (22/10):** owner trả lời mọi câu "Hỏi owner" bên dưới; quyết định nằm ở [spec Đợt 3](../superpowers/specs/2026-10-22-dot3-quy-trinh-hop-dong-design.md), spec thay phần "Đề xuất" của file này ở những chỗ ghi khác.
- **Nhánh lúc ghi:** `feature/contracts-dot2` (Đợt 2 phần A + B, chưa push, chưa merge).
- **Ràng buộc vẫn giữ:** hợp đồng **không có tiền** (ADR-017 D1, NĐ 52/2024; escrow đang chờ làm lại). Chưa có email, thông báo chỉ trong ứng dụng (chuông + WebSocket, ADR-015). Mọi thay đổi trạng thái đi qua transaction và outbox (HANDOVER job-service nguyên tắc 29–30).

## Tóm tắt

| # | Yêu cầu | Loại | Cỡ việc | Đề xuất thứ tự |
|---|---|---|---|---|
| 1 | Freelancer ứng tuyển chưa thấy "Yêu cầu chi tiết & Bàn giao" client đã nhập | Lỗi hiển thị web | Nhỏ | Cùng đợt sửa nhỏ (owner ghi "ngoài scope" Đợt 2) |
| 2 | Hợp đồng: trường bắt buộc có dấu `*`; "Lĩnh vực" lấy theo danh mục client đã chọn | Sửa giao diện + mặc định | Nhỏ | Đợt sửa nhỏ |
| 3 | Freelancer chưa lưu thông tin pháp lý thì tick "đồng ý" vẫn chưa được ký, có thông báo | Sửa giao diện | Nhỏ | Đợt sửa nhỏ |
| 4 | Freelancer huỷ hợp đồng đã ký thì job đứng ở "đã đóng"; client cần cách tiếp tục | Luồng mới | Vừa | P0 của đợt sau |
| 5 | Freelancer nhận mà không làm: nhắc nhở theo cấp; client đổi yêu cầu sau ký: Change Request có tính thêm tiền | Luồng mới | Lớn | Nhắc hạn P0, Change Request P1 |

---

## 1. Freelancer không thấy "Yêu cầu chi tiết & Bàn giao"

**Đã làm (22/10, Đợt 3 Phần A).** Xem [plan phần A](../superpowers/plans/2026-10-22-dot3-phan-a-sua-nho-toi-uu-form.md) và HANDOVER job-service.

**Owner:** "Ứng tuyển vào Job thì freelancer chưa thấy được Yêu cầu chi tiết & Bàn giao mà client đã đưa vào (ngoài scope)."

**Code hiện có (đã kiểm 22/10):**
- `apps/web/app/components/freelancer/FreelancerApplyJobView.tsx` chỉ hiện `job.description` (khoảng dòng 287). Không có chỗ nào ở `apps/web/app/components/freelancer/` hiện `deliverables` hay `target_audience`.
- Server đã trả hai trường này cho người được đọc đủ (`readAccess` → `AccessFull`), nên đây là lỗi thiếu hiển thị ở web, không phải lỗi quyền.

**Đề xuất:** hiện "Bàn giao" (danh sách `deliverables`) và "Đối tượng" (`target_audience`) ngay dưới mô tả, chỉ khi `access` là full (job NDA chưa ký thì vẫn ẩn như mô tả). Thêm test Vitest cho cả hai trường hợp.

**Hỏi owner:** "Yêu cầu chi tiết" có phải là `description` + `target_audience`, hay còn trường nào khác trong wizard?

## 2. Dấu `*` cho trường bắt buộc; "Lĩnh vực" theo danh mục

**Đã làm (22/10, Đợt 3 Phần A).** Xem [plan phần A](../superpowers/plans/2026-10-22-dot3-phan-a-sua-nho-toi-uu-form.md) và HANDOVER job-service.

**Owner:** "Ở mục hợp đồng trường bắt buộc phải có dấu `*`. Lĩnh vực thì đổi lại category về danh mục client đã chọn."

**Code hiện có:**
- Trình soạn của client và form thông tin pháp lý ở `apps/web/app/components/contracts/ContractDetail.tsx` (`Field`, khoảng dòng 55; ô "Lĩnh vực" `id="field"` khoảng dòng 543). Không ô nào có dấu `*`.
- Trường bắt buộc theo luật (server `validateContract`/`validateParty`, web `lib/contracts.ts`): quyền, lãnh thổ, thời hạn license (khi chọn license), số ngày portfolio (khi chọn "sau một số ngày"), mỗi milestone (tiêu đề, giá trị, hạn, ngày nghiệm thu, số lần sửa), tên pháp lý, địa chỉ. "Lĩnh vực" (`field`) đang là chữ tự do, không bắt buộc, tối đa 200 ký tự.
- `field` nằm trong văn bản được ký và trong hash của `contract-v1` (golden hash, HANDOVER nguyên tắc 36).

**Đề xuất:**
- Thêm prop `required` cho `Field`, hiện `*` (kèm `aria-required` và chú thích "* bắt buộc" một lần ở đầu form). Bật theo đúng luật trên, kể cả các ô bắt buộc có điều kiện.
- "Lĩnh vực": khi tạo nháp (`ContractUsecase.Create`), điền sẵn `field` bằng tên danh mục của job (`category` → nhãn tiếng Việt, ví dụ "Thiết kế"). Chỉ đổi **giá trị mặc định**, không đổi câu chữ mẫu nên không cần `contract-v2`.

**Hỏi owner:**
- Lĩnh vực **khoá cứng** theo danh mục (không sửa được), hay **điền sẵn** và client vẫn sửa được (ví dụ "Thiết kế, dùng cho thương mại điện tử")?
- Nếu khoá cứng thì có nên đổi thành ô chọn danh mục (6 giá trị) không? Đổi kiểu hiển thị trong văn bản thì phải thêm `contract-v2`.

## 3. Chưa lưu thông tin pháp lý thì chưa được ký

**Đã làm (22/10, Đợt 3 Phần A).** Xem [plan phần A](../superpowers/plans/2026-10-22-dot3-phan-a-sua-nho-toi-uu-form.md) và HANDOVER job-service.

**Owner:** "Thông tin pháp lý của freelancer chưa ấn lưu thì khi tích vào đồng ý vẫn chưa được ấn ký hợp đồng, có thông báo."

**Code hiện có:**
- `Actions` (`ContractDetail.tsx`, `canSign` khoảng dòng 203, nút ký khoảng dòng 238) chỉ đòi tick "Tôi đã đọc và đồng ý". `PartyForm` (khoảng dòng 378) là component riêng, không báo cho `Actions` biết form đang có thay đổi chưa lưu.
- Server đã chặn khi **thiếu** thông tin (400 `PARTY_INFO_REQUIRED`), nhưng không biết form trên trình duyệt đang sửa dở. Hệ quả: freelancer sửa địa chỉ, chưa lưu, bấm ký thì ký vào bản cũ (địa chỉ cũ).

**Đề xuất:** đưa trạng thái "thông tin của tôi đã lưu và đủ" lên `Loaded` rồi truyền xuống `Actions`. Nút ký bị tắt khi (a) chưa có tên pháp lý hoặc địa chỉ đã lưu, hoặc (b) form đang có thay đổi chưa lưu; kèm dòng "Lưu thông tin pháp lý trước khi ký." ngay trên nút. Áp dụng cho cả client (client cũng có thông tin pháp lý). Test Vitest: sửa form không lưu → nút tắt + câu báo; lưu xong → bật.

## 4. Freelancer huỷ hợp đồng đã ký: client phải tiếp tục được

**Đã làm (22/10, Đợt 3 Phần B).** Xem [plan phần B](../superpowers/plans/2026-10-22-dot3-phan-b-cham-dut-mo-lai.md), [ADR-019](../decisions/019-contract-termination-reopen.md) và HANDOVER job-service (nguyên tắc 52–58).

**Owner:** freelancer đồng ý hợp đồng, đang làm thì huỷ; job đã đóng (`hired`) và đứng luôn ở đó. Cần hướng cho client đăng lại hoặc tiếp tục công việc thay vì job đóng như vậy.

**Code hiện có:**
- Spec Đợt 2 D2 cho bên nào cũng huỷ được hợp đồng `signed` (`ContractUsecase.Cancel` → `cancelContract`), nhưng job vẫn `closed`, `close_reason = hired`, và **không có đường nào mở lại job** (job-service không có thao tác reopen). Đã ghi là "minor (deferred)" trong review cuối phần A.
- Bảng task của hợp đồng đã huỷ chuyển sang chỉ đọc (ADR-018 B10).
- `uq_contracts_live_job` chỉ chặn hợp đồng **sống**, nên hợp đồng `cancelled` không cản việc tạo hợp đồng mới cho cùng job nếu job mở lại.

**Gợi ý owner dán (tóm tắt, giữ ý chính):**
1. Freelancer bấm **"Yêu cầu chấm dứt hợp đồng"**: bắt buộc chọn lý do và nhập giải thích.
2. Prova báo client ngay, kèm thời điểm dự kiến ngừng làm.
3. Client chọn hướng xử lý:
   - **A. Mở lại job để tìm người mới:** giữ mô tả, ngân sách, kỹ năng; xem lại ứng viên cũ hoặc nhận ứng tuyển mới. Hợp khi chưa có nhiều sản phẩm bàn giao.
   - **B. Mời freelancer thay thế:** Prova gợi ý người hợp kỹ năng (AI Matching có sẵn), client gửi lời mời thay vì đăng job mới.
   - **C. Tạo job tiếp nối** chỉ cho phần còn lại, tham chiếu job gốc (ví dụ UI xong, còn frontend).
   - Hoặc huỷ hẳn dự án.
   - Ưu tiên A và B cho bản đầu; C để sau.
4. Hợp đồng cũ giữ ở trạng thái đã chấm dứt; hợp đồng mới có ID và lịch sử riêng. Không bao giờ có hai freelancer cùng nắm một việc.
5. **Không** tự mở job ngay khi freelancer bấm huỷ. Còn tranh chấp, dữ liệu bí mật hay tiền chưa giải quyết thì giữ trạng thái xử lý trước khi cho người mới vào.
6. Kỹ thuật: transaction + khoá hàng (job → hợp đồng, như hiện nay), kiểm trạng thái trước khi chuyển, thao tác gửi lại phải idempotent, thông báo qua outbox sau commit. Trạng thái tiền (khi có escrow) dựa trên kết quả thật của smart contract và tranh chấp, không dựa trên việc hợp đồng trong DB chuyển sang chấm dứt.

**Đề xuất cách làm trong code hiện có:**
- Phân biệt **huỷ trước khi ký** (giữ như cũ) với **chấm dứt sau khi ký**: thêm trạng thái `terminated` (hoặc giữ `cancelled` kèm `terminated_by`, `termination_reason`), lý do chọn từ danh sách + giải thích 1–500 ký tự, ghi vào `contract_status_log` (đã vào hash chain).
- Sự kiện mới `job.contract_terminated` tới bên kia (thêm binding ở notification-service **trước**, nguyên tắc 30).
- Thao tác mới của client trên job `closed` vì `hired` mà hợp đồng đã chấm dứt: **"Mở lại job"** (`closed → open`, xoá `close_reason`, ghi revision, báo các ứng viên cũ còn `submitted`) và **"Mời người thay thế"** (dẫn sang màn mời có sẵn của Đợt 1, gợi ý từ AI Matching). Không có hợp đồng chấm dứt thì không mở lại được.
- Chữ ký NDA cũ vẫn giữ hiệu lực theo hash hiện hành; freelancer cũ mất quyền đọc job khi hợp đồng chấm dứt (sửa `HiredOn` chỉ tính hợp đồng `signed`, hiện đã như vậy).
- Phương án C (job tiếp nối) và tranh chấp: để sau, ghi vào "Việc còn mở".

**Hỏi owner:**
- Client có cần **đồng ý** việc chấm dứt không, hay freelancer chấm dứt là có hiệu lực ngay (chỉ báo)? Gợi ý ở trên là "yêu cầu" rồi client xử lý; ADR-017 D2 hiện cho huỷ ngay.
- Client cũng chấm dứt được (ví dụ freelancer không làm, xem mục 5 cấp 3)? Lý do có gì khác?
- Mở lại job thì ứng viên cũ được báo hết, hay chỉ những người client chọn?
- Danh sách lý do chấm dứt (ví dụ: lý do cá nhân, quá tải, yêu cầu thay đổi ngoài phạm vi, không liên lạc được bên kia, khác).

## 5. Nhận mà không làm: nhắc nhở theo cấp; đổi yêu cầu sau ký: Change Request

**Owner:** "Khi freelancer nhận nhưng không làm thì phải có thông báo nhắc nhở hay gì đó, tránh lãng phí thời gian của client (tránh client spam), và khi có thay đổi yêu cầu sau hợp đồng thì phải có thông báo và thêm tiền nếu yêu cầu khó."

### 5A. Hạn chót + nhắc nhở theo cấp (gợi ý owner dán: P0)

| Cấp | Khi nào | Hành động |
|---|---|---|
| 1. Nhắc riêng | Đã ký nhưng chưa bắt đầu trước hạn cam kết | Thông báo cho freelancer, yêu cầu xác nhận tiến độ hoặc cập nhật kế hoạch |
| 2. Cảnh báo quá hạn | Vẫn không phản hồi | Đánh dấu quá hạn, báo cả hai bên, yêu cầu freelancer phản hồi trong thời hạn quy định |
| 3. Client được yêu cầu thay thế | Quá hạn phản hồi hoặc trễ mốc quan trọng | Client yêu cầu chấm dứt và tìm người khác (nối sang mục 4); freelancer được báo và có cơ hội giải trình |
| 4. Tranh chấp | Hai bên bất đồng về lý do, chất lượng hay tiền | Chuyển sang quy trình tranh chấp; không tự kết luận freelancer có lỗi chỉ vì thiếu hoạt động |

Mốc thời gian tham khảo (không phải thời hạn pháp lý; nên cấu hình theo loại job và độ dài dự án):

| Sự kiện | Hành động |
|---|---|
| Sau khi ký | Freelancer xác nhận kế hoạch bắt đầu |
| Đến hạn bắt đầu mà chưa cập nhật | Gửi nhắc |
| Quá hạn bắt đầu 24 giờ | Cảnh báo hai bên |
| Quá hạn phản hồi theo hợp đồng | Client được yêu cầu xử lý hoặc thay thế |
| Trước hạn milestone 24 giờ | Nhắc cập nhật tiến độ |
| Milestone quá hạn | Cảnh báo và ghi nhận lý do |

Nguyên tắc: **không** dùng số lần đăng nhập hay thời gian không thao tác làm bằng chứng duy nhất (freelancer có thể làm trên máy mà không mở Prova). Dựa vào hạn chót, cập nhật tiến độ, bàn giao và phản hồi đã cam kết.

**Code hiện có để dựa vào:** hạn của từng milestone (`contract_milestones.due_date`), hạn của thẻ và danh sách quá hạn trên bảng task (`SummarizeBoard`, ADR-018 B8), thông báo qua outbox, và vòng lặp nền kiểu `ChainUsecase.Run` (chạy định kỳ trong job-service) có thể dùng làm khuôn cho bộ nhắc hạn.

**Đề xuất:** một vòng nền trong job-service (ví dụ mỗi 15 phút) quét hợp đồng `signed`, so với các mốc trên, ghi một dòng "đã nhắc" (chỉ ghi thêm, để không nhắc trùng và làm bằng chứng) và phát sự kiện `job.contract_reminder` / `job.contract_overdue` tới đúng bên. Thêm "Xác nhận kế hoạch bắt đầu" (ngày bắt đầu dự kiến) cho freelancer sau khi ký. Email để sau (D19).

### 5B. Change Request: thay đổi phạm vi sau khi ký (gợi ý owner dán: P1)

Ví dụ: milestone 2 "Dashboard: 5 màn hình React, responsive, 3.000.000 VND, 2 lần sửa". Client muốn thêm 3 màn hình quản trị và biểu đồ ⇒ freelancer đề xuất **+1.500.000 VND, +4 ngày** ⇒ client chấp thuận thì tạo bản sửa đổi, cập nhật giá và hạn; không chấp thuận thì giữ phạm vi cũ hoặc thương lượng tiếp.

Quy tắc:
- Yêu cầu phải có mô tả, lý do, chi phí phát sinh và ảnh hưởng tới hạn.
- Freelancer không tự tăng giá khi client chưa chấp thuận; client không ép làm phần ngoài phạm vi miễn phí.
- Sửa trong phạm vi và trong số lần sửa đã thoả thuận thì không tính thêm. Sửa lỗi do freelancer làm sai tiêu chí nghiệm thu **không** phải Change Request.
- Thay đổi ảnh hưởng tới quyền, nghĩa vụ hay nội dung hợp đồng phải là bản sửa đổi có chấp thuận của các bên.
- Lưu lịch sử: ai đề xuất, ai duyệt, lúc nào có hiệu lực.

Chống spam (không giới hạn cứng số lượng thấp):
- Gộp các thay đổi liên quan vào một yêu cầu; giới hạn số yêu cầu **đang chờ** đồng thời mỗi hợp đồng.
- Trạng thái rõ ràng: `draft`, `pending`, `approved`, `rejected`, `implemented`. Đang chờ thì không tự đổi phạm vi hay hạn.
- Đếm số lần yêu cầu và ảnh hưởng tới tiến độ để hai bên cùng thấy; có nút báo cáo lạm dụng.
- Không phạt client chỉ vì gửi nhiều yêu cầu hợp lệ; cần nhiều thay đổi thì thương lượng lại phạm vi và ngân sách.

**Code hiện có để dựa vào:** hợp đồng đã có cơ chế phiên bản (`revise`: mọi thay đổi nội dung tạo version mới, chữ ký cũ hết hiệu lực, cả hai ký lại; HANDOVER nguyên tắc 37). Nhưng hiện **không sửa được hợp đồng đã ký** (D19 "sửa milestone sau khi ký" ngoài phạm vi). Change Request được duyệt có thể đi đúng đường này: tạo version mới của hợp đồng đang `signed` (giữ `signed` cho tới khi cả hai ký bản sửa đổi), milestone đổi giá và hạn theo yêu cầu.

**Lưu ý tiền:** "thêm tiền" lúc này chỉ là **điều khoản** (số tiền milestone trong văn bản), Prova chưa thu hay chi gì (ADR-017 D1). Nối với thanh toán thật cần ADR mới sau khi có giải pháp NĐ 52/2024.

**Hỏi owner (5A + 5B):**
- Ai đặt "hạn bắt đầu": freelancer tự xác nhận sau khi ký, hay client ghi trong hợp đồng (thêm điều khoản, phải `contract-v2`)?
- Các mốc 24 giờ ở trên dùng luôn làm mặc định, hay cấu hình theo độ dài job?
- Change Request do ai mở: chỉ client (đổi yêu cầu), hay freelancer cũng đề xuất được (ví dụ phát hiện việc phát sinh)?
- Số yêu cầu đang chờ tối đa mỗi hợp đồng (gợi ý 1–3).

---

## Ghi chú cho người làm sau

- Đọc `services/job-service/HANDOVER.md` (nguyên tắc 29–30, 35–50) trước khi động vào hợp đồng, sự kiện hay bảng task.
- Mục 4 và 5 đổi luồng trạng thái hợp đồng đã chốt ở ADR-017, nên cần ADR mới (ví dụ ADR-019) và spec trước plan.
- Mỗi routing key `job.*` mới phải có binding ở notification-service và được triển khai trước job-service.
