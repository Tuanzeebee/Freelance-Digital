# ADR-038: Verified Escrow Workflow — mở rộng M05/M06 cho demo escrow kiểm chứng được

**ADR này không cho phép nhận hay giữ tiền thật.** SePay (Test mode) và `SandboxEscrowProvider` chỉ dùng cho demo. Production cần một provider có giấy phép giữ tiền; khi có provider đó thì phải xem lại thao tác `Hold` (D3). Điều kiện của [ADR-011](011-payment-vietqr-primary-crypto-demo.md) §3 và [ADR-037](037-sepay-bank-transfer-provider.md) giữ nguyên.

- **Trạng thái:** Proposed (2026-11-05)
- **Người quyết định:** Tuan (owner). Q1–Q10 trả lời ngày 05/11/2026 sau P0; O1–O6 và yêu cầu (a), (b) cùng ngày sau P1; O7, O8 và sửa (a) cùng ngày sau P2; O9, O10 và yêu cầu P4 cùng ngày sau P3.
- **Bổ sung cho:** [ADR-004](004-escrow-dual-rail.md) (escrow dual-rail), [ADR-006](006-dispute-violation.md) (dispute), [ADR-037](037-sepay-bank-transfer-provider.md) (SePay). Không thay thế ADR nào.
- **Tham chiếu:**
  - Plan gốc: [ESCROW_VERIFIED_WORKFLOW_PLAN.md](../../ESCROW_VERIFIED_WORKFLOW_PLAN.md)
  - Phân tích: [00_GAP_REPORT.md](../escrow/00_GAP_REPORT.md) · Thiết kế chi tiết: [01_DESIGN.md](../escrow/01_DESIGN.md) · Nhật ký: [CHECKPOINT_LOG.md](../escrow/CHECKPOINT_LOG.md)
  - [HANDOVER escrow](../../services/escrow-service/HANDOVER.md), [HANDOVER dispute](../../services/dispute-service/HANDOVER.md), [ADR-010 §3.7](010-independent-login-privy-wallet.md) (mô hình A/B/C)

---

## 1. Bối cảnh

Owner cần cho hội đồng capstone thấy một luồng mua source code có escrow mô phỏng, tranh chấp, hoàn tiền, giải ngân an toàn và bằng chứng toàn vẹn neo trên Avalanche, mà không xử lý tiền thật. Plan gốc được viết như một hệ thống mới. Gap Report (P0) cho thấy khoảng 60–70% đã có trong M05/M06 dưới tên khác, và một số đề xuất của plan phá các nguyên tắc đã chốt (tiền `int64`, anchor chặn giải ngân, lưu payload webhook chưa xác thực, hash chain toàn cục).

Thực tế pháp lý không đổi: tiền QR (kể cả tiền ảo của SePay Test mode) về STK của Prova, tức mô hình C. `EscrowProvider` trong ADR này là chỗ nối để sau này thay bằng một bên có giấy phép (mô hình A), không phải tuyên bố rằng Prova đã không giữ tiền.

## 2. Quyết định

