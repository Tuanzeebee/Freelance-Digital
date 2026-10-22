# ADR-020 — Kế hoạch bắt đầu, cập nhật tiến độ, nhắc hạn theo cấp (Đợt 3 phần C)

- **Trạng thái:** Accepted (owner duyệt Phần C ngày 22/10/2026, gồm cả các điểm tự quyết Q5, Q9, Q14, Q15).
  - Code xong và đã kiểm ở session cloud.
  - E2E và `-race` chờ chạy trên máy dev.
  - UAT U68–U75 (HANDOVER job-service mục 9) chưa chạy.
- **Người quyết định:** Tuan (owner); đề xuất bởi Claude Code.
- **Spec:** [Đợt 3 design](../superpowers/specs/2026-10-22-dot3-quy-trinh-hop-dong-design.md) §4 (C1–C7), §6, §7 (G5–G8).
- **Plan:** [Đợt 3 phần C](../superpowers/plans/2026-10-22-dot3-phan-c-tien-do-nhac-han.md) (T1–T9). Bảng Q1–Q15 của plan là nguồn của bảng dưới đây.
- **Yêu cầu gốc:** mục 5 (5A) của [backlog Đợt 3](../backlog/2026-10-22-job-workflow-requests-dot3.md). Owner duyệt Phần B và bảo bắt đầu Phần C ngày 22/10/2026.
- **Vì sao ADR riêng:** spec ghi Phần C thuộc ADR-019. Nhưng ADR-019 đã Accepted và chỉ nói về chấm dứt và mở lại, nên Phần C có ADR riêng.
- **Nhánh:** `feature/contracts-dot2`, tiếp Đợt 3 phần B. Chưa merge.

## Bối cảnh

Sau khi ký, hợp đồng không cho biết freelancer đã bắt đầu chưa. Client chỉ có hai cách: tự nhắn ngoài nền tảng, hoặc chấm dứt (Phần B).

Backlog mục 5 đặt ra yêu cầu:
- freelancer xác nhận ngày bắt đầu;
- freelancer báo tiến độ;
- nền tảng tự nhắc theo cấp khi freelancer im lặng, và ở cấp cao đưa client tới lối chấm dứt có lý do `late`.

Các ràng buộc vẫn giữ:
- không có tiền (ADR-011, ADR-017 D1);
- thông báo chỉ trong ứng dụng (ADR-015);
- payload sự kiện chỉ có id (nguyên tắc 32, 42);
- bằng chứng chỉ-ghi-thêm và vào hash chain;
- `contract-v1` không đổi.

## Quyết định (Q1–Q15 của plan)

