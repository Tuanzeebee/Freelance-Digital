# Bộ Q&A học nhanh — Avalanche, AI Matching và đăng bán Asset

Mục tiêu: nắm phần lõi để trình bày trong một ngày. Câu trả lời mẫu theo hệ thống Prova hiện tại; có thể rút gọn bằng phần **Câu nhớ nhanh**.

## 1. Avalanche và blockchain Prova

### Q1. Avalanche là gì?
**Trả lời mẫu:** Avalanche là nền tảng blockchain đa chuỗi. Primary Network có các chain với nhiệm vụ khác nhau; hệ sinh thái cũng cho phép tạo Avalanche L1 riêng, với luật và validator phù hợp từng ứng dụng.

### Q2. Avalanche có những chain nào?
**Trả lời mẫu:** Primary Network gồm ba chain: **C-Chain** chạy smart contract tương thích EVM; **P-Chain** quản lý validator và hoạt động cấp nền tảng/Avalanche L1; **X-Chain** quản lý tài sản số gốc. Ngoài ra còn có Avalanche L1 độc lập. Khi nói “ba chain Avalanche”, cần nói rõ đây là ba chain của Primary Network.

### Q3. Prova đang dùng mạng nào?
**Trả lời mẫu:** Prova đang chạy phần blockchain trên **Fuji Testnet, C-Chain, chain ID 43113**. Đây là testnet, token không quy đổi thành tiền thật. Mainnet C-Chain có chain ID 43114 nhưng không phải môi trường Prova đang dùng cho các chức năng này.

### Q4. Prova ứng dụng Avalanche ở đâu?
**Trả lời mẫu:** Avalanche là **lớp xác minh và lưu dấu tin cậy**, không phải lớp tiền. `AssetRegistry` ghi nhận Asset đã đăng ký, hash và chủ sở hữu; đăng ký đồng thời mint NFT. Trang verify cho phép người khác tự kiểm tra ownership. Prova còn neo Merkle root của lịch sử đơn hàng/vụ việc để phát hiện dữ liệu bị sửa. `ProvaEscrow`/ví sandbox là demo Fuji cho tài khoản SANDBOX.

### Q5. Vì sao chọn Avalanche?
**Trả lời mẫu:** Contract Prova viết bằng Solidity và cần tương thích EVM. C-Chain tương thích EVM nên dùng được công cụ Solidity và ví EVM hiện có. Fuji cho phép demo transaction để người ngoài tự kiểm tra trên explorer mà không dùng tiền thật. Điều này phù hợp mục tiêu chứng minh ownership và tính toàn vẹn dữ liệu.

**Tránh nói** “nhanh nhất” hoặc “rẻ nhất” nếu không có phép đo so sánh của dự án.

### Q6. NFT đại diện cho cái gì?
**Trả lời mẫu:** NFT đại diện cho chứng nhận on-chain gắn với một Asset, không phải file gốc. `AssetRegistry` là ERC-721; `tokenId` bắt nguồn từ `assetId`. File không được ghi lên blockchain; contract lưu cam kết/hash để kiểm chứng. Khi đăng ký thành công, NFT được mint vào ví seller.

### Q7. Ai gửi giao dịch đăng ký Asset?
**Trả lời mẫu:** Seller kết nối ví và tự ký `register()` trên trình duyệt. Backend không gửi transaction thay seller; blockchain-service chỉ ký attestation EIP-712 cho kết quả kiểm tra. Backend đợi receipt rồi xác minh đúng contract, đúng Asset và đúng seller mới chuyển trạng thái sang `REGISTERED`.

### Q8. Prova dùng Avalanche để thu tiền VND không?
**Trả lời mẫu:** Không. Tiền thật thanh toán bằng VND qua VietQR. Giao dịch on-chain ở Fuji được gắn nhãn demo/testnet, không có quy đổi hay rút thành tiền thật. Ví sandbox chỉ dành cho SANDBOX và tắt mặc định.

## 2. AI Matching

### Q9. AI Matching giải quyết bài toán gì?
**Trả lời mẫu:** Matching tìm và xếp hạng freelancer phù hợp với Job. Nó không tự tuyển người hay quyết định hợp đồng; hệ thống trả ứng viên liên quan cùng lý do để người đăng Job xem xét.

