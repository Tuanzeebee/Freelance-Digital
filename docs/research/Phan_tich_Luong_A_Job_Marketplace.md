# Luồng A — Job Marketplace: bảo mật, thoả thuận quyền, escrow theo milestone, hồ sơ quyền

- **Ngày:** 15/10/2026, nhánh `feature/job-posting`
- **File cặp:** [Luồng B — Digital Asset Marketplace](Phan_tich_Luong_B_Digital_Asset_Marketplace.md)
- **Đầu vào:**
  - Hai đề xuất của owner: (1) Confidentiality · Ownership · Financial trust; (2) hệ thống phân loại quyền thương mại, tách job và asset.
  - Đọc code hiện có.
  - Ba lượt research có nguồn: pháp lý Việt Nam; sản phẩm/kỹ thuật; mô hình license.
- **Lưu ý:**
  - Đây là nghiên cứu, **không phải tư vấn pháp lý**.
  - Văn bản luật lấy từ bản sao toàn văn (luatvietnam, hethongphapluat, caselaw.vn, luatsutonghop, ketoananpha), không phải Công báo, vì thuvienphapluat.vn và sbv.gov.vn chặn truy cập.
  - Chỗ ghi **CHƯA XÁC MINH** là chưa đối chiếu được nguồn gốc.
  - Cần luật sư xem lại trước khi dùng cho người dùng thật.

---

## 0. Hai luồng, khác nhau ở đâu

| | Luồng A — Job (file này) | Luồng B — Digital Asset |
|---|---|---|
| Bài toán | Client thuê làm **riêng**. Sau bàn giao, freelancer không được bán lại sản phẩm, không được dùng tài sản thương hiệu của client | Freelancer tự làm sản phẩm **bán nhiều lần**; có khách muốn mua độc quyền |
| Quyền mặc định | **Chuyển nhượng quyền tài sản cho client**, khớp Điều 39 khoản 2 Luật SHTT | **License không độc quyền**, freelancer giữ quyền sở hữu |
| Hợp đồng | Lập theo từng job, hai bên thương lượng | Mẫu license theo từng gói, người mua chấp nhận |
| Tiền | Escrow theo milestone, tiền khoá trước rồi mới giao | Đơn mua asset; tiền về là giao ngay (đã có, M05) |

**Dùng chung:** ví, escrow-service, `AssetRegistry`, pipeline kiểm trùng lặp (M03), xử lý vi phạm và tranh chấp (M06), neo Merkle.

**Không dùng chung:** mẫu hợp đồng, mô hình quyền mặc định, loại chứng nhận.

## 1. Kết luận

1. **Định vị đúng, và Prova đã có khoảng một nửa hạ tầng.** Còn thiếu việc nối các mảnh đã có vào job, chứ không phải viết lại. Các mảnh đã có:
   - Neo lịch sử bằng Merkle, proof công khai, script verify độc lập (escrow, dispute).
   - `AssetRegistry` có commit-reveal và `verifyOwnership`.
   - File được mã hoá, có SHA-256, quét virus.
   - Kiểm trùng lặp code khi đăng asset.
   - Đóng băng asset khi có vi phạm (M06).
2. **Ba chỗ trong đề xuất phải sửa theo luật Việt Nam:**
   - **Không thanh toán bằng USDC/AVAX** (mục 8.4). Giá và escrow dùng VND. Ví AVAX chỉ để demo trên Fuji.
   - **Quyền mặc định ngược với Upwork.** Theo Điều 39 khoản 2, client là chủ sở hữu quyền tài sản trừ khi có thoả thuận khác. Điều kiện "chuyển khi đã thanh toán đủ" vì vậy phải **ghi thành điều khoản**. Quyền đứng tên tác giả không chuyển được, nên freelancer luôn là tác giả.
   - **"Ẩn danh" chỉ ẩn với công chúng.** Hợp đồng chuyển quyền phải ghi tên và địa chỉ hai bên (Điều 46, 48).
3. **NFT không phải bản quyền** (USCO và USPTO, 3/2024). Chứng nhận nên là token **không chuyển nhượng được** (EIP-5192), kiểu Ricardian:
   - Chỉ trỏ tới hợp đồng đã ký bằng hash.
   - Có trạng thái vô hiệu.
   - Không chứa dữ liệu cá nhân.
