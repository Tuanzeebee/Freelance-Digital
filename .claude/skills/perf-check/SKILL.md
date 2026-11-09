---
name: perf-check
description: Phân tích hiệu năng một service hoặc endpoint so với target trong CLAUDE.md. Gọi bằng /perf-check [service].
disable-model-invocation: true
argument-hint: "[service]"
---

Phạm vi: `$ARGUMENTS`. Đối chiếu bảng "Hiệu năng mục tiêu" trong `CLAUDE.md`.

1. N+1 query (query trong vòng lặp)
2. Endpoint nóng thiếu Redis cache
3. Index cho FK và field tìm kiếm (`\d+ <table>` qua `docker exec … psql`)
4. Goroutine leak (`defer cancel()`, consumer không thoát)
5. Connection pool Postgres/Redis
6. Consumer lag RabbitMQ

Output: bottleneck xếp theo tác động, mỗi mục có `file:line` và đề xuất sửa. Không tự sửa.
