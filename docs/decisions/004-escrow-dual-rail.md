# ADR-004: Module 05 Escrow & Transactions — thanh toán hai luồng (QR + ví) trên một state machine escrow

- **Trạng thái:** Accepted — CP0 duyệt 2026-09-28; triển khai theo phase (phụ lục cuối file). **Một phần bị thay bởi [ADR-011](011-payment-vietqr-primary-crypto-demo.md) (2026-10-16):** hai rail không còn ngang nhau. Chỉ `FIAT_QR` (VietQR) nhận tiền thật; `ONCHAIN_WALLET` chỉ chạy demo trên Fuji.
- **Người quyết định:** Tuan (owner), đề xuất bởi Claude Code
- **Tham chiếu:**
  - [Spec Module 05](../../services/asset-service/05_ESCROW_TRANSACTIONS.md)
  - [Ke_hoach_thuc_thi_M19_M20_M21_Dual_Rail_Checkout.md](../research/Ke_hoach_thuc_thi_M19_M20_M21_Dual_Rail_Checkout.md)
  - [00_TONG_HOP_RESEARCH_VA_LO_TRINH.md](../research/00_TONG_HOP_RESEARCH_VA_LO_TRINH.md) (§2 thứ tự ưu tiên, §3 D1–D5)
  - [scope-decision.md](../research/scope-decision.md)
  - [ADR-003 — Asset Management v2](003-asset-management-v2.md)

---

## 1. Bối cảnh

Spec 05 mô tả escrow chỉ với VietQR, và tự ghi ở §0 là soạn khi chưa đọc `00_TONG_HOP_RESEARCH_VA_LO_TRINH.md`. Theo thứ tự ưu tiên tài liệu (00 §2: **Ke_hoach > scope-decision > …**), thanh toán hai luồng đã được chốt từ 16/09/2026 (00 §3-D2):

- **`FIAT_QR`**: VietQR gắn với đơn, người dùng phổ thông dùng được mà không cần ví.
- **`ONCHAIN_WALLET`**: MetaMask hoặc ví EVM injected, AVAX native trên Avalanche Fuji, người dùng tự ký giao dịch.

Mỗi đơn dùng đúng một luồng, không trộn, không tự động chuyển luồng. Ngày 28/09 owner xác nhận lại đúng yêu cầu này: người quen ví trả bằng ví, người không quen ví trả bằng QR.

Hiện trạng repo:
- **asset-service (M03, đã đóng):** đã có `price_vnd` và `price_avax_wei`, `sale_status`, outbox `asset.listed / price_changed / delisted` trên exchange `fdasmart.events`, và consumer `payment.completed` → `entitlements` → download. Phase A của Ke_hoach vì vậy đã xong.
- **user-service:** đang chờ `escrow.completed` với payload `{escrow_id, buyer_id, seller_id, asset_id, completed_at}` để mở quyền review.
- **blockchain-service:** chỉ ký attestation và verify receipt cho `AssetRegistry`. Chưa có verifier thanh toán.
- **Chưa có:** job-service, dispute-service (M06), và bất kỳ provider thanh toán thật nào (D1/D2 vẫn mở).

## 2. Quyết định

### 2.1. Owner chốt ngày 28/09

| # | Quyết định |
|---|---|
| U1 | **Rail ví = treasury + state machine off-chain.** Buyer gửi AVAX từ ví của mình tới `PAYMENT_TREASURY_ADDRESS`, với order reference 32 byte trong tx `data`. blockchain-service xác minh transaction và receipt. Sau khi tiền về, đơn ví và đơn QR dùng **chung** state machine, claim window và dispute. Không viết smart contract escrow mới. |
| U2 | **Bỏ luồng Job** (spec §6.2, Phase 4, D3). Repo chưa có job-service nên chưa có ai phát `job.proposal_accepted`. Chỉ làm đơn mua asset. |
| U3 | **Ảnh QR lấy từ VietQR Quick Link** (`img.vietqr.io`). Backend dựng URL từ BIN ngân hàng, STK thu, số tiền và `order_code`, nên không cần thêm thư viện QR ở frontend. |

### 2.2. Chốt ở Phase 0

