# Giải pháp tích hợp nạp tiền qua mã QR (VietQR, MoMo, ZaloPay, VNPay)

## 1. Bối cảnh và Mục tiêu

Để mở rộng đối tượng người dùng và giảm rào cản gia nhập cho những người chưa quen thuộc với tiền mã hóa (non-crypto users), hệ thống cần tích hợp các phương thức nạp tiền pháp định phổ biến tại Việt Nam. Giải pháp này tập trung vào việc cho phép người dùng nạp tiền vào ví lưu ký (custodial wallet) của họ trên nền tảng thông qua việc quét mã QR từ các ứng dụng ngân hàng (VietQR) hoặc ví điện tử (MoMo, ZaloPay, VNPay).

**Mục tiêu:**

*   Cung cấp trải nghiệm nạp tiền pháp định đơn giản, quen thuộc cho người dùng Việt Nam.
*   Tự động hóa quy trình đối soát và ghi nhận số dư vào ví lưu ký của người dùng.
*   Đảm bảo tính bảo mật và chính xác của các giao dịch nạp tiền.
*   Tích hợp liền mạch với kiến trúc hệ thống hiện có, đặc biệt là các module liên quan đến thanh toán và ví.

## 2. Luồng nghiệp vụ (Workflow) nạp tiền qua mã QR

Luồng nghiệp vụ nạp tiền sẽ bao gồm các bước chính sau:

1.  **Người dùng khởi tạo yêu cầu nạp tiền:**
    *   Người dùng truy cập mục 
"Nạp tiền" trên giao diện người dùng của sàn. 
*   Nhập số tiền muốn nạp (ví dụ: 100.000 VND).
*   Chọn phương thức thanh toán (ví dụ: VietQR, MoMo, ZaloPay, VNPay).

2.  **Hệ thống tạo mã QR và thông tin giao dịch:**
    *   Dựa trên yêu cầu của người dùng, hệ thống sẽ gọi API của cổng thanh toán tương ứng (hoặc API của ngân hàng đối với VietQR) để tạo một mã QR động (dynamic QR code) cùng với các thông tin giao dịch cần thiết (số tiền, nội dung chuyển khoản duy nhất).
    *   Nội dung chuyển khoản (description/remark) là cực kỳ quan trọng, cần chứa một mã định danh giao dịch duy nhất (unique transaction ID) để hệ thống có thể đối soát tự động sau này.
    *   Mã QR và thông tin chi tiết giao dịch (số tài khoản/ví nhận, tên người nhận, số tiền, nội dung chuyển khoản) sẽ được hiển thị trên giao diện người dùng.

3.  **Người dùng thực hiện thanh toán:**
    *   Người dùng sử dụng ứng dụng ngân hàng hoặc ví điện tử của mình (MoMo, ZaloPay, VNPay, v.v.) để quét mã QR hoặc nhập thủ công thông tin chuyển khoản được cung cấp.
    *   Xác nhận giao dịch trên ứng dụng của họ.

4.  **Cổng thanh toán/Ngân hàng gửi thông báo (Webhook/Callback):**
    *   Sau khi giao dịch thành công, cổng thanh toán (hoặc dịch vụ webhook của ngân hàng/bên thứ ba như Casso [5]) sẽ gửi một thông báo (webhook/callback) về hệ thống của sàn.
    *   Thông báo này chứa các thông tin quan trọng như trạng thái giao dịch (thành công/thất bại), số tiền, thời gian, và đặc biệt là nội dung chuyển khoản mà người dùng đã nhập (hoặc được tự động điền).

5.  **Hệ thống đối soát và ghi nhận số dư:**
    *   Module thanh toán của sàn (M20 Pay-Fiat) sẽ nhận thông báo webhook.
    *   Trích xuất mã định danh giao dịch duy nhất từ nội dung chuyển khoản.
    *   Đối chiếu mã định danh này với các yêu cầu nạp tiền đang chờ xử lý trong hệ thống.
    *   Nếu khớp, hệ thống sẽ cập nhật trạng thái giao dịch là thành công và ghi nhận số tiền vào ví lưu ký của người dùng trên sàn (M25 Ledger).
    *   Gửi thông báo cho người dùng về việc nạp tiền thành công (M30 Notification).

