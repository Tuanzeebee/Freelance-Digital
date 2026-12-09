# Module 06 — Dispute & Violation: Handover

> **Trạng thái:** HOÀN TẤT — CP0 → CP9 đã duyệt (2026-09-30 → 2026-10-02). CP6: clawback + suspend chờ hết appeal window; CP7: giữ proof public; CP9: manifest k8s thuần (Helm hoãn như M03/M05). Policy đang hiệu lực `v1-draft` là bản tạm, chưa rà soát pháp lý.
> **Đọc file này trước** khi sửa bất cứ gì liên quan tới dispute, report vi phạm, freeze/gỡ asset, strike, appeal hay proof của case, dù người sửa là người hay AI.
> Tài liệu liên quan:
> - Spec: [06_DISPUTE_VIOLATION.md](../06_DISPUTE_VIOLATION.md). Phần nào xung đột thì ADR thắng.
> - Quyết định: [ADR-006](../../docs/decisions/006-dispute-violation.md).
> - Chính sách đang hiệu lực: [content-policy-v1-draft.md](../../docs/policies/content-policy-v1-draft.md) — **bản tạm, chưa rà soát pháp lý**.
> - Vận hành: [RUNBOOK.md](RUNBOOK.md).
> - E2E: [asset-service/test/e2e](../asset-service/test/e2e/README.md) (`e2e_dispute.py`).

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
9. **Chữ ký EIP-712 (verified escrow P5):** role và trạng thái kiểm trước, chữ ký sau, trong cùng transaction; `X-User-Wallet` không bao giờ thay chữ ký. `arbiter_wallets` chỉ thêm và điền một lần, không xoá; `decision_signatures` append-only. Struct ký cố định trong `internal/eip712` có test vector viem; đổi struct = đổi domain `version`.
11. **Strike buyer khiếu nại ác ý (ADR-051 D8):** chỉ tạo qua `RecordBuyerAbuse`, do admin, sau khi vụ CLOSED/FINAL với phán quyết cho seller. Không bao giờ tự động, không gắn vào `decide`/`approve` (tránh đổi struct EIP-712). Lịch sử buyer (`buyer_history`) chỉ cho người đọc; không luật nào dựa vào nó.
12. **Case `post_release` (ADR-053):** mở từ `escrow.claim_opened`, không bao giờ qua rule tự động hay ANALYZING (im lặng/phản đối → IN_REVIEW). Luôn four-eyes (`needsFourEyes`), moderator không quyết được. Số tiền chỉ ở `decisions.amount` / `cases.proposed_amount`, kẹp `1…max_amount` cho `favor_buyer`, 0 cho `favor_seller` (`rulingAmount`); chữ ký dùng trường `amount` có sẵn, không đổi struct.
10. **Một đồng hồ nghiệp vụ:** case, evidence, report dùng `usecase.Clock` (DevClock ở development/test). Không dùng `time.Now()` hay `now()` của DB cho mốc sẽ đem so với hạn; chỉ `deadline` EIP-712, anchoring, khoảng chạy worker, rate limit là giờ thật.

## 2. Việc từng phase

