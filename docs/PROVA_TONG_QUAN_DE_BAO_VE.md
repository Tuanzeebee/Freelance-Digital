# PROVA — TỔNG QUAN DỰ ÁN DÙNG ĐỂ TRÌNH BÀY VÀ BẢO VỆ

> **Tên đầy đủ:** Freelance Digital Assets Platform  
> **Tên sản phẩm:** Prova  
> **Cách hiểu ngắn nhất:** Marketplace giải quyết khoảng trống niềm tin khi thuê freelancer và giao dịch tài sản số: người mua sợ mất tiền, người bán sợ làm xong nhưng không được trả.  
> **Phạm vi đồ án:** Ưu tiên công việc và tài sản kỹ thuật số như thiết kế web, frontend, mã nguồn, component, plugin và template.  
> **Cập nhật theo tài liệu nội bộ và frontend:** 18/09/2026  
> **Lưu ý:** Đây là tài liệu trình bày dễ hiểu, không phải tư vấn pháp lý hay cam kết rằng mọi tính năng mô tả đều đã production-ready.

---

## 1. Câu trả lời ngắn nhất khi thầy hỏi “Dự án của em làm gì?”

### Bản 30 giây

> **Prova là marketplace dành cho công việc và tài sản số, giải quyết nỗi sợ lớn nhất của hai bên: Client/Buyer sợ trả tiền nhưng nhận sai hoặc không nhận được sản phẩm; Freelancer/Seller sợ đã làm xong và giao file nhưng không nhận được tiền. Prova hướng tới việc giữ tiền bằng escrow, ghi lại quá trình bàn giao và chỉ giải ngân khi điều kiện được xác nhận. AI giúp tìm đúng người, còn kiểm định và blockchain bổ sung bằng chứng về chất lượng, giao dịch và nguồn gốc.**

### Một câu định vị dễ nhớ

> **Prova giúp hai bên giao dịch tài sản số mà không phải đặt toàn bộ niềm tin vào nhau.**

### Ví dụ đời thường

Có thể hình dung Prova là sự kết hợp của:

- một **chợ việc làm freelance** để Client đăng dự án và freelancer gửi đề xuất;
- một **chợ bán hàng số** để mua mã nguồn, component hoặc template làm sẵn;
- một **két tiền trung gian** chỉ giải ngân khi điều kiện giao dịch được đáp ứng;
- một **biên bản giao nhận số** ghi lại ai giao gì, vào lúc nào và theo thỏa thuận nào;
- một **trợ lý AI** giúp hiểu yêu cầu, tham khảo giá và xếp hạng người phù hợp;
- một **trung tâm kiểm định** kiểm tra đầu ra số;
- và một **sổ ghi nhận khó sửa** để hỗ trợ xác minh giao dịch và nguồn gốc khi có tranh chấp.

---

## 2. Bản trình bày 2–3 phút

> Vấn đề trung tâm của giao dịch tài sản số là hai bên không đủ tin nhau. Client hoặc Buyer sợ trả tiền nhưng nhận sản phẩm sai cam kết, không sử dụng được hoặc không có quyền sử dụng rõ ràng. Freelancer hoặc Seller lại sợ đã dành nhiều ngày hoàn thành và giao file nhưng bị chậm trả, quỵt tiền hoặc phải tự chứng minh mình đã bàn giao đúng khi có tranh chấp. Với file số, việc sao chép diễn ra gần như tức thời và rất khó thu hồi sau khi đã gửi.
>
> Prova được thiết kế để thu hẹp khoảng trống niềm tin đó. Client có thể đăng job, ví dụ “Thiết kế landing page cho ứng dụng AI”, còn freelancer gửi proposal và làm theo milestone. Trong mô hình mục tiêu, trước khi công việc bắt đầu, tiền được khóa trong escrow; sau khi freelancer bàn giao và điều kiện nghiệm thu được xác nhận, tiền mới được giải ngân. Nếu phát sinh tranh chấp, hệ thống có brief, proposal, milestone, phiên bản bàn giao và lịch sử giao dịch làm căn cứ.
>
> Nếu nhu cầu đã có sản phẩm làm sẵn, Buyer có thể mua source code, component, plugin hoặc template. Hệ thống kiểm tra file, phát hiện dấu hiệu sao chép và thử xác minh sản phẩm có hoạt động như mô tả hay không. Đây là lớp ngoài blockchain, vì blockchain không thể tự biết code có build được, có malware hay người mint có thật sự là tác giả.
>
> Blockchain chỉ làm phần phù hợp với nó: ghi nhận giao dịch, trạng thái, mã băm và thời điểm theo cách khó sửa. NFT hoặc bản ghi on-chain hỗ trợ provenance và quyền đã được nền tảng xác định, nhưng không tự chứng minh bản quyền ngoài đời thực. Vì vậy, Prova không được kể như “AI + NFT + blockchain”, mà là **một marketplace giảm rủi ro mất tiền bằng escrow, bằng chứng bàn giao, kiểm định ngoài chuỗi và cơ chế tranh chấp rõ ràng**.

---

## 3. Vấn đề Prova muốn giải quyết

### 3.1. Vấn đề của Client khi thuê freelancer

Khi cần làm một dự án, Client thường gặp bốn khó khăn:

- không biết viết brief thế nào để freelancer hiểu đúng;
- khó ước lượng ngân sách và thời gian hợp lý;
- có quá nhiều hồ sơ nhưng khó biết ai thực sự phù hợp với kỹ năng cần thiết;
- lo trả tiền nhưng sản phẩm bàn giao chậm, thiếu hoặc không đúng yêu cầu.

### 3.2. Vấn đề của freelancer

- mất thời gian tìm job phù hợp giữa nhiều tin không liên quan;
- yêu cầu của Client có thể mơ hồ hoặc ngân sách không thực tế;
- khó chứng minh năng lực và quyền sở hữu đối với sản phẩm mình làm;
- rủi ro lớn nhất là **đã làm xong và bàn giao nhưng không chắc chắn được thanh toán**;
- khi có tranh chấp, freelancer phải tự chứng minh mình đã làm đúng phạm vi và giao đúng thời điểm.

### 3.3. Vấn đề của người mua tài sản số

Khác với sản phẩm vật lý, tài sản số như **source code, UI template, plugin hoặc game asset** thường khó được kiểm tra đầy đủ trước khi thanh toán. Người mua phải dựa phần lớn vào mô tả, bản demo và cam kết của người bán, tạo ra tình trạng **bất cân xứng thông tin**.

Điều này dẫn đến một rủi ro rất thực tế:

> **Người mua có thể đã trả tiền nhưng chỉ sau khi nhận sản phẩm mới phát hiện tài sản không đúng như cam kết.**

Ví dụ:

- mua source code nhưng **không build hoặc chạy được** do thiếu dependency, file cấu hình hoặc thành phần quan trọng;
- mua template nhưng phát hiện **sản phẩm bị sao chép hoặc người bán không có quyền bán**;
- nội dung thực tế **khác với mô tả hoặc bản demo**;
- source code chứa **malware, backdoor hoặc API key/secret**, gây rủi ro cho hệ thống của người mua;
- **license không rõ ràng**, khiến người mua không biết mình có quyền sử dụng, chỉnh sửa hoặc thương mại hóa hay không;
- khi xảy ra tranh chấp, người mua **khó chứng minh sản phẩm không đúng cam kết** và khó yêu cầu hoàn tiền.

Vì vậy, người mua không chỉ “khó chọn sản phẩm”, mà có thể **mất tiền, mất thời gian, mua nhầm tài sản không sử dụng được và khó đòi lại quyền lợi**.

> **Vấn đề cốt lõi phía Buyer: phải trả tiền cho một tài sản chưa thể xác minh đầy đủ về chất lượng, nguồn gốc, quyền sử dụng và mức độ đúng với cam kết của người bán.**

### 3.4. Vấn đề của freelancer/seller khi bàn giao tài sản số

Đối với freelancer hoặc seller, rủi ro lớn nhất không chỉ là bị sao chép mà là **đã hoàn thành và bàn giao sản phẩm nhưng không chắc chắn nhận được tiền**.

Một giao dịch thiếu cơ chế bảo vệ có thể diễn ra như sau:

