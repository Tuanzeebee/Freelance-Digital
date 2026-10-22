# ADR-019 — Chấm dứt hợp đồng đã ký, mở lại job, người thay thế (Đợt 3 phần B)

- **Trạng thái:** Proposed (22/10/2026). Code xong và kiểm ở session cloud; E2E và `-race` chờ chạy trên máy dev; chờ owner duyệt và chạy tay UAT U59–U67 (HANDOVER job-service mục 9).
- **Người quyết định:** Tuan (owner); đề xuất bởi Claude Code
- **Spec:** [Đợt 3 design](../superpowers/specs/2026-10-22-dot3-quy-trinh-hop-dong-design.md) §3 (B1–B12), §6, §7 (G1–G8). **Plan:** [Đợt 3 phần B](../superpowers/plans/2026-10-22-dot3-phan-b-cham-dut-mo-lai.md) (T1–T11; bảng Q1–Q17 là nguồn của bảng dưới đây).
- **Yêu cầu gốc:** mục 4 của [backlog Đợt 3](../backlog/2026-10-22-job-workflow-requests-dot3.md); câu trả lời của owner ngày 22/10/2026: G1–G8 giữ như spec, G2 "chỉ tóm tắt", mở lại job bắt nhập hạn mới khi cần, không báo ứng viên đã bị loại.
- **Nhánh:** `feature/contracts-dot2`, tiếp Đợt 3 phần A. Chưa merge.

## Bối cảnh

Trước Đợt 3, một hợp đồng đã ký chỉ có một lối ra là "Huỷ hợp đồng", không lý do có cấu trúc, không có tiếng nói của bên kia, và job đứng ở "đã đóng" mãi. Client không có cách tìm người khác cho cùng job; freelancer bị huỷ không có chỗ giải trình. Ràng buộc giữ nguyên: không escrow, không luồng tiền (ADR-011); mọi văn bản có giá trị bằng chứng phải chỉ-ghi-thêm và vào hash chain; payload sự kiện chỉ chứa id (nguyên tắc 32, 42).

## Quyết định (Q1–Q17 của plan)

