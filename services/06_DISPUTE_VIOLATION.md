# FDASmart — Backend Spec: Module 06 — Dispute & Violation

> **Đối tượng đọc:** Claude Code (implementer) + Tuan (reviewer) + hội đồng (§1, §6, §12)
> **Service:** `services/dispute-service` (Go 1.22 + Fiber v2) + `dispute-worker`
> **Phạm vi:** 9 features `dispute-1` → `dispute-9`, **viết lại theo kiến trúc Prova** (không smart contract cho tiền/stake)
> **Phụ thuộc:** M01 Auth, M02 Profile, M03 Asset (**Tuan tự làm — interface thật cần đối chiếu ở Phase 0**), M05 Escrow
> **Phụ thuộc chưa có spec:** M04 AI Services, verifier (Prova-M11/M13), M08 Notification
> **Version:** v1 — Draft chờ sign-off 9 open decisions ở §12
> **Nguyên tắc:** Phase-gated. Dừng ở mỗi 🛑 CHECKPOINT, chờ `approved`.

---

## 0. Nguồn & độ tin cậy

| Nguồn | Trạng thái |
|---|---|
| `feature-list.jsx` dispute-1..9 | Đã đọc. Các lệnh on-chain `raiseDispute()`, `resolveDispute()`, `reportViolation()`, `slashSeller()`, `rejectViolation()` **không dùng** — mâu thuẫn kiến trúc Prova (chain chỉ anchor). |
| Ghi chú Prova | Đã đọc: chain chỉ anchor; không stake crypto; M26 "deterministic branch" nằm ở Tier 2; "automated decision liability", "content hosting liability", "Nghị định 13/2023" là **vùng pháp lý chưa có bằng chứng**; **thiếu tài liệu content policy/governance**. |
| `00_TONG_HOP_RESEARCH_VA_LO_TRINH.md` | Chưa đọc được. Chỗ phụ thuộc đánh dấu `[GIẢ ĐỊNH]`. |
| M03 do Tuan tự viết | Spec 03 cũ của mình **không còn là tham chiếu**. Mục §9.2 liệt kê M06 **cần gì** từ asset-service; Phase 0 đối chiếu với code thật. |
| Đánh số | M06 = thứ tự feature-list. `Prova-M26` = module trong hệ 35 module của Prova. `[GIẢ ĐỊNH]`: Prova-M26 là module giải quyết tranh chấp và "deterministic branch" là nhánh tự động dựa trên bằng chứng tất định — **cần Tuan xác nhận**, vì §6 dựa vào giả định này. |

---

## 1. Tư duy thiết kế

### 1.1 M06 quyết định, M05 giữ tiền
Dispute-service **không bao giờ chạm tiền**. Nó ra quyết định (`favor_buyer | favor_seller | split`) rồi publish `dispute.resolved`. Escrow (M05 §6.5) thực thi. Tách như vậy để:
- Không có đường tắt nào từ "moderator bấm nút" tới "tiền đi ra" mà bỏ qua state machine + ledger của M05.
- Ai review luồng tiền chỉ cần đọc M05.

### 1.2 Hai loại vụ việc khác nhau hoàn toàn
| | **Dispute** (dispute-1,2,3,8,9) | **Violation report** (dispute-4,5,6,7) |
|---|---|---|
| Ai mở | Buyer của 1 đơn cụ thể | Bất kỳ ai, kể cả guest |
| Gắn với | `order_id` | `asset_id` |
| Câu hỏi | "Hàng có đúng mô tả / có chạy không?" | "Asset này có vi phạm bản quyền/chính sách không?" |
| Kết quả | Tiền về ai (qua M05) | Asset bị gỡ hay giữ; seller bị phạt hay không |
| Thời hạn | Trong claim window (M05) | Bất kỳ lúc nào |

Hai loại dùng chung hạ tầng (evidence, timeline, hàng đợi moderator, anchoring) nhưng **state machine và bảng riêng**. Đừng gộp làm một.

### 1.3 Không có stake → "slash" nghĩa là gì
Feature-list: *"slashSeller() → Burn NFT + Slash stake + Thưởng reporter"*. Không còn stake crypto (M05 D5), nên slash = tổ hợp các hậu quả off-chain:
1. Gỡ asset vĩnh viễn (asset-service).
2. Đơn còn trong claim window của asset đó → mở dispute hệ thống, mặc định hoàn tiền buyer.
3. Đơn đã COMPLETED nhưng holdback còn giữ → clawback từ holdback (M05 §6.4).
4. Seller nhận 1 strike; đủ ngưỡng → tăng holdback tier (M05 D5) → rồi suspend tài khoản (M01 `auth.AdminSetStatus`).
5. Reporter: thưởng **không bằng tiền** ở v1 (D3).

### 1.4 AI khuyến nghị, con người (hoặc luật tất định) quyết định
Feature-list: *"Auto-resolve nếu confidence ≥ 85%"*. Spec này **không làm** như vậy (D1). Lý do ngắn:
- "Confidence 85%" của một model chưa hiệu chỉnh (uncalibrated) không có nghĩa là đúng 85% số lần — không bảo vệ được trước hội đồng.
- Quyết định tự động làm di chuyển tiền là vùng **automated decision liability** mà Prova ghi là chưa có bằng chứng pháp lý.
- Thay bằng **nhánh tất định** (§6): chỉ tự động khi bằng chứng là **sự thật kiểm tra lại được** (file hỏng, hash không khớp, không build được trong sandbox, có malware), không phải xác suất.
- Mọi khuyến nghị AI vẫn được ghi lại cạnh quyết định của người → đo **tỉ lệ đồng thuận AI–người**. Đây là số liệu thực nghiệm tốt cho báo cáo, và là căn cứ nếu sau này muốn mở rộng tự động hoá.

---

## 2. Feature mapping