| # | Quyết định | Lý do |
|---|---|---|
| P1 | Service mới `services/escrow-service`, port **8086**, gồm 2 binary: API và `cmd/escrow-worker`. Ke_hoach gọi service này là "payment-service"; hai tên chỉ cùng một service. | Theo tên module của spec 05. Port 8085 đã thuộc notification-service. |
| P2 | **Không dùng gRPC.** Giá lấy từ offer projection trong escrow-service, dựng bằng cách consume `asset.listed / price_changed / delisted`. Quyền tải file đi qua `payment.completed`, consumer đã có sẵn. Thay cho `GetAsset`, `IssueDownloadURL`, `HasCompletedPurchase` và `OpenDispute` gRPC trong spec §3 và §9. | CLAUDE.md cấm gọi service-to-service; ADR-003 Q6. |
| P3 | **Tiền lưu `NUMERIC(78,0)` kèm cột `currency ∈ {VND, AVAX_WEI}`**, trong Go dùng `math/big`. Một bộ cột tiền dùng cho cả hai rail. Ledger cân theo `(txn_group, currency)`. Cấm float. | Spec §5 chỉ có `BIGINT` VND, mà wei không vừa int64. Dùng chung một bộ cột thì đơn giản hơn tách `amount_vnd / amount_wei`. |
| P4 | **Rút gọn state machine cho đơn asset:** `AWAITING_PAYMENT, CLAIM_WINDOW, DISPUTED, COMPLETED, REFUND_PENDING, REFUNDED, EXPIRED, CANCELLED`. Bỏ `FUNDED / DELIVERED` (với asset, hai bước này xảy ra ngay lúc tiền về), bỏ `IN_PROGRESS / VERIFYING` (thuộc job), bỏ `SETTLING_SPLIT` (xem P12). Timeline vẫn hiện "Đã thanh toán / Đã giao" dựa trên `order_events`. | Không giữ trạng thái chẳng bao giờ dừng lại ở đó. |
| P5 | **Phát `payment.completed` ngay khi tiền về**, theo payload Ke_hoach §10.3, để asset-service cấp quyền tải. **Phát `escrow.completed` khi đơn COMPLETED**, theo contract M02/M03 (`escrow_id = order_id`). Cả hai đi qua transactional outbox trên `fdasmart.events`. | Khớp đúng contract của hai consumer đang có. |
| P6 | **Webhook QR và xác nhận chain dùng chung một hàm match.** Kết quả là một trong: `matched`, `amount_mismatch`, `wrong_sender` (chỉ rail ví), `late_after_expiry`, `duplicate_for_order`, `unmatched`. Mọi kết quả khác `matched` đều không đưa đơn vào CLAIM_WINDOW; nếu tiền đã về thì tạo refund `REQUESTED` về **đúng nguồn** (STK đã trả hoặc ví `from`). | Spec D8 và §6.3; Ke_hoach §9. |
| P7 | **Tiền đến sau khi đơn hết hạn:** nếu offer còn listed và giá không đổi thì chấp nhận, chuyển `EXPIRED → CLAIM_WINDOW` (`late_accept`). Ngược lại thì refund toàn bộ. | Spec D8. Ke_hoach đề xuất MANUAL_REVIEW, nhưng spec 05 cụ thể hơn và có test. |
| P8 | **Refund và payout v1 làm thủ công cho cả hai rail.** VND: admin chuyển khoản ngân hàng. AVAX: admin gửi từ ví treasury bằng MetaMask. Sau đó admin nhập mã giao dịch hoặc tx hash. Không service nào giữ private key của treasury. | Spec D6; Ke_hoach §14. |
| P9 | **`POST /orders` không dùng Idempotency-Key.** Unique partial index "mỗi (buyer, asset) chỉ có một đơn `AWAITING_PAYMENT`" đã bảo đảm idempotent: gửi lại cùng rail trả về đơn cũ, khác rail trả `409 ORDER_OPEN`. Buyer đã có đơn `CLAIM_WINDOW / DISPUTED / COMPLETED` cho asset đó thì trả `409 ALREADY_PURCHASED`. | Ít code hơn mà vẫn an toàn tương đương. |
| P10 | **Hiện chỉ có provider `sandbox`**, là một implementation cụ thể, chưa tách interface. Interface `PaymentProvider` (spec §7.4) sẽ tách khi viết provider thật đầu tiên (VietQR, SePay hoặc Casso, chờ D1/D2). Reconcile sao kê (spec §7.2, test 12) dời theo provider thật, vì sandbox không có lịch sử giao dịch để đối soát. | YAGNI. |
| P11 | **Claim window và phí đều là config**, đồng thời là tham số thí nghiệm của luận văn. `claim_window_policy` được snapshot vào đơn lúc tiền về. `verification_level` đọc từ `asset.listed` nếu có, không có thì `none`. Seed: none 7d, static_checked 5d, functionally_verified 3d; phí 8%; holdback 10% trong 30 ngày; reserve 1% phí; QR hết hạn 15 phút; tham số ví hết hạn 30 phút. | Spec §4.4. Mọi giá trị `[GIẢ ĐỊNH]` đều nằm trong config/seed, không hardcode. D5(b) (seller mới bị holdback cao hơn) để sau. |
| P12 | **Seam dispute tạm thời** trong lúc chưa có M06: buyer gọi `POST /orders/:id/dispute` khi còn trong claim window; admin gọi `POST /admin/orders/:id/resolve` với `favor_buyer` hoặc `favor_seller`. Chưa làm chia tỉ lệ (split). Khi có M06 thì M06 gọi hai seam này. | M06 chưa tồn tại. |
| P13 | **blockchain-service xác minh sự kiện trên chain, không quyết định đơn đã trả hay chưa.** Nó kiểm chain 43113, `to == treasury`, `data == ref`, receipt status và số confirmations (mặc định 3), rồi phát `payment.chain_confirmed {from, value, block, confirmations}` hoặc `payment.chain_rejected {reason}`. escrow-service mới là bên so số tiền và người gửi với snapshot của đơn. Verifier bật độc lập khi có `PAYMENT_TREASURY_ADDRESS` và không dùng private key nào. | Ke_hoach §10.2. |

