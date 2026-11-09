#!/bin/bash
# SessionEnd: ghi tóm tắt vào .claude/session-log.txt (stdout của SessionEnd không hiện ra màn hình).
{
  echo "=== $(date '+%Y-%m-%d %H:%M') · $(git rev-parse --abbrev-ref HEAD 2>/dev/null)"
  git status --short 2>/dev/null | grep -v graphify-out
  echo "Nhớ: make test · conventional commit · cập nhật CLAUDE.md nếu đổi kiến trúc"
} >> .claude/session-log.txt
exit 0
