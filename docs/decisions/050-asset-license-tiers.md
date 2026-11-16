# ADR-050: Nhiều giấy phép cho một tài sản, mã giấy phép và trang xác minh

- **Status:** Accepted (16/11/2026, owner duyệt kèm bổ sung D3 khai báo giấy phép cũ, D7.1 điều khoản đầy đủ)
- **Context:** ADR-003 (Asset Management), ADR-004 / ADR-011 (escrow, VietQR là tiền thật, AVAX chỉ demo), ADR-047 (giỏ hàng)

## Context

Hiện mỗi tài sản có đúng một giấy phép (`assets.license` là `personal`, `commercial` hoặc `extended`) và một giá (`price_vnd`, `price_avax_wei`), bán không giới hạn số lượng. Người mua chỉ thấy một dòng mô tả và không có gì để chứng minh mình được dùng tài sản cho mục đích thương mại.

Owner chốt mô hình: **một tài sản có nhiều lựa chọn giấy phép, mỗi lần mua cấp đúng một giấy phép** (One Asset → Multiple License Options → One License per Purchase).

## Decision

### D1. Quy tắc

| Thành phần | Quy tắc |
|---|---|
| Một tài sản | Có tối đa 3 loại giấy phép: `personal`, `commercial`, `extended` |
| Người bán | Bật hoặc tắt từng loại. Mỗi loại có giá VND riêng (và giá AVAX demo riêng). Phải bật ít nhất 1 loại |
| Người mua | Chọn đúng 1 loại. Quyền không cộng dồn |
| Một đơn hàng | Cấp một giấy phép |
| Một mã giấy phép | Gắn với một giao dịch cấp phép, tức một đơn đã trả tiền |
| Mua lại | Được phép, ví dụ mua thêm Commercial cho sản phẩm cuối thứ hai |
| Nâng cấp | Chưa làm (xem phần Chưa làm) |

### D2. Phạm vi từng loại

| | Cá nhân | Thương mại | Mở rộng |
|---|---|---|---|
| Số lượng bán | Không giới hạn | Không giới hạn | 1–10 suất, người bán đặt |
| Dùng thương mại | ✗ | ✓, 1 sản phẩm cuối cho mỗi giấy phép | ✓, nhiều sản phẩm cuối |
| Làm cho khách hàng | ✗ | ✓ | ✓ |
| Bán lại sản phẩm cuối | ✗ | ✗ | ✓ |
| Bán lại hoặc chia sẻ file gốc | ✗ | ✗ | ✗ |
| Tên dự án khi mua | Không | Bắt buộc | Không bắt buộc |
| Ghi nguồn | Không | Người bán chọn bắt buộc hay không | Không |

Mở rộng là quyền rộng nhất **trong phạm vi giấy phép**, không phải quyền tuyệt đối: người mua vẫn không được bán lại hay chia sẻ file gốc, và không được vi phạm quyền của bên thứ ba. Điều khoản có phiên bản (`terms_version`, bắt đầu là `2026-11`); chứng nhận ghi phiên bản đã áp dụng lúc mua. Nội dung điều khoản cần người hiểu luật sở hữu trí tuệ duyệt trước khi bán thật.

### D3. Nhãn theo số suất của gói Mở rộng

| Số suất | Nhãn |
|---|---|
| 1 | Độc quyền |
| 2–3 | Rất khan hiếm |
| 4–5 | Giới hạn |
| 6–10 | Số lượng giới hạn |