### Q10. Matching hoạt động như thế nào?
**Trả lời mẫu:** Hệ thống nhận nội dung Job và hồ sơ `match_card`. Query tiếng Anh dùng BM25 để tìm ứng viên theo từ khóa; query tiếng Việt có hoặc không dấu ưu tiên SBERT đa ngôn ngữ. Sau đó re-rank theo trọng số hiện tại: điểm retrieval 0.40, trùng kỹ năng (Jaccard) 0.40, rating 0.12 và completion rate 0.08; API mặc định trả top 5 cùng lý do.

### Q11. BM25 và SBERT khác nhau ra sao?
**Trả lời mẫu:** BM25 tìm tốt khi từ trong Job và hồ sơ khớp nhau. SBERT biểu diễn câu thành vector để tìm nội dung gần nghĩa, phù hợp hơn với query tiếng Việt trong benchmark của Prova. Theo ADR-042, tiếng Việt dùng SBERT trước; nếu không dùng được thì dịch Việt–Anh rồi BM25; nếu dịch cũng lỗi thì BM25 trên câu gốc.

### Q12. Kết quả Matching có phải quyết định cuối?
**Trả lời mẫu:** Không. Đây là gợi ý có xếp hạng và giải thích. Người đăng Job vẫn xem hồ sơ và tự quyết định. Chất lượng còn phụ thuộc dữ liệu hồ sơ và cần tiếp tục đo trên dữ liệu thật của Prova.

## 3. Quét virus và phát hiện trùng lặp

### Q13. Prova quét virus file như thế nào?
**Trả lời mẫu:** Seller tải gói ZIP vào vùng staging riêng. Asset worker kiểm checksum, cấu trúc ZIP, giới hạn file và exact duplicate, sau đó stream bytes tới **ClamAV (`clamd`)**. ClamAV trả `OK` hoặc chữ ký phát hiện. Nếu sạch, gói mới đi tiếp tới AI similarity. Nếu ClamAV lỗi hoặc không thể quét, hệ thống retry/requeue hoặc giữ trạng thái lỗi; không tự coi là sạch. File phát hiện mã độc bị từ chối và xóa khỏi staging.

### Q14. Quét virus có giống AI so trùng code không?
**Trả lời mẫu:** Không. **ClamAV** tìm mã độc theo chữ ký/quy tắc antivirus. **AI similarity** so nội dung với Asset hiện có để tìm dấu hiệu giống/trùng. File sạch virus vẫn có thể bị gắn cờ trùng; code không trùng cũng không chứng minh file sạch mã độc.

### Q15. AI similarity kiểm tra mã nguồn ra sao?
**Trả lời mẫu:** Module similarity chuẩn hóa mã theo ngôn ngữ bằng tree-sitter khi có grammar, tạo fingerprint bằng winnowing, dùng LSH và inverted index để lấy ứng viên, rồi so sâu hơn bằng cấu trúc AST, token và fingerprint. Kết quả có điểm similarity, đoạn/vị trí giống và cờ nghi ngờ.

### Q16. Điểm similarity cao có chứng minh đạo nhái không?
**Trả lời mẫu:** Không. Similarity là tín hiệu để xem xét, không phải kết luận vi phạm. Có thể có thư viện chung, mã mẫu hoặc hai người cùng giải một bài toán. Trường hợp đáng ngờ cần review và đối chiếu bằng chứng; quyết định vi phạm thuộc quy trình tranh chấp/con người, AI không tự phạt.

## 4. Quy trình đăng bán Asset

### Q17. Seller đăng bán Asset qua bước nào?
**Trả lời mẫu:** Nhớ chuỗi: **Tạo nháp → tải ZIP → kiểm tra an toàn → AI similarity → seller ký đăng ký on-chain → xác nhận receipt → đặt giá và đăng bán.** Cụ thể:
1. Seller tạo Asset/metadata; trình duyệt tải ZIP multipart lên MinIO staging.
2. Khi upload hoàn tất, worker kiểm checksum, cấu trúc/giới hạn ZIP, exact duplicate và ClamAV.
3. Nếu sạch, asset-service gửi sự kiện cho ai-service kiểm similarity.
4. Kết quả đạt chuyển `PASSED`; cần xem xét chuyển `HOLD`; bị từ chối chuyển `REJECTED`.
5. Bản gốc được mã hóa trước khi lưu ở bucket riêng.
6. Blockchain-service ký attestation; seller lấy tham số và tự ký `register()` trên Fuji.
7. Backend xác minh receipt rồi ghi `REGISTERED`.
8. Seller đặt giá/giấy phép rồi bấm đăng; chỉ Asset `REGISTERED` mới thành `LISTED` và xuất hiện trên marketplace.

