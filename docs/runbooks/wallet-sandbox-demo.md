# Runbook: demo ví testnet (ADR-054)

Dành cho người chạy buổi demo và người vận hành môi trường có bật module. Toàn bộ luồng dùng token testnet, không có tiền thật. Không bật module này với chain nào ngoài Fuji 43113, Sepolia 11155111 hoặc chain local.

## 1. Chuẩn bị một lần cho mỗi môi trường

1. Owner tạo **ba ví mới, chỉ dùng cho testnet**: quote signer, relayer, faucet. Không dùng lại ví đã giữ tài sản.
2. Nạp AVAX Fuji từ faucet công khai: relayer khoảng 0,5; faucet càng nhiều càng tốt (dưới 0,2 thì top-up bị từ chối). Quote signer không cần tiền.
3. Deploy contract từ `contracts/`:

   ```bash
   ESCROW_ADMIN=<ví admin> ESCROW_QUOTE_SIGNER=<địa chỉ quote signer> ESCROW_ARBITER=<địa chỉ relayer> \
   ESCROW_FEE_RECIPIENT=<ví nhận phí testnet> npm run deploy:escrow:fuji
   ```

4. Ghi vào `.env` trên server, không commit:

   ```bash
   CRYPTO_SANDBOX_ENABLED=true
   ESCROW_CONTRACT_ADDRESS=0x...
   QUOTE_SIGNER_PRIVATE_KEY=0x...
   RELAYER_PRIVATE_KEY=0x...
   FAUCET_PRIVATE_KEY=0x...
   TOPUP_PUBLIC_URL=https://<domain của môi trường>
   ```

5. Deploy theo `docs/runbooks/deploy.md`. Kiểm tra `/health` của blockchain-service có `escrow: enabled` và `faucet: ok`.
6. Chạy một lần `docker compose exec asset-worker /asset-worker reindex` để tài sản demo vào được ô tìm kiếm của tài khoản sandbox.

## 2. Cấp quyền

- Staging: admin mở Prova Admin, chọn tài khoản, **Sửa vai trò**, tick **Sandbox (ví testnet)**.
- Local: đăng nhập web một lần rồi chạy `make seed-sandbox BUYER=<email> SELLER=<email>`. Lệnh tạo sẵn một tài sản demo có file mẫu tải được (cần `asset-worker` đang chạy).
- Người được cấp đăng xuất và đăng nhập lại để phiên nhận role.

Tài sản của tài khoản sandbox biến mất khỏi Marketplace công khai, chỉ các tài khoản sandbox thấy nhau, và chỉ thanh toán được bằng token testnet. Mỗi tài khoản nạp tối đa 5 lần một ngày (`TOPUP_QUOTA_PER_DAY`).

## 3. Kịch bản demo

| Bước | Ai | Làm gì | Thấy gì |
|---|---|---|---|
| 1 | Người bán | **Ví của tôi** → **Dùng ví chính** | Địa chỉ ví nhận hiện ra |
| 2 | Người bán | Đăng tài sản, nhập **Giá testnet (AVAX)** | Tài sản nằm trong mục tài sản demo |
| 3 | Người mua | **Ví của tôi** → **Nạp testnet** → chọn 0,1 AVAX | Mã QR và thời gian còn lại |
| 4 | Người mua | Quét QR bằng điện thoại, bấm **Xác nhận nhận token** | Trang Sandbox Bank báo đã xác nhận |
| 5 | Người mua | Quay lại dialog | Trạng thái đã gửi, link Snowtrace, số dư tăng |
| 6 | Người mua | Mở tài sản demo → **Trả bằng ví (testnet)** → ký trong ví | Đơn chờ xác minh, rồi chuyển sang đã thanh toán sau 3 xác nhận |
| 7 | Người mua | Tải file, **Xác nhận hoàn tất** | Lịch sử có giao dịch giải ngân, link Snowtrace |
| 8 | Người bán | **Ví của tôi** | Số dư tăng, lịch sử có khoản giải ngân |

Khi trình bày về quyền của nền tảng, dùng đúng câu này:

> Prova không có quyền chuyển tài sản trong escrow đến một địa chỉ tuỳ ý. Việc phân phối tiền bị giới hạn bởi các địa chỉ và điều kiện đã được xác định trong contract. Tuy nhiên, các role được cấp quyền vẫn có thể quyết định thời điểm và tỷ lệ release/refund trong phạm vi số dư còn lại.

## 4. Vận hành

| Tình huống | Xử lý |
|---|---|
| Top-up báo nguồn token cạn (`FAUCET_LOW`), `/health` có `faucet: low` | Nạp thêm AVAX Fuji vào ví faucet. Người dùng tạo mã mới; lần thất bại không tính vào hạn mức ngày. |
| Giải ngân hoặc hoàn tiền `FAILED` | Xem `escrow.chain_dispatches.reason`. Hết gas thì nạp ví relayer. Hệ thống tự thử lại tối đa 4 lần, sau đó admin xử lý tay. |
| Đơn đã trả nhưng chưa chuyển trạng thái | Sweep chạy mỗi 15 giây, cần 3 xác nhận. Kiểm tra `deals(orderRef)` trên Snowtrace và log `blockchain-service`. |
| Lộ key testnet | Đổi key: deploy contract mới với quote signer và arbiter mới, cập nhật `.env`, deploy lại. Đơn đang mở trên contract cũ vẫn phải xử lý bằng key cũ. |
| **Tắt khẩn cấp** | Đặt `CRYPTO_SANDBOX_ENABLED=false` và xoá ba key khỏi `.env`, deploy lại. Admin contract có thể gọi `pause()`: chặn deposit mới, không chặn refund hay reclaim. |
| Thu hồi một tài khoản | Bỏ role Sandbox trong Prova Admin. Đơn đang mở vẫn được xử lý tới cùng, link nạp chưa dùng mất hiệu lực. |

## 5. Giới hạn cần nói rõ khi demo

- Token không có giá trị, không mua bán và không đổi được thành tiền. Nền tảng không nhận VND để cấp token.
- QR nạp là đường link tới Sandbox Bank, không phải VietQR.
- Tài liệu này là ghi chú kỹ thuật, không phải tư vấn pháp lý.
