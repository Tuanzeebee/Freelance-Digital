# Rà soát pháp lý: thuế, hóa đơn, nghĩa vụ sàn TMĐT, an ninh mạng và AI cho Prova

> Ghi chú nghiên cứu, **không phải tư vấn pháp lý**. Kiểm chứng ngày 16/10/2026. Câu nào chưa lần được tới văn bản gốc ghi **CHƯA XÁC MINH**.
>
> **Bổ sung cho ba tài liệu đã có, không lặp lại nội dung của chúng:**
> - [law_Kiểm chứng pháp lý thanh toán bằng tiền ví…](law_Kiểm%20chứng%20pháp%20lý%20thanh%20toán%20bằng%20tiền%20ví%20(ví%20điện%20tử%20và%20tiền%20mã%20hoá)%20tại%20Việt%20Nam.md): ví điện tử, crypto, thu hộ chi hộ.
> - [Luồng A](../research/Phan_tich_Luong_A_Job_Marketplace.md) và [Luồng B](../research/Phan_tich_Luong_B_Digital_Asset_Marketplace.md): SHTT, hợp đồng, NDA, NFT.
> - [Phan_tich_Thue_HoaDon_KYC.md](../research/Phan_tich_Thue_HoaDon_KYC.md) (02/10): hiện trạng code thuế, hóa đơn, KYC. File đó để trống phần căn cứ pháp lý (§2.4); ghi chú này điền vào chỗ trống đó.
>
> **Loại nguồn:** *Gốc* là PDF ký số của Công báo hoặc cơ quan nhà nước. *Mirror* là bản sao toàn văn (ketoananpha, hethongphapluat). *Thứ cấp* là bài báo hoặc bài của công ty tư vấn. thuvienphapluat.vn và sbv.gov.vn vẫn chặn truy cập tự động.

---

## 1. Kết luận nhanh

1. **Khi chạy tiền thật, Prova phải khấu trừ thuế thay freelancer.** Prova có cả đặt hàng trực tuyến lẫn thu tiền, nên thuộc diện "nền tảng có chức năng thanh toán". Với mỗi giao dịch thành công, Prova phải khấu trừ, khai thay và nộp thay GTGT và TNCN cho người bán là cá nhân (NĐ 117/2025; NĐ 68/2026 Điều 11 khoản 1).
   - Với dịch vụ: **5% GTGT và 2% TNCN** (cá nhân cư trú).
   - Freelancer có doanh thu năm dưới 500 triệu vẫn bị khấu trừ, rồi tự xin hoàn.
   - Code hiện chưa có gì cho việc này.
2. **Chưa rõ thu nhập của freelancer thuộc loại nào, và câu trả lời quyết định thuế suất.** Đây là việc của kế toán thuế, không tự chốt được.
   - Bán license hoặc chuyển nhượng quyền tác giả có thể là **thu nhập từ bản quyền**: 5% trên phần vượt 20 triệu mỗi hợp đồng (Luật 109/2025 Điều 16).
   - Nó cũng có thể là **thu nhập kinh doanh dịch vụ**: 2% trên doanh thu.
   - Phần mềm và chuyển nhượng quyền SHTT lại **không chịu GTGT** (Luật 48/2024 Điều 5 khoản 21). Vậy có còn phải khấu trừ 5% GTGT hay không thì chưa rõ.
3. **Hóa đơn:** Prova xuất hóa đơn GTGT cho **phí sàn** của mình. Thuế suất hiện là 8% đến 31/12/2026, sau đó 10%, nếu phí sàn không được coi là dịch vụ phần mềm. Prova **không thể** xuất hóa đơn thay freelancer.
   - Doanh nghiệp thuê freelancer cá nhân không có hóa đơn thì cũng không lập "bảng kê" thay được. Bảng kê chỉ dành cho vài trường hợp đặc thù như nông sản hay phế liệu.
   - Vì vậy doanh nghiệp khó tính khoản chi đó vào chi phí. Đây là rào cản sản phẩm khi bán cho khách doanh nghiệp, không chỉ là chuyện tuân thủ.
4. **Sàn TMĐT (Luật 122/2025, NĐ 248/2026, hiệu lực 01/07/2026):**
   - Sàn trung gian chỉ được vận hành sau khi **Bộ Công Thương xác nhận đăng ký**.
   - Từ **01/01/2027**, phải xác thực điện tử danh tính người bán trước khi cho đăng hàng hóa hoặc **dịch vụ**.
   - Phải gỡ vi phạm trong **24 giờ** theo yêu cầu của cơ quan nhà nước.
   - Phải lưu dữ liệu hợp đồng **3 năm** và báo cáo hằng năm.
5. **An ninh mạng (NĐ 333/2026, đọc bản gốc trên Công báo, hiệu lực 19/08/2026).** Có ba nghĩa vụ mà repo chưa ghi nhận ở đâu:
   - **Doanh nghiệp trong nước phải lưu dữ liệu người dùng Việt Nam tại Việt Nam** (Điều 19 khoản 2). Kế hoạch chạy trên Hetzner (máy chủ ở EU) không đáp ứng yêu cầu này.
   - **Phải xác thực tài khoản bằng số điện thoại Việt Nam**, nếu không có thì bằng số định danh. **Chỉ tài khoản đã xác thực mới được đăng tải và tương tác** (Điều 16 khoản 2). ADR-005 (ví, Google/GitHub, mã email) không có bước này.
   - Phải giữ log đăng nhập tối thiểu **12 tháng**, và cung cấp thông tin cho Bộ Công an trong **24 giờ** khi có yêu cầu.
6. **Dữ liệu cá nhân (Luật 91/2025 Điều 20).** Dùng Pinata, Web3Auth, OAuth Google/GitHub, Cloudflare hay Hetzner đều là chuyển dữ liệu ra nước ngoài. Phải lập **hồ sơ đánh giá tác động** và gửi cơ quan chuyên trách trong 60 ngày kể từ lần chuyển đầu tiên.
7. **Luật AI 134/2025 (hiệu lực 01/03/2026):** phải cho người dùng biết họ đang tương tác với AI. AI Matching và gợi ý giá cần nhãn rõ ràng.
8. **Có bốn chỗ trong code cần sửa trước khi mở cho người dùng thật**, và đều sửa rẻ (mục 2, R4–R6, R15):
   - Bảng giá mặc định hiển thị **USDC**.
   - Có màn hình **đổi crypto**.
   - Trang giá quảng cáo **"On-chain tax"**, tính năng chưa có.
   - AI chưa có nhãn.