```text
Freelancer làm sản phẩm
        ↓
Gửi file cho khách
        ↓
Khách đã nhận và có thể sao chép file
        ↓
Phát sinh tranh chấp hoặc chậm thanh toán
        ↓
Freelancer phải tự chứng minh mình đã hoàn thành nghĩa vụ
```

Điều này đặc biệt nghiêm trọng với tài sản số vì file có thể được sao chép và chuyển giao gần như ngay lập tức, trong khi việc thu hồi sau khi đã bàn giao rất khó.

Các vấn đề chính:

- **Rủi ro bị quỵt tiền:** đã hoàn thành sản phẩm nhưng Buyer không thanh toán hoặc khiếu nại sau khi nhận file;
- **Khó chứng minh giao dịch:** cần chứng minh đã giao đúng sản phẩm, đúng phiên bản, đúng thời điểm và đúng thỏa thuận;
- **Khó bảo vệ nguồn gốc:** file có thể bị sao chép và đăng bán lại;
- **Dễ bị báo nhầm:** nhiều dự án hợp pháp cùng dùng framework, thư viện hoặc mã mẫu;
- **Khó xác định giá:** freelancer mới thường thiếu dữ liệu để đưa ra mức giá phù hợp;
- **Thiếu niềm tin giữa hai bên:** Buyer sợ trả tiền nhưng nhận sai hàng; Seller sợ giao hàng nhưng không nhận tiền.

> **Vấn đề cốt lõi phía Freelancer/Seller: làm thế nào để giao tài sản số mà không phải đặt toàn bộ niềm tin vào Buyer, đồng thời có bằng chứng rõ ràng về giao dịch và nguồn gốc sản phẩm?**

### 3.5. Vấn đề của bản thân marketplace

Bản thân một marketplace freelance và tài sản số phải giải quyết vấn đề nền tảng: **làm thế nào để tạo đủ niềm tin để giao dịch thực sự xảy ra**.

Hai nhóm lợi ích phụ thuộc lẫn nhau:

- **Client/Buyer** cần tìm đúng freelancer hoặc sản phẩm và giảm rủi ro khi thanh toán;
- **Freelancer/Seller** cần tìm được nhu cầu thật và có khả năng nhận tiền sau khi hoàn thành nghĩa vụ.

Nếu các giao dịch đầu tiên có nhiều tranh chấp, chất lượng không rõ hoặc không có cơ chế bảo vệ tiền, **thanh khoản của marketplace sẽ thấp**: Client không muốn đăng job, Buyer không muốn mua, còn Freelancer/Seller không có lý do để ở lại.

Do đó, bài toán của Prova không chỉ là kết nối cung và cầu, mà là tạo ra **một cơ chế giao dịch đáng tin cậy** giữa hai phía.

Prova bắt đầu từ **công việc và tài sản số có đầu ra tương đối dễ xác định**, như UI/UX, frontend, Web3, source code, component, plugin và template. Phạm vi này giúp dự án:

- mô tả kỹ năng, yêu cầu và tiêu chí bàn giao tương đối rõ;
- dùng AI để hỗ trợ matching giữa Client và Freelancer;
- kiểm tra similarity/duplicate với một số loại tài sản;
- xác định milestone và điều kiện bàn giao để áp dụng escrow và dispute resolution.

Đây là phạm vi khởi đầu để kiểm chứng **mô hình marketplace có cơ chế trust**, thay vì cố phục vụ mọi ngành nghề và mọi loại tài sản ngay từ đầu.

### 3.6. Chuỗi vấn đề trung tâm cần nhớ

```text
Buyer: “Tôi đã trả tiền nhưng không biết mình thực sự nhận được gì.”
                              ↓
Seller: “Tôi đã giao sản phẩm nhưng không chắc mình nhận được tiền.”
                              ↓
Marketplace: “Hai bên không đủ tin nhau nên giao dịch khó xảy ra.”
```

Logic trình bày nên đi theo thứ tự:

```text
Rủi ro mất tiền
        ↓
Mất niềm tin giữa hai bên
        ↓
Cần escrow, điều kiện nghiệm thu và bằng chứng bàn giao
        ↓
Blockchain/smart contract hỗ trợ thực thi và ghi nhận phần phù hợp
```

Blockchain xuất hiện **sau khi** bài toán kinh doanh đã rõ, không phải là điểm xuất phát của câu chuyện.

---

## 4. Prova giải quyết vấn đề như thế nào?

### 4.1. Nguyên tắc cốt lõi

Prova bắt đầu từ rủi ro tiền và niềm tin, sau đó mới chọn công nghệ:

1. **Không yêu cầu hai bên tin nhau hoàn toàn:** escrow giữ tiền theo điều kiện đã thống nhất.
2. **Mọi lần bàn giao phải để lại bằng chứng:** phiên bản file, hash, thời điểm và trạng thái nghiệm thu.
3. **Kiểm định trước, tranh chấp là lớp dự phòng:** chặn rủi ro có thể kiểm tra được trước khi tiền được giải ngân.
4. **Không dùng AI để giả vờ chắc chắn:** kết quả xác suất là tín hiệu hỗ trợ, không phải phán quyết.
5. **Blockchain chỉ làm phần blockchain giỏi:** ghi nhận trạng thái, giao dịch và bằng chứng khó sửa; không tự đánh giá chất lượng hay quyền tác giả ngoài đời thực.

### 4.2. Từ nỗi đau đến đúng cơ chế giải quyết

| Nỗi đau thực tế | Prova giải quyết bằng |
|---|---|
| Buyer sợ trả tiền nhưng không nhận được sản phẩm | **Escrow** khóa tiền và chỉ giải ngân khi điều kiện giao dịch được đáp ứng |
| Freelancer/Seller sợ giao xong nhưng không được trả | **Milestone + Smart Contract Escrow** bảo đảm nguồn tiền đã được cam kết trước khi làm |
| Không biết sản phẩm có đúng cam kết | **Tiêu chí nghiệm thu + Functional Verification + delivery record** |
| Khó chứng minh đã giao hoặc đã nhận | **Hash, timestamp, phiên bản bàn giao và transaction record** |
| Sản phẩm có thể bị copy/re-upload | **Duplicate/similarity detection trước khi đăng ký hoặc mint** |
| Không rõ nguồn gốc/quyền đã được cấp | **Provenance, lịch sử giao dịch và NFT/entitlement sau bước kiểm định** |
| Không biết đối tác nào phù hợp | **AI Matching** |
| Tranh chấp sau giao dịch | **Evidence + dispute mechanism**, không chỉ dựa vào lời kể của hai bên |

Điểm quan trọng: **NFT không chứng minh sản phẩm không phải bản sao**. Duplicate detection xử lý dấu hiệu sao chép trước; NFT hoặc bản ghi on-chain chỉ ghi nhận provenance/quyền mà hệ thống đã xác định ở một thời điểm.

### 4.3. So sánh giao dịch khi không có và có Prova

**Không có cơ chế bảo vệ:**

```text
Người bán làm sản phẩm → gửi file → người mua đã giữ file → ❓ có thanh toán không?
```

**Mô hình đích của Prova:**

```text
Buyer/Client khóa tiền trong escrow
                 ↓
Freelancer/Seller giao đúng sản phẩm hoặc milestone
                 ↓
Hệ thống ghi delivery record; Buyer nghiệm thu
                 ↓
Smart contract giải ngân theo điều kiện
                 ↓
Nếu tranh chấp: dùng transaction + delivery evidence để xử lý
```

> Đây là **luồng mục tiêu cần triển khai**, không phải khẳng định escrow production đã hoàn tất. Trạng thái code hiện tại được nêu rõ ở mục 7.

### 4.4. Luồng A — Client đăng job/project để thuê freelancer

```text
Client nhập tên job, mô tả, kỹ năng, đầu ra, ngân sách và thời hạn
                 ↓
AI hỗ trợ làm rõ mô tả và tham khảo khoảng giá
                 ↓
Hệ thống phân tích job và xếp hạng freelancer phù hợp kèm lý do
                 ↓
Freelancer gửi proposal: cách làm, giá, số ngày và portfolio
                 ↓
Client chọn freelancer và thống nhất milestone
                 ↓
Tiền được giữ an toàn theo thỏa thuận/escrow
                 ↓
Freelancer thực hiện và bàn giao từng mốc
                 ↓
Client nghiệm thu; hệ thống lưu bằng chứng giao nhận
                 ↓
Giải ngân, đánh giá hoặc mở tranh chấp nếu có vấn đề
```

