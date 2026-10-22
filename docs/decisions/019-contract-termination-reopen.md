# ADR-019 — Chấm dứt hợp đồng đã ký, mở lại job, người thay thế (Đợt 3 phần B)

- **Trạng thái:** Accepted (owner duyệt Phần B ngày 22/10/2026). Code xong và kiểm ở session cloud; E2E và `-race` chờ chạy trên máy dev; UAT U59–U67 (HANDOVER job-service mục 9) chưa chạy.
- **Người quyết định:** Tuan (owner); đề xuất bởi Claude Code
- **Spec:** [Đợt 3 design](../superpowers/specs/2026-10-22-dot3-quy-trinh-hop-dong-design.md) §3 (B1–B12), §6, §7 (G1–G8). **Plan:** [Đợt 3 phần B](../superpowers/plans/2026-10-22-dot3-phan-b-cham-dut-mo-lai.md) (T1–T11; bảng Q1–Q17 là nguồn của bảng dưới đây).
- **Yêu cầu gốc:** mục 4 của [backlog Đợt 3](../backlog/2026-10-22-job-workflow-requests-dot3.md); câu trả lời của owner ngày 22/10/2026: G1–G8 giữ như spec, G2 "chỉ tóm tắt", mở lại job bắt nhập hạn mới khi cần, không báo ứng viên đã bị loại.
- **Nhánh:** `feature/contracts-dot2`, tiếp Đợt 3 phần A. Chưa merge.

## Bối cảnh

Trước Đợt 3, một hợp đồng đã ký chỉ có một lối ra là "Huỷ hợp đồng", không lý do có cấu trúc, không có tiếng nói của bên kia, và job đứng ở "đã đóng" mãi. Client không có cách tìm người khác cho cùng job; freelancer bị huỷ không có chỗ giải trình. Ràng buộc giữ nguyên: không escrow, không luồng tiền (ADR-011); mọi văn bản có giá trị bằng chứng phải chỉ-ghi-thêm và vào hash chain; payload sự kiện chỉ chứa id (nguyên tắc 32, 42).

## Quyết định (Q1–Q17 của plan)

| # | Quyết định |
|---|---|
| Q1 | Trạng thái mới `terminated`. `POST /contracts/:id/cancel` trên hợp đồng `signed` thành 409 `INVALID_STATE`; huỷ trước khi ký giữ như cũ (chỉ client). Hợp đồng `cancelled` từ `signed` trước Đợt 3 giữ nguyên, không chuyển hàng loạt (xem quyết định 1 sau review). |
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

## Quyết định của owner sau review (22/10/2026)

Owner xem báo cáo Phần B và tạm chốt ba hướng, rồi khi duyệt Phần B chọn (c) cho điểm 1 và A cho điểm 2 (cuối mỗi điểm).

1. **Hợp đồng `signed` bị huỷ trước Đợt 3.** Mặc định **không** chuyển hàng loạt `cancelled` sang `terminated`. Trước khi làm gì phải kiểm dữ liệu thật bằng truy vấn chỉ-đọc (HANDOVER job-service mục 8), rồi owner chọn cho từng ca cần khôi phục. Đặc điểm của các ca này theo code trước Đợt 3: cả client lẫn freelancer đều huỷ được hợp đồng đã ký, lý do là chữ tự do trong `cancel_reason` và dòng `signed → cancelled` của `contract_status_log`; đề xuất của freelancer vẫn `submitted` (không bị rút) và job vẫn `closed`/`hired`. Các hướng để owner chọn:
   - (a) Không có ca nào, hoặc không ca nào cần mở lại: không làm gì.
   - (b) `Reopen` nhận thêm hợp đồng gần nhất là `cancelled` có `signed_at`. Không sửa dữ liệu nên audit giữ nguyên; nhưng freelancer cũ vẫn là ứng viên còn sống và vẫn ứng tuyển, đọc job được, vì `TERMINATED_ON_JOB` và G2 chỉ xét `terminated`.
   - (c) Chuyển từng hợp đồng do owner duyệt theo id, bằng migration hoặc script có điều kiện: chỉ đổi khi hàng còn `cancelled`, `signed_at` khác null, là hợp đồng gần nhất của job; số hàng đổi phải đúng số id đã duyệt, không thì rollback. Mỗi hàng ghi một dòng `contract_status_log` mới (`cancelled → terminated`, actor `system`, lý do nêu rõ là chuyển dữ liệu cũ); dòng cũ giữ nguyên. Không tạo `contract_termination_notes` giả, vì văn bản chấm dứt là lời của một bên. Việc rút đề xuất của freelancer cũ là quyết định riêng trong cùng bước.
   **Owner chọn (c)** khi duyệt Phần B: trước hết chạy truy vấn chỉ-đọc trên DB thật và gửi owner kết quả cùng danh sách id; **không sửa dữ liệu** trước khi owner duyệt danh sách id cụ thể. Không có hàng nào phù hợp thì không cần migration dữ liệu. Chưa có code hay migration cho bước này.
