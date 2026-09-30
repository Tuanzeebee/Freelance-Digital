# ADR-006 — Module 06 Dispute & Violation: event-only, M06 quyết định / M05 giữ tiền

- **Trạng thái:** Chấp nhận (CHECKPOINT 0 duyệt 2026-09-30)
- **Spec:** [services/06_DISPUTE_VIOLATION.md](../../services/06_DISPUTE_VIOLATION.md). Phần nào xung đột thì ADR này thắng.
- **Liên quan:** [ADR-003](003-asset-management-v2.md) (M03), [ADR-004](004-escrow-dual-rail.md) (M05, P2 không gRPC, P12 seam dispute).

## Bối cảnh

Spec 06 viết trước khi M03/M05 xong, giả định gRPC giữa các service và tiền `BIGINT` VND. Đối chiếu Phase 0 với code thật cho thấy:
- CLAUDE.md cấm gọi service-to-service; ADR-004 P2 đã bỏ gRPC; không service nào có gRPC.
- Escrow chạy 2 rail, tiền `NUMERIC(78,0)` + `currency` (`VND` | `AVAX_WEI`).
- Escrow chỉ có seam HTTP `POST /orders/:id/dispute` (buyer) và `POST /admin/orders/:id/resolve` (`favor_buyer|favor_seller`).
- Asset-service không có freeze/remove/restore, không phát `verification_level`.
- Không có verifier M13 (ai-service chỉ có matching/pricing/similarity); luồng Job đã bỏ (ADR-004 U2).
- blockchain-service đã là "anchor-service": một anchor key, một nonce, contract `anchor.requested/confirmed` theo `batch_id`.
- Prova-M26/F48 xác nhận giả định §6: chỉ verdict tất định được tự động, verdict xác suất → người (research D6).

## Quyết định

| # | Quyết định |
|---|---|
| Q1 | **Không gRPC.** Mọi liên lạc với service khác qua RabbitMQ (`fdasmart.events`, outbox + idempotent consumer). §3 / §9.2 của spec thay bằng bảng event dưới. |
| Q2 | **Mở dispute qua escrow.** Buyer vẫn gọi `POST /orders/:id/dispute` (escrow kiểm quyền + claim window đồng bộ → 409/403 ngay). Escrow phát `escrow.disputed`; dispute-service consume và tạo case idempotent theo `order_id`. Dispute-service **là nơi duy nhất tạo case**; escrow không tự mở dispute hệ thống (bỏ M05 D7 cũ). |
| Q3 | **Quyết định → tiền:** dispute-service publish `dispute.resolved {order_id, case_id, outcome}` chỉ ở `CLOSED`/`FINAL`. Escrow thêm consumer gọi lại logic `Resolve` với actor `dispute_service`. HTTP admin resolve giữ làm break-glass (RUNBOOK). |
| Q4 | **Tiền:** `amount NUMERIC(78,0)` + `currency` snapshot từ event escrow. Không float, không `BIGINT`. |
| Q5 | **Split hoãn sau v1.** Outcome chỉ `favor_buyer | favor_seller` (dispute), `confirm_violation | reject_violation` (violation). Bỏ `buyer_amount`, offer `partial_refund`. Thêm lại khi escrow có đường ledger cho split. |
| Q6 | **Withdraw:** cần cạnh mới M05 `DISPUTED → CLAIM_WINDOW` (không gia hạn window) qua event `dispute.withdrawn`. Làm ở Phase 2. |
| Q7 | **Đơn theo asset:** dispute-service tự dựng projection đơn từ `escrow.*` (mọi event có `order_id, asset_id, status`) thay cho `ListOpenOrdersByAsset`. |
| Q8 | **Violation → asset:** publish `violation.frozen / violation.unfrozen / violation.enforced / violation.restored`; asset-service consume (freeze = `sale_status PAUSED` + `asset.delisted`, escrow đã tự chặn đơn mới). Sửa M03 (module đã đóng) đúng phạm vi này. |
| Q9 | **Suspend:** publish `account.suspend_requested`; user-service consume (trạng thái `suspended` đã có). |
| Q10 | **Anchoring dùng blockchain-service sẵn có** (D7 đã giải): publish `anchor.requested {batch_id, merkle_root, leaf_count}`, consume `anchor.confirmed/failed`, bỏ qua `batch_id` không phải của mình. Không tạo anchor-service mới. |
| Q11 | **Rule tất định v1:** chỉ những gì kiểm được với code hiện có — R1 integrity bản gốc, R2 giải nén lại, R3 ClamAV quét lại, R7 asset bị gỡ. R4/R5 chờ M13; R6 bỏ (không có Job). Hệ quả chấp nhận: v1 gần như mọi dispute vào hàng đợi moderator. |
| Q12 | **D1–D9 theo đề xuất spec:** D1 AI chỉ khuyến nghị; D2 bảng §7.1; D3 thưởng phi tiền tệ; D4 (b) escalate; D5 mặc định hai bên xem, `staff_only` có lý do; D6 (b) tiền sau appeal window; D8 giữ window, API appeal cuối; D9 four-eyes cho vụ vượt ngưỡng + mọi enforcement. |

