# SePay Test mode — bằng chứng thăm dò (Phần 2A, Task 2.0)

Plan: [2026-10-29-thanh-toan-vietqr-sepay.md](../superpowers/plans/2026-10-29-thanh-toan-vietqr-sepay.md).

- **Thời điểm:** 02/11/2026, 16:49–17:35 (UTC+7).
- **Môi trường:** SePay **Test mode** (my.sepay.vn), tài khoản ảo MBBank `0000000001` ("TK test 1"). Không Live, không tiền thật.
- **Endpoint:** script thăm dò Python stdlib ngoài repo, nghe `127.0.0.1:8000`, sau cloudflared quick tunnel (tắt sau khi thử). Script ghi giờ nhận, timestamp, 8 ký tự đầu chữ ký, HMAC đúng/sai, SHA-256 body, `id`, `transferType`, tên + kiểu trường; không ghi giá trị `content`/`description`.
- **Cấu hình webhook:** Money in (Tiền vào), JSON, HMAC-SHA256, Auto retry bật, không bật "bỏ qua giao dịch không có mã". Cấu trúc mã thanh toán của công ty để mặc định `PROVA[0-9]{6,8}` (không ảnh hưởng: mã `FDA…` do escrow tự tìm trong `content`, D4).

## Kết quả

| # | Làm | Kết quả | Kết luận |
|---|---|---|---|
| E1 | `FAIL_FIRST=3`, `BODY=plain`, mô phỏng 4 giao dịch tiền vào (43694, 43697, 43698, 43699) | Mỗi giao dịch nhận **đúng 2 lần**: lần đầu + 1 lần gửi lại sau ~61 s. Sau đó **không gửi nữa** trong 37 phút. Dashboard: "Đang chờ retry · lần 1/7, 2/7" | **D1 xác nhận:** `X-SePay-Signature: sha256=<hex>` = HMAC-SHA256(secret, `{X-SePay-Timestamp}.{raw_body}`), khớp mọi lần. **Retry được ký lại:** timestamp mới, chữ ký mới, body (SHA-256) và `id` giữ nguyên. Độ lệch timestamp lúc nhận 2–4 s. **Lịch retry thực tế khác tài liệu** (1-1-2-3-5-8-13 phút): không thể dựa vào retry tự động ~33 phút |
| E2 | Replay tay giao dịch E1 | _chưa chạy_ | |
| E3 | `FAIL_FIRST=0`, `BODY=envelope` (giao dịch 43724) | HTTP 200 + envelope chuẩn `{success:true,data,error:null,meta}` → dashboard "Thành công (1) · Hệ thống của bạn đã xác nhận giao dịch" | **D14:** giữ envelope chuẩn, không cần ngoại lệ route |
| E4 | `BODY=plain` (đối chứng) | _chưa chạy_ | |
| E5 | Đọc payload E1–E3 | `id` int, `transferAmount` int, `accumulated` int, `code` **chuỗi rỗng `""`** (không phải `null`) khi không nhận diện mã, `subAccount` có thể khác rỗng (VA), `referenceCode` dạng `SB…`, `gateway` "MBBank". Header không có cờ Test/Live. "Test send" trên dashboard gửi `id = 0` | Q4: không thấy cờ Test/Live trong payload/header → tách bằng secret riêng (D1) |
| E6 | Mô phỏng tiền ra | _chưa chạy_ | |
| E7 | `GET https://userapi-sandbox.sepay.vn/v2/transactions` bằng token test | 200. `id` là **UUID**, khác `id` số nguyên của webhook. `reference_number` **trùng** `referenceCode` của webhook. Có trường `webhook_success` (0/1), `amount_in`/`amount_out`, `va`. Cloudflare của SePay chặn User-Agent mặc định của Python (`Error 1010`); đặt User-Agent riêng thì qua | **Q3:** webhook ↔ API đối soát ghép theo `referenceCode`, không theo `id` → `provider_ref` (S1) là khoá đối soát. Client đối soát phải gửi User-Agent riêng |
| E8 | Đổi secret | _chưa chạy_ | |

## Quyết định theo bằng chứng

- **D1:** xác nhận.
- **D2':** retry được ký lại → cửa sổ **±300 s** (theo bảng điều kiện của plan). Đã code ở Task 3.
- **D14:** envelope chuẩn được SePay coi là thành công → giữ.
- **Mới:** retry tự động ở Test mode chỉ 1 lần sau ~1 phút. Lỗi endpoint quá ~1 phút = giao dịch không tự đến lại; phải replay tay hoặc đối soát (D13).

## Giới hạn

- Chỉ Test mode; hành vi retry của Live chưa kiểm.
- Retry 1 lần có thể do Test mode hoặc do cấu hình tài khoản; chưa hỏi SePay. Ảnh delivery log: owner giữ.