4. **Hash và NFT không tự ngăn được việc bán lại.** Trên Prova thì ngăn được, nếu gói bàn giao đã được ghi vào registry để pipeline kiểm trùng của M03 bắt bản sao (mục 6). Ngoài Prova thì chỉ có bằng chứng, báo cáo vi phạm và phạt theo hợp đồng.
5. **Bảo mật tài liệu chỉ răn đe và truy vết được.** Đổi lại, cổng NDA và log truy cập là bằng chứng cho "biện pháp cần thiết" theo Điều 84. Thiếu bằng chứng đó, tài liệu của client không được bảo hộ như bí mật kinh doanh.
6. **Lỗ hổng hiện tại:**
   - File đính kèm job tải được bởi mọi tài khoản đã đăng nhập (ruling 40).
   - `client_id` nằm trong JSON công khai của `GET /jobs`.

## 2. Đã chốt (15/10/2026)

| # | Quyết định | Nguồn |
|---|---|---|
| C1 | Thiết kế **thoả thuận + escrow/bàn giao + hồ sơ quyền** (phân hệ B + C + D) trong **một spec**, triển khai theo phase | Owner chọn |
| C2 | **1 đến 5 milestone** mỗi hợp đồng. Mỗi milestone có tiền, hạn, bàn giao và nghiệm thu riêng, và là **một đơn escrow** | Owner chọn |
| C3 | Chỉ sandbox QR và Fuji, không có tiền thật | Luật, mục 8.4 |
| C4 | Mỗi job thuê một freelancer, có một hợp đồng | Giả định, chờ owner xác nhận |

**Còn mở:** phân hệ A (job bảo mật). Bảng ưu tiên của owner xếp "NDA và kiểm soát tài liệu riêng tư" vào **MVP**. Cần chốt xem A vào chung spec này hay làm ngay sau (câu hỏi 1, mục 12).

## 3. Đề xuất ban đầu: giữ gì, sửa gì

| Đề xuất | Đánh giá | Căn cứ |
|---|---|---|
| 4 mức hiển thị: Public / Anonymous / Invite-only / Confidential | **Giữ.** Anonymous chỉ ẩn với công chúng | Điều 46, 48; Upwork ẩn tên tới khi thuê |
| NDA trước khi mở tài liệu | **Giữ.** Ghi phạt cố định cộng bồi thường; có phiên bản và hash | BLDS Điều 387, 418; Freelancer.com |
| Lựa chọn quyền (chuyển giao / license) cho job | **Giữ, theo tên luật Việt Nam** (mục 5). Mặc định là chuyển nhượng, có hiệu lực khi đã trả đủ hoặc theo từng milestone đã trả | Điều 39, 45–48; Upwork Optional Service Contract Terms |
| Phân biệt tài liệu đầu vào, sản phẩm bàn giao và thành phần có sẵn | **Giữ.** Thêm **tài sản thương hiệu của client** (logo, tên, dữ liệu): luôn thuộc client, chỉ dùng cho job | Upwork "Background Technology" |
| Freelancer không được bán lại | **Giữ, với hai tầng:** trong Prova thì chặn bằng kiểm trùng (mục 6); ngoài Prova thì bằng chứng cộng phạt hợp đồng | M03 detection; M06 violation |
| Không đưa cả dự án lên chain, chỉ hash | **Giữ.** Đã có cơ chế | Luật BVDLCN 91/2025 |
| Watermark theo freelancer | **Giữ, chỉ cho PDF và ảnh** | Box Shield; arXiv 2503.19176 |
| Escrow bằng smart contract, 500 USDC | **Sửa.** VND (QR sandbox) và demo Fuji. Escrow hiện tại là treasury của nền tảng, **không trustless** | NĐ 52/2024; NĐ 340/2025; NQ 05/2025; ADR-004 U1 |
| NFT đại diện hồ sơ quyền | **Sửa** thành chứng nhận soulbound trỏ tới hợp đồng | USCO/USPTO 2024; EIP-5192 |
| Milestone, tranh chấp riêng | **Giữ** (C2). Tự duyệt sau N ngày; client lấy lại tiền khi quá hạn; khoá đơn khi có tranh chấp | Contra, Smart Invoice, M06 |

## 4. Hiện trạng code