### Q18. Vì sao không hiển thị bán ngay sau upload?
**Trả lời mẫu:** Hệ thống cần kiểm tra file, nhận kết quả kiểm duyệt, đăng ký bằng chứng on-chain và xác nhận transaction. Chỉ Asset `REGISTERED` mới được `LISTED`, giúp tránh đưa file lỗi, file nhiễm mã độc hoặc Asset chưa có chứng nhận lên bán.

### Q19. File gốc được bảo vệ thế nào?
**Trả lời mẫu:** File gốc nằm trong bucket private và được mã hóa AES-256-GCM theo envelope encryption. Buyer chỉ tải khi có quyền; download token có thời hạn ngắn và endpoint kiểm tra quyền trước khi trả file.

### Q20. Nếu AI, ClamAV hoặc blockchain lỗi thì sao?
**Trả lời mẫu:** Lỗi không được chuyển thành thành công. ClamAV được retry/requeue; AI lỗi không tự duyệt Asset mà để lỗi/chờ xử lý lại. Nếu transaction revert hoặc receipt không khớp, Asset không được đánh dấu `REGISTERED` và có thể thử đăng ký lại.

## 5. Câu hỏi kiến trúc thường gặp

### Q21. Vì sao cần blockchain khi đã có database?
**Trả lời mẫu:** Database phục vụ nghiệp vụ và cập nhật nhanh. Blockchain thêm một điểm kiểm chứng độc lập để người ngoài tự đọc ownership, transaction và dấu thời gian. Prova không đưa file lớn hay thông tin riêng tư lên chain; chỉ đưa dữ liệu cam kết cần kiểm chứng.

### Q22. Giới hạn hiện tại của hệ thống là gì?
**Trả lời mẫu:** Blockchain đang ở Fuji Testnet, chưa chứng minh vận hành mainnet hay thanh toán crypto thật. AI Matching và similarity cần tiếp tục đánh giá bằng dữ liệu thật của Prova. Similarity không tự xác định quyền tác giả. File gốc còn phụ thuộc việc bảo vệ khóa mã hóa và vận hành storage.

## 6. AI Pricing

### Q23. AI Matching dựa trên tiêu chí nào để gợi ý freelancer?
**Trả lời mẫu:** Matching có hai bước. Đầu tiên tìm ứng viên theo nội dung: Job tiếng Anh dùng BM25, tiếng Việt dùng SBERT đa ngôn ngữ. Sau đó re-rank theo bốn thành phần: độ liên quan nội dung (40%), trùng kỹ năng theo Jaccard (40%), rating (12%) và completion rate (8%). Hệ thống trả top 5 cùng lý do; đây là gợi ý để người đăng Job tự đánh giá, không tự quyết định tuyển.

### Q24. AI Pricing đưa ra mức giá bằng cách nào?
**Trả lời mẫu:** API trả **giá gợi ý P50** và khoảng **P25–P75** bằng VND. Hiện tại mô hình được serve là median của nhóm `subcategory` (có fallback lên nhóm category/nhóm dự phòng nếu thiếu dữ liệu), dựa trên loại Asset và phân khúc. Đây là mức tham khảo cho seller lúc đăng, seller tự quyết định giá cuối.

### Q25. Pricing xét những thông tin nào?
**Trả lời mẫu:** Phân khúc Asset (`asset_type`/`subcategory`) quyết định nhóm giá baseline hiện đang dùng. Người bán có thể khai báo hoặc sửa bốn mục: quy mô phạm vi (scope), độ hoàn thiện, loại license và mức bundle. Hệ thống có thể điền trước một số lựa chọn từ mô tả; scope/độ hoàn thiện điều chỉnh P50 bên trong khoảng, license/bundle nhân khoảng theo hệ số công khai. Nếu có bằng chứng kích thước file, mismatch guard có thể gắn cờ khi mô tả quá lớn so với evidence và giới hạn giá. Những lựa chọn này là điều chỉnh/guard của service, không phải toàn bộ đều là feature học của baseline.