Ví dụ trong frontend hiện tại là job **“Thiết kế landing page cho ứng dụng AI”**. Client đi qua 5 bước: thông tin cơ bản, mô tả và đầu ra, ngân sách và thời gian, tham khảo giá, sau đó xem lại và đăng. Ngay sau khi đăng, giao diện chuyển sang phần AI Matching để tìm freelancer.

### 4.5. Luồng B — Creator đăng bán tài sản số làm sẵn

```text
Người bán đăng nhập và tải sản phẩm lên
                 ↓
Hệ thống kiểm tra file, tạo mã băm và lưu trữ an toàn
                 ↓
Kiểm tra trùng lặp/sao chép và loại trừ mã dùng chung hợp pháp
                 ↓
Kiểm tra sản phẩm có build/chạy/đúng mô tả hay không
                 ↓
PASS: cho đăng bán
HOLD: chuyển người kiểm duyệt
REJECT: từ chối kèm bằng chứng và quyền giải trình
                 ↓
Neo dấu vết nguồn gốc lên Avalanche Fuji
                 ↓
Người mua tìm kiếm, xem phiếu kiểm định và tạo đơn
                 ↓
Buyer cam kết/khóa khoản thanh toán theo cơ chế giao dịch
                 ↓
Hệ thống cấp quyền nhận gói sản phẩm đã kiểm định và ghi delivery record
                 ↓
Xác nhận điều kiện, giải ngân và cấp license/entitlement
```

Với asset đã được upload sẵn, “bàn giao” là việc cấp quyền tải đúng gói file/version đã mua. Với job tùy chỉnh, bàn giao diễn ra theo từng milestone. Hai luồng dùng cùng tư tưởng bảo vệ tiền nhưng điều kiện giải ngân không hoàn toàn giống nhau.

### 4.6. Ví dụ minh họa cho tài sản số

Một người bán tải lên “Bộ source code website thương mại điện tử React”.

Prova sẽ không chỉ tin vào ảnh chụp và phần mô tả. Hệ thống sẽ:

- kiểm tra file ZIP có an toàn và hợp lệ không;
- tạo mã băm để nhận biết đúng bộ file này;
- so sánh với kho source code đã đăng;
- bỏ qua phần mã React/Next.js phổ biến mà nhiều dự án hợp pháp đều có;
- chỉ ra các đoạn đặc trưng bị trùng nếu có;
- thử build trong môi trường cách ly;
- lưu phiếu kiểm định và dấu vết thời gian;
- chỉ sau đó mới cho sản phẩm lên bán hoặc chuyển kiểm duyệt.

Người mua nhìn thấy không chỉ câu “sản phẩm chất lượng”, mà thấy **bằng chứng sản phẩm đã qua những bước kiểm tra nào**.

---

## 5. Vai trò của AI, blockchain và thanh toán — giải thích không kỹ thuật

### 5.1. Escrow và smart contract làm gì?

Escrow giống một **két tiền trung gian**:

- Buyer/Client cam kết tiền trước khi Seller/Freelancer giao sản phẩm;
- tiền chưa thuộc ngay về bên bán và cũng không thể tùy ý bị bên mua rút lại;
- khi điều kiện nghiệm thu được xác nhận, smart contract thực hiện giải ngân;
- nếu có tranh chấp, giao dịch tạm dừng theo quy tắc đã công bố.

Escrow giải quyết trực tiếp nỗi sợ **“giao hàng nhưng không được trả”** và **“trả tiền nhưng không nhận đúng hàng”**. Tuy nhiên, smart contract chỉ thực thi điều kiện; nó không tự biết một giao diện đẹp hay code có đúng yêu cầu nếu không có tiêu chí và bằng chứng ngoài chuỗi.

### 5.2. Delivery record và dispute làm gì?

Mỗi lần bàn giao cần ghi lại tối thiểu:

- nội dung/phiên bản nào được giao;
- mã băm của gói file;
- ai giao và ai nhận;
- thời điểm bàn giao;
- milestone và tiêu chí nghiệm thu liên quan;
- trạng thái chấp nhận, từ chối hoặc yêu cầu sửa.

Nếu xảy ra tranh chấp, các bên dùng cùng một hồ sơ giao dịch thay vì mỗi bên kể một câu chuyện khác nhau. Delivery record không tự quyết định ai đúng, nhưng tạo cơ sở để review hoặc dispute resolution công bằng hơn.

### 5.3. AI làm gì?

AI và thuật toán trong Prova hỗ trợ bốn việc:

- **Hiểu job:** đọc tên, mô tả, kỹ năng, ngân sách, cấp độ kinh nghiệm và đầu ra để biến một yêu cầu còn mơ hồ thành brief dễ thực hiện hơn.
- **Ghép đúng người:** xếp hạng freelancer theo độ liên quan của hồ sơ, kỹ năng trùng khớp, đánh giá và tỷ lệ hoàn thành; kết quả có lý do thay vì chỉ có một điểm số.
- **Gợi ý giá:** đưa ra khoảng giá tham khảo cho job hoặc tài sản; Client/seller vẫn là người quyết định cuối.
- **Phát hiện tương đồng:** tìm sản phẩm có dấu hiệu sao chép và chỉ ra bằng chứng cụ thể.

“AI check job” không có nghĩa là AI cam kết job thật hoặc tự quyết định ai được nhận việc. Nó có nghĩa là AI kiểm tra mức đầy đủ của yêu cầu, nhận diện kỹ năng cần thiết, tham khảo giá và gợi ý ứng viên. Client vẫn duyệt brief, chọn freelancer và nghiệm thu; hệ thống phát hiện tương đồng cũng chỉ trả về mức nghi ngờ, không tự kết luận vi phạm.

### 5.4. Kiểm chứng tất định làm gì?

Đây là phần dễ giải thích và có giá trị cao nhất:

- source code có build được không;
- template có render được không;
- file có thiếu thành phần không;
- mô tả “100.000 dòng dữ liệu” có đúng không;
- chương trình có cố thực hiện hành vi bị cấm trong sandbox không.

Những kết quả này thường đáng tin hơn một điểm AI vì chúng có thể chạy lại và kiểm chứng.

### 5.5. Blockchain và NFT làm gì — và không làm gì?

Blockchain trong Prova giống một **sổ công chứng công khai**:

- ghi mã băm của nội dung;
- ghi ai đã đăng ký;
- ghi thời điểm;
- ghi trạng thái có tranh chấp hay không.

Blockchain **không tự chứng minh file là hàng tốt**, không tự phát hiện đạo văn và không tự tạo bản quyền pháp lý. Nó chỉ giúp bằng chứng đã có trở nên khó sửa.

Mã nguồn đầy đủ, thông tin cá nhân và báo cáo chi tiết vẫn lưu ngoài chuỗi. NFT/license là lớp có thể đại diện cho một quyền sử dụng hoặc entitlement **sau khi** nền tảng đã kiểm tra và ghi nhận. Một người vẫn có thể mint NFT cho file họ không sở hữu; vì vậy NFT không tự biến người mint thành tác giả hợp pháp và không thay thế duplicate detection hay quy trình xác minh quyền.

### 5.6. Người dùng có bắt buộc biết Web3 không?

Không. Thiết kế mới nhất tách đăng nhập khỏi thanh toán:

- người dùng phổ thông đăng nhập bằng email và trả bằng QR;
- người quen Web3 có thể kết nối ví tự quản và dùng rail ví trên Avalanche Fuji;
- Prova không giữ private key hoặc seed phrase của người dùng;
- QR không bắt buộc người dùng phải cài ví;
- mainnet và tiền mã hóa có giá trị thật chưa phải mặc định của MVP.

---

## 6. Ba module AI hiện có nói một cách dễ hiểu

### 6.1. AI Matching — ghép job với freelancer phù hợp

Module Matching nhận tên job, mô tả, kỹ năng bắt buộc, ngân sách và cấp độ kinh nghiệm. Hệ thống tìm hồ sơ freelancer liên quan, sau đó xếp hạng lại theo kỹ năng trùng khớp, đánh giá và tỷ lệ hoàn thành. Kết quả trả về top ứng viên cùng lý do, ví dụ “trùng React, TypeScript và có tỷ lệ hoàn thành cao”. Nó hỗ trợ tiếng Việt bằng cách dịch truy vấn sang tiếng Anh; nếu bước dịch lỗi thì mới dùng mô hình ngữ nghĩa đa ngôn ngữ dự phòng.

