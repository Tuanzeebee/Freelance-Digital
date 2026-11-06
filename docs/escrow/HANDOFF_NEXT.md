# Handoff: verified escrow workflow (2026-11-05)

For the next AI agent picking up this work. Read this first, then `CLAUDE.md`, `docs/escrow/01_DESIGN.md` (the plan) and `docs/escrow/CHECKPOINT_LOG.md` (what each phase did, with test numbers).

## Owner's working rules (do not break)

- Execute the plan phase by phase. After each phase: tests green (none skipped), commit (Conventional Commits, end with the `Co-Authored-By` line), write the CHECKPOINT_LOG entry, then **stop and wait for "OK P<n>"**. Never merge phases.
- No subagents. **Do not push or merge** unless the owner says so.
- From P3 on, re-run E2E after every phase and record the numbers. The scripts are `e2e_escrow.py`, `e2e_dispute.py`, `e2e_p6.py` and `e2e_admin.py`, run against the `p3e2e` docker stack (gateway on 28080, Anvil on 8545, Mailhog on 28025).
- **No new dependency without asking the owner.**
- Non-negotiables:
  - no real money, no SePay Live, no real bank info;
  - no crypto as a payment means;
  - the simulator is not named after any real bank or PSP;
  - the sandbox banner text stays exactly "Môi trường thử nghiệm — giao dịch mô phỏng, không có tiền thật.";
  - the licensed provider stays a stub;
  - do not modify `AssetRegistry.sol`;
  - never edit or delete `escrow_events` (tampering only in a demo DB);
  - no personal data on chain.
- **Do not start P6 until the owner settles Checkpoint 2B** (refund through the executor; see `01_DESIGN.md` §14).
- Go tests must run in docker (`golang:1.26`): AppControl blocks `go test` on the host. Mount the **repo root**, not just `services/`, because services `replace` `../../packages/*`. Example:
  `MSYS_NO_PATHCONV=1 docker run --rm -v "D:/Cap2BlockChain/<worktree>:/repo" -v gomodcache:/go/pkg/mod -w /repo/services/<svc> golang:1.26 go test -race -p 1 -count=1 ./...`
- The owner writes in Vietnamese; reply in Vietnamese.

## State of the branches

| Branch | Where | State |
|---|---|---|
| `feature/escrow` | `D:\Cap2BlockChain\Freelance-Digital` | P0–P4 approved. P5 is coded (commit `c1cbc65`); O13 and O14 were decided (`08bbb03`), but the owner has **not said "OK P5"**. P9a part 1 is approved (`93932b0`). P9a part 2 (`617d56d`, `3604621`, `662aa61`) is waiting for approval. Pushed to origin 2026-11-05. |
| `fix/amqp091-1.14` | worktree `D:\Cap2BlockChain\fd-amqp`, branched from `main` `026bae9` | O14. All 7 Go services have `github.com/rabbitmq/amqp091-go` bumped from v1.13.0 to v1.14.0 (GO-2026-6700). Only that line changed in each `go.mod`, plus `go.sum`. Committed and pushed so it is not lost, but **only partly tested** (see step 1). No PR. |

## Remaining work, in order

### 1. Finish O14 (`fix/amqp091-1.14`)
1. Check the race tests and `govulncheck` for all 7 services, in docker, from the worktree. Results so far:
   - build and vet: green for all 7 services;
   - asset-service: tests green (7 packages), govulncheck reports no vulnerabilities;
   - 2026-11-06: race tests green for blockchain, dispute, escrow, job, notification and user too (run one at a time). GO-2026-6700 no longer appears in any service.
   - govulncheck now reports issues that are **outside O14's scope** and were published after the first scan (asset-service was clean on 11-05 and reports this one now):
     - GO-2026-6888 in all 7 services: `github.com/andybalholm/brotli` v1.1.0, fixed in v1.2.7. It comes in through Fiber/fasthttp.
     - notification-service also has GO-2026-6629 and GO-2026-5970: `golang.org/x/text` v0.29.0, fixed in v0.41.0.
     - These are not fixed. **Ask the owner** whether to bump them on this branch or on a separate one.
   - The `p3e2e` stack is still down after the Docker crash. Bring it up before the next E2E run.
2. The bump is already committed as `fix(deps): bump rabbitmq/amqp091-go to v1.14.0 (GO-2026-6700) in all Go services`. If a test fails, fix it in a follow-up commit on the same branch.
3. Optional but recommended: build the images from this branch and run one E2E pass, since `Dial` is the code path that changed.
4. Do not open the PR until the owner asks. Afterwards, `feature/escrow` needs the same bump, by merge or rebase once the PR has landed on `main`.

### 2. Wait for the owner
- **"OK P5"**: update the P5 status line in CHECKPOINT_LOG when it arrives.
- **P9a part 2 approval**: buyer and seller escrow and dispute pages, the moderator console and the public `/verify`.
- **A manual MetaMask click test by the owner** of:
  - the signed ruling, including four-eyes;
  - arbiter wallet register, approve and revoke.

  For this, set `DISPUTE_DECISION_SIGNATURE=required` on dispute-service in p3e2e. The scratchpad override `sig-required.yml` was used for this before; recreate it if it is gone. It is `off` right now. The wallet must be on Fuji (chain 43113).
- **Whether to add `playwright-core` as a devDependency** so the UAT script `services/asset-service/test/e2e/uat_web_escrow.cjs` can run in CI. It is currently installed outside the repo. Ask first.
- **Checkpoint 2B**, which blocks P6.

### 3. Next phases (`01_DESIGN.md` §13), only after the approvals above
- **P6:** fix delivery (`AWAITING_FIX` → `FIX_SUBMITTED` → `FIX_REVIEW`), grace period, R9, reminder events, read-only core viewer. Blocked on 2B.
- **P7:** claims after completion (`USE_POST_RELEASE_CLAIM`).
- **P8:** S8, S9, `verify_proof.py`, anchor alerts, integrity check before granting rights.
- **P9 remainder** (the web parts that depend on P6–P8):
  - accept or reject a fix;
  - grace-period and review countdowns;
  - the post-release claim button;
  - the "Lịch sử giao dịch" tab is still mock data.
- **P10:** `scripts/escrow_demo.py S1..S10`, E2E with `DISPUTE_DECISION_SIGNATURE=required`, CI.
- **P11:** read-only viewer with watermark, `DELIVERY_MODE`.
- **P12:** `docs/escrow/REPORT_NOTES.md`.

### 4. Housekeeping
- After code changes run `graphify update .` and commit it as `chore(graphify): ...`.
- Untracked `.archify/` and `graphify-out/cache/hook_sessions/` are not part of the work; leave them alone.
- Keep `next build` from clobbering the owner's `next dev` on port 3000: use `NEXT_DIST_DIR=.next-uat`. If the build rewrites `apps/web/tsconfig.json`, revert it with `git checkout`.

## Last known test numbers (`feature/escrow`)
- Web vitest: 1366 tests, all green. `tsc` and eslint clean. `next build` OK.
- Go race coverage: escrow usecase 83.7%, dispute usecase 85.5%.
- E2E: dispute 158/158, escrow 86/86, p6 28/28, admin 34/34.
- UAT on the real stack: 26/26, with signatures required.