### Q26. Vì sao Pricing đang dùng median thay vì XGBoost? Giá có chính xác không?
**Trả lời mẫu:** Đã benchmark XGBoost, k-NN và các nhóm feature trên dữ liệu proxy. Không model nào vượt median theo subcategory đủ ngưỡng đã đặt trước, nên hệ thống chọn baseline đơn giản hơn thay vì đưa model kém hơn ra dùng. Dữ liệu hiện lấy từ các mức giá dịch vụ Fiverr/Upwork, chưa phải giao dịch Asset thật của Prova, nên confidence tối đa là `medium`; không nên gọi đây là “giá AI chứng nhận” hay cam kết giá bán được. Khi có đủ giao dịch Asset thật, kế hoạch là chuyển sang marketplace mode và học từ giao dịch thành công.

## 7. Bản trình bày 45 giây

> Prova là marketplace cho tài sản số. Khi seller đăng gói ZIP, hệ thống kiểm cấu trúc và hash, quét mã độc bằng ClamAV, rồi dùng AI similarity để tìm nội dung giống Asset đã có. Similarity chỉ tạo tín hiệu review, không tự kết luận đạo nhái. Nếu qua kiểm tra, seller tự ký đăng ký Asset trên Avalanche Fuji C-Chain; contract lưu bằng chứng/hash và mint ERC-721 vào ví seller. Backend xác minh receipt rồi Asset mới được niêm yết. Avalanche là lớp tin cậy để xác minh ownership và lịch sử; tiền thật vẫn thanh toán VND qua VietQR. AI Matching dùng BM25 cho tiếng Anh, SBERT đa ngôn ngữ cho tiếng Việt, rồi xếp hạng theo nội dung, kỹ năng và tín hiệu hồ sơ.

## 8. Lịch học trong một ngày

1. **45 phút — Avalanche:** học Q1–Q8; nhớ C/P/X, Fuji 43113, C-Chain là chain Prova dùng, blockchain là lớp tin cậy chứ không phải tiền VND.
2. **45 phút — Matching:** học Q9–Q12; tự giải thích BM25/SBERT bằng lời của mình.
3. **45 phút — Pricing:** học Q23–Q26; nhớ baseline hiện dùng là median theo subcategory và dữ liệu chưa phải giao dịch Prova.
4. **60 phút — Asset pipeline:** vẽ lại Q17 từ trí nhớ; phân biệt ClamAV với similarity.
5. **45 phút — Hỏi đáp phản biện:** luyện Q16, Q18, Q20–Q22; tập nói giới hạn ngắn và thẳng.
6. **30 phút — Tự kiểm tra:** trình bày bản 45 giây, sau đó trả lời ngẫu nhiên hai câu mỗi phần mà không nhìn tài liệu.

## 9. Bộ câu hỏi mô phỏng ban giám khảo Avalanche

### Q27. Vì sao dự án cần blockchain? Tại sao không dùng database thông thường?
**Trả lời mẫu:** Database vẫn là nơi chạy nghiệp vụ và lưu dữ liệu chi tiết. Blockchain bổ sung một lớp kiểm chứng công khai: người ngoài có thể tự kiểm tra ownership của Asset và dấu vết lịch sử mà không chỉ dựa vào lời xác nhận của Prova. Chúng em chỉ ghi dữ liệu cam kết cần xác minh lên chain, không đưa file gốc hoặc dữ liệu riêng tư lên đó.

### Q28. Vì sao chọn Avalanche thay vì một chain EVM khác?
**Trả lời mẫu:** Nhu cầu hiện tại là chạy Solidity/EVM, để seller tự ký giao dịch và để người ngoài kiểm tra được bằng explorer. Avalanche C-Chain đáp ứng khả năng tương thích đó; Fuji cho môi trường testnet để trình diễn mà không dùng tiền thật. Chúng em chọn vì phù hợp use case và stack hiện có, không khẳng định Avalanche luôn tốt hơn mọi chain khác.

### Q29. Dự án dùng chain nào, chain ID bao nhiêu? Vì sao?
**Trả lời mẫu:** Chúng em dùng Avalanche **C-Chain trên Fuji Testnet, chain ID 43113**. C-Chain hỗ trợ EVM nên chạy được contract Solidity của Prova. C/P/X là ba chain của Primary Network; P-Chain và X-Chain không trực tiếp chạy AssetRegistry.

### Q30. Contract lưu gì lên chain, và không lưu gì?
**Trả lời mẫu:** `AssetRegistry` lưu ID Asset, chủ sở hữu, content hash, fingerprint root, CID tham chiếu tới bundle đã mã hóa, thời điểm và trạng thái. Chain không lưu file ZIP hay toàn bộ nội dung mã nguồn. Hash cho phép kiểm tra nội dung có bị đổi hay không mà không công khai file.

