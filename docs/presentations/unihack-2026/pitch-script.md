# Kịch bản pitch Prova · UNIHACK Final (khoảng 5 phút)

Đọc liền mạch (có câu nối giữa các slide): `script-doc-lien.md`.
Slide: `https://provaspace.app/pitch?s=1` (hoặc file `prova-unihack.html`). Toàn màn hình: F11 trên Windows, Ctrl+Cmd+F trên Mac, hoặc nút bắt đầu trình chiếu của clicker (gửi F5, deck chuyển sang toàn màn hình, không tải lại). Chuyển slide bằng clicker (PageDown/PageUp), mũi tên, Space, click chuột hoặc lăn chuột (một lần vuốt trackpad = một slide). Tải lại trang vẫn giữ slide đang chiếu. Phím E để sửa chữ chỉ dùng khi mở file trên máy (Esc để thoát); bản trên provaspace.app không sửa được. Dự phòng: `prova-unihack.pdf`.
Thể lệ chung kết: 2 phút setup, **5 phút thuyết trình không được vượt**, 5 phút Q&A; MC nhắc khi còn 1 phút. Tổng khoảng **3:42** (bấm qua slide 5, video demo 1:02), chừa khoảng 1:18. Luật "còn 1 phút" và mốc giờ: xem `script-doc-lien.md`. Lời nói ngắn gọn theo đúng thời lượng nằm ở `script-doc-lien.md`; bảng dưới là bản đầy đủ để tham khảo.

| # | Slide | Thời gian | Nói (tiếng Việt) |
|---|---|---|---|
| 1 | Bìa UNIHACK | 0:00 | Để sẵn trên màn hình lúc MC giới thiệu đội (cảm ơn BTC team1 Vietnam, Avalanche, nhà tài trợ, trường và đối tác). Không nói; bấm sang slide 2 khi bắt đầu. |
| 2 | Cover | 0:12 | "Xin chào, mình là Tuấn, sinh viên Duy Tân. Đây là **Prova**, tụi mình xây trong 30 ngày UNIHACK trên **Avalanche**: bằng chứng rằng bạn là người làm ra nó **trước tiên**." |
| 3 | Problem | 0:30 | "Trước khi làm Prova, mình hay lướt các nhóm Zalo mua bán source code. Cảnh quen lắm: chuyển khoản xong là người bán im lặng. Hoặc nhận được code thì không giống quảng cáo, chạy không lên, nhắn hỏi thì được trả lời *muốn hỗ trợ cài đặt thì trả thêm*. Có khi bộ code vừa mua, tuần sau đã thấy người khác bán lại rẻ hơn. Lúc cãi nhau, bằng chứng duy nhất là **ảnh chụp màn hình**, mà ảnh thì ai cũng sửa được." *(Dừng 1 nhịp.)* |
| 4 | Thesis | 0:20 | "Cái thiếu không phải thêm một chợ nữa, mà là một nơi ghi lại sự thật không ai sửa được. Nên tụi mình chọn **Avalanche**: **Avalanche là lớp niềm tin** của Prova. Ai làm ra sản phẩm, giao gì, lúc nào, đều nằm trên chain, ai cũng tự kiểm được trên Snowtrace. Giao dịch xác nhận trong vài giây, phí thấp, đủ để ghi cho từng đơn nhỏ. Còn tiền thật vẫn đi bằng VND." |
| 5 | Solution | 0:00 (bấm qua) / 0:20 | "Prova có ba phần: một marketplace bán code, design và thuê freelancer; AI kiểm tra tính nguyên bản trước khi được đăng bán; và bằng chứng on-chain: tài sản thành một NFT nằm trong ví của chính người bán." |
| 6 | How it works | 0:20 | "Upload, AI so với toàn bộ kho. Qua thì Prova ký một attestation EIP-712: 'nội dung này đã qua kiểm tra'. Người bán tự gửi giao dịch từ ví của họ, contract mint NFT. Prova **không giữ key** của người bán. Bất kỳ ai cũng kiểm lại được ở trang /verify." |
| 7 | Demo (video) | 1:02 | Video quay sẵn tự phát (`assets/demo.mp4`, xem `demo-runbook.md`): đăng ký một tài sản mới rồi mở lại chính nó trên trang verify và Snowtrace; bạn nói theo màn hình. Câu dẫn: "Nói thì dễ, nên mình cho mọi người xem bản quay trên provaspace.app." |
| 8 | On Avalanche | 0:15 | "Nhớ mấy tấm ảnh chụp màn hình lúc nãy không? Đây là thứ thay cho nó. Trên Avalanche Fuji có ba thứ, cả ba đều verify trên Snowtrace: AssetRegistry là ERC-721, ProvaEscrow là escrow testnet, và anchor ghi Merkle root của lịch sử đơn hàng và tranh chấp. Sửa một sự kiện cũ là bằng chứng gãy." |
| 9 | Agents pay | 0:20 | "Và không chỉ con người dùng Prova. Một AI agent, không tài khoản, gọi API kiểm trùng. Prova trả mã **402 Payment Required** kèm giá 0,01 USDC. Agent tự ký chuyển USDC, AI chạy xong Prova mới thu tiền, và tiền đi trên Avalanche. Đây là lượt chạy thật trên provaspace.app, block này trên Snowtrace. Gửi lại đúng payment cũ thì bị từ chối." |
| 10 | Vietnam | 0:15 | "Vì sao làm vậy: theo Nghị định 52, giữ tiền của người mua cần giấy phép trung gian thanh toán. Nên tiền thật đi VietQR bằng VND, còn Fuji chỉ giữ bằng chứng, ghi rõ là testnet. Lên mainnet khi luật cho phép." |
| 11 | Built for real | 0:12 | "Đây không phải bản mock: 11 service backend, load test 500 người dùng đồng thời không lỗi, hơn 2.000 test, web đang chạy ở provaspace.app, app Android đang closed testing trên Google Play, và có MCP server cho Claude và ChatGPT." |
| 12 | Next | 0:05 (trong câu nối) | "Tiếp theo: metadata cho NFT, đưa x402 sang matching và định giá, và mainnet." |
| 13 | Close | 0:08 | "Đừng tin lời tụi mình: quét mã này, tự kiểm trên Avalanche. Cảm ơn team1 Vietnam, Avalanche và ban giám khảo." Để slide này trong lúc Q&A. |