Điểm đáng nói trước hội đồng: nhóm không mặc định mô hình “deep learning” luôn tốt hơn. Nhóm benchmark trên dữ liệu proxy và chọn phương pháp cho kết quả thực nghiệm tốt hơn với tiêu chí kỹ năng. Đây là hệ thống hỗ trợ quyết định; Client vẫn xem hồ sơ, portfolio, proposal và tự chọn người.

### 6.2. AI Pricing — tham khảo khoảng giá, không áp đặt giá

Module Pricing đưa ra khoảng giá thấp–trung vị–cao để Client hoặc seller tham khảo. Với job, đầu vào có thể gồm loại công việc, độ phức tạp, kỹ năng, thời gian và đầu ra; với tài sản số, hệ thống tham khảo phân nhóm sản phẩm và dữ liệu thị trường.

API Pricing hiện đã được xây dựng và kiểm thử cho **tài sản số**, với kết quả nghiên cứu cho thấy mô hình phức tạp chưa thắng phương pháp lấy giá trung vị theo phân nhóm đủ mức đặt trước. Vì vậy hệ thống trung thực dùng baseline tốt hơn thay vì ép một mô hình “AI” kém hơn ra production. Phần gợi ý giá job đang có giao diện demo nhưng cần nối và hiệu chỉnh lại bằng dữ liệu giao dịch job thật; không nên trình bày con số trên UI mẫu như kết quả mô hình production.

Thông điệp dễ nhớ:

> **AI Pricing là cố vấn, không định giá thay Client hoặc seller.**

### 6.3. Similarity Detection — tìm dấu hiệu sao chép nhưng tránh buộc tội oan

Module này tạo “dấu vân tay” cho mã nguồn, lọc nhanh những ứng viên có khả năng giống nhau, rồi so sánh sâu cấu trúc và token. Kết quả trả về gồm điểm nghi ngờ và các đoạn dòng tương ứng.

Điểm nghiên cứu quan trọng là phân biệt:

- trùng vì sao chép;
- và trùng hợp pháp vì cùng framework, thư viện, scaffold hoặc mã mẫu.

Hệ thống đã được đo trên dữ liệu kiểm thử với F1 khoảng **0,812**. Ở ngưỡng nghiêm ngặt, precision khoảng **0,973**. Tuy vậy, các con số này không được dùng để tuyên bố hệ thống hoàn hảo; trường hợp biên vẫn phải qua kiểm duyệt con người.

---

## 7. Phạm vi thực tế: đã có gì, đang làm gì, chưa làm gì?

Đây là phần cần nói thật để tránh mô tả kiến trúc đích như sản phẩm đã hoàn tất.

### 7.1. Đã có hoặc đã được kiểm chứng trong codebase

- xác thực, phân quyền và định danh ví ở backend;
- upload asset, tạo hash, lưu trữ, quản lý trạng thái kiểm định và đăng ký asset;
- `AssetRegistry.sol` ghi nhận ownership/status của asset trên Avalanche;
- giao diện Client quản lý job, đăng job theo 5 bước, xem gợi ý giá và danh sách AI Matching;
- giao diện Freelancer tìm job và gửi proposal gồm báo giá, thời gian, thư giới thiệu và portfolio;
- module Matching có API nhận nội dung job, tìm và xếp hạng freelancer kèm lý do;
- module Pricing với pipeline dữ liệu, benchmark và API;
- engine phát hiện tương đồng source code có benchmark, bằng chứng theo dòng và API độc lập;
- hạ tầng service, API Gateway, RabbitMQ, PostgreSQL, Redis và notification theo kiến trúc microservice.

### 7.2. Trạng thái riêng của luồng job trên frontend

Các file `ClientManageJobs.tsx`, `ClientPostJobView.tsx`, `ClientAISuggest.tsx`, `ClientAIMatchingView.tsx`, `FreelancerJobListView.tsx` và `FreelancerApplyJobView.tsx` đã mô tả khá đầy đủ trải nghiệm mong muốn. Tuy nhiên, dữ liệu job, mức giá, tiến trình phân tích, match score và freelancer trên các màn hình này hiện chủ yếu là **mock/hard-code hoặc `setTimeout` mô phỏng**.

Điều đó có nghĩa:

- **đã có:** thiết kế luồng và giao diện demo có thể trình bày;
- **đã có riêng:** backend AI Matching và AI Pricing;
- **chưa có end-to-end:** lưu job thật vào database, gọi AI service từ web, nhận proposal thật, chọn freelancer, tạo milestone và escrow cho project.

Khi bảo vệ nên nói: **“Nhóm đã dựng và kiểm chứng từng khối; bước tiếp theo là nối chúng thành một luồng job chạy bằng dữ liệu thật.”** Không nên lấy số “128 freelancer”, “97% match” hoặc giá mẫu trên giao diện làm kết quả thực nghiệm.

### 7.3. Phần trọng tâm cần hoàn thiện cho đồ án

- tạo API/database cho job, proposal, contract và milestone;
- nối màn hình đăng job với AI Matching thay cho dữ liệu mô phỏng;
- nối gợi ý giá job với mô hình/dữ liệu phù hợp và hiển thị rõ mức tin cậy;
- hoàn thiện luồng Freelancer ứng tuyển, Client chọn người, giao việc và nghiệm thu;
- nối engine similarity vào luồng upload–kiểm định–đăng ký hoàn chỉnh;
- nâng chất lượng phát hiện sao chép có nhận biết boilerplate;
- xây Functional Verification để build/run asset trong sandbox;
- tạo Verify Orchestrator và phiếu kiểm định thống nhất;
- lưu bằng chứng, hàng đợi kiểm duyệt và nhánh tranh chấp tối giản;
- hoàn thiện order một sản phẩm và hai rail thanh toán ở mức sandbox/testnet;
- đo false positive, false negative, chi phí và thời gian xử lý bằng thực nghiệm.

### 7.4. Chưa được phép nói là đã hoàn thiện

- đăng job và ứng tuyển bằng dữ liệu thật xuyên suốt từ web đến database;
- AI tự động tối ưu mô tả hoặc định giá job ở mức production;
- hợp đồng milestone/escrow hoàn chỉnh cho job;
- smart-contract escrow bằng tiền thật;
- stake/slash production;
- NFT entitlement hoàn chỉnh cho người mua;
- thanh toán crypto mainnet;
- ví lưu ký hoặc số dư VND nội bộ;
- payout cho seller, refund production, hóa đơn và đối soát đầy đủ;
- phát hiện gian lận bằng GNN, đánh giá giả, kiểm định 3D/video/voice;
- toàn bộ 35 module của kiến trúc sản phẩm trưởng thành.

> **Nguồn sự thật mới nhất:** hợp đồng hiện tại là Asset Registry, chưa phải payment/escrow contract. Các sơ đồ cũ mô tả escrow/stake như đã có phải được hiểu là kiến trúc đích, không phải trạng thái code hiện tại.

---

## 8. Em sẽ triển khai dự án như thế nào?

### Giai đoạn 1 — Hoàn thiện một luồng job chạy bằng dữ liệu thật

Mục tiêu là biến các màn hình hiện có thành một giao dịch freelance hoàn chỉnh:

1. Client đăng nhập và tạo job qua form 5 bước;
2. backend lưu job, kỹ năng, đầu ra, ngân sách và thời hạn;
3. AI kiểm tra brief, trả gợi ý có giải thích và Client xác nhận;
4. Matching API xếp hạng freelancer phù hợp;
5. freelancer xem job và gửi proposal thật;
6. Client so sánh proposal và chọn một freelancer;
7. hai bên tạo milestone, điều kiện nghiệm thu và khoản tiền giữ thử nghiệm;
8. freelancer bàn giao đầu ra theo từng mốc;
9. Client nghiệm thu, giải ngân hoặc mở tranh chấp;
10. hệ thống lưu lịch sử và bằng chứng của toàn bộ quá trình.

Một vertical slice nên dùng đúng ví dụ **“Thiết kế landing page cho ứng dụng AI”**, vì đây là dữ liệu xuyên suốt các màn hình Client và Freelancer hiện có.