| Mảnh | Đã có | Thiếu |
|---|---|---|
| Hiển thị job | `draft / open / close`; job `open` là công khai | Visibility, lời mời. `client_id` lộ. Tên "Client" hiện ra chỉ vì chưa có projection |
| File đính kèm job | Mã hoá khi lưu, SHA-256, ClamAV fail-closed, `no-store` | Tải chỉ cần đăng nhập (ruling 40). Chưa có cổng NDA, log theo người, watermark |
| Thoả thuận | Proposal (nộp, rút, client xem) | Chấp nhận proposal, hợp đồng, xác nhận hai bên |
| Escrow | Đơn **asset**: QR (sandbox) + ví AVAX qua treasury; state machine `AWAITING_PAYMENT → CLAIM_WINDOW → COMPLETED/DISPUTED`; hash-chain, Merkle, proof công khai | Đơn job/milestone. Hiện "đã trả = đã giao", nên cần thêm trạng thái "đã khoá tiền, đang làm". Giá đang lấy từ projection asset, cần đổi sang projection hợp đồng |
| Bàn giao | — | Phiên bản có hash; nghiệm thu hoặc yêu cầu sửa |
| Quyền | `AssetRegistry` (`commit / register / transfer / flagDispute / resolveDispute / verifyOwnership`); không có ERC-721 | Chứng nhận gắn với hợp đồng job; có trạng thái vô hiệu |
| Kiểm trùng (M03) | Winnowing + `fingerprintRoot`, boilerplate-aware; verdict `PASS / REGISTER_FLAGGED / PENDING_REVIEW / NEW_VERSION / REJECT / SELF_DUPLICATE` | Ghi fingerprint của gói bàn giao job vào registry để chặn bán lại |
| Portfolio | `PortfolioItem` có `asset_id, nft_contract, token_id, tx_hash` | Cờ "được công khai theo hợp đồng" |
| Ví (ADR-007) | Liên kết ví bằng SIWE. **Ví nhúng mới ở mức Proposed, chưa code** | Client không có ví thì chứng nhận gửi đi đâu (câu hỏi 3) |

**Rủi ro có sẵn, sẽ lớn thêm khi làm job:** khi có tiền thật, Prova tự thu VND rồi trả lại. Việc đó có thể là thu hộ chi hộ, cần giấy phép (NĐ 52/2024 Điều 8 khoản 7). Bản capstone chạy sandbox thì không sao, nhưng đây là điều kiện chặn khi lên production.

## 5. Mô hình quyền cho job

Hợp đồng job tách ba loại thứ và xử lý mỗi loại một cách:

| Thứ | Ai sở hữu | Freelancer được làm gì |
|---|---|---|
| **Tài liệu đầu vào và tài sản thương hiệu của client** (brief, dữ liệu, logo, tên) | Client, luôn luôn | Chỉ dùng cho job này (NDA). Không dùng lại, không đưa bên thứ ba. Xoá hoặc trả lại khi kết thúc |
| **Sản phẩm bàn giao** (phần làm riêng cho job) | Theo lựa chọn ở bảng dưới | Theo lựa chọn ở bảng dưới |
| **Thành phần có sẵn** (thư viện mã nguồn mở, tài sản bên thứ ba, công cụ hoặc code sẵn có của freelancer) | Giữ nguyên chủ cũ | Cấp license cho client dùng **trong sản phẩm bàn giao**. Không bao giờ "chuyển nhượng" phần này |

Lựa chọn quyền với sản phẩm bàn giao:

| Lựa chọn | Tên theo luật | Khi nào dùng | Hệ quả |
|---|---|---|---|
| **Chuyển nhượng quyền tài sản** (mặc định) | Điều 45–46 | Phần mềm nội bộ, bộ nhận diện, website riêng | Client có quyền tài sản và quyền công bố. Freelancer **không được bán lại** hay cấp quyền mâu thuẫn. Hiệu lực **theo từng milestone đã trả** (C2) |
| Chuyển quyền sử dụng độc quyền | Điều 47–48 | Freelancer muốn giữ quyền gốc để làm tiếp | Client khai thác độc quyền trong phạm vi đã ghi (lĩnh vực, lãnh thổ, thời hạn). Freelancer không cấp quyền tương tự trong phạm vi đó |
| Chuyển quyền sử dụng không độc quyền | Điều 47–48 | Freelancer tuỳ biến sản phẩm có sẵn của mình cho client, ví dụ triển khai một bản tuỳ biến của asset ở Luồng B | Freelancer vẫn bán cho người khác. Thực chất là đơn Luồng B cộng với job tuỳ biến |

Điều khoản luôn có, không tuỳ chọn:
- Freelancer được ghi là tác giả, vì quyền đứng tên và quyền bảo vệ sự toàn vẹn không chuyển được (Điều 19, 45 khoản 2).
- Portfolio có ba mức: không được công khai / được sau N ngày / được ngay. Job NDA mặc định là "không được".
- Freelancer khai danh sách thành phần có sẵn trước khi bàn giao.

## 6. Chống bán lại sản phẩm đã chuyển nhượng (bài toán 1)

