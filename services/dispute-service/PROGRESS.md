# Module 06 — Dispute & Violation: nhật ký tiến độ

> File này ghi lại những gì đã làm, để đọc lại trước khi làm tiếp. Khi module đóng thì đổi thành `HANDOVER.md` như M03/M05.
> Nguồn chuẩn cho quyết định: `docs/decisions/006-dispute-violation.md` (ADR-006). Spec gốc: `services/06_DISPUTE_VIOLATION.md` (ADR thắng khi hai bên mâu thuẫn).

**Trạng thái (2026-09-30):** Phase 0–4 xong. CP0–CP3 đã duyệt, **đang chờ duyệt CHECKPOINT 4**. Mọi thay đổi **chưa commit**, nằm trên nhánh `feature/module5-escrow-dual-rail`.

---

## 1. Nguyên tắc không được phá

1. dispute-service **không bao giờ chuyển tiền**. Nó chỉ publish `dispute.resolved`, chỉ khi case ở CLOSED/FINAL, đúng **một lần**. escrow-service là bên chuyển tiền.
2. **AI không bao giờ đổi trạng thái** (D1). Kết quả AI chỉ được lưu cho staff đọc. Tự động hoá chỉ đi qua rule deterministic, và chỉ theo hướng `favor_buyer`.
3. Không có smart contract cho dispute hay slash.
4. Mọi thay đổi trạng thái phải qua `transition()` với `SELECT … FOR UPDATE`. `case_events` và `decisions` là append-only, đã có trigger chặn UPDATE/DELETE.
5. Staff là một bên của vụ thì không thấy vụ đó trong queue và không claim được. Người quyết ban đầu không được xét appeal (Phase 8).
6. Evidence để private, mã hoá AES-256-GCM, quét ClamAV, kiểm MIME thật; mọi lượt xem đều được audit; link cho staff chỉ sống 60s.
7. Chỉ giao tiếp bằng event (không gọi gRPC, không gọi service-to-service). Tiền lưu `NUMERIC(78,0)` + currency, trong Go dùng `*big.Int`.

## 2. Việc từng phase

| Phase | Đã làm | Kiểm chứng |
|---|---|---|
| 0 | Đối chiếu spec với code thật M03/M05/user-service → ADR-006 (Q1–Q12): event-only, **hoãn split**, rule v1 chỉ R1/R2/R3/R7 | CP0 duyệt |
| 1 | Skeleton service `:8087`, migration 0001 (schema `dispute`), hai state machine, `transition()`, hash chain SHA-256 | CP1 duyệt |
| 2 | Mở case từ `escrow.disputed`. Seller có 3 lựa chọn: accept_refund / offer fix / contest. Buyer accept/reject offer, withdraw, nhắn tin. Seller im lặng 72h → ANALYZING. Evidence: presigned PUT → hash + MIME + ClamAV + seal. **Sửa M05:** consumer `dispute.resolved`/`dispute.withdrawn`, cạnh `DISPUTED → CLAIM_WINDOW`, migration escrow 0006 | CP2 duyệt; E2E 27/27 |
| 3 | Job `AdvanceDue` chạy mỗi 10s (deadline). Staff queue/claim (TTL 2h)/decide/approve với four-eyes. Appeal window → CLOSED → `dispute.resolved`. Hai bên cùng chấp nhận thì đóng sớm. Signed link 60s. Migration 0003 | CP3 duyệt; E2E 52/52 |
| 4 | `dispute.analysis_requested` → asset-worker kiểm tra lại file → rules R1/R2/R3 → quyết định tự động hoặc IN_REVIEW. AI chỉ được lưu. Thêm `ai_agreed` và `/staff/metrics`. **Sửa M03:** asset-worker `CheckIntegrity` | Chờ CP4; E2E 66/66 |

### Phase 4 chi tiết (vừa làm)
- **Luồng:**
  1. Case vào ANALYZING → `requestAnalysis` publish `dispute.analysis_requested`.
  2. **asset-worker** (queue `asset-worker.integrity`, file `services/asset-service/internal/usecase/integrity_usecase.go`) giải mã bản gốc đã seal, đọc ZIP, so canonical hash, quét ClamAV.
  3. asset-worker publish `asset.integrity_checked` với facts `{available, decrypt_ok, archive_ok, hash_matches, scan_ok, malware, signature}`.