### 2.3. Các mục của spec 05 bị thay hoặc dời

| Spec 05 | Xử lý |
|---|---|
| §1.1 "chỉ QR" | Đổi thành dual-rail (U1). Nguyên tắc không có số dư và mọi khoản tiền gắn với một đơn **giữ nguyên** cho cả hai rail. |
| §3, §9 gRPC | Thay bằng event và projection (P2). |
| §5 `BIGINT` VND | Thay bằng `NUMERIC(78,0)` + `currency` (P3). |
| §5.1 `order_type / job_id / proposal_id / revision_count / delivery_deadline`, bảng `deliverables`, §6.2, Phase 4, test 13–14 | Bỏ (U2). |
| §4.1 `FUNDED / DELIVERED / IN_PROGRESS / VERIFYING / SETTLING_SPLIT` | Bỏ (P4, P12). |
| §7.2 reconcile, test 12 | Dời theo provider thật (P10). |
| §7.4 interface `PaymentProvider` | Dời theo provider thật (P10). |
| §9 header `Idempotency-Key` cho `POST /orders` | Bỏ (P9). |
| §10 consume `asset.frozen / asset.slashed` (D7) | Dời, vì hiện chưa ai phát hai event này. |
| D5 stake | Thay bằng holdback + reserve (phương án a). Phương án (b) để sau. |

## 3. Hệ quả

**Tích cực**
- Người không dùng ví thanh toán bằng QR mà không phải qua bước kết nối ví nào. Người dùng Web3 tự ký giao dịch, backend không giữ key của họ.
- Sau khi tiền về, hai luồng dùng chung một state machine, một ledger và một bộ test.
- Không phải sửa hay deploy contract. asset-service và user-service giữ nguyên contract event hiện có.

**Tiêu cực / đánh đổi**
- Rail ví không trustless với buyer: tiền nằm trong ví treasury của nền tảng suốt claim window (mô hình D1-b, chỉ trên testnet). Muốn trustless thật thì phải viết contract escrow ở module sau.
- Refund và payout thủ công không mở rộng được, chỉ đủ cho demo và luận văn.
- `verification_level` hiện luôn là `none`, cho tới khi asset-service phát kèm trong event (cần M13).

**Không làm trong module này**
- Luồng Job; chia tỉ lệ dispute; provider thật và reconcile; payout qua API; mainnet hay crypto có giá trị thật; WalletConnect (cần dependency mới).

