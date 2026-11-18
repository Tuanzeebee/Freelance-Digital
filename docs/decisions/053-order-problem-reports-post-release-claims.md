# ADR-053: Báo vấn đề đơn hàng: bằng chứng trong form, khiếu nại sau hoàn tất

- **Trạng thái:** Proposed (18/11/2026), nhánh `feature/order-claims`
- **Thực hiện:** [ADR-038](038-verified-escrow-workflow.md) D8 và `docs/escrow/01_DESIGN.md` §8 (phase P7), chưa từng được code
- **Bổ sung cho:** [ADR-006](006-dispute-violation.md) (Module 06), [ADR-051](051-dispute-notifications-reports-buyer-abuse.md) D6 (form dùng chung)
- **Không thay đổi:** ADR-011 (chỉ `FIAT_QR` là tiền thật), domain và struct EIP-712 của quyết định (trường `amount` đã có), luồng tiền của tranh chấp trong hạn kiểm
- **Spec / plan:** `docs/superpowers/specs/2026-11-17-order-claims-design.md`, `docs/superpowers/plans/2026-11-17-order-claims.md`

## Bối cảnh

- Form khiếu nại không đính kèm được bằng chứng; người mua chỉ nộp được ở trang vụ việc sau khi vụ đã mở.
- Sau "Xác nhận đã nhận", đơn thành `COMPLETED` và nút khiếu nại biến mất. Lỗi chỉ lộ ra khi dùng thật thì người mua không còn đường nào ngoài báo cáo vi phạm.
- Nhãn "Xác nhận đã nhận" không nói rằng bấm là chuyển tiền cho người bán.

## Quyết định

| # | Quyết định |
|---|---|
| D1 | **Khiếu nại sau hoàn tất** `POST /orders/:id/claims {category, reason, requested_amount}`: người mua, đơn `COMPLETED`, rail `FIAT_QR`, trong `POST_RELEASE_CLAIM_DAYS` (mặc định 14) từ `completed_at`, **một lần mỗi đơn** (kể cả claim đã đóng). Trả 201. Lỗi 409: `CLAIM_WINDOW_OVER`, `NO_HOLDBACK` (không còn holdback `HELD`, hoặc bị violation ghim), `ALREADY_CLAIMED`, `INVALID_STATE`. |
| D2 | **Tiền chỉ lấy từ holdback** (10% `seller_net`, giữ 30 ngày). `1 ≤ requested_amount ≤ holdback còn lại`. Không có sổ nợ người bán, không lấy từ quỹ dự phòng: escrow kẹp `min(amount, holdback còn lại)` lúc áp. Người mua **giữ quyền tải**; đơn vẫn `COMPLETED`. Refund lý do mới `post_release_claim`. |
| D3 | Claim mở thì **holdback bị ghim**: `ReleaseDueHoldbacks` bỏ qua, violation không kéo thêm được. Claim đóng sau hạn nhả thì lần chạy sau nhả phần còn lại. |
| D4 | `POST /orders/:id/dispute` trên đơn `COMPLETED` còn hạn claim trả 409 `USE_POST_RELEASE_CLAIM`, để không có hai đường cho cùng một việc (thay đổi so với kịch bản S4 cũ). |
| D5 | **Case `post_release` ở dispute-service**, mở từ event `escrow.claim_opened` (idempotent theo đơn; một vụ mở mỗi đơn gồm cả loại này). `cases.amount` = số người mua xin (số `accept_refund` trả); `cases.max_amount` = holdback lúc mở. Người bán có 72 h như vụ thường; im lặng hoặc phản đối thì vào **thẳng `IN_REVIEW`**: rule tự động R1/R2/R3 và bước ANALYZING không áp, vì người mua đã dùng file và quyết định cần người. |
| D6 | **Số tiền cuối do staff quyết**, `favor_buyer` cần `1 ≤ amount ≤ max_amount`, `favor_seller` là 0. **Luôn four-eyes** bất kể `MODERATOR_MAX_VND`; moderator không quyết được. Chữ ký EIP-712 dùng trường `amount` có sẵn (typed data `?amount=`), người duyệt ký cùng số đề xuất (`proposed_amount`). `dispute.resolved` thêm `amount`. |
| D7 | **Bằng chứng trong form** cho cả hai giai đoạn: ≤ 10 file, ≤ 50 MB/file, đuôi `png jpg jpeg gif webp mp4 webm mov pdf txt log zip`. Web gửi khiếu nại trước, chờ vụ xuất hiện (tối đa 20 s) rồi upload tuần tự bằng luồng evidence có sẵn. File không bao giờ chặn việc mở khiếu nại; tải lỗi thì báo nộp lại ở trang vụ. Server giữ nguyên kiểm MIME thật, ClamAV, mã hoá. |
| D8 | **Một nơi xử lý vấn đề:** trang chi tiết đơn. Nút đổi tên "Xác nhận hoàn tất" và "Báo vấn đề", dòng phụ nói rõ xác nhận là trả tiền và còn N ngày báo lỗi (N từ server, `post_release_claim_days`). Khi `COMPLETED`: khối "Quyền lợi sau mua" (còn N ngày, hoàn tối đa X, "Báo lỗi sau mua"); hết hạn thì chỉ sang Báo cáo vi phạm ở trang tài sản. `CheckoutPanel` bỏ form khiếu nại. |
| D9 | Thông báo dùng event `dispute.*` có sẵn, câu chữ theo `kind` ở web; vẫn chỉ mã vụ và enum (ADR-051 D2). `buyer_history` đếm cả `post_release`; strike khiếu nại ác ý vẫn chỉ cho `order_dispute`. |
| D10 | **Xác nhận hoàn tất phải qua một hộp kiểm tra** (`ConfirmCompletion`, ở trang đơn và trang thanh toán): đọc điều sẽ thay đổi, tick "đã kiểm tra", chờ 3 giây rồi nút mới bật. Hộp nói rõ người mua báo lỗi được **ngay**, trong 14 ngày, nhưng số hoàn khi đó chỉ còn phần Prova đang giữ; đang có vấn đề thì không xác nhận mà nhắn người bán rồi Báo vấn đề, kèm ảnh chụp tin nhắn nếu họ không xử lý. 3 giây chỉ là khoảng dừng để đọc ở web, server không kiểm. |
| D11 | **Trang đơn hàng dùng lời của người dùng cuối.** Dòng đơn có nút chữ "Chi tiết và báo vấn đề" (đơn đang kiểm tra hoặc đã hoàn tất của người mua), "Xem chi tiết" (còn lại) thay cho biểu tượng khiên. Lịch sử và chi tiết tiền đi qua `lib/orderHistory.ts`: mã trạng thái, tác nhân, trạng thái neo không hiện ra; ghi chú nội bộ của hệ thống bị ẩn. Bằng chứng kỹ thuật vẫn ở trang `/verify`. |

## Hệ quả

- Người mua không mất quyền phản ánh vì đã xác nhận sớm; người bán chịu rủi ro tối đa bằng holdback.
- Mã độc hoặc vi phạm bản quyền sau 14 ngày vẫn đi qua báo cáo vi phạm (ADR-006), không đổi.
- Ngoài phạm vi: rail ví treasury (đơn qua `ProvaEscrow` được hỗ trợ từ ADR-054 A19), bù vượt holdback, mục "mong muốn giải quyết" có cấu trúc, ngày hoàn tất của đơn trên console staff (case không mang `completed_at`).