| Phase | Đã làm | Kiểm chứng |
|---|---|---|
| 0 | Đối chiếu spec với code thật M03/M05/user-service → ADR-006 (Q1–Q12): event-only, **hoãn split**, rule v1 chỉ R1/R2/R3/R7 | CP0 duyệt |
| 1 | Skeleton service `:8087`, migration 0001 (schema `dispute`), hai state machine, `transition()`, hash chain SHA-256 | CP1 duyệt |
| 2 | Mở case từ `escrow.disputed`. Seller có 3 lựa chọn: accept_refund / offer fix / contest. Buyer accept/reject offer, withdraw, nhắn tin. Seller im lặng 72h → ANALYZING. Evidence: presigned PUT → hash + MIME + ClamAV + seal. **Sửa M05:** consumer `dispute.resolved`/`dispute.withdrawn`, cạnh `DISPUTED → CLAIM_WINDOW`, migration escrow 0006 | CP2 duyệt; E2E 27/27 |
| 3 | Job `AdvanceDue` chạy mỗi 10s (deadline). Staff queue/claim (TTL 2h)/decide/approve với four-eyes. Appeal window → CLOSED → `dispute.resolved`. Hai bên cùng chấp nhận thì đóng sớm. Signed link 60s. Migration 0003 | CP3 duyệt; E2E 52/52 |
| 4 | `dispute.analysis_requested` → asset-worker kiểm tra lại file → rules R1/R2/R3 → quyết định tự động hoặc IN_REVIEW. AI chỉ được lưu. Thêm `ai_agreed` và `/staff/metrics`. **Sửa M03:** asset-worker `CheckIntegrity` | CP4 duyệt; E2E 66/66 |
| 5 | Violation report (khách xác minh email), gộp case, chính sách freeze D2 + hết hạn/escalate, AI similarity, reject bad-faith → strike, confirm, request-info. Migration 0004. **Sửa M03:** `asset_freezes` + consumer freeze + mỗi consumer một channel riêng. **Sửa user-service:** `profile.kyc_reviewed` | CP5 duyệt; E2E 92/92 (hai lần liên tiếp) |
| 6 | Enforcement: admin đề xuất + admin khác duyệt (four-eyes) → ENFORCED → strike seller → `violation.enforced` (+ `seller.risk_tier_raised`, `account.suspend_requested` theo ngưỡng) → APPEAL_WINDOW, một transaction. System dispute R7 mở từ `escrow.disputed` có `parent_case_id`. **Sửa M03:** gỡ asset (soft delete giữ hash). **Sửa M05:** consumer `violation.enforced` (dispute đơn trong window / clawback holdback) + `seller.risk_tier_raised` (holdback 30%), migration escrow 0007. **Sửa user-service:** consumer `account.suspend_requested` | CP6 duyệt; E2E 111/111 (hai lần liên tiếp) |
| 7 | Timeline + anchoring: dispute-worker gom event chưa anchor thành Merkle root → `anchor.requested` → blockchain-service (khoá anchor duy nhất, không sửa) → `anchor.confirmed/failed`. Migration 0005. `GET /cases/:no/timeline` (các bên + staff), `GET /cases/:no/proof` public (gateway mở riêng). `scripts/verify_proof.py` kiểm độc lập | CP7 duyệt; E2E 118/118 (hai lần liên tiếp) |
| 8 | Appeal: bên thua, 1 lần, evidence mới; admin không phải người quyết ban đầu xét → FINAL. Dispute → `dispute.resolved` theo quyết định mới. Violation giữ nguyên → `closeEnforced`; bị lật → thu hồi strike + `violation.restored` (asset quay lại PAUSED, escrow nhả holdback + đặt lại tier) + R7 về WITHDRAWN. R7 chỉ đóng khi violation cha đã final | CP8 duyệt; E2E 137/137 (hai lần liên tiếp) |
| VE-P5 | Verified escrow P5 (ADR-038 D6, D7; `docs/escrow/01_DESIGN.md` §5, §6): chữ ký EIP-712 cho decide/approve/appeal của staff trên case dispute (`DISPUTE_DECISION_SIGNATURE=required`, mặc định off), sổ ví trọng tài (đăng ký bằng chữ ký domain riêng, admin khác duyệt, thu hồi không xoá), verify lại theo ví hiệu lực lúc nhận, đồng hồ demo theo `dev.clock_advanced` của escrow. Migration 0008. go-ethereum `v1.17.6` (chỉ `crypto`) | Duyệt 06/11. Đầu P6 (`320266e` + migration 0009) thêm salt theo môi trường, chainId từ config, domain lưu theo từng chữ ký; hiệu lực ví theo giờ thật |
| 9 | Hardening: `/metrics` (service + worker, gauge đọc từ DB: backlog theo status, SLA quá hạn, freeze, đồng thuận AI, anchor lag, outbox), dashboard Grafana `dispute.json`, scrape Prometheus, k8s manifest + configmap + secret mẫu, content policy **tạm** `v1-draft` (migration 0006, hash kiểm bằng test), RUNBOOK, k6 đọc, cập nhật spec M05 §6.5/§10 theo event thật | CP9 duyệt; usecase 85.2%, rules 100%; E2E 137/137; k6 200 rps p95 ≤ 3.5 ms; govulncheck 0 reachable; gosec 0 HIGH/MEDIUM |

### Phase 9 chi tiết (vừa làm)
- **Metrics** (`internal/metrics`, stdlib, chép từ escrow + `GaugeVec`): service `/metrics` (HTTP theo route template, kết quả consumer `ok/dropped/requeue/dead`); worker `:9090/metrics` (`WORKER_METRICS_PORT`) — job runs/items, outbox, và gauge vận hành đọc bằng `Store.OpsStats` (2 query) **mỗi lần scrape**, nên replica nào cũng báo cùng số.
- **Dashboard** `monitoring/grafana/dashboards/dispute.json` (uid `freelance-dispute`): SLA quá hạn, case quá hạn lâu nhất, đồng thuận AI–người, asset đang freeze, backlog theo status, anchoring, event vào/ra, job worker, p99 API. Alert gợi ý nằm trong RUNBOOK (Prometheus chưa có `rule_files`, giống M05).
- **Content policy tạm:** `docs/policies/content-policy-v1-draft.md` chỉ mô tả đúng những gì code đang làm, có cảnh báo "chưa rà soát pháp lý". Migration 0006 thêm `v1-draft` (`document_url = repo:<đường dẫn>`, hash SHA-256 của file với xuống dòng LF). `TestPolicy_InForceVersionMatchesItsDocument` fail nếu file bị sửa mà không đổi version. Bản thật = file mới + migration mới (RUNBOOK "Rotating the policy version").
- **k8s:** manifest thuần giống M03/M05 (repo chưa có Helm chart cho service nào ngoài user-service).
- **Load test:** `scripts/k6/dispute_read_load.js` — proof, timeline, chi tiết case, staff queue; ký header danh tính như gateway, mỗi request một moderator/IP mới để không chạm rate limit.