## Phụ lục — Phase 1 (2026-09-28)

- **pgx viết tay, không dùng sqlc** ở escrow-service. Lý do: mọi cột tiền là `NUMERIC(78,0)`, đi qua ranh giới dưới dạng text (`::text` / `::numeric`) vào `math/big`. Map sang `pgtype.Numeric` của sqlc chỉ thêm lớp chuyển đổi. Mọi query vẫn tham số hoá.
- **Snapshot policy lúc tạo đơn** (claim window, holdback): QR có hạn 15 phút nên khác biệt với "snapshot lúc tiền về" (spec §4.4) chỉ là lý thuyết. Đổi policy vẫn không ảnh hưởng đơn đã tạo (spec test 25).
- **Tài khoản ledger `chain_clearing`** cho AVAX, song song `bank_clearing` cho VND.
- **Outbox có cột `seq BIGSERIAL`**, relay publish theo `seq`. Các dòng ghi trong cùng một transaction có chung `created_at` (vì `NOW()` là thời điểm bắt đầu transaction), nên sắp theo `created_at, id` sẽ ra thứ tự ngẫu nhiên. Integration test đã bắt được lỗi này. asset-service (`LockPendingOutbox`) có cùng lỗi tiềm ẩn khi một transaction ghi nhiều event (vd `asset.updated` + `asset.price_changed`); **chưa sửa** vì module đó đã đóng.
- **Bỏ bảng `processed_messages`**: upsert offer đã idempotent nhờ so `occurred_at`; funding (Phase 2) idempotent nhờ `UNIQUE(provider, provider_txn_id)`.
- **Chia migration:** `refunds` nằm trong 0001 (Phase 2 cần). `payouts / holdbacks / payout_accounts` thêm ở migration Phase 5.
- **escrow-worker chạy ở profile mặc định** của compose (khác asset-worker), vì relay outbox là điều kiện để `payment.completed` / `escrow.completed` tới được asset-service và user-service.
- **Order code:** `FindOrderCodes` trả **mọi** ứng viên hợp lệ. Nối chữ sau khi chuẩn hoá có thể tạo một ứng viên giả qua được checksum (xác suất 1/32), nên bước match chọn ứng viên nào thực sự là một đơn.

## Phụ lục — Phase 2 (2026-09-28)

- **Bảng `escrow.chain_submissions`** (migration 0002): mỗi tx hash chỉ gắn với một đơn (khoá chính là hash), kèm trạng thái xác minh (`PENDING / CONFIRMED / REJECTED` + lý do) để UI hiện được kết quả của tx.
- **`/dev/simulate-payment` giả lập cả hai rail:**
  - QR: dựng và ký webhook sandbox, rồi đi qua đúng đường verify thật.
  - Ví: tổng hợp một `payment.chain_confirmed`, để demo được khi không có MetaMask hoặc AVAX Fuji.
  - Route này tắt khi `APP_ENV=production`.
- **Bỏ `go-ethereum` khỏi escrow-service:** kiểm tra địa chỉ ví bằng regex, không kéo cả dependency nặng vào.
- **go-redis ghim v9.7.3**, cùng phiên bản với asset-service (đã govulncheck sạch).
- **Refactor `queue` của blockchain-service:**
  - Vòng consume nhận một `route` (queue, exchange, keys, handler), nên registrar và verifier thanh toán mỗi bên có queue riêng: `blockchain-service.registrar` trên `asset.events`, `blockchain-service.payments` trên `fdasmart.events`. Hành vi registrar giữ nguyên (E2E p4 16/16).
  - **Không** chuyển `settle` sang DLQ như plan ghi. Handler chỉ trả lỗi retryable khi shutdown hoặc broker lỗi, vì mọi lần xác minh đều kết thúc bằng một outcome được publish. Requeue vì thế là đúng.
- **Retry RPC:** mỗi lời gọi chain thử tối đa 3 lần với backoff lũy thừa. Hết 3 lần thì vòng poll vẫn tiếp tục cho tới `TxTimeout` (30 phút).
- **Webhook sandbox:** header `X-Sandbox-Signature` = `hex(HMAC-SHA256(SANDBOX_WEBHOOK_SECRET, raw body))`. Production từ chối secret mặc định của dev.
- **README E2E:** lệnh deploy AssetRegistry cũ tạo ra `0x0x…` (file `.bin` đã có sẵn `0x`), đã sửa.
- **Test tích hợp dùng chung một DB phải chạy `go test -p 1`**, vì test expiry của package này có thể đụng vào đơn của package khác.