9. **Bản capstone chạy sandbox thì gần như chưa phát sinh nghĩa vụ.** Phần lớn các nghĩa vụ trên gắn với *doanh nghiệp* hoặc *chủ quản nền tảng* có doanh thu thật. Nhưng CLAUDE.md đặt mục tiêu "real users", nên đây là **điều kiện chặn khi thành lập doanh nghiệp và vận hành thật**, không thể để sau.

## 2. Danh sách hành vi có thể vi phạm

Mức rủi ro: **Cao** = chặn production; **TB** = phải sửa trước khi public; **Thấp** = theo dõi. Cột "Áp dụng khi" ghi điều kiện để quy định bắt đầu có hiệu lực với Prova.

| # | Hành vi / chỗ trong Prova | Quy định | Chế tài đã xác minh | Mức | Áp dụng khi | Cách tránh |
|---|---|---|---|---|---|---|
| R1 | Prova nhận tiền buyer vào tài khoản của mình rồi chi cho seller (ADR-004 U3, P8) | NĐ 52/2024 Đ8 k7 (thu hộ chi hộ không phép) | 150–250 tr (cá nhân), gấp đôi với tổ chức (NĐ 340/2025 Đ31 k6), theo file kiểm chứng thanh toán | **Cao** | Có tiền thật | Đối tác trung gian thanh toán có phép hoặc ngân hàng ký quỹ giữ tiền; Prova chỉ ra lệnh giải ngân |
| R2 | Không khấu trừ, khai thay, nộp thay thuế cho freelancer; không cấp chứng từ khấu trừ | NĐ 117/2025 Đ5–7; NĐ 68/2026 Đ11 k1 | Truy thu, tiền chậm nộp, phạt theo pháp luật quản lý thuế. Mức phạt theo nghị định xử phạt thuế hiện hành: **CHƯA XÁC MINH** | **Cao** | Có tiền thật | Mục 3; thêm sổ thuế khấu trừ vào ledger escrow |
| R3 | Không xuất hóa đơn cho phí sàn, hoặc xuất sai thời điểm | NĐ 123/2020 Đ9, sửa bởi NĐ 70/2025 | Mức phạt về hóa đơn hiện hành: **CHƯA XÁC MINH** | **Cao** | Có doanh thu phí sàn | Xuất khi `COMPLETED` (mục 4) |
| R4 | `PricingPage.tsx:131` quảng cáo "On-chain tax, bookkeeping & accounting export formats", nhưng backend không có (đã nêu ở file thuế 02/10) | Quảng cáo sai sự thật về tính năng dịch vụ. Điều khoản cụ thể: **CHƯA XÁC MINH** | **CHƯA XÁC MINH** | TB | Trang public | Gỡ dòng này hoặc gắn nhãn "sắp có" |
| R5 | Giá hiển thị bằng USDC/`$`: `PricingPage.tsx:32` mặc định `'USDC'`; 22 file UI trong `apps/web/app` còn USDC, không tính 4 file test (`PricingSection`, `ContractsManagementView`, ví, onboarding…) | Niêm yết giá bằng ngoại tệ không đúng quy định (NĐ 340/2025 Đ27 k4 điểm n); hàm ý crypto là phương tiện thanh toán (NĐ 52 Đ8 k6) | 30–50 tr (cá nhân), gấp đôi với tổ chức | TB | Trang public | Mặc định VND; giá AVAX chỉ hiện trên Fuji kèm nhãn "tiền thử" |
| R6 | `CryptoConverter.tsx` (đổi crypto↔fiat, `priceUSD`) nằm trong ví | Quảng cáo hoặc cung cấp dịch vụ tài sản mã hoá khi chưa có phép (NĐ 284/2026 Đ7 k4) | 180–200 tr với tổ chức (file kiểm chứng thanh toán §5) | TB | Trang public | Gỡ khỏi bản public |
| R7 | Vận hành sàn trung gian khi chưa được Bộ Công Thương xác nhận đăng ký | NĐ 248/2026 Đ25 k1, Đ26, Đ27 | Nghị định xử phạt TMĐT mới: **CHƯA XÁC MINH** | **Cao** | Vận hành thương mại | Lập doanh nghiệp, có Đề án và nhân sự chuyên trách, nộp hồ sơ (mục 5) |
| R8 | Freelancer đăng asset hoặc nhận job khi chưa xác thực danh tính. KYC hiện không chặn việc bán (K3 ở file 02/10) | NĐ 248/2026 Đ18 k1 điểm a; áp dụng từ 01/01/2027 (Đ52 k2) | **CHƯA XÁC MINH** | **Cao** | Từ 01/01/2027 | Chặn đăng asset, nộp proposal và payout khi KYC chưa `approved` |
| R9 | Đăng nhập chỉ bằng ví, Google/GitHub hoặc mã email; không xác thực bằng số điện thoại Việt Nam hay số định danh; tài khoản chưa xác thực vẫn đăng tải được | NĐ 333/2026 Đ16 k2 điểm b, d | NĐ 333 không nêu mức phạt; nghị định xử phạt: **CHƯA XÁC MINH** | **Cao** | Doanh nghiệp cung cấp dịch vụ | Thêm bước xác thực SĐT (OTP SMS) hoặc định danh trước khi cho đăng tải; chỉ đọc thì không cần |
| R10 | Dữ liệu người dùng Việt Nam chỉ nằm trên máy chủ ngoài Việt Nam (Hetzner EU) | NĐ 333/2026 Đ19 k1–2, k5 | Đ19 k8: "xử lý theo quy định của pháp luật"; mức phạt: **CHƯA XÁC MINH** | **Cao** | Doanh nghiệp trong nước | Đặt DB chính (tài khoản, email, IP, thanh toán) ở data center tại Việt Nam |
| R11 | Chuyển dữ liệu cá nhân ra nước ngoài (Pinata, Web3Auth hoặc Privy, Google/GitHub, Cloudflare, Hetzner) mà không có hồ sơ đánh giá tác động | Luật 91/2025 Đ20 k1–3 | Tới 5% doanh thu năm trước (thứ cấp, lsvn) | TB | Có xử lý dữ liệu thật | Lập hồ sơ một lần, cập nhật khi đổi nhà cung cấp |
| R12 | Log đăng nhập (tài khoản, IP, cổng nguồn) giữ dưới 12 tháng. Không thấy cấu hình retention nào trong `monitoring/` | NĐ 333/2026 Đ16 k6, Đ20 k3 | Như R9 | TB | Doanh nghiệp cung cấp dịch vụ | Đặt retention ≥ 12 tháng cho log auth; cân bằng với nguyên tắc tối thiểu dữ liệu |
| R13 | Không có kênh và SLA cho yêu cầu gỡ nội dung của **cơ quan nhà nước**. M06 mới chỉ xử lý báo cáo từ người dùng | NĐ 248/2026 Đ17 k1 điểm c (24 giờ); NĐ 333/2026 Đ16 k4 điểm b (24 giờ, khẩn cấp 6 giờ) | **CHƯA XÁC MINH** | TB | Vận hành thật | Thêm loại yêu cầu "cơ quan nhà nước" trong admin, có cảnh báo khi gần hết hạn |
| R14 | Xoá dữ liệu theo yêu cầu người dùng hoặc xoá KYC ngay (retention 0) trong khi luật bắt phải lưu | NĐ 174/2016 Đ13 (chứng từ kế toán 10 năm); NĐ 248/2026 Đ18 k1 điểm đ, k2 điểm đ (dữ liệu hàng hóa, dịch vụ 1 năm; hợp đồng 3 năm); NĐ 333/2026 Đ20 k3 (log 12 tháng) | — | TB | Vận hành thật | ADR ma trận lưu trữ (mục 6.3); khớp với K2 ở file 02/10 |
| R15 | AI Matching và gợi ý giá không có nhãn "do AI gợi ý" | Luật 134/2025 Đ11 (thứ cấp); có chuyển tiếp 12–18 tháng cho hệ thống đang chạy (thứ cấp) | **CHƯA XÁC MINH** | Thấp | Đã có hiệu lực | Gắn nhãn và câu giải thích ngắn trên UI |
| R16 | Hợp đồng job mô tả quan hệ "quản lý, điều hành, giám sát" giữa client và freelancer | BLLĐ 2019 Đ13 k1: có trả công cộng với quản lý, điều hành, giám sát thì là hợp đồng lao động, dù gọi tên khác | Rủi ro chủ yếu thuộc về client | Thấp | Có job thật | Mẫu hợp đồng giao theo kết quả (milestone, nghiệm thu), không theo giờ làm hay chấm công |
| R17 | Prova trả tiền cho nhà cung cấp nước ngoài (Hetzner, Pinata, Web3Auth…) mà không kê khai thuế nhà thầu | TT 90/2026/TT-BTC, NĐ 252/2026 (thứ cấp) | **CHƯA XÁC MINH** | Thấp | Prova là doanh nghiệp có chi phí | Kế toán kiểm tra nhà cung cấp đã đăng ký thuế tại Việt Nam chưa |

