# ADR-054: Crypto Wallet Sandbox — trả bằng ví testnet qua ProvaEscrow, nạp token qua QR

- **Trạng thái:** Proposed (2026-11-18)
- **Người quyết định:** Tuan (owner)
- **Sửa một phần:** [ADR-011](011-payment-vietqr-primary-crypto-demo.md) D4. ADR-011 không bị sửa trực tiếp.
- **Tham chiếu:** [Kiểm chứng pháp lý thanh toán bằng tiền ví](../rules%20and%20regulations/), [spec](../superpowers/specs/2026-11-17-crypto-wallet-sandbox-design.md), [plan](../superpowers/plans/2026-11-18-crypto-wallet-sandbox.md), [HANDOVER escrow](../../services/escrow-service/HANDOVER.md)

**ADR này không cho phép nhận hay trả tiền thật, kể cả crypto mainnet.**

## 1. Bối cảnh

Giảng viên muốn thấy trọn một luồng thanh toán Web3. ADR-011 đã cấm crypto thật: dùng tiền mã hoá để thanh toán bị cấm (NĐ 52/2024 Đ8 k6, phạt theo NĐ 340/2025 Đ30 k6 điểm d), và cung cấp dịch vụ tài sản mã hoá cần giấy phép của Bộ Tài chính (NQ 05/2025, phạt theo NĐ 284/2026 Đ7 k4).

Luật chưa có vùng an toàn riêng cho token testnet. Điều quyết định là bản chất giao dịch, nguồn tiền và việc có trao đổi giá trị thực hay không, không phải nhãn "sandbox". Đây là ghi chú kỹ thuật, không phải tư vấn pháp lý.

Rail ví hiện có gửi AVAX Fuji vào một EOA treasury. Glossary định nghĩa Escrow là smart contract, nhưng repo chưa có contract escrow.

## 2. Quyết định

| # | Quyết định |
|---|---|
| D1 | **Chỉ testnet.** Fuji 43113, Sepolia 11155111; 31337 chỉ cho local/E2E. `config.Load` từ chối chain khác; constructor của `ProvaEscrow` revert với chain lạ. |
| D2 | **Không nhận VND thật để đổi token.** QR nạp là URL tới trang Sandbox Bank của Prova, không phải VietQR, nên app ngân hàng thật không trả được. |
| D3 | **Không tỉ giá, không quy đổi, không rút token ra tiền.** Giá testnet do seller nhập tay. |
| D4 | **Thay ADR-011 D4:** rail `evm_escrow` và nạp token chỉ mở cho tài khoản có role `SANDBOX` do admin cấp; đơn hàng cần cả buyer lẫn seller đều sandbox. Asset của seller sandbox bị ẩn khỏi danh sách công khai và không mua được bằng rail tiền thật. |
| D5 | **Công tắc tổng** `CRYPTO_SANDBOX_ENABLED`, mặc định tắt. Khi tắt, blockchain-service từ chối khởi động nếu vẫn có key quote/relayer/faucet. |
| D6 | **Đơn trả qua contract `ProvaEscrow`** (`payment_method=evm_escrow`, rail vẫn là `ONCHAIN_WALLET`, đánh dấu bằng `escrow.contract_orders`). State machine, ledger và hash chain của M05 giữ nguyên. Rail treasury cũ giữ code. |
| D7 | **escrow-service không giữ key nào.** blockchain-service giữ ba key testnet, tách vai trò: `QUOTE_SIGNER_PRIVATE_KEY`, `RELAYER_PRIVATE_KEY` (role `ARBITER`), `FAUCET_PRIVATE_KEY`. Ở prod các key nằm trong Vault. |
| D8 | **Giao tiếp chỉ qua RabbitMQ:** `escrow.quote_requested/signed`, `payment.escrow_lookup/funded`, `chain.command/command_result`. Trạng thái nạp tiền của đơn đọc từ `deals(orderRef)` tại block đã đủ confirmations. |
| D9 | **Nhãn** `Demo · testnet, không có giá trị` trên mọi màn hình của module. |

**Câu diễn đạt về quyền của Prova** (dùng nguyên văn trong tài liệu, luận văn và UI):

> Prova không có quyền chuyển tài sản trong escrow đến một địa chỉ tuỳ ý. Việc phân phối tiền bị giới hạn bởi các địa chỉ và điều kiện đã được xác định trong contract. Tuy nhiên, các role được cấp quyền vẫn có thể quyết định thời điểm và tỷ lệ release/refund trong phạm vi số dư còn lại.

## 2a. Điều chỉnh khi triển khai