### Phase 8 chi tiết
- **Nộp appeal** (`POST /cases/:no/appeals {reason, evidence_ids}`): chỉ bên thua (favor_buyer/confirm_violation → seller; favor_seller → buyer), chỉ trong APPEAL_WINDOW. Kiểm theo thứ tự: đã appeal → 409 `ALREADY_APPEALED` (một lần/bên, có cả UNIQUE ở DB); sai trạng thái → 409; không phải bên thua → 403; lý do < 100 ký tự hoặc evidence không hợp lệ → 400. Evidence phải là của chính người kháng cáo, đã quét sạch, nộp **sau** quyết định. → APPEALED + `dispute.appealed`. Window cũ hết hạn không đóng case; "chấp nhận sớm" không còn dùng được.
- **Xét:** admin/superadmin, không phải bất kỳ ai đã quyết ở cấp đầu (`decided_by`, `second_approver` của mọi quyết định `initial`). Claim → IN_APPEAL_REVIEW (khoá 2h như Phase 3). Quyết bằng `/staff/cases/:no/decide` → quyết định `stage = appeal`, ghi `appeals.reviewer_id` → FINAL.
- **Sau FINAL:**
  - Dispute: `dispute.resolved` theo quyết định mới (đúng một lần).
  - Violation giữ nguyên: `closeEnforced()` (Phase 6) — `violation.closed` → clawback; suspend nếu đủ ngưỡng.
  - Violation bị lật: thu hồi strike của seller trong vụ; `violation.restored {seller_tier}` (tier tính lại): asset-service bỏ soft delete (vẫn PAUSED, asset chủ tự xoá thì không hồi sinh), escrow nhả holdback ghim (`clawback_skipped`) + đặt lại tier; các R7 còn trong window → WITHDRAWN + `dispute.withdrawn` → đơn về CLAIM_WINDOW. Không có favor_seller tự động (D1).
- **R7 chờ case cha:** system dispute chỉ CLOSED khi violation cha đã CLOSED/FINAL; chưa thì `AdvanceDue` hẹn lại sau 1 phút (`ponytail:`).

### Spec tests của CP8
| # | Test |
|---|---|
| 24 | `TestAppeal_Dispute_GuardsThenOverturnFinal`: không evidence / evidence của người khác / evidence cũ → 400; bên thắng → 403; appeal lần 2 → 409; moderator (người quyết ban đầu) claim → 403. `TestAppeal_Violation_OverturnRestores`: moderator confirm + hai admin enforce đều không xét được appeal → 403. E2E cả hai |
| 25 | Dispute: FINAL + `dispute.resolved` theo quyết định mới, một lần (E2E: escrow COMPLETED). Violation: strike thu hồi, `violation.restored`, R7 WITHDRAWN, không clawback/suspend (E2E: asset quay lại và bán lại được, tier về 0, đơn về CLAIM_WINDOW, không refund). Thêm: giữ nguyên → `violation.closed`, R7 đóng sau đó |

### Phase 7 chi tiết
- **Không có anchor-service mới (D7 giải bằng ADR Q10):** blockchain-service đã giữ khoá anchor duy nhất và gửi tx tuần tự (`sendMu`), nên escrow và dispute không tranh nonce. Mỗi service bỏ qua `batch_id` không phải của mình (`MarkAnchored`/`MarkAnchorFailed` không khớp dòng nào).
- **Cùng lược đồ M05:** `event_hash = sha256(prev || canonical_json)` (canonical không có `actor_id`), leaf `sha256(0x00||h)`, node `sha256(0x01||l||r)`, nút lẻ đẩy lên. `anchor_leaves` append-only; `case_events` vẫn không UPDATE được.
- **Job:** dispute-worker chạy `anchors.Run` mỗi `ANCHOR_INTERVAL` (10', chạy luôn một lần lúc khởi động). Batch chưa xác nhận sau `ANCHOR_RETRY_AFTER` (15') được gửi lại. Anchor lỗi không chặn case.
- **Proof public** (`GET /cases/:case_no/proof`, rate limit 60/phút): event đúng như lúc hash + Merkle path + tx + link explorer. Không có account id, evidence, tin nhắn. Đánh đổi: `case_no` tuần tự nên dò được *có* vụ nào (dạng enum, không biết của ai).
- **Timeline** (`GET /cases/:case_no/timeline`): cùng dữ liệu, chỉ các bên + staff; người lạ 404, qua gateway không đăng nhập 401.
- **Kiểm độc lập:** `scripts/verify_proof.py` (chỉ stdlib) tính lại hash chain (mô phỏng byte-by-byte JSON của Go: UTF-8 giữ nguyên, escape `<>&` và U+2028/2029), Merkle path, rồi đọc tx qua RPC của người kiểm: input == root, sender == địa chỉ anchor công bố. Exit 0 = đã anchor hết, 1 = sai, 2 = còn event chờ anchor.

### Spec tests của CP7
| # | Test |
|---|---|
| 26 | `TestAnchor_EventEditedInDB_ProofFails`: sửa một field → hash chain gãy; kẻ sửa cẩn thận tính lại cả `event_hash` → chain khớp nhưng Merkle root đã anchor không khớp. E2E: sửa `public_summary` của một event qua psql → `verify_proof.py` exit 1 "history edited" |

Thêm: batch + proof + timeline (không lộ account id, người lạ 404), event mới chờ vòng sau, xác nhận ghi một lần (tx thứ hai, failure tới trễ, batch của escrow, root khác, payload hỏng), batch lỗi được gửi lại sau `ANCHOR_RETRY_AFTER`. E2E: anchor thật lên Anvil qua blockchain-service, script verify → exit 0.

