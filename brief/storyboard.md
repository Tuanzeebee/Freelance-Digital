# Prova — Storyboard video ra mắt · v1 (chờ duyệt)

> Nguồn: `brief/product-insights.md` (23/10/2026). Mọi cảnh chỉ dùng tính năng ✅, hoặc gắn nhãn "Sắp ra mắt" với 🚧. Không có cảnh nào dựa trên 📄.
> **Checkpoint:** duyệt file này → làm style frame (cảnh 3, 5, 9) → dựng từng cảnh.

---

## 0. Thông số chung

| Mục | Quyết định v1 |
|---|---|
| Thời lượng | ~82 giây |
| Khung hình | 16:9, 1920×1080, 30 fps (bản 9:16 cắt sau) |
| Tagline | **"Bằng chứng, không phải lời hứa."** · EN phụ: *Proof, not promises.* |
| Giọng đọc | **Không voiceover ở v1.** Chữ động (kinetic typography) tiếng Việt + nhạc. Lý do: Kokoro TTS không có giọng tiếng Việt; nếu cần VO thì thu giọng thật hoặc dùng TTS tiếng Việt khác, làm sau khi chốt hình. |
| Nhạc | Electronic / corporate-tech, ~120 BPM (1 nhịp = 0.5 s, 1 ô nhịp = 2 s). Cắt cảnh theo beat bằng `hyperframes beats`. |
| Màu | Nền `#FCFDFE` / navy `#0A2540` cho dải tối · cobalt `#0052FF` là màu nhấn duy nhất · emerald = đạt, amber = chờ, rose = lỗi |
| Font | Plus Jakarta Sans 800 cho headline (tracking chặt), 500 cho phụ đề · JetBrains Mono cho hash / mã kỹ thuật |
| Logo | `prova-logo.svg` (nền sáng), `prova-logo-white.svg` (nền navy) |
| Màn hình app | Đặt trong khung trình duyệt bo góc, bóng mềm, nghiêng 3D nhẹ khi vào cảnh, phẳng lại khi cần đọc chữ |
| Chuyển cảnh | Chủ yếu match-cut và zoom-through vào UI; tránh hiệu ứng "wipe" rẻ tiền |

---

## 1. Kịch bản theo cảnh

Ký hiệu nguồn: **S#** = shot quay màn hình (theo §6 của insights) · **🎨** = dựng animation.

### Hồi 1 — Vấn đề (0:00–0:12)

| # | Thời gian | Hình ảnh | Chữ trên màn hình | Nguồn | Ghi chú motion |
|---|---|---|---|---|---|
| 1 | 0:00–0:06 | Nền navy. Một icon file `.zip` rơi xuống giữa khung, rung nhẹ; dấu "?" mờ bay quanh | "Bạn trả tiền cho một file .zip." → "Bên trong là gì?" | 🎨 | Chữ hiện theo từng từ, khớp beat. Âm thanh: tick nhẹ mỗi từ |
| 2 | 0:06–0:12 | Chia đôi màn hình: trái **Người mua**, phải **Người bán**. Mỗi bên một bong bóng hội thoại | Trái: "Tôi trả tiền nhưng không biết mình nhận được gì." · Phải: "Tôi đăng sản phẩm, rồi thấy nó bị người khác đăng lại." | 🎨 | Hai bong bóng hiện lệch nhau 1 nhịp. Cuối cảnh, hai nửa trượt vào giữa, gom thành một điểm sáng cobalt |

### Hồi 2 — Prova xuất hiện (0:12–0:16)

| # | Thời gian | Hình ảnh | Chữ | Nguồn | Ghi chú |
|---|---|---|---|---|---|
| 3 | 0:12–0:16 | Điểm sáng nở thành logo Prova (gradient `#0052FF → #0035A0`), nền chuyển từ navy sang trắng | **Prova** · "Bằng chứng, không phải lời hứa." | 🎨 | Đây là "hero frame" — làm style frame trước. Có hit âm thanh khi logo khoá |

### Hồi 3 — Chợ tài sản số được kiểm định (0:16–0:43) · **trọng tâm video**

| # | Thời gian | Hình ảnh | Chữ | Nguồn | Ghi chú |
|---|---|---|---|---|---|
| 4 | 0:16–0:22 | Màn "Đăng bán": gõ tiêu đề, kéo thả `.zip` | "Người bán: kéo thả gói mã nguồn." | S2 | **Cắt khung để không lộ ô giá AVAX** (Q8) |
| 5 | 0:22–0:32 | Thanh tiến trình chạy qua từng bước; mỗi bước nổi một icon phủ lên: khiên → hộp kiểm cấu trúc → vân tay → ✓ xanh | "Quét virus." → "Kiểm tra cấu trúc." → "So trùng lặp với kho." → **"Đạt — trong vài giây."** | S3 + 🎨 | Style frame. Không viết "AI kiểm tra code chạy được" (M13 chưa có) |
| 6 | 0:32–0:38 | Tài khoản khác upload bản sao → thẻ từ chối hiện ra, có phần giải thích | "Đăng lại hàng của người khác?" → "Bị giữ lại. Kèm bằng chứng." | S4 | Zoom vào `ReasonCard`; viền thẻ chuyển rose |
| 7 | 0:38–0:43 | Lưới chợ tài sản cuộn chậm → mở chi tiết một asset, thấy "Báo cáo kiểm định" và cây thư mục | "Người mua thấy báo cáo kiểm định trước khi mua." | S1 → S5 | Match-cut từ một thẻ trong lưới vào trang chi tiết |

### Hồi 4 — Thuê freelancer có bằng chứng (0:43–1:06)