6.  **Xử lý các trường hợp ngoại lệ:**
    *   **Không khớp mã định danh:** Nếu không tìm thấy yêu cầu nạp tiền tương ứng hoặc nội dung chuyển khoản không hợp lệ, giao dịch sẽ được gắn cờ để kiểm tra thủ công.
    *   **Số tiền không khớp:** Tương tự, nếu số tiền chuyển khoản không khớp với số tiền yêu cầu, giao dịch cũng cần được kiểm tra thủ công.
    *   **Giao dịch thất bại:** Thông báo cho người dùng và ghi nhận trạng thái thất bại.

## 3. Kiến trúc Module thanh toán và tích hợp

Để tích hợp tính năng nạp tiền qua QR, chúng ta sẽ tập trung vào việc mở rộng Module M20 (Pay-Fiat) và M02 (Wallet & Web3 ID) cùng với sự phối hợp của M25 (Ledger & Payout) và M30 (Notification).

### 3.1. Mở rộng Module M20 (Pay-Fiat)

Module M20 sẽ đóng vai trò trung tâm trong việc xử lý các giao dịch tiền pháp định. Các chức năng cần bổ sung hoặc mở rộng bao gồm việc cung cấp các endpoint API cho giao diện người dùng để khởi tạo yêu cầu nạp tiền, bao gồm số tiền và phương thức thanh toán mong muốn. Để tích hợp với các cổng thanh toán/ngân hàng, hệ thống sẽ kết nối với API của các ngân hàng hoặc các dịch vụ trung gian như VietQR.io [2], Casso [5] để tạo mã QR động và nhận webhook thông báo giao dịch. Các API này thường cung cấp khả năng tạo mã QR với nội dung chuyển khoản tùy chỉnh và webhook để nhận thông báo tức thì khi có giao dịch thành công. Tương tự, đối với các ví điện tử như MoMo, ZaloPay, VNPay, hệ thống sẽ tích hợp với API của các cổng thanh toán này, thường cung cấp API để tạo yêu cầu thanh toán, trả về mã QR hoặc link thanh toán, và gửi webhook khi giao dịch hoàn tất. Các đối tác như VNPay [10], MoMo [6], ZaloPay [7] đều có các bộ API dành cho nhà phát triển. Một thành phần quan trọng khác là bộ xử lý Webhook, có nhiệm vụ tiếp nhận và xử lý các thông báo webhook từ các cổng thanh toán/ngân hàng, đồng thời xác thực nguồn gốc của webhook và xử lý các thông báo một cách bất đồng bộ. Cuối cùng, logic đối soát cần được phát triển để trích xuất mã định danh giao dịch từ nội dung chuyển khoản của webhook và đối chiếu với các yêu cầu nạp tiền đã được tạo trong hệ thống, có thể bao gồm các thuật toán khớp chuỗi hoặc regex để đảm bảo độ chính xác.

### 3.2. Tích hợp với Module M02 (Wallet & Web3 ID) và M25 (Ledger & Payout)

Khi người dùng nạp tiền pháp định, số tiền này sẽ được ghi nhận vào một ví lưu ký (custodial wallet) được quản lý bởi hệ thống. Điều này có thể được hiện thực hóa bằng cách liên kết một tài khoản nội bộ với mỗi người dùng, nơi số dư pháp định của họ được lưu trữ. Module M02 sẽ cần được mở rộng để quản lý các ví pháp định này, song song với ví blockchain. Module M25 (Ledger & Payout) sẽ ghi nhận mọi giao dịch nạp tiền vào sổ cái nội bộ của hệ thống, đảm bảo tính minh bạch và khả năng kiểm toán của dòng tiền. Mỗi giao dịch nạp tiền thành công sẽ tạo ra một bản ghi trong sổ cái, liên kết với người dùng và số tiền đã nạp.

### 3.3. Tích hợp với Module M30 (Notification)

Module M30 sẽ được sử dụng để gửi thông báo cho người dùng về trạng thái giao dịch nạp tiền (thành công, thất bại, chờ xử lý thủ công). Điều này giúp người dùng luôn nắm được tình hình tài chính của mình trên sàn.

## 4. Lưu ý về Bảo mật và Đối soát

### 4.1. Bảo mật

