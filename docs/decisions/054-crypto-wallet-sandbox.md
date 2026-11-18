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
| D4 | **Thay ADR-011 D4:** rail `evm_escrow` và nạp token chỉ mở cho tài khoản có role `SANDBOX` do admin cấp; đơn hàng cần cả buyer lẫn seller đều sandbox. Asset của seller sandbox bị ẩn khỏi danh sách của người dùng thường. |
| D5 | **Công tắc tổng** `CRYPTO_SANDBOX_ENABLED`, mặc định tắt. Khi tắt, blockchain-service từ chối khởi động nếu vẫn có key quote/relayer/faucet. |
| D6 | **Rail mới `ONCHAIN_ESCROW`** qua contract `ProvaEscrow`. State machine, ledger và hash chain của M05 giữ nguyên. Rail treasury cũ giữ code. |
| D7 | **escrow-service không giữ key nào.** blockchain-service giữ ba key testnet, tách vai trò: `QUOTE_SIGNER_PRIVATE_KEY`, `RELAYER_PRIVATE_KEY` (role `ARBITER`), `FAUCET_PRIVATE_KEY`. Ở prod các key nằm trong Vault. |
| D8 | **Giao tiếp chỉ qua RabbitMQ:** `escrow.quote_requested/signed`, `payment.escrow_lookup/funded`, `chain.command/command_result`. Trạng thái nạp tiền của đơn đọc từ `deals(orderRef)` tại block đã đủ confirmations. |
| D9 | **Nhãn** `Demo · testnet, không có giá trị` trên mọi màn hình của module. |

**Câu diễn đạt về quyền của Prova** (dùng nguyên văn trong tài liệu, luận văn và UI):

> Prova không có quyền chuyển tài sản trong escrow đến một địa chỉ tuỳ ý. Việc phân phối tiền bị giới hạn bởi các địa chỉ và điều kiện đã được xác định trong contract. Tuy nhiên, các role được cấp quyền vẫn có thể quyết định thời điểm và tỷ lệ release/refund trong phạm vi số dư còn lại.

## 3. Hệ quả

**Tích cực:** "Smart Contract Escrow" có code thật trên testnet; buyer tự rút được nếu nền tảng im lặng 30 ngày và chưa có release/refund nào; người dùng thường không chạm vào module.

**Đánh đổi:**
- Sau lần `release` đầu tiên, phần holdback do arbiter quyết. Không có `claimHoldback` vì nó phá cơ chế ghim holdback khi có vi phạm (ADR-006). Relayer chết vĩnh viễn thì holdback testnet bị kẹt.
- Quỹ faucet do owner nạp tay; faucet công khai cấp ít nên gói nạp giữ nhỏ.
- Role mới có hiệu lực ở header sau khi access token được làm mới (tối đa 15 phút).

**Điều kiện để đổi:** muốn dùng mainnet hay tiền thật phải có ADR mới theo ADR-011 D5. Chỉ đổi config là không đủ, và contract này không deploy được trên chain khác.

## 4. Kết quả Slither (18/11/2026)

Không có High hay Medium trong `ProvaEscrow.sol`. Còn hai Low `timestamp` có chủ đích: hạn báo giá và `RECLAIM_DELAY` tính bằng giờ block, sai lệch vài giây không ảnh hưởng thời hạn 10 phút và 30 ngày. Một Informational về tên `RECLAIM_DELAY` giữ nguyên vì đây là hằng immutable.
