---
name: new-service
description: Scaffold Go service mới theo đúng cấu trúc các service hiện có. Gọi bằng /new-service <tên>-service.
disable-model-invocation: true
argument-hint: "<tên>-service"
---

Service mới: `services/$ARGUMENTS`. Đọc `.agents/skills/go-service/SKILL.md` trước. Lấy `services/job-service` làm mẫu, chép cấu trúc chứ không chép logic:

- `main.go` (wiring), `go.mod`, `Dockerfile` (multi-stage, arm64 build được)
- `internal/{config,db,entity,repository,usecase,handler,queue}/`
- `migrations/` (golang-migrate; Makefile tự lấy, version table `<service>_schema_migrations`)
- Test cho mọi usecase cùng lúc với code (coverage ≥ 80%)

Nối vào hệ thống:
- Route trong `services/api-gateway`, vì service không nhận request trực tiếp từ ngoài
- Thêm vào `docker-compose.yml` (giới hạn RAM, ADR-030), Makefile, CI build image
- Nếu admin cần đọc dữ liệu: tạo view `admin_read.*` và GRANT cho `admin_reader` (ADR-036)

Ghi ADR vào `docs/decisions/` nếu service mở ra quyết định kiến trúc mới.