## Phụ lục — Phase 3 (2026-09-28)

- **Hoàn tất (COMPLETED) ghi ledger ngay** từ phần chia tiền đã snapshot khi tạo đơn: `escrow_liability` → `platform_revenue` (phí) + `seller_payable` + `holdback_liability`, và trích `reserve_fund` = `RESERVE_BPS` × phí. Payout và holdback thực tế (bảng, lịch chạy, admin) làm ở Phase 5, lấy từ các tài khoản ledger này.
- **`escrow.completed`** giữ đúng 5 trường user-service yêu cầu (`escrow_id` = order_id, `buyer_id`, `seller_id`, `asset_id`, `completed_at`), thêm `payment_rail`, `currency`, `amount` (chuỗi thập phân) và `job_id: null`.
- **Dispute:** lý do dài 10–2000 ký tự; chỉ người mua mở được, và chỉ trước `claim_window_ends_at`. `favor_buyer` tạo refund `dispute_buyer` về đúng payment đã nạp tiền cho đơn (`match_status` là `matched` hoặc `late_accepted`). Đơn bị refund không bao giờ phát `escrow.completed`, nên không mở quyền review.
- **Worker auto-complete chạy mỗi phút.** Khoá dòng đơn và kiểm lại trạng thái trước khi hoàn tất, nên nhiều worker chạy song song vẫn chỉ hoàn tất mỗi đơn một lần (spec test 21).
- **Chưa làm:** thu hồi quyền tải khi refund. Việc này dời sang Phase 5 cùng `escrow.refunded` (asset-service sẽ đặt `entitlements.revoked_at`).

## Phụ lục — Phase 4 (2026-09-28)

- **Kéo `GET /me/orders` từ Phase 7 lên** (`?role=buyer|seller&asset_id=`, 50 đơn mới nhất, kèm `asset_title` lấy từ offer projection, không trả hướng dẫn thanh toán). Panel checkout cần nó để mở lại đúng đơn đang dở của một asset, và tab "Đơn hàng của tôi" cần nó để liệt kê.
- **Frontend không bao giờ tự coi đơn là đã trả tiền.** Panel chỉ hiện trạng thái escrow-service báo về. Đơn đang chờ tiền hoặc đang xác minh tx thì poll mỗi 2 giây trong phút đầu, sau đó 5 giây. Đơn trong claim window, đang khiếu nại hoặc đang hoàn tiền thì poll mỗi 30 giây. Đơn đã kết thúc thì ngừng poll.
- **Rail ví:** gọi `useWalletGate().ensure()` (link ví + SIWE, để access token mang ví) **trước khi** tạo đơn, rồi `sendTransaction` dùng nguyên tham số server trả về. Ví đang chọn khác `payment.from` thì bị chặn ngay ở client. Tx bị từ chối (`REJECTED`) thì hiện lý do và cho gửi lại.
- **Nút tải xuống:** chủ asset thấy khi asset đã `REGISTERED`. Người mua chỉ thấy qua panel checkout khi đơn ở `CLAIM_WINDOW`, `DISPUTED` hoặc `COMPLETED`. Trước đây mọi người đã đăng nhập đều thấy nút này.
- **`EscrowView` cũ (mock job escrow) giữ nguyên.** Luồng Job đã bị bỏ theo U2. Tab thật là "Đơn hàng của tôi" (`asset-orders`) trong nhóm Chợ tài sản số.
- **Mỗi consumer RabbitMQ có channel riêng** (escrow-service, blockchain-service). Trước đây các consumer dùng chung channel publish, nên khi broker khởi động chậm, việc setup đồng thời trên một channel bị lỗi 503 "unexpected command" và có thể giữ một message unack mãi mãi. Lỗi này được bắt khi chạy thử trên asset-worker: 2 consumer trên `asset-worker.jobs`, 1 message treo, asset kẹt ở `PENDING`. asset-service có cùng lỗi; **chưa sửa** vì module đã đóng.
- **Kiểm thử trên trình duyệt thật:** Chrome headless chạy script `playwright-core` đặt trong scratchpad, không thêm dependency cho repo. `window.ethereum` là một shim EIP-1193 chuyển tiếp mọi request tới Anvil (tài khoản dev đã unlock). Kết quả 19/20 cho cả hai rail, check còn lại là lỗi 400 có sẵn của M01, ghi ở "Hạn chế đã biết".
- **Hạn chế đã biết:**
  - (a) Seller đổi tiêu đề asset đang niêm yết thì `asset.updated` chỉ mang `changed_fields`, nên `asset_title` trong đơn giữ tiêu đề lúc niêm yết. Muốn sửa phải thêm `title` vào payload `asset.updated` ở asset-service.
  - (b) Khách chưa đăng nhập vào trang sẽ gọi `/auth/refresh`, và M01 trả 400 `INVALID_BODY` thay vì 401, gây một dòng lỗi console. Lỗi này có từ trước, không thuộc checkout.