## 3. Thuế

### 3.1 Prova có thuộc diện khấu trừ, nộp thay không

- **Có.** Đây là "nhà quản lý nền tảng được thiết lập để người mua thanh toán trực tiếp thông qua các phương tiện thanh toán" như ví, thẻ, chuyển khoản (NĐ 117/2025 Đ3 k1). NĐ 68/2026 Đ11 k1 dùng cụm "có chức năng đặt hàng trực tuyến và chức năng thanh toán". Prova có đủ cả hai: đơn hàng và QR thanh toán (ADR-004).
- Nếu chuyển sang mô hình đối tác thanh toán giữ tiền (R1) thì Prova có còn bị coi là "có chức năng thanh toán" không: **CHƯA XÁC MINH**. Cần chuẩn bị cho trường hợp vẫn bị coi là có.
- NĐ 68/2026 **không thay thế** NĐ 117/2025. Tờ khai, bảng kê và cách khấu trừ vẫn theo NĐ 117 (NĐ 68 Đ18 k2).
- Nền tảng **không** có chức năng thanh toán thì người bán tự khai, tự nộp (NĐ 68 Đ11 k4).

### 3.2 Tỷ lệ và cách khấu trừ (NĐ 117/2025 Đ5 k2, Đ9 k2; mirror)

| Nhóm | GTGT | TNCN, cá nhân cư trú | TNCN, cá nhân không cư trú |
|---|---|---|---|
| Hàng hóa | 1% | 0,5% | 1% |
| **Dịch vụ** | **5%** | **2%** | **5%** |
| Vận tải, dịch vụ gắn với hàng hóa | 3% | 1,5% | 2% |

- **Không xác định được** là hàng hóa hay dịch vụ thì áp mức **cao nhất** (Đ5 k2 điểm c). Job và license phần mềm nhiều khả năng rơi vào nhóm dịch vụ.
- **Doanh thu tính thuế** là số tiền người bán được hưởng mà nền tảng **thu hộ** (Đ5 k2 điểm d). Chính chữ "thu hộ" trong nghị định thuế cũng cho thấy rủi ro R1 là có thật.
- **Thời điểm khấu trừ:** khi "xác nhận giao dịch thành công và chấp nhận thanh toán" (Đ5 k1). Với escrow của Prova, nên đọc thời điểm này là `COMPLETED` (hết claim window). Cách đọc này **CHƯA XÁC MINH**, cần hỏi cơ quan thuế.
- **Huỷ hoặc hoàn tiền:** số thuế đã khấu trừ được bù trừ vào giao dịch khác trong kỳ (Đ6 k1), và nền tảng phải trả lại người bán (Đ7 k6).
- **Kê khai theo tháng:** Tờ khai 01/CNKD-TMĐT và Bảng kê 01-1/BK-CNKD-TMĐT (Đ6 k1–2). Bảng kê ghi theo từng người bán: mã người bán trên nền tảng, **MST hoặc số định danh**, nhóm ngành, doanh thu, thuế đã khấu trừ.
- **Chứng từ khấu trừ** Mẫu 01/CTKT-TMĐT, cấp dạng điện tử theo năm (Đ7 k1–2). Prova phải lưu dữ liệu giao dịch và cung cấp khi cơ quan thuế yêu cầu (Đ7 k3, k5).
- **Người bán phải cung cấp MST hoặc số định danh** cho nền tảng (NĐ 68 Đ13 k8). Vì vậy Prova bắt buộc phải lưu số CCCD hoặc MST của seller ở dạng dùng được. Việc này làm đề xuất "xoá OCR thô" (K1 ở file 02/10) phải đổi: giữ số định danh **mã hoá cột**, xoá phần còn lại.

