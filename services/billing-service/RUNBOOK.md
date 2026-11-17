# billing-service — Runbook

Vận hành gói dịch vụ, hoá đơn gói và AI Credit (ADR-048). Đọc [HANDOVER.md](HANDOVER.md) trước. Tiền ngân hàng đi qua escrow-service: phần webhook ngân hàng, SePay, xoay secret SePay nằm ở [escrow-service/RUNBOOK.md](../escrow-service/RUNBOOK.md).

> Không có tiền thật trên mọi môi trường cho tới khi có ADR mới: SePay chỉ Test mode, Stripe chỉ key test.

## 1. Thành phần

| Thành phần | Ở đâu | Hỏng thì |
|---|---|---|
| billing-service :8089 | API + consumer + outbox relay + sweep trong một process | không mua được gói, không chạy AI; dự án đã mở không ảnh hưởng |
| escrow-service + escrow-worker | nhận chuyển khoản, phát `billing.payment.received` | tiền đã chuyển chờ trong outbox của escrow, đến muộn chứ không mất |
| RabbitMQ `fdasmart.events`, queue `billing-service.events` | event vào/ra | event nằm trong `billing.outbox` cho tới khi broker sống lại |
| Stripe (test) | `POST /api/v1/billing/webhook/stripe` | Stripe tự gửi lại theo lịch của Stripe |
| ai-service `app/assist` | `ai.generate.requested` → OpenAI → `ai.generate.completed` | billing hoàn Credit sau 3 phút cho mọi lần chạy không có kết quả |

Biến môi trường chính: `DATABASE_URL`, `RABBITMQ_URL`, `INTERNAL_HMAC_SECRET`, `VIETQR_BANK_BIN` / `VIETQR_ACCOUNT_NO` / `VIETQR_ACCOUNT_NAME` (cùng tài khoản nhận với escrow), `BILLING_SWEEP_INTERVAL` (mặc định 1m), `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` (để trống = chỉ VietQR), `STRIPE_SUCCESS_URL` / `STRIPE_CANCEL_URL`. Ở production config từ chối secret dev, tài khoản nhận mặc định và login `guest` của RabbitMQ.

## 2. Kiểm tra nhanh

```sql
-- outbox chưa phát (bình thường ~0)
SELECT count(*), min(created_at) FROM billing.outbox WHERE published_at IS NULL;
-- tiền chờ người xử lý (cùng điều kiện với GET /billing/admin/mismatches)
SELECT m.id, m.provider, m.provider_txn_id, m.amount_vnd, m.created_at FROM billing.subscription_transactions m
 WHERE m.kind = 'payment_mismatch' AND NOT EXISTS (SELECT 1 FROM billing.subscription_transactions r
   WHERE r.kind = 'mismatch_resolved' AND r.provider = m.provider AND r.provider_txn_id = m.provider_txn_id)
 ORDER BY m.created_at;
-- generation kẹt (sweep hoàn sau 3 phút)
SELECT count(*) FROM billing.ai_generations WHERE status = 'pending' AND created_at < now() - interval '3 minutes';
-- gói sắp hết hạn
SELECT status, count(*) FROM billing.subscriptions GROUP BY status;
```

## 3. Playbook

### Khách báo đã chuyển khoản nhưng gói chưa bật

1. Tìm hoá đơn: `GET /billing/invoices` của khách, hoặc `SELECT * FROM billing.invoices WHERE payment_code = 'PVS…'`.
2. Xem escrow đã nhận chưa: `escrow-service` bảng giao dịch ngân hàng theo `txn_id` / nội dung (escrow RUNBOOK, "Money does not match"). Chưa nhận thì là việc của ngân hàng/SePay, không phải billing.
3. escrow đã nhận nhưng billing chưa: xem `outbox` của escrow (worker có chạy không) và queue `billing-service.events` (consumer có kết nối không, có dead letter không).
4. billing đã nhận: dòng `payment_received` hoặc `payment_mismatch` theo `provider_txn_id`. Mismatch → mục dưới.
5. Không bao giờ sửa `invoices.status` hay `subscriptions` bằng tay để "bật hộ". Muốn bật hộ thì đi qua mục đối soát mismatch.