### Q31. Hãy mô tả một lần đăng Asset từ đầu đến cuối.
**Trả lời mẫu:** Seller tạo Asset và tải ZIP. Worker kiểm cấu trúc, exact duplicate và ClamAV; ai-service kiểm similarity. Khi được duyệt, hệ thống mã hóa file gốc và blockchain-service ký attestation EIP-712. Seller nhận tham số rồi tự ký `register()` bằng ví trên Fuji. Blockchain-service kiểm receipt, contract và event; asset-service chỉ chuyển sang `REGISTERED` sau khi xác nhận. Seller mới đặt giá và đăng bán để thành `LISTED`.

### Q32. Tại sao backend không gửi transaction thay seller?
**Trả lời mẫu:** Để seller giữ quyền kiểm soát ví và trực tiếp chấp thuận hành động on-chain. Backend chỉ cấp attestation có chữ ký xác nhận kết quả pipeline; private key registrar không giữ tài sản seller và không ký giao dịch register thay họ. Seller là người trả gas testnet và submit transaction.

### Q33. Làm sao contract biết attestation là thật, không bị sửa hoặc dùng lại?
**Trả lời mẫu:** Attestation EIP-712 gắn với `assetId`, ví owner, content hash, fingerprint root, hash của CID, nonce và deadline. Contract kiểm chữ ký khôi phục đúng địa chỉ có `REGISTRAR_ROLE`, kiểm deadline và ràng buộc Asset ID với content hash cùng owner. Asset ID/hash đã đăng ký bị chặn đăng ký trùng; domain EIP-712 cũng gắn với chain ID.

### Q34. NFT chứng minh điều gì? Có chứng minh chắc chắn ai là tác giả hợp pháp không?
**Trả lời mẫu:** NFT chứng minh trạng thái ownership trong `AssetRegistry` tại thời điểm kiểm tra và gắn ownership đó với một commitment/hash. Nó **không tự chứng minh quyền tác giả theo pháp luật** hay rằng người upload chắc chắn là tác giả gốc. Tranh chấp quyền tác giả cần bằng chứng và quy trình review riêng.

### Q35. Commit–reveal giúp ích gì?
**Trả lời mẫu:** Seller có thể commit một hash trước khi công khai chi tiết Asset; khi đăng ký, contract nhận dữ liệu để đối chiếu commitment và giữ thời điểm commit. Điều này tạo bằng chứng rằng một commitment đã tồn tại từ thời điểm đó, nhưng không tự xác minh danh tính tác giả hoặc quyền sở hữu trí tuệ.

### Q36. Giám khảo có thể tự kiểm chứng demo ở đâu?
**Trả lời mẫu:** Contract đã verify source trên Snowtrace. Với Asset, trang `/verify?asset=<id>` đọc ownership từ `AssetRegistry`; người xem cũng có thể mở transaction trên Fuji explorer và kiểm receipt/event. Prova có các transaction mẫu trong README để tái kiểm tra. Các thao tác này chứng minh dữ liệu trên Fuji testnet, không phải tiền hay tài sản mainnet.

### Q37. Vì sao không tạo Avalanche L1 riêng cho Prova?
**Trả lời mẫu:** Hiện tại chúng em chưa có yêu cầu cần consensus, validator set hay tokenomics riêng. Dùng C-Chain giúp tận dụng EVM, ví và công cụ sẵn có, đồng thời giảm gánh nặng vận hành một chain riêng. Nếu sau này có nhu cầu về quyền kiểm soát/hiệu năng/quy tắc riêng đủ lớn, khi đó mới đánh giá Avalanche L1.

### Q38. Avalanche dùng cơ chế đồng thuận nào? Có thể nói C-Chain dùng DAG không?
**Trả lời mẫu:** C-Chain dùng họ Snowman/Snowman++ cho chuỗi block tuyến tính. Không nên mô tả C-Chain hiện tại là DAG: Avalanche DAG consensus là khái niệm lịch sử; X-Chain cũng đã được tuyến tính hóa. Với ứng dụng Prova, điều quan trọng là chờ transaction được chấp nhận/thực thi và kiểm receipt trước khi cập nhật trạng thái.

