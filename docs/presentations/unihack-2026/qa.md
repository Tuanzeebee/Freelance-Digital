# Q&A chuẩn bị trước

Có 5 phút Q&A. Mỗi câu trả lời **2–3 câu**, nói xong thì dừng. Câu nào cần số liệu thì đọc đúng số trên slide, đừng làm tròn.

Câu hỏi xếp theo slide. Bị hỏi về slide nào thì nhờ BTC lùi về slide đó (hoặc tự bấm), chỉ vào màn hình rồi trả lời.

Ba câu nói dùng được cho mọi tình huống:
- *"Avalanche là lớp niềm tin, không phải lớp tiền."*
- *"Đừng tin lời tụi mình, mở Snowtrace ra kiểm."*
- Không biết thì nói thật: *"Phần đó tụi mình chưa đo / chưa làm, đây là cách tụi mình định làm…"*

---

## Phần A. Agent trả tiền theo lượt (slide 9): đọc kỹ phần này

### A1. Giải thích cho người không rành kỹ thuật (nói khoảng 30 giây)

> Bây giờ không chỉ con người dùng phần mềm, mà **AI cũng tự đi làm việc**: viết code, mua dữ liệu, gọi dịch vụ khác.
> Nhưng AI không đăng ký tài khoản được, không nhận mã OTP, không nhập thẻ ngân hàng.
> x402 giống **trạm thu phí không dừng**: xe chạy qua, trạm báo giá, tài khoản tự trừ đúng số tiền, không cần dừng lại làm thủ tục.
> Ở Prova, một con AI muốn hỏi *"đoạn code này có trùng với sản phẩm nào đang bán không?"* thì Prova báo giá 1 xu, AI tự ký trả, nhận kết quả, **xong trong một lần gọi**.
> AI chạy lỗi thì không thu tiền. Gửi lại tờ "séc" cũ để chạy lần nữa thì bị từ chối.

**Ví dụ về chữ ký** (nếu ai hỏi "ký là sao"):
> Giống viết một tờ séc: ghi rõ **trả 0,01 USDC, cho Prova, hết hạn sau 60 giây, số séc chỉ dùng một lần**. Prova chỉ cầm được tờ séc đó, không cầm được sổ séc hay con dấu của người trả.

### A2. Giải thích kỹ thuật (cho giám khảo dân kỹ thuật)

1. Agent `POST /api/v1/x402/similarity/check` mà chưa kèm thanh toán. Gateway trả **HTTP 402**, header `PAYMENT-REQUIRED` chứa:
   - scheme `exact`, mạng `eip155:43113` (Fuji);
   - token USDC Fuji `0x5425…Bc65`, giá `10000` (đơn vị nhỏ nhất, tức 0,01 USDC);
   - ví nhận `payTo`, hạn 60 giây.
2. Agent ký **EIP-712 `TransferWithAuthorization`** (chuẩn EIP-3009, có sẵn trong contract USDC). Nội dung ký gồm `from`, `to`, `value`, `validAfter`, `validBefore` và `nonce` ngẫu nhiên 32 byte. Ký hoàn toàn offline bằng private key của agent, không gửi giao dịch nào.
3. Agent gửi lại đúng request đó, kèm header `PAYMENT-SIGNATURE`. Gateway chạy theo thứ tự **verify → serve → settle**:
   - **verify:** blockchain-service kiểm chữ ký, số tiền, người nhận, thời hạn, nonce chưa dùng và số dư USDC.
   - **serve:** ai-service chạy kiểm trùng. Kết quả được giữ lại, chưa trả cho agent.
   - **settle:** relayer của Prova gọi `transferWithAuthorization` trên USDC và chờ receipt. Xong mới trả **200**, kèm kết quả và header `PAYMENT-RESPONSE` (tx hash).
4. Các trường hợp lỗi:
   - AI lỗi: trả nguyên lỗi, **không settle**.
   - Settle lỗi: trả **502**, **không đưa kết quả**.
   - Gửi lại payment cũ: **402 `nonce_used`**. Nonce do chính contract USDC chặn, không phụ thuộc database của Prova.
5. Chống spam: giới hạn 30 lần/phút mỗi IP. Muốn AI chạy thì phải có chữ ký hợp lệ và đủ số dư.
6. Bằng chứng chạy thật: staging ngày 25/11, tx `0x9dbed420…5ab3`, block 61,604,989, Success, 0,01 USDC từ agent tới Prova. Gửi lại payment đó thì nhận `402 nonce_used`.
7. Các facilitator x402 công khai chưa hỗ trợ Fuji, nên Prova tự làm phần verify/settle trong blockchain-service. Key relayer chỉ nằm ở service này.