### 3.3 Ngưỡng 500 triệu

- Cá nhân cư trú có doanh thu năm **từ 500 triệu trở xuống** không phải nộp TNCN (Luật 109/2025 Đ7 k1, mirror). NĐ 68/2026 áp ngưỡng này cho cả GTGT và TNCN của hộ và cá nhân kinh doanh.
- **Sàn vẫn khấu trừ theo từng giao dịch.** Ngưỡng không phải điều kiện để được miễn khấu trừ (NĐ 68 Đ11 k1). Người bán có doanh thu năm ≤ 500 triệu thông báo doanh thu chậm nhất 31/01 năm sau (Đ8 k1), rồi xin bù trừ hoặc hoàn tại cơ quan thuế nơi cư trú (Đ12).
- **Hệ quả cho sản phẩm:** Prova nên cho seller tải tổng doanh thu năm và chứng từ khấu trừ, đây là giấy tờ seller cần để xin hoàn. Màn hình `FinancialReportExportView` (hiện là mock) chính là chỗ đặt tính năng này.
- Trên 500 triệu: hộ kinh doanh chia thành nhóm 500 tr–3 tỷ (chọn tính trên doanh thu theo tỷ lệ, hoặc 15% trên thu nhập), 3–50 tỷ (17%) và trên 50 tỷ (20%) (EY, thứ cấp). Thuế đã bị khấu trừ được trừ khi quyết toán (NĐ 68 Đ11 k3).

### 3.4 Freelancer có thu nhập loại nào (CHƯA XÁC MINH, câu hỏi chính cho kế toán)

| Cách xếp | Căn cứ | Thuế | Khi nào hợp lý |
|---|---|---|---|
| Kinh doanh dịch vụ | NĐ 117 Đ5 k2 | 5% GTGT + 2% TNCN trên doanh thu, sàn khấu trừ | Freelancer làm thường xuyên trên sàn |
| Bản quyền | Luật 109/2025 Đ16 (mirror): 5% trên **phần vượt 20 triệu mỗi hợp đồng**, tính khi tổ chức trả thu nhập | 5% TNCN | Luồng A chuyển nhượng quyền tài sản, Luồng B license: đều là "chuyển giao, chuyển quyền sử dụng đối tượng SHTT" |
| Tiền công vãng lai | Tổ chức trả thu nhập khấu trừ 10%. Ngưỡng **2 triệu hay 5 triệu** mỗi lần: các nguồn mâu thuẫn, **CHƯA XÁC MINH** | 10% tạm khấu trừ | Client là doanh nghiệp trả trực tiếp, không qua sàn |

- Có **nguy cơ khấu trừ hai lần**: Prova khấu trừ theo NĐ 117, rồi client doanh nghiệp lại khấu trừ 10% coi như tiền công. Cần cơ quan thuế xác nhận trước khi viết code.
- **Hệ quả thiết kế:** không hard-code thuế suất. Lưu `income_kind` và `tax_rate_bps` theo từng đơn, tại thời điểm tạo đơn.
- Chuyển nhượng **tài sản số** chịu 0,1% trên giá chuyển nhượng (Luật 109/2025; EY). Thông tư 32/2026 áp mức này cho giao dịch qua tổ chức cung cấp dịch vụ tài sản mã hoá. Prova không giao dịch crypto thật nên không áp dụng. Còn chứng nhận EIP-5192 không chuyển nhượng được thì không có "giá chuyển nhượng".

### 3.5 GTGT

- **Không chịu thuế:** chuyển giao công nghệ, chuyển nhượng quyền SHTT, sản phẩm phần mềm và dịch vụ phần mềm (Luật 48/2024 Đ5 k21; NĐ 181/2025 Đ4 k13; thứ cấp, chưa đọc bản gốc). Định nghĩa "sản phẩm phần mềm" được bổ sung từ 01/01/2026 (NĐ 353/2025, thứ cấp). Đổi lại, hoạt động không chịu thuế thì không được khấu trừ GTGT đầu vào.
- **Câu hỏi mở 1:** phí sàn của Prova là "dịch vụ phần mềm" (không chịu thuế) hay dịch vụ nền tảng TMĐT (chịu thuế)? **CHƯA XÁC MINH**. Nếu chịu thuế: 10%, **giảm còn 8% từ 01/07/2025 đến 31/12/2026** (NQ 204/2025/QH15; NĐ 174/2025; thứ cấp). Sau 31/12/2026 chưa thấy gia hạn.
- **Câu hỏi mở 2:** freelancer bán license phần mềm (đối tượng không chịu GTGT) thì Prova có còn khấu trừ 5% GTGT không? **CHƯA XÁC MINH**.

### 3.6 Thuế của chính Prova

- **TNDN** tính trên doanh thu phí sàn. Ưu đãi cho doanh nghiệp phần mềm hoặc khởi nghiệp: chưa tra.
- **Thuế nhà thầu:** từ 01/07/2026, nhà cung cấp nước ngoài được miễn đăng ký thuế nếu toàn bộ doanh thu tại Việt Nam đã được bên thứ ba khấu trừ, nộp thay (TT 90/2026, NĐ 252/2026; thứ cấp). Khi Prova trả tiền cho Hetzner, Pinata hay Web3Auth, kế toán phải xác định ai nộp thuế (R17).

