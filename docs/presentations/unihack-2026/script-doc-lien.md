# Prova · kịch bản đọc liền (UNIHACK Final Demo Day)

Đọc từ trên xuống, không cần nhìn bảng. Mỗi slide có ba phần:
- **[Bấm]**: thao tác.
- Lời nói: chữ thường.
- **→ Nối sang:** câu cuối dùng để chuyển slide. Nói câu nối rồi mới bấm, để người nghe đi theo bạn chứ không phải theo slide.

Ký hiệu khi đọc:
- `/` ngắt hơi ngắn.
- `//` dừng 1 nhịp (khoảng 1 giây).
- **Chữ đậm**: nhấn giọng.
- *(trong ngoặc)*: không đọc.

Tổng khoảng **5 phút**. Mặc định bấm qua slide 5. Nói cả slide 5 thì thành 5:25. Bản đầy đủ thời gian nằm ở `pitch-script.md`, các bước demo ở `demo-runbook.md`.

---

## Slide 1 · Bìa UNIHACK *(0:00, để sẵn khi MC giới thiệu)*

*(Không nói gì. Đứng thẳng, nhìn ban giám khảo, mỉm cười. Khi MC mời thì bước lên.)*

**[Bấm → slide 2]**

---

## Slide 2 · Cover *(0:15)*

Xin chào ban giám khảo và mọi người. / Mình là Tuấn, sinh viên Đại học Duy Tân.
Đây là **Prova**, / sản phẩm tụi mình xây trong 30 ngày UNIHACK trên **Avalanche**: / bằng chứng rằng bạn là người làm ra nó **trước tiên**. //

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
Ai làm ra sản phẩm, / giao gì, / lúc nào, / đều nằm trên chain, / và ai cũng tự kiểm được trên Snowtrace.
Giao dịch xác nhận trong vài giây, / phí thấp, / đủ để ghi cho từng đơn nhỏ.
Còn tiền thật / vẫn đi bằng VND. //

**→ Nối sang:** Cụ thể nó chạy thế nào, / mình đi qua sáu bước.

**[Bấm 2 lần → slide 6]** *(bỏ qua slide 5)*

> **Nếu còn dư giờ, nói slide 5 (0:20) thay vì bấm 2 lần:**
> Prova có ba phần. / Một marketplace bán code, design và thuê freelancer. / AI kiểm tra tính nguyên bản trước khi được đăng bán. / Và bằng chứng on-chain: / tài sản thành một NFT nằm trong ví của chính người bán.
> **→ Nối sang:** Ba phần đó nối với nhau qua sáu bước. **[Bấm → slide 6]**

---

## Slide 6 · How it works *(0:25)*

Người bán upload. / AI so với toàn bộ kho.
Qua kiểm tra / thì Prova ký một chữ ký EIP-712, / nghĩa là: *"nội dung này đã qua kiểm tra"*.
Rồi **chính người bán** gửi giao dịch từ ví của họ, / và contract mint ra một NFT.
Prova **không giữ key** của người bán. / Prova chỉ xác nhận, / còn tài sản là của bạn.
Và bất kỳ ai / cũng kiểm lại được ở trang verify. //

**→ Nối sang:** Nói thì dễ, / nên giờ mình cho mọi người xem trực tiếp.

**[Bấm → slide 7, rồi chuyển sang trình duyệt]**

---

## Slide 7 · Live demo *(2:00, làm theo `demo-runbook.md`)*

*(Tab 2: tài sản đã qua AI kiểm trùng. Bấm đăng ký on-chain.)*
Tài sản này vừa qua AI kiểm trùng. / Giờ mình đăng ký nó lên **Avalanche**, / ký từ ví của chính mình.

*(Ký trong ví, chờ vài giây.)*
Trong lúc chờ: / Prova chỉ ký rằng nội dung đã qua kiểm tra. / Còn giao dịch / là của người bán. //

*(Xác nhận xong, chuyển sang Tab 3, cửa sổ ẩn danh, mở `/verify?asset=…`.)*
Giờ mình đóng vai **một người lạ**. / Không đăng nhập, / không tài khoản.

*(Chỉ vào dòng "Blockchain xác nhận quyền sở hữu".)*
Trang này / trình duyệt tự đọc contract trên Avalanche, / **không hỏi server của tụi mình**.

*(Bấm link "Giao dịch" sang Snowtrace, chỉ vào event Transfer.)*
Và đây là trên Snowtrace: / NFT vừa được mint / vào đúng ví người bán. //

**→ Nối sang:** Đó là thứ thay cho tấm ảnh chụp màn hình lúc nãy.

**[Quay lại slide, bấm → slide 8]**

> **Nếu demo lỗi:** đừng sửa trên sân khấu. Nói: *"Mạng hội trường hơi chậm, mình mở bản đã đăng ký sẵn"*, rồi mở thẳng `/verify?asset=` của tài sản dự phòng. Nếu vẫn không được thì mở video dự phòng.