### Phase 6 chi tiết
- **Four-eyes (D9):** admin `POST /staff/cases/:no/enforce {rationale}` trên case CONFIRMED → đề xuất lưu trên case (`proposed_*`), case vẫn CONFIRMED. Admin **khác** `POST /staff/cases/:no/approve {decision}`:
  - `approve` → enforce (dưới).
  - `reject` → bỏ đề xuất (ghi chú lưu staff-only), vẫn CONFIRMED.
  - Moderator không đề xuất được. Admin có thể overrule CONFIRMED → REJECTED (`reject_violation`), xoá luôn đề xuất đang chờ.
- **`enforce()` = một transaction** (`internal/usecase/enforcement_usecase.go`): decision (proposer + approver) → ENFORCED → strike `seller_violation` (malware/illegal_content/fraud 3, copyright/trademark 2, other 1) → `violation.enforced` → nếu tổng strike còn hiệu lực ≥ `SELLER_TIER_STRIKES` (2) thì `seller.risk_tier_raised` → APPEAL_WINDOW.
- **Hậu quả không đảo ngược chờ hết appeal window (quyết ở CP6, D6):** khi violation case CLOSED, `closeEnforced()` phát `violation.closed` (escrow clawback) và, nếu tổng strike **lúc đóng** ≥ `SELLER_SUSPEND_STRIKES` (5), `account.suspend_requested`. Gỡ asset, hoàn tiền đơn trong window (qua R7, có window riêng), strike, nâng tier vẫn chạy ngay. Freeze đang có được gỡ **im lặng** (không phát `violation.unfrozen`, vì event đó sẽ relist asset).
- **Không có bảng `enforcement_steps`:** phía dispute là một commit + outbox nên không có trạng thái nửa chừng; phía nhận đều idempotent (CAS/unique). Hai admin duyệt cùng lúc → `FOR UPDATE`, đúng một người thắng.
- **Lệch khỏi ADR Q7:** dispute-service **không** dựng projection đơn. Escrow tự xử lý `violation.enforced` trên dòng đơn đã khoá:
  - Đơn CLAIM_WINDOW → DISPUTED + `escrow.disputed` kèm `parent_case_id` → dispute-service mở `system_dispute` và quyết ngay **R7 favor_buyer** → APPEAL_WINDOW → `dispute.resolved` → hoàn tiền.
  - Đơn COMPLETED còn holdback HELD → **ghim** (`clawback_pending`, job release bỏ qua). Tới `violation.closed` mới clawback `min(giá đơn, phần còn hoàn được)`, holdback trước, reserve phần còn lại (`clawed_back`; holdback đã bị admin vét → `clawback_skipped`). Không phát `dispute.clawback_requested`.
  - `escrow.violation_actions (case_id, order_id)` chặn làm hai lần.
- **System dispute** chỉ mở nếu case cha là violation cùng asset và đã ENFORCED trở đi; sai → lỗi vĩnh viễn (DLQ).
- **Violation case đóng** (hết appeal window) không phát `dispute.resolved`.
- **M03:** `violation.enforced` → soft delete giữ `content_hash` (UNIQUE, không upload lại được), PAUSED, xoá freeze, `asset.delisted` chỉ khi đang LISTED.
- **M05:** `seller.risk_tier_raised` → `escrow.seller_risk` (tier chỉ tăng); đơn mới của seller có tier giữ holdback `RISK_HOLDBACK_BPS` (3000).
- **user-service:** `account.suspend_requested` → `suspended` + thu hồi refresh token + audit; RBAC từ chối tài khoản suspended. Access token đã cấp còn sống ≤ 15'.
- **D3 thưởng reporter:** hoãn sang badge M02 (dữ liệu: report thuộc case ENFORCED).

### Spec tests của CP6
| # | Test |
|---|---|
| 21 | dispute: `TestEnforce_FourEyes_StrikeEventsAndR7` (self-approve 403, strike, event, R7 → window → `dispute.resolved` cho system dispute, violation đóng không có `dispute.resolved`). escrow: `TestViolationEnforced_DisputesWindowOrdersAndClawsBackHeldHoldbacks` (ghim, job release không nhả, clawback chỉ khi `violation.closed`). asset: `TestViolationEnforced_RemovesAssetOnce` + `TestRemoveForViolation_SoftDeleteKeepsHashOnce`. E2E: asset thật bị gỡ, đơn trong window được hoàn qua R7, đơn đã xong chỉ bị ghim tới khi violation đóng rồi mới clawback |
| 22 | dispute: `TestEnforce_Rerun_Idempotent` (hai admin duyệt đồng thời → một thắng; `escrow.disputed` lặp → một system dispute; case cha sai → vĩnh viễn). escrow: redelivery + 4 delivery đồng thời → một hành động/đơn. E2E: publish lại `violation.enforced` → không có gì thêm |
| 23 | dispute: `TestEnforce_StrikeThresholds_TierThenSuspend` (thay `auth.AdminSetStatus` bằng event, ADR Q9). user-service: `TestHandleSuspendRequested_SuspendsRevokesOnce`. escrow: `TestSellerRisk_RaisesHoldbackOnNewOrders`. E2E: seller vẫn active trong appeal window, bị suspended khi violation đóng; đơn sau giữ holdback 30% |

Độ phủ: dispute usecase 84.9%, rules 100%; escrow usecase 85.5%; asset usecase 84.4%; user-service usecase 81.1%. govulncheck 0 reachable (4 service). gosec không có finding trong file đã sửa.