### A3. `AGENT_PRIVATE_KEY` là gì, lấy ở đâu, sao phải điền, có đáng tin không

**Là gì?**
Private key của **ví riêng của agent**, tức ví mà agent dùng để trả tiền. Không phải key của Prova, cũng không phải key của người bán.

**Lấy ở đâu?** Người chạy agent (một developer hay một công ty) tự tạo, giống tạo một ví mới:
- Tự tạo bằng thư viện: `viem` (`generatePrivateKey()`), `cast wallet new` (Foundry), hoặc xuất ra từ MetaMask.
- Dùng dịch vụ ví dành cho agent / ví server. Key nằm trong phần cứng bảo mật của nhà cung cấp, agent chỉ gọi lệnh "ký".
- Nạp USDC vào ví. Trên testnet thì lấy miễn phí ở `faucet.circle.com`, chọn mạng Avalanche Fuji. **Không cần AVAX**, vì Prova trả gas.

**Sao phải điền vào?**
Vì agent phải **tự ký** tờ "séc" thanh toán, và ký thì cần key. Biến môi trường `AGENT_PRIVATE_KEY` chỉ được đọc **trên máy của agent** để ký tại chỗ. Key không bao giờ rời khỏi máy đó: thứ gửi lên Prova chỉ là chữ ký, không phải key.

**Có đáng tin không?** Trả lời theo ba ý:
1. **Prova không bao giờ thấy key.** Script demo không in key, không in chữ ký, và chỉ gửi chữ ký qua HTTPS.
2. **Chữ ký bị khoá chặt.** Nó chỉ chuyển được **đúng số tiền, đúng người nhận, trong 60 giây, một lần**. Prova không rút thêm được đồng nào, và chuyện này do contract USDC của Circle kiểm, không phải do Prova hứa.
3. **Rủi ro lớn nhất là lộ key trên máy agent, và rủi ro đó thuộc về người chạy agent**, giống lộ mật khẩu ngân hàng của chính mình. Cách giảm rủi ro: ví riêng cho agent, chỉ nạp ít tiền như ví tiêu vặt, đặt hạn mức chi, hoặc dùng ví do nhà cung cấp giữ key.

**Trong demo này:** ví agent là ví testnet riêng của Tuấn. Key chỉ nằm trong file `.env` trên máy local, **không đưa lên staging**, không commit, không in ra.

**Nếu bị hỏi vặn "agent có trả bừa theo giá server đòi không?":**
> Script demo chỉ chấp nhận trả trên Fuji theo đúng scheme `exact`, và in rõ giá trước khi ký. Agent thật nên đặt **giá trần**, ví dụ không ký quá 0,05 USDC mỗi lượt. Đây là việc tụi mình sẽ thêm vào agent mẫu.

(Nói thật như vậy. Script hiện tại chưa có giá trần.)

### A4. Vì sao cần agent? Ai dùng?

**Nói gọn:** người dùng ngày càng **giao việc cho AI**. Nếu chỉ con người bấm được nút "kiểm trùng" thì AI của họ không dùng được Prova.

Ba nhóm sẽ dùng:
1. **Lập trình viên dùng AI viết code** (Claude Code, Cursor…). Trước khi đưa code vào sản phẩm hay đem bán, AI tự hỏi Prova *"đoạn này có trùng với tài sản nào đang được bảo hộ không?"*, giống chạy kiểm tra giấy phép tự động.
2. **Nền tảng khác** (chợ code, trang freelance khác) muốn kiểm trùng file người dùng tải lên. Họ gọi API của Prova, trả theo lượt, không cần ký hợp đồng hay mở tài khoản trước.
3. **Agent mua hộ:** trước khi mua một bộ source, agent của người mua kiểm xem đó có phải đồ copy không.

**Vì sao không dùng API key và hoá đơn tháng như bình thường?**
- API key bắt phải đăng ký, xác minh, gắn thẻ và đối soát hoá đơn. Agent không làm được, và một agent dùng hàng chục dịch vụ thì không thể mở tài khoản ở từng nơi.
- Với khoản 1 xu thì phí thẻ còn lớn hơn cả tiền dịch vụ. Trả theo lượt bằng stablecoin xác nhận trong vài giây, phí thấp, nên mới đáng làm.

**Sao lại là Avalanche?**
Xác nhận nhanh nên agent không phải chờ lâu, phí thấp nên thu được khoản 0,01. USDC trên Avalanche hỗ trợ sẵn EIP-3009, và mọi lượt trả đều hiện công khai trên Snowtrace.