| Nơi | Ngăn được không | Cơ chế |
|---|---|---|
| **Trên Prova** | **Có**, với source code | Khi milestone hoàn tất mà quyền là chuyển nhượng, gói bàn giao đi qua pipeline M03 (canonical hash + fingerprint) và được ghi vào registry như **tài sản đã chuyển cho client**. Freelancer đăng lại bản trùng hoặc gần trùng thì bị chặn hoặc chuyển sang kiểm duyệt thủ công. Code dùng chung được loại trừ nhờ cơ chế boilerplate-aware có sẵn |
| Trên Prova, với thiết kế, nhạc, 3D | Chưa | M03 hiện chỉ kiểm code dạng zip. Ảnh, nhạc, 3D cần primitive riêng (pHash, fingerprint âm thanh), xếp vào future work theo `scope-decision.md` |
| **Ngoài Prova** | **Không** | Bằng chứng: hash phiên bản, thời điểm, hợp đồng #hash. Kèm báo cáo vi phạm (M06), phạt cộng bồi thường theo hợp đồng (Điều 418). Không quảng cáo là blockchain chặn được sao chép |

Chi tiết về registry và luật xung đột quyền nằm ở [Luồng B §5–6](Phan_tich_Luong_B_Digital_Asset_Marketplace.md).

## 7. Vòng đời và dữ liệu

```
Job (visibility) → [NDA] → Proposal → Hợp đồng (bản nháp → hai bên xác nhận → hash được neo)
  → mỗi milestone i (1..5):
       Đơn escrow_i: AWAITING_PAYMENT → FUNDED (mới: đã khoá tiền, đang làm)
       → bàn giao v1..vk (hash, mã hoá, chỉ hai bên xem) → CLAIM_WINDOW (client duyệt N ngày)
       → COMPLETED (client duyệt hoặc hết hạn thì tự duyệt) → quyền phần i có hiệu lực
       | DISPUTED → M06 → COMPLETED / REFUND_PENDING
       | FUNDED quá hạn bàn giao → client lấy lại tiền (REFUND_PENDING)
  → milestone cuối COMPLETED → Hồ sơ quyền: chứng nhận EIP-5192 + ghi fingerprint (mục 6)
  → hoàn tiền hoặc thua tranh chấp → chứng nhận bị vô hiệu (voided)
```

| Off-chain (DB, xoá được) | On-chain (Fuji) |
|---|---|
| Tên, địa chỉ, email, liên kết tài khoản↔ví | — |
| Văn bản NDA và hợp đồng, file, giá, phạm vi quyền | Hash có salt của hợp đồng đã ký, hash phiên bản bàn giao |
| Ledger escrow, log truy cập | Merkle root của lịch sử (**đã có**) |
| — | Chứng nhận EIP-5192: hash hợp đồng, loại quyền, trạng thái active/voided |

Câu chữ trung thực bắt buộc có trên UI:
- "Giảm và truy vết rò rỉ, không chặn tuyệt đối."
- "Chứng nhận không phải bản quyền; quyền nằm trong hợp đồng #hash."
- "AVAX trên Fuji là tiền thử."
- "Tiền đang nằm ở ví của nền tảng, chưa phải hợp đồng tự thực thi."

## 8. Căn cứ pháp lý (Việt Nam)

