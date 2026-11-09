---
name: security-scan
description: Scan bảo mật codebase hoặc một thư mục bằng agent security-reviewer. Gọi bằng /security-scan [path].
disable-model-invocation: true
argument-hint: "[path, để trống = git diff so với main]"
context: fork
agent: security-reviewer
---

Phạm vi: `$ARGUMENTS`. Để trống thì scan `git diff main...HEAD`.

Chạy đủ checklist của agent. Thêm: tìm secret bằng grep `PRIVATE_KEY|password|secret` trong `services/ apps/ contracts/` (bỏ qua test và example), soát cấu hình rate limit ở `services/api-gateway`, và soát xử lý JWT.