| ID | Feature-list ghi | Spec này làm | Priority | Phase |
|---|---|---|---|---|
| dispute-1 | raiseDispute() + upload bằng chứng | Mở dispute trên đơn trong claim window → gọi `escrow.OpenDispute` → evidence + trao đổi 2 bên | P0 | 2 |
| dispute-3 | Admin resolve → resolveDispute() | Moderator/admin ra quyết định có lý do bắt buộc → `dispute.resolved` → M05 | P0 | 3 |
| dispute-2 | AI auto-analyze, auto ≥85% | AI phân tích + khuyến nghị; tự động **chỉ** qua nhánh tất định | P0 | 4 |
| dispute-4 | reportViolation() → freeze | Report vi phạm (kể cả guest) → freeze **theo chính sách** (D2), không freeze mọi report | P0 | 5 |
| dispute-5 | AI verify vi phạm | AI similarity asset bị report vs bản gốc người report đưa → khuyến nghị | P0 | 5 |
| dispute-7 | rejectViolation() → unfreeze | Bác report → unfreeze → báo reporter; report ác ý → strike reporter | P0 | 5 |
| dispute-6 | slashSeller() | Enforcement off-chain §1.3 | P0 | 6 |
| dispute-8 | Timeline + on-chain proof | Timeline append-only, hash chain, anchor qua anchor-service (D7) | P1 | 7 |
| dispute-9 | Appeal | Kháng cáo 1 lần/bên, người xét khác người xử ban đầu | P2 | 8 |

---

## 3. Ranh giới service

```
api-gateway ─▶ dispute-service (HTTP; X-Account-* ký HMAC như M02-D6)
                 ├─▶ PostgreSQL schema `dispute`      (chỉ dispute-service ghi)
                 ├─▶ MinIO bucket `dispute-evidence`  (private, mã hoá, malware scan)
                 ├─▶ gRPC escrow-service (M05)        OpenDispute, GetOrder, ListOpenOrdersByAsset
                 ├─▶ gRPC asset-service (M03)         GetAsset, Freeze, Unfreeze, Remove (§9.2)
                 ├─▶ gRPC ai-service (M04, Python)    AnalyzeDispute, CheckViolation (async)
                 ├─▶ gRPC verifier (Prova-M11/M13)    RerunVerification (async)
                 ├─▶ gRPC auth-service (M01)          AdminSetStatus (suspend)
                 ├─▶ gRPC profile-service (M02)       tên hiển thị, KYC status (ưu tiên report từ rights holder đã KYC)
                 └─▶ RabbitMQ                         outbox publish + consume
dispute-worker ─▶ timeout phản hồi seller, SLA hàng đợi, đóng appeal window, gửi anchor
```

---

## 4. State machines

### 4.1 Dispute (gắn đơn)
```
OPEN ──▶ AWAITING_SELLER (seller có 72h [GIẢ ĐỊNH] để phản hồi)
   seller "đồng ý hoàn tiền"            ──▶ RESOLVED(favor_buyer, by=agreement)
   seller đề xuất (sửa / hoàn 1 phần)   ──▶ NEGOTIATING ──buyer chấp nhận──▶ RESOLVED(by=agreement)
                                                         ──buyer từ chối──▶ ANALYZING
   seller phản bác                      ──▶ ANALYZING
   hết 72h không phản hồi               ──▶ ANALYZING (cờ seller_silent — D4)
   buyer rút dispute                    ──▶ WITHDRAWN                       [terminal; M05 quay lại CLAIM_WINDOW, không gia hạn]

ANALYZING (AI + verifier rerun chạy song song, timeout 30p → vẫn đi tiếp, ghi thiếu)
   nhánh tất định khớp luật (§6)        ──▶ RESOLVED(by=deterministic_rule)
   còn lại                              ──▶ IN_REVIEW (vào hàng đợi moderator)

IN_REVIEW ── moderator nhận vụ (lock) ──▶ quyết định ──▶ RESOLVED(by=moderator|admin)

RESOLVED ──▶ APPEAL_WINDOW (7 ngày [GIẢ ĐỊNH], D6)
   không ai kháng cáo / cả 2 bên chấp nhận ──▶ CLOSED   → publish dispute.resolved (tiền đi từ đây)
   1 bên kháng cáo (dispute-9)             ──▶ APPEALED ──▶ IN_APPEAL_REVIEW ──▶ FINAL → publish dispute.resolved
```
**Điểm then chốt:** `dispute.resolved` chỉ publish ở `CLOSED` hoặc `FINAL` — tức tiền không di chuyển rồi phải kéo lại khi kháng cáo thắng (D6). Ngoại lệ: `by=agreement` → CLOSED ngay (cả hai đã đồng ý, không có gì để kháng cáo).

### 4.2 Violation report (gắn asset)
```
SUBMITTED ─(guest: xác minh email)─▶ TRIAGE
TRIAGE: trùng report đang mở cho cùng asset → gộp vào case có sẵn (case_id), không tạo case mới
     ─▶ ANALYZING (AI CheckViolation)
          áp chính sách freeze (D2) → có thể FROZEN song song
     ─▶ IN_REVIEW (moderator)
          ├─ reject         ──▶ REJECTED  → unfreeze nếu đang freeze; report ác ý → strike reporter
          ├─ confirm        ──▶ CONFIRMED → yêu cầu admin (slash chỉ admin — feature-list)
          └─ cần thêm info  ──▶ AWAITING_INFO (reporter / seller, 5 ngày) ──▶ IN_REVIEW
CONFIRMED ── admin duyệt ──▶ ENFORCED (§1.3 chạy) ──▶ APPEAL_WINDOW (seller) ──▶ CLOSED | APPEALED
```
Seller luôn được **thông báo + quyền phản hồi** (counter-notice) trước khi ENFORCED, trừ trường hợp malware (gỡ ngay).

### 4.3 Quy tắc chung
- `transition()` duy nhất + bảng cạnh hardcode + `SELECT ... FOR UPDATE` (như M05).
- Mọi transition ghi `case_events` append-only có hash chain (§8).
- Mỗi quyết định ghi `policy_version` đang áp dụng (§11 — content policy).