## Khi chậm giờ
Không nói nhanh hơn. Áp dụng luật "còn 1 phút" ở đầu `script-doc-lien.md`: bấm End nhảy tới slide 13 và nói câu kết. x402 live chỉ chạy trong Q&A.

## Ghi nhớ khi nói
- Nói "Avalanche là lớp niềm tin" ít nhất 2 lần (slide 4 và slide 10): đó là câu trả lời cho 25 điểm Avalanche Integration.
- Avalanche xuất hiện ở slide 2 (xây trên Avalanche), 4 (vì sao Avalanche), 8 (ba thứ trên Fuji, nhắc lại "ảnh chụp màn hình"), 9 (agent trả USDC trên Avalanche), 10 (bằng chứng trên Fuji) và 13 (cảm ơn team1 Vietnam, Avalanche). Sợi chỉ xuyên suốt: *ảnh chụp màn hình sửa được, Avalanche thì không*.
- Câu chuyện Zalo ở slide 3: kể bằng lời của bạn, chỉ kể điều bạn thật sự thấy. Không nêu tên nhóm hay người, không đưa tỉ lệ lừa đảo (không có số liệu).
- Đừng hứa quá: AI của Prova kiểm **tính nguyên bản**, không kiểm code có chạy được. Với "code không chạy", Prova có báo lỗi đơn hàng và tranh chấp, lịch sử được neo lên Avalanche nên không bên nào sửa lại được (xem Q&A 15).
- Không nói số người dùng, doanh thu: chưa có số liệu.
- Khi demo lỗi mạng: chuyển sang video dự phòng, không debug trên sân khấu.
