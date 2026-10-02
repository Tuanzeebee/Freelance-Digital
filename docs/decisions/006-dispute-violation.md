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
| publish | `dispute.opened`, `dispute.seller_responded`, `dispute.escalated`, `dispute.decided`, `dispute.resolved`, `dispute.withdrawn`, `dispute.appealed`, `violation.reported`, `violation.frozen`, `violation.unfrozen`, `violation.rejected`, `violation.enforced`, `violation.closed`, `violation.restored`, `dispute.clawback_requested`, `seller.risk_tier_raised`, `account.suspend_requested`, `anchor.requested` |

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
- Hoãn: R7 (asset bị gỡ vì vi phạm → Phase 6 enforcement); producer `ai.dispute_analyzed` thật (M04 chưa có — hiện chỉ có contract + consumer).

### Phase 5 — violation report & freeze (bổ sung)
- **Report:** `POST /assets/:asset_id/reports` (gateway: optional auth, đặt trước khối `/assets/*` của asset-service). Người đã đăng nhập → triage ngay (201 + case_no). Khách → report lưu với `case_id` NULL, email chỉ lưu dạng HMAC + bản mã AES-GCM, link một lần (chỉ lưu SHA-256 của token, 24h) gửi qua SMTP (Mailhog local); trang web POST token về `POST /reports/verify-email` (không để GET xác nhận — trình quét mail tự mở link). **FE trang `/reports/verify` chưa làm.**
- **Nguồn dữ liệu (event-only, Q1):** asset → seller từ `asset.listed/delisted` (bảng `dispute.assets`; asset niêm yết trước khi có dispute-service cần backfill khi deploy); KYC từ event mới **`profile.kyc_reviewed`** của user-service (phát trong cùng transaction duyệt KYC).
- **Gộp case:** khoá advisory theo asset + index `one_open_violation_per_asset` → một case mở/asset, report sau nối vào (`report_merged`).
- **Chống lạm dụng (§7.2):** 3 report/ngày theo tài khoản-hoặc-email và theo IP client; seller không report asset của mình (403); buyer đang có dispute mở trên asset phải dùng dispute (409 `USE_DISPUTE`). IP lấy từ `X-Forwarded-For` do gateway đóng dấu — **sửa bug có sẵn:** dispute-service trước đây dùng `c.IP()` = IP gateway. **Captcha hoãn** (chưa có nhà cung cấp; email link + rate limit là lớp chặn v1).
- **Freeze (D2 §7.1)** là cờ song song (`frozen_until`), không phải trạng thái; luật trong `usecase/freeze_policy.go` (không đặt trong `rules` vì dùng xác suất AI): malware do scanner xác nhận · KYC rights holder + similarity AI ≥ 0.95 · ≥ 3 report độc lập (min(người report, IP)). Reporter có ≥ 3 strike bad-faith còn hiệu lực không được tính. Mỗi case freeze **tối đa một lần**; quá `FREEZE_MAX` (7 ngày) chưa xử lý → tự gỡ + `escalated_at` + `dispute.escalated` (reason `freeze_expired`). Freeze không bao giờ chuyển trạng thái case — test 27 nay canh cả `similarity`.
- **Malware:** spec §7.1 nói "gỡ ngay"; v1 freeze + đưa vào hàng đợi, gỡ vĩnh viễn là enforcement (Phase 6, admin + four-eyes).
- **M03:** consume `violation.frozen/unfrozen` (bảng `asset_freezes`, migration 0007): freeze = PAUSED + `asset.delisted` (escrow ngừng bán, search gỡ) chỉ khi đang LISTED; seller không relist được (409 `ASSET_FROZEN`, CAS SQL chặn cả race); gỡ freeze chỉ relist nếu freeze là thứ đã gỡ nó. Kèm sửa nợ M03 "consumer dùng chung channel": mỗi consumer một channel riêng (như escrow) — E2E bắt được consumer zombie giữ message `asset-worker.integrity`.
- **Quyết định:** moderator `reject_violation` (kèm `bad_faith_reports` → strike reporter: tài khoản hoặc email hash của khách; gỡ freeze; `violation.rejected`) hoặc `confirm_violation` → CONFIRMED chờ admin enforce (Phase 6). `request-info` → AWAITING_INFO (5 ngày) cho seller hoặc reporter có tài khoản; bên được hỏi nhắn tin hoặc hết hạn → IN_REVIEW.
- Hoãn: captcha; thông báo seller/reporter (notification-service chưa consume `violation.*`); producer `ai.violation_checked` thật (M04).