- Số suất chỉ được **giảm**, không giảm xuống dưới số suất đã bán. Sau lần bán đầu tiên thì không được tăng, để giữ đúng lời hứa khan hiếm với người đã mua.
- **Nhiều suất (2–10):** mỗi lần bán chỉ trừ số suất còn lại, không khoá gói Cá nhân hay Thương mại. Hết suất thì gói Mở rộng hiện "Đã bán hết", các gói khác vẫn bán bình thường.
- **Độc quyền (1 suất, owner chốt 16/11):** bán xong suất duy nhất thì tài sản **ngừng bán mọi giấy phép**.
  - Trong cùng transaction cấp phép, offer bị đóng toàn bộ: escrow từ chối mọi đơn mới của tài sản đó, kể cả đơn Cá nhân hay Thương mại đang `AWAITING_PAYMENT`. Đơn đang chờ đó bị huỷ, và tiền đến muộn đi theo luồng hoàn tiền sẵn có.
  - asset-service chuyển tài sản sang `PAUSED` với lý do `EXCLUSIVE_SOLD` và **không cho bán lại**.
  - **Không hồi tố:** giấy phép Cá nhân hoặc Thương mại đã cấp trước đó vẫn còn hiệu lực. Chứng nhận độc quyền ghi "Độc quyền kể từ <ngày cấp>" và liệt kê số giấy phép còn hiệu lực đã cấp trước ngày đó (chỉ số lượng và loại, không có danh tính), để người mua độc quyền biết họ nhận được gì.
  - Hoàn tiền đơn độc quyền thì mở lại việc bán, vì asset-service nhận `escrow.refunded` và gỡ `EXCLUSIVE_SOLD`.
- **Khai báo giấy phép cũ (owner bổ sung 16/11):** muốn bật gói Độc quyền, người bán phải khai báo tài sản này đã từng được cấp phép ở ngoài Prova hay chưa.
  - Người bán chọn "chưa từng", hoặc chọn "đã từng" kèm mô tả ngắn (nơi cấp, loại giấy phép, còn hiệu lực hay không; tối đa 500 ký tự). Khai báo này được lưu kèm thời điểm (`prior_licenses_declared_at`, `prior_licenses_note`).
  - Giấy phép đã cấp trên Prova thì hệ thống tự đếm, người bán không cần khai.
  - Chứng nhận độc quyền và modal của người mua hiện cả hai nguồn: "Đã cấp trước trên Prova: 2 Cá nhân, 1 Thương mại" và "Người bán khai báo ngoài Prova: …".
  - Khai báo đã có người mua độc quyền thì bị khoá, không sửa được nữa.

### D4. Dữ liệu

- **asset-service** là nơi sở hữu cấu hình giấy phép: bảng `asset_licenses (asset_id, tier, price_vnd, price_avax_wei, slots, attribution_required, prior_licenses, prior_licenses_note, warranty_at)` (migration 0013), khoá `(asset_id, tier)`. Có dòng nghĩa là gói đang bật; tắt một gói là gửi bộ giấy phép không có gói đó.
  - View `asset_rows` có thêm cột `licenses` (JSON gom từ bảng), nên mọi chỗ đọc tài sản (chi tiết, duyệt, giỏ hàng, worker) đều có danh sách giấy phép mà không cần thêm truy vấn.
  - **Không backfill (P1):** tài sản chưa có dòng nào vẫn bán đúng một giấy phép từ cột cũ (`license` + giá), qua `EffectiveLicenses`. PATCH kiểu cũ (`license` / `price_*`) chỉ còn dùng được cho tài sản như vậy; tài sản đã có dòng thì bị từ chối (400, field `licenses`). Giấy phép cũ không có `warranty_at` và gói Mở rộng cũ không giới hạn suất.
  - `PATCH {licenses: [...], rights_warranty: true}` thay toàn bộ bộ giấy phép trong cùng transaction với ETag.
  - `assets.price_vnd` và `assets.price_avax_wei` vẫn giữ, nay mang nghĩa **"giá từ"**: giá thấp nhất trong các gói đang bật, cập nhật trong cùng transaction. Nhờ đó browse, sort, cursor, Meilisearch và cache không phải đổi. `assets.license` vẫn giữ cho tương thích và trỏ vào gói rẻ nhất.
  - Payload của `asset.listed` và `asset.price_changed` có thêm `licenses: [...]`.
