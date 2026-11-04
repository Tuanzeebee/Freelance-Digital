# Verified Escrow — Checkpoint log

## P0 — Phân tích source — 2026-11-05
**Trạng thái:** Đã duyệt (owner, 05/11/2026: "OK P0", trả lời Q1–Q10; Checkpoint 2B của plan SePay chốt riêng)
**Đã làm:** đọc plan, plan SePay 29/10, ADR-037, HANDOVER escrow/dispute, PROJECT_ROADMAP, code escrow/dispute/asset/contracts; viết [00_GAP_REPORT.md](00_GAP_REPORT.md).
**File thay đổi:** `docs/escrow/00_GAP_REPORT.md`, `docs/escrow/CHECKPOINT_LOG.md` (mới, chưa commit). Không sửa code.
**Test:** không chạy (P0 chỉ đọc).
**Lệch so với plan:** 19 điểm (Gap Report §3.1); đề xuất mở rộng M05/M06 thay vì viết lại; thứ tự phase mới (§5).
**Cần quyết định:** Q1–Q10 (Gap Report §6).
**Rủi ro/ghi chú:** R1 — migration SePay `0008–0011` sẽ bị golang-migrate bỏ qua vì đã có `0012`.

## P1 — Kiểm tra trước khi viết ADR — 2026-11-05

Owner yêu cầu kiểm hai điểm còn mở của P0 trước khi viết ADR-038.

**1. Số lần offer fix tối đa: 1 lần mỗi case (giới hạn do cấu trúc, không có hằng số).**
- `dispute-service/internal/usecase/case_usecase.go` `SellerRespond`: chỉ chạy khi case ở `AWAITING_SELLER`; `offer` chuyển case sang `NEGOTIATING`.
- `internal/usecase/state.go`: `NEGOTIATING` chỉ đi tới `ANALYZING` (buyer từ chối) hoặc `CLOSED` (buyer chấp nhận), không quay lại `AWAITING_SELLER`. Vậy seller chỉ đề nghị sửa được một lần.
- `fix_due_at` phải nằm trong 30 ngày tới (`maxFixDays = 30`). Buyer chấp nhận thì case đóng ngay theo hướng `favor_seller`, **trước khi bản sửa được giao**; hệ thống không kiểm bản sửa có tới hay không. Offer không có upload (khớp Q5).

**2. Staff đã link ví chưa: mới 1/3.**
- DB dev `freelance` (bật tạm `freelance-digital-postgres-1` để đọc, đã tắt lại). Role staff: `ADMIN` 3 tài khoản, `SUPER_ADMIN` 2 (trùng tài khoản), `MODERATOR` 0.
- Chỉ **1/3** tài khoản staff có ví: ví `embedded` (Privy), `is_primary`, đã verify. 2 tài khoản còn lại không có ví.
- Code: gateway đã truyền ví chính của người gọi qua header `X-User-Wallet` (ký HMAC, `packages/go-auth/internal_hmac.go`; claim lấy từ `PrimaryWallet`, `user-service auth_usecase.go:737`). dispute-service đọc được ví người gọi mà không phải gọi service khác.
- Hệ quả: muốn demo four-eyes có ký EIP-712 thì cần **≥ 2 staff có ví**; script demo phải tự tạo.
- dispute-service **chưa có** thư viện secp256k1/keccak. go-ethereum đã có ở user-service (v1.17.0) và blockchain-service (v1.17.6). Thêm vào dispute-service là dependency mới của module này, cần owner duyệt (01_DESIGN O1).

## P1 — Chốt thiết kế — 2026-11-05
**Trạng thái:** Đã duyệt (owner, 05/11/2026: "OK P1", trả lời O1–O6, thêm yêu cầu (a) chờ bản sửa, (b) command_id + lease). 01_DESIGN và ADR-038 sửa thành bản 2 theo các trả lời này; còn mở O4 (chờ 2B), O7 (ví arbiter ở dispute DB), O8 (quá hạn bản sửa → buyer thắng)
**Đã làm:** [01_DESIGN.md](01_DESIGN.md) (bảng đối chiếu tên, state machine giữ nguyên, `EscrowProvider` 2 thao tác + `provider_operations` + executor/reconcile có lease, sandbox + fault, đồng hồ demo, EIP-712 cho quyết định staff, khiếu nại sau hoàn tất 14 ngày ≤ holdback, chốt S3/S9, cảnh báo anchor, giao hàng tối thiểu, migration theo phase, phase P2–P11); [ADR-038](../decisions/038-verified-escrow-workflow.md) (Proposed); backlog `EvidenceAnchor.sol`; ghi chú số migration (R1) trong plan SePay, ADR-037, HANDOVER escrow.
**File thay đổi:** `docs/escrow/01_DESIGN.md`, `docs/decisions/038-verified-escrow-workflow.md`, `docs/backlog/2026-11-05-evidence-anchor-contract.md` (mới); `docs/escrow/CHECKPOINT_LOG.md`, `docs/superpowers/plans/2026-10-29-thanh-toan-vietqr-sepay.md`, `docs/decisions/037-sepay-bank-transfer-provider.md`, `services/escrow-service/HANDOVER.md` (chỉ thêm ghi chú). Không sửa code.
**Test:** không có (phase thiết kế). Bảng `edges` trong `state.go` giữ nguyên, nên `state_test.go` hiện có vẫn là test của bảng chuyển trạng thái.
**Lệch so với plan:** mặc định `ESCROW_PROVIDER=manual` thay vì `sandbox` (01_DESIGN §4.2); endpoint demo dùng tiền tố `/dev/` thay vì `/admin/sandbox/`; không có sổ nợ seller (claim ≤ holdback); S3, S9 định nghĩa lại (§8).
**Cần quyết định:** O1–O6 (01_DESIGN §13). O1 (go-ethereum cho dispute-service) chặn P5; O4 gắn với Checkpoint 2B.
**Rủi ro/ghi chú:** self-review (không subagent) đã sửa một lỗi thiết kế: executor nhả khoá trước khi gọi provider, nên thêm lease 60 s để hai worker không gọi trùng operation. CLAUDE.md chưa thêm dòng ADR-038 (chờ Accepted).