| # | Quyết định |
|---|---|
| Q1 | Trạng thái mới `terminated`. `POST /contracts/:id/cancel` trên hợp đồng `signed` thành 409 `INVALID_STATE`; huỷ trước khi ký giữ như cũ (chỉ client). Hợp đồng `cancelled` từ `signed` trước Đợt 3 giữ nguyên. |
| Q2 | Bằng chứng ở bảng chỉ-ghi-thêm `job.contract_termination_notes` (`kind` ∈ `termination`, `response`; unique `(contract_id, kind)`). `contract_status_log` có dòng `signed → terminated` với lý do là mã. `contracts` thêm `terminated_by`, `termination_reason` cho danh sách. |
| Q3 | Nguồn thứ tám của hash chain: `termination_note` (subject `contract`). Proof công khai chỉ có kind, thời điểm, hash; `verify_contract_proof.py` không đổi. |
| Q4 | `Terminate` trong một transaction (khoá job → hợp đồng): hợp đồng `terminated`, `closed_at`; log trạng thái và note; đề xuất của freelancer `withdrawn` (không phát `job.proposal_withdrawn`); `job.contract_terminated` cho bên kia. Gọi lại khi đã `terminated` trả trạng thái hiện tại, không ghi gì. Moderator 403, người ngoài 404. |
| Q5 | Mã lý do: hai bên `personal`, `out_of_scope`, `unreachable`, `other`; chỉ client `late`, `quality`. Sai vai hay lạ → 400 `fields.reason_code`. Giải thích 1–500 ký tự, luật ký tự như văn bản hợp đồng. |
| Q6 | Giải trình: chỉ bên **bị** chấm dứt, một lần (lần hai 409 `ALREADY_RESPONDED`), 1–500 ký tự; `job.contract_termination_response` cho bên đã chấm dứt. |
| Q7 | Freelancer cũ không quay lại job: nộp đề xuất → 409 `TERMINATED_ON_JOB` (kiểm trước trạng thái job); lời mời bỏ qua với lý do `former_contractor`. |
| Q8 | G2: job NDA đang mở, freelancer có hợp đồng `terminated` trên job ⇒ chỉ tóm tắt, dù còn chữ ký NDA. Khi job còn đóng, họ không đọc job (404) nhưng vẫn đọc hợp đồng và bảng cũ. |
| Q9 | `POST /jobs/:id/reopen {deadline}`, chỉ chủ job. Điều kiện: job `closed` vì `hired` và hợp đồng gần nhất `terminated`; không thì 409. Hạn chót bắt buộc, kiểm như lúc đăng. Job `open` lại, không còn lý do đóng. Gọi lại khi đã `open` → 200, không ghi gì. |
| Q10 | Bảng chỉ-ghi-thêm `job.job_reopenings`. Hạn đổi thì thêm một revision (quan trọng) và cờ xác nhận lại cho đề xuất còn sống, chưa bị loại; **không** phát `job.updated`. |
| Q11 | `job.reopened` tới ứng viên còn sống, chưa bị loại (`ActiveApplicantIDs`), với `changed_fields`, `important` và `revision` khi hạn đổi. Freelancer cũ đã `withdrawn` nên không nhận. |
| Q12 | "Mời người thay thế" = mở lại rồi vào AI Matching của job (`InviteDialog` có sẵn); `DashboardView.openJob` nhận `ai-matching`. |
| Q13 | `POST /jobs/:id/contracts` nhận `copy_from {contract_id, milestone_seqs}`: hợp đồng `terminated` của cùng job (không thì 400 `copy_from.contract_id`), 0–5 milestone không trùng của nó (không thì 400 `copy_from.milestone_seqs`). Chép quyền, thời hạn license, lãnh thổ, lĩnh vực, portfolio và milestone được chọn (đánh số lại). Hạn đã qua vẫn tạo được nháp; luật D5 chặn khi lưu và gửi. |
| Q14 | `GET /contracts/:id/board` thêm `milestone_progress [{seq, percent, units_total}]` bằng `SummarizeBoard` trên thẻ gắn từng milestone; web tick sẵn milestone chưa xong hoặc chưa có thẻ. |
| Q15 | Bảng của hợp đồng `terminated` chỉ đọc như `cancelled` (409 `BOARD_LOCKED`, chữ "Hợp đồng đã kết thúc, bảng chỉ còn để xem."). |
| Q16 | Ba routing key mới: `job.contract_terminated`, `job.contract_termination_response` (theo `contractEvent`), `job.reopened` (theo `jobEvent`). Binding ở notification-service triển khai trước job-service. |
| Q17 | Form: lý do theo vai; chọn lý do thì điền câu mẫu vào giải thích chỉ khi ô còn trống; payload chỉ `reason_code` + `explanation`. |

## Hệ quả

- Hợp đồng đã ký có một lối ra có cấu trúc và có hai tiếng nói; cả hai văn bản là bằng chứng không sửa được và được neo.
- Job có thể quay lại tìm người. Ứng viên đang chờ được báo một lần, đúng một thông báo, kể cả khi hạn đổi.
- Freelancer bị chấm dứt mất quyền đọc chi tiết job NDA khi job mở lại, dù đã ký NDA trước đó.
- Văn bản giải thích và giải trình nằm trong bảng chỉ-ghi-thêm và trong payload của hash chain, nên không xoá được theo yêu cầu: cùng nhóm việc với thông tin pháp lý (NĐ 13/2023), cần thiết kế riêng trước khi có người dùng thật.
- Thêm migration `0012` (có `down` từ chối khi đã có dữ liệu), ba route, hai mã lỗi; gateway không đổi.

## Kiểm chứng

- Go job-service `-p 1 -cover` xanh trên Postgres dùng một lần (usecase 88,1%), `go vet` sạch; notification-service xanh, kể cả test binding với RabbitMQ thật (19 key).
- Vitest 652/658 trong env có `NEXT_PUBLIC_PRIVY_APP_ID` (đúng 6 test `DashboardView` hỏng sẵn), 658/658 khi bỏ biến; `tsc`, lint (0 lỗi), build xanh.
- E2E `e2e_job.py`: 22k viết lại, thêm 23a–23g; chỉ `py_compile` ở session cloud. Chờ chạy trên máy dev, cùng `go test -race`.

## Việc mở

- Chấm dứt cấp 3 (client chọn sẵn `late` khi freelancer quá hạn) thuộc Phần C.
- Chưa nối dispute-service: giải trình chỉ được ghi lại (spec §4 cấp 4 hoãn).
- Xoá theo yêu cầu cho văn bản chấm dứt và giải trình (NĐ 13/2023).