### A5. Câu hỏi khác về x402

- **"Khác gì MCP server ở slide 11?"**
  MCP dành cho **người dùng có tài khoản Prova**: họ cho Claude hay ChatGPT làm việc thay mình bằng token của chính họ và trả bằng AI Credit, có màn hình xác nhận chi phí. x402 dành cho **agent không có tài khoản**: trả tiền theo từng lượt.
- **"Code agent gửi lên có bị Prova lưu không?"**
  Không. Lượt kiểm chỉ so với kho tài sản rồi trả điểm, không thêm code đó vào kho.
- **"Agent không cần AVAX à, ai trả gas?"**
  Relayer của Prova trả gas lúc settle, nên agent chỉ cần USDC. Với khoản nhỏ như vậy, bắt agent giữ thêm AVAX là rào cản vô ích.
- **"Thu USDC có phạm luật không?"**
  Đây là USDC **testnet** trên Fuji, không có giá trị, không có tỉ giá, và tính năng tắt mặc định. Dùng tài sản mã hoá để thanh toán thì bị cấm theo NĐ 52/2024, nên tụi mình chỉ chứng minh kỹ thuật trên testnet. Bản thật chỉ bật khi luật cho phép.
- **"Điểm 0.11, level safe nghĩa là gì?"**
  Mức giống nhau so với tài sản gần nhất trong kho: 0.11 là thấp, nên được xếp "an toàn". Điểm cao thì bị đánh dấu "nghi ngờ" kèm tài sản bị trùng, để người xem lại.

---

## Phần B. Theo từng slide

### Slide 1–2 · Bìa, "Proof you made it first"
- **"Proof you made it first" chứng minh được gì?**
  Chứng minh **người này đã có đúng nội dung này từ thời điểm X**: mã băm và mốc thời gian nằm trên chain, không ai sửa được. Nó không tự chứng minh ai là tác giả. Đó là bằng chứng để dùng khi tranh chấp.
- **"Without trusting us" là sao?**
  Trang `/verify` để trình duyệt tự đọc contract trên Avalanche qua RPC công khai, không hỏi server của Prova. Nếu dữ liệu của Prova lệch với chain thì kết quả trên chain là đúng.

### Slide 3 · Câu chuyện nhóm Zalo
- **"Có số liệu lừa đảo không?"**
  Không đưa số, vì đây là điều mình tự thấy khi tham gia các nhóm. Mình không muốn bịa số liệu.
- **"Sao không nhờ admin nhóm làm trung gian?"**
  Trung gian vẫn là một người phải tin, và lúc cãi nhau vẫn chỉ có ảnh chụp màn hình. Prova thay "tin người" bằng bằng chứng mà ai cũng tự kiểm được.
- **"Prova xử lý chuyện code mua về chạy không lên thế nào?"**
  AI chỉ kiểm **tính nguyên bản**, không đảm bảo code chạy được. Người mua báo lỗi đơn hoặc mở tranh chấp ngay trên Prova. Mọi sự kiện của đơn được neo Merkle root lên Avalanche, nên khi phân xử không ai sửa lại được lịch sử.

### Slide 4 · Lớp niềm tin, không phải lớp tiền
- **"Blockchain để làm gì nếu tiền vẫn đi VietQR?"**
  Blockchain giữ phần cần niềm tin: ai sở hữu, từ khi nào, lịch sử đơn hàng không bị sửa. Tiền thì luật Việt Nam đã có đường đi hợp pháp là chuyển khoản VND. Tách hai thứ ra thì làm được ngay hôm nay.
- **"Sao chọn Avalanche mà không phải chain khác?"**
  Xác nhận trong vài giây và phí thấp nên ghi được cho từng đơn nhỏ. Tương thích EVM nên dùng được chuẩn có sẵn (ERC-721, EIP-712, USDC với EIP-3009) và OpenZeppelin, và ai cũng tự kiểm được trên Snowtrace. Về sau có thể chạy L1 riêng cho Prova nếu lượng đăng ký lớn. Và cộng đồng team1 Vietnam đã cho tụi mình 30 ngày build thật trên Fuji.
- **"Sao không đưa hết lên chain?"**
  Đưa tiền lên chain thì vướng luật. Còn file thì nặng và có thể chứa dữ liệu riêng tư. Lên chain chỉ cần mã băm và sự kiện là đủ để chứng minh.