### Giai đoạn 2 — Hoàn thiện luồng mua tài sản số làm sẵn

1. seller đăng source code/template;
2. hệ thống lưu file, hash và metadata;
3. chạy Similarity Detection và Functional Verification;
4. trả PASS/HOLD/REJECT kèm bằng chứng;
5. neo hash và bản ghi đăng ký/provenance lên Fuji;
6. đưa sản phẩm đạt yêu cầu lên catalog;
7. buyer tạo order, thanh toán thử nghiệm và nhận quyền tải/license.

### Giai đoạn 3 — Chứng minh phần nghiên cứu

Hai thí nghiệm chính nên được đầu tư sâu:

#### Thí nghiệm A: phát hiện sao chép nhưng không phạt nhầm boilerplate

- tạo tập positive là các bản sao có đổi tên biến, đổi cấu trúc thư mục hoặc chỉnh sửa một phần;
- tạo hard-negative là hai dự án độc lập nhưng dùng cùng framework/scaffold;
- bật/tắt từng kỹ thuật loại boilerplate;
- đo precision, recall, F1 và đặc biệt là false-positive rate trên hard-negative.

#### Thí nghiệm B: kiểm chứng sản phẩm chạy được

- lấy các project hợp pháp ở nhiều nhóm;
- chạy build trong sandbox với giới hạn thời gian và tài nguyên;
- phân loại lý do thất bại: thiếu biến môi trường, lệch phiên bản, thiếu dependency, source không hoàn chỉnh hoặc hành vi nguy hiểm;
- đo tỷ lệ sản phẩm tốt nhưng vẫn build fail để không biến build runner thành máy phạt người bán trung thực.

### Giai đoạn 4 — Tích hợp bằng chứng với giao dịch

- với job: brief, proposal, milestone, phiên bản bàn giao và xác nhận nghiệm thu tạo thành hồ sơ tranh chấp;
- kết quả xác suất như “nghi sao chép 82%” chỉ đưa vào HOLD/manual review;
- kết quả tất định như “file thiếu” hoặc “build fail do source không hoàn chỉnh” có thể tạo bằng chứng mạnh hơn;
- evidence được hash và neo lên chain;
- tranh chấp dùng cùng evidence thay vì mỗi bên kể một câu chuyện khác nhau.

### Giai đoạn 5 — Chỉ production hóa khi đủ điều kiện

Các hạng mục sau chỉ bật khi có pháp lý, đối tác và dữ liệu thật:

- VietQR production và các cổng thanh toán khác;
- mainnet;
- escrow/payout/refund tiền thật;
- kiểm toán smart contract;
- KYC/AML phù hợp;
- malware/license scanner mở rộng;
- mô hình pricing từ giao dịch thật;
- phát hiện gian lận thị trường khi đủ volume.

---

## 9. Ngoài thị trường có website tương tự không?

Có. Prova đi vào cả thị trường freelance lẫn marketplace tài sản số, vì vậy có hai nhóm đối thủ mạnh. AI hỗ trợ viết brief và ghép ứng viên cũng không còn là tính năng độc quyền: Upwork và Fiverr đều đã công bố các luồng tương tự. Prova không nên cạnh tranh bằng câu “bên em cũng có AI”, mà phải chứng minh lớp kiểm định và bằng chứng tạo ra kết quả tốt hơn cho công việc kỹ thuật số.

| Nền tảng | Họ làm tốt gì? | Khoảng trống Prova muốn tập trung |
|---|---|---|
| **Upwork** | Client đăng job, nhận proposal, xem AI gợi ý ứng viên, quản lý fixed-price milestone và payment protection | Prova tập trung sâu vào đầu ra số có thể kiểm định: kiểm tra source/build, lưu bằng chứng giao nhận và cho phép cùng hệ sinh thái bán lại asset hợp pháp |
| **Fiverr** | Mua dịch vụ đóng gói, đăng project brief, AI làm rõ brief và đưa tới freelancer phù hợp | Prova muốn nối project tùy chỉnh với tài sản số đã kiểm định, đồng thời giải thích rõ vì sao một freelancer hoặc artifact phù hợp |
| **Envato Market / CodeCanyon / ThemeForest** | Kho lớn, nhiều loại asset, license rõ, có đội review chất lượng | Prova muốn biến kiểm định nguồn gốc, similarity và bằng chứng máy thành một phần nhìn thấy được của giao dịch |
| **Codester** | Tập trung scripts, themes, plugins, app source; quy trình upload → review → bán đơn giản; seller nhận 70% ở chính sách hiện tại | Prova tập trung kiểm định tự động sâu hơn cho source code và bằng chứng chống reupload |
| **Gumroad** | Mở storefront nhanh, thanh toán, license key, DRM nhẹ, marketing cho creator | Gumroad tối ưu bán trực tiếp; Prova muốn tối ưu niềm tin trước khi mua một artifact kỹ thuật |
| **itch.io** | Thân thiện với creator/game asset, mô hình chia sẻ doanh thu linh hoạt, hỗ trợ thanh toán và fraud review | Prova nhắm source code/template và kiểm định kỹ thuật trước khi listing |
| **Các chợ NFT** | Chuyển giao token và hiển thị lịch sử on-chain | Token history không tự chứng minh file là bản gốc, chạy được hoặc không chứa mã độc; Prova đặt verification trước provenance |

### Kết luận cạnh tranh cần nói cẩn thận

Không nên nói: **“Ngoài kia chưa có ai làm giống Prova.”**

Nên nói:

> **Ngoài kia đã có nền tảng đăng job, AI Matching, escrow và chợ tài sản số. Prova không phát minh từng mảnh riêng lẻ; Prova tập trung vào trust gap của đầu ra kỹ thuật số: bảo vệ tiền bằng escrow, chứng minh bàn giao bằng evidence, kiểm định sản phẩm ngoài chuỗi và lưu provenance theo cách khó sửa.**

Upwork và Fiverr cho thấy thị trường đã xác nhận nhu cầu đăng brief, AI hỗ trợ và matching. Envato, Codester, Gumroad và itch.io cho thấy nhu cầu bán sản phẩm số đã có sẵn. Cơ hội của Prova là phần giao nhau: **job kỹ thuật số + asset kỹ thuật số + boilerplate-aware similarity + functional verification + evidence anchoring**. Đây là định vị từ phạm vi tài liệu công khai đã đọc, không phải khẳng định tuyệt đối rằng đối thủ không có công cụ nội bộ tương tự.

---

## 10. Điều gì khiến người dùng sẵn sàng sử dụng Prova?

Người dùng không chuyển sang Prova chỉ vì có AI, NFT hoặc blockchain. Họ chỉ chuyển nếu Prova giảm một rủi ro thật hoặc tạo thêm lợi ích rõ ràng.

### 10.1. Vì sao Client sẵn sàng đăng job?

1. **Giảm rủi ro mất tiền:** milestone, escrow và bằng chứng bàn giao giúp Client chỉ giải ngân cho phần đã đáp ứng điều kiện.
2. **Đỡ khó khi viết yêu cầu:** form có cấu trúc và AI giúp làm rõ kỹ năng, đầu ra, thời gian.
3. **Có giá tham khảo:** tránh đặt ngân sách quá thấp hoặc trả cao mà không hiểu mặt bằng.
4. **Danh sách phù hợp thay vì danh sách thật dài:** mỗi gợi ý freelancer có lý do về kỹ năng và năng lực.
5. **Một nơi cho cả hai lựa chọn:** thuê làm riêng khi yêu cầu đặc thù; mua asset đã kiểm định khi cần nhanh và tiết kiệm.

### 10.2. Vì sao freelancer sẵn sàng nhận việc?

1. **Biết nguồn tiền đã được cam kết:** escrow giảm rủi ro làm xong nhưng không được thanh toán.
2. **Có bằng chứng đã hoàn thành:** delivery record và trạng thái nghiệm thu giúp bảo vệ khi tranh chấp.
3. **Job phù hợp hơn:** hệ thống ưu tiên việc gần kỹ năng, mức kinh nghiệm và ngân sách của họ.
4. **Brief rõ hơn:** giảm thời gian hỏi lại và giảm thay đổi phạm vi không kiểm soát.
5. **Năng lực được chứng minh bằng sản phẩm:** portfolio, lịch sử hoàn thành và đầu ra đã kiểm định tạo uy tín tích lũy.
6. **Có thêm nguồn thu:** ngoài nhận job, freelancer có thể đóng gói sản phẩm tái sử dụng thành asset để bán nếu có đầy đủ quyền.

