# Prompt dựng video demo slide 7 (Remotion)

Dán nguyên phần dưới đường kẻ cho agent làm việc trong `D:/Cap2BlockChain/prova-launch-video`.

---

## Việc cần làm

Dựng một composition mới tên `UnihackDemo` từ hai bản quay màn hình thật của Prova. Video này tự phát trong slide 7 của deck UNIHACK, chiếu trên máy của BTC, **không có tiếng**. Diễn giả nói theo hình.

**Ràng buộc:**
- Không thêm dependency. Dùng `OffthreadVideo` của `remotion` (hoặc `@remotion/media`, đã cài sẵn).
- Tái dùng những gì đã có:
  - `src/prova/theme.ts`: màu `C`, font `SANS`/`MONO`, `EASE_OUT`, `SHADOW`.
  - `src/prova/components/BrowserFrame.tsx`, `Cursor.tsx`, `Words.tsx`.
  - `src/prova/v3/ui.tsx`: `Chip`, `FocusList`.
  - Thời lượng cảnh khai báo trong một `plan.json` riêng, giống `src/prova/v3`.
- Code đặt ở `src/prova/unihack/`, đăng ký trong `remotion/Root.tsx`.
- **Chỉ dùng hình quay thật.** Không vẽ lại UI, không bịa số liệu. Mọi chữ phủ lên phải khớp với số liệu đã kiểm ở mục "Sự thật".

## Nguồn

Chép hai file vào `public/unihack/` rồi đọc bằng `staticFile()`:

| File | Độ dài | Thông số | Nội dung |
|---|---|---|---|
| `C:/Users/nguye/Videos/Captures/UploadAssetsCanEdit.mp4` → `up.mp4` | 1:55 | 1920×1032, 49 fps | Đăng ký tài sản từ đầu đến cuối, mở trang chi tiết, trang verify, Snowtrace |
| `C:/Users/nguye/Videos/Captures/Verify.mp4` → `verify.mp4` | 0:48 | 1920×1032, 60 fps | Cùng tài sản đó: trang chi tiết, verify, Snowtrace tx (**không có trang chờ Cloudflare**), trang token, ví chủ sở hữu |

**Che thông tin riêng:** cắt bỏ 115 px trên cùng của cả hai nguồn. Phần này có thanh tab, thanh địa chỉ và bookmark (hộp thư Gmail, tên thư mục). Phần còn lại (1920×917) đặt vào `BrowserFrame`. Thanh địa chỉ vẽ lại bằng chữ, đúng URL thật của từng đoạn:
- Upload: `provaspace.app/?v=dashboard&tab=asset-upload`
- Verify: `provaspace.app/verify?asset=d8c7fccd-49f8-4a06-b3a6-bce9a06ce2d2`
- Snowtrace: `testnet.snowtrace.io/tx/0xf5ee22ac…12fa6`

## Sự thật (đã kiểm trực tiếp trên Fuji RPC, 26/11/2026)

| Mục | Giá trị |
|---|---|
| Mã tài sản (UUID) | `d8c7fccd-49f8-4a06-b3a6-bce9a06ce2d2` |
| Tên | Prova Analytics Dashboard – React Admin Dashboard UI |
| Tx đăng ký | `0xf5ee22ac12633151bdb515e58fbe570b2dcc6767eaac394419d2af6935112fa6` |
| Trạng thái | Success (status 1) |
| Block | 61,666,270, lúc 19:32:56 ngày 26/11/2026 (giờ VN) |
| From (người ký, trả gas) | `0x9d33…79f3`: ví của chính người bán |
| To | AssetRegistry v3 `0x0Cf7…E75A` (đã verify trên Snowtrace) |
| Sự kiện | Mint ERC-721 "Prova Asset (PROVA)" từ `0x0` tới `0x9d33…79f3`, tokenId `0xd4c7…70fc` |
| `ownerOf(tokenId)` hiện tại | `0x9d33…79f3`, khớp với "Ví chủ sở hữu" trên trang verify |

## Bảng cắt (mục tiêu khoảng 65 giây, 1920×1080, 30 fps)

Mốc nguồn tính bằng giây. Trước khi chốt, kiểm từng mốc bằng khung hình trong Studio và chỉnh ±1 s cho cắt đúng lúc màn hình đổi. Đoạn nào tua nhanh thì hiện badge nhỏ `×N` ở góc, để người xem biết đã tua.