### Đối soát `payment_mismatch`

Gặp khi: sai số tiền, mã `PVS` hợp lệ nhưng không khớp hoá đơn nào, hoá đơn đã void/paid, hoặc trả gói mới khi đang có gói.

1. Admin xem hàng chờ: `GET /api/v1/billing/admin/mismatches` (chỉ role ADMIN).
2. Liên hệ khách theo hoá đơn (nếu có `account_id`), quyết định: hoàn tiền ngoài hệ thống (ADR-037 D6), hoặc khách chuyển bù rồi để khách mở hoá đơn mới.
3. Ghi lại quyết định: `POST /api/v1/billing/admin/mismatches/:id/resolve` với `{"note": "..."}`. Ghi một lần (lần hai 409 `ALREADY_RESOLVED`); ai và lúc nào nằm trong `note` (`admin <uuid>: …`).
4. Resolve **không** kích hoạt gói và không chuyển tiền. Nó chỉ đóng việc trong hàng chờ.

### Gửi lại webhook

- **Ngân hàng / SePay:** gửi lại phía SePay (escrow RUNBOOK). Billing an toàn khi nhận lại: cùng `provider_txn_id` chỉ ghi một lần (index `uq_subtx_provider`), E2E 3j–3l kiểm việc này.
- **Stripe:** Dashboard → Developers → Events → chọn event → *Resend*, hoặc `stripe events resend evt_…`. Webhook kiểm chữ ký và API version; event lặp lại không đổi trạng thái. Local: `stripe listen --latest --forward-to localhost:8080/api/v1/billing/webhook/stripe` (secret `whsec_` của CLI chỉ truyền vào container khi test, không ghi vào `.env`).
- Webhook Stripe bị từ chối hàng loạt sau khi nâng stripe-go: đặt lại API version của event destination cho khớp (hiện `2026-10-28.endive`).

### Xoay key

| Key | Cách xoay |
|---|---|
| `STRIPE_SECRET_KEY` | tạo key test mới (Stripe Dashboard), cập nhật Vault/env, restart billing-service, rồi thu hồi key cũ. Key không phải `sk_test_`/`rk_test_` thì service không khởi động. |
| `STRIPE_WEBHOOK_SECRET` | *Roll secret* trên event destination (Stripe giữ secret cũ một thời gian), cập nhật env, restart. Trong lúc lệch, Stripe gửi lại event bị 400. |
| `OPENAI_API_KEY` (ai-service) | đổi env của ai-service, restart. Trong lúc đổi, lần chạy AI thất bại được hoàn Credit. |
| `INTERNAL_HMAC_SECRET` | đổi đồng thời ở gateway và mọi service (chung một secret, ADR D6), restart cùng lúc. |
| Secret webhook SePay | escrow RUNBOOK, "Rotate the SePay webhook secret". |

Key chỉ nằm trong Vault (prod) hoặc `.env` không commit; không dán vào ticket, log hay chat.

### AI chạy nhưng không bao giờ ra kết quả

- Credit tự hoàn sau 3 phút (sweep); không cần làm gì cho khách.
- Kiểm ai-service: có `OPENAI_API_KEY` **và** `OPENAI_MODEL` không (không có model mặc định), log lỗi provider, queue `ai.generate.requested` có consumer không.
- Tạm tắt một hành động AI: `UPDATE billing.ai_actions SET enabled = false WHERE code = '…'` qua migration hoặc lệnh có ghi chép; API trả 400 `ACTION_UNAVAILABLE`, web ẩn giá.

### Gói không hết hạn / không về Free

- Sweep chạy mỗi `BILLING_SWEEP_INTERVAL`; log `sweep:` khi lỗi. Nhiều pod chạy cùng lúc vẫn an toàn (khoá dòng).
- Hết hạn phát `billing.entitlement.changed`; asset/job không đổi giới hạn thì xem consumer của chúng và `plan_limits.version` (bản cũ hơn bị bỏ qua là đúng).
- Vượt giới hạn sau khi về Free là bình thường (D12): dự án vẫn mở, chỉ chặn đăng thêm. Không "dọn" bằng tay.