### 10.3. Vì sao buyer và seller tài sản số sẵn sàng dùng?

- **Buyer:** không phải trả tiền chỉ dựa trên lời quảng cáo; có kiểm định, điều kiện giao dịch và căn cứ yêu cầu hoàn tiền/tranh chấp.
- **Seller:** biết khoản tiền đã được cam kết trước khi cấp quyền nhận file; delivery record giúp chứng minh đã giao đúng gói sản phẩm.
- **Cả hai:** có build log, hash, timestamp, provenance và license rõ hơn khi cần xác minh.
- **Cả hai:** có thể dùng email + QR; ví Web3 là lựa chọn chứ không phải rào cản bắt buộc.

### 10.4. Lý do họ tiếp tục sử dụng

Một marketplace giữ chân người dùng khi tạo được vòng lặp:

```text
Job rõ hơn và asset được kiểm định tốt
        ↓
Matching đúng hơn, giao dịch an toàn hơn
        ↓
Client quay lại; freelancer và seller tốt có thêm thu nhập
        ↓
Prova có thêm dữ liệu thật để cải thiện tìm kiếm, định giá và kiểm định
        ↓
Chất lượng marketplace tiếp tục tăng
```

### 10.5. Điều kiện để lời hứa này có ý nghĩa

- job phải có thật và freelancer phải có năng lực thật;
- kết quả matching phải hữu ích hơn tìm kiếm thủ công;
- brief, milestone và tiêu chí nghiệm thu phải rõ;
- false positive phải thấp;
- kết quả kiểm định phải giải thích được;
- có manual review và quyền phản hồi;
- có đủ job, freelancer và sản phẩm ban đầu;
- thanh toán phải quen thuộc và đáng tin;
- phí và chính sách hoàn tiền phải rõ;
- website phải nhanh và dễ dùng;
- không bắt người dùng học blockchain.

Nếu các điều kiện này không đạt, công nghệ tốt vẫn không đủ khiến người dùng chuyển từ nền tảng hiện có.

---

## 11. Điểm khác biệt cốt lõi của Prova

### 11.1. Trust gap là bài toán trung tâm

Prova không lấy NFT, AI hay duplicate detection làm lý do tồn tại riêng lẻ. Lý do tồn tại là:

> **Buyer sợ mất tiền; Seller sợ mất công và mất sản phẩm. Prova tạo cơ chế để hai bên giao dịch mà không phải tin nhau tuyệt đối.**

Escrow bảo vệ tiền, delivery record bảo vệ việc bàn giao, verification hỗ trợ nghiệm thu, dispute dùng bằng chứng, còn blockchain làm lịch sử khó sửa. Mỗi thành phần giải quyết một phần cụ thể của cùng bài toán trust.

### 11.2. Một nhu cầu, hai cách giải quyết

Client không bị ép phải luôn thuê người hoặc luôn mua hàng có sẵn:

- yêu cầu riêng, cần tùy biến nhiều → đăng job và thuê freelancer;
- nhu cầu phổ biến, cần nhanh và tiết kiệm → mua asset đã kiểm định;
- freelancer hoàn thành sản phẩm có thể tiếp tục kiếm tiền từ phần tái sử dụng nếu hợp đồng và license cho phép.

Đây là lợi thế hệ sinh thái cần được chứng minh. **AI viết brief và AI Matching riêng lẻ không đủ làm khác biệt**, vì các nền tảng lớn đã có.

### 11.3. Không chỉ phát hiện “giống”, mà cố hiểu “giống vì sao”

Hai dự án có thể giống nhau vì dùng cùng Laravel, React, Next.js hoặc thư viện UI. Prova coi giảm buộc tội oan là mục tiêu quan trọng, không chỉ cố bắt thật nhiều bản sao.

### 11.4. Kết hợp bằng chứng mềm và bằng chứng cứng

- **Bằng chứng mềm:** mô hình cho rằng hai source code giống nhau ở mức nào.
- **Bằng chứng cứng:** hash trùng, file thiếu, build fail, số lượng file không đúng, hành vi bị cấm.

Hai loại bằng chứng được xử lý khác nhau thay vì gom thành một nhãn “vi phạm”.

### 11.5. Verification giúp escrow có căn cứ giải ngân

Escrow trả lời câu hỏi **“tiền đang ở đâu?”**, còn verification và delivery evidence trả lời **“điều kiện bàn giao đã được đáp ứng chưa?”**. Hai lớp bổ sung cho nhau: escrow đơn thuần không phát hiện được đạo văn, malware hoặc source code không chạy; verification đơn thuần cũng không bảo đảm Seller chắc chắn được trả tiền.

Với job, nguyên tắc tương tự áp dụng ở từng milestone: tiền được giữ để bảo vệ thanh toán, còn tiêu chí nghiệm thu và bằng chứng bàn giao giúp xác định khi nào nên giải ngân.

### 11.6. Blockchain là lớp bằng chứng, không phải gánh nặng UX

Người dùng có thể không biết giao dịch nội bộ dùng công nghệ gì. Điều họ cần thấy là:

- nguồn gốc rõ;
- bằng chứng khó sửa;
- không cần nộp private key;
- không bắt buộc trả gas để mua bằng QR.

### 11.7. Tập trung một ngách trước

Prova không cạnh tranh ngay ở mọi nghề freelance, ảnh stock, e-book, nhạc, video và mọi loại asset. Lợi thế ban đầu nằm ở **job kỹ thuật số và source code/template**, nơi:

- rủi ro kỹ thuật cao;
- Client và buyer cần đầu ra có thể kiểm định;
- người bán Việt Nam có nguồn cung;
- module similarity và build verification tạo giá trị trực tiếp.

---

## 12. Mô hình kinh doanh và chiến lược tiếp cận thị trường

### 12.1. Khách hàng đầu tiên

- developer và freelancer Việt Nam;
- studio/agency nhỏ;
- startup và SME cần thuê người làm UI/UX, frontend hoặc Web3 theo project;
- đội sản phẩm muốn mua component để ra mắt nhanh;
- sinh viên hoặc nhóm phát triển có sản phẩm tái sử dụng được.

### 12.2. Sản phẩm khởi đầu

- **Job/project:** thiết kế landing page, UI/UX, frontend React/Next.js, DApp/Web3 và kiểm tra smart contract;
- **Asset làm sẵn:** source code, component/plugin, web/mobile template, Flutter/React Native source và UI template có code.

### 12.3. Doanh thu hợp lý nhất ở giai đoạn đầu

Nguồn doanh thu đơn giản nhất là **phí trên giao dịch thành công**, áp dụng cho hợp đồng freelance và đơn mua asset. Không cần phát minh token riêng hay ví số dư nội bộ để chứng minh mô hình kinh doanh.

Mức phí dưới 10% là mục tiêu cạnh tranh trong tài liệu nghiên cứu, nhưng lợi thế bền vững không phải chỉ là rẻ. Đối thủ có thể giảm phí; quy trình kiểm định, dữ liệu bằng chứng và uy tín cộng đồng khó sao chép hơn.

### 12.4. Giải bài toán “chợ mới không có hàng”

- chỉ mở một vài danh mục mà nhóm có khả năng kiểm định tốt;
- mời một nhóm Client có nhu cầu thật và freelancer đã được chọn lọc để tạo job–proposal đầu tiên;
- chủ động tạo catalog khởi đầu từ sản phẩm của cộng đồng developer, trường học, freelancer và agency;
- cho freelancer/seller thấy giá trị cụ thể: job phù hợp, thanh toán theo milestone, bảo vệ reupload và phiếu kiểm định;
- không mở 35 module trước khi có một luồng job và một luồng mua asset hoạt động.

---

## 13. Vì sao đây là đề tài nghiên cứu chứ không chỉ là website CRUD?

Website và các form đăng job chỉ là bối cảnh. Phần nghiên cứu nằm ở ba câu hỏi có thể đo:

