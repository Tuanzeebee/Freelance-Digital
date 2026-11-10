# 02 — Workflow nghiệp vụ

> Cập nhật vòng 4 (09/11/2026): D25–D28, D2c [PO ✔]; Phase 1 phê duyệt có điều kiện, tự nghiệm thu vẫn khoá với `contract-v1`. Nhãn: **[PO ✔]** · **[KT]** · **[LS]** · **[MỞ]** (định nghĩa ở `08`). **Chưa triển khai.**
> Quyết định nằm ở `08`; tài liệu này chỉ mô tả luồng.

## 1. Phương án: Hybrid [PO ✔]

| | PA1 Bàn giao chính thức | PA2 Theo tiến độ | **PA3 Hybrid (chọn)** |
|---|---|---|---|
| Điểm "xong" có bằng chứng | Có | Không | Có |
| Bằng chứng quá trình | Không | Có | Có |
| Công sức còn lại | Bàn giao + nghiệm thu | ~0 (đã có, ADR-020) | PA1 + link cho tiến độ (Phase 4, O6) |

## 2. Vai trò

| Vai | Được làm |
|---|---|
| Freelancer | Báo cáo tiến độ (đã có); tải file bàn giao; nộp; nộp lại sau khi bị yêu cầu sửa |
| Client | Xem, tải; Accept; Request Revision (có lý do, trong số lượt đã ký); Terminate (đã có) |
| Moderator | Chỉ đọc; **mỗi lần tải phải chọn mã lý do**, `other` phải mô tả; có audit log (D6, D6b [PO ✔]) |
| Hệ thống | Nhắc; tự nghiệm thu (**chỉ** hợp đồng có điều khoản, O2/X1); chuyển hợp đồng `completed` |

## 3. Hai loại hợp đồng theo căn cứ tự nghiệm thu (O2, X1 [PO ✔] [LS])

| | **Có** điều khoản tự nghiệm thu hợp lệ | **Không** có điều khoản (mọi hợp đồng `contract-v1` hiện nay) |
|---|---|---|
| Hạn nghiệm thu | **Tuyệt đối** (D1): từ `review_due_at`, client không Accept / Request Revision (409 `REVIEW_WINDOW_CLOSED`) | Mốc nhắc, **không** khoá client |
| Hết hạn | Worker ghi `AUTO_ACCEPTED` | Không tự nghiệm thu; nhắc hai bên (D24 [PO ✔]); nhãn "Quá hạn nghiệm thu" |
| Nhắc trước 24 giờ | Client, một lần (D3) | Client, một lần (cùng cơ chế) |
| Terminate khi đã quá hạn | Ghi `AUTO_ACCEPTED` trước rồi mới chấm dứt (D2b) | Không tạo `AUTO_ACCEPTED` (D2b) |
| Bật cho hợp đồng thật | Khi luật sư đã duyệt nội dung điều khoản | — |

Hiện **chưa có** mẫu hợp đồng nào có điều khoản, nên trong thực tế mọi hợp đồng đi theo cột phải cho tới khi có mẫu mới.

`review_due_at` = cuối ngày giờ VN của (ngày nộp + `review_days`), lưu UTC (D23, định nghĩa ở `08` §4).

## 4. Single Delivery (O1 [PO ✔])

- Hợp đồng có đúng 1 milestone. Chip "Bàn giao một lần / Theo milestone" ở trình soạn; chọn "Một lần" khi có hơn 1 milestone thì hỏi lại, giữ milestone 1.
- Chế độ suy ra từ số milestone [KT].
- Sau khi ký, cấu trúc milestone bị khoá bằng invariant DB (D10 [PO ✔]).

## 5. Freelancer

```
Hợp đồng signed
 ├─ (trong lúc làm) Cập nhật tiến độ: ghi chú, ngày dự kiến [+ ≤3 link, Phase 4]
 └─ Tab "Bàn giao" → milestone đang Open hoặc Revision requested
      1. Tải file: PDF, PNG, JPG/JPEG, WebP, DOCX
         - KHÔNG nhận .zip (D22); MP4/PSD/FIG/AI chỉ qua link (O5)
         - ảnh ≤ 5 MB và ≤ 4096 px (D26 [PO ✔]; UI báo trước khi upload, gợi ý xuất PDF hoặc dùng link); ảnh phải qua kiểm duyệt (D4)
         - trạng thái từng file: Đang quét / Đang kiểm duyệt ảnh / Sẵn sàng / Bị từ chối
      2. Thêm link https (khuyến khích link commit SHA / version ID, D19)
      3. Mô tả công việc đã làm (kèm câu D20 "nội dung tạm thời, chờ rà soát pháp lý")
      4. "Nộp": tắt khi còn file đang quét hoặc ảnh chưa approved
          → version n, milestone In review, client nhận thông báo
          → nộp sau due_date: nhãn "Nộp trễ", không chặn (D11)
      5a. Client Accept → Accepted
      5b. Client Request revision → Revision requested → quay lại bước 1, version n+1 (tối đa max_revisions + 1, D12)
      5c. Hết hạn (chỉ hợp đồng có điều khoản) → Auto accepted (freelancer nhận thông báo)
```

