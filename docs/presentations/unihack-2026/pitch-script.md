# Kịch bản pitch Prova · UNIHACK Final (khoảng 5 phút)

Slide: `prova-unihack.html` (mở bằng Chrome, F11 toàn màn hình; mũi tên/Space để chuyển, phím E để sửa chữ). Dự phòng: `prova-unihack.pdf`.
Tổng thời gian: khoảng 3:15 nói + khoảng 2:00 demo = 5:15. Nếu giới hạn cứng 5 phút: bỏ slide 5 (0:20), ý "ba phần" đã có ở slide 6. Bấm giờ khi tập; nếu BTC báo 3 phút thì xem mục "Bản 3 phút" cuối file.

| # | Slide | Thời gian | Nói (tiếng Việt) |
|---|---|---|---|
| 1 | Bìa UNIHACK | 0:00 | Để sẵn trên màn hình lúc MC giới thiệu đội (cảm ơn BTC team1 Vietnam, Avalanche, nhà tài trợ, trường và đối tác). Không nói; bấm sang slide 2 khi bắt đầu. |
| 2 | Cover | 0:15 | "Xin chào, mình là Tuấn, sinh viên Duy Tân. Đây là **Prova**: bằng chứng rằng bạn là người làm ra nó **trước tiên**, ghi trên Avalanche." |
| 3 | Problem | 0:25 | "Freelancer Việt bán một bộ source code. Một tuần sau, đúng bộ code đó xuất hiện ở shop khác, rẻ hơn. Ai làm trước? Hôm nay không ai chứng minh được, và người mua cũng không phân biệt được hàng gốc với hàng copy." |
| 4 | Thesis | 0:15 | "Ý tưởng của tụi mình: **Avalanche là lớp niềm tin, không phải lớp tiền.** Quyền sở hữu và lịch sử nằm on-chain cho ai cũng đọc được. Tiền vẫn đi bằng VND." |
| 5 | Solution | 0:20 | "Prova có ba phần: một marketplace bán code, design và thuê freelancer; AI kiểm tra tính nguyên bản trước khi được đăng bán; và bằng chứng on-chain: tài sản thành một NFT nằm trong ví của chính người bán." |
| 6 | How it works | 0:25 | "Upload, AI so với toàn bộ kho. Qua thì Prova ký một attestation EIP-712: 'nội dung này đã qua kiểm tra'. Người bán tự gửi giao dịch từ ví của họ, contract mint NFT. Prova **không giữ key** của người bán. Bất kỳ ai cũng kiểm lại được ở trang /verify." |
| 7 | Live demo | 2:00 | Chuyển sang trình duyệt, làm theo `demo-runbook.md`. Câu dẫn: "Giờ mình cho mọi người xem trực tiếp." |
| 8 | On Avalanche | 0:20 | "Trên Fuji có ba thứ, cả ba đều verify trên Snowtrace: AssetRegistry là ERC-721, ProvaEscrow là escrow testnet, và anchor ghi Merkle root của lịch sử đơn hàng. Sửa một sự kiện cũ là proof gãy. Đăng ký một tài sản tốn khoảng 183 nghìn gas." |
| 9 | Agents pay | 0:25 | "Và không chỉ con người dùng Prova. Một AI agent, không tài khoản, gọi API kiểm trùng. Prova trả mã **402 Payment Required** kèm giá 0,01 USDC. Agent tự ký chuyển USDC, AI chạy xong Prova mới thu tiền, và tiền đi trên Avalanche. Đây là lượt chạy thật trên provaspace.app, block này trên Snowtrace. Gửi lại đúng payment cũ thì bị từ chối." |
| 10 | Vietnam | 0:20 | "Vì sao làm vậy: theo Nghị định 52, giữ tiền của người mua cần giấy phép trung gian thanh toán. Nên tiền thật đi VietQR bằng VND, còn Fuji chỉ giữ bằng chứng, ghi rõ là testnet. Lên mainnet khi luật cho phép." |
| 11 | Built for real | 0:15 | "Đây không phải bản mock: 11 service backend, load test 500 người dùng đồng thời không lỗi, hơn 2.000 test, web đang chạy ở provaspace.app, app Android đang closed testing trên Google Play, và có MCP server cho Claude và ChatGPT." |
| 12 | Next | 0:05 | "Tiếp theo: metadata cho NFT, đưa x402 sang matching và định giá, và mainnet." |
| 13 | Close | 0:10 | "Đừng tin lời tụi mình: quét mã này, tự kiểm trên chain. Cảm ơn ban giám khảo." Để slide này trong lúc Q&A. |

## Bản 3 phút (nếu BTC rút ngắn)
Bỏ slide 5 và 12, gộp ý slide 4 vào slide 3; slide 9 (x402) nói gọn 15 giây. Demo còn 1 phút: chỉ mở `/verify?asset=` ở tab ẩn danh rồi bấm sang Snowtrace.

## Ghi nhớ khi nói
- Nói "Avalanche là lớp niềm tin" ít nhất 2 lần (slide 4 và slide 10): đó là câu trả lời cho 25 điểm Avalanche Integration.
- Không nói số người dùng, doanh thu: chưa có số liệu.
- Khi demo lỗi mạng: chuyển sang video dự phòng, không debug trên sân khấu.
