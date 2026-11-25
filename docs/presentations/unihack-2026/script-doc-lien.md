# Prova · kịch bản đọc liền (UNIHACK Final Demo Day)

Thể lệ: **2 phút setup, 5 phút thuyết trình (không được vượt), 5 phút Q&A**. MC nhắc khi còn 1 phút. Ban giám khảo chấm ngay sau phần của đội.
Kịch bản này dài khoảng **4:10**, chừa khoảng 50 giây cho lúc chờ giao dịch và lúc hồi hộp nói chậm lại.

Đọc từ trên xuống. Mỗi slide có ba phần:
- **[Bấm]**: thao tác.
- Lời nói: chữ thường.
- **→ Nối sang:** câu cuối dùng để chuyển slide. Nói câu nối rồi mới bấm, để người nghe đi theo bạn chứ không phải theo slide.

Ký hiệu khi đọc:
- `/` ngắt hơi ngắn.
- `//` dừng 1 nhịp.
- **Chữ đậm**: nhấn giọng.
- *(trong ngoặc)*: không đọc.

Các bước demo chi tiết nằm ở `demo-runbook.md`.

## Mốc giờ và luật "còn 1 phút"
| Hết slide | Đồng hồ đã chạy |
|---|---|
| 4 Thesis | 1:02 |
| 7 Live demo | 2:52 |
| 9 Agents pay | 3:27 |
| 11 Built for real | 3:54 |
| 13 Close | khoảng 4:10 |

**Khi MC nhắc "còn 1 phút"** (tức đồng hồ ở 4:00):
- Nếu bạn đang ở slide 11 trở đi: cứ nói tiếp bình thường.
- Nếu bạn còn ở slide 8–10: nói nốt câu đang nói, bấm **End** (nhảy thẳng tới slide 13; nếu người của BTC bấm thì nhờ họ chuyển tới slide cuối) và nói câu kết. Phải bỏ slide 9 thì nói thêm một câu: *"Ngoài ra AI agent đã trả tiền theo lượt bằng USDC trên Avalanche, mình sẵn sàng nói thêm trong Q&A."*
- Nếu video ở slide 7 còn đang chạy: bấm sang luôn, không cần chờ video hết.

---

## Slide 1 · Bìa UNIHACK *(trong 2 phút setup)*

*(BTC chiếu deck từ link online trên máy của họ. Slide này để sẵn suốt lúc setup. Không nói gì. Khi MC mời bắt đầu thì nhìn ban giám khảo, mỉm cười.)*

**[Bấm → slide 2]**

---

## Slide 2 · Cover *(0:12)*

Xin chào ban giám khảo. / Mình là Tuấn, sinh viên Đại học Duy Tân.
Đây là **Prova**, / tụi mình xây trong 30 ngày UNIHACK trên **Avalanche**. //

**→ Nối sang:** Nhưng trước khi nói Prova là gì, / mình muốn kể một chuyện mình thấy gần như mỗi ngày.

**[Bấm → slide 3]**

---

## Slide 3 · Problem: câu chuyện nhóm Zalo *(0:30)*

Trước khi làm Prova, / mình hay lướt các nhóm Zalo mua bán source code.
Cảnh quen lắm. / Chuyển khoản xong, / người bán **im lặng**.
Hoặc nhận được code / thì không giống quảng cáo, / chạy không lên. / Nhắn hỏi thì được trả lời: / *"muốn hỗ trợ cài đặt thì trả thêm"*.
Có khi bộ code vừa mua, / tuần sau đã thấy người khác **bán lại rẻ hơn**. //
Lúc cãi nhau, / bằng chứng duy nhất là **ảnh chụp màn hình**. / Mà ảnh thì / ai cũng sửa được. //

**→ Nối sang:** Vậy cái thiếu ở đây là gì?

**[Bấm → slide 4]**

---

## Slide 4 · Thesis: vì sao Avalanche *(0:20)*

Cái thiếu không phải thêm một chợ nữa, / mà là **một nơi ghi lại sự thật / không ai sửa được**.
Nên tụi mình chọn **Avalanche**. / **Avalanche là lớp niềm tin** của Prova.
Ai làm ra sản phẩm, / giao gì, / lúc nào, / đều nằm trên chain, / ai cũng tự kiểm được trên Snowtrace.
Xác nhận trong vài giây, / phí thấp, / đủ để ghi cho từng đơn nhỏ. / Còn tiền thật / vẫn đi bằng VND. //

**→ Nối sang:** Cụ thể nó chạy thế nào?

**[Bấm 2 lần → slide 6]** *(bỏ qua slide 5)*

---

## Slide 6 · How it works *(0:20)*

Người bán upload, / AI so với toàn bộ kho.
Qua kiểm tra, / Prova ký xác nhận: / *"nội dung này đã qua kiểm tra"*.
Rồi **chính người bán** gửi giao dịch từ ví của họ, / contract mint ra một NFT.
Prova **không giữ key** của ai cả. / Và ai cũng kiểm lại được ở trang verify. //

**→ Nối sang:** Nói thì dễ, / nên mình cho mọi người xem bản quay trên provaspace.app.

**[Bấm → slide 7, video tự phát]**

---

## Slide 7 · Demo, video quay sẵn *(1:30, video tự phát; bạn nói theo màn hình)*

*(Nhìn màn hình, nói khi thấy đúng cảnh. Thời điểm trong video ghi ở `demo-runbook.md`.)*