### Phase 6 — enforcement (bổ sung)
- **Four-eyes (D9) cho mọi enforcement:** admin `POST /staff/cases/:no/enforce {rationale}` trên case CONFIRMED → đề xuất lưu trên case (`proposed_*`, như Phase 3), case vẫn CONFIRMED; admin **khác** `approve` → enforce; `reject` → bỏ đề xuất, vẫn CONFIRMED. Admin có thể overrule CONFIRMED → REJECTED (`reject_violation`, kể cả khi đang có đề xuất); moderator không.
- **Saga = một transaction + outbox, không có bảng `enforcement_steps`:** phía dispute, `enforce()` ghi decision (proposer + approver) → ENFORCED → strike `seller_violation` (trọng số theo claim: malware/illegal_content/fraud 3, copyright/trademark 2, other 1) → enqueue `violation.enforced` (+ `seller.risk_tier_raised` khi tổng trọng số strike còn hiệu lực ≥ `SELLER_TIER_STRIKES`=2) → APPEAL_WINDOW, **cùng một commit**. Không có trạng thái "nửa chừng" để chạy lại; hai admin duyệt đồng thời → `SELECT … FOR UPDATE` cho đúng một người thắng. Phía nhận idempotent bằng CAS/unique: asset (`deleted_at IS NULL`), escrow (`violation_actions` PK `(case_id, order_id)`), dispute (`one_case_per_order`), user (`status IN (active, pending_profile)`). Freeze (nếu có) được gỡ **im lặng** — phát `violation.unfrozen` sẽ relist asset sắp bị gỡ.
- **Lệch khỏi Q7 (quan trọng):** dispute-service **không** dựng projection đơn. Escrow — nơi giữ dữ liệu đơn chuẩn — tự xử lý `violation.enforced` trong một transaction: đơn còn **CLAIM_WINDOW** → `DISPUTED` (actor `dispute_service`) + `escrow.disputed` kèm `parent_case_id` → dispute-service mở `system_dispute` (ANALYZING, không có opener) và quyết ngay **R7_ASSET_REMOVED_FOR_VIOLATION@v1 favor_buyer** → APPEAL_WINDOW → `dispute.resolved` → hoàn tiền như mọi vụ; đơn **COMPLETED còn holdback HELD** → chỉ **ghim** holdback (`violation_actions.action = clawback_pending`; job release bỏ qua, kiểm cả trong transaction release). Vì vậy **không phát `dispute.clawback_requested`**. Lý do: projection sẽ đua với chính escrow (đơn vừa COMPLETED/REFUNDED giữa hai event); escrow quyết trên dòng đã khoá thì không đua.
- **Hậu quả không đảo ngược chờ hết appeal window (D6, quyết ở CP6):** gỡ asset + hoàn tiền đơn trong window (qua system dispute, vốn có window riêng) + strike + nâng tier holdback chạy ngay lúc enforce (bảo vệ buyer, đảo ngược được). **Clawback và suspend** chỉ chạy khi violation case **CLOSED**: `close()` phát `violation.closed` → escrow clawback các holdback đã ghim `min(giá đơn, phần payment còn hoàn được)`, holdback trước, quỹ reserve phần còn lại (dùng chung `clawback()` với seam admin), holdback đã bị admin vét trong lúc chờ → `clawback_skipped`; và nếu tổng strike còn hiệu lực **tại lúc đóng** ≥ `SELLER_SUSPEND_STRIKES`=5 thì phát `account.suspend_requested` (appeal Phase 8 thu hồi strike thì không suspend).
- dispute-service chỉ nhận `escrow.disputed` có `parent_case_id` nếu case cha là violation **cùng asset** và đã ENFORCED (hoặc sau đó); sai → lỗi vĩnh viễn (DLQ), không mở case.
- **M03:** consume `violation.enforced` → soft delete **giữ `content_hash`** (UNIQUE ⇒ không upload lại được đúng gói đó), PAUSED, xoá freeze, `asset.delisted` chỉ khi đang LISTED. Bản ghi on-chain giữ nguyên (lịch sử).
- **M05:** consume `violation.enforced` (trên) và `seller.risk_tier_raised` → `escrow.seller_risk` (tier chỉ tăng); đơn mới của seller tier > 0 giữ holdback `RISK_HOLDBACK_BPS` (3000) nếu policy giữ ít hơn (M05 D5b). Migration escrow 0007.
- **user-service:** consume `account.suspend_requested` → `suspended` + thu hồi mọi refresh token + audit `account.suspended`; RBAC `CheckPermission` từ chối tài khoản suspended. Access token đã cấp còn sống tối đa 15'.
- Đóng violation case (hết appeal window) **không** phát `dispute.resolved` — tiền đi theo từng đơn (`dispute.resolved` của system dispute, `violation.closed` cho clawback).
- **D3 (thưởng reporter) hoãn sang badge M02:** dữ liệu đã có (report thuộc case ENFORCED).
- Hoãn / chưa xử lý: đơn AWAITING_PAYMENT của asset bị gỡ (hết hạn tự nhiên — offer đã delisted); đơn đang DISPUTED do buyer mở không được gắn R7 (vụ đó tự đi tiếp); burn NFT on-chain; appeal / restore (`violation.restored`) → Phase 8; buyer đã mua mất quyền tải sau khi asset bị gỡ.