### Q39. Nếu transaction thất bại hoặc RPC không phản hồi thì trạng thái Asset xử lý thế nào?
**Trả lời mẫu:** Không đánh dấu `REGISTERED` chỉ dựa trên việc đã gửi transaction hoặc có tx hash. Hệ thống poll receipt, xác minh đúng contract, event và Asset. Nếu revert, receipt sai hoặc timeout, giao dịch không được coi là thành công; Asset quay về trạng thái trước đăng ký để có thể xử lý lại. Các bước retry được thiết kế có giới hạn và theo trạng thái.

### Q40. Thanh toán trong demo có phải AVAX thật không? Ai chịu gas?
**Trả lời mẫu:** Không. Phần đăng ký Asset đang demo trên Fuji Testnet nên dùng test AVAX làm gas. Tiền mua bán thật trong sản phẩm đi qua VietQR bằng VND. `ProvaEscrow` và ví crypto sandbox chỉ dành cho tài khoản SANDBOX trên testnet; chúng em không quy đổi test token sang tiền thật.

### Q41. Contract đã được audit độc lập chưa?
**Trả lời mẫu:** Chúng em không tuyên bố việc verify source trên Snowtrace đồng nghĩa với audit độc lập. Contract có quy trình test bằng Hardhat và yêu cầu Slither trước khi deploy mainnet; trước khi dùng mainnet cần hoàn tất audit bảo mật, kiểm tra quyền/key và kế hoạch xử lý sự cố. Bản đang trình diễn chạy Fuji testnet.

### Q42. Điều gì khiến phần Avalanche của Prova có giá trị ngoài việc “có NFT”?
**Trả lời mẫu:** Giá trị nằm ở đường kiểm chứng cụ thể: một Asset chỉ được đăng ký sau khi qua pipeline; seller tự ký; contract gắn ownership với hash nội dung; người ngoài có thể đọc ownership và transaction độc lập. NFT là hình thức biểu diễn ownership, còn nội dung quan trọng là bằng chứng có thể kiểm tra và giới hạn rõ ràng của bằng chứng đó.

### Q43. Nếu chuyển sang mainnet thì cần làm gì?
**Trả lời mẫu:** Không chỉ đổi RPC. Cần audit contract, deploy và xác minh contract mới, cấu hình quyền/key qua Vault, chạy đầy đủ E2E trên staging, kiểm tra monitor/retry và quy trình sự cố, xác nhận tuân thủ thanh toán, rồi mới bật tính năng theo rollout. Các Asset trên Fuji không tự động trở thành Asset mainnet; phải có kế hoạch migration/đăng ký lại minh bạch.

**Mẹo trả lời trước giám khảo:** Nói theo thứ tự *use case → chain/contract → luồng transaction → bằng chứng kiểm chứng → giới hạn hiện tại*. Nếu chưa biết số liệu, nói rõ chưa đo thay vì phỏng đoán.

## Câu nhớ nhanh

- **Avalanche:** Primary Network có C/P/X; Prova dùng C-Chain Fuji 43113.
- **Vai trò chain:** xác minh ownership, NFT và dấu vết; không nhận tiền VND.
- **Matching:** tiếng Anh → BM25; tiếng Việt → SBERT; sau đó re-rank.
- **Matching weights:** retrieval 40%, skills 40%, rating 12%, completion 8%.
- **Pricing:** giá gợi ý là P50, khoảng P25–P75; hiện serve median theo subcategory.
- **Pricing caveat:** benchmark dùng giá proxy Fiverr/Upwork; chưa có đủ giao dịch Asset Prova.
- **Virus:** ZIP → ClamAV; lỗi quét thì không pass.
- **Similarity:** tree-sitter/winnowing tìm dấu hiệu giống; cờ nghi ngờ không phải kết luận vi phạm.
- **Đăng bán:** upload → ClamAV → similarity → seller ký register → xác minh receipt → set giá → list.

## Nguồn ôn tập

- Repo: [README](../README.md), [Asset Service HANDOVER](../services/asset-service/HANDOVER.md), [AI Matching README](../services/ai-service/app/matching/README.md), [ADR-042](decisions/042-matching-vietnamese-sbert-primary.md), [ADR-063](decisions/063-unihack-avalanche-showcase.md).
- Tài liệu chính thức: [Avalanche Primary Network](https://build.avax.network/docs/primary-network), [Avalanche L1s](https://build.avax.network/docs/avalanche-l1s), [C-Chain RPC](https://build.avax.network/docs/rpcs/c-chain).
- Đồng thuận: [Snowman Consensus](https://build.avax.network/docs/primary-network/avalanche-consensus), [Consensus Protocols](https://build.avax.network/docs/nodes/architecture/consensus).
