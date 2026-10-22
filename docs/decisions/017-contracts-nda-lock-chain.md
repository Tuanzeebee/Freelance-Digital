# ADR-017 — Hợp đồng giữa client và freelancer, khoá NDA theo hợp đồng, hash chain neo lên Avalanche (Đợt 2 phần A)

- **Trạng thái:** Accepted (21/10/2026). Owner duyệt phần A ngày 21/10. UAT U36–U42 (HANDOVER job-service mục 9) chưa chạy. Phần B (bảng task) chưa bắt đầu; [plan phần B](../superpowers/plans/2026-10-21-dot2-phan-b-bang-task.md) chờ owner duyệt.
- **Người quyết định:** Tuan (owner); đề xuất bởi Claude Code
- **Spec:** [Đợt 2 design](../superpowers/specs/2026-10-21-dot2-hop-dong-design.md) (D1–D19, §3 phân tích dùng lại code). **Plan:** [Đợt 2 plan](../superpowers/plans/2026-10-21-dot2-hop-dong.md) (T1–T12).
- **Yêu cầu gốc:** "Đợt 2" trong [backlog 19/10](../backlog/2026-10-19-job-workflow-requests.md) (nút Thuê, mục 4B), spec Luồng A §5 (P1) và câu trả lời Q4, Q8, Q9, Q10 của owner ngày 21/10. Ràng buộc: không escrow, không nạp, giữ hay giải ngân tiền.
- **Nhánh:** `feature/contracts-dot2`, tách từ `develop` (`c134bd7`). Chưa push, chưa merge.

## Bối cảnh

Sau Đợt 1, client xem và chọn được ứng viên nhưng không có cách "thuê": không có hợp đồng, nên job không bao giờ đóng vì đã thuê, freelancer được chọn mất quyền đọc job khi nó đóng, và client vẫn đổi NDA được trong lúc hai bên đang thương lượng (mục 4B). Escrow đang chờ làm lại theo NĐ 52/2024 và rail ví chỉ là demo (ADR-011), nên hợp đồng ở đợt này chỉ ghi điều khoản, không đụng tới tiền.

## Quyết định (tóm tắt D1–D19 của spec)

| # | Quyết định |
|---|---|
| D1 | Hợp đồng không có tiền: milestone chỉ là điều khoản (tiêu đề, số tiền VND, hạn, nghiệm thu, số lần sửa). Không `completed` ở Đợt 2. |
| D2 | Trạng thái `draft → sent → signed`; `draft·sent → cancelled` (client), `sent → declined` (freelancer), `signed → cancelled` (bên nào cũng được; từ Đợt 3 thay bằng `signed → terminated`, xem [ADR-019](019-contract-termination-reopen.md)). Client sửa điều khoản khi `sent` thì về `draft`. Mỗi job tối đa một hợp đồng sống (unique index, 409 `CONTRACT_EXISTS`). |
| D3 | Mọi thay đổi nội dung tạo version mới (render lại, SHA-256 mới); chữ ký gắn với `(version, contract_hash)`, version mới làm chữ ký cũ hết hiệu lực. Mỗi version là một hàng chỉ ghi thêm. |
| D4–D5 | Tạo từ đề xuất `submitted`, chưa bị loại, không chờ xác nhận lại; nháp có sẵn một milestone theo giá và số ngày của đề xuất. Luật trường giống nhau ở server và web. |
| D6 | Freelancer chỉ thấy hợp đồng từ lần gửi đầu; người ngoài 404; không IP hay user agent trong response. |
| D7 | Ký cần `sent`, job `open`, đề xuất `submitted`, đủ thông tin pháp lý hai bên, và với job NDA thì freelancer đã ký NDA hiện hành. Đủ hai chữ ký: hợp đồng `signed`, job `closed` (`hired`), các ứng viên còn lại nhận `job.closed`, cùng một transaction. |
| D8–D9 | Đóng hay xoá job huỷ hợp đồng `draft`/`sent` trong cùng transaction. Freelancer được thuê đọc được job đã đóng (có ghi log nếu là job NDA). |
| D10 | Khoá NDA (mục 4B): hợp đồng `sent` thì tạo hay xem trước phiên bản NDA trả 409 `NDA_LOCKED_BY_CONTRACT`; muốn đổi thì đưa hợp đồng về nháp, tạo NDA mới, gửi lại và hai bên ký lại. |
| D11 | Văn bản `contract-v1` có nhãn BẢN DEMO, câu "không thu, giữ hay chi tiền" và dòng "NDA áp dụng: phiên bản N, SHA-256 …"; ghim bằng golden hash. |
| D12 | Sáu sự kiện `job.contract_*` qua outbox; payload chỉ có id, tiêu đề job, version và người nhận. notification-service thêm sáu loại thông báo. |
| D13–D15 | Hash chain chép có chọn lọc từ dispute-service (công thức, Merkle, cơ chế neo; blockchain-service không sửa): dựng lười từ sáu bảng chỉ ghi thêm, gom thành Merkle root, `anchor.requested` qua outbox **không** `mandatory` để không chặn sự kiện job khi thiếu blockchain-service. |
| D16 | `GET /contracts/:id/proof` công khai, `GET /jobs/:id/proof` chỉ chủ job và moderator; proof không có id tài khoản hay PII. Script độc lập `services/job-service/scripts/verify_contract_proof.py` chỉ dùng thư viện chuẩn. |
| D17–D18 | API như HANDOVER mục 4. Web: nút "Thuê" và huy hiệu trên trang ứng viên; màn "Hợp đồng" của cả hai vai thay mockup `ContractsManagementView` (đã xoá); dialog NDA hiện câu khoá; hai câu bắt buộc về demo và luật sư trên mọi màn hợp đồng. |
| D19 | Ngoài phạm vi: escrow và mọi luồng tiền, nghiệm thu và bàn giao, bản ghi quyền, ký EIP-712, sửa milestone sau khi ký, nhiều freelancer một job, PDF/DOCX hợp đồng, xoá thông tin pháp lý sau 3 năm, mobile, email. |

