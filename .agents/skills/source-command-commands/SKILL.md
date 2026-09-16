---
name: "source-command-commands"
description: "Migrated source command `commands`"
---

# source-command-commands

Use this skill when the user asks to run the migrated source command `commands`.

## Command Template

## /review — Code Review toàn diện
Đọc AGENTS.md + skill liên quan → Review code theo:
1. Layered architecture có đúng không?
2. Error handling có wrap context không?
3. Test có đủ không (unit + integration)?
4. Security checklist (SQL injection, secrets, validation)?
5. Performance (N+1 query, missing index, no cache)?
6. Naming conventions theo domain glossary?
Output: danh sách issues theo priority: CRITICAL / HIGH / MEDIUM / LOW

---

## /new-service [service-name] — Tạo Go service mới
Đọc .Codex/skills/go-service/SKILL.md trước.
Scaffold đầy đủ structure:
- cmd/main.go (dependency wiring)
- internal/{config,entity,repository,usecase,handler,queue,dto}/
- pkg/{database,cache,errors}/
- migrations/
- Dockerfile (multi-stage)
- go.mod
Tạo test file cùng lúc với mỗi file logic.

---

## /deploy [staging|production] — Deploy checklist
Staging:
1. Chạy toàn bộ tests: `make test`
2. Build Docker images
3. Push lên ghcr.io
4. `kubectl apply -f infrastructure/k8s/staging/`
5. Verify health: `kubectl get pods -n freelance-staging`
6. Smoke test API endpoints

Production (cần confirm thêm):
1. Tất cả bước staging +
2. Manual approval required
3. Backup DB trước khi migrate
4. Blue-green deployment
5. Monitor error rate 15 phút sau deploy

---

## /test-all — Chạy toàn bộ test suite
```bash
# Go services
cd services/api-gateway && go test ./... -v
cd services/user-service && go test ./... -v
cd services/asset-service && go test ./... -v
cd services/blockchain-service && go test ./... -v

# Smart contracts
cd contracts && npx hardhat test

# AI service
cd services/ai-service && pytest tests/ -v

# Frontend
cd apps/web && npm run test

# E2E
cd apps/web && npx playwright test
```

---

## /audit-contract [contract-name] — Security audit smart contract
Kích hoạt agent: contract-auditor
1. Chạy Slither: `npx slither contracts/`
2. Review reentrancy patterns
3. Check access control
4. Verify event emission
5. Gas optimization suggestions
6. Tạo report: `docs/audits/YYYY-MM-DD-{contract-name}.md`

---

## /security-scan — Scan toàn bộ codebase
Kích hoạt agent: security-reviewer
Grep secrets: `grep -r "PRIVATE_KEY\|password\|secret" services/ --include="*.go"`
Check SQL injection patterns
Review rate limiting config
Check JWT implementation
Output: security-report.md

---

## /db-migrate [up|down|status] — Database migration
```bash
# Check status
migrate -path services/{service}/migrations -database $DATABASE_URL version

# Run up
migrate -path services/{service}/migrations -database $DATABASE_URL up

# Rollback 1 step
migrate -path services/{service}/migrations -database $DATABASE_URL down 1
```
LUÔN backup trước khi migrate production.

---

## /perf-check — Performance analysis
1. Check N+1 queries (grep SELECT trong loops)
2. Check missing Redis cache cho hot endpoints
3. Check DB indexes: `\d+ table_name` trong psql
4. Check Goroutine leaks (defer cancel() có không?)
5. Review connection pool settings
6. Check RabbitMQ consumer lag

---

## /compact — Compact context (dùng khi > 60%)
Tóm tắt những gì đã làm trong session này:
- Files đã tạo/sửa
- Quyết định kiến trúc quan trọng
- Issues chưa giải quyết
- Next steps
Lưu summary vào: docs/sessions/YYYY-MM-DD-summary.md

---

## /onboard — Hướng dẫn cho contributor mới
1. Đọc AGENTS.md
2. Setup local: `make setup`
3. Chạy dev: `make dev`
4. Đọc docs/architecture/
5. Xem docs/onboarding.md
6. Chạy test: `make test`
