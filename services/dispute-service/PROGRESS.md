# Module 06 — Dispute & Violation: nhật ký tiến độ

> File này ghi lại những gì đã làm, để đọc lại trước khi làm tiếp. Khi module đóng thì đổi thành `HANDOVER.md` như M03/M05.
> Nguồn chuẩn cho quyết định: `docs/decisions/006-dispute-violation.md` (ADR-006). Spec gốc: `services/06_DISPUTE_VIOLATION.md` (ADR thắng khi hai bên mâu thuẫn).

**Trạng thái (2026-10-01):** Phase 0–5 xong. CP0–CP4 đã duyệt (Phase 0–4 đã commit), **đang chờ duyệt CHECKPOINT 5**. Phase 5 **chưa commit**, nằm trên nhánh `feature/module5-escrow-dual-rail`.

---

## 1. Nguyên tắc không được phá

1. dispute-service **không bao giờ chuyển tiền**. Nó chỉ publish `dispute.resolved`, chỉ khi case ở CLOSED/FINAL, đúng **một lần**. escrow-service là bên chuyển tiền.
2. **Điểm số AI không bao giờ đổi trạng thái** (D1), dù là confidence hay similarity. Kết quả AI chỉ được lưu cho staff đọc. Riêng similarity được phép **freeze** asset (việc bảo vệ tạm thời, có thể đảo ngược), nhưng không bao giờ chuyển trạng thái case. Tự động hoá quyết định chỉ đi qua rule deterministic, và chỉ theo hướng `favor_buyer`.
3. Không có smart contract cho dispute hay slash.
4. Mọi thay đổi trạng thái phải qua `transition()` với `SELECT … FOR UPDATE`. `case_events` và `decisions` là append-only, đã có trigger chặn UPDATE/DELETE.
5. Staff là một bên của vụ (buyer, seller **hoặc reporter**) thì không thấy vụ đó trong queue và không claim được. Người quyết ban đầu không được xét appeal (Phase 8).
6. Evidence để private, mã hoá AES-256-GCM, quét ClamAV, kiểm MIME thật; mọi lượt xem đều được audit; link cho staff chỉ sống 60s.
7. Chỉ giao tiếp bằng event (không gọi gRPC, không gọi service-to-service). Tiền lưu `NUMERIC(78,0)` + currency, trong Go dùng `*big.Int`.
8. Email của khách chỉ lưu dạng HMAC + bản mã AES-GCM. Token xác minh chỉ lưu SHA-256 và dùng được một lần. Không log địa chỉ email và không log link.

## 2. Việc từng phase

| Phase | Đã làm | Kiểm chứng |
|---|---|---|
| 0 | Đối chiếu spec với code thật M03/M05/user-service → ADR-006 (Q1–Q12): event-only, **hoãn split**, rule v1 chỉ R1/R2/R3/R7 | CP0 duyệt |
| 1 | Skeleton service `:8087`, migration 0001 (schema `dispute`), hai state machine, `transition()`, hash chain SHA-256 | CP1 duyệt |
| 2 | Mở case từ `escrow.disputed`. Seller có 3 lựa chọn: accept_refund / offer fix / contest. Buyer accept/reject offer, withdraw, nhắn tin. Seller im lặng 72h → ANALYZING. Evidence: presigned PUT → hash + MIME + ClamAV + seal. **Sửa M05:** consumer `dispute.resolved`/`dispute.withdrawn`, cạnh `DISPUTED → CLAIM_WINDOW`, migration escrow 0006 | CP2 duyệt; E2E 27/27 |
| 3 | Job `AdvanceDue` chạy mỗi 10s (deadline). Staff queue/claim (TTL 2h)/decide/approve với four-eyes. Appeal window → CLOSED → `dispute.resolved`. Hai bên cùng chấp nhận thì đóng sớm. Signed link 60s. Migration 0003 | CP3 duyệt; E2E 52/52 |
| 4 | `dispute.analysis_requested` → asset-worker kiểm tra lại file → rules R1/R2/R3 → quyết định tự động hoặc IN_REVIEW. AI chỉ được lưu. Thêm `ai_agreed` và `/staff/metrics`. **Sửa M03:** asset-worker `CheckIntegrity` | CP4 duyệt; E2E 66/66 |
| 5 | Violation report (khách xác minh email), gộp case, chính sách freeze D2 + hết hạn/escalate, AI similarity, reject bad-faith → strike, confirm, request-info. Migration 0004. **Sửa M03:** `asset_freezes` + consumer freeze + mỗi consumer một channel riêng. **Sửa user-service:** `profile.kyc_reviewed` | Chờ CP5; E2E 92/92 (hai lần liên tiếp) |

