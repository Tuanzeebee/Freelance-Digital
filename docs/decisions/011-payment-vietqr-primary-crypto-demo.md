# ADR-011: Thanh toán — VietQR là kênh tiền thật, ví crypto chỉ chạy demo trên Fuji

- **Trạng thái:** Accepted (2026-10-16)
- **Người quyết định:** Tuan (owner)
- **Thay một phần:** [ADR-004](004-escrow-dual-rail.md) §1 và U1. ADR-004 coi hai rail ngang nhau; từ ADR này, chỉ `FIAT_QR` được nhận tiền thật.
- **Tham chiếu:**
  - [Kiểm chứng pháp lý thanh toán bằng tiền ví](../rules%20and%20regulations/) §6 mục 4
  - [ADR-010 §3.7](010-independent-login-privy-wallet.md): pháp lý escrow, mô hình A/B/C
  - [HANDOVER escrow](../../services/escrow-service/HANDOVER.md)

---

## 1. Bối cảnh

Ghi chú pháp lý trong repo kết luận ba điểm:

- Dùng tiền mã hoá để thanh toán bị cấm (NĐ 52/2024 Điều 8 khoản 6). Buyer trả AVAX để mua hàng bị phạt theo NĐ 340/2025 Điều 30 khoản 6 điểm d.
- Treasury của Prova giữ crypto hộ người dùng là dịch vụ tài sản mã hoá không có phép (NĐ 284 Điều 7 khoản 4 điểm a).
- Rail AVAX chỉ chấp nhận được khi chạy trên Fuji với token không có giá trị.

Chuyển khoản VND qua ngân hàng là phương tiện hợp pháp.

## 2. Quyết định

| # | Quyết định |
|---|---|
| D1 | **VietQR (`FIAT_QR`) là kênh duy nhất nhận tiền thật.** Người trả tiền quét mã VietQR bằng app ngân hàng: buyer khi mua asset, client khi nạp milestone job. Giá niêm yết và tính bằng VND. Mọi luồng thanh toán mới phải đi trọn được bằng QR. Ví chỉ là lựa chọn thêm. |
| D2 | **Rail ví (`ONCHAIN_WALLET`) giữ nguyên và vẫn tiếp tục làm, ở mức demo:** Fuji (chain 43113), AVAX testnet không có giá trị. Tính năng mới vẫn hỗ trợ rail ví khi có giá AVAX, ví dụ `amount_avax_wei` tuỳ chọn của đơn `job_milestone`. Mục đích là demo và luận văn. |
| D3 | **UI ghi rõ rail ví là demo,** ví dụ "Demo · AVAX Fuji, không có giá trị". Không quy đổi AVAX ra VND và không hiện tỉ giá. |
| D4 | **Môi trường có người dùng thật tắt rail ví** bằng cách để trống `PAYMENT_TREASURY_ADDRESS`. Khi đó escrow-service trả `400 RAIL_UNAVAILABLE` và `/health` báo `rail_wallet: disabled`. `PAYMENT_CHAIN_ID` luôn là `43113`. Môi trường demo hoặc staging được bật ví trên Fuji. |
| D5 | **Chỉ bật ví với tiền thật khi đủ cả ba điều kiện:** luật cho phép, hoặc Prova được cấp phép hay vào diện thí điểm; luật sư xác nhận; có một ADR mới thay ADR này. Chỉ đổi config thì chưa đủ. Mainnet, tỉ giá và payout AVAX thật đều chờ ADR đó. |

## 3. Không thay đổi

- State machine, ledger, event và API của M05 giữ nguyên cho cả hai rail. Không xoá code rail ví.
- **ADR này không quyết nơi tiền QR về.** Hiện tiền vào STK của Prova, tức mô hình C. Việc đó vẫn chờ làm lại escrow theo [ADR-010 §3.7](010-independent-login-privy-wallet.md). Phải có tư vấn pháp lý trước khi chạy tiền thật.
- Provider VietQR thật (SePay, Casso, PayOS…) vẫn chờ D1/D2 của ADR-004. Hiện webhook chỉ có provider `sandbox`.
- Những việc on-chain không chuyển giá trị giữa người dùng thì không bị ảnh hưởng: anchor Merkle, `AssetRegistry`, chứng nhận EIP-5192, ví nhúng Privy (ADR-010).
- Stake và Slash bằng AVAX (xem glossary trong CLAUDE.md) hiện chưa có code. Nếu làm thì cũng theo D2–D5.

## 4. Hệ quả

**Tích cực:** bản demo vẫn chạy đủ hai rail, và đường tiền thật chỉ còn VND qua ngân hàng.

**Đã làm trong code (2026-10-16):**
- `GET /orders/payment-methods` trả các `payment_method` mà deployment chấp nhận. `vietqr` luôn có; `avalanche_fuji_native` chỉ có khi đặt `PAYMENT_TREASURY_ADDRESS`. `CheckoutPanel.tsx` chỉ hiện lựa chọn ví khi endpoint này có nó, và coi lỗi hoặc đang tải là tắt.
- Rail ví trong checkout ghi "Ví Web3 — bản demo · AVAX thử nghiệm trên Fuji, không có giá trị thật" (D3).
- `config.Load` từ chối `PAYMENT_CHAIN_ID` ≠ 43113 khi `APP_ENV=production` (D4).

**Còn lệch D3 (ghi ở HANDOVER escrow §7):** form đặt giá của seller (`PriceFields` trong `marketplace/ui.tsx`, `AssetAssist.tsx`) tự quy đổi VND ↔ AVAX theo tỉ giá thật (`lib/rate.ts`). Danh sách asset (`Price`) hiện giá AVAX ngay dưới giá VND mà không có nhãn demo.
