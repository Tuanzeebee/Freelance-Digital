# Luồng B — Digital Asset Marketplace: mô hình quyền thương mại, sổ license, chặn bán trùng quyền

- **Ngày:** 15/10/2026, nhánh `feature/job-posting`
- **File cặp:** [Luồng A — Job Marketplace](Phan_tich_Luong_A_Job_Marketplace.md). Phần pháp lý chung (thanh toán, hợp đồng điện tử, dữ liệu cá nhân, NFT) nằm ở [Luồng A §8](Phan_tich_Luong_A_Job_Marketplace.md#8-căn-cứ-pháp-lý-việt-nam); file này chỉ ghi phần riêng của asset.
- **Đầu vào:**
  - Đề xuất "hệ thống phân loại quyền thương mại" của owner, gồm 4 mô hình và ví dụ EnglishFlow.
  - Đọc code M03, M05, M06 và `policy.py` của ai-service.
  - Research có nguồn về mô hình license và luật Việt Nam.
- **Lưu ý:**
  - Đây là nghiên cứu, **không phải tư vấn pháp lý**.
  - Số hiệu văn bản hợp nhất Luật SHTT **chưa khớp giữa hai nguồn**:
    - 67/VBHN-VPQH, theo luatvietnam.
    - 160/2026/VBHN-LQ-VPQH ngày 29/9/2026, Công báo số 540 (06/10/2026), bản PDF đọc toàn văn.
  - Cả hai bản đều đã gồm Luật 131/2025 (hiệu lực 1/4/2026), và nội dung các điều trích dưới đây giống nhau.
  - **CHƯA XÁC MINH** nghĩa là chưa đối chiếu được nguồn gốc.

---

## 0. Bài toán

Freelancer tự làm một sản phẩm (source code, template, sau này là thiết kế, nhạc) để **bán nhiều lần**. Đến lúc nào đó, có khách muốn **độc quyền**, hoặc muốn **mua đứt** và yêu cầu ngừng bán cho người khác.

Khác Luồng A ở ba chỗ:
- Quyền mặc định là **license không độc quyền**, freelancer giữ quyền sở hữu.
- Hợp đồng là **mẫu license theo gói**, không thương lượng theo từng job.
- Tiền về là giao ngay. Phần này **đã có** ở M05.

Hai luồng **không dùng chung loại chứng nhận**, chi tiết ở mục 5.

## 1. Kết luận

1. **Bốn mô hình thật ra là ba mô hình và một cờ.**
   - Ba mô hình: license không độc quyền, license độc quyền, chuyển nhượng (mua đứt).
   - White-label là **cờ trên một license**, áp được cho bất kỳ gói nào, không phải mô hình thứ tư.
   - Lý do pháp lý: rebrand đụng quyền đứng tên của tác giả. Quyền này không chuyển được, không cấp license được và được bảo hộ vô thời hạn (Điều 19 khoản 2, 45 khoản 2, 47 khoản 2, 27 khoản 1). Cấp lại cho bên thứ ba cũng cần chủ sở hữu đồng ý (Điều 47 khoản 4).
2. **Không được ghi "không giới hạn thời gian" cho license.**
   - Điều 47 khoản 1 định nghĩa chuyển quyền sử dụng là cho phép sử dụng **"có thời hạn"**.
   - Dùng thời hạn cụ thể (1 năm, 3 năm), hoặc "trong suốt thời hạn bảo hộ quyền tác giả (Điều 27)". Cách viết thứ hai cần luật sư duyệt: CHƯA XÁC MINH.
   - Muốn quyền vĩnh viễn thì phải dùng **chuyển nhượng**, không phải license.
3. **License độc quyền có căn cứ rõ.** NĐ 17/2023 Điều 21 cho phép chuyển quyền "**độc quyền hoặc cùng sử dụng** … theo các điều kiện về **thời gian, không gian, phạm vi sử dụng**". Tức là theo thời hạn, lãnh thổ và lĩnh vực, đúng như ví dụ EnglishFlow.
4. **License đã bán vẫn giữ hiệu lực** khi bán độc quyền hoặc bán đứt. BeatStars và Airbit làm vậy. Luật Việt Nam không tự bảo đảm điều này, nên hợp đồng độc quyền hoặc chuyển nhượng phải **liệt kê và giữ** các license đang có. Trước khi trả tiền, người mua phải thấy số lượng, phạm vi và thời hạn của các license đó.
5. **3/4 cơ chế owner đề xuất đã có trong code:**
   - Asset Registry on-chain.
   - Kiểm trùng khi đăng, có phân biệt chính chủ với khác chủ.
   - Báo cáo vi phạm kèm đóng băng asset (M06).

   Còn thiếu ba thứ: **sổ license** (License Registry), **luật xung đột quyền** và **hợp đồng license theo từng đơn**.
6. **Mua đứt dùng được `AssetRegistry.transfer` có sẵn.** Hàm này do seller tự ký, đúng nguyên tắc M03 #2. Sau khi chuyển, `policy.py` tự coi seller là "khác chủ": seller đăng lại bản y hệt thì `REJECT`, bản gần giống thì `PENDING_REVIEW`. Không cần sửa bảng chính sách, nhưng phải kiểm `owner_id` off-chain có được cập nhật theo không (câu hỏi 4).
7. **Ngoài Prova thì không chặn được.** Chỉ có bằng chứng, báo cáo và chế tài hợp đồng. Phát hiện bản sao trên marketplace khác là giai đoạn mở rộng.
8. **Phần mã nguồn mở và bên thứ ba không thuộc quyền seller.**
   - License của Prova chỉ phủ phần code của seller ("split licence", như Envato).
   - Phần copyleft không được bán độc quyền hay bán đứt.
   - Cần seller tự khai, kèm quét license. ScanCode là phụ thuộc mới nên phải hỏi trước.

## 2. Hiện trạng M03 / M05 / M06

| Mảnh | Đã có | Thiếu |
|---|---|---|
| Asset Registry (on-chain) | `AssetRegistry.sol`: `commit` (dấu thời gian ưu tiên), `register` (EIP-712, seller tự ký), `transfer`, `flagDispute/resolveDispute`, `verifyOwnership` kiểm ở frontend | Luồng mua đứt gọi `transfer` |
| Phiên bản và hash | `content_hash` (canonical), `fingerprintRoot` (winnowing), `version` là phiên bản nội dung (ADR-002), `NEW_VERSION` có lineage | — |
| Kiểm trùng khi đăng | `policy.py`: chính chủ trùng y hệt → `SELF_DUPLICATE`; khác chủ trùng y hệt → `REJECT`; chính chủ rất giống → `NEW_VERSION`; khác chủ rất giống → `PENDING_REVIEW`; mức trung bình hoặc cao → `REGISTER_FLAGGED`. Có boilerplate-aware | Chỉ cho code dạng zip; thiết kế và nhạc chưa có |
| Bán | `price_vnd` + `price_avax_wei`, `sale_status DRAFT/LISTED/PAUSED`, "license nhiều buyer" (ADR-003 Q2) | Loại quyền theo từng gói |
| Quyền của người mua | `entitlements(asset_id, account_id, order_id, asset_version, granted_at)`, tạo từ `payment.completed` | **Loại license, phạm vi, thời hạn, cờ, hash điều khoản, trạng thái** |
| Đơn và tiền | escrow-service: đơn asset, claim window, dispute, hash-chain, Merkle anchor, proof công khai. `OrderEvent.EvidenceHash` có sẵn chỗ gắn hash | Đơn "độc quyền / mua đứt" phải giữ chỗ và chặn đơn xung đột |
| Vi phạm | M06: báo cáo vi phạm, `asset_freezes` (gỡ khỏi sàn khi đang xét, không cho niêm yết lại) | — |
| Tải file | Link 5 phút, 3 lượt, `asset_download_audit` | — |

## 3. Mô hình quyền

| Mô hình | Tên theo luật | Seller còn gì | Người mua được gì | Ưu tiên (owner) |
|---|---|---|---|---|
| **License không độc quyền** (mặc định) | Chuyển quyền sử dụng, "cùng sử dụng" (Điều 47–48, NĐ 17 Điều 21) | Quyền sở hữu; vẫn bán cho người khác | Dùng theo gói, có thời hạn | **MVP**. Thực chất là hành vi hiện nay, chỉ còn thiếu tên gọi, điều khoản và sổ license |
| **Chuyển nhượng** (mua đứt) | Chuyển nhượng quyền tài sản (Điều 45–46) | Chỉ quyền nhân thân (đứng tên); **ngừng bán**; license đã bán vẫn giữ | Quyền tài sản, không giới hạn thời hạn license; được bán lại hoặc chuyển tiếp | **MVP** |
| **License độc quyền** | Chuyển quyền sử dụng "độc quyền" theo thời gian, không gian, phạm vi (NĐ 17 Điều 21) | Quyền sở hữu; không cấp quyền xung đột trong phạm vi độc quyền | Khai thác độc quyền trong phạm vi và thời hạn | Giai đoạn tiếp theo |
| *Cờ* `allow_rebrand` (white-label) | Thoả thuận bằng văn bản về sửa đổi (Điều 22 khoản 1 với phần mềm). Quyền đứng tên vẫn còn | — | Triển khai dưới thương hiệu riêng | Giai đoạn tiếp theo |
| *Cờ* `allow_sublicense` | Đồng ý của chủ sở hữu (Điều 47 khoản 4) | — | Cấp lại cho khách của mình | Giai đoạn tiếp theo |

**Luôn cấm ở mọi gói:** bán lại hoặc phân phối lại chính source code đó dưới dạng sản phẩm stock hay template (Envato clause 8; Unity §2.2.1.1).

**Thời hạn:** 1 năm / 3 năm / "trong suốt thời hạn bảo hộ". **Không** có lựa chọn "vĩnh viễn" cho license (mục 1.2).

**Giá:** VND. Ví dụ "20.000 USD" phải đổi ra VND theo [Luồng A §8.4](Phan_tich_Luong_A_Job_Marketplace.md#84-thanh-toán-bằng-usdcavax).

## 4. Ví dụ EnglishFlow chạy theo luật và hệ thống

**Tình huống:** đã bán 30 license không độc quyền. Một chuỗi trung tâm muốn độc quyền tại Việt Nam trong 3 năm.

| Câu hỏi của owner | Hệ thống kiểm bằng gì |
|---|---|
| 1. Freelancer có đủ quyền để cấp độc quyền không? | `AssetRegistry` owner = ví seller; asset `REGISTERED`, không bị đóng băng, chưa chuyển nhượng; không có thành phần copyleft (mục 7) |
| 2. License cũ còn hiệu lực không? | Sổ license: đếm các license `active` cùng phạm vi và thời hạn của chúng, rồi **hiện cho người mua trước khi trả tiền** |
| 3, 4. Phạm vi độc quyền? | Lưu `territory = VN`, `field = trung tâm tiếng Anh`, `term = 3 năm` trên license độc quyền |
| 5. Khách hiện tại có dùng tiếp được không? | **Có, luôn luôn.** Hợp đồng độc quyền ghi "chịu các license đã cấp theo danh sách đính kèm" |

**Khi đơn độc quyền được thanh toán, trong cùng một transaction:**
- Ghi license độc quyền.
- Gỡ asset khỏi sàn trong suốt thời hạn độc quyền. Bản v1 gỡ hẳn; bán license ngoài phạm vi để giai đoạn sau.
- Từ chối đơn xung đột tới sau.

**Nhãn trên UI:** "Độc quyền từ ngày X; 30 license trước đó vẫn hiệu lực".

## 5. Dữ liệu: bốn sổ, hai loại token khác nhau

| Sổ | Nội dung | Ở đâu | Trạng thái |
|---|---|---|---|
| **Asset Registry** | Định danh tài sản gốc, `content_hash`, `fingerprintRoot`, CID mã hoá, dấu thời gian | On-chain (`AssetRegistry`) | **Đã có** |
| **Ownership Record** | Chủ sở hữu hiện tại và lịch sử chuyển | On-chain: `owner` + sự kiện `AssetTransferred`. Off-chain: `owner_id` của asset | Có hàm `transfer`, chưa có luồng gọi |
| **License Registry** | Ai dùng được, theo quyền nào, phạm vi nào, đến khi nào | **Off-chain** (có dữ liệu cá nhân, phải xoá được). Hash điều khoản gắn vào `EvidenceHash` của sự kiện đơn escrow, nên được neo qua Merkle có sẵn | **Mới**, mở rộng từ `entitlements` |
| **Version Hashes** | Các phiên bản và lineage | Off-chain + `contentHash` on-chain | **Đã có** |

**License Registry (bảng `licenses`, thay `entitlements`):**
- `asset_id`, `asset_version`, `licensee_account_id`, `order_id`
- `kind` ∈ `non_exclusive | exclusive | assignment`
- `territory`, `field`, `term_start`, `term_end` (`term_end` NULL = suốt thời hạn bảo hộ)
- `allow_rebrand`, `allow_sublicense`
- `terms_version`, `terms_hash`
- `status` ∈ `active | expired | superseded | revoked`
- `granted_at`

**Hai loại token** (theo yêu cầu "không dùng chung một loại NFT"):
- **Chuyển nhượng:** dùng bản ghi `AssetRegistry`, **chuyển tiếp được** (người được chuyển nhượng có thể chuyển nhượng tiếp, luật không cấm).
- **License:** **không chuyển được**. Cấp lại cần chủ sở hữu đồng ý (Điều 47 khoản 4). Mặc định không có token; nếu cần, dùng chứng nhận EIP-5192 giống Luồng A, nhưng là một contract hoặc loại riêng.
- **Hồ sơ quyền của job (Luồng A):** soulbound, có thể vô hiệu, gắn với hợp đồng hai bên.

## 6. Luật xung đột quyền (kiểm trước khi đăng hoặc bán)

| Trạng thái quyền của asset | Bán license không độc quyền mới | Bán license độc quyền | Bán đứt | Seller đăng bản mới hoặc bản trùng |
|---|---|---|---|---|
| Chỉ có license không độc quyền | ✅ | ✅, các license cũ được giữ, có hiện cho người mua | ✅, các license cũ được giữ | `NEW_VERSION` / `SELF_DUPLICATE` như hiện nay |
| License độc quyền đang hiệu lực | ❌ (v1); sau này chỉ ngoài phạm vi | ❌ (trùng phạm vi) | ⚠️ kiểm thủ công; người mua chịu license độc quyền đó | Bản mới vẫn là của seller nhưng **không được niêm yết** trong phạm vi độc quyền |
| Đã chuyển nhượng | ❌ (seller không còn quyền) | ❌ | ❌ | **Khác chủ:** trùng y hệt → `REJECT`, rất giống → `PENDING_REVIEW` (`policy.py` có sẵn) |
| Đang đóng băng (vi phạm, tranh chấp) | ❌ | ❌ | ❌ | Theo M06 |
| Có thành phần copyleft | ✅ (giữ license gốc của thành phần) | ❌ cho phần copyleft | ❌ cho phần copyleft | — |

Đã đối chiếu code, có ba điểm phải xử lý khi thiết kế:
1. **Tranh nhau giữ chỗ.** Hai người cùng trả tiền mua độc quyền, hoặc một license thường được trả ngay sau khi độc quyền đã trả. Index của ADR-004 P9 chỉ chặn trùng theo (buyer, asset), không chặn được trường hợp này.
   - Đơn độc quyền hoặc mua đứt phải **giữ chỗ cấp asset** ngay khi tạo đơn.
   - Đơn xung đột tới sau bị từ chối. Nếu tiền đã về thì hoàn qua luồng refund P6 có sẵn.
2. **Kiểm ở hai tầng.** Ràng buộc DB và usecase trong asset-service là nơi quyết định. escrow-service chỉ đọc projection offer, nên cần thêm sự kiện "giữ chỗ / gỡ khỏi sàn".
3. **Phạm vi phát hiện.** Luật xung đột chặn được trên Prova. Ngoài Prova chỉ có báo cáo vi phạm (M06) và bằng chứng.

## 7. Thành phần bên thứ ba và mã nguồn mở

- **Tiền lệ:**
  - Envato dùng "split licence": phần GPL giữ GPL và phải kèm file GPL; thành phần bên thứ ba ghi ở trang mô tả.
  - Unity EULA §2.7: license mã nguồn mở được ưu tiên.
- **Đề xuất:**
  - **MVP:** seller khai danh sách thành phần khi đăng. Hệ thống đọc thêm trường `license` của manifest (`package.json`, `go.mod`, `requirements.txt`, `composer.json`) và thẻ `SPDX-License-Identifier`. Việc này viết bằng thư viện chuẩn, không thêm phụ thuộc.
  - **Giai đoạn sau:** ScanCode Toolkit (xuất SPDX). Đây là phụ thuộc mới, phải hỏi trước theo CLAUDE.md.
- **Quy tắc:**
  - Asset có thành phần copyleft (GPL, AGPL) thì không cho bán độc quyền hay bán đứt phần đó.
  - License của Prova chỉ phủ phần code của seller.

## 8. Căn cứ pháp lý riêng cho asset

Phần chung (thanh toán, hợp đồng điện tử, NDA, dữ liệu cá nhân, NFT) xem [Luồng A §8](Phan_tich_Luong_A_Job_Marketplace.md#8-căn-cứ-pháp-lý-việt-nam).

| Điểm | Nội dung | Hệ quả |
|---|---|---|
| Thời hạn license | Điều 47 khoản 1 (sửa bởi Luật 07/2022): "cho phép … sử dụng **có thời hạn** một, một số hoặc toàn bộ các quyền" | Không có license "vĩnh viễn". Thời hạn quyền tài sản là suốt đời tác giả + 50 năm; ảnh và mỹ thuật ứng dụng là 75 năm từ lần công bố đầu (Điều 27 khoản 2) |
| Độc quyền và không độc quyền | Chương quyền tác giả không có điều tương ứng Điều 143 (Điều 143 chỉ áp cho sở hữu công nghiệp). **NĐ 17/2023 Điều 21** (hợp nhất cùng NĐ 134/2026): "độc quyền hoặc cùng sử dụng … theo các điều kiện về thời gian, không gian, phạm vi sử dụng" ([chinhphu.vn PDF](https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/9/6154-vbhn-bvhttdl.signed.pdf)) | Căn cứ cho license độc quyền theo lãnh thổ, lĩnh vực, thời hạn |
| Cấp lại | Điều 47 khoản 4: chuyển quyền lại "nếu được sự đồng ý của chủ sở hữu" | `allow_sublicense` chính là sự đồng ý đó, phải ghi trong hợp đồng |
| White-label và quyền đứng tên | Quyền đứng tên (Điều 19 khoản 2) không chuyển, không cấp license (Điều 45 khoản 2, 47 khoản 2), bảo hộ vô thời hạn (Điều 27 khoản 1). Với phần mềm, Điều 22 khoản 1 cho tác giả và chủ sở hữu "thoả thuận bằng văn bản" về sửa đổi, nâng cấp | Rebrand cần thoả thuận riêng. Tác giả có được cam kết không đòi đứng tên hay không: CHƯA XÁC MINH |
| Chuyển nhượng khi đã có license | Không thấy điều nào trong Luật SHTT hay NĐ 17 nói license cũ ràng buộc chủ mới. Việc thực hiện hợp đồng theo BLDS (Điều 46 khoản 2, 48 khoản 2). License có tự còn hiệu lực theo luật không: CHƯA XÁC MINH | Hợp đồng chuyển nhượng **phải liệt kê và giữ** các license đang có |
| Phần mềm | Điều 14 khoản 1 điểm m, Điều 22 khoản 1: chương trình máy tính được bảo hộ như tác phẩm văn học, dù là mã nguồn hay mã máy. Người dùng hợp pháp được tạo một bản sao dự phòng (với SaaS thì theo điều khoản sử dụng, Luật 131/2025). NĐ 17 Điều 12: được sửa lỗi; quyền cho thuê thuộc chủ sở hữu | Điều khoản license phần mềm phải nói rõ SaaS và số bản cài |
| Nội dung hợp đồng | Điều 46 khoản 1, 48 khoản 1: tên và địa chỉ đầy đủ, phạm vi, giá, quyền và nghĩa vụ | Mỗi đơn sinh một văn bản license hoặc chuyển nhượng; hash của nó được neo |

## 9. Tiền lệ

| Nền tảng | Gói | Điểm đáng học |
|---|---|---|
| Envato Market | Regular: người dùng cuối không trả tiền. Extended: người dùng cuối trả tiền. Cả hai đều không độc quyền, cho **một** end product ([regular](https://themeforest.net/licenses/regular), [extended](https://codecanyon.net/licenses/extended), lấy từ snippet) | Cấm bán lại item dưới dạng stock/template (clause 8). "Exclusive author" là độc quyền **với sàn**, không phải với người mua |
| Unity Asset Store | "Licensed, not sold"; Standard và Extension (2 máy mỗi seat); Multi Entity mở rộng cho công ty con và nhà thầu ([EULA](https://unity.com/legal/as-terms)) | Asset không được là "phần chính" của sản phẩm; mã nguồn mở được ưu tiên (§2.7) |
| Adobe Stock | Standard ≤ 500.000 bản; Extended bỏ trần và cho làm hàng để bán ([terms](https://stock.adobe.com/license-terms)) | Phân gói theo quy mô sử dụng |
| Creative Market | Personal / Commercial (≤ 5.000) / Extended (≤ 250.000) ([licenses](https://creativemarket.com/licenses)) | — |
| Figma Community | Bản miễn phí dùng CC BY 4.0; bản trả phí tối đa 5 editor, cấm bán lại ([help](https://help.figma.com/hc/en-us/articles/360042296374-Figma-Community-copyright-and-licensing)) | — |
| **BeatStars / Airbit** | Bán exclusive thì **tự gỡ beat khỏi sàn**; người mua lease trước đó **vẫn giữ quyền** ([Airbit](https://airbit.kayako.com/article/192-can-other-people-buy-use-the-beat-i-ve-just-bought); BeatStars help, snippet) | **Mô hình gần nhất với EnglishFlow.** Chưa thấy quy định chính thức về việc báo cho người mua exclusive, Prova nên tự bắt buộc |
| Getty (rights-managed, đã ngừng 2019) | Độc quyền theo ngành và thời gian; ảnh vẫn bán được cho mục đích không cạnh tranh ([FAQ](https://www.gettyimages.com/faq/licensing), snippet) | Mô hình cho giai đoạn "bán ngoài phạm vi độc quyền" |
| Flippa | Bán app kèm codebase, chuyển IP cùng quyền với bên thứ ba ([help](https://support.flippa.com/hc/en-us/articles/8808234922511), snippet) | Mua đứt là bán cả gói |

## 10. Đối chiếu bảng ưu tiên của owner

| Tính năng | Owner xếp | Hiện trạng | Ghi chú |
|---|---|---|---|
| License không độc quyền | MVP | Có (bán nhiều buyer), thiếu điều khoản và sổ license | Đổi `entitlements` thành `licenses` |
| Chuyển nhượng | MVP | Có `transfer` on-chain, chưa có luồng | Gỡ khỏi sàn, giữ license cũ, chuyển `owner_id` |
| NDA và tài liệu riêng | MVP | Thuộc [Luồng A §10](Phan_tich_Luong_A_Job_Marketplace.md#10-bảo-mật-tài-liệu-phân-hệ-a-mvp-theo-bảng-ưu-tiên) | — |
| Escrow và bằng chứng | MVP | **Có** cho asset (M05) | Thêm giữ chỗ cho đơn độc quyền hoặc mua đứt |
| Asset Registry và hash phiên bản | MVP | **Có** | — |
| License độc quyền | Tiếp theo | — | NĐ 17 Điều 21 |
| White-label, cấp lại | Tiếp theo | — | Làm dạng cờ, không phải mô hình riêng |
| Phát hiện sao chép giữa các marketplace | Mở rộng | Chỉ trong Prova (M03) | Đúng với `scope-decision.md` |

## 11. Phase đề xuất cho Luồng B

| Phase | Nội dung |
|---|---|
| P1 Sổ license | Bảng `licenses` thay `entitlements`. Mỗi gói có văn bản license riêng (thời hạn theo mục 3) và `terms_hash` gắn vào sự kiện đơn. Trang asset hiện rõ quyền người mua nhận được trước khi trả tiền |
| P2 Mua đứt | Offer `assignment` có giữ chỗ cấp asset; khi tiền về thì gỡ khỏi sàn và giữ license cũ (hiện danh sách cho người mua); seller ký `AssetRegistry.transfer` tới ví người mua; cập nhật `owner_id` để `policy.py` coi seller là "khác chủ" |
| P3 License độc quyền | `territory / field / term`, luật xung đột ở mục 6, v1 gỡ hẳn khỏi sàn trong thời hạn độc quyền |
| P4 Cờ và thành phần | `allow_rebrand`, `allow_sublicense`; khai thành phần và đọc license trong manifest; sau đó cân nhắc ScanCode |

## 12. Câu hỏi còn mở

1. Thứ tự giữa hai luồng: làm Luồng A (B + C + D đã chọn) trước rồi mới tới Luồng B, hay làm song song?
2. Mua đứt khi người mua chưa có ví: `AssetRegistry.transfer` cần địa chỉ ví (ví nhúng ADR-007 chưa code). Cũng là câu hỏi 3 của Luồng A.
3. License độc quyền v1: gỡ hẳn khỏi sàn (đề xuất), hay bán tiếp license ngoài phạm vi ngay từ đầu?
4. Khi thiết kế, cần kiểm asset-service truyền `same_owner` cho ai-service theo `owner_id` off-chain hay theo owner on-chain, để chắc mua đứt xong thì seller bị coi là "khác chủ".
5. Mở rộng kiểm trùng sang thiết kế, nhạc: giữ ngoài phạm vi theo `scope-decision.md`, hay đưa vào?