### Phase 5 chi tiết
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
| Đề xuất enforce, `enforce()` (strike, ngưỡng tier/suspend, event), trọng số strike | `internal/usecase/enforcement_usecase.go` |
| System dispute R7 (`openSystemDispute`) | `internal/usecase/case_usecase.go` |
| Vai trò trong case (`roleFor`: reporter được xét trước staff) | `internal/usecase/errors.go` |
| Appeal: nộp, claim/quyết, `restore()`, `parentFinal()` | `internal/usecase/appeal_usecase.go`, `internal/repository/appeals.go` |
| Anchoring (Run/confirmed/failed), proof public, timeline | `internal/usecase/anchor_usecase.go`, `internal/usecase/merkle.go`, `internal/repository/anchors.go` |
| Script kiểm proof độc lập | `scripts/verify_proof.py` |
| Lịch sử khiếu nại của buyer cho staff (ADR-051 D7) | `internal/repository/store.go` (`BuyerHistory`), `Detail` trong `internal/usecase/case_usecase.go` |
| Ghi nhận / thu hồi khiếu nại ác ý của buyer (ADR-051 D8) | `internal/usecase/buyer_abuse_usecase.go`, `internal/repository/buyer_abuse.go` |
| Kháng nghị trong chi tiết vụ (ADR-051 D11) | `Store.Appeals` trong `internal/repository/appeals.go`, `Detail` trong `internal/usecase/case_usecase.go`, `appealViews` trong `internal/handler/handler.go` |
| Web: console staff (kháng nghị, báo cáo, hỏi thêm, đề xuất/duyệt gỡ asset) | `apps/web/app/components/admin/DisputeConsoleView.tsx`, `appealStep`/`violationStep` trong `apps/web/lib/disputes.ts` |
| Web: phía các bên (banner hỏi thêm, tải bằng chứng, kháng nghị) | `apps/web/app/components/marketplace/MyCasesView.tsx`, `askedForInfo`/`downloadEvidence` trong `apps/web/lib/cases.ts` |
| Rule deterministic | `internal/rules/rules.go` |
| Hash EIP-712 (DisputeDecision, ArbiterRegistration), `Recover` (low-s, v 27/28 hoặc 0/1), typed data cho client | `internal/eip712/eip712.go` (+ test vector viem) |
| Kiểm chữ ký trong decide/approve/appeal (`verifySigned`), payload ký, verify lại, sổ ví | `internal/usecase/signature_usecase.go`; gọi từ `staff_usecase.go` (`DecideSigned`, `ApproveSigned`), `appeal_usecase.go` (`decideAppeal`) |
| SQL ví, chữ ký, evidence hash, dev clock | `internal/repository/signatures.go` |
| Đồng hồ nghiệp vụ, `DevClock`, consumer `dev.clock_advanced` | `internal/usecase/clock.go`; bật ở `main.go` + `cmd/dispute-worker` theo `cfg.DevClock` |
| Route chữ ký + ví | `internal/handler/signatures.go` |
| SQL case/event/evidence | `internal/repository/store.go` |
| SQL report, projection, strike, facts để xét freeze | `internal/repository/violation.go` |
| Gửi mail (SMTP/noop) | `internal/email/sender.go` |
| Route, view, `clientIP` (XFF từ gateway), view report (danh tính chỉ staff thấy) | `internal/handler/handler.go` |
| Config/env (fail-closed ở production, gồm cả SMTP) | `internal/config/config.go` |
| Consumer đăng ký | `main.go` (EscrowQueue, AnalysisQueue, ProjectionQueue) |
| Outbox relay + deadline job + server metrics của worker | `cmd/dispute-worker` |
| Metrics (counter/gauge/histogram), middleware HTTP | `internal/metrics/metrics.go`, `internal/handler/metrics.go` |
| Gauge vận hành (backlog, SLA, AI, anchor, outbox) | `internal/repository/ops.go` |
| Schema | `migrations/0001…0009` (0006 = policy `v1-draft`, 0007 = view admin, 0008 = ví + chữ ký + dev clock, 0009 = domain theo từng chữ ký) |
| Dashboard / scrape / k8s | `monitoring/grafana/dashboards/dispute.json`, `monitoring/prometheus/prometheus.yml`, `infrastructure/k8s/{deployments,services,configmaps}/dispute-*` |
| Load test | `scripts/k6/dispute_read_load.js` |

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
- Public (rate limit): `GET /cases/:no/proof` (Merkle proof, chỉ hash + enum).
- Các bên (buyer/seller/reporter): `GET /me/cases`, `GET /cases/:no` (kèm `reports`), `GET /cases/:no/timeline`, `POST /cases/:no/{messages, seller-response, offer-response, withdraw, evidence, accept-decision, appeals}`, `POST /cases/:no/evidence/:id/complete`, `GET /cases/:no/evidence/:id/content`.
- Report: `POST /assets/:asset_id/reports` (khách được phép), `POST /reports/verify-email` (public).
- Staff: `GET /staff/queue` (thêm AWAITING_INFO, CONFIRMED, APPEALED, IN_APPEAL_REVIEW; claim/decide dùng chung cho appeal), `GET /staff/metrics` (admin), `POST /staff/cases/:no/{claim, decide, approve, request-info, enforce}`, `GET /staff/cases/:no/evidence/:id/url`.
  - `decide` với report dùng `outcome=reject_violation|confirm_violation`, kèm `bad_faith_reports: [id]` (chỉ khi reject).
  - ADR-051: `GET /cases/:no` có `appeals` (staff và buyer/seller, không cho reporter; `appellant_id`, `reviewer_id` chỉ staff thấy). `GET /cases/:no` của staff có thêm `buyer_history` (order dispute). `POST /staff/cases/:no/buyer-abuse {rationale}` (admin, vụ CLOSED/FINAL, phán quyết `favor_seller` không phải thoả thuận; 409 `ALREADY_RECORDED`) và `POST /staff/cases/:no/buyer-abuse/revoke {rationale}` (admin khác người ghi nhận).