### Slide 5 · Prova làm gì
- **"Khác OpenSea hay Upwork chỗ nào?"**
  Upwork không chứng minh được ai làm trước. Trên OpenSea ai mint cũng được, kể cả đồ copy. Prova chỉ cho đăng ký sau khi AI kiểm trùng xong, và gắn với marketplace, hợp đồng, tranh chấp có thật.
- **"tree-sitter + winnowing là gì?"**
  tree-sitter đọc code thành cây cú pháp. Winnowing lấy "vân tay" theo cấu trúc của cây đó. Đổi tên biến hay format lại vẫn bị nhận ra.
- **"AI kiểm sai thì sao?"**
  AI chỉ đánh dấu "nghi ngờ" kèm điểm, không tự kết luận là vi phạm. Có quy trình báo cáo vi phạm, tranh chấp và kháng nghị. Contract có sẵn chức năng khoá NFT khi có tranh chấp, nhưng việc nối tự động từ quy trình tranh chấp sang contract là bước tiếp theo, **đừng nói là đã chạy tự động**.
- **"Thiết kế, ảnh thì kiểm thế nào?"**
  Code được so theo cấu trúc. Các loại file khác hiện chủ yếu bắt **trùng y hệt** qua mã băm SHA-256. Nhận diện ảnh na ná nhau là việc để sau.

### Slide 6 · Quy trình 6 bước
- **"EIP-712 attestation là gì?"**
  Prova ký một "con dấu đã kiểm" có cấu trúc (EIP-712) lên mã băm của nội dung. Contract chỉ cho đăng ký khi có con dấu này, nên không ai đăng ký được nội dung chưa qua kiểm.
- **"Prova có thể ký bừa không? Admin có làm bậy được không?"**
  Prova không giữ key của người bán, nên không chuyển NFT hộ được. Key registrar chỉ ký "đã qua kiểm tra" và khoá/mở khi có tranh chấp. Lịch sử đơn được anchor lên chain, nên sửa lén là lộ. Key production nằm trong Vault.
- **"Người bán không có ví, không biết crypto thì sao?"**
  Đăng nhập bằng email qua Privy là có ví nhúng, không cần cài MetaMask.
- **"Ai trả gas đăng ký?"**
  Người bán ký và trả gas từ ví của họ, khoảng 182 nghìn gas, trên Fuji là token testnet. Tài trợ gas cho người bán là việc đang cân nhắc.
- **"Quét virus bằng gì?"**
  ClamAV, chạy trong worker của asset-service, trước khi nội dung được kiểm trùng.
- **"Commit-reveal để làm gì?"**
  Người bán khoá trước một mốc thời gian mà chưa lộ nội dung. Khi đăng ký thật, mốc sớm đó được giữ lại, nên chứng minh được "tôi có nó từ ngày X".

### Slide 7 · Video demo
- **"Video có dựng hay giả không?"**
  Quay thật trên provaspace.app. Mã giao dịch nằm ở cuối video: `0xf5ee…2fa6`, block 61,666,270. Mở Snowtrace là thấy giao dịch Success, gửi từ chính ví người bán, mint ra NFT PROVA.
- **"Sao trang verify không cần đăng nhập?"**
  Vì nó chỉ đọc dữ liệu công khai trên chain. Ai cũng phải kiểm được, kể cả người không có tài khoản Prova.

### Slide 8 · Trên Avalanche
- **"Verified nghĩa là gì?"**
  Mã nguồn của contract đã được công khai và đối chiếu với bytecode trên Snowtrace, nên ai cũng đọc được contract thật sự làm gì.
- **"ProvaEscrow để làm gì nếu tiền thật đi VietQR?"**
  Đó là escrow **trên testnet**: báo giá có chữ ký, giải ngân hoặc hoàn tiền, người mua tự lấy lại tiền sau 30 ngày nếu không ai xử lý. Nó chứng minh mô hình kỹ thuật. Tiền thật chưa đi qua đây vì vướng luật.
- **"Evidence anchor là gì, sao ghi là sender mà không phải contract?"**
  Prova gom các sự kiện của đơn hàng và tranh chấp thành một cây Merkle, rồi ghi **gốc Merkle** lên chain bằng một giao dịch từ ví anchor `0x53E4…E5B2` gửi cho chính nó. Không cần contract riêng. Sửa một sự kiện cũ là gốc không còn khớp.
- **"182,541 gas là đắt hay rẻ?"**
  Đó là gas của một lần đăng ký kèm mint NFT. Trên mainnet thì phí phụ thuộc giá gas lúc đó. Trên Avalanche gas thấp nên ghi được cho từng tài sản. (Đừng đọc con số tiền cụ thể nếu chưa tra.)
