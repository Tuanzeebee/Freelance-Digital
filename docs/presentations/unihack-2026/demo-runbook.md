# Demo runbook (1:30, live)

Thể lệ chung kết: **2 phút setup, 5 phút thuyết trình (không được vượt), 5 phút Q&A**. MC sẽ nhắc khi còn 1 phút. Demo được giới hạn 1:30 để cả bài khoảng 4:10, chừa 50 giây cho lúc chờ giao dịch.

## Chuẩn bị tối 29/11
- [ ] Môi trường demo: staging `provaspace.app`. Nếu staging lỗi thì dùng stack local (`fd-unihack`, compose project `freelance-digital`) trên laptop mang theo.
- [ ] Tài khoản người bán đã đăng nhập sẵn (Privy, email thật), ví có ít nhất 0,05 AVAX Fuji.
- [ ] Một Asset ở trạng thái **PASSED** chưa đăng ký (upload trước, chờ AI qua). Ghi lại ID.
- [ ] Một Asset đã đăng ký sẵn, dùng ở **bước đầu của demo** và làm dự phòng: staging `dd0f580a-cb05-46dd-b318-9bf1c41dd0b0` (v3, NFT trong ví `0x9d33…79f3`); local `56c39d16-064d-45c2-bc4d-ab35c57ec6fc`.
- [ ] Quay video toàn bộ demo (1:30), lưu offline trên laptop và USB. Chép thêm `prova-unihack.pdf` vào USB.
- [ ] Sạc đầy, tắt thông báo, bật "Không làm phiền", tắt cập nhật Windows.
- [ ] Hotspot điện thoại dự phòng nếu Wi-Fi hội trường yếu.
- [ ] Tập trọn bài ít nhất 3 lần trên đúng laptop này, bấm giờ cả lúc chờ giao dịch.

## Sáng 30/11, trước giờ thi (8:00–9:20, lúc kiểm tra kỹ thuật)
- [ ] Cắm thử HDMI vào máy chiếu, chọn **Duplicate** (Win+P) để màn hình laptop và máy chiếu giống nhau.
- [ ] Mở trước `/verify?asset=<id đăng ký sẵn>` một lần: lần đầu gọi RPC Fuji mất khoảng 10 giây, các lần sau nhanh.
- [ ] Kiểm tra ví còn AVAX và Asset PASSED vẫn chưa đăng ký (nếu tập lỡ đăng ký rồi thì chuẩn bị Asset PASSED khác).

## Cửa sổ mở sẵn (hai cửa sổ Chrome riêng, không chung tab)
- **Cửa sổ A:** `prova-unihack.html`, toàn màn hình F11, đứng ở **slide 1** (bìa UNIHACK).
- **Cửa sổ B** (zoom 125–150%):
  1. Tab 1: cửa sổ ẩn danh mở sẵn `/verify?asset=<id đăng ký sẵn>`.
  2. Tab 2: trang Asset PASSED (đã đăng nhập).
  3. Tab 3: Snowtrace contract https://testnet.snowtrace.io/address/0x0Cf77B6B4F50a71F2b916A92728a0Ac209B1E75A
- Chuyển giữa A và B bằng Alt+Tab. Tập thao tác này vài lần.

## 2 phút setup trên sân khấu
1. Cắm HDMI, Win+P → Duplicate.
2. Cửa sổ A lên màn hình, F11, slide 1. Kiểm tra máy chiếu hiện đủ 4 góc.
3. Alt+Tab sang B, nhìn lướt 3 tab còn đăng nhập, rồi Alt+Tab về A.
4. Cầm clicker hoặc đặt tay lên phím mũi tên. Báo MC "đội sẵn sàng".

## Kịch bản 1:30 (thứ tự an toàn: bằng chứng có sẵn trước, đăng ký mới sau)
| Thời gian | Làm | Nói |
|---|---|---|
| 0:00 | Alt+Tab sang B, tab 1 (ẩn danh, `/verify` đã mở) | "Mình đóng vai một người lạ: không đăng nhập, không tài khoản." |
| 0:10 | Chỉ vào "Blockchain xác nhận quyền sở hữu" | "Trình duyệt tự đọc contract trên Avalanche, không hỏi server của tụi mình." |
| 0:25 | Bấm link "Giao dịch" sang Snowtrace | "Và đây là NFT của tài sản này trên Snowtrace, ai cũng mở được." |
| 0:40 | Tab 2: bấm đăng ký on-chain, ký trong ví | "Giờ mình đăng ký một tài sản mới vừa qua AI kiểm trùng, ký từ ví của chính mình." |
| 0:55 | Chờ xác nhận | "Prova chỉ ký rằng nội dung đã qua kiểm tra. Giao dịch là của người bán. Xác nhận trên Avalanche chỉ mất vài giây." |
| 1:10 | Xác nhận xong, chỉ vào trạng thái đã đăng ký | "Xong: thêm một tài sản có bằng chứng trên chain." |
| 1:20 | Alt+Tab về A, bấm sang slide 8 | "Đó là thứ thay cho tấm ảnh chụp màn hình lúc nãy." |

## Khi có sự cố
- **Giao dịch chưa xác nhận sau 20 giây:** đừng chờ. Nói "giao dịch sẽ lên trong vài giây, mọi người vừa thấy bản đã đăng ký rồi", Alt+Tab về deck, bấm slide 8.
- **Mất mạng hoặc trang lỗi:** mở video dự phòng, nói tiếp như kịch bản.
- **Ví hết AVAX:** bỏ bước đăng ký mới. Phần đầu demo (tài sản đăng ký sẵn) đã đủ bằng chứng.
- **Đã quá 2:50 khi kết thúc demo:** áp dụng luật "MC nhắc còn 1 phút" trong `script-doc-lien.md`.

## x402 trong Q&A (không chạy trong 5 phút thuyết trình)
Nếu giám khảo hỏi về x402 hoặc muốn xem thật, chạy lệnh này trong terminal ở repo `fd-unihack` (chữ to, nền tối). Ví agent `0xb5f6…d08E` cần còn ít nhất 1 USDC Fuji.
```bash
AGENT_PRIVATE_KEY=$(grep -E '^AGENT_PRIVATE_KEY=' .env | tail -1 | cut -d= -f2- | tr -d '\r') \
  node scripts/x402-agent/agent.mjs services/ai-service/app/assist/consumer.py python \
  https://provaspace.app/api/v1/x402/similarity/check --replay
```
Nói: "Agent không tài khoản: nhận 402, tự ký, trả 0,01 USDC, nhận kết quả. Gửi lại thì bị từ chối." Bấm link Snowtrace mà lệnh in ra. Nếu lỗi mạng: chỉ lại slide 9 (đã có tx thật), không chạy lại.
