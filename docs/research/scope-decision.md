# PROVA/FDASmart — Phân nhóm NÊN LÀM / KHÔNG NÊN LÀM
### Quyết định phạm vi cho luận văn (không phải cho sản phẩm trưởng thành)

---

## Nguyên tắc phân loại (áp dụng nhất quán, không ngoại lệ)

Một module/feature bị loại nếu rơi vào ít nhất **một** trong bốn nhóm sau — không có vùng xám "làm sau":

| Mã lý do | Điều kiện loại |
|---|---|
| **PHÁP LÝ** | Kích hoạt giấy phép trung gian thanh toán, hoặc yêu cầu vốn CASP vượt khả năng startup theo Nghị định 284 |
| **DỮ LIỆU** | Cần volume giao dịch/dữ liệu thật mà một capstone không thể tạo ra (đã tự nhận trong tài liệu: M15, M16 phải "chờ đủ dữ liệu") |
| **LỆCH TRỌNG TÂM** | Không phục vụ trực tiếp đóng góp nghiên cứu đã chọn (verification-escrow substitution, trục sâu M11+M13) |
| **MÂU THUẪN QUYẾT ĐỊNH** | Xung đột với quyết định đã chốt: bỏ PLATFORM_COIN persistent balance, dùng QR order-bound |

Ngược lại, một module/feature được giữ nếu: **(a)** cần thiết để chứng minh luồng end-to-end chạy được (xương sống), hoặc **(b)** *là* đóng góp nghiên cứu, hoặc **(c)** là điều kiện tối thiểu để (b) có ý nghĩa (ví dụ: không có tranh chấp thì verdict tất định của M13 vô nghĩa).

---

## PHẦN 1 — NÊN LÀM

### Tier 1 — Xương sống (chứng minh flow chạy được, đầu tư tối thiểu)

| Module | Scope tối thiểu cho thesis | Cắt bớt gì so với spec gốc |
|---|---|---|
| M01 Auth | Email/password + JWT. Bỏ OAuth, bỏ đăng nhập bằng ví ở giai đoạn đầu | Không cần multi-provider |
| M04 Catalog | CRUD asset, không cần versioning (F12), không cần draft/schedule (F20) | F12/F20 là tính năng vận hành, không phải nghiên cứu |
| M05 Storage | Lưu trữ tệp thường (S3-compatible), **không bắt buộc IPFS thật** — có thể giả lập CID bằng content-hash | IPFS thật không cộng thêm giá trị học thuật, chỉ cộng vận hành |
| M07 Search | Giữ nguyên — **đã có, đã hoạt động (BM25)**, không cần đụng vào | — |
| M08 Taxonomy | Cây danh mục tĩnh, người bán tự chọn | Bỏ phân loại tự động bằng AI (F15 phần tuỳ chọn) |
| M17 Moderation | Hàng đợi thủ công đơn giản (F31) — **bắt buộc**, vì đây là van an toàn cho mọi verdict xác suất | Bỏ quy trình kháng nghị phức tạp (F32) — làm 1 form đơn giản là đủ |
| M19 Order | Giỏ hàng tối giản, 1 sản phẩm/đơn là đủ để test | Bỏ mã giảm giá (F46) |
| M20 Pay-Fiat | **QR order-bound, 1 QR/giao dịch, không giữ số dư residual** (quyết định đã chốt) | Bỏ toàn bộ mô hình PLATFORM_COIN + quy đổi VND/USD/USDT |

### Tier 2 — Trọng tâm nghiên cứu (đầu tư sâu nhất, đây là luận văn)

| Module | Vì sao đây là lõi | Đầu tư cụ thể |
|---|---|---|
| **M11 Similarity (boilerplate-aware)** | Đóng góp #1: phân biệt trùng lặp chiếm đoạt vs trùng lặp hợp pháp. Đã có sẵn 6 kỹ thuật (loại trừ cấu trúc, base-file exclusion, IDF weighting, Winnowing, chấm điểm phần dư, ngưỡng tuyệt đối) | Ablation study bật/tắt từng kỹ thuật, đo **FPR trên tập hard-negative** — đây là chương chính |
| **M13 Functional Verify (build runner)** | Đóng góp #2: verdict tất định thay vì xác suất. ROI chống scam cao nhất, chi phí ML = 0 | ⚠️ Ngân sách lại: **6–8 tuần thực, không phải 2 tuần** như ước tính ban đầu — đây là rủi ro lịch trình lớn nhất |
| **M10 Verify Orchestrator** | Điều phối M11+M13 thành "Phiếu kiểm định" — cần thiết để trình bày pipeline hoàn chỉnh | Chỉ cần orchestrate 2 module trên, không cần đủ 5 bước như spec 35-module |
| **M18 Evidence Store** | Đây là nơi "verification" và "escrow" gặp nhau — cốt lõi của khái niệm verification-escrow substitution | Hash + neo on-chain (testnet đủ, không cần mainnet) |
| **M26 Dispute (chỉ nhánh tất định — F48)** | Cần có tranh chấp để verdict M13 có nơi phát huy tác dụng | **Chỉ làm nhánh "bằng chứng máy = tự động xử lý"**. Bỏ hội đồng phân xử phi tập trung (F49 Kleros-style) — quá phức tạp, không cần cho thesis |
| **M22 Escrow (state machine đã rút gọn)** | Cần escrow để dispute có ý nghĩa | Dùng **state machine rút gọn phản ánh quyết định trilemma** (xem Phần 3), không phải bản đầy đủ 12-state/20+ transition |