## Hệ quả

- **Dữ liệu mới:** migration `0009_contracts` (sáu bảng, ba bảng chỉ ghi thêm) và `0010_chain` (`chain_events`, `anchor_batches`, `anchor_leaves`); cả hai down từ chối khi đã có dữ liệu.
- **Quy ước cho job-service:** nguyên tắc 35–44 trong HANDOVER.
- **Lần neo đầu trên một DB đã có dữ liệu** gom toàn bộ lịch sử NDA và access log từ trước vào batch đầu tiên (trên stack E2E: 179 sự kiện, một tx).
- **Thông tin pháp lý** (tên, địa chỉ) nằm trong văn bản đã ký và trong bảng chỉ ghi thêm, nên chưa xoá được theo yêu cầu; cần thiết kế riêng trước khi có người dùng thật (NĐ 13/2023).

## Kiểm chứng phần A

Chạy ngày 21/10/2026 trên nhánh `feature/contracts-dot2` (HEAD `e7219b3`; sau bản sửa của review cuối `b326062`, job-service Go và `e2e_job` chạy lại):

- **Go:**
  - job-service: `go vet` sạch; `go test -race -p 1 -cover ./...` xanh, usecase 88.3% (88.2% sau `b326062`). Chạy song song các package trên một DB test dùng chung thì có một lần deadlock ở test append-only có sẵn (`TRUNCATE … CASCADE`, HANDOVER mục 6); package đó chạy riêng thì xanh.
  - api-gateway và notification-service: `go test -race ./...` xanh.
- **Web:** Vitest 530/530 (55 file); `tsc --noEmit` sạch; lint 0 lỗi (9 cảnh báo cũ); `next build` qua.
- **E2E trên `p3e2e`** (job-service, notification-service, api-gateway build lại; migration 0009 và 0010; Anvil tạo lại):
  - `e2e_job` 110/110, trong đó có đoạn mới 21a–21n: proof hợp đồng ANCHORED trên Anvil, `verify_contract_proof.py` VERIFIED. Sau `b326062` (job-service build lại) vẫn 110/110.
  - `e2e_p3` 35/35, `e2e_dispute` 137/137, `e2e_escrow` 80/80.
- **UAT U36–U42:** chưa chạy (cần owner).

## Việc mở

Xem HANDOVER job-service mục 8, phần "Đợt 2 phần A". Phần B (bảng task, backlog mục 8, Q4 và Q8): plan đã viết, chờ owner duyệt rồi mới làm.
