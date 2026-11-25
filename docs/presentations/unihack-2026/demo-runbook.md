# Demo runbook (video 1:30, phát trong slide 7)

Thể lệ chung kết: **2 phút setup, 5 phút thuyết trình (không được vượt), 5 phút Q&A**. MC nhắc khi còn 1 phút.
BTC chiếu slide **từ link online trên máy của họ**, nên không demo live và không Alt+Tab được.
Demo là **video quay sẵn**, tự phát khi bấm sang slide 7. Bạn đứng nói theo video. Video không cần tiếng.

## Video phải đạt
- File `assets/demo.mp4` (đặt cạnh `prova-unihack.html`). Khi chưa có file, slide 7 hiện slide "Live demo" cũ.
- **1920×1080, dài 1:25–1:30, không tiếng**, H.264, nên dưới 15 MB.
- Quay **thật** trên `provaspace.app` (Fuji testnet). Góc trái trên của slide đã có nhãn "Recorded on provaspace.app, Avalanche Fuji testnet", nên không cần chèn chữ vào video.

## Chuẩn bị trước khi quay
- [ ] Tài khoản người bán đã đăng nhập (Privy, email thật), ví có ít nhất 0,05 AVAX Fuji.
- [ ] Một Asset **PASSED** chưa đăng ký. Ghi lại ID.
- [ ] Tài sản đã đăng ký sẵn: staging `dd0f580a-cb05-46dd-b318-9bf1c41dd0b0` (v3, NFT trong ví `0x9d33…79f3`).
- [ ] Mở trước `/verify?asset=dd0f580a-…` một lần cho RPC Fuji "ấm" (lần đầu mất khoảng 10 giây).
- [ ] Chrome: cửa sổ 1920×1080 (F11), zoom 125%, ẩn thanh bookmark, tắt thông báo, dùng cửa sổ ẩn danh cho phần "người lạ".

## Cách quay
- **Cách dễ nhất:** OBS Studio, Display Capture, canvas 1920×1080, 30 fps, tắt micro. Hoặc Xbox Game Bar (Win+Alt+R), nhưng công cụ này chỉ quay được một cửa sổ.
- Quay dư một chút rồi cắt. Được phép cắt ngắn đoạn chờ giao dịch, nhưng **giữ lại khoảnh khắc trạng thái chuyển sang "đã đăng ký"** để thấy là thật.
- Xuất file rồi nén bằng lệnh sau, chạy ở thư mục chứa file quay:
  ```bash
  ffmpeg -i quay.mp4 -vf "scale=1920:1080,fps=30" -c:v libx264 -crf 26 -preset slow -an -movflags +faststart demo.mp4
  ```
- Chép `demo.mp4` vào `docs/presentations/unihack-2026/assets/`, mở `prova-unihack.html`, bấm tới slide 7 để xem thử.

## Kịch bản quay (thứ tự an toàn: bằng chứng có sẵn trước, đăng ký mới sau)
| Giây trong video | Màn hình | Lời bạn nói trên sân khấu |
|---|---|---|
| 0:00–0:10 | Cửa sổ ẩn danh, `/verify?asset=dd0f580a-…` đã mở | "Mình đóng vai một người lạ: không đăng nhập, không tài khoản." |
| 0:10–0:25 | Rê chuột vào "Blockchain xác nhận quyền sở hữu" | "Trình duyệt tự đọc contract trên Avalanche, không hỏi server của tụi mình." |
| 0:25–0:40 | Bấm link "Giao dịch", Snowtrace mở ra, rê vào event Transfer | "Và đây là NFT của tài sản này trên Snowtrace, ai cũng mở được." |
| 0:40–0:55 | Trang Asset PASSED (đã đăng nhập), bấm đăng ký on-chain, ký trong ví | "Giờ mình đăng ký một tài sản mới vừa qua AI kiểm trùng, ký từ ví của chính mình." |
| 0:55–1:10 | Chờ xác nhận | "Prova chỉ ký rằng nội dung đã qua kiểm tra. Giao dịch là của người bán. Xác nhận trên Avalanche chỉ mất vài giây." |
| 1:10–1:30 | Trạng thái "đã đăng ký" hiện ra, rê vào link giao dịch | "Xong: thêm một tài sản có bằng chứng trên chain." |

Mỗi đoạn trên màn hình nên đứng yên đủ lâu để bạn nói hết câu. Rê chuột chậm và rõ, vì chuột là "ngón tay chỉ" cho giám khảo.

## Gửi BTC
- Gửi **một link** mở thẳng deck (đang chờ chọn chỗ host). Link phải mở được trên máy lạ mà không cần đăng nhập.
- Gửi kèm `prova-unihack.pdf` làm dự phòng. Bản PDF không có video: slide 7 trong PDF là slide "Live demo" tĩnh.
- Hỏi BTC: ai bấm chuyển slide (bạn cầm clicker hay người của BTC)? Nếu người của BTC bấm thì nói câu nối rồi gật đầu ra hiệu.

## Sáng 30/11 (8:00–9:20, lúc kiểm tra kỹ thuật)
- [ ] Nhờ BTC mở link trên máy chiếu, bấm tới slide 7 xem video có tự phát không. Nếu trình duyệt chặn tự phát thì bấm vào video một lần.
- [ ] Bấm thử tới slide 13 xem QR và logo có hiện đủ không.
- [ ] Đứng ở vị trí thuyết trình, kiểm tra nhìn thấy màn hình để nói theo video.

## 2 phút setup trên sân khấu
1. Xác nhận với BTC deck đang ở **slide 1** (bìa UNIHACK), toàn màn hình.
2. Nhận clicker, bấm thử một lần tới slide 2 rồi lùi lại slide 1.
3. Báo MC "đội sẵn sàng".

## Khi có sự cố
- **Video không phát:** bấm vào video một lần. Nếu vẫn không phát, nói ngắn: *"Phần demo là bản quay trên provaspace.app: người lạ mở /verify thấy chain xác nhận chủ sở hữu, rồi đăng ký một tài sản mới bằng ví của mình"*, rồi bấm sang slide 8.
- **Link không mở:** nhờ BTC mở bản PDF dự phòng, nói theo kịch bản và bỏ phần video.

## x402 trong Q&A
Không chạy live được trên máy BTC. Nếu giám khảo hỏi thì chỉ vào slide 9 (đã có lượt chạy thật, block 61,604,989) và trả lời theo `qa.md` câu 11, 13, 14. Nếu được dùng laptop riêng trong Q&A thì chạy lệnh sau trong terminal ở repo `fd-unihack`:
```bash
AGENT_PRIVATE_KEY=$(grep -E '^AGENT_PRIVATE_KEY=' .env | tail -1 | cut -d= -f2- | tr -d '\r') \
  node scripts/x402-agent/agent.mjs services/ai-service/app/assist/consumer.py python \
  https://provaspace.app/api/v1/x402/similarity/check --replay
```