- **"NFT này có giá trị pháp lý không?"**
  NFT là **bằng chứng điện tử** về thời điểm và nội dung, mạnh hơn ảnh chụp màn hình. Dữ liệu điện tử được dùng làm chứng cứ, nhưng NFT **không thay** giấy chứng nhận của Cục Bản quyền tác giả. Quyền tác giả tự phát sinh khi tạo ra tác phẩm, còn Prova giúp có bằng chứng khi xảy ra tranh chấp.

### Slide 10 · Làm để chạy ở Việt Nam
- **"Sao không lên mainnet?"**
  Theo NĐ 52/2024, crypto chưa phải phương tiện thanh toán hợp pháp, và giữ tiền hộ người mua cần giấy phép trung gian thanh toán. Contract đã sẵn sàng: lên C-Chain chỉ là đổi mạng khi luật cho phép.
- **"Vậy Prova có giữ tiền người mua không?"**
  Hiện chưa: cổng thanh toán đang ở chế độ test. Giữ tiền hộ cần giấy phép, nên khi chạy thật thì một **đối tác có giấy phép** (ngân hàng hoặc tổ chức trung gian thanh toán) giữ tiền. Prova chỉ ra lệnh giải ngân hoặc hoàn tiền dựa trên bằng chứng.
- **"Đã đăng ký sàn thương mại điện tử chưa?"**
  Prova đang thử nghiệm, chưa giao dịch thương mại. Các thủ tục như đăng ký sàn với Bộ Công Thương và xác thực người bán sẽ làm trước khi nhận tiền thật.

### Slide 11 · Làm thật
- **"500 người dùng đồng thời đo thế nào?"**
  Load test bằng k6 với 100, 250 và 500 người dùng ảo trên staging, 0 lỗi.
- **"2,150 test là test gì?"**
  2.150 test của web (Vitest) đang pass. Contract AssetRegistry có 29 test, coverage 100%.
- **"Có bao nhiêu người dùng thật?"**
  Nói thật: chưa có số liệu công khai. Web đang chạy ở provaspace.app, app Android đang closed testing trên Google Play. Tụi mình ưu tiên làm đúng luật và chạy ổn định trước.
- **"App Android có ví crypto không?"**
  Không. Bản trên Google Play chỉ để xem và dùng, không mua trong app, không có tính năng crypto, theo chính sách của Play.
- **"MCP là gì?"**
  Chuẩn để Claude và ChatGPT dùng công cụ bên ngoài. Người dùng kết nối tài khoản Prova, rồi AI tìm job, tìm freelancer, tạo bản nháp thay họ, đi qua cùng API gateway và cùng quyền hạn. Mỗi lượt AI tốn Credit đều phải được người dùng xác nhận.
- **"Mô hình kiếm tiền?"**
  Phí giao dịch trên đơn VND, gói Plus/Pro cho người bán, AI Credit cho các tính năng AI. Về sau có thêm phí theo lượt từ agent qua x402, khi luật cho phép.

### Slide 12 · Tiếp theo
- **"NFT metadata là thiếu gì?"**
  Hiện `tokenURI` còn trống, nên ví và marketplace chỉ thấy số token, chưa thấy tên hay ảnh tài sản. Bước tiếp theo là thêm metadata.
- **"x402 everywhere là sao?"**
  Mở thêm AI Matching và định giá cho agent trả theo lượt, vẫn trên testnet cho tới khi luật cho phép.
- **"Khi nào lên mainnet?"**
  Khi khung pháp lý cho phép. Hiện có Luật Công nghiệp công nghệ số và nghị quyết thí điểm thị trường tài sản mã hoá, nhưng thanh toán bằng crypto vẫn bị cấm. Phần kỹ thuật đã sẵn.

### Slide 13 · Kết
- **"Quét QR ra gì?"**
  Ra trang `provaspace.app/verify`. Không cần đăng nhập, nhập mã tài sản là trình duyệt tự đọc chain.

---

## Đừng nói
- "Hoàn toàn hợp pháp". Hãy nói: "thiết kế để không chạm vùng luật cấm, và trước khi có tiền thật sẽ hỏi ý kiến luật sư".
- "NFT là giấy chứng nhận bản quyền".
- "Khoá NFT khi tranh chấp đã chạy tự động".
- Số người dùng, doanh thu, đối tác: chưa có số liệu.
- Giá tiền cụ thể của gas mainnet khi chưa tra.