| # | Quyết định | Lý do |
|---|---|---|
| D1 | **Mở rộng M05/M06, không viết lại.** Giữ 8 trạng thái đơn, `transition()`, hash chain SHA-256 theo đơn, Merkle tách miền, ledger `NUMERIC(78,0)` + `*big.Int`, tên API hiện có. Tên trong plan chỉ dùng trong tài liệu, đối chiếu ở 01_DESIGN §2 | Đổi tên kéo theo sửa web, view `admin_read`/`research_dataset`, contract event với dispute/asset và ~220 check E2E; không thêm giá trị kiểm chứng nào |
| D2 | Workflow chỉ áp cho `FIAT_QR`; rail ví AVAX giữ nguyên, ngoài phạm vi | ADR-011: crypto chỉ là demo Fuji |
| D3 | `EscrowProvider` có 2 thao tác: `Execute(cmd)` (payout hoặc refund, idempotent theo `command_id`) và `Lookup(command_id)`. **Không có `Hold`**: với SePay/sandbox, "giữ tiền" chỉ là bút toán ledger khi `Fund()`. Khi có provider giữ tiền được cấp phép, thêm `Hold` và xem lại D4 | Plan gốc có 5 thao tác; 3 thao tác tiền ra chỉ khác loại |
| D4 | `ESCROW_PROVIDER = manual` (mặc định, hành vi hiện tại) \| `sandbox` (chỉ `APP_ENV` development/test; production hay env khác thì **service từ chối khởi động**) \| `licensed` (stub, trả `ErrProviderNotConfigured`). Khác `manual` thì `mark-executed` của admin trả 409. Mọi route `/dev/*` có test trả 404 ngoài development/test | Sandbox đánh dấu đã trả mà không chuyển tiền; mặc định sandbox có thể báo sai ở môi trường quên cấu hình |
| D5 | Bảng `provider_commands`: idempotency key = `command_id` sinh một lần, gửi kèm mọi lệnh và mọi lần hỏi; tối đa một command chưa `FAILED` cho mỗi payout/refund. Executor nhận lệnh với lease 60 s, gọi provider với timeout 30 s (config từ chối nếu timeout ≥ lease). Lệnh hết lease hoặc không rõ kết quả chuyển `UNKNOWN` cho reconcile (`Lookup`), **executor không gửi lại**; chỉ khi provider trả "chưa nhận" thì reconcile mới đưa về gửi lại cùng `command_id`. Lỗi máy không tự hết được (reject, licensed "chưa cấu hình", vượt số lần) → `NEEDS_ADMIN`: dừng, không retry, không đánh dấu đã trả. `FAILED` chỉ do admin resolve, kèm lý do + mã tham chiếu chuyển khoản, người resolve khác người tạo lệnh, ghi hash chain. Sandbox chặn `command_id` dùng lại theo dấu vân tay (loại, đơn, số tiền, tiền tệ, người nhận). Executor chỉ làm payout cho tới khi chốt Checkpoint 2B | Không bao giờ chuyển hai lần (S5); không vòng lặp tạo lệnh khi lỗi vĩnh viễn |
| D6 | Fault injection và đồng hồ demo là `POST /dev/faults`, `POST /dev/clock` của escrow-service, cùng allow-list `APP_ENV` với `/dev/simulate-payment` (ADR-037 D8); trạng thái lưu DB vì service và worker là hai process. dispute-service không tua giờ, dùng env thời hạn ngắn ở stack demo | Không lọt ra staging/production |
| D7 | Quyết định dispute của staff (decide, approve, appeal) có chữ ký EIP-712: domain `Prova dispute-service`/`1`/chainId 43113 (không có contract nên tên service thay `verifyingContract`); struct ký trên case id, hành động, kết quả, số tiền, tiền tệ, hash bằng chứng, nonce, deadline. Role staff vẫn kiểm từ auth context của gateway trước; địa chỉ khôi phục phải là ví đang hiệu lực của người gọi trong `dispute.arbiter_wallets`. Staff đăng ký ví bằng chữ ký EIP-712 trên **domain riêng** `Prova arbiter-registration` (có nonce, deadline), một admin **khác** duyệt; ví có `valid_from`/`revoked_at`, bảng không xoá. Quyết định cũ verify theo ví còn hiệu lực lúc ký (`decided_at`), nên thu hồi ví sau này không làm hỏng quyết định cũ. `X-User-Wallet` không thay được chữ ký. Thư viện: go-ethereum `v1.17.6`, cùng version với blockchain-service (module anchor). Bật bằng `DISPUTE_DECISION_SIGNATURE=required` | Quyết định kiểm chứng được và được neo cùng case events; arbiter = staff hiện có, không thêm role; dispute-service không đọc DB của user-service |
| D8 | Khiếu nại sau hoàn tất: trong 14 ngày từ khi hoàn tất, 1 lần/đơn, đi qua case `post_release` của dispute-service. Số buyer nhập chỉ là yêu cầu; số cuối do staff quyết, luôn hai người duyệt, 0 ≤ số tiền ≤ holdback còn lại. Thắng thì clawback từ holdback + refund, buyer giữ quyền tải | Không cần sổ nợ seller vì không vượt holdback |
| D9 | Buyer chấp nhận offer fix thì case **không đóng** mà sang `AWAITING_FIX` (đơn giữ `DISPUTED`, tiền vẫn giữ). Bản sửa = asset con (`parent_asset_id`) qua `NEW_VERSION`, seller ký `contentHash` mới trên `AssetRegistry`. "Nộp" = upload asset con **và** ký hash, theo giờ DB lúc API nhận; ân hạn 24h chỉ khi phần đang chờ lúc hạn là của hệ thống (detection, tx chờ xác nhận, R1), hết ân hạn mà hệ thống chưa xong thì chuyển staff chứ không áp R8; job đọc lại DB trước khi áp R8; nhắc seller 24h trước hạn bằng event outbox + đếm ngược trên web. Bản sửa trượt R1 = chưa giao, nộp lại nếu còn hạn. Qua R1 → buyer có **3 ngày kiểm** bằng xem chỉ đọc: đồng ý hoặc hết hạn (R9) → `favor_seller`; từ chối → staff, luôn hai người duyệt, cả hai ký EIP-712; không có offer fix lần 2. Quá hạn không có bản hợp lệ → `favor_buyer` tự động (R8), ghi hash chain, đi qua appeal window nên seller appeal được, hoàn tiền qua executor. S9 = bản lưu trên server khác `contentHash` đã ký của bản đã mua → không cấp quyền; khiếu nại thì R1 quyết | Không đóng case dựa trên lời hứa; R1 chỉ chứng minh file nguyên vẹn, không chứng minh đã sửa lỗi, nên buyer phải được kiểm; bỏ mâu thuẫn S3/S9 của plan vì mỗi bản có hash ký riêng |
| D10 | Không anchor-before-release (HANDOVER escrow nguyên tắc 7 giữ nguyên). Thêm cảnh báo Prometheus khi anchor lag > 30 phút. `EvidenceAnchor.sol` vào backlog; anchor giữ self-transfer `data=root` | Lỗi chain không được chặn tiền; contract mới cần audit |
| D11 | Giao hàng tối thiểu. **Lõi xem chỉ đọc** (`entitlements.stage`, endpoint inspect cho code + PDF, log truy cập có % đã xem làm bằng chứng dispute, giới hạn số file/dòng) làm ở P6 vì D9 cần, không cắt được; watermark và UI xem ở P11. **Hạn chế: xem chỉ đọc vẫn copy được** (chụp màn hình, chép tay, đọc lưu lượng mạng); inspect, watermark và log chỉ răn đe và để lại bằng chứng. Phần còn lại (phase cuối, cắt được): `DELIVERY_MODE=inspect_then_download` cho buyer xem code (text) và slide (PDF) chỉ đọc có watermark trong window, tải sau `escrow.completed`. `.pptx` chỉ đếm slide (`ppt/slides/slideN.xml`) để so với số trang PDF cùng tên, lệch thì cảnh báo buyer; render pptx trên server ở backlog. Mặc định `immediate` | Thay đổi sản phẩm lớn ở M03; giữ đường lui |
| D12 | Số migration mới = số lớn nhất của service + 1 lúc tạo. Không dùng các số `0008–0011` mà plan SePay giữ chỗ cho escrow | golang-migrate không áp version nhỏ hơn version hiện tại (escrow đã ở `0012`) |