---

## 5. Data model (PostgreSQL, schema `dispute`)

```sql
-- Chung cho cả dispute và violation: 1 "case" = 1 vụ việc
CREATE TABLE dispute.cases (
    id              UUID PRIMARY KEY,
    case_no         TEXT UNIQUE NOT NULL,          -- 'DSP-2026-000123' / 'VIO-2026-000045', hiển thị cho user
    kind            TEXT NOT NULL CHECK (kind IN ('order_dispute','violation','system_dispute')),
    status          TEXT NOT NULL,
    order_id        UUID,                           -- order_dispute, system_dispute
    asset_id        UUID,                           -- mọi loại (dispute lấy từ order)
    opener_id       UUID,                           -- NULL nếu guest
    buyer_id        UUID, seller_id UUID NOT NULL,
    category        TEXT NOT NULL,                  -- §5.1
    amount_at_stake BIGINT,                         -- VND, snapshot từ order; NULL với violation
    assigned_to     UUID,                           -- moderator đang giữ vụ
    assigned_at     TIMESTAMPTZ,
    sla_due_at      TIMESTAMPTZ,
    seller_silent   BOOLEAN NOT NULL DEFAULT FALSE,
    parent_case_id  UUID REFERENCES dispute.cases(id),  -- system_dispute sinh từ violation
    policy_version  TEXT NOT NULL,
    version         INT NOT NULL DEFAULT 1,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (kind = 'violation' OR order_id IS NOT NULL)
);
-- 1 đơn tối đa 1 dispute đang mở
CREATE UNIQUE INDEX one_open_dispute_per_order ON dispute.cases(order_id)
    WHERE kind IN ('order_dispute','system_dispute') AND status NOT IN ('CLOSED','FINAL','WITHDRAWN');
-- 1 asset tối đa 1 violation case đang mở (report sau gộp vào)
CREATE UNIQUE INDEX one_open_violation_per_asset ON dispute.cases(asset_id)
    WHERE kind = 'violation' AND status NOT IN ('REJECTED','CLOSED','FINAL');
CREATE INDEX ON dispute.cases(status, sla_due_at);

CREATE TABLE dispute.violation_reports (         -- nhiều report → 1 case
    id UUID PRIMARY KEY, case_id UUID NOT NULL REFERENCES dispute.cases(id),
    reporter_id UUID, reporter_email_hash BYTEA,    -- guest: chỉ lưu hash email + email mã hoá
    reporter_email_enc BYTEA, email_verified_at TIMESTAMPTZ,
    claim_type TEXT NOT NULL CHECK (claim_type IN ('copyright','trademark','malware','illegal_content','fraud','other')),
    is_rights_holder BOOLEAN NOT NULL,              -- tự khai: tôi là chủ sở hữu/được uỷ quyền
    original_url TEXT, original_evidence_id UUID,   -- bản gốc để so sánh
    statement TEXT NOT NULL CHECK (char_length(statement) BETWEEN 30 AND 5000),
    good_faith_ack BOOLEAN NOT NULL CHECK (good_faith_ack),   -- cam kết thiện chí, khai sai chịu trách nhiệm
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE dispute.evidence (
    id UUID PRIMARY KEY, case_id UUID NOT NULL REFERENCES dispute.cases(id),
    submitted_by UUID, party TEXT NOT NULL CHECK (party IN ('buyer','seller','reporter','system','moderator')),
    kind TEXT NOT NULL CHECK (kind IN ('file','screenshot','link','text','verifier_report','ai_report')),
    storage_key TEXT, url TEXT, text_body TEXT,
    content_hash BYTEA NOT NULL,                    -- anchor được
    size_bytes BIGINT, mime_type TEXT,
    scan_status TEXT NOT NULL DEFAULT 'pending' CHECK (scan_status IN ('pending','clean','infected')),
    visibility TEXT NOT NULL DEFAULT 'parties_and_staff' CHECK (visibility IN ('parties_and_staff','staff_only')), -- D5
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE dispute.messages (                   -- trao đổi 2 bên + moderator trong vụ
    id UUID PRIMARY KEY, case_id UUID NOT NULL REFERENCES dispute.cases(id),
    author_id UUID NOT NULL, party TEXT NOT NULL, body TEXT NOT NULL CHECK (char_length(body) <= 4000),
    offer JSONB,                                    -- đề xuất có cấu trúc: {type:'partial_refund', buyer_amount} | {type:'fix', due_at}
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE dispute.analyses (                   -- dispute-2, dispute-5
    id UUID PRIMARY KEY, case_id UUID NOT NULL REFERENCES dispute.cases(id),
    source TEXT NOT NULL CHECK (source IN ('ai','verifier','deterministic_rules')),
    model_version TEXT, input_hash BYTEA NOT NULL,  -- tái lập được
    recommendation TEXT CHECK (recommendation IN ('favor_buyer','favor_seller','split','confirm_violation','reject_violation','insufficient')),
    confidence NUMERIC(4,3),                         -- chỉ để hiển thị/tham khảo, KHÔNG dùng để tự quyết (D1)
    findings JSONB NOT NULL,                         -- tóm tắt bằng chứng, rule nào khớp, similarity...
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE dispute.decisions (
    id UUID PRIMARY KEY, case_id UUID NOT NULL REFERENCES dispute.cases(id),
    stage TEXT NOT NULL CHECK (stage IN ('initial','appeal')),
    decided_by UUID,                                 -- NULL nếu deterministic_rule / agreement
    decided_via TEXT NOT NULL CHECK (decided_via IN ('agreement','deterministic_rule','moderator','admin','superadmin')),
    outcome TEXT NOT NULL,                           -- favor_buyer|favor_seller|split|confirm_violation|reject_violation
    buyer_amount BIGINT,                             -- split: phần hoàn buyer; 0 ≤ buyer_amount ≤ amount_at_stake
    rationale TEXT NOT NULL CHECK (char_length(rationale) >= 50),   -- lý do bắt buộc, hiển thị cho 2 bên
    rule_id TEXT,                                    -- deterministic_rule
    ai_analysis_id UUID REFERENCES dispute.analyses(id),
    ai_agreed BOOLEAN,                               -- outcome == AI recommendation? → metric nghiên cứu
    second_approver UUID,                            -- four-eyes (D9)
    policy_version TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE dispute.appeals (
    id UUID PRIMARY KEY, case_id UUID NOT NULL REFERENCES dispute.cases(id),
    appellant_id UUID NOT NULL, party TEXT NOT NULL,
    reason TEXT NOT NULL CHECK (char_length(reason) >= 100),
    new_evidence_ids UUID[] NOT NULL CHECK (cardinality(new_evidence_ids) >= 1),  -- phải có bằng chứng mới
    reviewer_id UUID, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (case_id, party)                          -- mỗi bên 1 lần
);

CREATE TABLE dispute.strikes (
    id UUID PRIMARY KEY, account_id UUID NOT NULL,
    subject TEXT NOT NULL CHECK (subject IN ('seller_violation','seller_lost_dispute','reporter_bad_faith','buyer_abusive_dispute')),
    case_id UUID NOT NULL REFERENCES dispute.cases(id),
    severity SMALLINT NOT NULL CHECK (severity BETWEEN 1 AND 3),
    expires_at TIMESTAMPTZ NOT NULL,                 -- strike hết hạn (vd 12 tháng) [GIẢ ĐỊNH]
    revoked_at TIMESTAMPTZ,                          -- khi kháng cáo thắng
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE dispute.case_events (                -- append-only, timeline + anchoring
    id UUID PRIMARY KEY, case_id UUID NOT NULL REFERENCES dispute.cases(id), seq INT NOT NULL,
    from_status TEXT, to_status TEXT, action TEXT NOT NULL, actor_role TEXT NOT NULL, actor_id UUID,
    payload_hash BYTEA, event_hash BYTEA NOT NULL,  -- SHA-256(prev_hash || canonical_json)
    public_summary TEXT,                            -- câu hiển thị trên timeline, không PII
    anchor_ref TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (case_id, seq)
);

CREATE TABLE dispute.policy_versions (            -- content/dispute policy đang áp dụng
    version TEXT PRIMARY KEY, document_url TEXT NOT NULL, document_hash BYTEA NOT NULL,
    effective_from TIMESTAMPTZ NOT NULL
);

CREATE TABLE dispute.processed_messages (message_id TEXT PRIMARY KEY, processed_at TIMESTAMPTZ NOT NULL DEFAULT now());
```
> `REVOKE UPDATE, DELETE ON dispute.case_events, dispute.decisions` cho app role. Sửa quyết định = tạo quyết định mới (appeal), không sửa dòng cũ.