| # | Quyết định |
|---|---|
| Q1 | `POST /contracts/:id/start-plan {start_date, note?}`.<br>• Chỉ freelancer, chỉ hợp đồng `signed`.<br>• Ngày bắt đầu từ hôm nay (giờ VN) tới hạn milestone đầu tiên; hạn đó đã qua thì chỉ được chọn hôm nay.<br>• Ghi chú 0–500 ký tự.<br>• Mỗi lần sửa thêm một dòng `job.contract_start_plans`; gửi lại đúng như dòng mới nhất thì không ghi gì.<br>• Báo client bằng `job.contract_start_planned`. |
| Q2 | `POST /contracts/:id/progress {note, expected_date?}`.<br>• Ghi chú 1–500 ký tự.<br>• Ngày dự kiến từ hôm nay tới hôm nay + 365, chỉ để thông tin, không đổi milestone.<br>• Mỗi lần thêm một dòng `job.contract_progress_updates`; báo client bằng `job.contract_progress`. |
| Q3 | Client và moderator ghi thì 403; người ngoài 404; hợp đồng không `signed` thì 409 `INVALID_STATE`; trường sai thì 400. Limiter `write`. |
| Q4 | "Phản hồi" là một trong ba việc của freelancer: kế hoạch bắt đầu, cập nhật tiến độ, hoặc một trong bốn action của dòng thời gian bảng task. Không dùng đăng nhập. |
| Q5 | Mốc nhắc (mặc định đọc từ env):<br>• `plan_missing`: cấp 1, sau khi ký 24h mà chưa có kế hoạch.<br>• `start_due`: cấp 1, từ 00:00 VN của ngày bắt đầu; kế hoạch lập ngay trong ngày bắt đầu thì 24h sau lúc xác nhận.<br>• `start_overdue`: cấp 2, 24h sau khi cấp 1 thực sự được gửi.<br>• `start_final`: cấp 3, 48h sau khi cấp 2 thực sự được gửi.<br>Đếm từ lúc thực gửi nên không bao giờ có hai cấp sát nhau (sau khi service ngừng lâu, hay khi hai pod chạy cùng lúc).<br>• `milestone_due_soon`: cấp 1, 24h trước khi hết ngày hạn.<br>• `milestone_overdue`: cấp 2, khi đã hết ngày hạn.<br>Milestone đã xong 100% trên bảng thì không nhắc. Sửa kế hoạch hay đổi hạn milestone tạo một chuỗi mới (anchor mới). |
| Q6 | Bảng chỉ-ghi-thêm `job.contract_reminders`, unique `(contract_id, kind, milestone_seq, anchor)`.<br>• Vòng nền đọc mọi hợp đồng `signed` mà không khoá, quyết định bằng hàm thuần `dueReminders`.<br>• Với mỗi hợp đồng đến hạn: khoá job → hợp đồng, đọc lại, quyết lại rồi `INSERT … ON CONFLICT DO NOTHING`; chỉ hàng mới phát sự kiện.<br>• Mỗi chuỗi tiến tối đa một cấp mỗi vòng. |
| Q7 | Cấp hiện tại = cấp cao nhất trong các lần nhắc của anchor hiện hành mà chưa được phản hồi. Phản hồi đưa cấp về 0. Web hiện "Quá hạn" ở cấp 2–3. |
| Q8 | Ba nguồn mới của hash chain: `start_plan`, `progress_update`, `contract_reminder`. Proof công khai không có chữ; `verify_contract_proof.py` không đổi. |
| Q9 | Bốn routing key:<br>• `job.contract_start_planned`, `job.contract_progress`: tới client.<br>• `job.contract_reminder`: tới freelancer, kèm `reminder`, `level`, `milestone_seq`.<br>• `job.contract_overdue`: tới hai bên, kèm `reminder`, `level`, `milestone_seq`.<br>Không có ngày hay ghi chú trong payload. `schema_version` vẫn 1, vì đây là key mới, chưa có consumer cũ. Đây là chỗ lệch có chủ ý so với spec §6. |
| Q10 | Vòng nền chạy trong `main.go`, `REMINDER_INTERVAL` mặc định 15m. Nhiều pod chạy cùng lúc vẫn an toàn. Lỗi ở một hợp đồng không chặn các hợp đồng khác. |
| Q11 | `ContractView.progress` có cho hợp đồng `signed` và `terminated` (chỉ đọc). `/me/contracts` có `progress_level`. |
| Q12 | Web:<br>• Khung "Tiến độ" ở màn hợp đồng.<br>• Câu C6 (tranh chấp sẽ có sau) hiện ở cấp 3.<br>• Ở cấp 3, client thấy nút "Chấm dứt & tìm người khác" đứng đầu, lý do `late` chọn sẵn.<br>• Huy hiệu "Quá hạn" ở "Đang làm" và danh sách hợp đồng.<br>• Câu mời ghi lý do khi server đã cảnh báo milestone quá hạn. |
| Q13 | Form (A9):<br>• Kế hoạch: chip Hôm nay / Ngày mai / Thứ Hai tới, mặc định ngày mai, chip ngoài khoảng bị tắt.<br>• Tiến độ: ba chip chèn câu khi ô ghi chú còn trống; "Chậm 1–2 ngày" hiện ô ngày dự kiến, điền sẵn hôm nay + 2. |
| Q14 | Ngoài phạm vi:<br>• cấp 4 / tranh chấp;<br>• email, mobile;<br>• chấm dứt tự động;<br>• leo cấp khi freelancer không bao giờ xác nhận kế hoạch (spec chỉ có cấp 1);<br>• milestone hiệu lực theo phụ lục (Phần D). |
| Q15 | ADR-020 riêng cho Phần C. |

## Hệ quả

- Client thấy freelancer đã bắt đầu chưa và đang ở đâu, không cần nhắn ngoài nền tảng. Freelancer im lặng thì nền tảng nhắc trước, rồi mới báo hai bên.
- Nền tảng không tự kết luận ai có lỗi. Cấp 3 chỉ đưa lối chấm dứt có lý do `late` lên đầu; client vẫn phải tự quyết.
- Ghi chú kế hoạch và tiến độ là chữ tự do trong bảng chỉ-ghi-thêm, cùng nhóm với văn bản chấm dứt. Quyền truy cập và thời hạn lưu trữ thuộc [đầu việc dữ liệu cá nhân](../backlog/2026-10-22-du-lieu-cham-dut-truy-cap-luu-tru.md).
- Thay đổi kỹ thuật: thêm migration `0013` (`down` từ chối khi đã có dữ liệu), hai route, bốn routing key và năm biến env `REMINDER_*`. Gateway không đổi.
- Mỗi vòng đọc lại mọi hợp đồng `signed` (`ponytail:` ở `reminder_usecase.go`). Ổn với vài nghìn hợp đồng.

## Kiểm chứng

- Go job-service `-p 1 -cover` xanh trên Postgres dùng một lần, kể cả test broker với RabbitMQ thật (usecase 88,0%); `go vet` sạch.
- notification-service xanh, kể cả test binding với RabbitMQ thật (23 key).
- Vitest 685/685 khi bỏ `NEXT_PUBLIC_PRIVY_APP_ID`; 679/685 khi có biến (đúng 6 test `DashboardView` hỏng sẵn). `tsc`, lint (0 lỗi), build xanh.
- E2E `e2e_job.py` đoạn 24 (24a–24d) chỉ `py_compile` ở session cloud; chờ chạy trên máy dev cùng `go test -race`.

## Việc mở

- Freelancer không bao giờ xác nhận kế hoạch chỉ nhận một lần nhắc cấp 1. Sau đó chỉ còn các mốc milestone, theo đúng spec C4. Muốn thêm leo cấp thì owner quyết.
- Phần D: milestone hiệu lực sau phụ lục phải đi vào bộ nhắc (spec D6).
- Cấp 4 / tranh chấp cho hợp đồng job (spec C6 hoãn).