| # | Ra (s) | Nguồn | Tốc độ | Hình | Phủ lên |
|---|---|---|---|---|---|
| 1 | 0–3 | up 0.0–6.0 | 2× | Form bước 1, đã điền tên tài sản | Headline: "Đăng ký một tài sản mới" |
| 2 | 3–10 | up 6.0–34.0 | 4× | Ba hộp thoại giấy phép: Cá nhân, Thương mại, Mở rộng | Chip: "3 mức giấy phép" |
| 3 | 10–13.5 | up 34.0–41.0 | 2× | Quay lại form, bấm tiếp | — |
| 4 | 13.5–20.5 | up 41.0–48.0 | 1× | Bước 3 "Kiểm định" quét xong, sang bước 4 "Đăng ký trên Blockchain" | Headline: "AI kiểm trùng: đạt" |
| 5 | 20.5–31.5 | up 48.0–59.0 | 1× | Ví mở "Transaction request" rồi bấm Confirm | Zoom vào popup ví. Chip: "Người bán tự ký, Prova không giữ key" |
| 6 | 31.5–33.5 | up 59.0–65.0 | 3× | Đang chờ xác nhận | Badge ×3 |
| 7 | 33.5–36.5 | up 65.0–68.0 | 1× | "Quyền sở hữu đã được ghi nhận" | Viền nhấn quanh dòng trạng thái |
| 8 | 36.5–42.5 | up 79.0–85.0 | 1× | Trang chi tiết tài sản, cuộn tới thẻ "Blockchain xác nhận quyền sở hữu" | — |
| 9 | 42.5–48.5 | up 86.0–90.0, giữ khung cuối 2 s | 1× | Trang verify: "Đang đọc hợp đồng AssetRegistry…" rồi xác nhận | Zoom vào "Ví chủ sở hữu 0x9d33…79f3". Chip: "Trình duyệt tự đọc chain" |
| 10 | 48.5–58.5 | verify 19.0–29.0 | 1× | Snowtrace tx | Zoom lần lượt: Success → From `0x9d33…79f3` (**cùng ví ở cảnh 9**: tô cùng màu nhấn để nối hai cảnh) → "Minted Prova Asset / ERC-721" |
| 11 | 58.5–61.5 | verify 32.0–35.0 | 1× | Trang token "Prova Asset (PROVA)" | — |
| 12 | 61.5–65.5 | React | — | Thẻ kết trên nền `C.bg` | "NFT trên Avalanche Fuji · block 61,666,270 · tx 0xf5ee…2fa6", dòng nhỏ "Tự kiểm: provaspace.app/verify" |

**Bỏ:** đoạn trang chờ Cloudflare "Performing security verification" (up 92–97). Snowtrace chỉ lấy từ `verify.mp4`. Bỏ luôn khung trắng khi chuyển trang (up 75, 85, 90–91; verify 12, 17–18, 42).

## Phong cách

Theo `style-notes.md`:
- Chuyển cảnh: hard cut. Riêng cảnh 9 → 10 dùng match cut trên địa chỉ ví.
- Zoom: ease-out expo, vào trong 8–12 frame, giữ ít nhất 1.5 s để người xem đọc kịp.
- Mỗi cảnh tối đa một headline, ≤ 6 từ, font Plus Jakarta Sans 800. Màu nhấn duy nhất là cobalt `#0052FF`. Địa chỉ và hash dùng `MONO`.
- Không nhạc, không tiếng tick.
- Chữ phủ đặt ở vùng trống, không che đúng chỗ đang cần đọc.
- Cỡ chữ ≥ 28 px, vì video chiếu trên máy chiếu hội trường.

## Xuất file

```bash
npx remotion render UnihackDemo out/unihack-demo-raw.mp4
ffmpeg -i out/unihack-demo-raw.mp4 -vf "scale=1920:1080,fps=30" -c:v libx264 -crf 26 -preset slow -an -movflags +faststart out/demo.mp4
```

Yêu cầu: dưới 15 MB, không có audio track. Sau đó chép `out/demo.mp4` sang `D:/Cap2BlockChain/fd-unihack/docs/presentations/unihack-2026/assets/demo.mp4`.

## Tự kiểm trước khi bàn giao

1. `ffprobe out/demo.mp4`: 1920×1080, 30 fps, 60–70 s, không có audio stream, dưới 15 MB.
2. Trích một khung mỗi giây thành ảnh ghép, rồi kiểm:
   - không còn bookmark, hộp thư hay trang Cloudflare;
   - không có khung trắng;
   - mọi hash và địa chỉ hiện trên hình khớp bảng "Sự thật".
3. Mở `prova-unihack.html` ở slide 7 sau khi chép file: video tự phát, rời slide thì dừng.