- **Phân loại lỗi ở asset-worker:**
  - Lỗi KEK/unwrap hoặc ClamAV không chạy là **lỗi hạ tầng** ⇒ retry, không bao giờ thành finding.
  - GCM trả `ErrAuth` ⇒ bản gốc đã bị sửa (`decrypt_ok=false`).
- **Rules** (`internal/rules/rules.go`, Go thuần, không biết tới confidence). Thứ tự xét: R3 malware (chỉ khi `scan_ok`) → R1 (`!decrypt_ok`) → R2 (`!archive_ok`) → R1 (`!hash_matches`).
  - Khớp ⇒ tạo decision `decided_via=deterministic_rule`, `rule_id=R…@v1`, `decided_by` NULL, `favor_buyer`, vào **APPEAL_WINDOW** (tiền chờ hết window như mọi phán quyết khác).
  - Không khớp ⇒ IN_REVIEW ngay, không phải chờ `ANALYSIS_TIMEOUT`.
  - Kết quả tới trễ (case đã rời ANALYZING) thì chỉ được lưu.
- **AI** (`ai.dispute_analyzed`):
  - Chỉ `InsertAnalysis`. Chỉ staff đọc được, các bên không thấy.
  - Khi có người quyết, decision ghi `ai_analysis_id` + `ai_agreed`. Chỉ so recommendation; `insufficient` thì không so.
- **`/staff/metrics`** (chỉ admin): backlog, vụ quá SLA, số quyết định theo đường, tỉ lệ AI–người đồng ý.

### Spec tests của CP4
| # | Test |
|---|---|
| 8 | `TestApplyIntegrity_RuleFires_DecidesForBuyer` (R1/R2/R3) + E2E ghi đè bản gốc trong MinIO → R1 → hoàn tiền |
| 9 | `TestApplyAIAnalysis_HighConfidence_NeverDecides` (0.99 và 1.0 không làm case di chuyển) + E2E |
| 27 | `no_confidence_test.go`: dựng AST call-graph, tính mọi tham chiếu (kể cả method value) là một cạnh, lặp tới điểm bất động từ `transition`. Có check để test không thành vô nghĩa. **Mutation-tested**: chèn lời gọi trực tiếp và method value đều làm test fail |
| 28 | `TestMetrics_AIAgreement_TwentyCases`: 20 case → 18 so được, 13 đồng ý |

Độ phủ: rules 100%, usecase 85.3%. escrow usecase 86.1%. govulncheck 0 reachable. gosec chỉ còn 2 LOW G104 trong `rabbitmq.go` (copy từ escrow).

## 3. Bản đồ code

| Muốn sửa | Mở file |
|---|---|
| Cạnh state machine, `transition()`, `appendEvent` | `internal/usecase/state.go` |
| Hash chain | `internal/usecase/hashchain.go` |
| Topic + payload event, `digest`/`decisionDigest` | `internal/usecase/events.go` |
| Mở case, seller/buyer, withdraw, tin nhắn, `AdvanceDue`, `close()` | `internal/usecase/case_usecase.go` |
| Queue/claim/decide/approve, four-eyes, accept-decision | `internal/usecase/staff_usecase.go` |
| Evidence (submit/complete/content/staff link) | `internal/usecase/evidence_usecase.go` |
| Integrity/AI/metrics | `internal/usecase/analysis_usecase.go` |
| Rule deterministic | `internal/rules/rules.go` |
| SQL (viết tay, pgx, parameterized) | `internal/repository/store.go` |
| Route, view, ẩn `decided_by`/analyses với các bên | `internal/handler/handler.go` |
| Config/env (fail-closed ở production) | `internal/config/config.go` |
| Consumer đăng ký | `main.go` (EscrowQueue, AnalysisQueue) |
| Outbox relay + deadline job | `cmd/dispute-worker` |
| Schema | `migrations/0001…0003` |

**Module khác đã sửa:**
- **M05 escrow:** `settle_usecase.go` (Dispute có category, `ApplyDisputeResolved`/`ApplyDisputeWithdrawn`), `state.go`, `queue/consumer.go` (`DisputesQueue`), migration 0006, openapi, HANDOVER.
- **M03 asset:** `integrity_usecase.go` (+ test), `queue/consumer.go` (`IntegrityQueue`), `cmd/asset-worker/main.go`, HANDOVER (bảng event).
- **api-gateway:** `proxy.go` thêm `DISPUTE_SERVICE_URL`, các route `/cases*`, `/me/cases*`, `/staff/*`, cùng route public `GET /evidence-links/:token`.
- **Hạ tầng:** `docker-compose.yml` (dispute-service, dispute-worker, bucket `dispute-staging`/`dispute-evidence`), `.dockerignore`, `Makefile` target `dispute`.