### 5.1 Danh mục `category` cho order dispute
`not_as_described, not_working, missing_files, corrupted_file, malware, license_issue, late_delivery (job), other`
Category chỉ gợi ý hướng phân tích; **không** quyết định kết quả.

---

## 6. Nhánh tất định (deterministic branch) — dispute-2

> `[GIẢ ĐỊNH]` khớp với "Prova-M26 deterministic branch". Cần Tuan xác nhận nội dung thật của M26.

Tự quyết **chỉ** khi một luật dưới đây khớp **và** bằng chứng là kết quả hệ thống tự kiểm lại (không phải lời khai):

| Rule | Điều kiện kiểm được | Kết quả |
|---|---|---|
| `R1_HASH_MISMATCH` | Hash file buyer nhận được ≠ `content_hash` đã niêm yết / đã verify | favor_buyer |
| `R2_CORRUPTED` | File không mở/giải nén được, kiểm lại bởi worker | favor_buyer |
| `R3_MALWARE` | ClamAV/scanner phát hiện trên chính file đã giao | favor_buyer + mở violation case malware |
| `R4_VERIFIER_FAIL_REPRO` | Verifier (Prova-M11/M13) chạy lại **cùng cấu hình lúc niêm yết** và fail, trong khi lúc niêm yết pass → chứng tỏ file giao khác file đã verify | favor_buyer |
| `R5_VERIFIER_PASS_REPRO` | Category `not_working`, verifier chạy lại **pass** đúng cấu hình đã công bố trên trang asset | **không** tự quyết favor_seller — chỉ đánh dấu mạnh cho moderator (buyer có thể dùng môi trường khác mô tả) |
| `R6_JOB_NO_DELIVERY` | Job quá deadline, không có deliverable | favor_buyer |

Quy tắc bổ sung:
- Rule chỉ tự quyết theo hướng **favor_buyer** ở v1. Tự quyết chống lại người khiếu nại cần con người xem (bất đối xứng có chủ đích: sai lầm hoàn tiền nhầm thì seller còn kháng cáo được và platform có reserve; sai lầm từ chối buyer oan thì tổn hại niềm tin lớn hơn). Ghi rõ lập luận này trong báo cáo.
- Mọi rule có `rule_id` + phiên bản; kết quả tự quyết vẫn vào APPEAL_WINDOW như quyết định người.
- Rule engine là code Go thuần, **không gọi ML**. Có test cho từng rule với fixture thật.

AI (M04) chạy song song cho **mọi** vụ, output = tóm tắt bằng chứng + khuyến nghị + confidence, hiển thị cho moderator. Không có đường code nào dùng `confidence` để tự chuyển trạng thái (test bắt buộc — grep + test).

---

## 7. Violation — freeze, xác minh, enforcement