## 3. Hệ quả

- Không có trạng thái đơn mới; trạng thái giải ngân nằm ở `provider_operations`, trạng thái khiếu nại sau hoàn tất ở `post_release_claims`.
- Thêm migration ở escrow (commands/sandbox, dev clock, claim), dispute (ví arbiter, chữ ký, nonce, `AWAITING_FIX`/`FIX_SUBMITTED`/`FIX_REVIEW`, kind `post_release`), asset (`entitlements.stage`, event `asset.version_submitted/registered/rejected` cho D9).
- Event nhắc `dispute.fix_due_soon`, `dispute.fix_not_accepted` phát qua outbox; notification-service nhận chúng ở backlog (hiện chỉ nhận event của job-service).
- dispute-service thêm dependency go-ethereum `v1.17.6` (owner duyệt O1, chỉ dùng package `crypto`).
- Demo four-eyes có chữ ký cần ít nhất 2 staff có ví; DB dev hiện chỉ 1/3 staff có ví.
- Khi chốt Checkpoint 2B của plan SePay, Phần 4 (S2) giữ bước duyệt hai người, còn bước thực thi refund chuyển sang executor (D5) nếu owner đồng ý.
- REPORT_NOTES phải nói rõ: đã hiện thực và kiểm thử trên tiền ảo; giữ tiền thật cần đối tác được cấp phép; Merkle proof chỉ chứng minh dữ liệu không bị sửa sau thời điểm neo; watermark và thu hồi quyền không ngăn được sao chép những gì đã xem.

## 4. Kết quả thực hiện

Thiết kế duyệt ở P1 (05/11/2026). Phase P2–P12 và tiêu chí qua ở [01_DESIGN.md §13](../escrow/01_DESIGN.md). Tiến độ ghi ở [CHECKPOINT_LOG.md](../escrow/CHECKPOINT_LOG.md).