## 4. API & event

**HTTP** (`/api/v1`, qua gateway):
- Bên mua/bán: `GET /me/cases`, `GET /cases/:no`, `POST /cases/:no/{messages, seller-response, offer-response, withdraw, evidence, accept-decision}`, `POST /cases/:no/evidence/:id/complete`, `GET /cases/:no/evidence/:id/content`.
- Staff: `GET /staff/queue`, `GET /staff/metrics` (admin), `POST /staff/cases/:no/{claim, decide, approve}`, `GET /staff/cases/:no/evidence/:id/url`.
- Public (có rate limit): `GET /evidence-links/:token`.

**Event** (exchange `fdasmart.events`, outbox):
- Consume: `escrow.disputed`, `asset.integrity_checked`, `ai.dispute_analyzed`.
- Publish: `dispute.opened`, `dispute.seller_responded`, `dispute.escalated`, `dispute.analysis_requested`, `dispute.decided` (vào window, chưa có tiền), `dispute.resolved` (escrow chuyển tiền), `dispute.withdrawn`.

**Env chính:**
- Thời hạn: `RESPONSE_WINDOW` 72h, `ANALYSIS_TIMEOUT` 30m, `REVIEW_SLA` 48h, `APPEAL_WINDOW` 168h, `CLAIM_TTL` 2h.
- Ngưỡng và evidence: `MODERATOR_MAX_VND` 2000000, `EVIDENCE_MAX_BYTES` 50MB, `EVIDENCE_MAX_FILES` 10.
- Khoá: `DISPUTE_DATA_KEY` (bắt buộc ở production).

Các con số trên đều là tham số `[GIẢ ĐỊNH]`, chưa chốt pháp lý.

## 5. Chạy kiểm tra

- **Unit/integration:** AppControl chặn `go test` trên host, nên chạy trong container `golang:1.26-alpine`. Cần một PG16 mới đã migrate và biến `TEST_DATABASE_URL` (cách làm giống escrow HANDOVER §5).
- **E2E:** `services/asset-service/test/e2e/e2e_dispute.py` (xem README ở đó).
  - Stack `p3e2e` cần: postgres, rabbitmq, redis, minio, clamav, asset-service + asset-worker, escrow-service + worker, dispute-service + worker.
  - Stack E2E đặt `ANALYSIS_TIMEOUT=60s` và `APPEAL_WINDOW=20s`.
- **Scan:** govulncheck phải mount **cả repo**, vì `go-auth` được `replace` tới `../../packages`.
- **Sau khi sửa code:** chạy `graphify update .`.

## 6. Bẫy đã gặp

- **Python trên Windows ghi CRLF.** Luôn dùng `newline=''`. Script có `'''` thì ghi ra file rồi chạy, đừng nhét vào heredoc.
- **`.dockerignore` là whitelist:** service mới phải thêm dòng `!services/<svc>/`. Build image lần lượt từng cái, build song song làm Docker treo.
- **`go mod tidy` từng kéo `x/text` bản có lỗ hổng.** Ghim `x/text v0.39.0`, `x/sys v0.30.0`, `x/sync v0.21.0`.
- **E2E: fixture Phase 2/3 dùng asset id giả**, nên `payment.completed` của chúng rơi vào `asset-service.dlq` (lỗi FK entitlements). Đây là do fixture. Check DLQ chỉ đếm message `dispute.analysis_requested`.
- **Test AST lúc đầu chỉ đếm lời gọi trực tiếp** nên bỏ lọt method value. Giờ mọi Ident/Selector đều là cạnh. Nếu sửa test này, chạy lại mutation.
- **Usecase tự trim khoảng trắng của rationale.** Chuỗi test phải đủ ≥ 60 ký tự sau khi trim.

## 7. Việc còn mở

- **Hoãn:**
  - Split (chia tiền).
  - R7 similarity (Phase 5).
  - Producer `ai.dispute_analyzed` thật (M04 chưa có).
  - `request-info`/AWAITING_INFO (Phase 5).
  - Trường "điều khoản vi phạm" (chờ content policy).
- **Phải làm trước demo:** seed `policy_versions` hiện là `v0-draft`, cần thay bằng content policy v1 thật (spec §11).
- **Phase tiếp:** 5 violation reports → 6 enforcement saga (idempotent) → 7 timeline/anchoring → 8 appeal → 9 hardening.
