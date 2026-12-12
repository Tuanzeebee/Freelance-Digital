# Tóm tắt kiểm thử backend/API — Prova

Người viết: Huỳnh Như Lộc (Backend Developer / QA) · Nhóm C2SE.04

## Kết quả
| Hạng mục | Kết quả |
|---|---|
| Test case Sprint 1–6 | 5.038 kế hoạch, 5.038 pass, 91 chức năng |
| E2E Sprint 6 | job 165/165, matching 18/18 |
| Tải (k6, staging) | 500 VU, 0 lỗi, P99 21 ms cho list/detail — `docs/perf/2026-11-20-staging.md` |

## Checklist kiểm một endpoint mới
- [ ] Request đi qua API Gateway, không gọi thẳng service.
- [ ] Response đúng khung `success / data / error / meta` (có `request_id`).
- [ ] Mã HTTP đúng: 201 tạo mới, 202 tác vụ async, 409 trùng, 429 vượt rate limit.
- [ ] Input sai trả 400, thiếu token 401, sai quyền 403.
- [ ] Log không chứa password, token, private key.
- [ ] Thao tác nhiều bước chạy trong transaction.