| # | Nội dung | Lý do |
|---|---|---|
| A6 | Rail vẫn là `ONCHAIN_WALLET`; đơn qua contract có dòng trong `escrow.contract_orders`, API dùng `payment_method=evm_escrow` | asset-service từ chối `payment_rail` lạ trong `payment.completed` |
| A7 | Danh sách công khai ẩn với **mọi người**; tài khoản sandbox xem ở `GET /assets/sandbox` | Cache và search dùng chung, không đổi theo người xem |
| A8 | Phí đi cùng lần release đầu; `seller_account_id` chốt khi tạo đơn; dispatch lỗi thử lại tối đa 4 lần rồi admin xử lý | Contract chỉ cần một lệnh, tránh đổi ví giữa chừng |
| A9 | `/health` và log cảnh báo | blockchain-service chưa có metrics |
| A10 | Asset của seller sandbox **không mua được bằng VietQR hay rail treasury**; `GET /orders/payment-methods?asset_id=` chỉ trả `evm_escrow` cho tài khoản sandbox và rỗng cho người khác | Tiền thật không được đi vào tài sản demo, kể cả khi công tắc tắt |
| A11 | Giá AVAX thành **tuỳ chọn** ở asset-service (migration `0016`); người bán thường chỉ nhập VND | Trước đây niêm yết bắt buộc có giá AVAX, bỏ tỉ giá sẽ chặn người bán thường |
| A12 | Tài khoản sandbox được đặt **đúng ví trong phiên của mình** làm ví nhận EVM mà không cần step-up | Web chưa có màn step-up cho payout; ví đã được SIWE chứng minh và không có giá trị thật |
| A13 | Thay màn mẫu ở tab `wallet` của dashboard cho tài khoản sandbox | Màn mẫu hiện số dư USD giả và nút rút về ngân hàng, trái ranh giới của module |
| A14 | Thêm `POST /sandbox/topups/:id/preview`; token luôn đi trong body | Trang cần hiện số lượng trước khi xác nhận mà không đưa token vào URL server thấy |
| A15 | Giá AVAX chỉ hiện trên tài sản demo, và khi đó **không hiện giá VND**; tài sản demo không vào giỏ hàng | Đặt cạnh nhau, hai giá đọc như một tỉ giá |
| A16 | Tài khoản `SANDBOX` thấy tài sản demo của nhau trong Marketplace và ô tìm kiếm, gắn cờ `demo`; người khác vẫn không thấy. Tài liệu demo nằm trong index Meilisearch với `demo: true`, tìm kiếm công khai luôn lọc `NOT demo = true`. Sau khi deploy phải chạy `asset-worker reindex` | Thay cho "ẩn hoàn toàn khỏi tìm kiếm": người mua và người bán sandbox cần tìm được nhau |
| A17 | Trang tài sản có mục chọn VietQR hoặc ví testnet cho tài khoản `SANDBOX`. Tài sản demo vẫn không nhận VietQR, tài sản thường vẫn không nhận ví: lựa chọn không dùng được hiện ở trạng thái tắt kèm lý do | Giữ ranh giới ADR-011, không có đường đưa tiền thật vào tài sản định giá bằng token test |
| A18 | Mặc định 5 lượt nạp mỗi tài khoản mỗi ngày (`TOPUP_QUOTA_PER_DAY`) | Owner chốt sau lần test đầu |
| A19 | Đơn trả qua `ProvaEscrow` được báo lỗi sau mua như đơn VietQR (ADR-053): hoàn từ holdback còn nằm trong contract, qua lệnh `refund` của relayer. Đơn ví treasury cũ vẫn không báo được vì không có nơi hoàn tiền | Holdback của đơn contract còn trên chain nên hoàn được; trước đây web báo nhầm là "hết hạn" |

## 3. Hệ quả

**Tích cực:** "Smart Contract Escrow" có code thật trên testnet; buyer tự rút được nếu nền tảng im lặng 30 ngày và chưa có release/refund nào; người dùng thường không chạm vào module.

**Đánh đổi:**
- Sau lần `release` đầu tiên, phần holdback do arbiter quyết. Không có `claimHoldback` vì nó phá cơ chế ghim holdback khi có vi phạm (ADR-006). Relayer chết vĩnh viễn thì holdback testnet bị kẹt.
- Quỹ faucet do owner nạp tay; faucet công khai cấp ít nên gói nạp giữ nhỏ.
- Role mới có hiệu lực ở header sau khi access token được làm mới (tối đa 15 phút).
- Tài khoản được cấp SANDBOX không còn bán được tài sản cho người dùng thường cho tới khi bị thu hồi role.

**Điều kiện để đổi:** muốn dùng mainnet hay tiền thật phải có ADR mới theo ADR-011 D5. Chỉ đổi config là không đủ, và contract này không deploy được trên chain khác.

## 4. Kết quả Slither (18/11/2026)

Không có High hay Medium trong `ProvaEscrow.sol`. Còn hai Low `timestamp` có chủ đích: hạn báo giá và `RECLAIM_DELAY` tính bằng giờ block, sai lệch vài giây không ảnh hưởng thời hạn 10 phút và 30 ngày. Một Informational về tên `RECLAIM_DELAY` giữ nguyên vì đây là hằng immutable.