### State machine (rút gọn so với spec §4)
Bỏ trạng thái không bao giờ dừng lại (như ADR-004 P4): `OPEN` (case sinh ra đã ở `AWAITING_SELLER`), `RESOLVED` (quyết định đi thẳng vào `APPEAL_WINDOW`, hoặc `CLOSED` nếu `agreement`), `SUBMITTED`/`TRIAGE` (report guest chưa xác minh chưa gắn case — `violation_reports.case_id` NULL tới khi xác minh), `FROZEN` (cờ `frozen_until` song song, Phase 5).
Thêm `AWAITING_APPROVAL` cho four-eyes (D9).

```
dispute (order_dispute | system_dispute)
  ∅ → AWAITING_SELLER (order) | ANALYZING (system)
  AWAITING_SELLER → NEGOTIATING | ANALYZING | CLOSED(agreement) | WITHDRAWN
  NEGOTIATING     → ANALYZING | CLOSED(agreement)
  ANALYZING       → IN_REVIEW | APPEAL_WINDOW(rule)
  IN_REVIEW       → APPEAL_WINDOW | AWAITING_APPROVAL
  AWAITING_APPROVAL → APPEAL_WINDOW | IN_REVIEW
  APPEAL_WINDOW   → CLOSED | APPEALED
  APPEALED → IN_APPEAL_REVIEW → FINAL

violation
  ∅ → ANALYZING
  ANALYZING → IN_REVIEW
  IN_REVIEW → REJECTED | CONFIRMED | AWAITING_INFO
  AWAITING_INFO → IN_REVIEW
  CONFIRMED → ENFORCED | REJECTED        (admin)
  ENFORCED  → APPEAL_WINDOW              (saga xong)
  APPEAL_WINDOW → CLOSED | APPEALED
  APPEALED → IN_APPEAL_REVIEW → FINAL
```

### Event
| Hướng | Routing key |
|---|---|
| consume | `escrow.disputed`, `escrow.funded`, `escrow.completed`, `escrow.refunded`, `anchor.confirmed`, `anchor.failed` (+ event KYC của user-service khi có) |
| publish | `dispute.opened`, `dispute.seller_responded`, `dispute.escalated`, `dispute.decided`, `dispute.resolved`, `dispute.withdrawn`, `dispute.appealed`, `violation.reported`, `violation.frozen`, `violation.unfrozen`, `violation.rejected`, `violation.enforced`, `violation.restored`, `dispute.clawback_requested`, `seller.risk_tier_raised`, `account.suspend_requested`, `anchor.requested` |