### Có thể làm nếu còn thời gian (không phải core, nhưng rẻ và củng cố narrative)

| Feature | Lý do giữ lại nếu dư sức |
|---|---|
| F08 SBT reputation (không chuyển nhượng) | Rẻ, minh hoạ được lớp "Web3 evidence anchoring" mà không đụng vào tiền |
| M27 Oracle Bridge (bản tối giản, optimistic, không cần Kleros) | Cần để nối M18 với on-chain, nhưng làm ở mức "công bố hash + cửa sổ phản đối 48h" là đủ, không cần dispute escalation thật |
| F26 Đối chiếu mô tả với sản phẩm | Rẻ, bổ trợ trực tiếp cho M13 |

---

## PHẦN 2 — KHÔNG NÊN LÀM

### (A) Bị chặn pháp lý — không đàm phán được ở quy mô startup/thesis

| Hạng mục | Lý do chặn |
|---|---|
| **PLATFORM_COIN với persistent balance + quy đổi VND/USD/USDT** | Kích hoạt giấy phép trung gian thanh toán theo Thông tư 40/2024 & 41/2025/TT-NHNN — đã quyết định thay bằng QR order-bound |
| **M21 Pay-Chain dạng "sàn giao dịch crypto" (nạp/rút/trade USDT tự do)** | Vượt vốn CASP pilot theo Nghị định 284 (hiệu lực 01/09/2026) |
| **Bất kỳ luồng nào cho phép dùng crypto trực tiếp làm phương tiện thanh toán hàng hoá** | Crypto không được công nhận là phương tiện thanh toán hợp pháp tại VN — rủi ro hành chính/hình sự |
| Ví lưu ký có chức năng rút tự do đa bên (F03 bản đầy đủ) | Bản chất là ví điện tử cần cấp phép NHNN nếu cho rút/thanh toán đa người bán |

### (B) Cần dữ liệu/volume mà capstone không có, và tài liệu gốc đã tự thừa nhận điều này

| Module | Trích dẫn từ tài liệu gốc |
|---|---|
| M15 Market Fraud (GNN + Isolation Forest) | "Giai đoạn đầu không đủ dữ liệu → phải mô phỏng" |
| M16 Review Authenticity (fine-tune PhoBERT) | "Chờ đủ đánh giá" — cần thuê GPU, tốn thêm ngân sách ngoài core |
| F29 (bản đầy đủ với dữ liệu thật) | Chỉ chạy được với đồ thị giao dịch đủ dày |

→ Nếu muốn nhắc đến trong luận văn: nêu như **future work + mô phỏng nhỏ minh hoạ**, không build thành module vận hành thật.

### (C) Lệch trọng tâm nghiên cứu — không sai, chỉ là không phải việc của luận văn này

