# Q&A chuẩn bị trước (trả lời 2–3 câu, đừng dài hơn)

1. **Blockchain để làm gì nếu tiền đi VietQR?**
   Blockchain giữ phần cần niềm tin: ai sở hữu tài sản, từ khi nào, và lịch sử đơn hàng không bị sửa. Tiền thì luật Việt Nam đã có đường đi hợp pháp là chuyển khoản VND. Hai thứ tách ra nên làm được ngay hôm nay.

2. **Sao không lên mainnet?**
   Theo Nghị định 52/2024, giữ tiền hộ người mua cần giấy phép trung gian thanh toán, và crypto chưa phải phương tiện thanh toán hợp pháp ở VN. Contract đã sẵn: lên C-Chain chỉ là đổi mạng khi luật cho phép.

3. **Vì sao chọn Avalanche?**
   EVM tương thích nên dùng được OpenZeppelin và công cụ quen thuộc, phí thấp, xác nhận nhanh. Về sau có thể chạy L1 riêng cho Prova nếu lượng đăng ký lớn.

4. **Ai trả gas? Người bán có phải hiểu crypto không?**
   Người bán ký từ ví của họ, khoảng 183 nghìn gas trên Fuji. Ví nhúng qua đăng nhập email (Privy) nên không cần cài MetaMask. Tài trợ gas cho người bán là việc đang cân nhắc.

5. **Khác OpenSea/Upwork chỗ nào?**
   Upwork không chứng minh được ai làm trước. OpenSea ai mint cũng được, kể cả mint đồ copy. Prova chỉ cho đăng ký sau khi AI kiểm trùng xong, và gắn với marketplace, hợp đồng, escrow có thật.

6. **AI kiểm trùng sai thì sao?**
   AI chỉ đánh dấu "nghi ngờ" kèm điểm, không tự kết luận vi phạm. Có quy trình báo cáo vi phạm, tranh chấp và kháng nghị trên nền tảng. Contract đã có sẵn chức năng khoá NFT khi tài sản bị đánh dấu tranh chấp; việc nối tự động từ quy trình tranh chấp sang contract là bước tiếp theo (đừng nói là đã chạy tự động).

7. **Prova (admin) có thể làm bậy không?**
   Prova không giữ key người bán, không chuyển NFT hộ được. Registrar chỉ ký "đã qua kiểm tra" và khoá/mở khi có tranh chấp. Lịch sử đơn hàng được anchor nên sửa lén là lộ. Key production nằm trong Vault.

8. **Có bao nhiêu người dùng thật?**
   Nói thật: chưa có số liệu công khai. Web đang chạy ở provaspace.app, app Android đang closed testing trên Google Play. Tụi mình ưu tiên làm đúng luật và chạy ổn định trước (load test 500 người dùng đồng thời không lỗi).

9. **Mô hình kiếm tiền?**
   Phí giao dịch trên đơn VND, gói Plus/Pro cho người bán, và AI Credit cho các tính năng AI (gợi ý kỹ năng, tạo job từ tài liệu).

10. **Copy rồi sửa nhẹ thì AI có bắt được không?**
    Có. Code được parse bằng tree-sitter rồi so bằng winnowing (vân tay theo cấu trúc), nên đổi tên biến hay format lại vẫn bị nhận ra.

11. **x402 là gì, sao lại cần?**
    Chuẩn mở dùng mã HTTP 402 để máy trả tiền cho máy. Agent gọi API kiểm trùng, nhận giá 0,01 USDC, tự ký chuyển USDC (EIP-3009) rồi nhận kết quả trong cùng request, không tài khoản, không API key. Prova kiểm chữ ký, số dư, nonce trên Fuji, chạy AI xong mới thu; AI lỗi thì không thu, gửi lại payment cũ bị từ chối `nonce_used`. Đã chạy thật trên provaspace.app ngày 25/11 (tx 0x9dbed420…5ab3, block 61604989). Facilitator công khai chưa hỗ trợ Fuji nên Prova tự làm phần verify/settle; relayer của Prova trả gas.

12. **Commit-reveal để làm gì?**
    Người bán khóa trước một mốc thời gian mà chưa lộ nội dung. Khi đăng ký thật, mốc sớm đó được giữ lại, nên chứng minh được "tôi có nó từ ngày X".

13. **Agent trả tiền thì Prova có giữ key của agent không?**
    Không. Agent chỉ gửi chữ ký uỷ quyền chuyển đúng 0,01 USDC tới ví Prova, có hạn 60 giây và nonce dùng một lần. Server không bao giờ thấy private key của agent.

14. **Đây có phải thu tiền thật không, có vướng Nghị định 52 không?**
    Không phải tiền thật: USDC testnet trên Fuji, không tỉ giá, tắt mặc định. Tiền thật của Prova vẫn chỉ đi VietQR. Kỹ thuật giống mainnet, chỉ bật khi luật cho phép.

15. **Prova xử lý chuyện mua code về chạy không lên thế nào?**
    AI chỉ kiểm tính nguyên bản, không đảm bảo code chạy. Người mua báo lỗi đơn hàng hoặc mở tranh chấp ngay trên Prova; mọi sự kiện của đơn (giao gì, lúc nào, ai trả lời gì) được neo Merkle root lên Avalanche, nên khi phân xử không ai sửa lại được lịch sử. Thay ảnh chụp màn hình bằng bằng chứng kiểm được.

16. **Sao chọn Avalanche mà không phải chain khác?**
    Xác nhận trong vài giây và phí thấp nên ghi được cho từng đơn nhỏ; tương thích EVM nên dùng chuẩn có sẵn (ERC-721, EIP-712, USDC với EIP-3009); Snowtrace cho bất kỳ ai tự kiểm. Và cộng đồng team1 Vietnam cho tụi mình 30 ngày build thật trên Fuji.
