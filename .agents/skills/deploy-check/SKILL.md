---
name: deploy-check
description: Checklist trước và sau khi deploy staging/production theo runbook. Gọi bằng /deploy-check staging|production.
disable-model-invocation: true
argument-hint: "staging|production"
---

Môi trường: `$ARGUMENTS`. Làm theo `docs/runbooks/deploy.md`; đây là nguồn đúng, đọc trước khi làm.

- Staging: GitHub Actions `cd-staging` tự chạy khi push `main`. Kiểm CI xanh (`gh run list`), sau đó health check và smoke test.
- Production: `cd-production` chạy thủ công. **Dừng lại hỏi owner trước khi trigger.** Backup DB trước khi migrate; theo dõi error rate 15 phút sau deploy; rollback theo runbook nếu lỗi.
- Không bao giờ đưa contract lên mainnet khi chưa pass Slither.