- Public (có rate limit): `GET /evidence-links/:token`.
- ADR-053: `decide` nhận `amount` (chuỗi số nguyên, chỉ case `post_release`; case khác gửi `amount` → 400). `GET /staff/cases/:no/typed-data` nhận `&amount=` (người duyệt gửi `proposed_amount`). `caseView` có `max_amount`; view staff có `proposed_amount`. `dispute.resolved` thêm `amount`. Code: migration 0010, `usecase/case_usecase.go` (`OpenFromClaim`, `openBuyerCase`, `resolvedAmount`), `staff_usecase.go` (`DecideAmount`, `rulingAmount`), `signature_usecase.go` (`signedAmount`, `DecisionTypedDataAmount`), `state.go` (`postReleaseEdges`). Test: `post_release_integration_test.go`; E2E `e2e_dispute.py` mục ADR-053.
- Chữ ký (P5): `decide` và `approve` nhận thêm `signature: {nonce, deadline, signature, evidence_hash}`. `GET /staff/cases/:no/typed-data?action=decide|approve|appeal_decide&outcome=` (payload để ký), `GET /staff/cases/:no/signatures` (verify lại). Ví: `GET|POST /staff/arbiter-wallets`, `GET /staff/arbiter-wallets/typed-data?wallet=`, `POST /staff/arbiter-wallets/:id/{approve, revoke}` (admin, khác người đăng ký). Lỗi: 400 `SIGNATURE_REQUIRED`/`BAD_SIGNATURE`/`SIGNATURE_EXPIRED`, 403 `SIGNER_NOT_ALLOWED`, 409 `NONCE_REUSED`/`STALE_CASE`/`WALLET_EXISTS`.

**Event** (exchange `fdasmart.events`, outbox):
- Consume:
  - Dispute: `escrow.disputed` (có `parent_case_id` → system dispute R7), `escrow.claim_opened` (ADR-053 → case `post_release`), `asset.integrity_checked`, `ai.dispute_analyzed`.
  - Violation: `ai.violation_checked`.
  - Projection: `asset.listed`, `asset.delisted`, `profile.kyc_reviewed`.
  - Anchoring: `anchor.confirmed`, `anchor.failed` (queue `dispute-service.anchors`).
  - Demo (chỉ development/test): `dev.clock_advanced {offset_seconds}` từ escrow (queue `dispute-service.dev`).
- Publish:
  - Dispute: `dispute.opened`, `dispute.seller_responded`, `dispute.escalated` (có thêm reason `freeze_expired`), `dispute.analysis_requested`, `dispute.decided`, `dispute.resolved`, `dispute.withdrawn`.
  - Violation: `violation.reported`, `violation.frozen` (có `frozen_until`, `reason`), `violation.unfrozen`, `violation.rejected`, `violation.enforced` (`reason` = claim), `violation.closed` (hết appeal window, hoặc appeal giữ nguyên), `violation.restored` (appeal lật; có `seller_tier`).
  - Dispute: `dispute.appealed` (`action` = bên kháng cáo).
  - Seller: `seller.risk_tier_raised` (`tier`, `strike_severity`), `account.suspend_requested`.
  - Anchoring: `anchor.requested` (`batch_id`, `merkle_root`, `leaf_count`).

**Env chính:**
- Thời hạn:
  - `RESPONSE_WINDOW` 72h, `ANALYSIS_TIMEOUT` 30m, `REVIEW_SLA` 48h, `APPEAL_WINDOW` 168h, `CLAIM_TTL` 2h.
  - `FREEZE_MAX` 168h, `INFO_WINDOW` 120h, `STRIKE_TTL` 8760h, `REPORT_VERIFY_TTL` 24h.
- Ngưỡng: `MODERATOR_MAX_VND` 2000000, `EVIDENCE_MAX_BYTES` 50MB, `EVIDENCE_MAX_FILES` 10, `REPORTS_PER_DAY` 3, `SELLER_TIER_STRIKES` 2, `SELLER_SUSPEND_STRIKES` 5 (≥ tier). escrow: `RISK_HOLDBACK_BPS` 3000.
- Anchoring: `ANCHOR_INTERVAL` 10m, `ANCHOR_RETRY_AFTER` 15m, `EXPLORER_URL` (mặc định snowtrace testnet).
- Mail: `SMTP_HOST` (bắt buộc ở production), `SMTP_PORT/FROM/USER/PASS`, `PUBLIC_WEB_URL`.
- Khoá: `DISPUTE_DATA_KEY` (bắt buộc ở production; dẫn xuất ra khoá HMAC cho email/IP và khoá ký link staff).
- Chữ ký: `DISPUTE_DECISION_SIGNATURE` = `off` (mặc định) | `required`; giá trị khác thì không khởi động. Đồng hồ demo chỉ khi `APP_ENV` (đọc thô) là `development` hoặc `test`. Domain EIP-712: `EIP712_CHAIN_ID` (mặc định 43113; phải trùng chain mà web cho ví ký) và salt `keccak256("prova:" + APP_ENV)`. Chữ ký của môi trường khác không verify được. Mỗi chữ ký lưu `chain_id` + `domain_salt` (migration 0009) và verify lại theo giá trị đã lưu. `required` mà `APP_ENV` rỗng thì không khởi động. Hiệu lực ví, `signed_at` và deadline chữ ký theo giờ thật, không theo đồng hồ demo (ADR-038 D6).