---

## Slide 8 · On Avalanche *(0:20)*

Nhớ mấy tấm ảnh chụp màn hình lúc nãy không? // **Đây là thứ thay cho nó.**
Trên Avalanche Fuji có ba thứ, / cả ba đều verify trên Snowtrace.
**AssetRegistry**: mỗi tài sản là một NFT ERC-721 / trong ví người bán.
**ProvaEscrow**: escrow trên testnet.
Và **anchor**: / ghi Merkle root của lịch sử đơn hàng và tranh chấp. / Sửa một sự kiện cũ, / là bằng chứng **gãy ngay**. //

**→ Nối sang:** Và người dùng Prova / không chỉ là con người.

**[Bấm → slide 9]**

---

## Slide 9 · Agents pay per check *(0:25)*

Một **AI agent**, / không tài khoản, / gọi API kiểm trùng của Prova.
Prova trả về mã **402 Payment Required**, / kèm giá: / 0,01 USDC.
Agent tự ký chuyển USDC. / AI chạy xong, / Prova mới thu tiền, / và tiền đi **trên Avalanche**.
Đây là lượt chạy thật trên provaspace.app, / block này / ở trên Snowtrace.
Gửi lại đúng payment cũ? / Bị từ chối. //

**→ Nối sang:** Tới đây chắc mọi người sẽ hỏi: / sao tiền thật lại không đi trên chain?

**[Bấm → slide 10]**

> **Nếu còn giờ và mạng tốt:** chạy lệnh x402 trong terminal (30 giây, lệnh có trong `demo-runbook.md`) thay cho phần nói ở trên, rồi bấm vào link Snowtrace mà lệnh in ra.

---

## Slide 10 · Built to ship in Vietnam *(0:20)*

Vì tụi mình làm để **chạy thật ở Việt Nam**.
Theo Nghị định 52, / giữ tiền của người mua / cần giấy phép trung gian thanh toán.
Nên tiền thật đi bằng VietQR, / bằng VND. / Còn **Avalanche giữ bằng chứng**, / ghi rõ là testnet.
**Avalanche là lớp niềm tin, / không phải lớp tiền.** / Lên mainnet khi luật cho phép. //

**→ Nối sang:** Và đây không phải một bản mock cho cuộc thi.

**[Bấm → slide 11]**

---

## Slide 11 · Built for real *(0:15)*

11 service backend. / Load test 500 người dùng đồng thời, / không lỗi.
Hơn 2.000 test. / Web đang chạy ở provaspace.app, / app Android đang closed testing trên Google Play, / và có MCP server cho Claude và ChatGPT. //

**→ Nối sang:** Bước tiếp theo của tụi mình:

**[Bấm → slide 12]**

---

## Slide 12 · What's next *(0:05)*

metadata cho NFT, / đưa x402 sang matching và định giá, / và mainnet. //

**→ Nối sang:** Còn bây giờ, / mình chỉ xin một điều.

**[Bấm → slide 13]**

---

## Slide 13 · Close *(0:10)*

**Đừng tin lời tụi mình.** // Quét mã này, / tự kiểm trên Avalanche.
Cảm ơn **team1 Vietnam**, / cảm ơn **Avalanche**, / và cảm ơn ban giám khảo đã lắng nghe. //

*(Đứng yên, để slide này suốt phần Q&A. Câu trả lời mẫu ở `qa.md`.)*

---

## Từ nối dự phòng (khi quên câu nối)
- Sang ý mới: *"Vậy thì…"*, *"Và đó là lý do…"*, *"Cụ thể là…"*
- Sang demo hay bằng chứng: *"Nói thì dễ, nên…"*, *"Mình cho mọi người xem…"*
- Nhắc lại câu chuyện: *"Nhớ chuyện ảnh chụp màn hình lúc nãy không?"*
- Kết một ý: *"Tóm lại là…"*, *"Nói ngắn gọn…"*

## Ghi nhớ trên sân khấu
- **Sợi chỉ xuyên suốt:** *ảnh chụp màn hình sửa được, Avalanche thì không.* Nói ở slide 3, gọi lại ở slide 7 và slide 8.
- Câu chuyện Zalo: kể bằng lời của bạn, chỉ kể điều bạn thật sự thấy. Không nêu tên nhóm hay người, không đưa số liệu lừa đảo.
- Đừng hứa quá: AI kiểm **tính nguyên bản**, không kiểm code có chạy được hay không. Bị hỏi thì xem Q&A câu 15.
- Hết giờ mà chưa xong: bỏ slide 12, nói thẳng câu kết ở slide 13.
- Tập to tiếng ít nhất 3 lần, bấm giờ. Lần cuối tập với đúng laptop và đúng tab sẽ mở hôm thi.