## Phụ lục — Phase 5 (2026-09-28)

- **Step-up 2FA (spec test 23) dùng cơ chế có sẵn của M01, không thêm endpoint.**
  - Access token có claim `amr`: đăng nhập mật khẩu + TOTP thì là `["pwd","otp"]`, còn refresh luôn cấp lại `["pwd"]`. Vì vậy token còn chữ `otp` nghĩa là người dùng đã qua 2FA trong vòng TTL access token (15 phút).
  - Gateway chuyển `amr` xuống service qua header `X-User-AMR`, ký HMAC riêng (`X-User-AMR-Signature` = HMAC(`amr\n<account>\n<amr>\n<ts>`)). Không gộp vào MAC danh tính, nên service build bằng go-auth cũ vẫn verify như trước và chỉ bỏ qua header này (tương thích ngược). Header bị sửa hoặc ký cho account khác thì bị 401.
  - Chỉ chấp nhận `otp`. Recovery code (`rec`) không được đổi tài khoản nhận tiền.
- **Tài khoản nhận tiền:**
  - Mỗi seller có tối đa một tài khoản đang dùng cho mỗi loại: `BANK` (đơn VND) và `EVM` (đơn AVAX).
  - Thay tài khoản thì bản cũ bị soft-delete, để payout đã trả vẫn trỏ đúng tài khoản đã nhận tiền. Xoá tài khoản không cần step-up, vì xoá không chuyển hướng được tiền.
  - STK được niêm phong AES-256-GCM (`ESCROW_DATA_KEY`). API chỉ trả 4 số cuối.
- **`WAITING_ACCOUNT` không lưu thành trạng thái** mà tính lúc đọc: payout `SCHEDULED` chưa có tài khoản thì trả `account: null`, và mark-executed trả 409 `PAYOUT_ACCOUNT_MISSING`. Seller thêm tài khoản sau đó thì payout dùng được ngay, không cần job cập nhật.
- **Bỏ `scheduled_for` / lịch 10:00 (D6).** Admin thực thi thủ công theo hàng đợi, sắp xếp theo thời điểm tạo. Thêm lịch khi có provider API.
- **Bản rõ STK chỉ có ở `GET /admin/{payouts,refunds}/:id/instructions`.** Mỗi lần đọc ghi một dòng vào `escrow.pii_access_log` (append-only). Refund luôn đi về đúng payer của payment nguồn (STK đã niêm phong, hoặc ví đã gửi tiền).
- **Trần refund đặt ở DB:** trigger `refunds_within_payment` khoá dòng payment rồi chặn khi tổng refund (trừ `FAILED`) vượt số tiền payment đó (spec test 15). Mọi đường tạo refund đều đi qua trigger này.
- **Clawback:** `POST /admin/orders/:id/clawback` chỉ áp dụng cho đơn `COMPLETED`.
  - Tiền lấy từ holdback còn giữ trước, phần thiếu lấy từ `reserve_fund`. Ledger: nợ `holdback_liability` + `reserve_fund`, có `buyer_refundable`.
  - Tạo refund `clawback` về payment nguồn. Đơn vẫn `COMPLETED`.
  - Quỹ dự phòng có thể âm; đó là tín hiệu rủi ro cho admin, không bị chặn.
  - Holdback đã `RELEASED` thì không đòi lại từ payout holdback (kể cả khi payout đó chưa trả); ghi `ponytail:` trong code.