### Phase 7 — timeline & anchoring (bổ sung)
- **D7 giải bằng Q10, không có anchor-service mới:** blockchain-service đã là **người giữ khoá anchor duy nhất** (M05 Phase 6) và gửi tuần tự (`sendMu`), nên escrow và dispute không bao giờ tranh nonce. Contract `anchor.requested {batch_id, merkle_root, leaf_count}` → `anchor.confirmed/failed` không biết nguồn; mỗi service bỏ qua `batch_id` không phải của mình. blockchain-service **không sửa**.
- **Cùng lược đồ với M05** để một người kiểm tra chỉ cần học một lần: `event_hash = sha256(prev || canonical_json)` (đã có từ Phase 1, canonical **không** chứa `actor_id`), leaf `sha256(0x00||event_hash)`, node `sha256(0x01||l||r)`, nút lẻ được đẩy lên. Batch/leaf ở `dispute.anchor_batches/anchor_leaves` (migration 0005; leaf append-only); `case_events` vẫn không UPDATE. dispute-worker chạy `ANCHOR_INTERVAL` (10'), batch chưa xác nhận sau `ANCHOR_RETRY_AFTER` (15') được gửi lại; anchor chậm/lỗi không chặn trạng thái case.
- **`GET /cases/:case_no/proof` public** (spec §9.1, gateway mở riêng route này, rate limit 60/phút): event đúng như đã hash (action, vai trò, trạng thái, `payload_hash`, `public_summary`, thời gian) + Merkle path + tx. Không có account id, nội dung evidence hay tin nhắn. `public_summary` chỉ ghép enum, mã case, vai trò (đã rà). **Đánh đổi chấp nhận:** `case_no` tuần tự nên người ngoài dò được *có* vụ nào và diễn biến dạng enum (không biết của ai, asset nào).
- **`GET /cases/:case_no/timeline`** cho các bên + staff: cùng dữ liệu, người lạ 404.
- **Kiểm độc lập:** `services/dispute-service/scripts/verify_proof.py` (stdlib) tự tính lại hash chain (mô phỏng byte-by-byte JSON của Go), Merkle path, rồi đọc tx qua RPC của chính người kiểm (input == root, sender == địa chỉ anchor công bố).