### Phase 5 chi tiết (vừa làm)
- **Nộp report** (`POST /assets/:asset_id/reports`; gateway đặt route này trước khối `/assets/*` của asset-service).
  - Người đã đăng nhập → triage ngay, trả 201 kèm `case_no`.
  - Khách → trả 202. Report lưu với `case_id` NULL, còn link một lần (24h) được gửi qua SMTP (Mailhog ở local).
  - Trang web POST token về `POST /reports/verify-email`, sau đó mới triage. Không làm kiểu GET để xác nhận, vì trình quét mail sẽ tự mở link. **Trang FE `/reports/verify` chưa làm.**
- **Nguồn dữ liệu (chỉ qua event):**
  - asset → seller lấy từ `asset.listed/delisted`, lưu vào bảng `dispute.assets`. Asset đã niêm yết trước khi có dispute-service thì cần backfill khi deploy.
  - KYC lấy từ event mới `profile.kyc_reviewed` của user-service, lưu vào bảng `dispute.kyc_accounts`.
- **Gộp case:** khoá advisory theo asset, cộng thêm unique index, nên mỗi asset chỉ có một case đang mở. Report tới sau nối vào case đó (event `report_merged`). Đã test 8 report đồng thời → vẫn 1 case.
- **Chống lạm dụng:**
  - Giới hạn 3 report/ngày theo tài khoản-hoặc-email, và theo IP client.
  - Seller report asset của chính mình → 403.
  - Buyer đang có dispute mở trên asset đó → 409 `USE_DISPUTE`.
  - Reporter có ≥ 3 strike bad-faith còn hiệu lực thì report của họ không được tính khi xét freeze.
  - **Captcha hoãn**, vì chưa có nhà cung cấp.
- **Freeze** là một cờ nằm song song với trạng thái (`frozen_until`). Luật nằm ở `usecase/freeze_policy.go`, xét theo thứ tự:
  1. malware do scanner xác nhận;
  2. người report đã KYC, là rights holder, và similarity AI ≥ 0.95;
  3. có ≥ 3 report độc lập (lấy min(số người report, số IP)).
  - Mỗi case chỉ freeze **tối đa một lần**.
  - Quá `FREEZE_MAX` (7 ngày) mà chưa xử lý → tự gỡ freeze, ghi `escalated_at`, phát `dispute.escalated` (reason `freeze_expired`).
  - Luật này không đặt trong package `rules`, vì package đó cam kết không bao giờ nhìn thấy xác suất.
- **Phía asset-service:**
  - Freeze → sale chuyển PAUSED và phát `asset.delisted` (chỉ khi đang LISTED). escrow ngừng bán, search gỡ asset.
  - Seller không relist được: trả 409 `ASSET_FROZEN`, và câu SQL CAS chặn luôn trường hợp race.
  - Gỡ freeze chỉ đưa asset lên bán lại nếu chính freeze đã gỡ nó xuống.
- **Quyết định của moderator:**
  - `reject_violation` có thể kèm `bad_faith_reports`: strike người report (theo tài khoản, hoặc theo email hash nếu là khách), gỡ freeze, phát `violation.rejected`.
  - `confirm_violation` → CONFIRMED, chờ admin enforce (Phase 6).
- **`request-info`** → AWAITING_INFO (5 ngày), hỏi seller hoặc reporter có tài khoản. Bên được hỏi nhắn tin, hoặc hết hạn → IN_REVIEW.
- **Malware:** spec nói "gỡ ngay". v1 chỉ freeze và đưa vào hàng đợi; gỡ vĩnh viễn là việc của Phase 6 (admin + four-eyes).

