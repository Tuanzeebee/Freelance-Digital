# Demo runbook (2 phút, live)

## Chuẩn bị tối 29/11
- [ ] Môi trường demo: staging `provaspace.app` sau khi Phase 1–3 lên staging; nếu chưa kịp thì chạy stack local (`fd-unihack`, compose project `freelance-digital`) trên laptop mang theo.
- [ ] Tài khoản người bán đã đăng nhập sẵn (Privy, email thật), ví có ≥ 0,05 AVAX Fuji.
- [ ] Một Asset ở trạng thái **PASSED** chưa đăng ký (upload trước, chờ AI qua). Ghi lại ID.
- [ ] Một Asset đã đăng ký sẵn để dự phòng: staging `dd0f580a-cb05-46dd-b318-9bf1c41dd0b0` (v3, NFT trong ví `0x9d33…79f3`); local `56c39d16-064d-45c2-bc4d-ab35c57ec6fc`.
- [ ] Quay video màn hình toàn bộ demo (2 phút), lưu offline trên laptop + USB.
- [ ] Sạc đầy, tắt thông báo, chế độ "Không làm phiền", tắt cập nhật Windows.
- [ ] Hotspot điện thoại dự phòng nếu Wi-Fi hội trường yếu.

- [ ] Mở trước `/verify?asset=<id dự phòng>` một lần trước giờ pitch: lần gọi RPC Fuji đầu tiên trên staging mất khoảng 10 giây, các lần sau nhanh.

## Tab mở sẵn theo thứ tự
1. `prova-unihack.html` (toàn màn hình)
2. Trang Asset PASSED (đã đăng nhập)
3. Cửa sổ ẩn danh, chưa mở gì
4. Snowtrace contract: https://testnet.snowtrace.io/address/0x0Cf77B6B4F50a71F2b916A92728a0Ac209B1E75A
5. Terminal ở repo `fd-unihack` (chữ to, nền tối), lệnh x402 gõ sẵn (xem mục "x402 nếu còn giờ"). Ví agent `0xb5f6…d08E` còn ≥ 1 USDC Fuji.

## Kịch bản 2 phút
| Thời gian | Làm | Nói |
|---|---|---|
| 0:00 | Tab 2: bấm đăng ký on-chain, ký trong ví | "Tài sản này vừa qua AI kiểm trùng. Mình đăng ký nó lên Avalanche, ký từ ví của chính mình." |
| 0:30 | Chờ xác nhận (vài giây) | "Prova chỉ ký rằng nội dung đã qua kiểm tra. Giao dịch là của người bán." |
| 0:45 | Tab 3 (ẩn danh): mở `/verify?asset=<id>` | "Giờ mình là một người lạ, không đăng nhập." |
| 1:05 | Chỉ vào "Blockchain xác nhận quyền sở hữu" | "Trình duyệt tự đọc contract trên Avalanche, không hỏi server của tụi mình." |
| 1:25 | Bấm link "Giao dịch" sang Snowtrace, chỉ vào event Transfer (mint) | "Đây là NFT vừa được mint vào ví người bán." |
| 1:50 | Quay lại slide 8 | "Đó là phần chạy trên Avalanche." |

## x402 nếu còn giờ (30 giây, thay cho phần nói slide 9)
```bash
AGENT_PRIVATE_KEY=$(grep -E '^AGENT_PRIVATE_KEY=' .env | tail -1 | cut -d= -f2- | tr -d '\r') \
  node scripts/x402-agent/agent.mjs services/ai-service/app/assist/consumer.py python \
  https://provaspace.app/api/v1/x402/similarity/check --replay
```
Nói: "Agent không tài khoản: nhận 402, tự ký, trả 0,01 USDC, nhận kết quả. Gửi lại thì bị từ chối." Bấm link Snowtrace in ra. Nếu lỗi mạng: để nguyên slide 9 (đã có tx thật), không chạy lại.

## Khi có sự cố
- Giao dịch chậm quá 20 giây: chuyển sang Asset dự phòng đã đăng ký, mở thẳng `/verify?asset=` của nó.
- Mất mạng hoặc trang lỗi: mở video dự phòng, nói tiếp như kịch bản.
- Ví hết AVAX: dùng Asset dự phòng (không cần ký).