### Phase 8 — appeal (bổ sung)
- **Ai, khi nào:** chỉ **bên thua** của quyết định đang hiệu lực (favor_buyer/confirm_violation → seller; favor_seller → buyer), chỉ trong APPEAL_WINDOW, **một lần mỗi bên** (`UNIQUE (case_id, party)` → 409 `ALREADY_APPEALED`), lý do ≥ 100 ký tự và ≥ 1 evidence **mới**: của chính người kháng cáo, đã quét sạch, nộp **sau** quyết định (sai → 400). `POST /cases/:no/appeals` → APPEALED + `dispute.appealed`. Hai bên không còn "chấp nhận sớm" được nữa; window cũ hết hạn không đóng case.
- **Ai xét (§10):** chỉ admin/superadmin, **không phải** người đã quyết ở cấp đầu (`decided_by` và `second_approver` của mọi quyết định `stage = initial` — gồm moderator confirm và hai admin enforce). Claim (TTL 2h như Phase 3) → IN_APPEAL_REVIEW; quyết bằng `/staff/cases/:no/decide` như thường → quyết định `stage = appeal` → **FINAL**. Không four-eyes thêm: người xét đã là cặp mắt thứ hai, khác người quyết ban đầu.
- **Hiệu lực:** dispute → `dispute.resolved` theo quyết định mới, đúng một lần (CLOSED không bao giờ xảy ra khi đã APPEALED). Violation **giữ nguyên** → `closeEnforced` (Phase 6: `violation.closed` → clawback, suspend nếu đủ ngưỡng). Violation **bị lật** → thu hồi strike của seller trong vụ, `violation.restored {seller_tier}` (tier tính lại từ strike còn hiệu lực): asset-service khôi phục asset (bỏ soft delete, vẫn PAUSED, seller tự đăng lại; asset bị chủ xoá — hash đã xoá — không bị hồi sinh), escrow nhả holdback đang ghim (`clawback_skipped`, job release trả bình thường) và đặt lại tier.
- **System dispute R7 phụ thuộc case cha:** R7 chỉ đúng khi violation đứng vững, nên system dispute **chỉ CLOSED (tiền đi) khi violation cha đã CLOSED/FINAL** (kiểm lại mỗi phút). Violation bị lật → các R7 còn trong window chuyển **WITHDRAWN** (cạnh mới `APPEAL_WINDOW → WITHDRAWN`) + `dispute.withdrawn` → đơn về CLAIM_WINDOW, buyer vẫn tự mở dispute được nếu có lý do thật. Không có quyết định favor_seller tự động (D1). R7 mà seller đã tự kháng cáo thì để admin xét.
- Chưa xử lý: seller bị suspend vì một vụ *khác* đóng trong lúc vụ này còn tính strike, rồi vụ này bị lật → không tự gỡ suspend (admin gỡ tay); không four-eyes cho appeal vượt ngưỡng tiền.

### Phase 9 — hardening (bổ sung)
- **Content policy tạm `v1-draft`:** pháp lý viết sau (yêu cầu ở CP8 → Phase 9). `docs/policies/content-policy-v1-draft.md` chỉ mô tả đúng hành vi code hiện có và ghi rõ "chưa rà soát pháp lý". Migration 0006 thêm version với `document_url = repo:<path>` và `document_hash` = SHA-256 của file với xuống dòng LF (để checkout CRLF trên Windows vẫn ra cùng hash). Test `TestPolicy_InForceVersionMatchesItsDocument` khoá file và hash với nhau. Bản thật luôn là **file mới + migration mới**: quyết định cũ vẫn trỏ đúng văn bản mà nó đã dựa vào.
- **Metrics:** cùng exporter stdlib với escrow (không thêm dependency), thêm `GaugeVec`. Gauge vận hành (backlog theo status, SLA quá hạn, freeze, đồng thuận AI, anchor lag, outbox) do dispute-worker đọc từ Postgres lúc scrape, không giữ trạng thái trong process. Dashboard staff ở Grafana (`dispute.json`); `/staff/metrics` (Phase 4) vẫn là bản trong app.
- **Hạ tầng:** manifest k8s thuần giống M03/M05; **Helm hoãn** (repo chỉ có chart user-service). Alert rules chỉ là gợi ý trong RUNBOOK (Prometheus chưa có `rule_files`).
- **Spec M05 §6.5/§10** cập nhật theo hợp đồng event thật (bỏ gRPC `OpenDispute`, `split`, `asset.frozen/slashed`); payload đã đối chiếu với consumer của escrow và asset-service.