1. **Làm sao ghép một job tiếng Việt hoặc tiếng Anh với freelancer phù hợp và giải thích được lý do?**
2. **Làm sao phát hiện sao chép source code nhưng không báo oan khi hai dự án dùng chung boilerplate?**
3. **Escrow kết hợp delivery evidence và kiểm chứng đầu ra có thể giảm rủi ro mất tiền, tranh chấp và thời gian xử lý đến mức nào?**

Đề tài có thể đo được bằng:

- precision, recall, F1;
- chất lượng top kết quả matching và tỷ lệ Client chấp nhận gợi ý;
- false-positive rate trên hard-negative;
- tỷ lệ build pass/fail và nguyên nhân;
- thời gian và chi phí mỗi lần kiểm định;
- tỷ lệ giao dịch hoàn thành, tỷ lệ tranh chấp và thời gian xử lý tranh chấp;
- mức độ tin tưởng/sẵn sàng giao dịch của Client, Buyer, Freelancer và Seller qua phỏng vấn hoặc khảo sát.

Đây là lý do nhóm không nên cố chứng minh giá trị bằng số lượng màn hình hoặc số lượng microservice.

---

## 14. Các câu hỏi thầy có thể hỏi và cách trả lời

### “Pain point lớn nhất của Prova là gì?”

> Là **sợ mất tiền vì không đủ niềm tin trong giao dịch tài sản số**. Buyer sợ trả tiền nhưng nhận sai hoặc không nhận được sản phẩm. Freelancer/Seller sợ làm xong, giao file rồi nhưng không được trả. Duplicate, ownership và matching là các vấn đề hỗ trợ; escrow cùng bằng chứng bàn giao mới trực tiếp xử lý rủi ro giao dịch trung tâm.

### “Prova là website tuyển freelancer hay website bán tài sản số?”

> Prova là một hệ sinh thái hai chiều. Client có yêu cầu riêng thì đăng job để thuê freelancer; nếu nhu cầu đã có sản phẩm phù hợp thì mua asset làm sẵn. Hai luồng dùng chung hồ sơ năng lực, tìm kiếm, thanh toán, bằng chứng và uy tín. Phạm vi đầu tiên là công việc và tài sản kỹ thuật số để hệ thống có thể kiểm định đầu ra.

### “Client đăng một job như thế nào?”

> Client nhập tên job, danh mục, kỹ năng, mô tả, đầu ra, ngân sách, thời hạn và milestone. AI hỗ trợ làm rõ brief, tham khảo giá và xếp hạng freelancer phù hợp. Freelancer gửi proposal; Client chọn người, theo dõi bàn giao, nghiệm thu từng mốc rồi giải ngân. Ví dụ demo xuyên suốt là “Thiết kế landing page cho ứng dụng AI”.

### “Tại sao người dùng không dùng Upwork, Fiverr, Envato hay Codester?”

> Các nền tảng đó mạnh hơn Prova về lượng người dùng, catalog và vận hành. Prova không cạnh tranh bằng việc chỉ có đăng job, AI Matching hay blockchain. Prova tập trung hẹp vào giao dịch đầu ra kỹ thuật số: tiền được cam kết thế nào, sản phẩm được bàn giao ra sao, có đúng yêu cầu không và bằng chứng nào được dùng khi tranh chấp. Prova chỉ có cơ hội nếu cơ chế trust này cùng việc nối “thuê làm riêng” với “mua sẵn” tạo ra giá trị đủ lớn.

### “Luồng job hiện đã chạy thật chưa?”

> Chưa chạy end-to-end. Frontend đã có luồng Client đăng/quản lý job, AI suggest, AI Matching và Freelancer gửi proposal, nhưng dữ liệu màn hình còn mô phỏng. Backend Matching và Pricing đã có API riêng. Công việc tiếp theo là thêm dữ liệu job/proposal thật và nối frontend với các API, sau đó mới tích hợp milestone và escrow.

### “Blockchain có thật sự cần không?”

> Blockchain không tự tạo niềm tin và không cần cho việc tìm kiếm, phát hiện đạo văn hay kiểm tra code. Nó có ích ở phần thực thi/ghi nhận trạng thái escrow và neo bằng chứng như hash, thời điểm, giao dịch. Chất lượng code, quyền tác giả, malware và việc sản phẩm có đúng yêu cầu vẫn phải được kiểm tra ngoài chuỗi. Nếu cơ sở dữ liệu tập trung đã đáp ứng đủ yêu cầu thì không nên đưa một phần lên blockchain chỉ để có blockchain.

### “NFT có chứng minh bản quyền không?”

> Không. NFT chỉ có thể đại diện cho một quyền hoặc license đã được xác định. Bản quyền còn phụ thuộc pháp luật và bằng chứng tác giả. Vì vậy Prova phải kiểm định nội dung và lưu provenance trước; NFT không thay thế bước đó.

### “AI báo sai thì sao?”

> AI chỉ trả tín hiệu nghi ngờ. Trường hợp không chắc chắn chuyển HOLD và manual review. Hệ thống phải hiển thị matched spans, cho phép giải trình và đo false-positive rate trên các dự án dùng chung boilerplate. Không tự động slash chỉ vì một điểm similarity.

### “Tại sao không dùng mô hình AI mạnh nhất?”

> Mục tiêu là kết quả tốt và kiểm chứng được, không phải dùng mô hình phức tạp nhất. Pricing đã cho thấy baseline phân nhóm thắng hoặc đáng tin hơn mô hình phức tạp trên dữ liệu proxy. Functional verification còn không cần AI nhưng lại chặn được scam “hộp rỗng” rất hiệu quả.

### “Dữ liệu ở đâu?”

> Matching và Pricing đang dùng dữ liệu công khai/proxy nên kết quả có giới hạn. Similarity dùng các dataset clone/plagiarism công khai và hard-negative. Kết quả production phải được đánh giá lại bằng dữ liệu Prova; nhóm không tuyên bố benchmark công khai sẽ giữ nguyên ngoài thực tế.

### “Dự án có dùng crypto để thanh toán ở Việt Nam không?”

> MVP dùng QR cho người phổ thông và chỉ giữ rail ví tự quản trên Avalanche Fuji cho demo/testnet. Không có số dư nội bộ, không giữ private key, không tự đổi VND–USDT và không bật mainnet trước khi có rà soát pháp lý cùng mô hình merchant rõ ràng.

### “Escrow của dự án đã xong chưa?”

> Chưa. Contract hiện tại là Asset Registry, chưa phải payment/escrow contract. Escrow rút gọn là phần kiến trúc và nghiên cứu cần triển khai/đánh giá; tiền thật và payout production nằm ngoài vertical slice hiện tại.

### “Điểm mới của luận văn là gì?”

> Điểm mới không phải phát minh marketplace, AI Matching hay blockchain. Trọng tâm là ghép job với freelancer theo cách đo và giải thích được, giảm false positive của clone detection trong kho mã có nhiều boilerplate, rồi dùng verification cùng bằng chứng bàn giao để hỗ trợ escrow và tranh chấp.

### “Làm sao cạnh tranh khi chưa có người dùng?”

> Không mở rộng đại trà. Bắt đầu bằng nhóm Client nhỏ có nhu cầu UI/UX, frontend và Web3 thật; đồng thời tuyển chọn developer/freelancer Việt Nam và catalog source code/template. Giá trị ban đầu phải cụ thể: job phù hợp hơn, milestone rõ, kiểm định đầu ra và bảo vệ reupload. Tạo nguồn cung và nhu cầu ban đầu là bài toán vận hành quan trọng ngang với kỹ thuật.

### “Nếu chỉ được giữ một tính năng khác biệt, em giữ gì?”

> Em giữ cơ chế **escrow gắn với delivery evidence và tiêu chí nghiệm thu**. Escrow bảo vệ tiền, còn bằng chứng bàn giao cho biết điều kiện giải ngân đã được đáp ứng hay chưa. Similarity và Functional Verification là lớp quan trọng giúp bằng chứng đó đáng tin hơn đối với source code.

---

## 15. Những câu không nên nói khi bảo vệ