*(Cửa sổ ẩn danh, trang verify.)*
Mình đóng vai **một người lạ**: / không đăng nhập, / không tài khoản.

*(Chuột chỉ vào "Blockchain xác nhận quyền sở hữu".)*
Trang này / trình duyệt tự đọc contract trên Avalanche, / **không hỏi server của tụi mình**.

*(Snowtrace mở ra.)*
Và đây là NFT của tài sản này trên Snowtrace, / ai cũng mở được. //

*(Trang tài sản mới, bấm đăng ký, ký ví.)*
Giờ mình đăng ký một tài sản mới / vừa qua AI kiểm trùng, / ký từ ví của chính mình.

*(Đang chờ xác nhận.)*
Prova chỉ ký rằng nội dung đã qua kiểm tra. / Giao dịch là của người bán. / Xác nhận trên Avalanche / chỉ mất vài giây.

*(Hiện "đã đăng ký".)*
Xong: / thêm một tài sản có bằng chứng trên chain. //

**→ Nối sang:** Đó là thứ thay cho tấm ảnh chụp màn hình lúc nãy.

**[Bấm → slide 8]** *(bấm được cả khi video chưa chạy hết)*

> **Video không phát:** bấm vào video một lần. Vẫn không được thì nói: *"Phần demo là bản quay trên provaspace.app: người lạ mở trang verify thấy chain xác nhận chủ sở hữu, rồi đăng ký một tài sản mới bằng ví của mình"*, rồi bấm sang slide 8.

---

## Slide 8 · On Avalanche *(0:15)*

Trên Avalanche Fuji có ba thứ, / cả ba đều verify trên Snowtrace.
**AssetRegistry**: / mỗi tài sản là một NFT trong ví người bán.
**ProvaEscrow**: / escrow trên testnet.
Và **anchor**: / ghi lịch sử đơn hàng và tranh chấp. / Sửa một sự kiện cũ, / là bằng chứng **gãy ngay**. //

**→ Nối sang:** Và người dùng Prova / không chỉ là con người.

**[Bấm → slide 9]**

---

## Slide 9 · Agents pay per check *(0:20)*

Một **AI agent**, / không tài khoản, / gọi API kiểm trùng.
Prova trả về **402 Payment Required**, / giá 0,01 USDC.
Agent tự ký, / AI chạy xong Prova mới thu, / và tiền đi **trên Avalanche**.
Đây là lượt chạy thật trên provaspace.app. / Gửi lại payment cũ? / Bị từ chối. //

**→ Nối sang:** Vậy sao tiền thật lại không đi trên chain?

**[Bấm → slide 10]**

---

## Slide 10 · Built to ship in Vietnam *(0:15)*

Vì theo Nghị định 52, / giữ tiền người mua cần giấy phép trung gian thanh toán.
Nên tiền thật đi VietQR bằng VND, / còn **Avalanche giữ bằng chứng**.
**Avalanche là lớp niềm tin, / không phải lớp tiền.** //

**→ Nối sang:** Và đây không phải bản mock cho cuộc thi.

**[Bấm → slide 11]**

---

## Slide 11 · Built for real *(0:12)*

11 service backend, / load test 500 người dùng đồng thời không lỗi, / hơn 2.000 test.
Web đang chạy ở provaspace.app, / app Android đang closed testing trên Google Play. //

**→ Nối sang:** Tiếp theo là / metadata cho NFT, / x402 cho matching và định giá, / và mainnet.

**[Bấm → slide 12, rồi bấm tiếp ngay → slide 13]** *(slide 12 chỉ lướt qua khi nói câu nối)*

---

## Slide 13 · Close *(0:08)*

**Đừng tin lời tụi mình.** // Quét mã này, / tự kiểm trên Avalanche.
Cảm ơn **team1 Vietnam**, / **Avalanche** / và ban giám khảo. //

*(Đứng yên, để slide này suốt 5 phút Q&A. Câu trả lời mẫu ở `qa.md`. Hỏi về x402 thì nhờ lùi về slide 9, trên đó có lượt chạy thật.)*

---

## Từ nối dự phòng (khi quên câu nối)
- Sang ý mới: *"Vậy thì…"*, *"Và đó là lý do…"*, *"Cụ thể là…"*
- Sang demo hay bằng chứng: *"Nói thì dễ, nên…"*, *"Mình cho mọi người xem…"*
- Nhắc lại câu chuyện: *"Nhớ chuyện ảnh chụp màn hình lúc nãy không?"*
- Kết một ý: *"Tóm lại là…"*, *"Nói ngắn gọn…"*

## Ghi nhớ trên sân khấu
- **Sợi chỉ xuyên suốt:** *ảnh chụp màn hình sửa được, Avalanche thì không.* Nói ở slide 3, gọi lại ở cuối demo.
- Câu chuyện Zalo: kể bằng lời của bạn, chỉ kể điều bạn thật sự thấy. Không nêu tên nhóm hay người, không đưa số liệu lừa đảo.
- Đừng hứa quá: AI kiểm **tính nguyên bản**, không kiểm code có chạy được hay không. Bị hỏi thì xem Q&A câu 15.
- Không được vượt giờ: chậm thì cắt theo luật "còn 1 phút" ở đầu file, **không nói nhanh hơn**.
- Tập to tiếng ít nhất 3 lần với đồng hồ bấm giờ, lần cuối tập với đúng link online và video sẽ chiếu hôm thi, nói khớp theo video ở slide 7.