Các con số trên đều là tham số `[GIẢ ĐỊNH]`, chưa chốt pháp lý.

## 5. Chạy kiểm tra

- **Unit/integration:** AppControl chặn `go test` trên host, nên chạy trong container `golang:1.26-alpine`. Cần một PG16 mới đã migrate và biến `TEST_DATABASE_URL` (cách làm giống escrow HANDOVER §5). Test dùng id ngẫu nhiên nên chạy lại trên cùng DB vẫn xanh.
- **E2E:** `services/asset-service/test/e2e/e2e_dispute.py` (xem README ở đó).
  - Stack `p3e2e` cần: postgres, rabbitmq, redis, mailhog (API 28025), minio, clamav, asset-service + asset-worker, api-gateway, escrow-service + worker, dispute-service + worker, user-service, **anvil + blockchain-service** (Phase 7).
  - Stack E2E đặt `ANALYSIS_TIMEOUT=60s`, `APPEAL_WINDOW=20s`, `FREEZE_MAX=45s`, `SELLER_SUSPEND_STRIKES=3` (một lần enforce malware vừa nâng tier vừa suspend), `ANCHOR_INTERVAL=1h` cho dispute-worker (E2E restart worker để chạy một vòng anchor — mỗi tx anchor đào một block Anvil).
- **Sửa query asset-service:** chạy lại sqlc (`sqlc.yaml`): `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -w /src sqlc/sqlc:1.27.0 generate`.
- **Load test:** xem đầu file `scripts/k6/dispute_read_load.js` (cần stack có case, ví dụ sau `e2e_dispute.py`).
- **Metrics worker:** `docker run --rm --network p3e2e_default curlimages/curl -s http://dispute-worker:9090/metrics`.
- **Scan:** govulncheck phải mount **cả repo**, vì `go-auth` được `replace` tới `../../packages`.
- **Sau khi sửa code:** chạy `graphify update .`.

## 6. Bẫy đã gặp

- **Trong transaction chỉ đọc qua `tx`, không qua `store`:** `store.X` xin kết nối thứ hai từ pool; khi mọi kết nối đều đang giữ transaction thì treo vĩnh viễn (01/12/2026). Cần đọc thì thêm method trên `Tx`. Test mẫu: pool 1 kết nối, `TestReport_VerifyEmail_OneDBConnection_NoDeadlock`.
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
- **Report mới lên asset đã bị enforce** được nối vào case violation đang mở (APPEAL_WINDOW vẫn là "mở"). Test cần case chưa enforce thì dùng asset khác.
- **Client ClamAV và làm sạch tên file nằm ở `packages/go-filescan`** (từ 2026-10-13, ADR-008 Bước 0). `internal/scan` và `cleanFilename` đã xoá; evidence gọi `filescan.Clamd` và `filescan.CleanFilename`. Hàm này bỏ thêm ký tự định dạng Unicode (nhóm `Cf`: bidi U+202E, zero-width, BOM), nên `invoice<RLO>fdp.exe` không còn hiện thành `invoiceexe.pdf`. Module có `replace => ../../packages/go-filescan`, Dockerfile có `COPY packages/go-filescan/`, govulncheck vẫn phải mount cả repo.
- **clamd bật cờ fail-closed** (`HeuristicAlerts`, `AlertEncrypted`, `AlertOLE2Macros`, `AlertExceedsMax`, `AlertBrokenExecutables`, `MaxRecursion 10` trong `infrastructure/docker/clamav/clamd.conf` + ConfigMap `clamd-config`). File không quét hết được sẽ ra chữ ký `Heuristics.*`, không còn `OK`. Đổi config phải `docker compose … up -d --force-recreate clamav`.
- **`Heuristics.*` không phải malware xác nhận.** Ở evidence, verdict chỉ có clean/infected, nên mọi `Heuristics.*` đều thành `infected` (`evidence_infected`): PDF/zip có mật khẩu, file Office có macro, file vượt giới hạn quét đều bị từ chối (đúng ADR-008 K3). Bên nộp phải gửi bản không mã hoá hoặc ảnh chụp. Ở `asset.integrity_checked`, asset-worker trả `scan_ok=true`, `malware=false` và vẫn giữ `signature` cho staff đọc. Vì vậy R3 (`rules.go`) và freeze `malware_confirmed` (`freeze_policy.go`) chỉ chạy khi có chữ ký malware thật. Asset cũ có macro sẽ không tự hoàn tiền khi quét lại. Chữ ký thật đã thấy trên ClamAV 1.4: `Heuristics.Encrypted.Zip`, `Eicar-Test-Signature`.
- **Source bundle chứa macro bị asset-service từ chối** (`HEURISTIC: Heuristics.OLE2.ContainsMacros`, tên theo tài liệu ClamAV, chưa quan sát trong E2E). Đây là đánh đổi đã chấp nhận, xem HANDOVER M03 §6.
- **Trộn đồng hồ (P5):** quyết định ghi theo giờ demo, evidence ghi theo giờ thật → evidence mới bị coi là "trước quyết định", appeal 400 (E2E, offset chỉ 2 s). Đã sửa: evidence và report cũng dùng `Clock`; test `TestClock_CaseEvidenceReportsShareTheDemoClock`. Helper test `advanceUntil` trả lại đồng hồ cũ, không gán `time.Now`.
- **Down `0008` cố ý từ chối khi đã có ví** (mất sổ ví thì quyết định đã ký không verify lại được). Lệnh down bị từ chối để DB ở trạng thái dirty; khôi phục bằng `migrate ... force 8`.
- **Ví E2E sinh mới mỗi lần chạy:** index `uq_arbiter_address_live` chặn cùng địa chỉ còn sống; `e2e_dispute.py` ký bằng `cast` (Foundry) với khoá ngẫu nhiên.
- **Chữ ký dev trước `320266e` không verify được** (domain chưa có salt). Migration `0009` thêm `chain_id`/`domain_salt` cho mỗi chữ ký và verify theo giá trị đã lưu; dòng cũ có NULL nên báo "không verify được". Dọn **chỉ trên DB dev/E2E** (bỏ qua trigger append-only trong một transaction; không bao giờ chạy trên staging/production):

  ```bash
  docker compose exec -T postgres psql -U freelance -d freelance -v ON_ERROR_STOP=1 <<'SQL'   # stack E2E: docker exec -i p3e2e-postgres-1 ...
  BEGIN;
  SET LOCAL session_replication_role = replica;
  DELETE FROM dispute.decision_signatures WHERE domain_salt IS NULL;
  COMMIT;
  SQL
  ```

  Event `decision_signed` của các case đó vẫn nằm trong hash chain; chỉ dòng chữ ký mất.
