# Demo runbook (video 1:02, phát trong slide 7)

Thể lệ chung kết: **2 phút setup, 5 phút thuyết trình (không được vượt), 5 phút Q&A**. MC nhắc khi còn 1 phút.
BTC chiếu slide **từ link online trên máy của họ**, nên không demo live và không Alt+Tab được.
Demo là **video quay sẵn**, tự phát khi bấm sang slide 7. Bạn đứng nói theo video. Video không cần tiếng.

## Video phải đạt
- File `assets/demo.mp4` (đặt cạnh `prova-unihack.html`). Khi chưa có file, slide 7 hiện slide "Live demo" cũ.
- **1920×1080, dài 1:02, không tiếng**, H.264, 3,6 MB (bản dựng 26/11).
- Quay **thật** trên `provaspace.app` (Fuji testnet). Góc trái trên của slide đã có nhãn "Recorded on provaspace.app, Avalanche Fuji testnet". Chữ phủ trong video chỉ dùng số liệu đã kiểm ở bảng dưới.

## Bản quay và cách dựng
- Đã quay ngày 26/11: `Videos/Captures/UploadAssetsCanEdit.mp4` (đăng ký) và `Verify.mp4` (xem lại tài sản, Snowtrace).
- Dựng bằng Remotion trong `prova-launch-video`, theo prompt ở `demo-video-prompt.md` (bảng cắt 12 cảnh, che thanh bookmark, bỏ trang chờ Cloudflare).
- Xong thì chép `demo.mp4` vào `docs/presentations/unihack-2026/assets/`, mở `prova-unihack.html`, bấm tới slide 7 để xem thử. Sau đó chạy `bash scripts/publish-pitch.sh`, build lại web và deploy.

## Tài sản trong video (đã kiểm trên Fuji RPC)
| Mục | Giá trị |
|---|---|
| Mã tài sản | `d8c7fccd-49f8-4a06-b3a6-bce9a06ce2d2` (Prova Analytics Dashboard – React Admin Dashboard UI) |
| Tx đăng ký | [`0xf5ee22ac…35112fa6`](https://testnet.snowtrace.io/tx/0xf5ee22ac12633151bdb515e58fbe570b2dcc6767eaac394419d2af6935112fa6), Success, block 61,666,270, 19:32:56 26/11 |
| Người ký | `0x9d33…79f3` (ví người bán), gửi tới AssetRegistry v3 `0x0Cf7…E75A` |
| NFT | Mint "Prova Asset (PROVA)", tokenId `0xd4c7…70fc`; `ownerOf` hiện là `0x9d33…79f3` |

## Kịch bản video (đăng ký trước, xem lại sau)
| Giây trong video | Màn hình | Lời bạn nói trên sân khấu |
|---|---|---|
| 0:00–0:14 | Form đăng ký, ba hộp thoại giấy phép (tua 4×) | "Mình đăng ký một tài sản mới: một bộ dashboard React. Người bán chọn ba mức giấy phép, mỗi mức một giá." |
| 0:14–0:24 | Bước "Kiểm định" quét xong, sang bước đăng ký on-chain | "AI so với toàn bộ kho. Không trùng, đạt." |
| 0:24–0:32 | Ví mở "Transaction request", bấm Confirm | "Bước cuối là lên chain. Chính người bán ký từ ví của mình. Prova không giữ key của ai." |
| 0:32–0:37 | Chờ xác nhận (tua 3×), hiện "Quyền sở hữu đã được ghi nhận" | "Vài giây trên Avalanche, quyền sở hữu đã được ghi nhận." |
| 0:37–0:49 | Trang chi tiết tài sản, rồi `/verify?asset=d8c7fccd-…` | "Giờ mở lại chính tài sản đó. Trang verify không cần đăng nhập: trình duyệt tự đọc contract trên Avalanche, không hỏi server của tụi mình." |
| 0:49–0:58 | Snowtrace tx, trang token PROVA | "Và trên Snowtrace: giao dịch thành công, gửi từ đúng ví chủ sở hữu lúc nãy, mint ra một NFT. Ai cũng mở được." |
| 0:58–1:02 | Thẻ kết: block và mã giao dịch | "Xong: thêm một tài sản có bằng chứng trên chain." |

## Gửi BTC
- Gửi **một link** mở thẳng deck: `https://provaspace.app/pitch?s=1`. Link phải mở được trên máy lạ mà không cần đăng nhập.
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
- **Video không phát:** bấm vào video một lần. Nếu vẫn không phát, nói ngắn: *"Phần demo là bản quay trên provaspace.app: mình đăng ký một tài sản mới, ký từ ví của mình, rồi mở trang verify và Snowtrace thấy chain xác nhận đúng ví đó là chủ sở hữu"*, rồi bấm sang slide 8.
- **Link không mở:** nhờ BTC mở bản PDF dự phòng, nói theo kịch bản và bỏ phần video.

## x402 trong Q&A
Không chạy live được trên máy BTC. Nếu giám khảo hỏi thì chỉ vào slide 9 (đã có lượt chạy thật, block 61,604,989) và trả lời theo `qa.md` câu 11, 13, 14. Nếu được dùng laptop riêng trong Q&A thì chạy lệnh sau trong terminal ở repo `fd-unihack`:
```bash
AGENT_PRIVATE_KEY=$(grep -E '^AGENT_PRIVATE_KEY=' .env | tail -1 | cut -d= -f2- | tr -d '\r') \
  node scripts/x402-agent/agent.mjs services/ai-service/app/assist/consumer.py python \
  https://provaspace.app/api/v1/x402/similarity/check --replay
```