### Spec tests của CP5
| # | Test |
|---|---|
| 15 | `TestReport_GuestUnverified_NotTriaged`: không có case trước khi xác minh; token hết hạn, sai, dùng lại → 404; email lưu dạng bản mã; mail lỗi → 503. E2E dùng Mailhog |
| 16 | `TestReport_SecondReport_MergesIntoCase` + `TestReport_ConcurrentFirstReports_OneCase`; E2E: khách xác minh xong thì nối vào đúng case |
| 17 | `TestReport_Ordinary_NoFreeze`: cùng một IP không tính là độc lập; similarity 0.99 mà không có người KYC → không freeze |
| 18 | `TestReport_Freeze_Grounds`: rights holder, 3 report độc lập, malware; freeze không chuyển trạng thái case. E2E: asset thật bị PAUSED, escrow ngừng bán, seller relist → 409 |
| 19 | `TestFreeze_Expired_UnfreezesAndEscalates`: gỡ freeze + escalate, không freeze lại. E2E: `FREEZE_MAX=45s` |
| 20 | `TestDecideViolation_RejectBadFaith_StrikesAndUnfreezes`: strike cả tài khoản lẫn khách, gỡ freeze. E2E: asset được đăng bán lại |

Thêm các test: reporter có 3 strike bị bỏ qua, confirm, staff là reporter (không claim được), guards + rate limit, request-info, validate consumer, tín hiệu tới trễ, limiter hỏng thì fail-open.

**Test 27 mở rộng:** giờ canh cả `similarity`. Mutation: cho `maybeFreeze` gọi tới hàm chuyển trạng thái thì test fail đúng chỗ.

Độ phủ: usecase 85.0%, rules 100%. govulncheck 0 reachable. gosec không có finding mới.

## 3. Bản đồ code

| Muốn sửa | Mở file |
|---|---|
| Cạnh state machine, `transition()`, `appendEvent` | `internal/usecase/state.go` |
| Hash chain | `internal/usecase/hashchain.go` |
| Topic + payload event, `digest`/`decisionDigest` | `internal/usecase/events.go` |
| Mở case, seller/buyer, withdraw, tin nhắn (+ trả lời AWAITING_INFO), `AdvanceDue` (+ hết hạn freeze), `close()` | `internal/usecase/case_usecase.go` |
| Queue/claim/decide/approve, four-eyes, accept-decision | `internal/usecase/staff_usecase.go` |
| Evidence (submit/complete/content/staff link) | `internal/usecase/evidence_usecase.go` |
| Integrity/AI/metrics (nhánh violation → `violationChecked`) | `internal/usecase/analysis_usecase.go` |
| Report, xác minh email khách, rate limit | `internal/usecase/report_usecase.go` |
| Triage/gộp case, freeze/unfreeze/hết hạn, reject/confirm, request-info, consumer projection + `ai.violation_checked` | `internal/usecase/violation_usecase.go` |
| Luật freeze D2 (ngưỡng 0.95, 3 report) | `internal/usecase/freeze_policy.go` |
| Vai trò trong case (`roleFor`: reporter được xét trước staff) | `internal/usecase/errors.go` |
| Rule deterministic | `internal/rules/rules.go` |
| SQL case/event/evidence | `internal/repository/store.go` |
| SQL report, projection, strike, facts để xét freeze | `internal/repository/violation.go` |
| Gửi mail (SMTP/noop) | `internal/email/sender.go` |
| Route, view, `clientIP` (XFF từ gateway), view report (danh tính chỉ staff thấy) | `internal/handler/handler.go` |
| Config/env (fail-closed ở production, gồm cả SMTP) | `internal/config/config.go` |
| Consumer đăng ký | `main.go` (EscrowQueue, AnalysisQueue, ProjectionQueue) |
| Outbox relay + deadline job | `cmd/dispute-worker` |
| Schema | `migrations/0001…0004` |

**Module khác đã sửa:**
- **M05 escrow:** `settle_usecase.go` (Dispute có category, `ApplyDisputeResolved`/`ApplyDisputeWithdrawn`), `state.go`, `queue/consumer.go` (`DisputesQueue`), migration 0006, openapi, HANDOVER.
- **M03 asset:**
  - Phase 4: `integrity_usecase.go`, `IntegrityQueue`.
  - Phase 5: `freeze_usecase.go` (+ test); migration 0007 `asset_freezes`; các query sqlc `LockSaleStatus/InsertFreeze/PauseFrozen/DeleteFreeze/RelistUnfrozen/IsFrozen`; `SetSaleStatus` chặn relist khi đang freeze; `market_repository.go` Freeze/Unfreeze; `List()` trả `ErrFrozen`; `queue` mỗi consumer một channel.
  - HANDOVER.
