---
name: arch-review
description: Review code theo quy tắc riêng của dự án (layer, wrap error, test, bảo mật, hiệu năng, glossary). Gọi bằng /arch-review [file|thư mục|diff].
disable-model-invocation: true
argument-hint: "[path hoặc để trống = git diff]"
---

Phạm vi: `$ARGUMENTS`. Để trống thì review `git diff` (gồm cả staged).

Đọc `AGENTS.md`, SKILL.md của domain liên quan, và HANDOVER.md nếu chạm module đã đóng. Kiểm tra:
1. Layer `handler → usecase → repository → entity`; không gọi thẳng service → service
2. Error luôn wrap kèm context (`fmt.Errorf("usecase.X: %w", err)`)
3. Test viết cùng code; Go đặt tên `TestUsecaseName_Scenario_ExpectedResult`
4. Bảo mật: parameterized SQL, không secret/log nhạy cảm, validate input, rate limit public endpoint
5. Hiệu năng: N+1 query, thiếu index cho FK hoặc field tìm kiếm, thiếu cache
6. Tên đúng domain glossary; API response đúng chuẩn `success/data/error/meta`

Output: danh sách issue CRITICAL / HIGH / MEDIUM / LOW, mỗi mục có `file:line` và cách sửa. Không tự sửa.