### 7.1 Chính sách freeze khi có report (D2)
Freeze mọi report = công cụ để đối thủ khoá asset của nhau. Đề xuất:
| Tình huống | Hành động |
|---|---|
| `claim_type = malware` + scanner xác nhận | Gỡ ngay (không chờ) |
| AI similarity với bản gốc reporter đưa ≥ ngưỡng cao (vd 0.95) **và** reporter đã KYC (M02) + `is_rights_holder` | Freeze ngay, trong lúc review |
| Có ≥ 3 report độc lập (khác reporter, khác IP) cho cùng asset | Freeze |
| Còn lại | Không freeze; asset vẫn bán, hiển thị nội bộ cho moderator là "đang bị report" |
Freeze có **thời hạn tối đa** (vd 7 ngày) — quá hạn chưa xử lý thì tự unfreeze + escalate admin, để một report không khoá asset vô thời hạn vì hàng đợi chậm.

### 7.2 Chống lạm dụng report
- Guest: xác minh email (link 1 lần) + rate limit 3 report/ngày/email và /IP + captcha.
- Report ác ý (moderator đánh dấu `bad_faith` khi reject) → strike reporter; 3 strike → report của người đó mặc định không freeze.
- Seller không report được asset của chính mình; không report được asset mình đã có đơn dispute đang mở (dùng kênh dispute).

### 7.3 Enforcement khi CONFIRMED (dispute-6) — chỉ admin
Chạy theo **saga có bước bù**, mỗi bước idempotent, trạng thái lưu trong `enforcement_steps`:
```
1. asset.Remove(asset_id, case_id)                       — gỡ vĩnh viễn
2. escrow.ListOpenOrdersByAsset(asset_id) →
     mỗi đơn DELIVERED/CLAIM_WINDOW: tạo system_dispute (parent_case_id = violation case),
     quyết định favor_buyer via deterministic_rule 'R7_ASSET_REMOVED_FOR_VIOLATION'
3. Đơn COMPLETED còn holdback: publish dispute.clawback_requested {order_id, case_id} → M05 xử lý (§6.4)
4. Strike seller (severity theo claim_type); tính tổng strike còn hiệu lực:
     ≥ ngưỡng 1 → publish seller.risk_tier_raised → M05 tăng holdback tier
     ≥ ngưỡng 2 → auth.AdminSetStatus(seller, suspended, reason=case_no)
5. Ghi quyết định reporter reward (D3) — v1: badge/điểm uy tín ở profile, không tiền
6. Notification cho seller, reporter, buyer bị ảnh hưởng
```
- **Tách M05 D7 cũ:** M05 spec ghi "escrow tự mở dispute hệ thống khi asset.frozen/slashed". Sửa lại: **dispute-service** là nơi duy nhất tạo case; escrow chỉ nhận `OpenDispute`. (Tránh 2 service cùng tạo dispute cho 1 đơn → vi phạm unique index.)
- Kháng cáo thắng → saga ngược: revoke strike, `asset.Restore` (nếu seller muốn), hạ tier. **Tiền đã hoàn cho buyer không kéo lại** — ghi rõ, và là lý do quyết định enforcement cần admin + (với vụ lớn) four-eyes.

---

## 8. Timeline & anchoring (dispute-8)

- `case_events` hash chain giống M05 §5.4.
- Anchoring: **đề xuất tách `anchor-service` dùng chung** (D7). Lý do kỹ thuật cụ thể: nếu escrow-service và dispute-service cùng ký tx anchor bằng một khoá ví, hai service sẽ tranh nonce → tx bị thay thế/kẹt. Một service duy nhất quản lý khoá + nonce, các service khác chỉ publish `anchor.submit {source, ref_id, event_hash}` và nhận `anchor.confirmed {ref_id, merkle_root, tx_hash, proof}`.
- `GET /v1/cases/:case_no/timeline` — bản công khai cho các bên: action, thời gian, `public_summary`, hash, link anchor. **Không** có nội dung evidence hay tin nhắn.
- `GET /v1/cases/:case_no/proof` — Merkle proof từng event, tự verify được.

---

## 9. API & hợp đồng liên module

### 9.1 HTTP
| Method | Path | Auth | Feature |
|---|---|---|---|
| POST | `/v1/orders/:order_id/disputes` | buyer của đơn | dispute-1 |
| GET | `/v1/cases/:case_no` | các bên + staff | 1, 8 |
| POST | `/v1/cases/:case_no/evidence` | các bên | 1 (presigned upload, max 50MB/file, 10 file/bên [GIẢ ĐỊNH]) |
| POST | `/v1/cases/:case_no/messages` | các bên + staff | 1 |
| POST | `/v1/cases/:case_no/seller-response` | seller | `{action: accept_refund|offer|contest, offer?}` |
| POST | `/v1/cases/:case_no/offer-response` | buyer | accept / reject đề xuất |
| POST | `/v1/cases/:case_no/withdraw` | buyer | rút dispute |
| POST | `/v1/assets/:asset_id/reports` | optional (guest được) | dispute-4 |
| POST | `/v1/reports/verify-email` | guest | dispute-4 |
| GET | `/v1/me/cases` | auth | 8 |
| GET | `/v1/cases/:case_no/timeline` | các bên | 8 |
| GET | `/v1/cases/:case_no/proof` | public (chỉ hash) | 8 |
| POST | `/v1/cases/:case_no/appeals` | bên thua | dispute-9 |
| **Staff** | | | |
| GET | `/v1/staff/queue` | moderator+ | `?kind&status&sort=sla` |
| POST | `/v1/staff/cases/:case_no/claim` | moderator+ | nhận vụ (lock, hết hạn 2h nếu không hành động) |
| POST | `/v1/staff/cases/:case_no/decide` | theo §10 | dispute-3, 7 |
| POST | `/v1/staff/cases/:case_no/request-info` | moderator+ | |
| POST | `/v1/staff/cases/:case_no/enforce` | **admin** | dispute-6 |
| POST | `/v1/staff/cases/:case_no/approve` | admin (người thứ 2) | four-eyes (D9) |
| GET | `/v1/staff/cases/:case_no/evidence/:id/url` | staff | signed URL 60s, ghi audit |
| GET | `/v1/staff/metrics` | admin | SLA, backlog, tỉ lệ đồng thuận AI–người |