- **user-service:** `kyc_usecase.go` Review phát `profile.kyc_reviewed` (+ assert trong test).
- **api-gateway:** `proxy.go` có các route `/cases*`, `/me/cases*`, `/staff/*`, `GET /evidence-links/:token`, `POST /assets/:id/reports` (optional auth), `POST /reports/verify-email`.
- **Hạ tầng:** `docker-compose.yml` (dispute-service/worker, bucket, SMTP → mailhog, `PUBLIC_WEB_URL`), `.dockerignore`, `Makefile` target `dispute`.

## 4. API & event

**HTTP** (`/api/v1`, qua gateway):
- Các bên (buyer/seller/reporter): `GET /me/cases`, `GET /cases/:no` (kèm `reports`), `POST /cases/:no/{messages, seller-response, offer-response, withdraw, evidence, accept-decision}`, `POST /cases/:no/evidence/:id/complete`, `GET /cases/:no/evidence/:id/content`.
- Report: `POST /assets/:asset_id/reports` (khách được phép), `POST /reports/verify-email` (public).
- Staff: `GET /staff/queue` (thêm AWAITING_INFO, CONFIRMED), `GET /staff/metrics` (admin), `POST /staff/cases/:no/{claim, decide, approve, request-info}`, `GET /staff/cases/:no/evidence/:id/url`.
  - `decide` với report dùng `outcome=reject_violation|confirm_violation`, kèm `bad_faith_reports: [id]` (chỉ khi reject).
- Public (có rate limit): `GET /evidence-links/:token`.

**Event** (exchange `fdasmart.events`, outbox):
- Consume:
  - Dispute: `escrow.disputed`, `asset.integrity_checked`, `ai.dispute_analyzed`.
  - Violation: `ai.violation_checked`.
  - Projection: `asset.listed`, `asset.delisted`, `profile.kyc_reviewed`.
- Publish:
  - Dispute: `dispute.opened`, `dispute.seller_responded`, `dispute.escalated` (có thêm reason `freeze_expired`), `dispute.analysis_requested`, `dispute.decided`, `dispute.resolved`, `dispute.withdrawn`.
  - Violation: `violation.reported`, `violation.frozen` (có `frozen_until`, `reason`), `violation.unfrozen`, `violation.rejected`.

**Env chính:**
- Thời hạn:
  - `RESPONSE_WINDOW` 72h, `ANALYSIS_TIMEOUT` 30m, `REVIEW_SLA` 48h, `APPEAL_WINDOW` 168h, `CLAIM_TTL` 2h.
  - `FREEZE_MAX` 168h, `INFO_WINDOW` 120h, `STRIKE_TTL` 8760h, `REPORT_VERIFY_TTL` 24h.
- Ngưỡng: `MODERATOR_MAX_VND` 2000000, `EVIDENCE_MAX_BYTES` 50MB, `EVIDENCE_MAX_FILES` 10, `REPORTS_PER_DAY` 3.
- Mail: `SMTP_HOST` (bắt buộc ở production), `SMTP_PORT/FROM/USER/PASS`, `PUBLIC_WEB_URL`.
- Khoá: `DISPUTE_DATA_KEY` (bắt buộc ở production; dẫn xuất ra khoá HMAC cho email/IP và khoá ký link staff).

Các con số trên đều là tham số `[GIẢ ĐỊNH]`, chưa chốt pháp lý.

## 5. Chạy kiểm tra

- **Unit/integration:** AppControl chặn `go test` trên host, nên chạy trong container `golang:1.26-alpine`. Cần một PG16 mới đã migrate và biến `TEST_DATABASE_URL` (cách làm giống escrow HANDOVER §5). Test dùng id ngẫu nhiên nên chạy lại trên cùng DB vẫn xanh.
- **E2E:** `services/asset-service/test/e2e/e2e_dispute.py` (xem README ở đó).
  - Stack `p3e2e` cần: postgres, rabbitmq, redis, mailhog (API 28025), minio, clamav, asset-service + asset-worker, api-gateway, escrow-service + worker, dispute-service + worker.
  - Stack E2E đặt `ANALYSIS_TIMEOUT=60s`, `APPEAL_WINDOW=20s`, `FREEZE_MAX=45s`.