## 4. Hóa đơn điện tử

| Dòng tiền | Ai xuất | Khi nào | Căn cứ |
|---|---|---|---|
| A. Phí sàn (Prova → seller) | **Prova**, hóa đơn GTGT (nếu phí chịu thuế, mục 3.5) | Khi hoàn thành dịch vụ, **không phụ thuộc đã thu tiền hay chưa**. Nếu thu tiền trước thì xuất khi thu tiền | NĐ 123/2020 Đ9 k2, sửa bởi NĐ 70/2025 (hiệu lực 01/06/2025; thứ cấp) |
| B. Giá trị job hoặc asset (seller → buyer) | **Seller**. Prova không có thẩm quyền xuất thay | Theo seller | — |
| C. Thuế đã khấu trừ | Prova cấp **chứng từ khấu trừ** 01/CTKT-TMĐT, không phải hóa đơn | Theo năm | NĐ 117 Đ7 k1–2 |

- **Thời điểm xuất hóa đơn A trong escrow:** phí sàn chỉ thành doanh thu khi đơn `COMPLETED`, vì trước đó vẫn có thể hoàn tiền. Nên xuất lúc `COMPLETED`, đúng như đề xuất ở file 02/10 §2.3. Đơn bị hoàn sau khi đã xuất thì lập hóa đơn điều chỉnh, không sửa bản ghi cũ.
- **Seller có buộc dùng hóa đơn điện tử không** (NĐ 68/2026 Đ8 k5):
  - Doanh thu từ 1 tỷ trở lên: **bắt buộc**, loại hóa đơn có mã của cơ quan thuế hoặc từ máy tính tiền.
  - Từ 500 triệu đến dưới 1 tỷ: tự nguyện.
  - Doanh thu lũy kế đạt 1 tỷ trong năm: phải đăng ký trong 30 ngày.
- **Khách doanh nghiệp và chi phí được trừ.** Khoản chi phải có chứng từ hợp lệ (NĐ 320/2025 Đ9; thứ cấp).
  - Bảng kê mua hàng không hóa đơn chỉ áp dụng cho vài trường hợp đặc thù (nông, lâm, thủy sản tự sản xuất; thủ công; phế liệu; đồ dùng cá nhân). **Dịch vụ freelance không nằm trong số đó.**
  - Khoản từ 5 triệu trở lên cần chứng từ thanh toán không dùng tiền mặt (thứ cấp).
  - Buyer chuyển tiền vào tài khoản Prova chứ không vào tài khoản seller. Chứng từ đó có được coi là thanh toán cho seller hay không: **CHƯA XÁC MINH**.
- **Gợi ý sản phẩm:**
  - Seller tự khai "có MST và xuất được hóa đơn". Bộ lọc cho buyer doanh nghiệp chỉ hiện những seller này.
  - Lưu `billing_profiles` như đề xuất ở file 02/10.
  - Cá nhân xin cơ quan thuế cấp hóa đơn từng lần theo NĐ 70/2025: **CHƯA XÁC MINH**.
- **Lưu hóa đơn và chứng từ ghi sổ ít nhất 10 năm** (NĐ 174/2016 Đ13; thứ cấp). Đơn thanh toán bằng AVAX không lập hóa đơn được, vì hóa đơn phải bằng VND; dù sao rail này cũng chỉ chạy trên testnet.

## 5. Nghĩa vụ chủ quản sàn TMĐT (Luật 122/2025; NĐ 248/2026, mirror)

- **Hiệu lực:** 01/07/2026. NĐ 52/2013 và NĐ 85/2021 hết hiệu lực (Đ52 k1, k3). Sàn đã đăng ký từ trước được hoạt động theo nội dung cũ đến **30/06/2027** (Đ53).
- **Đăng ký trước khi vận hành.** Sàn trung gian chỉ được vận hành khi đủ điều kiện và đã được Bộ Công Thương xác nhận đăng ký (Đ25 k1).
  - Hồ sơ gồm Tờ khai Mẫu 02, Đề án hoạt động (Đ30) và mẫu hợp đồng với người bán (Đ27 k1).
  - Phải có nhân sự chuyên trách TMĐT (Đ26 k1).
  - **Nếu sàn giữ tiền của người bán, phải có cơ chế quản lý việc giữ tiền, đối soát, thanh toán và rút tiền** (Đ26 k2 điểm b). Đây là yêu cầu của luật TMĐT và **không thay** giấy phép thanh toán ở R1.
- **Xác thực danh tính người bán** bằng phương thức điện tử, trước khi cho đăng **hàng hóa, dịch vụ** (Đ18 k1 điểm a; tapchicongthuong). Áp dụng từ **01/01/2027** (Đ52 k2).
  - Điều này trả lời câu "phạm vi áp dụng với dịch vụ: CHƯA XÁC MINH" ở Luồng A §8.5: **có áp dụng với dịch vụ**.
  - Thông tin cần có với cá nhân trong nước: họ tên, ngày sinh, số định danh, nơi cư trú. Với người bán nước ngoài: hộ chiếu còn hạn ít nhất 6 tháng.
- **Gỡ vi phạm trong 24 giờ** kể từ khi nhận yêu cầu của cơ quan nhà nước có thẩm quyền (Đ17 k1 điểm c).
- **Lưu dữ liệu:** dữ liệu hàng hóa, dịch vụ ít nhất 1 năm kể từ khi đăng (Đ18 k1 điểm đ); dữ liệu hợp đồng giao kết 3 năm (Đ18 k2 điểm đ).
- **Báo cáo trực tuyến** trước ngày 15/02 hằng năm (Đ22 k1). Nền tảng số lớn thì báo cáo hằng tháng.
- Chế tài khi vận hành mà chưa đăng ký: **CHƯA XÁC MINH** (nghị định xử phạt TMĐT mới).

## 6. An ninh mạng và dữ liệu cá nhân

### 6.1 NĐ 333/2026/NĐ-CP (gốc: Công báo số 499, 04/09/2026; hiệu lực 19/08/2026, Đ30)

