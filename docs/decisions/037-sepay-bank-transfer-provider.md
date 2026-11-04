# ADR-037: Provider SePay nhận webhook chuyển khoản ngân hàng (chỉ Test mode)

> Đổi số từ ADR-034 ngày 04/11/2026: số 034 trên `main` là [ADR chat](034-chat-context-attachments-calls.md); 035 là ảnh, 036 dành cho admin.

**ADR này không cho phép nhận tiền thật và không thay thế ADR-011.** Điều kiện ADR-011 §3 giữ nguyên: phải có tư vấn pháp lý trước khi chạy tiền thật; bật tiền thật cần một ADR mới.

- **Trạng thái:** Proposed (2026-11-02)
- **Người quyết định:** Tuan (owner). Các quyết định D1–D16 do owner chốt qua 3 vòng review ngày 29/10/2026; D1, D2', D14 chốt theo bằng chứng Test mode ngày 02/11/2026.
- **Bổ sung cho:** [ADR-004](004-escrow-dual-rail.md) P10 (provider thật chờ implementation thứ hai) và [ADR-011](011-payment-vietqr-primary-crypto-demo.md) §3 (provider VietQR thật vẫn chờ). Không thay đổi quyết định nào của hai ADR đó.
- **Tham chiếu:**
  - Kế hoạch: [2026-10-29-thanh-toan-vietqr-sepay.md](../superpowers/plans/2026-10-29-thanh-toan-vietqr-sepay.md)
  - Bằng chứng: [2026-11-02-sepay-test-mode-evidence.md](../backlog/2026-11-02-sepay-test-mode-evidence.md)
  - [HANDOVER escrow](../../services/escrow-service/HANDOVER.md), [RUNBOOK escrow](../../services/escrow-service/RUNBOOK.md)
  - SePay: [xác thực](https://developer.sepay.vn/en/sepay-webhooks/xac-thuc), [bảo mật](https://developer.sepay.vn/en/sepay-webhooks/bao-mat), [xử lý lỗi/retry](https://developer.sepay.vn/en/sepay-webhooks/xu-ly-loi), [Test mode và Live](https://developer.sepay.vn/en/sepay-webhooks/test-mode/so-sanh-voi-live), [đối soát](https://developer.sepay.vn/en/sepay-webhooks/doi-soat-giao-dich)

---

## 1. Bối cảnh

Luồng mua của M05 đã đi trọn từ QR tới quyền tải, nhưng chỉ có provider `sandbox`: đơn chỉ được trả nhờ `POST /dev/simulate-payment`. Thiếu một provider thật báo tiền vào STK. Owner chọn **SePay**. ADR này ghi cách nối SePay vào `Fund()` hiện có, và phạm vi được phép dùng: **chỉ Test mode** (tài khoản ảo, không tiền thật).

Merge code hay chạy SePay Test mode không làm thay đổi gì về pháp lý. Tiền QR vẫn về STK của Prova (mô hình C, [ADR-010 §3.7](010-independent-login-privy-wallet.md)); NĐ 52/2024 và các nghĩa vụ liên quan vẫn chờ luật sư kết luận.

**Điều SePay xác nhận trong tài liệu [Docs]:** chữ ký `sha256={hex}` = HMAC-SHA256(secret, `{X-SePay-Timestamp}.{raw_body}`), khuyến nghị lệch ±5 phút; retry 8 lần gửi (1-1-2-3-5-8-13 phút, ~33 phút), item quá 5 giờ không còn xử lý; thành công = HTTP 200/201 + JSON `success: true` trong 30 s; `id` (integer) giữ nguyên qua retry/replay; `transferType` `in`/`out`; `transactionDate` giờ Việt Nam; không có STK người gửi; tiền ra chỉ gửi khi chọn Money out/Both và chỉ một số ngân hàng.

## 2. Quyết định (trạng thái 02/11/2026)

| # | Nội dung | Trạng thái |
|---|---|---|
| D1 | HMAC-SHA256 trên raw body, chuỗi ký `{timestamp}.{raw_body}`, header `X-SePay-Signature: sha256=<hex>` + `X-SePay-Timestamp`, so sánh `hmac.Equal`. Chỉ nhận HMAC. Secret Test và Live tách riêng; Live nằm trong Vault | **Xác nhận bằng E1:** chữ ký thật khớp mọi lần. Đã code (`internal/provider/sepay.go`) |
| D2' | Từ chối khi \|now − `X-SePay-Timestamp`\| > 300 s | **Chốt theo E1:** mỗi lần retry được ký lại (timestamp và chữ ký mới; body và `id` giữ nguyên), độ lệch lúc nhận 2–4 s. Đã code |
| D3 | Kiểm chữ ký trước; sau đó `transferType != "in"` hoặc `accountNumber` khác STK nhận → 200 ignored, không ghi gì. Cấu hình SePay chỉ "Money in" | Đã chốt, đã code |
| D4 | Mã đơn lấy từ `content` bằng `FindOrderCodes`; tắt Skip-without-code; giao dịch không khớp vào `unmatched`. Rủi ro dùng chung STK ghi ở RUNBOOK | Đã chốt |
| D5 | `transactionDate` parse theo `FixedZone("ICT", 7*3600)` → UTC | Đã chốt, đã code |
| D6 | Hoàn tiền về đúng nguồn (tra theo SePay `id` / `referenceCode`), không lấy STK người yêu cầu đưa làm căn cứ duy nhất, có audit | Đã chốt; thực hiện qua S1 + S2 (chưa code) |
| D7 | Handler `switch` theo tên provider, không tách interface | Đã chốt, đã code |
| D8 | Webhook `sandbox` chỉ bật khi `APP_ENV` ∈ {`development`, `test`}; còn lại 404. Bỏ luật bắt buộc `SANDBOX_WEBHOOK_SECRET` ở production. **Mở rộng:** `POST /dev/simulate-payment` (DevRoutes) cũng chỉ development/test, cùng allow-list (commit e1dbb3e) | Đã chốt, đã code |
| D9 | `SEPAY_WEBHOOK_SECRET` khác rỗng mà `VIETQR_ACCOUNT_NO` không được đặt tường minh → không khởi động (ở mọi môi trường). Production + SePay bật mà `VIETQR_ACCOUNT_NO = 0000000000` hoặc `VIETQR_ACCOUNT_NAME = FDASMART SANDBOX` → không khởi động | Đã chốt, đã code |
| D10 | Không lọc IP trong app; allowlist IP SePay trên Cloudflare WAF là điều kiện production; người phụ trách vận hành production giữ danh sách | Đã chốt; quy trình ở RUNBOOK |
| D11 | ADR này (Proposed) tuyên bố không cho phép tiền thật, không thay thế ADR-011 | Đã chốt |
| D12 | Chỉ thêm `provider_ref` (= `referenceCode`); không lưu toàn bộ payload. Sau E7, `provider_ref` là khoá đối soát (xem Q3) | **Phần 3, chưa code** (migration `0008` chờ owner duyệt) |
| D13 | Đối soát tự động là điều kiện bắt buộc trước tiền thật; đối soát tay chỉ bổ sung | Đã chốt; **plan riêng** |
| D14 | Giữ envelope chuẩn của dự án cho response gửi SePay; không ngoại lệ route | **Chốt theo E3:** envelope chuẩn `{success:true,data,error:null,meta}` được SePay coi là thành công |
| D15 | Trùng `id` mà payload khác → log `ALERT` + metric `escrow_webhook_payload_mismatch_total{provider,kind}`, không đổi tiền/trạng thái | **Phần 3, chưa code** |
| D16 | Không lưu request chưa xác thực vào DB; log metadata tối thiểu + metric `escrow_webhook_rejected_total{provider,reason}` | **Phần 3, chưa code** |

### Hành vi hiện tại của endpoint `POST /payments/webhook/sepay`

- Route 404 `UNKNOWN_PROVIDER` khi `SEPAY_WEBHOOK_SECRET` rỗng. Production để trống biến này.
- Thứ tự kiểm: chữ ký (+ timestamp) → JSON → chiều giao dịch/STK → trường bắt buộc. Sai chữ ký hoặc timestamp quá cửa sổ: 401 `BAD_SIGNATURE`. Payload ký đúng nhưng hỏng: 400 `BAD_PAYLOAD`. Tiền ra hoặc STK khác: 200 `{ignored:true}`. Còn lại đi qua `Fund()`: 200 `{match_status, order_id, duplicate}`. Lỗi ghi DB: 500 để SePay retry (idempotent theo `UNIQUE(provider, provider_txn_id)`).
- Response luôn là envelope chuẩn (D14). Log không ghi body, `content`, STK, tên, secret; chỉ ghi tên provider và IP khi từ chối.

> **Số migration (ghi chú 05/11/2026, [ADR-038](038-verified-escrow-workflow.md) D12):** các số `0008–0011` nhắc trong ADR này không dùng được vì escrow đã có `0012`; số thật cấp lúc tạo (số lớn nhất + 1).

## 3. Bằng chứng Test mode (02/11/2026)

Chi tiết trong file bằng chứng. Những điều làm thay đổi giả định của plan:

| # | Kết quả | Hệ quả |
|---|---|---|
| E1 | Mỗi giao dịch nhận đúng 2 lần: lần đầu + **1 lần gửi lại sau ~61 s**, rồi không gửi nữa trong 37 phút. Retry được ký lại | D1, D2' xác nhận. **Không được dựa vào retry tự động ~33 phút**: lịch thực tế khác tài liệu (1-1-2-3-5-8-13 phút) |
| E3 | Envelope chuẩn → dashboard "Thành công" | D14 |
| E5 | `id`, `transferAmount`, `accumulated` là số nguyên; `code` là chuỗi rỗng `""` (không phải `null`) khi không nhận diện mã; `referenceCode` dạng `SB…`; "Test send" gửi `id = 0` (bị từ chối 400 `BAD_PAYLOAD`, đúng thiết kế); header/payload không có cờ Test/Live | Q4 trả lời âm tính: Test và Live chỉ tách nhau bằng **secret riêng** |
| E7 | `GET https://userapi-sandbox.sepay.vn/v2/transactions`: `id` là UUID, khác `id` số nguyên của webhook; `reference_number` **trùng** `referenceCode` của webhook. Cloudflare của SePay chặn User-Agent mặc định của thư viện (`Error 1010`) | Q3 trả lời (xem dưới). Client đối soát phải gửi User-Agent riêng |

**Chưa chạy (đừng suy diễn kết quả):** E2 (replay tay có ký lại không), E4 (đối chứng body plain), E6 (mô phỏng tiền ra), E8 (đổi secret).

**Giới hạn:** chỉ Test mode. Retry 1 lần có thể do Test mode hoặc do cấu hình tài khoản; chưa hỏi SePay (Q17).

## 4. Câu hỏi còn mở

| # | Câu hỏi | Trạng thái |
|---|---|---|
| Q3 | `id` webhook ↔ API đối soát | **Đã trả lời (E7):** `id` webhook (int) ≠ `id` API v2 (UUID); `referenceCode` (webhook) == `reference_number` (API). Đối soát ghép theo `referenceCode` → `provider_ref` (S1) là khoá đối soát |
| Q4 | Cờ Test/Live trong payload/header | Không thấy (E5). Tách bằng secret riêng |
| Q5 | Ngân hàng nào gửi webhook tiền ra | Mở (E6 chưa chạy) |
| Q6 | STK đứng tên ai | Mở. **Chặn production** |
| Q10 | SePay giữ delivery log bao lâu | Mở |
| Q14 | Áp S2 (hai người duyệt) cho payout seller? | Mở. Phải quyết trước production |
| Q15 | Refund AVAX demo luôn cần hai người? | Mở |
| Q16 | `payout_accounts` vào S3 (mã hoá có phiên bản)? | Mở |
| Q17 | Retry tự động ở Live cũng chỉ 1 lần? | **Mới.** Hỏi SePay trước production |

## 5. Hệ quả

**Tích cực:** đơn QR tự chuyển "đã thanh toán" khi tiền vào tài khoản ảo Test mode; luồng quyền tải, link 5 phút/3 lần, log và giải mã khi gửi chạy trọn mà không cần nút giả lập. Provider không chạm DB; mọi thứ đi qua `Fund()` và idempotency sẵn có.

**Đánh đổi:**
- Retry tự động của SePay quá yếu (Test mode: 1 lần sau ~1 phút) để làm lưới an toàn. Endpoint lỗi quá ~1 phút nghĩa là giao dịch không tự đến lại: cần replay tay từ delivery log SePay hoặc đối soát (D13). Đây là lý do D13 là điều kiện bắt buộc trước tiền thật.
- Dùng chung STK với mục đích khác thì giao dịch không liên quan sẽ vào `unmatched` (D4); cách xử lý ở RUNBOOK.
- `ReceivedAt` lấy từ `transactionDate` của ngân hàng (giờ VN, độ phân giải giây).

**Không thay đổi:** state machine, ledger, event, API M05; rail ví (demo, ADR-011); gateway (route `POST /payments/webhook/:provider` đã public).

## 6. Checklist production (trước khi nhận tiền thật)

**Kỹ thuật:** D1, D2', D14 chốt bằng bằng chứng (xong) · Phần 2B–5 xong, migration `0011` đã chạy · đối soát tự động (D13) · secret Live + `ESCROW_DATA_KEYS` trong Vault, Live ≠ Test · HTTPS chứng chỉ hợp lệ · cảnh báo: delivery Failed, `unmatched`, payload mismatch, chữ ký sai tăng đột biến, refund `EXECUTING` > 24h · Q14 đã quyết · Q17 đã hỏi SePay · E2, E4, E6, E8 đã chạy (hoặc lý do bỏ). · trusted client IP (`X-Forwarded-For` từ gateway) hoặc rate limit webhook theo IP ở gateway, để traffic rác không làm 429 các delivery SePay thật (SePay chỉ retry 1 lần ở Test mode; hiện `c.IP()` là IP container gateway nên bucket 600/phút dùng chung và dòng AUDIT ghi IP gateway) · Live dùng database chưa từng chứa dòng `sepay` của Test mode (khoá dedup là `(provider, id)`; id Live trùng id Test đã lưu sẽ bị trả `duplicate` và không bao giờ được ghi nhận tiền).

**Vận hành:** IP allowlist WAF có người phụ trách · webhook Money in + HMAC + Auto retry + tắt Skip-without-code · diễn tập RUNBOOK (đổi secret, replay, hoàn tiền theo nguồn, `EXECUTING` treo, xoay khoá) · đối soát tay hằng ngày (bổ sung).

**Kinh doanh / pháp lý (luật sư kết luận bằng văn bản; ADR này không kết luận pháp lý):** mô hình nhận tiền (mô hình C) và NĐ 52/2024 (trung gian thanh toán, thu hộ/chi hộ) · chi trả freelancer, giữ tiền thời gian khiếu nại, hoàn tiền, trách nhiệm nền tảng, điều khoản sử dụng · STK đứng tên pháp nhân nào (Q6) · khấu trừ thuế thay NĐ 117/2025, hoá đơn · các nghĩa vụ chỉ có trong ghi chú nội bộ (đăng ký sàn, lưu dữ liệu tại VN, VNeID seller) · thời hạn lưu chứng từ/dữ liệu cá nhân, `provider_ref` có là dữ liệu cá nhân không · đọc bản ký số NĐ 52/2024 · ADR mới cho go-live.

Mức xác minh pháp lý hiện có: NĐ 52/2024 — metadata (ban hành 15/05/2024, hiệu lực 01/07/2024) từ cổng nhà nước; nội dung điều khoản chỉ từ nguồn phụ. NĐ 117/2025 — hiệu lực 01/07/2025, nguồn phụ. NĐ 68/2026, 248/2026, 333/2026, 340/2025, 284, 320/2026 — chỉ ghi chú nội bộ.