- **Sửa query asset-service:** chạy lại sqlc (`sqlc.yaml`): `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -w /src sqlc/sqlc:1.27.0 generate`.
- **Scan:** govulncheck phải mount **cả repo**, vì `go-auth` được `replace` tới `../../packages`.
- **Sau khi sửa code:** chạy `graphify update .`.

## 6. Bẫy đã gặp

- **Python trên Windows ghi CRLF.** Luôn dùng `newline=''`. Script có `'''` hoặc `\n` thì ghi ra file bằng Write rồi chạy, đừng nhét vào heredoc (heredoc làm vỡ cả hai).
- **Nhiều file trộn CRLF và LF** (`queries/assets.sql`, `docker-compose.yml`, `main.go` của asset-service). Script sửa file phải dò cả hai kiểu xuống dòng. `gofmt -l` liệt kê file CRLF có sẵn, đó không phải lỗi mới.
- **`.dockerignore` là whitelist:** service mới phải thêm dòng `!services/<svc>/`. Build image lần lượt từng cái, build song song làm Docker treo.
- **`go mod tidy` từng kéo `x/text` bản có lỗ hổng.** Ghim `x/text v0.39.0`, `x/sys v0.30.0`, `x/sync v0.21.0`.
- **E2E: fixture Phase 2/3 dùng asset id giả**, nên `payment.completed` của chúng rơi vào `asset-service.dlq` (lỗi FK entitlements). Đây là do fixture. Check DLQ chỉ đếm `dispute.analysis_requested` và `violation.*`.
- **Consumer zombie ở asset-worker:** trước đây các consumer dùng chung một channel, lúc khởi động bị lỗi `unexpected command received`, và một consumer lỗi vẫn giữ message chưa ack. Đã sửa bằng cách cho mỗi consumer một channel. Nếu thấy một queue có 2 consumer thì đó là dấu hiệu lỗi này quay lại.
- **Strike tích luỹ qua các lần chạy test** trên DB dùng chung: test dùng email cố định sẽ tới lúc đủ 3 strike, và freeze đúng là thôi tính người đó. Test phải dùng email/tài khoản ngẫu nhiên.
- **`c.IP()` trong service phía sau gateway là IP của gateway.** Dùng `clientIP(c)` (đọc XFF do gateway ghi đè). escrow-service vẫn còn dùng `c.IP()` để rate limit (chưa sửa).
- **Header danh tính không có chữ ký** trên route optional bị coi là khách (go-auth `Optional`), còn chữ ký sai thì 401. Đây là hành vi đúng; danh tính giả không bao giờ được chấp nhận.
- **Test AST lúc đầu chỉ đếm lời gọi trực tiếp** nên bỏ lọt method value. Giờ mọi Ident/Selector đều là cạnh. Nếu sửa test này, chạy lại mutation.
- **Usecase tự trim khoảng trắng của rationale.** Chuỗi test phải đủ ≥ 60 ký tự sau khi trim.

## 7. Việc còn mở

- **Hoãn:**
  - Split (chia tiền).
  - Captcha cho report của khách.
  - Trang FE `/reports/verify`.
  - Thông báo seller/reporter (notification-service chưa consume `violation.*`).
  - Producer thật cho `ai.dispute_analyzed` / `ai.violation_checked` (M04).
  - Trường "điều khoản vi phạm" (chờ content policy).
  - Backfill `dispute.assets` cho asset niêm yết trước khi deploy.
  - escrow-service rate limit theo `c.IP()`.
- **Phải làm trước demo:** seed `policy_versions` hiện là `v0-draft`, cần thay bằng content policy v1 thật (spec §11).
- **Phase tiếp:** 6 enforcement saga (admin + four-eyes; gỡ asset, system_dispute R7 cho đơn đang trong window, clawback, strike seller, suspend) → 7 timeline/anchoring → 8 appeal → 9 hardening.