Hướng dẫn Luật An ninh mạng 116/2025/QH15 (hiệu lực 01/07/2026). Áp dụng cho "doanh nghiệp trong nước và doanh nghiệp nước ngoài khi cung cấp dịch vụ trên mạng viễn thông, mạng Internet và các dịch vụ gia tăng trên không gian mạng tại Việt Nam" (Đ16 k1).

| Nghĩa vụ | Điều | Prova hiện tại |
|---|---|---|
| Xác thực thông tin người dùng khi đăng ký tài khoản; xác thực tài khoản **bằng số điện thoại di động tại Việt Nam**, không có thì bằng số định danh hoặc phương thức định danh điện tử hợp pháp | Đ16 k2 điểm a, b | Chưa có. user-service không có trường phone; ADR-005 và ADR-007 không nhắc tới |
| "Chỉ cho phép các tài khoản đã được xác thực thực hiện việc đăng tải, chia sẻ thông tin và sử dụng các tính năng tương tác" | Đ16 k2 điểm d | Chưa có. Tài khoản đăng nhập bằng ví vẫn đăng job, proposal, asset và chat được |
| Cung cấp thông tin người dùng cho Bộ Công an trong **24 giờ** (khẩn cấp: 3 giờ) | Đ16 k3 điểm c | Chưa có quy trình |
| Ngăn chặn, gỡ thông tin vi phạm trong **24 giờ** (khẩn cấp: 6 giờ) | Đ16 k4 điểm b | M06 chỉ xử lý báo cáo từ người dùng |
| Log tối thiểu gồm tài khoản, giờ đăng nhập và đăng xuất, IP, **cổng nguồn**, nhật ký xử lý nội dung đăng tải; truy xuất được **trong 12 tháng** | Đ16 k6; Đ20 k3 | Chưa ghi cổng nguồn; không thấy cấu hình retention |
| **Dữ liệu phải lưu tại Việt Nam:** thông tin cá nhân người dùng; tên tài khoản, thời gian sử dụng, thông tin thẻ, email, IP đăng nhập và đăng xuất gần nhất, số điện thoại. "Doanh nghiệp trong nước lưu trữ dữ liệu quy định tại khoản 1 Điều này tại Việt Nam." | Đ19 k1–2 | Terraform để ngỏ nhà cung cấp, CLAUDE.md ghi Hetzner (EU) |
| Hình thức lưu do doanh nghiệp tự chọn, miễn truy xuất và cung cấp kịp thời | Đ19 k5 | — |

- **Doanh nghiệp nước ngoài** chỉ phải lưu dữ liệu tại Việt Nam khi bị yêu cầu, sau 3 lần vi phạm mà không khắc phục (Đ19 k3). **Doanh nghiệp trong nước thì phải lưu ngay, không cần điều kiện gì.** Prova nếu thành lập ở Việt Nam thuộc nhóm thứ hai.
- Đ19 k2 không cấm giữ thêm bản sao ở nước ngoài. Việc đó vẫn phải theo luật dữ liệu cá nhân (6.2). Có được chạy primary ở EU và chỉ giữ bản sao tại Việt Nam hay không: **CHƯA XÁC MINH**. Cách an toàn là đặt primary tại Việt Nam.

### 6.2 Chuyển dữ liệu cá nhân ra nước ngoài (Luật 91/2025/QH15 Đ20, mirror; hiệu lực 01/01/2026)

- **Thế nào là chuyển ra nước ngoài:** đưa dữ liệu đang lưu tại Việt Nam sang hệ thống đặt ngoài lãnh thổ; chuyển cho tổ chức nước ngoài; hoặc dùng nền tảng ở nước ngoài để xử lý dữ liệu thu thập tại Việt Nam (k1).
- **Nghĩa vụ:** lập hồ sơ đánh giá tác động, gửi bản chính cho cơ quan chuyên trách trong **60 ngày kể từ lần chuyển đầu tiên** (k2). Đánh giá một lần, cập nhật khi có thay đổi (k3).
- **Trường hợp được miễn** (k6) không bao gồm việc doanh nghiệp xử lý dữ liệu khách hàng trên cloud nước ngoài. Có miễn trừ cho doanh nghiệp nhỏ hoặc khởi nghiệp không: **CHƯA XÁC MINH**.
- **Các bên xử lý ở nước ngoài thấy trong repo và ADR:**

| Bên | Dữ liệu |
|---|---|
| Hetzner (dự kiến) | Toàn bộ |
| Pinata/IPFS | File asset đã mã hoá cùng CID |
| Web3Auth (ADR-007) hoặc Privy (ADR-010, Proposed 16/10, đề xuất thay ADR-007) | Định danh đăng nhập, khoá ví nhúng |
| Google/GitHub OAuth (ADR-005) | Email, hồ sơ |
| Cloudflare WAF | IP, request |
| Avalanche | Chỉ hash và Merkle root, không có PII (file 02/10 §3.3) |

### 6.3 Ma trận lưu trữ (giải R14 và K2 ở file 02/10)

| Dữ liệu | Giữ tối thiểu | Căn cứ |
|---|---|---|
| Hóa đơn, chứng từ ghi sổ, sổ cái escrow | 10 năm | NĐ 174/2016 Đ13 (thứ cấp) |
| Chứng từ không trực tiếp ghi sổ | 5 năm | NĐ 174/2016 Đ12 (thứ cấp) |
| Dữ liệu hợp đồng giao kết trên sàn | 3 năm | NĐ 248/2026 Đ18 k2 điểm đ |
| Dữ liệu tin đăng (hàng hóa, dịch vụ) | 1 năm từ khi đăng | NĐ 248/2026 Đ18 k1 điểm đ |
| Log đăng nhập, IP, cổng nguồn | 12 tháng | NĐ 333/2026 Đ16 k6, Đ20 k3 |
| Số định danh hoặc MST của seller (khai thuế) | Theo hồ sơ thuế. Thời hạn cụ thể: **CHƯA XÁC MINH** | NĐ 117 Đ7 k3 |
| Ảnh CCCD gốc | Xoá sau khi duyệt (giữ như hiện nay) | Tối thiểu hoá dữ liệu |

Khi người dùng yêu cầu xoá: xoá hoặc ẩn danh phần không thuộc bảng trên; phần thuộc bảng trên thì khoá lại và giữ đến hết hạn.