- Lần nộp đã gửi **không sửa, không rút** (D14).
- Ai-service kiểm duyệt ảnh lỗi thì ảnh ở "Đang kiểm duyệt" tới khi có kết quả; **không** tự cho qua (D4). Freelancer có thể xoá ảnh hoặc chờ.

## 6. Client

```
Thông báo "Freelancer đã nộp milestone k (v n)"
 → Tab "Bàn giao": mô tả, link (hiện host + cảnh báo nội dung link có thể đổi), tải file (mỗi lần tải có log)
 → 24 giờ trước hạn: nhắc
 ├─ "Nghiệm thu" → xác nhận "không hoàn tác" → ACCEPTED
 ├─ "Yêu cầu sửa (còn k lần)" → lý do → REVISION_REQUESTED; hết lượt → chỉ Accept hoặc Terminate (O4)
 └─ tới review_due_at:
      có điều khoản   → nút tắt, AUTO_ACCEPTED (hai bên nhận thông báo)
      không điều khoản → nút vẫn bật, nhãn "Quá hạn nghiệm thu", hai bên được nhắc
```

Không có Reject (O3).

## 7. ACCEPTED vs AUTO_ACCEPTED

| | ACCEPTED | AUTO_ACCEPTED |
|---|---|---|
| Ai | Client | Hệ thống (worker, hoặc catch-up khi Terminate) |
| Khi nào | Version mới nhất In review; còn hạn, **hoặc** hợp đồng không có điều khoản | Chỉ hợp đồng có điều khoản; `now ≥ review_due_at` |
| Ghi | `decision='accepted'`, `account_id` = client | `decision='auto_accepted'`, `account_id` NULL |
| Thông báo | Freelancer | **Hai bên** (D3) |
| Sự kiện | `job.delivery_accepted`, `auto:false`, `schema_version` 2 | `job.delivery_accepted`, `auto:true`, `schema_version` 2 |
| Nhãn | "Đã nghiệm thu" | "Tự nghiệm thu (hết hạn N ngày)" |

**Cả hai đều không chuyển tiền và không tự kích hoạt giải ngân** (D8). Theo `contract-v1.txt:45,48`, quyền chỉ chuyển khi "nghiệm thu **và thanh toán**". Câu chữ trên UI cần luật sư xác nhận [LS].

## 8. Revision

- Mỗi yêu cầu sửa trừ 1 lượt của milestone đó. `max_revisions = 0` → chỉ Accept hoặc Terminate.
- Lượt đã dùng không hoàn lại.
- Version tối đa `max_revisions + 1` (D12).

## 9. Hoàn tất

- Milestone đã nghiệm thu nhưng còn milestone khác: hợp đồng vẫn `signed`.
- Mọi milestone ACCEPTED hoặc AUTO_ACCEPTED: `completed` trong cùng transaction, phát `job.contract_completed` (`schema_version` 2) tới hai bên, nhãn "Hoàn tất" (D18). Job giữ `closed`/`hired`.
- Sau `completed`:
  - bảng task chỉ đọc; tiến độ, Terminate trả 409;
  - freelancer vẫn đọc brief (sửa `HiredOn`);
  - hai bên vẫn tải file tới hết hạn lưu.

## 10. Termination

- Cho phép khi có lần nộp In review (O7). Lần nộp, file, quyết định giữ nguyên làm bằng chứng; milestone đã Accepted/Auto accepted giữ nguyên.
- **Hợp đồng có điều khoản, lần nộp đã quá hạn mà chưa có quyết định:** trong cùng transaction, ghi `AUTO_ACCEPTED` trước rồi mới chấm dứt (D2b).
  - Nếu việc này làm mọi milestone accepted thì hợp đồng thành `completed` và không chấm dứt; người gọi nhận 409 `CONTRACT_COMPLETED` (D2c [PO ✔]).
- **Hợp đồng không có điều khoản:** chấm dứt ngay, không tạo `AUTO_ACCEPTED`.
- Lần nộp còn In review lúc chấm dứt: "Chấm dứt khi đang chờ nghiệm thu". Sau đó mọi thao tác nộp/nghiệm thu/sửa trả 409; worker no-op (D2).
- **Sau Terminate, cả hai bên vẫn tải được bằng chứng** tới khi purge (D5); quyền theo vai trong hợp đồng, không theo quyền đọc job.
- Không có Escrow hay Dispute cho hợp đồng job, nên chấm dứt không chạm tiền.

## 11. Nhiều milestone

Độc lập, nộp theo thứ tự nào cũng được (O10). **Không** làm dependency trong đợt này (D9 [PO ✔]).

## 12. Retention từ góc người dùng (D13 [PO ✔])

| Đối tượng | Hạn | Sau khi hết hạn |
|---|---|---|
| File đã tải lên nhưng chưa nộp | 30 ngày kể từ upload thành công | Bị xoá |
| File đã nộp | 12 tháng từ khi hợp đồng kết thúc | Tải trả **410 `FILE_EXPIRED`**; tên, dung lượng, hash vẫn hiện để kiểm chứng |
| Hợp đồng đang giữ vì tranh chấp | Không xoá (D21 [MỞ]) | — |
