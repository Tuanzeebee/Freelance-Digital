# PE-1 Part E: close: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native, in this session; the owner does not want subagents). Steps use checkbox (`- [ ]`) syntax.
>
> **Status: Approved 03/12/2026 (D-21, E-1…E-6 as recommended).** Part D approved (D-20). This file replaces Task 20 of `2026-12-01-verified-pe1.md`. Nothing here pushes, opens a PR, deploys or sends a Fuji transaction; STOP E asks about each of those separately.

**Goal:** PE-1 can be run, watched, enabled and rolled back by someone who did not build it, and the whole branch is proven not to break anything that worked on `main`.

**Architecture:** no new component. One counter in asset-worker (preview failures by code) and one Grafana dashboard over metrics and logs that already exist; operator documents (deploy runbook, asset RUNBOOK, ADR-064, CLAUDE.md line); then the full regression, a rollback drill and a k6 A/B run against `origin/main` on the same machine.

**Tech Stack:** what is already there: Go 1.26 + the in-house `internal/metrics` package, Prometheus (`rabbitmq_prometheus` plugin), Loki, Grafana provisioning, k6 in Docker, pytest/Vitest/Flutter test, `gosec`, `govulncheck`. **No new dependency.**

**Spec:** `docs/superpowers/specs/2026-12-01-verified-pe1-design.md` §1 success criteria, §12 (Regression, Performance), §13 (rollout, rollback), §15 (known limitations). Master plan `2026-12-01-verified-pe1.md` Task 20, Rollback table.

## E: decisions needed from the owner