## 7. Trí tuệ nhân tạo (Luật 134/2025/QH15; thông qua 10/12/2025, hiệu lực 01/03/2026)

- Nhà cung cấp phải bảo đảm người dùng **biết mình đang tương tác với hệ thống AI** (Đ11, thứ cấp).
- Hệ thống AI được quản lý theo mức rủi ro cao, trung bình, thấp. Hệ thống rủi ro cao phải được đánh giá trước khi vận hành. Danh mục hệ thống rủi ro cao ban hành bằng quyết định riêng (thứ cấp).
- AI Matching, gợi ý giá và kiểm trùng của Prova là **gợi ý có người quyết định cuối**. Riêng verdict `REJECT` (khác chủ, trùng y hệt) thì chặn tự động. Cả ba nhiều khả năng **không** thuộc nhóm rủi ro cao: **CHƯA XÁC MINH** cho tới khi có danh mục.
- **Việc cần làm (rẻ):**
  - Gắn nhãn "AI gợi ý" ở kết quả matching và giá gợi ý.
  - Với verdict kiểm trùng, nêu lý do và cách khiếu nại. M06 đã có appeal.

## 8. Việc nên làm, theo thứ tự

**Ngay bây giờ (capstone, rẻ, giảm rủi ro khi demo public):**
1. Đổi mặc định `PricingPage.tsx:32` sang VND. Gỡ USDC khỏi các view public, hoặc gắn nhãn "demo testnet" (R5).
2. Gỡ dòng "On-chain tax…" ở `PricingPage.tsx:131` (R4). Gỡ `CryptoConverter` khỏi bản public (R6).
3. Gắn nhãn "AI gợi ý" ở matching và giá (R15).
4. Ghi vào slide và tài liệu bảo vệ: "Bản demo chạy sandbox, không thu tiền thật, chưa vận hành thương mại."

**Trước khi thành lập doanh nghiệp và chạy tiền thật (điều kiện chặn):**
5. Chọn mô hình tiền: đối tác trung gian thanh toán hoặc ngân hàng ký quỹ (R1). Cùng lúc đó, chốt với kế toán cách xếp thu nhập (mục 3.4) và thời điểm khấu trừ (mục 3.2).
6. ADR mới về **thuế và hóa đơn**: sổ `tax_withheld_payable`, `income_kind` theo đơn, tách VAT khỏi phí sàn, kê khai tháng, chứng từ 01/CTKT-TMĐT, hóa đơn phí sàn lúc `COMPLETED`.
7. ADR mới về **định danh**: OTP số điện thoại Việt Nam hoặc định danh trước khi cho đăng tải (R9). KYC bắt buộc để bán và payout, hạn chót 01/01/2027 (R8). Giữ số định danh hoặc MST ở dạng mã hoá cột để khai thuế (mục 3.2).
8. ADR mới về **hạ tầng và dữ liệu**: DB primary tại Việt Nam (R10); hồ sơ đánh giá chuyển dữ liệu ra nước ngoài (R11); ma trận lưu trữ (mục 6.3); log 12 tháng (R12); kênh tiếp nhận yêu cầu của cơ quan nhà nước với SLA 24 giờ (R13).
9. Đăng ký sàn trung gian với Bộ Công Thương: Đề án, nhân sự chuyên trách, mẫu hợp đồng người bán (R7).

## 9. Câu hỏi cho kế toán và luật sư

1. Freelancer bán license hoặc chuyển nhượng quyền tác giả qua Prova: là "thu nhập từ bản quyền" (Luật 109 Đ16) hay "kinh doanh dịch vụ" (NĐ 117)? Có bị khấu trừ hai lần với client doanh nghiệp không?
2. License phần mềm không chịu GTGT: sàn còn khấu trừ 5% GTGT không?
3. Phí sàn của Prova có phải "dịch vụ phần mềm" (không chịu GTGT) không?
4. Với escrow, thời điểm "giao dịch thành công" theo NĐ 117 Đ5 k1 là lúc tiền về hay lúc `COMPLETED`?
5. Đổi sang đối tác thanh toán giữ tiền thì Prova còn là "nền tảng có chức năng thanh toán" không?
6. Buyer doanh nghiệp chuyển tiền vào tài khoản Prova hoặc đối tác thanh toán: chứng từ đó có đủ điều kiện để buyer tính chi phí không?
7. Có được chạy DB primary ở nước ngoài và chỉ giữ bản sao tại Việt Nam không (NĐ 333 Đ19)?
8. Ngưỡng khấu trừ 10% thu nhập vãng lai hiện là 2 triệu hay 5 triệu? Theo văn bản nào?
9. Mức phạt hiện hành cho: không khấu trừ thay (R2), hóa đơn (R3), sàn chưa đăng ký (R7), không xác thực tài khoản và không lưu dữ liệu tại Việt Nam (R9, R10).

## 10. Tài liệu trong repo cần cập nhật (ghi chú này không sửa các file đó)

- [Phan_tich_Thue_HoaDon_KYC.md](../research/Phan_tich_Thue_HoaDon_KYC.md):
  - §2.4: thay danh sách "cần xác minh" bằng ghi chú này.
  - §3.3 dẫn NĐ 13/2023: văn bản này đã được thay bằng Luật 91/2025 và NĐ 356/2025.
  - K1: không xoá hết OCR. Phải giữ số định danh ở dạng mã hoá để khai thuế (mục 3.2).
- [Luồng A §8.5](../research/Phan_tich_Luong_A_Job_Marketplace.md): "phạm vi áp dụng với dịch vụ: CHƯA XÁC MINH" nay đã rõ là có áp dụng (NĐ 248 Đ18 k1), từ 01/01/2027.
- `docs/decisions/005-passwordless-auth.md` và ADR-010 (Privy, Proposed): thiếu yêu cầu xác thực bằng số điện thoại hoặc định danh của NĐ 333 Đ16 k2. Nên giải quyết trước khi ADR-010 được duyệt.
- CLAUDE.md (Hetzner VPS): mâu thuẫn với NĐ 333 Đ19 k2 khi Prova là doanh nghiệp trong nước.