| # | Thời gian | Hình ảnh | Chữ | Nguồn | Ghi chú |
|---|---|---|---|---|---|
| 8 | 0:43–0:52 | Tua nhanh form đăng job → dừng ở gợi ý ngân sách → danh sách freelancer hiện lần lượt kèm % phù hợp | "Cần thuê người?" → "Gợi ý ngân sách theo giá thị trường Việt Nam." → "AI xếp hạng người phù hợp." | S6 → S7 | Chỉ dùng dữ liệu demo thật trên màn hình, **không** dùng số mockup cũ (97%, 128 freelancer). Không nói "AI giải thích lý do" (Q11) |
| 9 | 0:52–1:02 | Hợp đồng chuyển trạng thái "Đã ký"; zoom vào chuỗi SHA-256 → chuỗi hash tách ra thành các khối nối nhau (hash chain) | "Ký đúng một phiên bản." → "Sửa một chữ — phải ký lại." → "Mọi thay đổi đều để lại dấu vết." | S9 (cắt sát vùng ký + hash) → 🎨 | Style frame. **Không quay link Snowtrace/Fuji** (Q5) và không nhắc tên chain cụ thể |
| 10 | 1:02–1:06 | Kéo một thẻ task sang cột khác; chuông thông báo bên client nhảy số | "Theo dõi tiến độ theo thời gian thực." | S11 | Cảnh nhịp nhanh, chuẩn bị chuyển sang phần teaser |

### Hồi 5 — Sắp ra mắt (1:06–1:16)

Toàn bộ hồi này có nhãn pill amber **"Sắp ra mắt"** ở góc trên.

| # | Thời gian | Hình ảnh | Chữ | Nguồn | Ghi chú |
|---|---|---|---|---|---|
| 11 | 1:06–1:10 | Mã VietQR hiện ra trong khung checkout, điện thoại quét | "Thanh toán bằng VietQR theo từng đơn." → "Không cần ví crypto." | S12 + 🎨 | **Che nút "Giả lập đã thanh toán (dev)"**. Không nói "tiền được giữ an toàn / ký quỹ" (Q7) |
| 12 | 1:10–1:16 | File khiếu nại → máy tính lại hash → hai chuỗi hash so nhau, lệch → con dấu quyết định | "Khiếu nại? Máy kiểm lại file." → "Xử bằng dữ kiện, không bằng phỏng đoán." | 🎨 | Không quay màn admin/staff (đang mock) |

### Hồi 6 — Kết (1:16–1:22)

| # | Thời gian | Hình ảnh | Chữ | Nguồn | Ghi chú |
|---|---|---|---|---|---|
| 13 | 1:16–1:22 | Logo Prova trên nền navy, tagline, CTA | **Prova** · "Bằng chứng, không phải lời hứa." · `[URL / QR dẫn tới bản demo — cần bạn cung cấp]` | 🎨 | Nhạc kết đúng beat cuối, giữ khung 1.5 s trước khi tắt |

---

## 2. Quyết định mặc định đã chọn (cần bạn xác nhận)

| Câu hỏi mở | Chọn ở v1 | Lý do |
|---|---|---|
| Q9 — Luồng chính | **Chợ tài sản là trọng tâm** (27 s); thuê freelancer là phần phụ (23 s) | Chợ tài sản ✅ hoàn toàn, khớp tagline "kiểm định trước khi bán", và có cảnh "bắt bản sao" rất ăn hình |
| Q5 — Fuji | Dựng animation hash chain, không quay explorer, không nêu tên chain | Anchoring đang tắt trong compose, chưa có địa chỉ deploy Fuji |
| Q6/Q7 — VietQR | Đưa vào phần "Sắp ra mắt", không nói về giữ tiền | Mới có provider sandbox, mô hình giữ tiền chưa qua tư vấn pháp lý |
| Q13 — Nhãn DEMO trên hợp đồng | Cắt khung sát vùng ký + hash | Video không đưa ra tuyên bố nào về tiền ở cảnh này nên không gây hiểu lầm. Nếu bạn muốn giữ nguyên nhãn cho minh bạch thì đổi cũng dễ |
| Q8 — Ô giá AVAX | Cắt khung | Không cần sửa code trước khi quay |
| Q10 — Nhánh chưa merge | Quay từ `feature/contracts-dot2` | Không ảnh hưởng hình ảnh; nên chạy lại UAT trước khi quay |

## 3. Không được nói / không được quay

- "AI kiểm tra code chạy được", "build thử sản phẩm", "mint NFT", "ERC-721", "SBT"
- "Tiền của bạn luôn an toàn", "ký quỹ", "bảo hiểm giao dịch", "giữ tiền trung gian"
- Mọi số liệu từ landing page (`$12.4M`, `8,500+`, `98.6%`, `ISO 27001`…)
- Màn: landing, `presentation/*`, `wallet/*`, `EscrowView`, `admin/*`, dashboard chi tiêu / báo cáo tài chính

## 4. Ghi chú ngoài video

Landing page đang chứa các tuyên bố không có căn cứ (Q3). Nên sửa trước khi công bố video, vì người xem video thường sẽ bấm vào trang chủ ngay sau đó.

## 5. Bước tiếp theo

1. Bạn duyệt / sửa file này (đặc biệt là §2).
2. Quay 11 shot S1–S12 (trừ S10, S13 không dùng ở v1) theo §6 của insights.
3. Làm **style frame** cho cảnh 3, 5, 9 → duyệt màu, font, kiểu khung thiết bị.
4. Dựng lần lượt từng hồi, mỗi hồi xong thì preview và duyệt.