- **escrow-service** là nơi giữ số suất, vì escrow sở hữu đơn hàng:
  - Projection `escrow.offer_licenses`.
  - `escrow.orders` có thêm `license_tier`, `project_name`, `terms_version`.
  - `POST /orders {asset_id, license, payment_method, project_name?}`.
  - Kiểm suất của gói Mở rộng chạy trong transaction tạo đơn, có khoá dòng `offer_licenses`. Suất được tính từ các đơn ở trạng thái `AWAITING_PAYMENT` (chưa hết hạn), `CLAIM_WINDOW`, `DISPUTED`, `COMPLETED` và `REFUND_PENDING`. Đơn `EXPIRED`, `CANCELLED` hoặc `REFUNDED` trả lại suất. Tiền đến muộn khi đã hết suất đi theo luồng "tiền muộn" sẵn có.
  - API công khai `GET /offers/:asset_id/licenses` trả số suất còn lại.
- **Giỏ hàng (ADR-047):** `cart_items` có thêm `license`; giỏ vẫn không lưu giá. Mỗi tài sản một dòng; thêm lại với gói khác thì đổi gói của dòng đó, kể cả khi giỏ đã đầy. Gói không còn bán thì dòng đó hiện `LICENSE_UNAVAILABLE`.

### D5. Mã giấy phép và xác minh

- Khi nhận `payment.completed`, asset-service cấp giấy phép trong cùng transaction với entitlement. Bảng `licenses` gồm `code`, `order_id UNIQUE`, `asset_id`, `asset_version`, `content_hash`, `buyer_id`, `tier`, `project_name`, `terms_version`, `issued_at` và `revoked_at`. Payload `payment.completed` có thêm `license_tier`, `project_name` và `terms_version`; các trường này là tuỳ chọn, để đơn cũ vẫn chạy.
- Mã có dạng `PRV-XXXX-XXXX-C`: 8 ký tự Crockford base32 ngẫu nhiên (40 bit) cộng một ký tự kiểm, theo cùng cách với `ordercode.go`.
- `escrow.refunded` với `revokes_purchase=true` đặt `revoked_at` cho cả entitlement lẫn giấy phép.
- `GET /licenses/:code` là API công khai, có rate limit ở gateway. **Không trả bất cứ thông tin nào về người mua** (owner chốt 16/11), chỉ trả:
  - mã giấy phép, tên tài sản, loại giấy phép;
  - tên dự án, ngày cấp, trạng thái (`ACTIVE` / `REVOKED`);
  - có bắt buộc ghi nguồn hay không, và dòng ghi nguồn;
  - với gói Độc quyền: "Độc quyền kể từ <ngày>";
  - `content_hash` và mã giao dịch on-chain của tài sản.

  Mã không tồn tại thì trả 404 như mọi mã sai, để không dò được mã nào có thật.
- Trang `/verify?code=…` theo mẫu của owner: tiêu đề "Prova License Verification", huy hiệu "Giấy phép hợp lệ", bảng thông tin, và dòng "Thông tin người mua được bảo mật. Trang này chỉ xác minh quyền sử dụng đã được cấp."
- Trang xác minh trên web là `/verify` (route App Router riêng, vì cần URL công khai độc lập). Chứng nhận PDF là trang in (CSS `@media print` + `window.print()`), không thêm dependency.

### D6. Giao diện

- **Người bán:** mỗi gói là một hàng có công tắc, giá riêng và nút mở modal. Modal hiện danh sách được/không được, thiết lập (ghi nguồn cho Thương mại, số suất kèm nhãn D3 cho Mở rộng) và nút "Áp dụng". Gợi ý giá AI áp cho gói Cá nhân.
- **Người mua:** trang chi tiết có bộ chọn 3 gói, mỗi gói có giá, huy hiệu suất và nút "Xem điều khoản" mở modal. Checkout hỏi tên dự án khi gói yêu cầu. "Đơn của tôi" có mã giấy phép, nút sao chép và nút tải chứng nhận.
- Mobile đang dùng dữ liệu preview nên chưa thuộc phạm vi ADR này.