| Hạng mục | Lý do |
|---|---|
| M09 Preview Sandbox (F14) | Giá trị cao nhưng bảo mật cách ly khó, tốn CPU liên tục — đúng như tài liệu tự đánh giá "Cao/khó" |
| F38 Gasless / ERC-4337 Account Abstraction | Rào cản UX Web3 quan trọng nhưng là bài toán hạ tầng, không phải bài toán chống scam — không cộng vào luận điểm trung tâm |
| F49 Hội đồng phân xử phi tập trung (Kleros-style) | Độ khó "Rất cao", chỉ cần thiết ở quy mô có volume tranh chấp thật |
| M02 Wallet đầy đủ (multi-wallet, sign message login) | Không liên quan đến verification-escrow substitution |
| M03 Trust Score (ML-based) | Tài liệu gốc đã tự khuyến nghị "nên bắt đầu bằng rule" — với thesis, kể cả rule cũng không cần thiết trừ khi dùng để điều chỉnh mức cọc trong escrow |
| Toàn bộ nhóm mặt hàng mới: 3D/game asset, LoRA/model AI, dataset, voice/TTS, video | Mỗi loại cần primitive riêng (graph, tensor, pickle scan...) — đúng như phân tích trong "Ánh xạ mặt hàng", đây là **future work / kiến trúc mở rộng**, không phải phạm vi hiện tại (asset scope = source code/template) |
| F44 Hóa đơn/VAT, F63 Quản lý dữ liệu cá nhân (Nghị định 13), F06 KYC theo cấp | Bắt buộc cho sản phẩm thật, nhưng không ảnh hưởng đến việc chứng minh luận điểm nghiên cứu — có thể nêu như "đã nhận diện, chưa triển khai" trong phần hạn chế |
| M28-M31 (Review, Messaging, Notification, Seller Hub), M32-M35 (Admin, Audit, Observability, Compliance) | Toàn bộ business logic vận hành thuần — cần cho production, không cần để bảo vệ luận văn |
| F07 Proof-of-Personhood (World ID/Human Passport) | Tích hợp bên thứ ba, không phải nghiên cứu; chỉ cần nếu muốn minh hoạ concept |

### (D) Mâu thuẫn trực tiếp với quyết định đã chốt — cần sửa, không phải loại bỏ hoàn toàn

| Nguồn xung đột | Vấn đề |
|---|---|
| `feature-list__2_.jsx` (canonical feature registry) vẫn viết **`createEscrow() → Lock MATIC`**, **`Stake 10 MATIC`**, **`withdrawStake() → MATIC về ví`** | Toàn bộ giả định escrow/stake bằng crypto native (MATIC/Polygon) — **trực tiếp mâu thuẫn** với quyết định QR order-bound + tránh vốn CASP. File này là bản thiết kế cũ, chưa được cập nhật theo hướng pháp lý mới. |
| Cần quyết định | Escrow/stake trong thesis nên biểu diễn bằng **giá trị quy đổi từ VND qua QR** (giữ trong smart contract testnet dưới dạng token thử nghiệm hoặc chỉ ghi sổ off-chain + neo hash), **không dùng MATIC/AVAX thật làm đơn vị giữ tiền của người dùng thật** |

---

## PHẦN 3 — Vấn đề chưa giải quyết cần chốt trước khi code: Escrow Trilemma

Ba thuộc tính không thể có cùng lúc: **buyer protection / non-custodial / chargeback immunity**. Với đóng góp nghiên cứu là "verification-escrow substitution", lựa chọn hợp lý nhất — và nên là luận điểm chính của chương thiết kế — là:

- **Giữ:** non-custodial + buyer protection, thông qua việc M13 (verdict tất định) **thay thế** một phần vai trò của cửa sổ khiếu nại dài (thay vì kéo dài 7 ngày lên gần 113 ngày để né chargeback).
- **Chấp nhận đánh đổi có định lượng:** chargeback exposure còn lại được xử lý bằng **quỹ dự phòng nhỏ** (một phần phí sàn hoặc stake) thay vì cố eliminate hoàn toàn — và phải **đo lường** phần rủi ro còn lại này trong luận văn (measurement, không phải assumption).
- Đây chính là literal nghĩa của "verification-escrow substitution": xác minh mạnh trước giao dịch làm giảm nhu cầu bảo vệ hậu-giao dịch, chứ không loại bỏ hoàn toàn.

---

## Bảng tổng hợp nhanh (để dán vào slide bảo vệ)

| | Modules |
|---|---|
| **NÊN LÀM — Tier 1 (xương sống)** | M01, M04, M05, M07, M08, M17, M19, M20 |
| **NÊN LÀM — Tier 2 (lõi nghiên cứu)** | M10, M11, M13, M18, M22, M26 (nhánh tất định) |
| **Làm nếu dư sức** | F08 SBT, M27 (bản tối giản), F26 |
| **KHÔNG LÀM — pháp lý** | PLATFORM_COIN persistent, M21 dạng sàn crypto, thanh toán trực tiếp bằng crypto |
| **KHÔNG LÀM — thiếu dữ liệu** | M15, M16 (chỉ mô phỏng nếu cần minh hoạ) |
| **KHÔNG LÀM — lệch trọng tâm** | M09, M02 đầy đủ, M03 ML, F38, F49, mọi mặt hàng ngoài source code/template, M28–M35 |
| **CẦN SỬA — mâu thuẫn** | `feature-list__2_.jsx` (escrow/stake bằng MATIC thật) |