### Phase 3 — hàng đợi & quyết định (bổ sung)
- **Một job deadline** (`AdvanceDue`, mỗi 10s): hết hạn phản hồi → ANALYZING; ANALYZING quá `ANALYSIS_TIMEOUT` (30') → IN_REVIEW dù chưa có phân tích; APPEAL_WINDOW hết hạn → CLOSED + `dispute.resolved`. `sla_due_at` = hạn của bước hiện tại (API trả `deadline_at`).
- **Claim** khoá vụ cho một staff, tự hết sau `CLAIM_TTL` (2h) nếu chưa quyết; quyết định phải do người đang giữ claim. Staff là một bên của vụ không thấy vụ trong queue, không claim được (403).
- **Thẩm quyền (§10, D9):** moderator quyết vụ VND ≤ `MODERATOR_MAX_VND`; vụ lớn hơn **và mọi vụ AVAX** (chưa có tỉ giá snapshot) cần admin đề xuất + admin khác duyệt. Four-eyes áp dụng cả SUPER_ADMIN (D9 "bắt buộc" thắng bảng §10); SUPER_ADMIN quyết vụ nhỏ ghi `decided_via=superadmin`.
- **Đề xuất four-eyes lưu trên case** (`proposed_*`, migration 0003) vì `decisions` append-only: dòng decision chỉ ghi khi đã duyệt, có cả `decided_by` và `second_approver`. Bác đề xuất → IN_REVIEW, ghi chú lưu thành evidence `staff_only` (không lộ cho các bên).
- **Hai bên cùng chấp nhận** quyết định → CLOSED ngay (D6), không chờ hết window.
- **Signed URL 60s cho staff** xem evidence: token HMAC (khoá dẫn xuất từ `DISPUTE_DATA_KEY`) gắn staff + evidence + hạn; `GET /evidence-links/:token` public qua gateway, audit tên staff khi mở.
- Hoãn: `request-info` (trạng thái AWAITING_INFO chỉ có ở violation → Phase 5); trường "điều khoản vi phạm" trong form quyết định (chờ tài liệu content policy, §11); `/staff/metrics` (Phase 4/9).

### Phase 4 — phân tích & nhánh deterministic (bổ sung)
- **Kiểm tra lại file ở nơi file nằm:** vào ANALYZING, dispute-service publish `dispute.analysis_requested`; **asset-worker** (M03, queue `asset-worker.integrity`) giải mã bản gốc sealed, đọc ZIP, tính canonical hash, quét ClamAV rồi trả `asset.integrity_checked` (sự kiện, không gọi service-to-service). Lỗi KEK/unwrap/ClamAV = hạ tầng ⇒ retry, **không bao giờ** thành bằng chứng; GCM `ErrAuth` = bằng chứng bị sửa.
- **Rules v1** (`internal/rules`, Go thuần, không biết confidence): R3 malware (chỉ khi quét được) → R1 giải mã hỏng → R2 archive hỏng → R1 hash khác. Rule nào khớp ⇒ quyết định `deterministic_rule`, `rule_id=R…@v1`, `decided_by` NULL, **luôn favor_buyer**, vào APPEAL_WINDOW như mọi phán quyết (tiền vẫn chờ). Không khớp ⇒ IN_REVIEW ngay (không chờ `ANALYSIS_TIMEOUT`). Kết quả tới trễ (case đã rời ANALYZING) chỉ lưu cho staff.
- **AI (D1):** `ai.dispute_analyzed` chỉ được lưu (`analyses`, staff-only); không đường code nào từ confidence tới `transition()` — kiểm bằng test AST call-graph (spec 27) đã chạy mutation (gọi trực tiếp và method value đều bị bắt). Khi người quyết, decision ghi `ai_analysis_id` + `ai_agreed` (so recommendation, 'insufficient' = không so) → `/staff/metrics` (chỉ admin): backlog, quá SLA, quyết định theo đường, tỉ lệ AI–người đồng ý.
- Hoãn: R7 (similarity, cần violation → Phase 5); producer `ai.dispute_analyzed` thật (M04 chưa có — hiện chỉ có contract + consumer).

## Hệ quả
- Sửa module đã đóng: M05 (consumer `dispute.resolved`, `dispute.withdrawn`, `dispute.clawback_requested`, `seller.risk_tier_raised`; cạnh `DISPUTED → CLAIM_WINDOW`), M03 (consumer `violation.*`), user-service (consumer `account.suspend_requested`). Mỗi thay đổi ghi phụ lục ADR tương ứng.
- Mở case là bất đồng bộ: FE nhận case_no qua `GET /v1/me/cases` sau khi `POST /orders/:id/dispute` trả 200.
- Chưa có tài liệu content policy v1: seed `policy_versions` là bản nháp, phải thay trước demo (spec §11).

## Tham số `[GIẢ ĐỊNH]` (config, chưa chốt pháp lý)
Seller phản hồi 72h · appeal window 7 ngày · ngưỡng moderator 2.000.000 VND (AVAX: quy đổi khi có tỉ giá snapshot — tạm: vụ AVAX luôn cần admin) · strike hết hạn 12 tháng · evidence 50MB × 10 file/bên · freeze tối đa 7 ngày · similarity freeze 0.95.

## Phụ lục — lịch sử phase
| Phase | Nội dung | Kiểm chứng |
|---|---|---|
| 0 | Đối chiếu spec 06 với code M03/M05/user-service/research; ADR này | CP0 |
| 1 | Skeleton `services/dispute-service` (:8087, /health), migration 0001 (schema `dispute`, append-only trigger, seed `v0-draft`), 2 state machine + `transition()`, hash chain | unit xanh (usecase 90%), migrate up/down/up PG16, smoke 12 ràng buộc SQL, govulncheck 0 reachable, image build |
| 2 | dispute-1: case mở từ `escrow.disputed`; seller accept_refund / offer (fix) / contest; buyer accept/reject; withdraw; tin nhắn; hết hạn 72h → ANALYZING + `seller_silent` (D4); evidence presigned MinIO → hash + MIME thật + ClamAV + AES-GCM + audit xem (migration 0002); dispute-worker (outbox, escalate). **M05:** `escrow.disputed` thêm reason/category, consumer `dispute.resolved`/`dispute.withdrawn`, cạnh `DISPUTED → CLAIM_WINDOW`, actor `dispute_service` + `research_dataset` `withdrawn` (migration 0006). Gateway `/cases*`, `/me/cases`. | integration spec 1,3–7 (6 = fix offer vì split hoãn; 2 và 4 phía escrow: 409 CLAIM_WINDOW_CLOSED, 404), usecase 83.3%, escrow usecase 86.1%; E2E `e2e_dispute.py` 27/27 (RabbitMQ/MinIO/ClamAV thật) |
| 3 | dispute-3: `AdvanceDue`, staff queue/claim/decide/approve, four-eyes, appeal window → CLOSED publish `dispute.resolved`, chấp nhận sớm, signed link 60s (migration 0003). Gateway `/staff/*`, `/evidence-links/:token`. | integration spec 10–14 + claim lock + link, usecase 84.9%; E2E `e2e_dispute.py` 52/52 với escrow thật (quyết định → hết window → escrow hoàn tiền / hoàn tất) |
| 4 | dispute-2: `dispute.analysis_requested` → rules R1/R2/R3 v1 → quyết định deterministic favor_buyer hoặc IN_REVIEW; AI chỉ lưu; `ai_agreed` + `/staff/metrics`. **M03:** asset-worker `CheckIntegrity` (queue `asset-worker.integrity`, publish `asset.integrity_checked`). | integration spec 8, 9, 28 (20 case: 18 so được, 13 đồng ý); spec 27 AST call-graph + mutation; rules 100%, usecase 85.3%; asset-service integrity 7 test; E2E `e2e_dispute.py` 66/66 (bản gốc sealed thật bị sửa trong MinIO → R1 → hoàn tiền); gosec không finding mới, govulncheck 0 reachable |