### 9.2 M06 cần gì từ service khác (Phase 0 đối chiếu với code thật)
| Service | RPC / event | Ghi chú |
|---|---|---|
| **M03 asset (Tuan làm)** | `GetAsset(id)` → cần `seller_id, status, content_hash, storage_key, verification_level, verification_config_ref` | `verification_config_ref` cần cho rule R4/R5 |
| | `Freeze(asset_id, case_id, until)`, `Unfreeze(asset_id, case_id)` | idempotent theo case_id; asset frozen = ẩn khỏi marketplace, chặn đơn mới |
| | `Remove(asset_id, case_id)`, `Restore(asset_id, case_id)` | |
| | `GetDeliveredFile(order_id)` hoặc tương đương | để worker kiểm hash/giải nén/scan file **đúng bản đã giao** |
| **M05 escrow** | `OpenDispute(order_id, case_id)` | đã có trong spec M05 |
| | `ListOpenOrdersByAsset(asset_id)` | **mới — thêm vào M05** |
| | consume `dispute.resolved {order_id, case_id, outcome, buyer_amount}` | đã có |
| | consume `dispute.clawback_requested {order_id, case_id}` | **mới — thêm vào M05** |
| | consume `seller.risk_tier_raised {seller_id, tier}` | **mới — nối với M05 D5** |
| **M04 AI** | `AnalyzeDispute({case_id, category, evidence_refs[], asset_ref, order_ref})` → async `ai.dispute_analyzed` | |
| | `CheckViolation({case_id, asset_ref, original_refs[]})` → async `ai.violation_checked {similarity, matches}` | có thể dùng lại pipeline similarity của asset upload |
| **Verifier** | `RerunVerification({asset_ref, file_ref, config_ref})` → `verifier.rerun_completed {pass, report_hash, logs_ref}` | chạy trong sandbox, cùng config lúc niêm yết |
| **M01 auth** | `AdminSetStatus(account_id, status, reason)` | stub đã hẹn ở M01 §15 |

### 9.3 Events publish
`dispute.opened`, `dispute.seller_responded`, `dispute.escalated`, `dispute.decided` (quyết định ban đầu, **chưa** có hiệu lực tiền), `dispute.resolved` (hiệu lực — M05 nghe cái này), `dispute.appealed`, `violation.reported`, `violation.frozen`, `violation.rejected`, `violation.enforced`, `dispute.clawback_requested`, `seller.risk_tier_raised`, `anchor.submit`. Outbox + idempotent consumer như các module trước.

---

## 10. Phân quyền & chống thiên vị

| Hành động | Moderator | Admin | Super Admin |
|---|---|---|---|
| Nhận vụ, request info, reject report | ✅ | ✅ | ✅ |
| Quyết định order dispute ≤ ngưỡng giá trị (vd 2.000.000đ [GIẢ ĐỊNH]) | ✅ | ✅ | ✅ |
| Quyết định order dispute > ngưỡng | ❌ | ✅ + four-eyes | ✅ |
| Confirm violation | ✅ (đề xuất) | ✅ | ✅ |
| Enforce (slash) | ❌ | ✅ | ✅ |
| Xét appeal | ❌ | ✅ (khác người xử ban đầu) | ✅ |

Chặn bắt buộc (test): staff là buyer/seller/reporter của vụ → không claim được; người ra quyết định ban đầu → không xét appeal của chính vụ đó; mọi lần xem evidence file → audit.

---

## 11. Content policy — khoảng trống phải lấp trước khi demo

Ghi chú Prova: **chưa có tài liệu content policy/governance**. Không có nó thì:
- Moderator không có căn cứ nhất quán để quyết.
- "Rationale" trong quyết định không dẫn chiếu được điều khoản nào.
- Hội đồng hỏi "dựa vào đâu để gỡ asset của seller?" sẽ không có câu trả lời.

Spec yêu cầu: `policy_versions` phải có ít nhất 1 bản trước Phase 3; mỗi quyết định lưu `policy_version`; form quyết định có trường chọn điều khoản vi phạm. **Soạn tài liệu policy nằm ngoài phạm vi code** — mục riêng trong backlog của Tuan.

Pháp lý liên quan `[CHƯA XÁC MINH]` (Prova ghi là vùng chưa có bằng chứng): nghĩa vụ xử lý phản ánh vi phạm sở hữu trí tuệ của sàn TMĐT (khung Nghị định 52/2013 sửa đổi bởi 85/2021), trách nhiệm với quyết định tự động, xử lý dữ liệu cá nhân trong evidence (Nghị định 13/2023). Thời hạn phản hồi report, SLA trong spec này là tham số — thay bằng mốc pháp lý khi đã xác minh.

---

## 12. 🔴 OPEN DECISIONS

**D1. Tự động giải quyết: ML confidence ≥ 85% hay nhánh tất định?**
- 👉 **Đề xuất: chỉ nhánh tất định (§6), chỉ theo hướng favor_buyer; AI chỉ khuyến nghị.** Ghi lại AI vs người để đo đồng thuận. Nếu Prova-M26 định nghĩa khác, theo M26.

**D2. Freeze khi có report.** 👉 Theo bảng §7.1 (không freeze mọi report; freeze có thời hạn). Ngưỡng similarity lấy từ M04 khi đã hiệu chỉnh.

**D3. Thưởng reporter.** Thưởng tiền = khoản chi ra **không gắn với đơn nào** (trái nguyên tắc M05) + động cơ report bừa.
- 👉 **Đề xuất: v1 thưởng phi tiền tệ** (badge "Trusted reporter", điểm uy tín → report được ưu tiên triage). Ghi vào báo cáo là lựa chọn có chủ đích.

**D4. Seller im lặng 72h.**
- (a) Tự xử favor_buyer. (b) Escalate với cờ `seller_silent`, moderator cân nhắc.
- 👉 **Đề xuất: (b)**, trừ khi có rule tất định khớp. Im lặng không phải bằng chứng file có lỗi.