| Không nên nói | Nên nói |
|---|---|
| “Prova chỉ là chợ bán source code.” | “Prova có hai luồng: Client đăng job để thuê freelancer và người dùng mua asset số làm sẵn.” |
| “Prova là marketplace AI + NFT + blockchain.” | “Prova giải quyết trust gap; mỗi công nghệ chỉ phụ trách một phần cụ thể của giao dịch.” |
| “AI đã tự tối ưu, định giá và match job thật trên frontend.” | “Frontend đang demo trải nghiệm; Matching/Pricing có API riêng nhưng cần nối end-to-end và đánh giá bằng dữ liệu Prova.” |
| “AI của em phát hiện chính xác hàng vi phạm.” | “AI phát hiện dấu hiệu tương đồng; kết luận vi phạm cần bằng chứng và quy trình review.” |
| “Blockchain chứng minh đây là tác giả thật.” | “Blockchain chứng minh một địa chỉ đã neo hash tại một thời điểm; quyền tác giả cần thêm bằng chứng pháp lý.” |
| “NFT bảo vệ bản quyền tuyệt đối.” | “NFT có thể đại diện license/quyền đã xác định, không tự tạo bản quyền.” |
| “Prova không có đối thủ.” | “Có nhiều marketplace; Prova khác ở quy trình kiểm định–bằng chứng–giao dịch.” |
| “Hệ thống đã có escrow, stake, slash và payment hoàn chỉnh.” | “Đó là kiến trúc đích; contract hiện tại mới là Asset Registry.” |
| “Mô hình AI luôn tốt hơn cách truyền thống.” | “Nhóm benchmark và chọn phương pháp thắng thực nghiệm, kể cả khi đó là baseline.” |
| “Người dùng phải có ví để dùng Prova.” | “Email + QR là luồng phổ thông; ví là lựa chọn cho người quen Web3.” |
| “Dự án làm đủ mọi loại tài sản số.” | “Đồ án tập trung source code/template; loại khác là hướng mở rộng.” |

---

## 16. Tóm tắt giá trị theo từng đối tượng

| Đối tượng | Giá trị Prova mang lại |
|---|---|
| **Client** | Chỉ giải ngân theo milestone đã nghiệm thu; đồng thời viết brief rõ hơn và tìm freelancer phù hợp |
| **Freelancer** | Biết tiền đã được cam kết, có bằng chứng bàn giao, nhận job gần kỹ năng và tích lũy uy tín từ đầu ra thật |
| **Buyer asset** | Giảm nguy cơ trả tiền cho hàng lỗi/sai cam kết; có điều kiện giao dịch và căn cứ tranh chấp rõ hơn |
| **Seller asset** | Giảm nguy cơ giao file nhưng không được trả; có bằng chứng giao nhận và dấu vết nguồn gốc |
| **Marketplace** | Tăng niềm tin để giao dịch xảy ra; giảm tranh chấp cảm tính và tạo dữ liệu cải thiện hệ thống |
| **Hội đồng/giảng viên** | Có bài toán nghiên cứu đo được, có benchmark, nêu rõ giới hạn và có lộ trình hoàn thiện luồng end-to-end |

---

## 17. Kết luận dùng để chốt phần trình bày

> **Prova là marketplace dành cho công việc và tài sản số kỹ thuật, được xây dựng để giảm nỗi sợ mất tiền giữa hai bên. Client/Buyer không phải trả tiền chỉ dựa trên lời hứa; Freelancer/Seller không phải giao sản phẩm chỉ dựa trên niềm tin. Tiền được bảo vệ bằng escrow, quá trình bàn giao được ghi nhận, đầu ra có thể được kiểm định và tranh chấp có bằng chứng. AI giúp tìm đúng người, duplicate detection hỗ trợ phát hiện sao chép, còn blockchain/NFT chỉ ghi nhận giao dịch và provenance — không tự thay thế việc kiểm tra chất lượng hay quyền tác giả.**

---

## 18. Nguồn nội bộ chính đã tổng hợp

- [`docs/research/Prova_Bao_cao_tong_hop.md`](research/Prova_Bao_cao_tong_hop.md)
- [`docs/research/Prova_Anh_xa_Mat_hang_Bai_toan_AI.md`](research/Prova_Anh_xa_Mat_hang_Bai_toan_AI.md)
- [`docs/research/Kien_truc_He_thong_Feature_Module.md`](research/Kien_truc_He_thong_Feature_Module.md)
- [`docs/research/scope-decision.md`](research/scope-decision.md)
- [`docs/research/verification-escrow-substitution-draft.md`](research/verification-escrow-substitution-draft.md)
- [`docs/research/Ke_hoach_thuc_thi_M19_M20_M21_Dual_Rail_Checkout.md`](research/Ke_hoach_thuc_thi_M19_M20_M21_Dual_Rail_Checkout.md)
- [`docs/FLOWCHART.md`](FLOWCHART.md)
- [`docs/decisions/001-code-ownership-detection-pipeline.md`](decisions/001-code-ownership-detection-pipeline.md)
- [`docs/decisions/002-module3-execution-roadmap.md`](decisions/002-module3-execution-roadmap.md)
- [`services/ai-service/app/matching/AI_MATCHING_MODULE.md`](../services/ai-service/app/matching/AI_MATCHING_MODULE.md)
- [`services/ai-service/app/matching/evaluation/results/benchmark_results.md`](../services/ai-service/app/matching/evaluation/results/benchmark_results.md)
- [`services/ai-service/app/pricing/README.md`](../services/ai-service/app/pricing/README.md)
- [`services/ai-service/app/pricing/05_DEFENSE_QA.md`](../services/ai-service/app/pricing/05_DEFENSE_QA.md)
- [`services/ai-service/app/similarity/module3_code/README.md`](../services/ai-service/app/similarity/module3_code/README.md)
- [`services/ai-service/app/similarity/module3_code/FLOW.md`](../services/ai-service/app/similarity/module3_code/FLOW.md)
- [`services/ai-service/app/similarity/module3_code/docs/DETECTION_FP_ANALYSIS.md`](../services/ai-service/app/similarity/module3_code/docs/DETECTION_FP_ANALYSIS.md)
- [`apps/web/app/components/client/ClientManageJobs.tsx`](../apps/web/app/components/client/ClientManageJobs.tsx)
- [`apps/web/app/components/client/ClientPostJobView.tsx`](../apps/web/app/components/client/ClientPostJobView.tsx)
- [`apps/web/app/components/client/ClientAISuggest.tsx`](../apps/web/app/components/client/ClientAISuggest.tsx)
- [`apps/web/app/components/client/ClientAIMatchingView.tsx`](../apps/web/app/components/client/ClientAIMatchingView.tsx)
- [`apps/web/app/components/freelancer/FreelancerJobListView.tsx`](../apps/web/app/components/freelancer/FreelancerJobListView.tsx)
- [`apps/web/app/components/freelancer/FreelancerApplyJobView.tsx`](../apps/web/app/components/freelancer/FreelancerApplyJobView.tsx)

## 19. Nguồn thị trường chính thức đã đối chiếu

- [Upwork — cách Client đăng job, nhận proposal và dùng AI hỗ trợ matching](https://www.upwork.com/resources/how-to-post-job-on-upwork)
- [Upwork — project, matching, milestone và payment protection](https://www.upwork.com/i/how-it-works/client/)
- [Fiverr — AI hỗ trợ tạo project brief và tìm freelancer](https://help.fiverr.com/hc/en-us/articles/4415601609361-Post-a-project-brief-get-tailored-offers-for-your-project)
- [Envato Market — các loại tài sản và cách license hoạt động](https://help.market.envato.com/hc/en-us/articles/62073696406041-About-Envato-Market-Buying-Themes-Templates-Code-from-Independent-Authors)
- [Envato — quy trình review item](https://help.author.envato.com/hc/en-us/articles/360000471923-How-to-Get-Your-Items-Through-Review-at-Envato)
- [Envato — chính sách phí tác giả](https://help.author.envato.com/hc/en-us/articles/360000472343-Pricing-Your-Items-Responsibly)
- [Codester — quy trình và chính sách seller](https://www.codester.com/info/seller)
- [Gumroad — tính năng bán sản phẩm số](https://gumroad.com/features)
- [Gumroad — phí nền tảng](https://gumroad.com/help/article/66-gumroads-fees)
- [itch.io — thanh toán, fraud review và revenue sharing](https://itch.io/docs/creators/payments)

> Các chính sách, mức phí và tính năng của nền tảng bên ngoài có thể thay đổi. Trước khi đưa số cụ thể vào slide hoặc luận văn, cần kiểm tra lại nguồn chính thức tại ngày trình bày.
