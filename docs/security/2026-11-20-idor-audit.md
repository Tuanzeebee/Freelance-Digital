# Audit IDOR, 20/11/2026 (ADR-057)

**Phạm vi:** mọi route nhận ID từ client (path param) của user, asset, escrow, dispute, job, notification (chat) và billing, tổng 168 route. blockchain-service không có route nào nhận ID. Gateway (`services/api-gateway/internal/proxy/proxy.go`) chỉ xác thực (`RequireAuth`/`OptionalAuth`) và rate limit; quyền sở hữu do từng service kiểm.

**Cách làm:** với mỗi route, đi từ handler → hàm usecase → repository, tìm chỗ so người gọi (`claims.AccountID`/`Viewer`) với chủ tài nguyên, kiểm vai trò, hoặc điều kiện `account_id = $n` trong SQL. Script hỗ trợ dò, mỗi kết quả không rõ ràng đều đọc tay.

**Kết quả:** **không tìm thấy lỗ IDOR.** Một rủi ro thấp được chấp nhận (A1). Không có code nào phải sửa, nên plan không thêm test mới; các test sở hữu hiện có vẫn giữ nguyên.

## Theo service

| Service | Route nhận ID | Kiểm ở đâu | Kết luận |
|---|---|---|---|
| escrow | 24 | `OrderUsecase.Get/Timeline`: buyer, seller hoặc admin, sai thì 404 (`order_usecase.go`). Cancel/SubmitChainTx/Confirm/Dispute/Claim: `lockOwn` hoặc `o.BuyerID != buyer.AccountID` → 404. Payout/refund/clawback/provider-command: `!admin.Admin` → 403. `DeletePayoutAccount(seller, id)` lọc theo seller. Top-up: `w.AccountID != v.AccountID` → 404; preview/confirm công khai dùng token trong body, so token ở `usable`. `/orders/:id/proof`, `/offers/:id/licenses` công khai theo thiết kế, không có dữ liệu người mua | OK |
| asset | 20 | Mọi thao tác ghi (update, delete, upload-complete, register, list/unlist, ảnh) đi qua `ownedAsset(ownerID, id)`. Cart: `RemoveCartItem(buyer_id, asset_id)`. Moderation: `moderator(c)` kiểm role ở handler. Detail/ownership: `visible()` (chủ asset hoặc đã list). Download: token Redis gắn account, `IssueDownload` kiểm chủ hoặc entitlement | OK, xem A1 |
| user | 22 | `/admin/rbac/*`: `RequirePermission(ADMIN_VIEW_ALL)`. `/admin/kyc/*`: `KYC_REVIEW_ALL`. `/admin/skills/*`: `SKILL_CATALOG_MANAGE_ALL`. Ban/unban: `ADMIN_BAN_USER_ALL`, không tự khoá chính mình. Dashboard admin dùng chung cho mọi admin theo thiết kế (ADR-036 D10). Ví: `wallet.AccountID != accountID` → 404. KYC challenge: `ownChallenge`. Hồ sơ public: ẩn hồ sơ private với người khác | OK |
| billing | 10 | Invoice/generation: SQL `WHERE id = $1 AND account_id = $2`; refresh: `LockInvoice(acct, id)`. Admin: group `requireAdmin`, plan/AI action thêm `requireSuperAdmin` | OK |
| notification | 16 | Chat: mọi query repository có `first_user=$1 OR second_user=$1` (người gọi) hoặc đi qua `ChatPeer(self, id)`. Đính kèm: thêm `UploaderID != self` → 404 khi complete. Cuộc gọi: chỉ thành viên. Thông báo: `WHERE id = $1 AND recipient_id = $2` | OK |
| dispute | 26 | Case: `roleFor`/`lockForViewer` cho bên mua, bên bán, staff; người ngoài → 404. Staff: phải là người được phân công, duyệt chữ ký cần người khác người đề xuất. Buyer abuse, ví trọng tài: chỉ admin (`onWallet`: `!v.Admin` → 403). Proof công khai theo thiết kế (chỉ hash) | OK |
| job | 50 | Job: `ClientID != v.AccountID` cho publish/update/delete/reopen. Đọc job bảo mật qua `readable`/`readAccess` (NDA, ADR-012). Proposal, invitation, contracts of job: chủ job. Hợp đồng và bàn giao: `contractRole` (client/freelancer) hoặc `progressWriter`, người ngoài → 404. Moderation: `isModerator`. `/contracts/:id/proof` công khai (chỉ hash) | OK |

## Rủi ro được chấp nhận

**A1. Ảnh asset chưa list vẫn tải được nếu biết cả hai UUID.** `GET /assets/:id/images/:img/:size` (`asset-service/internal/usecase/image_usecase.go`, `Bytes`) chỉ kiểm ảnh đã duyệt và asset chưa bị xoá, không kiểm asset đang list. Comment ghi "of a live asset" nhưng code không kiểm trạng thái list.
- Vì sao chấp nhận: thẻ `<img>` không gửi token, nên chặn theo chủ asset sẽ làm chủ asset không xem được ảnh bản nháp của mình. Muốn tải ảnh phải biết asset id và image id (đều là UUIDv4, không đoán được). Ảnh là ảnh minh hoạ đã qua kiểm duyệt, không phải file bán.
- Nếu cần chặt hơn: URL ảnh ký có hạn (giống download token) cho asset chưa list.

## Ngoài phạm vi audit này

Route danh sách "của tôi" (`/me/...`) không nhận ID, đã lọc theo người gọi. Route nội bộ `/internal/*` bị gateway chặn hoàn toàn (`proxy.go:115`).