Về bảo mật, mọi webhook nhận được từ cổng thanh toán phải được xác thực chữ ký (signature verification) để đảm bảo rằng chúng đến từ nguồn đáng tin cậy và không bị giả mạo. Các thông tin nhạy cảm như thông tin tài khoản ngân hàng của sàn hoặc khóa API của cổng thanh toán cần được mã hóa và lưu trữ an toàn. Hệ thống cũng cần áp dụng giới hạn tần suất (Rate Limiting) cho các API tạo yêu cầu nạp tiền để ngăn chặn tấn công từ chối dịch vụ (DDoS) hoặc lạm dụng. Cuối cùng, mọi giao dịch nạp tiền và các sự kiện liên quan cần được ghi lại chi tiết trong nhật ký kiểm toán (M33 Audit Log) để phục vụ cho việc điều tra khi có sự cố.

### 4.2. Đối soát

Về đối soát, mã định danh giao dịch duy nhất là yếu tố then chốt cho việc đối soát tự động. Hệ thống cần đảm bảo rằng mỗi yêu cầu nạp tiền tạo ra một mã định danh duy nhất và mã này được đưa vào nội dung chuyển khoản của mã QR. Cần có một quy trình và giao diện quản trị (M32 Admin) để xử lý các giao dịch không thể đối soát tự động (ví dụ: người dùng chuyển sai nội dung, sai số tiền), và hệ thống cần cảnh báo (M30 Notification) cho đội vận hành khi có các trường hợp này. Ngoài ra, việc thực hiện đối soát định kỳ (ví dụ: hàng ngày) giữa dữ liệu giao dịch của sàn và báo cáo từ các cổng thanh toán/ngân hàng là cần thiết để phát hiện sớm các sai lệch.

## 5. Kết luận

Việc tích hợp nạp tiền qua mã QR là một bước quan trọng để mở rộng tệp người dùng và tăng tính tiện lợi cho sàn giao dịch tài sản số. Bằng cách tận dụng các API của VietQR và các ví điện tử phổ biến tại Việt Nam, kết hợp với việc mở rộng các module hiện có và tuân thủ các nguyên tắc bảo mật, hệ thống có thể cung cấp một giải pháp nạp tiền pháp định hiệu quả và đáng tin cậy. Điều này sẽ giúp giảm rào cản gia nhập cho người dùng non-crypto, đồng thời tạo nền tảng vững chắc cho việc chuyển đổi tiền pháp định sang tài sản số trong tương lai.


## 6. Tài liệu tham khảo

[1] Integrated Document for Payment Service VietQR. (n.d.). *VietQR*. Retrieved from https://doc.vietqr.vn/doc/api-vietqr-callback/api-vietqr-host2host/integrated-document-for-payment-service-vietqr
[2] VietQR API. (n.d.). *VietQR.io*. Retrieved from https://www.vietqr.io/en/
[3] Description of VietQR API Workflow. (2025, February 25). *VietQR API*. Retrieved from https://api.vietqr.vn/en/vn/overview/description-of-vietqr-api-workflow
[4] Tích hợp xác nhận thanh toán. (2025, February 13). *Casso Developer*. Retrieved from https://developer.casso.vn/tai-nguyen-khac/tich-hop-xac-nhan-thanh-toan
[5] VietQR là gì? Cách hoạt động và vai trò trong thanh toán online tại Việt Nam. (2026, July 9). *APIPay*. Retrieved from https://apipay.vn/blog/vietqr-la-gi-cach-hoat-dong-va-vai-tro-trong-thanh-toan-online-tai-viet-nam
[6] Vietnam E-Wallets: MoMo, ZaloPay, VNPAY Analysis. (n.d.). *Scribd*. Retrieved from https://www.scribd.com/document/965707728/Momo-Value-Chain
[7] Visa partners with MoMo, VNPAY, and ZaloPay to enhance digital payments in Vietnam. (2024, May 27). *Fintech.Global*. Retrieved from https://fintech.global/2024/05/27/visa-partners-with-momo-vnpay-and-zalopay-to-enhance-digital-payments-in-vietnam/
[8] How Crypto On-Ramps Work: The Custody Architecture Behind 'Buy Crypto'. (2026, May 6). *Fystack*. Retrieved from https://fystack.io/blog/how-crypto-on-ramps-work
[9] Fiat Onramps: How Fiat-to-Crypto Conversion Works. (2026, April 7). *Stripe*. Retrieved from https://stripe.com/resources/more/fiat-onramp-guide
[10] Leading Payment Gateways in Vietnam to Start Your Business. (2023, August 31). *MadDevs*. Retrieved from https://maddevs.io/amp/blog/leading-payment-gateways-in-vietnam-to-start-your-business/