**D5. Hai bên có xem evidence của nhau không?** 👉 Mặc định có (công bằng, bên kia phản bác được); người nộp được đánh dấu `staff_only` cho file chứa dữ liệu cá nhân, kèm lý do. Evidence không bao giờ hiện với người ngoài vụ.

**D6. Quyết định có hiệu lực tiền khi nào?**
- (a) Ngay khi quyết định; kháng cáo thắng thì đòi lại → phải kéo tiền đã chi, rất khó với chuyển khoản.
- (b) Sau khi hết appeal window (7 ngày) hoặc khi cả hai bên bấm chấp nhận.
- 👉 **Đề xuất: (b).** Kéo dài thời gian nhận tiền thêm tối đa 7 ngày cho vụ có tranh chấp — chấp nhận được, và loại bỏ hoàn toàn bài toán "đòi lại tiền đã hoàn".

**D7. Anchoring dùng chung.** 👉 Tách `anchor-service` (lý do nonce §8); M05 §8 chuyển sang publish `anchor.submit`. Nếu Tuan muốn giữ đơn giản cho demo: mỗi service **một khoá ví riêng** — chấp nhận được, nhưng tốn gas testnet nhân đôi và 2 contract/địa chỉ phải giải thích.

**D8. Appeal (P2) có làm trong v1 không?** Nếu D6 chọn (b), appeal window đã tồn tại dù chưa có tính năng appeal. 👉 Giữ window + state machine từ Phase 1; UI/API appeal làm ở Phase 8 nếu còn thời gian. Không làm appeal thì window chỉ là "thời gian chờ hiệu lực".

**D9. Four-eyes.** 👉 Bắt buộc cho: order dispute > ngưỡng giá trị, mọi enforcement. Ngưỡng là config.

Cần Tuan cung cấp để thay `[GIẢ ĐỊNH]`: thời hạn seller phản hồi, appeal window, ngưỡng giá trị moderator, thời hạn strike, ngưỡng strike → tier/suspend, giới hạn evidence, và **nội dung thật của Prova-M26**.

---

## 13. Test plan

### Unit
- State machine dispute + violation: mọi cạnh hợp lệ/không hợp lệ (table-driven)
- Từng rule R1–R7 với fixture file thật (file đúng, file hỏng, zip lỗi, EICAR, verifier fail/pass)
- Split: `0 ≤ buyer_amount ≤ amount_at_stake`
- Hash chain case_events

### Integration (testcontainers + stub gRPC cho M03/M04/M05/verifier/auth)
1. Buyer mở dispute trong claim window → `escrow.OpenDispute` được gọi, case OPEN → AWAITING_SELLER
2. Mở dispute ngoài claim window → M05 từ chối → 409, không tạo case
3. Mở dispute lần 2 cho cùng đơn khi vụ đầu còn mở → 409
4. Người không phải buyer mở dispute → 403
5. Seller accept_refund → RESOLVED(agreement) → CLOSED ngay → `dispute.resolved favor_buyer`
6. Offer hoàn 1 phần → buyer chấp nhận → `dispute.resolved split` đúng buyer_amount
7. Seller im 72h → ANALYZING, `seller_silent=true`, **không** tự favor_buyer
8. Hash file giao ≠ content_hash → R1 tự quyết favor_buyer → APPEAL_WINDOW
9. AI trả confidence 0.99 favor_seller, không rule nào khớp → vẫn IN_REVIEW (không tự quyết)
10. Moderator claim vụ mình là buyer → 403
11. Moderator quyết vụ > ngưỡng → 403; admin quyết → chờ approve người thứ 2
12. Quyết định thiếu rationale / rationale < 50 ký tự → 400
13. Không kháng cáo, hết window → CLOSED → `dispute.resolved` publish **đúng 1 lần**
14. `dispute.decided` publish nhưng M05 **không** di chuyển tiền trước CLOSED (contract test với M05)
15. Guest report không xác minh email → không vào TRIAGE
16. Report thứ 2 cho cùng asset → gộp vào case có sẵn
17. Report thường (không KYC, similarity thấp) → không freeze
18. Report từ rights holder đã KYC + similarity cao → freeze
19. Freeze quá 7 ngày chưa xử lý → tự unfreeze + escalate
20. Reject report bad_faith → strike reporter; unfreeze
21. Enforce: asset removed, đơn trong window nhận system_dispute favor_buyer, clawback_requested cho đơn còn holdback, strike seller
22. Enforce chạy lại sau lỗi giữa chừng → không tạo trùng system_dispute/strike (idempotent saga)
23. Strike đạt ngưỡng → `auth.AdminSetStatus` được gọi
24. Appeal không có evidence mới → 400; appeal lần 2 cùng bên → 409; người xử ban đầu xét appeal → 403
25. Appeal thắng → strike revoked, quyết định mới, `dispute.resolved` theo quyết định mới
26. Sửa tay 1 case_event trong DB → proof verify fail
27. Grep/test: không có code path nào đọc `confidence` để gọi `transition()`
28. Metric đồng thuận AI–người tính đúng trên 20 vụ giả lập

**Coverage `internal/service`, `internal/rules` ≥ 85%. `gosec`/`govulncheck` clean.**

---

## 14. Phases & CHECKPOINT

### Phase 0 — Đối chiếu & chốt
- Đối chiếu §9.2 với **code M03 thật** của Tuan; liệt kê RPC còn thiếu/khác tên.
- Đối chiếu với research + nội dung Prova-M26; recommendation D1–D9. **Không code.**
- 🛑 **CHECKPOINT 0**

### Phase 1 — Skeleton, schema, 2 state machine, hash chain, policy_versions seed
- 🛑 **CHECKPOINT 1:** unit test state machine + hash chain xanh.