- **`escrow.refunded`** chỉ phát khi refund đã được thực thi và gắn với một đơn. Payload có `revokes_purchase`:
  - `true` với `dispute_buyer`;
  - `true` với `clawback` khi tổng tiền đã hoàn đủ số tiền đơn;
  - `false` với refund do chuyển sai số tiền, trùng hay muộn (giao dịch mua hợp lệ vẫn giữ).
  - Quyết định này nằm ở escrow; asset-service chỉ thi hành.
- **asset-service** (module đã đóng, sửa đúng phạm vi plan): migration 0006 thêm `entitlements.revoked_at`; `HasEntitlement` bỏ qua dòng đã revoke; consumer `escrow.refunded` dùng chung queue `asset-service.status` với `payment.completed`, nên thứ tự outbox được giữ. Dòng entitlement giữ lại để audit.
- **Holdback release:** escrow-worker chạy mỗi 5 phút. Khoá dòng order rồi dòng holdback và kiểm lại trước khi nhả, nên nhiều worker song song vẫn chỉ nhả mỗi holdback một lần; `UNIQUE(order_id, kind)` là chốt chặn cuối.
- **Không có private key trong service nào.** Admin gửi AVAX hoàn tiền hoặc trả seller từ ví treasury bằng MetaMask, rồi nhập tx hash. E2E dùng key Anvil #9 (public, không có giá trị) để đóng vai admin.

## Phụ lục — Phase 6 (2026-09-28)

- **Anchor bằng tx data, không viết contract.** Mỗi batch là một giao dịch tự chuyển 0 AVAX từ anchor key tới chính nó, `data` = Merkle root 32 byte. Ai cũng kiểm được bằng `eth_getTransactionByHash` mà không cần ABI; chi phí chỉ là gas của một giao dịch thường.
- **Công thức (cố định, đã ghi trong `GET /orders/:id/proof`):**
  - `event_hash = sha256(prev_event_hash || canonical_json)`, với canonical_json là JSON gọn, key theo thứ tự `order_id, seq, from_status, to_status, actor, evidence_hash, created_at`;
  - lá = `sha256(0x00 || event_hash)`, nút = `sha256(0x01 || trái || phải)`. Tiền tố 0x00/0x01 ngăn một nút trong giả làm lá;
  - nút lẻ cuối tầng được đưa lên nguyên vẹn, không nhân đôi, để `[a b c]` và `[a b c c]` không chung root.
- **Anchor key riêng** (`ANCHOR_PRIVATE_KEY`, nằm ở blockchain-service). Key này không phải treasury, cũng không phải registrar; nó chỉ trả gas nên chỉ cần giữ một số dư nhỏ. Production đọc từ Vault. Để trống thì anchoring tắt; escrow vẫn tạo batch và batch sẽ được anchor khi bật lại.
- **Luồng:** escrow-worker chạy mỗi `ANCHOR_INTERVAL` (mặc định 10 phút, là tham số):
  - lấy `pg_advisory_xact_lock`, gom mọi event chưa có trong batch nào (tối đa 10.000 event mỗi lượt, `ponytail:`), rồi ghi `anchor_batches` + `anchor_leaves` và outbox `anchor.requested` trong cùng một transaction;
  - blockchain-service gửi tx, chờ đủ `ANCHOR_CONFIRMATIONS` (mặc định 3) rồi publish `anchor.confirmed` hoặc `anchor.failed`;
  - escrow chỉ ghi `ANCHORED` khi root trong message khớp root đã lưu.
- **Lỗi anchor không chặn luồng tiền.** Batch lỗi thành `FAILED`; batch `PENDING`/`FAILED` quá `ANCHOR_RETRY_AFTER` (mặc định 15 phút) được request lại (`attempts + 1`).
- **Tx anchor trùng là vô hại.** Message redeliver, hoặc retry trong lúc tx cũ vẫn đang chờ, có thể sinh hai tx cho cùng một root. Chỉ confirmation đầu tiên được ghi; tx thứ hai chỉ tốn thêm gas.
- **Proof công khai, chỉ có hash.** `GET /api/v1/orders/:id/proof` không cần đăng nhập và giới hạn 60 req/phút/IP. Response không có buyer, seller, số tiền hay dữ liệu thanh toán; order_id là UUID ngẫu nhiên. Merkle path được dựng lại từ event hash đang lưu, còn root lấy từ bản ghi lúc tạo batch, nên một event bị sửa trong DB sẽ verify fail. Có hai trường hợp:
  - sửa nội dung event → hash chain gãy;
  - sửa cả `event_hash` → hash chain vẫn khớp, nhưng Merkle root không còn khớp với root đã ghi on-chain.
