# Thanh toán marketplace — kết quả chạy thử (Phần 1)

Plan: [2026-10-29-thanh-toan-vietqr-sepay.md](../superpowers/plans/2026-10-29-thanh-toan-vietqr-sepay.md), nhánh `feature/payment` (từ `main` d18e097).

## E2E (Task 1) — 29/10/2026

Stack `p3e2e` (images build lại 29/10: asset, blockchain, user, api-gateway, escrow; Anvil mới + `AssetRegistry` deploy lại; migration user-service 12 chạy mới).

| Suite | Kết quả | Kỳ vọng |
|---|---|---|
| `e2e_p6.py` | 26/28 | 28/28 |
| `e2e_escrow.py` | 78/80 | 80/80 |

### Lỗi thật

**B1 — buyer không bao giờ được mở quyền đánh giá sau khi đơn hoàn tất.**
- Hiện tượng: `e2e_escrow` FAIL "escrow.completed -> user-service opens the review gate for the buyer" và "auto-completed escrow opens the review gate". Log user-service: `DROP escrow.completed after redelivery: pgReviewRepository.InsertEligibility: ERROR: INSERT has more target columns than expressions (SQLSTATE 42601)`.
- Nguyên nhân: `services/user-service/internal/repository/review_repository.go:59-62`. Commit `e016800` (25/10, "Update API Chat/Profile") thêm `currency, amount, seller_net` vào danh sách cột và tham số, nhưng `VALUES ($1, $2, $3, $4, $5)` vẫn 5 giá trị. Mọi `escrow.completed` đều lỗi và bị bỏ (DROP), không vào DLQ để chạy lại.
- Vì sao test không bắt: `review_usecase_test.go` dùng repo giả; không có integration test cho `InsertEligibility`.
- Ảnh hưởng: luồng tiền và quyền tải **không** bị ảnh hưởng. Chỉ phần đánh giá seller sau mua hỏng, từ 25/10. Các `escrow.completed` đã bị DROP không tự phục hồi.
- Đề xuất sửa (chờ owner duyệt, Task 2a): integration test đỏ cho `InsertEligibility` → `VALUES ($1 … $8)` (kiểu `amount`/`seller_net` theo migration) → xanh → chạy lại `e2e_escrow`. Bù dữ liệu cho các đơn đã COMPLETED từ 25/10 trên môi trường thật (nếu có) bằng script một lần, cần duyệt riêng.

### Lỗi do môi trường test (không phải lỗi luồng mua)

- **p6 "asset.delisted delivered after RabbitMQ is back":** queue `e2e.p6` còn 24 message cũ (từ 19/10) chưa ai đọc; check lấy 5 message đầu nên gặp message cũ. Đối chứng trong DB: dòng `asset_outbox` `asset.delisted` của lần chạy này tạo 13:16:03, `published_at` 13:16:12 (sau khi RabbitMQ bật lại) → relay vẫn publish đúng.
- **p6 "search doc carries popularity":** Meilisearch còn document của các asset không còn trong DB (vd `1c2dc843…`, `popularity` 200) sau các lần `TRUNCATE` trước đây mà không reindex; chúng đứng đầu `sort=popular`. Asset của lần chạy này có `popularity` 61 đúng trong DB (check "popularity = … 61" PASS).
- `e2e_p6.py` không chạy lại được trên cùng DB (nội dung upload cố định → bị chặn trùng, đúng thiết kế).

Đề xuất (tuỳ owner): script E2E purge queue `e2e.p6` trước khi bind, và reindex Meilisearch khi dọn bảng `assets`.

### Ghi nhận thêm (không chặn)

- **O1:** user-service log `asset.listed … portfolio_items_profile_id_fkey` rồi DROP: seller chưa có hồ sơ (profile) thì asset niêm yết không vào portfolio và không được thử lại. Trong E2E là do tài khoản test không có profile. Cần owner xác nhận: tài khoản thật có luôn có profile trước khi bán không.

## UAT trình duyệt (Task 2)

Chờ owner chạy TT1–TT9 (bảng trong plan).

| # | Kết quả | Ghi chú |
|---|---|---|
| TT1 | | |
| TT2 | | |
| TT3 | | |
| TT4 | | |
| TT5 | | |
| TT6 | | |
| TT7 | | |
| TT8 | | |
| TT9 | | |