2. **Nhãn "Đã rút" cho freelancer bị chấm dứt hợp đồng.** Hướng: nhãn phải cho thấy hợp đồng bị chấm dứt, không để người đọc hiểu là freelancer tự rút. Đánh giá backend: **chưa phân biệt đủ**. Đề xuất chỉ có `status = withdrawn` và `withdrawn_at`, không có lý do; Q4 đặt `withdrawn` khi chấm dứt nên "tự rút" và "rút do hợp đồng bị chấm dứt" giống nhau trên hàng đề xuất. Chỉ suy ra được khi JOIN với `job.contracts` (`proposal_id = p.id AND status = 'terminated'`, mỗi đề xuất tối đa một hợp đồng như vậy). `GET /jobs/:id/proposals` chỉ trả đề xuất `submitted`, nên đề xuất của freelancer bị chấm dứt không có trong trang ứng viên của client (hợp đồng của họ vẫn hiện "Đã chấm dứt" trong danh sách hợp đồng). Chỗ hiện sai là "Đề xuất của tôi" của freelancer: `GET /me/proposals` (`ProposalWithJob`) không có thông tin hợp đồng. Hai hướng để owner chọn:
   - (A, đề xuất) Không đổi schema: `GET /me/proposals` trả thêm một trường suy ra từ hợp đồng (vd. `ended_by_termination`); web hiện "Hợp đồng đã chấm dứt" thay cho "Đã rút" ở "Đề xuất của tôi".
   - (B) Migration thêm lý do rút vào đề xuất (`freelancer` | `contract_terminated`), backfill có điều kiện từ `job.contracts`; `Terminate` ghi lý do.
   **Owner chọn A** khi duyệt Phần B; đã làm: mỗi mục của `GET /me/proposals` có `ended_by_termination` (`EXISTS` trên `job.contracts` với `proposal_id` và `status = 'terminated'`, dùng index `idx_contracts_proposal`; không thêm cột). "Đề xuất của tôi" có tab và huy hiệu riêng "Hợp đồng đã chấm dứt", ưu tiên trước "Đã rút" và "Bị loại"; đề xuất tự rút vẫn là "Đã rút đề xuất". Test: `TestProposalListMine_TerminatedContract_EndedByTermination`, `TestHandler_MyProposals_EndedByTermination`, Vitest `MyProposalsView`.
3. **Lý do, giải thích, giải trình.** Giữ nguyên tính toàn vẹn của audit trong phạm vi hiện tại (Q2, Q3 không đổi). Quyền truy cập, thời hạn lưu trữ và bảo vệ dữ liệu cá nhân là đầu việc riêng: [backlog 2026-10-22](../backlog/2026-10-22-du-lieu-cham-dut-truy-cap-luu-tru.md). Không kết luận rằng các văn bản này phải lưu vĩnh viễn; Nghị định 13/2023/NĐ-CP là một nguồn cần xét, không phải căn cứ duy nhất.

## Hệ quả

- Hợp đồng đã ký có một lối ra có cấu trúc và có hai tiếng nói; cả hai văn bản là bằng chứng không sửa được và được neo.
- Job có thể quay lại tìm người. Ứng viên đang chờ được báo một lần, đúng một thông báo, kể cả khi hạn đổi.
- Freelancer bị chấm dứt mất quyền đọc chi tiết job NDA khi job mở lại, dù đã ký NDA trước đó.
- Giải thích và giải trình nằm trong bảng chỉ-ghi-thêm; hash chain chỉ giữ hash của payload có chứa chúng. Ở phạm vi hiện tại chúng không sửa, không xoá được, để giữ audit. Ai được đọc, giữ bao lâu, xử lý yêu cầu xoá thế nào là đầu việc riêng ([backlog](../backlog/2026-10-22-du-lieu-cham-dut-truy-cap-luu-tru.md)), chưa có kết luận.
- Thêm migration `0012` (có `down` từ chối khi đã có dữ liệu), ba route, hai mã lỗi; gateway không đổi.

## Kiểm chứng

- Go job-service `-p 1 -cover` xanh trên Postgres dùng một lần (usecase 88,1%), `go vet` sạch; notification-service xanh, kể cả test binding với RabbitMQ thật (19 key).
- Vitest 652/658 trong env có `NEXT_PUBLIC_PRIVY_APP_ID` (đúng 6 test `DashboardView` hỏng sẵn), 658/658 khi bỏ biến; `tsc`, lint (0 lỗi), build xanh.
- E2E `e2e_job.py`: 22k viết lại, thêm 23a–23g; chỉ `py_compile` ở session cloud. Chờ chạy trên máy dev, cùng `go test -race`.

## Việc mở

- Chấm dứt cấp 3 (client chọn sẵn `late` khi freelancer quá hạn) thuộc Phần C.
- Chưa nối dispute-service: giải trình chỉ được ghi lại (spec §4 cấp 4 hoãn).
- Quyền truy cập, thời hạn lưu trữ và bảo vệ dữ liệu cá nhân của văn bản chấm dứt và giải trình: [backlog 2026-10-22](../backlog/2026-10-22-du-lieu-cham-dut-truy-cap-luu-tru.md) (quyết định 3 ở trên).
- Hợp đồng `signed` bị huỷ trước Đợt 3 (quyết định 1, hướng c): chờ kết quả truy vấn chỉ-đọc trên DB thật và owner duyệt danh sách id; chưa sửa dữ liệu.