### D7. Biện pháp pháp lý (đánh giá sơ bộ 16/11, chưa phải ý kiến luật sư)

1. **Hợp đồng sử dụng quyền tác giả** (Luật SHTT Điều 47–48) được giao kết bằng thông điệp dữ liệu (Luật Giao dịch điện tử 2023). Người mua phải tick "Tôi đồng ý điều khoản giấy phép <loại> phiên bản <terms_version>" trước khi tạo đơn. Đơn lưu `terms_version` và `terms_accepted_at`; chứng nhận in toàn văn điều khoản của phiên bản đó. Điều khoản của mỗi gói phải ghi đủ (owner bổ sung 16/11):
   - **Các bên:**
     - Bên cấp phép là người bán: tên hiển thị, mã tài khoản, và họ tên pháp lý nếu đã KYC.
     - Bên nhận phép là người mua: tên hiển thị, mã tài khoản, email.
     - Prova là sàn trung gian, **không phải một bên** của giấy phép.
     - Thông tin các bên chỉ có trong chứng nhận riêng của người mua và của người bán, không bao giờ có trên `/verify`.
   - **Đối tượng:** tên tài sản, phiên bản nội dung (`asset_version`) và `content_hash`.
   - **Phạm vi:** quyền theo bảng D2. Lãnh thổ mặc định là toàn cầu. Hình thức khai thác liệt kê theo từng gói. Giấy phép không được chuyển nhượng cho người khác, trừ quyền dùng trong sản phẩm cuối giao cho khách hàng (Thương mại, Mở rộng).
   - **Thời hạn:** vô thời hạn kể từ ngày cấp. Giấy phép chỉ chấm dứt khi đơn được hoàn tiền, hoặc khi có quyết định vi phạm của Module 06. Độc quyền có hiệu lực từ ngày cấp, không hồi tố.
   - **Giá và phương thức thanh toán**, mã đơn, và luật áp dụng là pháp luật Việt Nam.
   - Văn bản đầu tiên của điều khoản là **bản nháp**, phải có luật sư sở hữu trí tuệ duyệt trước khi thương mại hoá. Đổi điều khoản thì tạo `terms_version` mới; giấy phép đã cấp giữ phiên bản cũ.
2. **Người bán cam kết có quyền cấp phép:** họ là tác giả hoặc chủ sở hữu, hoặc được phép cấp lại. Với gói Độc quyền, người bán cam kết thêm là chưa và sẽ không cấp quyền khai thác tài sản này ở nơi khác. Cam kết được lưu kèm thời điểm (`seller_warranty_at`) lúc bật giấy phép. Luật TMĐT 122/2025 (hiệu lực 01/7/2026) đặt nghĩa vụ ngăn hàng xâm phạm SHTT lên sàn; phần Similarity và báo cáo vi phạm (Module 06) đã có sẵn.
3. **NFT và bản ghi on-chain** chỉ là bằng chứng nội dung đã được đăng ký vào một thời điểm. Đó không phải giấy chứng nhận quyền tác giả, và không phải việc chuyển quyền. Chứng nhận và giao diện không được dùng chữ "sở hữu bản quyền".
4. **Dữ liệu cá nhân** (Luật BVDLCN 91/2025): trang xác minh không có thông tin người mua. Tên dự án sẽ hiện công khai, nên ô nhập phải ghi rõ điều đó và gợi ý dùng tên chung nếu dự án còn bảo mật.
5. **AVAX** giữ đúng ADR-011: giá AVAX của từng gói chỉ là demo trên Fuji, có nhãn demo, tắt ở môi trường có người dùng thật.
6. Mô hình dòng tiền escrow (NĐ 52/2024) và khấu trừ thuế thay (NĐ 117): ADR này không đổi luồng tiền, nhưng cả hai **phải được rà soát riêng trước khi thương mại hoá**.