- **Script kiểm độc lập** `services/escrow-service/scripts/verify_proof.py` chỉ dùng stdlib Python. Script kiểm hash chain và Merkle path, rồi qua RPC do người kiểm tự chọn xác nhận tx đã mined thành công, `data` = root, và `from` = anchor address được công bố. Exit code: 0 = đã verify, 1 = sai, 2 = còn event chưa anchor.
- **Phát hiện lúc E2E (đã sửa):** RPC client của blockchain-service không có timeout. Khi node bị ngắt, một socket keep-alive cũ làm consumer treo vô hạn thay vì fail. Giờ mọi lời gọi RPC qua `http.Client{Timeout: 15s}` (sửa một chỗ, áp dụng cho anchorer, payment verifier và registrar).
- **Dời sang Phase 7:** metric `anchor_lag_seconds` (sẽ làm cùng bộ metrics stdlib).

## Phụ lục — Phase 7 (2026-09-29)

- **Read APIs:**
  - `GET /orders/:id/timeline` (buyer, seller, admin; người khác 404) gồm các event đã hash-chain, kèm `anchor_tx` và các dòng tiền (payment, refund, payout, holdback), **không** có STK, ví hay mã giao dịch.
  - `GET /me/escrow-summary` trả vị thế theo từng currency, tách vai buyer và seller. Tiền là chuỗi thập phân; không có đơn thì trả mảng rỗng, không trả null.
  - `/me/orders` có thêm `?status=`. Chưa phân trang (50 đơn mới nhất, `ponytail:`).
- **`escrow.research_dataset`** (migration 0005, view `security_barrier`, spec test 26):
  - Mỗi đơn đã trả tiền là một dòng. `order_ref` là sha256 của order_id; tiền chia bucket; thời gian làm tròn tới tháng.
  - Biến thí nghiệm: `verification_level`, `claim_window_days`, `holdback_days`, `disputed`, `dispute_outcome`, `hours_to_dispute`, `hours_to_complete`, `completed_by` (buyer xác nhận hay hết window), tiền muộn, số lỗi thanh toán, clawback.
  - Không có buyer/seller/asset id, ví hay order code. Integration test và E2E kiểm cả tên cột lẫn nội dung từng dòng.
  - Chưa có biến "tra soát ngân hàng" vì v1 chưa có dữ liệu chargeback.
- **Metrics (stdlib, copy từ asset-service, thêm `Gauge` + `BeforeScrape`):**
  - API ghi HTTP theo route template và kết quả xử lý queue.
  - escrow-worker phục vụ `:9090/metrics`. Các gauge vận hành (unmatched, anchor lag, batch FAILED, hàng đợi payout/refund và độ tuổi của chúng, holdback/claim window quá hạn, outbox backlog) được **đọc từ DB ở mỗi lần scrape**, nên nhiều replica vẫn báo cùng một số và không lệch nhau.
  - Có dashboard Grafana `escrow.json`. Chưa cấu hình alert rules (Prometheus chưa có `rule_files`); PromQL gợi ý nằm trong RUNBOOK.
- **Bảo mật:** govulncheck bắt được `golang.org/x/text` v0.29 (GO-2026-5970, bị gọi qua pgx) → nâng lên v0.39 (nâng dependency có sẵn, không thêm mới). gosec không có HIGH/MEDIUM.
- **k8s:** manifest thuần giống các module khác (chưa có Helm): `escrow-service` (2 replica), `escrow-worker`, `escrow-config`, và secret mẫu `escrow-secrets` / `blockchain-secrets`. blockchain-service đọc `blockchain-secrets` (optional); treasury key không nằm trong cluster.
- **Dời lại (ghi trong HANDOVER §7):** load test webhook 500/phút, alert rules, Helm, API xử lý payment unmatched, UI cho payout/admin/timeline/summary.