## 11. Nguồn (truy cập 16/10/2026)

| Văn bản | URL | Loại |
|---|---|---|
| NĐ 333/2026/NĐ-CP (Đ16, 18, 19, 20, 30, 31), Công báo số 499 ngày 04/09/2026, PDF ký số; trích bằng `pdftotext` | https://congbaocdn.chinhphu.vn/180507251028987904/2026/9/4/470335-1787890927_v1_1788486330_signed.pdf | **Gốc** |
| NĐ 117/2025/NĐ-CP (Đ3, 5, 6, 7, 9, 13) | https://ketoananpha.vn/nghi-dinh-117-2025-nd-cp | Mirror |
| NĐ 68/2026/NĐ-CP (Đ8, 11, 12, 13, 18) | https://ketoananpha.vn/nghi-dinh-68-2026-nd-cp | Mirror |
| Luật Thuế TNCN 109/2025/QH15, Đ7 k1, Đ16 | https://hethongphapluat.com/luat-thue-thu-nhap-ca-nhan-2025/khoan-1-dieu-7 ; https://hethongphapluat.com/luat-thue-thu-nhap-ca-nhan-2025/dieu-16 | Mirror |
| EY: tóm tắt Luật 109/2025 (nhóm hộ kinh doanh, tài sản số 0,1%) | https://www.ey.com/content/dam/ey-unified-site/ey-com/vi-vn/technical/tax/documents/ey-people-advisory-services-tax-alert-december-2025-new-personal-income-tax-law-1092025qh15-vi.pdf | Thứ cấp |
| NĐ 248/2026/NĐ-CP (Đ17, 18, 22, 25, 26, 27, 52, 53) | https://hethongphapluat.com/nghi-dinh-248-2026-nd-cp-huong-dan-luat-thuong-mai-dien-tu.html | Mirror |
| Bộ Công Thương: thông tin xác thực người bán | https://tapchicongthuong.vn/q-a-ve-luat-thuong-mai-dien-tu-va-nghi-dinh-248--nguoi-ban-tren-san-thuong-mai-dien-tu-se-duoc-xac-thuc-danh-tinh-nhu-the-nao-531935.htm ; https://moit.gov.vn/tin-tuc/bo-cong-thuong-pho-bien-luat-thuong-mai-dien-tu-va-nghi-dinh-so-248-2026-nd-cp.html | Báo của Bộ |
| Luật BVDLCN 91/2025/QH15, Đ20 | https://hethongphapluat.com/luat-bao-ve-du-lieu-ca-nhan-2025/dieu-20 | Mirror |
| Mức phạt chuyển dữ liệu xuyên biên giới (5% doanh thu) | https://lsvn.vn/dieu-kien-chuyen-du-lieu-ca-nhan-xuyen-bien-gioi-tu-2026-a162689.html | Thứ cấp |
| Luật An ninh mạng 116/2025/QH15 (hiệu lực 01/07/2026) | https://www.ey.com/vi_vn/technical/tax/tax-and-law-updates/luat-an-ninh-mang-2025-cua-viet-nam-cac-diem-chinh-va-yeu-cau-tuan-thu | Thứ cấp |
| Luật Thuế GTGT 48/2024/QH15 Đ5 k21; NĐ 181/2025 Đ4 k13 | https://gonnapass.com/?p=29535 (bản gốc chưa đọc: https://sotp.langson.gov.vn/upload/105377/20250117/Luat_Thue_gia_tri_gia_tang_e8eda.pdf) | Thứ cấp |
| NQ 204/2025/QH15 giảm GTGT còn 8% (01/07/2025 – 31/12/2026) | https://thuvienphapluat.vn/van-ban/Thue-Phi-Le-Phi/Resolution-204-2025-QH15-reduction-in-value-added-tax-663154.aspx ; https://sme.misa.vn/345425/nghi-quyet-204-2025-qh15/ | Thứ cấp (snippet) |
| NĐ 70/2025/NĐ-CP: thời điểm lập hóa đơn dịch vụ | https://lsvn.vn/sua-doi-bo-sung-nhieu-quy-dinh-ve-thoi-diem-lap-hoa-don-a155296.html ; https://einvoice.vn/tin-tuc/diem-moi-ve-thoi-diem-xuat-hoa-don-theo-nghi-dinh-70-2025-nd-cp | Thứ cấp |
| NĐ 320/2025/NĐ-CP Đ9: chi phí được trừ, bảng kê | https://vneconomy.vn/cuc-thue-neu-dieu-kien-duoc-tinh-chi-phi-duoc-tru-khi-mua-nong-san-khong-hoa-don.htm ; https://einvoice.vn/tin-tuc/mua-hang-khong-co-hoa-don | Thứ cấp |
| NĐ 174/2016 Đ12, 13: thời hạn lưu tài liệu kế toán | https://aztax.com.vn/quy-dinh-ve-luu-tru-chung-tu-ke-toan/ | Thứ cấp |
| Luật Trí tuệ nhân tạo 134/2025/QH15 | https://thitruongtaichinhtiente.vn/nhung-chinh-sach-moi-co-hieu-luc-tu-thang-3-2026-78011.html ; https://apolatlegal.com/vi/laws/luat-tri-tue-nhan-tao-2025-so-134-2025-qh15/ | Thứ cấp |
| BLLĐ 2019 Đ13 k1 | https://thuvienphapluat.vn/lao-dong-tien-luong/cong-tac-vien-co-phai-ky-hop-dong-lao-dong-hay-khong-2901.html | Thứ cấp |
| Thuế nhà thầu: TT 90/2026, NĐ 252/2026 | https://thue.man.net.vn/?p=7045 | Thứ cấp |
| Ngưỡng khấu trừ vãng lai (2 hay 5 triệu, mâu thuẫn) | https://thue.man.net.vn/?p=7222 | Thứ cấp |

Chưa đọc được bản gốc: Luật 122/2025, NĐ 248/2026, NĐ 117/2025, NĐ 68/2026, Luật 109/2025, Luật 91/2025, Luật 134/2025, NĐ 70/2025. Bản gốc trên Công báo có thể trích bằng `pdftotext` như đã làm với NĐ 333/2026.