### 8.1 Ai sở hữu sản phẩm đặt làm
- **Số hiệu văn bản hợp nhất chưa khớp giữa hai nguồn:** 67/VBHN-VPQH theo luatvietnam; 160/2026/VBHN-LQ-VPQH (Công báo số 540, 06/10/2026) theo bản PDF. Cả hai đều đã gồm Luật 07/2022 và Luật 131/2025 (hiệu lực 1/4/2026). Nội dung các điều trích dưới đây giống nhau.
- **Điều 39 khoản 2 Luật SHTT:** "Tổ chức, cá nhân giao kết hợp đồng với tác giả" là chủ sở hữu quyền tài sản (Điều 20) và quyền công bố (Điều 19 khoản 3), "trừ trường hợp có thoả thuận khác". Nguồn: [luatvietnam VBHN 67](https://luatvietnam.vn/so-huu-tri-tue/van-ban-hop-nhat-67-vbhn-vpqh-2026-luat-so-huu-tri-tue-431761-d5.html).
- **Quyền nhân thân:**
  - Điều 19 gồm: đặt tên, đứng tên, công bố, toàn vẹn.
  - Điều 45 khoản 2: quyền nhân thân không chuyển nhượng được, trừ quyền công bố.
  - Điều 47 khoản 2: các quyền ở Điều 19 khoản 2 và 4 không chuyển quyền sử dụng được.
- **Hình thức hợp đồng:** Điều 46 (chuyển nhượng) và 48 (chuyển quyền sử dụng) đều phải **bằng văn bản**. Nội dung bắt buộc: tên và địa chỉ hai bên, căn cứ, giá và phương thức thanh toán, quyền và nghĩa vụ, trách nhiệm do vi phạm. Với chuyển quyền sử dụng còn phải ghi phạm vi. Điều 47 khoản 4: chuyển quyền lại cho bên khác cần chủ sở hữu đồng ý.
- **So với Mỹ:** mặc định ngược lại. Freelancer giữ quyền trừ khi có văn bản ký (17 U.S.C. §101, §201(b), §204(a); [USCO Circular 30](https://www.copyright.gov/circs/circ30.pdf)). Client nước ngoài cần thêm điều khoản chuyển nhượng có chữ ký.

### 8.2 Bấm "Tôi đồng ý" có phải "văn bản" không
- **Có, về hình thức:**
  - BLDS 2015 Điều 119 khoản 1 ([hethongphapluat](https://hethongphapluat.com/bo-luat-dan-su-2015/dieu-119)).
  - Luật GDĐT 20/2023/QH15, Điều 8, 9, 34, 35 ([caselaw](https://caselaw.vn/van-ban-phap-luat/411469-luat-giao-dich-dien-tu-so-20-2023-qh15-ngay-22-06-2023-cua-quoc-hoi)).
- **Về chữ ký:** chỉ chữ ký điện tử chuyên dùng bảo đảm an toàn hoặc chữ ký số mới tương đương chữ ký tay (Điều 22, 23; NĐ 23/2025/NĐ-CP). Giá trị chứng cứ của thông điệp dữ liệu phụ thuộc cách ghi nhận (Điều 11).
- **Prova cần lưu khi người dùng bấm đồng ý:**
  - Văn bản có phiên bản và hash.
  - Tài khoản đã xác minh.
  - Ô tick không đánh sẵn.
  - Thời điểm, IP, thiết bị.
  - Log chỉ được ghi thêm, không sửa.
- **Bổ sung:** tuỳ chọn chữ ký số cho hợp đồng giá trị lớn. Với người dùng có ví, thêm chữ ký EIP-712 làm lớp xác thực phụ. EIP-712 có được tính là "chữ ký chuyên dùng" hay không: CHƯA XÁC MINH.

### 8.3 NDA và bí mật kinh doanh
- **BLDS Điều 387:** không có NDA vẫn phải giữ bí mật thông tin nhận được khi đàm phán, và phải bồi thường nếu gây thiệt hại.
- **Điều 418:** NDA phải ghi **"phạt vi phạm và bồi thường thiệt hại"**. Nếu chỉ ghi phạt thì chỉ được phạt. Hợp đồng thương mại có trần phạt 8% (Luật Thương mại Điều 301).
- **Luật SHTT Điều 84:** bí mật kinh doanh được bảo hộ khi được giữ "bằng các biện pháp cần thiết". Điều 127 khoản 1 (b, c) coi tiết lộ trái phép hoặc vi phạm thoả thuận bảo mật là xâm phạm.

### 8.4 Thanh toán bằng USDC/AVAX
- **NĐ 52/2024/NĐ-CP:**
  - Điều 3 khoản 10–11 xác định phương tiện thanh toán hợp pháp.
  - Điều 8 khoản 6 cấm sử dụng phương tiện thanh toán không hợp pháp.
  - Điều 8 khoản 7 cấm làm trung gian thanh toán (thu hộ chi hộ) khi không có phép.
  - Nguồn: [caselaw](https://caselaw.vn/van-ban-phap-luat/411601-nghi-dinh-so-52-2024-nd-cp-ngay-15-05-2024-cua-chinh-phu-quy-dinh-ve-thanh-toan-khong-dung-tien-mat).
- **Mức phạt:** NĐ 340/2025/NĐ-CP thay NĐ 88/2019. Điều 30 khoản 6 điểm d: **150–200 triệu đồng với cá nhân, gấp đôi với tổ chức** ([luatvietnam](https://luatvietnam.vn/vi-pham-hanh-chinh/nghi-dinh-340-2025-nd-cp-xu-phat-vi-pham-hanh-chinh-trong-linh-vuc-tien-te-va-ngan-hang-422654-d1.html)).
- **Luật 71/2025/QH15** (hiệu lực 1/1/2026): tài sản số là tài sản theo BLDS, **không phải** phương tiện thanh toán.
- **NQ 05/2025/NQ-CP:**
  - Chào bán, giao dịch và thanh toán bằng VND.
  - Tài sản mã hoá chỉ được dùng để trao đổi hoặc đầu tư, qua tổ chức có phép.
  - Sàn cần vốn ≥ 10.000 tỷ đồng. Tính đến 24/7/2026 chưa sàn nào được cấp phép ([vietnamnet](https://vietnamnet.vn/so-phan-cac-san-giao-dich-tai-san-ma-hoa-quoc-te-se-ra-sao-sau-ngay-1-9-2538660.html)).
- **NĐ 284/2026/NĐ-CP** (hiệu lực 1/9/2026):
  - Phạt cung cấp hoặc quảng cáo dịch vụ tài sản mã hoá không phép: 180–200 triệu (Điều 7 khoản 4).
  - Phạt nhà đầu tư trong nước giao dịch ngoài tổ chức được cấp phép: 30–50 triệu (Điều 9 khoản 1). Mức này chỉ áp dụng sau 6 tháng kể từ khi có giấy phép đầu tiên.
  - Theo Bộ Tài chính (06/10/2026), **chưa tổ chức nào được cấp phép**.
- **Thu hộ chi hộ không phép:** phạt 150–250 triệu với cá nhân, gấp đôi với tổ chức (NĐ 340/2025 Điều 31 khoản 6). Đây là rủi ro trực tiếp của mô hình ADR-004: Prova tự nhận tiền rồi tự trả. Hướng tránh là để đối tác có phép (trung gian thanh toán hoặc tài khoản ký quỹ ngân hàng) giữ tiền; Prova chỉ gửi lệnh giải ngân và hoàn tiền.
- **Niêm yết giá bằng USD:** phạt 30–50 triệu với cá nhân (NĐ 340/2025 Điều 27 khoản 4 điểm n).
- **Kiểm chứng chi tiết** (ví điện tử, hạn mức 100 triệu/tháng, BLHS Điều 206, mức "20–30 triệu" là sai): [law_Kiểm chứng pháp lý thanh toán bằng tiền ví](../rules%20and%20regulations/law_Kiểm%20chứng%20pháp%20lý%20thanh%20toán%20bằng%20tiền%20ví%20(ví%20điện%20tử%20và%20tiền%20mã%20hoá)%20tại%20Việt%20Nam.md).
- **Kết luận:** khớp [scope-decision.md](scope-decision.md) mục (A). Giá hiển thị VND; Fuji chỉ dùng token thử, không có đường quy đổi ra tiền. Không có quy định hay hướng dẫn nào về token testnet.

### 8.5 Dữ liệu cá nhân và blockchain
- **Văn bản:** Luật BVDLCN 91/2025/QH15 (hiệu lực 1/1/2026) và NĐ 356/2025/NĐ-CP, thay cho NĐ 13/2023.
  - Điều 2: dữ liệu "giúp xác định" một người, kể cả hash còn liên kết ngược được, vẫn là dữ liệu cá nhân.
  - Điều 4 và 14: quyền yêu cầu xoá.
  - Điều 30: quy định riêng về blockchain.
  - NĐ 356 Điều 3 khoản 10: tài khoản số là dữ liệu cơ bản.
  - Nguồn: [hethongphapluat](https://hethongphapluat.com/luat-bao-ve-du-lieu-ca-nhan-2025/dieu-2), [luatvietnam NĐ 356](https://luatvietnam.vn/dan-su/nghi-dinh-356-2025-nd-cp-quy-dinh-chi-tiet-luat-bao-ve-du-lieu-ca-nhan-422896-d1.html).
- **Luật TMĐT 122/2025** (hiệu lực 1/7/2026, Điều 17): nền tảng phải xác minh danh tính người bán, tức freelancer. Phạm vi áp dụng với dịch vụ: CHƯA XÁC MINH.

### 8.6 NFT
- Việt Nam chưa có văn bản riêng về NFT. NFT nhiều khả năng là tài sản số theo Luật 71/2025.
- Phát hành chứng nhận có bị coi là "phát hành" theo NQ 05 không: CHƯA XÁC MINH. Vì vậy chứng nhận phải không bán được, chỉ chạy trên testnet, không quảng bá như một khoản đầu tư.
- **Báo cáo USCO và USPTO (12/3/2024):** sở hữu NFT và sở hữu quyền tác giả là hai việc tách biệt, thường cần một thoả thuận riêng. Smart contract có đáp ứng §204(a) hay không thì toà chưa xét. Nguồn: [copyright.gov](https://copyright.gov/policy/nft-study/), [PDF](https://www.uspto.gov/sites/default/files/documents/Joint-USPTO-USCO-Report-on-NFTs-and-Intellectual-Property.pdf).

## 9. Tiền lệ sản phẩm và kỹ thuật

### 9.1 Nền tảng lớn
| | Hiển thị | Danh tính client | NDA | Quyền mặc định | Portfolio |
|---|---|---|---|---|---|
| Upwork | Công khai, hoặc private chỉ theo lời mời ([help](https://support.upwork.com/hc/en-us/articles/17938875286931)) | Ẩn tới khi nhắn tin hoặc thuê | NDA tuỳ chọn; Upwork không phải một bên ([help](https://support.upwork.com/hc/en-us/articles/211063608-Non-Disclosure-Agreements)) | Client có quyền **khi trả đủ**; trả một phần thì có quyền với phần đó; Background Technology cấp license (nguồn thứ cấp [terms.law](https://terms.law/2023/07/23/upworks-terms-ownership-of-freelancers-work-product/)) | Phải xin phép |
| Fiverr | Danh mục gig | CHƯA XÁC MINH | Không thấy | Chuyển khi bàn giao và đã thanh toán. "Commercial use" chỉ là license ([LawInsider](https://www.lawinsider.com/resources/contract-teardown/fiverrs-terms-of-service)) | Live Portfolio bật mặc định ([help](https://help.fiverr.com/hc/en-us/articles/360010509437)): **nên tránh** cho job có NDA |
| Freelancer.com | Private $22,99; Sealed $10,99 ([phí](https://www.freelancer.com/feesandcharges)) | — | NDA $22,99, ký trước khi bid ([help](https://www.freelancer.ec/support/freelancer/project/listing-types)) | Chuyển IP là gói trả phí $22,99 | Nền tảng được dùng mô tả dự án để quảng bá |
| Toptal | Không có bảng việc công khai | Danh tính client thuộc Toptal ([TPAA](https://www.toptal.com/talent-tpaa)) | Có điều khoản bảo mật | Toptal nhận quyền rồi chuyển cho client ([FAQ](https://www.toptal.com/faq)) | — |
| Contra | — | — | Nghĩa vụ hai chiều | Không can thiệp. Escrow theo milestone; **120 giờ không phản hồi thì coi như đã duyệt** ([terms](https://contra.com/terms)) | Không công khai khi client chưa đồng ý bằng văn bản |

### 9.2 Web3
- **Braintrust:** trả tiền bằng USD, token chỉ dùng cho quản trị ([btrst](https://www.usebraintrust.com/btrst-token)).
- **Smart Invoice:** giải ngân theo milestone, client đòi lại khi quá hạn, có khoá và trọng tài ([hackmd](https://hackmd.io/@raidguild/SJTvVUifv)). Gần mô hình Prova nhất.
- **Kleros:** bằng chứng công khai theo thiết kế ([Ast et al. 2023](https://www.frontiersin.org/journals/blockchain/articles/10.3389/fbloc.2023.1204090/full)). Không hợp với job có NDA.
- **Gitcoin:** đóng mảng phần mềm ngày 27/5/2025 vì không có lãi ([The Block](https://www.theblock.co/post/352055/ethereum-public-goods-funding-protocol-gitcoin-winding-down-its-software-division)).

### 9.3 Gắn NFT với quyền
| Cách | Ý chính | Hợp với Luồng A? |
|---|---|---|
| a16z Can't Be Evil | License đi theo token ([a16z](https://a16zcrypto.com/introducing-nft-licenses/)) | Không, vì hợp đồng ở đây là giữa hai bên có tên |
| Story PIL | Văn bản off-chain, tham số on-chain ([docs](https://docs.story.foundation/concepts/programmable-ip-license/overview)) | Mượn được cách tham số hoá |
| ERC-5218 (Stagnant) | License đi theo token, có thu hồi | Không |
| ERC-5375 (Final) | Tác giả ký EIP-712; chữ ký "không phải bằng chứng là tác giả" | Mượn được cách ký |
| **EIP-5192 (Final)** | Token bị khoá, không chuyển được; không có thu hồi | **Có**, thêm sự kiện "vô hiệu" |
| Ricardian contract | Hash của văn bản đã ký là định danh ([Grigg](https://www.iang.org/papers/ricardian_contract.html)) | **Có** |

### 9.4 Tài liệu mật
- **DocSend:**
  - Watermark động cho PDF, PPT, Word.
  - Tự nhận "không bảo đảm được việc chụp màn hình" ([help](https://help.dropbox.com/share/dropbox-docsend-screenshot-protection)).
- **Box Shield:** không watermark được video, audio, 3D ([help](https://support.box.com/hc/en-us/articles/360044195253)).
- **Watermark ẩn:**
  - Audio: không scheme nào bền với mọi biến dạng ([arXiv 2503.19176](https://arxiv.org/abs/2503.19176)).
  - Ảnh: bị tấn công tái tạo ([WAVES](https://arxiv.org/abs/2401.08573)).
- **Lit Protocol:** đổi mạng liên tục ([spark](https://spark.litprotocol.com/v1-live/)). Không nên dùng cho luồng chính.

### 9.5 Ví và ẩn danh
- **Đã có nghiên cứu tái định danh:**
  - Gom cụm địa chỉ ([Meiklejohn et al. 2013](https://smeiklej.com/files/imc13.pdf)).
  - Tracker liên kết được ví khoảng 80% số lần sau 2 lần mua ([Goldfeder et al. 2018](https://petsymposium.org/popets/2018/popets-2018-0038.php)).
  - Ethereum lộ qua thói quen gas, giờ hoạt động, đồ thị giao dịch ([Béres et al. 2021](https://arxiv.org/abs/2005.14051)).
- **Hệ quả:** job ẩn danh nên dùng rail QR. Nếu client chọn ví thì phải cảnh báo.

## 10. Bảo mật tài liệu (phân hệ A, MVP theo bảng ưu tiên)

| Mức | Công chúng thấy gì | Freelancer thấy gì |
|---|---|---|
| Công khai | Toàn bộ (như hiện nay) | Toàn bộ; file cần đăng nhập |
| Ẩn danh | Nội dung job, không có tên và `client_id` | Như công chúng; danh tính lộ ở bước hợp đồng |
| Chỉ người được mời | Không thấy | Chỉ người được mời (mời từ kết quả AI Matching) |
| NDA | Tóm tắt | Mô tả chi tiết và file chỉ mở sau khi ký NDA, có thể kèm client duyệt từng người |

Kèm theo:
- Log mở/tải theo từng người, chỉ ghi thêm.
- Watermark PDF và ảnh.
- Nhãn "Mật".
- Link tải ngắn hạn. Đã có `no-store`; tải file vẫn phải đi qua job-service.

## 11. Phase cho spec B + C + D

| Phase | Nội dung | Đụng tới |
|---|---|---|
| P1 Hợp đồng | Chấp nhận proposal → nháp hợp đồng (phạm vi, giá VND, 1–5 milestone, lựa chọn quyền mục 5, bảo mật, portfolio, thành phần có sẵn) → hai bên xác nhận (mục 8.2) → hash được neo | job-service, web |
| P2 Escrow theo milestone | Đơn escrow cho từng milestone (trạng thái `FUNDED`; giá lấy từ projection hợp đồng thay vì từ offer); QR sandbox và Fuji; client lấy lại tiền khi quá hạn | escrow-service (mở lại ADR-004 U2), job-service |
| P3 Bàn giao | Phiên bản bàn giao có hash, dùng pipeline file của job; `CLAIM_WINDOW` khi giao; tự duyệt sau N ngày; tranh chấp qua M06 | job-service, escrow-service, dispute-service |
| P4 Hồ sơ quyền | Contract chứng nhận EIP-5192 (Fuji, có Slither), mint khi milestone cuối xong, vô hiệu khi hoàn tiền; ghi fingerprint gói bàn giao (mục 6); cờ portfolio | contracts, blockchain-service, asset-service, user-service |

## 12. Câu hỏi còn mở

1. Phân hệ A (job bảo mật, NDA) vào chung spec này, hay làm ngay sau?
2. Mỗi job một freelancer (C4)?
3. Client chưa có ví (ví nhúng ADR-007 chưa code) thì chứng nhận gửi đi đâu? Có hai cách:
   - Ghi bản ghi trên chain không có người giữ, client nhận về sau khi liên kết ví.
   - Làm ADR-007 trước.
4. Tự duyệt sau bao nhiêu ngày (Contra dùng 120 giờ)? Có dùng lại `claim_window_policy` của escrow không?
5. Mỗi milestone cho phép yêu cầu sửa tối đa bao nhiêu lần?
6. Có thêm phụ thuộc để watermark PDF và ảnh không? Theo CLAUDE.md phải hỏi trước.
