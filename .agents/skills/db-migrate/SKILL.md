---
name: db-migrate
description: Chạy migration DB (up/down/status) cho mọi service hoặc một service. Gọi bằng /db-migrate up|down|status [service].
disable-model-invocation: true
argument-hint: "up|down|status [service]"
---

Lệnh: `$ARGUMENTS`.

- `up` mọi service: `make migrate-up`. Trên Windows, lệnh này chạy `scripts/migrate.ps1`; đọc script đó để biết `DATABASE_URL` đang dùng.
- `down`: `make migrate-down` rollback 1 bước ở **mọi** service. Muốn rollback một service thì chạy `migrate -path services/<svc>/migrations -database "$DATABASE_URL&x-migrations-table=<svc_gạch_dưới>_schema_migrations" down 1`.
- `status`: lệnh như trên nhưng thay `down 1` bằng `version`.

Postgres native chiếm cổng 5432 trên máy dev, nên kiểm tra cổng Postgres của compose trước khi chạy. Không bao giờ sửa schema ngoài migration. Production: backup trước, hỏi owner trước.
