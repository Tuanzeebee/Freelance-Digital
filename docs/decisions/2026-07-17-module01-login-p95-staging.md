# Module 01 — Login p95 target: đo trên staging, giữ nguyên argon2id

**Ngày:** 2026-07-17 · **Người quyết:** Tuan · **Trạng thái:** Superseded (2026-10-16) bởi ADR-010 §5.1 (Q5)

## Bối cảnh

DoD §13 của Module 01 yêu cầu k6 `/login` p95 < 200ms @ 100 rps. Trên máy dev
(Docker Desktop, 16 vCPU chia sẻ):

- 1 login đơn lẻ = **93ms**, trong đó phần lớn là argon2id `m=64MB, t=3, p=4`
  (tham số cố định theo spec §6.1 — chủ đích chống brute-force).
- Capacity đo được ≈ **35 login/s/instance**; ở 100 rps hàng đợi tăng vô hạn
  (p95 22s), ở 25 rps p95 = 550ms (median 110ms).
- `/refresh` đạt chuẩn dư dả: p95 **9.45ms** @ 25rps, sub-2ms không tải.

Load test cũng bắt được và đã vá 2 bug thật: OOM do argon2id không giới hạn
concurrency (fix semaphore GOMAXPROCS trong `internal/crypto/password.go`) và
per-key limiter không đi qua knob `RATE_LIMIT_ENABLED` (fix wiring `main.go`).

## Quyết định

**Phương án (a):** KHÔNG hạ tham số argon2id, KHÔNG đổi target. Mục k6 login
p95 của DoD được nghiệm thu bằng lần chạy trên **staging k3s với ≥ 2 replica**
qua Helm chart `infrastructure/helm/user-service` (mặc định `replicaCount: 2`).

Phương án bị loại: (b) chấp nhận SLO theo capacity/instance — che giấu vấn đề;
(c) hạ argon2id xuống RFC 9106 second-choice (m=19MiB, t=2, p=1) — giảm chi phí
~10× nhưng yếu hơn trước GPU cracking, chỉ xem xét lại nếu staging vẫn fail.

## Cách chạy trên staging

Kit có sẵn tại `services/user-service/scripts/k6/staging/` (Job manifest +
hướng dẫn seed). Tiêu chí pass: threshold trong `auth_load.js` xanh ở
`RATE=100` với ≥ 2 replica. Nếu fail → tăng replica/cpu request trước, chỉ
động đến tham số argon2id khi có sign-off mới.

## Hệ quả

- Capacity planning: mỗi replica (limit 500m CPU theo values.yaml hiện tại) chịu
  được ~5-10 login/s; login-heavy traffic cần scale ngang. Cân nhắc HPA theo CPU
  ở module Infra sau.
- `RATE_LIMIT_ENABLED=false` chỉ tồn tại cho dev/load-test, bị config từ chối
  ngoài `APP_ENV=development`.