- **Clawback thủ công trước đó có thể đã vét hết holdback** (→ CLAWED_BACK); khi đó enforcement không clawback nữa (chỉ đơn còn HELD). Test muốn nhánh clawback thì clawback trước ít hơn holdback.

## 7. Việc còn mở

- **Hoãn:**
  - Split (chia tiền).
  - Captcha cho report của khách.
  - ~~Trang FE `/reports/verify`~~: đã làm (ADR-051 D5), kèm form báo cáo vi phạm ở trang asset (D4).
  - Thông báo: notification-service đã nhận `dispute.*` và `violation.*` (ADR-051 D1–D3). Còn thiếu: người báo cáo (payload chưa có `reporter_ids`), nhắc 24h trước hạn seller trả lời (cùng chỗ P6).
  - Hạn chế buyer có nhiều strike `buyer_abusive_dispute` (ADR-051 việc mở B4.4, cần escrow).
  - Producer thật cho `ai.dispute_analyzed` / `ai.violation_checked` (M04).
  - Trường "điều khoản vi phạm" (chờ content policy).
  - Backfill `dispute.assets` cho asset niêm yết trước khi deploy.
  - escrow-service rate limit theo `c.IP()`.
  - Phase 6: đơn AWAITING_PAYMENT của asset bị gỡ (để hết hạn tự nhiên); đơn đang DISPUTED do buyer mở không gắn R7; burn NFT on-chain; buyer đã mua mất quyền tải; access token còn sống ≤ 15' sau suspend; thưởng reporter (D3) → badge M02.
- **Verified escrow P5 còn mở:** chữ ký cho case `violation` (backlog theo 01_DESIGN §6); trang web ký + đăng ký ví đã có (`apps/web/app/components/admin/DisputeConsoleView.tsx`, `ArbiterWalletsView.tsx`: Prova Admin cho ADMIN, dashboard cho MODERATOR), trang của các bên `apps/web/app/components/marketplace/MyCasesView.tsx`, trang kiểm chứng `/verify` (P9a); `GET /cases/:no` trả thêm `now` (giờ nghiệp vụ) để web đếm ngược đúng khi đồng hồ demo chạy trước; E2E với `DISPUTE_DECISION_SIGNATURE=required` trên stack (P10); `amqp091-go` đã nâng `v1.14.0` (GO-2026-6700, PR #68).
- **Phải làm trước demo/người dùng thật:** policy đang hiệu lực là `v1-draft` (bản tạm, chưa rà soát pháp lý). Cần bản đã rà soát → `v1` (file mới + migration mới, không sửa bản draft).
- **Hoãn ở Phase 9:** Helm chart (dùng manifest thuần như M03/M05); alert rules Prometheus (mới có gợi ý trong RUNBOOK); API gỡ suspend (RUNBOOK có SQL thủ công); load test ghi (report/evidence) và load với dataset lớn (k6 chạy trên ~180 case).
- **Phase 8 chưa xử lý:** seller bị suspend do một vụ *khác* đóng trong lúc vụ này còn tính strike, rồi vụ này bị lật → không tự gỡ suspend (admin gỡ tay); không four-eyes cho appeal vượt ngưỡng tiền.