### Phase 2 — Mở dispute & trao đổi (dispute-1)
- Tạo case + `OpenDispute`, evidence (presigned, scan, hash), messages, seller response/offer, withdraw, timeout 72h.
- 🛑 **CHECKPOINT 2:** test 1–7 pass.

### Phase 3 — Hàng đợi & quyết định (dispute-3)
- Queue, claim lock, decide, phân quyền §10, four-eyes, appeal window, publish `dispute.resolved` ở CLOSED.
- 🛑 **CHECKPOINT 3:** test 10–14 pass. **E2E với escrow-service thật**: dispute → quyết định → hết window → tiền về đúng bên.

### Phase 4 — Phân tích AI & nhánh tất định (dispute-2)
- Rule engine R1–R6, client verifier rerun + AI (stub có cấu hình), lưu analyses, metric đồng thuận.
- 🛑 **CHECKPOINT 4:** test 8, 9, 27, 28 pass.

### Phase 5 — Violation report (dispute-4, 5, 7)
- Report + guest email verify + chống lạm dụng, gộp case, freeze policy + hết hạn, AI CheckViolation, reject + strike reporter.
- 🛑 **CHECKPOINT 5:** test 15–20 pass.

### Phase 6 — Enforcement (dispute-6)
- Saga §7.3 + bù, strike + tier + suspend, reporter reward phi tiền tệ.
- 🛑 **CHECKPOINT 6:** test 21–23 pass. **Review riêng** — đây là chỗ gây hậu quả lớn nhất cho seller.

### Phase 7 — Timeline & anchoring (dispute-8)
- Timeline công khai, anchor-service (hoặc khoá riêng theo D7), proof.
- 🛑 **CHECKPOINT 7:** test 26 pass; verify proof bằng script độc lập.

### Phase 8 — Appeal (dispute-9, P2)
- 🛑 **CHECKPOINT 8:** test 24, 25 pass.

### Phase 9 — Hardening
- Load test, dashboard staff (SLA, backlog, đồng thuận AI), runbook (hàng đợi ùn, AI down, M05 không nhận resolved), Helm.
- 🛑 **CHECKPOINT 9:** DoD §15.

---

## 15. Definition of Done

- [ ] 28/28 integration test pass, coverage ≥ 85% ở service/rules
- [ ] Không có code path nào cho AI confidence tự chuyển trạng thái
- [ ] `dispute.resolved` chỉ publish ở CLOSED/FINAL, đúng 1 lần mỗi vụ
- [ ] Dispute-service không gọi bất kỳ API di chuyển tiền nào
- [ ] Mọi quyết định có rationale + policy_version; case_events/decisions không UPDATE/DELETE được
- [ ] Staff không xử được vụ mình liên quan; mọi lần xem evidence có audit
- [ ] Proof anchoring verify được độc lập
- [ ] Các RPC/event mới đã được thêm vào spec M05 và đối chiếu với code M03
- [ ] Có ít nhất 1 `policy_version` trỏ tới tài liệu policy thật
- [ ] `gosec` không HIGH, `govulncheck` clean; Helm + runbook

---

## 16. Prompt để chạy trong Claude Code

```
Đọc kỹ 06_DISPUTE_VIOLATION.md, kèm 05_ESCROW_TRANSACTIONS.md và code
asset-service hiện có (M03 — tôi tự viết, KHÔNG dùng 03_ASSET_MANAGEMENT.md cũ).
Đọc thêm docs/research/00_TONG_HOP_RESEARCH_VA_LO_TRINH.md và tài liệu Prova-M26.

Chế độ PHASE-GATED: dừng ở mỗi 🛑 CHECKPOINT, in báo cáo, chờ "approved".

Bắt đầu Phase 0:
1. Đối chiếu bảng §9.2 với code asset-service thật: RPC nào có, thiếu, khác tên/khác ngữ nghĩa.
2. Đối chiếu §6 với định nghĩa Prova-M26 deterministic branch.
3. Liệt kê mọi [GIẢ ĐỊNH]/[CHƯA XÁC MINH] và giá trị research đã chốt.
4. Recommendation cho D1–D9. Đừng viết code.

Ràng buộc cứng — vi phạm là fail:
- Dispute-service KHÔNG di chuyển tiền; chỉ publish dispute.resolved cho M05.
- dispute.resolved chỉ publish ở CLOSED/FINAL, đúng 1 lần.
- AI confidence KHÔNG được dùng để tự chuyển trạng thái. Tự động chỉ qua
  rule tất định, và chỉ theo hướng favor_buyer.
- Không gọi smart contract để dispute/slash; chain chỉ để anchor hash.
- transition() + SELECT FOR UPDATE; case_events/decisions append-only.
- Staff không xử vụ mình là một bên; người xử ban đầu không xét appeal.
- Enforcement là saga idempotent, có bước bù.
- Evidence private, mã hoá, malware scan, signed URL 60s có audit.
- Simplicity first: không thêm gì ngoài spec.
```

---

## 17. Việc phải sửa ở module khác (ghi nhận từ spec này)

- **M05:** thêm `ListOpenOrdersByAsset`; consume `dispute.clawback_requested`, `seller.risk_tier_raised`; **xoá** D7 cũ ("escrow tự mở dispute hệ thống") — dispute-service là nơi duy nhất tạo case; §8 anchoring chuyển sang `anchor.submit` nếu D7 chọn anchor-service.
- **M03 (code Tuan):** cần `Freeze/Unfreeze/Remove/Restore` idempotent theo case_id, `GetDeliveredFile`, và `verification_config_ref` trên asset.
- **M02:** hiển thị badge "Trusted reporter" (D3); strike **không** hiển thị công khai trên profile ở v1 (tránh tranh cãi) — chỉ ảnh hưởng tier nội bộ.
- **M01:** `AdminSetStatus` phải có trước Phase 6.
- **Backlog ngoài code:** tài liệu content policy v1; xác minh nghĩa vụ xử lý report vi phạm SHTT của sàn TMĐT.