## Kế hoạch (mỗi phase dừng lại chờ owner duyệt)

| Phase | Nội dung | Kiểm chứng |
|---|---|---|
| P1 | asset-service: migration `asset_licenses` + backfill, validate D1–D3, cam kết của người bán (D7.2), khai báo giấy phép cũ (D3), create/PATCH, "giá từ", payload event, `cart_items.license` | unit ≥ 80%, integration repo |
| P2 | escrow-service: `offer_licenses`, cột mới trên orders (kể cả `terms_accepted_at`), kiểm suất trong transaction, đóng offer khi bán độc quyền, `GET /offers/:id/licenses`, payload `payment.completed` | unit + test tranh suất cuối + test độc quyền chặn đơn đang chờ, `e2e_escrow.py` |
| P3 | asset-service: bảng `licenses`, cấp và thu hồi mã, `GET /licenses/:code`, route và rate limit ở gateway, openapi. Thêm các quy tắc cần số giấy phép đã cấp: suất chỉ giảm và không giảm dưới số đã bán, khoá khai báo sau khi bán độc quyền, `EXCLUSIVE_SOLD`; giỏ chỉ chặn OWNED khi mua lại là vô nghĩa | unit + E2E mới `e2e_licenses.py` |
| P4 | web: modal và giá của người bán, bộ chọn và modal của người mua, checkout, giỏ, đơn của tôi, `/verify`, trang in chứng nhận | vitest + Playwright luồng mua |
| P5 | Hồi quy E2E toàn bộ, HANDOVER asset + escrow, `graphify update .` | toàn bộ xanh |

### Kết quả (16/11/2026, nhánh `feature/asset-licenses`, chờ owner duyệt)

| Phase | Commit | Kiểm chứng đã chạy |
|---|---|---|
| P1 | `268d0fb4` | unit + integration asset-service (trong docker) xanh. Không backfill: tài sản cũ bán qua `EffectiveLicenses` (D4) |
| P2 | `16a88d37` | integration escrow 9/9 (tranh suất cuối, độc quyền huỷ đơn chờ, hoàn tiền `license_unavailable`) |
| P3 | `0debb088` | unit + integration asset-service xanh |
| P4 | `a8199035` | vitest 1644/1644, typecheck, lint 0 lỗi. Playwright luồng mua: `uat_web_licenses.cjs` 21/21 (tài khoản thật, Chromium thật: chọn gói, điều khoản, tên dự án, QR, trả, mã trong Đơn hàng của tôi, chứng nhận + in, `/verify` không lộ người mua, người bán thấy cùng mã) |
| P5 | (commit này) | `e2e_licenses.py` 29/29 (chạy 3 lần), `e2e_cart.py` 23/23, `e2e_p5.py` 31/31 trên stack p3e2e. `e2e_escrow.py` 86/86 (sau khi dọn 202 payout SCHEDULED tồn trong DB E2E: `/admin/payouts` là hàng đợi cũ-trước giới hạn 200, payout mới bị đẩy khỏi trang). UI xem trên trình duyệt thật: `/verify?code=` với dữ liệu E2E, modal người bán, bộ chọn và điều khoản người mua, chứng nhận cả chế độ in (qua trang preview tạm, vì đăng nhập Privy cần email thật) |

## Consequences

- Người bán định giá theo mức quyền, người mua có bằng chứng xác minh được bởi bên thứ ba.
- Giá trên thẻ tài sản là "giá từ"; giá thật chỉ chốt khi chọn gói.
- Hai service cùng chạm vào giấy phép: asset-service giữ cấu hình và mã, escrow giữ suất. Lệch nhau trong thời gian ngắn giữa hai bên là chấp nhận được, vì escrow luôn kiểm lại suất lúc tạo đơn.
- **Chưa làm:** nâng cấp gói (trả phần chênh lệch), giấy phép trên mobile, điều khoản theo mẫu riêng của người bán, ngôn ngữ chứng nhận ngoài vi/en.