## Hệ quả
- Sửa module đã đóng: M05 (consumer `dispute.resolved`, `dispute.withdrawn`, `violation.enforced` — thay `dispute.clawback_requested`, xem Phase 6 —, `seller.risk_tier_raised`; cạnh `DISPUTED → CLAIM_WINDOW`), M03 (consumer `violation.*`), user-service (publish `profile.kyc_reviewed`; consumer `account.suspend_requested`). Mỗi thay đổi ghi phụ lục ADR tương ứng.
- Mở case là bất đồng bộ: FE nhận case_no qua `GET /v1/me/cases` sau khi `POST /orders/:id/dispute` trả 200.
- Content policy đang hiệu lực là `v1-draft` (bản tạm, Phase 9) — phải thay bằng bản đã rà soát pháp lý trước demo công khai (spec §11).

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
| 5 | dispute-4,5,7: report (khách xác minh email), gộp case, freeze policy D2 + hết hạn/escalate, AI `ai.violation_checked` (chỉ lưu + có thể freeze), reject bad-faith → strike, confirm → CONFIRMED, request-info (migration 0004). **M03:** `asset_freezes` (migration 0007) + consumer `violation.frozen/unfrozen` + channel riêng mỗi consumer. **user-service:** `profile.kyc_reviewed`. Gateway: `/assets/:id/reports`, `/reports/verify-email`. | integration spec 15–20 + race 8 report đồng thời → 1 case; test 27 mở rộng similarity + mutation; usecase 85.0%, rules 100%; asset-service SQL freeze test; E2E `e2e_dispute.py` 92/92 hai lần liên tiếp (Mailhog, asset thật PAUSED/LISTED, escrow ngừng/bán lại, hết hạn 45s); gosec không finding mới, govulncheck 0 reachable |
| 6 | dispute-6: enforcement four-eyes (`/staff/cases/:no/enforce` + approve), `enforce()` một transaction (decision, ENFORCED, strike có trọng số, `violation.enforced`, `seller.risk_tier_raised`, APPEAL_WINDOW); đóng violation → `violation.closed` + `account.suspend_requested` (CP6: hậu quả không đảo ngược chờ appeal window), system dispute R7 từ `escrow.disputed{parent_case_id}`. **M05:** consumer `violation.enforced` (dispute đơn trong window / ghim holdback HELD), `violation.closed` (clawback), `seller.risk_tier_raised` (`RISK_HOLDBACK_BPS`), migration 0007. **M03:** gỡ asset (soft delete giữ hash). **user-service:** suspend + thu hồi refresh token, RBAC chặn suspended. | integration spec 21–23 (race hai admin, redelivery, 4 delivery đồng thời ở escrow); dispute usecase 84.9%, rules 100%, escrow usecase 85.5%, asset usecase 84.4% + SQL test, user-service usecase 81.1%; E2E `e2e_dispute.py` 111/111 hai lần liên tiếp; gosec không finding trong file sửa, govulncheck 0 reachable (4 service) |
| 7 | dispute-8: anchoring case events qua blockchain-service sẵn có (migration 0005, dispute-worker job, consumer `anchor.confirmed/failed`), `GET /cases/:no/timeline` (các bên + staff), `GET /cases/:no/proof` public (gateway), `scripts/verify_proof.py`. | integration spec 26 (sửa field → chain gãy; sửa cả hash → Merkle gãy) + batch/proof/timeline/xác nhận một lần/batch của escrow/gửi lại; dispute usecase 85.4%, rules 100%, gateway proxy 92.2%; E2E `e2e_dispute.py` 118/118 hai lần liên tiếp (anchor thật lên Anvil, `verify_proof.py` exit 0, sửa DB → exit 1); gosec không finding trong file sửa, govulncheck 0 reachable |
| 8 | dispute-9: appeal (bên thua, 1 lần, evidence mới), admin không phải người quyết ban đầu xét, FINAL → `dispute.resolved` / `closeEnforced` / `violation.restored`; R7 chờ case cha, bị lật → WITHDRAWN. **M03:** consumer `violation.restored` (khôi phục asset, PAUSED). **M05:** consumer `violation.restored` (nhả holdback ghim, đặt lại tier). | integration spec 24, 25 (dispute lật; violation lật → restore; giữ nguyên → closeEnforced; R7 chờ case cha); dispute usecase 84.6%, escrow 85.5%, asset 84.4% + SQL restore test; E2E `e2e_dispute.py` 137/137 hai lần liên tiếp; gosec không finding trong file sửa, govulncheck 0 reachable |
| 9 | Hardening: metrics service + worker (gauge từ DB), dashboard Grafana, scrape Prometheus, k8s manifest, content policy tạm `v1-draft` (migration 0006 + test hash), RUNBOOK, k6 đọc, spec M05 §6.5/§10 theo event thật | usecase 85.2%, rules 100%; E2E 137/137; k6 200 rps p95 ≤ 3.5 ms, p99 ≤ 4.5 ms, 0 lỗi; govulncheck 0 reachable; gosec 0 HIGH/MEDIUM (2 LOW G104) |