| # | Decision | Recommendation |
|---|---|---|
| E-1 | Branch `feature/verified-close` from `feature/verified-pdf` (done), then **merge** `origin/main` (5 commits of PR #132: CI image plan, `deploy.md`) before the regression, so the regression and the runbook run on what CI will build. Merge, not rebase: Part A is already pushed (PR #134) | yes |
| E-2 | Add `asset_preview_failures_total{strategy,code}` (asset-worker, counted in the one place a preview fails) and a Grafana dashboard `asset-preview.json`: failures by code, preview/evidence queue backlog and DLQ (RabbitMQ plugin), `asset_evidence_integrity_failed_total`, renderer starts and render time from the asset-worker / pdf-renderer logs (Loki). Renderer metrics stay log-only (D18-7) | yes |
| E-3 | CLAUDE.md + AGENTS.md: one line under "Blockchain" and ADR-064 added to the Module 03 row (text in Task E2 step 4) | yes, as written or edited by you |
| E-4 | ADR-064 status Proposed → **Accepted** only when you approve STOP E | yes |
| E-5 | k6 only on the local machine (staging stays untouched): same session, `origin/main` images vs Part E images, `marketplace_read.js` at 1000 VU; pass = P99 list and detail of Part E within 10 % of the same-session `main` run **or** within 0.5 ms (both are about 2.5 ms, where 10 % is noise); Part E run twice, flags off and all three flags on | yes |
| E-6 | Regression runs one suite at a time on a minimal stack per suite (the 6 GB WSL limit killed parallel runs); Go unit tests in Docker (AppControl blocks `go test` on the host); mobile = `flutter test` + `flutter analyze`, no device | yes |

## Global Constraints

- No push, PR, deploy, staging change or Fuji transaction. Anvil only.
- No new dependency (Go, npm, pip, Dart). No change to `contracts/`: `git diff --stat origin/main -- contracts` stays empty.
- All three flags stay `false` by default in `docker-compose.yml`, `docker-compose.prod.yml`, `.env.production.example`.
- Metric labels never carry untrusted strings: `strategy` ∈ {`images`, `workflow`, `pdf`}, `code` ∈ the preview error codes of `entity/preview.go`, anything else → `other`.
- Every claim in a document cites a test name, an E2E line, a measured number or a transaction; nothing "should work".
- Native execution; one commit per task with the trailer; CLAUDE.md/AGENTS.md change only after E-3.
- `graphify update .` after code changes (Task E5).

## Review Focus

1. **CI after the merge:** PR #132's image plan reads `docker-compose.yml` + `docker-compose.images.yml`; `pdf-renderer` must reuse the asset-service image, not become a fourth build. Check in E0.
2. **Prod compose with the example env:** `pdf-renderer` must get no variable from `.env` (no secret reaches it through `env_file`), and the `full` profile that `scripts/deploy.sh` uses must start it. Check in E0.
3. **Label cardinality:** a code outside the known set must be counted as `other`, never as itself. Test in E1.
4. **Dashboard drift:** every PromQL metric name in `asset-preview.json` must exist on a running asset-worker or RabbitMQ `/metrics`. Check in E1 against the E2E stack.
5. **Rollback on the new schema:** the `origin/main` asset-service image must run on migrations 0018–0020 with all flags off and the marketplace E2E green (master plan "Recovery drill"). Check in E3.

---

### Task E0: merge `origin/main`

**Files:** merge commit only (conflicts expected at most in `docs/runbooks/deploy.md`, `.github/workflows/*`, `graphify-out/`).

- [ ] **Step 1:** `git merge origin/main`; for `graphify-out/` take ours and regenerate in E5.
- [ ] **Step 2:** `python scripts/image-plan.py --test` → passes.
- [ ] **Step 3:** `docker buildx bake -f docker-compose.yml -f docker-compose.images.yml --print` → targets include `asset-service`, none named `pdf-renderer` or `asset-worker`.
- [ ] **Step 4:** `docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env.production.example --profile full config --format json` → `services.pdf-renderer` exists, its `environment` keys all start with `PDF_` (or none), no `env_file`; `config --images` gives `pdf-renderer` the asset-service image.
- [ ] **Step 5:** commit the merge.

### Task E1: preview failure metric + dashboard + RUNBOOK

**Files:** Modify `services/asset-service/internal/metrics/metrics.go`, `internal/usecase/preview_job.go` (`fail`), `internal/usecase/preview_pdf_test.go` or `preview_job_test.go`; Create `monitoring/grafana/dashboards/asset-preview.json`; Modify `services/asset-service/RUNBOOK.md` (§1 moving parts: pdf-renderer, preview/evidence queues; §2 metrics + alerts; §3 playbooks).

**Interfaces:**
- Produces: `metrics.PreviewFailures = NewCounter("asset_preview_failures_total", "Previews that ended FAILED, by strategy and error code.", "strategy", "code")`; `func previewFailureLabels(strategy, code string) (string, string)` in `preview_job.go` mapping unknown values to `"other"`.

- [ ] **Step 1: failing tests:** `TestPreviewJob_Fail_CountsStrategyAndCode` (a pdf preview failed `PDF_CORRUPT` → counter `{pdf,PDF_CORRUPT}` +1, nothing else moves); `TestPreviewJob_Fail_UnknownCode_CountedAsOther` (code `"<script>"` and strategy `"x"` → `{other,other}`); `TestPreviewJob_Fail_LostClaim_NotCounted` (Move refused by the attempt fence → no increment).
- [ ] **Step 2:** run in Docker (`scripts/go-test.sh services/asset-service ./internal/usecase/ -run PreviewJob_Fail`) → FAIL.
- [ ] **Step 3:** declare the counter; in `fail` increment only after `Move` succeeds.
- [ ] **Step 4:** tests PASS; usecase coverage stays ≥ 80 %.
- [ ] **Step 5: dashboard** (provisioned like `escrow.json`): panels `sum by (strategy,code) (increase(asset_preview_failures_total[1h]))`; `rabbitmq_queue_messages_ready{queue=~"asset-worker.preview|asset-worker.evidence|asset-service.dlq"}`; `increase(asset_queue_messages_total{routing_key=~"asset.preview|asset.evidence"}[1h])` by result; `increase(asset_evidence_integrity_failed_total[1h])`; Loki `count_over_time({container=~".*pdf-renderer.*"} |= "ready in" [1h])` (renderer starts) and the asset-worker render log line's `wall_ms` (D18-7). Routing keys copied from `internal/queue/consumer.go`, not guessed.
- [ ] **Step 6: RUNBOOK:** metric rows; alerts `increase(asset_preview_failures_total{code="RENDERER_OFF"}[15m]) > 0`, preview backlog > 50 for 15 min, any `asset_evidence_integrity_failed_total` increase; playbooks: renderer down / restarting (cold start 16–24 s), `PDF_LIMIT` spike, preview stuck in `SCANNING`/`RENDERING` (sweep, `PREVIEW_STUCK_AFTER`), disabling one preview (admin panel, reason), turning a flag off (what hides at once), evidence anchor lag.
- [ ] **Step 7: check (Review Focus 4):** on the E2E stack, every metric name in the dashboard's `expr` fields appears in `curl asset-worker:9090/metrics` or `rabbitmq:15692/metrics` after one `e2e_preview.py` run. Commit.

### Task E2: operator documents

**Files:** `docs/runbooks/deploy.md`, `docs/decisions/064-evidence-receipts.md`, `services/asset-service/HANDOVER.md`, `services/asset-service/api/openapi.yaml` (check only), `docs/planning/verified-marketplace/01-decision-log.md`, `CLAUDE.md`, `AGENTS.md`.

- [ ] **Step 1: deploy.md, new section "PE-1 flags (ADR-064)":** what each flag does; keys (`scripts/gen-receipt-key.sh --evidence`, private key on asset-worker only, public keys on asset-service); anchoring on Fuji uses blockchain-service's existing key, so the first Fuji anchor happens only at an owner-approved deploy (D-16); enable order `EVIDENCE_ENABLED` → `PREVIEW_ENABLED` → `PREVIEW_PDF_ENABLED`, local then staging, each with the owner (spec §13); deploy order ai-service → asset-service + asset-worker + pdf-renderer → gateway → web; checks after each step (`/verification`, isolation script on the host, `RENDERER_OFF` count 0); rollback per flag and by image (master plan Rollback table); RAM: +15 MB idle, up to 768 MB per PDF.
- [ ] **Step 2: ADR-064:** "Known limitations" from spec §15; Part E evidence section filled from E3/E4; status line left Proposed until E-4.
- [ ] **Step 3:** HANDOVER phase row "PE-1 E"; openapi: every route the web calls under `/previews`, `/preview-sessions`, `/verification`, `/receipts` is in `api/openapi.yaml` (grep the web `lib/previews.ts`, `lib/verification*.ts` paths against it; add what is missing).
- [ ] **Step 4 (after E-3):** CLAUDE.md under "Blockchain", copied to AGENTS.md:
  > - **Verified marketplace PE-1 (ADR-064):** báo cáo kiểm tra chỉ ghi điều đã chạy; biên nhận Ed25519 neo Merkle root on-chain (`EVIDENCE_ENABLED`); xem trước đóng dấu cho ảnh/workflow (`PREVIEW_ENABLED`) và PDF dựng trong sidecar `pdf-renderer` không secret, mạng internal (`PREVIEW_PDF_ENABLED`). Cả ba mặc định tắt, bật theo thứ tự ở `docs/runbooks/deploy.md`
  
  and `064-evidence-receipts.md` appended to the Module 03 row's decisions.
- [ ] **Step 5:** commit.

### Task E3: full regression + rollback drill

Record every row (command, count, date) in ADR-064 "Part E evidence" and the ledger. One suite at a time; `docker compose ... stop` between stacks; volumes kept.

| Suite | Command / where | Expected |
|---|---|---|
| Go unit, every service | `scripts/go-test.sh <svc> ./...` for api-gateway, user, asset, blockchain, escrow, dispute, job, notification, billing, mcp-server | all PASS; asset usecase ≥ 80 % |
| x402 | `api-gateway/internal/proxy/x402_test.go`, `blockchain-service/internal/x402` | PASS |
| MCP guard + E2E | `mcp-server` unit (route allowlist guard) + `services/mcp-server/test/e2e` | PASS |
| ai-service | `pytest` in its container | PASS |
| web | `npx vitest run`, `npx next build` | 2278/2278 (or more), build OK |
| mobile | `flutter analyze`, `flutter test` | 0 errors, PASS |
| contracts | `git diff --stat origin/main -- contracts` | empty |
| asset E2E | p3 (ai off), p4, p5, p6, p7, persona, images, licenses, cart, evidence, preview (flags on) | 35, 16, 31, 28, 15, 10, 29, 29, 23, 32, 84 |
| escrow / dispute / job / admin / billing E2E | `e2e_escrow.py`, `e2e_dispute.py`, `e2e_job.py`, `e2e_admin.py`, `e2e_billing.py` | 86 / 158 / 165 / 34 / 42 |
| web UAT touching assets | `uat_web_licenses.cjs` | 21/21 |
| security | `gosec ./...` per touched service, `govulncheck ./...` every Go service | no new HIGH vs `origin/main`; 0 reachable |
| isolation | `scripts/test-pdf-renderer-isolation.sh`, `scripts/check-caddy-log-redaction.sh` | ISOLATED, PASS |

- [ ] **Step 1:** run the table; a failure is fixed at its root (systematic-debugging) with a regression test, or reported if it is pre-existing on `origin/main` (run the same suite on `main` to tell).
- [ ] **Step 2: rollback drill (Review Focus 5):** keep the Part E database (migrations 0018–0020 applied), run `origin/main`'s asset-service image as asset-service + asset-worker with all flags off, stop pdf-renderer; `e2e_p3.py`, `e2e_p4.py`, `e2e_licenses.py`, `e2e_cart.py` green; then back to the Part E image.
- [ ] **Step 3:** commit the evidence.

### Task E4: k6 A/B (E-5)

**Files:** Create `docs/perf/2026-12-03-pe1.md`.

- [ ] **Step 1:** stack as `docs/perf/2026-11-20-baseline.md` (minimal, `TRUSTED_PROXIES` override, k6 in the compose network); seed the same assets for both runs (`e2e_p3.py` leaves listed assets; add one with a published PDF preview for the flags-on run).
- [ ] **Step 2:** run `marketplace_read.js` with `MAX_VUS=1000`: `main` images; Part E flags off; Part E all flags on. Record req/s, errors, 5xx, 429, P99 list/detail/search, Postgres connections, CPU/RAM of gateway, asset-service, asset-worker, pdf-renderer.
- [ ] **Step 3:** pass per E-5; a fail is profiled (pprof on asset-service) and fixed or reported before STOP E. Commit.

### Task E5: graphify, report, STOP E

- [ ] **Step 1:** `graphify update .`; commit.
- [ ] **Step 2: STOP E report:** what changed, the regression table, rollback drill, k6 numbers, residual risks (from Parts B–D plus anything found here).
- [ ] **Step 3:** ask the owner, as **separate** questions: (a) push the four branches and open PRs (order: #134 Part A → B → C → D/E, or one PR per part), (b) staging deploy with all flags off, (c) enabling each flag on staging and the first Fuji anchor transaction. Then ADR-064 → Accepted if STOP E is approved (E-4).
